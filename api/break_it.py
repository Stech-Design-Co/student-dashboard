"""Do the tests of login, history, spreadsheets, agents and messages really test? Takes one protection away at a time, on a copy, and expects them to fail.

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
    "what a key may do": ("login.py", "may in MAY and MAY[may].fullmatch(path)", "may in MAY"),
    "sessions end": ("login.py", "now - row[3] >= (row[2] or MAX_COOKIE_DAYS) * DAY", "False"),
    "the waits": ("login.py", "if until > now:", "if False:"),
    "the same work for unknown names": ("login.py", "hasher.verify(known or NOBODY, ", "known and hasher.verify(known, "),
    "a link goes when used": ("login.py", '"DELETE FROM links WHERE hash = ? AND ends > ? RETURNING user_id"', '"SELECT user_id FROM links WHERE hash = ? AND ends > ?"'),
    "the log's link only without accounts": ("login.py", 'if con.execute("SELECT 1 FROM users WHERE username IS NOT NULL").fetchone():\n            return None', "if False:\n            return None"),
    "the first account ends the log's link": ("login.py", "con.execute(\"DELETE FROM links WHERE kind = 'invite'\")  # the one", "pass  # the one"),
    "it starts to say what is wrong": ("app.py", "except (store.Damaged, sqlite3.Error) as e:", "except ZeroDivisionError as e:", "test_app"),
    "a link ends": ("login.py", 'WHERE l.hash = ? AND l.ends > ?", (hashed(body.token), int(time.time()))', 'WHERE l.hash = ? AND l.ends > ?", (hashed(body.token), 0)'),
    "a new password signs out others": ("login.py", 'con.execute("DELETE FROM sessions WHERE user_id = ? AND id != ?", (user, request.state.session))\n        drop', "pass\n        drop"),
    "a reset signs out others": ("login.py", 'con.execute("DELETE FROM sessions WHERE user_id = ?", (user,))', "pass"),
    "the password again": ("login.py", 'raise stop(403, "that is not your current password")\n    tries', "pass\n    tries"),
    "only your own device": ("login.py", '"DELETE FROM sessions WHERE id = ? AND user_id = ?", (row_id(id), request.state.user)', '"DELETE FROM sessions WHERE id = ?", (row_id(id),)'),
    "only your own key": ("login.py", '"DELETE FROM keys WHERE id = ? AND user_id = ?", (row_id(id), request.state.user)', '"DELETE FROM keys WHERE id = ?", (row_id(id),)'),
    "secrets are hashed": ("login.py", 'return hashlib.sha256(token.encode("utf-8", "replace")).hexdigest()', "return token"),
    "the cookie's flags": ("login.py", 'secure=True, httponly=True, samesite="strict")\n\n\ndef mark(', "secure=True)\n\n\ndef mark("),
    "the mark's flags": ("login.py", 'secure=True, httponly=True, samesite="strict")\n\n\ndef marked(', "secure=True)\n\n\ndef marked("),
    "an address is confirmed first": ("login.py", 'link = make_link(con, "email", user, CONFIRM, body.email)', 'link = make_link(con, "email", user, CONFIRM, body.email); con.execute("UPDATE users SET email = ? WHERE id = ?", (body.email, user))'),
    "tries of its own for a known browser": ("login.py", 'whose = ("known", user, session) if session else name', "whose = name"),
    "a known browser has a count too": ("login.py", "session) if session else name", "session, secret()) if session else name"),
    "places for known browsers": ("login.py", "places = seats if stranger else kept_seats", "places = seats"),
    "only a real mark": ("login.py", "return session if hmac.compare_digest(given.encode(), mark(password_hash, session).encode()) else None", "return session or None"),
    "a new password ends the marks": ("login.py", "hmac.new(password_hash.encode(), f'known", "hmac.new(b'x', f'known"),
    "one mark for one session": ("login.py", 'set_mark(answer, found["tag"], password_hash, request.cookies[COOKIE])', 'set_mark(answer, found["tag"], password_hash, secret())'),
    "a sign-in question works once": ("passkeys.py", "if not used or not signing.once(body.id):", "if not used:"),
    "a sign-in question ends": ("passkeys.py", "and int(ends) > self._now() else None", "else None"),
    "only our own questions": ("passkeys.py", 'hmac.new(self.key, id.encode("utf-8", "replace"), hashlib.sha256).digest()', 'hmac.new(self.key, id.partition(".")[2].encode(), hashlib.sha256).digest()'),
    "a challenge works once": ("passkeys.py", "self.of.pop(key, None)", "pass"),
    "a challenge has an owner": ("passkeys.py", "if its != owner:", "if False:"),
    "a challenge ends": ("passkeys.py", "return challenge if ends > time.monotonic() else None", "return challenge"),
    "the three sorts of challenge are apart": ("passkeys.py", "making, signing, confirming = Challenges(), Questions(), Challenges()", "signing, making = Questions(), Challenges(); confirming = making"),
    "a confirmation needs a session": ("passkeys.py", '@routes.post("/api/passkeys/confirm")\n', '@routes.post("/api/passkeys/confirm")\n@open_to_all\n'),
    "only your own passkey confirms": ("passkeys.py", "if owner is not None and user != owner:", "if False:"),
    "the count as it was": ("passkeys.py", 'WHERE id = ? AND count = ?", (used.new, int(time.time()), used.id, used.count)', 'WHERE id = ?", (used.new, int(time.time()), used.id)'),
    "the passkey still there under the lock": ("login.py", "if not passkeys.keep(con, known):", "if not passkeys.keep(con, known) and False:"),
    "still signed in under the lock": ("login.py", 'raise stop(401, "sign in first")\n    if isinstance', "pass\n    if isinstance"),
    "the password or a passkey, not both": ("login.py", "if (body.password is None) == (answer is None):", "if body.password is None and answer is None:"),
    "a new password needs the password": ("login.py", "class NewPassword(Body):\n    password: str = Password\n", "class NewPassword(Proof):\n"),
    "a new address needs the password": ("login.py", "class NewEmail(Body):\n    password: str = Password\n", "class NewEmail(Proof):\n"),
    "a new passkey needs the password": ("passkeys.py", "class New(Body):\n    password: str = login.Password\n", "class New(login.Proof):\n    pass\n"),
    "tries at a passkey are limited": ("passkeys.py", 'login.tries.start(("passkey", user))', "pass"),
    "a passkey's tries are counted apart": ("passkeys.py", 'login.tries.start(("passkey", user))', 'login.tries.start(("confirm", user))'),
    "a passkey gives no new password tries": ("passkeys.py", 'login.tries.right(("passkey", user))', 'login.tries.right(("passkey", user)); login.tries.right(("confirm", user))'),
    "the passkey's address": ("passkeys.py", "expected_rp_id=rp, expected_origin=origin,\n", 'expected_rp_id=rp, expected_origin=[origin, __import__("json").loads(base64url_to_bytes(credential["response"]["clientDataJSON"]))["origin"]],\n'),
    "face, finger or PIN": ("passkeys.py", "credential_current_sign_count=count, require_user_verification=True", "credential_current_sign_count=count, require_user_verification=False"),
    "mail is encrypted": ("mail.py", "server.starttls(context=checked)", "pass"),
    "other websites": ("app.py", 'if site != "same-origin" if site else', "if False if site else"),
    "no framing": ("app.py", "frame-ancestors 'none'", "frame-ancestors *"),
    "only the app's own files are compressed": ("app.py", 'scope["path"].startswith("/assets/") and scope["path"].endswith((".js", ".css"))', "True", "test_app"),
    "files are what they say": ("app.py", 'answer.headers["X-Content-Type-Options"] = "nosniff"', "pass"),
    "other sites don't hear where you were": ("app.py", 'answer.headers["Referrer-Policy"] = "same-origin"', "pass"),
    "changing only your own agent": ("login.py", 'SELECT may FROM keys WHERE id = ? AND user_id = ?", (row_id(id), user)', 'SELECT may FROM keys WHERE id = ?", (row_id(id),)'),
    "a password changed while signing in": ("login.py", 'WHERE id = ? AND password_hash = ?", (user, known)).rowcount', 'WHERE id = ? AND ? != 1", (user, known)).rowcount'),
    "a receiver's certificate": ("webhook.py", "context=ssl.create_default_context()", "context=ssl._create_unverified_context()", "test_webhook"),
    "size of a call at /mcp": ("agents.py", "max_request_body_size=MAX_BODY", "max_request_body_size=10**9", "test_agents"),
    "body size": ("app.py", "MAX_BODY, MAX_LISTS = 1_000_000", "MAX_BODY, MAX_LISTS = 1_000_000 if __name__ == 'x' else 10**9"),
    "a password is not echoed": ("app.py", "@app.exception_handler(RequestValidationError)\n", ""),
    "history is written": ("store.py", '        _remember(con, user, st["steps"], *who)\n', "", "test_history"),
    "one entry per change": ("app.py", '            with store.noting(st, touched(st, m), m["at"]):', "            if True:", "test_history"),
    "imports stand alone": ("store.py", 'alone = via in ("import", "undo", "agent")', "alone = False", "test_history"),
    "a detail I changed since": ("history.py", "if differs(now, after, g):", "if False:", "test_history"),
    "an item I changed since": ("history.py", "if not _same(now, after):", "if False:", "test_history"),
    "an item I planned since": ("history.py", 'any(p["ref"] == ref for p in snap["plan"])', "False", "test_history"),
    "restored stays restored": ("app.py", ' or feed[x["id"]].get("kept")', "", "test_history"),
    "only your own history": ("history.py", 'FROM history WHERE user_id = ? AND {where} ORDER BY id DESC", (user, *args))', 'FROM history WHERE {where} ORDER BY id DESC", args)', "test_history"),
    "only what is deleted can be erased": ("history.py", 'f"id = ? AND {LAST}", (an_id(entry), request.state.user)', '"id = ?", (an_id(entry),)', "test_history"),
    "numbers SQLite can't take": ("history.py", "max(-1, min(n, MOST))", "n", "test_history"),
    "erased is overwritten": ("history.py", "            store.compact()", "            pass", "test_history"),
    "too old is overwritten": ("store.py", "PRAGMA secure_delete = ON", "PRAGMA secure_delete = OFF", "test_history"),
    "erased from the feed's memory": ("history.py", "AND shown IS NULL AND sent IS NOT NULL", "AND 0", "test_history"),
    "only what was on screen": ("app.py", "history.an_id(body.last or history.MOST)", "history.MOST", "test_history"),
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
    "only Excel's own format": ("sheet.py", ' or names & {"mimetype", "content.xml", "xl/workbook.bin"}', "", "test_sheet"),
    "a name is no formula": ("sheet.py", "tab.write_string(row, n, value)", "tab.write(row, n, value)", "test_sheet"),
    "any year can be read": ("sheet.py", "at.replace(year=min(max(at.year, 2), 9998))", "at", "test_sheet"),
    "links are links": ("sheet.py", 'raise Bad("The link has to start with https://.")', "pass", "test_sheet"),
    "only your cells count": ("sheet.py", "and _mark(f, v) != was.get(f)}", "}", "test_sheet"),
    "changed on both sides": ("sheet.py", "        if both:\n", "        if False:\n", "test_sheet"),
    "changed after looking": ("app.py", 'any(differs(item, c["was"], (f,)) for f in c["was"])', "False", "test_sheet"),
    "a spreadsheet can't delete": ("app.py", 'if any(m["type"] not in SHEET', 'if any(False and m["type"] not in SHEET', "test_sheet"),
    "a sheet sent twice": ("app.py", '            if first["mid"] in applied:\n', "            if False:\n", "test_sheet"),
    "the agents' door": ("agents.py", '            self.too_many(who)\n        except HTTPException as e:', '            self.too_many(who)\n        except HTTPException as e:\n            scope["agent"] = login.Agent(1, 1, "x", True, True)\n            return await self.manager.handle_request(scope, receive, send)', "test_agents"),
    "only agents' keys at /mcp": ("login.py", "key_of(given, AGENT.__contains__)", "key_of(given, bool)", "test_agents"),
    "an agent's key under /api/": ("login.py", "may in MAY and MAY[may].fullmatch(path)", "(may not in MAY or MAY[may].fullmatch(path))", "test_agents"),
    "reading is a switch": ("login.py", 'return row and who._replace(read=row[0] != "agent",', "return row and who._replace(read=True,", "test_agents"),
    "emails are another": ("login.py", "emails=row[0] == AGENT[2])", "emails=True)", "test_agents"),
    "an email in the plan": ("agents.py", '"an email" if where == "email" and not self.who.emails else ', "", "test_agents"),
    "deleted emails": ("agents.py", 'if (e["kind"] != "emails" or self.who.emails) and ', "if ", "test_agents"),
    "restoring needs reading": ("agents.py", "== tid] if self.who.read else []", "== tid]", "test_agents"),
    "undo without reading": ("agents.py", '        if self.who.read:\n            return "\\n".join(out + [f"“', '        if True:\n            return "\\n".join(out + [f"“', "test_agents"),
    "seeing more needs the password": ("login.py", "if may > row[0] and not known:", "if False:"),
    "an agent's own name": ("login.py", "AND name = ? COLLATE NOCASE AND may LIKE 'agent%'", "AND name = ? AND 0", ),
    "a change of its own per call": ("store.py", 'alone = via in ("import", "undo", "agent")', 'alone = via in ("import", "undo")', "test_agents"),
    "undo only its own": ("agents.py", "WHERE user_id = ? AND name = ? AND via IN", "WHERE user_id = ? AND (name = ? OR 1) AND via IN", "test_agents"),
    "what is unclear isn't saved": ("agents.py", 'if said != "new" and (near :=', 'if False and (near :=', "test_agents"),
    "a title on one line": ("agents.py", 'text = " ".join(str(text or "").split())', 'text = str(text or "")', "test_agents"),
    "no joining of classes": ("agents.py", "if key(new) != key(old) and key(new) in self.p.courses:", "if False:", "test_agents"),
    "a feed's calendar": ("agents.py", 'if tid != OWN_CALENDAR and (old["source"]', 'if False and (old["source"]', "test_agents"),
    "changes in a day": ("agents.py", "if today + more > MAX_CHANGES:", "if False:", "test_agents"),
    "calls in a minute": ("agents.py", "if len(last) >= MAX_CALLS:", "if False:", "test_agents"),
    "items in a call": ("agents.py", "if sum(map(len, lists.values())) > MAX_ITEMS:", "if False:", "test_agents"),
    "nothing from inside": ("agents.py", "The dashboard couldn't do that; the reason is in its log.", "{e}\" + str(e) + \"", "test_agents"),
    "listed hosts": ("webhook.py", "    if not (f\"{u.hostname}:{port}\" in hosts()", "    if False and not (f\"{u.hostname}:{port}\" in hosts()", "test_webhook"),
    "no name in the address": ("webhook.py", "u.username is None and u.password is None and ", "", "test_webhook"),
    "messages are signed": ("webhook.py", 'f"{tid}.{at}.".encode() + body', "body", "test_webhook"),
    "no emails in messages": ("webhook.py", 'if kind in (*sheet.KINDS, "calendars"):', 'if kind != "plan":', "test_webhook"),
    "the address needs the password": ("webhook.py", "known = login.confirm(user, body)", "known = None", "test_webhook"),
    "the secret is shown once": ("webhook.py", '"last": hook.get("last"), **more}', '"last": hook.get("last"), "secret": hook.get("secret"), **more}', "test_webhook"),
    "long notes": ("agents.py", "if len(v) > LONGEST.get(field, sheet.MAX_TEXT):", "if False:", "test_agents"),
    "a series that grows": ("agents.py", "if self.p.room < 0:", "if False:", "test_agents"),
    "work in a minute": ("agents.py", "            store.allow(who.user, store.EACH_KEY)", "            pass", "test_agents"),
    "work in a minute, after waiting": ("agents.py", "with store.turn(who.user, store.EACH_KEY):", "with store.lock:", "test_agents"),
    "one person's time": ("store.py", "        if over > 0:", "        if False:", "test_app"),
    "looking only at what a change touches": ("store.py", '    if st.get("whole"):', "    if True:", "test_app"),
    "a change that touches more": ("app.py", 'if m["type"] == "calendar.delete":\n        out', 'if False:\n        out', "test_history"),
    "a long list in parts": ("app.py", "if done and time.monotonic() - began > AT_ONCE:", "if False:", "test_app"),
    "a key removed meanwhile": ("agents.py", "who = login.as_now(who)  #", "who = login.as_now(who) or who  #", "test_agents"),
    "emails switched off meanwhile": ("agents.py", 'if name == "read_items" and not who.emails and "emails"', 'if False and "emails"', "test_agents"),
    "an email in an undo": ("agents.py", "if not self.who.emails and (e", "if False and (e", "test_agents"),
    "a class in quotes": ("agents.py", """f"(“{line(c['course'], 80)}”)\"""", """f"({line(c['course'], 80)})\"""", "test_agents"),
    "a calendar in quotes": ("agents.py", """f"[“{line(c['calendar'], 80)}”]\"""", """f"[{line(c['calendar'], 80)}]\"""", "test_agents"),
    "quotes in a title": ("agents.py", """.translate({0x201c: "'", 0x201d: "'"})""", "", "test_agents"),
    "how much is remembered": ("webhook.py", "call.unsettled[:ASKED -", "call.unsettled[:10**6 -", "test_webhook"),
    "messages at once": ("webhook.py", "if list(running.values()).count(user) >= PLACES:", "if False:", "test_webhook"),
    "messages can be off": ("webhook.py", "if not hook or not hook[kind]:", "if not hook:", "test_webhook"),
    "an email's text goes in time": ("store.py", "if days is not None:", "if False:", "test_mailbox"),
    "an email nothing can bring back": ("store.py", "AND i.id = mail.item AND i.shown IS NOT NULL)", "AND i.id = mail.item AND i.shown IS NOT NULL) AND 0", "test_mailbox"),
    "an erased email's text": ("history.py", 'con.execute("DELETE FROM mail WHERE user_id = ? AND item = ?", (user, e["item"]))', "pass", "test_mailbox"),
    "an undone email's text": ("mailbox.py", 'st.setdefault("mail", {})[e["item"]] = None', "pass", "test_mailbox"),
    "another person's email": ("mailbox.py", "WHERE user_id = ? AND kind = 'emails' AND id = ?", "WHERE ? > 0 AND kind = 'emails' AND id = ?", "test_mailbox"),
    "only the start in a list": ("mailbox.py", "[:PREVIEW]", "", "test_mailbox"),
    "how long an email is": ("mailbox.py", "if len(v) > most:", "if False:", "test_mailbox"),
    "room for email texts": ("mailbox.py", 'if more > 0 and st["mail_bytes"] + more > MOST:', "if False:", "test_mailbox"),
    "signs nobody sees": ("mailbox.py", 'return UNSEEN.sub("", ', 'return (lambda a, b: b)("", ', "test_mailbox"),
    "your wording of a draft": ("mailbox.py", 'or f == "draft" and row["edited"])}', ")}", "test_mailbox"),
    "an undo that did nothing": ("mailbox.py", "in had - there:", "not in there:", "test_mailbox"),
    "what an email said stays": ("mailbox.py", 'f in ("text", "attachments") or', "", "test_mailbox"),
    "your wording outlives an undo": ("mailbox.py", 'and not read(con, user, e["item"])["edited"]', "", "test_mailbox"),
    "room for your own drafts": ("mailbox.py", "if more > 0 and taken(con, user) + more > MOST:", "if False:", "test_mailbox"),
    "email texts count for the day": ("agents.py", 'len(steps) + len(st.get("mail", {}))', "len(steps)", "test_mailbox"),
    "a sender in quotes": ("agents.py", "“{line(y['from'], 80)}”", "{line(y['from'], 80)}", "test_agents"),
    "turned names": ("agents.py", "return clean(mailbox.tidy(v))", "return clean(v)", "test_mailbox"),
    "everyone's texts go in time": ("store.py", "            forget_old(con, user)\n    _prune()", "            pass\n    _prune()", "test_mailbox"),
    "old copies go": ("store.py", 'or old.name[len("dashboard-"):][:10] < oldest', "", "test_app"),
    "one person's open questions": ("passkeys.py", "if len(its) >= EACH:", "if False:", "test_login"),
    "a held draft told only to readers": ("agents.py", "if not self.who.emails:\n            if said.keys()", "if False:\n            if said.keys()", "test_mailbox"),
    "automatic drafts off": ("agents.py", 'if "draft" in new and self.no_drafts:', "if False:", "test_mailbox"),
    "one agent writes the drafts": ("agents.py", 'else "another of the user\'s agents writes the drafts"', 'else ""', "test_mailbox"),
    "the plan's day for agents": ("agents.py", "timedelta(days=now.hour < start)", "timedelta(0)", "test_agents"),
    "what stays behind, for agents": ("agents.py", "if rolled and (y is None or not self.moved_on(p, y)):", "if rolled and y is None:", "test_agents"),
    "no past before history": ("history.py", "if first and moment.timestamp() >= since else None", "if first else None", "test_history"),
    "the past as it was": ("history.py", "if at <= moment), False)", "), False)", "test_history"),
    "a past plan is your own": ("history.py", """'$.next') FROM history WHERE user_id = ? AND kind = 'plan'""", """'$.next') FROM history WHERE ? AND kind = 'plan'""", "test_history"),
    "past things are your own": ("history.py", "WHERE user_id = ? AND kind = ? AND item IN", "WHERE ? AND kind = ? AND item IN", "test_history"),
    "the past is kept only so long": ("history.py", "int(time.time()) - days * DAY if days else 0", "0", "test_history"),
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
