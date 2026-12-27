/**
 * The finder (docs/STORIES-IN-NUMBERS-DESIGN.md): runs every model over the save, keeps what is surprising enough
 * to be worth a stranger's five seconds, and says who it is for. Pure and deterministic; the words come from
 * words.ts and every number in them from the same reading the chart is drawn from.
 */
import { renderTemplate, type ContentVariant } from '../contentEngine'
import { capSentences, stableSeed, theClub } from '../prose'
import { pointsPerGame } from '@engine/league/customRules'
import {
  clubReads, finishing, finishVersions, goalieVersions, goaltending, money, pace, round, saveText, tradeRead, yardstick,
  type ClubRead, type FinishRead, type GoalieRead, type MoneyLine, type MoneyRead, type PaceRead,
} from './models'
import type { NMan, NTrade, NumbersChart, NumbersFacts, NumbersFinding, NumbersShape } from './types'
import { NUMBERS_CAVEAT, NUMBERS_HOW, NUMBERS_PUBLIC, NUMBERS_STAFF, NUMBERS_WRAPPED, TOP_ONLY } from './words'

/** Under this, a finding is not told to anybody. */
export const SURPRISE_BAR = 45
/** Dots a stored scatter keeps: enough to see the crowd, few enough to save. */
export const DOT_CAP = 120

export interface Club { id: string; name: string; short: string; city: string }
export type ClubNames = (teamId: string) => Club

export interface Candidate {
  shape: NumbersShape
  subject: string
  tone: string
  teamIds: string[]
  playerIds: string[]
  big: { value: string; label: string }
  slots: Record<string, string>
  chart: () => NumbersChart
  surprise: number
  /** First on its list, league-wide and inside his own club: some lines only hold for him. */
  top: boolean
  ownTop: boolean
}

