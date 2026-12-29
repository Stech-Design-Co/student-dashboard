// The app's own icon names, drawn by the theme: Phosphor (MIT) bold in Atrium, in Liquid its own (Liquid/icons.tsx) with Phosphor regular for the small ones, Lucide (ISC) as thin square-ended lines in Blueprint.
import type { ComponentProps } from 'react'
import {
  ArrowsDownUp, BookOpenText, Books, CalendarBlank, CalendarDots, Clock, CaretDown, CaretLeft, CaretRight, ChartBarHorizontal, ChartDonut, Check as PhCheck, Copy as PhCopy, ClockCounterClockwise, Database, DotsSixVertical, EnvelopeSimple, Eyedropper, Gauge, Gear as PhGear,
  GraduationCap, House, Info, Key, List, ListChecks, ListNumbers, Minus, PaintBrush, PencilSimple, Plus as PhPlus, SignOut, SidebarSimple, Stack as PhStack, Target, User, X as PhX,
  type Icon, type IconWeight,
} from '@phosphor-icons/react'
import {
  ArrowDownUp, ArrowLeft, ArrowRight, BookOpen, BookText as LuBookText, Calendar as LuDate, Check as LuCheck, ChevronDown as LuDown, CircleDashed, Clock as LuClock, Copy as LuCopy, Gauge as LuGauge, GraduationCap as LuCap, GripVertical, History, House as LuHouse, Info as LuInfo, Layers, ListOrdered, LoaderCircle, LogOut,
  Mail, Minus as LuMinus, Palette, PanelLeft, Pencil as LuPencil, Pipette as LuPipette, Plug, Plus as LuPlus, ShieldCheck, SlidersHorizontal, SquareCheckBig, TextAlignStart, User as LuUser, X as LuX, type LucideIcon,
} from 'lucide-react'
import { useUi } from '../data/DataProvider.tsx'
import { LqDay, LqGear, LqHome, LqMail, LqSidebar, LqTasks } from './Liquid/icons.tsx'

/** The one place that sets icon weight: 'regular' | 'bold' | ... */
export const ICON_WEIGHT: IconWeight = 'bold'

type P = Omit<ComponentProps<Icon>, 'size'> & { size?: number }
/** Phosphor draws a few shapes off the middle of their box: how far to move them, in % of the size, so a button's icon stands in its centre. */
const NUDGE = new Map<Icon, string>([[CaretLeft, '3.1% 0'], [CaretRight, '-3.1% 0'], [ChartBarHorizontal, '-3.1% 0'], [Gauge, '0 4.7%'], [House, '0 1.6%'], [ListNumbers, '0 1.6%']])
/** size is tenths of a rem (19 = 1.9rem), so icons scale with the text. */
const mk = (Ph: Icon, Lu: LucideIcon, dflt: number, Lq = Ph) => function ThemeIcon({ size = dflt, weight, ...p }: P) {
  const { theme } = useUi().ui, Shape = theme === 'liquid' ? Lq : Ph
  // Liquid's icons weigh what the text beside them weighs: small arrows and ticks stay bold, the rest is regular.
  if (theme !== 'blueprint') return <Shape size={`${size / 10}rem`} weight={weight ?? (theme === 'liquid' && size > 16 ? 'regular' : ICON_WEIGHT)} aria-hidden {...p} style={{ translate: NUDGE.get(Shape), ...p.style }} />
  return <Lu size={`${size / 9}rem`} strokeWidth={1.6} strokeLinecap="square" strokeLinejoin="miter" aria-hidden className={p.className} style={p.style} />
}

export const ChevronLeft = mk(CaretLeft, ArrowLeft, 16)
export const ChevronRight = mk(CaretRight, ArrowRight, 16)
export const ChevronDown = mk(CaretDown, LuDown, 14)
export const Plus = mk(PhPlus, LuPlus, 16)
export const Pencil = mk(PencilSimple, LuPencil, 14)
export const Grip = mk(List, GripVertical, 14, DotsSixVertical)
export const Check = mk(PhCheck, LuCheck, 13)
export const Close = mk(PhX, LuX, 13)
export const Copy = mk(PhCopy, LuCopy, 16)
export const InfoIcon = mk(Info, LuInfo, 13)
export const DateIcon = mk(CalendarBlank, LuDate, 13)
export const ClockIcon = mk(Clock, LuClock, 13)
export const BarsIcon = mk(ChartBarHorizontal, TextAlignStart, 16)
export const GaugeIcon = mk(Gauge, LoaderCircle, 16)
export const RingsIcon = mk(Target, CircleDashed, 16)
export const Gear = mk(PhGear, SlidersHorizontal, 16, LqGear)
/** Used / left toggle: plus = showing used, minus = showing remaining. */
export const UsedIcon = mk(PhPlus, LuPlus, 16)
export const LeftIcon = mk(Minus, LuMinus, 16)
export const CapIcon = mk(GraduationCap, LuCap, 16)
export const CollapseIcon = mk(SidebarSimple, PanelLeft, 16, LqSidebar)
export const Pipette = mk(Eyedropper, LuPipette, 15)
export const StackIcon = mk(PhStack, Layers, 16)
export const SignOutIcon = mk(SignOut, LogOut, 16)
export const HistoryIcon = mk(ClockCounterClockwise, History, 16)
export const SheetIcon = mk(ArrowsDownUp, ArrowDownUp, 16)

/** Calendar page showing today's date. */
export const CalendarIcon = ({ size = 16, day, ...p }: P & { day: number }) => (
  <CalendarBlank size={`${size / 10}rem`} weight={ICON_WEIGHT} aria-hidden {...p}>
    <text x="128" y="184" fontSize="96" fontWeight="700" textAnchor="middle" fill="currentColor">{day}</text>
  </CalendarBlank>
)

// Page selector icons (top bar and Liquid sidebar). Pass weight="fill" for the selected variant.
export const HomeIcon = mk(House, LuHouse, 16, LqHome)
export const ChecklistIcon = mk(ListChecks, SquareCheckBig, 16, LqTasks)
export const DocsIcon = mk(BookOpenText, LuBookText, 16)
export const MailIcon = mk(EnvelopeSimple, Mail, 16, LqMail)
export const PlannerIcon = mk(ListNumbers, ListOrdered, 16, LqDay)

/** The settings sections, and the rows that open them in the menu under your name. Blueprint draws them; Liquid has its tiles. */
export const SECTION_ICONS = {
  profile: mk(User, LuUser, 16), signin: mk(Key, ShieldCheck, 16), classes: mk(Books, BookOpen, 16), calendar: mk(CalendarDots, LuDate, 16),
  plan: mk(ListChecks, ListOrdered, 16), emails: mk(EnvelopeSimple, Mail, 16), usage: mk(ChartDonut, LuGauge, 16), data: mk(Database, Plug, 16), appearance: mk(PaintBrush, Palette, 16), about: mk(Info, LuInfo, 16),
}

/** Liquid's settings sections: white shapes on coloured tiles (liquid.css). */
export const TILES: Record<string, Icon> = { appearance: PaintBrush, profile: User, classes: Books, signin: Key, calendar: CalendarDots, plan: ListChecks, emails: EnvelopeSimple, usage: ChartDonut, data: Database, about: Info }
