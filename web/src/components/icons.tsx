// The app's own icon names, drawn by the theme: Phosphor (MIT) in Atrium and Liquid, Lucide (ISC) as thin square-ended lines in Blueprint.
import type { ComponentProps } from 'react'
import {
  CalendarBlank, CaretDown, CaretLeft, CaretRight, ChartBarHorizontal, Check as PhCheck, EnvelopeSimple, Gauge, Gear as PhGear,
  GraduationCap, House, List, ListChecks, ListNumbers, Minus, Plus as PhPlus, SidebarSimple, Stack as PhStack, Target, X as PhX,
  type Icon, type IconWeight,
} from '@phosphor-icons/react'
import {
  ArrowLeft, ArrowRight, Check as LuCheck, ChevronDown as LuDown, CircleDashed, GraduationCap as LuCap, GripVertical, House as LuHouse, Layers, ListOrdered, LoaderCircle,
  Mail, Minus as LuMinus, PanelLeft, Plus as LuPlus, SlidersHorizontal, SquareCheckBig, TextAlignStart, X as LuX, type LucideIcon,
} from 'lucide-react'
import { useUi } from '../data/DataProvider.tsx'

/** The one place that sets icon weight: 'regular' | 'bold' | ... */
export const ICON_WEIGHT: IconWeight = 'bold'

type P = Omit<ComponentProps<Icon>, 'size'> & { size?: number }
/** size is tenths of a rem (19 = 1.9rem), so icons scale with the text. */
const mk = (Ph: Icon, Lu: LucideIcon, dflt: number) => function ThemeIcon({ size = dflt, weight, ...p }: P) {
  if (useUi().ui.theme !== 'blueprint') return <Ph size={`${size / 10}rem`} weight={weight ?? ICON_WEIGHT} aria-hidden {...p} />
  return <Lu size={`${size / 9}rem`} strokeWidth={1.6} strokeLinecap="square" strokeLinejoin="miter" aria-hidden className={p.className} style={p.style} />
}

export const ChevronLeft = mk(CaretLeft, ArrowLeft, 16)
export const ChevronRight = mk(CaretRight, ArrowRight, 16)
export const ChevronDown = mk(CaretDown, LuDown, 14)
export const Plus = mk(PhPlus, LuPlus, 16)
export const Grip = mk(List, GripVertical, 14)
export const Check = mk(PhCheck, LuCheck, 13)
export const Close = mk(PhX, LuX, 13)
export const BarsIcon = mk(ChartBarHorizontal, TextAlignStart, 16)
export const GaugeIcon = mk(Gauge, LoaderCircle, 16)
export const RingsIcon = mk(Target, CircleDashed, 16)
export const Gear = mk(PhGear, SlidersHorizontal, 16)
/** Used / left toggle: plus = showing used, minus = showing remaining. */
export const UsedIcon = mk(PhPlus, LuPlus, 16)
export const LeftIcon = mk(Minus, LuMinus, 16)
export const CapIcon = mk(GraduationCap, LuCap, 16)
export const CollapseIcon = mk(SidebarSimple, PanelLeft, 16)
export const StackIcon = mk(PhStack, Layers, 16)

/** Calendar page showing today's date. */
export const CalendarIcon = ({ size = 16, day, ...p }: P & { day: number }) => (
  <CalendarBlank size={`${size / 10}rem`} weight={ICON_WEIGHT} aria-hidden {...p}>
    <text x="128" y="184" fontSize="96" fontWeight="700" textAnchor="middle" fill="currentColor">{day}</text>
  </CalendarBlank>
)

// Page selector icons (top bar and Liquid sidebar). Pass weight="fill" for the selected variant.
export const HomeIcon = mk(House, LuHouse, 16)
export const ChecklistIcon = mk(ListChecks, SquareCheckBig, 16)
export const MailIcon = mk(EnvelopeSimple, Mail, 16)
export const PlannerIcon = mk(ListNumbers, ListOrdered, 16)
