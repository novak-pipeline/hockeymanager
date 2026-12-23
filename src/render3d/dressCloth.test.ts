import { describe, expect, it } from 'vitest'
import { BufferAttribute, Uint16BufferAttribute } from 'three'
import type { AthleteTemplate } from './gltfAthlete'
import { BONE_NAMES } from './athlete'
import { DRESS, dressAthlete, readDress } from './dressCloth'
import { cuffBoot, levelSocks } from './legFit'

/** A sweater triangle (top above 4.8 ft), a pants triangle at the waist, a gear triangle. */
const sweater = [0, 5, 0, 1, 4, 0, 0, 4, 1], pants = [0.5, 3.6, 0, 0.6, 2, 0, 0.5, 2, 0.1], gear = [0, 0.1, 0, 0, 1.2, -0.3, 0.1, 0.1, 0]
const FOOT = 5, SHIN = 6
const make = (): AthleteTemplate => ({
  goalie: false, joints: {}, clips: new Map(), triangles: 3, roles: [...Array(6).fill('own:clothes'), ...Array(3).fill('own:gear')],
  position: new BufferAttribute(new Float32Array([...sweater, ...pants, ...gear]), 3), normal: new BufferAttribute(new Float32Array(27).fill(0.5), 3),
  uvLocal: new Float32Array([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.1, 0.9, 0.1, 0.85, 0.5, 0.9, 0.1, 0.9, 0.1, 0.9, 0.1, 0.9]),
  skinIndex: new Uint16BufferAttribute(new Uint16Array(Array(9).fill([FOOT, 0, 0, 0]).flat()), 4),
  skinWeight: new BufferAttribute(new Float32Array(Array(9).fill([1, 0, 0, 0]).flat()), 4),
  groups: [{ start: 0, count: 6, group: 'clothes' }, { start: 6, count: 3, group: 'gear' }],
}) as unknown as AthleteTemplate

/** Two hung triangles as the script writes them, with bones in another order than the game's. */
function file(): ArrayBuffer {
  let head = JSON.stringify({ count: 6, bones: ['chest', 'hips'] })
  while ((head.length + 4) % 4) head += ' '
  const out = new ArrayBuffer(4 + head.length + 6 * (12 * 4 + 4))
  new DataView(out).setUint32(0, head.length, true)
  new Uint8Array(out, 4).set(new TextEncoder().encode(head))
  const f = new Float32Array(out, 4 + head.length, 6 * 12)
  f.fill(7, 0, 18)
  for (let i = 0; i < 6; i++) f[6 * 8 + i * 4] = 1
  new Uint8Array(out, 4 + head.length + 6 * 48)[0] = 1
  return out
}

describe('the hung sweater', () => {
  it('reads the file and puts its bones in the game’s order', () => {
    const d = readDress(file())
    expect([d.count, d.position[0], d.weight[0]]).toEqual([6, 7, 1])
    expect(d.joint[0]).toBe(BONE_NAMES.indexOf('hips'))
    expect(d.joint[4]).toBe(BONE_NAMES.indexOf('chest'))
  })
  it('takes the sweater’s place, keeps the gear, and tucks only the waist of the pants', () => {
    const r = dressAthlete(make(), readDress(file()))
    expect(r.groups).toEqual([{ start: 0, count: 9, group: 'clothes' }, { start: 9, count: 3, group: 'gear' }])
    expect([r.position.count, r.roles.length, r.uvLocal.length, r.triangles]).toEqual([12, 12, 24, 4])
    expect(r.position.getX(6)).toBeCloseTo(0.5 * (1 - DRESS.tuck), 5)
    expect(r.position.getX(7)).toBeCloseTo(0.6, 5)
    Array.from(r.position.array).slice(27).forEach((v, i) => expect(v).toBeCloseTo(gear[i]!, 5))
  })
  it('leaves him as he was without the file (a fresh clone)', () => {
    const t = make()
    expect(dressAthlete(t, null)).toBe(t)
  })
})

describe('the legs', () => {
  it('lays the sock level: points at one height share one row of the sheet', () => {
    const t = make()
    t.position.setY(4, 1.5)
    t.position.setY(3, 1.5)
    levelSocks(t)
    expect(t.uvLocal[7]).toBeCloseTo(t.uvLocal[9]!, 6)
    expect(t.uvLocal[11]).toBeCloseTo(0.9, 6) // the pants (middle of the sheet) stay
  })
  it('gives the top of the boot to the shin and leaves the foot its own, weights summing to one', () => {
    const t = make()
    cuffBoot(t, FOOT, SHIN, 0.77)
    const of = (i: number, b: number): number => [0, 1, 2, 3].reduce((s, c) => s + (t.skinIndex.getComponent(i, c) === b ? t.skinWeight.getComponent(i, c) : 0), 0)
    expect(of(7, SHIN)).toBeCloseTo(1, 5)
    expect(of(6, FOOT)).toBe(1)
    for (let i = 0; i < 9; i++) expect([0, 1, 2, 3].reduce((s, c) => s + t.skinWeight.getComponent(i, c), 0)).toBeCloseTo(1, 5)
  })
})
