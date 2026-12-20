/**
 * The helmet camera: the game from one man's eyes (owner, 2026-12-15: "select a player and it's like first person").
 *
 * His head bone gives the place. Bolted straight to it the picture shook with every stride, so the eye rides his
 * skates (exact) plus his head's offset from them on a short spring, and the view is turned by a spring of its own
 * toward what he would be looking at: the puck, or up ice past it when it is on his own stick. A neck only turns so
 * far, so the view stays within NECK of the way his chest faces. Pure (no THREE).
 */
import { springStep, snapSpring, type Spring1D } from '../math'
import type { CamPose } from './project'

export const HELMET = {
  fovDeg: 78,
  /** The eye's place from the head bone, in his facing frame (ft): just ahead of the visor, up at eye height. */
  forwardFt: 0.5,
  upFt: 0.24,
  /** Half-lives (s): the head's offset, the view's turn and tilt. */
  offsetHl: 0.07,
  yawHl: 0.13,
  pitchHl: 0.18,
  /** How far the view may turn from the way he faces (rad) and tilt down / up (rad). */
  neck: 1.15,
  down: -0.62,
  up: 0.16,
  /** With the puck he looks this far up ice (ft). */
  aheadFt: 34,
  /** ...and tilts down this far (rad), so his own blade and the puck on it are in the picture. */
  carryTilt: -0.26,
  /**
   * ...and further when the puck is in tight to his feet: it is never lower in the picture than this (rad under the
   * middle). With the puck the lens opens by `carryWiden` (deg), or his own stick sat right on the bottom edge.
   */
  carryLow: 0.68,
  carryWiden: 13,
  widenHl: 0.25,
} as const

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

export interface HelmetInput {
  dt: number
  /** His skates (world ft), the way he faces (rad about +Y, 0 = +Z) and his head bone (world ft). */
  root: { x: number; z: number }
  facing: number
  head: { x: number; y: number; z: number }
  puck: { x: number; y: number; z: number }
  hasPuck: boolean
  /** The net he attacks (world x). */
  netX: number
  signalWeight?: number
  signalPitch?: number
  signalYaw?: number
  raised?: number
  /** A linesman bent over the dot for a drop (0..1): he looks straight down at it, further than a man skating tilts his head. */
  bent?: number
}

export class HelmetCamera {
  private ox: Spring1D = snapSpring(0)
  private oy: Spring1D = snapSpring(5.5)
  private oz: Spring1D = snapSpring(0)
  private yaw: Spring1D = snapSpring(0)
  private pitch: Spring1D = snapSpring(0)
  private wide: Spring1D = snapSpring(0)
  private who: string | null = null
  /** True on the step that changed man (a cut). */
  cut = false

  reset(): void {
    this.who = null
  }

  step(who: string, inp: HelmetInput): CamPose {
    this.cut = who !== this.who
    const off = { x: inp.head.x - inp.root.x, y: inp.head.y, z: inp.head.z - inp.root.z }
    const ex = inp.root.x + off.x
    const ez = inp.root.z + off.z
    const far = { x: inp.root.x + Math.sin(inp.facing) * HELMET.aheadFt, z: inp.root.z + Math.cos(inp.facing) * HELMET.aheadFt }
    // with the puck: up ice, half toward the net he is going at; without it: the puck
    const at = inp.hasPuck
      ? { x: far.x + (inp.netX - far.x) * 0.5, y: 2, z: far.z * 0.5 }
      : inp.puck
    const dx = at.x - ex
    const dz = at.z - ez
    const bent = inp.bent ?? 0
    const d = Math.max(4 - 2.8 * bent, Math.hypot(dx, dz))
    const turn = Math.hypot(dx, dz) > 1.5 ? wrap(Math.atan2(dx, dz) - inp.facing) : 0
    const w = inp.signalWeight ?? 0
    const up = inp.raised ?? 0
    const yaw = inp.facing - w * (inp.signalYaw ?? 0.12 + 0.1 * up) + (1 - w) * Math.max(-HELMET.neck, Math.min(HELMET.neck, turn))
    const px0 = ex + Math.sin(inp.facing) * HELMET.forwardFt
    const pz0 = ez + Math.cos(inp.facing) * HELMET.forwardFt
    const drop = Math.atan2(inp.puck.y - off.y - HELMET.upFt, Math.max(1, Math.hypot(inp.puck.x - px0, inp.puck.z - pz0)))
    const carry = Math.min(HELMET.carryTilt, drop + HELMET.carryLow)
    const wide = inp.hasPuck ? 1 : 0
    const pitch = w * (inp.signalPitch ?? 0.83 * up - 0.46) + (1 - w) * Math.max(HELMET.down - 0.36 * bent, Math.min(HELMET.up, inp.hasPuck ? carry : Math.atan2(at.y - off.y, d)))
    if (this.cut) {
      this.who = who
      this.ox = snapSpring(off.x)
      this.oy = snapSpring(off.y)
      this.oz = snapSpring(off.z)
      this.yaw = snapSpring(yaw)
      this.pitch = snapSpring(pitch)
      this.wide = snapSpring(wide)
    } else if (inp.dt > 0) {
      this.ox = springStep(this.ox, off.x, inp.dt, HELMET.offsetHl)
      this.oy = springStep(this.oy, off.y, inp.dt, HELMET.offsetHl)
      this.oz = springStep(this.oz, off.z, inp.dt, HELMET.offsetHl)
      this.yaw = springStep(this.yaw, this.yaw.pos + wrap(yaw - this.yaw.pos), inp.dt, HELMET.yawHl)
      this.pitch = springStep(this.pitch, pitch, inp.dt, HELMET.pitchHl)
      this.wide = springStep(this.wide, wide, inp.dt, HELMET.widenHl)
    }
    const sy = Math.sin(this.yaw.pos)
    const cy = Math.cos(this.yaw.pos)
    // Clear the jersey when looking straight down at a shin.
    const forward = HELMET.forwardFt + w * Math.max(0, -this.pitch.pos - 1)
    const px = inp.root.x + this.ox.pos + sy * forward
    const py = this.oy.pos + HELMET.upFt
    const pz = inp.root.z + this.oz.pos + cy * forward
    const c = Math.cos(this.pitch.pos) * 20
    return { px, py, pz, lx: px + sy * c, ly: py + Math.sin(this.pitch.pos) * 20, lz: pz + cy * c, fov: HELMET.fovDeg + Math.max(14 * w, HELMET.carryWiden * this.wide.pos) }
  }
}
