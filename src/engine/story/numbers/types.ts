/**
 * STORIES IN THE NUMBERS (docs/STORIES-IN-NUMBERS-DESIGN.md): what a model reads, what it draws, what a finding is.
 * Public information only: games, goals, shots, expected goals, results, contracts. No rating, composite or
 * potential has a field here, so no model, sort order or sentence built on these types can leak one.
 */

/** The second row is our own analyst's only (ownBook.ts): it is read off our own box scores. */
export type NumbersShape = 'finish' | 'goalies' | 'clubs' | 'pace' | 'trade' | 'money'
  | 'periods' | 'duo' | 'tired' | 'box' | 'leads'

/** One regular season as the record book has it. `xg`/`xga` are absent on seasons archived before they were kept. */
export interface NSeason { season: number; gp: number; g: number; a: number; shots: number; xg?: number; sa: number; ga: number; xga?: number }

export interface NMan {
  id: string
  name: string
  teamId: string
  pos: 'F' | 'D' | 'G'
  gp: number
  g: number
  a: number
  shots: number
  xg: number
  sa: number
  ga: number
  xga: number
  wins: number
  /** Cap hit in dollars, and whether the deal is entry level (its price is set by rule, not by a market). */
  salary: number
  entry: boolean
  /** Earlier NHL seasons in this league, oldest first. Empty for a man with no record. */
  past: NSeason[]
}

/** A club's running season: results and the expected goals both ways, counted game by game as they were played. */
export interface NClub { id: string; abbr: string; name: string; gp: number; pts: number; gf: number; xgf: number; ga: number; xga: number }

/** Every club's running line at the end of a week, for the lines that move. */
export interface NWeek { day: number; clubs: Record<string, [gp: number, pts: number, gf: number, xgf: number, ga: number, xga: number]> }

export interface NTradeAsset { label: string; playerId?: string; bySeason: Array<{ season: number; value: number }>; value: number }
export interface NTradeSide { teamId: string; assets: NTradeAsset[]; bySeason: Array<{ season: number; value: number }>; value: number }
export interface NTrade { id: string; year: number; day: number; when: string; mine: boolean; sides: [NTradeSide, NTradeSide] }

export interface NumbersFacts {
  year: number
  day: number
  /** Games in a full season. */
  games: number
  userTeamId: string
  men: NMan[]
  clubs: NClub[]
  weeks: NWeek[]
  trades: NTrade[]
}

/* ────────────────────────── what is drawn ────────────────────────── */

export interface NRow {
  id: string
  name: string
  teamId?: string
  value: number
  /** The number as it is printed. */
  text: string
  sub?: string
}
/** One try at the question. `flaw` is what is wrong with it, and the next version fixes that. */
export interface NVersion { name: string; flaw?: string; rows: NRow[] }

export type NumbersChart =
  | { kind: 'countdown'; versions: NVersion[]; unit: string; /** Who the story is about. */ lit: string[]; /** Values run both ways from nought. */ signed?: boolean; /** Rows are not men or clubs: no links. */ plain?: boolean }
  | { kind: 'scatter'; x: string; y: string; fmt: { x: 'pct' | 'money' | 'n'; y: 'pct' | 'money' | 'n' }; dots: Array<[id: string, x: number, y: number]>; named: Array<{ id: string; name: string; teamId?: string }>; lit: string[]; line: [a: number, b: number]; over: string; under: string; subject: 'club' | 'player' }
  | { kind: 'gap'; rows: Array<{ id: string; name: string; teamId?: string; expected: number; actual: number }>; expected: string; actual: string; lit: string[]; plain?: boolean }
  | { kind: 'pace'; playerId: string; name: string; teamId: string; now: { gp: number; g: number; pace: number }; games: number; past: Array<{ season: number; gp: number; g: number; per: number }>; land: { low: number; mid: number; high: number } }
  | { kind: 'ledger'; sides: Array<{ teamId: string; total: number; seasons: Array<{ season: number; value: number }>; assets: Array<{ label: string; playerId?: string; value: number }> }>; unit: string }
  | { kind: 'line'; teamId: string; /** Points a game of an average club. */ par: number; actual: string; expected: string; points: Array<{ gp: number; actual: number; expected: number }> }
  | { kind: 'versus'; a: { id: string; name: string; teamId: string }; b: { id: string; name: string; teamId: string }; rows: Array<{ label: string; a: number; b: number; aText: string; bText: string; /** The lower number is the better one. */ low?: boolean; /** Where the bars start and end, when that is not nought and the bigger man. */ from?: number; to?: number }> }

export interface NumbersFinding {
  id: string
  shape: NumbersShape
  /** What it is about, for never telling the same one twice ("finish:p44", "clubs:t3"). */
  subject: string
  /** Which end of the story ("cold", "hot", "flattered"...). */
  tone: string
  year: number
  day: number
  teamIds: string[]
  playerIds: string[]
  big: { value: string; label: string }
  headline: string
  body: string
  /** One line: how the number is made. */
  how: string
  /** What it cannot tell you. */
  caveat: string
  chart: NumbersChart
  /** 0 to 100: how far from ordinary this is. */
  surprise: number
}
