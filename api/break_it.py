"""Do the tests of login, history and spreadsheets really test? Takes one protection away at a time, on a copy, and expects them to fail.

python break_it.py [word ...]    all, or those whose name holds a word
"""
import os
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
BREAKS = {  # what is taken away: (file, the code, what stands there instead); test_login unless a fourth names another
    "the guard": ("login.py", 'raise stop(401, "sign in first")\n    # A tab', "return\n    # A tab"),
    "a route left open": ("login.py", '@routes.get("/api/account")', '@routes.get("/api/account")\n@open_to_all'),
    "whose page it is": ("login.py", 'request.headers.get(PERSON) != found["tag"]', "False"),
    "what a key may do": ("login.py", "not MAY[row[2]].fullmatch(path)", "False"),
    "sessions end": ("login.py", "now - row[3] >= (row[2] or MAX_COOKIE_DAYS) * DAY", "False"),
    "the waits": ("login.py", "if until > now:", "if False:"),
    "the same work for unknown names": ("login.py", "hasher.verify(known or NOBODY, ", "known and hasher.verify(known, "),
    "a link goes when used": ("login.py", '"DELETE FROM links WHERE hash = ? AND ends > ? RETURNING user_id"', '"SELECT user_id FROM links WHERE hash = ? AND ends > ?"'),
    "a link ends": ("login.py", 'WHERE l.hash = ? AND l.ends > ?", (hashed(body.token), int(time.time()))', 'WHERE l.hash = ? AND l.ends > ?", (hashed(body.token), 0)'),
    "a new password signs out others": ("login.py", 'con.execute("DELETE FROM sessions WHERE user_id = ? AND id != ?", (user, request.state.session))\n        drop', "pass\n        drop"),
    "a reset signs out others": ("login.py", 'con.execute("DELETE FROM sessions WHERE user_id = ?", (user,))', "pass"),
    "the password again": ("login.py", 'raise stop(403, "that is not your current password")\n    tries', "pass\n    tries"),
    "only your own device": ("login.py", '"DELETE FROM sessions WHERE id = ? AND user_id = ?", (row_id(id), request.state.user)', '"DELETE FROM sessions WHERE id = ?", (row_id(id),)'),
    "only your own key": ("login.py", '"DELETE FROM keys WHERE id = ? AND user_id = ?", (row_id(id), request.state.user)', '"DELETE FROM keys WHERE id = ?", (row_id(id),)'),
    "secrets are hashed": ("login.py", 'return hashlib.sha256(token.encode("utf-8", "replace")).hexdigest()', "return token"),
    "the cookie's flags": ("login.py", 'secure=True, httponly=True, samesite="strict")\n\n\ndef device', "secure=True)\n\n\ndef device"),
    "an address is confirmed first": ("login.py", 'link = make_link(con, "email", user, CONFIRM, body.email)', 'link = make_link(con, "email", user, CONFIRM, body.email); con.execute("UPDATE users SET email = ? WHERE id = ?", (body.email, user))'),
    "a challenge works once": ("passkeys.py", "self.of.pop(key, None)", "pass"),
    "a challenge has an owner": ("passkeys.py", "if its != owner:", "if False:"),
    "the passkey's address": ("passkeys.py", "expected_rp_id=rp, expected_origin=origin,\n", 'expected_rp_id=rp, expected_origin=[origin, __import__("json").loads(base64url_to_bytes(body.credential["response"]["clientDataJSON"]))["origin"]],\n'),
    "face, finger or PIN": ("passkeys.py", "credential_current_sign_count=count, require_user_verification=True", "credential_current_sign_count=count, require_user_verification=False"),
    "mail is encrypted": ("mail.py", "server.starttls(context=checked)", "pass"),
    "other websites": ("app.py", 'if site != "same-origin" if site else', "if False if site else"),
    "no framing": ("app.py", "frame-ancestors 'none'", "frame-ancestors *"),
    "body size": ("app.py", "MAX_BODY, MAX_LISTS = 1_000_000", "MAX_BODY, MAX_LISTS = 1_000_000 if __name__ == 'x' else 10**9"),
    "a password is not echoed": ("app.py", "@app.exception_handler(RequestValidationError)\n", ""),
    "history is written": ("store.py", '        _remember(con, user, st["steps"], *who)\n', "", "test_history"),
    "one entry per change": ("app.py", '            store.step(st, m["at"])\n', "", "test_history"),
    "imports stand alone": ("store.py", 'alone = via in ("import", "undo")', "alone = False", "test_history"),
    "a detail I changed since": ("history.py", "if differs(now, after, g):", "if False:", "test_history"),
    "an item I changed since": ("history.py", "if not _same(now, after):", "if False:", "test_history"),
    "an item I planned since": ("history.py", 'any(p["ref"] == ref for p in snap["plan"])', "False", "test_history"),
    "restored stays restored": ("app.py", ' or feed[x["id"]].get("kept")', "", "test_history"),
    "only your own history": ("history.py", 'FROM history WHERE user_id = ? AND {where} ORDER BY id DESC", (user, *args))', 'FROM history WHERE {where} ORDER BY id DESC", args)', "test_history"),
    "only what is deleted can be erased": ("history.py", 'f"id = ? AND {LAST}", (min(entry, 2**62), request.state.user)', '"id = ?", (min(entry, 2**62),)', "test_history"),
    "erased is overwritten": ("history.py", "            store.compact()", "            pass", "test_history"),
    "too old is overwritten": ("store.py", "PRAGMA secure_delete = ON", "PRAGMA secure_delete = OFF", "test_history"),
    "erased from the feed's memory": ("history.py", "AND shown IS NULL AND sent IS NOT NULL", "AND 0", "test_history"),
    "only what was on screen": ("app.py", "min(body.last or 2**62, 2**62)", "2**62", "test_history"),
    "how long it is kept": ("store.py", '    forget_old(con, user)\n\n\ndef forget_old', "\n\ndef forget_old", "test_history"),
    "one cell far away": ("sheet.py", "if self.cells + self.wide * self.tall > MAX_CELLS:", "if False:", "test_sheet"),
    "room over all sheets": ("sheet.py", "        self.cells += self.wide * self.tall\n", "", "test_sheet"),
    "a text used many times": ("sheet.py", "if self.text > MAX_UNPACKED:", "if False:", "test_sheet"),
    "a sheet named twice": ("sheet.py", "if what in self.seen:", "if False:", "test_sheet"),
    "too many columns": ("sheet.py", "> MAX_COLUMNS:", "> 10**9:", "test_sheet"),
    "a time limit": ("sheet.py", "if clock_.monotonic() > self.until:", "if False:", "test_sheet"),
    "too many events": ("sheet.py", "if self.room < 0:", "if False:", "test_sheet"),
    "feeds forget too": ("store.py", """    con.execute(f"UPDATE items SET sent = json_object('id', id)""", """    0 and con.execute(f"UPDATE items SET sent = json_object('id', id)""", "test_history"),
    "nested entities": ("sheet.py", "parser.StartDoctypeDeclHandler = self.refuse", "pass", "test_sheet"),
    "a sheet under another name": ("sheet.py", "self.refuse()  # a sheet under", "pass  # a sheet under", "test_sheet"),
    "a name is no formula": ("sheet.py", "tab.write_string(row, n, value)", "tab.write(row, n, value)", "test_sheet"),
    "links are links": ("sheet.py", 'raise Bad("The link has to start with https://.")', "pass", "test_sheet"),
    "only your cells count": ("sheet.py", "and _mark(f, v) != was.get(f)}", "}", "test_sheet"),
    "changed on both sides": ("sheet.py", "        if both:\n", "        if False:\n", "test_sheet"),
    "changed after looking": ("app.py", 'any(differs(item, c["was"], (f,)) for f in c["was"])', "False", "test_sheet"),
    "a spreadsheet can't delete": ("app.py", 'if any(m["type"] not in SHEET', 'if any(False and m["type"] not in SHEET', "test_sheet"),
    "a sheet sent twice": ("app.py", '            if first["mid"] in applied:\n', "            if False:\n", "test_sheet"),
}


