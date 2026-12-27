/**
 * THE SEASON CHRONICLE — one club's season told from what happened
 * (docs/CHRONICLE.md): the opening night, the runs and the skids, the best
 * and worst month, the trades, the debuts, the records and milestones, the
 * injuries that cost real time, the playoff run or the miss, the summer after.
 *
 * Pure + deterministic. Two halves:
 *   - SeasonFacts: what disappears at rollover (the game log, the club's
 *     scorers, the debut seasons). Career captures it once a season ends and
 *     keeps it in the save for good.
 *   - the chronicle's own events for that season, read on demand (the user's
 *     history is never pruned).
 * Every sentence is built from those two; nothing is invented.
 */
import type { ChronicleEvent } from './chronicle'
import { prosaicList } from './prose'
import { seasonLabel } from '@engine/shared/seasonLabel'
import { pickWords } from './tradeTreeWords'

/** One played regular-season game, from the club's side. */
export interface FactGame {
  day: number
  /** ISO date of the game. */
  date: string
  oppId: string
  home: boolean
  gf: number
  ga: number
  /** 'ot' | 'so' when it went past regulation. */
  extra?: 'ot' | 'so'
}

export interface FactLeader {
  playerId: string
  name: string
  position: string
  gp: number
  goals: number
  assists: number
  wins: number
}

export interface SeasonFacts {
  year: number
  teamId: string
  games: FactGame[]
  /** The club's top scorers and its busiest goalie, best first. */
  leaders: FactLeader[]
  /** First NHL seasons played for the club. */
  debuts: FactLeader[]
  /** Final standing (absent while live). */
  rank?: number
  teams?: number
  points?: number
  wins?: number
  losses?: number
  otl?: number
  /** 'missed' | 'round1' | 'round2' | 'semi' | 'final' | 'champion' (absent while live). */
  playoff?: string
}

export interface StoryBeat {
  /** Sort key: match day, then 1000+ for the playoffs, 2000+ for the summer. */
  order: number
  /** "Oct 14", "Playoffs", "Summer". */
  when: string
  kind: 'opener' | 'streak' | 'skid' | 'rout' | 'month' | 'trade' | 'signing' | 'debut' | 'record' | 'milestone' | 'injury' | 'staff' | 'room' | 'playoffs' | 'cup' | 'draft' | 'award' | 'finish'
  text: string
  playerId?: string
  teamId?: string
}

export interface SeasonStory {
  year: number
  label: string
  live: boolean
  /** One line: "104 points, out in the second round". */
  headline: string
  /** Two or three sentences of plain fact. */
  summary: string
  beats: StoryBeat[]
}

