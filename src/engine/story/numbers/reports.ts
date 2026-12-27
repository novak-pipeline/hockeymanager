/**
 * Reports our own analyst writes when the GM asks (docs/STORIES-IN-NUMBERS-DESIGN.md): a club, a man, or two men
 * side by side. How far down the versions he goes depends on how good he is, so a weaker one can be wrong with
 * perfectly real numbers. What he leans on never changes, so a GM who reads him learns when to discount him. He
 * puts his name to one call, and the season grades it.
 */
import type { ContentVariant } from '../contentEngine'
import { stableSeed, theClub } from '../prose'
import { averageShare, pointsPerGame } from '@engine/league/customRules'
import {
  clubGap, clubLine, clubReadSlots, clubScatter, fillLine, finishScatter, finishSlots, goalieScatter, goalieSlots, moneyScatter, moneySlots, paceChart, paceSlots, pickLine,
  type ClubNames,
} from './finder'
import { clubReads, finishing, goaltending, money, pace, round, saveText, signedText, yardstick, type ClubRead, type FinishRead, type PaceRead } from './models'
import type { NMan, NumbersChart, NumbersFacts } from './types'
import { NUMBERS_CAVEAT, NUMBERS_HOW } from './words'
import { HOW_PLAIN, LEAN_WORDS, REPORT_CALL, REPORT_OPEN, REPORT_OPEN_GOALIE, REPORT_POOLS, REPORT_THIN, REPORT_VERDICT } from './reportWords'

export type ReportKind = 'team' | 'player' | 'compare'
export type Lean = keyof typeof LEAN_WORDS

export interface ReportAuthor { id: string; name: string; /** 1 stops at the obvious number, 3 fixes every flaw he knows of. */ depth: 1 | 2 | 3; lean: Lean }

export interface ReportSection { headline: string; body: string; how?: string; caveat?: string; chart?: NumbersChart }
export interface ReportCall { text: string; what: 'goals' | 'points'; id: string; low: number; mid: number; high: number; /** How it ended, once the season is over. */ result?: number }

export interface NumbersReport {
  id: string
  kind: ReportKind
  ids: string[]
  title: string
  year: number
  day: number
  dateISO: string
  staffId: string
  staffName: string
  opener: string
  sections: ReportSection[]
  call?: ReportCall
  seen?: boolean
}

export const MIN_GAMES = 10

export function authorOf(s: { id: string; name: string; rating: number }): ReportAuthor {
  const leans: Lean[] = ['results', 'chances', 'record']
  return { id: s.id, name: s.name, depth: s.rating >= 75 ? 3 : s.rating >= 60 ? 2 : 1, lean: leans[stableSeed(`lean|${s.id}`) % 3]! }
}
/** Days he needs: the good ones are quick, and two men take longer than one. */
export const daysNeeded = (a: ReportAuthor, kind: ReportKind): number => (a.depth === 3 && kind !== 'compare' ? 1 : 2)

/** His own version of where a man's goals finish. A weak analyst leans on the pace; every analyst leans a little his own way. */
export function staffPace(f: Pick<NumbersFacts, 'men' | 'clubs' | 'games'>, r: PaceRead, a: ReportAuthor): PaceRead {
  const naive = (a.depth === 1 ? 0.45 : a.depth === 2 ? 0.15 : 0) + (a.lean === 'results' ? 0.2 : 0)
  let mid = r.land.mid + (r.pace - r.land.mid) * naive
  if (a.lean === 'record' && r.usual !== null) {
    const left = Math.max(0, f.games - r.man.gp)
    mid += (r.man.g + (r.usual / f.games) * left - mid) * 0.35
  }
  const m = Math.max(r.man.g, Math.round(mid))
  const d = m - r.land.mid
  return { ...r, land: { low: Math.max(r.man.g, r.land.low + d), mid: m, high: r.land.high + d } }
}

/** Fewer games than this left and a call is just reading out the table. */
const CALL_LEFT = 12

