/**
 * The Director camera's own stands (director.ts picks them, rink3dRenderer draws them): high over the end boards,
 * behind the rush, down on the ice at a faceoff, on a man's face. Each one either stands on the rink's long axis
 * (neutral) or on the broadcast side looking across (−z to +z), so a cut to it or from it never crosses the line:
 * the team going left to right still is.
 *
 * Pure (no THREE): the plan drives the same cameras over the stream to see whether the puck stays in the picture
 * before it asks for the shot.
 */
import { boardsRoom } from '../rinkShape'
import { axisAt, axisStep, type Axis, type AxisLimits } from './limits'
import { projectNdc, type CamPose } from './project'
import type { End } from './directorRead'
import { ClearLine, inTheWay, whereIn, type Mover } from './clearLine'
import { COMING_HOME, comingFov, comingStand } from './comingHome'

export type StandKind = 'endzone' | 'chase' | 'lowDot' | 'sideDot' | 'man' | 'ride' | 'boxDoor' | 'comingHome' | 'bowl' | 'together' | 'hats'

export interface StandInput {
  dt: number
  t: number
  aspect: number
  puck: { x: number; y: number; z: number }
  ahead: ReadonlyArray<{ x: number; z: number }>
  /** The man a 'man' or 'ride' stand is on. */
  /** (`apart`: an official on his own, no part of the play: he may be shown from the ice side too) */
  subject?: (Mover & { facing?: number; headY?: number; apart?: boolean }) | null
  /** Everybody else on the ice: a 'man' stand keeps them out of its way. */
  men?: readonly Mover[]
}

/**
 * Over the end boards: where it stands and the lens. `room`: the puck moves this far from the middle of the picture (share of
 * the way to its side) before the lens turns after it. (It turned with every move of the puck: 80 degrees from corner to corner.)
 */
export const ENDZONE = { x: 113, y: 35, room: 0.45, margin: 0.1, nameFt: 8, over: 0.035, minFov: 34, maxFov: 54 } as const
const ENDZONE_LIM: { turn: AxisLimits; lens: AxisLimits } = {
  // (slower yet, or with more room, it lost so many power plays and point shots that a period could go without a look)
  turn: { vmax: 0.4, amax: 0.7, jmax: 6, hl: 0.4 },
  lens: { vmax: 22, amax: 40, jmax: 200, hl: 0.45 },
}
export const CHASE = { back: 27, up: 10.5, fov: 50, ahead: 17 } as const
const CHASE_LIM: { x: AxisLimits; z: AxisLimits } = {
  x: { vmax: 60, amax: 110, jmax: 700, hl: 0.22 },
  z: { vmax: 45, amax: 90, jmax: 600, hl: 0.3 },
}

/**
 * Low, in the corner by the dot, level with the bottom of its circle: past the defenceman, who stands between the dot and the
 * end glass (from behind the goal line he was in 70 of 88 pictures, from here in 7); a neutral-zone dot from the broadcast side.
 */
export function lowDotPose(x: number, z: number, along = 0): CamPose {
  if (Math.abs(x) < 40) return sideDotPose(x, z)
  const end = Math.sign(x)
  // beside the net, never through it: the stand is on the dot's own side of the cage, on the ice side of the glass
  const pz = z + Math.sign(z || 1) * 9
  return { px: end * 90, py: 7.4, pz: Math.max(-32, Math.min(32, pz + along)), lx: x - end * 4, ly: 2.6, lz: z, fov: 39 }
}

/**
 * Where along the end glass the low faceoff stand has the dot free of a winger's back, and no defenceman's back large at the
 * side of the picture (ft from its own place). `men` may be several moments of the shot, one after another: `share` = one over that.
 */
