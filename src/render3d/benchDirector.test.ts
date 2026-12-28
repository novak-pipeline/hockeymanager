import { describe, expect, it } from 'vitest'
import type { ProbeFrame, ProbeGeometry, ProbeRig } from './viewerProbe'
import { vt24BenchCut, vt25ShotCuts, vt26ShotFraming, vt27LineCross, type VTInput } from './viewerTruth'
import { assignBench, benchCoachSpot, benchGoalieSpot, benchLook, benchSpots, benchVariety, BENCH_BOTTLES, benchCellys, benchWalkAt, benchWalkS, boxedAt, seatVariants, BENCH_CX, CELLYS, DEJECTEDS } from './benchPeople'
import { BroadcastCamera, type BroadcastInput } from './camera/broadcast'
import { projectNdc } from './camera/project'
import { netPoint, shotWindowAt, SHOT_POST_S, SHOT_PRE_S } from './camera/shotFrame'

const GEO: ProbeGeometry = { rinkHalfL: 100, rinkHalfW: 42.5, benchGates: { home: { x: -22, z: 41 }, away: { x: 22, z: 41 } } }
const rig = (id: string, x: number, z: number, onScreen = true): ProbeRig => ({ team: 'home', goalie: false, id, mode: 'play', visible: true, x, z, sx: 500, sy: 300, onScreen, simX: x, simZ: z, boneW: 0 })
const frame = (i: number, extra: Partial<ProbeFrame> = {}): ProbeFrame => ({
  wall: i / 60, dt: 1 / 60, clock: 100 + i / 30, speed: 1, playing: true, dead: false, w: 1600, h: 900,
  cam: { x: 0, y: 50, z: -95, fov: 30, preset: 'broadcast', lx: 0, ly: 0, lz: 0 },
  puck: { x: 0, y: 0, z: 0, sx: 800, sy: 450, onScreen: true, simX: 0, simZ: 0 },
  carrier: null, windup: null, goalSeq: null, goalSeqT: null, rigs: [rig('s1', 60, 0)],
  viewer: { phase: 'playing', mode: 'full', replay: false, replayPending: false, ff: false, nudge: 1, shownScore: '0-0' },
  ...extra,
})
const input = (frames: ProbeFrame[], extra: Partial<VTInput> = {}): VTInput => ({ frames, geometry: GEO, events: [], cues: [], timers: [], goals: [], ...extra })

describe('VT24-VT27: the director and the bench', () => {
  it('VT24 flags a bench cut with nobody on screen, passes a peopled one', () => {
    const empty = [0, 1, 2].map((i) => frame(i, { dead: true, shot: 'benchReaction', offIce: { bench: 0, box: 0 } }))
    expect(vt24BenchCut(input(empty)).status).toBe('red')
    const full = empty.map((f) => ({ ...f, offIce: { bench: 9, box: 0 } }))
    expect(vt24BenchCut(input(full)).status).toBe('green')
    expect(vt24BenchCut(input([frame(0)])).status).toBe('n/a')
  })

  it('VT25 flags a live cut within the window around a release', () => {
    const frames = Array.from({ length: 90 }, (_, i) => frame(i, i === 30 ? { cam: { ...frame(0).cam, cut: true } } : {}))
    // release at 101.5 s; the cut lands at 101.0 s (0.5 s before)
    const ev = [{ type: 'shot', absT: 101.5, actor: 's1', netX: 89 }]
    expect(vt25ShotCuts(input(frames, { events: ev })).status).toBe('red')
    // a release 3 s later: the cut is clear of it
    expect(vt25ShotCuts(input(frames, { events: [{ ...ev[0]!, absT: 104.5 }] })).status).toBe('green')
  })

  it('VT26 flags a release with the net off screen', () => {
    const ev = [{ type: 'shot', absT: 101, actor: 's1', netX: 89 }]
    const looking = (lx: number) => Array.from({ length: 60 }, (_, i) => frame(i, { cam: { x: lx * 0.6, y: 50, z: -95, fov: 25, preset: 'broadcast', lx, ly: 0, lz: 0 } }))
    expect(vt26ShotFraming(input(looking(60), { events: ev })).status).toBe('green')
    const r = vt26ShotFraming(input(looking(-40), { events: ev }))
    expect(r.status).toBe('red')
    expect(r.evidence[0]).toContain('net off screen')
  })

  it('VT27 flags a live reverse angle', () => {
    expect(vt27LineCross(input([frame(0), frame(1)])).status).toBe('green')
    const rev = [frame(0, { cam: { x: 0, y: 20, z: 30, fov: 30, preset: 'broadcast', lx: 0, ly: 0, lz: 0 } })]
    expect(vt27LineCross(input(rev)).status).toBe('red')
    // the same angle in a replay is fine
    expect(vt27LineCross(input(rev.map((f) => ({ ...f, viewer: { ...f.viewer!, replay: true } })))).status).toBe('n/a')
  })
})

