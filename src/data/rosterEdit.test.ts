/**
 * The roster editor's data: the game's own league written out as a database and read back, the edits themselves, and
 * the proof that what was edited is what the career plays with.
 */
import { describe, expect, it } from 'vitest'
import type { Player, PlayerId, Team } from '@domain'
import { Career } from '@engine/career/career'
import { ratedOverall, ratedPotential } from '@engine/ratings/composites'
import { generateFictionalWorld } from './fictionalWorld'
import { databaseFromLeague, loadDatabase } from './leagueDatabase'
import { modCareerStartYear, validateModDatabase, type ModDatabase, type ModPlayer } from './modSchema'
import { abilityOf, attr20, ceilingOf, queryMen, RosterEdit, withAbility, withAttribute, withCeiling } from './rosterEdit'

const SEED = 90210
const world = generateFictionalWorld({ seed: SEED })
/** Through text, as a file would be. */
const viaFile = (db: ModDatabase): ModDatabase => validateModDatabase(JSON.parse(JSON.stringify(db)))
const DB = viaFile(databaseFromLeague(world, SEED))
const load = (db: ModDatabase) => loadDatabase(db, { seed: SEED, startYear: modCareerStartYear(db, 'season') })
const rosterOf = (d: { players: Map<PlayerId, Player> }, t: Team): Player[] => t.roster.map((id) => d.players.get(id)!)
const byName = (e: RosterEdit, club: string, pos: string) => e.roster(club).find((m) => m.p.position === pos)!

describe('the game\'s own league as a database', () => {
  const back = load(DB)

  it('comes back with the same clubs, men, ratings and contracts', () => {
    expect(back.league.teams).toEqual(world.league.teams)
    expect(back.league.schedule).toEqual(world.league.schedule)
    expect(back.league.name).toBe(world.league.name)
    for (const id of world.league.teams) {
      const [a, b] = [world.teams.get(id)!, back.teams.get(id)!]
      expect([b.name, b.city, b.abbreviation, b.colors]).toEqual([a.name, a.city, a.abbreviation, a.colors])
      expect(b.identity).toEqual(a.identity)
      const [was, now] = [rosterOf(world, a), rosterOf(back, b)]
      for (const key of ['name', 'age', 'position', 'role', 'handedness', 'ratings', 'potential', 'personality', 'contract', 'nationality', 'jerseyNumber', 'heightCm', 'consistency'] as const) {
        expect(now.map((p) => p[key])).toEqual(was.map((p) => p[key]))
      }
      expect(now.map(ratedOverall)).toEqual(was.map(ratedOverall))
      expect(now.map(ratedPotential)).toEqual(was.map(ratedPotential))
    }
  })

  it('keeps the farms, the leagues below, the staff and the pay scale', () => {
    expect(back.league.economy?.baseCap).toBe(world.league.economy?.baseCap)
    expect(back.league.competitions?.map((c) => [c.id, c.teamIds.length])).toEqual(world.league.competitions?.map((c) => [c.id, c.teamIds.length]))
    for (const id of world.league.teams) {
      const farm = (d: typeof world): string[] => rosterOf(d, d.teams.get(d.teams.get(id)!.affiliateId!)!).map((p) => p.name).sort()
      const was = farm(world)
      const now = new Set(farm(back))
      expect(was.filter((n) => !now.has(n)).length).toBe(0)
    }
    const staff = (d: typeof world): string[] => [...(d.staffByTeam?.values() ?? [])].slice(0, 8).map((s) => JSON.stringify(s))
    expect(staff(back)).toEqual(staff(world))
  })
})

