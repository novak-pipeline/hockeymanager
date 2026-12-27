/**
 * SERIES STORIES — a playoff series told as a story (docs/PLAYOFFS.md §1).
 *
 * Pure: the career layer hands over the facts of one series (the two clubs,
 * every game's score, each man's line in the series, the regular-season
 * meetings, the goalies, who is hurt, the history between the clubs) and this
 * turns them into the texts the GM reads: the preview before Game 1, the
 * series line under every result, the storyline that builds game to game (a
 * goalie who has found it, a star held off the sheet, the man running people
 * over, a 3-1 hole climbed out of), the framing of the next game (a chance to
 * close, an elimination game, Game 7), the write-up when a series ends, and
 * the memories a spring leaves behind for later springs to bring back.
 *
 * Every claim is a fact passed in. Lines come from variant pools; one-time
 * beats take the save's no-repeat ledger, view text uses pickStable.
 */
import type { ContentCtx, ContentUse, ContentVariant } from './contentEngine'
import { renderTemplate } from './contentEngine'
import { writeBeat } from './beatWriter'
import { seriesLength } from '@engine/league/customRules'
import { pickStable, withArticle } from './prose'

/* ────────────────────────────── facts ────────────────────────────── */

export interface SeriesClub {
  id: string
  /** "Colorado Avalanche" */
  name: string
  /** "Colorado" — what a headline calls the club. */
  short: string
  abbr: string
  /** Conference seed in the bracket (1-8). */
  seed: number
}

export interface SeriesGameFact {
  n: number
  homeId: string
  awayId: string
  homeGoals: number
  awayGoals: number
  /** Decided after regulation. */
  ot: boolean
}

/** One man's line in this series. */
export interface SeriesPlayerFact {
  id: string
  name: string
  teamId: string
  pos: string
  gp: number
  g: number
  a: number
  hits: number
  /** Goalies: shots faced and saves. */
  sa: number
  sv: number
}

export interface SeriesOtGoal {
  n: number
  scorerId: string
  name: string
  teamId: string
  /** 4 = first overtime, 5 = second … */
  period: number
}

export interface SeriesFacts {
  seriesId: string
  round: number
  roundName: string
  toWin: number
  high: SeriesClub
  low: SeriesClub
  games: SeriesGameFact[]
  players: SeriesPlayerFact[]
  otGoals: SeriesOtGoal[]
  /** Each club's regular-season points leader (skater), for "held pointless". */
  seasonLeaders: Record<string, { id: string; name: string; pts: number }>
  /** The Final: the prize is the Cup, not the next round. */
  final?: boolean
  /** What this series is for, when it is neither the Cup nor a next round. */
  prize?: string
}

/* ────────────────────────────── state ────────────────────────────── */

export type SeriesStakes = 'opener' | 'normal' | 'closeout' | 'elimination' | 'game7'

export interface SeriesState {
  highWins: number
  lowWins: number
  played: number
  finished: boolean
  winnerId: string | null
  leaderId: string | null
  /** The club that was down 1-3 and has since drawn level or won. */
  comebackId: string | null
  /** Tonight's stakes for the NEXT game (meaningless once finished). */
  next: { n: number; stakes: SeriesStakes; homeId: string; facingElimination: string | null }
}

const winnerOf = (g: SeriesGameFact): string => (g.homeGoals > g.awayGoals ? g.homeId : g.awayId)

/** 2-2-1-1-1: the higher seed hosts games 1, 2, 5 and 7. */
export function homeForGame(f: Pick<SeriesFacts, 'high' | 'low'>, n: number): string {
  const highHosts = n <= 2 || (n > 4 && n % 2 === 1)
  return highHosts ? f.high.id : f.low.id
}

export function seriesState(f: SeriesFacts): SeriesState {
  let hw = 0
  let lw = 0
  let comebackId: string | null = null
  let downOneThree: string | null = null
  for (const g of f.games) {
    if (winnerOf(g) === f.high.id) hw++
    else lw++
    if (hw === 3 && lw === 1) downOneThree = f.low.id
    if (lw === 3 && hw === 1) downOneThree = f.high.id
  }
  if (downOneThree && hw === lw) comebackId = downOneThree
  const finished = hw >= f.toWin || lw >= f.toWin
  const winnerId = finished ? (hw > lw ? f.high.id : f.low.id) : null
  if (finished && downOneThree === winnerId) comebackId = winnerId
  const leaderId = hw === lw ? null : hw > lw ? f.high.id : f.low.id
  const n = f.games.length + 1
  const lead = Math.max(hw, lw)
  let stakes: SeriesStakes = 'normal'
  let facingElimination: string | null = null
  if (n === 1) stakes = 'opener'
  else if (hw === f.toWin - 1 && lw === f.toWin - 1) stakes = 'game7'
  else if (lead === f.toWin - 1) {
    stakes = 'elimination'
    facingElimination = hw > lw ? f.low.id : f.high.id
  }
  return { highWins: hw, lowWins: lw, played: f.games.length, finished, winnerId, leaderId, comebackId, next: { n, stakes, homeId: homeForGame(f, n), facingElimination } }
}

const clubOf = (f: SeriesFacts, id: string): SeriesClub => (id === f.high.id ? f.high : f.low)
const otherOf = (f: SeriesFacts, id: string): SeriesClub => (id === f.high.id ? f.low : f.high)
const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven']
const word = (n: number): string => NUM[n] ?? String(n)
const svPct = (sv: number, sa: number): string => (sa > 0 ? (sv / sa).toFixed(3).replace(/^0/, '') : '.000')
const otName = (period: number): string => (period <= 4 ? 'overtime' : period === 5 ? 'double overtime' : period === 6 ? 'triple overtime' : `the ${['', '', '', '', '', '', '', 'fourth', 'fifth', 'sixth'][period] ?? 'fourth'} overtime`)

/** "Colorado lead 3-1" · "Tied 2-2" · "Colorado win 4-2" — the bracket's label. */
export function seriesLabel(f: SeriesFacts): string {
  const s = seriesState(f)
  if (s.played === 0) return 'Game 1 next'
  const hi = Math.max(s.highWins, s.lowWins)
  const lo = Math.min(s.highWins, s.lowWins)
  if (s.finished) return lo === 0 ? `${clubOf(f, s.winnerId!).short} sweep` : `${clubOf(f, s.winnerId!).short} win ${hi}-${lo}`
  if (!s.leaderId) return `Tied ${hi}-${lo}`
  return `${clubOf(f, s.leaderId).short} lead ${hi}-${lo}`
}

/** What the next game means, as a terse label ("Game 7", "Game 5 · Colorado can close it out"). */
export function stakesLabel(f: SeriesFacts): string {
  const s = seriesState(f)
  if (s.finished) return ''
  const n = s.next.n
  switch (s.next.stakes) {
    case 'opener': return 'Game 1'
    case 'game7': return f.toWin === 4 ? 'Game 7' : `Game ${n} · deciding game`
    case 'elimination': {
      const alive = clubOf(f, s.next.facingElimination!)
      const lead = otherOf(f, alive.id)
      return `Game ${n} · ${lead.short} can close it out`
    }
    default: return `Game ${n}`
  }
}

/* ─────────────────────────── storylines ─────────────────────────── */

