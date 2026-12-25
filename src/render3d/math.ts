/**
 * Pure math helpers for the 3D rink renderer — no THREE dependency so they can
 * be unit-tested in a Node environment.
 *
 * Coordinate conventions
 * ──────────────────────
 * Domain: normalized rink space  x ∈ [-1,1] (left→right goal), y ∈ [-1,1]
 * World:  three.js scene (y-up)   wx = x*100, wz = y*42.5  (1 unit = 1 ft)
 */

/** Convert normalized rink x → world X (feet along the length). */
export function normXtoWorld(nx: number): number {
  return nx * 100
}

/** Convert normalized rink y → world Z (feet across the width). */
export function normYtoWorld(ny: number): number {
  return ny * 42.5
}

/** Convert a normalized {x,y} pair to a {wx, wz} world pair. */
export function normToWorld(nx: number, ny: number): { wx: number; wz: number } {
  return { wx: normXtoWorld(nx), wz: normYtoWorld(ny) }
}

// ── critically-damped spring follow ─────────────────────────────────────────

/** Root of (1+x)·e^(−x) = ½ — converts a half-life into ω for critical damping. */
const CRIT_HALF_LIFE_X = 1.6783469900166612

export interface Spring1D {
  pos: number
  vel: number
}

/**
 * Step a critically-damped spring toward `target` in `dt` seconds.
 * `halfLife` is the approximate time for the gap to halve (seconds).
 * Returns the updated spring state — caller reassigns or mutates.
 */
export function springStep(
  spring: Spring1D,
  target: number,
  dt: number,
  halfLife: number
): Spring1D {
  if (dt <= 0) return spring
  // EXACT critically-damped solution x(t) = (y0 + (v0 + ω·y0)·t)·e^(−ωt).
  // (The previous closed form dropped the ω·y0·t term, which made it
  // under-damped: it overshot moving targets — a camera/player wobble source.)
  // ω is chosen so a step gap really halves in `halfLife`: (1+x)e^(−x) = ½ → x ≈ 1.678.
  const omega = CRIT_HALF_LIFE_X / halfLife
  const exp = Math.exp(-omega * dt)
  const y0 = spring.pos - target
  const j1 = spring.vel + omega * y0
  const newPos = target + (y0 + j1 * dt) * exp
  const newVel = (spring.vel - omega * j1 * dt) * exp
  return { pos: newPos, vel: newVel }
}

/**
 * How far ahead of a moving target to aim a `springStep` follower so it sits ON
 * the target instead of trailing it (seconds of the target's velocity). A
 * critically damped spring chasing a target at constant speed v settles
 * v × 2/ω behind it (2/ω = 2·halfLife/1.678 ≈ 0.095 s at the skaters' 0.08 s):
 * aiming it that far ahead along the target's own velocity cancels the lag and
 * keeps the spring's smoothing of jumps and jitter.
 */
export function springLeadS(halfLife: number, dt = 0): number {
  // (stepped once a frame, the spring sees the target arrive a step at a time,
  // which already takes half a frame of travel off its lag)
  return Math.max(0, (2 * halfLife) / CRIT_HALF_LIFE_X - dt / 2)
}

/**
 * The skaters' follower lead (rink3dRenderer updatePose): the target's velocity
 * is read off its own frame-to-frame motion, capped at a skater's top speed
 * (a jump in the stream is not a velocity) and eased over `velTau` s (the 4 Hz
 * spline's knots are kinks, not pushes).
 */
export const FOLLOW_LEAD = { velTau: 0.1, jumpFt: 0.5 } as const

/** The follower lead's state: the target last frame and its eased velocity (world ft, ft per wall s). */
export interface FollowLead {
  x: number
  z: number
  vx: number
  vz: number
}

/**
 * One frame of the follower lead: the target's eased velocity from its step
 * since last frame. A step longer than a skater covers in the frame (`maxSpeed`
 * ft per GAME s, + `jumpFt`) is a jump in the stream (a seek, a hand-over, a
 * contact), not motion: the velocity resets and the spring alone smooths it.
 * `dt` wall s, `gameDt` the game s it covers (gameStepDt).
 */
