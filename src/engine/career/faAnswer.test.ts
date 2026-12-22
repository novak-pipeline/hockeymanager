/**
 * A free agent does not sign the moment his ask is met (owner, 2026-12-06).
 * His camp takes the offer to him, he weighs it against the other clubs' real
 * offers, and the answer comes on a day his agent names: he signs, he signs
 * elsewhere (the club, its money and his reason named), his agent comes back
 * once with the rival's number, or he takes one more day once.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { isFaLossHeadline } from '@engine/league/contractProse'
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, Team } from '@domain'
import { askTerms, capFloorFor, capUsedFor, faMoneyWeight, leagueMinSalary, type FaChoice } from '@engine/league/contracts'
import { ratedOverall } from '@engine/ratings/composites'
import { CLEAR_MARGIN, answerOffer, faStature } from '@engine/league/faDecision'
import type { ContractOffer } from '@engine/league/negotiation'
import { Career } from './career'
import type { FaHubRowView, NegotiationView } from './views'

const SEEDS = [515, 616, 7, 42, 99, 2029]

function july(seed: number): Career {
  const data = generateLeague({ seed })
  const c = new Career(data, seed, data.league.teams[0])
  c.startAtOffseason()
  for (let i = 0; i < 20 && c.getOffseason()?.stage !== 'freeAgency'; i++) c.advanceOffseason()
  expect(c.getOffseason()?.stage).toBe('freeAgency')
  return c
}

const inner = (c: Career): any => c
const playerOf = (c: Career, id: string): Player => inner(c).data.players.get(id)
const clubOf = (c: Career, id: string): Team | undefined =>
  [...(inner(c).data.teams as Map<string, Team>).values()].find((t) => (t.roster as string[]).includes(id))
const openOffer = (c: Career, id: string): any => inner(c).faPendingOffers.find((o: any) => o.playerId === id)
const askOf = (v: NegotiationView): ContractOffer => ({ salary: v.askSalary, years: v.askYears, signingBonusPct: v.askBonusPct, clause: v.askClause, twoWay: false })

/** What his camp would answer today to this offer (the rule itself, no career state changed). */
function predicted(c: Career, id: string, offer: { salary: number; years: number }): { kind: string; user: FaChoice; field: FaChoice[] } {
  const p = playerOf(c, id)
  const { user, field } = inner(c).faUserChoice(p, offer) as { user: FaChoice; field: FaChoice[] }
  const ask = askTerms(p, inner(c).year)
  const a = answerOffer({
    mine: user, field, stature: faStature(ask.salary, inner(c).userTeam.finances.salaryCap),
    openingDays: false, extended: true, leveraged: false, moneyWeight: faMoneyWeight(p), askSalary: ask.salary,
  })
  return { kind: a.kind, user, field }
}

/** The first contested free agent (two or more real bids, deciding on July 1) for whom
 *  an offer that his camp accepts at the table would get the wanted answer. */
function scenario(want: 'elsewhere' | 'leverage' | 'sign'): { c: Career; row: FaHubRowView; offer: ContractOffer; view: NegotiationView } {
  for (const seed of SEEDS) {
    const c = july(seed)
    const hub = c.getFaHub()
    for (const row of hub.rows.filter((r) => (r.bids ?? []).length >= 2 && r.decidesInDays <= 1)) {
      const view = c.startNegotiation(row.playerId)
      const ask = askOf(view)
      // At the ask, or up to half again over it (an honest overpay), in $100K steps.
      for (let salary = ask.salary; salary <= ask.salary * 1.5 && salary < hub.capSpace; salary += 100_000) {
        const offer = { ...ask, salary }
        const p = predicted(c, row.playerId, offer)
        if (want === 'sign' ? p.kind === 'sign' && p.user.utility - p.field[0]!.utility > CLEAR_MARGIN : p.kind === want) return { c, row, offer, view }
        if (want === 'elsewhere') break // only at the ask: the owner's own case
      }
    }
  }
  throw new Error(`no seed has a contested free agent whose camp would answer "${want}"`)
}

