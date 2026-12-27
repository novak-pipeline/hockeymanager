/**
 * The four officials (owner, 2026-12-07: "refs need to be fixed in general lots of bugs with them"): two linesmen
 * and two referees, where a real crew stands. Pure (no THREE): the renderer skates each one to his spot
 * (rink3dRenderer updateOfficials) and turns his head after the puck.
 *
 * World feet: x along the rink (goal lines at +-89, blue lines at +-25), z across it (benches on +z).
 *  - Linesmen own a blue line each and work opposite boards: L1 the -x half from the far boards (-z), L2 the +x
 *    half from the bench side (+z). With the puck in a zone its linesman stands at that blue line, just outside
 *    it, and the other drops back to the red line (icing); in the neutral zone each holds his half.
 *  - Referees own an end each and work opposite boards: R1 the -x end from the far boards, R2 the +x end from
 *    the bench side. With the puck in his end a referee is DEEP, at the goal line by the boards (never in front
 *    of the net), and the other trails at the blue line he is coming toward; in the neutral zone both hang back
 *    either side of the play, near the boards.
 *  - A faceoff: the linesman of that half drops it (the renderer's faceoff code), the rest stand off the circle
 *    on their boards: nobody else crowds the dot.
 * Every spot is then pushed clear of the skaters (`clearSpot`) and kept inside the boards.
 */
import { clampToRink } from './math'
import { RINK_HALF_W } from './iceCanvas'
import { crewWay, type Ahead } from './crewWay'

export type OfficialRole = 'L1' | 'L2' | 'R1' | 'R2'
export interface Spot { x: number; z: number }

export const OFFICIALS = {
  blueX: 25,
  goalX: 89,
  /** Off the boards (ft): linesmen along the side boards, referees by the goal line (the corner curves in there). */
  linesZ: 38.5,
  refZ: 37,
  deepX: 86,
  deepZ: 31,
  /** A linesman stands this far outside his blue line (ft), the trailing referee this far out from it. */
  lineOut: 1.5,
  trailOut: 6,
  /** While a man is on his way to the box, nobody on those boards stands or passes nearer its door than this (ft). */
  doorFt: 10,
  /** Neutral zone: each referee this far either side of the puck (ft), never past these. */
  hangX: 26,
  hangMax: 62,
  /** Off the dot at a faceoff (ft): nobody but the man dropping it is nearer. */
  dotClear: 17,
  /** Clear of any skater (ft) and of a man lying on the ice. */
  clearFt: 5,
  lyingFt: 2.6,
} as const

/** Where each official stands for the puck at x = px (along the rink); `dot` = the faceoff about to be dropped (the dropping linesman is placed by the renderer). */
export function officialSpots(px: number, dot: Spot | null): Record<OfficialRole, Spot> {
  const O = OFFICIALS
  const ax = dot ? dot.x : px
  const zone = ax < -O.blueX ? -1 : ax > O.blueX ? 1 : 0
  let l1: Spot
  let l2: Spot
  if (zone < 0) {
    l1 = { x: -(O.blueX - O.lineOut), z: -O.linesZ }
    l2 = { x: -2, z: O.linesZ }
  } else if (zone > 0) {
    l2 = { x: O.blueX - O.lineOut, z: O.linesZ }
    l1 = { x: 2, z: -O.linesZ }
  } else {
    l1 = { x: Math.min(-4, Math.max(-(O.blueX - O.lineOut), ax - 10)), z: -O.linesZ }
    l2 = { x: Math.max(4, Math.min(O.blueX - O.lineOut, ax + 10)), z: O.linesZ }
  }
  let r1: Spot
  let r2: Spot
  if (zone < 0) {
    r1 = { x: -O.deepX, z: -O.deepZ }
    r2 = { x: -(O.blueX + O.trailOut), z: O.refZ }
  } else if (zone > 0) {
    r2 = { x: O.deepX, z: O.deepZ }
    r1 = { x: O.blueX + O.trailOut, z: -O.refZ }
  } else {
    r1 = { x: Math.max(-O.hangMax, ax - O.hangX), z: -O.refZ }
    r2 = { x: Math.min(O.hangMax, ax + O.hangX), z: O.refZ }
  }
  const out = { L1: l1, L2: l2, R1: r1, R2: r2 }
  if (dot) for (const k of ['L1', 'L2', 'R1', 'R2'] as const) out[k] = offDot(out[k], dot, O.dotClear)
  return out
}

