import { projectNdc } from './project'
import { boardsRoom } from '../rinkShape'
import type { CamPose } from './project'
import type { GameStream } from '@domain'
import { officialCalls } from '../officialSignals'
import { callerCost, signal, signalDuration } from '../signalMotion'
import { penaltyCalls, penaltySignalS, stoppageReplays } from '../../render2d/broadcast/replayPackage'
import { describe, expect, it } from 'vitest'
import { behindHim, ClearLine, inTheWay, nearLens, LATER_S, onHisWay, type Mover } from './clearLine'
import { boxDoorStand, clearSide, faceSide, lowDotPose, pastLinesman, keepsTheLine, SEATED, seatedFor, seatedPush, seatedStand, sideDotPose, signFacing, StandCamera } from './directorCams'
import { backInFront, planSave, planTight, planNetView, planOpening, REPLAY_CAM, ReplayCamera } from './replay'
import { whistleLook } from './stoppages'
import { seesTo, TURNOVER } from './ahead'
import { BroadcastCamera, FIXED_STAND, standAt } from './broadcast'

describe('a clear line to the man the shot is about', () => {
  it('a man between the lens and him is in the way; one behind him, hugging him or off to the side is not', () => {
    const cam = { x: 0, z: 0 }
    const him = { x: 0, z: 20 }
    expect(inTheWay(cam, him, [{ x: 0, z: 9 }])).toBeGreaterThan(0.8)
    expect(inTheWay(cam, him, [{ x: 0, z: 26 }, { x: 1, z: 18 }, { x: 8, z: 9 }])).toBe(0)
  })

  it('the low faceoff stand moves along the glass when a winger stands in its foreground, and stays when nobody does', () => {
    expect(clearSide(69, 22, []).along).toBe(0)
    const p = lowDotPose(69, 22)
    const back = { x: p.px - 8, z: p.pz - 1 }
    const q = lowDotPose(69, 22, clearSide(69, 22, [back]).along)
    expect(Math.abs(q.pz - p.pz)).toBeGreaterThan(3)
  })

  it('a man by the near boards is shot along them: the lens stays over the ice and off him', () => {
    for (const x of [-80, -10, 40]) for (const facing of [0, 1.5, 3, 4.5]) {
      const c = new StandCamera('man', { end: 1, x: 0, z: 0 })
      const p = c.step({ dt: 0, t: 0, aspect: 16 / 9, puck: { x, y: 0, z: -36 }, ahead: [], men: [], subject: { x, z: -36, facing } })!
      expect(p.pz).toBeGreaterThanOrEqual(-41)
      expect(Math.hypot(p.px - x, p.pz + 36)).toBeGreaterThan(18)
    }
  })

  it('a shot on a man opens on the side he faces, and never from across the line', () => {
    const want = Math.PI + 1 // (from the broadcast side, round to one side)
    expect(Math.abs(faceSide(want, Math.PI) - Math.PI)).toBeCloseTo(0.5, 6) // he looks at the camera's side: three-quarter
    for (let f = 0; f < 6.28; f += 0.1) expect(Math.cos(faceSide(want, f))).toBeLessThan(0)
  })

  it('opens on the clear side, holds still while nobody comes, and walks round, never jumps, when somebody does', () => {
    const c = new ClearLine()
    const him = { x: 0, z: 0, vx: 0, vz: 0 }
    const ok = (): boolean => true
    expect(c.step(0, him, 0, 20, [], ok)).toBe(0)
    for (let t = 0.05; t < 1; t += 0.05) expect(c.step(t, him, 0, 20, [{ x: 30, z: 30 }], ok)).toBe(0)
    let last = 0
    for (let t = 1; t < 4; t += 1 / 30) {
      const a = c.step(t, him, 0, 20, [{ x: 0, z: 10 }], ok)
      expect(Math.abs(a - last)).toBeLessThan(0.03)
      last = a
    }
    expect(inTheWay({ x: Math.sin(last) * 20, z: Math.cos(last) * 20 }, him, [{ x: 0, z: 10 }])).toBeLessThan(0.3)
    expect(new ClearLine().step(0, him, 0, 20, [{ x: 0, z: 10 }], ok)).not.toBe(0)
  })

  it('told where the men will skate, it opens on the side nobody crosses, though nobody is in the way yet and he turns on his way', () => {
    const him = { x: 0, z: 0, later: LATER_S.map(() => ({ x: 0, z: 0 })) }
    const ok = (): boolean => true
    // (he stands off to the side, looks as if he will stay there, and then skates across in front)
    const path = (s: number): { x: number; z: number } => ({ x: s < 0.8 ? 14 : 14 - 12 * (s - 0.8), z: 11 })
    const man = { ...path(0), vx: 0, vz: 0 }
    const a = new ClearLine().step(0, him, 0, 20, [{ ...man, later: LATER_S.map(path) }], ok)
    expect(new ClearLine().step(0, him, 0, 20, [man], ok)).toBe(0)
    const worst = (b: number): number => Math.max(...[0, ...LATER_S].map((s) => inTheWay({ x: Math.sin(b) * 20, z: Math.cos(b) * 20 }, him, [path(s)])))
    expect(worst(0)).toBeGreaterThan(0.8)
    expect(worst(a)).toBeLessThan(worst(0) / 2)
  })

  it('a defenceman behind his own circle is not a dark back at the side of the low faceoff shot', () => {
    for (const x of [69, -69]) for (const z of [22, -22]) {
      const e = Math.sign(x)
      // (where the tape had him at the drop in 29 low shots of 37)
      const man = { x: e * 84.5, z: z * 0.66 }
      const seen = (along: number): number => { const n = projectNdc(lowDotPose(x, z, along), 16 / 9, man.x, 4, man.z); return n.front ? Math.abs(n.x) : 9 }
      const r = clearSide(x, z, [man])
      expect(seen(r.along)).toBeGreaterThan(1.05)
      expect(r.cost).toBeLessThan(0.7)
      // (a man who stands in it from everywhere along there, at one of the three moments looked at: the shot from above instead)
      const wall = [0, 4, 8, 12, 16, 20].map((k) => ({ x: e * 80, z: z + Math.sign(z) * (8 - k) }))
      expect(clearSide(x, z, wall, 1 / 3).cost).toBeGreaterThan(0.7)
      // the lens is on the ice side of the glass
      for (const along of [0, 4, -4, 8, -8]) { const p = lowDotPose(x, z, along); expect(boardsRoom(p.px, p.pz)).toBeGreaterThan(1.5) }
    }
  })

  it('the scorer going by his bench is not filmed from among the men reaching over it', () => {
    for (const dir of [1, -1]) {
      const c = new StandCamera('man', { end: 1, x: 0, z: 0 })
      let last: CamPose | null = null
      for (let i = 0; i < 180; i++) {
        const x = dir * (-75 + i * 0.35)
        const p = c.step({ dt: 1 / 60, t: i / 60, aspect: 16 / 9, puck: { x: 0, y: 0, z: 0 }, ahead: [], subject: { x, z: 38, vx: dir * 21, vz: 0, facing: Math.atan2(dir, 0) }, men: [] })!
        // (they reach about 4 ft out from the boards, 42.5, between x -46 and 46)
        if (Math.abs(p.px) < 46) expect(p.pz).toBeLessThan(29)
        if (last) expect(Math.hypot(p.px - last.px, p.pz - last.pz)).toBeLessThan(1.2)
        last = p
      }
    }
  })

  it('the signal of a penalty is over when a replay may come in, and in a short stoppage it skips the point to the box', () => {
    for (const gap of [9.5, 10.9, 11, 16]) {
      const ev = [
        { type: 'faceoff', period: 1, t: 0, pos: { x: 0, y: 0 } },
        { type: 'hit', period: 1, t: 48.5, pos: { x: 0.5, y: 0.1 }, by: 'a', on: 'b', force: 0.95, knockdown: true },
        { type: 'whistle', period: 1, t: 50, reason: 'penalty' },
        { type: 'penalty', period: 1, t: 50, player: 'a', infraction: 'hooking', minutes: 2 },
        { type: 'faceoff', period: 1, t: 50 + gap, pos: { x: 0, y: 0 } },
      ] as unknown as GameStream
      const call = officialCalls(ev).find((q) => q.kind === 'penalty')!
      // (his sign starts a moment after the whistle: the foul is looked at first; what is left of the stoppage decides its length)
      const late = [...penaltyCalls(ev).values()][0]!.signAt - 50
      expect(late).toBeLessThan(0.2)
      expect(signalDuration(call)).toBe(penaltySignalS(gap - late))
      expect(signal(call, 50.001 + late + signalDuration(call), false)).toBeNull()
      expect(signal(call, 51.7, false)!.weight).toBe(1)
      for (const r of stoppageReplays(ev)) expect(r.startAt).toBeGreaterThanOrEqual(call.t + signalDuration(call))
      if (gap > 12) expect(stoppageReplays(ev)).toHaveLength(1)
    }
  })

  it('a referee by the near boards never makes his sign with his back to the ice; elsewhere he faces the boxes', () => {
    for (let x = -80; x <= 80; x += 7) {
      for (const [tx, tz] of [[0, -42.5], [x + 5, -41], [30, 10]] as const) expect(Math.cos(signFacing(x, -37, tx, tz))).toBeGreaterThan(0.6)
      expect(Math.cos(signFacing(x, -37, 0, -42.5, true))).toBeGreaterThan(0.9)
      expect(signFacing(x, 20, 0, -42.5)).toBeCloseTo(Math.atan2(-x, -62.5))
    }
  })

  it('the shot of the man on his way to the box keeps out of the way an official is about to take', () => {
    // (standing still at the cut, sent across in front of the place it would choose)
    const him = { x: 40, z: 5 }
    const free = boxDoorStand(8, him, [])
    const from = { x: free.x + 5, z: free.z + 14 }
    const off = { ...from, vx: 0, vz: 0, later: onHisWay(from, { x: free.x + 9, z: -34 }, 14) }
    const worst = (c: { x: number; z: number }): number => Math.max(...off.later.map((m) => inTheWay(c, him, [m])))
    expect(worst(boxDoorStand(8, him, [off]))).toBeLessThanOrEqual(worst(free))
  })

  it('nobody by the lens of the box shot is across his way to the door, however fast he goes', () => {
    for (const door of [8, -8]) for (const x of [82, -82]) {
      const him = { x, z: -12 }
      const free = boxDoorStand(door, him, [])
      for (const man of [{ x: free.x + Math.sign(x) * 7, z: -36 }, { x: free.x + Math.sign(x) * 11, z: -34 }]) {
        const c = boxDoorStand(door, him, [man])
        const worst = (q: { x: number; z: number }): number => Math.max(...[0, 0.2, 0.4, 0.6, 0.8].map((k) => inTheWay(q, { x: x + (door - x) * k, z: -12 - 29 * k }, [man], 2)))
        expect(worst(free)).toBeGreaterThan(0.5)
        expect(worst(c)).toBeLessThan(0.35)
      }
    }
  })

  it('the shot of the referee opens on the side the linesman will not cross on his way to the dot', () => {
    const ref = { x: 0, z: 0, withFt: 1.5, later: onHisWay({ x: 0, z: 0 }, { x: 0, z: 0 }, 8.5) }
    // (he stands still off to one side at the cut, and is sent across the line from the lens to the referee)
    const from = { x: -14, z: -12 }
    const to = { x: 30, z: -12 }
    const walk = onHisWay(from, to, 14)
    expect(walk.at(-1)!.x).toBeGreaterThan(10)
    const worst = (a: number): number => Math.max(...walk.map((m) => inTheWay({ x: Math.sin(a) * 24, z: Math.cos(a) * 24 }, ref, [m], 1.5)))
    const base = Math.PI
    const blind = new ClearLine().step(0, { x: 0, z: 0 }, base, 24, [{ ...from, vx: 0, vz: 0 }], () => true)
    const told = new ClearLine().step(0, ref, base, 24, [{ ...from, later: walk }], () => true)
    expect(worst(blind)).toBeGreaterThan(0.5)
    expect(worst(told)).toBeLessThan(worst(blind))
  })

  it('a referee on the near boards is shown from the ice he looks out at, his face to the lens, past a linesman beside him', () => {
    for (const x of [38, -38]) {
      const him = { x, z: -37 }
      const facing = Math.atan2(-x, 45)
      const step = (men: Mover[], apart: boolean): CamPose => new StandCamera('man', { end: 1, x: 0, z: 0 }).step({ dt: 1 / 60, t: 0, aspect: 16 / 9, puck: { x: 0, y: 0, z: 0 }, ahead: [], subject: { ...him, facing, apart, withFt: 1.5, later: onHisWay(him, him, 8.5) }, men })!
      const from = { x: x * 0.4, z: -20 }
      const men = [{ ...from, later: onHisWay(from, { x: x * 0.65, z: -38 }, 14) }]
      const p = step(men, true)
      expect(boardsRoom(p.px, p.pz)).toBeGreaterThan(1.5)
      // (within 70 degrees of straight in front of him)
      const b = Math.atan2(p.px - x, p.pz + 37)
      expect(Math.cos(b - facing)).toBeGreaterThan(0.34)
      for (const m of [from, ...men[0]!.later]) expect(inTheWay({ x: p.px, z: p.pz }, him, [m], 1.5)).toBeLessThan(0.3)
      // (a player there is still shown from the broadcast side)
      expect(step([], false).pz).toBeLessThan(-37)
    }
  })

  it('a penalty is called by the referee who is not standing where the change comes over the boards', () => {
    // (the play at centre: one referee 20 ft off by the benches, the other 45 ft off across the ice)
    expect(callerCost('penalty', 12, 37, 0, 20)).toBeGreaterThan(callerCost('penalty', -26, -37, 0, 20))
    expect(callerCost('penalty', 80, 31, 70, 20)).toBeLessThan(callerCost('penalty', 31, -37, 70, 20))
    expect(callerCost('goal', 12, 37, 0, 20)).toBeLessThan(callerCost('goal', -26, -37, 0, 20))
  })

  it('a defenceman a stride in front of a goalie hides him: the lens goes round; in a hug he does not count', () => {
    const near = { x: 0, z: 3.5 }
    const goalie = { x: 0, z: 0, withFt: 1.5 }
    const a = new ClearLine().step(0, goalie, 0, 20, [near], () => true)
    expect(inTheWay({ x: Math.sin(a) * 20, z: Math.cos(a) * 20 }, goalie, [near], 1.5)).toBeLessThan(0.3)
    expect(new ClearLine().step(0, { x: 0, z: 0 }, 0, 20, [near], () => true)).toBe(0)
  })

  it('at a dot under the near boards the draw is seen past the linesman, never through his back', () => {
    for (const x of [-69, -20, 20, 69]) {
      const p = sideDotPose(x, -22, pastLinesman(x, -22, []))
      expect(keepsTheLine(p)).toBe(true)
      expect(inTheWay({ x: p.px, z: p.pz }, { x, z: -22 }, [{ x, z: -25.2 }], 0)).toBeLessThan(0.05)
      expect(pastLinesman(x, 22, [])).toBe(0)
    }
  })

  it('the net replay stands where the goalie is not over the play', () => {
    const goalie = { x: 87, z: 0 }
    const tape = (): { puck: { x: number; z: number }; men: Array<{ x: number; z: number }> } => ({ puck: { x: 60, z: 0 }, men: [goalie] })
    const v = planNetView(tape, 100, 1, 1.6, 1.6)
    expect(v.finishS).toBe(1.6)
    const cost = (z: number): number => inTheWay({ x: REPLAY_CAM.behindNet.x, z }, { x: 60, z: 0 }, [goalie], 2.5)
    expect(cost(v.netZ)).toBeLessThan(cost(0))
  })
})

