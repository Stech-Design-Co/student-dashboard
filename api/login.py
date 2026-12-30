"""Who is asking: accounts, sessions, one-time links and keys. The routes are listed in README.md.

`python -m login invite`              prints a link that makes an account (the first one takes over the data already here)
`python -m login reset <username>`    prints a link for a new password
`python -m login list`                the accounts, and when each was last used
`python -m login signout <username>`  signs out every device of that person and deletes their keys and open links
`python -m login signout --all`       the same for everyone (do this after putting back an old copy of the database)
`python -m login remove <username>`   deletes a person and all their data, after you type the name again
"""
import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import sys
import threading
import time
import unicodedata
from datetime import datetime, timezone
from typing import Literal, NamedTuple
from urllib.parse import urlsplit

from argon2 import PasswordHasher
from argon2.exceptions import Argon2Error, InvalidHashError
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from webauthn.helpers import bytes_to_base64url

import mail
import store

URL = os.environ.get("DASHBOARD_URL", "").strip().rstrip("/") or "http://localhost:8787"  # links, email and passkeys use it, never the request's own host
if urlsplit(URL).scheme not in ("http", "https") or not urlsplit(URL).hostname or urlsplit(URL).path:
    raise SystemExit("DASHBOARD_URL: give the address without a path, such as https://my-server.example.ts.net")
COOKIE = "__Host-dashboard"  # browsers keep a __Host- cookie only when it is Secure and belongs to this one address
KNOWN = "__Host-known-"  # and the person's tag: the mark of a browser they have signed in on; see mark()
PERSON = "x-dashboard-user"  # which person the page is showing
DAY = 86_400
MAX_COOKIE_DAYS = 400  # browsers allow no more
RENEW = 3600  # "last used" is written at most this often
DAYS = 30  # a new account's devices, until changed
INVITE, RESET, CONFIRM = 7 * DAY, 3600, DAY
MAIL_EVERY, CONFIRM_EVERY = 300, 60  # seconds between two reset mails to one person, and between two to confirm an address
MAX_KEYS, MAX_NAME = 20, 64
# Sessions that still run; takes the time as its one value.
RUNNING = f"used + coalesce(days, {MAX_COOKIE_DAYS}) * {DAY} > ?"
USERNAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,31}")
MIN_PASSWORD, MAX_PASSWORD = 12, 256

routes = APIRouter()


def stop(status: int, why: str, **headers) -> HTTPException:
    return HTTPException(status, [why], headers or None)


def secret() -> str:
    return secrets.token_urlsafe(32)


def hashed(token: str) -> str:
    """How a session, link or key is stored: with 256 random bits a plain hash is enough."""
    return hashlib.sha256(token.encode("utf-8", "replace")).hexdigest()


def when(seconds: int) -> str:
    return datetime.fromtimestamp(seconds, timezone.utc).isoformat().replace("+00:00", "Z")


# --- The door: every /api/ route is closed unless its function is marked open --------------------

class Agent(NamedTuple):
    """Whose key opened /mcp, and what it may see."""
    user: int
    key: str  # its hash, which no later key can have
    name: str
    read: bool
    emails: bool


AGENT = ("agent", "agent+read", "agent+read+emails")  # kinds of key that open /mcp and nothing under /api/; see agents.py
MAY = {"usage": re.compile(r"/api/ingest/usage"), "import": re.compile(r"/api/ingest/[a-z]+")}  # what a kind of key may post to


def open_to_all(route):
    route.open_to_all = True
    return route


def guard(request: Request) -> None:
    """Runs before every route of the app. Leaves whose data it is in request.state.user."""
    path = request.scope["path"]
    if not path.startswith("/api/") or getattr(request.scope.get("endpoint"), "open_to_all", False):
        return
    given = request.headers.get("authorization")
    if given is not None:
        request.state.user, request.state.who = by_key(given, request.method, path)
        return
    found = session_of(request)
    if not found:
        raise stop(401, "sign in first")
    # A tab still open as someone else must not send that person's changes here.
    if request.headers.get(PERSON) != found["tag"]:
        raise stop(409, "this page belongs to another account; load it again")
    request.state.user, request.state.session, request.state.who = found["user"], found["id"], ("device", found["name"])


