/**
 * Card packs — the collection behind the Office's binder (docs/CARD-PACKS.md).
 *
 * Packs are a rare reward for things the career really did: never bought, never sold, never upgraded.
 * This module is the pure half: the state, printing a pack, opening it, the book value of a card and
 * the rare "this one jumped" callout. It reads a CardWorld (cardWorld.ts builds one from the career)
 * and never touches the sim.
 *
 * Rules that live here:
 *  - A pack's five cards are printed the moment it is EARNED and stored in the save, from a seed made
 *    of the career seed and the pack's own key. Reloading a save can never re-roll a sealed pack, and
 *    no RNG stream of the sim is read or advanced.
 *  - Facts on a card are stored at print time. Tier is the player's level that season and never moves.
 *  - Never the same player and season twice, except that a man's Rookie Card may follow a farm card.
 *  - The finish (holo, prism, gold foil, one of one) is rolled at print time from the same seed as the
 *    pack. It says nothing about the player and is never upgraded.
 *  - Book value is computed from what the player has publicly done (level among the league's men, this
 *    season's production, awards, milestones, the Hall). Hidden ratings such as potential are never read.
 */
import { Rng, deriveSeed } from '@engine/shared/rng'
import { rollChase, type CardSet, type ChasePick, type SetSource } from './cardSets'
import { stableSeed } from '@engine/story/prose'
import {
  baseNote, cupGoalNote, debutNote, draftNote, foilNote, lateNote, legendNote, packReason, playoffNote, signedNote,
  type PackReasonFacts,
} from '@engine/story/cardCopy'

/* ────────────────────────── types ────────────────────────── */

/** 0 Bronze · 1 Silver · 2 Gold · 3 Diamond */
export type CardTier = 0 | 1 | 2 | 3
export const TIER_NAMES = ['Bronze', 'Silver', 'Gold', 'Diamond'] as const

/**
 * base = the league set · draft = draft-day card · rookie = first game for you · playoff = a series hero
 * foil = an award winner · legend = club history and the Hall · auto = a signed legend · one = the 1-of-1
 */
export type CardPrint = 'base' | 'draft' | 'rookie' | 'playoff' | 'foil' | 'legend' | 'auto' | 'one'

/** The printing finish: luck, separate from tier (docs/CARD-PACKS.md has the odds). */
export type CardFinish = 'holo' | 'prism' | 'gold' | 'one'
export const FINISH_NAMES: Record<CardFinish, string> = { holo: 'Holo', prism: 'Cracked ice', gold: 'Gold foil', one: 'One of one' }
/** Chance per card printed. The Cup winner's one of one is earned and never rolled. */
export const FINISH_ODDS: Record<CardFinish, number> = { holo: 1 / 24, prism: 1 / 75, gold: 1 / 200, one: 1 / 1500 }
/** Print run of the numbered finishes. */
export const FINISH_RUN: Partial<Record<CardFinish, number>> = { prism: 99, gold: 25, one: 1 }
/** One pack in this many has a legend among its league cards. */
export const LEGEND_PACK_ODDS = 16

export type PackTheme =
  | 'opening' | 'draft' | 'playoff' | 'cup' | 'milestone' | 'challenge' | 'awards' | 'wrapped' | 'legends' | 'mission' | 'set'

/** One stat line as printed. Goalies carry w/so/sv instead of g/a. */
export interface CardLine {
  /** season start year; absent = career totals */
  y?: number
  /** where it was played, when not the top league ("Farm", or another league's name) */
  lg?: string
  gp: number
  g?: number
  a?: number
  w?: number
  so?: number
  /** save percentage ×1000 */
  sv?: number
  /** points, when the record has them but not how they split */
  pts?: number
}

/** What a legend's card carries beyond a player's. Only what the career's records hold. */
export interface LegendPrint {
  /** first and last season (start years), when known */
  from?: number
  to?: number
  hall?: number
  /** his number, retired by the club on the card */
  rafters?: number
  honours: string[]
  /** his line with the club on the card */
  club?: CardLine
}

