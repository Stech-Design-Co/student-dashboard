# Going live: where it runs, how you log in, the first real feed

**Replaced by [self-hosting.md](self-hosting.md) (2026-12-25).** Kept for the comparisons; its picks no longer hold. The login that was built is our own (option C in section 2), for several people, with passkeys: [Make the first account](self-hosting.md#make-the-first-account).

A plan, nothing here is built. Facts checked on 2026-12-23 unless marked *unverified*.

## 1. Where to run it

| Option | For | Against |
|---|---|---|
| **A. This laptop**, started at login | Nothing to set up elsewhere, works today | Off when the laptop sleeps; the phone gets nothing |
| **B. The homelab, one container, reached over Tailscale** ← pick | Always on, private, reaches the phone, already the plan in `state.md` | Needs a container and a place for the data file, with a backup |
| C. A public host | Reachable without Tailscale | Your calendar on the internet, for one user |

Start with A for a week on real data, then move the same folder to B. Before B: the API only listens on this computer and has no login, so it can't move as it is.

## 2. How to log in

| Option | For | Against |
|---|---|---|
| **A. Tailscale Serve knows who you are** ← pick | No password to make or forget. Serve gives the app your Tailscale login in a header and [removes any fake one a visitor sends](https://tailscale.com/docs/features/tailscale-serve) | Every device needs Tailscale. The API must listen on localhost only, or the header can be faked |
| B. Cloudflare Tunnel with Access | Works in any browser, code by email, [free up to 50 users](https://www.cloudflare.com/products/access/) | Another company in the path; needs a domain (*unverified*) |
| C. Our own password page | No outside service | Code to write and keep safe, for one user |

To build for A: the API refuses any request whose login isn't yours, and the feed job gets its own separate key.

## 3. The first real feed

| Option | For | Against |
|---|---|---|
| **A. The Canvas calendar link** ← pick | Read-only, one secret link, no app to register. [Has events and assignments](https://community.canvaslms.com/t5/Student-Guide/How-do-I-view-the-Calendar-iCal-feed-to-subscribe-to-an-external/ta-p/331) | [Only the past 30 days](https://community.canvaslms.com/t5/Canvas-Ideas/Calendar-Allow-Calendar-iCal-feed-and-ISC-files-the-option-to/idi-p/590324), no word on what's handed in, no Canvas to-dos |
| B. The Canvas API with a token | Also knows what's submitted and graded | A token that can do everything you can; your school may not allow one (*unverified*) |
| C. Your iCloud calendar first | The calendar you look at most | Needs an app password, and repeating events are the hard part |

How A would work: a small script runs every 30 minutes, reads the link, turns it into the shapes in `contracts/`, and sends it to `/api/ingest/assignments` and `/api/ingest/events`. The import rule in `docs/imports.md` protects your changes. Things to get right:

- Ids must stay the same between runs, or your edits won't find their item again.
- Something older than 30 days leaves the feed. If you never touched it, it leaves the dashboard too.
- Sample data has to go first. The API can't start empty yet: with no data file it fills itself with the examples. That needs a small change.
- The link is a secret. It stays in a file on the machine that runs the script, never in the repo or a log.

## What I'd need from you

1. Yes or no to B, A, A above.
2. For the feed: the Canvas calendar link, put in a local file yourself. Don't paste it in a chat.
3. For the homelab: which machine, and where its backups go.
4. Which calendar should class events land in, and what color?
