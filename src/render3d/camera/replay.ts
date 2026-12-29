/**
 * W3 S7 — REPLAY ANGLES (W3-DESIGN item 7; SPEC §7 "director family").
 *
 * The instant replay keeps W2's timing (MatchViewer: the build-up from goal −5 s
 * through goal +1.2 s at 0.6×, VT5). What changes is where it is seen from:
 *  - THE RAIL for the build-up: just over the side glass, level with the top
 *    of the circles, on the live camera's side (left stays left) unless the
 *    play comes down that wall. Low enough to be among the men, looking down
 *    enough that the picture is ice and boards, never half a frame of stands;
 *  - BEHIND THE NET for the finish (from `behindNetS` before the goal): low,
 *    through the glass behind the cage, the shot coming at the camera and the
 *    puck crossing the line.
 * One cut between the two (a replay is presentation, not live play). Each
 * angle is a locked-off stand with ONE lens for the whole shot, chosen from the
 * tape before it starts (what it will have to hold is known), and an aim
 * smoothed over the tape both ways. (It opened its lens after the puck: close on
 * two men, then half the rink, turning all the while.)
 *
 * The replay package (render2d/broadcast/replayPackage.ts) adds single-angle
 * clips: the goal again from BEHIND THE NET or from the SHOOTER'S SIDE (low in
 * the corner on the side he shot from, looking across the crease), a big save
 * from behind the net, and a big hit TIGHT on the man it was done to, from
 * the broadcast side. `mode: 'auto'` is the two-angle main replay above.
 */
import { officialSpots, PACE, readZone } from '../officials'
import { boardsRoom } from '../rinkShape'
import { axisAt, axisStep, type Axis, type AxisLimits } from './limits'
import { iceEnds } from './broadcast'
import { inTheWay, type Spot } from './clearLine'
import { StandCamera } from './directorCams'
import { projectNdc, type CamPose } from './project'

export type ReplayAngle = 'close' | 'rail' | 'endZoneHigh' | 'behindNet' | 'shooterSide' | 'tight' | 'save'
/** 'auto' = the rail for the build-up, then behind the net for the finish. */
export type ReplayMode = 'auto' | ReplayAngle

export const REPLAY_CAM = {
  /** The finish is shown from behind the net from this long before the goal (game s). */
  behindNetS: 1.6,
  /** x toward the net's end, z off the middle on the side the camera stands. */
  rail: { x: 50, y: 15, z: 42, widthFt: 48, look: { y: 1.5 }, topFt: 13 },
  /** The build-up, close on the man with the puck: by the glass at head height, `planOpening` says where along it. */
  close: { x: 0, y: 10, z: 38.5, widthFt: 25, look: { y: 2.6 } },
  endZoneHigh: { x: 114, y: 36, z: 0, widthFt: 74, look: { y: 0 } },
  // (just inside the glass: outside it a pane's seam near the lens is a white bar down the picture)
  // (high enough to see over a goalie in his crouch, and to look down on the ice instead of along it into the roof)
  behindNet: { x: 99.5, y: 8, z: 0, widthFt: 40, look: { y: 1.5 } },
  /** x toward the net's end, z toward the shooter's boards (signed per clip). */
  shooterSide: { x: 76, y: 7.5, z: 39, widthFt: 44, look: { y: 1.5 } },
  /** Off the subject: this far toward the broadcast side (−z), at this height. */
  tight: { x: 0, y: 5.6, z: 27, widthFt: 22, look: { y: 2.7 } },
  /** A save: low, out in front of the goalie to one side (planSave says where), on him and the puck. */
  save: { x: 0, y: 5.8, z: 26, widthFt: 24, look: { y: 2.2 } },
  minFov: 14,
  /** The close build-up may go longer: he is as big across the ice as in front of the lens. */
  closeMinFov: 8,
  maxFov: 58,
  /** Behind the net and on a save: no wider than this (deg up and down), and the top edge no higher above level (rad): over it is dark roof. */
  nearFov: 46,
  topRise: 0.11,
} as const

/** `v` as it is up to `from`, then slowing to a stop at `to`. */
const easeTo = (v: number, from: number, to: number): number => (v <= from ? v : from + (to - from) * Math.tanh((v - from) / (to - from)))

/** The end boards in front of the lens behind the net: their plane and the top of their cap, with a little room (ft). */
const END_BOARDS = { x: 100, top: 4.3 } as const

/** True when this picture, taken from outside the end glass, has the top of the end boards in it (a dark wedge in a lower corner). */
export function seesEndBoards(p: CamPose, aspect: number): boolean {
  if (Math.abs(p.px) < END_BOARDS.x) return false // (inside the glass they are behind it)
  const f = [p.lx - p.px, p.ly - p.py, p.lz - p.pz] as const
  const n = Math.hypot(...f)
  const [fx, fy, fz] = [f[0] / n, f[1] / n, f[2] / n]
  const h = Math.hypot(fx, fz) || 1
  const [rx, rz] = [-fz / h, fx / h]
  const [ux, uy] = [-rz * fy, rz * fx - rx * fz]
  const s = Math.sign(uy) || 1
  const tv = Math.tan((p.fov * Math.PI) / 360)
  const plane = Math.sign(p.px) * END_BOARDS.x
  for (const side of [-1, 0, 1]) {
    const dx = fx + rx * side * tv * aspect - ux * s * tv
    const dy = fy - uy * s * tv
    const k = (plane - p.px) / dx
    if (!(k > 0) || p.py + dy * k < END_BOARDS.top) return true
  }
  return false
}

/** A man followed live (a hit): quicker than the live camera (the picture runs at 0.6×). */
export const REPLAY_LIMITS: { look: AxisLimits } = { look: { vmax: 140, amax: 260, jmax: 1600, hl: 0.18 } }

/** How far of the way from 0 to 1 `ok` holds (it does at 0). */
function until(ok: (k: number) => boolean): number {
  let yes = 0
  let no = 1
  for (let i = 0; i < 22; i++) { const k = (yes + no) / 2; if (ok(k)) yes = k; else no = k }
  return yes
}

