/**
 * The user GM's place in the game's history (docs/GM-CAREER-AUDIT.md, gaps 4
 * and 5): where he stands against the Hall's builder bar, and the two letters
 * he gets when the committee calls his name (the vote in June, the night in
 * November). The Hall used to elect him like any AI builder, under his last
 * club's name only, and never told him.
 *
 * Pure, deterministic and JSON-safe: plain facts in, words out. Variant pools
 * at equal specificity; selection is `pickStable` on the class year.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderTemplate } from '@engine/story/contentEngine'
import { pickStable, prosaicList } from '@engine/story/prose'
import { BUILDER_BAR, BUILDER_PER_CUP, BUILDER_PER_SEASON } from '@engine/story/hall'

export interface GMHallFacts {
  name: string
  seasons: number
  /** Clubs he ran, in order. */
  clubs: string[]
  cups: number
  wins: number
  losses: number
  playoffApps: number
  /** His best draft pick by NHL games, if one has played. */
  draftee: { name: string; gp: number } | null
  classYear: number
  /** "November 14" style date of the night. */
  dateWords: string
}

/** Where his career stands against the builder bar. */
export function gmHallStanding(seasons: number, cups: number): { score: number; bar: number; perSeason: number; perCup: number; seasonsToBar: number } {
  const score = seasons * BUILDER_PER_SEASON + cups * BUILDER_PER_CUP
  return {
    score,
    bar: BUILDER_BAR,
    perSeason: BUILDER_PER_SEASON,
    perCup: BUILDER_PER_CUP,
    seasonsToBar: Math.max(0, Math.ceil((BUILDER_BAR - score) / BUILDER_PER_SEASON)),
  }
}

const cupWords = (n: number): string => n === 1 ? 'a Cup' : n === 2 ? 'two Cups' : n === 3 ? 'three Cups' : `${n} Cups`

/** "the Flames" / "the Flames and the Penguins". */
function clubWords(clubs: string[]): string {
  return prosaicList(clubs.map((c) => `the ${c}`))
}

const VOTE_POOL: ContentVariant[] = [
  { id: 'hv.cup.a', conditions: { cups: true }, text: `The selection committee met this morning and your name was on the builders' line. {seasons} seasons, {clubs}, {cupWords}. The induction is {date}. They want a speech, and they mean it about the time limit.` },
  { id: 'hv.cup.b', conditions: { cups: true }, text: `You're going into the Hall. The committee voted you in as a builder: {seasons} seasons running {clubs}, {record}, {cupWords}. Induction night is {date}. Somebody from the Hall will call about the jacket size.` },
  { id: 'hv.long.a', conditions: { cups: false }, text: `The selection committee met this morning and your name was on the builders' line. {seasons} seasons, {clubs}, {apps} trips to the playoffs. Nobody stays in this chair that long by accident. The induction is {date}.` },
  { id: 'hv.long.b', conditions: { cups: false }, text: `You're going into the Hall. The committee voted you in as a builder for {seasons} seasons running {clubs}: {record}, {apps} playoff springs. Induction night is {date}.` },
]

const NIGHT_POOL: ContentVariant[] = [
  { id: 'hn.a', conditions: {}, text: `They hung your plaque tonight: {line}. {drafteeLine}You thanked the scouts first, which the room liked.` },
  { id: 'hn.b', conditions: {}, text: `Induction night. The plaque reads {line}. {drafteeLine}The speech ran long. Nobody minded.` },
]

const NIGHT_DRAFTEE: ContentVariant[] = [
  { id: 'hd.a', conditions: {}, text: `{draftee} was in the third row; {gp} NHL games since you took him. ` },
  { id: 'hd.b', conditions: {}, text: `{draftee} came, {gp} NHL games after the day you called his name. ` },
]

/** The plaque line across every club he ran (hall.ts writes one club only). */
export function gmPlaqueLine(f: Pick<GMHallFacts, 'seasons' | 'clubs' | 'cups'>): string {
  const cups = f.cups === 0 ? '' : f.cups === 1 ? ', one Cup' : `, ${f.cups} Cups`
  return `${f.seasons} seasons as general manager of ${clubWords(f.clubs)}${cups}`
}

function slots(f: GMHallFacts): Record<string, string> {
  return {
    seasons: String(f.seasons),
    clubs: clubWords(f.clubs),
    cupWords: cupWords(f.cups),
    record: `${f.wins}-${f.losses}`,
    apps: String(f.playoffApps),
    date: f.dateWords,
    line: gmPlaqueLine(f),
  }
}

/** The June letter: the committee voted him in. */
export function gmHallVoteMail(f: GMHallFacts): { headline: string; body: string } {
  const v = pickStable(VOTE_POOL, { cups: f.cups > 0 }, `gmhall|vote|${f.classYear}`)
  return {
    headline: `You're in: the Hall's class of ${f.classYear}`,
    body: v ? renderTemplate(v.text, slots(f)) : `The committee voted you into the Hall as a builder. Induction is ${f.dateWords}.`,
  }
}

/** The November letter: the night itself. */
export function gmHallNightMail(f: GMHallFacts): { headline: string; body: string } {
  const d = f.draftee && f.draftee.gp > 0 ? pickStable(NIGHT_DRAFTEE, {}, `gmhall|draftee|${f.classYear}`) : null
  const drafteeLine = d && f.draftee ? renderTemplate(d.text, { draftee: f.draftee.name, gp: String(f.draftee.gp) }) : ''
  const v = pickStable(NIGHT_POOL, {}, `gmhall|night|${f.classYear}`)
  return {
    headline: `${f.name} goes into the Hall`,
    body: v ? renderTemplate(v.text, { ...slots(f), drafteeLine }) : `They hung your plaque tonight: ${gmPlaqueLine(f)}.`,
  }
}
