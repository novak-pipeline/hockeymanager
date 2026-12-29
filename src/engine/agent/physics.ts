/**
 * M1 — PHYSICS & MOVEMENT for the agent engine (feet, seconds).
 *
 * Skating is a momentum model, not a steer-to-waypoint twitch:
 *   - Longitudinal thrust falls off as speed rises (a real skater's power
 *     curve), braking is a hockey stop (strong, but only along the line of
 *     travel — you can't carve and stop at once), and a gliding skater slows
 *     only by ice friction.
 *   - Lateral (turning) acceleration is grip-limited, so the TURN RADIUS GROWS
 *     WITH SPEED (r = v²/grip): 10 ft at 15 ft/s, ~35 ft at 30 ft/s.
 *   - Commands are tracked through a time constant (tau) that depends on
 *     urgency: a player drifting into position corrects gently (small,
 *     calm accelerations), a player racing for a puck uses everything he has.
 *     That is what removes the old near-max-acceleration twitch.
 *   - Facing is separate from velocity and turns at a finite yaw rate: a
 *     defenceman skates BACKWARD facing the play (at reduced top speed and
 *     thrust) and has to pivot to turn and race.
 *   - Stamina: hard skating drains a shift energy that caps speed and thrust —
 *     the tired end of a long shift is visibly slower.
 * Bodies occupy space: overlapping skaters are separated and exchange momentum
 * (an inelastic collision), the boards stop them, the nets are obstacles.
 * Collisions are reported so the physical game (M3) can read real contacts.
 *
 * The puck is a physical object too: carried on the blade (a stick-length in
 * front, working side to side), or loose/passed/shot with real speeds, ice
 * friction, board and net bounces (restitution), and flight height for chips
 * and clears that can leave the rink.
 */
import type { Player } from '@domain'
import { boardsClamp, GOAL_X, NET_HALF_W, netPush } from './rink'
import { PUCK_SURFACE, surfaceE, type PuckSurface, type PuckSurfaceName } from './constraints'

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
const r100 = (v: number | undefined): number => clamp(v ?? 50, 0, 100)

/** Physical capabilities derived from ratings. */
export interface Caps {
  /** Forward top speed, ft/s (24–34: NHL range, same mapping as the old engine). */
  top: number
  /** Backward top speed, ft/s. */
  topBack: number
  /** Thrust from a standstill, ft/s². */
  accel: number
  /** Hockey-stop deceleration, ft/s². */
  brake: number
  /** Max lateral (turning) acceleration, ft/s². */
  grip: number
  /** Yaw rate at rest, rad/s (falls with speed). */
  yaw: number
}

export const MIN_TOP_FT = 23
export const MAX_TOP_FT = 33

/**
 * SKATE_EDGE (28 December): ten points of skating were worth 4.9 points of shot share on equal rosters, more than twice any other rating and
 * nothing in the quick sim, so a club that skates better had the puck all night. A skater's top speed, start and edges sit `top`, `acc`, `turn`
 * of the way from tonight's average skater (SKATE_LEVEL, set per game) to his own number. Ratings and the average pace stay as they are.
 */
export const SKATE_EDGE = { on: true, top: 0.5, acc: 0.5, turn: 0.5 }
export const SKATE_LEVEL = { skating: 50, acceleration: 50, agility: 50 }

export function capsFor(p: Player): Caps {
  const ph = p.ratings.physical
  const edge = (v: number, mean: number, k: number): number => (SKATE_EDGE.on && p.position !== 'G' ? r100(mean + (v - mean) * k) : v)
  const skating = edge(r100(p.composites.skating), SKATE_LEVEL.skating, SKATE_EDGE.top)
  const acceleration = edge(r100(ph.acceleration), SKATE_LEVEL.acceleration, SKATE_EDGE.acc)
  const agility = edge(r100(ph.agility), SKATE_LEVEL.agility, SKATE_EDGE.turn)
  const top = MIN_TOP_FT + (skating / 100) * (Math.min(PHYS.topMax, MAX_TOP_FT) - MIN_TOP_FT)
  return {
    top,
    topBack: top * 0.68,
    accel: PHYS.accelBase + acceleration * PHYS.accelK,
    brake: PHYS.brakeBase + agility * PHYS.brakeK,
    grip: PHYS.gripBase + agility * PHYS.gripK,
    yaw: 6 + agility * 0.03
  }
}