export interface ReplayCameraOptions {
  mode?: ReplayMode
  /** The shooter's side of the ice (world z sign) for 'shooterSide'. */
  side?: 1 | -1
  /** The side of the ice the rail camera stands on (world z sign; -1 = the live camera's). */
  railSide?: 1 | -1
  /** 'auto': the build-up from here (planOpening; default the rail). */
  opening?: 'close' | 'rail' | 'endZoneHigh'
  /** 'endZoneHigh' keeps the net in the picture with the puck, as the live end view does (always so when it is the clip's own angle). */
  fromEnd?: boolean
  /** Where the close camera stands. */
  closeStand?: Spot
  /** 'auto': the finish is seen from behind the net from this long before the goal (default REPLAY_CAM.behindNetS). */
  finishS?: number
  /** Where along the end glass the camera behind the net stands (planNetView). */
  netZ?: number
  /** Where the tight camera stands (planTight); left out, off the man's first place. */
  tightStand?: Spot
  /** 'tight' on a stick foul: closer, or a hook or a high stick cannot be read. */
  near?: boolean
  /** A save: where the camera stands and where the goalie makes it (planSave). */
  save?: SaveStand
  /** The play as it was: the shot is planned from it. Left out (a man followed live): the lens of the moment itself, and a follower. */
  tape?: Tape
  /** The stretch of it the clip shows (absolute s; default from OPENING_S before the moment to TAIL_S after). */
  from?: number
  to?: number
}

/** Where the puck is at a moment; null = not known (a stoppage). */
export type Tape = (t: number) => { puck: Spot } | null
/** A shot planned this far past the moment it is about (s). */
const TAIL_S = 1.4
/** The aim is smoothed over this much of the tape, before and after (game s, one standard deviation). */
const AIM_S = 0.15
/** Steps of a plan (game s). */
const PLAN_DT = 1 / 60
/** The lenses a shot may be given (deg up and down), narrowest first: the first that holds the puck all the way. */
const LENSES: Record<Exclude<ReplayAngle, 'close' | 'tight'>, readonly number[]> = {
  rail: [24, 28, 32, 36, 41, 46, 52, 58],
  endZoneHigh: [34, 38, 43, 48, 54],
  behindNet: [34, 37, 40, 43, 46],
  shooterSide: [26, 30, 34, 38, 43, 48, 54],
  save: [22, 26, 30, 34, 38, 42, 46],
}
/** The close build-up may drift by this much over the shot (its last lens over its first): he comes nearer or goes away. */
const CLOSE_DRIFT = { in: 0.72, out: 1.12 } as const
/** The directions themselves are smoothed by this much (game s). */
const EASE_S = 0.07
/** A run of numbers smoothed both ways (its ends held), one standard deviation = `sd` steps. */
function eased(v: Float64Array, sd: number): Float64Array {
  const r = Math.ceil(sd * 3), n = v.length, out = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    let sum = 0, all = 0
    for (let k = -r; k <= r; k++) { const w = Math.exp(-0.5 * (k / sd) ** 2); all += w; sum += w * v[Math.max(0, Math.min(n - 1, i + k))]! }
    out[i] = sum / all
  }
  return out
}
/** Held: the puck inside this much of the half picture. */
const HELD = 0.86

/** A pan faster than this (rad a game second) is a whip: the play went by right under the lens. Another place is taken when there is one. */
const WHIP = 1.4
/** Places along the boards the camera on the shooter's side may take (ft out from the middle), its own first. */
const SIDE_X: readonly number[] = [REPLAY_CAM.shooterSide.x, 66, 86, 56, 46, 36]

/** From the shooter's side he is held with the puck: the look leans back to him by this much of the way (at most `most` rad), from `lead` s before the shot. */
const WITH_HIM = { share: 0.5, most: 0.42, lead: 0.35, till: 0.35 } as const
/** Where the man stood whose shot this was, and when it left his stick: the last moment before the goal at which the puck was still slow. */
export function shotFrom(tape: Tape, goalAbsT: number): { t: number; x: number; z: number } | null {
  const D = 0.05, at = (t: number): Spot | null => tape(t)?.puck ?? null
  const pace = (t: number): number => { const [p, q] = [at(t - D), at(t)]; return p && q ? Math.hypot(q.x - p.x, q.z - p.z) / D : 0 }
  let most = 0
  for (let t = goalAbsT; t > goalAbsT - 0.5; t -= D) most = Math.max(most, pace(t))
  for (let t = goalAbsT - D; t > goalAbsT - 1.8; t -= D) {
    if (pace(t) > most * 0.5) continue
    const p = at(t), g = at(goalAbsT)
    if (!p || !g) return null
    // (he is behind the puck, a stick's length)
    const far = Math.max(1, Math.hypot(g.x - p.x, g.z - p.z))
    return { t, x: p.x - ((g.x - p.x) / far) * 3, z: p.z - ((g.z - p.z) / far) * 3 }
  }
  return null
}

/** One planned shot: where it looks and through what, a step at a time from `from`. */
interface Shot { from: number; yaw: Float64Array; tilt: Float64Array; far: Float64Array; fov: readonly [number, number] }

/** How wide the tight picture is on a stick foul (ft): the two men and the stick between them. */
const NEAR_FT = 14.2
/** And how much higher it looks (ft): a man of 6 ft 9 on his skates lost his head over the top edge, with a quarter of the picture empty under his feet. */
const NEAR_UP_FT = 1

/** A net in the way of a low lens counts like two men (its posts). */
const NETS: readonly Spot[] = [-1, 1].flatMap((s) => [-2.5, 2.5].map((z) => ({ x: s * 90, z })))

interface Opening { opening: 'close' | 'rail' | 'endZoneHigh'; railSide: 1 | -1; seen: number; finishS?: number; closeStand?: Spot; fromEnd?: boolean }

/** The build-up before the cut to the net starts at most this long before the goal (game s). */
const OPENING_S = 3.2

/** The close opening only when he and the puck are in its picture, with nobody in front, this share of the time. */
const CLOSE_SEEN = 0.78
/** The high end view is taken for the build-up when it holds the puck and the man nearest it this share of the time. */
const END_SEEN = 0.85
/** The bench side is no place for it this near the benches (ft along the glass): no bench men close to the lens. */
const CLOSE_BENCH_FT = 60
/** Along the glass (ft towards the net's end). */
const CLOSE_X: readonly number[] = [-10, 5, 20, 32, 44, 56, 68, 78]

/** A plan is worked out in steps, so that it can be spread over the pictures before the cut (the renderer's foreseeReplay). */
type Steps<T> = Generator<undefined, T, undefined>
/** All of its steps at once. */
export function atOnce<T>(steps: Steps<T>): T {
  for (;;) { const r = steps.next(); if (r.done) return r.value }
}

