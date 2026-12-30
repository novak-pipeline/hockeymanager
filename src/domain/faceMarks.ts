/**
 * What a fight leaves on a man's face: which landed punch marks him where (`blowsOn`, off the fight's own beats, so the picture, a replay
 * and the career all see the same marks), how the marks add up (`addMarks`), and how they heal (`healDays`, `bruiseLook`, `cutLook`).
 * Nothing here touches a result.
 */
import type { FightBeat } from './events'

export type MarkPlace = 'cheek' | 'eye' | 'jaw' | 'brow' | 'nose' | 'lip'
/** His own left or right. */
export type MarkSide = 'L' | 'R'
/** A mark on his face: how bad (0 to 1) and whether the skin is open. */
export interface FaceMark { place: MarkPlace; side: MarkSide; force: number; cut?: boolean }
/** As the career keeps it: the day it happened (YYYY-MM-DD). */
export interface KeptMark extends FaceMark { on: string }
/** As a game shows it: how many days old it is tonight. */
export interface WornMark extends FaceMark { days: number }
/** One landed punch, `at` seconds after the gloves came off. */
export interface Blow extends FaceMark { at: number }

const PLACES: ReadonlyArray<readonly [MarkPlace, number]> = [['cheek', 0.32], ['jaw', 0.24], ['eye', 0.22], ['brow', 0.08], ['nose', 0.07], ['lip', 0.07]]
/** A heavy one more often finds bone right under the skin. */
const HEAVY_PLACES: ReadonlyArray<readonly [MarkPlace, number]> = [['cheek', 0.14], ['jaw', 0.08], ['eye', 0.24], ['brow', 0.22], ['nose', 0.17], ['lip', 0.15]]
const OPENS: readonly MarkPlace[] = ['brow', 'nose', 'lip']
/** How often the skin opens there: by a heavy punch, by an ordinary one. */
const CUT = { heavy: 0.8, light: 0.2 }

