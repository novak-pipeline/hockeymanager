/**
 * The playoff calendar (Max, 2026-12-21: "why are all of the playoff games on back to back nights"; 2026-12-27: "it stacks
 * all playoff games one day after the other"): a series is played every other night, now and then with a second day off, the
 * series of a round take turns, and every screen names the next game on the night it is played.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { PlayoffsState } from '@domain'
import { Career, buildTeamList } from './career'
import { draftDateISO } from './seasonSpans'

type Snap = ReturnType<Career['exportSnapshot']>
type Inside = { currentDay: number; year: number; phase: string; playoffs: PlayoffsState; userTeamId: string; staffMeetingScene: unknown; news: Array<{ headline: string; body: string; reach?: string; quiet?: true; category: string }> }
const inside = (c: Career): Inside => c as unknown as Inside
const load = (json: string): Career => Career.fromSnapshot(JSON.parse(json) as Snap)
const save = (c: Career): string => JSON.stringify(c.exportSnapshot('spring', '2026-01-01T00:00:00Z'))
const series = (po: PlayoffsState): PlayoffsState['rounds'][number]['series'] => po.rounds.flatMap((r) => r.series)
const results = (po: PlayoffsState): string => JSON.stringify(series(po).map((s) => [s.id, s.winnerTeamId, s.gameDays, s.games.map((g) => [g.day, g.homeGoals, g.awayGoals])]))
/** To the Cup; the bracket is kept because the summer clears it. */
function playOut(c: Career): PlayoffsState {
  const po = inside(c).playoffs
  for (let i = 0; i < 200 && inside(c).phase === 'playoffs'; i++) c.step()
  expect(po.championTeamId).not.toBeNull()
  return po
}

/** A league's save on the first morning of its playoffs. */
function springOf(seed: number): string {
  const data = generateLeague({ seed, teamCount: 16 })
  // (the strongest club: the check needs one that is in the playoffs, whatever the dice of the season)
  const best = buildTeamList(data).sort((a, b) => b.strength - a.strength)[0]!.teamId
  const career = new Career(data, seed, data.league.teams.find((t) => t === best)!)
  while (career.advanceDay()) { /* the regular season */ }
  expect(career.getDashboard().phase).toBe('playoffs')
  return save(career)
}

