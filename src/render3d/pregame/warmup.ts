/**
 * One club's half of the ice in the pregame, planned ahead: who skates which drill, whose puck goes where, what the goalie
 * stops. The men are moved by mover.ts; this file is their coach. Everything is in the half's own frame (u from centre ice
 * to the end boards, z across) and turned onto the rink at the end. Seeded: a game always gets its own warm-up, and the
 * next game another one.
 */
import type { GameStream } from '@domain'
import { mulberry32 } from '../rng'
import { DT, step, type Man, type Want } from './mover'

export type Drill = 'laps' | 'lines' | 'horseshoe' | 'rush' | 'glide' | 'rookie'
export const SHOOTING: readonly Drill[] = ['lines', 'horseshoe', 'rush']

export interface HalfInput {
  /** The men, best known first (the first ones get the pucks and the pictures). */
  ids: string[]
  lefty: (id: string) => boolean
  goalie: string
  side: 'home' | 'away'
  /** Which end is theirs: -1 or +1. */
  end: -1 | 1
  seed: number
  /** The drills one after another, each for its seconds. */
  drills: Array<{ drill: Drill; secs: number }>
  /** Seconds skated before the first picture, so nobody starts from a standstill. */
  preroll?: number
  /** Which side of the half their gate is on (the half's own frame). */
  gateZ?: -1 | 1
  /** While the picture is about the goalie: a man comes in alone and shoots at about `at`, and it ends in the glove. */
  forGoalie?: { at: number; to: number }
}
export type PuckLeg =
  | { t0: number; kind: 'held'; id: string; x: number; z: number; y: number }
  | { t0: number; kind: 'rest'; x: number; z: number }
  | { t0: number; kind: 'carry'; id: string }
  | { t0: number; t1: number; kind: 'fly'; x: number; z: number; x1: number; z1: number; y0: number; y1: number; /** slides to a stop */ slow: boolean }
export interface ShowPuck { legs: PuckLeg[] }
export interface ShowShot { t: number; id: string; x: number; z: number; tx: number; tz: number; type: 'wrist' | 'snap' | 'slap'; windupS: number }
export interface ShowPass { t: number; t1: number; id: string; to: string; x: number; z: number; tx: number; tz: number }
export interface ShowBody { id: string; t0: number; t1: number; how: 'stretch' | 'lean' }
export interface HalfPlan {
  side: 'home' | 'away'
  goalie: string
  ids: string[]
  /** Steps of DT from the segment's start: rink feet and yaw. */
  n: number
  x: Float32Array[]
  z: Float32Array[]
  yaw: Float32Array[]
  pucks: ShowPuck[]
  shots: ShowShot[]
  passes: ShowPass[]
  bodies: ShowBody[]
  /** The shot he catches while the picture is about him (`forGoalie`): let go at `t`, in his glove at `at`. */
  caught: { id: string; t: number; at: number } | null
  /** What the goalie saw, as an event stream (goalie/night.ts reads it). */
  stream: GameStream
  /** When nobody shoots at him: he stretches, scrapes his crease. */
  quiet: Array<{ from: number; to: number }>
}

/** Where a puck lies for a man looking along `yaw`: out in front, on his forehand. */
export const CARRY = { ahead: 2.9, side: 1.05 } as const
const NET = 89
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)

/**
 * The way round the half: a rounded lane `inset` ft in from the boards, counter-clockwise, as points a foot apart. The outer lanes go
 * behind the net, the inner ones turn in front of the crease: between the two stand the net and the goalie.
 */
export function lapLane(inset: number, behind = inset < 7.5): Array<[number, number]> {
  const P: Array<[number, number]> = [], W = 42.5 - inset, L = behind ? 100 - Math.min(inset, 4.5) : 85.5 - inset * 0.9, R = Math.max(10, 28 - inset), near = 5 + inset * 0.45, r = 15
  const line = (ax: number, az: number, bx: number, bz: number): void => { const d = Math.hypot(bx - ax, bz - az); for (let s = 0; s < d; s++) P.push([ax + ((bx - ax) * s) / d, az + ((bz - az) * s) / d]) }
  const arc = (cx: number, cz: number, rr: number, a0: number, a1: number): void => { const n = Math.ceil(Math.abs(a1 - a0) * rr); for (let s = 0; s < n; s++) { const a = a0 + ((a1 - a0) * s) / n; P.push([cx + Math.cos(a) * rr, cz + Math.sin(a) * rr]) } }
  line(near + r, W, L - R, W)
  arc(L - R, W - R, R, Math.PI / 2, 0)
  line(L, W - R, L, -(W - R))
  arc(L - R, -(W - R), R, 0, -Math.PI / 2)
  line(L - R, -W, near + r, -W)
  arc(near + r, -(W - r), r, -Math.PI / 2, -Math.PI)
  line(near, -(W - r), near, W - r)
  arc(near + r, W - r, r, Math.PI, Math.PI / 2)
  return P
}

