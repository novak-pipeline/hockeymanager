/**
 * THE GOALIE'S NIGHT: everything one goalie does in a game, planned from the event stream before the first frame is drawn.
 *
 * footwork.ts turns the sim's path into holds and pushes; this file puts on top what the events ask for: the save with the
 * limb the sim stopped it with, at the point and the moment the sim says; the goal that goes through a hole he left; the
 * way back to his feet; the post when the puck is behind him; what he does between whistles. `at(t)` is a pure function.
 */
import { nominalGoal } from '@domain'
import type { GameStream, XY } from '@domain'
import { playAbsT } from '@domain'
import { GOALIE_REACT_S } from '../goalieReact'
import { normXtoWorld, normYtoWorld } from '../math'
import { planSteps, sample, smooth, standAt, mj, wrap, stepAt, type Stand, type Step, type Track } from './footwork'
import { ANKLE, blend, COVER, EASY, FLY, mirror, PADDLE, POKE, REST, SET, SHAPES, SLUMP, TRAP, STAND, WATCH, withPart, type Shape, type V } from './shapes'
import { styleOf, type Style } from './style'
import { clearHands } from './goalieRig'
import { cheerKeys, SHOOT_S, SHOOT_TURN, shotKeys } from './shoots'

export interface Night {
  style: Style
  track: Track
  steps: Step[]
  /** Hips, legs, trunk and head; hands and stick. In time order. */
  body: Key[]
  hands: Key[]
  /** The puck is his: in the glove from here to there. */
  holds: Array<{ seen: number; from: number; to: number }>
  /** What was planned, for the tools and the tests. */
  acts: Act[]
}
export interface Act { t: number; what: 'save' | 'goal' | 'miss' | 'poke' | 'seal' | 'life' | 'shot' | 'scored'; how: string; /** Where the puck met him, in his own frame. */ hit?: V }
/** A shape he has reached at `at`, on his way for `take` seconds. Null = his stance as his feet have it. */
interface Key { at: number; take: number; shape: Shape | null; /** On his feet as they are: the skates stay where his steps put them. */ up?: true }

const DT = 0.05
/**
 * How deep he crouches while the puck is live: all the way with it nearer than `near`, down to `least` of it from `far` on (ft from the middle of his
 * net), and all the way for a shot from `before` it leaves the blade to `after` (s). `down` and `up` = a whole crouch down, and up out of it (s).
 */
const CROUCH = { near: 28, far: 60, least: 0.2, before: 0.75, after: 1.2, down: 0.55, up: 1.5 } as const
/** He straightens up as the puck goes from `from` to `to` ft away (the far blue line), and looks round him now and then, once in `every` s at most. */
const FAR = { from: 72, to: 114, up: 1.6, down: 0.9, every: 7, turn: 1.05 } as const
/** On a dead puck he stands up, this much of the way, and is down in time for the faceoff (s before it). */
const DEAD = { tall: 0.8, before: 2.4 } as const
/** A goalie the coach pulls after a goal is on his way this long after it (s): the engine lets him stand 2.5 (agentSim.ts, stepGoalie). */
const HOOKED_S = 2.4
const NET = 89
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)
const draw = (t: number, salt: number): number => { const x = Math.sin(Math.round(t * 100) * 12.9898 + salt * 78.233) * 43758.5453; return x - Math.floor(x) }

interface Frames { t: number[]; gx: number[]; gz: number[]; yaw: number[]; px: number[]; pz: number[]; py: number[]; act: Array<string | undefined> }

function framesOf(stream: GameStream, side: 'home' | 'away'): Frames {
  const f: Frames = { t: [], gx: [], gz: [], yaw: [], px: [], pz: [], py: [], act: [] }
  for (const e of stream) {
    if (e.type !== 'frame' || e.shootout) continue
    const t = playAbsT(e), g = side === 'home' ? e.homeGoalie : e.awayGoalie
    if (f.t.length && t <= f.t[f.t.length - 1]! + 1e-4) continue
    const x = normXtoWorld(g.pos.x), z = normYtoWorld(g.pos.y), px = normXtoWorld(e.puck.x), pz = normYtoWorld(e.puck.y)
    f.t.push(t); f.gx.push(x); f.gz.push(z); f.px.push(px); f.pz.push(pz); f.py.push(e.puckZ ?? 0); f.act.push(g.act)
    f.yaw.push(g.facing !== undefined ? Math.atan2(Math.cos(g.facing), Math.sin(g.facing)) : Math.atan2(px - x, pz - z))
  }
  return f
}

/** Index of the last frame at or before `t`. */
function idx(f: Frames, t: number): number {
  let lo = 0, hi = f.t.length - 1
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (f.t[m]! <= t) lo = m; else hi = m - 1 }
  return lo
}
function lerpAt(f: Frames, a: number[], t: number): number {
  const i = idx(f, t), j = Math.min(i + 1, f.t.length - 1)
  if (i === j) return a[i]!
  return a[i]! + (a[j]! - a[i]!) * clamp((t - f.t[i]!) / (f.t[j]! - f.t[i]!), 0, 1)
}

/** `at` = where he goes to stand for it; `take` and `back` = how long he takes to come round and to turn back (s); `out` = a turn on top of that and back again in the middle of it. */
export interface AfterGoal { yaw: number; from: number; to: number; at?: { x: number; z: number }; take?: number; back?: number; out?: { yaw: number; from: number; take: number; to: number; back: number }; /** Round in a small loop instead of standing there. */ loop?: { out: number; side: number; from: number; secs: number } }

export interface NightInput {
  stream: GameStream
  side: 'home' | 'away'
  /** Who he is: his habits come from it (style.ts). */
  id?: string
  /** His ids (saves name the goalie). */
  mine: (id: string) => boolean
  /** Dead puck windows. */
  dead: ReadonlyArray<{ from: number; to: number }>
  /** After a goal against: how far he comes round on his skates (rad), and when, from the reaction chosen for it. */
  turnAfter?: (goalT: number, yaw: number, x: number, z: number) => AfterGoal | null
}

/** When either skate of his is off the ice he stands on, from the plan of his body: down, or half up. */
function lowOf(body: readonly Key[]): Array<{ from: number; to: number }> {
  const out: Array<{ from: number; to: number }> = []
  let from: number | null = null
  for (const k of body) {
    const low = k.shape !== null && Math.min(k.shape.L.flat, k.shape.R.flat) < 0.5, at = k.at - k.take / 2
    if (low) from ??= at
    else if (from !== null) { out.push({ from, to: at }); from = null }
  }
  if (from !== null) out.push({ from, to: Infinity })
  return out
}

