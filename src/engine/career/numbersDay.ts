/**
 * Stories in the numbers, the career's side (docs/STORIES-IN-NUMBERS-DESIGN.md): turns the save into the public
 * facts the models read, runs the week's column and our analyst's reports, and answers the Data Hub. The Career
 * hands in a narrow host; nothing here can see a rating.
 */
import type { NewsItem } from '@domain/news'
import { buildTradeTree, treeWeight, type TreeInputs, type TreeNode } from '@engine/story/tradeTree'
import { dealWhen, pickWords } from '@engine/story/tradeTreeWords'
import { stableSeed } from '@engine/story/prose'
import { candidates, ownFindings, pickOfTheWeek, tell, type ClubNames } from '@engine/story/numbers/finder'
import { authorOf, daysNeeded, MIN_GAMES, settleCalls, trackRecord, writeReport, type ReportKind } from '@engine/story/numbers/reports'
import { ASKS_MAX, PIECES_MAX, REPORTS_MAX, TOLD_MAX, type NumbersDesk } from '@engine/story/numbers/desk'
import { BOOK_FROM, bookFindings, type OwnBook } from '@engine/story/numbers/ownBook'
import type { NMan, NTrade, NTradeAsset, NTradeSide, NumbersFacts, NumbersFinding } from '@engine/story/numbers/types'

/** What the desk needs from the career: live public numbers, names, the date. */
export interface NumbersHost {
  desk: NumbersDesk
  year: number
  day: number
  games: number
  /** The regular season is being played. */
  playing: boolean
  todayISO: string
  userTeamId: string
  rivals: ReadonlySet<string>
  clubNames: ClubNames
  analyst: { id: string; name: string; rating: number } | null
  men: () => NMan[]
  standings: () => Array<{ teamId: string; abbr: string; name: string; gp: number; pts: number; gf: number; ga: number }>
  trees: () => TreeInputs
  /** Our own regular-season box scores, and who plays with whom now. */
  book: () => OwnBook
  nameOf: (playerId: string) => string | null
  post: (p: Pick<NewsItem, 'body' | 'teamId' | 'playerId' | 'salience' | 'engagement' | 'numbersId'>) => void
  mail: (headline: string, body: string, reportId: string, about: { playerId?: string }) => void
  addDays: (iso: string, n: number) => string
}

/* ────────────────────────── facts ────────────────────────── */

/** Deals older than this are history the models leave alone. */
const TRADE_YEARS = 8

const unspent = (n: TreeNode): boolean => n.outcome === 'pickHeld' || (!!n.drafted && unspent(n.drafted)) || (n.next?.received ?? []).some(unspent)

export function tradeFacts(inp: TreeInputs, year: number, userTeamId: string): NTrade[] {
  const out: NTrade[] = []
  for (const e of inp.events) {
    if (e.kind !== 'trade' || e.teamIds.length !== 2 || e.year >= year || e.year < year - TRADE_YEARS) continue
    if (!e.details?.assetsIn?.length && !e.details?.assetsOut?.length) continue
    const tree = buildTradeTree(inp, e.id)
    if (!tree) continue
    const total = treeWeight(tree.sides[0].totals) + treeWeight(tree.sides[1].totals)
    if (total < 25) continue
    // The side that is behind still has picks to use: too early to call it, however it looks today.
    const [a, b] = tree.sides
    if ((treeWeight(a.totals) < treeWeight(b.totals) ? a : b).received.some(unspent)) continue
    const side = (s: (typeof tree.sides)[number]): NTradeSide => {
      const assets: NTradeAsset[] = []
      const walk = (n: TreeNode): void => {
        if (n.kind === 'player' || !n.drafted) {
          assets.push({ label: n.kind === 'pick' ? pickWords(n.label) : n.label, ...(n.playerId ? { playerId: n.playerId } : {}), bySeason: n.bySeason ?? [], value: treeWeight(n.own) })
        }
        if (n.drafted) walk(n.drafted)
        for (const c of n.next?.received ?? []) walk(c)
      }
      s.received.forEach(walk)
      const seasons = new Map<number, number>()
      for (const a of assets) for (const x of a.bySeason) seasons.set(x.season, (seasons.get(x.season) ?? 0) + x.value)
      return { teamId: s.teamId, assets, value: treeWeight(s.totals), bySeason: [...seasons].sort((a, b) => a[0] - b[0]).map(([season, value]) => ({ season, value })) }
    }
    out.push({ id: e.id, year: e.year, day: e.day, when: dealWhen(e.year, e.day), mine: e.teamIds.includes(userTeamId), sides: [side(tree.sides[0]), side(tree.sides[1])] })
  }
  return out
}

