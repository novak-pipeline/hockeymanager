/**
 * THE BIOGRAPHY — a career told as prose, on the Hades content model.
 *
 * The problem this solves (playtest 2026-08-26, A1): a player profile is a
 * spreadsheet. Football Manager's is too, except it also tells you who the man
 * IS — where he came from, where he slid to on draft day, the year everything
 * turned, the sweater he has worn for a decade. That reads as a life. A stat
 * table reads as a database.
 *
 * There are two ways to write one badly. Stitch a fixed template ("X was born
 * in Y. He has Z points.") and it reads as a mail merge. Generate it freely and
 * it reads as AI, which is the user's stated bar: "I dont want it to feel like
 * it was written by AI i want it immersive and interesting to read."
 *
 * So: the HADES MODEL (docs/EXCELLENCE.md §4, docs/NARRATIVE-ENGINE.md).
 * FACTS come from the sim — every claim traces to a recorded number. VOICE
 * comes from authored variant pools, and the MOST SPECIFIC eligible variant
 * wins, so a 39-year-old one-club goaltender and an undrafted fourth-liner
 * never get the same sentence. Selection is seeded on the player's id: his
 * biography is stable every time it is opened, and unlike the next man's.
 *
 * The discipline that matters most here: **a biography that is wrong is worse
 * than no biography.** Every beat below is a DETECTOR over recorded facts, and
 * a detector that cannot prove its claim returns null, so the sentence never
 * exists. Nothing infers a cause the record does not carry — a 24-game season
 * is reported as a 24-game season, never as "injury-hit" — and nothing counts a
 * career the database never recorded (see {@link BiographyFacts.historyKnown}).
 *
 * Pure + deterministic. No sim state is read here; the career layer assembles
 * {@link BiographyFacts} and calls {@link buildBiography}.
 */
import { injurySpell } from './injuryTime'
import { Rng } from '@engine/shared/rng'
import {
  markUsed,
  renderTemplate,
  selectVariant,
  type ContentCtx,
  type ContentUse,
  type ContentVariant,
} from '@engine/story/contentEngine'

/* ═════════════════════════════ facts in ═════════════════════════════ */

/** One season on the record — imported from the source DB or simmed by us. */
export interface BioSeason {
  year: number
  /** Club NICKNAME for prose ("Penguins"), already resolved by the caller.
   *  Templates supply the article, so this is never "the Penguins". */
  clubShort: string
  /** League label as the record book spells it. */
  league: string
  /** True when this season was played in the league this save plays. */
  top: boolean
  /** He played for two clubs or more that season; the numbers are all of them, the club is the last. */
  moved?: boolean
  gamesPlayed: number
  goals: number
  assists: number
  /** Goalie rows only; 0 for skaters. */
  wins: number
  shutouts: number
  /** Goalie rows only, 0–1. Absent when the row records no shots. */
  savePct?: number
  /** How long that season was for a man who missed nothing (48 in a lockout year). Absent = a full one. */
  length?: number
  penaltyMinutes?: number
  /** The league as a sentence says it: "the WHL", "J20 Nationell". */
  leagueWords?: string
  /** Outside the top league: the club's whole name, which is not always a city and a nickname. */
  clubFull?: string
}

/** A change of club we can actually attribute. */
export interface BioMove {
  year: number
  /** How he arrived. Absent = the record shows the move but not its cause. */
  via?: 'draft' | 'trade' | 'signing' | 'waiver' | 'expansion'
  toClubShort: string
  fromClubShort?: string
}

export interface BioAward {
  award: string
  /** Absent for honours imported as a count with no year attached. */
  year?: number
  /** 'intl' = a medal or award with his country. */
  kind?: 'intl'
}

export interface BiographyFacts {
  playerId: string
  name: string
  age: number
  position: 'C' | 'W' | 'D' | 'G'
  nationality?: string
  birthplace?: string
  heightCm?: number
  weightKg?: number
  /**
   * The year the game is standing in. Required, and never inferred: "he was 19
   * when they put him in the lineup" is arithmetic on his age now and how long
   * ago that season was, so guessing the year here would put a wrong age in
   * print. The sim ages players once per rollover, which makes the subtraction
   * exact rather than approximate.
   */
  currentYear: number
  /** The season (start year) his `age` belongs to, when that is not `currentYear`: ages turn in the summer. */
  ageYear?: number
  /** Seasons inside his career that no book has. "Never" and "all his career" are not said across one. */
  gaps?: number[]
  /** Short label of the league this save plays, for prose ("NHL"). */
  leagueShort: string
  /** Completed seasons, OLDEST FIRST. Excludes the season in progress. */
  seasons: BioSeason[]
  /** The season in progress, if he has dressed for a game in it. */
  current?: {
    year: number
    clubShort: string
    /** True when the club he is playing for is in the league this save plays.
     *  A man on the farm has games this season but no games in THIS league. */
    top: boolean
    /** Two clubs or more this season (the numbers are all of them). */
    moved?: boolean
    gamesPlayed: number
    goals: number
    assists: number
    wins: number
    shutouts: number
    /** The league, when it is not the top one: "the SHL". */
    leagueWords?: string
    clubFull?: string
  }
  draft?: { year: number; round?: number; overall?: number; club?: string }
  /**
   * Does a career record exist for this man at all? False means the source
   * database shipped no history for him — so an empty `seasons` list means "we
   * do not know", not "he never played", and the prose keeps its mouth shut
   * rather than calling a 34-year-old a newcomer.
   */
  historyKnown: boolean
  awards: BioAward[]
  /** Championships on the record (imported count + those won in this save). */
  cups: number
  /** The dated ones, oldest first: the calendar year it was won and the club. */
  cupsWon?: Array<{ year: number; clubShort: string }>
  intl?: { apps: number; goals: number; assists: number }
  moves: BioMove[]
  /** League records he holds outright, e.g. "single-season goals", "65", 2029. */
  recordsHeld: Array<{ label: string; value: string; year: number }>
  retiredYear?: number
  /** Currently out. Reported as a present fact, never back-projected. */
  injury?: { description: string; days: number }
  /** Club he is on now, as a nickname ("Penguins"); absent = unattached. */
  clubShort?: string
  /** The city half of that club's name ("Pittsburgh"), so prose can say a man
   *  has been somewhere rather than been inside a nickname. */
  clubCity?: string
  /**
   * The people story the World Chronicle recorded about him (docs/MEDIA-BEAT.md):
   * the year he asked out, the season his name leaked in trade talk, the C he
   * was handed, the feud that broke into the open. OLDEST FIRST. Optional —
   * absent or empty means the chronicle holds nothing, and the beat is silent.
   */
  clubRecord?: Array<{
    kind: 'tradeRequest' | 'shopped' | 'captaincy' | 'feud' | 'confrontation'
    year: number
    clubShort: string
    /** captaincy: the man he succeeded; feud: the teammate. */
    other?: string
  }>
}

/* ═════════════════════════════ prose out ═════════════════════════════ */

export interface BiographyView {
  /** 1–4 paragraphs. Never empty — callers get null instead. */
  paragraphs: string[]
  /** Which detectors fired, in order. Tests assert on this, not on prose. */
  beats: string[]
  /** Variant ids chosen — the content audit reads these. */
  variantIds: string[]
}

/* ═════════════════════════════ helpers ═════════════════════════════ */

function hashId(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function commas(n: number): string {
  return Math.round(n).toLocaleString('en-US')
}

/** "2029–30" — the way a record book prints a season. */
export function bioSeasonLabel(year: number): string {
  return `${year}-${String((year + 1) % 100).padStart(2, '0')}`
}

function ordinal(n: number): string {
  const rem100 = n % 100
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`
  const rem10 = n % 10
  return `${n}${rem10 === 1 ? 'st' : rem10 === 2 ? 'nd' : rem10 === 3 ? 'rd' : 'th'}`
}

function heightLabel(cm: number): string {
  const inches = Math.round(cm / 2.54)
  return `${Math.floor(inches / 12)}'${inches % 12}"`
}

const SMALL_NUMBERS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight',
  'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen',
  'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty',
]

/** Hockey writing spells small counts out and prints big ones. */
function spell(n: number): string {
  return n >= 0 && n <= 20 ? SMALL_NUMBERS[n] : commas(n)
}

function cap(s: string): string {
  return s.replace(/^./, (c) => c.toUpperCase())
}

function posWord(pos: BiographyFacts['position']): string {
  return pos === 'G' ? 'goaltender' : pos === 'D' ? 'defenseman' : pos === 'C' ? 'center' : 'winger'
}

function points(s: BioSeason): number {
  return s.goals + s.assists
}

/**
 * Words that belong to the NICKNAME rather than the city, so "Toronto Maple
 * Leafs" splits as Toronto / Maple Leafs and not Toronto Maple / Leafs. A club
 * whose name doesn't match simply splits on the last word, which is how a fan
 * shortens it anyway ("the Lightning", "the Jackets").
 */
const NICKNAME_MODIFIERS = new Set([
  'maple', 'blue', 'golden', 'red', 'mighty', 'black', 'white', 'silver', 'grand',
])

/**
 * Split a club's full name into the two forms prose needs: the nickname a
 * sentence puts an article in front of ("the Penguins") and the city a man can
 * be said to have spent years IN ("Pittsburgh").
 */
export function splitClubName(full: string): { nickname: string; city: string } {
  const words = full.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return { nickname: full, city: full }
  if (words.length === 1) return { nickname: words[0], city: words[0] }
  const takeTwo = words.length >= 3 && NICKNAME_MODIFIERS.has(words[words.length - 2].toLowerCase())
  const cut = takeTwo ? words.length - 2 : words.length - 1
  return { nickname: words.slice(cut).join(' '), city: words.slice(0, cut).join(' ') }
}