const cap100 = (n: number): number => Math.max(0, Math.min(100, Math.round(n)))
const lastName = (name: string): string => { const w = name.trim().split(/\s+/); return w.length > 1 ? w.slice(1).join(' ') : name }
export const ordinalText = (n: number): string => { const t = n % 100; const s = t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'; return `${n}${s}` }
export const moneyText = (n: number): string => (n >= 1e6 ? `$${round(n / 1e6, 1)} million` : `$${Math.round(n).toLocaleString('en-US')}`)
const role = (m: NMan): string => (m.pos === 'D' ? 'defenseman' : m.pos === 'G' ? 'goalie' : 'forward')

function manSlots(m: NMan, club: Club): Record<string, string> {
  return { name: m.name, last: lastName(m.name), role: role(m), gp: String(m.gp), ...clubSlots(club) }
}
function clubSlots(c: Club): Record<string, string> {
  return { club: theClub(c.name), Club: theClub(c.name, true), clubShort: c.short, city: c.city }
}

/* ────────────────────────── charts ────────────────────────── */

/** Everybody as dots, the ends named, the subject lit. Thinned evenly by a stable order so a save stays small. */
export function scatterOf(args: {
  pts: Array<{ id: string; name: string; teamId?: string; x: number; y: number }>
  lit: string[]
  line: [number, number]
  x: string; y: string
  fmt: { x: 'pct' | 'money' | 'n'; y: 'pct' | 'money' | 'n' }
  over: string; under: string; subject: 'club' | 'player'
  d?: [number, number]
}): Extract<NumbersChart, { kind: 'scatter' }> {
  const [a, b] = args.line
  const off = (p: { x: number; y: number }): number => p.y - (a + b * p.x)
  const sorted = [...args.pts].sort((p, q) => off(q) - off(p) || p.id.localeCompare(q.id))
  const keep = new Set([...args.lit, ...sorted.slice(0, 2).map((p) => p.id), ...sorted.slice(-2).map((p) => p.id)])
  const named = args.pts.filter((p) => keep.has(p.id))
  const rest = args.pts.filter((p) => !keep.has(p.id)).sort((p, q) => stableSeed(p.id) - stableSeed(q.id) || p.id.localeCompare(q.id)).slice(0, Math.max(0, DOT_CAP - named.length))
  const [dx, dy] = args.d ?? [1, 1]
  return {
    kind: 'scatter', x: args.x, y: args.y, fmt: args.fmt,
    dots: [...rest, ...named].map((p) => [p.id, round(p.x, dx), round(p.y, dy)]),
    named: named.map((p) => ({ id: p.id, name: p.name, ...(p.teamId ? { teamId: p.teamId } : {}) })),
    lit: args.lit, line: [round(a, 4), round(b, 4)], over: args.over, under: args.under, subject: args.subject,
  }
}

export function finishScatter(reads: FinishRead[], lit: string[]): NumbersChart {
  return scatterOf({
    pts: reads.map((r) => ({ id: r.man.id, name: r.man.name, teamId: r.man.teamId, x: r.expected, y: r.man.g })), lit, line: [0, 1],
    x: 'Goals his chances were worth', y: 'Goals scored', fmt: { x: 'n', y: 'n' }, over: 'Scoring more than the chances', under: 'Scoring less than the chances', subject: 'player', d: [1, 0],
  })
}

export function goalieScatter(reads: GoalieRead[], lit: string[]): NumbersChart {
  return scatterOf({
    pts: reads.map((r) => ({ id: r.man.id, name: r.man.name, teamId: r.man.teamId, x: r.expected, y: r.man.ga })), lit, line: [0, 1],
    x: 'Goals an average goalie allows on his shots', y: 'Goals allowed', fmt: { x: 'n', y: 'n' }, over: 'Letting in more than the shots', under: 'Keeping out more than the shots', subject: 'player', d: [1, 0],
  })
}

export function clubScatter(reads: ClubRead[], lit: string[]): NumbersChart {
  const xs = reads.map((r) => [r.play, r.fair] as const)
  const [p, q] = [xs[0]!, xs.find((x) => Math.abs(x[0] - xs[0]![0]) > 1e-9) ?? [xs[0]![0] + 1, xs[0]![1]] as const]
  const b = (q[1] - p[1]) / (q[0] - p[0])
  return scatterOf({
    pts: reads.map((r) => ({ id: r.club.id, name: r.club.abbr, teamId: r.club.id, x: r.play * 100, y: r.ptsPct * 100 })), lit, line: [(p[1] - b * p[0]) * 100, b],
    x: 'Share of goals and chances', y: 'Share of the points available', fmt: { x: 'pct', y: 'pct' }, over: 'More points than the play', under: 'Fewer points than the play', subject: 'club',
  })
}

export function moneyScatter(l: MoneyLine, lit: string[]): NumbersChart {
  return scatterOf({
    pts: l.reads.map((r) => ({ id: r.man.id, name: r.man.name, teamId: r.man.teamId, x: r.man.salary / 1e6, y: r.per })), lit, line: l.line,
    x: 'Cap hit', y: 'Points over a full season', fmt: { x: 'money', y: 'n' }, over: 'More than he costs', under: 'Less than he costs', subject: 'player', d: [2, 0],
  })
}

/** One club's shooters: what they have against what the chances were worth, the widest gaps kept. */
export function clubGap(reads: FinishRead[], teamId: string, lit: string[], top = 8): NumbersChart {
  const mine = reads.filter((r) => r.man.teamId === teamId)
  const keep = [...mine].sort((a, b) => Number(lit.includes(b.man.id)) - Number(lit.includes(a.man.id)) || Math.abs(b.gap) - Math.abs(a.gap) || a.man.id.localeCompare(b.man.id)).slice(0, top)
  return {
    kind: 'gap', expected: 'Chances worth', actual: 'Goals', lit,
    rows: keep.sort((a, b) => a.gap - b.gap || a.man.id.localeCompare(b.man.id)).map((r) => ({ id: r.man.id, name: r.man.name, teamId, expected: round(r.expected, 1), actual: r.man.g })),
  }
}

export function paceChart(f: NumbersFacts, r: PaceRead): NumbersChart {
  const m = r.man
  return {
    kind: 'pace', playerId: m.id, name: m.name, teamId: m.teamId, games: f.games,
    now: { gp: m.gp, g: m.g, pace: Math.round(r.pace) },
    past: m.past.filter((s) => s.gp >= 20).slice(-4).map((s) => ({ season: s.season, gp: s.gp, g: s.g, per: Math.round((s.g / s.gp) * f.games) })),
    land: r.land,
  }
}

export function ledgerChart(t: NTrade): NumbersChart {
  return {
    kind: 'ledger', unit: 'Points, and two for each goalie win',
    sides: t.sides.map((s) => ({
      teamId: s.teamId, total: s.value, seasons: s.bySeason.map((x) => ({ ...x })),
      assets: [...s.assets].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)).slice(0, 5).map((a) => ({ label: a.label, ...(a.playerId ? { playerId: a.playerId } : {}), value: a.value })),
    })),
  }
}

