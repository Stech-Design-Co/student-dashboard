# Spec

What the dashboard is and must do, as a data sheet. A change that breaks a line here changes the line in the same commit.

**In one line:** a self-hosted, week-first planner on one screen, that people and their AI agents fill together.

## Rules

| # | Always true |
|---|---|
| R1 | Nobody gets in without an account, and nobody makes one without a link from whoever runs the server |
| R2 | Each person sees only their own things |
| R3 | An agent sees nothing until its owner allows it, and can never change settings, keys or accounts, or erase for good |
| R4 | Every change to your things is kept with who made it, and can be undone. Left out: email texts and drafts, Claude usage, the order of lists, how things look |
| R5 | What you changed yourself, no feed or import overwrites unasked |
| R6 | Nothing is ever sent to a mailbox: a draft only waits to be copied |
| R7 | When the server can't be reached, an open page goes on with the last data and sends the changes later |
| R8 | Sample data never stands among your own. Empty is said in words |
| R9 | Words and features fit any agent, not one program |
| R10 | No paid service, API key or outside account is needed to run it |

## Parts

`browser (web/) → API (api/) → one SQLite file`. Agents come in at `/mcp`, scripts at `/api/ingest`.

| Part | Made with | Details |
|---|---|---|
| App | React 19, TypeScript, Vite 7 | [DESIGN.md](DESIGN.md) |
| API, also serves the app | Python 3.12+, FastAPI, one process | [api/README.md](api/README.md) |
| Data | SQLite, one file, layout 7 | [api/README.md](api/README.md#data) |
| Contract between them | JSON Schema, a log of changes | [contracts/README.md](contracts/README.md) |
| Agents | MCP over HTTP, 6 tools | [docs/agents.md](docs/agents.md) |
| Guides and their website | Markdown, VitePress | [docs/](docs/) |

## Features

| # | Feature | Must have |
|---|---|---|
| F1 | Home | Today's plan, assignments, exams, calendar, to-dos, Email Highlights and Claude usage, in panes you move and resize |
| F2 | Calendar | Day, 5 days, week, month. Repeating events (this one, later, all). Calendars of your own |
| F3 | Assignments, exams, classes | Add, edit, resolve, reopen, delete. Rename or join classes |
| F4 | Planner | Today, tomorrow and past days. What isn't done rolls over; what is past due leaves the plan |
| F5 | Emails | What needs you apart from news, the full text, and a draft you edit and copy |
| F6 | History | Who, when and what. Undo one change or a whole run, restore, erase |
| F7 | Import and export | Excel, CSV or pasted text. A preview before anything is saved, one undo for all of it |
| F8 | Agents | A key for each, with "Can read" and "Read emails" apart. Signed messages when one changes your things |
| F9 | Feeds | Scripts send whole lists: assignments, exams, events, calendars, usage |
| F10 | Sign-in | Password or passkey. Devices, keys and passkeys can be removed one by one |
| F11 | Look | Dark and light, four accents or your own |

## Values

Where there is a choice, the default comes first.

| What | Value |
|---|---|
| **Due colors** | red to 2 days, yellow to 4, green to 6, then none |
| **A plan's day ends** | 3 AM; or midnight or 2 AM |
| **No time given** | assignments are due at 11:59 PM |
| **Password** | 12 to 256 characters, Argon2id. After 5 wrong ones a wait of 30 s, doubling to 15 min |
| **Links work once, for** | invite 7 days, reset 1 hour, email 1 day |
| **A device stays signed in** | 30 days since its last use; 1 to 400, or no limit |
| **Keys** | 20 a person |
| **History is kept** | forever; or 90 or 365 days |
| **Email texts are kept** | 30 days after the email is resolved; or 90, 365 or forever. 50 MB a person |
| **One email** | text 50,000 characters, draft 10,000, summary 300 |
| **Backups** | one on each day with changes and one before a layout change; 14 at most, 14 days |
| **Import** | 1 MB, 2,000 rows, 100 columns, 15 s |
| **Repeating event** | 400 meetings |
| **An agent** | 100 items a call, 60 calls a minute, 1,000 changes a day |
| **Messages about agents** | 3 tries: at once, after 10 s, after 45 s |

## Limits it runs in

| What | Value |
|---|---|
| Server | one container, not root, 1 GB memory, port 8787, open to the machine itself only |
| Address | HTTPS or `localhost`; signing in works nowhere else |
| Screens | made for the desktop, checked at 1707×903 and 2560×1277 |
| Contrast | text 4.5:1, filled areas 3:1, in both modes and every accent |
| License | AGPL-3.0 |

## Not part of it

- Reading or sending mail by itself. An agent brings the emails.
- A schedule of its own. An agent's automation asks the dashboard.
- Signing up from the page, tracking, and any cloud service of ours.
