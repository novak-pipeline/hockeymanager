import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from '../athlete'
import { approachPush } from '../dekeMove'
import { SkatingCore, type CoreInput } from './core'
import { Eased, LAST_WORD, Settled } from './lastWord'
import { GAITS, PUSHES, TOE_OFF, track } from './moves'
import { ACTION_PLUGS, noAsk, plugFor, SKATED } from './plugs'
import { styleFor } from './style'
import { CLIPS } from '../animCatalog'
import { PASS_MOVES, passQuick, type PassMove } from '../passMoves'

describe('the authored pushes', () => {
  it('start and end under him with both skates on the ice, and are out in full as the toe leaves it', () => {
    for (const [name, p] of [...Object.entries(PUSHES), ...Object.entries(GAITS).map(([g, q]) => [`${g} start`, q.start] as const)]) {
      for (const t of [p.out, p.back, p.lift, p.heel, p.sway, p.rise, p.open, p.twist]) expect(track(t, 0), name).toBe(0)
      for (const t of [p.out, p.back, p.lift, p.heel, p.sway, p.rise]) expect(track(t, 1), name).toBe(0)
      expect(track(p.out, TOE_OFF), name).toBeGreaterThan(0.9)
      expect(track(p.lift, TOE_OFF - 0.01), name).toBeLessThan(0.01)
    }
  })
  it('a track never overshoots its keys', () => {
    for (let u = 0; u <= 1; u += 0.01) {
      const v = track(PUSHES.stride.out, u)
      expect(v).toBeGreaterThanOrEqual(-1e-9)
      expect(v).toBeLessThanOrEqual(1 + 1e-9)
    }
  })
})

describe('styles and plugs', () => {
  it('a man keeps his style, and twenty men have several', () => {
    expect(styleFor('p7')).toEqual(styleFor('p7'))
    expect(new Set(Array.from({ length: 20 }, (_, i) => styleFor(`p${i}`).name)).size).toBeGreaterThanOrEqual(4)
    const mean = (b: { skating: number; strength: number; tall: number }, k: 'quick' | 'low' | 'wide' | 'size'): number => Array.from({ length: 200 }, (_, i) => styleFor(`p${i}`, b)[k]).reduce((a, x) => a + x, 0) / 200
    const mid = { skating: 0, strength: 0, tall: 0 }
    expect(mean({ ...mid, tall: 1 }, 'quick')).toBeLessThan(mean({ ...mid, tall: -1 }, 'quick') - 0.1)
    expect(mean({ ...mid, skating: 1 }, 'low')).toBeGreaterThan(mean({ ...mid, skating: -1 }, 'low') + 0.1)
    expect(mean({ ...mid, skating: 1 }, 'size')).toBeGreaterThan(mean({ ...mid, skating: -1 }, 'size'))
    expect(mean({ ...mid, strength: 1 }, 'wide')).toBeGreaterThan(mean({ ...mid, strength: -1 }, 'wide') + 0.1)
  })
  it('every plug is a clip we have; base holds and skating clips are nobody\'s action', () => {
    for (const n of Object.keys(ACTION_PLUGS)) expect(CLIPS[n], n).toBeDefined()
    expect(plugFor('hold_two')).toBeNull()
    for (const n of SKATED) expect(plugFor(n)).toBeNull()
    expect(plugFor('hit_fall')!.legs).toBe('clip')
  })
})

