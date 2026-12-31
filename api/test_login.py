"""python -m unittest (in api/). Who may ask, tried from outside with made-up people. Temporary state folder, never data/.
The passkey device and the mail server are made up too, and run on this machine."""
import base64
import email
import email.policy
import hashlib
import io
import ipaddress
import json
import logging
import os
import re
import socketserver
import sqlite3
import ssl
import struct
import tempfile
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, contextmanager, redirect_stderr, redirect_stdout
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

import cbor2
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

import app as api
import login
import mail
import passkeys
import store
from test_app import todo

GOOD, OTHER = "correct horse battery", "another long password"
PAGE = "https://dash.example.com"  # DASHBOARD_URL in these tests
ADDRESS = "alex@example.com"


def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


class Device:
    """A passkey device with one passkey, answering as a browser would."""

    def __init__(self):
        self.key, self.id, self.count, self.user = ec.generate_private_key(ec.SECP256R1()), os.urandom(32), 0, None

    def client_data(self, kind, options, origin):
        return json.dumps({"type": kind, "challenge": options["challenge"], "origin": origin}).encode()

    def auth_data(self, rp, flags):
        return hashlib.sha256(rp.encode()).digest() + bytes([flags]) + struct.pack(">I", self.count)

    def credential(self, **response):
        return {"id": b64(self.id), "rawId": b64(self.id), "type": "public-key", "response": {k: b64(v) if isinstance(v, bytes) else v for k, v in response.items()}}

    def make(self, options, origin=PAGE, checked=True):
        self.user = options["user"]["id"]
        n = self.key.public_key().public_numbers()
        public = cbor2.dumps({1: 2, 3: -7, -1: 1, -2: n.x.to_bytes(32, "big"), -3: n.y.to_bytes(32, "big")})
        data = self.auth_data(options["rp"]["id"], 0x41 | (4 if checked else 0)) + bytes(16) + struct.pack(">H", len(self.id)) + self.id + public
        return self.credential(clientDataJSON=self.client_data("webauthn.create", options, origin), attestationObject=cbor2.dumps({"fmt": "none", "attStmt": {}, "authData": data}))

    def get(self, options, origin=PAGE, checked=True, count=None, user=None):
        self.count = self.count + 1 if count is None else count
        client = self.client_data("webauthn.get", options, origin)
        data = self.auth_data(options["rpId"], 1 | (4 if checked else 0))
        signature = self.key.sign(data + hashlib.sha256(client).digest(), ec.ECDSA(hashes.SHA256()))
        return self.credential(clientDataJSON=client, authenticatorData=data, signature=signature, userHandle=user or self.user)


def certificate(folder: Path) -> tuple[str, str]:
    """A throwaway certificate for 127.0.0.1, signed by itself."""
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(x509.oid.NameOID.COMMON_NAME, "test mail server")])
    now = datetime.now(timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(now - timedelta(days=1)).not_valid_after(now + timedelta(days=1))
            .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]), False)
            .add_extension(x509.BasicConstraints(ca=True, path_length=None), True)
            .add_extension(x509.KeyUsage(True, False, False, False, False, True, False, False, False), True)
            .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), False)
            .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(key.public_key()), False)
            .sign(key, hashes.SHA256()))
    (folder / "cert.pem").write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    (folder / "key.pem").write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
    return str(folder / "cert.pem"), str(folder / "key.pem")


class MailServer(socketserver.ThreadingTCPServer):
    """Just enough of SMTP. `heard`: every command, and whether it arrived encrypted. `mails`: (recipients, message)."""
    daemon_threads = True

    def __init__(self, files, port=0, from_the_start=False, starttls=True):
        self.tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        self.tls.load_cert_chain(*files)
        self.from_the_start, self.starttls, self.heard, self.mails = from_the_start, starttls, [], []
        super().__init__(("127.0.0.1", port), MailTalk)
        threading.Thread(target=self.serve_forever, args=(0.02,), daemon=True).start()

    def handle_error(self, request, client_address):
        pass  # a client that refuses the certificate hangs up: that is the test


class MailTalk(socketserver.BaseRequestHandler):
    def handle(self):
        server, sock, secure = self.server, self.request, False
        if server.from_the_start:
            sock, secure = server.tls.wrap_socket(sock, server_side=True), True
        lines, to = sock.makefile("rb"), []

        def say(text):
            sock.sendall(f"{text}\r\n".encode())

        say("220 test")
        while line := lines.readline():
            command = line.decode().strip()
            server.heard.append((command, secure))
            word = command.split(" ")[0].upper()
            if word == "EHLO":
                say("250-test" + ("\r\n250-STARTTLS" if server.starttls and not secure else "") + "\r\n250 AUTH PLAIN")
            elif word == "STARTTLS" and server.starttls:
                say("220 go")
                sock, secure = server.tls.wrap_socket(sock, server_side=True), True
                lines = sock.makefile("rb")
            elif word == "AUTH":
                say("235 ok")
            elif word == "RCPT":
                to.append(command.split("<")[1].split(">")[0])
                say("250 ok")
            elif word == "DATA":
                say("354 go")
                body = b""
                while (part := lines.readline()) not in (b".\r\n", b""):
                    body += part[1:] if part.startswith(b".") else part
                server.mails.append((to, email.message_from_bytes(body, policy=email.policy.default)))
                to = []
                say("250 ok")
            elif word == "QUIT":
                say("221 bye")
                return
            else:
                say("250 ok" if word in ("MAIL", "RSET", "NOOP") else "502 no")


class LoginTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        store.DATA_DIR = Path(self.dir.name) / "data"
        store.worked.clear()
        login.tries = login.Tries()
        login.mailed.clear()
        every = mock.patch.object(login, "CONFIRM_EVERY", 0)  # has a test of its own
        every.start()
        self.addCleanup(every.stop)
        passkeys.signing.used.clear()
        for challenges in (passkeys.making, passkeys.confirming):
            challenges.of.clear()  # not made anew: that the three are apart is under test
        for patch in (mock.patch.object(login, "URL", PAGE), mock.patch.dict(os.environ)):
            patch.start()
            self.addCleanup(patch.stop)
        for name in [n for n in os.environ if n.startswith("SMTP_")]:
            del os.environ[name]  # no real mail server, whatever this machine has set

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

    def account(self, c):
        r = c.get("/api/account")
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def key(self, c, may="usage", name="a script", password=GOOD):
        r = c.post("/api/keys", json={"password": password, "name": name, "may": may})
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def with_key(self, token):
        c = self.browser()
        c.headers["Authorization"] = f"Bearer {token}"
        return c

    def add_passkey(self, c, device=None, name="laptop", password=GOOD):
        device = device or Device()
        asked = c.post("/api/passkeys/new", json={"password": password}).json()
        r = c.post("/api/passkeys", json={"id": asked["id"], "credential": device.make(asked["options"]), "name": name})
        self.assertEqual(r.status_code, 200, r.text)
        return device

    def use_passkey(self, device, c=None, **how):
        c = c or self.browser()
        asked = c.post("/api/passkeys/ask").json()
        return c.post("/api/passkeys/sign-in", json={"id": asked["id"], "credential": device.get(asked["options"], **how)})

    def answer(self, c, device, **how):
        """This person's passkey's answer to a confirmation, as a change sends it instead of the password."""
        asked = c.post("/api/passkeys/confirm")
        self.assertEqual(asked.status_code, 200, asked.text)
        return {"id": asked.json()["id"], "credential": device.get(asked.json()["options"], **how)}

    def make_a_key(self, c, passkey, **more):
        return c.post("/api/keys", json={"name": "x", "may": "import", "passkey": passkey, **more})

    def mail_server(self, trusted=True, port=0, **how):
        """Turns email on, pointed at a made-up server."""
        files = certificate(Path(self.dir.name))
        server = MailServer(files, port=port, from_the_start=port == 465, **how)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        os.environ.update(SMTP_HOST="127.0.0.1", SMTP_PORT=str(server.server_address[1]), SMTP_FROM="Dashboard <dashboard@example.com>")
        if trusted:
            os.environ["SSL_CERT_FILE"] = files[0]
        return server

    def sent(self, server):
        """What has arrived, once everything in the background is done."""
        for thread in list(mail.running):
            thread.join(10)
        return server.mails

    def mailed_token(self, server, kind):
        to, message = self.sent(server)[-1]
        return re.search(rf"{re.escape(PAGE)}/#{kind}=([A-Za-z0-9_-]+)", message.get_content()).group(1)

    def confirmed(self, server, c, address=ADDRESS):
        self.assertEqual(c.put("/api/account/email", json={"password": GOOD, "email": address}).status_code, 200)
        r = self.browser().post("/api/links/use", json={"token": self.mailed_token(server, "email")})
        self.assertEqual((r.status_code, r.json()), (200, {"confirmed": True}))

    def closed_routes(self):
        """Every route the app has that isn't marked open, with its parameters filled in."""
        def walk(routes):
            for r in routes:
                if hasattr(r, "endpoint") and hasattr(r, "methods"):
                    yield r
                yield from walk(getattr(getattr(r, "original_router", None), "routes", None) or [])
        seen = {(m, r.path): r for r in walk(api.app.routes) for m in r.methods or () if m != "HEAD"}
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
        self.assertGreaterEqual({p for _, p in closed}, {"/api/snapshot", "/api/profile", "/api/prefs", "/api/mutations", "/api/ingest/usage",
                                                         "/api/account", "/api/account/password", "/api/account/email", "/api/devices", "/api/devices/1",
                                                         "/api/keys", "/api/keys/1", "/api/passkeys", "/api/passkeys/new", "/api/passkeys/1"})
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
        cookies = [x.lower() for x in r.headers.get_list("set-cookie")]
        self.assertEqual(len(cookies), 2)  # the session and the mark, each with all of it
        for cookie, name, days in zip(cookies, ("__host-dashboard=", "__host-known-"), (30, 400)):
            self.assertTrue(cookie.startswith(name), cookie)
            for part in ("; secure", "; httponly", "; samesite=strict", "; path=/", f"; max-age={days * 86400}"):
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
        # A seat for everyone, so that only the count of tries can stop them.
        with mock.patch.object(login, "hasher") as hasher, mock.patch.object(login, "seats", threading.BoundedSemaphore(60)), ThreadPoolExecutor(20) as pool:
            hasher.verify.return_value = False
            codes = list(pool.map(lambda _: self.sign_in("alex", OTHER)[1].status_code, range(60)))
        self.assertEqual((codes.count(401), codes.count(429), hasher.verify.call_count), (5, 55, 5))

    def test_too_many_hashes_are_sent_away(self):
        with self.full(login.seats):
            self.assertEqual(self.sign_in("alex")[1].status_code, 429)

    @contextmanager
    def full(self, *places):
        """As long as others hold every place for checking a password."""
        for p in places:
            for _ in range(4):
                p.acquire()
        try:
            yield
        finally:
            for p in places:
                for _ in range(4):
                    p.release()

    # --- a browser they have signed in on before ---

    def known(self, username, password=GOOD):
        """A browser where this person signed in and out again: all it has left is the mark."""
        c = self.sign_in(username, password)[0]
        self.assertEqual(c.delete("/api/session").status_code, 200)
        self.assertEqual([k.startswith(login.KNOWN) for k in c.cookies], [True])
        return c

    def lock(self, username):
        self.assertEqual([self.sign_in(username, OTHER)[1].status_code for _ in range(6)], [401] * 5 + [429])

    def test_a_stranger_keeps_nobody_from_a_browser_they_know(self):
        self.join("alex")
        c = self.known("alex")
        self.lock("alex")
        with self.full(login.seats):
            self.assertEqual(self.sign_in("alex")[1].status_code, 429)
            self.assertEqual(self.sign_in("alex", c=c)[1].status_code, 200)
        self.assertEqual(self.sign_in("alex")[1].status_code, 429)  # and it gives the stranger no new tries

    def test_the_mark_alone_opens_nothing(self):
        alex = self.join("alex")
        c = self.known("alex")
        c.headers["X-Dashboard-User"] = alex.headers["X-Dashboard-User"]
        self.assertIsNone(c.get("/api/session").json()["user"])
        for method, path in self.closed_routes():
            self.assertEqual(c.request(method, path, json={}).status_code, 401, path)
        self.assertEqual(self.sign_in("alex", OTHER, c)[1].status_code, 401)
        asked = c.post("/api/passkeys/ask").json()
        self.assertEqual(c.post("/api/passkeys/sign-in", json={"id": asked["id"], "credential": {"rawId": "x"}}).status_code, 401)

    def test_a_known_browser_waits_too_and_each_has_its_own_count(self):
        self.join("alex")
        a, b = self.known("alex"), self.known("alex")
        self.assertEqual([self.sign_in("alex", OTHER, a)[1].status_code for _ in range(6)], [401] * 5 + [429])
        self.assertEqual(self.sign_in("alex", GOOD, a)[1].status_code, 429)
        self.assertEqual(self.sign_in("alex", GOOD, b)[1].status_code, 200)
        self.assertEqual(self.sign_in("alex")[1].status_code, 200)

    def test_only_a_real_mark_counts(self):
        alex, sam = self.join("alex"), self.join("sam", OTHER)
        name = login.KNOWN + alex.headers["X-Dashboard-User"]
        old = self.known("alex")
        number, sign = old.cookies[name].split(".")
        self.lock("alex")
        for made_up in (f"{'0' * 16}.{sign}", f"{number}.{'0' * 64}", number, "", ".", sam.cookies[login.KNOWN + sam.headers["X-Dashboard-User"]]):
            c = self.browser()
            c.cookies = {name: made_up}
            self.assertEqual(self.sign_in("alex", GOOD, c)[1].status_code, 429, made_up)
        # A borrowed session gets one mark, however often it asks: no tries without end.
        marks = set()
        for _ in range(3):
            del alex.cookies[name]
            alex.get("/api/session")
            marks.add(alex.cookies[name])
        self.assertEqual(len(marks), 1)
        # A new password ends the old marks; the browser it was changed on gets a new one at once.
        self.assertEqual(alex.put("/api/account/password", json={"password": GOOD, "newPassword": OTHER + "!"}).status_code, 200)
        self.assertEqual(self.sign_in("alex", OTHER + "!", old)[1].status_code, 429)
        alex.delete("/api/session")
        self.assertEqual(self.sign_in("alex", OTHER + "!", alex)[1].status_code, 200)

    def test_a_reset_by_command_works_through_all_of_it(self):
        self.join("alex")
        self.lock("alex")
        with self.full(login.seats):
            r = self.browser().post("/api/links/use", json={"token": self.token(login.reset("alex")), "password": OTHER})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(self.sign_in("alex", OTHER)[1].status_code, 200)

    def test_who_signed_in_before_there_were_marks(self):
        """Their session goes on, the next look at the page brings the mark, and a browser without one signs in as ever."""
        alex = self.join("alex")
        session = alex.cookies[login.COOKIE]
        c = self.browser(alex.headers["X-Dashboard-User"])
        c.cookies = {login.COOKIE: session}
        self.assertEqual(c.get("/api/snapshot").status_code, 200)
        self.assertEqual(c.get("/api/session").json()["user"]["username"], "alex")
        r = c.get("/api/session")
        self.assertEqual(len(r.headers.get_list("set-cookie")), 1)
        flags = r.headers["set-cookie"].lower()
        for flag in ("__host-known-", "secure", "httponly", "samesite=strict", "path=/"):
            self.assertIn(flag, flags)
        with mock.patch.object(login.time, "time", return_value=time.time() + 2 * login.RENEW):  # both, when the session is due too
            self.assertEqual(len(c.get("/api/session").headers.get_list("set-cookie")), 2)
        self.lock("alex")
        c.delete("/api/session")
        self.assertEqual(self.sign_in("alex", GOOD, c)[1].status_code, 200)
        login.tries = login.Tries()
        self.assertEqual(self.sign_in("alex")[1].status_code, 200)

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
                self.assertEqual(self.browser().post("/api/links/look", json={"token": self.token(link)}).status_code, 410)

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

    def test_the_log_has_a_link_until_there_is_an_account(self):
        def start():
            with mock.patch("builtins.print") as said, TestClient(api.app, base_url="https://localhost"):
                return re.findall(r"#invite=(\S+)", " ".join(str(c.args[0]) for c in said.call_args_list))
        (old,), (new,) = start(), start()
        other = self.token()  # made by hand, before anyone has an account
        self.assertEqual(self.browser().post("/api/links/look", json={"token": old}).status_code, 410)
        self.assertEqual(self.browser().post("/api/links/use", json={"token": other, "username": "alex", "password": GOOD}).status_code, 200)
        self.assertEqual(self.browser().post("/api/links/look", json={"token": new}).status_code, 410)  # the log lets nobody else in
        waiting = self.token()
        self.assertEqual(start(), [])
        self.assertEqual(self.browser().post("/api/links/look", json={"token": waiting}).status_code, 200)  # a start leaves other people's links
        for name, code in (("sam", 200), ("kim", 410)):  # and those work once as well
            self.assertEqual(self.browser().post("/api/links/use", json={"token": waiting, "username": name, "password": GOOD}).status_code, code)

    def test_nobody_can_make_the_first_account_without_a_link(self):
        c = self.browser()
        self.assertEqual(c.get("/api/session").json()["accounts"], False)
        self.assertEqual(self.sql("SELECT count(*) FROM users"), [(0,)])
        self.assertEqual(c.get("/api/snapshot").status_code, 401)

    # --- account and devices ---

    def test_the_account(self):
        alex = self.join("alex")
        got = self.account(alex)
        self.assertEqual({k: got[k] for k in ("username", "email", "emailWaiting", "days", "passkeys", "keys")},
                         {"username": "alex", "email": None, "emailWaiting": None, "days": 30, "passkeys": [], "keys": []})
        (device,) = got["devices"]
        self.assertEqual((device["current"], device["days"], device["used"][-1]), (True, 30, "Z"))
        self.assertEqual(set(device), {"id", "name", "made", "used", "days", "current"})

    def test_a_new_time_limit_counts_for_new_devices_only(self):
        alex = self.join("alex")
        for days in (0, 401, "7", 7.5):
            self.assertEqual(alex.patch("/api/account", json={"days": days}).status_code, 422, days)
        self.assertEqual(alex.patch("/api/account", json={}).status_code, 422)
        for days, cookie in ((7, 7), (None, 400)):
            self.assertEqual(alex.patch("/api/account", json={"days": days}).json()["days"], days)
            c, r = self.sign_in("alex")
            self.assertIn(f"max-age={cookie * 86400}", r.headers["set-cookie"].lower())
            self.assertEqual({d["days"] for d in self.account(c)["devices"] if d["current"]}, {days})
        self.assertEqual([d["days"] for d in self.account(alex)["devices"] if d["current"]], [30])

    def test_a_device_gets_a_name_and_a_limit(self):
        alex = self.join("alex")
        other = self.sign_in("alex")[0]
        devices = {d["current"]: d for d in self.account(alex)["devices"]}
        r = alex.patch(f"/api/devices/{devices[False]['id']}", json={"name": " Library PC ", "days": 7})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertNotIn("set-cookie", r.headers)  # not this browser's
        self.assertIn(("Library PC", 7), [(d["name"], d["days"]) for d in r.json()["devices"]])
        for days, cookie in ((90, 90), (None, 400)):
            r = alex.patch(f"/api/devices/{devices[True]['id']}", json={"days": days})
            self.assertIn(f"max-age={cookie * 86400}", r.headers["set-cookie"].lower())  # the cookie must last as long
        for body in ({"name": ""}, {"name": "x" * 65}, {"name": None}, {"days": 0}):
            self.assertEqual(alex.patch(f"/api/devices/{devices[True]['id']}", json=body).status_code, 422, body)
        self.assertEqual(other.get("/api/snapshot").status_code, 200)
        for nothing in ("999", "0", "x", "9" * 40):
            self.assertEqual(alex.patch(f"/api/devices/{nothing}", json={"days": 7}).status_code, 404)
            self.assertEqual(alex.delete(f"/api/devices/{nothing}").status_code, 404)

    def test_an_ended_device_stays_ended(self):
        alex = self.join("alex")
        old = self.sign_in("alex")[0]
        (device,) = [d["id"] for d in self.account(alex)["devices"] if not d["current"]]
        self.sql("UPDATE sessions SET used = used - 31 * 86400 WHERE id = ?", device)
        self.assertEqual([d["current"] for d in self.account(alex)["devices"]], [True])
        self.assertEqual(alex.patch(f"/api/devices/{device}", json={"days": None}).status_code, 404)
        self.assertEqual(old.get("/api/snapshot").status_code, 401)

    def test_a_signed_out_device_is_out_at_once(self):
        alex = self.join("alex")
        others = [self.sign_in("alex")[0] for _ in range(3)]
        mine = {d["id"] for d in self.account(others[0])["devices"] if d["current"]}
        self.assertEqual(alex.delete(f"/api/devices/{mine.pop()}").status_code, 200)
        self.assertEqual([c.get("/api/snapshot").status_code for c in others], [401, 200, 200])
        r = alex.delete("/api/devices")
        self.assertEqual([d["current"] for d in r.json()["devices"]], [True])
        self.assertEqual([c.get("/api/snapshot").status_code for c in (alex, *others)], [200, 401, 401, 401])

    def test_changing_the_password_keeps_only_this_device(self):
        alex = self.join("alex")
        other = self.sign_in("alex")[0]
        body = {"password": OTHER, "newPassword": "a third long password"}
        self.assertEqual(alex.put("/api/account/password", json=body).status_code, 403)
        self.assertEqual(alex.put("/api/account/password", json={"password": GOOD, "newPassword": "short"}).status_code, 422)
        self.assertEqual(alex.put("/api/account/password", json={"password": GOOD, "newPassword": OTHER}).status_code, 200)
        self.assertEqual([c.get("/api/snapshot").status_code for c in (alex, other)], [200, 401])
        self.assertEqual([self.sign_in("alex", p)[1].status_code for p in (GOOD, OTHER)], [401, 200])

    def test_asking_the_password_again_has_the_same_waits(self):
        alex = self.join("alex")
        asks = [("PUT", "/api/account/password", {"newPassword": OTHER}), ("PUT", "/api/account/email", {"email": None}),
                ("POST", "/api/keys", {"name": "x", "may": "usage"}), ("POST", "/api/passkeys/new", {})]
        for method, path, body in asks:
            self.assertEqual(alex.request(method, path, json=body).status_code, 422, path)
            self.assertEqual(alex.request(method, path, json={**body, "password": OTHER}).status_code, 403, path)
        self.assertEqual(alex.post("/api/passkeys/new", json={"password": OTHER}).status_code, 403)
        for method, path, body in asks:
            r = alex.request(method, path, json={**body, "password": GOOD})
            self.assertEqual((r.status_code, "wait" in r.json()), (429, True), path)

    def test_signed_out_while_the_password_was_checked_adds_no_way_in(self):
        alex = self.join("alex")
        real = login.fits

        def meanwhile(*args):
            self.sql("DELETE FROM sessions")
            return real(*args)

        with mock.patch.object(login, "fits", meanwhile):
            r = alex.post("/api/keys", json={"password": GOOD, "name": "x", "may": "import"})
        self.assertEqual(r.status_code, 401)
        self.assertEqual(self.sql("SELECT count(*) FROM keys"), [(0,)])

    # --- Sam against Alex ---

    def test_sam_gets_nowhere_with_alexs_ids(self):
        alex, sam = self.join("alex"), self.join("sam")
        alex.post("/api/mutations", json=[todo(1)])
        self.key(alex)
        self.add_passkey(alex)
        [(user,)] = self.sql("SELECT id FROM users WHERE username = 'alex'")
        st = store.load(user)
        st["snapshot"]["emails"].append({"id": "e1", "from": "Dr. Lee", "subject": "Lab", "receivedAt": "2026-11-01T08:00:00Z", "need": "Answer", "dueAt": None, "status": "todo", "completedAt": None, "snoozedUntil": None, "source": "manual"})
        store.save(user, st)
        before = self.account(alex), alex.get("/api/snapshot").json()
        ids = {"/api/devices/{id}": before[0]["devices"][0]["id"], "/api/keys/{id}": before[0]["keys"][0]["id"], "/api/passkeys/{id}": before[0]["passkeys"][0]["id"], "/api/emails/{id}": "e1"}
        with_id = {(m, p.replace("1", "{id}")) for m, p in self.closed_routes() if p.endswith("/1")}
        self.assertEqual(with_id, {("PATCH", "/api/devices/{id}"), ("DELETE", "/api/devices/{id}"), ("PATCH", "/api/keys/{id}"), ("DELETE", "/api/keys/{id}"), ("DELETE", "/api/passkeys/{id}"), ("GET", "/api/emails/{id}")})
        for method, path in sorted(with_id):
            body = {"read": False, "emails": False} if (method, path) == ("PATCH", "/api/keys/{id}") else {"name": "Sam's", "days": 1}
            r = sam.request(method, path.replace("{id}", str(ids[path])), json=body)
            self.assertEqual(r.status_code, 404, (method, path))
        self.assertEqual(sam.put("/api/emails/e1/draft", json={"draft": "Sam's"}).status_code, 404)
        self.assertEqual(sam.delete("/api/devices").status_code, 200)
        sam.patch("/api/account", json={"days": 1})
        self.assertEqual((self.account(alex), alex.get("/api/snapshot").json()), before)
        self.assertEqual((self.account(sam)["keys"], self.account(sam)["passkeys"]), ([], []))

    # --- keys ---

    def test_a_key_is_shown_once_and_does_one_job(self):
        alex = self.join("alex")
        made = self.key(alex)
        token = made["key"]
        self.assertTrue(token.startswith("sd_") and len(token) > 40)
        self.assertEqual([(k["name"], k["may"], k["used"]) for k in made["keys"]], [("a script", "usage", None)])
        self.assertNotIn("key", self.account(alex))
        usage = {"windows": [], "updatedAt": "2026-11-04T15:30:00Z", "source": "claude"}
        self.assertEqual(self.with_key(token).post("/api/ingest/usage", json=usage).status_code, 200)
        self.assertEqual(alex.get("/api/snapshot").json()["usage"], usage)
        self.assertIsNotNone(self.account(alex)["keys"][0]["used"])

    def test_keys_open_no_other_door(self):
        alex = self.join("alex")
        for may, allowed in (("usage", {"/api/ingest/usage"}), ("import", {f"/api/ingest/{k}" for k in api.INGEST})):
            made = self.key(alex, may=may)
            c = self.with_key(made["key"])
            c.headers["X-Dashboard-User"] = alex.headers["X-Dashboard-User"]
            c.cookies = dict(alex.cookies)  # a key never borrows the cookie's rights
            for method, path in [*self.closed_routes(), *(("POST", f"/api/ingest/{k}") for k in api.INGEST)]:
                if method == "POST" and path in allowed:
                    continue
                self.assertEqual(c.request(method, path, json=[]).status_code, 403, (may, method, path))
        self.assertEqual(len(self.account(alex)["keys"]), 2)

    def test_an_agent_sees_nothing_until_you_say_so(self):
        alex = self.join("alex")
        made = self.key(alex, may="agent", name="Hermes")
        tid, seen = made["keys"][0]["id"], lambda: login.agent(f"Bearer {made['key']}")[3:]
        self.assertEqual({k: made["keys"][0][k] for k in ("name", "may", "read", "emails")}, {"name": "Hermes", "may": "agent", "read": False, "emails": False})
        self.assertEqual(seen(), (False, False))
        switch = lambda **body: alex.patch(f"/api/keys/{tid}", json=body)
        self.assertEqual(switch(read=True, emails=False).status_code, 403)  # seeing more asks for the password
        self.assertEqual(switch(read=True, emails=False, password=OTHER).status_code, 403)
        self.assertEqual(switch(read=False, emails=True, password=GOOD).status_code, 422)
        self.assertEqual(seen(), (False, False))
        self.assertEqual([(k["read"], k["emails"]) for k in switch(read=True, emails=False, password=GOOD).json()["keys"]], [(True, False)])
        self.assertEqual(switch(read=True, emails=True).status_code, 403)
        self.assertEqual(switch(read=True, emails=True, password=GOOD).status_code, 200)
        self.assertEqual(seen(), (True, True))
        self.assertEqual(switch(read=False, emails=False).status_code, 200)  # seeing less doesn't
        self.assertEqual(seen(), (False, False))
        script = self.key(alex, may="import")["keys"][1]["id"]
        self.assertEqual(alex.patch(f"/api/keys/{script}", json={"read": True, "emails": False, "password": GOOD}).status_code, 404)

    def test_only_your_own_agent(self):
        alex, sam = self.join("alex"), self.join("sam", OTHER)
        made = self.key(alex, may="agent", name="Hermes")
        for body in ({"read": True, "emails": True, "password": OTHER}, {"read": False, "emails": False}):
            theirs, made_up = (sam.patch(f"/api/keys/{i}", json=body) for i in (made["keys"][0]["id"], 999))
            self.assertEqual((theirs.status_code, theirs.json()), (404, made_up.json()))
        self.assertEqual(login.agent(f"Bearer {made['key']}")[3:], (False, False))

    def test_a_password_changed_while_signing_in(self):
        """The old one was right when it was checked; by the time the session is made it isn't."""
        self.join("alex")
        fits, new = login.fits, login.make_hash(OTHER)

        def slow(*args, **more):
            right = fits(*args, **more)
            self.sql("UPDATE users SET password_hash = ?", new)
            return right

        with mock.patch.object(login, "fits", slow):
            c, r = self.sign_in("alex")
        self.assertEqual((r.status_code, len(c.cookies)), (401, 0))
        self.assertEqual(self.sign_in("alex", OTHER)[1].status_code, 200)

    def test_a_new_agent_may_read_from_the_start(self):
        alex = self.join("alex")
        make = lambda **body: alex.post("/api/keys", json={"password": GOOD, "may": "agent", **body})
        for i, (read, emails) in enumerate(((False, False), (True, False), (True, True))):
            r = make(name=f"Agent {i}", read=read, emails=emails)
            self.assertEqual(login.agent(f"Bearer {r.json()['key']}")[3:], (read, emails))
        self.assertEqual(make(name="x", read=False, emails=True).status_code, 422)
        self.assertEqual(make(name="x", may="import", read=True).status_code, 422)
        self.assertEqual(make(name="x", read=True, password=OTHER).status_code, 403)
        self.assertEqual(len(self.account(alex)["keys"]), 3)

    def test_agents_have_names_of_their_own_and_a_time_zone(self):
        alex, sam = self.join("alex"), self.join("sam")
        self.key(alex, may="agent", name="Hermes")
        self.assertIsNone(alex.get("/api/profile").json()["timeZone"])
        again = {"password": GOOD, "name": "hermes", "may": "agent", "zone": "America/Chicago"}
        self.assertEqual(alex.post("/api/keys", json=again).status_code, 409)
        self.key(alex, may="usage", name="Hermes")
        self.key(sam, may="agent", name="Hermes")
        self.assertEqual(alex.post("/api/keys", json={**again, "name": "Claude Code", "zone": "../etc"}).status_code, 200)
        self.assertIsNone(alex.get("/api/profile").json()["timeZone"])
        self.assertEqual(alex.post("/api/keys", json={**again, "name": "Three"}).status_code, 200)
        self.assertEqual(alex.get("/api/profile").json()["timeZone"], "America/Chicago")
        alex.post("/api/keys", json={**again, "name": "Four", "zone": "Europe/Paris"})
        self.assertEqual(alex.get("/api/profile").json()["timeZone"], "America/Chicago")  # yours stays

    def test_a_deleted_key_is_unknown(self):
        alex = self.join("alex")
        made = self.key(alex, may="import")
        self.assertEqual(alex.delete(f"/api/keys/{made['keys'][0]['id']}").json()["keys"], [])
        self.assertEqual(self.with_key(made["key"]).post("/api/ingest/exams", json=[]).status_code, 401)
        self.assertEqual(alex.delete(f"/api/keys/{made['keys'][0]['id']}").status_code, 404)

    def test_keys_have_limits(self):
        alex = self.join("alex")
        for body in ({"name": " "}, {"name": "x" * 65}, {"may": "read"}):
            self.assertEqual(alex.post("/api/keys", json={"password": GOOD, "name": "x", "may": "usage", **body}).status_code, 422, body)
        for n in range(login.MAX_KEYS):
            self.sql("INSERT INTO keys (user_id, hash, name, may, made) VALUES (1, ?, 'x', 'usage', 0)", str(n))
        self.assertEqual(alex.post("/api/keys", json={"password": GOOD, "name": "x", "may": "usage"}).status_code, 422)

    # --- passkeys ---

    def test_signing_in_with_a_passkey(self):
        alex = self.join("alex")
        asked = alex.post("/api/passkeys/new", json={"password": GOOD}).json()
        options = asked["options"]
        self.assertEqual((options["rp"]["id"], options["user"]["id"], options["attestation"]), ("dash.example.com", b64(alex.headers["X-Dashboard-User"].encode()), "none"))
        self.assertEqual((options["authenticatorSelection"]["residentKey"], options["authenticatorSelection"]["userVerification"]), ("required", "required"))
        device = Device()
        r = alex.post("/api/passkeys", json={"id": asked["id"], "credential": device.make(options), "name": "laptop"})
        self.assertEqual([(k["name"], k["id"], k["used"]) for k in r.json()["passkeys"]], [("laptop", b64(device.id), None)])
        again = alex.post("/api/passkeys/new", json={"password": GOOD}).json()["options"]
        self.assertEqual([c["id"] for c in again["excludeCredentials"]], [b64(device.id)])

        asked = self.browser().post("/api/passkeys/ask").json()
        self.assertEqual((asked["options"]["userVerification"], asked["options"]["allowCredentials"]), ("required", []))
        c = self.browser()
        r = c.post("/api/passkeys/sign-in", json={"id": asked["id"], "credential": device.get(asked["options"])})
        self.assertEqual((r.status_code, r.json()["user"]["username"]), (200, "alex"))
        self.assertIn("__host-dashboard=", r.headers["set-cookie"].lower())
        c.headers["X-Dashboard-User"] = r.json()["user"]["id"]
        self.assertIsNotNone(self.account(c)["passkeys"][0]["used"])

    def test_a_passkey_is_only_added_as_asked(self):
        alex, sam = self.join("alex"), self.join("sam")
        asks = lambda c: c.post("/api/passkeys/new", json={"password": GOOD}).json()
        add = lambda c, asked, credential: c.post("/api/passkeys", json={"id": asked["id"], "credential": credential, "name": "x"}).status_code
        asked = asks(alex)
        self.assertEqual(add(sam, asked, Device().make(asked["options"])), 422)  # Alex's challenge
        self.assertEqual(add(alex, asks(sam), Device().make(asked["options"])), 422)
        for how in ({"origin": "https://dash.example.net"}, {"checked": False}):
            asked = asks(alex)
            self.assertEqual(add(alex, asked, Device().make(asked["options"], **how)), 422, how)
        asked, device = asks(alex), Device()
        credential = device.make(asked["options"])
        self.assertEqual([add(alex, asked, credential), add(alex, asked, credential)], [200, 422])  # once
        asked = asks(sam)
        self.assertEqual(add(sam, asked, device.make(asked["options"])), 409)  # Alex's passkey stays Alex's
        self.assertEqual(add(alex, asks(alex), {"id": "x"}), 422)
        self.assertEqual(self.sql("SELECT count(*) FROM passkeys"), [(1,)])

    def test_every_bad_passkey_gets_the_same_answer(self):
        alex = self.join("alex")
        device = self.add_passkey(alex)
        self.assertEqual(self.use_passkey(device).status_code, 200)  # count 1

        asked = self.browser().post("/api/passkeys/ask").json()
        answer = {"id": asked["id"], "credential": device.get(asked["options"])}
        self.assertEqual(self.browser().post("/api/passkeys/sign-in", json=answer).status_code, 200)
        thief = Device()
        thief.id, thief.user = device.id, device.user
        bad = {"replayed": self.browser().post("/api/passkeys/sign-in", json=answer),
               "another origin": self.use_passkey(device, origin="https://dash.example.net"),
               "no user check": self.use_passkey(device, checked=False),
               "lower counter": self.use_passkey(device, count=1),
               "same counter": self.use_passkey(device, count=2),
               "another key": self.use_passkey(thief, count=50),
               "unknown passkey": self.use_passkey(Device(), user=device.user),
               "another person": self.use_passkey(device, count=60, user=b64(b"someone else")),
               "nonsense": self.browser().post("/api/passkeys/sign-in", json={"id": self.browser().post("/api/passkeys/ask").json()["id"], "credential": {"rawId": 5}})}
        asked = self.browser().post("/api/passkeys/ask").json()
        with mock.patch.object(passkeys.time, "monotonic", return_value=time.monotonic() + passkeys.LASTS + 1):
            bad["too late"] = self.browser().post("/api/passkeys/sign-in", json={"id": asked["id"], "credential": device.get(asked["options"], count=70)})
        for name, r in bad.items():
            self.assertEqual((r.status_code, r.json(), "set-cookie" in r.headers), (401, {"detail": ["that passkey didn't work"]}, False), name)
        self.assertEqual(self.sql("SELECT count FROM passkeys"), [(2,)])  # saved, and no refusal moved it
        self.assertEqual(self.use_passkey(device, count=3).status_code, 200)

    def test_a_removed_passkey_stops_at_once(self):
        alex = self.join("alex")
        device = self.add_passkey(alex)
        self.assertEqual(alex.delete("/api/passkeys/nothing").status_code, 404)
        self.assertEqual(alex.delete(f"/api/passkeys/{b64(device.id)}").json()["passkeys"], [])
        self.assertEqual(self.use_passkey(device).status_code, 401)

    def test_one_person_cannot_push_out_anothers_question(self):
        alex, sam = self.join("alex"), self.join("sam")
        for c in (alex, sam):
            self.add_passkey(c)
        asked = alex.post("/api/passkeys/confirm").json()["id"]
        for _ in range(passkeys.EACH + 3):
            self.assertEqual(sam.post("/api/passkeys/confirm").status_code, 200)
        self.assertIn(asked, passkeys.confirming.of)
        self.assertEqual(len(passkeys.confirming.of), 1 + passkeys.EACH)

    def test_challenges_are_bounded(self):
        with mock.patch.object(passkeys, "MOST", 3):
            ids = [passkeys.making.put(b"x", person) for person in range(5)]
        self.assertEqual(list(passkeys.making.of), ids[2:])

    def test_strangers_asking_push_nobodys_question_out(self):
        device = self.add_passkey(self.join("alex"))
        c = self.browser()
        asked = c.post("/api/passkeys/ask").json()
        others = [c.post("/api/passkeys/ask").json() for _ in range(300)]
        self.assertEqual(len({a["options"]["challenge"] for a in others}), 300)
        self.assertEqual(passkeys.signing.used, {})  # nothing is kept for them
        self.assertEqual(c.post("/api/passkeys/sign-in", json={"id": asked["id"], "credential": device.get(asked["options"])}).status_code, 200)

    def test_a_question_works_once_and_not_for_long(self):
        """With a device that counts nothing, as synced passkeys do: then only the question itself stands against a copy of the answer."""
        device = self.add_passkey(self.join("alex"))
        c = self.browser()
        send = lambda id, options: self.browser().post("/api/passkeys/sign-in", json={"id": id, "credential": device.get(options, count=0)}).status_code
        ask = lambda: tuple(c.post("/api/passkeys/ask").json().values())
        id, options = ask()
        with ThreadPoolExecutor(6) as pool:  # also when it comes many times at once
            self.assertEqual(sorted(pool.map(lambda _: send(id, options), range(6))), [200] + [401] * 5)
        self.assertEqual(send(id, options), 401)
        id, options = ask()
        ends, rest = id.split(".")
        for made_up in (f"{int(ends) + 9999}.{rest}", f"{ends}.{rest}x", f"0{id}", rest, "", "²." + rest, "9" * 60 + "." + rest):
            self.assertIn(send(made_up, options), (401, 422), made_up)
        at = time.monotonic()
        with mock.patch.object(passkeys.time, "monotonic", return_value=at + passkeys.LASTS + 1):
            self.assertEqual(send(id, options), 401)
        with mock.patch.object(passkeys, "signing", passkeys.Questions()):  # after a restart
            self.assertEqual(send(id, options), 401)
        self.assertEqual(send(id, options), 200)
        with mock.patch.object(passkeys.time, "monotonic", return_value=at + 2 * passkeys.LASTS):
            passkeys.signing.once(ask()[0])
        self.assertEqual(len(passkeys.signing.used), 1)  # those that ended are forgotten

    # --- a passkey instead of the password ---

    def test_a_passkey_instead_of_the_password(self):
        os.environ["WEBHOOK_HOSTS"] = "127.0.0.1:9"
        alex = self.join("alex")
        device = self.add_passkey(alex)
        asked = alex.post("/api/passkeys/confirm").json()
        options = asked["options"]
        self.assertEqual((options["rpId"], options["userVerification"], [c["id"] for c in options["allowCredentials"]]), ("dash.example.com", "required", [b64(device.id)]))
        made = self.make_a_key(alex, {"id": asked["id"], "credential": device.get(options)}, may="agent", name="Hermes")
        self.assertEqual(made.status_code, 200, made.text)
        self.assertTrue(made.json()["key"].startswith("sd_"))
        tid = made.json()["keys"][0]["id"]
        for emails in (False, True):  # seeing more
            r = alex.patch(f"/api/keys/{tid}", json={"read": True, "emails": emails, "passkey": self.answer(alex, device)})
            self.assertEqual((r.status_code, r.json()["keys"][0]["emails"]), (200, emails))
        r = alex.put("/api/webhook", json={"url": "http://127.0.0.1:9/x", "passkey": self.answer(alex, device)})
        self.assertEqual((r.status_code, r.json()["url"], r.json()["secret"][:6]), (200, "http://127.0.0.1:9/x", "whsec_"))
        r = alex.put("/api/webhook", json={"url": None, "passkey": self.answer(alex, device)})
        self.assertEqual((r.status_code, r.json()["url"]), (200, None))
        self.assertEqual(self.sql("SELECT count, used IS NOT NULL FROM passkeys"), [(5, 1)])  # kept as when signing in

    def test_a_passkey_never_changes_the_ways_in(self):
        self.mail_server()
        alex = self.join("alex")
        device = self.add_passkey(alex)
        before = self.sql("SELECT password_hash, email FROM users"), self.sql("SELECT count(*) FROM links")
        ways = [("PUT", "/api/account/password", {"newPassword": OTHER}), ("PUT", "/api/account/email", {"email": ADDRESS}),
                ("PUT", "/api/account/email", {"email": None}), ("POST", "/api/passkeys/new", {})]
        for method, path, body in ways:
            answer = self.answer(alex, device)
            for proof in ({"passkey": answer}, {"passkey": answer, "password": GOOD}):
                self.assertEqual(alex.request(method, path, json={**body, **proof}).status_code, 422, (path, list(proof)))
        self.assertEqual((self.sql("SELECT password_hash, email FROM users"), self.sql("SELECT count(*) FROM links")), before)
        self.assertEqual(len(passkeys.making.of), 0)

    def test_the_password_or_a_passkey_never_both_and_never_neither(self):
        os.environ["WEBHOOK_HOSTS"] = "127.0.0.1:9"
        alex = self.join("alex")
        device = self.add_passkey(alex)
        tid = self.key(alex, may="agent", name="Hermes")["keys"][0]["id"]
        asks = [("POST", "/api/keys", {"name": "x", "may": "import"}), ("PATCH", f"/api/keys/{tid}", {"read": True, "emails": False}),
                ("PUT", "/api/webhook", {"url": "http://127.0.0.1:9/x"})]
        before = self.account(alex), alex.get("/api/webhook").json()
        for method, path, body in asks:
            answer = self.answer(alex, device)
            self.assertEqual(alex.request(method, path, json={**body, "password": GOOD, "passkey": answer}).status_code, 422, path)
            self.assertIn(answer["id"], passkeys.confirming.of)  # not used up
            self.assertEqual(alex.request(method, path, json=body).status_code, 403 if method == "PATCH" else 422, path)
            for bad in ({}, {"id": "x"}, {**answer, "more": 1}, "yes"):
                self.assertEqual(alex.request(method, path, json={**body, "passkey": bad}).status_code, 422, (path, bad))
        self.assertEqual((self.account(alex), alex.get("/api/webhook").json()), before)

    def test_every_bad_confirmation_gets_the_same_answer(self):
        alex, sam = self.join("alex"), self.join("sam")
        device, sams = self.add_passkey(alex), self.add_passkey(sam)
        send = lambda passkey: self.make_a_key(alex, passkey)
        good = self.answer(alex, device)
        self.assertEqual(send(good).status_code, 200)  # count 1
        made = self.sql("SELECT count(*) FROM keys")
        thief = Device()
        thief.id, thief.user = device.id, device.user

        def signing():
            asked = self.browser().post("/api/passkeys/ask").json()
            return {"id": asked["id"], "credential": device.get(asked["options"], count=90)}

        def making():
            asked = alex.post("/api/passkeys/new", json={"password": GOOD}).json()
            return {"id": asked["id"], "credential": device.get({"challenge": asked["options"]["challenge"], "rpId": asked["options"]["rp"]["id"]}, count=90)}

        def anothers_challenge():
            asked = sam.post("/api/passkeys/confirm").json()
            return {"id": asked["id"], "credential": device.get(asked["options"], count=90)}

        def late():
            answer = self.answer(alex, device, count=90)
            passkeys.confirming.of[answer["id"]] = (*passkeys.confirming.of[answer["id"]][:2], time.monotonic() - 1)
            return answer

        bad = {"used twice": lambda: good,
               "too late": late,
               "another address": lambda: self.answer(alex, device, origin="https://dash.example.net", count=90),
               "no face or PIN": lambda: self.answer(alex, device, checked=False, count=90),
               "same counter": lambda: self.answer(alex, device, count=1),
               "another key": lambda: self.answer(alex, thief, count=90),
               "unknown passkey": lambda: self.answer(alex, Device(), user=device.user, count=90),
               "Sam's passkey": lambda: self.answer(alex, sams, count=90),
               "Sam's challenge": anothers_challenge,
               "a sign-in challenge": signing,
               "a challenge to add one": making,
               "nonsense": lambda: {"id": self.answer(alex, device)["id"], "credential": {"rawId": 5}}}
        for name, passkey in bad.items():
            login.tries = login.Tries()
            r = send(passkey())
            self.assertEqual((r.status_code, r.json()), (403, {"detail": ["that passkey didn't work"]}), name)
        self.assertEqual(self.sql("SELECT count(*) FROM keys"), made)
        self.assertEqual(self.sql("SELECT count FROM passkeys WHERE user_id = 1"), [(1,)])  # no refusal moved it

    def test_a_confirmation_signs_nobody_in_and_adds_no_passkey(self):
        alex = self.join("alex")
        device = self.add_passkey(alex)
        r = self.browser().post("/api/passkeys/sign-in", json=self.answer(alex, device))
        self.assertEqual((r.status_code, "set-cookie" in r.headers), (401, False))
        asked = alex.post("/api/passkeys/confirm").json()
        other = Device()
        options = {"challenge": asked["options"]["challenge"], "rp": {"id": "dash.example.com"}, "user": {"id": device.user}}
        self.assertEqual(alex.post("/api/passkeys", json={"id": asked["id"], "credential": other.make(options), "name": "x"}).status_code, 422)
        self.assertEqual(self.sql("SELECT count(*) FROM passkeys"), [(1,)])

    def test_only_someone_with_a_passkey_is_asked_for_one(self):
        alex, sam = self.join("alex"), self.join("sam")
        self.add_passkey(sam)
        r = alex.post("/api/passkeys/confirm")
        self.assertEqual((r.status_code, r.json()), (404, {"detail": ["you have no passkey"]}))
        self.assertEqual(self.browser().post("/api/passkeys/confirm").status_code, 401)
        self.assertEqual(len(passkeys.confirming.of), 0)

    def test_a_passkey_gone_or_used_while_it_was_checked_adds_no_way_in(self):
        alex = self.join("alex")
        device = self.add_passkey(alex)
        answer = self.answer(alex, device)
        self.sql("DELETE FROM passkeys")  # between the challenge and the answer
        self.assertEqual(self.make_a_key(alex, answer).status_code, 403)
        device = self.add_passkey(alex)
        real = passkeys.checked
        for meanwhile, status in (("UPDATE passkeys SET count = count + 9", 403), ("DELETE FROM sessions WHERE 0", 200), ("DELETE FROM passkeys", 403), ("DELETE FROM sessions", 401)):
            if not self.sql("SELECT 1 FROM passkeys"):
                device = self.add_passkey(alex)
            def then(*args, meanwhile=meanwhile):
                used = real(*args)
                self.sql(meanwhile)
                return used
            answer = self.answer(alex, device, count=self.sql("SELECT count FROM passkeys")[0][0] + 1)
            with mock.patch.object(passkeys, "checked", then):
                self.assertEqual(self.make_a_key(alex, answer).status_code, status, meanwhile)
        self.assertEqual(self.sql("SELECT count(*) FROM keys"), [(1,)])  # the one for which nothing happened meanwhile

    def test_passkey_tries_are_limited_and_counted_apart(self):
        alex = self.join("alex")
        device = self.add_passkey(alex)
        wrong = {"name": "x", "may": "usage", "password": OTHER}
        bad = lambda: self.make_a_key(alex, self.answer(alex, device, checked=False)).status_code
        self.assertEqual([bad() for _ in range(6)], [403] * 5 + [429])
        self.key(alex)  # the password still works
        login.tries = login.Tries()
        self.assertEqual([alex.post("/api/keys", json=wrong).status_code for _ in range(4)], [403] * 4)
        self.assertEqual(self.make_a_key(alex, self.answer(alex, device)).status_code, 200)
        self.assertEqual([alex.post("/api/keys", json=wrong).status_code for _ in range(2)], [403, 429])  # no new tries for it
        self.assertEqual(self.make_a_key(alex, self.answer(alex, device)).status_code, 200)  # and the passkey goes on working

    # --- email ---

    def test_without_a_mail_server_there_is_no_email(self):
        alex = self.join("alex")
        self.assertEqual(self.browser().get("/api/session").json()["email"], False)
        self.assertEqual(self.browser().post("/api/forgot", json={"username": "alex"}).status_code, 404)
        self.assertEqual(alex.put("/api/account/email", json={"password": GOOD, "email": ADDRESS}).status_code, 422)
        self.assertEqual(alex.put("/api/account/email", json={"password": GOOD, "email": None}).status_code, 200)
        t = self.token()
        body = {"token": t, "username": "sam", "password": GOOD}
        self.assertEqual(self.browser().post("/api/links/use", json={**body, "email": "sam@example.com"}).status_code, 422)
        self.assertEqual(self.browser().post("/api/links/use", json=body).status_code, 200)  # the link was not used up

    def test_an_address_counts_once_its_link_is_opened(self):
        server = self.mail_server()
        os.environ.update(SMTP_USER="mailer", SMTP_PASSWORD="made-up mail password")
        alex = self.join("alex")
        self.assertEqual(self.browser().get("/api/session").json()["email"], True)
        r = alex.put("/api/account/email", json={"password": GOOD, "email": ADDRESS})
        self.assertEqual((r.json()["email"], r.json()["emailWaiting"]), (None, ADDRESS))
        token = self.mailed_token(server, "email")
        self.browser().post("/api/forgot", json={"username": "alex"})
        self.assertEqual(len(self.sent(server)), 1)  # no reset to an address that isn't confirmed
        self.assertEqual(self.browser().post("/api/links/look", json={"token": token}).json(), {"kind": "email", "username": "alex"})
        c = self.browser()
        r = c.post("/api/links/use", json={"token": token})
        self.assertEqual((r.json(), "set-cookie" in r.headers), ({"confirmed": True}, False))
        self.assertEqual((self.account(alex)["email"], self.account(alex)["emailWaiting"]), (ADDRESS, None))
        self.assertEqual(self.browser().post("/api/links/use", json={"token": token}).status_code, 410)
        self.assertEqual(server.mails[0][0], [ADDRESS])
        # Nothing but the greeting and the upgrade went in the clear.
        self.assertEqual({c.split()[0].upper() for c, secure in server.heard if not secure}, {"EHLO", "STARTTLS"})
        self.assertTrue(any(c.startswith("AUTH") and secure for c, secure in server.heard))

    def test_a_forgotten_password(self):
        server = self.mail_server()
        alex = self.join("alex")
        self.join("sam")
        self.confirmed(server, alex)
        answers = [self.browser().post("/api/forgot", json={"username": n}) for n in ("nobody", "sam", " ALEX ")]
        self.assertEqual({(r.status_code, r.text) for r in answers}, {(202, '{"ok":true}')})
        self.assertEqual([to for to, _ in self.sent(server)[1:]], [[ADDRESS]])
        token = self.mailed_token(server, "reset")
        for _ in range(3):
            self.browser().post("/api/forgot", json={"username": "alex"})
        self.assertEqual(len(self.sent(server)), 2)  # one in five minutes
        with mock.patch.object(login.time, "monotonic", return_value=time.monotonic() + login.MAIL_EVERY + 1):
            self.browser().post("/api/forgot", json={"username": "alex"})
            self.assertEqual(len(self.sent(server)), 3)
        newer = self.mailed_token(server, "reset")
        use = lambda t: self.browser().post("/api/links/use", json={"token": t, "password": OTHER}).status_code
        self.assertEqual([use(token), use(newer), use(newer)], [410, 200, 410])
        self.assertEqual(self.sign_in("alex", OTHER)[1].status_code, 200)

    def test_forgot_answers_before_anything_is_looked_up_or_sent(self):
        self.mail_server()
        held = threading.Event()
        with mock.patch.object(login, "send_reset", side_effect=lambda _: held.wait(10)) as job:
            start = time.monotonic()
            self.assertEqual(self.browser().post("/api/forgot", json={"username": "alex"}).status_code, 202)
            self.assertLess(time.monotonic() - start, 5)
            held.set()
            for thread in list(mail.running):
                thread.join(10)
        self.assertEqual(job.call_count, 1)

    def test_an_address_can_come_with_the_invite(self):
        server = self.mail_server()
        r = self.browser().post("/api/links/use", json={"token": self.token(), "username": "alex", "password": GOOD, "email": ADDRESS})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(self.browser().post("/api/links/use", json={"token": self.mailed_token(server, "email")}).json(), {"confirmed": True})
        self.assertEqual(self.sql("SELECT email FROM users"), [(ADDRESS,)])

    def test_nobody_can_make_us_mail_strangers_over_and_over(self):
        alex = self.join("alex")
        with mock.patch.object(login, "CONFIRM_EVERY", 60), mock.patch.object(login.mail, "on", return_value=True), mock.patch.object(login.mail, "send") as send:
            codes = [alex.put("/api/account/email", json={"password": GOOD, "email": f"a{n}@example.com"}).status_code for n in range(3)]
            for t in list(login.mail.running):
                t.join()
        self.assertEqual((codes, send.call_count), ([200, 429, 429], 1))
        self.assertEqual(alex.get("/api/account").json()["emailWaiting"], "a0@example.com")

    def test_a_link_confirms_only_the_address_it_was_sent_to(self):
        server = self.mail_server()
        alex = self.join("alex")
        self.confirmed(server, alex)
        alex.put("/api/account/email", json={"password": GOOD, "email": "typo@example.com"})
        first = self.mailed_token(server, "email")
        alex.put("/api/account/email", json={"password": GOOD, "email": "new@example.com"})
        self.assertEqual(self.account(alex)["email"], ADDRESS)  # the old one until then
        self.sent(server)
        self.assertEqual(self.browser().post("/api/links/use", json={"token": first}).status_code, 410)
        alex.put("/api/account/email", json={"password": GOOD, "email": None})
        got = self.account(alex)
        self.assertEqual((got["email"], got["emailWaiting"]), (None, None))
        self.browser().post("/api/forgot", json={"username": "alex"})
        self.assertEqual(len(self.sent(server)), 3)

    def test_a_new_password_or_address_ends_what_was_mailed(self):
        server = self.mail_server()
        alex = self.join("alex")
        self.confirmed(server, alex)
        self.browser().post("/api/forgot", json={"username": "alex"})
        reset = self.mailed_token(server, "reset")
        alex.put("/api/account/email", json={"password": GOOD, "email": "other@example.com"})
        other = self.mailed_token(server, "email")
        alex.put("/api/account/password", json={"password": GOOD, "newPassword": OTHER})
        for token in (reset, other):
            self.assertEqual(self.browser().post("/api/links/look", json={"token": token}).status_code, 410)
        # A reset by link does the same to an address someone else asked for.
        alex.put("/api/account/email", json={"password": OTHER, "email": "other@example.com"})
        other = self.mailed_token(server, "email")
        self.browser().post("/api/links/use", json={"token": self.token(login.reset("alex")), "password": GOOD})
        self.assertEqual(self.browser().post("/api/links/use", json={"token": other}).status_code, 410)

    def test_an_address_can_add_nothing_to_a_mail(self):
        server = self.mail_server()
        alex = self.join("alex")
        for bad in ("a@example.com\r\nBcc: x@example.com", "a@example.com\n", "a@example.com, b@example.com", "A <a@example.com>", "a b@example.com",
                    "=?utf-8?q?x?=@example.com", "a..b@example.com", "a@", "", "x" * 250 + "@example.com"):
            self.assertEqual(alex.put("/api/account/email", json={"password": GOOD, "email": bad}).status_code, 422, bad)
            body = {"token": self.token(), "username": "sam", "password": GOOD, "email": bad}
            self.assertEqual(self.browser().post("/api/links/use", json=body).status_code, 422, bad)
        self.assertEqual(self.sent(server), [])

    def test_a_faked_host_never_reaches_a_mail(self):
        server = self.mail_server()
        alex = self.join("alex")
        self.confirmed(server, alex)
        self.assertEqual(self.browser().post("/api/forgot", json={"username": "alex"}, headers={"host": "evil.example.net"}).status_code, 400)
        fake = {"host": "127.0.0.1", "x-forwarded-host": "evil.example.net", "forwarded": "host=evil.example.net"}
        self.assertEqual(self.browser().post("/api/forgot", json={"username": "alex"}, headers=fake).status_code, 202)
        _, message = self.sent(server)[-1]
        self.assertIn(f"{PAGE}/#reset=", message.get_content())
        self.assertNotRegex(message.as_string(), r"evil|127\.0\.0\.1|testserver")

    def test_a_mail_is_never_sent_in_the_clear_or_to_an_unproven_server(self):
        for how in ({"starttls": False}, {"trusted": False}):
            os.environ.pop("SSL_CERT_FILE", None)
            server = self.mail_server(**how)
            store.DATA_DIR = Path(tempfile.mkdtemp(dir=self.dir.name))
            alex = self.join("alex")
            with self.assertLogs("uvicorn.error", "ERROR") as logged:
                self.assertEqual(alex.put("/api/account/email", json={"password": GOOD, "email": ADDRESS}).status_code, 200)
                self.assertEqual(self.sent(server), [])
            (line,) = logged.output
            self.assertNotIn(ADDRESS, line)
            self.assertNotIn("#email=", line)
            self.assertFalse([c for c, _ in server.heard if c.split()[0].upper() in ("MAIL", "RCPT", "DATA", "AUTH")], how)

    def test_port_465_is_encrypted_from_the_start(self):
        try:
            server = self.mail_server(port=465)
        except OSError:
            self.skipTest("port 465 is taken or not allowed here")
        self.confirmed(server, self.join("alex"))
        self.assertTrue(all(secure for _, secure in server.heard))

    # --- commands ---

    def command(self, *args, typed=""):
        out = io.StringIO()
        with redirect_stdout(out), mock.patch("builtins.input", return_value=typed):
            login.main(list(args))
        return out.getvalue()

    def test_list_shows_who_and_when_and_no_secrets(self):
        self.assertIn("no accounts", self.command("list"))
        alex = self.join("alex")
        token = self.key(alex)["key"]
        self.join("Sam")
        self.sql("DELETE FROM sessions WHERE user_id = 2")
        shown = self.command("list")
        self.assertRegex(shown, r"alex +last used \d{4}-\d\d-\d\dT")
        self.assertRegex(shown, r"Sam +last used never")
        for secret in (token, "$argon2", alex.cookies[login.COOKIE], login.hashed(token)):
            self.assertNotIn(secret, shown)

    def test_signing_someone_out_by_command(self):
        alex, sam = self.join("alex"), self.join("sam")
        keys = [self.key(c)["key"] for c in (alex, sam)]
        links = [self.token(login.reset(n)) for n in ("alex", "sam")]
        usage = {"windows": [], "updatedAt": "2026-11-04T15:30:00Z", "source": "claude"}
        codes = lambda: ([c.get("/api/snapshot").status_code for c in (alex, sam)],
                         [self.with_key(k).post("/api/ingest/usage", json=usage).status_code for k in keys],
                         [self.browser().post("/api/links/look", json={"token": t}).status_code for t in links])
        self.command("signout", "ALEX")
        self.assertEqual(codes(), ([401, 200], [401, 200], [410, 200]))
        invite = self.token()
        self.command("signout", "--all")
        self.assertEqual(codes(), ([401, 401], [401, 401], [410, 410]))
        self.assertEqual(self.browser().post("/api/links/look", json={"token": invite}).status_code, 410)
        with self.assertRaises(SystemExit):
            self.command("signout", "nobody")

    def test_removing_a_person_takes_every_row_of_theirs(self):
        alex, sam = self.join("alex"), self.join("sam")
        for c in (alex, sam):
            c.post("/api/mutations", json=[todo(1)])
            self.key(c)
            self.add_passkey(c)
        login.reset("alex")
        with store.db() as con:
            owned = {t for (t,) in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'") if any(c[1] == "user_id" for c in con.execute(f"PRAGMA table_info({t})"))}
        self.assertEqual(owned, set(login.OWNED))
        rows = lambda user: {t: self.sql(f"SELECT count(*) FROM {t} WHERE user_id = ?", user)[0][0] for t in login.OWNED}
        sams = rows(2)
        for typed in ("", "sam", "alexx"):
            with self.assertRaises(SystemExit):
                self.command("remove", "alex", typed=typed)
        self.assertGreater(rows(1)["items"], 0)
        for f in store.backups():
            f.unlink()
        self.assertIn("1 keys, 1 passkeys", self.command("remove", "alex", typed="alex"))
        self.assertEqual((set(rows(1).values()), rows(2)), ({0}, sams))
        self.assertEqual(self.sql("SELECT username FROM users"), [("sam",)])
        self.assertEqual([c.get("/api/snapshot").status_code for c in (alex, sam)], [401, 200])
        with closing(sqlite3.connect(store.backups()[-1])) as con:
            self.assertEqual(con.execute("SELECT count(*) FROM users").fetchone(), (2,))

    # --- the rest ---

    def test_no_secret_is_kept_or_logged(self):
        logged = io.StringIO()
        handler, root = logging.StreamHandler(logged), logging.getLogger()
        self.addCleanup(root.setLevel, root.level)
        self.addCleanup(root.removeHandler, handler)
        root.addHandler(handler)
        root.setLevel(logging.DEBUG)
        # A server started by another suite in this process has given these a way out of their own, past root.
        for name in ("uvicorn", "uvicorn.error"):
            one = logging.getLogger(name)
            for field, was, now in (("propagate", one.propagate, True), ("level", one.level, logging.NOTSET), ("disabled", one.disabled, False)):
                self.addCleanup(setattr, one, field, was)
                setattr(one, field, now)
        with redirect_stderr(logged), redirect_stdout(logged):
            server = self.mail_server()
            os.environ.update(SMTP_USER="mailer", SMTP_PASSWORD="made-up mail password")
            link = login.invite()[0]
            c = self.browser()
            r = c.post("/api/links/use", json={"token": self.token(link), "username": "alex", "password": GOOD})
            c.headers["X-Dashboard-User"] = r.json()["user"]["id"]
            key = self.key(c)["key"]
            self.with_key(key).post("/api/ingest/usage", json={"windows": [], "updatedAt": "2026-11-04T15:30:00Z", "source": "claude"})
            self.add_passkey(c)
            c.put("/api/account/email", json={"password": GOOD, "email": ADDRESS})
            confirm = self.mailed_token(server, "email")
            waiting = self.token(login.reset("alex"))
            os.environ["SMTP_PORT"] = "1"  # a failed send too
            self.browser().put("/api/account/email", json={})
            c.put("/api/account/email", json={"password": GOOD, "email": "other@example.com"})
            self.sent(server)
        with closing(sqlite3.connect(store.path())) as con:
            dump = "\n".join(con.iterdump())
        self.assertIn("could not be sent", logged.getvalue())
        for secret in (GOOD, self.token(link), waiting, confirm, key, c.cookies[login.COOKIE], "made-up mail password"):
            self.assertNotIn(secret, dump)
            self.assertNotIn(secret, logged.getvalue())
        self.assertIn("$argon2id$", dump)

    def test_other_websites_get_nowhere(self):
        self.join("alex")
        c = self.browser()
        for headers in ({"origin": "https://example.com"}, {"sec-fetch-site": "cross-site"}):
            self.assertEqual(c.post("/api/session", json={"username": "alex", "password": GOOD}, headers=headers).status_code, 403)
        r = c.get("/api/session")
        self.assertIn("frame-ancestors 'none'", r.headers["content-security-policy"])
        self.assertEqual((r.headers["x-content-type-options"], r.headers["referrer-policy"]), ("nosniff", "same-origin"))
        self.assertEqual(c.get("/api/session", headers={"host": "example.com"}).status_code, 400)

    def test_a_body_can_only_be_so_big(self):
        alex, c = self.join("alex"), self.browser()
        big = b" " * (api.MAX_BODY + 1)
        self.assertEqual(c.post("/api/session", content=big).status_code, 413)
        self.assertEqual(c.post("/api/session", content=iter([b"{}"])).status_code, 411)  # no length given
        self.assertEqual(alex.post("/api/mutations", content=big + b"[]").status_code, 200)
        self.assertEqual(c.post("/api/mutations", content=b" " * (api.MAX_LISTS + 1)).status_code, 413)

    def test_someone_removed_does_not_come_back(self):
        self.join("alex")
        st = store.load(1)
        with mock.patch("builtins.input", return_value="alex"), mock.patch("builtins.print"):
            login.remove("alex")
        with self.assertRaises(LookupError):  # a request that was under way
            store.save(1, st)
        self.assertEqual(self.sql("SELECT count(*) FROM items"), [(0,)])

    def test_a_busy_server_is_not_a_wrong_password(self):
        alex = self.join("alex")
        with self.full(login.seats, login.kept_seats):
            for _ in range(login.Tries.FREE + 1):
                self.assertEqual(self.browser().post("/api/session", json={"username": "alex", "password": GOOD}).json()["wait"], 2)
                self.assertEqual(alex.post("/api/keys", json={"password": GOOD, "name": "k", "may": "usage"}).json()["wait"], 2)
        self.assertEqual(self.browser().post("/api/session", json={"username": "alex", "password": GOOD}).status_code, 200)
        self.assertEqual(alex.post("/api/keys", json={"password": GOOD, "name": "k", "may": "usage"}).status_code, 200)

    def test_two_at_once_can_start_or_upgrade_a_database(self):
        def old(folder):
            with closing(sqlite3.connect(folder / "dashboard.db")) as con:
                con.executescript("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT); INSERT INTO users (name) VALUES ('Alex'); PRAGMA user_version = 3;")

        def layout(file):
            with closing(sqlite3.connect(file)) as con:
                return con.execute("PRAGMA user_version").fetchone()[0]

        def go(gate):
            gate.wait()
            with store.db() as con:
                return con.execute("SELECT count(*) FROM users").fetchone()[0]

        for n in range(10):
            for before in (None, old):
                store.DATA_DIR = Path(tempfile.mkdtemp(dir=self.dir.name))
                if before:
                    before(store.DATA_DIR)
                gate = threading.Barrier(4)
                with ThreadPoolExecutor(4) as pool:
                    self.assertEqual([f.result() for f in [pool.submit(go, gate) for _ in range(4)]], [1 if before else 0] * 4)
                self.assertEqual(layout(store.path()), store.VERSION)
                self.assertEqual([layout(c) for c in store.backups()], [3] if before else [])  # the copy for the older app is still the old layout
                self.assertEqual(list(store.DATA_DIR.glob("backups/*.tmp")), [])

    def test_the_upgrade_keeps_everything(self):
        store.add_user()
        store.add_user()
        with closing(sqlite3.connect(store.path())) as con:  # back to layout 3
            con.executescript("DROP INDEX usernames; " + "".join(f"DROP TABLE {t}; " for t in ("sessions", "links", "keys", "passkeys", "history", "mail")) + "".join(f"ALTER TABLE users DROP COLUMN {c}; " for c in ("username", "tag", "session_days", "history_days", "webhook", "mail_days")) + "UPDATE users SET name = 'Alex', prefs = '{\"a\": 1}' WHERE id = 1; PRAGMA user_version = 3;")
            before = {t: con.execute(f"SELECT * FROM {t}").fetchall() for t in ("users", "items", "plan", "changes")}
        with store.db() as con:
            after = {t: con.execute(f"SELECT * FROM {t}").fetchall() for t in before}
            tags = [t for (t,) in con.execute("SELECT tag FROM users")]
        self.assertEqual({t: [r[:len(before[t][0])] for r in rows] if rows else [] for t, rows in after.items()}, before)
        self.assertEqual(len(set(tags)), 2)
        self.assertTrue(login.invite()[1])


OPEN = {("GET", "/api/health"), ("GET", "/api/session"), ("POST", "/api/session"), ("DELETE", "/api/session"), ("POST", "/api/links/look"), ("POST", "/api/links/use"),
        ("POST", "/api/forgot"), ("POST", "/api/passkeys/ask"), ("POST", "/api/passkeys/sign-in")}

if __name__ == "__main__":
    unittest.main()
