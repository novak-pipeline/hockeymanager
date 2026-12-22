/**
 * SCOUTING TRIPS — the big weeks as scouting stops (docs/SCOUTING-AUDIT.md, gap 2).
 *
 * The GM can send a scout to the World Juniors, the U18 Worlds, the Summer U18
 * Cup, the draft combine, or a junior league's playoffs. While he is there his
 * brief waits (the time cost), the trip comes out of a season travel budget
 * (the money cost), and he sees the whole field at once: every kid who dressed
 * gets a real look from him, and each of them lands on his own board with his
 * own opinion. With nobody of ours in the building the department still has
 * the broadcast and the box scores, which is a thinner read.
 *
 * PURE: the career layer finds the events, the rosters and the lines; this
 * module books, charges, applies the look and writes the report. Deterministic.
 * Report prose follows the game-writing skill (scout voice, facts passed in).
 */
import type { ScoutingState, ScoutTrip, ScoutTripEvent } from '@domain/scouting'
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderTemplate } from '@engine/story/contentEngine'
import { pickStable } from '@engine/story/prose'
import { addKnowledge, eyesOn, knowledgeCapFor, knowledgeOf, recordJudgment } from './scouting'

/** A season's travel money for the scouting department. */
export const TRAVEL_BUDGET = 250_000

export const TRIP_COST: Record<ScoutTripEvent, number> = {
  worldJuniors: 70_000,
  u18Worlds: 55_000,
  u18Summer: 40_000,
  combine: 30_000,
  playoffs: 35_000,
}

/**
 * What a look is worth (knowledge floors). `scout` = one of ours in the
 * building; `tv` = the broadcast and the box scores only. Standouts (the
 * leaders, the all-stars, a playoff point-a-game) are studied closer.
 */
export const TRIP_LOOK: Record<ScoutTripEvent, { scout: [number, number]; tv: [number, number] }> = {
  worldJuniors: { scout: [62, 80], tv: [35, 55] },
  u18Worlds: { scout: [56, 76], tv: [25, 45] },
  u18Summer: { scout: [52, 72], tv: [22, 40] },
  combine: { scout: [0, 0], tv: [0, 0] }, // the combine's own per-kid boosts apply (tentpoles.runCombine)
  playoffs: { scout: [50, 70], tv: [0, 0] },
}

/** Share of the combine's knowledge boosts a club gets with nobody there. */
export const COMBINE_TV_SHARE = 0.6

export function travelSpent(state: ScoutingState, year: number): number {
  return state.travel && state.travel.year === year ? state.travel.spent : 0
}

export function travelLeft(state: ScoutingState, year: number): number {
  return Math.max(0, TRAVEL_BUDGET - travelSpent(state, year))
}

/** Scouts at an event right now: their daily brief waits. */
export function awayScoutIds(state: ScoutingState): Set<string> {
  return new Set((state.trips ?? []).filter((t) => t.status === 'away').map((t) => t.scoutId))
}

/** The scout's live booking (booked or away), if any. One trip at a time. */
export function liveTripOf(state: ScoutingState, scoutId: string): ScoutTrip | undefined {
  return (state.trips ?? []).find((t) => t.scoutId === scoutId && t.status !== 'done')
}

export interface BookArgs {
  scoutId: string
  event: ScoutTripEvent
  competitionId?: string
  year: number
  label: string
}

/** Book a trip: one live trip per scout, paid from this season's budget. */
export function bookTrip(state: ScoutingState, a: BookArgs): { ok: boolean; message?: string } {
  if (liveTripOf(state, a.scoutId)) return { ok: false, message: 'He already has a trip booked.' }
  const dup = (state.trips ?? []).some((t) => t.year === a.year && t.event === a.event && t.status !== 'done' &&
    (t.competitionId ?? '') === (a.competitionId ?? '') && t.scoutId === a.scoutId)
  if (dup) return { ok: false, message: 'Already booked.' }
  const cost = TRIP_COST[a.event]
  if (travelLeft(state, a.year) < cost) return { ok: false, message: 'Not enough left in the travel budget.' }
  const trip: ScoutTrip = {
    scoutId: a.scoutId, event: a.event, year: a.year, label: a.label, cost, status: 'booked',
    ...(a.competitionId ? { competitionId: a.competitionId } : {}),
  }
  state.trips = [...(state.trips ?? []), trip]
  state.travel = { year: a.year, spent: travelSpent(state, a.year) + cost }
  return { ok: true }
}