/** A club week by week: the points it has against the points its play was worth. */
export function clubLine(f: NumbersFacts, teamId: string, reads: ClubRead[]): NumbersChart | null {
  const me = reads.find((r) => r.club.id === teamId)
  if (!me || reads.length < 2) return null
  const o = reads.find((r) => Math.abs(r.play - me.play) > 1e-9)
  if (!o) return null
  const b = (o.fair - me.fair) / (o.play - me.play); const a = me.fair - b * me.play
  const pts: Array<{ gp: number; actual: number; expected: number }> = []
  const rows = [...f.weeks.map((w) => w.clubs[teamId]), [me.club.gp, me.club.pts, me.club.gf, me.club.xgf, me.club.ga, me.club.xga] as const]
  for (const w of rows) {
    if (!w) continue
    const [gp, p, gf, xgf, ga, xga] = w
    if (gp < 5 || xgf + xga <= 0 || pts[pts.length - 1]?.gp === gp) continue
    const play = (gf / Math.max(1, gf + ga) + xgf / (xgf + xga)) / 2
    pts.push({ gp, actual: p, expected: round((a + b * play) * pointsPerGame() * gp, 1) })
  }
  return pts.length >= 4 ? { kind: 'line', teamId, par: round(reads.reduce((n, r) => n + r.ptsPct * pointsPerGame(), 0) / reads.length, 3), actual: 'Points', expected: 'What the play was worth', points: pts } : null
}

/* ────────────────────────── the slots of each reading ────────────────────────── */

export function finishSlots(r: FinishRead, club: Club): Record<string, string> {
  const exp = Math.round(r.expected)
  return { ...manSlots(r.man, club), g: String(r.man.g), shots: String(r.man.shots), exp: String(exp), gap: String(Math.abs(r.man.g - exp)), sh: ((r.man.g / Math.max(1, r.man.shots)) * 100).toFixed(1).replace(/\.0$/, '') }
}
export function goalieSlots(r: GoalieRead, club: Club): Record<string, string> {
  const exp = Math.round(r.expected)
  return { ...manSlots(r.man, club), exp: String(exp), ga: String(r.man.ga), sa: String(r.man.sa), svp: saveText(r.sv), gap: String(Math.abs(exp - r.man.ga)) }
}
export function clubReadSlots(r: ClubRead, club: Club): Record<string, string> {
  const fair = Math.round(r.fair * pointsPerGame() * r.club.gp)
  return { ...clubSlots(club), gp: String(r.club.gp), pts: String(r.club.pts), fair: String(fair), gap: String(Math.abs(r.club.pts - fair)), tableRank: ordinalText(r.tableRank), playRank: ordinalText(r.playRank) }
}
export function paceSlots(f: NumbersFacts, r: PaceRead, club: Club): Record<string, string> {
  const gp = f.clubs.find((c) => c.id === r.man.teamId)?.gp ?? r.man.gp
  return { ...manSlots(r.man, club), g: String(r.man.g), pace: String(Math.round(r.pace)), low: String(r.land.low), mid: String(r.land.mid), high: String(r.land.high), left: String(Math.max(0, f.games - gp)) }
}
export function moneySlots(r: MoneyRead, club: Club): Record<string, string> {
  const per = Math.round(r.per); const fair = Math.max(0, Math.round(r.fair))
  return { ...manSlots(r.man, club), cap: moneyText(r.man.salary), per: String(per), fair: String(fair), gap: String(Math.abs(per - fair)) }
}

/* ────────────────────────── candidates ────────────────────────── */

export interface FinderOptions {
  /** Only subjects belonging to this club, drawn as the club sees itself. */
  own?: string
  /** The season is over: no pace stories. */
  settled?: boolean
}

