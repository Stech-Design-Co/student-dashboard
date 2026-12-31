"""Where everything is kept: one SQLite file. Every key starts with the person it belongs to.

One person's state in memory, as app.py uses it:
  {"snapshot": Snapshot, "applied": [mid, ...], "feed": {source: {kind: {id: entry}}}, "ordered": bool}
`feed` is what each source last sent; see merge() in app.py.

`python -m store seed [--force]` writes the Snapshot on stdin as sample data (npm run api:seed).
"""
import json
import os
import re
import secrets
import sqlite3
import sys
import threading
import time
import zoneinfo
from contextlib import closing, contextmanager, suppress
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path

DATA_DIR = Path(os.environ.get("DATA_DIR") or Path(__file__).resolve().parent / "data")
VERSION = 7  # of the layout below (PRAGMA user_version); db() upgrades an older one
KEEP = 14  # daily copies, and days
SAMPLE = ".sample"  # the source of made-up data; no real source can have this name
FED = ("assignments", "exams", "events", "calendars")
LISTS = (*FED, "todos", "emails")
PLACE = ("sortOrder", "next", "place")  # where something stands: kept with it in the history, but moving it is no change
RUN = 600  # seconds between two changes by the same hand that still belong together
os.umask(0o077)  # what is made here holds everyone's data: for the app's own user only
lock = threading.Lock()  # one load-change-save at a time; taken with turn()
# Everybody waits while one person's data is worked on, so each has only so many seconds of it a minute. Keys and agents get fewer: a busy one
# must not keep its owner's page waiting.
EACH_PAGE, EACH_KEY = 30, 20
# Sessions, links, keys and passkeys: see login.py. Times are in seconds; a hash is of the secret, which is never kept.
LOGIN = """
CREATE UNIQUE INDEX usernames ON users (username COLLATE NOCASE);
CREATE TABLE sessions (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL, made INTEGER NOT NULL, used INTEGER NOT NULL, days INTEGER);
CREATE TABLE links (hash TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id INTEGER, email TEXT, ends INTEGER NOT NULL);
CREATE TABLE keys (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL, may TEXT NOT NULL, made INTEGER NOT NULL, used INTEGER);
CREATE TABLE passkeys (id BLOB PRIMARY KEY, user_id INTEGER NOT NULL, public_key BLOB NOT NULL, count INTEGER NOT NULL, name TEXT NOT NULL, made INTEGER NOT NULL, used INTEGER);
"""
# What changed: one item before and after, and by whom; see history.py. run: the entries that belong together, by the id of the first. at: seconds.
HISTORY = """
CREATE TABLE history (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, run INTEGER NOT NULL, at INTEGER NOT NULL, via TEXT NOT NULL, name TEXT NOT NULL,
  kind TEXT NOT NULL, item TEXT NOT NULL, before TEXT, after TEXT);
CREATE INDEX history_runs ON history (user_id, run);
CREATE INDEX history_items ON history (user_id, kind, item, id);
"""
# An email's text and what an agent wrote for it: see mailbox.py. Kept apart, so that no history, message or list ever holds it.
# item: the email's id. attachments: their names, as JSON. by: the agent the draft is from. edited: you changed the draft, so an agent leaves it
# alone. at: seconds, when it was last written.
MAIL = """
CREATE TABLE mail (user_id INTEGER NOT NULL, item TEXT NOT NULL, text TEXT, summary TEXT, draft TEXT, attachments TEXT NOT NULL DEFAULT '[]', by TEXT, edited INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, item));
"""
# touched: holds more than sample data. username: null until someone takes the account. tag: the person's public id, never used again.
# session_days: how long a new device stays signed in without being used; null is no limit. history_days: how long history is kept; null is forever.
# mail_days: how long an email's text stays once you are done with it; null is forever.
# webhook: where messages go, as JSON; see webhook.py. Its secret is kept as it is, since every message is signed with it.
SCHEMA = """
CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, time_zone TEXT, school TEXT, ordered INTEGER NOT NULL DEFAULT 0,
  touched INTEGER NOT NULL DEFAULT 0, generated_at TEXT NOT NULL, email TEXT, password_hash TEXT, classes TEXT NOT NULL DEFAULT '[]', prefs TEXT,
  username TEXT COLLATE NOCASE, tag TEXT, session_days INTEGER DEFAULT 30, history_days INTEGER, webhook TEXT, mail_days INTEGER DEFAULT 30);
CREATE TABLE items (user_id INTEGER NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, place INTEGER, source TEXT, shown TEXT, sent TEXT, memo TEXT,
  PRIMARY KEY (user_id, kind, id));
CREATE TABLE plan (user_id INTEGER NOT NULL, place INTEGER NOT NULL, item TEXT NOT NULL, PRIMARY KEY (user_id, place));
CREATE TABLE changes (user_id INTEGER NOT NULL, mid TEXT NOT NULL, PRIMARY KEY (user_id, mid));
""" + LOGIN + HISTORY + MAIL
UPGRADE = {  # from this version to the next
    1: "ALTER TABLE users ADD COLUMN classes TEXT NOT NULL DEFAULT '[]';",
    2: "ALTER TABLE users ADD COLUMN prefs TEXT;",
    3: "ALTER TABLE users ADD COLUMN username TEXT COLLATE NOCASE; ALTER TABLE users ADD COLUMN tag TEXT; UPDATE users SET tag = lower(hex(randomblob(8)));"
       "ALTER TABLE users ADD COLUMN session_days INTEGER DEFAULT 30;" + LOGIN,
    4: "ALTER TABLE users ADD COLUMN history_days INTEGER;" + HISTORY,
    5: "ALTER TABLE users ADD COLUMN webhook TEXT;",
    6: "ALTER TABLE users ADD COLUMN mail_days INTEGER DEFAULT 30;" + MAIL,
}


