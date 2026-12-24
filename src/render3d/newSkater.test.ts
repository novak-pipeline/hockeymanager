import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { BONE_NAMES } from './athlete'
import type { AthleteTemplate } from './gltfAthlete'
import { NEW_SKATER, faceOf, faceTable, helmetOf, loadNewSkater, newLayout, newTemplate, readNewSkater, wearFace } from './newSkater'
import { gloveColour, type Kit } from './palette'
import { pantsStripe } from './ownerKit'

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

  it("asks for the chosen body's files, and today's man plays when they are not there", async () => {
    const asked: string[] = []
    NEW_SKATER.on = true
    try {
      for (const body of ['bought', 'own'] as const) {
        NEW_SKATER.body = body
        expect(await loadNewSkater({} as AthleteTemplate, async (f) => { asked.push(f); return null })).toBeNull()
      }
    } finally { NEW_SKATER.on = false; NEW_SKATER.body = 'bought' }
    expect(asked.filter((f) => f.startsWith('cgt_')).length).toBe(9)
    expect(asked.filter((f) => f.startsWith('new_')).length).toBe(9)
  })

  it('puts the shoulder crests and sleeve numbers at the same place on both sides', () => {
    const { boxes } = newLayout({ boxes: {}, stretch: {} } as unknown as Parameters<typeof newLayout>[0])
    for (const k of ['crest', 'number'] as const) {
      const l = boxes[`${k}Left`]!, r = boxes[`${k}Right`]!
      expect(l[0] + r[2]).toBeCloseTo(1)
      expect(l[2] + r[0]).toBeCloseTo(1)
      expect([l[1], l[3]]).toEqual([r[1], r[3]])
    }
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
    const today = { goalie: false, joints: { head: new THREE.Vector3(0, 5.5, 0) }, clips: new Map(), grip: { L: new THREE.Vector3(1, 2, 3) }, stickLen: 5.6, roles: [] } as unknown as AthleteTemplate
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
    expect(new Set(ids.map((id) => faceOf(id, 2, 5).face))).toEqual(new Set([0, 1, 2, 5]))
    expect(new Set(ids.map((id) => faceOf(id, 2, 5).hair.join())).size).toBe(5)
    expect(new Set(ids.map((id) => faceOf(id, 7, 5).face))).toEqual(new Set([3, 4]))
    expect(ids.every((id) => { const e = faceOf(id, 7, 5).eye; return e[0] > 4 * e[2] })).toBe(true) // (brown)
  })

  /** Today's skater, three triangles: one of helmet, one of the strap below it (both in the helmet's box on his sheet), one of visor. */
  const wearing = (): AthleteTemplate => {
    const n = 9, bones = new Uint16Array(n * 4).fill(BONE_NAMES.indexOf('head')), w = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) w[i * 4] = 1
    return {
      goalie: false, joints: {}, clips: new Map(), grip: {}, stickLen: 5.6,
      position: new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => (i > 8 && i < 18 ? [6, 5.6, 6][i % 3]! : 6)), 3), normal: new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3),
      skinIndex: new THREE.BufferAttribute(bones, 4), skinWeight: new THREE.BufferAttribute(w, 4),
      uvLocal: new Float32Array(n * 2).map((_, i) => [0.3, 0.7][i % 2]!),
      roles: ['gear', 'gear', 'gear', 'gear', 'gear', 'gear', 'visor', 'visor', 'visor'].map((g) => `own:${g}`),
    } as unknown as AthleteTemplate
  }

  it("puts today's helmet on him, and our own when that is not there", () => {
    const today = wearing()
    expect(helmetOf(today)).toEqual({ helmet: [0, 1, 2], visor: [6, 7, 8] })
    expect(newTemplate(readNewSkater(file()), today).triangles).toBe(4)
    NEW_SKATER.todaysHelmet = false
    try {
      expect(helmetOf(today)).toEqual({ helmet: [], visor: [] })
      expect(newTemplate(readNewSkater(file()), today).triangles).toBe(2)
    } finally { NEW_SKATER.todaysHelmet = true }
  })

  it('colours his glove cuffs so they read against sleeve and fingers, and stripes only dark pants', () => {
    const kit = { jersey: 0x0b0b0d, trim: 0x101012, trim2: 0xf2b21c, number: 0xf2b21c, numberOutline: 0xffffff, gloves: 0x111111, pants: 0x0b0b0d } as unknown as Kit
    expect(gloveColour(kit)).toBe(0xf2b21c)
    expect(pantsStripe(kit)).toBe(0xf2b21c)
    expect(pantsStripe({ ...kit, pants: 0xeeeeee })).toBeNull()
  })

  it("leaves today's gear alone", () => {
    const m = new THREE.MeshStandardMaterial()
    wearFace({ mesh: { material: [m, m] } }, 'a', 2)
    expect(m.userData).toEqual({})
  })
})
