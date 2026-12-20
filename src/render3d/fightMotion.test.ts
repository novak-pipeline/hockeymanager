import { describe, it, expect } from 'vitest'
import type { FightBeat } from '@domain'
import {
  BODY_POSES, FEET, STANCE, fatigue, pairDrift, scriptFight as mkScript, settleOut, slipAt, slipCurve, workBody, bodyAt, buildTrack, clinchWeight, evalTrack, footHome, gapAt, hash01, hitShake, impulse, knock, newFoot, pairTurn,
  reachAt, scriptFight, smoothstep, solverWeights, stepFeet,
  type BodyParams, type FootSpot, type HitShake, type Key,
} from './fightMotion'

const BEATS = [
  { kind: 'drop', at: 0 }, { kind: 'square', at: 1.5 }, { kind: 'grab', at: 4, by: 'home' },
  { kind: 'punch', at: 4.6, by: 'home', hand: 'R', landed: false },
  { kind: 'punch', at: 5.2, by: 'away', hand: 'R', landed: true, heavy: true },
  { kind: 'punch', at: 5.8, by: 'home', hand: 'L', landed: true },
  { kind: 'clinch', at: 6.5 },
  { kind: 'punch', at: 9, by: 'home', hand: 'R', landed: true },
  { kind: 'down', at: 10, by: 'away', how: 'takedown' },
  { kind: 'linesmen', at: 10.8 }, { kind: 'separate', at: 11.6 },
] as unknown as FightBeat[]
const script = () => scriptFight(BEATS, 11.6, 14, 7)

describe('fight motion: tracks', () => {
  it('a track has no gaps or overlaps and a soft return gives way to the next move', () => {
    const keys: Array<Key<string>> = [
      { t: 1, dur: 0.2, pose: 'strike', ease: 'in' },
      { t: 1.4, dur: 0.3, pose: 'rest', ease: 'out', soft: true },
      { t: 1.3, dur: 0.2, pose: 'cock', ease: 'smooth' },
      { t: 1.5, dur: 0.2, pose: 'strike', ease: 'in' },
    ]
    const tr = buildTrack('guard', keys)
    for (let i = 1; i < tr.length; i++) {
      expect(tr[i]!.t - tr[i]!.dur).toBeGreaterThanOrEqual(tr[i - 1]!.t - 1e-9)
      expect(tr[i]!.dur).toBeGreaterThan(0)
    }
    // the return to rest was cut short or dropped: the second punch is cocked on time
    const cock = tr.find((k) => k.pose === 'cock')!
    expect(cock.t).toBeCloseTo(1.3, 9)
    expect(tr[tr.length - 1]!.pose).toBe('strike')
  })

  it('evalTrack holds the first pose, arrives exactly on a key, and is continuous', () => {
    const tr = buildTrack('guard', [{ t: 2, dur: 0.5, pose: 'hold', ease: 'smooth' }])
    expect(evalTrack(tr, 0)).toMatchObject({ u: 1 })
    expect(evalTrack(tr, 0).b.pose).toBe('guard')
    const mid = evalTrack(tr, 1.75)
    expect(mid.a.pose).toBe('guard')
    expect(mid.b.pose).toBe('hold')
    expect(mid.u).toBeCloseTo(0.5, 6)
    expect(evalTrack(tr, 2).u).toBe(1)
    expect(evalTrack(tr, 9).b.pose).toBe('hold')
  })

  it('hash01 is stable and inside 0..1', () => {
    expect(hash01(3, 4)).toBe(hash01(3, 4))
    for (let i = 0; i < 50; i++) {
      const h = hash01(i, i * 7)
      expect(h).toBeGreaterThanOrEqual(0)
      expect(h).toBeLessThan(1)
    }
  })
})

