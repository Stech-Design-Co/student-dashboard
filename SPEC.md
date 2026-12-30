# Spec

What the dashboard is and must do, built yet or not. A change that breaks a line here changes the line in the same commit.

**Problem:** the information needed to stay on top of daily work and to be productive is often scattered in several places. Keeping up with it can be a challenge in and of itself, taking away from the time that could be spent actually working.

**Solution:** one place that aggregates all the streams of information while also offering ways to organize and plan work-days. It runs on your own machine, and your own AI agents can keep it up to date.

**Audience:** primarily oriented towards students, but just as helpful for anyone that needs a better way to keep track of everything.

Every line has a number: **R** rules, **P** parts, **F** features, **V** values, **E** exclusions. New lines go at the end of their table, and a dropped number is not used again.

## Rules

Always true, for every part and feature.

| # | Rule | Checked by |
|---|---|---|
| R1 | Nobody gets in without an account, and nobody makes one without a link from whoever runs the server. Only the desktop app opens without an account, and only on its own computer | `test_login`, `login:check` |
| R2 | Each person sees only their own things | `test_login`, `test_history`, `login:check` |
| R3 | An agent sees nothing until its owner allows it, and can never change settings, keys or accounts, or erase for good | `test_agents`, `agents:check` |
| R4 | Every change to your things is kept with who made it, and can be undone. Left out: email texts and drafts, Claude usage, the order of lists, how things look | `test_history`, `history:check` |
| R5 | What you changed yourself, no feed or import overwrites unasked | `test_app`, `test_sheet` |
| R6 | Nothing is ever sent to a mailbox: a draft only waits to be copied | To make: a test that only sign-in mail can leave the server |
| R7 | When the server can't be reached, an open page goes on with the last data and sends the changes later | `daily:check`, `real:check` |
| R8 | Nothing assumes a certain person, school, agent or machine | To make: a search for such names in the app and the code |
| R9 | Everything beyond the essential functions is a choice: no AI, mail account or paid service is needed | `real:check`, which connects nothing |
| R10 | No option weakens security | `break_it.py` for what is there; a new option gets its own line in it |
| R11 | Signing in works only over HTTPS, or on `localhost` | `test_login` |

## Parts

P1 to P4 are the base that every feature uses.

| # | Part | Stack | Where |
|---|---|---|---|
| P1 | App | React 19, TypeScript, Vite 7 | `web/` |
| P2 | API | Python 3.12+, FastAPI | `api/app.py` |
| P3 | Data | SQLite, one file | `api/store.py` |
| P4 | Contract between app and API | JSON Schema, a log of changes | `contracts/` |
| P5 | Sign-in | Argon2id, WebAuthn | `api/login.py`, `passkeys.py`, `mail.py` |
| P6 | History | Python | `api/history.py` |
| P7 | Mailbox | Python | `api/mailbox.py` |
| P8 | Spreadsheet reader | python-calamine, XlsxWriter | `api/sheet.py`, `typed.py` |
| P9 | Agent access | MCP over HTTP | `api/agents.py` |
| P10 | Messages | Standard Webhooks | `api/webhook.py` |

## Features

"Parts" names what a feature needs besides the base. A part that no feature names is not needed; a feature without its part is not finished.

