# Student Dashboard

A desktop dashboard for students: week-first calendar, assignments, exams, to-dos and Claude usage, built from the
"Dashboard Wireframes" design canvas (source in `design/`).

**Alpha (0.4.0-alpha): not ready for others to use yet.** Licensed under the [AGPL-3.0](LICENSE).

## Status and running

`docs/dev.md` is the step-by-step for a local dev server.
To let Claude Code or another agent fill it: [docs/agents.md](docs/agents.md).
To host it on your own server (everyone gets their own account): [docs/self-hosting.md](docs/self-hosting.md).
The login is new and nobody outside the project has tested it, so keep it on a private network.

## Run

```bash
cd web
npm install
npm run dev          # http://localhost:5173
```

Other scripts, all from `web/`:

| Script | What |
|---|---|
| `npm run build` | typecheck + production build to `web/dist/` |
| `npm run typecheck` | `tsc` only |
| `npm test` | saving: two tabs, damaged data, undo, the outbox; event times. The API has its own: `python -m unittest` in `api/`; `python break_it.py` there takes the protections of login, history, spreadsheets, agents and messages away one by one and expects those tests to fail |
| `npm run contracts:check` | validates `contracts/examples/*.json` and the live mock fixtures against the JSON Schemas |
| `npm run screenshots` | builds, serves, screenshots six states into `design/screenshots/`, fails on layout breaks |
| `npm run blueprint:check` | Blueprint in every view, state and pop-up at seven sizes, dark and light, into `web/.shots/`; fails on layout breaks, console errors or blur in a panel. Optional arguments: folder, name filter |
| `npm run daily:check` | offline, refused changes, load errors and event times against a made-up API, in all three themes. Optional arguments: folder, name filter |
| `npm run pages:check` | uses Planner, Assignments and Emails like a person in all three themes, and takes pictures of every state into `web/.shots/`. Optional arguments: folder, name filter |
| `npm run real:check` | a week of use against the real API and database. Needs Python with `api/requirements.txt` |
| `npm run agents:check` | agents and messages against the real API: a key made in Settings, used on `/mcp`, the reading switches, webhook messages, real emails. Needs Python with `api/requirements.txt` |
| `npm run mail:check` | emails in full against the real API: rows, the card and its draft, Settings > Emails, phone and light. Needs Python with `api/requirements.txt` |
| `npm run history:check` | the History page against the real API: what changed in words, undo, restore, erase, two people. Needs Python with `api/requirements.txt` |
| `npm run series:check` | repeating events, calendars of your own and their rows on History, against the real API. Needs Python with `api/requirements.txt` |
| `npm run import:check` | the Import and export page against the real API: there and back, pasted tables, choices, a lost connection, 2,000 rows. Needs Python with `api/requirements.txt` |
| `npm run login:check` | accounts in a real browser against the real API: invite, sign-in, two people in one browser, passkeys. Needs Python with `api/requirements.txt` |
| `npm run speed:check` | how long the heavy semester takes to open, switch pages, filter and drag |
| `npm run api:seed` | fills the local API's database (`api/data/dashboard.db`) with the full mock snapshot dated from today; `-- --force` to replace real changes |

Dev aid: `?session=95&weekly=80` on the URL overrides the mock usage percentages to check the color thresholds. `?state=empty`, `busy` (60 assignments, very long names, overlapping events), `heavy` (80 assignments, 12 exams, 400 events), `loading` or `error` shows that state.

## Layout

```
contracts/      JSON Schemas (the data contract) + examples + README
web/            Vite + React + TypeScript app
  src/data/     types, reducer, DataSource interface, storage, derive, mock source + fixtures, provider
  src/data/http/ HttpSource (talks to api/)
  src/components/{Lists,Usage,Calendar,Settings}/
  src/styles/   tokens, base, liquid.css and blueprint.css (themes)
tools/          claude_usage.py: your Claude limits to the dashboard (docs/claude-usage.md)
api/            local FastAPI app: /api/snapshot, mutations, profile, ingest (SQLite), accounts and keys, spreadsheets, agents at /mcp
design/         wireframe sources, screenshots, reviews/ (interface and motion reviews)
docs/           running it locally, what an import may change, the plan for going live
```

## Swapping the data source

`web/src/main.tsx` constructs one `DataSource` (`web/src/data/source.ts`). The mock source serves fixtures
dated relative to today and keeps every user action as a mutation in `localStorage["sd.mutations.v1"]`.
`VITE_DATA_SOURCE=http` switches to `HttpSource`, which loads from the local API, queues mutations in
`localStorage["sd.<id>.outbox.v1"]` (one per account) and posts them, showing the last real data if the API is down (with none saved yet, it says it can’t load). Any source
implements the `DataSource` interface; the UI and the reducer (`web/src/data/reduce.ts`)
stay as they are. Run steps: `docs/dev.md`. Field definitions and rules: `contracts/README.md`.
