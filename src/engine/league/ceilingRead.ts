/**
 * THE CEILING READ — what a scouting department can honestly say about how good a player will become
 * (docs/SCOUTING-ACCURACY.md, docs/SCOUTING-REALISM-DESIGN.md). Never a point: a best guess inside a
 * range, with a confidence word.
 *
 * Four things stand between a department and a kid's ceiling, and only some go away with work.
 * 1. JUDGMENT NOISE: every look misjudges a little, more when the department has seen less and when its
 *    best eye is weaker. Viewings shrink it, never to zero.
 * 2. THE SCOUT'S LENS: each scout reads a kid through his own fixed bias, the same way every time he
 *    watches. Repeat looks by one man never remove it; different men's lenses partly cancel, so the miss
 *    shrinks with the number of DIFFERENT scouts who saw him, not with the number of viewings.
 * 3. THE SHARED BLIND SPOT: what the whole hockey world misreads about a kid (the public, every club,
 *    your own staff): a big frame and a loud draft year flatter, a raw late developer reads low, and some
 *    kids simply fool everyone. No amount of scouting removes it; it is where real busts and real steals
 *    come from, and it runs both ways.
 * 4. THE FUTURE: how he will develop. Work ethic, luck and late growth are not on the tape yet, so a
 *    seventeen-year-old's range stays wide however well he is known, and narrows as he ages.
 *
 * `mid` is the department's best guess (it drives the stars, the role and the board); `lo`/`hi` bound
 * where his peak should land; `confidence` names how good the department's own read is (judgment and
 * lenses; the shared blind spot is invisible to it, which is why a strong read can still be wrong).
 * PURE and deterministic: every miss is a stable per-player (and per-scout) draw, so the read does not
 * jitter day to day; it narrows as knowledge, judgment and the number of eyes improve.
 */

import { projectableFrame } from '@engine/league/frame'

export type CeilingConfidence = 'guess' | 'early' | 'fair' | 'strong' | 'proven'

export interface CeilingRead {
  /** The department's best guess at his ceiling (overall points). */
  mid: number
  /** Low and high end of where his peak should land (overall points). */
  lo: number
  hi: number
  /** How good the department's own read is (not how certain his development is). */
  confidence: CeilingConfidence
  /** The department's own typical miss in overall points (judgment and lenses), for callers that weigh it. */
  readError: number
}

/** Judgment noise of an unseen read, overall points (with one lens it makes a ~10-point miss). */
export const READ_ERROR_UNSEEN_JUDGMENT = 8.9
/** Judgment noise of a perfect judge who has seen everything. Never zero: nobody reads a ceiling exactly. */
export const JUDGMENT_FLOOR = 2.2
/** How much a weak judge adds to the judgment floor (judgment 0 → +this; 100 → +0). */
export const READ_ERROR_JUDGMENT = 3.5
/** One scout's lens: a fixed bias on a kid, one SD in overall points. Repeat looks keep it; other eyes average it down. */
export const LENS_SD = 4.5
/** Eyes a read is assumed to have when the caller names none (a department read of old). */
export const FULL_ROOM = 3
/** Typical miss of an unseen read, one eye. */
export const READ_ERROR_UNSEEN = Math.round(Math.sqrt(READ_ERROR_UNSEEN_JUDGMENT ** 2 + LENS_SD ** 2) * 10) / 10
/** Typical miss of a fully-seen read by a perfect judge with a full room of different eyes. */
export const READ_ERROR_FLOOR = Math.sqrt(JUDGMENT_FLOOR ** 2 + LENS_SD ** 2 / FULL_ROOM)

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

/* ─────────────────────────── the shared blind spot ─────────────────────────── */

/** The whole market's misread of a kid that nobody's scouting removes, one SD in overall points at 18. */
export const SHARED_SD = 6.5
/** Everybody pays a little for a frame: points per SD of height over his position's norm. */
export const SIZE_HYPE = 1.2
/** A raw late developer reads low to everyone: points per year his development runs behind. */
export const RAW_LATE = 1.5
/** "He'll fill out": everybody pays a little for a tall, light frame (points per SD of projectable
 *  frame, frame.ts). It is half right: a projectable frame predicts about 0.4 of how much weight a
 *  kid really adds, so the read flatters plenty who never fill out. */
export const FRAME_HYPE = 1.0
const HEIGHT_NORM: Record<'F' | 'D' | 'G', number> = { F: 184, D: 187, G: 189 }
const HEIGHT_SD = 5.5
const PACE_NORM: Record<'F' | 'D' | 'G', number> = { F: 0, D: 0.5, G: 0.1 }

/** Up to this ceiling the market can be fooled about anybody; from PLAIN_FULL on, hardly. */
export const PLAIN_FROM = 80
export const PLAIN_FULL = 90
/** What is left of the plain misjudgment on a kid that good. */
export const PLAIN_LEFT = 0.35