export function followLeadStep(prev: FollowLead | null | undefined, tx: number, tz: number, dt: number, gameDt: number, maxSpeed: number, velTau: number = FOLLOW_LEAD.velTau): FollowLead {
  if (!prev || dt <= 0) return { x: tx, z: tz, vx: 0, vz: 0 }
  const sx = tx - prev.x
  const sz = tz - prev.z
  const step = Math.hypot(sx, sz)
  if (step > maxSpeed * gameDt + FOLLOW_LEAD.jumpFt) return { x: tx, z: tz, vx: 0, vz: 0 }
  let vx = sx / dt
  let vz = sz / dt
  const cap = (maxSpeed * gameDt) / dt
  if (step / dt > cap) {
    vx *= (cap * dt) / step
    vz *= (cap * dt) / step
  }
  return { x: tx, z: tz, vx: emaStep(prev.vx, vx, dt, velTau), vz: emaStep(prev.vz, vz, dt, velTau) }
}

/**
 * Snap a spring immediately to a value with zero velocity.
 * Use on seek or camera-mode switch to avoid rubber-band flight.
 */
export function snapSpring(value: number): Spring1D {
  return { pos: value, vel: 0 }
}

// ── angle helpers ────────────────────────────────────────────────────────────

/** Wrap an angle to [-π, π]. */
export function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI
  while (a < -Math.PI) a += 2 * Math.PI
  return a
}

/**
 * Damped angle follow — spring-steps an angle spring toward `target` while
 * always taking the shortest angular path.
 */
export function angleSpringStep(
  spring: Spring1D,
  target: number,
  dt: number,
  halfLife: number
): Spring1D {
  const delta = wrapAngle(target - spring.pos)
  const adjusted = spring.pos + delta
  const next = springStep({ pos: adjusted, vel: spring.vel }, spring.pos + delta, dt, halfLife)
  return { pos: wrapAngle(next.pos), vel: next.vel }
}

/**
 * Clamp how fast an orientation can turn in one frame.
 * `maxRateRadPerSec` prevents 180° body-whips when a player direction reverses.
 * Returns the new angle after applying at most maxRate * dt rotation toward target.
 */
export function clampTurnRate(
  current: number,
  target: number,
  dt: number,
  maxRateRadPerSec: number
): number {
  const delta = wrapAngle(target - current)
  const maxDelta = maxRateRadPerSec * dt
  const clamped = Math.max(-maxDelta, Math.min(maxDelta, delta))
  return wrapAngle(current + clamped)
}

// ── jersey-number hash ───────────────────────────────────────────────────────

/**
 * Deterministic jersey number 1–99 from a PlayerId string.
 * Stable across frames so the number never flickers during a game.
 */
export function jerseyNumber(playerId: string): number {
  let h = 5381
  for (let i = 0; i < playerId.length; i++) {
    h = (h * 33) ^ playerId.charCodeAt(i)
    h = h >>> 0
  }
  return (h % 99) + 1
}

// ── event-cue extraction ─────────────────────────────────────────────────────

import type { GameStream } from '@domain'
import { isEvent } from '@domain'
import { playAbsT } from '@domain'

export type CueKind = 'shot' | 'save' | 'goal' | 'hit'

export interface EventCue {
  kind: CueKind
  absT: number
  /** Normalized rink x-coordinate of the event (for net side detection). */
  nx: number
  /** Normalized rink y-coordinate. */
  ny: number
  /** PlayerId of the primary actor (scorer, goalie, hitter). */
  actorId: string
}

/** Extract cue timestamps from a GameStream using the same absTime convention as timeline.ts. */
export function extractCues(stream: GameStream): EventCue[] {
  const cues: EventCue[] = []
  for (const ev of stream) {
    if (isEvent(ev, 'shot')) {
      cues.push({
        kind: 'shot',
        absT: playAbsT(ev),
        nx: ev.from.x,
        ny: ev.from.y,
        actorId: ev.shooter
      })
    } else if (isEvent(ev, 'save')) {
      cues.push({
        kind: 'save',
        absT: playAbsT(ev),
        nx: ev.pos.x,
        ny: ev.pos.y,
        actorId: ev.goalie
      })
    } else if (isEvent(ev, 'goal')) {
      cues.push({
        kind: 'goal',
        absT: playAbsT(ev),
        nx: ev.pos.x,
        ny: ev.pos.y,
        actorId: ev.scorer
      })
    } else if (isEvent(ev, 'hit')) {
      cues.push({
        kind: 'hit',
        absT: playAbsT(ev),
        nx: ev.pos.x,
        ny: ev.pos.y,
        actorId: ev.by
      })
    }
  }
  return cues
}

// ── camera target helpers ────────────────────────────────────────────────────

/** 'action' = the broadcast camera on a longer lens; 'helmet' = from a chosen player's eyes (camera/helmet.ts). */
export type CameraPreset = 'director' | 'broadcast' | 'action' | 'overhead' | 'endzone' | 'follow' | 'helmet'

