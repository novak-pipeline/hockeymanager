/** Stories in the numbers: the models say what the season says, the finder keeps its bar and never repeats itself, reports read honestly, and no hidden rating has a way in. */
import { describe, expect, it } from 'vitest'
import { clubReads, expectedGoals, finishing, finishVersions, goaltending, money, ownFinish, pace, tradeRead, yardstick } from './models'
import { candidates, fillLine, ownFindings, pickOfTheWeek, scatterOf, SURPRISE_BAR, tell, type Candidate, type Told } from './finder'
import { authorOf, settleCalls, staffPace, trackRecord, writeReport, type ReportAuthor } from './reports'
import { normalizeDesk, tapeGame, type ClubTape } from './desk'
import * as words from './words'
import * as reportWords from './reportWords'
import type { NClub, NMan, NTrade, NumbersFacts } from './types'

const man = (id: string, over: Partial<NMan> = {}): NMan => ({ id, name: `Ari ${id.toUpperCase()}son`, teamId: 't1', pos: 'F', gp: 40, g: 10, a: 15, shots: 110, xg: 10, sa: 0, ga: 0, xga: 0, wins: 0, salary: 3e6, entry: false, past: [], ...over })
const club = (id: string, over: Partial<NClub> = {}): NClub => ({ id, abbr: id.toUpperCase(), name: `${id.toUpperCase()} Pucks`, gp: 40, pts: 44, gf: 120, ga: 120, xgf: 120, xga: 120, ...over })

function league(): NumbersFacts {
  const men: NMan[] = []
  for (let t = 0; t < 10; t++) {
    for (let i = 0; i < 12; i++) men.push(man(`f${t}x${i}`, { teamId: `t${t}`, pos: i < 8 ? 'F' : 'D', g: i < 8 ? 6 + i : 3, xg: i < 8 ? 6 + i : 3, a: 6 + i * 2, shots: 60 + i * 10, salary: 1e6 + i * 5e5 }))
    men.push(man(`g${t}`, { teamId: `t${t}`, pos: 'G', g: 0, a: 1, shots: 0, xg: 0, gp: 35, wins: 18, sa: 1000, ga: 95, xga: 95 }))
  }
  const clubs = Array.from({ length: 10 }, (_, t) => club(`t${t}`, { pts: 34 + t * 2, gf: 100 + t * 5, xgf: 100 + t * 5 }))
  return { year: 2027, day: 90, games: 82, userTeamId: 't1', men, clubs, weeks: [], trades: [] }
}
const names = (id: string): { id: string; name: string; short: string; city: string } => ({ id, name: `City${id} Pucks`, short: `City${id}`, city: `City${id}` })
const find = (f: NumbersFacts, id: string): NMan => f.men.find((m) => m.id === id)!

