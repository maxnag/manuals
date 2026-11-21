# manuals

Ask AI a question about your manual and get an answer!

A RAG system over user-uploaded manuals: upload a PDF in any language, ask a question in any language, and get an
answer in the language of the question with a citation `[file, p. N]` — or an honest "not found in the manual".
The retrieval core (parsing, chunking, embeddings, pgvector search, guardrails) is hand-written in TypeScript, without
LangChain or LlamaIndex. Any LLM or embedding provider can be plugged in; local development runs on Ollama.

## Features

- **Answers only from your manuals.** Every statement carries a citation; error codes, temperatures and numbers are
  copied from the manual, never invented.
- **Any language, both ways.** A question in Ukrainian finds an English manual, a Russian one finds a German error
  table: the question is translated into the languages of the documents before the search, and the answer comes back
  in the language of the question — even one no manual is written in. Close languages are told apart: a Russian
  question to a Ukrainian manual is answered in Russian. Hebrew and Arabic answers are shown right to left.
- **Honest "not found".** When nothing in the manuals is similar enough, the model is not called at all. Guardrails
  catch error codes that no manual mentions before the model is called, and answers that cite numbers or codes missing
  from the context after it. When the fragments describe several appliances and the question does not say which one,
  the model asks which one is meant.
- **Categories to narrow the search.** A manual has one to five categories of your own ("kitchen", "oven"), compared
  without regard to case; choosing several searches only the manuals that have all of them, and the list of categories
  offers only those that go together with the chosen ones. What kind of product a manual is for is named
  automatically, so how you tag a manual never changes how well it is found.
- **Private by default.** Every account gets its own workspace; every query is filtered by it. Sign-in is email and
  password (argon2id); without an account only the sign-in pages open.
- **Any provider.** OpenAI-compatible APIs (Ollama, OpenAI, DeepSeek, Gemini, any custom server) and Anthropic, with a
  fallback chain for chat: the next provider takes over when one is down, rate-limited or times out.
- **Web app, HTTP API and MCP server** over the same services: upload and chat in the browser, Swagger for the API,
  search tools for Claude Code.

## How it works

```
Upload ─► parse PDF ─► clean ─► detect language per block ─► structure (headings, tables) ─► chunk (tokens)
       ─► name the kind of product (LLM, once per manual) ─► embed ─► PostgreSQL + pgvector (one HNSW index per embedding model)

Question ─► detect its language ─► translate into the languages of the documents
         ─► embed every variant ─► vector search within the chosen categories ─► rank fusion (RRF)
         ─► drop translations of the same text ─► top-k
         ─► guardrails: similarity threshold, unknown error code
         ─► LLM with the fragments as data ─► citations [file, p. N] ─► post-validation ─► answer
```

| Decision | Why |
|---|---|
| Chunks are single-language and keep their language | Multilingual manuals repeat the same text in several languages; retrieval keeps one copy, the answer can cite the original |
| Size of a chunk in tokens, tables kept whole | An error-code table split in half answers nothing |
| One `vector` column without a dimension, a partial HNSW index per model | Embedding models can be switched and compared without a migration |
| Threshold per embedding model, calibrated by the eval | Similarities of different models are not comparable |
| Near ties of close languages are broken by their alphabets, never by the language of the documents on a full sentence | Russian and Ukrainian score within 0.01 of each other; leaning to the manual's language answered Russian questions in Ukrainian |
| What a chat model accepts (temperature, the lowest reasoning effort, the name of the token limit) lives in the model catalog | Models of one provider differ: `gpt-5-nano` rejects `reasoning_effort: none`, `gpt-6` models reject `minimal` |
| Categories are flat tags (many-to-many); several chosen ones narrow the search (AND) | A tree breaks on a manual that belongs to two branches; a filter that widens with every choice rarely helps |
| The categories of the user filter, they never go into an embedding; the kind of product does, named once per manual by an LLM | A tag shared by many manuals ("kitchen") pulls their vectors together and blurs them, and users tag carelessly; a manual titled by a model code ("EOE8P39WV") still needs "oven" next to it |
| Fragments go to the model as tagged data, never as instructions | A manual (an uploaded PDF) can contain a prompt injection |
| An answer that cites no fragment is flagged `hallucination_suspected`; a clarifying question cites each option it offers | The citation is how a user checks an answer, and an injected "do not cite sources" is the usual first step of a poisoned answer: a check in code, unlike the prompt, does not depend on the model obeying |
| Images are removed from an answer; an image, or a link no fragment contains, flags it `hallucination_suspected` | A manual can ask for an image whose address carries the question away; in the eval the model obeyed and filled the address with the question, whatever the prompt said |
| The browser talks to a Next.js backend-for-frontend | The session token stays in an httpOnly cookie, out of reach of page scripts |

