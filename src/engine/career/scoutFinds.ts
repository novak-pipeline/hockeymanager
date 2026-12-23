/**
 * SCOUT CREDIT FOR FINDS — who found each kid, who pushed him, who was down on
 * him, and how it turned out (docs/WORK-QUEUE.md A6; docs/SCOUTING-REALISM-DESIGN.md
 * §7.8 "the payoff story"; docs/MEETINGS-DESIGN.md "keep one scout, replace another").
 *
 * The career files three kinds of call per prospect, on our own scouts only:
 *  - FOUND: the first of our scouts to file a report on him (a Scouting Centre
 *    report on an undrafted kid);
 *  - PUSHED: on draft morning he had the kid well above the public book, or he
 *    argued for him in the pre-draft war room;
 *  - DOWN: on draft morning he had the kid well below the book, or argued
 *    against him in the war room.
 *
 * A call is judged only once the kid has had time: at 23, or once he has 150
 * games in the league. Before that it is "too early", never a guess. The
 * outcome is what the sim shows: league games, where he plays now, and whether
 * he has held a top-six / top-four / starter's slot on a real line chart.
 *
 * PURE. The career gathers the facts; this judges and writes the words.
 */
import { draftRounds } from '@engine/league/draftFormat'
import { possessive, theClub } from '@engine/story/prose'
import type { ScoutCreditCallView, ScoutCreditEntryView, ScoutCreditRowView, ScoutCreditView } from './views'

/** Judged once he is this old... */
export const JUDGE_AGE = 23
/** ...or has this many games in the league (made it, whatever his age). */
export const MADE_GP = 150
/** At 23 or older, this many games and still in the league (or retired) is a career. */
export const MADE_GP_LATE = 100
/** Under this many games at 23 and out of the league: he did not make it. */
export const BUST_GP = 40
/** The in-between man (a few dozen games) is settled here. */
export const FINAL_AGE = 26

/** Draft morning: how far above the book a scout must have a kid to have pushed him. */
export function isPush(his: number, book: number): boolean {
  return his <= 160 && book - his >= Math.max(12, Math.ceil(book * 0.25))
}
/** Draft morning: how far below the book a scout must have a kid (one the book has in its first three rounds) to have been down on him. */
export function isDown(his: number, book: number): boolean {
  return book <= 96 && his - book >= Math.max(12, Math.ceil(book * 0.5))
}
/** Per scout per class, the calls kept (the biggest gaps). */
export const PUSHES_KEPT = 6
export const DOWNS_KEPT = 4

/** The sim's facts on a kid, as the career reads them. */
export interface KidFacts {
  name: string
  age: number
  group: 'F' | 'D' | 'G'
  drafted: boolean
  draft?: { year: number; round: number; overall: number; club?: string }
  /** Past the age he can be drafted, and never was. */
  undraftedFinal: boolean
  /** League games, career (the farm and junior don't count). */
  nhlGp: number
  level: 'nhl' | 'farm' | 'amateur' | 'none' | 'retired'
  /** His club now, by name ("Boston", "Kitchener (OHL)"). */
  club?: string
  /** On a top-six line / top-four pair / the starter's crease on his club's chart now. */
  topNow: boolean
  /** Has been, at a season's end (latched). */
  topEver: boolean
}

export type KidVerdict = 'top' | 'regular' | 'bust' | 'open'

/** How the kid turned out, or 'open' while it is too early to say. */
export function judgeKid(k: KidFacts): KidVerdict {
  const retired = k.level === 'retired'
  const made = k.nhlGp >= MADE_GP || (k.age >= JUDGE_AGE && k.nhlGp >= MADE_GP_LATE && (k.level === 'nhl' || retired))
  if (made) return k.topEver || k.topNow ? 'top' : 'regular'
  if (!(k.age >= JUDGE_AGE || retired)) return 'open'
  if (retired || k.age >= FINAL_AGE) return 'bust'
  // 23 to 25: out of the league with a handful of games is a verdict; a man
  // still in the league, or with a real run of games, gets until 26.
  if (k.nhlGp < BUST_GP && k.level !== 'nhl') return 'bust'
  return 'open'
}

