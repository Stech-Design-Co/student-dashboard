// The app's own icon names, drawn by the theme: Lucide (ISC) as thin square-ended lines in Blueprint, hiddenIcons.tsx in the two hidden ones.
import type { CSSProperties } from 'react'
import {
  ArrowDownUp, ArrowLeft, ArrowRight, BookOpen, Calendar as LuDate, Check as LuCheck, ChevronDown as LuDown, CircleDashed, Clock as LuClock, Copy as LuCopy, Gauge as LuGauge, GraduationCap as LuCap, GripVertical, History, House as LuHouse, Info as LuInfo, Layers, ListOrdered, LoaderCircle, LogOut,
  Mail, Minus as LuMinus, Palette, PanelLeft, Pencil as LuPencil, Pipette as LuPipette, Plug, Plus as LuPlus, ShieldCheck, SlidersHorizontal, SquareCheckBig, TextAlignStart, User as LuUser, X as LuX, type LucideIcon,
} from 'lucide-react'
import { ALL_THEMES, useUi } from '../data/DataProvider.tsx'
import { HiddenIcon, type HiddenName } from './hiddenIcons.tsx'

type P = { size?: number; /** These two are for the hidden themes. */ weight?: 'regular' | 'bold' | 'fill'; color?: string; className?: string; style?: CSSProperties }
/** size is tenths of a rem (19 = 1.9rem), so icons scale with the text. */
const mk = (name: HiddenName, Lu: LucideIcon, dflt: number) => function ThemeIcon({ size = dflt, ...p }: P) {
  const { theme } = useUi().ui
  if (ALL_THEMES && theme !== 'blueprint') return <HiddenIcon name={name} theme={theme} size={size} {...p} />
  return <Lu size={`${size / 9}rem`} strokeWidth={1.6} strokeLinecap="square" strokeLinejoin="miter" aria-hidden className={p.className} style={p.style} />
}

export const ChevronLeft = mk('ChevronLeft', ArrowLeft, 16)
export const ChevronRight = mk('ChevronRight', ArrowRight, 16)
export const ChevronDown = mk('ChevronDown', LuDown, 14)
export const Plus = mk('Plus', LuPlus, 16)
export const Pencil = mk('Pencil', LuPencil, 14)
export const Grip = mk('Grip', GripVertical, 14)
export const Check = mk('Check', LuCheck, 13)
export const Close = mk('Close', LuX, 13)
export const Copy = mk('Copy', LuCopy, 16)
export const InfoIcon = mk('InfoIcon', LuInfo, 13)
export const DateIcon = mk('DateIcon', LuDate, 13)
export const ClockIcon = mk('ClockIcon', LuClock, 13)
export const BarsIcon = mk('BarsIcon', TextAlignStart, 16)
export const GaugeIcon = mk('GaugeIcon', LoaderCircle, 16)
export const RingsIcon = mk('RingsIcon', CircleDashed, 16)
export const Gear = mk('Gear', SlidersHorizontal, 16)
/** Used / left toggle: plus = showing used, minus = showing remaining. */
export const UsedIcon = mk('UsedIcon', LuPlus, 16)
export const LeftIcon = mk('LeftIcon', LuMinus, 16)
export const CapIcon = mk('CapIcon', LuCap, 16)
export const CollapseIcon = mk('CollapseIcon', PanelLeft, 16)
export const Pipette = mk('Pipette', LuPipette, 15)
export const StackIcon = mk('StackIcon', Layers, 16)
export const SignOutIcon = mk('SignOutIcon', LogOut, 16)
export const HistoryIcon = mk('HistoryIcon', History, 16)
export const SheetIcon = mk('SheetIcon', ArrowDownUp, 16)

// Page selector icons (top bar and Liquid sidebar).
export const HomeIcon = mk('HomeIcon', LuHouse, 16)
export const ChecklistIcon = mk('ChecklistIcon', SquareCheckBig, 16)
export const MailIcon = mk('MailIcon', Mail, 16)
export const PlannerIcon = mk('PlannerIcon', ListOrdered, 16)

/** The settings sections, and the rows that open them in the menu under your name. Blueprint draws them; Liquid has its tiles. */
export const SECTION_ICONS = {
  profile: mk('profile', LuUser, 16), signin: mk('signin', ShieldCheck, 16), classes: mk('classes', BookOpen, 16), calendar: mk('calendar', LuDate, 16),
  plan: mk('plan', ListOrdered, 16), emails: mk('emails', Mail, 16), usage: mk('usage', LuGauge, 16), data: mk('data', Plug, 16), appearance: mk('appearance', Palette, 16), about: mk('about', LuInfo, 16),
}
