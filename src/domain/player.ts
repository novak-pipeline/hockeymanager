import type { PlayerId, TeamId } from './ids'
import type { RawAttributes, CompositeRatings } from './ratings'
import type { PlayerRole, SkaterRole, Duty } from './tactics'

export type Position = 'C' | 'W' | 'D' | 'G'
export type Handedness = 'L' | 'R'

/** FM-style personality; drives development, morale, and locker-room effects. */
export interface Personality {
  ambition: number
  professionalism: number
  loyalty: number
  temperament: number
  determination: number
}

export interface Contract {
  salary: number
  yearsRemaining: number
  expiryYear: number
  noTradeClause: boolean
  twoWay: boolean
  /** Negotiated clause detail behind noTradeClause: modified = partial
   *  no-trade list, full = no-move. Optional/additive (DEPTH 1). */
  clause?: 'none' | 'modified' | 'full'
  /** Percent of salary structured as signing bonus. Optional/additive. */
  signingBonusPct?: number
  /** Annual cap hit a FORMER team retains on this contract after a
   *  retained-salary trade — the rostering team only counts salary minus this.
   *  Optional/additive; absent = nothing retained. (#157) */
  retainedByOthers?: number
  /**
   * Year-by-year pay, oldest season first. `salary` above stays the cap hit
   * (the AAV) everywhere; this is what he is actually paid. Absent = a flat
   * deal, derived on demand (every pre-structure contract and every AI deal).
   * The season in force is read from the END of the list by `yearsRemaining`,
   * so a slide (which adds a year back) needs no bookkeeping here.
   */
  payYears?: ContractPayYear[]
  /** What a two-way deal pays while he is in the minors. Absent = not stated. */
  minorSalary?: number
  /** Present only on a real entry-level deal; never inferred for older saves. */
  entryLevel?: EntryLevelTerms
  /** Modified no-trade: the clubs he can refuse. Every other club is open.
   *  Absent on a modified clause = the old blanket consent rule. */
  noTradeList?: string[]
  /** His age the day he signed. Drives the veteran retirement charge. */
  signedAge?: number
  /** The term the deal was signed for. A one-year deal cannot be extended until
   *  January 1. Absent on imports and older saves: read as a longer deal. */
  termYears?: number
  /** The league minimum he signed under, kept once the minimum has risen past his pay: a deal already signed stays
   *  as signed. Absent = he is at or over today's minimum, or on farm pay. */
  signedMinimum?: number
}

/** One season of a structured deal. */
export interface ContractPayYear {
  /** Base salary paid that season. */
  salary: number
  /** Signing bonus paid that season. Owed in full whatever happens to him. */
  bonus: number
}

/** The parts of a first pro contract that a normal deal does not have. */
export interface EntryLevelTerms {
  /** Age at signing: it set the term and decides whether the deal can slide. */
  signedAge: number
  /** Most he can earn in performance bonuses in a season. Off the cap until earned. */
  perfBonusMax: number
  /** Seasons the deal has already slid. */
  slidesUsed: number
}

export type InjuryKind = 'upperBody' | 'lowerBody' | 'concussion' | 'illness'

export interface Injury {
  kind: InjuryKind
  /** The healing clock. The name is historical: it counts DAYS, about two per club game (a playoff night takes two off it). Never print it as games; words come from story/injuryTime.ts. */
  gamesRemaining: number
  description: string
  /** Calendar days until he is fit. Set on views only, never stored. */
  days?: number
  /** The clock's full length (league days, not games), set when it happens. Drives the
   *  match-rust ramp on return (a long absence → a rusty comeback). Optional/
   *  additive; absent on pre-existing saves → treated as 0 (no rust). */
  totalGames?: number
}

/** Per-situation splits so PP/PK production is tracked separately from ev. */
export interface SituationStats {
  goals: number
  assists: number
  shots: number
  timeOnIce: number
}