/**
 * Where by the glass to stand for a build-up close on the man with the puck (from `fromS` to `finishS` before the goal): he and
 * the puck in the picture and nobody in front of them, tried out with the camera itself. `seen`: the share of the time they are.
 */
export function planClose(at: (t: number) => { puck: Spot; men: readonly Spot[] } | null, goalAbsT: number, net: 1 | -1, finishS: number, aspect = 16 / 9, fromS: number = OPENING_S): { stand: Spot; seen: number } | null {
  return atOnce(closeSteps(at, goalAbsT, net, finishS, aspect, fromS))
}
function* closeSteps(at: (t: number) => { puck: Spot; men: readonly Spot[] } | null, goalAbsT: number, net: 1 | -1, finishS: number, aspect: number, fromS: number): Steps<{ stand: Spot; seen: number } | null> {
  // (a goal straight off a draw: no time to find him before the cut)
  if (fromS - finishS < 0.8) return null
  let best: { stand: Spot; seen: number } | null = null
  let low = Infinity
  for (const side of [-1, 1] as const) for (const x of CLOSE_X) {
    const stand = { x: net * x, z: side * REPLAY_CAM.close.z }
    if (boardsRoom(stand.x, stand.z) < 2 || (side > 0 && Math.abs(stand.x) < CLOSE_BENCH_FT)) continue
    yield
    const cam = new ReplayCamera(goalAbsT, net, { mode: 'close', closeStand: stand, tape: at, from: goalAbsT - fromS, to: goalAbsT - finishS })
    let n = 0
    let ok = 0
    let far = 0
    let behind = 0
    let whip = 0
    let way: number | null = null
    for (let t = goalAbsT - fromS; t < goalAbsT - finishS; t += 1 / 15) {
      const s = at(t)
      if (!s) continue
      const q = s.puck
      const pose = cam.step(1 / 15, t, aspect, { ...q, y: 0.1 }, [0.15, 0.3].map((a) => at(t + a)?.puck ?? q))
      const holds = (m: Spot, y: number): boolean => { const p = projectNdc(pose, aspect, m.x, y, m.z); return p.front && Math.abs(p.x) < 0.85 && Math.abs(p.y) < 0.85 }
      const man = s.men.reduce<Spot | null>((a, m) => (!a || Math.hypot(m.x - q.x, m.z - q.z) < Math.hypot(a.x - q.x, a.z - q.z) ? m : a), null)
      const c = { x: pose.px, z: pose.pz }
      n++
      far += Math.hypot(q.x - c.x, q.z - c.z)
      const w = Math.atan2(pose.lz - pose.pz, pose.lx - pose.px)
      if (way !== null) whip = Math.max(whip, Math.abs(Math.atan2(Math.sin(w - way), Math.cos(w - way))) * 15)
      way = w
      // (his face, not his back: where the puck goes next is where he looks)
      const next = at(t + 0.3)?.puck ?? q
      const go = Math.hypot(next.x - q.x, next.z - q.z)
      if (go > 1.5) behind += Math.max(0, ((next.x - q.x) * (q.x - c.x) + (next.z - q.z) * (q.z - c.z)) / go / (Math.hypot(q.x - c.x, q.z - c.z) || 1))
      // (the tape has no officials: they stand where the clip opens and go where the puck will be, PACE.aheadS on)
      const crew = [goalAbsT - fromS, t - 0.7, t].flatMap((u) => Object.values(officialSpots(readZone(0, at(u + PACE.aheadS)?.puck.x ?? q.x), null)))
      if (holds(q, 0.1) && (!man || (holds(man, 3) && inTheWay(c, man, s.men.filter((m) => m !== man), 2.5) < 0.5 && inTheWay(c, man, crew, 1) < 0.6)) && backInFront(c, q, s.men.filter((m) => m !== man)) < 0.5 && backInFront(c, q, crew) < 0.4) ok++
    }
    if (!n) continue
    // (the live camera's side keeps left and right; far across the ice he is seen through everybody)
    const cost = 1 - ok / n + (side > 0 ? 0.12 : 0) + 0.002 * Math.max(0, far / n - 40) + 0.25 * (behind / n) + 0.4 * Math.max(0, whip - WHIP)
    if (cost < low) { low = cost; best = { stand, seen: ok / n } }
  }
  return best
}

/**
 * Where the build-up is seen from: the live camera's rail, the far one, or high at the end; the first that keeps the puck
 * and the skater nearest to it in the picture nearly all the way (a race for a loose puck opened on two seconds of empty ice).
 * Before those, close on the man with the puck (planClose), when there is a place by the glass that can hold him.
 * When none of them can (the men fifty feet behind the puck), the replay is from behind the net all through: `finishS` says so.
 * `fromEnd`: it is the high end view's turn, taken when that holds them as well as any must.
 */
export function planOpening(at: (t: number) => { puck: Spot; men: readonly Spot[] } | null, goalAbsT: number, net: 1 | -1, finishS: number, aspect = 16 / 9, fromS: number = OPENING_S, fromEnd = false): Opening {
  return atOnce(openingSteps(at, goalAbsT, net, finishS, aspect, fromS, fromEnd))
}
export function* openingSteps(at: (t: number) => { puck: Spot; men: readonly Spot[] } | null, goalAbsT: number, net: 1 | -1, finishS: number, aspect = 16 / 9, fromS: number = OPENING_S, fromEnd = false): Steps<Opening> {
  const close = yield* closeSteps(at, goalAbsT, net, finishS, aspect, fromS)
  yield
  const tries = [{ opening: 'rail', railSide: -1 }, { opening: 'rail', railSide: 1 }, { opening: 'endZoneHigh', railSide: -1 }] as const
  const score = (k: (typeof tries)[number] & { fromEnd?: boolean }, fromS: number): number => {
    const cam = new ReplayCamera(goalAbsT, net, { ...k, finishS: fromS, tape: at, from: goalAbsT - OPENING_S, to: goalAbsT - finishS })
    let n = 0
    let ok = 0
    for (let t = goalAbsT - OPENING_S; t < goalAbsT - finishS; t += 1 / 15) {
      const s = at(t)
      if (!s) continue
      const q = s.puck
      const pose = cam.step(1 / 15, t, aspect, { ...q, y: 0.1 }, [0.15, 0.3].map((a) => at(t + a)?.puck ?? q))
      const holds = (m: Spot, y: number): boolean => { const p = projectNdc(pose, aspect, m.x, y, m.z); return p.front && Math.abs(p.x) < 0.88 && Math.abs(p.y) < 0.88 }
      const man = s.men.reduce<Spot | null>((a, m) => (!a || Math.hypot(m.x - q.x, m.z - q.z) < Math.hypot(a.x - q.x, a.z - q.z) ? m : a), null)
      n++
      if (holds(q, 0.1) && (!man || holds(man, 3))) ok++
    }
    return n ? ok / n : 1
  }
  if (fromEnd) {
    const high = { ...tries[2], fromEnd: true }
    const seen = score(high, finishS)
    if (seen > END_SEEN) return { ...high, seen }
  }
  if (close && close.seen >= CLOSE_SEEN) return { opening: 'close', railSide: close.stand.z < 0 ? -1 : 1, seen: close.seen, closeStand: close.stand }
  let best: Opening = { ...tries[0], seen: -1 }
  for (const k of tries) {
    yield
    const seen = score(k, finishS)
    if (seen > best.seen + 0.05) best = { ...k, seen }
    if (best.seen > 0.9) break
  }
  if (best.seen < 0.6) {
    const seen = score(tries[0], OPENING_S + 0.3)
    if (seen > best.seen + 0.2) best = { ...best, seen, finishS: OPENING_S + 0.3 }
  }
  return best
}