/**
 * TURN (docs/3D-NEXT-LEVEL.md "Backwards shot", 2026-12-24): how fast a skater's body can turn. His facing went round at 6-9 rad/s and
 * reversed in one step: a man being checked turned 104 degrees in a quarter second, was "open to the net" for one instant of the spin
 * and shot in it, and the drawn body (which cannot) was 146 degrees off the net. Now `base` + `agility` x his agility (0-1) rad/s
 * (230-315 deg/s: a pivot from forward to backward in about 0.7 s), less x`speedK` at top speed, and the turn has to be started and
 * stopped (`accel`, rad/s2).
 */
export const TURN = { on: true, base: 4, agility: 1.5, speedK: 0.3, accel: 30 }
/** His top turning rate now (rad/s). */
export function turnRate(b: Body): number {
  const sp = clamp(speedOf(b) / b.caps.top, 0, 1)
  return TURN.on ? (TURN.base + TURN.agility * clamp((b.caps.yaw - 6) / 3, 0, 1)) * (1 - TURN.speedK * sp) : b.caps.yaw * (1 - 0.45 * sp)
}

/** A skater's physical body. */
export interface Body {
  player: Player
  x: number
  y: number
  vx: number
  vy: number
  /** Facing (unit vector) — separate from velocity. */
  hx: number
  hy: number
  radius: number
  /** How fast his facing is turning (rad/s, + = counter-clockwise): it takes time to start and to stop (TURN). */
  w: number
  /** Mass in lb (equipment included). */
  mass: number
  caps: Caps
  /** Shift energy 0..1 (1 = fresh). */
  energy: number
  /** Last applied acceleration magnitude, ft/s² (motion-quality telemetry). */
  accMag: number
  /** Seconds left knocked off balance (after a hit) — no thrust, no control. */
  stun: number
  /** ... and lying on the ice, not on his skates: he slides to a stop (SLIDE_DRAG). Cleared as the stun ends. */
  down?: boolean
  /** Sprint left, seconds of all-out strides (SPRINT): spent going flat out, back while he cruises or glides. */
  tank: number
  /** His stick last went for the puck and missed (sim time), and the side of him it reached to (+1 / -1 in y). */
  jabAt?: number
  jabSide?: number
}

export function makeBody(p: Player, x: number, y: number, faceX: number): Body {
  const kg = p.weightKg ?? 88 + (r100(p.ratings.physical.strength) - 50) * 0.25
  return {
    player: p,
    x,
    y,
    vx: 0,
    vy: 0,
    hx: faceX >= 0 ? 1 : -1,
    hy: 0,
    w: 0,
    radius: 1.35,
    mass: kg * 2.2046 + 25,
    caps: capsFor(p),
    energy: 1,
    accMag: 0,
    stun: 0,
    tank: SPRINT.tankS
  }
}

/** What an agent asks his legs to do this instant. */
export interface MoveCmd {
  /** Target point (ft). */
  tx: number
  ty: number
  /** Desired cruising speed toward it (ft/s). */
  speed: number
  /** Decelerate to stop ON the target (vs. skate through it). */
  arrive: boolean
  /** 0 (drifting into shape) … 1 (all-out race). Sets the tracking time constant. */
  urgency: number
  /** Face this point instead of the direction of travel (backward skating, reading the play). */
  faceX?: number | undefined
  faceY?: number | undefined
  /** Finishing a check: skate through the man into the boards (no edge before the wall). */
  boardsOk?: boolean | undefined
}

/**
 * Sprint (Match logic 3, 2026-12-13). The old power curve tapered thrust as (1 - (v/cap)^2): from half his top
 * speed a skater crept toward it (at 85% of top only ~2 ft/s2 left, less once the shift's fatigue lowered the cap),
 * so asking for a burst changed nothing - 2.4% of skater time at 85%+ of top. A man going all out (`minUrg`, and
 * asking for at least `wantK` of his cap) now SPRINTS: a few hard strides with the flatter curve (1 - (v/cap)^n) and
 * `thrustK` more push; `freshK` would take back that share of the fatigue cut to his top speed (0: a sprint is
 * acceleration, not a higher top end - at 0.5 the 20+ mph bursts went over the scorecard band, 3.2 a skater-game). It
 * lasts `tankS` seconds of strides, then he is back on the cruising curve; the tank fills again over `refillS` while
 * he is not sprinting (twice as fast gliding). `on: false` is the old model exactly.
 */
