/**
 * GROWING INTO HIS BODY — physical maturity (docs/PHYSICAL-MATURITY.md, work queue item I).
 *
 * Height and weight used to be set once and never change: an 18-year-old listed at 79 kg was
 * still 79 kg at 30. Real kids fill out. From the draft to the mid-twenties a typical skater
 * adds several kilograms (more for a late filler, close to nothing for a kid who arrived
 * grown), and a few grow a centimetre or two after 18, rarely more.
 *
 * Three hidden, stable traits per player, all pure functions of his id, his development pace
 * (devPath.ts) and the first listing the model saw:
 *
 *  - TIMING (years): when his body comes. Tied to the development pace (an early developer
 *    is usually physically early too), with its own spread. A late filler is still adding
 *    weight at 23-24.
 *  - FILL (kg): what he adds from 18 until he is filled out. Mean 5 kg, SD 2.6. A kid who is
 *    tall and light for his age (a "projectable" frame) tends to add more, a late filler
 *    more again, but only part of it is in the frame: "he'll fill out" is right on average
 *    and often wrong for the one kid.
 *  - GROW (cm): what he still grows after 17. Most a centimetre or less; about 3 in 100 have a
 *    late spurt of 2-4.5 cm.
 *
 * Each summer (offseason.ts, developPlayers) adds that summer's share of the fill and growth.
 * Training (a physical practice focus) and a conditioning or nutrition specialist on the
 * medical staff speed the fill; a long injury slows it. Strength, checking and balance move
 * with the weight he adds against what a typical kid adds that summer (a little speed goes
 * the other way), so across the league it is mean-neutral: a man who fills out more than
 * most gets stronger than most, a man who never does falls short of his strength ceiling.
 *
 * Old saves: nothing is stored until the model first sees a player; his listing that day is
 * his baseline, so nobody's size jumps on load. A drafted man of 25 or younger gets a
 * draft-day listing reconstructed from his own traits, for the "since his draft year" line.
 */
import type { Player, PlayerFrameState } from '@domain'
import { Rng as SeededRng, deriveSeed } from '@engine/shared/rng'
import type { Rng } from '@engine/shared/rng'

/** Mean kilograms added from 18 to filled out (see the doc for the calibration). */
export const MEAN_FILL = 5.0
/** One SD of the fill, kg. */
export const FILL_SD = 2.6
/** How much of the fill a projectable frame (tall and light for his age) predicts (correlation). */
export const FILL_FROM_FRAME = 0.4
/** How much of the fill being a late filler predicts. */
export const FILL_FROM_TIMING = 0.3
/** Centre of the filling-out curve for a typical kid (season age). */
const FILL_MID = 20.6
/** Width of the curve (years). */
const FILL_WIDTH = 1.1
/** First and last summer (season age, pre-increment) the fill counts. */
const FILL_FIRST = 18
const FILL_LAST = 26
/** A teenager still growing into the draft: kg and cm added in the summer after 16 and 17. */
const TEEN_KG: Readonly<Record<number, number>> = { 15: 3, 16: 2.5, 17: 1.5 }
const TEEN_CM: Readonly<Record<number, number>> = { 15: 1.5, 16: 1.0, 17: 0.5 }
/** Late spurt: share of players, and the cm range. */
export const SPURT_SHARE = 0.03
/** Summer-to-summer wobble on the weight, kg (a heavy summer, a lean one). */
const KG_NOISE = 0.6

/** Ratings per kg of fill above (or below) what a typical kid adds that summer. Skaters only. */
export const PER_KG: Readonly<Record<string, number>> = {
  strength: 1.1, checking: 0.7, balance: 0.5, speed: -0.2, acceleration: -0.15,
}
/** Share of every kg he adds that shows up in his strength the same summer (realised, capped at his ceiling). */
const REALISED_STRENGTH = 0.25
/** Height rating points per cm grown. */
const HEIGHT_PER_CM = 1.4

const NORM_HEIGHT: Record<'F' | 'D' | 'G', number> = { F: 183, D: 186, G: 188 }

export type FrameState = PlayerFrameState

export interface FrameTraits {
  /** Years: + is a late filler. */
  timing: number
  /** Kg he adds from 18 until filled out. */
  fill: number
  /** Cm he grows after 17. */
  grow: number
  /** Projectable frame in SDs (tall and light for his age = +): the tell everyone reads. */
  projectable: number
  spurt: boolean
}

const grp = (pos: string): 'F' | 'D' | 'G' => (pos === 'G' ? 'G' : pos === 'D' ? 'D' : 'F')
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

