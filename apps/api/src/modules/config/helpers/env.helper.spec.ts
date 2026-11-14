import { ChatProviderEnum, ReasoningEffortEnum } from '@manuals/shared';

import { validateEnv } from './env.helper';

const minimalEnv = {
  DATABASE_URL: 'postgres://rag:rag@localhost:5432/rag',
  REDIS_URL: 'redis://localhost:6579',
  AUTH_JWT_SECRET: 'a-test-secret-of-at-least-thirty-two-chars',
  PROVIDER_ENV_FALLBACK: 'true',
  EMBEDDING_PROVIDER: 'ollama',
  EMBEDDING_MODEL: 'qwen3-embedding:8b',
  EMBEDDING_DIMS: '1024',
  CHAT_PROVIDERS: 'ollama',
  OLLAMA_CHAT_MODEL: 'qwen3.8:27b-mlx'
};

describe('validateEnv (unit)', () => {
  it('parses a minimal Ollama-only configuration and applies defaults', () => {
    const env = validateEnv(minimalEnv);

    expect(env.EMBEDDING_DIMS).toBe(1024);
    expect(env.CHAT_PROVIDERS).toEqual([ChatProviderEnum.OLLAMA]);
    expect(env.API_PORT).toBe(3001);
    expect(env.TOP_K).toBe(5);
    expect(env.CHAT_REASONING_EFFORT).toBe(ReasoningEffortEnum.LOW);
    expect(env.OLLAMA_BASE_URL).toBe('http://localhost:11434/v1');
  });

  it('sends mail to Mailpit by default: plain SMTP on localhost:1025, TLS not required', () => {
    const env = validateEnv(minimalEnv);

    expect(env).toEqual(
      expect.objectContaining({
        SMTP_HOST: 'localhost',
        SMTP_PORT: 1025,
        SMTP_SECURE: false,
        SMTP_REQUIRE_TLS: false,
        WEB_URL: 'http://localhost:3002'
      })
    );
    expect(env.SMTP_USER).toBeUndefined();
  });

  it('reads the SMTP switches as booleans and blank credentials as not set', () => {
    const env = validateEnv({ ...minimalEnv, SMTP_SECURE: 'true', SMTP_REQUIRE_TLS: 'true', SMTP_USER: '', SMTP_PASSWORD: ' ' });

    expect(env.SMTP_SECURE).toBe(true);
    expect(env.SMTP_REQUIRE_TLS).toBe(true);
    expect(env.SMTP_USER).toBeUndefined();
    expect(env.SMTP_PASSWORD).toBeUndefined();
  });

  it.each([
    ['SMTP_REQUIRE_TLS', 'maybe'],
    ['SMTP_PORT', '70000'],
    ['WEB_URL', 'ftp://manuals.example.com']
  ])('rejects %s=%s', (key, value) => {
    expect(() => validateEnv({ ...minimalEnv, [key]: value })).toThrow(new RegExp(key));
  });

  it('splits and trims the chat provider chain', () => {
    const env = validateEnv({
      ...minimalEnv,
      CHAT_PROVIDERS: ' anthropic , ollama ',
      ANTHROPIC_API_KEY: 'sk-test',
      ANTHROPIC_CHAT_MODEL: 'claude-test'
    });

    expect(env.CHAT_PROVIDERS).toEqual([ChatProviderEnum.ANTHROPIC, ChatProviderEnum.OLLAMA]);
  });

  it('treats blank values from .env as not set', () => {
    const env = validateEnv({ ...minimalEnv, OPENAI_API_KEY: '', EMBEDDING_QUERY_INSTRUCTION: ' ' });

    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(env.EMBEDDING_QUERY_INSTRUCTION).toBeUndefined();
  });

  it('requires the key and model of every provider in the chat chain', () => {
    const run = () => validateEnv({ ...minimalEnv, CHAT_PROVIDERS: 'anthropic,ollama', ANTHROPIC_API_KEY: '' });

    expect(run).toThrow(/ANTHROPIC_API_KEY/);
    expect(run).toThrow(/ANTHROPIC_CHAT_MODEL/);
  });

  it('requires the credentials of the active embedding provider', () => {
    expect(() => validateEnv({ ...minimalEnv, EMBEDDING_PROVIDER: 'openai' })).toThrow(/OPENAI_API_KEY/);
  });

  it('rejects dimensions above the pgvector HNSW limit', () => {
    expect(() => validateEnv({ ...minimalEnv, EMBEDDING_DIMS: '4096' })).toThrow(/pgvector HNSW/);
  });

  it('rejects unknown and duplicated providers', () => {
    expect(() => validateEnv({ ...minimalEnv, CHAT_PROVIDERS: 'ollama,foo' })).toThrow();
    expect(() => validateEnv({ ...minimalEnv, CHAT_PROVIDERS: 'ollama,ollama' })).toThrow(/must not repeat/);
  });

  describe('user API keys', () => {
    const v1 = Buffer.alloc(32, 1).toString('base64');
    const v2 = Buffer.alloc(32, 2).toString('base64');

    it('keeps the server fallback off unless it is switched on', () => {
      const { PROVIDER_ENV_FALLBACK: _fallback, ...withoutFallback } = minimalEnv;

      expect(validateEnv({ ...withoutFallback, PROVIDER_KEY_ENCRYPTION_KEYS: `1:${v1}` }).PROVIDER_ENV_FALLBACK).toBe(false);
    });

    it('requires the master keys when the server fallback is off', () => {
      expect(() => validateEnv({ ...minimalEnv, PROVIDER_ENV_FALLBACK: 'false' })).toThrow(/PROVIDER_KEY_ENCRYPTION_KEYS/);
    });

    it('parses versioned master keys into a map', () => {
      const keys = validateEnv({ ...minimalEnv, PROVIDER_KEY_ENCRYPTION_KEYS: ` 1:${v1} , 2:${v2} ` }).PROVIDER_KEY_ENCRYPTION_KEYS;

      expect([...(keys?.keys() ?? [])]).toEqual([1, 2]);
      expect(keys?.get(2)?.equals(Buffer.alloc(32, 2))).toBe(true);
    });

    it.each([
      ['a key of another length', `1:${Buffer.alloc(16).toString('base64')}`, /must be 32 bytes/],
      ['a repeated version', `1:${v1},1:${v2}`, /not a new positive version/],
      ['no version', v1, /not a new positive version/],
      ['version 0', `0:${v1}`, /not a new positive version/]
    ])('refuses %s', (_case, value, message) => {
      expect(() => validateEnv({ ...minimalEnv, PROVIDER_KEY_ENCRYPTION_KEYS: value })).toThrow(message);
    });
  });
});
