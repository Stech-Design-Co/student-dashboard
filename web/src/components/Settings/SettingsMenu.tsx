import { version } from '../../../package.json'
import { animate, AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { ALL_THEMES, useSnapshot, useSource, useUi } from '../../data/DataProvider.tsx'
import { getSession } from '../../data/session.ts'
import type { Source } from '../../data/types.ts'
import { hourLabel } from '../Calendar/dates.ts'
import { SelectField } from '../Fields/SelectField.tsx'
import { Segmented } from '../Segmented.tsx'
import { Gear, SECTION_ICONS } from '../icons.tsx'
import { TILES } from '../hiddenIcons.tsx'
import { useMotion, usePillMotion } from '../../motion.ts'
import { PickerPop } from '../Blueprint/AccentPicker.tsx'
import { isHex, remember } from '../Blueprint/accent.ts'
import { PAINT } from '../Liquid/backdrop.ts'
import { ACCENTS, BACKDROPS, BLUEPRINT_ACCENTS, LIQUID_ACCENTS, PANES, PANE_LEVEL_DEFAULT, SURFACES, THEMES, liquidAccentOf, paneCss, surfaceOf } from './themes.ts'
import { ATRIUM, ATRIUM_LAYOUT, DEFAULT_LAYOUT, EMAILS, EMAILS_LAYOUT, LIQUID, LIQUID_LAYOUT, places, sized, type Layout, type Sizes } from '../Panes/layout.ts'
import { CalendarsSection } from './CalendarsSection.tsx'
import { ClassesSection } from './ClassesSection.tsx'
import { EmailsSection } from './EmailsSection.tsx'
import { DOCS, Out, REPO } from './parts.tsx'
import { PlanSection } from './PlanSection.tsx'
import { SignInSection } from './SignInSection.tsx'
import './settings.css'

export type SectionId = 'appearance' | 'profile' | 'signin' | 'classes' | 'calendar' | 'plan' | 'emails' | 'usage' | 'data' | 'about'
const SECTIONS: { id: SectionId; name: string }[] = [
  { id: 'profile', name: 'Profile' },
  { id: 'signin', name: 'Security' },
  { id: 'classes', name: 'Classes' },
  { id: 'calendar', name: 'Calendar' },
  { id: 'plan', name: 'Daily plan' },
  { id: 'emails', name: 'Emails' },
  { id: 'usage', name: 'Claude usage' },
  { id: 'data', name: 'Connected services' },
  { id: 'appearance', name: 'Appearance' },
  { id: 'about', name: 'About' },
]

/** The NN% readout, editable: Enter/blur commits an integer 0-max, Esc reverts, anything else shakes and flashes red. */
function PctField({ value, max, label, onCommit }: { value: number; max: number; label: string; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const box = useRef<HTMLSpanElement>(null)
  const reduce = useReducedMotion()
  const reject = () => {
    const el = box.current
    if (!el) return setDraft(null)
    // The rejected entry stays visible while it pulses red, then the field reverts.
    animate(el, { '--bad': [1, 1, 0] } as never, { duration: 0.7, times: [0, 0.35, 1], ease: 'easeOut' }).then(() => setDraft(null))
    if (!reduce) animate(el, { x: [0, -5, 5, -4, 3, -1, 0] }, { duration: 0.3, ease: 'easeOut' })
  }
  const commit = () => {
    if (draft === null) return
    const t = draft.trim()
    const n = Number(t)
    if (!/^\d+$/.test(t) || n > max) return reject()
    setDraft(null)
    if (n !== value) onCommit(n)
  }
  return (
    <span className="pct" ref={box}>
      <input className="pct-in" type="text" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={4}
        aria-label={`${label} percent`} value={draft ?? String(value)}
        onFocus={e => e.currentTarget.select()}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); commit(); e.currentTarget.select() }
          else if (e.key === 'Escape') { if (draft !== null) { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setDraft(null); e.currentTarget.select() } }
        }} />
      <span className="pct-sign" aria-hidden="true">%</span>
    </span>
  )
}

