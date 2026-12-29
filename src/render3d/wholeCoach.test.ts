import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { BONE_NAMES } from './athlete'
import type { AthleteTemplate, OwnerGroup } from './gltfAthlete'
import { headStart } from './manFace'
import { wholeCoach } from './wholeCoach'

type Bit = { geo: THREE.BufferGeometry; at: [number, number, number]; group: OwnerGroup; bone: number; uv: [number, number] }
/** A made-up man of balls and tubes, each on one bone and one spot of his sheet. */
function man(bits: Bit[], follow: boolean): AthleteTemplate {
  const position: number[] = [], normal: number[] = [], uv: number[] = [], bone: number[] = [], groups: Array<{ start: number; count: number; group: OwnerGroup }> = []
  for (const b of bits) {
    const g = b.geo.toNonIndexed().translate(...b.at), n = g.getAttribute('position').count, last = groups[groups.length - 1]
    if (last?.group === b.group) last.count += n
    else groups.push({ start: position.length / 3, count: n, group: b.group })
    position.push(...g.getAttribute('position').array); normal.push(...g.getAttribute('normal').array)
    for (let i = 0; i < n; i++) { uv.push(b.uv[0], b.uv[1]); bone.push(b.bone, 0, 0, 0) }
  }
  const n = position.length / 3, attr = (a: number[], k: number): THREE.BufferAttribute => new THREE.BufferAttribute(new Float32Array(a), k)
  return {
    position: attr(position, 3), normal: attr(normal, 3), skinIndex: new THREE.BufferAttribute(new Uint16Array(bone), 4), skinWeight: attr(Array.from({ length: n }, () => [1, 0, 0, 0]).flat(), 4),
    uvLocal: new Float32Array(uv), uvOwn: attr(uv, 2), groups, roles: [], triangles: n / 3, joints: {}, ...(follow ? { follow: { names: ['Head'], parents: [-1], joints: [[0, 5.6, 0]], fast: {} } } : {}),
  } as unknown as AthleteTemplate
}
const ball = (r: number): THREE.BufferGeometry => new THREE.SphereGeometry(r, 24, 16), on = (n: (typeof BONE_NAMES)[number]): number => BONE_NAMES.indexOf(n)

describe('the coach with the new head', () => {
  const bought = man([
    { geo: ball(0.5), at: [0, 4.4, 0], group: 'clothes', bone: 30, uv: [0.3, 0.3] },
    { geo: ball(0.4), at: [0, 5.85, 0], group: 'gear', bone: BONE_NAMES.length, uv: [0.25, 0.75] },
    { geo: ball(0.45), at: [0, 5.95, 0], group: 'gear', bone: BONE_NAMES.length, uv: [0.75, 0.75] }, // helmet
  ], true)
  const suit = man([
    { geo: ball(0.5), at: [0, 4.6, 0], group: 'clothes', bone: on('chest'), uv: [0.5, 0.4] },
    { geo: ball(0.1), at: [0.8, 3.9, 0], group: 'clothes', bone: on('forearm_L'), uv: [0.8, 0.5] },
    { geo: ball(0.35), at: [0, 5.8, 0], group: 'gear', bone: on('head'), uv: [0.9, 0.5] },
    { geo: ball(0.2), at: [0, 5.2, 0], group: 'gear', bone: on('chest'), uv: [0.9, 0.5] }, // skin in his collar
    { geo: ball(0.2), at: [0.8, 3.4, 0], group: 'gear', bone: on('foretwist_L'), uv: [0.1, 0.6] }, // glove cuff
    { geo: ball(0.2), at: [0.8, 3, 0], group: 'gear', bone: on('hand_L'), uv: [0.1, 0.7] },
    { geo: ball(0.2), at: [0.4, 0.5, 0], group: 'gear', bone: on('foot_L'), uv: [0.1, 0.8] },
  ], false)
  const c = wholeCoach(bought, suit), run = (g: OwnerGroup) => c.groups!.find((q) => q.group === g)!
  const corners = (g: OwnerGroup): number[] => Array.from({ length: run(g).count }, (_, k) => run(g).start + k), y = (i: number): number => c.position.getY(i)

  it('has the new head and no helmet, and nothing of his own head and hands', () => {
    expect(c.groups!.map((q) => q.group)).toEqual(['clothes', 'gear', 'visor', 'helmet'])
    expect(corners('gear').every((i) => c.skinIndex.getX(i) === on('foot_L'))).toBe(true)
    expect(corners('helmet').every((i) => c.uvOwn!.getX(i) < 0.5 && c.uvOwn!.getY(i) > 0.5)).toBe(true)
    expect(c.follow!.loose).toBe(true)
    // a made-up man's face is laid on by corner: from the start of his head they are the bought head's, one by one
    const his = headStart(c, true), its = headStart(bought)
    expect(his).toBe(run('helmet').start); expect(his).not.toBe(its)
    for (let i = 0; i < 300; i++) expect(c.normal.getX(his + i)).toBe(bought.normal.getX(its + i))
  })
  it('grows hair on his scalp only: over the forehead, down to the nape, clear of his skull', () => {
    const hair = corners('visor'), low = (front: boolean): number => Math.min(...hair.filter((i) => (front ? c.position.getZ(i) > 0.25 : c.position.getZ(i) < -0.2)).map(y))
    expect(low(true)).toBeGreaterThan(6)
    expect(low(false)).toBeLessThan(5.75)
    for (const i of hair) expect(Math.hypot(c.position.getX(i), y(i) - 5.85, c.position.getZ(i))).toBeGreaterThan(0.385)
    expect(hair.every((i) => c.skinIndex.getX(i) === BONE_NAMES.length)).toBe(true)
  })
  it("makes today's glove cuffs his shirt's, closer round the wrist", () => {
    const cuff = corners('clothes').filter((i) => c.skinIndex.getX(i) === on('foretwist_L'))
    expect(cuff.length).toBeGreaterThan(0)
    expect(Math.max(...cuff.map((i) => c.position.getX(i)))).toBeLessThan(0.98)
  })
  it('leaves both men it is made of alone', () => { expect(bought.triangles * 3).toBe(bought.position.count); expect(suit.groups).toHaveLength(2) })
})