def key_of(given: str | None, allowed) -> tuple:
    """The key's hash, person, kind and name, if it is one and allowed says yes to its kind."""
    kind, _, token = (given or "").partition(" ")
    now = int(time.time())
    with store.db() as con:
        row = con.execute("SELECT hash, user_id, may, name, used FROM keys WHERE hash = ?", (hashed(token.strip()),)).fetchone() if kind.lower() == "bearer" else None
        if not row:
            raise stop(401, "unknown key")
        if not allowed(row[2]):
            raise stop(403, "this key is not allowed to do that")
        if not row[4] or now - row[4] >= 60:
            con.execute("UPDATE keys SET used = ? WHERE hash = ?", (now, row[0]))
    return row[:4]


def by_key(given: str, method: str, path: str) -> tuple[int, tuple[str, str]]:
    _, user, _, name = key_of(given, lambda may: method == "POST" and may in MAY and MAY[may].fullmatch(path))
    return user, ("key", name)


def agent(given: str | None) -> Agent:
    """Who asks at /mcp. A sign-in counts for nothing there."""
    key, user, may, name = key_of(given, AGENT.__contains__)
    return Agent(user, key, name, may != "agent", may == AGENT[2])


def as_now(who: Agent) -> Agent | None:
    """What it may see by now; None if the key was removed since."""
    with store.db() as con:
        row = con.execute("SELECT may FROM keys WHERE hash = ? AND user_id = ?", (who.key, who.user)).fetchone()
    return row and who._replace(read=row[0] != "agent", emails=row[0] == AGENT[2])


def session_of(request: Request) -> dict | None:
    """The session its cookie names, if it still runs. Using it moves its end."""
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    now = int(time.time())
    with store.db() as con:
        row = con.execute("SELECT s.id, s.user_id, s.days, s.used, u.tag, u.username, s.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ?", (hashed(token),)).fetchone()
        if not row or now - row[3] >= (row[2] or MAX_COOKIE_DAYS) * DAY:
            return None
        if now - row[3] >= RENEW:
            con.execute("UPDATE sessions SET used = ? WHERE id = ?", (now, row[0]))
            request.state.renew = token, row[2]  # app.py's middleware sends the cookie again
    return {"id": row[0], "user": row[1], "tag": row[4], "username": row[5], "name": row[6]}


def set_cookie(answer, token: str, days: int | None) -> None:
    answer.set_cookie(COOKIE, token, max_age=min(days or MAX_COOKIE_DAYS, MAX_COOKIE_DAYS) * DAY, path="/", secure=True, httponly=True, samesite="strict")


def mark(password_hash: str, session: str) -> str:
    """Says that someone signed in on this browser, and with which session. It lets nobody in: it only gives this browser tries and places
    of its own (sign_in), so strangers can't use them up. Nothing is kept for it: only the server can work it out, a new password ends it, and
    it is one for each session, or a borrowed session could get tries without end."""
    return f"{session}.{hmac.new(password_hash.encode(), f'known {session}'.encode(), hashlib.sha256).hexdigest()}"


def set_mark(answer, tag: str, password_hash: str, token: str) -> None:
    """token: of the session. Its number wouldn't do: once it has ended, another session can get that."""
    answer.set_cookie(KNOWN + tag, mark(password_hash, hashed(token)[:16]), max_age=MAX_COOKIE_DAYS * DAY, path="/", secure=True, httponly=True, samesite="strict")


def marked(request: Request, tag: str, password_hash: str) -> str | None:
    """The session its mark for this person names, if the mark is real."""
    given = request.cookies.get(KNOWN + tag, "")
    session = given.partition(".")[0]
    return session if hmac.compare_digest(given.encode(), mark(password_hash, session).encode()) else None


def device_name(agent: str) -> str:
    browser = next((n for k, n in (("Edg", "Edge"), ("OPR/", "Opera"), ("Firefox/", "Firefox"), ("FxiOS", "Firefox"), ("CriOS", "Chrome"), ("Chrome/", "Chrome"), ("Safari/", "Safari")) if k in agent), "Browser")
    system = next((n for k, n in (("iPhone", "iPhone"), ("iPad", "iPad"), ("Android", "Android"), ("Windows", "Windows"), ("Mac OS", "Mac"), ("CrOS", "Chromebook"), ("Linux", "Linux")) if k in agent), "")
    return f"{browser} on {system}" if system else browser


def person(con: sqlite3.Connection, user: int) -> dict:
    tag, username = con.execute("SELECT tag, username FROM users WHERE id = ?", (user,)).fetchone()
    # first: what this browser kept from before there were accounts is this person's.
    return {"id": tag, "username": username, "first": user == 1}