class Damaged(Exception):
    """The database can't be used. It is left exactly as it is."""


class Busy(Exception):
    """This person's things took the server long enough for now. Nothing was changed; the same can be sent again after so many seconds."""
    def __init__(self, seconds: float):
        self.seconds = max(1, int(seconds + 0.999))


worked: dict = {}  # person -> [(when, for how long)] of the last minute. In memory.
counting = threading.Lock()


def spend(user: int, seconds: float) -> None:
    with counting:
        worked.setdefault(user, []).append((time.monotonic(), seconds))


def allow(user: int, most: float) -> None:
    with counting:
        at = time.monotonic()
        its = worked[user] = [w for w in worked.get(user, ()) if at - w[0] < 60]
        over = sum(s for _, s in its) - most
        if over > 0:
            for began, seconds in its:  # until enough of it is a minute ago
                if (over := over - seconds) <= 0:
                    raise Busy(began + 60 - at)


@contextmanager
def turn(user: int, most: float | None = None):
    """The lock, for work on this person's data, if they have time left."""
    most = EACH_PAGE if most is None else most
    allow(user, most)  # before waiting too, or one person's requests would fill the queue
    with lock:
        allow(user, most)
        start = time.monotonic()
        try:
            yield
        finally:
            spend(user, time.monotonic() - start)


def now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def real_zone(name: str) -> bool:
    known = zoneinfo.available_timezones()
    # Windows has no time zone data of its own (the tzdata package isn't installed), so there only the shape is checked.
    return name in known if known else bool(re.fullmatch(r"UTC|[A-Za-z]+(/[A-Za-z0-9_+-]+){1,2}", name))


def path() -> Path:
    return DATA_DIR / "dashboard.db"


def backups() -> list[Path]:
    """Oldest first."""
    return sorted(DATA_DIR.glob("backups/dashboard-*.db"))


@lru_cache(1)
def private() -> None:
    """Files from before the umask above. Whoever put them there may be another user: then it's theirs to change."""
    for p in (DATA_DIR, DATA_DIR / "backups", path(), *backups()):
        with suppress(OSError):
            p.chmod(0o700 if p.is_dir() else 0o600)


def _damaged(why: str) -> Damaged:
    copies = ", ".join(f"backups/{p.name}" for p in backups()) or "none"
    return Damaged(f"{path().name} {why}; it was left as it is. Copies you can put in its place, newest last: {copies}")


def _lay_out(con: sqlite3.Connection) -> None:
    """Makes the tables, or brings older ones up to date. Whoever comes second, another process too, waits here and finds it done."""
    con.execute("BEGIN IMMEDIATE")
    version = con.execute("PRAGMA user_version").fetchone()[0]
    if version >= VERSION:
        return
    if version:
        _copy(version)  # as it was, for the older app, which won't open the new layout
    elif con.execute("SELECT 1 FROM sqlite_master").fetchone():
        raise _damaged("is not a dashboard database")
    # One by one: executescript would end the transaction. No statement has a ; inside.
    for statement in ("".join(UPGRADE[v] for v in range(version, VERSION)) if version else SCHEMA).split(";"):
        con.execute(statement)
    con.execute(f"PRAGMA user_version = {VERSION}")