/** `low` = when he is down, known from a first plan: his feet are planned again with it (footwork.ts). */
export function planNight(inp: NightInput, low?: ReadonlyArray<{ from: number; to: number }>): Night {
  const { stream, side, mine, dead } = inp
  const style = styleOf(inp.id ?? side)
  // (his own dice: the two of them never do the same thing at the same whistle)
  const hash = (t: number, k: number): number => draw(t, k + style.salt)
  const f = framesOf(stream, side)
  const end = f.t.length ? f.t[f.t.length - 1]! : 0
  const n = Math.max(2, Math.floor(end / DT) + 2)
  const tr: Track = { dt: DT, n, x: new Float32Array(n), z: new Float32Array(n), yaw: new Float32Array(n), ready: new Float32Array(n), deep: new Float32Array(n), tall: new Float32Array(n) }
  const deadAt = (t: number): { from: number; to: number } | null => { let lo = 0, hi = dead.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1, d = dead[m]!; if (t < d.from) hi = m - 1; else if (t >= d.to) lo = m + 1; else return d } return null }

  // his path, and how much the play asks of him
  // (the shots at his end: he is down in his crouch before one leaves the blade)
  const shots = stream.flatMap((e) => (e.type === 'shot' ? [{ t: playAbsT(e), x: normXtoWorld(e.from.x) }] : []))
  let turned = 0, nextShot = 0
  for (let i = 0; i < n; i++) {
    const t = Math.min(end, i * DT)
    tr.x[i] = lerpAt(f, f.gx, t); tr.z[i] = lerpAt(f, f.gz, t)
    const k = idx(f, t), j = Math.min(k + 1, f.t.length - 1)
    const jump = Math.abs(f.gx[j]! - f.gx[k]!) > 25
    if (jump) { tr.x[i] = f.gx[k]!; tr.z[i] = f.gz[k]! }
    const y = f.yaw[k]! + (jump || j === k ? 0 : wrap(f.yaw[j]! - f.yaw[k]!) * clamp((t - f.t[k]!) / (f.t[j]! - f.t[k]!), 0, 1))
    turned = i ? turned + wrap(y - turned) : y
    tr.yaw[i] = turned
    const e = Math.sign(tr.x[i]!) || 1, d = Math.hypot(lerpAt(f, f.px, t) - e * NET, lerpAt(f, f.pz, t)), D = deadAt(t)
    const soon = lerpAt(f, f.px, Math.min(end, t + 0.8)), coming = Math.hypot(soon - e * NET, lerpAt(f, f.pz, Math.min(end, t + 0.8))) < d - 8
    const want = D && t > D.from + 0.7 && t < D.to - 1.4 ? 0 : d < 72 || (coming && d < 110) ? 1 : 0
    const was = i ? tr.ready[i - 1]! : want
    tr.ready[i] = was + clamp(want - was, -DT / 0.9, DT / 0.45)
    while (nextShot < shots.length && shots[nextShot]!.t + CROUCH.after < t) nextShot++
    let shot = false
    for (let q = nextShot; q < shots.length && shots[q]!.t - CROUCH.before <= t; q++) if (shots[q]!.x * e > 0) shot = true
    const low = want * (shot ? 1 : 1 - (1 - CROUCH.least) * smooth((d - CROUCH.near) / (CROUCH.far - CROUCH.near))), deep = i ? tr.deep![i - 1]! : low
    tr.deep![i] = deep + clamp(low - deep, -DT / CROUCH.up, DT / CROUCH.down)
    const far = D ? (t > D.from + 0.7 && t < D.to - DEAD.before ? DEAD.tall : 0) : shot || coming ? 0 : smooth((d - FAR.from) / (FAR.to - FAR.from)), tall = i ? tr.tall![i - 1]! : far
    tr.tall![i] = tall + clamp(far - tall, -DT / FAR.down, DT / FAR.up)
  }
  // (it starts and stops softly: twice the mean of the fifth of a second round it)
  for (const q of [tr.deep!, tr.tall!]) for (let k = 0; k < 2; k++) { const was = q.slice(); for (let i = 2; i < n - 2; i++) q[i] = (was[i - 2]! + was[i - 1]! + was[i]! + was[i + 1]! + was[i + 2]!) / 5 }
  const goals = stream.flatMap((e) => (e.type === 'goal' && !nominalGoal(e) && !mine(e.scorer as string) && against(e.pos, e, f, tr) ? [e] : []))
  const after = new Map<object, AfterGoal>()
  for (const g of goals) {
    const t = playAbsT(g), i0 = Math.min(n - 1, Math.floor((t + 1.2) / DT)), turn = inp.turnAfter?.(t, tr.yaw[i0]!, tr.x[i0]!, tr.z[i0]!)
    if (!turn) continue
    after.set(g, turn)
    if (turn.at) (tr.exact ??= []).push({ from: t + turn.from, to: t + Math.max(turn.from + (turn.take ?? 1.6) + 0.6, turn.out ? turn.out.to + turn.out.back + 0.3 : 0) })
    const take = turn.take ?? 1.6, back = turn.back ?? 1.4, o = turn.out
    for (let i = i0; i < n && i * DT < t + turn.to + back; i++) { const s = i * DT - t; tr.yaw[i]! += turn.yaw * smooth((s - turn.from) / take) * (1 - smooth((s - turn.to) / back)) + (o ? o.yaw * smooth((s - o.from) / o.take) * (1 - smooth((s - o.to) / o.back)) : 0) }
  }

  // he shoots at their empty net: his side to it, and out of that with the shot
  const him = new Set(stream.flatMap((e) => (e.type === 'frame' && !e.shootout ? [(side === 'home' ? e.homeGoalie : e.awayGoalie).player as string] : [])))
  const own = stream.flatMap((e) => ((e.type === 'shot' || e.type === 'missedShot') && him.has(e.shooter as string) ? [{ t: playAbsT(e), to: { x: normXtoWorld(e.target.x), z: normYtoWorld(e.target.y) } }] : []))
  for (const q of own) for (let i = Math.max(0, Math.floor((q.t + SHOOT_TURN.from) / DT)); i < n && i * DT < q.t + SHOOT_TURN.out + SHOOT_TURN.back; i++) {
    const s = i * DT - q.t, k = smooth((s - SHOOT_TURN.from) / SHOOT_TURN.take) * (1 - smooth((s - SHOOT_TURN.out) / SHOOT_TURN.back))
    tr.yaw[i]! += (wrap(Math.atan2(q.to.x - tr.x[i]!, q.to.z - tr.z[i]!) - tr.yaw[i]!) + SHOOT_TURN.by) * k
  }

  // (the coach has seen enough: he is told in this stoppage, and skates off instead of staying at his net)
  const told = stream.flatMap((e) => (e.type === 'tacticChange' && e.what === 'goalie' && e.side === side ? [playAbsT(e)] : []))
  // beaten, he stays where he is until he is back on his feet and it is over: the sim already has him on the post after the puck in his net
  for (const g of goals) {
    const t = playAbsT(g), D = deadAt(t + 0.05), i0 = Math.min(n - 1, Math.floor((t + 0.3) / DT)), off = D !== null && told.some((q) => q >= t && q <= D.to), to = off ? t + HOOKED_S : Math.min(D ? D.to - 2.5 : t + 9.8, t + (inp.turnAfter ? GOALIE_REACT_S.out[1] : 9.8))
    const x0 = tr.x[i0]!, z0 = tr.z[i0]!, a = after.get(g)
    for (let i = i0; i < n && i * DT < to; i++) {
      const k = a?.at ? smooth((i * DT - t - a.from) / (a.take ?? 1.6)) : 0
      tr.x[i] = x0 + ((a?.at?.x ?? x0) - x0) * k; tr.z[i] = z0 + ((a?.at?.z ?? z0) - z0) * k
      const l = a?.loop, u = l ? mj((i * DT - t - l.from) / l.secs) : 0
      if (l && u > 0 && u < 1) { tr.x[i]! -= Math.sign(x0) * l.out * (0.5 - 0.5 * Math.cos(2 * Math.PI * u)); tr.z[i]! += (z0 >= 0 ? -1 : 1) * l.side * Math.sin(2 * Math.PI * u) }
    }
  }

  const acts: Act[] = []
  const life = planLife(style, tr, dead, goals.map((g) => playAbsT(g)), end)
  const steps = planSteps(tr, low)
  const night: Night = { style, track: tr, steps, body: [], hands: [], holds: [], acts }
  const puckAt = (t: number): V => [lerpAt(f, f.px, t), lerpAt(f, f.py, t), lerpAt(f, f.pz, t)]
  const near = (t: number): number => { const p = puckAt(t), e = Math.sign(sample(tr.x, tr, t)) || 1; return Math.hypot(p[0] - e * NET, p[2]) }

  // what the events ask of him, in order
  type Job = { t: number; run: () => void }
  const jobs: Job[] = []
  let shot: { t: number; z: number; from: XY } | null = null
  let last = ''
  /** One of several ways, never the one he used last time. */
  const pick = (t: number, ways: string[]): string => {
    const w = ways.length > 1 ? ways.filter((x) => x !== last) : ways, k = w.map((x) => style.fav[x] ?? 1)
    let u = hash(t, 3) * k.reduce((a, b) => a + b, 0), i = 0
    while (i < w.length - 1 && (u -= k[i]!) > 0) i++
    last = w[i] ?? ways[0]!
    return last
  }
  let lastHand = ''
  /** The same for what the glove does with it. */
  const pick2 = (t: number, fav: string, ways: string[]): string => { const w = ways.filter((x) => x !== lastHand), u = hash(t, 33); lastHand = fav !== lastHand && u < 0.5 ? fav : w[Math.floor(hash(t, 34) * w.length)]!; return lastHand }
  let saved = -9
  /** The last time he stacked the pads, and which way. */
  let lay: { t: number; body: Shape } | null = null

  const local = (t: number, x: number, y: number, z: number): V => toLocal(standAt(steps, tr, t), x, y, z)
  const put = (list: Key[], at: number, take: number, shape: Shape | null, up?: true): void => {
    const from = at - take
    let cut = false
    while (list.length && list[list.length - 1]!.at > from + 1e-3) { const k = list[list.length - 1]!; cut = true; if (k.at - k.take >= from) { list.pop(); cut = false } else break }
    if (cut) {
      // he was on his way to something else: from wherever that had got him
      const now = shapeAt(night, from, standAt(steps, tr, from))
      // (that move is kept as far as it got: without it he waits, and is there all at once)
      const k = list.pop()!
      list.push({ at: from, take: Math.max(1e-3, from - (k.at - k.take)), shape: now })
    }
    list.push({ at, take, shape: shape && (up ? shape : clearHands(shape)), ...(up ? { up } : {}) })
  }
  const both = (at: number, take: number, shape: Shape | null, up?: true): void => { put(night.body, at, take, shape, up); put(night.hands, at, take, shape, up) }

  /** Back to his feet once nothing more is coming: one knee up, then the other. */
  const getUp = (from: number, soonest: number): void => {
    let t = from + soonest
    const quiet = (q: number): boolean => { for (let s = 0; s <= 0.9; s += 0.15) if (near(Math.min(end, q + s)) < 13 && !deadAt(q + s)) return false; return true }
    while (t < from + 2.6 && t < end && !quiet(t)) t += 0.1
    // while he waits down there he follows it on his knees: a push of one skate, a slide on both pads
    for (let k = Math.max(0, stepAt(steps, from) + 1); k < steps.length && steps[k]!.a < t; k++) {
      const s = steps[k]!
      if (s.d < 0.6 || s.kind === 'jump') continue
      put(night.body, s.a + 0.14, 0.14, s.side > 0 ? SHAPES.SLIDE_L! : SHAPES.SLIDE_R!)
      put(night.body, Math.max(s.b, s.a + 0.34), 0.2, FLY)
    }
    // the skate away from the puck comes up first: that is the one he pushes with
    const p = local(t, ...puckAt(Math.min(end, t + 0.3)))
    put(night.body, t + 0.27, 0.27, p[0] > 0 ? SHAPES.KNEE_R! : SHAPES.KNEE_L!)
    put(night.body, t + 0.6, 0.3, null)
    put(night.hands, t + 0.5, 0.45, null)
  }

  /** The body for a puck at `hit` (his frame), `how` = the way chosen. */
  const bodyFor = (how: string, hit: V, reach: number): Shape => {
    const L = hit[0] >= 0, x = Math.abs(hit[0]) * reach
    const sideOf = (s: Shape): Shape => (L ? s : mirror(s))
    switch (how) {
      case 'stand': return withPart(SET, { hip: [clamp(hit[0] * 0.3, -0.5, 0.5), 2.42, -0.4], back: [0.28, 0, clamp(hit[0] * 0.1, -0.2, 0.2)] })
      case 'half': return sideOf(SHAPES.HALF_L!)
      case 'pad': return sideOf(x < 1.75 ? blend(FLY, SHAPES.KICK_L!, smooth((x - 0.7) / 1.05)) : blend(SHAPES.KICK_L!, SHAPES.SPLIT_L!, smooth((x - 1.75) / 0.9)))
      case 'split': return sideOf(SHAPES.SPLIT_L!)
      // the toe goes to it with his weight over the other knee
      case 'padlow': return sideOf(withPart(SHAPES.KICK_L!, { hip: [-0.05, 1.6, -0.1], L: { a: [Math.min(2.4, x + 1.1), 0.46, 0.45], k: [1.2, 0.8, 1.6] } }))
      case 'slide': return sideOf(blend(FLY, SHAPES.SLIDE_L!, 0.75))
      case 'toe': return sideOf(withPart(SHAPES.TOE_L!, { L: { a: [clamp(x + 0.35, 1.5, 2.6), 0.62, 0.6] } }))
      case 'paddle': return withPart(PADDLE, { hip: [clamp(hit[0] * 0.25, -0.35, 0.35), 1.45, -0.85] })
      case 'stack': return sideOf(SHAPES.STACK_L!)
      case 'open': return withPart(FLY, { hip: [0, 1.95, -0.1], L: { a: [1.75, 0.5, -0.1], k: [1.35, 0.7, 1.5] }, R: { a: [-1.75, 0.5, -0.1], k: [-1.35, 0.7, 1.5] }, block: { p: [-1.45, 1.9, 0.8] }, heel: [-1.5, 0.02, 1.8] })
      default: return FLY
    }
  }
  /** The hands that go with it: the one that makes the save at the puck, the other where it belongs. */
  const handsFor = (body: Shape, with_: string, hit: V, t: number): Shape => {
    const z = clamp(hit[2], 0.35, 1.75), y = Math.max(0.3, hit[1]), s = body
    // (the glove opens to where the puck comes from; low ones he turns it over)
    if (with_ === 'glove') return withPart(s, { glove: { p: [hit[0], y, z], c: 1, n: [clamp(-hit[0] * 0.12, -0.3, 0.2), y < 1 ? 0.35 : -0.05, 1], g: y < 1.1 ? [0.75, -0.35, 0.4] : [0.45 + 0.2 * hash(t, 5), 0.75, 0.3] } })
    if (with_ === 'blocker') return withPart(s, { block: { p: [hit[0], y, z], c: 1, n: [clamp(-0.6 + 0.25 * hash(t, 6), -0.6, -0.3), 0.05, 1] }, heel: [hit[0] + 0.35, 0.02, 2.1], ice: y > 2.6 ? 0.25 : 0.8 })
    if (with_ === 'stick') return withPart(s, { heel: [hit[0] - 0.35, 0.02, clamp(hit[2] + 0.6, 1.3, 2.4)], block: { p: [clamp(hit[0] - 0.75, -1.4, -0.35), s.block.p[1] - 0.15, 1.05] } })
    if (with_ === 'chest') {
      // (his arms fold in front of his belly, wherever that is: standing it is higher than on his knees)
      const up = s.hip[1] - FLY.hip[1], T = withPart(s, TRAP), lift = (p: V): V => [p[0], p[1] + up, p[2]]
      return { ...T, glove: { ...T.glove, p: lift(T.glove.p) }, block: { ...T.block, p: lift(T.block.p) } }
    }
    return s
  }

  for (const e of stream) {
    if (e.type === 'shot') { shot = { t: playAbsT(e) + (e.tipAfterS ?? 0), z: e.spotZ ?? 0.6, from: e.from }; continue }
    if (e.type === 'save' && mine(e.goalie as string)) {
      const t = playAbsT(e), s = shot, at = e.at ?? e.pos
      jobs.push({ t, run: () => {
        const flight = s && t - s.t < 3 ? t - s.t : 0.4
        const with_ = e.saveWith ?? 'pad', y = with_ === 'pad' || with_ === 'stick' ? Math.min(s?.z ?? 0.3, 1.1) : Math.max(s?.z ?? 1.5, with_ === 'chest' ? 1.6 : 0.4)
        const hit = local(t, normXtoWorld(at.x), y, normYtoWorld(at.y)), again = t - saved < 2.2
        saved = t
        const wide = Math.abs(hit[0]), slid = (e.across ?? 0) >= 3
        // (feet first, both pads stacked: nearly never, and only when he is late going a long way across)
        const stack = with_ === 'pad' && (slid || again) && wide > 1.2 && hash(t, 31) < 0.05 + 0.13 * style.old
        const ways = stack ? ['stack'] : again && y < 1.2 && with_ !== 'glove' ? (wide > 1.6 ? ['split', 'toe', 'paddle'] : ['paddle', 'toe', 'fly'])
          : with_ === 'pad' ? (wide > 1.8 ? ['pad', 'split', 'toe'] : wide > 0.8 ? ['pad', 'half', 'padlow', 'toe'] : ['fly', 'half', 'padlow'])
          : with_ === 'stick' ? ['fly', 'stand', 'half', 'paddle']
            : with_ === 'chest' ? (y > 2.4 ? ['stand', 'half', 'fly'] : ['fly', 'half'])
              : y > 2.2 ? ['stand', 'half', 'fly'] : ['fly', 'half', 'pad']
        const how = slid && !stack && with_ !== 'pad' ? pick(t, ['slide', 'fly', 'half']) : pick(t, ways)
        const flat = bodyFor(how, hit, 1), q = Math.sign(hit[0]) || 1
        // (the second one of a scramble he throws himself at: hips and shoulders go with the leg)
        const body = again && !stack && how !== 'stand' ? withPart(flat, { hip: [flat.hip[0] + q * 0.32, flat.hip[1] - 0.12, flat.hip[2]], back: [flat.back[0] + 0.12, flat.back[1] + q * 0.12, flat.back[2] + q * 0.24] }) : flat
        // he reads it off the blade, and is down before it gets there; on one from close in he is already on the way
        const drop = clamp(flight - 0.06, 0.16, how === 'stand' ? 0.3 : 0.27)
        put(night.body, t - 0.015, drop, body)
        if (stack) lay = { t, body }
        const own = how === 'paddle' || how === 'stack', hands = own && with_ === 'pad' ? body : handsFor(body, with_, hit, t)
        put(night.hands, t - 0.005, clamp(flight - 0.1, 0.14, 0.24), hands)
        const after = with_ === 'glove' ? pick2(t, style.glove, ['snatch', 'show', 'sweep', 'tuck']) : ''
        acts.push({ t, what: 'save', how: `${with_}:${how}${after && `:${after}`}`, hit })
        const D = dead.find((d) => d.from >= t - 0.05 && d.from < t + 1.2)
        const kept = !e.rebound && (with_ === 'glove' || with_ === 'chest' || !!D)
        if (kept && with_ === 'glove') {
          // it is in the glove: the hand gives with it, then he shows it and brings it in
          const g = hands.glove.p, B = body.hip[1]
          // the arm goes on the way it was going: snatched up and back, shown out to the side, swept across him, or just taken in
          const on: V = after === 'snatch' ? [g[0] + 0.3, g[1] + 0.75, g[2] - 0.55] : after === 'show' ? [g[0] + 0.45, g[1] + 0.3, g[2] - 0.3] : after === 'sweep' ? [g[0] - 0.75, Math.max(0.7, g[1] - 0.55), g[2] + 0.2] : [g[0] * 0.98, g[1] - 0.05, g[2] - 0.35]
          put(night.hands, t + 0.17, 0.15, withPart(hands, { glove: { p: on, c: 0.6, g: after === 'snatch' ? [0.1, 0.9, -0.1] : hands.glove.g } }))
          if (after === 'show') put(night.hands, t + 0.62, 0.3, withPart(body, { glove: { p: [1.75, B + 1.6, 0.55], c: 0.3, g: [0.35, 0.9, 0.1], n: [0, 0, 1] } }))
          if (after === 'snatch') put(night.hands, t + 0.5, 0.28, withPart(body, { glove: { p: [1.7, B + 1.0, 0.35], c: 0.3, g: [0.5, 0.7, 0.3], n: [-0.2, 0, 1] } }))
          put(night.hands, t + (after === 'show' ? 1.25 : after === 'snatch' ? 1.0 : 0.75), 0.42, withPart(body, { glove: { p: [0.75, body.hip[1] + 0.55, 0.95], c: 0, g: [-0.5, 0.5, 0.5], n: [-0.6, 0.1, 0.6] } }))
        } else if (kept && with_ === 'chest') {
          // it drops in front of him and he folds over it, both arms round it
          if (how !== 'stand' || hash(t, 14) < 0.5) {
            const fold = withPart(COVER, { look: [0, 0.6], glove: { p: [0.25, 1.3, 1.35], g: [-0.7, -0.4, 0.5], n: [0, -0.6, -0.6] }, block: { p: [-0.55, 1.35, 1.5] }, heel: [1.2, 0.14, 2.9] })
            put(night.body, t + 0.62, 0.42, fold); put(night.hands, t + 0.55, 0.36, fold)
            getUp(t, 1.7 + hash(t, 9))
            night.holds.push({ seen: t, from: t + 0.5, to: D ? Math.min(D.to - 3, t + 6) : t + 1.5 })
            return
          }
        } else if (kept) {
          // loose under him: the glove comes down on it and he folds over the top
          const p = local(t + 0.45, ...puckAt(Math.min(end, t + 0.45)))
          const over = withPart(COVER, { glove: { p: [clamp(p[0], -0.9, 1.5), 0.42, clamp(p[2], 1.6, 2.1)] } })
          put(night.body, t + 0.48, 0.34, over); put(night.hands, t + 0.42, 0.3, over)
        } else if (!kept && (with_ === 'blocker' || with_ === 'glove')) {
          // the hand follows the rebound out to the side
          const o = with_ === 'glove' ? withPart(hands, { glove: { p: [hands.glove.p[0] + 0.25, hands.glove.p[1] - 0.2, hands.glove.p[2] + 0.2] } }) : withPart(hands, { block: { p: [hands.block.p[0] - 0.5, hands.block.p[1] + 0.05, hands.block.p[2] + 0.15], n: [-0.95, 0, 0.45] } })
          put(night.hands, t + 0.16, 0.15, o)
          put(night.hands, t + 0.45, 0.28, how === 'stand' ? null : FLY)
        } else if (!kept) put(night.hands, t + (stack ? 1.4 : 0.4), stack ? 0.5 : 0.3, how === 'stand' ? null : FLY)
        if (kept) night.holds.push({ seen: t, from: with_ === 'glove' ? t : t + 0.46, to: D ? Math.min(D.to - 3, t + 6) : t + 1.5 })
        if (how === 'stand') { both(t + (kept ? 1.6 : 0.5), 0.35, null); return }
        if (!kept && how !== 'fly') put(night.body, t + (stack ? 1.45 : 0.5), stack ? 0.6 : 0.32, FLY)
        getUp(t, kept ? 1.5 + hash(t, 9) : stack ? 1.55 : 0.55)
      } })
    } else if (e.type === 'goal' && goals.includes(e)) {
      const t = playAbsT(e), s = shot
      if (e.beat?.how === 'emptyNet') continue
      jobs.push({ t, run: () => {
        const flight = s && t - s.t < 3 ? t - s.t : 0.4, st = standAt(steps, tr, t)
        const E = Math.sign(st.x) || 1, spot = e.spot ?? 'lowGlove', z = e.spotZ ?? s?.z ?? 0.5
        // where the shot went by him: on the line from the shooter to where it crossed the goal line
        const gy = normYtoWorld(e.beat?.y ?? e.pos.y), sx = s ? normXtoWorld(s.from.x) : E * 60, sz = s ? normYtoWorld(s.from.y) : 0
        const u = clamp((st.x + -E * 0.8 - sx) / (E * NET - sx || 1), 0, 1)
        const by = toLocal(st, st.x - E * 0.8, z, sz + (gy - sz) * u)
        const how = e.beat?.how, wrong = how === 'deked'
        // he goes for it and does not get there: the hole is the one it went through
        const miss: V = [wrong ? -by[0] * 0.7 : by[0] - Math.sign(by[0]) * 0.75, z > 1.6 ? z - 0.55 : z, clamp(by[2], 0.5, 1.3)]
        const five = String(spot).startsWith('five') || Math.abs(by[0]) < 0.55
        const way = five ? 'open' : how === 'downAndOut' ? 'pad' : z > 1.6 ? pick(t, ['fly', 'half', 'stand']) : t - saved < 2.2 ? pick(t, ['split', 'toe', 'paddle']) : pick(t, ['pad', 'split', 'toe'])
        // (still on his side with the pads stacked, he cannot be anywhere else in time)
        const down = lay && t - lay.t < 1.3 ? lay.body : null
        // (and he never started to get up)
        if (down) both(lay!.t + 0.3, 0.2, down)
        const body = down ?? bodyFor(way, five ? by : miss, 0.78)
        const late = how === 'screened' ? 0.1 : 0.04
        put(night.body, t + late, clamp(flight, 0.2, 0.3), body)
        put(night.hands, t + late, clamp(flight - 0.05, 0.16, 0.26), five || down ? body : handsFor(body, z > 1.2 ? (by[0] >= 0 ? 'glove' : 'blocker') : 'pad', miss, t))
        acts.push({ t, what: 'goal', how: `${how ?? ''}:${way}`, hit: by })
        // it is in: he looks round at it over the shoulder it went by, his head goes down, and he takes his time getting up
        const o = Math.sign(by[0]) || 1, up = way === 'stand' && !down
        const behind = withPart(up ? EASY : FLY, { look: [o * 1.35, 0.3], eyes: 0, back: [0.28, o * 0.55, o * 0.08], hipR: [0.12, o * 0.2, 0], ...(up ? {} : { hip: [0, 1.5, -0.12] }) })
        both(t + (down ? 1.1 : 0.72), down ? 0.7 : 0.4, behind)
        if (up) { both(t + 1.9, 0.6, withPart(EASY, { back: [0.42, 0, 0], look: [0, 0.55], eyes: 0 })); both(t + 9.6, 1, null); return }
        if (!down && hash(t, 12) < 0.65) both(t + 1.55, 0.5, SLUMP)
        const rise = t + 2.1 + 0.5 * hash(t, 13)
        put(night.body, rise, 0.5, withPart(o > 0 ? SHAPES.KNEE_R! : SHAPES.KNEE_L!, { back: [0.5, 0, 0], look: [0, 0.5], eyes: 0 }))
        both(rise + 0.65, 0.6, withPart(EASY, { back: [0.36, 0, 0], look: [0, 0.4], eyes: 0 }))
        both(t + 9.6, 1, null)
      } })
    } else if (e.type === 'deke' && !e.success && e.on !== undefined && mine(e.on as string)) {
      // he has read the move: the stick shoots out at the puck as it comes within reach, and the man has to take it wide
      // (the sim leaves the puck with him, so the blade comes up short of it)
      const t0 = playAbsT(e)
      let t = t0 + 0.1
      while (t < t0 + 1.1 && !(near(t) < 14 && Math.hypot(puckAt(t)[0] - sample(tr.x, tr, t), puckAt(t)[2] - sample(tr.z, tr, t)) < 6.8)) t += 0.05
      if (t >= t0 + 1.1) continue
      jobs.push({ t, run: () => {
        const p = local(t, ...puckAt(t)), x = clamp(p[0], -2.2, 1.6)
        if (p[2] < 2.4 || t - saved < 0.5) return
        acts.push({ t, what: 'poke', how: 'jab', hit: p })
        both(t + 0.02, 0.18, withPart(POKE, { heel: [x - 0.3, 0.02, clamp(p[2] - 1.6, 2.6, 4.6)], block: { p: [clamp(x * 0.55 - 0.45, -1.4, 0.3), 1.4, 1.95] } }))
        both(t + 0.5, 0.35, null)
      } })
    } else if (e.type === 'missedShot') {
      const t0 = playAbsT(e) + (e.tipAfterS ?? 0), i = Math.min(n - 1, Math.floor(t0 / DT))
      if (Math.sign(e.target.x) !== Math.sign(tr.x[i]!) || Math.abs(tr.x[i]!) < 60) continue
      const sx = normXtoWorld(e.from.x), sz = normYtoWorld(e.from.y), d = Math.hypot(tr.x[i]! - sx, tr.z[i]! - sz)
      if (d > 60) continue
      const t = t0 + d / ((e.speedMph ?? 75) * 1.35)
      jobs.push({ t, run: () => {
        const hit = local(t, sample(tr.x, tr, t), e.result === 'high' || e.iron === 'crossbar' ? 3.4 : 0.8, sz + (normYtoWorld(e.target.y) - sz) * 0.95)
        const how = pick(t, d < 35 ? ['fly', 'half', 'pad'] : ['fly', 'stand'])
        const body = bodyFor(how, [clamp(hit[0], -1.6, 1.6), hit[1], hit[2]], 0.8)
        put(night.body, t, 0.27, body); put(night.hands, t, 0.22, hit[1] > 2 ? handsFor(body, hit[0] >= 0 ? 'glove' : 'blocker', [clamp(hit[0], -1.9, 1.9), 2.7, 0.9], t) : body)
        acts.push({ t, what: 'miss', how, hit })
        if (how === 'stand') both(t + 0.55, 0.35, null)
        else getUp(t, 0.35)
      } })
    }
  }
  // his own shot down the ice, and his own goal
  for (const q of own) jobs.push({ t: q.t + SHOOT_S.hands - 0.36, run: () => {
    acts.push({ t: q.t, what: 'shot', how: 'length of the ice', hit: local(q.t, ...puckAt(q.t)) })
    // (it lies where he shoots it from until then)
    const lies = puckAt(q.t)
    const aim = (s: number): V => { const a = local(q.t + s, q.to.x, 0, q.to.z); return a }
    for (const k of shotKeys((s) => local(q.t + s, lies[0], 0, lies[2]), aim)) both(q.t + k.at, k.take, k.shape, true)
    both(q.t + SHOOT_S.done, 0.6, null)
  } })
  for (const e of stream) if (e.type === 'goal' && !nominalGoal(e) && him.has(e.scorer as string)) {
    const t = playAbsT(e)
    jobs.push({ t, run: () => { acts.push({ t, what: 'scored', how: '' }); for (const k of cheerKeys()) both(t + k.at, k.take, k.shape, true) } })
  }
  for (let was = false, k = 0; k < f.act.length; k++) {
    const on = f.act[k] === 'poke', t = f.t[k]!
    if (on && !was && !own.some((q) => t > q.t - 0.6 && t < q.t + 0.6)) jobs.push({ t, run: () => {
      const p = local(t, ...puckAt(t)), x = clamp(p[0], -2.2, 1.6), shape = withPart(POKE, { heel: [x - 0.3, 0.02, clamp(p[2], 2.6, 4.6)], block: { p: [clamp(x * 0.55 - 0.45, -1.4, 0.3), 1.4, 1.95] } })
      const gx = sample(tr.x, tr, t), out = Math.hypot(Math.abs(gx) - NET, sample(tr.z, tr, t)) > 6.5 || p[2] < 1.2 // (a puck beside or behind him is not one to lunge at)
      acts.push({ t, what: 'poke', how: out ? 'stop' : 'poke', hit: p })
      // (out of his net he only has to put the blade in its way, standing up)
      if (out) { both(t + 0.02, 0.25, withPart(EASY, { back: [0.42, 0, 0], heel: [clamp(p[0] - 0.3, -1.9, 1.2), 0.02, clamp(p[2], 1.7, 3)], block: { p: [clamp(p[0] * 0.4 - 0.7, -1.4, 0.2), 1.95, 1.15] } })); both(t + 0.75, 0.35, null); return }
      both(t + 0.02, 0.17, shape)
      both(t + 0.5, 0.35, null)
    } })
    was = on
  }
  jobs.push(...sealJobs(tr, f, deadAt, (from, to, L) => {
    const s = L ? SHAPES.SEAL_L! : SHAPES.SEAL_R!
    acts.push({ t: from, what: 'seal', how: L ? 'left' : 'right' })
    both(from + 0.28, 0.28, s)
    put(night.body, to + 0.26, 0.26, L ? SHAPES.KNEE_R! : SHAPES.KNEE_L!)
    both(to + 0.56, 0.3, null)
  }))
  for (const l of life) jobs.push({ t: l.from, run: () => {
    acts.push({ t: l.from, what: 'life', how: l.what })
    for (const k of l.keys) both(l.from + k.at, k.take, k.shape)
  } })
  jobs.sort((a, b) => a.t - b.t)
  for (const j of jobs) j.run()
  return low ? night : planNight(inp, lowOf(night.body))
}

