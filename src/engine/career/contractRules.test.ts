/**
 * Contract rules by season in a running career (docs/YEARLY-UPDATES.md): which minimum and which terms a signing
 * falls under, the note that says so, deals signed before the change, mods with their own rules, and saves from
 * before the rules were by season.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import type { Player } from '@domain'
import { generateLeague, type LeagueData } from '@data/generate'
import { leagueMinSalary, maxTermFreeAgent, maxTermOwnClub, nhlCapHit, onNhlPay, onNhlSideOfDeal } from '@engine/league/contracts'
import { Career } from './career'
import { validateSnapshot } from './serialize'
import { runAutopilot } from './autopilot/autopilot'

/* eslint-disable @typescript-eslint/no-explicit-any */
const rules = (): number[] => [leagueMinSalary(), maxTermOwnClub(), maxTermFreeAgent()]
const mails = (c: Career): Array<{ headline: string; body: string }> =>
  c.getInbox().items.filter((n) => /contract rules|League minimum goes/.test(n.headline))

function career(edit?: (d: LeagueData) => void, seed = 11): Career {
  const data = generateLeague({ seed })
  edit?.(data)
  return new Career(data, seed, data.league.teams[0]!)
}
const setCap = (d: LeagueData, cap: number): void => { for (const t of d.teams.values()) t.finances.salaryCap = cap }
const menOf = (c: Career): Player[] => (c as any).userTeam.roster.map((id: any) => c.data.players.get(id)!)

/** Through the summer to opening night of the next season. */
function toNextSeason(c: Career): void {
  const from = c.year
  runAutopilot(c, { seasons: 1, source: 'contractRules' })
  expect(c.year).toBe(from + 1)
}

describe('which rules a signing falls under', () => {
  it('2025-26: $775,000, eight years for your own man, seven for anyone else', () => {
    career()
    expect(rules()).toEqual([775_000, 8, 7])
  })

  it('the summer of 2026 pays the new minimum on the old terms; the new season brings seven and six', () => {
    const c = career()
    c.startAtOffseason()
    expect(rules()).toEqual([850_000, 8, 7])
    toNextSeason(c)
    expect(rules()).toEqual([850_000, 7, 6])
    // Nobody in the league is paid under the minimum he signed under, and some old $775,000 deals run on.
    const rostered = c.data.league.teams.flatMap((t) => c.data.teams.get(t)!.roster).map((id) => c.data.players.get(id)!)
    expect(rostered.filter((p) => !onNhlPay(p)).map((p) => `${p.name} ${p.contract.salary}`)).toEqual([])
    expect(rostered.some((p) => p.contract.salary < 850_000)).toBe(true)
    // Told once, in plain figures.
    const told = mails(c)
    expect(told).toHaveLength(1)
    expect(told[0]!.headline).toBe('New contract rules for 2026-27')
    for (const s of ['$850,000', '$775,000', '7 years', '8 and 7', 'stay as they are']) expect(told[0]!.body).toContain(s)
    expect(told[0]!.body).not.toMatch(/[{}]|undefined|NaN/)
  }, 600_000)

  it('an extension signed in 2025-26 starts in 2026-27, so it pays that season\'s minimum', () => {
    const c = career() as any
    expect(c.minimumFor('extension')).toBe(850_000)
    expect(c.minimumFor('resign')).toBe(775_000)
  })

  it('a free agent offer and an offer sheet are held to the same limits', () => {
    const c = career()
    c.startAtOffseason()
    const x = c as any
    expect(x.marketTermBreach(7)).toBeNull()
    expect(x.marketTermBreach(8)).toBe("A free-agent deal runs 1–7 years. Only a player's own club can offer the 8th.")
    expect(x.ownTermBreach(8)).toBeNull()
    expect(x.ownTermBreach(9)).toContain('1–8 years')
    expect(x.minimumBreach(849_999)).toBe('The league minimum is $850,000.')
    expect(x.minimumBreach(850_000)).toBeNull()
    const fa = [...c.data.players.values()].find((p) => p.age >= 29 && !x.userTeam.roster.includes(p.id))!
    x.faPool.push(fa.id)
    x.offseason.stage = 'freeAgency'
    expect(c.submitFaOffer(fa.id as string, 5_000_000, 8).message).toContain('1–7 years')
    expect(c.submitFaOffer(fa.id as string, 700_000, 2).message).toContain('$850,000')
  })
})