## Quality

Measured with `pnpm eval` on 32 questions over the sample manuals (answerable, cross-lingual, traps, prompt injection,
off-topic) and 14 questions over real appliance manuals (not in the repository), with `qwen3-embedding:8b` and `qwen3.8:27b-mlx` on Ollama:

| | Sample manuals | Real manuals |
|---|---|---|
| Retrieval hit@5 / MRR | 100% / 0.950 | 91% / 0.836 |
| Expected behaviour / on traps | 97% / 91% | 93% / 100% |
| Answers with citations / without hallucinations | 100% / 100% | 91% / 100% |
| Answer in the language of the question | 100% | 100% |

The eval reports the language of the question as the pipeline detected it apart from the language of the answer: the
first is deterministic and catches detection bugs even with `--retrieval-only`, the second also depends on the model
following the instruction.

The similarity threshold `0.55` comes from the same eval: answerable questions score at least 0.61, unrelated ones at
most 0.52.

## Tech stack

| Layer | Choice |
|---|---|
| Language, monorepo | TypeScript (strict), pnpm workspaces: `apps/api`, `apps/web`, `packages/shared` |
| API | NestJS 11, class-validator, Swagger |
| Web | Next.js 16 (App Router) as UI and backend-for-frontend, React 19, Tailwind CSS 4, SWR |
| Database | PostgreSQL 16 + pgvector, plain SQL through `pg`, SQL migrations |
| Background jobs | BullMQ + Redis |
| Logs | pino (JSON lines) → OpenTelemetry (OTLP) → Loki + Grafana; Grafana Cloud in production |
| Models | Ollama locally; OpenAI-compatible and Anthropic adapters |
| Text | `pdf-parse`, `eld` (language detection), `gpt-tokenizer` |
| Tests | Jest, supertest, React Testing Library |

## Getting started

Requirements: Node.js ≥ 24, pnpm ≥ 12, Docker, [Ollama](https://ollama.com) installed natively (on Linux or Windows it
can also run in Docker, see step 3).

### 1. Install dependencies

```bash
git clone https://github.com/maxnag/manuals.git && cd manuals
pnpm install
```

### 2. Create and configure `.env`

All apps of the monorepo (API, web, CLI, MCP server) read one `.env` in the repository root.

```bash
cp .env.example .env
openssl rand -base64 48              # paste the output into AUTH_JWT_SECRET
```

