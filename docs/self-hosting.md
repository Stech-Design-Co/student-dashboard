# Hosting it yourself

This guide gets Student Dashboard running on your own machine, like a home server or a VPS (a rented server). If you've set up a container before, most of this should look familiar.

> **This is still an alpha,** so some things are a little rough. Everyone gets an account of their own, but I'd still keep it on a private network (see below) rather than open to the internet.

It starts out empty, and [Getting started](getting-started.md) shows you how to put your things in. It can't connect to Canvas yet, so for now that's by hand, with a spreadsheet, or with an agent.

## What you need

- A machine that stays on. The steps below are written for Linux.
- [Docker Engine](https://docs.docker.com/engine/install/) with the Compose plugin (`docker compose version` should print a version).

If `docker` says permission denied, put `sudo` in front of the `docker` commands.

There are two ways to do it, and you end up with the same app. **The ready-made image** is what I'd recommend for most people, since it's one file and there's nothing to build. **Building it yourself** makes more sense if you want to change the code, or only want to run what you've read.

## Start it

> The ready-made image comes with the first release. Until then, [build it yourself](#or-build-it-yourself).

1. Make a folder, and in it a file named `compose.yaml` with this. In a program that manages containers, such as Portainer, Dockge or OpenMediaVault, make a new stack and paste it there.
   ```yaml
   name: student-dashboard
   services:
     dashboard:
       image: ghcr.io/stech-design-co/student-dashboard:0.4.0-alpha
       restart: unless-stopped
       mem_limit: 1g
       pids_limit: 200
       cap_drop: [ALL]
       security_opt: ["no-new-privileges:true"]
       ports:
         - "127.0.0.1:8787:8787"
       environment:
         DASHBOARD_URL: ""
       volumes:
         - data:/data
   volumes:
     data:
   ```
2. Start it: Pull and Up in such a program, or this in the folder:
   ```bash
   docker compose up -d
   ```

It starts again by itself after a reboot, as long as Docker starts at boot.

**Want the data in a folder of your own?** Make it first and give it to the app's user, because the app doesn't run as root: `sudo mkdir -p /srv/dashboard && sudo chown 1000:1000 /srv/dashboard`. Then write `/srv/dashboard:/data` in place of `data:/data`, and leave out the last two lines of the file.

## Or build it yourself

You also need Git. This way the data is in `api/data`, in the folder with the code.

1. Get the code.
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
3. Build and start, which takes a few minutes the first time. Do the same after changing the code.
   ```bash
   docker compose up -d --build
   ```

From here on both ways are the same, except where it says so. Run the commands in the folder with `compose.yaml`.

**In a container program without such a folder,** such as Portainer: `python -m login ...` can be typed in the container's console. For the other commands, use a terminal on the server and write `docker compose -p` and the stack's name in place of `docker compose`. Only `run`, in [restoring](#back-up-and-restore), needs the file itself: save a copy of it in a folder, and add the `-p` there too.

**Keep the stack's name** (or the `name:` line). The data belongs to it, so under another name the app starts empty. The old data is still there under the old name.

## Make the first account

Nobody can sign up from the page: each person needs a link. The first one is in the app's log.

1. Look in the log, in your container program or with this. The link takes over any data already there, so use it yourself.
   ```bash
   docker compose logs dashboard
   ```
   Whoever can read the log can use the link too, until you have. Each start makes a new one and ends the last, and none are made once there is an account.
2. The link starts with `http://localhost:8787`, which works only on the server itself, until you set your own address, [below](#open-it-on-your-own-devices). If the server has no screen, run this on your own computer first and leave it open; the link then works there:
   ```bash
   ssh -L 8787:localhost:8787 user@my-server
   ```
3. Open the link in your browser and choose a username and a password of at least 12 characters.

For each other person, make a link with the first command below, after you have made your own account: that ends all links from before it. Each sees only their own things.

| To | Run after `docker compose exec dashboard` |
|---|---|
| Invite someone | `python -m login invite` (the link works once, for 7 days) |
| Give someone a new password | `python -m login reset alex` (once, for an hour) |
| See who has an account | `python -m login list` |
| Sign someone out everywhere and remove their keys | `python -m login signout alex` |
| The same for everyone | `python -m login signout --all` |
| Delete someone and all their data | `python -m login remove alex` |

Scripts that send data need a key: Settings > Security > Agents.

Every change is kept and can be undone, by anyone in their own account: the menu under your name > History. What someone erases there is gone from the database, but the [daily copies](#back-up-and-restore) still hold it for up to 14 days, and so do backups of your own.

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

## Settings

All optional. Where they go:

- **Ready-made image:** in `compose.yaml` under `environment:`, written as `NAME: "value"`.
- **Built yourself:** in a file named `.env` next to `compose.yaml`, written as below.

Then run `docker compose up -d` again (or Up in your container program).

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
WEBHOOK_HOSTS=agent.example.ts.net:8644

# Only if you build it yourself: user and group the app runs as. They must be able to write to api/data.
PUID=1000
PGID=1000
```

With a mail password in it, keep that file to yourself: `chmod 600` and its name. A `$` in a password is written `$$` in `compose.yaml`; in `.env`, put the password in single quotes.

**Settle `DASHBOARD_URL` before anyone adds a passkey** (Windows Hello, Face ID, Touch ID): a passkey belongs to one address and has to be added again after a change.

With a passkey you sign in, and in Settings > Security you can use it instead of typing the password to make a key, to let an agent read, or to set the address for messages. A new password, email address or passkey always asks for the password: someone who only knows the device's PIN can't lock you out that way.

Without the mail settings you hand out reset links yourself, with the command above. Mail is only ever sent encrypted.

## Open it on your own devices

Signing in needs an `https://` address, or `http://localhost` (Safari may refuse that one too). Over plain `http://` the browser refuses to keep you signed in, because others on the network could read along.

So something in front of the app has to provide HTTPS. Any of these will do:

| | Good for | Who can reach the sign-in page |
|---|---|---|
| [Tailscale Serve](#with-tailscale) | Most people: no domain, no open ports | Only devices on your private network |
| [Caddy](#with-caddy) | You have a domain of your own | Everyone, if the domain is public |
| [A proxy you already run](#with-another-proxy) | nginx, Traefik and the like | As you set it up |

I'd go with Tailscale while this is an alpha, since it keeps the sign-in page off the internet.

Whichever you pick, put the address in the [settings](#settings) as `DASHBOARD_URL`, without a slash at the end, then restart the app. It refuses names it doesn't know.

### With Tailscale

1. [Install Tailscale](https://tailscale.com/download) on the server and on each device, and sign in.
2. Set `DASHBOARD_URL` to the server's full name, such as `https://my-server.example.ts.net`, and restart the app.
3. Turn on Serve. The first time it may print a link for switching on HTTPS; follow it.
   ```bash
   sudo tailscale serve --bg 8787
   ```

**If another app already uses that address,** it's best to give the dashboard a name of its own, with [Tailscale Services](https://tailscale.com/docs/features/tailscale-services). A port of its own works too: `sudo tailscale serve --bg --https=8787 8787`, and the port then belongs in `DASHBOARD_URL` as well. But browsers don't keep sign-ins apart by port, so the other app is sent the dashboard's too. I'd only do that with apps you trust as much as the dashboard.

Do not use `tailscale funnel`: it publishes to the whole internet. Everything else is in [Tailscale's guide to Serve](https://tailscale.com/docs/features/tailscale-serve).

### With Caddy

Caddy gets the certificate by itself. Set `DASHBOARD_URL` to your domain, restart the app, and give Caddy this `Caddyfile`:

```
dashboard.example.com {
	reverse_proxy localhost:8787
}
```

That is for Caddy installed on the server itself. How to install it, and how to use a domain that only your own network can reach: [Caddy's guide](https://caddyserver.com/docs/quick-starts/reverse-proxy) and [how it gets certificates](https://caddyserver.com/docs/automatic-https).

### With another proxy

Point it at `http://localhost:8787`, under a host name that no other app uses, [as above](#with-tailscale). Two things the app needs from it:

- **The host name as the browser sent it.** For nginx: `proxy_set_header Host $host;`
- **Room for imports and changes,** up to 20 MB. For nginx: `client_max_body_size 20m;`

## On a VPS

A VPS has a public address. Keep the app private all the same: use Tailscale Serve as above, or the `ssh -L` command, and not a public domain yet. The login is new, and nobody outside the project has tested it yet.

Leave `127.0.0.1:` in `compose.yaml`. Without it anyone who finds the server reaches the app, without HTTPS, and a firewall such as `ufw` may not stop that, because Docker adds its own rules.

## Back up and restore

Everything you entered is in the app's `/data`:

| File | What |
|---|---|
| `/data/dashboard.db` | the database |
| `/data/backups/` | a dated copy made before the first change of each day, and one before an update changes the database; at most 14, none older than 14 days, but always the newest |

The copies are on the same disk, so they do not protect you from losing the machine. This puts them in a folder `dashboard-backups` next to `compose.yaml`; copy that to another machine regularly. It is safe while the app runs.

```bash
docker compose cp dashboard:/data/backups/. ./dashboard-backups
```

If you needed `sudo` for that, the copies belong to root. Make them yours: `sudo chown -R "$(id -u):$(id -g)" dashboard-backups`

**Do not copy `dashboard.db` while the app is running**, as the copy can be broken. To get an up-to-the-minute backup, stop first:

```bash
docker compose stop
docker compose cp dashboard:/data/dashboard.db ./dashboard-backup.db
docker compose start
```

To restore:

1. See which copies there are.
   ```bash
   docker compose exec dashboard ls /data/backups
   ```
   Is yours somewhere else? Put it back among them first:
   ```bash
   docker compose exec -T dashboard sh -c 'umask 077; mkdir -p /data/backups && cat > /data/backups/dashboard-YYYY-MM-DD.db' < dashboard-YYYY-MM-DD.db
   ```
2. Stop the app, so nothing writes while you swap files.
   ```bash
   docker compose stop
   ```
3. Put the copy in place, with the real date. The current database is moved to `/data/old`, in case you want it back. If the date is wrong, nothing changes.
   ```bash
   docker compose run --rm dashboard sh -c 'cp /data/backups/dashboard-YYYY-MM-DD.db /data/new.db && mkdir -p /data/old && { mv /data/dashboard.db* /data/old/ || true; } && mv /data/new.db /data/dashboard.db'
   ```
   Then start it again:
   ```bash
   docker compose start
   ```
4. An old copy also brings back old passwords, removed devices and removed keys. End them all, then sign in again and make new keys. If a password was changed because someone knew it, reset that one too.
   ```bash
   docker compose exec dashboard python -m login signout --all
   ```
   Two things this doesn't end: passkeys and accounts removed since that copy work again. Remove them once more, in Settings > Security and with `docker compose exec dashboard python -m login remove alex`.

Once all is well, delete what you moved aside: `docker compose exec dashboard rm -r /data/old`

## Update

Back up first, as above. Your data stays where it is.

**Ready-made image:** write the new version at the end of the `image:` line, then Pull and Up, or:

```bash
docker compose pull
docker compose up -d
```

The versions are on the [image's page](https://github.com/Stech-Design-Co/student-dashboard/pkgs/container/student-dashboard). A program that watches images, such as Diun, can tell you about new ones.

**Built yourself:** get the new code, then rebuild. `--pull` also fetches fixes to the base images.

```bash
git pull
docker compose build --pull
docker compose up -d
```

Do not run `git clean -x` in this folder: it deletes your data and `.env`.

**Coming from a version without accounts?** The page asks you to sign in after this. Your data is still there: [make the first account](#make-the-first-account), and it takes everything over. Scripts need a key from then on.

## Remove

If you want to keep anything, make a [backup](#back-up-and-restore) first: step 2 removes the app, and step 3 the data.

1. If you turned on Tailscale Serve, turn it off (with your own port, if you gave it one).
   ```bash
   sudo tailscale serve --https=443 off
   ```
2. Stop the app and delete its container and image.
   ```bash
   docker compose down --rmi all
   ```
3. Delete the data. **This also deletes the backups.** For the ready-made image: `docker compose down --volumes`, or delete the folder you chose. If you built it yourself: delete the `student-dashboard` folder.

## Common problems

Start with the app's own messages: `docker compose logs --tail 50`

| What you see | Likely cause and fix |
|---|---|
| `unable to open database file`, `readonly database` or `Permission denied` | The app can't write to its data folder. Give it to the app's user: `sudo chown -R 1000:1000` and the folder (`api/data` if you built it yourself, with your `PUID` and `PGID`), then `docker compose restart` |
| The page says `Invalid host header` | The name in your address bar is not the one in `DASHBOARD_URL`. Correct it in the [settings](#settings) (or add the name to `ALLOWED_HOSTS`), then `docker compose up -d` |
| Signing in works, then the sign-in page is back | The address is not `https://` or `localhost`, so the browser drops the sign-in |
| "Too many tries" | Five wrong passwords start a wait of 30 seconds that doubles up to 15 minutes. If they weren't yours, use a browser you've signed in on before: it has its own count, until you change the password or clear its cookies. Devices already signed in, passkeys and `python -m login reset` keep working too |
| No passkey button | The address in the bar is not exactly `DASHBOARD_URL` |
| Forgot the password | `docker compose exec dashboard python -m login reset your-name` |
| Can't connect from another device | Expected until something [provides HTTPS](#open-it-on-your-own-devices): the app only answers the server itself |
| `port is already allocated` | Something else uses 8787. In `compose.yaml` change the line to `"127.0.0.1:9000:8787"`, use 9000 in your addresses and in `tailscale serve`, and if `DASHBOARD_URL` was empty, set it to `http://localhost:9000`. Then `docker compose up -d` |
| The app says the database is damaged | It is left untouched. Restore a copy, as above |
| The build stops or is killed on a small server | It probably ran out of memory. Add swap space, or use a larger machine |