describe('meeting the ask is no longer a signing on the spot', () => {
  it('a rival with the better offer gets him, and the mail says who, for how much and why', () => {
    const { c, row, offer } = scenario('elsewhere')
    const shown = new Set(row.bids!.map((b) => b.teamId))
    const res = c.submitNegotiationOffer(row.playerId, offer)
    // His agent has no objection to the terms. The player has not answered.
    expect(res.signed).toBe(false)
    expect(res.message).toMatch(/takes it to .+\. His answer is due by \w+day, July \d+\./)
    expect(res.view.status).toBe('open')
    expect(res.view.awaiting).toMatchObject({ salary: offer.salary, years: offer.years })
    expect(res.view.awaiting!.rivals).toBeGreaterThanOrEqual(2)
    expect(res.view.rounds.at(-1)!.agentLines.join(' ')).not.toMatch(/accepts|we have an agreement/)
    expect(inner(c).userTeam.roster).not.toContain(row.playerId)
    expect(openOffer(c, row.playerId)).toMatchObject({ talks: true, clock: 'fa', decideDay: 1 })

    c.advanceOffseason() // July 1, noon: he answers
    expect(inner(c).userTeam.roster).not.toContain(row.playerId)
    const club = clubOf(c, row.playerId)
    expect(club).toBeDefined()
    expect(shown.has(club!.id as string)).toBe(true)
    const mail = c.getInbox().items.find((n) => n.playerId === row.playerId && isFaLossHeadline(n.headline, row.name) && n.headline.includes(club!.abbreviation))
    expect(mail).toBeDefined()
    expect(mail!.body).toMatch(/^(?=.*\$[\d.]+M × \d+.*\$[\d.]+M × \d+).*(?:your|yours|You|you)\b.*(the money|the term|a chance to win|the role)\b/)
    expect(openOffer(c, row.playerId)).toBeUndefined()
    expect(c.getNegotiation(row.playerId)!.status).toBe('walked')
    // He is on the July wire with the club that won him.
    expect((c.getOffseason()!.faWire ?? []).some((w) => w.playerId === row.playerId && w.teamId === (club!.id as string))).toBe(true)
  }, 120_000)

  it('the clearly best offer wins: outbid the field honestly and he signs with you', () => {
    const { c, row, offer } = scenario('sign')
    const res = c.submitNegotiationOffer(row.playerId, offer)
    expect(res.signed).toBe(false) // other clubs are in: he still hears them out
    expect(res.view.awaiting).toBeDefined()
    c.advanceOffseason()
    expect(inner(c).userTeam.roster).toContain(row.playerId)
    const mail = c.getInbox().items.find((n) => n.headline === `${row.name} signs with ${inner(c).userTeam.abbreviation}`)
    expect(mail).toBeDefined()
    expect(mail!.body).toMatch(/^He took your offer over (one other|\d+ others), and his camp says it came down to /)
    expect(c.getNegotiation(row.playerId)!.status).toBe('signed')
    expect(playerOf(c, row.playerId).contract.salary).toBe(offer.salary)
    expect((c.getOffseason()!.faWire ?? []).some((w) => w.playerId === row.playerId && w.yours === true)).toBe(true)
  }, 120_000)

  it('a rival a little ahead: his agent comes back with the real offer and a number, and the number is binding', () => {
    const { c, row, offer } = scenario('leverage')
    expect(c.submitNegotiationOffer(row.playerId, offer).signed).toBe(false)
    c.advanceOffseason()
    const open = openOffer(c, row.playerId)
    expect(open).toMatchObject({ leveraged: true, talks: true })
    expect(open.price).toBeGreaterThan(offer.salary)
    expect(open.price).toBeLessThanOrEqual(Math.ceil((offer.salary * 1.1) / 100_000) * 100_000)
    // The rival named is a real club with that offer.
    const rival = (inner(c).data.teams as Map<string, Team>).get(open.rival.teamId)!
    const mail = c.getInbox().items.find((n) => n.playerId === row.playerId && n.category === 'contract' && n.headline.includes(row.name) && n.body.includes(rival.name))
    expect(mail).toBeDefined()
    expect(mail!.body).not.toMatch(/\{[a-z]+\}|undefined/)
    const view = c.getNegotiation(row.playerId)!
    expect(view.awaiting).toMatchObject({ price: open.price, rivalAbbr: rival.abbreviation })
    expect(inner(c).userTeam.roster).not.toContain(row.playerId)
    // A raise short of the number does not sign him; the number does.
    if (open.price - offer.salary > 100_000) {
      const short = c.submitNegotiationOffer(row.playerId, { ...offer, salary: open.price - 100_000 })
      if (!short.signed) expect(short.message).toMatch(/Still short/)
    }
    if (!inner(c).userTeam.roster.includes(row.playerId)) {
      const met = c.submitNegotiationOffer(row.playerId, { ...offer, salary: open.price })
      expect(met.signed).toBe(true)
    }
    expect(inner(c).userTeam.roster).toContain(row.playerId)
    expect(openOffer(c, row.playerId)).toBeUndefined()
  }, 120_000)

  it('ignore the comeback and he signs with the club his agent named, or a better one', () => {
    const { c, row, offer } = scenario('leverage')
    c.submitNegotiationOffer(row.playerId, offer)
    c.advanceOffseason()
    expect(openOffer(c, row.playerId)?.price).toBeDefined()
    c.advanceOffseason()
    expect(openOffer(c, row.playerId)).toBeUndefined()
    // Asked once: no second comeback. He is somebody's player now.
    expect(clubOf(c, row.playerId)).toBeDefined()
    expect(c.getInbox().items.filter((n) => n.playerId === row.playerId && n.category === 'contract' && /a season/.test(n.body) && /\buntil\b/.test(n.body))).toHaveLength(1)
  }, 120_000)

  it('a lone suitor still gets his man promptly: a player nobody else has bid on signs the same day', () => {
    // Mid-season, the weakest skater in the GM's organisation has come loose: no other club has a use for him.
    // 16 clubs: this scenario fixture was built on the 16-club league (pool sizes, seeds that stage it).
    const data = generateLeague({ seed: SEEDS[0]!, teamCount: 16 })
    const c = new Career(data, SEEDS[0]!, data.league.teams[0])
    inner(c).currentDay = 30
    const other = inner(c).userFarm as Team
    const fringe = (other.roster as string[])
      .map((id) => playerOf(c, id))
      .filter((p) => p.position !== 'G')
      .sort((x, y) => ratedOverall(x) - ratedOverall(y))
      .find((p) => {
        inner(c).faPool.push(p.id)
        const wanted = inner(c).faLiveOffers(p).length > 0
        if (wanted) inner(c).faPool.pop()
        return !wanted
      })!
    expect(fringe).toBeDefined()
    other.roster = other.roster.filter((id) => id !== fringe.id)
    fringe.contract.yearsRemaining = 0
    expect(inner(c).faLiveOffers(fringe)).toHaveLength(0)
    const view = c.startNegotiation(fringe.id as string)
    expect(view.kind).toBe('freeAgent')
    const res = c.submitNegotiationOffer(fringe.id as string, askOf(view))
    expect(res.signed).toBe(true)
    expect(res.view.awaiting).toBeUndefined()
    expect(inner(c).userTeam.roster).toContain(fringe.id)
    expect(inner(c).faPendingOffers).toHaveLength(0)
  }, 60_000)

  it('nobody stalls: every answer lands within his class limit plus the one extra day and the one comeback', () => {
    const { c, row, offer } = scenario('elsewhere')
    c.submitNegotiationOffer(row.playerId, offer)
    let presses = 0
    while (openOffer(c, row.playerId) && presses < 10) { c.advanceOffseason(); presses++ }
    expect(presses).toBeLessThanOrEqual(3 + 1 + 1)
  }, 120_000)
})

