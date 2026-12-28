/** The last game of a series hands the scenes after it their facts, and the night of a final is kept until it has been seen (docs/PLAYOFFS.md, section 6). */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { PlayoffsState } from '@domain'
import { Career, type WatchedGame } from './career'
import type { BroadcastContext } from '@engine/story/broadcastStorylines'

type Inner = { enterPlayoffs(): void; playoffs: PlayoffsState | null; playPlayoffDay(watch: boolean): WatchedGame | null | undefined }
/** A seventh game tonight for the GM's club; `last`: it is the final. */
function gameSeven(seed: number, last: boolean): Career {
  const data = generateLeague({ seed }), user = data.league.teams[0]!, career = new Career(data, seed, user), inner = career as unknown as Inner
  for (let i = 0; i < 3; i++) career.advanceDay()
  inner.enterPlayoffs()
  const po = inner.playoffs!, s = po.rounds[0]!.series[0]!, other = s.highSeedTeamId === user ? s.lowSeedTeamId : s.highSeedTeamId
  Object.assign(s, { highSeedTeamId: user, lowSeedTeamId: other, highSeedWins: 3, lowSeedWins: 3 })
  s.games = Array.from({ length: 6 }, (_, i) => ({ gameId: `x-g${i + 1}`, gameNumber: i + 1, homeTeamId: [0, 1, 4].includes(i) ? user : other, awayTeamId: [0, 1, 4].includes(i) ? other : user, homeGoals: 2, awayGoals: i % 2, decidedBy: 'regulation', day: 1 })) as unknown as typeof s.games
  s.gameDays = s.games.concat(s.games[0]!).map(() => 1) // (game seven is the next night's)
  if (last) { po.rounds = [{ ...po.rounds[0]!, series: [s] }] } else po.rounds[0]!.series = po.rounds[0]!.series.filter((x) => x === s || (x.highSeedTeamId !== user && x.lowSeedTeamId !== user))
  return career
}

describe('after the last game of a series', () => {
  it('a simulated final is kept with everything its night needs, through a save, until it is seen', () => {
    const got = new Set<string>()
    let told = 0
    for (const seed of [5, 6, 7, 8]) {
      const career = gameSeven(seed, true)
      expect(career.getCupNight()).toBeNull()
      ;(career as unknown as Inner).playPlayoffDay(false)
      const night = Career.fromSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-12-27')))).getCupNight()!
      // the mail that opens after it is the one about the Cup, and it is in the inbox
      const mail = career.getInbox().items.find((n) => n.id === night.mail)!
      expect(mail.category).toBe('playoffs')
      // whoever the mail says had the Cup is who the scene shows with it
      const said = (id: string): string => night.game.playerNames[id]!, c0 = night.game.after!.cup!
      const lifted = /(\S+ \S+) (?:took the Cup|lifted it first)/.exec(mail.body)?.[1], given = /handed it to (.+?) next/.exec(mail.body)?.[1]
      if (lifted && c0.captain) expect(said(c0.captain.id)).toContain(lifted)
      if (given) { expect(given).toBe(said(c0.lap[0]!.id)); told++ } else if (lifted) told++
      const { game } = night, a = game.after!, cup = a.cup!
      got.add(cup.ours)
      expect(cup.ours === 'won').toBe(a.winner === 'home') // (he is at home tonight)
      // the clock is at the end, the score is the game's, and there is a goalie in each net
      const home = new Set<string>(game.homePlayerIds), goals = game.stream.filter((e) => e.type === 'goal'), last = game.stream.at(-1)!, ours = goals.filter((g) => home.has(g.scorer)).length
      expect(ours > goals.length - ours).toBe(a.winner === 'home')
      expect(last.type === 'frame' && home.has(last.homeGoalie!.player) && !home.has(last.awayGoalie!.player)).toBe(true)
      for (const side of ['home', 'away'] as const) {
        expect(a.dressed[side].length).toBeGreaterThanOrEqual(16)
        for (const id of a.dressed[side]) expect(home.has(id)).toBe(side === 'home')
      }
      // the Cup goes to men who played for the winner, the captain not among them, each once
      expect(cup.lap.length).toBe(6)
      expect(new Set(cup.lap.map((m) => m.id)).size).toBe(6)
      for (const m of cup.lap) { expect(a.dressed[a.winner]).toContain(m.id); expect(m.id).not.toBe(a.captains[a.winner]) }
      expect(night.context.players[cup.lap[0]!.id]).toBeDefined()
      career.markCupNightSeen()
      expect(career.getCupNight()).toBeNull()
    }
    expect([...got].length).toBeGreaterThan(0)
    expect(told).toBeGreaterThan(0)
  }, 240_000)

  it('an earlier round ends in a handshake and no Cup', () => {
    const career = gameSeven(9, false), watched = (career as unknown as Inner).playPlayoffDay(true)!
    expect(watched.after?.title).toMatch(/ win it 4\u20133$/)
    expect(watched.after?.cup).toBeUndefined()
    expect(career.getCupNight()).toBeNull()
  }, 240_000)

  it('banner night names the year the title was won, as the banner in the rafters does', () => {
    const data = generateLeague({ seed: 11 }), user = data.league.teams[0]!, career = new Career(data, 11, user)
    const inner = career as unknown as { year: number; recordsState: { seasons: Array<{ year: number; championTeamId?: string }> }; buildBroadcastContext(h: string, a: string, day: number, po: boolean): BroadcastContext | null }
    inner.recordsState.seasons.find((s) => s.year === inner.year - 1)!.championTeamId = user as string // (a new league has a past of its own)
    const card = inner.buildBroadcastContext(user as string, data.league.teams[1]! as string, 1, false)!.storylines.find((l) => l.kind === 'bannerNight')
    expect(card?.detail).toContain(`the ${inner.year} championship banner`)
  }, 120_000)
})
