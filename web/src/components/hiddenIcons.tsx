// The icons of the hidden themes, Atrium and Liquid (VITE_ALL_THEMES, docs/dev.md): Phosphor (MIT), bold in Atrium; Liquid has its own (Liquid/icons.tsx), with Phosphor regular for the small ones.
import type { ComponentProps } from 'react'
import {
  ArrowsDownUp, Books, CalendarBlank, CalendarDots, Clock, CaretDown, CaretLeft, CaretRight, ChartBarHorizontal, ChartDonut, Check as PhCheck, Copy as PhCopy, ClockCounterClockwise, Database, DotsSixVertical, EnvelopeSimple, Eyedropper, Gauge, Gear as PhGear,
  GraduationCap, House, Info, Key, List, ListChecks, ListNumbers, Minus, PaintBrush, PencilSimple, Plus as PhPlus, SignOut, SidebarSimple, Stack as PhStack, Target, User, X as PhX,
  type Icon, type IconWeight,
} from '@phosphor-icons/react'
import { LqDay, LqGear, LqHome, LqMail, LqSidebar, LqTasks } from './Liquid/icons.tsx'

/** The one place that sets icon weight: 'regular' | 'bold' | ... */
const ICON_WEIGHT: IconWeight = 'bold'

type P = Omit<ComponentProps<Icon>, 'size'> & { size?: number }
/** Phosphor draws a few shapes off the middle of their box: how far to move them, in % of the size, so a button's icon stands in its centre. */
const NUDGE = new Map<Icon, string>([[CaretLeft, '3.1% 0'], [CaretRight, '-3.1% 0'], [ChartBarHorizontal, '-3.1% 0'], [Gauge, '0 4.7%'], [House, '0 1.6%'], [ListNumbers, '0 1.6%']])
/** The app's name for an icon -> Phosphor's, and Liquid's own where it has one. */
const SHAPES = {
  ChevronLeft: [CaretLeft], ChevronRight: [CaretRight], ChevronDown: [CaretDown], Plus: [PhPlus], Pencil: [PencilSimple], Grip: [List, DotsSixVertical], Check: [PhCheck], Close: [PhX],
  Copy: [PhCopy], InfoIcon: [Info], DateIcon: [CalendarBlank], ClockIcon: [Clock], BarsIcon: [ChartBarHorizontal], GaugeIcon: [Gauge], RingsIcon: [Target], Gear: [PhGear, LqGear],
  UsedIcon: [PhPlus], LeftIcon: [Minus], CapIcon: [GraduationCap], CollapseIcon: [SidebarSimple, LqSidebar], Pipette: [Eyedropper], StackIcon: [PhStack], SignOutIcon: [SignOut],
  HistoryIcon: [ClockCounterClockwise], SheetIcon: [ArrowsDownUp], HomeIcon: [House, LqHome], ChecklistIcon: [ListChecks, LqTasks], MailIcon: [EnvelopeSimple, LqMail], PlannerIcon: [ListNumbers, LqDay],
  profile: [User], signin: [Key], classes: [Books], calendar: [CalendarDots], plan: [ListChecks], emails: [EnvelopeSimple], usage: [ChartDonut], data: [Database], appearance: [PaintBrush],
  about: [Info],
} satisfies Record<string, [Icon, Icon?]>
export type HiddenName = keyof typeof SHAPES

export function HiddenIcon({ name, theme, size = 16, weight, ...p }: P & { name: HiddenName; theme: 'atrium' | 'liquid' }) {
  const [Ph, Lq = Ph]: [Icon, Icon?] = SHAPES[name], Shape = theme === 'liquid' ? Lq : Ph
  // Liquid's icons weigh what the text beside them weighs: small arrows and ticks stay bold, the rest is regular.
  return <Shape size={`${size / 10}rem`} weight={weight ?? (theme === 'liquid' && size > 16 ? 'regular' : ICON_WEIGHT)} aria-hidden {...p} style={{ translate: NUDGE.get(Shape), ...p.style }} />
}

/** Calendar page showing today's date. */
export const CalendarIcon = ({ size = 16, day, ...p }: P & { day: number }) => (
  <CalendarBlank size={`${size / 10}rem`} weight={ICON_WEIGHT} aria-hidden {...p}>
    <text x="128" y="184" fontSize="96" fontWeight="700" textAnchor="middle" fill="currentColor">{day}</text>
  </CalendarBlank>
)

/** Liquid's settings sections: white shapes on coloured tiles (liquid.css). */
export const TILES: Record<string, Icon> = { appearance: PaintBrush, profile: User, classes: Books, signin: Key, calendar: CalendarDots, plan: ListChecks, emails: EnvelopeSimple, usage: ChartDonut, data: Database, about: Info }
