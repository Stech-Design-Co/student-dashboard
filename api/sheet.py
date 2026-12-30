"""Spreadsheets: your things as an Excel file, and what an edited file or a pasted table would change.

Nothing here saves anything. preview() answers with ready-made changes (contracts/mutation.schema.json) for every row, and app.py
applies the ones you approve. The rules are in docs/imports.md, "Spreadsheets".

Between a cell and an item stands plain text, the same for both sides: a date is "2026-12-28", a time "23:59", a tick "yes".
"""
import csv
import hashlib
import io
import re
import time as clock_
import zipfile
from collections import Counter
from datetime import date, datetime, time, timedelta, timezone
from itertools import cycle
from uuid import uuid4
from xml.parsers import expat
from zoneinfo import ZoneInfo

import python_calamine
import xlsxwriter

import typed

MAX_ROWS, MAX_UNPACKED, MAX_CELLS = 2_000, 50_000_000, 1_000_000
MAX_TIMES = 400  # meetings of one repeating event, as in the contract
MAX_COLUMNS, MAX_SECONDS, MAX_ANSWER = 100, 15, 10_000_000  # the last: characters that repeating events may add to an answer
MAX_TEXT = 32_000  # of a cell; Excel takes 32,767 characters
OWN_CALENDAR = "cal-personal"
KINDS = ("assignments", "exams", "events", "todos")
TABS = {"assignments": "Assignments", "exams": "Exams", "events": "Events", "todos": "To-dos"}
# kind -> field -> its heading, then other headings that mean it, the surest first: with "Date" and "Due" side by side, the due date is Due
FIELDS = {
    "assignments": {"title": ("Name", "title assignment assignments homework task item work assignmentdue assignmentsdue"), "course": ("Class", "course subject module"), "date": ("Due date", "due deadline dueby duedatetime date dates when day"),
                    "start": ("Due time", "time"), "done": ("Done", "completed complete status finished"), "url": ("Link", "url website")},
    "exams": {"title": ("Name", "title exam exams test quiz"), "course": ("Class", "course subject module"), "date": ("Date", "day examdate when startdate"), "start": ("Starts", "start time starttime begins from"),
              "end": ("Ends", "end endtime to until"), "room": ("Room", "location place where"), "done": ("Done", "completed complete status finished")},
    "events": {"title": ("Name", "title event events subject summary class course"), "calendar": ("Calendar", "calendarname"), "date": ("Date", "day startdate firstday when"), "start": ("Starts", "start time starttime begins from"),
               "end": ("Ends", "end endtime to"), "last": ("Last day", "enddate"), "allDay": ("All day", "alldayevent"), "notes": ("Notes", "description note comments room location place where"),
               "days": ("Repeats on", "repeats days weekdays"), "every": ("Every", "interval"), "until": ("Until", "repeatuntil repeatsuntil")},
    "todos": {"title": ("Name", "text todo todos task title item"), "done": ("Done", "completed complete status finished")},
}
ONLY_NEW = ("days", "every", "until")  # for rows that aren't in the dashboard yet
DATES, TIMES, TICKS = ("date", "last", "until"), ("start", "end"), ("done", "allDay")
ID, BASE = "Dashboard id", "dashboard data"  # the hidden column, and the hidden tab with a mark of every cell as it was exported
COLORS = ("#60a5fa", "#34d399", "#f59e0b", "#f472b6", "#a78bfa", "#22d3ee", "#fb7185", "#a3e635")
YES, NO = {"yes", "y", "true", "x", "1", "done", "completed", "complete", "finished", "submitted", "turnedin", "✓", "✔", "☑"}, {"", "no", "n", "false", "0", "todo", "open", "notdone", "notstarted", "started", "inprogress", "ongoing", "incomplete", "pending", "☐"}


class Bad(Exception):
    """What is wrong, in plain words."""


class Slow(Bad):
    """Too much for one go: the whole import stops, not only a row."""


# --- An item as cells, and back ------------------------------------------------------------------

def clean(text: str) -> str:
    """As it comes back from a file: Excel keeps no control characters and one kind of line end."""
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]", "", text.replace("\r\n", "\n").replace("\r", "\n"))[:MAX_TEXT].strip()


def local(text: str, zone) -> datetime:
    """A saved moment on this zone's clock. A feed can send any year; in the calendar's first and last there may be no such moment there."""
    at = datetime.fromisoformat(text)
    return at.replace(year=min(max(at.year, 2), 9998)).astimezone(zone)


def cells(kind: str, x: dict, zone: ZoneInfo, calendars: dict) -> dict:
    """calendars: id -> the name you see."""
    at = lambda f: local(x[f], zone)
    if kind == "todos":
        c = {"title": clean(x["text"])}
    elif kind == "assignments":
        c = {"title": clean(x["title"]), "course": clean(x["course"]), "date": f"{at('dueAt').date()}", "start": f"{at('dueAt'):%H:%M}", "url": clean(x.get("url") or "")}
    else:
        a, b = at("startsAt"), at("endsAt")
        c = {"title": clean(x["title"]), "date": f"{a.date()}", "start": f"{a:%H:%M}", "end": f"{b:%H:%M}"}
        if kind == "exams":
            return {**c, "course": clean(x["course"]), "room": clean(x["location"] or ""), "done": _tick(x["status"] == "completed")}
        midnight = c["end"] == "00:00" and b.date() - a.date() == timedelta(days=1)  # ends as its day does
        last = b.date() - timedelta(days=x["allDay"] or midnight)
        if x["allDay"]:
            c.update(start="", end="")
        return {**c, "last": f"{last}" if last > a.date() else "", "allDay": _tick(x["allDay"]), "calendar": clean(calendars.get(x["calendarId"], "")), "notes": clean(x.get("notes") or "")}
    return {**c, "done": _tick(x["status"] == "completed")}


def _tick(on: bool) -> str:
    return "yes" if on else ""


