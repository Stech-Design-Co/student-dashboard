# Student Dashboard

Your semester on one screen: your week, what's due, your exams, your to-dos, and the emails you actually need to do something about. You host it yourself, and if you use an AI agent, it can fill most of it in for you.

![Home, with made-up data](docs/public/home.png)

> **This is still an alpha (0.4.0-alpha).** It works, but some things are a little rough and a few aren't there yet. The login is new and nobody outside the project has tested it, so I'd keep it on a private network for now. It's also made for a desktop screen, a proper phone version is planned.

## Why

What you have to do is usually spread over a few different places: a course site, your email, a calendar, and a list somewhere. Putting all of it on one screen helps, but somebody still has to type it in and keep it up to date, and that's usually where it falls apart.

So the idea here is that you don't have to do all of that yourself. You can, but you can also hand a syllabus to an AI agent and let it do the typing. But an agent that can change your deadlines isn't worth much if you can't trust it, so it only sees what you allow, and what it changes can be undone with one press.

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

[Hosting it yourself](docs/self-hosting.md): one container on a home server or a VPS. For now you build it from the code; a ready-made image comes with the first release.

## Docs

| | |
|---|---|
| [Getting started](docs/getting-started.md) | Your first things in, and what is where |
| [Connect an agent](docs/connect.md) | Setup for the common ones, and three lines that fit any other |
| [What agents can do](docs/agents.md) | What they may see and change, emails, messages to you |
| [Import and export](docs/imports.md) | Spreadsheets, and scripts that send lists |
| [Claude usage](docs/claude-usage.md) | Your Claude limits on the dashboard |
| [Hosting it yourself](docs/self-hosting.md) | Set up, back up, update |
| [Spec](SPEC.md) | What it must do, its rules and values, on two pages |
| [Developing](docs/dev.md) | The code, the checks, a local API |

They are linked from the app too: Settings > About.

## AI Use Disclosure

I'm not a software developer, and I don't have the technical know-how to build something like this on my own. I worked with Claude Code to build this app, working closely to make sure that it's something that could be of value to people, rather than adding to the growing pile of AI-slop on the internet. Claude also helps write the documentation, including this README.

AI can be a great tool to bring ideas to life, I know I've had many. But using AI doesn't excuse me from putting in care and diligence in whatever I make. Because if something is worth doing at all, then it's worth doing well.

There may still be glitches I haven't caught, so if you find one, please open an issue. I'd greatly appreciate the help.

## License

[AGPL-3.0](LICENSE).
