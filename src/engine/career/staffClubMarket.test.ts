/** One staff market for everybody (docs/STAFF-CONTRACTS.md): the other clubs hire off the GM's own list, by the same rules. */
import { describe, expect, it } from 'vitest'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from './career'
import { barAfter, clubPull, exitDate, fitPoints, plusDays, seenRating } from './staffClubMarket'

/* eslint-disable @typescript-eslint/no-explicit-any */
const fresh = (seed = 77): any => { const data = generateFictionalWorld({ seed }); return new Career(data, seed, data.league.teams[4]!) }
const json = (x: any): any => JSON.parse(JSON.stringify(x))
const all = (c: any, t: string): any[] => (Career as any).allStaff(c.getTeamStaff(t))
/** The summer after the draft, with nobody's deal settled yet. */
function summer(c: any): void {
  c.phase = 'offseason'
  c.offseason = { stage: 'freeAgency', summerBeat: 9, log: [], awards: [], faDay: 0 }
  c.staffDesk.exitsFor = c.year
}
/** Every other club gets a chance on `role`: `club` has an empty chair since `since`. */
const chair = (c: any, club: string, role: string, since: string, holds?: string): void => { c.staffDesk.chairs = [...(c.staffDesk.chairs ?? []), { club, role, since, ...(holds ? { holds } : {}) }] }
const other = (c: any, i = 0): string => c.otherClubs()[i]
const onList = (c: any): string[] => c.getStaffMarket().rows.map((r: any) => r.id)
const nobodyTwice = (c: any): void => {
  const ids = c.data.league.teams.flatMap((t: string) => all(c, t).map((m) => m.id))
  expect(new Set(ids).size).toBe(ids.length)
  for (const m of [...c.staffDesk.market, ...c.coachMarket.map((e: any) => e.coach)]) expect(ids).not.toContain(m.id)
}

describe('how a club chooses', () => {
  it('sees a man roughly right, a sharp office closer than a dull one, and never the same as the next club', () => {
    const off = (j: number): number => { let s = 0; for (let i = 0; i < 400; i++) s += Math.abs(seenRating(`t${i % 32}`, { id: `m${i}`, rating: 60 }, j) - 60); return s / 400 }
    expect(off(90)).toBeLessThan(off(45))
    expect(off(90)).toBeGreaterThan(0.5)
    expect(seenRating('t1', { id: 'a', rating: 60 }, 60)).not.toBe(seenRating('t2', { id: 'a', rating: 60 }, 60))
  })

  it('money, the table and the office all make a club more attractive; a chair left empty lowers the bar', () => {
    const base = { revenueShare: 1, place: 16, clubs: 32, office: 60 }
    expect(clubPull({ ...base, revenueShare: 1.3 })).toBeGreaterThan(clubPull(base))
    expect(clubPull({ ...base, place: 2 })).toBeGreaterThan(clubPull(base))
    expect(clubPull({ ...base, office: 85 })).toBeGreaterThan(clubPull(base))
    expect(barAfter(4, 0.5)).toBeLessThan(barAfter(0, 0.5))
  })

  it('a specialty nobody on the staff has is worth something; leaving days fall between April and the middle of July', () => {
    expect(fitPoints({ role: 'scout', specialty: 'Finland' }, [{ role: 'scout', specialty: 'Canada' }])).toBeGreaterThan(0)
    expect(fitPoints({ role: 'scout', specialty: 'Canada' }, [{ role: 'scout', specialty: 'Canada' }])).toBe(0)
    for (const r of [0, 0.5, 0.999]) { const d = exitDate('2027-04-18', r); expect(d > '2027-04-18' && d <= '2027-07-15').toBe(true) }
  })
})