def moment(day: date, hm: str, zone: ZoneInfo, exact: bool = True) -> datetime:
    at = datetime.combine(day, time.fromisoformat(hm), zone)
    real = at.astimezone(timezone.utc).astimezone(zone)
    if exact and real.replace(tzinfo=None) != at.replace(tzinfo=None):
        raise Bad("That time doesn’t exist: the clocks skip ahead that day.")
    return real


def _day(text: str, what: str) -> date:
    if not text:
        raise Bad(f"{what} is missing.")
    day = date.fromisoformat(text)
    if not 1970 <= day.year < 2100:
        raise Bad("Check the year.")
    return day


def times(kind: str, c: dict, zone: ZoneInfo, over: bool = False) -> dict:
    """startsAt, endsAt and allDay out of the cells. over: it already ended on the day after it started."""
    day = _day(c.get("date", ""), "The date")
    if kind == "assignments":
        return {"dueAt": moment(day, c.get("start") or "23:59", zone).isoformat()}
    start, end, last = c.get("start", ""), c.get("end", ""), c.get("last", "")
    if kind == "events" and (c.get("allDay") or not start):
        if end and not start:
            raise Bad("It has an end but no start.")
        last = _day(last, "") if last else day
        if last < day:
            raise Bad("The last day is before the first.")
        return {"startsAt": moment(day, "00:00", zone, False).isoformat(), "endsAt": moment(last + timedelta(days=1), "00:00", zone, False).isoformat(), "allDay": True}
    if not start or (kind == "exams" and not end):
        raise Bad("An exam needs a start and an end.")
    a = moment(day, start, zone)
    if not end:
        b = a.astimezone(timezone.utc).astimezone(zone) + timedelta(hours=1)
    else:
        # As in the form: an end before the start means the night after, for something in the evening.
        night = end <= start and (start >= "18:00" or end == "00:00" or over)
        b = moment(_day(last, "") if last else day + timedelta(days=night), end, zone)
    if b <= a:
        raise Bad("The end must be after the start.")
    return {"startsAt": a.isoformat(), "endsAt": b.isoformat(), **({"allDay": False} if kind == "events" else {})}


# --- The Excel file --------------------------------------------------------------------------------

def _mark(field: str, value: str) -> str:
    return hashlib.sha256(f"{field}\0{value}".encode("utf-8", "replace")).hexdigest()[:10]


def shown(snap: dict, looks: dict) -> dict:
    """Calendar id -> the name you see: your own for it, if you gave it one."""
    def name(c):
        look = looks.get(c["id"]) if isinstance(looks, dict) else None
        own = look.get("name") if isinstance(look, dict) else None
        return own if isinstance(own, str) and own.strip() else c["name"]

    return {c["id"]: name(c) for c in snap["calendars"]}


def export(snap: dict, looks: dict, zone: ZoneInfo) -> bytes:
    out = io.BytesIO()
    book = xlsxwriter.Workbook(out, {"in_memory": True})
    head, plain = book.add_format({"bold": True, "bottom": 1}), book.add_format({"valign": "top"})
    looks_like = {**{f: book.add_format({"num_format": "yyyy-mm-dd", "align": "left"}) for f in DATES}, **{f: book.add_format({"num_format": "h:mm AM/PM", "align": "left"}) for f in TIMES}}
    calendars, marks = shown(snap, looks), []
    for kind in KINDS:
        tab, fields = book.add_worksheet(TABS[kind]), FIELDS[kind]
        items = sorted(snap[kind], key=lambda x: (x.get("status") == "completed", x.get("dueAt") or x.get("startsAt") or "", x.get("sortOrder", 0)))
        for n, (f, (name, _)) in enumerate(fields.items()):
            tab.set_column(n, n, {"title": 44, "notes": 40, "url": 30, "course": 24, "calendar": 20, "room": 18}.get(f, 13), looks_like.get(f, plain))
            tab.write_string(0, n, name, head)
        tab.write_string(0, len(fields), ID, head)
        tab.set_column(len(fields), len(fields), None, None, {"hidden": True})
        tab.freeze_panes(1, 1)
        tab.autofilter(0, 0, max(1, len(items)), len(fields))  # with the hidden column, so sorting takes it along
        for row, x in enumerate(items, 1):
            c = cells(kind, x, zone, calendars)
            for n, f in enumerate(fields):
                _write(tab, row, n, f, c.get(f, ""), looks_like.get(f))
            tab.write_string(row, len(fields), x["id"][:MAX_TEXT])
            marks.append((kind, x["id"], " ".join(_mark(f, c.get(f, "")) for f in fields)))
    base = book.add_worksheet(BASE)
    base.hide()
    for row, line in enumerate(marks):
        for n, text in enumerate(line):
            base.write_string(row, n, text[:MAX_TEXT])
    book.close()
    return out.getvalue()


def _write(tab, row: int, n: int, field: str, value: str, look) -> None:
    if value and field in TIMES:
        tab.write_datetime(row, n, time.fromisoformat(value), look)
    elif value and field in DATES and value >= "1900-03-01":  # Excel counts from 1900, with a day too many in that February
        tab.write_datetime(row, n, date.fromisoformat(value), look)
    elif value:
        tab.write_string(row, n, value)  # as text whatever it holds: a name with a = is no formula


# --- Reading a file or a pasted table ----------------------------------------------------------------

def _room(data: bytes) -> None:
    """Refuses a workbook that would take too much memory, before the reader that takes it is let near it."""
    try:
        book = zipfile.ZipFile(io.BytesIO(data))
        parts = book.infolist()
        names = {n.lower() for n in book.namelist()}
        # The reader knows other formats too, which are not counted below: only Excel's own gets to it.
        if "xl/workbook.xml" not in book.namelist() or names & {"mimetype", "content.xml", "xl/workbook.bin"}:
            raise Bad("That isn’t an Excel file. Save it as Excel (.xlsx) or CSV.")
        if sum(p.file_size for p in parts) > MAX_UNPACKED:
            raise Bad("The file is too large.")
        look = _Room()
        # The shared texts first, so it is known how long they are when a cell uses one.
        for p in sorted(parts, key=lambda p: "sharedstrings" not in p.filename.lower()):
            if p.filename.lower().endswith((".xml", ".rels")):
                look.at(book, p)
    except Bad:
        raise
    except Exception as e:  # zipfile, zlib and expat each have a few of their own
        raise Bad("The file is damaged or locked with a password.") from e


