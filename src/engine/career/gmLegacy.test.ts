import { describe, expect, it } from 'vitest'
import { gmHallNightMail, gmHallStanding, gmHallVoteMail, gmPlaqueLine, type GMHallFacts } from './gmLegacy'

const facts = (over: Partial<GMHallFacts> = {}): GMHallFacts => ({
  name: 'Alex Mercer', seasons: 14, clubs: ['Calgary Flames', 'Pittsburgh Penguins'], cups: 1,
  wins: 610, losses: 420, playoffApps: 9, draftee: { name: 'Landon Dupont', gp: 612 }, classYear: 2041, dateWords: 'November 13', ...over,
})

describe('the GM legacy', () => {
  it('measures a career against the builder bar', () => {
    expect(gmHallStanding(6, 0)).toMatchObject({ score: 18, bar: 55, seasonsToBar: 13 })
    expect(gmHallStanding(11, 2)).toMatchObject({ score: 57, seasonsToBar: 0 })
  })

  it('the plaque names every club he ran', () => {
    expect(gmPlaqueLine(facts())).toBe('14 seasons as general manager of the Calgary Flames and the Pittsburgh Penguins, one Cup')
    expect(gmPlaqueLine(facts({ clubs: ['Calgary Flames'], cups: 0 }))).toBe('14 seasons as general manager of the Calgary Flames')
  })

  it('the letters are written from the record and read clean', () => {
    for (const f of [facts(), facts({ cups: 0, draftee: null }), facts({ cups: 3, clubs: ['San Jose Sharks'] })]) {
      for (let y = 2030; y < 2040; y++) {
        const v = gmHallVoteMail({ ...f, classYear: y })
        const n = gmHallNightMail({ ...f, classYear: y })
        for (const m of [v, n]) {
          expect(m.body).not.toMatch(/undefined|NaN|\{|\}|  /)
          expect(m.body).toMatch(/^[A-Z]/)
        }
        expect(v.body).toContain(String(f.seasons))
        expect(v.body).toContain('November 13')
        expect(n.body).toContain(gmPlaqueLine(f))
        if (!f.draftee) expect(n.body).not.toContain('NHL games')
      }
    }
    expect(gmHallVoteMail(facts({ cups: 2 })).body).toContain('two Cups')
  })
})
