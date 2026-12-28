"""Messages to you: a short signed note to an address of yours when an agent changed your things, or left something unclear.

In the open format of standardwebhooks.com, which Hermes takes as it is. Off until WEBHOOK_HOSTS names the hosts that may be sent to, and
until you set an address in Settings. A message says what changed, on one line each, and never what is in an email. The routes are listed in README.md.
"""
import base64
import hashlib
import hmac
import http.client
import json
import logging
import os
import re
import secrets
import ssl
import threading
import time
from datetime import datetime
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Request
from pydantic import Field

import agents
import login
import sheet
import store

routes = APIRouter()
WAITS = (0, 10, 45)  # seconds before each try; then it is dropped
SETTLE = 600  # seconds an agent has to settle what was unclear
TIMEOUT, MOST = 10, 5  # seconds for one step of a try; things named in one message
PLACES, ASKED = 3, 100  # per person: messages on their way at once, more are dropped; per agent: what is unclear
running: dict[threading.Thread, int] = {}  # -> whose message it sends
log = logging.getLogger("uvicorn.error")


# --- Where to -------------------------------------------------------------------------------------

def hosts() -> list[str]:
    """What the person running the server allows: "host" for the usual ports 443 and 80, or "host:port"."""
    return [h.strip().lower() for h in os.environ.get("WEBHOOK_HOSTS", "").split(",") if h.strip()]


def target(url: str) -> tuple[str, str, int, str]:
    """scheme, host, port and path, if it may be sent to. Anyone with an account could otherwise reach into the server's own network."""
    try:
        u = urlsplit(url)
        usual = {"http": 80, "https": 443}.get(u.scheme)
        port = u.port or usual
        fine = usual and u.hostname and u.username is None and u.password is None and not u.fragment and len(url) <= 500 and re.fullmatch(r"[!-~]+", url)
    except ValueError:
        fine = False
    if not fine:
        raise login.stop(422, "url: write it as https://host/path")
    if not (f"{u.hostname}:{port}" in hosts() or (port in (80, 443) and u.hostname in hosts())):
        raise login.stop(422, f"url: not an address on the list; messages can go to {', '.join(hosts()) or 'no host yet'}")
    return u.scheme, u.hostname, port, (u.path or "/") + (f"?{u.query}" if u.query else "")


def post(url: str, body: bytes, headers: dict) -> int:
    """One try, as it was asked for: no redirects, no proxy, and of the answer only its number."""
    scheme, host, port, path = target(url)
    con = http.client.HTTPSConnection(host, port, timeout=TIMEOUT, context=ssl.create_default_context()) if scheme == "https" else http.client.HTTPConnection(host, port, timeout=TIMEOUT)
    try:
        con.request("POST", path, body, headers)
        return con.getresponse().status
    finally:
        con.close()


def signed(secret: str, body: bytes, tid: str) -> dict:
    """The time and the id are signed too, so a copy of a message can't be passed off as a new one."""
    at = str(int(time.time()))
    mark = hmac.new(base64.b64decode(secret.removeprefix("whsec_")), f"{tid}.{at}.".encode() + body, hashlib.sha256).digest()
    return {"content-type": "application/json", "webhook-id": tid, "webhook-timestamp": at, "webhook-signature": f"v1,{base64.b64encode(mark).decode()}"}


def try_once(hook: dict, body: bytes, tid: str) -> str:
    """Why it didn't arrive, in plain words; empty if it did."""
    try:
        code = post(hook["url"], body, signed(hook["secret"], body, tid))
        return "" if 200 <= code < 300 else f"it answered {code}"
    except login.HTTPException:
        return "that host is not allowed any more"
    except TimeoutError:
        return "it took too long to answer"
    except ssl.SSLError:
        return "its certificate is not valid"
    except (OSError, http.client.HTTPException):
        return "it can't be reached"


def message(kind: str, text: str, agent: str = "") -> bytes:
    return json.dumps({"type": f"dashboard.{kind}", "timestamp": store.now(), "data": {"text": text, "agent": agent}}, ensure_ascii=False).encode()


# --- Kept with the person ----------------------------------------------------------------------------

def kept(user: int) -> dict | None:
    with store.db() as con:
        row = con.execute("SELECT webhook FROM users WHERE id = ?", (user,)).fetchone()
    return json.loads(row[0]) if row and row[0] else None


def note(user: int, tid: str, why: str) -> None:
    """How the last one went, unless the address changed meanwhile."""
    with store.db() as con:
        con.execute("UPDATE users SET webhook = json_set(webhook, '$.last', json(?)) WHERE id = ? AND json_extract(webhook, '$.id') = ?", (json.dumps({"at": store.now(), "why": why}), user, tid))