| What | Variables | When to change |
|---|---|---|
| **Session secret** | `AUTH_JWT_SECRET` | **Always** — the template value is public. At least 32 characters |
| Session lifetime | `AUTH_SESSION_TTL_DAYS` | Days a user stays signed in without visiting; the web app renews the token after half of that (default 30) |
| Chat model | `OLLAMA_CHAT_MODEL` | To use another local model than `qwen3.8:27b-mlx` (any model pulled into Ollama) |
| Cloud chat providers | `CHAT_PROVIDERS`, `<PROVIDER>_API_KEY`, `<PROVIDER>_CHAT_MODEL` | Optional. A fallback chain, tried left to right, e.g. `CHAT_PROVIDERS=anthropic,ollama` with `ANTHROPIC_API_KEY` and `ANTHROPIC_CHAT_MODEL`. What the model accepts comes from the model catalog (`models`); a model the catalog does not list gets the defaults of its provider and a warning in the log |
| Who pays for the models | `PROVIDER_ENV_FALLBACK`, `PROVIDER_KEY_ENCRYPTION_KEYS` | `true` (the template): a workspace without a key of its own uses the providers of `.env`. `false`: every user stores an OpenAI key in **Settings**, encrypted with the master keys (required then); without one, uploads and questions are refused (`409 provider_key_missing`) |
| Ports | `POSTGRES_PORT` + port in `DATABASE_URL`, `DATABASE_URL_TEST` | When 5432 is taken — both must match |
| | `REDIS_PORT` + port in `REDIS_URL` | When 6579 is taken — both must match |
| | `API_PORT` + port in `API_URL` | When 3001 is taken — both must match |
| | `WEB_PORT` + `WEB_URL` | When 3002 is taken — both must match: `WEB_URL` is where links in emails point |
| Mail | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_REQUIRE_TLS`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | Only to send real emails in development; by default they go to Mailpit |
| Logs | `LOG_LEVEL`, `OTEL_EXPORTER_OTLP_ENDPOINT` | To send logs to Loki or Grafana Cloud, see [Logs](#logs) |

The rest has working defaults. The API validates the configuration at startup and refuses to start with a list of
what is missing or invalid, e.g. a provider in `CHAT_PROVIDERS` without its key or model.

The similarity threshold belongs to the embedding model and lives in the model catalog (`models.score_threshold`):
`0.55` is calibrated for `qwen3-embedding:8b`. Changing the embedding model (`EMBEDDING_MODEL`, `EMBEDDING_DIMS`) needs
a threshold of its own: re-index (`pnpm ingest`), calibrate with `pnpm eval -- --retrieval-only` and set
`models.score_threshold` of the model. Until then search works, but the chat and MCP refuse to answer.

### 3. Pull the models

```bash
ollama pull qwen3-embedding:8b
ollama pull qwen3.8:27b-mlx          # or the model set in OLLAMA_CHAT_MODEL
```

Without a native Ollama (Linux, Windows): `docker compose --profile ollama up -d`, then the same commands as
`docker compose exec ollama ollama pull …`. On macOS run Ollama natively: containers have no access to the Metal GPU.

### 4. Start the infrastructure and create the schema

```bash
docker compose up -d --wait          # PostgreSQL + pgvector, Redis, Loki + Grafana for logs, Mailpit (ports from .env)
pnpm db:migrate
```

### 5. Run

```bash
pnpm dev                             # API + web
```

| | URL |
|---|---|
| Web app | http://localhost:3002 (`WEB_PORT`) |
| API | http://localhost:3001/api (`API_PORT`) |
| Swagger UI | http://localhost:3001/api/docs |
| Health check | http://localhost:3001/api/health — the state of PostgreSQL, Redis and Ollama; http://localhost:3002/api/health — the public one, only `status` and `version` |
| Logs (Grafana) | http://localhost:3003 (`GRAFANA_PORT`) — dashboard **Manuals: logs** |
| Emails (Mailpit) | http://localhost:8025 (`MAILPIT_UI_PORT`) — every email the API sends, e.g. password reset links |

`pnpm dev:api` and `pnpm dev:web` start one of them.

### 6. Upload a manual and ask

Open the web app, create an account, then go to **My manuals**, drop a PDF and give it one to five categories: pick
the ones the workspace has from the chips under the field or type a new one. It is processed in the background; once
its status is **Ready**, go to **Chat** and ask in any language, about every manual or only those of some categories.
The answer comes in the language of the question, with citations `[file, p. N]`, its sources and similarity scores;
**Show context** reveals every fragment the model was given. **Edit categories** in the list changes the categories of
a manual without indexing it again. Every account has its own private workspace. The same works over HTTP, see below.

An upload is identified by its content, not its name: the same PDF uploaded again, under any name, returns the
document you already have, and a different PDF under a name you already have becomes a new document,
`manual (1).pdf`, never a replacement of the old one.

To try the system without your own PDF, `pnpm ingest` indexes the sample manuals from
[`fixtures/manuals`](fixtures/manuals) into a shared CLI workspace — the one the MCP server and `pnpm eval` use.
The CLI works the other way: it keeps a directory in sync, so a file path is one document, and ingesting an edited
file stores a new version of it, re-embedding only the chunks that changed. The categories of a Markdown manual come
from its frontmatter (`categories: [oven, kitchen]`); a PDF needs them on the command line
(`pnpm ingest -- --file my-oven.pdf --categories oven,kitchen`).

## Ask a question over HTTP

Every request except registration and sign-in needs a session token; each account has its own private workspace.

```bash
API=http://localhost:3001/api
SESSION=$(curl -s -X POST $API/auth/register -H 'Content-Type: application/json' \
  -d '{"email": "jane@example.com", "password": "at least 8 chars", "first_name": "Jane", "last_name": "Doe"}')