/** Slider with a tick at its default (the middle, unless told otherwise) and an editable value. A drag released within 3% of the tick lands on it. */
function PctSlider({ value, max, mid = max / 2, label, onChange }: { value: number; max: number; mid?: number; label: string; onChange: (n: number) => void }) {
  return (
    <div className="intensity">
      <span className="slider-track" style={{ '--p': value / max } as React.CSSProperties}>
        <span className="slider-tick" style={{ left: `calc(var(--th) / 2 + (100% - var(--th)) * ${mid / max})` }} aria-hidden="true" />
        <input type="range" min={0} max={max} step={1} value={value} aria-label={label}
          onChange={e => onChange(Number(e.target.value))}
          onPointerUp={e => { const v = Number((e.target as HTMLInputElement).value); onChange(Math.abs(v - mid) <= max * 0.03 ? mid : v) }} />
      </span>
      <PctField value={value} max={max} label={label} onCommit={onChange} />
    </div>
  )
}

function ThemePicker() {
  const { ui, setTheme } = useUi()
  if (!ALL_THEMES) return null
  const themeName = THEMES.find(t => t.id === ui.theme)?.name ?? ''
  const swatch = BACKDROPS.find(b => b.id === ui.themes.atrium.backdrop)?.swatch ?? BACKDROPS[0].swatch
  return (
    <div className="pop-section">
      <h3 className="h">Theme · <span className="h-val">{themeName}</span></h3>
      <div className="swatches" role="group" aria-label="Theme">
        {THEMES.map(t => (
          <button key={t.id} type="button" className="sw" aria-pressed={ui.theme === t.id} onClick={() => setTheme(t.id)}>
            <span className={t.chip ? `chip theme-chip ${t.chip}` : 'chip theme-chip'} style={t.chip ? undefined : { background: swatch }} />{t.name}
          </button>
        ))}
      </div>
    </div>
  )
}

function LiquidAppearance() {
  const { ui, setLiquid } = useUi()
  const lq = ui.themes.liquid
  return (
    <>
      <ThemePicker />
      <div className="pop-section">
        <h3 className="h">Surface · <span className="h-val">{surfaceOf(lq.surface).name}</span></h3>
        <div className="swatches" role="group" aria-label="Surface">
          {SURFACES.map(s => (
            <button key={s.id} type="button" className="sw" aria-pressed={lq.surface === s.id} onClick={() => setLiquid({ surface: s.id })}>
              <span className="chip" style={{ background: `linear-gradient(150deg, ${[3, 1, 0].map(i => `rgb(${PAINT[s.id][i]})`)})` }} />{s.name}
            </button>
          ))}
        </div>
      </div>
      <div className="pop-section">
        <div className="h-row">
          <h3 className="h">Glass</h3>
          <PctSlider value={lq.glass} max={100} label="Glass amount" onChange={glass => setLiquid({ glass })} />
        </div>
      </div>
      <div className="pop-section">
        <h3 className="h">Accent · <span className="h-val">{liquidAccentOf(lq.accent).name}</span></h3>
        <div className="dots" role="group" aria-label="Accent color">
          {LIQUID_ACCENTS.map(a => (
            <button key={a.id} type="button" className="dotbtn" aria-pressed={lq.accent === a.id} aria-label={a.name} title={a.name} onClick={() => setLiquid({ accent: a.id })}>
              <span className="dot" style={{ background: a.hex }} />
            </button>
          ))}
        </div>
      </div>
      <PaneRows layout={lq.layout ?? LIQUID_LAYOUT} base={LIQUID_LAYOUT} sizes={LIQUID} set={layout => setLiquid({ layout })} />
    </>
  )
}