export interface CameraTarget {
  px: number
  py: number
  pz: number
  lx: number
  ly: number
  lz: number
}

/**
 * Endzone side selection with hysteresis.
 *
 * Returns +1 (positive-X net / right end) or -1 (negative-X net / left end).
 * Only flips when the puck crosses CENTER-ICE (±hysteresisThreshold feet from
 * center), which prevents camera thrashing in the neutral zone.
 *
 * State is managed by the caller:
 *   - pass currentSide (the last returned value)
 *   - pass puckWx (world X of puck)
 * Returns the new side (may equal currentSide if no flip occurred).
 */
export function endzoneChooseEnd(
  currentSide: 1 | -1,
  puckWx: number,
  hysteresisThreshold = 15
): 1 | -1 {
  // Only commit to a new side once the puck has clearly crossed center ice.
  if (puckWx > hysteresisThreshold) return 1
  if (puckWx < -hysteresisThreshold) return -1
  return currentSide
}

/**
 * Compute camera world-position and look-at for each preset.
 *
 * broadcast  — elevated side view with damped x-follow of the puck.
 * overhead   — true top-down, as high as it takes to have both nets in the picture (overheadFraming).
 * endzone    — behind the current attacking net; endzoneActiveSide must be
 *              updated separately via endzoneChooseEnd before calling.
 * follow     — behind-and-above the puck carrier along their velocity vector;
 *              carrierAngle is the carrier's world-space Y-rotation (radians).
 *
 * Positions in world feet (1 unit = 1 ft).
 */
export function cameraTargetFor(
  preset: CameraPreset,
  puckWx: number,
  opts: {
    endzoneActiveSide?: 1 | -1
    carrierAngle?: number
    carrierWx?: number
    carrierWz?: number
    /** Play-focus Z (across the ice) — broadcast tilts slightly toward it. */
    puckWz?: number
  } = {}
): CameraTarget {
  switch (preset) {
    case 'broadcast':
    case 'director':
    case 'action':
    case 'helmet': {
      // Zone framing (audit D3, FILM-STUDY B1) — see broadcastFraming. The
      // lens is aspect-dependent; this returns the pose only.
      const { fov: _fov, ...pose } = broadcastFraming(puckWx, opts.puckWz ?? 0, 0, 16 / 9)
      return pose
    }

    case 'overhead': {
      return overheadFraming(puckWx, 2.35)
    }

    case 'endzone': {
      // High in the end stands behind the net the play is in (side +1 = the
      // right end, looking toward -X). It used to sit at y 14 just behind the
      // boards, so the glass cap rail cut across the frame at head height and
      // the video board's underside hung in the top of the shot (audit D2).
      // Now: 12 ft back of the end boards and 30 ft up, pitched 30° down onto
      // the zone — the near glass passes just under the frame, every ray looks
      // down so the board (bottom edge ~53 ft up) never enters it, and the
      // crease is in shot.
      const side = opts.endzoneActiveSide ?? -1
      const wz = opts.puckWz ?? 0
      return { px: side * 112, py: 30, pz: wz * 0.15, lx: side * 60, ly: 0, lz: wz * 0.4 }
    }

    case 'follow': {
      // Behind-and-above the play along a HEADING. The renderer passes a
      // smoothed, rate-limited heading of the play (never the carrier's body
      // facing, which flipped on every turn and change of carrier → 180°
      // orbits at up to 3,856°/s, audit D1).
      // fallback to puck position if no carrier info.
      const angle = opts.carrierAngle ?? 0
      const wx = opts.carrierWx ?? puckWx
      const wz = opts.carrierWz ?? 0
      // 28ft back along the -velocity direction, 12ft up
      const backDist = 28
      const upY = 12
      const bx = wx - Math.sin(angle) * backDist
      const bz = wz - Math.cos(angle) * backDist
      // Clamp camera inside rink bounds (boards at ±101ft X, ±43.5ft Z)
      // (round the corners too: square ones put it 11 ft behind the glass there)
      const { x: clampedBx, z: clampedBz } = clampToRink(bx, bz, -1)
      return {
        px: clampedBx, py: upY, pz: clampedBz,
        lx: wx, ly: 1, lz: wz
      }
    }
  }
}

/** Half the ice the overhead picture always has along the rink (ft): what a 16 : 9 picture has from the old 110 ft, so the men are as big as they were. */
const OVERHEAD_HALF_FT = 81
/** ... and as far as it needs to see at the end the play is in: the boards and a little of what is behind them (ft). */
const OVERHEAD_END_FT = 104