/** What a man of this height usually weighs at this age (imported database, skaters: ~1.0 kg per cm over 100 at 18-20, rising slowly). */
export function typicalWeight(heightCm: number, age: number): number {
  return (heightCm - 100) * (0.97 + 0.008 * clamp(age - 18, -2, 8))
}

/** Tall and light for his age, in SDs (height SD 5.5 cm, weight-for-height SD 6 kg). Pure. */
export function projectableFrame(p: { position: string; heightCm?: number; weightKg?: number; age: number }): number {
  if (p.heightCm === undefined) return 0
  const tall = (p.heightCm - NORM_HEIGHT[grp(p.position)]) / 5.5
  const light = p.weightKg !== undefined ? -(p.weightKg - typicalWeight(p.heightCm, p.age)) / 6 : 0
  return clamp((0.5 * tall + light) / 1.12, -2.5, 2.5)
}

/** A stable uniform [0, 1) per player and channel. */
function u01(id: string, channel: string): number {
  const s = `${id}:${channel}`
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15
  return (h >>> 0) / 0x100000000
}

/** A stable, roughly normal draw (sd 1, clamped to ±2.5) per player and channel. */
function stableNormal(id: string, channel: string): number {
  let sum = 0
  for (let i = 0; i < 4; i++) sum += u01(id, `${channel}:${i}`) * 2 - 1
  return clamp(sum / 1.1547, -2.5, 2.5)
}

/** The hidden traits. Pure: id, pace and the baseline listing. */
export function frameTraits(p: Pick<Player, 'id' | 'position' | 'devPace' | 'age' | 'heightCm' | 'weightKg'>, state?: FrameState): FrameTraits {
  const id = p.id as unknown as string
  const timing = Math.round(clamp(0.6 * (p.devPace ?? 0) + 0.8 * stableNormal(id, 'frame-timing'), -1.5, 2.5) * 10) / 10
  const base = state
    ? { position: p.position, age: state.baseAge, ...(state.baseHeightCm !== undefined ? { heightCm: state.baseHeightCm } : {}), ...(state.baseWeightKg !== undefined ? { weightKg: state.baseWeightKg } : {}) }
    : p
  const projectable = projectableFrame(base)
  const own = Math.sqrt(1 - FILL_FROM_FRAME ** 2 - FILL_FROM_TIMING ** 2)
  const fill = clamp(MEAN_FILL + FILL_SD * (FILL_FROM_FRAME * projectable + FILL_FROM_TIMING * (timing / 1.0) + own * stableNormal(id, 'frame-fill')), -1.5, 15)
  const spurt = u01(id, 'frame-spurt') < SPURT_SHARE
  const grow = Math.max(0, 0.7 + 0.6 * stableNormal(id, 'frame-grow')) + (spurt ? 2 + 2.5 * u01(id, 'frame-spurt-size') : 0)
  return { timing, fill: Math.round(fill * 10) / 10, grow: Math.round(grow * 10) / 10, projectable, spurt }
}

const logistic = (x: number, mid: number): number => 1 / (1 + Math.exp(-(x - mid) / FILL_WIDTH))

/** Share of his fill that comes in the summer after season age `a` (sums to 1 over 18-26). */
export function fillShare(a: number, timing: number): number {
  if (a < FILL_FIRST || a > FILL_LAST) return 0
  const mid = FILL_MID + timing
  const span = logistic(FILL_LAST + 1, mid) - logistic(FILL_FIRST, mid)
  return span > 0 ? (logistic(a + 1, mid) - logistic(a, mid)) / span : 0
}

/** Share of his growth that comes in the summer after season age `a`. */
function growShare(a: number, spurt: boolean): number {
  const t: Readonly<Record<number, number>> = spurt ? { 18: 0.2, 19: 0.35, 20: 0.3, 21: 0.15 } : { 18: 0.5, 19: 0.3, 20: 0.15, 21: 0.05 }
  return t[a] ?? 0
}

/** What a typical kid adds in the summer after season age `a` (kg): the yardstick the attributes read. */
export function typicalGain(a: number): number {
  return (TEEN_KG[a] ?? 0) + MEAN_FILL * fillShare(a, 0)
}

/** Kg the traits schedule between season ages `from` (inclusive) and `to` (exclusive), no noise or training. */
export function scheduledKg(t: FrameTraits, from: number, to: number): number {
  let s = 0
  for (let a = from; a < to; a++) s += (TEEN_KG[a] ?? 0) + t.fill * fillShare(a, t.timing)
  return s
}
function scheduledCm(t: FrameTraits, from: number, to: number): number {
  let s = 0
  for (let a = from; a < to; a++) s += (TEEN_CM[a] ?? 0) + t.grow * growShare(a, t.spurt)
  return s
}