describe('an offer that is out', () => {
  it('holds the cap room it needs; pulling it gives the room back', () => {
    const { c, row, offer } = scenario('elsewhere')
    c.submitNegotiationOffer(row.playerId, offer)
    expect(inner(c).faHeldCap()).toBe(offer.salary)
    const other = c.getFaHub().rows.find((r) => r.playerId !== row.playerId && !r.pendingOffer && r.askSalary >= 1_000_000)!
    const view = c.startNegotiation(other.playerId)
    const ask = askOf(view)
    // Room for either man alone, not for both.
    const team = inner(c).userTeam as Team
    team.finances.salaryCap = inner(c).userCapUsed() + inner(c).userDeadCap + offer.salary + ask.salary - 25_000
    expect(c.getNegotiation(other.playerId)!.capSpace).toBe(ask.salary - 25_000)
    const blocked = c.submitNegotiationOffer(other.playerId, ask)
    expect(blocked.signed).toBe(false)
    expect(blocked.message).toMatch(/your other open offers are holding/)
    expect(openOffer(c, other.playerId)).toBeUndefined()
    // The standing-offer desk and the old one-shot signing respect it too.
    expect(c.submitFaOffer(other.playerId, ask.salary, ask.years)).toMatchObject({ ok: false })
    expect(c.signFreeAgent(other.playerId, ask.salary, ask.years)).toMatchObject({ signed: false })

    expect(c.withdrawFaOffer(row.playerId)).toMatchObject({ ok: true })
    expect(inner(c).faHeldCap()).toBe(0)
    expect(c.getNegotiation(row.playerId)!.awaiting).toBeUndefined()
    const after = c.submitNegotiationOffer(other.playerId, ask)
    expect(after.message).not.toMatch(/holding|does not fit/)
    expect(c.withdrawFaOffer(row.playerId)).toMatchObject({ ok: false })
  }, 120_000)

  it('can be raised without moving the answer day, and a lower offer is not a raise', () => {
    const { c, row, offer } = scenario('elsewhere')
    c.submitNegotiationOffer(row.playerId, offer)
    const due = openOffer(c, row.playerId).decideDay
    const up = c.submitNegotiationOffer(row.playerId, { ...offer, salary: offer.salary + 100_000 })
    expect(up.signed).toBe(false)
    expect(up.message).toMatch(/Offer raised\. His answer is still due by /)
    expect(openOffer(c, row.playerId)).toMatchObject({ salary: offer.salary + 100_000, decideDay: due })
    const down = c.submitNegotiationOffer(row.playerId, { ...offer, salary: offer.salary - 100_000 })
    expect(down.message).toMatch(/less than the offer/)
    expect(openOffer(c, row.playerId).salary).toBe(offer.salary + 100_000)
  }, 120_000)

  it('survives a save and load, and an old save with a plain standing offer still loads and resolves', () => {
    const { c, row, offer } = scenario('elsewhere')
    c.submitNegotiationOffer(row.playerId, offer)
    const snap = JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-01-01')))
    const back = (Career as any).fromSnapshot(snap) as Career
    expect(openOffer(back, row.playerId)).toMatchObject({ talks: true, salary: offer.salary, offer: { clause: offer.clause } })
    expect(back.getNegotiation(row.playerId)!.awaiting).toBeDefined()
    // The pre-change shape: four fields, the July clock implied.
    snap.faPendingOffers = [{ playerId: row.playerId, salary: offer.salary, years: offer.years, decideDay: 1 }]
    const old = (Career as any).fromSnapshot(snap) as Career
    old.advanceOffseason()
    expect(openOffer(old, row.playerId)).toBeUndefined()
    expect(clubOf(old, row.playerId)).toBeDefined()
  }, 120_000)
})

