# Data contract

JSON Schema draft 2020-12. Every schema has an `$id` under `https://sid.local/dashboard/` and cross-references
`common.schema.json` by that id. `web/scripts/contracts-check.mjs` validates `examples/` and the live mock
fixtures; run `npm run contracts:check` from `web/`. `web/src/data/types.ts` mirrors these by hand.

## Types

| Type | Fields |
|---|---|
| Assignment | `id`, `title`, `course`, `dueAt`, `status`, `completedAt` (null when open), `sortOrder`, `source`, `url?` |
| Exam | `id`, `title`, `course`, `startsAt`, `endsAt`, `location` (nullable), `status`, `completedAt`, `source` |
| CalendarEvent | `id`, `title`, `startsAt`, `endsAt`, `allDay`, `kind` (`class`/`personal`/`other`), `source` |
| Todo | `id`, `text`, `status`, `completedAt`, `sortOrder`, `createdAt`, `source` |
| Usage | `windows` (exactly one `five_hour` and one `seven_day`, each `percentUsed` 0–100 and `resetsAt`), `updatedAt`, `source` |
| Snapshot | `generatedAt` + arrays of the above + `usage` |

All timestamps are ISO 8601 with offset. `status` is `todo` or `completed`. `source` is where the record came
from: `mock`, `canvas`, `manual`, `icloud`, `hermes`, `ribbon`.

## Mutations

The UI never edits records. Each user action appends a `Mutation` (`mid` uuid, `at` timestamp, `type`, payload)
to a log; the snapshot shown is the base snapshot folded through the log with `applyMutation`. A backend drains
the log via `DataSource.pending()` and applies the same semantics:

| type | payload | effect |
|---|---|---|
| `assignment.setStatus`, `exam.setStatus`, `todo.setStatus` | `targetId`, `status` | sets status; `completedAt = at` when completed, `null` when reopened |
| `assignment.reorder`, `todo.reorder` | `ids` (open items in new order) | `sortOrder = index` for those ids |
| `todo.add` | `todo` (client id, `source: manual`) | appends; `sortOrder = max + 1`; duplicate id ignored |

## Display rules (implemented in `web/src/data/derive.ts`)

- Due color by calendar-day difference `d` (local): `d ≤ 2` red, `≤ 4` yellow, `≤ 6` green, `≥ 7` gray; overdue red. Exams use `startsAt`.
- Due tag: `${d}d`, overdue `-${d}d`, capped at 99.
- Usage color (same thresholds as the Ribbon mod): `≥ 85` used red, `≥ 60` yellow, else blue.
- Reset text: same day → `resets in Nh`/`Nm`; within 7 days → `resets Fri`; else `resets Nov 14`.
- Done lists sort by `completedAt` desc; open lists by `sortOrder` asc.
- Calendar: an assignment draws as a 1-hour block starting at the top of the hour containing `dueAt`.
