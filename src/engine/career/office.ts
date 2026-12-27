/**
 * The Office — collectibles, challenges and the room's evolution (docs/THE-OFFICE.md, Phase 1).
 *
 * The GM's office fills up with things the career actually earned. Every item is derived from real
 * career state (the chronicle, the record book, box scores, the standings) at the moment it is
 * earned, and its plaque + card are written ONCE and stored, so it survives chronicle pruning and
 * rollovers (like Wrapped cards).
 *
 * Rules (the "fun over realism" memory, docs/THE-OFFICE.md §3):
 *  - ZERO sim impact. This module only reads what other systems did.
 *  - User involvement is the gate: an item exists only for the user's club / org.
 *  - No punishment items, no failure states, no challenge rewards churn or a weakened roster, and
 *    autopilot seasons count exactly like manual ones (nothing here knows who pressed Continue).
 *
 * Career owns an OfficeState (persisted as the additive `CareerSnapshot.office`) and calls the
 * `office*` hooks below at the points where the facts exist; each hook is pure over its inputs.
 */
import type { ChronicleEvent, ChronicleAsset } from '@engine/story/chronicle'
import { OFFICE_COPY, writeCollectible, ordinalOf, gamesIntoCareer, type CopyKey, type Facts } from '@engine/story/officeCopy'
import { plural, prosaicList } from '@engine/story/prose'
import { dayToDateISO } from './views'
import { spokenRank } from '@engine/league/tiers'
import { seasonLabel } from '@engine/shared/seasonLabel'
import { pointsShare } from '@engine/league/customRules'

/* ────────────────────────── naming (never hard-coded trademarks) ────────────────────────── */

/**
 * Display names for trophies and awards. The vanilla (fictional) DB uses its own names; a
 * real-roster mod supplies the real ones through `ModDatabase.rules.trophyNames` → `League.trophyNames`.
 * Keys: 'championship', 'bestRecord', 'conference', 'playoffMvp', plus any season award id the
 * engine uses ('Most Valuable Player', 'Art Ross Trophy', 'Rookie of the Year', …).
 */
export interface OfficeNames {
  championship: string
  bestRecord: string
  playoffMvp: string
  award(id: string): string
}

/** The engine's internal award ids → the fictional DB's own names. */
const VANILLA_AWARDS: Record<string, string> = {
  'Most Valuable Player': 'Most Valuable Player',
  'Art Ross Trophy': 'Scoring Title',
  'Top Goal Scorer': 'Top Goal Scorer',
  'Best Playmaker': 'Best Playmaker',
  'Best Defenseman': 'Best Defenceman',
  'Rookie of the Year': 'Rookie of the Year',
  'Best Goaltender': 'Best Goaltender',
  'Playoff MVP': 'Playoff MVP Award',
}

/** "Continental Hockey League" → "Continental Cup"; anything unusual → "Championship Cup". */
function cupFromLeagueName(leagueName: string | undefined): string {
  const m = /^([A-Z][a-z]+) (?:Hockey )?League$/.exec((leagueName ?? '').trim())
  return m ? `${m[1]} Cup` : 'Championship Cup'
}

export function officeNames(leagueName: string | undefined, overrides?: Record<string, string>): OfficeNames {
  const o = overrides ?? {}
  return {
    championship: o['championship'] ?? cupFromLeagueName(leagueName),
    bestRecord: o['bestRecord'] ?? 'Regular Season Shield',
    playoffMvp: o['playoffMvp'] ?? 'Playoff MVP Award',
    award: (id) => o[id] ?? (id === 'Playoff MVP' ? o['playoffMvp'] : undefined) ?? VANILLA_AWARDS[id] ?? id,
  }
}

/* ────────────────────────── slots ────────────────────────── */

export type SlotAffinity = 'case' | 'puck' | 'centre' | 'trophy' | 'top' | 'wide' | 'frame' | 'shelf' | 'pennant' | 'desk'

/** Stands in the puck case: 4 bays × 2 tiers × 4. Beyond this the case keeps the best and the hub lists all. */
export const CASE_CAPACITY = 32
export function caseSlotId(i: number): string { return `case_${String(i).padStart(2, '0')}` }

/**
 * The canonical slot table. Positions live in the art's manifest (scripts/blender/office/
 * build_office.py writes the same ids); the engine only needs ids, affinities and an order
 * (eye level / most visible first within an affinity).
 */
export const OFFICE_SLOTS: ReadonlyArray<{ id: string; affinity: SlotAffinity }> = [
  { id: 'centre', affinity: 'centre' },
  ...['trophy_00', 'trophy_01', 'trophy_30', 'trophy_31'].map((id) => ({ id, affinity: 'trophy' as const })),
  ...['top_00', 'top_01', 'top_30', 'top_31'].map((id) => ({ id, affinity: 'top' as const })),
  { id: 'wide', affinity: 'wide' },
  // The puck case (docs/OFFICE-10X-PLAN.md §2.3): the bottom row of the trophy wall is one glass-front
  // case, four bays of two tiers by four stands. Slots run in reading order (bay by bay, top tier
  // first, left to right); placeItems fills them oldest first so a long career reads as a timeline.
  ...Array.from({ length: CASE_CAPACITY }, (_, i) => ({ id: caseSlotId(i), affinity: 'case' as const })),
  ...[0, 1, 2, 3].map((i) => ({ id: `pennant_${i}`, affinity: 'pennant' as const })),
  ...[0, 1].map((i) => ({ id: `frame_${i}`, affinity: 'frame' as const })),
  ...[1, 0, 2].map((i) => ({ id: `shelf_${i}`, affinity: 'shelf' as const })),
  ...[0, 1].map((i) => ({ id: `desk_${i}`, affinity: 'desk' as const })),
]

/** Which niche nameplate a slot sits behind (for the engraved category label). */
export function nicheOfSlot(slotId: string): string | null {
  const m = /^(?:rail|trophy|top)_(\d)\d$/.exec(slotId)
  if (m) return `${slotId.startsWith('rail') ? 0 : slotId.startsWith('trophy') ? 1 : 2}${m[1]}`
  if (slotId === 'centre') return '11'
  if (slotId === 'wide') return '21'
  return null
}

/* ────────────────────────── types ────────────────────────── */

export type CollectibleKind =
  | 'milestonePuck' | 'firstGoal' | 'firstGame' | 'draftPhoto' | 'divisionTitle' | 'bestRecord'
  | 'conferenceTitle' | 'cup' | 'bigTrade' | 'award' | 'recordBroken' | 'streak' | 'retiredNumber'
  | 'soulMoment' | 'keptPromise' | 'challenge'

/** What the renderer draws for an item (procedural kit in src/render3d/office/officeItems.ts). */
export type ItemModel =
  | 'puck' | 'puckGold' | 'cup' | 'trophy' | 'shield' | 'pennant' | 'frame' | 'photo' | 'polaroid'
  | 'whiteboard' | 'sweater' | 'stick' | 'letter' | 'ringBox' | 'mask' | 'phone' | 'nameplates'
  | 'lineupCard' | 'newspaper' | 'blueprint' | 'miniTrophy' | 'letterC' | 'puckDome'

export interface CollectibleItem {
  id: string
  kind: CollectibleKind
  year: number
  day: number
  playerIds: string[]
  teamIds: string[]
  chronicleId?: string
  /** The facts the text was written from (names, dates, numbers). */
  facts: Record<string, string | number>
  plaque: string
  card: string
  model: ItemModel
  /** Preferred slot affinities, in order. */
  affinity: SlotAffinity[]
  /** Wall priority: the wall keeps the best of each kind (Cups first, then records, awards, titles, milestones). */
  rank: number
  /** For challenge rewards. */
  challengeId?: string
  /** Hindsight sticker added at a later Wrapped (big trades). */
  sticker?: { verdict: 'won' | 'lost'; text: string; gold: boolean }
  /** Accent colour hints for the renderer (team primary/secondary as 0xRRGGBB). */
  colors?: { primary: number; secondary: number }
}

export interface ChallengeProgress {
  done: boolean
  year?: number
  itemId?: string
}

interface SeasonLedger {
  year: number
  /** pid → [gp, goals, assists] for the user's club this regular season */
  lines: Array<[string, [number, number, number]]>
  /** pid → playoff points for the user's club */
  playoffPts: Array<[string, number]>
  rivalId: string | null
  rivalW: number
  rivalL: number
  tradeValues: number[]
  tradeRequests: number
  feuds: number
  promisesMet: number
  promisesMissed: number
}

