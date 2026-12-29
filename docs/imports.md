# Import and export

There are two ways to get a whole list into the dashboard. You can bring in a **spreadsheet** yourself, or you can have a script send the newest list on its own, which is called a **feed** here. Most people will only need the first one.

## Spreadsheets

Your name at the foot of the sidebar > Import and export.

**Export** gives an Excel file with a tab each for assignments, exams, events and to-dos. **Import** takes that file back, any other `.xlsx` or CSV file, or rows you paste. You always see what would change first, and nothing is saved until you say so. The page says what works, with a sample to copy and an empty Excel file to fill in.

![The preview: two new rows, one that looks like something already there, and one whose date can't be read](images/import.png)

| Row | What happens |
|---|---|
| From an export, and you changed something | Those details change, and nothing else |
| From an export, unchanged | Nothing, also if you changed the item in the dashboard since |
| You changed the same detail in both places | It asks |
| Deleted in the dashboard since the export | It asks whether to add it again |
| New, and nothing like it is there | It's added |
| New, but exactly like something you have | Nothing |
| New, and close to something you have: same class, nearly the same name | It asks: update that one, add a new one, or neither |
| A copy of an exported row | It's a new one |
| Something in it can't be read | It's left out, with the reason. The other rows aren't affected |
| Taken out of the file | Nothing. A spreadsheet never deletes |

- **What the file remembers.** A hidden column holds each item's id, and a hidden tab a mark of every cell as it was exported. That is how it knows what you changed. A program that drops the hidden tab still works, but then every cell is compared with what's in the dashboard now, so an old file can bring old values back. The preview says so.
- **Names.** "PHYSICS" and "physics " are the class you have. "Homework 3" and "Homework 4" are never taken for each other. Events with the same name are only compared on the same day.
- **Dates** can be written like `12/28`, `Dec 28` or `2026-12-28`, with a time behind it if you like. `3/4` is March 4. Without a year it's the coming one, or the one that went by in the last 30 days. An assignment without a time is due at 11:59 PM. "Midnight" on an assignment means the end of that day.
- **Repeating events** are for new rows: "Repeats on" (`Mon, Wed` or `MWF`), "Every" (1 or 2 weeks) and "Until". Each meeting becomes an event of its own, at most 400.
- **A class schedule** with days and times but no dates ("MWF, 9:00-9:50") works too: say when classes start and end, above the rows. With a start and an end date in each row, those count. A room goes into the notes.
- **Plain text** can be a table with tabs, commas, `|` or lined-up columns, or a simple list. Dots, numbers and boxes in front of a line go; a ticked box means done.
- **Headings** are recognized in many wordings ("Course", "Due", "Location"). Without headings the columns are guessed from what's in them. You can correct every column. A table with a "Due" column is read as assignments.
- **A calendar you don't have yet** is added along with its events.
- **Undo:** one import is one entry in History, so one undo takes all of it back.
- Limits: 1 MB, 2,000 rows and 100 columns at a time, and 15 seconds to compare them.

The code is `api/sheet.py`; each row above has a test in `api/test_sheet.py`.

What you import counts as your own change, so no feed takes it back.

## Feeds

For whoever writes a script that sends lists, such as a calendar or a course page. A feed sends its newest list to the API. The app keeps two things apart: what the feed last said, and what you see. That way it can always tell your changes from the feed's.

**The rule: a feed may only change what you haven't touched.**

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

### Sending a list

A script signs its requests with a key of the kind "Import", made in Settings > Security > Agents, as `Authorization: Bearer sd_...`. It belongs to one person, can only send, and can be removed at any time.

```bash
curl -X POST "https://my-server.example.ts.net/api/ingest/assignments?source=my-script" \
  -H "Authorization: Bearer sd_..." -H "Content-Type: application/json" -d '[{
    "id": "ps-1", "title": "Problem set 1", "course": "Physics", "dueAt": "2027-01-22T23:59:00-05:00",
    "status": "todo", "completedAt": null, "sortOrder": 0, "source": "manual" }]'
```

The kinds are `assignments`, `exams`, `events`, `calendars` and `usage`. Each takes the whole list every time (`usage` a single object); what is left out counts as dropped. The fields: [contracts](https://github.com/Stech-Design-Co/student-dashboard/blob/main/contracts/README.md), with examples beside it.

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
