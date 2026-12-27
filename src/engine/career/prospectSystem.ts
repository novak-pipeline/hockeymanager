/**
 * "In the system" (work queue L): every prospect the organisation holds,
 * wherever he plays, with the move the rules allow today, and the next-season
 * lineup board the GM pencils them into.
 *
 * View shapes plus the pure depth-chart builder. The career layer gathers the
 * facts (career.getProspectSystem / getRosterPlan); the rules live in
 * engine/league/prospectMoves.ts. A pencilled plan is planning only: nothing
 * here signs, moves or pays anyone.
 */
import type { ArchetypeInfo } from './views'

export interface SystemProspectRow {
  playerId: string
  name: string
  position: string
  age: number
  faceId?: string
  /** Player type (Sniper, Playmaker, Shutdown D...). */
  archetype?: ArchetypeInfo
  /** League abbreviation ("OHL", "NCAA", "SHL"), or "None" with no club. */
  league: string
  /** Club name, or "No club". */
  club: string
  /** NCAA class year (1 freshman … 4 senior) for a college player. */
  collegeClass?: number
  gp: number
  goals: number
  assists: number
  points: number
  /** Goalies: save percentage this season, when he has faced shots. */
  savePct?: number
  currentStars: number
  potentialStars: number
  /** Ceiling role, e.g. "Top-six F". */
  projection: string
  signed: boolean
  /** "Entry-level · 3 yrs" or "Unsigned · rights to June 1, 2027". */
  contractLine: string
  /** "In season", "Season over"... */
  seasonLabel: string
  nhl: { ok: boolean; why: string }
  ahl: { ok: boolean; why: string; via?: 'ato' | 'assign' | 'teenSlot' }
  needsElc: boolean
  /** A first contract can be offered today (the negotiation screen's own gate). */
  signable?: boolean
  signReason?: string
  /** The nine-game look, when his deal can slide. */
  slideNote?: string
  /** Pencilled into next season's lineup board. */
  pencilled: boolean
  /** Summer: the places he could play next season, his favourite first (work queue 11f). */
  summer?: {
    /** How he takes the GM's advice, in words. */
    trust: string
    /** The club the GM told him to pick. */
    advised?: string
    /** Your one call a summer: still to make (or open), or made. */
    call?: 'open' | 'done'
    options: Array<{ teamId: string; club: string; league: string; stay: boolean; lean: boolean; note: string }>
  }
}

export interface ProspectSystemView {
  /** One line on where the calendar is and what that allows. */
  windowNote: string
  /** The 2026-27 rule: one 19-year-old major-junior player in the AHL a season. */
  teenSlot: { rule: boolean; heldBy?: string }
  rows: SystemProspectRow[]
}

/* ───────────────────────── the lineup board ───────────────────────── */

export type PlanGroup = 'F' | 'D' | 'G'

export interface PlanSlotDef {
  key: string
  label: string
  group: PlanGroup
  /** The position that fits the slot best ('C', 'LW', 'RW'); D and G take any. */
  prefer?: string
}

/** Four forward lines, three pairs, two goalies: the 20 who dress. */
export const PLAN_SLOTS: PlanSlotDef[] = [
  ...[1, 2, 3, 4].flatMap((n) => (['LW', 'C', 'RW'] as const).map((pos) => ({ key: `F${n}${pos}`, label: `${pos} ${n}`, group: 'F' as const, prefer: pos }))),
  ...[1, 2, 3].flatMap((n) => (['L', 'R'] as const).map((side) => ({ key: `D${n}${side}`, label: `${side}D ${n}`, group: 'D' as const }))),
  { key: 'G1', label: 'Starter', group: 'G' },
  { key: 'G2', label: 'Backup', group: 'G' },
]

export const planGroupOf = (pos: string): PlanGroup => (pos === 'G' ? 'G' : pos === 'D' || pos === 'LD' || pos === 'RD' ? 'D' : 'F')

export interface PlanPoolPlayer {
  playerId: string
  position: string
  /** Higher plays higher on the board. */
  score: number
}

/**
 * Fill the board: the GM's own placements first (when the man is still in the
 * pool and the slot is his group), then the best man left at each slot, the
 * position that fits first. Deterministic: ties break on id.
 */
