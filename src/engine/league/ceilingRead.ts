/**
 * THE CEILING READ — what a scouting department can honestly say about how good a player will become
 * (docs/SCOUTING-ACCURACY.md). Never a point: a best guess inside a range, with a confidence word.
 *
 * Two things stand between a scout and a kid's ceiling, and only one of them goes away with work.
 * 1. The READ: how well the department has seen him. Every scout misjudges a little, more when he
 *    has seen less and when his judgment is weaker. Viewings shrink the miss, but even a kid the
 *    whole staff has watched all year is misread by a few points, and a sharp eye misreads less.
 * 2. The FUTURE: how he will develop. Work ethic, luck and late growth are not on the tape yet, so
 *    a seventeen-year-old's range stays wide however well he is known, and narrows as he ages.
 *
 * `mid` is the department's best guess (it drives the stars, the role and the board); `lo`/`hi`
 * bound where his peak should land; `confidence` names how good the scouting read is.
 * PURE and deterministic: the miss is a stable per-player draw, so the read does not jitter
 * day to day, it narrows as knowledge and judgment improve.
 */

export type CeilingConfidence = 'guess' | 'early' | 'fair' | 'strong' | 'proven'

export interface CeilingRead {
  /** The department's best guess at his ceiling (overall points). */
  mid: number
  /** Low and high end of where his peak should land (overall points). */
  lo: number
  hi: number
  /** How good the scouting read is (not how certain his development is). */
  confidence: CeilingConfidence
  /** The read's typical miss in overall points (scouting only), for callers that weigh it. */
  readError: number
}

/** Typical miss of an unseen read, in overall points. */
export const READ_ERROR_UNSEEN = 10
/** Typical miss of a fully-seen read by a perfect judge. Never zero: nobody reads a ceiling exactly. */
export const READ_ERROR_FLOOR = 3.2
/** How much a weak judge adds to the floor (judgment 0 → +this; 100 → +0). */
export const READ_ERROR_JUDGMENT = 4

/** How far an AI club's draft board leans from the public order toward its own read:
 *  weight = CLUB_READ_WEIGHT + CLUB_READ_QUALITY × department quality (0.3–0.95). */
export const CLUB_READ_WEIGHT = 0.3
export const CLUB_READ_QUALITY = 0.4

/**
 * How far his development can still move him, by age (overall points, one typical spread).
 * Measured 2026-12-21 (docs/DEVELOPMENT-AUDIT.md): the robust spread of the real peak around
 * the hidden ceiling, by age at the read, over 14 seasons of the imported league once
 * development paths (pace, drift, breakouts, stalls, prime years) were in. The old values
 * (6 at 18, 1.5 at 24-25) were narrower than development already was.
 */
export function developmentSpread(age: number): number {
  if (age <= 17) return 9
  if (age <= 18) return 8
  if (age <= 19) return 6.5
  if (age <= 20) return 5
  if (age <= 21) return 4.5
  if (age <= 22) return 4
  if (age <= 25) return 3.5
  if (age <= 29) return 2
  return 1
}

/** Typical read miss for a knowledge (0–100) and accuracy (0–1, best judgment that saw him). */
export function readError(knowledge: number, accuracy: number): number {
  const k = Math.max(0, Math.min(100, knowledge)) / 100
  const acc = Math.max(0, Math.min(1, accuracy))
  const floor = READ_ERROR_FLOOR + READ_ERROR_JUDGMENT * (1 - acc)
  return floor + (READ_ERROR_UNSEEN - floor) * Math.pow(1 - k, 1.2)
}

function hash32(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15
  return h >>> 0
}

/** A stable, roughly normal draw (mean 0, sd 1, clamped to ±2.5) per player and channel. */
export function stableNormal(playerId: string, channel: string): number {
  let sum = 0
  for (let i = 0; i < 4; i++) sum += hash32(`${playerId}:${channel}:${i}`) / 0xffffffff * 2 - 1
  return Math.max(-2.5, Math.min(2.5, sum / 1.1547))
}

export interface CeilingReadArgs {
  /** The hidden truth the read is aimed at (agedPotential). */
  truth: number
  knowledge: number
  accuracy: number
  playerId: string
  age: number
  /** Hot/cold sway on a thin read (scoutFormBias), overall points. */
  formSway?: number
  /** Current ability: a ceiling read never sits below what he already is. */
  current?: number
}

/** Range multiplier on one combined spread: about four in five peaks land inside. */
const RANGE_Z = 1.3

export function readCeiling(a: CeilingReadArgs): CeilingRead {
  const err = readError(a.knowledge, a.accuracy)
  const miss = stableNormal(a.playerId, 'ceiling-read') * err
  const floorCur = a.current ?? 1
  const mid = Math.max(floorCur, Math.min(99, Math.round(a.truth + miss + (a.formSway ?? 0))))
  const dev = developmentSpread(a.age)
  const half = RANGE_Z * Math.sqrt(err * err + dev * dev)
  // Young players: more room to fall short than to break out (busts outnumber breakouts).
  const down = a.age <= 23 ? half * 1.1 : half
  const up = a.age <= 23 ? half * 0.9 : half
  const lo = Math.max(floorCur, Math.max(1, Math.round(mid - down)))
  const hi = Math.min(99, Math.max(mid, Math.round(mid + up)))
  const confidence: CeilingConfidence =
    a.age >= 26 ? 'proven'
    : err >= 8 ? 'guess'
    : err >= 6 ? 'early'
    : err >= 4.8 ? 'fair'
    : 'strong'
  return { mid, lo, hi, confidence, readError: Math.round(err * 10) / 10 }
}
