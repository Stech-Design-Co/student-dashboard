"""History and undo, from outside over HTTP where it can be. python -m unittest test_history"""
import copy
import json
import os
import random
import sqlite3
import tempfile
import time
import unittest
from contextlib import closing, contextmanager
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import app as api
import history
import store
from test_app import AT, CAL, ev, ex, hw, no_login, todo

DAY = 86400


def bare(snap):
    """What undo promises to bring back: everything but the order, which it doesn't keep."""
    rows = {(k, x["id"]): {f: v for f, v in x.items() if f != "sortOrder"} for k in store.LISTS for x in snap[k]}
    return {**rows, "plan": sorted(json.dumps(x, sort_keys=True) for x in snap["plan"]), "classes": sorted(snap["classes"])}


class HistoryTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        store.DATA_DIR = Path(self.dir.name) / "data"
        store.worked.clear()
        self.http = TestClient(api.app, base_url="http://localhost")
        no_login(self)
        self.n = 0

    def act_as(self, user):
        api.app.dependency_overrides[api.current_user] = lambda: user

    def do(self, *muts, at="2020-01-01T00:00:00Z"):
        """Each a mutation without its mid, sent together. Such an old time isn't believed, so the server's own clock counts."""
        out = []
        for m in muts:
            self.n += 1
            out.append({"at": at, **m, "mid": f"m{self.n}"})
        r = self.http.post("/api/mutations", json=out)
        self.assertEqual(r.status_code, 200, r.text)

    def send(self, kind, items, source="import"):
        r = self.http.post(f"/api/ingest/{kind}?source={source}&force=true", json=items)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def snap(self):
        return self.http.get("/api/snapshot").json()

    def item(self, kind, tid):
        return next((x for x in self.snap()[kind] if x["id"] == tid), None)

    def runs(self):
        return self.http.get("/api/history").json()["runs"]

    def all(self):
        """Every entry, newest first."""
        return sorted((e for r in self.runs() for e in self.http.get(f"/api/history/{r['run']}").json()["entries"]), key=lambda e: -e["id"])

    def undo(self, **what):
        r = self.http.post("/api/history/undo", json=what)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    # --- Keeping ---

    def test_a_run_of_nothing_but_a_new_color(self):
        self.do({"type": "calendar.add", "calendar": CAL})
        with store.db() as con:
            con.execute("UPDATE history SET at = at - 3600")  # long enough ago to be a run of its own
        self.do({"type": "calendar.update", "targetId": CAL["id"], "patch": {"color": "#00ff00"}})
        got = self.http.get("/api/history").json()["runs"][0]
        self.assertEqual((got["changed"], got["done"]), (1, 0))

    def test_a_change_keeps_old_and_new_who_and_when(self):
        self.do({"type": "assignment.add", "assignment": hw(1)}, {"type": "assignment.update", "targetId": "a1", "patch": {"title": "New"}})
        new, old = self.all()
        self.assertEqual((old["before"], old["after"]["title"], new["before"]["title"], new["after"]["title"]), (None, hw(1)["title"], hw(1)["title"], "New"))
        (run,) = self.runs()
        self.assertEqual([run[k] for k in ("via", "name", "count", "added", "changed", "deleted", "done")], ["device", "Edge on Windows", 2, 1, 1, 0, 0])
        self.assertLess(abs(time.time() - history.datetime.fromisoformat(run["to"]).timestamp()), 60)

    def test_every_kind_of_change_leaves_its_mark(self):
        """All the types in the contract, so a new one can't be forgotten. Order alone leaves none."""
        a, e, x, t, m = hw(1), ev(1, calendarId="cal-personal"), ex(1), todo(1)["todo"], {"id": "m1", "sender": "Sam", "subject": "Hi", "summary": "", "receivedAt": AT, "source": "hermes", "status": "todo", "completedAt": None, "snoozedUntil": None}
        user = store.first_user() or store.add_user()
        st = store.load(user)
        st["snapshot"]["emails"] = [m]
        store.save(user, st)
        steps = [
            ({"type": "assignment.add", "assignment": a}, "assignments"), ({"type": "assignment.update", "targetId": "a1", "patch": {"title": "N"}}, "assignments"), ({"type": "assignment.setStatus", "targetId": "a1", "status": "completed"}, "assignments"),
            ({"type": "exam.add", "exam": x}, "exams"), ({"type": "exam.update", "targetId": "e1", "patch": {"title": "N"}}, "exams"), ({"type": "exam.setStatus", "targetId": "e1", "status": "completed"}, "exams"),
            ({"type": "event.add", "event": e}, "events"), ({"type": "event.update", "targetId": e["id"], "patch": {"title": "N"}}, "events"),
            ({"type": "event.addMany", "events": [ev(8, calendarId="cal-personal"), ev(9, calendarId="cal-personal")]}, "events"), ({"type": "event.updateMany", "changes": [{"targetId": "e8", "patch": {"title": "N"}}]}, "events"), ({"type": "event.deleteMany", "ids": ["e8", "e9"]}, "events"),
            ({"type": "calendar.add", "calendar": CAL}, "calendars"), ({"type": "calendar.update", "targetId": "c-own", "patch": {"name": "N"}}, "calendars"), ({"type": "calendar.delete", "targetId": "c-own", "events": "move"}, "calendars"),
            ({"type": "todo.add", "todo": t}, "todos"), ({"type": "todo.rename", "targetId": "t1", "text": "N"}, "todos"), ({"type": "todo.setStatus", "targetId": "t1", "status": "completed"}, "todos"),
            ({"type": "email.setStatus", "targetId": "m1", "status": "completed"}, "emails"), ({"type": "email.snooze", "targetId": "m1", "until": AT}, "emails"),
            ({"type": "class.add", "name": "Art"}, "classes"), ({"type": "class.rename", "from": "Art", "to": "Music"}, "classes"), ({"type": "class.remove", "name": "Music"}, "classes"),
            ({"type": "plan.put", "ref": "todo:t1", "day": "2026-11-01", "before": None}, "plan"), ({"type": "plan.length", "ref": "todo:t1", "minutes": 30}, "plan"), ({"type": "plan.rename", "ref": "todo:t1", "title": "N"}, "plan"),
            ({"type": "plan.setDone", "ref": "todo:t1", "done": True}, "plan"), ({"type": "plan.remove", "ref": "todo:t1"}, "plan"),
            ({"type": "assignment.reorder", "ids": ["a1"]}, None), ({"type": "todo.reorder", "ids": ["t1"]}, None),
            ({"type": "assignment.delete", "targetId": "a1"}, "assignments"), ({"type": "exam.delete", "targetId": "e1"}, "exams"), ({"type": "event.delete", "targetId": e["id"]}, "events"), ({"type": "todo.delete", "targetId": "t1"}, "todos"),
        ]
        known = {b["properties"]["type"].get("const") or tuple(b["properties"]["type"]["enum"]) for b in json.loads((api.CONTRACTS / "mutation.schema.json").read_text("utf-8"))["oneOf"]}
        known = {t for k in known for t in ([k] if isinstance(k, str) else k)}
        self.assertEqual({m["type"] for m, _ in steps}, known)
        for m, kind in steps:
            before = {e["id"] for e in self.all()}
            self.do(m)
            new = [e["kind"] for e in self.all() if e["id"] not in before]
            self.assertEqual(set(new), {kind} if kind else set(), m)

    def test_changes_made_offline_are_entries_of_their_own_at_their_own_time(self):
        then = history.when(int(time.time()) - 3 * DAY)
        self.do({"type": "assignment.add", "assignment": hw(1)}, *({"type": "assignment.update", "targetId": "a1", "patch": {"title": f"T{n}"}} for n in range(3)), at=then)
        self.assertEqual([e["after"]["title"] for e in self.all()], ["T2", "T1", "T0", hw(1)["title"]])
        self.assertEqual({e["at"] for e in self.all()}, {then})

    def test_runs(self):
        self.do({"type": "assignment.add", "assignment": hw(1)})
        self.do({"type": "assignment.add", "assignment": hw(2)})
        self.send("assignments", [hw(7), hw(8)], "canvas")
        self.do({"type": "assignment.add", "assignment": hw(3)})  # still the same sitting, whatever came in between
        with mock.patch.object(store.time, "time", return_value=time.time() + store.RUN + 5):
            self.do({"type": "assignment.add", "assignment": hw(4)})
        self.assertEqual([(r["name"], r["added"]) for r in self.runs()], [("Edge on Windows", 1), ("Edge on Windows", 3), ("Edge on Windows, canvas", 2)])
        self.assertEqual(self.runs()[0]["entry"]["item"], "a4")

    def test_pages(self):
        for n in range(history.PAGE + 5):
            with mock.patch.object(store.time, "time", return_value=time.time() + n * 2 * store.RUN):
                self.do({"type": "todo.add", "todo": {**todo(1)["todo"], "id": f"x{n}"}})
        first = self.http.get("/api/history").json()
        rest = self.http.get(f"/api/history?before={first['next']}").json()
        self.assertEqual((len(first["runs"]), len(rest["runs"]), rest["next"]), (history.PAGE, 5, None))
        self.assertEqual(len({r["run"] for r in first["runs"] + rest["runs"]}), history.PAGE + 5)

    def test_neither_usage_nor_sample_data_nor_a_repeat(self):
        snap = json.loads((api.CONTRACTS / "examples" / "snapshot.json").read_text("utf-8"))
        store.seed(copy.deepcopy(snap))
        self.http.post("/api/ingest/usage", json=snap["usage"])
        self.assertEqual([e for e in self.all() if (e["before"] or e["after"]).get("source") == "mock"], [])
        self.send("assignments", [hw(1)])
        n = len(self.all())
        self.send("assignments", [hw(1)])
        self.assertEqual(len(self.all()), n)

    def test_a_tick_in_the_plan_is_done_and_a_planned_thing_keeps_its_name(self):
        self.do({"type": "todo.add", "todo": todo(1)["todo"]}, {"type": "plan.put", "ref": "todo:t1", "day": "2026-11-01", "before": None})
        with mock.patch.object(store.time, "time", return_value=time.time() + store.RUN + 5):
            self.do({"type": "plan.setDone", "ref": "todo:t1", "done": True})
        ticked = self.runs()[0]
        self.assertEqual((ticked["done"], ticked["changed"], ticked["entry"]["title"]), (1, 0, todo(1)["todo"]["text"]))
        with mock.patch.object(store.time, "time", return_value=time.time() + 3 * store.RUN):
            self.do({"type": "todo.rename", "targetId": "t1", "text": "Its last name"}, {"type": "todo.delete", "targetId": "t1"})
        self.assertEqual([r["entry"]["title"] for r in self.runs() if r["run"] == ticked["run"]], ["Its last name"])
        self.assertEqual({e["title"] for e in self.all() if e["kind"] == "plan"}, {"Its last name"})
        self.assertTrue(all("title" not in e for e in self.all() if e["kind"] != "plan"))

    # --- Undoing ---

    def test_undoing_someones_change_leaves_mine(self):
        """The due date goes back, my tick stays."""
        self.send("assignments", [hw(1)])
        self.send("assignments", [hw(1, dueAt="2026-12-08T23:59:00Z")])
        moved = self.runs()[0]["run"]
        self.do({"type": "assignment.setStatus", "targetId": "a1", "status": "completed"})
        self.assertEqual(self.undo(run=moved), {"undone": 1, "left": []})
        self.assertEqual((self.item("assignments", "a1")["dueAt"], self.item("assignments", "a1")["status"]), (hw(1)["dueAt"], "completed"))

    def test_what_i_changed_since_is_left_alone_and_named(self):
        self.send("assignments", [hw(1), hw(2), hw(3), hw(4)])
        added = self.runs()[0]["run"]
        self.do({"type": "assignment.update", "targetId": "a1", "patch": {"title": "Mine"}}, {"type": "plan.put", "ref": "assignment:a2", "day": "2026-11-01", "before": None}, {"type": "assignment.delete", "targetId": "a3"})
        got = self.undo(run=added)
        self.assertEqual(got["undone"], 1)
        self.assertEqual(sorted(x["why"] for x in got["left"]), ["it is gone already", "it is in your plan", "it was changed since"])
        self.assertEqual({a["id"] for a in self.snap()["assignments"]}, {"a1", "a2"})

    def test_looking_at_less_notes_the_same(self):
        """Every step of a random life, also as it would be noted by looking at everything."""
        narrow, r, compared = store.noting, random.Random(7), []

        @contextmanager
        def both(st, only, at=None):
            was, n = store._view(st["snapshot"], st["feed"]), len(st["steps"])
            with narrow(st, only, at):
                yield
            full = {"steps": []}
            store._note(full, was, store._view(st["snapshot"], st["feed"]), at)
            self.assertEqual([s[1:] for s in st["steps"][n:]], [s[1:] for s in full["steps"]], only)
            compared.append(len(full["steps"]))

        some = lambda k: f"{k[0]}{r.randrange(6)}"
        course = lambda: r.choice(["ME 200", "Art", "Physics"])
        ref = lambda: (lambda k: f"{k}:{some(k)}")(r.choice(["assignment", "exam", "todo"]))
        kinds = [lambda: {"type": "assignment.add", "assignment": hw(r.randrange(6), course=course())}, lambda: {"type": "assignment.update", "targetId": some("assignment"), "patch": {"title": f"T{r.random()}", "course": course()}},
                 lambda: {"type": "event.add", "event": ev(r.randrange(6), calendarId=r.choice(["c1", "cal-personal"]))}, lambda: {"type": "event.deleteMany", "ids": [some("event"), some("event")]}, lambda: {"type": "event.updateMany", "changes": [{"targetId": some("event"), "patch": {"title": f"T{r.random()}"}} for _ in range(3)]},
                 lambda: {"type": "event.addMany", "events": [ev(n, calendarId="c1") for n in r.sample(range(6), 3)]}, lambda: {"type": "calendar.add", "calendar": CAL | {"id": "c1"}}, lambda: {"type": "calendar.delete", "targetId": "c1", "events": r.choice(["delete", "move"])},
                 lambda: {"type": "todo.add", "todo": todo(r.randrange(6))["todo"]}, lambda: {"type": "todo.setStatus", "targetId": some("todo"), "status": "completed"}, lambda: {"type": f"{(k := r.choice(['assignment', 'todo', 'event', 'exam']))}.delete", "targetId": some(k)},
                 lambda: {"type": "assignment.reorder", "ids": r.sample([f"a{n}" for n in range(6)], 6)}, lambda: {"type": "class.rename", "from": course(), "to": course()}, lambda: {"type": "class.add", "name": course()}, lambda: {"type": "class.remove", "name": course()},
                 *[lambda: {"type": "plan.put", "ref": ref(), "day": "2026-11-01", "before": r.choice([None, ref()])}] * 3, lambda: {"type": "plan.remove", "ref": ref()}, lambda: {"type": "plan.setDone", "ref": ref(), "done": True}]
        with mock.patch.object(store, "noting", both):
            for _ in range(25):
                self.do(*(r.choice(kinds)() for _ in range(12)))
                self.http.post("/api/ingest/assignments?force=true", json=[hw(n, course="Art") for n in r.sample(range(6), 3)])  # what it drops and brings back
        self.assertGreater(sum(map(bool, compared)), 100)

    def test_any_number_gets_an_answer(self):
        self.do({"type": "todo.add", "todo": todo(1)["todo"]})
        for n in (0, -1, 2**63, -2**63 - 1, 10**30, -10**30):
            self.assertEqual(len(self.http.get("/api/history", params={"before": n}).json()["runs"]), n > 0, n)
            for method, path, body in (("GET", f"/api/history/{n}", None), ("DELETE", f"/api/deleted/{n}", None), ("POST", "/api/history/undo", {"ids": [n]}), ("POST", "/api/history/undo", {"run": n, "last": n})):
                self.assertEqual(self.http.request(method, path, json=body).status_code, 404, (n, path))
        self.assertEqual(len(self.snap()["todos"]), 1)

    def test_the_same_detail_changed_again_stays(self):
        self.do({"type": "assignment.add", "assignment": hw(1)}, {"type": "assignment.update", "targetId": "a1", "patch": {"title": "Theirs", "course": "Art"}}, {"type": "assignment.update", "targetId": "a1", "patch": {"title": "Mine"}})
        got = self.undo(ids=[self.all()[1]["id"]])
        self.assertEqual(got, {"undone": 1, "left": [{"title": "Mine", "why": "changed since: title"}]})
        self.assertEqual((self.item("assignments", "a1")["title"], self.item("assignments", "a1")["course"]), ("Mine", hw(1)["course"]))

    def test_a_deleted_item_comes_back_with_its_place_in_the_plan(self):
        self.do({"type": "todo.add", "todo": todo(1)["todo"]}, {"type": "todo.add", "todo": todo(2)["todo"]}, *({"type": "plan.put", "ref": f"todo:t{n}", "day": "2026-11-01", "before": None} for n in (1, 2)))
        before = self.snap()
        self.do({"type": "plan.remove", "ref": "todo:t1"}, {"type": "todo.delete", "targetId": "t1"})
        self.assertEqual([x["item"] for x in self.http.get("/api/deleted").json()["items"]], ["t1"])
        self.undo(ids=[e["id"] for e in self.all()[:2]])
        after = self.snap()
        self.assertEqual((bare(after), after["plan"]), (bare(before), before["plan"]))
        self.assertEqual(self.http.get("/api/deleted").json()["items"], [])

    def test_an_undo_can_be_undone(self):
        self.do({"type": "assignment.add", "assignment": hw(1)}, {"type": "assignment.update", "targetId": "a1", "patch": {"title": "New"}})
        last = self.all()[0]["id"]
        self.undo(ids=[last])
        undone = self.runs()[0]
        self.assertEqual((undone["via"], undone["name"], self.item("assignments", "a1")["title"]), ("undo", "Edge on Windows", hw(1)["title"]))
        self.undo(run=undone["run"])
        self.assertEqual(self.item("assignments", "a1")["title"], "New")
        self.assertIn(last, [e["id"] for e in self.all()])  # nothing is rewritten

    def test_imports_respect_an_undo(self):
        self.send("assignments", [hw(1), hw(2)])
        self.undo(run=self.runs()[0]["run"])
        self.send("assignments", [hw(1), hw(2), hw(3)])  # still in the feed: what I undid stays away
        self.assertEqual([a["id"] for a in self.snap()["assignments"]], ["a3"])

    def test_something_its_feed_dropped_stays_once_restored(self):
        self.send("assignments", [hw(1), hw(2)])
        self.send("assignments", [hw(2)])
        self.assertIsNone(self.item("assignments", "a1"))
        self.undo(run=self.runs()[0]["run"])
        self.send("assignments", [hw(2)])
        self.assertEqual(self.item("assignments", "a1")["title"], hw(1)["title"])
        self.send("assignments", [hw(1, title="Back in the feed"), hw(2)])  # and it follows the feed again when that has it
        self.assertEqual(self.item("assignments", "a1")["title"], "Back in the feed")
        self.send("assignments", [hw(2)])
        self.assertIsNone(self.item("assignments", "a1"))

    def test_a_calendar_with_events_stays_and_an_event_brings_its_calendar(self):
        work = {"id": "c9", "name": "Work", "color": "#445566", "source": "icloud"}
        self.send("calendars", [work])
        added = self.runs()[0]["run"]
        self.send("events", [ev(1, calendarId="c9")])
        events = self.runs()[0]["run"]
        self.assertEqual(self.undo(run=added)["left"], [{"title": "Work", "why": "it still has events"}])
        self.undo(run=events)
        gone = self.runs()[0]["run"]
        self.undo(run=added)
        self.assertIsNone(self.item("calendars", "c9"))
        self.undo(run=gone)
        self.assertTrue(self.item("events", ev(1)["id"]))

    def test_a_calendar_of_your_own_deleted_and_back(self):
        self.do({"type": "calendar.add", "calendar": CAL}, {"type": "event.addMany", "events": [ev(n, calendarId="c-own", series="s1") for n in (1, 2)]})
        start = bare(self.snap())
        for events in ("delete", "move"):
            had = {e["id"] for e in self.all()}
            self.do({"type": "calendar.delete", "targetId": "c-own", "events": events})
            self.assertEqual([e["calendarId"] for e in self.snap()["events"]], [] if events == "delete" else ["cal-personal"] * 2)
            self.assertEqual(self.undo(ids=[e["id"] for e in self.all() if e["id"] not in had])["left"], [])
            self.assertEqual(bare(self.snap()), start)

    def test_an_event_of_mine_on_a_calendar_i_deleted_goes_to_personal(self):
        self.do({"type": "calendar.add", "calendar": CAL}, {"type": "event.add", "event": ev(1, calendarId="c-own")}, {"type": "event.delete", "targetId": "e1"})
        gone = self.all()[0]["id"]
        self.do({"type": "calendar.delete", "targetId": "c-own", "events": "delete"})
        self.undo(ids=[gone])
        self.assertEqual(self.item("events", "e1")["calendarId"], "cal-personal")

    def test_undoing_everything_gives_back_the_start(self):
        """Made-up weeks: changes and imports in any order, then all of it taken back."""
        for seed in range(int(os.environ.get("WEEKS", 8))):
            with self.subTest(seed=seed):
                r = random.Random(seed)
                store.DATA_DIR = Path(tempfile.mkdtemp(dir=self.dir.name))
                self.send("calendars", [{"id": "c1", "name": "School", "color": "#112233", "source": "icloud"}])
                self.send("assignments", [hw(n) for n in range(4)])
                self.do({"type": "todo.add", "todo": todo(1)["todo"]}, {"type": "class.add", "name": "Art"}, {"type": "plan.put", "ref": "assignment:a1", "day": "2026-11-01", "before": None})
                start, had = self.snap(), {e["id"] for e in self.all()}
                for _ in range(25):
                    n, d = r.randrange(8), f"2026-11-{r.randrange(1, 28):02}"
                    r.choice([
                        lambda: self.do({"type": "assignment.add", "assignment": hw(n)}), lambda: self.do({"type": "assignment.delete", "targetId": f"a{n}"}),
                        lambda: self.do({"type": "assignment.update", "targetId": f"a{n}", "patch": {"title": f"T{r.random()}", "dueAt": f"{d}T23:59:00Z"}}),
                        lambda: self.do({"type": "assignment.setStatus", "targetId": f"a{n}", "status": r.choice(["todo", "completed"])}),
                        lambda: self.do({"type": "class.rename", "from": r.choice(["Art", "Music", hw(1)["course"]]), "to": r.choice(["Art", "Music"])}), lambda: self.do({"type": "class.remove", "name": "Art"}),
                        lambda: self.do({"type": "todo.add", "todo": todo(n)["todo"]}), lambda: self.do({"type": "todo.delete", "targetId": f"t{n}"}),
                        lambda: self.do({"type": "plan.put", "ref": r.choice(["assignment:a", "todo:t"]) + str(n), "day": d, "before": None}), lambda: self.do({"type": "plan.remove", "ref": f"assignment:a{n}"}),
                        lambda: self.do({"type": "event.add", "event": ev(n)}), lambda: self.do({"type": "event.delete", "targetId": ev(n)["id"]}),
                        lambda: self.send("assignments", [hw(k, title=f"F{r.randrange(3)}") for k in r.sample(range(8), r.randrange(1, 7))]),
                        lambda: self.send("events", [ev(k) for k in r.sample(range(8), r.randrange(1, 7))]),
                    ])()
                got = self.undo(ids=[e["id"] for e in self.all() if e["id"] not in had] or [0])
                self.assertEqual(got["left"], [])
                self.assertEqual(bare(self.snap()), bare(start))

    def test_restored_stays_whatever_its_feed_does_meanwhile(self):
        """Deleted by me, then gone from the feed too, then restored: the next import must not take it."""
        self.send("assignments", [hw(1), hw(2)])
        self.do({"type": "assignment.delete", "targetId": "a1"})
        gone = self.all()[0]["id"]
        self.send("assignments", [hw(2)])
        self.undo(ids=[gone])
        self.send("assignments", [hw(2)])
        self.assertTrue(self.item("assignments", "a1"))

    def test_undoing_a_restore_leaves_the_feed_as_it_was(self):
        self.send("assignments", [hw(1), hw(2)])
        self.send("assignments", [hw(2)])
        self.undo(run=self.runs()[0]["run"])
        self.undo(run=self.runs()[0]["run"])
        self.assertIsNone(self.item("assignments", "a1"))
        self.send("assignments", [hw(1), hw(2)])  # the feed has it again: I never deleted it
        self.assertTrue(self.item("assignments", "a1"))
        # But one that I did delete stays away after the same detour.
        self.do({"type": "assignment.delete", "targetId": "a2"})
        self.undo(ids=[self.all()[0]["id"]])
        self.undo(run=self.runs()[0]["run"])
        self.send("assignments", [hw(1), hw(2)])
        self.assertIsNone(self.item("assignments", "a2"))

    def test_what_a_feed_sent_goes_with_the_last_entry(self):
        self.send("assignments", [hw(1, title="Secret one"), hw(2, title="Secret two"), hw(3)])
        self.do({"type": "assignment.delete", "targetId": "a1"})
        self.send("assignments", [hw(1, title="Secret one"), hw(3)])
        self.assertEqual(self.http.patch("/api/history/settings", json={"days": 90}).status_code, 200)

        def kept():
            with store.db() as con:
                return "".join(str(r) for t in ("items", "history") for r in con.execute(f"SELECT * FROM {t}"))

        self.assertIn("Secret one", kept())
        with mock.patch.object(store.time, "time", return_value=time.time() + 91 * DAY):
            self.do({"type": "todo.add", "todo": todo(1)["todo"]})
            self.assertNotIn("Secret", kept())
            self.send("assignments", [hw(1, title="Secret one"), hw(2, title="Back again"), hw(3)])
        self.assertEqual(sorted(a["title"] for a in self.snap()["assignments"]), sorted(["Back again", hw(3)["title"]]))  # what I deleted stays away

    def test_an_event_never_stands_without_its_calendar(self):
        work = {"id": "c9", "name": "Work", "color": "#445566", "source": "icloud"}
        self.send("calendars", [work])
        calendar = self.runs()[0]["run"]
        self.send("events", [ev(1, calendarId="c9")])
        self.undo(run=self.runs()[0]["run"])
        gone = self.runs()[0]["run"]
        self.undo(run=calendar)
        self.undo(run=gone)
        self.assertEqual(self.item("calendars", "c9"), work)
        self.undo(ids=[next(e["id"] for e in self.all() if e["kind"] == "events")])
        self.undo(ids=[next(e["id"] for e in self.all() if e["kind"] == "calendars")])
        self.send("events", [ev(2, calendarId="c9")])
        self.assertEqual(self.item("calendars", "c9"), work)

    def test_undoing_a_rename_reaches_work_that_is_away(self):
        self.send("assignments", [hw(1, course="Art"), hw(2, course="Art")])
        self.do({"type": "class.add", "name": "Art"})
        self.send("assignments", [hw(2, course="Art")])
        with mock.patch.object(store.time, "time", return_value=time.time() + store.RUN + 5):
            self.do({"type": "class.rename", "from": "Art", "to": "Music"})
        renamed = self.runs()[0]
        self.assertEqual(sum(renamed[k] for k in ("added", "changed", "deleted", "done", "planned", "unplanned")), renamed["count"])
        self.undo(run=renamed["run"])
        self.send("assignments", [hw(1, course="Art"), hw(2, course="Art")])
        self.assertEqual({a["course"] for a in self.snap()["assignments"]}, {"Art"})

    def test_only_what_was_on_screen_is_undone(self):
        self.do({"type": "todo.add", "todo": todo(1)["todo"]})
        seen = self.runs()[0]
        self.do({"type": "todo.add", "todo": todo(2)["todo"]})  # joins the run after the list was drawn
        self.assertEqual(self.undo(run=seen["run"], last=seen["last"]), {"undone": 1, "left": []})
        self.assertEqual([t["id"] for t in self.snap()["todos"]], ["t2"])

    def test_the_plan_and_the_class_list_are_not_things_added_or_lost(self):
        self.do({"type": "todo.add", "todo": todo(1)["todo"]}, {"type": "class.add", "name": "Art"}, {"type": "class.rename", "from": "Art", "to": "Music"}, {"type": "plan.put", "ref": "todo:t1", "day": "2026-11-01", "before": None}, {"type": "plan.remove", "ref": "todo:t1"})
        self.assertEqual({k: self.runs()[0][k] for k in ("added", "changed", "deleted", "planned", "unplanned", "count")}, {"added": 1, "changed": 3, "deleted": 0, "planned": 1, "unplanned": 1, "count": 6})

    # --- Erasing and keeping time ---

    def test_erasing(self):
        self.do({"type": "todo.add", "todo": {**todo(1)["todo"], "text": "Very secret"}}, {"type": "todo.add", "todo": todo(2)["todo"]}, {"type": "todo.rename", "targetId": "t1", "text": "Also secret"},
                {"type": "plan.put", "ref": "todo:t1", "day": "2026-11-01", "before": None}, {"type": "todo.delete", "targetId": "t1"}, {"type": "todo.delete", "targetId": "t2"})
        one = next(x for x in self.http.get("/api/deleted").json()["items"] if x["item"] == "t1")
        self.assertEqual((one["before"]["text"], one["name"]), ("Also secret", "Edge on Windows"))
        older = next(e for e in self.all() if e["item"] == "t1" and e["kind"] == "todos" and not e["before"])
        self.assertEqual(self.http.delete(f"/api/deleted/{older['id']}").status_code, 404)  # not the entry that deleted it
        self.assertEqual(self.http.delete(f"/api/deleted/{one['id']}").json(), {"erased": 1})
        self.assertNotIn(b"secret", store.path().read_bytes())
        self.assertEqual({e["item"] for e in self.all()}, {"t2"})
        self.assertEqual(self.http.delete("/api/deleted").json(), {"erased": 1})
        self.assertEqual((self.http.get("/api/deleted").json()["items"], self.runs()), ([], []))

    def test_erased_means_gone_from_the_file(self):
        self.send("assignments", [hw(1, title="Secret import"), hw(2, title="Secret dropped"), hw(3)])
        self.do(*({"type": "todo.add", "todo": {**todo(1)["todo"], "id": f"x{n}", "text": f"{'Secret typed' if n == 40 else 'Filler'} {'.' * 300}"}} for n in range(80)))
        self.do({"type": "assignment.delete", "targetId": "a1"}, *({"type": "todo.delete", "targetId": f"x{n}"} for n in range(80)))
        self.send("assignments", [hw(1, title="Secret import"), hw(3)])  # a2 is dropped by the feed
        with closing(sqlite3.connect(store.path())) as con:  # what a version before this one could leave in the file's empty pages
            con.executescript("PRAGMA secure_delete = OFF; CREATE TABLE old (x); INSERT INTO old VALUES ('Secret of old' || hex(zeroblob(3000))); DROP TABLE old;")
        self.assertIn(b"Secret of old", store.path().read_bytes())
        self.http.delete("/api/deleted")
        self.assertNotIn(b"Secret", store.path().read_bytes())
        self.send("assignments", [hw(1, title="Again"), hw(2, title="Again"), hw(3)])
        self.assertEqual([a["id"] for a in self.snap()["assignments"]], ["a3"])  # and the feed can't bring them back

    def test_what_is_still_there_cannot_be_erased(self):
        self.do({"type": "todo.add", "todo": todo(1)["todo"]})
        self.assertEqual(self.http.delete(f"/api/deleted/{self.all()[0]['id']}").status_code, 404)

    def test_what_is_too_old_is_gone_from_the_file_too(self):
        with mock.patch.object(store.time, "time", return_value=time.time() - 400 * DAY):
            self.do({"type": "todo.add", "todo": {**todo(1)["todo"], "text": f"Long ago {'.' * 6000}"}}, {"type": "todo.rename", "targetId": "t1", "text": "New"})
        self.http.patch("/api/history/settings", json={"days": 90})
        self.assertNotIn(b"Long ago", store.path().read_bytes())

    def test_how_long_it_is_kept(self):
        ago = lambda d: mock.patch.object(store.time, "time", return_value=time.time() - d * DAY)
        for d in (400, 100, 10):
            with ago(d):
                self.do({"type": "todo.add", "todo": {**todo(1)["todo"], "id": f"d{d}"}})
        self.assertEqual(self.http.get("/api/history/settings").json(), {"days": None, "removes": {"90": 2, "365": 1}})
        self.do({"type": "todo.add", "todo": todo(2)["todo"]})
        self.assertEqual(len(self.all()), 4)  # forever: nothing goes
        other = store.add_user()
        self.act_as(other)
        with ago(400):
            self.do({"type": "todo.add", "todo": todo(1)["todo"]})
        self.act_as(1)
        self.assertEqual(self.http.patch("/api/history/settings", json={"days": 365}).json()["days"], 365)
        self.assertEqual({e["item"] for e in self.all()}, {"d100", "d10", "t2"})
        with mock.patch.object(store.time, "time", return_value=time.time() + 300 * DAY):
            self.do({"type": "todo.add", "todo": todo(3)["todo"]})  # and from then on by itself
        self.assertEqual({e["item"] for e in self.all()}, {"d10", "t2", "t3"})
        self.act_as(other)
        self.assertEqual(len(self.all()), 1)
        for bad in (1, 0, -5, 91, "x"):
            self.assertEqual(self.http.patch("/api/history/settings", json={"days": bad}).status_code, 422, bad)

    # --- Two people ---

    def test_nobody_reaches_anothers_history(self):
        self.do({"type": "todo.add", "todo": todo(1)["todo"]}, {"type": "todo.delete", "targetId": "t1"})
        run, entry = self.runs()[0]["run"], self.all()[0]["id"]
        self.act_as(store.add_user())
        self.assertEqual((self.runs(), self.http.get("/api/deleted").json()["items"]), ([], []))
        for method, url, body in (("get", f"/api/history/{run}", None), ("post", "/api/history/undo", {"run": run}), ("post", "/api/history/undo", {"ids": [entry]}), ("delete", f"/api/deleted/{entry}", None)):
            self.assertEqual(self.http.request(method, url, json=body).status_code, 404, url)
        self.assertEqual(self.http.delete("/api/deleted").json(), {"erased": 0})
        self.act_as(1)
        self.assertEqual(len(self.all()), 2)

    def test_what_cannot_be(self):
        self.do({"type": "todo.add", "todo": todo(1)["todo"]})
        for bad in ({}, {"run": 1, "ids": [1]}, {"ids": []}, {"ids": ["x"]}):
            self.assertEqual(self.http.post("/api/history/undo", json=bad).status_code, 422, bad)
        for none in ({"run": 999}, {"ids": [1, 999]}, {"run": 2**80}, {"ids": [2**80]}):
            self.assertEqual(self.http.post("/api/history/undo", json=none).status_code, 404, none)
        self.assertEqual(self.http.get(f"/api/history/{2**80}").status_code, 404)

    def test_a_heavy_semester_saves_quickly(self):
        self.send("assignments", [hw(n) for n in range(80)])
        self.send("events", [ev(n) for n in range(400)])
        began = time.perf_counter()
        self.do(*({"type": "assignment.update", "targetId": f"a{n % 80}", "patch": {"title": f"T{n}"}} for n in range(100)))
        self.assertLess(time.perf_counter() - began, 1)


