import { describe, expect, it } from 'vitest'
import { tieAt, tieWeight, jabTarget, type NetTie } from './netFront'
import { officialSpots, clearSpot, clearOfDoor, simFacingOf, afterGoal, apart, crewSpot, offBench, refWay, BENCH_CLEAR, OFFICIALS, REF_LANE } from './officials'

describe('net-front tie-ups (netFront.ts)', () => {
  const ties: NetTie[] = [
    { d: 'd1', f: 'f1', t0: 10, t1: 11.3 },
    { d: 'd2', f: 'f2', t0: 30, t1: 31.3 },
  ]
  it('eases in and out, never on outside the hold', () => {
    const tie = ties[0]!
    expect(tieWeight(tie, 5)).toBe(0)
    expect(tieWeight(tie, 10.6)).toBe(1)
    expect(tieWeight(tie, 12)).toBe(0)
    const a = tieWeight(tie, 9.95)
    expect(a).toBeGreaterThan(0)
    expect(a).toBeLessThan(1)
  })
  it('finds a man in his tie-up with his part in it', () => {
    expect(tieAt(ties, 'f1', 10.5)).toMatchObject({ role: 'f' })
    expect(tieAt(ties, 'd2', 30.5)).toMatchObject({ role: 'd' })
    expect(tieAt(ties, 'd1', 30.5)).toBeNull()
    expect(tieAt(ties, 'nobody', 10.5)).toBeNull()
  })
  it('a rebound jab stays on the line to the puck and never past it', () => {
    for (let s = 0; s < 1.3; s += 0.05) {
      const j = jabTarget(10, 0, 4, 0, s)
      expect(j.z).toBeCloseTo(0)
      expect(j.x).toBeLessThanOrEqual(10 + 1e-9)
      expect(j.x).toBeGreaterThan(9.3)
    }
  })
})