export interface SeasonStats {
  season: number
  teamId: string
  /** Which tier this line was played in. Absent = NHL (backward-compatible with
   *  existing saves and imported histories). An AHL season records its own line. */
  league?: 'nhl' | 'ahl'
  gamesPlayed: number
  ev: SituationStats
  pp: SituationStats
  pk: SituationStats
  plusMinus: number
  penaltyMinutes: number
  /** Goalie-only fields are left at 0 for skaters. */
  saves: number
  shotsAgainst: number
  goalsAgainst: number
  shutouts: number
  /**
   * Goalie decisions for the season. Optional/additive: absent on every season
   * archived before this existed and on imported rows (which carry their own
   * wins). Without them an archived goalie season read 0–0 forever, which the
   * History tab showed and the career biography would have had to repeat.
   */
  wins?: number
  losses?: number
  /** Expected goals for his shots, and for a goalie the expected goals against. Absent on seasons archived before they were kept. */
  xg?: number
  xga?: number
  /** Season average match rating (EHM "Avr", 0–10), accumulated from game one.
   *  Absent on imported pre-career seasons (no in-game ratings exist for them). */
  avgRating?: number
  /** Two clubs or more that season: what he did for each, in the order he joined them. Absent = one club. */
  clubs?: Array<{ teamId: string; gamesPlayed: number; goals: number; assists: number; wins: number; shutouts: number }>
}

export interface Player {
  skinTone?: number
  id: PlayerId
  name: string
  age: number
  position: Position
  handedness: Handedness
  role: PlayerRole
  /** Current ability. */
  ratings: RawAttributes
  /** Ceiling; drives development. */
  potential: RawAttributes
  /** Cached derived ratings the engine reads; recomputed when ratings change. */
  composites: CompositeRatings
  personality: Personality
  contract: Contract
  stats: SeasonStats[]
  /** 0–100, both intra-game and season-long. */
  fatigue: number
  morale: number
  /**
   * What he remembers: the big things the club did to him (a benching, a
   * broken promise, a contract snub, an ignored trade request — or a promise
   * kept, a new deal). Each entry shifts the level his morale settles at and
   * fades slowly, so a decision is still felt weeks later instead of being
   * washed out by the daily drift. Engine: `engine/league/moraleMemory.ts`.
   * Optional/additive; absent = nothing on his mind.
   */
  moraleMemory?: MoraleMemory[]
  injuryStatus: Injury | null
  /** #157 (CBA): placed on Long-Term Injured Reserve. While true AND injured, his
   *  cap hit is relieved from the club's cap so a replacement can be signed over
   *  the ceiling. Optional — absent on everyone by default; auto-clears on return. */
  ltir?: boolean
  /** Hot/cold streak modifier — the drama lever. */
  form: number
  /** What has stayed with him: rare, earned from an event the sim held, kept for good (engine/league/lastingMarks.ts).
   *  Optional/additive; absent = nothing yet. */
  marks?: Array<{ kind: 'bigGame' | 'raisedCup' | 'cameBack' | 'soldOn'; why: 'cupGoal' | 'gameSevenGoal' | 'gameSevenShutout' | 'playoffMvp' | 'captain' | 'injury' | 'trade'; year: number; teamId: string; oppId?: string; n?: number }>
  /** A long injury he is on, or on his way back from: his club's games missed, and games played since. Cleared once it
   *  is settled whether it marked him. Optional/additive. */
  comeback?: { missed: number; played: number; teamId: string }
  /** Goalies: how sure of himself he is, and the nights that made him so (engine/league/goalieConfidence.ts).
   *  Starts fresh every October. Optional/additive; absent = level. */
  netMind?: { v: number; nights: Array<{ year: number; day: number; oppId: string; sa: number; ga: number; won: boolean }>; net?: { what: 'won' | 'lost'; year: number; day: number } }
  /**
   * Mod-stable external key, e.g. "nhl-8478402". Set by mod loaders so
   * community roster packs can reference players by a stable identity that
   * survives name/rating changes. Never read by the sim engine.
   */
  externalId?: string
  /**
   * Facepack image key, e.g. "nhl-8478402". Resolved by the UI to
   * faces/<faceId>.png inside the active mod folder. Absent = show generated
   * silhouette.
   */
  faceId?: string
  /** Display-only bio fields, populated by mod loaders when the DB provides
   *  them. The sim engine never reads these. */
  nationality?: string
  birthplace?: string
  jerseyNumber?: number
  heightCm?: number
  weightKg?: number
  /** Broadcast booth respelling of the name ("MAR-tin NEH-chahs", or just the
   *  surname "NEH-chahs"): hyphenated syllables, stressed syllable in caps.
   *  Optional, mod-supplied.
   *  @deprecated Nothing reads it since the voiced booth was removed
   *  (2026-12-13). Kept so saves and mod data that carry it still load. */
  pronunciation?: string

