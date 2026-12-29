/** The Director camera's plan: what it may cut to, when, and that it never gives a goal away or hides one. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { GameStream, Player, PlayerId } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import type { BroadcastContext } from '@engine/story/broadcastStorylines'
import { playAbsT } from '@domain'
import { directBroadcast } from '../../render2d/broadcast/director'
import { FOUL_SHOWN_S, penaltyCalls, stoppageReplays } from '../../render2d/broadcast/replayPackage'
import { PENALTY_STOPPAGE_SHOWN_S } from '../../render2d/playbackDirector'
import { CUT_POST_S, CUT_PRE_S, Director, DRAW_SHOT, END_LOOK, PACE, PENALTY_SHOWN_S, type DirectorPace, type DirectorShot } from './director'
import { keepsTheLine, lowDotPose, manPose, sideDotPose, StandCamera } from './directorCams'
import { MatchTimeline } from '../../render2d/timeline'
import { normXtoWorld, normYtoWorld } from '../math'
import { projectNdc } from './project'

const gameOf = (seed: number): GameStream => {
  const data = generateLeague({ seed })
  const resolve = (id: PlayerId): Player => data.players.get(id)!
  return agentSimGame(data.teams.get(data.league.teams[0]!)!, data.teams.get(data.league.teams[1]!)!, resolve, { seed: seed * 7 }).stream
}
const games = [3, 11].map(gameOf)
const isCut = (s: DirectorShot): boolean => s.view.cam !== 'push'

describe.each(['calm', 'normal', 'lively'] as DirectorPace[])('the Director, %s', (pace) => {
  const plans = games.map((g) => new Director(g, pace))

  it('shots never overlap and none is a flash', () => {
    for (const d of plans) {
      for (let i = 0; i < d.shots.length; i++) {
        const s = d.shots[i]!
        expect(s.to - s.from).toBeGreaterThanOrEqual(1.4)
        if (i) expect(s.from).toBeGreaterThanOrEqual(d.shots[i - 1]!.to - 1e-6)
        expect(s.why.length).toBeGreaterThan(5)
      }
    }
  })

  it('no live cut lands between 1.6 s before a shot and the puck getting there, whether it goes in or not', () => {
    for (const d of plans) {
      const live = (t: number): boolean => !d.game.stops.some((q) => t >= q.from && t < q.to)
      for (const s of d.shots.filter(isCut)) {
        for (const t of [s.from, s.to]) {
          if (!live(t)) continue
          for (const sh of d.game.shots) expect(t > sh.t - CUT_PRE_S + 1e-6 && t < sh.res + CUT_POST_S - 1e-6, `${s.why} cuts at ${t}, shot ${sh.t}`).toBe(false)
        }
      }
    }
  })

  it('a live cutaway holds the puck and, at a shot, the net; home is on between two of them', () => {
    for (const d of plans) {
      const cuts = d.shots.filter((s) => isCut(s) && s.live && !s.why.startsWith('faceoff'))
      for (const s of cuts) {
        const stop = d.game.stops.find((q) => q.from > s.from && q.from <= s.to)
        // (a window stopped a tenth before a goal ends inside the no-cut time round its shot, and `fit` gives all of
        // that back: a breakaway cut to under 2.6 s before the shot had nothing left to judge. It is judged to its own end.)
        const end = stop && d.clear(stop.from - 0.1) ? stop.from : s.to
        const f = d.fit(s.view, s.from, Math.min(s.to, end) - (end === s.to && stop ? 0 : 0.1), 1)
        expect(f, s.why).not.toBeNull()
      }
      for (let i = 1; i < cuts.length; i++) expect(cuts[i]!.from - cuts[i - 1]!.to).toBeGreaterThanOrEqual(PACE[pace].rest * 0.35 - 1e-6)
    }
  })

  // (Max, 2026-12-25: "the endzone camera is pretty cool but the director preset doesnt use it that much". Until then nothing at
  // all was cut to in live play at these two paces, so it was never seen. That view, and no other, is let in.)
  it('live play is never cut, in or out, but for the high end view, unless the pace is lively', () => {
    for (const d of plans) {
      const live = d.shots.filter((s) => isCut(s) && (pace === 'lively' || s.view.cam !== 'endzone')).flatMap((s) => [s.from, s.to]).filter((t) => !d.game.stops.some((q) => t >= q.from - 1e-6 && t <= q.to + 1e-6))
      if (pace === 'lively') expect(live.length).toBeGreaterThan(0)
      else expect(live).toEqual([])
    }
  })

  it('most live play stays on the broadcast camera', () => {
    for (const d of plans) {
      const live = d.game.duration - d.game.stops.reduce((n, s) => n + s.to - s.from, 0)
      const away = d.shots.filter((s) => isCut(s) && s.live).reduce((n, s) => n + s.to - s.from, 0)
      expect(away / live).toBeLessThan(pace === 'lively' ? 0.18 : 0.12)
    }
  })

  it('every goal sequence starts with the scorer: nothing covers the first 3.7 s but the shot that saw it go in', () => {
    for (const d of plans) {
      for (const g of d.game.goals) {
        for (const s of d.shots.filter(isCut)) {
          if (s.from < g.t + 3.6 && s.to > g.t) {
            expect(s.from).toBeLessThan(g.t - 1.5)
            expect(s.to).toBeLessThan(g.t + 1.2)
          }
        }
      }
    }
  })
})

describe('the Director', () => {
  it('is the same every time, and not the same night twice', () => {
    expect(new Director(games[0]!).shots).toEqual(new Director(games[0]!).shots)
    expect(new Director(games[0]!).shots).not.toEqual(new Director(games[1]!).shots)
  })

  it('does not tell you a goal is coming: it reads the same play whether the shot goes in or is saved', () => {
    const g = games[1]!
    const d = new Director(g)
    const goal = d.game.goals[0]!
    const saved = g.map((e) => (e.type === 'goal' && e.playT === goal.t ? { t: e.t, playT: e.playT, period: e.period, type: 'save' as const, goalie: goal.goalie as PlayerId, rebound: false, pos: e.pos } : e)) as GameStream
    const s = new Director(saved)
    expect(s.game.rushes.map((r) => [r.from, r.def, r.att])).toEqual(d.game.rushes.map((r) => [r.from, r.def, r.att]))
    expect(s.game.shots.length).toBe(d.game.shots.length)
    // (what the plan knows about the play up to then is all it can cut on)
    expect(s.game.spells.map((q) => [q.from, q.to, q.shots.length])).toEqual(d.game.spells.map((q) => [q.from, q.to, q.shots.length]))
  })

  it('never crosses the line: every stand is on the long axis or on the broadcast side', () => {
    for (const x of [-69, -20, 0, 20, 69]) for (const z of [-22, 0, 22]) {
      expect(keepsTheLine(lowDotPose(x, z)), `low ${x},${z}`).toBe(true)
      expect(keepsTheLine(manPose(x, z)), `man ${x},${z}`).toBe(true)
      expect(keepsTheLine(sideDotPose(x, z))).toBe(true)
      for (const kind of ['chase', 'endzone'] as const) for (const end of [1, -1] as const) {
        const p = new StandCamera(kind, { end, x: 0, z: 0 }).step({ dt: 1 / 60, t: 0, aspect: 16 / 9, puck: { x, y: 0, z }, ahead: [] })!
        expect(keepsTheLine(p), `${kind} ${x},${z}`).toBe(true)
      }
    }
  })
})

describe.each(['calm', 'normal'] as DirectorPace[])('draws, %s', (pace) => {
  it('every draw is seen close for 4 to 5 s before the puck drops, whatever the whistle was for, and never through the drop', () => {
    let seen = 0
    for (const g of games) {
      const d = new Director(g, pace)
      for (const st of d.game.stops) {
        // (the opening draw of a period has about 2 s on the tape; a fight is seen to first)
        if (st.to - st.from < 7 || st.fight || d.game.fights.some((q) => st.to - DRAW_SHOT.from < q.to && st.to > q.from)) continue
        const shot = d.shots.find((s) => s.why.startsWith('faceoff') && Math.abs(s.to - (st.to - DRAW_SHOT.to)) < 1e-6)
        expect(shot, `the draw at ${st.to} (${st.why})`).toBeTruthy()
        // (the picture comes back 5 s before the drop: the viewer lands in it)
        expect(shot!.to - Math.max(shot!.from, st.to - 5)).toBeGreaterThanOrEqual(4)
        expect(shot!.to - Math.max(shot!.from, st.to - 5)).toBeLessThanOrEqual(5)
        expect(shot!.live).toBe(false)
        seen++
      }
    }
    expect(seen).toBeGreaterThan(60)
  })
})

describe.each(['calm', 'normal', 'lively'] as DirectorPace[])('the high end view in live play, %s', (pace) => {
  const plans = games.map((g) => new Director(g, pace))
  const looks = (d: Director): DirectorShot[] => d.shots.filter((s) => s.view.cam === 'endzone')
  const inPlay = (d: Director): number => d.game.duration - d.game.stops.reduce((n, s) => n + s.to - s.from, 0)

  it('is seen several times a period and stays a guest: under 7% of live play', () => {
    for (const d of plans) {
      const ends = d.game.stops.filter((s) => s.why === 'periodEnd').map((s) => s.to)
      const periods = [0, 1, 2].map((p) => looks(d).filter((s) => ends.filter((t) => t <= s.from + 1).length === p).length)
      const least = pace === 'calm' ? 1 : 3
      // (the game's average: one period in sixteen has only one or two, a quiet one; never none)
      expect(periods.reduce((a, b) => a + b, 0) / 3, periods.join()).toBeGreaterThanOrEqual(least)
      if (pace !== 'calm') expect(Math.min(...periods), periods.join()).toBeGreaterThanOrEqual(1)
      expect(looks(d).reduce((n, s) => n + s.to - s.from, 0) / inPlay(d)).toBeLessThanOrEqual(PACE[pace].ends.most)
    }
  })

  it('is long enough to read, and home is on and something else is cut to before the next one, for another reason', () => {
    for (const d of plans) {
      const all = looks(d)
      for (const s of all) expect(s.to - s.from, s.why).toBeGreaterThanOrEqual((/^(breakaway|2 on 1|a draw)/.test(s.why) ? END_LOOK.shortS : END_LOOK.leastS) - 1e-6)
      for (let i = 1; i < all.length; i++) {
        const [a, b] = [all[i - 1]!, all[i]!]
        expect(b.from - a.to).toBeGreaterThanOrEqual(PACE[pace].ends.rest - 1e-6)
        expect(b.why).not.toBe(a.why)
        expect(d.shots.some((s) => isCut(s) && s !== a && s !== b && s.from >= a.to - 1e-6 && s.to <= b.from + 1e-6), `between ${a.to} and ${b.from}`).toBe(true)
      }
    }
  })

  it('stands over the net that is being attacked, and is gone before the puck is out of the zone', () => {
    for (const [i, d] of plans.entries()) {
      const tl = new MatchTimeline(games[i]!, () => true)
      for (const s of looks(d)) {
        const end = (s.view as { end: 1 | -1 }).end
        const stop = d.game.stops.find((q) => q.from > s.from && q.from <= s.to)
        let inside = false
        for (let t = s.from; t <= (stop?.from ?? s.to) - 0.1; t += 0.1) {
          const x = normXtoWorld(tl.sampleAt(t)!.puck.x) * end
          if (x > 29) inside = true
          if (inside) expect(x, `${s.why} at ${t}`).toBeGreaterThan(25)
        }
        expect(inside, s.why).toBe(true)
      }
    }
  })

  // (until 2026-12-25 it turned with every move of the puck: 40 degrees a second, and back again two or three times in a look)
  it('follows calmly: the puck moves in the picture, the lens turns only when it must, and seldom back', () => {
    let backs = 0
    let n = 0
    for (const [i, d] of plans.entries()) {
      const tl = new MatchTimeline(games[i]!, () => true)
      const puck = (t: number): { x: number; y: number; z: number } => { const q = tl.sampleAt(t)!.puck; return { x: normXtoWorld(q.x), y: 0.1, z: normYtoWorld(q.y) } }
      for (const s of looks(d)) {
        const cam = new StandCamera('endzone', { end: (s.view as { end: 1 | -1 }).end, x: 0, z: 0 })
        let was: number | null = null
        let way = 0
        n++
        for (let t = s.from; t < s.to; t += 1 / 60) {
          const p = cam.step({ dt: 1 / 60, t, aspect: 16 / 9, puck: puck(t), ahead: [puck(t + 0.15), puck(t + 0.3)] })!
          const yaw = (Math.atan2(p.lz - p.pz, Math.abs(p.lx - p.px)) * 180) / Math.PI
          const v = was === null ? 0 : (yaw - was) * 60
          expect(Math.abs(v), `${s.why} at ${t}`).toBeLessThan(24)
          if (Math.abs(v) > 4) { if (way && Math.sign(v) !== way) backs++; way = Math.sign(v) }
          was = yaw
        }
      }
    }
    // (measured 0.4 to 0.9 over four games; it was 2.0 to 2.8)
    expect(backs / Math.max(1, n)).toBeLessThan(1)
  })

  it('has the net and the puck in the picture from its first frame', () => {
    for (const [i, d] of plans.entries()) {
      const tl = new MatchTimeline(games[i]!, () => true)
      for (const s of looks(d)) {
        const v = s.view as { end: 1 | -1 }
        const q = tl.sampleAt(s.from)!.puck
        const puck = { x: normXtoWorld(q.x), y: 0.1, z: normYtoWorld(q.y) }
        for (const aspect of [16 / 9, 2.35]) {
          const p = new StandCamera('endzone', { end: v.end, x: 0, z: 0 }).step({ dt: 1 / 60, t: s.from, aspect, puck, ahead: [] })!
          for (const at of [puck, { x: v.end * 89, y: 0, z: 0 }]) {
            const n = projectNdc(p, aspect, at.x, at.y, at.z)
            expect(n.front && Math.abs(n.x) < 1 && Math.abs(n.y) < 1, `${s.why} at ${s.from}`).toBe(true)
          }
        }
      }
    }
  })
})

describe('a hat trick', () => {
  // (a goal for each side is made his third of the night: a seed is not the same game in every version of the runtime)
  it('the hats are on the screen while they fall, and nothing after them but his ride along the bench', () => {
    const seen = { home: 0, away: 0 }
    for (const g of games) {
      for (const goal of new Director(g, 'normal').game.goals) {
        if (seen[goal.side]) continue
        const played = g.map((e) => (e.type === 'goal' && Math.abs(playAbsT(e) - goal.t) < 3 && e.scorer === goal.scorer ? { ...e, tonight: 3 } : e.type === 'goal' ? { ...e, tonight: 1 } : e))
        const d = new Director(played, 'normal')
        const third = d.game.goals.find((x) => x.third)
        const stop = d.game.stops.find((q) => third && third.t >= q.from - 1 && third.t < q.to)
        if (!stop || !third || stop.to - third.t < 12) continue
        const shots = d.shots.filter((s) => s.from >= third.t && s.from < third.t + 10.7)
        const hats = shots.find((s) => s.view.cam === 'hats')
        expect(hats, `${third.side} goal at ${third.t}`).toBeDefined()
        expect(hats!.from - third.t).toBeCloseTo(third.side === 'home' ? 3.6 : 5.35, 5)
        expect(hats!.to - hats!.from).toBeGreaterThanOrEqual(2.4)
        for (const s of shots) expect(['hats', 'ride']).toContain(s.view.cam)
        seen[third.side]++
      }
    }
    expect(seen.home).toBeGreaterThan(0)
    expect(seen.away).toBeGreaterThan(0)
  })
})

describe('the ride along the bench', () => {
  it('is seen after every goal whose scorer skates it: the shot before it gives way (it was lost to that shot once)', () => {
    let rides = 0
    for (const g of [...games, gameOf(5)]) {
      const d = new Director(g, 'normal')
      const find = (d as unknown as { benchRide(q: unknown): { from: number } | null }).benchRide.bind(d)
      for (const q of d.game.goals) {
        const r = find(q)
        const stop = d.game.stops.find((k) => k.why === 'goal' && Math.abs(k.from - q.t) < 0.5)
        if (!r || !stop || stop.to - q.t < 14) continue
        rides++
        expect(d.shots.some((k) => k.view.cam === 'ride' && Math.abs(k.from - r.from) < 1e-6), `goal at ${q.t}`).toBe(true)
        const before = d.shots.filter((k) => k.to <= r.from + 1e-6).pop()
        if (before) expect(r.from - before.to < 1e-6 || r.from - before.to >= 1.4, `gap before the ride at ${q.t}`).toBe(true)
      }
    }
    expect(rides).toBeGreaterThan(0)
  }, 120_000)
})

describe('penalties', () => {
  it('the referee, then the man who got it for 2.4 s or more (3 s or more most times), straight on into the draw', () => {
    // (the viewer plays that much of the stoppage before any cut)
    expect(PENALTY_SHOWN_S).toBe(PENALTY_STOPPAGE_SHOWN_S)
    let n = 0
    let long = 0
    // (36 games, one at a time: twelve hold about 65 calls, and the share swung from 0.54 to 0.69 between dozens; 0.65 over these)
    for (let seed = 13; seed < 49; seed++) {
      const g = gameOf(seed)
      const d = new Director(g, 'normal')
      for (const st of d.game.stops) {
        const p = st.pens[0]
        if (!p || st.fight || st.why !== 'penalty' || st.to - st.from < 9.5) continue
        const him = d.shots.find((k) => k.view.cam === 'boxDoor' && k.from >= st.from && k.to <= st.to)
        expect(him, `penalty at ${st.from}`).toBeTruthy()
        expect((him!.view as { who?: string }).who).toBe(p.player)
        expect(him!.to - him!.from).toBeGreaterThanOrEqual(2.4)
        n++
        if (him!.to - him!.from >= 3) long++
      }
    }
    expect(n).toBeGreaterThan(40)
    expect(long / n).toBeGreaterThan(0.6)
  }, 900000)
})

describe('the foul a penalty is given for', () => {
  it('stays in the picture 1.5 s after the contact, no cut in between, and is seen again before the draw', () => {
    // (Max, 2026-12-25: the picture cut to the referee before anybody knew what had happened)
    let n = 0
    for (const g of games) {
      const again = stoppageReplays(g)
      const d = new Director(g, 'normal')
      for (const [ev, c] of penaltyCalls(g)) {
        const st = d.game.stops.find((q) => Math.abs(q.from - c.at) < 0.5)
        if (ev.type !== 'penalty' || !c.foul || !st || st.fight || st.to - st.from < 9.5) continue
        const until = Math.min(c.foul.at + FOUL_SHOWN_S, st.to)
        for (const k of d.shots) for (const t of [k.from, k.to]) expect(t > c.at - 0.01 && t < until - 0.01, `${k.why} at ${t}, foul at ${c.foul.at}`).toBe(false)
        n++
        if (c.foul.force < 0.2) continue
        const r = again.find((q) => q.whistleAt === c.at)
        // (scored on the delayed call: the goal has the stop, no foul in the middle of the celebration)
        if (st.why === 'goal') { expect(r).toBeUndefined(); continue }
        expect(r?.clip.at).toBe(c.foul.at)
        expect(r!.startAt).toBeGreaterThan(until)
        expect(r!.startAt).toBeLessThan(st.to - 3)
      }
    }
    expect(n).toBeGreaterThan(5)
  }, 120_000)
})

describe('a replay at a penalty', () => {
  it('comes in over the referee, his signal done, never over the first moment of the next shot', () => {
    let n = 0
    for (const g of games) {
      const d = new Director(g, 'normal')
      for (const r of stoppageReplays(g)) {
        const st = d.game.stops.find((q) => Math.abs(q.from - r.whistleAt) < 0.5)
        if (!st?.pens.length || st.fight || st.to - st.from < 10) continue
        const on = d.shots.find((k) => r.startAt + 0.23 >= k.from && r.startAt + 0.23 < k.to)
        expect(on?.view.cam, `whistle at ${r.whistleAt}`).toBe('man')
        n++
      }
    }
    expect(n).toBeGreaterThan(0)
  }, 120_000)
})

describe('the line-up plate before a draw', () => {
  it('never lists a man who is in the box, and nobody in it is missing from the ice', () => {
    let men = 0
    for (const g of games) {
      const players: Record<string, unknown> = {}
      for (const e of g) if (e.type === 'frame') for (const side of ['home', 'away'] as const) for (const m of e[side]) players[m.player] ??= { id: m.player, name: `A ${m.player}`, side, position: 'C' }
      const ctx = { storylines: [], players, home: { starters: [], goalieId: '' }, away: { starters: [], goalieId: '' } } as unknown as BroadcastContext
      const plates = directBroadcast(g, ctx, { presentation: 'full' }).game.flatMap((c) => (c.channel === 'overlay' && c.data.kind === 'faceoffLines' ? [{ at: c.at, men: [...c.data.home, ...c.data.away] }] : []))
      const goals = g.filter((e) => e.type === 'goal').map((e) => playAbsT(e))
      for (const e of g) if (e.type === 'penalty') {
        const at = playAbsT(e)
        const next = plates.find((q) => q.at >= at)
        // (a goal in between can let him out)
        if (!next || next.at > at + 60 || goals.some((t) => t > at && t < next.at)) continue
        men++
        expect(next.men, `${e.player} at ${at}`).not.toContain(e.player)
      }
    }
    expect(men).toBeGreaterThan(5)
  })
})
