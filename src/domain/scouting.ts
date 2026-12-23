/**
 * Scouting domain types — JSON-safe, no Maps.
 *
 * ScoutingState is the serialized form that goes into CareerSnapshot. All
 * knowledge values are kept as an entry array so structured-clone and
 * JSON.stringify both work without any helpers.
 */

/** 0–100 knowledge of a player: 100 = exact ratings visible, 0 = total mystery. */
export type KnowledgeValue = number

/**
 * What a scout is watching. A SCOPE — which players cross his desk.
 * JSON-safe: a simple tagged object, no discriminated-union tricks.
 *
 * The modern scopes are `nation` (every league a country hosts), `competition`
 * (one league — incl. the synthetic 'nhl' / 'ahl' ids for the pro tiers) and
 * `nextOpponent` (advance-scout the user's next game). `team` / `division` /
 * `draftClass` / `freeAgents` are kept for specific assignments and back-compat
 * with older saves.
 */
export type ScoutTarget =
  | { kind: 'team';        teamId: string }
  | { kind: 'division';    divisionId: string }
  | { kind: 'competition'; competitionId: string }
  | { kind: 'nation';      nation: string }
  | { kind: 'player';      playerId: string }
  | { kind: 'nextOpponent' }
  | { kind: 'draftClass' }
  | { kind: 'freeAgents' }
  /** The club's own players + rights-held prospects, for up-to-date internal reads. */
  | { kind: 'ownProspects' }

/**
 * Who, WITHIN the scope, the scout prioritises. Youth = draft-age prospects
 * (the bulk of scouting); senior = pros, to keep NHL/AHL knowledge current;
 * all = everyone. Absent on older saves → treated as 'all'.
 */
export type ScoutFocus = 'youth' | 'senior' | 'all'

export interface ScoutAssignment {
  scoutId: string
  name: string
  /** 50–90 scout quality; higher quality → faster knowledge gain. */
  rating: number
  /** 0–100 judgment of the qualitative read. Optional on older saves. */
  judgment?: number
  /** Nation the scout knows best — a small knowledge bonus there. */
  specialtyNation?: string
  /** Annual salary cost of employing him. Optional on older saves. */
  salary?: number
  target: ScoutTarget
  /** Age-band filter; defaults to 'all' when absent. */
  focus?: ScoutFocus
  /** Position brief: only watch forwards / D / goalies. 'any' or absent = all. */
  positionFilter?: 'any' | 'F' | 'D' | 'G'
  /** Only SURFACE (recommend) prospects projecting at least this many stars
   *  (0–5). 0 / absent = flag anyone worthwhile. */
  minPotentialStars?: number
}

/**
 * A player a scout has surfaced as worth pursuing — a high-upside youth prospect
 * or an undervalued target. Accumulates over the career as scouts get to know
 * players (the Scouting Centre starts empty and fills up).
 */
export interface ScoutRecommendation {
  playerId: string
  /** Id of the scout who surfaced him (absent on older saves / no single owner). */
  scoutId?: string
  /** The scout who surfaced him (or 'Your scouts' when no single owner). */
  scoutName: string
  /** ISO date he was flagged. */
  foundDate: string
  /** Why the scout likes him. */
  reason: string
  grade: 'A+' | 'A' | 'B' | 'C'
  /** Refiled after the GM sent a scout back for a closer look. */
  secondLook?: boolean
}

/**
 * Full scouting state for one career. Serialized as entry arrays so it round-
 * trips cleanly through JSON.stringify / structured clone.
 *
 * knowledge: [playerId, 0..100][] — absent means 0.
 */