/** Puts a page's panes back: their sizes only, or where they stand too. aria-disabled: really disabled, a button would drop the focus it has. */
function PaneRows({ layout, base, sizes, set, of = 'Pane' }: { /** Whose, where it isn't Home. */ of?: string; layout: Layout; base: Layout; sizes?: Sizes; set: (l: Layout) => void }) {
  return (
    <div className="pop-section">
      <Row label={`${of} sizes`}>
        <button type="button" className="gb cp-btn" aria-label={`Reset ${of === 'Pane' ? 'pane' : of} sizes`} aria-disabled={JSON.stringify(layout) === JSON.stringify(sized(layout, sizes))} onClick={() => set(sized(layout, sizes))}>Reset</button>
      </Row>
      <Row label={`${of} places`}>
        <button type="button" className="gb cp-btn" aria-label={`Reset ${of === 'Pane' ? 'pane' : of} places`} aria-disabled={places(layout) === places(base)} onClick={() => { if (places(layout) !== places(base)) set(base) }}>Reset</button>
      </Row>
    </div>
  )
}

/** Your name and light or dark: in Settings and in the menu under your name. */
export function NameInput() {
  const { ui } = useUi(), accounts = useSource().name === 'http', [username, setUsername] = useState('')
  // While you have no name, what you sign in as stands in the empty field.
  useEffect(() => { if (accounts && !ui.name) getSession().then(s => setUsername(s.user?.username ?? ''), () => {}) }, [accounts, ui.name])
  return <ProfileInput field="name" label="Name" value={ui.name} max={24} placeholder={username} />
}
/** Saves when you leave it or press Enter; emptied, it clears. What couldn't be saved stays typed, with the reason under it. */
function ProfileInput({ field, label, value, max, placeholder }: { field: 'name' | 'school'; label: string; value: string; max: number; placeholder?: string }) {
  const { saveProfile } = useUi()
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      <input className="gi" aria-label={label} key={value} defaultValue={value} placeholder={placeholder} maxLength={max} spellCheck={false} autoComplete="off"
        onBlur={async e => { const v = e.target.value.trim(); setError(v === value ? null : await saveProfile({ [field]: v || null })) }}
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }} />
      {error && <p className="set-err" role="alert">{error}</p>}
    </>
  )
}
function TimeZoneSelect({ value }: { value: string }) {
  const { saveProfile } = useUi()
  const [error, setError] = useState<string | null>(null)
  const zones = Intl.supportedValuesOf('timeZone')
  return (
    <>
      <SelectField className="gi set-zone" label="Time zone" search value={value} onChange={async v => setError(await saveProfile({ timeZone: v || null }))}
        options={[{ value: '', label: 'Not set' }, ...(!value || zones.includes(value) ? zones : [value, ...zones]).map(z => ({ value: z, label: z.replaceAll('_', ' ') }))]} />
      {error && <p className="set-err" role="alert">{error}</p>}
    </>
  )
}
export function BlueprintMode() {
  const { ui, setBlueprint } = useUi()
  return (
    <Segmented small ariaLabel="Light or dark" value={ui.themes.blueprint.mode} onChange={mode => setBlueprint({ mode })}
      options={[{ id: 'dark', label: 'Dark', ariaLabel: 'Dark' }, { id: 'light', label: 'Light', ariaLabel: 'Light' }]} />
  )
}
function BlueprintAccents() {
  const { ui, setBlueprint } = useUi(), { accent, recentAccents } = ui.themes.blueprint
  /** The accent from before the picker opened; null while it is closed. */
  const [from, setFrom] = useState<typeof accent | null>(null)
  // The colour is remembered once you are done with it, also when Settings closes first.
  const keep = () => { if (from !== null && accent !== from && isHex(accent)) setBlueprint({ recentAccents: remember(accent, recentAccents) }) }
  const last = useRef(keep)
  useEffect(() => { last.current = keep })
  useEffect(() => () => last.current(), [])
  const choose = (a: typeof accent) => { setFrom(null); setBlueprint({ accent: a }) }
  return (
    <>
      <div className="dots" role="group" aria-label="Accent color">
        {BLUEPRINT_ACCENTS.map(a => (
          <button key={a.id} type="button" className="dotbtn" aria-pressed={accent === a.id} aria-label={a.name} title={a.name} onClick={() => choose(a.id)}>
            <span className="dot" style={{ background: a.swatch }} />
          </button>
        ))}
        <button type="button" className="dotbtn dotpick" popoverTarget="bp-pick" aria-label="Your own color" title="Your own color"><span className="dot" /></button>
      </div>
      {recentAccents.length > 0 && (
        <div className="dots bp-recent" role="group" aria-label="Recent colors">
          {recentAccents.map(c => (
            <button key={c} type="button" className="dotbtn" aria-pressed={accent === c} aria-label={c} title={c} onClick={() => choose(c)}>
              <span className="dot" style={{ background: c }} />
            </button>
          ))}
        </div>
      )}
      <PickerPop id="bp-pick" label="Your own color" accent={accent} onPick={c => setBlueprint({ accent: c })}
        onOpen={() => setFrom(accent)} onClose={() => { keep(); setFrom(null) }} onCancel={() => choose(from ?? accent)} />
    </>
  )
}

