# Student Dashboard

Your semester on one screen: the week, what is due, your exams, your to-dos, and the emails that need something from you. You host it yourself, and your own AI agents can fill it.

![Home, with made-up data](docs/public/home.png)

> **Alpha (0.4.0-alpha).** It works, but expect rough edges. The login is new and nobody outside the project has tested it, so keep it on a private network. It is made for a desktop screen; the phone comes later.

## What it does

- **Home:** calendar, assignments, exams, to-dos and today's plan, in panes you arrange yourself.
- **Agents:** any agent that speaks MCP puts things in for you. "Put this syllabus in" is enough. Each has a key of its own, and sees your things only if you allow it.
- **Emails:** your agent picks the ones that matter and drafts the replies. You read, change and copy them. The dashboard never sends anything.
- **Undo for everything:** every change is kept with who made it, and one press takes it back.
- **Spreadsheets in and out:** you see what would change before it does.
- **Yours:** one SQLite file on your own machine, daily backups, an account for each person, passkeys.

## Look at it first

With made-up data, in two minutes. Needs Node 20.19 or newer:

```bash
git clone https://github.com/Stech-Design-Co/student-dashboard.git
cd student-dashboard/web
npm install
npm run dev          # http://localhost:5173
```

## Run it for real

[Hosting it yourself](docs/self-hosting.md): one container on a home server or a VPS. Paste a compose file and start it, or build it yourself from the code.

## Docs

| | |
|---|---|
| [Getting started](docs/getting-started.md) | Your first things in, and what is where |
| [Connect an agent](docs/connect.md) | Setup for the common ones, and three lines that fit any other |
| [What agents can do](docs/agents.md) | What they may see and change, emails, messages to you |
| [Import and export](docs/imports.md) | Spreadsheets, and scripts that send lists |
| [Claude usage](docs/claude-usage.md) | Your Claude limits on the dashboard |
| [Hosting it yourself](docs/self-hosting.md) | Set up, back up, update |
| [Developing](docs/dev.md) | The code, the checks, a local API |

The first six are also in the app: your name at the foot of the sidebar > Docs.

## License

[AGPL-3.0](LICENSE).
