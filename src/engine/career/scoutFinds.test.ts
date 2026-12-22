/**
 * Scout credit for finds (scoutFinds.ts): a call is judged only when the kid
 * has had time, the record counts finds and misses honestly, and the words
 * say only what the sim holds.
 */
import { describe, expect, it } from 'vitest'
import { addCall, creditRow, isDown, isPush, judgeKid, nowLine, recordLine, scoutCredit, warRoomRecord, type KidFacts } from './scoutFinds'
import type { ScoutCreditEntryView } from './views'

const kid = (o: Partial<KidFacts> = {}): KidFacts => ({
  name: 'Jonas Danford', age: 19, group: 'F', drafted: true,
  draft: { year: 2027, round: 5, overall: 140, club: 'Boston' },
  undraftedFinal: false, nhlGp: 0, level: 'amateur', club: 'Kitchener', topNow: false, topEver: false, ...o,
})

describe('judgeKid', () => {
  it('is too early before 23 and 150 games', () => {
    expect(judgeKid(kid({ age: 21, nhlGp: 90, level: 'nhl' }))).toBe('open')
    expect(judgeKid(kid({ age: 20, nhlGp: 0, level: 'farm' }))).toBe('open')
  })
  it('150 games is a career at any age; top slot makes it a top find', () => {
    expect(judgeKid(kid({ age: 21, nhlGp: 150, level: 'nhl' }))).toBe('regular')
    expect(judgeKid(kid({ age: 21, nhlGp: 160, level: 'nhl', topNow: true }))).toBe('top')
    expect(judgeKid(kid({ age: 24, nhlGp: 210, level: 'farm', topEver: true }))).toBe('top')
  })
  it('at 23: a hundred games and still in the league counts, a handful out of it is a bust', () => {
    expect(judgeKid(kid({ age: 23, nhlGp: 110, level: 'nhl' }))).toBe('regular')
    expect(judgeKid(kid({ age: 23, nhlGp: 12, level: 'farm' }))).toBe('bust')
    // A man still in the league, or with a real run of games, gets until 26.
    expect(judgeKid(kid({ age: 23, nhlGp: 30, level: 'nhl' }))).toBe('open')
    expect(judgeKid(kid({ age: 24, nhlGp: 70, level: 'farm' }))).toBe('open')
    expect(judgeKid(kid({ age: 26, nhlGp: 70, level: 'farm' }))).toBe('bust')
  })
  it('a retired kid is judged on what he played', () => {
    expect(judgeKid(kid({ age: 22, nhlGp: 5, level: 'retired' }))).toBe('bust')
  })
})

describe('draft-morning thresholds', () => {
  it('a push is a real gap above the book; down is a real gap below a top-96 kid', () => {
    expect(isPush(30, 81)).toBe(true)
    expect(isPush(70, 81)).toBe(false)
    expect(isPush(130, 200)).toBe(true)
    expect(isPush(170, 260)).toBe(false) // too deep on his own board to be a push
    expect(isDown(40, 12)).toBe(true)
    expect(isDown(20, 12)).toBe(false)
    expect(isDown(240, 120)).toBe(false) // the book had him too deep to be "down on"
  })
})