describe('fight motion: the script', () => {
  it('reads the beats: who grabbed, every punch with its hand and result, the fall', () => {
    const s = script()
    expect(s.grabAt).toBe(4)
    expect(s.grabBy).toBe('home')
    expect(s.punches.map((p) => [p.at, p.by, p.hand, p.landed])).toEqual([[4.6, 'home', 'R', false], [5.2, 'away', 'R', true], [5.8, 'home', 'L', true], [9, 'home', 'R', true]])
    expect(s.punches[1]!.heavy).toBe(true)
    expect(s.down).toEqual({ at: 10, side: 'away', how: 'takedown' })
    expect(s.endAt).toBe(10)
    // a left never comes over the top
    expect(s.punches[2]!.style).not.toBe('overhand')
    // the same fight is the same script
    expect(scriptFight(BEATS, 11.6, 14, 7)).toEqual(s)
  })

  it('the fist is on the strike key exactly at every punch beat, cocked before it', () => {
    const s = script()
    for (const p of s.punches) {
      // (a hair before the beat: on it the follow-through has begun, from the same pose)
      const at = evalTrack(s.arm[p.by][p.hand], p.at - 1e-6)
      expect(at.b.pose).toBe('strike')
      expect(at.b.punch).toBe(p.index)
      expect(at.u).toBeGreaterThan(0.999)
      // (each punch has its own wind-up: cocked a `lead` before its beat, unless the last punch left no room)
      const before = evalTrack(s.arm[p.by][p.hand], p.at - p.lead - 1e-6)
      expect(before.b.pose).toBe('cock')
    }
  })

  it('the left hand takes hold at the grab (the man grabbed a moment later) and both arms tie up in a clinch', () => {
    const s = script()
    expect(evalTrack(s.arm.home.L, 4).b.pose).toBe('hold')
    expect(evalTrack(s.arm.home.L, 4).u).toBe(1)
    expect(evalTrack(s.arm.away.L, 4).b.pose).toBe('guard')
    const answer = evalTrack(s.arm.away.L, 4.2)
    expect(answer.b.pose).toBe('hold')
    expect(answer.u).toBeLessThan(1)
    expect(evalTrack(s.arm.away.L, 4.31).u).toBe(1)
    for (const side of ['home', 'away'] as const) for (const h of ['L', 'R'] as const) expect(evalTrack(s.arm[side][h], 7.5).b.pose).toBe('tie')
    expect(clinchWeight(s, 7.5)).toBeCloseTo(1, 6)
    expect(clinchWeight(s, 5)).toBe(0)
    // free again for the punch that follows the tie-up
    expect(evalTrack(s.arm.home.R, 9 - 1e-6).b.pose).toBe('strike')
  })

  it('the body: loads and drives with a punch, slips one that misses, the takedown throws and tips', () => {
    const s = script()
    const out = {} as BodyParams
    const first = s.punches.find((p) => p.at === 4.6)!
    expect(['load', 'loadU']).toContain(evalTrack(s.body.home, 4.6 - first.lead - 1e-6).b.pose)
    expect(evalTrack(s.body.away, 4.58).b.pose).toBe(first.dodge === 'duck' ? 'duck' : first.dodge === 'smother' ? 'smother' : 'slipR')
    expect(evalTrack(s.body.home, 10 - 1e-6).b.pose).toBe('throw')
    expect(evalTrack(s.body.away, 10 - 1e-6).b.pose).toBe('tipped')
    bodyAt(s, 'home', 0, out)
    expect(out).toEqual(BODY_POSES.stance)
    // no pose changes by a jump: a 60 Hz step never moves the chest turn more than a punch does
    let prev = bodyAt(s, 'home', 3, {} as BodyParams).yaw
    for (let t = 3; t < 12; t += 1 / 60) {
      const y = bodyAt(s, 'home', t, out).yaw
      expect(Math.abs(y - prev)).toBeLessThan(0.2)
      prev = y
    }
  })

  it('only a landed punch rocks the man hit, a right hand turns his face to his right, and it dies away', () => {
    const s = script()
    const o = {} as HitShake
    hitShake(s, 'away', 4.7, o) // home's first punch missed
    expect(o.headYaw).toBe(0)
    hitShake(s, 'home', 5.2 + 0.11, o) // away's heavy right landed on home
    expect(o.headYaw).toBeLessThan(-0.5)
    expect(o.back).toBeGreaterThan(0)
    hitShake(s, 'away', 5.2 + 0.11, o) // the puncher is not shaken by his own punch
    expect(o.headYaw).toBe(0)
    hitShake(s, 'home', 5.2 + 1.39, o)
    expect(Math.abs(o.headYaw)).toBeLessThan(0.02)
  })

  it('knock rises at once and never faster than 2 / rise; impulse peaks at tp', () => {
    expect(knock(0, 0.1, 0.2)).toBe(0)
    expect(knock(0.1, 0.1, 0.2)).toBeCloseTo(1, 9)
    let prev = 0
    for (let t = 0; t <= 0.1 + 1e-9; t += 0.005) {
      const k = knock(t, 0.1, 0.2)
      expect((k - prev) / 0.005).toBeLessThanOrEqual(2 / 0.1 + 1e-6)
      prev = k
    }
    expect(knock(1.5, 0.1, 0.2)).toBeLessThan(0.01)
    expect(impulse(0.28, 0.28)).toBeCloseTo(1, 9)
    expect(impulse(0, 0.28)).toBe(0)
  })
})

