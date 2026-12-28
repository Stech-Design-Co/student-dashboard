// npm test: the planner, the email groups and the weeks.
import { test } from 'node:test'
import assert from 'node:assert/strict'
process.env.TZ = 'America/New_York'
const { makeSnapshot } = await import('../src/data/mock/fixtures.ts')
const { withState } = await import('../src/data/mock/states.ts')
const { applyMutation } = await import('../src/data/reduce.ts')
const { byWeek, dayKey, fmtMinutes, mailView, planDay, planEnd, plannedFor, planView: view, visitOf, wakeTimes } = await import('../src/data/plan.ts')
const { pastPlan } = await import('../src/data/mock/past.ts')
const { MAIL } = await import('../src/data/mock/mail.ts')
const { arrange, keepOrder } = await import('../src/data/derive.ts')
const { isMutation } = await import('../src/data/log.ts')
const { describe } = await import('../src/data/refused.ts')

const NOW = new Date(2026, 10, 4, 10, 30), at = NOW.toISOString()
/** The settings as they start out, unless a test says otherwise. */
const RULES = { planDayStart: 3, planUnfinished: 'roll', planPastDue: 'clear' }
const planView = (s, now, rules) => view(s, now, { ...RULES, ...rules })
const day = n => dayKey(NOW, n), later = n => new Date(2026, 10, 4 + n, 9)
let n = 0
const run = (s, ...ms) => ms.reduce((x, m) => { const full = { mid: `m${n++}`, at, ...m }; assert.ok(isMutation(full), JSON.stringify(m)); assert.ok(describe(full, x)); return applyMutation(x, full) }, s)
const put = (ref, before = null, d = 0) => ({ type: 'plan.put', ref, day: day(d), before })
const refs = l => l.map(x => x.ref)
const bare = () => ({ ...makeSnapshot(NOW), plan: [] })

test('my order: put before another, at the end, and moved around', () => {
  const s = run(bare(), put('todo:td-1'), put('assignment:as-3'), put('exam:ex-1', 'assignment:as-3'))
  assert.deepEqual(refs(planView(s, NOW).today), ['todo:td-1', 'exam:ex-1', 'assignment:as-3'])
  assert.deepEqual(refs(planView(run(s, put('assignment:as-3', 'todo:td-1')), NOW).today), ['assignment:as-3', 'todo:td-1', 'exam:ex-1'])
})

test('unfinished comes back the next day, in order, and again after a week away; moving it makes it today’s', () => {
  const s = run(bare(), put('todo:td-1'), put('assignment:as-3'), put('todo:td-2', null, 1))
  assert.deepEqual(planView(s, later(1)).today.map(x => [x.ref, x.daysLeft]), [['todo:td-1', 1], ['assignment:as-3', 1], ['todo:td-2', 0]])
  assert.equal(planView(s, later(7), { planPastDue: 'roll' }).today.length, 3)
  assert.deepEqual(refs(planView(s, later(7)).today), ['todo:td-1', 'todo:td-2']) // the essay was due meanwhile
  const moved = applyMutation(s, { mid: 'x', at, type: 'plan.put', ref: 'assignment:as-3', day: day(1), before: 'todo:td-1' })
  assert.deepEqual(planView(moved, later(1)).today.map(x => [x.ref, x.daysLeft]), [['assignment:as-3', 0], ['todo:td-1', 1], ['todo:td-2', 0]])
})

test('done today stays in sight today only; reopening puts it back in its place; the length survives', () => {
  const s = run(bare(), put('todo:td-1'), { type: 'plan.length', ref: 'todo:td-1', minutes: 45 }, put('todo:td-2'), { type: 'todo.setStatus', targetId: 'td-1', status: 'completed' })
  assert.deepEqual([refs(planView(s, NOW).today), refs(planView(s, NOW).done)], [['todo:td-2'], ['todo:td-1']])
  assert.deepEqual([planView(s, later(1)).done, planView(s, later(1)).pick.some(t => t.ref === 'todo:td-1')], [[], false])
  const back = planView(run(s, { type: 'todo.setStatus', targetId: 'td-1', status: 'todo' }, put('todo:td-1', 'todo:td-2', 1)), NOW)
  assert.deepEqual([refs(back.today), back.later[0].minutes], [['todo:td-2'], 45])
})