export const SPRINT = { on: true, minUrg: 0.95, wantK: 0.8, n: 4, thrustK: 1, freshK: 0, tankS: 3.5, refillS: 10 }

const GLIDE_DECEL = 0.7
/** Energy drain per second at full thrust; recovery per second while coasting. */
const DRAIN = 0.022
const RECOVER = 0.004

export function speedOf(b: Body): number {
  return Math.hypot(b.vx, b.vy)
}

/** Current top speed allowing for fatigue and for skating backward. */
function currentCap(b: Body): number {
  const sp = speedOf(b)
  const tiredF = 0.82 + 0.18 * b.energy
  if (sp > 1) {
    const cosFV = (b.vx * b.hx + b.vy * b.hy) / sp
    if (cosFV < -0.34) return b.caps.topBack * tiredF
  }
  return b.caps.top * tiredF
}

/**
 * Off balance he coasts: ft/s2 lost on his skates (a stagger), and lying on the ice (`down`: body and gloves drag). Both were 6 until
 * 2026-12-24, so a man tripped at 23 ft/s slid 34 ft and got up doing 12.
 */
export const SLIDE_DRAG = { stagger: 6, down: 10 }

/** Integrate one body for dt seconds under a command. */
export function stepBody(b: Body, cmd: MoveCmd, dt: number): void {
  if (b.stun > 0) {
    // Off balance: coasting, no control.
    b.stun = Math.max(0, b.stun - dt)
    b.w = 0
    const sp = speedOf(b)
    if (sp > 0) {
      const drag = b.down ? SLIDE_DRAG.down : SLIDE_DRAG.stagger
      const dec = Math.min(sp, drag * dt)
      b.vx -= (b.vx / sp) * dec
      b.vy -= (b.vy / sp) * dec
    }
    b.x += b.vx * dt
    b.y += b.vy * dt
    b.accMag = b.down ? SLIDE_DRAG.down : SLIDE_DRAG.stagger
    if (b.stun <= 0) b.down = false
    return
  }
  const dx = cmd.tx - b.x
  const dy = cmd.ty - b.y
  const d = Math.hypot(dx, dy)
  let want = cmd.speed
  if (cmd.arrive) want = Math.min(want, Math.sqrt(2 * b.caps.brake * 0.5 * Math.max(0, d - 0.5)))
  if (d < 0.5) want = 0
  let cap = currentCap(b)
  // SPRINT: all out and asking for speed, with sprint left in the legs.
  const sprint = SPRINT.on && b.tank > 0 && cmd.urgency >= SPRINT.minUrg && cmd.speed >= cap * SPRINT.wantK
  if (sprint && cap < b.caps.top) {
    const backCap = cap < b.caps.topBack * 1.001
    if (!backCap) cap += (b.caps.top - cap) * SPRINT.freshK
  }
  want = Math.min(want, cap)
  let vdx = d > 1e-6 ? (dx / d) * want : 0
  let vdy = d > 1e-6 ? (dy / d) * want : 0
  // Skaters see the boards coming: the part of the wanted velocity that
  // runs INTO the boards is dropped half a second out, so the legs take the
  // speed off with an edge (within the normal limits) instead of the boards
  // stopping him dead. A man finishing a check skates through.
  if (!cmd.boardsOk) {
    // Look far enough ahead to stop with an edge: the stopping distance grows
    // with the square of the speed.
    const look = Math.max(0.45, speedOf(b) / (1.6 * b.caps.brake))
    const pr = boardsClamp(b.x + b.vx * look, b.y + b.vy * look, b.radius + 0.3)
    if (pr.hit) {
      const vn = vdx * pr.nx + vdy * pr.ny
      if (vn > 0) {
        vdx -= vn * pr.nx
        vdy -= vn * pr.ny
      }
    }
  }

  const tau = PHYS.tau0 - PHYS.tauU * clamp(cmd.urgency, 0, 1)
  let ax = (vdx - b.vx) / tau
  let ay = (vdy - b.vy) / tau
  // A man drifting into position (low urgency) does not keep pushing and
  // checking: a small velocity error is left to the glide, and he corrects
  // with easy strides, not full thrust.
  {
    const u = clamp(cmd.urgency, 0, 1)
    const err = Math.hypot(vdx - b.vx, vdy - b.vy)
    if (u < 0.85 && err < PHYS.glideDeadband) {
      ax = 0
      ay = 0
    } else if (u < 0.85) {
      const lim = PHYS.easyAccel + (b.caps.accel - PHYS.easyAccel) * u * u
      const m = Math.hypot(ax, ay)
      if (m > lim) {
        ax *= lim / m
        ay *= lim / m
      }
    }
  }
  const sp = speedOf(b)
  const energyF = 0.7 + 0.3 * b.energy
  let thrust = 0
  if (sp > 3) {
    const ux = b.vx / sp
    const uy = b.vy / sp
    let at = ax * ux + ay * uy
    let an = -ax * uy + ay * ux
    const cosDes = want > 0.5 ? (vdx * ux + vdy * uy) / want : 1
    // Reversing direction at speed = hockey stop: brake along the line of
    // travel, no carving until the speed is scrubbed.
    if (cosDes < -0.3 && sp > 8) {
      at = -b.caps.brake
      an = 0
    } else {
      // Skating backward (facing against the travel): less push and less edge.
      const back = (ux * b.hx + uy * b.hy) < -0.34
      const bk = back ? PHYS.backThrust : 1
      const bg = back ? PHYS.backGrip : 1
      const avail = sprint
        ? b.caps.accel * bk * energyF * SPRINT.thrustK * Math.max(0.12, 1 - (sp / Math.max(cap, 1)) ** SPRINT.n)
        : b.caps.accel * bk * energyF * Math.max(0.12, 1 - (sp / Math.max(cap, 1)) ** 2)
      at = clamp(at, -b.caps.brake, avail)
      an = clamp(an, -b.caps.grip * bg, b.caps.grip * bg)
      // Friction circle: carving and driving share the same edges (crossovers
      // keep some thrust through a turn, but not all of it).
      const tot = Math.hypot(at, an)
      const lim = b.caps.grip * bg * PHYS.circle
      if (tot > lim) {
        at *= lim / tot
        an *= lim / tot
      }
    }
    thrust = Math.max(0, at)
    ax = at * ux - an * uy
    ay = at * uy + an * ux
  } else {
    // Near a standstill a skater can push off in any direction.
    const m = Math.hypot(ax, ay)
    const lim = b.caps.accel * energyF * 1.1 * (sprint ? SPRINT.thrustK : 1)
    if (m > lim) {
      ax *= lim / m
      ay *= lim / m
    }
    thrust = Math.min(m, lim)
  }
  // Ice friction while gliding.
  if (sp > 0.05) {
    ax -= (b.vx / sp) * GLIDE_DECEL
    ay -= (b.vy / sp) * GLIDE_DECEL
  }
  b.vx += ax * dt
  b.vy += ay * dt
  let sp2 = speedOf(b)
  if (sp2 > cap) {
    // Over the cap because the cap just FELL (he turned to skate backward,
    // or tired): he bleeds the extra speed off at braking strength rather
    // than losing it in one step (an impossible, jerky deceleration). Above
    // his forward top speed it is a hard limit.
    const hard = b.caps.top * 1.02
    const target = sp2 > hard ? Math.max(cap, hard) : Math.max(cap, sp2 - b.caps.brake * dt)
    b.vx *= target / sp2
    b.vy *= target / sp2
    sp2 = target
  }
  b.x += b.vx * dt
  b.y += b.vy * dt
  b.accMag = Math.hypot(ax, ay)
  // Stamina: thrust costs, coasting recovers a little.
  b.energy = clamp(b.energy - (thrust / b.caps.accel) * DRAIN * dt + (thrust < 2 ? RECOVER * dt : 0), 0, 1)
  // Sprint: spent while he drives at it, back while he does not (faster on a glide).
  if (sprint && thrust > 2) b.tank = Math.max(0, b.tank - dt)
  else if (!sprint) b.tank = Math.min(SPRINT.tankS, b.tank + (SPRINT.tankS / SPRINT.refillS) * (thrust < 2 ? 2 : 1) * dt)

  // Facing: toward the requested point, else along the direction of travel.
  let fx = b.hx
  let fy = b.hy
  if (cmd.faceX !== undefined && cmd.faceY !== undefined) {
    const qx = cmd.faceX - b.x
    const qy = cmd.faceY - b.y
    const q = Math.hypot(qx, qy)
    if (q > 0.5) {
      fx = qx / q
      fy = qy / q
    }
  } else if (sp2 > 2.5) {
    fx = b.vx / sp2
    fy = b.vy / sp2
  }
  turnFacing(b, fx, fy, dt)
}