describe('editing', () => {
  it('saves back exactly what it opened when nothing was edited', () => {
    const e = new RosterEdit(DB)
    expect(e.toDatabase(DB.meta.name)).toEqual(DB)
    expect(e.changeCount()).toBe(0)
    expect(e.issues().filter((i) => i.level === 'error')).toEqual([])
  })

  it('every change can be undone, and each man and club goes back on his own', () => {
    const e = new RosterEdit(DB)
    const [a, b] = [e.roster('b0.0.0')[0]!, e.roster('b0.0.1')[0]!]
    e.setMan(a.id, (p) => ({ ...p, name: 'Arvo Test', age: 31 }))
    e.move([b.id], 'b0.0.0')
    e.setClub('b0.0.0', { nickname: 'Testers', abbreviation: 'TST' })
    const fresh = e.add('b1.0.0', 'New Man', 'D')
    e.remove([a.id])
    expect(e.changeCount()).toBe(4)
    expect(e.men.has(a.id)).toBe(false)
    e.undo()
    expect(e.changedFields(a.id).sort()).toEqual(['age', 'name'])
    e.resetMen([a.id])
    expect(e.changedFields(a.id)).toEqual([])
    expect(e.changedFields(b.id)).toContain('club')
    e.resetClub('b0.0.0')
    expect(e.clubs.get('b0.0.0')!.abbreviation).toBe(DB.conferences[0]!.divisions[0]!.teams[0]!.abbreviation)
    expect(e.isNew(fresh)).toBe(true)
    while (e.canUndo) e.undo()
    expect(e.toDatabase(DB.meta.name)).toEqual(DB)
    e.redo()
    expect(e.men.get(a.id)!.p.name).toBe('Arvo Test')
  })

  it('a saved copy opened later still knows the original', () => {
    const e = new RosterEdit(DB)
    const m = e.roster('b0.0.0')[0]!
    e.setMan(m.id, (p) => ({ ...p, name: 'Arvo Test' }))
    const again = new RosterEdit(viaFile(e.toDatabase('Mine')), DB)
    expect(again.changeCount()).toBe(1)
    again.resetMen([m.id])
    expect(again.men.get(m.id)!.p.name).toBe(m.p.name)
  })

  it('attributes read 1–20, ability and ceiling land where they are set', () => {
    const e = new RosterEdit(DB)
    for (const pos of ['C', 'D', 'G'] as const) {
      const p = byName(e, 'b0.0.0', pos).p
      for (const v of [40, 60, 80]) {
        expect(Math.abs(abilityOf(withAbility(p, v)) - v)).toBeLessThanOrEqual(1)
        expect(Math.abs(ceilingOf(withCeiling(p, v))! - v)).toBeLessThanOrEqual(1)
      }
      const key = pos === 'G' ? 'glove' : 'passing'
      expect(attr20(withAttribute(p, key, 17), key)).toBe(17)
      expect(withAttribute(p, key, attr20(p, key)!)).toBe(p)
    }
    // A file with an overall rating of its own: the attribute edit reaches it.
    const stated = { ...byName(e, 'b0.0.0', 'C').p, overall: 60 }
    const up = (['wristShot', 'offensiveIQ', 'stickhandling', 'speed'] as const).reduce<ModPlayer>((p, k) => withAttribute(p, k, 20), stated)
    expect(up.overall!).toBeGreaterThan(60)
  })

  it('search ignores accents and word order; filters and sorts, blanks last', () => {
    const e = new RosterEdit(DB)
    const m = e.roster('b0.0.0')[0]!
    e.setMan(m.id, (p) => ({ ...p, name: 'Jiří Kovář' }))
    expect(queryMen(e, { text: 'kovar jiri' }).map((x) => x.id)).toEqual([m.id])
    expect(queryMen(e, { changedOnly: true })).toHaveLength(1)
    const g = queryMen(e, { club: 'big', position: 'G', sort: { by: 'age', desc: false } })
    expect(g.length).toBeGreaterThanOrEqual(64)
    expect(g.map((x) => x.p.age)).toEqual(g.map((x) => x.p.age).sort((a, b) => a - b))
    const { contract: _c, ...unsigned } = m.p
    e.setMan(m.id, () => unsigned)
    expect(queryMen(e, { club: 'b0.0.0', sort: { by: 'salary', desc: true } }).at(-1)!.id).toBe(m.id)
  })
})