test('ticking an exam means studied: the exam stays open, and can be picked again tomorrow; one that is over leaves', () => {
  const s = run(bare(), put('exam:ex-1'), { type: 'plan.setDone', ref: 'exam:ex-1', done: true })
  assert.equal(s.exams.find(e => e.id === 'ex-1').status, 'todo')
  assert.deepEqual([refs(planView(s, NOW).done), planView(s, NOW).pick.some(t => t.ref === 'exam:ex-1')], [['exam:ex-1'], false])
  assert.ok(planView(s, later(1)).pick.some(t => t.ref === 'exam:ex-1'))
  const again = applyMutation(s, { mid: 'y', at, type: 'plan.put', ref: 'exam:ex-1', day: day(1), before: null })
  assert.deepEqual(refs(planView(again, later(1)).today), ['exam:ex-1'])
  const v = planView(again, later(5)); assert.ok(!refs(v.today).includes('exam:ex-1') && !refs(v.pick).includes('exam:ex-1'))
})

test('a planned thing that no longer exists is left out, never an error; everything open is in exactly one list', () => {
  const s = run(makeSnapshot(NOW), put('assignment:gone'), put('todo:td-3', 'assignment:gone')), v = planView(s, NOW)
  const all = refs([...v.today, ...v.later, ...v.pick]).sort()
  assert.equal(new Set(all).size, all.length)
  assert.deepEqual(all, [...s.assignments.map(a => `assignment:${a.id}`), ...s.exams.map(e => `exam:${e.id}`), ...s.todos.filter(t => t.status === 'todo').map(t => `todo:${t.id}`)].sort())
})

test('days are calendar days, over both clock changes', () => {
  assert.equal(dayKey(new Date(2026, 9, 31, 23, 30), 1), '2026-11-01'); assert.equal(dayKey(new Date(2026, 10, 1, 0, 30), 1), '2026-11-02'); assert.equal(dayKey(new Date(2027, 2, 13, 23, 59), 1), '2027-03-14')
  assert.deepEqual([45, 60, 90, 120].map(fmtMinutes), ['45 min', '1 h', '1 h 30', '2 h'])
})

test('mails: soonest first, news apart, snoozed until the time comes, done last', () => {
  const s = makeSnapshot(NOW), ids = l => l.map(e => e.id)
  assert.deepEqual([ids(mailView(s.emails, NOW).needs), ids(mailView(s.emails, NOW).news)], [['m3', 'm6', 'm4', 'm5'], ['m1', 'm2']])
  const z = run(s, { type: 'email.snooze', targetId: 'm3', until: later(1).toISOString() }, { type: 'email.setStatus', targetId: 'm6', status: 'completed' })
  assert.deepEqual([ids(mailView(z.emails, NOW).needs), ids(mailView(z.emails, NOW).snoozed), ids(mailView(z.emails, NOW).done)], [['m4', 'm5'], ['m3'], ['m6']])
  assert.deepEqual(ids(mailView(z.emails, new Date(later(1).getTime() + 1000)).needs), ['m3', 'm4', 'm5'])
  assert.deepEqual(ids(mailView(run(z, { type: 'email.snooze', targetId: 'm3', until: null }).emails, NOW).needs), ['m3', 'm4', 'm5'])
})