  /**
   * Extended EHM-sourced attributes (1–99 each). Loaded by mods that supply
   * real-roster data; absent on fictional/generated players (sim uses fallbacks).
   *
   * Physical/style ratings:
   */
  /** Durability tendency; scales per-game injury chance. Absent = league average. */
  injuryProneness?: number
  /** Offseason fitness recovery rate; boosts fatigue recovery. Absent = normal. */
  naturalFitness?: number
  /** Physical strength in battles and puck protection. */
  fighting?: number
  /** Creative/unpredictable play tendency (nudges playmaking composites). */
  flair?: number
  /** Agitator/instigator tendency (nudges penalty minutes). */
  agitation?: number
  /** Skating mobility and positioning in motion. */
  movement?: number
  /** One-on-one effectiveness in tight spaces. */
  oneOnOnes?: number
  /** Positional flexibility across multiple roles. */
  versatility?: number
  /** Room leadership presence; used for captaincy/influence calculations. */
  leadership?: number
  /** Team-first cooperative tendency; feeds locker-room chemistry. */
  teamwork?: number

  /**
   * Personality-adjacent EHM attributes (1–20 scale, matching EHM's native
   * granularity). Distinct from the 1–99 gameplay attrs above.
   */
  /** Ability to adapt to new team/system quickly (1–20). */
  adaptability?: number
  /** Composure in high-stakes situations (1–20). */
  pressure?: number
  /** Fair-play and respect-for-opponents trait (1–20). */
  sportsmanship?: number
  /**
   * Hidden "Consistency" trait (1–20): how reliably he performs to his ability
   * night to night. Shapes the spread of his per-game ratings (low = wide swings
   * + a lower achievable average; high = tight + reliable), never the sim event
   * stream. Scouts only hint at it. Absent = treated as no-op. See
   * src/engine/league/consistency.ts. */
  consistency?: number

  /**
   * Career history counts. Populated by mod loaders; absent on fictional players.
   */
  /** Number of international appearances. */
  intlApps?: number
  /** International goals scored. */
  intlGoals?: number
  /** International assists. */
  intlAssists?: number
  /** Number of Stanley Cup championships. */
  stanleyCups?: number

  /**
   * Reputation ratings (0–200, stored as-is from the EHM DB).
   * Higher = more well-known in that geography.
   */
  homeReputation?: number
  currentReputation?: number
  worldReputation?: number

  /**
   * Authoritative current ability (0–100) from the source DB. This is the
   * properly-weighted rating (includes intangibles/mental the composite formula
   * under-captures), so display ratings/stars anchor to it. Absent for
   * procedurally-generated players (they fall back to the composite overall).
   */
  baseOverall?: number
  /** Authoritative potential ability (0–100) from the source DB (the ceiling). */
  basePotential?: number

