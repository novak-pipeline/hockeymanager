/**
 * The Hall: eligibility, a late-June committee vote, a November induction.
 *
 * It runs on the real cadence. A man waits three years after he retires, the
 * selection committee meets in late June and names a class of at most four
 * players and two builders, and the class goes in on induction weekend in
 * November. Between the vote and the ceremony he is elected, not enshrined.
 *
 * Worth is a position-fair score, not a points line: forwards, defencemen and
 * goalies are each read against their own numbers, then peak, major awards,
 * Cups and records. Clearing the bar does not get a man in on its own. The class
 * limit can leave him waiting, and every year on the ballot helps him, so a
 * borderline case can go in late.
 *
 * Pure and JSON-safe: no wall clock, no RNG. The committee's yearly mood is a
 * stable hash of the man, the year and the save seed. The state rides inside
 * RecordsState as an optional additive field; `ensureHall` rebuilds it from an
 * old save's `hallOfFame` flags.
 */
import type { ContentVariant } from './contentEngine'
import { renderTemplate } from './contentEngine'
import { pickStable, prosaicList } from './prose'
import { seasonLabel } from '@engine/shared/seasonLabel'
import type { AwardRecord, LegendRecord, NewsSeed, RecordsState } from './records'

/* ────────────────────────── rules ────────────────────────── */

/** Years out of the game before a player can be considered. */
export const HALL_WAIT_SEASONS = 3
/** Most players the committee can name in one class. */
export const HALL_MAX_PLAYERS = 4
/** Most builders in one class, a separate and smaller category. */
export const HALL_MAX_BUILDERS = 2
/** The score the committee needs to see, wait credit and mood included. */
export const HALL_BAR = 58
/** Below this nobody on the committee puts his name forward at all. */
export const HALL_BALLOT_FLOOR = 46
/** Each year on the ballot adds this, up to the cap. */
const WAIT_CREDIT_PER_YEAR = 1.5
const WAIT_CREDIT_CAP = 11
/** The committee's mood swings a man this far either way in a given year. */
const MOOD_SWING = 2.5
/** Builders: seasons in the chair and Cups won there. */
export const BUILDER_BAR = 55
export const BUILDER_PER_SEASON = 3
export const BUILDER_PER_CUP = 12

/* ────────────────────────── types ────────────────────────── */

export type HallCategory = 'player' | 'builder' | 'official'

/** A plaque on the wall. */
export interface HallMember {
  id: string
  name: string
  category: HallCategory
  /** Calendar year of the class. */
  classYear: number
  /** A live player record, when the save has one. */
  playerId?: string
  position?: string
  /** "1,204 GP, 1,102 PTS". Absent for pre-save members the save never saw play. */
  line?: string
  /** Years on the ballot before he got in (0 = first year of eligibility). */
  yearsOnBallot?: number
  /** He came with the league's history rather than through a vote in this save. */
  preSave?: true
  /** The night he went in. */
  inductedISO?: string
}

export interface HallClassEntry {
  id: string
  name: string
  category: 'player' | 'builder'
  playerId?: string
  position?: string
  line: string
  yearsOnBallot: number
  /** Builders: what he did. */
  builderKind?: 'coach' | 'gm'
  club?: string
}

export interface HallClass {
  /** Calendar year of the vote and of the class. */
  year: number
  voteISO: string
  inductionISO: string
  entries: HallClassEntry[]
  /** Names the committee left waiting that year, best first. */
  leftWaiting: string[]
  inducted: boolean
}

/** A long-serving man behind a bench or in a GM's chair. */
export interface HallBuilder {
  id: string
  name: string
  kind: 'coach' | 'gm'
  club: string
  seasons: number
  cups: number
  /** Last season in the job; absent while he is still in it. */
  lastYear?: number
  /** Every club he ran, in order, when more than one (the plaque names them all). */
  clubs?: string[]
}

export interface HallState {
  members: HallMember[]
  classes: HallClass[]
  /** Coaches and GMs who have left a long tenure. Sitting men are read live. */
  builders: HallBuilder[]
}

/** The real Hall of a mod database. Names live only in the mod's own data. */
export interface ImportedHallMember {
  name: string
  year: number
  category: HallCategory
  position?: string
}

