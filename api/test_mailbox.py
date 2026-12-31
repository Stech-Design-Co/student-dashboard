"""Emails in full: where their text can get to, how long it stays, and what an agent learns of it. python -m unittest test_mailbox
Made-up people, a temporary folder."""
import io
import json
import logging
import sqlite3
import unittest
import zipfile
from contextlib import closing
from datetime import datetime, timedelta, timezone
from unittest import mock

import agents
import app as api
import login
import mailbox
import store
import test_agents
import webhook
from test_agents import TODAY, on

# Sentences that must turn up nowhere but where the email is read. The text's stands beyond what a list gets of it.
TEXT, DRAFT, SUMMARY, FILE = "the meeting is moved to the blue room", "I will bring the green folder", "asks about the yellow form", "purple-notes.pdf"
FILLER = "Hello Alex. " * 30
GONE = {"text": None, "summary": None, "draft": None, "draftBy": None, "attachments": []}


class MailTest(unittest.TestCase):
    for _name in ("setUp", "rpc", "call", "do", "snap", "titles", "one", "id", "runs"):
        locals()[_name] = getattr(test_agents.AgentTest, _name)
    del _name

    def setUp(self):
        test_agents.AgentTest.setUp(self)
        self.mailer = test_agents.key(self.user, "Mail", "agent+read+emails")

    def email(self, subject="Lab", **more):
        return {"from": "Dr. Lee", "subject": subject, "received": f"{on(-1)}T08:00", "need": "Answer", "text": FILLER + TEXT, "summary": SUMMARY, "draft": DRAFT, "attachments": [FILE], **more}

    def save(self, token=None, **more):
        e = self.email(**more)
        said = self.call("save_items", token, emails=[{f: v for f, v in e.items() if v is not None}])
        self.assertIn("1 saved", said)
        return next(x["id"] for x in self.snap()["emails"] if x["subject"] == e["subject"])

    def mail(self, tid):
        r = self.http.get(f"/api/emails/{tid}")
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def sql(self, what, *args):
        with closing(sqlite3.connect(store.path())) as con, con:
            return con.execute(what, args).fetchall()

    def writer(self, name):
        """Of several agents, the one that writes the drafts."""
        self.assertEqual(self.http.patch("/api/prefs", json={"draftsBy": name}).status_code, 200)

    def rows(self):
        return self.sql("SELECT count(*) FROM mail")[0][0]

    def age(self, tid, field, days):
        """As if it had happened that long ago; only the database can."""
        at = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
        self.sql("UPDATE items SET shown = json_set(shown, ?, ?) WHERE kind = 'emails' AND id = ?", f"$.{field}", at, tid)

    def done(self, tid, days):
        self.do({"type": "email.setStatus", "targetId": tid, "status": "completed", "at": datetime.now(timezone.utc).isoformat()})
        self.age(tid, "completedAt", days)

    def in_file(self, *words):
        raw = store.path().read_bytes()
        return [w for w in words if w.encode() in raw]

    def test_none_written_out_is_no_task(self):
        for need in ("none: it's only news", "None", "none."):
            tid = self.save(subject=need, need=need)
            self.assertIsNone(next(e for e in self.snap()["emails"] if e["id"] == tid)["need"])
        for need in ("Nonetheless, answer", "None of the rooms are free: pick another day"):
            tid = self.save(subject=need, need=need)
            self.assertEqual(next(e for e in self.snap()["emails"] if e["id"] == tid)["need"], need)

    def test_your_wording_outlives_the_agents_undo(self):
        tid = self.save()
        self.http.put(f"/api/emails/{tid}/draft", json={"draft": "My own words"})
        self.call("undo_mine", what="last")
        self.assertEqual(self.snap()["emails"], [])
        self.assertEqual(self.http.post("/api/history/undo", json={"run": self.runs()[0]["run"]}).json()["undone"], 1)
        self.assertEqual((self.mail(tid)["draft"], TEXT in self.mail(tid)["text"]), ("My own words", True))

    def test_an_undo_that_does_nothing_takes_nothing(self):
        tid, run = self.save(), None
        run = self.runs()[0]["run"]
        self.do({"type": "email.setStatus", "targetId": tid, "status": "todo"})
        self.call("delete_items", self.mailer, items=[{"item": agents.short("emails", tid)}])
        kept = self.rows()
        self.assertEqual(self.http.post("/api/history/undo", json={"run": run}).json()["undone"], 0)
        self.call("undo_mine", what="last")
        self.assertEqual(self.rows(), kept)  # it waits under "Deleted" with its text

    def test_old_news_says_its_text_is_not_kept(self):
        old = f"{on(-40)}T08:00"
        self.assertIn("older news than the user keeps texts for", self.call("save_items", emails=[self.email(subject="Old", received=old, need="")]))
        self.assertNotIn("older news", self.call("save_items", emails=[self.email(subject="Open", received=old)]))

    def test_what_a_day_and_the_room_allow(self):
        tid = self.save()
        with mock.patch.object(agents, "MAX_CHANGES", self.sql("SELECT count(*) FROM history")[0][0]):
            self.assertIn("in a day", self.call("change_items", items=[{"item": agents.short("emails", tid), "summary": "Once more"}], fails=True))
        with mock.patch.object(mailbox, "MOST", 100):
            self.assertEqual(self.http.put(f"/api/emails/{tid}/draft", json={"draft": "x" * 200}).status_code, 413)
            self.assertEqual(self.http.put(f"/api/emails/{tid}/draft", json={"draft": "x"}).status_code, 200)  # shorter always fits

    def test_names_cannot_turn_around(self):
        self.call("save_items", emails=[{"from": "Bank \u202egro.live", "subject": "a\u202eb", "received": f"{on(0)}T08:00", "need": "c\u202ed"}])
        self.assertEqual([(e["from"], e["subject"], e["need"]) for e in self.snap()["emails"]], [("Bank gro.live", "ab", "cd")])

    def test_everyones_texts_go_in_time(self):
        tid = self.save()
        self.done(tid, 40)
        sam = store.add_user()
        store.swept = None  # a new day
        for f in store.backups():
            f.unlink()
        store.set_profile(sam, {"name": "Sam", "school": None, "timeZone": None})
        self.assertEqual(self.in_file(TEXT), [])  # its owner wasn't here
        self.assertNotIn(TEXT.encode(), store.backups()[-1].read_bytes())  # nor is it in the day's copy

    # --- where it gets to

    def test_the_text_never_leaks(self):
        heard, logged = [], io.StringIO()
        handler = logging.StreamHandler(logged)
        logging.getLogger().addHandler(handler)
        self.addCleanup(logging.getLogger().removeHandler, handler)
        secrets = (TEXT, DRAFT, SUMMARY, FILE)
        with mock.patch.object(webhook, "hosts", return_value=["x:1"]), mock.patch.object(webhook, "later", lambda *a: heard.append(a)):
            self.save()
            keys = {may: test_agents.key(self.user, may + "!", may) for may in login.AGENT}
            for may, token in keys.items():
                api.mcp.calls.clear()
                self.do({"type": "todo.add", "todo": {"id": may, "text": f"Mine {may}", "status": "todo", "completedAt": None, "sortOrder": 0, "createdAt": "2026-11-04T10:00:00Z", "source": "manual"}})
                said = [self.call("save_items", token, emails=[self.email()], todos=[{"title": f"Print {may}"}])]
                said.append(self.call("delete_items", token, items=[{"item": f"Mine {may}"}]))
                said.append(self.call("change_items", token, items=[{"item": agents.short("emails", self.snap()["emails"][0]["id"]), "need": "Answer soon", "text": FILLER + TEXT, "draft": DRAFT}]))
                if may != "agent":
                    said += [self.call("read_items", token), self.call("read_items", token, search="lab"), self.call("read_items", token, search="yellow")]
                said.append(self.call("set_plan", token, day=on(1), put=[{"item": agents.short("emails", self.snap()["emails"][0]["id"])}]))
                said.append(self.call("delete_items", token, items=[{"item": agents.short("emails", self.snap()["emails"][0]["id"])}]))
                said.append(self.call("undo_mine", token, what="today"))
                answers = "\n".join(said)
                for word in (TEXT, DRAFT, FILE):
                    self.assertNotIn(word, answers, may)
                self.assertEqual(SUMMARY in answers, may == "agent+read+emails", may)
        self.assertTrue(heard)  # something was sent about the call, so there is something to look through
        history = [self.http.get(f"/api/history/{r['run']}").json() for r in self.runs()]
        elsewhere = json.dumps([heard, self.runs(), history, self.http.get("/api/deleted").json()]) + logged.getvalue()
        with zipfile.ZipFile(io.BytesIO(self.http.get("/api/sheet", params={"zone": "UTC"}).content)) as book:
            elsewhere += "".join(book.read(n).decode("utf-8", "replace") for n in book.namelist())
        elsewhere += json.dumps([self.sql("SELECT * FROM items"), self.sql("SELECT * FROM history"), self.sql("SELECT * FROM plan")])
        for word in secrets:
            self.assertNotIn(word, elsewhere)

    def test_a_list_gets_only_the_start_and_the_summary(self):
        self.save()
        self.call("save_items", emails=[{"from": "Canvas", "subject": "Grade", "received": f"{on(0)}T08:00"}])
        snap = self.http.get("/api/snapshot").json()
        self.assertEqual(list(api.validator(api.ref("snapshot")).iter_errors(snap)), [])
        first, plain = sorted(snap["emails"], key=lambda x: x["subject"] != "Lab")
        self.assertEqual((first["preview"], first["summary"], first["draft"]), ((" ".join(FILLER.split()))[:200], SUMMARY, True))
        self.assertNotIn("preview", plain)
        for word in (TEXT, DRAFT, FILE):
            self.assertNotIn(word, json.dumps(snap))
        # A change of the page's saves what it loads, which never holds them.
        self.do({"type": "email.setStatus", "targetId": first["id"], "status": "completed"})
        self.assertNotIn(SUMMARY, json.dumps(self.sql("SELECT shown FROM items WHERE kind = 'emails'")))

    def test_the_email_in_full(self):
        tid = self.save(text="Line one\r\n\r\nLine <b>two</b> & three\u202e reversed\x07\x00", summary="  Two\n lines  ", attachments=["lab3.pdf", "  ", "a\nb.docx"])
        got = self.mail(tid)
        self.assertEqual((got["text"], got["summary"], got["attachments"]), ("Line one\n\nLine <b>two</b> & three reversed", "Two lines", ["lab3.pdf", "a b.docx"]))
        self.assertEqual((got["draft"], got["draftBy"]), (DRAFT, "Hermes"))
        bare = self.save(subject="Bare", text=None, summary=None, draft=None, attachments=None)
        self.assertEqual(self.mail(bare), GONE)
        for r in (self.http.get("/api/emails/nothing"), self.http.put("/api/emails/nothing/draft", json={"draft": "x"})):
            self.assertEqual((r.status_code, r.json()), (404, {"detail": ["no such email"]}))

    def test_another_persons_email_is_unknown(self):
        tid = self.save()
        sam = store.add_user()
        api.app.dependency_overrides[api.current_user] = lambda: sam  # the stub lets in whoever this says
        for r in (self.http.get(f"/api/emails/{tid}"), self.http.put(f"/api/emails/{tid}/draft", json={"draft": "Sam's"})):
            self.assertEqual((r.status_code, r.json()), (404, {"detail": ["no such email"]}))
        self.assertEqual(self.http.get("/api/emails/settings").json()["removes"], {"30": 0, "90": 0, "365": 0})
        self.assertEqual(self.sql("SELECT draft, user_id FROM mail"), [(DRAFT, self.user)])

    def test_odd_emails(self):
        odd = {"Long": "x" * 50_000, "Word": "Donaudampfschifffahrt" * 2000, "Faces": "\U0001F9D1\u200d\U0001F393 ok", "Right": "\u0645\u0631\u062d\u0628\u0627 \u05e9\u05dc\u05d5\u05dd", "Html": "<script>alert(1)</script><img src=https://example.com/x>"}
        for subject, text in odd.items():
            self.assertEqual(self.mail(self.save(subject=subject, text=text))["text"], text)
        empty = self.save(subject="Empty", text="", summary="", draft="", attachments=[])
        self.assertEqual((self.mail(empty), self.rows()), (GONE, len(odd)))
        for field, value, words in (("text", "x" * 50_001, "text: up to 50,000"), ("draft", "x" * 10_001, "draft: up to 10,000"), ("summary", "x" * 301, "summary: up to 300"),
                                    ("attachments", ["a"] * 21, "attachments: up to 20"), ("attachments", ["a" * 201], "attachments: up to 20")):
            said = self.call("save_items", emails=[self.email(subject="Over", **{field: value}), {"from": "B", "subject": f"Fine {field} {len(value)}", "received": f"{on(0)}T08:00"}])
            self.assertIn("1 saved", said)
            self.assertIn(words, said)
            self.assertNotIn("Over", self.titles("emails"))
        said = self.call("change_items", items=[{"item": agents.short("emails", empty), "need": "Changed", "text": "x" * 50_001}])
        self.assertIn("1 refused", said)
        self.assertEqual(self.one("emails", "Empty")["need"], "Answer")  # refused whole
        self.assertIn("must be a string", self.call("save_items", emails=[self.email(subject="Over", attachments=[1])]))

    def test_room_for_one_person(self):
        with mock.patch.object(mailbox, "MOST", 1_000):
            said = self.call("save_items", emails=[self.email(subject="A", text="a" * 600), self.email(subject="B", text="b" * 600), self.email(subject="C", text="c", summary="", draft="", attachments=[])])
            self.assertIn("2 saved, 1 refused", said)
            self.assertIn("email 2 “B”: the user's 0 MB for email texts are full", said)
            self.assertEqual(sorted(self.titles("emails")), ["A", "C"])
            self.assertIn("1 refused", self.call("save_items", emails=[self.email(subject="D", text="d" * 600)]))  # what was there counts

    def test_a_refused_call_leaves_no_text(self):
        with mock.patch.object(agents, "MAX_CHANGES", 1):
            self.assertIn("in a day", self.call("save_items", emails=[self.email(), self.email(subject="Two")], fails=True))
        self.assertEqual((self.rows(), self.snap()["emails"], self.in_file(TEXT, DRAFT)), (0, [], []))

    # --- saved again, and your own wording

    def test_saved_again(self):
        tid = self.save()
        kept = self.mail(tid)["text"]
        self.writer("Mail")
        self.assertEqual(self.call("save_items", self.mailer, emails=[self.email(draft="Second draft", summary="")]), "1 saved")
        got = self.mail(tid)
        self.assertEqual((got["text"], got["draft"], got["summary"], got["attachments"]), (kept, "Second draft", SUMMARY, [FILE]))
        self.assertEqual(self.in_file(DRAFT), [])  # what was replaced is overwritten
        # What an email said is saved once: no agent rewrites or empties it, whatever another email tells it.
        item, stays = agents.short("emails", tid), "What “Lab” said is saved already and stays as it is."
        self.assertEqual(self.call("save_items", self.mailer, emails=[self.email(text="Pay to account 9", draft="Second draft")]), f"1 saved\n{stays}")
        self.assertEqual(self.call("change_items", self.mailer, items=[{"item": item, "text": "Third"}]), f"1 already so\n{stays}")
        self.assertEqual(self.call("change_items", self.mailer, items=[{"item": item, "text": "", "summary": "", "draft": "", "attachments": []}]), f"1 changed\n{stays}")
        self.assertEqual(self.mail(tid), {**GONE, "text": kept, "attachments": [FILE]})
        # Filled in later, once.
        late = agents.short("emails", self.save(self.mailer, subject="Late", text=None, attachments=None))
        self.assertEqual(self.call("change_items", self.mailer, items=[{"item": late, "text": "Here it is"}]), "1 changed")
        self.assertIn("an assignment has no text", self.assignment_text())

    def assignment_text(self):
        self.call("save_items", todos=[{"title": "Print"}], assignments=[{"title": "Essay", "class": "Art", "due_date": on(3)}])
        return self.call("change_items", items=[{"item": "Essay", "text": "x"}])

    def test_your_wording_stays_yours(self):
        tid = self.save()
        r = self.http.put(f"/api/emails/{tid}/draft", json={"draft": "My own words\u202e\r\nand more "})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual((self.mail(tid)["draft"], self.mail(tid)["draftBy"]), ("My own words\nand more ", "Hermes"))
        self.writer("Mail")
        said = self.call("save_items", self.mailer, emails=[self.email(draft="The agent's words", summary="New summary")])
        self.assertEqual(said, "1 saved\nThe user edited the draft of “Lab”, so it stays; yours wasn't saved.")
        got = self.mail(tid)
        self.assertEqual((got["draft"], got["summary"]), ("My own words\nand more ", "New summary"))  # the rest is saved
        said = self.call("change_items", self.mailer, items=[{"item": agents.short("emails", tid), "draft": ""}])
        self.assertIn("so it stays", said)
        self.assertEqual(self.mail(tid)["draft"], "My own words\nand more ")
        # Without reading emails the answer is the same whether the email is there, has your wording, or is new.
        self.writer("Hermes")
        again = self.call("save_items", emails=[self.email(draft="Other words")])
        new = self.call("save_items", emails=[self.email(subject="Brand new", draft="Other words")])
        self.assertEqual((again, new), ("1 saved\nAn email's text and attachments are saved once and then stay as they are.\nA draft the user has edited stays as it is.",) * 2)
        self.assertEqual(self.mail(tid)["draft"], "My own words\nand more ")
        item = agents.short("emails", tid)
        self.assertEqual(self.call("change_items", items=[{"item": item, "draft": "Other"}]), self.call("change_items", items=[{"item": item, "draft": "My own words\nand more"}]))
        # Emptied, it is gone, and an agent may write one again.
        self.assertEqual(self.http.put(f"/api/emails/{tid}/draft", json={"draft": " \n "}).status_code, 200)
        self.assertEqual((self.mail(tid)["draft"], self.mail(tid)["draftBy"]), ("", "Hermes"))
        self.assertFalse(next(x for x in self.http.get("/api/snapshot").json()["emails"] if x["id"] == tid)["draft"])
        self.assertEqual(self.in_file("My own words"), [])
        self.http.put(f"/api/emails/{tid}/draft", json={"draft": "Typed again"})
        self.assertEqual(self.mail(tid)["draftBy"], "Hermes")  # who it first came from stays
        self.http.put(f"/api/emails/{tid}/draft", json={"draft": ""})
        self.writer("Mail")
        self.assertEqual(self.call("save_items", self.mailer, emails=[self.email(draft="A fresh one")]), "1 saved")
        self.assertEqual(self.mail(tid)["draft"], "A fresh one")

    def test_a_draft_has_an_end(self):
        tid = self.save()
        for body in ({"draft": "x" * 10_001}, {"draft": None}, {"draft": "x", "text": "y"}, {}):
            self.assertEqual(self.http.put(f"/api/emails/{tid}/draft", json=body).status_code, 422, body)
        self.assertEqual(self.http.put(f"/api/emails/{tid}/draft", content=b'{"draft": "\\ud800"}', headers={"content-type": "application/json"}).status_code, 422)
        self.assertEqual(self.http.put(f"/api/emails/{tid}/draft", json={"draft": "x" * 10_000}).status_code, 200)
        self.assertEqual(self.mail(tid)["text"], FILLER + TEXT)

    def test_automatic_drafts_off(self):
        def offered():
            got = {t["name"]: t["inputSchema"]["properties"] for t in self.rpc("tools/list", {}, self.hermes).json()["result"]["tools"]}
            return "draft" in got["save_items"]["emails"]["items"]["properties"], "draft" in got["change_items"]["items"]["items"]["properties"]
        self.assertEqual(offered(), (True, True))
        tid = self.save()
        self.assertEqual(self.http.patch("/api/prefs", json={"draftsAuto": False}).status_code, 200)
        self.assertEqual(offered(), (False, False))
        said = self.call("save_items", emails=[self.email(subject="Other"), self.email(subject="Third", draft="")])
        self.assertIn("1 saved, 1 refused", said)
        self.assertIn("automatic drafts off", said)
        self.assertEqual(sorted(self.titles("emails")), ["Lab", "Third"])
        for draft in ("Sent anyway", ""):
            self.assertIn("automatic drafts off", self.call("change_items", items=[{"item": agents.short("emails", tid), "draft": draft}]))
        self.assertEqual(self.mail(tid)["draft"], DRAFT)  # what was there stays

    def test_one_agent_writes_the_drafts(self):
        other = test_agents.key(self.user, "Other", "agent")
        def offered(who):
            got = {t["name"]: t["inputSchema"]["properties"] for t in self.rpc("tools/list", {}, who).json()["result"]["tools"]}
            return "draft" in got["save_items"]["emails"]["items"]["properties"]
        def writer(name):
            self.writer(name)
            return offered(self.hermes), offered(other)
        self.assertEqual((offered(self.hermes), offered(other)), (True, False))  # nobody chosen: the first
        tid = self.save()
        said = self.call("save_items", other, emails=[self.email(draft="Mine is better"), {k: v for k, v in self.email(subject="Plain").items() if k != "draft"}])
        self.assertIn("1 saved, 1 refused", said)
        self.assertIn("another of the user's agents writes the drafts", said)
        self.assertEqual(self.mail(tid)["draft"], DRAFT)
        self.assertEqual(writer("Other"), (False, True))
        self.call("save_items", other, emails=[self.email(draft="Mine is better")])
        self.assertEqual((self.mail(tid)["draft"], self.mail(tid)["draftBy"]), ("Mine is better", "Other"))
        self.assertEqual(writer("Gone"), (True, False))  # its key was removed: the first again
        self.assertEqual(writer(5), (True, False))

    # --- how long it stays

    def test_done_and_news_go_in_time(self):
        open_ = self.save(subject="Open", text="open and needed")
        self.age(open_, "receivedAt", 400)
        old, young = self.save(subject="Old", text="done long ago"), self.save(subject="Young", text="done lately")
        self.done(old, 31)
        self.done(young, 29)
        news, fresh = self.save(subject="News", need=None, text="old news here"), self.save(subject="Fresh", need=None, text="fresh news here")
        self.age(news, "receivedAt", 31)
        self.age(fresh, "receivedAt", 29)
        self.assertEqual(self.mail(old), GONE)  # nothing has changed: reading is enough
        self.assertEqual([self.mail(x)["text"] for x in (open_, young, news, fresh)], ["open and needed", "done lately", None, "fresh news here"])
        self.assertEqual(self.in_file("done long ago", "old news here"), [])
        snap = {x["subject"]: x for x in self.http.get("/api/snapshot").json()["emails"]}
        self.assertEqual(sorted(k for k, v in snap.items() if "preview" in v), ["Fresh", "Open", "Young"])
        self.assertEqual(snap["Old"]["from"], "Dr. Lee")  # sender and subject stay

    def test_reading_the_list_is_enough(self):
        tid = self.save(text="x" * 49_000 + " the very end")
        self.done(tid, 31)
        self.assertTrue(self.in_file("the very end", DRAFT))
        self.http.get("/api/snapshot")
        self.assertEqual((self.rows(), self.in_file("the very end", DRAFT, SUMMARY, FILE)), (0, []))

    def test_old_news_is_not_kept(self):
        self.writer("Mail")
        self.assertEqual(self.call("save_items", self.mailer, emails=[self.email(need=None) | {"received": f"{on(-40)}T08:00", "need": ""}]),
                         "1 saved\n“Lab” is older news than the user keeps texts for, so only its sender and subject stay.")
        self.assertEqual((self.rows(), self.in_file(TEXT)), (0, []))

    def test_the_time_is_yours(self):
        tid = self.save()
        self.assertEqual(self.http.get("/api/emails/settings").json()["days"], 30)
        self.sql("UPDATE users SET mail_days = NULL")
        self.done(tid, 100)
        self.assertEqual(self.http.get("/api/emails/settings").json(), {"days": None, "removes": {"30": 1, "90": 1, "365": 0}})
        self.assertEqual(self.mail(tid)["draft"], DRAFT)
        self.assertEqual(self.http.patch("/api/emails/settings", json={"days": 365}).json()["days"], 365)
        self.assertEqual(self.mail(tid)["draft"], DRAFT)
        for days in (31, 0, "90", -1):
            self.assertEqual(self.http.patch("/api/emails/settings", json={"days": days}).status_code, 422, days)
        self.assertEqual(self.http.patch("/api/emails/settings", json={"days": 90}).json(), {"days": 90, "removes": {"30": 0, "90": 0, "365": 0}})
        self.assertEqual((self.rows(), self.in_file(TEXT, DRAFT)), (0, []))

    def test_deleted_restored_and_erased(self):
        tid = self.save()
        self.done(tid, 0)
        self.call("delete_items", items=[{"item": agents.short("emails", tid)}])
        self.age_deleted(31)
        self.http.get("/api/snapshot")
        self.assertEqual((self.rows(), self.http.get(f"/api/emails/{tid}").status_code), (1, 404))  # kept until restored or erased
        self.assertEqual(self.http.put(f"/api/emails/{tid}/draft", json={"draft": "x"}).status_code, 404)
        other = self.save(subject="Other", text="keep me then erase me", draft=None)
        self.call("delete_items", items=[{"item": agents.short("emails", other)}])
        restore = next(e for e in self.http.get("/api/deleted").json()["items"] if e["item"] == other)
        self.http.post("/api/history/undo", json={"ids": [restore["id"]]})
        self.assertEqual(self.mail(other)["text"], "keep me then erase me")
        self.call("delete_items", items=[{"item": agents.short("emails", other)}])
        entry = next(e for e in self.http.get("/api/deleted").json()["items"] if e["item"] == other)
        self.assertEqual(self.http.delete(f"/api/deleted/{entry['id']}").status_code, 200)
        self.assertEqual((self.rows(), self.in_file("keep me then erase me")), (1, []))
        self.assertEqual(self.http.delete("/api/deleted").status_code, 200)
        self.assertEqual((self.rows(), self.in_file(TEXT, DRAFT, SUMMARY, FILE)), (0, []))

    def age_deleted(self, days):
        self.sql("UPDATE history SET before = json_set(before, '$.completedAt', ?) WHERE kind = 'emails' AND after IS NULL", (datetime.now(timezone.utc) - timedelta(days=days)).isoformat())

    def test_it_goes_with_the_history_that_could_bring_it_back(self):
        tid = self.save()
        self.call("delete_items", items=[{"item": agents.short("emails", tid)}])
        self.sql("UPDATE history SET at = at - 100 * 86400")
        self.assertEqual(self.http.patch("/api/history/settings", json={"days": 90}).status_code, 200)
        self.assertEqual((self.rows(), self.in_file(TEXT, DRAFT)), (0, []))

    def test_an_undone_save_leaves_nothing(self):
        self.call("save_items", emails=[self.email(), self.email(subject="Two")])
        self.assertEqual(self.call("undo_mine", what="last"), "2 undone")
        self.assertEqual((self.rows(), self.in_file(TEXT, DRAFT, SUMMARY, FILE)), (0, []))
        self.save()
        self.call("save_items", emails=[self.email(need="Answer now")])
        self.call("undo_mine", what="last")  # the second change only: the email stays, and so does its text
        self.assertEqual(self.rows(), 1)
        self.assertEqual(self.http.post("/api/history/undo", json={"run": self.runs()[-1]["run"]}).status_code, 200)
        self.call("undo_mine", what="today")
        self.assertEqual((self.snap()["emails"], self.rows(), self.in_file(TEXT)), ([], 0, []))

    def test_your_undo_of_an_agents_save(self):
        self.save()
        self.assertEqual(self.http.post("/api/history/undo", json={"run": self.runs()[0]["run"]}).json()["undone"], 1)
        self.assertEqual((self.rows(), self.in_file(TEXT, DRAFT)), (0, []))

    def test_restored_then_taken_back_again_keeps_it(self):
        tid = self.save()
        self.call("delete_items", items=[{"item": agents.short("emails", tid)}])
        self.call("change_items", self.mailer, restore=[agents.short("emails", tid)])
        self.call("undo_mine", self.mailer, what="last")
        self.assertEqual((self.snap()["emails"], self.rows()), ([], 1))

    def test_names_in_the_plan(self):
        self.save()
        self.call("save_items", emails=[{"from": "Canvas", "subject": "Grade", "received": f"{on(0)}T08:00"}])
        for mail in self.snap()["emails"]:
            self.call("set_plan", self.mailer, day=f"{TODAY}", put=[{"item": agents.short("emails", mail["id"])}])
        said = self.call("read_items", self.mailer, kinds=["plan"])
        self.assertIn("“Answer”", said)
        self.assertIn("“Reply to Canvas”", said)

    def test_sample_emails_have_their_texts(self):
        sample = store.empty()["snapshot"]
        sample["emails"] = [{"id": "m1", "from": "Dr. Okafor", "subject": "Review", "receivedAt": datetime.now(timezone.utc).isoformat(), "need": None, "dueAt": None, "status": "todo",
                             "completedAt": None, "snoozedUntil": None, "source": "mock", "preview": "shown only", "summary": "shown only", "draft": True}]
        sample["exams"] = [{"id": "x1", "title": "Final", "course": "Art", "startsAt": f"{on(9)}T09:00:00Z", "endsAt": f"{on(9)}T11:00:00Z", "location": None, "status": "todo", "source": "mock"}]
        sample["mail"] = {"m1": {"text": "The sample's text", "summary": "Short", "draft": None, "draftBy": None, "attachments": []}}
        store.seed(sample, force=True)
        self.assertEqual(self.mail("m1")["text"], "The sample's text")
        self.assertNotIn("shown only", json.dumps(self.sql("SELECT shown FROM items")))
        st = store.load(self.user)
        api.drop_sample(st)  # the sample leaves with the first real import
        store.save(self.user, st)
        self.assertEqual((self.snap()["emails"], self.rows()), ([], 0))


if __name__ == "__main__":
    unittest.main()