/**
 * Where to stand for a hit's replay: low, about 27 ft off where it happens, from the side where neither the goalie, a net nor
 * another man is in front of it from the run-up to the fall. The broadcast side when that is clear.
 * `by`: the man who fouled him with his stick: seen from beside the two, not along the stick with one behind the other.
 */
export function planTight(at: (t: number) => { him: Spot; men: readonly Spot[]; by?: Spot } | null, hitAbsT: number): Spot | undefined {
  const hit = at(hitAbsT)
  if (!hit) return undefined
  const D = REPLAY_CAM.tight.z
  let best: Spot | undefined
  let low = Infinity
  for (let a = -175; a <= 180; a += 12) {
    // (0 = straight from the broadcast side)
    const r = (a * Math.PI) / 180
    const c = { x: hit.him.x + Math.sin(r) * D, z: hit.him.z - Math.cos(r) * D }
    // (inside the glass, round the corners too)
    if (boardsRoom(c.x, c.z) < 2 || (Math.abs(c.x) > 86 && Math.abs(c.z) < 6)) continue
    let sum = 0
    let n = 0
    for (let t = hitAbsT - 1; t <= hitAbsT + 1.2; t += 0.15) {
      const s = at(t)
      if (!s) continue
      sum += inTheWay(c, s.him, [...s.men, ...NETS]) * (t > hitAbsT - 0.3 ? 1.5 : 0.8)
      // (a foul with the stick: while it is done, nobody in front of the man who does it either, a mate at his shoulder no less than one near the lens)
      if (s.by && Math.abs(t - hitAbsT + 0.05) < 0.4) {
        const third = s.men.filter((m) => m !== s.by)
        sum += 2.5 * (inTheWay(c, s.by, third, 1) + inTheWay(c, s.him, third, 1))
      }
      n++
    }
    let along = 0
    if (hit.by) {
      const [bx, bz] = [hit.by.x - hit.him.x, hit.by.z - hit.him.z]
      along = Math.abs(bx * (c.x - hit.him.x) + bz * (c.z - hit.him.z)) / (Math.max(1, Math.hypot(bx, bz)) * D)
    }
    const cost = (n ? sum / n : 0) + 0.4 * along * along + 0.0022 * Math.abs(a) + (Math.abs(a) > 90 ? 0.12 : 0)
    if (cost < low) { low = cost; best = c }
  }
  return best
}

/** How far apart the puck and the net are as seen from behind the net (rad, signed: the net's bearing less the puck's). */
export function netOff(cam: Spot, puck: Spot, net: 1 | -1): number {
  const b = (p: Spot): number => Math.atan2(p.z - cam.z, Math.max(2, net * (cam.x - p.x)))
  return b({ x: net * 89, z: 0 }) - b(puck)
}

/**
 * How much of the picture a back near the lens takes (0 = none, about 1 = a man filling the middle of it): the goalie in front
 * of the play, big and soft, is what a view from behind the net must not open on. `at`: where the lens looks.
 */
export function backInFront(cam: Spot, at: Spot, men: readonly Spot[]): number {
  const D = Math.hypot(at.x - cam.x, at.z - cam.z) || 1
  const [ux, uz] = [(at.x - cam.x) / D, (at.z - cam.z) / D]
  let most = 0
  for (const m of men) {
    const f = (m.x - cam.x) * ux + (m.z - cam.z) * uz
    if (f < 2 || f > D - 3 || f > 24) continue
    const off = Math.abs((m.x - cam.x) * uz - (m.z - cam.z) * ux) / f
    most = Math.max(most, Math.max(0, 1 - off / 0.45) * Math.min(1, (24 - f) / 12))
  }
  return most
}

/** Places along the end glass the camera behind the net may take (ft off the middle). */
const NET_Z: readonly number[] = [0, 7, -7, 13, -13, 18, -18, 23, -23]

/**
 * The view from behind the net, planned over the tape: when to cut to it (no earlier than `finishS` before the goal, no
 * later than `leastS`) and where along the glass to stand, so that the goalie and his defenders are not in front of the
 * play; it stands there for the whole shot.
 */
export function planNetView(at: (t: number) => { puck: Spot; men: readonly Spot[] } | null, goalAbsT: number, net: 1 | -1, finishS: number, leastS: number): { finishS: number; netZ: number } {
  return atOnce(netViewSteps(at, goalAbsT, net, finishS, leastS))
}
export function* netViewSteps(at: (t: number) => { puck: Spot; men: readonly Spot[] } | null, goalAbsT: number, net: 1 | -1, finishS: number, leastS: number): Steps<{ finishS: number; netZ: number }> {
  const cost = (from: number, to: number, z: number, open = false): number => {
    let sum = 0
    let n = 0
    for (let t = from; t <= to + 1e-6; t += 0.1) {
      const s = at(t)
      if (!s) continue
      // (nobody is "with" the puck here: a man over it hides it)
      const cam = { x: net * REPLAY_CAM.behindNet.x, z }
      sum += inTheWay(cam, s.puck, s.men, 2.5)
      if (open) sum += backInFront(cam, s.puck, s.men) * 1.1
      // (the net belongs in the picture: a pass across is seen from the far side, over the net, or the cut comes after it)
      sum += Math.max(0, Math.abs(netOff(cam, s.puck, net)) - 0.45) * 1.6
      n++
    }
    return n ? sum / n : 0
  }
  let best = { finishS, netZ: 0 }
  let low = Infinity
  for (let f = finishS; f >= Math.min(finishS, leastS) - 1e-6; f -= 0.2) {
    yield
    const cut = goalAbsT - f
    const mid = cut + f * 0.55
    for (const z of NET_Z) {
      const c = cost(cut, mid, z, true) * 1.3 + cost(mid, goalAbsT, z) + 0.024 * Math.abs(z) + 0.12 * (finishS - f)
      if (c < low) { low = c; best = { finishS: f, netZ: z } }
    }
  }
  return best
}

