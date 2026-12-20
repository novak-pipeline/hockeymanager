import type { AthleteRig } from './athlete'
import { Bone, Quaternion, Vector3 } from 'three'
import { captureHinge, followPalms } from './capturePose'
import { carryPoint, carryShare } from './captureTouch'
import { describe, expect, it } from 'vitest'
import { CaptureSkating, joinAt, type SkateInput } from './captureSkating'
import { JOINS } from './captureJoins'
import { SkateAhead } from './captureAhead'
import { handOff } from './captureBlend'
import type { PosSnapshot } from '../render2d/timeline'

const dt = 1 / 30
const at = (o: Partial<SkateInput>): SkateInput => ({ speed: 16, forward: o.speed ?? 16, turn: 0, accel: 0, swing: 0, ...o })
const run = (c: CaptureSkating, s: SkateInput, secs: number, mirrored = false) => {
  const names: string[] = []
  for (let i = 0; i < secs * 30; i++) { c.step(s, dt, mirrored); names.push(c.move) }
  return names
}

describe('capture skating', () => {
  it('strides while he is sped up or held at speed, and quicker the harder he is pushed', () => {
    const laps = (accel: number) => {
      const c = new CaptureSkating()
      run(c, at({ accel }), 1)
      let n = 0, was = c.time
      for (let i = 0; i < 240; i++) { c.step(at({ accel }), dt, false); if (c.time < was) n++; was = c.time }
      expect(c.move).toBe('stride')
      return n
    }
    expect(laps(12)).toBeGreaterThan(laps(0))
  })
  it('coasts in the same take, on both skates, so there is no join between a stride and a glide', () => {
    const c = new CaptureSkating()
    run(c, at({ accel: 8 }), 1.3)
    run(c, at({ accel: -5 }), 2)
    expect(c.move).toBe('glide')
    expect(c.name).toBe('mc_stride_loop')
    const f = c.time * 30
    expect((f >= 3 && f <= 15) || (f >= 43 && f <= 59)).toBe(true)
  })
  it('crosses over to the side he turns, the other way round for the other hand', () => {
    const left = new CaptureSkating(), right = new CaptureSkating()
    run(left, at({ turn: 1, swing: 0.7 }), 1.5)
    run(right, at({ turn: 1, swing: 0.7 }), 1.5, true)
    expect(left.name).toBe('mc_xover_mirror')
    expect(right.name).toBe('mc_xover_loop')
  })
  it('holds a take: a curve that flickers does not flick him in and out', () => {
    const c = new CaptureSkating()
    let changes = 0, was = ''
    for (let i = 0; i < 300; i++) {
      const on = Math.floor(i / 4) % 2 === 0
      c.step(at({ turn: on ? 0.8 : -0.8, swing: on ? 0.5 : -0.5 }), dt, false)
      if (c.name !== was) changes++
      was = c.name
    }
    expect(changes).toBeLessThanOrEqual(10 / 0.45)
  })
  it('backs up at any pace', () => {
    const c = new CaptureSkating()
    run(c, { speed: 18, forward: -18, turn: 0, accel: 0 }, 1)
    expect(c.name).toBe('mc_back_loop')
  })
  it('digs in only for a real stop, and pushes off only when he goes back the other way', () => {
    const c = new CaptureSkating()
    run(c, at({ speed: 20 }), 1)
    expect(run(c, at({ speed: 14, turn: 1.6, swing: 0.9, accel: -3 }), 0.8)).not.toContain('stop')
    for (const reverse of [true, false]) {
      const s = new CaptureSkating()
      run(s, at({ speed: 16 }), 1)
      for (let i = 0; i < 12; i++) s.step(at({ speed: 12 - i, accel: -20, stopIn: 0.4 - i * dt, reverse }), dt, false)
      expect(s.move).toBe('stop')
      let last = 0
      for (let i = 0; i < 60 && s.move === 'stop'; i++) { last = s.time * 30; s.step(at({ speed: 5, accel: 10 }), dt, false) }
      if (reverse) expect(last).toBeGreaterThan(68)
      else expect(last).toBeLessThan(62)
    }
  })
  it('has a join for every pair of takes it can change between', () => {
    const loops = ['mc_stride_loop', 'mc_xover_loop', 'mc_xover_mirror', 'mc_back_loop']
    for (const a of loops) for (const b of [...loops, 'mc_turnA', 'mc_turnB']) if (a !== b) expect(joinAt(a, b, 9)[1]).toBeLessThan(40)
    for (const a of ['mc_turnA', 'mc_turnB']) for (const b of loops) expect(joinAt(a, b, 60)[1]).toBeLessThan(40)
    expect(Object.keys(JOINS).length).toBeGreaterThan(30)
  })
})

