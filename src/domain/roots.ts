/**
 * Which countries belong together for a made-up man's face, and which surnames of our own name lists run in families from elsewhere.
 * Only for men the game invented: nothing here is ever asked about a real person of a mod, or about a photo.
 *
 * Every country has men of every kind. These are leanings for who gets which invented portrait (domain/facePool.ts) and which skin
 * tone (domain/skinTone.ts), so that name, flag and face go together; no country has one look.
 */

/** Neighbours: when no portrait of a man's own country is left he gets one of theirs. */
const GROUPS: ReadonlyArray<readonly string[]> = [
  ['Canada', 'United States', 'Great Britain', 'Ireland', 'Australia'],
  ['Sweden', 'Norway', 'Denmark', 'Finland', 'Iceland', 'Estonia'],
  ['Czechia', 'Slovakia', 'Poland', 'Slovenia', 'Hungary', 'Croatia', 'Austria'],
  ['Russia', 'Belarus', 'Ukraine', 'Latvia', 'Lithuania', 'Estonia'],
  ['Germany', 'Switzerland', 'Austria', 'France', 'Netherlands', 'Italy', 'Liechtenstein', 'Belgium'],
  ['Kazakhstan', 'Kyrgyzstan', 'Uzbekistan', 'Mongolia'],
  ['China', 'Korea', 'Japan'],
]

/** Which way a country lies, for a man whose own country and neighbours have no face left. */
const NORTH = new Set(['Sweden', 'Norway', 'Denmark', 'Finland', 'Iceland', 'Estonia', 'Latvia', 'Lithuania', 'Netherlands', 'Germany', 'Great Britain', 'Ireland', 'Poland', 'Belarus', 'Russia', 'Ukraine', 'Czechia', 'Slovakia', 'Austria', 'Switzerland', 'Slovenia'])
const SOUTH = new Set(['Italy', 'Greece', 'Portugal', 'Croatia', 'Bosnia', 'Albania', 'Lebanon', 'Iran', 'Turkey', 'Armenia', 'Mexico', 'Algeria', 'Pakistan'])
/** A family of another country that could pass for one of his: a Canadian of Dutch or Swedish family for a Swede, not one of Greek family. */
export function kindred(family: string, land: string): 'close' | 'likely' | 'unlike' {
  if (family === land || neighbours(family, land)) return 'close'
  return NORTH.has(family) && NORTH.has(land) ? 'likely' : SOUTH.has(family) && NORTH.has(land) ? 'unlike' : 'likely'
}

const SAME: Readonly<Record<string, string>> = {
  USA: 'United States', 'Czech Republic': 'Czechia', UK: 'Great Britain', 'United Kingdom': 'Great Britain', England: 'Great Britain', Scotland: 'Great Britain', Wales: 'Great Britain', 'South Korea': 'Korea',
}
/** One name for a country, however a roster file writes it. */
export function countryOf(nation: string): string {
  return SAME[nation] ?? nation
}

export function neighbours(a: string, b: string): boolean {
  return GROUPS.some((g) => g.includes(a) && g.includes(b))
}

/** Families whose portraits go with a surname of theirs: a MacLeod is given one only when nothing else is left. */
export const NAMED: ReadonlySet<string> = new Set(['China', 'Korea', 'Japan', 'Vietnam', 'India', 'Philippines'])

