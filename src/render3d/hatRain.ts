/**
 * The hats of a hat trick, drawn: caps and toques in one instanced draw, each with its own soft shade on the ice under it.
 * Where every hat is comes from render2d/hats.ts (the tape and the clock), so this holds nothing between two pictures.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { HAT_CLOTH, HATS, hatAt, type Hat, type HatPose, type HatTrick } from '../render2d/hats'

/** Drawn a little larger than life (a cap is 11 in from peak to back): from the wide camera it is a handful of pixels. */
const SCALE = 1.3
const TALL = 0.42

const part = (g: THREE.BufferGeometry, n: number): THREE.BufferGeometry => {
  const f = g.index ? g.toNonIndexed() : g
  f.deleteAttribute('uv')
  f.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(f.getAttribute('position').count).fill(n), 1))
  return f
}

/** Parts: 0 crown and 1 peak of a cap, 2 dome and 3 turn-up of a toque, 4 the shade under either. */
export function hatGeometry(): THREE.BufferGeometry {
  const dome = (h: number, r = 0.3): THREE.BufferGeometry => new THREE.SphereGeometry(r, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, h / r, 1.12)
  // (open at the bottom: from below the inside shows, a shade darker)
  const crown = dome(0.38)
  const peak = new THREE.CylinderGeometry(0.29, 0.29, 0.03, 12, 1, false, -Math.PI / 2, Math.PI).scale(1, 1, 1.15).rotateX(0.13).translate(0, 0.035, 0.22)
  const button = new THREE.SphereGeometry(0.035, 5, 3).translate(0, 0.385, 0)
  // a plain patch on the front, no mark of anybody's
  const patch = new THREE.CircleGeometry(0.1, 8).rotateX(-0.62).translate(0, 0.21, 0.31)
  const wool = dome(0.46, 0.29)
  const band = new THREE.CylinderGeometry(0.31, 0.32, 0.15, 12, 1, true).scale(1, 1, 1.1).translate(0, 0.08, 0)
  const pom = new THREE.IcosahedronGeometry(0.1, 0).translate(0, 0.5, 0)
  const shade = new THREE.CircleGeometry(0.5, 12).rotateX(-Math.PI / 2)
  return mergeGeometries([part(shade, 4), part(crown, 0), part(peak, 1), part(button, 1), part(patch, 1), part(wool, 2), part(band, 3), part(pom, 3)])!
}

export class HatRain {
  readonly mesh: THREE.InstancedMesh
  private readonly second: THREE.InstancedBufferAttribute
  /** x, z, how big and how dark the shade is. */
  private readonly shade: THREE.InstancedBufferAttribute
  private readonly kind: THREE.InstancedBufferAttribute
  private dressed: Hat[] | null = null
  private club: readonly number[] = []
  private readonly pose: HatPose = { x: 0, y: 0, z: 0, yaw: 0, tilt: 0, air: false }

  constructor() {
    const max = HATS.home.n
    const geo = hatGeometry()
    this.second = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3)
    this.shade = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4)
    this.kind = new THREE.InstancedBufferAttribute(new Float32Array(max), 1)
    geo.setAttribute('aSecond', this.second)
    geo.setAttribute('aShade', this.shade)
    geo.setAttribute('aKind', this.kind)
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 })
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aPart; attribute float aKind; attribute vec3 aSecond; attribute vec4 aShade;\nvarying vec4 vHat;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
float on = aPart > 3.5 ? 1.0 : step(abs(floor(aPart * 0.5) - aKind), 0.5);
transformed *= on;
vHat = aPart > 3.5 ? vec4(vec3(0.03), aShade.w * (1.0 - length(position.xz) * 2.0)) : vec4(mod(aPart, 2.0) > 0.5 ? aSecond : instanceColor, 1.0);`)
        .replace('#include <project_vertex>', `vec4 mvPosition = aPart > 3.5
  ? viewMatrix * vec4(aShade.x + position.x * aShade.z, 0.03, aShade.y + position.z * aShade.z, 1.0)
  : modelViewMatrix * instanceMatrix * vec4(transformed, 1.0);
