/** The club adviser (docs/handoff/RETIREES-TO-STAFF.md): who can have the job, what he can do for the GM, and where it stops. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import {
  ADVISER_ASK, ADVISER_DEV, ADVISER_END_POOL, ADVISER_HEAD_POOL, ADVISER_NEWS_POOL, adviserChance, adviserReport, CUT_POOL, faultOf, KID_SAW_POOL,
  LEFT_POOL, matchOf, NOT_AGAIN_POOL, STAY_POOL, staysOn, TIE_POOL, TOLD_POOL, type AdviserFault, type AdviserJobKind, type AdviserTie, type KidRead, type SoreAbout,
} from '@engine/league/adviser'
import { seasonsToward, seasonsWorked } from '@engine/league/retireeCareer'
import { MEMORY_NOTES, rememberMorale } from '@engine/league/moraleMemory'

/* eslint-disable @typescript-eslint/no-explicit-any */
const career = (): any => { const data = generateLeague({ seed: 41 }); return new Career(data, 41, data.league.teams[0]!) }
const reload = (c: any): any => Career.fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('t', new Date(0).toISOString()))))
const roster = (c: any): any[] => c.userTeam.roster.map((id: any) => c.data.players.get(id))

/** A retired skater of the GM's club, in its books as a legend, who wants to work. */
function legend(c: any, o: { room?: number; temper?: number; drive?: number; tier?: string; club?: string } = {}): any {
  const p = roster(c).find((x) => x.position !== 'G' && x.retiredYear === undefined)
  const d = o.drive ?? 17
  p.retiredYear = c.year - 4
  p.age = 37
  p.leadership = o.room ?? 90
  p.personality = { ambition: 8, professionalism: d, loyalty: 12, temperament: o.temper ?? 18, determination: d }
  p.stats = Array.from({ length: 10 }, (_, n) => ({
    ...(p.stats[0] ?? {}), season: p.retiredYear - n, teamId: c.userTeamId, gamesPlayed: 80, shutouts: 0,
    ev: { goals: 10, assists: 15 }, pp: { goals: 2, assists: 3 }, pk: { goals: 0, assists: 0 },
  }))
  for (const t of c.data.teams.values()) t.roster = t.roster.filter((id: any) => id !== p.id)
  c.clubStatus.retiredFrom.push([p.id, c.userTeamId])
  c.clubStatus.records.push({ playerId: p.id, name: p.name, teamId: o.club ?? c.userTeamId, tier: o.tier ?? 'legend', reasons: [] })
  c.staffDesk.budget = 90_000_000
  return p
}
function hired(o?: Parameters<typeof legend>[1]): { c: any; a: any } {
  const c = career()
  const a = legend(c, o)
  expect(c.hireAdviser(a.id).ok).toBe(true)
  return { c, a }
}
const kid = (c: any): any => { const k = roster(c).find((x) => x.position !== 'G') ; k.age = 20; return k }
function sore(c: any, kind: any = 'scratched'): any {
  const x = roster(c).filter((p) => p.position !== 'G')[3]
  x.age = 31
  delete x.moraleMemory
  rememberMorale(x, { kind, year: c.year, day: 1, date: `${c.year}-11-12`, note: MEMORY_NOTES.scratched, scale: 2 })
  return x
}
const settle = (c: any, works?: boolean): void => { if (works !== undefined) c.adviser.now.works = works; c.currentDay = c.adviser.now.until; c.tickAdviser() }