/**
 * How the overhead camera follows (rink3dRenderer CAMERA_TUNING): it aims where the puck will be, off the tape, and takes about that long to
 * get there. Trailing the puck it lost it 312 times in three games, at every hard clear.
 */
export const OVERHEAD_FOLLOW = { aheadS: 1.5, tauX: 0.8, tauZ: 0.8, maxFocusSpeed: 60, springHL: 0.8 } as const

/**
 * The overhead camera for a picture this wide: straight down. At 110 ft a 2.35 : 1 picture had the whole rink; the match picture is up to 16 : 9
 * since December and lost 19 ft at each end, the nets with the men round them. Both nets at once made
 * the men an eighth smaller, so it stays down and goes with the play instead: from the blue line in, the net at that end is in the picture,
 * with the ice behind it when the play is there. The far net may be out.
 */
export function overheadFraming(focusX: number, aspect: number): CameraTarget {
  const across = Math.tan((cameraFovFor('overhead') * Math.PI) / 360) * Math.max(0.5, aspect)
  const py = Math.max(110, OVERHEAD_HALF_FT / across)
  const travel = Math.max(0, OVERHEAD_END_FT - py * across)
  const most = Math.max(10, travel)
  const fx = Math.max(-most, Math.min(most, focusX * Math.max(0.1, travel / 45)))
  return { px: fx, py, pz: 0, lx: fx, ly: 0, lz: 0 }
}

/** Vertical field of view (degrees) per camera preset — broadcast is a long lens. */
export function cameraFovFor(preset: CameraPreset): number {
  switch (preset) {
    case 'helmet': return 72
    case 'action':
    case 'director':
    case 'broadcast': return 25 // nominal (16:9); the live lens comes from broadcastFraming
    case 'overhead': return 45
    case 'endzone': return 55
    case 'follow': return 55
  }
}

/**
 * Goal-celebration framing: the same broadcast side, lower and tighter on the
 * scorer. Blended in by celebrationWeight (pose.ts) — never a hard cut.
 */
export function celebrationTarget(spotWx: number, spotWz: number): CameraTarget & { fov: number } {
  // A modest push-in along the SAME high side angle as the game camera
  // (broadcastFraming's pitch), a little closer and on a longer lens.
  // (It used to drop to y 34 at z −92 — down in the lower bowl, with fans
  // filling the bottom of the frame once the game shot was zone-framed.)
  // Nothing here moves while the cue plays.
  const pitch = (BROADCAST_FRAME.pitchDeg * Math.PI) / 180
  const dist = 80
  const lz = spotWz
  return {
    px: spotWx * 0.6,
    py: dist * Math.sin(pitch),
    pz: lz - dist * Math.cos(pitch),
    lx: spotWx,
    ly: 2,
    lz,
    fov: 16,
  }
}

// ── play-focus smoothing helpers ─────────────────────────────────────────────

/**
 * Apply a deadzone around a reference center.
 *
 * If |value - center| is below `threshold`, returns `center` unchanged —
 * micro-movements inside the deadzone are suppressed so stationary cycles do
 * not cause camera jitter.  Once the value escapes the deadzone it is returned
 * as-is; the caller's spring then eases toward it naturally.
 *
 * `center` should be the spring's current position (camX.pos etc.), not a
 * fixed origin, so the deadzone travels with the camera.
 */
export function applyDeadzone(value: number, center: number, threshold: number): number {
  if (threshold <= 0) return value
  return Math.abs(value - center) < threshold ? center : value
}

/**
 * Soft dead-band follow: returns the point the focus should move toward so
 * that it trails `value` by at most `band`. Unlike applyDeadzone (a hard
 * step the moment the band is escaped → stop/start "stick-slip" pans), this
 * is continuous — the pan eases in from zero as the play leaves the band.
 */
export function softDeadzone(value: number, center: number, band: number): number {
  if (band <= 0) return value
  const d = value - center
  if (d > band) return value - band
  if (d < -band) return value + band
  return center
}

/**
 * Exponential moving average step — simpler alternative to a full spring when
 * only position (no velocity) matters.  Alpha is the per-second blend factor;
 * the effective time constant τ ≈ 1/alpha (in seconds).
 *
 * alpha = 1 − exp(−dt / tau)  gives framerate-independent behaviour.
 *
 * Use this for the play-focus smoother layer that sits between the raw puck
 * position and the camera spring, giving a longer time constant (~0.5 s) with
 * a single scalar state.
 */
export function emaStep(current: number, target: number, dt: number, tau: number): number {
  if (dt <= 0 || tau <= 0) return current
  const alpha = 1 - Math.exp(-dt / tau)
  return current + alpha * (target - current)
}