def later(user: int, kind: str, text: str, agent: str) -> None:
    """Sends it in the background, up to three times. kind: which switch it goes by."""
    hook = kept(user) if hosts() else None
    if not hook or not hook[kind]:
        return
    if list(running.values()).count(user) >= PLACES:
        return note(user, hook["id"], "too many at once, so one was left out")
    body, tid = message(kind, text, agent), f"msg_{secrets.token_hex(12)}"  # the same id each time, so a second one can be told from a repeat

    def work():
        try:
            for wait in WAITS:
                time.sleep(wait)
                if not (why := try_once(hook, body, tid)):
                    break
            note(user, hook["id"], why)
        except Exception as e:
            log.error("webhook: a message could not be sent (%s)", type(e).__name__)
        finally:
            running.pop(thread, None)

    thread = threading.Thread(target=work, daemon=True)
    running[thread] = user
    thread.start()


# --- What is said --------------------------------------------------------------------------------------

def line(text) -> str:
    return agents.line(text, 80)


def _when(kind: str, x: dict, zone: ZoneInfo) -> str:
    c = sheet.cells(kind, x, zone, {})
    return " ".join(filter(None, (c.get("date"), c.get("start"))))


def changed(user: int, agent: str, steps: list, zone: ZoneInfo, renamed: list) -> list[str]:
    """What an agent did to things that aren't only its own, and every exam or due date it moved. One line per thing, or per repeating event."""
    whole: dict = {}  # an item changed twice in one call: its first before and its last after
    for _, kind, item, before, after in steps:
        if kind in (*sheet.KINDS, "calendars"):  # emails stay out of messages, and the plan is the agent's to fill
            whole[kind, item] = (whole.get((kind, item), (before,))[0], after)
    out = [f"Class “{line(a)}” is now “{line(b)}”" for a, b in renamed]
    many: dict = {}  # a repeating event -> how many of its meetings, and what is said of the first
    with store.db() as con:
        for (kind, item), (a, b) in whole.items():
            # Its own: it added it, and nobody else has touched it since.
            hands = con.execute("SELECT via IN ('agent', 'undo') AND name = ?, before IS NULL FROM history WHERE user_id = ? AND kind = ? AND item = ? ORDER BY id", (agent, user, kind, item)).fetchall()
            own = hands and hands[0][1] and all(its for its, _ in hands)
            name = f"“{line((b or a or {}).get('title') or (b or a or {}).get('text') or (b or a or {}).get('name'))}”"
            if a is None:
                if b and not own:  # it was here before, so this brought it back
                    out.append(f"{name}: restored")
                continue
            if b is None:
                said = None if own else f"{name}: deleted"
            else:
                moved = kind in ("assignments", "exams", "events") and _when(kind, a, zone) != _when(kind, b, zone)
                parts = [f"{_when(kind, a, zone)} → {_when(kind, b, zone)}"] if moved and (not own or kind != "events") else []
                if not own:
                    old = a.get("title") or a.get("text") or a.get("name")
                    parts += [f"was “{line(old)}”"] if old != (b.get("title") or b.get("text") or b.get("name")) else []
                    parts += [f"class {line(a['course'])} → {line(b['course'])}"] if a.get("course") != b.get("course") and (a["course"], b["course"]) not in renamed else []
                    parts += ["done" if b["status"] == "completed" else "not done any more"] if a.get("status") != b.get("status") else []
                    rest = [w for f, w in (("location", "room"), ("url", "link"), ("notes", "notes"), ("calendarId", "calendar"), ("color", "color")) if (a.get(f) or None) != (b.get(f) or None)]
                    parts += [f"new {', '.join(rest)}"] if rest else []
                    parts += ["new end"] if kind in ("exams", "events") and not moved and a["endsAt"] != b["endsAt"] else []
                said = f"{name}: {', '.join(parts)}" if parts else None
            if said and (series := a.get("series")):
                many.setdefault((series, b is None), []).append(said)
            elif said:
                out.append(said)
    out += [f"{x[0]}" + (f" (and {len(x) - 1} more meetings)" if len(x) > 1 else "") for x in many.values()]
    return out