export function clearSide(x: number, z: number, men: readonly Mover[], share = 1): { along: number; cost: number } {
  let best = 0
  let low = Infinity
  for (const along of [0, 4, -4, 8, -8, 12, -12]) {
    const c = inFront(x, z, along, men, share)
    if (c < low) { low = c; best = along }
  }
  return { along: best, cost: low }
}
function inFront(x: number, z: number, along: number, men: readonly Mover[], share: number): number {
  const p = lowDotPose(x, z, along)
  // (the picture is a cone: a man this near the lens and inside it is a dark block in the foreground)
  let c = 0.03 * Math.abs(along) + (Math.abs(p.pz) < 7 ? 0.8 : 0) + share * inTheWay({ x: p.px, z: p.pz }, { x, z }, men, 5)
  // (anybody nearer the lens than the two centres, even half in at the side, is the biggest man in the picture)
  const dot = Math.hypot(x - p.px, z - p.pz)
  for (const m of men) {
    const d = Math.hypot(m.x - p.px, m.z - p.pz)
    if (d > dot - 2 || Math.hypot(m.x - x, m.z - z) < 5) continue
    const n = projectNdc(p, 16 / 9, m.x, 3, m.z)
    if (n.front && Math.abs(n.x) < 1.06) c += share * (2.2 + (dot - d) / dot)
  }
  return c
}
/**
 * The low stand's place once the officials (`aside`) are known; the plan is made off the tape, which has no officials on it, and
 * the referee in the corner stood under the lens with his helmet over the names for the whole shot. Kept while they are clear of it.
 */
export function clearOfOfficials(x: number, z: number, along: number, men: readonly Mover[]): number {
  if (Math.abs(x) < 40) return along
  const when = [0, 1.2, 2.4]
  const crew = when.flatMap((s) => men.filter((m) => m.aside).map((m) => whereIn(m, s)))
  if (inFront(x, z, along, crew, 1 / 3) - inFront(x, z, along, [], 1 / 3) < 0.5) return along
  return clearSide(x, z, when.flatMap((s) => men.map((m) => whereIn(m, s))), 1 / 3).along
}

/**
 * After a home goal: low on the near side of centre ice, up into the far bowl while the building is in the club's colour
 * (goalShow.ts; the place is job 4's, seen on film): the men along the bottom, the stand, the ribbon. It stands still, so the
 * same moment is always the same picture. `XS`: the places along the ice it may take, the first with nobody at the lens.
 */
export const BOWL = { y: 7, z: -30, look: { x: 62, y: 30, z: 46 }, fov: 62, XS: [0, 7, -7, 14, -14, 21], clearFt: 16 } as const
export function bowlPose(end: 1 | -1, x = 0): CamPose {
  return { px: x, py: BOWL.y, pz: BOWL.z, lx: x + end * BOWL.look.x, ly: BOWL.look.y, lz: BOWL.look.z, fov: BOWL.fov }
}
/**
 * A hat trick (render2d/hats.ts): from high on the near side of centre, over his end of the ice to the far stands, so that the hats
 * are seen leaving the seats, against the glass and coming down on the white; a slow push in, no turn. `few` (the visitors' man): closer.
 */
export const HATS_SHOT = { x: 14, y: 31, z: -72, look: { x: 62, y: 0, z: 2 }, fov: 37, few: 32, push: 5, inS: 6 } as const
export function hatsPose(end: 1 | -1, few: boolean, s: number): CamPose {
  const H = HATS_SHOT
  const u = Math.max(0, Math.min(1, s / H.inS))
  return { px: end * H.x, py: H.y, pz: H.z, lx: end * H.look.x, ly: H.look.y, lz: H.look.z, fov: (few ? H.few : H.fov) - H.push * u * u * (3 - 2 * u) }
}
/** Where along the ice it stands: nobody within `clearFt` in front of it at any of the moments looked at. */
export function bowlX(end: 1 | -1, moments: ReadonlyArray<ReadonlyArray<{ x: number; z: number }>>): number {
  const crowd = (x: number): number => {
    const [ux, uz] = [end * BOWL.look.x, BOWL.look.z - BOWL.z].map((v, _i, a) => v / Math.hypot(a[0]!, a[1]!)) as [number, number]
    return Math.max(0, ...moments.flat().map((m) => {
      const [dx, dz] = [m.x - x, m.z - BOWL.z]
      const d = Math.hypot(dx, dz)
      return d < BOWL.clearFt && (d < 3 || (dx * ux + dz * uz) / d > 0.35) ? 1 - d / BOWL.clearFt : 0
    }))
  }
  return BOWL.XS.reduce((a, x) => (crowd(x) < crowd(a) - 1e-6 ? x : a), BOWL.XS[0] as number)
}