/** Call a booked trip off before he leaves: the money comes back. */
export function cancelTrip(state: ScoutingState, scoutId: string): { ok: boolean; message?: string } {
  const t = (state.trips ?? []).find((x) => x.scoutId === scoutId && x.status === 'booked')
  if (!t) return { ok: false, message: 'No trip to cancel.' }
  state.trips = (state.trips ?? []).filter((x) => x !== t)
  if (state.travel && state.travel.year === t.year) state.travel = { year: t.year, spent: Math.max(0, state.travel.spent - t.cost) }
  return { ok: true }
}

/** Season rollover: refund bookings for events that never came, drop old done trips. */
export function rollTrips(state: ScoutingState, newYear: number): void {
  state.trips = (state.trips ?? []).filter((t) => t.status === 'done' ? t.year >= newYear - 1 : t.year >= newYear)
  if (state.travel && state.travel.year < newYear) state.travel = { year: newYear, spent: 0 }
}

/**
 * A scout's look at a whole field: every player gets at least the floor (more
 * for the standouts), the scout's judgment is recorded, and each player goes
 * into his own viewing history (so he files an opinion on all of them).
 * Returns how many reads it raised.
 */
export function applyTripLook(
  state: ScoutingState,
  scout: { scoutId: string; judgment: number },
  ids: readonly string[],
  floors: [number, number],
  standouts: ReadonlySet<string>,
): number {
  let raised = 0
  for (const id of ids) {
    // A tournament look is still one man's look: it fills the file only as far as his eye adds one.
    const eyes = eyesOn(state, id)
    const cap = knowledgeCapFor(eyes.length + (eyes.includes(scout.scoutId) ? 0 : 1))
    const floor = Math.min(cap, standouts.has(id) ? floors[1] : floors[0])
    const cur = knowledgeOf(state, id)
    if (floor > cur) {
      addKnowledge(state, id, floor - cur)
      raised++
    }
    recordJudgment(state, id, scout.judgment)
  }
  recordSaw(state, scout.scoutId, ids)
  return raised
}

/** Add players to a scout's viewing history. */
export function recordSaw(state: ScoutingState, scoutId: string, ids: readonly string[]): void {
  const hist = state.scoutHistory ?? []
  const row = hist.find(([sid]) => sid === scoutId)
  if (row) {
    const set = new Set(row[1])
    for (const id of ids) set.add(id)
    row[1] = [...set]
  } else {
    hist.push([scoutId, [...new Set(ids)]])
  }
  state.scoutHistory = hist
}

/** The public look at a youth tournament (TV and box scores): a floor, no history. */
export function applyTvLook(state: ScoutingState, ids: readonly string[], floors: [number, number], standouts: ReadonlySet<string>): void {
  for (const id of ids) {
    const floor = standouts.has(id) ? floors[1] : floors[0]
    const cur = knowledgeOf(state, id)
    if (floor > cur) addKnowledge(state, id, floor - cur)
  }
}

/* ─────────────────────── junior playoffs move stock ─────────────────────── */

export interface PlayoffLine { playerId: string; position: string; gp: number; pts: number; sv?: number; sa?: number }

/** Board bump (value points) from a draft-year kid's league playoffs: a few
 *  spots at most, like the U18 stops (showcase.ts), never a round. */
export const PLAYOFF_STOCK_RANGE = { min: -1, max: 4 } as const

export function playoffStock(lines: readonly PlayoffLine[], champions: ReadonlySet<string>): Map<string, number> {
  const out = new Map<string, number>()
  for (const l of lines) {
    if (l.gp < 4) continue
    let g = 0
    if (l.position === 'G') {
      const sv = (l.sa ?? 0) > 0 ? (l.sv ?? 0) / (l.sa ?? 1) : 0
      if (sv >= 0.93) g = 2
      else if (sv >= 0.915) g = 1
      else if (sv > 0 && sv < 0.87) g = -1
    } else {
      const ppg = l.pts / l.gp
      if (ppg >= 1.4) g = 3
      else if (ppg >= 1.0) g = 2
      else if (ppg >= 0.7) g = 1
      else if (l.pts === 0 && l.gp >= 5) g = -1
    }
    if (champions.has(l.playerId) && g >= 1) g += 1
    g = Math.max(PLAYOFF_STOCK_RANGE.min, Math.min(PLAYOFF_STOCK_RANGE.max, g))
    if (g !== 0) out.set(l.playerId, g)
  }
  return out
}

/* ─────────────────────── the trip report ─────────────────────── */