/** Pushed out of a circle round the dot, along the boards (an official backs off along his own side). */
function offDot(s: Spot, dot: Spot, r: number): Spot {
  const dx = s.x - dot.x
  const dz = s.z - dot.z
  if (dx * dx + dz * dz >= r * r) return s
  // slide along x (his boards) until he is outside: the side he is already on, toward centre ice when level
  const along = Math.sqrt(Math.max(0, r * r - dz * dz))
  const sx = Math.abs(dx) > 0.5 ? Math.sign(dx) : -Math.sign(dot.x) || 1
  return { x: dot.x + sx * along, z: s.z }
}

/**
 * Where he goes along the box side's boards while a man is on his way in at `doorX`: as far as he was sent, but not up to that door nor past
 * it. He waits on the side he is on, and steps aside if he is standing there; with the man still far off (`left` ft to go) he goes on past first.
 */
export function clearOfDoor(me: Spot, to: Spot, doorX: number, left: number): Spot {
  if (me.z > -30 || to.z > -30) return to
  const side = me.x < doorX ? -1 : 1
  const past = Math.abs(me.x - doorX) + OFFICIALS.doorFt
  if ((to.x - doorX) * side <= -OFFICIALS.doorFt && past * 1.5 < left) return to
  return (to.x - doorX) * side < OFFICIALS.doorFt ? { x: doorX + side * OFFICIALS.doorFt, z: to.z } : to
}

/**
 * A spot pushed clear of the skaters (`bodies`, upright) and of anyone lying on the ice (`lying`), then kept
 * inside the boards. A few relaxation passes: the push from one man never puts him on another.
 */
export function clearSpot(s: Spot, bodies: readonly Spot[], lying: readonly Spot[], inset = 2): Spot {
  let x = s.x
  let z = s.z
  for (let it = 0; it < 4; it++) {
    let moved = false
    for (const [pts, r] of [[bodies, OFFICIALS.clearFt], [lying, OFFICIALS.lyingFt]] as const) {
      for (const p of pts) {
        const dx = x - p.x
        const dz = z - p.z
        const d = Math.hypot(dx, dz)
        if (d >= r) continue
        // (dead on top of him: away from centre ice, toward the boards he works)
        const nx = d > 1e-3 ? dx / d : 0
        const nz = d > 1e-3 ? dz / d : Math.sign(z) || 1
        x += nx * (r - d)
        z += nz * (r - d)
        moved = true
      }
    }
    const c = clampToRink(x, z, inset)
    // (pushed into the boards and held there: he slides along them instead, away from the man)
    if (moved && Math.hypot(c.x - x, c.z - z) > 0.05) {
      for (const p of bodies) {
        const dz = c.z - p.z
        const d = Math.hypot(c.x - p.x, dz)
        if (d >= OFFICIALS.clearFt) continue
        const need = Math.sqrt(Math.max(0, OFFICIALS.clearFt * OFFICIALS.clearFt - dz * dz))
        c.x = p.x + (c.x >= p.x ? 1 : -1) * need
      }
    }
    x = c.x
    z = c.z
    if (!moved) break
  }
  return { x, z }
}

/**
 * Off the puck an official keeps `ft` from the boards of a bench that is changing, `halfFt` either way of its door (it stays so
 * `holdS` after the last man), and `partFt` from the next official: two stood shoulder to shoulder in front of men climbing over.
 */
export const BENCH_CLEAR = { ft: 10, halfFt: 14, partFt: 9, holdS: 1, inS: 1.4 } as const

/** A spot moved off the boards of the benches changing (`doors`, their x). */
export function offBench(s: Spot, doors: readonly number[]): Spot {
  const z = RINK_HALF_W - BENCH_CLEAR.ft
  return s.z > z && doors.some((x) => Math.abs(s.x - x) < BENCH_CLEAR.halfFt) ? { x: s.x, z } : s
}