/** The winners round their goalie at the end (hornLook.ts): from the ice side of him, `side` = the boards (z) the lens has at its back. */
export const TOGETHER = { ft: 27, deg: 52, y: 6.4, wide: [19, 15.5], inS: 4 } as const
export function togetherPose(x: number, z: number, side: 1 | -1, s: number): CamPose {
  const end = x < 0 ? -1 : 1
  const a = (TOGETHER.deg * Math.PI) / 180
  const u = Math.max(0, Math.min(1, s / TOGETHER.inS))
  const wide = TOGETHER.wide[0] + (TOGETHER.wide[1] - TOGETHER.wide[0]) * u * u * (3 - 2 * u)
  const px = x - end * Math.cos(a) * TOGETHER.ft
  const pz = Math.max(-38, Math.min(38, z + side * Math.sin(a) * TOGETHER.ft))
  return { px, py: TOGETHER.y, pz, lx: x - end * 0.5, ly: 3.7, lz: z, fov: (2 * Math.atan(wide / 2 / (16 / 9) / Math.hypot(px - x, pz - z)) * 180) / Math.PI }
}

/** Down on the dot over the wingers' heads, from the broadcast side (the ice side of a dot under the near boards). */
export function sideDotPose(x: number, z: number, along = 0): CamPose {
  const toward = x === 0 ? 0 : -Math.sign(x)
  // (from inside the near wingers, looking a little past the dot: from 4 ft further back their heads and shoulders stood along the bottom
  // of the picture, cut off by it, at nearly every second draw)
  const pz = Math.max(-39, z - 24)
  // (the same ice in the picture at every dot, near boards or far: the centres and the wingers either side of them)
  const out = 9 + along
  const far = Math.hypot(out, 13.2, z + 2 - pz)
  return { px: x + toward * out, py: 15, pz, lx: x, ly: 1.8, lz: z + 2, fov: (2 * Math.atan(9 / far) * 180) / Math.PI }
}

/** The linesman bends over the dot this far on its boards side (faceoffPose.ts LINESMAN.standFt). */
const DROPS_FT = 3.2
/**
 * How much further round towards centre ice the shot stands (ft): at a dot under the near boards the linesman has his back
 * to the lens and hid the two centres and the puck, so there it looks past him; of the places that do, the one with nobody
 * else in the way.
 */
export function pastLinesman(x: number, z: number, men: readonly Mover[]): number {
  if (z > -5) return 0
  const him = { x, z: z - DROPS_FT }
  let best = 0
  let low = Infinity
  for (const along of [0, 13, 17, 21, 26, 31]) {
    const p = sideDotPose(x, z, along)
    const [dx, dz] = [p.lx - p.px, z - p.pz]
    const d = Math.hypot(dx, dz)
    // (clear of the dot by his own width, or he is in front of the draw)
    const off = Math.abs((him.x - p.px) * dz - (him.z - p.pz) * dx) / d
    const c = 2 * Math.max(0, 2.6 - off) + 0.01 * along + inTheWay({ x: p.px, z: p.pz }, { x, z }, men, 5)
    if (c < low) { low = c; best = along }
  }
  return best
}

/** The first rows behind the far glass, away from the benches, close enough for faces. */
export const CROWD_POSE: CamPose = { px: -46, py: 9.5, pz: 2, lx: -62, ly: 11, lz: 56, fov: 15 }

