-- Executed by the official Postgres image only on the first start of an empty volume.
-- Creates a separate database for e2e tests so they never touch development data.
-- The pgvector extension is created by migrations (pnpm db:migrate:test), not here,
-- so both databases are set up the same way.
CREATE DATABASE rag_test OWNER rag;