/** Where a club's points finish. His lean again: results men project the record, the others project the play. */
export function staffPoints(r: ClubRead, left: number, a: Pick<ReportAuthor, 'depth' | 'lean'>): { low: number; mid: number; high: number } {
  const w = (a.depth === 1 ? 0.6 : a.depth === 2 ? 0.35 : 0.2) + (a.lean === 'results' ? 0.2 : 0)
  const rate = r.ptsPct * w + r.fair * (1 - w)
  // Pulled a third of the way back to the middle: half a season never repeats in full.
  const mid = Math.round(r.club.pts + (averageShare() + (rate - averageShare()) * 0.67) * pointsPerGame() * left)
  const spread = Math.round(1.28 * Math.sqrt(0.9 * left + (POINTS_DRIFT * left) ** 2))
  return { low: mid - spread, mid, high: mid + spread }
}
/** How far a club's true level is off our reading of it, in points a game. */
const POINTS_DRIFT = 0.12

const line = (pool: ContentVariant[], key: string, slots: Record<string, string>): { text: string; text2: string } => {
  const v = pickLine(pool, key, [], true)
  return { text: v ? fillLine(v.text, slots) : '', text2: v?.text2 ? fillLine(v.text2, slots) : '' }
}

export interface ReportAsk { id: string; kind: ReportKind; ids: string[] }

