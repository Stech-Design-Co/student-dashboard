"""Spreadsheets, from outside over HTTP. python -m unittest test_sheet"""
import io
import json
import os
import random
import tempfile
import unittest
import zipfile
from datetime import date, datetime, time, timedelta
from pathlib import Path
from unittest import mock

import python_calamine
import xlsxwriter
from fastapi.testclient import TestClient

import app as api
import sheet
import store
from test_app import CAL, ev, ex, hw, no_login, todo
from test_history import bare

NY = "America/New_York"
YEAR = date.today().year + 1  # dates without a year mean the coming one, so the tests write it out


def write(tabs, hidden=()):
    """A workbook of {name: rows}, as someone's spreadsheet app would save it."""
    out = io.BytesIO()
    book = xlsxwriter.Workbook(out, {"in_memory": True})
    looks = {date: book.add_format({"num_format": "yyyy-mm-dd"}), time: book.add_format({"num_format": "hh:mm"}), datetime: book.add_format({"num_format": "yyyy-mm-dd hh:mm"})}
    for name, rows in tabs.items():
        tab = book.add_worksheet(name)
        if name in hidden:
            tab.hide()
        for r, row in enumerate(rows):
            for c, v in enumerate(row):
                if isinstance(v, str):
                    tab.write_string(r, c, v)
                elif v is not None:
                    tab.write(r, c, v, looks.get(type(v)))
    book.close()
    return out.getvalue()


def open_(data):
    book = python_calamine.load_workbook(io.BytesIO(data))
    return {n: book.get_sheet_by_name(n).to_python(skip_empty_area=False) for n in book.sheet_names}


class SheetTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        store.DATA_DIR = Path(self.dir.name) / "data"
        store.worked.clear()
        self.http = TestClient(api.app, base_url="http://localhost")
        no_login(self)
        self.n = 0

    def do(self, *muts):
        out = []
        for m in muts:
            self.n += 1
            out.append({"at": "2020-01-01T00:00:00Z", **m, "mid": f"m{self.n}"})
        r = self.http.post("/api/mutations", json=out)
        self.assertEqual(r.status_code, 200, r.text)

    def fill(self):
        self.do({"type": "calendar.add", "calendar": CAL}, *({"type": "assignment.add", "assignment": hw(n, course="Physics", dueAt=f"{YEAR}-03-0{n}T23:59:00-05:00")} for n in (1, 2, 3)),
                {"type": "exam.add", "exam": ex(1, course="Physics")}, {"type": "event.add", "event": ev(1, calendarId="c-own", notes="Bring\nthe book")}, {"type": "todo.add", "todo": todo(1)["todo"]})

    def snap(self):
        return self.http.get("/api/snapshot").json()

    def item(self, kind, tid):
        return next((x for x in self.snap()[kind] if x["id"] == tid), None)

    def test_an_empty_file_has_the_headings_and_nothing_of_yours(self):
        self.fill()
        tabs = open_(self.http.get("/api/sheet", params={"zone": NY, "empty": 1}).content)
        self.assertEqual({k: len(v) for k, v in tabs.items() if k != sheet.BASE}, {"Assignments": 1, "Exams": 1, "Events": 1, "To-dos": 1})
        self.assertEqual(tabs["Assignments"][0][:3], ["Name", "Class", "Due date"])

    def export(self, zone=NY):
        r = self.http.get("/api/sheet", params={"zone": zone})
        self.assertEqual(r.status_code, 200, r.text)
        return r.content

    def edit(self, change, data=None):
        tabs = open_(data or self.export())
        change(tabs)
        return write(tabs, hidden=[sheet.BASE])

    def ask(self, data, status=200, chosen=None, zone=NY, **more):
        r = self.http.post("/api/sheet/preview", params={"zone": zone, "chosen": json.dumps(chosen or {}), **more}, content=data.encode() if isinstance(data, str) else data)
        self.assertEqual(r.status_code, status, r.text)
        return r.json()

    def apply(self, got, pick=lambda row: 0 if row["state"] in ("add", "change") else None):
        changes = [{k: row["options"][n][k] for k in ("mutations", "was")} for row in got["rows"] if (n := pick(row)) is not None]
        r = self.http.post("/api/sheet/apply", json={"changes": changes})
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def states(self, got):
        return [(r["state"], r["title"]) for r in got["rows"]]

    # --- There and back ---

    def test_exported_and_imported_unchanged_does_nothing(self):
        self.fill()
        nasty = ["=1+1", "@x", "  spaces  ", "😀 emoji", "tab\there", "a\r\nb", "ctrl\x01\x1f", "_x0041_", "x" * 40_000, "'quoted", "https://example.com", "00123", "TRUE", "3/4", "‮right to left"]
        self.do(*({"type": "todo.add", "todo": {**todo(n)["todo"], "id": f"n{n}", "text": t}} for n, t in enumerate(nasty)),
                *({"type": "assignment.add", "assignment": hw(20 + n, title=t, course=t, url=t)} for n, t in enumerate(nasty)),
                {"type": "event.add", "event": ev(5, startsAt=f"{YEAR}-06-01T00:00:00-04:00", endsAt=f"{YEAR}-06-03T00:00:00-04:00", allDay=True)},
                {"type": "event.add", "event": ev(6, startsAt=f"{YEAR}-06-01T22:00:00-04:00", endsAt=f"{YEAR}-06-02T01:30:00-04:00")},
                {"type": "event.add", "event": ev(7, startsAt="2026-11-01T01:30:00-05:00", endsAt="2026-11-01T01:45:30-05:00")},  # the second 1:30 of that night
                {"type": "event.add", "event": ev(8, startsAt="1850-06-01T10:00:00Z", endsAt="1850-06-01T11:00:00Z")})
        for zone in (NY, "Asia/Kolkata", "UTC"):
            got = self.ask(self.export(zone), zone=zone)
            self.assertEqual((self.states(got), [r["why"] for r in got["rows"]], got["exported"]), ([], [], True))
            self.assertEqual(got["same"], sum(len(self.snap()[k]) for k in sheet.KINDS))

    def test_a_name_never_becomes_a_formula(self):
        self.do({"type": "todo.add", "todo": {**todo(1)["todo"], "text": '=HYPERLINK("http://example.com")'}})
        with zipfile.ZipFile(io.BytesIO(self.export())) as z:
            self.assertFalse(any(b"<f>" in z.read(n) or b"<hyperlink" in z.read(n) for n in z.namelist() if "worksheets/" in n))

    def test_random_edits_do_what_they_say(self):
        """Edits in a file, applied, give the items those cells describe; undone, everything is as before."""
        for seed in range(int(os.environ.get("SHEETS", 6))):
            r = random.Random(seed)
            store.DATA_DIR = Path(tempfile.mkdtemp(dir=self.dir.name))
            self.fill()
            start = bare(self.snap())
            want = {}

            def change(tabs):
                for n in range(1, 4):
                    row = tabs["Assignments"][n]
                    for col, new in ((0, f"T{r.random()}"), (1, r.choice(["Physics", "Art"])), (2, date(YEAR, r.randrange(1, 13), r.randrange(1, 28))), (3, time(r.randrange(4, 24), r.randrange(60))), (4, r.choice(["yes", ""]))):
                        if r.random() < 0.5:
                            row[col] = new
                    want[row[-1]] = [sheet.as_text(v) for v in row[:5]]
                tabs["Assignments"] += [[f"New {n}", "Art", date(YEAR, 5, n + 1), "", "", "", ""] for n in range(r.randrange(4))]

            got = self.ask(self.edit(change))
            self.assertTrue({row["state"] for row in got["rows"]} <= {"add", "change"}, got["rows"])
            did = self.apply(got)
            self.assertEqual(did["left"], [])
            zone = sheet.ZoneInfo(NY)
            for tid, cells in want.items():
                c = sheet.cells("assignments", self.item("assignments", tid), zone, {})
                self.assertEqual([c[f] for f in ("title", "course", "date", "start", "done")], cells)
            if did["run"]:
                self.assertEqual(self.http.post("/api/history/undo", json={"run": did["run"]}).json()["left"], [])
            self.assertEqual(bare(self.snap()), start)

    # --- An edited export ---

    def test_only_what_you_changed_in_the_file_counts(self):
        self.fill()
        old = self.export()
        self.do({"type": "assignment.setStatus", "targetId": "a1", "status": "completed"}, {"type": "assignment.update", "targetId": "a1", "patch": {"title": "Renamed here"}})

        def change(tabs):
            tabs["Assignments"][1][2] = date(YEAR, 4, 1)

        got = self.ask(self.edit(change, old))
        self.assertEqual(self.states(got), [("change", "Renamed here")])
        self.apply(got)
        a = self.item("assignments", "a1")
        self.assertEqual((a["title"], a["status"], a["dueAt"]), ("Renamed here", "completed", f"{YEAR}-04-01T23:59:00-04:00"))

    def test_changed_on_both_sides_asks(self):
        self.fill()
        old = self.export()
        self.do({"type": "assignment.update", "targetId": "a1", "patch": {"title": "Mine"}})
        got = self.ask(self.edit(lambda t: t["Assignments"][1].__setitem__(0, "File"), old))
        self.assertEqual(self.states(got), [("unclear", "Mine")])
        self.assertIn("name", got["rows"][0]["why"])
        self.apply(got, lambda row: 0)
        self.assertEqual(self.item("assignments", "a1")["title"], "File")

    def test_deleted_since_asks_and_a_missing_row_does_nothing(self):
        self.fill()
        old = self.export()
        self.do({"type": "assignment.delete", "targetId": "a1"})
        got = self.ask(self.edit(lambda t: t["Assignments"].pop(2), old))
        self.assertEqual([r["state"] for r in got["rows"]], ["unclear"])
        self.apply(got, lambda row: 0)
        self.assertEqual(len(self.snap()["assignments"]), 3)

    def test_an_emptied_row_is_a_missing_row(self):
        self.fill()
        got = self.ask(self.edit(lambda t: t["Assignments"].__setitem__(1, [""] * 6 + [t["Assignments"][1][6]])))
        self.assertEqual(got["rows"], [])

    def test_a_copied_row_is_a_new_one(self):
        self.fill()

        def change(tabs):
            tabs["Assignments"].append(["Something else entirely", *tabs["Assignments"][1][1:]])

        got = self.ask(self.edit(change))
        self.assertEqual(self.states(got), [("add", "Something else entirely")])

    def test_sorted_rows_keep_their_items(self):
        self.fill()
        got = self.ask(self.edit(lambda t: t["Assignments"].__setitem__(slice(1, None), t["Assignments"][:0:-1])))
        self.assertEqual(got["rows"], [])

    def test_without_the_hidden_tab_it_is_compared_with_now(self):
        self.fill()

        def change(tabs):
            del tabs[sheet.BASE]
            tabs["Exams"][1][5] = "Room 9"

        got = self.ask(self.edit(change))
        self.assertEqual((got["exported"], [r["state"] for r in got["rows"]]), (False, ["change"]))
        self.apply(got)
        self.assertEqual(self.item("exams", "e1")["location"], "Room 9")

    def test_events_moved_in_the_file(self):
        self.fill()
        self.do({"type": "event.add", "event": ev(5, startsAt=f"{YEAR}-06-01T00:00:00-04:00", endsAt=f"{YEAR}-06-03T00:00:00-04:00", allDay=True)})

        def change(tabs):
            for row in tabs["Events"][1:]:
                row[2] = date(YEAR, 7, 1)

        self.apply(self.ask(self.edit(change)))
        a, b = self.item("events", "e1"), self.item("events", "e5")
        self.assertEqual((a["startsAt"], a["endsAt"], a["notes"]), (f"{YEAR}-07-01T10:00:00-04:00", f"{YEAR}-07-01T11:00:00-04:00", "Bring\nthe book"))
        self.assertEqual((b["startsAt"], b["endsAt"], b["allDay"]), (f"{YEAR}-07-01T00:00:00-04:00", f"{YEAR}-07-03T00:00:00-04:00", True))

    # --- New rows ---

    def test_what_a_new_row_is_taken_for(self):
        self.do({"type": "assignment.add", "assignment": hw(1, title="Essay 2", course="Physics", dueAt=f"{YEAR}-03-01T23:59:00-05:00")})
        for row, want in [(f"Essay 2,Physics,{YEAR}-03-01", None), (f"essay  2.,PHYSICS,{YEAR}-03-01", "unclear"), (f"Essay 2,Physics,{YEAR}-03-08", "unclear"), (f"Essay 3,Physics,{YEAR}-03-01", "add"),
                          (f"Essay 2,Art,{YEAR}-03-01", "add"), (f"Reading,Physics,{YEAR}-03-01", "add"), (f"Essay 2,Physics,", "problem"), (f",Physics,{YEAR}-03-01", "problem"), (f"Essay 9,,{YEAR}-03-01", "problem"), ("Essay 9,Physics,2/30", "problem")]:
            got = self.ask(f"Name,Class,Due date\n{row}")
            self.assertEqual([r["state"] for r in got["rows"]], [want] if want else [], row)
            self.assertEqual(got["same"], 0 if want else 1, row)
        got = self.ask(f"Name,Class,Due date\nEssay 2,Physics,{YEAR}-03-08")
        self.assertEqual([o["do"] for o in got["rows"][0]["options"]], ["update", "add"])
        self.apply(got, lambda row: 0)
        self.assertEqual([a["dueAt"] for a in self.snap()["assignments"]], [f"{YEAR}-03-08T23:59:00-05:00"])

    def test_twice_in_one_table_asks(self):
        got = self.ask("Name,Class,Due\nLab,Art,2030-01-02\nLab,Art,2030-01-02")
        self.assertEqual([r["state"] for r in got["rows"]], ["add", "unclear"])

    def test_the_class_you_have_and_one_for_all_rows(self):
        self.do({"type": "class.add", "name": "Physics 101"})
        got = self.ask("Name,Class,Due\nLab,physics-101,2030-01-02\nQuiz,,2030-01-02", course="Art")
        self.assertEqual([r["options"][0]["after"]["course"] for r in got["rows"]], ["Physics 101", "Art"])

    def test_dates_and_times_as_people_write_them(self):
        y = YEAR
        for text, want in [(f"Dec 28 {y} at 5pm", "17:00"), (f"12/28/{y} 11:30 PM", "23:30"), (f"{y}-12-28T08:15:00", "08:15"), (f"Dec 28, {y}", "23:59"), (f"12/28/{y}, noon", "12:00"), (f"28 December {y}", "23:59")]:
            got = self.ask(f'Name\tClass\tDue\nLab\tArt\t{text}')
            self.assertEqual(got["rows"][0]["options"][0]["after"]["dueAt"], f"{y}-12-28T{want}:00-05:00", text)
        for text, want in [("10-11:30 AM", ("10:00", "11:30")), ("1-2:15 PM", ("13:00", "14:15")), ("11-1 PM", ("11:00", "13:00")), ("10:00 to 12:00", ("10:00", "12:00")), ("7 pm - 9 pm", ("19:00", "21:00")), ("10 PM - 1 AM", ("22:00", "01:00"))]:
            got = self.ask(f"Name\tClass\tDate\tTime\nFinal\tArt\t{y}-01-04\t{text}", chosen={"0": {"kind": "exams"}})
            x = got["rows"][0]["options"][0]["after"]
            self.assertEqual((x["startsAt"][11:16], x["endsAt"][11:16]), want, text)

    def test_excel_cells_of_every_sort(self):
        data = write({"Assignments": [["My semester"], [], ["Assignment", "Course", "Due", "Done"], ["A", "Art", datetime(YEAR, 1, 4, 17, 0), True], ["B", "Art", date(YEAR, 1, 4), False], [101, "Art", (date(YEAR, 1, 4) - date(1899, 12, 30)).days, "x"]], "Empty": []})
        got = self.ask(data)
        self.assertEqual([(r["title"], r["line"], r["options"][0]["after"]["dueAt"][11:16], r["options"][0]["after"]["status"]) for r in got["rows"]], [("A", 4, "17:00", "completed"), ("B", 5, "23:59", "todo"), ("101", 6, "23:59", "completed")])

    def test_without_headings_the_cells_say_what_they_are(self):
        self.do({"type": "class.add", "name": "Physics"})
        got = self.ask(f"{YEAR}-01-04\tPhysics\tLab report on waves\n{YEAR}-01-11\tPhysics\tReading, chapters 1 and 2")
        self.assertEqual(got["tables"][0]["columns"], ["date", "course", "title"])
        self.assertEqual([r["state"] for r in got["rows"]], ["add", "add"])
        got = self.ask("Buy a calculator\nEmail Sam", chosen={"0": {"kind": "todos"}})
        self.assertEqual(self.states(got), [("add", "Buy a calculator"), ("add", "Email Sam")])
        self.assertEqual(self.ask(f"Dec 4, {YEAR}, Essay 1, Physics")["tables"][0]["columns"], ["date", "title", "course"])

    def test_columns_can_be_corrected(self):
        rows = f"A\tB\tC\nLab\tArt\t{YEAR}-01-04"
        got = self.ask(rows, chosen={"0": {"kind": "exams", "columns": ["course", "title", "date"]}})
        self.assertEqual((got["tables"][0]["kind"], got["tables"][0]["columns"]), ("exams", ["course", "title", "date"]))
        for bad in ({"0": {"kind": "x"}}, {"0": 3}, []):
            self.ask(rows, 422, bad or [1])
        self.ask(rows, chosen={"0": {"columns": ["title", "title", {"a": 1}, None, "nonsense"] * 40}})

    def test_repeating(self):
        got = self.ask("Event,Calendar,Date,Starts,Ends,Repeats on,Every,Until\nLecture,Spring,2027-03-08,10 AM,10:50 AM,MWF,,2027-03-19\nLab,Spring,2027-03-09,1-3 PM,,Tue,2,2027-04-06")
        self.assertEqual([(r["kind"], r["options"][0].get("events")) for r in got["rows"]], [("calendars", None), ("events", 6), ("events", 3)])
        self.apply(got)
        lectures = [e for e in self.snap()["events"] if e["title"] == "Lecture"]
        self.assertEqual([e["startsAt"] for e in lectures], ["2027-03-08T10:00:00-05:00", "2027-03-10T10:00:00-05:00", "2027-03-12T10:00:00-05:00", "2027-03-15T10:00:00-04:00", "2027-03-17T10:00:00-04:00", "2027-03-19T10:00:00-04:00"])
        self.assertEqual(len({e["series"] for e in lectures}), 1)
        self.assertEqual([e["startsAt"][:10] for e in self.snap()["events"] if e["title"] == "Lab"], ["2027-03-09", "2027-03-23", "2027-04-06"])
        self.assertEqual([c["name"] for c in self.snap()["calendars"]], ["Personal", "Spring"])
        again = self.ask("Event,Calendar,Date,Starts,Ends,Repeats on,Every,Until\nLecture,Spring,2027-03-08,10 AM,10:50 AM,MWF,,2027-03-19")
        self.assertEqual((again["rows"], again["same"]), ([], 1))
        for days, every, until in (("often", "", "2027-05-01"), ("MWF", "3", "2027-05-01"), ("MWF", "", ""), ("MWF", "", "2027-01-01"), ("daily", "", "2029-05-01")):
            got = self.ask(f"Event,Date,Starts,Ends,Repeats on,Every,Until\nX,2027-03-08,10 AM,11 AM,{days},{every},{until}")
            self.assertEqual([r["state"] for r in got["rows"]], ["problem"], (days, every, until))

    def test_a_time_the_clocks_skip(self):
        got = self.ask("Event,Date,Starts,Ends\nX,2027-03-14,2:30 AM,4 AM")
        self.assertIn("clocks skip", got["rows"][0]["why"])

    def test_calendars_by_the_name_you_see(self):
        self.do({"type": "calendar.add", "calendar": CAL})
        self.http.patch("/api/prefs", json={"calendarLooks": {"c-own": {"name": "Uni"}, "x": 3}})
        got = self.ask("Event,Calendar,Date\nA,uni,2030-01-02\nB,Spring,2030-01-02\nC,,2030-01-02")
        self.assertEqual([r["options"][0]["after"]["calendarId"] for r in got["rows"]], ["c-own", "c-own", "cal-personal"])
        self.assertTrue(got["rows"][0]["options"][0]["after"]["allDay"])

    def test_links(self):
        for link, want in [("https://example.com/a", "https://example.com/a"), ("example.com/a", "https://example.com/a"), ("javascript:alert(1)", None), ("data:text/html,x", None), ("ftp://example.com", None)]:
            got = self.ask(f"Name\tClass\tDue\tLink\nLab\tArt\t2030-01-02\t{link}")["rows"][0]
            self.assertEqual(got["options"][0]["after"]["url"] if got["options"] else None, want, link)

    # --- Found by a review ---

    def test_a_copy_above_its_original_or_below_is_a_new_one(self):
        self.fill()

        def copy(at):
            def change(tabs):
                row = list(tabs["Assignments"][1])
                row[2] = date(YEAR, 3, 12)
                tabs["Assignments"].insert(at, row)
            return change

        for at in (1, 4):
            got = self.ask(self.edit(copy(at)))
            self.assertEqual([r["state"] for r in got["rows"]], ["add"], at)
        got = self.ask(self.edit(lambda t: t["Assignments"].insert(1, list(t["Assignments"][1]))))
        self.assertEqual(got["rows"], [])  # copied and not changed: nothing to add

    def test_classes_that_differ_only_in_signs(self):
        for n, name in enumerate(("C", "C++", "C#", "CS 101", "CS101"), 1):
            self.do({"type": "assignment.add", "assignment": hw(n, course=name)})
        self.assertEqual(self.ask(self.export())["rows"], [])
        got = self.ask("Name,Class,Due\nX,c++,2030-01-01\nY,C,2030-01-01\nZ,CS101,2030-01-01\nW,cs-101,2030-01-01")
        self.assertEqual([r["options"][0]["after"]["course"] for r in got["rows"]], ["C++", "C", "CS101", "CS 101"])

    def times_after(self, event, **cells):
        """What an event becomes when these cells of its row change."""
        store.DATA_DIR = Path(tempfile.mkdtemp(dir=self.dir.name))
        kind = "Events" if "calendarId" in event else "Exams"
        self.do({"type": "event.add", "event": event} if kind == "Events" else {"type": "exam.add", "exam": event})
        columns = [name for name, _ in sheet.FIELDS[kind.lower()].values()]
        got = self.ask(self.edit(lambda t: [t[kind][1].__setitem__(columns.index(c.replace("_", " ")), v) for c, v in cells.items()]))
        self.assertEqual([r["state"] for r in got["rows"]], ["change"], got["rows"])
        x = got["rows"][0]["options"][0]["after"]
        return x["startsAt"][5:16], x["endsAt"][5:16]

    def test_the_end_day_follows_the_times(self):
        e = lambda a, b, **more: ev(1, startsAt=f"2027-{a}:00-05:00", endsAt=f"2027-{b}:00-05:00", calendarId="cal-personal", **more)
        night, late, camp = e("03-05T23:00", "03-06T01:00"), e("03-05T21:00", "03-06T00:00"), e("03-05T09:00", "03-06T17:00")
        for event, cells, want in [(night, {"Ends": time(23, 45)}, ("03-05T23:00", "03-05T23:45")), (night, {"Starts": time(14), "Ends": time(15)}, ("03-05T14:00", "03-05T15:00")), (night, {"Ends": time(2)}, ("03-05T23:00", "03-06T02:00")),
                                   (night, {"Date": date(2027, 3, 8)}, ("03-08T23:00", "03-09T01:00")), (late, {"All_day": "yes"}, ("03-05T00:00", "03-06T00:00")), (late, {"Starts": time(22)}, ("03-05T22:00", "03-06T00:00")),
                                   (camp, {"Starts": time(10)}, ("03-05T10:00", "03-06T17:00")), (camp, {"Date": date(2027, 3, 8)}, ("03-08T09:00", "03-09T17:00")), (e("03-05T09:00", "03-07T00:00"), {"All_day": "yes"}, ("03-05T00:00", "03-07T00:00"))]:
            self.assertEqual(self.times_after(event, **cells), want, cells)
        x = ex(1, startsAt="2027-03-05T09:00:00-05:00", endsAt="2027-03-07T17:00:00-05:00")
        self.assertEqual(self.times_after(x, Starts=time(10)), ("03-05T10:00", "03-07T17:00"))

    def test_a_time_typed_into_another_cell_counts(self):
        self.do({"type": "assignment.add", "assignment": hw(1, dueAt="2027-03-05T23:59:00-05:00")}, {"type": "event.add", "event": ev(1, startsAt="2027-03-05T10:00:00-05:00", endsAt="2027-03-05T15:00:00-05:00", calendarId="cal-personal")})

        def change(tabs):
            tabs["Assignments"][1][2] = "3/5/2027 5pm"
            tabs["Events"][1][3] = "1-2pm"

        got = self.ask(self.edit(change))
        x, y = (r["options"][0]["after"] for r in got["rows"])
        self.assertEqual((x["dueAt"][11:16], y["startsAt"][11:16], y["endsAt"][11:16]), ("17:00", "13:00", "14:00"))
        got = self.ask("Name\tClass\tDue\tDue time\nA\tArt\t3/5/2027 5pm\t6pm\nB\tArt\t3/5/2027 5pm\t5 PM")
        self.assertEqual([r["state"] for r in got["rows"]], ["problem", "add"])

    def test_plain_lines_are_all_there(self):
        for text, want in [("Laundry\nCall mom\nWork\nBuy milk", ["Laundry", "Call mom", "Work", "Buy milk"]), ("Buy milk, eggs and bread\nCall mom\nLaundry", ["Buy milk, eggs and bread", "Call mom", "Laundry"]), ("Buy milk, eggs and bread", ["Buy milk, eggs and bread"]),
                           ("Task\nCall mom", ["Call mom"])]:
            got = self.ask(text)
            self.assertEqual((got["tables"][0]["kind"], [r["title"] for r in got["rows"]]), ("todos", want), text)

    def test_a_tick_on_something_you_have(self):
        self.do({"type": "assignment.add", "assignment": hw(1, title="Lab", course="Art", dueAt="2027-03-05T23:59:00-05:00")})
        got = self.ask("Name,Class,Due date,Done\nLab,Art,3/5/2027,yes")
        self.assertEqual([r["state"] for r in got["rows"]], ["unclear"])
        self.apply(got, lambda row: 0)
        self.assertEqual([a["status"] for a in self.snap()["assignments"]], ["completed"])

    def test_numbers_that_are_no_years(self):
        got = self.ask("Name,Class,Due date\nProblem set 1,3110,3/5\nFinal for May 12,1920,3/9")
        self.assertEqual([(r["state"], r["options"][0]["after"]["course"]) for r in got["rows"]], [("add", "3110"), ("add", "1920")])

    def test_which_kind_a_table_is(self):
        for heads, row, want in [("Title,Date,Starts,Ends", "Physics lecture,3/5/2027,10:00,11:00", "events"), ("Title,Date,Time,Location", "Talk,3/5/2027,10:00-11:00,Hall", "events"), ("Name,Done,Dashboard id", "Milk,,t1", "todos"), ("Name,Class,Date", "A,Art,3/5/2027", "assignments"),
                                 ("Class,Exam,Date,Start,End,Room", "Art,Final,3/5/2027,9 AM,11 AM,B2", "exams"), ("Subject,Start Date,Start Time,End Date,End Time,All Day Event,Description,Location", "Talk,03/05/2027,10:00 AM,03/05/2027,11:00 AM,False,,Hall", "events")]:
            got = self.ask(f"{heads}\n{row}")
            self.assertEqual((got["tables"][0]["kind"], [r["state"] for r in got["rows"]]), (want, ["add"]), heads)

    def test_a_syllabus_table(self):
        got = self.ask("Week,Topic,Points,Due\n1,Intro,0,3/5/2027\n2,Limits,1,3/12/2027", course="Calculus")
        self.assertEqual(got["tables"][0]["columns"], [None, "title", None, "date"])
        self.assertEqual([(r["title"], r["options"][0]["after"]["course"], r["options"][0]["after"]["status"]) for r in got["rows"]], [("Intro", "Calculus", "todo"), ("Limits", "Calculus", "todo")])
        got = self.ask("1\tIntro\t0\t3/5/2027\n2\tLimits\t1\t3/12/2027")
        self.assertEqual(got["tables"][0]["columns"], [None, "title", None, "date"])

    def test_a_due_date_never_goes_unsaid(self):
        for heads in ("Name,Due", "Item,Due Date", "Task,Deadline"):
            got = self.ask(f"{heads}\nLab 1,3/5/2027", course="Art")
            self.assertEqual((got["tables"][0]["kind"], got["rows"][0]["options"][0]["after"]["dueAt"][:10]), ("assignments", "2027-03-05"), heads)
        self.assertEqual(self.ask("Name,Due\nMilk,3/5/2027", chosen={"0": {"kind": "todos"}})["tables"][0]["kind"], "todos")  # unless you say so
        got = self.ask("Week,Dates,Topic,Assignment Due\n1,Mar 1-5,Vectors,HW 1", course="Art")  # a week is no due date: it says so
        self.assertEqual([(r["title"], r["state"]) for r in got["rows"]], [("HW 1", "problem")])

    def test_due_at_midnight_is_the_end_of_that_day(self):
        for row in ("3/5/2027,midnight", "3/5/2027 at midnight,"):
            got = self.ask(f"Name,Due date,Due time\nLab,{row}", course="Art")
            self.assertEqual(got["rows"][0]["options"][0]["after"]["dueAt"][:16], "2027-03-05T23:59", row)
        self.assertEqual(self.ask("Name,Date,Starts,Ends\nParty,3/5/2027,midnight,2 AM")["rows"][0]["options"][0]["after"]["startsAt"][11:16], "00:00")

    def test_the_surest_heading_wins(self):
        got = self.ask("Week\tDate\tAssignment\tDue\n1\tJan 18, 2027\tProblem set 1\tJan 22, 2027", course="Art")
        self.assertEqual(got["tables"][0]["columns"], [None, None, "title", "date"])
        self.assertEqual(got["rows"][0]["options"][0]["after"]["dueAt"][:10], "2027-01-22")

    def test_a_class_schedule(self):
        rows = "Class\tDays\tTime\tRoom\nPhysics\tMWF\t9:00-9:50 AM\tB2\nArt\tTTh\t1-2:15 PM\tHall 1"
        got = self.ask(rows)
        self.assertEqual((got["tables"][0]["kind"], got["tables"][0]["columns"]), ("events", ["title", "days", "start", "notes"]))
        self.assertTrue(all("first or the last day" in r["why"] for r in got["rows"]))
        got = self.ask(rows, first="1/11/2027", until="May 7, 2027")
        self.assertEqual([(r["title"], r["options"][0]["events"], r["options"][0]["after"]["startsAt"][:16], r["options"][0]["after"]["notes"]) for r in got["rows"]],
                         [("Physics", 51, "2027-01-11T09:00", "B2"), ("Art", 34, "2027-01-12T13:00", "Hall 1")])
        self.ask(rows, 422, first="soon")
        # as a registrar writes it: from the first to the last day of classes, whatever weekday that is
        got = self.ask("Class\tDays\tStart Date\tEnd Date\tStart Time\tEnd Time\nPhysics\tMWF\t1/11/2027\t4/30/2027\t10:10 AM\t11:00 AM\nArt\tTTh\t1/11/2027\t4/30/2027\t2:00 PM\t3:15 PM")
        meetings = [r["options"][0]["mutations"][0]["events"] for r in got["rows"]]
        self.assertEqual([(len(m), m[0]["startsAt"][:16], m[0]["endsAt"][:16], m[-1]["startsAt"][:10]) for m in meetings],
                         [(48, "2027-01-11T10:10", "2027-01-11T11:00", "2027-04-30"), (32, "2027-01-12T14:00", "2027-01-12T15:15", "2027-04-29")])

    def test_a_status_column(self):
        got = self.ask("Name,Class,Due,Status\nA,Art,2030-01-02,Not started\nB,Art,2030-01-02,In progress\nC,Art,2030-01-02,Done\nD,Art,2030-01-02,Submitted")
        self.assertEqual([r["options"][0]["after"]["status"] for r in got["rows"]], ["todo", "todo", "completed", "completed"])

    def test_tables_and_lists_as_text(self):
        for text in ("| Name | Class | Due |\n|---|:---:|--:|\n| Lab | Art | 2030-01-02 |\n| Quiz 1 | Art | 2030-01-03 |", "Name      Class   Due\nLab       Art     2030-01-02\nQuiz 1    Art     2030-01-03"):
            got = self.ask(text)
            self.assertEqual([(r["state"], r["title"], r["options"][0]["after"]["course"]) for r in got["rows"]], [("add", "Lab", "Art"), ("add", "Quiz 1", "Art")], text)
        for text in ("- [ ] Buy milk\n- [x] Call mom", "1. Buy milk\n2) Call mom", "• Buy milk\n• Call mom", "[ ] Buy milk\n[X] Call mom"):
            got = self.ask(text)
            self.assertEqual(self.states(got), [("add", "Buy milk"), ("add", "Call mom")], text)
            self.assertEqual(got["rows"][1]["options"][0]["after"]["status"], "completed" if "x]" in text.lower() else "todo", text)
        self.ask("%PDF-1.4\nsome text\nmore", 422)

    def test_an_event_without_a_calendar_column_is_compared_with_all(self):
        self.do({"type": "calendar.add", "calendar": CAL}, {"type": "event.add", "event": ev(1, title="Lecture", startsAt="2027-03-05T10:00:00-05:00", endsAt="2027-03-05T11:00:00-05:00", calendarId="c-own")})
        self.assertEqual(self.ask("Event,Date,Starts,Ends\nLecture,3/5/2027,10:00,11:00")["same"], 1)

    def test_added_back_once_is_enough(self):
        self.fill()
        old = self.export()
        self.do({"type": "assignment.delete", "targetId": "a1"})
        self.apply(self.ask(old), lambda row: 0)
        self.assertEqual(self.ask(old)["rows"], [])

    # --- Applying ---

    def test_looking_saves_nothing(self):
        self.fill()
        before = store.path().read_bytes()
        self.ask(self.edit(lambda t: t["Assignments"][1].__setitem__(0, "New")))
        self.export()
        self.assertEqual(store.path().read_bytes(), before)

    def test_a_hundred_rows_are_one_run_and_one_undo(self):
        self.fill()
        start = bare(self.snap())
        got = self.ask("Name,Class,Due\n" + "\n".join(f"Task no {n},Art,2030-01-{n % 28 + 1:02}" for n in range(100)))
        did = self.apply(got)
        self.assertEqual((did["done"], len(self.snap()["assignments"])), (100, 103))
        run = self.http.get("/api/history").json()["runs"][0]
        self.assertEqual((run["run"], run["via"], run["name"], run["added"]), (did["run"], "import", "Edge on Windows, spreadsheet", 100))
        self.http.post("/api/history/undo", json={"run": did["run"]})
        self.assertEqual(bare(self.snap()), start)

    def test_a_new_calendar_and_its_events_undone_together(self):
        self.fill()
        start = bare(self.snap())
        did = self.apply(self.ask("Event,Calendar,Date\nA,New one,2030-01-02\nB,New one,2030-01-03"))
        self.assertEqual(self.http.post("/api/history/undo", json={"run": did["run"]}).json()["left"], [])
        self.assertEqual(bare(self.snap()), start)

    def test_sent_twice_counts_once(self):
        self.fill()
        got = self.ask(self.edit(lambda t: (t["Assignments"][1].__setitem__(0, "New"), t["Assignments"].append(["Another", "Art", date(YEAR, 5, 5)]))))
        self.apply(got)
        after = self.snap()
        again = self.apply(got)
        self.assertEqual((again["done"], again["left"], again["run"]), (2, [], None))
        self.assertEqual(self.snap(), after)

    def test_changed_after_looking_is_left_alone(self):
        self.fill()
        got = self.ask(self.edit(lambda t: [t["Assignments"][n].__setitem__(0, f"File {n}") for n in (1, 2, 3)]))
        self.do({"type": "assignment.update", "targetId": "a1", "patch": {"title": "Mine"}}, {"type": "assignment.delete", "targetId": "a2"}, {"type": "assignment.setStatus", "targetId": "a3", "status": "completed"})
        did = self.apply(got)
        self.assertEqual([x["why"] for x in did["left"]], ["it was changed in the meantime", "it was deleted in the meantime"])
        self.assertEqual([(a["title"], a["status"]) for a in self.snap()["assignments"]], [("Mine", "todo"), ("File 3", "completed")])

    def test_a_calendar_nothing_uses_is_not_added(self):
        got = self.ask("Event,Calendar,Date\nA,Work,2030-01-02")
        self.apply(got, lambda row: 0 if row["kind"] == "calendars" else None)
        self.assertEqual(len(self.snap()["calendars"]), 1)

    def test_events_whose_calendar_was_left_out_go_to_personal(self):
        got = self.ask("Event,Calendar,Date\nA,Work,2030-01-02")
        self.apply(got, lambda row: 0 if row["kind"] == "events" else None)
        self.assertEqual(self.snap()["events"][0]["calendarId"], "cal-personal")

    def test_it_can_only_add_and_change(self):
        self.fill()
        for m in ({"type": "assignment.delete", "targetId": "a1"}, {"type": "calendar.delete", "targetId": "c-own", "events": "delete"}, {"type": "class.remove", "name": "Art"}):
            r = self.http.post("/api/sheet/apply", json={"changes": [{"mutations": [{**m, "mid": "z", "at": "2026-01-01T00:00:00Z"}], "was": None}]})
            self.assertEqual(r.status_code, 422)
        self.assertTrue(self.item("assignments", "a1"))

    def test_your_own_order_and_the_lists_end(self):
        self.fill()
        self.do({"type": "assignment.reorder", "ids": ["a3", "a1", "a2"]})
        self.apply(self.ask("Name,Class,Due\nX,Art,2030-01-01\nY,Art,2030-01-01"))
        self.assertEqual([a["title"] for a in sorted(self.snap()["assignments"], key=lambda a: a["sortOrder"])][-2:], ["X", "Y"])

    # --- Two people ---

    def test_nobody_sees_or_touches_another_ones(self):
        self.fill()
        alex, mine = store.first_user(), self.export()
        sam = store.add_user()
        api.app.dependency_overrides[api.current_user] = lambda: sam
        self.assertNotIn("Physics", json.dumps(open_(self.export()), default=str))
        got = self.ask(mine)
        self.assertNotIn("change", {r["state"] for r in got["rows"]})
        for row in got["rows"]:
            self.assertTrue(all(m["type"].endswith((".add", ".addMany")) for o in row["options"] for m in o["mutations"]))
        before = store.load(alex)["snapshot"]
        r = self.http.post("/api/sheet/apply", json={"changes": [{"mutations": [{"type": "assignment.update", "targetId": "a1", "patch": {"title": "Sam was here"}, "mid": "s1", "at": "2026-01-01T00:00:00Z"}], "was": {}}]})
        self.assertEqual(len(r.json()["left"]), 1)
        self.assertEqual(store.load(alex)["snapshot"], before)

    # --- Files that are no good ---

    def zip(self, **parts):
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
            for name, text in parts.items():
                z.writestr(name.replace("__", "/") + ".xml", text)
        return out.getvalue()

    def swapped(self, part, text):
        """A sound workbook with one part replaced."""
        out = io.BytesIO()
        with zipfile.ZipFile(io.BytesIO(write({"Assignments": [["Name", "Class", "Due"], ["A", "B", "2030-01-01"]]}))) as a, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
            for n in a.namelist():
                z.writestr(n, text if n == part else a.read(n))
        return out.getvalue()

    def test_bad_files_are_refused_in_plain_words(self):
        sound = write({"Assignments": [["Name"]]})
        cell = '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><v>1</v></c></row><row r="{0}"><c r="ZZ{0}"><v>1</v></c></row></sheetData></worksheet>'
        bomb = '<!DOCTYPE x [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;">]><worksheet>&b;</worksheet>'
        for name, data in {"empty": b"", "blank": b" \n ", "picture": b"\x89PNG\r\n\x1a\n\0\0\0", "cut off": sound[:len(sound) // 2], "only its start": b"PK\x03\x04junk", "a zip": self.zip(a="x"), "locked or old": b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\0" * 600,
                           "unpacks to a lot": self.zip(xl__workbook="<x/>", big=b" " * (sheet.MAX_UNPACKED + 1)), "too many rows": "Name\n" + "x\n" * (sheet.MAX_ROWS + 1)}.items():
            with self.subTest(name):
                why = self.ask(data, 422)["detail"][0]
                self.assertRegex(why, r"^[A-Z].*\.$")
                self.assertNotIn("Traceback", why)
        # These the reader itself would take, or answer too late, so the reason counts.
        renamed = io.BytesIO()
        with zipfile.ZipFile(io.BytesIO(self.swapped("", ""))) as a, zipfile.ZipFile(renamed, "w") as z:
            for n in a.namelist():
                z.writestr(n.replace("sheet1.xml", "sheet1.dat"), a.read(n).replace(b"sheet1.xml", b"sheet1.dat"))
        for data, why in ((self.swapped("xl/worksheets/sheet1.xml", cell.format(60_000)), "very far"), (self.swapped("xl/worksheets/sheet1.xml", bomb), "no spreadsheet needs"), (renamed.getvalue(), "no spreadsheet needs")):
            self.assertIn(why, self.ask(data, 422)["detail"][0])
        self.assertEqual(self.http.post("/api/sheet/preview", params={"zone": NY}, content=b"x" * 1_000_001).status_code, 413)
        self.assertEqual(self.http.get("/api/snapshot").status_code, 200)

    def test_only_excels_own_format_reaches_the_reader(self):
        with mock.patch.object(python_calamine, "load_workbook", side_effect=AssertionError("read all the same")):
            for part in ("mimetype", "content.xml", "Content.XML", "xl/workbook.bin"):
                out = io.BytesIO(write({"Assignments": [["Name"]]}))
                with zipfile.ZipFile(out, "a") as z:
                    z.writestr(part, "x")
                self.assertIn("isn’t an Excel file", self.ask(out.getvalue(), 422)["detail"][0], part)

    def test_room_is_counted_over_the_whole_file(self):
        """Files that are small to send and each a little under a limit, but not all of it together."""
        import re
        sheets = write({f"S{n}": [["Name"], *[[None]] * 60_000] for n in range(3)})
        cell = '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><v>1</v></c></row><row r="60000"><c r="K60000"><v>1</v></c></row></sheetData></worksheet>'

        def rebuilt(data, change):
            out = io.BytesIO()
            with zipfile.ZipFile(io.BytesIO(data)) as a, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
                for n in a.namelist():
                    z.writestr(n, change(n, a.read(n).decode()))
            return out.getvalue()

        many = rebuilt(sheets, lambda n, t: cell if "worksheets/sheet" in n else t)
        self.assertIn("very far", self.ask(many, 422)["detail"][0])
        text = write({"S": [["Name"], ["x" * 30_000]] + [["short"]] * 1_990})
        copies = rebuilt(text, lambda n, t: re.sub(r"<v>\d+</v>", "<v>1</v>", t) if "worksheets/sheet" in n else t)
        self.assertIn("too large", self.ask(copies, 422)["detail"][0])
        twice = rebuilt(sheets, lambda n, t: re.sub(r'r:id="rId\d+"', 'r:id="rId1"', t) if n == "xl/workbook.xml" else t)
        self.assertIn("no spreadsheet needs", self.ask(twice, 422)["detail"][0])

    def test_long_cells_and_wide_rows_take_no_time(self):
        start = datetime.now()
        self.ask("Name\tClass\tDue\n" + "\n".join("A\tArt\t" + "ab " * 10_000 for _ in range(20)))
        self.assertIn("columns", self.ask("x," * 400_000, 422)["detail"][0])
        a, b = "abcdefgh" * 4_000, "hgfedcba" * 4_000  # the same letters: the quick comparisons can't tell them apart
        self.do(*({"type": "todo.add", "todo": {**todo(n)["todo"], "text": a + str(n)}} for n in range(30)))
        with mock.patch.object(sheet, "MAX_SECONDS", 2):  # still too much work: then it stops in time
            self.assertIn("in parts", self.ask("Name,Done\n" + "\n".join(b[n:n + 490] for n in range(300)), 422)["detail"][0])
        self.assertLess(datetime.now() - start, timedelta(seconds=10))

    def test_too_much_for_one_go(self):
        rows = "Event\tDate\tRepeats on\tUntil\tNotes\n" + "\n".join(f"E{n}\t2027-01-04\tdaily\t2028-01-30\t{'n' * 400}" for n in range(60))
        self.assertIn("in parts", self.ask(rows, 422)["detail"][0])
        with mock.patch.object(sheet, "MAX_SECONDS", -1):
            self.assertIn("in parts", self.ask("Name,Class,Due\nA,Art,2030-01-01", 422)["detail"][0])
        with api.reading, mock.patch.object(api, "reading", mock.Mock(acquire=lambda timeout: False)):
            self.assertEqual(self.http.post("/api/sheet/preview", params={"zone": NY}, content=b"x").status_code, 429)

    def test_a_size_that_lies(self):
        data = self.zip(xl__workbook="<x/>", big=b" " * (sheet.MAX_UNPACKED + 1))
        true = (sheet.MAX_UNPACKED + 1).to_bytes(4, "little")
        self.assertIn(true, data)
        self.ask(data.replace(true, (5).to_bytes(4, "little")), 422)

    def test_any_year_a_feed_sends_can_be_read(self):
        far = [ev(1, startsAt="0001-01-01T00:00:00+14:00", endsAt="9999-12-31T23:59:59-14:00"), ev(2, startsAt="9999-12-31T23:00:00-12:00", endsAt="9999-12-31T23:30:00-12:00", allDay=True), ev(3, title="Birthday", startsAt="1950-05-05T00:00:00Z", endsAt="1950-05-06T00:00:00Z", allDay=True)]
        self.assertEqual(self.http.post("/api/ingest/events", json=far).status_code, 200)
        self.assertEqual(len(self.http.get("/api/snapshot").json()["events"]), 3)
        for zone in (NY, "Pacific/Kiritimati", "UTC"):
            r = self.http.get("/api/sheet", params={"zone": zone})
            self.assertEqual(r.status_code, 200, zone)
            r = self.http.post("/api/sheet/preview", params={"zone": zone}, content=r.content)  # and what comes back is unchanged
            self.assertEqual((r.status_code, r.json().get("same"), r.json().get("rows")), (200, 3, []), zone)
        long = ev(4, startsAt="2026-01-01T00:00:00Z", endsAt="9999-12-31T00:00:00Z", allDay=True)
        p = sheet.Preview(store.load(store.first_user())["snapshot"], {}, sheet.ZoneInfo("UTC"), date(2026, 1, 1), 0, "")
        with self.assertRaises(sheet.Bad):
            p.update("events", long, sheet.cells("events", long, sheet.ZoneInfo("UTC"), {}), {"date": "2099-01-01"})

    def test_a_zone_that_is_none(self):
        for zone in ("", "../../etc/passwd", "Mars/Base", "x" * 5000):
            self.assertEqual(self.http.get("/api/sheet", params={"zone": zone}).status_code, 422, zone)

    def test_one_bad_row_does_not_stop_the_rest(self):
        got = self.ask("Name,Class,Due\nA,Art,2030-01-02\nB,Art,soon\nC,Art,2030-01-02")
        self.assertEqual([(r["state"], r["line"]) for r in got["rows"]], [("add", 2), ("problem", 3), ("add", 4)])

    def test_a_big_table_against_a_full_semester_is_quick(self):
        self.do(*({"type": "assignment.add", "assignment": hw(n, title=f"Reading about topic number {n} in the book", course="Art")} for n in range(1000)))
        rows = "Name,Class,Due\n" + "\n".join(f"Reading about theme number {n} in a book,Art,2030-01-02" for n in range(1900))
        start = datetime.now()
        self.ask(rows)
        self.assertLess(datetime.now() - start, timedelta(seconds=20))


if __name__ == "__main__":
    unittest.main()