/** On one man, from centre ice's side and the broadcast side of him. */
/** On a man's face at a whistle: a long lens from the same side, the rest of the rink out of focus behind him. */
export const FACE = { fov: 15, headUp: 0.55 } as const

/**
 * The bearing from a man to the lens: from where the shot wants it towards the way he faces, as far as the broadcast side
 * of him allows (his face in three-quarter view, never square on; a man facing away is seen in profile).
 */
export function faceSide(want: number, facing: number): number {
  const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
  // (measured from straight at the broadcast side, -z)
  const f = wrap(facing - Math.PI)
  const w = wrap(want - Math.PI)
  const near = f + Math.max(-0.5, Math.min(0.5, wrap(w - f)))
  return Math.PI + Math.max(-1.3, Math.min(1.3, wrap(near)))
}

/**
 * The way a referee at (x, z) turns to (toX, toZ) while he signals (world bearing): by the near boards never with his back to the
 * ice, and `straight` when he reports: the boxes are in those boards, he turned to them and nobody saw the sign.
 */
export function signFacing(x: number, z: number, toX: number, toZ: number, straight = false): number {
  const b = Math.atan2(toX - x, toZ - z)
  return z < -28 ? outward(b, straight ? 0.35 : 0.9) : b
}

/** The way he faces, turned out over the ice when he looks along or into the near boards (bearing from him to the lens). */
export function outward(facing: number, most = 1.25): number {
  const f = Math.atan2(Math.sin(facing), Math.cos(facing))
  return Math.max(-most, Math.min(most, f))
}

/**
 * How near the far boards a lens may stand at x: well out from the two benches, where men reach over the boards to the scorer
 * going by (it looked through a glove and a back). Eases in, so a lens on its way along the boards is not pushed out at once.
 */
export function offBenches(x: number): number {
  const k = Math.max(0, Math.min(1, (Math.abs(x) - 46) / 24))
  return 28 + 13 * k * k * (3 - 2 * k)
}

export function manPose(x: number, z: number, back = 21): CamPose {
  const toward = x === 0 ? 1 : -Math.sign(x)
  return { px: x + toward * back, py: 6.4, pz: Math.max(-40, z - back * 0.55), lx: x, ly: 3.7, lz: z, fov: 24 }
}

/**
 * With the scorer along his own bench: on the ice side of him, a stride ahead, at shoulder height, the bench behind him
 * out of focus (`opening`: the lens's, ft). Only while his own bench is what the lens sees behind him (`behindFt` back along
 * the boards, `alongFt` either way). `on` is the switch (harness ?benchride=0).
 */
export const BENCH_RIDE = { on: true, from: 8.3, to: 11.6, minS: 1.8, boardsFt: 9, alongFt: 17, behindFt: 4, side: 9.5, ahead: 5, y: 5.4, fov: 34, opening: 3.6 }

/**
 * On a man sent off, all the way to the penalty box: a long lens at the near boards just past the box door, so that he
 * skates towards it with his face to us and turns in at the door before he reaches it. `side`: how far past the door (ft).
 * `ftS`: how fast he goes; `seatedS`: the cut to him sitting there only with this much of the shot left.
 */
export const BOX_DOOR = { z: -38.5, side: 8, y: 5.6, manFt: 6.4, minFov: 5, maxFov: 46, headUp: 1.3, ftS: 21, seatedS: 1.3 } as const

/** The door is in the boards. */
const DOOR_Z = -41

/** A man this near the lens hides the man it is on (ft); further off he is small behind or beside him. */
const NEAR_LENS_FT = 28