export function writeReport(f: NumbersFacts, ask: ReportAsk, a: ReportAuthor, clubs: ClubNames, meta: { dateISO: string; names: Record<string, string>; settled: boolean }): NumbersReport {
  const key = (part: string): string => `${ask.id}|${ask.ids.join(',')}|${part}`
  const say = (pool: string, slots: Record<string, string>): { headline: string; body: string } => { const l = line(REPORT_POOLS[pool] ?? [], key(pool), slots); return { headline: l.text, body: l.text2 } }
  const name = (id: string): string => meta.names[id] ?? ''
  const base = { id: ask.id, kind: ask.kind, ids: ask.ids, year: f.year, day: f.day, dateISO: meta.dateISO, staffId: a.id, staffName: a.name }
  const man = (id: string): NMan | undefined => f.men.find((m) => m.id === id)
  const thin = (title: string, who: string, gp: number): NumbersReport => ({ ...base, title, opener: line(REPORT_THIN, key('thin'), { name: who, gp: String(gp) }).text, sections: [] })
  const y = yardstick(f)
  const loose = finishing(f, 2)
  // A short-road analyst uses the plain count, the same for every position.
  const reads: FinishRead[] = a.depth === 1 ? loose.map((r) => ({ ...r, expected: r.plain, gap: r.man.g - r.plain, z: (r.man.g - r.plain) / Math.sqrt(Math.max(1, r.plain)) })) : loose
  const howFinish = a.depth === 1 ? HOW_PLAIN.finish : NUMBERS_HOW.finish

  const finishSection = (r: FinishRead, chart: NumbersChart): ReportSection => {
    const s = finishSlots(r, clubs(r.man.teamId))
    const tone = Math.abs(r.gap) < 3 || Math.abs(r.z) < 0.9 ? 'even' : r.gap < 0 ? 'cold' : 'hot'
    return { ...say(`finish:${tone}`, s), how: howFinish, caveat: NUMBERS_CAVEAT.finish, chart }
  }
  const moneySection = (m: NMan): ReportSection | null => {
    if (m.pos === 'G' || m.entry) return null
    const l = money(f, m.pos, MIN_GAMES)
    const r = l.reads.find((x) => x.man.id === m.id)
    if (!r || l.reads.length < 30 || r.fair > l.best) return null
    const tone = Math.abs(r.gap) < 7 ? 'even' : r.gap > 0 ? 'bargain' : 'dear'
    return { ...say(`money:${tone}`, moneySlots(r, clubs(m.teamId))), how: NUMBERS_HOW.money, caveat: NUMBERS_CAVEAT.money, chart: moneyScatter(l, [m.id]) }
  }
  const goalieSection = (id: string): ReportSection | null => {
    const gs = goaltending(f, 250)
    const r = gs.find((g) => g.man.id === id)
    if (!r) return null
    const tone = Math.abs(r.saved) < 4 ? 'even' : r.saved > 0 ? 'best' : 'worst'
    return { ...say(`goalies:${tone}`, goalieSlots(r, clubs(r.man.teamId))), how: NUMBERS_HOW.goalies, caveat: NUMBERS_CAVEAT.goalies, chart: goalieScatter(gs, [id]) }
  }

  if (ask.kind === 'team') {
    const id = ask.ids[0]!
    const c = f.clubs.find((x) => x.id === id)
    const names = clubs(id)
    const cr = clubReads(f, MIN_GAMES)
    const r = cr.find((x) => x.club.id === id)
    if (!c || !r) return thin(names.name, theClub(names.name), c?.gp ?? 0)
    const sections: ReportSection[] = []
    const tone = Math.abs(r.gapPts) < 3 || Math.abs(r.tableRank - r.playRank) < 3 ? 'even' : r.gapPts > 0 ? 'flattered' : 'unlucky'
    sections.push({ ...say(`clubs:${tone}`, clubReadSlots(r, names)), how: NUMBERS_HOW.clubs, caveat: NUMBERS_CAVEAT.clubs, chart: clubLine(f, id, cr) ?? clubScatter(cr, [id]) })
    const shooter = reads.filter((x) => x.man.teamId === id && x.expected >= 4).sort((p, q) => Math.abs(q.gap) - Math.abs(p.gap) || p.man.id.localeCompare(q.man.id))[0]
    if (shooter) {
      const s = finishSection(shooter, clubGap(reads, id, [shooter.man.id]))
      sections.push({ ...s, headline: `${shooter.man.name}: ${lower(s.headline)}` })
    }
    const g = f.men.filter((m) => m.pos === 'G' && m.teamId === id).sort((p, q) => q.sa - p.sa || p.id.localeCompare(q.id))[0]
    const gs = g ? goalieSection(g.id) : null
    if (g && gs) sections.push({ ...gs, headline: `${g.name}: ${lower(gs.headline)}` })
    const left = f.games - c.gp
    let call: ReportCall | undefined
    if (!meta.settled && left >= CALL_LEFT) {
      const { low, mid, high } = staffPoints(r, left, a)
      call = { what: 'points', id, low, mid, high, text: line(REPORT_CALL.points, key('call'), { club: theClub(names.name), low: String(low), mid: String(mid), high: String(high) }).text }
    }
    return { ...base, title: names.name, opener: line(REPORT_OPEN.team, key('open'), { club: theClub(names.name), Club: theClub(names.name, true), gp: String(c.gp) }).text, sections, ...(call ? { call } : {}) }
  }

  if (ask.kind === 'player') {
    const m = man(ask.ids[0]!)
    if (!m || m.gp < MIN_GAMES) return thin(m?.name ?? name(ask.ids[0]!), m?.name ?? name(ask.ids[0]!), m?.gp ?? 0)
    const club = clubs(m.teamId)
    const sections: ReportSection[] = []
    if (m.pos === 'G') {
      const s = goalieSection(m.id)
      if (!s) return thin(m.name, m.name, m.gp)
      sections.push(s)
      const gs = goaltending(f, 120)
      const mine = gs.find((g) => g.man.id === m.id)
      const other = gs.filter((g) => g.man.teamId === m.teamId && g.man.id !== m.id).sort((p, q) => q.man.sa - p.man.sa || p.man.id.localeCompare(q.man.id))[0]
      if (mine && other) sections.push({ ...say('partner', { name: m.name, other: other.man.name, mineSaved: signedText(mine.saved), otherSaved: signedText(other.saved) }), how: NUMBERS_HOW.goalies, chart: versus(f, m, other.man) })
      return { ...base, title: m.name, opener: line(REPORT_OPEN_GOALIE, key('open'), { name: m.name, gp: String(m.gp), sa: String(m.sa) }).text, sections }
    }
    const r = reads.find((x) => x.man.id === m.id)
    if (r && r.expected >= 2) sections.push(finishSection(r, finishScatter(reads.filter((x) => x.man.pos === m.pos), [m.id])))
    let call: ReportCall | undefined
    const left = f.games - (f.clubs.find((x) => x.id === m.teamId)?.gp ?? m.gp)
    if (!meta.settled && r && left >= CALL_LEFT) {
      const pr = staffPace(f, pace(f, m, y), a)
      const s = paceSlots(f, pr, club)
      call = { what: 'goals', id: m.id, ...pr.land, text: line(REPORT_CALL.goals, key('call'), s).text }
      sections.push({ ...say(`pace:${pr.land.mid <= pr.pace - 3 ? 'slows' : pr.land.mid >= pr.pace + 3 ? 'rises' : 'even'}`, s), how: a.depth === 1 || a.lean === 'results' ? HOW_PLAIN.pace : NUMBERS_HOW.pace, caveat: NUMBERS_CAVEAT.pace, chart: paceChart(f, pr) })
    }
    const ms = moneySection(m)
    if (ms) sections.push(ms)
    if (!sections.length) return thin(m.name, m.name, m.gp)
    return { ...base, title: m.name, opener: line(REPORT_OPEN.player, key('open'), { name: m.name, gp: String(m.gp) }).text, sections, ...(call ? { call } : {}) }
  }

  const [p, q] = [man(ask.ids[0]!), man(ask.ids[1]!)]
  const title = `${p?.name ?? name(ask.ids[0]!)} and ${q?.name ?? name(ask.ids[1]!)}`
  const short = [p, q].find((m) => !m || m.gp < MIN_GAMES)
  if (!p || !q || short) return thin(title, short?.name ?? name(p ? ask.ids[1]! : ask.ids[0]!), short?.gp ?? 0)
  const slots = (w: NMan, l: NMan): Record<string, string> => ({ w: w.name, l: l.name, a: p.name, b: q.name })
  const sections: ReportSection[] = []
  if (p.pos === 'G') {
    const gs = goaltending(f, 120)
    const [gp, gq] = [gs.find((g) => g.man.id === p.id), gs.find((g) => g.man.id === q.id)]
    if (!gp || !gq) return thin(title, (gp ? q : p).name, (gp ? q : p).gp)
    const rate = (g: typeof gp): number => g.saved / g.man.sa
    const wide = Math.abs(rate(gp) - rate(gq)) >= 0.006
    const [w, l] = rate(gp) >= rate(gq) ? [p, q] : [q, p]
    const v = line(REPORT_VERDICT[wide ? 'net' : 'netClose']!, key('verdict'), slots(w, l))
    sections.push({ headline: v.text, body: v.text2, how: NUMBERS_HOW.goalies, caveat: NUMBERS_CAVEAT.goalies, chart: versus(f, p, q) })
    sections.push({ headline: 'Where they sit in the league', body: 'Below the line is good here. The farther below, the more he has kept out.', how: NUMBERS_HOW.goalies, chart: goalieScatter(goaltending(f, 120), [p.id, q.id]) })
  } else {
    const pts = (m: NMan): number => ((m.g + m.a) / m.gp) * f.games
    const xg = (m: NMan): number => { const r = reads.find((x) => x.man.id === m.id); return ((r?.expected ?? 0) / m.gp) * f.games }
    const dp = pts(p) - pts(q); const dx = xg(p) - xg(q)
    const close = Math.abs(dp) < 6 && Math.abs(dx) < 3
    const agree = Math.sign(dp) === Math.sign(dx) || Math.abs(dx) < 1.5
    // A results man settles a split on points: he calls it clear for the scorer.
    const [w, l] = (close || agree || a.lean === 'results' ? (Math.abs(dp) < 1 ? dx : dp) : dx) >= 0 ? [p, q] : [q, p]
    const kind = close ? 'close' : agree ? 'clear' : a.lean === 'results' ? 'results' : 'split'
    const v = kind === 'results'
      ? { text: `${w.name}, on what he has done`, text2: `${l.name} gets the better chances, and I know how that argument goes. ${w.name} has the points. I go with the man who has scored them.` }
      : line(REPORT_VERDICT[kind]!, key('verdict'), slots(w, l))
    sections.push({ headline: v.text, body: v.text2, how: 'Everything is over a full season, so games missed do not decide it.', caveat: p.pos !== q.pos ? 'One of them is a defenseman. Points and chances ask more of the forward and less of what a defenseman is for.' : 'Defence, faceoffs and minutes are not in it.', chart: versus(f, p, q) })
    sections.push({ headline: 'Has either of them been lucky?', body: 'On the line, the goals match the chances. Above it, he has had some help.', how: howFinish, caveat: NUMBERS_CAVEAT.finish, chart: finishScatter(reads.filter((x) => x.man.pos === p.pos || x.man.pos === q.pos), [p.id, q.id]) })
  }
  return { ...base, title, opener: line(REPORT_OPEN.compare, key('open'), { a: p.name, b: q.name }).text, sections }
}

