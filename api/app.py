"""The student dashboard's API. Who may ask is decided in login.py. See README.md."""
import json
import logging
import os
import re
import sqlite3
import sys
import threading
import time
import zoneinfo
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import Depends, FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from jsonschema import Draft202012Validator, FormatChecker
from pydantic import Field
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT202012

import agents
import history
import login
import mailbox
import passkeys
import sheet
import store
import webhook
from history import differs, groups
from store import FED, now

HERE = Path(__file__).resolve().parent
CONTRACTS = HERE.parent / "contracts"
DIST = HERE.parent / "web" / "dist"  # the built app; without it this is only the API
BASE = "https://dashboard.example/"

registry = Registry().with_resources(
    (s["$id"], Resource.from_contents(s, DRAFT202012))
    for s in (json.loads(p.read_text("utf-8")) for p in CONTRACTS.glob("*.schema.json"))
)


def validator(schema: dict) -> Draft202012Validator:
    return Draft202012Validator(schema, registry=registry, format_checker=FormatChecker())


def ref(name: str) -> dict:
    return {"$ref": f"{BASE}{name}.schema.json"}


MUTATIONS_V = validator({"type": "array", "maxItems": 2000, "items": ref("mutation")})
# A change to the profile: any of its fields, null to clear one.
PROFILE_V = validator({**json.loads((CONTRACTS / "profile.schema.json").read_text("utf-8")), "$id": f"{BASE}profile-patch", "required": []})
ANY_V = validator({})
# What a spreadsheet may do: one row's changes, and what they replace, as it was when you looked.
SHEET_V = validator({"type": "object", "required": ["changes"], "additionalProperties": False, "properties": {"changes": {"type": "array", "maxItems": 5000, "items": {
    "type": "object", "required": ["mutations", "was"], "additionalProperties": False,
    "properties": {"mutations": {"type": "array", "minItems": 1, "maxItems": 2, "items": ref("mutation")}, "was": {"type": ["object", "null"]}}}}}})
SHEET = {"calendar.add", "event.addMany", "todo.rename", *(f"{k}.{do}" for k in ("assignment", "exam", "event", "todo") for do in ("add", "update", "setStatus"))}
INGEST = {  # kind -> (validator, snapshot key)
    "assignments": (validator({"type": "array", "items": ref("assignment")}), "assignments"),
    "exams": (validator({"type": "array", "items": ref("exam")}), "exams"),
    "events": (validator({"type": "array", "items": ref("event")}), "events"),
    "calendars": (validator({"type": "array", "items": ref("calendar")}), "calendars"),
    "usage": (validator(ref("usage")), "usage"),
}

SOURCE = re.compile(r"[a-z0-9][a-z0-9-]{0,31}")  # a source's name; its ids become "<name>:<id>"
DEFAULT_SOURCE = "import"  # its ids stay as they are
MAX_BODY, MAX_LISTS = 1_000_000, 20_000_000  # bytes; lists: what changes and imports may send
AT_ONCE = 3  # seconds of applying changes in one request; the rest is for the next
MAX_PREFS = 200_000  # bytes; far above what the app's settings come to
# Display settings merged key by key this many levels down (web/src/data/prefs.ts does the same). Everything else is replaced whole.
DEEPER = {"themes": 2, "order": 1}
OWN_CALENDAR = "cal-personal"  # yours: no source can take it, and any source's event may name it


# --- Python port of web/src/data/reduce.ts (keep in sync) -------------------------------------

def _set_status(items: list, tid: str, status: str, at: str) -> None:
    for x in items:
        if x["id"] == tid:
            x["status"] = status
            x["completedAt"] = at if status == "completed" else None


def _reorder(items: list, ids: list) -> None:
    pos = {i: n for n, i in enumerate(ids)}  # later duplicates win, like new Map()
    for x in items:
        if x["id"] in pos:
            x["sortOrder"] = pos[x["id"]]


