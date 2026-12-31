"""Dates and times as people type them, and names as they mean them.

parse_date and parse_time are the Python twins of web/src/components/Fields/parse.ts: contracts/typed.json holds what both must make of each text.
"""
import re
from datetime import date, time, timedelta
from difflib import SequenceMatcher
from functools import lru_cache

MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"]
YEAR = r"(?:(?:\s*,\s*|\s+)(\d{4}|\d{2}))?"


def _make(y: int, m: int, d: int) -> date | None:
    try:
        return date(y, m, d)
    except ValueError:
        return None


def _month(word: str) -> int:
    return next((n for n, m in enumerate(MONTHS, 1) if len(word) >= 3 and (m.startswith(word) or word == "sept" and n == 9)), 0)


def parse_date(text: str, today: date) -> date | None:
    """A date without a year is the coming one, unless it went by within the last 30 days: then that one is meant."""
    text = re.sub(r"\s", " ", text)  # text copied from a web page often holds other spaces than the usual one
    t = re.sub(r"^(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?,?\s+(?=\S)", "", text.strip().lower())
    if t in ("today", "tomorrow", "yesterday"):
        return today + timedelta({"today": 0, "tomorrow": 1, "yesterday": -1}[t])
    if x := re.fullmatch(r"(\d{4})[-/](\d{1,2})[-/](\d{1,2})", t, re.ASCII):
        y, m, d = x[1], int(x[2]), int(x[3])
    elif x := re.fullmatch(r"(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?", t, re.ASCII):
        m, d, y = int(x[1]), int(x[2]), x[3]
    elif x := re.fullmatch(r"([a-z]+)\.?\s*(\d{1,2})(?:st|nd|rd|th)?" + YEAR, t, re.ASCII):
        m, d, y = _month(x[1]), int(x[2]), x[3]
    elif x := re.fullmatch(r"(\d{1,2})(?:st|nd|rd|th)?\s*([a-z]+)\.?" + YEAR, t, re.ASCII):
        d, m, y = int(x[1]), _month(x[2]), x[3]
    else:
        return None
    if y:
        return _make(int(y) + (2000 if len(y) == 2 else 0), m, d)
    years = [z for n in range(-1, 5) if (z := _make(today.year + n, m, d))]
    return next((z for z in years if timedelta(0) < today - z <= timedelta(30)), None) or next((z for z in years if z >= today), None)


def parse_time(text: str) -> time | None:
    """7:45, 745, 7:45p, 7 pm, 19:45, noon, midnight. Without am or pm it is read on the 24-hour clock."""
    t = re.sub(r"\s+", "", text.lower())
    if t in ("noon", "midnight"):
        return time(12 if t == "noon" else 0)
    x = re.fullmatch(r"(\d{1,2}?)[:.]?(\d{2})?([ap])?\.?(?:m\.?)?", t, re.ASCII)
    if not x or (not x[3] and "m" in t):
        return None
    h, m = int(x[1]), int(x[2] or 0)
    if x[3]:
        if not 1 <= h <= 12:
            return None
        h = h % 12 + (12 if x[3] == "p" else 0)
    return time(h, m) if h < 24 and m < 60 else None


def parse_days(text: str) -> set[int] | None:
    """Weekdays, Monday is 0: "Mon, Wed", "Tuesday/Thursday", "MWF", "TTh", "weekdays", "daily"."""
    t = text.strip().lower()
    if t in ("daily", "every day", "weekdays"):
        return set(range(5 if t == "weekdays" else 7))
    words = [w for w in re.split(r"[^a-z]+", t) if w and w != "and"]
    if words and all(len(w) >= 3 and any(f.startswith(w) or w == f + "s" or w == s for f, s in zip(FULL, SHORT)) for w in words):
        return {n for w in words for n, (f, s) in enumerate(zip(FULL, SHORT)) if f.startswith(w) or w == f + "s" or w == s}
    letters = re.findall(r"th|tu|sa|su|[mtwrfu]", "".join(words))
    if words and "".join(letters) == "".join(words):
        return {LETTERS[x] for x in letters}
    return None


FULL = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
SHORT = ["mon", "tues", "wed", "thurs", "fri", "sat", "sun"]
LETTERS = {"m": 0, "t": 1, "tu": 1, "w": 2, "th": 3, "r": 3, "f": 4, "sa": 5, "su": 6, "u": 6}


# --- Names: is this the same thing, written a little differently? ---------------------------------

def key(name: str) -> str:
    """Without case, spaces and punctuation, but C, C++ and C# stay three. A name of only signs keeps them."""
    return "".join(c for c in name.casefold() if c.isalnum() or c in "+#") or name.strip().casefold()


def numbers(name: str) -> list[str]:
    """Homework 3 is never Homework 4."""
    return [n.lstrip("0") or "0" for n in re.findall(r"\d+", name)]


@lru_cache(4096)
def _parts(name: str) -> tuple[str, list[str]]:
    return key(name), numbers(name)


def alike(a: str, b: str) -> bool:
    """Of two names, not longer than a few hundred characters: the time goes up with the square of that."""
    (a_, n), (b_, m) = _parts(a), _parts(b)
    if a_ == b_:
        return True
    if n != m:
        return False
    m = SequenceMatcher(None, a_, b_, autojunk=False)
    return m.real_quick_ratio() >= 0.85 and m.quick_ratio() >= 0.85 and m.ratio() >= 0.85