/** Where a save is seen from, and the stretch of it nobody skates across (s before and after the save; the clip is cut to it). */
export interface SaveStand { stand: Spot; keeper: Spot; before?: number; after?: number }

/** Round the goalie from straight out of the net (rad), and how far off him (ft): in front, never behind. */
const SAVE_ROUND: readonly number[] = [0.7, 0.9, 1.1, 0.5, 1.3, 0.3]
const SAVE_OFF: readonly number[] = [26, 22, 30, 34]
/** The puck and the goalie no further apart than this in the lens (rad). */
const SAVE_APART = 1.05
/** A save's replay (game s): from at most this long before it to this long after, and never less than the second pair. */
export const SAVE_CLIP = { before: 1.8, after: 1.1, leastBefore: 0.8, leastAfter: 0.45 } as const
/** This much of a man over the goalie and he is hidden. */
const SAVE_HID = 0.3

/**
 * Where to stand for a save's replay: low and in front of the goalie, off to one side, so that his front, the save and
 * the puck are seen with nobody before them and no man skates into the lens; and from when to when: a man who crosses
 * him in the run-up or afterwards is left out by coming in later or going out earlier. Undefined when no such place is clear.
 */
export function planSave(at: (t: number) => { puck: Spot; keeper: Spot; men: readonly Spot[] } | null, saveAbsT: number, net: 1 | -1): SaveStand | undefined {
  const keeper = at(saveAbsT)?.keeper
  if (!keeper) return undefined
  const tape: Array<{ u: number; s: NonNullable<ReturnType<typeof at>> }> = []
  for (let i = Math.round(-SAVE_CLIP.before * 10); i <= Math.round(SAVE_CLIP.after * 10); i++) {
    const s = at(saveAbsT + i / 10)
    if (s) tape.push({ u: i / 10, s })
  }
  let best: SaveStand | undefined
  let low = Infinity
  for (const side of [-1, 1]) for (const a of SAVE_ROUND) for (const d of SAVE_OFF) {
    const c = { x: keeper.x - net * Math.cos(a) * d, z: keeper.z + side * Math.sin(a) * d }
    if (boardsRoom(c.x, c.z) < 2) continue
    // the clear stretch round the save
    let before: number = SAVE_CLIP.before
    let after: number = SAVE_CLIP.after
    let hidden = 0
    for (const { u, s } of tape) {
      if (!s.men.some((m) => inTheWay(c, s.keeper, [m], 1.2) > SAVE_HID || Math.hypot(m.x - c.x, m.z - c.z) < 7)) continue
      if (u <= -SAVE_CLIP.leastBefore) before = Math.min(before, Math.round(-u * 10 - 1) / 10)
      else if (u >= SAVE_CLIP.leastAfter) after = Math.min(after, Math.round(u * 10 - 1) / 10)
      else hidden++
    }
    before = Math.max(before, SAVE_CLIP.leastBefore)
    after = Math.max(after, SAVE_CLIP.leastAfter)
    let sum = 0
    let n = 0
    let near = Infinity
    let apart = 0
    for (const { u, s } of tape) {
      if (u < -before || u > after) continue
      for (const m of s.men) near = Math.min(near, Math.hypot(m.x - c.x, m.z - c.z))
      if (u <= 0.4) {
        const b = Math.atan2(s.puck.z - c.z, s.puck.x - c.x) - Math.atan2(s.keeper.z - c.z, s.keeper.x - c.x)
        apart = Math.max(apart, Math.abs(Math.atan2(Math.sin(b), Math.cos(b))) - (u < -1.1 ? 0.3 : 0))
      }
      const k = Math.abs(u) < 0.45 ? 1.6 : 0.7
      sum += k * (inTheWay(c, s.keeper, [...s.men, ...NETS], 1.2) + 0.6 * inTheWay(c, s.puck, s.men, 3))
      n += k
    }
    const cost = (n ? sum / n : 0) + Math.max(0, 12 - near) * 0.12 + Math.max(0, apart - SAVE_APART) * 3 + 0.12 * Math.abs(a - 0.85) + 0.004 * Math.abs(d - 26)
    if (cost >= 0.75) continue
    // (never hidden at the save itself, then the longer clear stretch, then the clearest picture)
    const all = cost + hidden * 0.4 + (SAVE_CLIP.before - before) * 0.35 + (SAVE_CLIP.after - after) * 0.5
    if (all < low) { low = all; best = { stand: c, keeper, before, after } }
  }
  return best
}

export class ReplayCamera {
  private lx: Axis = axisAt(0)
  private lz: Axis = axisAt(0)
  private angle: ReplayAngle | null = null
  /** Where the tight camera stands (set on its first frame, then locked off), and its lens. */
  private anchor: { x: number; z: number } | null = null
  private lens = 0
  readonly mode: ReplayMode
  readonly side: 1 | -1
  readonly finishS: number
  readonly netZ: number
  readonly tightStand: Spot | undefined
  readonly near: boolean
  readonly save: SaveStand | undefined
  private clock = 0
  readonly railSide: 1 | -1
  readonly opening: 'close' | 'rail' | 'endZoneHigh'
  readonly closeStand: Spot
  /** The live end view's own camera (directorCams.ts): the net at the bottom of the picture, the lens open to the puck. */
  private readonly fromEnd: boolean
  private high: StandCamera | null = null
  private readonly tape: Tape | undefined
  private readonly from: number
  private readonly to: number
  private readonly shots = new Map<ReplayAngle, Shot>()
  private shotsFor = 0
  private sideX: number = REPLAY_CAM.shooterSide.x
  /** True on the step that cut (the first frame, the switch to behind the net). */
  cut = false

