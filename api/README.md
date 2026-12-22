# api

Local-only FastAPI stub that mirrors `contracts/`. The web app uses it when built with `VITE_DATA_SOURCE=http`; by default the app still uses the mock source and never calls this.

**No auth.** It binds to `127.0.0.1` and must stay that way until the homelab version (Tailscale, SQLite) is built. Do not expose it.

## Run

macOS / Linux:

```bash
cd api
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --port 8787
```

Windows PowerShell:

```powershell
cd api
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app:app --port 8787
```

If PowerShell refuses to run the activate script, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or skip activation and call `.\.venv\Scripts\uvicorn.exe app:app --port 8787`.

Needs Python 3.11+. Pinned versions are in `requirements.txt`.

First run seeds from the small `contracts/examples/snapshot.json`. For the full mock data dated from today, stop the API and run `npm run api:seed` from `web/` first. Point the web app at the API with `VITE_DATA_SOURCE=http` (see `docs/dev.md`).

## Endpoints

| Endpoint | Body | Effect |
|---|---|---|
| `GET /snapshot` | none | current `Snapshot` |
| `POST /mutations` | JSON array of `Mutation` | applies each (port of `web/src/data/reduce.ts`); returns `{"acknowledged": [mid, ...]}` |
| `POST /ingest/{kind}` | see below | replaces that collection wholesale; returns `{"replaced": kind, "count": n}` |

`kind` is `assignments`, `exams`, `events`, `calendars` (bodies are arrays of the matching record) or `usage` (body is one `Usage` object). Unknown kind: 404. Invalid body: 422 with up to 10 messages. Bodies are validated against `contracts/*.schema.json`.

**Mutation idempotency.** Applied `mid`s are stored in the state file. A mutation whose `mid` was already applied is skipped but still acknowledged, so the browser can safely resend its outbox after a lost response.

**Ingest semantics.** Replace, not merge: `POST /ingest/events` with `[]` deletes every event, including ones added from the UI. Whoever pushes (Hermes, n8n) owns the whole collection. It does not check that event `calendarId`s exist in `calendars`; push calendars first.

## State

`data/state.json` holds `{snapshot, applied}`. It is created on first request from `contracts/examples/snapshot.json`, written atomically (temp file, then rename), and git-ignored. Delete it to reset. Each save first copies the previous state to `data/state.bak.json`; if `state.json` turns out damaged, the API keeps it as `state.damaged-<time>.json` and goes back to that copy. With no usable copy it answers 503 instead of starting over.

## Not built

SQLite, auth, pagination, snapshot history, and ingest merge. When you change a mutation in `reduce.ts`, change `apply_mutation` in `app.py` too; `python -m unittest` (in `api/`) checks that the two agree.
