/**
 * Card pack text (docs/CARD-PACKS.md): the reason on the wrapper, the line on the back of a card, the
 * mail when a pack lands and the rare "this card jumped" note. Every line is written from facts handed
 * in (the game-writing skill): no hidden ratings, nothing the sim did not produce. Lines that fire
 * often come from a small pool, picked by a stable key so a reload never changes them.
 */
import type { CardFacts, CardLine, LegendCandidate, PackTheme } from '@engine/career/cardPacks'
import type { CardSetKind, Reach } from '@engine/career/cardSets'
import { plural, possessive, prosaicList, stableSeed } from './prose'
import { ordinalOf } from './officeCopy'

const pick = (pool: readonly string[], key: string): string => pool[stableSeed(key) % pool.length]!
const season = (y: number): string => `${y}-${String((y + 1) % 100).padStart(2, '0')}`

/* ────────────────────────── pack names ────────────────────────── */

export const PACK_NAMES: Record<PackTheme, string> = {
  opening: 'Opening Night', draft: 'Draft Class', playoff: 'Playoff', cup: 'Champions', milestone: 'Milestone',
  challenge: 'Office Challenge', awards: 'Awards Night', wrapped: 'Year in Review', legends: 'Legends', mission: 'Collector', set: 'Reserve',
}

/** What the wrapper promises, one line. */
export const PACK_BLURB: Record<PackTheme, string> = {
  opening: 'Four from around the league, one of yours.',
  draft: 'Your picks and the top of the class.',
  playoff: 'The men who decided the series, both benches.',
  cup: 'The men who won it. One of them is one of one.',
  milestone: 'Four from around the league, one of yours.',
  challenge: 'Four from around the league, one of yours.',
  awards: 'Your award winner on foil.',
  wrapped: 'The season’s leaders and winners.',
  legends: 'Three legends of the game. One of them is signed.',
  mission: 'Four from around the league, one of yours.',
  set: 'For finishing a set. One of the five has a rare finish.',
}

/* ────────────────────────── curated sets ────────────────────────── */

const COUNT = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']

export function setText(a: { kind: CardSetKind; y: number; n: number; club?: string; cup?: string }): { name: string; blurb: string } {
  const n = COUNT[a.n] ?? String(a.n), yr = season(a.y)
  switch (a.kind) {
    case 'forwards': return { name: `Forwards · ${yr}`, blurb: 'Points' }
    case 'defence': return { name: `Defence · ${yr}`, blurb: 'Points' }
    case 'goalies': return { name: `Goalies · ${yr}`, blurb: 'Wins' }
    case 'champions': return { name: `The ${a.y + 1} ${a.club}`, blurb: `The top scorers, the best on defence and the goalie of the ${a.club} the year they won the ${a.cup}.` }
    case 'rookies': return { name: `Rookies of ${yr}`, blurb: `The ${n} best first seasons in the league that year.` }
    case 'awards': return { name: `Awards night ${a.y + 1}`, blurb: `The big winners of ${yr}.` }
    case 'topline': return { name: `The top line, ${yr}`, blurb: `The first line of the ${a.club} as it stood when the season closed.` }
    case 'draft': return { name: `Top of the ${a.y + 1} draft`, blurb: `The first ${n} names called${a.n === 5 ? '' : ' that you can still collect'}.` }
    case 'club': return { name: `${a.club} through the years`, blurb: 'Men from the club’s record book beside the best on the roster when you opened this set.' }
  }
}

/** What a man did that season, for his place in a set. */
export function seasonWords(l: CardLine): string {
  if (l.w !== undefined) return `${plural(l.w, 'win')} in ${plural(l.gp, 'game')}`
  return `${plural(l.g ?? 0, 'goal')}, ${plural((l.g ?? 0) + (l.a ?? 0), 'point')}`
}

/** Where a missing man may still come from. */
export function reachHint(r: Reach, yr: string): string {
  switch (r) {
    case 'own': return 'One of yours. Every pack has a card from your club.'
    case 'club': return 'In the league. Any pack can have him.'
    case 'farm': return 'On a farm club. He turns up less often than a regular.'
    case 'prospect': return 'Still in junior or overseas. He is rarer than a regular.'
    case 'legend': return 'A legend. Look for him in Legends packs, and now and then in any other.'
    case 'late': return `No longer in the league. Chase this set and he can come as a late printing from ${yr}.`
    case 'gone': return 'No card of him can be printed any more. The set does not need him.'
    case 'sealed': case 'owned': return ''
  }
}

