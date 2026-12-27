"""python -m unittest (in api/). Who may ask, tried from outside with made-up people. Temporary state folder, never data/."""
import sqlite3
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import app as api
import login
import store
from test_app import todo

GOOD, OTHER = "correct horse battery", "another long password"


class LoginTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        store.DATA_DIR = Path(self.dir.name) / "data"
        login.tries = login.Tries()

    def browser(self, tag=None):
        c = TestClient(api.app, base_url="https://localhost")
        if tag:
            c.headers["X-Dashboard-User"] = tag
        return c

    def token(self, link=None):
        return (link or login.invite()[0]).split("=", 1)[1]

    def join(self, username, password=GOOD):
        """A new account in a browser of its own, ready to use."""
        c = self.browser()
        r = c.post("/api/links/use", json={"token": self.token(), "username": username, "password": password})
        self.assertEqual(r.status_code, 200, r.text)
        c.headers["X-Dashboard-User"] = r.json()["user"]["id"]
        return c

    def sign_in(self, username, password=GOOD, c=None):
        c = c or self.browser()
        r = c.post("/api/session", json={"username": username, "password": password})
        if r.status_code == 200:
            c.headers["X-Dashboard-User"] = r.json()["user"]["id"]
        return c, r

    def sql(self, text, *args):
        with store.db() as con:
            return con.execute(text, args).fetchall()

    def closed_routes(self):
        """Every route the app has that isn't marked open, with its parameters filled in."""
        def walk(routes):
            for r in routes:
                if hasattr(r, "endpoint") and hasattr(r, "methods"):
                    yield r
                yield from walk(getattr(getattr(r, "original_router", None), "routes", None) or [])
        seen = {(m, r.path): r for r in walk(api.app.routes) for m in r.methods if m != "HEAD"}
        for (method, path), r in sorted(seen.items()):
            if path.startswith("/api/") and not getattr(r.endpoint, "open_to_all", False):
                yield method, path.replace("{kind}", "usage").replace("{id}", "1")

    # --- the door ---

    def test_nothing_answers_a_stranger(self):
        alex = self.join("alex")
        ended = self.browser(alex.headers["X-Dashboard-User"])
        ended.cookies = dict(alex.cookies)
        made_up = self.browser(alex.headers["X-Dashboard-User"])
        made_up.cookies = {login.COOKIE: "x" * 43}
        alex.delete("/api/session")
        closed = list(self.closed_routes())
        self.assertGreaterEqual({p for _, p in closed}, {"/api/snapshot", "/api/profile", "/api/prefs", "/api/mutations", "/api/ingest/usage"})
        for name, c in {"no cookie": self.browser(), "ended": ended, "made up": made_up}.items():
            for method, path in closed:
                self.assertEqual(c.request(method, path, json=[]).status_code, 401, (name, method, path))
        for path in ("/docs", "/redoc", "/openapi.json", "/api/nothing"):
            self.assertIn(self.browser().get(path).status_code, (401, 404), path)

    def test_the_open_routes_are_these(self):
        def walk(routes):
            for r in routes:
                yield r
                yield from walk(getattr(getattr(r, "original_router", None), "routes", None) or [])
        is_open = {(m, r.path) for r in walk(api.app.routes) if getattr(getattr(r, "endpoint", None), "open_to_all", False) for m in r.methods if m != "HEAD"}
        self.assertEqual(is_open, OPEN)

    def test_two_people_never_mix(self):
        alex, sam = self.join("alex"), self.join("sam")
        alex.post("/api/mutations", json=[todo(1)])
        self.assertEqual([len(c.get("/api/snapshot").json()["todos"]) for c in (alex, sam)], [1, 0])
        # Alex's page is still open, and Sam signs in in the same browser.
        page = alex.headers["X-Dashboard-User"]
        self.sign_in("sam", c=alex)
        alex.headers["X-Dashboard-User"] = page
        self.assertEqual(alex.post("/api/mutations", json=[todo(2)]).status_code, 409)
        del alex.headers["X-Dashboard-User"]
        self.assertEqual(alex.get("/api/snapshot").status_code, 409)
        self.assertEqual(sam.get("/api/snapshot").json()["todos"], [])

    # --- signing in ---

    def test_signing_in(self):
        self.join("Alex")
        for name in ("alex", "ALEX", " Alex "):
            c, r = self.sign_in(name)
            self.assertEqual((r.status_code, r.json()["user"]["username"]), (200, "Alex"))
        self.assertEqual(c.get("/api/snapshot").status_code, 200)
        cookie = r.headers["set-cookie"].lower()
        for part in ("__host-dashboard=", "secure", "httponly", "samesite=strict", "path=/", f"max-age={30 * 86400}"):
            self.assertIn(part, cookie)
        self.assertNotIn("domain", cookie)
        self.assertEqual(r.headers["cache-control"], "no-store")
        c.delete("/api/session")
        self.assertEqual(c.get("/api/snapshot").status_code, 401)

    def test_a_wrong_name_and_a_wrong_password_look_the_same(self):
        self.join("alex")
        a, b = self.sign_in("alex", OTHER)[1], self.sign_in("nobody", OTHER)[1]
        self.assertEqual((a.status_code, a.json()), (401, b.json()))
        self.assertEqual(b.status_code, 401)
        with mock.patch.object(login, "hasher", wraps=login.hasher) as hasher:
            self.sign_in("nobody", OTHER)
            self.assertEqual(hasher.verify.call_count, 1)  # as much work as for a real name

    def test_the_waits(self):
        self.join("alex")
        for name in ("alex", "nobody"):
            self.assertEqual([self.sign_in(name, OTHER)[1].status_code for _ in range(6)], [401] * 5 + [429])
            r = self.sign_in(name, GOOD)[1]
            self.assertEqual(r.status_code, 429)  # also with the right one
            self.assertTrue(0 < r.json()["wait"] <= 30 and r.headers["retry-after"] == str(r.json()["wait"]))
        clock = mock.patch.object(login.time, "monotonic", return_value=time.monotonic() + 31)
        with clock:
            self.assertEqual(self.sign_in("alex")[1].status_code, 200)

    def test_the_waits_grow_and_end(self):
        t, now, waits = login.Tries(), 1000.0, []
        with mock.patch.object(login.time, "monotonic", side_effect=lambda: now):
            for _ in range(12):
                try:
                    t.start("alex")
                except login.Wait as w:
                    waits.append(w.seconds)
                    now += w.seconds
                    t.start("alex")
        self.assertEqual(waits, [30, 60, 120, 240, 480, 900, 900])

    def test_many_at_once_gain_nothing(self):
        self.join("alex")
        checked = mock.Mock(side_effect=lambda *_: False)
        with mock.patch.object(login, "fits", checked), ThreadPoolExecutor(20) as pool:
            codes = list(pool.map(lambda _: self.sign_in("alex", OTHER)[1].status_code, range(60)))
        self.assertEqual((codes.count(401), codes.count(429), checked.call_count), (5, 55, 5))

    def test_too_many_hashes_are_sent_away(self):
        for _ in range(4):
            login.seats.acquire()
        try:
            self.assertEqual(self.sign_in("alex")[1].status_code, 429)
        finally:
            for _ in range(4):
                login.seats.release()

    def test_a_password_never_comes_back(self):
        c = self.browser()
        for body in ({"username": "alex", "password": GOOD, "extra": GOOD}, {"username": 5, "password": GOOD}, {"password": GOOD}):
            r = c.post("/api/session", json=body)
            self.assertEqual(r.status_code, 422)
            self.assertNotIn(GOOD, r.text)
            self.assertIsInstance(r.json()["detail"][0], str)

    # --- sessions ---

    def test_a_session_ends_when_unused(self):
        alex = self.join("alex")
        real = time.time()
        with mock.patch.object(login.time, "time", side_effect=lambda: real + 29 * 86400):
            r = alex.get("/api/snapshot")
            self.assertEqual(r.status_code, 200)
            self.assertIn("max-age", r.headers["set-cookie"].lower())  # used: it starts counting again
        with mock.patch.object(login.time, "time", side_effect=lambda: real + 58 * 86400):
            self.assertEqual(alex.get("/api/snapshot").status_code, 200)
        with mock.patch.object(login.time, "time", side_effect=lambda: real + 88 * 86400):
            self.assertEqual(alex.get("/api/snapshot").status_code, 401)
        self.assertNotIn("set-cookie", self.join("sam").get("/api/snapshot").headers)

    def test_a_new_password_signs_out_the_others(self):
        alex = self.join("alex")
        c = self.browser()
        r = c.post("/api/links/use", json={"token": self.token(login.reset("alex")), "password": OTHER})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(alex.get("/api/snapshot").status_code, 401)
        self.assertEqual([self.sign_in("alex", p)[1].status_code for p in (GOOD, OTHER)], [401, 200])

    # --- links ---

    def test_a_link_works_once(self):
        t = self.token()
        body = {"token": t, "username": "alex", "password": GOOD}
        for bad in ({"username": "a b"}, {"username": ""}, {"password": "too short"}, {"password": "x" * 257}):
            self.assertEqual(self.browser().post("/api/links/use", json={**body, **bad}).status_code, 422)
        with ThreadPoolExecutor(3) as pool:
            codes = list(pool.map(lambda n: self.browser().post("/api/links/use", json={**body, "username": f"alex{n}"}).status_code, range(3)))
        self.assertEqual(sorted(codes), [200, 410, 410])
        self.assertEqual(self.sql("SELECT count(*) FROM users"), [(1,)])
        for bad in (t, t[:-1] + "x", "nonsense"):
            self.assertEqual(self.browser().post("/api/links/look", json={"token": bad}).status_code, 410)

    def test_a_link_ends(self):
        self.join("alex")
        real = time.time()
        for link, lasts in ((login.invite()[0], login.INVITE), (login.reset("alex"), login.RESET)):
            with mock.patch.object(login.time, "time", side_effect=lambda: real + lasts + 5):
                self.assertEqual(self.browser().post("/api/links/use", json={"token": self.token(link), "username": "sam", "password": GOOD}).status_code, 410)

    def test_a_taken_name_keeps_the_link(self):
        self.join("alex")
        t = self.token()
        self.assertEqual(self.browser().post("/api/links/use", json={"token": t, "username": "ALEX", "password": OTHER}).status_code, 409)
        self.assertEqual(self.browser().post("/api/links/use", json={"token": t, "username": "sam", "password": GOOD}).status_code, 200)
        self.assertEqual(self.sql("SELECT count(*) FROM users"), [(2,)])
        self.assertEqual(self.sign_in("alex")[1].status_code, 200)

    def test_the_first_account_takes_over_the_data(self):
        user = store.add_user()
        st = store.load(user)
        st["snapshot"]["todos"] = [todo(1)["todo"]]
        store.save(user, st)
        (first, takes), (second, takes2) = login.invite(), login.invite()
        self.assertEqual((takes, takes2), (True, True))
        self.assertEqual(self.browser().post("/api/links/look", json={"token": self.token(first)}).status_code, 410)  # only one at a time
        c = self.browser()
        me = c.post("/api/links/use", json={"token": self.token(second), "username": "alex", "password": GOOD}).json()["user"]
        self.assertTrue(me["first"])
        c.headers["X-Dashboard-User"] = me["id"]
        self.assertEqual(len(c.get("/api/snapshot").json()["todos"]), 1)
        self.assertFalse(login.invite()[1])
        self.assertEqual(self.join("sam").get("/api/snapshot").json()["todos"], [])

    def test_nobody_can_make_the_first_account_without_a_link(self):
        c = self.browser()
        self.assertEqual(c.get("/api/session").json()["accounts"], False)
        self.assertEqual(self.sql("SELECT count(*) FROM users"), [(0,)])
        self.assertEqual(c.get("/api/snapshot").status_code, 401)

    # --- the rest ---

    def test_no_secret_is_kept(self):
        link = login.invite()[0]
        c = self.browser()
        c.post("/api/links/use", json={"token": self.token(link), "username": "alex", "password": GOOD})
        waiting = self.token(login.reset("alex"))
        with closing(sqlite3.connect(store.path())) as con:
            dump = "\n".join(con.iterdump())
        for secret in (GOOD, self.token(link), waiting, c.cookies[login.COOKIE]):
            self.assertNotIn(secret, dump)
        self.assertIn("$argon2id$", dump)

    def test_other_websites_get_nowhere(self):
        self.join("alex")
        c = self.browser()
        for headers in ({"origin": "https://example.com"}, {"sec-fetch-site": "cross-site"}):
            self.assertEqual(c.post("/api/session", json={"username": "alex", "password": GOOD}, headers=headers).status_code, 403)
        r = c.get("/api/session")
        self.assertIn("frame-ancestors 'none'", r.headers["content-security-policy"])
        self.assertEqual(c.get("/api/session", headers={"host": "example.com"}).status_code, 400)

    def test_the_upgrade_keeps_everything(self):
        store.add_user()
        store.add_user()
        with closing(sqlite3.connect(store.path())) as con:  # back to layout 3
            con.executescript("DROP INDEX usernames; " + "".join(f"DROP TABLE {t}; " for t in ("sessions", "links", "keys", "passkeys")) + "".join(f"ALTER TABLE users DROP COLUMN {c}; " for c in ("username", "tag", "session_days")) + "UPDATE users SET name = 'Alex', prefs = '{\"a\": 1}' WHERE id = 1; PRAGMA user_version = 3;")
            before = {t: con.execute(f"SELECT * FROM {t}").fetchall() for t in ("users", "items", "plan", "changes")}
        with store.db() as con:
            after = {t: con.execute(f"SELECT * FROM {t}").fetchall() for t in before}
            tags = [t for (t,) in con.execute("SELECT tag FROM users")]
        self.assertEqual({t: [r[:len(before[t][0])] for r in rows] if rows else [] for t, rows in after.items()}, before)
        self.assertEqual(len(set(tags)), 2)
        self.assertTrue(login.invite()[1])


OPEN = {("GET", "/api/health"), ("GET", "/api/session"), ("POST", "/api/session"), ("DELETE", "/api/session"), ("POST", "/api/links/look"), ("POST", "/api/links/use")}

if __name__ == "__main__":
    unittest.main()