test('weeks: past due first, then this week, next week and dates; each assignment once', () => {
  const s = withState(makeSnapshot(NOW), 'heavy'), g = byWeek(s.assignments, NOW, 1)
  assert.deepEqual([s.assignments.length, s.exams.length, s.events.length, new Set(s.assignments.map(a => a.course)).size], [80, 12, 400, 5])
  assert.equal(g[0].name, 'Past due'); assert.ok(g[0].items.every(a => a.status === 'todo'))
  assert.equal(g.flatMap(x => x.items).length, 80)
  assert.ok(g.some(x => x.name === 'This week') && g.some(x => x.name === 'Next week'))
  const sun = { dueAt: new Date(2026, 10, 8, 12).toISOString(), status: 'todo' } // the Sunday after Wednesday Nov 4
  assert.deepEqual([byWeek([sun], NOW, 1)[0].name, byWeek([sun], NOW, 0)[0].name], ['This week', 'Next week'])
})

test('unreadable plan and email changes are not let in', () => {
  for (const m of [put('nope:1'), { ...put('todo:1'), day: 'soon' }, { ...put('todo:1'), before: 3 }, { type: 'plan.length', ref: 'todo:1', minutes: 'x' }, { type: 'plan.setDone', ref: 'todo:1' }, { type: 'email.snooze', targetId: 'm1', until: 'x' }]) assert.ok(!isMutation({ mid: 'a', at, ...m }), JSON.stringify(m))
})

test('an exam studied ahead of its day can be planned again on that day', () => {
  const s = run(bare(), put('exam:ex-1', null, 1), { type: 'plan.setDone', ref: 'exam:ex-1', done: true })
  assert.deepEqual(refs(planView(run(s, put('exam:ex-1', null, 1)), later(1)).today), ['exam:ex-1'])
})

test('snooze: never past a deadline that is still ahead, and no two choices that are the same', () => {
  const names = (due, now = NOW) => wakeTimes({ dueAt: due && due.toISOString() }, now).map(x => x[0]), h = n => new Date(NOW.getTime() + n * 3_600_000)
  assert.deepEqual([names(null), names(h(1)), names(h(5)), names(h(48)), names(h(-1))], [['In 3 hours', 'Tomorrow', 'Next week'], [], ['In 3 hours'], ['In 3 hours', 'Tomorrow'], ['In 3 hours', 'Tomorrow', 'Next week']])
  assert.deepEqual(names(null, new Date(2026, 10, 8, 12)), ['In 3 hours', 'Tomorrow']) // a Sunday
})

test('exams and mail: your order holds, new ones go where they belong, and the list’s own order is not kept', () => {
  const l = [...'abcd'].map(id => ({ id })), order = (...ids) => arrange(l, ids).map(x => x.id).join('')
  assert.equal(order(), 'abcd'); assert.equal(order('d', 'a', 'b', 'c'), 'dabc')
  assert.equal(order('c', 'b'), 'acdb'); assert.equal(order('gone', 'b', 'a', 'd', 'c'), 'badc')
  assert.deepEqual(keepOrder(l, ['a', 'b', 'c', 'd']), []); assert.deepEqual(keepOrder(l, ['b', 'a', 'c', 'd']), ['b', 'a', 'c', 'd'])
})

test('an assignment ticked in the plan stays open in its own list; ticked in its own list it is done in both', () => {
  const s = run(bare(), put('assignment:as-3'), { type: 'plan.setDone', ref: 'assignment:as-3', done: true })
  assert.deepEqual([refs(planView(s, NOW).done), s.assignments.find(a => a.id === 'as-3').status], [['assignment:as-3'], 'todo'])
  assert.deepEqual(refs(planView(run(s, { type: 'plan.setDone', ref: 'assignment:as-3', done: false }), NOW).today), ['assignment:as-3'])
  assert.ok(planView(s, later(1)).pick.some(t => t.ref === 'assignment:as-3'))
  assert.deepEqual(refs(planView(run(bare(), put('assignment:as-3'), { type: 'assignment.setStatus', targetId: 'as-3', status: 'completed' }), NOW).done), ['assignment:as-3'])
})