export function lateNote(set: string): string { return `Printed late, for the set ${set}.` }

/** The story of a one of one: how it came to be, and what he has done since. */
export function storyOfOne(a: { earned: boolean; pack: string; season: string; goalie: boolean; retired: boolean; games?: number; points?: number; shutouts?: number; club?: string; then?: string }): string[] {
  const out = [a.earned
    ? `Printed the night the Cup was won, ${a.season}. It is the only card in the game that luck has no part in.`
    : `One card in 1,500 comes off the press like this. Yours was in ${/^[AEIO]/.test(a.pack) ? 'an' : 'a'} ${a.pack} pack, ${a.season}.`]
  if (a.games !== undefined && a.games > 0) {
    const what = a.goalie ? (a.shutouts ? ` and ${plural(a.shutouts, 'shutout')}` : '') : ` and ${plural(a.points ?? 0, 'point')}`
    out.push(`${plural(a.games, 'game')}${what} since it was printed.`)
  }
  if (a.retired) out.push('He has retired.')
  else if (a.club && a.then && a.club !== a.then) out.push(`He plays for the ${a.club} now.`)
  return out
}

/* ────────────────────────── why it was earned ────────────────────────── */

export type PackReasonFacts =
  | { kind: 'opening'; club: string }
  | { kind: 'start' }
  | { kind: 'challenge'; names: string[] }
  | { kind: 'draft'; classYear: number; picks: string[] }
  | { kind: 'series'; opp: string; score: string; round: string }
  | { kind: 'cup'; cup: string; opp: string; score: string }
  | { kind: 'milestone'; marks: string[] }
  | { kind: 'awards'; wins: Array<{ name: string; awards: string[] }> }
  | { kind: 'wrapped'; y: number; rank: number }
  | { kind: 'retired'; name: string; number: number | string }
  | { kind: 'mission'; name: string }
  | { kind: 'hall'; names: string[]; year: number }

export function packReason(f: PackReasonFacts): string {
  switch (f.kind) {
    case 'opening': return `Your first game running the ${f.club}.`
    case 'start': return 'One to start the binder.'
    case 'challenge': return `${f.names.length === 1 ? 'Challenge' : 'Challenges'} finished: ${prosaicList(f.names)}.`
    case 'draft': return f.picks.length > 0
      ? `The ${f.classYear} draft is in the books. You called ${f.picks.length === 1 ? f.picks[0]! : `${f.picks.length} names, ${f.picks[0]!} first`}.`
      : `The ${f.classYear} draft is in the books. You had no picks in it.`
    case 'series': return `${f.score} over the ${f.opp} in the ${f.round}.`
    case 'cup': return `${f.cup} champions. ${f.score} over the ${f.opp}.`
    case 'milestone': return `${f.marks.slice(0, 2).join('. ')}.`
    case 'awards': return `${f.wins.map((w) => `${w.name}: ${prosaicList(w.awards)}`).join('. ')}.`
    case 'wrapped': return `${season(f.y)} is closed. You finished ${ordinalOf(f.rank)}.`
    case 'retired': return `Number ${f.number} goes to the rafters for ${f.name}.`
    case 'hall': return `Hall of Fame, class of ${f.year}: ${prosaicList(f.names)} went in.`
    case 'mission': return `Collection finished: ${f.name}.`
  }
}

/* ────────────────────────── the back of a card ────────────────────────── */

const RANK_WORD = ['', 'Leads', 'Second on', 'Third on']

/** The line on a base card, from what the facts support. */
export function baseNote(f: CardFacts, key: string): string {
  const out: string[] = []
  if (f.clubRank === 1) out.push('Leads the club in scoring.', 'Top of the club’s scoring list.')
  else if (f.clubRank === 2 || f.clubRank === 3) out.push(`${RANK_WORD[f.clubRank]!} the club in scoring.`)
  if (f.rookie && !f.where) out.push('First season in the league.', 'Rookie season.')
  if (f.career && !f.where) {
    const k = f.career.gp >= 1000 ? 1000 : f.career.gp >= 500 ? 500 : 0
    if (k) out.push(`Past ${k === 1000 ? '1,000' : '500'} career games.`)
  }
  if (f.pos === 'G' && f.line?.so && f.line.so >= 3) out.push(`${f.line.so} shutouts in ${f.line.gp} games.`)
  if (out.length > 0) return pick(out, key)
  if (f.where === 'prospect') return f.draft ? draftNote(f.draft) : 'Still with his junior or European club.'
  if (f.where === 'farm') return f.draft ? `On the farm. ${draftNote(f.draft)}` : 'On the farm, waiting on a call.'
  if (f.draft) return draftNote(f.draft)
  const what = f.pos === 'G' ? 'Goaltender' : f.pos === 'D' ? 'Defenceman' : f.pos === 'C' ? 'Centre' : 'Winger'
  return `${what}${f.age ? `, ${f.age}` : ''}${f.nat ? `, ${f.nat}` : ''}.`
}

