import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { HOLDS, nearestTo } from './crowdBodies'
import { castCrowd, STAIRS, variantOf, visitorsAt, type FanSeat } from './crowdImpostor'
import { CARD, CARD_OF, cardSheet, lightIndex, parsePeople, PEOPLE_POSES, poseIx } from './people'

const file = readFileSync(join(__dirname, 'assets', 'people.bin'))
const art = (await parsePeople(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer))!

describe('the cast of the crowd', () => {
  it('unpacks: every index points at a vertex, everybody is person sized in every pose', () => {
    expect(art.people.length).toBeGreaterThanOrEqual(14)
    for (const p of art.people) {
      expect(Math.max(...p.index)).toBeLessThan(p.verts)
      for (let k = 0; k < PEOPLE_POSES.length; k++) {
        let top = 0
        for (let i = 0; i < p.verts; i++) top = Math.max(top, art.pos[(p.base + i + k * p.verts) * 4 + 1]! / art.scale)
        expect(top, `${p.name} ${PEOPLE_POSES[k]}`).toBeGreaterThan(3)
        expect(top, `${p.name} ${PEOPLE_POSES[k]}`).toBeLessThan(8)
      }
    }
  })
  it('has a lighter body for everyone, with a good deal fewer triangles', () => {
    for (const p of art.people) {
      const n = lightIndex(p, art).length
      expect(n).toBeLessThan(p.index.length * 0.5)
      expect(n / 3).toBeGreaterThan(400)
    }
  })
  it('keeps the foot that is down on its step while the man goes over it, up and down the stairs', () => {
    // (4 = shoe; his left is +x, the ice is +z; in a quarter of a stride he goes half a tread)
    const sole = (p: (typeof art.people)[number], pose: (typeof PEOPLE_POSES)[number], left: boolean): { y: number; z: number } => {
      const l: number[][] = []
      for (let i = 0; i < p.verts; i++) if (p.rest[i * 4 + 3] === 4 && p.rest[i * 4]! > 0 === left) l.push([1, 2].map((k) => art.pos[(p.base + i + poseIx(pose) * p.verts) * 4 + k]! / art.scale))
      return { y: Math.min(...l.map((q) => q[0]!)), z: l.reduce((a, q) => a + q[1]!, 0) / l.length }
    }
    const half = STAIRS.treadFt / 2
    for (const p of art.people) if (!p.spec.kid) for (const [way, k] of [['up', STAIRS.rise], ['dn', -STAIRS.rise]] as const) for (const [from, to, left] of [['A', 'B', true], ['C', 'D', false]] as const) {
      const a = sole(p, `${way}${from}`, left), b = sole(p, `${way}${to}`, left), at = `${p.name} ${way}${from}`
      expect(Math.abs(b.y), at).toBeLessThan(0.08)
      expect(Math.abs(a.y - half * k), at).toBeLessThan(0.08)
      expect(Math.abs(a.z - b.z - half), at).toBeLessThan(0.08)
    }
  })
  it('keeps every face whole in every pose (a pose built apart must have its corners in the same order)', () => {
    // (6 = face; above the neck it is stiff, so a triangle is as big in one pose as in the next)
    const torn: string[] = []
    for (const p of art.people) {
      const tris: number[] = []
      for (let t = 0; t < p.index.length; t += 3) if ([0, 1, 2].every((c) => p.rest[p.index[t + c]! * 4 + 3] === 6 && p.rest[p.index[t + c]! * 4 + 1]! / art.scale > 5.2)) tris.push(t)
      const edge = (k: number, t: number): number => {
        const [a, b] = [0, 1].map((c) => (p.base + p.index[t + c]! + k * p.verts) * 4) as [number, number]
        return Math.hypot(...[0, 1, 2].map((x) => art.pos[a + x]! - art.pos[b + x]!)) / art.scale
      }
      expect(tris.length, p.name).toBeGreaterThan(200)
      for (let k = 1; k < PEOPLE_POSES.length; k++) {
        const off = Math.max(...tris.map((t) => Math.abs(edge(k, t) - edge(0, t))))
        if (off > 0.02) torn.push(`${p.name} ${PEOPLE_POSES[k]} ${off.toFixed(2)}`)
      }
    }
    expect(torn).toEqual([])
  })
  it('has a cup, a phone or a sign out in exactly the poses that hold one, and by his hand', () => {
    for (const p of art.people) for (let k = 0; k < PEOPLE_POSES.length; k++) for (const prop of [7, 8, 9]) {
      const mid = new THREE.Vector3(), at = new THREE.Vector3(), box = new THREE.Box3(), hands: THREE.Vector3[] = []
      for (let i = 0; i < p.verts; i++) {
        const o = (p.base + i + k * p.verts) * 4, region = p.rest[i * 4 + 3]
        at.set(art.pos[o]!, art.pos[o + 1]!, art.pos[o + 2]!).divideScalar(art.scale)
        if (region === prop) box.expandByPoint(at)
        else if (region === 1) hands.push(at.clone())
      }
      const where = `${p.name} ${PEOPLE_POSES[k]} ${prop}`
      expect(box.getSize(mid).length() > 0.1, where).toBe(HOLDS[k] === prop)
      if (HOLDS[k] === prop && prop < 9) expect(Math.min(...hands.map((h) => box.distanceToPoint(h))), where).toBeLessThan(0.05)
    }
  })
  it('has a card for every pose, on a sheet a graphics card can hold', () => {
    for (const c of CARD_OF) expect(c >= 100 ? c - 100 : Math.floor(c)).toBeLessThan(c >= 100 ? CARD.tall : CARD.seated)
    const s = cardSheet(art.people.length)
    expect(Math.max(s.W, s.H)).toBeLessThanOrEqual(8192)
  })
})

