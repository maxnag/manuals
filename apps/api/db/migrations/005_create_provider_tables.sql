DROP TABLE chunk_embeddings, embedding_models;

CREATE TABLE providers (
  id           SMALLSERIAL PRIMARY KEY,
  code         TEXT        NOT NULL,
  name         TEXT        NOT NULL,
  byok_enabled BOOLEAN     NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT providers_code_key UNIQUE (code)
);

CREATE TABLE models (
  id                        SMALLSERIAL PRIMARY KEY,
  provider_id               SMALLINT       NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
  kind                      TEXT           NOT NULL,
  model                     TEXT           NOT NULL,
  dims                      INT,
  label                     TEXT,
  selectable                BOOLEAN        NOT NULL DEFAULT false,
  is_default                BOOLEAN        NOT NULL DEFAULT false,
  score_threshold           REAL,
  duplicate_similarity      REAL,
  query_instruction         TEXT,
  max_tokens_parameter      TEXT,
  supports_reasoning_effort BOOLEAN,
  supports_temperature      BOOLEAN,
  price_input               NUMERIC(12, 6),
  price_cached_input        NUMERIC(12, 6),
  price_output              NUMERIC(12, 6),
  prices_checked_at         DATE,
  created_at                TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT models_kind_check CHECK (kind IN ('chat', 'embedding')),
  CONSTRAINT models_dims_check CHECK (dims BETWEEN 1 AND 2000),
  CONSTRAINT models_embedding_dims_check CHECK ((kind = 'embedding') = (dims IS NOT NULL)),
  CONSTRAINT models_chat_parameters_check CHECK (
    (kind = 'chat') = (max_tokens_parameter IS NOT NULL AND supports_reasoning_effort IS NOT NULL AND supports_temperature IS NOT NULL)
  ),
  CONSTRAINT models_embedding_settings_check CHECK (
    kind = 'embedding' OR (score_threshold IS NULL AND duplicate_similarity IS NULL AND query_instruction IS NULL)
  ),
  CONSTRAINT models_score_threshold_check CHECK (score_threshold BETWEEN 0 AND 1),
  CONSTRAINT models_duplicate_similarity_check CHECK (duplicate_similarity BETWEEN 0 AND 1),
  CONSTRAINT models_max_tokens_parameter_check CHECK (max_tokens_parameter IN ('max_tokens', 'max_completion_tokens')),
  CONSTRAINT models_prices_check CHECK (price_input >= 0 AND price_cached_input >= 0 AND price_output >= 0),
  CONSTRAINT models_selectable_check CHECK (NOT selectable OR kind = 'chat'),
  CONSTRAINT models_provider_kind_model_dims_key UNIQUE NULLS NOT DISTINCT (provider_id, kind, model, dims),
  CONSTRAINT models_id_provider_id_key UNIQUE (id, provider_id)
);

CREATE UNIQUE INDEX models_provider_id_kind_default_idx ON models (provider_id, kind) WHERE is_default;

CREATE TABLE chunk_embeddings (
  chunk_id  BIGINT   NOT NULL REFERENCES chunks (id) ON DELETE CASCADE,
  model_id  SMALLINT NOT NULL REFERENCES models (id) ON DELETE CASCADE,
  embedding vector   NOT NULL,
  PRIMARY KEY (chunk_id, model_id)
);

CREATE TABLE workspace_provider_keys (
  workspace_id       UUID        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  provider_id        SMALLINT    NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
  chat_model_id      SMALLINT    NOT NULL,
  api_key_ciphertext BYTEA       NOT NULL,
  api_key_iv         BYTEA       NOT NULL,
  api_key_tag        BYTEA       NOT NULL,
  key_version        SMALLINT    NOT NULL DEFAULT 1,
  key_hint           TEXT        NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, provider_id),
  CONSTRAINT workspace_provider_keys_chat_model_fkey FOREIGN KEY (chat_model_id, provider_id) REFERENCES models (id, provider_id),
  CONSTRAINT workspace_provider_keys_api_key_iv_check CHECK (octet_length(api_key_iv) = 12),
  CONSTRAINT workspace_provider_keys_api_key_tag_check CHECK (octet_length(api_key_tag) = 16),
  CONSTRAINT workspace_provider_keys_key_version_check CHECK (key_version >= 1)
);

INSERT INTO providers (id, code, name, byok_enabled) VALUES
  (1, 'ollama', 'Ollama', false),
  (2, 'openai', 'OpenAI', true),
  (3, 'anthropic', 'Anthropic', false),
  (4, 'deepseek', 'DeepSeek', false),
  (5, 'gemini', 'Google Gemini', false),
  (6, 'custom', 'OpenAI-compatible server', false);

INSERT INTO models (id, provider_id, kind, model, dims, label, is_default, price_input, prices_checked_at) VALUES
  (1, 2, 'embedding', 'text-embedding-3-small', 1536, 'text-embedding-3-small', true, 0.02, '2026-11-11');

