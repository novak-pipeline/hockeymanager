/** Filters for the staff Job Market (queue 11b). Pure: the screen holds the state, this answers who stays on the list. */
import type { StaffDealRole, StaffMarketRowView } from '../../engine/career/views'

export type AttrFloor = { key: string; min: number }

export interface StaffFilters {
  text: string
  role: StaffDealRole | 'all' | 'former'
  stars: number
  /** Most a season, in dollars. 0: any. `budget`: what the owner still has. */
  price: number | 'budget'
  /** What a scout knows best, or what anybody else is a specialist in. '': any. */
  knows: string
  /** Scouts: fewest seasons in the game. 0: any. */
  seasons: number
  attrs: AttrFloor[]
}

export const DEFAULT_STAFF_FILTERS: StaffFilters = { text: '', role: 'all', stars: 0, price: 0, knows: '', seasons: 0, attrs: [] }

export const knowsOf = (r: StaffMarketRowView): string => r.region || r.specialty || ''

export function filterStaff(rows: readonly StaffMarketRowView[], f: StaffFilters, money: { left: number; coachCeiling: number }): StaffMarketRowView[] {
  const q = f.text.trim().toLowerCase()
  return rows.filter((r) => {
    if (f.role === 'former' ? !r.former : f.role !== 'all' && r.role !== f.role) return false
    if (r.stars < f.stars) return false
    // The owner pays the head coach himself, so the staff budget never rules one out.
    if (f.price === 'budget' ? r.ask > (r.role === 'headCoach' ? money.coachCeiling : money.left) : f.price > 0 && r.ask > f.price) return false
    if (f.knows && knowsOf(r) !== f.knows) return false
    if (f.seasons > 0 && !(r.seasons !== undefined && r.seasons >= f.seasons)) return false
    // A man the job never measures on that line cannot pass a floor on it.
    if (f.attrs.some((a) => (r.attributes[a.key] ?? 0) < a.min)) return false
    return !q || [r.name, r.job, knowsOf(r), r.system, r.was, r.demeanor].some((s) => s?.toLowerCase().includes(q))
  })
}

/** Filters in use, the job tabs and the search box apart. */
export function activeStaffFilters(f: StaffFilters): number {
  return Number(f.stars > 0) + Number(f.price !== 0) + Number(f.knows !== '') + Number(f.seasons > 0) + f.attrs.length
}
