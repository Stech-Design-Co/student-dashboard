# What an import may change

An import is a feed (calendar, assignments) sending its newest list to the API. The app keeps two things apart: what the feed last said, and what you see. That way it can always tell your changes from the feed's.

**The rule: the feed may only change what you haven't touched.**

| Case | What happens |
|---|---|
| New item in the feed | It's added. If you've put the list in your own order, it goes at the end |
| The feed changed an item you never touched | The change shows |
| You changed an item, then the feed changed it too | What you changed stays yours; everything else follows the feed. A new room shows even if you renamed the class |
| You changed it back to what the feed says | It counts as untouched again |
| You made it yourself | An import never touches it |
| You deleted it, the feed still has it | It stays deleted, also if the feed drops it and brings it back |
| The feed dropped an item you never touched | It's removed. If the feed brings it back, it returns to its old place |
| The feed dropped an item you changed or completed | It stays, with your changes |
| The feed dropped an assignment or exam that's in your plan | It stays while it's in your plan |
| You changed it while offline, and the feed dropped it before that change arrived | It comes back, with your change |
| The same import twice | Nothing changes the second time |
| An empty list | Refused. Nothing changes |
| Unreadable, or with one bad item, or with the same id twice | All of it is refused. Nothing changes |
| It would remove more than three items, and more than it brings | Refused as probably cut off. Send it again with `?force=true` if it's right, for example at the start of a new semester |

Details:

- Some fields only make sense together, so changing one makes the group yours: start, end and all-day; done and when it was done.
- Your own order alone doesn't count as changing an item. Otherwise one drag would keep every old assignment forever.
- A calendar stays while an event you still have is on it.
- Claude usage isn't yours to edit, so the newest numbers simply replace the old.
- A data file from before this rule doesn't say what came from the feed: everything in it counts as yours, and something you had deleted comes back with the first import.
- Your version hides the feed's. If you moved a class and it then really moves, you keep seeing your time.

The code is `merge` in `api/app.py`; each row above has a test in `api/test_app.py`.