export type SeriesNoteKind = 'comeback' | 'hotGoalie' | 'starQuiet' | 'hitter' | 'otHero' | 'runOfWins' | 'homeIce' | 'scorer'

export interface SeriesNote {
  kind: SeriesNoteKind
  teamId: string
  playerId?: string
  /** Higher first. */
  priority: number
  slots: Record<string, string>
}

/**
 * The storylines a series has produced so far, most telling first. Every one
 * is a receipt: it exists only when the series lines show it.
 */
export function seriesNotes(f: SeriesFacts): SeriesNote[] {
  const s = seriesState(f)
  const out: SeriesNote[] = []
  const gp = s.played
  if (gp === 0) return out
  if (s.comebackId) {
    const c = clubOf(f, s.comebackId)
    out.push({ kind: 'comeback', teamId: c.id, priority: 100, slots: { club: c.name, other: otherOf(f, c.id).name } })
  }
  // A goalie who has found it: three starts or more, .935 or better.
  for (const p of f.players) {
    if (p.pos !== 'G' || p.gp < 3 || p.sa < 60) continue
    const pct = p.sv / p.sa
    if (pct >= 0.935) {
      out.push({ kind: 'hotGoalie', teamId: p.teamId, playerId: p.id, priority: 80 + Math.round((pct - 0.935) * 400), slots: { name: p.name, sv: String(p.sv), sa: String(p.sa), pct: svPct(p.sv, p.sa), gp: String(p.gp), club: clubOf(f, p.teamId).name, other: otherOf(f, p.teamId).name } })
    }
  }
  // A club's regular-season scoring leader with nothing to show: three games or more.
  for (const club of [f.high, f.low]) {
    const lead = f.seasonLeaders[club.id]
    if (!lead || lead.pts < 40) continue
    const line = f.players.find((p) => p.id === lead.id)
    if (!line || line.gp < 3 || line.g + line.a > 0) continue
    out.push({ kind: 'starQuiet', teamId: club.id, playerId: lead.id, priority: 75 + line.gp, slots: { name: lead.name, gp: String(line.gp), gpWord: word(line.gp), pts: String(lead.pts), club: club.name, other: otherOf(f, club.id).name } })
  }
  // The man running people over: four hits a game or more, twelve at least.
  const hitter = [...f.players].filter((p) => p.pos !== 'G' && p.gp > 0).sort((a, b) => b.hits - a.hits || (a.id < b.id ? -1 : 1))[0]
  if (hitter && hitter.hits >= 12 && hitter.hits >= hitter.gp * 4) {
    out.push({ kind: 'hitter', teamId: hitter.teamId, playerId: hitter.id, priority: 55 + hitter.hits / 2, slots: { name: hitter.name, hits: String(hitter.hits), gp: String(hitter.gp), club: clubOf(f, hitter.teamId).name, other: otherOf(f, hitter.teamId).name } })
  }
  // Overtime winners.
  const lastOt = f.otGoals[f.otGoals.length - 1]
  if (lastOt) {
    out.push({ kind: 'otHero', teamId: lastOt.teamId, playerId: lastOt.scorerId, priority: lastOt.n === gp ? 70 : 40, slots: { name: lastOt.name, n: String(lastOt.n), ot: otName(lastOt.period), club: clubOf(f, lastOt.teamId).name, other: otherOf(f, lastOt.teamId).name } })
  }
  // Three or more straight, after trailing.
  let run = 0
  let runner = ''
  for (let i = f.games.length - 1; i >= 0; i--) {
    const w = winnerOf(f.games[i]!)
    if (run === 0) { runner = w; run = 1; continue }
    if (w !== runner) break
    run++
  }
  if (run >= 3 && run < gp) {
    out.push({ kind: 'runOfWins', teamId: runner, priority: 60 + run * 3, slots: { club: clubOf(f, runner).name, other: otherOf(f, runner).name, run: String(run), runWord: word(run) } })
  }
  // Home ice holding: every game won by the home side, four games or more.
  if (gp >= 4 && f.games.every((g) => winnerOf(g) === g.homeId)) {
    out.push({ kind: 'homeIce', teamId: f.high.id, priority: 45, slots: { gp: String(gp), gpWord: word(gp) } })
  }
  // The series' top scorer, five points or more.
  const scorer = [...f.players].filter((p) => p.pos !== 'G').sort((a, b) => b.g + b.a - (a.g + a.a) || b.g - a.g || (a.id < b.id ? -1 : 1))[0]
  if (scorer && scorer.g + scorer.a >= 5 && scorer.g + scorer.a >= scorer.gp * 1.2) {
    out.push({ kind: 'scorer', teamId: scorer.teamId, playerId: scorer.id, priority: 50 + scorer.g + scorer.a, slots: { name: scorer.name, g: String(scorer.g), a: String(scorer.a), pts: String(scorer.g + scorer.a), gp: String(scorer.gp), club: clubOf(f, scorer.teamId).name, other: otherOf(f, scorer.teamId).name } })
  }
  return out.sort((a, b) => b.priority - a.priority)
}

/* ────────────────────────────── pools ──────────────────────────────
 * Siblings at equal specificity; structure varies, not synonyms.
 * Slots in every NOTE pool: {name} {club} {other} plus the note's own.
 */

