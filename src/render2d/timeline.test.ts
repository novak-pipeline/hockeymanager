import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { asPlayerId, type GameStream, type Player, type PlayerId } from '@domain'
import { fullSimGame } from '@engine/full/fullSim'
import { MatchTimeline, absTime } from './timeline'

describe('a stoppage change (owner reel 2026-11, VT8)', () => {
  it('hands the ice to the new men at the whistle, not at the half-way mark between frames', () => {
    const frame = (t: number, home: string) => ({
      type: 'frame' as const, period: 1, t,
      home: [{ player: home, pos: { x: home === 'p1' ? 0.86 : -0.2, y: 0.4 } }],
      away: [{ player: 'p2', pos: { x: 0.5, y: 0 } }],
      homeGoalie: { player: 'g1', pos: { x: -0.9, y: 0 } },
      awayGoalie: { player: 'g2', pos: { x: 0.9, y: 0 } },
      puck: { x: 0, y: 0 }, puckCarrier: null,
    })
    const mine = (id: unknown): boolean => id === 'p1' || id === 'p3' || id === 'g1'
    // the whistle at 28.15, the change in the next frame (28.25): a sample past the midpoint but
    // before the whistle (28.13) still has the old man on - he goes only once the play is dead
    const tl = new MatchTimeline([frame(28, 'p1'), { type: 'whistle' as const, period: 1, t: 28.15, pos: { x: 0, y: 0 } }, frame(28.25, 'p3')] as unknown as GameStream, mine as never)
    expect(tl.sampleAt(28.13)!.homeIds).toEqual(['p1'])
    expect(tl.sampleAt(28.16)!.homeIds).toEqual(['p3'])
    // no stoppage between the frames: the half-way mark, as before
    const tl2 = new MatchTimeline([frame(28, 'p1'), frame(28.25, 'p3')] as unknown as GameStream, mine as never)
    expect(tl2.sampleAt(28.13)!.homeIds).toEqual(['p3'])
  })
})

function buildTimeline(seed: number) {
  const data = generateLeague({ seed })
  const resolve = (id: PlayerId): Player => data.players.get(id)!
  const home = data.teams.get(data.league.teams[0])!
  const away = data.teams.get(data.league.teams[1])!
  const out = fullSimGame(home, away, resolve, { seed: seed * 7 })
  const homeIds = new Set<PlayerId>(home.roster)
  const tl = new MatchTimeline(out.stream, (id) => homeIds.has(id))
  return { tl, out }
}