describe('fight motion: the pair', () => {
  it('they stand a hold apart, closer tied up, and never further than the hold plus the sway', () => {
    const s = script()
    expect(gapAt(s, 7.6, 4, 2)).toBeLessThan(2.2)
    for (let t = 4; t < 10; t += 0.05) {
      const g = gapAt(s, t, 4, 2)
      expect(g).toBeGreaterThan(1.8)
      expect(g).toBeLessThan(4.1)
    }
  })

  it('the pair turns a little, never far from the line the sim gives it', () => {
    const s = script()
    expect(pairTurn(s, 3.9)).toBe(0)
    for (let t = 4; t < 12; t += 0.05) expect(Math.abs(pairTurn(s, t))).toBeLessThan(0.4)
  })

  it('the solver takes a man over before the grab, gives the fallen man to the ragdoll at once and lets the other go after the linesmen', () => {
    const s = script()
    expect(solverWeights(s, 0.2, 'home')).toEqual({ pose: 0, root: 0, up: 0 })
    const fists = solverWeights(s, 2, 'home') // gloves off, skating in: arms only
    expect(fists.up).toBe(1)
    expect(fists.pose).toBe(0)
    expect(solverWeights(s, 5, 'home')).toEqual({ pose: 1, root: 1, up: 1 })
    const fallen = solverWeights(s, 10.2, 'away')
    expect(fallen.pose).toBe(0)
    expect(fallen.up).toBe(0)
    expect(fallen.root).toBeGreaterThan(0.5) // his spot eases back, he does not slide
    expect(solverWeights(s, 10.2, 'home').pose).toBe(1)
    expect(solverWeights(s, 12.5, 'home')).toEqual({ pose: 0, root: 0, up: 0 })
  })
})