describe('the operator', () => {
  it('does not see a turnover coming, and catches up after it without a jump', () => {
    const steals = [10]
    expect(seesTo(steals, 9)).toBe(10)
    expect(seesTo(steals, 10 + TURNOVER.lateS)).toBeCloseTo(10, 6)
    let last = 10
    for (let t = 10; t < 10 + TURNOVER.lateS + TURNOVER.catchS; t += 1 / 60) {
      const s = seesTo(steals, t)
      expect(s).toBeGreaterThanOrEqual(last)
      expect(s - last).toBeLessThan(0.15)
      last = s
    }
    expect(seesTo(steals, 12)).toBe(Infinity)
  })

  it('the stand goes along its rail to a puck in the near corner, slowly, and stays at centre ice for the rest', () => {
    const c = new BroadcastCamera()
    const at = (x: number, z: number) => ({ dt: 1 / 60, aspect: 16 / 9, puck: { x, y: 0, z }, carrier: { x, z }, focus: { x, z }, ahead: [], dead: null })
    c.snap(at(60, 20))
    expect(c.pose(16 / 9).px).toBeCloseTo(FIXED_STAND.x, 5)
    let last = c.pose(16 / 9).px
    for (let i = 0; i < 300; i++) {
      const p = c.step(at(88, -36))
      expect(Math.abs(p.px - last) * 60).toBeLessThan(45)
      last = p.px
    }
    expect(last).toBeGreaterThan(standAt(0.75).x)
  })
})

