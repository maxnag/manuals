/**
 * @jest-environment node
 */
import { request } from './request';
import { RequestError } from './request-error';

describe('request (unit)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('calls the BFF under /api and returns the parsed JSON', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json([{ id: '1' }]));
    const init = { method: 'POST', body: '{}' };

    await expect(request('documents', init)).resolves.toEqual([{ id: '1' }]);
    expect(fetchSpy).toHaveBeenCalledWith('/api/documents', init);
  });

  it('returns undefined for 204 No Content without reading a body', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));

    await expect(request('documents/1', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('throws a RequestError with the status and the API message', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ statusCode: 409, message: 'Still processing' }, { status: 409 }));

    const failure = await request('documents/1').catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(RequestError);
    expect(failure).toEqual(expect.objectContaining({ status: 409, message: 'Still processing', name: 'RequestError' }));
  });

  it('joins the messages of a validation error', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ message: ['question should not be empty', 'question must be a string'] }, { status: 400 }));

    await expect(request('chat')).rejects.toThrow('question should not be empty; question must be a string');
  });

  it('falls back to the status text when the error body is not JSON or has no message', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');

    fetchSpy.mockResolvedValueOnce(new Response('<html>Bad Gateway</html>', { status: 502, statusText: 'Bad Gateway' }));
    fetchSpy.mockResolvedValueOnce(Response.json({ error: 'x' }, { status: 500, statusText: 'Internal Server Error' }));

    await expect(request('chat')).rejects.toThrow('Bad Gateway');
    await expect(request('chat')).rejects.toThrow('Internal Server Error');
  });
});
