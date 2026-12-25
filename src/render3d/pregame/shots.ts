/**
 * The pregame's cameras. The show is planned ahead, so a camera that stays with a man reads his track half a second either
 * way and moves on its own smooth line: no springs, no hunting, and never a shake. Every shot is a slow move or none, and
 * they are changed by a cut.
 */
import type { CamPose } from '../camera/project'
import type { HalfPlan } from './warmup'
import { DT } from './mover'

export interface ShowShot3 { from: number; to: number; name: string; cam: (s: number, u: number) => CamPose; /** The man it is about, and what it was picked for (scout.ts). */ about?: string; rule?: 'club' | 'man' }

/** Where a man is at `s` of his part, his track smoothed over `w` seconds. */
export function trackOf(h: HalfPlan, id: string, w = 0.55): (s: number) => { x: number; z: number; yaw: number } {
  const i = h.ids.indexOf(id), X = h.x[i]!, Z = h.z[i]!, Y = h.yaw[i]!, R = Math.round(w / DT)
  return (s) => {
    const c = Math.max(0, Math.min(h.n - 1, s / DT))
    let x = 0, z = 0, sx = 0, sz = 0, tot = 0
    for (let k = -2 * R; k <= 2 * R; k++) {
      const f = Math.max(0, Math.min(h.n - 1.001, c + k)), a = Math.floor(f), u = f - a, g = Math.exp(-0.5 * (k / R) ** 2)
      x += (X[a]! + (X[a + 1]! - X[a]!) * u) * g; z += (Z[a]! + (Z[a + 1]! - Z[a]!) * u) * g
      const y = Y[a]!; sx += Math.sin(y) * g; sz += Math.cos(y) * g; tot += g
    }
    return { x: x / tot, z: z / tot, yaw: Math.atan2(sx, sz) }
  }
}
const mix = (a: number, b: number, u: number): number => a + (b - a) * u
type V = [number, number, number]
/** A slow move from one place and aim to another. */
export const move = (p0: V, l0: V, p1: V, l1: V, fov: number, fov1 = fov) => (_s: number, u: number): CamPose => ({
  px: mix(p0[0], p1[0], u), py: mix(p0[1], p1[1], u), pz: mix(p0[2], p1[2], u), lx: mix(l0[0], l1[0], u), ly: mix(l0[1], l1[1], u), lz: mix(l0[2], l1[2], u), fov: mix(fov, fov1, u),
})
/** Beside a man as he goes: `off` ft from him along a fixed direction of the rink, so the building moves behind him and the camera never swings round. */
export const beside = (at: (s: number) => { x: number; z: number }, off: V, off1: V, fov: number, ly = 3.4) => (s: number, u: number): CamPose => {
  const p = at(s), ox = mix(off[0], off1[0], u), oz = mix(off[2], off1[2], u)
  // (inside the boards, or the glass is in the picture)
  const px = Math.max(-95, Math.min(95, p.x + ox)), pz = Math.max(-38.5, Math.min(38.5, p.z + oz))
  return { px, py: mix(off[1], off1[1], u), pz, lx: p.x, ly, lz: p.z, fov }
}
/** From one spot, panning with him. */
export const watch = (at: (s: number) => { x: number; z: number }, from: V, from1: V, fov: number, ly = 3.2) => (s: number, u: number): CamPose => {
  const p = at(s)
  return { px: mix(from[0], from1[0], u), py: mix(from[1], from1[1], u), pz: mix(from[2], from1[2], u), lx: p.x, ly, lz: p.z, fov }
}