describe('MatchTimeline', () => {
  // Regression: the Catmull-Rom cubic term once omitted −p0, so each segment ended at
  // (p0+2·p2)/2 instead of p2 — skaters sawed backwards inside every 0.25 s frame and
  // snapped forward at the next one (the 4 Hz jiggle in both renderers).
  it('interpolated skater paths are continuous across every frame boundary and move forward', () => {
    const { tl } = buildTimeline(3)
    const frames = (tl as unknown as { frames: Array<{ absT: number }> }).frames
    let worstJumpFt = 0
    let backtracks = 0
    let checked = 0
    for (let i = 10; i < frames.length - 10 && checked < 2000; i += 7) {
      const t = frames[i]!.absT
      const before = tl.sampleAt(t - 0.001)
      const after = tl.sampleAt(t + 0.001)
      const mid = tl.sampleAt(t + 0.125)
      const next = tl.sampleAt(frames[i + 1]!.absT - 0.001)
      if (!before || !after || !mid || !next) continue
      after.homeIds?.forEach((id, k) => {
        const j = before.homeIds?.indexOf(id) ?? -1
        if (j < 0 || next.homeIds?.[k] !== id || mid.homeIds?.[k] !== id) return
        const dx = (after.home[k]!.x - before.home[j]!.x) * 100
        const dy = (after.home[k]!.y - before.home[j]!.y) * 42.5
        worstJumpFt = Math.max(worstJumpFt, Math.hypot(dx, dy))
        // mid-segment must lie between the ends along the direction of travel
        const sx = (next.home[k]!.x - after.home[k]!.x) * 100
        const sy = (next.home[k]!.y - after.home[k]!.y) * 42.5
        const seg = Math.hypot(sx, sy)
        if (seg > 1.5) {
          const along = ((mid.home[k]!.x - after.home[k]!.x) * 100 * sx + (mid.home[k]!.y - after.home[k]!.y) * 42.5 * sy) / seg
          if (along < -0.25) backtracks++
        }
        checked++
      })
    }
    expect(checked).toBeGreaterThan(200)
    // ~0.002 s either side of a knot at ≤ 35 ft/s is well under 0.2 ft
    expect(worstJumpFt).toBeLessThan(0.5)
    expect(backtracks / checked).toBeLessThan(0.01)
  })

  it('draws the puck on the straight line between frames, never faster than the stream moved it (W3 S8, reel S7 VT20)', () => {
    // red before: the Catmull-Rom spline through a release (slow on the blade,
    // then fast) eased in and caught up, so the drawn puck sped up past the
    // sim's over the frames after a pass, and bulged round a corner outside
    // the boards. The chord between two frames is the sim's own travel.
    const { tl } = buildTimeline(3)
    const frames = (tl as unknown as { frames: Array<{ absT: number; frame: { puck: { x: number; y: number } } }> }).frames
    let checked = 0
    let worst = 0
    for (let i = 5; i < frames.length - 5 && checked < 1500; i += 3) {
      const a = frames[i]!
      const b = frames[i + 1]!
      const span = b.absT - a.absT
      if (span <= 0 || (tl as unknown as { firstStoppageBetween(x: number, y: number): number | null }).firstStoppageBetween(a.absT, b.absT) !== null) continue
      const s0 = tl.sampleAt(a.absT + span * 0.25)
      const s1 = tl.sampleAt(a.absT + span * 0.75)
      if (!s0 || !s1) continue
      const chord = Math.hypot((b.frame.puck.x - a.frame.puck.x) * 100, (b.frame.puck.y - a.frame.puck.y) * 42.5)
      if (chord > 30) continue
      const drawn = Math.hypot((s1.puck.x - s0.puck.x) * 100, (s1.puck.y - s0.puck.y) * 42.5)
      worst = Math.max(worst, drawn - chord * 0.5)
      checked++
    }
    expect(checked).toBeGreaterThan(300)
    expect(worst).toBeLessThan(1e-6)
  })

  it('final score matches the engine outcome', () => {
    const { tl, out } = buildTimeline(3)
    expect(tl.homeFinal).toBe(out.homeGoals)
    expect(tl.awayFinal).toBe(out.awayGoals)
  })

  it('samples interpolated positions within the rink at any time', () => {
    const { tl } = buildTimeline(3)
    for (const f of [0, 0.13, 0.5, 0.77, 1]) {
      const snap = tl.sampleAt(f * tl.duration)
      expect(snap).not.toBeNull()
      // Skater counts vary: 3v3 OT, 4v5/5v4 PP/PK, 5v5 EV, 6-skater goalie pull.
      expect(snap!.home.length).toBeGreaterThanOrEqual(3)
      expect(snap!.home.length).toBeLessThanOrEqual(6)
      expect(snap!.away.length).toBeGreaterThanOrEqual(3)
      expect(snap!.away.length).toBeLessThanOrEqual(6)
      for (const p of [...snap!.home, ...snap!.away, snap!.puck, snap!.homeGoalie]) {
        expect(Math.abs(p.x)).toBeLessThanOrEqual(1.001)
        expect(Math.abs(p.y)).toBeLessThanOrEqual(1.001)
      }
    }
  })

  it('score is monotonic and ends at the final score', () => {
    const { tl } = buildTimeline(3)
    let prev = 0
    for (let i = 0; i <= 20; i++) {
      const s = tl.scoreAt((i / 20) * tl.duration)
      expect(s.home + s.away).toBeGreaterThanOrEqual(prev)
      prev = s.home + s.away
    }
    const end = tl.scoreAt(tl.duration)
    expect(end.home).toBe(tl.homeFinal)
    expect(end.away).toBe(tl.awayFinal)
  })

  it('counts the period clock down from 20:00', () => {
    const { tl } = buildTimeline(3)
    expect(tl.clockAt(0)).toEqual({ period: 1, text: '20:00' })
    expect(tl.clockAt(absTime(1, 600)).text).toBe('10:00')
    expect(tl.clockAt(absTime(2, 0)).period).toBe(2)
  })
})

