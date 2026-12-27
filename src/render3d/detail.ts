/**
 * Lighter versions of the new skater for when he is small (docs/SKATER-REWORK.md). They are shorter lists of triangles over the
 * same points (scripts/blender/skater/lighter.mjs), kept in one index after the full one; which list is drawn is settled
 * at the moment of each draw, by how tall he stands in that picture. Everybody else who reads the geometry finds the
 * full man, first in the list, exactly as before.
 */
import * as THREE from 'three'

export const DETAIL = {
  on: true,
  /** Standing taller than this in the picture (px) he is the full mesh; under the second he is the lightest. */
  px: [340, 150] as [number, number],
  /** A weaker quality step turns to the lighter ones sooner. */
  sooner: 1,
  /** He has to pass a line by this share before he changes back, or he would flicker on it. */
  hold: 0.08,
}

/** Per level, by material index: that group's run in the shared index. Level 0 is the full man. */
export type DetailLevels = Array<Array<{ start: number; count: number } | undefined>>

export function levelFor(px: number, now: number): number {
  if (!DETAIL.on) return 0
  let level = 0
  DETAIL.px.forEach((line, i) => { if (px < line * DETAIL.sooner * (now > i ? 1 + DETAIL.hold : 1)) level = i + 1 })
  return level
}

const HEIGHT = 6
const eye = new THREE.Vector3(), view = new THREE.Vector4()

/** How tall a man at `mesh` stands in the picture now being drawn (px). */
export function heightPx(renderer: Pick<THREE.WebGLRenderer, 'getCurrentViewport'>, camera: THREE.Camera, mesh: THREE.Object3D): number {
  eye.setFromMatrixPosition(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
  const p = camera.projectionMatrix.elements, w = p[11] === 0 ? 1 : Math.max(0.1, -eye.z)
  return (HEIGHT * p[5]! * renderer.getCurrentViewport(view).w) / 2 / w
}

type Run = { start: number; count: number; materialIndex?: number }

/** Lets `mesh` draw the level its size asks for. The geometry carries the levels in userData.levels, or he stays whole. */
export function drawBySize(mesh: THREE.Mesh, shadeless = -1): void {
  let level = 0, seen = -1, by: THREE.Camera | null = null
  const draw = (g: THREE.BufferGeometry, group: Run | null, at: number, none: boolean, but = -1): void => {
    const levels = g.userData.levels as DetailLevels | undefined
    if (levels && at > 0) {
      const runs = levels[Math.min(at, levels.length - 1)]!, own = group && runs[group.materialIndex!]
      let start = Infinity, end = 0
      runs.forEach((r, i) => { if (r && i !== but) { start = Math.min(start, r.start); end = Math.max(end, r.start + r.count) } }) // (a goalie has no visor: a gap in the list)
      g.setDrawRange(start, end - start)
      if (own) { group.start = own.start; group.count = own.count }
    }
    if (none) g.drawRange.count = 0
  }
  const whole = (g: THREE.BufferGeometry, group: Run | null): void => {
    const own = group && (g.userData.levels as DetailLevels | undefined)?.[0]![group.materialIndex!]
    if (own) { group.start = own.start; group.count = own.count }
    g.setDrawRange(0, (g.userData.full as number | undefined) ?? Infinity)
  }
  // (what a run of triangles belongs to is put back at once: gestures, gloves and the helmet camera read the full man)
  mesh.onBeforeRender = (r, _s, camera, g, _m, group) => {
    // (one look at his size a pass, not one for each of his parts)
    const n = r.info?.render.frame ?? -1
    if (n < 0 || n !== seen || by !== camera) { seen = n; by = camera; level = levelFor(heightPx(r, camera, mesh), level) }
    draw(g, group as unknown as Run | null, level, false)
  }
  mesh.onAfterRender = (_r, _s, _c, g, _m, group) => whole(g, group as unknown as Run | null)
  // his shadow is soft: the lighter ones cast the same (in one draw when lessWork.ts asks for it: no group, and the glass left out)
  mesh.onBeforeShadow = (_r, _o, _c, _s, g, _m, group) => draw(g, group as unknown as Run | null, DETAIL.on ? Math.max(1, level) : 0, !!group && (group as unknown as Run).materialIndex === shadeless, group ? -1 : shadeless)
  mesh.onAfterShadow = (_r, _o, _c, _s, g, _m, group) => whole(g, group as unknown as Run | null)
}
