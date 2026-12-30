import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { aiResignFarmDay, contractStatus, farmPriority, twoWayCeiling } from '@engine/league/contracts'
import { ratedOverall } from '@engine/ratings/composites'
import type { Player } from '@domain'
import { asTeamId } from '@domain'
import { FARM_DEALS_HEADS_UP } from '@engine/story/beatPools'

/* eslint-disable @typescript-eslint/no-explicit-any */

/** A career at day 0 of the June window, with this farm man's deal at zero. */
function atWindow(seed: number, shape: (p: Player) => void = () => {}): { c: any; id: string; p: Player; farm: any } {
  const data = generateLeague({ seed })
  const c: any = new Career(data, seed, data.league.teams[0]!)
  const farm = c.data.teams.get(c.userTeam.affiliateId)
  const id = farm.roster[0] as string
  const p: Player = c.data.players.get(id)
  for (const pid of [...c.userTeam.roster, ...farm.roster]) c.data.players.get(pid).contract.yearsRemaining = 2
  p.contract.yearsRemaining = 0
  p.contract.salary = 800_000
  p.stats = []
  delete p.rightsTeamId
  shape(p)
  c.phase = 'offseason'
  c.offseason = { year: c.year, stage: 'resign', draft: null, faDay: 0, resignDay: 0 }
  c.openResignList()
  return { c, id, p, farm }
}

/** Move a man's rating to where the case needs it. */
function lift(p: Player, ovr: number): void {
  ;(p as any).baseOverall = undefined
  const c = p.composites as any
  for (let i = 0; i < 400 && Math.abs(ratedOverall(p) - ovr) > 0.5; i++) {
    const up = ratedOverall(p) < ovr
    for (const k of Object.keys(c)) c[k] = Math.max(1, c[k] + (up ? 0.5 : -0.5))
    p.composites = { ...c }
  }
}

/** A prospect the club plainly wants: young, and good for the farm. */
const keyMan = (p: Player): void => {
  p.age = 23
  p.stats = [{}, {}, {}, {}] as Player['stats']
  lift(p, 60)
}

const closeWindow = (c: any): void => {
  c.offseason.resignDay = 99
  c.step()
}

describe('the re-sign window covers the whole organisation', () => {
  it('puts an expiring farm man on the list, labelled with his club', () => {
    const { c, id, farm } = atWindow(201, keyMan)
    const row = c.getOffseason().expiring.find((r: any) => r.playerId === id)
    expect(row).toBeDefined()
    expect(row.farm.abbr).toBe(farm.abbreviation)
    expect(row.farm.name).toBe(farm.name)
    expect(c.negotiationKindFor(id)).toBe('resign')
  })

  it('leaves NHL rows unlabelled', () => {
    const { c } = atWindow(202)
    const nhl = c.userTeam.roster[0]
    c.data.players.get(nhl).contract.yearsRemaining = 0
    c.openResignList()
    expect(c.getOffseason().expiring.find((r: any) => r.playerId === nhl).farm).toBeUndefined()
  })

  it('gives a young farm man an RFA row with a qualifying offer, off his entry deal or not', () => {
    const { c, id, p } = atWindow(203, (m) => { m.age = 22; m.stats = [] })
    expect(contractStatus(p)).toBe('RFA')
    const row = c.getOffseason().expiring.find((r: any) => r.playerId === id)
    expect(row.rights).toBe('RFA')
    expect(row.qualifyingOffer).toBeGreaterThan(0)
    expect(c.tenderQualifyingOffer(id).ok).toBe(true)
  })

  it('still reads a man inside his entry deal as ELC', () => {
    const { p } = atWindow(204, (m) => { m.age = 22; m.stats = []; m.contract.yearsRemaining = 2 })
    expect(contractStatus(p)).toBe('ELC')
  })

  it('reads a 29-year-old farm man as a UFA, with no tender to make', () => {
    const { c, id } = atWindow(205, (m) => { m.age = 29 })
    const row = c.getOffseason().expiring.find((r: any) => r.playerId === id)
    expect(row.rights).toBe('UFA')
    expect(row.qualifyingOffer).toBeUndefined()
  })

  it('rebuilds the farm rows on load, and a save keeps what the GM cleared', () => {
    const { c, id } = atWindow(206, (m) => { m.age = 33 })
    c.dismissFarmDepth()
    const back: any = (Career as any).fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-01-01'))))
    expect(back.getOffseason().expiring.find((r: any) => r.playerId === id).status).toBe('dismissed')
  })

  it('leaves an unsigned draft pick to the prospects desk', () => {
    const { c, id } = atWindow(207, (m) => { m.rightsTeamId = asTeamId('x'); m.stats = []; delete m.contract.entryLevel })
    expect(c.getOffseason().expiring.find((r: any) => r.playerId === id)).toBeUndefined()
  })
})