/** What the committee reads on one player. */
export interface HallCandidate {
  id: string
  name: string
  position: string
  retiredYear: number
  careerGames: number
  careerGoals: number
  careerPoints: number
  careerWins: number
  careerShutouts: number
  /** Best single season. */
  peakPoints: number
  peakWins: number
  cups: number
  awards: string[]
  recordsHeld: string[]
}

export interface HallBallotEntry {
  candidate: HallCandidate
  score: number
  /** Score with wait credit and the year's mood: what the committee votes on. */
  standing: number
  yearsOnBallot: number
  eligibleYear: number
}

/* ────────────────────────── dates ────────────────────────── */

/** The calendar year a man retiring after season `retiredYear` first comes up.
 *  A man who finishes in the spring of 2027 waits three years, to June 2030. */
export function hallEligibleYear(retiredYear: number): number {
  return retiredYear + 1 + HALL_WAIT_SEASONS
}

/** Induction night: the second Monday of November, the end of the weekend. */
export function hallInductionISO(year: number): string {
  const first = new Date(Date.UTC(year, 10, 1)).getUTCDay()
  const firstMonday = 1 + ((8 - first) % 7)
  return `${year}-11-${String(firstMonday + 7).padStart(2, '0')}`
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "June 28" from an ISO date. */
export function hallDateWords(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${MONTHS[Number(m) - 1] ?? ''} ${Number(d)}`
}

/* ────────────────────────── worth ────────────────────────── */

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x))

/**
 * A man's Hall case on one scale, whatever his position. ~58 is the door. A
 * 1,000-point forward with a Cup, a 700-point defenceman with a best-defenceman
 * award and a 450-win goalie land near it; a two-time MVP clears it on any line.
 */
export function hallScore(c: HallCandidate): number {
  const count = (name: string): number => c.awards.filter((a) => a === name).length
  const mvps = count('Most Valuable Player')
  let s: number
  if (c.position === 'G') {
    s = Math.min(72, (c.careerWins / 450) * 55) + Math.min(8, c.careerShutouts / 10)
    s += clamp01((c.peakWins - 34) / 12) * 6
    s += Math.min(36, count('Best Goaltender') * 12) + mvps * 14
    s += Math.min(16, c.cups * 4)
  } else if (c.position === 'D') {
    s = Math.min(75, (c.careerPoints / 1000) * 58)
    s += clamp01((c.peakPoints - 45) / 35) * 12
    s += Math.min(36, count('Best Defenseman') * 12) + mvps * 14
    s += Math.min(14, c.cups * 3.5)
  } else {
    s = Math.min(80, (c.careerPoints / 1400) * 60) + Math.min(12, (c.careerGoals / 500) * 8)
    s += clamp01((c.peakPoints - 85) / 45) * 12
    s += mvps * 12 + count('Art Ross Trophy') * 5 + count('Top Goal Scorer') * 3 + count('Best Playmaker') * 2
    s += Math.min(14, c.cups * 3.5)
  }
  if (c.position !== 'G') s += c.careerGames >= 1300 ? 4 : c.careerGames >= 1000 ? 2 : 0
  s += count('Playoff MVP') * 5
  s += Math.min(12, c.recordsHeld.length * 8)
  return s
}

/** The records that are his outright. */
function recordsHeldBy(state: RecordsState, id: string): string[] {
  const held: string[] = []
  // An imported career board knows what men did for one club, so its leader is nobody's all-time leader.
  const all = state.careerScope !== 'club'
  if (all && state.career.points[0]?.playerId === id) held.push('the all-time points record')
  if (all && state.career.goals[0]?.playerId === id) held.push('the all-time goals record')
  const ssp = state.singleSeason.points[0]
  if (ssp?.playerId === id) held.push(`the single-season points record (${ssp.value})`)
  const ssg = state.singleSeason.goals[0]
  if (ssg?.playerId === id) held.push(`the single-season goals record (${ssg.value})`)
  return held
}

export function hallCandidateOf(state: RecordsState, legend: LegendRecord): HallCandidate {
  const won = state.awards.filter((a) => a.playerId === legend.playerId && a.scope === undefined)
  const inSaveCups = won.filter((a) => a.award === 'Stanley Cup').length
  return {
    id: legend.playerId,
    name: legend.name,
    position: legend.position ?? 'F',
    retiredYear: legend.retiredYear,
    careerGames: legend.careerGames,
    careerGoals: legend.careerGoals,
    careerPoints: legend.careerPoints,
    careerWins: legend.careerWins ?? 0,
    careerShutouts: legend.careerShutouts ?? 0,
    peakPoints: legend.peakPoints ?? 0,
    peakWins: legend.peakWins ?? 0,
    cups: inSaveCups + (legend.importedCups ?? 0),
    awards: won.map((a) => a.award),
    recordsHeld: recordsHeldBy(state, legend.playerId),
  }
}

/** The committee's mood on one man in one year: stable, inside ±MOOD_SWING. */
function committeeMood(id: string, voteYear: number, seed: number): number {
  let h = 2166136261 ^ seed
  const key = `${id}|${voteYear}`
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619)
  return (((h >>> 0) % 2001) / 1000 - 1) * MOOD_SWING
}

/** Everyone the committee can name this year, the strongest case first. */
export function hallBallot(state: RecordsState, voteYear: number, seed: number): HallBallotEntry[] {
  const out: HallBallotEntry[] = []
  for (const legend of state.retiredLegends) {
    if (legend.hallOfFame || legend.hallIneligible) continue
    if (voteYear < hallEligibleYear(legend.retiredYear)) continue
    if (state.hall?.classes.some((c) => !c.inducted && c.entries.some((e) => e.id === legend.playerId))) continue
    const candidate = hallCandidateOf(state, legend)
    const score = hallScore(candidate)
    if (score < HALL_BALLOT_FLOOR) continue
    const eligibleYear = hallEligibleYear(legend.retiredYear)
    const yearsOnBallot = voteYear - eligibleYear
    const standing = score + Math.min(WAIT_CREDIT_CAP, yearsOnBallot * WAIT_CREDIT_PER_YEAR) + committeeMood(legend.playerId, voteYear, seed)
    out.push({ candidate, score, standing, yearsOnBallot, eligibleYear })
  }
  return out.sort((a, b) => b.standing - a.standing || a.candidate.id.localeCompare(b.candidate.id))
}

export function builderScore(b: HallBuilder): number {
  return b.seasons * BUILDER_PER_SEASON + b.cups * BUILDER_PER_CUP
}

/* ────────────────────────── the line on a plaque ────────────────────────── */

export function hallLine(c: Pick<HallCandidate, 'position' | 'careerGames' | 'careerGoals' | 'careerPoints' | 'careerWins' | 'careerShutouts'>): string {
  const n = (x: number): string => x.toLocaleString('en-US')
  return c.position === 'G'
    ? `${n(c.careerGames)} GP, ${n(c.careerWins)} W, ${n(c.careerShutouts)} SO`
    : `${n(c.careerGames)} GP, ${n(c.careerGoals)} G, ${n(c.careerPoints)} PTS`
}

function builderLine(b: HallBuilder): string {
  const job = b.kind === 'coach' ? 'head coach' : 'general manager'
  const cups = b.cups === 0 ? '' : b.cups === 1 ? ', one Cup' : `, ${b.cups} Cups`
  const where = b.clubs && b.clubs.length > 1 ? prosaicList(b.clubs.map((c) => `the ${c}`)) : `the ${b.club}`
  return `${b.seasons} seasons as ${job} of ${where}${cups}`
}

function honoursSentence(state: RecordsState, id: string): string {
  const byAward = new Map<string, number[]>()
  for (const a of state.awards as AwardRecord[]) {
    if (a.playerId !== id || a.scope !== undefined) continue
    byAward.set(a.award, [...(byAward.get(a.award) ?? []), a.year])
  }
  if (byAward.size === 0) return ''
  const parts = [...byAward.entries()].map(([award, years]) => `${award} (${[...years].sort((x, y) => x - y).join(', ')})`)
  return ` Honours: ${parts.join(', ')}.`
}

/* ────────────────────────── the pools ────────────────────────── */

const VOTE_HEAD_POOL: ContentVariant[] = [
  { id: 'hall.vote.solo.a', conditions: { size: 'solo' }, text: `{lead} elected to the Hall` },
  { id: 'hall.vote.solo.b', conditions: { size: 'solo' }, text: `The Hall calls {lead}` },
  { id: 'hall.vote.solo.c', conditions: { size: 'solo' }, text: `{lead} is the Hall's class of {year}` },
  { id: 'hall.vote.solo.d', conditions: { size: 'solo' }, text: `One name from the selection committee: {lead}` },
  { id: 'hall.vote.solo.e', conditions: { size: 'solo' }, text: `Selection committee sends {lead} to the Hall` },
  { id: 'hall.vote.group.a', conditions: { size: 'group' }, text: `{lead} leads the Hall's class of {year}` },
  { id: 'hall.vote.group.b', conditions: { size: 'group' }, text: `Hall class of {year}: {list}` },
  { id: 'hall.vote.group.c', conditions: { size: 'group' }, text: `{lead} heads a class of {count} into the Hall` },
  { id: 'hall.vote.group.d', conditions: { size: 'group' }, text: `{lead} among {count} elected to the Hall` },
  { id: 'hall.vote.group.e', conditions: { size: 'group' }, text: `Selection committee names {count} for the Hall, {lead} first` },
  { id: 'hall.vote.none.a', conditions: { size: 'none' }, text: `No class for the Hall in {year}` },
  { id: 'hall.vote.none.b', conditions: { size: 'none' }, text: `Selection committee elects nobody in {year}` },
  { id: 'hall.vote.none.c', conditions: { size: 'none' }, text: `The Hall's door stays shut in {year}` },
  { id: 'hall.vote.none.d', conditions: { size: 'none' }, text: `The selection committee passes on {year}` },
  { id: 'hall.vote.none.e', conditions: { size: 'none' }, text: `Nobody clears the committee for the {year} Hall class` },
]

const INDUCT_HEAD_POOL: ContentVariant[] = [
  { id: 'hall.in.a', conditions: {}, text: `{name} goes into the Hall` },
  { id: 'hall.in.b', conditions: {}, text: `{name} takes his place in the Hall` },
  { id: 'hall.in.c', conditions: {}, text: `Induction night: {name}` },
  { id: 'hall.in.d', conditions: {}, text: `{name} is enshrined, class of {year}` },
  { id: 'hall.in.e', conditions: {}, text: `{name} gets his plaque` },
  { id: 'hall.in.f', conditions: {}, text: `Class of {year}: {name} is in the Hall` },
]

/** The GM's own mail when one of his men is elected or goes in. */
const TIE_POOL: ContentVariant[] = [
  { id: 'hall.tie.vote.a', conditions: { beat: 'vote' }, text: `{name} is going into the Hall` },
  { id: 'hall.tie.vote.b', conditions: { beat: 'vote' }, text: `The committee picked {name}` },
  { id: 'hall.tie.vote.c', conditions: { beat: 'vote' }, text: `{name} made the class of {year}` },
  { id: 'hall.tie.vote.d', conditions: { beat: 'vote' }, text: `One of ours in the {year} class: {name}` },
  { id: 'hall.tie.vote.e', conditions: { beat: 'vote' }, text: `{name} got the call from the Hall` },
  { id: 'hall.tie.in.a', conditions: { beat: 'induction' }, text: `{name} went in tonight` },
  { id: 'hall.tie.in.b', conditions: { beat: 'induction' }, text: `{name} has his plaque` },
  { id: 'hall.tie.in.c', conditions: { beat: 'induction' }, text: `One of ours went into the Hall: {name}` },
  { id: 'hall.tie.in.d', conditions: { beat: 'induction' }, text: `Induction night for {name}` },
  { id: 'hall.tie.in.e', conditions: { beat: 'induction' }, text: `{name} is in the Hall` },
]

/* ────────────────────────── the vote ────────────────────────── */

export function emptyHall(): HallState {
  return { members: [], classes: [], builders: [] }
}

/**
 * The record book's Hall, built once. An old save has only `hallOfFame` flags
 * on its legends: those men keep their place, with the class year the old rule
 * gave them. Idempotent; a state already carrying `hall` is left alone.
 */
export function ensureHall(state: RecordsState): HallState {
  if (state.hall) return state.hall
  const hall = emptyHall()
  for (const l of state.retiredLegends) {
    if (!l.hallOfFame) continue
    hall.members.push({
      id: l.playerId,
      name: l.name,
      category: 'player',
      classYear: hallEligibleYear(l.retiredYear),
      playerId: l.playerId,
      ...(l.position !== undefined ? { position: l.position } : {}),
      line: hallLine({
        position: l.position ?? 'F',
        careerGames: l.careerGames,
        careerGoals: l.careerGoals,
        careerPoints: l.careerPoints,
        careerWins: l.careerWins ?? 0,
        careerShutouts: l.careerShutouts ?? 0,
      }),
    })
  }
  state.hall = hall
  return hall
}

/**
 * Older saves with an imported record book filled their Hall from its career-points board: men "of the class of
 * 1904" (the book has no year for a career mark), some with no games, some still playing. A man the save knows is
 * nobody's placeholder: he goes back to his own career and the committee. The others were great players once, so
 * they stay, under no year and with no more than the book really says.
 */
export function healPlaceholderHall(state: RecordsState, known: ReadonlySet<string>): void {
  const made = (id: string): boolean => id.startsWith('hist-legend-')
  state.retiredLegends = state.retiredLegends.filter((l) => !(made(l.playerId) && known.has(l.name)))
  for (const l of state.retiredLegends) if (made(l.playerId)) l.hallIneligible = true
  if (!state.hall) return
  state.hall.members = state.hall.members.filter((m) => !(made(m.id) && known.has(m.name)))
  for (const m of state.hall.members) {
    if (!made(m.id) || m.classYear >= FIRST_CLASS_YEAR) continue
    m.classYear = 0
    m.preSave = true
    const points = state.retiredLegends.find((l) => l.playerId === m.id)?.careerPoints
    if (points) m.line = `${points.toLocaleString('en-US')} points for one club`
    else delete m.line
  }
}

/** No hockey hall of fame named a class before this; an earlier year is a year nobody knew. */
const FIRST_CLASS_YEAR = 1940

/** The mod's real Hall, as members of the league's past. Each shows by name and
 *  year whether or not the database has a record of the man. */
export function hallFromImport(list: ImportedHallMember[]): HallState {
  const hall = emptyHall()
  for (const m of list) {
    const slug = m.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    hall.members.push({
      id: `hall-${m.category}-${m.year}-${slug}`,
      name: m.name,
      category: m.category,
      classYear: m.year,
      ...(m.position !== undefined ? { position: m.position } : {}),
      preSave: true,
    })
  }
  return hall
}

export interface HallVoteArgs {
  voteYear: number
  voteISO: string
  inductionISO: string
  /** Sitting and departed coaches and GMs the committee can read. */
  builders: HallBuilder[]
  seed: number
}

export interface HallVoteResult {
  cls: HallClass | null
  seeds: NewsSeed[]
}

/**
 * The committee meets. Holds at most one vote per year. No ballot at all (the
 * early years of a save, with nobody yet through the wait) makes no news.
 */
export function holdHallVote(state: RecordsState, args: HallVoteArgs): HallVoteResult {
  const hall = ensureHall(state)
  if (hall.classes.some((c) => c.year === args.voteYear)) return { cls: null, seeds: [] }
  const { voteYear, voteISO, inductionISO } = args

  const ballot = hallBallot(state, voteYear, args.seed)
  const electable = ballot.filter((b) => b.standing >= HALL_BAR)
  const elected = electable.slice(0, HALL_MAX_PLAYERS)
  const entries: HallClassEntry[] = elected.map((b) => ({
    id: b.candidate.id,
    name: b.candidate.name,
    category: 'player',
    playerId: b.candidate.id,
    position: b.candidate.position,
    line: hallLine(b.candidate),
    yearsOnBallot: b.yearsOnBallot,
  }))

  const memberNames = new Set(hall.members.map((m) => m.name))
  const named = new Set(hall.classes.flatMap((c) => c.entries.map((e) => e.name)))
  const builders = args.builders
    .filter((b) => !memberNames.has(b.name) && !named.has(b.name) && builderScore(b) >= BUILDER_BAR)
    .sort((a, b) => builderScore(b) - builderScore(a) || a.id.localeCompare(b.id))
    .slice(0, HALL_MAX_BUILDERS)
  for (const b of builders) {
    entries.push({
      id: b.id, name: b.name, category: 'builder', line: builderLine(b), yearsOnBallot: 0,
      builderKind: b.kind, club: b.club,
    })
  }

  if (ballot.length === 0 && entries.length === 0) return { cls: null, seeds: [] }

  const inClass = new Set(entries.map((e) => e.id))
  const leftWaiting = ballot.filter((b) => !inClass.has(b.candidate.id)).slice(0, 5).map((b) => b.candidate.name)
  const cls: HallClass = { year: voteYear, voteISO, inductionISO, entries, leftWaiting, inducted: entries.length === 0 }
  hall.classes.push(cls)
  return { cls, seeds: [voteNews(cls)] }
}

function voteNews(cls: HallClass): NewsSeed {
  const { entries, year } = cls
  const size = entries.length === 0 ? 'none' : entries.length === 1 ? 'solo' : 'group'
  const lead = entries[0]?.name ?? ''
  const head = pickStable(VOTE_HEAD_POOL, { size }, `hallvote|${year}`)
  const slots = { lead, year: String(year), count: String(entries.length), list: prosaicList(entries.map((e) => e.name)) }
  const date = hallDateWords(cls.voteISO)
  const waiting = cls.leftWaiting.length > 0 ? ` ${prosaicList(cls.leftWaiting.slice(0, 3))} ${cls.leftWaiting.length === 1 ? 'stays' : 'stay'} on the ballot.` : ''
  if (entries.length === 0) {
    return {
      category: 'award',
      headline: head ? renderTemplate(head.text, slots) : `No Hall class in ${year}`,
      body: `The selection committee met on ${date} and nobody on the ballot reached the votes needed.${waiting}`,
    }
  }
  const named = entries.map((e) => `${e.name} (${e.line})`)
  const firsts = entries.filter((e) => e.category === 'player' && e.yearsOnBallot === 0).map((e) => e.name)
  const lates = entries.filter((e) => e.yearsOnBallot > 0)
  const firstLine = firsts.length === 0 ? ''
    : firsts.length === 1 ? ` ${firsts[0]} goes in on his first year of eligibility.`
      : ` ${prosaicList(firsts)} go in on their first year of eligibility.`
  const lateLine = lates.map((e) => ` ${e.name} waited ${e.yearsOnBallot} year${e.yearsOnBallot === 1 ? '' : 's'} on the ballot.`).join('')
  return {
    category: 'award',
    headline: head ? renderTemplate(head.text, slots) : `Hall class of ${year}: ${slots.list}`,
    body: `The selection committee met on ${date} and elected ${prosaicList(named)}.${firstLine}${lateLine}${waiting} ` +
      `Induction weekend is in November, with the ceremony on ${hallDateWords(cls.inductionISO)}.`,
    ...(entries[0]?.playerId !== undefined ? { playerId: entries[0].playerId } : {}),
  }
}

/* ────────────────────────── induction ────────────────────────── */

/** The elected class still waiting for November, if any. */
export function pendingHallClass(state: RecordsState): HallClass | null {
  return state.hall?.classes.find((c) => !c.inducted) ?? null
}

/**
 * Induction night: the class gets its plaques, each man his own story. Only
 * here does `hallOfFame` turn true: elected in June is not enshrined.
 */
export function holdHallInduction(state: RecordsState, cls: HallClass): NewsSeed[] {
  const hall = ensureHall(state)
  if (cls.inducted) return []
  cls.inducted = true
  const seeds: NewsSeed[] = []
  const date = hallDateWords(cls.inductionISO)
  for (const e of cls.entries) {
    const legend = e.playerId !== undefined ? state.retiredLegends.find((l) => l.playerId === e.playerId) : undefined
    if (legend) legend.hallOfFame = true
    if (hall.members.some((m) => m.id === e.id)) continue
    hall.members.push({
      id: e.id,
      name: e.name,
      category: e.category,
      classYear: cls.year,
      ...(e.playerId !== undefined ? { playerId: e.playerId } : {}),
      ...(e.position !== undefined ? { position: e.position } : {}),
      line: e.line,
      yearsOnBallot: e.yearsOnBallot,
      inductedISO: cls.inductionISO,
    })
    const v = pickStable(INDUCT_HEAD_POOL, {}, `hallin|${e.id}`)
    const headline = v ? renderTemplate(v.text, { name: e.name, year: String(cls.year) }) : `${e.name} goes into the Hall`
    if (e.category === 'builder') {
      seeds.push({
        category: 'award',
        headline,
        body: `${e.name} went into the Hall as a builder on ${date}: ${e.line}.`,
      })
      continue
    }
    const held = e.playerId !== undefined ? recordsHeldBy(state, e.playerId) : []
    const retired = legend ? ` His last season was ${seasonLabel(legend.retiredYear)}.` : ''
    const heldLine = held.length > 0 ? ` He holds ${prosaicList(held)}.` : ''
    const wait = e.yearsOnBallot > 0 ? ` He waited ${e.yearsOnBallot} year${e.yearsOnBallot === 1 ? '' : 's'} on the ballot.` : ''
    seeds.push({
      category: 'award',
      headline,
      body: `${e.name} went into the Hall on ${date} with the class of ${cls.year}. Career: ${e.line}.${retired}` +
        `${e.playerId !== undefined ? honoursSentence(state, e.playerId) : ''}${heldLine}${wait}`,
      ...(e.playerId !== undefined ? { playerId: e.playerId } : {}),
    })
  }
  return seeds
}

/* ────────────────────────── a man's own status ────────────────────────── */

/** One line for his profile: where he stands with the Hall today. Null for a
 *  man the record book never counted as a candidate. */
export function hallStatusLine(state: RecordsState, playerId: string, nextVoteYear: number, seed: number): string | null {
  const member = state.hall?.members.find((m) => m.playerId === playerId)
  if (member) return member.classYear > 0 ? `In the Hall, class of ${member.classYear}` : 'In the Hall'
  const elected = state.hall?.classes.find((c) => !c.inducted && c.entries.some((e) => e.playerId === playerId))
  if (elected) return `Elected to the Hall in June ${elected.year}. Induction on ${hallDateWords(elected.inductionISO)}`
  const legend = state.retiredLegends.find((l) => l.playerId === playerId)
  if (!legend || legend.hallIneligible) return null
  const eligible = hallEligibleYear(legend.retiredYear)
  if (nextVoteYear < eligible) return `Eligible for the Hall in ${eligible}`
  const entry = hallBallot(state, nextVoteYear, seed).find((b) => b.candidate.id === playerId)
  if (!entry) return `Eligible for the Hall since ${eligible}. Not on the committee's ballot`
  return entry.yearsOnBallot === 0
    ? `On the Hall ballot for the first time in ${nextVoteYear}`
    : `On the Hall ballot since ${eligible}`
}

/* ────────────────────────── the GM's own mail ────────────────────────── */

export interface HallTie {
  entry: HallClassEntry
  /** The club that holds him: the GM's current club or the one he ran. */
  clubName: string
  /** Counted seasons he gave that club. */
  seasons: number
  /** Of those, seasons with this GM in the chair. */
  underGm: number
  /** His line with the club, when known. */
  clubLine?: string
}

export function hallTieMail(t: HallTie, beat: 'vote' | 'induction', year: number, whenISO: string): { headline: string; body: string } {
  const v = pickStable(TIE_POOL, { beat }, `halltie|${beat}|${t.entry.id}`)
  const name = t.entry.name
  const headline = v ? renderTemplate(v.text, { name, year: String(year) }) : `${name} is going into the Hall`
  const sweater = t.seasons > 0
    ? `He played ${t.seasons} season${t.seasons === 1 ? '' : 's'} for the ${t.clubName}`
    : `He built his name with the ${t.clubName}`
  const yours = t.underGm > 0 ? `, ${t.underGm === t.seasons ? 'every one of them' : `${t.underGm} of them`} with you in the chair` : ''
  const line = t.clubLine ? ` His line with the club: ${t.clubLine}.` : ''
  const date = hallDateWords(whenISO)
  const lede = beat === 'vote'
    ? `The selection committee elected ${name} on ${date}.`
    : `${name} went into the Hall on ${date}.`
  const tail = beat === 'vote' ? ' The induction is in November.' : ''
  return { headline, body: `${lede} ${sweater}${yours}.${line}${tail}` }
}
