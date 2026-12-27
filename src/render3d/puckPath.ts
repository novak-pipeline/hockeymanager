/**
 * The side-to-side path of a carried puck, made smooth. The engine's frames move it across him (`puckSway`, src/engine/agent/puckSway.ts)
 * every 0.23 s with straight lines between them; here the same points give a curve with round turns, how fast it goes, and how big the
 * swing is around now, so the blade can be behind the puck and over it before it turns. A pure function of the stream and the time.
 */
import type { GameEvent } from '@domain'
import { playAbsT } from '@domain/streamTime'

export interface Sway {
  /** Off the sim's own spot as the timeline draws it (straight lines), and on the curve (ft, + = forehand). */
  line: number
  at: number
  /** Across, ft/s, on the curve. */
  v: number
  /** The middle and the half width of the swing he is in (ft); half 0 = held still or not moved. */
  mid: number
  half: number
  /** He holds it to one side with a man near (`puckHeld`), 0..1: what moves in `at` then is only the sim's own handling taken out, not a swing. */
  held?: number
}
interface Spell { id: string; t: number[]; s: number[]; h: number[] }

/** Longer than this between two frames is two carries (s); a swing is looked for this far either side of now (s). */
export const PATH = { gapS: 0.6, lookS: 0.62 } as const

export class PuckPath {
  private readonly spells: Spell[] = []
  constructor(stream: readonly GameEvent[]) {
    let cur: Spell | null = null
    let any = false
    const end = (): void => { if (cur && any && cur.t.length > 2) this.spells.push(cur); cur = null; any = false }
    for (const e of stream) {
      if (e.type !== 'frame') continue
      const id = e.puckCarrier as string | null
      const t = playAbsT(e)
      if (cur && (cur.id !== id || t - cur.t[cur.t.length - 1]! > PATH.gapS || t <= cur.t[cur.t.length - 1]!)) end()
      if (id === null) continue
      cur ??= { id, t: [], s: [], h: [] }
      cur.t.push(t)
      cur.s.push(e.puckSway ?? 0)
      cur.h.push(e.puckHeld ?? 0)
      if (e.puckSway || e.puckHeld) any = true
    }
    end()
  }

  at(id: string, t: number): Sway | null {
    let lo = 0
    let hi = this.spells.length
    while (lo < hi) {
      const m = (lo + hi) >> 1
      if (this.spells[m]!.t[0]! <= t) lo = m + 1
      else hi = m
    }
    const sp = this.spells[lo - 1]
    if (!sp || sp.id !== id || t > sp.t[sp.t.length - 1]!) return null
    const { t: T, s: S } = sp
    let i = 0
    while (i < T.length - 2 && T[i + 1]! <= t) i++
    const h = T[i + 1]! - T[i]!
    const u = (t - T[i]!) / h
    const slope = (k: number): number => (k <= 0 || k >= T.length - 1 ? 0 : (S[k + 1]! - S[k - 1]!) / (T[k + 1]! - T[k - 1]!))
    const a = S[i]!, b = S[i + 1]!, ma = slope(i) * h, mb = slope(i + 1) * h
    const u2 = u * u, u3 = u2 * u
    let min = Infinity
    let max = -Infinity
    // (frames near now, each fading in and out with its distance so the width does not jump as one comes into view)
    const now = a + (b - a) * u
    for (let k = 0; k < T.length; k++) {
      const w = Math.min(1, Math.max(0, (PATH.lookS - Math.abs(T[k]! - t)) / 0.2))
      if (w <= 0) continue
      const v = now + (S[k]! - now) * w
      min = Math.min(min, v)
      max = Math.max(max, v)
    }
    if (max < min) min = max = now
    return {
      line: now,
      at: (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * ma + (3 * u2 - 2 * u3) * b + (u3 - u2) * mb,
      v: ((6 * u2 - 6 * u) * a + (3 * u2 - 4 * u + 1) * ma + (6 * u - 6 * u2) * b + (3 * u2 - 2 * u) * mb) / h,
      mid: (min + max) / 2,
      half: (max - min) / 2,
      held: sp.h[i]! + (sp.h[i + 1]! - sp.h[i]!) * u,
    }
  }
}
