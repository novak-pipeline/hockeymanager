/**
 * The international calendar inside a career: every event of a season is named
 * and played on its dates, the World Championship only takes players whose
 * clubs are out of the playoffs, invitations can be declined, selection-day
 * news stays inside its cap, and an older save (no named squads, records
 * without frozen squads) still loads and renders the Teams view.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { LeagueData } from '@data/generate'
import { asPlayerId, asTeamId, type IntlEventRecord, type Player } from '@domain'
import { Career } from './career'
import { intlCalendar } from '@engine/world/intlCalendar'
import { worldChampionshipAnswer } from '@engine/world/international'
import { SELECTION_MAX_ITEMS } from '@engine/world/intlNews'

/* eslint-disable @typescript-eslint/no-explicit-any */
const NATIONS = ['Canada', 'United States', 'Sweden', 'Finland', 'Russia', 'Czechia', 'Slovakia', 'Switzerland', 'Germany', 'Latvia']

/** A generated league spread over ten nations, plus a junior club of 26
 *  seventeen-year-olds per nation (the U18 / U20 pools). */
function worldData(seed: number): LeagueData {
  const data = generateLeague({ seed })
  let i = 0
  for (const p of data.players.values()) { p.nationality = NATIONS[i++ % NATIONS.length]; p.injuryStatus = null }
  const base = [...data.players.values()]
  const template = data.teams.get(data.league.teams[0]!)!
  NATIONS.forEach((nation, ni) => {
    const roster = Array.from({ length: 26 }, (_, k) => {
      const p: Player = structuredClone(base[(ni * 26 + k) % base.length]!)
      p.id = asPlayerId(`jr-${ni}-${k}`)
      p.name = `${nation.slice(0, 3)} Junior${k}`
      p.age = 17
      p.nationality = nation
      p.position = k < 3 ? 'G' : k < 10 ? 'D' : k % 2 ? 'C' : 'W'
      p.nhlDrafted = false
      data.players.set(p.id, p)
      return p.id
    })
    const tid = asTeamId(`jr-${ni}`)
    data.teams.set(tid, { ...structuredClone(template), id: tid, name: `${nation} Juniors`, abbreviation: `J${ni}`, roster })
  })
  return data
}

function worldCareer(seed: number): any {
  const data = worldData(seed)
  const c = new Career(data, seed, data.league.teams[0]!) as any
  // A world is loaded: the calendar runs (the stub league is never simulated here).
  c.data.league.competitions = [{ id: 'jr', name: 'Junior League', abbrev: 'JRL', nation: 'Canada', tier: 'background', standings: [], schedule: [], teamIds: NATIONS.map((_, ni) => asTeamId(`jr-${ni}`)) }]
  return c
}

