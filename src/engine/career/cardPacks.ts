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
 *  - Never the same player and season twice.
 *  - Book value is computed from what the player has publicly done (level among the league's men, this
 *    season's production, awards, milestones, the Hall). Hidden ratings such as potential are never read.
 */
import { Rng, deriveSeed } from '@engine/shared/rng'
import { stableSeed } from '@engine/story/prose'
import {
  baseNote, cupGoalNote, debutNote, draftNote, foilNote, legendNote, packReason, playoffNote, signedNote,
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

export type PackTheme =
  | 'opening' | 'draft' | 'playoff' | 'cup' | 'milestone' | 'challenge' | 'awards' | 'wrapped' | 'legends' | 'mission'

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
  /** the line printed on the back */
  note: string
  /** the pack it came out of */
  from: PackTheme
  /** book value when printed, then one mark per summer (last few kept): the trend */
  marks: number[]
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
}

export function emptyCards(year: number, officeSeen = 0): CardState {
  return { version: 1, startYear: year, n: 0, packs: [], cards: [], keys: [], inserts: [], officeSeen, cups: [], missions: {}, spikes: [], earned: [] }
}

/** A loaded state with any missing field filled in (older saves, hand-edited saves). */
export function normalizeCards(raw: Partial<CardState> | undefined, year: number): CardState {
  return { ...emptyCards(raw?.startYear ?? year), ...(raw ?? {}), version: 1 }
}

/* ────────────────────────── the world the printer reads ────────────────────────── */

export interface CardCandidate {
  pid: string
  tier: CardTier
  /** top-league roster · farm club · rights held, playing elsewhere */
  where: 'club' | 'farm' | 'prospect'
  /** in the user's organisation */
  org: boolean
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

export interface CardWorld {
  seed: number
  year: number
  /** "Nov 12, 2026" today */
  date: string
  clubName: string
  /** everyone in the league: clubs, farms, held prospects */
  pool(): CardCandidate[]
  candidate(pid: string): CardCandidate | null
  facts(pid: string): CardFacts | null
  legends(): LegendCandidate[]
  /** what the hobby thinks of a man today (see cardWorld.ts); legends included */
  stature(pid: string): number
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

function printCard(s: CardState, w: CardWorld, a: {
  pid: string; tier: CardTier; print: CardPrint; facts: CardFacts; note: string; from: PackTheme; y?: number
}): Card {
  const card: Card = { ...a.facts, id: nextId(s, 'c'), pid: a.pid, y: a.y ?? w.year, tier: a.tier, print: a.print, note: a.note, from: a.from, marks: [] }
  card.marks = [cardValue(card, w.stature(a.pid), w.year)]
  return card
}

/** Print a special outside any pack; it slides into the next pack earned. */
export function queueInsert(s: CardState, w: CardWorld, pid: string, print: 'rookie' | 'foil' | 'one' | 'auto', note: string, minTier: CardTier = 0): Card | null {
  const facts = w.facts(pid)
  if (!facts || s.inserts.some((c) => c.pid === pid && c.y === w.year && c.print === print)) return null
  const tier = Math.max(w.candidate(pid)?.tier ?? 0, minTier) as CardTier
  const c = printCard(s, w, { pid, tier, print, facts, note, from: 'milestone' })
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
}

/** Earn a pack: print its five cards now and leave it sealed. Null when the key has already paid out. */
export function grantPack(s: CardState, w: CardWorld, o: PackOrder): SealedPack | null {
  if (s.keys.includes(o.key)) return null
  s.keys.push(o.key)
  const rng = new Rng(deriveSeed(w.seed, 0xca2d5, stableSeed(o.key)))
  const out: Card[] = []
  const inPack = new Set<string>()
  const free = (pid: string): boolean => !inPack.has(pid) && !hasPrinted(s, pid, w.year)
  const add = (c: Card): void => { out.push(c); inPack.add(c.pid) }

  // 1. specials earned on the ice go in first (at most two a pack; the rest wait)
  s.inserts.sort((a, b) => cardHeat(b) - cardHeat(a))
  while (s.inserts.length > 0 && out.length < 2) add({ ...s.inserts.shift()!, from: o.theme })

  // 2. the theme's own names
  let themed = Math.min(o.themed ?? 0, PACK_SIZE - 1)
  if (o.theme === 'legends') {
    const legends = w.legends().filter((l) => !hasLegend(s, l.pid) && !inPack.has(l.pid))
    const order = weightedOrder(rng, legends, (l) => (l.club ? 3 : 1) * (1 + l.tier * 0.15))
    for (const l of order) {
      if (themed <= 0 || out.length >= PACK_SIZE - 1) break
      const signed = !out.some((c) => c.print === 'auto')
      add(printCard(s, w, {
        pid: l.pid, tier: l.tier, print: signed ? 'auto' : 'legend', facts: l.facts, from: o.theme,
        note: signed ? signedNote(l) : legendNote(l),
      }))
      themed--
    }
  } else {
    for (const p of o.picks ?? []) {
      if (themed <= 0 || out.length >= PACK_SIZE - 1) break
      if (!free(p.pid)) continue
      const facts = w.facts(p.pid)
      if (!facts) continue
      const tier = w.candidate(p.pid)?.tier ?? 0
      add(printCard(s, w, { pid: p.pid, tier, print: p.print ?? 'base', facts, from: o.theme, note: p.note ?? baseNote(facts, `${p.pid}:${w.year}`) }))
      themed--
    }
  }

  // 3. the league: everyone, the depth men included
  const pool = w.pool()
  const weight = (c: CardCandidate): number =>
    WHERE_WEIGHT[c.where] * TIER_WEIGHT[c.tier] * (o.wanted?.has(c.pid) ? WANTED_WEIGHT : 1)
  const draw = (from: CardCandidate[]): boolean => {
    for (let guard = 0; guard < 40; guard++) {
      const c = weightedPick(rng, from.filter((x) => free(x.pid)), weight)
      if (!c) return false
      const facts = w.facts(c.pid)
      if (!facts) { inPack.add(c.pid); continue }
      add(printCard(s, w, { pid: c.pid, tier: c.tier, print: 'base', facts, from: o.theme, note: baseNote(facts, `${c.pid}:${w.year}`) }))
      return true
    }
    return false
  }
  // 4. one of the five is always from your own organisation, and one is always better than Bronze
  const org = pool.filter((c) => c.org)
  const dull = (): boolean => out.every((c) => c.tier === 0)
  const better = (from: CardCandidate[]): CardCandidate[] => {
    const l = out.length === PACK_SIZE - 1 && dull() ? from.filter((c) => c.tier > 0 && free(c.pid)) : []
    return l.length > 0 ? l : from
  }
  while (out.length < PACK_SIZE - 2) if (!draw(pool)) break
  if (!out.some((c) => w.candidate(c.pid)?.org === true)) draw(better(org))
  while (out.length < PACK_SIZE) if (!draw(better(pool))) break // false: nobody left to print this season

  const pack: SealedPack = {
    id: nextId(s, 'p'), theme: o.theme, y: w.year, date: w.date, reason: packReason(o.reason),
    cards: revealOrder(out),
  }
  s.packs.push(pack)
  const row = s.earned.find(([y]) => y === w.year)
  if (row) row[1]++
  else s.earned.push([w.year, 1])
  return pack
}

/** A legend's base print and his signature are each printed once, ever. */
function hasLegend(s: CardState, pid: string): boolean {
  const hit = (c: Card): boolean => c.pid === pid && (c.print === 'legend' || c.print === 'auto')
  return s.cards.some(hit) || s.inserts.some(hit) || s.packs.some((p) => p.cards.some(hit))
}

const PRINT_RANK: Record<CardPrint, number> = { base: 0, playoff: 0.3, draft: 0.4, rookie: 0.6, legend: 1.2, foil: 2.2, auto: 2.6, one: 9 }
/** How big a moment a card is: tier first, then what makes the print special. */
export function cardHeat(c: Pick<Card, 'tier' | 'print'>): number { return c.tier + PRINT_RANK[c.print] }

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
  for (const c of pack.cards) s.cards.push({ ...c, fresh: 1 })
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

/**
 * Book value: a fixed part for the card itself (tier, print) and a moving part for what the player is
 * today, so a Bronze draft card of a future star climbs and a fading star's Diamond comes down.
 * Older editions carry a small premium.
 */
export function cardValue(c: Pick<Card, 'tier' | 'print' | 'y'>, stature: number, year: number): number {
  const vintage = 1 + Math.min(0.4, Math.max(0, year - c.y) * 0.04)
  return Math.max(1, Math.round((TIER_FLOOR[c.tier] + stature) * PRINT_MULT[c.print] * vintage))
}

/** How many marks a card keeps: the printed value plus the last summers. */
export const MARKS_KEPT = 7

/** Once a summer: write down every card's value (the trend the binder draws). */
export function markValues(s: CardState, w: CardWorld): void {
  for (const c of s.cards) {
    c.marks.push(cardValue(c, w.stature(c.pid), w.year))
    if (c.marks.length > MARKS_KEPT) c.marks.splice(1, c.marks.length - MARKS_KEPT)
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
    const to = cardValue(card, w.stature(card.pid), w.year)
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