/* ────────────────────────── the scouting line ────────────────────────── */

const ROLE_LINE: Partial<Record<string, string>> = {
  sniper: 'Shoots first', playmaker: 'Looks for the pass first', twoWay: 'Plays both ends', powerForward: 'Goes to the net', enforcer: 'Plays it heavy',
  offensiveD: 'Joins the rush', shutdownD: 'Takes the other side’s best line', stayAtHomeD: 'Stays home',
}
/** [what to say when it is a strength, what to say when it is the hole in his game] */
const SKATER_READS: ReadonlyArray<readonly [key: string, strong: string, weak: string]> = [
  ['wristShot', 'a wrist shot goalies do not see', 'the shot does not scare anyone'],
  ['slapShot', 'a heavy slap shot', ''],
  ['passing', 'a clean first pass', 'forces passes that are not there'],
  ['stickhandling', 'good hands in traffic', 'loses pucks in traffic'],
  ['speed', 'real speed', 'a step slow'],
  ['acceleration', 'quick off the mark', 'slow to get going'],
  ['strength', 'strong on the puck', 'gets pushed off pucks'],
  ['vision', 'sees the late man', ''],
  ['defensiveIQ', 'reads the play in his own end', 'gets lost in his own end'],
  ['checking', 'finishes his checks', 'stays out of the corners'],
  ['shotBlocking', 'gets in front of shots', ''],
  ['stickChecking', 'a good stick', ''],
  ['workRate', 'never takes a shift off', 'takes shifts off'],
  ['faceoffs', 'wins draws', ''],
]
const GOALIE_READS: ReadonlyArray<readonly [key: string, strong: string, weak: string]> = [
  ['reflexes', 'quick on the first shot', 'late on the first shot'],
  ['positioningG', 'always square to the puck', 'gets caught off his angle'],
  ['glove', 'a fast glove', 'shooters go glove side on him'],
  ['blocker', 'sound on the blocker side', 'shooters go blocker side on him'],
  ['reboundControl', 'leaves no rebounds', 'leaves rebounds in the slot'],
  ['recovery', 'gets back for the second shot', 'stays down after the first save'],
  ['puckHandlingG', 'plays the puck well', 'an adventure with the puck'],
]
const STRONG = 15, WEAK = 7

/**
 * One line from the club's own read of him (1–20, as the profile shows it): his two best traits and,
 * when there is one, the hole in his game. Nobody watched him enough = his role only, or nothing.
 */
export function scoutLine(f: { pos: string; role?: string; read?: (key: string) => number | undefined; key: string }): string | undefined {
  const reads = (f.pos === 'G' ? GOALIE_READS : SKATER_READS).filter(([k]) => k !== 'faceoffs' || f.pos === 'C')
    .map(([k, strong, weak], i) => ({ v: f.read?.(k), strong, weak, i }))
  const best = reads.filter((r) => r.v !== undefined && r.v >= STRONG).sort((a, b) => b.v! - a.v! || a.i - b.i).slice(0, 2)
  const worst = reads.filter((r) => r.weak && r.v !== undefined && r.v <= WEAK).sort((a, b) => a.v! - b.v! || a.i - b.i)[0]
  const cap = (t: string): string => t[0]!.toUpperCase() + t.slice(1)
  const role = f.role ? ROLE_LINE[f.role] : undefined
  const out: string[] = []
  if (best.length > 0) out.push(`${cap(best.map((b) => b.strong).join(', '))}.`)
  else if (role) out.push(`${role}.`)
  if (worst) out.push(`${cap(worst.weak)}.`)
  return out.length > 0 ? out.join(' ') : undefined
}

export function draftNote(d: { y: number; r: number; o: number; club?: string }): string {
  return `${d.y} draft, round ${d.r}, ${ordinalOf(d.o)} overall${d.club ? ` by the ${d.club}` : ''}.`
}

