import { z } from 'zod';

import {
  ChatProviderEnum,
  EmbeddingProviderEnum,
  LOG_OTEL_RESOURCE_DETECTORS,
  LogLevelEnum,
  NodeEnvEnum,
  ReasoningEffortEnum,
  StorageDriverEnum
} from '@manuals/shared';

import { DEFAULT_WORKSPACE_ID, PGVECTOR_HNSW_MAX_DIMS, PROVIDER_KEY_MASTER_KEY_BYTES } from '../../../constants';

/**
 * Wraps a schema so that a blank value from a `.env` file (`KEY=`) counts as "not set"
 *
 * @param {T} schema
 *
 * @template T
 *
 * @returns {z.ZodType}
 */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(value => (typeof value === 'string' && value.trim() === '' ? undefined : value), schema.optional());

/**
 * Comma-separated fallback chain of chat providers: "anthropic, ollama" → ['anthropic', 'ollama']
 */
const chatProviderChain = z
  .string()
  .transform(value =>
    value
      .split(',')
      .map(item => item.trim())
      .filter(Boolean)
  )
  .pipe(z.array(z.enum(ChatProviderEnum)).min(1, 'at least one provider is required'))
  .refine(list => new Set(list).size === list.length, 'providers must not repeat');

/**
 * Versioned master keys of the users' API keys: "1:<base64>,2:<base64>" → Map { 1 → key, 2 → key }.
 * New keys are encrypted with the highest version; older versions stay only to decrypt keys not re-encrypted yet
 */
const masterKeys = z
  .string()
  .transform((value, ctx) => {
    const keys = new Map<number, Buffer>();

    for (const entry of value
      .split(',')
      .map(item => item.trim())
      .filter(Boolean)) {
      const separator = entry.indexOf(':');
      const version = +entry.slice(0, separator);
      const key = Buffer.from(entry.slice(separator + 1), 'base64');

      if (separator < 1 || !Number.isInteger(version) || version < 1 || keys.has(version)) {
        ctx.addIssue({
          code: 'custom',
          message: `"${entry.slice(0, separator)}" is not a new positive version: use "1:<base64>,2:<base64>"`
        });
      } else if (key.length !== PROVIDER_KEY_MASTER_KEY_BYTES) {
        ctx.addIssue({
          code: 'custom',
          message: `version ${version} must be ${PROVIDER_KEY_MASTER_KEY_BYTES} bytes: openssl rand -base64 ${PROVIDER_KEY_MASTER_KEY_BYTES}`
        });
      } else {
        keys.set(version, key);
      }
    }

    return keys;
  })
  .refine(keys => keys.size > 0, 'at least one "<version>:<base64>" is required');

/**
 * Shape and defaults of every environment variable the API reads
 */
const baseEnvSchema = z.object({
  NODE_ENV: z.enum(NodeEnvEnum).default(NodeEnvEnum.DEVELOPMENT),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  WEB_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3002'),

  LOG_LEVEL: z.enum(LogLevelEnum).default(LogLevelEnum.INFO),
  OTEL_EXPORTER_OTLP_ENDPOINT: optional(z.url()),
  OTEL_EXPORTER_OTLP_HEADERS: optional(z.string()),
  OTEL_NODE_RESOURCE_DETECTORS: z.string().min(1).default(LOG_OTEL_RESOURCE_DETECTORS),

  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'must be a postgres:// URL' }),
  REDIS_URL: z.url({ protocol: /^rediss?$/, error: 'must be a redis:// URL' }),

  AUTH_JWT_SECRET: z.string().min(32, 'must be at least 32 characters: openssl rand -base64 48'),
  AUTH_SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),

  SMTP_HOST: z.string().min(1).default('localhost'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  SMTP_SECURE: z.stringbool().default(false),
  SMTP_REQUIRE_TLS: z.stringbool().default(false),
  SMTP_USER: optional(z.string()),
  SMTP_PASSWORD: optional(z.string()),
  MAIL_FROM: z.string().min(3).default('Manuals <no-reply@localhost>'),

  PROVIDER_ENV_FALLBACK: z.stringbool().default(false),
  PROVIDER_KEY_ENCRYPTION_KEYS: optional(masterKeys),

  STORAGE_DRIVER: z.enum(StorageDriverEnum).default(StorageDriverEnum.LOCAL),
  STORAGE_LOCAL_DIRECTORY: z.string().min(1).default('storage/uploads'),

  EMBEDDING_PROVIDER: z.enum(EmbeddingProviderEnum),
  EMBEDDING_MODEL: z.string().min(1),
  EMBEDDING_DIMS: z.coerce
    .number()
    .int()
    .min(1)
    .max(PGVECTOR_HNSW_MAX_DIMS, `must be ≤ ${PGVECTOR_HNSW_MAX_DIMS} (pgvector HNSW limit): use Matryoshka truncation or halfvec`),
  EMBEDDING_QUERY_INSTRUCTION: optional(z.string()),
  EMBEDDING_BATCH_SIZE: z.coerce.number().int().min(1).max(256).default(16),

  CHUNK_MAX_TOKENS: z.coerce.number().int().min(100).max(4000).default(800),
  CHUNK_OVERLAP_TOKENS: z.coerce.number().int().min(0).max(1000).default(100),
  CHUNK_SECTION_MIN_TOKENS: z.coerce.number().int().min(0).max(4000).default(200),
  CHUNK_MIN_TOKENS: z.coerce.number().int().min(0).max(1000).default(32),

  CHAT_PROVIDERS: chatProviderChain,
  CHAT_REASONING_EFFORT: z.enum(ReasoningEffortEnum).default(ReasoningEffortEnum.LOW),

  OLLAMA_BASE_URL: z.url().default('http://localhost:11434/v1'),
  OLLAMA_CHAT_MODEL: optional(z.string()),
  OPENAI_API_KEY: optional(z.string()),
  OPENAI_CHAT_MODEL: optional(z.string()),
  ANTHROPIC_API_KEY: optional(z.string()),
  ANTHROPIC_CHAT_MODEL: optional(z.string()),
  DEEPSEEK_API_KEY: optional(z.string()),
  DEEPSEEK_CHAT_MODEL: optional(z.string()),
  GEMINI_API_KEY: optional(z.string()),
  GEMINI_CHAT_MODEL: optional(z.string()),
  CUSTOM_BASE_URL: optional(z.url()),
  CUSTOM_API_KEY: optional(z.string()),
  CUSTOM_CHAT_MODEL: optional(z.string()),

  TOP_K: z.coerce.number().int().min(1).max(50).default(5),

  MCP_WORKSPACE_ID: z.guid().default(DEFAULT_WORKSPACE_ID)
});

