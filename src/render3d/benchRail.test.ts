/** No arm of a man at the bench boards goes through them: posed by the game's own code at his real place, in every look, on both benches, in five sizes. */
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { ActionLayer } from './animLayer'
import { armOver, armTruth, type ArmBones } from './armTruth'
import { AthleteRig, BONE_NAMES } from './athlete'
import { hang, turnAtBoards } from './benchArms'
import { benchLook, type BenchLook, type BenchMood } from './benchPeople'
import type { Build } from './build'
import { templateFromGltf, type AthleteTemplate } from './gltfAthlete'
import { inRail, THICK, TOP } from './rail'
import { Rink3dRenderer } from './rink3dRenderer'
import { readSleeves } from './sleeves'
import { sleeveSlot, wholeTemplate } from './wholeSkater'

const file = (f: string): string => fileURLToPath(new URL(`./assets/${f}`, import.meta.url))
const buf = (f: string): ArrayBuffer => { const b = readFileSync(file(f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer }
const load = async (f: string): Promise<AthleteTemplate> => templateFromGltf(await new GLTFLoader().parseAsync(buf(f), ''), false)
/** The boards as they are drawn (arena.ts): their top, and the middle of it. */
const Y = 3.62, Z = 42.92, rail = { at: new THREE.Vector3(0, Y, Z), across: new THREE.Vector3(0, 0, -1) }
const poseBench = (Rink3dRenderer.prototype as unknown as { poseBench(...a: unknown[]): void }).poseBench
const renderer = Object.assign(Object.create(Rink3dRenderer.prototype) as object, { benchV: new THREE.Vector3(), benchUp3: new THREE.Vector3(0, 1, 0), benchQ: new THREE.Quaternion(), benchQP: new THREE.Quaternion(), benchCivilians: new Set() })

interface Case { name: string; look: BenchLook; z: number; face: boolean }
const cases: Case[] = []
const add = (name: string, id: string, mood: BenchMood, toPlay: number, t: number, opts = {}, yaw?: number): void => {
  const look = benchLook('standing', 0, mood, id, toPlay, t, null, opts)
  cases.push({ name: `${name} ${toPlay.toFixed(2)} ${t}`, look: yaw === undefined ? look : { ...look, yaw }, z: 44.6, face: mood === 'calm' })
}
for (const id of ['a11', 'b27']) {
  for (const p of [-1.4, -0.5, 0.5, 1.4]) add('calm', id, 'calm', p, 0)
  for (const dejected of ['headDown', 'headShake', 'leanBack']) add(dejected, id, 'slump', 0.4, 1, { dejected })
  for (const celly of ['armsUp', 'stickUp', 'fistPump', 'glass']) for (const t of [0, 0.3, 0.6, 0.9]) add(celly, id, 'celebrate', 0.4, t, { celly })
  for (const bumpDx of [-0.9, 0.3]) add(`bump ${bumpDx}`, id, 'celebrate', 0.4, 1, { bump: true, bumpDx })
}
// (on his way from watching one end to the other: his arms change over)
for (let y = -0.6; y < 0.61; y += 0.1) add('turning', 'a11', 'calm', y, 0, {}, y)
for (const a of [0, 1.6, 4.7]) cases.push({ name: `at the door ${a}`, z: 44.9, face: false, look: { clip: 'bench_standup', at: 1.33, dy: 0, lean: 0.12, yaw: 0, headYaw: 0, headPitch: 0.05, stick: 'none', standing: true, arms: { L: hang(Math.sin(a)), R: hang(-Math.sin(a)) } } })

function pose(rig: AthleteRig, layer: ActionLayer, c: Case, x: number): void {
  poseBench.call(renderer, { rig, layer, sip: 0 }, { x, z: 44.6, y: 0.6, heading: Math.PI, pose: 'standing' }, c.look, x, c.z, Math.PI + c.look.yaw, c.face ? { yaw: Math.PI + c.look.yaw, pitch: 0, sip: 0 } : null)
}
const over = (b: ArmBones, s: 1 | -1): number => armOver(armTruth(b, s))

describe('no arm goes through the bench boards', () => {
  it('his bones, in every look on either bench', async () => {
    const T = await load('skater.glb'), rig = new AthleteRig(false, 0, T.groups?.map(() => new THREE.MeshBasicMaterial()) ?? new THREE.MeshBasicMaterial(), T), layer = new ActionLayer(T.clips)
    for (const x of [-22, 22]) for (const c of cases) {
      pose(rig, layer, c, x)
      for (const h of ['L', 'R'] as const) {
        const at = (n: string): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(rig.bones[n as 'hips'].matrixWorld)
        // (0 = a thick sleeve just touches them: his bones stay well clear)
        expect(inRail({ ...rail, at: rail.at.clone().setX(x) }, at(`upperarm_${h}`), at(`forearm_${h}`), at(`hand_${h}`)), `${c.name} ${h}`).toBeLessThan(THICK - 0.15)
      }
    }
  })

  it.skipIf(!existsSync(file('owner/whole_skater.bin')) || !existsSync(file('owner/skater.glb')))('the drawn man, gloves and sleeves and all, short or tall', async () => {
    const own = await load('owner/skater.glb'), game = await load('skater.glb'), S = readSleeves(buf('owner/whole_sleeves.bin')), T = wholeTemplate(buf('owner/whole_skater.bin'), own, S), names = T.follow!.names
    const m = new THREE.MeshBasicMaterial(), rig = new AthleteRig(false, 0, T.groups!.map(() => m), T), layer = new ActionLayer(new Map([...game.clips, ...own.clips]))
    // every different point of his arms, once
    const P = T.position.array as Float32Array, I = T.skinIndex.array as Uint16Array, W = T.skinWeight.array as Float32Array, row = T.sleeveAt!.array as Uint16Array, hung = S.tex.image.data as unknown as Uint16Array, F = THREE.DataUtils.fromHalfFloat, slot = sleeveSlot(names) * 16
    const points: number[] = []
    for (let i = 0; i < T.position.count; i++) if (T.index![i] === i) {
      let b = 0
      for (let k = 1; k < 4; k++) if (W[i * 4 + k]! > W[i * 4 + b]!) b = k
      if (/Arm|Hand|Finger|Thumb|Index|Middle|Ring|Pinky|Little/.test(names[I[i * 4 + b]! - BONE_NAMES.length] ?? '')) points.push(i)
    }
    expect(points.length).toBeGreaterThan(5000)
    const v = new THREE.Vector3(), w = new THREE.Vector3(), M = new THREE.Matrix4(), out = new THREE.Vector3(), sk = rig.mesh.skeleton as THREE.Skeleton & { afresh(): void; armBones(h: 'L' | 'R', drawn: boolean): ArmBones; __frozen?: unknown }
    let onTop = 0
    for (const [tall, wide] of [[1, 1], [0.9, 0.95], [0.94, 1.08], [1.06, 0.95], [1.1, 1.07]] as const) {
      rig.setBuild({ tall, wide } as Build)
      for (const [n, c] of cases.entries()) {
        sk.update = Object.getPrototypeOf(sk).update as () => void; delete sk.__frozen; sk.afresh()
        pose(rig, layer, c, n % 2 ? 22 : -22)
        const B = sk.boneMatrices!
        let deep = 0, low = 9
        for (const i of points) {
          v.set(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!)
          const o = slot + (v.x > 0 ? 0 : 8)
          if (row[i]) for (let k = 0; k < 4; k++) { const e = B[o + 4 + k]!, t = ((row[i]! - 1) * S.poses.length + Math.round(B[o + k]!)) * 8; if (e > 0) { v.x += e * F(hung[t]!); v.y += e * F(hung[t + 1]!); v.z += e * F(hung[t + 2]!) } }
          out.set(0, 0, 0)
          for (let k = 0; k < 4; k++) if (W[i * 4 + k]! > 0) out.addScaledVector(w.copy(v).applyMatrix4(M.fromArray(B, I[i * 4 + k]! * 16)), W[i * 4 + k]!)
          const ahead = Z - out.z
          deep = Math.max(deep, Math.min(Y - out.y, TOP.back + ahead, TOP.front - ahead))
          if (ahead > -TOP.back && ahead < TOP.front) low = Math.min(low, out.y - Y)
        }
        // (an inch of loose cloth may lie on the rail; it was five)
        expect(deep, `${tall} ${c.name}`).toBeLessThan(0.1)
        for (const h of ['L', 'R'] as const) expect(over(sk.armBones(h, true), h === 'L' ? 1 : -1), `${tall} ${c.name} ${h}`).toBeLessThanOrEqual(0.05)
        if (c.name.startsWith('calm')) { expect(low, `rests on top, ${tall} ${c.name}`).toBeLessThan(0.12); onTop++ }
      }
    }
    expect(onTop).toBe(40)
  }, 120000)
})

describe('a man at the boards turns after the play', () => {
  const go = (from: number, to: number, dt: number, s: number, play = (_: number): number => Math.sign(to)): { at: number[] } => {
    let q = turnAtBoards(undefined, from, Math.sign(from), true, dt)
    const at = [q.at]
    for (let t = dt; t < s; t += dt) { const p = play(t); q = turnAtBoards(q, Math.sign(p) * Math.abs(to), p, true, dt); at.push(q.at) }
    return { at }
  }
  it('in his own time, not in one picture, and gets there', () => {
    const { at } = go(-0.65, 0.65, 1 / 60, 3)
    for (let i = 1; i < at.length; i++) expect(Math.abs(at[i]! - at[i - 1]!)).toBeLessThan(0.02)
    expect(at.at(-1)).toBeCloseTo(0.65, 1)
  })
  it('the same at a slow pace', () => expect(go(-0.65, 0.65, 1 / 20, 1).at.at(-1)).toBeCloseTo(go(-0.65, 0.65, 1 / 60, 1).at.at(-2)!, 1))
  it('not to and fro while the puck is right in front of him', () => {
    for (const a of go(0.65, 0.65, 1 / 60, 3, (t) => 0.15 * Math.sin(t * 5)).at) expect(a).toBeGreaterThan(0.6)
  })
})
