"""python -m unittest (in api/). Uses a temporary state folder, never data/."""
import inspect
import json
import os
import sqlite3
import shutil
import subprocess
import tempfile
import time
import types
import unittest
from datetime import datetime, timedelta
from contextlib import closing
from pathlib import Path
from unittest import mock

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

import app as api
import store

AT = "2026-12-22T10:00:00Z"


def todo(n):
    return {"mid": f"m{n}", "at": AT, "type": "todo.add", "todo": {"id": f"t{n}", "text": f"Task {n}", "status": "todo", "completedAt": None, "sortOrder": 0, "createdAt": AT, "source": "manual"}}


def no_login(test):
    """These tests are about the data; who may ask is tested in test_login.py."""
    def let_in(request: Request):
        request.state.user, request.state.who = api.app.dependency_overrides[api.current_user](), ("device", "Edge on Windows")

    api.app.dependency_overrides.update({api.login.guard: let_in, api.current_user: lambda: store.first_user() or store.add_user()})
    test.addCleanup(api.app.dependency_overrides.clear)


class ApiTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        store.DATA_DIR = Path(self.dir.name) / "data"
        store.worked.clear()
        self.http = TestClient(api.app, base_url="http://localhost")
        no_login(self)

    def act_as(self, user):
        api.app.dependency_overrides[api.current_user] = lambda: user

    def texts(self):
        return [t["text"] for t in self.http.get("/api/snapshot").json()["todos"]]

    def test_a_fresh_start_is_empty(self):
        snap = self.http.get("/api/snapshot").json()
        self.assertEqual([len(snap[k]) for k in store.LISTS], [0, 0, 0, 1, 0, 0])
        self.assertEqual((snap["calendars"][0]["id"], snap["plan"], snap["usage"]["windows"]), ("cal-personal", [], []))
        self.assertEqual(list(api.validator(api.ref("snapshot")).iter_errors(snap)), [])

    def test_only_the_apps_own_page_and_known_hosts(self):
        def status(**headers):
            return self.http.post("/api/mutations", json=[], headers={k.replace("_", "-"): v for k, v in headers.items()}).status_code

        for ok in ({}, {"sec_fetch_site": "same-origin"}, {"origin": "http://localhost"}, {"host": "127.0.0.1:8787"}, {"host": "localhost:5173", "origin": "http://localhost:5173"}):
            self.assertEqual(status(**ok), 200, ok)
        for foreign in ({"sec_fetch_site": "cross-site"}, {"sec_fetch_site": "same-site"}, {"sec_fetch_site": "none"}, {"origin": "https://example.com"}, {"origin": "null"}, {"origin": "http://localhost:9999"}):
            self.assertEqual(status(**foreign), 403, foreign)
        for method, url in (("patch", "/api/profile"), ("post", "/api/ingest/events")):
            self.assertEqual(self.http.request(method, url, json={}, headers={"origin": "https://example.com"}).status_code, 403)
        self.assertEqual(self.http.get("/api/snapshot", headers={"host": "example.com"}).status_code, 400)
        r = self.http.get("/api/snapshot", headers={"origin": "https://example.com"})  # readable by nobody else: no CORS
        self.assertNotIn("access-control-allow-origin", r.headers)

    def test_the_profile(self):
        nobody = {"name": None, "school": None, "timeZone": None}
        self.assertEqual(self.http.get("/api/profile").json(), nobody)
        me = {"name": "Alex", "school": "Example University", "timeZone": "America/New_York"}
        self.assertEqual(self.http.patch("/api/profile", json=me).json(), me)
        self.assertEqual(self.http.patch("/api/profile", json={"school": None, "name": "  "}).json(), {**me, "school": None, "name": None})
        for bad in ({"name": "x" * 25}, {"school": "x" * 81}, {"timeZone": "not a zone"}, {"age": 1}, {"name": 3}, []):
            r = self.http.patch("/api/profile", json=bad)
            self.assertEqual(r.status_code, 422, r.text)
            self.assertIsInstance(r.json()["detail"], list)
        self.act_as(store.add_user())
        self.assertEqual(self.http.get("/api/profile").json(), nobody)
        self.http.patch("/api/profile", json={"name": "Sam"})
        self.act_as(store.first_user())
        self.assertEqual(self.http.get("/api/profile").json()["timeZone"], "America/New_York")

    def test_resending_applies_once(self):
        start = len(self.texts())
        for _ in range(2):
            self.assertEqual(self.http.post("/api/mutations", json=[todo(1)]).json(), {"acknowledged": ["m1"]})
        self.assertEqual(len(self.texts()), start + 1)

    def test_a_long_list_is_taken_in_parts(self):
        """As the page does: what isn't acknowledged goes again, until nothing is left."""
        waiting, rounds = [todo(n) for n in range(12)], 0
        with mock.patch.object(api, "AT_ONCE", -1):  # no time at all: one goes in each round
            while waiting:
                got = self.http.post("/api/mutations", json=waiting).json()["acknowledged"]
                self.assertEqual(got, [m["mid"] for m in waiting[:len(got)]])
                self.assertTrue(got)
                waiting, rounds = waiting[len(got):], rounds + 1
        self.assertEqual(rounds, 12)
        self.assertEqual(self.texts(), [f"Task {n}" for n in range(12)])

    def test_only_so_much_time_for_one_person(self):
        self.http.post("/api/mutations", json=[todo(1)])
        alex, sam = store.first_user(), store.add_user()
        self.assertGreater(sum(s for _, s in store.worked[alex]), 0)
        store.spend(alex, store.EACH_PAGE)
        for method, url, body in (("GET", "/api/snapshot", None), ("POST", "/api/mutations", [todo(2)]), ("PATCH", "/api/profile", {"name": "Alex"}), ("GET", "/api/sheet?zone=UTC", None), ("GET", "/api/emails/settings", None), ("POST", "/api/ingest/exams", []), ("DELETE", "/api/deleted", None)):
            r = self.http.request(method, url, json=body)
            self.assertEqual((r.status_code, 0 < int(r.headers["retry-after"]) <= 60), (429, True), url)
        self.act_as(sam)
        self.assertEqual(self.http.get("/api/snapshot").status_code, 200)
        self.act_as(alex)
        store.worked[alex] = [(at - 60, s) for at, s in store.worked[alex]]  # a minute later
        self.assertEqual(self.http.post("/api/mutations", json=[todo(2)]).json(), {"acknowledged": ["m2"]})
        self.assertEqual(self.texts(), ["Task 1", "Task 2"])

    def test_reading_a_file_counts_as_work(self):
        self.texts()
        with mock.patch.object(api.sheet, "preview", side_effect=lambda *_: time.sleep(0.2) or {}):
            self.http.post("/api/sheet/preview?zone=UTC", content=b"Name")
        self.assertGreater(sum(s for _, s in store.worked[store.first_user()]), 0.2)

    def test_many_changes_on_many_things_are_quick(self):
        many = [{"mid": f"e{n}", "at": AT, "type": "event.addMany", "events": [ev(n * 400 + i) for i in range(400)]} for n in range(10)]
        self.assertEqual(self.http.post("/api/mutations", json=many).status_code, 200)
        with mock.patch.object(store, "_view", wraps=store._view) as looks:
            self.http.post("/api/mutations", json=[{"mid": f"x{n}", "at": AT, "type": "event.update", "targetId": "e1", "patch": {"title": f"T{n}"}} for n in range(50)])
        self.assertLessEqual(sum(c.args[2:] == () for c in looks.call_args_list), 3)  # at everything, only around the whole request

    def test_bad_change_saves_nothing(self):
        before = self.texts()
        self.assertEqual(self.http.post("/api/mutations", json=[todo(1), {"mid": "x"}]).status_code, 422)
        self.assertEqual(self.http.post("/api/mutations", content="{oops").status_code, 422)
        self.assertEqual(self.texts(), before)

    def test_a_refusal_names_the_field(self):
        bad = todo(1)
        bad["todo"]["createdAt"] = "soon"
        self.assertEqual(self.http.post("/api/mutations", json=[bad]).json()["detail"], ["0/todo/createdAt: 'soon' is not a 'date-time'"])
        self.assertIn("nope", self.http.post("/api/mutations", json=[{"mid": "x", "at": AT, "type": "nope"}]).json()["detail"][0])

    def test_it_starts_with_a_damaged_database_to_say_so(self):
        store.path().parent.mkdir(parents=True, exist_ok=True)
        for f in store.path().parent.glob("dashboard.db*"):
            f.unlink()
        store.path().write_bytes(b"not a database" * 100)
        with self.assertLogs("uvicorn.error", "ERROR"), TestClient(api.app, base_url="http://localhost") as c:
            self.assertEqual(c.get("/api/health").status_code, 503)
            self.assertEqual(c.get("/api/session").status_code, 503)

    def test_a_damaged_database_is_an_error_and_is_left_alone(self):
        self.http.post("/api/mutations", json=[todo(1)])
        copy = store.backups()[0].name
        for junk in (b"not a database " * 100, b""):
            store.path().write_bytes(junk)
            for method, url, body in (("get", "/api/snapshot", None), ("post", "/api/mutations", [todo(2)]), ("post", "/api/ingest/events", [])):
                with self.assertLogs("uvicorn.error") as log:
                    r = self.http.request(method, url, json=body)
                self.assertEqual(r.status_code, 503, r.text)
                self.assertIn(copy, log.output[0])
                self.assertNotIn(copy, r.text)  # a stranger may be asking
            self.assertEqual(store.path().read_bytes(), junk)

    def test_a_save_cut_off_halfway_changes_nothing(self):
        self.http.post("/api/mutations", json=[todo(1)])
        user = store.first_user()
        before = store.load(user)
        st = store.load(user)
        st["snapshot"]["todos"] = []
        st["snapshot"]["plan"] = [{"ref": "todo:t1", "bad": object()}]  # fails after the old rows are deleted
        with self.assertRaises(TypeError):
            store.save(user, st)
        self.assertEqual(store.load(user), before)

    def test_a_copy_a_day_and_fourteen_of_them(self):
        self.http.post("/api/mutations", json=[todo(1)])
        folder, today = store.DATA_DIR / "backups", store.backups()[0]
        for n in range(1, 21):
            (folder / f"dashboard-{datetime.now() - timedelta(days=n % 14, hours=0):%Y-%m-%d}-layout{n}.db").write_bytes(b"x")
        (old := folder / "dashboard-2000-01-01.db").write_bytes(b"x")
        self.http.post("/api/mutations", json=[todo(2)])
        self.assertEqual(len(store.backups()), 22)  # today's copy is there already: one a day
        today.unlink()
        self.http.post("/api/mutations", json=[todo(3)])
        self.assertEqual((len(store.backups()), old.exists()), (14, False))
        for f in store.backups():
            f.unlink()
        for n in (1, 2):
            (folder / f"dashboard-2000-01-0{n}.db").write_bytes(b"x")
        store._prune()
        self.assertEqual([f.name for f in store.backups()], ["dashboard-2000-01-02.db"])  # too old, but the newest there is
        today = store.DATA_DIR / "backups" / today.name
        self.http.post("/api/mutations", json=[todo(4)])
        self.assertEqual([f.name for f in store.backups()], [today.name])
        with closing(sqlite3.connect(today)) as con:  # a whole database, as it was before that save
            self.assertEqual(con.execute("SELECT count(*) FROM changes").fetchone(), (3,))

    def test_two_people_never_see_or_change_each_others_data(self):
        self.http.post("/api/mutations", json=[todo(1)])
        self.http.post("/api/mutations", json=[{"mid": "c1", "at": AT, "type": "class.add", "name": "Art"}])
        first, second = store.first_user(), store.add_user()
        before = store.load(first)
        self.act_as(second)
        self.assertEqual(self.texts(), [])
        # The same ids as the first person's, on every route.
        theirs = {**todo(1), "todo": {**todo(1)["todo"], "text": "Theirs"}}
        self.assertEqual(self.http.post("/api/mutations", json=[theirs]).json(), {"acknowledged": ["m1"]})
        for kind, items in (("assignments", [hw(1)]), ("events", [ev(1)])):
            self.assertEqual(self.http.post(f"/api/ingest/{kind}", json=items).status_code, 200)
        self.assertEqual(self.texts(), ["Theirs"])
        self.assertEqual(self.http.get("/api/snapshot").json()["classes"], [])
        for m in ({"mid": "c2", "type": "class.add", "name": "Art"}, {"mid": "c3", "type": "class.rename", "from": "Art", "to": "Music"}, {"mid": "c4", "type": "class.remove", "name": "Music"}):
            self.assertEqual(self.http.post("/api/mutations", json=[{"at": AT, **m}]).status_code, 200)
        self.assertEqual(store.load(first), before)
        self.act_as(first)
        self.assertNotIn("Theirs", self.texts())
        self.assertNotIn("a1", [a["id"] for a in self.http.get("/api/snapshot").json()["assignments"]])

    def test_older_databases_upgrade_and_keep_everything(self):
        for commit, version in (("e52b1ac", 1), ("9c69b39", 2), ("bc80731", 3), ("8f56969", 4), ("b6a4cc0", 5), ("ccb74fb", 6)):  # the last of each version
            with self.subTest(version=version):
                if not shutil.which("git"):
                    self.skipTest("needs git")
                code = subprocess.run(["git", "show", f"{commit}:api/store.py"], cwd=api.HERE, capture_output=True, encoding="utf-8")
                if code.returncode:
                    self.skipTest("needs the repository's history")
                older = types.ModuleType("older_store")
                older.__file__ = store.__file__
                exec(code.stdout, older.__dict__)
                older.DATA_DIR = store.DATA_DIR = Path(self.dir.name) / f"v{version}"
                st = older.empty()
                st["snapshot"]["todos"] = [todo(1)["todo"]]
                st["snapshot"]["plan"] = [{"ref": "todo:t1", "day": "2026-12-22", "minutes": 30, "doneAt": None}]
                st["snapshot"]["classes"] = ["Art"]
                st["feed"] = {"canvas": {**{k: {} for k in older.FED}, "assignments": {"canvas:a9": {"item": hw(9), "gone": True}}}}
                st["applied"], st["ordered"] = ["m1"], True
                me = {"name": "Alex", "school": "Example University", "timeZone": "UTC"}
                older.set_profile(older.add_user(st), me)
                older.add_user()
                self.assertEqual(len(older.backups()), 1)  # today's, from before most of this
                if version == 1:
                    del st["snapshot"]["classes"]  # it had no such list
                with closing(sqlite3.connect(store.path())) as con:
                    self.assertEqual(con.execute("PRAGMA user_version").fetchone(), (version,))

                first = store.first_user()
                got = store.load(first)
                self.assertEqual({k: got[k] for k in st}, {**st, "snapshot": {"classes": [], **st["snapshot"]}})
                self.assertEqual((store.profile(first), store.prefs(first)), (me, {}))
                self.assertEqual(len(store.load(first + 1)["snapshot"]["calendars"]), 1)
                with closing(sqlite3.connect(next(f for f in store.backups() if "layout" in f.name))) as con:  # kept as it was, for the older app
                    self.assertEqual((con.execute("PRAGMA user_version").fetchone(), con.execute("SELECT name FROM users").fetchone()), ((version,), ("Alex",)))
                with closing(sqlite3.connect(store.path())) as con:
                    self.assertEqual(con.execute("PRAGMA user_version").fetchone(), (store.VERSION,))
                with store.db() as con:
                    self.assertEqual(con.execute("SELECT mail_days, (SELECT count(*) FROM mail) FROM users WHERE id = ?", (first,)).fetchone(), (30, 0))
                self.assertEqual(self.http.patch("/api/prefs", json={"accent": "teal"}).json(), {"prefs": {"accent": "teal"}})

    def test_prefs_merge_and_replace(self):
        def patch(body):
            r = self.http.patch("/api/prefs", json=body)
            self.assertEqual(r.status_code, 200, r.text)
            return r.json()["prefs"]

        self.assertEqual(self.http.get("/api/prefs").json(), {"prefs": {}})
        layout = [{"w": 100, "cells": [{"id": "todo", "h": 100}]}]
        patch({"accent": "teal", "hiddenCalendars": ["a", "b"], "calendarLooks": {"a": {"name": "A"}}, "order": {"exams": ["1", "2"]},
               "themes": {"blueprint": {"mode": "light", "layout": layout, "recentAccents": ["#111111"]}}})
        patch({"order": {"emails": ["9"]}, "themes": {"blueprint": {"navWidth": 15}, "liquid": {"glass": 10}}})
        got = patch({"hiddenCalendars": ["b"], "calendarLooks": {"b": {"color": "#222222"}}, "themes": {"blueprint": {"layout": None, "recentAccents": []}}})
        self.assertEqual(got, {"accent": "teal", "hiddenCalendars": ["b"], "calendarLooks": {"b": {"color": "#222222"}}, "order": {"exams": ["1", "2"], "emails": ["9"]},
                               "themes": {"blueprint": {"mode": "light", "layout": None, "recentAccents": [], "navWidth": 15}, "liquid": {"glass": 10}}})
        self.assertEqual(self.http.get("/api/prefs").json(), {"prefs": got})
        self.assertEqual(patch({}), got)
        self.assertEqual(patch({"themes": None})["themes"], None)  # not judged: the web app reads it as the default

    def test_prefs_are_refused_whole(self):
        self.http.patch("/api/prefs", json={"accent": "teal"})
        for bad, status in (("[]", 422), ("null", 422), ('"x"', 422), ("{oops", 422), ('{"a": NaN}', 422), ('{"a": 1e999}', 422), ('{"a": "\\ud800"}', 422),
                            ('{"a": "' + "x" * api.MAX_PREFS + '"}', 413), ("[" * 100_000, 422)):
            r = self.http.patch("/api/prefs", content=bad)
            self.assertEqual(r.status_code, status, bad[:40])
            self.assertIsInstance(r.json()["detail"][0], str)
        half = "x" * (api.MAX_PREFS // 2)
        self.assertEqual(self.http.patch("/api/prefs", json={"b": half}).status_code, 200)
        self.assertEqual(self.http.patch("/api/prefs", json={"c": half}).status_code, 413)  # too large together
        self.assertEqual(sorted(self.http.get("/api/prefs").json()["prefs"]), ["accent", "b"])
        self.assertEqual(self.http.patch("/api/prefs", json={}, headers={"origin": "https://example.com"}).status_code, 403)

    def test_prefs_are_each_persons_own(self):
        self.http.patch("/api/prefs", json={"accent": "teal"})
        first, second = store.first_user(), store.add_user()
        self.act_as(second)
        self.assertEqual(self.http.get("/api/prefs").json(), {"prefs": {}})
        self.http.patch("/api/prefs", json={"accent": "amber", "theme": "blueprint"})
        self.act_as(first)
        self.assertEqual(self.http.get("/api/prefs").json(), {"prefs": {"accent": "teal"}})
        self.http.post("/api/mutations", json=[todo(1)])  # saving data leaves the settings
        self.assertEqual(store.prefs(first), {"accent": "teal"})

    def test_sample_data_leaves_with_the_first_import(self):
        store.seed(json.loads((api.CONTRACTS / "examples" / "snapshot.json").read_text("utf-8")))
        self.http.post("/api/mutations", json=[todo(1)])
        r = self.http.post("/api/ingest/assignments?source=canvas", json=[hw(1)])
        self.assertEqual((r.status_code, r.json()["added"]), (200, 1))
        s = self.http.get("/api/snapshot").json()
        self.assertEqual([[x["id"] for x in s[k]] for k in ("assignments", "exams", "events", "todos", "emails", "calendars", "plan")], [["canvas:a1"], [], [], ["t1"], [], ["cal-personal"], []])
        self.assertEqual(s["usage"]["windows"], [])

    def test_a_lost_database_never_starts_over(self):
        self.http.post("/api/mutations", json=[todo(1)])
        store.path().unlink()
        self.assertEqual(self.http.get("/api/snapshot").status_code, 503)
        self.assertFalse(store.path().exists())

    def test_a_damaged_database_never_becomes_a_copy(self):
        self.http.post("/api/mutations", json=[todo(n) for n in range(300)])
        for f in store.backups():
            f.unlink()
        raw = bytearray(store.path().read_bytes())
        raw[4096 * 3:4096 * 6] = b"\xff" * 4096 * 3
        store.path().write_bytes(raw)
        self.assertEqual(self.http.patch("/api/profile", json={"name": "Alex"}).status_code, 503)
        self.assertEqual(list((store.DATA_DIR / "backups").iterdir()), [])

    def test_sample_data_never_replaces_real_changes(self):
        sample = json.loads((api.CONTRACTS / "examples" / "snapshot.json").read_text("utf-8"))
        store.seed(sample)
        store.seed(sample)  # over sample data is fine
        self.http.post("/api/mutations", json=[todo(1)])
        with self.assertRaises(SystemExit):
            store.seed(sample)
        self.assertIn("Task 1", self.texts())
        store.seed(sample, force=True)
        self.assertNotIn("Task 1", self.texts())

    def test_the_snapshot_keeps_its_headers(self):
        r = self.http.get("/api/snapshot")
        self.assertEqual([r.headers.get(h) for h in ("content-type", "cache-control", "x-content-type-options", "referrer-policy", "content-security-policy")],
                         ["application/json", "no-store", "nosniff", "same-origin", "frame-ancestors 'none'"])

    def test_nobody_waits_for_anothers_request(self):
        """A route that is a coroutine would hold up every other one while it works."""
        def endpoints(routes):
            for r in routes:
                yield from endpoints(r.routes) if getattr(r, "routes", None) else [r.endpoint] if hasattr(r, "endpoint") else []

        found = list(endpoints(api.app.routes))
        self.assertGreater(len(found), 10)
        self.assertEqual([f.__name__ for f in found if inspect.iscoroutinefunction(f)], [])

    def test_too_many_changes_at_once(self):
        self.assertEqual(self.http.post("/api/mutations", json=[todo(n) for n in range(2001)]).status_code, 422)
        self.assertEqual(self.texts(), [])

    @unittest.skipIf(os.name == "nt", "Windows has no such rights")
    def test_the_files_are_the_apps_own(self):
        self.http.post("/api/mutations", json=[todo(1)])
        self.http.post("/api/mutations", json=[todo(2)])
        for p in (store.path(), *store.backups()):
            self.assertEqual(p.stat().st_mode & 0o077, 0, p)

    @unittest.skipUnless(shutil.which("node"), "needs Node")
    def test_reducer_matches_the_web_app(self):
        snap = json.loads((api.CONTRACTS / "examples" / "snapshot.json").read_text("utf-8"))
        a, e, x = snap["assignments"][0]["id"], snap["events"][0], snap["exams"][0]["id"]
        muts = [
            {"type": "assignment.setStatus", "targetId": a, "status": "completed"}, {"type": "assignment.setStatus", "targetId": "unknown", "status": "completed"},
            {"type": "assignment.reorder", "ids": [i["id"] for i in reversed(snap["assignments"])] + [a, "unknown"]},
            {"type": "exam.setStatus", "targetId": x, "status": "completed"}, {"type": "exam.setStatus", "targetId": x, "status": "todo"},
            {"type": "class.add", "name": "Art"}, {"type": "class.add", "name": "Art"}, {"type": "class.add", "name": "Calculus"}, {"type": "class.rename", "from": "Physics", "to": "Calculus"}, {"type": "class.rename", "from": "Calculus", "to": "Thermodynamics"}, {"type": "class.rename", "from": "unknown", "to": "Art"},
            {"type": "class.rename", "from": "Art", "to": "Art"}, {"type": "class.remove", "name": "Art"}, {"type": "class.remove", "name": "unknown"}, {"type": "class.add", "name": "Music"},
            {"type": "todo.delete", "targetId": "td-1"}, {"type": "todo.delete", "targetId": "unknown"},
            todo(1), todo(1), todo(2), {"type": "todo.setStatus", "targetId": "t1", "status": "completed"}, {"type": "todo.reorder", "ids": ["t2", "t1"]},
            {"type": "event.update", "targetId": e["id"], "patch": {"title": "New", "notes": None}},
            {"type": "event.add", "event": {**e, "id": "copy"}}, {"type": "event.add", "event": e}, {"type": "event.delete", "targetId": e["id"]}, {"type": "event.delete", "targetId": e["id"]},
            {"type": "calendar.add", "calendar": CAL}, {"type": "calendar.add", "calendar": {**CAL, "name": "twice"}}, {"type": "calendar.update", "targetId": "c-own", "patch": {"color": "#000000"}}, {"type": "calendar.update", "targetId": "unknown", "patch": {"name": "New"}},
            {"type": "event.addMany", "events": [ev(n, calendarId="c-own", series="s1") for n in (21, 22, 23, 22)]}, {"type": "event.updateMany", "changes": [{"targetId": i, "patch": {"title": i, "notes": None}} for i in ("e21", "unknown", "e22")] + [{"targetId": "e21", "patch": {"title": "last"}}]},
            {"type": "event.deleteMany", "ids": ["e22", "unknown"]}, {"type": "calendar.delete", "targetId": "c-own", "events": "move"}, {"type": "calendar.delete", "targetId": "c-own", "events": "delete"}, {"type": "calendar.delete", "targetId": "cal-personal", "events": "delete"},
            {"type": "calendar.add", "calendar": CAL}, {"type": "event.add", "event": ev(24, calendarId="c-own")}, {"type": "calendar.delete", "targetId": "c-own", "events": "delete"},
            {"type": "plan.put", "ref": "todo:t1", "day": "2026-11-01", "before": f"assignment:{a}"}, {"type": "plan.put", "ref": f"exam:{x}", "day": "2026-11-01", "before": "todo:unknown"},
            {"type": "plan.length", "ref": f"exam:{x}", "minutes": 45}, {"type": "plan.setDone", "ref": f"exam:{x}", "done": True}, {"type": "plan.put", "ref": f"exam:{x}", "day": "2026-11-01", "before": "todo:t1"},
            {"type": "plan.setDone", "ref": "todo:t1", "done": True}, {"type": "plan.put", "ref": "todo:t1", "day": "2026-11-02", "before": None}, {"type": "plan.put", "ref": "todo:t2", "day": "2026-11-02", "before": "todo:t2"},
            {"type": "plan.rename", "ref": f"exam:{x}", "title": "Chapter 4"}, {"type": "plan.put", "ref": f"exam:{x}", "day": "2026-11-03", "before": None}, {"type": "plan.rename", "ref": "todo:unknown", "title": None}, {"type": "todo.rename", "targetId": "t2", "text": "New"},
            {"type": "assignment.add", "assignment": hw(9)}, {"type": "assignment.add", "assignment": hw(9, title="twice")}, {"type": "assignment.update", "targetId": a, "patch": {"title": "New", "url": None}}, {"type": "assignment.update", "targetId": "unknown", "patch": {"title": "New"}},
            {"type": "assignment.delete", "targetId": "a9"}, {"type": "assignment.delete", "targetId": "unknown"},
            {"type": "exam.add", "exam": ex(9)}, {"type": "exam.add", "exam": ex(9, title="twice")}, {"type": "exam.update", "targetId": x, "patch": {"location": None, "course": "New"}}, {"type": "exam.update", "targetId": "unknown", "patch": {"title": "New"}},
            {"type": "exam.delete", "targetId": "e9"}, {"type": "exam.delete", "targetId": "unknown"},
            {"type": "plan.remove", "ref": f"assignment:{a}"}, {"type": "plan.length", "ref": "todo:unknown", "minutes": None},
            {"type": "plan.put", "ref": "email:m3", "day": "2026-11-01", "before": None}, {"type": "email.setStatus", "targetId": "m3", "status": "completed"}, {"type": "email.snooze", "targetId": "m3", "until": AT}, {"type": "email.snooze", "targetId": "unknown", "until": None},
        ]
        muts = [{"mid": str(n), "at": AT, **m} for n, m in enumerate(muts)]
        js = "import { applyMutation } from './reduce.ts'; let t=''; for await (const c of process.stdin) t+=c; const [s,m]=JSON.parse(t); console.log(JSON.stringify(m.reduce(applyMutation,s)))"
        out = subprocess.run(["node", "--input-type=module", "-e", js], input=json.dumps([snap, muts]), capture_output=True, encoding="utf-8", check=True, cwd=api.HERE.parent / "web" / "src" / "data")
        for m in muts:
            api.apply_mutation(snap, m)
        self.assertEqual(json.loads(out.stdout), snap)

    @unittest.skipUnless(shutil.which("node"), "needs Node")
    def test_settings_are_merged_as_in_the_web_app(self):
        olds = [{}, {"themes": {"blueprint": {"mode": "dark", "layout": [1, 2]}, "liquid": {"glass": 5}}, "order": {"exams": ["a", "b"], "emails": []}, "calendarLooks": {"c1": {"name": "Mine"}}, "weekStart": 0},
                {"themes": None, "order": [], "calendarLooks": None}, {"themes": {"blueprint": 3}, "order": {"exams": None}}]
        news = [{}, {"weekStart": 1}, {"weekStart": None, "new": {"deep": {"er": 1}}}, {"themes": {"blueprint": {"mode": "light"}}}, {"themes": {"blueprint": {"layout": [3]}, "atrium": {"pane": "frost"}}}, {"themes": {"blueprint": None}}, {"themes": 7},
                {"themes": []}, {"themes": {}}, {"order": {"emails": ["x"]}}, {"order": {"exams": {"no": "list"}}}, {"calendarLooks": {"c2": {"color": "#000000"}}}, {"hiddenCalendars": ["c1"], "calendarLooks": {}}]
        pairs = [(old, new) for old in olds for new in news]
        page = subprocess.run(["node", "--input-type=module", "-e", "import { overlay } from './prefs.ts'; let t=''; for await (const c of process.stdin) t+=c; console.log(JSON.stringify(JSON.parse(t).map(([a,b]) => overlay(a,b))))"],
                              input=json.dumps(pairs), capture_output=True, encoding="utf-8", check=True, cwd=api.HERE.parent / "web" / "src" / "data")
        user = store.first_user() or store.add_user()
        for (old, new), want in zip(pairs, json.loads(page.stdout), strict=True):
            store.set_prefs(user, old)
            self.assertEqual(self.http.patch("/api/prefs", json=new).json()["prefs"], want, (old, new))


CAL = {"id": "c-own", "name": "Spring", "color": "#60a5fa", "source": "manual"}


def ev(n, **over):
    return {"id": f"e{n}", "title": f"Class {n}", "startsAt": "2026-11-03T10:00:00-05:00", "endsAt": "2026-11-03T11:00:00-05:00", "allDay": False, "calendarId": "c1", "kind": "class", "source": "icloud", **over}


def hw(n, **over):
    return {"id": f"a{n}", "title": f"Homework {n}", "course": "ME 200", "dueAt": "2026-11-05T23:59:00-05:00", "status": "todo", "completedAt": None, "sortOrder": n, "source": "canvas", **over}


def ex(n, **over):
    return {"id": f"e{n}", "title": f"Exam {n}", "course": "ME 200", "startsAt": "2026-11-12T14:00:00-05:00", "endsAt": "2026-11-12T15:00:00-05:00", "location": "Hall", "status": "todo", "completedAt": None, "source": "canvas", **over}


class ImportTest(unittest.TestCase):
    """One test per row of the table in docs/imports.md. All feeds here are made up."""

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        store.DATA_DIR = Path(self.dir.name) / "data"
        store.worked.clear()
        self.http = TestClient(api.app, base_url="http://localhost")
        no_login(self)
        self.mid = 0
        store.add_user()
        self.send("calendars", [{"id": "c1", "name": "School", "color": "#112233", "source": "icloud"}])

    def send(self, kind, items, status=200, query=""):
        r = self.http.post(f"/api/ingest/{kind}{query}", json=items)
        self.assertEqual(r.status_code, status, r.text)
        return r.json()

    def do(self, type_, **payload):
        self.mid += 1
        r = self.http.post("/api/mutations", json=[{"mid": f"x{self.mid}", "at": AT, "type": type_, **payload}])
        self.assertEqual(r.status_code, 200, r.text)

    def edit(self, n, **patch):
        self.do("event.update", targetId=f"e{n}", patch=patch)

    def stored(self):
        return store.load(store.first_user())

    def get(self, kind="events"):
        return {x["id"]: x for x in self.http.get("/api/snapshot").json()[kind]}

    def order(self):
        return [x["id"] for x in sorted(self.get("assignments").values(), key=lambda x: (x["sortOrder"], x["dueAt"]))]  # as the app sorts

    def courses(self):
        snap = self.http.get("/api/snapshot").json()
        return {x["id"]: x["course"] for x in snap["assignments"] + snap["exams"]}

    def test_a_renamed_class_stays_renamed(self):
        for source in ("", "?source=canvas"):
            self.send("assignments", [hw(1), hw(2)], query=source)
            self.send("exams", [ex(1)], query=source)
        self.do("class.rename", **{"from": "ME 200", "to": "Thermo"})
        for source in ("", "?source=canvas"):
            for _ in range(2):
                self.send("assignments", [hw(1, title="Later"), hw(2), hw(3)], query=source)
                self.send("exams", [ex(1)], query=source)
        got = self.courses()
        for pre in ("", "canvas:"):  # what a source brings later keeps the source's name (docs/imports.md)
            self.assertEqual([got[pre + i] for i in ("a1", "a2", "a3", "e1")], ["Thermo", "Thermo", "ME 200", "Thermo"])
        self.assertEqual(self.get("assignments")["canvas:a1"]["title"], "Later")

    def test_a_renamed_class_and_work_the_feed_dropped(self):
        self.send("assignments", [hw(1), hw(2), hw(3)])
        self.send("assignments", [hw(3)])
        self.do("class.rename", **{"from": "ME 200", "to": "Heat"})  # queued offline, a1 and a2 gone by now
        self.do("class.rename", **{"from": "Heat", "to": "Thermo"})
        self.assertEqual(set(self.get("assignments")), {"a3"})
        self.do("assignment.setStatus", targetId="a1", status="completed")  # queued after it
        self.assertEqual(self.courses()["a1"], "Thermo")
        self.send("assignments", [hw(1), hw(2), hw(3)])
        self.assertEqual(self.courses(), {"a1": "Thermo", "a2": "Thermo", "a3": "Thermo"})
        self.send("assignments", [hw(1), hw(2), hw(3)])
        self.assertEqual(self.courses()["a2"], "Thermo")

    def test_an_unknown_or_blank_class(self):
        self.send("assignments", [hw(1)])
        self.do("class.rename", **{"from": "Nothing", "to": "Thermo"})
        self.assertEqual((self.courses(), self.http.get("/api/snapshot").json()["classes"]), ({"a1": "ME 200"}, []))
        for type_, payload in (("class.add", {"name": " "}), ("class.add", {"name": "x" * 81}), ("class.rename", {"from": "ME 200", "to": ""}), ("class.rename", {"from": "", "to": "x"}), ("class.remove", {})):
            r = self.http.post("/api/mutations", json=[{"mid": "bad", "at": AT, "type": type_, **payload}])
            self.assertEqual(r.status_code, 422, (type_, payload))

    def test_a_planned_todo_deleted_and_undone(self):
        add = {"todo": todo(1)["todo"]}
        self.do("todo.add", **add)
        self.do("plan.put", ref="todo:t1", day="2026-11-03", before=None)
        self.do("todo.delete", targetId="t1")
        self.send("assignments", [hw(1)])
        self.send("assignments", [hw(1)])
        self.assertEqual(self.get("todos"), {})
        self.do("todo.add", **add)
        self.send("assignments", [hw(1)])
        self.assertEqual((set(self.get("todos")), [p["ref"] for p in self.http.get("/api/snapshot").json()["plan"]]), ({"t1"}, ["todo:t1"]))

    def test_new_and_changed_items_show(self):
        self.send("events", [ev(1)])
        self.send("events", [ev(1, title="Moved"), ev(2)])
        self.assertEqual({k: v["title"] for k, v in self.get().items()}, {"e1": "Moved", "e2": "Class 2"})

    def test_what_i_made_stays(self):
        self.send("events", [ev(1)])
        self.do("event.add", event=ev(9, title="Gym", source="manual"))
        self.send("events", [ev(2)])
        self.assertEqual(set(self.get()), {"e2", "e9"})

    def test_my_edit_wins_and_the_rest_follows_the_feed(self):
        self.send("events", [ev(1)])
        self.edit(1, title="Thermo", notes="bring calculator")
        later = {"startsAt": "2026-11-04T10:00:00-05:00", "endsAt": "2026-11-04T11:00:00-05:00"}
        for _ in range(3):
            self.send("events", [ev(1, title="Class 1 (new room)", **later)])
            self.assertEqual(self.get()["e1"], {**ev(1), "title": "Thermo", "notes": "bring calculator", **later})

    def test_my_time_is_kept_whole(self):
        self.send("events", [ev(1)])
        self.edit(1, startsAt="2026-11-03T10:30:00-05:00")
        self.send("events", [ev(1, startsAt="2026-11-03T08:00:00-05:00", endsAt="2026-11-03T09:00:00-05:00")])
        e = self.get()["e1"]
        self.assertEqual((e["startsAt"], e["endsAt"]), ("2026-11-03T10:30:00-05:00", "2026-11-03T11:00:00-05:00"))

    def test_changed_back_counts_as_untouched(self):
        self.send("events", [ev(1)])
        self.edit(1, title="Thermo", notes="x")
        self.edit(1, title="Class 1", notes=None)
        self.send("events", [ev(1, title="Renamed by school")])
        self.assertEqual(self.get()["e1"]["title"], "Renamed by school")

    def test_deleted_stays_deleted(self):
        self.send("events", [ev(1), ev(2)])
        self.do("event.delete", targetId="e1")
        for feed in ([ev(1), ev(2)], [ev(1, title="New name"), ev(2)], [ev(2)], [ev(1), ev(2)]):
            self.send("events", feed)
            self.assertEqual(set(self.get()), {"e2"})

    def test_undone_delete_follows_the_feed_again(self):
        self.send("events", [ev(1), ev(2)])
        self.do("event.delete", targetId="e1")
        self.do("event.add", event=ev(1))
        self.send("events", [ev(1, title="Later"), ev(2)])
        self.assertEqual(self.get()["e1"]["title"], "Later")

    def test_assignments_and_exams_edit_delete_and_undo(self):
        for kind, make, patch in (("assignment", hw, {"title": "Mine"}), ("exam", ex, {"location": "Lab"})):
            kinds, one, two = kind + "s", make(1, sortOrder=0) if make is hw else make(1), make(2)
            key = one["id"]
            self.send(kinds, [one, two])
            self.do(f"{kind}.update", targetId=key, patch=patch)
            self.send(kinds, [{**one, "title": "Theirs", "course": "ME 300"}, two])
            mine = self.get(kinds)[key]
            self.assertEqual(mine, {**one, "title": "Theirs", "course": "ME 300", **patch})
            self.do(f"{kind}.delete", targetId=key)
            self.send(kinds, [{**one, "course": "ME 300", "title": "Theirs"}, two])
            self.assertNotIn(key, self.get(kinds))
            self.do(f"{kind}.add", **{kind: mine})
            self.assertEqual(self.get(kinds)[key], mine)
            self.send(kinds, [{**one, "course": "ME 400"}, two])
            self.assertEqual(self.get(kinds)[key], {**one, "course": "ME 400", **patch})

    def test_undo_of_something_the_feed_dropped(self):
        self.send("exams", [ex(1), ex(2)])
        self.send("exams", [ex(2)])
        self.do("exam.add", exam=ex(1))
        self.assertNotIn("gone", store.load(store.first_user())["feed"]["import"]["exams"]["e1"])

    def test_undo_of_something_without_a_class(self):
        self.send("assignments", [hw(1, course="", sortOrder=0), hw(2)])
        self.do("assignment.delete", targetId="a1")
        self.do("assignment.add", assignment=hw(1, course="", sortOrder=0))
        self.assertIn("a1", self.get("assignments"))

    def test_the_same_moment_written_differently_is_no_edit(self):
        self.send("assignments", [hw(1, dueAt="2027-01-10T23:59:00-05:00")])
        self.do("assignment.update", targetId="a1", patch={"dueAt": "2027-01-12T23:59:00-05:00"})
        self.do("assignment.update", targetId="a1", patch={"dueAt": "2027-01-11T04:59:00.000Z"})
        self.send("assignments", [hw(1, dueAt="2027-01-20T23:59:00-05:00")])
        self.assertEqual(self.get("assignments")["a1"]["dueAt"], "2027-01-20T23:59:00-05:00")

    def test_a_feed_using_my_id_changes_nothing_of_mine(self):
        mine = hw(1, title="My own", source="manual", sortOrder=0)
        self.do("assignment.add", assignment=mine)
        for course in ("ME 200", "ME 300"):
            self.send("assignments", [hw(1, course=course), hw(2)])
        self.assertEqual(self.get("assignments")["a1"], mine)

    def test_the_newest_usage_replaces_the_old(self):
        for used, resets in ((42, AT), (0, None)):  # null: no window running
            sent = {"windows": [{"kind": "five_hour", "percentUsed": used, "resetsAt": resets}, {"kind": "seven_day", "percentUsed": 34.5, "resetsAt": AT}], "updatedAt": AT, "source": "claude"}
            self.assertEqual(self.http.post("/api/ingest/usage", json=sent).status_code, 200)
            self.assertEqual(self.http.get("/api/snapshot").json()["usage"], sent)

    def test_what_could_never_be_loaded_again_is_refused(self):
        post = lambda url, raw: self.http.post(url, content=raw, headers={"content-type": "application/json"}).status_code
        half = json.dumps([{**hw(1), "title": "Essay \ud83d"}])
        self.assertEqual(post("/api/ingest/assignments", half), 422)
        self.assertEqual(post("/api/ingest/usage", '{"windows":[{"kind":"five_hour","percentUsed":NaN,"resetsAt":"%s"}],"updatedAt":"%s","source":"mock"}' % (AT, AT)), 422)
        self.assertEqual(post("/api/mutations", "[" * 100_000), 422)
        self.assertEqual(self.http.get("/api/snapshot").status_code, 200)

    def test_no_empty_title_or_course_from_me(self):
        for type_, payload in (("assignment.update", {"targetId": "a1", "patch": {"title": ""}}), ("assignment.update", {"targetId": "a1", "patch": {"course": ""}}), ("exam.update", {"targetId": "e1", "patch": {}}), ("exam.update", {"targetId": "e1", "patch": {"status": "completed"}})):
            r = self.http.post("/api/mutations", json=[{"mid": "bad", "at": AT, "type": type_, **payload}])
            self.assertEqual(r.status_code, 422, type_)

    def test_dropped_untouched_goes_and_can_return(self):
        self.send("events", [ev(1), ev(2)])
        self.send("events", [ev(2)])
        self.assertEqual(set(self.get()), {"e2"})
        self.send("events", [ev(1), ev(2)])
        self.assertEqual(set(self.get()), {"e1", "e2"})

    def test_dropped_but_changed_stays(self):
        self.send("events", [ev(1), ev(2)])
        self.edit(1, notes="mine")
        self.send("assignments", [hw(1), hw(2)])
        self.do("assignment.setStatus", targetId="a1", status="completed")
        for _ in range(2):
            self.send("events", [ev(2)])
            self.send("assignments", [hw(2)])
        self.assertEqual(self.get()["e1"]["notes"], "mine")
        self.assertEqual(self.get("assignments")["a1"]["status"], "completed")

    def test_change_that_arrives_after_the_feed_dropped_it(self):
        self.send("events", [ev(1), ev(2), ev(3)])
        self.send("events", [ev(3)])
        self.edit(1, title="Mine")
        self.do("event.delete", targetId="e2")
        self.assertEqual(self.get()["e1"]["title"], "Mine")
        self.send("events", [ev(2), ev(3)])
        self.assertEqual(set(self.get()), {"e1", "e3"})

    def test_same_import_twice(self):
        for kind, items in (("events", [ev(1), ev(2)]), ("assignments", [hw(1), hw(2)])):
            self.send(kind, items)
        self.edit(1, title="Mine")
        self.do("assignment.reorder", ids=["a2", "a1"])
        before = self.get(), self.get("assignments")
        for kind, items in (("events", [ev(1), ev(2)]), ("assignments", [hw(1), hw(2)])):
            self.send(kind, items)
        self.assertEqual((self.get(), self.get("assignments")), before)

    def test_empty_or_broken_changes_nothing(self):
        self.send("events", [ev(n) for n in range(10)])
        before = self.stored()
        self.send("events", [], 409)
        self.send("events", [], 409, "?force=true")
        self.send("events", [ev(1), {"id": "e2"}], 422)
        self.send("events", [ev(1), ev(1, title="twice")], 422)
        self.send("events", {"events": []}, 422)
        self.assertEqual(self.http.post("/api/ingest/events", content='[{"id": "e1", "ti').status_code, 422)
        self.send("events", [ev(1), ev(2)], 409)
        self.assertEqual(self.stored(), before)
        self.send("events", [ev(1), ev(2)], 200, "?force=true")
        self.assertEqual(set(self.get()), {"e1", "e2"})

    def test_sources_never_touch_each_others_items(self):
        self.send("events", [ev(1), ev(2)])
        work = {"id": "c1", "name": "Work", "color": "#445566", "source": "icloud"}
        self.send("calendars", [work], query="?source=work")
        self.assertEqual(self.send("events", [ev(1, title="Shift"), ev(2, calendarId="cal-personal")], query="?source=work"), {"imported": "events", "count": 2, "added": 2, "removed": 0})
        got = self.get()
        self.assertEqual((got["work:e1"]["title"], got["work:e1"]["calendarId"], got["work:e2"]["calendarId"], got["e1"]["title"]), ("Shift", "work:c1", "cal-personal", "Class 1"))
        self.assertEqual(self.send("events", [ev(3)], query="?source=work")["removed"], 2)
        self.send("events", [ev(2)])
        self.assertEqual(set(self.get()), {"e2", "work:e3"})
        self.send("calendars", [work])
        self.assertIn("work:c1", self.get("calendars"))

    def test_the_guards_count_one_source(self):
        self.send("exams", [], query="?source=work")
        self.send("assignments", [hw(n) for n in range(9)])
        self.send("assignments", [], query="?source=work")  # nothing of its own there yet
        self.send("assignments", [hw(1)], query="?source=work")
        self.send("assignments", [], 409, "?source=work")
        self.send("assignments", [hw(2)], query="?source=work")  # one gone, not nine

    def test_a_source_name_and_a_taken_id(self):
        for bad in ("-x", "Work", "a:b", "a" * 33, ""):
            self.send("events", [ev(1)], 422, f"?source={bad}")
        self.send("events", [ev(1)], query="?source=work")
        self.send("events", [ev(1, id="work:e1")], 409)

    def test_my_order_holds_for_every_source(self):
        self.send("assignments", [hw(1), hw(2)])
        self.send("assignments", [hw(1, sortOrder=3)], query="?source=b")
        self.do("assignment.reorder", ids=["a2", "a1", "b:a1"])
        self.send("assignments", [hw(1, sortOrder=3), hw(5, sortOrder=0)], query="?source=b")
        self.assertEqual(self.order(), ["a2", "a1", "b:a1", "b:a5"])

    def test_cal_personal_is_never_the_feeds(self):
        self.send("calendars", list(self.get("calendars").values()))
        self.send("calendars", [c for c in self.get("calendars").values() if c["id"] == "c1"])
        self.assertIn("cal-personal", self.get("calendars"))
        self.assertNotIn("cal-personal", self.stored()["feed"]["import"]["calendars"])

    def test_an_empty_first_import_is_fine(self):
        self.send("events", [])

    def test_my_order(self):
        due = lambda d: f"2026-11-0{d}T23:59:00-05:00"
        self.send("assignments", [hw(1, dueAt=due(7)), hw(2, dueAt=due(6)), hw(3)])
        self.assertEqual(self.order(), ["a3", "a2", "a1"])  # not reordered by me: by due date
        self.assertEqual({a["sortOrder"] for a in self.get("assignments").values()}, {0})
        self.do("assignment.reorder", ids=["a2", "a1", "a3"])
        self.send("assignments", [hw(0), hw(1), hw(2), hw(3)])
        self.assertEqual(self.order(), ["a2", "a1", "a3", "a0"])
        self.send("assignments", [hw(0), hw(2), hw(3)])
        self.send("assignments", [hw(0), hw(1), hw(2), hw(3)])
        self.assertEqual(self.order(), ["a2", "a1", "a3", "a0"])  # back in its old place

    def test_my_drag_past_a_hand_made_one(self):
        self.send("assignments", [hw(1)])
        self.do("assignment.add", assignment=hw(9, sortOrder=0, source="manual"))
        self.do("assignment.reorder", ids=["a1", "a9"])  # the imported one stays at 0, as the feed sent it
        self.send("assignments", [hw(1), hw(2, sortOrder=0)])
        self.assertEqual(self.order(), ["a1", "a9", "a2"])

    def test_gone_before_i_ordered_comes_back_at_the_end(self):
        self.send("assignments", [hw(1), hw(2), hw(3)])
        self.send("assignments", [hw(2), hw(3)])
        self.do("assignment.reorder", ids=["a3", "a2"])
        self.send("assignments", [hw(1), hw(2), hw(3)])
        self.assertEqual(self.order(), ["a3", "a2", "a1"])

    def test_my_order_when_little_is_left(self):
        self.send("assignments", [hw(1, sortOrder=0), hw(2, sortOrder=1)])
        self.do("assignment.reorder", ids=["a2", "a1"])
        self.send("assignments", [hw(2, sortOrder=0)])
        self.send("assignments", [hw(1, sortOrder=0), hw(2, sortOrder=1)])
        self.assertEqual(self.order(), ["a2", "a1"])

    def test_my_order_arrives_while_an_item_is_gone(self):
        self.send("assignments", [hw(1, sortOrder=0), hw(2, sortOrder=1), hw(3, sortOrder=2)])
        self.send("assignments", [hw(1, sortOrder=0), hw(2, sortOrder=1)])
        self.do("assignment.reorder", ids=["a2", "a3", "a1"])
        self.send("assignments", [hw(1, sortOrder=0), hw(2, sortOrder=1), hw(3, sortOrder=2)])
        self.assertEqual(self.order(), ["a2", "a3", "a1"])

    def test_undo_that_arrives_after_an_import(self):
        self.send("events", [ev(1), ev(2)])
        self.do("event.delete", targetId="e1")
        self.send("events", [ev(1, title="Newer"), ev(2)])
        self.do("event.add", event=ev(1))
        self.send("events", [ev(1, title="Newest"), ev(2)])
        self.assertEqual(self.get()["e1"]["title"], "Newest")

    def test_late_change_brings_its_calendar_back(self):
        work = {"id": "c2", "name": "Work", "color": "#445566", "source": "icloud"}
        self.send("calendars", [*self.get("calendars").values(), work])
        self.send("events", [ev(1, calendarId="c2"), ev(2)])
        self.send("events", [ev(2)])
        self.send("calendars", [c for c in self.get("calendars").values() if c["id"] == "c1"])
        self.assertEqual(set(self.get("calendars")), {"c1", "cal-personal"})
        self.edit(1, title="Mine")
        self.assertEqual(set(self.get("calendars")), {"c1", "c2", "cal-personal"})

    def test_done_and_when_go_together(self):
        self.send("assignments", [hw(1)])
        self.do("assignment.setStatus", targetId="a1", status="completed")
        self.send("assignments", [hw(1, status="completed", completedAt="2026-11-01T00:00:00Z")])
        self.send("assignments", [hw(1, title="New title")])
        a = self.get("assignments")["a1"]
        self.assertEqual((a["status"], a["completedAt"], a["title"]), ("completed", AT, "New title"))

    def test_calendar_in_use_stays(self):
        self.send("events", [ev(1)])
        self.edit(1, notes="mine")
        self.send("calendars", [{"id": "c2", "name": "Work", "color": "#445566", "source": "icloud"}])
        self.assertEqual(set(self.get("calendars")), {"c1", "c2", "cal-personal"})

    def test_planned_stays_until_it_leaves_the_plan(self):
        self.send("assignments", [hw(n) for n in range(6)])
        self.do("plan.put", ref="assignment:a5", day="2026-11-03", before=None)
        self.send("assignments", [hw(n) for n in range(5)])
        self.assertIn("a5", [a["id"] for a in self.http.get("/api/snapshot").json()["assignments"]])
        self.do("plan.remove", ref="assignment:a5")
        self.send("assignments", [hw(n) for n in range(5)])
        self.assertNotIn("a5", [a["id"] for a in self.http.get("/api/snapshot").json()["assignments"]])
        self.do("plan.put", ref="assignment:a5", day="2026-11-03", before=None)  # planned offline, before the feed dropped it
        self.assertIn("a5", [a["id"] for a in self.http.get("/api/snapshot").json()["assignments"]])


class CompressedTest(unittest.TestCase):
    def test_the_apps_files_and_nothing_else(self):
        with tempfile.TemporaryDirectory() as built:
            Path(built, "assets").mkdir()
            for f in ("index.html", "assets/a.js", "assets/a.css", "assets/a.woff2"):
                Path(built, f).write_text("the same words again " * 200)
            page = FastAPI()
            page.add_api_route("/api/snapshot", lambda: {"secret": "the same words again " * 200})
            page.add_api_route("/api/assets/", lambda: "the same words again " * 200)
            page.frontend("/", directory=built, fallback=None)
            page.add_middleware(api.Compressed)
            http = TestClient(page)
            how = lambda path, takes="gzip, br": http.get(path, headers={"accept-encoding": takes}).headers.get("content-encoding")
            self.assertEqual([how(f"/assets/a.{kind}") for kind in ("js", "css", "woff2")], ["gzip", "gzip", None])
            self.assertEqual([how(path) for path in ("/", "/index.html", "/api/snapshot", "/api/assets/")], [None] * 4)
            self.assertIsNone(how("/assets/a.js", "identity"))  # a browser that can't
            self.assertEqual(http.get("/assets/a.js").text, "the same words again " * 200)
        self.assertIn(api.Compressed, [m.cls for m in api.app.user_middleware])


@unittest.skipUnless(api.DIST.is_dir(), "the app isn't built")
class PageTest(unittest.TestCase):
    def test_the_app_and_the_api_share_one_address(self):
        http = TestClient(api.app, base_url="http://localhost")
        page = http.get("/")
        self.assertIn('<div id="root">', page.text)
        self.assertEqual(page.headers["cache-control"], "no-cache")
        script = page.text.split('src="/assets/')[1].split('"')[0]
        self.assertIn("immutable", http.get(f"/assets/{script}").headers["cache-control"])
        self.assertEqual([http.get(at).headers.get("content-encoding") for at in (f"/assets/{script}", "/")], ["gzip", None])
        for missing in ("/assets/gone.js", "/%2e%2e/%2e%2e/api/app.py"):
            r = http.get(missing, headers={"accept": "text/html"})
            self.assertEqual((r.status_code, "immutable" in r.headers.get("cache-control", "")), (404, False), missing)
        for unknown in ("/api/nope", "/../api/app.py"):  # a stranger isn't told what there is
            self.assertEqual(http.get(unknown, headers={"accept": "text/html"}).status_code, 401, unknown)


if __name__ == "__main__":
    unittest.main()
