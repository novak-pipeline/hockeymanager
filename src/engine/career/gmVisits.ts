/**
 * THE GM IN THE STANDS (docs/SCOUTING-FUN.md §6): the GM picks a draft kid and
 * goes to his next game, with one of his own scouts beside him.
 *
 * What it is worth is a look like any other, nothing special about the GM's
 * seat: a scout who may never have seen the kid files on him, and the file
 * fills a little (GM_LOOK), only as far as that many different eyes can fill it
 * (knowledgeCapFor). It goes through the same functions a scout's own trip does,
 * so the shared blind spot, the scout's own bias and the years ahead are all
 * still there, and the read can be wrong after ten nights in the building. A GM
 * who never goes loses nothing.
 *
 * PURE. The career finds the game and keeps the file; this holds the rules and
 * the words.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import type { ScoutNight } from './scoutClues'

/** Nights a GM can get away in one season. */
export const GM_TRIPS = 8
/** Points of knowledge one night adds, before the cap on different eyes. */
export const GM_LOOK = 20

/** The GM's own file: this season's count, what is booked, and the nights he saw. */
export interface GmVisits {
  year: number
  /** Nights gone to this season. */
  n: number
  /** Kids whose next game he is going to. */
  booked: string[]
  /** What he saw, by kid. */
  seen: Array<{ playerId: string; nights: Array<ScoutNight & { with: string }> }>
}

export const newGmVisits = (year: number): GmVisits => ({ year, n: 0, booked: [], seen: [] })

/** The scout who comes along: one who hasn't seen the kid, the best judge first; failing that, the one with the fewest nights. */
export function companionFor<T extends { id: string; judgment: number }>(
  free: readonly T[], saw: ReadonlySet<string>, looks: (id: string) => number,
): T | undefined {
  return [...free].sort((a, b) =>
    Number(saw.has(a.id)) - Number(saw.has(b.id)) ||
    (saw.has(a.id) ? looks(a.id) - looks(b.id) : 0) ||
    b.judgment - a.judgment || (a.id < b.id ? -1 : 1))[0]
}

const v = (id: string, text: string, first: 'yes' | 'no', text2: string): ContentVariant => ({ id, text, text2, conditions: { first } })

/** The scout's mail after the night. `first` = he had never seen the kid.
 *  Slots {name} {last} {night} (the counted line) {saw} (what he noticed) {gap} (what he hasn't seen). */
export const GM_VISIT_POOL: ContentVariant[] = [
  v('gmv.new.0', 'Our night at the {last} game', 'yes', 'That was my first look at {name}. {night}. {saw} {gap}'),
  v('gmv.new.1', '{last}: my first look', 'yes', 'I only knew {last} by name before you put me in the car. {night}. {saw} {gap}'),
  v('gmv.new.2', 'My notes on {name}', 'yes', '{night}. That\'s what the sheet says. {saw} He\'s in my book now. {gap}'),
  v('gmv.new.3', '{last}, from the seat beside you', 'yes', 'I came in with no opinion on {last}. {saw} The line, for your file: {night}. {gap}'),
  v('gmv.old.0', 'Another night on {last}', 'no', 'I knew {last} going in, so I watched him away from the puck. {night}. {saw} {gap}'),
  v('gmv.old.1', '{name}, one more time', 'no', '{night}. I had a page on him already. {saw} {gap}'),
  v('gmv.old.2', 'What I wrote down on {last}', 'no', 'You\'ve seen him for yourself now, so argue with me. {saw} {night}. {gap}'),
  v('gmv.old.3', 'The {last} game, for the file', 'no', 'I went in with notes on {last} and checked them against tonight. {night}. {saw} {gap}'),
]