class _Room:
    """Adds up, over all sheets, what the reader will need. It takes room for everything between a sheet's first cell and its last, so one
    cell far away is enough to fill the memory; and it copies a shared text into every cell that uses it.
    (A part that is larger than it claims doesn't get this far: zipfile reads no further.)"""

    def __init__(self):
        self.cells, self.text, self.shared, self.seen = 0, 0, [], set()

    def refuse(self, *_):
        raise Bad("The file holds something no spreadsheet needs.")

    def once(self, what: tuple) -> None:
        if what in self.seen:
            self.refuse()  # the same sheet named many times would be read as many times
        self.seen.add(what)

    def at(self, book: zipfile.ZipFile, part: zipfile.ZipInfo) -> None:
        self.rows = self.wide = self.tall = self.here = 0
        self.value, self.is_shared = None, False  # the text of a cell's value while it is being read
        parser = expat.ParserCreate()
        parser.StartDoctypeDeclHandler = self.refuse  # no Excel file has one, and it can make a small file endless
        parser.StartElementHandler, parser.EndElementHandler, parser.CharacterDataHandler = self.start, self.end, self.chars
        with book.open(part) as f:
            while chunk := f.read(1 << 16):
                parser.Parse(chunk)
        parser.Parse(b"", True)
        self.cells += self.wide * self.tall

    def start(self, name: str, attrs: dict) -> None:
        name = name.rpartition(":")[2]
        if name == "Relationship" and attrs.get("Type", "").endswith("/worksheet"):
            self.once(("target", attrs.get("Target", "").lower()))
            if not attrs.get("Target", "").lower().endswith(".xml"):
                self.refuse()  # a sheet under another name would not be looked at here
        elif name == "sheet":
            self.once(("sheet", next((v for k, v in attrs.items() if k.rpartition(":")[2] == "id"), "")))
        elif name == "si":
            self.shared.append(0)
        elif name == "row":
            self.here, self.rows = 0, self.rows + 1
            self.tall = max(self.tall, self.rows, int(attrs.get("r") or 0))
        elif name == "c":
            self.here, self.is_shared = self.here + 1, attrs.get("t") == "s"
            if m := re.fullmatch(r"([A-Za-z]{1,7})(\d{1,9})", attrs.get("r") or "", re.ASCII):
                col = 0
                for letter in m[1].upper():
                    col = col * 26 + ord(letter) - 64
                self.here, self.tall = max(self.here, col), max(self.tall, int(m[2]))
            self.wide = max(self.wide, self.here)
        elif name == "v" and self.is_shared:
            self.value = ""
        if self.cells + self.wide * self.tall > MAX_CELLS:
            raise Bad("There is something very far down or to the right in this file. Delete the empty rows and columns, or paste the table instead.")

    def chars(self, text: str) -> None:
        if self.value is not None:
            self.value += text[:20]
        elif self.shared:
            self.shared[-1] += len(text)

    def end(self, name: str) -> None:
        if self.value is not None and name.rpartition(":")[2] == "v":
            n, self.value = int(self.value), None
            self.text += self.shared[n] if 0 <= n < len(self.shared) else 0
            if self.text > MAX_UNPACKED:
                raise Bad("The file is too large.")


def _workbook(data: bytes) -> tuple[list, dict]:
    """[(name, its rows, each a list of values)], and the marks of the hidden tab."""
    _room(data)
    try:
        book = python_calamine.load_workbook(io.BytesIO(data))
        tabs = [(m.name, book.get_sheet_by_name(m.name), m.visible) for m in book.sheets_metadata if m.typ == python_calamine.SheetTypeEnum.WorkSheet]
        marks = {}
        for name, tab, _ in tabs:
            if name == BASE:
                marks = {(str(r[0]), str(r[1])): str(r[2]).split() for r in tab.to_python() if len(r) >= 3}
        return [(name, tab.to_python(skip_empty_area=False)) for name, tab, seen in tabs if name != BASE and seen == python_calamine.SheetVisibleEnum.Visible], marks
    except python_calamine.CalamineError as e:
        raise Bad("The file is damaged or locked with a password.") from e


LISTED = r"^\s*(?:(?:[-*+•◦–]|\d{1,3}[.)])\s+(?:\[[ xX]?\]\s*)?|\[[ xX]?\]\s*|[☐☑✓✔]\s*)"


def _text(data: bytes) -> tuple[list, bool]:
    """The rows of a CSV file or of something pasted, and whether commas parted them."""
    if data[:2] in (b"\xff\xfe", b"\xfe\xff"):
        text = data.decode("utf-16", "replace")
    else:
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = data.decode("cp1252", "replace")  # what Excel on Windows still writes for "CSV"
    if re.search(r"[\x00-\x08\x0e-\x1f]", text) or text.startswith(("%PDF", "{\\rtf", "<!DOCTYPE", "<html")):
        raise Bad("That isn’t a table. Use an Excel (.xlsx) or CSV file, or paste the rows.")
    lines = [x for x in text.splitlines() if x.strip()]
    most = lambda sign: len(lines) > 1 and sum(bool(re.search(sign, x)) for x in lines) * 2 > len(lines)
    if not any("\t" in x for x in lines):
        if most(r"\|"):  # a table as Markdown and many programs write it
            return [[c.strip() for c in x.strip().strip("|").split("|")] for x in lines if not re.fullmatch(r"[\s|:+=-]+", x)], False
        if most(r"\S {2,}\S") and not most(","):  # columns lined up with spaces
            return [re.split(r"\s{2,}", x.strip()) for x in lines], False
        if most(LISTED) and not most(","):  # a list, with its dots, numbers or boxes; a ticked box is done
            return [[re.sub(LISTED, "", x).strip(), "yes" if re.match(r"\W*\[x\]", x, re.I) else ""] for x in lines], False
    lines = lines[:20]
    often = {d: sum(d in x for x in lines) for d in ",;"}
    split = max(often, key=often.get)
    if any("\t" in x for x in lines) or often[split] * 2 < len(lines):  # a comma now and then belongs to the text
        split = "\t"
    try:
        rows = [r for r in csv.reader(io.StringIO(text, newline=""), delimiter=split, skipinitialspace=True)]
    except csv.Error as e:
        raise Bad("That table can’t be read.") from e
    if split == ",":  # "Dec 28, 2026" without quotes falls apart
        for r in rows:
            for n in range(len(r) - 1, 0, -1):
                if re.fullmatch(r"\s*(19[7-9]\d|20\d\d)\s*", r[n], re.ASCII) and re.search(r"\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(st|nd|rd|th)?\s*$", r[n - 1], re.I | re.ASCII):
                    r[n - 1:n + 1] = [f"{r[n - 1]}, {r[n].strip()}"]
    return rows, split == ","