describe('the playoff calendar', () => {
  let spring = ''
  beforeAll(() => { spring = springOf(5) }, 240_000)

  it('names our next game on the night it is played, whoever plays in between', () => {
    const career = load(spring)
    const c = inside(career)
    const po = c.playoffs
    const ours = (): number => series(po).filter((s) => s.highSeedTeamId === c.userTeamId || s.lowSeedTeamId === c.userTeamId).reduce((n, s) => n + s.games.length, 0)
    let own = 0, others = 0
    for (let i = 0; i < 200 && c.phase === 'playoffs'; i++) {
      const d = career.getDashboard()
      const cal = career.getCalendarView().entries.flatMap((e) => (e.kind === 'game' && e.isNext ? [e] : []))
      const frame = career.getMatchDayPreview()
      const label = d.continueLabel
      const meeting = c.staffMeetingScene !== null
      const before = ours()
      career.step()
      if (!d.nextGame) continue
      expect(cal).toHaveLength(1)
      expect(cal[0]!.dateISO).toBe(d.nextGame.date)
      if (ours() > before) {
        own++
        expect(d.nextGame.day).toBe(c.currentDay)
        expect(frame?.date).toBe(d.nextGame.date)
        expect(label).toBe('Continue — next playoff games')
      } else {
        // another series' night: our game is still ahead, and nothing says it is tonight
        others++
        expect(d.nextGame.day).toBeGreaterThan(c.currentDay)
        expect(frame).toBeNull()
        expect(label).toBe(`Continue to ${new Date(`${d.nextGame.date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`)
        expect(meeting).toBe(false)
      }
    }
    expect(own).toBeGreaterThan(3)
    expect(others).toBeGreaterThan(1)
  })

  it('"to our next game" plays through the other nights and stops after ours', () => {
    const career = load(spring)
    const c = inside(career)
    const day = career.getDashboard().nextGame!.day
    career.advanceToNextGame()
    expect(c.currentDay).toBe(day)
    // One press a day, stopping on the eve of our game when he asked for that.
    const next = career.getDashboard().nextGame
    if (next) {
      const stops = { gameDay: true } as Parameters<Career['simDay']>[0]
      for (let i = 0; i < 10; i++) if (career.simDay(stops, { first: i === 0 }).over) break
      expect(career.getDashboard().nextGame!.day).toBe(next.day)
      expect(career.getMatchDayPreview()?.date).toBe(next.date)
    }
  })

  it('shares the nights out, rests the clubs, and is over before the draft', () => {
    const po = playOut(load(spring))
    po.rounds.forEach((r) => {
      const days = r.series.flatMap((s) => s.games.map((g) => g.day!))
      const most = Math.max(...days.map((d) => days.filter((x) => x === d).length))
      expect(most).toBeLessThanOrEqual(Math.max(1, r.series.length / 2))
      for (const s of r.series) s.games.forEach((g, i) => { if (i > 0) expect([2, 3]).toContain(g.day! - s.games[i - 1]!.day!) })
    })
    const c = load(spring)
    playOut(c)
    expect(c.getDashboard().date < draftDateISO(inside(c).year + 1)).toBe(true)
  })

  it('the same seed gives the same spring, saved and loaded in the middle of a round or not', () => {
    const whole = results(playOut(load(spring)))
    let c = load(spring)
    for (let i = 0; i < 5; i++) c.step()
    expect(series(inside(c).playoffs).some((s) => s.status === 'inProgress')).toBe(true)
    c = load(save(c))
    expect(results(playOut(c))).toBe(whole)
  })

  it('a save from the middle of a round without nights finishes that round together, and the next one takes turns', () => {
    const snap = JSON.parse(spring) as { playoffs: PlayoffsState }
    for (const s of series(snap.playoffs)) delete s.gameDays
    let c = load(JSON.stringify(snap))
    for (let i = 0; i < 2; i++) c.step()
    const open = inside(c).playoffs.rounds[0]!.series
    expect(open.every((s) => s.games.length === 2)).toBe(true)
    c = load(save(c))
    const po = playOut(c)
    const first = po.rounds[0]!.series
    expect(first.every((s) => !s.gameDays && s.games.every((g, i) => g.day === first[0]!.games[0]!.day! + 2 * i))).toBe(true)
    const second = po.rounds[1]!.series
    expect(second.every((s) => s.gameDays)).toBe(true)
    expect(new Set(second.map((s) => s.games[0]!.day)).size).toBe(second.length)
  })

  it('the series page has the dates of the games to come', () => {
    const c = load(spring)
    const view = c.getPlayoffs()!.rounds[0]!.series
    for (const s of view) {
      expect(s.upcoming).toHaveLength(7)
      expect(s.upcoming!.map((g) => !!g.ifNeeded)).toEqual([false, false, false, false, true, true, true])
    }
    const mine = view.find((s) => s.involvesUser)!
    expect(mine.upcoming![0]!.date).toBe(c.getDashboard().nextGame!.date)
  })

  it('knocked out after winning a round is out: the skip is offered, and a press is one night', () => {
    const c = load(spring)
    const i = inside(c)
    while (i.phase === 'playoffs' && i.playoffs.currentRound < 3) c.step()
    // (any club that won its first series and lost its second)
    const lost = i.playoffs.rounds[1]!.series.map((s) => (s.winnerTeamId === s.highSeedTeamId ? s.lowSeedTeamId : s.highSeedTeamId))
    for (const id of lost) {
      i.userTeamId = id as string
      expect(c.getDashboard().playoffSkip).toBeTruthy()
      expect(c.getDashboard().continueLabel).toBe('Continue — tonight in the playoffs')
    }
    i.userTeamId = i.playoffs.rounds[1]!.series[0]!.winnerTeamId as string
    expect(c.getDashboard().playoffSkip).toBeUndefined()
  })

  it('through and waiting, only the series that names the next opponent holds Continue', () => {
    let held = 0, quiet = 0
    // (three springs: in a single one it can happen that no other series ends while we wait, or that ours all name a rival)
    for (const from of [spring, springOf(6), springOf(7)]) for (let k = 0; k < 8; k++) {
      const c = load(from)
      const i = inside(c)
      const s = i.playoffs.rounds[0]!.series
      if (k >= s.length) break
      while (i.phase === 'playoffs' && i.playoffs.currentRound === 1 && s[k]!.status !== 'finished') c.step()
      i.userTeamId = s[k]!.winnerTeamId as string
      const rival = s[k ^ 1]!
      while (i.playoffs.currentRound === 1) {
        const open = rival.status !== 'finished'
        const seen = new Set(i.news)
        const over = s.filter((x) => x.status === 'finished').length
        c.step()
        const mail = i.news.filter((n) => !seen.has(n) && n.category === 'playoffs' && n.reach !== 'ambient' && !/^Series preview/.test(n.headline))
        // Home says who comes next, or who is still playing for it; the score strip has the night's games.
        const wait = c.getDashboard().playoffWait
        if (i.playoffs.currentRound > 1) expect(wait).toBeUndefined()
        else if (rival.status === 'finished') expect(wait?.opponent).toBeTruthy()
        else expect(wait?.between).toHaveLength(2)
        expect(c.getScoreboard().entries.filter((e) => e.final).length).toBeGreaterThan(0)
        if (s.filter((x) => x.status === 'finished').length === over) { expect(mail).toHaveLength(0); continue }
        const named = open && rival.status === 'finished'
        expect(mail.length).toBeGreaterThan(0)
        expect(mail.some((n) => !n.quiet)).toBe(named)
        if (named) held++; else quiet++
      }
    }
    expect(held).toBeGreaterThan(0)
    expect(quiet).toBeGreaterThan(0)
  }, 240_000)

  it('other series\' scores go to the Feed while we are playing, not to his desk', () => {
    const c = load(spring)
    for (let i = 0; i < 6; i++) c.step()
    const nights = inside(c).news.filter((n) => n.category === 'playoffs' && /games last night/.test(n.headline))
    expect(nights.length).toBeGreaterThan(0)
    expect(nights.every((n) => n.reach === 'ambient')).toBe(true)
  })
})