/**
 * How much of the market's plain misjudgment applies to a kid with this ceiling. The best kid of
 * a class is the best kid on every sheet he ever plays on, and nobody ranks him 40th: of the real
 * first-to-third picks of 2005-13, 96% became top-six, top-four or starting players and 59% stars.
 * With the same blind spot at every level the game's went 75% and 33% (docs/SCOUTING-FUN.md).
 */
export function plainToSee(truth: number | undefined): number {
  if (truth === undefined) return 1
  return 1 - (1 - PLAIN_LEFT) * Math.min(1, Math.max(0, (truth - PLAIN_FROM) / (PLAIN_FULL - PLAIN_FROM)))
}

/** How much of the shared blind spot still applies at an age: a teenager is mostly projection,
 *  a man in his mid-twenties has shown what he is. */
export function blindSpotWeight(age: number): number {
  if (age <= 18) return 1
  if (age <= 19) return 0.85
  if (age <= 20) return 0.7
  if (age <= 21) return 0.55
  if (age <= 22) return 0.4
  if (age <= 25) return 0.25
  return 0
}

/** The spread the shared blind spot adds to any read at an age (one SD, overall points). */
export function blindSpotSpread(age: number): number {
  return blindSpotWeight(age) * Math.sqrt(SHARED_SD ** 2 + SIZE_HYPE ** 2 + RAW_LATE ** 2 + FRAME_HYPE ** 2)
}

/**
 * The shared blind spot on one player (overall points, + read high): the same for the public,
 * every club and the GM's own staff. Part is plain misjudgment nobody can see through (a stable
 * draw per player), part is a bias everyone carries: a big frame flatters, and a kid whose body
 * and game come late reads low because he is still raw. Both are tells the GM can learn to read.
 * `truth` is his hidden ceiling: the very best are hard to miss (plainToSee).
 */
export function sharedMisread(p: { id: string; age: number; position: string; heightCm?: number; weightKg?: number; devPace?: number }, truth?: number): number {
  const w = blindSpotWeight(p.age)
  if (w <= 0) return 0
  const g = p.position === 'G' ? 'G' : p.position === 'D' ? 'D' : 'F'
  const fooled = stableNormal(p.id, 'shared-blind') * SHARED_SD * plainToSee(truth)
  const size = p.heightCm !== undefined ? Math.max(-2, Math.min(2, (p.heightCm - HEIGHT_NORM[g]) / HEIGHT_SD)) * SIZE_HYPE : 0
  const raw = p.devPace !== undefined ? -(p.devPace - PACE_NORM[g]) * RAW_LATE : 0
  // "He'll fill out" (frame.ts): read off the frame on draft day, the same for every eye.
  const frame = p.age <= 21 ? projectableFrame(p) * FRAME_HYPE : 0
  return w * (fooled + size + raw + frame)
}

/* ─────────────────────────── the department's own miss ─────────────────────────── */

/** Judgment noise for a knowledge (0–100) and accuracy (0–1, best judgment that saw him). */
export function judgmentError(knowledge: number, accuracy: number): number {
  const k = Math.max(0, Math.min(100, knowledge)) / 100
  const acc = Math.max(0, Math.min(1, accuracy))
  const floor = JUDGMENT_FLOOR + READ_ERROR_JUDGMENT * (1 - acc)
  return floor + (READ_ERROR_UNSEEN_JUDGMENT - floor) * Math.pow(1 - k, 1.2)
}

/** What the scouts' lenses leave in a read: one man's bias whole, several men's partly cancelled. */
export function lensError(eyes: number): number {
  return LENS_SD / Math.sqrt(Math.max(1, eyes))
}