  /**
   * @param goalAbsT the moment the replay is about (the goal, the save, the hit)
   * @param net which net is in play (+1 = +x end)
   */
  constructor(readonly goalAbsT: number, readonly net: 1 | -1, opts: ReplayCameraOptions = {}) {
    this.mode = opts.mode ?? 'auto'
    this.side = opts.side ?? 1
    this.railSide = opts.railSide ?? -1
    this.opening = opts.opening ?? 'rail'
    this.closeStand = opts.closeStand ?? { x: net * 44, z: this.railSide * REPLAY_CAM.close.z }
    this.fromEnd = opts.fromEnd === true || this.mode === 'endZoneHigh'
    this.netZ = opts.netZ ?? 0
    this.tightStand = opts.tightStand
    this.near = opts.near === true
    this.save = opts.save
    this.finishS = opts.finishS ?? REPLAY_CAM.behindNetS
    this.tape = opts.tape
    this.from = opts.from ?? goalAbsT - OPENING_S
    this.to = opts.to ?? goalAbsT + TAIL_S
  }

  angleAt(clock: number): ReplayAngle {
    if (this.mode === 'save' && !this.save) return 'behindNet'
    if (this.mode !== 'auto') return this.mode
    return clock >= this.goalAbsT - this.finishS ? 'behindNet' : this.opening
  }

  /** The camera's stand for an angle (world ft). */
  private stand(a: ReplayAngle): { x: number; y: number; z: number } {
    const R = REPLAY_CAM[a]
    if (a === 'shooterSide') return { x: this.net * this.sideX, y: R.y, z: this.side * R.z }
    if (a === 'rail') return { x: this.net * R.x, y: R.y, z: this.railSide * R.z }
    if (a === 'close') return { ...this.closeStand, y: R.y }
    if (a === 'save' && this.save) return { ...this.save.stand, y: R.y }
    if (a === 'tight' && this.tightStand) return { ...this.tightStand, y: R.y }
    if (a === 'tight') {
      const at = this.anchor ?? { x: 0, z: 0 }
      // from the broadcast side; a man on the near boards is shot from the ice side
      const z = at.z - R.z < -40 ? at.z + R.z * 0.8 : at.z - R.z
      return { x: Math.max(-92, Math.min(92, at.x - Math.sign(at.x || 1) * 6)), y: R.y, z }
    }
    if (a === 'behindNet') return { x: this.net * R.x, y: R.y, z: this.netZ }
    return { x: this.net * R.x, y: R.y, z: R.z }
  }

  /**
   * The picture from an angle's stand, looking at (x, z) through `fov`. Every limit on the tilt is met exactly: worked out in steps
   * of half a foot or a hundredth of the way, one step more or less was a hop of half a degree between two pictures.
   */
  private pose(a: ReplayAngle, aspect: number, x: number, z: number, fov: number): CamPose {
    const s = this.stand(a)
    // the puck stops dead in the net and the look runs on past it: eased to a stop at the goal line, or the camera
    // behind the net ends up staring down at its own boards
    const lx = a === 'behindNet' || a === 'shooterSide' ? this.net * easeTo(this.net * x, 80, 87) : x
    const pose: CamPose = { px: s.x, py: s.y, pz: s.z, lx, ly: REPLAY_CAM[a].look.y + (a === 'tight' && this.near ? NEAR_UP_FT : 0), lz: z, fov }
    const half = (fov * Math.PI) / 360
    const g = Math.max(1, Math.hypot(pose.lx - pose.px, pose.lz - pose.pz))
    /** The tilt that has a spot `up` of the way to the top edge (−1 = on the bottom one). */
    const tiltFor = (px: number, py: number, pz: number, up: number): number => Math.atan2(py - pose.py, Math.max(1, Math.hypot(px - pose.px, pz - pose.pz))) - Math.atan(up * Math.tan(half))
    let tilt = Math.atan2(pose.ly - pose.py, g)
    if (a === 'rail') {
      // tilted down until its top edge is in the far glass (the puck stays in the picture)
      const way = iceEnds(pose.px * this.railSide * -1, -Math.abs(pose.pz), (pose.lx - pose.px) * this.railSide * -1, Math.abs(pose.lz - pose.pz))
      tilt = Math.min(tilt, Math.max(tiltFor(x, 1, z, 0.55), Math.atan2(REPLAY_CAM.rail.topFt - pose.py, way) - half))
    }
    if (a === 'behindNet' || a === 'save') {
      // it tilts down onto the ice: over the glass is dark roof
      tilt = Math.min(tilt, Math.max(tiltFor(x, 5, z, 0.5), REPLAY_CAM.topRise - half))
    }
    if (a === 'behindNet') {
      // the goalie whole or not at all: while his crease is under the bottom edge it tilts down to it, as long as the puck keeps out of
      // the top fifth (his head alone stuck up into the shot in 11 goals of 18); it comes on as the crease comes in from the side
      const cz = Math.max(-2, Math.min(2, z * 0.2)), side = Math.abs(projectNdc({ ...pose, ly: pose.py + Math.tan(tilt) * g }, aspect, this.net * 85.5, 0.2, cz).x)
      const down = Math.max(tiltFor(x, 0.1, z, 0.6), tiltFor(this.net * 85.5, 0.2, cz, -0.94))
      if (down < tilt) { const w = Math.max(0, Math.min(1, (1.45 - side) / 0.35)); tilt += (down - tilt) * w * w * (3 - 2 * w) }
    }
    pose.ly = pose.py + Math.tan(tilt) * g
    if (a === 'behindNet') {
      // it swings no further off straight out than a lens outside the glass could: the wall beside it stays out of a corner
      const far = Math.abs(pose.lx - pose.px), way = Math.atan2(pose.lz - pose.pz, far)
      const swung = (k: number): CamPose => ({ ...pose, lz: pose.pz + Math.tan(way * k) * far, ly: pose.py + (Math.tan(tilt) * far) / Math.cos(way * k) })
      const ok = (p: CamPose): boolean => !seesEndBoards({ ...p, px: this.net * (END_BOARDS.x + 1.5) }, aspect)
      if (!ok(pose)) return swung(until((k) => ok(swung(k))))
    }
    return pose
  }

