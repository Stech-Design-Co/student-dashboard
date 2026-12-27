"""python -m unittest, in tools/"""
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from claude_usage import Unreadable, send, usage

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

    def run_with(self, answer, code=0, *more):
        """The whole script, with a stand-in for Claude Code whose path has a space in it."""
        with tempfile.TemporaryDirectory(prefix="stand in ") as folder:
            fake = Path(folder, "fake.py")
            fake.write_text(f"import sys\nassert sys.argv[-1] == '/usage'\nprint({answer!r})\nsys.exit({code})", "utf-8")
            command = f"'{Path(sys.executable).as_posix()}' '{fake.as_posix()}'"
            return subprocess.run([sys.executable, Path(__file__).with_name("claude_usage.py"), "--claude", command, *more], capture_output=True, text=True)

    def test_the_script(self):
        good = self.run_with(said(SESSION, WEEK))
        self.assertEqual((good.returncode, good.stdout.strip()), (0, "not sent, no address given: five_hour 42%, seven_day 34.5%"))
        for bad in (self.run_with("Please log in", 1), self.run_with("Please log in")):
            self.assertEqual((bad.returncode, bad.stdout), (1, ""))
            self.assertIn("not sent: ", bad.stderr)

    def dashboard(self, status, **headers):
        """A made-up dashboard on this machine that answers `status` and remembers what it was sent."""
        seen = []

        class Answer(BaseHTTPRequestHandler):
            def do_POST(self):
                self.rfile.read(int(self.headers["Content-Length"]))
                seen.append((self.path, self.headers["Authorization"]))
                self.send_response(status)
                for name, value in headers.items():
                    self.send_header(name, value)
                self.send_header("Content-Length", "0")
                self.end_headers()

            do_GET = do_POST

            def log_message(self, *_):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Answer)
        threading.Thread(target=server.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return f"http://127.0.0.1:{server.server_port}", seen

    def key_file(self, text="sd_made-up_Key1\n", mode=0o600):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        path = Path(folder.name, "usage.key")
        path.write_text(text, "utf-8")
        path.chmod(mode)
        return str(path)

    def test_the_key_goes_along_and_is_never_printed(self):
        address, seen = self.dashboard(200)
        r = self.run_with(said(SESSION, WEEK), 0, address, "--key-file", self.key_file())
        self.assertEqual((r.returncode, seen), (0, [("/api/ingest/usage", "Bearer sd_made-up_Key1")]), r.stderr)
        self.assertNotIn("made-up_Key1", r.stdout + r.stderr)

    def test_a_refusal_says_what_to_do(self):
        for status, words in ((401, "--key-file"), (403, "usage kind")):
            r = self.run_with(said(SESSION, WEEK), 0, self.dashboard(status)[0], "--key-file", self.key_file())
            self.assertEqual(r.returncode, 1)
            self.assertIn(words, r.stderr)
            self.assertNotIn("made-up_Key1", r.stderr)

    def test_the_key_never_travels_in_the_clear(self):
        for address in ("http://example.com", "http://192.168.1.2:8787", "http://localhost.example.com", "ftp://localhost", "example.com"):
            with self.subTest(address), self.assertRaisesRegex(Unreadable, "https"):
                send(address, {}, "sd_key")

    def test_a_redirect_is_not_followed_with_the_key(self):
        elsewhere, seen = self.dashboard(200)
        for status in (302, 307):
            r = self.run_with(said(SESSION, WEEK), 0, self.dashboard(status, Location=elsewhere)[0], "--key-file", self.key_file())
            self.assertEqual((r.returncode, seen), (1, []))

    def test_a_file_without_a_key(self):
        for text in ("", "my password", "sd_two\nsd_lines"):
            r = self.run_with(said(SESSION, WEEK), 0, "http://localhost:9", "--key-file", self.key_file(text))
            self.assertEqual(r.returncode, 1)
            self.assertIn("does not hold a key", r.stderr)
            self.assertNotIn("password", r.stderr)

    @unittest.skipUnless(os.name == "posix", "Windows has no such permissions")
    def test_a_key_file_others_can_read_is_warned_about(self):
        address = self.dashboard(200)[0]
        for mode, warned in ((0o600, False), (0o644, True)):
            r = self.run_with(said(SESSION, WEEK), 0, address, "--key-file", self.key_file(mode=mode))
            self.assertEqual(("warning" in r.stderr, r.returncode), (warned, 0))


if __name__ == "__main__":
    unittest.main()