/** The nearest spot along the rink with no other official's (`taken`) within `partFt`. */
export function apart(s: Spot, taken: readonly Spot[], may: (x: number) => boolean = () => true): Spot {
  const free = (x: number): boolean => may(x) && taken.every((t) => Math.hypot(x - t.x, s.z - t.z) >= BENCH_CLEAR.partFt - 0.01)
  if (free(s.x)) return s
  const edges = taken.flatMap((t) => {
    const need = Math.sqrt(Math.max(0, BENCH_CLEAR.partFt ** 2 - (s.z - t.z) ** 2))
    return [t.x - need, t.x + need]
  }).filter(free).sort((a, b) => Math.abs(a - s.x) - Math.abs(b - s.x) || Math.abs(a) - Math.abs(b))
  return { x: edges[0] ?? s.x, z: s.z }
}

/** Where he waits with all who ask for room at once: the benches changing (`benches`), the men on their way to the box (`boxes`) and the crew. */
export function crewSpot(me: Spot, to: Spot, benches: readonly number[], boxes: ReadonlyArray<{ x: number; left: number }>, taken: readonly Spot[]): Spot {
  const door = (s: Spot): Spot => boxes.reduce((q, d) => clearOfDoor(me, q, d.x, d.left), s)
  const s = door(offBench(to, benches))
  return apart(s, taken, (x) => door({ x, z: s.z }).x === x)
}

/**
 * Where an official waits after a goal at `end` (the sign of its x) until the celebration has broken up: the two who work the benches' side
 * cross to the far boards, away from the scorer coming home along his bench and from the lens standing there for his face.
 */
export function afterGoal(role: OfficialRole, end: number, s: Spot): Spot {
  if (s.z < 0 || Math.abs(s.x) > 60) return s
  return role === 'L2' || role === 'L1' ? { x: -end * 12, z: -26 } : { x: end * 8, z: -28 }
}

/**
 * A referee's own lane up the ice (ft from the middle), kept while his spot is more than `farFt` along: up the boards he skated through
 * the men changing and shoulder to shoulder with the linesman, who works them. Between the blue lines only (`toX`): in the end
 * zones it runs through the circles, and there he keeps to the boards. Past a bench that is changing further in (`wideZ`): the linesman
 * stands off its boards then.
 */
export const REF_LANE = { z: 24, wideZ: 16, farFt: 18, toX: 34 } as const

/** Where a referee skates for now on his way from `at` to `to`. */
export function refWay(at: Spot, to: Spot, benches: readonly number[] = []): Spot {
  const dx = to.x - at.x
  if (Math.abs(dx) < REF_LANE.farFt || Math.sign(at.z) !== Math.sign(to.z) || Math.abs(to.z) < REF_LANE.z) return to
  return { x: at.x + Math.sign(dx) * REF_LANE.farFt, z: Math.abs(at.x) > REF_LANE.toX ? to.z : to.z > 0 && benches.length ? REF_LANE.wideZ : Math.sign(to.z) * REF_LANE.z }
}

/** The facing a renderer angle `a` (atan2(dx, dz)) is in the sim's convention, for updatePose's simFacing. */
export function simFacingOf(a: number): number {
  return Math.PI / 2 - a
}

/** How an official gets about: seconds he reads the play ahead, how he pushes and coasts (ft/s²), and his cruise (ft/s). */
export const PACE = { aheadS: 1.5, push: 8, hurry: 15, dodge: 26, coast: 6.5, slow: 8.5, top: 23, restFt: 2.5, tripS: 3.6, roomFt: 9 } as const

/** His own way over the ice: where he is, how fast, whether he is off to a new spot, and the way he stands turned. */
export interface Walk { x: number; z: number; vx: number; vz: number; going: boolean; run: boolean; face: number; turning: boolean; way?: { x: number; z: number } | null }
export const newWalk = (x: number, z: number, face: number): Walk => ({ x, z, vx: 0, vz: 0, going: false, run: false, face, turning: false })