def signed_in(con: sqlite3.Connection, user: int, request: Request) -> JSONResponse:
    """Starts a session on this device, in the caller's transaction, and answers with its cookie."""
    token, now = secret(), int(time.time())
    days, tag, password_hash = con.execute("SELECT session_days, tag, password_hash FROM users WHERE id = ?", (user,)).fetchone()
    con.execute("DELETE FROM sessions WHERE hash = ? OR used + coalesce(days, ?) * ? <= ?", (hashed(request.cookies.get(COOKIE, "")), MAX_COOKIE_DAYS, DAY, now))  # the one it replaces, and all that have ended
    con.execute("INSERT INTO sessions (user_id, hash, name, made, used, days) VALUES (?, ?, ?, ?, ?, ?)", (user, hashed(token), device_name(request.headers.get("user-agent", "")), now, now, days))
    answer = JSONResponse({"user": person(con, user)})
    set_cookie(answer, token, days)
    set_mark(answer, tag, password_hash, token)
    return answer


# --- Passwords ---------------------------------------------------------------------------------

hasher = PasswordHasher()
one_at_a_time = threading.Lock()  # each needs 64 MB for a moment
seats = threading.BoundedSemaphore(4)  # working or waiting; more than that are sent away, or they would hold up everyone
kept_seats = threading.BoundedSemaphore(4)  # for who has shown something already: a mark, a session or a link. Strangers can't fill these


def _hashing(work, name=None, stranger=False):
    """name: whose try this is. It counts only once there is a seat, so a busy server is never a wrong password."""
    places = seats if stranger else kept_seats
    if not places.acquire(blocking=False):
        raise Wait(2)
    try:
        if name is not None:
            tries.start(name)
        with one_at_a_time:
            return work()
    finally:
        places.release()


def make_hash(password: str) -> str:
    password = unicodedata.normalize("NFKC", password)  # the same letters typed on another device can arrive as other characters
    if not MIN_PASSWORD <= len(password) <= MAX_PASSWORD:
        raise stop(422, f"password: use {MIN_PASSWORD} to {MAX_PASSWORD} characters")
    return _hashing(lambda: hasher.hash(password))


NOBODY = hasher.hash(secret())  # checked when there is no such account, so the answer takes as long


def fits(known: str | None, password: str, name, stranger=False) -> bool:
    """One try at this password, counted for name."""
    def work():
        try:
            return hasher.verify(known or NOBODY, unicodedata.normalize("NFKC", password)) and known is not None
        except (Argon2Error, InvalidHashError):
            return False
    return _hashing(work, name, stranger)


class Wait(Exception):
    def __init__(self, seconds: float):
        self.seconds = max(1, int(seconds + 0.999))


class Tries:
    """Wrong tries per name: five are free, then 30 s, doubling to 15 minutes. In memory: a restart forgets them."""
    FREE, FIRST, MOST, KEPT, FORGET = 5, 30, 900, 10_000, DAY

    def __init__(self):
        self.lock, self.of = threading.Lock(), {}

    def start(self, name) -> None:
        """Counts the try before it is checked, so sending many at once gains nothing."""
        now = time.monotonic()
        with self.lock:
            count, until, last = self.of.get(name, (0, 0.0, now))
            if until > now:
                raise Wait(until - now)
            count = 1 if now - last > self.FORGET else count + 1
            if name not in self.of and len(self.of) >= self.KEPT:
                del self.of[min(self.of, key=lambda n: (self.of[n][0], self.of[n][2]))]
            self.of[name] = count, now + min(self.FIRST * 2 ** min(count - self.FREE, 10), self.MOST) if count >= self.FREE else 0.0, now

    def right(self, name) -> None:
        with self.lock:
            self.of.pop(name, None)


tries = Tries()


def confirm(user: int, body: "Body"):
    """The current password again, before something that would let a borrowed session stay, or your passkey's answer where the body
    is a Proof. Gives back what still_in has to find unchanged."""
    answer = getattr(body, "passkey", None)
    if (body.password is None) == (answer is None):
        raise stop(422, "password: send it or a passkey's answer, one of the two")
    if answer:
        import passkeys  # it is built on this file
        return passkeys.confirm(user, answer)
    with store.db() as con:
        (known,) = con.execute("SELECT password_hash FROM users WHERE id = ?", (user,)).fetchone()
    if not fits(known, body.password, ("confirm", user)):
        raise stop(403, "that is not your current password")
    tries.right(("confirm", user))
    return known