def as_text(v) -> str:
    if isinstance(v, bool):
        return _tick(v)
    if isinstance(v, float):
        return str(int(v)) if v.is_integer() and abs(v) < 1e15 else str(v)
    if isinstance(v, datetime):
        return v.strftime("%Y-%m-%d") if v.time() == time(0) else f"{v:%Y-%m-%d %H:%M}"
    if isinstance(v, time):
        return f"{v:%H:%M}"
    if isinstance(v, timedelta):  # how some files hold a time
        return f"{(datetime.min + v):%H:%M}" if timedelta(0) <= v < timedelta(days=1) else str(v)
    return clean(str(v))


def when(text: str, today: date) -> tuple[str, str, str] | None:
    """A cell with a date, and maybe a time or two behind it: "Dec 28", "12/28 at 11:59 PM", "2026-12-28T10:00", "Mon Dec 28, 10-11:30 AM"."""
    if len(text) > 100:
        return None  # nobody writes a date that long, and every space in it would be tried
    if day := typed.parse_date(text, today):
        return f"{day}", "", ""
    for x in re.finditer(r"\s*(?:,|\bat\b|@|(?<=\d)T(?=\d)|\s)\s*", text):
        day, clock = typed.parse_date(text[:x.start()], today), hours(text[x.end():])
        if day and clock:
            return f"{day}", *clock
    return None


def hours(text: str) -> tuple[str, str] | None:
    """A time, or from one to another; "1-2:15 PM" starts in the afternoon too."""
    if len(text) > 100:
        return None
    if t := typed.parse_time(re.sub(r"(?<=\d:\d\d):\d\d(?=\s*[ap]|$)", "", text, flags=re.I)):
        return f"{t:%H:%M}", ""
    parts = re.split(r"\s*(?:-|–|—|\bto\b)\s*", text.strip(), maxsplit=1)
    if len(parts) != 2 or not (end := typed.parse_time(parts[1])) or not typed.parse_time(parts[0]):
        return None
    half = re.search(r"([ap])\.?m?\.?$", parts[1], re.I)
    start = typed.parse_time(parts[0])
    if half and re.fullmatch(r"[\d:.\s]+", parts[0]):
        same = typed.parse_time(parts[0] + half[1])
        start = same if same and same < end else typed.parse_time(parts[0] + "a") or start
    return f"{start:%H:%M}", f"{end:%H:%M}"


def read(field: str, v, today: date) -> dict:
    """A cell as our plain text, by field: a cell with a date can hold the times too."""
    if isinstance(v, float) and not isinstance(v, bool):
        if field in DATES and 20_000 < v < 80_000:  # a date without its look: days since 1899-12-30
            v = datetime(1899, 12, 30) + timedelta(minutes=round(v * 1440))
        elif field in TIMES and 0 <= v < 1:
            v = (datetime.min + timedelta(minutes=round(v * 1440))).time()
    if field in TIMES and isinstance(v, datetime):
        v = v.time()
    text = as_text(v)
    if not text:
        return {field: ""}
    if field in DATES:
        if not (found := when(text, today)):
            raise Bad(f"Can’t read the date “{text[:40]}”. Try 12/28 or Dec 28.")
        return {field: found[0], **({"start?": found[1], "end?": found[2]} if field == "date" else {})}
    if field in TIMES:
        if not (found := hours(text)):
            raise Bad(f"Can’t read the time “{text[:40]}”. Try 7:45 PM or 19:45.")
        return {field: found[0], **({"end?": found[1]} if field == "start" else {})}
    if field in TICKS:
        word = typed.key(text)
        if word not in YES | NO:
            raise Bad(f"“{text[:40]}” should be yes or empty.")
        return {field: _tick(word in YES)}
    return {field: text}


# --- Which column is what --------------------------------------------------------------------------

def _columns(kind: str, row: list) -> list:
    """The fields a row of headings names, each once: where its surest word stands."""
    words, out = [typed.key(as_text(v)) if isinstance(v, str) else "" for v in row], ["id" if v == ID else None for v in row]
    for f, (name, more) in FIELDS[kind].items():
        if at := next((words.index(w) for w in (typed.key(name), *more.split()) if w in words and not out[words.index(w)]), -1) + 1:
            out[at - 1] = f
    return out


NEEDS = {"assignments": ("title", "course", "date"), "exams": ("title", "course", "date", "start"), "events": ("title", "date"), "todos": ("title",)}