/** The puck's x as the crew reads it: a zone he has set up for holds until the puck is well out of it (no to and fro on the line). */
export function readZone(w: number, px: number): number {
  const b = OFFICIALS.blueX
  if (w > b && px > b - 4) return Math.max(px, b + 0.1)
  if (w < -b && px < -b + 4) return Math.min(px, -b - 0.1)
  return px
}

/** The speed a trip of `d` ft asks for: an easy skate, or what it takes to be there in `inS` seconds. */
export function cruiseFor(d: number, inS?: number): number {
  const v = inS === undefined ? d / PACE.tripS : Math.max(d / PACE.tripS, (1.25 * d) / Math.max(0.35, inS))
  return Math.min(PACE.top, Math.max(PACE.slow, v))
}

/**
 * One step toward (tx, tz) the way a man on skates gets there: he pushes off, cruises and coasts in, and never turns on
 * the spot at speed. Standing, he does not chase a spot that has only moved a little (`rest` ft).
 */
export function walkTo(w: Walk, tx: number, tz: number, cruise: number, hurry: boolean, rest: number, dt: number, others: ReadonlyArray<Spot & { lone?: boolean }> = [], players: ReadonlyArray<Ahead> = []): void {
  if (!(dt > 0)) return
  const dx = tx - w.x
  const dz = tz - w.z
  const d = Math.hypot(dx, dz)
  if (!w.going && d > rest) w.going = true
  const v = Math.hypot(w.vx, w.vz)
  // (a long trip in a hurry he skates forward; the rest he may back up, his chest to the play)
  w.run = w.going && (cruise > 12.5 || (w.run && cruise > 9 && v > 5))
  if (w.going && d < 0.25 && v < 1) w.going = false
  const coast = hurry ? PACE.hurry * 0.8 : PACE.coast
  // (the last foot is let go softly: a square root alone stops him dead)
  const want = w.going && d > 1e-3 ? Math.min(cruise, Math.sqrt(2 * coast * d), 2.2 * d) : 0
  let ex = (d > 1e-3 ? (dx / d) * want : 0) - w.vx
  let ez = (d > 1e-3 ? (dz / d) * want : 0) - w.vz
  // (another official, or a skater, in his way: he gives him room, each to his own right)
  for (const o of others) {
    const ox = w.x - o.x
    const oz = w.z - o.z
    const gap = Math.hypot(ox, oz)
    const room = o.lone ? PACE.roomFt * 0.7 : PACE.roomFt
    if (gap > room || gap < 1e-3 || (!w.going && v < 1)) continue
    const push = (6 * (room - gap)) / room / gap
    ex += (ox - oz * 0.6) * push
    ez += (oz + ox * 0.6) * push
  }
  // (a player who is about to skate into him: out of his way in good time, off a stand too. Counted only from where the player was,
  // and only while the official was moving himself, he was skated through)
  const by = players.length ? crewWay(w, w.vx + ex, w.vz + ez, players, w.way) : null
  const out = by !== null
  w.way = by
  if (by) { ex = by.x - w.vx; ez = by.z - w.vz }
  const e = Math.hypot(ex, ez)
  const most = (out ? PACE.dodge : hurry ? PACE.hurry : want > v ? PACE.push : coast * 1.5) * dt
  const k = e > most ? most / e : 1
  w.vx += ex * k
  w.vz += ez * k
  const c = clampToRink(w.x + w.vx * dt, w.z + w.vz * dt, 1.5)
  w.x = c.x
  w.z = c.z
}

/** Standing he lets the play move `slack` rad either way before he turns his feet to it: his head goes first. */
export function squareUp(w: Walk, to: number, slack = 0.55): number {
  const v = Math.hypot(w.vx, w.vz)
  if (w.run && v > 2.5) return (w.face = Math.atan2(w.vx, w.vz))
  const off = Math.atan2(Math.sin(to - w.face), Math.cos(to - w.face))
  if (Math.abs(off) > slack) w.turning = true
  if (w.turning) {
    w.face = to
    if (Math.abs(off) < 0.1) w.turning = false
  }
  return w.face
}