export function debutNote(a: { club: string; date: string; opp?: string }): string {
  return `First game in the league: ${a.date}, for the ${a.club}${a.opp ? ` against the ${a.opp}` : ''}.`
}

export function foilNote(a: { award: string; y: number; value?: string }): string {
  return `${a.award}, ${season(a.y)}.${a.value ? ` ${a.value}.` : ''}`
}

/** A series hero: his spring so far when the pack was printed. */
export function playoffNote(a: { y: number; gp: number; g: number; a: number; goalie?: { sv: number } }): string {
  const yr = `${a.y + 1} playoffs`
  if (a.goalie) return `${yr}: .${String(Math.min(999, a.goalie.sv)).padStart(3, '0')} in ${plural(a.gp, 'game')}.`
  return `${yr}: ${a.g} G, ${a.a} A in ${plural(a.gp, 'game')}.`
}

export function cupGoalNote(a: { cup: string; game: number; score: string; opp: string; date: string; overtime: boolean }): string {
  return `The goal that won the ${a.cup}${a.overtime ? ', in overtime' : ''}. Game ${a.game}, ${a.score} over the ${a.opp}, ${a.date}. One printed.`
}

export function legendNote(l: LegendCandidate): string {
  const bits: string[] = []
  if (l.number !== undefined) bits.push(`Number ${l.number} hangs from the rafters.`)
  // an imported Hall does not always know the year a man went in
  if (l.hall !== undefined) bits.push(l.hall > 0 ? `Hall of Fame, class of ${l.hall}.` : 'In the Hall of Fame.')
  if (bits.length === 0 && l.retiredYear !== undefined) bits.push(`His last season was ${season(l.retiredYear)}.`)
  return bits.join(' ') || (l.facts.team ? `From the ${possessive(l.facts.team)} record book.` : 'From the record book.')
}

export function signedNote(l: LegendCandidate): string { return `Signed. ${legendNote(l)}` }

/* ────────────────────────── mail ────────────────────────── */

export interface PackMailFacts {
  theme: PackTheme
  reason: string
  key: string
  /** specials inside worth naming? Never: the wrapper does not spoil what is in it. */
  waiting: number
}

const PACK_LINES: readonly string[] = [
  'It is sealed and on your desk.',
  'Five cards, still in the wrapper.',
  'It is in the binder, unopened.',
  'The wrapper is still on it.',
  'Open it when you have a minute.',
]

export function packMail(f: PackMailFacts): { headline: string; body: string } {
  const name = PACK_NAMES[f.theme]
  const head = pick([
    `${name} pack: one for the binder`,
    `A ${name} pack is on your desk`.replace(/^A ([AEIO])/, 'An $1'),
    `New pack: ${name}`,
  ], `h:${f.key}`)
  const more = f.waiting > 1 ? ` You have ${f.waiting} waiting.` : ''
  return { headline: head, body: `${f.reason} ${pick(PACK_LINES, `b:${f.key}`)}${more}` }
}

export interface SpikeFacts {
  name: string
  /** "2027 draft card" */
  card: string
  from: number
  to: number
  /** what he did, when the facts have it */
  award?: string
  line?: { gp: number; g: number; a: number }
  best: boolean
  key: string
}

export function spikeMail(f: SpikeFacts): { headline: string; body: string } {
  const v = (n: number): string => n.toLocaleString('en-US')
  const why = f.award
    ? `${f.award}: ${f.name}.`
    : f.line ? `${f.name} has ${f.line.g} goals and ${plural(f.line.a, 'assist')} in ${plural(f.line.gp, 'game')}.` : `${f.name} has moved up among the best in the league.`
  const move = pick([
    `Your ${f.card} was listed at ${v(f.from)}. It is ${v(f.to)} now.`,
    `The guide has your ${f.card} at ${v(f.to)}, up from ${v(f.from)}.`,
    `Book value on your ${f.card}: ${v(f.from)} then, ${v(f.to)} today.`,
  ], `m:${f.key}`)
  return {
    headline: pick([`${possessive(f.name)} card has jumped`, `Check your binder: ${f.name}`, `${f.name}, ${v(f.from)} to ${v(f.to)}`], `s:${f.key}`),
    body: `${why} ${move}${f.best ? ' It is the most valuable card you own.' : ''}`,
  }
}
