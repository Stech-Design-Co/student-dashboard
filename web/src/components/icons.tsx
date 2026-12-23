// Phosphor icons behind the app's own names. One weight for every icon, one rem-based size.
import type { ComponentProps } from 'react'
import {
  CalendarBlank, CaretDown, CaretLeft, CaretRight, ChartBarHorizontal, Check as PhCheck, EnvelopeSimple, Gauge, Gear as PhGear,
  GraduationCap, House, List, ListChecks, ListNumbers, Minus, Plus as PhPlus, SidebarSimple, Stack as PhStack, Target, X as PhX,
  type Icon, type IconWeight,
} from '@phosphor-icons/react'

/** The one place that sets icon weight: 'regular' | 'bold' | ... */
export const ICON_WEIGHT: IconWeight = 'bold'

type P = Omit<ComponentProps<Icon>, 'size'> & { size?: number }
/** size is tenths of a rem (19 = 1.9rem), so icons scale with the text. */
const mk = (Ph: Icon, dflt: number) => ({ size = dflt, ...p }: P) => <Ph size={`${size / 10}rem`} weight={ICON_WEIGHT} aria-hidden {...p} />

export const ChevronLeft = mk(CaretLeft, 16)
export const ChevronRight = mk(CaretRight, 16)
export const ChevronDown = mk(CaretDown, 14)
export const Plus = mk(PhPlus, 16)
export const Grip = mk(List, 14)
export const Check = mk(PhCheck, 13)
export const Close = mk(PhX, 13)
export const BarsIcon = mk(ChartBarHorizontal, 16)
export const GaugeIcon = mk(Gauge, 16)
export const RingsIcon = mk(Target, 16)
export const Gear = mk(PhGear, 16)
/** Used / left toggle: plus = showing used, minus = showing remaining. */
export const UsedIcon = mk(PhPlus, 16)
export const LeftIcon = mk(Minus, 16)
export const CapIcon = mk(GraduationCap, 16)
export const CollapseIcon = mk(SidebarSimple, 16)
export const StackIcon = mk(PhStack, 16)

/** Calendar page showing today's date. */
export const CalendarIcon = ({ size = 16, day, ...p }: P & { day: number }) => (
  <CalendarBlank size={`${size / 10}rem`} weight={ICON_WEIGHT} aria-hidden {...p}>
    <text x="128" y="184" fontSize="96" fontWeight="700" textAnchor="middle" fill="currentColor">{day}</text>
  </CalendarBlank>
)

// Page selector icons (top bar and Liquid sidebar). Pass weight="fill" for the selected variant.
export const HomeIcon = mk(House, 16)
export const ChecklistIcon = mk(ListChecks, 16)
export const MailIcon = mk(EnvelopeSimple, 16)
export const PlannerIcon = mk(ListNumbers, 16)
