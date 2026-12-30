/**
 * The playback bar's events and its axis (owner, 2026-12-15: "go back to events, but they're only revealed when you
 * watch them for the first time so there's no spoilers"). Pure.
 *
 * NOTHING ahead of the furthest point watched may say anything:
 *  - `revealed` is the only way to the marks, and it needs that point;
 *  - the axis is the GAME clock, not playback time (a period with more whistles plays longer, and the length of a whole
 *    night gives overtime away): 60 minutes until overtime has actually started, then that overtime as well;
 *  - so there is no total, no tick and no empty stretch that the rule book doesn't already promise.
 */
import { nominalGoal } from '@domain'
import { playAbsT, streamPeriodBases, type GameStream } from '@domain'

export type MarkKind = 'goal' | 'penalty' | 'fight' | 'injury' | 'bigHit' | 'bigSave' | 'period'

export interface PlaybackMark {
  id: string
  kind: MarkKind
  /** Absolute playback second it happens. */
  t: number
  period: number
  /** Period clock elapsed, s. */
  clock: number
  /** The side it belongs to (its colour); null = both / nobody. */
  side: 'home' | 'away' | null
  /** The men in it, the first one first (a goal: scorer, then the assists). */
  who: string[]
  /** The infraction, 'PP' / 'SH' / 'EN', and the like. */
  note?: string
  /** A goal: the score it made it. */
  score?: { home: number; away: number }
}

/** Saves and hits go on the small lower row. */
export const isMinor = (k: MarkKind): boolean => k === 'bigHit' || k === 'bigSave'

export const MARK = {
  hitForce: 0.8,
  saveDanger: 0.6,
  /** Clicking a mark lands this long before it (s). */
  leadS: { goal: 7, penalty: 5, fight: 3, injury: 5, bigHit: 4, bigSave: 6, period: 0.5 } as Record<MarkKind, number>,
} as const

export function playbackMarks(stream: GameStream, isHome: (id: string) => boolean): PlaybackMark[] {
  const bases = streamPeriodBases(stream)
  const out: PlaybackMark[] = []
  const side = (id: string): 'home' | 'away' => (isHome(id) ? 'home' : 'away')
  const score = { home: 0, away: 0 }
  let shot: { t: number; danger: number; by: string } | null = null
  for (const e of stream) {
    if (e.type === 'frame') continue
    const t = playAbsT(e, bases)
    const push = (kind: MarkKind, s: PlaybackMark['side'], who: string[], more: Partial<PlaybackMark> = {}): void => {
      out.push({ id: `${kind}:${t.toFixed(2)}:${who[0] ?? ''}`, kind, t, period: e.period, clock: e.t, side: s, who, ...more })
    }
    switch (e.type) {
      case 'goal': {
        const s = side(e.scorer as string)
        score[s]++
        push('goal', s, nominalGoal(e) ? [] : [e.scorer as string, ...(e.assists as string[])], { score: { ...score }, ...(e.strength !== 'ev' ? { note: e.strength.toUpperCase() } : {}) })
        break
      }
      case 'penalty':
        push('penalty', side(e.player as string), [e.player as string], { note: `${e.infraction}, ${e.minutes} min` })
        break
      case 'fight':
        push('fight', null, [e.home as string, e.away as string])
        if (e.injured) push('injury', side(e.injured as string), [e.injured as string], { note: 'fight' })
        break
      case 'injury':
        // (a man hurt in a fight is already marked by the fight)
        if (!out.some((m) => m.kind === 'injury' && m.who[0] === (e.player as string))) push('injury', side(e.player as string), [e.player as string, ...(e.byPlayer ? [e.byPlayer as string] : [])], { note: e.cause })
        break
      case 'hit':
        if ((e.force ?? 0) >= MARK.hitForce) push('bigHit', side(e.by as string), [e.by as string, e.on as string])
        break
      case 'shot':
        shot = { t, danger: e.danger, by: e.shooter as string }
        break
      case 'save':
        if (shot && t - shot.t < 2.5 && shot.danger >= MARK.saveDanger) push('bigSave', side(e.goalie as string), [e.goalie as string, shot.by])
        shot = null
        break
      case 'periodEnd':
        push('period', null, [])
        break
      default:
        break
    }
  }
  return out.sort((a, b) => a.t - b.t)
}