describe('a pass across the slot, seen from behind the net', () => {
  it.each([1, -1] as const)('keeps the puck in the picture, and the net with it (net %i)', (net) => {
    // from the far dot to a one-timer at the other: 40 ft across in 0.6 s, then in
    const puck = (t: number): { x: number; z: number } =>
      t < 99.1 ? { x: net * 68, z: 24 } : t < 99.7 ? { x: net * 68, z: 24 - ((t - 99.1) / 0.6) * 44 } : { x: net * (68 + Math.min(1, (t - 99.7) / 0.3) * 21), z: -20 * (1 - Math.min(1, (t - 99.7) / 0.3)) }
    const plan = planNetView((t) => ({ puck: puck(t), men: [] }), 100, net, 1.6, 0.9)
    const cam = new ReplayCamera(100, net, { mode: 'behindNet', ...plan, tape: (t) => ({ puck: puck(t) }), from: 100 - plan.finishS, to: 100 })
    let seen = 0
    let n = 0
    for (let t = 100 - plan.finishS; t < 100; t += 0.6 / 60) {
      const p = puck(t)
      const ahead = [puck(t + 0.15), puck(t + 0.3)]
      const pose = cam.step(1 / 60, t, 16 / 9, { ...p, y: 0.1 }, ahead)
      const q = projectNdc(pose, 16 / 9, net * 89, 2, 0)
      n++
      const at = projectNdc(pose, 16 / 9, p.x, 0.1, p.z)
      expect(Math.abs(at.x), `puck at ${t.toFixed(2)}`).toBeLessThan(0.95)
      if (q.front && Math.abs(q.x) < 1) seen++
    }
    expect(seen / n).toBeGreaterThan(0.95)
  })
})

