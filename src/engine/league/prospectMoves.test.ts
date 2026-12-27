import { describe, expect, it } from 'vitest'
import { chlBound, prospectMoves, slideNote, type ProspectMoveFacts } from './prospectMoves'

const base: ProspectMoveFacts = {
  name: 'Owen Hayden', age: 18, position: 'C', kind: 'chl', club: 'Owen Sound Attack',
  signed: true, chlSeasons: 2, window: 'season', clubSeason: 'playing', closeDate: 'March 22',
  teenSlotRule: true, nhlGames: 0, canSlide: true,
}
const read = (f: Partial<ProspectMoveFacts>) => prospectMoves({ ...base, ...f })

describe('the transfer agreement', () => {
  it('binds a drafted major-junior kid under twenty with under four seasons, and nobody else', () => {
    expect(chlBound(base)).toBe(true)
    expect(chlBound({ ...base, age: 20 })).toBe(false)
    expect(chlBound({ ...base, chlSeasons: 4 })).toBe(false)
    expect(chlBound({ ...base, kind: 'usJunior' })).toBe(false)
    expect(chlBound({ ...base, kind: 'europe' })).toBe(false)
  })

  it('mid-season, a signed junior stays with his club until its season is over', () => {
    const r = read({})
    expect(r.nhl.ok).toBe(false)
    expect(r.nhl.why).toBe('Back with Owen Sound Attack until their season is over, playoffs included. Their regular season ends March 22.')
    expect(r.ahl.ok).toBe(false)
    expect(r.ahl.why).toMatch(/He's 18: the big club or back to Owen Sound Attack, not the farm/)
    expect(read({ clubSeason: 'playoffs' }).nhl.why).toMatch(/still in the playoffs/)
  })

  it('once the junior season is over: the big club, or the farm on an amateur tryout', () => {
    const r = read({ clubSeason: 'over' })
    expect(r.nhl.ok).toBe(true)
    expect(r.ahl).toMatchObject({ ok: true, via: 'ato' })
    expect(read({ clubSeason: 'over', age: 20 }).ahl.via).toBe('assign')
  })

  it('an older European pro signs a standard contract, not an entry-level deal', () => {
    const eu = { signed: false, kind: 'europe' as const, clubSeason: 'over' as const }
    expect(read({ ...eu, age: 26 }).nhl.why).toMatch(/At 26 his first deal is a standard contract/)
    expect(read({ ...eu, age: 22 }).nhl.why).toMatch(/needs an entry-level deal/)
    expect(read({ signed: false, kind: 'college', clubSeason: 'over', age: 25 }).nhl.why).toMatch(/needs an entry-level deal/)
    expect(read({ signed: false, kind: 'college', clubSeason: 'over', age: 28 }).nhl.why).toMatch(/standard contract/)
  })

  it('in the NHL playoffs the farm is done', () => {
    const r = read({ clubSeason: 'over', window: 'playoffs' })
    expect(r.nhl.ok).toBe(true)
    expect(r.ahl).toMatchObject({ ok: false, why: "The farm's season is over." })
  })

  it('the one 19-year-old: in the summer, if the spot is free', () => {
    expect(read({ age: 19, window: 'summer', clubSeason: 'summer' }).ahl).toMatchObject({ ok: true, via: 'teenSlot' })
    expect(read({ age: 18, window: 'summer', clubSeason: 'summer' }).ahl.ok).toBe(false)
    const taken = read({ age: 19, window: 'summer', clubSeason: 'summer', teenSlotHeldBy: 'Jack Rourke' })
    expect(taken.ahl.ok).toBe(false)
    expect(taken.ahl.why).toContain('Jack Rourke has yours')
    expect(read({ age: 19, window: 'summer', clubSeason: 'summer', teenSlotRule: false }).ahl.ok).toBe(false)
    // Summer is camp's call for the big club.
    expect(read({ window: 'summer', clubSeason: 'summer' }).nhl.why).toMatch(/training camp in September/)
  })

  it('camp decides at camp', () => {
    const r = read({ window: 'camp', clubSeason: 'summer' })
    expect(r.nhl.ok).toBe(false)
    expect(r.nhl.why).toMatch(/Cut day/)
  })
})

describe('unsigned, college, Europe', () => {
  it('an unsigned pick needs a deal first; a college kid in season waits for it', () => {
    const r = read({ signed: false })
    expect(r.needsElc).toBe(true)
    expect(r.nhl.why).toMatch(/entry-level deal/)
    const col = read({ signed: false, kind: 'college', club: 'Boston College' })
    expect(col.nhl.why).toMatch(/ends his college career/)
    expect(read({ signed: false, kind: 'college', clubSeason: 'over' }).nhl.why).toMatch(/needs an entry-level deal/)
  })

  it('a signed European on loan comes over when his club is done', () => {
    expect(read({ kind: 'europe', club: 'Frolunda', age: 19 }).nhl.why).toMatch(/On loan to Frolunda/)
    const done = read({ kind: 'europe', club: 'Frolunda', age: 19, clubSeason: 'over' })
    expect(done.nhl.ok).toBe(true)
    expect(done.ahl).toMatchObject({ ok: true, via: 'assign' })
  })
})

describe('the nine-game look', () => {
  it('counts to ten', () => {
    expect(slideNote(0, true)).toMatch(/Nine games with the big club/)
    expect(slideNote(3, true)).toBe('3 games with the big club this season. 7 more and this year counts on his deal.')
    expect(slideNote(9, true)).toBe('9 games with the big club this season. One more and this year counts on his deal.')
    expect(slideNote(10, true)).toMatch(/this year counts/)
    expect(slideNote(4, false)).toBeUndefined()
  })

  it('every sentence is filled and plain', () => {
    const states: Array<Partial<ProspectMoveFacts>> = []
    for (const signed of [true, false]) for (const kind of ['chl', 'college', 'usJunior', 'europe', 'none'] as const)
      for (const window of ['summer', 'camp', 'preseason', 'season', 'playoffs'] as const)
        for (const clubSeason of ['summer', 'playing', 'playoffs', 'over', 'none'] as const)
          for (const age of [18, 19, 21]) states.push({ signed, kind, window, clubSeason, age })
    for (const s of states) {
      const r = read(s)
      for (const t of [r.nhl.why, r.ahl.why, r.seasonLabel, r.slideNote ?? '']) {
        expect(t).not.toMatch(/undefined|\{|NaN|\d+%/)
      }
      expect(r.nhl.why.length).toBeGreaterThan(10)
      expect(r.ahl.why.length).toBeGreaterThan(10)
    }
  })
})