  /** Where an angle would look at this moment: a little ahead of the puck, never past the net. */
  private aim(a: ReplayAngle, clock: number, puck: Spot, lead: Spot): Spot {
    let ax = puck.x * 0.7 + lead.x * 0.3
    let az = puck.z * 0.7 + lead.z * 0.3
    if (a === 'behindNet' || a === 'shooterSide') ax = this.net > 0 ? Math.min(ax, 86) : Math.max(ax, -86)
    // (the rail camera never looks straight down at its own wall)
    if (a === 'rail') az = this.railSide > 0 ? Math.min(az, 22) : Math.max(az, -22)
    if (a === 'save' && this.save) {
      // on the man with the puck, then on the goalie as it comes to him
      const K = this.save.keeper
      const c = this.save.stand
      const u = Math.max(0, Math.min(1, (clock - (this.goalAbsT - 1.6)) / 1.2))
      const bk = Math.atan2(K.z - c.z, K.x - c.x)
      const wide = Math.atan2(puck.z - c.z, puck.x - c.x) - bk
      const turn = Math.atan2(Math.sin(wide), Math.cos(wide)) // (from him round to the puck)
      // (far apart in the lens: midway between them, however close it is to the save)
      const w = Math.min(0.5 + 0.35 * u * u * (3 - 2 * u), 0.5 + 0.6 * Math.max(0, 0.95 - Math.abs(turn)))
      const b = bk + turn * (1 - w)
      const far = Math.hypot(K.x - c.x, K.z - c.z)
      return { x: c.x + Math.cos(b) * far, z: c.z + Math.sin(b) * far }
    }
    if (a === 'behindNet') {
      // the puck far to one side: the look leans back to the net, so that both are in the picture
      const c = this.stand(a)
      const off = netOff(c, { x: ax, z: az }, this.net)
      const lean = off * 0.42 * Math.min(1, Math.max(0, (Math.abs(off) - 0.3) / 0.4))
      const far = Math.hypot(ax - c.x, az - c.z)
      const b = Math.atan2(az - c.z, Math.max(2, this.net * (c.x - ax))) + lean
      if (lean) return { x: c.x - this.net * far * Math.cos(b), z: c.z + far * Math.sin(b) }
    }
    return { x: ax, z: az }
  }

  /** The shots of this clip, planned a stretch at a time (the renderer spreads it over the pictures before the cut). */
  *plan(aspect: number): Generator<undefined, void, undefined> {
    this.shots.clear()
    this.shotsFor = aspect
    if (!this.tape || this.mode === 'tight') return
    const cut = this.goalAbsT - this.finishS
    const parts: Array<[ReplayAngle, number, number]> = this.mode !== 'auto' ? [[this.angleAt(this.goalAbsT), this.from, this.to]]
      : [...(this.from < cut ? [[this.opening, this.from, cut] as [ReplayAngle, number, number]] : []), ['behindNet', cut, this.to]]
    for (const [a, from, to] of parts) {
      if (a === 'endZoneHigh' && this.fromEnd) continue // (the live end view, its own camera)
      const shot = yield* this.planShot(a, from, to, aspect)
      if (shot) this.shots.set(a, shot)
    }
  }

