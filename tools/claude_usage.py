"""Sends your Claude plan's 5-hour and weekly usage to the dashboard. See docs/claude-usage.md.

    python claude_usage.py                                               only show the numbers
    python claude_usage.py http://localhost:8787 --key-file usage.key    send them

It asks Claude Code for its own /usage report, so it never sees your login. Only two percentages and
their reset times are sent. Python's own library is enough.

The key is one of the dashboard's "usage" keys, saved alone in a file only you can read. It is given as
a file because everyone on a machine can see a command's arguments.
"""
import argparse
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from datetime import datetime, timezone
from urllib.parse import urlsplit

# Nothing of yours is loaded or kept: no hooks, plugins, connectors or saved session.
ASK = ["-p", "--safe-mode", "--strict-mcp-config", "--no-session-persistence", "--output-format", "stream-json", "--verbose", "/usage"]
KINDS = {"session": "five_hour", "weekly_all": "seven_day"}  # Claude Code's name -> the dashboard's


class Unreadable(Exception):
    pass


def ask(claude: str) -> str:
    """What Claude Code prints. `claude`: the command, with anything it has to go through."""
    command = shlex.split(claude)
    program = shutil.which(command[0])
    if not program:
        raise Unreadable(f"{command[0]}: command not found")
    # Started from inside a Claude Code session, it would take itself for a part of that one.
    env = {k: v for k, v in os.environ.items() if not k.startswith(("CLAUDECODE", "CLAUDE_CODE_"))}
    # Through a file: a child left behind that still holds a pipe would keep this waiting after the timeout.
    with tempfile.TemporaryFile() as out:
        try:
            code = subprocess.run([program, *command[1:], *ASK], stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.DEVNULL,
                                  env=env, cwd=tempfile.gettempdir(), timeout=60).returncode
        except subprocess.TimeoutExpired:
            raise Unreadable("Claude Code did not answer within a minute") from None
        out.seek(0)
        text = out.read().decode("utf-8", "replace")
    if code:
        raise Unreadable(f"Claude Code stopped with code {code}. Is it signed in?")
    return text


def limits(node):
    """The report's list of limits, wherever in the message it is."""
    if isinstance(node, dict):
        report = node.get("usage_report")
        if isinstance(report, dict):
            return (report.get("rate_limits") or {}).get("limits")
        node = list(node.values())
    if isinstance(node, list):
        return next((found for found in map(limits, node) if found is not None), None)
    return None


def usage(text: str, now: datetime) -> dict:
    """The dashboard's usage record (contracts/usage.schema.json) from what Claude Code printed."""
    found = None
    for line in text.splitlines():
        try:
            found = limits(json.loads(line)) or found
        except ValueError:
            continue  # not every line has to be JSON
    if not found:
        raise Unreadable("no usage report in the answer. It needs a Claude subscription and a recent Claude Code")
    windows = {}
    for limit in found:
        kind = KINDS.get(limit.get("kind"))
        if kind and isinstance(limit.get("percent"), (int, float)):
            windows[kind] = {"kind": kind, "percentUsed": max(0, min(100, limit["percent"])), "resetsAt": limit.get("resets_at")}
    if len(windows) < len(KINDS):
        raise Unreadable("the report does not hold both limits")
    return {"windows": [windows[k] for k in KINDS.values()], "updatedAt": now.isoformat(timespec="seconds"), "source": "claude"}


def read_key(path: str) -> str:
    with open(path, encoding="utf-8-sig", errors="replace") as f:
        if os.name == "posix" and os.fstat(f.fileno()).st_mode & 0o044:
            print(f"warning: others on this machine can read {path}; run: chmod 600 on it", file=sys.stderr)
        key = f.read(200).strip()
    if not re.fullmatch(r"sd_[A-Za-z0-9_-]+", key):  # never echoed, also not by an error further on
        raise Unreadable(f"{path} does not hold a key (one line starting with sd_)")
    return key


class Stay(urllib.request.HTTPRedirectHandler):
    """A redirect would carry the key to wherever it points, so none is followed."""

    def redirect_request(self, *_):
        return None


def send(dashboard: str, record: dict, key: str | None = None) -> None:
    headers, handlers = {"Content-Type": "application/json"}, [Stay]
    if key:
        address = urlsplit(dashboard)
        local = address.hostname in ("localhost", "127.0.0.1")
        if address.scheme != "https" and not (address.scheme == "http" and local):
            raise Unreadable("a key is only sent over https://, or to localhost")
        if local:
            handlers.append(urllib.request.ProxyHandler({}))  # not by way of a proxy, which would see it
        headers["Authorization"] = f"Bearer {key}"
    request = urllib.request.Request(f"{dashboard.rstrip('/')}/api/ingest/usage", json.dumps(record).encode(), headers)
    with urllib.request.build_opener(*handlers).open(request, timeout=15) as answer:
        answer.read()


def main() -> int:
    options = argparse.ArgumentParser(description="Sends your Claude plan's usage to the dashboard.")
    options.add_argument("dashboard", nargs="?", help="its address, such as http://localhost:8787; without it nothing is sent")
    options.add_argument("--claude", default="claude", help='how to start Claude Code, such as "docker exec my-box claude" (default: claude)')
    options.add_argument("--key-file", metavar="PATH", help="a file holding a usage key made in the dashboard's settings")
    given = options.parse_args()
    try:
        key = read_key(given.key_file) if given.dashboard and given.key_file else None
        record = usage(ask(given.claude), datetime.now(timezone.utc))
        if given.dashboard:
            send(given.dashboard, record, key)
    except urllib.error.HTTPError as e:
        hint = {401: ". Make a usage key in the dashboard's settings and give its file with --key-file", 403: ". This key may not send usage: use one of the usage kind"}.get(e.code, "")
        print(f"the dashboard refused it: {e.code} {e.read().decode('utf-8', 'replace')[:300]}{hint}", file=sys.stderr)
        return 1
    except (Unreadable, OSError) as e:
        print(f"not sent: {e}", file=sys.stderr)
        return 1
    print("sent" if given.dashboard else "not sent, no address given:", ", ".join(f"{w['kind']} {w['percentUsed']}%" for w in record["windows"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
