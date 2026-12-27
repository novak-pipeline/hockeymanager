/**
 * The light on the building: steps, seats, aisles, walls, roof steel. It is the light the people sitting there get
 * (people.ts FAN_LIGHT): from the lamps over the ice, some thrown back up by the sheet, a little from everywhere; less the
 * further up and out. It is worked out in the surface's own shader, so the lamps that draw the men and the ice are not
 * touched by it, and it costs less than they would.
 *
 * It is also the building's dimmer: `set` takes one level for the stands, one for the signs. The show before a game asks here
 * (Rink3dRenderer.setHouse) and changes nothing else.
 */
import * as THREE from 'three'
import { OUT_FT } from './people'

/** key: from over the ice; bounce: up off the sheet; fill: from everywhere. */
export interface StandLook { key: number; bounce: number; fill: number }

const GLSL = `
uniform vec3 uStands;
varying vec3 vStand;
${OUT_FT}
vec3 standLight(vec3 p) {
  // (its own side toward us, flat: a step's edge is an edge)
  vec3 n = normalize(cross(dFdx(p), dFdy(p)));
  if (dot(n, cameraPosition - p) < 0.0) n = -n;
  vec2 q = p.xz - clamp(p.xz, vec2(-72.0, -14.5), vec2(72.0, 14.5));
  vec3 in_ = vec3(-q.x, 0.0, -q.y) / max(length(q), 1.0);
  float out_ = max(outOfRink(p.xz), 0.0);
  float key = max(dot(n, normalize(in_ * 0.62 + vec3(0.0, 0.8, 0.0))), 0.0) * mix(0.55, 1.0, exp(-max(out_ - 6.0, 0.0) / 45.0));
  float back = max(dot(n, normalize(in_ - vec3(0.0, 0.45, 0.0))), 0.0) * exp(-out_ / 40.0);
  return vec3(1.0, 0.985, 0.95) * uStands.x * key + vec3(0.92, 0.97, 1.0) * uStands.y * back + vec3(0.96, 0.98, 1.0) * uStands.z * (0.7 + 0.3 * n.y);
}`

export class StandLight {
  private readonly light = { value: new THREE.Vector3(0.5, 0.4, 0.25) }
  private look: StandLook = { key: 0.5, bounce: 0.4, fill: 0.25 }
  private stands = 1
  /** What shines by itself in the stands: its colour as built, and how much of it stays on when the house goes dark. */
  private readonly lamps: Array<{ m: THREE.MeshBasicMaterial; as: THREE.Color; least: number }> = []

  /**
   * A surface of the building. `move`: what its vertices do before they are placed (GLSL, on `transformed`) and, after a line
   * `//after//`, once they are; `head`: what that needs; `cut`: where there is none of it (GLSL, on the world place `vStand`).
   */
  surface(p: THREE.MeshBasicMaterialParameters, key: string, head = '', move = '', cut = ''): THREE.MeshBasicMaterial {
    const m = new THREE.MeshBasicMaterial({ fog: false, ...p })
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uStands = this.light
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vStand;\n${head}`).replace('#include <project_vertex>', `${move.split('//after//')[0]}
  vec4 stand_ = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  stand_ = instanceMatrix * stand_;
#endif
  vStand = (modelMatrix * stand_).xyz;
#include <project_vertex>
${move.split('//after//')[1] ?? ''}`)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL}`).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n  ${cut}`).replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= standLight(vStand);')
    }
    m.customProgramCacheKey = () => `stand-${key}`
    return m
  }

  /** How far the house is up. */
  get level(): number { return this.stands }

  lamp<T extends THREE.MeshBasicMaterial>(m: T, least = 0): T {
    this.lamps.push({ m, as: m.color.clone(), least })
    return m
  }

  /** The look's own light (artStyle.ts) and how far the house is up. */
  set(look: StandLook = this.look, stands = this.stands): void {
    this.look = look
    this.stands = stands
    this.light.value.set(look.key, look.bounce, look.fill).multiplyScalar(stands)
    for (const l of this.lamps) l.m.color.copy(l.as).multiplyScalar(1 - (1 - l.least) * (1 - stands))
  }
}