export interface TripReportKid {
  playerId: string
  name: string
  /** "SWE, D" or "London, C". */
  tag: string
  /** "4G 5A in 7 games" — omitted when we have no line from the event. */
  line?: string
  /** His one-line reason (scoutEye.eyeReason). */
  reason: string
  /** His lean vs the room (value points). */
  lean: number
  /** He has no particular view on the kid (his reason is a shrug): never one of
   *  "the ones I came home talking about". */
  flat?: boolean
  /** How the department values the kid (board value; higher first). */
  value: number
}

export interface TripReportArgs {
  scoutName: string
  event: ScoutTripEvent
  label: string
  seen: number
  kids: TripReportKid[]
  key: string
}

const v = (id: string, text: string, conditions?: Record<string, string>): ContentVariant => ({ id, text, ...(conditions ? { conditions } : {}) })

const HEADLINES: ContentVariant[] = [
  v('trip.h1', '{scout} back from the {event}'),
  v('trip.h2', '{scout}\'s notes from the {event}'),
  v('trip.h3', 'Home from the {event}: {scout}\'s report'),
  v('trip.h4', 'What {scout} saw at the {event}'),
]

const OPENERS: ContentVariant[] = [
  v('trip.o1', 'Saw all {n} who dressed. The ones I came home talking about:', { kind: 'tourney' }),
  v('trip.o2', 'All {n} on the rosters are in my file now. The ones that matter:', { kind: 'tourney' }),
  v('trip.o3', 'Eyes on every one of the {n}. Here\'s where I landed.', { kind: 'tourney' }),
  v('trip.o4', '{n} kids, one rink, every shift. My list:', { kind: 'tourney' }),
  v('trip.c1', '{n} kids tested and I sat in on all of it. The ones I moved on:', { kind: 'combine' }),
  v('trip.c2', 'Watched all {n} test and talked to their people. My notes:', { kind: 'combine' }),
  v('trip.c3', 'The whole week, all {n} of them. Who changed my mind:', { kind: 'combine' }),
  v('trip.p1', 'Watched {n} players through the {event}. Who I liked:', { kind: 'playoffs' }),
  v('trip.p2', 'I followed the {event} start to finish, {n} players in my file. The names:', { kind: 'playoffs' }),
  v('trip.p3', 'Spring hockey tells you things. {n} players seen; the ones worth our time:', { kind: 'playoffs' }),
]

const COOLER: ContentVariant[] = [
  v('trip.x1', 'Cooler than the book on {name}. {reason}'),
  v('trip.x2', 'I\'d slow down on {name}. {reason}'),
  v('trip.x3', 'Not with the crowd on {name}. {reason}'),
]

const NOBODY: ContentVariant[] = [
  v('trip.n1', 'Nobody in the draft pool there moved me. File is updated on all {n}.'),
  v('trip.n2', 'No new names worth your time. All {n} are in the file.'),
  v('trip.n3', 'Quiet week for us. I saw all {n}; nothing changes my list.'),
]

const kindOf = (e: ScoutTripEvent): string => (e === 'combine' ? 'combine' : e === 'playoffs' ? 'playoffs' : 'tourney')

/**
 * The scout's report: up to three kids he came home higher on (best value +
 * his lean first) and one he is cooler on than the book. Empty kids → a short
 * note that the file is updated.
 */
export function tripReport(a: TripReportArgs): { headline: string; body: string; leadId?: string } {
  const slots = { scout: a.scoutName, event: a.label, n: String(a.seen) }
  const headline = renderTemplate(pickStable(HEADLINES, {}, `${a.key}:h`)!.text, slots)
  const liked = a.kids.filter((k) => k.lean >= 1 && !k.flat).sort((x, y) => (y.value + y.lean * 1.5) - (x.value + x.lean * 1.5)).slice(0, 3)
  const cooler = a.kids.filter((k) => k.lean <= -2 && !k.flat && !liked.includes(k)).sort((x, y) => y.value - x.value)[0]
  if (liked.length === 0 && !cooler) {
    return { headline, body: renderTemplate(pickStable(NOBODY, {}, `${a.key}:n`)!.text, slots) }
  }
  const open = renderTemplate(pickStable(OPENERS, { kind: kindOf(a.event) }, `${a.key}:o`)!.text, slots)
  const rows = liked.map((k) => `${k.name} (${k.tag}${k.line ? `, ${k.line}` : ''}): ${k.reason}`)
  const parts = [open, ...rows]
  if (cooler) parts.push(renderTemplate(pickStable(COOLER, {}, `${a.key}:x`)!.text, { name: cooler.name, reason: cooler.reason }))
  const lead = liked[0] ?? cooler
  return { headline, body: parts.join('\n'), ...(lead ? { leadId: lead.playerId } : {}) }
}

export const TRIP_POOLS = { HEADLINES, OPENERS, COOLER, NOBODY }