describe('who can be the adviser', () => {
  it('a legend of this club, one at a time, inside the staff budget', () => {
    const c = career()
    const fav = legend(c, { tier: 'icon' })
    expect(c.hireAdviser(fav.id).message).toMatch(/legend of this club/)
    const theirs = legend(c, { club: c.data.league.teams[4] })
    expect(c.hireAdviser(theirs.id).ok).toBe(false)
    const a = legend(c)
    const b = legend(c)
    c.staffDesk.budget = 1
    expect(c.hireAdviser(a.id).message).toMatch(/budget/)
    c.staffDesk.budget = 90_000_000
    const before = c.staffBill().staff
    expect(c.getTeamStaffView().adviserMen.map((m: any) => m.playerId)).toContain(a.id)
    expect(c.hireAdviser(a.id).ok).toBe(true)
    expect(c.staffBill().staff - before).toBe(c.adviser.salary)
    expect(c.adviser.salary).toBeLessThanOrEqual(150_000)
    expect(c.hireAdviser(b.id).message).toMatch(/one is enough/)
    expect(c.hireRetiree(a.id, 'scout').ok).toBe(false)
    expect(c.retireeProfileOf(a).job).toMatch(/^Adviser, /)
    expect(c.getRetireeMarket().rows.some((r: any) => r.playerId === a.id)).toBe(false)
  }, 60_000)

  it('a man who said he was finished may say no, once a season', () => {
    let yes = 0
    let no = 0
    for (let i = 0; i < 24; i++) {
      const c = career()
      c.seed = 1000 + i
      const a = legend(c, { drive: 4 })
      if (c.retireePlanOf(a).track !== 'out') continue
      const r = c.hireAdviser(a.id)
      if (r.ok) { yes++; continue }
      no++
      expect(r.message).toContain('"')
      expect(c.hireAdviser(a.id).message).toMatch(/already this season/)
      if (no >= 2 && yes >= 1) break
    }
    expect(yes).toBeGreaterThan(0)
    expect(no).toBeGreaterThan(0)
  }, 120_000)

  it('his seasons as adviser are on his record and make him no better at a bench or a desk', () => {
    const path = [{ role: 'adviser' as const, teamId: 'a', from: 2027, to: 2030 }]
    expect(seasonsWorked(path, 2031)).toBe(0)
    expect(seasonsToward(path, 2031, 'assistantGM')).toBe(0)
    const { c, a } = hired()
    expect(c.retireeProfileOf(a).path[0]).toMatch(/^Adviser, /)
  }, 60_000)
})

