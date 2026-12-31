"""What people type. python -m unittest test_typed"""
import json
import unittest
from datetime import date
from pathlib import Path

from typed import alike, parse_date, parse_days, parse_time

TABLE = json.loads((Path(__file__).resolve().parent.parent / "contracts" / "typed.json").read_text("utf-8"))


class TypedTest(unittest.TestCase):
    def test_the_same_as_in_the_web_app(self):
        for typed, want in TABLE["dates"]:
            got = parse_date(typed, date.fromisoformat(TABLE["today"]))
            self.assertEqual(got and got.isoformat(), want, typed)
        for typed, want in TABLE["times"]:
            got = parse_time(typed)
            self.assertEqual(got and f"{got:%H:%M}", want, typed)

    def test_weekdays(self):
        for typed, want in [("Mon, Wed, Fri", {0, 2, 4}), ("MWF", {0, 2, 4}), ("TTh", {1, 3}), ("TuTh", {1, 3}), ("Tuesday/Thursday", {1, 3}), ("Tues and Thurs", {1, 3}), ("Mondays", {0}), ("m w", {0, 2}), ("TR", {1, 3}),
                            ("Sa Su", {5, 6}), ("Sat", {5}), ("weekdays", {0, 1, 2, 3, 4}), ("Daily", set(range(7))), ("", None), ("often", None), ("3", None)]:
            self.assertEqual(parse_days(typed), want, typed)

    def test_alike(self):
        for a, b, want in [("Essay 2", "essay  2.", True), ("Homework 3", "Homework 4", False), ("Homework 03", "Homework 3", True), ("Lab report", "Lab reports", True), ("Lab report", "Reading", False), ("PHYS 101", "Phys-101", True),
                           ("Problem Set 1: Vectors", "Problem Set 1: Vector", True), ("???", "!!!", False), ("Übung", "übung", True)]:
            self.assertEqual(alike(a, b), want, (a, b))


if __name__ == "__main__":
    unittest.main()
