# What an import may change

An import is a feed (calendar, assignments) sending its newest list to the API. The app keeps two things apart: what the feed last said, and what you see. That way it can always tell your changes from the feed's.

**The rule: the feed may only change what you haven't touched.**

| Case | What happens |
|---|---|
| New item in the feed | It's added. Assignments show by due date until you drag one; from then on a new one goes at the end |
| The feed changed an item you never touched | The change shows |
| You changed an item, then the feed changed it too | What you changed stays yours; everything else follows the feed. A new room shows even if you renamed the class |
| You changed it back to what the feed says | It counts as untouched again |
| You made it yourself | An import never touches it |
| You deleted it, the feed still has it | It stays deleted, also if the feed drops it and brings it back |
| The feed dropped an item you never touched | It's removed. If the feed brings it back, it returns to its old place in your order (at the end if you hadn't dragged anything when it left) |
| The feed dropped an item you changed or completed | It stays, with your changes |
| The feed dropped an assignment or exam that's in your plan | It stays while it's in your plan |
| You changed it while offline, and the feed dropped it before that change arrived | It comes back, with your change |
| You undid something an import brought, in History | It counts as deleted by you: it stays away |
| You restored something, in History | It stays, also if the feed doesn't have it. If the feed has it, it follows the feed as before |
| You erased something for good | It never comes back, also if the feed still has it |
| You renamed a class | It counts as your change to each imported assignment and exam in it: they keep your name, and stay even if the feed drops them |
| The same import twice | Nothing changes the second time |
| An empty list | Refused. Nothing changes |
| Unreadable, or with one bad item, or with the same id twice | All of it is refused. Nothing changes |
| It would remove more than three items, and more than it brings | Refused as probably cut off. Send it again with `?force=true` if it's right, for example at the start of a new semester |

**Known limit:** a rename covers the work you have. New work a source brings later still arrives under the source's own class name; rename again to join it.

## Sources

A script signs its requests with a key made in Settings > Sign-in and devices, as `Authorization: Bearer sd_...`. It belongs to one person, can only send, and can be removed at any time.

`POST /api/ingest/{kind}?source=name` says who is sending. Each source has a memory of its own, so the table above is about that source's items only: one can't remove or change another's, and the "empty list" and "cut off" checks count only its own.

- A name is up to 32 of `a-z`, `0-9` and `-`, not starting with `-`. Without one it's `import`.
- The server puts the name in front of every id (`canvas:123`), and of an event's `calendarId`, so a source sends its own calendar ids. `import`'s ids stay as they are.
- `cal-personal` is your own calendar: an event of any source may name it, and no import removes it.
- An id another source already holds is refused (only possible with a `:` in an `import` id).
- The answer is `{"imported", "count", "added", "removed"}`.
- Usage has no sources: the newest numbers win.

Details:

- Some fields only make sense together, so changing one makes the group yours: start, end and all-day; done and when it was done.
- Your own order alone doesn't count as changing an item. Otherwise one drag would keep every old assignment forever.
- The feed's own order is never used. The first drag makes the order yours for good.
- A calendar stays while an event you still have is on it.
- Claude usage isn't yours to edit, so the newest numbers simply replace the old.
- Nothing is made up: a new database has only your `cal-personal` calendar and no usage.
- Your version hides the feed's. If you moved a class and it then really moves, you keep seeing your time.

The code is `merge` in `api/app.py`; each row above has a test in `api/test_app.py`.