export function boxDoorStand(door: number, him: Mover, men: readonly Mover[]): { x: number; z: number } {
  const past = -Math.sign(him.x - door || 1)
  let best: { x: number; z: number } = { x: door + past * BOX_DOOR.side, z: BOX_DOOR.z }
  let low = Infinity
  // (with an official by the boards there, from further out on the ice, past him)
  for (const z of [BOX_DOOR.z, -31, -25]) for (const side of [BOX_DOOR.side, 13, 18, 24, -BOX_DOOR.side, -13, -18]) {
    const c = { x: door + past * side, z }
    // (off his whole way to the door: he skated into the lens)
    const [wx, wz] = [door - him.x, DOOR_Z - him.z]
    const k0 = Math.max(0, Math.min(1, ((c.x - him.x) * wx + (c.z - him.z) * wz) / (wx * wx + wz * wz || 1)))
    if (Math.hypot(him.x + wx * k0 - c.x, him.z + wz * k0 - c.z) < 7) continue
    // (all the way in: him on his line to the door, the others carrying on for a second as they skate now)
    let cost = (z - BOX_DOOR.z) * 0.02 + (side < 0 ? 0.6 : 0.02 * (side - BOX_DOOR.side))
    for (const t of [0, 0.5, 1, 1.5, 2]) {
      const k = Math.min(1, (t * BOX_DOOR.ftS) / (Math.hypot(him.x - door, him.z - BOX_DOOR.z) || 1))
      const at = { x: him.x + (door - him.x) * k, z: him.z + (BOX_DOOR.z - him.z) * k }
      const on = Math.min(1, t)
      cost += inTheWay(c, at, men.map((m) => (m.later ? whereIn(m, t) : whereIn(m, on)))) * (t === 0 ? 1 : 0.5)
    }
    // (whenever he gets there: a man close to the lens, now or on his way, anywhere across his path but its last steps at the door)
    for (const m of men) {
      let big = 0
      for (const t of [0, 0.5, 1, 1.5, 2]) {
        const q = whereIn(m, m.later ? t : Math.min(1, t))
        if (Math.hypot(q.x - c.x, q.z - c.z) > NEAR_LENS_FT) continue
        for (let k = 0; k < 0.82; k += 0.05) big = Math.max(big, inTheWay(c, { x: him.x + wx * k, z: him.z + wz * k }, [q], 2))
      }
      cost += 3 * big
    }
    if (cost < low) { low = cost; best = c }
  }
  return best
}

/**
 * Him sitting in the box, from the ice: over the head of an official standing in front of him. (Not from the side or from in
 * close: his own stick or a post of the box hides his face from there.)
 */
export function seatedStand(him: { x: number; z: number }, men: readonly Mover[]): { x: number; y: number } {
  const c = { x: him.x + 1, z: -31 }
  const later = men.map((m) => ({ x: m.x + (m.vx ?? 0) * 0.7, z: m.z + (m.vz ?? 0) * 0.7 }))
  return { x: c.x, y: inTheWay(c, him, men, 0) + inTheWay(c, him, later, 0) > 0.05 ? 11.5 : 8.5 }
}

/** Him in the box: a look, not a stay, with a slow push in (ft over the whole of it). */
export const SEATED = { most: 2, all: 2.6, wide: 1.3, pushFt: 2.6 } as const
/** How long he is looked at there when the shot has `restS` left: all of a short one, else about 2 s and a real look at the ice after. */
export function seatedFor(restS: number): number {
  return restS <= SEATED.all ? restS : Math.min(SEATED.most, restS - SEATED.wide)
}
/** The push: under way from the first picture, never stopping before the cut. */
export function seatedPush(s: number, forS: number): number {
  return SEATED.pushFt * Math.max(0, Math.min(1, s / Math.max(0.1, forS)))
}

/** (it goes along with him: any lag at his speed puts him out of the side of the picture) */
const MAN_LEAD_S = 0.3
const HEAD_LIM: AxisLimits = { vmax: 6, amax: 30, jmax: 300, hl: 0.15 }
const RIDE_LIM: AxisLimits = { vmax: 60, amax: 300, jmax: 6000, hl: 0.05 }