export function buildPlanBoard(pool: PlanPoolPlayer[], manual: Record<string, string>): Record<string, string> {
  const byId = new Map(pool.map((p) => [p.playerId, p]))
  const used = new Set<string>()
  const out: Record<string, string> = {}
  for (const s of PLAN_SLOTS) {
    const id = manual[s.key]
    const p = id ? byId.get(id) : undefined
    if (!p || used.has(p.playerId) || planGroupOf(p.position) !== s.group) continue
    out[s.key] = p.playerId
    used.add(p.playerId)
  }
  const ranked = [...pool].sort((a, b) => b.score - a.score || (a.playerId < b.playerId ? -1 : 1))
  for (const s of PLAN_SLOTS) {
    if (out[s.key]) continue
    const free = ranked.filter((p) => !used.has(p.playerId) && planGroupOf(p.position) === s.group)
    const pick = (s.prefer ? free.find((p) => p.position === s.prefer) : undefined) ?? free[0]
    if (!pick) continue
    out[s.key] = pick.playerId
    used.add(pick.playerId)
  }
  return out
}

export interface RosterPlanPlayer {
  playerId: string
  name: string
  position: string
  age: number
  faceId?: string
  archetype?: ArchetypeInfo
  currentStars: number
  /** Where he is today. */
  source: 'nhl' | 'farm' | 'system'
  /** Today's club when he is not on the big club ("OHL · Owen Sound"). */
  where?: string
  /** What stands between him and this lineup, in a few words. */
  flag?: string
}

export interface RosterPlanSlotView {
  key: string
  label: string
  group: PlanGroup
  playerId?: string
  /** The GM put him here himself. */
  manual: boolean
}

export interface RosterPlanView {
  /** "2027-28" */
  season: string
  slots: RosterPlanSlotView[]
  /** Everyone on the plan: the big club less the men pencilled out, plus the
   *  men pencilled in. The board picks from here. */
  pool: RosterPlanPlayer[]
  /** Big-club men the GM has pencilled out. */
  out: RosterPlanPlayer[]
  /** Farm and system men who can be pencilled in. */
  candidates: RosterPlanPlayer[]
  /** Head counts on the plan. */
  counts: { F: number; D: number; G: number }
  /** Plain-English notes: what the plan still needs. */
  notes: string[]
}

/** The GM's pencil marks, saved with the career. */
export interface RosterPlanState {
  pencilIn: string[]
  pencilOut: string[]
  slots: Record<string, string>
}

export type RosterPlanChange =
  | { op: 'pencilIn'; playerId: string }
  | { op: 'pencilOut'; playerId: string }
  | { op: 'restore'; playerId: string }
  | { op: 'slot'; slot: string; playerId: string | null }
  | { op: 'reset' }

/** Apply one change to the pencil marks. Pure; returns a new state. */
export function applyPlanChange(state: RosterPlanState, change: RosterPlanChange): RosterPlanState {
  const next: RosterPlanState = { pencilIn: [...state.pencilIn], pencilOut: [...state.pencilOut], slots: { ...state.slots } }
  const dropSlots = (id: string): void => { for (const k of Object.keys(next.slots)) if (next.slots[k] === id) delete next.slots[k] }
  switch (change.op) {
    case 'reset':
      return { pencilIn: [], pencilOut: [], slots: {} }
    case 'pencilIn':
      if (!next.pencilIn.includes(change.playerId)) next.pencilIn.push(change.playerId)
      next.pencilOut = next.pencilOut.filter((x) => x !== change.playerId)
      return next
    case 'pencilOut':
      if (!next.pencilOut.includes(change.playerId)) next.pencilOut.push(change.playerId)
      next.pencilIn = next.pencilIn.filter((x) => x !== change.playerId)
      dropSlots(change.playerId)
      return next
    case 'restore':
      next.pencilIn = next.pencilIn.filter((x) => x !== change.playerId)
      next.pencilOut = next.pencilOut.filter((x) => x !== change.playerId)
      dropSlots(change.playerId)
      return next
    case 'slot':
      if (!PLAN_SLOTS.some((s) => s.key === change.slot)) return next
      if (change.playerId === null) { delete next.slots[change.slot]; return next }
      dropSlots(change.playerId)
      next.slots[change.slot] = change.playerId
      return next
  }
}