def apply_mutation(s: dict, m: dict) -> None:
    """Fold one mutation into snapshot s in place. Unknown targets are ignored."""
    t = m["type"]
    if t == "assignment.setStatus":
        _set_status(s["assignments"], m["targetId"], m["status"], m["at"])
    elif t == "assignment.reorder":
        _reorder(s["assignments"], m["ids"])
    elif t == "exam.setStatus":
        _set_status(s["exams"], m["targetId"], m["status"], m["at"])
    elif t == "todo.add":
        if not any(x["id"] == m["todo"]["id"] for x in s["todos"]):
            top = max((x["sortOrder"] for x in s["todos"]), default=-1)
            s["todos"].append({**m["todo"], "sortOrder": top + 1})
    elif t == "todo.setStatus":
        _set_status(s["todos"], m["targetId"], m["status"], m["at"])
    elif t == "todo.reorder":
        _reorder(s["todos"], m["ids"])
    elif t in ("event.add", "assignment.add", "exam.add"):
        k = t.split(".")[0]
        if not any(x["id"] == m[k]["id"] for x in s[k + "s"]):
            s[k + "s"].append(m[k])
    elif t in ("event.update", "assignment.update", "exam.update"):
        for e in s[t.split(".")[0] + "s"]:
            if e["id"] == m["targetId"]:
                e.update(m["patch"])  # JSON has no undefined; null clears notes
    elif t in ("event.delete", "assignment.delete", "exam.delete", "todo.delete"):
        k = t.split(".")[0] + "s"
        s[k] = [e for e in s[k] if e["id"] != m["targetId"]]
    elif t == "event.addMany":
        have = {x["id"] for x in s["events"]}
        s["events"].extend({x["id"]: x for x in m["events"] if x["id"] not in have}.values())
    elif t == "event.updateMany":
        patches = {c["targetId"]: c["patch"] for c in m["changes"]}  # the same event twice: the last one counts
        for e in s["events"]:
            e.update(patches.get(e["id"], {}))
    elif t == "event.deleteMany":
        s["events"] = [e for e in s["events"] if e["id"] not in m["ids"]]
    elif t == "calendar.add":
        if all(c["id"] != m["calendar"]["id"] for c in s["calendars"]):
            s["calendars"].append(m["calendar"])
    elif t == "calendar.update":
        for c in s["calendars"]:
            if c["id"] == m["targetId"]:
                c.update(m["patch"])
    elif t == "calendar.delete":
        if m["targetId"] != OWN_CALENDAR and any(c["id"] == m["targetId"] for c in s["calendars"]):
            s["calendars"] = [c for c in s["calendars"] if c["id"] != m["targetId"]]
            if m["events"] == "delete":
                s["events"] = [e for e in s["events"] if e["calendarId"] != m["targetId"]]
            for e in s["events"]:
                if e["calendarId"] == m["targetId"]:
                    e["calendarId"] = OWN_CALENDAR
    elif t == "class.add":
        if m["name"] not in s["classes"]:
            s["classes"].append(m["name"])
    elif t == "class.rename":  # onto a name you already have: the two become one
        for x in s["assignments"] + s["exams"]:
            if x["course"] == m["from"]:
                x["course"] = m["to"]
        s["classes"] = list(dict.fromkeys(m["to"] if c == m["from"] else c for c in s["classes"]))
    elif t == "class.remove":
        s["classes"] = [c for c in s["classes"] if c != m["name"]]  # work keeps its class
    elif t == "plan.put":
        old = next((p for p in s["plan"] if p["ref"] == m["ref"]), None)
        rest = [p for p in s["plan"] if p["ref"] != m["ref"]]
        at = next((n for n, p in enumerate(rest) if p["ref"] == m["before"]), len(rest))
        rest.insert(at, {**(old or {}), "ref": m["ref"], "day": m["day"], "minutes": old and old["minutes"], "doneAt": None})
        s["plan"] = rest
    elif t == "plan.remove":
        s["plan"] = [p for p in s["plan"] if p["ref"] != m["ref"]]
    elif t == "plan.rename":
        for p in s["plan"]:
            if p["ref"] == m["ref"]:
                p["title"] = m["title"]
    elif t == "todo.rename":
        for x in s["todos"]:
            if x["id"] == m["targetId"]:
                x["text"] = m["text"]
    elif t in ("plan.length", "plan.setDone"):
        for p in s["plan"]:
            if p["ref"] == m["ref"]:
                p.update({"minutes": m["minutes"]} if t == "plan.length" else {"doneAt": m["at"] if m["done"] else None})
    elif t == "email.setStatus":
        _set_status(s["emails"], m["targetId"], m["status"], m["at"])
    elif t == "email.snooze":
        for e in s["emails"]:
            if e["id"] == m["targetId"]:
                e["snoozedUntil"] = m["until"]


# --- Imports: the rule is in docs/imports.md ---------------------------------------------------