/** Where the series stands after tonight, from OUR side ({us} {them} {w} {l}). */
const STATE_POOL: ContentVariant[] = [
  { id: 'ss.up10.a', conditions: { w: 1, l: 0 }, text: `The {us} lead the series 1-0.` },
  { id: 'ss.up10.b', conditions: { w: 1, l: 0 }, text: `One down, three to go: the {us} have Game 1.` },
  { id: 'ss.up10.c', conditions: { w: 1, l: 0 }, text: `Game 1 to the {us}.` },
  { id: 'ss.dn01.a', conditions: { w: 0, l: 1 }, text: `The {them} lead the series 1-0.` },
  { id: 'ss.dn01.b', conditions: { w: 0, l: 1 }, text: `The {them} take Game 1.` },
  { id: 'ss.dn01.c', conditions: { w: 0, l: 1 }, text: `The {us} are down 1-0, which is a long way from over.` },
  { id: 'ss.up20.a', conditions: { w: 2, l: 0 }, text: `2-0 {us}. Teams that win the first two go on to take the series most of the time.` },
  { id: 'ss.up20.b', conditions: { w: 2, l: 0 }, text: `The {us} lead 2-0. Nobody in that room is calling it done.` },
  { id: 'ss.up20.c', conditions: { w: 2, l: 0 }, text: `Two games, two wins. The {us} lead the series 2-0.` },
  { id: 'ss.dn02.a', conditions: { w: 0, l: 2 }, text: `Down 2-0. The {us} need a win before this gets away from them.` },
  { id: 'ss.dn02.b', conditions: { w: 0, l: 2 }, text: `The {them} lead 2-0, and the next one is the series.` },
  { id: 'ss.dn02.c', conditions: { w: 0, l: 2 }, text: `0-2. The {us} have to win four of the next five.` },
  { id: 'ss.t11.a', conditions: { w: 1, l: 1 }, text: `Series tied 1-1.` },
  { id: 'ss.t11.b', conditions: { w: 1, l: 1 }, text: `One apiece, and a best-of-five from here.` },
  { id: 'ss.t11.c', conditions: { w: 1, l: 1 }, text: `The {us} and the {them} have a game each.` },
  { id: 'ss.up21.a', conditions: { w: 2, l: 1 }, text: `The {us} lead 2-1.` },
  { id: 'ss.up21.b', conditions: { w: 2, l: 1 }, text: `2-1 {us}, two wins from {prize}.` },
  { id: 'ss.up21.c', conditions: { w: 2, l: 1 }, text: `The {us} have two of the three played.` },
  { id: 'ss.dn12.a', conditions: { w: 1, l: 2 }, text: `The {them} lead 2-1.` },
  { id: 'ss.dn12.b', conditions: { w: 1, l: 2 }, text: `Down 2-1, and the next game decides whether this is a series or a problem.` },
  { id: 'ss.dn12.c', conditions: { w: 1, l: 2 }, text: `1-2. The {us} need the next one.` },
  { id: 'ss.up30.a', conditions: { w: 3, l: 0 }, text: `3-0 {us}. One more.` },
  { id: 'ss.up30.b', conditions: { w: 3, l: 0 }, text: `The {us} lead 3-0 and can sweep it next game.` },
  { id: 'ss.up30.c', conditions: { w: 3, l: 0 }, text: `Three straight. The {them} are one loss from the summer.` },
  { id: 'ss.dn03.a', conditions: { w: 0, l: 3 }, text: `Down 0-3. Four straight or the season is over.` },
  { id: 'ss.dn03.b', conditions: { w: 0, l: 3 }, text: `The {them} lead 3-0. One more loss ends it.` },
  { id: 'ss.dn03.c', conditions: { w: 0, l: 3 }, text: `0-3, and nobody needs the history of that hole explained.` },
  { id: 'ss.t22.a', conditions: { w: 2, l: 2 }, text: `Tied 2-2. It is a best-of-three now.` },
  { id: 'ss.t22.b', conditions: { w: 2, l: 2 }, text: `Two games each, and nothing settled.` },
  { id: 'ss.t22.c', conditions: { w: 2, l: 2 }, text: `Series tied 2-2.` },
  { id: 'ss.up31.a', conditions: { w: 3, l: 1 }, text: `The {us} lead 3-1, one win from {prize}.` },
  { id: 'ss.up31.b', conditions: { w: 3, l: 1 }, text: `3-1 {us}. The {them} are facing elimination.` },
  { id: 'ss.up31.c', conditions: { w: 3, l: 1 }, text: `One more win. The {us} lead 3-1.` },
  { id: 'ss.dn13.a', conditions: { w: 1, l: 3 }, text: `Down 3-1. Lose again and it is over.` },
  { id: 'ss.dn13.b', conditions: { w: 1, l: 3 }, text: `The {them} lead 3-1. Every game is an elimination game now.` },
  { id: 'ss.dn13.c', conditions: { w: 1, l: 3 }, text: `1-3: lose again and it is over. Teams come back from that about one time in ten.` },
  { id: 'ss.up32.a', conditions: { w: 3, l: 2 }, text: `3-2 {us}. A chance to close it next game.` },
  { id: 'ss.up32.b', conditions: { w: 3, l: 2 }, text: `The {us} lead 3-2 and can finish it next time out.` },
  { id: 'ss.up32.c', conditions: { w: 3, l: 2 }, text: `One win away, 3-2.` },
  { id: 'ss.dn23.a', conditions: { w: 2, l: 3 }, text: `Down 3-2. Win or go home.` },
  { id: 'ss.dn23.b', conditions: { w: 2, l: 3 }, text: `The {them} lead 3-2. The next game is an elimination game.` },
  { id: 'ss.dn23.c', conditions: { w: 2, l: 3 }, text: `2-3, and the season on the line next time out.` },
  { id: 'ss.t33.a', conditions: { w: 3, l: 3 }, text: `3-3. Game 7.` },
  { id: 'ss.t33.b', conditions: { w: 3, l: 3 }, text: `Tied 3-3, and it goes the distance.` },
  { id: 'ss.t33.c', conditions: { w: 3, l: 3 }, text: `Three each. One game for the series.` },
]

/** The same for a series that is not a best of seven: what the lead means, not how many are left. */
const SHORT_STATE_POOL: ContentVariant[] = [
  { id: 'sz.up.a', conditions: { at: 'up' }, text: `The {us} lead the series {w}-{l}.` },
  { id: 'sz.up.b', conditions: { at: 'up' }, text: `{w}-{l} {us} in a best of five.` },
  { id: 'sz.up.c', conditions: { at: 'up' }, text: `The {us} are ahead, {w}-{l}, and a best of five doesn't leave the {them} long.` },
  { id: 'sz.dn.a', conditions: { at: 'down' }, text: `The {them} lead the series {l}-{w}.` },
  { id: 'sz.dn.b', conditions: { at: 'down' }, text: `Down {l}-{w} in a best of five. The next one matters more than it would in a longer series.` },
  { id: 'sz.dn.c', conditions: { at: 'down' }, text: `{l}-{w} for the {them}, and the {us} are short of time.` },
  { id: 'sz.lv.a', conditions: { at: 'level' }, text: `Series tied {w}-{l}.` },
  { id: 'sz.lv.b', conditions: { at: 'level' }, text: `A game each, and a best of three from here.` },
  { id: 'sz.lv.c', conditions: { at: 'level' }, text: `The {us} and the {them} are level at {w}-{l}.` },
  { id: 'sz.can.a', conditions: { at: 'close' }, text: `The {us} lead {w}-{l}, one win from {prize}.` },
  { id: 'sz.can.b', conditions: { at: 'close' }, text: `{w}-{l} {us}. The {them} are facing elimination.` },
  { id: 'sz.can.c', conditions: { at: 'close' }, text: `One more. The {us} can finish it next game.` },
  { id: 'sz.out.a', conditions: { at: 'edge' }, text: `Down {l}-{w}. Lose again and it is over.` },
  { id: 'sz.out.b', conditions: { at: 'edge' }, text: `The {them} lead {l}-{w}. The next game is an elimination game.` },
  { id: 'sz.out.c', conditions: { at: 'edge' }, text: `{l}-{w} to the {them}, and the season on the line next time out.` },
]