/** Is this goal in the net he stands in? */
function against(pos: XY, e: { beat?: unknown }, f: Frames, tr: Track): boolean {
  const t = playAbsT(e as never), x = sample(tr.x, tr, t)
  return Math.sign(pos.x) === Math.sign(x) && Math.abs(x) > 60 && f.t.length > 0
}

/** The puck low beside or behind his net with him on the post: down on it, pad on the goal line. */
function sealJobs(tr: Track, f: Frames, deadAt: (t: number) => unknown, seal: (from: number, to: number, left: boolean) => void): Array<{ t: number; run: () => void }> {
  const out: Array<{ t: number; run: () => void }> = []
  let on: { from: number; left: boolean; off: number } | null = null
  const close = (to: number): void => { if (on && to - on.from > 0.55) { const o = on; out.push({ t: o.from, run: () => seal(o.from, to, o.left) }) } on = null }
  for (let t = 0; t < (tr.n - 1) * DT; t += 0.1) {
    const x = sample(tr.x, tr, t), z = sample(tr.z, tr, t), E = Math.sign(x) || 1, px = lerpAt(f, f.px, t) * E, pz = lerpAt(f, f.pz, t)
    const s = Math.sign(pz) || 1, left = -s * Math.sin(sample(tr.yaw, tr, t)) > 0
    const post = Math.abs(x) > 86.3 && z * s > 1.1 && z * s < 3.4
    const want = !deadAt(t) && post && px > 85.5 && Math.hypot(px - NET, pz) < 15
    if (want && !on) on = { from: t, left, off: 0 }
    else if (on) {
      if (want && left !== on.left) { close(t); on = { from: t, left, off: 0 } }
      else if (want) on.off = 0
      else if ((on.off += 0.1) > 0.3) close(t - 0.3)
    }
  }
  close((tr.n - 1) * DT)
  return out
}