describe('rows and the record', () => {
  const S = 'scout-1'
  const entries: ScoutCreditEntryView[] = [
    { playerId: 'a', found: { scoutId: S, name: 'Erik Lind', year: 2026, date: '2026-11-04', grade: 'B' } },
    { playerId: 'b', pushed: [{ scoutId: S, name: 'Erik Lind', year: 2027, rank: 30, book: 81 }] },
    { playerId: 'c', down: [{ scoutId: S, name: 'Erik Lind', year: 2027, rank: 60, book: 14 }] },
    { playerId: 'd', pushed: [{ scoutId: S, name: 'Erik Lind', year: 2028, warRoom: true }] },
    { playerId: 'e', found: { scoutId: 'other', name: 'Mats Novak', year: 2026 } },
  ]
  const facts: Record<string, KidFacts> = {
    a: kid({ name: 'Jonas Danford', age: 24, nhlGp: 212, level: 'nhl', club: 'Boston', topNow: true }),
    b: kid({ name: 'Ari Kask', age: 24, nhlGp: 3, level: 'farm', club: 'Providence', draft: { year: 2027, round: 2, overall: 40 } }),
    c: kid({ name: 'Leo Brandt', age: 23, nhlGp: 180, level: 'nhl', club: 'Ottawa', draft: { year: 2027, round: 1, overall: 9 } }),
    d: kid({ name: 'Tom Vail', age: 19, nhlGp: 0, level: 'amateur', club: 'Oshawa', draft: { year: 2028, round: 3, overall: 77 } }),
    e: kid({ name: 'Nobody Else' }),
  }
  const credit = scoutCredit(S, entries, (id) => facts[id])

  it('judges each call from his side of it', () => {
    const v = Object.fromEntries(credit.rows.map((r) => [r.playerId, r.verdict]))
    expect(v).toEqual({ a: 'topFind', b: 'miss', c: 'wrongDown', d: 'pending' })
    expect(credit.rows.some((r) => r.playerId === 'e')).toBe(false)
  })

  it('counts the record in one line', () => {
    expect(credit.finds).toBe(1)
    expect(credit.misses).toBe(1)
    expect(credit.wrongDown).toBe(1)
    expect(credit.drafts).toBe(2)
    expect(credit.line).toBe('1 find, 1 miss in 2 drafts. He became a top player. Down on 1 kid who made it anyway. 1 still too early.')
  })

  it('says only sim facts, no ratings', () => {
    const a = credit.rows.find((r) => r.playerId === 'a')!
    expect(a.partLine).toBe('Found him, Nov 2026 (graded B)')
    expect(a.draftLine).toBe('2027, round 5 (140th), Boston')
    expect(a.nowLine).toBe("212 games in the league; plays in Boston's top six")
    const b = credit.rows.find((r) => r.playerId === 'b')!
    expect(b.partLine).toBe('Had him 30th, the book 81st (2027)')
    const d = credit.rows.find((r) => r.playerId === 'd')!
    expect(d.partLine).toBe('Argued for him in the 2028 war room')
    expect(d.nowLine).toBe('No games in the league yet; still with Oshawa, 19')
    for (const r of credit.rows) expect(`${r.partLine} ${r.nowLine}`).not.toMatch(/undefined|\{|overall \d|\(\d\d\)/)
  })

  it('a quiet find that fades is not a miss', () => {
    const r = creditRow(entries[0]!, S, kid({ age: 24, nhlGp: 0, level: 'farm' }))!
    expect(r.verdict).toBe('faded')
  })

  it('nothing judged yet says so, and never invents a record', () => {
    expect(recordLine({ finds: 0, misses: 0, wrongDown: 0, pending: 3, judged: 0, drafts: 1, topFinds: 0 }))
      .toBe('Nothing judged yet: 3 kids on file. A call is judged when the kid turns 23 or reaches 150 games.')
    expect(scoutCredit('nobody', entries, (id) => facts[id]).line).toBe('No finds on file yet.')
  })

  it('the war room gets his best find and the words for it', () => {
    const w = warRoomRecord(credit, entries, S, (id) => facts[id])!
    expect(w.hit).toEqual({ other: 'Jonas Danford', how: 'found', round: 5, stat: "212 games in the league, and he plays in Boston's top six" })
    expect(w.miss).toEqual({ other: 'Ari Kask', stat: 'played 3 games in the league and never stuck' })
    expect(warRoomRecord(scoutCredit('nobody', entries, (id) => facts[id]), entries, 'nobody', (id) => facts[id])).toBeNull()
  })

  it('nowLine for a goalie starter and a kid who never played', () => {
    expect(nowLine(kid({ group: 'G', age: 25, nhlGp: 160, level: 'nhl', club: 'Boston', topNow: true }), 'top')).toBe("160 games in the league; Boston's starter")
    expect(nowLine(kid({ age: 24, level: 'none' }), 'bust')).toBe('Never played in the league; no club, 24')
  })
})

describe('addCall', () => {
  it('merges a war-room call into the board call of the same year', () => {
    const e: ScoutCreditEntryView = { playerId: 'x' }
    addCall(e, 'pushed', { scoutId: 's', name: 'S', year: 2027, warRoom: true })
    addCall(e, 'pushed', { scoutId: 's', name: 'S', year: 2027, rank: 20, book: 60 })
    expect(e.pushed).toEqual([{ scoutId: 's', name: 'S', year: 2027, warRoom: true, rank: 20, book: 60 }])
  })
})
