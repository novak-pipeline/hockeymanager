/**
 * GM career: the manager's own identity, reputation, job history, and the rival
 * job market. Pure + deterministic + JSON-safe — the career layer owns the state
 * and feeds in season results; this module computes reputation and openings.
 *
 * Reputation (0–100) is the spine: it grows with playoff runs and Cups, erodes
 * with failure, and gates which clubs will court you when a seat opens up.
 */

export interface GMJobStint {
  teamId: string
  teamAbbr: string
  teamName: string
  fromYear: number
  /** null = the current job. */
  toYear: number | null
  seasons: number
  wins: number
  losses: number
  playoffApps: number
  cupWins: number
  endReason?: 'fired' | 'moved' | 'resigned' | 'retired'
  /** Best league finish in the stint (1 = first). Additive: absent on older saves. */
  bestFinish?: number
  /** Hired in the summer, so his first season is the one after `fromYear`. Additive: absent on older saves. */
  summer?: true
}

/** The first season he ran at this club (its start year), for the years a screen prints. */
export function firstSeasonOf(s: GMJobStint): number {
  return s.fromYear + (s.summer ? 1 : 0)
}

export interface GMState {
  name: string
  /** 0–100 industry reputation. */
  reputation: number
  // Career totals across every club managed.
  seasons: number
  wins: number
  losses: number
  playoffApps: number
  cupWins: number
  presidentsTrophies: number
  /** Job history, current stint last (toYear === null). */
  stints: GMJobStint[]
}

export function createGMState(
  name: string,
  startYear: number,
  teamId: string,
  teamAbbr: string,
  teamName: string
): GMState {
  return {
    name,
    reputation: 45, // unproven but employable
    seasons: 0,
    wins: 0,
    losses: 0,
    playoffApps: 0,
    cupWins: 0,
    presidentsTrophies: 0,
    stints: [
      { teamId, teamAbbr, teamName, fromYear: startYear, toYear: null, seasons: 0, wins: 0, losses: 0, playoffApps: 0, cupWins: 0 },
    ],
  }
}

/** The open (current) stint, or undefined if between jobs. */
export function currentStint(gm: GMState): GMJobStint | undefined {
  const last = gm.stints[gm.stints.length - 1]
  return last && last.toYear === null ? last : undefined
}

export interface SeasonResultInput {
  wins: number
  losses: number
  madePlayoffs: boolean
  wonCup: boolean
  wonPresidents: boolean
  /** 1 = best. */
  finalRank: number
  /** teams in the league. */
  n: number
}

/**
 * Fold a finished season into the GM's career + reputation. Reputation moves
 * toward what the season "earned": Cups and deep finishes lift it, bottom-feeding
 * erodes it, with a gentle pull toward the middle so one season never defines a
 * career. Mutates `gm` in place.
 */
export function recordSeasonResult(gm: GMState, r: SeasonResultInput): void {
  gm.seasons += 1
  gm.wins += r.wins
  gm.losses += r.losses
  if (r.madePlayoffs) gm.playoffApps += 1
  if (r.wonCup) gm.cupWins += 1
  if (r.wonPresidents) gm.presidentsTrophies += 1

  const stint = currentStint(gm)
  if (stint) {
    stint.seasons += 1
    stint.wins += r.wins
    stint.losses += r.losses
    if (r.madePlayoffs) stint.playoffApps += 1
    if (r.wonCup) stint.cupWins += 1
    if (r.finalRank > 0) stint.bestFinish = Math.min(stint.bestFinish ?? r.finalRank, r.finalRank)
  }

  // Reputation delta from the season's outcome.
  let delta = 0
  if (r.wonCup) delta += 14
  else if (r.finalRank <= Math.ceil(r.n * 0.1)) delta += 7 // top ~10%
  else if (r.madePlayoffs) delta += 4
  if (r.wonPresidents) delta += 3
  if (!r.madePlayoffs) delta -= 4
  if (r.finalRank > Math.ceil(r.n * 0.8)) delta -= 4 // bottom ~20%

  // Gentle mean-reversion toward 50 so reputation drifts, not ratchets.
  delta += (50 - gm.reputation) * 0.05

  gm.reputation = Math.max(0, Math.min(100, Math.round(gm.reputation + delta)))
}

/** Close the current stint (fired or moved on). */
export function endStint(gm: GMState, year: number, reason: 'fired' | 'moved' | 'resigned' | 'retired'): void {
  const stint = currentStint(gm)
  if (!stint) return
  stint.toYear = year
  stint.endReason = reason
  if (reason === 'fired') gm.reputation = Math.max(0, gm.reputation - 6)
}

