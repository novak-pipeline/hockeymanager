/** Replay the same tied OT boundary through both watched-game resolvers. */
import { expect, it, vi } from 'vitest'
import * as shooting from '../shared/shootout'
import { quickSimGame } from '../quick/quickSim'
import { nominalGoal, type FrameEvent, type PlayerId, type XY } from '@domain'
import { runGame, TeamSim } from '../full/fullSim'
import { benchOrder, resolveTries } from '../shared/watchedShootout'
import { shootoutGoalChance, shootoutSkill } from '../shared/shootout'
import { Rng } from '../shared/rng'
import { capsFor } from './physics'
import { FRAME_DT } from './agentSim'
import { team, player, tied } from './shootoutFixture'

const distance = (a: XY, b: XY) => Math.hypot(100 * (a.x - b.x), 42.5 * (a.y - b.y))
it('keeps the quick result intact by default and prices the GM picks in both games', () => {
  const home = team(0), away = team(1)
  const play = (seed: number, club = home) => quickSimGame(club, away, player, { seed })
  let seed = 1
  while (seed < 300 && play(seed).decidedBy !== 'shootout') seed++
  const baseline = play(seed)
  expect(baseline.decidedBy).toBe('shootout')
  expect(play(seed, { ...home, shootoutOrder: [] })).toEqual(baseline)
  expect(play(seed, { ...home, shootoutOrder: [away.roster[0]!] })).toEqual(baseline)
  const picks = home.lines.defensePairs.flat().slice(0, 3)
  const club = { ...home, shootoutOrder: [away.roster[0]!, ...picks] }
  const chance = vi.spyOn(shooting, 'shootoutGoalChance')
  try {
    expect(play(seed, club).decidedBy).toBe('shootout')
    expect([0, 2, 4].map(i => chance.mock.calls[i]?.[0])).toEqual(picks.map(id => shootoutSkill(player(id).composites)))
  } finally {
    chance.mockRestore()
  }
  const h = new TeamSim(club, player), a = new TeamSim(away, player)
  const rng = new Rng(2)
  let draws = 0
  rng.chance = () => ++draws === 7
  expect(resolveTries(rng, h, a).tries.filter(r => r.side === 'home').slice(0, 3).map(r => r.shooter.id)).toEqual(picks)
  h.sidelined.push({ playerId: picks[0]!, expiresAt: Number.MAX_SAFE_INTEGER })
  expect(benchOrder(h)[0]!.id).toBe(picks[1])
})
it('matches the old six-roll loop and stages only live attempts', () => {
  let expected = 0, makes = 0, tries = 0, early = 0, sudden = 0, maxSpeed = 0, maxTurn = 0
  const results = { goal: 0, post: 0, missed: 0, saved: 0, poked: 0 }
  for (let seed = 1; seed <= 300; seed++) {
    const old = tied(seed, false)
    const { out, next, box } = tied(seed, true)
    expect(next, String(seed)).toBe(old.next)
    expect(box).toEqual(old.box)
    expect(out.playerStats.size).toBe(0)
    expect(nominalGoal(out.stream.at(-2)!)).toBe(true)
    let margin = 0, n = 0, start = 0, done = false
    const used = new Set<string>()
    let prev: FrameEvent | undefined
    for (const e of out.stream) {
      if (e.type === 'shootoutStart') {
        expect(done).toBe(false)
        expect(used.has(e.shooter)).toBe(false)
        used.add(e.shooter)
        expect(e.round).toBe(1 + Math.floor(n / 2))
        expect(e.side).toBe(n % 2 ? 'away' : 'home')
        start = e.playT!
        prev = undefined
      }
      if (e.type === 'frame') {
        const { side, attack, shooter } = e.shootout!
        const man = e[side][0]!
        if (e.home.length + e.away.length !== 1 || man.player !== shooter || e.t !== 300) throw Error('lineup or clock')
        if (!prev) expect(distance(e.puck, { x: 0, y: 0 })).toBe(0)
        else {
          if (e.playT! - prev.playT! !== FRAME_DT || (e.puck.x - prev.puck.x) * attack < 0) throw Error('cadence or reversal')
          const was = prev[side][0]!
          const speed = distance(man.pos, was.pos) / FRAME_DT
          const turn = Math.acos(Math.cos(man.facing! - was.facing!)) / FRAME_DT
          const caps = capsFor(player(shooter))
          if (speed > caps.top || turn > caps.yaw) throw Error('skating limit')
          maxSpeed = Math.max(maxSpeed, speed)
          maxTurn = Math.max(maxTurn, turn)
        }
        prev = e
      }
      if (e.type !== 'shootoutEnd') continue
      expect(e.playT! - start).toBeGreaterThanOrEqual(5)
      expect(e.playT! - start).toBeLessThanOrEqual(8)
      const f = prev!
      const g = e.side === 'home' ? f.awayGoalie : f.homeGoalie
      expect(g.player).toBe(e.goalie)
      expect(f.puck).toEqual(e.target)
      const y = Math.abs(f.puck.y * 42.5)
      expect(e.made).toBe(f.puck.x * e.attack > 0.89 && y < 3 && f.puckZ! < 4)
      if (e.result === 'saved') expect(distance(f.puck, g.pos)).toBeCloseTo(0)
      if (e.result === 'poked') expect(distance(f.puck, g.pos)).toBeCloseTo(3)
      if (e.result === 'post') expect(y).toBeCloseTo(3)
      if (e.result === 'missed') expect(y).toBeGreaterThan(3)
      expected += shootoutGoalChance(shootoutSkill(player(e.shooter).composites), player(e.goalie).composites.goaltending, 50)
      results[e.result]++
      tries++
      n++
      if (e.made) {
        makes++
        margin += e.side === 'home' ? 1 : -1
      }
      done = n < 6 ? margin > 3 - Math.floor(n / 2) || -margin > 3 - Math.ceil(n / 2) : n % 2 === 0 && margin !== 0
    }
    expect(done).toBe(true)
    expect(out.homeGoals > out.awayGoals).toBe(margin > 0)
    if (n < 6) early++
    if (n > 6) sudden++
  }
  console.log({ tries, makes, expected, early, sudden, maxSpeed, maxTurn, results })
  expect(Math.abs(makes - expected) / tries).toBeLessThan(0.05)
  expect(Math.min(early, sudden, ...Object.values(results))).toBeGreaterThan(0)
}, 30000)