@contextmanager
def db():
    """A connection of its own each time, so none is shared between threads, and one transaction: all or nothing."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    private()
    try:
        # SQLite would make a new database of a lost or emptied file: never start over like that.
        if backups() and not (path().exists() and path().stat().st_size):
            raise _damaged("is empty or missing")
        with closing(sqlite3.connect(path())) as con:
            con.execute("PRAGMA secure_delete = ON")  # what goes is overwritten in the file: erased has to mean gone
            version = con.execute("PRAGMA user_version").fetchone()[0]
            if version > VERSION:
                raise _damaged("was made by a newer version")
            if version < VERSION:
                with con:
                    _lay_out(con)
            with con:
                yield con
    except (sqlite3.OperationalError, sqlite3.IntegrityError, sqlite3.ProgrammingError):
        raise  # busy, no rights or a bug: not damage
    except (sqlite3.DatabaseError, ValueError) as e:
        raise _damaged("is damaged") from e


def memory(feed: dict, source: str) -> dict:
    """One source's memory: {kind: {id: entry}}."""
    return feed.setdefault(source, {k: {} for k in FED})


def personal() -> dict:
    """The one calendar everyone starts with: an event needs one. It is yours, in no source's memory."""
    return {"id": "cal-personal", "name": "Personal", "color": "#c084fc", "source": "manual"}


def empty() -> dict:
    """What a new person has."""
    snap = {"generatedAt": now(), **{k: [] for k in LISTS}, "plan": [], "classes": [], "usage": {"windows": [], "updatedAt": now(), "source": "manual"}}
    snap["calendars"] = [personal()]
    return {"snapshot": snap, "applied": [], "feed": {}, "ordered": False}


def first_user() -> int | None:
    with db() as con:
        return con.execute("SELECT min(id) FROM users").fetchone()[0]


def new_user(con: sqlite3.Connection, st: dict | None = None) -> int:
    user = con.execute("INSERT INTO users (generated_at, tag) VALUES (?, ?)", (now(), secrets.token_hex(8))).lastrowid
    _write(con, user, st or empty(), touched=False)
    return user


def add_user(st: dict | None = None) -> int:
    with db() as con:
        return new_user(con, st)


def load(user: int) -> dict:
    with db() as con:
        if con.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise _damaged("is damaged")
        generated, ordered, classes = con.execute("SELECT generated_at, ordered, classes FROM users WHERE id = ?", (user,)).fetchone()
        plan = [json.loads(p) for (p,) in con.execute("SELECT item FROM plan WHERE user_id = ? ORDER BY place", (user,))]
        snap = {"generatedAt": generated, **{k: [] for k in LISTS}, "plan": plan, "classes": json.loads(classes)}
        feed: dict = {}
        for kind, tid, source, shown, sent, memo in con.execute("SELECT kind, id, source, shown, sent, memo FROM items WHERE user_id = ? ORDER BY place", (user,)):
            if kind == "usage":
                snap["usage"] = json.loads(shown)
                continue
            if shown:
                snap[kind].append(json.loads(shown))
            if sent:
                memory(feed, source)[kind][tid] = {"item": json.loads(sent), **json.loads(memo)}
        applied = [m for (m,) in con.execute("SELECT mid FROM changes WHERE user_id = ?", (user,))]
    return {"snapshot": snap, "applied": applied, "feed": feed, "ordered": bool(ordered), "was": _view(snap, feed), "steps": []}


def profile(user: int) -> dict:
    with db() as con:
        name, school, zone = con.execute("SELECT name, school, time_zone FROM users WHERE id = ?", (user,)).fetchone()
    return {"name": name, "school": school, "timeZone": zone}


def set_profile(user: int, p: dict) -> None:
    _copy()
    with db() as con:
        con.execute("UPDATE users SET name = ?, school = ?, time_zone = ?, touched = 1 WHERE id = ?", (p["name"], p["school"], p["timeZone"], user))


def prefs(user: int) -> dict:
    """The person's display settings; empty when none were ever sent."""
    with db() as con:
        (text,) = con.execute("SELECT prefs FROM users WHERE id = ?", (user,)).fetchone()
    try:
        return json.loads(text) if text else {}
    except ValueError as e:
        raise _damaged("is damaged") from e


