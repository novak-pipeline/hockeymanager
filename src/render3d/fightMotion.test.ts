import { describe, it, expect } from 'vitest'
import type { FightBeat } from '@domain'
import {
  BODY_POSES, FEET, PUNCH, STANCE, bodyAt, buildTrack, clinchWeight, evalTrack, footHome, gapAt, hash01, hitShake, impulse, knock, newFoot, pairTurn,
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
      const before = evalTrack(s.arm[p.by][p.hand], p.at - PUNCH.cock - 1e-6)
      expect(before.b.pose).toBe('cock')
      expect(before.u).toBeGreaterThan(0.999)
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
    expect(evalTrack(s.body.home, 4.6 - PUNCH.cock - 1e-6).b.pose).toBe('load')
    expect(evalTrack(s.body.away, 4.58).b.pose).toBe('slipR')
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
