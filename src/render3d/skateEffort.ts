/**
 * Skating effort: the legs work when the BODY is working (docs/3D-STUDY-2026-12.md).
 *
 * The default skating holds every man under 12 ft/s in one fixed glide (rink3dRenderer.ts `coast`), whatever he
 * is doing: he gains 8 ft/s, or turns up ice, with both skates still. Here the sim's own acceleration says when
 * he pushes. Speeding up or curving = strides, quicker the harder he goes; steady or slowing down = the glide he
 * has today. Pure maths; off by default (`Rink3dRenderer.effortLegs`, harness `?effort=1`).
 */
export const EFFORT = {
  /** Push (ft/s²) where the legs start to work, and where they work in full. */
  fromFt: 3,
  fullFt: 9,
  /** A curve is worked with the legs too, at this share of a straight push. */
  turnShare: 0.55,
  /** Smoothing of the sim's velocity change (s, game time). */
  accTau: 0.1,
  /** The legs answer quickly and finish the stride they are in (half-lives of a critically damped spring, s:
   *  a plain ease yanked the parked skate into the stride on its first frame). */
  onHl: 0.09,
  offHl: 0.2,
  /** Full L+R cycles a second at full push (a start is short quick steps; cruising keeps strideRateHz). */
  hardHz: 1.45,
  /** Below this speed (ft/s) he is standing: no strides on the spot. */
  standFt: 1.5,
  moveFt: 4,
}

export interface SkateEffort {
  ax: number
  az: number
  vx: number
  vz: number
  /** 0 = glide, 1 = driving. */
  drive: number
  driveVel: number
  fresh: boolean
}
export const newSkateEffort = (): SkateEffort => ({ ax: 0, az: 0, vx: 0, vz: 0, drive: 0, driveVel: 0, fresh: true })

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Step one skater (velocity in game ft/s, game-time dt); returns and stores how hard his legs work, 0..1. */
export function stepSkateEffort(s: SkateEffort, vx: number, vz: number, dt: number): number {
  if (s.fresh || !(dt > 0)) {
    if (s.fresh || dt === 0) { s.vx = vx; s.vz = vz }
    s.fresh = false
    return s.drive
  }
  const k = 1 - Math.exp(-dt / EFFORT.accTau)
  s.ax += ((vx - s.vx) / dt - s.ax) * k
  s.az += ((vz - s.vz) / dt - s.az) * k
  s.vx = vx
  s.vz = vz
  const v = Math.hypot(vx, vz)
  const ux = v > 0.1 ? vx / v : 0
  const uz = v > 0.1 ? vz / v : 0
  const along = s.ax * ux + s.az * uz
  const across = Math.abs(s.ax * uz - s.az * ux)
  // slowing down is the edges' work, not a push: it takes the curve's share away with it
  const push = along >= 0 ? Math.hypot(along, across * EFFORT.turnShare) : Math.max(0, across * EFFORT.turnShare + along)
  const want = smooth(EFFORT.fromFt, EFFORT.fullFt, push) * smooth(EFFORT.standFt, EFFORT.moveFt, v)
  const y = (2 * Math.LN2) / (want > s.drive ? EFFORT.onHl : EFFORT.offHl)
  const j0 = s.drive - want
  const j1 = s.driveVel + j0 * y
  const e = Math.exp(-y * dt)
  s.drive = Math.min(1, Math.max(0, e * (j0 + j1 * dt) + want))
  s.driveVel = e * (s.driveVel - j1 * y * dt)
  return s.drive
}

/** Stride cadence (cycles/s) with the push in it: never slower than the ground he covers asks for. */
export const effortRateHz = (cruiseHz: number, drive: number): number => Math.max(cruiseHz, cruiseHz + (EFFORT.hardHz - cruiseHz) * drive)