def set_prefs(user: int, p: dict) -> None:
    _copy()  # not "touched": settings don't make sample data yours
    with db() as con:
        con.execute("UPDATE users SET prefs = ? WHERE id = ?", (json.dumps(p), user))


def compact() -> None:
    """Writes the file afresh, without what older versions left in its empty pages."""
    with closing(sqlite3.connect(path(), isolation_level=None)) as con:
        con.execute("VACUUM")


def _view(snap: dict, feed: dict, only: dict | None = None) -> dict:
    """Everything the history is about, by kind and id. Not Claude's usage, nor sample data. only: just these, {kind: ids}, in the same order.
    away: the class of work its feed dropped, which a rename changes too. Kept only so that undoing the rename reaches it."""
    if only is None:
        rows = {(k, x["id"]): dict(x) for k in LISTS for x in snap[k]}
        its = lambda kind, tid: True
    else:
        rows = {(k, x["id"]): dict(x) for k in LISTS if (ids := only.get(k)) for x in snap[k] if x["id"] in ids}
        its = lambda kind, tid: tid in only.get(kind, ())
    for n, p in enumerate(snap["plan"]):
        if not its("plan", p["ref"]):
            continue
        kind, _, tid = p["ref"].partition(":")
        if rows.get((kind + "s", tid), {}).get("source") != "mock":
            rows["plan", p["ref"]] = {**p, "next": snap["plan"][n + 1]["ref"] if n + 1 < len(snap["plan"]) else None}
    rows.update((("classes", c), {"name": c, "place": n}) for n, c in enumerate(snap["classes"]) if its("classes", c))
    if only is None or only.get("away"):
        rows.update((("away", f"{k}:{i}"), {"course": f.get("course", f["item"]["course"])}) for kinds in feed.values() for k in ("assignments", "exams") for i, f in kinds.get(k, {}).items() if f.get("gone") and its("away", f"{k}:{i}"))
    return {k: x for k, x in rows.items() if x.get("source") != "mock"}


def mark(st: dict) -> None:
    """Before changing anything outside noting(): how things stand now, for the next step."""
    if st["was"] is None:
        st["was"] = _view(st["snapshot"], st["feed"])


def step(st: dict, at: str | None = None) -> None:
    """Notes what changed since the last step, or since mark(), looking at everything."""
    if st["was"] is None:
        raise RuntimeError("mark(st) has to come before the change")
    was, st["was"], st["whole"] = st["was"], _view(st["snapshot"], st["feed"]), False
    _note(st, was, st["was"], at)


@contextmanager
def noting(st: dict, only: dict, at: str | None = None):
    """Notes what is changed inside as one step, looking only at the things named, {kind: ids}. For someone with thousands of things that
    is far less work, while everybody waits. The item a plan entry stands for has to be named with it.
    whole: something else changed before, and is still to be noted: then everything is looked at."""
    if st.get("whole"):
        yield
        return step(st, at)
    was = _view(st["snapshot"], st["feed"], only)
    yield
    _note(st, was, _view(st["snapshot"], st["feed"], only), at)
    st["was"] = None


def _note(st: dict, was: dict, now_: dict, at: str | None) -> None:
    """at: when it was made, if that was earlier, as after a spell offline."""
    stamp = int(time.time())
    if at and stamp - 30 * 86400 < (made := int(datetime.fromisoformat(at).timestamp())) < stamp:  # a clock that is far off isn't believed
        stamp = made
    bare = lambda x: {k: v for k, v in x.items() if k not in PLACE}
    for key in dict.fromkeys((*was, *now_)):
        a, b = was.get(key), now_.get(key)
        if key[0] == "away" and (a is None or b is None):
            continue  # it left or came back, which its own entry says
        if a != b and (a is None or b is None or bare(a) != bare(b)):
            st["steps"].append((stamp, *key, a, b))


def save(user: int, st: dict, touched: bool = True, who: tuple[str, str] = ("server", "")) -> None:
    """who: device, key, import, agent, undo or server, and its name."""
    _copy()
    if "was" not in st:  # made from nothing, not loaded
        st.update(was=load(user)["was"], steps=[])
    step(st)
    with db() as con:
        _write(con, user, st, touched)
        for item, row in st.pop("mail", {}).items():  # what an email says is saved with it, or not at all
            put_mail(con, user, item, row)
        _remember(con, user, st["steps"], *who)
    st["steps"] = []