function turnFacing(b: Body, fx: number, fy: number, dt: number): void {
  const cur = Math.atan2(b.hy, b.hx)
  const tgt = Math.atan2(fy, fx)
  let dA = tgt - cur
  while (dA > Math.PI) dA -= 2 * Math.PI
  while (dA < -Math.PI) dA += 2 * Math.PI
  const rate = turnRate(b)
  let step = clamp(dA, -rate * dt, rate * dt)
  if (TURN.on) {
    // as fast as he can still stop on it
    const want = Math.sign(dA) * Math.min(rate, Math.abs(dA) / dt, Math.sqrt(2 * TURN.accel * Math.abs(dA)))
    b.w += clamp(want - b.w, -TURN.accel * dt, TURN.accel * dt)
    step = b.w * dt
  }
  const na = cur + step
  b.hx = Math.cos(na)
  b.hy = Math.sin(na)
}

/** A body-to-body contact this step (for the physical game). */
export interface Contact {
  a: Body
  b: Body
  /** Closing speed along the contact normal before the collision, ft/s. */
  closing: number
  /** Contact normal a→b. */
  nx: number
  ny: number
}

/**
 * Bodies occupy space: separate overlapping skaters and exchange momentum
 * (inelastic). Returns the contacts where the pair was closing.
 */