describe('the officials (officials.ts)', () => {
  it('linesmen work opposite boards, referees deep in the puck end and trailing', () => {
    const s = officialSpots(-60, null)
    expect(s.L1.z).toBeLessThan(0)
    expect(s.L2.z).toBeGreaterThan(0)
    expect(Math.abs(s.L1.x)).toBeLessThan(OFFICIALS.blueX)
    expect(s.R1.x).toBeLessThan(-80)
    expect(s.R2.x).toBeGreaterThan(-40)
    expect(s.R2.x).toBeLessThan(-OFFICIALS.blueX)
    // never out in the middle of the ice
    for (const p of Object.values(s)) expect(Math.abs(p.z)).toBeGreaterThan(25)
  })
  it('nobody stands near a faceoff dot (the dropping linesman is placed by the renderer)', () => {
    const dot = { x: -69, z: 22 }
    const s = officialSpots(-69, dot)
    for (const p of Object.values(s)) expect(Math.hypot(p.x - dot.x, p.z - dot.z)).toBeGreaterThanOrEqual(OFFICIALS.dotClear - 1e-6)
  })
  it('a spot is pushed clear of skaters and of a man lying on the ice, inside the boards', () => {
    const c = clearSpot({ x: 0, z: 38 }, [{ x: 0, z: 37 }], [{ x: 3, z: 38 }])
    expect(Math.hypot(c.x - 0, c.z - 37)).toBeGreaterThanOrEqual(OFFICIALS.clearFt - 0.3)
    expect(Math.abs(c.z)).toBeLessThanOrEqual(42.5)
  })
  it('off the boards of a bench that is changing, and as he was in front of the other', () => {
    expect(offBench({ x: 24, z: 39 }, [22]).z).toBeCloseTo(42.5 - BENCH_CLEAR.ft)
    expect(offBench({ x: -20, z: 39 }, [22])).toEqual({ x: -20, z: 39 })
    expect(offBench({ x: 24, z: -39 }, [22])).toEqual({ x: 24, z: -39 })
  })
  it('a bench that is changing, a man on his way to the box and a colleague ask for room at the same time: each gets it', () => {
    const door = -7, boxes = [{ x: door, left: 25 }]
    // (the linesman across from the benches: off the door, and not onto the referee standing by it)
    for (const mate of [door - OFFICIALS.doorFt, door - OFFICIALS.doorFt - 5, door + OFFICIALS.doorFt]) for (const x of [-11, -8, 2]) {
      const me = { x: -11, z: -38.5 }, s = crewSpot(me, { x, z: -38.5 }, [22], boxes, [{ x: mate, z: -36 }])
      expect(clearOfDoor(me, s, door, 25), `mate ${mate}, sent to ${x}`).toEqual(s)
      expect(Math.hypot(s.x - mate, s.z + 36)).toBeGreaterThan(BENCH_CLEAR.partFt - 0.1)
    }
    // (his partner in front of that bench goes off its boards; the box door is none of his business)
    expect(crewSpot({ x: 24, z: 39 }, { x: 24, z: 39 }, [22], boxes, [])).toEqual({ x: 24, z: 42.5 - BENCH_CLEAR.ft })
  })
  it('two officials are never sent side by side', () => {
    for (let x = -30; x <= 30; x += 3) {
      const s = apart({ x, z: 33 }, [{ x: 0, z: 37 }, { x: 14, z: 35 }])
      for (const o of [{ x: 0, z: 37 }, { x: 14, z: 35 }]) expect(Math.hypot(s.x - o.x, s.z - o.z), `from ${x}`).toBeGreaterThan(BENCH_CLEAR.partFt - 0.1)
    }
  })
  it('a referee goes past the benches in his own lane, and through no circle', () => {
    expect(refWay({ x: -10, z: 36 }, { x: 86, z: 31 }).z).toBe(REF_LANE.z)
    expect(refWay({ x: -10, z: 36 }, { x: 86, z: 31 }, [22]).z).toBe(REF_LANE.wideZ)
    expect(refWay({ x: -10, z: -36 }, { x: 86, z: -31 }, [22]).z).toBe(-REF_LANE.z)
    expect(refWay({ x: 50, z: 26 }, { x: 86, z: 31 })).toEqual({ x: 50 + REF_LANE.farFt, z: 31 })
    expect(refWay({ x: 20, z: 24 }, { x: 31, z: 37 })).toEqual({ x: 31, z: 37 })
  })
  it('after a goal nobody waits on the benches\' side, and those who cross are not sent on top of each other', () => {
    for (const end of [-1, 1]) {
      const s = officialSpots(end * 80, null), to = (['L1', 'L2', 'R1', 'R2'] as const).map((r) => afterGoal(r, end, s[r]))
      for (const p of to) expect(p.z < 0 || Math.abs(p.x) > 60).toBe(true)
      to.forEach((p, i) => to.slice(i + 1).forEach((q) => expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(BENCH_CLEAR.partFt)))
    }
  })
  it('a renderer angle goes through the sim facing convention unchanged', () => {
    for (const a of [-2.5, -1, 0, 0.7, 3]) {
      const f = simFacingOf(a)
      expect(Math.atan2(Math.cos(f), Math.sin(f))).toBeCloseTo(Math.atan2(Math.sin(a), Math.cos(a)))
    }
  })
})

describe('a man on his way to the box has its door to himself', () => {
  const door = -9
  it('the linesman sent along those boards waits short of it (seed 7, 1476 s: he skated through him)', () => {
    expect(clearOfDoor({ x: -23.5, z: -38.5 }, { x: 2, z: -38.5 }, door, 25)).toEqual({ x: door - OFFICIALS.doorFt, z: -38.5 })
  })
  it('...but goes on past it while the man is still at the far end (seed 42, 447 s)', () => {
    expect(clearOfDoor({ x: -23.5, z: -38.5 }, { x: 2, z: -38.5 }, door, 60)).toEqual({ x: 2, z: -38.5 })
  })
  it('one standing at it steps aside, to the side he is on', () => {
    expect(clearOfDoor({ x: -7, z: -38.5 }, { x: -7, z: -38.5 }, door, 25).x).toBe(door + OFFICIALS.doorFt)
    expect(clearOfDoor({ x: -11, z: -38.5 }, { x: -11, z: -38.5 }, door, 25).x).toBe(door - OFFICIALS.doorFt)
  })
  it('nobody else is held up: away from the door, or out on the ice', () => {
    for (const [me, to] of [[-23.5, -60], [20, 40]] as const) expect(clearOfDoor({ x: me, z: -38.5 }, { x: to, z: -38.5 }, door, 25)).toEqual({ x: to, z: -38.5 })
    expect(clearOfDoor({ x: -10, z: 38.5 }, { x: 0, z: 38.5 }, door, 25)).toEqual({ x: 0, z: 38.5 })
    expect(clearOfDoor({ x: -10, z: -38.5 }, { x: 0, z: -20 }, door, 25)).toEqual({ x: 0, z: -20 })
  })
})
