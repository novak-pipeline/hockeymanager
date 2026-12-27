import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { BONE_NAMES } from './athlete'
import type { AthleteTemplate, OwnerGroup } from './gltfAthlete'
import { WEB } from './goalieWeb'
import { GOALIE_FIT, GOALIE_PANTS, wholeGoalie } from './wholeGoalie'

/** A man of single triangles: each a place, a spot on his own sheet, and a group. */
function man(tris: Array<{ at: [number, number, number]; uv: [number, number]; group: OwnerGroup; flat?: boolean }>, follow: boolean): AthleteTemplate {
  const position: number[] = [], uv: number[] = [], groups: Array<{ start: number; count: number; group: OwnerGroup }> = []
  tris.forEach((t, k) => {
    const last = groups[groups.length - 1]
    if (last?.group === t.group) last.count += 3
    else groups.push({ start: k * 3, count: 3, group: t.group })
    for (let c = 0; c < 3; c++) { position.push(t.at[0], t.at[1], t.at[2] + c * 0.01); uv.push(t.uv[0] + (t.flat ? 0 : c * 0.001), t.uv[1]) }
  })
  const n = tris.length * 3, attr = (a: number[], k: number): THREE.BufferAttribute => new THREE.BufferAttribute(new Float32Array(a), k)
  return {
    position: attr(position, 3), normal: attr(Array.from({ length: n }, () => [0, 0, 1]).flat(), 3), skinIndex: new THREE.BufferAttribute(new Uint16Array(n * 4), 4), skinWeight: attr(Array.from({ length: n }, () => [1, 0, 0, 0]).flat(), 4),
    uvLocal: new Float32Array(uv), uvOwn: attr(uv, 2), groups, roles: [], triangles: tris.length, joints: { neck: new THREE.Vector3(0, 5.4, 0) },
    ...(follow ? { follow: { names: ['LeftLowerArm', 'LeftHand'], parents: [-1, 0], joints: [[1.6, 4.9, 0], [2.4, 4.9, 0]], fast: {} } } : {}),
  } as unknown as AthleteTemplate
}

describe('the new skater as a goalie', () => {
  const bought = man([
    { at: [0, 4.2, 0.5], uv: [0.3, 0.3], group: 'clothes' }, // belly
    { at: [0.4, 2.2, 0.5], uv: [0.8, 0.3], group: 'clothes' }, // thigh
    { at: [0, 5.8, 0.38], uv: [0.2, 0.8], group: 'gear' }, // nose
    { at: [0, 5.8, -0.36], uv: [0.2, 0.7], group: 'gear' }, // back of his skull
    { at: [0, 5.0, 0.2], uv: [0.1, 0.2], group: 'gear', flat: true }, // undershirt
    { at: [2.6, 4.9, 0], uv: [0.2, 0.2], group: 'gear' }, // glove
    { at: [0, 6, 0.4], uv: [0.7, 0.7], group: 'gear' }, // helmet
    { at: [0, 5.8, 0.6], uv: [0, 0], group: 'visor' },
  ], true)
  const today = man([{ at: [0, 4, 0], uv: [0.5, 0.5], group: 'clothes' }, { at: [0.4, 1.5, 0.6], uv: [0.6, 0.8], group: 'gear' }, { at: [0, 5.8, 0.3], uv: [0.2, 0.2], group: 'gear' }], false)
  const g = wholeGoalie(bought, today), z = (tri: number): number => g.position.getZ(tri * 3)

  it('takes his clothes, head and undershirt, and only what today\'s goalie wears', () => {
    expect(g.groups!.map((q) => [q.group, q.count / 3])).toEqual([['clothes', 2], ['gear', 3], ['helmet', 1 + WEB.length * 20]]) // (what he wears, and the web of his glove: goalieWeb.ts)
    expect(g.follow!.loose).toBe(true)
  })
  it('lets his sweater out, and draws his legs and skull in but not his face', () => {
    expect(z(0)).toBeGreaterThan(0.5 + GOALIE_FIT.body)
    expect(z(0)).toBeLessThan(0.5 + GOALIE_FIT.body + GOALIE_FIT.hem)
    expect(z(1)).toBeLessThan(0.35)
    expect(z(2)).toBeCloseTo(0.38, 5)
    expect(z(3)).toBeGreaterThan(-0.3)
  })
  it('hangs the front of his sweater from his belly, not from his hips', () => {
    const his = man([{ at: [0, 3.6, 0.5], uv: [0.3, 0.3], group: 'clothes' }, { at: [0, 3.6, -0.5], uv: [0.3, 0.9], group: 'clothes' }, { at: [0, 3.6, 0.5], uv: [0.8, 0.3], group: 'clothes' }, { at: [0, 5.8, 0.3], uv: [0.2, 0.8], group: 'gear' }], true)
    his.follow = { ...his.follow!, names: ['Hips', 'Spine', ...his.follow!.names], parents: [-1, 0, 1, 2], joints: [[0, 3.3, 0], [0, 3.8, 0], ...his.follow!.joints] }
    for (let i = 0; i < his.skinIndex.count; i++) his.skinIndex.setX(i, BONE_NAMES.length)
    const s = wholeGoalie(his, today), on = (corner: number, bone: number): number => [0, 1, 2, 3].reduce((w, k) => w + (s.skinIndex.getComponent(corner, k) === BONE_NAMES.length + bone ? s.skinWeight.getComponent(corner, k) : 0), 0)
    expect(on(0, 1)).toBeCloseTo(GOALIE_FIT.belly, 5)
    expect(on(0, 0) + on(0, 1)).toBeCloseTo(1, 5)
    expect(on(3, 1)).toBe(0) // the back
    expect(on(6, 1)).toBe(0) // his pants
  })
  it('has pants wider than a skater\'s at the thigh, and tucked in at the knee', () => {
    const x = (y: number): number => wholeGoalie(man([{ at: [0.8, y, -0.06], uv: [0.8, 0.8], group: 'clothes' }, { at: [0, 5.8, 0.3], uv: [0.2, 0.8], group: 'gear' }], true), today).position.getX(0)
    expect(x(2.6)).toBeCloseTo(0.36 + 0.44 * GOALIE_PANTS.out, 5)
    expect(x(1.75)).toBeCloseTo(0.36 + 0.44 * GOALIE_PANTS.knee, 5)
  })
  it('leaves the skater himself alone', () => { expect(bought.position.getZ(0)).toBe(0.5) })
})