/** Share of a contact impulse applied per substep (1 = instantaneous). */
export const CONTACT_SOFT = { k: 0.2 }
/**
 * Friction circle: total edge force as a multiple of the lateral grip. `accelBase`/`accelK`, `brakeBase`/`brakeK`,
 * `gripBase`/`gripK` set the caps from the ratings (capsFor); `topMax` caps the fastest skater.
 * Match logic 3, OWNER DECISION 2026-12-14 ("raise the limit, ship pace"): the caps follow the rink-lab tracking of 8 NHL
 * games (K:\rink-lab\REPORT.md, VIP-HTD, 2,470 skater-seconds): start thrust 14-20 by rating (was 10-18), hockey stop 14-22
 * (10-17), turn grip 22-34 ft/s2 (13-21: real turns run 27-30 typical, p90 39-43), the fastest skater 33 ft/s (35.4 was
 * above anything measured; real max 32.1). With SPRINT at 1.0x push (its flatter taper stays). The S1 job-flip bound went
 * 28 -> 33 with it (agentSim.test TEAM_PLAY_BAND).
 */
export const PHYS = { circle: 1.0, backThrust: 0.7, backGrip: 0.8, accelBase: 14, accelK: 0.06, brakeBase: 14, brakeK: 0.08, gripBase: 22, gripK: 0.12, topMax: 33, tau0: 1.6, tauU: 1.25, glideDeadband: 4.5, easyAccel: 4 }

export function resolveBodies(bodies: readonly Body[], out: Contact[]): void {
  const n = bodies.length
  for (let i = 0; i < n; i++) {
    const a = bodies[i]
    for (let j = i + 1; j < n; j++) {
      const b = bodies[j]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const rs = a.radius + b.radius
      if (Math.abs(dx) > rs || Math.abs(dy) > rs) continue
      const d = Math.hypot(dx, dy)
      if (d >= rs) continue
      const nx = d > 1e-6 ? dx / d : 1
      const ny = d > 1e-6 ? dy / d : 0
      const overlap = rs - d
      const ia = 1 / a.mass
      const ib = 1 / b.mass
      const sum = ia + ib
      a.x -= nx * overlap * (ia / sum)
      a.y -= ny * overlap * (ia / sum)
      b.x += nx * overlap * (ib / sum)
      b.y += ny * overlap * (ib / sum)
      const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
      if (closing > 0) {
        const e = 0.15
        // Bodies absorb a contact over a few substeps (knees, shoulders, the
        // glide), not in one instant: part of the impulse per step.
        const jImp = (((1 + e) * closing) / sum) * CONTACT_SOFT.k
        a.vx -= jImp * ia * nx
        a.vy -= jImp * ia * ny
        b.vx += jImp * ib * nx
        b.vy += jImp * ib * ny
        out.push({ a, b, closing, nx, ny })
      }
    }
  }
}