/** One man on a path: speed and turn per second in, what his body did out. */
function skate(id: string, secs: number, a: (t: number, v: number) => number, turn: (t: number) => number = () => 0, o: { v0?: number; facing?: number; right?: boolean; hz?: number; posture?: number; drop?: number; approach?: boolean } = {}) {
  const rig = new AthleteRig(false, 3, new THREE.MeshBasicMaterial())
  if (o.right) { rig.rightHanded = true; rig.mirrorW = 1 }
  const core = new SkatingCore()
  const hz = o.hz ?? 60
  let x = 0, z = 0, dir = 0, v = o.v0 ?? 0
  const rows: Array<{ t: number; v: number; knee: { L: number; R: number }; low: { L: number; R: number }; slip: number; slide: number; hip: number; move: string; lean: number; apart: number; head: THREE.Vector3 }> = []
  const was: Record<string, THREE.Vector3> = {}
  for (let k = 0; k <= secs * hz; k++) {
    const t = k / hz
    v = Math.max(0, v + a(t, v) / hz); dir += turn(t) / hz
    x += Math.sin(dir) * v / hz; z += Math.cos(dir) * v / hz
    rig.root.position.set(x, 0, z); rig.root.rotation.set(0, dir + (o.facing ?? 0), 0)
    const i: CoreInput = { approach: o.approach ? approachPush(secs - t, secs, false) : 0, id, dt: k ? 1 / hz : 0, cut: k === 0, vx: Math.sin(dir) * v, vz: Math.cos(dir) * v, posture: o.posture ?? 0.5, look: 0, set: false, ask: { ...noAsk(), drop: o.drop ?? 0 }, trunk: 0, own: 1 }
    core.pose(rig, i)
    if (o.right) rig.mirrorPose(1)
    rig.root.updateMatrixWorld(true)
    const at = (n: string): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(rig.bones[n as 'hips'].matrixWorld)
    const row = { t, v, knee: { L: 0, R: 0 }, low: { L: 0, R: 0 }, slip: 0, slide: 0, hip: at('hips').y, move: core.read(rig).move as string, lean: 0, apart: at('foot_L').distanceTo(at('foot_R')), head: rig.root.worldToLocal(at('head')) }
    const nh = at('neck').sub(at('hips')); row.lean = Math.acos(nh.y / nh.length())
    for (const h of ['L', 'R'] as const) {
      const T = at(`thigh_${h}`), K = at(`shin_${h}`), F = at(`foot_${h}`), e = rig.bones[`foot_${h}`].matrixWorld.elements
      row.knee[h] = Math.PI - T.sub(K).angleTo(F.clone().sub(K))
      row.low[h] = Math.min(...[-0.3, 0.55].map((q) => F.y - rig.dims.skate * e[5]! + q * e[9]!))
      const p = was[h]
      if (p && row.low[h] < 0.02) row.slip = Math.max(row.slip, Math.abs((F.x - p.x) * hz * e[10]! - (F.z - p.z) * hz * e[8]!) / (Math.hypot(e[8]!, e[10]!) || 1))
      // (the same for the blade itself, under the boot: an ankle rolls over it)
      const S = new THREE.Vector3(0, -rig.dims.skate, 0.15).applyMatrix4(rig.bones[`foot_${h}`].matrixWorld), s = was[`${h}s`]
      if (s && row.low[h] < 0.02) row.slide = Math.max(row.slide, Math.abs((S.x - s.x) * hz * e[10]! - (S.z - s.z) * hz * e[8]!) / (Math.hypot(e[8]!, e[10]!) || 1))
      was[`${h}s`] = S
      was[h] = F
    }
    rows.push(row)
  }
  return rows
}
const pct = (a: number[], q: number): number => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))]!

