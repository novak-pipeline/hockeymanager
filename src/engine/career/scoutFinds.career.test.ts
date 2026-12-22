/**
 * Scout credit for finds, wired into a real career: a filed report credits the
 * scout, the record shows on his profile and the kid's, the save carries it,
 * and an old save with no history shows none (never invented).
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player } from '@domain'
import { possessive } from '@engine/story/prose'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */

const SEED = 5151

describe('scout credit in a career', () => {
  let career: any
  let scoutId: string
  let scoutName: string
  let kid: Player
  beforeAll(() => {
    const data = generateLeague({ seed: SEED })
    career = new Career(data, SEED, data.league.teams[0]!)
    const m = career.userScoutStaff()[0]
    scoutId = m.id
    scoutName = m.name
    // A junior kid nobody holds: undrafted, on no pro roster.
    kid = [...career.data.players.values()].find((p: Player) => p.age <= 19 && p.position !== 'G')
    for (const t of career.data.teams.values()) t.roster = t.roster.filter((id: string) => id !== kid.id)
    delete kid.draftOverall; delete kid.draftYear; delete kid.rightsTeamId; kid.nhlDrafted = false
    expect(kid).toBeDefined()
  }, 120_000)

  it('starts with nothing on file, and says so', () => {
    expect(career.scoutCredits).toEqual([])
    expect(career.getScoutProfile(scoutId).credit.line).toBe('No finds on file yet.')
    expect(career.getPlayer(kid.id).foundBy).toBeUndefined()
  })

  it('the first report filed on an undrafted kid credits the scout who filed it, once', () => {
    career.creditFind({ playerId: kid.id, scoutId, scoutName, foundDate: '2026-11-04', reason: 'x', grade: 'A' })
    career.creditFind({ playerId: kid.id, scoutId: 'someone-else', scoutName: 'Someone', foundDate: '2026-12-01', reason: 'x', grade: 'B' })
    const e = career.scoutCredits.find((x: any) => x.playerId === kid.id)
    expect(e.found).toMatchObject({ scoutId, name: scoutName, date: '2026-11-04', grade: 'A' })
    const prof = career.getScoutProfile(scoutId)
    expect(prof.credit.rows).toHaveLength(1)
    expect(prof.credit.rows[0]).toMatchObject({ playerId: kid.id, verdict: 'pending', verdictLabel: 'Too early', partLine: 'Found him, Nov 2026 (graded A)' })
    expect(career.getPlayer(kid.id).foundBy).toEqual({ scoutId, name: scoutName, when: 'Nov 2026', onStaff: true })
  })

  it('a drafted pro is not a find', () => {
    const pro = [...career.data.players.values()].find((p: Player) => p.age >= 24)
    career.creditFind({ playerId: pro.id, scoutId, scoutName, foundDate: '2026-11-04', reason: 'x', grade: 'A' })
    expect(career.scoutCredits.some((x: any) => x.playerId === pro.id)).toBe(false)
  })

  it('judges him once he has played: 150 league games in a top-six slot is a top find', () => {
    const team = career.data.teams.get(career.data.league.teams[5])
    kid.draftYear = 2027; kid.draftRound = 5; kid.draftOverall = 140; kid.draftClub = team.name
    kid.age = 22
    const blank = { goals: 0, assists: 0, shots: 0 }
    kid.stats.push({ season: career.year - 1, teamId: team.id, gamesPlayed: 160, ev: { ...blank }, pp: { ...blank }, pk: { ...blank }, plusMinus: 0, penaltyMinutes: 0, saves: 0, shotsAgainst: 0, goalsAgainst: 0, shutouts: 0 } as any)
    for (const t of career.data.teams.values()) t.roster = t.roster.filter((id: string) => id !== kid.id)
    team.roster.push(kid.id)
    team.lines.forwards[0][0] = kid.id
    career.kidFactsMemo = null
    const prof = career.getScoutProfile(scoutId)
    const row = prof.credit.rows.find((r: any) => r.playerId === kid.id)
    expect(row.verdict).toBe('topFind')
    expect(row.nowLine).toBe(`160 games in the league; plays in ${possessive(team.name)} top six`)
    expect(prof.credit.line).toBe('1 find, 0 misses in 1 draft. He became a top player.')
    const staffRow = career.getTeamStaffView().scouts.find((s: any) => s.id === scoutId)
    expect(staffRow.findsLine).toBe(prof.credit.line)
    const card = career.getScouting().scouts.find((s: any) => s.scoutId === scoutId)
    expect(card.findsLine).toBe(prof.credit.line)
  })

  it('the save carries the file; an old save without it loads with none', () => {
    const snap = career.exportSnapshot('t', '2026-12-22T00:00:00.000Z')
    expect(snap.scoutCredits).toHaveLength(1)
    const back: any = Career.fromSnapshot(JSON.parse(JSON.stringify(snap)))
    expect(back.getPlayer(kid.id).foundBy?.name).toBe(scoutName)
    const old = JSON.parse(JSON.stringify(snap))
    delete old.scoutCredits
    const legacy: any = Career.fromSnapshot(old)
    expect(legacy.scoutCredits).toEqual([])
    expect(legacy.getPlayer(kid.id).foundBy).toBeUndefined()
    expect(legacy.getScoutProfile(scoutId).credit.rows).toEqual([])
  })
})