/** Boards and nets stop bodies (never add displacement). */
export function constrainBody(b: Body): boolean {
  let hitBoards = false
  const h = boardsClamp(b.x, b.y, b.radius)
  if (h.hit) {
    hitBoards = true
    b.x = h.x
    b.y = h.y
    const vn = b.vx * h.nx + b.vy * h.ny
    if (vn > 0) {
      b.vx -= vn * h.nx
      b.vy -= vn * h.ny
      b.vx *= 0.96
      b.vy *= 0.96
    }
  }
  for (const s of [1, -1]) {
    const np = netPush(b.x, b.y, s, b.radius)
    if (np) {
      b.x = np.x
      b.y = np.y
      const vn = b.vx * np.nx + b.vy * np.ny
      if (vn < 0) {
        b.vx -= vn * np.nx
        b.vy -= vn * np.ny
      }
    }
  }
  return hitBoards
}

// ---------------------------------------------------------------------------
// The puck
// ---------------------------------------------------------------------------

export interface Puck {
  x: number
  y: number
  vx: number
  vy: number
  /** Height above the ice (ft) and vertical speed — chips, clears, flips. */
  z: number
  vz: number
  /** Body carrying it on his blade, or null when loose/in flight. */
  carrier: Body | null
}

/** Ice friction on a sliding puck (ft/s²). */
const PUCK_FRICTION = 4.5
/** Height of the boards; above this at the boards the puck hits glass. */
const BOARD_H = 3.5
const GLASS_H = 8

/**
 * How far ahead of his middle a carrier's blade (and the puck on it) rides (ft).
 * 2.3 until 2026-12-06: a 5 ft stick in a hand at his hip lies 3.4 ft out along
 * the ice, so a puck that close could only be drawn with the top hand pulled
 * back into his body or up by his chest (render3d rideGrips: the hand gave half
 * a foot toward his ribs in every carry frame). 2.9 was tried: the S1 coverage gate read 5.08 against 5
 * (the carrier's reach takes him clear of his marker); 2.6 passes it.
 */
export const CARRY_AHEAD_FT = 2.6
/**
 * ... and how far to his FOREHAND side (ft): a left shot carries the puck on
 * his left, a right shot on his right (it used to ride dead ahead of every
 * man and the picture moved it over; with the stick held in two hands across
 * his body the blade belongs out on that side).
 */
export const CARRY_FORE_FT = 0.9

/** Where the blade (and the puck on it) is: ahead of him on his forehand side, working side to side. */
export function bladePoint(b: Body, t: number, wobble = 1): { x: number; y: number } {
  // (his left is (hy, -hx); the handling sways it either side of the forehand spot)
  const side = (b.player.handedness === 'R' ? -1 : 1) * CARRY_FORE_FT - Math.sin(t * 5.3 + b.mass) * 0.7 * wobble
  return { x: b.x + b.hx * CARRY_AHEAD_FT + b.hy * side, y: b.y + b.hy * CARRY_AHEAD_FT - b.hx * side }
}

export type PuckStepResult = 'ok' | 'outOfPlay'

/** What the puck hit on its last step (W3 S6), for telemetry and the predictor. */
export interface PuckContact {
  surface: PuckSurfaceName
  /** Speed (ft/s, relative to the surface) into and out of the contact. */
  vIn: number
  vOut: number
}

/**
 * W3 S6: one contact of the puck with a surface (constraints.ts PUCK_SURFACE).
 * `nx, ny`: unit normal pointing INTO the surface (the way the puck is
 * travelling when it hits it); `ux, uy`: the surface's own velocity (a body).
 * The normal part bounces back with the surface's restitution, the part along
 * it loses Coulomb friction (mu × the normal impulse), and the result is capped.
 * Returns the contact, or null when the puck was not moving into it.
 */
export function puckBounce(p: Puck, nx: number, ny: number, surface: PuckSurfaceName, ux = 0, uy = 0): PuckContact | null {
  const s: PuckSurface = PUCK_SURFACE[surface]
  const rx = p.vx - ux
  const ry = p.vy - uy
  const vn = rx * nx + ry * ny
  if (vn <= 0) return null
  const vIn = Math.hypot(rx, ry)
  const e = surfaceE(s, vn)
  let tx = rx - vn * nx
  let ty = ry - vn * ny
  const vt = Math.hypot(tx, ty)
  if (vt > 1e-9) {
    const k = 1 - Math.min(s.mu * (1 + e) * vn, vt) / vt
    tx *= k
    ty *= k
  }
  let ox = tx - e * vn * nx
  let oy = ty - e * vn * ny
  let vOut = Math.hypot(ox, oy)
  if (s.cap !== undefined && vOut > s.cap) {
    ox *= s.cap / vOut
    oy *= s.cap / vOut
    vOut = s.cap
  }
  p.vx = ox + ux
  p.vy = oy + uy
  return { surface, vIn, vOut }
}