export interface ScoutingState {
  knowledge: Array<[string, KnowledgeValue]>
  assignments: ScoutAssignment[]
  /** Players scouts have surfaced as targets (the Scouting Centre). Fills over
   *  the career; absent on older saves. */
  recommendations?: ScoutRecommendation[]
  /** The scouts' notebook: names that cleared the bar and have not been filed
   *  yet. A scout files his best one or two a week (scoutSupply.ts), so the desk
   *  is never handed every name the day it turns up. Absent on older saves. */
  notebook?: Array<{ playerId: string; scoutId?: string }>
  /** Reports out for a second look: off the desk until the scout is back.
   *  `sent` is the ISO date the GM asked. Absent on older saves. */
  relook?: Array<{ playerId: string; sent: string }>
  /** Player ids already evaluated for recommendation (so each is surfaced once,
   *  and start-of-career known players never auto-populate). Absent on old saves. */
  seen?: string[]
  /** [playerId, 0..100] — the best JUDGMENT of any scout who has watched him.
   *  Drives read accuracy (band tightness/bias), distinct from knowledge volume.
   *  Absent on old saves. */
  judgment?: Array<[string, number]>
  /** [scoutId, playerId[]] — every player each scout has personally watched.
   *  Drives "only scouts who saw him file an opinion" + each scout's own scouted
   *  list (not the team-wide knowledge aggregate). Absent on old saves. */
  scoutHistory?: Array<[string, string[]]>
  /** The public board's order for the coming draft (player ids, best first), read once a
   *  week: scouts on the draft class work it from the top. Kept here so a reload mid-week
   *  sends them to the same kids. Absent on old saves (filled the next scouting day). */
  classOrder?: { week: string; ids: string[] }
  /** FM-style triage of the Scouting Centre: prospects the GM chose to TRACK.
   *  They stay pinned on the shortlist rather than lost in the queue. Absent on
   *  old saves. */
  shortlist?: string[]
  /** Prospects the GM PASSED on — hidden from the recommendation queue so a
   *  triaged player doesn't keep re-surfacing. Absent on old saves. */
  dismissed?: string[]
  /** The GM's own WATCH LIST — players HE put a pin in. Starts empty and only
   *  ever grows by an explicit act (a list the game hands you tells you nothing).
   *  It is not a bookmark: watched players take priority in every scout's day
   *  (capped, so the brief still progresses) and are shielded from knowledge
   *  decay while they sit on it. Absent on old saves. */
  watchList?: WatchListEntry[]
  /** WATCHING (docs/LISTS-DESIGN.md, stash-and-check): every name the GM is
   *  keeping an eye on. Uncapped and free: it costs no scout time (that is what
   *  a pin in `watchList` is for; every pin is also on this list). Each entry
   *  holds what the GM saw the last time he looked, so the list can open on what
   *  changed since. Absent on old saves (pins and shortlisted names are folded
   *  in on load). */
  watching?: WatchingEntry[]
  /** ISO date the GM last marked the whole Watching list seen. Absent = never. */
  watchingLookedAt?: string
  /** The weekly inbox line about the Watching list. OFF unless the GM turns it on. */
  watchingMail?: { on: boolean; lastSig?: string }
  /** The GM's lists beside Watching (docs/LISTS-DESIGN.md): a draft class, trade
   *  targets, free agents, his own, and live searches. Absent on old saves. */
  lists?: PlayerList[]
  /** The GM's note and tags on a player, by player id: one note per man, shown
   *  on every list he is on. Absent on old saves (a pin's note still shows). */
  marks?: Record<string, PlayerMark>
  /** Month-start coverage snapshots — the department's own paper trail, so the
   *  Scouting Centre can say what actually CHANGED since last month rather than
   *  only what is true today. Capped to the last 14 months. Absent on old saves. */
  coverageLog?: CoverageSnapshot[]
  /** Scouting trips booked or under way (World Juniors, U18s, the combine, a
   *  junior league's playoffs). Absent on old saves. */
  trips?: ScoutTrip[]
  /** Travel money spent this season. Absent on old saves (= nothing spent). */
  travel?: { year: number; spent: number }
}

/** The big weeks a scout can be sent to. */
export type ScoutTripEvent = 'worldJuniors' | 'u18Worlds' | 'u18Summer' | 'combine' | 'playoffs'