  private *planShot(a: ReplayAngle, from: number, to: number, aspect: number): Generator<undefined, Shot | null, undefined> {
    // the tape, with the aim of every moment; a little before and after, so that the smoothing has something to go on
    const pad = Math.ceil((3 * AIM_S) / PLAN_DT), n = Math.max(2, Math.ceil((to - from) / PLAN_DT) + 1), puck: Spot[] = [], raw: Spot[] = []
    let last: Spot | null = null
    for (let i = -pad; i < n + pad; i++) {
      const t = from + i * PLAN_DT, q: Spot | null = this.tape!(t)?.puck ?? last
      if (!q) continue
      if (!last) for (let k = -pad; k < i; k++) { puck.push(q); raw.push(this.aim(a, t, q, q)) } // (nothing before this)
      last = q
      puck.push(q)
      raw.push(this.aim(a, t, q, this.tape!(t + 0.3)?.puck ?? q))
    }
    if (!last) return null
    yield
    const x = new Float64Array(n), z = new Float64Array(n), w = Array.from({ length: 2 * pad + 1 }, (_, k) => Math.exp(-0.5 * (((k - pad) * PLAN_DT) / AIM_S) ** 2)), all = w.reduce((p, q) => p + q, 0)
    for (let i = 0; i < n; i++) for (let k = 0; k <= 2 * pad; k++) { x[i]! += (raw[i + k]!.x * w[k]!) / all; z[i]! += (raw[i + k]!.z * w[k]!) / all }
    yield
    if (a === 'shooterSide') {
      const whip = (sx: number): number => { let most = 0; for (let i = 1; i < n; i++) { const [u, v] = [i - 1, i].map((k) => Math.atan2(z[k]! - this.side * REPLAY_CAM.shooterSide.z, x[k]! - this.net * sx)) as [number, number]; most = Math.max(most, Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u))) / PLAN_DT) } return Math.max(WHIP, most) }
      this.sideX = SIDE_X.reduce((p, q) => (whip(q) < whip(p) - 0.05 ? q : p))
    }
    const him = a === 'shooterSide' ? shotFrom(this.tape!, this.goalAbsT) : null
    if (him) {
      const c = this.stand(a), to = Math.atan2(him.z - c.z, him.x - c.x), smooth = (u: number): number => { const v = Math.max(0, Math.min(1, u)); return v * v * (3 - 2 * v) }
      for (let i = 0; i < n; i++) {
        const w = smooth((from + i * PLAN_DT - him.t + WITH_HIM.lead) / (2 * WITH_HIM.lead))
        if (!w) continue
        const b = Math.atan2(z[i]! - c.z, x[i]! - c.x), far = Math.hypot(x[i]! - c.x, z[i]! - c.z), d = Math.atan2(Math.sin(to - b), Math.cos(to - b))
        const lean = b + w * WITH_HIM.most * Math.tanh((d * WITH_HIM.share) / WITH_HIM.most)
        x[i] = c.x + Math.cos(lean) * far; z[i] = c.z + Math.sin(lean) * far
      }
    }
    const s = this.stand(a), off = (i: number): number => Math.hypot(x[i]! - s.x, s.y - REPLAY_CAM[a].look.y, z[i]! - s.z)
    // (as wide as `ft` of ice at that distance)
    const lensFor = (ft: number, d: number): number => (2 * Math.atan(ft / 2 / Math.max(1, d) / Math.max(0.5, aspect)) * 180) / Math.PI
    const tries: Array<readonly [number, number]> = []
    if (a === 'close') {
      const clamp = (f: number): number => Math.max(REPLAY_CAM.closeMinFov, Math.min(REPLAY_CAM.maxFov, f))
      for (const k of [1, 1.12, 1.26, 1.42, 1.6, 1.8, 2.05]) {
        const first = lensFor(REPLAY_CAM.close.widthFt * k, off(0)), end = lensFor(REPLAY_CAM.close.widthFt * k, off(n - 1))
        // (he comes at the lens: its last is what he needs there, and it opened a little less)
        const f0 = Math.max(first, end / CLOSE_DRIFT.out)
        tries.push([clamp(f0), clamp(Math.max(end, f0 * CLOSE_DRIFT.in))])
      }
    } else for (const f of LENSES[a as keyof typeof LENSES]) tries.push([f, f])
    let best = tries[0]!, low = Infinity
    for (const [j, f] of tries.entries()) {
      yield
      let out = 0
      for (let i = 0; i < n; i += 2) {
        const q = puck[i + pad]!, view = this.pose(a, aspect, x[i]!, z[i]!, f[0] * (f[1] / f[0]) ** (i / (n - 1))), p = projectNdc(view, aspect, q.x, 0.1, q.z), after = from + i * PLAN_DT - this.goalAbsT
        const over = p.front ? Math.max(Math.abs(p.x), Math.abs(p.y)) - HELD : 1
        if (over > 0) out += 1 + 2 * Math.min(1, over)
        const sees = (sx: number, sy: number, sz: number, m = 0.94): boolean => { const v = projectNdc(view, aspect, sx, sy, sz); return v.front && Math.abs(v.x) < m && Math.abs(v.y) < m }
        // the goalie whole or not at all, the net too, and settled on it once it is in; the man who makes the save from a second before it
        if (a === 'behindNet') { if (sees(this.net * 86, 5.2, 0, 0.98) && !sees(this.net * 86, 0.9, 0, 0.98)) out += 1; if (!sees(this.net * 89, 2, 0)) out += after > 0.3 ? 1 : 0.4 }
        // (the man who takes it, whole across the picture until it is in)
        if (him && from + i * PLAN_DT > him.t - WITH_HIM.lead && after < WITH_HIM.till && !sees(him.x, 3, him.z, 0.84)) out += 1
        if (a === 'save' && this.save && after > -1.05 && !sees(this.save.keeper.x, 2.5, this.save.keeper.z, 0.9)) out += 1
      }
      const cost = out / n + j * 0.004
      if (cost < low) { low = cost; best = f }
      if (!out) break
    }
    // the pictures themselves; where a limit of the tilt or the swing comes on the camera eases into it (it stopped dead there)
    const yaw = new Float64Array(n), tilt = new Float64Array(n), dist = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      if (i % 40 === 0) yield
      const p = this.pose(a, aspect, x[i]!, z[i]!, best[0] * (best[1] / best[0]) ** (i / (n - 1)))
      dist[i] = Math.max(1, Math.hypot(p.lx - p.px, p.lz - p.pz))
      tilt[i] = Math.atan2(p.ly - p.py, dist[i]!)
      const w = Math.atan2(p.lz - p.pz, p.lx - p.px), was = i ? yaw[i - 1]! : w
      yaw[i] = was + Math.atan2(Math.sin(w - was), Math.cos(w - was))
    }
    return { from, yaw: eased(yaw, EASE_S / PLAN_DT), tilt: eased(tilt, EASE_S / PLAN_DT), far: dist, fov: best }
  }

  /**
   * One step. `puck` is the drawn puck (or, for a tight clip, the man it is
   * about); `ahead` where it will be shortly (the look leads toward it, as the
   * live camera does). A planned shot is the plan at this moment, whatever is drawn.
   */
  step(dt: number, clock: number, aspect: number, puck: { x: number; y: number; z: number }, ahead: ReadonlyArray<{ x: number; z: number }> = []): CamPose {
    // (the rewind comes a frame after the camera is made: it takes its first aim again there, not from where the puck was)
    const jumped = Math.abs(clock - this.clock) > 0.5
    this.clock = clock
    const a = this.angleAt(clock)
    this.cut = this.angle !== a || jumped
    this.angle = a
    if (a === 'endZoneHigh' && this.fromEnd) {
      if (this.cut || !this.high) { this.cut = true; this.high = new StandCamera('endzone', { end: this.net, x: 0, z: 0 }) }
      return this.high.step({ dt, t: clock, aspect, puck, ahead })!
    }
    // (another shape of window: another plan)
    if (this.tape && Math.abs(aspect - this.shotsFor) > 1e-3) atOnce(this.plan(aspect))
    const shot = this.shots.get(a)
    if (shot) {
      const n = shot.yaw.length, u = Math.max(0, Math.min(n - 1, (clock - shot.from) / PLAN_DT)), i = Math.min(n - 2, Math.floor(u)), k = u - i
      const mid = (v: Float64Array): number => v[i]! + (v[i + 1]! - v[i]!) * k
      const s = this.stand(a), yaw = mid(shot.yaw), far = mid(shot.far)
      return { px: s.x, py: s.y, pz: s.z, lx: s.x + Math.cos(yaw) * far, ly: s.y + Math.tan(mid(shot.tilt)) * far, lz: s.z + Math.sin(yaw) * far, fov: shot.fov[0] * (shot.fov[1] / shot.fov[0]) ** (u / (n - 1)) }
    }
    const to = this.aim(a, clock, puck, ahead.length ? ahead[Math.min(1, ahead.length - 1)]! : puck)
    if (a === 'tight' && !this.anchor) this.anchor = to
    if (this.cut) {
      this.lx = axisAt(to.x)
      this.lz = axisAt(to.z)
      const s = this.stand(a), R = REPLAY_CAM[a]
      // (a man: as big as he will be where it happens, a stand's length off; not as he is while he skates in from further away)
      const D = a === 'tight' ? Math.hypot(R.z, R.y - R.look.y) : Math.hypot(to.x - s.x, s.y, to.z - s.z)
      const w = a === 'close' ? R.widthFt : a === 'tight' ? (this.near ? NEAR_FT : 18) : R.widthFt * Math.min(1.6, Math.max(0.6, D / 60))
      this.lens = Math.max(a === 'close' ? REPLAY_CAM.closeMinFov : REPLAY_CAM.minFov, Math.min(a === 'behindNet' || a === 'save' ? REPLAY_CAM.nearFov : REPLAY_CAM.maxFov, (2 * Math.atan(w / 2 / D / Math.max(0.5, aspect)) * 180) / Math.PI))
    } else {
      this.lx = axisStep(this.lx, to.x, dt, REPLAY_LIMITS.look)
      this.lz = axisStep(this.lz, to.z, dt, REPLAY_LIMITS.look)
    }
    return this.pose(a, aspect, this.lx.pos, this.lz.pos, this.lens)
  }
}