const NOTE_POOL: ContentVariant[] = [
  /* ── the comeback ── */
  { id: 'sn.cb.a', conditions: { kind: 'comeback' }, text: `The {club} were down 3-1 in this series. They are not now.` },
  { id: 'sn.cb.b', conditions: { kind: 'comeback' }, text: `The {club} trailed this series 3-1. The {other} have not beaten them since.` },
  { id: 'sn.cb.c', conditions: { kind: 'comeback' }, text: `The {other} had the {club} at 3-1 and have not won since.` },
  /* ── the hot goalie ── */
  { id: 'sn.hg.a', conditions: { kind: 'hotGoalie' }, text: `{name} has stopped {sv} of {sa} in the series ({pct}).` },
  { id: 'sn.hg.b', conditions: { kind: 'hotGoalie' }, text: `{name} is at {pct} through {gp} games, and the {other} are running out of ideas.` },
  { id: 'sn.hg.c', conditions: { kind: 'hotGoalie' }, text: `The {other} keep getting looks and {name} keeps saying no: {sv} saves on {sa} shots in the series.` },
  /* ── the star held quiet ── */
  { id: 'sn.sq.a', conditions: { kind: 'starQuiet' }, text: `{name}, {pts} points in the regular season, has none in {gpWord} games.` },
  { id: 'sn.sq.b', conditions: { kind: 'starQuiet' }, text: `Still nothing for {name}: {gp} games, no points. The {other} have taken away the {club}'s best scorer.` },
  { id: 'sn.sq.c', conditions: { kind: 'starQuiet' }, text: `{name} led the {club} with {pts} points this season and is off the scoresheet through {gpWord} games.` },
  /* ── the hitter ── */
  { id: 'sn.hit.a', conditions: { kind: 'hitter' }, text: `{name} has {hits} hits in {gp} games, and the {other} defencemen are hearing him coming.` },
  { id: 'sn.hit.b', conditions: { kind: 'hitter' }, text: `{name} is finishing every check he can reach: {hits} hits in the series.` },
  { id: 'sn.hit.c', conditions: { kind: 'hitter' }, text: `{hits} hits in {gp} games for {name}. The {other} have started looking over their shoulders on the forecheck.` },
  /* ── the overtime hero ── */
  { id: 'sn.ot.a', conditions: { kind: 'otHero' }, text: `{name} ended Game {n} in {ot}.` },
  { id: 'sn.ot.b', conditions: { kind: 'otHero' }, text: `Game {n} went to {ot}, and {name} finished it.` },
  { id: 'sn.ot.c', conditions: { kind: 'otHero' }, text: `The {club} have {name} to thank for Game {n}: his goal in {ot} won it.` },
  /* ── the run ── */
  { id: 'sn.run.a', conditions: { kind: 'runOfWins' }, text: `The {club} have won {runWord} straight.` },
  { id: 'sn.run.b', conditions: { kind: 'runOfWins' }, text: `{run} in a row for the {club}, and the series has turned.` },
  { id: 'sn.run.c', conditions: { kind: 'runOfWins' }, text: `The {other} have not won in {runWord} games.` },
  /* ── home ice ── */
  { id: 'sn.home.a', conditions: { kind: 'homeIce' }, text: `The home side has won all {gpWord} games.` },
  { id: 'sn.home.b', conditions: { kind: 'homeIce' }, text: `Nobody has won on the road yet: {gp} games, {gp} home wins.` },
  { id: 'sn.home.c', conditions: { kind: 'homeIce' }, text: `Home ice has decided every game so far.` },
  /* ── the scorer ── */
  { id: 'sn.sc.a', conditions: { kind: 'scorer' }, text: `{name} has {pts} points in the series ({g}G {a}A).` },
  { id: 'sn.sc.b', conditions: { kind: 'scorer' }, text: `{name} is driving it for the {club}: {pts} points in {gp} games.` },
  { id: 'sn.sc.c', conditions: { kind: 'scorer' }, text: `The {other} have no answer for {name} yet. {pts} points in {gp} games.` },
]

/** Game 7 next, from our side ({us} {them} {where}). */
const NEXT_POOL: ContentVariant[] = [
  { id: 'sx.g7.a', conditions: { stakes: 'game7' }, text: `3-3. Game 7 is {where}.` },
  { id: 'sx.g7.b', conditions: { stakes: 'game7' }, text: `Tied 3-3: one game for the series, {where}.` },
  { id: 'sx.g7.c', conditions: { stakes: 'game7' }, text: `Three games each. It comes down to Game 7, {where}.` },
  { id: 'sx.g5.a', conditions: { stakes: 'game5' }, text: `Tied {w}-{l}. Game {n} is {where}, and it settles the series.` },
  { id: 'sx.g5.b', conditions: { stakes: 'game5' }, text: `{w}-{l}: one game for the series, {where}.` },
  { id: 'sx.g5.c', conditions: { stakes: 'game5' }, text: `It comes down to Game {n}, {where}.` },
]

/** A series decided: the write-up ({w} winner, {l} loser, {games}, {len}). */
const DECIDED_POOL: ContentVariant[] = [
  /* comeback from 3-1 */
  { id: 'sd.cb.a', conditions: { comeback: true }, text: `{w} complete the comeback against {l}`, text2: `Down 3-1, {w} won three straight to take the series in {lenWord}.` },
  { id: 'sd.cb.b', conditions: { comeback: true }, text: `From 1-3 down, {w} put out {l}`, text2: `{l} led this series 3-1. {w} won the last three games.` },
  { id: 'sd.cb.c', conditions: { comeback: true }, text: `{l} let a 3-1 lead get away`, text2: `{w} are through after trailing 3-1. {l} had three chances to close it and took none of them.` },
  /* game 7 in overtime */
  { id: 'sd.g7ot.a', conditions: { game7: true, ot: true }, text: `{scorer} sends {w} through in overtime of Game 7`, text2: `{w} beat {l} in {ot} of Game 7. {scorer} scored it.` },
  { id: 'sd.g7ot.b', conditions: { game7: true, ot: true }, text: `Game 7, {ot}: {w} {score}, {l} done`, text2: `{scorer} ended the series in {ot} of Game 7.` },
  { id: 'sd.g7ot.c', conditions: { game7: true, ot: true }, text: `{w} survive Game 7 in {ot}`, text2: `{scorer}, in {ot}, and {l} are out. {w} take it in seven.` },
  /* game 7 */
  { id: 'sd.g7.a', conditions: { game7: true }, text: `{w} win Game 7 against {l}`, text2: `Seven games, and {w} won the last one {score}.` },
  { id: 'sd.g7.b', conditions: { game7: true }, text: `{l} go out in seven`, text2: `{w} took Game 7 {score} and the series 4-3.` },
  { id: 'sd.g7.c', conditions: { game7: true }, text: `It took seven, but {w} are through`, text2: `{w} beat {l} {score} in Game 7.` },
  /* the last game of a shorter series */
  { id: 'sd.g5.a', conditions: { decider: true }, text: `{w} win the deciding game against {l}`, text2: `The series went all {lenWord} games, and {w} took the last one {score}.` },
  { id: 'sd.g5.b', conditions: { decider: true }, text: `{l} go out in {lenWord}`, text2: `{w} won Game {len} {score} and the series {games}.` },
  { id: 'sd.g5.c', conditions: { decider: true }, text: `It took all {lenWord}, but {w} are through`, text2: `{w} beat {l} {score} in Game {len}.` },
  { id: 'sd.s3.a', conditions: { shortSweep: true }, text: `{w} sweep {l}`, text2: `{games}. {l} did not lead the series at any point.` },
  { id: 'sd.s3.b', conditions: { shortSweep: true }, text: `{l} swept out by {w}`, text2: `{w} closed it out {score} in Game {len}.` },
  { id: 'sd.s3.c', conditions: { shortSweep: true }, text: `{w} need only {lenWord} games`, text2: `{w} finished {l} off {score} to complete the sweep.` },
  /* sweep */
  { id: 'sd.sw.a', conditions: { sweep: true }, text: `{w} sweep {l}`, text2: `Four games, four wins. {l} did not lead the series at any point.` },
  { id: 'sd.sw.b', conditions: { sweep: true }, text: `Four straight for {w}`, text2: `{w} finished {l} off {score} to complete the sweep.` },
  { id: 'sd.sw.c', conditions: { sweep: true }, text: `{l} swept out by {w}`, text2: `{w} closed it out {score} in Game 4.` },
  /* upset */
  { id: 'sd.up.a', conditions: { upset: true }, text: `{w} upset {l}`, text2: `The {wSeed} seed is through. {w} took the series {games} from the {lSeed}.` },
  { id: 'sd.up.b', conditions: { upset: true }, text: `{l}, the {lSeed} seed, are out`, text2: `{w} beat them {games}. The bracket has a hole in it.` },
  { id: 'sd.up.c', conditions: { upset: true }, text: `The {wSeed} seed knocks out {l}`, text2: `{w} won the series {games} against a club that finished above them.` },
  /* ordinary */
  { id: 'sd.n.a', text: `{w} beat {l} in {lenWord}`, text2: `{w} closed it out {score} in Game {len}.` },
  { id: 'sd.n.b', text: `{w} put out {l}`, text2: `{games} to {w}, finished with a {score} win in Game {len}.` },
  { id: 'sd.n.c', text: `{l} are done; {w} go on`, text2: `{w} took the series {games}.` },
]

