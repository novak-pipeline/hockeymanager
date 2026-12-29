/** Staff deals in a career (docs/STAFF-CONTRACTS.md): the window, both choices, doing nothing, the AGM, old saves. */
import { describe, expect, it } from 'vitest'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
const fresh = (seed = 77): any => { const data = generateFictionalWorld({ seed }); return new Career(data, seed, data.league.teams[4]!) }
/** Put the career in the June window without playing the year: every man named in `up` is out of contract. */
function june(c: any, up: (m: any) => boolean): void {
  c.phase = 'offseason'
  c.offseason = { stage: 'awards', summerBeat: 1, log: [], awards: [] }
  for (const m of c.myStaff()) m.contract.through = up(m) ? c.year : c.year + 2
  c.openStaffWindow(true)
}
const desk = (c: any): any => c.staffDesk
const json = (x: any): any => JSON.parse(JSON.stringify(x))

describe('staff deals in a career', () => {
  it('everybody in the league has a deal from day one, the same one every time', () => {
    const c = fresh()
    for (const t of c.data.league.teams) for (const m of (Career as any).allStaff(c.getTeamStaff(t))) expect(m.contract.salary).toBeGreaterThan(50_000)
    expect(json(fresh().myStaff().map((m: any) => m.contract))).toEqual(json(c.myStaff().map((m: any) => m.contract)))
    const b = c.staffBill()
    expect(b.staff).toBeLessThan(desk(c).budget)
  })

  it('looking at the screen changes nothing', () => {
    const c = fresh()
    june(c, () => true)
    const before = json(desk(c))
    c.getStaffDeals(); c.getStaffDeals()
    expect(json(desk(c))).toEqual(before)
  })

  it('renew, let go and replace all work, and the money lands in the books', () => {
    const c = fresh()
    june(c, (m) => m.role !== 'headCoach')
    const mails = c.news.filter((n: any) => n.action?.screen === 'staffDeals')
    expect(mails).toHaveLength(1)
    expect(mails[0].body).not.toMatch(/[{}]|undefined/)
    const scout = c.getStaffDeals().rows.find((r: any) => r.role === 'scout')
    const r = c.offerStaffDeal(scout.id, scout.talk.ask, scout.talk.years)
    expect(r.signed).toBe(true)
    expect(c.myStaff().find((m: any) => m.id === scout.id).contract).toMatchObject({ salary: scout.talk.ask, through: c.dealYear + scout.talk.years - 1 })
    const other = c.getStaffDeals().rows.find((x: any) => x.role === 'scout' && x.talk)
    const total = c.getFinances().staff.total
    expect(c.letStaffGo(other.id).ok).toBe(true)
    expect(c.getFinances().staff.total).toBe(total - other.pay)
    expect(desk(c).owed).toHaveLength(0) // his deal was up: nothing is owed
    const agm = c.getStaffDeals().rows.find((x: any) => x.role === 'assistantGM')
    expect(c.letStaffGo(agm.id).ok).toBe(false)
    const cand = c.getStaffDeals().market.assistantGM[0]
    expect(c.hireStaff('assistantGM', cand.id, agm.id).ok).toBe(true)
    expect(c.getTeamStaff(c.userTeamId).assistantGM.id).toBe(cand.id)
  })

  it('a man let go mid-deal is still paid', () => {
    const c = fresh()
    june(c, () => false)
    expect(desk(c).cases).toHaveLength(0)
    const s = c.getStaffDeals().rows.find((r: any) => r.role === 'scout')
    const left = c.staffBill()
    c.letStaffGo(s.id)
    const after = c.staffBill()
    expect(after.owedStaff).toBe(s.pay)
    expect(after.staff + after.owedStaff).toBe(left.staff + left.owedStaff)
  })

  it('nobody acts: a man another club called about leaves, the rest stay without a deal, and no job is empty', () => {
    const c = fresh()
    june(c, () => true)
    for (const k of desk(c).cases) {
      const m = c.myStaff().find((x: any) => x.id === k.staffId)
      if (['scout', 'assistantCoach', 'assistantGM'].includes(m.role)) k.suitor = c.data.league.teams.find((t: string) => t !== c.userTeamId)
      else delete k.suitor
    }
    const head = c.getTeamStaff(c.userTeamId).headCoach.id
    c.closeStaffWindow()
    const ts = c.getTeamStaff(c.userTeamId)
    expect(ts.headCoach.id).toBe(head)
    expect(ts.headCoach.contract.noDeal).toBe(true)
    expect(ts.assistantGM.contract.standIn).toBe(true)
    expect(ts.scouts.length).toBeGreaterThan(0)
    expect(ts.assistantCoaches.length).toBeGreaterThan(0)
    expect(desk(c).emptyDesks.length).toBeGreaterThan(0)
    const chairs = desk(c).emptyDesks.length + ts.scouts.length + ts.assistantCoaches.length
    c.offseason.stage = 'freeAgency'
    c.coverStaffDesks()
    expect(ts.scouts.length + ts.assistantCoaches.length).toBe(chairs)
    // A man without a deal can be signed any day.
    const row = c.getStaffDeals().rows.find((r: any) => r.id === head)
    expect(row.status).toBe('noDeal')
    expect(c.offerStaffDeal(head, row.talk.ask, row.talk.years).signed).toBe(true)
  })

  it('the assistant GM settles everything in one go, with one mail, and his own deal through the owner', () => {
    const c = fresh()
    c.setStaffDealsMode('agm')
    june(c, () => true)
    expect(desk(c).cases).toHaveLength(0)
    const mails = c.news.filter((n: any) => n.action?.screen === 'staffDeals')
    expect(mails).toHaveLength(1)
    expect(mails[0].body).toContain('The owner did mine')
    expect(c.staffBill().staff).toBeLessThanOrEqual(desk(c).budget)
    c.closeStaffWindow()
    expect(c.news.filter((n: any) => n.action?.screen === 'staffDeals')).toHaveLength(1)
  })

  it('a club whose GM was let go in June settles its own staff', () => {
    const c = fresh()
    c.phase = 'offseason'
    c.offseason = { stage: 'resign', summerBeat: 4, log: [], awards: [] }
    for (const m of c.myStaff()) m.contract.through = c.year
    c.closeStaffWindow()
    for (const m of c.myStaff()) expect(m.contract.through).toBeGreaterThanOrEqual(c.dealYear)
  })

  it('the budget says no in plain words', () => {
    const c = fresh()
    june(c, () => true)
    desk(c).budget = c.staffBill().staff
    const row = c.getStaffDeals().rows.find((r: any) => r.role === 'scout' && r.talk.ask > r.pay)
    if (!row) return
    const r = c.offerStaffDeal(row.id, row.talk.ask, row.talk.years)
    expect(r.ok).toBe(false)
    expect(r.message).toMatch(/budget/)
  })

  it('a save round-trips, and a save from before staff deals gets them on load', () => {
    const c = fresh()
    c.letStaffGo(c.getStaffDeals().rows.find((r: any) => r.role === 'scout').id)
    const snap = json(c.exportSnapshot('s', new Date(0).toISOString()))
    const back: any = Career.fromSnapshot(json(snap))
    expect(json(back.getStaffDeals())).toEqual(json(c.getStaffDeals()))
    const old = json(snap)
    delete old.staffDesk
    for (const [, ts] of old.teamStaff) for (const m of (Career as any).allStaff(ts)) delete m.contract
    const o: any = Career.fromSnapshot(old)
    const terms = o.myStaff().map((m: any) => m.contract.through - o.year)
    expect(Math.min(...terms)).toBeGreaterThanOrEqual(0)
    expect(new Set(terms).size).toBeGreaterThan(1)
    expect(desk(o).budget).toBeGreaterThan(o.staffBill().staff)
  })

  it('the other clubs move some men every July and never lose one: the same seats by opening night, no man in two of them', () => {
    const c = fresh()
    june(c, () => false)
    const seats = (): number[] => c.data.league.teams.map((t: string) => { const q = c.getTeamStaff(t); return q.assistantCoaches.length * 100 + q.scouts.length * 10 + q.physios.length })
    const before = seats()
    for (const t of c.data.league.teams) for (const m of (Career as any).allStaff(c.getTeamStaff(t))) if (t !== c.userTeamId && m.contract.through % 2 === 0) m.contract.through = c.year
    c.closeStaffWindow()
    expect(c.staffMovesLog.left).toBeGreaterThan(0)
    // The clubs hire off the market over the summer: until then a seat is filled or it is an open chair, never lost.
    const open = (): number[] => c.data.league.teams.map((t: string) => (desk(c).chairs ?? []).filter((x: any) => x.club === t && !x.holds).reduce((n: number, x: any) => n + ({ assistantCoach: 100, scout: 10, physio: 1 } as any)[x.role], 0))
    const now = open()
    expect(seats().map((n, i) => n + now[i]!)).toEqual(before)
    c.closeClubChairs()
    expect(desk(c).chairs).toHaveLength(0)
    expect(seats()).toEqual(before)
    const all = c.data.league.teams.flatMap((t: string) => (Career as any).allStaff(c.getTeamStaff(t)).map((m: any) => m.id))
    expect(new Set(all).size).toBe(all.length)
    for (const m of desk(c).market) expect(all).not.toContain(m.id)
  })
})