describe('the view from behind the net', () => {
  it('does not open on the goalie\'s back: a shot from the slot, the goalie square to it', () => {
    for (const z of [0, 8, -8, 16, -16]) {
      const puck = { x: 58, z }
      const d = Math.hypot(89 - 58, z)
      const goalie = { x: 89 - (5 * 31) / d, z: (5 * z) / d }
      const plan = planNetView(() => ({ puck, men: [goalie] }), 100, 1, 1.6, 0.9)
      const cam = { x: REPLAY_CAM.behindNet.x, z: plan.netZ }
      expect(backInFront(cam, puck, [goalie]), `puck at ${z}, stand ${plan.netZ}`).toBeLessThan(0.45)
    }
  })
})

describe('the hit replay', () => {
  it('stands where the goalie and the net are not in front of the hit; on the broadcast side when that is clear', () => {
    const open = planTight(() => ({ him: { x: 20, z: 5 }, men: [] }), 50)!
    expect(open.z).toBeLessThan(5)
    const goalie = { x: -86, z: 0 }
    const him = { x: -96, z: 10 }
    const c = planTight(() => ({ him, men: [goalie] }), 50)!
    expect(inTheWay(c, him, [goalie])).toBeLessThan(0.2)
    // (over the ice, inside the glass of the rounded corner)
    for (const x of [-96, -88, -80]) for (const z of [-30, -20, 20, 30]) {
      const q = planTight(() => ({ him: { x, z }, men: [goalie] }), 50)!
      expect(boardsRoom(q.x, q.z)).toBeGreaterThanOrEqual(2)
    }
  })
})

