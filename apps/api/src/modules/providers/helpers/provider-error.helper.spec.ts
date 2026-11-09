import { ChatProviderUnavailableError } from '../errors/chat-provider-unavailable.error';
import { isTransientStatus, toChatProviderError } from './provider-error.helper';

describe('provider-error.helper (unit)', () => {
  describe('isTransientStatus()', () => {
    it.each([408, 409, 429, 500, 502, 503, 529])('treats %i as transient', status => {
      expect(isTransientStatus(status)).toBe(true);
    });

    it.each([400, 401, 403, 404, 413, 422])('treats %i as a rejected request', status => {
      expect(isTransientStatus(status)).toBe(false);
    });
  });

  describe('toChatProviderError()', () => {
    it('wraps a transient failure with the provider, the model and the cause', () => {
      const cause = new Error('Connection error.');
      const error = toChatProviderError('ollama', 'qwen', cause, true);

      expect(error).toBeInstanceOf(ChatProviderUnavailableError);
      expect(error.message).toBe('ollama/qwen is unavailable: Connection error.');
      expect(error.cause).toBe(cause);
    });

    it('returns any other failure as it is', () => {
      const cause = new Error('400 bad request');

      expect(toChatProviderError('ollama', 'qwen', cause, false)).toBe(cause);
    });

    it('turns a thrown non-Error into an Error', () => {
      const error = toChatProviderError('ollama', 'qwen', 'boom', true);

      expect(error).toBeInstanceOf(ChatProviderUnavailableError);
      expect((error.cause as Error).message).toBe('boom');
    });
  });
});