/* ────────────────────────── one scout's rows ────────────────────────── */

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const ord = (n: number): string => {
  const v = n % 100
  return `${n}${v >= 11 && v <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
}
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`
const monthOf = (iso: string | undefined, year: number): string => {
  const m = iso ? Number(iso.slice(5, 7)) : NaN
  return m >= 1 && m <= 12 ? `${MON[m - 1]} ${iso!.slice(0, 4)}` : String(year)
}

/** Words for a round: "the first", "the fifth". */
export function roundWord(r: number): string {
  return ['the first', 'the second', 'the third', 'the fourth', 'the fifth', 'the sixth', 'the seventh'][r - 1] ?? `round ${r}`
}

const TOP_WORDS: Record<KidFacts['group'], (club: string) => string> = {
  F: (c) => `plays in ${possessive(c)} top six`,
  D: (c) => `plays in ${possessive(c)} top four`,
  G: (c) => `${possessive(c)} starter`,
}

/** League games in words. */
export function gamesPhrase(gp: number): string {
  return gp === 0 ? 'no games in the league' : `${plural(gp, 'game', 'games')} in the league`
}

/** What became of him, in one line. */
export function nowLine(k: KidFacts, v: KidVerdict): string {
  const games = k.nhlGp === 0
    ? (v === 'open' ? 'No games in the league yet' : 'Never played in the league')
    : gamesPhrase(k.nhlGp).replace(/^./, (c) => c.toUpperCase())
  let where = ''
  switch (k.level) {
    case 'retired': where = 'retired'; break
    case 'nhl': where = k.club ? (k.topNow ? TOP_WORDS[k.group](k.club) : `on ${possessive(k.club)} roster`) : 'in the league'; break
    case 'farm': where = k.club ? `in the minors with ${k.club}, ${k.age}` : `in the minors, ${k.age}`; break
    case 'amateur': where = k.club ? `still with ${k.club}, ${k.age}` : `still in junior, ${k.age}`; break
    case 'none': where = `no club, ${k.age}`; break
  }
  return where ? `${games}; ${where}` : games
}

/** What became of him, as somebody would say it. `us` is our club's name. */
export function nowSentence(k: KidFacts, v: KidVerdict, us: string): string {
  const ours = k.club === us
  const gp = plural(k.nhlGp, 'game', 'games')
  const club = k.club ? theClub(k.club) : ''
  if (v === 'top' || v === 'regular') {
    if (k.level === 'retired') return `He retired with ${gp} in the league.`
    const has = `He has ${gp} in the league now`
    if (k.level !== 'nhl' || !k.club) return k.level === 'farm' ? `${has}, though he's in the minors at the moment.` : `${has}.`
    if (!k.topNow) return ours ? `${has}, and he's on our roster.` : `${has}, with ${club}.`
    const spot = k.group === 'G' ? (ours ? `he's our starter` : `he's ${possessive(club)} starter`)
      : `he plays in ${ours ? 'our' : possessive(club)} ${k.group === 'D' ? 'top four' : 'top six'}`
    return `${has}, and ${spot}.`
  }
  const where = k.level === 'farm' ? `He's ${k.age} and still in the minors.`
    : k.level === 'amateur' && k.club ? `He's ${k.age} and with ${club}.`
      : k.level === 'retired' ? `He has retired.` : k.level === 'nhl' && k.club ? (ours ? `He's on our roster.` : `He's on ${possessive(club)} roster.`) : `He's ${k.age} and doesn't have a club.`
  if (v === 'open') return k.nhlGp === 0 ? `No games in the league yet.` : `${gp} in the league so far.`
  return `${k.nhlGp === 0 ? 'He never played in the league.' : `He played ${gp} in the league and didn't stick.`} ${where}`
}

/** Where he went in the draft, in one line. */
export function draftLineOf(k: KidFacts): string {
  if (k.drafted && k.draft) return `${k.draft.year}, round ${k.draft.round} (${ord(k.draft.overall)})${k.draft.club ? `, ${k.draft.club}` : ''}`
  return k.undraftedFinal ? 'Went undrafted' : 'Not drafted yet'
}

const VERDICT_LABEL: Record<ScoutCreditRowView['verdict'], string> = {
  topFind: 'Top find',
  find: 'Find',
  miss: 'Miss',
  wrongDown: 'Made it anyway',
  rightDown: 'Right to pass',
  faded: "Didn't make it",
  pending: 'Too early',
}

const VERDICT_ORDER: Record<ScoutCreditRowView['verdict'], number> = {
  topFind: 0, find: 1, wrongDown: 2, miss: 3, rightDown: 4, faded: 5, pending: 6,
}

/** His part in one kid's story, from the entry. Null when he had no part. */
function partOf(e: ScoutCreditEntryView, scoutId: string): { found?: ScoutCreditCallView; pushed?: ScoutCreditCallView; down?: ScoutCreditCallView } | null {
  const found = e.found?.scoutId === scoutId ? e.found : undefined
  const pushed = (e.pushed ?? []).filter((c) => c.scoutId === scoutId).sort((a, b) => b.year - a.year)[0]
  const down = (e.down ?? []).filter((c) => c.scoutId === scoutId).sort((a, b) => b.year - a.year)[0]
  if (!found && !pushed && !down) return null
  // A man both up and down on one kid (two different years): the later call stands.
  if (pushed && down) return down.year > pushed.year ? { ...(found ? { found } : {}), down } : { ...(found ? { found } : {}), pushed }
  return { ...(found ? { found } : {}), ...(pushed ? { pushed } : {}), ...(down ? { down } : {}) }
}

function boardWords(c: ScoutCreditCallView, side: 'for' | 'against'): string {
  const board = c.book !== undefined
    ? c.rank !== undefined && c.rank <= 32 * draftRounds()
      ? `Had him ${ord(c.rank)}, the book ${ord(c.book)} (${c.year})`
      : `Left him off his board, the book had him ${ord(c.book)} (${c.year})`
    : ''
  const room = c.warRoom ? `argued ${side === 'for' ? 'for' : 'against'} him in the ${c.year} war room` : ''
  if (board && room) return `${board}; ${room}`
  return board || room.replace(/^./, (x) => x.toUpperCase())
}

/** One scout's row on one kid. Null when he had no part in it. */
export function creditRow(e: ScoutCreditEntryView, scoutId: string, k: KidFacts): ScoutCreditRowView | null {
  const p = partOf(e, scoutId)
  if (!p) return null
  const v = judgeKid(k)
  const made = v === 'top' || v === 'regular'
  const soldHard = !!p.pushed || p.found?.grade === 'A+' || p.found?.grade === 'A'
  const verdict: ScoutCreditRowView['verdict'] = v === 'open'
    ? 'pending'
    : p.down
      ? (made ? 'wrongDown' : 'rightDown')
      : made
        ? (v === 'top' ? 'topFind' : 'find')
        : (soldHard ? 'miss' : 'faded')
  const lines: string[] = []
  if (p.found) lines.push(`Found him, ${monthOf(p.found.date, p.found.year)}${p.found.grade ? ` (graded ${p.found.grade})` : ''}`)
  if (p.pushed) lines.push(boardWords(p.pushed, 'for'))
  if (p.down) lines.push(boardWords(p.down, 'against'))
  return {
    playerId: e.playerId,
    name: k.name,
    part: p.found ? 'found' : p.pushed ? 'pushed' : 'down',
    partLine: lines.filter(Boolean).join('; '),
    draftLine: draftLineOf(k),
    nowLine: nowLine(k, v),
    verdict,
    verdictLabel: VERDICT_LABEL[verdict],
  }
}

/** The draft class a kid counts against: the year he went, else the year of the call. */
function classYear(e: ScoutCreditEntryView, scoutId: string, k: KidFacts | undefined): number | undefined {
  if (k?.draft) return k.draft.year
  const p = partOf(e, scoutId)
  return p?.pushed?.year ?? p?.down?.year ?? (p?.found ? p.found.year + 1 : undefined)
}

/** A scout's whole record on finds. `extraDrafts` = draft years he had a board on file. */
export function scoutCredit(
  scoutId: string,
  entries: readonly ScoutCreditEntryView[],
  factsOf: (playerId: string) => KidFacts | undefined,
  extraDrafts: readonly number[] = [],
  maxRows = 40,
): ScoutCreditView {
  const rows: ScoutCreditRowView[] = []
  const years = new Set<number>(extraDrafts)
  for (const e of entries) {
    if (!partOf(e, scoutId)) continue
    const k = factsOf(e.playerId)
    const y = classYear(e, scoutId, k)
    if (y !== undefined && (k?.drafted || k?.undraftedFinal)) years.add(y)
    if (!k) continue
    const r = creditRow(e, scoutId, k)
    if (r) rows.push(r)
  }
  const count = (v: ScoutCreditRowView['verdict']): number => rows.filter((r) => r.verdict === v).length
  const finds = count('find') + count('topFind')
  const misses = count('miss')
  const wrongDown = count('wrongDown')
  const pending = count('pending')
  const judged = rows.length - pending
  rows.sort((a, b) => VERDICT_ORDER[a.verdict] - VERDICT_ORDER[b.verdict] || (a.name < b.name ? -1 : 1))
  return {
    line: recordLine({ finds, misses, wrongDown, pending, judged, drafts: years.size, topFinds: count('topFind') }),
    finds, misses, wrongDown, pending, drafts: years.size,
    rows: rows.slice(0, maxRows),
  }
}

/** The one-line record: "3 finds, 1 miss in 4 drafts." */
export function recordLine(r: { finds: number; misses: number; wrongDown: number; pending: number; judged: number; drafts: number; topFinds: number }): string {
  if (r.judged === 0) {
    if (r.pending === 0) return 'No finds on file yet.'
    return `Nothing judged yet: ${plural(r.pending, 'kid', 'kids')} on file. A call is judged when the kid turns 23 or reaches 150 games.`
  }
  const head = `${plural(r.finds, 'find', 'finds')}, ${plural(r.misses, 'miss', 'misses')}${r.drafts > 0 ? ` in ${plural(r.drafts, 'draft', 'drafts')}` : ''}.`
  const tail: string[] = []
  if (r.topFinds > 0) tail.push(r.topFinds === r.finds ? (r.finds === 1 ? 'He became a top player.' : 'All of them top players.') : `${r.topFinds} of them top players.`)
  if (r.wrongDown > 0) tail.push(`Down on ${plural(r.wrongDown, 'kid', 'kids')} who made it anyway.`)
  if (r.pending > 0) tail.push(`${r.pending} still too early.`)
  return [head, ...tail].join(' ')
}

/* ────────────────────────── the war room's fact ────────────────────────── */

/** A scout's past call, as the war room throws it back. Only judged calls. */
export interface WarRoomRecord {
  /** "3 finds, 1 miss in 4 drafts." */
  line: string
  /** His best call that came good. */
  /** how: found = he filed on him first; pushed = he had him well above the
   *  book on draft morning; argued = he argued for him in the war room only. */
  hit?: { other: string; how: 'found' | 'pushed' | 'argued'; round?: number; stat: string }
  /** His push that did not. `stat` is a verb phrase ("never played a game in the league"). */
  miss?: { other: string; stat: string }
}

/** The war room's view of one scout's record. Null when nothing is judged. */
export function warRoomRecord(credit: ScoutCreditView, entries: readonly ScoutCreditEntryView[], scoutId: string, factsOf: (playerId: string) => KidFacts | undefined): WarRoomRecord | null {
  const judged = credit.rows.filter((r) => r.verdict !== 'pending')
  if (judged.length === 0) return null
  const entryOf = new Map(entries.map((e) => [e.playerId, e] as const))
  const score = (r: ScoutCreditRowView): number => {
    const k = factsOf(r.playerId)
    // The later he went, the better the find: a fifth-rounder is the story.
    return (r.verdict === 'topFind' ? 400 : 0) + (k?.nhlGp ?? 0) + (k?.draft?.overall ?? 120)
  }
  const hitRow = judged.filter((r) => r.verdict === 'topFind' || r.verdict === 'find').sort((a, b) => score(b) - score(a) || (a.playerId < b.playerId ? -1 : 1))[0]
  // The miss that hurt most: the earliest pick.
  const missRow = judged.filter((r) => r.verdict === 'miss')
    .sort((a, b) => (factsOf(a.playerId)?.draft?.overall ?? 999) - (factsOf(b.playerId)?.draft?.overall ?? 999) || (a.playerId < b.playerId ? -1 : 1))[0]
  const out: WarRoomRecord = { line: credit.line }
  if (hitRow) {
    const k = factsOf(hitRow.playerId)
    const e = entryOf.get(hitRow.playerId)
    if (k) {
      const onBoard = (e?.pushed ?? []).some((c) => c.scoutId === scoutId && c.book !== undefined)
      const how = e?.found?.scoutId === scoutId ? 'found' : onBoard ? 'pushed' : 'argued'
      out.hit = {
        other: k.name, how,
        ...(how === 'found' && k.draft && k.draft.round >= 2 ? { round: k.draft.round } : {}),
        stat: k.topNow && k.club && k.level === 'nhl'
          ? `${gamesPhrase(k.nhlGp)}, and he ${k.group === 'G' ? `is ${possessive(k.club)} starter` : TOP_WORDS[k.group](k.club)}`
          : gamesPhrase(k.nhlGp),
      }
    }
  }
  if (missRow) {
    const k = factsOf(missRow.playerId)
    // A verb phrase: the line reads "He never played a game in the league."
    if (k) out.miss = { other: k.name, stat: k.nhlGp === 0 ? 'never played a game in the league' : `played ${gamesPhrase(k.nhlGp)} and never stuck` }
  }
  return out
}

/* ────────────────────────── the ledger ────────────────────────── */

/** Add a call to an entry, once per scout per side per year. */
export function addCall(e: ScoutCreditEntryView, side: 'pushed' | 'down', c: ScoutCreditCallView): void {
  const list = e[side] ?? []
  const had = list.find((x) => x.scoutId === c.scoutId && x.year === c.year)
  if (had) {
    if (c.rank !== undefined) had.rank = c.rank
    if (c.book !== undefined) had.book = c.book
    if (c.warRoom) had.warRoom = true
  } else list.push(c)
  e[side] = list
}
