"""python -m unittest, in tools/"""
import json
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from claude_usage import Unreadable, usage

NOW = datetime(2026, 11, 4, 15, 30, tzinfo=timezone.utc)


def said(*limits):
    """What Claude Code 2.1 prints around its report."""
    lines = [{"type": "system", "subtype": "init"}, {"type": "assistant", "message": {}, "usage_report": {"session": {}, "rate_limits": {"limits": list(limits)}}}, {"type": "result", "is_error": False}]
    return "a line that is no JSON\n" + "\n".join(map(json.dumps, lines))


SESSION = {"kind": "session", "group": "session", "percent": 42, "resets_at": "2026-11-04T21:00:00+00:00", "scope": None}
WEEK = {"kind": "weekly_all", "group": "weekly", "percent": 34.5, "resets_at": "2026-11-06T14:00:00+00:00", "scope": None}


class Usage(unittest.TestCase):
    def test_both_limits(self):
        self.assertEqual(usage(said(WEEK, {"kind": "weekly_one_model", "percent": 90}, SESSION), NOW), {
            "windows": [{"kind": "five_hour", "percentUsed": 42, "resetsAt": "2026-11-04T21:00:00+00:00"}, {"kind": "seven_day", "percentUsed": 34.5, "resetsAt": "2026-11-06T14:00:00+00:00"}],
            "updatedAt": "2026-11-04T15:30:00+00:00", "source": "claude"})

    def test_no_window_running_and_over_the_limit(self):
        got = usage(said({**SESSION, "percent": 0, "resets_at": None}, {**WEEK, "percent": 104}), NOW)["windows"]
        self.assertEqual([(w["percentUsed"], w["resetsAt"]) for w in got], [(0, None), (100, WEEK["resets_at"])])

    def test_half_a_report_or_none_is_not_sent(self):
        for text in (said(SESSION), said(SESSION, {**WEEK, "percent": None}), said(), "", "Not logged in"):
            with self.subTest(text[-60:]), self.assertRaises(Unreadable):
                usage(text, NOW)

    def run_with(self, answer, code=0):
        """The whole script, with a stand-in for Claude Code whose path has a space in it."""
        with tempfile.TemporaryDirectory(prefix="stand in ") as folder:
            fake = Path(folder, "fake.py")
            fake.write_text(f"import sys\nassert sys.argv[-1] == '/usage'\nprint({answer!r})\nsys.exit({code})", "utf-8")
            command = f"'{Path(sys.executable).as_posix()}' '{fake.as_posix()}'"
            return subprocess.run([sys.executable, Path(__file__).with_name("claude_usage.py"), "--claude", command], capture_output=True, text=True)

    def test_the_script(self):
        good = self.run_with(said(SESSION, WEEK))
        self.assertEqual((good.returncode, good.stdout.strip()), (0, "not sent, no address given: five_hour 42%, seven_day 34.5%"))
        for bad in (self.run_with("Please log in", 1), self.run_with("Please log in")):
            self.assertEqual((bad.returncode, bad.stdout), (1, ""))
            self.assertIn("not sent: ", bad.stderr)


if __name__ == "__main__":
    unittest.main()