/**
 * Clamp the magnitude of a value to `maxSpeed` feet per second, given `dt`.
 * Prevents the camera from moving faster than a sane rate even if the spring
 * overshoots (e.g. on the very first frame after an oversized dt).
 */
export function clampSpeed(current: number, next: number, dt: number, maxFtPerSec: number): number {
  if (dt <= 0) return next
  const maxDelta = maxFtPerSec * dt
  const delta = next - current
  if (Math.abs(delta) <= maxDelta) return next
  return current + Math.sign(delta) * maxDelta
}

// ── skating animation helpers ────────────────────────────────────────────────

/**
 * Body bob offset (y) for a skater based on elapsed time and speed.
 * Returns exactly 0 at speed 0 — no idle bouncing.
 */
export function skaterBob(time: number, speed: number): number {
  if (speed <= 0) return 0
  // Bob frequency scales linearly with speed; magnitude ramps up with speed.
  return Math.sin(time * 8 * speed) * 0.08 * Math.min(1, speed)
}

/** Leg swing angle for a skater (oscillates around 0, scaled by speed). */
export function legSwingAngle(time: number, speed: number): number {
  if (speed <= 0) return 0
  return Math.sin(time * 8 * speed) * 0.4 * Math.min(1, speed)
}

/**
 * World-space offset for the puck when carried, relative to the carrier's
 * body center.  Places the puck at the stick blade side rather than body
 * center, 1 ft to the right (from the player's perspective) and ~3 ft ahead.
 *
 * Returns {dx, dz} in world feet; caller rotates by the carrier's Y angle.
 */
export function puckCarriedOffset(angle: number, side: 1 | -1 = 1): { dx: number; dz: number } {
  // Stick is on the player's right side (positive local X) and slightly ahead.
  // Local-space offset: right = +1 ft, forward = +3 ft along facing direction.
  // (athlete.ts CARRY_BLADE: the blade sits ~4 ft out front at a ~45° lie)
  // side −1: a right-handed shooter carries it on his right (athlete.ts mirrorPose)
  const localX = 1.0 * side
  const localZ = 4.1
  const sin = Math.sin(angle)
  const cos = Math.cos(angle)
  return {
    dx: localX * cos + localZ * sin,
    dz: -localX * sin + localZ * cos,
  }
}

/**
 * Where a carried puck is DRAWN relative to the sim's (2026-10-31, the lance):
 * the agent engine carries it ~2.3 ft dead ahead of the body, and a stick bent
 * to it there pointed straight out in front of him. Drawn a little to his
 * forehand side and out, rocking side to side (stickhandling, ~1.4 Hz), the
 * stick crosses his body to it. Root frame, forehand side positive (ft); the
 * whole offset stays inside VT17's 1 ft drawn-vs-sim bound.
 */
// (2026-11-04, rubric line 12: a little further out - ahead 0.3 -> 0.55, maxOff 0.75 -> 0.9 ft,
// still inside VT17's 1 ft drawn-vs-sim bound - so the shaft from the hip reaches it at a real lie)
// (2026-12-06: the engine now carries it 2.9 ft ahead and 0.9 ft to his forehand side itself
// (physics.ts CARRY_AHEAD_FT / CARRY_FORE_FT), so the picture adds little: ahead 0.55 -> 0.15)
// (... and sideMin 1.15 -> 1.5: where the two-handed hold's own blade lies, so the stick turns little to it)
export const CARRY_DRAW = { sideMin: 1.5, ahead: 0.15, sway: 0.25, hz: 1.4, maxOff: 0.9 } as const
/**
 * The drawn carried puck in his root frame (authored left-handed: +x = his
 * forehand side, +z = his front), from the sim's (same frame) at game time t.
 */
export function carryDraw(id: string, t: number, simX: number, simZ: number): { x: number; z: number } {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  const ph = ((h >>> 0) % 628) / 100
  const sway = CARRY_DRAW.sway * Math.sin(t * Math.PI * 2 * CARRY_DRAW.hz + ph)
  let dx = Math.max(simX, CARRY_DRAW.sideMin) + sway - simX
  let dz = CARRY_DRAW.ahead
  const l = Math.hypot(dx, dz)
  if (l > CARRY_DRAW.maxOff) {
    dx *= CARRY_DRAW.maxOff / l
    dz *= CARRY_DRAW.maxOff / l
  }
  return { x: simX + dx, z: simZ + dz }
}
// ── rendered puck tracking ───────────────────────────────────────────────────