function BlueprintAppearance() {
  const { ui, setBlueprint } = useUi(), bp = ui.themes.blueprint
  return (
    <>
      <ThemePicker />
      <div className="pop-section"><Row label="Mode"><BlueprintMode /></Row></div>
      <div className="pop-section">
        <h3 className="h">Accent · <span className="h-val">{BLUEPRINT_ACCENTS.find(a => a.id === bp.accent)?.name ?? bp.accent}</span></h3>
        <BlueprintAccents />
      </div>
      <div className="pop-section">
        <Row label="Moving characters">
          <Segmented small ariaLabel="Moving characters" value={bp.art} onChange={art => setBlueprint({ art })} options={[{ id: 'dunes', label: 'Dunes', ariaLabel: 'Dunes' }, { id: 'clouds', label: 'Clouds', ariaLabel: 'Clouds' }, { id: 'curves', label: 'K curves', ariaLabel: 'K curves' }]} />
        </Row>
        <Row label="Strength"><PctSlider value={bp.texture} max={200} label="Strength of the moving characters" onChange={texture => setBlueprint({ texture })} /></Row>
        <Row label="Speed"><PctSlider value={bp.speed} max={300} mid={100} label="Speed of the moving characters" onChange={speed => setBlueprint({ speed })} /></Row>
      </div>
      <div className="pop-section">
        <Row label="Frosted pop-ups"><PctSlider value={bp.glass} max={100} label="How frosted pop-ups are" onChange={glass => setBlueprint({ glass })} /></Row>
      </div>
      <PaneRows layout={bp.layout ?? DEFAULT_LAYOUT} base={DEFAULT_LAYOUT} set={layout => setBlueprint({ layout })} />
      <PaneRows of="Emails page" layout={bp.emailsLayout ?? EMAILS_LAYOUT} base={EMAILS_LAYOUT} sizes={EMAILS} set={emailsLayout => setBlueprint({ emailsLayout })} />
    </>
  )
}

function Appearance() {
  const { ui, setBackdrop, setAccent, setPane, setBackdropIntensity, setPaneLevel, setAtriumLayout } = useUi()
  const cur = ui.themes.atrium
  const accentName = ACCENTS.find(a => a.id === ui.accent)?.name ?? ''
  if (!ALL_THEMES || ui.theme === 'blueprint') return <BlueprintAppearance />
  if (ui.theme === 'liquid') return <LiquidAppearance />
  return (
    <>
      <ThemePicker />
      <div className="pop-section">
        <div className="h-row">
          <h3 className="h">Backdrop</h3>
          <PctSlider value={cur.intensity} max={200} label="Backdrop intensity" onChange={setBackdropIntensity} />
        </div>
        <div className="swatches" role="group" aria-label="Backdrop">
          {BACKDROPS.map(b => (
            <button key={b.id} type="button" className="sw" aria-pressed={cur.backdrop === b.id} onClick={() => setBackdrop(b.id)}>
              <span className="chip" style={{ background: b.swatch }} />{b.name}
            </button>
          ))}
        </div>
      </div>
      <div className="pop-section">
        <div className="h-row">
          <h3 className="h">Panes</h3>
          <PctSlider value={cur.paneLevel[cur.pane] ?? PANE_LEVEL_DEFAULT} max={100} label="Pane opacity" onChange={setPaneLevel} />
        </div>
        <div className="swatches" role="group" aria-label="Pane surface">
          {PANES.map(p => (
            <button key={p.id} type="button" className="sw" aria-pressed={cur.pane === p.id} onClick={() => setPane(p.id)}>
              <span className="chip pane-chip" style={{ background: paneCss(p.id) }} />{p.name}
            </button>
          ))}
        </div>
      </div>
      <div className="pop-section">
        <h3 className="h">Accent · <span className="h-val">{accentName}</span></h3>
        <div className="dots" role="group" aria-label="Accent color">
          {ACCENTS.map(a => (
            <button key={a.id} type="button" className="dotbtn" aria-pressed={ui.accent === a.id} aria-label={a.name} title={a.name} onClick={() => setAccent(a.id)}>
              <span className="dot" style={{ background: a.hex }} />
            </button>
          ))}
        </div>
      </div>
      <PaneRows layout={cur.layout ?? ATRIUM_LAYOUT} base={ATRIUM_LAYOUT} sizes={ATRIUM} set={setAtriumLayout} />
    </>
  )
}