gl_Position = projectionMatrix * mvPosition;`)
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vHat;')
        // (the shade: a soft disc, dark in the middle; the hat itself is solid)
        .replace('#include <color_fragment>', 'diffuseColor = vec4(vHat.rgb * (gl_FrontFacing || vHat.a < 0.999 ? 1.0 : 0.45), vHat.a);\nif (diffuseColor.a < 0.02) discard;')
    }
    mat.customProgramCacheKey = () => 'hat-rain'
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1))
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.shade.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    // (over the boards, which are drawn late: arena.ts)
    this.mesh.renderOrder = 1.95
  }

  /** Home's three colours, then the visitors'. */
  setClubs(home: readonly number[], away: readonly number[]): void {
    const three = (c: readonly number[]): number[] => [c[0] ?? 0x222222, c[1] ?? c[0] ?? 0x222222, c[2] ?? c[1] ?? c[0] ?? 0x222222]
    this.club = [...three(home), ...three(away)]
    this.dressed = null
  }

  private dress(hats: Hat[]): void {
    const c = new THREE.Color()
    const cloth = (i: number): THREE.Color => c.setHex(i < 6 ? (this.club[i] ?? 0x222222) : HAT_CLOTH[(i - 6) % HAT_CLOTH.length]!)
    hats.forEach((h, i) => {
      this.mesh.setColorAt(i, cloth(h.colour))
      cloth(h.second).toArray(this.second.array, i * 3)
      this.kind.setX(i, h.kind === 'cap' ? 0 : 1)
    })
    for (const a of [this.mesh.instanceColor!, this.second, this.kind]) a.needsUpdate = true
    this.dressed = hats
  }

  /** The picture at playback second `t`; null = no hats now. */
  update(now: { trick: HatTrick; hats: Hat[] } | null, t: number): void {
    if (!now) { this.mesh.count = 0; return }
    if (this.dressed !== now.hats) this.dress(now.hats)
    let last = 0
    const m = this.mesh.instanceMatrix.array as Float32Array
    now.hats.forEach((h, i) => {
      const p = hatAt(h, now.trick, t, this.pose)
      if (!p) { m.fill(0, i * 16, i * 16 + 16); this.shade.setXYZW(i, 0, 0, 0, 0); return }
      last = i + 1
      const s = h.size * SCALE
      const [cy, sy, ct, st] = [Math.cos(p.yaw), Math.sin(p.yaw), Math.cos(p.tilt), Math.sin(p.tilt)]
      // turned about its own middle: Ry * Rx, then up to where its bottom is
      const mid = (TALL / 2) * s
      const o = i * 16
      m[o] = cy * s; m[o + 1] = 0; m[o + 2] = -sy * s; m[o + 3] = 0
      m[o + 4] = sy * st * s; m[o + 5] = ct * s; m[o + 6] = cy * st * s; m[o + 7] = 0
      m[o + 8] = sy * ct * s; m[o + 9] = -st * s; m[o + 10] = cy * ct * s; m[o + 11] = 0
      m[o + 12] = p.x - m[o + 4]! * (TALL / 2); m[o + 13] = p.y + mid - m[o + 5]! * (TALL / 2); m[o + 14] = p.z - m[o + 6]! * (TALL / 2); m[o + 15] = 1
      // (no shade in the stands; wider and fainter the higher he is)
      const over = Math.abs(p.x) < 99 && Math.abs(p.z) < 41.5 ? 1 : 0
      this.shade.setXYZW(i, p.x, p.z, s * (1 + p.y * 0.08), (over * 0.6) / (1 + p.y * 0.35))
    })
    this.mesh.count = last
    this.mesh.instanceMatrix.needsUpdate = true
    this.shade.needsUpdate = true
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
    this.mesh.dispose()
  }
}