/** What the printer writes on a card. */
export interface CardFacts {
  name: string
  pos: string
  age?: number
  num?: number
  /** the club whose sweater he wears on the card */
  tid?: string
  team?: string
  faceId?: string
  hand?: 'L' | 'R'
  nat?: string
  ht?: number
  wt?: number
  /** "2027 draft, round 1, 12th overall" facts */
  draft?: { y: number; r: number; o: number; club?: string }
  line?: CardLine
  career?: CardLine
  /** plays on a farm club / still with another league's club */
  where?: 'farm' | 'prospect'
  rookie?: boolean
  born?: string
  /** the scouting line on the back, from the club's own read of him */
  scout?: string
  leg?: LegendPrint
  /** rank in club scoring this season (20+ games), 1-based */
  clubRank?: number
}

export interface Card extends CardFacts {
  id: string
  pid: string
  /** edition season (start year) */
  y: number
  tier: CardTier
  print: CardPrint
  fin?: CardFinish
  /** serial number and print run */
  sn?: [number, number]
  /** a true Rookie Card: printed in his draft summer or his first season in the league */
  rc?: 1
  /** his rookie season, filled in as it is played and final once it is over */
  rl?: CardLine
  /** which card of which earned pack this is, the same on every timeline of a career (the All Careers binder) */
  slot?: string
  /** the line printed on the back */
  note: string
  /** the pack it came out of */
  from: PackTheme
  /** book value when printed, then one mark per summer (last few kept): the trend */
  marks: number[]
  /** the best standing its man has had since it was printed, retirement and the Hall aside */
  peak?: number
  /** not looked at in the binder yet */
  fresh?: 1
}

export interface SealedPack {
  id: string
  theme: PackTheme
  y: number
  /** "Jun 10, 2028" */
  date: string
  /** why it was earned, printed on the wrapper */
  reason: string
  cards: Card[]
}

export interface CardState {
  board?: import('./cardGoals').Board
  credit?: number
  rewards?: number
  album?: Record<string, number>
  version: 1
  startYear: number
  /** running number for pack and card ids */
  n: number
  packs: SealedPack[]
  cards: Card[]
  /** trigger keys already paid out */
  keys: string[]
  /** earned specials waiting for the next pack */
  inserts: Card[]
  /** Office collectibles already looked at */
  officeSeen: number
  /** title rosters, for the Cup-roster mission */
  cups: Array<{ y: number; pids: string[]; name: string }>
  /** mission id → season it was finished */
  missions: Record<string, number>
  /** value callouts sent: [cardId, year] */
  spikes: Array<[string, number]>
  /** packs earned per season, newest last (for the binder's header and the harness) */
  earned: Array<[number, number]>
  /** the price guide the marks were written with; absent = the first one, where a card fell as its man got old */
  guide?: 2
  /** curated sets, written down as their seasons closed (cardSets.ts); absent = never looked */
  sets?: CardSet[]
  /** the set the GM is chasing */
  chase?: string
  /** finished sets whose pack has not been paid yet, and packs paid for sets this season */
  due?: string[]
  setPaid?: [year: number, packs: number]
  /** cards on the showcase page, in order */
  showcase?: string[]
}

export function emptyCards(year: number, officeSeen = 0): CardState {
  return { version: 1, startYear: year, n: 0, packs: [], cards: [], keys: [], inserts: [], officeSeen, cups: [], missions: {}, spikes: [], earned: [], guide: 2 }
}