interface Live { p: ShowPuck; owner: string | null; to: { id: string; at: number; pass: ShowPass } | null }
type Brain = (m: Man, t: number) => Want

export function planHalf(inp: HalfInput): HalfPlan {
  const rng = mulberry32(inp.seed)
  const rnd = (a: number, b: number): number => a + (b - a) * rng()
  const pre = inp.preroll ?? 14
  const total = inp.drills.reduce((s, d) => s + d.secs, 0)
  const n = Math.round(total / DT) + 1
  const men: Man[] = inp.ids.map((id) => ({ id, x: 0, z: 0, head: 0, v: 0, yaw: 0, pace: rnd(0.9, 1.08), dodge: 0 }))
  const by = new Map(men.map((m) => [m.id, m]))
  const brains = new Map<string, Brain>()
  const plan: HalfPlan = {
    side: inp.side, goalie: inp.goalie, ids: inp.ids, n,
    x: men.map(() => new Float32Array(n)), z: men.map(() => new Float32Array(n)), yaw: men.map(() => new Float32Array(n)),
    pucks: [], shots: [], passes: [], bodies: [], caught: null, stream: [], quiet: [],
  }
  const pucks: Live[] = []
  const mineOf = (id: string): Live | undefined => pucks.find((p) => p.owner === id)
  const blade = (m: Man, ahead = 0): { x: number; z: number } => {
    const s = inp.lefty(m.id) ? 1 : -1, c = Math.cos(m.yaw), q = Math.sin(m.yaw)
    return { x: m.x + Math.sin(m.head) * m.v * ahead + q * CARRY.ahead + c * CARRY.side * s, z: m.z + Math.cos(m.head) * m.v * ahead + c * CARRY.ahead - q * CARRY.side * s }
  }
  /** He has a puck: one lying near him comes onto his blade, or he had one with him all along. */
  const give = (m: Man, t: number): Live => {
    const had = mineOf(m.id)
    if (had) return had
    let best: Live | null = null, bd = 26
    for (const p of pucks) {
      const l = p.p.legs[p.p.legs.length - 1]!
      if (p.owner || p.to || l.kind !== 'rest') continue
      const d = Math.hypot(l.x - m.x, l.z - m.z)
      if (d < bd && Math.abs(l.z) > 5) { bd = d; best = p }
    }
    if (best) {
      const l = best.p.legs[best.p.legs.length - 1] as Extract<PuckLeg, { kind: 'rest' }>
      const fly = Math.max(0.25, bd / 40), leg: PuckLeg = { t0: t, t1: t + fly, kind: 'fly', x: l.x, z: l.z, x1: 0, z1: 0, y0: 0, y1: 0, slow: false }
      best.p.legs.push(leg)
      best.owner = m.id
      pending.push({ at: t + fly, run: (now) => { const b = blade(m); leg.x1 = b.x; leg.z1 = b.z; leg.t1 = now; best!.p.legs.push({ t0: now, kind: 'carry', id: m.id }) } })
      return best
    }
    const p: Live = { p: { legs: [{ t0: t, kind: 'carry', id: m.id }] }, owner: m.id, to: null }
    pucks.push(p)
    return p
  }
  let pending: Array<{ at: number; run: (now: number) => void }> = []
  /** On his blade right now (not still on its way to it). */
  const has = (m: Man): Live | null => { const p = mineOf(m.id); return p && p.p.legs[p.p.legs.length - 1]!.kind === 'carry' ? p : null }

  const pass = (m: Man, to: Man, t: number, mph = 36): boolean => {
    const p = has(m)
    if (!p || p.to || mineOf(to.id)) return false
    const a = blade(m), v = mph * 1.467
    let at = blade(to), fly = Math.hypot(at.x - a.x, at.z - a.z) / v
    for (let i = 0; i < 3; i++) { at = blade(to, fly); fly = Math.hypot(at.x - a.x, at.z - a.z) / v }
    const rec: ShowPass = { t, t1: t + fly, id: m.id, to: to.id, x: a.x, z: a.z, tx: at.x, tz: at.z }
    const leg: PuckLeg = { t0: t, t1: t + fly, kind: 'fly', x: a.x, z: a.z, x1: at.x, z1: at.z, y0: 0, y1: 0, slow: false }
    p.p.legs.push(leg)
    p.owner = to.id
    p.to = { id: to.id, at: t + fly, pass: rec }
    plan.passes.push(rec)
    pending.push({ at: t + fly, run: (now) => {
      const b = blade(to)
      leg.x1 = rec.tx = b.x; leg.z1 = rec.tz = b.z; leg.t1 = rec.t1 = now
      p.to = null
      p.p.legs.push({ t0: now, kind: 'carry', id: to.id })
    } })
    return true
  }

  // ── the goalie, and what is shot at him ──
  const G = inp.forGoalie
  /** Nobody else sets off just before the man whose shot he catches; `lead` s is what it takes to get there. */
  const wait = (t: number, lead: number): boolean => G !== undefined && !plan.caught && t > G.at - lead - 1.9 && t < G.at - lead
  /** It is that man's moment: he lets it go on time if he is anywhere to shoot from. */
  const now4 = (m: Man, t: number): boolean => G !== undefined && !plan.caught && m.x < 74 && ((t >= G.at && t < G.to - 0.8 && m.x > 52) || (t > G.at - 0.7 && m.x > 70))
  let gx = NET - 4.4, gz = 0, lastShot = -9
  let eye: { x: number; z: number } = { x: 40, z: 0 }
  const saves: Array<{ t: number; from: { x: number; z: number }; shot: ShowShot; y: number; at: { x: number; z: number } | null; how: 'glove' | 'blocker' | 'chest' | 'pad' | 'stick'; kept?: true }> = []
  const shoot = (m: Man, t: number, type: ShowShot['type'], caught = false): boolean => {
    const p = has(m)
    if (!p || p.to) return false
    const a = blade(m), v = type === 'slap' ? 112 : type === 'wrist' ? 88 : 96
    const reach = (gx - 1.2 - a.x) / (NET - a.x)
    const tz = caught ? clamp(a.z + (gz + rnd(1.2, 1.9) - a.z) / reach, -2.75, 2.75) : rnd(-2.75, 2.75), y = caught ? rnd(1.7, 2.9) : rng() < 0.45 ? rnd(0.15, 0.7) : rnd(1.1, 3.5)
    const d = Math.hypot(NET - a.x, tz - a.z), k = reach, hx = gx - 1.2, hz = a.z + (tz - a.z) * k, off = hz - gz
    const shot: ShowShot = { t, id: m.id, x: a.x, z: a.z, tx: NET, tz, type, windupS: type === 'slap' ? 0.75 : type === 'wrist' ? 0.45 : 0.3 }
    plan.shots.push(shot)
    lastShot = t
    p.owner = null
    if (caught && off > 0.55) {
      // it goes into the glove and stays there for as long as his planner has him show it; then he drops it in front of him
      const tk = t + (d * k) / v, down = tk + 1.5, z1 = clamp(hz + rnd(3, 6), -33, 33)
      saves.push({ t: tk, from: { x: a.x, z: a.z }, shot, y, at: { x: hx, z: hz }, how: 'glove', kept: true })
      plan.caught = { id: m.id, t, at: tk }
      lastShot = t + 0.5
      p.p.legs.push({ t0: t, t1: tk, kind: 'fly', x: a.x, z: a.z, x1: hx, z1: hz, y0: 0, y1: y, slow: false }, { t0: tk, kind: 'held', id: inp.goalie, x: hx, z: hz, y })
      p.p.legs.push({ t0: down, t1: down + 0.8, kind: 'fly', x: hx, z: hz, x1: hx - 4, z1, y0: 2, y1: 0, slow: true }, { t0: down + 0.8, kind: 'rest', x: hx - 4, z: z1 })
      return true
    }
    // (his left hand is the glove: on +z as he looks out from his net)
    const saved = Math.abs(off) < 0.5 || (Math.abs(off) < 2.4 && rng() < 0.66)
    if (saved) {
      const tk = t + (d * k) / v, how = Math.abs(off) < 0.55 && y > 1 ? 'chest' : y < 1 ? (Math.abs(off) < 0.6 ? 'stick' : 'pad') : off > 0 ? 'glove' : 'blocker'
      saves.push({ t: tk, from: { x: a.x, z: a.z }, shot, y, at: { x: hx, z: hz }, how })
      p.p.legs.push({ t0: t, t1: tk, kind: 'fly', x: a.x, z: a.z, x1: hx, z1: hz, y0: 0, y1: y, slow: false })
      // off him into a corner, or out in front of him where the next man picks it up
      const s = Math.sign(off) || 1, far = how === 'chest' || how === 'glove' ? rnd(5, 9) : rnd(14, 30), ang = rnd(0.5, 1.25)
      const ex = clamp(hx - Math.cos(ang) * far * (how === 'pad' ? 0.35 : 0.8), 58, 94), ez = clamp(hz + s * Math.sin(ang) * far, -33, 33)
      p.p.legs.push({ t0: tk, t1: tk + 0.9 + far / 22, kind: 'fly', x: hx, z: hz, x1: ex, z1: ez, y0: y, y1: 0, slow: true })
      p.p.legs.push({ t0: tk + 0.9 + far / 22, kind: 'rest', x: ex, z: ez })
    } else {
      const over = d / v
      saves.push({ t: t + over, from: { x: a.x, z: a.z }, shot, y, at: null, how: 'pad' })
      p.p.legs.push({ t0: t, t1: t + over, kind: 'fly', x: a.x, z: a.z, x1: NET, z1: tz, y0: 0, y1: y, slow: false })
      const bx = NET + rnd(1.3, 2.6), bz = tz * rnd(0.4, 0.9)
      p.p.legs.push({ t0: t + over, t1: t + over + 0.55, kind: 'fly', x: NET, z: tz, x1: bx, z1: bz, y0: y, y1: 0, slow: true })
      p.p.legs.push({ t0: t + over + 0.55, kind: 'rest', x: bx, z: bz })
    }
    return true
  }

  // ── what a man can be told to do ──
  const lap = (m: Man, inset: number, v: number, from?: number, behind?: boolean): Brain => {
    const P = lapLane(inset, behind)
    let k = from ?? 0
    if (from === undefined) { let bd = Infinity; P.forEach(([x, z], i) => { const d = Math.hypot(x - m.x, z - m.z); if (d < bd) { bd = d; k = i } }) }
    return (q) => {
      for (let i = 0; i < 12; i++) { const a = P[(k + 1) % P.length]!, b = P[k % P.length]!; if (Math.hypot(a[0] - q.x, a[1] - q.z) <= Math.hypot(b[0] - q.x, b[1] - q.z)) k++; else break }
      const c = P[(k + 9) % P.length]!
      return { x: c[0], z: c[1], v }
    }
  }
  const stand = (x: number, z: number, look: () => { x: number; z: number } = () => ({ x: NET, z: 0 }), v = 13): Brain => (m) => {
    const l = look()
    return { x, z, v, stop: true, face: Math.atan2(l.x - m.x, l.z - m.z) }
  }
  /** Through the points one after another, then `then`. */
  const via = (pts: Array<[number, number, number?]>, then: (m: Man, t: number) => Brain, opt: { right?: boolean; at?: (m: Man, t: number) => void } = {}): Brain => {
    let i = 0, next: Brain | null = null
    return (m, t) => {
      if (next) return next(m, t)
      opt.at?.(m, t)
      while (i < pts.length && Math.hypot(pts[i]![0] - m.x, pts[i]![1] - m.z) < 7) i++
      if (i >= pts.length) { next = then(m, t); return next(m, t) }
      return { x: pts[i]![0], z: pts[i]![1], v: pts[i]![2] ?? 17, ...(opt.right ? { right: true } : {}) }
    }
  }
  const body = (id: string, t0: number, t1: number, how: ShowBody['how']): void => { plan.bodies.push({ id, t0, t1, how }) }

  /** Two and two across the ice from each other, never still: a pass, a touch, a pass back, sliding a few feet up and down their lane. */
  const passingPairs = (P: Man[], first: boolean, from: number): ((t: number) => void) => {
    const two: Array<[Man, Man]> = []
    for (let i = 0; i + 1 < P.length; i += 2) two.push([P[i]!, P[i + 1]!])
    const next = two.map((_, k) => from + (first ? 0.5 : 3) + k * 0.7)
    two.forEach(([a, b], k) => {
      const x = 9 + k * 10.5, w = rnd(0.5, 0.75), ph = rnd(0, 6)
      ;[a, b].forEach((m, j) => {
        const mate = j ? a : b, z = (j ? 1 : -1) * rnd(10.5, 12.5), at = (t: number): number => x + 2.1 * Math.sin(t * w + ph + j * 1.1)
        if (first) { m.x = at(from); m.z = z; m.yaw = m.head = j ? Math.PI : 0; m.v = 0 }
        brains.set(m.id, (q, t) => ({ x: at(t + 0.5), z, v: 9, stop: true, face: Math.atan2(mate.x - q.x, mate.z - q.z) }))
      })
      give(a, from)
    })
    return (t) => two.forEach(([a, b], k) => {
      if (t < next[k]!) return
      const m = has(a) ? a : has(b) ? b : null
      if (!m) { if (!mineOf(a.id) && !mineOf(b.id)) give(a, t); next[k] = t + 0.3; return }
      next[k] = t + (pass(m, m === a ? b : a, t, rnd(26, 34)) ? rnd(1.35, 2.1) : 0.3)
    })
  }

  // ── the drills ──
  const start = (drill: Drill, from: number, to: number, first: boolean): ((t: number) => void) => {
    const M = [...men]
    if (drill === 'laps' || drill === 'glide') {
      const lanes = [5, 9.5, 14]
      const P = lapLane(9), bunch = drill === 'laps' ? rng() : 0
      M.forEach((m, i) => {
        // (a club laps in a bunch with a tail, not in a ring with a man every twenty feet)
        const share = drill === 'laps' ? 0.05 + 0.58 * (i / M.length) ** 1.1 : i / M.length
        const at = Math.floor(P.length * (share + bunch) + rnd(-2, 2))
        if (first) { const p = P[(at + P.length) % P.length]!, q = P[(at + P.length + 2) % P.length]!; m.x = p[0]; m.z = p[1]; m.head = m.yaw = Math.atan2(q[0] - p[0], q[1] - p[1]); m.v = 12 }
        brains.set(m.id, lap(m, lanes[i % 3]! + rnd(-0.8, 0.8), drill === 'glide' ? rnd(13, 16) : rnd(16.5, 18.2)))
        if (drill === 'laps' && i % 3 !== 2) give(m, from)
      })
      plan.quiet.push({ from, to })
      return () => {}
    }
    if (drill === 'rookie') {
      // the first man alone, once round, his club along the boards by the gate; for the last of it they come after him
      const [him, ...mates] = M, s = inp.gateZ ?? 1
      if (!him) return () => {}
      const P = lapLane(10.5, true), at = Math.floor(P.length * (s > 0 ? 0.985 : 0.43))
      if (first) { const p = P[at % P.length]!, q = P[(at + 2) % P.length]!; him.x = p[0]; him.z = p[1]; him.head = him.yaw = Math.atan2(q[0] - p[0], q[1] - p[1]); him.v = 9; him.pace = 1 }
      brains.set(him.id, lap(him, 10.5, 21.5, at, true))
      give(him, from)
      mates.forEach((m, i) => {
        const x = 7 + i * 5.1, z = s * (38.9 - (i % 2) * 0.7)
        if (first) { m.x = x; m.z = z; m.yaw = m.head = s > 0 ? Math.PI : 0; m.v = 0 }
        const wait = stand(x, z, () => ({ x: him.x, z: him.z }), 8), off = to - 3.6 + (mates.length - i) * 0.28
        let go: Brain | null = null
        brains.set(m.id, (q, t) => (t < off ? wait(q, t) : (go ??= lap(q, 7 + (i % 3) * 4, rnd(15, 19)))(q, t)))
      })
      plan.quiet.push({ from, to })
      return () => {}
    }
    // two who stay out of it by the red line: one stretches, one leans on the boards and watches
    // and, with a full club out, two pairs in the middle who pass to each other
    const twos = drill !== 'rush' && M.length >= 13 ? 4 : 0
    const lead = Math.max(0, Math.min(drill === 'rush' ? 5 : 3, M.length - 9 - twos + (twos ? 1 : 0))), idle = M.slice(M.length - lead)
    const work = M.slice(0, M.length - lead - twos), pairs = M.slice(M.length - lead - twos, M.length - lead), flip = rng() < 0.5 ? 1 : -1
    const passers = pairs.length ? passingPairs(pairs, first, from) : null
    idle.forEach((m, i) => {
      const spot: [number, number] = i === 0 ? [5.5, flip * 38.6] : i === 1 ? [6, flip * -38.8]  : i === 2 ? [6.5, flip * -31] : i === 3 ? [88, flip * 34] : [88, -flip * 34]
      if (first) { m.x = spot[0]; m.z = spot[1]; m.yaw = Math.PI / 2; m.v = 0 }
      brains.set(m.id, stand(spot[0], spot[1], i === 0 ? () => eye : () => ({ x: spot[0] + 2, z: 0 }), 11))
      body(m.id, from + (first ? -20 : 3.2), to, i === 0 ? 'lean' : 'stretch')
    })
    if (drill === 'rush') {
      // three at a time from the red line, a pass or two, a shot, and back along the boards
      const T: Man[][] = []
      for (let i = 0; i + 2 < work.length; i += 3) T.push(work.slice(i, i + 3))
      work.slice(T.length * 3).forEach((m) => brains.set(m.id, lap(m, 4, 13)))
      const lane = [-21, 0, 21], queue = T.map((_, i) => i)
      const settle = (): void => queue.forEach((k, place) => T[k]!.forEach((m, j) => {
        if (!busy.has(m.id)) brains.set(m.id, stand(place === 0 ? 11 : 4.5, place === 0 ? lane[j]! : lane[j]! * 0.72 + 7, undefined, 14))
      }))
      const busy = new Set<string>()
      if (first) queue.forEach((k, place) => T[k]!.forEach((m, j) => { m.x = place === 0 ? 11 : 4.5; m.z = place === 0 ? lane[j]! : lane[j]! * 0.72 + 7; m.yaw = m.head = Math.PI / 2; m.v = 0 }))
      settle()
      let next = from + (first ? 0.4 : 2.6)
      return (t) => {
        const k = queue[0]
        if (k === undefined || t < next || t > to - 1 || wait(t, 3.2)) return
        const trio = T[k]!
        if (trio.some((m, j) => busy.has(m.id) || Math.hypot(m.x - 11, m.z - lane[j]!) > 3)) return
        next = t + rnd(3.5, 4.1)
        queue.push(queue.shift()!)
        const mid = trio[1]!, w1 = trio[rng() < 0.5 ? 0 : 2]!, w2 = trio.find((m) => m !== mid && m !== w1)!
        const back2 = rng() < 0.5, end = back2 ? w2 : mid
        give(mid, t)
        let stage = 0
        const releaseU = rnd(60, 67)
        const drive = (m: Man, now: number): void => {
          if (m !== mid) return
          if (stage === 0 && mid.x > 27 && pass(mid, w1, now)) stage = 1
          else if (stage === 1 && w1.x > 45 && has(w1) && pass(w1, end, now, 42)) stage = 2
        }
        trio.forEach((m, j) => {
          busy.add(m.id)
          const s = j === 1 ? (rng() < 0.5 ? -1 : 1) : Math.sign(lane[j]!)
          const home: Brain = via([[j === 1 ? 76 : 83, s * (j === 1 ? 22 : 27), 15], [58, s * (j === 1 ? 31 : 36.5), 17], [28, s * (j === 1 ? 32 : 37), 18]], () => { busy.delete(m.id); const place = queue.indexOf(k); return stand(place === 0 ? 11 : 4.5, place === 0 ? lane[j]! : lane[j]! * 0.72 + 7, undefined, 14) })
          const inz = j === 1 ? 0 : Math.sign(lane[j]!) * 12
          let gone = false
          brains.set(m.id, (q, now) => {
            drive(q, now)
            if (!gone && q === end && stage === 2 && now4(q, now) && has(q)) { shoot(q, now, 'wrist', true); gone = true }
            if (!gone && q === end && stage === 2 && q.x > releaseU && !(G && !plan.caught && now > G.at - 1.7 && now < G.at) && has(q)) { shoot(q, now, rng() < 0.55 ? 'wrist' : 'snap'); gone = true }
            if (!gone && q.x > (q === end ? 79 : 74)) gone = true
            if (gone) return home(q, now)
            return { x: Math.min(90, q.x + 16), z: q.x > 38 ? lane[j]! + (inz - lane[j]!) * clamp((q.x - 38) / 26, 0, 1) : lane[j]!, v: q.x < 20 ? 17 : 19.5, right: true }
          })
        })
        settle()
      }
    }
    // two lines on the blue line; they come in one from each side by turns
    const Q: Man[][] = [work.filter((_, i) => i % 2 === 0), work.filter((_, i) => i % 2 === 1)]
    const sideOf = [-1, 1] as const
    const slot = (i: number, s: number): [number, number] => [30 - 6.4 * i, s * (30 + (i % 2) * 1.6)]
    const settle = (): void => Q.forEach((q, a) => q.forEach((m, i) => { const [x, z] = slot(i, sideOf[a]!); brains.set(m.id, stand(x, z, () => (i === 0 ? { x: NET, z: 0 } : eye))) }))
    if (first) Q.forEach((q, a) => q.forEach((m, i) => { const [x, z] = slot(i, sideOf[a]!); m.x = x; m.z = z; m.yaw = m.head = Math.atan2(NET - x, -z); m.v = 0 }))
    // pucks lie by both lines
    for (const s of sideOf) for (let i = 0; i < 4; i++) pucks.push({ p: { legs: [{ t0: from - 30, kind: 'rest', x: rnd(25, 36), z: s * rnd(35, 37.5) }] }, owner: null, to: null })
    settle()
    let next = from + (first ? 0.3 : 2.8), a = rng() < 0.5 ? 0 : 1
    return (t) => {
      passers?.(t)
      const q = Q[a]!, m = q[0]
      if (!m || t < next || t > to - 0.8 || wait(t, 2.35)) return
      const s = sideOf[a]!, [x, z] = slot(0, s)
      if (Math.hypot(m.x - x, m.z - z) > 4) { a = 1 - a; next = t + 0.2; return }
      const other = Q[1 - a]!, giver = other[0]
      const giveGo = drill === 'horseshoe' && giver !== undefined && Math.hypot(giver.x - slot(0, -s)[0], giver.z - slot(0, -s)[1]) < 4
      if (giveGo) give(giver, t - 0.01); else give(m, t)
      next = t + rnd(2.1, 2.7)
      q.shift()
      let sent = !giveGo, gone = false
      const releaseU = rnd(57, 68), inZ = s * rnd(5, 13), wide = rng() < 0.3
      const tail: Brain = via([[80, -s * 19, 15], [66, -s * 35, 16], [36, -s * 38.5, 17]], (me) => {
        Q[1 - sideIx(s)]!.push(me)
        settle()
        return brains.get(me.id)!
      })
      const go: Brain = via(giveGo ? [[45, s * 17, 17], [56, s * (wide ? 4 : 9), 18], [96, inZ * 0.4, 18]] : [[44, s * (wide ? 28 : 22), 18], [58, inZ, 19], [96, inZ * 0.4, 18]], () => tail, { right: true })
      brains.set(m.id, (me, now) => {
        if (!sent && me.x > 40 && giver && pass(giver, me, now, 40)) sent = true
        if (!gone && now4(me, now) && has(me)) { shoot(me, now, rng() < 0.6 ? 'wrist' : 'snap', true); gone = true }
        if (!gone && me.x > releaseU && !(G && !plan.caught && now > G.at - 1.7 && now < G.at) && now > lastShot + 1.7 && has(me)) { shoot(me, now, rng() < 0.5 ? 'wrist' : rng() < 0.75 ? 'snap' : 'slap'); gone = true }
        if (!gone && me.x > 77) gone = true
        return gone ? tail(me, now) : go(me, now)
      })
      a = 1 - a
      settle()
    }
  }
  const sideIx = (s: number): 0 | 1 => (s < 0 ? 0 : 1)

  // ── run it ──
  const marks: Array<{ at: number; end: number; drill: Drill }> = []
  { let t = 0; for (const d of inp.drills) { marks.push({ at: t, end: t + d.secs, drill: d.drill }); t += d.secs } }
  let tick: (t: number) => void = () => {}
  let mark = -1
  const flip = inp.end
  const world = (x: number, z: number): { x: number; y: number } => ({ x: (flip * x) / 100, y: (flip * z) / 42.5 })
  const goalieTrack: Array<{ t: number; x: number; z: number; px: number; pz: number }> = []
  for (let k = -Math.round(pre / DT); k < n; k++) {
    const t = k * DT
    if (mark < 0 || (mark + 1 < marks.length && t >= marks[mark + 1]!.at - 1e-6)) {
      mark++
      tick = start(marks[mark]!.drill, mark === 0 ? -pre : t, marks[mark]!.end, mark === 0)
    }
    const due = pending.filter((p) => p.at <= t)
    pending = pending.filter((p) => p.at > t)
    for (const p of due) p.run(t)
    tick(t)
    step(men, (m) => brains.get(m.id)!(m, t))
    // his eyes: the man coming in with a puck nearest his net
    let near = Infinity, look = eye
    for (const p of pucks) {
      const m = p.owner ? by.get(p.owner) : undefined
      if (!m || m.x < 36 || m.v < 7) continue
      const d = Math.hypot(NET - m.x, m.z)
      if (d < near && m.x < 80) { near = d; look = blade(m) }
    }
    const f = 1 - Math.exp(-DT / 0.18)
    eye = { x: eye.x + (look.x - eye.x) * f, z: eye.z + (look.z - eye.z) * f }
    const ex = eye.x - NET, el = Math.hypot(ex, eye.z) || 1, out = 4.5
    const wx = Math.min(NET - 1.6, NET + (ex / el) * out), wz = clamp((eye.z / el) * out, -2.6, 2.6), gd = Math.hypot(wx - gx, wz - gz), gs = Math.min(1, (6 * DT) / (gd || 1))
    gx += (wx - gx) * gs; gz += (wz - gz) * gs
    if (k >= 0) {
      men.forEach((m, i) => { plan.x[i]![k] = flip * m.x; plan.z[i]![k] = flip * m.z; plan.yaw[i]![k] = m.yaw + (flip < 0 ? Math.PI : 0) })
      if (k % 2 === 0) goalieTrack.push({ t, x: gx, z: gz, px: eye.x, pz: eye.z })
    }
  }
  // (a puck still on its way when the last picture is over)
  for (const p of pending) p.run(p.at)

  for (const l of [...plan.x, ...plan.z]) soften(l)

  // ── onto the rink, and what the goalie's planner reads ──
  const leg = (l: PuckLeg): PuckLeg => l.kind === 'carry' ? l : l.kind === 'rest' || l.kind === 'held' ? { ...l, x: flip * l.x, z: flip * l.z } : { ...l, x: flip * l.x, z: flip * l.z, x1: flip * l.x1, z1: flip * l.z1 }
  plan.pucks = pucks.map((p) => ({ legs: p.p.legs.map(leg) }))
  plan.shots = plan.shots.map((s) => ({ ...s, x: flip * s.x, z: flip * s.z, tx: flip * s.tx, tz: flip * s.tz }))
  plan.passes = plan.passes.map((s) => ({ ...s, x: flip * s.x, z: flip * s.z, tx: flip * s.tx, tz: flip * s.tz }))
  const ev: Array<Record<string, unknown> & { playT: number }> = goalieTrack.map((g) => {
    const face = Math.atan2(flip * (g.pz - g.z), flip * (g.px - g.x))
    const me = { player: inp.goalie, pos: world(g.x, g.z), facing: face }
    return { type: 'frame', t: 0, period: 1, playT: g.t, home: [], away: [], homeGoalie: me, awayGoalie: me, puck: world(g.px, g.pz), puckCarrier: null }
  })
  for (const s of saves) {
    if (s.shot.t < 0.6) continue
    const from = world(s.from.x, s.from.z), target = world(s.shot.tx, s.shot.tz), base = { t: 0, period: 1 }
    if (s.at) {
      ev.push({ ...base, type: 'shot', playT: s.shot.t, shooter: s.shot.id, from, target, shotType: s.shot.type, spotZ: s.y, onTarget: true })
      ev.push({ ...base, type: 'save', playT: s.t, goalie: inp.goalie, rebound: !s.kept, pos: world(gx, gz), at: world(s.at.x, s.at.z), saveWith: s.how })
    } else ev.push({ ...base, type: 'missedShot', playT: s.shot.t, shooter: s.shot.id, from, target, result: s.y > 2 ? 'high' : 'wide', shotType: s.shot.type, speedMph: 66 })
  }
  ev.sort((a, b) => a.playT - b.playT)
  plan.stream = ev as unknown as GameStream
  return plan
}

