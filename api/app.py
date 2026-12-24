"""Local-only stub API for the student dashboard. No auth: bind to loopback only. See README.md."""
import copy
import json
import os
import shutil
import tempfile
import threading
from datetime import datetime, timezone
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT202012

HERE = Path(__file__).resolve().parent
CONTRACTS = HERE.parent / "contracts"
STATE = HERE / "data" / "state.json"  # {"snapshot": Snapshot, "applied": [mid, ...], "feed": see merge()}
BACKUP = HERE / "data" / "state.bak.json"  # the state before the last save
BASE = "https://sid.local/dashboard/"

registry = Registry().with_resources(
    (s["$id"], Resource.from_contents(s, DRAFT202012))
    for s in (json.loads(p.read_text("utf-8")) for p in CONTRACTS.glob("*.schema.json"))
)


def validator(schema: dict) -> Draft202012Validator:
    return Draft202012Validator(schema, registry=registry, format_checker=FormatChecker())


def ref(name: str) -> dict:
    return {"$ref": f"{BASE}{name}.schema.json"}


MUTATIONS_V = validator({"type": "array", "items": ref("mutation")})
INGEST = {  # kind -> (validator, snapshot key)
    "assignments": (validator({"type": "array", "items": ref("assignment")}), "assignments"),
    "exams": (validator({"type": "array", "items": ref("exam")}), "exams"),
    "events": (validator({"type": "array", "items": ref("event")}), "events"),
    "calendars": (validator({"type": "array", "items": ref("calendar")}), "calendars"),
    "usage": (validator(ref("usage")), "usage"),
}

FED = ("assignments", "exams", "events", "calendars")
# Fields that only make sense together: change one and the group is yours.
GROUPS = (("startsAt", "endsAt", "allDay"), ("status", "completedAt"))

lock = threading.Lock()
now = lambda: datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")  # noqa: E731


def read_state(path: Path) -> dict:
    """Raises ValueError or OSError if the file isn't a usable state."""
    st = json.loads(path.read_text("utf-8"))
    snap = st.get("snapshot") if isinstance(st, dict) else None
    lists = ("assignments", "exams", "events", "todos", "calendars")
    if not isinstance(snap, dict) or not isinstance(st.get("applied"), list) or not all(
        isinstance(snap.get(k), list) and all(isinstance(x, dict) and "id" in x for x in snap[k]) for k in lists
    ) or not isinstance(snap.get("usage"), dict):
        raise ValueError("not a state file")
    for k in ("emails", "plan"):  # a state from before these existed
        snap.setdefault(k, [])
    if "feed" not in st:
        # A seeded state nobody has changed is all feed. Otherwise nobody knows which parts are yours, so all of it is.
        st["feed"] = {k: {} if st["applied"] else {x["id"]: {"item": x} for x in copy.deepcopy(snap[k])} for k in FED}
    feed = st["feed"]
    if not isinstance(feed, dict) or not all(isinstance(feed.get(k), dict) and all(isinstance(f, dict) and isinstance(f.get("item"), dict) for f in feed[k].values()) for k in FED):
        raise ValueError("not a state file")
    return st


def load_state() -> dict:
    if not STATE.exists():
        snap = json.loads((CONTRACTS / "examples" / "snapshot.json").read_text("utf-8"))
        save_state({"snapshot": snap, "applied": []})
    try:
        return read_state(STATE)
    except ValueError as e:
        # Damaged: go back one save, and keep the damaged file. Never start over on the examples by itself.
        try:
            st = read_state(BACKUP)
        except (ValueError, OSError):
            raise HTTPException(503, f"{STATE.name} is damaged and there is no usable backup; fix or delete it") from e
        # Copies only: if this stops halfway, state.json must still exist (missing means "start over") and the backup stay whole.
        shutil.copyfile(STATE, STATE.with_name(f"state.damaged-{datetime.now():%Y%m%d-%H%M%S}.json"))
        shutil.copyfile(BACKUP, STATE)
        print(f"{STATE.name} was damaged; restored the save before it")
        return st