/**
 * The drawn puck TRACKS its target (the stream puck when loose, the carrier's
 * blade when carried). It used to ride a 0.08 s critically damped spring, and a
 * spring's steady-state lag is speed × ~0.095 s — a 130 ft/s shot was drawn
 * 12+ ft behind the real one (up to 27 ft), so saves and receptions happened
 * before the puck arrived (audit C2).
 *
 * Now: position = target + a correction that only exists across a HANDOFF
 * (the target switching between carried and loose, or to a new carrier). The
 * correction decays with a short half-life, so a pass leaving the blade blends
 * over a few frames but never trails. A handoff bigger than `snapFt` (a
 * stoppage reset, a seek) just snaps.
 *
 * W3 S8 (reel S7, VT20): a FREE puck (key '') is never drawn faster than its
 * target moves. A pass or a rim leaving a blade the swing drew a little behind
 * the sim's puck bled that correction off on top of the puck's own travel, so
 * the drawn puck sped up 12 ft/s in the frames after the release with nothing
 * touching it. Now its step is capped at the target's step (plus a slow
 * `PUCK_CATCHUP_FTS` creep, so a puck that has stopped still settles onto the
 * sim's): the correction bleeds off as the puck slows, never as a burst.
 */
export interface PuckTrack {
  x: number
  z: number
  /** Handoff correction still to bleed off (rendered − target). */
  cx: number
  cz: number
  /** Identity of the current target: carrier id, or '' when loose. */
  key: string
}

export const PUCK_HANDOFF_HL = 0.05
/** (12 let go of a pass still on the drawn blade while the sim's was 14 ft on its way: the puck was there in one picture. It catches up in flight.) */
export const PUCK_HANDOFF_SNAP_FT = 16
/** A free puck's drawn step may exceed its target's by at most this speed (ft/s) while a correction bleeds off. */
export const PUCK_CATCHUP_FTS = 3
/**
 * ...and may bleed the correction off at up to this share of the target's own
 * step (2026-10-31): a shot leaving the drawn blade merges onto the sim's
 * flight within a few feet instead of flying the whole way parallel to it.
 */
export const PUCK_MERGE_FRAC = 0.25

/** Preserve the last step of the incoming pass on possession change. Only
 * the residual drawing error, never the pass velocity, needs easing. */
export function pickupStep(s: PuckTrack, tx: number, tz: number, key: string, dt: number): PuckTrack {
  const step = Math.hypot(tx - (s.x - s.cx), tz - (s.z - s.cz))
  if (s.key !== '' || dt <= 0 || step > 140 * dt + 0.5) return puckTrackStep(s, tx, tz, key, dt)
  return puckTrackStep({ ...s, key }, tx, tz, key, dt)
}

export function puckTrackStep(
  s: PuckTrack,
  tx: number,
  tz: number,
  key: string,
  dt: number,
  hl = PUCK_HANDOFF_HL,
  snapFt = PUCK_HANDOFF_SNAP_FT,
): PuckTrack {
  if (dt <= 0) return { x: tx, z: tz, cx: 0, cz: 0, key }
  let cx = s.cx
  let cz = s.cz
  // where the target was last frame (the drawn puck minus its correction)
  const ptx = s.x - s.cx
  const ptz = s.z - s.cz
  let snapped = false
  if (key !== s.key) {
    // re-base the correction so the drawn puck is continuous across the switch
    cx = s.x - tx
    cz = s.z - tz
    if (Math.hypot(cx, cz) > snapFt) {
      cx = cz = 0
      snapped = true
    }
  }
  const k = Math.pow(0.5, dt / hl)
  cx *= k
  cz *= k
  if (Math.abs(cx) < 1e-3) cx = 0
  if (Math.abs(cz) < 1e-3) cz = 0
  let x = tx + cx
  let z = tz + cz
  if (key === '' && !snapped && (cx !== 0 || cz !== 0)) {
    // a free puck: no faster than the sim's (VT20)
    const tStep = key === s.key ? Math.hypot(tx - ptx, tz - ptz) : Infinity
    const dStep = Math.hypot(x - s.x, z - s.z)
    const cap = tStep + PUCK_CATCHUP_FTS * dt
    if (dStep > cap && Number.isFinite(cap)) {
      // the correction bled this frame (old - new), split along / across the target's travel:
      // along it only at the creep (never faster than the sim's puck), across it also at
      // PUCK_MERGE_FRAC of the travel (a shot leaving the blade merges onto its flight)
      const ux = tStep > 1e-9 ? (tx - ptx) / tStep : 0
      const uz = tStep > 1e-9 ? (tz - ptz) / tStep : 0
      const ox = key === s.key ? s.cx : s.x - tx
      const oz = key === s.key ? s.cz : s.z - tz
      const rx = ox - cx
      const rz = oz - cz
      let ra = rx * ux + rz * uz
      let px = rx - ra * ux
      let pz = rz - ra * uz
      ra = Math.min(tStep, Math.max(ra, -PUCK_CATCHUP_FTS * dt))
      const pAllow = PUCK_MERGE_FRAC * tStep + PUCK_CATCHUP_FTS * dt
      const pl = Math.hypot(px, pz)
      if (pl > pAllow) {
        px *= pAllow / pl
        pz *= pAllow / pl
      }
      // ... and the drawn step's length stays within the creep of the target's
      const nx = ox - (ra * ux + px)
      const nz = oz - (ra * uz + pz)
      x = tx + nx
      z = tz + nz
      const d2 = Math.hypot(x - s.x, z - s.z)
      const cap2 = Math.hypot(cap, PUCK_MERGE_FRAC * tStep)
      if (d2 > cap2) {
        x = s.x + ((x - s.x) / d2) * cap2
        z = s.z + ((z - s.z) / d2) * cap2
      }
      cx = x - tx
      cz = z - tz
    }
  }
  return { x, z, cx, cz, key }
}