export interface OfficeState {
  version: 1
  startYear: number
  /** Last chronicle counter scanned. */
  cursor: number
  items: CollectibleItem[]
  /** slotId → itemId, recomputed whenever the wall changes. */
  slots: Record<string, string>
  /** Item ids earned but not yet looked at (the box on the desk). */
  fresh: string[]
  challenges: Record<string, ChallengeProgress>
  /** Earned-trigger keys, so nothing is awarded twice. */
  keys: string[]
  /** Your draft picks: pid → [year, round, overall]. */
  picks: Array<[string, [number, number, number]]>
  /** Players brought in on your watch: pid → [year, day, via, deadline 0/1]. */
  acquired: Array<[string, [number, number, string, number]]>
  /** Career ledgers for the user's club: pid → [gp, goals, assists]. */
  forYou: Array<[string, [number, number, number]]>
  season: SeasonLedger
  /** One row per finished season under this GM. */
  history: Array<{ year: number; ptsPct: number; rank: number; teams: number; playoffs: boolean; divisionWin: boolean; cup: boolean; promisesMet: number; promisesMissed: number; rivalSeries: boolean }>
  captain: { id: string; seasons: number; named: boolean } | null
  /** Players who have played for your AHL affiliate. */
  farm: string[]
  /** Live runs. */
  teamRun: { n: number; startDay: number; startYear: number; firstOpp: string; lastDay: number }
  pointRuns: Array<[string, { n: number; startDay: number; g: number; a: number; lastDay: number }]>
  shutoutRuns: Array<[string, { n: number; opps: string[]; saves: number; po?: boolean }]>
  /** Games managed (drives the day-one boxes). */
  gamesManaged: number
  /** Hindsight subjects already folded into stickers / challenge #5. */
  hindsightSeen: string[]
  /** The final's facts, held for the chronicle scan that writes the Cup item. */
  pendingCup?: CupFacts
  /** Shutouts in the user's colours: pid → count (milestone share for the shutout tiers). */
  soForYou?: Array<[string, number]>
  /** Rolling trade values across seasons (the top-5% bar needs a sample before the 20th trade). */
  tradeValuesAll?: number[]
}

export function emptyOffice(year: number): OfficeState {
  return {
    version: 1, startYear: year, cursor: 0, items: [], slots: {}, fresh: [], challenges: {}, keys: [],
    picks: [], acquired: [], forYou: [], season: emptySeason(year, null), history: [], captain: null,
    farm: [], teamRun: { n: 0, startDay: 0, startYear: year, firstOpp: '', lastDay: 0 }, pointRuns: [],
    shutoutRuns: [], gamesManaged: 0, hindsightSeen: [],
  }
}

function emptySeason(year: number, rivalId: string | null): SeasonLedger {
  return { year, lines: [], playoffPts: [], rivalId, rivalW: 0, rivalL: 0, tradeValues: [], tradeRequests: 0, feuds: 0, promisesMet: 0, promisesMissed: 0 }
}

/* ────────────────────────── the world the hooks read ────────────────────────── */

export interface OfficeWorld {
  year: number
  userTeamId: string
  names: OfficeNames
  /** "Nov 12, 2026" for a match day of a season (0 = an offseason date). */
  dateLabel(year: number, day: number): string
  team(id: string): { name: string; abbr: string; short: string; colors?: { primary: number; secondary: number } } | null
  player(id: string): { name: string; pos: string; age: number; nationality?: string } | null
  /** Career NHL games played (all clubs) — for "first game" and "one club man". */
  careerGp(id: string): number
}

/* ────────────────────────── small helpers ────────────────────────── */

const getMap = <V>(arr: Array<[string, V]>, k: string): V | undefined => arr.find(([id]) => id === k)?.[1]
function setMap<V>(arr: Array<[string, V]>, k: string, v: V): void {
  const i = arr.findIndex(([id]) => id === k)
  if (i >= 0) arr[i] = [k, v]
  else arr.push([k, v])
}

const POS_LONG: Record<string, string> = { C: 'centre', LW: 'left winger', RW: 'right winger', D: 'defenceman', G: 'goaltender', F: 'forward' }

export { seasonLabel }

const MODEL_AFFINITY: Record<ItemModel, SlotAffinity[]> = {
  // every milestone and first-goal puck lives in the puck case, nowhere else
  puck: ['case'], puckGold: ['case'], puckDome: ['trophy', 'top', 'shelf'], cup: ['centre', 'trophy'], trophy: ['trophy', 'top', 'shelf'],
  shield: ['trophy', 'top', 'frame'], pennant: ['pennant', 'frame'], frame: ['frame', 'top', 'trophy', 'shelf'],
  photo: ['frame', 'top', 'trophy', 'shelf'], polaroid: ['shelf', 'top', 'frame'], whiteboard: ['frame', 'top', 'trophy', 'shelf'],
  sweater: ['wide', 'frame', 'top'], stick: ['wide', 'top'], letter: ['desk', 'shelf', 'frame'], ringBox: ['desk', 'shelf'],
  mask: ['top', 'trophy', 'shelf'], phone: ['shelf', 'desk', 'top'], nameplates: ['shelf', 'top'], lineupCard: ['frame', 'shelf', 'desk'],
  newspaper: ['frame', 'top', 'trophy', 'shelf'], blueprint: ['frame', 'top', 'trophy'], miniTrophy: ['trophy', 'top', 'shelf'], letterC: ['top', 'frame', 'shelf'],
}

interface EarnArgs {
  key: string
  kind: CollectibleKind
  copy: CopyKey
  model: ItemModel
  rank: number
  year: number
  day: number
  facts: Facts
  playerIds?: string[]
  teamIds?: string[]
  chronicleId?: string
  challengeId?: string
  colors?: { primary: number; secondary: number }
  /** kept, browsable in the binder, never put on display */
  binderOnly?: boolean
}

/** Earn an item once per key. Returns the item, or null when already earned. */
function earn(s: OfficeState, a: EarnArgs): CollectibleItem | null {
  if (s.keys.includes(a.key)) return null
  s.keys.push(a.key)
  const id = `of-${a.year}-${String(s.items.length + 1).padStart(4, '0')}`
  const text = writeCollectible(OFFICE_COPY[a.copy], a.facts, `${a.key}|${id}`)
  const item: CollectibleItem = {
    id, kind: a.kind, year: a.year, day: a.day, playerIds: a.playerIds ?? [], teamIds: a.teamIds ?? [],
    ...(a.chronicleId ? { chronicleId: a.chronicleId } : {}),
    facts: { ...a.facts }, plaque: text.plaque, card: text.card, model: a.model,
    affinity: a.binderOnly ? [] : MODEL_AFFINITY[a.model], rank: a.rank,
    ...(a.challengeId ? { challengeId: a.challengeId } : {}),
    ...(a.colors ? { colors: a.colors } : {}),
  }
  s.items.push(item)
  s.fresh.push(id)
  if (s.fresh.length > 12) s.fresh.splice(0, s.fresh.length - 12)
  placeItems(s)
  return item
}

/**
 * Lay the wall out: best items first (rank, then newest), each into the first free slot of its
 * affinities. What does not fit goes to the archive binder (still browsable). Deterministic.
 */
export function placeItems(s: OfficeState): void {
  const order = [...s.items].sort((a, b) => b.rank - a.rank || b.year - a.year || b.day - a.day || (a.id < b.id ? 1 : -1))
  const free = new Map<SlotAffinity, string[]>()
  for (const sl of OFFICE_SLOTS) {
    const l = free.get(sl.affinity) ?? []
    l.push(sl.id)
    free.set(sl.affinity, l)
  }
  const slots: Record<string, string> = {}
  for (const it of order) {
    if (it.affinity.includes('case')) continue
    for (const aff of it.affinity) {
      const l = free.get(aff)
      if (l && l.length) { slots[l.shift()!] = it.id; break }
    }
  }
  // The puck case keeps the best CASE_CAPACITY pucks (historic tiers, then your picks, then the
  // rest), laid out oldest first so the shelves read as a timeline. One puck per player per stat:
  // a higher tier takes the lower one's stand (the lower one stays in the binder).
  const best = casePucks(s).slice(0, CASE_CAPACITY)
  best.sort((a, b) => a.year - b.year || a.day - b.day || (a.id < b.id ? -1 : 1))
  best.forEach((it, i) => { slots[caseSlotId(i)] = it.id })
  s.slots = slots
}

/** Every puck that belongs in the case (superseded tiers left out), best first. */
export function casePucks(s: OfficeState): CollectibleItem[] {
  const top = new Map<string, number>()
  for (const it of s.items) {
    if (it.kind !== 'milestonePuck') continue
    const k = `${it.playerIds[0] ?? ''}:${String(it.facts['stat'] ?? '')}`
    top.set(k, Math.max(top.get(k) ?? 0, Number(it.facts['n'] ?? 0)))
  }
  const score = (it: CollectibleItem): number => it.rank + (it.model === 'puckGold' ? 40 : 0) + (it.playerIds.some((p) => isPick(s, p)) ? 20 : 0)
  return s.items
    .filter((it) => it.affinity.includes('case'))
    .filter((it) => it.kind !== 'milestonePuck' || Number(it.facts['n'] ?? 0) >= (top.get(`${it.playerIds[0] ?? ''}:${String(it.facts['stat'] ?? '')}`) ?? 0))
    .sort((a, b) => score(b) - score(a) || b.year - a.year || b.day - a.day || (a.id < b.id ? 1 : -1))
}

/**
 * Bring a loaded office up to the current rules (docs/OFFICE-10X-PLAN.md §2.3). Nothing a GM earned
 * is ever removed: pucks move from the old rail into the case, the challenge's game-7 puck goes under
 * a dome on the wall, and every item's display affinity is re-derived from its model.
 */
export function normalizeOffice(s: OfficeState): void {
  for (const it of s.items) {
    if (it.kind === 'challenge' && it.challengeId === 'down31' && (it.model === 'puckGold' || it.model === 'puck')) it.model = 'puckDome'
    if (it.kind === 'firstGoal' && it.model === 'puckGold') it.model = 'puck'
    if (it.kind === 'firstGame' && ((getMap(s.forYou, it.playerIds[0] ?? '')?.[0] ?? 0) < FIRST_GAME_UP || !isFeaturedPick(s, it.playerIds[0] ?? ''))) { it.affinity = []; continue }
    if (it.affinity.length === 0) continue // binder-only stays binder-only
    it.affinity = [...MODEL_AFFINITY[it.model]]
  }
  placeItems(s)
}

