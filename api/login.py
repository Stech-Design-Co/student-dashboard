"""Who is asking: accounts, sessions, one-time links and keys. The routes are listed in README.md.

`python -m login invite`            prints a link that makes an account (the first one takes over the data already here)
`python -m login reset <username>`  prints a link for a new password
"""
import hashlib
import os
import re
import secrets
import sqlite3
import sys
import threading
import time
import unicodedata
from datetime import datetime, timezone
from urllib.parse import urlsplit

from argon2 import PasswordHasher
from argon2.exceptions import Argon2Error, InvalidHashError
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

import store

URL = os.environ.get("DASHBOARD_URL", "").strip().rstrip("/") or "http://localhost:8787"  # links, email and passkeys use it, never the request's own host
if urlsplit(URL).scheme not in ("http", "https") or not urlsplit(URL).hostname or urlsplit(URL).path:
    raise SystemExit("DASHBOARD_URL: give the address without a path, such as https://my-server.example.ts.net")
COOKIE = "__Host-dashboard"  # browsers keep a __Host- cookie only when it is Secure and belongs to this one address
PERSON = "x-dashboard-user"  # which person the page is showing
DAY = 86_400
MAX_COOKIE_DAYS = 400  # browsers allow no more
RENEW = 3600  # "last used" is written at most this often
DAYS = 30  # a new account's devices, until changed
INVITE, RESET = 7 * DAY, 3600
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
        request.state.user = by_key(given, request.method, path)
        return
    found = session_of(request)
    if not found:
        raise stop(401, "sign in first")
    # A tab still open as someone else must not send that person's changes here.
    if request.headers.get(PERSON) != found["tag"]:
        raise stop(409, "this page belongs to another account; load it again")
    request.state.user, request.state.session = found["user"], found["id"]


def by_key(given: str, method: str, path: str) -> int:
    kind, _, token = given.partition(" ")
    now = int(time.time())
    with store.db() as con:
        row = con.execute("SELECT id, user_id, may, used FROM keys WHERE hash = ?", (hashed(token.strip()),)).fetchone() if kind.lower() == "bearer" else None
        if not row:
            raise stop(401, "unknown key")
        if method != "POST" or row[2] not in MAY or not MAY[row[2]].fullmatch(path):
            raise stop(403, "this key is not allowed to do that")
        if not row[3] or now - row[3] >= 60:
            con.execute("UPDATE keys SET used = ? WHERE id = ?", (now, row[0]))
    return row[1]


def session_of(request: Request) -> dict | None:
    """The session its cookie names, if it still runs. Using it moves its end."""
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    now = int(time.time())
    with store.db() as con:
        row = con.execute("SELECT s.id, s.user_id, s.days, s.used, u.tag, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ?", (hashed(token),)).fetchone()
        if not row or now - row[3] >= (row[2] or MAX_COOKIE_DAYS) * DAY:
            return None
        if now - row[3] >= RENEW:
            con.execute("UPDATE sessions SET used = ? WHERE id = ?", (now, row[0]))
            request.state.renew = token, row[2]  # app.py's middleware sends the cookie again
    return {"id": row[0], "user": row[1], "tag": row[4], "username": row[5]}


def set_cookie(answer, token: str, days: int | None) -> None:
    answer.set_cookie(COOKIE, token, max_age=min(days or MAX_COOKIE_DAYS, MAX_COOKIE_DAYS) * DAY, path="/", secure=True, httponly=True, samesite="strict")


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
    (days,) = con.execute("SELECT session_days FROM users WHERE id = ?", (user,)).fetchone()
    con.execute("DELETE FROM sessions WHERE hash = ? OR used + coalesce(days, ?) * ? <= ?", (hashed(request.cookies.get(COOKIE, "")), MAX_COOKIE_DAYS, DAY, now))  # the one it replaces, and all that have ended
    con.execute("INSERT INTO sessions (user_id, hash, name, made, used, days) VALUES (?, ?, ?, ?, ?, ?)", (user, hashed(token), device_name(request.headers.get("user-agent", "")), now, now, days))
    answer = JSONResponse({"user": person(con, user)})
    set_cookie(answer, token, days)
    return answer