/* ═══════════════════════════ authored pools ═══════════════════════════

   House rules for anyone adding variants below (biography.test.ts enforces them):
     · Every variant carries ONE condition, `c`: the class its detector named. Most-specific-wins then has nothing to
       prefer inside a class, so no line can take over a whole population. One bare variant per pool is the floor.
     · Every {slot} is filled by its detector. State the fact, never the cause the record does not carry.
     · Sentence shapes vary within a class. No stock verdicts: a line that would fit any player says nothing.
   ═══════════════════════════════════════════════════════════════════════ */

const line = (id: string, c: string | null, texts: string[]): ContentVariant[] =>
  texts.map((text, i) => ({ id: `bio.${id}.${c ?? 'floor'}.${i + 1}`, ...(c !== null ? { conditions: { c } } : {}), text }))

/* ── ORIGIN ── */
const ORIGIN_POOL: ContentVariant[] = [
  ...line('origin', 'vet', [
    '{name} came out of {birthplace} and has played {seasonsWord} in the {leagueShort}.',
    '{name} is a {posWord} from {birthplace} with {careerGp} {leagueShort} games behind him.',
    'The {leagueShort} has had {name} since {firstYear}. He is a {posWord} from {birthplace}, {age} years old.',
    '{careerPts} points in {careerGp} games is the career so far for {name}, a {posWord} from {birthplace}.',
    'From {birthplace}, {name} has been a {posWord} in this league for {seasonsWord}.',
  ]),
  ...line('origin', 'goalie', [
    '{name} has stopped pucks in the {leagueShort} since {firstYear}. He is from {birthplace}.',
    '{careerWins} wins in {careerGp} games is the career so far for {name}, a goaltender from {birthplace}.',
    '{name} is a goaltender from {birthplace}, {age} years old, with {seasonsWord} in the {leagueShort}.',
    'From {birthplace}, {name} has {careerGp} {leagueShort} games in goal behind him.',
    'The {leagueShort} has had {name} in its nets since {firstYear}. He was born in {birthplace}.',
  ]),
  ...line('origin', 'young', [
    '{name} is {aAge} {posWord} from {birthplace}.',
    '{birthplace} is home for {name}, a {posWord}, {age} years old.',
    '{name} plays {posWord}, comes from {birthplace} and is {age}.',
    'At {age}, {name} is a {posWord} from {birthplace}.',
    'From {birthplace}: {name}, {posWord}, {age}.',
  ]),
  ...line('origin', 'big', [
    '{name} is a {posWord} from {birthplace}, {height} and {weight} pounds.',
    'At {height} and {weight} pounds, {name} is one of the big men. He is a {posWord} from {birthplace}.',
    '{birthplace} sent the league {name}, a {height}, {weight}-pound {posWord}.',
  ]),
  ...line('origin', 'small', [
    '{name} is listed at {height}. He is a {posWord} from {birthplace}.',
    'A {posWord} from {birthplace}, {name} stands {height}.',
    '{birthplace} is home for {name}, a {height} {posWord}.',
  ]),
  ...line('origin', 'retired', [
    '{name} played {seasonsWord} in the {leagueShort} as a {posWord}. He was born in {birthplace}.',
    '{birthplace} was home for {name}, a {posWord} with {careerGp} {leagueShort} games.',
    '{name}, a {posWord} from {birthplace}, had a {careerGp}-game career in the {leagueShort}.',
    'From {firstYear} to {lastYear} the {leagueShort} had {name}, a {posWord} from {birthplace}.',
  ]),
  ...line('origin', 'nation', [
    '{name} is a {posWord} from {nationality}, {age} years old.',
    'A {posWord} from {nationality}, {name} is {age}.',
    '{name}, {age}, plays {posWord} and comes from {nationality}.',
  ]),
  ...line('origin', 'nationRetired', [
    '{name} was a {posWord} from {nationality}.',
    'A {posWord} from {nationality}, {name} played {seasonsWord} in the {leagueShort}.',
  ]),
  // No record of him, and too old for that to mean rookie. In a fresh fictional league this is every veteran.
  ...line('origin', 'unknown', [
    '{name} is {age}. Whatever he did before he got here, nobody wrote it down.',
    'The file on {name}, {age}, starts the day he arrived.',
    '{name} is {aAge} {posWord}. What he did before this league went unrecorded.',
  ]),
  ...line('origin', null, ['{name} is {aAge} {posWord}.', '{name}, {age}, plays {posWord}.']),
]

/* ── DRAFT ── */
const DRAFT_POOL: ContentVariant[] = [
  ...line('draft', 'first', [
    'The {draftClub} took him first overall in {draftYear}.',
    'He went first overall to the {draftClub} in {draftYear}.',
    'His was the first name called in {draftYear}, by the {draftClub}.',
  ]),
  ...line('draft', 'high', [
    'The {draftClub} took him {ordinalOverall} overall in {draftYear}.',
    'He went {ordinalOverall} overall to the {draftClub} in {draftYear}.',
    'The {draftClub} used the {ordinalOverall} pick of the {draftYear} draft on him.',
    'In {draftYear} the {draftClub} made him the {ordinalOverall} pick.',
  ]),
  ...line('draft', 'late', [
    'The {draftClub} took him in the {roundOrdinal} round in {draftYear}, {ordinalOverall} overall.',
    'He was a {roundOrdinal}-round pick of the {draftClub} in {draftYear}, {ordinalOverall} overall.',
    'His draft was {draftYear}: round {round}, {ordinalOverall} overall, the {draftClub}.',
    'In {draftYear} the {draftClub} called his name in the {roundOrdinal} round.',
  ]),
  ...line('draft', 'steal', [
    '{overallBefore} players went before him in {draftYear}. The {draftClub} took him in the {roundOrdinal} round.',
    'He was still there at {overall} in {draftYear}, and the {draftClub} took him.',
    'It took until the {roundOrdinal} round in {draftYear} for anybody to draft him. The {draftClub} did.',
  ]),
  ...line('draft', 'noclub', ['He was drafted {ordinalOverall} overall in {draftYear}.', 'His name came up {ordinalOverall} at the {draftYear} draft.']),
  ...line('draft', 'club', ['The {draftClub} drafted him in {draftYear}.', 'He was a {draftYear} draft pick of the {draftClub}.']),
  ...line('draft', null, ['He was drafted in {draftYear}.']),
]

/** Follows the draft sentence, so "them" is the club that took him. */
const DRAFT_NEVER_PLAYED_POOL: ContentVariant[] = line('draftnever', null, [
  'He never played a game for them.', 'They never got a game out of him.', 'He never wore the sweater.',
  'All his {leagueShort} games have been for somebody else.',
])

const UNDRAFTED_POOL: ContentVariant[] = [
  ...line('undrafted', 'made', [
    'No club ever drafted him.', 'He went undrafted, and has played {careerGp} games anyway.', 'Every club passed on him at the draft.',
  ]),
  ...line('undrafted', null, ['He was never drafted.', 'He came into the league undrafted.', 'Nobody drafted him.']),
]

/* ── DEBUT ── */
const DEBUT_POOL: ContentVariant[] = [
  ...line('debut', 'teen', [
    'He was {debutAge} when the {debutClub} put him in the lineup in {debutSeason}, and he played {debutGames}.',
    'The {debutClub} had him in the league at {debutAge}: {debutGames} in {debutSeason}.',
    'He played his first {debutGames} at {debutAge}, for the {debutClub} in {debutSeason}.',
  ]),
  ...line('debut', 'look', [
    'The {debutClub} gave him a look in {debutSeason}, {debutGames} at {debutAge}.',
    'His first taste of the league was {debutGames} for the {debutClub} in {debutSeason}.',
    'He got into {debutGames} with the {debutClub} in {debutSeason}.',
  ]),
  ...line('debut', 'late', [
    'He was {debutAge} before he played in the {leagueShort}, for the {debutClub} in {debutSeason}.',
    'The {leagueShort} waited until {debutSeason} to call. He was {debutAge}, and the {debutClub} gave him {debutGames}.',
    'He got to the {leagueShort} at {debutAge}, with the {debutClub} in {debutSeason}.',
  ]),
  ...line('debut', null, [
    'He broke in with the {debutClub} in {debutSeason}, {debutGames} at {debutAge}.',
    'The {debutClub} gave him his start in {debutSeason}: {debutGames} at {debutAge}.',
    'His first {leagueShort} season was {debutSeason}, {debutGames} for the {debutClub}.',
    'He came into the league at {debutAge}, playing {debutGames} for the {debutClub} in {debutSeason}.',
  ]),
]

/* ── BREAKOUT ── */
const BREAKOUT_POOL: ContentVariant[] = [
  ...line('break', 'goalie', [
    'He won {breakWins} games in {breakSeason}. His best before that was {priorBest}.',
    'The net became his in {breakSeason}, with {breakGames} and {breakWins} wins.',
    'In {breakSeason} he went from a high of {priorBest} wins to {breakWins}.',
  ]),
  ...line('break', 'best', [
    'Everything came together in {breakSeason}: {breakG} goals and {breakPts} points for the {breakClub}, up from a high of {priorBest}.',
    'He had never had more than {priorBest} points until {breakSeason}, when he had {breakPts}. It is still his best year.',
    'The {breakClub} got {breakPts} points out of him in {breakSeason}, his best season. His high before it was {priorBest}.',
    'His best season is {breakSeason}, when he jumped from a high of {priorBest} points to {breakPts}.',
  ]),
  ...line('break', 'late', [
    'He was {breakAge} when it came: {breakPts} points in {breakSeason}, after never topping {priorBest}.',
    'The jump came late. In {breakSeason}, at {breakAge}, he went from a high of {priorBest} points to {breakPts}.',
    'At {breakAge}, in {breakSeason}, he had {breakPts} points. He had never had more than {priorBest}.',
  ]),
  ...line('break', null, [
    'The jump came in {breakSeason}: {breakPts} points for the {breakClub}, from a high of {priorBest}.',
    'He had never had more than {priorBest} points until {breakSeason}, when he had {breakPts}.',
    'In {breakSeason} he went from a high of {priorBest} points to {breakPts}.',
    'The {breakClub} saw a different player in {breakSeason}. He had {breakPts} points, {breakG} of them goals, and had never topped {priorBest}.',
  ]),
]