def put_mail(con: sqlite3.Connection, user: int, item: str, row: dict | None) -> None:
    """What is kept for one email (mailbox.py), in place of what was; None, or a row with nothing in it, keeps nothing."""
    con.execute("DELETE FROM mail WHERE user_id = ? AND item = ?", (user, item))
    if row and any(row[f] for f in ("text", "summary", "draft", "attachments", "by")):
        con.execute('INSERT INTO mail (user_id, item, text, summary, draft, attachments, "by", edited, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    (user, item, row["text"], row["summary"], row["draft"], json.dumps(row["attachments"], ensure_ascii=False), row["by"], row["edited"], int(time.time())))


# Emails whose text has had its days: plain news since it came, the others since they were marked done. An open one that needs something stays.
EXPIRED = """SELECT id FROM items WHERE user_id = ? AND kind = 'emails' AND shown IS NOT NULL
  AND julianday(json_extract(shown, CASE WHEN json_extract(shown, '$.need') IS NULL THEN '$.receivedAt' ELSE '$.completedAt' END)) < julianday('now') - ?"""


def forget_mail(con: sqlite3.Connection, user: int) -> None:
    """An email's text goes when it has been kept as long as you say, or when nothing can bring its email back: not there, nor in History."""
    (days,) = con.execute("SELECT mail_days FROM users WHERE id = ?", (user,)).fetchone()
    if days is not None:
        con.execute(f"DELETE FROM mail WHERE user_id = ? AND item IN ({EXPIRED})", (user, user, days))
    con.execute("""DELETE FROM mail WHERE user_id = ? AND NOT EXISTS (SELECT 1 FROM items i WHERE i.user_id = mail.user_id AND i.kind = 'emails' AND i.id = mail.item AND i.shown IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM history h WHERE h.user_id = mail.user_id AND h.kind = 'emails' AND h.item = mail.item)""", (user,))


def _remember(con: sqlite3.Connection, user: int, steps: list, via: str, name: str) -> None:
    alone = via in ("import", "undo", "agent")  # a run of its own, which nothing joins later
    last = None if alone else con.execute("SELECT run, at FROM history WHERE user_id = ? AND via = ? AND name = ? ORDER BY id DESC LIMIT 1", (user, via, name)).fetchone()
    for at, kind, item, before, after in steps:
        run = last[0] if last and (alone or abs(at - last[1]) < RUN) else None
        new = con.execute("INSERT INTO history (user_id, run, at, via, name, kind, item, before, after) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                          (user, run or 0, at, via, name, kind, item, before and json.dumps(before), after and json.dumps(after))).lastrowid
        if not run:
            con.execute("UPDATE history SET run = id WHERE id = ?", (new,))
        last = run or new, at
    forget_old(con, user)


def forget_old(con: sqlite3.Connection, user: int) -> None:
    con.execute("DELETE FROM history WHERE user_id = ? AND at < ? - 86400 * (SELECT history_days FROM users WHERE id = ?)", (user, int(time.time()), user))  # no limit: compares with null, so nothing goes
    # What a feed sent of an item that is gone goes with its last entry. If you deleted it the id stays, or the feed's next list would bring it back.
    old = "user_id = ? AND shown IS NULL AND sent IS NOT NULL AND (SELECT history_days FROM users WHERE id = user_id) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM history h WHERE h.user_id = items.user_id AND h.kind = items.kind AND h.item = items.id)"
    con.execute(f"DELETE FROM items WHERE {old} AND json_extract(memo, '$.gone')", (user,))
    con.execute(f"UPDATE items SET sent = json_object('id', id), memo = '{{}}' WHERE {old} AND sent != json_object('id', id)", (user,))
    forget_mail(con, user)


def _write(con: sqlite3.Connection, user: int, st: dict, touched: bool) -> None:
    """Replaces everything this person has, except that change ids are only ever added."""
    snap = st["snapshot"]
    rows: dict = {("usage", "usage"): [0, None, json.dumps(snap["usage"]), None, None]}  # place, source, shown, sent, memo
    for kind in LISTS:
        for n, x in enumerate(snap[kind]):
            rows[kind, x["id"]] = [n, None, json.dumps(x), None, None]
    for source, kinds in st["feed"].items():
        for kind, entries in kinds.items():
            for tid, f in entries.items():
                row = rows.setdefault((kind, tid), [None] * 5)
                row[1], row[3], row[4] = source, json.dumps(f["item"]), json.dumps({k: v for k, v in f.items() if k != "item"})
    if not con.execute("UPDATE users SET generated_at = ?, ordered = ?, touched = ?, classes = ? WHERE id = ?", (snap["generatedAt"], st["ordered"], touched, json.dumps(snap["classes"]), user)).rowcount:
        raise LookupError("this person was removed meanwhile")  # or their data would come back without them
    for table in ("items", "plan"):
        con.execute(f"DELETE FROM {table} WHERE user_id = ?", (user,))
    con.executemany("INSERT INTO items (user_id, kind, id, place, source, shown, sent, memo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [(user, *k, *v) for k, v in rows.items()])
    con.executemany("INSERT INTO plan VALUES (?, ?, ?)", [(user, n, json.dumps(p)) for n, p in enumerate(snap["plan"])])
    con.executemany("INSERT OR IGNORE INTO changes VALUES (?, ?)", [(user, m) for m in st["applied"]])


swept = None  # the folder and day of the last sweep


def sweep() -> None:
    """Once a day, whoever is first: what has had its days goes for everyone, also for who hasn't been here for a while, and so do old copies."""
    global swept
    today = DATA_DIR, f"{datetime.now():%Y-%m-%d}"
    if swept == today or not path().exists():
        return
    with db() as con:
        for (user,) in con.execute("SELECT id FROM users").fetchall():
            forget_old(con, user)
    _prune()
    swept = today


def _prune() -> None:
    """At most KEEP copies, none older than KEEP days, but always the newest."""
    oldest = f"{datetime.now() - timedelta(days=KEEP):%Y-%m-%d}"
    for n, old in enumerate(reversed(backups())):
        if n and (n >= KEEP or old.name[len("dashboard-"):][:10] < oldest):
            old.unlink(missing_ok=True)


def _copy(version: int = 0) -> None:
    """The day's first save keeps a copy of the database as it was before it, made with SQLite's own backup.
    version: of the layout an upgrade is about to replace; it gets a copy of its own, whatever the day already has."""
    f = DATA_DIR / "backups" / f"dashboard-{datetime.now():%Y-%m-%d}{f'-layout{version}' if version else ''}.db"
    if (f.exists() and not version) or not path().exists():
        return
    if not version:
        sweep()  # first, or the new copy would hold what is due to go
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(f".{secrets.token_hex(4)}.tmp")  # a half-made copy must never count as one; two at once each have their own
    try:
        with closing(sqlite3.connect(path())) as src, closing(sqlite3.connect(tmp)) as dst:
            src.backup(dst)
            sound = dst.execute("PRAGMA quick_check").fetchone()[0] == "ok"
    except sqlite3.OperationalError:
        tmp.unlink(missing_ok=True)
        raise  # busy or no rights: not damage
    except sqlite3.DatabaseError:
        sound = False
    if not sound:  # a damaged copy must not push out a good one
        tmp.unlink()
        raise _damaged("is damaged")
    os.replace(tmp, f)
    _prune()


def seed(snapshot: dict, force: bool = False) -> None:
    """Sample data for the first person. The first real import removes it (drop_sample in app.py)."""
    user = first_user() or add_user()
    with db() as con:
        touched = con.execute("SELECT touched FROM users WHERE id = ?", (user,)).fetchone()[0]
    if touched and not force:
        raise SystemExit(f"{path()} holds real changes; nothing was written. `npm run api:seed -- --force` replaces them.")
    feed = {SAMPLE: {k: {x["id"]: {"item": x} for x in snapshot[k] if x["id"] != "cal-personal"} for k in FED}}
    if all(c["id"] != "cal-personal" for c in snapshot["calendars"]):
        snapshot = {**snapshot, "calendars": [*snapshot["calendars"], personal()]}
    # An email's text goes where texts are kept, and what a list shows of it is worked out when it is read, never saved.
    texts = snapshot.pop("mail", {})
    snapshot = {**snapshot, "emails": [{f: v for f, v in e.items() if f not in ("preview", "summary", "draft")} for e in snapshot["emails"]]}
    mail = {i: {**{f: m[f] for f in ("text", "summary", "draft", "attachments")}, "by": m["draftBy"], "edited": 0} for i, m in texts.items()}
    save(user, {"snapshot": snapshot, "applied": [], "feed": feed, "ordered": False, "mail": mail}, touched=False)


if __name__ == "__main__":
    if sys.argv[1:2] != ["seed"]:
        raise SystemExit(__doc__)
    seed(json.loads(sys.stdin.buffer.read()), "--force" in sys.argv)
    print(f"seeded {path()}")
