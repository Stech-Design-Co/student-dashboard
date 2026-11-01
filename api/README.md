# api (not built yet)

Placeholder for the FastAPI service that will replace the mock data source. It mirrors `contracts/`:

| Endpoint | Purpose |
|---|---|
| `GET /snapshot` | current `Snapshot` for the dashboard |
| `POST /mutations` | batch of `Mutation` from the browser log; returns acknowledged `mid`s |
| `POST /ingest/assignments`, `/ingest/exams`, `/ingest/events` | Hermes/n8n push Canvas and calendar data in contract shape |
| `POST /ingest/usage` | Claude usage windows, pushed by the Ribbon mod on the laptop or a poller next to the `claude-rc` container on the E15 |

Storage: SQLite. Runs on the homelab behind Tailscale; no public exposure. Not in scope for the first build.