describe('the wide camera after a whistle', () => {
  it('stays with the men where play stopped, goes with them, and is on the dot for the draw', () => {
    const w = { from: 100, to: 112, x: -69, z: 22 }
    const play = { x: 60, z: -20 }
    const at = (t: number) => whistleLook(w, t, play, [0, 1, 2, 3, 4].map((i) => {
      const k = Math.max(0, Math.min(1, (t - 101) / 7))
      return { x: 55 + 4 * i + (-75 - 55) * k, z: -15 + 35 * k }
    }))
    expect(Math.hypot(at(100).x - 60, at(100).z + 20)).toBeLessThan(12)
    let was = at(100)
    for (let t = 100.1; t < 112; t += 0.1) {
      const p = at(t)
      expect(Math.hypot(p.x - was.x, p.z - was.z)).toBeLessThan(5)
      was = p
    }
    expect(at(107.6)).toEqual({ x: -69, z: 22 })
  })
})

describe('the build-up of a goal replay', () => {
  it('keeps the puck in the picture wherever the play comes from', () => {
    for (const net of [1, -1] as const) for (const x0 of [-20, 10, 40, 70]) for (const z of [-39, -30, -15, 0, 15, 30, 39]) {
      const at = (t: number): { x: number; z: number } => {
        const k = Math.max(0, Math.min(1, (t - 96.8) / 3.2))
        return { x: net * (x0 + (89 - x0) * k), z: z * (1 - k * k) }
      }
      const o = planOpening((t) => ({ puck: at(t), men: [at(t)] }), 100, net, 1.2)
      expect(o.seen, `${net} from ${x0}, ${z}`).toBeGreaterThan(0.8)
    }
  })
  it('a puck with the men fifty feet behind it is replayed from behind the net all through, never on empty ice', () => {
    // (a real one: the light club's film, a breakaway on a dumped puck)
    const o = planOpening((t) => ({ puck: { x: 88 - (t - 96.8) * 9.5, z: 13 }, men: [{ x: 1 + (t - 96.8) * 27, z: 1 + (t - 96.8) * 5 }] }), 100, 1, 1.6)
    expect(o.finishS).toBeGreaterThan(3.2)
    expect(o.seen).toBeGreaterThan(0.6)
  })
  it('a race for a loose puck is seen with the men in it', () => {
    const o = planOpening((t) => ({ puck: { x: 62 + (t - 96.8) * 5, z: 5 }, men: [{ x: 5 + (t - 96.8) * 28, z: 8 }] }), 100, 1, 1.2)
    expect(o.opening).toBe('endZoneHigh')
    expect(o.seen).toBeGreaterThan(0.8)
  })
})