export function numbersFacts(h: NumbersHost): NumbersFacts {
  const taped = h.desk.year === h.year ? h.desk.clubs : {}
  return {
    year: h.year, day: h.day, games: h.games, userTeamId: h.userTeamId, men: h.men(),
    clubs: h.standings().map((s) => {
      const t = taped[s.teamId]
      // A save from before the tape existed picks it up partway: no play numbers until they cover the season.
      const whole = t !== undefined && t[0] === s.gp
      return { id: s.teamId, abbr: s.abbr, name: s.name, gp: s.gp, pts: s.pts, gf: whole ? t[2] : s.gf, ga: whole ? t[4] : s.ga, xgf: whole ? t[3] : 0, xga: whole ? t[5] : 0 }
    }),
    weeks: h.desk.year === h.year ? h.desk.weeks : [],
    trades: tradeFacts(h.trees(), h.year, h.userTeamId),
  }
}

/* ────────────────────────── the day ────────────────────────── */

const COLUMN_EVERY = 7
/** Nobody has an opinion worth a chart before this. */
const COLUMN_FROM_GAMES = 16

export function numbersDay(h: NumbersHost): void {
  const d = h.desk
  if (h.playing && h.day > 0 && h.day - d.lastColumnDay >= COLUMN_EVERY) {
    d.lastColumnDay = h.day
    weekly(h)
  }
  if (!h.playing && d.year === h.year && d.reports.some((r) => r.call && r.call.result === undefined && r.year === h.year)) {
    const f = numbersFacts(h)
    if (f.clubs.some((c) => c.gp > 0)) settleCalls(d.reports, f)
  }
  fileDue(h)
}

function weekly(h: NumbersHost): void {
  const d = h.desk
  if (Object.keys(d.clubs).length) d.weeks.push({ day: h.day, clubs: structuredClone(d.clubs) })
  const played = h.standings().reduce((n, s) => Math.max(n, s.gp), 0)
  if (played < COLUMN_FROM_GAMES) return
  const f = numbersFacts(h)
  const stars = new Set([...f.men].filter((m) => m.pos !== 'G').sort((a, b) => b.g + b.a - a.g - a.a || a.id.localeCompare(b.id)).slice(0, 25).map((m) => m.id))
  const c = pickOfTheWeek(candidates(f, h.clubNames), d.told, { userTeamId: h.userTeamId, rivals: h.rivals, stars }, h.year)
  if (!c) return
  const t = tell(c, f, 'public', d.lines)
  if (!t) return
  d.told.push({ year: h.year, day: h.day, shape: c.shape, subject: c.subject })
  if (d.told.length > TOLD_MAX) d.told.splice(0, d.told.length - TOLD_MAX)
  d.lines.push(t.line)
  if (d.lines.length > TOLD_MAX) d.lines.splice(0, d.lines.length - TOLD_MAX)
  d.pieces.unshift(t.finding)
  if (d.pieces.length > PIECES_MAX) d.pieces.length = PIECES_MAX
  const seed = stableSeed(t.finding.id)
  h.post({
    body: `${t.finding.headline}${/[.!?]$/.test(t.finding.headline) ? '' : '.'} ${t.finding.body}`, numbersId: t.finding.id,
    ...(c.teamIds[0] ? { teamId: c.teamIds[0] } : {}), ...(c.playerIds[0] ? { playerId: c.playerIds[0] } : {}),
    // Under the inbox bar: a chart is something to come across, never mail.
    salience: 62, engagement: { likes: 700 + c.surprise * 30 + (seed % 2600), reposts: 60 + (seed % 540) },
  })
}

function fileDue(h: NumbersHost): void {
  const d = h.desk
  if (!d.asks.length) return
  const due = d.asks.filter((a) => a.dueISO <= h.todayISO)
  if (!due.length || !h.analyst) return
  d.asks = d.asks.filter((a) => !due.includes(a))
  const f = numbersFacts(h)
  const author = authorOf(h.analyst)
  for (const ask of due) {
    const r = writeReport(f, { id: ask.id, kind: ask.kind, ids: ask.ids }, author, h.clubNames, { dateISO: h.todayISO, names: ask.names, settled: !h.playing })
    d.reports.unshift(r)
    h.mail(`Your report on ${r.title}`, [r.opener, r.sections[0] ? `${r.sections[0].headline}${/[.!?]$/.test(r.sections[0].headline) ? '' : '.'} ${r.sections[0].body}` : '', r.call?.text ?? ''].filter(Boolean).join('\n\n'), r.id, ask.kind === 'player' ? { playerId: ask.ids[0]! } : {})
  }
  if (d.reports.length > REPORTS_MAX) d.reports.length = REPORTS_MAX
}

/* ────────────────────────── what the GM can do ────────────────────────── */