/** One settings row: label left, control right. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="srow"><span className="srow-l">{label}</span><div className="srow-c">{children}</div></div>
}

const hourOpts = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

function HourSelect({ label, value, from, to, onChange }: { label: string; value: number; from: number; to: number; onChange: (n: number) => void }) {
  return (
    <SelectField label={label} value={String(value)} onChange={v => onChange(Number(v))} options={hourOpts(from, to).map(h => ({ value: String(h), label: hourLabel(h) }))} />
  )
}

/** Integer 1-99 field: Enter/blur commits when valid (and ordered against its partner), otherwise flashes red and reverts. */
function PctInput({ label, value, valid, onCommit }: { label: string; value: number; valid: (n: number) => boolean; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [bad, setBad] = useState(false)
  const commit = () => {
    if (draft === null) return
    const t = draft.trim(), n = Number(t)
    setDraft(null)
    if (/^\d{1,2}$/.test(t) && valid(n)) { if (n !== value) onCommit(n) }
    else { setBad(true); setTimeout(() => setBad(false), 700) }
  }
  return (
    <span className="pctin">
      <input className="gi" type="text" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={2} aria-label={label} aria-invalid={bad || undefined}
        value={draft ?? String(value)} onFocus={e => e.currentTarget.select()} onChange={e => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); commit(); e.currentTarget.select() }
          else if (e.key === 'Escape' && draft !== null) { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setDraft(null) }
        }} />
      <span aria-hidden="true">%</span>
    </span>
  )
}

function CalendarSection() {
  const { ui, setCalendarView, setWeekStart, setDayHours, setNowLine } = useUi()
  return (
    <>
      <div className="pop-section">
        <h3 className="h">View</h3>
        <Row label="Default view">
          <Segmented small ariaLabel="Default calendar view" value={ui.calendarView} onChange={setCalendarView}
            options={[{ id: 'day', label: 'D', ariaLabel: 'Day' }, { id: '5day', label: '5D', ariaLabel: '5 days' }, { id: 'week', label: 'W', ariaLabel: 'Week' }, { id: 'month', label: 'M', ariaLabel: 'Month' }]} />
        </Row>
        <Row label="Week starts on">
          <Segmented small ariaLabel="Week starts on" value={String(ui.weekStart) as '0' | '1'} onChange={v => setWeekStart(v === '1' ? 1 : 0)}
            options={[{ id: '0', label: 'Sunday', ariaLabel: 'Sunday' }, { id: '1', label: 'Monday', ariaLabel: 'Monday' }]} />
        </Row>
      </div>
      <div className="pop-section">
        <h3 className="h">Day</h3>
        <Row label="Default hours">
          <HourSelect label="First hour shown" value={ui.dayStartHour} from={0} to={ui.dayEndHour - 6} onChange={n => setDayHours(n, ui.dayEndHour)} />
          <span className="t2" aria-hidden="true">to</span>
          <HourSelect label="Last hour shown" value={ui.dayEndHour} from={ui.dayStartHour + 6} to={24} onChange={n => setDayHours(ui.dayStartHour, n)} />
        </Row>
        <Row label="Current-time line">
          <Segmented small ariaLabel="Current-time line" value={ui.nowLine ? 'on' : 'off'} onChange={v => setNowLine(v === 'on')}
            options={[{ id: 'on', label: 'On', ariaLabel: 'On' }, { id: 'off', label: 'Off', ariaLabel: 'Off' }]} />
        </Row>
      </div>
      <CalendarsSection from={FROM} />
    </>
  )
}