describe('a save again', () => {
  const at = (net: 1 | -1, z0: number, men: Array<{ x: number; z: number }>) => (t: number) => {
    const u = Math.max(0, Math.min(1, (t - 99.4) / 0.6))
    return { puck: { x: net * (62 + 24 * u), z: z0 * (1 - u) }, keeper: { x: net * 86, z: 0 }, men: [{ x: net * 60, z: z0 }, ...men] }
  }
  it('is seen from in front of the goalie, him and the puck in the picture and nobody before him', () => {
    for (const net of [1, -1] as const) for (const z0 of [-25, -8, 0, 14, 28]) for (const men of [[], [{ x: net * 78, z: 5 }], [{ x: net * 78, z: -5 }, { x: net * 74, z: 9 }]]) {
      const f = at(net, z0, men)
      const save = planSave(f, 100, net)
      expect(save, `${net} ${z0} ${men.length}`).toBeDefined()
      expect((save!.keeper.x - save!.stand.x) * net).toBeGreaterThan(5)
      expect(inTheWay(save!.stand, save!.keeper, f(100).men, 3)).toBeLessThan(0.5)
      const cam = new ReplayCamera(100, net, { mode: 'save', save: save!, tape: f, from: 98, to: 101 })
      for (let t = 98; t < 101; t += 1 / 30) {
        const s = f(t)
        const p = cam.step(1 / 30, t, 16 / 9, { ...s.puck, y: 0.1 })
        if (t < 99) continue
        const [k, q] = [projectNdc(p, 16 / 9, s.keeper.x, 2.5, s.keeper.z), projectNdc(p, 16 / 9, s.puck.x, 0.1, s.puck.z)]
        expect(k.front && Math.abs(k.x) < 0.95 && Math.abs(k.y) < 0.95, `goalie at ${t.toFixed(1)} from ${z0}: ${k.x.toFixed(2)} ${k.y.toFixed(2)}`).toBe(true)
        expect(q.front && Math.abs(q.x) < 0.97 && Math.abs(q.y) < 0.97, `puck at ${t.toFixed(1)} from ${z0}: ${q.x.toFixed(2)} ${q.y.toFixed(2)}`).toBe(true)
      }
    }
  })
  it('behind the net and on a save the picture is ice and men, not dark roof, however far off the puck is', () => {
    const f = at(1, -25, [])
    for (const mode of ['save', 'behindNet'] as const) {
      const cam = new ReplayCamera(100, 1, { mode, save: planSave(f, 100, 1)! })
      for (let t = 97; t < 101; t += 1 / 30) {
        const far = { x: 20, y: 0.1, z: -30 }
        const p = cam.step(1 / 30, t, 16 / 9, t < 99 ? far : { ...f(t).puck, y: 0.1 })
        expect(p.fov).toBeLessThanOrEqual(REPLAY_CAM.nearFov + 1e-6)
        const top = Math.atan2(p.ly - p.py, Math.hypot(p.lx - p.px, p.lz - p.pz)) + (p.fov * Math.PI) / 360
        expect(top, `${mode} at ${t.toFixed(1)}`).toBeLessThan(0.2) // (11 degrees over level at the most, while it settles)
      }
    }
  })
  it('is seen from the side fewer men skate across, in the second before and after', () => {
    // one man passes across the near side just before the save and one just after; the far side has a man standing by, off the line
    for (const side of [1, -1] as const) {
      const f = (t: number) => ({ ...at(1, 0, [])(t), men: [{ x: 60, z: 0 }, { x: 78 - (t - 99.3) * 14, z: side * 9 }, { x: 78 - (t - 100.7) * 14, z: side * 9 }] })
      expect(Math.sign(planSave(f, 100, 1)!.stand.z)).toBe(-side)
    }
  })
  it('comes in after a man who crosses him in the run-up, goes out before one who crosses after it, and is never hidden at the save', () => {
    const gates = [0.3, 0.5, 0.7, 0.9, 1.1, 1.3]
    const f = (t: number) => ({
      ...at(1, 0, [])(t),
      // at 98.4 and again at 100.8 there is a man before him wherever the lens is
      men: Math.abs(t - 98.4) < 0.25 || Math.abs(t - 100.8) < 0.15 ? gates.flatMap((a) => [-1, 1].map((k) => ({ x: 86 - 6 * Math.cos(a), z: k * 6 * Math.sin(a) }))) : [{ x: 60, z: 0 }],
    })
    const p = planSave(f, 100, 1)!
    expect(p.before).toBeLessThan(1.4)
    expect(p.after).toBeLessThan(0.7)
    for (let u = -p.before!; u <= p.after!; u += 0.1) expect(inTheWay(p.stand, p.keeper, f(100 + u).men, 1.2)).toBeLessThan(0.35)
  })
  it('with a crowd all round him there is no such place, and the replay is from behind the net', () => {
    const ring = Array.from({ length: 24 }, (_, i) => ({ x: 86 - 8 * Math.cos((i - 12) / 6), z: 8 * Math.sin((i - 12) / 6) }))
    expect(planSave(at(1, 0, ring), 100, 1)).toBeUndefined()
    expect(new ReplayCamera(100, 1, { mode: 'save' }).angleAt(99)).toBe('behindNet')
  })
})

