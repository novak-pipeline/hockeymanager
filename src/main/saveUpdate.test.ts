/**
 * What an update may change in a running career (docs/YEARLY-UPDATES.md §3). A save from an older build, opened by
 * this one, keeps its own league: the same clubs, the same season and day, every club's salary ceiling and the
 * wage-index base it was built on. A new rules edition (src/data/leagueRules.ts) reaches new careers; it never
 * rewrites a running cap.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { Career } from '../engine/career/career'
import { validateSnapshot } from '../engine/career/serialize'

const FIXTURES = join(__dirname, '__fixtures__', 'old-saves')
const fixtures = readdirSync(FIXTURES).filter((f) => f.endsWith('.json.gz')).sort()

interface SavedTeam { finances: { salaryCap: number } }
interface SavedGame { homeTeamId: string; awayTeamId: string; day: number }

/** Games per club in a saved schedule. */
function perClub(schedule: SavedGame[]): Map<string, number> {
  const n = new Map<string, number>()
  for (const g of schedule) for (const t of [g.homeTeamId, g.awayTeamId]) n.set(t, (n.get(t) ?? 0) + 1)
  return n
}

describe('an update keeps a running career\'s league', () => {
  for (const f of fixtures) {
    it(`${f}: same clubs, season, day and ceilings after loading on this build`, () => {
      const snap = validateSnapshot(JSON.parse(gunzipSync(readFileSync(join(FIXTURES, f))).toString('utf8')))
      const savedCaps = new Map(snap.leagueData.teams.map(([id, t]) => [id, (t as SavedTeam).finances.salaryCap]))
      const savedBase = (snap.leagueData.league as { economy?: { baseCap?: number } }).economy?.baseCap
      const again = Career.fromSnapshot(snap).exportSnapshot('reloaded', '2026-12-20T00:00:00.000Z')
      expect(again.year).toBe(snap.year)
      expect(again.currentDay).toBe(snap.currentDay)
      expect(again.phase).toBe(snap.phase)
      expect(again.userTeamId).toBe(snap.userTeamId)
      const caps = new Map(again.leagueData.teams.map(([id, t]) => [id, (t as SavedTeam).finances.salaryCap]))
      expect([...caps.keys()].sort()).toEqual([...savedCaps.keys()].sort())
      for (const [id, cap] of savedCaps) expect(caps.get(id), id).toBe(cap)
      const base = (again.leagueData.league as { economy?: { baseCap?: number } }).economy?.baseCap
      // Saves from before the wage index have no base; the loader may add one, and it must be the save's own ceiling.
      if (savedBase !== undefined) expect(base).toBe(savedBase)
      else if (base !== undefined) expect(base).toBe(savedCaps.get(snap.userTeamId))
      // The season it is in keeps its own schedule: a save made on 82 games finishes 82, even on a build whose rules
      // edition plays 84 from 2026-27 (the new length arrives with the next rollover's schedule).
      const savedSchedule = (snap.leagueData.league as { schedule: SavedGame[] }).schedule
      const schedule = (again.leagueData.league as { schedule: SavedGame[] }).schedule
      expect(schedule.length).toBe(savedSchedule.length)
      expect(perClub(schedule)).toEqual(perClub(savedSchedule))
    }, 120_000)
  }
})
