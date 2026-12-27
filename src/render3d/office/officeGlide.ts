// The Office — fixed composed shots and the glides between them (no avatar, no free walking).
// Pure math, no three.js, so it is unit-testable and shared by the viewer and the capture harness.
//
// Shots are authored in Blender (Z-up, metres) by scripts in K:/office-lab and exported in the
// manifest; `blenderToThree` maps them into three.js space (Y-up): (x, y, z) -> (x, z, -y).

export type Vec3 = readonly [number, number, number]

export interface OfficeShot {
  /** eye position */
  pos: Vec3
  /** point the camera looks at */
  target: Vec3
  /** horizontal field of view, degrees (as authored in Blender) */
  fov: number
}

/** The hub's hotspots plus the establishing shot. */
export type OfficeShotName = 'hero' | 'computer' | 'phone' | 'trophies' | 'door' | 'window' | 'lounge' | 'board' | 'tv'
/** 'window' (round 3), 'lounge' (round 4), 'board' and 'tv' (round 5) are absent from art built before it: the viewer skips a shot its manifest lacks. */
export const OFFICE_SHOTS: readonly OfficeShotName[] = ['hero', 'computer', 'phone', 'trophies', 'door', 'window', 'lounge', 'board', 'tv']

export function blenderToThree(v: Vec3): Vec3 {
  return [v[0], v[2], -v[1]]
}

export function shotToThree(s: OfficeShot): OfficeShot {
  return { pos: blenderToThree(s.pos), target: blenderToThree(s.target), fov: s.fov }
}

/** Horizontal FOV -> vertical FOV for a given aspect (three.js cameras take vertical). */
export function verticalFov(hfovDeg: number, aspect: number): number {
  const h = (hfovDeg * Math.PI) / 180
  return (2 * Math.atan(Math.tan(h / 2) / aspect) * 180) / Math.PI
}

/** 6t^5 - 15t^4 + 10t^3: zero velocity and acceleration at both ends (no lurch at start or stop). */
export function smootherstep(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x * x * x * (x * (x * 6 - 15) + 10)
}

const lerp = (a: number, b: number, t: number): number => a * (1 - t) + b * t
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const dist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

function bezier(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 {
  const u = 1 - t
  const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t
  return [
    p0[0] * w0 + p1[0] * w1 + p2[0] * w2 + p3[0] * w3,
    p0[1] * w0 + p1[1] * w1 + p2[1] * w2 + p3[1] * w3,
    p0[2] * w0 + p1[2] * w1 + p2[2] * w2 + p3[2] * w3,
  ]
}

export interface GlideOptions {
  /** how far the path bows upward, as a fraction of the travel distance (three.js: +Y is up) */
  lift?: number
  /** index of the up axis: 1 for three.js (Y-up), 2 for Blender (Z-up) */
  upAxis?: 0 | 1 | 2
}

/** Camera state part-way through a glide from `a` to `b`; `t` in [0,1] is linear time. */
export function glideAt(a: OfficeShot, b: OfficeShot, t: number, opts: GlideOptions = {}): OfficeShot {
  const e = smootherstep(t)
  const lift = (opts.lift ?? 0.06) * dist(a.pos, b.pos)
  const up = opts.upAxis ?? 1
  const bow = (p: Vec3): Vec3 => {
    const q: [number, number, number] = [p[0], p[1], p[2]]
    q[up] += lift
    return q
  }
  const c1 = bow(lerp3(a.pos, b.pos, 1 / 3))
  const c2 = bow(lerp3(a.pos, b.pos, 2 / 3))
  // the eye leads, the aim follows a touch behind: reads as a head turn, not a dolly on rails
  const aim = smootherstep(Math.min(1, t * 1.08))
  return {
    pos: bezier(a.pos, c1, c2, b.pos, e),
    target: lerp3(a.target, b.target, aim),
    fov: lerp(a.fov, b.fov, e),
  }
}

/** Glide length scales gently with distance so a short hop is not sluggish and a long one not a snap. */
export function glideDuration(a: OfficeShot, b: OfficeShot): number {
  const d = dist(a.pos, b.pos) + 0.5 * dist(a.target, b.target)
  return Math.min(2.6, Math.max(1.1, 0.9 + d * 0.28))
}

/** A scripted tour (desk -> phone -> trophy wall -> door -> back), as timed segments with holds. */
export interface TourSegment { from: OfficeShotName; to: OfficeShotName; start: number; duration: number }

export function buildTour(shots: Record<OfficeShotName, OfficeShot>, order: readonly OfficeShotName[], hold = 1.4): { segments: TourSegment[]; length: number } {
  const segments: TourSegment[] = []
  let t = hold
  for (let i = 0; i + 1 < order.length; i++) {
    const from = order[i]!, to = order[i + 1]!
    const duration = glideDuration(shots[from], shots[to])
    segments.push({ from, to, start: t, duration })
    t += duration + hold
  }
  return { segments, length: t }
}

/** Camera at absolute tour time `time` (holds included). */
export function tourAt(shots: Record<OfficeShotName, OfficeShot>, tour: { segments: TourSegment[] }, time: number, opts: GlideOptions = {}): OfficeShot {
  const segs = tour.segments
  if (segs.length === 0) return shots.hero
  for (const s of segs) {
    if (time < s.start) return shots[s.from]
    if (time <= s.start + s.duration) return glideAt(shots[s.from], shots[s.to], (time - s.start) / s.duration, opts)
  }
  return shots[segs[segs.length - 1]!.to]
}