def save_state(st: dict) -> None:
    """Atomic: write a temp file in the same directory, then rename over the state file."""
    STATE.parent.mkdir(exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=STATE.parent, suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(st, f, indent=2)
        f.flush()
        os.fsync(f.fileno())
    if STATE.exists():
        shutil.copyfile(STATE, BACKUP)
    os.replace(tmp, STATE)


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
    elif t == "event.add":
        if not any(x["id"] == m["event"]["id"] for x in s["events"]):
            s["events"].append(m["event"])
    elif t == "event.update":
        for e in s["events"]:
            if e["id"] == m["targetId"]:
                e.update(m["patch"])  # JSON has no undefined; null clears notes
    elif t == "event.delete":
        s["events"] = [e for e in s["events"] if e["id"] != m["targetId"]]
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

def _groups(*items: dict):
    fields = dict.fromkeys(f for x in items for f in x if f != "sortOrder")
    return [g for g in GROUPS if fields.keys() & set(g)] + [(f,) for f in fields if not any(f in g for g in GROUPS)]


def _mine(old: dict, x: dict, group: tuple) -> bool:
    return any(old.get(f) != x.get(f) for f in group)


def merge(shown: list, feed: dict, new: list, in_use: frozenset | set = frozenset()) -> tuple[list, int]:
    """What to show after an import, and how many items it removed. Updates `feed` in place.

    feed: id -> {"item": as the feed last sent it, "gone": the feed dropped it and so did we, "order": its place then,
    "ordered": the list was in your own order then}.
    An id in feed that is neither shown nor gone is one you deleted.
    """
    sent = {x["id"]: x for x in new}
    reordered = any("sortOrder" in x and x["id"] in feed and x["sortOrder"] != feed[x["id"]]["item"]["sortOrder"] for x in shown) or any(f.get("ordered") for f in feed.values())
    out, removed = [], 0
    for x in shown:
        old, now_ = feed.get(x["id"], {}).get("item"), sent.get(x["id"])
        if old is None or now_ is None:
            if old is None or x["id"] in in_use or any(_mine(old, x, g) for g in _groups(old, x)):
                out.append(x)
            else:
                removed += 1
                feed[x["id"]].update(gone=True, order=x.get("sortOrder"), ordered=reordered)
            continue
        merged = dict(now_)
        for g in _groups(old, x, now_):
            if _mine(old, x, g):
                for f in g:
                    merged.pop(f, None)
                    if f in x:
                        merged[f] = x[f]
        if reordered:
            merged["sortOrder"] = x["sortOrder"]
        out.append(merged)
    have = {x["id"] for x in out}
    for x in new:
        old = feed.get(x["id"])
        if x["id"] not in have and (old is None or old.get("gone")):
            x = dict(x)
            if reordered:
                x["sortOrder"] = old["order"] if old else max((y["sortOrder"] for y in out), default=-1) + 1
            out.append(x)
    # Of something you deleted, keep the version you deleted: Undo brings that one back, and it must not look like your edit.
    have = {x["id"] for x in out}
    feed.update((i, {"item": x}) for i, x in sent.items() if i in have or i not in feed)
    return out, removed


def revive(st: dict, m: dict) -> None:
    """A change to an item the feed dropped before the change got here: bring the item back first."""
    key = m["type"].split(".")[0] + "s"
    if m["type"] == "assignment.reorder":  # only its place changed, so it stays away, but remembers the new one
        for n, i in enumerate(m["ids"]):
            if st["feed"][key].get(i, {}).get("gone"):
                st["feed"][key][i].update(order=n, ordered=True)
        return
    if m["type"] == "plan.put":
        kind, _, tid = m["ref"].partition(":")
        key, m = kind + "s", {"targetId": tid}
    old = st["feed"].get(key, {}).get(m.get("targetId") or m.get("event", {}).get("id"))
    if old and old.pop("gone", False):
        order = old.pop("order", None)
        if "targetId" in m:
            st["snapshot"][key].append({**old["item"], **({} if order is None else {"sortOrder": order})})


# --- HTTP -------------------------------------------------------------------------------------

app = FastAPI(title="student-dashboard stub API")
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"^http://(localhost|127\.0\.0\.1)(:\d+)?$",  # Vite dev/preview
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def explain(e):
    """The real reason inside a failed oneOf: the errors of the mutation type that was meant."""
    branches = {}
    for c in e.context or []:
        branches.setdefault(c.schema_path[0], []).append(c)
    meant = [b for b in branches.values() if not any(list(c.path) == ["type"] for c in b)]
    return [x for c in meant[0] for x in explain(c)] if len(meant) == 1 else [e]


async def body_of(request: Request, v: Draft202012Validator):
    """Parsed JSON body, or a 422 JSONResponse listing schema errors."""
    try:
        body = await request.json()
    except ValueError:
        return None, JSONResponse({"detail": ["body is not valid JSON"]}, status_code=422)
    errs = sorted(f"{'/'.join(map(str, e.absolute_path)) or '(root)'}: {e.message}"[:300] for top in v.iter_errors(body) for e in explain(top))
    if errs:
        return None, JSONResponse({"detail": errs[:10]}, status_code=422)
    return body, None


@app.get("/snapshot")
def get_snapshot():
    with lock:
        return load_state()["snapshot"]


@app.post("/mutations")
async def post_mutations(request: Request):
    body, err = await body_of(request, MUTATIONS_V)
    if err:
        return err
    with lock:
        st = load_state()
        applied = set(st["applied"])
        for m in body:
            if m["mid"] in applied:
                continue  # idempotent: already folded in, still acknowledged below
            revive(st, m)
            apply_mutation(st["snapshot"], m)
            applied.add(m["mid"])
            st["applied"].append(m["mid"])
        for e in st["snapshot"]["events"]:  # an event that came back needs its calendar
            revive(st, {"type": "calendar.use", "targetId": e["calendarId"]})
        if body:
            st["snapshot"]["generatedAt"] = now()
            save_state(st)
    return {"acknowledged": [m["mid"] for m in body]}


@app.post("/ingest/{kind}")
async def ingest(kind: str, request: Request, force: bool = False):
    if kind not in INGEST:
        return JSONResponse({"detail": [f"unknown kind {kind!r}; use {', '.join(INGEST)}"]}, status_code=404)
    v, key = INGEST[kind]
    body, err = await body_of(request, v)
    if err:
        return err
    removed = 0
    if key in FED and len({x["id"] for x in body}) < len(body):
        return JSONResponse({"detail": ["the same id appears twice; nothing was changed"]}, status_code=422)
    with lock:
        st = load_state()
        snap = st["snapshot"]
        if key not in FED:
            snap[key] = body
        else:
            if not body and snap[key]:
                return JSONResponse({"detail": ["an empty list never replaces a full one; nothing was changed"]}, status_code=409)
            in_use = {e["calendarId"] for e in snap["events"]} if key == "calendars" else {i for k, _, i in (p["ref"].partition(":") for p in snap["plan"]) if k + "s" == key}
            snap[key], removed = merge(snap[key], st["feed"][key], body, in_use)
            if removed > max(3, len(body)) and not force:
                return JSONResponse({"detail": [f"this would remove {removed} items and bring only {len(body)}, so it is probably cut off; nothing was changed. If it is right, send it again with ?force=true"]}, status_code=409)
        snap["generatedAt"] = now()
        save_state(st)
    return {"imported": kind, "count": len(body) if isinstance(body, list) else 1, "removed": removed}