describe('nothing signs for the GM', () => {
  it('runs the window out without a deal and he walks to the market', () => {
    const { c, id, farm, p } = atWindow(211, keyMan)
    closeWindow(c)
    expect(farm.roster).not.toContain(id)
    expect(c.faPool.map(String)).toContain(id)
    expect(p.contract.yearsRemaining).toBe(0)
  })

  it('the warning comes first, and names him', () => {
    const { c, p } = atWindow(212, keyMan)
    p.contract.yearsRemaining = 1
    c.phase = 'playoffs'
    c.offseason = null
    c.warnExpiringFarmDeals()
    const mail = c.news.find((n: any) => n.headline?.includes('Farm deal') || n.title?.includes('Farm deal'))
    expect(mail).toBeDefined()
    expect(JSON.stringify(mail)).toContain(p.name)
    expect(JSON.stringify(mail)).not.toMatch(/\{\w+\}|undefined/)
  })

  it('a walked key man is no minor-league bargain for any farm at camp', () => {
    const { c, id } = atWindow(213, keyMan)
    closeWindow(c)
    expect(c.farmMarket(new Set()).map(String)).not.toContain(id)
  })

  it('calls a 26-year-old a UFA ahead of the summer he turns 27', () => {
    const { c, id, p } = atWindow(215, keyMan)
    p.age = 26
    p.contract.yearsRemaining = 1
    c.phase = 'regularSeason'
    c.offseason = null
    lift(p, 62)
    expect(c.farmDealRows().find((r: any) => r.playerId === id).rights).toBe('UFA')
  })

  it('flags him in the Development Center ahead of the window', () => {
    const { c, id, p } = atWindow(214, keyMan)
    p.contract.yearsRemaining = 1
    c.phase = 'regularSeason'
    c.offseason = null
    const row = c.farmDealRows().find((r: any) => r.playerId === id)
    expect(row.when).toBe('Deal up this summer')
    expect(row.rights).toBe('RFA')
  })
})

describe('a deal keeps him on the farm', () => {
  it('a re-sign leaves him on the affiliate, off the NHL roster and the cap', () => {
    const { c, id, p, farm } = atWindow(221, keyMan)
    const capBefore = c.userCapUsed()
    const nhlBefore = c.userTeam.roster.length
    const salary = Math.round(twoWayCeiling() * 0.8)
    const row = c.getOffseason().expiring.find((r: any) => r.playerId === id)
    const res = c.resignPlayer(id, Math.max(salary, row.askSalary), row.askYears)
    expect(res.signed).toBe(true)
    expect(farm.roster).toContain(id)
    expect(c.userTeam.roster).not.toContain(id)
    expect(c.userTeam.roster.length).toBe(nhlBefore)
    expect(c.userCapUsed()).toBe(capBefore)
    expect(p.contract.yearsRemaining).toBe(row.askYears)
  })

  it('a two-way deal states what it pays in the minors', () => {
    const { c, p } = atWindow(222, keyMan)
    c.signOwn(p, Math.round(twoWayCeiling() * 0.8), 2)
    expect(p.contract.twoWay).toBe(true)
    expect(p.contract.minorSalary).toBeGreaterThan(0)
    expect(p.contract.minorSalary).toBeLessThan(p.contract.salary)
  })

  it('a one-way deal must fit the big club, a two-way never asks', () => {
    const { c, p } = atWindow(223, keyMan)
    c.userTeam.finances.salaryCap = c.userCapUsed() + 1_000
    expect(c.ownDealFits(p, Math.round(twoWayCeiling() * 0.8))).toBe(true)
    expect(c.ownDealFits(p, twoWayCeiling() * 3)).toBe(false)
    expect(c.submitResignOffer(p.id, twoWayCeiling() * 3, 2).ok).toBe(false)
  })

  it('a tabled offer that lands stays on the farm', () => {
    const { c, id, farm } = atWindow(224, keyMan)
    const ask = c.getOffseason().expiring.find((r: any) => r.playerId === id)
    expect(c.submitResignOffer(id, Math.round(ask.askSalary * 1.3), ask.askYears).ok).toBe(true)
    c.tickResignWindow(1)
    c.tickResignWindow(2)
    c.tickResignWindow(3)
    expect(c.resignStatus.get(id)).toBe('signed')
    expect(farm.roster).toContain(id)
    expect(c.userTeam.roster).not.toContain(id)
  })

  it('the GM can still bring him up afterwards', () => {
    const { c, id, p } = atWindow(225, keyMan)
    c.signOwn(p, Math.round(twoWayCeiling() * 0.8), 2)
    const r = c.callUp(id)
    expect(r.ok).toBe(true)
    expect(c.userTeam.roster).toContain(id)
  })

  it('an offer sheet he leaves on takes him off the farm, not just the big club', () => {
    const { c, id, farm } = atWindow(226, keyMan)
    const rival = c.data.league.teams.find((t: any) => t !== c.userTeamId)
    c.offerSheets = [{ playerId: id, fromTeamId: rival, salary: 1_500_000, years: 2, decideDay: 3 }]
    expect(c.declineOfferSheet(id).ok).toBe(true)
    expect(farm.roster).not.toContain(id)
    expect(c.data.teams.get(rival).roster).toContain(id)
  })
})

