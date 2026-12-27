/**
 * What the building does to the light on a man, on top of the lamps that are drawn as lamps: the white sheet throws light up
 * under his sweater, seat and chin, strongest near the ice, and the rows of lamps over the far stands put a soft edge on
 * his shoulders and helmet. Without them he looks cut out and laid on the picture.
 */
import * as THREE from 'three'

export interface ManLight {
  /** Light off the ice (1 = as measured against the sheet), and the height (ft) by which about a third of it is left. */
  bounce: number
  bounceFt: number
  /** The edge from the far lamps, and how thin it is. */
  edge: number
  edgeThin: number
}

/** One set of numbers for every man: change them and all follow. */
export class ManLighting {
  readonly uniform = { value: new THREE.Vector4(0, 4, 0, 3) }
  private look: ManLight | undefined
  /** `level`: how far the lamps are up that this light comes from (1 = as in play). */
  set(s: ManLight | undefined = this.look, level = 1): void {
    this.look = s
    this.uniform.value.set((s?.bounce ?? 0) * level, s?.bounceFt ?? 4, (s?.edge ?? 0) * level, s?.edgeThin ?? 3)
  }

  /** Patch a man's material, after whatever it already does. */
  patch(m: THREE.MeshStandardMaterial): void {
    if (m.userData.manLit || m.transparent) return
    m.userData.manLit = true
    const prev = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m)
    m.onBeforeCompile = (shader, r) => {
      prev(shader, r)
      shader.uniforms.uMan = this.uniform
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uMan;')
        .replace('#include <opaque_fragment>', `{
  vec3 nW = inverseTransformDirection(normal, viewMatrix);
  vec3 toEye = (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
  float up = cameraPosition.y - toEye.y;
  toEye = normalize(toEye);
  // (black cloth still has a nap that takes some light, or a dark kit is one flat shape)
  vec3 cloth = min(diffuseColor.rgb, vec3(0.6)) + 0.012;
  // (a surface that looks down sees nothing but lit ice; one that looks sideways sees half of it)
  float sees = 0.5 - 0.5 * nW.y;
  outgoingLight += cloth * vec3(0.95, 0.98, 1.03) * uMan.x * sees * sees * exp(-max(up, 0.0) / uMan.y);
  // lamps over the stands behind him, seen from here: only what turns away and upward catches them
  vec3 far = normalize(vec3(-toEye.x, 0.55 * length(toEye.xz) + 0.35, -toEye.z));
  float turn = pow(1.0 - clamp(dot(nW, toEye), 0.0, 1.0), uMan.w);
  outgoingLight += (cloth * 0.5 + 0.03) * vec3(0.97, 0.99, 1.04) * uMan.z * turn * smoothstep(0.05, 0.85, dot(nW, far));
}
#include <opaque_fragment>`)
    }
    m.customProgramCacheKey = () => `${key()}|man`
    m.needsUpdate = true
  }
}