export function candidates(f: NumbersFacts, clubs: ClubNames, opt: FinderOptions = {}): Candidate[] {
  const out: Candidate[] = []
  const mine = (teamId: string): boolean => !opt.own || teamId === opt.own
  const each = <T>(sorted: T[], n: number, team: (x: T) => string, tell: (x: T, top: boolean, ownTop: boolean) => void): void => {
    const seen = new Set<string>()
    let told = 0
    sorted.forEach((x, i) => {
      const t = team(x); const first = !seen.has(t); seen.add(t)
      if (told >= n || !mine(t)) return
      told++
      tell(x, i === 0, first)
    })
  }

  // 1. Finishing luck.
  const loose = finishing(f, 2)
  const reads = loose.filter((r) => r.expected >= 6)
  for (const cold of [true, false]) {
    const list = reads.filter((r) => (cold ? r.gap <= -4.5 && r.z <= -1.5 : r.gap >= 4.5 && r.z >= 1.5)).sort((a, b) => (cold ? a.gap - b.gap : b.gap - a.gap) || a.man.id.localeCompare(b.man.id))
    each(list, 3, (r) => r.man.teamId, (r, top, ownTop) => {
      out.push({
        shape: 'finish', tone: cold ? 'cold' : 'hot', subject: `finish:${r.man.id}`, teamIds: [r.man.teamId], playerIds: [r.man.id],
        big: { value: String(Math.abs(r.man.g - Math.round(r.expected))), label: cold ? 'goals short of his chances' : 'goals more than his chances' },
        slots: finishSlots(r, clubs(r.man.teamId)), surprise: cap100(30 * Math.abs(r.z)), top, ownTop,
        chart: () => (opt.own ? clubGap(reads, r.man.teamId, [r.man.id]) : { kind: 'countdown', unit: 'goals against expected', signed: true, lit: [r.man.id], versions: finishVersions(reads, loose, cold) }),
      })
    })
  }

  // 2. Goalies.
  const gs = goaltending(f)
  for (const best of [true, false]) {
    const list = gs.filter((r) => (best ? r.saved >= 6 && r.z >= 0.9 : r.saved <= -6 && r.z <= -0.9)).sort((a, b) => (best ? b.saved - a.saved : a.saved - b.saved) || a.man.id.localeCompare(b.man.id))
    each(list, 3, (r) => r.man.teamId, (r, top, ownTop) => {
      out.push({
        shape: 'goalies', tone: best ? 'best' : 'worst', subject: `goalies:${r.man.id}`, teamIds: [r.man.teamId], playerIds: [r.man.id],
        big: { value: String(Math.abs(Math.round(r.expected) - r.man.ga)), label: best ? 'goals kept out' : 'goals more than an average goalie' },
        slots: goalieSlots(r, clubs(r.man.teamId)), surprise: cap100(30 * Math.abs(r.z)), top, ownTop,
        chart: () => (opt.own ? goalieScatter(gs, [r.man.id]) : { kind: 'countdown', unit: 'goals kept out', signed: true, lit: [r.man.id], versions: goalieVersions(gs, best) }),
      })
    })
  }

  // 3. Clubs: the table against the play.
  const cr = clubReads(f)
  const sd = Math.sqrt(cr.reduce((s, r) => s + r.gapPts ** 2, 0) / Math.max(1, cr.length)) || 1
  for (const lucky of [true, false]) {
    // To strangers it is a story when the table puts a club on the wrong side of the line.
    const list = cr.filter((r) => (lucky ? r.gapPts >= 4 && r.playRank > r.tableRank : r.gapPts <= -4 && r.playRank < r.tableRank))
      .filter((r) => opt.own || (lucky ? r.tableRank <= 16 : r.playRank <= 16))
      .sort((a, b) => (lucky ? b.gapPts - a.gapPts : a.gapPts - b.gapPts) || a.club.id.localeCompare(b.club.id))
    each(list, 2, (r) => r.club.id, (r, top, ownTop) => {
      const s = clubReadSlots(r, clubs(r.club.id))
      out.push({
        shape: 'clubs', tone: lucky ? 'flattered' : 'unlucky', subject: `clubs:${r.club.id}`, teamIds: [r.club.id], playerIds: [],
        big: { value: s.gap!, label: lucky ? 'points more than the play' : 'points short of the play' },
        slots: s, surprise: cap100(36 * (Math.abs(r.gapPts) / sd)), top, ownTop,
        chart: () => (opt.own ? clubLine(f, r.club.id, cr) : null) ?? clubScatter(cr, [r.club.id]),
      })
    })
  }

  // 4. Is it sustainable.
  if (!opt.settled) {
    const y = yardstick(f)
    const ps = f.men.filter((m) => m.pos !== 'G' && m.gp >= 15 && m.gp <= 62 && m.g >= 6).map((m) => pace(f, m, y))
    for (const slow of [true, false]) {
      const by = (r: PaceRead): number => (slow ? 1 : -1) * (r.pace - r.land.mid)
      const list = ps.filter((r) => by(r) >= 5 && (slow ? r.pace >= (opt.own ? 20 : 34) : r.land.mid >= (opt.own ? 15 : 22))).sort((a, b) => by(b) - by(a) || a.man.id.localeCompare(b.man.id))
      each(list, 3, (r) => r.man.teamId, (r, top, ownTop) => {
        out.push({
          shape: 'pace', tone: slow ? 'slows' : 'rises', subject: `pace:${r.man.id}`, teamIds: [r.man.teamId], playerIds: [r.man.id],
          big: { value: String(r.land.mid), label: `goals by the end, not ${Math.round(r.pace)}` },
          slots: paceSlots(f, r, clubs(r.man.teamId)), surprise: cap100(6 * by(r)), top, ownTop, chart: () => paceChart(f, r),
        })
      })
    }
  }

  // 5. Who won the trade.
  const trades = f.trades.map(tradeRead).filter((r) => r.winner !== null && (!opt.own || r.trade.mine)).sort((a, b) => b.margin - a.margin || a.trade.id.localeCompare(b.trade.id))
  for (const r of trades.slice(0, 4)) {
    const w = r.trade.sides[r.winner!]; const l = r.trade.sides[r.winner === 0 ? 1 : 0]
    const best = [...w.assets].filter((a) => a.playerId).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))[0]
    // The line says he is most of it, so he has to be.
    if (!best || best.value < w.value * 0.5) continue
    const [wc, lc] = [clubs(w.teamId), clubs(l.teamId)]
    const mineWon = opt.own === w.teamId
    const part = mineWon ? lc : wc
    out.push({
      shape: 'trade', tone: !opt.own ? 'won' : mineWon ? 'mineWon' : 'mineLost', subject: `trade:${r.trade.id}`, teamIds: [w.teamId, l.teamId], playerIds: [best.playerId!],
      big: { value: `${w.value}-${l.value}`, label: 'points and goalie wins since' },
      slots: {
        winner: theClub(wc.name), Winner: theClub(wc.name, true), loser: theClub(lc.name), Loser: theClub(lc.name, true), winShort: wc.short, loseShort: lc.short,
        winV: String(w.value), loseV: String(l.value), mineV: String(mineWon ? w.value : l.value), theirV: String(mineWon ? l.value : w.value), partShort: part.short, when: r.trade.when, best: best.label,
      },
      surprise: cap100(30 + r.margin * 0.45), top: false, ownTop: false, chart: () => ledgerChart(r.trade),
    })
  }

  // 6. What the money buys.
  for (const pos of ['F', 'D'] as const) {
    const l = money(f, pos)
    if (l.reads.length < 30) continue
    const spread = Math.sqrt(l.reads.reduce((s, r) => s + r.gap ** 2, 0) / l.reads.length) || 1
    for (const cheap of [true, false]) {
      const list = l.reads.filter((r) => (cheap ? r.gap >= 12 : r.gap <= -12 && r.man.salary >= 4e6 && r.fair <= l.best)).sort((a, b) => (cheap ? b.gap - a.gap : a.gap - b.gap) || a.man.id.localeCompare(b.man.id))
      each(list, 2, (r) => r.man.teamId, (r, top, ownTop) => {
        const s = moneySlots(r, clubs(r.man.teamId))
        out.push({
          shape: 'money', tone: cheap ? 'bargain' : 'dear', subject: `money:${r.man.id}`, teamIds: [r.man.teamId], playerIds: [r.man.id],
          big: { value: s.gap!, label: cheap ? 'points a season above his price' : 'points a season under his price' },
          slots: s, surprise: cap100(18 * (Math.abs(r.gap) / spread)), top, ownTop, chart: () => moneyScatter(l, [r.man.id]),
        })
      })
    }
  }
  return out
}