def merge(shown: list, feed: dict, new: list, in_use: frozenset | set = frozenset(), ordered: bool = False) -> tuple[list, int]:
    """What to show after an import, and how many items it removed. Updates `feed` in place.

    feed: one source's memory; whatever isn't in it is left alone.
    feed: id -> {"item": as the feed last sent it, "gone": the feed dropped it and so did we, "order": its place then}.
    ordered: you have dragged the assignments. Until then they show by due date, so every imported one gets sortOrder 0.
    An id in feed that is neither shown nor gone is one you deleted.
    """
    sent = {x["id"]: x if ordered or "sortOrder" not in x else {**x, "sortOrder": 0} for x in new}
    out, removed, not_its = [], 0, {x["id"] for x in shown if x["id"] not in feed}  # not_its: yours, even if the feed uses the same id
    for x in shown:
        old, now_ = feed.get(x["id"], {}).get("item"), sent.get(x["id"])
        if old is None or now_ is None:
            if old is None or x["id"] in in_use or feed[x["id"]].get("kept") or any(differs(old, x, g) for g in groups(old, x)):
                out.append(x)
            else:
                removed += 1
                feed[x["id"]].update(gone=True, order=x.get("sortOrder") if ordered else None)
            continue
        merged = dict(now_)
        for g in groups(old, x, now_):
            if differs(old, x, g):
                for f in g:
                    merged.pop(f, None)
                    if f in x:
                        merged[f] = x[f]
        if ordered and "sortOrder" in x:
            merged["sortOrder"] = x["sortOrder"]
        out.append(merged)
    have = {x["id"] for x in out}
    for x in sent.values():
        old = feed.get(x["id"])
        if x["id"] not in have and (old is None or old.get("gone")):
            x = dict(x)
            if old and old.get("course") and x["course"] == old["item"]["course"]:  # renamed while it was away
                x["course"] = old["course"]
            if ordered and "sortOrder" in x:
                place = old and old.get("order")
                x["sortOrder"] = max((y["sortOrder"] for y in out), default=-1) + 1 if place is None else place
            out.append(x)
    # Of something you deleted, keep the version you deleted: Undo brings that one back, and it must not look like your edit.
    have = {x["id"] for x in out}
    feed.update((i, {"item": x}) for i, x in sent.items() if i not in not_its and (i in have or i not in feed))
    return out, removed


def remembered(st: dict, key: str, tid: str | None) -> dict | None:
    """The entry for this item in whichever source's memory has it."""
    return next((kinds[key][tid] for kinds in st["feed"].values() if tid in kinds.get(key, {})), None)


def drop_sample(st: dict) -> None:
    """Sample data (npm run api:seed) leaves with the first real import, so it never stands among your own."""
    if not st["feed"].pop(store.SAMPLE, None):
        return
    st["whole"] = True  # yours that stood among it changes too
    snap = st["snapshot"]
    for k in store.LISTS:
        snap[k] = [x for x in snap[k] if x["source"] != "mock"]
    if not any(c["id"] == OWN_CALENDAR for c in snap["calendars"]):
        snap["calendars"].append(store.personal())
    known = {c["id"] for c in snap["calendars"]}
    for e in snap["events"]:  # yours, put on a sample calendar
        if e["calendarId"] not in known:
            e["calendarId"] = OWN_CALENDAR
    if snap["usage"]["source"] == "mock":
        snap["usage"] = store.empty()["snapshot"]["usage"]
    left = {f"{k[:-1]}:{x['id']}" for k in ("assignments", "exams", "todos", "emails") for x in snap[k]}
    snap["plan"] = [p for p in snap["plan"] if p["ref"] in left]


def bring_calendars(st: dict) -> None:
    """An event needs its calendar, also one its source dropped since, or one that was undone."""
    calendars = st["snapshot"]["calendars"]
    for e in st["snapshot"]["events"]:
        revive(st, {"type": "calendar.use", "targetId": e["calendarId"]})
        if all(c["id"] != e["calendarId"] for c in calendars) and (old := remembered(st, "calendars", e["calendarId"])):
            calendars.append(dict(old["item"]))
    known = {c["id"] for c in calendars}
    for e in st["snapshot"]["events"]:  # yours, on a calendar you deleted since; a source's may still be on its way
        if e["calendarId"] not in known and not remembered(st, "events", e["id"]):
            e["calendarId"] = OWN_CALENDAR