export interface StoryNames {
  teamName: (id: string) => string
  teamAbbr: (id: string) => string
  playerName: (id: string) => string | null
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const word = (n: number): string => WORDS[n] ?? String(n)
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

function shortDate(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${MONTHS[Number(m) - 1] ?? ''} ${Number(d)}`
}

const won = (g: FactGame): boolean => g.gf > g.ga
/** "a 3-2 overtime", "an 8-1": the score with its article and how it ended. */
const scoreWords = (g: FactGame): string => {
  const sc = `${Math.max(g.gf, g.ga)}-${Math.min(g.gf, g.ga)}`
  const art = /^(8|11|18)-/.test(sc) ? 'an' : 'a'
  return `${art} ${sc}${g.extra === 'ot' ? ' overtime' : g.extra === 'so' ? ' shootout' : ''}`
}

export const FINISH_WORDS: Record<string, string> = {
  missed: 'missed the playoffs',
  round1: 'out in the first round',
  round2: 'out in the second round',
  semi: 'out in the conference final',
  final: 'lost in the Final',
  champion: 'won the Cup',
  lastFour: 'out in the semifinal',
  d2round1: 'out in the first round of the Division Two playoffs',
  d2semi: 'out in the Division Two semifinal',
  d2final: 'lost the Division Two final',
  d2title: 'won the Division Two playoffs',
}

function record(f: Pick<SeasonFacts, 'wins' | 'losses' | 'otl'>): string {
  return `${f.wins ?? 0}-${f.losses ?? 0}-${f.otl ?? 0}`
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'
  return `${n}${s}`
}

/** Runs of wins / of games without a win, from the game log. */
function runs(games: FactGame[]): { win: { n: number; from: FactGame; to: FactGame } | null; skid: { n: number; from: FactGame; to: FactGame } | null } {
  let win: { n: number; from: FactGame; to: FactGame } | null = null
  let skid: { n: number; from: FactGame; to: FactGame } | null = null
  let w = 0, s = 0
  for (let i = 0; i < games.length; i++) {
    const g = games[i]!
    if (won(g)) { w++; s = 0; if (!win || w > win.n) win = { n: w, from: games[i - w + 1]!, to: g } }
    else { s++; w = 0; if (!skid || s > skid.n) skid = { n: s, from: games[i - s + 1]!, to: g } }
  }
  return { win, skid }
}

function sideNames(assets: Array<{ kind: string; playerId?: string; label: string }>, names: StoryNames): string {
  return prosaicList(assets.map((a) => a.kind === 'player' && a.playerId ? (names.playerName(a.playerId) ?? a.label.replace(/^[A-Z]{1,2} /, '')) : pickWords(a.label))) || 'future considerations'
}

/** The beats a chronicle event gives this club's season, or null. */
function eventBeat(e: ChronicleEvent, teamId: string, names: StoryNames, when: (e: ChronicleEvent) => { order: number; when: string }): StoryBeat | null {
  const w = when(e)
  const pid = e.playerIds[0]
  switch (e.kind) {
    case 'trade': {
      if (!e.teamIds.includes(teamId)) return null
      const a = e.teamIds[0] === teamId
      const gave = (a ? e.details?.assetsOut : e.details?.assetsIn) ?? []
      const got = (a ? e.details?.assetsIn : e.details?.assetsOut) ?? []
      const partner = e.teamIds.find((t) => t !== teamId) ?? ''
      return { ...w, kind: 'trade', teamId: partner, text: `Sent ${sideNames(gave, names)} to the ${names.teamName(partner)} for ${sideNames(got, names)}.` }
    }
    case 'recordBroken':
    case 'milestone':
    case 'captaincy':
    case 'tradeRequest':
    case 'coachFired':
    case 'coachHired':
    case 'gmChange':
    case 'majorInjury':
    case 'retirement': {
      if (!e.userInvolved && !e.teamIds.includes(teamId)) return null
      const kind: StoryBeat['kind'] = e.kind === 'recordBroken' ? 'record' : e.kind === 'milestone' ? 'milestone'
        : e.kind === 'majorInjury' ? 'injury' : e.kind === 'coachFired' || e.kind === 'coachHired' || e.kind === 'gmChange' ? 'staff' : 'room'
      const text = pastTense(e.headline.replace(/[.!]+$/, '')) + '.'
      return { ...w, kind, text: text.charAt(0).toUpperCase() + text.slice(1), ...(pid ? { playerId: pid } : {}) }
    }
    case 'award': {
      // A camp standout is a note, not a season's honour.
      if (!e.teamIds.includes(teamId) || /camp/i.test(e.headline)) return null
      return { ...w, kind: 'award', text: pastTense(e.headline.replace(/[.!]+$/, '')) + '.', ...(pid ? { playerId: pid } : {}) }
    }
    case 'playoffSeries': {
      if (!e.teamIds.includes(teamId)) return null
      const winner = e.teamIds[0]!
      const loser = e.teamIds[1]!
      const m = /(\d+)–(\d+)/.exec(e.details?.result ?? e.headline)
      const inN = m ? ` in ${word(Number(m[1]) + Number(m[2]))}` : ''
      return winner === teamId
        ? { ...w, kind: 'playoffs', teamId: loser, text: `Beat the ${names.teamName(loser)}${inN}.` }
        : { ...w, kind: 'playoffs', teamId: winner, text: `Lost to the ${names.teamName(winner)}${inN}.` }
    }
    case 'championship': {
      if (!e.teamIds.includes(teamId)) return null
      return { ...w, kind: 'cup', text: 'Won the Cup.' }
    }
    case 'draftPick': {
      if (e.teamIds[0] !== teamId || !e.userInvolved || (e.details?.round ?? 9) > 2 || !pid) return null
      const nm = names.playerName(pid)
      if (!nm) return null
      return { ...w, kind: 'draft', playerId: pid, text: `Drafted ${nm} at No. ${e.details?.overallPick ?? '?'}.` }
    }
    case 'signing': {
      if (!e.userInvolved || !e.teamIds.includes(teamId) || !pid) return null
      const nm = names.playerName(pid)
      // Entry-level and depth deals are the summer's paperwork; the story
      // keeps the signings that cost real money.
      if (!nm || e.details?.salary === undefined || e.details.salary < 2_000_000) return null
      const money = `$${(e.details.salary / 1_000_000).toFixed(1)} million`
      return { ...w, kind: 'signing', playerId: pid, text: `Signed ${nm}${e.details.years ? `, ${plural(e.details.years, 'year')} at ${money}` : ''}.` }
    }
    default:
      return null
  }
}

/**
 * Tell one season. `events` are the chronicle's events of that season year
 * (oldest first); `dateOf(day)` turns a match day into an ISO date.
 */
/** The season page tells what happened: the chronicle's headlines were written as news ("X scores his first career goal",
 *  "X retires"), so the first verb of the line is put in the past. Only the verbs those headlines use. */
const PAST: Array<[RegExp, string]> = [
  [/\bscores\b/, 'scored'], [/\bretires\b/, 'retired'], [/\bretire No\./, 'retired No.'], [/\bsets the\b/, 'set the'],
  [/\bfire head coach\b/, 'fired head coach'], [/\bhire\b/, 'hired'], [/\bdismiss\b/, 'dismissed'], [/\bresigns\b/, 'resigned'],
  [/\bleaves\b/, 'left'], [/\basks the\b/, 'asked the'], [/\bconfronts\b/, 'confronted'], [/\bfeud\b/, 'feuded'],
  [/\btakes over\b/, 'took over'], [/\bsuffers\b/, 'suffered'], [/\bwins\b/, 'won'], [/\breaches\b/, 'reached'],
]
export function pastTense(line: string): string {
  let best: { at: number; re: RegExp; to: string } | null = null
  for (const [re, to] of PAST) {
    const m = re.exec(line)
    if (m && (!best || m.index < best.at)) best = { at: m.index, re, to }
  }
  return best ? line.replace(best.re, best.to) : line
}

export function buildSeasonStory(args: {
  facts: SeasonFacts
  events: ChronicleEvent[]
  names: StoryNames
  dateOf: (day: number) => string
  live: boolean
  /** Last regular-season match day (later in-season days are the playoffs). */
  lastRegularDay: number
}): SeasonStory {
  const { facts, names } = args
  const club = names.teamName(facts.teamId)
  const beats: StoryBeat[] = []
  const g = facts.games

  if (g.length > 0) {
    const o = g[0]!
    beats.push({
      order: o.day, when: shortDate(o.date), kind: 'opener', teamId: o.oppId,
      text: won(o) ? `Opened with ${scoreWords(o)} win over the ${names.teamName(o.oppId)}.` : `Opened with ${scoreWords(o)} loss to the ${names.teamName(o.oppId)}.`,
    })
    const r = runs(g)
    if (r.win && r.win.n >= 4) {
      beats.push({ order: r.win.to.day, when: shortDate(r.win.to.date), kind: 'streak', text: `Won ${word(r.win.n)} straight, ${shortDate(r.win.from.date)} to ${shortDate(r.win.to.date)}${r.win.n >= 8 ? ', the run of the season' : ''}.` })
    }
    if (r.skid && r.skid.n >= 4) {
      beats.push({ order: r.skid.to.day, when: shortDate(r.skid.to.date), kind: 'skid', text: `Went ${word(r.skid.n)} games without a win, ${shortDate(r.skid.from.date)} to ${shortDate(r.skid.to.date)}.` })
    }
    const rout = [...g].filter((x) => x.gf - x.ga >= 4 && x !== o).sort((a, b) => (b.gf - b.ga) - (a.gf - a.ga) || a.day - b.day)[0]
    if (rout) beats.push({ order: rout.day, when: shortDate(rout.date), kind: 'rout', teamId: rout.oppId, text: `Beat the ${names.teamName(rout.oppId)} ${rout.gf}-${rout.ga}, the biggest win of the season.` })
    // Best and worst month (8+ games).
    const months = new Map<number, { w: number; l: number; o: number; n: number; lastDay: number; lastDate: string }>()
    for (const x of g) {
      const m = Number(x.date.split('-')[1]) - 1
      const row = months.get(m) ?? { w: 0, l: 0, o: 0, n: 0, lastDay: 0, lastDate: x.date }
      row.n++
      if (won(x)) row.w++
      else if (x.extra) row.o++
      else row.l++
      row.lastDay = x.day; row.lastDate = x.date
      months.set(m, row)
    }
    const full = [...months.entries()].filter(([, v]) => v.n >= 8)
    if (full.length >= 3) {
      const pct = (v: { w: number; n: number; o: number }): number => (2 * v.w + v.o) / (2 * v.n)
      const best = [...full].sort((a, b) => pct(b[1]) - pct(a[1]) || a[0] - b[0])[0]!
      const worst = [...full].sort((a, b) => pct(a[1]) - pct(b[1]) || a[0] - b[0])[0]!
      if (pct(best[1]) - pct(worst[1]) >= 0.2) {
        beats.push({ order: best[1].lastDay, when: MONTHS[best[0]]!, kind: 'month', text: `${MONTH_LONG[best[0]]} was the best month: ${best[1].w}-${best[1].l}-${best[1].o}.` })
        beats.push({ order: worst[1].lastDay, when: MONTHS[worst[0]]!, kind: 'month', text: `${MONTH_LONG[worst[0]]} was the worst: ${worst[1].w}-${worst[1].l}-${worst[1].o}.` })
      }
    }
  }

  const when = (e: ChronicleEvent): { order: number; when: string } => {
    if (e.day <= 0) return { order: 2000, when: 'Summer' }
    if (e.day > args.lastRegularDay) return { order: 1000 + e.day, when: 'Playoffs' }
    return { order: e.day, when: shortDate(args.dateOf(e.day)) }
  }
  const seen = new Set<string>()
  // First goals are worth a line each, but not ten of them: the first three.
  let firstGoals = 0
  for (const e of args.events) {
    const b = eventBeat(e, facts.teamId, names, when)
    if (!b || seen.has(b.text)) continue
    if (b.kind === 'milestone' && /first (career|NHL) goal/i.test(b.text) && ++firstGoals > 3) continue
    seen.add(b.text)
    beats.push(b)
  }

  if (facts.debuts.length > 0) {
    const list = facts.debuts.slice(0, 4).map((d) => d.position === 'G'
      ? `${d.name} (${plural(d.wins, 'win')} in ${plural(d.gp, 'game')})`
      : `${d.name} (${plural(d.goals + d.assists, 'point')} in ${plural(d.gp, 'game')})`)
    beats.push({ order: 999, when: 'Season', kind: 'debut', text: `First NHL seasons: ${prosaicList(list)}.` })
  }

  // The finish.
  const lead = facts.leaders.find((l) => l.position !== 'G')
  const goalie = facts.leaders.find((l) => l.position === 'G')
  let headline: string
  let summary: string
  if (facts.rank !== undefined && facts.playoff) {
    const fin = FINISH_WORDS[facts.playoff] ?? ''
    headline = `${facts.points ?? 0} points, ${fin}`
    summary = `The ${club} finished ${ordinal(facts.rank)} of ${facts.teams ?? '?'} at ${record(facts)} and ${fin}.`
    if (!args.live) beats.push({ order: 1999, when: 'Final', kind: 'finish', text: `Finished ${ordinal(facts.rank)} in the league with ${facts.points ?? 0} points (${record(facts)}).` })
  } else {
    const w = g.filter(won).length
    const o = g.filter((x) => !won(x) && x.extra).length
    const l = g.length - w - o
    headline = g.length > 0 ? `${w}-${l}-${o} so far` : 'The season has not started'
    summary = g.length > 0 ? `The ${club} are ${w}-${l}-${o} through ${plural(g.length, 'game')}.` : `The ${club} have not played yet.`
  }
  if (lead) summary += ` ${lead.name} led the club with ${plural(lead.goals + lead.assists, 'point')} (${plural(lead.goals, 'goal')}).`
  if (goalie && goalie.gp >= 20) summary += ` ${goalie.name} won ${goalie.wins} of his ${goalie.gp} games in goal.`

  beats.sort((a, b) => a.order - b.order)
  return { year: facts.year, label: seasonLabel(facts.year), live: args.live, headline, summary, beats }
}