| # | Feature | Must have | Parts | Checked by |
|---|---|---|---|---|
| F1 | Home | Today's plan, assignments, exams, calendar, to-dos, Email Highlights and agent usage limits, in panes you move and resize | | `panes:check`, `blueprint:check` |
| F2 | Calendar | Day, 5 days, week, month. Repeating events (this one, later, all). Calendars of your own | | `series:check`, `blueprint:check` |
| F3 | Assignments, exams, classes | Add, edit, resolve, reopen, delete. Rename or join classes | | `work:check`, `rows:check`, `history:check`, `agenda:check` |
| F4 | Planner | Today, tomorrow and past days. What isn't done rolls over; what is past due leaves the plan | P6 | `plan:check`, `pages:check` |
| F5 | Emails | What needs you apart from news, the full text, and a draft you edit and copy | P7, P9 | `mail:check` |
| F6 | History | Who, when and what. Undo one change or a whole run, restore, erase | P6 | `history:check` |
| F7 | Import and export | Excel, CSV or pasted text. A preview before anything is saved, one undo for all of it | P6, P8 | `import:check` |
| F8 | Agents | A key for each, with "Can read" and "Read emails" apart. Signed messages when one changes your things | P5, P9, P10 | `agents:check` |
| F9 | Feeds | Scripts send whole lists: assignments, exams, events, calendars, usage | P5 | `test_app` |
| F10 | Sign-in | Password or passkey. Devices, keys and passkeys can be removed one by one | P5 | `login:check` |
| F11 | Look | Dark and light, four accents or your own | | `blueprint:check`, `agenda:check` |
| F12 | Agent usage limits | The limits of the agent you connect, with its name beside them | P5 | To make: the same panel with two different agents |
| F13 | Phone | Every page can be read and used on a phone | | To make: every page at phone size, by touch |
| F14 | Calendar links | Calendars you have elsewhere, read from a link: iCloud, Google, Outlook, then Canvas with its assignments | A link reader | To make: a made-up calendar of each kind, changed between two reads |
| F15 | Desktop app | Installed like any other program. Everything works on that computer alone, with no server to set up; or it opens a server you already have. An account is optional, and needed for anything beyond that computer. With one, agents and your other devices reach it as they would a server, while it runs and over HTTPS | An installer | To make: installed on a clean computer without internet, then every page used |
| F16 | Moving | Everything of yours goes from one dashboard to another, such as from the desktop app to a server, and nothing is lost | P6 | To make: a full dashboard moved, then both compared |

## Values

Where there is a choice, the default comes first.

| # | What | Value |
|---|---|---|
| V1 | **Due colors** | red to 2 days, yellow to 4, green to 6, then none |
| V2 | **A plan's day ends** | 3 AM; or midnight or 2 AM |
| V3 | **No time given** | assignments are due at 11:59 PM |
| V4 | **Password** | 12 to 256 characters, Argon2id. After 5 wrong ones a wait of 30 s, doubling to 15 min. A browser you have signed in on before has a count of its own, so strangers' tries don't keep you out there |
| V5 | **Links work once, for** | invite 7 days, reset 1 hour, email 1 day |
| V6 | **A device stays signed in** | 30 days since its last use; 1 to 400, or no limit, which browsers cut to 400 |
| V7 | **Keys** | 20 a person |
| V8 | **History is kept** | forever; or 90 or 365 days |
| V9 | **Email texts are kept** | 30 days after the email is resolved, news after it came; or 90, 365 or forever. 50 MB a person |
| V10 | **One email** | text 50,000 characters, draft 10,000, summary 300 |
| V11 | **Backups** | one on each day with changes and one before a layout change; 14 at most, 14 days |
| V12 | **Import** | 1 MB, 2,000 rows, 100 columns, 15 s |
| V13 | **Repeating event** | 400 meetings |
| V14 | **An agent** | 100 items a call, 60 calls a minute, 1,000 changes a day |
| V15 | **Messages about agents** | 3 tries: at once, after 10 s, after 45 s |
| V16 | **Contrast** | text 4.5:1, filled areas 3:1, in both modes and every accent |
| V17 | **The server's time for one person** | 30 s of work on their data a minute, so nobody holds up the others; keys and agents together stop at 20. A page over it keeps its changes and sends them again |

## Exclusions

| # | Left out on purpose |
|---|---|
| E1 | Reading or sending mail by itself. An agent brings the emails. |
| E2 | A schedule of its own. An agent's automation asks the dashboard. |
| E3 | Signing up from the page, tracking, and any cloud service of ours. |
