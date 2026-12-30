/** Our own analyst's findings from our box scores: said when it stands out, silent when it does not, and true. */
import { describe, expect, it } from 'vitest'
import { tell } from './finder'
import { bookFindings, BOOK_FROM, type OwnBook, type OwnGame, type OwnGoal } from './ownBook'

const goal = (us: boolean, period: number, scorer = 'Al Moss', assists: string[] = [], strength: OwnGoal['strength'] = 'ev'): OwnGoal => ({ us, period, strength, scorer, assists })
const game = (i: number, goals: OwnGoal[], o: Partial<OwnGame> = {}): OwnGame => ({ id: `g${i}`, day: i * 3, opp: 'Rivals', gf: goals.filter((x) => x.us).length, ga: goals.filter((x) => !x.us).length, goals, minors: [], theirMinors: 0, ...o })
const men: OwnBook['men'] = new Map([['Al Moss', { id: 'p1', unit: 'F0' }], ['Bo Lind', { id: 'p2', unit: 'F1' }], ['Cy Dunn', { id: 'p3', unit: 'D0' }]])
const many = (n: number, f: (i: number) => OwnGame): OwnBook => ({ games: [...Array(n)].map((_, i) => f(i)), men })
const evenly = (i: number): OwnGoal[] => [1, 2, 3].flatMap((p) => [goal(true, p, `S${i % 9}`), goal(false, p)])
const says = (b: OwnBook) => bookFindings(b, 't1').map((c) => {
  const t = tell(c, { year: 2030, day: 60 }, 'staff')!
  expect(`${t.finding.headline} ${t.finding.body} ${t.finding.how} ${t.finding.caveat}`).not.toMatch(/[{}]|undefined|NaN/)
  return { key: `${c.shape}:${c.tone}`, ...t.finding }
})

describe('our own box scores', () => {
  it('has nothing to say about an ordinary club, or before there are games', () => {
    expect(says(many(30, (i) => game(i, evenly(i))))).toEqual([])
    expect(says(many(BOOK_FROM - 1, (i) => game(i, [goal(false, 3), goal(false, 3), goal(false, 3)])))).toEqual([])
  })
  it('finds the period that leaks and leaves empty nets out of it', () => {
    const f = says(many(20, (i) => game(i, [...evenly(i), goal(false, 3), goal(false, 3, 'x', [], 'en')]))).find((x) => x.key === 'periods:leak')!
    expect(f.big).toEqual({ value: '40', label: 'goals against in the third' })
  })
  it('finds two men who score together and have been split, and only calls them split when they are', () => {
    const b = many(20, (i) => game(i, [...evenly(i), ...(i < 8 ? [goal(true, 2, 'Al Moss', ['Bo Lind'])] : [])]))
    const f = says(b).find((x) => x.shape === 'duo')!
    expect([f.key, f.big.value, f.playerIds]).toEqual(['duo:apart', '8', ['p1', 'p2']])
    const same = { games: b.games, men: new Map([...men, ['Bo Lind', { id: 'p2', unit: 'F0' }] as const]) }
    expect(says(same).find((x) => x.shape === 'duo')!.key).toBe('duo:pair')
    // a man who has left is not half of anything
    expect(says({ games: b.games, men: new Map([['Al Moss', { id: 'p1', unit: 'F0' }]]) }).some((x) => x.shape === 'duo')).toBe(false)
  })
  it('counts tired nights, penalties and lost leads', () => {
    const tired = says(many(30, (i) => (i % 3 === 2 ? game(i, [...Array(5)].map(() => goal(false, 1 + (i % 3))), { day: i * 3 - 2 }) : game(i, evenly(i))))).find((x) => x.key === 'tired:legs')!
    expect(tired.big.value).toBe('5.0')
    const box = says(many(20, (i) => game(i, evenly(i), { minors: ['Al Moss', 'Al Moss', 'Bo Lind', 'Cy Dunn'], theirMinors: 2 }))).find((x) => x.key === 'box:taken')!
    expect([box.big.value, box.playerIds]).toEqual(['40', ['p1']])
    // two men level at the top: no line may say one of them has the most
    for (let i = 0; i < 6; i++) {
      const level = many(20 + i, (k) => game(k, evenly(k), { minors: ['Al Moss', 'Bo Lind', 'Cy Dunn'], theirMinors: 1 }))
      expect(says(level).find((x) => x.shape === 'box')!.body).not.toMatch(/most|leads the way/)
    }
    const lost = says(many(20, (i) => game(i, [goal(true, 1, `S${i}`), goal(false, 3), goal(false, 3)]))).find((x) => x.key === 'leads:blown')!
    expect(lost.big.value).toBe('20')
  })
})