describe('the models', () => {
  it('expected goals add up to the goals that were scored, by position', () => {
    const f = league()
    for (const m of f.men) if (m.pos === 'F') m.g += 1
    const y = yardstick(f)
    const F = f.men.filter((m) => m.pos === 'F')
    expect(F.reduce((s, m) => s + expectedGoals(m, y), 0)).toBeCloseTo(F.reduce((s, m) => s + m.g, 0), 6)
  })

  it('calls the man who has not been paid for his chances unlucky, and his record is allowed for', () => {
    const f = league()
    Object.assign(find(f, 'f3x7'), { g: 4, xg: 18 })
    const r = finishing(f).sort((a, b) => a.gap - b.gap)[0]!
    expect(r.man.id).toBe('f3x7')
    // A man who has always finished badly is not unlucky to the same degree.
    find(f, 'f3x7').past = [{ season: 2026, gp: 80, g: 12, a: 20, shots: 260, xg: 34, sa: 0, ga: 0 }]
    expect(ownFinish(find(f, 'f3x7'), yardstick(f))).toBeLessThan(1)
    expect(finishing(f).find((x) => x.man.id === 'f3x7')!.gap).toBeGreaterThan(r.gap)
  })

  it('reads nothing about finishing from a season that kept no shots', () => {
    const f = league()
    find(f, 'f3x7').past = [{ season: 2020, gp: 80, g: 50, a: 40, shots: 0, sa: 0, ga: 0 }]
    expect(ownFinish(find(f, 'f3x7'), yardstick(f))).toBe(1)
  })

  it('every version of a countdown names its flaw but the last, and the list reshuffles', () => {
    const f = league()
    Object.assign(find(f, 'f3x7'), { g: 4, xg: 18, shots: 200 })
    Object.assign(find(f, 'f5x9'), { g: 0, xg: 3, shots: 80 })
    const loose = finishing(f, 2)
    const vs = finishVersions(loose.filter((r) => r.expected >= 6), loose, true)
    expect(vs.map((v) => !!v.flaw)).toEqual([true, true, false])
    expect(vs[0]!.rows[0]!.id).toBe('f5x9')
    expect(vs[2]!.rows[0]!.id).toBe('f3x7')
  })

  it('goalies are judged on their shots, not on wins', () => {
    const f = league()
    Object.assign(find(f, 'g2'), { wins: 5, ga: 70 })
    const best = goaltending(f).sort((a, b) => b.saved - a.saved)[0]!
    expect(best.man.id).toBe('g2')
  })

  it('a club above its play is flattered, and no play numbers means no club stories', () => {
    const f = league()
    f.clubs[0]!.pts = 60
    const r = clubReads(f).find((x) => x.club.id === 't0')!
    expect(r.gapPts).toBeGreaterThan(8)
    for (const c of f.clubs) { c.xgf = 0; c.xga = 0 }
    expect(clubReads(f)).toEqual([])
    expect(candidates(f, names).some((c) => c.shape === 'clubs')).toBe(false)
  })

  it('a hot start lands under its pace, a cold one over it, and the range holds the middle', () => {
    const f = league()
    const hot = pace(f, Object.assign(find(f, 'f3x7'), { g: 24, xg: 13 }))
    expect(hot.land.mid).toBeLessThan(hot.pace)
    expect(hot.land.low).toBeGreaterThanOrEqual(24)
    const cold = pace(f, Object.assign(find(f, 'f4x7'), { g: 5, xg: 14 }))
    expect(cold.land.mid).toBeGreaterThan(cold.pace)
    expect(cold.land.low).toBeLessThanOrEqual(cold.land.mid)
    expect(cold.land.high).toBeGreaterThanOrEqual(cold.land.mid)
  })

  it('money leaves entry-level deals out', () => {
    const f = league()
    find(f, 'f3x7').entry = true
    expect(money(f, 'F').reads.some((r) => r.man.id === 'f3x7')).toBe(false)
  })

  it('does not quote a going rate nobody has ever scored at', () => {
    const f = league()
    Object.assign(find(f, 'f3x7'), { salary: 40e6 })
    const l = money(f, 'F')
    expect(l.reads.find((r) => r.man.id === 'f3x7')!.fair).toBeGreaterThan(l.best)
    expect(candidates(f, names).some((c) => c.shape === 'money' && c.playerIds.includes('f3x7'))).toBe(false)
  })

  it('a close trade has no winner', () => {
    const t = (a: number, b: number): NTrade => ({ id: 'e1', year: 2025, day: 40, when: 'during the 2025-26 season', mine: false, sides: [{ teamId: 't0', assets: [], bySeason: [], value: a }, { teamId: 't1', assets: [], bySeason: [], value: b }] })
    expect(tradeRead(t(60, 50)).winner).toBeNull()
    expect(tradeRead(t(90, 30)).winner).toBe(0)
  })
})