describe('the skating core', () => {
  const rush = skate('p1', 5, (t, v) => (t < 0.3 ? 0 : 14 * (1 - v / 29)))
  it('drives with a nearly straight leg over a deeply bent one, low and forward', () => {
    const hard = rush.filter((r) => r.t > 1.5 && r.t < 3)
    expect(Math.min(...hard.map((r) => Math.min(r.knee.L, r.knee.R)))).toBeLessThan(0.5)
    expect(pct(hard.map((r) => Math.max(r.knee.L, r.knee.R)), 0.5)).toBeGreaterThan(1.2)
    expect(pct(hard.map((r) => r.lean), 0.5)).toBeGreaterThan(0.55)
  })
  it('always has steel on the ice, never under it, and does not slide across the blade', () => {
    for (const rows of [rush, skate('p2', 5, () => 0, () => 1.2, { v0: 15 }), skate('p3', 4, (_, v) => 7 * (1 - v / 16), () => 0, { facing: Math.PI }), skate('p4', 4, () => 0, () => 0, { v0: 14, right: true })]) {
      expect(Math.max(...rows.map((r) => Math.min(r.low.L, r.low.R)))).toBeLessThan(0.06)
      expect(Math.min(...rows.map((r) => Math.min(r.low.L, r.low.R)))).toBeGreaterThan(-0.05)
      expect(pct(rows.slice(30).map((r) => r.slip), 0.5)).toBeLessThan(2)
    }
  })
  it('a skate on the ice runs along its blade: he pushes off it, it does not slide out from under him', () => {
    for (const rows of [rush, skate('p5', 6, (_, v) => 6 * (1 - v / 22), (t) => Math.sin(t * 1.3)), skate('p6', 5, () => -0.5, () => 0.5, { v0: 20, right: true }), skate('p8', 5, () => 0, (t) => 0.6 * Math.sin(t), { v0: 12, facing: Math.PI })])
      expect(pct(rows.slice(20).map((r) => r.slide), 0.85)).toBeLessThan(0.6)
  })
  it('slowing to nothing and shuffling about, he picks his skates up and sets them down: none is dragged', () => {
    for (const [id, right] of [['s1', false], ['s2', true], ['s3', false]] as const) {
      const rows = skate(id, 6, (t, v) => (t < 1.5 ? -5 : Math.sin(t * 2.6) * 1.2 - v * 0.4), (t) => (t > 2.5 ? 0.9 : 0), { v0: 7, right })
      const slow = rows.filter((r) => r.t > 1.7)
      expect(pct(slow.map((r) => r.slide), 0.95)).toBeLessThan(0.5)
    }
  })
  it('men stop in different ways: one stands up in it, one holds a skate up', () => {
    const id = (g: string): string => { let n = 0; while (styleFor(`s${n}`).gait !== g) n++; return `s${n}` }
    const at = (g: string) => skate(id(g), 1.2, (t) => (t < 0.4 ? 0 : -30), () => 0, { v0: 26 }).filter((r) => r.t > 0.85 && r.t < 1.05)
    const mean = (g: string, f: (r: ReturnType<typeof at>[number]) => number): number => { const a = at(g); return a.reduce((q, r) => q + f(r), 0) / a.length }
    expect(mean('tall', (r) => r.hip)).toBeGreaterThan(mean('classic', (r) => r.hip) + 0.2)
    expect(mean('quick', (r) => Math.max(r.low.L, r.low.R))).toBeGreaterThan(0.1)
    expect(mean('classic', (r) => Math.max(r.low.L, r.low.R))).toBeLessThan(0.06)
    for (const g of Object.keys(GAITS)) expect(mean(g, (r) => Math.min(r.low.L, r.low.R)), g).toBeLessThan(0.05)
  })
  it('a dip in his speed is not a hockey stop', () => {
    const rows = skate('s4', 4, (t) => (t > 1.5 && t < 1.6 ? -12 : 0), () => 0, { v0: 22 })
    expect(rows.some((r) => r.move === 'stop')).toBe(false)
  })
  it('never jerks his head: starts, stops and pivots are eased', () => {
    const jerk = (rows: ReturnType<typeof skate>): number => Math.max(...rows.slice(2).map((r, i) => r.head.clone().addScaledVector(rows[i + 1]!.head, -2).add(rows[i]!.head).length() * 3600 * 0.3048))
    expect(jerk(rush)).toBeLessThan(60)
    expect(jerk(skate('p1', 2, (t) => (t > 0.5 ? -30 : 0), () => 0, { v0: 24 }))).toBeLessThan(60)
    expect(jerk(skate('p1', 4, () => 0, (t) => (t > 1 && t < 2 ? 2 : 0), { v0: 18 }))).toBeLessThan(60)
  })
  it('names what he does: stop, cross, carve, back, glide', () => {
    const has = (rows: ReturnType<typeof skate>, m: string): boolean => rows.some((r) => r.move === m)
    expect(has(skate('p1', 2, (t) => (t > 0.5 ? -30 : 0), () => 0, { v0: 24 }), 'stop')).toBe(true)
    expect(has(skate('p1', 3, () => 3, () => 1.2, { v0: 14 }), 'cross')).toBe(true)
    expect(has(skate('p1', 2, () => -4, () => 1.6, { v0: 20 }), 'carve')).toBe(true)
    expect(has(skate('p1', 2, () => 2, () => 0, { v0: 8, facing: Math.PI }), 'back')).toBe(true)
    expect(has(skate('p1', 4, () => -1, () => 0, { v0: 14 }), 'glide')).toBe(true)
  })
  it('keeps taking easy pushes on a decelerating shootout approach', () => {
    for (const right of [true, false]) {
      const frames = skate('p1', 5, () => -3, () => 0, { v0: 22, right, approach: true })
      for (let i = 1; i <= 3; i++) {
        expect(frames.some(f => f.t >= i && f.t < i + 1 && f.move === 'stride')).toBe(true)
      }
    }
  })
  it('strides in runs when he holds his speed, does not stop when he works flat out, and never pushes while he loses speed', () => {
    const rides = (o: ReturnType<typeof skate>): number => o.filter((f) => f.move === 'glide').length / o.length
    for (const id of ['p1', 'p2', 'p3', 'p4']) {
      const hold = rides(skate(id, 12, () => 0, () => 0, { v0: 15 }).slice(120))
      expect(hold).toBeGreaterThan(0.1)
      expect(hold).toBeLessThan(0.85)
      expect(rides(skate(id, 2.4, () => 9, () => 0, { v0: 6 }).slice(60))).toBeLessThan(0.05)
      expect(rides(skate(id, 3, () => -4, () => 0, { v0: 22 }).slice(75))).toBeGreaterThan(0.9)
    }
  })
  it('a short burst out of a glide does not throw one leg out in full: his push is as big as the work that lasts', () => {
    // (he holds 14 ft/s, is asked for 12 ft/s² for a quarter of a second, and loses it again: the match of 2026-12-25, one leg out alone)
    const far = (a: (t: number) => number, from: number, to: number): number => ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].reduce((sum, id) => {
      const rows = skate(id, to, a, () => 0, { v0: 14 }).filter((r) => r.t > from)
      return sum + Math.max(...rows.map((r) => r.apart)) / 6
    }, 0)
    const burst = far((t) => (t > 2 && t < 2.25 ? 12 : t >= 2.25 && t < 2.75 ? -6 : 0), 2, 3.6), hard = far((t) => (t > 2 ? 9 : 0), 2, 3.6)
    expect(burst).toBeLessThan(hard - 0.4)
  })
  it('sets off from a stand, turning or not, without his hips or his head being pulled down', () => {
    for (const id of ['s1', 's3', 's4']) for (const turn of [0, 3.5]) for (const facing of [0, 1.5, 3]) {
      const rows = skate(id, 2.6, (t, v) => (t < 1 ? 0 : 26 * (1 - v / 24)), (t) => (t > 0.8 && t < 1.8 ? turn : 0), { facing })
      expect(Math.max(...rows.slice(2).map((r, k) => Math.abs(r.hip - 2 * rows[k + 1]!.hip + rows[k]!.hip) * 3600 * 0.3048))).toBeLessThan(25)
    }
  })
  it('a hard stop takes his hips down and the first push brings them up, neither at a jump; and that push comes at once', () => {
    for (const id of ['p1', 'p2', 'p4', 'p6', 'p11', 'p17']) for (const curve of [0, 1.2]) {
      const go = 2.55, r = skate(id, 4.4, (t, v) => (t < 1.4 ? 0 : t < go ? (v > 5 ? -20 : 0) : 15 * (1 - v / 29)), (t) => (t > 1.4 && t < 2 ? curve : 0), { v0: 25 })
      const near = r.filter((q) => q.t > 1.3 && q.t < 3.6)
      // (one skate out of his reach used to pull him down onto his knees, and let him go again)
      expect(Math.min(...near.map((q) => q.hip)), `${id} ${curve} depth`).toBeGreaterThan(2)
      for (let k = 24; k < near.length; k++) expect(Math.abs(near[k]!.hip - near[k - 24]!.hip), `${id} ${curve} ${near[k]!.t.toFixed(2)}`).toBeLessThan(0.55)
      const push = r.find((q) => q.t > go && (q.move === 'stride' || q.move === 'start'))
      expect(push?.t ?? 9, `${id} ${curve} first push`).toBeLessThan(go + 0.5)
    }
  })
  it('one crossover does not stand him up: his back goes with it slowly, whatever his style', () => {
    const upright = Array.from({ length: 60 }, (_, i) => `p${i}`).filter((id) => styleFor(id).name === 'upright').slice(0, 4)
    expect(upright.length).toBe(4)
    for (const id of [...upright, 'p1', 'p2', 'p4']) {
      const lean = skate(id, 4, (_t, v) => 12 * (1 - v / 24), (t) => (t > 2.6 && t < 3.1 ? 1.4 : 0), { v0: 16, posture: 0.1 }).filter((q) => q.t > 2.5 && q.t < 3.6).map((q) => q.lean)
      expect(Math.max(...lean) - Math.min(...lean), id).toBeLessThan(0.18)
    }
  })
  it('his speed going up and down with a man on him does not throw him forward and back', () => {
    for (const id of ['p1', 'p2', 'p4', 'p38']) {
      const z = skate(id, 5, (t) => 14 * Math.sin((2 * Math.PI * t) / 0.8), () => 0, { v0: 8, posture: 0 }).filter((q) => q.t > 2).map((q) => q.head.z)
      expect(Math.max(...z) - Math.min(...z), id).toBeLessThan(0.35)
    }
  })
  it('nor when a dip takes him down to walking pace for a moment: that is not a start', () => {
    const men = ['p1', 'p2', 'p4', 'p38'], swing = men.map((id) => {
      const z = skate(id, 6, (t, v) => 12 * (4.5 + 4 * Math.cos((2 * Math.PI * t) / 1.3) - v), () => 0, { v0: 8, posture: 0 }).filter((q) => q.t > 2).map((q) => q.head.z)
      return Math.max(...z) - Math.min(...z)
    })
    expect(swing.reduce((a, b) => a + b, 0) / men.length).toBeLessThan(0.6)
  })
  it('and from a standstill his weight goes forward with the first stride, not after it', () => {
    for (const id of ['p1', 'p2', 'p4', 'p38']) {
      const r = skate(id, 1.5, (t) => (t > 0.5 ? 15 : 0), () => 0, { posture: 0.2 }), at = (t: number): number => r.find((q) => q.t >= t)!.head.z
      expect(at(0.85) - at(0.45), id).toBeGreaterThan(0.18)
    }
  })
  it('and so does a man who comes on over the boards already moving', () => {
    for (const id of ['p1', 'p2', 'p4', 'p38']) {
      const r = skate(id, 1, () => 15, () => 0, { v0: 4, posture: 0.2 }), at = (t: number): number => r.find((q) => q.t >= t)!.head.z
      expect(at(0.4) - at(0.05), id).toBeGreaterThan(0.28)
    }
  })
  it('a deke that begins in a stop does not add its drop to the drop of the stop', () => {
    for (const id of ['p1', 'p2', 'p12']) {
      const r = skate(id, 2.2, (t) => (t > 1 ? -24 : 0), () => 0, { v0: 22, posture: 0.1, drop: 0.5 }).filter((q) => q.t > 1)
      expect(Math.min(...r.map((q) => q.hip)), id).toBeGreaterThan(1.95)
    }
  })
  it('two men given the same skate are not in step', () => {
    const other = skate('p9', 5, (t, v) => (t < 0.3 ? 0 : 14 * (1 - v / 29)))
    const d = rush.map((r, i) => Math.abs(r.knee.L - other[i]!.knee.L)).slice(120)
    expect(pct(d, 0.5)).toBeGreaterThan(0.15)
  })
})