def still_in(con: sqlite3.Connection, request: Request, known=None) -> None:
    """First thing in a transaction that adds or changes a way in: this device may have been signed out, or the password
    changed or the passkey removed, while we were busy. Writing first also holds off others until we are done.
    known: what confirm gave back."""
    user = request.state.user
    if not con.execute("UPDATE sessions SET used = used WHERE id = ? AND user_id = ?", (request.state.session, user)).rowcount:
        raise stop(401, "sign in first")
    if isinstance(known, str):
        if not con.execute("SELECT 1 FROM users WHERE id = ? AND password_hash = ?", (user, known)).fetchone():
            raise stop(403, "that is not your current password")
    elif known:
        import passkeys
        if not passkeys.keep(con, known):
            raise stop(403, "that passkey didn't work")


# --- One-time links ----------------------------------------------------------------------------

def make_link(con: sqlite3.Connection, kind: str, user: int | None, lasts: int, email: str | None = None) -> str:
    """The token stands after the #, which browsers send to no server."""
    token, now = secret(), int(time.time())
    con.execute("DELETE FROM links WHERE ends <= ? OR (kind = ? AND user_id = ?)", (now, kind, user))  # one of a kind per person
    con.execute("INSERT INTO links (hash, kind, user_id, email, ends) VALUES (?, ?, ?, ?, ?)", (hashed(token), kind, user, email, now + lasts))
    return f"{URL}/#{kind}={token}"


def invite() -> tuple[str, bool]:
    """A link for a new account, and whether it takes over the data that is here without an owner."""
    with store.db() as con:
        (unowned,) = con.execute("SELECT min(id) FROM users WHERE username IS NULL").fetchone()
        return make_link(con, "invite", unowned, INVITE), unowned is not None


def first_link() -> str | None:
    """At the start, while nobody has an account: the link for the first one, for the log. Older ones end, so only the newest log helps."""
    with store.db() as con:
        if con.execute("SELECT 1 FROM users WHERE username IS NOT NULL").fetchone():
            return None
        con.execute("DELETE FROM links WHERE kind = 'invite'")
    return invite()[0]


def reset(username: str) -> str:
    with store.db() as con:
        row = con.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone()
        if not row:
            raise SystemExit(f"there is no account named {username}")
        return make_link(con, "reset", row[0], RESET)


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


Token = Field(min_length=1, max_length=200)
Password = Field(min_length=1, max_length=1024)


class LinkLook(Body):
    token: str = Token


class LinkUse(LinkLook):
    username: str | None = None
    password: str | None = Field(None, min_length=1, max_length=1024)
    email: str | None = None


GONE = "this link has been used or is too old; ask for a new one"


@routes.post("/api/links/look")
@open_to_all
def look_at_link(body: LinkLook):
    with store.db() as con:
        row = con.execute("SELECT l.kind, u.username FROM links l LEFT JOIN users u ON u.id = l.user_id WHERE l.hash = ? AND l.ends > ?", (hashed(body.token), int(time.time()))).fetchone()
    if not row:
        raise stop(410, GONE)
    return {"kind": row[0], "username": row[1]}


@routes.post("/api/links/use")
@open_to_all
def use_link(body: LinkUse, request: Request):
    """invite: username and password. reset: password. Both sign in. email: confirms the address the link was sent to.
    The link goes in the same transaction, so it works once."""
    kind = look_at_link(LinkLook(token=body.token))["kind"]
    if body.email is not None:
        check_address(body.email if kind == "invite" else None)
    if kind == "email":
        return confirm_address(body.token)
    if kind == "invite" and not USERNAME.fullmatch(body.username or ""):
        raise stop(422, "username: use up to 32 letters, digits, dots, dashes and underscores, starting with a letter or digit")
    if body.password is None:
        raise stop(422, "password: missing")
    password_hash = make_hash(body.password)
    try:
        with store.db() as con:
            row = con.execute("DELETE FROM links WHERE hash = ? AND ends > ? RETURNING user_id", (hashed(body.token), int(time.time()))).fetchone()
            if not row:
                raise stop(410, GONE)
            user = row[0]
            if kind == "invite":
                if user is None or not con.execute("SELECT 1 FROM users WHERE id = ? AND username IS NULL", (user,)).fetchone():
                    user = store.new_user(con)
                if not con.execute("SELECT 1 FROM users WHERE username IS NOT NULL").fetchone():
                    con.execute("DELETE FROM links WHERE kind = 'invite'")  # the one in the log too
                con.execute("UPDATE users SET username = ? WHERE id = ?", (body.username, user))
            con.execute("UPDATE users SET password_hash = ? WHERE id = ?", (password_hash, user))
            con.execute("DELETE FROM sessions WHERE user_id = ?", (user,))
            drop_mailed_links(con, user)
            waiting = make_link(con, "email", user, CONFIRM, body.email) if body.email else None
            (username,) = con.execute("SELECT username FROM users WHERE id = ?", (user,)).fetchone()
            answer = signed_in(con, user, request)
    except sqlite3.IntegrityError:
        raise stop(409, "username: already taken") from None  # nothing was changed, the link still works
    tries.right(username.lower())
    if waiting:
        send_confirmation(body.email, waiting)
    return answer