// ── Puck stoppage snap tests ───────────────────────────────────────────────────
//
// Verifies that sampleAt() snaps the puck position at whistle/faceoff boundaries
// instead of lerping it across the ice (which caused a visible mid-ice slide).

/**
 * Build a minimal synthetic MatchTimeline with:
 *   - Two frame events, one before and one after a stoppage.
 *   - A whistle or faceoff event between the two frames.
 *   - Puck in far-apart positions (simulating a goal-to-faceoff reset).
 */
function buildStoppageTimeline(stoppageType: 'whistle' | 'faceoff'): MatchTimeline {
  // Frame A at t=100 (puck near left goal)
  const frameA = {
    type: 'frame' as const,
    period: 1,
    t: 100,
    home: [{ player: asPlayerId('p1'), pos: { x: -0.5, y: 0 } }],
    away: [{ player: asPlayerId('p2'), pos: { x: 0.5, y: 0 } }],
    homeGoalie: { player: asPlayerId('g1'), pos: { x: -0.9, y: 0 } },
    awayGoalie: { player: asPlayerId('g2'), pos: { x: 0.9, y: 0 } },
    puck: { x: -0.85, y: 0.1 },   // near left goal
    puckCarrier: null,
  }

  // Frame B at t=110 (puck at center-ice faceoff dot after reset)
  const frameB = {
    type: 'frame' as const,
    period: 1,
    t: 110,
    home: [{ player: asPlayerId('p1'), pos: { x: -0.3, y: 0 } }],
    away: [{ player: asPlayerId('p2'), pos: { x: 0.3, y: 0 } }],
    homeGoalie: { player: asPlayerId('g1'), pos: { x: -0.9, y: 0 } },
    awayGoalie: { player: asPlayerId('g2'), pos: { x: 0.9, y: 0 } },
    puck: { x: 0.0, y: 0.0 },     // center-ice faceoff dot
    puckCarrier: null,
  }

  // Stoppage at t=105 (between the two frames)
  const stoppage = stoppageType === 'whistle'
    ? { type: 'whistle' as const, period: 1, t: 105, pos: { x: -0.85, y: 0.1 } }
    : { type: 'faceoff' as const, period: 1, t: 105, zone: 'neutral' as const, winner: asPlayerId('p1'), pos: { x: 0, y: 0 } }

  const stream: GameStream = [frameA, stoppage, frameB]
  return new MatchTimeline(stream, (id) => id === 'p1' || id === 'g1')
}