describe('the finder', () => {
  const c = (shape: Candidate['shape'], subject: string, surprise: number, over: Partial<Candidate> = {}): Candidate => ({ shape, subject, tone: 'cold', teamIds: ['t5'], playerIds: [], big: { value: '', label: '' }, slots: {}, chart: () => ({ kind: 'versus' }) as never, surprise, top: false, ownTop: false, ...over })
  const rel = { userTeamId: 't1', rivals: new Set(['t2']), stars: new Set<string>() }

  it('publishes nothing under the bar', () => {
    expect(pickOfTheWeek([c('finish', 'finish:a', SURPRISE_BAR - 1)], [], rel, 2027)).toBeNull()
    expect(candidates(league(), names).filter((x) => x.shape === 'finish' && x.surprise >= SURPRISE_BAR)).toEqual([])
  })

  it('never tells a shape two weeks running, or a subject twice in a season, or re-scores a trade', () => {
    const told: Told[] = [{ year: 2027, day: 60, shape: 'pace', subject: 'pace:x' }, { year: 2027, day: 67, shape: 'finish', subject: 'finish:b' }]
    expect(pickOfTheWeek([c('finish', 'finish:a', 99)], told, rel, 2027)).toBeNull()
    expect(pickOfTheWeek([c('pace', 'pace:x', 99)], told, rel, 2027)).toBeNull()
    expect(pickOfTheWeek([c('trade', 'trade:e1', 99)], [{ year: 2020, day: 3, shape: 'trade', subject: 'trade:e1' }, ...told], rel, 2027)).toBeNull()
  })

  it('prefers a story about a rival to the same story about a stranger', () => {
    expect(pickOfTheWeek([c('finish', 'finish:a', 60), c('finish', 'finish:b', 60, { teamIds: ['t2'] })], [], rel, 2027)!.subject).toBe('finish:b')
  })

  it('findings about us are about us, one of a kind, and the same facts give the same words', () => {
    const f = league()
    Object.assign(find(f, 'f1x7'), { g: 3, xg: 17, shots: 180 })
    Object.assign(find(f, 'f3x7'), { g: 2, xg: 19, shots: 190 })
    Object.assign(find(f, 'g1'), { ga: 66 })
    const cs = ownFindings(candidates(f, names, { own: 't1' }))
    expect(cs.length).toBeGreaterThanOrEqual(2)
    expect(cs.every((x) => x.teamIds.includes('t1'))).toBe(true)
    expect(new Set(cs.map((x) => x.shape)).size).toBe(cs.length)
    expect(tell(cs[0]!, f, 'staff')).toEqual(tell(cs[0]!, f, 'staff'))
  })

  it('a settled season has no pace stories', () => {
    const f = league()
    Object.assign(find(f, 'f3x7'), { g: 30, xg: 14 })
    expect(candidates(f, names).some((x) => x.shape === 'pace')).toBe(true)
    expect(candidates(f, names, { settled: true }).some((x) => x.shape === 'pace')).toBe(false)
  })

  it('a stored scatter stays small and always keeps the man it is about', () => {
    const pts = Array.from({ length: 600 }, (_, i) => ({ id: `p${i}`, name: `P ${i}`, x: i % 30, y: (i * 7) % 31 }))
    const s = scatterOf({ pts, lit: ['p333'], line: [0, 1], x: '', y: '', fmt: { x: 'n', y: 'n' }, over: '', under: '', subject: 'player' })
    expect(s.dots.length).toBeLessThanOrEqual(120)
    expect(s.dots.some((d) => d[0] === 'p333')).toBe(true)
  })
})

