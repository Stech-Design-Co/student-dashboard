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
| Production build in a folder | `npm run build` → `web/dist/` |
| The screenshot and layout checks | `npm run screenshots`; for Blueprint `npm run blueprint:check`; for its agenda, renaming, menus and hover `npm run agenda:check`; for the three pages `npm run pages:check`; for a week of use against the real API and database `npm run real:check`, and for accounts, passkeys and two people in one browser `npm run login:check`, and for undo and the History page `npm run history:check`, for repeating events and your own calendars `npm run series:check`, for spreadsheets `npm run import:check`, and for agents and messages `npm run agents:check` (all six need Python with `api/requirements.txt`); for speed `npm run speed:check`; for Atrium's and Liquid's Home `npm run home:check`; for the movable panes in all three `npm run panes:check`; for Liquid's glass `npm run glass:check`; frame times while dragging, on the real graphics card, `node scripts/smooth-check.mjs` (needs a preview running; default address port 5181) |

## If it fails

- `ENOENT ... package.json`: you are not in `web`. `cd` there.
- `'vite' is not recognized`: `npm install` has not run in this folder yet.
- Port 5173 in use: Vite picks the next free port and prints it; use that one.

## Optional: local API

The default `npm run dev` uses mock data in the browser and needs nothing else. To try the stub backend (`api/`), use two terminals.

Terminal 1, from `api` (PowerShell):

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
| Tab left open | fetches again every 5 minutes while it's on screen, and at once when you come back to it after longer |
| API stopped | the app shows the last data it got and says how old it is (with nothing saved yet, it says it can’t load), and reloads by itself when the API is back; your changes queue in `sd.<id>.outbox.v1` and send when the API is back (retry every 30 s) |
| Sample data in the API | `npm run api:seed` from `web`; without it the API starts empty |
| Reset API data | stop the API, empty the folder `api\data` except `.gitignore` (or the one in `DATA_DIR`). With only `dashboard.db` gone and copies still in `backups`, the API refuses to start over |
| Reset queued changes | delete the `sd.<id>.outbox.v1` key in Local Storage |
| Reset the saved copy, or the refused changes | delete `sd.<id>.last.v1`, or `sd.<id>.refused.v1` |
| Display settings (layout, colours, list order, hidden calendars and so on) | kept per person by the API, so every browser shows the same. `sd.<id>.ui.v2` is this browser's copy, used for the first paint and while offline; `sd.<id>.prefs.v1` is what the API is known to have, and where the two differ is still to be sent |