describe('contracts already signed stay as signed', () => {
  it('a $775,000 deal is still an NHL deal at $775,000 after the minimum goes up', () => {
    const c = career()
    const p = menOf(c).find((q) => !q.contract.entryLevel)!
    p.contract = { ...p.contract, salary: 775_000, yearsRemaining: 3, twoWay: false }
    c.startAtOffseason()
    expect(leagueMinSalary()).toBe(850_000)
    expect(p.contract.signedMinimum).toBe(775_000)
    expect(onNhlSideOfDeal(p)).toBe(false)
    expect(p.contract.salary).toBe(775_000)
    expect(nhlCapHit(p)).toBe(775_000)
  })

  it('farm pay is not one of them: a man called up from it gets the new minimum', () => {
    const c = career()
    const p = menOf(c).find((q) => !q.contract.entryLevel)!
    p.contract = { ...p.contract, salary: 120_000, yearsRemaining: 2, twoWay: true }
    c.startAtOffseason()
    expect(p.contract.signedMinimum).toBeUndefined()
    expect(nhlCapHit(p)).toBe(850_000)
  })
})

describe('mods', () => {
  it('a ceiling of its own keeps its own minimum and 8 and 7, and nobody is mailed', () => {
    const c = career((d) => setCap(d, 60_000_000))
    const opening = leagueMinSalary()
    expect(rules().slice(1)).toEqual([8, 7])
    toNextSeason(c)
    expect(rules().slice(1)).toEqual([8, 7])
    expect(leagueMinSalary()).toBeGreaterThanOrEqual(opening)
    expect(leagueMinSalary()).not.toBe(850_000)
    expect(mails(c)).toHaveLength(0)
  }, 600_000)

  it('its own minimum and terms win, season after season', () => {
    const c = career((d) => { d.league.ownContractRules = { minSalary: 1_200_000, maxTermOwnClub: 5, maxTermFreeAgent: 4 } })
    const start = leagueMinSalary()
    expect(rules().slice(1)).toEqual([5, 4])
    toNextSeason(c)
    expect(rules().slice(1)).toEqual([5, 4])
    expect(leagueMinSalary()).toBeGreaterThanOrEqual(start)
    expect(mails(c)).toHaveLength(0)
  }, 600_000)
})

describe('a save from before the rules were by season', () => {
  const load = (f: string): Career => Career.fromSnapshot(validateSnapshot(JSON.parse(
    gunzipSync(readFileSync(join(__dirname, '../../main/__fixtures__/old-saves', f))).toString('utf8'))))

  for (const f of ['2026-06-19-76e4bbbf.json.gz', '2026-12-13-c5021730.json.gz']) {
    it(`${f}: keeps its season's $88M ceiling, $750,000 minimum, 8 and 7`, () => {
      const c = load(f)
      expect((c as any).userTeam.finances.salaryCap).toBe(88_000_000)
      expect(rules()).toEqual([750_000, 8, 7])
    }, 120_000)
  }

  it('saved in June: the summer\'s deals take the 2026-27 minimum, the ceiling is still its own, and it reloads the same', () => {
    const c = load('2026-12-20-5b650237-offseason.json.gz')
    expect((c as any).userTeam.finances.salaryCap).toBe(88_000_000)
    expect(rules()).toEqual([850_000, 8, 7])
    const again = Career.fromSnapshot(validateSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('x', '2026-12-21T00:00:00.000Z')))))
    expect(rules()).toEqual([850_000, 8, 7])
    expect(again.data.league.economy?.contractRules).toEqual(c.data.league.economy?.contractRules)
  }, 120_000)
})