describe('bench people', () => {
  it('keeps a man on his rig while he stays off, fills free rigs in order', () => {
    expect(assignBench([null, null, null], ['a', 'b'])).toEqual(['a', 'b', null])
    // a comes on, c comes off: b keeps rig 1, c takes rig 0
    expect(assignBench(['a', 'b', null], ['b', 'c'])).toEqual(['c', 'b', null])
    // more men than rigs: the extras are left off
    expect(assignBench([null], ['a', 'b'])).toEqual(['a'])
  })

  it('seats every spot behind the boards, off the door, the coach behind the players', () => {
    for (const team of ['home', 'away'] as const) {
      const door = team === 'home' ? -22 : 22
      for (const s of benchSpots(team)) {
        expect(s.z).toBeGreaterThan(43.5)
        expect(Math.abs(s.x - BENCH_CX[team])).toBeLessThanOrEqual(14.5)
        if (s.pose === 'standing') expect(Math.abs(s.x - door)).toBeGreaterThan(2.5)
      }
      expect(benchCoachSpot(team).z).toBeGreaterThan(benchSpots(team)[0]!.z)
      expect(Math.abs(benchGoalieSpot(team).x - door)).toBeGreaterThan(10)
    }
  })

  it('a penalised man sits out his minutes, released early by a power-play goal', () => {
    const pens = [{ t: 100, id: 'p', minutes: 2, side: 'home' as const }]
    expect(boxedAt(pens, [], 150, new Set())).toEqual([{ id: 'p', side: 'home' }])
    expect(boxedAt(pens, [], 230, new Set())).toEqual([])
    expect(boxedAt(pens, [{ t: 140, side: 'away' }], 150, new Set())).toEqual([])
    expect(boxedAt(pens, [], 150, new Set(['p']))).toEqual([])
  })
})

describe('bench looks (no clones)', () => {
  it('never seats two neighbours in the same variant', () => {
    const seats = Array.from({ length: 12 }, (_, i) => ({ x: i * 2.3, id: `p${i * 7}` }))
    const v = seatVariants(seats)
    for (let i = 1; i < seats.length; i++) expect(v.get(seats[i]!.id)).not.toBe(v.get(seats[i - 1]!.id))
    expect(new Set(v.values()).size).toBeGreaterThan(1)
  })

  it('stands them up for a goal for, heads down for one against, acts a story beat', () => {
    const calm = benchLook('seated', 0, 'calm', 'p1', 0.3, 0)
    expect(calm.standing).toBe(false)
    const up = benchLook('seated', 0, 'celebrate', 'p1', 0.3, 1)
    expect(up.standing).toBe(true)
    // (owner reel 2026-11) a celebration is an arm look held near its extreme, not the arms-up clip mid-swing
    expect(up.arms).toBeDefined()
    const down = benchLook('seated', 0, 'slump', 'p1', 0.3, 1)
    expect(down.headPitch).toBeGreaterThan(0.4)
    expect(benchLook('seated', 0, 'calm', 'p1', 0, 1, 'slam').clip).toBe('shot_slap')
    expect(benchLook('seated', 0, 'calm', 'p1', 0, 1, 'rally').standing).toBe(true)
    // at the boards a celebration never holds a stick down through the dasher
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const l = benchLook('standing', 0, 'celebrate', id, 0, 1)
      if (l.clip === 'celly_fistpump') expect(l.stick).toBe('none')
    }
  })

  it('gives neighbours different celebrations and dejected looks, four and three of them', () => {
    const men = Array.from({ length: 13 }, (_, i) => ({ x: i * 2.7, id: `m${i}` }))
    const c = benchVariety(men, CELLYS, '#celly')
    const d = benchVariety(men, DEJECTEDS, '#down')
    for (let i = 1; i < men.length; i++) {
      expect(c.get(`m${i}`)).not.toBe(c.get(`m${i - 1}`))
      expect(d.get(`m${i}`)).not.toBe(d.get(`m${i - 1}`))
    }
    expect(new Set(c.values()).size).toBeGreaterThanOrEqual(3)
    const kinds = CELLYS.map((k) => benchLook('seated', 0, 'celebrate', 'p1', 0, 1, null, { celly: k }))
    expect(new Set(kinds.map((l) => JSON.stringify(l.arms))).size).toBe(4)
    // the fist bump reaches out over the boards; the coach never wears a stick
    // (a real arm reach to a point over the ice since 2026-12-07, on the side the line comes from; it was two bone turns)
    expect(benchLook('standing', 0, 'celebrate', 'p1', 0, 1, null, { bump: true, bumpDx: 1 }).reach?.hand).toBe('R')
    expect(benchLook('standing', 0, 'celebrate', 'p1', 0, 1, null, { bump: true, bumpDx: -1 }).reach?.hand).toBe('L')
    for (const m of ['calm', 'celebrate', 'slump'] as const) expect(benchLook('coach', 0, m, 'coach:home', 0, 3).stick).toBe('none')
  })

  it('walks a man between the door and his seat (no pop)', () => {
    expect(benchWalkS(-22, 45, -27, 47.5)).toBeGreaterThan(0.3)
    // (at a man's pace however far it is: 23 ft in a second looked like sliding)
    for (const x of [-22.5, -27, -40]) {
      const s = benchWalkS(-22, 45, x, 47.5), way = Math.hypot(x + 22, 2.5)
      let was = 0
      for (let u = 0.01; u <= 1.001; u += 0.01) { const k = benchWalkAt(u); expect(((k - was) * way) / (0.01 * s)).toBeLessThan(8.01); expect(k).toBeGreaterThan(was); was = k }
      expect(was).toBe(1)
    }
  })
})

