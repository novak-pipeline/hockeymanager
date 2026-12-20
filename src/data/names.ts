/**
 * Fictional name pools. Per docs/DATA-SOURCES.md the shipped DB must be
 * fictional/editable — we cannot ship real NHL names. These pools feed league
 * generation; community mods replace them with real rosters separately.
 */

export const FIRST_NAMES: readonly string[] = [
  'Alex', 'Brett', 'Cody', 'Derek', 'Evan', 'Finn', 'Gunnar', 'Hayden', 'Isaac', 'Jakob',
  'Kasper', 'Liam', 'Mason', 'Niklas', 'Owen', 'Patrik', 'Quinn', 'Rasmus', 'Sven', 'Tobias',
  'Viktor', 'Wyatt', 'Xander', 'Yannick', 'Zane', 'Anton', 'Bo', 'Carl', 'Dmitri', 'Elias',
  'Felix', 'Gustav', 'Henrik', 'Ivan', 'Jonas', 'Kai', 'Leo', 'Marek', 'Nathan', 'Oskar',
  'Pavel', 'Reid', 'Samu', 'Teemu', 'Ulf', 'Valtteri', 'Wade', 'Aleksi', 'Bjorn', 'Casey'
]

export const LAST_NAMES: readonly string[] = [
  'Anderson', 'Berg', 'Carlsson', 'Dahl', 'Eriksson', 'Fogelqvist', 'Grönvall', 'Holm', 'Ingram', 'Johansson',
  'Kaukola', 'Lindqvist', 'Mattson', 'Nyberg', 'Olsen', 'Petrov', 'Quist', 'Rautio', 'Sunnegård', 'Toivanen',
  'Ueda', 'Virtanen', 'Wallin', 'Yablonski', 'Zorin', 'Brisebois', 'Carrow', 'Doyle', 'Ellis', 'Fontaine',
  'Garrity', 'Hollis', 'Iverson', 'Jaatinen', 'Kilbride', 'Larsson', 'Murphy', 'Novak', 'Oborin', 'Persson',
  'Reilly', 'Strnad', 'Tennant', 'Ulmer', 'Voronov', 'Whitaker', 'Xiong', 'Yermolov', 'Zakrisson', 'Aalto'
]

export { FRANCHISES, CONFERENCE_NAMES, DIVISION_NAMES } from './clubs'
export type { CityName, AffiliateName } from './clubs'