describe('what stops a league from starting', () => {
  const codes = (e: RosterEdit, level: string): string[] => e.issues().filter((i) => i.level === level).map((i) => i.code)

  it('short benches, no goalie, twice the same tag, bad colours, impossible ages', () => {
    const e = new RosterEdit(DB)
    e.remove(e.roster('b0.0.0').filter((m) => m.p.position === 'G').map((m) => m.id))
    expect(codes(e, 'error')).toEqual(['goalies'])
    expect(() => viaFile(e.toDatabase('x'))).toThrow(/goalies/)
    e.undo()
    e.remove(e.roster('b0.0.0').filter((m) => m.p.position !== 'G').slice(0, 12).map((m) => m.id))
    expect(codes(e, 'error')).toEqual(['skaters'])
    e.undo()
    e.setClub('b0.0.0', { abbreviation: e.clubs.get('b0.0.1')!.abbreviation, primary: 'red' })
    expect(codes(e, 'error').sort()).toEqual(['abbrevTwice', 'colour'])
    e.undo()
    const m = e.roster('b0.0.0')[0]!
    e.setMan(m.id, (p) => ({ ...p, age: 12, name: ' ', contract: { salary: 1e6, years: 30 } }))
    expect(codes(e, 'error').sort()).toEqual(['age', 'name', 'years'])
    e.undo()
    e.setMan(m.id, (p) => ({ ...p, jerseyNumber: 99, heightCm: 20 }))
    expect(codes(e, 'error')).toEqual([])
    expect(codes(e, 'warning')).toEqual(expect.arrayContaining(['number', 'size']))
  })

  it('a payroll over the cap is named with the amount, and does not stop the start', () => {
    const e = new RosterEdit(DB)
    const m = e.roster('b0.0.0')[0]!
    e.setMan(m.id, (p) => ({ ...p, contract: { ...p.contract!, salary: 60_000_000 } }))
    const over = e.issues().find((i) => i.code === 'overCap')!
    expect(over.level).toBe('warning')
    expect(over.vars['over']).toBe(e.payroll('b0.0.0') - e.salaryCap)
  })
})

describe('an edited league in a career', () => {
  it('the edited club, the edited man, the traded man and the new man are all there, and the season runs', () => {
    const e = new RosterEdit(DB)
    const home = 'b0.0.0'
    const star = byName(e, home, 'C')
    const mover = byName(e, 'b1.0.0', 'D')
    e.setClub(home, { city: 'Moose Bay', nickname: 'Lanterns', abbreviation: 'MBL', primary: '#123456', secondary: '#fedcba' })
    e.setMan(star.id, (p) => withCeiling(withAbility({ ...p, name: 'Ulf Testström', age: 24, contract: { ...p.contract!, salary: 7_250_000, years: 6 } }, 88), 92))
    e.move([mover.id], home)
    const fresh = e.add(home, 'Bo Newman', 'W')
    const data = load(viaFile(e.toDatabase('My league')))
    const club = data.teams.get(data.league.teams[0]!)!
    expect([club.name, club.city, club.abbreviation, club.colors.primary]).toEqual(['Moose Bay Lanterns', 'Moose Bay', 'MBL', 0x123456])
    expect(data.league.name).toBe(world.league.name)
    const c = new Career(data, SEED, club.id)
    const nhl = c.data.teams.get(club.id)!
    // The bench is 23 men: whoever is one too many starts the season on the farm.
    const org = [...nhl.roster, ...c.data.teams.get(nhl.affiliateId!)!.roster]
    const men = new Map(org.map((id) => [c.data.players.get(id)!.externalId, c.data.players.get(id)!]))
    expect(club.roster.map((id) => data.players.get(id)!.externalId)).toEqual(expect.arrayContaining([star.id]))
    const ulf = men.get(star.id)!
    expect([ulf.name, ulf.age, ulf.contract.salary, ulf.contract.yearsRemaining]).toEqual(['Ulf Testström', 24, 7_250_000, 6])
    expect(Math.abs(ratedOverall(ulf) - 88)).toBeLessThanOrEqual(1)
    expect(men.has(mover.id) && men.has(fresh)).toBe(true)
    for (let i = 0; i < 15; i++) c.step()
    expect(c.getStandings().overall.some((r) => r.abbreviation === 'MBL' && r.gamesPlayed > 0)).toBe(true)
  }, 120_000)
})
