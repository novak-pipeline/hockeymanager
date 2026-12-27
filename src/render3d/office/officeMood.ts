// The Office — what kind of day it is in the room (docs/THE-OFFICE.md, round 5). Pure, no three.js.
//
// The light, the sky over the street and how the place is dressed follow the career: the first day, a home game
// tonight, a losing run, the summer after a Cup. Nothing here touches the sim: the weather is drawn from the date and
// the city alone, so the same day in the same save always looks the same.

export type OfficeLight = 'day' | 'evening'
export type OfficeSky = 'clear' | 'cloud' | 'rain' | 'snow'
export type OfficeTone = 'plain' | 'firstDay' | 'gameNight' | 'skid' | 'cupSummer'

export interface MoodInput {
  /** ISO date of the career's day */
  date: string
  city: string
  /** the next game is at home and is the next thing on the calendar */
  homeGameNext: boolean
  /** 'L4', 'W2' … from the standings row; '' when there is none */
  streak: string
  /** the regular season or the playoffs are on (a run only means something then) */
  inSeason: boolean
  /** the club won the last Cup and it is still summer */
  cupSummer: boolean
  /** moving boxes on the floor (a GM's first weeks) */
  boxes: number
}

export interface OfficeMood {
  light: OfficeLight
  sky: OfficeSky
  /** snow lying on the roofs across the street */
  snowOnRoofs: boolean
  tone: OfficeTone
  /** 0–1, how much of the day's direct sun comes in */
  sun: number
}

/** A run of losses this long darkens the room. */
export const SKID_AT = 3

/** A normal January day, °C, by city; the seasons swing round it. Cities not listed get a plain northern winter. */
const JANUARY: Record<string, number> = {
  Boston: 0, Buffalo: -4, Detroit: -3, Columbus: -1, 'New Jersey': 1, 'New York': 1, Philadelphia: 1, Pittsburgh: -1,
  Washington: 3, Chicago: -4, Colorado: 0, Denver: 0, Minnesota: -9, 'St. Louis': 1, Utah: -1, Calgary: -6, Edmonton: -10,
  Winnipeg: -14, Montreal: -9, Montréal: -9, Ottawa: -9, Toronto: -4, Quebec: -11, Hartford: -2, Milwaukee: -5, Cleveland: -2,
  Vancouver: 5, Seattle: 6, Nashville: 4, Carolina: 6, Dallas: 9, Vegas: 9, 'Las Vegas': 9, Arizona: 14, 'San Jose': 11,
  Anaheim: 15, 'Los Angeles': 15, Atlanta: 7, Houston: 13, Tampa: 17, 'Tampa Bay': 17, Florida: 20, Miami: 20,
}
/** Cities where a grey day is a wet one more often than not. */
const WET = new Set(['Vancouver', 'Seattle'])

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  // fnv's low bits are poor on near-identical dates: stir once more
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12
  return (h >>> 0) / 4294967296
}

/** The day's normal temperature (°C) for a city: coldest in mid January, a wider swing the colder the winter. */
export function normalTemp(city: string, iso: string): number {
  const jan = JANUARY[city] ?? -3
  const d = new Date(`${iso}T00:00:00Z`)
  const doy = (d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000
  const july = 22 + Math.max(0, jan) * 0.35
  const k = (1 - Math.cos(((doy - 15) / 365) * 2 * Math.PI)) / 2
  return jan + (july - jan) * k
}

export function officeSky(city: string, iso: string): { sky: OfficeSky; snowOnRoofs: boolean } {
  const t = normalTemp(city, iso) + (hash(`${iso}|t|${city}`) - 0.5) * 8
  const roll = hash(`${iso}|sky|${city}`)
  const wet = WET.has(city) ? 0.42 : 0.2
  const sky: OfficeSky = roll < wet ? (t <= 0.5 ? 'snow' : 'rain') : roll < wet + 0.3 ? 'cloud' : 'clear'
  return { sky, snowOnRoofs: sky === 'snow' || normalTemp(city, iso) < -1.5 }
}

export function officeMood(i: MoodInput): OfficeMood {
  const w = officeSky(i.city, i.date)
  const skid = i.inSeason && i.streak.startsWith('L') && Number(i.streak.slice(1)) >= SKID_AT
  const tone: OfficeTone = i.cupSummer ? 'cupSummer' : i.homeGameNext && i.inSeason ? 'gameNight' : skid ? 'skid' : i.boxes > 0 ? 'firstDay' : 'plain'
  const light: OfficeLight = tone === 'gameNight' || tone === 'skid' ? 'evening' : 'day'
  // a Cup summer and a first morning get their sun; a losing run gets the weather it deserves, whatever the forecast
  let sky = w.sky
  if (tone === 'cupSummer' || tone === 'firstDay') sky = 'clear'
  if (tone === 'skid' && sky === 'clear') sky = 'cloud'
  return { light, sky, snowOnRoofs: w.snowOnRoofs, tone, sun: light === 'day' && sky === 'clear' ? 1 : 0 }
}
