import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig, BONE_NAMES, ownerGeometry } from './athlete'
import { DETAIL, drawBySize, heightPx, levelFor, type DetailLevels } from './detail'
import type { AthleteTemplate } from './gltfAthlete'
import { rigSection } from './rigSections'
import { WEB } from './goalieWeb'
import { wholeGoalie } from './wholeGoalie'
import { wholeTemplate } from './wholeSkater'

/** whole.py's file in small: a square of cloth and one of gear (4 points each for 6 corners), and one lighter version. */
function file(cut = 0): ArrayBuffer {
  const quad = (z: number): number[] => [0, 0, z, 1, 0, z, 1, 1, z, 0, 1, z], corner = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7], light = [0, 1, 2, 4, 5, 6]
  const head = { whole: 2, count: 12, unique: 8, stickLen: 5, bones: ['LeftHand', 'LeftLowerArm'], parents: [-1, 0], joints: [[2, 5, 0], [1.5, 5, 0]], fast: {}, groups: [{ group: 'clothes', start: 0, count: 6 }, { group: 'gear', start: 6, count: 6 }], levels: [[{ group: 'clothes', start: 0, count: 3 }, { group: 'gear', start: 3, count: 3 }]] }
  let text = JSON.stringify(head); text += ' '.repeat((4 - (text.length % 4)) % 4)
  const f = (a: number[]): Buffer => Buffer.from(Float32Array.from(a).buffer), i = (a: number[]): Buffer => Buffer.from(Uint32Array.from(a).buffer), many = (n: number, a: number[]): number[] => Array.from({ length: n }, () => a).flat()
  const size = Buffer.alloc(4); size.writeUInt32LE(text.length)
  // (his own uv: cloth on the left, gear in the quarter his head is on)
  const own = [...many(4, [0.2, 0.2]), ...many(4, [0.2, 0.8])]
  const b = Buffer.concat([size, Buffer.from(text), f([...quad(0), ...quad(1)]), f(many(8, [0, 0, 1])), f(own), f(many(8, [0.5, 0.5])), f(many(8, [1, 0, 0, 0])), i(corner), i(light), Buffer.from(many(8, [0, 0, 0, 0]))])
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length - cut) as ArrayBuffer
}
const today = { joints: { neck: new THREE.Vector3(0, 5.4, 0) }, clips: new Map(), roles: [] } as unknown as AthleteTemplate
const man = wholeTemplate(file(), today)

/** The triangles a run of the index draws, as places. */
const drawn = (t: AthleteTemplate, start: number, count: number): number[][] => [...t.index!.subarray(start, start + count)].map((i) => [t.position.getX(i), t.position.getY(i), t.position.getZ(i)])

describe('his file', () => {
  it('has every corner written out, and an index that works a shared point out once', () => {
    expect(man.position.count).toBe(12)
    expect([...man.index!.subarray(0, 12)]).toEqual([0, 1, 2, 0, 2, 5, 6, 7, 8, 6, 8, 11])
    for (let i = 0; i < 12; i++) expect(drawn(man, i, 1)[0]).toEqual([man.position.getX(i), man.position.getY(i), man.position.getZ(i)])
    expect(man.levels).toEqual([[{ group: 'clothes', start: 12, count: 3 }, { group: 'gear', start: 15, count: 3 }]])
    expect(drawn(man, 15, 3)).toEqual([[0, 0, 1], [1, 0, 1], [1, 1, 1]])
    expect(man.skinIndex.getX(0)).toBe(BONE_NAMES.length)
  })
  it('is refused when cut short', () => expect(() => wholeTemplate(file(4), today)).toThrow('cut short'))

  it('the goalie made of him has the same lighter versions, over his own points', () => {
    const gear = { ...man, index: undefined, levels: undefined, uvLocal: new Float32Array(24).fill(0.8), groups: [{ group: 'gear' as const, start: 0, count: 12 }] }
    const g = wholeGoalie(man, gear as unknown as AthleteTemplate)
    const web = WEB.length * 60 // (the web of his glove, put in with today's gear: goalieWeb.ts)
    expect(g.levels![0]!.map((q) => [q.group, q.count])).toEqual([['clothes', 3], ['gear', 3], ['helmet', 12 + web]]) // (today's gear is drawn whole)
    expect(g.index!.length).toBe(24 + 18 + 2 * web)
    expect(Math.max(...g.index!)).toBeLessThan(24 + web)
    const [, his, theirs] = g.levels![0]!
    expect(drawn(g, his!.start, 3).map((p) => p[2]).every((z) => z! > 0.4)).toBe(true) // (his head, not his sweater)
    const mesh = new THREE.Mesh(ownerGeometry(g, 0)), r = { getCurrentViewport: (v: THREE.Vector4) => v.set(0, 0, 10, 10) } as unknown as THREE.WebGLRenderer
    drawBySize(mesh)
    mesh.position.z = -10; mesh.updateMatrixWorld()
    mesh.onBeforeRender(r, null as never, new THREE.PerspectiveCamera(), mesh.geometry, null as never, mesh.geometry.groups[0] as never)
    expect(mesh.geometry.drawRange).toEqual({ start: 24 + web, count: 18 + web }) // (no visor: a gap among his groups)
    expect([...g.index!.subarray(theirs!.start, theirs!.start + 12)]).toEqual(Array.from({ length: 12 }, (_, i) => 12 + i))
  })
})