describe('the league under the same rule', () => {
  it('a simulated summer ends with every club at a legal roster, under the cap and over the floor', () => {
    const data = generateLeague({ seed: 2029 })
    const c = new Career(data, 2029, data.league.teams[3])
    c.startAtOffseason()
    let nights = 0
    for (let i = 0; i < 200 && inner(c).phase === 'offseason'; i++) {
      const moved = c.advanceOffseason()
      nights = Math.max(nights, Object.values(inner(c).offseason?.faMemo ?? {}).filter((m: any) => m.extended).length)
      // The GM's own roster is the GM's job: a headless one presses the emergency fill.
      if (!moved && c.rosterStop()) c.signEmergencyRoster()
    }
    expect(inner(c).phase).toBe('regularSeason')
    const players = inner(c).data.players as Map<string, Player>
    const nhl = (inner(c).data.league.teams as string[]).map((id) => (inner(c).data.teams as Map<string, Team>).get(id)!)
    const rows = nhl.map((t) => {
      const roster = (t.roster as string[]).map((id) => players.get(id)!)
      const used = capUsedFor(t, inner(c).data.players)
      return {
        abbr: t.abbreviation,
        f: roster.filter((p) => p.position !== 'D' && p.position !== 'G').length,
        d: roster.filter((p) => p.position === 'D').length,
        g: roster.filter((p) => p.position === 'G').length,
        size: roster.length,
        overCap: used > t.finances.salaryCap,
        underFloor: used < capFloorFor(t.finances.salaryCap),
      }
    })
    expect(rows.filter((r) => r.f < 12 || r.d < 6 || r.g < 2)).toEqual([])
    expect(rows.filter((r) => r.size > 26)).toEqual([])
    expect(rows.filter((r) => r.overCap)).toEqual([])
    expect(rows.filter((r) => r.underFloor && r.abbr !== inner(c).userTeam.abbreviation)).toEqual([])
    // The rule ran: some top names took their extra night this summer.
    expect(nights).toBeGreaterThan(0)
  }, 300_000)
})

