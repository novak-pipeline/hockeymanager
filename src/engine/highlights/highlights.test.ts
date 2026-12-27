/**
 * Highlights in the Feed (src/engine/highlights): the moments a game sheet yields and their scores, the daily and
 * weekly picks, the captions (no unfilled slot, no AI tell, true to the sheet), the re-enactment (deterministic, the
 * right scorer at the sheet's strength), and the career: posts appear, the same save gives the same posts and clips,
 * and the desk survives a save.
 */
import { describe, expect, it } from 'vitest'
import type { GameEvent, GameStream, Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { quickSimGame } from '@engine/quick/quickSim'
import { Career } from '@engine/career/career'
import { findMoments, pickDaily, pickTop5, MOMENT_BASE, type HighlightMoment, type MomentContext } from './moments'
import { captionFor, clockPhrase, top5Body, type CaptionNames } from './captions'
import { RE_POINT_FT, reenact, type ReenactWant } from './reenact'
import { cutTape, tapeHasPicture } from './tape'
import { nextProspectPost, prospectGoals } from './prospects'
import { milestoneMoment } from './desk'

const P = (id: string): PlayerId => id as PlayerId
const goal = (period: number, t: number, scorer: string, strength: 'ev' | 'pp' | 'sh' | 'en' = 'ev', assists: string[] = []): GameEvent =>
  ({ type: 'goal', period, t, scorer: P(scorer), assists: assists.map(P), strength, pos: { x: 0.9, y: 0 } })
const shot = (period: number, t: number, shooter: string, danger: number): GameEvent =>
  ({ type: 'shot', period, t, shooter: P(shooter), from: { x: 0.8, y: 0 }, target: { x: 1, y: 0 }, danger })
const save = (period: number, t: number, goalie: string): GameEvent => ({ type: 'save', period, t, goalie: P(goalie), rebound: false, pos: { x: 0.95, y: 0 } })

function ctx(over: Partial<MomentContext> = {}): MomentContext {
  return {
    gameKey: 'g1', year: 2026, day: 10, playoff: false, homeTeamId: 'H', awayTeamId: 'A',
    homeGoals: 0, awayGoals: 0, decidedBy: 'regulation',
    isHomePlayer: (id) => id.startsWith('h'), userTeamId: 'U',
    seasonGoalsBefore: () => 10, careerGoalsBefore: () => null, canClaimFirst: () => false,
    ...over,
  }
}

const names: CaptionNames = {
  player: (id) => ({ h1: 'Ryan Kowal', h2: 'Teemu Laine', h3: 'Ben Ostrowski', a1: 'Marc Dube', aG: 'Lars Holm', hG: 'Pete Varga' } as Record<string, string>)[id] ?? `Player ${id}`,
  abbr: (t) => (t === 'H' ? 'HAL' : 'ATL'),
  club: (t) => (t === 'H' ? 'Halifax' : 'Atlanta'),
}

describe('moments', () => {
  it('finds the overtime winner, a hat trick and a late equalizer, one moment per goal', () => {
    const s: GameStream = [
      goal(1, 300, 'h1'), goal(2, 400, 'h1'), goal(2, 900, 'a1'), goal(3, 100, 'a1'), goal(3, 200, 'a1'),
      goal(3, 1150, 'h1', 'ev', ['h2']), goal(4, 61, 'h2', 'ev', ['h1', 'h3']),
    ]
    const ms = findMoments(s, ctx({ homeGoals: 4, awayGoals: 3, decidedBy: 'overtime' }))
    const kinds = ms.map((m) => m.kind)
    expect(kinds).toContain('otWinner')
    expect(kinds.filter((k) => k === 'hatTrick')).toHaveLength(2) // both men had three
    const ot = ms.find((m) => m.kind === 'otWinner')!
    expect(ot.playerId).toBe('h2')
    expect(ot.assists).toEqual(['h1', 'h3'])
    expect(ot.scoreAfter).toEqual({ home: 4, away: 3 })
    expect(ot.tape).toBe('reenact')
    // h1's third goal is both a hat trick and a late equalizer: one moment, the bigger reason
    expect(ms.filter((m) => m.t === 1150 && m.period === 3)).toHaveLength(1)
    expect(ms.find((m) => m.t === 1150)!.kind).toBe('hatTrick')
  })

  it('scores by the table: base, user club, playoffs, late and close', () => {
    const s: GameStream = [goal(4, 30, 'h1')]
    const plain = findMoments(s, ctx({ homeGoals: 1, decidedBy: 'overtime' }))[0]!
    expect(plain.score).toBe(MOMENT_BASE.otWinner)
    const mine = findMoments(s, ctx({ homeGoals: 1, decidedBy: 'overtime', userTeamId: 'H' }))[0]!
    expect(mine.score).toBe(MOMENT_BASE.otWinner + 12)
    const spring = findMoments(s, ctx({ homeGoals: 1, decidedBy: 'overtime', playoff: true }))[0]!
    expect(spring.score).toBe(MOMENT_BASE.otWinner + 10)
  })

  it('claims a first goal or a career hundred only when the career is known', () => {
    const s: GameStream = [goal(1, 100, 'h1')]
    expect(findMoments(s, ctx({ homeGoals: 1 }))).toHaveLength(0)
    expect(findMoments(s, ctx({ homeGoals: 1, canClaimFirst: () => true }))[0]!.kind).toBe('firstGoal')
    expect(findMoments(s, ctx({ homeGoals: 1, careerGoalsBefore: () => 199 }))[0]).toMatchObject({ kind: 'careerHundred', number: 200 })
    expect(findMoments(s, ctx({ homeGoals: 1, seasonGoalsBefore: () => 49 }))[0]).toMatchObject({ kind: 'fiftieth', number: 50 })
  })

  it('never offers an empty-netter from a quick-simmed game, but for the one that made a hat trick', () => {
    const s: GameStream = [goal(1, 100, 'h1'), goal(3, 1100, 'h2', 'en'), goal(3, 1190, 'h1', 'en')]
    expect(findMoments(s, ctx({ homeGoals: 3 })).some((m) => m.strength === 'en')).toBe(false)
    // (the clip is his whole night, and the end of the third is re-created with the net really empty: reenact.ts)
    const hat: GameStream = [goal(1, 100, 'h1'), goal(1, 200, 'h1', 'pp', ['h2']), goal(2, 5, 'a1'), goal(3, 1190, 'h1', 'en')]
    const m = findMoments(hat, ctx({ homeGoals: 3, awayGoals: 1 })).find((x) => x.kind === 'hatTrick')!
    expect(m.goals!.map((g) => [g.n, g.period, g.t, g.strength, g.scoreAfter.home, g.scoreAfter.away])).toEqual([[1, 1, 100, 'ev', 1, 0], [2, 1, 200, 'pp', 2, 0], [3, 3, 1190, 'en', 3, 1]])
  })

  it('a hat trick keeps every goal he scored that night, a fourth too', () => {
    const s: GameStream = [goal(1, 100, 'h1'), goal(1, 200, 'h1'), goal(2, 300, 'h1'), goal(3, 400, 'h1')]
    const ms = findMoments(s, ctx({ homeGoals: 4 })).filter((m) => m.goals)
    expect(ms).toHaveLength(1)
    expect(ms[0]!.goals!.map((g) => g.n)).toEqual([1, 2, 3, 4])
  })

  it('a late save in a one-goal win, and the save that kept a shutout', () => {
    const s: GameStream = [goal(1, 100, 'h1'), shot(3, 1150, 'a1', 0.9), save(3, 1150.4, 'hG')]
    const ms = findMoments(s, ctx({ homeGoals: 1, awayGoals: 0 }))
    expect(ms.map((m) => m.kind).sort()).toEqual(['lateSave', 'shutoutSave'])
    expect(ms.find((m) => m.kind === 'lateSave')!.playerId).toBe('hG')
  })
})

describe('picks', () => {
  const m = (id: string, score: number, day = 1, player = id, home = 'H', away = 'A', kind: HighlightMoment['kind'] = 'otWinner'): HighlightMoment => ({
    id, gameKey: `g-${id}`, year: 2026, day, playoff: false, kind, score, period: 4, t: 10, homeTeamId: home, awayTeamId: away,
    homeSide: true, playerId: player, scoreAfter: { home: 1, away: 0 }, final: { home: 1, away: 0, overtime: true, shootout: false }, tape: 'reenact',
  })
  it('a day posts the league best over the floor, plus the user club best', () => {
    expect(pickDaily([m('a', 60), m('b', 50)], 'U')).toHaveLength(0)
    expect(pickDaily([m('a', 70), m('b', 66)], 'U').map((x) => x.id)).toEqual(['a'])
    expect(pickDaily([m('a', 70), m('b', 58, 1, 'b', 'U')], 'U').map((x) => x.id)).toEqual(['a', 'b'])
  })
  it('the Top 5 ranks by score, no game, man or kind piled up, stable on ties', () => {
    const week = [
      m('a', 80, 1, 'x', 'H', 'A', 'hatTrick'), m('b', 79, 2, 'x', 'H', 'A', 'fiftieth'), m('c', 70, 1, 'c', 'H', 'A', 'firstGoal'),
      m('d', 70, 3, 'd', 'H', 'A', 'firstGoal'), m('e', 66, 1, 'e', 'H', 'A', 'firstGoal'), m('f', 60), m('g', 55, 1, 'g', 'H', 'A', 'lateSave'), m('h', 50),
    ]
    const top = pickTop5(week)
    expect(top.map((x) => x.id)).toEqual(['a', 'd', 'c', 'f', 'g'])
    expect(pickTop5([...week].reverse()).map((x) => x.id)).toEqual(top.map((x) => x.id))
  })
})

describe('captions', () => {
  const BANNED = /\b(delve|testament|tapestry|showcase|pivotal|crucial|underscor|highlighting|vibrant|game-changer|elevate)\b/i
  it('fills every slot for every kind and variant, and stays clear of the banned words', () => {
    const kinds = Object.keys(MOMENT_BASE) as HighlightMoment['kind'][]
    for (const kind of kinds) {
      for (let i = 0; i < 40; i++) {
        const goalie = kind === 'lateSave' || kind === 'shutoutSave'
        const mo: HighlightMoment = {
          id: `x${kind}${i}`, gameKey: 'g', year: 2026, day: 5, playoff: false, kind, score: 60,
          period: kind === 'otWinner' ? 4 + (i % 2) : 3, t: kind === 'otWinner' ? 75 : 1110, homeTeamId: 'H', awayTeamId: 'A', homeSide: i % 2 === 0,
          playerId: goalie ? 'hG' : 'h1', ...(i % 3 === 0 ? {} : { assists: i % 3 === 1 ? ['h2'] : ['h2', 'h3'] }), otherId: 'a1', strength: 'ev',
          scoreAfter: { home: 3, away: 2 }, final: { home: 3, away: 2, overtime: kind === 'otWinner', shootout: false }, number: kind === 'careerHundred' ? 300 : 50, rank: 4, league: 'OHL', draftYear: 2027, tape: 'reenact',
        }
        const c = captionFor(mo, names)
        expect(c, c).not.toMatch(/\{|\}|undefined|NaN|  /)
        expect(c, c).not.toMatch(BANNED)
        expect(c.length).toBeGreaterThan(20)
      }
    }
  })
  it('reads the clock the way a game sheet does', () => {
    expect(clockPhrase(2, 751)).toBe('at 12:31 of the second')
    expect(clockPhrase(4, 134)).toBe('2:14 into overtime')
    expect(clockPhrase(5, 363)).toBe('6:03 into the second overtime')
  })
  it('counts the Top 5 down from five', () => {
    const mk = (i: number): HighlightMoment => ({
      id: `t${i}`, gameKey: `g${i}`, year: 2026, day: 5, playoff: false, kind: 'hatTrick', score: 70 - i, period: 3, t: 500, homeTeamId: 'H', awayTeamId: 'A',
      homeSide: true, playerId: 'h1', scoreAfter: { home: 3, away: 0 }, final: { home: 3, away: 0, overtime: false, shootout: false }, tape: 'reenact',
    })
    const body = top5Body([0, 1, 2, 3, 4].map(mk), names).split('\n')
    expect(body[0]).toBe('Top 5 plays of the week.')
    expect(body[1]).toMatch(/^5\. Ryan Kowal \(HAL\), hat trick vs ATL$/)
    expect(body[5]).toMatch(/^1\. /)
  })
})

describe('the draft class on tape', () => {
  const base = {
    gameKey: 'w1', year: 2026, day: 120, homeTeamId: 'J1', awayTeamId: 'J2', homeGoals: 3, awayGoals: 2, decidedBy: 'regulation' as const,
    league: 'OHL', draftYear: 2027, isHomePlayer: (id: string) => id.startsWith('h'),
  }
  it('logs a ranked prospect once a game, his first goal, never an empty-netter, ranked best first', () => {
    const s: GameStream = [goal(1, 100, 'h1', 'en'), goal(1, 300, 'h1', 'pp', ['h2']), goal(2, 50, 'a1'), goal(3, 400, 'h1'), goal(3, 900, 'h3')]
    const ms = prospectGoals(s, { ...base, rankOf: (id) => ({ h1: 3, a1: 12 } as Record<string, number>)[id] })
    expect(ms.map((m) => [m.playerId, m.t, m.strength, m.rank])).toEqual([['h1', 300, 'pp', 3], ['a1', 50, 'ev', 12]])
    expect(ms[0]!.scoreAfter).toEqual({ home: 2, away: 0 })
    expect(ms[0]!.assists).toEqual(['h2'])
    expect(ms[0]!.score).toBeGreaterThan(ms[1]!.score)
    const c = captionFor({ ...ms[0]!, id: 'x' }, names)
    expect(c).toMatch(/Ryan Kowal/)
    expect(c).not.toMatch(/\{|undefined/)
  })
  it('posts the best-ranked kid not yet shown this spring, his latest goal', () => {
    const s: GameStream = [goal(1, 300, 'h1'), goal(2, 50, 'a1')]
    const rankOf = (id: string): number | undefined => ({ h1: 3, a1: 12 } as Record<string, number>)[id]
    const day1 = prospectGoals(s, { ...base, rankOf })
    const day2 = prospectGoals(s, { ...base, gameKey: 'w2', day: 125, rankOf })
    const all = [...day1, ...day2]
    expect(nextProspectPost(all, 2026, [], rankOf)!.id).toBe(day2[0]!.id)
    expect(nextProspectPost(all, 2026, ['2026:h1'], rankOf)!.playerId).toBe('a1')
    expect(nextProspectPost(all, 2026, ['2026:h1', '2026:a1'], rankOf)).toBeNull()
    expect(nextProspectPost(all, 2027, [], rankOf)).toBeNull()
  })
})

describe('re-enactment', () => {
  const data = generateLeague({ seed: 99 })
  const resolve = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const home = data.teams.get(teams[0]!)!
  const away = data.teams.get(teams[1]!)!
  const homeIds = new Set(home.roster.map((x) => x as string))
  const res = quickSimGame(home, away, resolve, { seed: 1001 })
  const goals = res.stream.filter((e): e is Extract<GameEvent, { type: 'goal' }> => e.type === 'goal' && e.strength !== 'en')

  it('plays the credited scorer scoring at the sheet strength, the same way every time', () => {
    const g = goals[0]!
    const want = { kind: 'goal' as const, homeSide: homeIds.has(g.scorer as string), scorer: g.scorer as string, period: g.period, strength: g.strength, assists: g.assists as string[] }
    const a = reenact(home, away, resolve, want, { seed: 4242 })
    const b = reenact(home, away, resolve, want, { seed: 4242 })
    expect(a).not.toBeNull()
    expect(b!.at).toBe(a!.at)
    expect(b!.stream.length).toBe(a!.stream.length)
    const hit = a!.stream.find((e) => e.type === 'goal' && e.playT === a!.at) as Extract<GameEvent, { type: 'goal' }>
    expect(hit.scorer).toBe(g.scorer)
    expect(hit.strength).toBe(g.strength)
    const cut = cutTape(a!.stream, a!.at, 'otWinner')
    expect(tapeHasPicture({ stream: cut.stream, from: cut.from, to: cut.to })).toBe(true)
    expect(cut.at).toBeGreaterThan(cut.from)
    expect(cut.to - cut.from).toBeLessThanOrEqual(13)
  }, 60000)

  it('a power-play goal is re-created on a power play: five on four at the goal', () => {
    // A goal by a man on one of the units: a stray fourth-liner's on a line change finds no tape, before and after.
    const onUnit = new Set([...home.lines.powerPlayUnits, ...away.lines.powerPlayUnits].flat().map(String))
    const pp = goals.find((g) => g.strength === 'pp' && onUnit.has(g.scorer as string))
    const scorer = pp ? (pp.scorer as string) : (home.lines.powerPlayUnits[0]![0]! as string)
    const homeSide = pp ? homeIds.has(scorer) : true
    const r = reenact(home, away, resolve, { kind: 'goal', homeSide, scorer, period: 2, strength: 'pp', assists: [] }, { seed: 77 })
    expect(r).not.toBeNull()
    const frame = [...r!.stream].reverse().find((e) => e.type === 'frame' && (e.playT ?? 0) <= r!.at) as Extract<GameEvent, { type: 'frame' }>
    const [mine, theirs] = homeSide ? [frame.home.length, frame.away.length] : [frame.away.length, frame.home.length]
    expect(mine).toBeGreaterThan(theirs)
  }, 60000)
})

describe('re-enactment: a defenceman goal from the point', () => {
  // The search is a dice roll with a budget, so one goal proves nothing either way: about nine in ten find a tape
  // (25 of 28 on 2026-12-22, 26 of 28 before shots picked a spot on the net). Ten goals in a row off the sheets.
  it('D goals off the game sheet are re-created as point shots: at least 7 of 10 get a tape, every one the right man from 40 ft or more', () => {
    const data = generateLeague({ seed: 99 })
    const resolve = (id: PlayerId): Player => data.players.get(id)!
    const teams = data.league.teams
    let goals = 0
    let taped = 0
    let fromPoint = 0
    for (let k = 0; k < 40 && goals < 10; k++) {
      const home = data.teams.get(teams[k % teams.length]!)!
      const away = data.teams.get(teams[(k + 1) % teams.length]!)!
      const homeIds = new Set(home.roster.map((x) => x as string))
      const res = quickSimGame(home, away, resolve, { seed: 5000 + k })
      const g = res.stream.find((e): e is Extract<GameEvent, { type: 'goal' }> => e.type === 'goal' && e.strength !== 'en' && resolve(e.scorer).position === 'D')
      if (!g) continue
      goals++
      const want: Extract<ReenactWant, { kind: 'goal' }> = { kind: 'goal', homeSide: homeIds.has(g.scorer as string), scorer: g.scorer as string, period: Math.min(3, g.period), strength: g.strength, assists: g.assists as string[], pointShot: true }
      const r = reenact(home, away, resolve, want, { seed: 4242 + k })
      if (!r) continue
      taped++
      const goal = r.stream.find((e) => e.type === 'goal' && e.playT === r.at) as Extract<GameEvent, { type: 'goal' }>
      expect(goal.scorer as string).toBe(want.scorer)
      const cut = cutTape(r.stream, r.at, 'firstGoal')
      expect(tapeHasPicture({ stream: cut.stream, from: cut.from, to: cut.to })).toBe(true)
      if (!r.fromPoint) continue
      fromPoint++
      // his last shot before the goal left his stick out at the point
      const shots = r.stream.filter((e): e is Extract<GameEvent, { type: 'shot' }> => e.type === 'shot' && (e.shooter as string) === want.scorer && (e.playT ?? 0) <= r.at)
      const last = shots[shots.length - 1]!
      expect(Math.hypot(89 - Math.abs(last.from.x * 100), last.from.y * 42.5)).toBeGreaterThanOrEqual(RE_POINT_FT)
    }
    expect(goals).toBe(10)
    expect(taped).toBeGreaterThanOrEqual(7)
    expect(fromPoint).toBeGreaterThanOrEqual(6)
  }, 180000)
})

describe('milestone mails carry the clip', () => {
  const m = (over: Partial<HighlightMoment>): HighlightMoment => ({
    id: 'g#0', gameKey: 'g', year: 2026, day: 10, playoff: false, kind: 'lateWinner', score: 60, period: 3, t: 1100,
    homeTeamId: 'H', awayTeamId: 'A', homeSide: true, playerId: 'h1', scoreAfter: { home: 1, away: 0 },
    final: { home: 1, away: 0, overtime: false, shootout: false }, tape: 'reenact', ...over,
  })
  it('picks the moment that IS the milestone, and nothing that only stands near it', () => {
    const night = [
      m({ id: 'a', kind: 'firstGoal', playerId: 'h1', tonight: 1, number: 1, score: 78 }),
      m({ id: 'b', kind: 'lateWinner', playerId: 'h2', tonight: 3, assists: ['h1'], score: 72 }),
      m({ id: 'c', kind: 'careerHundred', playerId: 'h3', tonight: 2, number: 300, score: 96 }),
      m({ id: 'd', kind: 'shutoutSave', playerId: 'hG', score: 58 }),
      m({ id: 'e', kind: 'fight', playerId: 'h4', score: 68 }),
      m({ id: 'f', kind: 'lateEqualizer', playerId: 'h5', tonight: 1, score: 62 }),
    ]
    expect(milestoneMoment(night, { playerId: 'h1', want: 'firstGoal' })?.id).toBe('a')
    // the third goal is the hat trick, whatever the desk called it
    expect(milestoneMoment(night, { playerId: 'h2', want: 'hatTrick' })?.id).toBe('b')
    expect(milestoneMoment(night, { playerId: 'h1', want: 'hatTrick' })).toBeNull()
    expect(milestoneMoment(night, { playerId: 'hG', want: 'shutout' })?.id).toBe('d')
    // the 300th goal on a two-goal night: only the moment numbered 300
    expect(milestoneMoment(night, { playerId: 'h3', want: 'goal', number: 300 })?.id).toBe('c')
    expect(milestoneMoment(night, { playerId: 'h3', want: 'goal', number: 400 })).toBeNull()
    // a one-goal night: his only goal is the milestone
    expect(milestoneMoment(night, { playerId: 'h5', want: 'goal', number: 200, sole: true })?.id).toBe('f')
    expect(milestoneMoment(night, { playerId: 'h5', want: 'goal', number: 200 })).toBeNull()
    // a point milestone: only when tonight's one point is on tape (his assist counts)
    expect(milestoneMoment(night, { playerId: 'h1', want: 'point', sole: true })?.id).toBe('a')
    expect(milestoneMoment(night, { playerId: 'h1', want: 'point' })).toBeNull()
    // a fight never stands in for a milestone
    expect(milestoneMoment(night, { playerId: 'h4', want: 'goal', number: 100, sole: true })).toBeNull()
  })
})

describe('career', () => {
  function run(days: number): Career {
    const data = generateLeague({ seed: 2029 })
    const career = new Career(data, 2029, data.league.teams[3]!)
    let g = 0
    let played = 0
    while (played < days && g++ < 6000) {
      const dash = career.getDashboard()
      if (career.rosterStop()) career.signEmergencyRoster()
      if (dash.captainsPending) { const c = career.getSquad().rows.filter((p) => p.position !== 'G')[0]; if (c) career.setCaptain(c.playerId); continue }
      if (dash.staffMeetingDue) career.delegateStaffMeeting()
      if (dash.scoutMeetingDue) career.delegateScoutMeeting()
      const wasSeason = career.seasonPhase === 'regularSeason'
      career.step()
      if (wasSeason) played++
    }
    return career
  }
  const posts = (c: Career) => c.getFeed().posts.filter((p) => p.highlight)

  it('posts one or two clips a day, a Top 5 a week, the same on every run, and the clips play', () => {
    const a = run(22)
    const b = run(22)
    const pa = posts(a)
    expect(pa.length).toBeGreaterThan(5)
    expect(pa.length).toBeLessThanOrEqual(22 * 2 + 4)
    expect(pa.some((p) => p.highlight!.kind === 'top5')).toBe(true)
    expect(posts(b).map((p) => p.body)).toEqual(pa.map((p) => p.body))
    // the Top 5: a week apart, three to five plays, counted down, each one a moment on the desk
    const tops = pa.filter((p) => p.highlight!.kind === 'top5')
    for (let i = 1; i < tops.length; i++) expect(Math.abs(tops[i]!.day - tops[i - 1]!.day)).toBeGreaterThanOrEqual(7)
    for (const t of tops) {
      const ids = t.highlight!.momentIds
      expect(ids.length).toBeGreaterThanOrEqual(3)
      expect(ids.length).toBeLessThanOrEqual(5)
      expect(t.body.split('\n')[1]).toMatch(new RegExp(`^${ids.length}\\. `))
    }
    const reel = pa.filter((p) => p.authorId === 'reel')
    expect(reel.every((p) => (p.salience ?? 0) < 80)).toBe(true)
    // (since 2026-12-26 a player's or a club's own words about a hat trick bring its clip: nothing else of theirs does)
    for (const p of pa) if (p.authorId !== 'reel') expect(a.getHighlightClip(p.highlight!.momentIds[0]!)!.parts!.length).toBeGreaterThan(3)
    // The re-creation search has a time budget and misses about three plays in a hundred (clipHit.harness.test.ts),
    // and those say there is no tape. So: nearly all of the posted ones open, and the first that does is followed below.
    const shown = pa.filter((p) => p.highlight!.kind === 'moment').slice(0, 20).map((p) => p.highlight!.momentIds[0]!)
    const open = shown.filter((x) => a.getHighlightClip(x) !== null)
    expect(open.length / shown.length).toBeGreaterThanOrEqual(0.9)
    const id = open[0]!
    const c1 = a.getHighlightClip(id)
    const c2 = b.getHighlightClip(id)
    expect(c1).not.toBeNull()
    expect(c1!.stream.length).toBe(c2!.stream.length)
    expect(c1!.at).toBe(c2!.at)
    expect(Object.keys(c1!.names).length).toBeGreaterThan(6)
    // the desk rides the save
    const back = Career.fromSnapshot(a.exportSnapshot('t', '2026-01-01'))
    expect(posts(back).length).toBe(pa.length)
    const c3 = back.getHighlightClip(id)
    expect(c3!.at).toBe(c1!.at)
    // a saved post keeps its clip after the desk's rolling lists have moved on, through a save, until unsaved
    const post = pa.find((p) => p.highlight!.momentIds.includes(id))!
    expect(back.toggleSaveFeedPost(post.id)).toEqual({ saved: true })
    expect(back.getFeed().saved!.map((p) => p.id)).toEqual([post.id])
    const desk = (back as unknown as { highlightDesk: { moments: unknown[]; games: unknown[]; tapes: unknown[]; prospects: unknown[]; prospectGames: unknown[] } }).highlightDesk
    desk.moments = []; desk.games = []; desk.tapes = []; desk.prospects = []; desk.prospectGames = []
    ;(back as unknown as { feedPosts: unknown[] }).feedPosts = []
    const again = Career.fromSnapshot(back.exportSnapshot('t', '2026-01-02'))
    expect(again.getFeed().posts.length).toBe(0)
    expect(again.getFeed().saved!.map((p) => p.id)).toEqual([post.id])
    const c4 = again.getHighlightClip(id)
    expect(c4).not.toBeNull()
    expect(c4!.at).toBe(c1!.at)
    expect(c4!.stream.length).toBe(c1!.stream.length)
    // unsave from the Saved tab (the post is gone from the timeline): the pinned clip is released
    expect(again.toggleSaveFeedPost(post.id)).toEqual({ saved: false })
    expect(again.getFeed().saved).toEqual([])
    // (what stays pinned is only what a mail in the inbox still shows: the run's own milestone mails)
    const inAgain = again as unknown as { news: Array<{ highlight?: { momentIds: string[] } }>; highlightDesk: { kept?: { moments: HighlightMoment[] } } }
    const mailIds = new Set(inAgain.news.flatMap((n) => n.highlight?.momentIds ?? []))
    expect((inAgain.highlightDesk.kept?.moments ?? []).filter((x) => !mailIds.has(x.id))).toEqual([])
    if (!mailIds.has(id)) expect((inAgain.highlightDesk.kept?.moments ?? []).map((x) => x.id)).not.toContain(id)
    // a post that is not on the timeline cannot be saved
    expect(again.toggleSaveFeedPost(post.id)).toEqual({ saved: false })
    // a milestone mail carries the clip, pinned while the mail is in the inbox (through a save)
    type Inner = { news: Array<{ id: string; highlight?: { momentIds: string[] } }>; highlightDesk: { moments: HighlightMoment[]; kept?: { moments: HighlightMoment[] } }
      pushNews(c: string, h: string, b: string, r: object): { id: string; highlight?: { momentIds: string[] } }
      askMilestoneClip(item: unknown, ask: object): void; attachMilestoneClips(today: HighlightMoment[]): void }
    const fresh = Career.fromSnapshot(a.exportSnapshot('t', '2026-01-03'))
    const inner = fresh as unknown as Inner
    const lead = inner.highlightDesk.moments.find((x) => x.id === id)!
    const mail = inner.pushNews('milestone', 'A milestone', 'He got there.', { playerId: lead.playerId })
    inner.askMilestoneClip(mail, { playerId: lead.playerId, want: 'goal', number: 999, sole: true })
    inner.attachMilestoneClips(inner.highlightDesk.moments.filter((x) => x.id === id))
    const got = lead.tonight !== undefined
    expect(mail.highlight?.momentIds ?? []).toEqual(got ? [id] : [])
    if (got) {
      expect(inner.highlightDesk.kept!.moments.map((x) => x.id)).toContain(id)
      inner.highlightDesk.moments = []
      const kept = Career.fromSnapshot(fresh.exportSnapshot('t', '2026-01-04'))
      expect(kept.getHighlightClip(id)).not.toBeNull()
      expect((kept as unknown as Inner).news.find((n) => n.id === mail.id)?.highlight?.momentIds).toEqual([id])
    }
  }, 240000)
})