/** The marks the viewer has been past. Everything the bar shows comes through here. */
export function revealed(marks: readonly PlaybackMark[], furthest: number): PlaybackMark[] {
  return marks.filter((m) => m.t <= furthest)
}

const REG = 3600

/** Playback time ↔ the place on the bar, for a viewer who has seen up to `furthest`. */
export class PlaybackAxis {
  /** Parallel: playback second, game clock elapsed over the night. */
  private readonly ts: number[] = []
  private readonly cs: number[] = []
  readonly duration: number

  constructor(stream: GameStream, private readonly otLengthS: number) {
    const bases = streamPeriodBases(stream)
    let last = -Infinity
    for (const e of stream) {
      if (e.type !== 'frame') continue
      const t = playAbsT(e, bases)
      if (t - last < 0.5) continue
      last = t
      const c = (e.period <= 3 ? (e.period - 1) * 1200 : REG + (e.period - 4) * otLengthS) + e.t
      this.ts.push(t)
      this.cs.push(Math.max(c, this.cs[this.cs.length - 1] ?? 0))
    }
    this.duration = last
  }

  private index(a: readonly number[], v: number): number {
    let lo = 0
    let hi = a.length - 1
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1
      if (a[m]! <= v) lo = m
      else hi = m - 1
    }
    return lo
  }

  /** Game clock elapsed at playback second `t`. */
  clockAt(t: number): number {
    if (!this.ts.length) return 0
    const i = this.index(this.ts, t)
    const j = Math.min(i + 1, this.ts.length - 1)
    const span = this.ts[j]! - this.ts[i]!
    const f = span > 0 ? Math.max(0, Math.min(1, (t - this.ts[i]!) / span)) : 0
    return this.cs[i]! + (this.cs[j]! - this.cs[i]!) * f
  }

  /** What the whole bar stands for (s): regulation, until overtime has been reached. */
  total(furthest: number): number {
    const c = this.clockAt(furthest)
    return c <= REG + 0.01 ? REG : REG + Math.ceil((c - REG) / this.otLengthS - 1e-6) * this.otLengthS
  }

  x(t: number, furthest: number): number {
    return Math.max(0, Math.min(1, this.clockAt(Math.min(t, furthest)) / this.total(furthest)))
  }

  /** The playback second under a point on the bar, never past what has been watched. */
  tAt(x: number, furthest: number): number {
    if (!this.ts.length) return 0
    const c = Math.max(0, Math.min(1, x)) * this.total(furthest)
    if (c >= this.clockAt(furthest)) return furthest
    const i = this.index(this.cs, c)
    const j = Math.min(i + 1, this.cs.length - 1)
    const span = this.cs[j]! - this.cs[i]!
    return Math.min(furthest, this.ts[i]! + (span > 0 ? ((c - this.cs[i]!) / span) * (this.ts[j]! - this.ts[i]!) : 0))
  }
}

export interface MarkPill {
  /** Centre, 0..1 along the bar. */
  x: number
  marks: PlaybackMark[]
}

/** Marks closer than `minGap` (share of the bar) ride in one pill. */
export function pills(marks: readonly PlaybackMark[], xOf: (t: number) => number, minGap: number): MarkPill[] {
  const out: MarkPill[] = []
  for (const m of marks) {
    const x = xOf(m.t)
    const last = out[out.length - 1]
    if (last && x - last.x < minGap) {
      last.marks.push(m)
      last.x = (xOf(last.marks[0]!.t) + x) / 2
    } else out.push({ x, marks: [m] })
  }
  return out
}

/** "31:40" elapsed. */
export function clockLabel(s: number): string {
  const n = Math.max(0, Math.floor(s + 1e-6))
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`
}
