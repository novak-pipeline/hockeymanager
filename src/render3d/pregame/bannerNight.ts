/**
 * Banner night: the first home game after a title. In the dark house the club stands in an arc at centre ice with its back to the
 * picture, last spring's banner goes up out of a pool of light in front of it, and then it comes to its place in the rafters. The path
 * of the banner, the men, the cameras and the lamps are here; the show (show.ts) puts them in its running order.
 */
import * as THREE from 'three'
import type { HalfPlan } from './warmup'
import type { LightState, Spot } from './lightShow'
import { move, type ShowShot3 } from './shots'
import { DT } from './mover'

/** How big a banner is, ft (arena.ts hangs them the same). */
export const BANNER_W = 11, BANNER_H = BANNER_W * (416 / 256)
/** Where the banner is and how brightly it is lit. */
export interface BannerNow { x: number; y: number; z: number; /** Its slow swing about the bar it hangs from (rad). */ swing: number; k: number }
/** Its place in the rafters. */
export interface Slot { x: number; y: number; z: number }

const ease = (a: number, b: number, s: number): number => { const k = Math.max(0, Math.min(1, (s - a) / (b - a))); return k * k * (3 - 2 * k) }
const mix = (a: number, b: number, k: number): number => a + (b - a) * k
/** The arc the club stands on, round the place the banner leaves the ice, and how far apart the men are. */
const ARC_FT = 23, STEP = 3.75 / ARC_FT, UP_Z = 27
/** Shares of the part: when the picture goes to the whole house, and when up among the banners. */
const WIDE_AT = 0.42, TOP_AT = 0.64

/** The club round the banner: everybody in his place and looking at it. */
export function bannerHalf(side: 'home' | 'away', ids: readonly string[], goalie: string, end: -1 | 1, secs: number): HalfPlan {
  const n = Math.round(secs / DT) + 1, X = 26 * end
  const h: HalfPlan = { side, goalie, ids: [...ids], n, x: [], z: [], yaw: [], pucks: [], shots: [], passes: [], bodies: [], caught: null, stream: [], quiet: [{ from: 0, to: secs }] }
  ids.forEach((_, i) => {
    const a = (i - (ids.length - 1) / 2) * STEP
    h.x.push(new Float32Array(n).fill(X + Math.sin(a) * ARC_FT)); h.z.push(new Float32Array(n).fill(UP_Z - Math.cos(a) * ARC_FT)); h.yaw.push(new Float32Array(n).fill(-a))
  })
  return h
}

/** The banner `s` seconds into the part: off the ice, up through the dark, and (behind a cut) into its place. */
export function bannerAt(s: number, secs: number, end: -1 | 1, slot: Slot): BannerNow {
  const k = ease(0.2, 1.4, s), top = secs * TOP_AT, swing = 0.035 * Math.sin(s * 1.3) * (1 - 0.8 * ease(secs * 0.8, secs, s))
  if (s >= top) return { x: slot.x, y: mix(slot.y - 15, slot.y, ease(top - 1.2, secs - Math.min(1.6, secs * 0.14), s)), z: slot.z, swing, k: 1 }
  // (straight up on its wires, slowly away and then at one pace)
  const u = Math.max(0, s - 0.8), v = 52 / (top - 0.8 - 0.75)
  return { x: 26 * end, y: BANNER_H / 2 + 1.2 + (u < 1.5 ? (v * u * u) / 3 : v * (u - 0.75)), z: UP_Z, swing, k }
}

export function bannerShots(from: number, secs: number, end: -1 | 1, slot: Slot): ShowShot3[] {
  const X = 26 * end, a = from + secs * WIDE_AT, b = from + secs * TOP_AT, inward = slot.x > 60 ? -1 : 1
  return [
    // (low behind the men, the banner going up over their heads)
    { from, to: a, name: 'banner-ice', cam: (s, u) => ({ px: X - (9 - 3 * u) * end, py: 5.2 - 0.8 * u, pz: -22 - 3 * u, lx: X, ly: mix(9, bannerAt(s, secs, end, slot).y * 0.62, ease(0, 0.5, u)), lz: UP_Z, fov: 46 + 6 * u }) },
    { from: a, to: b, name: 'banner-house', cam: (s, u) => ({ px: X + (60 - 3 * u) * end, py: 15 + 2 * u, pz: -27, lx: X + 4 * end, ly: bannerAt(s, secs, end, slot).y * 0.62, lz: UP_Z - 4, fov: 52 }) },
    { from: b, to: from + secs, name: 'banner-home', cam: move([slot.x + 15 * inward, slot.y - 13, slot.z - 46], [slot.x + 2 * inward, slot.y - 3, slot.z], [slot.x + 11 * inward, slot.y - 11, slot.z - 42], [slot.x + 1 * inward, slot.y - 1, slot.z], 38) },
  ]
}