/** The handshake line ({ourCaptain} {theirCaptain} {opp} {games}). */
const HANDSHAKE_POOL: ContentVariant[] = [
  { id: 'hs.w.a', conditions: { won: true }, text: `Then the handshake line. {ourCaptain} was first in it, and he held on to {theirCaptain} a second longer than the cameras expected. {games} against the {opp}, and whatever was said in the corners stayed there.` },
  { id: 'hs.w.b', conditions: { won: true }, text: `The handshake line formed at centre ice. {ourCaptain} and {theirCaptain} spoke for longer than anyone else did; neither said afterwards what it was.` },
  { id: 'hs.w.c', conditions: { won: true }, text: `Two lines, gloves off, one handshake at a time. {theirCaptain} found {ourCaptain} near the end of it, and the two of them stood there a while.` },
  { id: 'hs.w.d', conditions: { won: true }, text: `{games}, and then the handshakes. {ourCaptain} went down the {opp} line one by one and stopped longest at {theirCaptain}.` },
  { id: 'hs.l.a', conditions: { won: false }, text: `Then the handshake line, which is the hardest thing the sport asks of anyone. {ourCaptain} went down it first, {theirCaptain} said something nobody else could hear, and the {opp} went on without them.` },
  { id: 'hs.l.b', conditions: { won: false }, text: `{ourCaptain} led them through the handshake line with his helmet off. {theirCaptain} held his hand a moment longer than the rest.` },
  { id: 'hs.l.c', conditions: { won: false }, text: `The handshakes took two minutes. {ourCaptain} stayed on the ice until the {opp} had gone down the tunnel, then went down his own.` },
  { id: 'hs.l.d', conditions: { won: false }, text: `{games}, and the handshake line. {ourCaptain} shook hands with {theirCaptain} last and skated off without looking up at the scoreboard.` },
]

/* ────────────────────────────── writers ────────────────────────────── */

export interface NoRepeat {
  ledger: ContentUse[]
  year: number
  day: number
}

function pickNote(pool: ContentVariant[], ctx: ContentCtx, slots: Record<string, string>, key: string, nr: NoRepeat | null): string {
  if (!nr) {
    const v = pickStable(pool, ctx, key)
    return v ? renderTemplate(v.text, slots) : ''
  }
  return writeBeat({ pool, ctx, slots, key, ledger: nr.ledger, year: nr.year, day: nr.day })?.headline ?? ''
}

/**
 * The paragraph under one of OUR results: where the series stands, the
 * storyline that is building, and what the next game means.
 * Returns the headline tag too ("Series 2-1").
 */
export function writeSeriesGameNote(f: SeriesFacts, usId: string, nr: NoRepeat | null): { tag: string; body: string } {
  const s = seriesState(f)
  const us = clubOf(f, usId)
  const them = otherOf(f, usId)
  const w = usId === f.high.id ? s.highWins : s.lowWins
  const l = usId === f.high.id ? s.lowWins : s.highWins
  const key = `${f.seriesId}|g${s.played}`
  const parts: string[] = []
  // Game 7 next: say where it is played (the state line would only repeat "Game 7").
  const game7 = !s.finished && s.next.stakes === 'game7'
  if (game7) {
    const where = s.next.homeId === usId ? 'at home' : `in ${them.short}`
    parts.push(pickNote(NEXT_POOL, { stakes: f.toWin === 4 ? 'game7' : 'game5' }, { us: us.name, them: them.name, n: String(s.next.n), where, w: String(w), l: String(l) }, `nx|${key}`, nr))
  } else if (!s.finished && f.toWin !== 4) {
    const at = w === f.toWin - 1 ? 'close' : l === f.toWin - 1 ? 'edge' : w === l ? 'level' : w > l ? 'up' : 'down'
    parts.push(pickNote(SHORT_STATE_POOL, { at }, { us: us.name, them: them.name, w: String(w), l: String(l), prize: f.prize ?? (f.final ? 'the Cup' : 'the next round') }, `st|${key}`, nr))
  } else if (!s.finished) {
    // The state lines already carry a chance to close or an elimination game.
    parts.push(pickNote(STATE_POOL, { w, l }, { us: us.name, them: them.name, prize: f.prize ?? (f.final ? 'the Cup' : 'the next round') }, `st|${key}`, nr))
  }
  const note = seriesNotes(f)[0]
  if (note) parts.push(pickNote(NOTE_POOL, { kind: note.kind }, note.slots, `nt|${key}|${note.kind}`, nr))
  const tag = s.finished ? '' : w === l ? `Series ${w}-${l}` : w > l ? `Lead ${w}-${l}` : `Trail ${w}-${l}`
  return { tag, body: parts.filter(Boolean).join(' ') }
}

/** The write-up when a series ends (league news; also the frame for our own). */
export function writeSeriesDecided(f: SeriesFacts, nr: NoRepeat | null): { headline: string; body: string; kind: 'comeback' | 'game7' | 'sweep' | 'upset' | 'plain' } | null {
  const s = seriesState(f)
  if (!s.finished || !s.winnerId) return null
  const w = clubOf(f, s.winnerId)
  const l = otherOf(f, s.winnerId)
  const last = f.games[f.games.length - 1]!
  const wg = last.homeId === w.id ? last.homeGoals : last.awayGoals
  const lg = last.homeId === w.id ? last.awayGoals : last.homeGoals
  const hi = Math.max(s.highWins, s.lowWins)
  const lo = Math.min(s.highWins, s.lowWins)
  const lastOt = f.otGoals.find((o) => o.n === last.n)
  const ctx: ContentCtx = {}
  if (s.comebackId === w.id) ctx.comeback = true
  else if (s.played === 7 && last.ot && lastOt) { ctx.game7 = true; ctx.ot = true }
  else if (s.played === 7) ctx.game7 = true
  else if (f.toWin !== 4 && lo === f.toWin - 1) ctx.decider = true
  else if (lo === 0 && f.toWin !== 4) ctx.shortSweep = true
  else if (lo === 0) ctx.sweep = true
  else if (w.seed - l.seed >= 4 && f.round === 1) ctx.upset = true
  const slots: Record<string, string> = {
    w: w.short, l: l.short, games: `${hi}-${lo}`, len: String(s.played), lenWord: word(s.played),
    score: `${wg}-${lg}`, scorer: lastOt?.name ?? '', ot: lastOt ? otName(lastOt.period) : 'overtime',
    wSeed: ordinal(w.seed), lSeed: ordinal(l.seed),
  }
  const key = `sd|${f.seriesId}`
  const kind = ctx.comeback ? 'comeback' : ctx.game7 || ctx.decider ? 'game7' : ctx.sweep || ctx.shortSweep ? 'sweep' : ctx.upset ? 'upset' : 'plain'
  if (nr) {
    const b = writeBeat({ pool: DECIDED_POOL, ctx, slots, key, ledger: nr.ledger, year: nr.year, day: nr.day })
    return b ? { headline: b.headline, body: b.body, kind } : null
  }
  const v = pickStable(DECIDED_POOL, ctx, key)
  return v ? { headline: renderTemplate(v.text, slots), body: renderTemplate(v.text2 ?? '', slots), kind } : null
}

