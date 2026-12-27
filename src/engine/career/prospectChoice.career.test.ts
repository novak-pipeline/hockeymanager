/**
 * Prospects pick where they play next (work queue 11f): the rules hold, the kid
 * decides, the GM's view counts and does not command, and the leagues stay full.
 */
import { describe, expect, it } from 'vitest'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { canonicalLeagueKey } from '@engine/league/leagueStrength'
import { ADVICE_WEIGHT, adviceTrust, decide, mayPlay, offersFor, programClubs, type ProgramOffer } from '@engine/world/prospectChoice'
import { choiceLine, choicePools, iceWords, optionNote, trustWords } from './prospectChoiceLines'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
const data: any = generateFictionalWorld({ seed: 2029 })
/** The GM of the club with the most kids who will have something to weigh. */
const byClub = new Map<string, number>()
for (const comp of data.league.competitions) for (const tid of comp.teamIds) for (const pid of data.teams.get(tid)?.roster ?? []) {
  const p = data.players.get(pid)
  if (p?.rightsTeamId && ['OHL', 'WHL', 'QMJHL', 'USHL', 'NAHL', 'J20', 'U20SM'].includes(canonicalLeagueKey(comp.abbrev, comp.name))) byClub.set(p.rightsTeamId, (byClub.get(p.rightsTeamId) ?? 0) + 1)
}
const mine = [...byClub].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]![0]
const c: any = new Career(data, 2029, mine as any)
c.startAtOffseason()
const comps = data.league.competitions
const clubs = programClubs(comps, c.data.teams, c.data.players, c.year + 1)
const all = c.choosers(clubs) as Array<{ p: any; from: any }>

const offer = (teamId: string, score: number, stay = false): ProgramOffer => ({
  teamId, club: teamId, league: 'X', leagueKey: 'X', kind: 'chl', stay, strength: 0.3, rank: 1, spots: 12, score,
  parts: { level: 0, ice: 0, school: 0, home: 0, settled: 0 },
})

describe('the rules', () => {
  it('a signed kid never goes to college, a college kid is left alone, nobody goes down a league in junior', () => {
    let college = 0
    for (const { p, from } of all) {
      expect(from.kind).not.toBe('college')
      for (const to of clubs) {
        if (to.kind === 'college') { expect(mayPlay(p, to, from, true)).toBe(false); if (mayPlay(p, to, from, false)) college++ }
        if (to.kind === 'usJunior' && mayPlay(p, to, from, false)) expect(to.strength).toBeGreaterThan(from.strength)
        if (from.kind === 'chl' && to.kind === 'chl') expect(mayPlay(p, to, from, false)).toBe(false)
      }
    }
    expect(college).toBeGreaterThan(0)
  })

  it('only clubs he would dress for call, and only his own when he is young enough to go back', () => {
    for (const { p, from } of all) {
      for (const o of offersFor({ p, from, clubs, signed: false })) {
        if (o.stay) expect(p.age).toBeLessThanOrEqual(from.ageLimit)
        else expect(o.rank).toBeLessThanOrEqual(o.spots)
      }
    }
  })

  it('sends drafted kids up from the weakest junior loop, and leaves plenty where they are elsewhere', () => {
    let low = 0, lowGone = 0, major = 0, majorBack = 0
    for (const { p, from } of all) {
      const d = decide(offersFor({ p, from, clubs, signed: false }))
      if (!d) continue
      if (from.key === 'NAHL' && p.nhlDrafted) { low++; if (!d.offer.stay) lowGone++ }
      if (from.kind === 'chl' && p.age <= 19) { major++; if (d.offer.stay) majorBack++ }
    }
    expect(lowGone / Math.max(1, low)).toBeGreaterThan(0.8)
    expect(majorBack / major).toBeGreaterThan(0.35)
    expect(majorBack / major).toBeLessThan(0.8)
  })
})

describe('college recruiting', () => {
  it('a kid hears from more than one school, and no school is on every list', () => {
    const lists = all.map(({ p, from }) => offersFor({ p, from, clubs, signed: false }).filter((o) => o.kind === 'college')).filter((x) => x.length > 0)
    expect(lists.length).toBeGreaterThan(20)
    expect(lists.filter((x) => x.length >= 2).length / lists.length).toBeGreaterThan(0.85)
    for (const x of lists) { expect(x.length).toBeLessThanOrEqual(4); expect(new Set(x.map((o) => o.teamId)).size).toBe(x.length) }
    const top = new Map<string, number>(), some = new Map<string, number>()
    for (const x of lists) {
      top.set(x[0]!.teamId, (top.get(x[0]!.teamId) ?? 0) + 1)
      for (const o of x) some.set(o.teamId, (some.get(o.teamId) ?? 0) + 1)
    }
    expect(Math.max(...some.values()) / lists.length).toBeLessThan(0.4)
    expect(Math.max(...top.values()) / lists.length).toBeLessThan(0.3)
  })
})