/** A tenth of a second of give in a track: the last small shoves of two men in each other's way become a weight shift. */
export function soften(l: Float32Array, s = 0.13): void {
  const R = Math.ceil((3 * s) / DT), w = Array.from({ length: R + 1 }, (_, i) => Math.exp(-0.5 * ((i * DT) / s) ** 2)), src = l.slice()
  for (let k = 0; k < l.length; k++) {
    // (narrower toward both ends, so the ends stay where they are)
    const r = Math.min(R, k, l.length - 1 - k)
    let sum = src[k]! * w[0]!, tot = w[0]!
    for (let i = 1; i <= r; i++) { sum += (src[k - i]! + src[k + i]!) * w[i]!; tot += 2 * w[i]! }
    l[k] = sum / tot
  }
}

/** Where a puck is at `t` (rink ft, y = height), or the man who has it. */
export function puckAt(p: ShowPuck, t: number): { x: number; y: number; z: number; by: string | null; held?: string } | null {
  let l: PuckLeg | null = null
  for (const q of p.legs) if (q.t0 <= t) l = q; else break
  if (!l) return null
  if (l.kind === 'carry') return { x: 0, y: 0, z: 0, by: l.id }
  if (l.kind === 'held') return { x: l.x, y: l.y, z: l.z, by: null, held: l.id }
  if (l.kind === 'rest') return { x: l.x, y: 0, z: l.z, by: null }
  const u = clamp((t - l.t0) / Math.max(1e-3, l.t1 - l.t0), 0, 1), k = l.slow ? 1 - (1 - u) ** 2.2 : u
  // (a rebound drops to the ice at once and slides)
  const y = l.slow ? l.y0 * Math.max(0, 1 - (u / 0.28) ** 2) : l.y0 + (l.y1 - l.y0) * u
  return { x: l.x + (l.x1 - l.x) * k, y, z: l.z + (l.z1 - l.z) * k, by: null }
}