function teamFacts(w: OfficeWorld): { teamName: string; colors?: { primary: number; secondary: number } } {
  const t = w.team(w.userTeamId)
  return { teamName: t?.name ?? 'The club', ...(t?.colors ? { colors: t.colors } : {}) }
}

const isPick = (s: OfficeState, pid: string): boolean => getMap(s.picks, pid) !== undefined

/* The earning rules (docs/OFFICE-10X-PLAN.md §2.3, approved 2026-12-13): fewer, rarer, better. */
/** A team win streak worth a whiteboard. */
export const TEAM_STREAK_MIN = 12
/** Games for you before a pick's first-game lineup card comes out of the drawer and goes up. */
export const FIRST_GAME_UP = 100
/** A skater point streak worth a whiteboard. */
export const POINT_STREAK_MIN = 20
/** Career tiers that earn a puck for anyone on the roster, however much of it was played elsewhere. */
export function isHistoricTier(stat: 'g' | 'p' | 'gp' | 'so', n: number): boolean {
  return stat === 'g' ? n >= 500 : stat === 'p' ? n >= 1000 : stat === 'gp' ? n >= 1000 : n >= 50
}
/** The first tier of each career count (a pick of yours reaching it always earns its puck). */
const FIRST_TIER: Record<'g' | 'p' | 'gp' | 'so', number> = { g: 100, p: 500, gp: 500, so: 25 }

/** Rounds 1–2, or the first pick you made in that draft: the picks whose firsts go on display. */
function isFeaturedPick(s: OfficeState, pid: string): boolean {
  const p = getMap(s.picks, pid)
  if (!p) return false
  if (p[1] >= 1 && p[1] <= 2) return true
  const sameDraft = s.picks.filter(([, v]) => v[0] === p[0])
  return sameDraft.length > 0 && Math.min(...sameDraft.map(([, v]) => v[2] || Infinity)) === p[2]
}

function pickFacts(s: OfficeState, pid: string): Facts {
  const p = getMap(s.picks, pid)
  if (!p) return {}
  return { draftYear: String(p[0]), round: p[1], overallOrd: ordinalOf(p[2]) }
}

function bump(arr: Array<[string, [number, number, number]]>, pid: string, gp: number, g: number, a: number): void {
  const cur = getMap(arr, pid) ?? [0, 0, 0]
  setMap(arr, pid, [cur[0] + gp, cur[1] + g, cur[2] + a])
}

/* ────────────────────────── hook: a user game ────────────────────────── */

export interface OfficeGameLine {
  pid: string
  goals: number
  assists: number
  isGoalie: boolean
  saves: number
  shotsAgainst: number
  goalsAgainst: number
  /** played the bulk of the game in net */
  started?: boolean
}

export interface OfficeGame {
  day: number
  playoff: boolean
  oppId: string
  goalsFor: number
  goalsAgainst: number
  /** the user's dressed players and their lines */
  lines: OfficeGameLine[]
}

export function officeGame(s: OfficeState, w: OfficeWorld, g: OfficeGame): CollectibleItem[] {
  const out: CollectibleItem[] = []
  const add = (it: CollectibleItem | null): void => { if (it) out.push(it) }
  const opp = w.team(g.oppId)
  const oppName = opp?.short ?? opp?.name ?? ''
  const won = g.goalsFor > g.goalsAgainst
  const date = w.dateLabel(w.year, g.day)
  s.gamesManaged += 1
  if (s.season.year !== w.year) s.season = emptySeason(w.year, s.season.rivalId)

  for (const l of g.lines) {
    bump(s.forYou, l.pid, 1, l.goals, l.assists)
    if (getMap(s.forYou, l.pid)?.[0] === FIRST_GAME_UP && isFeaturedPick(s, l.pid)) {
      const card = s.items.find((i) => i.kind === 'firstGame' && i.playerIds[0] === l.pid)
      if (card && card.affinity.length === 0) { card.affinity = [...MODEL_AFFINITY[card.model]]; placeItems(s) }
    }
    if (!g.playoff) bump(s.season.lines, l.pid, 1, l.goals, l.assists)
    else setMap(s.season.playoffPts, l.pid, (getMap(s.season.playoffPts, l.pid) ?? 0) + l.goals + l.assists)

    // #3 first game for one of your picks
    if (isPick(s, l.pid) && w.careerGp(l.pid) <= 1) {
      const p = w.player(l.pid)
      // the lineup card goes in the desk drawer (the binder); it goes up when he reaches 100 games for
      // you (docs/THE-OFFICE.md §2.1 #3), and only for the picks whose firsts are shown at all
      if (p) add(earn(s, {
        key: `firstGame:${l.pid}`, kind: 'firstGame', copy: 'firstGame', model: 'lineupCard', rank: 38, binderOnly: true,
        year: w.year, day: g.day, playerIds: [l.pid],
        facts: { name: p.name, date, opp: oppName, age: p.age, ...pickFacts(s, l.pid) },
        ...teamFacts(w),
      }))
    }

    // #12 skater point streaks (12+ games), ended or still alive at season end
    if (!l.isGoalie && !g.playoff) {
      const run = getMap(s.pointRuns, l.pid) ?? { n: 0, startDay: g.day, g: 0, a: 0, lastDay: g.day }
      if (l.goals + l.assists > 0) {
        setMap(s.pointRuns, l.pid, { n: run.n + 1, startDay: run.n === 0 ? g.day : run.startDay, g: run.g + l.goals, a: run.a + l.assists, lastDay: g.day })
      } else {
        add(closePointRun(s, w, l.pid, run))
        setMap(s.pointRuns, l.pid, { n: 0, startDay: g.day, g: 0, a: 0, lastDay: g.day })
      }
    }

    // #12 back-to-back shutouts (playoffs only: in the regular season they come too often to frame)
    if (l.isGoalie && (l.started ?? l.shotsAgainst > 0)) {
      // a run is regular season or playoffs, never both
      const run0 = getMap(s.shutoutRuns, l.pid)
      const run = run0 && !!run0.po === g.playoff ? run0 : { n: 0, opps: [], saves: 0, po: g.playoff }
      if (l.goalsAgainst === 0 && g.goalsAgainst === 0 && l.shotsAgainst > 0) {
        s.soForYou ??= []
        setMap(s.soForYou, l.pid, (getMap(s.soForYou, l.pid) ?? 0) + 1)
        const next = { n: run.n + 1, opps: [...run.opps, oppName].slice(-2), saves: (run.n >= 1 ? run.saves : 0) + l.saves, po: g.playoff }
        setMap(s.shutoutRuns, l.pid, next)
        if (next.n === 2 && g.playoff) {
          const p = w.player(l.pid)
          if (p) add(earn(s, {
            key: `shutouts:${l.pid}:${w.year}:${g.day}`, kind: 'streak', copy: 'streak', model: 'whiteboard', rank: 36,
            year: w.year, day: g.day, playerIds: [l.pid],
            facts: { type: 'shutouts', name: p.name, plaqueLine: `${p.name} · back-to-back shutouts`, endDate: date, opp1: next.opps[0] ?? '', opp2: next.opps[1] ?? '', saves: next.saves },
            ...teamFacts(w),
          }))
        }
      } else {
        setMap(s.shutoutRuns, l.pid, { n: 0, opps: [], saves: 0, po: g.playoff })
      }
    }
  }

  // #12 team win streaks (8+) and challenge #9 (ten straight)
  if (!g.playoff) {
    const r = s.teamRun
    if (won) {
      if (r.n === 0) { r.startDay = g.day; r.startYear = w.year; r.firstOpp = oppName }
      r.n += 1
      r.lastDay = g.day
      if (r.n >= 10) out.push(...challengeDone(s, w, 'tenStraight', g.day, { detail: `Ten wins in a row, the run starting ${w.dateLabel(r.startYear, r.startDay)} against ${r.firstOpp || 'the first opponent'}.` }))
    } else {
      add(closeTeamRun(s, w, `${oppName}`, `${g.goalsFor}–${g.goalsAgainst}`, g.day))
    }
  }

  // Rival season series (challenge #14)
  if (!g.playoff && s.season.rivalId && g.oppId === s.season.rivalId) {
    if (won) s.season.rivalW += 1
    else s.season.rivalL += 1
  }

  // Challenge #1 Homegrown: 8+ of the dressed skaters/goalies in a playoff game were your picks
  if (g.playoff) {
    const homegrown = g.lines.filter((l) => isPick(s, l.pid)).length
    if (homegrown >= 8) out.push(...challengeDone(s, w, 'homegrown', g.day, { detail: `${homegrown} of the players who dressed against ${oppName} on ${date} were drafted by you.` }))
  }
  return out
}