function UsageSection() {
  const { ui, setUsageStyle, setUsageMode, setUsageThresholds, setLiquid } = useUi()
  const liquid = ALL_THEMES && ui.theme === 'liquid'
  return (
    <>
      <div className="pop-section">
        <h3 className="h">Display</h3>
        {liquid ? (
          <>
            <Row label="Sidebar open">
              <Segmented small ariaLabel="Usage style with the sidebar open" value={ui.usageStyle === 'gauge' ? 'gauge' : 'bars'} onChange={setUsageStyle}
                options={[{ id: 'bars', label: 'Bars', ariaLabel: 'Bars' }, { id: 'gauge', label: 'Gauge', ariaLabel: 'Gauge' }]} />
            </Row>
            <Row label="Sidebar collapsed">
              <Segmented small ariaLabel="Usage style with the sidebar collapsed" value={ui.themes.liquid.railUsage} onChange={railUsage => setLiquid({ railUsage })}
                options={[{ id: 'both', label: 'Rings + %', ariaLabel: 'Rings and percent' }, { id: 'rings', label: 'Rings', ariaLabel: 'Rings' }, { id: 'bars', label: 'Bars', ariaLabel: 'Bars' }, { id: 'nums', label: '%', ariaLabel: 'Percent' }]} />
            </Row>
          </>
        ) : (
          <Row label="Default style">
            <Segmented small ariaLabel="Default usage style" value={ui.usageStyle} onChange={setUsageStyle}
              options={[{ id: 'bars', label: 'Bars', ariaLabel: 'Bars' }, { id: 'gauge', label: 'Gauge', ariaLabel: 'Gauge' }, { id: 'rings', label: 'Rings', ariaLabel: 'Rings' }]} />
          </Row>
        )}
        <Row label="Figure">
          <Segmented small ariaLabel="Usage figure" value={ui.usageMode} onChange={setUsageMode}
            options={[{ id: 'used', label: 'Used', ariaLabel: 'Used' }, { id: 'left', label: 'Left', ariaLabel: 'Left' }]} />
        </Row>
      </div>
      <div className="pop-section">
        <h3 className="h">Warning thresholds (% used)</h3>
        <Row label="Yellow at">
          <PctInput label="Yellow threshold percent" value={ui.usageWarn} valid={n => n >= 1 && n < ui.usageCrit} onCommit={n => setUsageThresholds(n, ui.usageCrit)} />
        </Row>
        <Row label="Red at">
          <PctInput label="Red threshold percent" value={ui.usageCrit} valid={n => n <= 99 && n > ui.usageWarn} onCommit={n => setUsageThresholds(ui.usageWarn, n)} />
        </Row>
      </div>
    </>
  )
}

function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function ProfileSection() {
  const { profile } = useUi()
  return (
    <div className="pop-section">
      <h3 className="h">You</h3>
      <Row label="Name"><NameInput /></Row>
      {profile && <>
        <Row label="School"><ProfileInput field="school" label="School" value={profile.school ?? ''} max={80} /></Row>
        <Row label="Time zone"><TimeZoneSelect value={profile.timeZone ?? ''} /></Row>
        <p className="set-note">Your agents use this time zone. The page itself uses the one of the device you’re on.</p>
      </>}
    </div>
  )
}

/** Where the data on screen came from. */
const FROM: Record<Source, string> = { mock: 'Sample data', manual: 'Added here', canvas: 'Canvas', icloud: 'iCloud', hermes: 'Your agent', ribbon: 'Ribbon', claude: 'Claude' }
const cameFrom = (list: { source: Source }[]): string => [...new Set(list.map(x => FROM[x.source]))].join(', ') || 'Nothing yet'