describe('which version is drawn', () => {
  const [far, tiny] = DETAIL.px
  it('goes by how tall he stands, and does not flicker on the line', () => {
    expect([far + 1, far - 1, tiny - 1].map((px) => levelFor(px, 0))).toEqual([0, 1, 2])
    expect(levelFor(far + 1, 1)).toBe(1)
    expect(levelFor(far * 1.1, 1)).toBe(0)
    expect(levelFor(tiny + 1, 2)).toBe(2)
    expect(levelFor(tiny * 1.1, 2)).toBe(1)
  })
  it('measures him in the picture being drawn', () => {
    const cam = new THREE.PerspectiveCamera(90, 1), m = new THREE.Object3D()
    m.position.z = -6; m.updateMatrixWorld()
    expect(heightPx({ getCurrentViewport: (v) => v.set(0, 0, 1000, 1000) }, cam, m)).toBeCloseTo(500)
  })
  it('is settled for each draw and put back after it, for the picture and for his shadow', () => {
    const mesh = new THREE.Mesh(ownerGeometry(man, 0)), g = mesh.geometry, cam = new THREE.PerspectiveCamera(90, 1), groups = g.groups as Array<{ start: number; count: number; materialIndex: number }>
    const r = { getCurrentViewport: (v: THREE.Vector4) => v.set(0, 0, 1000, 1000) } as unknown as THREE.WebGLRenderer, none = null as never
    expect((g.userData.levels as DetailLevels).length).toBe(2)
    drawBySize(mesh, 1)
    const was = JSON.stringify([groups, g.drawRange]), state = (): number[] => [groups[1]!.start, groups[1]!.count, g.drawRange.start, g.drawRange.count]
    mesh.position.z = -1; mesh.updateMatrixWorld()
    mesh.onBeforeRender(r, none, cam, g, none, groups[1] as never)
    expect(state()).toEqual([6, 6, 0, 12])
    mesh.onAfterRender(r, none, cam, g, none, groups[1] as never)
    const px = DETAIL.px
    DETAIL.px = [340, 0]
    try {
      mesh.position.z = -10; mesh.updateMatrixWorld()
      mesh.onBeforeRender(r, none, cam, g, none, groups[1] as never)
      expect(state()).toEqual([15, 3, 12, 6])
      mesh.onAfterRender(r, none, cam, g, none, groups[1] as never)
      expect(JSON.stringify([groups, g.drawRange])).toBe(was)
      mesh.onBeforeShadow(r, none, cam, cam, g, none, groups[0] as never)
      expect([groups[0]!.start, groups[0]!.count]).toEqual([12, 3])
      mesh.onAfterShadow(r, none, cam, cam, g, none, groups[0] as never)
      mesh.onBeforeShadow(r, none, cam, cam, g, none, groups[1] as never) // (shadeless: his visor)
      expect(g.drawRange.count).toBe(0)
      mesh.onAfterShadow(r, none, cam, cam, g, none, groups[1] as never)
      expect(JSON.stringify([groups, g.drawRange])).toBe(was)
    } finally { DETAIL.px = px }
  })
  it('survives the hands being taken off for bare ones', () => {
    const mesh = new THREE.Mesh(ownerGeometry(man, 0)), skeleton = { bones: BONE_NAMES.map((name) => ({ name })), follow: { names: ['LeftHand'] } }
    const cut = rigSection({ mesh: Object.assign(mesh, { skeleton }) } as unknown as AthleteRig, false), levels = cut.userData.levels as DetailLevels
    expect(levels.map((l) => l.map((r) => r?.count))).toEqual([[6, 0], [3, 0]])
    expect(cut.drawRange).toEqual({ start: 0, count: 6 })
    expect(cut.groups.length).toBe(2)
  })
})