function closeTeamRun(s: OfficeState, w: OfficeWorld, endOpp: string, endScore: string, day: number): CollectibleItem | null {
  const r = s.teamRun
  const n = r.n
  let it: CollectibleItem | null = null
  // One item per run: a run that finished the Ten straight challenge is that challenge's whiteboard,
  // now showing how far it went.
  const ten = s.challenges['tenStraight']
  const tenItem = ten?.itemId ? s.items.find((i) => i.id === ten.itemId) : undefined
  const folded = !!tenItem && tenItem.year === r.startYear && tenItem.day >= r.startDay && tenItem.day <= r.lastDay
  if (folded && n >= 10) tenItem!.facts = { ...tenItem!.facts, n }
  if (n >= TEAM_STREAK_MIN && !folded) {
    it = earn(s, {
      key: `teamRun:${r.startYear}:${r.startDay}`, kind: 'streak', copy: 'streak', model: 'whiteboard', rank: 40 + Math.min(10, n - TEAM_STREAK_MIN),
      year: r.startYear, day: r.lastDay,
      facts: {
        type: 'team', n, plaqueLine: `${n} straight · ${seasonLabel(r.startYear)}`,
        startDate: w.dateLabel(r.startYear, r.startDay), endDate: w.dateLabel(r.startYear, r.lastDay),
        firstOpp: r.firstOpp, ...(endOpp ? { endOpp, endScore } : {}),
      },
      ...teamFacts(w),
    })
  }
  s.teamRun = { n: 0, startDay: day, startYear: w.year, firstOpp: '', lastDay: day }
  return it
}

function closePointRun(s: OfficeState, w: OfficeWorld, pid: string, run: { n: number; startDay: number; g: number; a: number; lastDay: number }): CollectibleItem | null {
  if (run.n < POINT_STREAK_MIN) return null
  const p = w.player(pid)
  if (!p) return null
  return earn(s, {
    key: `pointRun:${pid}:${w.year}:${run.startDay}`, kind: 'streak', copy: 'streak', model: 'whiteboard', rank: 37,
    year: w.year, day: run.lastDay, playerIds: [pid],
    facts: {
      type: 'points', name: p.name, n: run.n, g: run.g, a: run.a, plaqueLine: `${p.name} · ${run.n}-game point streak`,
      startDate: w.dateLabel(w.year, run.startDay), endDate: w.dateLabel(w.year, run.lastDay),
    },
    ...teamFacts(w),
  })
}

/* ────────────────────────── hook: career milestone (#1) ────────────────────────── */

export function officeMilestone(s: OfficeState, w: OfficeWorld, m: { pid: string; stat: 'g' | 'p' | 'gp' | 'so'; n: number; day: number; oppId?: string }): CollectibleItem | null {
  const p = w.player(m.pid)
  if (!p) return null
  const noun = { g: 'goal', p: 'point', gp: 'game', so: 'shutout' }[m.stat]
  const fy = getMap(s.forYou, m.pid)
  const forYouN = m.stat === 'g' ? fy?.[1] : m.stat === 'p' ? (fy ? fy[1] + fy[2] : undefined) : m.stat === 'gp' ? fy?.[0] : undefined
  const forYouCount = m.stat === 'so' ? (getMap(s.soForYou ?? [], m.pid) ?? 0) : (forYouN ?? 0)
  const earned = isHistoricTier(m.stat, m.n)
    || forYouCount * 2 >= m.n
    || (isPick(s, m.pid) && m.n === FIRST_TIER[m.stat])
  if (!earned) return null
  const opp = m.oppId ? w.team(m.oppId) : null
  return earn(s, {
    key: `ms:${m.pid}:${m.stat}:${m.n}`, kind: 'milestonePuck', copy: 'milestonePuck', model: isHistoricTier(m.stat, m.n) ? 'puckGold' : 'puck',
    rank: 30 + Math.min(20, Math.round(m.n / (m.stat === 'g' ? 40 : m.stat === 'so' ? 5 : 100))) + (isHistoricTier(m.stat, m.n) ? 12 : 0),
    year: w.year, day: m.day, playerIds: [m.pid],
    facts: {
      name: p.name, n: m.n, nth: ordinalOf(m.n), stat: noun, statSingular: noun, statPlural: `${noun}s`,
      date: w.dateLabel(w.year, m.day), age: p.age,
      ...(opp ? { opp: opp.short ?? opp.name } : {}),
      ...(forYouN && forYouN > 0 && forYouN < m.n ? { forYou: forYouN } : {}),
    },
    ...teamFacts(w),
  })
}

/* ────────────────────────── hook: the chronicle (scan since cursor) ────────────────────────── */

export interface ChronicleScanExtras {
  /** Value of the bigger side of a trade (assetValue units), or null if unknown. */
  tradeValue?(ev: ChronicleEvent): number | null
  /** Is this player a top-six forward, top-four defenceman or the starting goalie on his club's depth chart? */
  corePlayer?(pid: string): boolean
  /** Inside the trade-deadline window (the last week before the deadline). */
  isDeadline?(day: number): boolean
  /** Name of the other club's GM (persona). */
  gmOf?(teamId: string): string | null
  /** Live season-award lookup for a playoff-MVP chronicle event. */
}

function seqOf(id: string): number {
  return Number(id.slice(id.lastIndexOf('-') + 1)) || 0
}

export function officeScanChronicle(s: OfficeState, w: OfficeWorld, events: readonly ChronicleEvent[], x: ChronicleScanExtras = {}): CollectibleItem[] {
  const out: CollectibleItem[] = []
  const add = (it: CollectibleItem | null): void => { if (it) out.push(it) }
  const user = w.userTeamId
  let maxSeq = s.cursor
  // Events are appended in order; scan the tail only.
  let i = events.length - 1
  while (i >= 0 && seqOf(events[i]!.id) > s.cursor) i--
  for (let j = i + 1; j < events.length; j++) {
    const e = events[j]!
    maxSeq = Math.max(maxSeq, seqOf(e.id))
    if (s.season.year !== e.year && e.year === w.year) s.season = emptySeason(w.year, s.season.rivalId)

    switch (e.kind) {
      case 'trade': {
        const v = x.tradeValue?.(e) ?? null
        if (v !== null && e.year === s.season.year) s.season.tradeValues.push(v)
        if (v !== null) { s.tradeValuesAll ??= []; s.tradeValuesAll.push(v); if (s.tradeValuesAll.length > 150) s.tradeValuesAll.splice(0, s.tradeValuesAll.length - 150) }
        if (!e.userInvolved) break
        const userIsA = e.teamIds[0] === user
        const incoming: ChronicleAsset[] = (userIsA ? e.details?.assetsIn : e.details?.assetsOut) ?? []
        const outgoing: ChronicleAsset[] = (userIsA ? e.details?.assetsOut : e.details?.assetsIn) ?? []
        const deadline = x.isDeadline?.(e.day) ? 1 : 0
        for (const a of incoming) if (a.kind === 'player' && a.playerId) setMap(s.acquired, a.playerId, [e.year, e.day, 'trade', deadline])
        // Big = a top-5% trade by value AND a core player moving either way (a pick-only swap is
        // never framed). The value bar reads the rolling sample across seasons, so an October deal
        // is judged against last year's trades rather than waiting for twenty this season.
        const vals = (s.tradeValuesAll ?? []).length >= 20 ? s.tradeValuesAll! : s.season.tradeValues
        const p95 = vals.length >= 20 ? [...vals].sort((a, b) => a - b)[Math.floor(vals.length * 0.95)]! : Infinity
        const players = [...incoming, ...outgoing].filter((a) => a.kind === 'player' && a.playerId).map((a) => a.playerId!)
        const core = players.some((pid) => (x.corePlayer ? x.corePlayer(pid) : true))
        const big = v !== null && v >= p95 && players.length > 0 && core
        if (!big) break
        const otherId = (userIsA ? e.teamIds[1] : e.teamIds[0]) ?? ''
        const other = w.team(otherId)
        const labels = (as: ChronicleAsset[]): string[] => as.map((a) => a.label)
        const inL = labels(incoming), outL = labels(outgoing)
        add(earn(s, {
          key: `trade:${e.id}`, kind: 'bigTrade', copy: 'bigTrade', model: 'frame', rank: 44,
          year: e.year, day: e.day, chronicleId: e.id, playerIds: e.playerIds, teamIds: e.teamIds,
          facts: {
            date: w.dateLabel(e.year, e.day), otherClub: other?.name ?? 'another club', otherAbbr: other?.abbr ?? '',
            ...(inL.length ? { inList: prosaicList(inL), inHead: inL[0]! } : {}),
            ...(outL.length ? { outList: prosaicList(outL), outHead: outL[0]! } : {}),
            ...(outL.length > 1 ? { outRest: prosaicList(outL.slice(1)) } : {}),
            ...(x.gmOf?.(otherId) ? { otherGm: x.gmOf(otherId)! } : {}),
          },
          ...teamFacts(w),
        }))
        break
      }
      case 'signing':
      case 'waiverClaim':
        if (e.teamIds[0] === user) for (const pid of e.playerIds) setMap(s.acquired, pid, [e.year, e.day, e.kind, x.isDeadline?.(e.day) ? 1 : 0])
        break
      case 'draftPick': {
        if (e.teamIds[0] !== user) break
        const pid = e.playerIds[0]
        const round = e.details?.round ?? 0
        const overall = e.details?.overallPick ?? 0
        if (!pid) break
        const firstOfDraft = !s.picks.some(([, v]) => v[0] === e.year)
        setMap(s.picks, pid, [e.year, round, overall])
        if (round === 1 || firstOfDraft) {
          const p = w.player(pid)
          const t = w.team(user)
          if (p) add(earn(s, {
            key: `draft:${pid}`, kind: 'draftPhoto', copy: 'draftPhoto', model: 'photo', rank: 34 + (round === 1 ? 4 : 0),
            year: e.year, day: e.day, chronicleId: e.id, playerIds: [pid],
            facts: { name: p.name, pos: p.pos, posLong: POS_LONG[p.pos] ?? p.pos, age: p.age, round, overallOrd: ordinalOf(overall), year: String(e.year), ...(t ? { club: t.name } : {}) },
            ...teamFacts(w),
          }))
        }
        break
      }
      case 'milestone': {
        if (e.details?.moment !== 'firstGoal') break
        const pid = e.playerIds[0]
        if (!pid || !isPick(s, pid)) break
        const p = w.player(pid)
        const oppId = e.teamIds.find((t) => t !== user)
        const opp = oppId ? w.team(oppId) : null
        if (p) add(earn(s, {
          key: `firstGoal:${pid}`, kind: 'firstGoal', copy: 'firstGoal', model: 'puck', rank: 48,
          ...(isFeaturedPick(s, pid) ? {} : { binderOnly: true }),
          year: e.year, day: e.day, chronicleId: e.id, playerIds: [pid],
          facts: { name: p.name, date: w.dateLabel(e.year, e.day), ...(opp ? { opp: opp.short ?? opp.name } : {}), gamesIn: gamesIntoCareer(w.careerGp(pid)), ...pickFacts(s, pid) },
          ...teamFacts(w),
        }))
        break
      }
      case 'championship': {
        if (e.teamIds[0] !== user || !e.userInvolved) break
        // The world-league crowns are 'championship' too; only the managed league's title has no
        // competition abbreviation in front of it, and it is the only one with the user's club id.
        out.push(...cupWon(s, w, e))
        break
      }
      case 'recordBroken': {
        if (!e.userInvolved) break
        const pid = e.playerIds[0]
        const p = pid ? w.player(pid) : null
        if (p) add(earn(s, {
          key: `record:${e.id}`, kind: 'recordBroken', copy: 'recordBroken', model: 'newspaper', rank: 86,
          year: e.year, day: e.day, chronicleId: e.id, playerIds: [pid!],
          facts: { name: p.name, label: e.headline.replace(/^.*? (?:sets|broke) (?:the )?/, '').replace(/ \(\d+\)$/, '').replace(/ record$/, '').replace(/ record for /, ' '), value: e.details?.value ?? '', date: w.dateLabel(e.year, e.day), season: seasonLabel(e.year) },
          ...teamFacts(w),
        }))
        break
      }
      case 'award': {
        // The playoff MVP is chronicled on a playoff day (day > 0) for the champion's player.
        if (!e.userInvolved || e.day <= 0 || !/Conn Smythe|playoff MVP/i.test(e.headline)) break
        const pid = e.playerIds[0]
        const p = pid ? w.player(pid) : null
        if (p) add(earn(s, {
          key: `playoffMvp:${e.year}`, kind: 'soulMoment', copy: 'soulPlayoffMvp', model: 'photo', rank: 78,
          year: e.year, day: e.day, chronicleId: e.id, playerIds: [pid!],
          facts: { name: p.name, award: w.names.playoffMvp, season: seasonLabel(e.year) },
          ...teamFacts(w),
        }))
        break
      }
      case 'captaincy': {
        if (!e.userInvolved || e.teamIds[0] !== user) break
        const pid = e.playerIds[e.playerIds.length - 1]
        if (e.details?.media !== 'stripped' && pid) s.captain = { id: pid, seasons: 0, named: true }
        break
      }
      case 'tradeRequest':
        if (e.userInvolved) s.season.tradeRequests += 1
        break
      case 'feud':
        if (e.userInvolved) s.season.feuds += 1
        break
      default:
        break
    }
  }
  s.cursor = maxSeq
  return out
}

