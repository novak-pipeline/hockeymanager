import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { readArm, readSleeves, readTrunk, sleeveShares, STRANGE } from './sleeves'
import { SWING, SWING_SLOTS, netOf } from './swing'

/** sleeves.py's layout: `points` row numbers, then two texels for each cloth point and pose. */
function file(points: number, cloth: number, poses: number, cut = 0): ArrayBuffer {
  let head = JSON.stringify({ points, cloth, poses, at: Array.from({ length: poses }, () => new Array(9).fill(0)) })
  head += ' '.repeat((4 - ((head.length + 4) % 4)) % 4)
  const n = head.length, buf = new ArrayBuffer(4 + n + Math.ceil(points / 2) * 4 + cloth * poses * 16 - cut)
  new DataView(buf).setUint32(0, n, true)
  new Uint8Array(buf, 4, n).set(new TextEncoder().encode(head))
  new Uint16Array(buf, 4 + n, points)[1] = 1
  return buf
}

const poses = Array.from({ length: 8 }, (_, k) => Array.from({ length: 9 }, (_, j) => Math.sin(k * 2.3 + j * 1.7) * 0.6))

describe('hung sleeves', () => {
  it('reads its file, and refuses one cut short', () => {
    const s = readSleeves(file(3, 1, 2))
    expect([...s.at]).toEqual([0, 1, 0])
    expect(s.poses.length).toBe(2)
    expect(() => readSleeves(file(3, 1, 2, 4))).toThrow('cut short')
  })

  it('reads the folds of back and chest behind the sleeves, and refuses them cut short', () => {
    const rows = (l: number): number => Math.ceil(l / 2) * 4
    const make = (cut: number): ArrayBuffer => {
      let head = JSON.stringify({ points: 3, cloth: 1, poses: 2, at: [[0], [0]], trunk: { cloth: 2, poses: 2, at: [[1], [2]] } })
      head += ' '.repeat((4 - ((head.length + 4) % 4)) % 4)
      const buf = new ArrayBuffer(4 + head.length + rows(3) + 32 + 64 + rows(3) - cut)
      new DataView(buf).setUint32(0, head.length, true)
      new Uint8Array(buf, 4, head.length).set(new TextEncoder().encode(head))
      if (!cut) new Uint16Array(buf, 4 + head.length + rows(3) + 96, 3).set([0, 2, 1])
      return buf
    }
    const s = readSleeves(make(0))
    expect([...s.trunk!.at]).toEqual([0, 2, 1])
    expect(s.trunk!.first).toBe(4)
    expect(s.trunk!.poses).toEqual([[1], [2]])
    expect(() => readSleeves(make(4))).toThrow('cut short')
  })

  it('reads his trunk the same whichever way he faces, but for which way is down', () => {
    const at = [[0, 3.2, 0], [0.1, 4.6, 0.5], [0.6, 5, 0.4], [0.9, 4.2, 0.8], [-0.6, 5, 0.4], [-1, 4.3, 0.6]].map((p) => new THREE.Vector3(...p)), lean = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0.2, 0))
    const read = (turn: THREE.Quaternion): number[] => { const p = at.map((v) => v.clone().applyQuaternion(turn)); return [...readTrunk(p[0]!, p[1]!, turn.clone(), turn.clone().multiply(lean), new THREE.Vector3(0, -1, 0), p.slice(2))] }
    const a = read(new THREE.Quaternion()), b = read(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 2))
    a.forEach((v, i) => expect(b[i]).toBeCloseTo(v, 6))
    expect(Math.hypot(a[6]!, a[7]!, a[8]!)).toBeCloseTo(0.4, 6)
  })

  it('wears a pose whole when he is in it, and shares always add up to one', () => {
    const out = new Float32Array(8)
    for (const [k, p] of poses.entries()) {
      sleeveShares(poses, p, out, 0)
      expect(out[0]).toBe(k)
      expect(out[4]! + out[5]! + out[6]! + out[7]!).toBeCloseTo(1, 5)
    }
    sleeveShares(poses, new Array(9).fill(50), out, 0) // (nowhere near any)
    expect(out[4]! + out[5]! + out[6]! + out[7]!).toBeCloseTo(1, 5)
  })

  it('lets go of the hung cloth on an arm like none of the hung ones', () => {
    const out = new Float32Array(8), one = [new Array<number>(9).fill(0)], worn = (d: number): number => { sleeveShares(one, [d, 0, 0, 0, 0, 0, 0, 0, 0], out, 0, true); return out[4]! + out[5]! + out[6]! + out[7]! }
    expect(worn(STRANGE[0] - 0.01)).toBeCloseTo(1, 5)
    expect(worn((STRANGE[0] + STRANGE[1]) / 2)).toBeCloseTo(0.5, 2)
    expect(worn(2)).toBeCloseTo(0.001, 5)
  })

  it('never jumps as the arm moves', () => {
    const all = (t: number): number[] => {
      const out = new Float32Array(8), w = new Array<number>(8).fill(0)
      sleeveShares(poses, poses[0]!.map((v, j) => v + (poses[5]![j]! - v) * t), out, 0)
      for (let i = 0; i < 4; i++) w[out[i]!]! += out[4 + i]!
      return w
    }
    let was = all(0), most = 0
    for (let t = 0.001; t <= 1; t += 0.001) { const now = all(t); most = Math.max(most, ...now.map((v, i) => Math.abs(v - was[i]!))); was = now }
    expect(most).toBeLessThan(0.05)
  })

  it('reads a right arm as the mirror of a left one', () => {
    const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z), still = new THREE.Quaternion(), down = v(0, -1, 0)
    const l = [...readArm(1, v(0.6, 5, 0), v(1, 4.2, 0.2), v(0.7, 3.8, 0.9), still, down)]
    const r = [...readArm(-1, v(-0.6, 5, 0), v(-1, 4.2, 0.2), v(-0.7, 3.8, 0.9), still, down)]
    l.forEach((x, i) => expect(r[i]).toBeCloseTo(x, 6))
  })
})

describe('the swinging sweater', () => {
  it('hangs every weight on cloth, held by bones that add up to one', () => {
    const g = new THREE.CylinderGeometry(0.7, 0.75, 1.6, 48, 24, true).translate(0, 3.9, 0).toNonIndexed(), n = g.getAttribute('position').count
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4))
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4))
    g.clearGroups(); g.addGroup(0, n, 0)
    const net = netOf(g), skirt = net.slice(0, SWING.cols * SWING.rows)
    expect(net.length - SWING.cols).toBeLessThanOrEqual(SWING_SLOTS) // (the still row it hangs from is not sent)
    for (const h of skirt) {
      expect(h.w.reduce((a, q) => a + q[1], 0)).toBeCloseTo(1, 6)
      expect(Math.hypot(h.p[0]!, h.p[2]!)).toBeGreaterThan(0.6)
    }
    expect(skirt[0]!.p[2]).toBeGreaterThan(0.6) // (the first hangs in front)
    expect(netOf(g)).toBe(net)
  })
})