describe('the work', () => {
  it('time with a young player: a little faster while it runs, never on top of a mentor, and nothing when it fails', () => {
    const { c, a } = hired()
    const k = kid(c)
    expect(c.giveAdviserJob('kid', k.id).ok).toBe(true)
    c.adviser.now.works = true
    expect(c.adviserDevBonus(k.id)).toBe(ADVISER_DEV)
    expect(ADVISER_DEV).toBeLessThan((Career as any).MENTOR_DEV_BONUS)
    const old = roster(c).find((x) => x.id !== k.id)
    c.mentorships.set(k.id, old.id)
    expect(Math.max(c.mentorshipDevBonus(k.id), c.adviserDevBonus(k.id))).toBe((Career as any).MENTOR_DEV_BONUS)
    expect(c.giveAdviserJob('word', old.id).message).toMatch(/busy with/)
    settle(c, true)
    expect(c.adviserDevBonus(k.id)).toBe(ADVISER_DEV) // what stuck, stuck: the summer reads it too
    expect(c.summerDevModifier(k.id) / c.mentorshipDevBonus(k.id)).toBeLessThanOrEqual(1.15)
    c.adviser.done[0].works = false
    expect(c.adviserDevBonus(k.id)).toBe(1)
    c.adviser.done[0].works = true
    c.data.league.season.year++
    expect(c.adviserDevBonus(k.id)).toBe(1)
    c.data.league.season.year--
    expect(c.adviser.done[0].text).toContain(k.name)
    const mail = c.newsItems?.find?.((n: any) => n.body === c.adviser.done[0].text) ?? c.news?.find?.((n: any) => n.body === c.adviser.done[0].text)
    expect(mail.speaker).toBe(a.name)
  }, 60_000)

  it('a quiet word takes the edge off, less so a broken promise, and a failure changes nothing', () => {
    const { c } = hired()
    const pull = (x: any): number => x.moraleMemory[0].weight
    const x = sore(c)
    const was = pull(x)
    expect(c.giveAdviserJob('word', x.id).ok).toBe(true)
    settle(c, true)
    expect(pull(x)).toBeCloseTo(was * 0.5)
    expect(c.giveAdviserJob('word', x.id).ok).toBe(false)
    c.adviser.done = []
    const y = sore(c, 'brokenPromise')
    const w = pull(y)
    c.giveAdviserJob('word', y.id)
    settle(c, false)
    expect(pull(y)).toBe(w)
    c.adviser.done = []
    c.giveAdviserJob('word', y.id)
    settle(c, true)
    expect(pull(y)).toBeCloseTo(w * 0.8)
  }, 60_000)

  it('a talk needs something in common, moves the ask two percent, and never stacks on another discount', () => {
    const { c, a } = hired()
    const x = roster(c).find((p) => p.position === a.position)
    x.contract.yearsRemaining = 1
    c.pastJanuaryFirst = () => true
    if (c.negotiationKindFor(x.id) !== 'extension') throw new Error('no extension to talk about')
    const ask = (): number => { c.negotiations.delete(x.id); c.startNegotiation(x.id); return c.negotiations.get(x.id).ask.salary }
    const plain = ask()
    expect(c.giveAdviserJob('talk', x.id).message).toMatch(/no business/) // his agent is at the table already
    c.negotiations.delete(x.id)
    const r = c.giveAdviserJob('talk', x.id)
    expect(r.message).toContain(x.name)
    c.adviser.done[0].works = false
    expect(ask()).toBe(plain)
    c.adviser.done[0].works = true
    expect(ask() / plain).toBeGreaterThan(ADVISER_ASK - 0.02)
    expect(ask()).toBeLessThan(plain)
    c.extensionDiscounts.push({ playerId: x.id, year: c.year, mult: 0.9, note: '' })
    const both = ask()
    c.adviser.done[0].works = false
    expect(both).toBe(ask())
  }, 60_000)

  it('leans a free agent by no more than the limit every other reason shares', () => {
    const { c, a } = hired()
    const f = roster(c).find((p) => p.id !== a.id)
    const plain = c.faUserEdge(f)
    c.adviser.done.unshift({ kind: 'talk', playerId: f.id, year: c.year, works: true, dateISO: '', text: '' })
    expect(c.faUserEdge(f) - plain).toBeCloseTo(0.01)
    c.gmRep.standing = 100
    c.cq.identity.labels = ['playersGm']
    expect(c.faUserEdge(f)).toBeLessThanOrEqual(0.04)
    c.data.league.season.year++
    expect(c.adviserWon(f.id)).toBe(false)
  }, 60_000)

  it('the list gives a true reason beside a man, and the best match comes first', () => {
    const { c, a } = hired()
    const [k, j, far] = roster(c).filter((p) => p.position !== 'G').slice(0, 3)
    for (const x of roster(c)) x.birthplace = 'Umeå, SWE'
    for (const x of [k, j, far]) { x.age = 20; x.personality.professionalism = 10 }
    a.birthplace = 'Windsor, ON'
    k.birthplace = 'Windsor, ON'
    j.birthplace = 'London, ON'
    const men = c.adviserMenFor('kid', a, c.adviser).men
    const at = (x: any): number => men.findIndex((m: any) => m.playerId === x.id)
    const keys = (x: any): string[] => (men[at(x)].reasons ?? []).map((r: any) => r.key)
    expect(keys(k)).toContain('town')
    expect(keys(j)).toContain('region')
    expect(keys(far)).not.toContain('region')
    expect(at(k)).toBeLessThan(at(j))
    // The kind of player: a hitter and a hitter, and only when it stands out.
    for (const x of [a, k]) { x.position = 'D'; Object.assign(x.composites, { hitting: 95, scoring: 50, playmaking: 50, skating: 50, defensiveZone: 50 }) }
    Object.assign(j.composites, { hitting: 60, scoring: 60, playmaking: 60, skating: 60, defensiveZone: 60 })
    const again = c.adviserMenFor('kid', a, c.adviser).men
    expect(again.find((m: any) => m.playerId === k.id).reasons.map((r: any) => r.key)).toContain('hitters')
  }, 60_000)

  it('three jobs a season, and a man who leaves before he is finished does not cost one', () => {
    const { c } = hired()
    const kids = roster(c).filter((p) => p.position !== 'G').slice(0, 5)
    kids.forEach((k) => { k.age = 20 })
    c.giveAdviserJob('kid', kids[0].id)
    c.userTeam.roster = c.userTeam.roster.filter((id: any) => id !== kids[0].id)
    c.tickAdviser()
    expect(c.adviser.now).toBeUndefined()
    expect(c.adviser.done[0].cut).toBe(true)
    for (const k of kids.slice(1, 4)) { expect(c.giveAdviserJob('kid', k.id).ok).toBe(true); settle(c) }
    expect(c.giveAdviserJob('kid', kids[4].id).message).toMatch(/three jobs/)
    expect(c.getTeamStaffView().adviser.left).toBe(0)
  }, 60_000)
})

