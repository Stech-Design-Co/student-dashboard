# Running the dashboard locally

For a plain browser tab on your own machine, with live reload while files change.
Everything runs from the `web` folder of the repo. Windows PowerShell shown; any shell works.

## One-time setup

1. Node 20.19 or newer. Check:
   ```powershell
   node --version
   ```
   If that errors, install the LTS build from nodejs.org, then close and reopen PowerShell.

2. Clone the repo, then install the app's packages. **`web` is the folder every npm command runs from:**
   ```powershell
   git clone https://github.com/Stech-Design-Co/student-dashboard.git
   cd student-dashboard\web
   npm install
   ```

## Every time

From `web`:

```powershell
npm run dev
```

It prints `Local: http://localhost:5173/`. Open that in a browser. Leave the window open; Ctrl+C stops it.
Edits to files under `web/src` show up in the browser without a restart.

## After new commits

From `web`:

```powershell
git pull
```

Then refresh the browser. Run `npm install` again only if `package.json` changed (git will say so in the pull output).

## Useful extras

| Want | Do |
|---|---|
| Test the usage color thresholds | add `?session=95&weekly=80` to the URL |
| See an empty, crowded, loading or failed dashboard | add `?state=empty`, `busy`, `heavy` (a full semester), `loading` or `error` to the URL |
| Reset saved checks, order, tasks and settings | browser dev tools → Application → Local Storage → delete the `sd.*` keys. With the API, what it keeps (settings too) comes back |
| Open it on your phone | `npm run dev -- --host`, then open the `Network:` address it prints. Everyone on that network can reach it, so only at home, and stop it after. With the local API, start that with `ALLOWED_HOSTS` set to `localhost,127.0.0.1,<that address without the port>` (PowerShell: `$env:ALLOWED_HOSTS = "..."`). Signing in won't work there, because browsers keep the sign-in only over HTTPS or on `localhost`; use the sample data, or [Tailscale Serve](self-hosting.md#open-it-on-your-own-devices) |
| See Atrium and Liquid, the two hidden themes | they are only in a build, or a dev server, made with `VITE_ALL_THEMES=1` (PowerShell: `$env:VITE_ALL_THEMES = "1"`). Then choose one in Settings > Appearance. Their checks, `npm run home:check` and `npm run glass:check`, make such a build themselves |
| Production build in a folder | `npm run build` → `web/dist/` |
| The screenshot and layout checks | `npm run screenshots`; for Blueprint `npm run blueprint:check`; for its agenda, renaming, menus and hover `npm run agenda:check`; for the three pages `npm run pages:check`; for a week of use against the real API and database `npm run real:check`, and for accounts, passkeys and two people in one browser `npm run login:check`, and for undo and the History page `npm run history:check`, for repeating events and your own calendars `npm run series:check`, for spreadsheets `npm run import:check`, for agents and messages `npm run agents:check`, and for emails in full and their card `npm run mail:check` (all seven need Python with `api/requirements.txt`); for speed `npm run speed:check`; for the movable panes `npm run panes:check`; frame times while dragging, on the real graphics card, `node scripts/smooth-check.mjs` (needs a preview running; default address port 5181) |

## If it fails

- `ENOENT ... package.json`: you are not in `web`. `cd` there.
- `'vite' is not recognized`: `npm install` has not run in this folder yet.
- Port 5173 in use: Vite picks the next free port and prints it; use that one.

## Optional: local API

The default `npm run dev` uses mock data in the browser and needs nothing else. To try the stub backend (`api/`), use two terminals.

Terminal 1, from `api` (PowerShell), with Python 3.12 or newer:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app:app --port 8787
```

Terminal 2, from `web`:

```powershell
$env:VITE_DATA_SOURCE = "http"
npm run dev
```

The API wants you to sign in. From `api`, with the same `DATA_DIR` if you set one, print a link for your account; `DASHBOARD_URL` makes it point at the dev server:

```powershell
$env:DASHBOARD_URL = "http://localhost:5173"
python -m login invite
```

Passkeys only work when the API itself was started with that `DASHBOARD_URL` too.

(macOS/Linux: `VITE_DATA_SOURCE=http npm run dev`.) Vite proxies `/api` to `http://127.0.0.1:8787`, where the routes are under `/api` too. To make it permanent, copy `web/.env.example` to `web/.env.local` and set `VITE_DATA_SOURCE=http`.

