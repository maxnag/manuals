ALTER TABLE documents ADD CONSTRAINT documents_workspace_source_file_key UNIQUE (workspace_id, source_file);

COMMENT ON CONSTRAINT documents_workspace_source_file_key ON documents IS 'A file name is one document of the workspace: ingesting or uploading it again stores a new version under the same document id';