describe('our analyst', () => {
  const a = (over: Partial<ReportAuthor> = {}): ReportAuthor => ({ id: 's1', name: 'Pat Lind', depth: 3, lean: 'chances', ...over })
  const meta = { dateISO: '2028-01-10', names: {}, settled: false }

  it('quality decides how far down the versions he goes, and the lean never changes', () => {
    expect([50, 65, 80].map((rating) => authorOf({ id: 'x', name: 'X', rating }).depth)).toEqual([1, 2, 3])
    expect(authorOf({ id: 'x', name: 'X', rating: 50 }).lean).toBe(authorOf({ id: 'x', name: 'X', rating: 90 }).lean)
  })

  it('a weak one leans on the pace, and is wrong with real numbers', () => {
    const f = league()
    const r = pace(f, Object.assign(find(f, 'f3x7'), { g: 24, xg: 13 }))
    expect(staffPace(f, r, a({ depth: 1, lean: 'results' })).land.mid).toBeGreaterThan(staffPace(f, r, a()).land.mid)
    expect(staffPace(f, r, a({ depth: 1, lean: 'results' })).land.mid).toBeLessThanOrEqual(r.pace + 1)
  })

  it.each([['team', ['t3']], ['player', ['f3x7']], ['player', ['g3']], ['compare', ['f3x7', 'f4x5']], ['compare', ['g3', 'g4']]] as const)('writes a %s report on %s with words, charts and no holes', (kind, ids) => {
    const r = writeReport(league(), { id: 'nr1', kind, ids: [...ids] }, a(), names, meta)
    expect(r.sections.length).toBeGreaterThan(0)
    expect(r.sections.every((s) => s.headline && s.chart)).toBe(true)
    expect(JSON.stringify(r)).not.toMatch(/\{[a-zA-Z]+\}|undefined|NaN|—/)
  })

  it('says so when there is too little to go on', () => {
    const f = league()
    find(f, 'f3x7').gp = 3
    const r = writeReport(f, { id: 'nr1', kind: 'player', ids: ['f3x7'] }, a(), names, meta)
    expect(r.sections).toEqual([])
    expect(r.opener).toContain('3 games')
    expect(writeReport(f, { id: 'nr2', kind: 'player', ids: ['gone'] }, a(), names, { ...meta, names: { gone: 'Jo Quill' } }).opener).toContain('Jo Quill')
  })

  it('his call is graded when the season ends, once', () => {
    const f = league()
    const r = writeReport(f, { id: 'nr1', kind: 'player', ids: ['f3x7'] }, a(), names, meta)
    find(f, 'f3x7').g = r.call!.mid
    settleCalls([r], f)
    expect(trackRecord([r], a())).toMatchObject({ made: 1, hit: 1, lean: null })
    find(f, 'f3x7').g = 90
    settleCalls([r], f)
    expect(r.call!.result).toBe(r.call!.mid)
  })
})

describe('the desk', () => {
  it('counts a night for a club', () => {
    const t: ClubTape = {}
    tapeGame(t, 'a', { pts: 2, gf: 3, xgf: 2.456, ga: 1, xga: 1.2 })
    tapeGame(t, 'a', { pts: 1, gf: 1, xgf: 1, ga: 2, xga: 2 })
    expect(t.a).toEqual([2, 3, 4, 3.46, 3, 3.2])
  })
  it('loads anything', () => {
    for (const raw of [undefined, null, 7, {}, { pieces: [null, {}], reports: 'x', asks: [{}], told: [{}] }]) expect(normalizeDesk(raw, 2027)).toMatchObject({ year: 2027, pieces: [], reports: [], asks: [], told: [] })
  })
})

describe('the words', () => {
  const pools = [...Object.values(words.NUMBERS_PUBLIC), ...Object.values(words.NUMBERS_STAFF), ...Object.values(words.NUMBERS_WRAPPED), ...Object.values(reportWords.REPORT_POOLS), ...Object.values(reportWords.REPORT_OPEN), reportWords.REPORT_OPEN_GOALIE, ...Object.values(reportWords.REPORT_VERDICT), ...Object.values(reportWords.REPORT_CALL), reportWords.REPORT_THIN]
  it('has unique ids, no em dash, and no hidden scale', () => {
    const all = pools.flat()
    expect(new Set(all.map((v) => v.id)).size).toBe(all.length)
    for (const v of all) expect(`${v.text} ${v.text2 ?? ''}`).not.toMatch(/—|\b(overall|potential|ceiling|rating|ability|out of 100)\b/i)
  })
  it('opens every sentence with a capital, whatever fills the slot', () => {
    expect(fillLine('{when}, {club} won. {when} it was.', { when: 'in the summer of 2027', club: 'the Pucks' })).toBe('In the summer of 2027, the Pucks won. In the summer of 2027 it was.')
  })
  it('the staffer speaks only to us, and the public writer never says we', () => {
    for (const v of Object.values(words.NUMBERS_PUBLIC).flat()) expect(`${v.text} ${v.text2 ?? ''}`).not.toMatch(/\b(we|us|our)\b/i)
    for (const v of Object.values(reportWords.REPORT_POOLS).flat()) expect(`${v.text} ${v.text2 ?? ''}`).not.toMatch(/\b(we|us|our)\b/i)
  })
})