describe('fight motion: feet and reach', () => {
  it('smoothstep and reachAt', () => {
    expect(smoothstep(0, 1, -1)).toBe(0)
    expect(smoothstep(0, 1, 0.5)).toBeCloseTo(0.5, 9)
    expect(smoothstep(0, 1, 2)).toBe(1)
    expect(reachAt(1, 1, 180)).toBeCloseTo(2, 9)
    expect(reachAt(1, 1, 90)).toBeCloseTo(Math.SQRT2, 9)
    expect(reachAt(1, 1, 0)).toBeCloseTo(0, 9)
  })

  it('a skate belongs under the man: his own frame turned to the way he faces', () => {
    const out = { x: 0, z: 0, yaw: 0 }
    footHome(10, 5, 0, STANCE.L, out)
    expect(out.x).toBeCloseTo(10 + STANCE.L.x, 9)
    expect(out.z).toBeCloseTo(5 + STANCE.L.z, 9)
    footHome(10, 5, Math.PI / 2, STANCE.L, out) // facing +X: his left is -Z
    expect(out.x).toBeCloseTo(10 + STANCE.L.z, 9)
    expect(out.z).toBeCloseTo(5 - STANCE.L.x, 9)
    expect(out.yaw).toBeCloseTo(Math.PI / 2 + STANCE.L.yaw, 9)
  })

  it('planted skates barely move; when the body goes they step one at a time and end at home', () => {
    const at = (x: number): Record<'L' | 'R', FootSpot> => ({ L: { x: x + 0.5, z: 0, yaw: 0 }, R: { x: x - 0.5, z: 0, yaw: 0 } })
    const feet = { L: newFoot(at(0).L), R: newFoot(at(0).R) }
    // inside the step threshold: a slow glide, no step
    for (let i = 0; i < 30; i++) stepFeet(feet, at(0.2), 1 / 60)
    expect(feet.L.step).toBeNull()
    expect(feet.L.x - 0.5).toBeLessThan(0.08)
    expect(feet.L.lift).toBe(0)
    // the body moves a foot and a half: both skates get there, never both in the air
    let maxLift = 0
    for (let i = 0; i < 120; i++) {
      stepFeet(feet, at(1.5), 1 / 60)
      expect(feet.L.lift > 0 && feet.R.lift > 0).toBe(false)
      maxLift = Math.max(maxLift, feet.L.lift, feet.R.lift)
    }
    expect(maxLift).toBeGreaterThan(0.1)
    expect(maxLift).toBeLessThanOrEqual(FEET.lift + 1e-9)
    expect(Math.abs(feet.L.x - 2)).toBeLessThan(0.05)
    expect(Math.abs(feet.R.x - 1)).toBeLessThan(0.05)
    // paused: nothing moves
    const x = feet.L.x
    stepFeet(feet, at(5), 0)
    expect(feet.L.x).toBe(x)
  })
})