interface Life { from: number; what: string; keys: Array<{ at: number; take: number; shape: Shape | null }> }
/** Between whistles: hands on his pads, a stretch, his stick on both posts, the crease scraped, a short glide out and back. */
function planLife(style: Style, tr: Track, dead: ReadonlyArray<{ from: number; to: number }>, goals: number[], end: number): Life[] {
  const out: Life[] = []
  const hash = (t: number, k: number): number => draw(t, k + style.salt)
  let last = ''
  for (const d of dead) {
    let t = d.from + 2.6 + 1.5 * hash(d.from, 21)
    if (goals.some((g) => Math.abs(g - d.from) < 1.5)) t = d.from + 11
    const stop = Math.min(d.to - 3, end)
    while (t < stop - 2.5) {
      const room = stop - t, i = Math.floor(t / DT), still = Math.hypot(tr.x[Math.min(tr.n - 1, i + 60)]! - tr.x[i]!, tr.z[Math.min(tr.n - 1, i + 60)]! - tr.z[i]!) < 1.5
      if (!still) { t += 1; continue }
      const home = Math.abs(tr.x[i]!) > 83 && Math.abs(tr.z[i]!) < 1.6
      const ways = ['rest', 'wait', ...(room > 5 ? ['stretchL', 'stretchR'] : []), ...(home ? ['posts', 'scrape'] : []), ...(room > 6.5 && home ? ['roam'] : []), ...(room > 14 && home ? ['corner', 'corner'] : [])].filter((w) => w !== last)
      // (his own habit first, half the time)
      const own = ways.filter((w) => w.startsWith(style.life))
      last = own.length && hash(t, 25) < 0.45 ? own[Math.floor(hash(t, 26) * own.length)]! : ways[Math.floor(hash(t, 22) * ways.length)]!
      let long = 3
      const keys: Life['keys'] = []
      if (last === 'rest') { long = Math.min(room - 0.8, 3 + 3 * hash(t, 23)); keys.push({ at: 0.9, take: 0.9, shape: REST }, { at: long, take: 0.7, shape: null }) }
      else if (last === 'wait') { long = 1.5; keys.push({ at: 0.6, take: 0.6, shape: null }) }
      else if (last.startsWith('stretch')) {
        long = 4.4
        const a = last === 'stretchL' ? SHAPES.STRETCH_L! : SHAPES.STRETCH_R!
        keys.push({ at: 0.8, take: 0.8, shape: a }, { at: 1.7, take: 0.8, shape: withPart(a, { hip: [a.hip[0] * 0.6, a.hip[1] - 0.22, a.hip[2]] }) }, { at: 2.5, take: 0.6, shape: a }, { at: 3.4, take: 0.6, shape: last === 'stretchL' ? SHAPES.KNEE_R! : SHAPES.KNEE_L! }, { at: 4.1, take: 0.6, shape: null })
      } else if (last === 'posts') {
        long = 3.2
        const tap = (s: 1 | -1, k: number): Shape => withPart(EASY, { hip: [s * 0.25, 2.55, -0.3], back: [0.3, s * 0.35, s * 0.12], look: [s * 0.9, 0.3], eyes: 0.15, heel: [s * (1.7 + k), 0.25, 1.35], ice: 0, block: { p: [s > 0 ? 0.1 : -1.35, 2.2, 0.85] } })
        for (const [q, s] of [[0.7, 1], [1.8, -1]] as const) keys.push({ at: q, take: 0.55, shape: tap(s, 0) }, { at: q + 0.14, take: 0.12, shape: tap(s, 0.25) }, { at: q + 0.3, take: 0.14, shape: tap(s, 0) }, { at: q + 0.42, take: 0.1, shape: tap(s, 0.25) })
        keys.push({ at: 3, take: 0.7, shape: null })
      } else if (last === 'scrape') {
        // side to side through his crease on short steps, the blades roughing up the ice
        long = 5
        for (let k = i; k < Math.min(tr.n, i + long / DT); k++) { const s = (k - i) * DT, w = smooth(s / 0.5) * (1 - smooth((s - long + 0.6) / 0.6)); tr.z[k]! += 1.5 * Math.sin((2 * Math.PI * s) / 2.5) * w }
        keys.push({ at: 0.8, take: 0.8, shape: null })
      } else if (last === 'corner') {
        // a long stop: out to the corner boards, a slow turn there, and home again
        long = Math.min(room - 1, 13)
        const E = Math.sign(tr.x[i]!) || 1, S = hash(t, 27) < 0.5 ? -1 : 1
        for (let k = i; k < Math.min(tr.n, i + long / DT); k++) { const u = ((k - i) * DT) / long, w = smooth(u / 0.42) * (1 - smooth((u - 0.58) / 0.42)); tr.x[k]! -= E * (9 * w + 5 * Math.sin(Math.PI * mj(u)) * (1 - w)); tr.z[k]! += S * 25 * w }
        keys.push({ at: 0.8, take: 0.8, shape: null })
      } else {
        // out to the top of the circles' edge and back, a loop to loosen his legs
        long = 6.4
        const E = Math.sign(tr.x[i]!) || 1
        for (let k = i; k < Math.min(tr.n, i + long / DT); k++) { const s = ((k - i) * DT) / long, w = 0.5 - 0.5 * Math.cos(2 * Math.PI * mj(s)); tr.x[k]! -= E * 6 * w; tr.z[k]! += 2.4 * Math.sin(2 * Math.PI * mj(s)) }
        keys.push({ at: 0.8, take: 0.8, shape: null })
      }
      out.push({ from: t, what: last, keys })
      t += long + 0.8 + 1.6 * hash(t, 24)
    }
  }
  return out
}