describe('how it ends', () => {
  it('he goes when his deal is up or he was never used, and the GM pays what is left when he ends it himself', () => {
    const { c, a } = hired()
    expect(c.letAdviserGo().message).toMatch(/paid until/)
    expect(c.adviser).toBeNull()
    expect(c.hireAdviser(a.id).ok).toBe(false) // no second set of jobs by firing him and calling again
    expect(c.getTeamStaffView().adviserMen).toBeUndefined()
    expect(c.staffDesk.owed.some((o: any) => o.role === 'adviser')).toBe(true)
    const b = hired()
    b.c.phase = 'offseason'
    b.c.adviser.through = b.c.year
    b.c.adviserSummer()
    expect(b.c.adviser).toBeNull()
    expect(staysOn(3, 45, 0.6)).toBe(true)
    expect(staysOn(0, 45, 0.6)).toBe(false)
  }, 60_000)

  it('one ask, in the last season', () => {
    const { c } = hired()
    expect(c.askAdviserToStay().message).toMatch(/signed for next season/)
    c.adviser.through = c.year
    const r = c.askAdviserToStay()
    expect(c.adviser.through).toBe(r.ok ? c.year + 1 : c.year)
    c.adviser.through = c.year
    expect(c.askAdviserToStay().message).toMatch(/already/)
  }, 60_000)

  it('survives a save, and a save without one loads', () => {
    const { c } = hired()
    c.giveAdviserJob('kid', kid(c).id)
    const k = reload(c)
    expect(k.adviser).toEqual(c.adviser)
    expect(k.getTeamStaffView().adviser.now.kind).toBe('kid')
    const snap = JSON.parse(JSON.stringify(c.exportSnapshot('t', new Date(0).toISOString())))
    delete snap.adviser
    const old = Career.fromSnapshot(snap) as any
    expect(old.adviser).toBeNull()
    expect(old.getTeamStaffView().adviser).toBeUndefined()
  }, 60_000)
})