  /**
   * Recent development direction (signed overall change). Drives the FM-style
   * improving/declining trend arrow. During the season this holds the
   * season-to-date in-season change; at the offseason it is overwritten with
   * that pass's change. Absent until the first development happens.
   */
  devTrend?: number
  /** Recent ceiling drift (signed) — his projection trending up/down. Same
   *  season-to-date vs offseason semantics as devTrend. */
  ceilingTrend?: number
  /**
   * Cumulative in-season overall change so far this season (signed). Reset to 0
   * each offseason. Internal accumulator behind the live trend arrow; bounded by
   * a per-season budget so continuous micro-development can't run away.
   */
  seasonDevAccrued?: number
  /** Cumulative in-season ceiling drift so far this season (signed). Reset each
   *  offseason. */
  seasonCeilDrift?: number
  /**
   * Hidden development pace in years (engine/league/devPath.ts): negative = an early
   * developer who is finished young, positive = a late bloomer still growing at 27.
   * Assigned on first need from the career's seeded stream. Optional/additive; absent
   * on old saves until the next development pass sees him.
   */
  devPace?: number
  /** Hidden drift trait in standard deviations (devPath.ts): which way his ceiling heads
   *  while he is young. Assigned with devPace. Optional/additive. */
  devDrift?: number
  /**
   * The last summer that was not a steady one: a breakout or a stalled year, with the
   * lever that leaned hardest (devPath.ts DevYearReason). Read by the profile and the
   * development screen. Optional/additive.
   */
  devYear?: { year: number; kind: 'breakout' | 'stall'; reason: string; ceilingDelta: number }
  /**
   * Physical maturity (engine/league/frame.ts): the baseline listing the model first saw, his
   * draft-day listing, and the fraction of a kg / cm not yet on his listing. His hidden fill,
   * timing and growth are derived from his id and pace, not stored. Optional/additive; old
   * saves get one on load from the listing they carry (nobody's size moves on load).
   */
  frame?: PlayerFrameState

  /**
   * Draft status flags from the source DB.
   */
  /** Player is currently eligible for the NHL entry draft. */
  nhlDraftEligible?: boolean
  /** Player has already been drafted. */
  nhlDrafted?: boolean
  /** Date (ISO) he last changed clubs in a trade. The league market leaves a
   *  man it just moved alone for a month: no GM flips a player the morning
   *  after he arrives (bug hunt 2026-12-13). Optional/additive. */
  lastTradedISO?: string

  /** Preferred junior league / development pathway string from source DB. */
  juniorPreference?: string

  /** Entry-draft record from the source DB (display-only). */
  draftYear?: number
  draftRound?: number
  draftOverall?: number
  draftClub?: string

  /**
   * The NHL club that holds this player's signing rights — set when he's drafted
   * (in-game) or imported. A prospect can play in junior/the AHL while his rights
   * are held by an NHL club. This is the spine for junior age-out, a deeper draft,
   * and offer sheets. Absent for undrafted players / free agents with no holder.
   */
  rightsTeamId?: TeamId
  /**
   * The draft year in which unsigned rights run out (June 1, or August 15 for a
   * college kid: see TALKS_CALENDAR).
   * Stamped lazily from where he plays; a save that predates the rule is given
   * a full year's grace instead of a wave of overnight lapses. Absent = not
   * stamped yet, or no rights to lapse.
   */
  rightsDeadlineYear?: number
  /** The major-junior club he left to turn pro as a teenager: under twenty the
   *  minors are closed to him, so if he doesn't stick with the big club he goes
   *  back here. */
  juniorReturnTeamId?: TeamId
  /**
   * Sent one level under the farm this season (engine/league/lowerFarm.ts):
   * whose man he is, the club he went to, and the day. `active` while he is
   * there; it stays, inactive, until the next season opens, so his numbers
   * there keep their club. `log`: his last games there (points, or shots and
   * saves). Optional/additive.
   */
  lowerFarm?: { org: TeamId; club: TeamId; day: number; active: boolean; log?: Array<{ p: number; sa: number; sv: number }> }
  /** He let his rights run out on a club once and is eligible to be redrafted. */
  draftReentry?: boolean
  /**
   * NCAA class year (1 freshman … 4 senior) in the season `collegeYearSeason`
   * opened in; it counts up one a season after that. Four years of eligibility:
   * a senior leaves college after his fourth season (collegeFreeAgency.ts).
   * Stamped when he joins a program (or when the save first sees him there).
   * Additive.
   */
  collegeYear?: number
  collegeYearSeason?: number
  /** A drafted senior has played his last college game: the club holding his
   *  rights has until `lapseDay` (season `year`'s day clock, 30 days on) to sign
   *  him, or he is a free agent. Additive. */
  collegeExit?: { year: number; lapseDay: number }
  /**
   * Away with his national team at an international tournament (the World
   * Juniors): he misses his club's games until the tournament is over.
   * `loaned` marks an NHL club's teenager his GM released. Additive.
   */
  intlDuty?: { kind: import('./worldHistory').IntlEventKind; year: number; nation: string; untilDay: number; loaned?: boolean }
  /** Who he used to belong to, for the profile: rights that lapsed unsigned. */
  lapsedRights?: { club: string; year: number; draftYear?: number; draftRound?: number; draftOverall?: number }