/* ── PEAK ── */
const PEAK_POOL: ContentVariant[] = [
  ...line('peak', 'hundred', [
    'He had {peakPts} points in {peakSeason}, {peakG} of them goals, for the {peakClub}.',
    'The best of it was {peakSeason}: {peakG} goals, {peakA} assists, {peakPts} points in {peakGames}.',
    'In {peakSeason}, at {peakAge}, he put up {peakPts} points for the {peakClub}.',
  ]),
  ...line('peak', 'goals', [
    'He scored {peakG} goals for the {peakClub} in {peakSeason}, his best season.',
    'The big year was {peakSeason}, when he had {peakG} goals in {peakGames}.',
    'His high is {peakPts} points in {peakSeason}, and {peakG} of them were goals.',
  ]),
  ...line('peak', 'goalie', [
    'His best season was {peakSeason}: {peakWins} wins and {peakShutouts} for the {peakClub}.',
    'He won {peakWins} games for the {peakClub} in {peakSeason}, the most he has had.',
    'In {peakSeason} he gave the {peakClub} {peakWins} wins in {peakGames}.',
  ]),
  ...line('peak', 'goalieSv', [
    'His best season was {peakSeason}: {peakWins} wins and a {peakSv} save percentage for the {peakClub}.',
    'He won {peakWins} games for the {peakClub} in {peakSeason} and stopped {peakSv} of the shots.',
    'In {peakSeason} he gave the {peakClub} {peakWins} wins in {peakGames}, with a {peakSv} save percentage.',
  ]),
  ...line('peak', 'modest', [
    'He has never had more than {peakPts} points in a season.',
    'His high for a season is {peakPts} points, in {peakSeason}.',
    'The most he has scored in a year is {peakPts} points, for the {peakClub} in {peakSeason}.',
  ]),
  ...line('peak', null, [
    'His best season was {peakSeason}: {peakG} goals and {peakPts} points in {peakGames} for the {peakClub}.',
    'He had {peakPts} points for the {peakClub} in {peakSeason}, his high.',
    'The best of it was {peakSeason}, with {peakG} goals and {peakA} assists for the {peakClub}.',
    'At {peakAge} he had {peakPts} points in {peakGames} for the {peakClub}. He has not had a better year.',
  ]),
]

/* ── KNOWN FOR: read off the whole record ── */
const KNOWN_POOL: ContentVariant[] = [
  ...line('known', 'shooter', [
    'He shoots first: {careerG} of his {careerPts} points are goals.',
    'What he does is score. {careerG} goals, {careerA} assists.',
    'He is out there to finish: {careerG} goals in {careerGp} games.',
  ]),
  ...line('known', 'passer', [
    'He passes first: {careerA} of his {careerPts} points are assists.',
    'He makes his living setting up other people, with {careerA} assists to {careerG} goals.',
    'The puck goes through him. He has {careerA} assists and {careerG} goals.',
  ]),
  ...line('known', 'puckMover', [
    'He runs an offence from the back end, with {careerPts} points in {careerGp} games.',
    'For a defenseman he scores a lot: {careerPts} points in {careerGp} games.',
    'Clubs have him for the offence. He has {careerA} assists from the blue line.',
  ]),
  ...line('known', 'defender', [
    'He defends. In {careerGp} games he has scored {careerGoalsWord}.',
    'Nobody has him out there to score: {careerPts} points in {careerGp} games.',
    'His work is in his own end, and {careerPts} points in {careerGp} games is the rest of it.',
  ]),
  ...line('known', 'rough', [
    'He plays on the edge, with {careerPim} penalty minutes in {careerGp} games.',
    'He has sat for {careerPim} penalty minutes in {careerGp} games.',
    'Referees know him: {careerPim} penalty minutes in {careerGp} games.',
  ]),
  ...line('known', 'iron', [
    'He does not miss many nights. He has played {careerGp} games out of {possible} in his seasons here.',
    'In {seasonsWord} he has missed {missedWord}.',
    'Coaches can count on him dressing: {careerGp} games out of a possible {possible}.',
  ]),
  ...line('known', 'goalie', [
    'Over his career he has stopped {careerSv} of the shots he has faced.',
    'His career save percentage is {careerSv}, with {careerShutouts}.',
    'He has a {careerSv} save percentage and {careerShutouts} over {careerGp} games.',
  ]),
  ...line('known', null, ['He has {careerPts} points in {careerGp} games.', 'His line so far is {careerG} goals and {careerA} assists in {careerGp} games.']),
]

/** The same, for a man who has stopped. */
const KNOWN_PAST_POOL: ContentVariant[] = [
  ...line('knownPast', 'shooter', [
    'He shot first: {careerG} of his {careerPts} points were goals.',
    'What he did was score. {careerG} goals, {careerA} assists.',
    'He was out there to finish.',
  ]),
  ...line('knownPast', 'passer', [
    'He passed first: {careerA} of his {careerPts} points were assists.',
    'He made his living setting up other people, with {careerA} assists to {careerG} goals.',
    'The puck went through him. He had {careerA} assists and {careerG} goals.',
  ]),
  ...line('knownPast', 'puckMover', [
    'He ran an offence from the back end.',
    'For a defenseman he scored a lot: {careerPts} points in {careerGp} games.',
    'Clubs had him for the offence. He had {careerA} assists from the blue line.',
  ]),
  ...line('knownPast', 'defender', [
    'He defended. In {careerGp} games he scored {careerGoalsWord}.',
    'Nobody had him out there to score.',
    'His work was in his own end.',
  ]),
  ...line('knownPast', 'rough', [
    'He played on the edge, with {careerPim} penalty minutes in {careerGp} games.',
    'He sat for {careerPim} penalty minutes in {careerGp} games.',
    'Referees knew him: {careerPim} penalty minutes in {careerGp} games.',
  ]),
  ...line('knownPast', 'iron', [
    'He did not miss many nights. He played {careerGp} games out of {possible} in his seasons here.',
    'In {seasonsWord} he missed {missedWord}.',
    'Coaches could count on him dressing: {careerGp} games out of a possible {possible}.',
  ]),
  ...line('knownPast', 'goalie', [
    'Over his career he stopped {careerSv} of the shots he faced.',
    'His career save percentage was {careerSv}.',
    'He had a {careerSv} save percentage over {careerGp} games.',
  ]),
  ...line('knownPast', null, ['He had {careerPts} points in {careerGp} games.']),
]

/* ── HONOURS ── */
const AWARD_POOL: ContentVariant[] = [
  ...line('award', 'one', ['He won {awardList}.', 'He took home {awardList}.', 'He was given {awardList}.']),
  ...line('award', null, ['He took home {awardList}.', 'His honours are {awardList}.', 'He won {awardList}.']),
]

const CUP_POOL: ContentVariant[] = [
  ...line('cup', 'dated', [
    'He won the Cup with the {cupClub} in {cupYear}.', 'In {cupYear} he won the Cup with the {cupClub}.', 'He lifted the Cup with the {cupClub} in {cupYear}.',
  ]),
  ...line('cup', 'moreDated', [
    'He has won the Cup {cupTimes}, the last of them with the {cupClub} in {cupYear}.',
    'He has {cupsWord} Cups. The latest came with the {cupClub} in {cupYear}.',
    'The Cup has been his {cupTimes}, most recently with the {cupClub} in {cupYear}.',
  ]),
  ...line('cup', 'more', ['He has won the Cup {cupTimes}.', 'He has {cupsWord} Cups.', 'His name is on the Cup {cupTimes}.']),
  ...line('cup', null, ['He has won the Cup.', 'He has a Cup.', 'His name is on the Cup.']),
]

const RECORD_POOL: ContentVariant[] = [
  ...line('record', 'career', ['The league record for {recordLabel} is his, at {recordValue}.', 'He holds the league record for {recordLabel}, {recordValue}.', 'With {recordValue} he has the league record for {recordLabel}.']),
  ...line('record', 'season', [
    'The league record for {recordLabel} is his: {recordValue} in {recordSeason}.',
    'He holds the league record for {recordLabel}, {recordValue} in {recordSeason}.',
    'With {recordValue} in {recordSeason} he has the league record for {recordLabel}.',
  ]),
  ...line('record', null, ['He holds the league record for {recordLabel}: {recordValue}.']),
]

/* ── MOVEMENT. {trail}: "eight seasons with the Penguins and three with the Rangers". ── */
const MOVEMENT_POOL: ContentVariant[] = [
  ...line('move', 'traded', [
    'The {lastMoveFrom} traded him to the {lastMoveClub} in {lastMoveYear}.',
    'A trade in {lastMoveYear} sent him from the {lastMoveFrom} to the {lastMoveClub}.',
    'He went from the {lastMoveFrom} to the {lastMoveClub} by trade in {lastMoveYear}.',
  ]),
  ...line('move', 'tradedTo', ['The {lastMoveClub} traded for him in {lastMoveYear}.', 'A trade took him to the {lastMoveClub} in {lastMoveYear}.']),
  ...line('move', 'signed', ['He signed with the {lastMoveClub} in {lastMoveYear}.', 'The {lastMoveClub} signed him in {lastMoveYear}.', 'In {lastMoveYear} he signed with the {lastMoveClub}.']),
  ...line('move', 'waiver', ['The {lastMoveClub} claimed him on waivers in {lastMoveYear}.', 'In {lastMoveYear} he went to the {lastMoveClub} on waivers.']),
  ...line('move', 'trail', [
    'He has played {trail}.', 'His career has been {trail}.', 'The clubs: {trail}.', '{Trail}: that is the career by club.',
  ]),
  // Years instead of a count, for a man with a season missing from the book: "the Senators (2011–2016)".
  ...line('move', 'trailYears', ['He has played for {trail}.', 'The clubs: {trail}.', 'His clubs have been {trail}.']),
  ...line('move', 'trailYearsRetired', ['He played for {trail}.', 'The clubs: {trail}.', 'His clubs were {trail}.']),
  ...line('move', 'trailRetired', ['He played {trail}.', 'His career was {trail}.', 'The clubs: {trail}.']),
  ...line('move', 'many', [
    '{ClubCountWord} clubs have had him. He stayed longest with the {longClub}, {longGames}.',
    'He has played for {clubCountWord} clubs, the {longClub} the longest, at {longGames}.',
    'His longest stay has been {longGames} with the {longClub}. He has played for {clubCountWord} clubs.',
  ]),
  ...line('move', null, ['He has played for {clubCountWord} clubs.', '{ClubCountWord} clubs have had him.']),
]