// (the surnames of data/nationNames.ts and data/names.ts that say something; the rest say nothing)
const FAMILIES: Readonly<Record<string, string>> = {
  Ukraine: 'Kowalchuk,Yakimchuk,Boychuk-Ross,Hrabchak,Kowalyk,Stefanyk,Ewanchuk,Iwasiuk,Kostiuk',
  Poland: 'Zelinski,Kowalski,Jablonski,Olszewski,Wojcik,Kaminski,Ostrowski,Grabowski,Pulaski,Zajac-Bell,Pasternak-Ley,Yablonski',
  Germany: 'Wiebe,Friesen,Janzen,Neufeld,Penner,Rempel,Unruh,Warkentin,Goertzen,Hildebrand,Loewen,Sawatzky,Brandt,Schaller,Weisz,Ackerman,Ulmer',
  Netherlands: 'Vandermeer,Dykstra,Van Horne,Janssen,Vandenberg,Van Dyke',
  Ireland: "Brennan,Kerrigan,Kinsella,Quinlan,Dunphy,Fitzsimmons,Whelan,Gorman,Kavanagh,Tobin,Walsh,O'Donnell,Mulcahy,McCaffrey,Dempsey,Keegan,Moriarty,Quigley,Brannigan,Callahan,Hennessey,Mahoney,Rooney,Tierney,Buckley,Donnelly,Flaherty,Kearney,McGrath,Rourke,Sheehan,Toomey,Whalen,Carrigan,Egan,Gilroy,Hanrahan,Kilgore,Malloy,Costello,Doyle,Garrity,Kilbride,Murphy,Reilly",
  France: 'Pellerin,Thibodeau,Cormier,Brisebois,Fontaine',
  Norway: 'Halvorsen,Thorsen,Nygaard,Haugen,Brekke,Lund-Harper,Olsen,Iverson,Dahl',
  Denmark: 'Sorensen,Rasmussen',
  Sweden: 'Lindahl,Nordquist,Gustafson,Swenson,Engstrom,Osterberg,Fagerstrom,Lindberg,Lindquist,Berg,Carlsson,Eriksson,Fogelqvist,Grönvall,Holm,Johansson,Lindqvist,Mattson,Nyberg,Quist,Sunnegård,Wallin,Larsson,Persson,Zakrisson',
  Finland: 'Kaukola,Rautio,Toivanen,Virtanen,Jaatinen,Aalto',
  Russia: 'Petrov,Zorin,Oborin,Voronov,Yermolov',
  Czechia: 'Novotny,Dvorak,Novak,Strnad',
  Italy: 'Lombardi,DeLuca,Ferraro,Iacobelli,Ricci,Moretti,Colangelo,Bernasconi,Cattaneo,Pedrazzini,Rossetti,Casanova',
  Greece: 'Pappas,Papadakis,Economou',
  Croatia: 'Vukovich,Yurkovich,Babic',
  Portugal: 'Medeiros,Furtado',
  Lebanon: 'Haddad,Khoury',
  Armenia: 'Petrosyan,Hagopian',
  Mexico: 'Ramirez,Morales,Herrera,Delgado',
  China: 'Chen,Wong,Leung,Zhang,Xiong',
  Korea: 'Park,Choi,Kang,Yoon',
  Japan: 'Tanaka,Nakamura,Mori,Ueda',
  Vietnam: 'Nguyen,Tran,Pham',
  India: 'Dhaliwal,Sandhu,Grewal,Sidhu',
  Philippines: 'Bautista,Reyes,Santos',
  Nigeria: 'Adeyemi,Okafor',
  Haiti: 'Baptiste,Toussaint',
}
const BY_SURNAME = new Map(Object.entries(FAMILIES).flatMap(([land, names]) => names.split(',').map((n) => [n, land] as const)))

const ABROAD: ReadonlySet<string> = new Set(['Sweden', 'Finland', 'Norway', 'Denmark', 'Russia', 'Czechia'])

/** The country of a great from before the career: the books have only his name. Undefined = a North American, as most were. */
export function homeByName(name: string): string | undefined {
  const land = familyOf({ name })
  return land && ABROAD.has(land) ? land : undefined
}

/** Where a made-up man's family came from, when his surname or his Québec home town says so. */
export function familyOf(man: { name?: string | undefined; birthplace?: string | undefined } | undefined): string | undefined {
  const name = man?.name
  if (!name) return undefined
  // ("Tommy Van Horne")
  const first = name.indexOf(' ')
  return BY_SURNAME.get(name.slice(first + 1)) ?? (man.birthplace?.endsWith(', QC') ? 'France' : undefined)
}