def prefixed(body: list, key: str, source: str) -> list:
    """A named source's items under ids of its own, so two sources can't clash."""
    if source == DEFAULT_SOURCE:
        return [x for x in body if not (key == "calendars" and x["id"] == OWN_CALENDAR)]
    out = [{**x, "id": f"{source}:{x['id']}"} for x in body]
    if key == "events":
        for x in out:
            if x["calendarId"] != OWN_CALENDAR:
                x["calendarId"] = f"{source}:{x['calendarId']}"
    return out


def revive(st: dict, m: dict) -> None:
    """A change to an item the feed dropped before the change got here: bring the item back first."""
    if m["type"].startswith("class."):
        if m["type"] == "class.rename":  # what is away now brings nothing back, but comes back under the new name
            for kinds in st["feed"].values():
                for f in [*kinds.get("assignments", {}).values(), *kinds.get("exams", {}).values()]:
                    if f.get("gone") and f.get("course", f["item"]["course"]) == m["from"]:
                        f["course"] = m["to"]
        return
    if m["type"].endswith("Many"):
        for e in m.get("events", []):
            revive(st, {"type": "event.add", "event": e})
        for i in m.get("ids") or [c["targetId"] for c in m.get("changes", [])]:
            revive(st, {"type": "event.update", "targetId": i})
        return
    key = m["type"].split(".")[0] + "s"
    if m["type"] == "assignment.reorder":  # only its place changed, so it stays away, but remembers the new one
        st["ordered"] = True  # from now on the order is yours
        for n, i in enumerate(m["ids"]):
            f = remembered(st, key, i)
            if f and f.get("gone"):
                f.update(order=n)
        return
    if m["type"] == "plan.put":
        kind, _, tid = m["ref"].partition(":")
        key, m = kind + "s", {"targetId": tid}
    old = remembered(st, key, m.get("targetId") or m.get(key[:-1], {}).get("id"))
    if old and old.pop("gone", False):
        yours = {"sortOrder": old.pop("order", None), "course": old.pop("course", None)}
        if "targetId" in m:
            st["snapshot"][key].append({**old["item"], **{k: v for k, v in yours.items() if v is not None}})


def touched(st: dict, m: dict) -> dict:
    """{kind: ids} of what this change can add, change or take away, revive() included, for store.noting(). What only moves isn't in it."""
    kind, do = m["type"].split(".")
    snap = st["snapshot"]
    if kind == "class":
        out = {"classes": {m[f] for f in ("name", "from", "to") if f in m}}
        if do == "rename":
            for k in ("assignments", "exams"):
                out[k] = {x["id"] for x in snap[k] if x["course"] == m["from"]}
            out["away"] = {f"{k}:{i}" for kinds in st["feed"].values() for k in ("assignments", "exams") for i, f in kinds.get(k, {}).items() if f.get("gone")}
        return out
    if kind == "plan":
        where, _, tid = m["ref"].partition(":")
        return {f"{where}s": {tid}, "plan": {m["ref"]}}
    ids = {m["targetId"]} if "targetId" in m else {x["id"] for x in m.get("events") or [m[kind]] if x} if do in ("add", "addMany") else {c["targetId"] for c in m["changes"]} if do == "updateMany" else set(m["ids"]) if do == "deleteMany" else set()
    out = {f"{kind}s": ids, "plan": {f"{kind}:{i}" for i in ids}}
    if m["type"] == "calendar.delete":
        out["events"] = {e["id"] for e in snap["events"] if e["calendarId"] == m["targetId"]}
    return out


# --- HTTP -------------------------------------------------------------------------------------

def change(st: dict, m: dict) -> None:
    """One change made here, not on a page: new work goes to the end of your own order, or by date as long as you have none."""
    if m["type"] == "assignment.add":
        m["assignment"]["sortOrder"] = max((x["sortOrder"] for x in st["snapshot"]["assignments"]), default=-1) + 1 if st["ordered"] else 0
    revive(st, m)
    apply_mutation(st["snapshot"], m)


mcp = agents.Door(sys.modules[__name__], webhook.told)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        link = login.first_link()
    except (store.Damaged, sqlite3.Error) as e:  # start all the same: the page says what is wrong, and a copy can be put back
        logging.getLogger("uvicorn.error").error("the database can't be used: %s", e)
        link = None
    if link:
        print(f"\nNobody has an account yet. Open this link to make the first one. It works once, for 7 days or until the next start:\n\n{link}\n", flush=True)
    async with mcp.open():
        yield


