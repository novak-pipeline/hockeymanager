/**
 * The Hart is value above replacement on one scale (WORK-QUEUE S, 2026-12-22):
 * a good goalie year (.922 in a .905 league) is not an MVP year; a big-points
 * forward normally wins; a goalie wins only with a season for the ages.
 */
import { describe, expect, it } from 'vitest'
import { hartRanking, legacyHartWinner, pickSeasonAwards, type AwardLine } from './awardScoring'

const sk = (id: string, position: AwardLine['position'], goals: number, assists: number, teamPoints = 100, gp = 82): AwardLine =>
  ({ id, position, gp, goals, assists, saves: 0, shotsAgainst: 0, teamPoints, rookie: false })
const g = (id: string, sv: number, shots: number, teamPoints = 100, gp = 62): AwardLine =>
  ({ id, position: 'G', gp, goals: 0, assists: 0, saves: Math.round(sv * shots), shotsAgainst: shots, teamPoints, rookie: false })

/** A league: 14 starters around .905, a spread of skaters. */
function league(extra: AwardLine[]): AwardLine[] {
  const lines: AwardLine[] = []
  for (let i = 0; i < 14; i++) lines.push(g(`g${i}`, 0.9 + (i % 5) * 0.0025, 1700, 70 + i))
  for (let i = 0; i < 60; i++) lines.push(sk(`f${i}`, i % 3 === 0 ? 'D' : 'C', 10 + (i % 25), 15 + (i % 30), 70 + (i % 40)))
  return [...lines, ...extra]
}

describe('Hart scoring', () => {
  it('a .922 is never an MVP season, however the league saved', () => {
    const lines = league([g('gib', 0.922, 1900, 112), sk('mid', 'C', 25, 35, 80)])
    expect(hartRanking(lines, 10).some((r) => r.id === 'gib')).toBe(false)
  })

  it('a .925 goalie does not beat a 100-point forward (the legacy scoring handed him the Hart)', () => {
    const lines = league([g('wall', 0.925, 1900, 110), sk('mcd', 'C', 45, 60, 105)])
    expect(legacyHartWinner(lines)).toBe('wall')
    expect(pickSeasonAwards(lines).find((w) => w.award === 'Most Valuable Player')!.id).toBe('mcd')
  })

  it('a goalie only in an elite season: below the elite margin he is not a candidate at all', () => {
    const lines = league([g('good', 0.914, 1900, 115), sk('top', 'C', 30, 45, 90)])
    expect(hartRanking(lines, 10).some((r) => r.id === 'good')).toBe(false)
  })

  it('a historic goalie season can still win when no skater runs away with it', () => {
    const lines = league([g('hasek', 0.94, 2000, 105), sk('top', 'C', 33, 47, 95)])
    expect(pickSeasonAwards(lines).find((w) => w.award === 'Most Valuable Player')!.id).toBe('hasek')
  })

  it('a forward outscores a defenceman with the same points (replacement level differs, but goals count more)', () => {
    const lines = league([sk('fwd', 'C', 45, 50, 100), sk('dman', 'D', 20, 75, 100)])
    expect(hartRanking(lines, 1)[0]!.id).toBe('fwd')
  })

  it('a part-season skater does not win on a hot half', () => {
    const lines = league([sk('half', 'C', 40, 40, 110, 35), sk('full', 'C', 38, 50, 100)])
    expect(hartRanking(lines, 1)[0]!.id).toBe('full')
  })

  it('the other trophies keep their rules (Vezina among starters, Norris a defenceman)', () => {
    const lines = league([g('backup', 0.95, 500, 100, 20), g('vez', 0.93, 1800, 100)])
    const w = new Map(pickSeasonAwards(lines).map((x) => [x.award, x.id]))
    expect(w.get('Best Goaltender')).toBe('vez')
    const nor = lines.find((l) => l.id === w.get('Best Defenseman'))!
    expect(nor.position).toBe('D')
  })
})