/* ────────────────────────── the Cup (#8, challenges 19–20) ────────────────────────── */

export interface CupFacts {
  finalOppId?: string
  series?: string
  clinchGame?: number
  clinchScore?: string
  captainId?: string
  playoffMvpId?: string
  /** Earlier titles for this club in the record book (years). */
  priorTitles?: number[]
}

/** Career stores the final's facts the day the title is won; the chronicle scan writes the item. */
export function setCupFacts(s: OfficeState, f: CupFacts): void { s.pendingCup = f }

function cupWon(s: OfficeState, w: OfficeWorld, e: ChronicleEvent): CollectibleItem[] {
  const out: CollectibleItem[] = []
  const f = s.pendingCup ?? {}
  delete s.pendingCup
  const opp = f.finalOppId ? w.team(f.finalOppId) : null
  const cap = f.captainId ? w.player(f.captainId) : null
  const mvp = f.playoffMvpId ? w.player(f.playoffMvpId) : null
  const prior = (f.priorTitles ?? []).filter((y) => y < e.year)
  const t = teamFacts(w)
  const facts: Facts = {
    trophy: w.names.championship, season: seasonLabel(e.year), teamName: t.teamName,
    ...(opp ? { finalOpp: opp.name, finalOppSentence: `${opp.name} were the last club standing in the way.` } : { finalOppSentence: `${t.teamName} won the last series of ${seasonLabel(e.year)}.` }),
    ...(f.series ? { series: f.series } : {}),
    ...(f.clinchGame ? { clinchGame: f.clinchGame } : {}),
    ...(f.clinchScore ? { clinchScore: f.clinchScore } : {}),
    ...(cap ? { captain: cap.name } : {}),
    ...(mvp ? { playoffMvp: mvp.name } : {}),
    ...(prior.length ? { yearsSince: e.year - Math.max(...prior) } : { firstEver: 'yes' }),
  }
  const it = earn(s, {
    key: `cup:${e.year}`, kind: 'cup', copy: 'cup', model: 'cup', rank: 100,
    year: e.year, day: e.day, chronicleId: e.id, teamIds: [w.userTeamId], facts, ...t,
  })
  if (it) out.push(it)
  // the ring box on the desk the first summer
  const ring = earn(s, {
    key: `ring:${e.year}`, kind: 'cup', copy: 'cup', model: 'ringBox', rank: 70,
    year: e.year, day: e.day, chronicleId: e.id, teamIds: [w.userTeamId], facts, ...t,
  })
  if (ring) out.push(ring)
  const cups = s.items.filter((i) => i.kind === 'cup' && i.model === 'cup').map((i) => i.year)
  if (cups.includes(e.year - 1)) out.push(...challengeDone(s, w, 'backToBack', e.day, { detail: `${w.names.championship} in ${seasonLabel(e.year - 1)} and again in ${seasonLabel(e.year)}.` }))
  if (cups.filter((y) => y > e.year - 5).length >= 3) out.push(...challengeDone(s, w, 'dynasty', e.day, { detail: `Three titles in five seasons: ${cups.filter((y) => y > e.year - 5).sort().map(seasonLabel).join(', ')}.` }))
  return out
}

/* ────────────────────────── hook: a series won (#7, challenges 10, 11) ────────────────────────── */

export interface OfficeSeries {
  day: number
  /** 0-based round index and the number of rounds */
  round: number
  rounds: number
  oppId: string
  /** the user's club had home ice */
  homeIce: boolean
  /** the user's wins/losses after each game, in order (true = won) */
  games: boolean[]
  clinchScore: string
  conferenceName?: string
  /** Promotion and relegation: the division the club plays in. Division Two's last round is its own title. */
  two?: 'first' | 'second'
}

export function officeSeriesWon(s: OfficeState, w: OfficeWorld, x: OfficeSeries): CollectibleItem[] {
  const out: CollectibleItem[] = []
  const opp = w.team(x.oppId)
  const wins = x.games.filter(Boolean).length
  const losses = x.games.length - wins
  const series = `${wins}–${losses}`
  if (x.round === (x.two === 'second' ? x.rounds - 1 : x.rounds - 2) && x.conferenceName) {
    const it = earn(s, {
      key: `${x.two === 'second' ? 'tier' : 'conf'}:${w.year}`, kind: 'conferenceTitle', copy: x.two === 'second' ? 'tierTitle' : x.two ? 'tierFinalist' : 'conferenceTitle', model: 'pennant', rank: 72,
      year: w.year, day: x.day, teamIds: [w.userTeamId],
      facts: { conference: x.conferenceName, season: seasonLabel(w.year), teamName: teamFacts(w).teamName, ...(opp ? { opp: opp.name } : {}), series, clinchScore: x.clinchScore, games: x.games.length },
      ...teamFacts(w),
    })
    if (it) out.push(it)
  }
  if (!x.homeIce) out.push(...challengeDone(s, w, 'roadWarriors', x.day, { detail: `${opp?.name ?? 'The higher seed'} had home ice. ${teamFacts(w).teamName} won the series ${series} anyway.` }))
  // trailing 3–1 at any point and winning
  let wn = 0, ls = 0, trailed = false
  for (const g of x.games) { if (g) wn++; else ls++; if (ls === 3 && wn === 1) trailed = true }
  if (trailed) out.push(...challengeDone(s, w, 'down31', x.day, { detail: `Down 3–1 to ${opp?.name ?? 'them'}, then three straight. Game ${x.games.length}: ${x.clinchScore}.` }))
  return out
}

/* ────────────────────────── hook: kept board promise (#15, challenge 4) ────────────────────────── */