/**
 * His frame state, built the first time the model sees him (his listing that day is the
 * baseline: nothing on his listing changes here). `year` is the season the caller is in,
 * before this year's summer pass. Deterministic; no Rng.
 */
export function deriveFrame(p: Player, year: number): FrameState {
  const st: FrameState = {
    baseAge: p.age,
    ...(p.heightCm !== undefined ? { baseHeightCm: p.heightCm } : {}),
    ...(p.weightKg !== undefined ? { baseWeightKg: p.weightKg } : {}),
    kgCarry: 0,
    cmCarry: 0,
  }
  // An imported man drafted in the last few years: what did he weigh that June, by his own traits?
  if (p.draftYear !== undefined && p.age <= 25 && (p.heightCm !== undefined || p.weightKg !== undefined)) {
    const summers = year - p.draftYear - 1
    if (summers >= 0 && summers <= 7) {
      const t = frameTraits(p, st)
      const from = p.age - summers
      st.draft = {
        year: p.draftYear,
        ...(p.heightCm !== undefined ? { heightCm: Math.round(p.heightCm - scheduledCm(t, from, p.age)) } : {}),
        ...(p.weightKg !== undefined ? { weightKg: Math.round(p.weightKg - scheduledKg(t, from, p.age)) } : {}),
      }
    }
  }
  return st
}

/** Attach the frame state if he has none (old saves, imported men). Returns it. */
export function ensureFrame(p: Player, year: number): FrameState {
  if (!p.frame) p.frame = deriveFrame(p, year)
  return p.frame
}

/** Note his listing on draft day (career.ts, at the pick). */
export function markDraftListing(p: Player, year: number): void {
  const st = ensureFrame(p, year)
  st.draft = { year, ...(p.heightCm !== undefined ? { heightCm: p.heightCm } : {}), ...(p.weightKg !== undefined ? { weightKg: p.weightKg } : {}) }
}

export interface FrameSummer {
  /** Kg added this summer (fractional, before it reaches the listing). */
  kg: number
  cm: number
  /** Kg against what a typical kid adds this summer (drives the attributes). */
  surplus: number
}

/** A per-player stream for the summer's frame roll (never shifts anyone else's). */
export function frameRng(summerSeed: number, playerId: string, year: number): Rng {
  let h = 0x811c9dc5
  for (let i = 0; i < playerId.length; i++) { h ^= playerId.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return new SeededRng(deriveSeed(summerSeed, h >>> 0, year ^ 0xf4a3))
}

/**
 * The summer after season age `seasonAge`: what his body adds. `mult` is training and
 * staff (1 = neutral; physical focus and a conditioning specialist above, a long injury below).
 */
export function frameSummer(t: FrameTraits, seasonAge: number, mult: number, rng: Rng): FrameSummer {
  const scheduled = (TEEN_KG[seasonAge] ?? 0) + t.fill * fillShare(seasonAge, t.timing)
  const active = seasonAge <= FILL_LAST
  const noise = active ? rng.normal(0, KG_NOISE) * (seasonAge <= 23 ? 1 : 0.5) : 0
  // Training and staff speed what is coming; they cannot add what isn't (a share of the scheduled gain, floor at none).
  const kg = scheduled > 0 ? scheduled * mult + noise : noise
  const cm = (TEEN_CM[seasonAge] ?? 0) + t.grow * growShare(seasonAge, t.spurt)
  return { kg, cm, surplus: active ? kg - typicalGain(seasonAge) : 0 }
}

/** Stochastic rounding from the player's own stream: 1.3 → 1 seven times in ten, 2 three. */
export function roundStochastic(v: number, rng: Rng): number {
  const f = Math.floor(v)
  return f + (rng.next() < v - f ? 1 : 0)
}

export { REALISED_STRENGTH, HEIGHT_PER_CM }

/** The profile's "since his draft year" numbers, when there is a draft listing and a change worth naming. */
export function sinceDraft(p: Player): { year: number; kg: number; cm: number } | null {
  const d = p.frame?.draft
  if (!d || p.age > 28) return null
  const kg = d.weightKg !== undefined && p.weightKg !== undefined ? p.weightKg - d.weightKg : 0
  const cm = d.heightCm !== undefined && p.heightCm !== undefined ? p.heightCm - d.heightCm : 0
  if (Math.abs(kg) < 2 && cm < 1) return null
  return { year: d.year, kg, cm }
}
