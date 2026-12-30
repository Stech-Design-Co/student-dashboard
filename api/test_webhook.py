"""Messages, from an agent's call to a receiver on this machine. python -m unittest test_webhook"""
import base64
import hashlib
import hmac
import json
import os
import ssl
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

import login
import store
import test_agents
import webhook
from test_agents import key, on
from test_login import GOOD, LoginTest, certificate


class Receiver(ThreadingHTTPServer):
    """Keeps what it gets and answers with the next of `codes`, the last one again and again."""

    def __init__(self, *codes, slow=0):
        self.got, self.codes, self.slow = [], list(codes or [204]), slow
        super().__init__(("127.0.0.1", 0), Answer)
        threading.Thread(target=self.serve_forever, daemon=True).start()
        self.address = f"127.0.0.1:{self.server_address[1]}"


class Answer(BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers["content-length"]))
        self.server.got.append((self.path, dict(self.headers.items()), body))
        time.sleep(self.server.slow)
        self.send_response(self.server.codes.pop(0) if len(self.server.codes) > 1 else self.server.codes[0])
        self.send_header("location", "/elsewhere")
        self.end_headers()

    def log_message(self, *_):
        pass


def arrive() -> None:
    for t in list(webhook.running):
        t.join(20)


class MessageTest(test_agents.AgentTest):
    def setUp(self):
        super().setUp()
        webhook.waiting.clear()
        for patch in (mock.patch.object(webhook, "WAITS", (0, 0, 0)), mock.patch.dict(os.environ)):
            patch.start()
            self.addCleanup(patch.stop)

    def listen(self, *codes, slow=0, **switches):
        r = Receiver(*codes, slow=slow)
        self.addCleanup(r.server_close)
        self.addCleanup(r.shutdown)
        os.environ["WEBHOOK_HOSTS"] = f"example.com, {r.address}"
        self.secret = "whsec_" + base64.b64encode(b"x" * 24).decode()
        with store.db() as con:
            con.execute("UPDATE users SET webhook = ? WHERE id = ?", (json.dumps({"id": "h", "url": f"http://{r.address}/hook?a=1", "secret": self.secret, "changed": True, "unclear": True, "last": None, **switches}), self.user))
        return r

    def texts(self, r):
        arrive()
        return [json.loads(body)["data"]["text"] for _, _, body in r.got]

    def mine(self):
        """Things the person entered on a page."""
        self.do({"type": "exam.add", "exam": {"id": "e1", "title": "Midterm", "course": "Physics", "startsAt": f"{on(9)}T10:00:00-05:00", "endsAt": f"{on(9)}T11:00:00-05:00", "location": None, "status": "todo", "completedAt": None, "source": "manual"}},
                {"type": "todo.add", "todo": {"id": "t1", "text": "Buy\npaper", "status": "todo", "completedAt": None, "sortOrder": 0, "createdAt": "2026-12-22T10:00:00Z", "source": "manual"}},
                {"type": "calendar.add", "calendar": {"id": "c1", "name": "Club", "color": "#112233", "source": "manual"}},
                {"type": "event.addMany", "events": [{"id": f"m{n}", "title": "Lecture", "startsAt": f"{on(n)}T11:00:00-05:00", "endsAt": f"{on(n)}T12:00:00-05:00", "allDay": False, "calendarId": "c1", "kind": "other", "source": "manual", "series": "s", "notes": None} for n in (1, 2, 3)]})

    def test_what_changed_is_told(self):
        self.mine()
        r = self.listen()
        self.call("save_items", exams=[{"title": "Midterm", "class": "Physics", "date": on(11), "start": "10:00", "end": "11:00", "same_as": self.id("exams", "Midterm")}])

        self.assertEqual(self.texts(r), [f"Hermes changed your dashboard.\n“Midterm”: {self.local({"x": f"{on(9)}T10:00:00-05:00"}, "x")} → {on(11)} 10:00"])
        self.call("change_items", items=[{"item": self.id("todos", "Buy\npaper"), "done": True, "title": "Paper"}, {"item": test_agents.agents.short("events", "m1"), "start": "09:00", "meetings": "all"}],
                  classes=[{"name": "Physics", "new_name": "Physics I"}], calendars=[{"name": "Club", "color": "#445566"}])
        said = self.texts(r)[-1].split("\n")
        self.assertEqual(said[1:3], ["Class “Physics” is now “Physics I”", "“Paper”: was “Buy paper”, resolved"])
        self.assertIn("“Club”: new color", said)
        self.assertTrue(said[-1].endswith("(and 2 more meetings)"), said)
        self.call("delete_items", items=[{"item": "Paper"}])
        self.assertEqual(self.texts(r)[-1], "Hermes changed your dashboard.\n“Paper”: deleted")
        self.call("change_items", self.reader, restore=[test_agents.agents.short("todos", "t1")])
        self.assertEqual(self.texts(r)[-1], "Claude Code changed your dashboard.\n“Paper”: restored")
        self.assertEqual(len(r.got), 4)

    def test_what_is_its_own_isnt(self):
        r = self.listen()
        self.call("save_items", assignments=[self.essay()], todos=[{"title": "Print"}], events=[{"title": "Talk", "date": on(1), "start": "10:00"}], emails=[{"from": "Dr. Lee", "subject": "Lab", "received": f"{on(0)}T08:00", "need": "Answer"}])
        self.call("change_items", items=[{"item": self.id("todos", "Print"), "title": "Print two"}, {"item": self.id("events", "Talk"), "start": "11:00"}, {"item": self.id("assignments", "Essay 2"), "link": "https://example.com/"}, {"item": self.id("emails", "Lab"), "done": True}])
        self.call("set_plan", day=on(1), put=[{"item": "Essay 2"}])
        self.call("undo_mine", what="last")
        self.assertEqual(self.texts(r), [])
        self.call("change_items", items=[{"item": self.id("assignments", "Essay 2"), "due_date": on(6)}])  # but a due date always counts
        self.assertEqual(self.texts(r), [f"Hermes changed your dashboard.\n“Essay 2”: {on(5)} 23:59 → {on(6)} 23:59"])
        self.call("change_items", self.reader, items=[{"item": self.id("todos", "Print two"), "done": True}])  # and so does another agent's
        self.assertEqual(self.texts(r)[-1], "Claude Code changed your dashboard.\n“Print two”: resolved")

    def test_a_class_changed_or_renamed(self):
        self.do(*({"type": "assignment.add", "assignment": {"id": f"a{n}", "title": f"Lab {n}", "course": "Chemistry", "dueAt": f"{on(3)}T23:59:00-05:00", "status": "todo", "completedAt": None, "sortOrder": 0, "source": "manual"}} for n in (1, 2)))
        r = self.listen()
        self.call("change_items", items=[{"item": "Lab 1", "class": "Physics"}])
        self.assertEqual(self.texts(r), ["Hermes changed your dashboard.\n“Lab 1”: class Chemistry → Physics"])
        self.call("save_items", assignments=[self.essay()])
        self.call("change_items", classes=[{"name": "History", "new_name": "World history"}])  # only its own work in it, but a class is yours
        self.assertEqual(self.texts(r)[-1], "Hermes changed your dashboard.\nClass “History” is now “World history”")

    def test_what_you_changed_since_is_yours(self):
        r = self.listen()
        self.call("save_items", todos=[{"title": "Print"}])
        self.do({"type": "todo.rename", "targetId": self.one("todos", "Print")["id"], "text": "Print two"})
        self.call("delete_items", items=[{"item": "Print two"}])
        self.assertEqual(self.texts(r), ["Hermes changed your dashboard.\n“Print two”: deleted"])

    def test_one_watcher_and_never_too_many(self):
        r = self.listen(changed=False)
        self.call("save_items", assignments=[self.essay()])
        os.environ["WEBHOOK_HOSTS"], hosts = "", os.environ["WEBHOOK_HOSTS"]
        self.call("save_items", assignments=[self.essay(due_date=on(8))])
        self.assertEqual(webhook.waiting, {})  # nobody to tell
        os.environ["WEBHOOK_HOSTS"] = hosts
        before = threading.active_count()
        with mock.patch.object(webhook, "ASKED", 5), mock.patch.object(webhook, "SETTLE", 0.8):
            for n in range(8, 16):
                self.call("save_items", assignments=[self.essay(due_date=on(n))])
            self.assertEqual(len(webhook.waiting), 5)
            self.assertLessEqual(threading.active_count() - before, 3)
            with store.db() as con:
                con.execute("DELETE FROM keys WHERE name = 'Hermes'")
            time.sleep(2)
        self.assertEqual((webhook.waiting, webhook.watching, self.texts(r)), ({}, [], []))  # its key is gone: it has nothing more to say

    def test_only_so_many_on_their_way(self):
        self.call("save_items", self.reader, todos=[{"title": f"T{n}"} for n in range(5)])
        r = self.listen(slow=1)
        for n in range(5):
            self.call("delete_items", items=[{"item": f"T{n}"}])
        self.assertIn("too many at once", webhook.kept(self.user)["last"]["why"])
        self.assertEqual(len(self.texts(r)), webhook.PLACES)

    def test_settled_one_way_or_another(self):
        r = self.listen(changed=False)
        self.call("save_items", assignments=[self.essay(), self.essay(title="Quiz")])
        with mock.patch.object(webhook, "SETTLE", 0.8):
            self.call("save_items", assignments=[self.essay(due_date=on(8)), self.essay(title="Quiz", due_date=on(8)), self.essay(title="Quiz", due_date=on(9))])
            self.call("change_items", items=[{"item": "Essay 2", "due_date": on(8)}])
            self.call("save_items", assignments=[self.essay(title="Quiz", due_date=on(8), same_as="new")])
            time.sleep(1.5)
        self.assertEqual(self.texts(r), [f"Hermes didn’t save, because it was unclear:\n“Quiz”, {on(9)}, which may be your “Quiz”"])

    def test_long_and_many(self):
        self.do(*({"type": "todo.add", "todo": {"id": f"t{n}", "text": f"{n} " + "x" * 300, "status": "todo", "completedAt": None, "sortOrder": 0, "createdAt": "2026-12-22T10:00:00Z", "source": "manual"}} for n in range(9)))
        r = self.listen()
        self.call("delete_items", items=[{"item": test_agents.agents.short("todos", f"t{n}")} for n in range(9)])
        (said,) = self.texts(r)
        self.assertTrue(said.endswith("\nand 4 more"))
        self.assertLess(len(said), 600)

    def test_an_email_is_never_in_a_message(self):
        self.call("save_items", self.reader, emails=[{"from": "Dr. Lee", "subject": "Lab", "received": f"{on(0)}T08:00", "need": "Answer"}], todos=[{"title": "Print"}])
        r = self.listen()
        self.call("delete_items", items=[{"item": self.id("emails", "Lab")}, {"item": "Print"}])
        self.assertEqual(self.texts(r), ["Hermes changed your dashboard.\n“Print”: deleted"])

    def test_unclear_and_left_so(self):
        r = self.listen()
        self.call("save_items", assignments=[self.essay(), self.essay(title="Essay 3")])
        with mock.patch.object(webhook, "SETTLE", 0.6):
            self.assertIn("2 unclear", self.call("save_items", assignments=[self.essay(due_date=on(8)), self.essay(title="Essay 3", due_date=on(8))]))
            self.assertEqual(self.texts(r), [])
            self.assertIn("1 added", self.call("save_items", assignments=[self.essay(due_date=on(8), same_as="new")]))
            time.sleep(1.2)
        self.assertEqual(self.texts(r), [f"Hermes didn’t save, because it was unclear:\n“Essay 3”, {on(8)}, which may be your “Essay 3”"])

    def test_the_switches(self):
        self.mine()
        r = self.listen(changed=False, unclear=False)
        self.call("delete_items", items=[{"item": "Midterm"}])
        self.assertEqual(self.texts(r), [])
        with store.db() as con:
            con.execute("UPDATE users SET webhook = json_set(webhook, '$.changed', json('true'))")
        self.call("delete_items", items=[{"item": "buy paper"}])
        os.environ["WEBHOOK_HOSTS"] = ""  # taken back by whoever runs the server
        self.call("delete_items", items=[{"item": "Lecture", "meetings": "all"}])
        self.assertEqual(len(self.texts(r)), 1)

    def test_signed_as_the_standard_says(self):
        self.mine()
        r = self.listen(500, 204)
        self.call("delete_items", items=[{"item": "Midterm"}])
        arrive()
        self.assertEqual([p for p, _, _ in r.got], ["/hook?a=1"] * 2)  # the second try is the same message
        ids = set()
        for _, head, body in r.got:
            head = {k.lower(): v for k, v in head.items()}
            ids.add(head["webhook-id"])
            self.assertLess(abs(int(head["webhook-timestamp"]) - time.time()), 10)
            mark = hmac.new(base64.b64decode(self.secret[6:]), f"{head['webhook-id']}.{head['webhook-timestamp']}.".encode() + body, hashlib.sha256).digest()
            self.assertEqual(head["webhook-signature"], "v1," + base64.b64encode(mark).decode())
            self.assertEqual((json.loads(body)["type"], json.loads(body)["data"]["agent"]), ("dashboard.changed", "Hermes"))
        self.assertEqual(len(ids), 1)
        self.assertEqual(webhook.kept(self.user)["last"]["why"], "")

    def test_what_goes_wrong(self):
        self.mine()
        for codes, slow, why, tries in (((500,), 0, "it answered 500", 3), ((302,), 0, "it answered 302", 3), ((204,), 1, "it took too long to answer", 3)):
            r = self.listen(*codes, slow=slow)
            with mock.patch.object(webhook, "TIMEOUT", 0.3):
                self.call("save_items", self.reader, todos=[{"title": f"T{why}"}])
                self.assertEqual(self.call("delete_items", items=[{"item": f"T{why}"}]), "1 deleted")  # the agent never waits for it
                arrive()
            self.assertEqual((webhook.kept(self.user)["last"]["why"], [p for p, _, _ in r.got]), (why, ["/hook?a=1"] * tries))
        r.shutdown(), r.server_close()
        self.call("delete_items", items=[{"item": "Midterm"}])
        arrive()
        self.assertIn(webhook.kept(self.user)["last"]["why"], ("it can't be reached", "it took too long to answer"))
        with mock.patch.object(webhook, "changed", side_effect=RuntimeError), self.assertLogs("uvicorn.error"):
            self.assertEqual(self.call("delete_items", items=[{"item": "buy paper"}]), "1 deleted")

    def test_only_a_certificate_that_is_valid(self):
        with tempfile.TemporaryDirectory() as folder:
            files = certificate(Path(folder))
            tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            tls.load_cert_chain(*files)
            trusted = ssl.create_default_context(cafile=files[0])
        r = self.listen()
        r.socket = tls.wrap_socket(r.socket, server_side=True)
        r.handle_error = lambda *_: None  # a sender that refuses the certificate hangs up: that is the test
        hook = {"url": f"https://{r.address}/hook", "secret": self.secret}
        self.assertEqual((webhook.try_once(hook, b"{}", "msg_1"), r.got), ("its certificate is not valid", []))
        with mock.patch.object(webhook.ssl, "create_default_context", return_value=trusted):  # and with one it can check it arrives
            self.assertEqual((webhook.try_once(hook, b"{}", "msg_2"), len(r.got)), ("", 1))

    def test_only_listed_hosts(self):
        with mock.patch.dict(os.environ, WEBHOOK_HOSTS="hermes.example, 10.0.0.5:8644"):
            for fine in ("https://hermes.example/x", "http://hermes.example/x", "https://HERMES.example:443", "http://10.0.0.5:8644/webhooks/dashboard"):
                self.assertTrue(webhook.target(fine))
            for bad in ("http://10.0.0.5/", "http://10.0.0.5:22/", "https://hermes.example:8080/", "https://hermes.example.evil/", "https://evil/?hermes.example", "https://hermes.example@evil/", "https://a:b@hermes.example/", "ftp://hermes.example/", "file:///etc/passwd",
                        "http://127.0.0.1/", "https://hermes.example/a b", "https://hermes.example/\r\nx: y", "https://hermes.example/#x", "https://hermes.example:x/", "", "hermes.example"):
                with self.assertRaises(login.HTTPException, msg=bad):
                    webhook.target(bad)
        with mock.patch.dict(os.environ, WEBHOOK_HOSTS=""), self.assertRaises(login.HTTPException):
            webhook.target("https://hermes.example/")