/** Open a new stint at a club. */
export function startStint(gm: GMState, year: number, teamId: string, teamAbbr: string, teamName: string): void {
  gm.stints.push({ teamId, teamAbbr, teamName, fromYear: year, toYear: null, seasons: 0, wins: 0, losses: 0, playoffApps: 0, cupWins: 0 })
}

export type GMTier = 'Unproven' | 'Out of favour' | 'Journeyman' | 'Respected' | 'Established' | 'Elite' | 'Legendary'

/** The tier read with the years behind it: a low name after three or more
 *  seasons is not "unproven" (he has been proven, and the league did not like
 *  it); it is out of favour, and a good season mends it. */
export function reputationTierFor(rep: number, seasons: number): GMTier {
  const t = reputationTier(rep)
  return t === 'Unproven' && seasons >= 3 ? 'Out of favour' : t
}

/**
 * What a GM's name does in the game, read off his career reputation (0-100).
 * Upside only: a name above 50 buys room, a name at or below it costs nothing
 * here (a bad name already costs jobs and contract room). Small next to the
 * real levers (money, term, results), and the same numbers the GM Career
 * screen shows.
 */
export interface ReputationEffects {
  /** Board patience points added when the season's mandate is set (0-10). */
  patience: number
  /** Free-agent preference for his club, as a fraction of an offer (0-0.01). */
  agentEdge: number
  /** Points added to rival GMs' trust at the trade table (0-4). */
  tradeTrust: number
}

export function reputationEffects(rep: number): ReputationEffects {
  const up = Math.max(0, Math.min(50, rep - 50)) / 50
  return {
    patience: Math.round(up * 10),
    agentEdge: Math.round(up * 0.01 * 10000) / 10000,
    tradeTrust: Math.round(up * 4),
  }
}

export function reputationTier(rep: number): GMTier {
  if (rep >= 92) return 'Legendary'
  if (rep >= 80) return 'Elite'
  if (rep >= 65) return 'Established'
  if (rep >= 50) return 'Respected'
  if (rep >= 35) return 'Journeyman'
  return 'Unproven'
}

/* ────────────────────────── rival job market ────────────────────────── */

export interface GMJobOpening {
  teamId: string
  teamName: string
  teamAbbr: string
  /** Projected finish (1 = best) — the kind of club this is. */
  projectedRank: number
  marketSize: number
  /** How keen they are on hiring THIS GM, given his reputation. */
  interest: 'courting' | 'open' | 'longshot'
  blurb: string
  /** The one chair on the market that will hire him whatever he says in the
   *  interview (never a dead end). Additive. */
  sure?: boolean
  /** This summer's interview here, once it has happened. Additive. */
  interviewed?: 'offered' | 'lost'
  /** Who got the job instead, when he lost it. */
  hired?: string
}

/**
 * Decide a club's appetite for the user given his reputation and the club's
 * stature. Big-market / contending clubs want a proven name; rebuilders will
 * take a flier on an up-and-comer.
 */
function interestFor(rep: number, projectedRank: number, n: number): GMJobOpening['interest'] {
  const eliteClub = projectedRank <= Math.ceil(n * 0.33)
  if (eliteClub) {
    if (rep >= 70) return 'courting'
    if (rep >= 55) return 'open'
    return 'longshot'
  }
  // Mid / rebuilding clubs are more accessible.
  if (rep >= 55) return 'courting'
  if (rep >= 38) return 'open'
  return 'longshot'
}

const BLURB: Record<GMJobOpening['interest'], string> = {
  courting: 'Ownership is actively courting you for the role.',
  open: 'The seat is open and your name is in the mix.',
  longshot: 'A long shot — they would need convincing.',
}

/**
 * Build the GM vacancy list from the clubs that have an opening this offseason
 * (`openTeamIds`), excluding the user's own club. `projectedRankOf` gives each
 * club's strength rank (1 = best). Pure: ordering is by club stature.
 */
export function buildGMJobMarket(args: {
  openings: Array<{ teamId: string; teamName: string; teamAbbr: string; marketSize: number; projectedRank: number }>
  userTeamId: string
  reputation: number
  n: number
}): GMJobOpening[] {
  const { openings, userTeamId, reputation, n } = args
  return openings
    .filter((o) => o.teamId !== userTeamId)
    .map((o) => {
      const interest = interestFor(reputation, o.projectedRank, n)
      return {
        teamId: o.teamId,
        teamName: o.teamName,
        teamAbbr: o.teamAbbr,
        projectedRank: o.projectedRank,
        marketSize: o.marketSize,
        interest,
        blurb: BLURB[interest],
      }
    })
    .sort((a, b) => a.projectedRank - b.projectedRank)
}
