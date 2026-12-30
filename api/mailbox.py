"""An email's text and what an agent wrote for it: the summary, a draft, the names of attachments. They are kept in a table of their own
(store.MAIL), so no history, message, export or saved list ever holds them. The page gets the start of the text and the summary as it reads
the snapshot, and the rest when an email is opened. How long they stay is a setting; store.forget_mail sweeps. All of it is plain text.
The routes are listed in README.md.
"""
import json
import re
import sqlite3
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Request
from pydantic import Field

import store
from login import Body, stop
from sheet import Bad

routes = APIRouter()
CHOICES = (30, 90, 365)  # days; and forever
LONGEST = {"text": 50_000, "summary": 300, "draft": 10_000}  # characters
NAMES, NAME = 20, 200  # attachments of one email, and characters of each name
MOST = 50_000_000  # bytes of all this, for one person
PREVIEW = 200  # characters of the text that a list gets
FIELDS = (*LONGEST, "attachments")
# Signs nobody sees, some of which turn around the order of what follows. Right-to-left writing itself needs none of them.
UNSEEN = re.compile("[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ufffe\uffff]")
ROW = 'text, summary, draft, attachments, "by", edited'
SIZE = " + ".join(f"length(CAST(coalesce({f}, '') AS BLOB))" for f in FIELDS)


def tidy(v: str) -> str:
    """Plain text with one kind of line end."""
    return UNSEEN.sub("", v.replace("\r\n", "\n").replace("\r", "\n").replace("\u2028", "\n").replace("\u2029", "\n"))


# --- Saving, for agents.py ------------------------------------------------------------------------

def checked(x: dict) -> dict:
    """The fields of this table that are in x, as they are kept; empty is None or []. Bad if one is too long."""
    new: dict = {}
    for f, most in LONGEST.items():
        if f in x:
            v = tidy(x[f]).strip()
            v = " ".join(v.split()) if f == "summary" else v
            if len(v) > most:
                raise Bad(f"{f}: up to {most:,} characters")
            new[f] = v or None
    if "attachments" in x:
        names = [n for n in (" ".join(tidy(n).split()) for n in x["attachments"]) if n]
        if len(names) > NAMES or any(len(n) > NAME for n in names):
            raise Bad(f"attachments: up to {NAMES} names of {NAME} characters each")
        new["attachments"] = names
    return new


def read(con: sqlite3.Connection, user: int, item: str) -> dict:
    got = con.execute(f"SELECT {ROW} FROM mail WHERE user_id = ? AND item = ?", (user, item)).fetchone()
    row = dict(zip(("text", "summary", "draft", "attachments", "by", "edited"), got or (None, None, None, "[]", None, 0)))
    row["attachments"] = json.loads(row["attachments"])
    return row


def _bytes(row: dict) -> int:
    return sum(len((row[f] or "").encode()) for f in LONGEST) + len(json.dumps(row["attachments"], ensure_ascii=False).encode())


def taken(con: sqlite3.Connection, user: int) -> float:
    """Bytes the person's texts take already."""
    return con.execute(f"SELECT total({SIZE}) FROM mail WHERE user_id = ?", (user,)).fetchone()[0]


def keep(st: dict, user: int, item: str, new: dict, agent: str) -> tuple[set, bool]:
    """Puts what an agent sent beside what is kept for this email, to be saved along with it (store.save). What an email said doesn't change:
    its text and attachment names are filled in once, or an agent misled by one email could rewrite another, and History wouldn't show it.
    A draft you have changed stays yours until you empty it. Returns: what stays although the agent sent something else, and is anything different."""
    with store.db() as con:
        row = st.get("mail", {}).get(item) or read(con, user, item)
        if "mail_bytes" not in st:  # once a call
            st["mail_bytes"] = taken(con, user)
    held = {f for f, v in new.items() if row[f] and v != row[f] and (f in ("text", "attachments") or f == "draft" and row["edited"])}
    after = {**row, **{f: v for f, v in new.items() if f not in held}}
    if after["draft"] != row["draft"]:
        after.update(by=agent if after["draft"] else row["by"], edited=0)
    if after == row:
        return held, False
    more = _bytes(after) - _bytes(row)
    if more > 0 and st["mail_bytes"] + more > MOST:
        raise Bad(f"the user's {MOST // 1_000_000} MB for email texts are full")
    st["mail_bytes"] += more
    st.setdefault("mail", {})[item] = after
    return held, True


