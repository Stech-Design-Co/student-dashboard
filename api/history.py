"""History: what changed, undoing it, and what was deleted. store.py writes the entries while it saves, so nothing gets round them.

An entry is one item before and after one change; an empty before means added, an empty after deleted. Entries are never rewritten:
an undo is a change like any other, with entries of its own. Only erasing takes them away. The routes are listed in README.md.
"""
import json
import time
from datetime import datetime

from fastapi import APIRouter, Request
from pydantic import Field

import store
from login import Body, stop, when

routes = APIRouter()
PAGE = 30  # runs in one answer
DAY = 86400
MOST = 2**62  # above every id, and still a number SQLite takes
CHOICES = (90, 365)  # days; and forever
# Fields that only make sense together: change one and the group is yours.
GROUPS = (("startsAt", "endsAt", "allDay"), ("status", "completedAt"))
KEEPABLE = ("assignments", "exams", "events", "todos", "emails")  # what "deleted" lists; classes and plans come back by undoing


# --- Comparing two versions of an item ----------------------------------------------------------

def groups(*items: dict):
    fields = dict.fromkeys(f for x in items for f in x if f not in store.PLACE)
    return [g for g in GROUPS if fields.keys() & set(g)] + [(f,) for f in fields if not any(f in g for g in GROUPS)]


def _moment(field: str, v):
    """The same moment can be written with another offset: that isn't an edit."""
    return datetime.fromisoformat(v) if field.endswith("At") and isinstance(v, str) else v


def differs(a: dict, b: dict, group: tuple) -> bool:
    return any(a.get(f) != b.get(f) and _moment(f, a.get(f)) != _moment(f, b.get(f)) for f in group)


def _same(a: dict, b: dict) -> bool:
    return not any(differs(a, b, g) for g in groups(a, b))


# --- Undo ---------------------------------------------------------------------------------------

WORDS = {("startsAt", "endsAt", "allDay"): "time", ("status", "completedAt"): "resolved or not", ("dueAt",): "due date", ("calendarId",): "calendar", ("course",): "class"}


def title(kind: str, item: str, x: dict, snap: dict) -> str:
    if kind == "plan":
        where, _, tid = item.partition(":")
        x = {"title": x.get("title")} if x.get("title") else next((y for y in snap[where + "s"] if y["id"] == tid), {})
    return x.get("title") or x.get("text") or x.get("subject") or x.get("name") or "something since deleted"


def _place(rows: list, x: dict, key: str) -> None:
    """Back before what it stood before, if that is still there."""
    after = x.pop("next", None)
    rows.insert(next((n for n, y in enumerate(rows) if y[key] == after), len(rows)), x)


def _memory(st: dict, kind: str, item: str) -> list[dict]:
    """What the feeds remember of it."""
    return [kinds[kind][item] for kinds in st["feed"].values() if item in kinds.get(kind, {})]