describe('captured hand-off', () => {
  it('starts where he was at the speed he had, and ends in the new take at rest', () => {
    for (const [x, v] of [[1, 0], [1, 4], [-0.6, 3], [0, 2]] as const) {
      expect(handOff(x, v, 0.48, 0)).toBeCloseTo(x)
      expect((handOff(x, v, 0.48, 1e-4) - x) / 1e-4).toBeCloseTo(v, 1)
      expect(handOff(x, v, 0.48, 0.48)).toBeCloseTo(0)
      expect(Math.abs(handOff(x, v, 0.48, 0.47))).toBeLessThan(0.002)
    }
  })
  it('moves a glove two feet without a frame that jolts', () => {
    const p = Array.from({ length: 20 }, (_, i) => handOff(2, 0, 0.48, i / 30))
    const worst = Math.max(...p.slice(2).map((x, i) => Math.abs(x - 2 * p[i + 1]! + p[i]!)))
    expect(worst * 30.48).toBeLessThan(4)
  })
})

describe('skate ahead', () => {
  const path = (fn: (t: number) => [number, number]) => new SkateAhead((t) => { const [x, y] = fn(t); return { home: [{ x, y }], away: [], homeIds: ['a'], awayIds: [] } as unknown as PosSnapshot }, (x) => x, (z) => z)
  it('reads speed, the turn to his left and the push', () => {
    const s = path((t) => [20 * Math.sin(t), 20 * Math.cos(t)]).read('a', 2, 0)!
    expect(s.speed).toBeCloseTo(20, 0)
    expect(s.turn).toBeCloseTo(1, 1)
    expect(path((t) => [0, 4 * t * t]).read('a', 2, 0)!.accel).toBeCloseTo(8, 0)
  })
  it('sees a stop and go back before it happens, and not a man who only eases off', () => {
    const s = path((t) => [0, -12 * (t - 2.6) ** 2]).read('a', 2, 0)!
    expect(s.reverse).toBe(true)
    expect(s.stopIn).toBeCloseTo(0.6, 1)
    expect(path((t) => [0, 20 * t - t * t]).read('a', 2, 0)!.stopIn).toBeNull()
    expect(path((t) => [0, t]).read('nobody', 2, 0)).toBeNull()
  })
})

describe('captured arms', () => {
  it('puts lateral flex on shoulder roll while preserving the elbow and wrist positions', () => {
    const down = new Vector3(0, -1, 0)
    for (const yaw of [-2.7, -1, 0.1, 1, 2.7]) {
      const up = new Quaternion()
      const fore = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw)
        .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -1.4))
      const initial = fore.clone()
      const hand = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 2)
      captureHinge(up, fore, hand)
      expect(down.clone().applyQuaternion(up).distanceTo(down)).toBeLessThan(1e-6)
      expect(up.clone().multiply(fore).angleTo(initial)).toBeLessThan(1e-6)
      const bend = down.clone().applyQuaternion(fore)
      expect(bend.z).toBeGreaterThan(0)
      expect(Math.abs(bend.x)).toBeLessThan(0.35)
      expect(down.angleTo(down.clone().applyQuaternion(hand))).toBeCloseTo(75 * Math.PI / 180)
    }
  })
  it('keeps a reachable puck and caps a miss at a foot', () => {
    expect(carryShare(0, 0)).toBe(1)
    expect(carryShare(0.6, 0.4)).toBe(1)
    expect(carryShare(-3, 4)).toBeCloseTo(0.2)
  })
  it('keeps the full puck inside the curved boards while limiting the miss', () => {
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const sx = x * 89.72, sz = z * 36.84
      const c = carryPoint(x * 85, z * 40, sx, sz, 0.125)
      expect(Math.hypot(c.x - sx, c.z - sz)).toBeLessThanOrEqual(1 + 1e-9)
      expect(Math.hypot(Math.abs(c.x) - 72, Math.abs(c.z) - 14.5)).toBeLessThanOrEqual(28 - 0.125)
    }
  })
  it('continues through both quiet strides during long braking', () => {
    const c = new CaptureSkating()
    run(c, at({ accel: -6 }), 1)
    for (let i = 0; i < 90; i++) {
      const previous = c.time
      c.step(at({ accel: -6 }), dt, false)
      expect(c.time).not.toBe(previous)
    }
    expect(c.leg).toBeGreaterThan(2)
  })
})