const lower = (s: string): string => (/^(I|[A-Z]{2,})\b/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1))

/** Two men on the same rows. */
export function versus(f: NumbersFacts, p: NMan, q: NMan): NumbersChart {
  const y = yardstick(f)
  const reads = finishing(f, 0)
  const head = (m: NMan): { id: string; name: string; teamId: string } => ({ id: m.id, name: m.name, teamId: m.teamId })
  const row = (label: string, v: (m: NMan) => number, t: (n: number) => string, more: { low?: boolean; from?: number; to?: number } = {}): Extract<NumbersChart, { kind: 'versus' }>['rows'][number] => {
    const [a, b] = [v(p), v(q)]
    return { label, a: round(a, 3), b: round(b, 3), aText: t(a), bText: t(b), ...more }
  }
  const n0 = (n: number): string => String(Math.round(n))
  const cash = (n: number): string => (n >= 1e6 ? `$${round(n / 1e6, 1)}M` : `$${Math.round(n / 1000)}K`)
  if (p.pos === 'G') {
    const saved = (m: NMan): number => m.xga * y.against - m.ga
    const reach = Math.max(10, Math.ceil(Math.abs(saved(p))), Math.ceil(Math.abs(saved(q))))
    return {
      kind: 'versus', a: head(p), b: head(q), rows: [
        row('Games', (m) => m.gp, n0), row('Wins', (m) => m.wins, n0),
        row('Save percentage, bars from .850', (m) => 1 - m.ga / Math.max(1, m.sa), saveText, { from: 0.85 }),
        row('Goals kept out against expected', saved, (n) => signedText(n), { from: -reach, to: reach }),
        row('Shots faced a game', (m) => m.sa / m.gp, (n) => n.toFixed(1)),
        row('Cap hit', (m) => m.salary, cash, { low: true }),
      ],
    }
  }
  const per = (v: (m: NMan) => number) => (m: NMan): number => (v(m) / m.gp) * f.games
  const read = (m: NMan): FinishRead | undefined => reads.find((r) => r.man.id === m.id)
  return {
    kind: 'versus', a: head(p), b: head(q), rows: [
      row('Points a season', per((m) => m.g + m.a), n0), row('Goals a season', per((m) => m.g), n0), row('Assists a season', per((m) => m.a), n0),
      row('Shots a game', (m) => m.shots / m.gp, (n) => n.toFixed(1)),
      row('Goals his chances are worth, a season', per((m) => read(m)?.expected ?? 0), n0),
      row('Cap hit', (m) => m.salary, cash, { low: true }),
    ],
  }
}

/** When the regular season is done: every open call gets its answer. */
export function settleCalls(reports: NumbersReport[], f: Pick<NumbersFacts, 'year' | 'men' | 'clubs'>): void {
  for (const r of reports) {
    if (!r.call || r.call.result !== undefined || r.year !== f.year) continue
    const v = r.call.what === 'goals' ? f.men.find((m) => m.id === r.call!.id)?.g : f.clubs.find((c) => c.id === r.call!.id)?.pts
    if (v !== undefined) r.call.result = v
  }
}

/** What a GM can have learned about him: how often he lands, and after three reports what he trusts. */
export function trackRecord(reports: readonly NumbersReport[], a: ReportAuthor): { made: number; hit: number; lean: string | null } {
  const his = reports.filter((r) => r.staffId === a.id)
  const graded = his.filter((r) => r.call?.result !== undefined)
  return { made: graded.length, hit: graded.filter((r) => r.call!.result! >= r.call!.low && r.call!.result! <= r.call!.high).length, lean: his.length >= 3 ? LEAN_WORDS[a.lean] : null }
}