# --- Passwords ---------------------------------------------------------------------------------

hasher = PasswordHasher()
one_at_a_time = threading.Lock()  # each needs 64 MB for a moment
seats = threading.BoundedSemaphore(4)  # working or waiting; more than that are sent away, or they would hold up everyone


def _hashing(work):
    if not seats.acquire(blocking=False):
        raise Wait(2)
    try:
        with one_at_a_time:
            return work()
    finally:
        seats.release()


def make_hash(password: str) -> str:
    password = unicodedata.normalize("NFKC", password)  # the same letters typed on another device can arrive as other characters
    if not MIN_PASSWORD <= len(password) <= MAX_PASSWORD:
        raise stop(422, f"password: use {MIN_PASSWORD} to {MAX_PASSWORD} characters")
    return _hashing(lambda: hasher.hash(password))


NOBODY = hasher.hash(secret())  # checked when there is no such account, so the answer takes as long


def fits(known: str | None, password: str) -> bool:
    def work():
        try:
            return hasher.verify(known or NOBODY, unicodedata.normalize("NFKC", password)) and known is not None
        except (Argon2Error, InvalidHashError):
            return False
    return _hashing(work)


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


def confirm(user: int, password: str) -> None:
    """The current password again, before something that would let a borrowed session stay."""
    tries.start(("confirm", user))
    with store.db() as con:
        (known,) = con.execute("SELECT password_hash FROM users WHERE id = ?", (user,)).fetchone()
    if not fits(known, password):
        raise stop(403, "that is not your current password")
    tries.right(("confirm", user))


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
    password: str | None = Password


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
    """invite: username and password. reset: password. Signs in. The link goes in the same transaction, so it works once."""
    kind = look_at_link(LinkLook(token=body.token))["kind"]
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
                con.execute("UPDATE users SET username = ? WHERE id = ?", (body.username, user))
            con.execute("UPDATE users SET password_hash = ? WHERE id = ?", (password_hash, user))
            con.execute("DELETE FROM sessions WHERE user_id = ?", (user,))
            (username,) = con.execute("SELECT username FROM users WHERE id = ?", (user,)).fetchone()
            answer = signed_in(con, user, request)
    except sqlite3.IntegrityError:
        raise stop(409, "username: already taken") from None  # nothing was changed, the link still works
    tries.right(username.lower())
    return answer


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
def get_session(request: Request):
    """Who is signed in here, and what the sign-in page should offer."""
    found = session_of(request)
    with store.db() as con:
        return {
            "user": person(con, found["user"]) if found else None,
            "accounts": con.execute("SELECT 1 FROM users WHERE username IS NOT NULL").fetchone() is not None,
            "url": URL,
            "email": False,
        }


@routes.post("/api/session")
@open_to_all
def sign_in(body: SignIn, request: Request):
    name = body.username.strip().lower()
    tries.start(name)
    with store.db() as con:
        user, known = con.execute("SELECT id, password_hash FROM users WHERE username = ?", (name,)).fetchone() or (None, None)
    if not fits(known, body.password):
        raise stop(401, "that username and password don't match")
    tries.right(name)
    with store.db() as con:
        # Changed or removed while we were checking: then this was the old password.
        if not con.execute("SELECT 1 FROM users WHERE id = ? AND password_hash = ?", (user, known)).fetchone():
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


# --- Commands ----------------------------------------------------------------------------------

def main(args: list[str]) -> None:
    if args == ["invite"]:
        link, takes_over = invite()
        print("Open this link to make " + ("the first account. It takes over the data already here, so use it yourself." if takes_over else "a new account."))
        print(f"It works once, for 7 days:\n\n{link}\n")
    elif len(args) == 2 and args[0] == "reset":
        print(f"Open this link to choose a new password. It works once, for an hour:\n\n{reset(args[1])}\n")
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
