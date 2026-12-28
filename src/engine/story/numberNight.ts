/**
 * The night a number goes to the rafters (the GM's own club): which home game gets the ceremony, and what is written about it.
 * Pure. The career decides that a number is retired (retireLegendNumbers); this only gives the night a date and words.
 */
import type { ContentVariant } from './contentEngine'
import type { ClubCeremony, ClubStatusRecord } from './clubStatus'
import { titleYear } from '@engine/shared/seasonLabel'

/** Days between two ceremonies in one building. */
export const NIGHTS_APART = 14
/** A night further off than this when it is announced is mentioned again so many days before. */
export const REMIND_DAYS = 4

/** What a home game needs to say about itself. */
export interface HomeGame { id: string; day: number; played: boolean; outdoor: boolean }

/**
 * Gives every ceremony without a night its game. The first number goes up at the home opener, as clubs promise; a night that
 * raises a title banner keeps the building to itself. Each further number waits two weeks. A night already set is kept as long as its
 * game can still hold it. A ceremony that never had a date, in a season whose opener has been played, was held there (the way it
 * was before nights had dates). Returns the ceremonies that were given a night now.
 */
export function setNights(waiting: ClubCeremony[], home: readonly HomeGame[], titleNight: boolean): ClubCeremony[] {
  const games = [...home].sort((a, b) => a.day - b.day), opener = games[0], fresh: ClubCeremony[] = []
  if (!opener) return fresh
  const at = (c: ClubCeremony): HomeGame | undefined => games.find((g) => g.id === c.gameId && !g.outdoor)
  for (const c of waiting) if (!c.held && c.gameId === undefined && opener.played) c.held = true
  const taken = waiting.map(at).filter((g): g is HomeGame => !!g).map((g) => g.day)
  if (titleNight) taken.push(opener.day)
  for (const c of waiting) {
    if (c.held || at(c)) continue
    const free = games.filter((g) => !g.played && !g.outdoor)
    const g = free.find((q) => taken.every((d) => Math.abs(d - q.day) >= NIGHTS_APART)) ?? free.find((q) => !taken.includes(q.day))
    if (!g) continue
    c.gameId = g.id
    delete c.reminded
    taken.push(g.day)
    fresh.push(c)
  }
  return fresh
}

/** His record on the card: what he did here and what he did in all. Only numbers the sim holds. */
export interface NumberNight {
  storylineId: string
  playerId: string
  name: string
  number: number
  position: string
  /** He is there to walk out. False when the save no longer holds the man: then only the banner goes up. */
  here: boolean
  /** "2009 to 2028", when he was here without a break; else how many seasons. */
  years: string
  /** With this club. */
  club: Array<[string, string]>
  /** In the league, all clubs. Empty when the save does not know all of it. */
  career: Array<[string, string]>
  /** A picture of him, if there is one, and the age it is taken at. */
  faceId?: string
  age?: number
}

const num = (n: number): string => n.toLocaleString('en-US')
type Line = { games: number; goals: number; points: number; wins: number; shutouts: number }
export const nightRows = (position: string, t: Line): Array<[string, string]> => position === 'G'
  ? [['Games', num(t.games)], ['Wins', num(t.wins)], ['Shutouts', num(t.shutouts)]]
  : [['Games', num(t.games)], ['Goals', num(t.goals)], ['Points', num(t.points)]]
export const nightYears = (r: Pick<ClubStatusRecord, 'firstYear' | 'lastYear' | 'seasons'>): string =>
  r.lastYear - r.firstYear + 1 === r.seasons ? `${r.firstYear} to ${titleYear(r.lastYear)}` : `${r.seasons} ${r.seasons === 1 ? 'season' : 'seasons'}`

const v = (id: string, conditions: NonNullable<ContentVariant['conditions']>, text: string, text2: string): ContentVariant => ({ id, conditions, text, text2 })

/** The date is set. Slots: {name} {last} {n} {date} {opp} (a nickname). `opener`: it is the first home game; 'gone': the man himself is not coming, whatever the game. */
export const NIGHT_SET_POOL: ContentVariant[] = [
  v('nn.set.open.a', { opener: 'yes' }, `No. {n} goes up at the home opener`, `The night for {name} is {date}, before the {opp} game. He walks out first, then the banner goes up. Puck drop after that.`),
  v('nn.set.open.b', { opener: 'yes' }, `{name}'s night is {date}`, `We raise No. {n} at the home opener against the {opp}. Lights down, {last} at centre ice, both teams on the blue lines.`),
  v('nn.set.open.c', { opener: 'yes' }, `Home opener: the {opp}, and No. {n} to the rafters`, `{name} is in the building on {date}. The ceremony comes before the anthem.`),
  v('nn.set.later.a', { opener: 'no' }, `No. {n} goes up on {date}`, `We have picked the {opp} game for {name}. He walks out first, then the banner goes up. Puck drop after that.`),
  v('nn.set.later.b', { opener: 'no' }, `{name}'s night is {date}`, `We raise No. {n} before the {opp} game. Lights down, {last} at centre ice, both teams on the blue lines.`),
  v('nn.set.later.c', { opener: 'no' }, `{date}, the {opp}, and No. {n} to the rafters`, `{name} is in the building that night. The ceremony comes before the anthem.`),
  v('nn.set.gone.a', { opener: 'gone' }, `No. {n} goes up on {date}`, `We raise the banner for {name} before the {opp} game, with the house lights down.`),
  v('nn.set.gone.b', { opener: 'gone' }, `{date} is the night for No. {n}`, `The banner with {last} on it goes to the rafters before we play the {opp}.`),
  v('nn.set.gone.c', { opener: 'gone' }, `{date}, the {opp}, and No. {n} to the rafters`, `The ceremony for {name} comes before the anthem.`),
]
/** A few days before. Same slots. */
export const NIGHT_SOON_POOL: ContentVariant[] = [
  v('nn.soon.a', {}, `No. {n} goes up on {date}`, `A reminder about {name}'s ceremony. It is before the {opp} game, with the house lights down.`),
  v('nn.soon.b', {}, `{date} belongs to {last}`, `His No. {n} goes to the rafters before we play the {opp}.`),
  v('nn.soon.c', {}, `The banner for {name} is ready`, `No. {n} goes up on {date}, before the {opp} game.`),
]
/** The night itself. Slots: {name} {last} {n} {opp} {line} ("412 goals and 988 points in 1,012 games"). `here`: he walked out. */
export const NIGHT_HELD_POOL: ContentVariant[] = [
  v('nn.held.a', { here: 'yes' }, `No. {n} is in the rafters`, `{name} walked out to centre ice in the dark and waved to the crowd, and the banner went up before the {opp} game. {line} for this club.`),
  v('nn.held.b', { here: 'yes' }, `{last} watches his number go up`, `Both teams tapped their sticks as No. {n} left the ice. {name} had {line} here. Then we played the {opp}.`),
  v('nn.held.c', { here: 'yes' }, `The building stands for {name}`, `His No. {n} went to the rafters before the {opp} game. {line} in our sweater, and nobody else wears that number here again.`),
  v('nn.held.gone.a', { here: 'no' }, `No. {n} is in the rafters`, `The banner for {name} went up before the {opp} game. {line} for this club.`),
  v('nn.held.gone.b', { here: 'no' }, `{name}'s number goes up`, `Both teams tapped their sticks as No. {n} left the ice. {line} for this club. Then we played the {opp}.`),
  v('nn.held.gone.c', { here: 'no' }, `The rafters have a No. {n}`, `The building stood for {name}'s banner before the {opp} game. {line} in our sweater.`),
]
