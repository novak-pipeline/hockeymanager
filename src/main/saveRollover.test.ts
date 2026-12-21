/**
 * An old save carried across a summer rollover on this build (docs/YEARLY-UPDATES.md §3, §4 item 5): the riskiest
 * moment for a save is the first summer after an update. The summer fixture (saved in June 2026, before this
 * build's rules) is played by the autopilot to opening night of 2026-27 and on for ten days. Checks: no error, the
 * season label and schedule moved on a year, every club's ceiling took this edition's rollover (rolloverCap), every
 * club still ices a legal roster that fits under it, and no player is left on two clubs or on none.
 *
 * The mid-season fixtures need a whole season simmed first; that runs on demand with SAVE_ROLLOVER_ALL=1.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { Career } from '../engine/career/career'
import { validateSnapshot } from '../engine/career/serialize'
import { runAutopilot } from '../engine/career/autopilot/autopilot'
import { managedSeasonLabel, seasonLabel } from '../engine/shared/seasonLabel'
import { editionMinSalary, gamesForSeason, rolloverCap, termLimitsFor } from '../data/leagueRules'
import { leagueMinSalary, MAX_ROSTER_SIZE, maxTermFreeAgent, maxTermOwnClub, onNhlPay } from '../engine/league/contracts'

const FIXTURES = join(__dirname, '__fixtures__', 'old-saves')
const all = readdirSync(FIXTURES).filter((f) => f.endsWith('.json.gz')).sort()
const summer = all.filter((f) => f.includes('offseason'))
const picked = process.env.SAVE_ROLLOVER_ALL ? all : summer

interface SavedTeam { finances: { salaryCap: number }; roster: string[] }

describe('an old save crosses a summer rollover on this build', () => {
  for (const f of picked) {
    it(`${f}: plays into the next season with sane caps, rosters and label`, () => {
      const snap = validateSnapshot(JSON.parse(gunzipSync(readFileSync(join(FIXTURES, f))).toString('utf8')))
      const savedCaps = new Map(snap.leagueData.teams.map(([id, t]) => [id, (t as SavedTeam).finances.salaryCap]))
      const savedPlayers = new Map(snap.leagueData.players as Array<[string, { contract: { salary: number } }]>)
      const savedShare = new Map(snap.leagueData.teams.map(([id, t]) => {
        const team = t as SavedTeam
        return [id, team.roster.reduce((s, pid) => s + (savedPlayers.get(pid)?.contract.salary ?? 0), 0) / team.finances.salaryCap]
      }))
      const career = Career.fromSnapshot(snap)
      const startYear = career.year
      // One rollover: the autopilot plays the GM's part (signings, the draft, camp) until the year moves on.
      const trace = runAutopilot(career, { seasons: 1, source: f })
      expect(trace.summary.critical, JSON.stringify(trace.issues.filter((i) => i.severity === 'critical').slice(0, 3))).toBe(0)
      expect(career.year).toBe(startYear + 1)
      // Opening night: nobody is paid under the minimum he signed under. (A later call-up is lifted the next morning.)
      const opening = career.data.league.teams.flatMap((t) => career.data.teams.get(t)!.roster).map((id) => career.data.players.get(id)!)
      expect(opening.filter((p) => !onNhlPay(p)).map((p) => `${p.name} ${p.contract.salary}`)).toEqual([])
      career.advance(10)
      expect(career.seasonPhase).toBe('regularSeason')
      expect(managedSeasonLabel(career.year, career.seasonPhase)).toBe(seasonLabel(startYear + 1))
      expect(new Set(career.data.league.schedule.map((g) => g.season))).toEqual(new Set([startYear + 1]))
      // The new season plays the edition's length for it: the June 2026 fixture finished 2025-26 on 82 games and
      // opens 2026-27 on 84 (42 home, 42 away), as a career started on this build would.
      const perClub = new Map<string, { games: number; home: number }>()
      for (const g of career.data.league.schedule) {
        for (const t of [g.homeTeamId, g.awayTeamId] as string[]) {
          const e = perClub.get(t) ?? { games: 0, home: 0 }
          e.games++
          if (t === g.homeTeamId) e.home++
          perClub.set(t, e)
        }
      }
      expect(perClub.size).toBe(career.data.league.teams.length)
      if (career.data.league.teams.length === 32 && career.data.league.gamesPerSeason === undefined) {
        for (const [t, e] of perClub) {
          expect(e.games, t).toBe(gamesForSeason(startYear + 1))
          expect(e.home, t).toBe(gamesForSeason(startYear + 1) / 2)
        }
      }

      // The contract rules are the new season's; deals signed before them stay as signed (docs/YEARLY-UPDATES.md).
      expect(leagueMinSalary()).toBe(editionMinSalary(startYear + 1))
      expect({ ownClub: maxTermOwnClub(), freeAgent: maxTermFreeAgent() }).toEqual(termLimitsFor(startYear + 1))
      const owner = new Map<string, string>()
      for (const tid of career.data.league.teams) {
        const t = career.data.teams.get(tid)!
        // The ceiling took exactly one rollover under this build's rules.
        expect(t.finances.salaryCap, `${t.abbreviation} cap`).toBe(rolloverCap(savedCaps.get(tid as string)!, startYear + 1))
        const roster = t.roster.map((id) => career.data.players.get(id))
        expect(roster.every((p) => p !== undefined), `${t.abbreviation} roster ids`).toBe(true)
        expect(roster.length, `${t.abbreviation} roster size`).toBeGreaterThanOrEqual(18)
        expect(roster.length, `${t.abbreviation} roster size`).toBeLessThanOrEqual(MAX_ROSTER_SIZE)
        expect(roster.filter((p) => p!.position === 'G').length, `${t.abbreviation} goalies`).toBeGreaterThanOrEqual(2)
        const payroll = roster.reduce((s, p) => s + p!.contract.salary, 0)
        // Under the ceiling (with the NHL's in-season 10% overage, as the engine allows for injuries) and no club
        // emptied by the summer: above half the ceiling, or (a save from before the #176 payroll fix, whose clubs
        // ran 20-55% of the cap) no worse than 70% of the share it was saved with.
        const share = payroll / t.finances.salaryCap
        expect(share, `${t.abbreviation} payroll share`).toBeLessThanOrEqual(1.1)
        expect(share, `${t.abbreviation} payroll share`).toBeGreaterThan(Math.min(0.5, 0.7 * savedShare.get(tid as string)!))
        for (const p of roster) {
          expect(owner.get(p!.id as string), `${p!.name} on two clubs`).toBeUndefined()
          owner.set(p!.id as string, tid as string)
          expect(p!.retiredYear, `${p!.name} retired but rostered`).toBeUndefined()
        }
      }
      // It saves again under this build, stamped with it.
      const again = career.exportSnapshot('after rollover', '2026-12-20T00:00:00.000Z')
      expect(validateSnapshot(JSON.parse(JSON.stringify(again))).year).toBe(startYear + 1)
    }, 1_800_000)
  }
})