describe('fight motion: not a metronome', () => {
  // a long fight: 24 punches at the sim's spacing, alternating men, every third one landing
  const beats = [
    { kind: 'drop', at: 0 }, { kind: 'square', at: 1 }, { kind: 'grab', at: 3, by: 'home' },
    ...Array.from({ length: 24 }, (_, i) => ({ kind: 'punch', at: 4 + i * 0.9 + (i % 3) * 0.15, by: i % 2 ? 'away' : 'home', hand: i % 5 === 4 ? 'L' : 'R', landed: i % 3 === 0, ...(i % 9 === 0 ? { heavy: true } : {}) })),
    { kind: 'tired', at: 24 }, { kind: 'linesmen', at: 27 }, { kind: 'separate', at: 28 },
  ] as unknown as Parameters<typeof mkScript>[0]
  const s = mkScript(beats, 28, 31, 4242)

  it('no two punches are thrown the same: wind-up, travel and recovery vary, and all slow as the men tire', () => {
    const winds = new Set(s.punches.map((p) => p.wind.toFixed(3)))
    expect(winds.size).toBeGreaterThan(18)
    const early = s.punches.slice(0, 8)
    const late = s.punches.slice(-8)
    const mean = (a: typeof early, k: 'wind' | 'lead' | 'back'): number => a.reduce((x, p) => x + p[k], 0) / a.length
    expect(mean(late, 'lead')).toBeGreaterThan(mean(early, 'lead') * 1.1)
    expect(mean(late, 'back')).toBeGreaterThan(mean(early, 'back') * 1.15)
    for (const p of s.punches) {
      expect(p.lead).toBeGreaterThan(0.12)
      expect(p.lead).toBeLessThan(0.3)
      expect(p.wind).toBeLessThan(0.6)
    }
    expect(fatigue(s, 4)).toBe(0)
    expect(fatigue(s, 25)).toBe(1)
  })

  it('at least three ways to throw and three ways to get out of the way, picked from the seed', () => {
    expect(new Set(s.punches.map((p) => p.style)).size).toBeGreaterThanOrEqual(3)
    expect(new Set(s.punches.filter((p) => !p.landed).map((p) => p.dodge)).size).toBe(3)
    expect(s.punches.some((p) => p.landed && p.brace)).toBe(true)
    expect(s.punches.some((p) => p.landed && !p.brace)).toBe(true)
    expect(mkScript(beats, 28, 31, 4242)).toEqual(s)
    expect(mkScript(beats, 28, 31, 4243).punches.map((p) => p.style)).not.toEqual(s.punches.map((p) => p.style))
  })

  it('the fist still lands ON every beat whatever its rhythm', () => {
    for (const p of s.punches) {
      const at = evalTrack(s.arm[p.by][p.hand], p.at - 1e-6)
      expect(at.b.pose).toBe('strike')
      expect(at.b.punch).toBe(p.index)
      expect(at.u).toBeGreaterThan(0.999)
    }
  })

  it('the pair turns and drifts as they pull, and is back on the sim’s line when the linesmen come', () => {
    let turn = 0
    let drift = 0
    const d = { along: 0, across: 0 }
    let prev = pairTurn(s, 3)
    for (let t = 3; t < 27; t += 1 / 60) {
      const a = pairTurn(s, t)
      turn = Math.max(turn, Math.abs(a))
      // a turn, never a snap: under 1.5 rad/s even on a jerk of the sweater
      expect(Math.abs(a - prev) * 60).toBeLessThan(1.5)
      prev = a
      pairDrift(s, t, d)
      drift = Math.max(drift, Math.hypot(d.along, d.across))
    }
    expect(turn).toBeGreaterThan(0.25)
    expect(turn).toBeLessThan(0.75)
    expect(drift).toBeGreaterThan(0.4)
    expect(drift).toBeLessThan(1)
    expect(settleOut(s, 27)).toBe(0)
    expect(pairTurn(s, 27)).toBeCloseTo(0, 9)
    expect(pairDrift(s, 27, d).along).toBeCloseTo(0, 9)
  })

  it('skates slip and are planted again; a working body moves but never jumps', () => {
    for (const side of ['home', 'away'] as const) {
      expect(s.slips[side].length).toBeGreaterThanOrEqual(3)
      const e = s.slips[side][0]!
      expect(slipAt(s, side, e.at - 0.01)).toBeNull()
      expect(slipAt(s, side, e.at + 0.15)!.foot).toBe(e.foot)
      expect(slipAt(s, side, e.at + 0.15)!.k).toBeGreaterThan(0.9)
      expect(slipAt(s, side, e.at + 0.6)).toBeNull()
    }
    expect(slipCurve(0)).toBe(0)
    expect(slipCurve(1)).toBe(0)
    const zero = (): BodyParams => ({ ...BODY_POSES.stance })
    let prev = workBody(s, 'home', 3, zero())
    let moved = 0
    for (let t = 3; t < 27; t += 1 / 60) {
      const b = workBody(s, 'home', t, zero())
      for (const k of ['lean', 'side', 'crouch', 'hipX', 'hipZ', 'headPitch', 'headYaw'] as const) {
        expect(Math.abs(b[k] - prev[k])).toBeLessThan(0.045)
        moved = Math.max(moved, Math.abs(b[k] - BODY_POSES.stance[k]))
      }
      prev = b
    }
    expect(moved).toBeGreaterThan(0.12)
    // before the grab nothing is added
    expect(workBody(s, 'home', 2, zero())).toEqual(BODY_POSES.stance)
  })
})