/** The handshake line after one of OUR series, from the ledgered pool. */
export function writeHandshake(args: { won: boolean; ourCaptain: string; theirCaptain: string; oppName: string; games: string; key: string }, nr: NoRepeat | null): string {
  return pickNote(HANDSHAKE_POOL, { won: args.won }, { ourCaptain: args.ourCaptain, theirCaptain: args.theirCaptain, opp: args.oppName, games: args.games }, `hs|${args.key}`, nr)
}

const ORDINAL_WORDS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth']

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

/* ─────────────────────────── the preview ─────────────────────────── */

export interface PreviewGoalie { name: string; gp: number; svPct: number }
export interface PreviewFacts {
  seriesId: string
  roundName: string
  round: number
  us: SeriesClub & { points: number; gf: number; ga: number; gp: number }
  them: SeriesClub & { points: number; gf: number; ga: number; gp: number }
  /** Regular-season meetings from our side. */
  seasonSeries: { w: number; l: number; otl: number }
  ourGoalie: PreviewGoalie | null
  theirGoalie: PreviewGoalie | null
  ourStar: { name: string; pts: number } | null
  theirStar: { name: string; pts: number } | null
  ourInjured: string[]
  theirInjured: string[]
  /** Earlier playoff meetings, newest first. */
  history: Array<{ year: number; winnerShort: string; games: string }>
  /** A memory of ours against this club (callback), already worded as a fact. */
  memory: { year: number; kind: PlayoffMemoryKind; games: string; playerName?: string } | null
  /** Fights and majors between the clubs this season (heat). */
  fights: number
  pundit: { name: string; outlet: string }
  model: { name: string }
}

const LEDE_POOL: ContentVariant[] = [
  { id: 'pv.l.home.a', conditions: { homeIce: true }, text: `{roundName}: the {us} against the {them}, with home ice. Games 1 and 2 are in {usShort}.` },
  { id: 'pv.l.home.b', conditions: { homeIce: true }, text: `The {us} open the {roundName} at home against the {them}, the {themSeed} seed.` },
  { id: 'pv.l.home.c', conditions: { homeIce: true }, text: `{usSeedCap} seed against {themSeed}: the {us} host the {them} to start the {roundName}.` },
  { id: 'pv.l.road.a', conditions: { homeIce: false }, text: `{roundName}: the {us} against the {them}, who have home ice. It starts in {themShort}.` },
  { id: 'pv.l.road.b', conditions: { homeIce: false }, text: `The {us} open the {roundName} on the road, in {themShort}, against the {themSeed} seed.` },
  { id: 'pv.l.road.c', conditions: { homeIce: false }, text: `{usSeedCap} seed against {themSeed}: the {us} go to {themShort} for Games 1 and 2.` },
]

const PICK_POOL: ContentVariant[] = [
  { id: 'pv.p.us.a', conditions: { pickUs: true }, text: `{pundit} ({outlet}) has the {us} in {len}.` },
  { id: 'pv.p.us.b', conditions: { pickUs: true }, text: `{pundit} picks the {us}, in {len}.` },
  { id: 'pv.p.us.c', conditions: { pickUs: true }, text: `The pick from {pundit} at {outlet}: {usShort} in {len}.` },
  { id: 'pv.p.them.a', conditions: { pickUs: false }, text: `{pundit} ({outlet}) has the {them} in {len}.` },
  { id: 'pv.p.them.b', conditions: { pickUs: false }, text: `{pundit} is going against you: the {them} in {len}.` },
  { id: 'pv.p.them.c', conditions: { pickUs: false }, text: `The pick from {pundit} at {outlet}: {themShort} in {len}.` },
]

/** How the pundit and the model call it: points, goal difference and the goalies. */
export function previewPick(p: PreviewFacts): { pundit: { usWin: boolean; len: number }; modelPct: number } {
  const gd = (c: PreviewFacts['us']): number => (c.gp > 0 ? (c.gf - c.ga) / c.gp : 0)
  const ppg = (c: PreviewFacts['us']): number => (c.gp > 0 ? c.points / c.gp : 0)
  const gEdge = (p.ourGoalie?.svPct ?? 0.9) - (p.theirGoalie?.svPct ?? 0.9)
  const edge = (ppg(p.us) - ppg(p.them)) * 2.2 + (gd(p.us) - gd(p.them)) * 0.6 + gEdge * 12 + (p.us.seed < p.them.seed ? 0.05 : -0.05)
  const usPct = Math.max(0.2, Math.min(0.8, 0.5 + edge * 0.35))
  const strength = Math.abs(usPct - 0.5)
  const len = seriesLength() - (strength > 0.2 ? 2 : strength > 0.1 ? 1 : 0)
  return { pundit: { usWin: usPct >= 0.5, len }, modelPct: Math.round(usPct * 100) }
}

