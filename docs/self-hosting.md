# Hosting it yourself

Student Dashboard shows your week, assignments, exams and to-dos on one screen. This guide runs it on your own machine, such as a home server or a VPS (a rented server).

> **Alpha.** Expect rough edges. Everyone has an account of their own, but keep it on a private network (see below) rather than open to the internet.

It starts empty. You add your own things. Importing from Canvas is not built yet. Your Claude limits can come in by themselves: [claude-usage.md](claude-usage.md).

## What you need

- A machine that stays on. The steps below are written for Linux.
- [Docker Engine](https://docs.docker.com/engine/install/) with the Compose plugin (`docker compose version` should print a version).
- Git.

If `docker` says permission denied, put `sudo` in front of the `docker` commands.

## Start it

1. Get the code, so Docker has something to build. If the repository is not public, you need access to it first.
   ```bash
   git clone https://github.com/Stech-Design-Co/student-dashboard.git
   cd student-dashboard
   ```
2. Check your user number, because the app must be able to write to `api/data`.
   ```bash
   id -u
   ```
   If it prints `1000`, go to step 3. If it prints another number but not `0`, create a file named `.env` in this folder with your own numbers from `id -u` and `id -g`:
   ```
   PUID=1001
   PGID=1001
   ```
   If it prints `0` (you are root), give the folder to the app's user instead: `chown -R 1000:1000 api/data`
3. Build and start, which takes a few minutes the first time.
   ```bash
   docker compose up -d --build
   ```

It starts again by itself after a reboot, as long as Docker starts at boot.

## Make the first account

Nobody can sign up from the page. You make a link for each person, on the server.

1. Print a link. The first one takes over any data already there, so use it yourself.
   ```bash
   docker compose exec dashboard python -m login invite
   ```
2. Open it in your browser and choose a username and a password of at least 12 characters. The link starts with `http://localhost:8787` until you set your own address, [below](#open-it-on-your-own-devices).

Run the same command again for each person you want to let in. Each sees only their own things.

| To | Run after `docker compose exec dashboard` |
|---|---|
| Invite someone | `python -m login invite` (the link works once, for 7 days) |
| Give someone a new password | `python -m login reset alex` (once, for an hour) |
| See who has an account | `python -m login list` |
| Sign someone out everywhere and remove their keys | `python -m login signout alex` |
| The same for everyone | `python -m login signout --all` |
| Delete someone and all their data | `python -m login remove alex` |

Scripts that send data need a key: Settings > Security > Agents.

Every change is kept and can be undone, by anyone in their own account: the menu under your name > History. What someone erases there is gone from the database, but the daily copies in `api/data/backups` still hold it for up to 14 days, and so do backups of your own.

If someone knew your password, a new one signs out every other device but keeps passkeys and keys. Look through both in the same place, and remove any you don't know.

Whoever can run commands on the server can also open the database, so a login does not protect anyone from the host.

## Check that it works

1. Wait about half a minute, then look for `healthy` in the status.
   ```bash
   docker compose ps
   ```
2. Ask the app how it is, which should print `{"ok":true}`.
   ```bash
   curl http://localhost:8787/api/health
   ```

The address `http://localhost:8787` works only on the server itself. If the server has no screen, run this on your own computer and then open the same address there:

```bash
ssh -L 8787:localhost:8787 user@my-server
```

## Settings

All optional. Put them in a file named `.env` next to `compose.yaml`, then run `docker compose up -d` again. Example:

```
# The address you open in the browser. Links, emails and passkeys use it.
DASHBOARD_URL=https://my-server.example.ts.net

# Only if you also reach it by other host names. Commas, no spaces, no https://
ALLOWED_HOSTS=other-name.example.ts.net

# Only if it should send password-reset links by email.
SMTP_HOST=mail.example.com
SMTP_PORT=587
SMTP_USER=dashboard@example.com
SMTP_PASSWORD=the-mail-password
SMTP_FROM=dashboard@example.com

# Only if it should send messages about what agents changed: the hosts it may send to. See agents.md.
WEBHOOK_HOSTS=hermes.example.ts.net:8644

# User and group the app runs as. They must be able to write to api/data.
PUID=1000
PGID=1000
```

With a mail password in it, keep the file to yourself: `chmod 600 .env`.

**Settle `DASHBOARD_URL` before anyone adds a passkey** (Windows Hello, Face ID, Touch ID): a passkey belongs to one address and has to be added again after a change.

With a passkey you sign in, and in Settings > Security you can use it instead of typing the password to make a key, to let an agent read, or to set the address for messages. A new password, email address or passkey always asks for the password: someone who only knows the device's PIN can't lock you out that way.

Without the mail settings you hand out reset links yourself, with the command above. Mail is only ever sent encrypted.

## Open it on your own devices

Signing in needs an `https://` address, or `http://localhost`. Over plain `http://` with any other name the browser refuses to keep you signed in. Safari may refuse on `localhost` too.

[Tailscale](https://tailscale.com) puts your devices on a private network, called a tailnet. Tailscale Serve gives the app an HTTPS address that only that network can reach.

Everyone on your tailnet, and anyone you share this machine with, can reach the sign-in page.

1. [Install Tailscale](https://tailscale.com/download) on the server and on each device, and sign in, so they can see each other.
2. Put the server's full Tailscale address in `.env`, because the app refuses names it doesn't know. The Tailscale admin page shows the name; it ends in `.ts.net`.
   ```
   DASHBOARD_URL=https://my-server.example.ts.net
   ```
3. Restart the app and turn on Serve.
   ```bash
   docker compose up -d
   sudo tailscale serve --bg 8787
   ```

The first time, Tailscale may print a link for turning on HTTPS certificates. Open it and follow it. The certificate puts the machine and tailnet names in a public log, so avoid personal information in them.

Now open `https://my-server.example.ts.net` on any of your devices.

| To | Run |
|---|---|
| See what is being served | `tailscale serve status` |
| Stop serving | `sudo tailscale serve --https=443 off` |

Do not use `tailscale funnel`. It publishes to the whole internet.

Details: [Tailscale's Serve reference](https://tailscale.com/docs/reference/tailscale-cli/serve).

## On a VPS

A VPS has a public address. Keep the app private all the same: use Tailscale Serve as above, or the `ssh -L` command. The login is new, and nobody outside the project has tested it yet.

Leave `127.0.0.1:` in `compose.yaml`. Without it anyone who finds the server reaches the app, without HTTPS, and a firewall such as `ufw` may not stop that, because Docker adds its own rules.

## Back up and restore

Everything you entered is in `api/data`:

| File | What |
|---|---|
| `api/data/dashboard.db` | the database |
| `api/data/backups/` | a dated copy made before the first change of each day, and one before an update changes the database; at most 14, none older than 14 days, but always the newest |

The copies are on the same disk, so they do not protect you from losing the machine. Copy them somewhere else regularly. They are safe to copy while the app runs. Only the app's user can read them, which is the first user of most servers (1000); as someone else, use `sudo`:

```bash
scp -r user@my-server:student-dashboard/api/data/backups ./dashboard-backups
```

**Do not copy `dashboard.db` while the app is running**, as the copy can be broken. To get an up-to-the-minute backup, stop first:

```bash
docker compose stop
cp api/data/dashboard.db ~/dashboard-backup.db
docker compose start
```

To restore, run these from the `student-dashboard` folder:

1. Stop the app, so nothing writes while you swap files.
   ```bash
   docker compose stop
   ```
2. Move the current database aside (keeping it in case you want it back), then copy in the backup you chose. Replace the date with a real one.
   ```bash
   mkdir ~/dashboard-old
   sudo mv api/data/dashboard.db* ~/dashboard-old/
   sudo cp api/data/backups/dashboard-YYYY-MM-DD.db api/data/dashboard.db
   ```
3. Give the file to the app's user and start. Use your `PUID` and `PGID` if you changed them.
   ```bash
   sudo chown 1000:1000 api/data/dashboard.db
   docker compose start
   ```
4. An old copy also brings back old passwords, removed devices and removed keys. End them all, then sign in again and make new keys. If a password was changed because someone knew it, reset that one too.
   ```bash
   docker compose exec dashboard python -m login signout --all
   ```
   Two things this doesn't end: passkeys and accounts removed since that copy work again. Remove them once more, in Settings > Security and with `docker compose exec dashboard python -m login remove alex`.

## Update

1. Back up, as above.
2. Get the new code.
   ```bash
   git pull
   ```
3. Rebuild and restart. `--pull` also fetches fixes to the base images.
   ```bash
   docker compose build --pull
   docker compose up -d
   ```

**Coming from a version without accounts?** The page asks you to sign in after this. Your data is still there: [make the first account](#make-the-first-account), and it takes everything over. Scripts need a key from then on.

Your data stays in `api/data`. Do not run `git clean -x` in this folder: it deletes your data and `.env`.

## Remove

1. If you turned on Tailscale Serve, turn it off.
   ```bash
   sudo tailscale serve --https=443 off
   ```
2. Stop the app and delete its container and image.
   ```bash
   docker compose down --rmi local
   ```
3. Delete the `student-dashboard` folder. **This deletes your data and backups**, so copy out anything you want first.

## Common problems

Start with the app's own messages: `docker compose logs --tail 50`

| What you see | Likely cause and fix |
|---|---|
| `unable to open database file`, `readonly database` or `Permission denied` | The app can't write to `api/data`. Run `sudo chown -R 1000:1000 api/data` (or your `PUID` and `PGID`), then `docker compose restart` |
| The page says `Invalid host header` | The name in your address bar is not the one in `DASHBOARD_URL`. Correct it in `.env` (or add the name to `ALLOWED_HOSTS`), then `docker compose up -d` |
| Signing in works, then the sign-in page is back | The address is not `https://` or `localhost`, so the browser drops the sign-in |
| "Too many tries" | Five wrong passwords start a wait of 30 seconds that doubles up to 15 minutes. Devices already signed in and passkeys keep working |
| No passkey button | The address in the bar is not exactly `DASHBOARD_URL` |
| Forgot the password | `docker compose exec dashboard python -m login reset your-name` |
| Can't connect from another device | Expected without Tailscale Serve or `ssh -L`: the app only answers the server itself |
| `port is already allocated` | Something else uses 8787. In `compose.yaml` change the line to `"127.0.0.1:9000:8787"`, use 9000 in your addresses and in `tailscale serve`, and if you had no `DASHBOARD_URL` in `.env`, add `DASHBOARD_URL=http://localhost:9000`. Then `docker compose up -d` |
| The app says the database is damaged | It is left untouched. Restore a copy, as above |
| The build stops or is killed on a small server | It probably ran out of memory. Add swap space, or use a larger machine |