def _head(kind: str, full: list, today: date) -> tuple[tuple, int | None]:
    """The row of headings for this kind, if there is one, and how well it fits. full: [(line, row)]."""
    best, at = (-9, -9), None
    for n, (_, row) in enumerate(full[:10]):
        named, texts = [f for f in _columns(kind, row) if f and f != "id"], [as_text(v) for v in row if as_text(v)]
        if len(full[0][1]) == 1 and max(len(r) for _, r in full) == 1:
            sure = n == 0 and typed.key(texts[0]) in ("name", "title", "task", "tasks", "todo", "todos")  # in a plain list "Work" is a line like any other
        else:  # one known word is enough in a first row that holds nothing but words
            sure = len(named) >= 2 or (n == 0 and named and len(texts) > 1 and not any(re.fullmatch(r"[\W\d]+", t) or when(t, today) for t in texts))
        missing = sum(f not in named and not (f == "date" and "days" in named) for f in NEEDS[kind])
        if sure and (len(named) - missing, -missing) > best:
            best, at = (len(named) - missing, -missing), n
    return best, at


def _guess(kind: str, rows: list, today: date, courses: set, known: list = ()) -> list:
    """What the cells themselves look like. known: what the headings said; then only a missing name is looked for."""
    wide = max(map(len, rows), default=0)
    columns = [[as_text(r[n]) for r in rows[:50] if n < len(r) and as_text(r[n])] for n in range(wide)]
    most = lambda n, test: columns[n] and sum(bool(test(v)) for v in columns[n]) >= 0.6 * len(columns[n])
    out: list = [*known, *[None] * (wide - len(known))]
    clock = lambda v: (":" in v or re.search(r"\d\s*[ap]\.?m?\.?$|^noon$|^midnight$", v, re.I)) and hours(v)
    tests = [("date", lambda v: when(v, today)), ("start", clock), ("end", clock), ("last", lambda v: when(v, today)), ("url", lambda v: re.match(r"https?://", v)),
             ("done", lambda v: typed.key(v) in (YES | NO) - {"1", "0"}), ("course", lambda v: typed.key(v) in courses)]
    for f, test in tests if not known else ():
        if f in FIELDS[kind] and (n := next((n for n in range(wide) if not out[n] and most(n, test)), None)) is not None:
            out[n] = f
    left = sorted((n for n in range(wide) if not out[n] and columns[n]), key=lambda n: -len(set(columns[n])) / len(columns[n]) * sum(map(len, columns[n])) / len(columns[n]))
    if left and "title" not in out:
        out[left.pop(0)] = "title"
    if left and not known and "course" in FIELDS[kind] and "course" not in out and most(left[0], lambda v: re.search(r"[^\W\d]", v)):
        out[left[0]] = "course"
    return out


def tables(data: bytes, chosen: dict, today: date, courses: set) -> tuple[list, dict]:
    """Every table in it: its kind, headings, columns and rows. chosen: what you corrected, by the table's number: {"kind", "columns"}."""
    if data[:4] == b"\xd0\xcf\x11\xe0":
        raise Bad("That is an old Excel file, or one locked with a password. Save it as .xlsx without a password.")
    commas = False
    if data[:4] == b"PK\x03\x04":
        sheets, marks = _workbook(data)
    else:
        rows, commas = _text(data)
        sheets, marks = [("", rows)], {}
    out = []
    for name, rows in sheets:
        full = [(n, r) for n, r in enumerate(rows, 1) if any(as_text(v) for v in r)]
        if not full:
            continue
        if max(len(r) for _, r in full) > MAX_COLUMNS:
            raise Bad(f"That is more than {MAX_COLUMNS} columns. Take out the ones you don’t need.")
        mine = chosen.get(str(len(out))) or {}
        named = next((k for k in KINDS if typed.key(name) in (typed.key(TABS[k]), k, k[:-1])), None)
        heads = {k: _head(k, full, today) for k in KINDS}
        kind = mine.get("kind") or named or max(KINDS, key=lambda k: heads[k][0])
        if not mine.get("kind") and not named and heads[kind][1] is None:  # no headings: with a date it is work, without one a plain list
            kind = "assignments" if "date" in _guess("assignments", [r for _, r in full], today, courses) else "todos"
        if kind == "todos" and not mine.get("kind") and not named and "date" in _columns("assignments", full[heads[kind][1]][1] if heads[kind][1] is not None else []):
            kind = "assignments"  # "Name, Due": a to-do has no date, and it must not go unsaid
        at = heads[kind][1]
        head, body = (full[at][1], full[at + 1:]) if at is not None else ([], full)
        if kind == "todos" and commas and not head and not mine.get("columns"):
            body = [(n, [", ".join(as_text(v) for v in r if as_text(v))]) for n, r in body]
        columns = _guess(kind, [r for _, r in body], today, courses, _columns(kind, head) if head else ())
        if isinstance(mine.get("columns"), list):
            ids = [n for n, f in enumerate(columns) if f == "id"]
            columns = [f if isinstance(f, str) and f in FIELDS[kind] and f not in mine["columns"][:n] else None for n, f in enumerate(mine["columns"])]
            for n in ids:
                columns[n:n + 1] = ["id"]
        wide = max([len(head), *(len(r) for _, r in body)])
        columns += [None] * (wide - len(columns))
        out.append({"name": name, "kind": kind, "heads": [as_text(v)[:60] for v in head], "columns": columns[:wide], "rows": body, "own": "id" in columns})
    if not out:
        raise Bad("There is nothing in it.")
    if sum(len(t["rows"]) for t in out) > MAX_ROWS:
        raise Bad(f"That is more than {MAX_ROWS:,} rows. Import it in parts.")
    return out, marks


# --- What it would change ----------------------------------------------------------------------------

def _change(type_: str, **rest) -> dict:
    return {"type": type_, **rest, "mid": uuid4().hex, "at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")}