# --- Email -------------------------------------------------------------------------------------

def check_address(address: str | None) -> None:
    if address is None or not mail.on():
        raise stop(422, "email: not taken here")
    if not mail.valid(address):
        raise stop(422, "email: not an email address")


def drop_mailed_links(con: sqlite3.Connection, user: int) -> None:
    """With a new password or address, what was mailed before must not work: someone else may have asked for it."""
    con.execute("DELETE FROM links WHERE user_id = ? AND kind IN ('reset', 'email')", (user,))


def send_confirmation(address: str, link: str) -> None:
    mail.later(lambda: mail.send(address, "Confirm your dashboard email address",
                                 f"Open this link to use this address for password resets. It works once, for a day:\n\n{link}\n\nIf you didn't ask for this, do nothing.\n"))


def confirm_address(token: str) -> dict:
    """The address stands on the link itself, so a link can only confirm the one it was sent to."""
    with store.db() as con:
        row = con.execute("DELETE FROM links WHERE hash = ? AND kind = 'email' AND ends > ? RETURNING user_id, email", (hashed(token), int(time.time()))).fetchone()
        if not row:
            raise stop(410, GONE)
        con.execute("UPDATE users SET email = ? WHERE id = ?", (row[1], row[0]))
        con.execute("DELETE FROM links WHERE kind = 'reset' AND user_id = ?", (row[0],))  # sent to the old address
    return {"confirmed": True}


mailed: dict = {}  # (what for, person) -> when the last mail was made. In memory.
mailing = threading.Lock()


def too_soon(what: str, user: int, every: int) -> float:
    """Seconds left before this person may cause another such mail; 0: go ahead, and it counts from now."""
    with mailing:
        now = time.monotonic()
        left = mailed.get((what, user), -DAY) + every - now
        if left <= 0:
            mailed[what, user] = now
        return max(0, left)


def send_reset(name: str) -> None:
    """In the background: only here is it looked up whether there is such a person with an address."""
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")  # the address can't change between this look and the link
        row = con.execute("SELECT id, username, email FROM users WHERE username = ?", (name,)).fetchone()
        if not row or not row[2]:
            return
        user, username, address = row
        if too_soon("reset", user, MAIL_EVERY):
            return
        link = make_link(con, "reset", user, RESET)
    mail.send(address, "A new dashboard password",
              f"Open this link to choose a new password for {username}. It works once, for an hour:\n\n{link}\n\nIf you didn't ask for this, do nothing: your password is unchanged.\n")


class Forgot(Body):
    username: str = Field(min_length=1, max_length=200)


@routes.post("/api/forgot", status_code=202)
@open_to_all
def forgot(body: Forgot):
    if not mail.on():
        raise stop(404, "email is not set up here")
    mail.later(lambda: send_reset(body.username.strip().lower()))
    return {"ok": True}


# --- Signing in and out ------------------------------------------------------------------------

class SignIn(Body):
    username: str = Field(min_length=1, max_length=200)
    password: str = Password


@routes.get("/api/health")
@open_to_all
def health():
    with store.db():
        return {"ok": True}


@routes.get("/api/session")
@open_to_all
def get_session(request: Request, answer: Response):
    """Who is signed in here, and what the sign-in page should offer."""
    found = session_of(request)
    with store.db() as con:
        if found:  # also for browsers that signed in before there were marks, or before the password changed
            (password_hash,) = con.execute("SELECT password_hash FROM users WHERE id = ?", (found["user"],)).fetchone()
            set_mark(answer, found["tag"], password_hash, request.cookies[COOKIE])
        return {
            "user": person(con, found["user"]) if found else None,
            "accounts": con.execute("SELECT 1 FROM users WHERE username IS NOT NULL").fetchone() is not None,
            "url": URL,
            "email": mail.on(),
        }


