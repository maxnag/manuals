ALTER TABLE documents ADD CONSTRAINT documents_id_workspace_id_key UNIQUE (id, workspace_id);

CREATE TABLE categories (
  id           BIGSERIAL   PRIMARY KEY,
  workspace_id UUID        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  name         TEXT        NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT categories_name_check CHECK (name <> ''),
  CONSTRAINT categories_id_workspace_id_key UNIQUE (id, workspace_id)
);

CREATE TABLE document_categories (
  document_id  UUID   NOT NULL,
  category_id  BIGINT NOT NULL,
  workspace_id UUID   NOT NULL,
  PRIMARY KEY (document_id, category_id),
  CONSTRAINT document_categories_document_id_workspace_id_fkey FOREIGN KEY (document_id, workspace_id)
    REFERENCES documents (id, workspace_id) ON DELETE CASCADE,
  CONSTRAINT document_categories_category_id_workspace_id_fkey FOREIGN KEY (category_id, workspace_id)
    REFERENCES categories (id, workspace_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX categories_workspace_id_lower_name_key ON categories (workspace_id, lower(name));

CREATE INDEX document_categories_category_id_idx ON document_categories (category_id);

INSERT INTO categories (workspace_id, name, created_at)
SELECT DISTINCT ON (workspace_id, lower(category)) workspace_id, category, created_at
  FROM documents
 ORDER BY workspace_id, lower(category), created_at, id;

INSERT INTO document_categories (document_id, category_id, workspace_id)
SELECT d.id, c.id, d.workspace_id
  FROM documents d
  JOIN categories c ON c.workspace_id = d.workspace_id AND lower(c.name) = lower(d.category);

COMMENT ON TABLE categories IS 'Categories of the manuals of a workspace, flat like tags: a manual has one or more, a question can be restricted to several at once (a manual must have all of them)';
COMMENT ON COLUMN categories.name IS 'Spelling the workspace used first: names are compared case-insensitively, so "tv" given later is stored under "TV"';
COMMENT ON INDEX categories_workspace_id_lower_name_key IS 'One category per name of a workspace regardless of case; an upsert of a new category relies on it, so two uploads that create it at once cannot make two';
COMMENT ON TABLE document_categories IS 'Categories of each document. workspace_id is part of both foreign keys, so a document can never be linked to a category of another workspace';
COMMENT ON COLUMN documents.category IS 'Copy of the first category of the document, for a release that reads this column instead of document_categories; the categories of a document are document_categories';
