"""Sends your Claude plan's 5-hour and weekly usage to the dashboard. See docs/claude-usage.md.

    python claude_usage.py                          only show the numbers
    python claude_usage.py http://localhost:8787    send them

It asks Claude Code for its own /usage report, so it never sees your login. Only two percentages and
their reset times are sent. Python's own library is enough.
"""
import argparse
import json
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from datetime import datetime, timezone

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


def send(dashboard: str, record: dict) -> None:
    request = urllib.request.Request(f"{dashboard.rstrip('/')}/api/ingest/usage", json.dumps(record).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=15) as answer:
        answer.read()


def main() -> int:
    options = argparse.ArgumentParser(description="Sends your Claude plan's usage to the dashboard.")
    options.add_argument("dashboard", nargs="?", help="its address, such as http://localhost:8787; without it nothing is sent")
    options.add_argument("--claude", default="claude", help='how to start Claude Code, such as "docker exec my-box claude" (default: claude)')
    given = options.parse_args()
    try:
        record = usage(ask(given.claude), datetime.now(timezone.utc))
        if given.dashboard:
            send(given.dashboard, record)
    except urllib.error.HTTPError as e:
        print(f"the dashboard refused it: {e.code} {e.read().decode('utf-8', 'replace')[:300]}", file=sys.stderr)
        return 1
    except (Unreadable, OSError) as e:
        print(f"not sent: {e}", file=sys.stderr)
        return 1
    print("sent" if given.dashboard else "not sent, no address given:", ", ".join(f"{w['kind']} {w['percentUsed']}%" for w in record["windows"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
