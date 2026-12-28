/** The suit of the man whose number goes up: whole cloth, on bones he has, shoes on the floor they are measured for, and nothing of it left when he has gone. */
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { AthleteRig, BONE_NAMES } from '../athlete'
import { restOf, SHOE, Suit, suitGeometry } from './suit'

const rig = new AthleteRig(false, 0, new THREE.MeshStandardMaterial()), rest = restOf(rig), g = suitGeometry(rest, { cloth: 0x223344, tie: 0x880000 })
const P = g.getAttribute('position'), N = g.getAttribute('normal'), W = g.getAttribute('skinWeight'), B = g.getAttribute('skinIndex')
describe('his suit', () => {
  it('has no hole in its numbers: every point somewhere, facing somewhere, held by one to four bones', () => {
    for (let i = 0; i < P.count; i++) {
      expect(Number.isFinite(P.getX(i) + P.getY(i) + P.getZ(i))).toBe(true)
      expect(Math.hypot(N.getX(i), N.getY(i), N.getZ(i))).toBeCloseTo(1, 3)
      expect(W.getX(i) + W.getY(i) + W.getZ(i) + W.getW(i)).toBeCloseTo(1, 4)
      for (let k = 0; k < 4; k++) if (W.getComponent(i, k) > 0) expect(B.getComponent(i, k)).toBeLessThan(BONE_NAMES.length + 4) /* (its own four after his) */
    }
  })
  it('stands on the soles his feet are placed by, toe and heel as long as they are said to be', () => {
    const foot = BONE_NAMES.indexOf('foot_L'), lo = new THREE.Vector3(9, 9, 9), hi = new THREE.Vector3(-9, -9, -9), p = new THREE.Vector3()
    for (let i = 0; i < P.count; i++) if (B.getX(i) === foot && W.getX(i) > 0.9) { p.fromBufferAttribute(P, i); lo.min(p); hi.max(p) }
    expect(rest.foot[1] - lo.y).toBeCloseTo(SHOE.ankle, 3)
    expect(hi.z - rest.foot[2]).toBeCloseTo(SHOE.toe, 1); expect(rest.foot[2] - lo.z).toBeCloseTo(SHOE.heel, 1)
  })
  it('faces outward: the front of the jacket ahead of him, the back behind, each sleeve and leg away from its bone', () => {
    const out = (bone: 'forearm_L' | 'forearm_R' | 'shin_L' | 'shin_R', x: number, z: number): number => { const b = BONE_NAMES.indexOf(bone); let good = 0, n = 0; for (let i = 0; i < P.count; i++) if (B.getX(i) === b && W.getX(i) > 0.95 && Math.hypot(P.getX(i) - x, P.getZ(i) - z) > 0.13) { n++; if (N.getX(i) * (P.getX(i) - x) + N.getZ(i) * (P.getZ(i) - z) > 0) good++ } return good / n }
    const arm = rest.forearm, leg = rest.shin
    for (const l of [1, -1] as const) { expect(out(l > 0 ? 'forearm_L' : 'forearm_R', l * arm[0], arm[2])).toBeGreaterThan(0.95); expect(out(l > 0 ? 'shin_L' : 'shin_R', l * leg[0], leg[2])).toBeGreaterThan(0.95) }
  })
  it('is cut to him: a waist narrower than chest and hem, sleeves no thicker than an arm wants, no slit where front and back meet', () => {
    const trunk = g.groups[0]!, wide = (y: number): number => { let w = 0; for (let k = trunk.start; k < trunk.start + trunk.count; k++) { const i = g.index!.getX(k); if (Math.abs(P.getY(i) - rest.hips[1] - y) < 0.03) w = Math.max(w, Math.abs(P.getX(i))) } return w }
    expect(wide(0.55)).toBeLessThan(wide(1.5) - 0.1); expect(wide(0.55)).toBeLessThan(wide(-0.35) - 0.1); expect(wide(1.75)).toBeLessThan(0.75)
    const edge = new Map<string, number>()
    for (let k = trunk.start; k < trunk.start + trunk.count; k++) { const i = g.index!.getX(k); if (Math.abs(P.getZ(i)) < 1e-4 && Math.abs(P.getX(i)) > 0.3) edge.set(`${P.getX(i) > 0}${P.getY(i).toFixed(4)}`, i) }
    expect(edge.size).toBe(2 * 111)
  })
  it('is one draw a cloth, and light enough for one man', () => { expect(g.groups.length).toBe(4); expect(g.index!.count / 3).toBeLessThan(60_000) })
  it('comes off again: his own clothes and body as they were', () => {
    const mesh = rig.mesh.geometry, mat = rig.mesh.material, kids = rig.mesh.children.length, s = new Suit(rig, 'p9', new THREE.Color(0xaa2200))
    expect(rig.mesh.getObjectByName('number-suit')).toBeDefined()
    s.off()
    expect(rig.mesh.geometry).toBe(mesh); expect(rig.mesh.material).toBe(mat); expect(rig.mesh.children.length).toBe(kids)
  })
  it('is the same suit for the same man', () => { expect(Array.from(suitGeometry(rest, { cloth: 1, tie: 2 }).getAttribute('position').array.slice(0, 900))).toEqual(Array.from(P.array.slice(0, 900))) })
})
