/**
 * Body dynamics: the weight a keyed pose lacks. The sim gives every skater a
 * real velocity; when it CHANGES (a start, a stop, a cut, a deke, a hit) the
 * torso is thrown by it and settles like a mass on a spring over the hips,
 * instead of holding the cycle's fixed lean. Only the change is felt: a steady
 * turn or a steady stride already has its lean (pose.ts), so the slow part of
 * the acceleration is taken out and the spring rests at zero.
 *
 * Pure (no THREE): unit-tested in bodyDynamics.test.ts.
 */

export interface BodyDyn {
  /** last frame's velocity (game ft/s, world) */
  vx: number
  vz: number
  /** the acceleration, eased (ft/s², his own frame: forward, to his left), and its slow part */
  aF: number
  aL: number
  slowF: number
  slowL: number
  /** the torso's throw: forward lean and roll to his left (rad), with their rates */
  pitch: number
  pitchV: number
  roll: number
  rollV: number
  fresh: boolean
}

export const BODY_DYN = {
  /** rad of lean per ft/s² of sudden acceleration, and the most it may throw him */
  pitchK: 0.01,
  rollK: 0.012,
  max: 0.26,
  /** the spring: how fast it swings (Hz) and how soon it settles (1 = no overshoot) */
  hz: 1.9,
  damp: 0.5,
  /** how fast the acceleration is read (s) and how slowly its steady part is forgotten (s) */
  accelTau: 0.07,
  slowTau: 0.7,
  /** an acceleration past this is a teleport (a seek, a line change), not a push (ft/s²) */
  spikeFt: 90,
} as const

export const newBodyDyn = (): BodyDyn => ({ vx: 0, vz: 0, aF: 0, aL: 0, slowF: 0, slowL: 0, pitch: 0, pitchV: 0, roll: 0, rollV: 0, fresh: true })

const clamp = (x: number, m: number): number => Math.max(-m, Math.min(m, x))

/**
 * One frame. `vx, vz` his velocity now (game ft/s, world), `angle` the way he
 * faces (rad, 0 = +z), `dt` game seconds. Returns the same state, stepped.
 */
export function stepBodyDyn(s: BodyDyn, vx: number, vz: number, angle: number, dt: number): BodyDyn {
  if (dt <= 0) return s
  if (s.fresh) {
    s.vx = vx
    s.vz = vz
    s.fresh = false
    return s
  }
  const ax = (vx - s.vx) / dt
  const az = (vz - s.vz) / dt
  s.vx = vx
  s.vz = vz
  if (Math.hypot(ax, az) > BODY_DYN.spikeFt) return s
  // his frame: forward (sin a, cos a), his left (cos a, -sin a)
  const sn = Math.sin(angle)
  const cs = Math.cos(angle)
  const kA = 1 - Math.exp(-dt / BODY_DYN.accelTau)
  s.aF += (ax * sn + az * cs - s.aF) * kA
  s.aL += (ax * cs - az * sn - s.aL) * kA
  const kS = 1 - Math.exp(-dt / BODY_DYN.slowTau)
  s.slowF += (s.aF - s.slowF) * kS
  s.slowL += (s.aL - s.slowL) * kS
  const tp = clamp((s.aF - s.slowF) * BODY_DYN.pitchK, BODY_DYN.max)
  const tr = clamp((s.aL - s.slowL) * BODY_DYN.rollK, BODY_DYN.max)
  // an underdamped spring, in small steps (a long frame must not blow it up)
  const w = 2 * Math.PI * BODY_DYN.hz
  const n = Math.max(1, Math.ceil(dt / 0.008))
  const h = dt / n
  for (let i = 0; i < n; i++) {
    s.pitchV += (-2 * BODY_DYN.damp * w * s.pitchV - w * w * (s.pitch - tp)) * h
    s.pitch += s.pitchV * h
    s.rollV += (-2 * BODY_DYN.damp * w * s.rollV - w * w * (s.roll - tr)) * h
    s.roll += s.rollV * h
  }
  s.pitch = clamp(s.pitch, BODY_DYN.max * 1.3)
  s.roll = clamp(s.roll, BODY_DYN.max * 1.3)
  return s
}
