/** A fight in the bought skater's own gear: his gloves come off and bare fists show, and those same gloves lie on the ice. */
import * as THREE from 'three'
import type { AthleteRig } from './athlete'
import type { AthleteTemplate } from './gltfAthlete'
import { BONE_NAMES } from './athlete'
import { shortHand } from './officialHands'
import { rigSection } from './rigSections'
import { snugCuffs } from './swing'
import type { WholeTex } from './wholeSkater'

interface Bare { gloved: THREE.BufferGeometry; cut: THREE.BufferGeometry; fists: THREE.SkinnedMesh; skin: THREE.MeshStandardMaterial }
/**
 * How far his sleeve closes on the bare wrist: an official's knit cuff is 1, and from 0.5 up sleeves.ts takes him for a goalie
 * and pins his sleeves to a chest protector. Then how far the fist is out of the sleeve, which is cut to lie over a glove (ft), and its size.
 */
export const CUFF = 0.45
const OUT = 0.13, SIZE = 1.12
/** The middle of that fist past his wrist, as a share of the glove's hold point (0.53 ft): what the punches are aimed with. */
export const FIST_REACH = 0.83
const had = new WeakMap<AthleteRig, Bare>()

type Follows = { follow?: { names: string[]; joints: Array<[number, number, number]> } }

/** Does he hang on bones of his own (follow.ts)? Then his gloves are cut off, not squeezed into fists. */
export const wearsWhole = (rig: AthleteRig): boolean => !!(rig.mesh.skeleton as Follows).follow

/** Both fists in one mesh, where his gloves are in his bind pose, each hung on HIS hand: they go where the gloves went, to the inch. */
export function fistsOn(f: NonNullable<Follows['follow']>): THREE.BufferGeometry {
  const shape = shortHand('fist'), P = shape.getAttribute('position'), N = shape.getAttribute('normal'), C = shape.getAttribute('color'), n = P.count
  const pos = new Float32Array(n * 6), nor = new Float32Array(n * 6), col = new Float32Array(n * 6), bone = new Uint16Array(n * 8), weight = new Float32Array(n * 8)
  const v = new THREE.Vector3(), M = new THREE.Matrix4(), S = new THREE.Matrix4()
  ;(['Left', 'Right'] as const).forEach((side, s) => {
    const joint = (name: string): THREE.Vector3 => new THREE.Vector3(...f.joints[f.names.indexOf(side + name)]!)
    const wrist = joint('Hand'), down = joint('MiddleProximal').sub(wrist).normalize(), thumb = joint('IndexProximal').sub(joint('LittleProximal'))
    thumb.addScaledVector(down, -thumb.dot(down)).normalize()
    // (the shape is a left hand: fingers down -y, thumb to +x, palm to +z; the right one is its mirror, so its triangles turn round)
    const x = s ? thumb.negate() : thumb, y = down.clone().negate()
    M.makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)).setPosition(wrist.addScaledVector(down, OUT)).multiply(S.makeScale(s ? -SIZE : SIZE, SIZE, SIZE))
    const hand = BONE_NAMES.length + f.names.indexOf(side + 'Hand')
    for (let i = 0; i < n; i++) {
      const from = s ? i - (i % 3) + (2 - (i % 3)) : i, to = s * n + i
      v.fromBufferAttribute(P, from).applyMatrix4(M).toArray(pos, to * 3)
      v.fromBufferAttribute(N, from).transformDirection(M).toArray(nor, to * 3)
      v.fromBufferAttribute(C, from).toArray(col, to * 3)
      bone[to * 4] = hand; weight[to * 4] = 1
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('skinIndex', new THREE.BufferAttribute(bone, 4))
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4))
  return g
}
const shapes = new WeakMap<object, THREE.BufferGeometry>()

/** His gloves off, fists on (or back). Made once a man; everything goes back exactly as it was. */
export function bareFists(rig: AthleteRig, on: boolean): void {
  let b = had.get(rig)
  if (!b || (on && b.gloved !== rig.mesh.geometry && b.cut !== rig.mesh.geometry)) {
    if (!on) return
    const f = (rig.mesh.skeleton as Follows).follow!
    let shape = shapes.get(f)
    if (!shape) shapes.set(f, (shape = fistsOn(f)))
    const skin = b?.skin ?? new THREE.MeshStandardMaterial({ roughness: 0.77, vertexColors: true })
    b?.cut.dispose()
    let fists = b?.fists
    if (!fists) {
      fists = new THREE.SkinnedMesh(shape, skin)
      fists.name = 'bare-fists'
      fists.castShadow = true
      fists.frustumCulled = false
      // (his own fixed bounds: left null, three skins every point on the CPU to find them, and his own bones are not in that list)
      fists.boundingSphere = rig.mesh.boundingSphere
      fists.boundingBox = rig.mesh.boundingBox
      fists.bind(rig.mesh.skeleton, rig.mesh.bindMatrix)
      rig.mesh.add(fists)
    }
    had.set(rig, (b = { gloved: rig.mesh.geometry, cut: rigSection(rig, false), fists, skin }))
  }
  b.skin.color.setHex(rig.skin)
  rig.mesh.geometry = on ? b.cut : b.gloved
  b.fists.visible = on
  snugCuffs(rig, on ? CUFF : 0)
}

