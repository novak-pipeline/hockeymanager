/**
 * What a visor mirrors (docs/handoff/player-model.md): one picture of the empty building all round, taken from centre ice once the
 * arena is up, so the boards, the glass and the crowd slide over the plastic as he turns. Taken once: nothing is drawn a frame.
 */
import * as THREE from 'three'

export interface ArenaMirror {
  picture: { value: THREE.CubeTexture | null }
  /** 1 once there is a picture to look up (and the machine can afford it). */
  on: { value: number }
  /** How far the lamps are up (Rink3dRenderer.setHouse); the picture itself is taken with the house lit. */
  level: { value: number }
}
export const noMirror = (): ArenaMirror => ({ picture: { value: null }, on: { value: 0 }, level: { value: 1 } })

const SIZE = 256, EYE = 5.5

/** Draws the building, without the men, into `m`. `keep` = what stands in the picture; lights always do. */
export function takeArena(renderer: THREE.WebGLRenderer, scene: THREE.Scene, keep: THREE.Object3D, m: ArenaMirror): THREE.WebGLCubeRenderTarget {
  const rt = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
  const cam = new THREE.CubeCamera(0.5, 700, rt), hidden: THREE.Object3D[] = [], shadows = renderer.shadowMap.autoUpdate
  for (const o of scene.children) if (o !== keep && !(o as THREE.Light).isLight && o.visible) { o.visible = false; hidden.push(o) }
  cam.position.set(0, EYE, 0)
  renderer.shadowMap.autoUpdate = false
  try { cam.update(renderer, scene) } finally {
    renderer.shadowMap.autoUpdate = shadows
    for (const o of hidden) o.visible = true
  }
  m.picture.value = rt.texture
  m.on.value = 1
  return rt
}

/** `arenaSeen(at, to)`: what is seen from world point `at` along `to`. The picture was taken at centre ice, so the way there is found on the walls. */
export const ARENA_MIRROR = `uniform samplerCube tArena;
uniform float uArena;
uniform float uArenaUp;
vec3 arenaSeen(vec3 at, vec3 to) {
  vec3 far_ = (vec3(sign(to.x) * 105.0, to.y > 0.0 ? 95.0 : 0.0, sign(to.z) * 50.0) - at) / (to + vec3(equal(to, vec3(0.0))) * 1e-4);
  return textureCube(tArena, at + to * max(0.0, min(far_.x, min(far_.y, far_.z))) - vec3(0.0, ${EYE.toFixed(1)}, 0.0)).rgb;
}`
