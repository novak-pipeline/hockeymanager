/**
 * Curated card sets (docs/CARD-PACKS.md): a few named men to collect, taken from what really happened in the
 * league: the club that won the Cup, a year's rookies, its award winners, your top line, the top of a draft, your
 * club through the years. A set is written down once, in the summer its season closes, and never changes.
 *
 * Every set can be finished. A missing man is printed as a card of today while he is in the league, as a late
 * printing from the set's own season once he is not, or as a legend. A man nobody can print any more is not asked
 * for. The GM chases one set at a time: one more place in his packs is likely to go to a man it still needs.
 */
import { Rng, deriveSeed } from '@engine/shared/rng'
import { stableSeed } from '@engine/story/prose'
import { setText } from '@engine/story/cardCopy'
import type { CardPrint, CardState, CardWorld } from './cardPacks'

export type CardSetKind = 'champions' | 'rookies' | 'awards' | 'topline' | 'draft' | 'club' | 'forwards' | 'defence' | 'goalies'

export interface SetMan {
  pid: string
  name: string
  pos: string
  /** what put him in the set: "Rookie of the Year", "61 points in 82 games" */
  why?: string
}

export interface CardSet {
  id: string
  kind: CardSetKind
  /** the season it is about (start year) */
  y: number
  name: string
  blurb: string
  men: SetMan[]
}

/** What one closed season offers a set maker (cardWorld.ts reads it out of the career). */
export interface SetSeason {
  champions?: { club: string; clubId: string; men: SetMan[] }
  leaders?: Partial<Record<'forwards' | 'defence' | 'goalies', SetMan[]>>
  rookies: SetMan[]
  awards: SetMan[]
  draft: SetMan[]
  /** your first line as it stood when the season closed; only known for the season just played */
  topline?: SetMan[]
}

export interface SetSource {
  /** league years closed so far, oldest first */
  season(y: number): SetSeason
  /** your club's legends and its best men today */
  club(): { name: string; legends: SetMan[]; men: SetMan[] }
  clubId: string
  cupName: string
}

const MIN_MEN = 3
/** How many closed seasons a career that never had sets looks back on. */
export const SETS_BACKFILL = 2
/** Finished sets pay at most this many packs a season; the rest wait for the next one. */
export const SET_PACKS_PER_SEASON = 2
/** Chance that a pack with room puts in a man the chased set still needs; lower when the GM has not picked one. */
export const CHASE_ODDS = 0.75
export const DRIFT_ODDS = 0.3

/** New sets a summer. Older sources without positional tables retain their original rotation. */
export const SETS_PER_SUMMER = 8

const add = (s: CardState, set: Omit<CardSet, 'name' | 'blurb'>, a: { club?: string; cup?: string }): boolean => {
  const list = (s.sets ??= [])
  if (set.men.length < MIN_MEN || list.some((x) => x.id === set.id)) return false
  list.push({ ...set, ...setText({ kind: set.kind, y: set.y, n: set.men.length, ...a }) })
  return true
}

/** The sets of one closed season: the champions, and the award winners, rookies, top line and draft in turn. */
export function setsOfSeason(s: CardState, src: SetSource, y: number): void {
  if (s.sets?.some((x) => x.y === y && x.kind !== 'club')) return
  const f = src.season(y)
  // your own Cup team has a collection of its own (cardMissions.ts)
  let n = f.champions && f.champions.clubId !== src.clubId && add(s, { id: `champs:${y}`, kind: 'champions', y, men: f.champions.men }, { club: f.champions.club, cup: src.cupName }) ? 1 : 0
  for (const kind of ['forwards', 'defence', 'goalies'] as const) {
    if (add(s, { id: `${kind}:${y}`, kind, y, men: f.leaders?.[kind] ?? [] }, {})) n++
  }
  const turn: Array<() => boolean> = [
    () => add(s, { id: `awards:${y}`, kind: 'awards', y, men: f.awards }, {}),
    () => add(s, { id: `rookies:${y}`, kind: 'rookies', y, men: f.rookies }, {}),
    () => add(s, { id: `line:${src.clubId}:${y}`, kind: 'topline', y, men: f.topline ?? [] }, { club: src.club().name }),
    () => add(s, { id: `drafttop:${y}`, kind: 'draft', y, men: f.draft }, {}),
  ]
  for (let i = 0; i < turn.length && n < (f.leaders ? SETS_PER_SUMMER : 2); i++) if (turn[(y + i) % turn.length]!()) n++
}

