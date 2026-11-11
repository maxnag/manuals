import { createMock } from '@golevelup/ts-jest';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { APIErrorCodeEnum, ChatMessageRoleEnum, ReasoningEffortEnum } from '@manuals/shared';

import { ChatProviderUnavailableError } from '../errors/chat-provider-unavailable.error';
import { ProviderKeyRejectedError } from '../errors/provider-key-rejected.error';
import { IChatProvider } from '../interfaces/chat-provider.interface';
import { ILLMRequest, ILLMResult } from '../interfaces/l-l-m-call.interface';
import { FallbackChatService } from './fallback-chat.service';

const request: ILLMRequest = {
  system: 'Answer from the context only.',
  messages: [{ role: ChatMessageRoleEnum.USER, content: 'Question' }],
  temperature: 0,
  maxTokens: 200,
  reasoningEffort: ReasoningEffortEnum.NONE,
  timeoutMs: 5_000
};

/**
 * Result a fake provider answers with
 */
const resultOf = (provider: string): ILLMResult => ({
  text: `answer from ${provider}`,
  provider,
  model: `${provider}-model`,
  usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 },
  latencyMs: 1,
  truncated: false
});

/**
 * Fake provider of the chain
 */
const fakeProvider = (provider: string): IChatProvider => createMock<IChatProvider>({ provider, model: `${provider}-model` });

/**
 * Failure that makes the chain move on
 */
const unavailable = (provider: string): ChatProviderUnavailableError =>
  new ChatProviderUnavailableError(provider, `${provider}-model`, new Error('Connection error.'));

describe('FallbackChatService (unit)', () => {
  let first: IChatProvider;
  let second: IChatProvider;
  let moduleFixture: TestingModule;
  let service: FallbackChatService;

  beforeEach(async () => {
    first = fakeProvider('ollama');
    second = fakeProvider('anthropic');

    moduleFixture = await Test.createTestingModule({
      providers: [FallbackChatService]
    }).compile();

    service = moduleFixture.get(FallbackChatService);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('generate()', () => {
    it('answers with the first provider and does not touch the next one', async () => {
      const firstSpy = jest.spyOn(first, 'generate').mockResolvedValue(resultOf('ollama'));
      const secondSpy = jest.spyOn(second, 'generate');

      await expect(service.generate([first, second], request)).resolves.toMatchObject({ provider: 'ollama' });
      expect(firstSpy).toHaveBeenCalledWith(request);
      expect(secondSpy).not.toHaveBeenCalled();
    });

    it('falls back to the next provider when the first one is unavailable, with a warning', async () => {
      jest.spyOn(first, 'generate').mockRejectedValue(unavailable('ollama'));
      jest.spyOn(second, 'generate').mockResolvedValue(resultOf('anthropic'));
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

      await expect(service.generate([first, second], request)).resolves.toMatchObject({ provider: 'anthropic' });
      expect(warnSpy).toHaveBeenCalledWith(expect.objectContaining({ reason: 'ollama/ollama-model is unavailable: Connection error.' }));
    });

    it('does not fall back on any other error: a rejected request or a bad answer is not hidden', async () => {
      const rejected = new Error('400 bad request');

      jest.spyOn(first, 'generate').mockRejectedValue(rejected);
      const secondSpy = jest.spyOn(second, 'generate');

      await expect(service.generate([first, second], request)).rejects.toBe(rejected);
      expect(secondSpy).not.toHaveBeenCalled();
    });

    it('does not fall back when the provider refuses the key: the user has to fix it, not wait', async () => {
      const rejection = new ProviderKeyRejectedError(APIErrorCodeEnum.PROVIDER_QUOTA_EXCEEDED, 'ollama', 'ollama-model', 429);
      const secondSpy = jest.spyOn(second, 'generate');

      jest.spyOn(first, 'generate').mockRejectedValue(rejection);

      await expect(service.generate([first, second], request)).rejects.toBe(rejection);
      expect(secondSpy).not.toHaveBeenCalled();
    });

    it('throws 503 with a machine-readable code when every provider is unavailable', async () => {
      jest.spyOn(first, 'generate').mockRejectedValue(unavailable('ollama'));
      const lastFailure = unavailable('anthropic');

      jest.spyOn(second, 'generate').mockRejectedValue(lastFailure);

      const error = await service.generate([first, second], request).catch((thrown: unknown) => thrown);

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect((error as ServiceUnavailableException).getResponse()).toMatchObject({
        statusCode: 503,
        code: APIErrorCodeEnum.PROVIDERS_UNAVAILABLE
      });
      expect((error as ServiceUnavailableException).cause).toBe(lastFailure);
    });
  });
});
