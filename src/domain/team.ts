import type { ClubIdentity } from './clubIdentity'
import type { PlayerId, TeamId } from './ids'
import type { TeamTactics } from './tactics'

/**
 * Deployment of a roster into lines. Stored as player ids referencing the
 * team's roster; the engine resolves them to Player objects at sim time.
 */
/**
 * KNOWN TYPE/RUNTIME MISMATCH — read before "fixing" a tsc error about these.
 *
 * `forwards` and `defensePairs` are declared as fixed-length tuples, but at
 * runtime a line can be SHORT OR EMPTY: repairLines, thin world/junior rosters,
 * and mid-season roster churn all produce them. Because the tuple type makes
 * `line.length` the literal `3` (or `2`), TypeScript reports every
 * `line.length === 0` guard in the sim engines as TS2367 "no overlap".
 *
 * Those guards are LOAD-BEARING — empty lines caused three separate quick-sim
 * crashes (shot, penalty and faceoff paths) that killed whole seasons. Do not
 * delete them to silence the compiler. The real fix is to widen these to
 * `PlayerId[][]` so the type tells the truth, which ripples through lineup,
 * tactics and both sims and so is deliberately deferred under the 1.0 freeze.
 */
export interface Lines {
  /** 4 forward lines, each [LW, C, RW] — may be short/empty at runtime, see above. */
  forwards: [PlayerId, PlayerId, PlayerId][]
  /** 3 defense pairs, each [LD, RD] — may be short/empty at runtime, see above. */
  defensePairs: [PlayerId, PlayerId][]
  /** [starter, backup]. */
  goalies: [PlayerId, PlayerId]
  powerPlayUnits: PlayerId[][]
  penaltyKillUnits: PlayerId[][]
}

/** A salary a team keeps paying on a player it traded away (retained-salary
 *  deal). Counts against the retaining team's cap until the contract expires. */
export interface RetainedSlot {
  playerId: string
  /** Annual cap hit retained. */
  amount: number
  /** Season the retention comes off the books (mirrors the player's contract). */
  expiryYear: number
}

export interface Finances {
  budget: number
  salaryCap: number
  /** Season whose ceiling salaryCap already is (raised on July 1, the new league year). Optional/additive:
   *  absent on older saves, which then take the raise at the rollover as before. */
  capSeason?: number
  capUsed: number
  revenue: number
  /** Salaries this club retained on players it traded away (#157). Optional/
   *  additive — absent means none. Adds to the club's cap until each expires. */
  retained?: RetainedSlot[]
}

export interface Staff {
  headCoachId: string | null
  assistantCoachIds: string[]
  scoutIds: string[]
}

/** Jersey/brand colors as 0xRRGGBB ints — shared by the 2D and 3D renderers. */
export interface TeamColors {
  primary: number
  secondary: number
  /** Third brand colour (optional/additive; absent on old saves and most mods). */
  tertiary?: number
}

export interface Team {
  /** Preferred dressed shooters, followed by coach picks. */
  shootoutOrder?: PlayerId[]
  id: TeamId
  name: string
  abbreviation: string
  city: string
  colors: TeamColors
  conferenceId: string
  divisionId: string
  roster: PlayerId[]
  lines: Lines
  tactics: TeamTactics
  finances: Finances
  staff: Staff
  /**
   * Mod-stable external key, e.g. "nhl-team-10". Set by mod loaders so
   * community database packs can reference teams by a stable identity.
   * Never read by the sim engine.
   */
  externalId?: string
  /**
   * Logo image key. Resolved by the UI to logos/<logoId>.png inside the
   * active mod folder. Absent = show a generated crest from team colors.
   */
  logoId?: string
  /**
   * League tier. Absent or 'nhl' = top-level NHL team (back-compat default).
   * 'ahl' = minor-league affiliate that lives in leagueData.teams but NOT in
   * league.teams; it appears in league.ahlTeams instead. 'world' = a wider-world
   * competition team (KHL/SHL/CHL/…) referenced from league.competitions only.
   */
  tier?: 'nhl' | 'ahl' | 'world'
  /**
   * Set on AHL teams only. Points to the NHL parent's TeamId.
   * Drives call-up/send-down routing and UI grouping.
   */
  parentTeamId?: TeamId
  /**
   * Set on NHL teams only. Points to the AHL affiliate's TeamId.
   * Drives call-up/send-down routing and UI grouping.
   */
  affiliateId?: TeamId
  /**
   * Set on NHL teams only, in a world that plays the league one level under the
   * farm: the club there this one may send men to (engine/league/lowerFarm.ts).
   * One of those clubs can serve two big clubs. Optional/additive.
   */
  lowerAffiliateId?: TeamId
  /**
   * Head-coach roster-fit (0–100), computed by the career layer when the coach's
   * system is applied. The sim turns it into a small (~±1.5%) shot-conversion
   * multiplier. Absent = neutral (no effect). Never set by the sim engine itself.
   */
  coachFit?: number
  /**
   * W3 S4: the head coach's named system (CoachSystemId, engine/league/
   * coachProfile.ts), set by the career layer with the tactics. The watched-
   * game engine runs its playbook (forecheck, D-zone, breakouts, regroup) with
   * the team's tactics on top. Absent = read off the tactics alone.
   */
  coachSystem?: string
  /**
   * Special-teams coaching edges, computed by the career layer from the head
   * coach's PP/PK competence and how well his chosen PP formation suits the
   * PP1 personnel. `ppEdge` multiplies this club's own power-play shot
   * generation (>1 = dangerous PP); `pkEdge` multiplies the OPPONENT's
   * power-play shot rate while this club kills (<1 = strong kill). Absent =
   * neutral (1.0). Never set by the sim engine itself.
   */
  ppEdge?: number
  pkEdge?: number
  /**
   * docs/COUNTERS.md: a one-game plan the head coach agreed to for the next
   * meeting with one opponent (the GM asked him in a staff meeting). Both sims
   * play this system instead of `coachSystem` for that game only; the career
   * layer clears it once the game is played. Absent = the coach's own system.
   */
  gamePlan?: { vs: string; system: string }
  /** The GM's word on tonight's goalie: `lines.goalies[0]` starts, no rotation. Set for one game by the career, cleared after it. */
  starterSet?: true
  /** Home arena name from the source DB (display-only). */
  arena?: string
  /** Home arena capacity from the source DB (display-only). */
  arenaCapacity?: number
  /** Retired jersey numbers: from the source DB, plus numbers the club retires
   *  in-save for its legends (those carry playerId + the ceremony year). */
  retiredNumbers?: Array<{ number: number; player: string; playerId?: string; year?: number }>
  /**
   * #189: the club captain (wears the C). GM-set on the user's team; AI clubs
   * auto-appoint their highest-leadership veteran. Absent = no captain named yet.
   */
  captainId?: PlayerId
  /**
   * #189: the alternate captains (wear an A). NHL letter rules: with a captain,
   * up to 2 alternates; with no captain, up to 3. Order is display order.
   * Absent/empty = none named.
   */
  alternateCaptainIds?: PlayerId[]
  /**
   * Club identity: character note, crest and home/away/alternate kit specs (see
   * ClubIdentity in ./clubIdentity). Optional/additive — absent on old saves and
   * mods, in which case renderers fall back to the one-colour kit from `colors`.
   * Display only; never read by the sim.
   */
  identity?: ClubIdentity
}