const ONE_CLUB_POOL: ContentVariant[] = [
  ...line('oneclub', 'retired', ['He played all of it for the {clubShort}.', 'He never played for anybody but the {clubShort}.', 'Every one of his {leagueShort} games was for the {clubShort}.']),
  ...line('oneclub', null, [
    'All {seasonsWord} have been for the {clubShort}.', 'He has never played for anybody but the {clubShort}.',
    'Every one of his {leagueShort} games has been for the {clubShort}.', 'The {clubShort} are the only {leagueShort} club he has had.',
  ]),
]

const TENURE_POOL: ContentVariant[] = line('tenure', null, [
  'The {clubShort} have had him since {tenureStart}.', 'He has been in {clubCity} since {tenureStart}.', 'He has been with the {clubShort} for {tenureWord} seasons.',
])

/* ── THE THIN YEAR: how many games, never why ── */
const THIN_YEAR_POOL: ContentVariant[] = line('thin', null, [
  'In {thinSeason} he played only {thinGames}, between two full seasons.', 'He got into just {thinGames} in {thinSeason}.',
 'He played {thinGames} in {thinSeason}, and was back for a full year after it.',
])

const DECLINE_POOL: ContentVariant[] = line('decline', null, [
  'He had {lastPts} points in {lastSeason}, at {lastAge}. In {peakSeason} he had {peakPts}.',
  'The scoring has gone: {lastPts} points in {lastSeason}, from {peakPts} in {peakSeason}.',
  'His {lastPts} points in {lastSeason} are less than half of what he had at his best.',
])

/* ── NOW ── */
const NOW_POOL: ContentVariant[] = [
  ...line('now', 'goalie', [
    'He has {curWinsWord} in {curGames} for the {clubShort} this season.', 'This season he has played {curGames} for the {clubShort} and won {curWins}.',
    'He is at {curWinsWord} in {curGames} this season with the {clubShort}.',
  ]),
  ...line('now', 'rookie', [
    'This is his first {leagueShort} season. He has {curPtsWord} in {curGames} for the {clubShort}.',
    'He is a rookie with the {clubShort}, with {curPtsWord} in {curGames}.',
    'His first {leagueShort} season is under way: {curGames} for the {clubShort}, {curPtsWord}.',
  ]),
  ...line('now', 'rookieGoalie', [
    'This is his first {leagueShort} season. He has {curWinsWord} in {curGames} for the {clubShort}.',
    'He is in his first {leagueShort} season with the {clubShort}, {curGames} and {curWinsWord} into it.',
  ]),
  ...line('now', 'moved', [
    'He has {curPtsWord} in {curGames} this season, not all of them for the {clubShort}.', 'He changed clubs during this season and has {curPtsWord} in {curGames}.',
    'This season he has {curPtsWord} in {curGames}, split between clubs.',
  ]),
  ...line('now', 'movedGoalie', [
    'He has {curWinsWord} in {curGames} this season, not all of them for the {clubShort}.', 'He changed clubs during this season and has {curWinsWord} in {curGames}.',
    'This season he has {curWinsWord} in {curGames}, split between clubs.',
  ]),
  ...line('now', 'doneMoved', [
    'He had {lastPtsWord} in {lastGames} in {lastSeason} and finished it with the {lastClub}.', 'In {lastSeason} he changed clubs and had {lastPtsWord} in {lastGames}.',
    'He is coming off {lastPtsWord} in {lastGames}, split between clubs.',
  ]),
  ...line('now', 'doneMovedGoalie', [
    'He played {lastGames} in {lastSeason} and finished it with the {lastClub}.', 'In {lastSeason} he changed clubs and played {lastGames}.',
    'He is coming off {lastGames} in {lastSeason}, split between clubs.',
  ]),
  ...line('now', 'elsewhere', [
    'He is in {curLeague} this season with {curClubFull}.', 'This season he plays for {curClubFull} in {curLeague}.', 'He has played {curGames} for {curClubFull} in {curLeague} this season.',
  ]),
  ...line('now', 'done', [
    'He had {lastG} goals and {lastPts} points in {lastGames} for the {lastClub} in {lastSeason}.',
    'In {lastSeason} he had {lastPtsWord} in {lastGames} for the {lastClub}.',
    'Last season he gave the {lastClub} {lastPtsWord} in {lastGames}.',
    'He is coming off {lastPtsWord} in {lastGames} for the {lastClub}.',
  ]),
  ...line('now', 'doneGoalie', [
    'In {lastSeason} he won {lastWins} of his {lastGames} for the {lastClub}.',
    'Last season he had {lastWinsWord} in {lastGames} for the {lastClub}.',
    'He is coming off {lastWinsWord} in {lastGames} for the {lastClub}.',
  ]),
  ...line('now', 'doneBlank', [
    'He went without a point in {lastGames} for the {lastClub} last season.', 'In {lastSeason} he played {lastGames} for the {lastClub} and had no points.', 'Last season it was {lastGames} for the {lastClub} and no points.',
  ]),
  ...line('now', 'doneBlankGoalie', [
    'He did not win in {lastGames} for the {lastClub} last season.', 'In {lastSeason} he played {lastGames} for the {lastClub} without a win.',
  ]),
  ...line('now', 'doneElsewhere', [
    'He spent {lastSeason} with {lastClubFull} in {lastLeague}.', 'Last season he played {lastGames} for {lastClubFull} in {lastLeague}.', 'He is not in the {leagueShort} now. In {lastSeason} he was with {lastClubFull} in {lastLeague}.',
  ]),
  ...line('now', 'doneBest', [
    'He is coming off his best season, {lastPtsWord} in {lastGames} for the {lastClub}.',
    'His best year is the last one: {lastG} goals and {lastPts} points for the {lastClub} in {lastSeason}.',
    'Last season was his best, with {lastPtsWord} for the {lastClub}.',
  ]),
  ...line('now', 'doneBestGoalie', [
    'He is coming off his best season, {lastWinsWord} in {lastGames} for the {lastClub}.',
    'Last season was his best, with {lastWinsWord} for the {lastClub}.',
  ]),
  ...line('now', null, [
    'He has {curPtsWord} in {curGames} for the {clubShort} this season.', 'This season he has played {curGames} for the {clubShort} and has {curPtsWord}.',
    'He is at {curPtsWord} in {curGames} with the {clubShort} this season.', 'For the {clubShort} this season he has {curPtsWord} in {curGames}.',
  ]),
]

const INJURY_NOW_POOL: ContentVariant[] = line('hurt', null, [
  'He is out at the moment ({injury}) and is due back in {time}.', 'He is hurt right now: {injury}, {time} to go.',
  'Right now he is injured ({injury}), with {time} left.',
])

/* ── THE CLUB RECORD (the people story): the most telling event the chronicle holds ── */
const CLUB_RECORD_POOL: ContentVariant[] = [
  ...['a', 'b', 'c'].map((k, i) => ({ id: `bio.rel.req.${k}`, conditions: { rel: 'tradeRequest' }, text: [
    'In {relYear} he asked the {relClub} for a trade.', '{relYear} was the year {last} told the {relClub} he wanted out.', 'He asked out of the {relClub} in {relYear}.'][i]! })),
  ...['a', 'b', 'c'].map((k, i) => ({ id: `bio.rel.cap.${k}`, conditions: { rel: 'captaincy' }, text: [
    'The {relClub} gave him the C in {relYear}.', 'The {relClub} named him captain in {relYear}.', 'In {relYear} the {relClub} made {last} their captain.'][i]! })),
  ...['a', 'b', 'c'].map((k, i) => ({ id: `bio.rel.capo.${k}`, conditions: { rel: 'captaincy', hasOther: true }, text: [
    'In {relYear} the {relClub} made him captain after {other}.', '{other} wore the C before him. The {relClub} handed it to {last} in {relYear}.',
    'He succeeded {other} as captain of the {relClub} in {relYear}.'][i]! })),
  ...['a', 'b', 'c'].map((k, i) => ({ id: `bio.rel.shop.${k}`, conditions: { rel: 'shopped' }, text: [
    'His name went out in trade talk in {relYear}.', 'The {relClub} shopped him in {relYear}, and it leaked.', 'In {relYear} word got out that the {relClub} were listening on him.'][i]! })),
  ...['a', 'b', 'c'].map((k, i) => ({ id: `bio.rel.feud.${k}`, conditions: { rel: 'feud' }, text: [
    'He fell out with {other} on the {relClub} in {relYear}.', 'He and {other} did not get along in {relYear}, and the {relClub} dressing room knew it.', 'There was a feud with {other} in {relYear}.'][i]! })),
  ...['a', 'b', 'c'].map((k, i) => ({ id: `bio.rel.conf.${k}`, conditions: { rel: 'confrontation' }, text: [
    "In {relYear} he went to the GM's office to complain about how the {relClub} were using him.", 'He had it out with the {relClub} front office in {relYear}.',
    'In {relYear} he asked the {relClub} for a closed-door meeting.'][i]! })),
]