def undone(user: int, st: dict, entries: list[dict], had: set) -> None:
    """An email whose saving is taken back leaves no text behind, unless you worked on its draft: that waits, in case you bring the email
    back, for as long as History could. One you deleted and restored, then undid again, keeps it. had: the emails there were before, by id: one
    that was deleted already waits under "Deleted" with its text."""
    there = {x["id"] for x in st["snapshot"]["emails"]}
    with store.db() as con:
        for e in entries:
            if e["kind"] == "emails" and not e["before"] and e["item"] in had - there:
                (first,) = con.execute("SELECT min(id) FROM history WHERE user_id = ? AND kind = 'emails' AND item = ?", (user, e["item"])).fetchone()
                if first == e["id"] and not read(con, user, e["item"])["edited"]:
                    st.setdefault("mail", {})[e["item"]] = None


def too_old(user: int, received: datetime) -> bool:
    """Whether the text of plain news from then goes at once."""
    with store.db() as con:
        (days,) = con.execute("SELECT mail_days FROM users WHERE id = ?", (user,)).fetchone()
    return days is not None and received < datetime.now(timezone.utc) - timedelta(days=days)


def summaries(user: int) -> dict:
    """item -> summary, for an agent that may read emails."""
    with store.db() as con:
        store.forget_mail(con, user)
        return dict(con.execute("SELECT item, summary FROM mail WHERE user_id = ? AND summary IS NOT NULL", (user,)))


# --- For the page ---------------------------------------------------------------------------------

def show(user: int, snap: dict) -> None:
    """Adds to each email what a list shows of it, and takes out what has had its days. Only for this answer: nothing saves it."""
    with store.db() as con:
        store.forget_mail(con, user)
        kept = {i: rest for i, *rest in con.execute("SELECT item, substr(text, 1, 1000), summary, draft IS NOT NULL FROM mail WHERE user_id = ?", (user,))}
    for e in snap["emails"]:
        if e["id"] in kept:
            text, summary, draft = kept[e["id"]]
            e.update(preview=" ".join(text.split())[:PREVIEW] if text else None, summary=summary, draft=bool(draft))


class Keep(Body):
    days: int | None


class Draft(Body):
    draft: str = Field(max_length=LONGEST["draft"])


@routes.get("/api/emails/settings")  # before /{id}, which would take it for an email
def settings(request: Request):
    user = request.state.user
    with store.turn(user), store.db() as con:
        store.forget_mail(con, user)
        (days,) = con.execute("SELECT mail_days FROM users WHERE id = ?", (user,)).fetchone()
        count = lambda d: con.execute(f"SELECT count(*) FROM mail WHERE user_id = ? AND item IN ({store.EXPIRED})", (user, user, d)).fetchone()[0]
        return {"days": days, "removes": {str(d): count(d) for d in CHOICES}}


@routes.patch("/api/emails/settings")
def change_settings(body: Keep, request: Request):
    if body.days not in (*CHOICES, None):
        raise stop(422, "days: 30, 90, 365 or null")
    with store.turn(request.state.user), store.db() as con:
        con.execute("UPDATE users SET mail_days = ? WHERE id = ?", (body.days, request.state.user))
        store.forget_mail(con, request.state.user)
    return settings(request)


def _there(con: sqlite3.Connection, user: int, item: str) -> None:
    """Another person's id is as unknown as a made-up one, and so is an email that was deleted."""
    if not con.execute("SELECT 1 FROM items WHERE user_id = ? AND kind = 'emails' AND id = ? AND shown IS NOT NULL", (user, item)).fetchone():
        raise stop(404, "no such email")


@routes.get("/api/emails/{id}")
def mail(id: str, request: Request):
    user = request.state.user
    with store.turn(user), store.db() as con:
        store.forget_mail(con, user)
        _there(con, user, id)
        row = read(con, user, id)
    draft = row["draft"] or ("" if row["edited"] else None)  # one you emptied is still a place to write
    return {"text": row["text"], "summary": row["summary"], "draft": draft, "draftBy": None if draft is None else row["by"], "attachments": row["attachments"]}


@routes.put("/api/emails/{id}/draft")
def save_draft(id: str, body: Draft, request: Request):
    """Your wording. Who it first came from stays; an empty one takes the draft away, but not the place to write it."""
    user, draft = request.state.user, tidy(body.draft)
    with store.turn(user):
        store._copy()
        with store.db() as con:
            store.forget_mail(con, user)
            _there(con, user, id)
            row = read(con, user, id)
            new = {**row, "draft": draft if draft.strip() else None, "edited": 1}
            more = _bytes(new) - _bytes(row)
            if more > 0 and taken(con, user) + more > MOST:
                raise stop(413, "no room left for email texts")
            store.put_mail(con, user, id, new)
            store.forget_mail(con, user)  # nothing typed late brings back what has had its days
    return {"ok": True}