class Preview:
    def __init__(self, snap: dict, looks: dict, zone: ZoneInfo, today: date, week_start: int, course: str, first: str = "", until: str = ""):
        self.snap, self.zone, self.today, self.week_start, self.course = snap, zone, today, week_start, course
        self.first, self.until_day = (read("date", v, today)["date"] for v in (first, until))
        self.calendars = shown(snap, looks)
        self.calendar_ids: dict = {}
        for i, n in (*self.calendars.items(), *((c["id"], c["name"]) for c in snap["calendars"])):  # the name you see comes first
            self.calendar_ids.setdefault(typed.key(n), i)
        self.names = {x["course"] for k in ("assignments", "exams") for x in snap[k]} | set(snap["classes"])
        self.courses = {typed.key(c): c for c in sorted(self.names, reverse=True) if c}
        self.items = {k: {x["id"]: x for x in snap[k]} for k in KINDS}
        # What a row without an id is compared with: yours, then the new ones above it. (item or None, its cells, where)
        self.known = {k: [(x, cells(k, x, zone, self.calendars), "") for x in snap[k]] for k in KINDS}
        self.colors = cycle([c for c in COLORS if c not in {x["color"].lower() for x in snap["calendars"]}] or COLORS)
        self.rows, self.same, self.marks = [], 0, {}
        self.until, self.room = clock_.monotonic() + MAX_SECONDS, MAX_ANSWER

    def run(self, found: list, marks: dict) -> None:
        self.marks = {(kind, tid): dict(zip(FIELDS[kind], m)) for (kind, tid), m in marks.items() if kind in FIELDS}
        for t in found:
            owner = self.owners(t)
            for line, values in t["rows"]:
                self.table, self.line, self.kind = t["name"], line, t["kind"]
                self.hurry()
                try:
                    c, tid = self.take(t, values)
                    if c:
                        self.row(t["kind"], c, *((tid, "") if owner.get(tid) == line else ("", tid)))
                except Slow:
                    raise
                except Bad as e:
                    first = next((as_text(v) for v, f in zip(values, t["columns"]) if f == "title"), "")
                    self.say("problem", first, str(e))

    def untouched(self, kind: str, tid: str, f: str, text: str) -> bool:
        """As it was exported or, if the file doesn't remember that, as it is now."""
        if was := self.marks.get((kind, tid)):
            return _mark(f, text) == was.get(f)
        item = self.items[kind].get(tid)
        return bool(item) and cells(kind, item, self.zone, self.calendars).get(f, "") == text

    def owners(self, t: dict) -> dict:
        """id -> the line it belongs to. Of a row and its copies, that is the one changed least."""
        best: dict = {}
        for line, values in t["rows"]:
            row = dict(zip(t["columns"], values))
            if tid := str(row.pop("id", "") or ""):
                changed = sum(not self.untouched(t["kind"], tid, f, as_text(v)) for f, v in row.items() if f)
                best[tid] = min(best.get(tid, (changed, line)), (changed, line))
        return {tid: line for tid, (_, line) in best.items()}

    def hurry(self) -> None:
        if clock_.monotonic() > self.until:  # others wait for this one
            raise Slow("This takes too long to compare. Import it in parts.")

    def class_(self, name: str) -> str:
        """The class you have, if this is only another way to write it."""
        return name if name in self.names else self.courses.setdefault(typed.key(name), name)

    def take(self, t: dict, values: list) -> tuple[dict, str]:
        """The row's cells by field, and its id."""
        c, wrong, tid = {}, None, ""
        for f, v in zip(t["columns"], values):
            if f == "id":
                tid = str(v)
            elif f:
                try:
                    got = read(f, v, self.today)
                    if t["kind"] == "assignments" and re.search(r"\bmidnight\b", as_text(v), re.I):  # due at midnight: at the end of that day
                        got = {k: "23:59" if x == "00:00" else x for k, x in got.items()}
                    c.update(got)
                except Bad as e:
                    wrong = wrong or e
        if not any(c.values()) and not wrong:
            return {}, ""  # emptied: the same as taken out
        if wrong:
            raise wrong
        for f in ("start", "end"):  # times that stood in the date's cell, or behind the start
            if (more := c.pop(f + "?", "")) and f in FIELDS[t["kind"]]:
                if c.get(f) not in (None, "", more) and not (tid and self.untouched(t["kind"], tid, f, c[f])):
                    raise Bad(f"It has two different times: {c[f]} and {more}.")
                c[f] = more
        if c.get("days") and not tid:  # a schedule, which only says the weekdays
            first = c.get("date") or self.first
            if last := "" if c.get("until") else c.pop("last", ""):  # when it stops, not when each meeting ends; and its first day is when classes start
                c["until"], c["date"] = last, ""
            c["until"] = c.get("until") or self.until_day
            if not c.get("date") and first and (days := typed.parse_days(c["days"])):
                day = date.fromisoformat(first)
                c["date"] = next(f"{d}" for n in range(7) if (d := day + timedelta(days=n)).weekday() in days)
            if not c.get("date") or not c["until"]:
                raise Bad("It repeats, but the first or the last day is missing. Fill them in above.")
        if self.course and "course" in FIELDS[t["kind"]] and not c.get("course") and not tid:
            c["course"] = self.course
        return c, tid

    def say(self, state: str, title: str, why: str = "", options: list = ()) -> None:
        self.rows.append({"n": len(self.rows), "table": self.table, "line": self.line, "kind": self.kind, "state": state, "title": title[:200], "why": why, "options": list(options)})

    def row(self, kind: str, c: dict, tid: str, copy: str) -> None:
        """tid: the item it is. copy: the item whose row it was copied from."""
        if tid and (item := self.items[kind].get(tid)):
            return self.edited(kind, item, c)
        if tid and (kind, tid) in self.marks:
            new = self.new(kind, c)
            if (found := self.closest(kind, c, cells(kind, new["after"], self.zone, self.calendars), "")) and not found[0]:
                self.same += 1  # added back already
                return
            touched = any(not self.untouched(kind, tid, f, v) for f, v in c.items())
            return self.say("unclear", c.get("title", ""), "You deleted this in the dashboard after exporting" + (", and changed it in the file." if touched else "."), [new])
        self.unknown(kind, c, copy)

    # An item of the export
    def edited(self, kind: str, item: dict, c: dict) -> None:
        now, was = cells(kind, item, self.zone, self.calendars), self.marks.get((kind, item["id"]), {})
        mine = {f: v for f, v in c.items() if f not in ONLY_NEW and v != now.get(f, "") and _mark(f, v) != was.get(f)}
        if any(c.get(f) for f in ONLY_NEW):
            raise Bad("Only a new row can repeat. Empty the repeat columns, or add it as a row of its own.")
        if not mine:
            self.same += 1
            return
        change = self.update(kind, item, now, mine)
        if not change["mutations"]:
            self.same += 1
            return
        both = [FIELDS[kind][f][0].lower() for f in mine if f in was and _mark(f, now.get(f, "")) != was[f]]
        if both:
            return self.say("unclear", now["title"], f"Changed in the file and in the dashboard: {', '.join(both)}. Update takes the file’s.", [change])
        self.say("change", now["title"], "", [change])

    def update(self, kind: str, item: dict, now: dict, mine: dict) -> dict:
        c, one, new = {**now, **mine}, kind[:-1], dict(item)
        self.check(kind, mine)
        text = "text" if kind == "todos" else "title"
        if "title" in mine:
            new[text] = mine["title"]
        if "course" in mine:
            new["course"] = self.class_(mine["course"])
        for f, to in (("url", "url"), ("room", "location"), ("notes", "notes")):
            if f in mine:
                new[to] = mine[f] or None
        if "calendar" in mine:
            new["calendarId"] = self.calendar(mine["calendar"])
        if mine.keys() & {"date", "start", "end", "last", "allDay"}:
            a, b = (local(item[f], self.zone) for f in ("startsAt", "endsAt")) if kind != "assignments" else (None, None)
            nights = (b.date() - a.date()).days if b else 0
            if nights and "last" not in mine and not item.get("allDay"):
                if nights == 1 and now["end"] <= now["start"]:  # one night: the new times say which day it ends on
                    c["last"] = c["last"] if kind == "events" and not mine.keys() & {"start", "end", "allDay"} else ""
                else:  # over several days: as many as before
                    c["last"] = f"{a.date() + timedelta(days=nights - (now['end'] == '00:00' and bool(c.get('allDay'))))}"
            if "last" not in mine and c.get("last") and c.get("date"):  # the first day moved: the last one moves along
                try:
                    c["last"] = f"{date.fromisoformat(c['last']) + (date.fromisoformat(c['date']) - date.fromisoformat(now['date']))}"
                except OverflowError:
                    raise Bad("Check the year.") from None
            if kind == "events" and "allDay" in mine and not mine["allDay"] and not c.get("start"):
                raise Bad("It isn’t all day any more, so it needs a start.")
            over = kind != "assignments" and now["end"] <= now["start"]
            for f, v in times(kind, c, self.zone, over).items():
                minute = lambda x: local(x, timezone.utc).replace(second=0, microsecond=0)
                if f == "allDay" or minute(v) != minute(item[f]):  # the same minute keeps its exact moment
                    new[f] = v
        patch = {f: v for f, v in new.items() if v != item.get(f)}
        out = []
        if patch:
            out.append(_change("todo.rename", targetId=item["id"], text=patch["text"]) if kind == "todos" else _change(f"{one}.update", targetId=item["id"], patch=patch))
        if "done" in mine:
            out.append(_change(f"{one}.setStatus", targetId=item["id"], status="completed" if mine["done"] else "todo"))
            new.update(status=out[-1]["status"], completedAt=out[-1]["at"] if mine["done"] else None)
        return {"do": "update", "mutations": out, "was": {f: item.get(f) for f in new if new[f] != item.get(f) and f != "completedAt"}, "before": item, "after": new}

    def check(self, kind: str, mine: dict) -> None:
        for f, name in (("title", "name"), ("course", "class")):
            if mine.get(f) == "":
                raise Bad(f"The {name} is missing." + (" Fill in “Class for rows without one” above." if f == "course" else ""))
        if (url := mine.get("url")) and not re.match(r"https?://", url, re.I):
            if not re.fullmatch(r"[\w-]+(\.[\w-]+)+(/\S*)?", url):
                raise Bad("The link has to start with https://.")
            mine["url"] = f"https://{url}"
        for f, most in (("title", 500), ("course", 80), ("calendar", 80), ("room", 200)):
            if len(mine.get(f, "")) > most:
                raise Bad(f"The {FIELDS[kind][f][0].lower()} is longer than {most} characters.")

    def calendar(self, name: str) -> str:
        """The id of the calendar with this name; one you don't have yet becomes a row of its own."""
        if not name:
            return OWN_CALENDAR
        if exact := next((i for i, n in self.calendars.items() if n == name), None):
            return exact
        if typed.key(name) not in self.calendar_ids:
            new = {"id": uuid4().hex, "name": name, "color": next(self.colors), "source": "manual"}
            self.calendar_ids[typed.key(name)] = new["id"]
            self.calendars[new["id"]] = name
            kind, self.kind = self.kind, "calendars"
            self.say("add", name, "", [{"do": "add", "mutations": [_change("calendar.add", calendar=new)], "was": None, "before": None, "after": new}])
            self.kind = kind
        return self.calendar_ids[typed.key(name)]

    # A row the dashboard doesn't know
    def closest(self, kind: str, c: dict, full: dict, copy: str) -> tuple | None:
        """The nearest thing you have or that stands above it: (in how many details it differs, days apart, _, item, its cells, where)."""
        group, given = {"events": "calendar"}.get(kind, "course"), {f for f in c if c[f]} - {"done", *ONLY_NEW}
        close, tried = [], 0
        of_group: dict = {}  # a class's or calendar's name -> whether it is this one's: there are few of them and many items
        for item, theirs, where in self.known[kind]:
            if group in FIELDS[kind] and (group == "course" or c.get(group)):
                if theirs[group] not in of_group:
                    of_group[theirs[group]] = typed.key(theirs[group]) == typed.key(full[group])
                if not of_group[theirs[group]]:
                    continue
            if kind == "events" and theirs["date"] != full["date"]:  # a lecture has the same name every time
                continue
            self.hurry()
            if theirs["title"] != full["title"] and ((tried := tried + 1) > 1000 or not typed.alike(theirs["title"][:200], full["title"][:200])):
                continue
            away = abs(date.fromisoformat(theirs["date"]) - date.fromisoformat(full["date"])).days if kind != "todos" else 0
            differs = sum(theirs.get(f, "") != full.get(f, "") for f in given)
            if differs and item and item["id"] == copy:
                continue  # it was copied to become another one
            close.append((differs, away, len(close), item, theirs, where))
        return min(close, default=None)

    def unknown(self, kind: str, c: dict, copy: str) -> None:
        new = self.new(kind, c)
        full = cells(kind, new["after"], self.zone, self.calendars)
        if not (found := self.closest(kind, c, full, copy)):
            self.known[kind].append((None, full, f"row {self.line}"))
            return self.say("add", full["title"], "", [new])
        differs, _, _, item, theirs, where = found
        done = kind == "todos" and theirs["done"] and not c.get("done")
        tick = c.get("done") and not theirs.get("done")
        there = {(x["title"], datetime.fromisoformat(x["startsAt"])) for x in self.snap["events"]} if "events" in new else set()
        if item and not differs and not done and not tick and all((x["title"], datetime.fromisoformat(x["startsAt"])) in there for x in new["mutations"][0].get("events", [])):
            self.same += 1
            return
        if item is None:
            return self.say("unclear", full["title"], f"Much the same as {where} in this table.", [new])
        options = [new]
        if "events" not in new and (update := self.update(kind, item, theirs, {f: c[f] for f in c if c[f] and f not in ONLY_NEW and c[f] != theirs.get(f, "")}))["mutations"]:
            options.insert(0, update)
        self.say("unclear", full["title"], "You have this on your list already, done." if done else "You have this, but not done." if tick and not differs else "Looks like one you already have.", options)

    def new(self, kind: str, c: dict) -> dict:
        c = {"title": "", **({"course": ""} if "course" in FIELDS[kind] else {}), **c}
        if c.get("course"):
            c["course"] = self.class_(c["course"])
        self.check(kind, c)
        at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        base = {"id": uuid4().hex, "source": "manual"}
        state = {"status": "completed" if c.get("done") else "todo", "completedAt": at if c.get("done") else None}
        if kind == "todos":
            x = {**base, "text": c["title"], **state, "sortOrder": 0, "createdAt": at}
        elif kind == "assignments":
            x = {**base, "title": c["title"], "course": c["course"], **times(kind, c, self.zone), **state, "sortOrder": 0, **({"url": c["url"]} if c.get("url") else {})}
        elif kind == "exams":
            x = {**base, "title": c["title"], "course": c["course"], **times(kind, c, self.zone), "location": c.get("room") or None, **state}
        else:
            x = {**base, "title": c["title"], **times(kind, c, self.zone), "calendarId": self.calendar(c.get("calendar", "")), "kind": "other", "notes": c.get("notes") or None}
            if any(c.get(f) for f in ONLY_NEW):
                events = self.meetings(x, c)
                return {"do": "add", "mutations": [_change("event.addMany", events=events)], "was": None, "before": None, "after": events[0], "events": len(events), "last": events[-1]["startsAt"]}
        one = kind[:-1]
        return {"do": "add", "mutations": [_change(f"{one}.add", **{one: x})], "was": None, "before": None, "after": x}

    def meetings(self, x: dict, c: dict) -> list:
        """A repeating event as its meetings, on the same clock times all through. The first one always counts."""
        days = typed.parse_days(c.get("days", ""))
        if not days:
            raise Bad("Write the days it repeats on, such as Mon, Wed.")
        every = {"": 1, "1": 1, "week": 1, "1week": 1, "everyweek": 1, "weekly": 1, "2": 2, "2weeks": 2, "otherweek": 2, "everyotherweek": 2, "biweekly": 2}.get(typed.key(c.get("every", "")))
        if not every:
            raise Bad("“Every” can be 1 or 2 weeks.")
        first, until = date.fromisoformat(c["date"]), _day(c.get("until", ""), "The day it repeats until")
        if until < first:
            raise Bad("It ends repeating before it starts.")
        a, b = (datetime.fromisoformat(x[f]).astimezone(self.zone) for f in ("startsAt", "endsAt"))
        long, series, out = b.date() - a.date(), uuid4().hex, []
        week = first - timedelta(days=(first.weekday() + 1 - self.week_start) % 7)
        for n in range((until - first).days + 1):
            day = first + timedelta(days=n)
            if n and (day.weekday() not in days or (day - week).days // 7 % every):
                continue
            if len(out) == MAX_TIMES:
                raise Bad(f"That repeats more than {MAX_TIMES} times.")
            self.room -= 400 + len(x["title"]) + len(x["notes"] or "")
            if self.room < 0:
                raise Slow("That makes too many events at once. Import it in parts.")
            start, end = moment(day, f"{a:%H:%M}", self.zone, False), moment(day + long, f"{b:%H:%M}", self.zone, False)
            out.append({**x, "id": uuid4().hex, "startsAt": start.isoformat(), "endsAt": max(end, start + timedelta(minutes=1)).isoformat(), "series": series})
        return out


def preview(data: bytes, snap: dict, looks: dict, zone: ZoneInfo, week_start: int, chosen: dict, course: str = "", first: str = "", until: str = "") -> dict:
    today = datetime.now(zone).date()
    p = Preview(snap, looks, zone, today, week_start, clean(course), first, until)
    found, marks = tables(data, chosen, today, set(p.courses))
    p.run(found, marks)
    count = Counter(r["state"] for r in p.rows)
    return {"rows": p.rows, "same": p.same, "counts": {k: count[k] for k in ("add", "change", "unclear", "problem")}, "exported": bool(marks),
            "tables": [{**{k: t[k] for k in ("name", "kind", "heads", "columns", "own")}, "sample": [[as_text(v)[:60] for v in r] for _, r in t["rows"][:3]], "count": len(t["rows"])} for t in found],
            "fields": {k: [[f, name] for f, (name, _) in fields.items()] for k, fields in FIELDS.items()}}