# The guard stands before every route under /api/, also those added later; /mcp has a door of its own. No /docs: it would list the routes to strangers.
app = FastAPI(title="student-dashboard API", lifespan=lifespan, dependencies=[Depends(login.guard)], docs_url=None, redoc_url=None, openapi_url=None)
app.add_route("/mcp", mcp)
app.include_router(login.routes)
app.include_router(passkeys.routes)
app.include_router(history.routes)
app.include_router(mailbox.routes)
app.include_router(webhook.routes)


@app.middleware("http")
async def own_page_only(request: Request, call_next):
    """A browser may change things only from the app's own page, or any website you visit could. Tools send neither header."""
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        site, origin = request.headers.get("sec-fetch-site"), request.headers.get("origin")
        if site != "same-origin" if site else origin is not None and urlsplit(origin).netloc != request.headers.get("host"):
            return JSONResponse({"detail": ["changes are only taken from the dashboard's own page"]}, status_code=403)
        # Bodies are read before the guard runs, so this holds for strangers too.
        if "transfer-encoding" in request.headers:
            return JSONResponse({"detail": ["send the body's length with it"]}, status_code=411)
        if int(request.headers.get("content-length") or 0) > (MAX_LISTS if request.url.path.startswith(("/api/ingest/", "/api/mutations", "/api/sheet/apply")) else MAX_BODY):
            return JSONResponse({"detail": ["too large"]}, status_code=413)
    answer = await call_next(request)
    if not request.url.path.startswith(("/api/", "/mcp")):  # a built file's name changes with its content, so it can be kept; the page itself can't
        kept = request.url.path.startswith("/assets/") and answer.status_code == 200
        answer.headers["Cache-Control"] = "public, max-age=31536000, immutable" if kept else "no-cache"
    else:
        answer.headers["Cache-Control"] = "no-store"  # nobody's data stays behind in a browser's cache
        if renew := getattr(request.state, "renew", None):
            if not any(c.startswith(f"{login.COOKIE}=") for c in answer.headers.getlist("set-cookie")):
                login.set_cookie(answer, *renew)
    answer.headers["Content-Security-Policy"] = "frame-ancestors 'none'"  # no other site can show it inside a page of its own
    answer.headers["X-Content-Type-Options"] = "nosniff"
    answer.headers["Referrer-Policy"] = "same-origin"
    return answer


class Compressed(GZipMiddleware):
    """The app's own script and styles, under a third of the size on the way; its fonts are compressed already. Never the page or an answer of the API: how small something with a secret
    in it gets can give the secret away."""
    async def __call__(self, scope, receive, send) -> None:
        built = scope["type"] == "http" and scope["path"].startswith("/assets/") and scope["path"].endswith((".js", ".css"))
        await (super().__call__(scope, receive, send) if built else self.app(scope, receive, send))


app.add_middleware(Compressed)

# The names it answers to, without ports: a website can't point a name of its own at this machine and be let in.
HOSTS = [h.strip() for h in os.environ.get("ALLOWED_HOSTS", "").split(",") if h.strip()]
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", *HOSTS, urlsplit(login.URL).hostname])


@app.exception_handler(store.Damaged)
def damaged(_request: Request, e: store.Damaged):
    logging.getLogger("uvicorn.error").error("%s", e)  # not in the answer: it names files, and a stranger may be asking
    return JSONResponse({"detail": ["the database can't be used; the reason is in the app's log"]}, status_code=503)


@app.exception_handler(login.Wait)
def wait(_request: Request, e: login.Wait):
    return JSONResponse({"detail": [f"too many tries; wait {e.seconds} seconds"], "wait": e.seconds}, status_code=429, headers={"Retry-After": str(e.seconds)})


@app.exception_handler(store.Busy)
def busy(_request: Request, e: store.Busy):
    return JSONResponse({"detail": [f"your account has kept the server busy; try again in {e.seconds} seconds"]}, status_code=429, headers={"Retry-After": str(e.seconds)})


@app.exception_handler(RequestValidationError)
def not_valid(_request: Request, e: RequestValidationError):
    """Like the other 422s, and without FastAPI's copy of what was sent: that can hold a password."""
    return JSONResponse({"detail": [f"{'/'.join(map(str, x['loc'][1:])) or '(root)'}: {x['msg']}"[:300] for x in e.errors()[:10]]}, status_code=422)