describe('puck stoppage snap (sampleAt)', () => {
  for (const stoppageType of ['whistle', 'faceoff'] as const) {
    describe(`with ${stoppageType}`, () => {
      it('puck snaps — no mid-ice value between the two frame positions', () => {
        const tl = buildStoppageTimeline(stoppageType)
        // Frame A: t=100 (absT=100), frame B: t=110 (absT=110), stoppage at t=105 (absT=105).
        // Sample at t=107 — between the frames but after the stoppage → should give frameB puck.
        const snap = tl.sampleAt(107)
        expect(snap).not.toBeNull()
        const puck = snap!.puck
        // Must be exactly frame B's puck position (snapped), not anywhere in between.
        expect(puck.x).toBeCloseTo(0.0, 5)
        expect(puck.y).toBeCloseTo(0.0, 5)
      })

      it('puck uses frameA position before the stoppage', () => {
        const tl = buildStoppageTimeline(stoppageType)
        // Sample at t=102 — between frames A and B but BEFORE the stoppage at t=105.
        const snap = tl.sampleAt(102)
        expect(snap).not.toBeNull()
        const puck = snap!.puck
        // Must use frame A's puck (before the whistle blew).
        expect(puck.x).toBeCloseTo(-0.85, 5)
        expect(puck.y).toBeCloseTo(0.1, 5)
      })

      it('no mid-ice puck position exists between the frames', () => {
        const tl = buildStoppageTimeline(stoppageType)
        // Sample many points between t=100 and t=110.
        // The puck should never be at a lerped mid-ice value (e.g. x ≈ -0.4).
        for (let t = 100.5; t < 110; t += 0.5) {
          const snap = tl.sampleAt(t)
          expect(snap).not.toBeNull()
          const px = snap!.puck.x
          // The puck must be either near frameA (-0.85) or frameB (0.0) — never in between
          const isAtA = Math.abs(px - (-0.85)) < 0.01
          const isAtB = Math.abs(px - 0.0) < 0.01
          expect(isAtA || isAtB).toBe(true)
        }
      })
    })
  }

  it('normal lerp still applies when no stoppage is between frames', () => {
    // Two frames with no stoppage — puck should lerp normally.
    const frameA = {
      type: 'frame' as const, period: 1, t: 0,
      home: [{ player: asPlayerId('p1'), pos: { x: 0, y: 0 } }],
      away: [{ player: asPlayerId('p2'), pos: { x: 0, y: 0 } }],
      homeGoalie: { player: asPlayerId('g1'), pos: { x: -0.9, y: 0 } },
      awayGoalie: { player: asPlayerId('g2'), pos: { x: 0.9, y: 0 } },
      puck: { x: -0.5, y: 0 },
      puckCarrier: null,
    }
    const frameB = {
      type: 'frame' as const, period: 1, t: 10,
      home: [{ player: asPlayerId('p1'), pos: { x: 0, y: 0 } }],
      away: [{ player: asPlayerId('p2'), pos: { x: 0, y: 0 } }],
      homeGoalie: { player: asPlayerId('g1'), pos: { x: -0.9, y: 0 } },
      awayGoalie: { player: asPlayerId('g2'), pos: { x: 0.9, y: 0 } },
      puck: { x: 0.5, y: 0 },
      puckCarrier: null,
    }
    const stream: GameStream = [frameA, frameB]
    const tl = new MatchTimeline(stream, () => false)

    // At t=5 (halfway) the puck should be at x≈0 (lerped midpoint)
    const snap = tl.sampleAt(5)
    expect(snap).not.toBeNull()
    expect(snap!.puck.x).toBeCloseTo(0, 3)
  })
})