export function toLocal(s: { x: number; z: number; yaw: number }, x: number, y: number, z: number): V {
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = x - s.x, dz = z - s.z
  return [dx * c - dz * n, y, dx * n + dz * c]
}

/** Out of his net, on his way to a puck or home. */
const ROAM = withPart(EASY, { hip: [0, 2.92, -0.3], hipR: [0.28, 0, 0], back: [0.26, 0, 0] })

const EASY_CLEAR = clearHands(EASY), WATCH_CLEAR = clearHands(WATCH), STAND_CLEAR = clearHands(STAND)
/** How far a hand goes out with the skate under it, from a step wider than his stance (ft): none for a narrower one, and no corner between. */
/** ...as it is over `half` s to either side of the moment, looked at every `step`: seven looks .08 s apart gave the hands a row of little jerks, and his head with them. */
const DRIFT = { half: 0.5, step: 1 / 30 } as const
/** Where his skates are to the side of him, at each of those looks: worked out once. */
const skateAt = new WeakMap<Night, Map<number, readonly [number, number]>>()
function skates(night: Night, i: number): readonly [number, number] {
  let all = skateAt.get(night)
  if (!all) skateAt.set(night, (all = new Map()))
  let q = all.get(i)
  if (!q) {
    const n = standAt(night.steps, night.track, i * DRIFT.step)
    all.set(i, (q = [toLocal(n, n.L.x, 0, n.L.z)[0], toLocal(n, n.R.x, 0, n.R.z)[0]]))
  }
  return q
}
/** From his middle to a hip joint, and as long as a leg gets with its knee still soft (ft). */
const HIP = 0.36, LEGS = 2.5
const wider = (d: number): number => Math.min(0.6, 0.5 * (d + Math.sqrt(d * d + 0.01)) - 0.05 * Math.exp(-d * d * 40))
/** His stance as his feet have it: where the skates stand in the world, the lean of a push. */
function stance(night: Night, t: number, st: Stand): Shape {
  const y = night.style, tr = night.track, r = sample(tr.deep ?? tr.ready, tr, t), k = st.step
  const skating = k?.kind === 'skate' ? smooth((t - k.a) / 0.4) * (1 - smooth((t - k.b + 0.4) / 0.4)) : 0
  // out of his net after a puck he skates like anybody: up on his legs, not in his crouch
  const off = smooth((Math.abs(sample(tr.z, tr, t)) - 3.6) / 2)
  // (the glove is up and open well before he is down in his stance, and comes down last)
  const up = smooth(r) * (1 - skating), live = smooth(sample(tr.ready, tr, t)), tall = smooth(tr.tall ? sample(tr.tall, tr, t) : 0), s0 = blend(blend(blend(EASY_CLEAR, WATCH_CLEAR, live, live), STAND_CLEAR, tall, tall), y.set, up, up, smooth(clamp(r * 2.2, 0, 1)) * (1 - skating)), s = off > 0 ? blend(s0, ROAM, off) : s0
  const foot = (q: 'L' | 'R'): Shape['L'] => {
    const w = st[q], a = toLocal(st, w.x, ANKLE + w.y, w.z), o = q === 'L' ? 1 : -1, toe = wrap(w.toe - st.yaw)
    // the knee goes with the toe; a straight leg has nowhere to bend but over it
    return { ...s[q], a, k: [a[0] * 0.75 + o * 0.25 + Math.sin(toe) * 0.8, 1.6, a[2] + 1.6 * Math.cos(toe * 0.7)], f: [Math.sin(toe * 0.55), 0, Math.cos(toe * 0.55)], toe, heel: w.heel }
  }
  const out: Shape = { ...s, L: foot('L'), R: foot('R') }
  // (his hands are beside his pads: a pad that goes out takes the hand along, drifting out before the push and back after it: tied to
  // the skate itself it took the kick of every push, and his head shook with it)
  let gl = 0, bl = 0, all = 0
  for (let i = Math.ceil((t - DRIFT.half) / DRIFT.step); i * DRIFT.step < t + DRIFT.half; i++) {
    const w = 1 + Math.cos((Math.PI * (i * DRIFT.step - t)) / DRIFT.half), [l, r] = skates(night, i)
    all += w; gl += w * wider(l - s.L.a[0]); bl += w * wider(s.R.a[0] - r)
  }
  gl /= all; bl /= all
  out.glove = { ...s.glove, p: [s.glove.p[0] + gl, s.glove.p[1], s.glove.p[2]] }
  out.block = { ...s.block, p: [s.block.p[0] - bl, s.block.p[1], s.block.p[2]] }
  if (k && st.u !== null && k.kind !== 'jump') {
    const g = Math.sin(Math.PI * clamp(st.u, 0, 1))
    let big = clamp(k.d / 4, 0, 1) * (k.kind === 'pivot' ? 0 : 1)
    big *= 1 - 0.7 * off
    const lat = k.kind === 'cut' || k.kind === 'skate' ? 0 : k.side
    // down into the push, his weight going over the leading leg
    out.hip = [s.hip[0] + lat * 0.22 * g * big, s.hip[1] - 0.16 * g * big, s.hip[2] + 0.05 * skating]
    out.hipR = [s.hipR[0] + 0.22 * skating, s.hipR[1], lat * 0.1 * g * big]
    out.back = [s.back[0] + 0.06 * g * big, s.back[1], lat * -0.05 * g * big]
  }
  // (standing tall he comes down as far as his feet are apart: a leg that is too short for its skate would drag it)
  if (tall > 0) {
    const most = Math.min(...(['L', 'R'] as const).map((q) => { const a = out[q].a, dx = a[0] - out.hip[0] - (q === 'L' ? HIP : -HIP), dz = a[2] - out.hip[2]; return a[1] + Math.sqrt(Math.max(0.5, LEGS * LEGS - dx * dx - dz * dz)) }))
    const over = out.hip[1] - most
    out.hip = [out.hip[0], out.hip[1] - tall * 0.5 * (over + Math.hypot(over, 0.12)), out.hip[2]]
  }
  // nothing to do for now: a look over one shoulder, and back to the play
  const turn = Math.floor(t / FAR.every), at = (turn + 0.3 + 0.4 * draw(turn, y.salt + 61)) * FAR.every
  const glance = tall * tall * (draw(turn, y.salt + 62) < 0.6 ? 1 : 0) * smooth((t - at + 1) / 0.5) * (1 - smooth((t - at - 0.3) / 0.5))
  if (glance > 0) { out.look = [(draw(turn, y.salt + 63) < 0.5 ? -1 : 1) * FAR.turn, 0.04]; out.eyes = 1 - glance }
  // breathing
  const b = Math.sin(t * 1.9)
  return { ...out, hip: [out.hip[0], out.hip[1] + 0.012 * b, out.hip[2]], back: [out.back[0] + 0.012 * b, out.back[1], out.back[2]] }
}

