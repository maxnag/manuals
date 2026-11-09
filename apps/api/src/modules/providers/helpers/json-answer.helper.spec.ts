import { z } from 'zod';

import { parseJSONAnswer } from './json-answer.helper';

const SCHEMA = z.object({ language: z.string(), count: z.number() });

describe('parseJSONAnswer() (unit)', () => {
  it('parses a plain JSON answer', () => {
    expect(parseJSONAnswer('{"language": "ru", "count": 2}', SCHEMA)).toEqual({ language: 'ru', count: 2 });
  });

  it('takes the object out of a code fence or a sentence around it', () => {
    expect(parseJSONAnswer('```json\n{"language": "ru", "count": 2}\n```', SCHEMA)).toEqual({ language: 'ru', count: 2 });
    expect(parseJSONAnswer('Here you go: {"language": "pl", "count": 1}. Done.', SCHEMA)).toEqual({ language: 'pl', count: 1 });
  });

  it('keeps nested objects whole', () => {
    const nested = z.object({ outer: z.object({ inner: z.string() }) });

    expect(parseJSONAnswer('{"outer": {"inner": "x"}}', nested)).toEqual({ outer: { inner: 'x' } });
  });

  it.each([
    ['no object', 'Не нашел в инструкции'],
    ['broken JSON', '{"language": "ru", "count": '],
    ['an unclosed object', '{"language": "ru"'],
    ['a closing brace before the opening one', '} {'],
    ['an answer that does not satisfy the schema', '{"language": "ru", "count": "two"}']
  ])('returns null for %s', (_case, text) => {
    expect(parseJSONAnswer(text, SCHEMA)).toBeNull();
  });
});