describe('displayClockAt (F-22: the shown clock stops at the whistle)', () => {
  it('freezes from every whistle / goal until the next faceoff, and runs in live play', () => {
    const { tl, out } = buildTimeline(3)
    const at = (e: { period: number; t: number }): number => absTime(e.period, e.t)
    const events = out.stream.filter((e) => e.type === 'whistle' || e.type === 'goal' || e.type === 'faceoff')
    let checkedDead = 0
    for (let i = 0; i < events.length - 1 && checkedDead < 40; i++) {
      const w = events[i]!
      const f = events.slice(i + 1).find((e) => e.type === 'faceoff')
      if (w.type === 'faceoff' || !f || f.period !== w.period || f.period > 3) continue
      const a = at(w)
      const b = at(f)
      if (b - a < 2) continue
      const frozen = tl.displayClockAt(a).text
      expect(tl.displayClockAt(a + (b - a) * 0.5).text).toBe(frozen)
      expect(tl.displayClockAt(b - 0.01).text).toBe(frozen)
      checkedDead++
    }
    expect(checkedDead).toBeGreaterThan(10)
    // live play (just after a faceoff) shows the engine clock
    const fo = out.stream.find((e) => e.type === 'faceoff' && e.period === 2)!
    const live = at(fo) + 0.5
    expect(tl.displayClockAt(live)).toEqual(tl.clockAt(live))
  })

  it("holds a period's last frame to the horn: no blend into the next period's opening draw (W3 S9b, exit-period VT8 / VT20)", () => {
    // red before: the last P2 frame blended into P3's opening frame, sliding the
    // line toward the centre dot and handing the rigs to P3's men mid-ice
    const fr = (period: number, t: number, playT: number, px: number, id: string): GameStream[number] => ({
      type: 'frame', period, t, playT,
      home: [{ player: id as PlayerId, pos: { x: px, y: 0.5 } }], away: [{ player: 'a1' as PlayerId, pos: { x: -px, y: -0.5 } }],
      homeGoalie: { player: 'hg' as PlayerId, pos: { x: -0.89, y: 0 } }, awayGoalie: { player: 'ag' as PlayerId, pos: { x: 0.89, y: 0 } },
      puck: { x: px, y: 0.5 }, puckCarrier: id as PlayerId,
    } as GameStream[number])
    const stream = [fr(2, 1199.75, 1449.75, 0.8, 'h1'), fr(2, 1200, 1450, 0.8, 'h1'), fr(3, 0, 1450.25, 0, 'h9'), fr(3, 0.25, 1450.5, 0, 'h9')] as GameStream
    const tl = new MatchTimeline(stream, (id) => (id as string).startsWith('h'))
    const s = tl.sampleAt(1450.2)!
    expect(s.homeIds?.[0]).toBe('h1')
    expect(s.puck.x).toBeCloseTo(0.8, 6)
    expect(s.home[0]!.x).toBeCloseTo(0.8, 6)
    expect(tl.sampleAt(1450.3)!.homeIds?.[0]).toBe('h9')
  })

  it("a puck that leaves its carrier over a span is free from the span's start (W3 S9b, exit-period VT20: a 150 ft/s carried puck)", () => {
    // a blocked shot (its event at the block) and a tipped shot (the event names
    // the tipper) left the shooter the carrier to the span's midpoint
    const fr = (t: number, px: number, carrier: string | null): GameStream[number] => ({
      type: 'frame', period: 1, t, playT: t,
      home: [{ player: 'h1' as PlayerId, pos: { x: 0.3, y: 0 } }], away: [{ player: 'a1' as PlayerId, pos: { x: -0.3, y: 0 } }],
      homeGoalie: { player: 'hg' as PlayerId, pos: { x: -0.89, y: 0 } }, awayGoalie: { player: 'ag' as PlayerId, pos: { x: 0.89, y: 0 } },
      puck: { x: px, y: 0 }, puckCarrier: carrier as PlayerId | null,
    } as GameStream[number])
    const tl = new MatchTimeline([fr(10, 0.31, 'h1'), fr(10.25, 0.6, null)] as GameStream, (id) => (id as string).startsWith('h'))
    expect(tl.sampleAt(10.05)!.carrier).toBeNull()
    // a fumble at his feet (still in reach in the next frame) is still his to the midpoint
    const tl2 = new MatchTimeline([fr(10, 0.31, 'h1'), fr(10.25, 0.33, null)] as GameStream, (id) => (id as string).startsWith('h'))
    expect(tl2.sampleAt(10.05)!.carrier).toBe('h1')
  })
})