def told(who: login.Agent, steps: list, call) -> None:
    """After a call of an agent's (agents.Call). Whatever goes wrong here must not look like a failed call."""
    try:
        if steps and hosts() and (did := changed(who.user, who.name, steps, call.zone, call.renamed)):
            later(who.user, "changed", f"{line(who.name)} changed your dashboard.\n" + "\n".join(did[:MOST]) + (f"\nand {len(did) - MOST} more" if len(did) > MOST else ""), line(who.name))
        hook = kept(who.user) if call.unsettled and hosts() else None
        with settling:
            touched = {item for _, _, item, _, _ in steps}
            for k in [k for k, w in waiting.items() if k[:2] == (who.user, who.name) and (k[2] in call.settled or w["near"] in touched)]:
                del waiting[k]
            if hook and hook["unclear"]:
                for asked, title, near, tid in call.unsettled[:ASKED - sum(k[:2] == (who.user, who.name) for k in waiting)]:
                    waiting[who.user, who.name, asked] = {"text": f"{title}, which may be your “{near}”", "near": tid, "who": who, "until": time.monotonic() + SETTLE}
                if waiting and not watching:
                    watching.append(True)
                    threading.Thread(target=watch, daemon=True).start()
    except Exception as e:
        log.error("webhook: a message could not be made (%s)", type(e).__name__)


waiting: dict = {}  # what is unclear: (person, agent, (kind, name, date)) -> what to say, the id of the one it may be, and until when it can be settled. In memory.
settling = threading.Lock()
watching: list = []  # holds something while watch() runs


def watch() -> None:
    """One for everyone, as long as something waits: tells what an agent asked about and never settled."""
    while True:
        with settling:
            now = time.monotonic()
            late: dict = {}
            for k in [k for k, w in waiting.items() if w["until"] <= now]:
                late.setdefault(k[:2], []).append(waiting.pop(k))
            if not waiting and not late:
                return watching.clear()
            pause = max(0.05, min((w["until"] for w in waiting.values()), default=now) - now)
        for (user, name), asked in late.items():
            try:
                if login.as_now(asked[0]["who"]):  # a key removed meanwhile: its agent has nothing more to say
                    later(user, "unclear", f"{line(name)} didn’t save, because it was unclear:\n" + "\n".join(w["text"] for w in asked[:MOST]) + (f"\nand {len(asked) - MOST} more" if len(asked) > MOST else ""), line(name))
            except Exception as e:
                log.error("webhook: a message could not be made (%s)", type(e).__name__)
        time.sleep(min(pause, 30))


# --- Settings --------------------------------------------------------------------------------------------

def shown(user: int, **more) -> dict:
    hook = kept(user) or {}
    return {"hosts": hosts(), "url": hook.get("url"), "changed": hook.get("changed", True), "unclear": hook.get("unclear", True), "last": hook.get("last"), **more}


class Address(login.Body):
    password: str = login.Password
    url: str | None = Field(max_length=500)  # null: no messages any more


class Switches(login.Body):
    changed: bool
    unclear: bool


@routes.get("/api/webhook")
def get_webhook(request: Request):
    return shown(request.state.user)


@routes.put("/api/webhook")
def set_webhook(body: Address, request: Request):
    """A new address gets a new secret, shown this once."""
    user, secret = request.state.user, None
    if body.url is not None:
        target(body.url)
    known = login.confirm(user, body.password)
    with store.db() as con:
        login.still_in(con, request, known)
        if body.url is not None:
            secret = "whsec_" + base64.b64encode(secrets.token_bytes(24)).decode()
            old = json.loads(con.execute("SELECT webhook FROM users WHERE id = ?", (user,)).fetchone()[0] or "{}")
            hook = {"id": secrets.token_hex(8), "url": body.url, "secret": secret, "changed": old.get("changed", True), "unclear": old.get("unclear", True), "last": None}
        con.execute("UPDATE users SET webhook = ? WHERE id = ?", (json.dumps(hook) if secret else None, user))
    return shown(user, **({"secret": secret} if secret else {}))


@routes.patch("/api/webhook")
def switch_webhook(body: Switches, request: Request):
    with store.db() as con:
        if not con.execute("UPDATE users SET webhook = json_set(webhook, '$.changed', json(?), '$.unclear', json(?)) WHERE id = ? AND webhook IS NOT NULL", (json.dumps(body.changed), json.dumps(body.unclear), request.state.user)).rowcount:
            raise login.stop(404, "set an address first")
    return shown(request.state.user)


@routes.post("/api/webhook/test")
def test_webhook(request: Request):
    user = request.state.user
    hook = kept(user) if hosts() else None
    if not hook:
        raise login.stop(404, "set an address first")
    if left := login.too_soon("webhook", user, 5):
        raise login.Wait(left)
    note(user, hook["id"], try_once(hook, message("test", "This is a test from your dashboard."), f"msg_{secrets.token_hex(12)}"))
    return shown(user)