/* ── NOT IN THIS LEAGUE YET ── */
const PROSPECT_POOL: ContentVariant[] = [
  ...line('prospect', 'skater', [
    'In {jrSeason} he had {jrPtsWord} in {jrGames} in {jrLeague} ({jrClub}).',
    'He had {jrPtsWord} in {jrGames} with {jrClub} of {jrLeague} in {jrSeason}.',
    'His last season was {jrSeason} with {jrClub} in {jrLeague}: {jrGames}, {jrPtsWord}.',
    'With {jrClub} in {jrLeague} he put up {jrPtsWord} in {jrGames} in {jrSeason}.',
  ]),
  ...line('prospect', 'goalie', [
    'In {jrSeason} he played {jrGames} in goal for {jrClub} in {jrLeague} and won {jrWins}.',
    'He had {jrWinsWord} in {jrGames} with {jrClub} of {jrLeague} in {jrSeason}.',
    'His last season was {jrSeason} with {jrClub} in {jrLeague}: {jrGames}, {jrWinsWord}.',
  ]),
  ...line('prospect', 'blank', [
    'He played {jrGames} with {jrClub} of {jrLeague} in {jrSeason}.', 'His last season was {jrSeason} with {jrClub} in {jrLeague}, {jrGames}.', 'In {jrSeason} he got into {jrGames} with {jrClub} in {jrLeague}.',
  ]),
  ...line('prospect', null, ['He has no games on file yet.', 'The file has no games in it yet.']),
]

/** What the lower leagues say about him beyond the last season. */
const PROSPECT_MORE_POOL: ContentVariant[] = [
  ...line('jrmore', 'jump', [
    'That was up from {jrPrevPtsWord} in {jrPrevGames} the year before.', 'He had {jrPrevPtsWord} in {jrPrevGames} the year before, and beat it.', 'It beat the {jrPrevPtsWord} in {jrPrevGames} he had the year before.',
  ]),
  ...line('jrmore', 'before', [
    'A year earlier he had {jrPrevPtsWord} in {jrPrevGames}.', 'The season before, it was {jrPrevPtsWord} in {jrPrevGames}.', 'He had {jrPrevPtsWord} in {jrPrevGames} the year before.',
  ]),
  ...line('jrmore', 'abroad', [
    'He is {age} and has never played in the {leagueShort}.', 'All his hockey has been outside the {leagueShort}, {proSeasonsWord} of it on file.', 'He has not played an {leagueShort} game in {proSeasonsWord}.',
  ]),
  ...line('jrmore', null, ['He has not played in the {leagueShort} yet.', 'The {leagueShort} is still ahead of him.', 'He has yet to play an {leagueShort} game.']),
]

/* ── INTERNATIONAL ── */
const INTL_POOL: ContentVariant[] = [
  ...line('intl', 'medals', ['With {nationality} he won {medalList}.', 'He won {medalList} for {nationality}.', 'For {nationality} he has {medalList}.']),
  ...line('intl', null, ['He has played {intlApps} times for {nationality}.', '{nationality} has picked him for {intlApps} games.', 'He has {intlApps} games for {nationality}.']),
]

/* ── RETIRED ── */
const RETIRED_POOL: ContentVariant[] = [
  ...line('retired', 'skater', [
    'He retired in {retiredYear} at {retiredAge} with {careerG} goals and {careerPts} points in {careerGp} games.',
    'He stopped in {retiredYear}, at {retiredAge}. The career line is {careerGp} games, {careerG} goals, {careerPts} points.',
    'His last season was {finalSeason}, {finalPtsWord} in {finalGames}. He finished with {careerPts} points in {careerGp} games.',
    'He played until {retiredYear} and finished with {careerPts} points in {careerGp} games.',
  ]),
  ...line('retired', 'goalie', [
    'He retired in {retiredYear} at {retiredAge} with {careerWins} wins and {careerShutouts} in {careerGp} games.',
    'He stopped in {retiredYear}, at {retiredAge}, with {careerWins} wins in {careerGp} games.',
    'His last season was {finalSeason}, {finalWinsWord} in {finalGames}. He finished with {careerWins} wins and {careerShutouts}.',
  ]),
  // His career is older than the book: say what the book has, and that it starts late.
  ...line('retired', 'late', [
    'He retired in {retiredYear}, at {retiredAge}. The book on him only opens in {bookSeason}: {bookLine} from there.',
    'He stopped in {retiredYear}, at {retiredAge}. What came before {bookSeason} is not on file; since then it was {bookLine}.',
    'He played until {retiredYear}. Nobody kept his numbers before {bookSeason}, and he had {bookLine} after that.',
  ]),
  ...line('retired', 'few', [
    'He retired in {retiredYear} at {retiredAge}, with {careerGamesWord} in the {leagueShort}.', 'He stopped in {retiredYear}, at {retiredAge}. {careerGamesWord} was all the {leagueShort} he got.',
  ]),
  ...line('retired', 'outside', [
    'He retired in {retiredYear} without playing in the {leagueShort}.', 'He stopped playing in {retiredYear}, at {retiredAge}. He never played in the {leagueShort}.',
  ]),
  ...line('retired', null, ['He retired in {retiredYear}.', 'He stopped playing in {retiredYear}.']),
]

/* ── No season to talk about: the career line, or that nobody has him ── */
const TOTALS_POOL: ContentVariant[] = [
  ...line('totals', 'goalie', ['He has won {careerWins} of his {careerGp} games.', 'He has {careerWins} wins and {careerShutouts} in {careerGp} games.', 'His career line is {careerGp} games, {careerWins} wins, {careerShutouts}.']),
  ...line('totals', null, [
    'His career line is {careerGp} games, {careerG} goals, {careerPts} points.', 'He has {careerG} goals and {careerA} assists in {careerGp} games.',
    'In {careerGp} games he has {careerPts} points.', 'He has {careerPts} points in {careerGp} games.',
  ]),
]

const UNATTACHED_POOL: ContentVariant[] = line('unattached', null, ['He has no club at the moment.', 'He is without a club.', 'Right now he is a free agent.'])

/* ═════════════════════════════ detectors ═════════════════════════════ */

/** One resolved beat: which pool speaks, what it knows, where it lands. */
interface Beat {
  key: string
  pool: ContentVariant[]
  ctx: ContentCtx
  slots: Record<string, string>
  /** Which paragraph this sentence belongs to. */
  para: number
  /** When there is more to say than room, the low ones go. */
  weight: number
}

/** A life in a few sentences: past this it is a list again. */
const MAX_SENTENCES = 9

/** Career sums over seasons played in the league this save plays. */
export interface BioCareerTotals {
  seasons: number
  gamesPlayed: number
  goals: number
  assists: number
  points: number
  wins: number
  shutouts: number
}

export function bioCareerTotals(seasons: BioSeason[]): BioCareerTotals {
  let gamesPlayed = 0, goals = 0, assists = 0, wins = 0, shutouts = 0
  const years = new Set<number>()
  for (const s of seasons) {
    if (!s.top) continue
    years.add(s.year)
    gamesPlayed += s.gamesPlayed
    goals += s.goals
    assists += s.assists
    wins += s.wins
    shutouts += s.shutouts
  }
  return { seasons: years.size, gamesPlayed, goals, assists, points: goals + assists, wins, shutouts }
}

const lengthOf = (s: BioSeason): number => s.length ?? 82

/**
 * Did he actually become somebody in this league? A genuine scoring season, a long career of being wanted, or a
 * starter's win column.
 */
function becameProducer(position: BiographyFacts['position'], tops: BioSeason[], totals: BioCareerTotals): boolean {
  if (position === 'G') return totals.wins >= 150
  const best = tops.reduce((m, s) => Math.max(m, points(s)), 0)
  return best >= 55 || totals.points >= 400 || totals.gamesPlayed >= 800
}

/**
 * The breakout: the FIRST season that cleared his previous best by half again and landed somewhere a reader would
 * call a real season. It has to hold per game too: a full year after a short one is not a jump.
 */
function findBreakout(tops: BioSeason[], position: BiographyFacts['position']): { s: BioSeason; priorBest: number } | null {
  let best = 0, bestRate = 0
  const floor = position === 'G' ? 25 : position === 'D' ? 35 : 45
  for (let i = 0; i < tops.length; i++) {
    const s = tops[i]!
    const val = position === 'G' ? s.wins : points(s)
    const rate = val / lengthOf(s)
    if (i > 0 && best > 0 && val >= floor && val >= best * 1.5 && rate >= bestRate * 1.35) return { s, priorBest: best }
    best = Math.max(best, val)
    bestRate = Math.max(bestRate, rate)
  }
  return null
}

/** Best season by the measure that fits the position; needs a real sample. */
function findPeak(tops: BioSeason[], position: BiographyFacts['position']): BioSeason | null {
  const eligible = tops.filter((s) => s.gamesPlayed >= (position === 'G' ? 20 : 30))
  if (eligible.length === 0) return null
  const score = (s: BioSeason): number => (position === 'G' ? s.wins * 100 + s.shutouts : points(s))
  return eligible.reduce((best, s) => (score(s) > score(best) ? s : best))
}

/** A season that stopped short with a full one on each side. A short league year is not one. */
function findThinYear(tops: BioSeason[]): BioSeason | null {
  for (let i = 1; i < tops.length - 1; i++) {
    const [prev, cur, next] = [tops[i - 1]!, tops[i]!, tops[i + 1]!]
    if (next.year - prev.year !== 2) continue
    if (cur.gamesPlayed <= lengthOf(cur) * 0.45 && prev.gamesPlayed >= lengthOf(prev) * 0.8 && next.gamesPlayed >= lengthOf(next) * 0.8) return cur
  }
  return null
}

interface ClubStop { club: string; seasons: number; games: number; from: number; to: number }

