import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { BONE_NAMES } from './athlete'
import type { AthleteTemplate } from './gltfAthlete'
import { NEW_SKATER, faceOf, faceTable, helmetOf, loadNewSkater, newLayout, newTemplate, readNewSkater, wearFace } from './newSkater'
import { SKATER_FILES } from '../../scripts/release/sealSkater'
import { WHOLE_FILES } from './wholeSkater'
import { gloveColour, type Kit } from './palette'
import { pantsStripe, smoothSpec } from './ownerKit'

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
  it('is on for everybody; the harness switch gives today\'s man, and then nothing is fetched', async () => {
    expect(NEW_SKATER).toMatchObject({ on: true, body: 'whole', teams: ['home', 'away'], goalies: true })
    NEW_SKATER.on = false
    try { expect(await loadNewSkater({} as AthleteTemplate, () => { throw new Error('asked for a file') })).toBeNull() } finally { NEW_SKATER.on = true }
  })

  it("asks for the chosen body's files, and today's man plays when any one is not there or is broken", async () => {
    const asked: string[] = [], quiet = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      for (const body of ['whole', 'bought', 'own'] as const) {
        NEW_SKATER.body = body
        expect(await loadNewSkater({} as AthleteTemplate, async (f) => { asked.push(f); return null })).toBeNull()
      }
      NEW_SKATER.body = 'whole'
      for (const gone of WHOLE_FILES.slice(0, 7)) expect(await loadNewSkater({} as AthleteTemplate, async (f) => (f === gone ? null : 'data:,')), gone).toBeNull()
      expect(quiet).not.toHaveBeenCalled()
      expect(await loadNewSkater({} as AthleteTemplate, async () => 'data:,cut-short')).toBeNull()
    } finally { NEW_SKATER.body = 'bought'; quiet.mockRestore() } // (the tests below are on the older bodies)
    expect(asked.slice(0, 8)).toEqual(WHOLE_FILES)
    expect(WHOLE_FILES).toEqual(SKATER_FILES) // (what a build seals is what the game asks for)
    expect(asked.filter((f) => f.startsWith('cgt_')).length).toBe(9)
    expect(asked.filter((f) => f.startsWith('new_')).length).toBe(9)
  })

  it('in a build his files come unsealed from the main process, and their absence is no error', async () => {
    const { sealedUrl } = await import('./gltfAthlete')
    const g = globalThis as { hockey?: unknown }
    let calls = 0
    g.hockey = { skater: { files: async () => { calls++; return { 'whole_skater.bin': new Uint8Array([1, 2, 3]) } } } }
    try {
      const u = await sealedUrl('whole_skater.bin')
      expect([...new Uint8Array(await (await fetch(u!)).arrayBuffer())]).toEqual([1, 2, 3])
      expect(await sealedUrl('whole_cloth.avif')).toBeNull()
      expect(calls).toBe(1)
    } finally { delete g.hockey }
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

  it("leaves today's ear loops off and makes the visor's screws plain studs", () => {
    const today = wearing(), tri = 80, P: number[] = []
    // the shell (100 triangles in one piece), a loop low by the ear, a screw of 80 triangles high on his left
    for (let i = 0; i < 100; i++) P.push(0, 6.2, 0, Math.cos(i / 16) * 0.3, 5.7, Math.sin(i / 16) * 0.3, Math.cos((i + 1) / 16) * 0.3, 5.7, Math.sin((i + 1) / 16) * 0.3)
    P.push(0.3, 5.7, 0.5, 0.32, 5.8, 0.5, 0.3, 5.7, 0.55)
    for (let i = 0; i < tri / 2; i++) { const a = (i / (tri / 2)) * 2 * Math.PI, b = ((i + 1) / (tri / 2)) * 2 * Math.PI, c = (t: number, x: number): number[] => [x, 5.9 + 0.02 * Math.cos(t), 0.6 + 0.02 * Math.sin(t)]; P.push(...c(a, 0.3), ...c(b, 0.3), ...c(b, 0.33), ...c(a, 0.3), ...c(b, 0.33), ...c(a, 0.33)) }
    const count = P.length / 3
    Object.assign(today, { position: new THREE.BufferAttribute(new Float32Array([...P, ...P.slice(0, 9)]), 3), uvLocal: new Float32Array((count + 3) * 2).map((_, i) => [0.3, 0.7][i % 2]!), roles: Array.from({ length: count + 3 }, (_, i) => (i < count ? 'own:gear' : 'own:visor')) })
    const { helmet } = helmetOf(today), stud = helmet.slice(300)
    expect(helmet.slice(0, 300)).toEqual(Array.from({ length: 300 }, (_, i) => i))
    expect(stud.length).toBe((8 * 2 + 6) * 3)
    expect(Math.min(...stud)).toBeGreaterThanOrEqual(303) // (made of the screw's own corners; the loop is gone)
    // its lid faces out, away from his head
    const q = stud.slice(-3).map((i) => new THREE.Vector3().fromBufferAttribute(today.position as THREE.BufferAttribute, i))
    expect(q[1]!.sub(q[0]!).cross(q[2]!.sub(q[0]!)).x).toBeGreaterThan(0)
  })

  it('ends the body design in a straight line where his sleeve is sewn on', () => {
    const size = 256, white = new Uint8ClampedArray(1024 * 1024 * 4).fill(255), k = { body: 0xffffff, pants: 0, collar: { hex: 0 }, shoulders: { style: 'none' }, sleeve: [], socks: { base: 0, stripes: [] }, pattern: { style: 'chestBand' } }
    const c = smoothSpec({ k, front: white, back: white, sleeve: [10, 20, 30], check: null, armhole: 0.128 } as unknown as Parameters<typeof smoothSpec>[0], size)
    const at = (u: number, v: number): number => c[(Math.floor(v * size) * size + Math.floor(u * size)) * 4]!
    for (const v of [0.4, 0.45, 0.58, 0.62]) for (const s of [1, -1]) {
      expect(at(0.5 + s * 0.088, v)).toBe(255)
      expect(at(0.5 + s * 0.136, v)).toBe(10)
    }
  })

  it('ends a band that is only on the front on that line too, and lets one that goes round go on', () => {
    const size = 256, sheet = (c: number): Uint8ClampedArray => new Uint8ClampedArray(1024 * 1024 * 4).fill(c), k = { body: 0xffffff, pants: 0, collar: { hex: 0 }, shoulders: { style: 'none' }, sleeve: [], socks: { base: 0, stripes: [] }, pattern: { style: 'chestBand' } }
    const at = (front: number, back: number, u: number): number => smoothSpec({ k, front: sheet(front), back: sheet(back), sleeve: [10, 20, 30], check: null, armhole: 0.128 } as unknown as Parameters<typeof smoothSpec>[0], size)[(Math.floor(0.71 * size) * size + Math.floor(u * size)) * 4]!
    expect(at(200, 90, 0.5)).toBe(200)
    expect(at(200, 90, 0.64)).toBe(90) // (from the line on the front has the back's colour)
    expect(at(200, 200, 0.64)).toBe(200)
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
