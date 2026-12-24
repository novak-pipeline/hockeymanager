/**
 * What the building feels at a moment of the game, worked out from the game's own events and the clock alone (nothing is
 * remembered from the picture before): a jump, a replay or a change of speed always finds the crowd in the right mood.
 * The crowd's shader (crowdImpostor.ts FAN_GLSL) turns it into what each fan does.
 */
import { playAbsT, type GameStream } from '@domain'

export type Side = 'home' | 'away'
export interface CrowdMood {
  /** 0..1 a chance is building for that side: its fans come forward in their seats, some get up. */
  tense: Record<Side, number>
  /** The last chance that was not a goal: seconds since it, whose it was, how good (0..1). */
  gasp: { s: number; side: Side; strength: number } | null
  /** The last penalty: seconds since the call, and who took it. */
  penalty: { s: number; side: Side } | null
  /** 0..1 gloves off. */
  fight: number
  /** 0..1 a close game late, or overtime: nobody sits back. */
  nerves: number
  /** 0..1 the home side is seeing it out: on their feet, clapping. */
  ovation: number
  /** Share of the seats people have left for the car park (a blowout, late). */
  left: number
}

/** Seconds a chance builds before the shot, and how long it is remembered; a call; a fight's own length comes from the stream. */
export const MOOD = { buildS: 2.4, gaspS: 5, penaltyS: 7, closeS: 240, partyS: 45, leaveFrom: 700, leaveMax: 0.42 } as const

const ease = (x: number): number => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k) }
/** The last index whose time is at or before `t`, or -1. */
function lastAt(list: ReadonlyArray<{ t: number }>, t: number): number {
  let lo = 0, hi = list.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (list[m]!.t <= t) lo = m + 1; else hi = m }
  return lo - 1
}

export class CrowdMoods {
  private readonly shots: Array<{ t: number; side: Side; w: number; goal: boolean }> = []
  private readonly pens: Array<{ t: number; side: Side }> = []
  private readonly fights: Array<{ t: number; end: number }> = []
  private readonly goals: Array<{ t: number; side: Side }> = []
  /** Playback seconds at which each period starts and ends. */
  private readonly periods = new Map<number, { from: number; to: number }>()

  constructor(stream: GameStream, sideOf: ReadonlyMap<string, Side>) {
    for (const e of stream) {
      const t = playAbsT(e), p = this.periods.get(e.period)
      if (p) { p.from = Math.min(p.from, t); p.to = Math.max(p.to, t) } else this.periods.set(e.period, { from: t, to: t })
      if (e.type === 'shot' || e.type === 'missedShot') {
        const side = sideOf.get(e.shooter as string)
        // (a shot off the iron is a chance whatever it was worth)
        const w = e.type === 'shot' ? ease((e.danger - 0.03) / 0.2) : e.result === 'post' ? 0.95 : 0.3
        if (side && w > 0.05) this.shots.push({ t, side, w, goal: false })
      } else if (e.type === 'goal') {
        const side = sideOf.get(e.scorer as string)
        if (!side) continue
        this.goals.push({ t, side })
        const shot = [...this.shots].reverse().find((s) => s.side === side && t - s.t < 3)
        if (shot) { shot.goal = true; shot.w = Math.max(shot.w, 0.7) }
      } else if (e.type === 'penalty') {
        const side = sideOf.get(e.player as string)
        if (side) this.pens.push({ t, side })
      } else if (e.type === 'fight') this.fights.push({ t, end: t + Math.max(4, e.separateAt) })
    }
    for (const l of [this.shots, this.pens, this.fights, this.goals]) l.sort((a: { t: number }, b: { t: number }) => a.t - b.t)
  }

  /** The last goal: seconds since it, whose. From the clock, so a replay (or the return from one) finds them as they were. */
  goalAt(t: number): { s: number; side: Side } | null {
    const g = this.goals[lastAt(this.goals, t)]
    return g ? { s: t - g.t, side: g.side } : null
  }

  at(t: number): CrowdMood {
    const tense = { home: 0, away: 0 }
    const i = lastAt(this.shots, t)
    for (let k = i + 1; k < this.shots.length && this.shots[k]!.t - t < MOOD.buildS; k++) {
      const s = this.shots[k]!
      tense[s.side] = Math.max(tense[s.side], s.w * ease(1 - (s.t - t) / MOOD.buildS))
    }
    const shot = this.shots[i], pen = this.pens[lastAt(this.pens, t)], fight = this.fights[lastAt(this.fights, t)]
    // (the shot that goes in is no gasp: the goal has its own way of going through the building)
    const gasp = shot && !shot.goal && t - shot.t < MOOD.gaspS ? { s: t - shot.t, side: shot.side, strength: shot.w } : null
    let margin = 0
    for (const g of this.goals) { if (g.t > t) break; margin += g.side === 'home' ? 1 : -1 }
    let period = 1
    for (const [n, p] of this.periods) if (t >= p.from) period = Math.max(period, n)
    const now = this.periods.get(period) ?? { from: 0, to: 1200 }
    const toEnd = Math.max(0, now.to - t), gone = t - now.from
    const nerves = period > 3 ? 0.75 : period === 3 && Math.abs(margin) <= 1 ? 0.7 * ease(1 - toEnd / (MOOD.closeS * 2)) : 0
    const ovation = period === 3 && margin > 0 ? ease(1 - (toEnd - 6) / MOOD.partyS) : 0
    // they start for the doors when their side is three down, sooner and more of them the worse it is; a few beat the traffic either way
    const worst = Math.max(-margin - 2, (margin - 4) * 0.35)
    const left = period === 3 && worst > 0 ? Math.min(MOOD.leaveMax, 0.17 * worst) * ease((gone - Math.max(0, MOOD.leaveFrom - 200 * worst)) / 600) : 0
    return {
      tense, gasp,
      penalty: pen && t - pen.t < MOOD.penaltyS ? { s: t - pen.t, side: pen.side } : null,
      fight: fight && t < fight.end + 3 ? Math.min(ease((t - fight.t) / 2.4), 1 - ease((t - fight.end) / 3)) : 0,
      nerves, ovation, left,
    }
  }
}
