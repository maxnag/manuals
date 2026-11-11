import { APIErrorCodeEnum } from '@manuals/shared';

import { ChatProviderUnavailableError } from '../errors/chat-provider-unavailable.error';
import { ProviderKeyRejectedError } from '../errors/provider-key-rejected.error';
import { isTransientStatus, toChatProviderError, toKeyRejection } from './provider-error.helper';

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

  describe('toKeyRejection()', () => {
    it.each([401, 403])('reads %i as a rejected key', status => {
      const rejection = toKeyRejection('openai', 'gpt-6-luna', status, null);

      expect(rejection).toBeInstanceOf(ProviderKeyRejectedError);
      expect(rejection?.code).toBe(APIErrorCodeEnum.PROVIDER_KEY_INVALID);
    });

    it('reads 429 insufficient_quota as an empty account, not as a rate limit', () => {
      expect(toKeyRejection('openai', 'gpt-6-luna', 429, 'insufficient_quota')?.code).toBe(APIErrorCodeEnum.PROVIDER_QUOTA_EXCEEDED);
    });

    it.each([
      ['a rate limit', 429, 'rate_limit_exceeded'],
      ['a server error', 500, null],
      ['a bad request', 400, 'invalid_request_error'],
      ['no status (network error)', undefined, undefined]
    ])('leaves %s to the other rules', (_case, status, code) => {
      expect(toKeyRejection('openai', 'gpt-6-luna', status, code)).toBeNull();
    });

    it('never quotes the text of the provider: it may echo part of the key', () => {
      expect(toKeyRejection('openai', 'gpt-6-luna', 401, null)?.message).toBe(
        'openai/gpt-6-luna rejected the API key: HTTP 401, provider_key_invalid'
      );
    });
  });
});