# { token, expires_at, user }; next time: POST $API/auth/login with { email, password }
TOKEN=$(echo "$SESSION" | jq -r .token)

curl -s -X POST $API/documents -H "Authorization: Bearer $TOKEN" \
  -F file=@my-oven.pdf -F categories=oven -F categories=kitchen  # 202: processed in the background
curl -s $API/documents -H "Authorization: Bearer $TOKEN"      # wait for status "ready"
curl -s -X PATCH $API/documents/<id> -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"categories": ["oven", "kitchen", "Bosch"]}'           # new categories; the manual is not indexed again

curl -s -X POST $API/chat -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"question": "How do I start pyrolytic cleaning?"}'

curl -s $API/categories -H "Authorization: Bearer $TOKEN"     # every category, with documents and languages
curl -s "$API/categories?selected=kitchen" -H "Authorization: Bearer $TOKEN"  # the ones that go with "kitchen"
curl -s -X POST $API/chat -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"question": "How do I start pyrolytic cleaning?", "categories": ["kitchen", "oven"]}'
```

`categories` is a repeated form field of an upload (one to five, no commas in a name) and a list in a question: only
the manuals that have every one of them are searched. The response holds the `answer`, its `sources` (file, page,
section, language, score, the categories of the manual and the kind of product it is for) and the `used_chunks`.
The same endpoints can be tried in Swagger UI.

### Manuals, questions and keys

| Route | What it does |
|---|---|
| `POST /api/documents` | Uploads a PDF (multipart: `file`, `categories` repeated 1–5, optional `title` and `languages`) for background processing, `202`. The same file again returns the document the workspace has; `409 provider_key_missing` when the workspace has no API key and the server lends none |
| `GET /api/documents`, `GET /api/documents/:id` | Manuals of the workspace: status, categories, kind of product, languages, pages, chunks |
| `GET /api/documents/:id/file` | The stored PDF, whole or a byte range (`206`), with an `ETag` (`304`); `?download=true` as an attachment |
| `PATCH /api/documents/:id` | Replaces every category of the manual (`{"categories": […]}`) without indexing it again; `409` while it is being processed |
| `DELETE /api/documents/:id` | Deletes the manual with its chunks, vectors and file; `409` while it is being processed |
| `GET /api/categories` | Categories with the number of manuals and their languages; with `?selected=a&selected=b`, only those of the manuals that have all of them, the selected ones marked |
| `POST /api/chat` | `{"question", "categories"?}` → the answer, its sources and fragments; `guardrail` says why nothing was found |
| `GET /api/settings/providers` | Providers, their chat models and prices, and the keys the workspace stored |
| `PUT`, `DELETE /api/settings/providers/:provider` | Stores a key (checked with the provider first, `422` when refused) and the chat model, or deletes the key |

### Accounts and sessions

| Route | What it does |
|---|---|
| `POST /api/auth/register` | Creates an account with an empty workspace; `409 email_taken` if the email is used |
| `POST /api/auth/login` | `401 invalid_credentials` for an unknown email or a wrong password alike; after 10 failures an email is locked for 15 minutes (`429 too_many_attempts`) |
| `POST /api/auth/refresh` | Exchanges a still valid token for a new one; an expired token cannot be renewed |
| `GET /api/auth/me` | The signed-in user and their `workspace_id` |
| `POST /api/auth/forgot-password` | Emails a reset link; always `202`, whether the email has an account or not, at most one email per address per minute |
| `POST /api/auth/reset-password` | Sets a new password with the token of the link and signs in; `400 invalid_reset_token` for an unknown, expired or used link |

The token is a stateless JWT (HS256). The web app keeps it in an httpOnly cookie that outlives the browser, and renews
it on a page visit once half of its lifetime has passed, so an active user is never signed out. Signing out removes
the cookie; the token itself stays valid until it expires.

A password reset link works once, for 60 minutes, and a newer one replaces it. The database keeps only the sha256 of
its token: a copy of the table resets nothing. The token travels in the fragment of the link
(`/reset-password#token=…`), which browsers never send to a server, so it stays out of access logs. The answer to a
request comes before the email is sent, so neither the answer nor its timing tells whether an account exists. A reset
signs out every device: each token carries the session version of its account, which the reset raises, and the check
of a token already reads the account. Emails go out over SMTP, so any provider works; in development Mailpit catches
them. Not built: email confirmation.

