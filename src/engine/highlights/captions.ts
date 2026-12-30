/**
 * The words on a highlight: one caption per moment, in the voice of the league's highlights account (terse, the
 * fact first, the clock and the final score after), and the lines of the weekly Top 5. Every slot comes off the
 * moment (src/engine/highlights/moments.ts), which comes off the game sheet. Picked by a stable hash of the moment
 * id, so a post reads the same on every view and after a reload. Engine prose (not routed through i18n yet, see
 * docs/LOCALIZATION.md).
 */
import { capSentences, stableSeed, theClub } from '@engine/story/prose'
import type { HighlightMoment, MomentKind } from './moments'

export interface CaptionNames {
  player(id: string): string
  abbr(teamId: string): string
  club(teamId: string): string
}

const PERIOD_WORD = ['', 'first', 'second', 'third']
const ORDINAL_OT = ['', '', 'second', 'third', 'fourth', 'fifth']

const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** "at 14:22 of the third" / "2:41 into overtime" / "6:03 into the second overtime". */
export function clockPhrase(period: number, t: number): string {
  if (period <= 3) return `at ${mmss(Math.min(t, 1199))} of the ${PERIOD_WORD[period]}`
  const n = period - 3
  return n === 1 ? `${mmss(t)} into overtime` : `${mmss(t)} into the ${ORDINAL_OT[n] ?? `${n}th`} overtime`
}

/** "with 1:12 left" — regulation periods only. */
const leftPhrase = (t: number): string => mmss(Math.max(1, 1200 - t))

/** "Carolina 4, Boston 3 (OT)". */
export function finalLine(m: HighlightMoment, n: CaptionNames): string {
  const homeWon = m.final.home > m.final.away
  const [w, l] = homeWon ? [m.homeTeamId, m.awayTeamId] : [m.awayTeamId, m.homeTeamId]
  const [ws, ls] = homeWon ? [m.final.home, m.final.away] : [m.final.away, m.final.home]
  const tail = m.final.shootout ? ' (SO)' : m.final.overtime ? ' (OT)' : ''
  return `Final: ${n.club(w)} ${ws}, ${n.club(l)} ${ls}${tail}`
}

function assistLine(m: HighlightMoment, n: CaptionNames): string {
  const a = (m.assists ?? []).map((id) => n.player(id))
  if (a.length === 0) return 'unassisted'
  return a.length === 1 ? `from ${a[0]}` : `from ${a[0]} and ${a[1]}`
}

/** Pools: equal specificity, varied shape. Slots: {who} {other} {clock} {left} {final} {assist} {team} {opp} {after} {num}. */
const POOLS: Record<MomentKind, string[]> = {
  otWinner: [
    '{who} ends it {clock}. {final}.',
    'Overtime winner: {who}, {assist}, {clock}. {final}.',
    '{team} win it in overtime. {who} scores {clock}. {final}.',
    '{who} with the winner {clock}, {assist}. {final}.',
  ],
  lateWinner: [
    '{who} breaks the tie {clock}. {final}.',
    'Go-ahead goal with {left} to play: {who}, {assist}. {final}.',
    '{who} puts {team} in front {clock}, and it holds up. {final}.',
    'Tied with {left} left, until {who}. {final}.',
  ],
  lateEqualizer: [
    '{who} ties it {clock}. {final}.',
    'With {left} left, {who} pulls {team} level, {assist}. {final}.',
    '{who} makes it {after} {clock}. {final}.',
    '{team} were down one with {left} to go. {who} tied it. {final}.',
  ],
  hatTrick: [
    'Hat trick for {who}. Number three came {clock}. {final}.',
    '{who} completes the hat trick {clock}, {assist}. {final}.',
    'Three goals for {who} against {opp}, the third {clock}. {final}.',
    'The hats come down for {who} {clock}. {final}.',
  ],
  firstGoal: [
    'First NHL goal for {who}, {clock} against {opp}. {final}.',
    '{who} scores his first in the NHL {clock}, {assist}. {final}.',
    'Keep the puck: {who} has his first NHL goal, {clock} against {opp}.',
    '{who} gets the first one out of the way {clock}. {final}.',
  ],
  fiftieth: [
    'Fifty for {who}. Number 50 came {clock} against {opp}. {final}.',
    '{who} reaches 50 goals on the season {clock}, {assist}.',
    '{who} scores his 50th {clock}. {final}.',
  ],
  careerHundred: [
    'Career goal No. {num} for {who}, {clock} against {opp}. {final}.',
    '{who} scores the {numth} goal of his NHL career {clock}, {assist}.',
    'The {numth}: {who}, {clock}. {final}.',
  ],
  shorthanded: [
    'Shorthanded goal for {team}: {who}, {assist}, {clock}. {final}.',
    '{who} scores with {team} a man down {clock}. {final}.',
    '{team} on the kill, and {who} scores anyway {clock}. {final}.',
  ],
  goalieGoal: [
    'The goalie scored. {who}, the length of the ice, into the empty net with {left} left. {final}.',
    '{who} has a goal. The net was empty, he was in his own end, and it went in with {left} left. {final}.',
    'Watch the puck all the way down: {who} scores from his own end {clock}. {final}.',
  ],
  lateSave: [
    '{who} keeps it a one-goal game with {left} left. {final}.',
    'The stop of the night, with {left} to play and {team} up one: {who}. {final}.',
    '{who} holds the {after} lead {clock}. {final}.',
  ],
  shutoutSave: [
    'The save that kept {who} perfect, {clock}. {final}.',
    '{who} shuts out {opp}. This one came {clock}. {final}.',
    'Shutout for {who}, and this stop {clock} is the one to see. {final}.',
  ],
  bigHit: [
    '{who} catches {other} {clock}.',
    '{who} on {other}, {clock}. {other} went down.',
    'Big hit: {who} puts {other} on the ice {clock}.',
  ],
  fight: [
    '{who} and {other} drop the gloves {clock}.',
    'Fight: {who} and {other}, {clock}.',
    '{who} vs {other} {clock}. {final}.',
  ],
  prospectGoal: [
    '{who} is No. {rank} on the {draft} draft board. Here he scores for {team} in the {league}, {clock} against {opp}. {final}.',
    'Before the draft, a look at {who} ({league}, No. {rank} on the board). He scores {clock} against {opp}, {assist}. {final}.',
    '{who}, ranked No. {rank} for the {draft} draft, scores {clock} for {team}. {final}.',
    'The {draft} class on tape: {who} of {team} ({league}) scores {clock} against {opp}, {assist}. {final}.',
  ],
}