describe('a shot released between two frames (owner 2026-11: the puck was nowhere near the stick)', () => {
  const fr = (t: number, x: number, y: number): GameStream[number] => ({
    type: 'frame', period: 1, t, playT: t,
    home: [{ player: 'h1' as PlayerId, pos: { x: 0.3, y: 0.05 } }], away: [{ player: 'a1' as PlayerId, pos: { x: -0.3, y: 0 } }],
    homeGoalie: { player: 'hg' as PlayerId, pos: { x: -0.89, y: 0 } }, awayGoalie: { player: 'ag' as PlayerId, pos: { x: 0.89, y: 0 } },
    puck: { x, y }, puckCarrier: null,
  } as GameStream[number])
  const shot = (from: { x: number; y: number }, shotType: string): GameStream[number] => ({
    type: 'shot', period: 1, t: 10.15, shooter: 'h1' as PlayerId, from, target: { x: 0.89, y: 0 }, danger: 0.3, shotType,
  } as GameStream[number])
  // a one-timer: the feed comes across (13.7 ft in 0.15 s) and the shot goes out (15 ft in 0.1 s) inside one span
  const build = (from: { x: number; y: number }, shotType: string): MatchTimeline =>
    new MatchTimeline([fr(10, 0.25, 0.3), shot(from, shotType), fr(10.25, 0.45, 0)] as GameStream, (id) => (id as string).startsWith('h'))

  it('runs the puck through the release spot at the release, not along the chord past it', () => {
    const tl = build({ x: 0.3, y: 0 }, 'oneTimer')
    const at = tl.sampleAt(10.15)!.puck
    expect(at.x).toBeCloseTo(0.3, 6)
    expect(at.y).toBeCloseTo(0, 6)
    // the two legs the sim played: in on the feed's line, out on the shot's
    const mid = tl.sampleAt(10.075)!.puck
    expect(mid.x).toBeCloseTo(0.275, 6)
    expect(mid.y).toBeCloseTo(0.15, 6)
    const out = tl.sampleAt(10.2)!.puck
    expect(out.x).toBeCloseTo(0.375, 6)
    expect(out.y).toBeCloseTo(0, 6)
    // the frames themselves are untouched
    expect(tl.sampleAt(10)!.puck.y).toBeCloseTo(0.3, 6)
    expect(tl.sampleAt(10.25)!.puck.x).toBeCloseTo(0.45, 6)
  })

  it('leaves the straight line alone for a tip (stamped at the point shot) and for a spot the puck could not have been at', () => {
    for (const tl of [build({ x: 0.3, y: 0 }, 'tip'), build({ x: -0.5, y: 0 }, 'wrist')]) {
      const at = tl.sampleAt(10.15)!.puck
      expect(at.x).toBeCloseTo(0.25 + 0.2 * 0.6, 6)
      expect(at.y).toBeCloseTo(0.3 - 0.3 * 0.6, 6)
    }
  })
})

describe('a frame added between two others (Max, 2026-12-25: the lurch)', () => {
  const at = (t: number, ft: number) => ({
    type: 'frame' as const, period: 1, t,
    home: [{ player: 'p1', pos: { x: ft / 100, y: 0 } }], away: [{ player: 'p2', pos: { x: 0.5, y: 0.5 } }],
    homeGoalie: { player: 'g1', pos: { x: -0.9, y: 0 } }, awayGoalie: { player: 'g2', pos: { x: 0.9, y: 0 } },
    puck: { x: 0, y: 0 }, puckCarrier: null,
  })
  const line = (times: readonly number[], way: (t: number) => number) => new MatchTimeline(times.map((t) => at(t, way(t))) as unknown as GameStream, ((id: unknown) => id === 'p1' || id === 'g1') as never)
  const speed = (tl: MatchTimeline, t: number): number => ((tl.sampleAt(t + 0.005)!.home[0]!.x - tl.sampleAt(t - 0.005)!.home[0]!.x) * 100) / 0.01
  // (the engine's frames every 0.25 s, one more at a catch at 1.2 and one at a release at 1.55)
  const TIMES = [0, 0.25, 0.5, 0.75, 1, 1.2, 1.25, 1.5, 1.55, 1.75, 2, 2.25, 2.5]
  it('does not change the speed of a man skating evenly', () => {
    const tl = line(TIMES, (t) => 20 * t)
    for (let t = 0.3; t < 2.2; t += 0.01) expect(Math.abs(speed(tl, t) - 20)).toBeLessThan(0.2)
  })
  it('nor bend the speed of one who is speeding up', () => {
    const tl = line(TIMES, (t) => 8 * t + 3 * t * t)
    for (let t = 0.3; t < 2.2; t += 0.01) expect(Math.abs(speed(tl, t) - (8 + 6 * t))).toBeLessThan(0.3)
  })
})