/** First look at a career: its club, and the last seasons it has closed. */
export function openSets(s: CardState, src: SetSource, closed: readonly number[]): void {
  if (!s.sets) {
    s.sets = []
    for (const y of closed.slice(-SETS_BACKFILL)) setsOfSeason(s, src, y)
  }
  const id = `club:${src.clubId}`
  if (s.sets.some((x) => x.id === id)) return
  const c = src.club()
  add(s, { id, kind: 'club', y: closed[closed.length - 1] ?? s.startYear, men: [...c.legends, ...c.men] }, { club: c.name })
}

/** How a man a set needs can still turn up. */
export type Reach = 'owned' | 'sealed' | 'own' | 'club' | 'farm' | 'prospect' | 'legend' | 'late' | 'gone'

/** `y`: the season a late printing would be from. */
export function reachOf(s: CardState, w: CardWorld, pid: string, y: number, draft = false): Reach {
  if (s.cards.some((c) => c.pid === pid)) return 'owned'
  if (s.inserts.some((c) => c.pid === pid) || s.packs.some((p) => p.cards.some((c) => c.pid === pid))) return 'sealed'
  return sourceOf(w, pid, y, draft)
}

/** Where a card of him would come from if it were printed now. This is all the binder ever says: a sealed pack tells nothing. */
export function sourceOf(w: CardWorld, pid: string, y: number, draft = false): Exclude<Reach, 'owned' | 'sealed'> {
  const c = w.candidate(pid)
  if (c) return c.org ? 'own' : c.where
  if (w.legend?.(pid)) return 'legend'
  return w.lateFacts?.(pid, y, draft) ? 'late' : 'gone'
}

/** One man the printer may put in as a chase, and how to print him. */
export interface ChasePick { pid: string; how: 'today' | 'legend' | 'late'; y: number; print: CardPrint; set: string }

/** Who a pack earned now may bring for the set being chased (or, with none picked, the one nearest its end). */
export function chaseFor(s: CardState, w: CardWorld, sets: ReadonlyArray<{ id: string; name: string; y: number; have: number; need: number; draft?: boolean; wanted: readonly string[] }>): { odds: number; picks: ChasePick[] } | null {
  const open = sets.filter((x) => x.wanted.length > 0 && x.have < x.need)
  const pinned = open.find((x) => x.id === s.chase)
  const t = pinned ?? [...open].sort((a, b) => b.have / b.need - a.have / a.need || (a.id < b.id ? -1 : 1))[0]
  if (!t) return null
  const picks = t.wanted.flatMap((pid): ChasePick[] => {
    const r = reachOf(s, w, pid, t.y, t.draft)
    if (r === 'owned' || r === 'sealed' || r === 'gone') return []
    return [{ pid, how: r === 'legend' ? 'legend' : r === 'late' ? 'late' : 'today', y: t.y, print: t.draft && r === 'late' ? 'draft' : 'base', set: t.name }]
  })
  return picks.length > 0 ? { odds: pinned ? CHASE_ODDS : DRIFT_ODDS, picks } : null
}

/** The chase places of one pack, from their own seed: a second man is half as likely as the first. */
export function rollChase(seed: number, key: string, c: { odds: number; picks: ChasePick[] }): ChasePick[] {
  const rng = new Rng(deriveSeed(seed, 0xca2dd, stableSeed(key)))
  const left = [...c.picks], out: ChasePick[] = []
  for (const odds of [c.odds, c.odds / 2]) {
    if (left.length === 0 || rng.next() >= odds) break
    out.push(...left.splice(Math.floor(rng.next() * left.length), 1))
  }
  return out
}
