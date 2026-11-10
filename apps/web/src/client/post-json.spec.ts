import { postJSON } from './post-json';
import { request } from './request';
import { RequestError } from './request-error';

jest.mock('./request');

describe('postJSON (unit)', () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it('posts the body as JSON and returns the parsed answer', async () => {
    jest.mocked(request).mockResolvedValue({ ok: true });

    await expect(postJSON('chat', { question: 'E-5?' })).resolves.toEqual({ ok: true });
    expect(request).toHaveBeenCalledWith('chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"question":"E-5?"}'
    });
  });

  it('passes a refusal on', async () => {
    jest.mocked(request).mockRejectedValue(new RequestError(400, 'question should not be empty'));

    await expect(postJSON('chat', {})).rejects.toThrow('question should not be empty');
  });
});