/**
 * Variables a provider needs when it is part of the chat chain
 */
const CHAT_PROVIDER_REQUIREMENTS: Record<ChatProviderEnum, (keyof z.infer<typeof baseEnvSchema>)[]> = {
  [ChatProviderEnum.OLLAMA]: ['OLLAMA_BASE_URL', 'OLLAMA_CHAT_MODEL'],
  [ChatProviderEnum.OPENAI]: ['OPENAI_API_KEY', 'OPENAI_CHAT_MODEL'],
  [ChatProviderEnum.ANTHROPIC]: ['ANTHROPIC_API_KEY', 'ANTHROPIC_CHAT_MODEL'],
  [ChatProviderEnum.DEEPSEEK]: ['DEEPSEEK_API_KEY', 'DEEPSEEK_CHAT_MODEL'],
  [ChatProviderEnum.GEMINI]: ['GEMINI_API_KEY', 'GEMINI_CHAT_MODEL'],
  [ChatProviderEnum.CUSTOM]: ['CUSTOM_BASE_URL', 'CUSTOM_CHAT_MODEL']
};

/**
 * Variables a provider needs when it is the active embedding provider
 */
const EMBEDDING_PROVIDER_REQUIREMENTS: Record<EmbeddingProviderEnum, (keyof z.infer<typeof baseEnvSchema>)[]> = {
  [EmbeddingProviderEnum.OLLAMA]: ['OLLAMA_BASE_URL'],
  [EmbeddingProviderEnum.OPENAI]: ['OPENAI_API_KEY'],
  [EmbeddingProviderEnum.GEMINI]: ['GEMINI_API_KEY'],
  [EmbeddingProviderEnum.CUSTOM]: ['CUSTOM_BASE_URL']
};

/**
 * Fail fast: every provider the configuration uses must have its key and model, and without the server fallback
 * the master key of the users' API keys must be set, so the API refuses to start instead of failing on the first request
 */
export const envSchema = baseEnvSchema.superRefine((env, ctx) => {
  const requireVars = (keys: (keyof typeof env)[], reason: string): void => {
    for (const key of keys) {
      if (env[key] === undefined) {
        ctx.addIssue({ code: 'custom', path: [key], message: `required: ${reason}` });
      }
    }
  };

  for (const provider of env.CHAT_PROVIDERS) {
    requireVars(CHAT_PROVIDER_REQUIREMENTS[provider], `CHAT_PROVIDERS includes "${provider}"`);
  }

  requireVars(EMBEDDING_PROVIDER_REQUIREMENTS[env.EMBEDDING_PROVIDER], `EMBEDDING_PROVIDER is "${env.EMBEDDING_PROVIDER}"`);

  if (!env.PROVIDER_ENV_FALLBACK) {
    requireVars(['PROVIDER_KEY_ENCRYPTION_KEYS'], 'PROVIDER_ENV_FALLBACK is off, so users need their own API keys');
  }
});

/**
 * Parsed, typed and defaulted environment
 */
export type EnvType = z.infer<typeof envSchema>;

/**
 * Validates the raw environment for ConfigModule
 *
 * @param {Record<string, unknown>} raw
 *
 * @throws {Error} If any variable is missing or malformed; the message lists every problem
 *
 * @returns {EnvType}
 */
export const validateEnv = (raw: Record<string, unknown>): EnvType => {
  const result = envSchema.safeParse(raw);

  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }

  return result.data;
};