const GLOVE = /Arm|Hand|Index|Middle|Ring|Little|Thumb/
const lying = new WeakMap<AthleteTemplate, Record<'L' | 'R', THREE.BufferGeometry | null>>()

/**
 * One of his own gloves as it lies: the triangles that come off with `bareFists`, long way along +z (fingers ahead), back
 * of the hand up, its lowest point at 0. Made when the game loads him, from the body in memory; never written to a file.
 */
export function lyingGlove(t: AthleteTemplate, hand: 'L' | 'R'): THREE.BufferGeometry | null {
  let both = lying.get(t)
  if (!both) lying.set(t, (both = { L: cutGlove(t, 'L'), R: cutGlove(t, 'R') }))
  return both[hand]
}

function cutGlove(t: AthleteTemplate, hand: 'L' | 'R'): THREE.BufferGeometry | null {
  const names = t.follow?.names, gear = t.groups?.find((g) => g.group === 'gear')
  if (!names || !gear) return null
  const P = t.position, N = t.normal, J = t.skinIndex, W = t.skinWeight, ours = BONE_NAMES.length
  const his = (i: number): string => {
    let k = 0
    for (let j = 1; j < 4; j++) if (W.getComponent(i, j) > W.getComponent(i, k)) k = j
    return names[J.getComponent(i, k) - ours] ?? ''
  }
  const on = (i: number): boolean => { const n = his(i); return GLOVE.test(n) && n.startsWith(hand === 'L' ? 'Left' : 'Right') }
  const pts: number[] = []
  // (written out corner by corner: the first `count` points of the gear are its triangles)
  for (let i = gear.start; i < gear.start + gear.count; i += 3) if (+on(i) + +on(i + 1) + +on(i + 2) >= 2) pts.push(i, i + 1, i + 2)
  if (pts.length < 30) return null
  const p = new THREE.Vector3(), q = new THREE.Vector3(), r = new THREE.Vector3(), mid = new THREE.Vector3()
  const place = (re: RegExp, out: THREE.Vector3): THREE.Vector3 => {
    let n = 0
    out.set(0, 0, 0)
    for (const i of pts) if (re.test(his(i))) { out.add(p.fromBufferAttribute(P, i)); n++ }
    return n ? out.divideScalar(n) : out
  }
  const cuff = place(/Arm/, new THREE.Vector3()), tips = place(/Middle|Ring/, new THREE.Vector3())
  const index = place(/Index/, new THREE.Vector3()), little = place(/Little/, new THREE.Vector3())
  const along = tips.sub(cuff).normalize()
  // across the knuckles, little finger to index; the back of the hand is up out of the two
  const across = index.sub(little).addScaledVector(along, -q.copy(index).dot(along)).normalize()
  const up = new THREE.Vector3().crossVectors(along, across).multiplyScalar(hand === 'L' ? -1 : 1)
  const M = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, along), up, along).invert()
  const pos = new Float32Array(pts.length * 3), nor = new Float32Array(pts.length * 3), uv = new Float32Array(pts.length * 2)
  let low = Infinity
  for (const i of pts) mid.add(r.fromBufferAttribute(P, i))
  mid.divideScalar(pts.length)
  pts.forEach((i, k) => {
    p.fromBufferAttribute(P, i).sub(mid).applyMatrix4(M).toArray(pos, k * 3)
    low = Math.min(low, p.y)
    q.fromBufferAttribute(N, i).transformDirection(M).toArray(nor, k * 3)
    uv[k * 2] = t.uvLocal[i * 2]!; uv[k * 2 + 1] = t.uvLocal[i * 2 + 1]!
  })
  for (let k = 1; k < pos.length; k += 3) pos[k]! -= low
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

/** The gear sheet on a thing that hangs on no bones, in the club's colours (wholeSkater.ts wholeGear paints the worn ones the same). */
export function lyingGear(t: WholeTex, accent: number, glove: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: t.gearD, normalMap: t.gearN, roughnessMap: t.gearR, metalnessMap: t.gearR, roughness: 1, metalness: 1, side: THREE.DoubleSide })
  const uAccent = { value: new THREE.Color(accent) }, uGlove = { value: new THREE.Color(glove) }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uAccent, uGlove, tGearM: { value: t.gearM } })
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uAccent; uniform vec3 uGlove; uniform sampler2D tGearM;')
      .replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 k = texture2D(tGearM, vMapUv).rgb;
    diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.018), uGlove, 0.92) * 1.25, k.r) * mix(vec3(1.0), uAccent * 1.25, k.g);
    if (!gl_FrontFacing) diffuseColor.rgb *= 0.3; }`) // (nobody's hand is in it: its dark lining shows at the wrist)
  }
  m.customProgramCacheKey = () => 'lying-gear-v2'
  return m
}