@routes.post("/api/session")
@open_to_all
def sign_in(body: SignIn, request: Request):
    """Wrong tries count for the name, whoever makes them; but a browser they have signed in on before has a count and places of its own."""
    name = body.username.strip().lower()
    with store.db() as con:
        user, known, tag = con.execute("SELECT id, password_hash, tag FROM users WHERE username = ?", (name,)).fetchone() or (None, None, "")
    session = marked(request, tag, known or NOBODY)
    whose = ("known", user, session) if session else name
    if not fits(known, body.password, whose, stranger=not session):
        raise stop(401, "that username and password don't match")
    tries.right(whose)
    with store.db() as con:
        # Changed or removed while we were checking: then this was the old password.
        # A write, so no change can slip in between this look and the new session.
        if not con.execute("UPDATE users SET password_hash = password_hash WHERE id = ? AND password_hash = ?", (user, known)).rowcount:
            raise stop(401, "that username and password don't match")
        return signed_in(con, user, request)


@routes.delete("/api/session")
@open_to_all
def sign_out(request: Request):
    with store.db() as con:
        con.execute("DELETE FROM sessions WHERE hash = ?", (hashed(request.cookies.get(COOKIE, "")),))
    answer = JSONResponse({"user": None})
    answer.delete_cookie(COOKIE, path="/", secure=True, httponly=True, samesite="strict")
    return answer


# --- Your account, devices and keys ------------------------------------------------------------
# Every look at or change to someone's row names that person, so another's id is as unknown as a made-up one.

def named(name: str) -> str:
    name = name.strip()
    if not 1 <= len(name) <= MAX_NAME:
        raise stop(422, f"name: use 1 to {MAX_NAME} characters")
    return name


def row_id(text: str) -> int:
    """An id from the address; anything that can't be one is 0, which no row has."""
    return int(text) if re.fullmatch(r"[0-9]{1,18}", text) else 0


def account(request: Request) -> dict:
    user, now = request.state.user, int(time.time())
    with store.db() as con:
        username, email, days = con.execute("SELECT username, email, session_days FROM users WHERE id = ?", (user,)).fetchone()
        waiting = con.execute("SELECT email FROM links WHERE kind = 'email' AND user_id = ? AND ends > ?", (user, now)).fetchone()
        devices = con.execute(f"SELECT id, name, made, used, days FROM sessions WHERE user_id = ? AND {RUNNING} ORDER BY used DESC, id", (user, now)).fetchall()
        passkeys = con.execute("SELECT id, name, made, used FROM passkeys WHERE user_id = ? ORDER BY made, name", (user,)).fetchall()
        keys = con.execute("SELECT id, name, may, made, used FROM keys WHERE user_id = ? ORDER BY id", (user,)).fetchall()
    at = lambda t: None if t is None else when(t)
    return {
        "username": username, "email": email, "emailWaiting": waiting[0] if waiting else None, "days": days,
        "devices": [{"id": i, "name": n, "made": at(m), "used": at(u), "days": d, "current": i == request.state.session} for i, n, m, u, d in devices],
        "passkeys": [{"id": bytes_to_base64url(i), "name": n, "made": at(m), "used": at(u)} for i, n, m, u in passkeys],
        "keys": [{"id": i, "name": n, "may": may.partition("+")[0], "made": at(m), "used": at(u), **({"read": may != "agent", "emails": may == AGENT[2]} if may in AGENT else {})} for i, n, may, m, u in keys],
    }


Days = Field(ge=1, le=MAX_COOKIE_DAYS)  # null is no limit


class AccountChange(Body):
    days: int | None = Days


class DeviceChange(Body):
    name: str | None = Field(None, max_length=200)
    days: int | None = Field(None, ge=1, le=MAX_COOKIE_DAYS)


class Answer(Body):
    """What a passkey answered a challenge with (passkeys.py)."""
    id: str = Field(min_length=1, max_length=100)
    credential: dict


class Proof(Body):
    """A change your passkey approves as well as your password: a new key, letting an agent see more, the address for messages.
    The ways in and back in (password, email, passkeys) have no such body: with your PIN alone nobody can lock you out."""
    password: str | None = Field(None, min_length=1, max_length=1024)
    passkey: Answer | None = None


class NewPassword(Body):
    password: str = Password
    newPassword: str = Password


class NewEmail(Body):
    password: str = Password
    email: str | None


class NewKey(Proof):
    name: str = Field(min_length=1, max_length=200)
    may: Literal["usage", "import", "agent"]
    zone: str | None = Field(None, max_length=100)  # the browser's, for a profile without one: an agent's times need it
    read: bool = False  # an agent's, set right away: one proof is enough for both
    emails: bool = False


class Reading(Proof):
    """What an agent may see. Emails only along with the rest."""
    read: bool
    emails: bool


@routes.get("/api/account")
def get_account(request: Request):
    return account(request)