INSERT INTO models (
  id, provider_id, kind, model, label, selectable, is_default, max_tokens_parameter, supports_reasoning_effort, supports_temperature,
  price_input, price_cached_input, price_output, prices_checked_at
) VALUES
  (2, 2, 'chat', 'gpt-5-nano', 'GPT-5 nano', true, false, 'max_completion_tokens', true, false, 0.05, 0.005, 0.40, '2026-11-11'),
  (3, 2, 'chat', 'gpt-6-luna', 'GPT-6 Luna', true, true, 'max_completion_tokens', true, false, 0.10, 0.01, 0.50, '2026-11-11'),
  (4, 2, 'chat', 'gpt-6.1-terra', 'GPT-6.1 Terra', true, false, 'max_completion_tokens', true, false, 1.00, 0.05, 5.00, '2026-11-11');

SELECT setval(pg_get_serial_sequence('providers', 'id'), (SELECT max(id) FROM providers));
SELECT setval(pg_get_serial_sequence('models', 'id'), (SELECT max(id) FROM models));

COMMENT ON TABLE providers IS 'LLM and embedding providers. How to call one (adapter, base URL) lives in code and is looked up by code; the table says what is offered';
COMMENT ON COLUMN providers.code IS 'Provider name used by the code: ollama, openai, anthropic, deepseek, gemini, custom';
COMMENT ON COLUMN providers.byok_enabled IS 'A user may store an own API key of this provider and pay for the embeddings and the chat of the workspace with it';

COMMENT ON TABLE models IS 'Chat and embedding models: the catalog offered to users and every embedding model that has vectors in chunk_embeddings';
COMMENT ON COLUMN models.kind IS 'chat or embedding';
COMMENT ON COLUMN models.dims IS 'Embedding models only; the same model truncated to other dimensions is another model. pgvector HNSW indexes the vector type only up to 2000 dimensions';
COMMENT ON COLUMN models.label IS 'Name shown to users';
COMMENT ON COLUMN models.selectable IS 'A chat model users can pick: it has passed the eval (citations, JSON, "not found")';
COMMENT ON COLUMN models.is_default IS 'The default model of the provider for its kind; for embeddings, the one every key of the provider indexes with';
COMMENT ON COLUMN models.score_threshold IS 'Similarity below which the LLM is not called; calibrated per model by the eval. NULL — not calibrated, the model is not offered';
COMMENT ON COLUMN models.duplicate_similarity IS 'Chunks in different languages at least this similar are treated as translations of one passage; NULL — the server default';
COMMENT ON COLUMN models.query_instruction IS 'Asymmetric models only: prepended to queries as "Instruct: <...>\nQuery: <question>"';
COMMENT ON COLUMN models.max_tokens_parameter IS 'Chat models only: name of the output token limit in the request';
COMMENT ON COLUMN models.supports_reasoning_effort IS 'Chat models only: whether reasoning_effort is sent';
COMMENT ON COLUMN models.supports_temperature IS 'Chat models only: whether temperature is sent; reasoning models accept only the default and reject 0';
COMMENT ON COLUMN models.price_input IS 'USD per 1M input tokens, as the provider bills it; users are shown money, not tokens';
COMMENT ON COLUMN models.price_cached_input IS 'USD per 1M cached input tokens';
COMMENT ON COLUMN models.price_output IS 'USD per 1M output tokens; NULL for embedding models';
COMMENT ON COLUMN models.prices_checked_at IS 'When the prices were last compared with the price page of the provider';

COMMENT ON TABLE chunk_embeddings IS 'Vectors of several models side by side: switching the model does not require re-parsing documents';
COMMENT ON COLUMN chunk_embeddings.embedding IS 'Untyped vector: each model gets a partial expression HNSW index on (embedding::vector(dims)) WHERE model_id = id, and queries must use the same expression';

COMMENT ON TABLE workspace_provider_keys IS 'API keys users store for their workspace; the key itself is encrypted with AES-256-GCM, the master key is in the server environment';
COMMENT ON COLUMN workspace_provider_keys.chat_model_id IS 'Chat model the workspace answers with; the composite foreign key keeps it a model of the same provider';
COMMENT ON COLUMN workspace_provider_keys.api_key_ciphertext IS 'The encrypted API key; the additional authenticated data is workspace_id and provider_id, so a copy in another row does not decrypt';
COMMENT ON COLUMN workspace_provider_keys.api_key_iv IS 'Random 12-byte nonce of AES-GCM, new on every encryption; not secret';
COMMENT ON COLUMN workspace_provider_keys.api_key_tag IS '16-byte authentication tag of AES-GCM: decryption fails if the ciphertext, the nonce or the bound row changed';
COMMENT ON COLUMN workspace_provider_keys.key_version IS 'Version of the master key the API key is encrypted with: the master key can be rotated without downtime';
COMMENT ON COLUMN workspace_provider_keys.key_hint IS 'Start and end of the key (sk-…a1b2) so the user recognises it; the only part ever returned';