test('your own name for something in the plan: the thing keeps its own, it survives a move, and null gives it back; a to-do is renamed itself', () => {
  const s = run(bare(), put('exam:ex-1'), { type: 'plan.rename', ref: 'exam:ex-1', title: 'Chapter 4' }, put('todo:td-1'), put('exam:ex-1', null, 1)), first = l => l.find(x => x.ref === 'exam:ex-1').name
  assert.equal(first(planView(s, NOW).later), 'Chapter 4'); assert.notEqual(s.exams.find(e => e.id === 'ex-1').title, 'Chapter 4')
  assert.equal(first(planView(run(s, { type: 'plan.rename', ref: 'exam:ex-1', title: null }), NOW).later), null)
  assert.equal(run(s, { type: 'todo.rename', targetId: 'td-1', text: 'New' }).todos.find(x => x.id === 'td-1').text, 'New')
  for (const m of [{ type: 'todo.rename', targetId: 'td-1', text: ' ' }, { type: 'plan.rename', ref: 'exam:ex-1' }]) assert.ok(!isMutation({ mid: 'z', at, ...m }))
})

test('an email in the plan: named by what it needs, else a reply; planned like the rest, done with the email, and never offered by itself', () => {
  const s = run(bare(), put('email:m3'), put('email:gone')), v = planView(s, NOW)
  assert.deepEqual([refs(v.today), v.today[0].title, v.pick.some(t => t.kind === 'email')], [['email:m3'], 'Send Priya the lab data', false])
  assert.equal(planView(run(bare(), put('email:m1')), NOW).today[0].title, 'Reply to Dr. Okafor') // only news
  assert.deepEqual(refs(planView(run(s, { type: 'email.setStatus', targetId: 'm3', status: 'completed' }), NOW).done), ['email:m3'])
  assert.deepEqual(refs(planView(run(s, { type: 'email.snooze', targetId: 'm3', until: later(2).toISOString() }), NOW).today), ['email:m3'])
})

test('sample data: a past day reads like a plan, none before History, and every email has its text', () => {
  const evening = n => new Date(2026, 10, 4 - n, 23, 59), of = n => { const { plan } = pastPlan(NOW, evening(n)); return planView({ ...bare(), ...plan }, evening(n)) }
  assert.deepEqual([refs(of(1).today), refs(of(1).done).sort()], [['todo:td-1'], ['assignment:as-1', 'assignment:as-3', 'todo:td-5']])
  assert.deepEqual([refs(of(2).today), refs(of(3).done)], [['todo:td-5'], ['todo:td-7']])
  assert.equal(pastPlan(NOW, evening(4)).plan, null)
  assert.ok(bare().emails.every(e => MAIL[e.id].text.replace(/\s+/g, ' ').startsWith(e.preview) && e.draft === !!MAIL[e.id].draft))
})

test('until the hour a day begins it is still the day before: to the minute', () => {
  const on = (h, m, start) => planDay(new Date(2026, 10, 4, h, m), start)
  assert.deepEqual([[23, 59], [0, 30], [2, 59], [3, 1]].map(([h, m]) => on(h, m, 3)), ['2026-11-04', '2026-11-03', '2026-11-03', '2026-11-04'])
  assert.deepEqual([on(1, 59, 2), on(2, 0, 2), on(0, 0, 0), planDay(new Date(2026, 10, 1, 1), 3, 1)], ['2026-11-03', '2026-11-04', '2026-11-04', '2026-11-01'])
  assert.equal(planEnd('2026-11-04', 3).getTime(), new Date(2026, 10, 5, 2, 59, 59, 999).getTime())
})

