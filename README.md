# Student Dashboard

Sid's desktop dashboard: week-first calendar, assignments, exams, to-dos and Claude usage, built from the
"Dashboard Wireframes" design canvas (source in `reference/`). `PLAN.md` is the build plan and the brief
every sub-agent followed. Decisions and status live in the vault note (`vault-changes/Projects/student-dashboard.md`).

## Status and running

`STATUS.md` shows the phase we are in. `DEV.md` is the step-by-step for a local dev server.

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
| `npm run contracts:check` | validates `contracts/examples/*.json` and the live mock fixtures against the JSON Schemas |
| `npm run screenshots` | builds, serves, screenshots six states into `reference/screenshots/`, fails on layout breaks |
| `npm run api:seed` | fills the local API (`api/data/state.json`) with the full mock snapshot dated from today; run with the API stopped |

Dev aid: `?session=95&weekly=80` on the URL overrides the mock usage percentages to check the color thresholds.

## Layout

```
contracts/      JSON Schemas (the data contract) + examples + README
web/            Vite + React + TypeScript app
  src/data/     types, reducer, DataSource interface, storage, derive, mock source + fixtures, provider
  src/data/http/ HttpSource (talks to api/)
  src/components/{Lists,Usage,Calendar,Settings}/
  src/styles/   tokens, base, liquid.css (Atrium Liquid theme)
api/            local FastAPI stub: snapshot, mutations, /ingest/* (loopback, no auth)
reference/      wireframe sources, screenshots, reviews/ (interface and motion reviews)
vault-changes/  updated vault notes, copy by hand into the vault
```

## Swapping the data source

`web/src/main.tsx` constructs one `DataSource` (`web/src/data/source.ts`). The mock source serves fixtures
dated relative to today and keeps every user action as a mutation in `localStorage["sd.mutations.v1"]`.
`VITE_DATA_SOURCE=http` switches to `HttpSource`, which loads from the local API, queues mutations in
`localStorage["sd.outbox.v1"]` and posts them, falling back to mock data if the API is down. Any source
implements `load()`, `commit()`, `pending()` and `clear()`; the UI and the reducer (`web/src/data/reduce.ts`)
stay as they are. Run steps: `DEV.md`. Field definitions and rules: `contracts/README.md`.