export function bannerLight(s: number, secs: number, end: -1 | 1, slot: Slot, club: THREE.Color, white: THREE.Color): LightState {
  const b = bannerAt(s, secs, end, slot), X = 26 * end, top = s >= secs * TOP_AT, on = ease(0, 1.2, s)
  const on2 = (x: number, z: number, wide: number, k: number, color: THREE.Color): Spot => ({ x, z, ax: b.x, az: b.z, ay: b.y, wide, k: k * on, color, beam: 1 })
  const spots: Spot[] = [
    // (one lamp over the men from the far side, so each has a bright edge; one weak one from behind the lens, or they are holes in the dark)
    { x: X + 10 * end, z: 44, ax: X, az: 8, wide: 52, k: 0.85 * on, color: white, beam: 0 },
    { x: X - 20 * end, z: -40, ax: X, az: 6, wide: 58, k: 0.24 * on, color: white, beam: 0 },
    { x: X - 34 * end, z: 20, ax: X, az: UP_Z, wide: 24, k: 0.5 * on, color: club, beam: 0 },
  ]
  // (the followers: on the banner all the way up)
  if (!top) spots.push(on2(X - 40, -8, 15, 0.8, white), on2(X + 40, -8, 15, 0.8, white), on2(X, -34, 13, 0.5, club))
  return { dark: 1, bowl: top ? 0.72 : 0.97, picture: 0, s: s + 3, spots }
}

/** Cloth, not paper: under a lamp even a black banner has folds in it. */
function cloth(paint: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas'), w = (c.width = paint.width), h = (c.height = paint.height), x = c.getContext('2d')!, g = x.createLinearGradient(0, 0, w, 0), d = x.createLinearGradient(0, 0, 0, h)
  x.drawImage(paint, 0, 0)
  for (let i = 0; i <= 24; i++) g.addColorStop(i / 24, `rgba(255,250,240,${(0.065 + 0.035 * Math.sin(i * 1.15) + 0.02 * Math.sin(i * 2.9)).toFixed(3)})`)
  x.fillStyle = g; x.fillRect(0, 0, w, h)
  d.addColorStop(0, 'rgba(255,250,240,0.1)'); d.addColorStop(0.5, 'rgba(255,250,240,0)'); d.addColorStop(1, 'rgba(0,0,0,0.18)')
  x.fillStyle = d; x.fillRect(0, 0, w, h)
  return c
}

/** The one banner that moves; the rafters show it as one of theirs when it has got there. */
export class RisingBanner {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  constructor(canvas: HTMLCanvasElement) {
    const map = new THREE.CanvasTexture(cloth(canvas))
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(BANNER_W, BANNER_H), new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, fog: false }))
    this.mesh.name = 'rising-banner'
    this.mesh.visible = false
  }
  /** The same banner with the club's crest on it, when that has loaded late. */
  repaint(canvas: HTMLCanvasElement): void { this.mesh.material.map!.image = cloth(canvas); this.mesh.material.map!.needsUpdate = true }
  place(b: BannerNow | null): void {
    this.mesh.visible = !!b
    if (!b) return
    // (it swings from its top edge)
    this.mesh.rotation.set(b.swing, Math.PI, 0)
    this.mesh.position.set(b.x, b.y + (BANNER_H / 2) * (1 - Math.cos(b.swing)), b.z + (BANNER_H / 2) * Math.sin(b.swing))
    this.mesh.material.color.setScalar(0.06 + 0.94 * b.k)
    this.mesh.updateMatrix(); this.mesh.updateMatrixWorld(true)
  }
  end(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.map?.dispose(); this.mesh.material.dispose() }
}
