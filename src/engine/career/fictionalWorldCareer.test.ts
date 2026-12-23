/**
 * The fictional career that ships, played from opening night to the entry draft: its junior,
 * college and European leagues feed scouting, World Juniors, In the system and the draft.
 */
import { describe, expect, it } from 'vitest'
import { asTeamId, type Player } from '@domain'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { generateLeague } from '@data/generate'
import { eyesOn, knowledgeOf } from '@engine/league/scouting'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
const REAL = /\b(OHL|WHL|QMJHL|USHL|NAHL|NCAA|KHL|SHL|MHL|ECHL|Memorial Cup|Gagarin|Frozen Four)\b/

describe('a new fictional career', () => {
  it('has kids to watch from October, a World Juniors, and a real class on draft day', () => {
    const c = new Career(generateFictionalWorld({ seed: 77 }), 77, asTeamId('t3')) as any
    const men = (id: string): Player => c.data.players.get(id)

    expect(c.getCompetitions().competitions.length).toBeGreaterThanOrEqual(18)
    // Nobody has been scouted yet: a new GM starts in the fog.
    const pool = [...(c.allDraftProspectIds() as Set<string>)]
    expect(pool.length).toBeGreaterThan(1000)
    expect(pool.filter((id) => knowledgeOf(c.scouting, id) >= 40)).toHaveLength(0)
    // Every club holds picks playing elsewhere; ours are In the system.
    expect([...c.data.players.values()].filter((p: Player) => p.rightsTeamId === 't3').length).toBeGreaterThanOrEqual(4)

    while (c.currentDay < 25) c.step()
    const seen = pool.filter((id) => knowledgeOf(c.scouting, id) >= 20)
    expect(seen.length).toBeGreaterThan(100)
    // Watched, not solved: nobody's file is full three weeks in.
    expect(pool.filter((id) => knowledgeOf(c.scouting, id) >= 80)).toHaveLength(0)

    // Our two cross-checkers have already given some kids a second opinion.
    expect(pool.filter((id) => eyesOn(c.scouting, id).length >= 2).length).toBeGreaterThan(30)

    let guard = 0
    while (!(c.offseason?.stage === 'draft' || c.draftPending()) && guard++ < 500) c.step()
    const history = c.data.league.worldHistory
    const wjc = history.international.find((e: any) => /World Juniors/i.test(e.name))
    expect(wjc.rosters.length).toBeGreaterThanOrEqual(8)
    for (const comp of c.data.league.competitions) expect(history.seasons.some((s: any) => s.competitionId === comp.id && s.championTeamId), comp.abbrev).toBe(true)
    expect(history.seasons.some((s: any) => s.trophy === 'Maple Shield')).toBe(true)

    const cls = c.data.league.draftClasses.at(-1)
    expect(cls.prospects.length).toBeGreaterThanOrEqual(224)
    const homes = c.worldClubInfoByPid() as Map<string, { leagueAbbr: string }>
    // The class is kids who played somewhere this winter, none made up in June.
    for (const p of cls.prospects.slice(0, 224)) {
      expect(homes.has(p.playerId)).toBe(true)
      expect(men(p.playerId).nhlDrafted ?? false).toBe(false)
    }
    const top = cls.prospects.slice(0, 100).map((p: any) => p.playerId as string)
    expect(top.filter((id: string) => knowledgeOf(c.scouting, id) >= 40).length).toBeGreaterThan(20)
    // More than one of our men has been to see some of the names that matter, so the room can split.
    expect(top.filter((id: string) => eyesOn(c.scouting, id).length >= 2).length).toBeGreaterThan(5)

    for (const n of c.news ?? []) expect(`${n.headline} ${n.body}`).not.toMatch(REAL)
  }, 600_000)

  it('saves and loads with its leagues, and a save made before them keeps working without', () => {
    const world = new Career(generateFictionalWorld({ seed: 78 }), 78, asTeamId('t3')) as any
    for (let i = 0; i < 3; i++) world.step()
    const back = Career.fromSnapshot(JSON.parse(JSON.stringify(world.exportSnapshot('w', '2026-01-01T00:00:00.000Z')))) as any
    expect(back.data.league.competitions.length).toBe(world.data.league.competitions.length)
    expect(back.data.players.size).toBe(world.data.players.size)
    back.step()

    const old = new Career(generateLeague({ seed: 78 }), 78, asTeamId('t3')) as any
    old.step()
    const loaded = Career.fromSnapshot(JSON.parse(JSON.stringify(old.exportSnapshot('o', '2026-01-01T00:00:00.000Z')))) as any
    expect(loaded.data.league.competitions).toBeUndefined()
    const day = loaded.currentDay
    for (let i = 0; i < 5; i++) loaded.step()
    expect(loaded.currentDay).toBeGreaterThan(day)
    expect(loaded.data.league.competitions).toBeUndefined()
    expect(loaded.getCompetitions().competitions).toHaveLength(0)
  }, 300_000)
})
