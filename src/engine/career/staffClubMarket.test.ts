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