describe('a tender keeps his rights', () => {
  it('a qualified farm man with no deal takes the tender on July 1 and stays', () => {
    const { c, id, farm, p } = atWindow(231, (m) => { keyMan(m); m.age = 22 })
    c.tenderQualifyingOffer(id)
    closeWindow(c)
    expect(farm.roster).toContain(id)
    expect(c.faPool.map(String)).not.toContain(id)
    expect(p.contract.yearsRemaining).toBe(1)
    expect(c.news.some((n: any) => JSON.stringify(n).includes('takes his qualifying offer'))).toBe(true)
  })

  it('a farm man who files returns to the farm on his award', () => {
    const { c, id, farm, p } = atWindow(232, keyMan)
    c.arbitrationCases.push({ playerId: id, salary: 900_000, years: 1, heard: true, farm: true })
    farm.roster = farm.roster.filter((x: string) => x !== id)
    expect(c.acceptArbitration(id).ok).toBe(true)
    expect(farm.roster).toContain(id)
    expect(c.userTeam.roster).not.toContain(id)
    expect(p.contract.yearsRemaining).toBe(1)
  })

  it('no tender, no rights', () => {
    const { c, id } = atWindow(233, keyMan)
    c.declineQualifyingOffer(id)
    closeWindow(c)
    expect(c.faPool.map(String)).toContain(id)
  })
})

describe('the heads-up mail', () => {
  it('reads true for one man or six, in every variant', () => {
    for (const v of FARM_DEALS_HEADS_UP) {
      for (const names of ['Sergei Murashov (G, 23, RFA)', 'Sergei Murashov (G, 23, RFA), Tom Hall (D, 24, RFA) and 4 more']) {
        const text = v.text.replace('{agm}', 'Gregory Campbell').replace('{farm}', 'Charlotte Checkers').replace('{names}', names)
        expect(text).not.toMatch(/\{\w+\}/)
        expect(text).not.toMatch(/\b(all|both|they|them|their)\b/i)
        expect(text).not.toMatch(/\d{2} (overall|ovr)/i)
      }
    }
    expect(FARM_DEALS_HEADS_UP.length).toBeGreaterThanOrEqual(4)
  })
})