  /**
   * #188: the GM's declared role for this player — an EHM-style squad status. It
   * sets an expectation the club is promising to honour: a "key player" iced and
   * used like one, a "prospect" given patience. The coach's lineup weights it and
   * a mismatch (a key man buried, a prospect rushed) nudges morale. GM-set only;
   * absent = unassigned. Persisted with the player.
   */
  squadStatus?: SquadStatus
  /**
   * The GM's on-ice role for him (docs/ROLES.md): sniper, playmaker, shutdown D…
   * Absent = his natural role (his archetype), which is how every untouched
   * player and every AI club plays. Persisted with the player; old saves load
   * with none.
   */
  lineRole?: SkaterRole
  /**
   * Games he has played in each role that is not his natural one. Playing a
   * role teaches it: his fit there grows toward a ceiling his skills set
   * (roles.ts `roleFit`). Absent on old saves = never played off-role.
   */
  roleGames?: Partial<Record<SkaterRole, number>>
  /** His duty in that role. Absent = support (play it straight). */
  duty?: Duty
  /** A role change he turned down, and the season he did it. Asking again the
   *  same season forces it (he plays it, sore); a new season wipes the slate. */
  roleRefusal?: { role: SkaterRole; year: number }
  /** Season he last got the mood lift of being moved up a role (once a season). */
  roleMoodYear?: number
  /**
   * #188: the GM's trade posture for this player — untouchable, available (open
   * to offers), or actively listed (shopped on the block). Feeds the trade block
   * and AI interest. Absent = default (not on the block).
   */
  tradeStatus?: TradeStatus

  /**
   * #171: GM load-management directive — hold this healthy player out of the
   * lineup to recover his condition. The coach's auto-lineup skips a resting
   * player; it auto-clears once he's fresh again. Absent = available.
   */
  resting?: boolean
  /** Match day the current rest began, for the return note ("sat 3 games"). Additive. */
  restSince?: number
  /** Club games played when it began: he sits at least one before he is back. Additive. */
  restGp?: number

  /**
   * Match-rust counter: games still needed to shake off the ring rust after a
   * long injury layoff. While > 0 the sim scales this player's on-ice ratings
   * down a touch (via effectiveResolve), burning off one game each time he
   * plays. Absent/0 = fully sharp. Optional/additive.
   */
  rustGames?: number

  /**
   * #186: this player has agreed to waive his no-trade clause outright — his agent
   * signed off on a move to any destination. Set by the ask-agent negotiation;
   * lets the club shop/trade him despite the clause. Absent = clause still binds.
   */
  ntcWaived?: boolean
  /**
   * #186: the specific clubs this player would accept a trade to (a partial waive
   * he granted when asked). A trade to a team on this list clears his no-trade
   * clause even without a full waive. Absent = no list given.
   */
  tradeAcceptTeams?: TeamId[]

  /**
   * Real season-by-season career history imported from the source DB. Newest
   * first. Absent on fictional players. Display-only — the sim never reads it.
   */
  careerHistory?: CareerSeasonRecord[]

  /**
   * The season a player retired, once he hangs up the skates. A first-class
   * marker so a retired player is never re-processed (aged, developed, swept
   * into the free-agent pool) and never silently reappears. Absent on active
   * players and on pre-existing saves (treated as "still active"). Additive.
   */
  retiredYear?: number
}