/** A loaded state with any missing field filled in (older saves, hand-edited saves). */
export function normalizeCards(raw: Partial<CardState> | undefined, year: number): CardState {
  const s: CardState = { ...emptyCards(raw?.startYear ?? year), ...(raw ?? {}), version: 1 }
  if (raw && raw.guide === undefined) delete s.guide
  // "A. Man, A. Man broke the franchise record for career goals record (50)", from before the headline was read right
  const said = (t: string): string => t.replace(/([^.,(]+), \1 broke (.+?) record( \(|,)/g, '$1 broke $2$3')
  for (const c of [...s.cards, ...s.inserts, ...s.packs.flatMap((p) => p.cards)]) c.note = said(c.note)
  for (const p of s.packs) p.reason = said(p.reason)
  return s
}

/* ────────────────────────── the world the printer reads ────────────────────────── */

export interface CardCandidate {
  pid: string
  tier: CardTier
  /** top-league roster · farm club · rights held, playing elsewhere */
  where: 'club' | 'farm' | 'prospect'
  /** in the user's organisation */
  org: boolean
  /** on a club in his first season in the league */
  rookie?: boolean
}

export interface LegendCandidate {
  /** live player id when the save has him, else a stable synthetic one */
  pid: string
  tier: CardTier
  facts: CardFacts
  hall?: number
  retiredYear?: number
  number?: number
  club: boolean
}

/** A man's standing in the hobby. */
export interface CardStanding {
  /** today, `lift` included */
  now: number
  /** 0–1: the share of the best standing he ever had that he cannot lose (1 = he has made it) */
  kept: number
  /** what retirement and the Hall add on top of that best */
  lift: number
}

export interface CardWorld {
  seed: number
  year: number
  /** "Nov 12, 2026" today */
  date: string
  clubName: string
  /** everyone in the league: clubs, farms, held prospects */
  albumFacts?(pid: string): CardFacts | null
  pool(): CardCandidate[]
  candidate(pid: string): CardCandidate | null
  facts(pid: string): CardFacts | null
  legends(): LegendCandidate[]
  /** what the hobby thinks of a man today (see cardWorld.ts); legends included */
  stature(pid: string): number
  /** the same, with what of it he keeps for good (absent: it moves freely both ways) */
  standing?(pid: string): CardStanding
  /** a legend by his id */
  legend?(pid: string): LegendCandidate | undefined
  /** what a card printed late says of a man, from one of his seasons (the one asked for when he played in it) */
  lateFacts?(pid: string, year: number, draft: boolean): { facts: CardFacts; tier: CardTier; y: number } | null
  /** what the seasons played so far offer a set */
  sets?: SetSource
  /** his top-league line in one season, if he played */
  seasonLine?(pid: string, year: number): CardLine | undefined
}

/* ────────────────────────── printing ────────────────────────── */

/** Stars are only slightly likelier; farmhands and prospects turn up, less often than club men. */
const TIER_WEIGHT: Record<CardTier, number> = { 0: 1, 1: 1, 2: 1.3, 3: 1.6 }
const WHERE_WEIGHT: Record<CardCandidate['where'], number> = { club: 1, farm: 0.45, prospect: 0.25 }
/** A man a mission is still missing is somewhat likelier, so missions finish without grinding. */
const WANTED_WEIGHT = 5
export const PACK_SIZE = 5

const nextId = (s: CardState, p: string): string => `${p}${++s.n}`

/** Is this player's card for this season already printed (owned, sealed or waiting)? */
export function hasPrinted(s: CardState, pid: string, year: number): boolean {
  const hit = (c: Card): boolean => c.pid === pid && c.y === year
  return s.cards.some(hit) || s.inserts.some(hit) || s.packs.some((p) => p.cards.some(hit))
}

/** A Rookie Card: his draft-day card, or any card from his first season in the league. */
export function isRookieCard(c: Pick<Card, 'rc' | 'print'>): boolean { return c.rc === 1 || c.print === 'rookie' }
function hasRookieCard(s: CardState, pid: string, year: number): boolean {
  const hit = (c: Card): boolean => c.pid === pid && c.y === year && isRookieCard(c)
  return s.cards.some(hit) || s.inserts.some(hit) || s.packs.some((p) => p.cards.some(hit))
}

/** The finish of one card, from its own seed. Rarest first, so the odds are exactly the table's. */
export function rollFinish(seed: number): { fin: CardFinish; sn?: [number, number] } | null {
  const rng = new Rng(seed)
  let r = rng.next()
  for (const fin of ['one', 'gold', 'prism', 'holo'] as const) {
    if (r < FINISH_ODDS[fin]) {
      const run = FINISH_RUN[fin]
      return run ? { fin, sn: [1 + Math.floor(rng.next() * run), run] } : { fin }
    }
    r -= FINISH_ODDS[fin]
  }
  return null
}
/** A finish for certain, the four in the same proportions as the open odds. */
export function sureFinish(seed: number): { fin: CardFinish; sn?: [number, number] } {
  const rng = new Rng(seed)
  const all = ['one', 'gold', 'prism', 'holo'] as const
  let r = rng.next() * all.reduce((a, f) => a + FINISH_ODDS[f], 0)
  const fin = all.find((f) => (r -= FINISH_ODDS[f]) < 0) ?? 'holo'
  const run = FINISH_RUN[fin]
  return run ? { fin, sn: [1 + Math.floor(rng.next() * run), run] } : { fin }
}
/** What the card shows: the Cup winner is a one of one by what it is. */
export function finishOf(c: Pick<Card, 'fin' | 'print'>): CardFinish | undefined { return c.print === 'one' ? 'one' : c.fin }

function printCard(s: CardState, w: CardWorld, a: {
  pid: string; tier: CardTier; print: CardPrint; facts: CardFacts; note: string; from: PackTheme; y?: number
  /** what the finish is rolled from, besides the player: the pack's key */
  finKey: string
}): Card {
  const y = a.y ?? w.year
  const roll = a.print === 'one' ? { fin: 'one' as const, sn: [1, 1] as [number, number] } : rollFinish(deriveSeed(w.seed, 0xca2dc, stableSeed(`${a.finKey}:${a.pid}:${a.print}:${y}`)))
  const rc = !a.facts.leg && (a.print === 'rookie' || a.print === 'draft' || (a.facts.rookie === true && !a.facts.where))
  const rl = rc && a.print !== 'draft' ? w.seasonLine?.(a.pid, y) : undefined
  const card: Card = {
    ...a.facts, id: nextId(s, 'c'), pid: a.pid, y, tier: a.tier, print: a.print, note: a.note, from: a.from, marks: [],
    ...(roll ?? {}), ...(rc ? { rc: 1 as const } : {}), ...(rl ? { rl } : {}),
  }
  raisePeak(card, w)
  card.marks = [bookValue(card, w)]
  return card
}

/** Print a special outside any pack; it slides into the next pack earned. */
export function queueInsert(s: CardState, w: CardWorld, pid: string, print: 'rookie' | 'foil' | 'one' | 'auto', note: string, minTier: CardTier = 0): Card | null {
  const facts = w.facts(pid)
  if (!facts || s.inserts.some((c) => c.pid === pid && c.y === w.year && c.print === print)) return null
  const tier = Math.max(w.candidate(pid)?.tier ?? 0, minTier) as CardTier
  const c = printCard(s, w, { pid, tier, print, facts, note, from: 'milestone', finKey: 'insert' })
  s.inserts.push(c)
  return c
}

/** A name the pack must or may hold, best first. */
export interface ThemePick {
  pid: string
  print?: CardPrint
  note?: string
}

export interface PackOrder {
  theme: PackTheme
  /** one pack per key, ever */
  key: string
  reason: PackReasonFacts
  /** names for the themed slots, in order of preference */
  picks?: ThemePick[]
  /** how many of the four league slots the theme fills (default 0) */
  themed?: number
  /** players a mission still needs */
  wanted?: ReadonlySet<string>
  /** Legends pack: the men it was earned for (player id or name); they go in first */
  honour?: readonly string[]
  /** a set being chased: one or two league places may go to men it still needs */
  chase?: { odds: number; picks: ChasePick[] } | null
  /** at least one of the five comes with a rare finish */
  rare?: boolean
  /** names this pack on every timeline of the career; default: the key */
  slot?: string
}

/** Earn a pack: print its five cards now and leave it sealed. Null when the key has already paid out. */
export function grantPack(s: CardState, w: CardWorld, o: PackOrder): SealedPack | null {
  if (s.keys.includes(o.key)) return null
  s.keys.push(o.key)
  const rng = new Rng(deriveSeed(w.seed, 0xca2d5, stableSeed(o.key)))
  const out: Card[] = []
  const inPack = new Set<string>()
  const printed = new Set([...s.cards,...s.inserts,...s.packs.flatMap(p => p.cards)].filter(c => c.y === w.year).map(c => c.pid))
  // a man printed on the farm in October can still have his Rookie Card once he is up
  const free = (pid: string, cand?: CardCandidate | null): boolean => {
    if (inPack.has(pid)) return false
    if (!printed.has(pid)) return true
    const c = cand === undefined ? w.candidate(pid) : cand
    return c?.rookie === true && !hasRookieCard(s, pid, w.year)
  }
  const add = (c: Card): void => { out.push(c); inPack.add(c.pid) }

  // 1. specials earned on the ice go in first (at most two a pack; the rest wait)
  s.inserts.sort((a, b) => cardHeat(b) - cardHeat(a))
  while (s.inserts.length > 0 && out.length < 2) add({ ...s.inserts.shift()!, from: o.theme })

  // 2. the theme's own names
  let themed = Math.min(o.themed ?? 0, PACK_SIZE - 1)
  if (o.theme === 'legends') {
    const legends = w.legends().filter((l) => !hasLegend(s, l.pid) && !inPack.has(l.pid))
    const honoured = new Set((o.honour ?? []).map((h) => h.toLowerCase()))
    const isHonoured = (l: LegendCandidate): boolean => honoured.has(l.pid.toLowerCase()) || honoured.has(l.facts.name.toLowerCase())
    const order = weightedOrder(rng, legends, legendWeight)
    for (const l of [...order.filter(isHonoured), ...order.filter((x) => !isHonoured(x))]) {
      if (themed <= 0 || out.length >= PACK_SIZE - 1) break
      add(printLegend(s, w, l, o, !out.some((c) => c.print === 'auto')))
      themed--
    }
  } else {
    for (const p of o.picks ?? []) {
      if (themed <= 0 || out.length >= PACK_SIZE - 1) break
      if (!free(p.pid)) continue
      const facts = w.facts(p.pid)
      if (!facts) continue
      const tier = w.candidate(p.pid)?.tier ?? 0
      add(printCard(s, w, { pid: p.pid, tier, print: p.print ?? 'base', facts, from: o.theme, finKey: o.key, note: p.note ?? baseNote(facts, `${p.pid}:${w.year}`) }))
      themed--
    }
  }

  // 3. the league: everyone, the depth men included
  const pool = w.pool()
  const weight = (c: CardCandidate): number =>
    WHERE_WEIGHT[c.where] * TIER_WEIGHT[c.tier] * (o.wanted?.has(c.pid) ? WANTED_WEIGHT : 1)
  const draw = (from: CardCandidate[]): boolean => {
    for (let guard = 0; guard < 40; guard++) {
      const c = weightedPick(rng, from.filter((x) => free(x.pid, x)), weight)
      if (!c) return false
      const facts = w.facts(c.pid)
      if (!facts) { inPack.add(c.pid); continue }
      add(printCard(s, w, { pid: c.pid, tier: c.tier, print: 'base', facts, from: o.theme, finKey: o.key, note: baseNote(facts, `${c.pid}:${w.year}`) }))
      return true
    }
    return false
  }
  // 4. one of the five is always from your own organisation, and one is always better than Bronze
  const org = pool.filter((c) => c.org)
  const dull = (): boolean => out.every((c) => c.tier === 0)
  const better = (from: CardCandidate[]): CardCandidate[] => {
    const l = out.length === PACK_SIZE - 1 && dull() ? from.filter((c) => c.tier > 0 && free(c.pid, c)) : []
    return l.length > 0 ? l : from
  }
  // now and then one of the league cards is a legend (its own seed, so the rest of the pack is not moved)
  if (o.theme !== 'legends' && out.length < PACK_SIZE - 2) {
    const lr = new Rng(deriveSeed(w.seed, 0xca2db, stableSeed(o.key)))
    if (lr.next() < 1 / LEGEND_PACK_ODDS) {
      const l = weightedPick(lr, w.legends().filter((x) => !hasLegend(s, x.pid) && !inPack.has(x.pid)), legendWeight)
      if (l) add(printLegend(s, w, l, o, false))
    }
  }
  // the set the GM is chasing (its own seed again)
  if (o.chase) {
    for (const c of rollChase(w.seed, o.key, o.chase)) {
      if (out.length >= PACK_SIZE - 2 || inPack.has(c.pid)) continue
      const legend = c.how === 'legend' ? w.legend?.(c.pid) : undefined
      const late = c.how === 'late' ? w.lateFacts?.(c.pid, c.y, c.print === 'draft') : null
      const facts = c.how === 'today' ? w.facts(c.pid) : null
      if (legend) add(printLegend(s, w, legend, o, false))
      else if (late) add(printCard(s, w, { pid: c.pid, tier: late.tier, print: c.print, facts: late.facts, from: o.theme, finKey: o.key, y: late.y, note: c.print === 'draft' && late.facts.draft ? draftNote(late.facts.draft) : lateNote(c.set) }))
      else if (facts) add(printCard(s, w, { pid: c.pid, tier: w.candidate(c.pid)?.tier ?? 0, print: 'base', facts, from: o.theme, finKey: o.key, note: baseNote(facts, `${c.pid}:${w.year}`) }))
    }
  }
  while (out.length < PACK_SIZE - 2) if (!draw(pool)) break
  if (!out.some((c) => w.candidate(c.pid)?.org === true)) draw(better(org))
  while (out.length < PACK_SIZE) if (!draw(better(pool))) break // false: nobody left to print this season

  if (o.rare && !out.some(finishOf)) {
    const best = revealOrder(out)[out.length - 1]
    if (best) {
      Object.assign(best, sureFinish(deriveSeed(w.seed, 0xca2de, stableSeed(`${o.key}:${best.pid}`))))
      best.marks = [bookValue(best, w)]
    }
  }

  const pack: SealedPack = {
    id: nextId(s, 'p'), theme: o.theme, y: w.year, date: w.date, reason: packReason(o.reason),
    cards: revealOrder(out).map((c, i) => ({ ...c, slot: `${o.slot ?? o.key}#${i}` })),
  }
  s.packs.push(pack)
  const row = s.earned.find(([y]) => y === w.year)
  if (row) row[1]++
  else s.earned.push([w.year, 1])
  return pack
}

/** Club history first, and men the records know something about before bare names. */
function legendWeight(l: LegendCandidate): number {
  const known = (l.facts.career || l.facts.leg?.club ? 2 : 0) + (l.facts.tid ? 1 : 0)
  return (l.club ? 3 : 1) * (0.35 + known) * (1 + l.tier * 0.15)
}
function printLegend(s: CardState, w: CardWorld, l: LegendCandidate, o: PackOrder, signed: boolean): Card {
  return printCard(s, w, {
    pid: l.pid, tier: l.tier, print: signed ? 'auto' : 'legend', facts: l.facts, from: o.theme, finKey: o.key,
    note: signed ? signedNote(l) : legendNote(l),
  })
}

/** A legend's base print and his signature are each printed once, ever. */
function hasLegend(s: CardState, pid: string): boolean {
  const hit = (c: Card): boolean => c.pid === pid && (c.print === 'legend' || c.print === 'auto')
  return s.cards.some(hit) || s.inserts.some(hit) || s.packs.some((p) => p.cards.some(hit))
}

const PRINT_RANK: Record<CardPrint, number> = { base: 0, playoff: 0.3, draft: 0.4, rookie: 0.6, legend: 1.2, foil: 2.2, auto: 2.6, one: 9 }
const FINISH_RANK: Record<CardFinish, number> = { holo: 2.2, prism: 3.3, gold: 4.2, one: 9 }
/** How big a moment a card is: tier first, then what makes the print special, then its finish. */
export function cardHeat(c: Pick<Card, 'tier' | 'print' | 'fin'>): number {
  return c.tier + PRINT_RANK[c.print] + (c.fin && c.print !== 'one' ? FINISH_RANK[c.fin] : 0)
}

/** The best card is always last. */
export function revealOrder(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => cardHeat(a) - cardHeat(b) || (a.marks[0] ?? 0) - (b.marks[0] ?? 0) || (a.id < b.id ? -1 : 1))
}

function weightedPick<T>(rng: Rng, items: T[], weight: (t: T) => number): T | null {
  let total = 0
  for (const i of items) total += weight(i)
  if (total <= 0) return null
  let r = rng.next() * total
  for (const i of items) { r -= weight(i); if (r < 0) return i }
  return items[items.length - 1] ?? null
}

/** A weighted shuffle (heavier names tend to come first). */
export function weightedOrder<T>(rng: Rng, items: T[], weight: (t: T) => number): T[] {
  return items.map((t) => ({ t, k: -Math.log(1 - rng.next()) / Math.max(1e-6, weight(t)) })).sort((a, b) => a.k - b.k).map((x) => x.t)
}

/* ────────────────────────── opening ────────────────────────── */

/** Break the seal: the cards move to the binder. Null when there is no such sealed pack. */
export function openPack(s: CardState, packId: string): SealedPack | null {
  const i = s.packs.findIndex((p) => p.id === packId)
  if (i < 0) return null
  const pack = s.packs.splice(i, 1)[0]!
  const seen = new Set(s.cards.map(c => c.pid))
  for (const c of pack.cards) {
    if (seen.has(c.pid)) s.credit = (s.credit ?? 0) + 1
    seen.add(c.pid)
    s.cards.push({ ...c, fresh: 1 })
  }
  return pack
}

/** The GM has looked at these (omit = all of them). */
export function markCardsSeen(s: CardState, ids?: readonly string[]): void {
  const only = ids ? new Set(ids) : null
  for (const c of s.cards) if (c.fresh && (!only || only.has(c.id))) delete c.fresh
}

/* ────────────────────────── book value ────────────────────────── */

const TIER_FLOOR: Record<CardTier, number> = { 0: 2, 1: 5, 2: 15, 3: 40 }
const PRINT_MULT: Record<CardPrint, number> = { base: 1, playoff: 1.3, legend: 1.4, draft: 1.8, rookie: 2.4, foil: 2.5, auto: 3.5, one: 10 }
const FINISH_MULT: Record<CardFinish, number> = { holo: 2, prism: 3.5, gold: 6, one: 10 }
/** On a Rookie Card the player's own standing counts this much more: no card moves further with a career. */
const ROOKIE_SWING = 1.6

/**
 * Book value: a fixed part for the card itself (tier, print) and a moving part for the player's standing,
 * so a Bronze draft card of a future star climbs. Standing is mostly his career and does not fall with age
 * (standingFor); only a young man's hype settles when he never makes it. Older editions carry a small premium.
 */
export function cardValue(c: Pick<Card, 'tier' | 'print' | 'y' | 'fin' | 'rc'>, stature: number, year: number): number {
  return Math.max(1, Math.round(unrounded(c, stature, year)))
}
function unrounded(c: Pick<Card, 'tier' | 'print' | 'y' | 'fin' | 'rc'>, stature: number, year: number): number {
  const vintage = 1 + Math.min(0.4, Math.max(0, year - c.y) * 0.04)
  const rc = isRookieCard(c)
  const print = rc ? Math.max(PRINT_MULT.rookie, PRINT_MULT[c.print]) : PRINT_MULT[c.print]
  const fin = c.fin && c.print !== 'one' ? FINISH_MULT[c.fin] : 1
  return (TIER_FLOOR[c.tier] + stature * (rc ? ROOKIE_SWING : 1)) * print * fin * vintage
}

/** How his standing is read for one card: today's, or the share of his best he cannot lose, whichever is more. */
function standingFor(c: Pick<Card, 'pid' | 'peak'>, w: CardWorld): number {
  const s = w.standing?.(c.pid)
  return s ? Math.max(s.now, s.kept * (c.peak ?? 0) + s.lift) : w.stature(c.pid)
}
function raisePeak(c: Card, w: CardWorld): void {
  const s = w.standing?.(c.pid)
  if (s) c.peak = Math.max(c.peak ?? 0, Math.round((s.now - s.lift) * 100) / 100)
}
/** What the guide lists a card at today. */
export function bookValue(c: Card, w: CardWorld): number { return cardValue(c, standingFor(c, w), w.year) }

/** Remember the best every man has been (monthly, and whenever a mark is written). */
export function notePeaks(s: CardState, w: CardWorld): void {
  for (const c of [...s.cards, ...s.inserts, ...s.packs.flatMap((p) => p.cards)]) raisePeak(c, w)
}

/**
 * A binder priced by the first guide, where a card fell as its man got old: read the best standing back out of
 * the marks it has, and write today's price as the last mark, so nothing looks like a jump or a fall that
 * did not happen. The price of the day it was printed stays as it was.
 */
export function repriceCards(s: CardState, w: CardWorld): void {
  if (s.guide === 2) return
  s.guide = 2
  for (const c of [...s.cards, ...s.inserts, ...s.packs.flatMap((p) => p.cards)]) {
    // standing 0 and 1 give the two halves of the price; the age of the edition is left at its largest
    c.marks.forEach((m, i) => {
      const year = i === 0 ? c.y : w.year
      const base = unrounded(c, 0, year), step = unrounded(c, 1, year) - base
      c.peak = Math.max(c.peak ?? 0, Math.round(((m - base) / step) * 100) / 100)
    })
    raisePeak(c, w)
  }
  // sealed and waiting cards have never been seen: today's price is their first
  for (const c of [...s.inserts, ...s.packs.flatMap((p) => p.cards)]) c.marks = [bookValue(c, w)]
  for (const c of s.cards) {
    const now = bookValue(c, w)
    let best = 0
    const later = c.marks.slice(1).map((m) => (best = Math.max(best, m)))
    c.marks = later.length > 0 ? [c.marks[0]!, ...later.slice(0, -1), now] : [c.marks[0]!, now]
  }
}

/** How many marks a card keeps: the printed value plus the last summers. */
export const MARKS_KEPT = 7

/** Once a summer: write down every card's value (the trend the binder draws). */
export function markValues(s: CardState, w: CardWorld): void {
  fillRookieLines(s, w)
  notePeaks(s, w)
  for (const c of s.cards) {
    c.marks.push(bookValue(c, w))
    if (c.marks.length > MARKS_KEPT) c.marks.splice(1, c.marks.length - MARKS_KEPT)
  }
}

/** The year of a Rookie Card's season: a draft-day card waits for his first one. */
function fillRookieLines(s: CardState, w: CardWorld): void {
  for (const c of [...s.cards, ...s.inserts, ...s.packs.flatMap((p) => p.cards)]) {
    if (!isRookieCard(c) || (c.rl?.y !== undefined && c.rl.y < w.year)) continue
    const year = c.print === 'draft' ? w.year : c.y
    if (year !== w.year) continue
    const l = w.seasonLine?.(c.pid, year)
    if (l) c.rl = l
  }
}

/** Change against the last mark (last summer, or the day it was printed). */
export function cardTrend(c: Card, value: number): number { return value - (c.marks[c.marks.length - 1] ?? value) }

/* ────────────────────────── the callout ────────────────────────── */

export const SPIKE_MAX_PER_SEASON = 2
const SPIKE_RATIO = 2
const SPIKE_MIN_GAIN = 45

/** The cards that jumped since their last mark, biggest first; capped so it stays rare. */
export function findSpikes(s: CardState, w: CardWorld): Array<{ card: Card; from: number; to: number }> {
  const room = SPIKE_MAX_PER_SEASON - s.spikes.filter(([, y]) => y === w.year).length
  if (room <= 0) return []
  const hits: Array<{ card: Card; from: number; to: number }> = []
  const told = new Set(s.spikes.filter(([, y]) => w.year - y < 2).map(([id]) => id))
  for (const card of s.cards) {
    if (told.has(card.id)) continue
    const from = card.marks[card.marks.length - 1] ?? 0
    const to = bookValue(card, w)
    if (to >= from * SPIKE_RATIO && to - from >= SPIKE_MIN_GAIN) hits.push({ card, from, to })
  }
  hits.sort((a, b) => b.to - b.from - (a.to - a.from) || (a.card.id < b.card.id ? -1 : 1))
  // one callout per player, however many of his cards you hold
  const seen = new Set<string>()
  const out = hits.filter((h) => !seen.has(h.card.pid) && seen.add(h.card.pid)).slice(0, room)
  for (const h of out) s.spikes.push([h.card.id, w.year])
  if (s.spikes.length > 40) s.spikes.splice(0, s.spikes.length - 40)
  return out
}

export { cupGoalNote, debutNote, draftNote, foilNote, playoffNote, signedNote }