export function officePromise(s: OfficeState, w: OfficeWorld, p: { met: boolean; kind?: string; value?: number; count?: number; text: string; chronicleId: string }): CollectibleItem | null {
  if (s.season.year !== w.year) s.season = emptySeason(w.year, s.season.rivalId)
  if (!p.met) { s.season.promisesMissed += 1; return null }
  s.season.promisesMet += 1
  const phrase = promisePhrase(p.kind, p.value, p.count)
  return earn(s, {
    key: `promise:${p.chronicleId}`, kind: 'keptPromise', copy: 'keptPromise', model: 'letter', rank: 32,
    year: w.year, day: 0, chronicleId: p.chronicleId,
    facts: { season: seasonLabel(w.year), ...(phrase ? { promise: phrase, promiseQuote: `I will ${phrase}.` } : {}) },
    ...teamFacts(w),
  })
}

function promisePhrase(kind?: string, value?: number, count?: number): string | null {
  switch (kind) {
    case 'finishAtLeast': return value ? (value <= 1 ? 'finish first overall' : `finish ${ordinalOf(spokenRank(value))} or better`) : null
    case 'playoffBerth': return 'make the playoffs'
    case 'youthGames': return `get ${count ?? 2} players aged 23 or under to ${value ?? 40} games`
    case 'shedSalary': return 'bring the payroll under the cap'
    case 'marqueeName': return 'bring in a marquee player'
    default: return null
  }
}

/* ────────────────────────── hook: record broken (in-season, #11) ────────────────────────── */

export function officeRecord(s: OfficeState, w: OfficeWorld, r: { pid: string; label: string; value: number; oldName?: string; oldValue?: number; oldYear?: number; day: number }): CollectibleItem | null {
  const p = w.player(r.pid)
  if (!p) return null
  return earn(s, {
    key: `record:${r.pid}:${r.label}:${w.year}`, kind: 'recordBroken', copy: 'recordBroken', model: 'newspaper', rank: 88,
    year: w.year, day: r.day, playerIds: [r.pid],
    facts: {
      name: p.name, label: r.label, value: r.value, date: w.dateLabel(w.year, r.day), season: seasonLabel(w.year),
      ...(r.oldName ? { oldName: r.oldName } : {}), ...(r.oldValue !== undefined ? { oldValue: r.oldValue } : {}),
      ...(r.oldYear ? { oldYear: seasonLabel(r.oldYear) } : {}),
    },
    ...teamFacts(w),
  })
}

/* ────────────────────────── hook: hockey-soul moments (#14) ────────────────────────── */

export function officeSoul(s: OfficeState, w: OfficeWorld, m: { type: 'cupDay'; pid: string; home?: string } | { type: 'beards'; captainId?: string }): CollectibleItem | null {
  if (m.type === 'cupDay') {
    const p = w.player(m.pid)
    if (!p) return null
    return earn(s, {
      key: `cupDay:${m.pid}:${w.year}`, kind: 'soulMoment', copy: 'soulCupDay', model: 'polaroid', rank: 30,
      year: w.year, day: 0, playerIds: [m.pid],
      facts: { name: p.name, trophy: w.names.championship, season: seasonLabel(w.year), ...(m.home ? { home: m.home } : {}) },
      ...teamFacts(w),
    })
  }
  const cap = m.captainId ? w.player(m.captainId) : null
  return earn(s, {
    key: `beards:${w.year}`, kind: 'soulMoment', copy: 'soulBeards', model: 'polaroid', rank: 26,
    year: w.year, day: 0,
    facts: { season: seasonLabel(w.year), ...(cap ? { captain: cap.name } : {}) },
    ...teamFacts(w),
  })
}

/* ────────────────────────── hook: Wrapped hindsight (sticker, challenge 5) ────────────────────────── */

export function officeHindsight(s: OfficeState, w: OfficeWorld, told: readonly string[]): CollectibleItem[] {
  const out: CollectibleItem[] = []
  for (const subj of told) {
    const m = /^trade:(.+):(won|lost)$/.exec(subj)
    if (!m || s.hindsightSeen.includes(subj)) continue
    s.hindsightSeen.push(subj)
    const [, tradeId, verdict] = m
    const it = s.items.find((i) => i.kind === 'bigTrade' && i.chronicleId === tradeId)
    if (it && !it.sticker) {
      it.sticker = verdict === 'won'
        ? { verdict: 'won', gold: true, text: `Hindsight, ${seasonLabel(w.year)}: you won this one.` }
        : { verdict: 'lost', gold: false, text: `Hindsight, ${seasonLabel(w.year)}: the other side came out ahead.` }
    }
    if (verdict === 'won') out.push(...challengeDone(s, w, 'wonTheTrade', 0, { detail: `Wrapped's hindsight graded your ${it ? `${it.facts['date']} deal with ${it.facts['otherClub']}` : 'trade'} a clear win.` }))
  }
  return out
}

/* ────────────────────────── hook: season end (#5, #6, #10, #13, most challenges) ────────────────────────── */

export interface OfficeSeasonSummary {
  day: number
  /** user's club */
  wins: number
  losses: number
  otl: number
  points: number
  gamesPlayed: number
  /** final league rank (1 = best) and the number of clubs */
  rank: number
  teams: number
  madePlayoffs: boolean
  divisionName?: string
  /** Promotion and relegation: the division is half the league, and first in it is not its championship. */
  two?: boolean
  /** 1 = first in the division */
  divisionRank: number
  divisionSecond?: { teamId: string; points: number }
  leagueSecond?: { teamId: string; points: number }
  presidents: boolean
  wonCup: boolean
  /** NHL-scope awards this season won by players on the user's club */
  awards: Array<{ awardId: string; pid: string; value: string; signYear?: number; contractYears?: number }>
  topScorer?: { pid: string; points: number }
  captainId?: string
  retiredNumbers: Array<{ number: number; player: string; pid?: string }>
  gmStanding: number
  /** the club's top rival this season */
  rivalId: string | null
  /** user roster TOI ranks: forwards / defence by season TOI (desc) */
  forwardsByToi: string[]
  defenceByToi: string[]
  /** goalies: pid, games started, save % */
  goalies: Array<{ pid: string; starts: number; svPct: number }>
  /** players who appeared for the user's AHL affiliate this season */
  ahlPlayers: string[]
  /** open dressing-room feuds at season end */
  openFeuds: number
  /** rookie award winner's id this season (any club) */
  rookieAwardPid?: string
}

