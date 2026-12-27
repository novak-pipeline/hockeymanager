/**
 * W3 S7: a camera pose and where a world point lands on its screen — the same
 * pinhole THREE.PerspectiveCamera.lookAt draws (up = +y), with no THREE, so
 * the framing rules and the offline VT9 harness can project without a scene.
 */

export interface CamPose {
  px: number
  py: number
  pz: number
  lx: number
  ly: number
  lz: number
  /** Vertical field of view, degrees. */
  fov: number
}

export interface Ndc {
  /** −1 … 1 across the screen (left → right); outside = off screen. */
  x: number
  /** −1 … 1 up the screen (bottom → top). */
  y: number
  /** In front of the camera. */
  front: boolean
}

/** Normalized device coordinates of world point (x, y, z) for `pose` at `aspect` (w/h). */
export function projectNdc(pose: CamPose, aspect: number, x: number, y: number, z: number): Ndc {
  let fx = pose.lx - pose.px
  let fy = pose.ly - pose.py
  let fz = pose.lz - pose.pz
  const fl = Math.hypot(fx, fy, fz) || 1
  fx /= fl
  fy /= fl
  fz /= fl
  // right = f × up(0,1,0)
  let rx = -fz
  let rz = fx
  const rl = Math.hypot(rx, rz) || 1
  rx /= rl
  rz /= rl
  // up' = r × f
  const ux = -rz * fy
  const uy = rz * fx - rx * fz
  const uz = rx * fy
  const dx = x - pose.px
  const dy = y - pose.py
  const dz = z - pose.pz
  const cz = dx * fx + dy * fy + dz * fz
  const cx = dx * rx + dz * rz
  const cy = dx * ux + dy * uy + dz * uz
  const tv = Math.tan((pose.fov * Math.PI) / 360)
  const th = tv * aspect
  if (cz <= 1e-6) return { x: Infinity, y: Infinity, front: false }
  return { x: cx / (cz * th), y: cy / (cz * tv), front: true }
}

/** Inside the centred box of half-size `m` (1 = the whole screen). */
export function inBox(n: Ndc, mx: number, my = mx): boolean {
  return n.front && Math.abs(n.x) <= mx && Math.abs(n.y) <= my
}

/** A limb, a hand, a head or a trunk: a line with a thickness (world ft). */
export interface BodyPart { ax: number; ay: number; az: number; bx: number; by: number; bz: number; r: number }

/** How much of the picture (0..1) the one part that hides the most of it covers, on a grid of sight lines. */
export function largestCover(pose: CamPose, aspect: number, parts: readonly BodyPart[], nx = 24, ny = 14): number {
  const fl = Math.hypot(pose.lx - pose.px, pose.ly - pose.py, pose.lz - pose.pz) || 1
  const f = [(pose.lx - pose.px) / fl, (pose.ly - pose.py) / fl, (pose.lz - pose.pz) / fl] as const
  const rl = Math.hypot(f[2], f[0]) || 1
  const r = [-f[2] / rl, 0, f[0] / rl] as const
  const u = [-r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1]] as const
  const tv = Math.tan((pose.fov * Math.PI) / 360)
  let most = 0
  for (const p of parts) {
    // in the camera's own frame (right, up, ahead)
    const to = (x: number, y: number, z: number): [number, number, number] => {
      const d = [x - pose.px, y - pose.py, z - pose.pz] as const
      return [d[0] * r[0] + d[2] * r[2], d[0] * u[0] + d[1] * u[1] + d[2] * u[2], d[0] * f[0] + d[1] * f[1] + d[2] * f[2]]
    }
    const a = to(p.ax, p.ay, p.az)
    const b = to(p.bx, p.by, p.bz)
    if (Math.max(a[2], b[2]) + p.r <= 0) continue
    let hit = 0
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const sx = (((i + 0.5) / nx) * 2 - 1) * tv * aspect
      const sy = (((j + 0.5) / ny) * 2 - 1) * tv
      const l = Math.hypot(sx, sy, 1)
      // nearest the sight line passes to the part: along it a few steps are plenty for a limb
      for (let k = 0; k <= 4; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / 4
        const y = a[1] + ((b[1] - a[1]) * k) / 4
        const z = a[2] + ((b[2] - a[2]) * k) / 4
        const t = Math.max(0, (x * sx + y * sy + z) / l)
        if (Math.hypot(x - (sx * t) / l, y - (sy * t) / l, z - t / l) < p.r) { hit++; break }
      }
    }
    most = Math.max(most, hit / (nx * ny))
  }
  return most
}