/* ────────────────────────── words ────────────────────────── */

export type NumbersVoice = 'public' | 'staff' | 'wrapped'

/** Fill a line and tidy the start of every sentence a slot opened ("in the summer of..." → "In the summer of..."). */
export function fillLine(text: string, slots: Record<string, string>): string {
  const s = capSentences(renderTemplate(text, slots))
  return s.replace(/^[a-z]/, (c) => c.toUpperCase()).replace(/(?<!\b(?:St|Mr|Jr|vs))([.!?]\s+)([a-z])/g, (_m, a: string, c: string) => a + c.toUpperCase())
}

/** The line for a finding: unused ones first, stable by key. `used` is what this speaker has already said. */
export function pickLine(pool: ContentVariant[], key: string, used: readonly string[], top: boolean): ContentVariant | null {
  const ok = pool.filter((v) => top || !TOP_ONLY.has(v.id))
  if (!ok.length) return null
  const fresh = ok.filter((v) => !used.includes(v.id))
  if (fresh.length) return fresh[stableSeed(key) % fresh.length]!
  return [...ok].sort((a, b) => used.lastIndexOf(a.id) - used.lastIndexOf(b.id))[0]!
}

export function tell(c: Candidate, f: Pick<NumbersFacts, 'year' | 'day'>, voice: NumbersVoice, used: readonly string[] = []): { finding: NumbersFinding; line: string } | null {
  const pools = voice === 'public' ? NUMBERS_PUBLIC : voice === 'staff' ? NUMBERS_STAFF : NUMBERS_WRAPPED
  const v = pickLine(pools[`${c.shape}:${c.tone}`] ?? [], `${f.year}|${f.day}|${c.subject}|${voice}`, used, voice === 'staff' ? c.ownTop : c.top)
  if (!v) return null
  return {
    line: v.id,
    finding: {
      id: `${f.year}-${f.day}-${voice[0]}-${c.subject}`, shape: c.shape, subject: c.subject, tone: c.tone, year: f.year, day: f.day,
      teamIds: c.teamIds, playerIds: c.playerIds, big: c.big, headline: fillLine(v.text, c.slots), body: fillLine(v.text2 ?? '', c.slots),
      how: NUMBERS_HOW[c.shape], caveat: NUMBERS_CAVEAT[c.shape], chart: c.chart(), surprise: c.surprise,
    },
  }
}