/** To the Import and export page. Given where there is one to go to. */
export const GoImport = createContext<(() => void) | null>(null)

function DataSection() {
  const source = useSource(), { assignments, exams, calendars, emails, usage } = useSnapshot(), goImport = useContext(GoImport)
  const [, tick] = useState(0)
  const [armed, setArmed] = useState(false)
  // The outbox drains asynchronously (acks), so re-read now and then while this section is open.
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 2000); return () => clearInterval(t) }, [])
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t) }, [armed])
  const count = source.pending().length
  const exportChanges = () => download(`dashboard-mutations-${new Date().toLocaleDateString('sv')}.json`, source.pending())
  const clear = () => {
    if (!armed) return setArmed(true)
    source.clear(); location.reload()
  }
  return (
    <>
      <div className="pop-section">
        <h3 className="h">Services</h3>
        {([['Assignments and exams', [...assignments, ...exams]], ['Calendars', calendars], ['Email', emails], ['Claude usage', usage.windows.length ? [usage] : []]] as const).map(([name, list]) => (
          <Row key={name} label={name}><span className="t2">{name === 'Claude usage' && !list.length ? 'Not connected' : cameFrom([...list])}</span></Row>
        ))}
      </div>
      {goImport && source.name === 'http' && (
        <div className="pop-section">
          <h3 className="h">Spreadsheets</h3>
          <Row label="Excel and CSV files"><button type="button" className="gb sbtn" onClick={goImport}>Import and export</button></Row>
        </div>
      )}
      <div className="pop-section">
        <h3 className="h">Connection</h3>
        <Row label="Data from"><span className="t2">{source.name === 'http' ? 'Your server' : 'This browser'}</span></Row>
        <Row label="Pending changes"><span className="t2">{count}</span></Row>
      </div>
      <div className="pop-section">
        <h3 className="h">Local changes</h3>
        <Row label="Export changes">
          <button type="button" className="gb sbtn" disabled={count === 0} onClick={exportChanges}>Export</button>
        </Row>
        <Row label="Clear local changes">
          <button type="button" className={armed ? 'gb sbtn danger' : 'gb sbtn'} disabled={count === 0} onClick={clear}>{armed ? 'Click again to clear' : 'Clear'}</button>
        </Row>
      </div>
    </>
  )
}

function About() {
  return (
    <div className="pop-section">
      <h3 className="h">About</h3>
      <Row label="Version"><span className="t2">{version}</span></Row>
      <Row label="Docs"><Out href={DOCS}>Open the docs</Out></Row>
      <Row label="Source code"><Out href={REPO}>View on GitHub</Out></Row>
      <p className="set-by">Designed by Stech in Portland, OR</p>
    </div>
  )
}

const BODY: Record<SectionId, () => React.JSX.Element> = {
  appearance: Appearance,
  profile: ProfileSection,
  signin: SignInSection,
  classes: ClassesSection,
  calendar: CalendarSection,
  plan: PlanSection,
  emails: EmailsSection,
  usage: UsageSection,
  data: DataSection,
  about: About,
}

const Tile = ({ id }: { id: SectionId }) => { const I = TILES[id]; return <span className={`nav-tile ${id}`} aria-hidden="true"><I size="1.5rem" weight="fill" /></span> }
/** A thin line icon, as the pages have in the sidebar. */
const Line = ({ id }: { id: SectionId }) => { const I = SECTION_ICONS[id]; return <span className="bp-ic"><I size={18} /></span> }