describe('the other clubs on the GM\'s list', () => {
  it('a club with an empty chair signs a man off it: he is on its staff page, off the list, and in the strip', () => {
    const c = fresh()
    summer(c)
    const club = other(c)
    const seats = c.getTeamStaff(club).scouts.length
    const gone = c.getTeamStaff(club).scouts.pop()
    c.staffToMarket(gone, 'Old Club')
    const before = onList(c)
    const today = c.todayISO()
    chair(c, club, 'scout', plusDays(today, -60))
    c.clubsShop(today, true)
    const now = c.getTeamStaff(club).scouts
    expect(now).toHaveLength(seats)
    const man = now.at(-1)
    expect(before).toContain(man.id)
    expect(man.contract.through).toBeGreaterThan(c.year)
    expect(onList(c)).not.toContain(man.id)
    expect(JSON.stringify(c.getTeamStaffView(club))).toContain(man.name)
    expect(c.getStaffMarket().taken[0]).toMatchObject({ id: man.id, role: 'scout' })
    expect(c.staffDesk.chairs).toHaveLength(0)
    nobodyTwice(c)
  })

  it('the man he replaces comes onto the list with his last club named; the only man in a job works until then', () => {
    const c = fresh()
    summer(c)
    const club = other(c, 3)
    const old = c.getTeamStaff(club).assistantGM
    old.startedYear = c.year - 5
    c.staffDesk.exits = [{ club, id: old.id, on: c.todayISO() }]
    c.runStaffExits(c.todayISO())
    expect(c.getTeamStaff(club).assistantGM).toBe(old)
    expect(onList(c)).not.toContain(old.id)
    c.clubsShop(c.todayISO(), true)
    expect(c.getTeamStaff(club).assistantGM.id).not.toBe(old.id)
    expect(c.getStaffMarket().rows.find((r: any) => r.id === old.id).was).toBe(c.data.teams.get(club).name)
    nobodyTwice(c)
  })

  it('in the spring a club swaps a weak man whose deal is up for a clearly better one, and keeps a good one', () => {
    const c = fresh()
    summer(c)
    const club = other(c, 6)
    for (const t of c.otherClubs()) for (const m of all(c, t)) m.contract.through = c.year + 2
    const weak = c.getTeamStaff(club).physios[0]
    Object.assign(weak, { rating: 40, startedYear: c.year - 3 })
    weak.contract.through = c.year
    const good = c.getTeamStaff(other(c, 7)).physios[0]
    Object.assign(good, { rating: 90 })
    good.contract.through = c.year
    for (const m of c.staffDesk.market) if (m.role === 'physio') m.rating = 80
    let day = `${c.year + 1}-05-01`
    for (let i = 0; i < 8; i++) { day = plusDays(day, 7); c.springUpgrades(day) }
    expect(all(c, club)).not.toContain(weak)
    expect(c.staffDesk.market.find((m: any) => m.id === weak.id).lastClub).toBe(c.data.teams.get(club).name)
    expect(all(c, other(c, 7))).toContain(good)
    nobodyTwice(c)
  })

  it('a head coach comes off the list, and the one he follows goes onto it', () => {
    const c = fresh()
    const club = other(c, 2)
    const old = c.getTeamStaff(club).headCoach
    const listed = new Set(c.ensureCoachMarket().map((e: any) => e.coach.id))
    c.applyCoachFiring({ teamId: club, coachId: old.id, coachName: old.name, headline: 'x', body: 'y.', category: 'league' }, 1, 'midseason')
    const now = c.getTeamStaff(club).headCoach
    expect(listed.has(now.id)).toBe(true)
    expect(now.profile).toBeTruthy()
    expect(c.getStaffMarket().rows.find((r: any) => r.id === old.id).was).toBe(c.data.teams.get(club).name)
    nobodyTwice(c)
  })

  it('a man the GM is talking to gets a week, says so, and is never signed on a day the GM talked to him', () => {
    const c = fresh()
    summer(c)
    const today = c.todayISO()
    const club = other(c, 1)
    // One assistant GM on the whole list, so the club has to want him.
    const one = c.staffDesk.market.find((m: any) => m.role === 'assistantGM')
    c.staffDesk.market = c.staffDesk.market.filter((m: any) => m.role !== 'assistantGM' || m === one)
    const row = c.getStaffMarket().rows.find((r: any) => r.id === one.id)
    c.staffDesk.budget = 9_000_000
    c.offerStaffJob(row.id, Math.round(row.ask * 0.86), row.years)
    chair(c, club, 'assistantGM', plusDays(today, -60), c.getTeamStaff(club).assistantGM.id)
    for (let i = 0; i < 40 && !c.staffDesk.jobTalks.cases[0].rival; i++) c.clubsShop(plusDays(today, i), false)
    expect(c.staffDesk.jobTalks.cases[0].rival).toMatchObject({ club })
    expect(onList(c)).toContain(one.id)
    const talk = c.getStaffMarket().rows.find((r: any) => r.id === one.id).talk
    expect(talk.rival.line).not.toMatch(/[{}]|undefined/)
    const by = c.staffDesk.jobTalks.cases[0].rival.by
    c.sendStaffWord()
    const mails = c.news.filter((n: any) => n.action?.screen === 'jobMarket')
    expect(mails).toHaveLength(1)
    expect(`${mails[0].headline} ${mails[0].body}`).not.toMatch(/[{}]|undefined/)
    // A save in the middle of it keeps the offer.
    const back: any = Career.fromSnapshot(json(c.exportSnapshot('s', new Date(0).toISOString())))
    expect(json(back.staffDesk)).toEqual(json(c.staffDesk))
    c.settleRivals(by)
    expect(onList(c)).toContain(one.id)
    c.staffDesk.jobTalks.cases[0].talkedOn = plusDays(by, 1)
    c.settleRivals(plusDays(by, 1))
    expect(onList(c)).toContain(one.id)
    c.settleRivals(plusDays(by, 2))
    expect(c.getTeamStaff(club).assistantGM.id).toBe(one.id)
    c.sendStaffWord()
    expect(c.news.filter((n: any) => n.action?.screen === 'jobMarket')).toHaveLength(2)
    nobodyTwice(c)
  })

  it('a starred man who signs elsewhere is worth one mail; anybody else is not', () => {
    const c = fresh()
    summer(c)
    const club = other(c)
    const [a, b] = c.staffDesk.market.filter((m: any) => m.role === 'scout')
    expect(c.starStaffMan(a.id).ok).toBe(true)
    expect(c.getStaffMarket().rows.find((r: any) => r.id === a.id).starred).toBe(true)
    c.seatAtClub(club, b, c.todayISO())
    c.sendStaffWord()
    expect(c.news.filter((n: any) => n.action?.screen === 'jobMarket')).toHaveLength(0)
    c.seatAtClub(club, a, c.todayISO())
    c.sendStaffWord()
    const mails = c.news.filter((n: any) => n.action?.screen === 'jobMarket')
    expect(mails).toHaveLength(1)
    expect(mails[0].body).toContain(a.name)
    expect(c.staffDesk.short).toHaveLength(0)
  })

  it('a man the GM let go comes off his bill the day another club signs him, and not before', () => {
    const c = fresh()
    const out = c.getTeamStaff(c.userTeamId).scouts[0]
    out.contract.through = c.year + 3
    expect(c.letStaffGo(out.id).ok).toBe(true)
    expect(c.staffDesk.owed).toHaveLength(1)
    c.seatAtClub(other(c), c.staffDesk.market.find((m: any) => m.id === out.id), c.todayISO())
    expect(c.staffDesk.owed).toHaveLength(0)
    expect(c.getStaffMarket().taken[0].ours).toBe(true)
  })

  it('the assistant GM fills an empty chair only when the staff is his to look after', () => {
    const c = fresh()
    summer(c)
    const team = c.getTeamStaff(c.userTeamId)
    const seats = team.scouts.length
    const gone = team.scouts.pop()
    c.staffDesk.emptyDesks = [{ role: 'scout', who: gone.name }]
    c.staffDesk.budget = 9_000_000
    c.agmFillsDesks()
    expect(team.scouts).toHaveLength(seats - 1)
    c.staffDesk.mode = 'agm'
    c.agmFillsDesks()
    expect(team.scouts).toHaveLength(seats)
    expect(c.staffDesk.emptyDesks).toHaveLength(0)
    nobodyTwice(c)
  })

  it('a save from before the shared list gets it on load, with the same names, and goes on', () => {
    const c = fresh()
    const old = json(c.exportSnapshot('s', new Date(0).toISOString()))
    const names = c.getStaffMarket().rows.map((r: any) => r.name).sort()
    old.staffDesk.market = []
    for (const k of ['stocked', 'lookedOn', 'chairs', 'exits', 'exitsFor', 'moves', 'short']) delete old.staffDesk[k]
    delete old.coachMarket
    const o: any = Career.fromSnapshot(old)
    expect(o.getStaffMarket().rows.map((r: any) => r.name).sort()).toEqual(names)
    summer(o)
    o.closeClubChairs()
    nobodyTwice(o)
  })

  it('a GM with a name is asked for a little less, the page says so, and the men themselves are no better', () => {
    const at = (rep: number): any => { const c = fresh(); c.ensureGM().reputation = rep; c.coachMarket = undefined; return c }
    const known = at(88)
    const plain = at(50)
    const a = known.getStaffMarket()
    const b = plain.getStaffMarket()
    expect([a.askPct, b.askPct]).toEqual([5, 0])
    expect(known.nameEffects()).toMatchObject({ staffAskPct: 5, coachPull: 0 })
    const ask = new Map<string, number>(b.rows.map((r: any) => [r.id, r.ask]))
    for (const r of a.rows) expect(r.ask).toBeLessThanOrEqual(ask.get(r.id)!)
    const sum = (v: any): number => v.rows.reduce((n: number, r: any) => n + r.ask, 0)
    expect(sum(a) / sum(b)).toBeGreaterThan(0.92)
    expect(sum(a) / sum(b)).toBeLessThan(0.98)
    expect(known.coachMarket.map((e: any) => e.coach.rating)).toEqual(plain.coachMarket.map((e: any) => e.coach.rating))
    // An offer at the lower price is a yes, and what he signed for.
    known.staffDesk.budget = 90_000_000
    const m = a.rows.find((r: any) => r.role === 'physio')
    const r = known.offerStaffJob(m.id, m.ask, m.years, known.getTeamStaff(known.userTeamId).physios[0].id)
    expect(r.signed).toBe(true)
  })

  it('an old save with a man on two staffs: he stays where his deal is newer, and the other club has a chair to fill', () => {
    const c = fresh()
    const [t1, t2, t3, t4] = [other(c, 0), other(c, 1), other(c, 2), other(c, 3)]
    const copy = (from: string, to: string, role: 'scouts' | 'physios', since: number): string => {
      const m = c.getTeamStaff(from)[role][0]
      m.contract = { salary: 100_000, through: c.year + 2, since: c.year - 2 }
      c.getTeamStaff(to)[role].push({ ...json(m), contract: { salary: 90_000, through: c.year + 2, since } })
      return m.id
    }
    const newer = copy(t1, t2, 'scouts', c.year - 1)
    const older = copy(t3, t4, 'scouts', c.year - 3)
    // The only assistant GM: that club gets a new man at once. The GM's own man, on a newer deal elsewhere, leaves a chair open.
    const agm = c.getTeamStaff(t1).assistantGM
    agm.contract = { salary: 300_000, through: c.year + 1, since: c.year }
    c.getTeamStaff(t2).assistantGM = { ...json(agm), contract: { salary: 300_000, through: c.year, since: c.year - 1 } }
    const mine = c.getTeamStaff(c.userTeamId)
    const lost = copy(c.userTeamId, t4, 'scouts', c.year)
    const left = mine.scouts.length
    expect(left).toBeGreaterThan(1)
    const save = json(c.exportSnapshot('s', new Date(0).toISOString()))
    const o: any = Career.fromSnapshot(save)
    nobodyTwice(o)
    const has = (t: string, id: string): boolean => all(o, t).some((m) => m.id === id)
    expect([has(t1, newer), has(t2, newer), has(t3, older), has(t4, older)]).toEqual([false, true, true, false])
    expect([has(t1, agm.id), has(t2, agm.id)]).toEqual([true, false])
    expect(o.getTeamStaff(t2).assistantGM.contract.salary).toBeGreaterThan(0)
    expect(o.staffDesk.chairs.map((x: any) => `${x.club}|${x.role}`).sort()).toEqual([`${t1}|scout`, `${t4}|scout`].sort())
    expect(has(t4, lost)).toBe(true)
    expect(o.staffDesk.emptyDesks.map((d: any) => d.role)).toEqual(['scout'])
    // Loading twice gives the same league, and the market fills the chairs.
    expect(json(Career.fromSnapshot(save)).staffDesk).toEqual(json(o).staffDesk)
    const n = all(o, t1).length
    summer(o)
    o.closeClubChairs()
    expect(all(o, t1).length).toBe(n + 1)
    expect(o.staffDesk.chairs).toHaveLength(0)
    nobodyTwice(o)
  })

  it('men who stop after a long career are named on the page and in the July digest, without a mail of their own', () => {
    const c = fresh()
    summer(c)
    c.staffDesk.roundUp = undefined
    const club = other(c)
    const ts = c.getTeamStaff(club)
    const gone = ts.scouts[0]
    gone.startedYear = c.year - 30
    const day = `${c.year + 1}-07-08`
    c.todayISO = () => day
    c.staffDesk.exits = [{ club, id: gone.id, on: plusDays(day, -2) }]
    c.runStaffExits(plusDays(day, -1))
    expect(onList(c)).not.toContain(gone.id)
    const seen = c.getStaffMarket().taken.find((x: any) => x.id === gone.id)
    expect(seen).toMatchObject({ retired: true, name: gone.name, was: c.data.teams.get(club).name })
    const before = c.news.length
    for (const [i, m] of c.staffDesk.market.filter((x: any) => x.role === 'assistantCoach').slice(0, 3).entries()) c.seatAtClub(other(c, 5 + i), m, plusDays(day, -1), c.getTeamStaff(other(c, 5 + i)).assistantCoaches[0])
    c.staffRoundUp(day)
    const news = c.news.filter((n: any) => n.body?.includes(gone.name))
    expect(news).toHaveLength(1)
    expect(news[0].body).toMatch(/scout, last with .+, \d+ seasons in the game/)
    expect(news[0].body).not.toMatch(/[{}]|undefined/)
    expect(c.news.length).toBe(before + 1)
  })

  it('the same seed gives the same market, and it never runs dry or swells', () => {
    const run = (): any => {
      const c = fresh(5)
      summer(c)
      c.staffDesk.exitsFor = undefined
      for (const t of c.otherClubs()) for (const m of all(c, t)) if (m.contract.through === c.year + 1) m.contract.through = c.year
      let day = c.todayISO()
      c.staffDesk.lookedOn = day
      for (let i = 0; i < 12; i++) { day = plusDays(day, 7); c.tickStaffMarket(day) }
      c.closeClubChairs()
      return c
    }
    const c = run()
    expect(json(run().staffDesk)).toEqual(json(c.staffDesk))
    expect(c.staffDesk.moves.length).toBeGreaterThan(5)
    for (const [role, lo, hi] of [['assistantGM', 4, 8], ['assistantCoach', 5, 16], ['scout', 10, 30], ['physio', 4, 10]] as const) {
      const n = c.staffDesk.market.filter((m: any) => m.role === role).length
      expect(n, role).toBeGreaterThanOrEqual(lo); expect(n, role).toBeLessThanOrEqual(hi)
    }
    nobodyTwice(c)
  })

  it('ten summers on, the league is as good as it was, no club has run away, and nobody is short of men', () => {
    const c = fresh(2029)
    const level = (): { mean: number; sd: number } => {
      const club = c.otherClubs().map((t: string) => { const x = all(c, t); return x.reduce((n, m) => n + m.rating, 0) / x.length }) as number[]
      const mean = club.reduce((n, x) => n + x, 0) / club.length
      return { mean, sd: Math.sqrt(club.reduce((n, x) => n + (x - mean) ** 2, 0) / club.length) }
    }
    const start = level()
    const men = c.otherClubs().map((t: string) => all(c, t).length)
    for (let y = 0; y < 10; y++) {
      const Y = c.year + 1
      summer(c)
      c.staffDesk.exitsFor = undefined
      let day = `${Y}-04-18`
      c.todayISO = () => day
      for (let n = 0; day < `${Y}-10-05`; day = plusDays(day, 7)) {
        c.tickStaffMarket(day)
        if (day > `${Y}-05-20` && day < `${Y}-06-10`) for (let k = 0; k < 2; k++) {
          const t = other(c, (y * 7 + n * 5) % 31)
          const h = c.getTeamStaff(t).headCoach
          c.applyCoachFiring({ teamId: t, coachId: h.id, coachName: h.name, headline: 'x', body: 'y.', category: 'league' }, ++n, 'offseason')
        }
        if (day > `${Y}-06-30` && day <= `${Y}-07-07`) c.runLeagueStaffMoves()
      }
      c.closeClubChairs()
      for (const t of c.otherClubs()) c.coachTenure.set(t, (c.coachTenure.get(t) ?? 0) + 1)
      c.data.league.season.year++
    }
    const end = level()
    expect(Math.abs(end.mean - start.mean)).toBeLessThan(4)
    expect(end.sd).toBeLessThan(start.sd + 1)
    expect(c.otherClubs().map((t: string) => all(c, t).length)).toEqual(men)
    nobodyTwice(c)
  })
})
