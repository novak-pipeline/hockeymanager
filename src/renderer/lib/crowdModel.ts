/**
 * The building (pure, DOM-free): what the crowd is doing at a moment, as levels for the bed's layers.
 *
 * The bed is seven recordings that never stop, each at its own level: the empty rink's room tone, the
 * hall's murmur (two of them), the buzz of a tense building, the roar, the boos and the clapping. What
 * moves them:
 *   - the state of the game: rivalry heat, period, clock, score, a playoff night, how full it is;
 *   - the play: a long shift in the visitors' end lifts the buzz, in the home end the building tightens;
 *   - moods, pushed by what happens: `up` (a roar or a cheer), `lift` (a chance: the buzz jumps), `boo`,
 *     `hush` (a man down, the anthem, a goal against) and `clap`. A mood comes at once, holds, and fades.
 * Moods run on the wall clock: a roar goes on dying away under the replay of the goal.
 */
export const BED_LAYERS = ['bed_room', 'bed_calm', 'bed_murmur', 'bed_hot', 'bed_roar', 'bed_boo', 'bed_chant'] as const
export type BedLayer = (typeof BED_LAYERS)[number]
export type CrowdMix = Record<BedLayer, number>

export type Mood = 'up' | 'lift' | 'boo' | 'hush' | 'clap'
/** `amount` 0..1, held for `hold` s, then falling with time constant `tau` s. */
export interface MoodPush { mood: Mood; amount: number; hold: number; tau: number }

export interface CrowdNight {
  playoff: boolean
  /** How full and how keen the building is, 0..1. */
  size: number
}

export interface CrowdNow {
  /** Rivalry heat tonight at this moment (gameHeatAt), 0..1. */
  heat: number
  period: number
  /** Seconds left in the period. */
  remaining: number
  /** Home minus away. */
  scoreDiff: number
  /** Where the play is: 1 the home side deep in the visitors' end with the puck .. -1 the other way round. */
  pressure: number
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)

/** How keyed up the building is before anything happens, 0 (a quiet Tuesday) .. 1. */
export function crowdEdge(s: CrowdNow, night: CrowdNight): number {
  const gap = Math.abs(s.scoreDiff)
  const close = gap <= 1 ? 1 : gap === 2 ? 0.4 : 0
  const late = s.period >= 4 ? 1 : s.period === 3 ? clamp(1 - s.remaining / 420, 0, 1) : 0
  const ot = s.period >= 4 ? 0.12 : 0
  // a big lead lets the air out; a big deficit empties seats
  const over = gap >= 4 ? (s.scoreDiff > 0 ? 0.08 : 0.16) : 0
  return clamp(0.16 + 0.24 * clamp(s.heat, 0, 1) + 0.24 * late * close + 0.06 * close + ot + (s.scoreDiff > 0 ? 0.04 : 0) + (night.playoff ? 0.16 : 0) - over, 0, 1)
}

/** The levels of the layers for an edge, the play and the moods up right now (all 0..1). */
export function crowdMix(edge: number, pressure: number, m: Record<Mood, number>, night: CrowdNight): CrowdMix {
  const full = 0.55 + 0.45 * clamp(night.size, 0, 1)
  const quiet = 1 - 0.88 * m.hush
  const attack = Math.max(0, pressure)
  const nervous = Math.max(0, -pressure)
  const buzz = 1 - (1 - 0.75 * edge) * (1 - 0.42 * attack) * (1 - 0.75 * m.lift)
  // under a roar nobody is chatting
  const talk = (1 - 0.6 * m.up) * (1 - 0.5 * m.boo) * (1 - 0.22 * nervous * (0.4 + edge))
  return {
    bed_room: 0.6,
    bed_calm: (0.85 - 0.45 * buzz) * talk * quiet * full,
    bed_murmur: (0.6 - 0.15 * buzz) * talk * quiet * full,
    bed_hot: (0.05 + 1.25 * buzz ** 1.6) * (1 - 0.35 * m.up) * quiet * full,
    bed_roar: 2.6 * m.up ** 1.35 * (1 - 0.5 * m.hush) * full,
    bed_boo: 1.8 * m.boo * full,
    bed_chant: 0.9 * m.clap * quiet * full,
  }
}

const NONE: Record<Mood, number> = { up: 0, lift: 0, boo: 0, hush: 0, clap: 0 }

/** The moods of the building over time. */
export class CrowdMoods {
  private l: Array<MoodPush & { from: number }> = []
  /** Playoff crowds stay up longer (1 = a plain night). */
  stamina = 1

  push(t: number, p: MoodPush): void {
    // the visitors score: whatever cheer was in the air is over
    if (p.mood === 'hush') for (const q of this.l) if (q.mood === 'up' || q.mood === 'lift' || q.mood === 'clap') { q.amount *= 0.25 * (1 - p.amount) + 0.15; q.tau = Math.min(q.tau, 1) }
    const long = p.mood === 'up' ? this.stamina : 1
    this.l.push({ ...p, from: t, hold: p.hold * long, tau: p.tau * long })
    if (this.l.length > 24) this.l.shift()
  }

  at(t: number): Record<Mood, number> {
    const out = { ...NONE }
    this.l = this.l.filter((p) => t < p.from + p.hold + 7 * p.tau)
    for (const p of this.l) {
      const s = t - p.from - p.hold
      const v = t < p.from ? 0 : p.amount * (s <= 0 ? 1 : Math.exp(-s / p.tau))
      // two reasons to cheer are louder than one, never louder than everybody
      out[p.mood] = 1 - (1 - out[p.mood]) * (1 - clamp(v, 0, 1))
    }
    return out
  }

  /** A cut to another part of the game: what was in the air is gone. */
  clear(): void { this.l = [] }
}

/** One stretch of a bed's recording. */
export interface Grain { offset: number; seconds: number; rate: number; pan: number }
/** Every stretch crosses into the next over this long (s). */
export const GRAIN_FADE_S = 2.5

/**
 * The next stretch of a bed to lay over the end of the last one. The recording is never played end to
 * end and round again (a loop's one cough comes back every 30 s and everybody hears it): each stretch
 * starts somewhere else in it, runs 7 to 12 s, and is turned a hair in pitch and place.
 */
export function nextGrain(duration: number, last: number | null, rand: () => number): Grain {
  let offset = rand() * duration
  if (last !== null) {
    // at least a quarter of the recording away from where the last one started, either way round
    offset = (last + duration * (0.25 + 0.5 * rand())) % duration
  }
  return { offset, seconds: 7 + 5 * rand(), rate: 0.96 + 0.08 * rand(), pan: (rand() * 2 - 1) * 0.25 }
}

/** How full and keen the building is, from the home club's record ("12-4-2") and the kind of night. */
export function houseSize(record: string | undefined, playoff: boolean): number {
  if (playoff) return 1
  const m = /^(\d+)-(\d+)(?:-(\d+))?/.exec(record ?? '')
  if (!m) return 0.85
  const w = Number(m[1]), l = Number(m[2]), o = Number(m[3] ?? 0), n = w + l + o
  // the record starts to speak after some weeks: an opener is an opener
  const trust = Math.min(1, n / 20)
  const pct = n ? (w + 0.5 * o) / n : 0.5
  return clamp(0.86 + trust * (pct - 0.5) * 0.7, 0.6, 1)
}