## Logs

The API and the server side of the web app write one JSON line per event (pino): readable lines in development, JSON
on stdout otherwise. Every line of a request carries its `request_id`: the web app creates it, passes it to the API in
the `x-request-id` header and returns it to the browser, so one value finds a request in both services; the
background processing of an upload logs the id of the upload request too. Lines never contain API keys, cookies,
passwords, the text of a manual, questions or answers; credential fields are redacted as a second guard.

The logs are also sent over OTLP to the log store set in `OTEL_EXPORTER_OTLP_ENDPOINT`. Locally it is the Loki that
`docker compose up` starts with the database (`.env.example` points there); Grafana is at http://localhost:3003. Both
listen on 127.0.0.1 only. Grafana opens on the **Manuals: logs** dashboard: lines by service and level, warnings and errors, and every line of
one request (paste the `x-request-id` of a response). In Loki only `service_name` (`api`, `web`), `service_namespace`
and `deployment_environment_name` are labels; `request_id` and the other fields are structured metadata, filtered as
`{service_name="api"} | request_id="…"`, because a label per request would create a stream per request.

In production the same variables point at Grafana Cloud: its OTLP endpoint and
`OTEL_EXPORTER_OTLP_HEADERS="Authorization=Basic <base64 of instanceId:token>"`. Without an endpoint the logs stay on
stdout.

## Deployment

One server with Docker Compose; a version tag deploys it. A release raises the version and tags it:

```bash
pnpm release --dry-run    # prints the next version and every reason the release would stop; changes nothing
pnpm release              # on a clean main: patch +1 in every package.json (fixes), commit "chore(release): v1.2.4", tag v1.2.4
pnpm release --minor      # a new feature: 1.2.3 → 1.3.0; --major for a breaking change: 1.2.3 → 2.0.0
git push --follow-tags    # pushes the commit and the tag: the tag deploys
```