export function askForReport(h: NumbersHost, kind: ReportKind, ids: string[]): { ok: boolean; message: string } {
  const d = h.desk
  if (!h.analyst) return { ok: false, message: 'You have no data analyst. Hire one and he can start on this.' }
  const want = kind === 'compare' ? 2 : 1
  if (ids.length !== want || new Set(ids).size !== want) return { ok: false, message: kind === 'compare' ? 'Pick two different players.' : 'Pick someone first.' }
  if (d.asks.length >= ASKS_MAX) return { ok: false, message: `${h.analyst.name} already has ${ASKS_MAX} on his desk. Let him finish one.` }
  if (d.asks.some((a) => a.kind === kind && [...a.ids].sort().join() === [...ids].sort().join())) return { ok: false, message: 'He is already working on that one.' }
  const names: Record<string, string> = {}
  if (kind === 'team') {
    const s = h.standings().find((x) => x.teamId === ids[0])
    if (!s) return { ok: false, message: 'He only has numbers for clubs in our league.' }
    if (s.gp < MIN_GAMES) return { ok: false, message: `He needs about ${MIN_GAMES} games to go on. They have played ${s.gp}.` }
    names[ids[0]!] = s.name
  } else {
    const men = ids.map((id) => h.men().find((m) => m.id === id))
    for (let i = 0; i < ids.length; i++) {
      const name = h.nameOf(ids[i]!)
      if (!name) return { ok: false, message: 'He could not find that player.' }
      names[ids[i]!] = name
      const gp = men[i]?.gp ?? 0
      if (gp < MIN_GAMES) return { ok: false, message: gp === 0 ? `${name} has not played in the league this season. There is nothing to count.` : `${name} has played ${gp} ${gp === 1 ? 'game' : 'games'}. He needs about ${MIN_GAMES} to say anything.` }
    }
    if (kind === 'compare' && (men[0]!.pos === 'G') !== (men[1]!.pos === 'G')) return { ok: false, message: 'A goalie and a skater have no numbers in common. Pick two of a kind.' }
  }
  const author = authorOf(h.analyst)
  const n = daysNeeded(author, kind)
  d.asks.push({ id: `nr${d.counter++}`, kind, ids, askedISO: h.todayISO, dueISO: h.addDays(h.todayISO, n), names })
  return { ok: true, message: `${h.analyst.name} is on it. ${n === 1 ? 'Tomorrow' : 'Two days'}, in your inbox.` }
}

/* ────────────────────────── what the Data Hub shows ────────────────────────── */

export function ownLive(h: NumbersHost): { findings: NumbersFinding[]; none?: string } {
  const f = numbersFacts(h)
  const gp = f.clubs.find((c) => c.id === h.userTeamId)?.gp ?? 0
  if (gp < BOOK_FROM) return { findings: [], none: gp === 0 ? 'The season has not started. Findings need games.' : `${gp} games in. Around ${BOOK_FROM} is where the numbers start to mean something.` }
  // Our own box scores first (nobody else in the league has these), then where we stand among everybody.
  const book = bookFindings(h.book(), h.userTeamId).slice(0, 3)
  const cs = [...book, ...(gp < COLUMN_FROM_GAMES ? [] : ownFindings(candidates(f, h.clubNames, { own: h.userTeamId, settled: !h.playing })))].slice(0, 5)
  const used: string[] = []
  const findings = cs.flatMap((c) => { const t = tell(c, f, 'staff', used); if (t) used.push(t.line); return t ? [t.finding] : [] })
  return findings.length ? { findings } : { findings, none: 'Nothing about us stands out this week. Everybody is about where the chances say he should be.' }
}

/** The year's best for Season Wrapped, on settled totals: one about our club, one about the league. */
export function yearsBest(h: NumbersHost): { you?: NumbersFinding; league?: NumbersFinding } {
  const f = numbersFacts(h)
  if ((f.clubs.find((c) => c.id === h.userTeamId)?.gp ?? 0) < COLUMN_FROM_GAMES) return {}
  const mine = ownFindings(candidates(f, h.clubNames, { own: h.userTeamId, settled: true }).filter((c) => c.shape !== 'trade'), 1)[0]
  const all = candidates(f, h.clubNames, { settled: true }).filter((c) => c.surprise >= 55 && !c.teamIds.includes(h.userTeamId) && c.shape !== mine?.shape)
  const league = [...all].sort((a, b) => b.surprise - a.surprise || a.subject.localeCompare(b.subject))[0]
  const you = mine ? tell(mine, f, 'wrapped') : null
  const them = league ? tell(league, f, 'wrapped') : null
  return { ...(you ? { you: you.finding } : {}), ...(them ? { league: them.finding } : {}) }
}

export { authorOf, trackRecord }