describe('shot coverage (live broadcast camera)', () => {
  it('the window runs from 1.5 s before a release to 0.5 s after', () => {
    const shots = [{ t: 50, net: 1 as const, by: 's' }]
    expect(shotWindowAt(shots, 50 - SHOT_PRE_S + 0.01)).not.toBeNull()
    expect(shotWindowAt(shots, 50 + SHOT_POST_S + 0.01)).toBeNull()
  })

  it('holds the net and the shooter in frame at the release', () => {
    const cam = new BroadcastCamera()
    // the play in the neutral zone, a shooter at the left point, the left net
    const shooter = { x: -55, y: 3, z: 20 }
    const base: BroadcastInput = { dt: 1 / 60, aspect: 16 / 9, puck: { x: -54, y: 0, z: 19 }, carrier: { x: -55, z: 20 }, focus: { x: -40, z: 15 }, ahead: [], dead: null }
    cam.snap({ ...base, puck: { x: -20, y: 0, z: 10 }, carrier: { x: -20, z: 10 }, focus: { x: -15, z: 10 } })
    for (let i = 0; i < 90; i++) cam.step({ ...base, keep: [netPoint(-1), shooter] })
    const pose = cam.pose(16 / 9)
    for (const q of [netPoint(-1), shooter]) {
      const n = projectNdc(pose, 16 / 9, q.x, q.y, q.z)
      expect(n.front).toBe(true)
      expect(Math.abs(n.x)).toBeLessThanOrEqual(1)
      expect(Math.abs(n.y)).toBeLessThanOrEqual(1)
    }
  })
})

describe('what the men on the bench can reach', () => {
  it('a fist on the boards only from the boards, a stick up only from a seat, and never two alike side by side', () => {
    for (const team of ['home', 'away'] as const) for (let k = 0; k < 60; k++) {
      const men = benchSpots(team).slice(0, 13).map((s, i) => ({ x: s.x, id: `${k}-${i}`, at: s.pose === 'standing' })), out = benchCellys(men), row = [...men].sort((a, b) => a.x - b.x)
      for (const m of men) expect(out.get(m.id)).not.toBe(m.at ? 'stickUp' : 'glass')
      for (let i = 1; i < row.length; i++) expect(out.get(row[i]!.id), `${k} ${i}`).not.toBe(out.get(row[i - 1]!.id))
    }
  })
  it('no bottle stands where a man leaning on the boards lays his glove', () => {
    const stood = benchSpots('home').filter((s) => s.pose === 'standing').map((s) => s.x - BENCH_CX.home)
    for (const b of BENCH_BOTTLES) for (const o of stood) expect(Math.abs(b - o)).toBeGreaterThan(3.2)
  })
})
