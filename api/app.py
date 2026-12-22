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
STATE = HERE / "data" / "state.json"  # {"snapshot": Snapshot, "applied": [mid, ...]}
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


# --- HTTP -------------------------------------------------------------------------------------

app = FastAPI(title="student-dashboard stub API")
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"^http://(localhost|127\.0\.0\.1)(:\d+)?$",  # Vite dev/preview
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


async def body_of(request: Request, v: Draft202012Validator):
    """Parsed JSON body, or a 422 JSONResponse listing schema errors."""
    try:
        body = await request.json()
    except ValueError:
        return None, JSONResponse({"detail": ["body is not valid JSON"]}, status_code=422)
    errs = sorted(f"{'/'.join(map(str, e.absolute_path)) or '(root)'}: {e.message}"[:300] for e in v.iter_errors(body))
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
            apply_mutation(st["snapshot"], m)
            applied.add(m["mid"])
            st["applied"].append(m["mid"])
        if body:
            st["snapshot"]["generatedAt"] = now()
            save_state(st)
    return {"acknowledged": [m["mid"] for m in body]}


@app.post("/ingest/{kind}")
async def ingest(kind: str, request: Request):
    if kind not in INGEST:
        return JSONResponse({"detail": [f"unknown kind {kind!r}; use {', '.join(INGEST)}"]}, status_code=404)
    v, key = INGEST[kind]
    body, err = await body_of(request, v)
    if err:
        return err
    with lock:
        st = load_state()
        st["snapshot"][key] = copy.deepcopy(body)
        st["snapshot"]["generatedAt"] = now()
        save_state(st)
    return {"replaced": kind, "count": len(body) if isinstance(body, list) else 1}