describe('the last word', () => {
  const dt = 1 / 60
  it('a head thrown off its place comes back to it once, and does not swing past; one that goes with the body stays on it', () => {
    for (const dt of [1 / 60, 1 / 28]) {
      const e = new Settled(), goal = new THREE.Vector3(0, 3.7, 0)
      for (let i = 0; i < 10; i++) e.step(goal, dt, LAST_WORD.head, LAST_WORD.headPull)
      goal.y = 4.3
      let over = 0
      for (let t = 0; t < 1.5; t += dt) over = Math.max(over, e.step(goal, dt, LAST_WORD.head, LAST_WORD.headPull).y - goal.y)
      expect(over).toBeLessThan(0.12)
      expect(Math.abs(e.at.y - goal.y)).toBeLessThan(0.01)
      // side to side two feet, once in 1.4 s: as hard as a carrier weaves
      const w = new Settled()
      for (let t = 0; t < 4; t += dt) { goal.set(2 * Math.sin((2 * Math.PI * t) / 1.4), 3.7, 0); w.step(goal, dt, LAST_WORD.head, LAST_WORD.headPull); if (t > 1) expect(w.at.distanceTo(goal)).toBeLessThan(0.05) }
    }
  })
  it('leaves ordinary motion exactly as it was', () => {
    const e = new Eased()
    const g = new THREE.Vector3()
    for (let k = 0; k < 120; k++) {
      g.set(Math.sin(k * dt * 4), Math.cos(k * dt * 3), 0)
      expect(e.step(g, dt, LAST_WORD.hand).distanceTo(g)).toBeLessThan(1e-9)
    }
  })
  it('turns a jump into a short move that never pulls harder than it may, and gets there', () => {
    const e = new Eased()
    const at = [0, 1, 2, 3].map(() => e.step(new THREE.Vector3(), dt, LAST_WORD.hand).clone())
    for (let k = 0; k < 60; k++) at.push(e.step(new THREE.Vector3(1, 0, 0), dt, LAST_WORD.hand).clone())
    for (let k = 2; k < at.length; k++) {
      const a = at[k]!.clone().sub(at[k - 1]!).sub(at[k - 1]!.clone().sub(at[k - 2]!)).length() / (dt * dt)
      expect(a).toBeLessThan(LAST_WORD.hand * 1.01)
    }
    expect(at[at.length - 1]!.x).toBeCloseTo(1, 2)
  })
})