export function ridePose(x: number, z: number, dir: 1 | -1): CamPose {
  const R = BENCH_RIDE
  return { px: x + dir * R.ahead, py: R.y, pz: z - R.side, lx: x - dir * 0.6, ly: 4.5, lz: z, fov: R.fov }
}

export class StandCamera {
  private dir: 1 | -1 | 0 = 0
  private fov: Axis = axisAt(40)
  private ax: Axis = axisAt(0)
  private az: Axis = axisAt(0)
  private started = false
  private readonly clear = new ClearLine()
  /** The side of him a 'man' stand opens on (bearing from him to the lens), towards the way he faces. */
  private bearing: number | null = null
  private headY: Axis = axisAt(5.4)
  /** An official on the near boards, shown from the ice. */
  private front = false
  private door = { x: 0, z: 0 }
  private from = 0
  private pack = false
  private along = 0
  constructor(readonly kind: StandKind, readonly at: { end: End; x: number; z: number; face?: boolean; along?: number }) {}

  step(inp: StandInput): CamPose | null {
    const first = !this.started
    this.started = true
    switch (this.kind) {
      case 'together':
        // (a slow push in: from when it began)
        if (first) this.from = inp.t
        return togetherPose(this.at.x, this.at.z, this.at.along === 1 ? 1 : -1, inp.t - this.from)
      case 'hats':
        if (first) this.from = inp.t
        return hatsPose(this.at.end, this.at.along === 1, inp.t - this.from)
      case 'bowl':
        return bowlPose(this.at.end, this.at.x)
      case 'endzone': {
        // the net at the bottom of the picture, the puck wherever it is in the zone: the lens opens to hold both
        const E = ENDZONE
        const lead = inp.ahead[inp.ahead.length - 1] ?? inp.puck
        const far = (x: number): number => Math.max(6, E.x - this.at.end * x)
        const side = (inp.puck.z * 0.6 + lead.z * 0.4) / far(inp.puck.x)
        const room = Math.atan(E.room * inp.aspect * Math.tan(((first ? 44 : this.fov.pos) * Math.PI) / 360))
        const to = Math.max(Math.atan(side) - room, Math.min(Math.atan(side) + room, first ? 0 : this.az.pos))
        this.az = first ? axisAt(to) : axisStep(this.az, to, inp.dt, ENDZONE_LIM.turn)
        const yaw = this.az.pos
        // (how far down it is in the picture of a lens turned `yaw`: the net, off to the side then, is lower than straight ahead, and it slid
        // out at the bottom with the puck at a point by the boards)
        const down = (x: number, z: number, up = 0): number => Math.atan2(E.y - up, Math.max(6, far(x) * Math.cos(yaw) + z * Math.sin(yaw)))
        const net = down(this.at.end * 88, 0)
        const puck = Math.min(down(inp.puck.x, inp.puck.z), down(lead.x, lead.z))
        const lo = Math.max(net, puck) + E.margin
        // (the man with it, out at the blue line, has his head and his name under the top edge too)
        const name = Math.min(down(inp.puck.x, inp.puck.z, E.nameFt), down(lead.x, lead.z, E.nameFt))
        const hi = Math.min(Math.min(net, puck) - E.margin, name - E.over)
        const fov = Math.max(E.minFov, Math.min(E.maxFov, ((lo - hi) * 180) / Math.PI))
        const tilt = (lo + hi) / 2
        if (first) {
          this.ax = axisAt(tilt)
          this.fov = axisAt(fov)
        } else {
          this.ax = axisStep(this.ax, tilt, inp.dt, ENDZONE_LIM.turn)
          this.fov = axisStep(this.fov, fov, inp.dt, ENDZONE_LIM.lens)
        }
        const d = -this.at.end * 60
        // (the point it is aimed at is farther off as it turns: the tilt is the one asked for all the same)
        return { px: this.at.end * E.x, py: E.y, pz: 0, lx: this.at.end * E.x + d, ly: E.y - (60 / Math.cos(this.az.pos)) * Math.tan(this.ax.pos), lz: 60 * Math.tan(this.az.pos), fov: this.fov.pos }
      }
      case 'lowDot':
        if (first) this.along = clearOfOfficials(this.at.x, this.at.z, this.at.along ?? 0, inp.men ?? [])
        return lowDotPose(this.at.x, this.at.z, this.along)
      case 'sideDot':
        return sideDotPose(this.at.x, this.at.z, this.at.along)
      case 'chase': {
        const d = this.at.end
        const lead = inp.ahead[inp.ahead.length - 1] ?? inp.puck
        // it trails the puck up ice and never backs up past it (a shot runs away from it, into the picture)
        const wx = Math.max(-92, Math.min(92, inp.puck.x - d * CHASE.back))
        const tx = d * Math.min(d * wx, 58)
        const tz = Math.max(-30, Math.min(30, (inp.puck.z * 0.6 + lead.z * 0.4) * 0.82))
        if (first) {
          this.ax = axisAt(tx)
          this.az = axisAt(tz)
        } else {
          const ahead = d * (tx - this.ax.pos) < 0 ? this.ax.pos : tx
          this.ax = axisStep(this.ax, ahead, inp.dt, CHASE_LIM.x)
          this.az = axisStep(this.az, tz, inp.dt, CHASE_LIM.z)
        }
        const lx = this.ax.pos + d * (CHASE.back + CHASE.ahead)
        // the net stays in the picture: the look is drawn toward the middle as the play comes in on it
        const k = Math.max(0, Math.min(1, (d * this.ax.pos - 10) / 45))
        return { px: this.ax.pos, py: CHASE.up, pz: this.az.pos, lx, ly: 1.2, lz: this.az.pos * (1 - 0.65 * k), fov: CHASE.fov }
      }
      case 'man':
        if (!inp.subject) return null
        if (first) {
          this.ax = axisAt(inp.subject.x)
          this.az = axisAt(inp.subject.z)
        } else {
          // (a face fills the picture: he is followed closely)
          // (and a man on his way keeps his place in the picture: the lens leads him by its own lag)
          const s = inp.subject
          this.ax = axisStep(this.ax, s.x + (this.at.face ? 0 : (s.vx ?? 0) * MAN_LEAD_S), inp.dt, this.at.face ? RIDE_LIM : CHASE_LIM.x)
          this.az = axisStep(this.az, s.z + (this.at.face ? 0 : (s.vz ?? 0) * MAN_LEAD_S), inp.dt, this.at.face ? RIDE_LIM : CHASE_LIM.x)
          this.headY = axisStep(this.headY, inp.subject.headY ?? 5.4, inp.dt, HEAD_LIM)
        }
        if (first) this.headY = axisAt(inp.subject.headY ?? 5.4)
        {
          const p = manPose(this.ax.pos, this.az.pos)
          const [dx, dz] = [p.px - p.lx, p.pz - p.lz]
          const dist = Math.hypot(dx, dz)
          // (over ice, and looking across from the broadcast side: a walk round him never crosses the line)
          // (an official standing on the near boards looks out at the ice: from the broadcast side there is only his back or a
          // man crossing along the boards; which way the play goes is not in his picture, so the lens may face him)
          if (first) this.front = inp.subject.apart === true && this.az.pos < -28
          const ok = (c: { x: number; z: number }): boolean => boardsRoom(c.x, c.z) > 1.5 && (this.front ? c.z - this.az.pos > 0.7 * dist : c.z <= this.az.pos - 1)
          this.bearing ??= this.front ? outward(inp.subject.facing ?? 0, 0.6) : inp.subject.facing === undefined ? Math.atan2(dx, dz) : faceSide(Math.atan2(dx, dz), inp.subject.facing)
          // (by the near boards there is no room straight across from him: from the side, the lens still over the ice)
          const room = Math.max(0.05, Math.min(1, (this.az.pos + 39.5) / dist))
          const base = this.front || Math.abs(Math.cos(this.bearing)) <= room ? this.bearing : Math.PI + Math.sign(Math.sin(this.bearing - Math.PI) || 1) * Math.acos(room)
          const a = inp.men ? this.clear.step(inp.t, { ...inp.subject, x: this.ax.pos, z: this.az.pos }, base, dist, inp.men, ok) : base
          const px = this.ax.pos + Math.sin(a) * dist
          const at = { ...p, px, pz: Math.max(-41, Math.min(offBenches(px), this.az.pos + Math.cos(a) * dist)) }
          return this.at.face ? { ...at, py: 5.6, ly: this.headY.pos - FACE.headUp, fov: FACE.fov } : at
        }
      case 'boxDoor': {
        // (`at.x` is the door)
        if (!inp.subject) return null
        const s = inp.subject
        if (first) {
          this.ax = axisAt(s.x)
          this.az = axisAt(s.z)
          this.headY = axisAt(s.headY ?? 5.4)
          this.door = boxDoorStand(this.at.x, s, inp.men ?? [])
        } else {
          this.ax = axisStep(this.ax, s.x, inp.dt, RIDE_LIM)
          this.az = axisStep(this.az, s.z, inp.dt, RIDE_LIM)
          this.headY = axisStep(this.headY, s.headY ?? 5.4, inp.dt, HEAD_LIM)
        }
        const B = BOX_DOOR
        const dist = Math.hypot(this.ax.pos - this.door.x, this.az.pos - this.door.z)
        const fov = Math.max(B.minFov, Math.min(B.maxFov, (2 * Math.atan(B.manFt / 2 / Math.max(4, dist)) * 180) / Math.PI))
        return { px: this.door.x, py: B.y, pz: this.door.z, lx: this.ax.pos, ly: this.headY.pos - B.headUp, lz: this.az.pos, fov }
      }
      case 'comingHome': {
        if (!inp.subject) return null
        const s = inp.subject
        if (first) {
          this.ax = axisAt(s.x)
          this.az = axisAt(s.z)
          this.headY = axisAt(s.headY ?? 5)
          const c = comingStand(s, inp.men ?? [])
          this.door = c
          this.pack = c.cost > COMING_HOME.packAt
          this.from = inp.t
        } else {
          this.ax = axisStep(this.ax, s.x, inp.dt, RIDE_LIM)
          this.az = axisStep(this.az, s.z, inp.dt, RIDE_LIM)
          this.headY = axisStep(this.headY, s.headY ?? 5, inp.dt, HEAD_LIM)
        }
        const fov = comingFov(Math.hypot(this.ax.pos - this.door.x, this.az.pos - this.door.z), inp.t - this.from, this.pack)
        return { px: this.door.x, py: this.pack ? COMING_HOME.packY : COMING_HOME.y, pz: this.door.z, lx: this.ax.pos, ly: this.headY.pos - COMING_HOME.headUp * (this.pack ? 1.3 : 1), lz: this.az.pos, fov }
      }
      case 'ride': {
        if (!inp.subject) return null
        const { x, z } = inp.subject
        if (first) {
          this.ax = axisAt(x)
          this.az = axisAt(z)
          this.dir = this.at.x < 0 ? -1 : 1 // (`at.x` is the way he is going)
        } else {
          this.ax = axisStep(this.ax, x, inp.dt, RIDE_LIM)
          this.az = axisStep(this.az, z, inp.dt, RIDE_LIM)
        }
        return ridePose(this.ax.pos, this.az.pos, this.dir || 1)
      }
    }
  }
}

/** Neutral stands look along the rink; the rest must look across it from the broadcast side. */
export function keepsTheLine(p: CamPose): boolean {
  const dx = Math.abs(p.lx - p.px)
  const dz = p.lz - p.pz
  return dz >= 0 || dx > 1.7 * Math.abs(dz)
}
