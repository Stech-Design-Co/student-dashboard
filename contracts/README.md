# Data contract

JSON Schema draft 2020-12. Every schema has an `$id` under `https://dashboard.example/` and cross-references
`common.schema.json` by that id. `web/scripts/contracts-check.mjs` validates `examples/` and the live mock
fixtures; run `npm run contracts:check` from `web/`. `web/src/data/types.ts` mirrors these by hand.

## Types

| Type | Fields |
|---|---|
| Assignment | `id`, `title`, `course`, `dueAt`, `status`, `completedAt` (null when open), `sortOrder`, `source`, `url?` |
| Exam | `id`, `title`, `course`, `startsAt`, `endsAt`, `location` (nullable), `status`, `completedAt`, `source` |
| Calendar | `id`, `name`, `color` (`#rrggbb`), `source` |
| CalendarEvent | `id`, `title`, `startsAt`, `endsAt`, `allDay`, `calendarId` (must reference a `Snapshot.calendars` id), `notes?` (string or null), `series?` (the id that the meetings of one repeating event share, or null), `kind` (`class`/`personal`/`other`), `source` |
| Todo | `id`, `text`, `status`, `completedAt`, `sortOrder`, `createdAt`, `source` |
| Email | `id`, `from`, `subject`, `receivedAt`, `need` (what it asks of you; null when it's only news), `dueAt` (nullable), `status`, `completedAt`, `snoozedUntil` (nullable), `source`; and, only as the server sends it, `preview?` (the start of its text, up to 200 characters), `summary?` (up to 300, by an agent), `draft?` (is there one) |
| MailText | `GET /api/emails/{id}`, fetched when an email is opened: `text`, `summary`, `draft`, `draftBy` (each null when there is none), `attachments` (names) |
| PastPlan | `GET /api/plan?until=`: `since` (when History begins; null without any) and `plan`: the `plan`, `assignments`, `exams`, `todos` and `emails` as they stood at that moment, only what was planned; null before `since` |
| PlanItem | `ref` (`assignment:<id>`, `exam:<id>`, `todo:<id>` or `email:<id>`), `day` (local `YYYY-MM-DD`), `title?` (what you call it in your plan; null or missing: its own name), `minutes` (rough length or null), `doneAt` (this piece of work is done; the assignment or exam itself is untouched; a to-do or email is marked done itself instead) |
| Usage | `windows` (empty when nothing is connected, otherwise exactly one `five_hour` and one `seven_day`, each `percentUsed` 0–100 and `resetsAt`, null while no window is running), `updatedAt`, `source` |
| Profile | `name` (up to 24), `school` (up to 80), `timeZone` (IANA, such as `America/New_York`); each null until set. Not part of the Snapshot: `GET`/`PATCH /api/profile` |
| Snapshot | `generatedAt`, `assignments`, `exams`, `calendars`, `events`, `todos`, `emails`, `plan`, `usage`, `classes` (names you keep yourself, with or without work; the server always sends it) |

All timestamps are ISO 8601 with offset. `status` is `todo` or `completed`. `source` is where the record came
from: `mock`, `canvas`, `manual`, `icloud`, `hermes`, `ribbon`, `claude`.

## Mutations

The UI never edits records. Each user action appends a `Mutation` (`mid` uuid, `at` timestamp, `type`, payload)
to a log; the snapshot shown is the base snapshot folded through the log with `applyMutation`. A backend drains
the log via `DataSource.pending()` and applies the same semantics:

| type | payload | effect |
|---|---|---|
| `assignment.setStatus`, `exam.setStatus`, `todo.setStatus` | `targetId`, `status` | sets status; `completedAt = at` when completed, `null` when reopened |
| `assignment.add`, `exam.add` | `assignment` or `exam` (client id, `source: manual`; `title` and `course` not empty) | appends it as sent; duplicate id ignored. Also how a delete is undone |
| `assignment.update`, `exam.update` | `targetId`, `patch` (assignment: `title?`, `course?`, `dueAt?`, `url?`; exam: `title?`, `course?`, `startsAt?`, `endsAt?`, `location?`; at least one key, `title` and `course` not empty) | merges the patch; `url: null` and `location: null` clear; unknown `targetId` ignored |
| `assignment.delete`, `exam.delete` | `targetId` | removes it; unknown `targetId` ignored |
| `assignment.reorder`, `todo.reorder` | `ids` (open items in new order) | `sortOrder = index` for those ids |
| `todo.add` | `todo` (client id, `source: manual`) | appends; `sortOrder = max + 1`; duplicate id ignored |
| `todo.delete` | `targetId` | removes the to-do; its place in the plan stays, so adding it again (Undo) brings both back; unknown `targetId` ignored |
| `class.add` | `name` (up to 80, not blank) | keeps the class in the list; one already there is ignored |
| `class.rename` | `from`, `to` (up to 80, not blank) | every assignment and exam of `from` is now of `to`, and so is the list entry; onto an existing name the two become one; unknown `from` ignored |
| `class.remove` | `name` | takes it out of the list; work keeps its class |
| `event.add` | `event` (client id from `uid()`, `source: manual`, `calendarId` of an existing calendar) | appends; duplicate id ignored |
| `event.update` | `targetId`, `patch` (`title?`, `startsAt?`, `endsAt?`, `allDay?`, `calendarId?`, `notes?`, `series?`; at least one key) | merges the patch into the event (any event, mock or manual); `undefined` keys are skipped, `notes: null` clears; unknown `targetId` ignored |
| `event.delete` | `targetId` | removes the event; unknown `targetId` ignored |
| `event.addMany` | `events` (1 to 400) | as `event.add` for each. The meetings of a repeating event share a `series` id |
| `event.updateMany` | `changes`: 1 to 400 of `targetId` and `patch` | as `event.update` for each |
| `event.deleteMany` | `ids` (1 to 400) | as `event.delete` for each |
| `calendar.add` | `calendar` (client id, `source: manual`) | appends; duplicate id ignored |
| `calendar.update` | `targetId`, `patch` (`name?`, `color?`) | merges; unknown `targetId` ignored |
| `calendar.delete` | `targetId`, `events` (`delete` or `move`) | removes it, and its events too or puts them on `cal-personal`, which itself can't be deleted |
| `plan.put` | `ref`, `day`, `before` (a ref or null) | plans it, or moves it, right before `before`; at the end when that isn't in the plan. Keeps its length and title and clears `doneAt`: planning it again means there's more to do |
| `plan.remove`, `plan.length`, `plan.rename`, `plan.setDone` | `ref`, and `minutes`, `title` or `done` | takes it out, sets its rough length, names it (null: its own name again), marks today's piece of it as done |
| `todo.rename` | `targetId`, `text` | changes the text |
| `email.setStatus`, `email.snooze` | `targetId`, and `status` or `until` (null brings it back) | nothing is ever sent to a mailbox |

**Duplicating an event is UI-side, not a mutation:** the UI dispatches `event.add` with a copy of the event (new `uid()` id, same times, title unchanged, `source: manual`).

**An event of yours never stands without a calendar:** if its calendar was deleted meanwhile, the API puts it on `cal-personal`.

The API keeps what each mutation changed, old and new, so all of them can be undone (`api/README.md`, "History"). A new type needs nothing for that: a test checks that every type leaves its mark.

Examples: `examples/mutation-event-add.json`, `mutation-event-update.json`, `mutation-event-delete.json`, `mutation-assignment-add.json`, `mutation-assignment-update.json`, `mutation-exam-add.json`, `mutation-exam-update.json`, `mutation-todo-delete.json`, `mutation-class-add.json`, `mutation-class-rename.json`, `mutation-class-remove.json`, `mutation-event-addMany.json`, `mutation-event-updateMany.json`, `mutation-event-deleteMany.json`, `mutation-calendar-add.json`, `mutation-calendar-update.json`, `mutation-calendar-delete.json` (the checker maps `mutation-*.json` to the mutation schema).

## Display rules (implemented in `web/src/data/derive.ts`)

- Due color by calendar-day difference `d` (local): `d ≤ 2` red, `≤ 4` yellow, `≤ 6` green, `≥ 7` gray; overdue red. Exams use `startsAt`.
- Due tag: `${d}d`, overdue `-${d}d`, capped at 99.
- Usage color (defaults; adjustable in Settings): `≥ 80` used red `#C24944`, `≥ 60` yellow `#FBB315`, else blue `#257DE0` (Claude app colors).
- Reset text: same day → `resets in Nh`/`Nm`; within 7 days → `resets Fri`; else `resets Nov 14`.
- Done lists sort by `completedAt` desc; open lists by `sortOrder` asc.
- Plan (`web/src/data/plan.ts`): the order of `plan` is your order, over all days. `day` is a plan day, which begins at the hour in `planDayStart` (0, 2 or 3; 3 when unset): until then `planDay` gives the date before. Due dates, the calendar and exams keep the real date. What was ticked belongs to the plan day of its time.
  - What was planned for an earlier day and isn't done: past due (dated before the current plan day began) follows `planPastDue` (`clear` to start with), everything else `planUnfinished` (`roll` to start with). `roll` shows it today. `clear` leaves it out, and it is offered to pick again, an email too. An exam that is over always leaves. Planned for today or later by hand, anything stays.
  - The rule is applied as the plan is read. The stored `plan` isn't changed, so another setting shows at once, past days included.
  - `planSeen` (preference, `YYYY-MM-DD`): the last plan day some device has shown. The first visit of a day is the one that finds it older (`useFirstVisit`).
- Calendar: an assignment draws as a 1-hour block starting at the top of the hour containing `dueAt`.

## Calendars and all-day events

- Every event belongs to exactly one `Calendar` (`calendarId`). `contracts-check` fails if any fixture or example event references a calendar that is not in `Snapshot.calendars`.
- Hiding a calendar is a UI preference (`hiddenCalendars` in `sd.ui.v2`), not data. `calendarItems(snapshot, now, hidden?)` drops events of hidden calendars; `hidden.assignments` / `hidden.exams` drop those kinds. The `useCalendarItems()` hook applies the stored prefs.
- **All-day convention:** `allDay: true`, `startsAt` = local midnight of the first day, `endsAt` = local midnight **after** the last day (end is exclusive). One day: midnight to next midnight. Fall break over two days: day 1 00:00 to day 3 00:00.
- **Multi-day all-day events in `calendarItems`:** one `CalendarItem` per covered day (each midnight to next midnight, `allDay: true`), id `${eventId}#${i}`; a single-day one keeps `id = eventId`. `CalendarItem.eventId` is always the real event id (use it for edit/delete/duplicate); `calendarId`/`color` are null for assignments and exams.
- Timed events may cross midnight (`Late study session`, 23:00 to 00:30); they stay one item and the UI clips them per day.

`typed.json` isn't a schema: it lists dates and times as people type them, and what both the web app (`Fields/parse.ts`) and the API (`typed.py`) must make of them. Both test against it.