describe('what he is like', () => {
  const good = { room: 0.9, sense: 0.7, ambition: 0.5, pro: 0.9, temper: 0.9 }
  const poor = { room: 0.2, sense: 0.2, ambition: 0.5, pro: 0.2, temper: 0.1 }
  const other = { temperament: 10, professionalism: 10 }
  it('a hot head is worse at it, and nobody is certain either way', () => {
    for (const kind of ['kid', 'talk', 'word'] as const) {
      expect(adviserChance(kind, good, other)).toBeGreaterThan(adviserChance(kind, poor, other) + 0.1)
      expect(adviserChance(kind, good, { temperament: 20, professionalism: 20, common: ['mates', 'country', 'position'] })).toBeLessThanOrEqual(0.62)
      expect(adviserChance(kind, poor, { temperament: 1, professionalism: 1 })).toBeGreaterThanOrEqual(0.33)
    }
    expect(faultOf('word', poor)).toBe('temper')
    expect(faultOf('word', good)).toBe('other')
  })
  it('a good match beats a poor one, whoever the adviser is, and by enough to be worth choosing', () => {
    const middling = { room: 0.6, sense: 0.6, ambition: 0.5, pro: 0.6, temper: 0.6 }
    for (const kind of ['kid', 'talk', 'word'] as const) {
      const well = { temperament: 14, professionalism: 14, common: ['mates' as const] }
      const badly = { temperament: 8, professionalism: 8 }
      for (const r of [good, middling, poor]) expect(adviserChance(kind, r, well)).toBeGreaterThan(adviserChance(kind, r, badly) + 0.12)
      expect(adviserChance(kind, middling, well)).toBeGreaterThanOrEqual(0.55)
      expect(adviserChance(kind, middling, badly)).toBeLessThanOrEqual(0.4)
      expect(matchOf(kind, well)).toBeGreaterThan(matchOf(kind, badly))
    }
  })
  it('a failed job leaves something behind, a good one does not need to', () => {
    const f = { key: 'k', who: 'Sam Field', fault: 'other' as const, kind: 'talk' as const, tie: 'mates' as const }
    expect(adviserReport({ ...f, works: false, leaves: { left: 'lean', club: 'the Rovers' } })).toContain('the Rovers')
    expect(adviserReport({ ...f, works: false, own: true, leaves: { left: 'price', pay: '$2.1 million', years: 'three years' } })).toMatch(/\$2\.1 million.*three years|three years.*\$2\.1 million/)
    expect(adviserReport({ ...f, works: true, leaves: { left: 'lean', club: 'the Rovers' } })).not.toContain('Rovers')
  })
  it('every report is whole: no empty slot, no rating, no em dash', () => {
    const texts: string[] = []
    const base = { key: 'k', who: 'Sam Field' }
    const faults: AdviserFault[] = ['temper', 'room', 'pro', 'other']
    for (let i = 0; i < 12; i++) for (const works of [true, false]) for (const fault of faults) {
      const f = { ...base, key: `k${i}`, works, fault }
      if (fault !== 'pro') {
        for (const tie of ['mates', 'town', 'city', 'country', 'position'] as AdviserTie[]) for (const own of [true, false]) texts.push(adviserReport({ ...f, kind: 'talk', tie, own, rivals: i % 3 }))
        for (const about of ['ice', 'word', 'deal', 'ignored', 'friend', 'press', 'letter', 'else'] as SoreAbout[]) texts.push(adviserReport({ ...f, kind: 'word', about }))
      }
      for (const read of ['pro', 'loose', 'hot', 'hungry', 'sore', 'plain', 'dim'] as KidRead[]) texts.push(adviserReport({ ...f, kind: 'kid', kid: read }))
    }
    for (const x of texts) {
      expect(x).not.toMatch(/[{}]|undefined|—|\s{2}/)
      expect(x.split(/[.?] /).length).toBeGreaterThanOrEqual(2)
      expect(x).toMatch(/^".+"$/)
      expect(x).toContain('Sam Field')
    }
  })
  it('no line is the only one for its moment', () => {
    for (const pool of [KID_SAW_POOL, ADVISER_END_POOL, TIE_POOL, TOLD_POOL, CUT_POOL, ADVISER_HEAD_POOL, ADVISER_NEWS_POOL, STAY_POOL, NOT_AGAIN_POOL, LEFT_POOL]) {
      const by = new Map<string, number>()
      for (const w of pool) by.set(JSON.stringify(w.conditions), (by.get(JSON.stringify(w.conditions)) ?? 0) + 1)
      for (const [k, n] of by) expect(n, k).toBeGreaterThanOrEqual(3)
    }
    const kinds: AdviserJobKind[] = ['kid', 'talk', 'word']
    expect(new Set(ADVISER_HEAD_POOL.map((w) => w.conditions!.kind))).toEqual(new Set(kinds))
  })
})