/**
 * Keep a point (world ft) on the sheet: inside the boards' rounded rectangle
 * (half-length 100, half-width 42.5, 28 ft corners), `inset` ft in from them
 * (a puck's radius). W3 S8, VT20: the drawn puck never leaves the rink.
 */
export function clampToRink(x: number, z: number, inset = 0.2, halfL = 100, halfW = 42.5, r = 28): { x: number; z: number } {
  const L = halfL - inset
  const W = halfW - inset
  const R = r - inset
  let ax = Math.min(Math.abs(x), L)
  let az = Math.min(Math.abs(z), W)
  const cx = L - R
  const cz = W - R
  if (ax > cx && az > cz) {
    const dx = ax - cx
    const dz = az - cz
    const d = Math.hypot(dx, dz)
    if (d > R) {
      ax = cx + (dx / d) * R
      az = cz + (dz / d) * R
    }
  }
  return { x: Math.sign(x) * ax || 0, z: Math.sign(z) * az || 0 }
}

/**
 * The GAME time a rendered frame covers: wall dt × the playback rate while the
 * clock runs. W3 S8 (reel S7, VT2): the skater speed cap ("nothing skates
 * faster than a skater") was applied per WALL second, so in the dead time the
 * viewer fast-forwards (the post-goal change) two men who came on at their
 * door and skated to the faceoff in the sim were drawn crawling after them at
 * 40 ft/s of wall time - 68 ft behind when live play resumed.
 */
export function gameStepDt(wallDt: number, speed: number, playing: boolean): number {
  return playing ? wallDt * Math.max(1, speed) : wallDt
}

// ── camera angular-speed guard ───────────────────────────────────────────────

/**
 * Cap how fast the camera's look direction may yaw (rad/s). Returns the look
 * point to use: `look` itself, or `look` swung back around the camera toward
 * `prevYaw` so the turn this frame is at most `maxRate · dt`. `prevYaw` null
 * (a cut / first frame) passes through. Pitch and look distance are kept.
 */
export function capLookYaw(
  cam: { x: number; z: number },
  look: { x: number; z: number },
  prevYaw: number | null,
  dt: number,
  maxRate: number,
): { x: number; z: number; yaw: number } {
  const dx = look.x - cam.x
  const dz = look.z - cam.z
  const yaw = Math.atan2(dx, dz)
  if (prevYaw === null || dt <= 0) return { x: look.x, z: look.z, yaw }
  const d = wrapAngle(yaw - prevYaw)
  const max = maxRate * dt
  if (Math.abs(d) <= max) return { x: look.x, z: look.z, yaw }
  const y2 = prevYaw + Math.sign(d) * max
  const r = Math.hypot(dx, dz)
  return { x: cam.x + Math.sin(y2) * r, z: cam.z + Math.cos(y2) * r, yaw: y2 }
}

/**
 * The follow camera's heading of play: turns toward the direction the play is
 * travelling at no more than `maxRate` rad/s (an eased, bounded pan), and
 * reports a CUT when the play has reversed (> `cutAngle` away) for `cutAfter`
 * seconds — a reversal is a cut to the other side, like TV, not a whip-orbit.
 */