def by(request: Request, via: str | None = None, source: str = DEFAULT_SOURCE) -> tuple[str, str]:
    """Who is changing something, for the history."""
    how, name = request.state.who
    return via or how, name if source == DEFAULT_SOURCE else f"{name}, {source}"


def current_user(request: Request) -> int:
    """Whose data a request gets. Every route asks here and nowhere else; login.guard has checked it."""
    return request.state.user


def explain(e):
    """The real reason inside a failed oneOf: the errors of the mutation type that was meant."""
    branches = {}
    for c in e.context or []:
        branches.setdefault(c.schema_path[0], []).append(c)
    meant = [b for b in branches.values() if not any(list(c.path) == ["type"] for c in b)]
    return [x for c in meant[0] for x in explain(c)] if len(meant) == 1 else [e]


async def sent(request: Request) -> bytes:
    """The body. The routes themselves are plain functions, which run in threads: while one works, the others still answer."""
    return await request.body()


def body_of(data: bytes, v: Draft202012Validator):
    """Parsed JSON body, or a 422 JSONResponse listing schema errors."""
    try:
        body = json.loads(data)
        json.dumps(body, ensure_ascii=False, allow_nan=False).encode()  # NaN or half an emoji would be saved, and then never load again
    except (ValueError, RecursionError):
        return None, JSONResponse({"detail": ["body is not valid JSON"]}, status_code=422)
    errs = sorted(f"{'/'.join(map(str, e.absolute_path)) or '(root)'}: {e.message}"[:300] for top in v.iter_errors(body) for e in explain(top))
    if errs:
        return None, JSONResponse({"detail": errs[:10]}, status_code=422)
    return body, None


@app.get("/api/snapshot")
def get_snapshot(user: int = Depends(current_user)):
    with store.turn(user):
        store.sweep()
        snap = store.load(user)["snapshot"]
        mailbox.show(user, snap)
    return JSONResponse(snap)  # plain data already: FastAPI's own encoder would walk through all of it first


@app.get("/api/profile")
def get_profile(user: int = Depends(current_user)):
    with store.turn(user):
        return store.profile(user)


@app.patch("/api/profile")
def patch_profile(data: bytes = Depends(sent), user: int = Depends(current_user)):
    body, err = body_of(data, PROFILE_V)
    if err:
        return err
    body = {k: v.strip() or None if isinstance(v, str) else v for k, v in body.items()}  # only spaces: cleared
    if body.get("timeZone") and not store.real_zone(body["timeZone"]):
        return JSONResponse({"detail": ["timeZone: not a time zone such as America/New_York"]}, status_code=422)
    with store.turn(user):
        p = {**store.profile(user), **body}
        if body:
            store.set_profile(user, p)
    return p


def merged(old, new, depth: int):
    if depth and isinstance(old, dict) and isinstance(new, dict):
        return {**old, **{k: merged(old.get(k), v, depth - 1) for k, v in new.items()}}
    return new


def too_large():
    return JSONResponse({"detail": ["preferences: too large to save"]}, status_code=413)


# The display settings. What they mean is the web app's business: it checks them as it reads them.
@app.get("/api/prefs")
def get_prefs(user: int = Depends(current_user)):
    with store.turn(user):
        return JSONResponse({"prefs": store.prefs(user)})


@app.patch("/api/prefs")
def patch_prefs(data: bytes = Depends(sent), user: int = Depends(current_user)):
    if len(data) > MAX_PREFS:
        return too_large()
    body, err = body_of(data, ANY_V)
    if err:
        return err
    if not isinstance(body, dict):
        return JSONResponse({"detail": ["preferences: send a JSON object"]}, status_code=422)
    with store.turn(user):
        old = store.prefs(user)
        new = {**old, **{k: merged(old.get(k), v, DEEPER.get(k, 0)) for k, v in body.items()}}
        if len(json.dumps(new, ensure_ascii=False).encode()) > MAX_PREFS:
            return too_large()
        if body:
            store.set_prefs(user, new)
    return JSONResponse({"prefs": new})  # as it is: FastAPI's own encoder gives up on deep nesting