class PastPlanTest(unittest.TestCase):
    """GET /api/plan: how the plan stood at a moment. Changes are sent with the time they were made, days ago."""

    act_as, do, all, runs, undo = HistoryTest.act_as, HistoryTest.do, HistoryTest.all, HistoryTest.runs, HistoryTest.undo

    def setUp(self):
        HistoryTest.setUp(self)
        self.start = int(time.time()) - 20 * DAY

    def when(self, day, hour=12):
        return datetime.fromtimestamp(self.start + day * DAY + hour * 3600, timezone.utc).isoformat()

    def add(self, n, **over):
        return {"type": "todo.add", "todo": {**todo(n)["todo"], **over}}

    def on(self, day, *muts, hour=12):
        self.do(*muts, at=self.when(day, hour))

    def plan(self, day, hour=23):
        r = self.http.get("/api/plan", params={"until": self.when(day, hour)})
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def shown(self, day, hour=23):
        """The planned things then, as (ref, its text, done or not), in order."""
        got = self.plan(day, hour)["plan"]
        things = {f"{kind[:-1]}:{x['id']}": x for kind in ("assignments", "exams", "todos", "emails") for x in got[kind]}
        self.assertEqual(sorted(things), sorted(p["ref"] for p in got["plan"]))  # only what it points at
        return [(p["ref"], things[p["ref"]].get("text") or things[p["ref"]].get("title"), bool(p["doneAt"]) or things[p["ref"]]["status"] == "completed") for p in got["plan"]]

    def put(self, n, day=0, before=None):
        return {"type": "plan.put", "ref": f"todo:t{n}", "day": f"2027-01-{day + 1:02}", "before": before}

    def three(self):
        self.on(0, *(self.add(n) for n in (1, 2, 3)), *(self.put(n) for n in (1, 2, 3)))

    def test_it_stands_as_it_did(self):
        self.three()
        self.on(1, {"type": "todo.rename", "targetId": "t1", "text": "New name"}, {"type": "todo.setStatus", "targetId": "t2", "status": "completed"}, {"type": "plan.length", "ref": "todo:t3", "minutes": 30})
        self.assertEqual(self.shown(0), [("todo:t1", "Task 1", False), ("todo:t2", "Task 2", False), ("todo:t3", "Task 3", False)])
        self.assertEqual(self.shown(1), [("todo:t1", "New name", False), ("todo:t2", "Task 2", True), ("todo:t3", "Task 3", False)])
        self.assertEqual([p.get("minutes") for p in self.plan(0)["plan"]["plan"]], [None, None, None])
        self.assertNotIn("next", self.plan(1)["plan"]["plan"][0])

    def test_the_order_of_then(self):
        self.three()
        self.on(0, self.add(4), self.put(4, before="todo:t2"), hour=13)
        self.on(1, {"type": "plan.remove", "ref": "todo:t2"})
        self.on(2, {"type": "plan.remove", "ref": "todo:t3"}, self.put(1, day=2))
        self.assertEqual([r for r, _, _ in self.shown(0)], ["todo:t1", "todo:t4", "todo:t2", "todo:t3"])
        self.assertEqual([r for r, _, _ in self.shown(1)], ["todo:t1", "todo:t4", "todo:t3"])
        self.assertEqual([r for r, _, _ in self.shown(2)], ["todo:t4", "todo:t1"])

    def test_deleted_added_again_undone_and_erased(self):
        self.three()
        self.on(1, {"type": "todo.delete", "targetId": "t1"}, {"type": "todo.setStatus", "targetId": "t2", "status": "completed"})
        self.on(2, self.add(1))  # added again, as the page's own Undo does
        refs = lambda day: [r for r, _, _ in self.shown(day)]
        self.assertEqual((refs(0), refs(1), refs(2)), (["todo:t1", "todo:t2", "todo:t3"], ["todo:t2", "todo:t3"], ["todo:t1", "todo:t2", "todo:t3"]))
        self.undo(ids=[e["id"] for e in self.all() if e["item"] == "t2" and e["after"]["status"] == "completed"])  # taken back now
        self.assertEqual([done for _, _, done in self.shown(1)], [True, False])  # that evening it was ticked all the same
        self.assertEqual([done for _, _, done in self.shown(21)], [False, False, False])  # and after the undo, not
        self.on(3, {"type": "todo.delete", "targetId": "t1"})
        self.assertEqual(self.http.delete("/api/deleted").json(), {"erased": 1})
        self.assertEqual((refs(0), refs(2)), (["todo:t2", "todo:t3"], ["todo:t2", "todo:t3"]))  # erased is gone from the past too

    def test_two_changes_of_one_second(self):
        self.three()
        self.on(1, {"type": "todo.rename", "targetId": "t1", "text": "First"}, {"type": "todo.rename", "targetId": "t1", "text": "Second"})
        self.assertEqual(self.shown(1)[0][1], "Second")

    def test_a_change_made_offline_belongs_to_the_day_it_was_made(self):
        self.three()
        self.on(2, {"type": "todo.rename", "targetId": "t3", "text": "Later"})
        self.on(0, {"type": "todo.setStatus", "targetId": "t1", "status": "completed"}, hour=22)  # arrives after what was done on day 2
        self.assertEqual([done for _, _, done in self.shown(0)], [True, False, False])
        self.assertEqual([done for _, _, done in self.shown(0, 21)], [False, False, False])

    def test_no_guess_before_history_begins(self):
        self.assertEqual(self.plan(0), {"since": None, "plan": None})
        self.on(5, self.add(1), self.put(1))
        self.assertEqual(self.plan(4), {"since": self.when(5).replace("+00:00", "Z"), "plan": None})
        self.assertEqual([r for r, _, _ in self.shown(5)], ["todo:t1"])

    def test_what_is_older_than_history_is_kept_counts_as_gone(self):
        with mock.patch.object(store.time, "time", return_value=time.time() - 200 * DAY):
            self.do(self.add(1), self.put(1))
        with store.db() as con:
            con.execute("UPDATE users SET history_days = 90")  # and nothing saved since, so the entries are still in the file
        old = self.http.get("/api/plan", params={"until": datetime.fromtimestamp(time.time() - 100 * DAY, timezone.utc).isoformat()}).json()
        self.assertIsNone(old["plan"])
        self.assertAlmostEqual(datetime.fromisoformat(old["since"]).timestamp(), time.time() - 90 * DAY, delta=60)

    def test_what_is_no_moment(self):
        for bad in ({}, {"until": ""}, {"until": "yesterday"}, {"until": "2027-01-22"}, {"until": "2027-01-22T02:59:59"}, {"until": "2027-13-01T00:00:00Z"}):
            self.assertEqual(self.http.get("/api/plan", params=bad).status_code, 422, bad)

    def test_nobody_sees_anothers_past(self):
        self.on(0, self.add(1), self.put(1))
        other = store.add_user()
        self.act_as(other)
        self.assertEqual(self.plan(1), {"since": None, "plan": None})
        self.on(0, self.add(1, text="Sam's"), self.add(2), self.put(2), self.put(1))
        self.on(0, {"type": "plan.remove", "ref": "todo:t1"}, hour=14)
        self.on(1, {"type": "todo.rename", "targetId": "t1", "text": "Sam's, renamed"}, {"type": "plan.remove", "ref": "todo:t2"})
        self.act_as(1)
        self.on(2, {"type": "plan.length", "ref": "todo:t1", "minutes": 5})
        self.assertEqual(self.shown(1), [("todo:t1", "Task 1", False)])

    def test_sample_data_is_not_part_of_the_past(self):
        store.seed({**store.empty()["snapshot"], "todos": [{**todo(9)["todo"], "source": "mock"}], "plan": [{"ref": "todo:t9", "day": "2027-01-01", "minutes": None, "doneAt": None}]})
        self.act_as(1)
        self.on(1, self.add(1), self.put(1))
        self.assertEqual([r for r, _, _ in self.shown(2)], ["todo:t1"])

    def test_twenty_thousand_entries_are_quick(self):
        self.on(0, *(self.add(n) for n in range(300)), *(self.put(n) for n in range(300)))
        with store.db() as con:
            rows = []
            for n in range(19_400):
                t = n % 300
                ref, item = f"todo:t{t}", {**todo(t)["todo"], "text": f"Task {t}, take {n}", "sortOrder": t}
                entry = {"ref": ref, "day": "2027-01-01", "minutes": n % 90, "doneAt": None, "next": f"todo:t{t + 1}" if t < 299 else None}
                kind, key, x = ("plan", ref, entry) if n % 2 else ("todos", f"t{t}", item)
                rows.append((1, 1, self.start + 3600 * 13 + n * 60, "device", "Edge", kind, key, json.dumps(x), json.dumps(x)))
            con.executemany("INSERT INTO history (user_id, run, at, via, name, kind, item, before, after) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", rows)
            self.assertGreaterEqual(con.execute("SELECT count(*) FROM history").fetchone()[0], 20_000)
        took = []  # computing time, about 0.2 s; twice that on a busy machine
        for _ in range(3):
            began = time.process_time()
            got = self.plan(0, 23)["plan"]  # early on, so nearly every entry is a later one to take back
            took.append(time.process_time() - began)
        self.assertEqual(len(got["plan"]), 300)
        self.assertLess(min(took), 1, took)


if __name__ == "__main__":
    unittest.main()