function clubStops(tops: BioSeason[]): ClubStop[] {
  const out = new Map<string, ClubStop>()
  for (const s of tops) {
    if (!s.clubShort) continue
    const e = out.get(s.clubShort) ?? { club: s.clubShort, seasons: 0, games: 0, from: s.year, to: s.year }
    e.seasons++; e.games += s.gamesPlayed; e.to = s.year
    out.set(s.clubShort, e)
  }
  return [...out.values()].sort((a, b) => a.from - b.from)
}

/* ═════════════════════════════ words ═════════════════════════════ */

const count = (n: number, one: string, many = `${one}s`): string => `${commas(n)} ${n === 1 ? one : many}`
const spelled = (n: number, one: string, many = `${one}s`): string => `${spell(n)} ${n === 1 ? one : many}`
const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${spell(n)} times`)
const svWords = (v: number): string => `.${String(Math.round(v * 1000)).padStart(3, '0')}`
const list = (xs: string[]): string => (xs.length <= 1 ? xs[0] ?? '' : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

/** An honour as a thing a man can win: "the QMJHL scoring title", not "the QMJHL scoring champion". */
function awardWords(name: string): string {
  if (/all-star team$/i.test(name)) return `a place on the ${name}`
  return `the ${name.replace(/scoring champion$/, 'scoring title').replace(/( MVP| top (?:goaltender|defenseman|rookie|scorer))$/, '$1 award')}`
}

/** "the Hart Trophy in 2027 and 2029", the most often won first. */
function honourList(awards: BioAward[]): string[] {
  // Two or three different ones from the same year share it: "the MVP award and the scoring title in 2027".
  const oneYear = new Set(awards.map((a) => a.year))
  if (awards.length <= 3 && oneYear.size === 1 && awards[0]?.year !== undefined && new Set(awards.map((a) => a.award)).size === awards.length) {
    return [`${list(awards.map((a) => awardWords(a.award)))} in ${awards[0].year}`]
  }
  const by = new Map<string, number[]>()
  for (const a of awards) by.set(a.award, [...(by.get(a.award) ?? []), ...(a.year !== undefined ? [a.year] : [])])
  return [...by.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([name, years]) => {
      const dated = [...new Set(years)].sort((x, y) => x - y)
      return `${awardWords(name)}${dated.length > 0 ? ` in ${list(dated.map(String))}` : ''}`
    })
}

/** "gold at the 2026 Olympics", or the count when there are too many to name. */
function medalList(awards: BioAward[]): string | null {
  const medals = awards.flatMap((a) => {
    const m = /^(.*) (Gold|Silver|Bronze)$/.exec(a.award)
    return m ? [{ event: m[1] === 'Olympic' ? 'Olympics' : m[1]!, metal: m[2]!.toLowerCase(), year: a.year }] : []
  })
  if (medals.length === 0) return null
  if (medals.length <= 2) return list(medals.map((m) => `${m.metal} at the ${m.year !== undefined ? `${m.year} ` : ''}${m.event}`))
  const n = (metal: string): number => medals.filter((m) => m.metal === metal).length
  return list((['gold', 'silver', 'bronze'] as const).filter((m) => n(m) > 0).map((m) => (n(m) === 1 ? `one ${m} medal` : `${spell(n(m))} ${m} medals`)))
}

/** The first two words of a sentence, lowercased: the sameness key. */
export function bioOpening(sentence: string): string {
  return sentence.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).join(' ')
}

/**
 * Turn a beat into a sentence, picking again when it opens on the same two words as an earlier one. Variety is a
 * preference and the fact is the requirement: if everything collides, the first one that rendered goes in.
 */
function word(beat: Beat, rng: Rng, ledger: ContentUse[], openings: Set<string>): { text: string; variantId: string } | null {
  let fallback: { text: string; variantId: string } | null = null
  for (let attempt = 0; attempt < 4; attempt++) {
    const v = selectVariant({ pool: beat.pool, ctx: beat.ctx, rng, ledger, year: 0 })
    if (v === null) break
    markUsed(ledger, v.id, 0, attempt)
    const text = cap(renderTemplate(v.text, beat.slots))
    // An unfilled slot is a bug, not a sentence: drop it rather than ship it.
    if (/\{[a-zA-Z0-9_.]+\}/.test(text)) continue
    if (fallback === null) fallback = { text, variantId: v.id }
    const key = bioOpening(text)
    if (openings.has(key)) continue
    openings.add(key)
    return { text, variantId: v.id }
  }
  if (fallback !== null) openings.add(bioOpening(fallback.text))
  return fallback
}

/* ═════════════════════════════ the build ═════════════════════════════ */

/**
 * Write the man's biography from what the game has recorded. Returns null when there is nothing honest to say.
 *
 * The career's shape decides what it is about: a goalie is told in wins, a defender by what he is out there for, a
 * man on his sixth club by the clubs, a retired one from the end, a kid by his last season in junior. What does not
 * matter for that shape has a low weight and falls off first.
 */
export function buildBiography(facts: BiographyFacts): BiographyView | null {
  const nameParts = facts.name.trim().split(/\s+/)
  const last = nameParts.length > 1 ? nameParts.slice(1).join(' ') : facts.name
  const goalie = facts.position === 'G'
  const retired = facts.retiredYear !== undefined
  const gaps = facts.gaps ?? []

  const tops = facts.seasons.filter((s) => s.top && s.gamesPlayed > 0)
  const totals = bioCareerTotals(facts.seasons)
  const producer = becameProducer(facts.position, tops, totals)
  const stops = clubStops(tops)
  /** Every season has a club to its name and none is missing: only then may a sentence say "never" or "all". */
  const whole = facts.historyKnown && gaps.length === 0 && tops.every((s) => s.clubShort)
  const ageIn = (year: number): number => Math.max(15, facts.age - Math.max(0, (facts.ageYear ?? facts.currentYear) - year))
  const cur = facts.current !== undefined && facts.current.gamesPlayed > 0 ? facts.current : undefined
  const playingInLeague = cur !== undefined && cur.top
  /** An empty record proves a debut only for a man young enough that no unrecorded career can hide behind him. */
  const trueRookie = tops.length === 0 && (facts.historyKnown ? gaps.length === 0 : facts.age <= 24)

  /** A season missing between his first and his last: how many he has played is then not known, and is not said. */
  const holed = gaps.some((g) => tops.length > 0 && g > tops[0]!.year && g < tops[tops.length - 1]!.year)
  const unsaid = [...(holed ? ['{seasonsWord}', '{tenureWord}', '{possible}', '{missedWord}'] : []), ...(totals.shutouts === 0 ? ['{careerShutouts}'] : [])]

  const pim = tops.reduce((n, s) => n + (s.penaltyMinutes ?? 0), 0)
  const shared: Record<string, string> = {
    last, name: facts.name, posWord: posWord(facts.position), age: String(facts.age),
    aAge: `${/^(8|11|18|8\d)$/.test(String(facts.age)) ? 'an' : 'a'} ${facts.age}-year-old`,
    birthplace: facts.birthplace ?? '', nationality: (facts.nationality ?? '').replace(/^(United States|Netherlands)$/, 'the $1'), leagueShort: facts.leagueShort,
    height: facts.heightCm !== undefined ? heightLabel(facts.heightCm) : '',
    weight: facts.weightKg !== undefined ? String(Math.round(facts.weightKg * 2.20462)) : '',
    seasonsWord: spelled(totals.seasons, 'season'), firstYear: String(tops[0]?.year ?? ''), lastYear: String((tops[tops.length - 1]?.year ?? 0) + 1),
    careerGp: commas(totals.gamesPlayed), careerG: commas(totals.goals), careerA: commas(totals.assists), careerPts: commas(totals.points),
    careerGoalsWord: count(totals.goals, 'goal'), careerWins: commas(totals.wins), careerShutouts: count(totals.shutouts, 'shutout'), careerPim: commas(pim), careerGamesWord: count(totals.gamesPlayed, 'game'),
    clubShort: facts.clubShort ?? '', clubCity: facts.clubCity ?? facts.clubShort ?? '',
  }
  const beats: Beat[] = []
  const say = (key: string, pool: ContentVariant[], c: string | null, para: number, weight: number, slots: Record<string, string> = {}, ctx: ContentCtx = {}): void => {
    const all: Record<string, string> = { ...shared, ...slots }
    // "0 goals" is left out wherever another sentence of the same class can do without it.
    const zero = (v: ContentVariant): boolean => [...v.text.matchAll(/\{(\w+)\}/g)].some((m) => /^0( |$)/.test(all[m[1]!] ?? ''))
    const sayable = pool.filter((v) => !unsaid.some((u) => v.text.includes(u)))
    const clean = sayable.filter((v) => !zero(v) || !sayable.some((o) => o.conditions?.['c'] === v.conditions?.['c'] && !zero(o)))
    beats.push({ key, pool: clean, para, weight, ctx: { ...ctx, ...(c !== null ? { c } : {}) }, slots: all })
  }

  /* ── where he came from, and how he got in ── */

  const place = (facts.birthplace ?? '').length > 0
  const nation = (facts.nationality ?? '').length > 0
  // Said only of a man who is not playing right now: a man in mid-season has a season to open on.
  const unknown = !facts.historyKnown && facts.age >= 25 && !playingInLeague && tops.length === 0
  /** He was a grown player before the first season anybody filed: no debut, no "only club", no whole career. */
  const older = !facts.historyKnown && tops.length > 0
  const settled = !older && totals.seasons >= 4 && totals.gamesPlayed >= 150
  say('origin', ORIGIN_POOL,
    unknown ? 'unknown'
      : retired && tops.length > 0 && !older ? (place ? 'retired' : nation ? 'nationRetired' : null)
        : !place ? (nation ? 'nation' : null)
          : settled ? (goalie ? 'goalie' : (facts.heightCm ?? 185) <= 175 ? 'small' : 'vet')
            : (facts.heightCm ?? 185) >= 196 && facts.weightKg !== undefined ? 'big' : 'young',
    0, 100)

  const d = facts.draft
  if (d !== undefined && d.year > 0 && ((d.club ?? '').length > 0 || (d.overall ?? 0) > 0)) {
    const overall = d.overall ?? 0
    const round = d.round ?? (overall > 0 ? Math.max(1, Math.ceil(overall / 32)) : 0)
    const draftClub = d.club ?? ''
    say('draft', DRAFT_POOL,
      draftClub === '' ? 'noclub' : overall === 1 ? 'first' : overall > 0 && round <= 1 ? 'high' : overall > 0 && round >= 3 && producer ? 'steal' : overall > 0 ? 'late' : 'club',
      0, overall > 0 && overall <= 10 ? 80 : producer || totals.seasons < 6 ? 70 : 50, {
        draftYear: String(d.year), round: String(round), roundOrdinal: ordinal(round), overall: String(overall),
        overallBefore: String(Math.max(0, overall - 1)), ordinalOverall: ordinal(overall), draftClub,
      })
    const wore = stops.some((s) => s.club === draftClub) || (cur?.top && cur.clubShort === draftClub) || facts.clubShort === draftClub
    if (draftClub && facts.historyKnown && tops.length > 0 && whole && !wore) say('draftNeverPlayed', DRAFT_NEVER_PLAYED_POOL, null, 0, overall > 0 && overall <= 40 ? 45 : 20)
  } else if (facts.historyKnown && facts.age >= 23 && tops.length > 0) {
    say('undrafted', UNDRAFTED_POOL, producer ? 'made' : null, 0, producer ? 75 : 45)
  }

  /* ── the rise ── */

  const br = findBreakout(tops, facts.position)
  const peak = findPeak(tops, facts.position)
  const seasonSlots = (s: BioSeason, k: string): Record<string, string> => ({
    [`${k}Season`]: bioSeasonLabel(s.year), [`${k}Club`]: s.clubShort, [`${k}Age`]: String(ageIn(s.year)), [`${k}Games`]: count(s.gamesPlayed, 'game'),
    [`${k}G`]: String(s.goals), [`${k}A`]: String(s.assists), [`${k}Pts`]: String(points(s)), [`${k}Wins`]: String(s.wins),
    [`${k}Shutouts`]: count(s.shutouts, 'shutout'), [`${k}Sv`]: s.savePct !== undefined ? svWords(s.savePct) : '',
    [`${k}PtsWord`]: count(points(s), 'point'), [`${k}WinsWord`]: count(s.wins, 'win'),
  })
  /** The filed season he has just finished, when he is not playing a new one: "now" is about that one. */
  const lastTop = tops[tops.length - 1]
  const justDone = !retired && !cur && lastTop !== undefined && lastTop.year >= facts.currentYear - 1 ? lastTop : undefined

  if (tops.length > 0) {
    const debut = tops[0]!
    const debutAge = ageIn(debut.year)
    // A short career whose first season was its best tells that season once.
    const sameSeason = peak?.year === debut.year && tops.length <= 3 && !(justDone && justDone.year === peak.year) && (tops.length > 1 || cur)
    if (debut.clubShort && debut !== justDone && !older && !sameSeason) {
      say('debut', DEBUT_POOL, debut.gamesPlayed <= 12 ? 'look' : debutAge <= 19 ? 'teen' : debutAge >= 25 ? 'late' : null, 1,
        debutAge <= 19 || debutAge >= 25 ? 60 : totals.seasons <= 5 ? 50 : 30, seasonSlots(debut, 'debut'))
    }
    if (br && br.s.clubShort && !older) {
      const breakAge = ageIn(br.s.year)
      say('breakout', BREAKOUT_POOL, goalie ? 'goalie' : peak && peak.year === br.s.year ? 'best' : breakAge >= 26 ? 'late' : null, 1,
        peak && peak.year === br.s.year ? 78 : 58, { ...seasonSlots(br.s, 'break'), priorBest: String(br.priorBest) })
    }
    // The same season told twice is the mail-merge tell. The last one is told as "now".
    if (peak && peak.clubShort && br?.s.year !== peak.year && !(justDone && justDone.year === peak.year) && (tops.length > 1 || cur) && !(older && tops.length < 4)) {
      const pts = points(peak)
      say('peak', PEAK_POOL,
        goalie ? (peak.savePct !== undefined ? 'goalieSv' : 'goalie')
          : pts >= 95 ? 'hundred' : peak.goals >= 40 ? 'goals' : pts <= 30 && tops.length >= 5 ? 'modest' : null,
        1, 77, seasonSlots(peak, 'peak'))
    }
    const shots = tops.filter((s) => s.savePct !== undefined)
    const known = knownFor(facts, tops, totals, pim, holed)
    if (known) {
      const possible = tops.reduce((n, s) => n + lengthOf(s), 0)
      say('known', retired ? KNOWN_PAST_POOL : KNOWN_POOL, known, 1, known === 'iron' || known === 'rough' ? 56 : 54, {
        possible: commas(possible), missedWord: count(Math.max(0, possible - totals.gamesPlayed), 'game'),
        careerSv: shots.length > 0 ? svWords(shots.reduce((n, s) => n + s.savePct! * s.gamesPlayed, 0) / shots.reduce((n, s) => n + s.gamesPlayed, 0)) : '',
      })
    }
  } else if (!playingInLeague && !retired) {
    const outside = facts.seasons.filter((s) => !s.top && s.gamesPlayed > 0)
    const jr = outside[outside.length - 1]
    // When the opening has already said nobody has a record of him, a second way of saying it is not a second fact.
    if (jr !== undefined || !unknown) {
      const jrClub = jr ? jr.clubFull ?? `the ${jr.clubShort}` : ''
      const words = (s: BioSeason): string => s.leagueWords ?? `the ${s.league}`
      say('prospect', PROSPECT_POOL, jr ? ((goalie ? jr.wins : points(jr)) === 0 ? 'blank' : goalie ? 'goalie' : 'skater') : null, 1, 90, jr ? { ...seasonSlots(jr, 'jr'), jrClub, jrLeague: words(jr) } : {})
      const prev = jr ? outside.find((s) => s.year === jr.year - 1 && s.league === jr.league && s.gamesPlayed >= 20) : undefined
      if (jr && prev && !goalie && jr.gamesPlayed >= 20 && points(prev) > 0) say('prospectMore', PROSPECT_MORE_POOL, points(jr) > points(prev) ? 'jump' : 'before', 1, 40, seasonSlots(prev, 'jrPrev'))
      if (facts.historyKnown && gaps.length === 0 && jr) {
        const pro = new Set(outside.filter((s) => ageIn(s.year) >= 20).map((s) => s.year)).size
        say('notYet', PROSPECT_MORE_POOL, facts.age >= 25 && pro >= 3 ? 'abroad' : null, 3, 30, { proSeasonsWord: spelled(pro, 'season') })
      }
    }
  }

  /* ── clubs, honours, people ── */

  const lastMove = facts.moves[facts.moves.length - 1]
  /** Signing with the club that drafted him is how every career starts, not a move. */
  const firstDeal = lastMove?.via === 'signing' && lastMove.toClubShort === facts.draft?.club && stops.every((s) => s.club === lastMove.toClubShort)
  const freshMove = lastMove !== undefined && !retired && !firstDeal && lastMove.year >= facts.currentYear - 1
  const named = tops.every((s) => s.clubShort)
  if (stops.length === 1 && named && !tops.some((s) => s.moved) && !cur?.moved && totals.seasons >= 5 && whole && !freshMove && (facts.clubShort === undefined || facts.clubShort === stops[0]!.club)) {
    say('oneClub', ONE_CLUB_POOL, retired ? 'retired' : null, 1, 66, { clubShort: stops[0]!.club })
  } else if (freshMove && lastMove.via !== undefined && lastMove.via !== 'draft' && (tops.length > 0 || playingInLeague)) {
    const via = lastMove.via === 'trade' ? (lastMove.fromClubShort ? 'traded' : 'tradedTo') : lastMove.via === 'waiver' ? 'waiver' : 'signed'
    if (lastMove.via !== 'expansion') {
      say('movement', MOVEMENT_POOL, via, 1, 64, { lastMoveYear: String(lastMove.year), lastMoveClub: lastMove.toClubShort, lastMoveFrom: lastMove.fromClubShort ?? '' })
    }
  }
  if (stops.length >= 2 && !older && !beats.some((b) => b.key === 'movement')) {
    if (holed && stops.length <= 3 && named && stops.every((s, i) => i === 0 || s.from >= stops[i - 1]!.to)) {
      say('movement', MOVEMENT_POOL, retired ? 'trailYearsRetired' : 'trailYears', 1, 62, { trail: list(stops.map((s) => `the ${s.club} (${s.from}–${s.to + 1})`)) })
    } else if (!holed && stops.length <= 4 && named) {
      const trail = list(stops.map((s, i) => `${i === 0 ? spelled(s.seasons, 'season') : spell(s.seasons)} with the ${s.club}`))
      say('movement', MOVEMENT_POOL, retired ? 'trailRetired' : 'trail', 1, 62, { trail, Trail: cap(trail) })
    } else {
      const long = [...stops].sort((a, b) => b.games - a.games)[0]!
      say('movement', MOVEMENT_POOL, 'many', 1, 62, { clubCountWord: spell(stops.length), ClubCountWord: cap(spell(stops.length)), longClub: long.club, longGames: count(long.games, 'game') })
    }
  } else if (stops.length >= 2 && facts.clubShort !== undefined && named) {
    const here = stops.find((s) => s.club === facts.clubShort)
    // (without a break: a man who came back has not been here since his first stint)
    if (here && here.seasons >= 4 && here.to === lastTop?.year && tops.every((s) => s.year < here.from || s.clubShort === here.club)) say('tenure', TENURE_POOL, null, 1, 25, { tenureStart: String(here.from), tenureWord: spell(here.seasons) })
  }

  const league = facts.awards.filter((a) => a.kind !== 'intl')
  const intl = facts.awards.filter((a) => a.kind === 'intl')
  if (league.length > 0) {
    const names = honourList(league)
    say('awards', AWARD_POOL, league.length === 1 ? 'one' : null, 2, 90, { awardList: list(names.slice(0, 3)) })
  }
  if (facts.cups > 0) {
    const won = facts.cupsWon ?? []
    const lastCup = won[won.length - 1]
    say('cups', CUP_POOL, facts.cups === 1 ? (lastCup ? 'dated' : null) : lastCup ? 'moreDated' : 'more', 2, 85, {
      cupTimes: times(facts.cups), cupsWord: spell(facts.cups), cupClub: lastCup?.clubShort ?? '', cupYear: String(lastCup?.year ?? ''),
    })
  }
  const r = facts.recordsHeld[0]
  if (r) {
    const career = /career/.test(r.label)
    say('record', RECORD_POOL, career ? 'career' : 'season', 2, 88, { recordLabel: r.label, recordValue: r.value.replace(/ [a-z]+$/, ''), recordSeason: bioSeasonLabel(r.year) })
  }
  const medals = nation ? medalList(intl) : null
  if (medals) say('intl', INTL_POOL, 'medals', 2, 57, { medalList: medals })
  else if (facts.intl !== undefined && facts.intl.apps >= 20 && nation) say('intl', INTL_POOL, null, 2, 22, { intlApps: String(facts.intl.apps) })

  const record = facts.clubRecord ?? []
  if (record.length > 0) {
    const order = ['tradeRequest', 'captaincy', 'shopped', 'feud', 'confrontation'] as const
    const pick = [...record].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.year - a.year)[0]!
    const other = pick.other ?? ''
    if (pick.kind !== 'feud' || other) {
      say('clubRecord', CLUB_RECORD_POOL, null, 2, pick.kind === 'captaincy' || pick.kind === 'tradeRequest' ? 65 : 28,
        { relYear: String(pick.year), relClub: pick.clubShort, other }, { rel: pick.kind, hasOther: other.length > 0 })
    }
  }
  const thin = findThinYear(tops)
  if (thin !== null && thin.year !== peak?.year) say('thinYear', THIN_YEAR_POOL, null, 1, 26, seasonSlots(thin, 'thin'))

  /* ── where he stands ── */

  if (retired) {
    const end = facts.retiredYear!
    const fin = lastTop !== undefined && lastTop.year === end && lastTop.clubShort ? lastTop : undefined
    const slots = { retiredYear: String(end + 1), retiredAge: String(ageIn(end)), finalSeason: '' }
    if (tops.length === 0) say('retired', RETIRED_POOL, facts.historyKnown && gaps.length === 0 ? 'outside' : null, 3, 95, slots)
    else {
      const pool = fin ? RETIRED_POOL : RETIRED_POOL.filter((v) => !v.text.includes('{final'))
      if (older) {
        say('retired', RETIRED_POOL, 'late', 3, 95, {
          ...slots, bookSeason: bioSeasonLabel(tops[0]!.year),
          bookLine: `${count(totals.gamesPlayed, 'game')} and ${goalie ? count(totals.wins, 'win') : count(totals.points, 'point')}`,
        })
      } else say('retired', pool, totals.gamesPlayed < 10 ? 'few' : goalie ? 'goalie' : 'skater', 3, 95, { ...slots, ...(fin ? seasonSlots(fin, 'final') : {}) })
    }
  } else {
    const latest = justDone ?? [...tops].reverse().find((s) => s.gamesPlayed >= lengthOf(s) * 0.5)
    if (!goalie && peak && latest && ageIn(latest.year) >= 31 && latest.year > peak.year + 1 && points(peak) >= 40 &&
      latest.gamesPlayed >= lengthOf(latest) * 0.5 && points(latest) * 2 < points(peak)) {
      say('decline', DECLINE_POOL, null, 3, 68, { ...seasonSlots(peak, 'peak'), ...seasonSlots(latest, 'last') })
    }
    if (cur) {
      const pts = cur.goals + cur.assists
      say('now', NOW_POOL, !cur.top ? (cur.leagueWords && cur.clubFull ? 'elsewhere' : null) : cur.moved ? (goalie ? 'movedGoalie' : 'moved') : trueRookie ? (goalie ? 'rookieGoalie' : 'rookie') : goalie ? 'goalie' : null, 3, 95, {
        clubShort: cur.clubShort, curGames: count(cur.gamesPlayed, 'game'), curG: String(cur.goals), curA: String(cur.assists), curWins: String(cur.wins),
        curWinsWord: count(cur.wins, 'win'), curPtsWord: count(pts, 'point'), curLeague: cur.leagueWords ?? '', curClubFull: cur.clubFull ?? '',
      })
    } else if (justDone && justDone.clubShort && !beats.some((b) => b.key === 'decline')) {
      const best = peak?.year === justDone.year && !older && tops.length > 2 && br?.s.year !== justDone.year
      if (br?.s.year !== justDone.year) say('now', NOW_POOL, justDone.moved ? (goalie ? 'doneMovedGoalie' : 'doneMoved') : goalie ? (best ? 'doneBestGoalie' : justDone.wins === 0 ? 'doneBlankGoalie' : 'doneGoalie') : best ? 'doneBest' : points(justDone) === 0 ? 'doneBlank' : 'done', 3, 92, seasonSlots(justDone, 'last'))
    } else if (tops.length > 0 && totals.gamesPlayed >= 200 && !justDone) {
      say('totals', TOTALS_POOL, goalie ? 'goalie' : null, 3, 60)
    }
    const away = [...facts.seasons].reverse().find((s) => !s.top && s.gamesPlayed > 0 && s.clubFull && s.leagueWords)
    if (!cur && !justDone && tops.length > 0 && away && away.year >= facts.currentYear - 1) {
      say('now', NOW_POOL, 'doneElsewhere', 3, 92, { ...seasonSlots(away, 'last'), lastClubFull: away.clubFull!, lastLeague: away.leagueWords! })
    }
    if (facts.clubShort === undefined && tops.length > 0) say('unattached', UNATTACHED_POOL, null, 3, 64)
    if (facts.injury !== undefined && facts.injury.days > 0) say('injuryNow', INJURY_NOW_POOL, null, 3, 70, { injury: facts.injury.description, time: injurySpell(facts.injury.days) })
  }

  /* ── word it ── */

  const kept = new Set([...beats].sort((a, b) => b.weight - a.weight).slice(0, MAX_SENTENCES))
  const rng = new Rng(hashId(facts.playerId) ^ 0x51ab)
  const ledger: ContentUse[] = []
  const openings = new Set<string>()
  const paras: string[][] = [[], [], [], []]
  const fired: string[] = []
  const variantIds: string[] = []
  for (const beat of [...beats].sort((a, b) => a.para - b.para)) {
    // the never-played line leans on the draft line before it
    if (!kept.has(beat) || (beat.key === 'draftNeverPlayed' && !fired.includes('draft'))) continue
    const out = word(beat, rng, ledger, openings)
    if (out === null) continue
    paras[beat.para]!.push(out.text)
    fired.push(beat.key)
    variantIds.push(out.variantId)
  }
  const paragraphs = paras.map((p) => p.join(' ')).filter((p) => p.length > 0)
  if (paragraphs.length === 0) return null
  return { paragraphs, beats: fired, variantIds }
}

/** What he is out there for, when the record is long enough to say and says it plainly. */
function knownFor(facts: BiographyFacts, tops: BioSeason[], totals: BioCareerTotals, pim: number, holed: boolean): string | null {
  const gp = totals.gamesPlayed
  if (facts.position === 'G') return gp >= 100 && tops.some((s) => s.savePct !== undefined) ? 'goalie' : null
  if (gp < 200 || tops.length < 3) return null
  const possible = tops.reduce((n, s) => n + lengthOf(s), 0)
  const ppg = totals.points / gp
  if (pim / gp >= 1.4) return 'rough'
  if (!holed && tops.length >= 6 && gp >= possible * 0.96 && gp <= possible) return 'iron'
  if (facts.position === 'D') return ppg >= 0.55 ? 'puckMover' : ppg <= 0.22 ? 'defender' : null
  if (ppg >= 0.35 && totals.goals >= totals.assists) return 'shooter'
  if (ppg >= 0.5 && totals.assists >= totals.points * 0.68) return 'passer'
  return null
}

/** Every authored pool, for the content audit. */
export const BIOGRAPHY_POOLS: Record<string, ContentVariant[]> = {
  origin: ORIGIN_POOL,
  draft: DRAFT_POOL,
  draftNeverPlayed: DRAFT_NEVER_PLAYED_POOL,
  undrafted: UNDRAFTED_POOL,
  debut: DEBUT_POOL,
  breakout: BREAKOUT_POOL,
  peak: PEAK_POOL,
  known: KNOWN_POOL,
  knownPast: KNOWN_PAST_POOL,
  awards: AWARD_POOL,
  cups: CUP_POOL,
  record: RECORD_POOL,
  movement: MOVEMENT_POOL,
  oneClub: ONE_CLUB_POOL,
  tenure: TENURE_POOL,
  thinYear: THIN_YEAR_POOL,
  decline: DECLINE_POOL,
  now: NOW_POOL,
  injuryNow: INJURY_NOW_POOL,
  prospect: PROSPECT_POOL,
  prospectMore: PROSPECT_MORE_POOL,
  intl: INTL_POOL,
  clubRecord: CLUB_RECORD_POOL,
  retired: RETIRED_POOL,
  totals: TOTALS_POOL,
  unattached: UNATTACHED_POOL,
}
