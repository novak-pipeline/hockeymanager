/**
 * Work three.js does every frame that shows nowhere, left out (the processor is what holds most machines up):
 * - `quietBones`: every pass walks every object, and two in three are bones with nothing on them to draw;
 * - `OneShadow`: a man's shadow is one dark shape, so his parts go in one draw a light, not one each;
 * - `Parked`: men on the ice the camera does not see are not skinned, swung or drawn (their pose goes on as before).
 */
import * as THREE from 'three'
import type { AthleteRig } from './athlete'

/** Lets the passes skip the bones under `o` that carry nothing drawable. Something put on a bone later: `wakeBone` first. Returns whether `o` carries anything. */
export function quietBones(o: THREE.Object3D): boolean {
  let holds = !(o as THREE.Bone).isBone
  for (const c of o.children) if (quietBones(c)) holds = true
  if (!holds) o.visible = false
  return holds
}

/** This bone is about to carry something: the passes have to come by again. */
export function wakeBone(b: THREE.Object3D): void {
  for (let o: THREE.Object3D | null = b; (o as THREE.Bone | null)?.isBone; o = o!.parent) o!.visible = true
}

/** While the shadow maps are drawn, each of `men` is in one material, so in one draw. Only for meshes that carry lighter versions (detail.ts leaves the visor's glass out). */
export class OneShadow {
  private readonly men: Array<[THREE.Mesh, THREE.Material[]]> = []

  constructor(shadows: { render: THREE.WebGLShadowMap['render'] }, private readonly who: () => Iterable<THREE.Mesh>) {
    const render = shadows.render
    shadows.render = (...a: Parameters<typeof render>) => {
      this.men.length = 0
      for (const m of this.who()) if (Array.isArray(m.material) && m.castShadow && m.geometry.userData.levels) { this.men.push([m, m.material]); m.material = m.material[0]! }
      try { render.apply(shadows, a) } finally { for (const [m, all] of this.men) m.material = all }
    }
  }
}

/**
 * One lamp fewer that casts shadows. Before the programs are built it simply casts none. In a running game its shadow is no
 * longer drawn and counts for nothing, but the lamp stays a caster: three writes the number of casters into every lit
 * program, and building those again froze the picture for up to 16.7 s (step-freeze.mjs).
 */
export function dropShadow(l: THREE.SpotLight | THREE.DirectionalLight, running: boolean): void {
  if (!running) { l.castShadow = false; return }
  l.shadow.autoUpdate = false
  l.shadow.intensity = 0
}

/**
 * How many frames one weighing of the hold (AthleteRig.seatTop) serves: one for a man in the picture, four for one out of it.
 * (Every second or third frame for men far off was tried on 2026-12-24: 0.2 ms saved, and at the broadcast camera, where
 * everyone is far off, a stick went another way by feet now and then.) `share` = what the quality step leaves (qualityLadder.ts).
 */
export function holdEvery(parked: boolean, share: number): number {
  return Math.max(parked ? 4 : 1, Math.round(1 / share))
}

/** Far enough round a man that nothing of his, his shadow and his image in the ice included, is in a picture this does not touch (ft). */
const ROUND_FT = 10

export class Parked {
  private readonly frustum = new THREE.Frustum()
  private readonly m = new THREE.Matrix4()
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), ROUND_FT)
  private readonly put = new Map<AthleteRig, THREE.Object3D[]>()

  /** Before the frame's cloth and passes, with the camera where it draws from. */
  sort(camera: THREE.PerspectiveCamera, men: Iterable<AthleteRig>): void {
    camera.updateMatrixWorld()
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    for (const r of men) {
      this.ball.center.copy(r.root.position)
      const out = r.visible && !this.frustum.intersectsSphere(this.ball), was = this.put.get(r)
      if (out && !was) {
        const parts = [r.mesh, r.stick?.blade, r.visorMesh].filter((o): o is THREE.Mesh => !!o?.visible)
        for (const o of parts) o.visible = false
        this.put.set(r, parts)
      } else if (!out && was) {
        for (const o of was) o.visible = true
        this.put.delete(r)
      }
    }
  }

  has(r: AthleteRig): boolean { return this.put.has(r) }
}