def undo(st: dict, entries: list[dict], planned: dict) -> tuple[int, list[dict]]:
    """Takes entries back, given newest first. What was changed again since stays as it is: how many were undone, and what was left alone and why.
    planned: ref -> the last entry, other than these, that put it in the plan."""
    snap, done, left = st["snapshot"], 0, []
    for e in entries:
        kind, item, before, after = e["kind"], e["item"], e["before"], e["after"]
        why = None
        if kind == "away":
            where, _, tid = item.partition(":")
            for f in _memory(st, where, tid):
                if f.get("gone") and f.get("course", f["item"]["course"]) == after["course"]:
                    f["course"] = before["course"]
            continue
        if kind == "classes":
            names = snap["classes"]
            if (item in names) == bool(before):
                why = "it is there again" if before else "it is gone already"
            elif before:
                names.insert(min(before["place"], len(names)), item)
            else:
                names.remove(item)
        else:
            key, rows = "ref" if kind == "plan" else "id", snap[kind]
            now = next((x for x in rows if x[key] == item), None)
            if not after:  # it was deleted
                if now:
                    why = "it is there again"
                elif kind == "plan":
                    _place(rows, dict(before), key)
                else:
                    rows.append(dict(before))
                    for f in _memory(st, kind, item):  # from now on it stays, whether its feed still has it or not
                        f["kept"] = "gone" if f.pop("gone", False) else "deleted"  # what it was, should this be undone too
                        f.pop("order", None), f.pop("course", None)
            elif now is None:
                why = "it was deleted since" if before else "it is gone already"
            elif not before:  # it was added
                if not _same(now, after):
                    why = "it was changed since"
                elif planned.get(ref := f"{kind[:-1]}:{item}", 0) > e["id"] and any(p["ref"] == ref for p in snap["plan"]):
                    why = "it is in your plan"
                elif kind == "calendars" and any(x["calendarId"] == item for x in snap["events"]):
                    why = "it still has events"
                else:
                    rows.remove(now)
                    for f in _memory(st, kind, item):
                        if f.pop("kept", None) == "gone":  # its feed dropped it, not you: it may come back from there
                            f.update(gone=True, order=now.get("sortOrder") if st["ordered"] else None)
                            if now.get("course") != f["item"].get("course"):
                                f["course"] = now["course"]
            else:
                moved, kept = False, []
                for g in groups(before, after):
                    if not differs(before, after, g) or not differs(now, before, g):
                        continue
                    if differs(now, after, g):
                        kept.append(WORDS.get(g, g[0]))
                        continue
                    for f in g:
                        now.pop(f, None)
                        if f in before:
                            now[f] = before[f]
                    moved = True
                if kind == "plan" and moved and before["day"] != after["day"]:
                    rows.remove(now)
                    _place(rows, {**now, "next": before.get("next")}, key)
                if kept:
                    left.append({"title": title(kind, item, now, snap), "why": f"changed since: {', '.join(kept)}"})
                if not moved:
                    continue
        if why:
            left.append({"title": title(kind, item, after or before, snap), "why": why})
        else:
            done += 1
    return done, left


def planned(con, user: int, but: list[int]) -> dict:
    return dict(con.execute("SELECT item, max(id) FROM history WHERE user_id = ? AND kind = 'plan' AND after IS NOT NULL AND id NOT IN (SELECT value FROM json_each(?)) GROUP BY item", (user, json.dumps(but))))


def entries(con, user: int, where: str, args: tuple) -> list[dict]:
    """Newest first. A planned thing has only a ref, so it gets the name of what it stands for: as it is, or as it last was."""
    rows = con.execute(f"SELECT id, at, kind, item, before, after FROM history WHERE user_id = ? AND {where} ORDER BY id DESC", (user, *args)).fetchall()
    found = [{"id": i, "at": when(at), "kind": k, "item": t, "before": b and json.loads(b), "after": a and json.loads(a)} for i, at, k, t, b, a in rows]
    names: dict = {}
    for e in found:
        if e["kind"] == "plan":
            ref = e["item"]
            if ref not in names:
                kind, _, tid = ref.partition(":")
                x = (con.execute("SELECT shown FROM items WHERE user_id = ? AND kind = ? AND id = ? AND shown IS NOT NULL", (user, kind + "s", tid)).fetchone()
                     or con.execute("SELECT coalesce(after, before) FROM history WHERE user_id = ? AND kind = ? AND item = ? ORDER BY id DESC LIMIT 1", (user, kind + "s", tid)).fetchone())
                names[ref] = x and next((v for f in ("title", "text", "subject") if (v := json.loads(x[0]).get(f))), None)
            e["title"] = (e["after"] or e["before"]).get("title") or names[ref]
    return found


# --- How things stood at some moment: the past days of the daily plan --------------------------------

def _then(rows: list, moment: float, now: dict | None) -> dict | None:
    """One item as it stood: after the last change made by then, else what the first later one replaced, else as it is now.
    rows: its entries as (at, before, after), by id. Ids, not times, tell which is last: a change made offline carries the
    earlier time it was made, so it belongs to that day, and ids put two of one second in order."""
    if not rows:
        return now
    text = next((after for at, _, after in reversed(rows) if at <= moment), False)
    text = rows[0][1] if text is False else text
    return text and json.loads(text)


