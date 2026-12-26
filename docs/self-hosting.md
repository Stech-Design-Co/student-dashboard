# Hosting it yourself

Student Dashboard shows your week, assignments, exams and to-dos on one screen. This guide runs it on your own machine, such as a home server or a VPS (a rented server).

> **There is no login yet.** Whoever can reach the address can read and change everything. Do not put it on the internet.

> **Alpha.** Expect rough edges. The container has not yet been built or tried on a real server.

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

## Check that it works

1. Wait about half a minute, then look for `healthy` in the status.
   ```bash
   docker compose ps
   ```
2. Ask the app for your profile, which should print a short block of data and no error.
   ```bash
   curl http://localhost:8787/api/profile
   ```

The address `http://localhost:8787` works only on the server itself. If the server has no screen, run this on your own computer and then open the same address there:

```bash
ssh -L 8787:localhost:8787 user@my-server
```

## Settings

All optional. Put them in a file named `.env` next to `compose.yaml`, then run `docker compose up -d` again. Example:

```
# Host names you type to reach the app, besides localhost. Commas, no spaces, no http://
ALLOWED_HOSTS=my-server.example.ts.net

# User and group the app runs as. They must be able to write to api/data.
PUID=1000
PGID=1000
```

## Open it on your own devices

[Tailscale](https://tailscale.com) puts your devices on a private network, called a tailnet. Tailscale Serve gives the app an HTTPS address that only that network can reach.

Everyone on your tailnet, and anyone you share this machine with, gets full access. Add only people you trust with your data.

1. [Install Tailscale](https://tailscale.com/download) on the server and on each device, and sign in, so they can see each other.
2. Put the server's full Tailscale name in `.env`, because the app refuses names it doesn't know. The Tailscale admin page shows it; it ends in `.ts.net`.
   ```
   ALLOWED_HOSTS=my-server.example.ts.net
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

A VPS has a public address. Either:

- wait until the app has a login, or
- keep it private: use Tailscale Serve as above, or the `ssh -L` command.

Leave `127.0.0.1:` in `compose.yaml`. Without it the app is open to anyone who finds the server, and a firewall such as `ufw` may not stop that, because Docker adds its own rules.

## Back up and restore

Everything you entered is in `api/data`:

| File | What |
|---|---|
| `api/data/dashboard.db` | the database |
| `api/data/backups/` | a dated copy made before the first change of each day, and one before an update changes the database; the last 14 |

The copies are on the same disk, so they do not protect you from losing the machine. Copy them somewhere else regularly. They are safe to copy while the app runs:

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
| The page says `Invalid host header` | The name in your address bar is not in `ALLOWED_HOSTS`. Add it to `.env`, then `docker compose up -d` |
| Can't connect from another device | Expected without Tailscale Serve or `ssh -L`: the app only answers the server itself |
| `port is already allocated` | Something else uses 8787. In `compose.yaml` change the line to `"127.0.0.1:9000:8787"`, and use 9000 in your addresses and in `tailscale serve` |
| The app says the database is damaged | It is left untouched. Restore a copy, as above |
| The build stops or is killed on a small server | It probably ran out of memory. Add swap space, or use a larger machine |