describe('a passer', () => {
  it('has quick hands only from the start of the sweep to just after the release', () => {
    for (const k of Object.keys(PASS_MOVES) as PassMove[]) {
      const keys = PASS_MOVES[k].keys
      expect(passQuick(k, keys[1]!.u - 0.08), k).toBe(0)
      expect(passQuick(k, 0), k).toBe(1)
      expect(passQuick(k, 0.19), k).toBe(0)
    }
  })
  it('steered, a blade is at the puck on the release frame, never harder than its cap', () => {
    const e = new Eased(), dt = 1 / 60, cap = 900, to = new THREE.Vector3(1.2, 0, 0.4), go = new THREE.Vector3(0, 0, 20)
    const at = [0, 1].map(() => e.step(new THREE.Vector3(), dt, cap).clone())
    for (let left = 0.2; left > -1e-6; left -= dt) at.push(e.steer(to, go, left, dt, cap, to).clone())
    expect(at.at(-1)!.distanceTo(to)).toBeLessThan(0.12)
    for (let i = 2; i < at.length; i++) expect(at[i]!.clone().sub(at[i - 1]!).sub(at[i - 1]!.clone().sub(at[i - 2]!)).length() / dt / dt).toBeLessThan(cap * 1.01)
  })
  it('...and in a picture that stumbles too: what is left is made up once, not six times over', () => {
    // (at 90 ms a picture the blade was thrown up to 6 ft off in the one before the puck left, and came back in the next)
    for (const dt of [1 / 60, 1 / 30, 1 / 20, 0.09]) for (const first of [0.2, 0.17, 0.13, 0.1]) {
      const e = new Eased(), to = new THREE.Vector3(0.8, 0, 0.3), go = new THREE.Vector3(0, 0, 20), free = 1e5
      for (let i = 0; i < 2; i++) e.step(new THREE.Vector3(), dt, free)
      let left = first
      for (; left > 1e-6; left -= dt) {
        const at = e.steer(to, go, left, dt, free, to)
        // before the puck goes, no further off the spot than the way a sweep comes from
        expect(at.distanceTo(to), `${dt} ${left}`).toBeLessThan(1.6)
      }
      // as it goes, on it
      expect(e.steer(to, go, 0, dt + left, free, to).distanceTo(to), `${dt} at the release`).toBeLessThan(0.01)
    }
  })
})