def stood(con, user: int, snap: dict, moment: float) -> dict:
    """The plan as it stood then, in its order, and only the things it points at. Sample data is not in History, so not in this.
    The order is today's, with every later change to the plan taken back, newest first, to where the thing stood before it."""
    # next: what stood behind it before this change. SQLite reads it out: far quicker than parsing every entry here.
    changes = con.execute("SELECT item, at, before, after, json_extract(before, '$.next') FROM history WHERE user_id = ? AND kind = 'plan' ORDER BY id", (user,)).fetchall()
    rows: dict = {}
    for ref, at, before, after, _ in changes:
        rows.setdefault(ref, []).append((at, before, after))
    order = [p["ref"] for p in snap["plan"]]
    for ref, at, before, _, behind in reversed(changes):
        if at > moment:
            if ref in order:
                order.remove(ref)
            if before:
                order.insert(order.index(behind) if behind in order else len(order), ref)
    here = {p["ref"]: p for p in snap["plan"]}
    plan = {ref: x for ref in dict.fromkeys((*order, *rows)) if (x := _then(rows.get(ref), moment, here.get(ref)))}
    out: dict = {"plan": []}
    things: dict = {}
    for kind in ("assignment", "exam", "todo", "email"):
        ids = [ref.partition(":")[2] for ref in plan if ref.startswith(f"{kind}:")]
        was: dict = {}
        for item, at, before, after in con.execute("SELECT item, at, before, after FROM history WHERE user_id = ? AND kind = ? AND item IN (SELECT value FROM json_each(?)) ORDER BY id", (user, f"{kind}s", json.dumps(ids))):
            was.setdefault(item, []).append((at, before, after))
        now = {x["id"]: x for x in snap[f"{kind}s"]}
        out[f"{kind}s"] = [x for i in ids if (x := _then(was.get(i), moment, now.get(i))) and x.get("source") != "mock"]
        things.update((f"{kind}:{x['id']}", x) for x in out[f"{kind}s"])
    out["plan"] = [{f: v for f, v in x.items() if f != "next"} for ref, x in plan.items() if ref in things]
    return out


@routes.get("/api/plan")
def past_plan(until: str, request: Request):
    """since: when History begins for this person. plan: null before then, never a guess."""
    try:
        moment = datetime.fromisoformat(until)
    except ValueError:
        moment = None
    if not moment or not moment.tzinfo:
        raise stop(422, "until: a moment such as 2027-01-22T02:59:59Z")
    user = request.state.user
    with store.turn(user):
        snap = store.load(user)["snapshot"]
        with store.db() as con:
            first = con.execute("SELECT at FROM history WHERE user_id = ? ORDER BY id LIMIT 1", (user,)).fetchone()
            (days,) = con.execute("SELECT history_days FROM users WHERE id = ?", (user,)).fetchone()
            # What is older than you keep History may not have been taken out yet: it counts as gone all the same.
            since = first and max(first[0], int(time.time()) - days * DAY if days else 0)
            plan = stood(con, user, snap, moment.timestamp()) if first and moment.timestamp() >= since else None
    return {"since": when(since) if first else None, "plan": plan}


def an_id(n: int) -> int:
    """A number someone sent, as one SQLite takes; no entry has the ones that are cut."""
    return max(-1, min(n, MOST))


# --- Looking, erasing, and how long it is kept ----------------------------------------------------

@routes.get("/api/history")
def runs(request: Request, before: int = MOST):
    with store.db() as con:
        rows = con.execute("""SELECT run, max(id) AS last, min(at), max(at), via, name, count(*),
            sum(before IS NULL AND kind NOT IN ('plan', 'classes')), sum(after IS NULL AND kind NOT IN ('plan', 'classes')), sum(before IS NULL AND kind = 'plan'), sum(after IS NULL AND kind = 'plan'),
            coalesce(sum(before IS NOT NULL AND after IS NOT NULL AND ((json_extract(after, '$.status') = 'completed' AND json_extract(before, '$.status') = 'todo')
              OR (json_extract(after, '$.doneAt') IS NOT NULL AND json_extract(before, '$.doneAt') IS NULL))), 0)
            FROM history WHERE user_id = ? AND kind != 'away' GROUP BY run HAVING last < ? ORDER BY last DESC LIMIT ?""", (request.state.user, an_id(before), PAGE + 1)).fetchall()
        only = {e["id"]: e for e in entries(con, request.state.user, f"id IN ({','.join(str(r[1]) for r in rows if r[6] == 1)})", ())}
    return {"runs": [{"run": r, "from": when(a), "to": when(b), "via": via, "name": name, "count": n, "added": add, "deleted": gone, "planned": put, "unplanned": out, "done": done, "changed": n - add - gone - put - out - done,
                      "last": last, "entry": only.get(last)} for r, last, a, b, via, name, n, add, gone, put, out, done in rows[:PAGE]],
            "next": rows[PAGE - 1][1] if len(rows) > PAGE else None}