/** The series preview mail for OUR series. */
export function writeSeriesPreview(p: PreviewFacts, nr: NoRepeat | null): { headline: string; body: string } {
  const homeIce = p.us.seed < p.them.seed || (p.us.seed === p.them.seed && p.us.points >= p.them.points)
  const slots: Record<string, string> = {
    us: p.us.name, them: p.them.name, usShort: p.us.short, themShort: p.them.short, roundName: p.roundName,
    usSeedCap: capFirst(ordinal(p.us.seed)), themSeed: ordinal(p.them.seed),
  }
  const key = `pv|${p.seriesId}`
  const paras: string[] = []
  paras.push(pickNote(LEDE_POOL, { homeIce }, slots, `${key}|lede`, nr))
  // The season series.
  const ss = p.seasonSeries
  const met = ss.w + ss.l + ss.otl
  if (met > 0) {
    const rec = `${ss.w}-${ss.l}${ss.otl ? `-${ss.otl}` : ''}`
    paras.push(ss.w > ss.l + ss.otl
      ? `They met ${word(met)} times this season and ${p.us.short} went ${rec}.`
      : ss.w < ss.l + ss.otl
        ? `The regular season went the other way: ${rec} in ${word(met)} meetings.`
        : `${word(met).replace(/^./, (c) => c.toUpperCase())} meetings this season, ${rec}, which settles nothing.`)
  }
  // The goalies.
  if (p.ourGoalie && p.theirGoalie) {
    paras.push(`In goal, ${p.ourGoalie.name} (${svPct(Math.round(p.ourGoalie.svPct * 1000), 1000)} in ${p.ourGoalie.gp} games) against ${p.theirGoalie.name} (${svPct(Math.round(p.theirGoalie.svPct * 1000), 1000)} in ${p.theirGoalie.gp}).`)
  }
  // The man to stop, and ours.
  if (p.theirStar && p.ourStar) {
    paras.push(`${p.theirStar.name} led ${p.them.short} with ${p.theirStar.pts} points; ${p.ourStar.name} had ${p.ourStar.pts} for ${p.us.short}.`)
  }
  // Who is missing.
  const out: string[] = []
  if (p.ourInjured.length) out.push(`${p.us.short} start without ${listOf(p.ourInjured)}.`)
  if (p.theirInjured.length) out.push(`${p.them.short} are missing ${listOf(p.theirInjured)}.`)
  if (out.length) paras.push(out.join(' '))
  // History and memory.
  const hist: string[] = []
  if (p.memory) hist.push(memoryCallback(p.memory, p.them.short, p.us.short))
  else if (p.history[0]) {
    const h = p.history[0]
    hist.push(`They last met in the playoffs in ${h.year}: ${h.winnerShort} won ${h.games}.`)
  }
  if (p.fights >= 2) hist.push(`There were ${word(p.fights)} fights between these two in the regular season.`)
  if (hist.length) paras.push(hist.join(' '))
  // The picks.
  const pick = previewPick(p)
  const pickLine = pickNote(PICK_POOL, { pickUs: pick.pundit.usWin }, { ...slots, pundit: p.pundit.name, outlet: p.pundit.outlet, len: String(pick.pundit.len) }, `${key}|pick`, nr)
  paras.push(`${pickLine} ${p.model.name} gives ${p.us.short} ${withArticle(`${pick.modelPct}%`)} chance of winning the series.`)
  return { headline: `Series preview: ${p.us.short} vs ${p.them.short}`, body: paras.filter(Boolean).join('\n\n') }
}