function channel(list: Key[], t: number, live: Shape): { a: Shape; b: Shape; k: number } {
  let lo = 0, hi = list.length - 1, i = -1
  while (lo <= hi) { const m = (lo + hi) >> 1; if (list[m]!.at <= t) { i = m; lo = m + 1 } else hi = m - 1 }
  const of = (k: Key): Shape => (k.shape ? (k.up ? { ...k.shape, L: live.L, R: live.R } : k.shape) : live), was = i >= 0 ? of(list[i]!) : live, next = list[i + 1]
  if (!next) return { a: was, b: was, k: 0 }
  return { a: was, b: of(next), k: mj((t - next.at + next.take) / next.take) }
}

/**
 * Coming round on his knees: the skate on the far side comes up under him and is planted, and he pushes himself round the other knee with it,
 * head and shoulders ahead of his hips. That skate stands still on the ice while he turns.
 */
function kneeTurn(body: Shape, st: Stand, t: number): Shape {
  const s = st.step
  if (!s?.knees) return body
  const turn = wrap(s.to.yaw - s.from.yaw), o = Math.sign(turn), k = smooth((t - s.a) / 0.15) * (1 - smooth((t - s.b + 0.17) / 0.17)) * clamp(1 - body[o > 0 ? 'L' : 'R'].flat, 0, 1)
  if (k <= 0) return body
  const up = o > 0 ? SHAPES.KNEE_R! : SHAPES.KNEE_L!, side = o > 0 ? 'R' : 'L', l = up[side], left = wrap(s.from.yaw + turn / 2 - st.yaw)
  const round = (p: V, a: number): V => { const c = Math.cos(a), n = Math.sin(a); return [p[0] * c + p[2] * n, p[1], p[2] * c - p[0] * n] }
  // (and he goes off it: it stays where it is on the ice, as far as the leg reaches)
  let gx = (s.from.x + s.to.x) / 2 - st.x, gz = (s.from.z + s.to.z) / 2 - st.z
  const far = Math.max(1, Math.hypot(gx, gz) / 0.55), c = Math.cos(st.yaw), n = Math.sin(st.yaw), a = round(l.a, left)
  gx /= far; gz /= far
  a[0] += gx * c - gz * n; a[2] += gx * n + gz * c
  const push = { ...up, back: [0.34, 0.32 * o, 0] as V, look: [0.45 * o, 0.12] as [number, number], [side]: { ...l, a, k: round(l.k, left * 0.6), f: round(l.f, left), toe: l.toe + left } }
  return blend(body, push, k, k, 0)
}

export function shapeAt(n: Night, t: number, st: Stand): Shape {
  const live = stance(n, t, st), B = channel(n.body, t, live), H = channel(n.hands, t, live)
  const body = kneeTurn(blend(B.a, B.b, B.k), st, t), hands = blend(H.a, H.b, 0, 0, H.k)
  return { ...body, glove: hands.glove, block: hands.block, heel: hands.heel, ice: hands.ice }
}

/** Where he is and what shape he is in at `t`. */
export function nightAt(n: Night, t: number): { stand: Stand; shape: Shape } {
  const stand = standAt(n.steps, n.track, t)
  return { stand, shape: shapeAt(n, t, stand) }
}

export const holdsAt = (n: Night, t: number): boolean => n.holds.some((h) => t >= h.from && t < h.to)