export function officeSeasonEnd(s: OfficeState, w: OfficeWorld, x: OfficeSeasonSummary): CollectibleItem[] {
  const out: CollectibleItem[] = []
  const add = (it: CollectibleItem | null): void => { if (it) out.push(it) }
  const t = teamFacts(w)
  const season = seasonLabel(w.year)
  if (s.season.year !== w.year) s.season = emptySeason(w.year, s.season.rivalId)
  const record = `${x.wins}-${x.losses}-${x.otl}`
  const top = x.topScorer ? w.player(x.topScorer.pid) : null
  const topF: Facts = top && x.topScorer ? { topScorer: top.name, topPoints: x.topScorer.points } : {}

  // close live runs at season's end
  add(closeTeamRun(s, w, '', '', x.day))
  for (const [pid, run] of s.pointRuns) add(closePointRun(s, w, pid, run))
  s.pointRuns = []
  s.shutoutRuns = []

  // #5 division title
  if (x.divisionRank === 1 && x.divisionName) {
    const second = x.divisionSecond ? w.team(x.divisionSecond.teamId) : null
    const ahead = x.divisionSecond ? x.points - x.divisionSecond.points : undefined
    add(earn(s, {
      key: `division:${w.year}`, kind: 'divisionTitle', copy: x.two ? 'tierFirst' : 'divisionTitle', model: 'pennant', rank: 66,
      year: w.year, day: x.day, teamIds: [w.userTeamId],
      facts: { division: x.divisionName, ...(x.two ? { two: 1 } : {}), season, teamName: t.teamName, record, points: x.points, ...(second ? { second: second.name } : {}), ...(ahead !== undefined && ahead > 0 ? { pointsAhead: ahead, pointsAheadText: plural(ahead, 'point') } : {}), ...topF },
      ...t,
    }))
  }
  // #6 best record
  if (x.presidents) {
    const second = x.leagueSecond ? w.team(x.leagueSecond.teamId) : null
    const ahead = x.leagueSecond ? x.points - x.leagueSecond.points : undefined
    add(earn(s, {
      key: `bestRecord:${w.year}`, kind: 'bestRecord', copy: 'bestRecord', model: 'shield', rank: 76,
      year: w.year, day: x.day, teamIds: [w.userTeamId],
      facts: { trophy: w.names.bestRecord, season, teamName: t.teamName, record, points: x.points, ...(second ? { second: second.name } : {}), ...(ahead !== undefined && ahead > 0 ? { pointsAhead: ahead, pointsAheadText: plural(ahead, 'point') } : {}), ...topF },
      ...t,
    }))
  }
  // #10 awards to your players
  for (const a of x.awards) {
    const p = w.player(a.pid)
    if (!p) continue
    add(earn(s, {
      key: `award:${a.awardId}:${w.year}`, kind: 'award', copy: 'award', model: 'trophy', rank: 80,
      year: w.year, day: x.day, playerIds: [a.pid],
      facts: {
        award: w.names.award(a.awardId), awardId: a.awardId, name: p.name, value: a.value, season, pos: p.pos, posLong: POS_LONG[p.pos] ?? p.pos, age: p.age,
        ...(a.signYear && a.contractYears ? { signYear: String(a.signYear), contractYears: a.contractYears } : {}),
      },
      ...t,
    }))
  }
  // #13 retired numbers for players who played for you
  for (const r of x.retiredNumbers) {
    const pid = r.pid
    const fy = pid ? getMap(s.forYou, pid) : undefined
    if (!fy || fy[0] <= 0) continue
    add(earn(s, {
      key: `retired:${r.number}:${r.player}`, kind: 'retiredNumber', copy: 'retiredNumber', model: 'sweater', rank: 84,
      year: w.year, day: x.day, playerIds: [pid!],
      facts: { number: r.number, name: r.player, season, gpForYou: fy[0], pointsForYou: fy[1] + fy[2] },
      ...t,
    }))
  }

  // captaincy tenure
  if (x.captainId) {
    if (s.captain && s.captain.id === x.captainId) s.captain.seasons += 1
    else s.captain = { id: x.captainId, seasons: 1, named: s.captain?.id === x.captainId ? s.captain.named : false }
  } else s.captain = null

  // farm graduates
  for (const pid of x.ahlPlayers) if (!s.farm.includes(pid)) s.farm.push(pid)

  const ptsPct = pointsShare(x.points, x.gamesPlayed)
  const rivalSeries = !!s.season.rivalId && s.season.rivalW > s.season.rivalL
  const row = { year: w.year, ptsPct, rank: x.rank, teams: x.teams, playoffs: x.madePlayoffs, divisionWin: x.divisionRank === 1, cup: x.wonCup, promisesMet: s.season.promisesMet, promisesMissed: s.season.promisesMissed, rivalSeries }
  s.history = [...s.history.filter((h) => h.year !== w.year), row]
  const H = s.history

  /* ── challenges read at season end ── */
  const lines = s.season.lines
  const gpOf = (pid: string): number => getMap(lines, pid)?.[0] ?? 0
  // 2 Late-round find
  for (const [pid, [, round]] of s.picks) {
    if (round >= 4 && (getMap(s.forYou, pid)?.[0] ?? 0) >= 200) {
      const p = w.player(pid)
      if (p) out.push(...challengeDone(s, w, 'lateRoundFind', x.day, { detail: `${p.name}, a round-${round} pick, reached 200 games for the club.` }, [pid]))
    }
  }
  // 3 Steal of the draft
  const topF6 = x.forwardsByToi.slice(0, 6), topD4 = x.defenceByToi.slice(0, 4)
  for (const [pid, [yr, , overall]] of s.picks) {
    if (overall > 60 && w.year - yr <= 5 && (topF6.includes(pid) || topD4.includes(pid))) {
      const p = w.player(pid)
      if (p) out.push(...challengeDone(s, w, 'stealOfDraft', x.day, { detail: `${p.name} went ${ordinalOf(overall)} overall in ${yr}. In ${season} he played ${topD4.includes(pid) ? 'top-four defence' : 'top-six minutes up front'}.` }, [pid]))
    }
  }
  // 4 Man of his word: board promises met, none missed, three straight seasons
  const last3 = H.slice(-3)
  if (last3.length === 3 && last3.every((h) => h.promisesMet > 0 && h.promisesMissed === 0) && last3[0]!.year === w.year - 2) {
    out.push(...challengeDone(s, w, 'manOfHisWord', x.day, { detail: `Every board promise kept for three straight seasons, ${seasonLabel(w.year - 2)} to ${season}.` }))
  }
  // 6 Worst to first
  const prev = H.find((h) => h.year === w.year - 1)
  if (prev && prev.rank > prev.teams - 5 && x.madePlayoffs) {
    out.push(...challengeDone(s, w, 'worstToFirst', x.day, { detail: `${ordinalOf(prev.rank)} of ${prev.teams} in ${seasonLabel(prev.year)}. A playoff spot in ${season}.` }))
  }
  // 7 Goalie whisperer
  for (const gk of x.goalies) {
    const acq = getMap(s.acquired, gk.pid)
    if (acq && gk.starts >= 50 && gk.svPct >= 0.915) {
      const p = w.player(gk.pid)
      if (p) out.push(...challengeDone(s, w, 'goalieWhisperer', x.day, { detail: `${p.name}: ${gk.starts} starts and a .${Math.round(gk.svPct * 1000)} save percentage in ${season}, after you brought him in.` }, [gk.pid]))
    }
  }
  // 8 Captain's letter: a captain named on your watch wears the C for five seasons
  if (s.captain && s.captain.named && s.captain.seasons >= 5) {
    const p = w.player(s.captain.id)
    if (p) out.push(...challengeDone(s, w, 'captainsLetter', x.day, { detail: `${p.name} has worn the C for five seasons since you gave it to him.` }, [s.captain.id]))
  }
  // 12 Quiet room
  if (s.season.tradeRequests === 0 && s.season.feuds === 0 && x.openFeuds === 0 && x.gamesPlayed > 0) {
    out.push(...challengeDone(s, w, 'quietRoom', x.day, { detail: `${season}: no trade requests and no feuds in the room, start to finish.` }))
  }
  // 13 Farm to table
  const farmers = s.farm.filter((pid) => gpOf(pid) >= 40)
  if (farmers.length >= 3) {
    const names = farmers.slice(0, 3).map((pid) => w.player(pid)?.name ?? '').filter(Boolean)
    out.push(...challengeDone(s, w, 'farmToTable', x.day, { detail: `${prosaicList(names)} all came up through the farm and played 40 or more games in ${season}.` }, farmers.slice(0, 3)))
  }
  // 14 Rivalry owned
  const rivalRuns = H.slice(-3)
  if (rivalRuns.length === 3 && rivalRuns.every((h) => h.rivalSeries) && s.season.rivalId) {
    const rv = w.team(s.season.rivalId)
    out.push(...challengeDone(s, w, 'rivalryOwned', x.day, { detail: `Three straight season series won against ${rv?.name ?? 'the rival'}.`, rival: rv?.name ?? '' }))
  }
  // 15 Rookie of the year, ours
  if (x.rookieAwardPid && isPick(s, x.rookieAwardPid)) {
    const p = w.player(x.rookieAwardPid)
    if (p) out.push(...challengeDone(s, w, 'rookieOurs', x.day, { detail: `${p.name}, drafted by you, won the ${w.names.award('Rookie of the Year')} in ${season}.` }, [x.rookieAwardPid]))
  }
  // 16 Rebuild done right
  if (x.divisionRank === 1) {
    const low = H.find((h) => h.year < w.year && h.year >= w.year - 4 && h.ptsPct < 0.45)
    if (low) out.push(...challengeDone(s, w, 'rebuildDone', x.day, { detail: `A .${Math.round(low.ptsPct * 1000)} points percentage in ${seasonLabel(low.year)}. The division in ${season}.` }))
  }
  // 17 Good word
  if (x.gmStanding >= 75) out.push(...challengeDone(s, w, 'goodWord', x.day, { detail: `Your standing around the league reached ${Math.round(x.gmStanding)} at the end of ${season}.` }))
  // 18 Deadline ace
  for (const [pid, pts] of s.season.playoffPts) {
    const acq = getMap(s.acquired, pid)
    if (acq && acq[3] === 1 && acq[0] === w.year && pts >= 10) {
      const p = w.player(pid)
      if (p) out.push(...challengeDone(s, w, 'deadlineAce', x.day, { detail: `${p.name}, picked up at the deadline, had ${pts} playoff points.` }, [pid]))
    }
  }
  // 21 One club man
  for (const [pid] of s.picks) {
    const fy = getMap(s.forYou, pid)
    if (fy && fy[0] >= 1000 && w.careerGp(pid) <= fy[0]) {
      const p = w.player(pid)
      if (p) out.push(...challengeDone(s, w, 'oneClubMan', x.day, { detail: `${p.name}: ${fy[0].toLocaleString('en-US')} games, every one of them for you.` }, [pid]))
    }
  }
  // 22 Everybody eats
  const twenty = lines.filter(([, l]) => l[1] >= 20)
  if (twenty.length >= 4) {
    const names = twenty.sort((a, b) => b[1][1] - a[1][1]).slice(0, 4).map(([pid, l]) => `${w.player(pid)?.name ?? '?'} (${l[1]})`)
    out.push(...challengeDone(s, w, 'everybodyEats', x.day, { detail: `Four 20-goal scorers in ${season}: ${prosaicList(names)}.` }))
  }

  // the new season's ledger
  s.season = emptySeason(w.year + 1, x.rivalId)
  return out
}

/* ────────────────────────── challenges (§3) ────────────────────────── */

export interface ChallengeDef {
  id: string
  name: string
  /** what completes it, in plain words */
  blurb: string
  /** the reward, as the wall shows it */
  reward: string
  model: ItemModel
  rank: number
}

