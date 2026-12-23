/**
 * GOALIE CONFIDENCE: how sure a goalie is of himself, from what has happened to him (docs/HOCKEY-SOUL.md).
 *
 * It moves on his own nights only: a shelling, a shutout (two running most of all), a run of good or bad starts,
 * and winning or losing the net. A calm goalie takes a bad night better than an excitable one. It drifts back to level by itself, faster from below
 * than from above, and it is worth at most {@link CONFIDENCE_EDGE} of the goals he gives up, so a bad stretch can
 * never feed itself into a lost season.
 *
 * Pure: his line in, his new state out. No dice. Nights are judged against the league's own save percentage, so the
 * average goalie sits level in any world.
 */

/** One start he remembers. */
export interface NetNight {
  year: number
  day: number
  oppId: string
  sa: number
  ga: number
  won: boolean
}

export interface GoalieConfidence {
  /** -1 (rattled) to 1 (seeing everything). 0 is a normal goalie on a normal day. */
  v: number
  /** His last nights in net, oldest first (at most {@link NIGHTS_KEPT}). */
  nights: NetNight[]
  /** The last time the net changed hands, when he was part of it. */
  net?: { what: 'won' | 'lost'; year: number; day: number }
}

/** Goals against move by this much at the very ends: about .004 of save percentage. */
export const CONFIDENCE_EDGE = 0.04
export const NIGHTS_KEPT = 6
/** He never goes below this: some of a pro's belief is not up for grabs. */
const FLOOR = -0.8
/** A night's worth of forgetting, on every day his club plays. */
const FADE_UP = 0.95
const FADE_DOWN = 0.91

export type ConfidenceLevel = 'flying' | 'sure' | 'steady' | 'shaky' | 'rattled'
export type ConfidenceWhy = 'shutouts' | 'shutout' | 'shelled' | 'goodRun' | 'roughRun' | 'wonNet' | 'lostNet'

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)

export const freshConfidence = (): GoalieConfidence => ({ v: 0, nights: [] })

/** The save percentage this man should post in this league: the league's, tilted by how good he is. */
export function expectedSavePct(goaltending: number, leagueSv: number, leagueGoaltending: number): number {
  return leagueSv + clamp((goaltending - leagueGoaltending) * 0.001, -0.02, 0.02)
}

/** One night in net. Returns the new state; the old one is left alone. */
export function confidenceAfterNight(c: GoalieConfidence | undefined, night: NetNight, expected: number, composure: number): GoalieConfidence {
  const was = c ?? freshConfidence()
  if (night.sa <= 0) return was
  const nights = [...was.nights, night].slice(-NIGHTS_KEPT)
  const diff = (night.sa - night.ga) / night.sa - expected
  let d = clamp(diff * 2.4 * Math.min(1, night.sa / 25), -0.2, 0.13)
  if (night.ga === 0 && night.won && night.sa >= 15) d += shutoutsRunning(nights) >= 2 ? 0.2 : 0.08
  if (night.ga >= 5 && diff < 0) d -= 0.06
  // Composure: a calm man shrugs off more of a bad night, an excitable one carries it home.
  if (d < 0) d *= clamp(1.3 - composure * 0.006, 0.7, 1.3)
  return { ...was, v: clamp(was.v + d, FLOOR, 1), nights }
}

/** A day on the calendar: he drifts back to level, faster when he is down. */
export function confidenceRest(c: GoalieConfidence): GoalieConfidence {
  const v = c.v * (c.v < 0 ? FADE_DOWN : FADE_UP)
  return { ...c, v: Math.abs(v) < 0.005 ? 0 : v }
}

/** The net changed hands between two healthy goalies. The same size both ways. */
export function confidenceNetChange(c: GoalieConfidence | undefined, what: 'won' | 'lost', year: number, day: number): GoalieConfidence {
  const was = c ?? freshConfidence()
  return { ...was, v: clamp(was.v + (what === 'won' ? 0.12 : -0.12), FLOOR, 1), net: { what, year, day } }
}

/** Multiplier on the goals he gives up tonight: 1 level, a little under when he is sure of himself. */
export function confidenceFactor(c: GoalieConfidence | undefined): number {
  return c ? 1 - CONFIDENCE_EDGE * clamp(c.v, -1, 1) : 1
}

export function confidenceLevel(c: GoalieConfidence | undefined): ConfidenceLevel {
  const v = c?.v ?? 0
  return v >= 0.5 ? 'flying' : v >= 0.22 ? 'sure' : v > -0.22 ? 'steady' : v > -0.45 ? 'shaky' : 'rattled'
}

/** Shutouts in a row up to and including his last night. */
export function shutoutsRunning(nights: readonly NetNight[]): number {
  let n = 0
  for (let i = nights.length - 1; i >= 0 && nights[i]!.ga === 0 && nights[i]!.won; i--) n++
  return n
}

export interface ConfidenceStory {
  level: ConfidenceLevel
  /** What put him there, when something did. Every number is off his own nights. */
  why?: ConfidenceWhy
  /** Nights the reason covers. */
  n: number
  /** Save percentage over those nights, 0-1. */
  sv: number
  ga: number
  sa: number
  oppId: string
}

/**
 * The level and the plainest true reason for it. A reason is only given when it points the same way as the level, so
 * the words never say he is rattled because of a shutout.
 */
export function confidenceStory(c: GoalieConfidence | undefined, now: { year: number; day: number }): ConfidenceStory {
  const level = confidenceLevel(c)
  const nights = (c?.nights ?? []).filter((x) => x.year === now.year)
  const last = nights[nights.length - 1]
  const sum = (xs: readonly NetNight[]): { sa: number; ga: number; sv: number } => {
    const sa = xs.reduce((a, x) => a + x.sa, 0)
    const ga = xs.reduce((a, x) => a + x.ga, 0)
    return { sa, ga, sv: sa > 0 ? (sa - ga) / sa : 0 }
  }
  const run = nights.slice(-4)
  const base = { level, n: run.length, ...sum(run), oppId: last?.oppId ?? '' }
  if (!last || level === 'steady') return base
  const up = level === 'flying' || level === 'sure'
  const so = shutoutsRunning(nights)
  if (up && so >= 2) return { ...base, why: 'shutouts', n: so, ...sum(nights.slice(-so)) }
  if (up && so === 1) return { ...base, why: 'shutout', n: 1, ...sum([last]) }
  if (!up && last.ga >= 5) return { ...base, why: 'shelled', n: 1, ...sum([last]) }
  if (run.length >= 3 && up && base.sv >= 0.92) return { ...base, why: 'goodRun' }
  if (run.length >= 3 && !up && base.sv <= 0.89) return { ...base, why: 'roughRun' }
  const net = c?.net
  if (net && net.year === now.year && now.day - net.day <= 21 && (net.what === 'won') === up) return { ...base, why: net.what === 'won' ? 'wonNet' : 'lostNet' }
  return base
}