@routes.patch("/api/account")
def change_account(body: AccountChange, request: Request):
    with store.db() as con:
        con.execute("UPDATE users SET session_days = ? WHERE id = ?", (body.days, request.state.user))
    return account(request)


@routes.put("/api/account/password")
def change_password(body: NewPassword, request: Request):
    user = request.state.user
    known = confirm(user, body)
    new = make_hash(body.newPassword)
    with store.db() as con:
        still_in(con, request, known)
        con.execute("UPDATE users SET password_hash = ? WHERE id = ?", (new, user))
        con.execute("DELETE FROM sessions WHERE user_id = ? AND id != ?", (user, request.state.session))
        drop_mailed_links(con, user)
        (tag,) = con.execute("SELECT tag FROM users WHERE id = ?", (user,)).fetchone()
    answer = JSONResponse(account(request))
    set_mark(answer, tag, new, request.cookies[COOKIE])
    return answer


@routes.put("/api/account/email")
def change_email(body: NewEmail, request: Request):
    """A new address waits on its link; until that is opened the old one stays in use."""
    user = request.state.user
    if body.email is not None:
        check_address(body.email)
    known = confirm(user, body)
    link = None
    with store.db() as con:
        still_in(con, request, known)
        con.execute("DELETE FROM links WHERE kind = 'email' AND user_id = ?", (user,))
        if body.email is None:
            con.execute("UPDATE users SET email = NULL WHERE id = ?", (user,))
            drop_mailed_links(con, user)
        elif con.execute("SELECT email FROM users WHERE id = ?", (user,)).fetchone()[0] != body.email:
            if left := too_soon("confirm", user, CONFIRM_EVERY):
                raise Wait(left)  # and the address already waiting keeps its link
            link = make_link(con, "email", user, CONFIRM, body.email)
    if link:
        send_confirmation(body.email, link)
    return account(request)


@routes.patch("/api/devices/{id}")
def change_device(id: str, body: DeviceChange, request: Request):
    given, device = body.model_fields_set, row_id(id)
    name = named(body.name or "") if "name" in given else None
    with store.db() as con:
        mine = (device, request.state.user)
        # An ended one stays ended: more days must not bring it back.
        if not con.execute(f"UPDATE sessions SET name = coalesce(?, name) WHERE id = ? AND user_id = ? AND {RUNNING}", (name, *mine, int(time.time()))).rowcount:
            raise stop(404, "no such device")
        if "days" in given:
            (before,) = con.execute("SELECT days FROM sessions WHERE id = ? AND user_id = ?", mine).fetchone()
            con.execute("UPDATE sessions SET days = ? WHERE id = ? AND user_id = ?", (body.days, *mine))
            if device == request.state.session and before != body.days:
                request.state.renew = request.cookies[COOKIE], body.days  # the cookie has to last as long
    return account(request)


@routes.delete("/api/devices/{id}")
def remove_device(id: str, request: Request):
    with store.db() as con:
        if not con.execute("DELETE FROM sessions WHERE id = ? AND user_id = ?", (row_id(id), request.state.user)).rowcount:
            raise stop(404, "no such device")
    return account(request)


@routes.delete("/api/devices")
def remove_other_devices(request: Request):
    with store.db() as con:
        con.execute("DELETE FROM sessions WHERE user_id = ? AND id != ?", (request.state.user, request.state.session))
    return account(request)


@routes.post("/api/keys")
def make_key(body: NewKey, request: Request):
    user, name = request.state.user, named(body.name)
    if body.emails and not body.read or body.read and body.may != "agent":
        raise stop(422, "emails: needs read too" if body.emails and not body.read else "read: only an agent can")
    known = confirm(user, body)
    token = "sd_" + secret()
    with store.db() as con:
        still_in(con, request, known)
        if con.execute("SELECT count(*) FROM keys WHERE user_id = ?", (user,)).fetchone()[0] >= MAX_KEYS:
            raise stop(422, f"you can have {MAX_KEYS} keys; remove one first")
        if body.may == "agent":
            if con.execute("SELECT 1 FROM keys WHERE user_id = ? AND name = ? COLLATE NOCASE AND may LIKE 'agent%'", (user, name)).fetchone():
                raise stop(409, "name: another agent has it; the history tells them apart by name")
            if store.real_zone(body.zone or ""):
                con.execute("UPDATE users SET time_zone = ? WHERE id = ? AND time_zone IS NULL", (body.zone, user))
        con.execute("INSERT INTO keys (user_id, hash, name, may, made) VALUES (?, ?, ?, ?, ?)", (user, hashed(token), name, AGENT[body.read + body.emails] if body.may == "agent" else body.may, int(time.time())))
    return {**account(request), "key": token}  # shown this once; only its hash is kept


