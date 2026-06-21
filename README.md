# MarketMind

MarketMind is a market structure analysis platform focused on explaining market behavior instead of predicting price.

## Current Status

Stage 0 scaffold:
- Monorepo structure
- FastAPI backend skeleton
- Next.js frontend skeleton
- Docker Compose baseline
- Project docs under `DOC/`

## Key Principles

- Explain market structure
- Do not predict price
- Keep outputs verifiable
- Keep rules extensible

## Workspace Layout

```text
DOC/            Project docs
apps/api/       FastAPI backend
apps/web/       Next.js frontend
engine/         Analysis engine
workers/        Async jobs
shared/         Shared schemas and utilities
infra/          Docker and database assets
```

## Next Step

Implement Binance data ingestion, then the first analysis pass for BTC, ETH, and SOL.

## Local Development

Recommended editable install flow:

```bash
pip install -e apps/api -e engine
```

Then run the backend with:

```bash
uvicorn marketmind_api.main:app --reload --app-dir apps/api/src
```

To create database tables after setting `DATABASE_URL`:

```bash
python -m marketmind_api.scripts.init_db
```

To seed the base market list:

```bash
python -m marketmind_api.scripts.seed_markets
```

To initialize a fresh local runtime in one step:

```bash
python -m marketmind_api.scripts.setup_local
python -m marketmind_api.scripts.setup_local --bootstrap-latest
python -m marketmind_api.scripts.setup_local --start-time 2026-06-01T00:00:00+00:00 --end-time 2026-06-19T00:00:00+00:00
```

To bootstrap Binance latest snapshots or backfill a range:

```bash
python -m marketmind_api.scripts.bootstrap_binance
python -m marketmind_api.scripts.bootstrap_binance --start-time 2026-06-01T00:00:00+00:00 --end-time 2026-06-19T00:00:00+00:00
```

To enable exchange-driven realtime streaming, set `ENABLE_BINANCE_STREAMS=true` and make sure `websockets` is installed.

Local startup checklist:
1. Copy `.env.example` to `.env`
2. Set `DATABASE_URL`, `REDIS_URL`, and `ENABLE_BINANCE_STREAMS=true`
3. Start PostgreSQL and Redis from `docker-compose.yml`
4. Run `python -m marketmind_api.scripts.setup_local --bootstrap-latest`
5. Start the API and web app

If you want a clean historical fill first, use:

```bash
python -m marketmind_api.scripts.setup_local --start-time 2026-06-01T00:00:00+00:00 --end-time 2026-06-19T00:00:00+00:00
```

## Docker One-Click

This repo now includes a single compose flow for local startup:

```bash
docker compose up --build
```

That will start:
- PostgreSQL
- Redis
- one-time init/seeding
- API server
- web app

The compose stack uses:
- `infra/docker/api.Dockerfile`
- `infra/docker/web.Dockerfile`

If you want to disable Binance streaming while testing Docker startup, set `ENABLE_BINANCE_STREAMS=false` in the compose environment or in `.env`.

## One-Click Local Launch

For the local desktop workflow, use the launcher at:

```bash
launch-marketmind.cmd
```

It will:
- stop any existing listeners on ports `3000` and `8000`
- start the API in production mode
- start the web app in production mode
- open `http://localhost:3000/` once both services are ready

If the launcher reports a database warning, the current local fallback is to keep serving the UI and ignore readonly SQLite writes during paper-state refresh.

See also: [`D:\AI_project\PRD\HANDOFF.md`](D:\AI_project\PRD\HANDOFF.md)