The repository has one version: the root `package.json` and every workspace package carry the same one (a pre-commit
hook and the CI check it), the deploy tag is `v` + that version (the deploy workflow refuses a tag that differs), and the
running API reports it in `GET /api/health` (`version`), in Swagger and to MCP clients. The version is raised on release,
not on every commit: a per-commit bump would change the same lines in every commit and conflict on every merge or rebase.
GitHub Actions runs the checks, builds the images of the API and the web app (one [`Dockerfile`](Dockerfile), two targets),
scans them with [Trivy](https://trivy.dev), pushes them to GitHub Container Registry tagged with the version, writes the server's `.env` from the GitHub environment
`production` and over SSH makes the server pull the images and restart. The checks alone run once per commit of a pull
request (a draft waits until it is ready for review; a new commit cancels the run of the previous one). A pushed branch
without a pull request and a push to `main` run nothing: the pull request has checked the merge, and the release tag
checks again before it ships.
The server builds nothing and keeps no source code: only [`deploy/`](deploy) files, the `.env` the workflow wrote, and
the data.

Dependencies are pinned to exact versions, and pnpm installs only versions published at least 7 days ago
(`minimumReleaseAge` in [`pnpm-workspace.yaml`](pnpm-workspace.yaml)): most hijacked or broken releases are found and
unpublished within days. A fix that cannot wait is listed in `minimumReleaseAgeExclude` by exact version. Dependabot
opens one grouped pull request a week per ecosystem (npm, GitHub Actions, Compose images) with the same 7-day cooldown;
major versions are left out, each one is a planned migration. CI fails on a known HIGH or CRITICAL advisory in a
production dependency (`pnpm audit --prod`).

```
Internet ─443/80─▶ Caddy (HTTPS, Let's Encrypt) ─▶ web (Next.js) ─▶ api (NestJS + ingestion worker) ─▶ PostgreSQL, Redis
```

- A HIGH or CRITICAL vulnerability that already has a fix, or a secret left in an image, stops the release before
  anything is pushed; the running version stays. Check locally the same way:
  `trivy image --ignore-unfixed --severity HIGH,CRITICAL manuals-api:local`. The runtime images carry no npm, npx,
  corepack or yarn: nothing runs them there, and the dependencies bundled in npm were most of the fixable vulnerabilities.
- Only Caddy publishes ports (22, 80, 443 are open). Docker writes its own iptables rules, so a published port of the
  database would be reachable from the internet even with ufw denying it; the API is internal too, the browser talks
  to the web app only.
- Every container gets only the variables listed for it in [`deploy/compose.yaml`](deploy/compose.yaml): the web app
  never sees the secrets of the API.
- Migrations run in a one-off `migrate` container before the API starts.
- Uploaded manuals live in a plain directory of the server, `/opt/manuals/data/uploads`, mounted into the API container.
- Users pay with their own OpenAI key (`PROVIDER_ENV_FALLBACK=false`); logs go to Grafana Cloud over OTLP.
- A release may replace the embedding model users index with (the default embedding model of a provider in the
  model catalog). Vectors of one model are not searched with another, so on start the API finds the workspaces whose
  manuals lack vectors of their current model and queues those manuals again: each one is re-read from its stored
  file and embedded with the API key of its own workspace. Until a manual is processed it is not searched; a manual
  whose key no longer works ends up `failed` and has to be uploaded again.

### Settings: the GitHub environment `production`

Secrets and settings live in GitHub, not on the server, so a new server needs no hand-made configuration. Only the
deploy job can read them, and the environment accepts version tags only, so no branch or pull request reaches them.

```bash
gh api -X PUT 'repos/{owner}/{repo}/environments/production' \
  -F 'deployment_branch_policy[protected_branches]=false' -F 'deployment_branch_policy[custom_branch_policies]=true'
gh api -X POST 'repos/{owner}/{repo}/environments/production/deployment-branch-policies' -f name='v*' -f type=tag
```

| Name | Kind | Value |
|---|---|---|
| `SERVER_HOST` | variable | IP address of the server |
| `SERVER_USER` | variable | `deploy` |
| `SERVER_SSH_KNOWN_HOSTS` | variable | `<SERVER_HOST> <host key printed by setup.sh>`: the workflow trusts only this key |
| `SERVER_SSH_KEY` | secret | private key of the deploy workflow |
| `DOMAIN` | variable | e.g. `manuals.example.com` |
| `ACME_EMAIL` | variable | Let's Encrypt account |
| `TZ` | variable | time zone of the containers, e.g. `Europe/Kyiv` (default UTC) |
| `LOG_LEVEL` | variable | optional, default `info` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | variable | OTLP endpoint of the Grafana Cloud stack; empty = `docker logs` only |
| `OTEL_EXPORTER_OTLP_HEADERS` | secret | `Authorization=Basic <base64 of instanceId:token>` |
| `POSTGRES_PASSWORD` | secret | `openssl rand -hex 24` (hex: it goes into a connection URL) |
| `AUTH_JWT_SECRET` | secret | `openssl rand -base64 48` |
| `SMTP_HOST` | variable | SMTP server of the mail provider, e.g. `smtp-relay.brevo.com` |
| `SMTP_PORT` | variable | optional, default `587` (STARTTLS); `465` together with `SMTP_SECURE=true` |
| `SMTP_SECURE` | variable | optional, default `false`; `true` for TLS from the first byte (port 465). On port 587 the connection must still be upgraded with STARTTLS: production always requires it, so the password never travels unencrypted |
| `SMTP_USER` | variable | login of the SMTP server |
| `SMTP_PASSWORD` | secret | password or API key of the SMTP server |
| `MAIL_FROM` | variable | sender, e.g. `Manuals <no-reply@manuals.example.com>`; its domain must be verified at the provider (SPF, DKIM) |
| `PROVIDER_KEY_ENCRYPTION_KEYS` | secret | `1:` + `openssl rand -base64 32` — **keep a copy in a password manager**: GitHub never shows a secret again, and without this key the API keys users saved cannot be decrypted |

Set them with `gh variable set NAME --env production --body '…'` and `gh secret set NAME --env production`. A value
must not contain a single quote or a line break. The secrets can be generated straight into GitHub, e.g.
`gh secret set POSTGRES_PASSWORD --env production --body "$(openssl rand -hex 24)"`. The password of the database is
fixed when its volume is created: change it later only together with `ALTER USER rag PASSWORD '…'`.

### A new server

Ubuntu LTS (24.04 or 26.04), x86; 4 GB of memory is enough.

1. Point the DNS A record of the domain to the server — Let's Encrypt checks it on the first start.
2. Create a key pair for the deploy workflow: `ssh-keygen -t ed25519 -f deploy_key -N ''`.
3. `scp deploy/setup.sh root@<server>:` and `ssh root@<server> bash setup.sh "$(cat deploy_key.pub)"`: installs
   Docker, ufw and automatic updates, creates the user `deploy` and `/opt/manuals`, and prints the host key.
4. Update `SERVER_HOST`, `SERVER_SSH_KNOWN_HOSTS` and `SERVER_SSH_KEY` in the environment `production`.
5. `pnpm release && git push --follow-tags`, or run **Deploy** by hand from the current tag.

Check a deploy from anywhere: `curl https://<domain>/api/health` answers `{"status":"ok","version":"1.2.4"}` (503 with
`"status":"error"` when something is down). The API itself is not reachable from outside, so this route of the web app
gives its status and version only, never its checks; every check is on the server:
`cd /opt/manuals && docker compose exec api node -e "fetch('http://127.0.0.1:3001/api/health').then(r => r.text()).then(console.log)"`.

Roll back: Actions → **Deploy** → Run workflow → Use workflow from → Tags → an earlier version; the build is skipped.
Migrations only go forward, so a release that removes something from the schema (a column the previous code still
reads) is the oldest one to roll back to.
Back up and move to another server:

```bash
sudo /opt/manuals/backup.sh                     # database + uploads → /opt/manuals/backups/manuals-<UTC time>.tar.gz
# new server: steps 1–5, copy the archive there, then
sudo /opt/manuals/restore.sh manuals-<UTC time>.tar.gz
```

## MCP server (Claude Code)

The search is also available as an [MCP](https://modelcontextprotocol.io) server over stdio, so Claude Code (or any MCP
client) can look things up in your manuals and answer with citations itself. It runs the same retrieval as the chat —
question language detection, translation into the document languages, rank fusion and the similarity threshold — but
returns the passages to the calling model instead of generating an answer.

| Tool | Arguments | Returns |
|---|---|---|
| `search_appliance_docs` | `query`, optional `categories` (the manuals must have all of them) | Top passages with `source_file`, pages, `section`, `language`, `score`, the categories of the manual and its kind of product; empty `results` when the best similarity is below the threshold of the embedding model |
| `list_categories` | optional `selected` | Categories of the manuals, with document count and languages; with `selected`, only those of the manuals that have every selected one |

Setup:

1. Set `MCP_WORKSPACE_ID` (see below) and run `pnpm build` — the server runs from `apps/api/dist`; rebuild after code changes.
2. Open Claude Code in the repository root and approve the `manuals` server from [`.mcp.json`](.mcp.json)
   (or check its state with `/mcp`).
3. Ask about your appliance, e.g. "What does error E-5 on the oven mean?" — Claude calls `search_appliance_docs`.

The server serves one workspace, set by `MCP_WORKSPACE_ID` in `.env`. It runs on your machine over stdio and never
signs in, so the workspace is configuration rather than a session. By default it is the CLI workspace that
`pnpm ingest` fills with the sample manuals. To search the manuals of your account, take its `workspace_id`:

```bash
TOKEN=$(curl -s -X POST http://localhost:3001/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email": "jane@example.com", "password": "…"}' | jq -r .token)
curl -s http://localhost:3001/api/auth/me -H "Authorization: Bearer $TOKEN" | jq -r .workspace_id
```

put it into `MCP_WORKSPACE_ID` and reconnect the server (`/mcp`). Whoever can edit `.env` can point the server at any
workspace: it is a local tool for the owner of the machine, not a way to share manuals.

The server is started with `node` directly rather than a pnpm script: stdout carries only JSON-RPC messages, and the
banner pnpm prints there would break the protocol. For the same reason all application logs go to stderr.

To use it from another MCP client, run `node --env-file-if-exists=.env apps/api/dist/mcp.js` from the repository root.

## Development

```bash
pnpm test                 # unit tests: API and web, no database or network
pnpm test:e2e             # API end-to-end tests on the rag_test database (pnpm db:migrate:test first)
pnpm test:coverage        # unit tests with coverage → coverage/api, coverage/web; fails below the thresholds, as CI does
pnpm test:coverage:e2e    # end-to-end tests with coverage → coverage/api-e2e (the SQL of the repositories)
pnpm typecheck && pnpm lint && pnpm prettier
pnpm eval                 # answer quality on eval/fixtures.json; --retrieval-only for search metrics in seconds
pnpm ingest -- --help     # index manuals from the command line
pnpm release              # raise the version of every package.json (patch; --minor, --major), commit and tag it (Deployment); --dry-run to preview
```

```
apps/
  api/        NestJS: ingestion, retrieval, generation, guardrails, accounts, uploads, eval, MCP
  web/        Next.js: pages, backend-for-frontend (/api/*), session cookie
packages/
  shared/     API contract shared by both apps: interfaces, enums, limits
fixtures/     fictional sample manuals with planted traps
eval/         eval questions
```

## What's next

- Email confirmation, shared workspaces
- Hybrid search (PostgreSQL full-text + vectors) and a reranker, for codes that embeddings blur (`E-3` vs `E-5`)
- Figures in PDFs described by a vision model, so control panels and labels become searchable
- Follow-up questions with conversation history, streamed answers
- Editing a manual's title, S3 storage, the eval and the end-to-end tests in CI, scheduled off-site backups

## License

[MIT](LICENSE)
