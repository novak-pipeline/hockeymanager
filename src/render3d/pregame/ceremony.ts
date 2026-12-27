/**
 * The introductions, the anthem and the way to the opening faceoff, as one unbroken stretch: the home starters come out one
 * by one to their blue line, both clubs stand for the anthem, and then every man skates to exactly the spot, and the way he
 * faces, that the game's first frame has him in.
 */
import type { GameStream } from '@domain'
import { callAt } from '@render2d/broadcast/pregameScript'
import { officialSpots } from '../officials'
import { LINESMAN } from '../faceoffPose'
import { mulberry32 } from '../rng'
import { DT, step, wrap, type Man, type Want } from './mover'
import { soften, type HalfPlan } from './warmup'

export interface Spot0 { id: string; x: number; z: number; yaw: number }
export interface CeremonyInput {
  side: 'home' | 'away'
  end: -1 | 1
  /** Where the game's first frame has them (rink ft). */
  start: Spot0[]
  goalie: Spot0
  /** Seconds of introductions, anthem, and the way to the dots. */
  intros: number
  anthem: number
  go: number
  seed: number
  /** Their gate (rink ft), and whether they come out one at a time (the home club) or stand there already. */
  gate: { x: number; z: number }
  announced: boolean
}
export const BLUE_FT = 27.5

export function planCeremony(c: CeremonyInput): HalfPlan {
  const total = c.intros + c.anthem + c.go, n = Math.round(total / DT) + 1, f = c.end, rng = mulberry32(c.seed ^ 0xa17)
  const gu = f * c.gate.x, gz = f * c.gate.z, s = Math.sign(gz) || 1, N = c.start.length
  // the last man called stands nearest the gate, so nobody skates across the line of the others
  const line = (i: number): { x: number; z: number } => ({ x: BLUE_FT, z: s * (-17 + (34 / Math.max(1, N - 1)) * i) })
  const men: Man[] = c.start.map((p, i) => {
    const at = c.announced ? { x: gu - 7.5 + i * 6.4, z: s * 38.4 } : line(i), yaw = c.announced ? (s > 0 ? Math.PI : 0) : -Math.PI / 2
    return { id: p.id, x: at.x, z: at.z, head: yaw, v: 0, yaw, pace: 0.96 + rng() * 0.08, dodge: 0 }
  })
  const dots = c.start.map((p) => ({ x: f * p.x, z: f * p.z, yaw: wrap(p.yaw - (f < 0 ? Math.PI : 0)) }))
  const legs = men.map(() => 0), leave = men.map(() => c.intros + c.anthem + 0.15 + rng() * 0.7)
  // (who has further to go leaves sooner and skates harder: all of them stand well before the puck is dropped)
  const far = dots.map((d, i) => Math.max(0, Math.hypot(d.x - line(i).x, d.z - line(i).z) - 14))
  far.forEach((d, i) => { leave[i] = Math.max(c.intros + c.anthem + 0.1, leave[i]! - d * 0.05) })
  const plan: HalfPlan = {
    side: c.side, goalie: c.goalie.id, ids: men.map((m) => m.id), n,
    x: men.map(() => new Float32Array(n)), z: men.map(() => new Float32Array(n)), yaw: men.map(() => new Float32Array(n)),
    pucks: [], shots: [], passes: [], bodies: [], caught: null, stream: [], quiet: [{ from: 0, to: total }],
  }
  for (let k = 0; k < n; k++) {
    const t = k * DT
    step(men, (m): Want => {
      const i = men.indexOf(m)
      if (t >= leave[i]!) { const d = dots[i]!; return { x: d.x, z: d.z, v: 13 + Math.min(5, far[i]! * 0.25), stop: true, face: d.yaw } }
      const l = line(i)
      if (!c.announced) return { x: l.x, z: l.z, v: 5, stop: true, face: -Math.PI / 2 }
      if (t < callAt(i, N, c.intros)) return { x: m.x, z: m.z, v: 0, stop: true, face: s > 0 ? Math.PI : 0 }
      // out toward centre ice, round, and back up to the line, so he comes to it looking at the red line
      const way: Array<[number, number]> = [[gu - 8, s * 25], [13, l.z + s * 5]]
      while (legs[i]! < way.length && Math.hypot(way[legs[i]!]![0] - m.x, way[legs[i]!]![1] - m.z) < 7) legs[i]!++
      const w = way[legs[i]!]
      return w ? { x: w[0], z: w[1], v: 15 } : { x: l.x, z: l.z, v: 12, stop: true, face: -Math.PI / 2 }
    }, 200)
    men.forEach((m, i) => { plan.x[i]![k] = f * m.x; plan.z[i]![k] = f * m.z; plan.yaw[i]![k] = m.yaw + (f < 0 ? Math.PI : 0) })
  }
  for (const l of [...plan.x, ...plan.z]) soften(l)
  // the last inches: what is left to the first frame is spread over the way there
  const span = Math.round((c.go * 0.75) / DT)
  c.start.forEach((p, i) => {
    const ex = p.x - plan.x[i]![n - 1]!, ez = p.z - plan.z[i]![n - 1]!, ey = wrap(p.yaw - plan.yaw[i]![n - 1]!)
    for (let j = 0; j <= span; j++) {
      const u = j / span, w = u * u * (3 - 2 * u), k = n - 1 - span + j
      plan.x[i]![k]! += ex * w; plan.z[i]![k]! += ez * w; plan.yaw[i]![k]! += ey * w
    }
  })
  const me = { player: c.goalie.id, pos: { x: c.goalie.x / 100, y: c.goalie.z / 42.5 }, facing: Math.PI / 2 - c.goalie.yaw }
  const ev: unknown[] = []
  for (let k = 0; k < n; k += 4) ev.push({ type: 'frame', t: 0, period: 1, playT: k * DT, home: [], away: [], homeGoalie: me, awayGoalie: me, puck: { x: 0, y: 0 }, puckCarrier: null })
  plan.stream = ev as GameStream
  return plan
}

/** The officials while the teams are called out: at their places for the opening draw, one of the linesmen (either) at the dot already. */
export const crewAtCeremony = (): Array<{ id: string; x: number; z: number }> =>
  [...Object.entries(officialSpots(0, { x: 0, z: 0 })), ['drop', { x: 0, z: LINESMAN.standFt }] as const].map(([id, p]) => ({ id: `official-${id}`, x: p.x, z: p.z }))