def holds(item) -> tuple[str, str]:
    name, (file, code, instead, *suite) = item
    text = (HERE / file).read_text("utf-8")
    if text.count(code) != 1:
        return name, f"the code to break is there {text.count(code)} times, not once: update this script"
    with tempfile.TemporaryDirectory() as tmp:
        Path(tmp, "api").mkdir()
        for f in HERE.glob("*.py"):
            shutil.copy(f, Path(tmp, "api"))
        shutil.copytree(HERE.parent / "contracts", Path(tmp, "contracts"))
        Path(tmp, "api", file).write_text(text.replace(code, instead), "utf-8")
        run = subprocess.run([sys.executable, "-W", "ignore", "-m", "unittest", "-f", *(suite or ["test_login"])], cwd=Path(tmp, "api"), capture_output=True, text=True, timeout=300)
    if run.returncode == 0:
        return name, "NOT NOTICED: the tests pass without it"
    if "ImportError" in run.stderr or "SyntaxError" in run.stderr or "Ran 0 tests" in run.stderr:
        return name, "broke the code instead of the protection: update this script"
    return name, ""


if __name__ == "__main__":
    chosen = {n: b for n, b in BREAKS.items() if not sys.argv[1:] or any(w in n for w in sys.argv[1:])}
    with ThreadPoolExecutor(max(1, (os.cpu_count() or 2) // 3)) as pool:
        bad = [f"  {n}: {why}" for n, why in pool.map(holds, chosen.items()) if why]
    print("\n".join([f"{len(chosen) - len(bad)} of {len(chosen)} noticed", *bad]))
    sys.exit(bool(bad))
