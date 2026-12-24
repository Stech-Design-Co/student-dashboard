/** The sidebar's width in rem. Icons only is one width; with names it goes from NAV_MIN to NAV_MAX. */
export const NAV_ICONS = 6.2, NAV_MIN = 14, NAV_MAX = 19.5 /* under 20, the first default: saved everywhere, it now counts as no choice */, NAV_DEFAULT = 17
/** Let go narrower than this and it settles on icons only. */
const FOLD = 10

export interface Nav { navOpen: boolean; navWidth: number }
export const validNavWidth = (v: unknown): number => (typeof v === 'number' && v >= NAV_MIN && v <= NAV_MAX ? v : NAV_DEFAULT)
export const shownWidth = ({ navOpen, navWidth }: Nav): number => (navOpen ? navWidth : NAV_ICONS)
/** Where it comes to rest when let go at w. Folding keeps the width it had, for when it opens again. */
export const settle = (w: number, was: Nav): Nav =>
  (w < FOLD ? { ...was, navOpen: false } : { navOpen: true, navWidth: Math.round(Math.min(NAV_MAX, Math.max(NAV_MIN, w)) * 10) / 10 })
/** One arrow key: a step narrower or wider, with icons only as the last step. */
export const nudge = (dir: -1 | 1, was: Nav): Nav => {
  if (!was.navOpen) return dir < 0 ? was : { navOpen: true, navWidth: NAV_MIN }
  return was.navWidth === NAV_MIN && dir < 0 ? { ...was, navOpen: false } : settle(Math.max(NAV_MIN, was.navWidth + dir), was)
}