/** The surface a puck hits on the net box at a push-out with normal (nx, ny) (W3 S6). */
function netSurface(px: number, py: number, sign: number, nx: number, ny: number): PuckSurfaceName {
  const ax = px * sign
  // the front face: the posts at the ends of the mouth, the goalie's pads in it
  if (nx === -sign) return Math.abs(py) > NET_HALF_W - 0.3 ? 'post' : 'pad'
  // the side of the cage: the post near the front, the mesh and frame behind it
  if (ny !== 0) return ax < GOAL_X + 0.6 ? 'post' : 'cage'
  return 'cage'
}

/** Body sizes the puck can hit (W3 S6): skates and shin pads at the ice, the body above them. */
export const PUCK_BODY = { skateR: 1.0, skateH: 1.5, bodyR: 1.25, bodyH: 5.5, goalieR: 1.6 } as const

/**
 * W3 S6: the puck against bodies over its last step, from (x0, y0) to where it
 * is now. A skater is a circle (skates and shins at the ice, the body above);
 * the relative path is swept, so a fast puck cannot pass through a man between
 * two substeps. The first body the path meets moving into it takes the
 * contact: the puck is put back on his edge and comes off him with the body or
 * pad row. Returns the body hit and the contact, or null.
 */
export function puckOffBodies(p: Puck, x0: number, y0: number, dt: number, bodies: readonly { b: Body; goalie: boolean }[]): { b: Body; c: PuckContact } | null {
  if (p.z > PUCK_BODY.bodyH) return null
  let best: { b: Body; goalie: boolean; t: number; r: number } | null = null
  for (const it of bodies) {
    const b = it.b
    const r = it.goalie ? PUCK_BODY.goalieR : p.z <= PUCK_BODY.skateH ? PUCK_BODY.skateR : PUCK_BODY.bodyR
    // the puck relative to the body over the step
    const sx = x0 - (b.x - b.vx * dt)
    const sy = y0 - (b.y - b.vy * dt)
    const ex = p.x - b.x
    const ey = p.y - b.y
    if (Math.min(Math.abs(sx), Math.abs(ex)) > r + 8 && Math.sign(sx) === Math.sign(ex)) continue
    const dx = ex - sx
    const dy = ey - sy
    const L2 = dx * dx + dy * dy
    // first time on the segment the relative path is within r (entering the circle)
    let t: number
    const c0 = sx * sx + sy * sy - r * r
    if (c0 <= 0) continue // started inside him: moving off him (a rebound leaving the pads) - not a new contact
    if (L2 < 1e-12) continue
    const bq = sx * dx + sy * dy
    const disc = bq * bq - L2 * c0
    if (disc < 0) continue
    t = (-bq - Math.sqrt(disc)) / L2
    if (t < 0 || t > 1) continue
    if (!best || t < best.t) best = { b, goalie: it.goalie, t, r }
  }
  if (!best) return null
  const b = best.b
  // where the puck touched him (relative), then on his edge now
  const sx = x0 - (b.x - b.vx * dt)
  const sy = y0 - (b.y - b.vy * dt)
  const cx = sx + (p.x - b.x - sx) * best.t
  const cy = sy + (p.y - b.y - sy) * best.t
  const cl = Math.max(Math.hypot(cx, cy), 1e-6)
  const nx = cx / cl
  const ny = cy / cl
  const c = puckBounce(p, -nx, -ny, best.goalie ? 'pad' : 'body', b.vx, b.vy)
  if (!c) return null
  p.x = b.x + nx * (best.r + 0.05)
  p.y = b.y + ny * (best.r + 0.05)
  return { b, c }
}

/** The last contact stepPuck made (W3 S6): read right after the call. */
export const lastPuckContact: { c: PuckContact | null } = { c: null }