export interface FollowHeading {
  yaw: number
  /** Seconds the target has been beyond the cut angle. */
  reversedFor: number
}
export function followHeadingStep(
  h: FollowHeading,
  targetYaw: number | null,
  dt: number,
  maxRate = (35 * Math.PI) / 180,
  cutAngle = (120 * Math.PI) / 180,
  cutAfter = 0.8,
): FollowHeading & { cut: boolean } {
  if (targetYaw === null || dt <= 0) return { ...h, reversedFor: 0, cut: false }
  const d = wrapAngle(targetYaw - h.yaw)
  if (Math.abs(d) > cutAngle) {
    const reversedFor = h.reversedFor + dt
    if (reversedFor >= cutAfter) return { yaw: wrapAngle(targetYaw), reversedFor: 0, cut: true }
    return { yaw: h.yaw, reversedFor, cut: false }
  }
  // ease toward the target (1 s time constant), never faster than maxRate
  const want = d * (1 - Math.exp(-dt / 1.0))
  const max = maxRate * dt
  return { yaw: wrapAngle(h.yaw + Math.max(-max, Math.min(max, want))), reversedFor: 0, cut: false }
}

// ── broadcast zone framing ───────────────────────────────────────────────────

/**
 * The main game camera, framed the way the TV "high home" camera frames hockey
 * (FILM-STUDY B1): a high side angle ~28° down, ONE ZONE of ice across the
 * frame (~80 ft in a zone, ~92 ft through the neutral zone) rather than the
 * whole rink, the play kept in the middle of the frame and the frame kept
 * inside the rink (it never looks past the end boards at the crowd).
 *
 * It used to be a fixed 30° lens from (0.3x, 50, −100) panning to 0.8x: the
 * action sat small in a corner, 30–45% of the frame was crowd, skaters were
 * ~50–60 px tall and the puck left the frame 6–7% of the time (audit D3,
 * F-16).
 *
 * `leadX` is a small, pre-smoothed lead in the direction of play (ft).
 * `aspect` is the viewport's width/height: the lens is chosen for the WIDTH
 * of ice, then widened if needed so the near boards stay in frame.
 */
export const BROADCAST_FRAME = {
  pitchDeg: 28,
  dist: 108,
  widthZoneFt: 80,
  widthNeutralFt: 92,
  minVfovDeg: 20,
  /** |look x| limit: the frame's far edge stops just past the end boards. */
  lookClampX: 76,
  /** How much the camera body trucks with the play (the rest is pan). */
  truck: 0.6,
  /**
   * The frame's bottom edge never lands nearer the camera than this (ft; the
   * near boards are at −42.5). Just INSIDE the boards: a ray to the ice at the
   * boards passes through the first rows of the near crowd, which then filled
   * the bottom of the frame.
   */
  nearEdgeZ: -38,
} as const

export function broadcastFraming(focusX: number, focusZ: number, leadX: number, aspect: number): CameraTarget & { fov: number } {
  const B = BROADCAST_FRAME
  const lx = Math.max(-B.lookClampX, Math.min(B.lookClampX, focusX + leadX))
  const pitch = (B.pitchDeg * Math.PI) / 180
  const px = lx * B.truck
  const py = B.dist * Math.sin(pitch)
  const back = B.dist * Math.cos(pitch)
  // (the look distance doesn't depend on lz: the rig moves with it)
  const D = Math.hypot(lx - px, py, back)
  // zone play frames tighter than neutral-zone play (smooth in between)
  const k = Math.max(0, Math.min(1, (Math.abs(lx) - 25) / 20))
  const kk = k * k * (3 - 2 * k)
  const width = B.widthNeutralFt + (B.widthZoneFt - B.widthNeutralFt) * kk
  const halfH = Math.atan(width / 2 / D)
  const vfov = Math.max(B.minVfovDeg, (2 * Math.atan(Math.tan(halfH) / Math.max(0.5, aspect)) * 180) / Math.PI)
  // Across the ice: follow the play all the way (perspective squeezes the far
  // 20 ft into the top of the frame, so anything less leaves far-boards play
  // on the top edge), but never so far toward the
  // near boards that the bottom of the frame fills with the near crowd — the
  // frame's bottom edge stays at or inside z = NEAR_EDGE_Z (just past the
  // near boards, so skaters on the near wall are still in).
  const bottomRay = pitch + (vfov * Math.PI) / 360
  const lzMin = B.nearEdgeZ + back - py / Math.tan(bottomRay)
  const lz = Math.max(lzMin, Math.max(-38, Math.min(38, focusZ)))
  const pz = lz - back
  return { px, py, pz, lx, ly: 0, lz, fov: vfov }
}