/** What the Top 5 calls each kind, in a few words. */
const KIND_LABEL: Record<MomentKind, (m: HighlightMoment) => string> = {
  otWinner: () => 'overtime winner',
  lateWinner: () => 'late winner',
  lateEqualizer: () => 'late tying goal',
  hatTrick: () => 'hat trick',
  firstGoal: () => 'first NHL goal',
  fiftieth: () => '50th goal',
  careerHundred: (m) => `${ordinalOf(m.number ?? 100)} career goal`,
  shorthanded: () => 'shorthanded goal',
  goalieGoal: () => 'goalie goal',
  lateSave: () => 'late save',
  shutoutSave: () => 'shutout save',
  bigHit: () => 'big hit',
  fight: () => 'fight',
  prospectGoal: (m) => `goal for his ${m.league ?? 'junior'} club`,
}

function ordinalOf(n: number): string {
  const r100 = n % 100
  if (r100 >= 11 && r100 <= 13) return `${n}th`
  const r = n % 10
  return `${n}${r === 1 ? 'st' : r === 2 ? 'nd' : r === 3 ? 'rd' : 'th'}`
}

function slots(m: HighlightMoment, n: CaptionNames): Record<string, string> {
  const team = m.homeSide ? m.homeTeamId : m.awayTeamId
  const opp = m.homeSide ? m.awayTeamId : m.homeTeamId
  const after = m.homeSide ? `${m.scoreAfter.home}-${m.scoreAfter.away}` : `${m.scoreAfter.away}-${m.scoreAfter.home}`
  return {
    who: n.player(m.playerId),
    other: m.otherId ? n.player(m.otherId) : '',
    clock: clockPhrase(m.period, m.t),
    left: leftPhrase(m.t),
    final: finalLine(m, n),
    assist: assistLine(m, n),
    // the club names read with their article in a sentence ("against the San Jose Sharks"); the Final line keeps bare names
    team: theClub(n.club(team)),
    opp: theClub(n.club(opp)),
    after,
    num: String(m.number ?? ''),
    numth: ordinalOf(m.number ?? 0),
    rank: String(m.rank ?? ''),
    league: m.league ?? '',
    draft: String(m.draftYear ?? m.year),
  }
}

const fill = (tpl: string, s: Record<string, string>): string => tpl.replace(/\{(\w+)\}/g, (_, k: string) => s[k] ?? '')

/** The post's caption. */
export function captionFor(m: HighlightMoment, n: CaptionNames): string {
  let pool = POOLS[m.kind]
  // "{left}" is regulation talk; overtime and early-period moments never pick it
  if (m.period > 3 || m.t < 900) pool = pool.filter((p) => !p.includes('{left}'))
  const tpl = pool[stableSeed(m.id) % pool.length]!
  return capSentences(fill(tpl, slots(m, n)).replace(/\s+/g, ' ').replace(/\.\./g, '.').trim())
}

/** One Top 5 line: "Name (ABC), overtime winner vs DEF". */
export function top5Line(m: HighlightMoment, n: CaptionNames): string {
  const team = m.homeSide ? m.homeTeamId : m.awayTeamId
  const opp = m.homeSide ? m.awayTeamId : m.homeTeamId
  const vs = m.kind === 'fight' ? ` with ${m.otherId ? n.player(m.otherId) : n.abbr(opp)}` : m.kind === 'bigHit' && m.otherId ? ` on ${n.player(m.otherId)}` : ` vs ${n.abbr(opp)}`
  return `${n.player(m.playerId)} (${n.abbr(team)}), ${KIND_LABEL[m.kind](m)}${vs}`
}

/** The Top 5 post: counted down, 5 first. */
export function top5Body(ms: readonly HighlightMoment[], n: CaptionNames): string {
  const lines = ms.map((m, i) => `${i + 1}. ${top5Line(m, n)}`).reverse()
  return [`Top ${ms.length} plays of the week.`, ...lines].join('\n')
}
