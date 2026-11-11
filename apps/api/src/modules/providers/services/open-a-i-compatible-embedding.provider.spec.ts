import OpenAI, { APIError } from 'openai';

import { APIErrorCodeEnum } from '@manuals/shared';

import { ProviderKeyRejectedError } from '../errors/provider-key-rejected.error';
import { IEmbeddingEndpoint } from '../interfaces/embedding-endpoint.interface';
import { OpenAICompatibleEmbeddingProvider } from './open-a-i-compatible-embedding.provider';

const endpoint: IEmbeddingEndpoint = {
  provider: 'ollama',
  baseURL: 'http://localhost:11434/v1',
  apiKey: 'not-needed',
  model: 'qwen3-embedding:8b',
  dims: 3,
  queryInstruction: 'Retrieve manual passages',
  batchSize: 2
};

/**
 * Fake vector whose first coordinate tells which input it belongs to
 */
const vectorFor = (input: string, dims = 3): number[] => [input.length, ...Array.from({ length: dims - 1 }, () => 0.5)];

describe('OpenAICompatibleEmbeddingProvider (unit)', () => {
  let provider: OpenAICompatibleEmbeddingProvider;
  let createSpy: jest.SpiedFunction<OpenAI['embeddings']['create']>;

  const answerWith = (makeVector: (input: string) => number[], { shuffle = false } = {}) =>
    createSpy.mockImplementation(body => {
      const inputs = body.input as string[];
      const data = inputs.map((input, index) => ({ index, embedding: makeVector(input), object: 'embedding' as const }));

      return Promise.resolve({
        data: shuffle ? [...data].reverse() : data,
        model: endpoint.model,
        object: 'list',
        usage: { prompt_tokens: 1, total_tokens: 1 }
      }) as never;
    });

  beforeEach(() => {
    provider = new OpenAICompatibleEmbeddingProvider(endpoint);
    createSpy = jest.spyOn((provider as unknown as { client: OpenAI }).client.embeddings, 'create');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('exposes the provider, model and dimensions', () => {
    expect(provider).toMatchObject({ provider: 'ollama', model: 'qwen3-embedding:8b', dims: 3 });
  });

  describe('embedDocuments()', () => {
    it('sends batches of batchSize and keeps the order of the inputs', async () => {
      answerWith(input => vectorFor(input), { shuffle: true });

      const vectors = await provider.embedDocuments(['a', 'bb', 'ccc', 'dddd', 'eeeee']);

      expect(createSpy.mock.calls.map(([body]) => body.input)).toEqual([['a', 'bb'], ['ccc', 'dddd'], ['eeeee']]);
      expect(vectors.map(vector => vector[0])).toEqual([1, 2, 3, 4, 5]);
    });

    it('asks for the configured dimensions as plain floats', async () => {
      answerWith(input => vectorFor(input));

      await provider.embedDocuments(['text']);

      expect(createSpy).toHaveBeenCalledWith({ model: 'qwen3-embedding:8b', input: ['text'], dimensions: 3, encoding_format: 'float' });
    });

    it('does not call the API for an empty list', async () => {
      await expect(provider.embedDocuments([])).resolves.toEqual([]);
      expect(createSpy).not.toHaveBeenCalled();
    });

    it('rejects vectors of other dimensions', async () => {
      answerWith(input => vectorFor(input, 4));

      await expect(provider.embedDocuments(['text'])).rejects.toThrow('returned 4 dimensions, EMBEDDING_DIMS is 3');
    });

    it('rejects a response with fewer vectors than inputs', async () => {
      createSpy.mockResolvedValue({ data: [{ index: 0, embedding: [1, 2, 3], object: 'embedding' }] } as never);

      await expect(provider.embedDocuments(['a', 'b'])).rejects.toThrow('returned 1 embeddings for 2 inputs');
    });

    it('propagates API errors after the SDK retries', async () => {
      createSpy.mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:11434'));

      await expect(provider.embedDocuments(['text'])).rejects.toThrow('ECONNREFUSED');
    });

    it.each([
      [APIErrorCodeEnum.PROVIDER_KEY_INVALID, APIError.generate(401, { error: 'unauthorized' }, 'unauthorized', new Headers())],
      [
        APIErrorCodeEnum.PROVIDER_QUOTA_EXCEEDED,
        APIError.generate(429, { error: { code: 'insufficient_quota', message: 'quota' } }, 'quota', new Headers())
      ]
    ])('reports %s when the provider refuses the key', async (code, error) => {
      createSpy.mockRejectedValue(error);

      await expect(provider.embedDocuments(['text'])).rejects.toMatchObject({ name: ProviderKeyRejectedError.name, code });
    });

    it('passes a rate limit through: the SDK has already retried it', async () => {
      const error = APIError.generate(429, { error: { code: 'rate_limit_exceeded', message: 'slow down' } }, 'slow down', new Headers());

      createSpy.mockRejectedValue(error);

      await expect(provider.embedDocuments(['text'])).rejects.toBe(error);
    });
  });

  describe('embedQuery()', () => {
    it('prepends the instruction of an asymmetric model', async () => {
      answerWith(input => vectorFor(input));

      await provider.embedQuery('Духовка показывает E-5');

      expect(createSpy.mock.calls[0]?.[0].input).toEqual(['Instruct: Retrieve manual passages\nQuery: Духовка показывает E-5']);
    });

    it('sends the query as it is for a symmetric model', async () => {
      const symmetric = new OpenAICompatibleEmbeddingProvider({ ...endpoint, queryInstruction: undefined });
      const symmetricSpy = jest
        .spyOn((symmetric as unknown as { client: OpenAI }).client.embeddings, 'create')
        .mockResolvedValue({ data: [{ index: 0, embedding: [1, 2, 3], object: 'embedding' }] } as never);

      await expect(symmetric.embedQuery('E-5')).resolves.toEqual([1, 2, 3]);
      expect(symmetricSpy.mock.calls[0]?.[0].input).toEqual(['E-5']);
    });
  });
});
