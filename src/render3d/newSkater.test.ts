import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { BONE_NAMES } from './athlete'
import type { AthleteTemplate } from './gltfAthlete'
import { NEW_SKATER, faceOf, faceTable, loadNewSkater, newTemplate, readNewSkater, wearFace } from './newSkater'

/** A tiny file in cloth.py's layout: two triangles, one other face that moves the second. */
function file(bones = ['head', 'hand_L']): ArrayBuffer {
  const count = 6, faces = { n: 1, start: 3, count: 3 }
  let head = JSON.stringify({ count, bones, groups: [{ group: 'clothes', start: 0, count: 3 }, { group: 'gear', start: 3, count: 3 }], stickLen: 5.6, faces })
  head += ' '.repeat((4 - ((head.length + 4) % 4)) % 4)
  const n = head.length, buf = new ArrayBuffer(4 + n + count * 52 + 2 * 3 * 4 * 2)
  new DataView(buf).setUint32(0, n, true)
  new Uint8Array(buf, 4, n).set(new TextEncoder().encode(head))
  const f = new Float32Array(buf, 4 + n, count * 12)
  f.forEach((_, i) => { f[i] = i })
  new Uint8Array(buf, 4 + n + count * 48, count * 4).fill(1)
  new Uint16Array(buf, 4 + n + count * 52)[0] = 0x3c00 // (1 as a half float)
  return buf
}

describe('the new skater', () => {
  it('is off until Max says yes, and then nothing is fetched', async () => {
    expect(NEW_SKATER.on).toBe(false)
    expect(await loadNewSkater({} as AthleteTemplate, () => { throw new Error('asked for a file') })).toBeNull()
  })

  it('reads his file, and refuses one cut short or on another skeleton', () => {
    const f = readNewSkater(file())
    expect(f.position[17]).toBe(17)
    expect(f.normal[0]).toBe(18)
    expect(f.bone[0]).toBe(BONE_NAMES.indexOf('hand_L'))
    expect(() => readNewSkater(file().slice(0, -2))).toThrow('cut short')
    expect(() => readNewSkater(file(['head', 'tail']))).toThrow('tail')
  })

  it("wears today's joints, clips and grip", () => {
    const today = { goalie: false, joints: { head: new THREE.Vector3(0, 5.5, 0) }, clips: new Map(), grip: { L: new THREE.Vector3(1, 2, 3) }, stickLen: 5.6 } as unknown as AthleteTemplate
    const t = newTemplate(readNewSkater(file()), today)
    expect([t.joints, t.clips, t.grip, t.stickLen]).toEqual([today.joints, today.clips, today.grip, 5.6])
    expect(t.triangles).toBe(2)
    expect(t.roles[5]).toBe('own:gear')
  })

  it('lays the faces out in a table', () => {
    const t = faceTable(readNewSkater(file()).faces)
    expect([t.n, t.start, t.count, (t.tex.image.data as unknown as Uint16Array)[0]]).toEqual([1, 3, 3, 0x3c00])
  })

  it('gives a man the same face every time, and the team a mix', () => {
    const ids = Array.from({ length: 200 }, (_, i) => `gen-${i}`)
    expect(ids.map((id) => faceOf(id, 2, 5))).toEqual(ids.map((id) => faceOf(id, 2, 5)))
    expect(new Set(ids.map((id) => faceOf(id, 2, 5).face))).toEqual(new Set([0, 1, 2, 4, 5]))
    expect(new Set(ids.map((id) => faceOf(id, 2, 5).hair.join())).size).toBe(5)
    expect(new Set(ids.map((id) => faceOf(id, 7, 5).face))).toEqual(new Set([3]))
    expect(ids.every((id) => faceOf(id, 7, 5).eye[2] < 0.03)).toBe(true)
  })

  it("leaves today's gear alone", () => {
    const m = new THREE.MeshStandardMaterial()
    wearFace({ mesh: { material: [m, m] } }, 'a', 2)
    expect(m.userData).toEqual({})
  })
})
