INSERT INTO workspaces (id) VALUES ('00000000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;

COMMENT ON TABLE workspaces IS 'Isolation boundary: every document belongs to one workspace, every retrieval query filters by workspace_id. Workspace 00000000-0000-0000-0000-000000000001 is used by the CLI tools that act without a user session';