/** What kind of thing a player remembers (see `Player.moraleMemory`). */
export type MoraleMemoryKind =
  | 'scratched'          // healthy-scratched with top-six / top-four talent
  | 'buried'             // dressed well below where his game belongs
  | 'brokenPromise'
  | 'keptPromise'
  | 'contractSnub'       // contract talks broke off
  | 'newDeal'            // signed a new deal with the club
  | 'ignored'            // asked for a conversation and never got one
  | 'dismissed'          // raised something and was waved off
  | 'tradeRequestIgnored'
  | 'backed'             // the GM took his side (feud)
  | 'grievance'          // the GM took the other man's side (feud)
  | 'roleForced'         // ordered into a role he had refused (docs/ROLES.md)
  // What the GM's acts do to the men around them (league/moodReactions.ts)
  | 'friendTraded'       // a man he was close to was moved or let go
  | 'friendKept'         // a man he is close to signed on again
  | 'captainNamed'       // the GM gave him the C
  | 'passedOver'         // the C went to someone else
  | 'letterTaken'        // the GM took a letter off his sweater
  | 'coachGone'          // the coach who trusted him was let go
  | 'freshStart'         // a new coach, and a clean slate
  | 'systemSuits'        // the new coach plays his kind of game
  | 'systemClash'        // the new coach's game is not his
  | 'movedDown'          // the GM dropped him a line below his level
  | 'movedUp'            // the GM moved him up
  | 'splitLine'          // the GM broke up a settled line
  | 'outInMedia'         // his name got out in trade talk
  | 'praised'            // the GM backed him in public
  | 'calledOut'          // the GM would not back him in public
  | 'hometown'           // he plays for the club he grew up near
  | 'heardOut'           // the GM sat down with him and it went well
  | 'oldMate'            // the GM hired a man he used to play with

/** One remembered event. JSON-safe; lives in the save with the player. */
export interface MoraleMemory {
  kind: MoraleMemoryKind
  /** Current pull on the level his morale settles at, in morale points
   *  (negative = sore). Fades every match day; dropped once it is small. */
  weight: number
  /** The pull when it was fresh — the profile reads weight/peak as
   *  "still raw" … "almost forgotten". */
  peak: number
  /** When it (last) happened: season year + match day, and the ISO date. */
  year: number
  day: number
  date: string
  /** How many times it has happened (a third scratch compounds). */
  count: number
  /** Player-facing, dated, specific: "Healthy-scratched twice since Nov 12". */
  note: string
  /** The names and words a conversation about it needs ({friend}, {line}…).
   *  Optional/additive. */
  about?: Record<string, string>
}

/** #188: the GM's declared role for a player (EHM "squad status"). */
export type SquadStatus =
  | 'keyPlayer'    // franchise/top — expects star minutes and every-night deployment
  | 'coreStarter'  // core regular — a nightly top-six / top-four fixture
  | 'rotation'     // depth — dresses regularly in a smaller role
  | 'topProspect'  // hot prospect for the future — protected, on an accelerated track
  | 'prospect'     // young player, still developing — patience expected (AHL is fine)
  | 'surplus'      // expendable — no promise; free to move on

/** #188: the GM's trade posture for a player. */
export type TradeStatus =
  | 'untouchable'  // not for sale at any price
  | 'available'    // open to the right offer
  | 'listed'       // actively shopped on the block

/** One historical season row from the source DB (skater + goalie fields). */
export interface CareerSeasonRecord {
  year: number
  club: string
  league: string
  gamesPlayed: number
  goals: number
  assists: number
  penaltyMinutes: number
  plusMinus: number
  /** Goalie: minutes played. */
  minutes: number
  goalsAgainst: number
  shutouts: number
  wins: number
  losses: number
  otLosses: number
  saves: number
}

/** Physical-maturity state on a player (engine/league/frame.ts). */
export interface PlayerFrameState {
  /** Season age when the model first saw him (his baseline listing). */
  baseAge: number
  baseHeightCm?: number
  baseWeightKg?: number
  /** Listing on the day he was drafted (or reconstructed for an imported man drafted lately). */
  draft?: { year: number; heightCm?: number; weightKg?: number }
  /** Fractional kg and cm not yet on his listing. */
  kgCarry: number
  cmCarry: number
}