describe('the penalised man', () => {
  it('is shot on his way from where no official stands in between', () => {
    const him = { x: 50, z: 10, vx: -10, vz: -10 }
    const clear = boxDoorStand(9, him, [])
    const ref = { x: (clear.x + him.x) / 2, z: (clear.z + him.z) / 2, vx: 0, vz: 0 }
    const q = boxDoorStand(9, him, [ref])
    expect(Math.abs(q.x - clear.x)).toBeGreaterThan(3)
  })
  it('never skates into the lens, wherever the officials are, and keeps his head in the picture to the door', () => {
    for (const door of [-9, 9]) for (const from of [{ x: -70, z: -30 }, { x: -20, z: -38 }, { x: 30, z: -38 }, { x: 60, z: 20 }, { x: 2, z: 10 }]) for (const rx of [-20, -8, 0, 8, 20]) {
      const men = [{ x: door + rx, z: -33 }, { x: door - rx / 2, z: -20 }]
      const c = new StandCamera('boxDoor', { end: 1, x: door, z: 0 })
      const d = Math.hypot(door - from.x, -41 - from.z)
      for (let s = 0; s <= d; s += 21 / 30) {
        const x = from.x + ((door - from.x) * s) / d
        const z = from.z + ((-41 - from.z) * s) / d
        const p = c.step({ dt: 1 / 30, t: s / 21, aspect: 16 / 9, puck: { x: 0, y: 0, z: 0 }, ahead: [], men, subject: { x, z, headY: 5.4 } })!
        expect(Math.hypot(p.px - x, p.pz - z)).toBeGreaterThan(5.5)
        const h = projectNdc(p, 16 / 9, x, 5.9, z)
        if (s > 3) expect(Math.abs(h.x) < 0.9 && h.y < 0.98, `door ${door} from ${from.x},${from.z} official ${rx}`).toBe(true)
      }
    }
  })
  it('nobody big in a corner: an opponent skating past the lens moves it, off the line to the scorer or not', () => {
    const [cam, him] = [{ x: 0, z: 0 }, { x: 0, z: 21 }]
    const corner = { x: 4, z: 5 }
    expect(inTheWay(cam, him, [corner])).toBe(0) // (not between them: the old rule let him stay)
    expect(nearLens(cam, him, [corner])).toBeGreaterThan(0.8)
    expect(nearLens(cam, him, [{ x: 9, z: 5 }, { x: 3, z: 20 }, { x: 5, z: 15 }, { x: 0, z: -4 }])).toBe(0)
    const at = { x: 0, z: 0, later: LATER_S.map(() => ({ x: 0, z: 0 })) }
    for (const side of [-1, 1]) {
      const a = new ClearLine().step(0, at, Math.PI, 21, [{ x: 4 * side, z: -16, later: LATER_S.map((s) => ({ x: (4 - 9 * s) * side, z: -16 - 2 * s })) }], (c) => c.z < -1)
      const lens = { x: Math.sin(a) * 21, z: Math.cos(a) * 21 }
      for (const s of [0, ...LATER_S]) expect(nearLens(lens, at, [{ x: (4 - 9 * s) * side, z: -16 - 2 * s }]), `side ${side} at ${s}`).toBeLessThan(0.6)
    }
  })
  it('the referee is shown from a side with no other official behind him, when there is one', () => {
    const at = { x: 0, z: 0 }
    const men = [{ x: 9, z: 12, aside: true }]
    const a = new ClearLine().step(0, at, Math.PI, 21, men, (c) => c.z < -1)
    expect(behindHim({ x: 0, z: -21 }, at, men[0]!)).toBe(true)
    expect(behindHim({ x: Math.sin(a) * 21, z: Math.cos(a) * 21 }, at, men[0]!)).toBe(false)
    // (a skater there doesn't matter, and the lens does not start walking for an official who comes there later)
    expect(new ClearLine().step(0, at, Math.PI, 21, [{ x: 9, z: 12 }], (c) => c.z < -1)).toBeCloseTo(Math.PI, 6)
    const c = new ClearLine()
    c.step(0, at, Math.PI, 21, [], (q) => q.z < -1)
    for (let t = 1 / 30; t < 2; t += 1 / 30) expect(c.step(t, at, Math.PI, 21, men, (q) => q.z < -1)).toBeCloseTo(Math.PI, 6)
  })
  it('the man in the box gets about two seconds, with a slow push in, and never a blink of the ice after', () => {
    for (let rest = 0.1; rest < 8; rest += 0.1) {
      const s = seatedFor(rest)
      expect(s).toBeLessThanOrEqual(SEATED.all)
      if (rest > SEATED.all + 1e-6) { expect(s).toBeLessThanOrEqual(SEATED.most); expect(rest - s).toBeGreaterThanOrEqual(SEATED.wide - 1e-6) }
      expect(seatedPush(0, s)).toBe(0)
      expect(seatedPush(s, s)).toBeCloseTo(SEATED.pushFt, 6)
    }
  })
  it('sits in the box with nobody in front of him', () => {
    const him = { x: 9, z: -46 }
    expect(seatedStand(him, []).y).toBe(8.5)
    // (the line to his chest passes over a 6.5 ft man wherever he stands on the ice between)
    for (const z of [-36, -38, -41]) {
      const y = seatedStand(him, [{ x: 9.6, z }]).y
      expect(y + ((4 - y) * (-31 - z)) / (-31 - him.z)).toBeGreaterThan(z > -41 ? 6.6 : 6)
    }
  })
})

it('a replay aims at the play it rewinds to, not from where the puck was before the rewind', () => {
  const c = new ReplayCamera(100, 1, { finishS: 1.2 })
  c.step(0, 104, 16 / 9, { x: 89, y: 0, z: 0 })
  const p = c.step(1 / 30, 96.9, 16 / 9, { x: 20, y: 0, z: 5 })
  expect(Math.abs(projectNdc(p, 16 / 9, 20, 0, 5).x)).toBeLessThan(0.3)
  expect(c.cut).toBe(true)
})

it('a man skating off stays in the middle third of his own shot', () => {
  const c = new StandCamera('man', { end: 1, x: 0, z: 0 })
  let x = 60
  let v = 0
  for (let t = 0; t < 4; t += 1 / 30) {
    v = Math.min(20, v + 14 / 30)
    x -= v / 30
    const p = c.step({ dt: 1 / 30, t, aspect: 16 / 9, puck: { x: 0, y: 0, z: 0 }, ahead: [], men: [], subject: { x, z: 10, vx: -v, vz: 0, facing: 3 } })!
    if (t > 0.1) expect(Math.abs(projectNdc(p, 16 / 9, x, 3.5, 10).x), `${t}`).toBeLessThan(0.45)
  }
})