test('clock changes and other time zones neither skip a plan day nor repeat one', () => {
  const home = process.env.TZ
  // Also places whose clocks change at midnight, by half an hour, or south of the equator.
  for (const zone of ['America/New_York', 'Europe/London', 'America/Santiago', 'America/Havana', 'Australia/Lord_Howe', 'Asia/Kolkata']) {
    process.env.TZ = zone
    for (const start of [0, 2, 3]) {
      let before = planDay(new Date(Date.UTC(2027, 0, 1)), start), days = 0
      for (let t = Date.UTC(2027, 0, 1); t < Date.UTC(2028, 0, 1); t += 15 * 60_000) {
        const day = planDay(new Date(t), start)
        if (day === before) continue
        assert.equal((Date.parse(day) - Date.parse(before)) / 86_400_000, 1, `${zone}, ${start}: ${before} to ${day}`)
        assert.deepEqual([planDay(planEnd(before, start), start), planDay(new Date(planEnd(before, start).getTime() + 1), start)], [before, day], `${zone}, ${start}: the end of ${before}`)
        before = day; days++
      }
      assert.ok(days >= 364, `${zone}, ${start}: ${days}`)
    }
  }
  process.env.TZ = home
})

test('a trip: what was planned stays in sight wherever you are', () => {
  const home = process.env.TZ
  const s = run(bare(), put('todo:td-1'), put('todo:td-2', null, 1)), moment = new Date(2026, 10, 4, 4) // 4 AM in New York
  for (const zone of ['America/Los_Angeles', 'Asia/Tokyo', 'Pacific/Honolulu']) {
    process.env.TZ = zone
    const v = planView(s, moment)
    assert.deepEqual(refs([...v.today, ...v.later]).sort(), ['todo:td-1', 'todo:td-2'], zone)
  }
  process.env.TZ = home
})

test('ticked at 1 AM belongs to the evening before, and what is added then is that day’s', () => {
  const night = new Date(2026, 10, 5, 1), s = run(bare(), put('todo:td-1'), put('todo:td-2'))
  const ticked = applyMutation(s, { mid: 'n1', at: night.toISOString(), type: 'todo.setStatus', targetId: 'td-1', status: 'completed' })
  assert.deepEqual([refs(planView(ticked, night).done), refs(planView(ticked, night).today)], [['todo:td-1'], ['todo:td-2']])
  assert.deepEqual(refs(planView(ticked, new Date(2026, 10, 5, 3, 1)).done), [])
  assert.deepEqual(refs(planView(ticked, night, { planDayStart: 0 }).done), ['todo:td-1'])
  assert.deepEqual(refs(planView(ticked, later(1), { planDayStart: 0 }).done), ['todo:td-1']) // ticked that day, if days begin at midnight
  assert.deepEqual(refs(planView(ticked, later(1)).done), [])
})

// One of each kind, planned yesterday: past due (dated before today's plan began), due later, and a to-do, which has no date.
const rolling = () => {
  const s = bare(), past = new Date(2026, 10, 3, 23, 59).toISOString(), ahead = new Date(2026, 10, 9, 12).toISOString()
  const moved = { ...s, assignments: s.assignments.map(a => (a.id === 'as-1' ? { ...a, dueAt: past } : a.id === 'as-2' ? { ...a, dueAt: ahead } : a)),
    exams: s.exams.map(e => (e.id === 'ex-1' ? { ...e, startsAt: past, endsAt: ahead } : e.id === 'ex-2' ? { ...e, startsAt: ahead, endsAt: ahead } : e)),
    emails: s.emails.map(e => (e.id === 'm3' ? { ...e, dueAt: past } : e.id === 'm4' ? { ...e, dueAt: ahead } : e)) }
  return run(moved, ...['assignment:as-1', 'assignment:as-2', 'exam:ex-1', 'exam:ex-2', 'email:m3', 'email:m4', 'todo:td-1'].map(r => put(r, null, -1)))
}
const DUE_PAST = ['assignment:as-1', 'email:m3', 'exam:ex-1'], AHEAD = ['assignment:as-2', 'email:m4', 'exam:ex-2', 'todo:td-1']