/* ────────────────────────── the choice ────────────────────────── */

/** What has been told in public, oldest first: enough to never repeat a shape two weeks running or a subject in a season. */
export interface Told { year: number; day: number; shape: NumbersShape; subject: string }

export interface Relevance {
  /** The GM's club, the clubs he measures himself against, and the men people know. */
  userTeamId: string
  rivals: ReadonlySet<string>
  stars: ReadonlySet<string>
}

export function relevance(c: Candidate, r: Relevance): number {
  let n = 0
  if (c.teamIds.includes(r.userTeamId)) n += 14
  else if (c.teamIds.some((t) => r.rivals.has(t))) n += 8
  if (c.playerIds.some((p) => r.stars.has(p))) n += 12
  if (c.top) n += 6
  return n
}

/** The week's one public story, or null when nothing clears the bar. */
export function pickOfTheWeek(cs: Candidate[], told: readonly Told[], r: Relevance, year: number, bar = SURPRISE_BAR): Candidate | null {
  const last = told[told.length - 1]
  const subjects = new Set(told.filter((t) => t.year === year).map((t) => t.subject))
  const trades = new Set(told.filter((t) => t.shape === 'trade').map((t) => t.subject)) // a trade is re-scored once in a save
  // The same man is not two stories in two months, whatever the shape.
  const men = new Set(told.slice(-8).map((t) => t.subject.split(':')[1]))
  const shapes = told.slice(-5).map((t) => t.shape)
  const ok = cs.filter((c) => c.surprise >= bar && c.shape !== last?.shape && !subjects.has(c.subject) && !trades.has(c.subject) && !men.has(c.subject.split(':')[1]))
  const score = (c: Candidate): number => c.surprise * 0.6 + relevance(c, r) - 12 * shapes.filter((s) => s === c.shape).length
  return [...ok].sort((a, b) => score(b) - score(a) || a.subject.localeCompare(b.subject))[0] ?? null
}

/** Our own people are worth a look at a gap that would not make a national column. */
const OWN_BAR = 25

/** Two or three live findings about our own club, the most surprising first: one of each shape while there are enough. */
export function ownFindings(cs: Candidate[], n = 3): Candidate[] {
  const out: Candidate[] = []
  const men = new Set<string>()
  const sorted = [...cs].sort((a, b) => b.surprise - a.surprise || a.subject.localeCompare(b.subject))
  for (const [bar, least, again] of [[SURPRISE_BAR, n, false], [OWN_BAR, Math.min(n, 2), false], [OWN_BAR, Math.min(n, 2), true]] as const) {
    for (const c of sorted) {
      if (out.length >= least) break
      const who = c.subject.split(':')[1]!
      if (c.surprise < bar || men.has(who) || out.some((x) => x.shape === c.shape && (!again || x.tone === c.tone))) continue
      men.add(who)
      out.push(c)
    }
  }
  return out
}