/** The department's typical miss for a knowledge, accuracy and number of different scouts who saw him. */
export function readError(knowledge: number, accuracy: number, eyes: number = FULL_ROOM): number {
  const j = judgmentError(knowledge, accuracy)
  const l = lensError(eyes)
  return Math.sqrt(j * j + l * l)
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

/** One scout's lens on one kid, in SDs: the same every time this man watches this kid. */
export function lensDraw(scoutId: string, playerId: string): number {
  return stableNormal(`${scoutId}|${playerId}`, 'lens')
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
  /** How good he looks today on the department's file, and how far off that may be (seenCurrent). The
   *  lean toward the typical kid builds on this. Absent: his current game is known exactly. */
  currentSeen?: number
  currentError?: number
  /** His position. With `current`, a young player's guess leans toward what a kid like him usually
   *  becomes, the less the department has seen of him (typicalCeilingGap). */
  position?: string
  /** The shared blind spot on him (sharedMisread), overall points. Absent: none. */
  blind?: number
  /** The different scouts who have watched him (ids), or how many. Absent: a full room of eyes. An
   *  empty list is a read off the public record: one eye's worth of lens. */
  eyes?: readonly string[] | number
}

/** Range multiplier on one combined spread: about four in five peaks land inside. */
const RANGE_Z = 1.3

/* ─────────────────────────── what a kid like him usually becomes ─────────────────────────── */

/**
 * A department's best guess is not what its eyes say, it is what they say weighed against what a kid
 * like him usually becomes. On a thin file a scout who saw a teenager look like a first-liner says
 * "could be", not "is": the guess leans toward the typical ceiling for his age and current game, and
 * leans less the better the department has seen him. Without this the best guess was the truth plus
 * noise, so the loudest misreads were the most confident-looking stars, and the reports on the desk
 * (each scout's best name of the week) were nearly all four stars and up.
 *
 * Measured on the imported database's draft classes (2026-12-21): at 18 a skater's hidden ceiling sits
 * about 17 points over his current game, give or take 7.6; at 19 about 12, give or take 5.3.
 */
export function typicalCeilingGap(age: number, position: string): number {
  const g = age <= 17 ? 19 : age <= 18 ? 17 : age <= 19 ? 12 : age <= 20 ? 9 : age <= 21 ? 7 : age <= 22 ? 5 : 3
  return position === 'G' ? g + 4 : g
}
/** How far kids of an age spread around that typical ceiling (one SD, overall points). */
export function typicalCeilingSpread(age: number): number {
  return age <= 18 ? 7.6 : age <= 19 ? 6 : age <= 21 ? 5.5 : 5
}
/** From this age the department reads a grown man's ceiling straight. */
export const LEAN_TO_TYPICAL_MAX_AGE = 23

/**
 * Nobody trusts a teenage goalie. Every room marks its best guess on one down, and less as he ages: a goalie's
 * ceiling sits about ten points over a skater's of the same draft slot, while a job in the league asks only three to
 * seven more, so read straight every goalie on the late board looked like the best kid left (docs/SCOUTING-ACCURACY.md).
 * Overall points at 18, fading with blindSpotWeight. The top of his range stays where it was: he may be that good.
 */
export const GOALIE_DOUBT = 7

export function readCeiling(a: CeilingReadArgs): CeilingRead {
  const eyeIds: readonly string[] = typeof a.eyes === 'object'
    ? (a.eyes.length > 0 ? a.eyes : [`${a.playerId}#public`])
    : Array.from({ length: Math.max(1, Math.round(a.eyes ?? FULL_ROOM)) }, (_, i) => `${a.playerId}#eye${i}`)
  const n = eyeIds.length
  const j = judgmentError(a.knowledge, a.accuracy)
  const own = Math.sqrt(j * j + lensError(n) ** 2)
  let lens = 0
  for (const sid of eyeIds) lens += lensDraw(sid, a.playerId)
  const miss = stableNormal(a.playerId, 'ceiling-read') * j + (lens / n) * LENS_SD + (a.blind ?? 0)
  const floorCur = a.current ?? 1
  let guess = a.truth + miss + (a.formSway ?? 0)
  // The department's own doubt left once the guess has leaned toward the typical kid (all of it
  // when it does not lean): the range is built on this, so it is honest without being vague.
  let ownLeft = own
  if (a.current !== undefined && a.position !== undefined && a.age <= LEAN_TO_TYPICAL_MAX_AGE) {
    // Weigh what the eyes say against what a kid like him usually becomes, by how well they saw him.
    // What he is today is itself a read on a thin file: leaning on the hidden rating made a kid seen
    // twice read as truly as one seen all winter.
    const typical = (a.currentSeen ?? a.current) + typicalCeilingGap(a.age, a.position)
    const tau2 = typicalCeilingSpread(a.age) ** 2 + (a.currentError ?? 0) ** 2
    const w = tau2 / (tau2 + own * own)
    guess = typical + w * (guess - typical)
    ownLeft = own * Math.sqrt(w)
  }
  const doubt = a.position === 'G' ? GOALIE_DOUBT * blindSpotWeight(a.age) : 0
  guess -= doubt
  const mid = Math.max(floorCur, Math.min(99, Math.round(guess)))
  const dev = developmentSpread(a.age)
  const shared = blindSpotSpread(a.age)
  const half = RANGE_Z * Math.sqrt(ownLeft * ownLeft + shared * shared + dev * dev)
  // Young players: more room to fall short than to break out (busts outnumber breakouts).
  const down = a.age <= 23 ? half * 1.1 : half
  const up = a.age <= 23 ? half * 0.9 : half
  const lo = Math.max(floorCur, Math.max(1, Math.round(mid - down)))
  const hi = Math.min(99, Math.max(mid, Math.round(mid + up + doubt)))
  const confidence: CeilingConfidence =
    a.age >= 26 ? 'proven'
    : own >= 8 ? 'guess'
    : own >= 6 ? 'early'
    : own >= 4.8 ? 'fair'
    : 'strong'
  return { mid, lo, hi, confidence, readError: Math.round(own * 10) / 10 }
}

/** The public's own misread of a draft prospect on top of the shared blind spot (± points, uniform),
 *  before a loud season quiets it. It was 13 when the public alone carried the misread; the shared part
 *  now sits in sharedMisread (SHARED_SD), so the public's total error stays about where it was. */
export const CONSENSUS_MISREAD = 6