class SettingsTest(LoginTest):
    def test_setting_it_up(self):
        alex, sam = self.join("alex"), self.join("sam")
        r = Receiver()
        self.addCleanup(r.server_close)
        self.addCleanup(r.shutdown)
        os.environ["WEBHOOK_HOSTS"] = ""
        self.assertEqual(alex.get("/api/webhook").json(), {"hosts": [], "url": None, "changed": True, "unclear": True, "last": None})
        self.assertEqual(alex.put("/api/webhook", json={"password": GOOD, "url": f"http://{r.address}/x"}).status_code, 422)
        os.environ["WEBHOOK_HOSTS"] = r.address
        self.assertEqual(alex.put("/api/webhook", json={"password": "not the password", "url": f"http://{r.address}/x"}).status_code, 403)
        self.assertEqual(alex.post("/api/webhook/test").status_code, 404)
        self.assertEqual(alex.patch("/api/webhook", json={"changed": False, "unclear": True}).status_code, 404)
        made = alex.put("/api/webhook", json={"password": GOOD, "url": f"http://{r.address}/x"}).json()
        self.assertTrue(made["secret"].startswith("whsec_"))
        self.assertNotIn("secret", alex.get("/api/webhook").json())
        self.assertEqual(alex.post("/api/webhook/test").json()["last"]["why"], "")
        self.assertEqual(alex.post("/api/webhook/test").status_code, 429)
        self.assertEqual(json.loads(r.got[0][2])["type"], "dashboard.test")
        got = alex.patch("/api/webhook", json={"changed": False, "unclear": True}).json()
        self.assertEqual((got["changed"], got["unclear"]), (False, True))
        again = alex.put("/api/webhook", json={"password": GOOD, "url": f"http://{r.address}/y"}).json()
        self.assertEqual((again["changed"], again["last"], again["secret"] == made["secret"]), (False, None, False))
        self.assertIsNone(sam.get("/api/webhook").json()["url"])
        login.mailed.clear()
        self.assertEqual(sam.post("/api/webhook/test").status_code, 404)
        self.assertIsNone(alex.put("/api/webhook", json={"password": GOOD, "url": None}).json()["url"])


for inherited in (MessageTest, SettingsTest):  # the helpers, not the other files' tests again
    for name in [n for n in dir(inherited) if n.startswith("test_") and n not in vars(inherited)]:
        setattr(inherited, name, None)
del LoginTest
