# manuals

Ask AI a question about your manual and get an answer!

A RAG system over user-uploaded manuals: upload a PDF in any language, ask a question in any language, and get an
answer in the language of the question with a citation `[file, p. N]` — or an honest "not found in the manual".
The retrieval core (parsing, chunking, embeddings, pgvector search, guardrails) is hand-written in TypeScript, without
LangChain or LlamaIndex. Any LLM or embedding provider can be plugged in; local development runs on Ollama.

## Quickstart

Requirements: Node.js ≥ 24, pnpm, Docker, [Ollama](https://ollama.com) running natively.

```bash
ollama pull qwen3-embedding:8b
ollama pull qwen3.8:27b-mlx          # or any chat model: set OLLAMA_CHAT_MODEL in .env

cp .env.example .env                 # set AUTH_JWT_SECRET: openssl rand -base64 48
docker compose up -d --wait          # PostgreSQL + pgvector, Redis
pnpm install
pnpm db:migrate
pnpm dev:api                         # http://localhost:3001/api, Swagger UI: http://localhost:3001/api/docs
```

The database starts empty: upload your own manual as shown below. To try the system without one, `pnpm ingest` indexes
the sample manuals from [`fixtures/manuals`](fixtures/manuals) into a shared CLI workspace.

## Ask a question over HTTP

Every request except `POST /api/sessions` needs an anonymous session token; each session has its own private workspace.

```bash
API=http://localhost:3001/api
SESSION=$(curl -s -X POST $API/sessions)                       # { token, workspace_id, expires_at }
TOKEN=$(echo "$SESSION" | jq -r .token)

curl -s -X POST $API/documents -H "Authorization: Bearer $TOKEN" \
  -F file=@my-oven.pdf -F category=oven                       # 202: processed in the background
curl -s $API/documents -H "Authorization: Bearer $TOKEN"      # wait for status "ready"

curl -s -X POST $API/chat -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"question": "How do I start pyrolytic cleaning?"}'
```

The response holds the `answer`, its `sources` (file, page, section, language, score) and the `used_chunks`.
The same endpoints can be tried in Swagger UI.

## MCP server (Claude Code)

The search is also available as an [MCP](https://modelcontextprotocol.io) server over stdio, so Claude Code (or any MCP
client) can look things up in your manuals and answer with citations itself. It runs the same retrieval as the chat —
question language detection, translation into the document languages, rank fusion and the similarity threshold — but
returns the passages to the calling model instead of generating an answer.

| Tool | Arguments | Returns |
|---|---|---|
| `search_appliance_docs` | `query`, optional `category` | Top passages with `source_file`, pages, `section`, `language`, `score`; empty `results` when the best similarity is below `SCORE_THRESHOLD` |
| `list_categories` | — | Categories of the manuals, with document count and languages |

Setup:

1. Set `MCP_WORKSPACE_ID` (see below) and run `pnpm build` — the server runs from `apps/api/dist`; rebuild after code changes.
2. Open Claude Code in the repository root and approve the `manuals` server from [`.mcp.json`](.mcp.json)
   (or check its state with `/mcp`).
3. Ask about your appliance, e.g. "What does error E-5 on the oven mean?" — Claude calls `search_appliance_docs`.

The server serves one workspace, set by `MCP_WORKSPACE_ID` in `.env`. For the manuals you uploaded, use the
`workspace_id` returned by `POST /api/sessions` and reconnect the server (`/mcp`). By default it is the CLI workspace
that `pnpm ingest` fills with the sample manuals.

The server is started with `node` directly rather than a pnpm script: stdout carries only JSON-RPC messages, and the
banner pnpm prints there would break the protocol. For the same reason all application logs go to stderr.

To use it from another MCP client, run `node --env-file-if-exists=.env apps/api/dist/mcp.js` from the repository root.
