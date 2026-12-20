/**
 * The reveal: a scout whose order matched how the class turned out beats the
 * book and earns "Trust his eye"; one who was further off than the book gets
 * "Check his work"; the staff board weighs him by it; the "Two years on" mail
 * names our picks against each scout's number. Every line filled and true.
 */
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { validateModDatabase, loadModDatabase } from '@data'
import { Career } from './career'
import { MIN_JUDGED, REVEAL_POOLS, callLine, judgeClass, revealMail, trustLine, trustOf } from './scoutReveal'

const REAL_DB = 'K:/Hockey Game/mods/nhl-ehm/database.json'

/* eslint-disable @typescript-eslint/no-explicit-any */
const ids = Array.from({ length: 12 }, (_, i) => `k${i + 1}`)
const truth = new Map(ids.map((id, i) => [id, i + 1] as const))
// The book had the class backwards in the middle; the sharp scout had it right.
const book = new Map(ids.map((id, i) => [id, i < 3 ? i + 1 : 15 - i] as const))

describe('judging a class', () => {
  it('a scout whose order matches the truth beats the book', () => {
    const v = judgeClass({ board: ids.map((id, i) => [id, i + 1]), publicRanks: book, outcome: truth })!
    expect(v.err).toBe(0)
    expect(v.edge).toBeGreaterThan(0)
    expect(v.best).toBeTruthy()
    expect(v.worst).toBeUndefined()
  })
  it('a scout who copies the book is level; one who inverts it is behind', () => {
    const level = judgeClass({ board: ids.map((id) => [id, book.get(id)!]), publicRanks: book, outcome: truth })!
    expect(level.edge).toBe(0)
    const bad = judgeClass({ board: ids.map((id, i) => [id, 12 - i]), publicRanks: book, outcome: truth })!
    expect(bad.edge).toBeLessThan(0)
    expect(bad.worst).toBeTruthy()
  })
  it('too few kids is no verdict', () => {
    expect(judgeClass({ board: ids.slice(0, MIN_JUDGED - 1).map((id, i) => [id, i + 1]), publicRanks: book, outcome: truth })).toBeNull()
  })
  it('labels and weights follow the edge', () => {
    const sharp = trustOf([judgeClass({ board: ids.map((id, i) => [id, i + 1]), publicRanks: book, outcome: truth })!])!
    expect(sharp.key).toBe('trust')
    expect(sharp.weight).toBeGreaterThan(1)
    const poor = trustOf([judgeClass({ board: ids.map((id, i) => [id, 12 - i]), publicRanks: book, outcome: truth })!])!
    expect(poor.key).toBe('check')
    expect(poor.weight).toBeLessThan(1)
    expect(trustOf([])).toBeNull()
    expect(trustLine(sharp, 1)).toMatch(/^Trust his eye: .* 12 drafted kids from 1 class\.$/)
  })
  it('named calls read plainly', () => {
    const v = judgeClass({ board: ids.map((id, i) => [id, i + 1]), publicRanks: book, outcome: truth })!
    expect(callLine(2026, 'Erik Larsen', v.best!, true)).toMatch(/^2026: had Larsen \d+(st|nd|rd|th), the book \d+(st|nd|rd|th)\. He's the \d+(st|nd|rd|th)-best of that class now\.$/)
  })
})

describe('the Two years on mail', () => {
  it('names our pick, each scout\'s number, the closest man, and each board against the book', () => {
    for (let k = 0; k < 6; k++) {
      const m = revealMail({
        year: 2026, key: `t${k}`,
        picks: k % 3 === 0 ? [] : [{ name: 'Erik Larsen', overall: 14, truthRank: 6, classSize: 210, takes: [{ scout: 'Ollie Lindqvist', rank: 9 }, { scout: 'Jan Bergstrom', rank: 31 }] }],
        scouts: [{ scout: 'Ollie Lindqvist', edge: 2.4, n: 30, label: 'Trust his eye' }, { scout: 'Jan Bergstrom', edge: -1.8, n: 22 }, { scout: 'Al Area', edge: null, n: 0 }],
      })
      expect(m.headline).toMatch(/2026/)
      expect(m.headline + m.body).not.toMatch(/\{|\}|undefined|NaN/)
      if (k % 3 !== 0) {
        expect(m.body).toContain('We took Erik Larsen 14th overall. Lindqvist had him 9th, Bergstrom had him 31st.')
        expect(m.body).toMatch(/6th-best of 210 drafted/)
        expect(m.body).toMatch(/Lindqvist/)
      }
      expect(m.body).toMatch(/2\.4 places a kid/)
      expect(m.body).toMatch(/1\.8 places a kid/)
    }
    for (const pool of Object.values(REVEAL_POOLS)) for (const v of pool) expect(v.text).not.toMatch(/\b(delve|showcase|pivotal|crucial|testament)\b|—/i)
  })
})

describe('the reveal in a career (real class)', () => {
  it.skipIf(!existsSync(REAL_DB))('draft morning files every scout\'s whole-board ranks and the book\'s', () => {
    const data = loadModDatabase(validateModDatabase(JSON.parse(readFileSync(REAL_DB, 'utf8'))), { seed: 2029 })
    const c = new Career(data, 2029, data.league.teams[3]!) as any
    const first = c.getDraftRankings()
    const pool: string[] = first.rankings.slice(0, 40).map((r: any) => r.playerId)
    const [a, b] = first.scoutBoards
    c.scouting.scoutHistory = [[a.scoutId, pool.slice(0, 25)], [b.scoutId, pool.slice(10, 40)]]
    c.draftRankCache = null
    c.fileDraftCalls(c.year + 1)
    const e = c.draftCallsLog.find((x: any) => x.year === c.year + 1)
    const boardA = e.boards.find(([sid]: [string]) => sid === a.scoutId)[1]
    expect(boardA.length).toBe(25)
    expect(new Set(boardA.map(([id]: [string]) => id))).toEqual(new Set(pool.slice(0, 25)))
    const pub = new Map(e.publicRanks)
    for (const id of pool) expect(pub.has(id)).toBe(true)
  }, 240_000)

  it.skipIf(!existsSync(REAL_DB))('a scout who read the class right earns trust, the board weighs him, and the summer mail goes out once', () => {
    const data = loadModDatabase(validateModDatabase(JSON.parse(readFileSync(REAL_DB, 'utf8'))), { seed: 2029 })
    const c = new Career(data, 2029, data.league.teams[3]!) as any
    const staff = c.userScoutStaff()
    expect(staff.length).toBeGreaterThanOrEqual(2)
    // A drafted class from two seasons back, judged on the real ratings now.
    const year = c.year - 2
    const drafted = [...c.data.players.values()].filter((p: any) => p.draftYear === year && p.draftOverall !== undefined)
    expect(drafted.length).toBeGreaterThanOrEqual(20)
    const outcome: Map<string, number> = c.classOutcome(year)
    const top = [...outcome.entries()].sort((a, b) => a[1] - b[1]).slice(0, 40).map(([id]) => id)
    const sharp = staff[0], poor = staff[1]
    // The book had them in draft order; the sharp scout had them in outcome order; the poor one inverted.
    const publicRanks = top.map((id) => [id, c.data.players.get(id).draftOverall] as [string, number])
    c.draftCallsLog = [{
      year, publicTop: [], scouts: [],
      boards: [[sharp.id, top.map((id, i) => [id, i + 1])], [poor.id, top.map((id, i) => [id, 40 - i])]],
      publicRanks,
      ourPicks: [[top[3], c.data.players.get(top[3]).draftOverall]],
    }]
    c.draftRankCache = null
    const sharpProfile = c.getScoutProfile(sharp.id)
    expect(sharpProfile.trackRecord.trust).toBe('trust')
    expect(sharpProfile.trackRecord.line).toMatch(/^Trust his eye/)
    expect(sharpProfile.trackRecord.calls?.length ?? 0).toBeGreaterThan(0)
    expect(c.getScoutProfile(poor.id).trackRecord.trust).toBe('check')
    expect(c.scoutTrust(sharp.id).weight).toBeGreaterThan(c.scoutTrust(poor.id).weight)
    const before = c.news.length
    c.revealDraftClasses()
    c.revealDraftClasses()
    const mails = c.news.slice(0, c.news.length - before).filter((n: any) => n.category === 'scouting')
    expect(mails.length).toBe(1)
    expect(mails[0].body).toContain(c.data.players.get(top[3]).name)
    expect(mails[0].body).not.toMatch(/\{|\}|undefined|NaN/)
  }, 240_000)
})
