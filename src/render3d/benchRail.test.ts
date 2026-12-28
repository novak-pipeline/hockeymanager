/** No arm of a man at the bench boards goes through them: posed by the game's own code at his real place, in every look, on both benches, in five sizes. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { ActionLayer } from './animLayer'
import { armOver, armTruth, type ArmBones } from './armTruth'
import { AthleteRig, BONE_NAMES } from './athlete'
import { hang, turnAtBoards } from './benchArms'
import { hold, moveAt, type BenchMove } from './benchMoves'
import { benchLook, withStick, type BenchLook, type BenchMood } from './benchPeople'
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
/** (as in the game: so many arms may look for their way in a picture) */
Object.defineProperty(renderer, 'benchPlans', { get: () => 1, set: () => {} })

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

const HAVE = existsSync(file('owner/whole_skater.bin')) && existsSync(file('owner/skater.glb'))
const SIZES = [{ tall: 1, wide: 1 }, { tall: 0.9, wide: 0.95 }, { tall: 0.94, wide: 1.08 }, { tall: 1.06, wide: 0.95 }, { tall: 1.1, wide: 1.07 }]
interface DrawnMan { rig: AthleteRig; layer: ActionLayer; fresh(): void; arm(h: 'L' | 'R'): ArmBones; /** How deep his arms are in the boards, and how low over them (ft); every `nth` point. */ boards(nth: number): { deep: number; low: number } }
async function drawnMan(): Promise<DrawnMan> {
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
  return {
    rig, layer, arm: (h) => sk.armBones(h, true),
    fresh: () => { sk.update = Object.getPrototypeOf(sk).update as () => void; delete sk.__frozen; sk.afresh() },
    boards: (nth) => {
      const B = sk.boneMatrices!
      let deep = 0, low = 9
      for (let n = 0; n < points.length; n += nth) {
        const i = points[n]!
        v.set(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!)
        const o = slot + (v.x > 0 ? 0 : 8)
        if (row[i]) for (let k = 0; k < 4; k++) { const e = B[o + 4 + k]!, t = ((row[i]! - 1) * S.poses.length + Math.round(B[o + k]!)) * 8; if (e > 0) { v.x += e * F(hung[t]!); v.y += e * F(hung[t + 1]!); v.z += e * F(hung[t + 2]!) } }
        out.set(0, 0, 0)
        for (let k = 0; k < 4; k++) if (W[i * 4 + k]! > 0) out.addScaledVector(w.copy(v).applyMatrix4(M.fromArray(B, I[i * 4 + k]! * 16)), W[i * 4 + k]!)
        const ahead = Z - out.z
        deep = Math.max(deep, Math.min(Y - out.y, TOP.back + ahead, TOP.front - ahead))
        if (ahead > -TOP.back && ahead < TOP.front) low = Math.min(low, out.y - Y)
      }
      return { deep, low }
    },
  }
}
type Look = (t: number) => { look: BenchLook; z: number; face: boolean }
/** Every change there is at the rail. */
function moves(ids: string[]): Array<[string, Look, Look]> {
  const all: Array<[string, Look, Look]> = []
  for (const id of ids) {
    const at = (mood: BenchMood, opts = {}, side = 0.5): Look => (t) => ({ look: benchLook('standing', 0, mood, id, side, t, null, opts), z: 44.6, face: mood === 'calm' })
    const seat: Look = () => ({ look: withStick(benchLook('seated', 0, 'calm', id, 0.4, 0), 'R'), z: 47.5, face: false })
    const bump = (bumpDx: number): Look => at('celebrate', { bump: true, bumpDx })
    for (const side of [-0.5, 0.5]) {
      const calm = at('calm', {}, side)
      for (const celly of ['armsUp', 'fistPump', 'glass']) all.push([`${id} ${side} calm to ${celly}`, calm, at('celebrate', { celly })], [`${id} ${side} ${celly} to calm`, at('celebrate', { celly }), calm])
      for (const dejected of ['headDown', 'headShake', 'leanBack']) all.push([`${id} ${side} calm to ${dejected} down`, calm, at('slump', { dejected })], [`${id} ${side} ${dejected} to calm`, at('slump', { dejected }), calm])
      all.push([`${id} ${side} bump to calm`, bump(0.3), calm])
    }
    for (const dx of [-0.8, 0.8]) for (const celly of ['armsUp', 'fistPump', 'glass']) all.push([`${id} ${celly} to bump ${dx}`, at('celebrate', { celly }), bump(dx)], [`${id} bump ${dx} to ${celly}`, bump(dx), at('celebrate', { celly })])
    all.push([`${id} bump from hand to hand`, bump(0.8), bump(-0.8)], [`${id} from his seat to bump`, seat, (t) => ({ ...bump(0.3)(t), look: withStick(bump(0.3)(t).look, 'R') })])
  }
  return all
}
/** Both elbows and wrists as drawn, then his head. */
const at = (m: DrawnMan): THREE.Vector3[] => [...(['L', 'R'] as const).flatMap((h) => { const b = m.arm(h); return [b.E, b.W].map((p) => p.clone().applyMatrix4(m.rig.mesh.matrixWorld)) }), new THREE.Vector3().setFromMatrixPosition(m.rig.bones.head.matrixWorld)]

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

  it.skipIf(!HAVE)('the drawn man, gloves and sleeves and all, short or tall', async () => {
    const man = await drawnMan()
    let onTop = 0
    for (const size of SIZES) {
      man.rig.setBuild(size as Build)
      for (const [n, c] of cases.entries()) {
        man.fresh()
        pose(man.rig, man.layer, c, n % 2 ? 22 : -22)
        const { deep, low } = man.boards(1), name = `${size.tall} ${c.name}`
        // (an inch of loose cloth may lie on the rail; it was five)
        expect(deep, name).toBeLessThan(0.1)
        for (const h of ['L', 'R'] as const) expect(over(man.arm(h), h === 'L' ? 1 : -1), `${name} ${h}`).toBeLessThanOrEqual(0.05)
        if (c.name.startsWith('calm')) { expect(low, `rests on top, ${name}`).toBeLessThan(0.12); onTop++ }
      }
    }
    expect(onTop).toBe(40)
  }, 120000)

  interface Went { deep: number; step: number; head: number; past: number; inside: number; low: number }
  interface Fig { rig: AthleteRig; layer: ActionLayer; sip: number; move?: BenchMove }
  const put = (man: DrawnMan, f: Fig, c: ReturnType<Look>, t: number): void => { man.fresh(); poseBench.call(renderer, f, { x: -22, z: 44.6, y: 0.6, heading: Math.PI, pose: 'standing' }, c.look, -22, c.z, Math.PI + c.look.yaw, c.face ? { yaw: Math.PI + c.look.yaw, pitch: 0, sip: 0 } : null, t) }
  /** Every picture from the one he is in to the last one `next` poses (it says when he is done): the most of each. */
  const watch = (man: DrawnMan, next: (t: number) => boolean): Went => {
    const w: Went = { deep: 0, step: 0, head: 0, past: 0, inside: 0, low: 0 }
    let was = at(man)
    for (let t = 1 / 60, on = true; on; t += 1 / 60) {
      on = next(t)
      const now = at(man), { deep, low } = man.boards(3)
      w.deep = Math.max(w.deep, deep); w.low = Math.max(w.low, low)
      for (const [k, p] of now.entries()) { const go = p.distanceTo(was[k]!); if (k < 4) w.step = Math.max(w.step, go); else w.head = Math.max(w.head, go) }
      for (const h of ['L', 'R'] as const) { const a = armTruth(man.arm(h), h === 'L' ? 1 : -1); w.past = Math.max(w.past, armOver({ ...a, inside: 0 })); w.inside = Math.max(w.inside, a.inside) }
      was = now
    }
    return w
  }
  const say = (name: string, w: Went): string => `${name}: ${Object.entries(w).map(([k, v]) => `${k} ${(v as number).toFixed(2)}`).join(', ')}`
  const fine = (name: string, w: Went): void => {
    said.push(say(name, w))
    if (process.env['SAY']) return
    expect(w.deep, said.at(-1)).toBeLessThan(0.1)
    // (ft in one picture at 60: 2.9 in the middle and 4.5 at worst when he was in another pose in the next one)
    expect(w.step, said.at(-1)).toBeLessThan(0.35)
    expect(w.head, said.at(-1)).toBeLessThan(0.2)
    expect(w.past, said.at(-1)).toBeLessThanOrEqual(0.05)
    expect(w.inside, said.at(-1)).toBeLessThan(0.1)
  }
  const said: string[] = []
  /** Over to `to`, from however he is drawn; `stop`: only so far (s). */
  const goTo = (man: DrawnMan, f: Fig, to: Look, up: boolean, stop = 9): Went => {
    f.move = { from: hold(man.rig), t0: 0, up }
    let after = 6
    return watch(man, (t) => { if (f.move && moveAt(f.move, t).done) delete f.move; if (!f.move) after--; put(man, f, to(t), t); return after > 0 && t < stop })
  }

  it.skipIf(!HAVE)('the drawn man on his way from one look to the next: never in one picture, never through the boards', async () => {
    const man = await drawnMan()
    for (const [i, size] of SIZES.entries()) {
      man.rig.setBuild(size as Build)
      for (const [n, [name, from, to]] of moves(i ? ['a11'] : ['a11', 'b27']).entries()) {
        // (all of them for a man of middling size, a third for the others; SAY=<file> runs them all and writes what each did)
        if (!process.env['SAY'] && i && n % 3 !== i % 3) continue
        const f: Fig = { rig: man.rig, layer: man.layer, sip: 0 }
        put(man, f, from(2), 2)
        fine(`${size.tall} ${name}`, goTo(man, f, to, !name.endsWith('calm') && !name.endsWith('down')))
      }
    }
  }, 400000)

  it('a seated man never lets go of his stick, whatever he goes over to', async () => {
    const T = await load('skater.glb'), rig = new AthleteRig(false, 0, T.groups?.map(() => new THREE.MeshBasicMaterial()) ?? new THREE.MeshBasicMaterial(), T), layer = new ActionLayer(T.clips), B = rig.bones, len = rig.dims.stickLen
    const end = (up: number): THREE.Vector3 => B.stick.localToWorld(new THREE.Vector3(0, up, 0))
    for (const h of ['L', 'R'] as const) {
      const id = 'a11', f = { rig, layer, sip: 0, id, move: undefined as BenchMove | undefined }
      const show = (look: BenchLook, t: number): void => { poseBench.call(renderer, f, { x: -26.6, z: 47.5, y: 0.6, heading: Math.PI, pose: 'seated' }, look, -26.6, look.reach ? 44.6 : look.standing ? 46.5 : 47.5, Math.PI + look.yaw, null, t) }
      const off = (): number => { const palm = B[`hand_${h}`].localToWorld(rig.gripPalm[h].clone()); return new THREE.Line3(end(0), end(len)).closestPointToPoint(palm, true, new THREE.Vector3()).distanceTo(palm) }
      const look = (mood: BenchMood, v = 0, opts = {}) => (t: number): BenchLook => withStick(benchLook('seated', v, mood, id, 0.4, t, null, opts), h)
      const all: Array<[string, (t: number) => BenchLook]> = [['armsUp', look('celebrate', 0, { celly: 'armsUp' })], ['stickUp', look('celebrate', 0, { celly: 'stickUp' })], ['fistPump', look('celebrate', 0, { celly: 'fistPump' })], ['bump', look('celebrate', 0, { bump: true, bumpDx: 0.3 })], ['headDown', look('slump', 0, { dejected: 'headDown' })], ['leanBack', look('slump', 0, { dejected: 'leanBack' })]]
      const calm = look('calm', h === 'R' ? 1 : 2)
      for (const [name, there] of all) for (const [from, to, up] of [[calm, there, true], [there, calm, false]] as const) {
        const what = `${h} ${name} ${up ? 'to' : 'from'}`
        f.move = undefined
        show(from(2), 2)
        expect(off(), what).toBeLessThan(0.12)
        f.move = { from: hold(rig), t0: 0, up }
        let was = [end(0), end(len)], most = 0
        for (let t = 1 / 60; t < 3.4; t += 1 / 60) {
          if (f.move && moveAt(f.move, t).done) f.move = undefined
          show(to(t), t)
          const now = [end(0), end(len)]
          for (const i of [0, 1]) most = Math.max(most, now[i]!.distanceTo(was[i]!))
          was = now
          expect(off(), `${what} ${t.toFixed(2)}`).toBeLessThan(0.12)
        }
        // (ft in a picture, either end of it; up over his head from the floor in one it was over 5)
        expect(most, what).toBeLessThan(0.75)
      }
    }
  })

  it.skipIf(!HAVE)('the drawn man called off half way goes on from where he is', async () => {
    const man = await drawnMan(), all = new Map(moves(['a11']).map(([n, from, to]) => [n, [from, to] as const]))
    for (const size of [SIZES[0]!, SIZES[1]!, SIZES[4]!]) {
      man.rig.setBuild(size as Build)
      for (const cut of [0.2, 0.35, 0.5]) for (const [first, then, up] of [['a11 0.5 calm to armsUp', 'a11 armsUp to bump 0.8', true], ['a11 -0.5 calm to fistPump', 'a11 fistPump to bump -0.8', true], ['a11 -0.5 bump to calm', 'a11 -0.5 calm to glass', true], ['a11 0.5 calm to glass', 'a11 0.5 glass to calm', false]] as const) {
        const f: Fig = { rig: man.rig, layer: man.layer, sip: 0 }, [from, to] = all.get(first)!
        put(man, f, from(2), 2)
        goTo(man, f, to, !first.endsWith('calm'), cut)
        fine(`${size.tall} ${first}, off after ${cut} s, ${then}`, goTo(man, f, all.get(then)![1], up))
      }
    }
  }, 200000)

  it.skipIf(!HAVE)('the drawn man turns after the play with a glove on the rail, and no arm flies', async () => {
    const man = await drawnMan()
    for (const size of SIZES) {
      man.rig.setBuild(size as Build)
      for (const id of ['a11', 'b27']) for (const [from, to] of [[-0.65, 0.65], [0.65, -0.65], [-0.98, 0.65]] as const) {
        const f: Fig = { rig: man.rig, layer: man.layer, sip: 0 }
        let turn = turnAtBoards(undefined, from, Math.sign(from), true, 1 / 60)
        const look = (t: number): ReturnType<Look> => { const l = benchLook('standing', 0, 'calm', id, Math.sign(to), t, null, {}); l.yaw = turn.at; return { look: l, z: 44.6, face: true } }
        put(man, f, look(0), 0)
        const w = watch(man, (t) => { turn = turnAtBoards(turn, to, Math.sign(to), true, 1 / 60); put(man, f, look(t), t); return t < 3.4 })
        said.push(say(`${size.tall} ${id} turning ${from} to ${to}`, w))
        if (process.env['SAY']) continue
        expect(w.deep, said.at(-1)).toBeLessThan(0.1)
        expect(w.step, said.at(-1)).toBeLessThan(0.28)
        // (one glove or the other is on top of the boards in every picture)
        expect(w.low, said.at(-1)).toBeLessThan(0.15)
        expect(w.past, said.at(-1)).toBeLessThanOrEqual(0.05)
      }
    }
  }, 200000)
  afterAll(() => { if (process.env['SAY']) writeFileSync(process.env['SAY'], said.join('\n')) })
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
