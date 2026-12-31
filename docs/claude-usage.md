# Claude usage on the dashboard

If you use Claude a lot, it helps to see how close you are to your limits without having to go and check. `tools/claude_usage.py` puts your Claude plan's 5-hour and weekly limits in the Claude usage panel. It asks Claude Code for its own `/usage` report and sends two percentages and their reset times. It never sees your login, and asking costs no usage.

> Claude Code's docs call this report experimental, so an update might break it. If that happens the script sends nothing, and the panel tells you how old its numbers are.

## What you need

- A Claude subscription. An API key has no such limits.
- Claude Code, signed in, on a machine that can reach the dashboard and is usually on. The limits belong to your account, so one machine sees the use of all your devices. Written against Claude Code 2.1.
- Python 3.11 or newer.
- This project's code on that machine, or only the file `tools/claude_usage.py`. Run the commands below from the folder that `tools` is in.
- For sending by itself: the steps below are for Linux. On Windows or macOS use the system's own scheduler with the same command.

## Try it

1. Look at the numbers without sending them, to see that Claude Code answers:
   ```bash
   python3 tools/claude_usage.py
   ```
2. Make a key in the dashboard, Settings > Security > Agents, that may send Claude usage. It can do nothing else. Save it in a file only you can read:
   ```bash
   (umask 077; cat > ~/.dashboard-key)
   ```
   Paste the key, press Enter, then Ctrl+D.
3. Send the numbers once, with your own address, and reload the dashboard:
   ```bash
   python3 tools/claude_usage.py http://localhost:8787 --key-file ~/.dashboard-key
   ```

The first time you send anything, sample data leaves the dashboard. What you added stays.

If Claude Code runs inside a container or sandbox, say how to reach it:

```bash
python3 tools/claude_usage.py http://localhost:8787 --key-file ~/.dashboard-key --claude "docker exec my-box claude"
```

## Every 10 minutes, on Linux

Asking much more often gains nothing: the numbers change slowly, and too many requests may be turned away.

1. `/etc/systemd/system/claude-usage.service`, run as the user who is signed in to Claude Code:
   ```ini
   [Unit]
   Description=Claude usage to the dashboard

   [Service]
   Type=oneshot
   User=alex
   ExecStart=/usr/bin/python3 /home/alex/student-dashboard/tools/claude_usage.py http://localhost:8787 --key-file /home/alex/.dashboard-key --claude /home/alex/.local/bin/claude
   ```
2. `/etc/systemd/system/claude-usage.timer`:
   ```ini
   [Unit]
   Description=Claude usage to the dashboard, every 10 minutes

   [Timer]
   OnBootSec=2min
   OnUnitActiveSec=10min

   [Install]
   WantedBy=timers.target
   ```
3. Turn it on, and look at what it did:
   ```bash
   sudo systemctl enable --now claude-usage.timer
   journalctl -u claude-usage -n 5
   ```

## If it says "not sent"

| Message | Likely cause |
|---|---|
| `command not found` | Give the full path to Claude Code with `--claude` |
| `stopped with code 1. Is it signed in?` | Start `claude` as that user and sign in |
| `no usage report in the answer` | No subscription, a Claude Code that is too old, or a report that has changed |
| `the dashboard refused it: 400` | The host name is not in `ALLOWED_HOSTS` ([self-hosting.md](self-hosting.md)) |