@app.post("/api/mutations")
def post_mutations(request: Request, data: bytes = Depends(sent), user: int = Depends(current_user)):
    """A long list may be taken in part: what isn't acknowledged is to be sent again. Others wait meanwhile, and the page for its answer."""
    body, err = body_of(data, MUTATIONS_V)
    if err:
        return err
    done = []
    with store.turn(user):
        began, st = time.monotonic(), store.load(user)
        applied = set(st["applied"])
        for m in body:
            if done and time.monotonic() - began > AT_ONCE:
                break
            done.append(m["mid"])
            if m["mid"] in applied:
                continue  # idempotent: already folded in, still acknowledged below
            with store.noting(st, touched(st, m), m["at"]):
                revive(st, m)
                apply_mutation(st["snapshot"], m)
            applied.add(m["mid"])
            st["applied"].append(m["mid"])
        store.mark(st)
        bring_calendars(st)
        if body:
            st["snapshot"]["generatedAt"] = now()
            store.save(user, st, who=by(request))
    return {"acknowledged": done}


@app.post("/api/ingest/{kind}")
def ingest(kind: str, request: Request, force: bool = False, source: str = DEFAULT_SOURCE, data: bytes = Depends(sent), user: int = Depends(current_user)):
    if not SOURCE.fullmatch(source):
        return JSONResponse({"detail": ["source: use up to 32 of a-z, 0-9 and -, not starting with -; nothing was changed"]}, status_code=422)
    if kind not in INGEST:
        return JSONResponse({"detail": [f"unknown kind {kind!r}; use {', '.join(INGEST)}"]}, status_code=404)
    v, key = INGEST[kind]
    body, err = body_of(data, v)
    if err:
        return err
    removed = added = 0
    if key in FED and len({x["id"] for x in body}) < len(body):
        return JSONResponse({"detail": ["the same id appears twice; nothing was changed"]}, status_code=422)
    with store.turn(user, store.EACH_KEY if request.state.who[0] == "key" else None):
        st = store.load(user)
        drop_sample(st)
        snap = st["snapshot"]
        if key not in FED:
            snap[key] = body
        else:
            items = prefixed(body, key, source)
            feed = store.memory(st["feed"], source)
            others = [kinds for name, kinds in st["feed"].items() if name != source]
            # Only a default-source id that itself holds a ":" can land here.
            if any(x["id"] in kinds.get(key, {}) for kinds in others for x in items):
                return JSONResponse({"detail": ["an id belongs to another source already; nothing was changed"]}, status_code=409)
            if not items and any(x["id"] in feed[key] for x in snap[key]):
                return JSONResponse({"detail": ["an empty list never replaces a full one; nothing was changed"]}, status_code=409)
            in_use = {e["calendarId"] for e in snap["events"]} if key == "calendars" else {i for k, _, i in (p["ref"].partition(":") for p in snap["plan"]) if k + "s" == key}
            had = {x["id"] for x in snap[key]}
            snap[key], removed = merge(snap[key], feed[key], items, in_use, st["ordered"])
            added = sum(x["id"] not in had for x in snap[key])
            if removed > max(3, len(items)) and not force:
                return JSONResponse({"detail": [f"this would remove {removed} items and bring only {len(items)}, so it is probably cut off; nothing was changed. If it is right, send it again with ?force=true"]}, status_code=409)
        bring_calendars(st)
        snap["generatedAt"] = now()
        store.save(user, st, who=by(request, "import", source))
    return {"imported": kind, "count": len(body) if isinstance(body, list) else 1, "added": added, "removed": removed}


class Undo(login.Body):
    run: int | None = None
    last: int | None = None  # with run: the newest entry that was on screen, so nothing newer goes along
    ids: list[int] | None = Field(None, min_length=1, max_length=10_000)


@app.post("/api/history/undo")
def undo(body: Undo, request: Request, user: int = Depends(current_user)):
    if (body.run is None) == (body.ids is None):
        return JSONResponse({"detail": ["send run or ids"]}, status_code=422)
    with store.turn(user):
        with store.db() as con:
            found = history.entries(con, user, "run = ? AND id <= ?", (history.an_id(body.run), history.an_id(body.last or history.MOST))) if body.ids is None else history.entries(con, user, "id IN (SELECT value FROM json_each(?))", (json.dumps(body.ids),))
            planned = history.planned(con, user, [e["id"] for e in found])
        if len(found) < len(set(body.ids or [1])):
            return JSONResponse({"detail": ["no such change"]}, status_code=404)
        st = store.load(user)
        had = {e["id"] for e in st["snapshot"]["emails"]}
        done, left = history.undo(st, found, planned)
        mailbox.undone(user, st, found, had)
        bring_calendars(st)
        if done or left:
            st["snapshot"]["generatedAt"] = now()
            store.save(user, st, who=by(request, "undo"))
    return {"undone": done, "left": left}