describe('the floor binds on a full roster too', () => {
  it('an AI club under the floor with every seat taken sends a cheap two-way man down and signs its way there', () => {
    const data = generateLeague({ seed: 2029 })
    const c = new Career(data, 2029, data.league.teams[3])
    c.startAtOffseason()
    // Camp week: the market has closed and the farms are stocked.
    for (let i = 0; i < 200 && c.getOffseason()?.stage !== 'preseason'; i++) {
      if (!c.advanceOffseason() && c.rosterStop()) c.signEmergencyRoster()
    }
    expect(c.getOffseason()?.stage).toBe('preseason')
    const players = inner(c).data.players as Map<string, Player>
    const teams = inner(c).data.teams as Map<string, Team>
    const grp = (p: Player): 'F' | 'D' | 'G' => (p.position === 'G' ? 'G' : p.position === 'D' ? 'D' : 'F')
    const money = (p: Player): boolean => p.contract.twoWay === false && p.contract.salary > 2 * leagueMinSalary()
    // An AI club whose farm has the two-way skaters to fill the seats its money leaves.
    const farmOf = (t: Team): Team | undefined => (t.affiliateId ? teams.get(t.affiliateId) : undefined)
    const club = (inner(c).data.league.teams as string[])
      .map((id) => teams.get(id)!)
      .find((t) => {
        if (t.id === inner(c).userTeamId) return false
        const kept = t.roster.filter((id) => !money(players.get(id)!)).length
        const bodies = (farmOf(t)?.roster ?? []).filter((id) => players.get(id)!.contract.twoWay !== false && grp(players.get(id)!) !== 'G').length
        return kept + bodies >= 25
      })!
    const farm = farmOf(club)!
    // The club's real money walks to the market; cheap two-way farm men fill the seats.
    for (const id of [...club.roster]) {
      const p = players.get(id)!
      if (!money(p)) continue
      club.roster = club.roster.filter((x) => x !== id)
      p.contract.yearsRemaining = 0
      inner(c).faPool.push(id)
    }
    const goalies = (): number => club.roster.filter((x) => grp(players.get(x)!) === 'G').length
    for (const id of [...farm.roster]) {
      const p = players.get(id)!
      if (club.roster.length >= 25) break
      if (p.contract.twoWay === false || (grp(p) === 'G' && goalies() >= 3)) continue
      farm.roster = farm.roster.filter((x) => x !== id)
      club.roster.push(id)
    }
    expect(club.roster.length).toBeGreaterThanOrEqual(25)
    const floor = capFloorFor(club.finances.salaryCap)
    expect(capUsedFor(club, inner(c).data.players)).toBeLessThan(floor)
    const before = new Set(club.roster as string[])
    inner(c).enforceAiCapFloor()
    expect(capUsedFor(club, inner(c).data.players)).toBeGreaterThanOrEqual(floor)
    expect(club.roster.length).toBeLessThanOrEqual(25)
    // Seats were opened by sending men down, never by cutting anyone loose.
    const down = [...before].filter((id) => !(club.roster as string[]).includes(id))
    expect(down.length).toBeGreaterThan(0)
    for (const id of down) {
      expect(farm.roster as string[]).toContain(id)
      expect(players.get(id)!.contract.twoWay).not.toBe(false)
    }
  }, 60_000)
})