/**
 * Advance a free puck: friction, board and glass bounces, the net's posts and
 * cage, flight. W3 S6: each surface is a row of PUCK_SURFACE (restitution by
 * impact speed + Coulomb friction along the surface): rims ride the boards
 * around the corners at pace, hard head-on dumps die, glass is dead, posts
 * ring. Deterministic (no randomness): the path predictor (puckPath.ts) steps
 * a copy of the puck with this same function.
 */
export function stepPuck(p: Puck, dt: number): PuckStepResult {
  lastPuckContact.c = null
  if (!S6_PHYS.on) return stepPuckS5(p, dt)
  // Flight.
  if (p.z > 0 || p.vz > 0) {
    p.vz -= 32 * dt
    p.z += p.vz * dt
    if (p.z <= 0) {
      p.z = 0
      // Lands and skips: lose some speed.
      p.vz = 0
      p.vx *= 0.8
      p.vy *= 0.8
    }
  }
  const sp = Math.hypot(p.vx, p.vy)
  if (sp > 0) {
    const dec = Math.min(sp, (p.z > 0 ? 0.3 : PUCK_FRICTION) * dt)
    p.vx -= (p.vx / sp) * dec
    p.vy -= (p.vy / sp) * dec
  }
  p.x += p.vx * dt
  p.y += p.vy * dt
  const h = boardsClamp(p.x, p.y, 0.3)
  if (h.hit) {
    if (p.z > GLASS_H) return 'outOfPlay'
    p.x = h.x
    p.y = h.y
    const glass = p.z > BOARD_H
    const c = puckBounce(p, h.nx, h.ny, glass ? 'glass' : 'boards')
    if (c) lastPuckContact.c = c
    // off the glass it drops (it does not climb over it)
    if (glass) p.vz = Math.min(p.vz, 0)
  }
  for (const s of [1, -1]) {
    if (p.z > 4) continue
    const np = netPush(p.x, p.y, s, 0.2)
    if (np) {
      p.x = np.x
      p.y = np.y
      const c = puckBounce(p, -np.nx, -np.ny, netSurface(np.x, np.y, s, np.nx, np.ny))
      if (c) lastPuckContact.c = c
    }
  }
  return 'ok'
}

/** W3 S6 dev switch: off = the S5 puck (one restitution for boards and glass, a 0.86 scrub on every contact). For before/after measurement only. */
export const S6_PHYS = { on: true }

/** The S5 puck step, kept only for the S6 before/after measurement (S6_PHYS.on = false). */
function stepPuckS5(p: Puck, dt: number): PuckStepResult {
  // Flight.
  if (p.z > 0 || p.vz > 0) {
    p.vz -= 32 * dt
    p.z += p.vz * dt
    if (p.z <= 0) {
      p.z = 0
      // Lands and skips: lose some speed.
      p.vz = 0
      p.vx *= 0.8
      p.vy *= 0.8
    }
  }
  const sp = Math.hypot(p.vx, p.vy)
  if (sp > 0) {
    const dec = Math.min(sp, (p.z > 0 ? 0.3 : PUCK_FRICTION) * dt)
    p.vx -= (p.vx / sp) * dec
    p.vy -= (p.vy / sp) * dec
  }
  p.x += p.vx * dt
  p.y += p.vy * dt
  const h = boardsClamp(p.x, p.y, 0.3)
  if (h.hit) {
    if (p.z > GLASS_H) return 'outOfPlay'
    p.x = h.x
    p.y = h.y
    const vn = p.vx * h.nx + p.vy * h.ny
    if (vn > 0) {
      // Boards and glass soak up most of a head-on hit (pucks don't come off
      // the end wall at shot speed); a glancing rim keeps its pace along the wall.
      const e = p.z > BOARD_H ? 0.18 : 0.25
      p.vx -= (1 + e) * vn * h.nx
      p.vy -= (1 + e) * vn * h.ny
      p.vx *= 0.86
      p.vy *= 0.86
    }
    if (p.z > BOARD_H) p.vz = Math.min(p.vz, 0)
  }
  for (const s of [1, -1]) {
    if (p.z > 4) continue
    const np = netPush(p.x, p.y, s, 0.2)
    if (np) {
      p.x = np.x
      p.y = np.y
      const vn = p.vx * np.nx + p.vy * np.ny
      if (vn < 0) {
        p.vx -= 1.4 * vn * np.nx
        p.vy -= 1.4 * vn * np.ny
        p.vx *= 0.7
        p.vy *= 0.7
      }
    }
  }
  return 'ok'
}
