CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE workspaces (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE documents (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  source_file  TEXT        NOT NULL,
  title        TEXT,
  category     TEXT        NOT NULL,
  languages    TEXT[]      NOT NULL DEFAULT '{}',
  file_hash    TEXT        NOT NULL,
  page_count   INT,
  status       TEXT        NOT NULL DEFAULT 'pending',
  error        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT documents_status_check CHECK (status IN ('pending', 'processing', 'ready', 'failed')),
  CONSTRAINT documents_workspace_file_hash_key UNIQUE (workspace_id, file_hash)
);

CREATE TABLE chunks (
  id           BIGSERIAL PRIMARY KEY,
  document_id  UUID      NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
  chunk_index  INT       NOT NULL,
  content      TEXT      NOT NULL,
  language     TEXT,
  page_from    INT,
  page_to      INT,
  section      TEXT,
  chunk_type   TEXT      NOT NULL DEFAULT 'text',
  token_count  INT       NOT NULL,
  content_hash TEXT      NOT NULL,
  CONSTRAINT chunks_chunk_type_check CHECK (chunk_type IN ('text', 'table')),
  CONSTRAINT chunks_document_chunk_index_key UNIQUE (document_id, chunk_index)
);

CREATE TABLE embedding_models (
  id         SMALLSERIAL PRIMARY KEY,
  provider   TEXT        NOT NULL,
  model      TEXT        NOT NULL,
  dims       INT         NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT embedding_models_dims_check CHECK (dims BETWEEN 1 AND 2000),
  CONSTRAINT embedding_models_provider_model_dims_key UNIQUE (provider, model, dims)
);

CREATE TABLE chunk_embeddings (
  chunk_id  BIGINT   NOT NULL REFERENCES chunks (id) ON DELETE CASCADE,
  model_id  SMALLINT NOT NULL REFERENCES embedding_models (id) ON DELETE CASCADE,
  embedding vector   NOT NULL,
  PRIMARY KEY (chunk_id, model_id)
);

CREATE INDEX documents_workspace_category_idx ON documents (workspace_id, category);

COMMENT ON TABLE workspaces IS 'Isolation boundary: every document belongs to one workspace, every retrieval query filters by workspace_id';

COMMENT ON TABLE documents IS 'One uploaded or ingested manual';
COMMENT ON COLUMN documents.languages IS 'Detected ISO 639-1 language codes';
COMMENT ON COLUMN documents.file_hash IS 'sha256 of the file: deduplication and idempotent re-ingestion';

COMMENT ON TABLE chunks IS 'Text chunk: always single-language, a table is never split in half';
COMMENT ON COLUMN chunks.language IS 'ISO 639-1 language code';
COMMENT ON COLUMN chunks.page_from IS 'NULL for formats without pages (Markdown)';
COMMENT ON COLUMN chunks.section IS 'Nearest heading; the citation unit for formats without pages';
COMMENT ON COLUMN chunks.content_hash IS 'sha256 of the content: unchanged chunks are not re-embedded';

COMMENT ON TABLE embedding_models IS 'Embedding models that have vectors in chunk_embeddings';
COMMENT ON COLUMN embedding_models.dims IS 'pgvector HNSW indexes the vector type only up to 2000 dimensions';

COMMENT ON TABLE chunk_embeddings IS 'Vectors of several models side by side: switching the model does not require re-parsing documents';
COMMENT ON COLUMN chunk_embeddings.embedding IS 'Untyped vector: each model gets a partial expression HNSW index on (embedding::vector(dims)) WHERE model_id = id, and queries must use the same expression';
