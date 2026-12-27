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
 * angle is a locked-off position that pans, tilts and zooms on the puck with
 * the same limited followers as the live camera (no whip).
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

/** The turn along the end glass, behind the net: slow enough to stop on the net instead of running ten feet past it. */
export const NET_TURN: AxisLimits = { vmax: 90, amax: 420, jmax: 4000, hl: 0.16 }

/** Replay followers are quicker than the live camera (the picture runs at 0.6×). */
export const REPLAY_LIMITS: { look: AxisLimits; lens: AxisLimits } = {
  look: { vmax: 140, amax: 260, jmax: 1600, hl: 0.18 },
  lens: { vmax: 60, amax: 160, jmax: 900, hl: 0.3 },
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
  /** Where along the end glass the camera behind the net opens and where it ends up at the goal (planNetView). */
  netZ?: readonly [number, number]
  /** Where the tight camera stands (planTight); left out, off the man's first place. */
  tightStand?: Spot
  /** 'tight' on a stick foul: closer, or a hook or a high stick cannot be read. */
  near?: boolean
  /** A save: where the camera stands and where the goalie makes it (planSave). */
  save?: SaveStand
}

/** How wide the tight picture is on a stick foul (ft): the two men and the stick between them. */
const NEAR_FT = 13.5
/** And how much higher it looks (ft): a man of 6 ft 9 on his skates lost his head over the top edge, with a quarter of the picture empty under his feet. */
const NEAR_UP_FT = 1.1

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
    const cam = new ReplayCamera(goalAbsT, net, { opening: 'close', closeStand: stand, finishS })
    let n = 0
    let ok = 0
    let far = 0
    let behind = 0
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
    const cost = 1 - ok / n + (side > 0 ? 0.12 : 0) + 0.002 * Math.max(0, far / n - 40) + 0.25 * (behind / n)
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
    const cam = new ReplayCamera(goalAbsT, net, { ...k, finishS: fromS })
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
 * play; it may walk to a second place while the clip runs.
 */
