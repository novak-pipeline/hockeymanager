/** You ring a drafted kid about where he plays next (docs/PHONE.md): his choice, true reasons, a promise with a date. */
import { describe, expect, it } from 'vitest'
import { appendFileSync } from 'node:fs'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { canonicalLeagueKey } from '@engine/league/leagueStrength'
import { PROSPECT_CALL_POOLS } from '@engine/phone/prospectCallLines'
import { caseFor, decide } from '@engine/world/prospectChoice'
import { describePromise, promiseDueISO } from './promiseLedger'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
const summer = (): any => {
  const data: any = generateFictionalWorld({ seed: 2029 })
  const n = new Map<string, number>()
  for (const comp of data.league.competitions) for (const tid of comp.teamIds) for (const pid of data.teams.get(tid)?.roster ?? []) {
    const p = data.players.get(pid)
    if (p?.rightsTeamId && ['OHL', 'WHL', 'QMJHL', 'USHL', 'NAHL', 'J20', 'U20SM'].includes(canonicalLeagueKey(comp.abbrev, comp.name))) n.set(p.rightsTeamId, (n.get(p.rightsTeamId) ?? 0) + 1)
  }
  const mine = [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]![0]
  const c: any = new Career(data, 2029, mine as any)
  c.startAtOffseason()
  return c
}
const c = summer()
const snap = JSON.stringify(c.exportSnapshot('t', new Date(0).toISOString()))
const fresh = (): any => Career.fromSnapshot(JSON.parse(snap))
const plans = c.prospectSummer.plans as any[]
/** Run a call; `pick` chooses from the ids on the screen. */
function ring(k: any, id: string, pick: (ids: string[], t: any) => string): { thread: any; i: any } {
  expect(k.callProspect(id)).toMatchObject({ ok: true, threadId: `player:${id}` })
  const i = k.interactions.find((x: any) => x.kind === 'prospect' && x.playerId === id)
  let t = k.getPhoneThread(`player:${id}`)
  for (let n = 0; i.status === 'open'; n++) {
    expect(n).toBeLessThan(6)
    for (const o of t.options) expect(o.text).not.toMatch(/\{|undefined|^$/)
    t = k.phoneAnswer(`pi:${i.id}`, pick(t.options.map((o: any) => o.id), t))
  }
  for (const m of t.msgs) expect(m.text).not.toMatch(/\{|undefined/)
  if (process.env.ZP_OUT) appendFileSync(process.env.ZP_OUT, `\n== ${t.name}: ${i.outcome}\n${t.msgs.map((m: any) => (m.call ? `[${m.call}]` : m.note ? `(${m.text})` : `${m.by === 'me' ? 'YOU' : 'HE '}: ${m.text}`)).join('\n')}\n`)
  return { thread: t, i }
}
const second = (ids: string[], k: any, id: string): string => {
  const plan = k.prospectSummer.plans.find((x: any) => x.playerId === id)
  return ids.find((x) => x === `go:${plan.offers[1]?.teamId}`) ?? ids.find((x) => x.startsWith('why:')) ?? ids.find((x) => x.startsWith('give:')) ?? ids[ids.length - 1]!
}

describe('a call to a prospect', () => {
  it('some are talked round and some are not, and he goes where he said', () => {
    const k = fresh()
    let yes = 0, no = 0
    const said = new Map<string, string>()
    for (const plan of plans) {
      if (plan.offers.length < 2) continue
      const { i } = ring(k, plan.playerId, (ids) => ids.find((x) => x.startsWith('ask:')) ?? second(ids, k, plan.playerId))
      const now = k.prospectSummer.plans.find((x: any) => x.playerId === plan.playerId)
      expect(now.advice).toBe(plan.offers[1].teamId)
      const p = k.data.players.get(plan.playerId)
      const d = decide(now.offers, { teamId: now.advice, trust: k.prospectAdviceTrust(p), weight: now.call.weight })!
      if (/is going with/.test(i.outcome)) { yes++; expect(d.offer.teamId).toBe(now.advice) } else { no++; expect(d.offer.teamId).toBe(now.offers[0].teamId) }
      said.set(plan.playerId, d.offer.teamId)
      // one proper call a summer
      expect(k.callProspect(plan.playerId).ok).toBe(true)
      expect(k.interactions.filter((x: any) => x.kind === 'prospect' && x.playerId === plan.playerId)).toHaveLength(1)
    }
    if (process.env.ZP_OUT) appendFileSync(process.env.ZP_OUT, `\nYES ${yes} NO ${no}\n`)
    expect(yes).toBeGreaterThan(0)
    expect(no).toBeGreaterThan(0)
    const before = JSON.stringify([...said])
    const kk = Career.fromSnapshot(JSON.parse(JSON.stringify(k.exportSnapshot('t', new Date(0).toISOString())))) as any
    expect(kk.prospectSummer.plans.every((x: any) => !said.has(x.playerId) || x.call)).toBe(true)
    expect(before.length).toBeGreaterThan(2)
  }, 120_000)

  it('a reason is offered only when it is true, and a signed man never hears about college', () => {
    for (const plan of plans) {
      const p = c.data.players.get(plan.playerId)
      const lean = plan.offers[0]
      for (const o of plan.offers.slice(1)) for (const why of caseFor(p, o, lean)) {
        if (why === 'ice') expect(o.rank).toBeLessThan(lean.rank)
        if (why === 'level') expect(o.strength).toBeGreaterThan(lean.strength)
        if (why === 'school') expect(o.kind).toBe('college')
        if (why === 'settled') expect(o.stay).toBe(true)
        if (why === 'body') expect(lean.kind).toBe('men')
      }
    }
    const k = fresh()
    const plan = plans.find((x) => x.offers.some((o: any) => o.kind === 'college') && x.offers.some((o: any) => !o.stay && o.kind !== 'college'))
    if (plan) {
      const p = k.data.players.get(plan.playerId)
      p.contract = { ...p.contract, entryLevel: { signedAge: p.age, slidesUsed: 0 }, yearsRemaining: 3 }
      expect(k.prospectOffersOf(p).some((o: any) => o.kind === 'college')).toBe(false)
      expect(k.prospectWordsFor(p)).not.toContain('elc')
    }
  })

  it('a promise goes in the ledger with a date, one open at a time, and is judged', () => {
    const k = fresh()
    const [a, b, x] = plans.map((pl) => k.data.players.get(pl.playerId)).filter((p: any) => k.prospectWordsFor(p).includes('elc'))
    const pa = k.giveProspectWord(a, 'elc'), pv = k.giveProspectWord(b, 'visit')
    expect(k.prospectWordsFor(a)).toEqual([])
    expect(promiseDueISO(pa)).toBe(`${k.year + 2}-06-01`)
    expect(promiseDueISO(pv)).toBe(`${k.year + 2}-01-01`)
    for (const pr of [pa, pv]) expect(describePromise(pr).keepRule).toMatch(/^Kept .*\d{4}/)
    const trust = k.prospectAdviceTrust(a), other = k.prospectAdviceTrust(x)
    // Signed: kept that day. Nobody sent: broken on New Year's Day.
    a.contract = { ...a.contract, entryLevel: { signedAge: a.age, slidesUsed: 0 }, yearsRemaining: 3 }
    k.judgeProspectWord(pa, 10)
    expect(pa.status).toBe('kept')
    expect(k.prospectAdviceTrust(a)).toBeGreaterThanOrEqual(trust)
    k.judgeProspectWord(pv, pv.dueDay - 1)
    expect(pv.status).toBe('open')
    k.judgeProspectWord(pv, pv.dueDay)
    expect(pv.status).toBe('broken')
    expect(k.prospectAdviceTrust(x)).toBeLessThan(other)
  }, 60_000)

  it('an assistant, a skipped call and an old save all still resolve', () => {
    const k = fresh()
    const id = plans[0].playerId
    k.callProspect(id)
    const i = k.interactions.find((x: any) => x.kind === 'prospect')
    expect(k.respondToInteraction(i.id, 'leave').ok).toBe(true)
    expect(i.status).toBe('resolved')
    const other = plans.find((x) => x.playerId !== id)!.playerId
    k.callProspect(other)
    const morale = k.data.players.get(other).morale
    k.data.league.season.year++
    k.closeLastSeasonsConversations()
    expect(k.interactions.filter((x: any) => x.kind === 'prospect' && x.status === 'open')).toHaveLength(0)
    expect(k.data.players.get(other).morale).toBe(morale)
  }, 60_000)

  it('every line set is three deep', () => {
    const ids = new Set<string>()
    for (const pool of PROSPECT_CALL_POOLS) {
      const n = new Map<string, number>()
      for (const v of pool) { expect(ids.has(v.id)).toBe(false); ids.add(v.id); const k = JSON.stringify(v.conditions); n.set(k, (n.get(k) ?? 0) + 1) }
      for (const [k, x] of n) expect(x, k).toBeGreaterThanOrEqual(3)
    }
  })
})