describe('the international calendar in a career', () => {
  it('names and plays every event of the season on its dates, and the news stays capped', () => {
    const c = worldCareer(4242)
    const cal = intlCalendar(c.year)
    expect(cal.map((e) => e.kind)).toEqual(['worldJuniors', 'olympics', 'u18Worlds', 'worldChampionship', 'u18Summer'])
    for (const e of cal) {
      const before = c.newsCounter
      c.tickInternational(e.selectionDay)
      const named = c.intlNamed.find((n: any) => n.kind === e.kind)
      expect(named, `${e.kind} named on its selection day`).toBeTruthy()
      expect(c.newsCounter - before).toBeLessThanOrEqual(SELECTION_MAX_ITEMS)
      // Nothing is played before the opening day.
      c.tickInternational(e.startDay - 1)
      expect(c.worldHist().international.some((r: IntlEventRecord) => r.kind === e.kind)).toBe(false)
      c.tickInternational(e.startDay)
      expect(c.intlLive?.kind).toBe(e.kind)
      expect(c.intlNamed.some((n: any) => n.kind === e.kind)).toBe(false)
      c.tickInternational(e.finalDay)
      const rec: IntlEventRecord = c.worldHist().international.find((r: IntlEventRecord) => r.kind === e.kind)
      expect(rec, `${e.kind} played`).toBeTruthy()
      expect(rec.year).toBe(c.year)
      expect(rec.squads?.length).toBe(rec.rosters.length)
      // The squads as named are the squads that played (nobody was hurt between).
      expect(rec.rosters.map(([n]) => n).sort()).toEqual(named.rosters.map(([n]: [string]) => n).sort())
      // The champion's page has every game of it, ending with the final it won.
      const page = c.getNation(rec.gold)
      const r = page.results.find((x: any) => x.key === `${e.kind}-${c.year}`)
      expect(r).toMatchObject({ place: 1, medal: 'gold' })
      expect(r.games.at(-1)).toMatchObject({ stage: 'final', medal: true })
      expect(r.games.at(-1).gf).toBeGreaterThan(r.games.at(-1).ga)
      expect(page.teams.every((t: any) => t.players.length > 0)).toBe(true)
    }
    // The page and the International screen rank countries the same way.
    const intl = c.getInternational().nations
    expect(intl.length).toBeGreaterThan(5)
    for (const n of intl) expect(c.getNation(n.nation).rank).toBe(n.rank)
    // Youth events never take an NHL regular (the World Juniors may take a depth
    // teenager his club released); the U18s take undrafted kids of this draft
    // class and the next (the board's 'eligible' and 'radar' ages).
    const nhl = new Set<string>(c.data.league.teams.flatMap((t: any) => c.data.teams.get(t).roster))
    const released = c.wjNhlReleases()
    for (const r of c.worldHist().international as IntlEventRecord[]) {
      if (r.kind === 'worldJuniors' || r.kind === 'u18Worlds' || r.kind === 'u18Summer') {
        for (const [, ids] of r.rosters) for (const id of ids) {
          if (r.kind === 'worldJuniors') expect(!nhl.has(id) || released.has(id)).toBe(true)
          else expect(nhl.has(id)).toBe(false)
          if (r.kind !== 'worldJuniors') { expect(c.data.players.get(id).age).toBeLessThanOrEqual(18); expect(c.data.players.get(id).nhlDrafted).toBeFalsy() }
        }
      }
    }
    const wh = c.getWorldHistory()
    expect(wh.calendar.filter((r: any) => r.status === 'done').length).toBe(5)
    expect(wh.international[0].teams.length).toBeGreaterThan(0)
  })

  it('World Championship: no player from a club still in the playoffs', () => {
    const c = worldCareer(77)
    c.enterPlayoffs()
    const po = c.playoffs
    // One series is over: its loser is out, everyone else in the bracket plays on.
    const s = po.rounds[0].series[0]
    s.status = 'finished'
    s.winnerTeamId = s.highSeedTeamId
    const alive = new Set<string>()
    for (const x of po.rounds[0].series) { alive.add(x.highSeedTeamId); alive.add(x.lowSeedTeamId) }
    alive.delete(s.lowSeedTeamId)
    const alivePlayers = new Set<string>([...alive].flatMap((t) => c.data.teams.get(t).roster))
    const pool: Player[] = c.intlPool('worldChampionship')
    expect(pool.length).toBeGreaterThan(0)
    for (const p of pool) expect(alivePlayers.has(p.id as string)).toBe(false)
    // The eliminated club's adults are available.
    const loser = c.data.teams.get(s.lowSeedTeamId).roster.filter((id: string) => c.data.players.get(id).age >= 18)
    expect(loser.every((id: string) => pool.some((p) => p.id === id))).toBe(true)

    const wc = intlCalendar(c.year).find((e) => e.kind === 'worldChampionship')!
    c.nameIntlSquads(wc, wc.selectionDay)
    const named = c.intlNamed.find((n: any) => n.kind === 'worldChampionship')
    if (named) for (const [, ids] of named.rosters) for (const id of ids) expect(alivePlayers.has(id)).toBe(false)

    // Bracket over before the selection: the final four are still "playing" in May.
    po.championTeamId = po.rounds[po.rounds.length - 1].series[0]?.highSeedTeamId ?? s.highSeedTeamId
    c.phase = 'offseason'
    const busy: Set<string> = c.intlBusyClubs()
    const lateRounds = po.rounds.slice(-2).flatMap((r: any) => r.series.flatMap((x: any) => [x.highSeedTeamId, x.lowSeedTeamId]))
    expect([...busy].sort()).toEqual([...new Set(lateRounds)].sort())
  })

  it('invitations can be declined — deterministically, for real reasons', () => {
    const c = worldCareer(91)
    const adults: Player[] = [...c.data.players.values()].filter((p: Player) => p.age >= 18).slice(0, 400)
    const ask = (p: Player, contractYear: boolean): string | null => worldChampionshipAnswer(p, { seed: 5, contractYear, nhl: true })
    // Same player, same seed → same answer.
    for (const p of adults.slice(0, 50)) expect(ask(p, false)).toBe(ask(p, false))
    // Still hurt → declines as injured.
    const hurt = structuredClone(adults[0]!)
    hurt.injuryStatus = { kind: 'upperBody', gamesRemaining: 5, description: 'upper body' } as any
    expect(ask(hurt, false)).toBe('injury')
    // A 35-year-old in a contract year says no far more often than a 24-year-old.
    const rate = (age: number, contractYear: boolean): number => {
      let no = 0
      for (const p of adults) { const q = { ...p, age, fatigue: 0 }; if (ask(q, contractYear)) no++ }
      return no / adults.length
    }
    expect(rate(35, true)).toBeGreaterThan(rate(24, false) + 0.3)
    expect(rate(24, false)).toBeLessThan(0.15)
    // In the career the decliners are recorded with reasons and never on a roster.
    c.data.players.forEach((p: Player) => { if (p.age >= 18) p.fatigue = 70 })
    const wc = intlCalendar(c.year).find((e) => e.kind === 'worldChampionship')!
    c.nameIntlSquads(wc, wc.selectionDay)
    const named = c.intlNamed.find((n: any) => n.kind === 'worldChampionship')
    expect(named.declined.length).toBeGreaterThan(0)
    const onRoster = new Set(named.rosters.flatMap(([, ids]: [string, string[]]) => ids))
    for (const d of named.declined) {
      expect(onRoster.has(d.playerId)).toBe(false)
      expect(['injury', 'fatigue', 'veteran', 'contract', 'personal']).toContain(d.reason)
    }
  })

  it('an old save loads: no named squads, a record without frozen squads still shows its teams', () => {
    const c = worldCareer(5150)
    // A record as the old code wrote it: rosters only.
    const ids = [...c.data.players.values()].filter((p: Player) => p.age >= 18).slice(0, 40).map((p: Player) => p.id as string)
    c.worldHist().international.push({
      kind: 'worldJuniors', year: c.year - 1, name: 'World Juniors', gold: 'Canada', silver: 'Sweden', bronze: null,
      standings: ['Canada', 'Sweden'], finalScore: '3–2', finalLine: 'Canada 3–2 Sweden', mvp: null, topScorer: null, bestGoalie: null,
      allStars: [], leaders: [], rosters: [['Canada', ids.slice(0, 20)], ['Sweden', ids.slice(20)]],
    } satisfies IntlEventRecord)
    const snap = c.exportSnapshot('old', '2026-01-01T00:00:00.000Z')
    delete snap.intlNamed
    const loaded = Career.fromSnapshot(JSON.parse(JSON.stringify(snap))) as any
    expect(loaded.intlNamed).toEqual([])
    const wh = loaded.getWorldHistory()
    const old = wh.international.find((e: any) => e.year === c.year - 1)
    expect(old.teams.map((t: any) => t.nation)).toEqual(['Canada', 'Sweden'])
    expect(old.teams[0].players[0].name).toBe(c.data.players.get(ids[0]).name)
    expect(wh.calendar.length).toBeGreaterThan(0)

    // A save taken between selection day and the opening carries the squads.
    const wjc = intlCalendar(loaded.year)[0]!
    loaded.tickInternational(wjc.selectionDay)
    const mid = Career.fromSnapshot(JSON.parse(JSON.stringify(loaded.exportSnapshot('mid', '2026-12-20T00:00:00.000Z')))) as any
    expect(mid.intlNamed.map((n: any) => n.kind)).toEqual(['worldJuniors'])
    expect(mid.getWorldHistory().upcoming[0].teams.length).toBe(mid.intlNamed[0].rosters.length)
  })
})