/** One scout's trip to a tournament: he leaves his brief, sees the whole field. */
export interface ScoutTrip {
  scoutId: string
  event: ScoutTripEvent
  /** The league whose playoffs he is at ('playoffs' only). */
  competitionId?: string
  /** Season the trip belongs to (the year the season opens). */
  year: number
  /** "2027 World Juniors", "OHL playoffs". */
  label: string
  /** Travel cost charged to the season's budget. */
  cost: number
  /** booked → away (his brief pauses) → done. */
  status: 'booked' | 'away' | 'done'
  /** Players he saw there (filled when he goes). */
  seen?: string[]
  /** ISO date he got back (done trips; the Scouting screen lists the last few). */
  backDate?: string
}

/** One pinned player on the GM's watch list. */
export interface WatchListEntry {
  playerId: string
  /** ISO date the GM pinned him — "watching since". */
  addedDate: string
  /** Knowledge at the moment he was pinned, so the panel can show what watching
   *  him has actually bought you. */
  knowledgeAtAdd: number
  /** Optional GM note ("PP QB if he adds a step"). */
  note?: string
}

/** What the GM saw of a watched player the last time he looked. Public facts
 *  plus our own read (never a hidden number the GM could not see). */
export interface WatchSnapshot {
  /** ISO date of the look. */
  date: string
  /** Season year the stat line belongs to. */
  year: number
  /** Club holding him ('' = none). */
  teamId: string
  /** NHL club holding his draft rights ('' = none). */
  rightsTeamId: string
  /** On the GM's own organisation. */
  own: boolean
  gp: number
  goals: number
  assists: number
  saves: number
  shotsAgainst: number
  /** Games left on an injury (0 = healthy). */
  injuryGames: number
  salary: number
  yearsRemaining: number
  expiryYear: number
  onBlock: boolean
  knowledge: number
  /** Our star reads (null = no read yet). */
  cur: number | null
  pot: number | null
  /** 2 = `cur` is the scouts' read (saves before 2026-12-23 stored the true
   *  level, which must not be compared with a read). */
  curV?: 2
  /** How many of our scouts have seen him. */
  eyes: number
  /** foundDate of the newest scout report on him ('' = none). */
  report: string
  /** Market value tier index (-1 = no read). */
  valueTier: number
  retired: boolean
}

/** One name on the Watching list. */
export interface WatchingEntry {
  playerId: string
  /** ISO date he was added. */
  addedDate: string
  /** What the GM last saw (baseline for "what changed"). */
  seen: WatchSnapshot
  /** Folded into the Gone strip once the GM has seen what happened. */
  gone?: { why: string; date: string }
  /** The GM's tier for him on this list (absent = not sorted yet). */
  tier?: ListTier
  /** Who put him here, when it was not the GM himself ("Lind", "Your free agent shortlist"). */
  by?: string
  /** Why he is here, in the words of whoever added him. */
  why?: string
}

/** 1 = Tier 1, 2 = Tier 2, 3 = Maybe. */
export type ListTier = 1 | 2 | 3

/** What a list is for: decides its columns, its sort and its reasons. */
export type ListPurpose = 'draft' | 'trade' | 'freeAgents' | 'custom' | 'live'

/** The GM's own mark on a player. */
export interface PlayerMark {
  note?: string
  tags?: string[]
}

/** One line of a list's history. */
export interface ListLogLine {
  date: string
  text: string
}

/** One of the GM's lists. Same entries (and the same "what changed since you
 *  looked" baseline) as Watching. */
export interface PlayerList {
  id: string
  name: string
  purpose: ListPurpose
  created: string
  /** Draft lists: the June it is for. */
  draftYear?: number
  /** In the GM's own order. Empty on a live search. */
  entries: WatchingEntry[]
  /** When he last marked the list seen. */
  lookedAt?: string
  /** Newest last, capped. */
  log: ListLogLine[]
  /** Staff suggestions he waved off. */
  waved?: string[]
  /** Live searches: the search itself (the engine's query, opaque here) and who
   *  matched it at his last look. */
  query?: unknown
  matched?: string[]
}

/** A month-start snapshot of where the department's eyes were. */
export interface CoverageSnapshot {
  /** ISO date of the snapshot (always a month boundary). */
  date: string
  /** Department-wide average knowledge, 0–100. */
  world: number
  /** [competitionId, avgKnowledge] for every league with players. */
  leagues: Array<[string, number]>
  /** How many prospects the department had filed a real read on. */
  filed: number
}