class Keep(Body):
    days: int | None = Field(ge=1)


def _older(con, user: int, days: int) -> int:
    return con.execute("SELECT count(*) FROM history WHERE user_id = ? AND at < ?", (user, int(time.time()) - days * DAY)).fetchone()[0]


@routes.get("/api/history/settings")
def settings(request: Request):
    user = request.state.user
    with store.db() as con:
        (days,) = con.execute("SELECT history_days FROM users WHERE id = ?", (user,)).fetchone()
        return {"days": days, "removes": {str(d): _older(con, user, d) for d in CHOICES}}


@routes.patch("/api/history/settings")
def change_settings(body: Keep, request: Request):
    if body.days not in (*CHOICES, None):
        raise stop(422, "days: 90, 365 or null")
    with store.turn(request.state.user), store.db() as con:
        con.execute("UPDATE users SET history_days = ? WHERE id = ?", (body.days, request.state.user))
        store.forget_old(con, request.state.user)
    return settings(request)


@routes.get("/api/history/{run}")
def one_run(run: int, request: Request):
    with store.db() as con:
        found = entries(con, request.state.user, "run = ? AND kind != 'away'", (an_id(run),))
    if not found:
        raise stop(404, "no such run")
    return {"entries": found}


LAST = "id IN (SELECT max(id) FROM history WHERE user_id = ? GROUP BY kind, item) AND after IS NULL AND kind IN ('" + "', '".join(KEEPABLE) + "')"


@routes.get("/api/deleted")
def deleted(request: Request):
    user = request.state.user
    with store.db() as con:
        found = entries(con, user, LAST, (user,))
        who = {i: {"via": via, "name": name} for i, via, name in con.execute(f"SELECT id, via, name FROM history WHERE user_id = ? AND {LAST}", (user, user))}
    return {"items": [{**e, **who[e["id"]]} for e in found]}


def _erase(user: int, where: str, args: tuple) -> int:
    with store.turn(user):
        with store.db() as con:
            found = entries(con, user, where, args)
            _forget(con, user, found)
        if found:
            store.compact()
    return len(found)


def _forget(con, user: int, found: list[dict]) -> None:
    for e in found:
        ref = f"{e['kind'][:-1]}:{e['item']}"
        # Of what a feed sent only the id stays, or its next list would bring it back.
        con.execute("UPDATE items SET sent = json_object('id', id), memo = '{}' WHERE user_id = ? AND kind = ? AND id = ? AND shown IS NULL AND sent IS NOT NULL", (user, e["kind"], e["item"]))
        con.execute("DELETE FROM history WHERE user_id = ? AND ((kind = ? AND item = ?) OR (kind = 'plan' AND item = ?) OR (kind = 'away' AND item = ?))", (user, e["kind"], e["item"], ref, f"{e['kind']}:{e['item']}"))
        con.execute("DELETE FROM plan WHERE user_id = ? AND json_extract(item, '$.ref') = ?", (user, ref))
        if e["kind"] == "emails":  # its text goes with it (mailbox.py)
            con.execute("DELETE FROM mail WHERE user_id = ? AND item = ?", (user, e["item"]))


@routes.delete("/api/deleted")
def erase_all(request: Request):
    return {"erased": _erase(request.state.user, LAST, (request.state.user,))}


@routes.delete("/api/deleted/{entry}")
def erase(entry: int, request: Request):
    if not _erase(request.state.user, f"id = ? AND {LAST}", (an_id(entry), request.state.user)):
        raise stop(404, "no such deleted item")
    return {"erased": 1}
