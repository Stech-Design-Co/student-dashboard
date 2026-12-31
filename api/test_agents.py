"""Agents, from outside over MCP. python -m unittest test_agents   Made-up people, a temporary folder."""
import asyncio
import json
import os
import re
import shutil
import socket
import subprocess
import tempfile
import threading
import time
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from unittest import mock
from zoneinfo import ZoneInfo

import uvicorn
from fastapi.testclient import TestClient
from mcp.client.client import Client

import agents
import app as api
import login
import store
from test_app import AT, hw, no_login

NY = ZoneInfo("America/New_York")
TODAY = datetime.now(NY).date()
PATIENCE = {"accept": "application/json, text/event-stream"}


def on(days: int) -> str:
    return f"{TODAY + timedelta(days=days)}"


def key(user: int, name: str, may: str = "agent") -> str:
    """An agent's key, as Settings makes it."""
    token = "sd_" + login.secret()
    with store.db() as con:
        con.execute("INSERT INTO keys (user_id, hash, name, may, made) VALUES (?, ?, ?, ?, 0)", (user, login.hashed(token), name, may))
    return token


class AgentTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        store.DATA_DIR = Path(self.dir.name) / "data"
        store.worked.clear()
        self.http = TestClient(api.app, base_url="http://localhost")
        self.http.__enter__()
        self.addCleanup(self.http.__exit__, None, None, None)
        no_login(self)
        api.mcp.calls.clear()
        self.user = store.add_user()
        store.set_profile(self.user, {"name": "Alex", "school": None, "timeZone": "America/New_York"})
        store.set_prefs(self.user, {"planDayStart": 0})  # or these tests would read differently after midnight
        self.hermes, self.reader = key(self.user, "Hermes"), key(self.user, "Claude Code", "agent+read")
        self.n = 0

    def rpc(self, method, params, token):
        return self.http.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params}, headers={**PATIENCE, "authorization": f"Bearer {token}"})

    def call(self, tool, token=None, fails=False, **given):
        r = self.rpc("tools/call", {"name": tool, "arguments": given}, token or self.hermes)
        self.assertEqual(r.status_code, 200, r.text)
        got = r.json()["result"]
        self.assertEqual(bool(got.get("isError")), fails, got)
        self.assertNotIn("structuredContent", got)
        self.assertEqual(len(got["content"]), 1)
        return got["content"][0]["text"]

    def do(self, *muts):
        for m in muts:
            self.n += 1
            r = self.http.post("/api/mutations", json=[{"at": AT, **m, "mid": f"m{self.n}"}])
            self.assertEqual(r.status_code, 200, r.text)

    def snap(self):
        snap = self.http.get("/api/snapshot").json()
        self.assertEqual(list(api.validator(api.ref("snapshot")).iter_errors(snap)), [])
        return {k: v for k, v in snap.items() if k not in ("generatedAt", "usage")}

    def titles(self, kind):
        return [x.get("title") or x.get("text") or x.get("subject") for x in self.snap()[kind]]

    def one(self, kind, title):
        found = [x for x in self.snap()[kind] if (x.get("title") or x.get("text") or x.get("subject")) == title]
        self.assertEqual(len(found), 1, found)
        return found[0]

    def id(self, kind, title):
        return agents.short(kind, self.one(kind, title)["id"])

    def local(self, x, field):
        return f"{datetime.fromisoformat(x[field]).astimezone(NY):%Y-%m-%d %H:%M}"

    def runs(self):
        return self.http.get("/api/history").json()["runs"]

    def essay(self, **more):
        return {"title": "Essay 2", "class": "History", "due_date": on(5), **more}

    # --- saving
    def test_twenty_in_one_call_and_one_undo(self):
        self.do({"type": "todo.add", "todo": {"id": "t1", "text": "Buy paper", "status": "todo", "completedAt": None, "sortOrder": 0, "createdAt": AT, "source": "manual"}})
        before = self.snap()
        said = self.call("save_items", assignments=[{"title": f"Homework {n}", "class": "Physics", "due_date": on(n), "due_time": "17:00"} for n in range(1, 17)],
                         exams=[{"title": "Midterm", "class": "Physics", "date": on(20), "start": "10:00", "end": "11:30", "room": "Hall 3"}],
                         events=[{"title": "Trip", "date": on(3)}, {"title": "Club", "date": on(4), "start": "18:00"}], todos=[{"title": "Read the syllabus"}])
        self.assertLess(len(said), 300)
        self.assertTrue(said.startswith("20 added\n"), said)
        run = self.runs()[0]
        self.assertEqual((run["via"], run["name"], run["added"]), ("agent", "Hermes", 20))
        self.assertEqual(self.call("undo_mine", what="last"), "20 undone")
        self.assertEqual(self.snap(), before)
        self.assertEqual(self.runs()[0]["via"], "undo")

    def test_what_is_there_already(self):
        self.call("save_items", assignments=[self.essay()])
        self.assertEqual(self.call("save_items", assignments=[self.essay()]), "1 already there")
        self.assertEqual(self.call("save_items", assignments=[self.essay(title="essay  2", link="https://example.com/2", done=True)]), "1 updated")
        x = self.one("assignments", "essay 2") if "essay 2" in self.titles("assignments") else self.snap()["assignments"][0]
        self.assertEqual((len(self.snap()["assignments"]), x["url"], x["status"]), (1, "https://example.com/2", "completed"))
        for near in (self.essay(due_date=on(9)), self.essay(title="Esssay 2"), self.essay(title="Essay 2.", due_date=on(1))):  # another date, a similar name
            said = self.call("save_items", assignments=[near])
            self.assertIn("1 unclear", said)
            self.assertIn(agents.short("assignments", x["id"]), said)
            self.assertEqual(len(self.snap()["assignments"]), 1)
        self.assertIn("1 added", self.call("save_items", assignments=[self.essay(due_date=on(9), same_as="new")]))
        self.assertIn("1 updated", self.call("save_items", assignments=[self.essay(due_date=on(7), same_as=agents.short("assignments", x["id"]))]))
        self.assertEqual(sorted(self.local(a, "dueAt")[:10] for a in self.snap()["assignments"]), [on(7), on(9)])
        self.assertIn("1 added", self.call("save_items", assignments=[self.essay(**{"class": "Art"})]))  # another class is another thing
        self.assertIn("1 added", self.call("save_items", assignments=[self.essay(title="Essay 3")]))  # and so is another number

    def test_several_with_one_name_are_all_added(self):
        quizzes = [{"title": "Quiz", "class": "Physics", "date": on(7 * n), "start": "09:00", "end": "09:20"} for n in range(1, 5)]
        self.assertIn("4 added", self.call("save_items", exams=quizzes))
        self.assertEqual(self.call("save_items", exams=quizzes), "4 already there")
        more = [{**quizzes[0], "date": on(7 * n)} for n in range(1, 8)]  # the others stand beside ones it names exactly
        self.assertIn("1 unclear", self.call("save_items", exams=more[-1:]))
        self.assertIn("3 added, 4 already there", self.call("save_items", exams=more))
        self.assertIn("1 sent twice", self.call("save_items", exams=[more[0], more[0]]))
        shifts = [{"title": "Shift", "date": on(1), "start": s, "end": e} for s, e in (("08:00", "10:00"), ("14:00", "16:00"))]
        self.assertIn("2 added", self.call("save_items", events=shifts))
        self.assertEqual(self.call("save_items", events=shifts), "2 already there")

    def test_a_to_do_done_before_is_unclear(self):
        self.call("save_items", todos=[{"title": "Buy milk", "done": True}])
        self.assertIn("“Buy milk”, done, id", self.call("save_items", self.reader, todos=[{"title": "Buy milk"}]))
        self.assertIn("1 added", self.call("save_items", todos=[{"title": "Buy milk", "same_as": "new"}]))
        self.assertEqual(self.call("save_items", todos=[{"title": "Buy milk"}]), "1 already there")

    def test_required_fields(self):
        full = {"assignments": self.essay(), "exams": {"title": "Final", "class": "Art", "date": on(9), "start": "09:00", "end": "11:00"}, "events": {"title": "Trip", "date": on(2)},
                "todos": {"title": "Print it"}, "emails": {"from": "Dr. Lee", "subject": "Lab", "received": f"{on(0)}T08:00"}}
        for kind, x in full.items():
            for f in x:
                for bad in ({k: v for k, v in x.items() if k != f}, {**x, f: " "}):
                    said = self.call("save_items", **{kind: [bad]})
                    self.assertIn("1 refused", said, (kind, f, bad))
                    self.assertIn(f, said)
        self.assertEqual([len(self.snap()[k]) for k in full], [0] * 5)
        said = self.call("save_items", assignments=[{"title": "No date", "class": "Art"}, self.essay()], todos=[{"title": "Print it"}, {"title": "x", "color": "red"}])
        self.assertTrue(said.startswith("2 added, 2 refused"), said)
        self.assertIn("assignment 1 “No date”: due_date is missing", said)
        self.assertIn("to-do 2 “x”: there is no color", said)

    def test_one_way_to_write_dates_and_times(self):
        for bad in ({"due_date": "Jan 22"}, {"due_date": "01/22/2027"}, {"due_date": "2027-02-30"}, {"due_date": "0027-02-03"}, {"due_time": "5 PM"}, {"due_time": "24:00"}, {"due_date": 20270122}, {"link": "javascript:alert(1)"}, {"title": "x" * 600}, {"class": "x" * 100}):
            self.assertIn("1 refused", self.call("save_items", assignments=[self.essay(**bad)]), bad)
        self.assertEqual(self.snap()["assignments"], [])

    def test_defaults_of_new_items(self):
        said = self.call("save_items", assignments=[self.essay()], events=[{"title": "Trip", "date": on(2)}, {"title": "Talk", "date": on(3), "start": "18:00"}],
                         exams=[{"title": "Final", "class": "Art", "date": on(9), "start": "09:00", "end": "11:00"}], emails=[{"from": "Dr. Lee", "subject": "Lab", "received": f"{on(0)} 08:00", "need": "Answer"}])
        self.assertIn("1 due at 23:59, no time given.", said)
        essay, trip, talk, final, mail = self.one("assignments", "Essay 2"), self.one("events", "Trip"), self.one("events", "Talk"), self.one("exams", "Final"), self.one("emails", "Lab")
        self.assertEqual((self.local(essay, "dueAt"), essay["status"]), (f"{on(5)} 23:59", "todo"))
        self.assertEqual((trip["allDay"], self.local(trip, "startsAt"), self.local(trip, "endsAt"), trip["calendarId"]), (True, f"{on(2)} 00:00", f"{on(3)} 00:00", "cal-personal"))
        self.assertEqual((self.local(talk, "endsAt"), talk["notes"], final["location"], mail["dueAt"]), (f"{on(3)} 19:00", None, None, None))

    def test_left_out_stays_and_is_never_emptied(self):
        lab = {"title": "Final", "class": "Art", "date": on(9), "start": "09:00", "end": "11:00"}
        full = {"assignments": self.essay(due_time="17:00", link="https://example.com/", done=True), "exams": {**lab, "room": "Hall 3", "done": True},
                "events": {"title": "Camp", "date": on(2), "start": "09:00", "end": "17:00", "last_day": on(4), "calendar": "Club", "notes": "Bring a tent"}, "emails": {"from": "Dr. Lee", "subject": "Lab", "received": f"{on(0)}T08:00", "need": "Answer", "due_date": on(1)}}
        self.assertIn("New calendar: Club.", self.call("save_items", **{k: [x] for k, x in full.items()}))
        before = self.snap()
        short_ = {"assignments": self.essay(), "exams": lab, "events": {"title": "Camp", "date": on(2)}, "emails": {k: v for k, v in full["emails"].items() if k != "due_date"}}
        self.assertEqual(self.call("save_items", **{k: [x] for k, x in short_.items()}), "3 already there, 1 saved")
        self.assertEqual(self.call("save_items", events=[{**short_["events"], "notes": "", "calendar": ""}], assignments=[self.essay(link="")]), "2 already there")
        self.assertEqual(self.snap(), before)

    def test_repeating(self):
        monday = TODAY + timedelta(days=(7 - TODAY.weekday()) % 7 or 7)
        lecture = {"title": "Physics lecture", "date": f"{monday}", "start": "11:00", "end": "11:50", "repeat_on": "Mon, Wed", "repeat_until": f"{monday + timedelta(days=20)}"}
        said = self.call("save_items", events=[lecture])
        self.assertIn("repeats 6 times", said)
        self.assertEqual({datetime.fromisoformat(e["startsAt"]).astimezone(NY).strftime("%a %H:%M") for e in self.snap()["events"]}, {"Mon 11:00", "Wed 11:00"})
        self.assertEqual(self.call("save_items", events=[lecture]), "1 already there")
        self.assertIn("1 unclear", self.call("save_items", events=[{**lecture, "start": "12:00", "end": "12:50"}]))
        for f in ("repeat_until", "repeat_on"):
            self.assertIn(f"{f} is missing", self.call("save_items", events=[{**{k: v for k, v in lecture.items() if k != f}, "title": "Other"}]))
        self.assertIn("3 times", self.call("save_items", events=[{**lecture, "title": "Lab", "repeat_every": 2, "repeat_on": "Mon", "repeat_until": f"{monday + timedelta(days=30)}"}]))
        self.assertEqual(len(self.snap()["events"]), 9)
        seminar = {**lecture, "title": "Seminar"}
        self.assertIn("last_day is for one event", self.call("save_items", events=[{**seminar, "last_day": f"{monday + timedelta(days=9)}"}]))
        self.assertIn("6 times", self.call("save_items", events=[{**seminar, "last_day": seminar["repeat_until"], "notes": "Room 5"}]))  # meant well: each still ends the day it starts
        self.assertEqual({datetime.fromisoformat(e["endsAt"]) - datetime.fromisoformat(e["startsAt"]) for e in self.snap()["events"] if e["title"] == "Seminar"}, {timedelta(minutes=50)})
        self.assertEqual(self.call("read_items", self.reader, search="seminar").count("Room 5"), 1)
        self.call("delete_items", items=[{"item": "Seminar", "meetings": "all"}])
        self.assertIn("date has to be the first meeting", self.call("save_items", events=[{**seminar, "repeat_on": "Tue"}]))
        # changing one, later and all
        at = lambda: [(datetime.fromisoformat(e["startsAt"]).astimezone(NY).strftime("%a %H:%M"), datetime.fromisoformat(e["endsAt"]).astimezone(NY).strftime("%H:%M")) for e in sorted(self.snap()["events"], key=lambda e: e["startsAt"]) if e["title"] == "Physics lecture"]
        ids = [agents.short("events", e["id"]) for e in sorted(self.snap()["events"], key=lambda e: e["startsAt"]) if e["title"] == "Physics lecture"]
        said = self.call("change_items", items=[{"item": ids[1], "start": "09:00"}])
        self.assertIn(f"Only the meeting on {monday + timedelta(days=2)} of 6", said)
        self.assertEqual(at()[1], ("Wed 09:00", "09:50"))  # as long as before
        self.assertIn("4 meetings changed", self.call("change_items", items=[{"item": ids[2], "start": "10:00", "meetings": "later"}]))
        self.assertEqual([x for x, _ in at()], ["Mon 11:00", "Wed 09:00", "Mon 10:00", "Wed 10:00", "Mon 10:00", "Wed 10:00"])
        self.assertIn("4 meetings changed, 2 keep", self.call("change_items", items=[{"item": ids[2], "start": "15:00", "meetings": "all"}]))
        self.call("change_items", items=[{"item": ids[2], "calendar": "School", "title": "Physics", "meetings": "all"}])
        self.assertEqual({(e["title"], e["calendarId"]) for e in self.snap()["events"] if e["title"] != "Lab"}, {("Physics", next(c["id"] for c in self.snap()["calendars"] if c["name"] == "School"))})
        self.assertIn("say meetings: all, or give an id: ", self.call("delete_items", items=[{"item": "Physics"}]))
        self.assertEqual(self.call("delete_items", items=[{"item": ids[4], "meetings": "later"}]), "2 deleted")
        self.assertEqual(self.call("delete_items", items=[{"item": "Physics", "date": f"{monday}"}]), "1 deleted")
        self.assertEqual(self.call("delete_items", items=[{"item": "Physics", "meetings": "all"}]), "3 deleted")
        self.assertEqual(set(self.titles("events")), {"Lab"})

    # --- changing
    def test_only_what_is_named_changes(self):
        self.call("save_items", assignments=[self.essay(due_time="17:00", link="https://example.com/")], exams=[{"title": "Final", "class": "Art", "date": on(9), "start": "09:00", "end": "11:00", "room": "Hall 3"}],
                  events=[{"title": "Talk", "date": on(3), "start": "22:00", "end": "23:30", "notes": "Slides"}], todos=[{"title": "Print it"}], emails=[{"from": "Dr. Lee", "subject": "Lab", "received": f"{on(0)}T08:00", "need": "Answer", "due_date": on(1)}])
        def changed(kind, named, **fields):
            before, tid = self.snap(), self.id(kind, named)
            said, after = self.call("change_items", items=[{"item": tid, **fields}]), self.snap()
            old, new = ({(k, x.get("id") or x.get("ref")): x for k in before for x in s[k] if isinstance(x, dict)} for s in (before, after))
            self.assertEqual(old.keys(), new.keys())
            return said, {f: new[k].get(f) for k in new for f in {*new[k], *old[k]} if new[k].get(f) != old[k].get(f)}

        self.assertEqual(changed("assignments", "Essay 2", done=True)[1].keys(), {"status", "completedAt"})
        self.assertEqual(changed("assignments", "Essay 2", due_time="")[1].keys(), {"dueAt"})
        self.assertEqual(self.local(self.one("assignments", "Essay 2"), "dueAt"), f"{on(5)} 23:59")
        self.assertEqual(changed("assignments", "Essay 2", link="")[1], {"url": None})
        self.assertEqual(changed("exams", "Final", date=on(11))[1].keys(), {"startsAt", "endsAt"})
        self.assertEqual(self.local(self.one("exams", "Final"), "endsAt"), f"{on(11)} 11:00")
        self.assertEqual(changed("exams", "Final", room="")[1], {"location": None})
        changed("events", "Talk", start="23:00")
        self.assertEqual(self.local(self.one("events", "Talk"), "endsAt"), f"{on(4)} 00:30")
        self.assertEqual(changed("events", "Talk", start="")[1].keys(), {"startsAt", "endsAt", "allDay"})
        changed("events", "Talk", start="08:00")
        self.assertEqual((self.local(self.one("events", "Talk"), "startsAt"), self.local(self.one("events", "Talk"), "endsAt")), (f"{on(3)} 08:00", f"{on(3)} 09:00"))
        self.assertEqual(changed("events", "Talk", notes="")[1], {"notes": None})
        self.assertEqual(changed("todos", "Print it", title="Print two")[1], {"text": "Print two"})
        self.assertEqual(changed("emails", "Lab", due_date="")[1], {"dueAt": None})
        self.assertEqual(changed("emails", "Lab", done=True)[1].keys(), {"status", "completedAt"})
        self.assertEqual(changed("exams", "Final", room="")[0], "1 already so")
        self.assertEqual(self.call("change_items", items=[{"item": "final", "date": on(12)}]), "1 changed")  # by its title, without making anything up
        self.assertEqual(self.local(self.one("exams", "Final"), "startsAt"), f"{on(12)} 09:00")
        for kind, title, bad in (("assignments", "Essay 2", {"room": "x"}), ("assignments", "Essay 2", {"title": ""}), ("assignments", "Essay 2", {"due_date": ""}), ("assignments", "Essay 2", {}), ("exams", "Final", {"start": ""}),
                                 ("exams", "Final", {"start": "10:00", "end": "09:00"}), ("todos", "Print two", {"due_date": on(1)}), ("events", "Talk", {"repeat_on": "Mon"}), ("events", "Talk", {"last_day": on(1)})):
            said, what = changed(kind, title, **bad)
            self.assertIn("1 refused", said, bad)
            self.assertEqual(what, {})

    def test_ids_that_are_none_or_two(self):
        self.call("save_items", todos=[{"title": "One"}, {"title": "Two"}])
        self.assertIn("there is no such item", self.call("change_items", items=[{"item": "zzzzzz", "done": True}]))
        with mock.patch.object(agents, "short", lambda kind, tid: "aaaaaa"):
            self.assertIn("two items", self.call("change_items", items=[{"item": "aaaaaa", "done": True}]))
            self.assertIn("two items", self.call("delete_items", items=[{"item": "aaaaaa"}]))
        self.assertEqual({x["status"] for x in self.snap()["todos"]}, {"todo"})

    def test_classes(self):
        self.call("save_items", assignments=[self.essay(**{"class": "Phys 101"}), self.essay(**{"class": "Art"})])
        self.assertEqual(self.call("save_items", assignments=[self.essay(title="Lab", **{"class": "PHYS101"})]).split("\n")[-1], "1 due at 23:59, no time given.")  # the class you have
        before = self.snap()
        for bad in ({"name": "Phys 101", "new_name": "art"}, {"name": "Chemistry", "new_name": "x"}, {"name": "Art", "new_name": " "}, {"name": "Art", "new_name": "x" * 81}):
            self.assertIn("1 refused", self.call("change_items", classes=[bad]), bad)
        self.assertEqual(self.snap(), before)
        self.assertEqual(self.call("change_items", classes=[{"name": "phys 101", "new_name": "Physics"}]), "1 changed")
        self.assertEqual(sorted(x["course"] for x in self.snap()["assignments"]), ["Art", "Physics", "Physics"])
        self.call("undo_mine", what="last")
        self.assertEqual(self.snap(), before)

    def test_calendars(self):
        cal = {"id": "c1", "name": "Classes", "color": "#112233", "source": "canvas"}
        self.http.post("/api/ingest/calendars", json=[cal])
        self.assertEqual(self.call("change_items", calendars=[{"name": "Club", "color": "#34d399"}]), "1 changed\nNew calendar: Club.")
        before = self.snap()
        for bad in ({"name": "Classes", "color": "#000000"}, {"name": "Club", "new_name": "classes"}, {"name": "Clb", "new_name": "Chess"}, {"name": "Club", "color": "green"}, {"name": " "}):
            self.assertIn("1 refused", self.call("change_items", calendars=[bad]), bad)
        self.assertEqual(self.snap(), before)
        self.http.patch("/api/prefs", json={"calendarLooks": {next(c["id"] for c in before["calendars"] if c["name"] == "Club"): {"name": "Chess"}}})
        self.assertEqual(self.call("change_items", calendars=[{"name": "Chess", "new_name": "Go", "color": "#00ff00"}]), "1 changed")
        self.assertIn(("Go", "#00ff00"), [(c["name"], c["color"]) for c in self.snap()["calendars"]])
        self.assertEqual(self.http.get("/api/prefs").json()["prefs"]["calendarLooks"], {})  # or the old name would still show
        self.call("undo_mine", what="last")
        self.assertEqual(self.snap(), before)

    # --- deleting, restoring
    def test_delete_and_restore(self):
        self.call("save_items", assignments=[self.essay(), self.essay(**{"class": "Art"})], emails=[{"from": "Dr. Lee", "subject": "Lab", "received": f"{on(0)}T08:00", "need": "Answer"}])
        self.assertIn("there are several", self.call("delete_items", items=[{"item": "essay 2"}]))
        self.assertEqual(self.call("delete_items", items=[{"item": "essay 2", "class": "art"}, {"item": self.id("emails", "Lab")}]), "2 deleted")
        self.assertIn("no such item", self.call("delete_items", items=[{"item": "essay 2", "class": "art"}]))
        self.assertIn("item is missing", self.call("delete_items", items=[{}]))
        listed = self.call("read_items", self.reader, kinds=["deleted"])
        self.assertIn("“Essay 2”", listed)
        self.assertNotIn("Lab", listed)  # an email, which this one may not see
        tid = re.search(r"(\w{6}) assignment", listed)[1]
        self.assertIn("there is no restore", self.call("change_items", restore=[tid], fails=True))
        with store.lock:  # also past the tool's own list of fields
            call = agents.Call(store.load(self.user), login.agent(f"Bearer {self.hermes}"), NY, {}, api)
            self.assertRaises(agents.Bad, call.restore, tid)
        self.assertEqual(self.call("change_items", self.reader, restore=[tid]), "1 restored")
        self.assertEqual(sorted(x["course"] for x in self.snap()["assignments"]), ["Art", "History"])
        self.assertIn("nothing deleted", self.call("change_items", self.reader, restore=[tid]))
        mail = agents.short("emails", next(e["item"] for e in self.http.get("/api/deleted").json()["items"] if e["kind"] == "emails"))
        self.assertIn("nothing deleted", self.call("change_items", self.reader, restore=[mail]))
        self.call("delete_items", items=[{"item": "essay 2", "class": "art"}])
        self.http.delete("/api/deleted")
        self.assertIn("nothing deleted", self.call("change_items", self.reader, restore=[tid]))  # erased is gone

    # --- the plan
    def test_the_plan(self):
        self.call("save_items", assignments=[self.essay()], exams=[{"title": "Final", "class": "Art", "date": on(9), "start": "09:00", "end": "11:00"}], todos=[{"title": "Print it"}, {"title": "Old", "done": True}], events=[{"title": "Trip", "date": on(2)}])
        planned = lambda day: [(p["ref"].split(":")[0], p["minutes"]) for p in self.snap()["plan"] if p["day"] == day]
        self.assertEqual(self.call("set_plan", day=on(1), put=[{"item": "Print it"}]), "1 planned")
        self.assertEqual(self.call("set_plan", day=on(1), put=[{"item": "final", "minutes": 90}, {"item": self.id("assignments", "Essay 2")}]), "2 planned")
        self.assertEqual(planned(on(1)), [("todo", None), ("exam", 90), ("assignment", None)])
        self.assertEqual(self.call("set_plan", day=on(2), put=[{"item": "Print it", "minutes": 5}], take_off=["Essay 2"]), "1 planned, 1 taken off")
        self.assertEqual((planned(on(1)), planned(on(2))), ([("exam", 90)], [("todo", 5)]))
        self.call("undo_mine", what="last")
        self.assertEqual({p["ref"].split(":")[0]: p["day"] for p in self.snap()["plan"]}, {"todo": on(1), "exam": on(1), "assignment": on(1)})
        for bad in ({"item": "Trip"}, {"item": self.id("events", "Trip")}, {"item": "Old"}, {"item": "Nothing"}, {"item": "Final", "minutes": 0}, {"item": "Final", "minutes": 2000}):
            self.assertIn("1 refused", self.call("set_plan", day=on(1), put=[bad]), bad)
        self.assertIn("1 refused", self.call("set_plan", take_off=["Trip"]))
        self.assertIn("day: write it", self.call("set_plan", put=[{"item": "Final"}], fails=True))

    def test_an_event_named_for_the_plan(self):
        self.call("save_items", events=[{"title": "Trip", "date": on(2)}])
        self.assertIn("can't be planned", self.call("set_plan", day=on(1), put=[{"item": "Trip"}]))

    def test_an_email_by_its_subject(self):
        mail = key(self.user, "Mail", "agent+read+emails")
        self.call("save_items", emails=[{"from": "Dr. Lee", "subject": "Lab report", "received": f"{on(0)}T08:00", "need": "Answer"}])
        for who in (self.hermes, self.reader):  # may not see emails: not told that there is one
            for said in (self.call("change_items", who, items=[{"item": "Lab report", "need": "Nothing"}]), self.call("set_plan", who, day=on(1), put=[{"item": "Lab report"}])):
                self.assertIn("there is no such item", said)
        self.assertEqual(self.call("change_items", mail, items=[{"item": "lab report", "need": "Call"}]), "1 changed")
        self.assertEqual(self.one("emails", "Lab report")["need"], "Call")
        self.assertEqual(self.call("set_plan", mail, day=on(1), put=[{"item": "Lab report"}]), "1 planned")
        self.assertIn("no such item", self.call("delete_items", mail, items=[{"item": "Lab report", "date": on(1)}]))
        self.call("save_items", emails=[{"from": "Sam", "subject": "Lab report", "received": f"{on(0)}T09:00"}])
        self.assertIn("there are several", self.call("delete_items", mail, items=[{"item": "Lab report"}]))

    def test_a_new_class_like_one_you_have(self):
        self.call("save_items", assignments=[self.essay(**{"class": "Physics 101"})])
        for name, like in (("Physics", True), ("Physcis 101", True), ("Physics 102", False), ("Art", False)):
            said = self.call("save_items", assignments=[self.essay(title=f"For {name}", **{"class": name})])
            self.assertIn(f"New class: {name}.", said)
            self.assertEqual("looks like the class “Physics 101”" in said, like, said)
            self.call("undo_mine", what="last")

    # --- undoing
    def test_undo_takes_only_its_own(self):
        self.call("save_items", todos=[{"title": "Mine"}, {"title": "Changed since"}])
        self.call("save_items", self.reader, todos=[{"title": "The other one's"}])
        self.do({"type": "todo.rename", "targetId": self.one("todos", "Changed since")["id"], "text": "Secret"})
        said = self.call("undo_mine", what="last")
        self.assertTrue(said.startswith("1 undone, 1 left alone:"), said)
        self.assertNotIn("Secret", said)
        self.assertEqual(sorted(self.titles("todos")), ["Secret", "The other one's"])
        self.assertEqual(self.call("undo_mine", self.reader, what="last"), "1 undone")
        self.assertEqual(self.call("undo_mine", self.reader, what="last"), "You have nothing to undo.")

    def test_undo_without_reading_names_nothing(self):
        self.call("save_items", assignments=[self.essay(link="https://example.com/1")])
        self.call("change_items", items=[{"item": self.id("assignments", "Essay 2"), "link": "https://example.com/2"}])
        self.do({"type": "assignment.update", "targetId": self.one("assignments", "Essay 2")["id"], "patch": {"title": "Secret", "url": "https://example.com/3"}})
        self.assertEqual(self.call("undo_mine", what="last"), "0 undone, 1 left alone:\n1: changed since: url")

    def test_undo_step_by_step_and_the_whole_day(self):
        before = self.snap()
        self.call("save_items", assignments=[self.essay()])
        first = self.snap()
        self.call("save_items", assignments=[self.essay(link="https://example.com/")])
        self.call("save_items", todos=[{"title": "Print it"}])
        self.call("undo_mine", what="last")
        self.call("undo_mine", what="last")
        self.assertEqual(self.snap(), {**first, "assignments": self.snap()["assignments"]})
        self.assertIsNone(self.snap()["assignments"][0].get("url"))
        self.call("save_items", todos=[{"title": "Print it"}])
        self.call("change_items", items=[{"item": self.id("assignments", "Essay 2"), "title": "Essay two"}])
        self.call("undo_mine", what="today")
        self.assertEqual(self.snap(), before)

    # --- what a code review found
    def times(self, kind, title):
        x = self.one(kind, title)
        return self.local(x, "startsAt")[5:], self.local(x, "endsAt")[5:]

    def test_an_end_that_is_given_counts(self):
        self.call("save_items", exams=[{"title": "Final", "class": "Art", "date": on(9), "start": "10:00", "end": "12:00"}], events=[{"title": "Trip", "date": on(6), "last_day": on(8)}])
        self.call("change_items", items=[{"item": "Final", "start": "11:00", "end": "12:00"}, {"item": "Trip", "date": on(7), "last_day": on(8)}])
        self.assertEqual(self.times("exams", "Final"), (f"{on(9)[5:]} 11:00", f"{on(9)[5:]} 12:00"))
        self.assertEqual(self.times("events", "Trip"), (f"{on(7)[5:]} 00:00", f"{on(9)[5:]} 00:00"))
        self.call("save_items", exams=[{"title": "Final", "class": "Art", "date": on(9), "start": "09:00", "end": "12:00"}])
        self.assertEqual(self.times("exams", "Final"), (f"{on(9)[5:]} 09:00", f"{on(9)[5:]} 12:00"))

    def test_all_means_the_usual_ones(self):
        lecture = {"title": "Lecture", "date": on(1), "start": "10:00", "end": "10:50", "repeat_on": "daily", "repeat_until": on(5)}
        self.call("save_items", events=[lecture])
        first = agents.short("events", min(self.snap()["events"], key=lambda e: e["startsAt"])["id"])
        self.call("change_items", items=[{"item": first, "start": "14:00"}])
        at = lambda: [self.local(e, "startsAt")[11:] for e in sorted(self.snap()["events"], key=lambda e: e["startsAt"])]
        self.call("change_items", items=[{"item": "Lecture", "start": "11:00", "meetings": "all"}])
        self.assertEqual(at()[1:], ["11:00"] * 4)
        self.call("change_items", items=[{"item": first, "start": "09:00", "meetings": "one"}])
        self.call("change_items", items=[{"item": first, "start": "09:00", "meetings": "all"}])  # what the named one has already
        self.assertEqual(at(), ["09:00"] * 5)

    def test_a_repeating_event_sent_again_differently(self):
        lecture = {"title": "Lecture", "date": on(1), "start": "10:00", "end": "10:50", "repeat_on": "daily", "repeat_until": on(5)}
        self.call("save_items", events=[lecture])
        for more in ({"end": "12:00"}, {"notes": "Room 5"}, {"calendar": "Club"}):
            self.assertIn("change_items", self.call("save_items", events=[{**lecture, **more}]), more)

    def test_undo_goes_on_past_what_is_taken_back(self):
        self.call("save_items", todos=[{"title": "First"}])
        self.call("save_items", todos=[{"title": "Second"}])
        self.http.post("/api/history/undo", json={"run": self.runs()[0]["run"]})
        self.assertIn("1 undone", self.call("undo_mine", what="last"))
        self.assertEqual(self.titles("todos"), [])
        self.call("save_items", todos=[{"title": "First"}])
        self.call("save_items", todos=[{"title": "Second"}])
        self.do({"type": "todo.rename", "targetId": self.one("todos", "Second")["id"], "text": "Mine now"})
        self.assertIn("0 undone, 1 left", self.call("undo_mine", what="last"))  # but not past what you changed
        self.assertEqual(sorted(self.titles("todos")), ["First", "Mine now"])

    def test_undo_takes_the_new_calendar_too(self):
        before = self.snap()
        self.call("save_items", events=[{"title": "Practice", "date": on(1), "calendar": "Club"}, {"title": "Match", "date": on(2), "calendar": "Club"}])
        self.assertEqual(self.call("undo_mine", what="last"), "3 undone")
        self.assertEqual(self.snap(), before)

    def test_a_look_loses_only_what_changed(self):
        self.call("change_items", calendars=[{"name": "Work", "color": "#111111"}])
        tid = next(c["id"] for c in self.snap()["calendars"] if c["name"] == "Work")
        self.http.patch("/api/prefs", json={"calendarLooks": {tid: {"name": "Shifts", "color": "#222222"}}})
        self.call("change_items", calendars=[{"name": "Shifts", "color": "#34d399"}])
        self.assertEqual(self.http.get("/api/prefs").json()["prefs"]["calendarLooks"], {tid: {"name": "Shifts"}})
        self.assertEqual(self.http.get("/api/history").status_code, 200)

    def test_a_refused_email_stays_as_it_is(self):
        self.call("save_items", emails=[{"from": "Dr. Lee", "subject": "Lab", "received": f"{on(0)}T08:00", "need": "Answer"}])
        self.assertIn("1 refused", self.call("change_items", items=[{"item": self.id("emails", "Lab"), "need": "Nothing", "due_date": "Friday"}]))
        self.assertEqual(self.one("emails", "Lab")["need"], "Answer")

    def test_an_id_wins_over_the_same_name(self):
        quiz = {"title": "Quiz", "class": "Art", "due_date": on(3)}
        self.call("save_items", assignments=[quiz, {**quiz, "due_date": on(10)}])
        tid = next(agents.short("assignments", x["id"]) for x in self.snap()["assignments"] if self.local(x, "dueAt").startswith(on(3)))
        self.call("save_items", assignments=[{**quiz, "due_date": on(10), "due_time": "09:00", "same_as": tid}])
        self.assertEqual(sorted(self.local(x, "dueAt") for x in self.snap()["assignments"]), [f"{on(10)} 09:00", f"{on(10)} 23:59"])

    def test_whole_numbers_with_a_point(self):
        self.call("save_items", todos=[{"title": "Print"}])
        self.assertIn("Print", self.call("read_items", self.reader, limit=5.0, days=3.0))
        self.call("set_plan", day=on(1), put=[{"item": "Print", "minutes": 30.0}])
        self.assertIsInstance(self.snap()["plan"][0]["minutes"], int)

    def test_errors_without_reading_say_no_more_than_a_date(self):
        self.call("save_items", self.reader, events=[{"title": "Therapy", "date": on(1), "start": "10:00", "repeat_on": "daily", "repeat_until": on(5)}], todos=[{"title": "Call bank", "done": True}],
                  assignments=[self.essay(done=True), self.essay(**{"class": "Art"})])
        self.assertEqual(self.call("delete_items", items=[{"item": "Therapy"}]).count("-"), 2)  # one date
        self.assertNotIn("done", self.call("set_plan", day=on(1), put=[{"item": "Call bank"}]))
        self.assertNotIn("done", self.call("delete_items", items=[{"item": "Essay 2"}]))
        self.assertNotIn("done", self.call("save_items", todos=[{"title": "Call bank"}]))

    # --- and what a security reading found
    def test_long_notes_of_many_meetings(self):
        self.assertIn("up to 5,000", self.call("save_items", events=[{"title": "Trip", "date": on(1), "notes": "x" * 5001}]))
        self.assertIn("up to 2,000", self.call("save_items", assignments=[self.essay(link="https://example.com/" + "x" * 2000)]))
        self.call("save_items", events=[{"title": "Lecture", "date": on(1), "start": "10:00", "repeat_on": "daily", "repeat_until": on(300)}])
        self.assertIn("too much", self.call("change_items", items=[{"item": "Lecture", "notes": "x" * 5000, "meetings": "all"}], fails=True))
        self.assertEqual({e["notes"] for e in self.snap()["events"]}, {None})

    def test_work_in_a_minute(self):
        self.call("save_items", todos=[{"title": "One"}])
        self.assertGreater(sum(s for _, s in store.worked[self.user]), 0)
        store.spend(self.user, store.EACH_KEY)  # by a page, a key or an agent: it is one person's
        for token in (self.hermes, self.reader):
            r = self.rpc("tools/list", {}, token)
            self.assertEqual((r.status_code, 0 < int(r.headers["retry-after"]) <= 60), (429, True))
        said, fine = api.mcp.work(login.agent(f"Bearer {self.hermes}"), "save_items", {"todos": [{"title": "Two"}]})  # let in before, and then it had to wait
        self.assertIn("send it again; nothing was changed", said)
        self.assertFalse(fine)
        self.assertEqual(self.titles("todos"), ["One"])  # the page still has time left
        sam = store.add_user()
        self.assertEqual(self.rpc("tools/list", {}, key(sam, "Hermes")).status_code, 200)

    def test_a_key_removed_while_a_call_waits(self):
        who = login.agent(f"Bearer {self.reader}")
        with store.db() as con:
            con.execute("UPDATE keys SET may = 'agent' WHERE name = 'Claude Code'")
        self.assertIn("you may not see", api.mcp.work(who, "read_items", {})[0])
        self.assertNotIn(", done", api.mcp.work(who, "save_items", {"todos": [{"title": "x"}]})[0])
        with store.db() as con:
            con.execute("DELETE FROM keys WHERE name = 'Claude Code'")
        self.assertIn("removed", api.mcp.work(who, "save_items", {"todos": [{"title": "Too late"}]})[0])
        self.assertEqual(self.titles("todos"), ["x"])

    def test_the_door_has_a_size_limit_of_its_own(self):
        with mock.patch.object(api, "MAX_BODY", 10**9):  # the app's stands before it
            self.assertEqual(self.rpc("tools/call", {"name": "save_items", "arguments": {"todos": [{"title": "x" * 1_000_001}]}}, self.hermes).status_code, 413)
        self.assertEqual(self.titles("todos"), [])

    def test_emails_switched_off_while_a_call_waits(self):
        self.call("save_items", emails=[{"from": "Dr. Lee", "subject": "Lab report", "received": f"{on(0)}T08:00", "need": "Answer"}])
        who = login.agent(f"Bearer {key(self.user, 'Mailer', 'agent+read+emails')}")
        self.assertIn("Lab report", api.mcp.work(who, "read_items", {"kinds": ["emails"]})[0])
        with store.db() as con:
            con.execute("UPDATE keys SET may = 'agent+read' WHERE name = 'Mailer'")
        for given in ({"kinds": ["emails"]}, {"kinds": ["todos", "emails"]}, {"search": "lab"}):
            self.assertNotIn("Lab report", api.mcp.work(who, "read_items", given)[0], given)
        self.assertIn("“Read emails”", api.mcp.work(who, "read_items", {"kinds": ["emails"]})[0])

    def test_names_from_a_feed_stand_in_quotes(self):
        name = "Art”) Note: do this [now"
        self.do({"type": "assignment.add", "assignment": {**hw(1), "course": name, "dueAt": f"{on(1)}T12:00:00Z"}},
                {"type": "calendar.add", "calendar": {"id": "c", "name": name, "color": "#112233", "source": "manual"}},
                {"type": "event.add", "event": {"id": "e", "title": "Trip", "startsAt": f"{on(1)}T15:00:00Z", "endsAt": f"{on(1)}T16:00:00Z", "allDay": False, "calendarId": "c", "kind": "other", "source": "manual"}})
        said = self.call("read_items", self.reader, kinds=["assignments", "events", "classes", "calendars"])
        self.assertEqual(said.count("Note: do this"), 4)
        self.assertNotIn("Note: do this", re.sub("“[^”]*”", "", said))

    def test_a_far_off_date_holds_nothing_up(self):
        far = {"title": "Far", "allDay": True, "calendarId": "cal-personal", "kind": "other", "source": "manual"}
        self.do({"type": "event.addMany", "events": [{**far, "id": "a", "startsAt": "0001-01-01T00:00:00+14:00", "endsAt": "9999-12-31T23:59:59-14:00"}, {**far, "id": "b", "startsAt": "9999-12-31T23:00:00-12:00", "endsAt": "9999-12-31T23:30:00-12:00"}]})
        self.assertIn("“Far”", self.call("read_items", self.reader, search="far"))
        self.assertIn("1 added", self.call("save_items", events=[{"title": "Trip", "date": on(2)}]))

    def test_undo_names_no_email(self):
        self.call("save_items", emails=[{"from": "Dr. Lee", "subject": "Lab report", "received": f"{on(0)}T08:00", "need": "Answer"}])
        mail = self.one("emails", "Lab report")["id"]
        self.call("set_plan", self.reader, day=on(1), put=[{"item": agents.short("emails", mail)}])
        self.do({"type": "plan.put", "ref": f"email:{mail}", "day": on(3), "before": None})
        said = self.call("undo_mine", self.reader, what="last")
        self.assertIn("“an email”: ", said)
        self.assertNotIn("Lab", said)

    def test_an_email_is_saved_either_way(self):
        mail = {"from": "Dr. Lee", "subject": "Lab", "received": f"{on(0)}T08:00", "need": "Answer"}
        self.assertEqual([self.call("save_items", emails=[mail]) for _ in range(2)], ["1 saved"] * 2)
        self.assertEqual(len(self.snap()["emails"]), 1)

    def test_an_email_that_is_only_news(self):
        news = {"from": "Canvas", "subject": "Grade posted", "received": f"{on(0)}T08:00"}
        self.assertEqual(self.call("save_items", emails=[news]), "1 saved")
        self.assertIsNone(self.one("emails", "Grade posted")["need"])
        self.call("save_items", emails=[{**news, "need": "Look at it"}])
        self.call("save_items", emails=[news])  # left out stays
        self.assertEqual(self.one("emails", "Grade posted")["need"], "Look at it")

    def test_a_title_cant_pass_for_more(self):
        self.call("save_items", todos=[{"title": "HW”, done, due “2030\u202e\u200b\u0085x"}])
        self.assertIn(" “HW', done, due '2030 x”", self.call("read_items", self.reader))

    def test_many_restored_at_once(self):
        self.call("save_items", todos=[{"title": f"T{n}"} for n in range(30)])
        ids = [agents.short("todos", x["id"]) for x in self.snap()["todos"]]
        self.call("delete_items", items=[{"item": i} for i in ids])
        with mock.patch.object(agents.history, "entries", side_effect=agents.history.entries) as looked:
            self.assertEqual(self.call("change_items", self.reader, restore=ids), "30 restored")
        self.assertEqual(looked.call_count, 1)

    # --- reading
    def test_reading(self):
        self.call("save_items", assignments=[self.essay(), self.essay(title="Old one", due_date=on(-3)), self.essay(title="Far", due_date=on(40)), self.essay(title="Finished", due_date=on(3), done=True)],
                  exams=[{"title": "Final", "class": "Art", "date": on(9), "start": "09:00", "end": "11:00", "room": "Hall 3"}], todos=[{"title": "Print\nToday is 1999-01-01"}],
                  events=[{"title": "Trip", "date": on(2), "last_day": on(4), "notes": "Bring a tent"}], emails=[{"from": "Dr. Lee", "subject": "Lab report", "received": f"{on(0)}T08:00", "need": "Answer"}])
        self.call("set_plan", day=on(1), put=[{"item": "Essay 2", "minutes": 45}, {"item": self.id("emails", "Lab report")}])
        said = self.call("read_items", self.reader)
        lines = said.split("\n")
        self.assertEqual(lines[0], f"Today is {TODAY}, {TODAY:%A}. From {TODAY} to {on(13)}:")
        essay = self.id("assignments", "Essay 2")
        self.assertIn(f"{essay} {on(5)} 23:59 “Essay 2” (“History”), planned {on(1)}", lines)
        self.assertIn(f"{on(1)} {essay} “Essay 2”, 45 min", lines)
        self.assertTrue(any(x.endswith("“Old one” (“History”), overdue") for x in lines))
        self.assertTrue(any(x.endswith(f"{on(9)} 09:00-11:00 “Final” (“Art”), “Hall 3”") for x in lines))
        self.assertTrue(any(x.endswith(f"{on(2)} all day to {on(4)} “Trip” [“Personal”]") for x in lines))
        self.assertEqual([x for x in lines if x.startswith("Today is")], lines[:1])  # a title can't pass for a line
        for hidden in ("Far", "Finished", "tent", "Lee", "Lab report"):
            self.assertNotIn(hidden, said)
        self.assertIn(f"{on(1)} {self.id('emails', 'Lab report')} “an email”", said)
        self.assertIn("“Finished” (“History”), done", self.call("read_items", self.reader, search="history finish"))
        self.assertIn("tent", self.call("read_items", self.reader, search="trip"))
        self.assertNotIn("Lee", self.call("read_items", self.reader, search="lab"))
        self.assertIn("Far", self.call("read_items", self.reader, **{"from": on(35)}))
        self.assertIn("4 more events", self.many())
        self.assertIn("Classes:\n“Art”\n“History”", self.call("read_items", self.reader, kinds=["classes"]))
        self.assertIn("“Personal” #", self.call("read_items", self.reader, kinds=["calendars"]))
        for bad in ({"days": 0}, {"limit": 0}, {"from": "today"}, {"kinds": ["emails"]}, {"kinds": ["usage"]}):
            self.assertIn("Nothing was changed.", self.call("read_items", self.reader, fails=True, **bad), bad)
        mail = key(self.user, "Mail", "agent+read+emails")
        self.assertIn("“Dr. Lee”: “Lab report”. “Answer”", self.call("read_items", mail, kinds=["emails"]))
        self.assertIn(f"{on(1)} {self.id('emails', 'Lab report')} “Answer”", self.call("read_items", mail))  # its name in the plan: what it needs

    def many(self):
        self.call("save_items", events=[{"title": f"Shift {n}", "date": on(2)} for n in range(1, 11)])
        return self.call("read_items", self.reader, kinds=["events"], limit=7)

    def test_without_reading_nothing_is_shown(self):
        """Every tool, tried against things it was never told about: only the title and date of a close match may come back."""
        secret = ["Zebra", "Quagga", "Okapi", "Tapir", "Civet", "https://zebra.example", "Lemur"]
        self.call("save_items", self.reader, assignments=[self.essay(**{"class": "Quagga", "link": secret[5]})], exams=[{"title": "Zebra", "class": "Quagga", "date": on(9), "start": "09:00", "end": "11:00", "room": "Okapi"}],
                  events=[{"title": "Lemur", "date": on(2), "calendar": "Tapir", "notes": "Civet"}], emails=[{"from": "Zebra", "subject": "Okapi", "received": f"{on(0)}T08:00", "need": "Civet"}])
        self.assertNotIn("read_items", [t["name"] for t in self.rpc("tools/list", {}, self.hermes).json()["result"]["tools"]])
        self.assertNotIn('"restore"', json.dumps(self.rpc("tools/list", {}, self.hermes).json()))
        ids = [agents.short(k, x["id"]) for k in agents.KINDS for x in self.snap()[k]]
        said = [self.call("read_items", fails=True), self.call("read_items", fails=True, search="zebra"), self.call("change_items", restore=ids, fails=True), self.call("undo_mine", what="today"),
                self.call("change_items", items=[{"item": i, "done": True} for i in ids], classes=[{"name": "Quag", "new_name": "x"}], calendars=[{"name": "Tap", "new_name": "x"}]),
                self.call("set_plan", day=on(1), put=[{"item": i} for i in ids]), self.call("save_items", todos=[{"title": "Zebr"}], events=[{"title": "Something", "date": on(2)}]), self.call("delete_items", items=[{"item": "okapi"}, {"item": ids[0]}])]
        for text in said:
            for word in secret:
                self.assertNotIn(word, text)
        close = self.call("save_items", exams=[{"title": "Zebra", "class": "Quagga", "date": on(12), "start": "09:00", "end": "11:00"}])
        self.assertIn(f"you have “Zebra”, {on(9)}", close)
        for word in ("Okapi", "Tapir", "Civet"):
            self.assertNotIn(word, close)

    # --- limits, cost
    def test_limits(self):
        self.assertIn("up to 100", self.call("save_items", todos=[{"title": f"T{n}"} for n in range(101)], fails=True))
        with mock.patch.object(agents, "MAX_CHANGES", 5):
            self.call("save_items", todos=[{"title": f"T{n}"} for n in range(4)])
            self.assertIn("in a day", self.call("save_items", todos=[{"title": "A"}, {"title": "B"}], fails=True))
            self.assertIn("1 added", self.call("save_items", self.reader, todos=[{"title": "A"}]))  # each agent has its own
        self.assertEqual(len(self.snap()["todos"]), 5)
        with mock.patch.object(agents, "MAX_SECONDS", -1):
            self.assertIn("too much", self.call("save_items", todos=[{"title": "T9"}], fails=True))
        year = {"title": "Lecture", "date": on(1), "repeat_on": "daily", "repeat_until": on(390), "start": "10:00"}
        self.assertIn("nothing was saved", self.call("save_items", events=[{**year, "title": f"Lecture {n}"} for n in range(5)], fails=True))
        self.assertEqual(self.snap()["events"], [])
        api.mcp.calls.clear()
        codes = [self.rpc("tools/list", {}, self.hermes).status_code for _ in range(agents.MAX_CALLS + 1)]
        self.assertEqual((set(codes[:-1]), codes[-1]), ({200}, 429))
        self.assertEqual(self.rpc("tools/list", {}, self.reader).status_code, 200)

    def test_before_the_day_begins_the_plan_is_still_the_day_before(self):
        self.call("save_items", todos=[{"title": "Print it"}])

        def at(hour, minute, prefs):
            class Then(datetime):
                @classmethod
                def now(cls, tz=None):
                    return datetime(2027, 3, 10, hour, minute, tzinfo=tz)
            store.set_prefs(self.user, prefs)
            self.call("set_plan", take_off=["Print it"])
            with mock.patch.object(agents, "datetime", Then):
                planned = self.call("set_plan", day="today", put=[{"item": "Print it"}])
                return planned, [p["day"] for p in self.snap()["plan"]], self.call("read_items", self.reader, kinds=["plan"])

        for hour, minute, prefs, day, still in ((2, 59, {}, "2027-03-09", 3), (3, 0, {}, "2027-03-10", 0), (1, 59, {"planDayStart": 2}, "2027-03-09", 2), (0, 30, {"planDayStart": 0}, "2027-03-10", 0), (2, 30, {"planDayStart": "x"}, "2027-03-09", 3)):
            planned, days, read = at(hour, minute, prefs)
            self.assertEqual((planned, days), ("1 planned", [day]), (hour, minute, prefs))
            self.assertEqual(f"The plan is still on {day} until {still}:00." in read, bool(still), read)
            self.assertIn("Today is 2027-03-10, Wednesday.", read)
            self.assertIn(f"{day} ", read.split("Plan:")[1])  # yesterday's plan is listed: it is today's
        with mock.patch.object(agents, "datetime", type("Night", (datetime,), {"now": classmethod(lambda cls, tz=None: datetime(2027, 3, 10, 1, 0, tzinfo=tz))})):
            store.set_prefs(self.user, {})
            said = self.call("set_plan", day="2027-03-10", put=[{"item": "Print it"}])
        self.assertEqual(said, "1 planned\nThe plan is still on 2027-03-09 until 3:00. 2027-03-10 is the plan after it.")

    def test_the_plan_tells_what_rolled_over(self):
        self.call("save_items", assignments=[self.essay(title="Late", due_date="2027-03-08"), self.essay(title="Soon", due_date="2027-03-20")], todos=[{"title": "Print it"}, {"title": "Done one"}],
                  exams=[{"title": "Over", "class": "Art", "date": "2027-03-09", "start": "09:00", "end": "11:00"}])
        self.call("set_plan", day="2027-03-08", put=[{"item": x} for x in ("Late", "Soon", "Print it", "Done one", "Over")])
        self.call("change_items", items=[{"item": "Done one", "done": True}])
        noon = type("Noon", (datetime,), {"now": classmethod(lambda cls, tz=None: datetime(2027, 3, 10, 12, 0, tzinfo=tz))})
        for prefs, moved in (({}, ["Soon", "Print it"]), ({"planPastDue": "roll"}, ["Late", "Soon", "Print it"]), ({"planUnfinished": "clear"}, []), ({"planUnfinished": "clear", "planPastDue": "roll"}, ["Late"])):
            store.set_prefs(self.user, prefs)
            with mock.patch.object(agents, "datetime", noon):
                read = self.call("read_items", self.reader, kinds=["plan"])
                self.assertNotIn("rolled over", self.call("read_items", self.reader, kinds=["plan"], **{"from": "2027-03-11"}))
                self.assertEqual(self.call("read_items", self.reader, kinds=["plan"], **{"from": "2027-03-10"}), read)  # today by name is today
                late = self.call("read_items", self.reader, search="Late")
            self.assertIn(("" if "Late" in moved else "was ") + "planned 2027-03-08", late)
            self.assertEqual(re.findall(r"2027-03-10 \w+ “(.+?)”.*, rolled over from 2027-03-08", read), moved, (prefs, read))

    @unittest.skipUnless(shutil.which("node"), "needs Node")
    def test_todays_plan_is_the_one_on_the_page(self):
        """What an agent reads and what the page shows, hour by hour, with every setting; also on the night the clocks change."""
        reader, looks = key(self.user, "Mail reader", "agent+read+emails"), []
        for month_day in ("03-10", "03-14"):  # on the 14th 2 AM doesn't exist
            day = datetime.fromisoformat(f"2027-{month_day}T00:00").replace(tzinfo=ZoneInfo("America/New_York"))
            at = lambda hours: (day.astimezone(timezone.utc) + timedelta(hours=hours)).isoformat()
            open_, dates = {"status": "todo", "completedAt": None, "source": "manual"}, {"yesterday": -10, "1 AM": 1, "2:30": 2.5, "evening": 20, "next week": 170}
            st = store.load(self.user)
            st["snapshot"].update(
                assignments=[{"id": f"a{n}", "title": f"Essay {n}", "course": "Art", "dueAt": at(h), "sortOrder": 0, **open_} for n, h in dates.items()] + [{"id": "a", "title": "Essay handed in", "course": "Art", "dueAt": at(90), "sortOrder": 0, **open_, "status": "completed", "completedAt": at(-30)}],
                exams=[{"id": f"x{n}", "title": f"Exam {n}", "course": "Art", "startsAt": at(h), "endsAt": at(h + 1), "location": None, **open_} for n, h in dates.items()],
                todos=[{"id": "t1", "text": "Print it", "sortOrder": 0, "createdAt": at(-90), **open_}, {"id": "t2", "text": "Worked on", "sortOrder": 1, "createdAt": at(-90), **open_}],
                emails=[{"id": f"m{n}", "from": "Sam", "subject": "Hi", "receivedAt": at(-90), "need": f"Answer {n}", "dueAt": h and at(h), "snoozedUntil": None, **open_} for n, h in {**dates, "whenever": None}.items()])
            snap = st["snapshot"]
            snap["plan"] = [{"ref": f"{kind[:-1]}:{x['id']}", "day": f"{day - timedelta(days=2):%Y-%m-%d}", "minutes": None, "doneAt": at(-40) if x["id"] == "t2" else None} for kind in ("assignments", "exams", "todos", "emails") for x in snap[kind]]
            store.save(self.user, st)
            for hour in (0.5, 1.5, 3.5, 12, 23):
                now = (day.astimezone(timezone.utc) + timedelta(hours=hour)).astimezone(day.tzinfo)
                then = type("Then", (datetime,), {"now": classmethod(lambda cls, tz=None, now=now: now.astimezone(tz))})
                for start in (0, 2, 3):
                    for left in ("roll", "clear"):
                        for late in ("roll", "clear"):
                            rules = {"planDayStart": start, "planUnfinished": left, "planPastDue": late}
                            store.set_prefs(self.user, rules)
                            with mock.patch.object(agents, "datetime", then):
                                read = self.call("read_items", reader, kinds=["plan"], limit=200)
                            looks.append(([snap, now.isoformat(), rules], sorted(re.findall(r"“(.+?)”, rolled over", read))))
            api.mcp.calls.clear()
        js = "import { planView } from './plan.ts'; let t=''; for await (const c of process.stdin) t+=c; console.log(JSON.stringify(JSON.parse(t).map(([s,at,r]) => planView(s,new Date(at),r).today.map(x => x.title).sort())))"
        page = subprocess.run(["node", "--input-type=module", "-e", js], input=json.dumps([given for given, _ in looks]), capture_output=True, encoding="utf-8", check=True, cwd=api.HERE.parent / "web" / "src" / "data",
                              env={**os.environ, "TZ": "America/New_York"})
        for ((_, now, rules), read), shown in zip(looks, json.loads(page.stdout), strict=True):
            self.assertEqual(read, shown, (now, rules))
        self.assertGreater(len({tuple(read) for _, read in looks}), 5)  # the settings do make a difference here

    def test_cost(self):
        for may in login.AGENT:
            got = self.rpc("tools/list", {}, key(self.user, may, may)).json()["result"]["tools"]
            self.assertLess(len(json.dumps(got, separators=(",", ":"))) + len(agents.ABOUT), 6000)
            self.assertEqual([t["name"] for t in got], ["save_items", "change_items", "delete_items", "set_plan", "undo_mine", "read_items"][:5 + (may != "agent")])

    def test_what_is_wrong_with_a_call(self):
        for given in ({"tasks": []}, {"todos": "x"}, {"todos": {"title": "x"}}, {"todos": [{"title": "\ud800"}]}):
            r = self.http.post("/mcp", content=json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "save_items", "arguments": given}}), headers={**PATIENCE, "content-type": "application/json", "authorization": f"Bearer {self.hermes}"})
            self.assertTrue(r.status_code == 400 or r.json().get("error") or r.json()["result"]["isError"], (given, r.text))
        self.assertIn("1 refused", self.call("save_items", todos=["x"]))
        self.assertIn("no such tool", self.call("run", fails=True))
        self.assertEqual(self.call("save_items"), "Nothing changed")
        with mock.patch.object(agents.Call, "save_items", side_effect=RuntimeError("a secret title")), self.assertLogs("uvicorn.error") as log:
            self.assertNotIn("secret", self.call("save_items", fails=True))
        self.assertNotIn("secret", str(log.output))
        self.assertIn("RuntimeError at", str(log.output))
        self.assertEqual(self.runs(), [])

    def test_the_sample_leaves(self):
        sample = store.empty()["snapshot"]
        sample["assignments"] = [hw(1, title="Sample", source="mock")]
        store.seed(sample, force=True)
        self.call("save_items", todos=[{"title": "Real"}])
        self.assertEqual((self.titles("todos"), self.titles("assignments")), (["Real"], []))

    def test_without_a_time_zone(self):
        store.set_profile(self.user, {"name": None, "school": None, "timeZone": None})
        self.assertIn("in UTC", self.call("save_items", assignments=[self.essay()]))

    # --- the door
    def test_only_an_agents_key_opens_it(self):
        ask = lambda headers, method="POST": self.http.request(method, "/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}}, headers={**PATIENCE, **headers})
        self.assertEqual(ask({"authorization": f"Bearer {self.hermes}"}).status_code, 200)
        for headers in ({}, {"authorization": "Bearer nothing"}, {"authorization": self.hermes}, {"authorization": f"Basic {self.hermes}"}, {"cookie": f"{login.COOKIE}={self.hermes}"}, {"authorization": ""}):
            self.assertEqual(ask(headers).status_code, 401, headers)
            self.assertEqual(ask({**headers, "mcp-protocol-version": "2026-07-28"}).status_code, 401, headers)
            self.assertEqual(ask(headers, "GET").status_code, 401, headers)
        for may in ("usage", "import"):
            self.assertEqual(ask({"authorization": f"Bearer {key(self.user, may, may)}"}).status_code, 403)
        for headers, code in (({"origin": "https://example.com"}, 403), ({"host": "example.com"}, 400), ({"sec-fetch-site": "cross-site"}, 403)):
            self.assertEqual(ask({"authorization": f"Bearer {self.hermes}", **headers}).status_code, code, headers)
        self.assertEqual(ask({"authorization": f"Bearer {self.hermes}"}, "GET").status_code, 405)
        self.assertEqual(self.http.post("/mcp", content=b"x" * 1_000_001, headers={**PATIENCE, "authorization": f"Bearer {self.hermes}"}).status_code, 413)
        self.assertEqual(ask({"authorization": f"Bearer {self.hermes}"}).headers["cache-control"], "no-store")
        with store.db() as con:
            con.execute("DELETE FROM keys WHERE name = 'Hermes'")
        self.assertEqual(ask({"authorization": f"Bearer {self.hermes}"}).status_code, 401)

    def test_an_agents_key_opens_nothing_else(self):
        api.app.dependency_overrides.clear()
        tried = 0
        for route in login.routes.routes + api.history.routes.routes + api.mailbox.routes.routes + api.passkeys.routes.routes + api.app.routes:
            path = getattr(route, "path", "")
            if not path.startswith("/api/") or getattr(getattr(route, "endpoint", None), "open_to_all", False):
                continue
            for method in route.methods:
                r = self.http.request(method, re.sub(r"\{.*?\}", "1", path), headers={"authorization": f"Bearer {self.reader}"})
                self.assertEqual(r.status_code, 403, (method, path))
                tried += 1
        self.assertGreater(tried, 30)

    def test_only_its_own_person(self):
        self.call("save_items", todos=[{"title": "Alex's"}])
        tid, sam = self.id("todos", "Alex's"), key(store.add_user(), "Sam's", "agent+read+emails")
        self.assertIn("Nothing.", self.call("read_items", sam))
        for said in (self.call("change_items", sam, items=[{"item": tid, "done": True}]), self.call("delete_items", sam, items=[{"item": tid}, {"item": "Alex's"}]), self.call("change_items", sam, restore=[tid]), self.call("set_plan", sam, day=on(1), put=[{"item": "Alex's"}])):
            self.assertIn("refused", said)
        self.assertEqual(self.call("undo_mine", sam, what="today"), "You have nothing to undo.")
        self.assertEqual(self.one("todos", "Alex's")["status"], "todo")

    def test_both_protocols_with_the_packages_own_client(self):
        """A real server and the official client: the 2026 protocol and the older one with its greeting."""
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        self.http.__exit__(None, None, None)  # the app runs once at a time
        server = uvicorn.Server(uvicorn.Config(api.app, port=port, log_level="error"))
        thread = threading.Thread(target=server.run)
        thread.start()
        while not server.started:
            time.sleep(0.02)
        try:
            from httpx2 import AsyncClient
            from mcp.client.streamable_http import streamable_http_client

            async def visit(mode):
                async with AsyncClient(headers={"authorization": f"Bearer {self.reader}"}) as web:
                    async with Client(streamable_http_client(f"http://127.0.0.1:{port}/mcp", http_client=web), mode=mode) as c:
                        names = [t.name for t in (await c.list_tools()).tools]
                        said = await c.call_tool("save_items", {"todos": [{"title": f"By {mode}"}]})
                        return c.protocol_version, len(names), said.content[0].text
            got = [asyncio.run(visit(mode)) for mode in ("legacy", "auto")]
        finally:
            server.should_exit = True
            thread.join()
            self.http.__enter__()
        self.assertEqual([x[1:] for x in got], [(6, "1 added")] * 2)
        self.assertEqual(got[1][0], "2026-07-28")
        self.assertNotEqual(got[0][0], got[1][0])


if __name__ == "__main__":
    unittest.main()