function listOf(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  if (names.length === 2) return `${names[0]} and ${names[1]}`
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

const capFirst = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/* ─────────────────────────── memories ─────────────────────────── */

export type PlayoffMemoryKind =
  | 'comebackWin' // we came back from 3-1
  | 'collapse' // we blew a 3-1 lead
  | 'game7OtWin'
  | 'game7OtLoss'
  | 'game7Win'
  | 'game7Loss'
  | 'sweepWin'
  | 'sweptBy'
  | 'cup'
  | 'finalLoss'

export interface PlayoffMemory {
  year: number
  round: number
  roundName: string
  oppId: string
  oppShort: string
  kind: PlayoffMemoryKind
  /** "4-3" from our side. */
  games: string
  playerId?: string
  playerName?: string
}

/** The memory one of OUR finished series leaves, if it was one to remember. */
export function memoryOf(f: SeriesFacts, usId: string, year: number, isFinal: boolean): PlayoffMemory | null {
  const s = seriesState(f)
  if (!s.finished || !s.winnerId) return null
  const won = s.winnerId === usId
  const them = otherOf(f, usId)
  const w = usId === f.high.id ? s.highWins : s.lowWins
  const l = usId === f.high.id ? s.lowWins : s.highWins
  const last = f.games[f.games.length - 1]!
  const lastOt = f.otGoals.find((o) => o.n === last.n)
  const base = { year, round: f.round, roundName: f.roundName, oppId: them.id, oppShort: them.short, games: `${w}-${l}` }
  let kind: PlayoffMemoryKind | null = null
  if (won && isFinal) kind = 'cup'
  else if (s.comebackId === s.winnerId) kind = won ? 'comebackWin' : 'collapse'
  else if (s.played === 7 && last.ot) kind = won ? 'game7OtWin' : 'game7OtLoss'
  else if (s.played === 7) kind = won ? 'game7Win' : 'game7Loss'
  else if (Math.min(w, l) === 0) kind = won ? 'sweepWin' : 'sweptBy'
  else if (!won && isFinal) kind = 'finalLoss'
  if (!kind) return null
  return { ...base, kind, ...(lastOt && (kind === 'game7OtWin' || kind === 'game7OtLoss' || kind === 'cup') ? { playerId: lastOt.scorerId, playerName: lastOt.name } : {}) }
}

/** One sentence that brings a memory back ("Last spring they came back from 3-1 on you"). */
export function memoryCallback(m: { year: number; kind: PlayoffMemoryKind; games: string; playerName?: string }, oppShort: string, usShort: string, nowYear?: number): string {
  // Memories are filed by the season's first year; the series was played the spring after.
  const when = m.year + 1 === nowYear ? 'last spring' : `in ${m.year + 1}`
  switch (m.kind) {
    case 'comebackWin': return `The last time these two met in the spring, ${when}, ${usShort} came back from 3-1 down to win it.`
    case 'collapse': return `Nobody in ${usShort} has forgotten ${when}: a 3-1 series lead against ${oppShort}, and three straight losses.`
    case 'game7OtWin': return `${m.playerName ?? 'An overtime goal'} ended their last series in overtime of Game 7, ${when}, and sent ${usShort} through.`
    case 'game7OtLoss': return `${when === 'last spring' ? 'Last spring' : capFirst(when)} ${oppShort} beat ${usShort} in overtime of Game 7${m.playerName ? `, on ${possess(m.playerName)} goal` : ''}.`
    case 'game7Win': return `They went seven ${when}, and ${usShort} won Game 7.`
    case 'game7Loss': return `They went seven ${when}, and ${oppShort} won Game 7.`
    case 'sweepWin': return `${capFirst(when)} ${usShort} swept them.`
    case 'sweptBy': return `${capFirst(when)} ${oppShort} swept ${usShort} out in four.`
    case 'cup': return `${capFirst(when)} ${usShort} beat them in the Final and lifted the Cup.`
    case 'finalLoss': return `${capFirst(when)} ${oppShort} beat ${usShort} in the Final.`
  }
}

function possess(name: string): string {
  return /s$/i.test(name) ? `${name}'` : `${name}'s`
}

/**
 * Last spring, recalled the morning the new bracket is set. A loss always ended
 * that run, so loss memories say "ended"; a win memory was a step along it.
 */
export function lastSpringLine(m: PlayoffMemory, usShort: string): string {
  switch (m.kind) {
    case 'cup': return `They start as the champions: ${usShort} beat ${m.oppShort} in the Final last spring.`
    case 'finalLoss': return `Last spring ended in the Final, against ${m.oppShort}.`
    case 'collapse': return `Last spring ended with a 3-1 series lead against ${m.oppShort} that did not hold.`
    case 'game7OtLoss': return `Last spring ended in overtime of Game 7 against ${m.oppShort}${m.playerName ? `, on ${possess(m.playerName)} goal` : ''}.`
    case 'game7Loss': return `Last spring ended in Game 7 against ${m.oppShort}.`
    case 'sweptBy': return `Last spring ended in four straight losses to ${m.oppShort}.`
    case 'comebackWin': return `Last spring they came back from 3-1 down against ${m.oppShort} in the ${m.roundName}.`
    case 'game7OtWin': return m.playerName ? `Last spring ${m.playerName} won a Game 7 against ${m.oppShort} in overtime.` : `Last spring they won a Game 7 against ${m.oppShort} in overtime.`
    case 'game7Win': return `Last spring they won a Game 7 against ${m.oppShort} in the ${m.roundName}.`
    case 'sweepWin': return `Last spring they swept ${m.oppShort} in the ${m.roundName}.`
  }
}

/** The series' storylines for a screen (view-stable: same series, same words). */
export function seriesStorylines(f: SeriesFacts, max = 3): string[] {
  return seriesNotes(f)
    .slice(0, max)
    .map((n) => pickNote(NOTE_POOL, { kind: n.kind }, n.slots, `view|${f.seriesId}|${n.kind}|${f.games.length}`, null))
    .filter(Boolean)
}

/** Series leaders for a screen: the top scorer and the goalie with the best save percentage. */
export function seriesLeaders(f: SeriesFacts): Array<{ label: string; name: string; teamAbbr: string; line: string }> {
  const out: Array<{ label: string; name: string; teamAbbr: string; line: string }> = []
  const abbr = (id: string): string => clubOf(f, id).abbr
  const scorer = [...f.players].filter((p) => p.pos !== 'G' && p.g + p.a > 0).sort((a, b) => b.g + b.a - (a.g + a.a) || b.g - a.g || (a.id < b.id ? -1 : 1))[0]
  if (scorer) out.push({ label: 'Points', name: scorer.name, teamAbbr: abbr(scorer.teamId), line: `${scorer.g}G ${scorer.a}A` })
  const hitter = [...f.players].filter((p) => p.pos !== 'G' && p.hits > 0).sort((a, b) => b.hits - a.hits || (a.id < b.id ? -1 : 1))[0]
  if (hitter) out.push({ label: 'Hits', name: hitter.name, teamAbbr: abbr(hitter.teamId), line: `${hitter.hits}` })
  for (const club of [f.high, f.low]) {
    const g = [...f.players].filter((p) => p.pos === 'G' && p.teamId === club.id && p.sa > 0).sort((a, b) => b.sa - a.sa)[0]
    if (g) out.push({ label: `${club.abbr} goal`, name: g.name, teamAbbr: club.abbr, line: `${svPct(g.sv, g.sa)} (${g.gp} GP)` })
  }
  return out
}

/** A memory as one line for a list ("came back from 3-1 down against Dallas"). */
export function memoryHeadline(m: PlayoffMemory): string {
  switch (m.kind) {
    case 'comebackWin': return `Came back from 3-1 down against ${m.oppShort} in the ${m.roundName}`
    case 'collapse': return `Led ${m.oppShort} 3-1 in the ${m.roundName} and lost the series`
    case 'game7OtWin': return `${m.playerName ?? 'An overtime goal'} won Game 7 against ${m.oppShort} in overtime`
    case 'game7OtLoss': return `Lost Game 7 to ${m.oppShort} in overtime${m.playerName ? ` (${m.playerName})` : ''}`
    case 'game7Win': return `Won Game 7 against ${m.oppShort} in the ${m.roundName}`
    case 'game7Loss': return `Lost Game 7 to ${m.oppShort} in the ${m.roundName}`
    case 'sweepWin': return `Swept ${m.oppShort} in the ${m.roundName}`
    case 'sweptBy': return `Swept by ${m.oppShort} in the ${m.roundName}`
    case 'cup': return `Won the Cup, ${m.games} over ${m.oppShort} in the Final`
    case 'finalLoss': return `Lost the Final to ${m.oppShort}, ${m.games}`
  }
}

/* ─────────────────────────── the Cup ─────────────────────────── */

export interface CupFacts {
  year: number
  ours: boolean
  champ: string
  /** "4-2" and the Final opponent's name. */
  games: string
  finalOpp: string
  captain: string
  /** Who the captain handed it to (the run's top scorer, not the captain). */
  second?: string
  /** Ours: the GM, and how many men dressed in the run. */
  gmName?: string
  dressed?: number
  /** Ours: earlier titles (years), newest last. */
  priorTitles?: number[]
  /** Theirs: how our spring ended, in words ("went out in the Second Round"). */
  ourSpring?: string
}

const CUP_LEDE_POOL: ContentVariant[] = [
  { id: 'cup.ours.a', conditions: { ours: true }, text: `The {year} championship is yours`, text2: `{captain} took it first and lifted it over his head with the building on its feet. {games} over {finalOpp} in the Final.` },
  { id: 'cup.ours.b', conditions: { ours: true }, text: `Champions: the {champ} win the championship`, text2: `{games} over {finalOpp}. {captain} took the Cup from the commissioner, kissed it, and lifted it.` },
  { id: 'cup.ours.c', conditions: { ours: true }, text: `{champ} win the {year} championship`, text2: `The Final went {games} against {finalOpp}, and then {captain} was skating it around the ice.` },
  { id: 'cup.theirs.a', conditions: { ours: false }, text: `{champ} win the championship`, text2: `{games} over {finalOpp} in the Final. {captain} lifted it first.` },
  { id: 'cup.theirs.b', conditions: { ours: false }, text: `The {year} championship goes to {champ}`, text2: `{champ} beat {finalOpp} {games}. {captain} took it from the commissioner.` },
  { id: 'cup.theirs.c', conditions: { ours: false }, text: `{champ} beat {finalOpp} for the championship`, text2: `They won the Final {games} against {finalOpp}, and {captain} was first to lift it.` },
]

/** The Cup mail: ours (with the GM's name on the engraving) or the league's. */
export function writeCupMail(c: CupFacts, nr: NoRepeat | null): { headline: string; body: string } {
  const slots = { year: String(c.year), champ: c.champ, games: c.games, finalOpp: c.finalOpp, captain: c.captain }
  const key = `cup|${c.year}`
  let head = ''
  let lede = ''
  if (nr) {
    const b = writeBeat({ pool: CUP_LEDE_POOL, ctx: { ours: c.ours }, slots, key, ledger: nr.ledger, year: nr.year, day: nr.day })
    head = b?.headline ?? ''
    lede = b?.body ?? ''
  } else {
    const v = pickStable(CUP_LEDE_POOL, { ours: c.ours }, key)
    head = v ? renderTemplate(v.text, slots) : ''
    lede = v ? renderTemplate(v.text2 ?? '', slots) : ''
  }
  const parts = [lede]
  if (c.second) parts.push(`He handed it to ${c.second} next.`)
  if (c.ours) {
    if (c.gmName) parts.push(`This summer the engravers put ${c.dressed ? `${c.dressed} players' names` : 'the roster'} on the base, and one more: ${c.gmName}, General Manager.`)
    const prior = c.priorTitles ?? []
    if (prior.length === 0) parts.push(`It is the first title in the club's records.`)
    else parts.push(`It is the club's ${ORDINAL_WORDS[prior.length + 1] ?? ordinal(prior.length + 1)} title; the last was ${prior[prior.length - 1]}.`)
  } else if (c.ourSpring) {
    parts.push(`Your club ${c.ourSpring}.`)
  }
  return { headline: head, body: parts.filter(Boolean).join(' ') }
}