# --- Spreadsheets: what a row means is in sheet.py -----------------------------------------------------

reading = threading.Lock()  # one file at a time: a big one takes memory


@app.exception_handler(sheet.Bad)
def unreadable(_request: Request, e: sheet.Bad):
    return JSONResponse({"detail": [str(e)]}, status_code=422)


def in_zone(zone: str) -> zoneinfo.ZoneInfo:
    if not store.real_zone(zone):
        raise sheet.Bad("zone: not a time zone such as America/New_York")
    return zoneinfo.ZoneInfo(zone)


def yours(user: int) -> tuple[dict, dict]:
    with store.turn(user):
        return store.load(user)["snapshot"], store.prefs(user)


@app.get("/api/sheet")
def get_sheet(zone: str, empty: bool = False, user: int = Depends(current_user)):
    """empty: only the tabs and their headings, to fill in."""
    where = in_zone(zone)
    snap, prefs = (store.empty()["snapshot"], {}) if empty else yours(user)
    return Response(sheet.export(snap, prefs.get("calendarLooks"), where), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


@app.post("/api/sheet/preview")
def preview_sheet(zone: str, chosen: str = "{}", course: str = "", first: str = "", until: str = "", data: bytes = Depends(sent), user: int = Depends(current_user)):
    """chosen: the kind and columns you corrected, as JSON: {"0": {"kind": "exams", "columns": ["title", null, "date"]}}.
    first, until: when classes start and end, for a schedule that only names weekdays."""
    try:
        picked = json.loads(chosen)
        assert isinstance(picked, dict) and all(isinstance(t, dict) and t.get("kind") in (None, *sheet.KINDS) for t in picked.values())
    except (ValueError, RecursionError, AssertionError):
        return JSONResponse({"detail": ["chosen: not what the last preview offered"]}, status_code=422)
    where = in_zone(zone)
    snap, prefs = yours(user)
    if not reading.acquire(timeout=5):
        return JSONResponse({"detail": ["The server is busy with another file. Try again in a moment."]}, status_code=429)
    began = time.monotonic()
    try:
        return JSONResponse(sheet.preview(data, snap, prefs.get("calendarLooks"), where, 1 if prefs.get("weekStart") == 1 else 0, picked, course, first, until))
    finally:
        reading.release()
        store.spend(user, time.monotonic() - began)  # others wait for this one too


@app.post("/api/sheet/apply")
def apply_sheet(request: Request, data: bytes = Depends(sent), user: int = Depends(current_user)):
    body, err = body_of(data, SHEET_V)
    if err:
        return err
    if any(m["type"] not in SHEET for c in body["changes"] for m in c["mutations"]):
        return JSONResponse({"detail": ["a spreadsheet can only add and change; nothing was changed"]}, status_code=422)
    done, left, run = 0, [], None
    with store.turn(user):
        st = store.load(user)
        snap, applied = st["snapshot"], set(st["applied"])
        used = {e["calendarId"] for c in body["changes"] for m in c["mutations"] for e in (m.get("events") or [m.get("event") or m.get("patch") or {}]) if "calendarId" in e}
        for c in body["changes"]:
            first = c["mutations"][0]
            if first["mid"] in applied:
                done += 1  # sent twice
                continue
            if first["type"] == "calendar.add" and first["calendar"]["id"] not in used:
                continue  # what would have stood on it was left out
            if c["was"] is not None:
                item = next((x for x in snap[first["type"].split(".")[0] + "s"] if x["id"] == first.get("targetId")), None)
                why = "it was deleted in the meantime" if item is None else "it was changed in the meantime" if any(differs(item, c["was"], (f,)) for f in c["was"]) else None
                if why:
                    left.append({"title": (item or c["was"]).get("title") or (item or c["was"]).get("text") or "An item", "why": why})
                    continue
            for m in c["mutations"]:
                with store.noting(st, touched(st, m)):
                    change(st, m)
                applied.add(m["mid"])
                st["applied"].append(m["mid"])
            done += 1
        store.mark(st)
        bring_calendars(st)
        if st["steps"]:
            snap["generatedAt"] = now()
            store.save(user, st, who=by(request, "import", "spreadsheet"))
            with store.db() as con:
                run = con.execute("SELECT max(run) FROM history WHERE user_id = ?", (user,)).fetchone()[0]
    return {"done": done, "left": left, "run": run}


if DIST.is_dir():
    app.frontend("/", directory=DIST, fallback=None)