describe('the GM has a say, not a vote', () => {
  it('turns a close call and not a clear one', () => {
    const close = [offer('a', 1.0), offer('b', 0.8)]
    expect(decide(close)!.offer.teamId).toBe('a')
    expect(decide(close, { teamId: 'b', trust: 0.8 })).toMatchObject({ swayed: true, offer: { teamId: 'b' } })
    expect(decide(close, { teamId: 'b', trust: 0.1 })!.offer.teamId).toBe('a')
    expect(decide([offer('a', 1.0), offer('b', 1.0 - ADVICE_WEIGHT - 0.01)], { teamId: 'b', trust: 1 })!.offer.teamId).toBe('a')
  })

  it('a loyal kid listens more than a drifter, and a camp that will not sign listens least', () => {
    const p = { ...all[0]!.p }
    const loyal = { ...p, personality: { ...p.personality, loyalty: 19, professionalism: 15 } }
    const cold = { ...p, personality: { ...p.personality, loyalty: 2, professionalism: 6 } }
    expect(adviceTrust(loyal, 'ready')).toBeGreaterThan(adviceTrust(cold, 'ready'))
    expect(adviceTrust(loyal, 'holdout')).toBeLessThan(adviceTrust(loyal, 'ready'))
  })
})

describe('a summer in a career', () => {
  it('opens with the draft done, takes advice, survives a save, and is settled when the season turns', () => {
    const plans = c.prospectSummer.plans as Array<{ playerId: string; offers: ProgramOffer[]; advice?: string }>
    expect(plans.length).toBeGreaterThan(0)
    expect(c.news.some((n: any) => n.action?.tab === 'system')).toBe(true)
    const rows = c.getProspectSystem().rows.filter((r: any) => r.summer)
    expect(rows.length).toBe(plans.length)
    for (const r of rows) {
      expect(r.summer.options.filter((o: any) => o.lean)).toHaveLength(1)
      for (const o of r.summer.options) expect(o.note).not.toMatch(/\{|undefined|NaN/)
    }

    const plan = plans[0]!
    const second = plan.offers[1] ?? plan.offers[0]!
    expect(c.adviseProspect(plan.playerId, 'nowhere').ok).toBe(false)
    expect(c.adviseProspect('nobody', second.teamId).ok).toBe(false)
    expect(c.adviseProspect(plan.playerId, second.teamId).ok).toBe(true)
    const again: any = Career.fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-07-02T00:00:00.000Z'))))
    expect(again.prospectSummer.plans[0].advice).toBe(second.teamId)

    // A save from when one school rang everybody: each kid gets his own list, the GM's pick stays on it.
    const old: any = JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-07-02T00:00:00.000Z')))
    const school = clubs.find((x) => x.kind === 'college')!
    const kid = old.prospectSummer.plans.find((x: any) => x.offers.some((o: any) => o.kind === 'college'))
    kid.offers = [...kid.offers.filter((o: any) => o.kind !== 'college'), { ...offer(school.team.id as string, 9), kind: 'college' }]
    kid.advice = school.team.id
    const wide: any = Career.fromSnapshot(old)
    const now = wide.prospectSummer.plans.find((x: any) => x.playerId === kid.playerId)
    expect(now.offers.filter((o: any) => o.kind === 'college').length).toBeGreaterThan(1)
    expect(now.offers.some((o: any) => o.teamId === kid.advice)).toBe(true)

    // The season turns.
    const size = (key: string): number => comps.filter((k: any) => canonicalLeagueKey(k.abbrev, k.name) === key)
      .flatMap((k: any) => k.teamIds).reduce((s: number, t: any) => s + c.data.teams.get(t).roster.length, 0)
    const before = size('OHL')
    c.data.league.season.year += 1
    const mails = c.news.length
    c.renewWorld()
    expect(c.prospectSummer).toBeNull()
    expect(size('OHL')).toBeGreaterThan(before * 0.85)
    const seen = new Map<string, number>()
    for (const comp of comps) for (const t of comp.teamIds) for (const id of c.data.teams.get(t).roster) seen.set(id, (seen.get(id) ?? 0) + 1)
    expect([...seen.values()].every((n) => n === 1)).toBe(true)
    const mail = c.news.slice(0, c.news.length - mails).concat(c.news.slice(mails)).find((n: any) => /picked his club|play this season/.test(n.headline))
    expect(mail).toBeDefined()
    expect(mail.body.split('\n')).toHaveLength(plans.length)
    expect(mail.body).not.toMatch(/\{|undefined/)
  })
})

describe('the words', () => {
  it('fills every slot, whatever decided it', () => {
    for (const reason of ['level', 'ice', 'school', 'home', 'settled'] as const) {
      for (const stay of [true, false]) {
        for (const result of ['swayed', 'agreed', 'ignored'] as const) {
          for (let i = 0; i < 6; i++) {
            const line = choiceLine({ key: `k${i}`, name: 'Teddy Test', from: 'Old Club', offer: { ...offer('new', 1, stay), club: 'New Club' }, reason, advice: { club: 'Third Club', result } })
            expect(line).not.toMatch(/[{}]|undefined/)
            expect(line).toContain('Teddy Test')
          }
        }
        expect(optionNote(offer('x', 1, stay), reason)).toMatch(/^[A-Z].*\.$/)
      }
    }
    expect(new Set(choicePools().map((x) => x.id)).size).toBe(choicePools().length)
    expect(iceWords({ rank: 1, spots: 2 })).toBe('the starter')
    expect(iceWords({ rank: 5, spots: 6 })).toBe('third pair')
    expect(trustWords(0.9)).not.toBe(trustWords(0.1))
  })
})