export function planNetView(at: (t: number) => { puck: Spot; men: readonly Spot[] } | null, goalAbsT: number, net: 1 | -1, finishS: number, leastS: number): { finishS: number; netZ: [number, number] } {
  return atOnce(netViewSteps(at, goalAbsT, net, finishS, leastS))
}
export function* netViewSteps(at: (t: number) => { puck: Spot; men: readonly Spot[] } | null, goalAbsT: number, net: 1 | -1, finishS: number, leastS: number): Steps<{ finishS: number; netZ: [number, number] }> {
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
  let best = { finishS, netZ: [0, 0] as [number, number] }
  let low = Infinity
  for (let f = finishS; f >= Math.min(finishS, leastS) - 1e-6; f -= 0.2) {
    yield
    const cut = goalAbsT - f
    const mid = cut + f * 0.55
    const second = NET_Z.map((z) => cost(mid, goalAbsT, z))
    for (const a of NET_Z) {
      const first = cost(cut, mid, a, true)
      NET_Z.forEach((b, i) => {
        const c = first * 1.3 + second[i]! + 0.012 * (Math.abs(a) + Math.abs(b)) + 0.03 * Math.abs(a - b) + 0.12 * (finishS - f)
        if (c < low) { low = c; best = { finishS: f, netZ: [a, b] } }
      })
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
  private width: Axis = axisAt(REPLAY_CAM.endZoneHigh.widthFt)
  private angle: ReplayAngle | null = null
  /** Where the tight camera stands (set on its first frame, then locked off). */
  private anchor: { x: number; z: number } | null = null
  readonly mode: ReplayMode
  readonly side: 1 | -1
  readonly finishS: number
  readonly netZ: readonly [number, number]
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
    this.netZ = opts.netZ ?? [0, 0]
    this.tightStand = opts.tightStand
    this.near = opts.near === true
    this.save = opts.save
    this.finishS = opts.finishS ?? REPLAY_CAM.behindNetS
  }

  angleAt(clock: number): ReplayAngle {
    if (this.mode === 'save' && !this.save) return 'behindNet'
    if (this.mode !== 'auto') return this.mode
    return clock >= this.goalAbsT - this.finishS ? 'behindNet' : this.opening
  }

  /** The camera's stand for an angle (world ft). */
  private stand(a: ReplayAngle): { x: number; y: number; z: number } {
    const R = REPLAY_CAM[a]
    if (a === 'shooterSide') return { x: this.net * R.x, y: R.y, z: this.side * R.z }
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
    if (a === 'behindNet') {
      // (a slow walk along the glass, over before the goal)
      const k = Math.max(0, Math.min(1, (this.clock - (this.goalAbsT - this.finishS) - 0.15) / Math.max(0.4, this.finishS - 0.25)))
      return { x: this.net * R.x, y: R.y, z: this.netZ[0] + (this.netZ[1] - this.netZ[0]) * k * k * (3 - 2 * k) }
    }
    return { x: this.net * R.x, y: R.y, z: R.z }
  }

  /** How high the middle of the picture's top edge passes the far side of the rink (ft; the glass ends at 12). */
  private railTop(p: CamPose): number {
    const g = Math.hypot(p.lx - p.px, p.lz - p.pz)
    const up = Math.atan2(p.ly - p.py, g) + (p.fov * Math.PI) / 360
    return p.py + Math.tan(up) * iceEnds(p.px * this.railSide * -1, -Math.abs(p.pz), (p.lx - p.px) * this.railSide * -1, Math.abs(p.lz - p.pz))
  }

  /** How far the lens behind the net is tilted down and opened for the goalie's sake (eased; `creaseWants`). */
  private low = { ly: 0, fov: 0 }

  /**
   * The goalie whole or not at all: while his crease is under the bottom edge the lens tilts down to it, and opens if that is
   * not enough, as long as the puck keeps out of the top fifth (his head alone stuck up into the shot in 11 goals of 18).
   */
  private creaseWants(aspect: number): { ly: number; fov: number } {
    const had = this.low
    this.low = { ly: 0, fov: 0 }
    const base = this.poseFor('behindNet', aspect)
    this.low = had
    const pose = { ...base }
    const g = Math.hypot(pose.lx - pose.px, pose.lz - pose.pz)
    const z = Math.max(-2, Math.min(2, this.lz.pos * 0.2))
    const side = Math.abs(projectNdc(base, aspect, this.net * 85.5, 0.2, z).x)
    for (let i = 0; i < 60; i++) {
      const k = projectNdc(pose, aspect, this.net * 85.5, 0.2, z)
      if (!k.front || k.y > -0.96) break
      const next = { ...pose, ly: pose.ly - g * 0.01 }
      if (projectNdc(next, aspect, this.lx.pos, 0.1, this.lz.pos).y > 0.6 || seesEndBoards({ ...next, px: this.net * (END_BOARDS.x + 1.5) }, aspect)) {
        if (pose.fov >= REPLAY_CAM.nearFov) break
        pose.fov = Math.min(REPLAY_CAM.nearFov, pose.fov + 0.6)
      } else pose.ly = next.ly
    }
    // (it comes on as the crease comes in from the side)
    const w = Math.max(0, Math.min(1, (1.45 - side) / 0.35))
    return { ly: (base.ly - pose.ly) * w, fov: (pose.fov - base.fov) * w }
  }

  private poseFor(a: ReplayAngle, aspect: number): CamPose {
    const R = REPLAY_CAM[a]
    const s = this.stand(a)
    // the puck stops dead in the net and the look runs on past it: eased to a stop at the goal line, or the camera
    // behind the net ends up staring down at its own boards
    const lx = a === 'behindNet' || a === 'shooterSide' ? this.net * easeTo(this.net * this.lx.pos, 80, 87) : this.lx.pos
    const ly = R.look.y + (a === 'tight' && this.near ? NEAR_UP_FT : 0)
    const D = Math.hypot(lx - s.x, s.y - ly, this.lz.pos - s.z)
    const halfW = Math.atan(this.width.pos / 2 / Math.max(1, D))
    const fov = Math.max(a === 'close' ? REPLAY_CAM.closeMinFov : REPLAY_CAM.minFov, Math.min(a === 'behindNet' || a === 'save' ? REPLAY_CAM.nearFov : REPLAY_CAM.maxFov, (2 * Math.atan(Math.tan(halfW) / Math.max(0.5, aspect)) * 180) / Math.PI))
    const pose: CamPose = { px: s.x, py: s.y, pz: s.z, lx, ly, lz: this.lz.pos, fov }
    // the rail camera tilts down until its top edge is in the far glass (the puck stays in the picture)
    if (a === 'rail') {
      for (let i = 0; i < 24 && this.railTop(pose) > REPLAY_CAM.rail.topFt; i++) {
        const next = { ...pose, ly: pose.ly - 0.5 }
        const n = projectNdc(next, aspect, this.lx.pos, 1, this.lz.pos)
        if (n.y > 0.55) break
        pose.ly = next.ly
      }
    }
    // from behind the net it swings no further than a lens outside the glass could (the wall beside it stays out of a corner)
    const outside = { ...pose, px: this.net * (END_BOARDS.x + 1.5) }
    if (a === 'behindNet' && seesEndBoards(outside, aspect)) {
      let ok = 0
      let no = 1
      for (let i = 0; i < 14; i++) {
        const k = (ok + no) / 2
        if (seesEndBoards({ ...outside, lz: this.lz.pos * k }, aspect)) no = k
        else ok = k
      }
      pose.lz = this.lz.pos * ok
    }
    // opened wide, it tilts down onto the ice (never onto its own boards)
    if (a === 'behindNet' || a === 'save') {
      const g = Math.hypot(pose.lx - pose.px, pose.lz - pose.pz)
      const rise = (ly: number): number => Math.atan2(ly - pose.py, g) + (pose.fov * Math.PI) / 360
      for (let i = 0; i < 40 && rise(pose.ly) > REPLAY_CAM.topRise; i++) {
        const next = { ...pose, ly: pose.ly - g * 0.01 }
        if (projectNdc(next, aspect, this.lx.pos, 5, this.lz.pos).y > 0.5) break
        if (a === 'behindNet' && seesEndBoards({ ...next, px: this.net * (END_BOARDS.x + 1.5) }, aspect)) break
        pose.ly = next.ly
      }
      if (a === 'behindNet') {
        pose.ly -= this.low.ly
        pose.fov = Math.min(REPLAY_CAM.nearFov, pose.fov + this.low.fov)
      }
    }
    return pose
  }

  /**
   * One step. `puck` is the drawn puck (or, for a tight clip, the man it is
   * about); `ahead` where it will be shortly (the look leads toward it, as the
   * live camera does).
   */
  step(dt: number, clock: number, aspect: number, puck: { x: number; y: number; z: number }, ahead: ReadonlyArray<{ x: number; z: number }> = []): CamPose {
    // (the rewind comes a frame after the camera is made: it takes its first aim again there, not from where the puck was)
    const jumped = Math.abs(clock - this.clock) > 0.5
    this.clock = clock
    const a = this.angleAt(clock)
    if (a === 'endZoneHigh' && this.fromEnd) {
      this.cut = this.angle !== a || jumped || !this.high
      this.angle = a
      if (this.cut) this.high = new StandCamera('endzone', { end: this.net, x: 0, z: 0 })
      return this.high!.step({ dt, t: clock, aspect, puck, ahead })!
    }
    const R = REPLAY_CAM[a]
    // aim a little ahead of the puck, never past the net
    const lead = ahead.length ? ahead[Math.min(1, ahead.length - 1)]! : puck
    let ax = puck.x * 0.7 + lead.x * 0.3
    let az = puck.z * 0.7 + lead.z * 0.3
    if (a === 'behindNet' || a === 'shooterSide') ax = this.net > 0 ? Math.min(ax, 86) : Math.max(ax, -86)
    // (the rail camera never looks straight down at its own wall)
    if (a === 'rail') az = this.railSide > 0 ? Math.min(az, 22) : Math.max(az, -22)
    let apart = 0
    if (a === 'save' && this.save) {
      // on the man with the puck, then on the goalie as it comes to him, the lens open enough for both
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
      ax = c.x + Math.cos(b) * far
      az = c.z + Math.sin(b) * far
      apart = 2 * far * Math.tan(Math.min(0.8, Math.abs(turn) * Math.max(w, 1 - w) * 1.1 + 0.18))
    }
    if (a === 'behindNet') {
      // the puck far to one side: the look leans back to the net and the lens opens, so that both are in the picture
      const c = this.stand(a)
      const off = netOff(c, { x: ax, z: az }, this.net)
      const lean = off * 0.42 * Math.min(1, Math.max(0, (Math.abs(off) - 0.3) / 0.4))
      const far = Math.hypot(ax - c.x, az - c.z)
      const b = Math.atan2(az - c.z, Math.max(2, this.net * (c.x - ax))) + lean
      if (lean) { ax = c.x - this.net * far * Math.cos(b); az = c.z + far * Math.sin(b) }
      apart = lean ? 2 * far * Math.tan(Math.min(0.75, Math.abs(off) * 0.58 + 0.08)) : 0
    }
    if (a === 'tight' && !this.anchor) this.anchor = { x: ax, z: az }
    // the shot is wide enough to hold the puck and the men around it
    const s = this.stand(a)
    const D = Math.hypot(ax - s.x, s.y, az - s.z)
    const w = a === 'close' ? R.widthFt : Math.max(apart, R.widthFt * Math.min(1.6, Math.max(0.6, D / 60)), a === 'tight' ? (this.near ? NEAR_FT : 18) : a === 'save' ? 16 : 24)
    this.cut = false
    if (this.angle !== a || jumped) {
      this.angle = a
      this.lx = axisAt(ax)
      this.lz = axisAt(az)
      this.width = axisAt(w)
      this.cut = true
      this.low = a === 'behindNet' ? this.creaseWants(aspect) : { ly: 0, fov: 0 }
      return this.poseFor(a, aspect)
    }
    const L = REPLAY_LIMITS
    this.lx = axisStep(this.lx, ax, dt, L.look)
    // (this near the net a shot across is a big turn: it has to stop on the net)
    this.lz = axisStep(this.lz, az, dt, a === 'behindNet' ? NET_TURN : L.look)
    // widen when the puck runs toward the edge
    const n = projectNdc(this.poseFor(a, aspect), aspect, puck.x, puck.y, puck.z)
    const over = n.front ? Math.max(Math.abs(n.x), Math.abs(n.y)) / 0.6 : 2
    // (never past what the lens may open to, or it keeps widening unseen and hangs there when the puck comes back)
    const most = 2 * D * Math.tan((REPLAY_CAM.nearFov * Math.PI) / 360) * aspect
    const wide = over > 1 ? this.width.pos * Math.min(1.3, over) : w
    this.width = axisStep(this.width, a === 'behindNet' || a === 'save' ? Math.min(wide, most) : wide, dt, L.lens)
    if (a === 'behindNet') {
      const want = this.creaseWants(aspect)
      const k = 1 - Math.pow(0.5, dt / 0.08)
      this.low = { ly: this.low.ly + (want.ly - this.low.ly) * k, fov: this.low.fov + (want.fov - this.low.fov) * k }
    }
    return this.poseFor(a, aspect)
  }
}
