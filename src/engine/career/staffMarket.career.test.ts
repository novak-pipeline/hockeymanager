/** The staff Job Market in a career (queue 11b). */
import { describe, expect, it } from 'vitest'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from './career'
import { heardSheet, staffSheet } from './staffMarket'

/* eslint-disable @typescript-eslint/no-explicit-any */
const fresh = (seed = 77): any => { const data = generateFictionalWorld({ seed }); return new Career(data, seed, data.league.teams[4]!) }
const json = (x: any): any => JSON.parse(JSON.stringify(x))

describe('the staff job market', () => {
  it('has men for every job, each with a sheet and a price in range; looking changes nothing', () => {
    const c = fresh()
    const before = json(c.staffDesk)
    const v = c.getStaffMarket()
    expect(json(c.getStaffMarket())).toEqual(json(v))
    expect(json(c.staffDesk)).toEqual(before)
    for (const role of ['headCoach', 'assistantGM', 'assistantCoach', 'scout', 'physio', 'dataAnalyst']) expect(v.rows.filter((r: any) => r.role === role).length, role).toBeGreaterThan(2)
    expect(new Set(v.rows.map((r: any) => r.id)).size).toBe(v.rows.length)
    for (const r of v.rows) {
      expect(Object.keys(r.attributes).length).toBeGreaterThan(2)
      for (const a of Object.values(r.attributes) as number[]) { expect(a).toBeGreaterThanOrEqual(1); expect(a).toBeLessThanOrEqual(20) }
      if (r.role === 'scout') { expect(r.ask).toBeGreaterThanOrEqual(85_000); expect(r.ask).toBeLessThanOrEqual(205_000) }
      if (r.role === 'headCoach') expect(r.ask).toBeLessThanOrEqual(v.coachCeiling)
    }
  })

  it('a lower offer gets an answer that is kept, his number comes down, and he signs at it', () => {
    const c = fresh()
    const r = c.getStaffMarket().rows.find((x: any) => x.role === 'headCoach')
    const no = c.offerStaffJob(r.id, Math.round(r.ask * 0.87), r.years)
    expect(no.ok).toBe(true)
    expect(no.signed).toBe(false)
    expect(no.message).not.toMatch(/[{}]|undefined/)
    const kept = Career.fromSnapshot(json(c.exportSnapshot('s', new Date(0).toISOString()))) as any
    const again = kept.getStaffMarket().rows.find((x: any) => x.id === r.id)
    expect(again.talk.said).toBe(no.message)
    expect(again.ask).toBeLessThan(r.ask)
    const yes = kept.offerStaffJob(r.id, again.ask, again.years)
    expect(yes.signed).toBe(true)
    const coach = kept.getTeamStaff(kept.userTeamId).headCoach
    expect(coach.id).toBe(r.id)
    expect(coach.contract).toMatchObject({ salary: again.ask, through: kept.dealYear + again.years - 1 })
    expect(kept.getStaffMarket().rows.some((x: any) => x.id === r.id)).toBe(false)
  })

  it('a full scouting department needs a name; with one, the new man takes his chair', () => {
    const c = fresh()
    const team = c.getTeamStaff(c.userTeamId)
    c.staffDesk.budget = 9_000_000
    for (let i = 0; team.scouts.length < c.maxScouts() && i < 20; i++) {
      const s = c.getStaffMarket().rows.find((x: any) => x.role === 'scout' && !x.former)
      expect(c.offerStaffJob(s.id, s.ask, s.years).signed).toBe(true)
    }
    const s = c.getStaffMarket().rows.find((x: any) => x.role === 'scout' && !x.former)
    expect(c.offerStaffJob(s.id, s.ask, s.years).ok).toBe(false)
    const out = team.scouts[0]
    expect(c.offerStaffJob(s.id, s.ask, s.years, out.id).signed).toBe(true)
    expect(team.scouts.map((m: any) => m.id)).toContain(s.id)
    expect(team.scouts).not.toContain(out)
    const hired = team.scouts.find((m: any) => m.id === s.id)
    expect(hired.startedYear).toBe(c.dealYear - s.seasons)
  })

  it('the budget says no before he does, and no offer is used up', () => {
    const c = fresh()
    c.staffDesk.budget = 0
    const r = c.getStaffMarket().rows.find((x: any) => x.role === 'assistantGM')
    expect(c.offerStaffJob(r.id, r.ask, r.years)).toMatchObject({ ok: false, signed: false })
    expect(c.staffDesk.jobTalks?.cases ?? []).toHaveLength(0)
  })

  it('what the league says is near the truth and not the truth', () => {
    const c = fresh()
    const off: number[] = []
    for (const t of c.data.league.teams) for (const m of c.getTeamStaff(t).scouts) {
      const real = staffSheet(m) as Record<string, number>
      for (const [k, v] of Object.entries(heardSheet(m))) off.push((v as number) - real[k]!)
    }
    expect(Math.max(...off.map(Math.abs))).toBeLessThanOrEqual(3)
    expect(off.filter((x) => x !== 0).length).toBeGreaterThan(off.length * 0.4)
  })
})