// The same sniper/starter calibration matchup as shared/shootout.test.
it('converts near a third with starting-calibre goalies and finishers', () => {
  const resolve = (id: PlayerId) => {
    const p = player(id)
    return { ...p, composites: { ...p.composites, scoring: 78, puckControl: 70, goaltending: 61 } }
  }
  const h = new TeamSim(team(0), resolve), a = new TeamSim(team(1), resolve)
  let makes = 0, tries = 0
  for (let seed = 1; seed <= 300; seed++) {
    for (const e of resolveTries(new Rng(seed), h, a).tries) {
      tries++
      if (e.made) makes++
    }
  }
  console.log({ makes, tries })
  expect(Math.abs(makes / tries - 1 / 3)).toBeLessThan(0.05)
})

it('skips scratches and duplicates, uses the last goalie and exhausts the bench before cycling', () => {
  const d = team(0).lines.defensePairs[0]![0]
  const h = new TeamSim({ ...team(0), shootoutOrder: [team(1).roster[0]!, d, d] }, player)
  const a = new TeamSim(team(1), player)
  a.deploy(new Rng(2), 'ev', 3)
  const backup = player(a.team.lines.goalies[1])
  a.unit.goalie.player = backup
  const order = benchOrder(h)
  const rng = new Rng(1)
  let calls = 0
  rng.chance = () => ++calls === order.length * 2 + 1
  const { tries } = resolveTries(rng, h, a)
  expect(tries[0]!.goalie).toBe(backup)
  expect(tries[0]!.shooter.id).toBe(d)
  const ids = tries.filter(e => e.side === 'home').map(e => e.shooter.id)
  expect(new Set(ids.slice(0, -1)).size).toBe(18)
  expect(ids.at(-1)).toBe(d)
})

it('continues overtime in playoffs and when league rules disable shootouts', () => {
  for (const rules of ['regularSeason', 'playoff'] as const) {
    const overtime = { seconds: 300, skaters: 3 as const, shootout: rules === 'playoff' }
    const game = runGame(team(0), team(1), player, { seed: 1, rules, overtime }, () => (_c, h, _a, spec) => {
      if (spec.period === 5) h.goals++
      return { ended: spec.period === 5 }
    }, () => { throw Error('unexpected shootout') })
    expect(game.decidedBy).toBe('overtime')
    expect(game.homeGoals).toBe(1)
  }
})