/** Section list and the chosen section's controls. The pill comes from the owner, which outlives this (see usePillMotion). */
export function SettingsPages({ section, setSection, pill }: { section: SectionId; setSection: (s: SectionId) => void; pill: ReturnType<typeof usePillMotion> }) {
  const Body = BODY[section], { theme } = useUi().ui
  // Accounts come with the server: with sample data there is nothing to sign in to.
  const accounts = useSource().name === 'http'
  return (
    <div className="pop-cols">
      <nav className="pop-nav" aria-label="Settings sections">
        {SECTIONS.filter(s => accounts || s.id !== 'signin').map(s => (
          <button key={s.id} type="button" className={section === s.id ? 'nav on' : 'nav'} aria-current={section === s.id} onClick={() => setSection(s.id)}>
            {section === s.id && <motion.span className="nav-pill" layoutId="settings-nav" {...pill} aria-hidden="true" />}
            {ALL_THEMES && theme === 'liquid' && <Tile id={s.id} />}
            {theme === 'blueprint' && <Line id={s.id} />}
            <span className="nav-label">{s.name}</span>
          </button>
        ))}
      </nav>
      <motion.div className="pop-body" layoutScroll>{/* it can scroll: without this a chosen option's pill would glide in from where it was before */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={section} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
            <Body />
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </div>
  )
}

/** The gear is the settings center: it expands into the pane and collapses back into the corner. */
export function SettingsMenu() {
  const [open, setOpen] = useState(false)
  const [section, setSection] = useState<SectionId>('profile')
  const root = useRef<HTMLDivElement>(null)
  const gearRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  const reduce = useReducedMotion()
  const m = useMotion()
  const pill = usePillMotion('expand', 'y')
  const { theme } = useUi().ui

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  // Non-modal focus management: in to the active nav item on open, back to the gear on close.
  useEffect(() => {
    if (open) {
      wasOpen.current = true
      root.current?.querySelector<HTMLElement>('.nav.on')?.focus({ preventScroll: true })
    } else if (wasOpen.current) {
      wasOpen.current = false
      // After the click that closed us has finished moving focus. If it landed on another
      // control (e.g. an input outside), leave it there; otherwise the gear gets it back.
      const id = requestAnimationFrame(() => {
        const a = document.activeElement
        if (!a || a === document.body || root.current?.contains(a)) gearRef.current?.focus({ preventScroll: true })
      })
      return () => cancelAnimationFrame(id)
    }
  }, [open])

  const size = { width: open ? 'var(--pop-w)' : 'var(--pop-sw)', height: open ? 'var(--pop-h)' : 'var(--pop-s)', borderRadius: open ? 'var(--radius-panel)' : 'var(--radius-control)' }
  // The drop shadow lives on its own layer that tracks the pane's size, so it can fade
  // instead of snapping: quick in on open; on close it holds until the pane is nearly gear-sized.
  const shadowFade = open ? { duration: 0.2, ease: [0.2, 0.8, 0.2, 1] as const } : { duration: 0.12, ease: 'easeOut' as const, delay: reduce ? 0 : 0.24 }
  // Width and height animate directly (no transform), so the glass blur and the
  // border-radius stay intact through the whole morph. Sizes are in rem via CSS vars.
  return (
    <div className="settings" ref={root}>
      <motion.div className="pop-shadow" aria-hidden="true" initial={false}
        animate={{ ...size, opacity: open ? 1 : 0 }} transition={{ ...m.expand, opacity: shadowFade }} />
      <motion.div className={open ? 'gl pop open' : 'gl pop shut'} initial={false}
        animate={size}
        transition={m.expand} role={open ? 'dialog' : undefined} aria-label={open ? 'Settings' : undefined}
        onClick={open ? undefined : () => setOpen(true)}>
        <motion.button ref={gearRef} type="button" className="gb ic gear" {...m.press} aria-label={open ? 'Close settings' : 'Settings'} aria-expanded={open}
          onClick={e => { e.stopPropagation(); setOpen(o => !o) }}>
          <Gear />
          {theme === 'liquid' && !open && <span className="gear-name">Settings</span>}
        </motion.button>
        <AnimatePresence>
          {open && (
            <motion.div key="inner" className="pop-inner"
              initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.12, duration: 0.22 } }} exit={{ opacity: 0, transition: { duration: 0.08 } }}>
              <p className="pop-title">Settings</p>
              <SettingsPages section={section} setSection={setSection} pill={pill} />
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  )
}