describe('marked two-hand skating', () => {
  it('keeps both gloves on the shaft at the same knob and lie for either shooting side', () => {
    for (const rightHanded of [false, true]) {
      const root = new Bone()
      const top = new Bone(), low = new Bone(), stick = new Bone(), blade = new Bone()
      root.add(top, low, stick, blade)
      root.rotation.y = 1
      top.position.set(0, 3.1, 1)
      low.position.set(rightHanded ? 0.8 : -0.8, 2.15, 1.9)
      const rig = {
        rightHanded, root, gripAxis: { L: null, R: null }, gripPalm: { L: new Vector3(), R: new Vector3() },
        bones: { hand_L: rightHanded ? top : low, hand_R: rightHanded ? low : top, stick, stick_blade: blade },
      } as unknown as AthleteRig
      followPalms(rig, 0.05, true)
      const axis = new Vector3(0, 1, 0).applyQuaternion(stick.quaternion)
      expect(stick.position.clone().addScaledVector(axis, 4.75).distanceTo(top.position)).toBeLessThan(1e-6)
      expect(low.position.clone().sub(stick.position).cross(axis).length()).toBeLessThan(0.14)
      expect(Math.abs(blade.position.y)).toBeLessThan(0.25)
      expect(low.quaternion.angleTo(new Quaternion())).toBe(0)
    }
  })
  it('rolls an inverted low palm underneath without translating either wrist', () => {
    const root = new Bone(), top = new Bone(), low = new Bone(), stick = new Bone(), blade = new Bone()
    root.add(top, low, stick, blade)
    top.position.set(0, 3.6, 1)
    low.position.set(0, 2.65, 2.15)
    low.rotation.y = -0.5
    const palm = new Vector3(0, -0.5, 0)
    const rig = {
      rightHanded: false, root, gripAxis: { L: new Vector3(0, 0, -1), R: null }, gripPalm: { L: palm, R: palm },
      bones: { hand_R: top, hand_L: low, stick, stick_blade: blade },
    } as unknown as AthleteRig
    const before = low.localToWorld(palm.clone())
    followPalms(rig, 0, true)
    const axis = new Vector3(0, 1, 0).applyQuaternion(stick.quaternion)
    const up = new Vector3(0, 1, 0).addScaledVector(axis, -axis.y)
    expect(new Vector3(-1, 0, 0).applyQuaternion(low.quaternion).dot(up)).toBeGreaterThan(0)
    expect(low.localToWorld(palm.clone()).distanceTo(before)).toBeLessThan(1e-6)
  })
  it('uses marked forward takes through a short speed change and mirrors edge selection', () => {
    for (const mirrored of [false, true]) {
      const c = new CaptureSkating(0, true)
      run(c, at({}), 2, mirrored)
      expect(c.name).toBe('mc_wide')
      run(c, at({ speed: 3 }), 0.2, mirrored)
      expect(c.name).toBe('mc_wide')
      run(c, at({ turn: 1.6 }), 2, mirrored)
      expect(c.name).toBe(mirrored ? 'mc_carryC' : 'mc_edges')
      run(c, at({ forward: -12 }), 2, mirrored)
      expect(c.name).toBe('mc_back_loop')
    }
  })
})
