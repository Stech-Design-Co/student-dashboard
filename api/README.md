# api

The server: a FastAPI app that holds everyone's data in the shapes of `contracts/`. The web app uses it when built with `VITE_DATA_SOURCE=http`, as the container is; without that it shows sample data and never calls this.

Every route is closed to strangers (`login.py`). A session cookie needs HTTPS or `localhost`.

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

Needs Python 3.12+. Pinned versions are in `requirements.txt`.

A fresh start is empty: one calendar, `cal-personal`, and no usage. For sample data dated from today, run `npm run api:seed` from `web/`. Point the web app at the API with `VITE_DATA_SOURCE=http` (see `docs/dev.md`).

## Who may ask

| Check | Rule |
|---|---|
| Host name | only those in `ALLOWED_HOSTS` (comma separated; default `localhost,127.0.0.1`), otherwise 400 |
| Changes (all but GET, HEAD, OPTIONS) | a browser only from the app's own page: `Sec-Fetch-Site: same-origin`, or without that header an `Origin` matching `Host`; otherwise 403. Tools send neither and pass |
| Other websites reading | no CORS, so they can't |

Then who is asking, checked by `login.guard` before every route: see [Signing in](#signing-in).

If `web/dist` exists, the API serves it too, so the app and the API share one address. Build it with `VITE_DATA_SOURCE=http`, or the page shows sample data. To host it, see `docs/self-hosting.md`.

## Signing in

| Asks with | Gets |
|---|---|
| the cookie `__Host-dashboard`, plus `X-Dashboard-User: <user.id>` naming the person the page shows | everything of that person. Without the header, or with another person's id: 409. Ended or unknown session: 401 |
| `Authorization: Bearer sd_...`, a key | only `POST /api/ingest/usage` (kind `usage`) or `POST /api/ingest/*` (kind `import`); anything else 403, unknown key 401. Kind `agent`: only `/mcp`, see [Agents](#agents) |
| nothing | the routes marked *open* |

Errors are `{"detail": ["reason", ...]}`. After five wrong passwords: 429 with `{"detail", "wait": seconds}`, 30 s and doubling to 15 minutes. "Password again" means the body holds `password`, the current one: wrong is 403, and the same waits count.

Every sign-in also leaves the cookie `__Host-known-<user.id>`, the mark of a browser that person has signed in on. It opens nothing. With it, wrong tries are counted for that browser and not for the username, and the password is checked in places strangers can't fill (four at once for them, four for everyone who shows a mark, a session or a link; more: 429). The mark is worked out from the stored password hash and the session, so nothing is kept for it and a new password ends it. It outlives signing out, for 400 days. Browsers that signed in before there were marks get theirs with the next `GET /api/session`.

"Password or passkey" means the body holds exactly one of the two, both or neither is 422: `password`, or `passkey`, which is `{"id", "credential"}`: the `id` from `POST /api/passkeys/confirm` and what `navigator.credentials.get` gave for its options. The passkey has to be one of this person's, and the device has to have checked face, finger or PIN. A challenge works once, within 5 minutes, and only for this: not to sign in and not to add a passkey. A refused answer is 403, `that passkey didn't work`, whatever was wrong; these tries have waits of their own, so they never keep anyone from the password, and a passkey that holds doesn't clear the password's. A new password, email address or passkey takes the password only (with `passkey` in the body: 422), so whoever knows a device's PIN can't lock its owner out.

`User` is `{"id", "username", "first"}`. `id` is a made-up tag that is never used again; `first` is true for the account that took over the data from before there were accounts.

| Endpoint | Body | Answer |
|---|---|---|
| `GET /api/health` *open* | | `{"ok": true}`, or 503 |
| `GET /api/session` *open* | | `{"user": User or null, "accounts": any yet?, "url": DASHBOARD_URL, "email": can it send mail?}` |
| `POST /api/session` *open* | `username`, `password` | `{"user"}` and the cookie; 401 |
| `DELETE /api/session` *open* | | signs out this browser |
| `POST /api/links/look` *open* | `token` | `{"kind": "invite", "reset" or "email", "username": or null}`; 410 when used or too old |
| `POST /api/links/use` *open* | `token`, and `username` + `password` (invite, optional `email`) or `password` (reset) | `{"user"}` and the cookie. `email`: `{"confirmed": true}`, no sign-in. 410; 422; 409 name taken (the link still works) |
| `POST /api/forgot` *open* | `username` | always 202 `{"ok": true}`; 404 when mail isn't set up |
| `POST /api/passkeys/ask` *open* | | `{"id", "options"}`; options as for `navigator.credentials.get`, bytes as base64url |
| `POST /api/passkeys/sign-in` *open* | `id`, `credential` | `{"user"}` and the cookie; 401 |
| `GET /api/account` | | `{"username", "email", "emailWaiting", "days", "devices": [Device], "passkeys": [Passkey], "keys": [Key]}` |
| `PATCH /api/account` | `days`: 1 to 400, or null for no limit | the account; new devices only |
| `PUT /api/account/password` | password again, `newPassword` | the account; every other device is signed out |
| `PUT /api/account/email` | password again, `email` or null | the account; a new address waits until its link is opened |
| `PATCH /api/devices/{id}` | `name`, `days` | the account |
| `DELETE /api/devices/{id}`, `DELETE /api/devices` | | the account; the second signs out all but this one |
| `POST /api/keys` | password or passkey, `name`, `may`: `usage`, `import` or `agent`, and optionally `zone`, the browser's time zone, which a profile without one takes over from an agent's key. An agent may also get `read` and `emails` (needs `read`) right away | the account plus `"key"`, shown this once; 409 if another agent has the name |
| `PATCH /api/keys/{id}` | `read`, `emails` (needs `read`): what an agent may see. Password or passkey, but only to see more | the account; 404 if it isn't an agent |
| `DELETE /api/keys/{id}` | | the account |
| `POST /api/passkeys/new` | password again | `{"id", "options"}`; options as for `navigator.credentials.create` |
| `POST /api/passkeys` | `id`, `credential`, `name` | the account |
| `POST /api/passkeys/confirm` | | `{"id", "options"}` for one "password or passkey" change, with only this person's passkeys allowed; 404 if they have none |
| `DELETE /api/passkeys/{id}` | | the account; id as base64url |

`Device`: `{"id", "name", "made", "used", "days", "current"}`. `Key`: `{"id", "name", "may", "made", "used"}`, an agent's also `read` and `emails`. `Passkey`: `{"id", "name", "made", "used"}`. Times are ISO; `used` can be null; `days` null means no limit. Another person's id answers 404, like one that doesn't exist.

Also: a new password (changed or by link) cancels reset and confirm links already sent, and leaves passkeys and keys as they are. More than one address to confirm in a minute: 429. More than 20 keys, or a passkey that can't be checked: 422; one that is there already: 409. Bodies over 1 MB (20 MB for mutations and imports): 413.

Settings, all from the environment: `DASHBOARD_URL`, `ALLOWED_HOSTS`, `DATA_DIR`, and for mail `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, and `WEBHOOK_HOSTS` for messages. The commands (`python -m login`) print their own help.

Links look like `DASHBOARD_URL/#invite=TOKEN`, `/#reset=TOKEN` and `/#email=TOKEN`: what stands after `#` is never sent to a server.

## Endpoints

| Endpoint | Body | Effect |
|---|---|---|
| `GET /api/snapshot` | none | current `Snapshot`; each email with kept text also has `preview`, `summary` and `draft` (below) |
| `GET /api/profile` | none | `{"name", "school", "timeZone"}`, null when never set |
| `PATCH /api/profile` | any of those keys (null clears) | the full profile; 422 `{"detail": [...]}` if too long, unknown, or not a time zone (on Windows, which has no time zone data, only its shape is checked) |
| `GET /api/prefs` | none | `{"prefs": {...}}`, the person's display settings; `{}` when none were sent yet |
| `PATCH /api/prefs` | a JSON object of what changed | `{"prefs": {...}}` in full. `themes.<id>.<setting>` and `order.<list>` are merged; every other key is replaced whole, arrays, layouts, `calendarLooks` and null included, so the last change wins. 422 if not an object or not valid JSON, 413 over 200,000 bytes. The meaning is not checked: the web app does that as it reads |
| `POST /api/mutations` | JSON array of `Mutation` | applies each (port of `web/src/data/reduce.ts`); returns `{"acknowledged": [mid, ...]}`. After 3 seconds of applying it stops and saves: what isn't acknowledged is to be sent again |
| `POST /api/ingest/{kind}` | see below | merges a feed's newest list, keeping your own changes; returns `{"imported": kind, "count": n, "added": n, "removed": n}`. `?source=name` says which source sends (`docs/imports.md`) |

`kind` is `assignments`, `exams`, `events`, `calendars` (bodies are arrays of the matching record) or `usage` (body is one `Usage` object). Unknown kind: 404. Invalid body: 422 with up to 10 messages. Bodies are validated against `contracts/*.schema.json`.

**Mutation idempotency.** Applied `mid`s are stored in the database. A mutation whose `mid` was already applied is skipped but still acknowledged, so the browser can safely resend its outbox after a lost response.

**One person's time.** Everybody waits while one person's data is worked on, so each person gets 30 seconds of that a minute, for pages, keys and agents together; keys and agents are stopped at 20 already, so they never shut out the page. Over it: 429 with `Retry-After`, nothing was changed, and the same can be sent again. The page keeps its changes and tries every half minute. In memory: a restart forgets it.

**Ingest semantics.** The feed may only change what you haven't touched. The rule, case by case: `docs/imports.md`. Refused lists change nothing: 422 if unreadable or invalid, 409 if empty or probably cut off (`?force=true` allows the second). `usage` is simply replaced. It does not check that event `calendarId`s exist in `calendars`; push calendars first.

## History

`history.py`. `store.save` compares what was loaded with what it saves, so every way in leaves its mark, now or later. Not Claude's usage, display settings, sample data, or order alone. All of it needs a sign-in, never a key.

| Route | Body | Answer |
|---|---|---|
| `GET /api/history?before=` | | `{"runs": [Run], "next"}`, newest first, 30 at a time; `next` goes into `before`, null at the end |
| `GET /api/history/{run}` | | `{"entries": [Entry]}`, newest first; 404 |
| `POST /api/history/undo` | `run` and `last` (the run's newest entry on screen: nothing newer goes along), or `ids` (entries) | `{"undone": 3, "left": [{"title", "why"}]}`; 404 if one isn't there |
| `GET /api/deleted` | | `{"items": [Entry + via, name]}`: assignments, exams, events, to-dos and emails that are gone. Undoing the entry (`ids`) restores it |
| `DELETE /api/deleted/{entry}`, `DELETE /api/deleted` | | `{"erased": 1}`: one, or all of them, gone for good: from the history, the plan and what the feed sent, of which only the id stays, so its next list doesn't bring it back. The file is written afresh |
| `GET /api/history/settings` | | `{"days", "removes": {"90": 12, "365": 0}}`: how long it is kept (null: forever), and how many entries each choice would take out now |
| `PATCH /api/history/settings` | `days`: 90, 365 or null | the same; older entries go at once |

`Run`: `{"run", "from", "to", "via", "name", "count", "added", "changed", "deleted", "done", "planned", "unplanned", "last", "entry"}`. Changes by the same hand less than 10 minutes apart. `via`: `device`, `key`, `import`, `agent`, `undo` or `server`, and `name` is the device's or key's, as it was then (`"My agent, canvas"` for an import that names a source). Each import, each call of an agent and each undo is a run of its own. `done`: ticked, `planned` and `unplanned`: put in the plan or taken off it, none of them counted under the others; the list of classes counts under `changed`. `last`: its newest entry. `entry`: the entry itself when there is only one, else null.

`Entry`: `{"id", "at", "kind", "item", "before", "after"}`, and for `plan` also `title`, the name of what is planned (null if nothing knows it any more). `kind`: `assignments`, `exams`, `events`, `calendars`, `todos`, `emails`, `plan` (`item` is a ref such as `todo:t1`) or `classes` (`item` is the name). `before` null: added; `after` null: deleted. `sortOrder`, `next` and `place` in them say where it stood.

**Undo** goes from the newest entry to the oldest, detail by detail: what you changed since stays yours, and `left` says what was left alone and why. It is itself a run, so it can be undone too.

### The plan on a past day

| Route | Answer |
|---|---|
| `GET /api/plan?until=<moment>` | `{"since", "plan"}`: since when History reaches for you (null: there is none), and the plan as it stood at that moment, `{"plan", "assignments", "exams", "todos", "emails"}`, only what was planned. `plan` is null for a moment before `since`. 422 without a moment that names its offset |

Nothing is saved for this: `history.stood` works it out. Each item is as the last change made by then left it, else as the first later change found it, else as it is now. What you erased, what is older than you keep History, and sample data are not in it.

- **Offline changes** count for when they were made, not when they arrived. If something else changed the same item in between and arrived first, that change shows in the past too.
- **Order.** History notes where a planned thing stood only when something about it changes: moving it alone writes no entry. So a past day shows the order as it was last recorded, and otherwise today's: if you drag things around after a day, that day shows the new order.

## Emails

`mailbox.py`. An agent can send an email's text, a summary, a draft and the names of its attachments with the email (`docs/agents.md`). They are kept in a table of their own, `mail`, so History, messages, spreadsheets and the saved snapshot never hold them. All of it is plain text; line ends become one kind, and signs nobody sees are taken out. All of it needs a sign-in, never a key.

`GET /api/snapshot` adds `preview` (the first 200 characters of the text, on one line), `summary` and `draft` (true or false) to each email as it is read. Nothing saves them.

| Route | Body | Answer |
|---|---|---|
| `GET /api/emails/{id}` | | `{"text", "summary", "draft", "draftBy", "attachments": [name]}`, nulls and `[]` when nothing is kept; 404 if you have no such email, or it is deleted |
| `PUT /api/emails/{id}/draft` | `draft`, up to 10,000 characters | `{"ok": true}`; 404; 422. An empty one removes it, and `draft` is then `""`, not null: you can write there again. `draftBy` stays |
| `GET /api/emails/settings` | | `{"days", "removes": {"30": 2, "90": 0, "365": 0}}`: how long texts are kept (null: forever), and how many emails each choice would empty now |
| `PATCH /api/emails/settings` | `days`: 30, 90, 365 or null | the same; what has had its days goes at once |

**Limits:** 50,000 characters of text, 10,000 of draft, 300 of summary, 20 attachment names of 200 each, and 50 MB of all this for one person. An agent's email that is over one is refused; the rest of its call goes through.

**How long:** plain news (no `need`) from when it came, the others from when they were marked done. An open email that needs something keeps its text. A deleted one keeps it until it is restored or erased. Erasing, or History running out of what could restore it, takes the text along, and so does undoing the save that added the email, unless you had edited its draft: then it waits for as long as History could bring the email back. The sweep runs whenever that person saves something or reads emails, and once a day for everyone (`store.sweep`, before the day's copy or with the first snapshot asked for). A removed text is overwritten in the file (`secure_delete`); daily copies hold it up to 14 days more, or until someone next opens the dashboard.

**What stays:** an agent fills in a text and attachment names once; after that they can't be changed or emptied, because History would not show it. It may replace a summary, and a draft until you have edited it; then it is yours. Empty it and an agent may write one again.

## Spreadsheets

`sheet.py`, with dates, times and names read by `typed.py`. What a row does is in `docs/imports.md`, "Spreadsheets". Needs a sign-in, never a key. `zone` is the time zone the times are written in, such as `America/New_York`.

| Route | Body | Answer |
|---|---|---|
| `GET /api/sheet?zone=` | | the Excel file; with `&empty=1` only its tabs and headings, to fill in |
| `POST /api/sheet/preview?zone=` | the file itself (`.xlsx`, CSV) or pasted text, up to 1 MB. Optional in the address: `course`, a class for rows without one, `first` and `until`, for a schedule that only names weekdays, and `chosen`, corrections as JSON by table number: `{"0": {"kind": "exams", "columns": ["title", null, "date"]}}` | `{"rows": [Row], "same", "counts", "exported", "tables", "fields"}`. Saves nothing. 422 with one sentence if the file can't be read |
| `POST /api/sheet/apply` | `{"changes": [{"mutations", "was"}]}`: the options you picked, as the preview gave them | `{"done": 20, "left": [{"title", "why"}], "run"}`. `run` goes into `/api/history/undo`; null when nothing was new |

`Row`: `{"n", "table", "line", "kind", "state", "title", "why", "options"}`. `state`: `add`, `change`, `unclear` (yours to decide) or `problem` (no options). `Option`: `{"do": "add" or "update", "mutations", "was", "before", "after"}`, and for a repeating event `events` (how many) and `last` (when the last one starts). `was` holds the details about to change, as they were: if one is different by the time it's applied, the row is left alone.

`tables`: `{"name", "kind", "heads", "columns", "own", "sample", "count"}` for each table found; `own`: it has the ids of an export. `fields`: every kind's fields with their headings. `exported`: the hidden tab was there.

## Agents

`agents.py`: an MCP server at `/mcp`, with the official package `mcp`. It takes both protocols, 2026-07-28 and the older ones, answers with JSON and keeps no sessions. What it is for and how to connect: `docs/agents.md`.

`/mcp` isn't under `/api/`, so `login.guard` doesn't cover it: `Door` does. It lets in keys of the kind `agent` and nothing else, no cookie either. Host names, other websites, body sizes and the missing request log are as everywhere.

| Tool | Does |
|---|---|
| `save_items` | adds up to 100 items, or updates those already there (same name, class and date). What only looks alike isn't saved but named with an id |
| `change_items` | changes the named details by id; renames classes; adds, renames and recolors calendars; restores |
| `delete_items` | by id, or by title, class and date |
| `set_plan` | puts work on a day's plan, or takes it off |
| `undo_mine` | takes back the agent's last call, or its whole day |
| `read_items` | what is due, on the calendar and planned; a search. Listed only for agents that may read |

The preferences `draftsAuto` and `draftsBy` (an agent's name) say whether and who may send an email's `draft`; no such name: the oldest agent key.

An id is six characters, made from the item's kind and real id. Answers are plain text, counts first, sent once. The descriptions of all tools together stay under 6,000 characters (`test_agents.py`), because every agent pays for them. One problem doesn't stop the rest of a call; each call is saved in one go and is one run in the history. One call works 8 seconds at most, one agent 20 seconds a minute, in threads of their own, because everyone else waits meanwhile. The key is looked up again right before the work. Until the hour in the person's `planDayStart` preference (0, 2 or 3; 3 when unset), in their time zone, the plan is still the day before's: `read_items` says so and lists that day with today, along with what rolled over to it, and `set_plan` takes `day: "today"` for it. A new kind of mutation isn't needed: changes go through `apply_mutation` like any other, only emails are added in place. With automatic drafts off (the person's display settings, `draftsAuto`), the tools don't offer `draft`, and one sent anyway is refused. `read_items` shows summaries to agents that may read emails, and no agent is ever shown a text or a draft.

## Messages

`webhook.py`: signed notes to an address of the person's, in the format of standardwebhooks.com. Off while `WEBHOOK_HOSTS` is empty; only those hosts can be sent to, without redirects.

| Route | Body | Answer |
|---|---|---|
| `GET /api/webhook` | | `{"hosts": [allowed], "url", "changed", "unclear", "last": {"at", "why"} or null}`; `why` is empty if the last one arrived |
| `PUT /api/webhook` | password or passkey (see "Signing in"), `url` or null | the same, plus `"secret"` for a new address, shown this once |
| `PATCH /api/webhook` | `changed`, `unclear`: which messages | the same; 404 without an address |
| `POST /api/webhook/test` | | sends one now and answers with how it went; 404; 429 within 5 seconds |

The body sent is `{"type": "dashboard.changed", "dashboard.unclear" or "dashboard.test", "timestamp", "data": {"text", "agent"}}`. Three tries (at once, after 10 and after 45 seconds) with the same `webhook-id`. At most three at once per person; one too many is left out, and `why` says so. What is unclear is only remembered in memory.

## Data

One SQLite file, `dashboard.db`, in `api/data/` or the folder in `DATA_DIR`; git-ignored. `store.py` owns it.

| Table | Holds |
|---|---|
| `users` | each person: name, school, time zone, display settings, how long email texts are kept, and username, password (Argon2id hash) and confirmed email, and where messages go. The secret for signing those is kept as it is |
| `items` | per person: every record as you see it and as its source last sent it |
| `plan` | per person: the planned items, in order |
| `changes` | per person: the `mid`s already applied |
| `history` | per person: every change, one item before and after, who and when. Never rewritten; only erasing and the keeping time take entries out |
| `mail` | per person: an email's text, summary, draft and the names of its attachments. Nowhere else, so not in the history either |
| `sessions`, `links`, `keys`, `passkeys` | who may come in, and until when. Of secrets only a hash |

- **Saving** replaces one person's rows in a single transaction: all or nothing.
- **Copies:** the first save of a day first copies the database to `backups/dashboard-<date>.db`; 14 at most are kept, none older than 14 days, but always the newest. An upgrade of the layout makes one of its own, `dashboard-<date>-layout<old version>.db`. They cover a bad import, not a dead disk.
- **Damaged:** the API answers 503, names the copies in its log and leaves the file alone. To go back, stop the API and put a copy in place of `dashboard.db`.
- **Reset:** stop the API and delete `dashboard.db`.
- **Layout version:** `PRAGMA user_version`; a later layout upgrades from it.
- **Sample data:** `npm run api:seed` (`python -m store seed`) refuses a database that holds real changes unless given `--force`. It leaves with the first real import.

## Not built

Pagination. When you change a mutation in `reduce.ts`, change `apply_mutation` in `app.py` too; `python -m unittest` (in `api/`) checks that the two agree.