test('what moves on to the next day: each setting, for assignment, exam, to-do and email', () => {
  const s = rolling()
  for (const planUnfinished of ['roll', 'clear']) for (const planPastDue of ['roll', 'clear']) {
    const v = planView(s, NOW, { planUnfinished, planPastDue }), how = `${planUnfinished}, past due ${planPastDue}`
    const stays = [...(planPastDue === 'roll' ? DUE_PAST : []), ...(planUnfinished === 'roll' ? AHEAD : [])].sort()
    const goes = [...DUE_PAST, ...AHEAD].filter(r => !stays.includes(r)).sort()
    assert.deepEqual(refs(v.today).sort(), stays, how)
    assert.deepEqual(refs(v.pick.filter(t => t.was === 1)).sort(), goes, how) // in Pick from, “was planned for yesterday”
    assert.ok(refs(v.pick).every(r => !stays.includes(r)) && v.pick.every(t => t.kind !== 'email' || t.was), how)
    assert.equal(s.plan.length, 7) // the stored plan is not touched
  }
})

test('put on today’s plan by hand it stays, past due or not; planned for tomorrow counts as by hand', () => {
  const clear = { planUnfinished: 'clear' }, s = rolling()
  const again = run(s, ...DUE_PAST.map(r => put(r)))
  assert.deepEqual(refs(planView(again, NOW, clear).today).sort(), DUE_PAST)
  const eve = run(s, put('assignment:as-1'))
  assert.deepEqual(refs(planView(run({ ...eve, plan: [] }, put('assignment:as-1', null, 1)), later(1), clear).today), ['assignment:as-1'])
})

test('past due is dated before today’s plan began: at 1 AM that day has not ended yet', () => {
  const due = (h) => run({ ...bare(), assignments: bare().assignments.map(a => ({ ...a, dueAt: new Date(2026, 10, 4, h).toISOString() })) }, put('assignment:as-1', null, -1))
  assert.deepEqual(refs(planView(due(1), NOW).today), []) // 1 AM today was still yesterday
  assert.deepEqual(refs(planView(due(4), NOW).today), ['assignment:as-1'])
  assert.deepEqual(refs(planView(due(1), NOW, { planDayStart: 0 }).today), ['assignment:as-1'])
})

test('an exam that is over leaves by itself, whatever rolls over; what was cleared and then ticked in its own list is done today', () => {
  const s = run(bare(), put('exam:ex-1', null, -1), put('todo:td-1', null, -1))
  const over = planView(s, later(5), { planPastDue: 'roll' })
  assert.ok(!refs([...over.today, ...over.pick]).includes('exam:ex-1'))
  const ticked = run(s, { type: 'todo.setStatus', targetId: 'td-1', status: 'completed' })
  assert.deepEqual(refs(planView(ticked, NOW, { planUnfinished: 'clear' }).done), ['todo:td-1'])
})

test('the button on Assignments says what the plan shows', () => {
  const s = run(rolling(), put('assignment:as-3', null, 1))
  assert.deepEqual([...plannedFor(s, NOW, RULES)].filter(([r]) => r.startsWith('assignment:')).sort(), [['assignment:as-2', 'today'], ['assignment:as-3', 'tomorrow']])
  assert.equal(plannedFor(s, NOW, { ...RULES, planPastDue: 'roll' }).get('assignment:as-1'), 'today')
})

test('the first visit of a plan day says it in words, and the whole visit long; a second device gets the mark', () => {
  let server = '2026-11-03' // planSeen, as the server has it
  const look = (visit, today) => {
    const got = visitOf(visit, server, today)
    if (server === null || server < today) server = today // what the hook writes
    return got
  }
  const laptop = look(null, '2026-11-04')
  assert.equal(laptop.first, true)
  assert.equal(look(null, '2026-11-04').first, false) // the phone, a minute later
  assert.equal(look(laptop, '2026-11-04').first, true) // the laptop again, though planSeen says today by now
  assert.equal(look(laptop, '2026-11-05').first, true) // left open overnight: a new day
  assert.equal(look(look(null, '2026-11-05'), '2026-11-05').first, false) // loaded again: the next visit
  assert.deepEqual([look(laptop, '2026-11-03').day, look(null, '2026-11-04').first], ['2026-11-04', false]) // flown west: nothing repeats
  assert.equal(visitOf(null, null, '2026-11-04').first, true) // never seen yet
})
