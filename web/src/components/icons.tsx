// SVG paths lifted verbatim from reference/main-layout.dc.html.
import type { SVGProps } from 'react'
type P = SVGProps<SVGSVGElement> & { size?: number }
const base = (size: number): SVGProps<SVGSVGElement> => ({ width: size, height: size, fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', 'aria-hidden': true })

export const ChevronLeft = ({ size = 16, ...p }: P) => <svg viewBox="0 0 24 24" strokeWidth={1.75} strokeLinejoin="round" {...base(size)} {...p}><path d="M15 5l-7 7 7 7" /></svg>
export const ChevronRight = ({ size = 16, ...p }: P) => <svg viewBox="0 0 24 24" strokeWidth={1.75} strokeLinejoin="round" {...base(size)} {...p}><path d="M9 5l7 7-7 7" /></svg>
export const ChevronDown = ({ size = 14, ...p }: P) => <svg viewBox="0 0 24 24" strokeWidth={1.75} strokeLinejoin="round" {...base(size)} {...p}><path d="M5 9l7 7 7-7" /></svg>
export const Plus = ({ size = 16, ...p }: P) => <svg viewBox="0 0 24 24" strokeWidth={1.75} {...base(size)} {...p}><path d="M12 5v14M5 12h14" /></svg>
export const Grip = ({ size = 14, ...p }: P) => <svg viewBox="0 0 16 16" strokeWidth={1.5} {...base(size)} {...p}><path d="M3 5h10M3 8h10M3 11h10" /></svg>
export const Check = ({ size = 13, ...p }: P) => <svg viewBox="0 0 20 20" strokeWidth={2.4} strokeLinejoin="round" {...base(size)} {...p}><path d="M4.5 10.5l3.5 3.5 7.5-8" /></svg>
export const BarsIcon = ({ size = 16, ...p }: P) => <svg viewBox="0 0 20 20" strokeWidth={1.6} {...base(size)} {...p}><rect x="2.5" y="7.5" width="15" height="5" rx="2.5" /><path d="M5 10h5.5" /></svg>
export const GaugeIcon = ({ size = 16, ...p }: P) => <svg viewBox="0 0 20 20" strokeWidth={1.5} {...base(size)} {...p}><path d="M1.5 14H5M2.6 9.8l3.1 1.7M5.8 6.6l1.7 3.1M10 5.5V9M14.2 6.6l-1.7 3.1M17.4 9.8l-3.1 1.7M18.5 14H15" /></svg>
export const RingsIcon = ({ size = 16, ...p }: P) => <svg viewBox="0 0 20 20" strokeWidth={1.6} {...base(size)} {...p}><circle cx="10" cy="10" r="7.5" /><circle cx="10" cy="10" r="3.75" /></svg>
export const Gear = ({ size = 16, ...p }: P) => <svg viewBox="0 0 24 24" strokeWidth={1.6} strokeLinejoin="round" {...base(size)} {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
/** Used / left toggle: a pill outline with + (showing used) or − (showing remaining) centered inside. */
export const UsedIcon = ({ size = 16, ...p }: P) => <svg viewBox="0 0 20 20" strokeWidth={1.6} {...base(size)} {...p}><path d="M4.6 7.4v5.2M2 10h5.2M11.6 6l-3.2 8M13 10h5.2" /></svg>
export const LeftIcon = ({ size = 16, ...p }: P) => <svg viewBox="0 0 20 20" strokeWidth={1.6} {...base(size)} {...p}><path d="M4.6 7.4v5.2M2 10h5.2M11.6 6l-3.2 8M13 10h5.2" /></svg>

export const CapIcon = ({ size = 16, ...p }: P) => <svg viewBox="0 0 24 24" strokeWidth={1.5} strokeLinejoin="round" {...base(size)} {...p}><path d="M2 9.5 12 4.5l10 5-10 5z" /><path d="M6 11.5v4.8c0 1.5 3 2.9 6 2.9s6-1.4 6-2.9v-4.8" /></svg>
/** Calendar page showing today's date. */
export const CalendarIcon = ({ size = 16, day, ...p }: P & { day: number }) => <svg viewBox="0 0 24 24" strokeWidth={1.5} strokeLinejoin="round" {...base(size)} {...p}><rect x="3" y="5" width="18" height="16" rx="2.5" /><path d="M3 9.8h18M8 3v4M16 3v4" /><text x="12" y="18.6" fontSize="7.5" fontWeight="600" textAnchor="middle" fill="currentColor" stroke="none">{day}</text></svg>

// Page selector icons (top bar).
export const HomeIcon = ({ size = 16, ...p }: P) => <svg viewBox="0 0 20 20" strokeWidth={1.5} strokeLinejoin="round" {...base(size)} {...p}><path d="M3 9.5 10 3.8l7 5.7M5 8.2V16.5h10V8.2" /></svg>
export const ChecklistIcon = ({ size = 16, ...p }: P) => <svg viewBox="0 0 20 20" strokeWidth={1.5} strokeLinejoin="round" {...base(size)} {...p}><path d="M2.8 5.2l1.4 1.4 2.3-2.4M2.8 10.2l1.4 1.4 2.3-2.4M2.8 15.2l1.4 1.4 2.3-2.4M9.5 5.5H17M9.5 10.5H17M9.5 15.5H17" /></svg>
export const MailIcon = ({ size = 16, ...p }: P) => <svg viewBox="0 0 20 20" strokeWidth={1.5} strokeLinejoin="round" {...base(size)} {...p}><rect x="2.5" y="4.5" width="15" height="11" rx="2" /><path d="M3.2 5.8 10 10.8l6.8-5" /></svg>
export const PlannerIcon = ({ size = 16, ...p }: P) => <svg viewBox="0 0 20 20" strokeWidth={1.5} strokeLinejoin="round" {...base(size)} {...p}><path d="M4 3.8v12.4M2.2 14.4 4 16.2l1.8-1.8M8.5 5H17M8.5 10H15M8.5 15H13" /></svg>