export const CHALLENGES: readonly ChallengeDef[] = [
  { id: 'homegrown', name: 'Homegrown', blurb: 'Dress 8 or more of your own draft picks in a playoff game.', reward: 'Framed team photo with a "drafted here" ribbon', model: 'photo', rank: 62 },
  { id: 'lateRoundFind', name: 'Late-round find', blurb: 'A pick of yours from round 4 or later plays 200 games for the club.', reward: 'His draft card, signed', model: 'frame', rank: 58 },
  { id: 'stealOfDraft', name: 'Steal of the draft', blurb: 'A pick taken after 60th overall plays top-six forward or top-four defence minutes within five years.', reward: "The scout's report, framed", model: 'frame', rank: 60 },
  { id: 'manOfHisWord', name: 'Man of his word', blurb: 'Keep every board promise for three straight seasons.', reward: "The owner's handwritten note", model: 'letter', rank: 56 },
  { id: 'wonTheTrade', name: 'Won the trade', blurb: "Wrapped's hindsight grades one of your trades a clear win.", reward: 'Gold hindsight sticker on that trade', model: 'frame', rank: 50 },
  { id: 'worstToFirst', name: 'Worst to first', blurb: 'Make the playoffs the season after a bottom-five finish.', reward: 'The newspaper front page, framed', model: 'newspaper', rank: 64 },
  { id: 'goalieWhisperer', name: 'The goalie whisperer', blurb: 'A goalie you brought in posts a .915 save percentage over 50+ starts in a season.', reward: 'His mask, signed', model: 'mask', rank: 66 },
  { id: 'captainsLetter', name: "Captain's letter", blurb: 'A captain named on your watch wears the C for five seasons.', reward: 'The game-worn C, framed', model: 'letterC', rank: 63 },
  { id: 'tenStraight', name: 'Ten straight', blurb: 'Win ten games in a row.', reward: 'The streak whiteboard, in gold marker', model: 'whiteboard', rank: 55 },
  { id: 'roadWarriors', name: 'Road warriors', blurb: 'Win a playoff series without home ice.', reward: 'The bus-trip photo', model: 'polaroid', rank: 52 },
  { id: 'down31', name: 'Down 3–1', blurb: 'Win a playoff series after trailing 3–1.', reward: 'The game 7 puck, under glass', model: 'puckDome', rank: 68 },
  { id: 'quietRoom', name: 'Quiet room', blurb: 'A full season with no trade request and no open feud.', reward: 'Dressing-room nameplate set', model: 'nameplates', rank: 40 },
  { id: 'farmToTable', name: 'Farm to table', blurb: 'Three players from your farm each play 40+ games for you in one season.', reward: 'The affiliate pennant', model: 'pennant', rank: 54 },
  { id: 'rivalryOwned', name: 'Rivalry owned', blurb: 'Win the season series against your top rival three years running.', reward: "The rival's pennant, hung upside down", model: 'pennant', rank: 57 },
  { id: 'rookieOurs', name: 'Rookie of the year, ours', blurb: 'A player you drafted wins the rookie award.', reward: 'Mini rookie trophy', model: 'miniTrophy', rank: 67 },
  { id: 'rebuildDone', name: 'Rebuild done right', blurb: 'Win the division within four seasons of a sub-.450 season.', reward: 'The blueprint, framed and dated', model: 'blueprint', rank: 61 },
  { id: 'goodWord', name: 'Good word', blurb: 'Reach a league-wide standing of 75 at season end.', reward: "The league's executive nameplate", model: 'nameplates', rank: 48 },
  { id: 'deadlineAce', name: 'Deadline ace', blurb: 'A deadline pickup scores 10+ playoff points that spring.', reward: 'The deadline-day phone (a vintage handset)', model: 'phone', rank: 59 },
  { id: 'backToBack', name: 'Back-to-back', blurb: 'Win two championships in a row.', reward: 'A second ring box, the pair on the desk', model: 'ringBox', rank: 90 },
  { id: 'dynasty', name: 'Dynasty', blurb: 'Win three championships in five seasons.', reward: 'A glass case and its own light for the centre niche', model: 'photo', rank: 95 },
  { id: 'oneClubMan', name: 'One club man', blurb: 'A player you drafted plays 1,000 games, all of them for you.', reward: 'His sweater, framed', model: 'sweater', rank: 83 },
  { id: 'everybodyEats', name: 'Everybody eats', blurb: 'Four 20-goal scorers in one season.', reward: 'A signed team stick', model: 'stick', rank: 53 },
]

function challengeDone(s: OfficeState, w: OfficeWorld, id: string, day: number, facts: Facts, playerIds: string[] = []): CollectibleItem[] {
  const def = CHALLENGES.find((c) => c.id === id)
  if (!def || s.challenges[id]?.done) return []
  const season = seasonLabel(w.year)
  // Dynasty's reward is the case around the Cup, not a second trophy.
  const it = earn(s, {
    key: `challenge:${id}`, kind: 'challenge', copy: 'challenge', model: def.model, rank: def.rank,
    year: w.year, day, challengeId: id, playerIds,
    facts: { challengeName: def.name, plaqueLine: `${def.name} · ${season}`, season, reward: def.reward, ...facts },
    ...teamFacts(w),
  })
  s.challenges[id] = { done: true, year: w.year, ...(it ? { itemId: it.id } : {}) }
  return it ? [it] : []
}

/* ────────────────────────── evolution + the view ────────────────────────── */

export interface OfficeEvolution {
  tier: 1 | 2 | 3
  tierLabel: string
  /** day-one moving boxes still on the floor (0–3) */
  boxes: number
  dynasty: boolean
  seasons: number
}

export function officeEvolution(s: OfficeState, gmStanding: number): OfficeEvolution {
  const seasons = s.history.length
  const titles = s.items.filter((i) => (i.kind === 'cup' && i.model === 'cup') || i.kind === 'divisionTitle' || i.kind === 'bestRecord' || i.kind === 'conferenceTitle').length
  const cups = s.items.filter((i) => i.kind === 'cup' && i.model === 'cup').length
  let tier: 1 | 2 | 3 = 1
  if ((seasons >= 3 && (gmStanding >= 60 || titles > 0)) || cups > 0) tier = 2
  if (cups > 0 && seasons >= 4 || (seasons >= 8 && gmStanding >= 75) || cups >= 2) tier = 3
  const boxes = seasons > 0 ? 0 : s.gamesManaged === 0 ? 3 : s.gamesManaged < 20 ? 2 : 1
  return {
    tier,
    tierLabel: tier === 3 ? 'The corner suite' : tier === 2 ? 'Built-ins and the leather chair' : 'A working office',
    boxes,
    dynasty: !!s.challenges['dynasty']?.done,
    seasons,
  }
}

/** Engraved category on a niche's nameplate once it holds something. */
export const NICHE_LABEL: Record<string, string> = {
  '00': 'MILESTONES', '01': 'MILESTONES', '02': 'MILESTONES', '03': 'MILESTONES',
  '10': 'HONOURS', '11': 'CHAMPIONS', '13': 'HONOURS',
  '20': 'THE RECORD BOOK', '21': 'HONOURED', '23': 'THE RECORD BOOK',
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Nov 12, 2026" for a match day of the season starting in `year` (Oct 1 = day 1); the summer
 *  after it for day 0 (offseason events). Matches views.dayToDateISO. */
export function officeDateLabel(year: number, day: number): string {
  if (day <= 0) return `summer ${year + 1}`
  const d = new Date(dayToDateISO(year, day) + 'T00:00:00Z')
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`
}

export const officeSeasonLabel = seasonLabel

/** A short engraving for the renderer (the number on a puck, a year on a pennant). */
export function officeBadge(it: CollectibleItem): string | null {
  const f = it.facts
  switch (it.kind) {
    case 'milestonePuck': return typeof f['n'] === 'number' ? String(f['n']) : null
    case 'retiredNumber': return String(f['number'] ?? '')
    case 'streak': return typeof f['n'] === 'number' ? String(f['n']) : null
    // the Ten straight whiteboard carries the run's length, not the year
    case 'challenge': return it.challengeId === 'tenStraight' ? String(typeof f['n'] === 'number' ? f['n'] : 10) : String(it.year)
    case 'divisionTitle': case 'conferenceTitle': case 'bestRecord': case 'cup': return seasonLabel(it.year)
    default: return String(it.year)
  }
}

/** Award family for the trophy model (each family has its own silhouette in the item library). */
const AWARD_VARIANT: Record<string, string> = {
  'Most Valuable Player': 'mvp', 'Art Ross Trophy': 'scoring', 'Top Goal Scorer': 'goals', 'Best Playmaker': 'playmaker',
  'Best Defenseman': 'defence', 'Best Goaltender': 'goalie', 'Rookie of the Year': 'rookie',
}
export function officeVariant(it: CollectibleItem): string | null {
  if (it.kind !== 'award') return null
  const byId = AWARD_VARIANT[String(it.facts['awardId'] ?? '')]
  if (byId) return byId
  // items earned before the id was stored: read the vanilla display name
  const name = String(it.facts['award'] ?? '').toLowerCase()
  return /goaltend|goalie/.test(name) ? 'goalie' : /rookie/.test(name) ? 'rookie' : /defen/.test(name) ? 'defence'
    : /goal scorer/.test(name) ? 'goals' : /scoring/.test(name) ? 'scoring' : /playmak/.test(name) ? 'playmaker' : 'mvp'
}

export function nameplates(s: OfficeState): Record<string, string> {
  const out: Record<string, string> = {}
  for (const slotId of Object.keys(s.slots)) {
    const n = nicheOfSlot(slotId)
    // the puck rail's stands carry their own plates; a niche plate only sits under a filled niche
    if (n && !n.startsWith('0') && NICHE_LABEL[n]) out[n] = NICHE_LABEL[n]!
  }
  return out
}
