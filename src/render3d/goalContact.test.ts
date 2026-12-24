import { expect, it } from 'vitest'
import { MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three'
import { goalRoom, holdRoom, type Arrival } from './goalRoom'
import { GoalGather, goalEnergy, previousReaction } from './goalGather'
import { GoalGlide } from './goalGlide'
import { AthleteRig } from './athlete'
import { clearOwn, standScorer } from './goalContact'

it('reconstructs each scorer history after seeks, including quiet goals and overtime', () => {
  const goals = Array.from({ length: 16 }, (_, i) => ({
    side: 'home', scorer: i % 3 ? 'a' : 'b', period: i < 12 ? 2 : 4,
  }))
  const last = new Map<string, string>()
  goals.forEach(({ scorer }, i) => {
    const previous = previousReaction(goals, i, scorer)
    expect(previous).toBe(last.get(scorer))
    const g = new GoalGather(scorer, goalEnergy(goals, i), undefined, previous)
    expect(g.reaction).not.toBe(previous)
    last.set(scorer, g.reaction)
  })
})

it('keeps all four lanes moving with the scorer even when the weak side starts far away', () => {
  const g = new GoalGather('s', 1, undefined, undefined, 'huddle')
  const men = ['s','a','b','c','d'].map((id,i) => ({ id, x: 60 - 15*i, z: -14 }))
  g.glide = new GoalGlide({ x: 60, z: -14, vx: -12, vz: 0, face: -1.57 }, 'upright')
  g.step(men, 1)
  expect(g.slots.get('a')).toBe(1)
  expect(new Set(g.slots.values()).size).toBe(4)
  g.step(men, 4.4)
  const before = new Map(g.offsets)
  g.step(men.reverse(), 4.5)
  for (const p of men) {
    const here = g.offsets.get(p.id)!, prev = before.get(p.id)!
    const speed = 10 * Math.hypot(here.dx - prev.dx, here.dz - prev.dz)
    expect(speed).toBeGreaterThan(2)
    expect(speed).toBeLessThan(15)
  }
})

const body = (id: string, x: number, z: number, vx = 0) => {
  const at = (dx: number, dy: number, dz: number) => {
    const m = new Object3D(); m.position.set(dx, dy, dz); root.add(m); return m
  }
  const root = new Object3D()
  root.position.set(x, 0, z)
  const bones = Object.fromEntries(['hips', 'chest', 'head', 'hand_L', 'hand_R', 'forearm_L', 'forearm_R', 'upperarm_L', 'upperarm_R',
    'thigh_L', 'thigh_R', 'shin_L', 'shin_R', 'foot_L', 'foot_R', 'spine', 'neck'].map((n, i) => [n, at(0, 3 + i * .05, 0)]))
  const stick = at(0, 0, 0), stick_blade = at(0, 0, 0)
  root.updateMatrixWorld(true)
  return { playerId: id, team: 'home', vx, vz: 0, worldX: { pos: x }, worldZ: { pos: z },
    rig: { root, bones: { ...bones, stick, stick_blade }, dims: { stickLen: 5, blade: .9 }, bladeWorld: () => null } }
}

it('follows a jumping target with a push, joins at his own speed, and holds still on a paused frame', () => {
  const s = body('s', 0, 0), a = body('a', 20, 0, -10)
  const line = [s, a] as unknown as Parameters<typeof goalRoom>[0]
  const arrivals = new Map<string, Arrival>()
  const dt = 1 / 60, xs: number[] = []
  for (let i = 0; i < 150; i++) {
    // a four-foot hop in the middle, the kind the spacing search makes
    a.worldX.pos = 20 - Math.min(10, i * dt * 10) - (i > 30 ? 4 : 0)
    a.rig.root.position.set(a.worldX.pos, 0, 0)
    a.rig.root.updateMatrixWorld(true)
    goalRoom(line, line[0]!, arrivals, dt)
    xs.push(a.rig.root.position.x)
  }
  const v = xs.slice(1).map((x, i) => (x - xs[i]!) / dt)
  for (let i = 1; i < v.length; i++) expect(Math.abs(v[i]! - v[i - 1]!)).toBeLessThan(1)
  expect(xs.at(-1)).toBeCloseTo(6, 0)
  a.rig.root.position.x = 6.9
  holdRoom(line, arrivals)
  expect(a.rig.root.position.x).toBe(xs.at(-1))
})

function holding(from: Vector3, to: Vector3) {
  const r = new AthleteRig(false, 0, new MeshStandardMaterial(), null)
  const stick = r.bones.stick
  r.root.updateMatrixWorld(true)
  const top = r.topHand === r.bones.hand_L ? 'L' : 'R'
  const palm = () => r.bones[`hand_${top}`].localToWorld(r.gripPalm[top].clone())
  const axis = to.clone().sub(from).normalize()
  const place = (along: number) => {
    stick.quaternion.copy(stick.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis)))
    stick.position.copy(stick.parent!.worldToLocal(palm().addScaledVector(axis, -along)))
    stick.updateMatrixWorld(true)
  }
  const line = () => {
    const heel = new Vector3().setFromMatrixPosition(stick.matrixWorld)
    const dir = new Vector3().setFromMatrixColumn(stick.matrixWorld, 1).normalize()
    return { heel, dir, knob: heel.clone().addScaledVector(dir, r.dims.stickLen) }
  }
  return { r, place, line }
}

it('brings a raised stick down over time, never in one frame, with the glove where it was on the shaft', () => {
  const { r, place, line } = holding(new Vector3(0, 1, 0), new Vector3(0.1, 0, 0.1))
  place(r.dims.stickLen - 2.4)
  const was = line()
  standScorer(r, 3.77, true)
  expect(was.dir.angleTo(line().dir)).toBeLessThan(0.05)
  expect(was.heel.distanceTo(line().heel)).toBeLessThan(0.3)
})

it('keeps the butt end and the blade of his stick out of the ice', () => {
  for (const up of [true, false]) {
    const { r, place, line } = holding(new Vector3(0.1, up ? 1 : 0, 0.1), new Vector3(0, up ? 0 : 1, 0))
    r.root.position.y -= up ? 1.5 : 0.6
    r.root.updateMatrixWorld(true)
    place(up ? r.dims.stickLen - 2.4 : r.dims.stickLen - 0.28)
    expect(Math.min(line().heel.y, line().knob.y)).toBeLessThan(0)
    clearOwn(r)
    expect(Math.min(line().heel.y, line().knob.y)).toBeGreaterThan(-0.02)
  }
})
