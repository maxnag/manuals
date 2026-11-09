import { readdirSync } from 'node:fs';

import { PROMPTS_DIRECTORY } from '../constants';
import { readPrompt } from './prompt.helper';

describe('prompts (golden)', () => {
  it.each(readdirSync(PROMPTS_DIRECTORY).filter(file => file.endsWith('.md')))(
    '%s is byte-for-byte the reviewed version — a change to a prompt is a deliberate snapshot update',
    file => {
      expect(readPrompt(file)).toMatchSnapshot();
    }
  );

  it('throws for a missing prompt, so a service cannot start without its prompt', () => {
    expect(() => readPrompt('missing.md')).toThrow(/ENOENT/);
  });
});