/** 0..1 out of the punch itself (its time and number), so no random stream is drawn on. */
const hash = (at: number, i: number, salt: number): number => {
  let h = Math.imul(Math.round(at * 100) + 1, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b) ^ Math.imul(salt + 1, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}
const pick = (table: ReadonlyArray<readonly [MarkPlace, number]>, r: number): MarkPlace => {
  for (const [place, share] of table) if ((r -= share) < 0) return place
  return table[0]![0]
}

/** The punches that landed on this side's man, in order, and what each leaves. */
export function blowsOn(beats: readonly FightBeat[], who: 'home' | 'away'): Blow[] {
  const out: Blow[] = []
  let i = 0
  for (const b of beats) {
    if (b.kind !== 'punch') continue
    i++
    if (!b.landed || !b.by || b.by === who) continue
    const r = (salt: number): number => hash(b.at, i, salt), place = pick(b.heavy ? HEAVY_PLACES : PLACES, r(1))
    // (they stand face to face: a right hand comes in on his left; now and then a straight one crosses)
    const near: MarkSide = b.hand === 'L' ? 'R' : 'L', side = r(2) < 0.85 ? near : near === 'L' ? 'R' : 'L'
    const cut = OPENS.includes(place) && r(3) < (b.heavy ? CUT.heavy : CUT.light)
    out.push({ at: b.at, place, side, force: Math.round((b.heavy ? 0.62 + 0.33 * r(4) : 0.18 + 0.22 * r(4)) * 100) / 100, ...(cut ? { cut } : {}) })
  }
  return out
}

/** How many of this side's man's punches landed, and with which hand: his own knuckles pay for them. */
export function knucklesOf(beats: readonly FightBeat[], who: 'home' | 'away', until = Infinity): Record<MarkSide, number> {
  const n = { L: 0, R: 0 }
  for (const b of beats) if (b.kind === 'punch' && b.landed && b.by === who && b.at <= until) n[b.hand ?? 'R'] += b.heavy ? 2 : 1
  return n
}

/** Two blows on one spot: worse than either, never past 1. */
const both = (a: number, b: number): number => Math.round((1 - (1 - a) * (1 - b)) * 100) / 100
/** One mark a spot, the worst first. */
export function addMarks<T extends FaceMark>(marks: readonly T[]): T[] {
  const at = new Map<string, T>()
  for (const m of marks) {
    const k = m.place + m.side, was = at.get(k)
    at.set(k, was ? { ...was, ...m, force: both(was.force, m.force), ...(was.cut || m.cut ? { cut: true } : {}) } : m)
  }
  return [...at.values()].sort((a, b) => b.force - a.force)
}

/** Under this a knock only reddens the skin (an eye darkens sooner). */
const BRUISES = 0.5
const EYE_BRUISES = 0.38
/** A cut is a thin dry line this long. */
const CUT_DAYS = 8
const bruises = (m: FaceMark): boolean => m.force >= (m.place === 'eye' ? EYE_BRUISES : BRUISES)
/** Days until the skin is as it was: a red cheek 1 or 2, a bruise about a week, a bad black eye two. */
const bruiseDays = (m: FaceMark): number => (!bruises(m) ? (m.force < 0.3 ? 1 : 2) : m.place === 'eye' ? Math.min(14, 5 + 10 * m.force) : 5 + 3 * m.force)
export const healDays = (m: FaceMark): number => Math.max(bruiseDays(m), m.cut ? CUT_DAYS : 0)

const ease = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** The skin round a mark, 0 to 1 each. */
export interface BruiseLook { red: number; dark: number; yellow: number; swell: number }
/** `days` since it happened, and on the night itself the seconds of the game gone since the punch. */
export function bruiseLook(m: FaceMark, days: number, since = Infinity): BruiseLook {
  const hurt = bruises(m), f = m.force, deep = Math.min(1, 0.25 + 0.85 * f)
  if (days <= 0) {
    const on = ease(0, 0.4, since), night = ease(60, 900, since), later = 0.42 * ease(1, 9, since) + 0.58 * night
    // (red at once; the dark comes up under the skin, a good part of it while they still fight, the rest through the night; the swelling sooner)
    return { red: on * Math.min(1, 0.55 + 0.75 * f) * (1 - (hurt ? 0.45 : 0.35) * night), dark: hurt ? deep * later : 0, yellow: 0, swell: hurt ? f * (0.6 * ease(1, 12, since) + 0.4 * ease(12, 240, since)) : 0 }
  }
  const u = days / bruiseDays(m)
  if (u >= 1) return { red: 0, dark: 0, yellow: 0, swell: 0 }
  if (!hurt) return { red: 0.4 * (0.45 + f) * (1 - u), dark: 0, yellow: 0, swell: 0 }
  return { red: 0.35 * f * (1 - ease(0, 0.35, u)), dark: deep * (1 - 0.92 * ease(0.15, 0.62, u)) * (1 - ease(0.7, 1, u)), yellow: Math.min(1, 0.35 + 0.65 * f) * ease(0.18, 0.5, u) * (1 - ease(0.62, 1, u)), swell: f * (1 - ease(0, 0.3, u)) }
}

/** An open cut: the line itself, fresh blood on it, how far it has run, and what has dried on. */
export interface CutLook { line: number; wet: number; run: number; dry: number }
const NO_CUT: CutLook = { line: 0, wet: 0, run: 0, dry: 0 }
/** `wiped` = seconds since the trainer had a cloth on it (he sits in the box), below 0 = not yet. */
export function cutLook(m: FaceMark, days: number, since = Infinity, wiped = Infinity): CutLook {
  if (!m.cut) return NO_CUT
  if (days <= 0) {
    if (since < 0) return NO_CUT
    const clean = ease(0, 40, wiped)
    return { line: ease(0, 0.5, since), wet: ease(0, 0.8, since) * (1 - clean), run: ease(0.2, 7, since) * (0.6 + 0.4 * m.force) * (1 - clean), dry: clean }
  }
  return { ...NO_CUT, line: 0.85 * (1 - ease(0.45, 1, days / CUT_DAYS)) }
}

const dayOf = (iso: string): number => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86400000)
/** Days from one date to another (YYYY-MM-DD). */
export const daysBetween = (from: string, to: string): number => dayOf(to) - dayOf(from)
/** The marks still on him on this date, as a game shows them. */
export const wornOn = (marks: readonly KeptMark[] | undefined, today: string): WornMark[] =>
  (marks ?? []).flatMap(({ on, ...m }) => { const days = daysBetween(on, today); return days >= 0 && days < healDays(m) ? [{ ...m, days }] : [] })

/** He fought again: what is left of an old mark is under the new one, which starts healing from today. Healed ones are gone. */
export function keepMarks(old: readonly KeptMark[] | undefined, blows: readonly FaceMark[], today: string): KeptMark[] {
  const still = (old ?? []).filter((m) => { const d = daysBetween(m.on, today); return d >= 0 && d < healDays(m) })
  const fresh = addMarks(blows.map(({ place, side, force, cut }) => ({ place, side, force, ...(cut ? { cut } : {}) })))
  const out: KeptMark[] = fresh.map((m) => {
    const was = still.find((q) => q.place === m.place && q.side === m.side)
    const left = was ? was.force * (1 - daysBetween(was.on, today) / healDays(was)) : 0
    return { ...m, force: both(m.force, left), on: today }
  })
  return [...out, ...still.filter((q) => !fresh.some((m) => m.place === q.place && m.side === q.side))]
}