@routes.patch("/api/keys/{id}")
def change_reading(id: str, body: Reading, request: Request):
    """Seeing more needs the password or a passkey again, seeing less doesn't."""
    user, may = request.state.user, AGENT[body.read + body.emails]
    if body.emails and not body.read:
        raise stop(422, "emails: needs read too")
    known = confirm(user, body) if body.password or body.passkey else None
    with store.db() as con:
        still_in(con, request, known)
        row = con.execute("SELECT may FROM keys WHERE id = ? AND user_id = ?", (row_id(id), user)).fetchone()
        if not row or row[0] not in AGENT:
            raise stop(404, "no such agent")
        if may > row[0] and not known:
            raise stop(403, "that is not your current password")
        con.execute("UPDATE keys SET may = ? WHERE id = ? AND user_id = ?", (may, row_id(id), user))
    return account(request)


@routes.delete("/api/keys/{id}")
def remove_key(id: str, request: Request):
    with store.db() as con:
        if not con.execute("DELETE FROM keys WHERE id = ? AND user_id = ?", (row_id(id), request.state.user)).rowcount:
            raise stop(404, "no such key")
    return account(request)


# --- Commands ----------------------------------------------------------------------------------

# What a person has, besides their row in users. Every table with a user_id.
OWNED = ("items", "plan", "changes", "history", "mail", "sessions", "links", "keys", "passkeys")


def find(con: sqlite3.Connection, username: str) -> tuple[int, str]:
    row = con.execute("SELECT id, username FROM users WHERE username = ?", (username,)).fetchone()
    if not row:
        raise SystemExit(f"there is no account named {username}")
    return row


def list_accounts() -> None:
    with store.db() as con:
        rows = con.execute("""SELECT username, (SELECT max(used) FROM (SELECT used FROM sessions WHERE user_id = u.id
            UNION ALL SELECT used FROM keys WHERE user_id = u.id UNION ALL SELECT used FROM passkeys WHERE user_id = u.id))
            FROM users u WHERE username IS NOT NULL ORDER BY username""").fetchall()
    for username, used in rows:
        print(f"{username:32}  last used {when(used) if used else 'never'}")
    if not rows:
        print("there are no accounts yet")


def sign_out_everywhere(username: str | None) -> None:
    """None: everyone. Passkeys stay: they are a way to sign in, like the password."""
    with store.db() as con:
        where, args = (" WHERE user_id = ?", (find(con, username)[0],)) if username else ("", ())
        sessions, keys, links = (con.execute(f"DELETE FROM {t}{where}", args).rowcount for t in ("sessions", "keys", "links"))
    print(f"signed out: {sessions} devices, {keys} keys, {links} open links")


def remove(username: str) -> None:
    with store.db() as con:
        user, username = find(con, username)
        counts = {t: con.execute(f"SELECT count(*) FROM {t} WHERE user_id = ?", (user,)).fetchone()[0] for t in OWNED}
    print(f"This deletes the account {username} and all its data: {counts['items']} saved records, {counts['plan']} planned items, "
          f"{counts['sessions']} devices, {counts['keys']} keys, {counts['passkeys']} passkeys.")
    try:
        typed = input("Type the username to go on: ")
    except (EOFError, KeyboardInterrupt):
        typed = ""
    if typed.strip().lower() != username.lower():
        raise SystemExit("nothing was deleted")
    store._copy()
    with store.db() as con:
        for table in OWNED:
            con.execute(f"DELETE FROM {table} WHERE user_id = ?", (user,))
        con.execute("DELETE FROM users WHERE id = ?", (user,))
    print("deleted. backups/ holds a copy from before today's first change.")


def main(args: list[str]) -> None:
    if args == ["invite"]:
        link, takes_over = invite()
        print("Open this link to make " + ("the first account. It takes over the data already here, so use it yourself." if takes_over else "a new account."))
        print(f"It works once, for 7 days:\n\n{link}\n")
    elif len(args) == 2 and args[0] == "reset":
        print(f"Open this link to choose a new password. It works once, for an hour:\n\n{reset(args[1])}\n")
    elif args == ["list"]:
        list_accounts()
    elif len(args) == 2 and args[0] == "signout":
        sign_out_everywhere(None if args[1] == "--all" else args[1])
    elif len(args) == 2 and args[0] == "remove":
        remove(args[1])
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
