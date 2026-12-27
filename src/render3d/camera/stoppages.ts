/**
 * Dead-puck windows for the camera: a goal or a whistle until the faceoff that
 * ends it, with that faceoff's spot (world ft). During the dead time the game
 * camera frames the NEXT faceoff, and the director may cut (W3 S7: cuts only
 * at stoppages).
 */
import { playAbsT, type GameStream } from '@domain'
import { normXtoWorld, normYtoWorld } from '../math'

export interface DeadWindow {
  from: number
  to: number
  x: number
  z: number
  /** A period ended in it, then (absolute s): after it everybody is set for the next one's draw. */
  horn?: number
}

/**
 * `periodEnds`: a period's end opens a window too (the camera's view: the next
 * period opens with a faceoff, and the frame cuts there rather than panning).
 */
export function deadWindowsOf(stream: GameStream, opts: { periodEnds?: boolean } = {}): DeadWindow[] {
  const out: DeadWindow[] = []
  let pending: number | null = null
  let horn: number | undefined
  for (const ev of stream) {
    const e = ev as { type: string; period?: number; t?: number; pos?: { x: number; y: number } }
    if (e.period === undefined || e.t === undefined) continue
    const at = playAbsT(ev)
    if (e.type === 'periodEnd') horn = at
    if (e.type === 'goal' || e.type === 'whistle' || (opts.periodEnds && e.type === 'periodEnd')) pending ??= at
    else if (e.type === 'faceoff' && pending !== null && e.pos) {
      out.push({ from: pending, to: at, x: normXtoWorld(e.pos.x), z: normYtoWorld(e.pos.y), ...(horn !== undefined && opts.periodEnds ? { horn } : {}) })
      pending = null
    }
    if (e.type === 'faceoff') horn = undefined
  }
  return out
}

/** The wide camera has settled on the dot this long before the drop (s). */
const ON_THE_DOT_S = 4.5

/**
 * What the wide camera looks at between a whistle and the next draw: the men near where play stopped, then along with them
 * to the dot. (It used to cut to the dot on the whistle and show an empty circle for three or four seconds.)
 * @param play where the puck was at the whistle (world ft)
 */
export function whistleLook(w: DeadWindow, t: number, play: { x: number; z: number }, men: ReadonlyArray<{ x: number; z: number }>): { x: number; z: number } {
  // (a new period: nobody is where play stopped any more)
  if (w.horn !== undefined && t > w.horn) return { x: w.x, z: w.z }
  // (a beat on the spot first)
  const start = w.from + 0.8
  const u = Math.max(0, Math.min(1, (t - start) / Math.max(0.5, w.to - ON_THE_DOT_S - start)))
  const k = u * u * (3 - 2 * u)
  const p = { x: play.x + (w.x - play.x) * k, z: play.z + (w.z - play.z) * k }
  let sum = 0.6
  let x = p.x * sum
  let z = p.z * sum
  for (const m of men) {
    const g = Math.exp(-((Math.hypot(m.x - p.x, m.z - p.z) / 34) ** 2))
    sum += g
    x += m.x * g
    z += m.z * g
  }
  // (on the dot itself once they are there)
  return { x: x / sum + (w.x - x / sum) * k * k, z: z / sum + (w.z - z / sum) * k * k }
}

/** The dead window covering absolute time `t`, or null while the puck is live. */
export function deadWindowAt(d: readonly DeadWindow[], t: number): DeadWindow | null {
  let lo = 0
  let hi = d.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (d[mid]!.from <= t) lo = mid + 1
    else hi = mid
  }
  const w = d[lo - 1]
  return w && t < w.to ? w : null
}