| Behavior | Detail |
|---|---|
| Several people in one browser | each has their own keys, `sd.<id>.…`; `sd.who` holds the id of the one signed in. Signing out deletes that person's keys. If the session ended by itself, unsent changes stay and are sent after they sign in again |
| Tab left open | fetches again every minute while it's on screen, and at once when you come back to it |
| API stopped | the app shows the last data it got and says how old it is (with nothing saved yet, it says it can’t load), and reloads by itself when the API is back; your changes queue in `sd.<id>.outbox.v1` and send when the API is back (retry every 30 s) |
| Sample data in the API | `npm run api:seed` from `web`; without it the API starts empty |
| Reset API data | stop the API, empty the folder `api\data` except `.gitignore` (or the one in `DATA_DIR`). With only `dashboard.db` gone and copies still in `backups`, the API refuses to start over |
| Reset queued changes | delete the `sd.<id>.outbox.v1` key in Local Storage |
| Reset the saved copy, or the refused changes | delete `sd.<id>.last.v1`, or `sd.<id>.refused.v1` |
| Display settings (layout, colours, list order, hidden calendars and so on) | kept per person by the API, so every browser shows the same. `sd.<id>.ui.v2` is this browser's copy, used for the first paint and while offline; `sd.<id>.prefs.v1` is what the API is known to have, and where the two differ is still to be sent |

## Scripts

All from `web/`. The checks in a browser use Microsoft Edge, on every system:

| Script | What |
|---|---|
| `npm run build` | typecheck + production build to `web/dist/` |
| `npm run typecheck` | `tsc` only |
| `npm test` | saving: two tabs, damaged data, undo, the outbox; event times. The API has its own: `python -m unittest` in `api/`; `python break_it.py` there takes the protections of login, history, spreadsheets, agents and messages away one by one and expects those tests to fail |
| `npm run contracts:check` | validates `contracts/examples/*.json` and the live mock fixtures against the JSON Schemas |
| `npm run screenshots` | builds, serves, screenshots six states into `web/.shots/`, fails on layout breaks |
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
| `npm run docs:check` | the docs website: every page, its links, search, and the box that fills in address and key. Needs `npm install` in `docs/` |
| `npm run docs:pictures` | takes the pictures of the docs again, of made-up data. Needs Python with `api/requirements.txt` |
| `npm run speed:check` | how long the heavy semester takes to open, switch pages, filter and drag |
| `npm run api:seed` | fills the local API's database (`api/data/dashboard.db`) with the full mock snapshot dated from today; `-- --force` to replace real changes |

Dev aid: `?session=95&weekly=80` on the URL overrides the mock usage percentages to check the color thresholds. `?state=empty`, `busy` (60 assignments, very long names, overlapping events), `heavy` (80 assignments, 12 exams, 400 events), `loading` or `error` shows that state.

GitHub runs `typecheck`, `test`, `contracts:check` and the server's tests (`python -m unittest` in `api/`) at every push to `main` or `beta` and on every pull request (`.github/workflows/tests.yml`).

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
docs/           the guides, and the website made from them (.vitepress/)
```

## Swapping the data source

`web/src/main.tsx` constructs one `DataSource` (`web/src/data/source.ts`). The mock source serves fixtures
dated relative to today and keeps every user action as a mutation in `localStorage["sd.mutations.v1"]`.
`VITE_DATA_SOURCE=http` switches to `HttpSource`, which loads from the local API, queues mutations in
`localStorage["sd.<id>.outbox.v1"]` (one per account) and posts them, showing the last real data if the API is down (with none saved yet, it says it can’t load). Any source
implements the `DataSource` interface; the UI and the reducer (`web/src/data/reduce.ts`)
stay as they are. Field definitions and rules: [contracts/README.md](https://github.com/Stech-Design-Co/student-dashboard/blob/main/contracts/README.md).

## The docs

`docs/` is the only place the guides are written, and the docs website is made from it with [VitePress](https://vitepress.dev). From `docs`:

```powershell
npm install
npm run dev
```

| What | Where |
|---|---|
| The project's name, the menu, the address | `docs/.vitepress/config.ts`, the name at the top |
| The colors | the first block of `docs/.vitepress/theme/blueprint.css`: the accent is one line for light and one for dark |
| The start page | `docs/index.md` |
| The box that fills in address and key on "Connect an agent" | `docs/.vitepress/theme/ConnectBox.vue`. It looks for `https://my-server.example.ts.net` and `<key>` in the page's code |
| The pictures | from `web`: `npm run docs:pictures`, or with another accent `npm run docs:pictures -- orange` |
| The check | from `web`: `npm run docs:check` builds the site and goes through every page and the box |

The app links to the website from Settings > About and from its agent settings; the address is in `web/src/components/Settings/parts.tsx`.