describe('the list stays readable', () => {
  const veteran = (m: Player): void => { m.age = 34 }

  it('a 34-year-old farm body is depth, a young one worth having is not', () => {
    const a = atWindow(241, veteran)
    expect(farmPriority(a.p)).toBe('depth')
    const b = atWindow(242, keyMan)
    expect(farmPriority(b.p)).toBe('key')
  })

  it('sorts depth below everyone who matters', () => {
    const { c, farm } = atWindow(243, keyMan)
    const other = farm.roster[1]
    const vet = c.data.players.get(other)
    vet.age = 34
    vet.contract.yearsRemaining = 0
    c.openResignList()
    const rows = c.getOffseason().expiring
    expect(rows.at(-1).playerId).toBe(other)
    expect(rows.at(-1).farm.priority).toBe('depth')
  })

  it('clears depth in one action and leaves key men alone', () => {
    const { c, id, farm } = atWindow(244, keyMan)
    const others = farm.roster.slice(1, 6)
    for (const o of others) { const v = c.data.players.get(o); v.age = 34; v.contract.yearsRemaining = 0 }
    c.openResignList()
    const r = c.dismissFarmDepth()
    expect(r.ok).toBe(true)
    expect(r.message).toContain('5 depth deals')
    for (const o of others) expect(c.resignStatus.get(o)).toBe('dismissed')
    expect(c.resignStatus.get(id)).toBe('pending')
    expect(c.submitResignOffer(others[0], 800_000, 1).ok).toBe(false)
  })

  it('a depth man already tendered stays on the list', () => {
    const { c, id } = atWindow(245, (m) => { m.age = 24; m.contract.salary = 100_000; lift(m, 40); m.potential = m.ratings })
    expect(farmPriority(c.data.players.get(id))).toBe('depth')
    c.tenderQualifyingOffer(id)
    c.dismissFarmDepth()
    expect(c.resignStatus.get(id)).toBe('pending')
  })

  it('names no depth in the qualifying-offer mail', () => {
    const { c, id } = atWindow(246, (m) => { m.age = 26; lift(m, 40) })
    expect(farmPriority(c.data.players.get(id))).toBe('depth')
    expect(c.undecidedRfas().map(String)).not.toContain(id)
  })

  it('sends one digest for the depth that left, not a mail each', () => {
    const { c, farm } = atWindow(247, veteran)
    for (const o of farm.roster.slice(1, 8)) { const v = c.data.players.get(o); v.age = 34; v.contract.yearsRemaining = 0 }
    c.openResignList()
    const before = c.news.length
    closeWindow(c)
    const fresh = c.news.slice(0, Math.max(0, c.news.length - before)).concat(c.news.slice(before))
    const hits = fresh.filter((n: any) => JSON.stringify(n).includes('hits free agency'))
    expect(hits.length).toBe(0)
    expect(c.news.some((n: any) => JSON.stringify(n).includes('depth deals run out'))).toBe(true)
  })
})

describe('AI clubs keep their young farm talent', () => {
  const aiOrg = (seed: number): { c: any; parent: any; farm: any; p: Player } => {
    const data = generateLeague({ seed })
    const c: any = new Career(data, seed, data.league.teams[0]!)
    const parent = c.data.teams.get(c.data.league.teams[1])
    const farm = c.data.teams.get(parent.affiliateId)
    for (const pid of farm.roster) c.data.players.get(pid).contract.yearsRemaining = 2
    const p: Player = c.data.players.get(farm.roster[0])
    keyMan(p)
    p.contract.yearsRemaining = 0
    return { c, parent, farm, p }
  }
  const run = (c: any, extra: object = {}): ReturnType<typeof aiResignFarmDay> =>
    aiResignFarmDay({ teams: c.data.teams, players: c.data.players, userTeamId: c.userTeamId, year: c.year, ...extra })

  it('re-signs a young RFA on the farm and leaves him there', () => {
    const { c, parent, farm, p } = aiOrg(251)
    const nhl = parent.roster.length
    const r = run(c)
    expect(r.signings.map((s) => s.playerId)).toContain(p.id)
    expect(p.contract.yearsRemaining).toBeGreaterThan(0)
    expect(p.contract.yearsRemaining).toBeLessThanOrEqual(2)
    expect(farm.roster).toContain(p.id)
    expect(parent.roster.length).toBe(nhl)
  })

  it('stays cap-aware: a one-way ask it cannot carry becomes a one-year tender', () => {
    const { c, parent, farm, p } = aiOrg(252)
    lift(p, 88)
    parent.finances.salaryCap = 1
    run(c)
    expect(p.contract.yearsRemaining).toBe(1)
    expect(p.contract.twoWay).toBe(true)
    expect(farm.roster).toContain(p.id)
  })

  it('stays cap-aware: if even the tender is one-way money, he walks', () => {
    const { c, parent, p } = aiOrg(256)
    lift(p, 88)
    p.contract.salary = 3_000_000
    parent.finances.salaryCap = 1
    run(c)
    expect(p.contract.yearsRemaining).toBe(0)
  })

  it('never signs past the contract list', () => {
    const { c, p } = aiOrg(253)
    run(c, { hasContractRoom: () => false })
    expect(p.contract.yearsRemaining).toBe(0)
  })

  it('lets a farm veteran walk', () => {
    const { c, p } = aiOrg(254)
    p.age = 31
    run(c)
    expect(p.contract.yearsRemaining).toBe(0)
  })

  it('never touches the user\'s farm', () => {
    const { c } = aiOrg(255)
    const farm = c.data.teams.get(c.userTeam.affiliateId)
    const mine: Player = c.data.players.get(farm.roster[0])
    keyMan(mine)
    mine.contract.yearsRemaining = 0
    run(c)
    expect(mine.contract.yearsRemaining).toBe(0)
    expect(ratedOverall(mine)).toBeGreaterThan(0)
  })
})