describe('who sits where', () => {
  const seats: FanSeat[] = []
  for (let r = 0; r < 14; r++) for (let i = 0; i < 90; i++) seats.push({ x: -95 + i * 2, y: 7.5 + r * 1.3, z: 46 + r * 2.8, ry: Math.PI, light: 0.3 })
  const people = castCrowd(seats, art.people.map(variantOf))
  it('keeps the visitors together', () => {
    const inside = people.filter((p) => visitorsAt(p.x, p.y, p.z)), outside = people.filter((p) => !visitorsAt(p.x, p.y, p.z))
    const share = (l: typeof people): number => l.filter((p) => p.team < 0).length / l.length
    expect(inside.length).toBeGreaterThan(30)
    expect(share(inside)).toBeGreaterThan(0.65)
    expect(share(outside)).toBeLessThan(0.04)
  })
  it('never puts twins side by side, and neighbours who talk turn to each other', () => {
    for (let i = 1; i < people.length; i++) if (people[i]!.y === people[i - 1]!.y) expect(people[i]!.who).not.toBe(people[i - 1]!.who)
    for (let i = 0; i < people.length; i++) {
      const p = people[i]!
      if (!p.talk) continue
      const mate = [people[i - 1], people[i + 1]].find((q) => q && q.talk === -p.talk)
      expect(mate).toBeTruthy()
      expect(mate!.leave).toBe(p.leave)
    }
  })
})

describe('who is drawn as a body', () => {
  const people = Array.from({ length: 60 }, (_, i) => ({ x: i * 3 - 90, y: 0, z: 0 }))
  const cam = (z: number, fov: number, turn = 0): THREE.PerspectiveCamera => {
    const c = new THREE.PerspectiveCamera(fov, 16 / 9, 0.1, 500)
    c.position.set(0, 3, z)
    c.rotation.y = turn
    c.updateMatrixWorld()
    return c
  }
  it('takes the ones in the picture, nearest first', () => {
    const l = nearestTo(people, cam(20, 40), null)
    expect(l.length).toBeGreaterThan(3)
    expect(l.length).toBeLessThan(20)
    for (let i = 1; i < l.length; i++) expect(l[i]![1]).toBeGreaterThanOrEqual(l[i - 1]![1])
    expect(nearestTo(people, cam(20, 40, Math.PI), null)).toHaveLength(0)
  })
  it('reaches further through a long lens', () => {
    expect(nearestTo(people, cam(150, 40), null)).toHaveLength(0)
    expect(nearestTo(people, cam(150, 12), null).length).toBeGreaterThan(3)
  })
})
