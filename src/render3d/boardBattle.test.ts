import { describe, expect, it } from 'vitest'
import type { GameStream } from '@domain'
import { WALL_POSE, extractWallTies, wallBlade, wallFacing, wallPair, wallShove, wallSide, type WallMan, bulkApart, type Bulk, wallStyle, WALL_STYLES } from './boardBattle'
import { boardsRoom } from './rinkShape'

const man = (id: string, home: boolean, x: number, z: number): WallMan => ({ id, home, x, z })
// (the side boards are at z = 42.5)
const battle = (durationS: number): GameStream => [{ t: 10, period: 1, type: 'battle', kind: 'boards', pos: { x: 0, y: 0.95 }, players: ['h', 'a'], winner: null, durationS }] as unknown as GameStream

describe('board battles', () => {
  it('pins the man on the wall and puts the other on his back', () => {
    const p = wallPair([man('h', true, 0, 40.8), man('a', false, 0.5, 38)])!
    expect([p.f.id, p.d.id]).toEqual(['h', 'a'])
  })
  it('leaves team-mates, open ice and men apart alone', () => {
    expect(wallPair([man('h', true, 0, 41), man('g', true, 1, 39)])).toBeNull()
    expect(wallPair([man('h', true, 0, 10), man('a', false, 1, 11)])).toBeNull()
    expect(wallPair([man('h', true, 0, 41), man('a', false, 6, 41)])).toBeNull()
  })
  it('keeps the same man pinned when the two shuffle, and lets go when they part', () => {
    const t1 = 10
    const ties = extractWallTies(battle(3), (t) => {
      const u = t - (t1 - 3)
      if (u > 2) return [man('h', true, (u - 2) * 9, 41), man('a', false, 0, 38.5)]
      return [man('h', true, 0, u < 1 ? 41 : 39.6), man('a', false, 0.8, u < 1 ? 38.5 : 40.4)]
    })
    expect(ties.length).toBe(1)
    expect([ties[0]!.f, ties[0]!.d]).toEqual(['h', 'a'])
    expect(ties[0]!.t1 - ties[0]!.t0).toBeGreaterThan(1.8)
    expect(ties[0]!.t1).toBeLessThan(t1 - 0.3)
  })
  it('does not call a bump in passing a battle', () => {
    expect(extractWallTies(battle(2), (t) => [man('h', true, (t - 8) * 20, 41), man('a', false, 0, 38.5)])).toEqual([])
  })
  it('turns the pinned man along the wall to the side of the puck, and the other at him', () => {
    const me = { x: 0, z: 41 }
    const f = (x: number, was = 0): number => wallFacing('f', me, { x: 0, z: 38 }, wallSide(me, { x, z: 42 }, was))
    expect(Math.cos(f(3))).toBeGreaterThan(0.2)
    expect(Math.sin(f(3))).toBeGreaterThan(0.3)
    expect(Math.sin(f(-3))).toBeLessThan(-0.3)
    // (a puck working back and forth in his feet does not spin him)
    const was = wallSide(me, { x: 3, z: 42 })
    expect(Math.sin(f(-1, was))).toBeGreaterThan(0.3)
    expect(Math.sin(f(-3, was))).toBeLessThan(-0.3)
    expect(wallFacing('d', { x: 0, z: 38 }, me, 1)).toBeCloseTo(0)
  })
  it('keeps every blade inside the boards and a stick length away', () => {
    for (const me of [{ x: 0, z: 41 }, { x: 98.5, z: 0 }, { x: 90, z: 32 }, { x: -89, z: -33 }]) {
      for (let a = 0; a < 6.28; a += 0.3) {
        const b = wallBlade(me, { x: me.x + 2 * Math.sin(a), z: me.z + 2 * Math.cos(a) })
        expect(boardsRoom(b.x, b.z)).toBeGreaterThan(WALL_POSE.bladeOffFt - 0.06)
        expect(Math.hypot(b.x - me.x, b.z - me.z)).toBeGreaterThan(2.2)
      }
    }
  })
  it('turns a pinned man away from the one on his back, wherever the puck is', () => {
    const me = { x: 0, z: 41 }
    for (const puck of [-5, 5]) {
      const side = wallSide(me, { x: puck, z: 42 }, 0, { x: 2, z: 39.5 })
      expect(Math.sin(wallFacing('f', me, { x: 2, z: 39.5 }, side, 'lean'))).toBeLessThan(-0.3)
      // (and his stick works where he looks)
      expect(wallBlade(me, { x: puck, z: 42 }, side).x).toBeLessThan(-2)
    }
  })
  it('gives every kind of battle its share', () => {
    const n: Record<string, number> = { lean: 0, hip: 0, dig: 0 }
    for (let i = 0; i < 300; i++) n[wallStyle({ d: `p${i % 17}`, f: `p${20 + (i % 13)}`, t0: i * 11.3 })]!++
    for (const k of WALL_STYLES) expect(n[k]).toBeGreaterThan(60)
  })
  it('takes two crossed upper bodies apart the way they came, and just to touching', () => {
    const man = (hip: number, head: number): Bulk => [{ at: { x: hip, y: 2.5, z: 0 }, r: 0.5 }, { at: { x: head, y: 4.3, z: 0 }, r: 0.42 }]
    // (each leaning at the other, the heads past each other)
    const a = man(1.4, -0.2)
    const b = man(-1.4, 0.2)
    const r = bulkApart(a, b)
    expect(r.ux).toBeCloseTo(1)
    expect(r.need).toBeCloseTo(0.84 + 0.4)
    expect(bulkApart(man(1.4, 1.4), man(-1.4, -1.4)).need).toBeLessThan(0)
  })
  it('shoves in bursts with rests between', () => {
    const v = Array.from({ length: 600 }, (_, i) => wallShove(i / 60))
    expect(Math.max(...v)).toBeGreaterThan(0.7)
    expect(Math.max(...v)).toBeLessThanOrEqual(1)
    expect(v.filter((x) => x === 0).length).toBeGreaterThan(150)
  })
})
