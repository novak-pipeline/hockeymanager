/**
 * Salary cap, contract negotiation, and free agency.
 *
 * Money is plain dollars (3_500_000); formatting is a UI concern. The ask-price
 * model mirrors the league-generation salary curve in src/data/generate.ts
 * (base = 0.7 + ((ovr-45)/45)^2.2 * 11 in millions) so market asks and
 * generated contracts live on the same scale, with premiums layered on top
 * (prime-age 24–28, 90+ star tax) and a discount for 33+ veterans.
 *
 * Offseason bookkeeping contract (must hold for the resign/FA stages to work):
 * - The career layer decrements every contract's `yearsRemaining` once at
 *   season rollover, BEFORE the offseason stages run. None of the functions
 *   here decrement.
 * - During the 'resign' stage, expiring players (`yearsRemaining <= 0`) are
 *   still rostered and still count against the cap at their old salary;
 *   `aiResignDay` re-signs AI keepers in place, and `aiResignFarmDay` does the
 *   same for each organisation's young men on its farm.
 * - At the resign → freeAgency transition the career layer calls
 *   `processExpiries`, which removes the remaining `yearsRemaining <= 0`
 *   players from rosters; its return value seeds the FA pool. World clubs are
 *   not part of this: they settle their own paper (`renewWorldContracts`).
 * - `aiFreeAgencyDay` is then called once per FA day. Free agents decide on
 *   day `1 + floor(rank / 3)` where rank is their position in the pool sorted
 *   by overall (best = 0) — better players sign earlier. The career layer can
 *   mirror that formula for FreeAgentRowView.decidesInDays.
 *
 * Determinism: every stochastic decision flows through the caller's seeded
 * Rng; `askTerms` derives its own Rng from (playerId, year) so the same player
 * asks the same terms all offseason without threading an Rng through the UI.
 */
import type { DraftPick, Player, PlayerId, Team, TeamId } from '@domain'
import { ratedOverall, ratedPotential } from '@engine/ratings/composites'
import { deriveSeed, Rng } from '@engine/shared/rng'
import { capScale, clausesAllowed, waiversOn } from './customRules'
import {
  askModifierFor, ceilingNow, goalieMarketFor, indexed, leagueMinSalary, maxContract, maxTermFreeAgent, maxTermOwnClub, marketLevel, talentShift, wageIndex,
} from './economy'
import { CLEAR_MARGIN, COIN_FLIP_MARGIN, OPENING_MARKET_DAYS, faStature, rivalRaise, salaryToLead } from './faDecision'
import { LEAGUE_RULES, SALARY_SCALE_BASE_CAP } from '@data/leagueRules'

export { leagueMinSalary, maxTermFreeAgent, maxTermOwnClub }
/** Today's entry-level AAV (base $900k) — moved with the cap. */
export const entryLevelSalary = (): number => indexed(LEAGUE_RULES.entryLevelSalary)
/** Contracts below this are two-way deals (minor-league assignable). */
const TWO_WAY_THRESHOLD = LEAGUE_RULES.twoWayThreshold
/** Above this AAV a deal is one-way: no club sends real money to the minors on
 *  a two-way, and a two-way dodges waivers. */
export const twoWayCeiling = (): number => indexed(TWO_WAY_THRESHOLD)
// No-trade protection is only earned on a real top-of-roster commitment.
const NTC_MIN_SALARY = 4_500_000
const NTC_MIN_YEARS = 3
/** Hard roster ceiling enforced by signPlayer. */
export const MAX_ROSTER_SIZE = LEAGUE_RULES.maxRosterSize
/**
 * Year-over-year growth of the ceiling. The NHL's long-run rate is ~4–5%; the
 * current 9%/yr jump ($95.5M → $104.0M → $113.5M) is a one-off escrow catch-up,
 * not a rate to compound forever. Applied at every season rollover.
 *
 * Sanity check from the real 2026-27 base of $104.0M: 108.7 / 113.6 / 118.7 /
 * 124.0 / 129.6 five years out. Compounding off the old hardcoded $88.0M base
 * instead, the league would not have reached today's real ceiling until 2030.
 */
export const CAP_GROWTH = LEAGUE_RULES.capGrowth

/** Next season's ceiling, rounded to the nearest $100k. */
export const grownCap = (salaryCap: number): number =>
  Math.round((salaryCap * CAP_GROWTH) / 100_000) * 100_000

/**
 * The NHL's lower limit tracks its upper limit — 2025-26 was $95.5M/$70.6M and
 * 2026-27 is $104.0M/$76.9M, both ~73.9%. So the floor is a RATIO of a club's
 * own ceiling, never a constant: a mod that declares a $104M cap must get a
 * $77M floor, not the $65M one the fictional league happens to use.
 */
export const CAP_FLOOR_RATIO = LEAGUE_RULES.capFloorRatio

/** The floor for a given ceiling, rounded to the nearest $100k.
 *  `capFloorFor(95.5e6) === 70_600_000`, the real 2025-26 lower limit. */
export const capFloorFor = (salaryCap: number): number =>
  Math.round((salaryCap * CAP_FLOOR_RATIO) / capScale() / 100_000) * 100_000

/** Salary floor under the ceiling the fictional league opens at. Prefer
 *  {@link capFloorFor} anywhere a club's own ceiling is in hand. */
export const CAP_FLOOR = capFloorFor(LEAGUE_RULES.salaryCap)

type PositionGroup = 'F' | 'D' | 'G'

/** Healthy roster shape AI clubs aim for in free agency. */
const ROSTER_TARGETS: Record<PositionGroup, number> = { F: 14, D: 7, G: 2 }
/** Below these an AI club re-signs an expiring player regardless of quality. */
const ROSTER_MINIMUMS: Record<PositionGroup, number> = { F: 12, D: 6, G: 2 }
/** AI clubs re-sign expiring players at or above this overall. */
const KEEPER_OVERALL = 55
/** How many free agents come off the board per FA day (rank / this = day). */
const FA_DECISIONS_PER_DAY = 3

const groupOf = (p: Player): PositionGroup =>
  p.position === 'G' ? 'G' : p.position === 'D' ? 'D' : 'F'

const playerOverall = (p: Player): number => ratedOverall(p)

const byId = (a: { id: string }, b: { id: string }): number =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0

/** Best first; id tiebreak keeps ordering stable across runs. */
const byOverallDesc = (a: Player, b: Player): number =>
  playerOverall(b) - playerOverall(a) || byId(a, b)

/** FNV-1a so a string id can seed a deterministic per-player Rng. */
function hashId(id: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

const roundTo25k = (salary: number): number => Math.round(salary / 25_000) * 25_000

/**
 * Contract status by age + pro service (approximates NHL rules):
 *   ELC — entry-level: young (≤23) with a short pro record (≤3 seasons).
 *   RFA — restricted: under 27 and fewer than 7 pro seasons. His club holds his
 *         rights and can qualify him, so he can't simply walk to the open market.
 *   UFA — unrestricted: 27+, or 7+ pro seasons — free to sign anywhere.
 * Matches the age-27 RFA/UFA boundary the profile view already displays, so the
 * label a GM sees and the way the engine treats the player agree.
 */
/** A one-way veteran must clear waivers to go to the AHL; young/two-way players
 *  are exempt. (Simplified from the NHL's age+games formula.) */
export function requiresWaivers(player: Player): boolean {
  return waiversOn() && player.contract.twoWay === false && player.age >= 25
}

/** No-trade protection is earned: he has to be free to sign anywhere, by age or
 *  service, when the deal starts. */
export function clauseEligible(player: Player): boolean {
  return clausesAllowed() && (player.age >= 27 || player.stats.length >= 7)
}

/** Seasons until he is unrestricted, on age or service, whichever comes first. */
export function yearsToUnrestricted(player: Player): number {
  return Math.max(0, Math.min(27 - player.age, 7 - player.stats.length))
}

/** Restricted men with this much pro service can take the club to a hearing. */
export function arbitrationEligible(player: Player): boolean {
  return contractStatus(player) !== 'UFA' && player.age >= 23
}

export function contractStatus(player: Player): 'ELC' | 'RFA' | 'UFA' {
  if (player.age >= 27 || player.stats.length >= 7) return 'UFA'
  // 'ELC' is a man inside his first deal. Once that deal has run out he is a
  // restricted free agent, or a 23-year-old off his entry deal would walk for nothing.
  if (player.age <= 23 && player.stats.length <= 3 && player.contract.yearsRemaining > 0) return 'ELC'
  return 'RFA'
}

/**
 * The man as he will stand when his next deal starts, for the rules above only. In the last year of a deal that is a year older with one
 * more season on his record: at 26 in January he can walk in July. Until 2026-12-30 he was read as restricted all season, priced so and
 * said so, and was free the day the year turned over. Anybody else is who he is.
 */
export function atDealStart(player: Player): Player {
  if (player.contract.yearsRemaining !== 1) return player
  return { ...player, age: player.age + 1, stats: [...player.stats, ...player.stats.slice(-1)] }
}

/** Restricted or free when his deal runs out ({@link atDealStart}). */
export function rightsWhenUp(player: Player): 'RFA' | 'UFA' {
  const left = Math.max(0, player.contract.yearsRemaining)
  return player.age + left >= 27 || player.stats.length + left >= 7 ? 'UFA' : 'RFA'
}

/** The label on his page: inside a first deal that leaves him restricted, else what he will be when it ends. */
export function rightsLabelOf(player: Player): 'ELC' | 'RFA' | 'UFA' {
  const then = rightsWhenUp(player)
  return then === 'RFA' && contractStatus(player) === 'ELC' ? 'ELC' : then
}

/** How much a club cares about one of its affiliate men whose deal is up. */
export type FarmPriority = 'key' | 'depth'

/** A farm man this young is still a prospect... */
const FARM_YOUNG_AGE = 25
/** ...if he can already play at this level or could grow to this one. */
const FARM_KEEP_OVERALL = 52
const FARM_KEEP_POTENTIAL = 62
/** A man in his prime this good is a call-up, whatever his ceiling. */
const FARM_PRIME_AGE = 30
const FARM_PRIME_OVERALL = 60

/**
 * Key men are the ones a club means to keep; depth is the rest, and the rest is
 * replaceable from the market at camp (farmDepth.ts). Shared by the GM's re-sign
 * screen and the AI, so both sides read a farm man the same way.
 */
export function farmPriority(player: Player): FarmPriority {
  const ovr = ratedOverall(player)
  if (player.age <= FARM_YOUNG_AGE && (ovr >= FARM_KEEP_OVERALL || ratedPotential(player) >= FARM_KEEP_POTENTIAL)) return 'key'
  if (player.age <= FARM_PRIME_AGE && ovr >= FARM_PRIME_OVERALL) return 'key'
  return 'depth'
}

/** A club walks away from (declines to qualify) a restricted FA below this overall
 *  when the position group is already at its minimum — i.e. a fringe RFA can still
 *  reach free agency, but quality young players are retained. */
const RFA_WALKAWAY_OVERALL = 45

/** A restricted man a club would let walk rather than qualify (the fringe rule above). */
export function belowQualifyingBar(player: Player): boolean {
  return playerOverall(player) < RFA_WALKAWAY_OVERALL
}

/** Sum of rostered salaries; the live truth `finances.capUsed` caches. Each
 *  rostered player counts his cap hit MINUS any salary a former club retained on
 *  him; retained-salary this club owes on players it traded away is added on
 *  top (#157). */
export function capUsedFor(team: Team, players: Map<PlayerId, Player>, summerOf?: number): number {
  let sum = 0
  for (const id of team.roster) {
    const p = players.get(id)
    if (p) sum += capHitFor(p, summerOf)
  }
  for (const slot of team.finances.retained ?? []) {
    // A retention slot runs out with the contract it rides on (rollover keeps
    // only slots expiring after the new season), so next season's books in the
    // summer of `summerOf` drop the ones that end with it.
    if (summerOf !== undefined && slot.expiryYear <= summerOf + 1) continue
    sum += slot.amount
  }
  return sum
}

/**
 * One man's hit against the cap. With `summerOf` (the league year whose summer
 * it is) the books are NEXT season's, the way the NHL counts them once the
 * season is over: a contract that has run out (no years left) is off them,
 * even while he is still on the roster waiting on a re-sign or July 1. Without
 * it, the current season's hit.
 */
export function capHitFor(p: Player, summerOf?: number): number {
  if (summerOf !== undefined && p.contract.yearsRemaining <= 0) return 0
  return p.contract.salary - (p.contract.retainedByOthers ?? 0)
}

/**
 * A man on the big club's roster is on the NHL side of his deal: at least the
 * league minimum, which is what he counts against the cap. A farm contract
 * carries only its minor-league pay ($70K-$750K), so a recalled farm man used
 * to sit on an NHL roster for a few tens of thousands of cap: a 23-man roster
 * of them was nearly free. The first day he is up, his deal becomes the
 * two-way it always was in name: the league minimum up top, his old pay in
 * the minors. Returns true when the deal changed.
 */
export function onNhlSideOfDeal(player: Player): boolean {
  const c = player.contract
  const min = leagueMinSalary()
  if (onNhlPay(player)) return false
  if (c.minorSalary === undefined) c.minorSalary = c.salary
  c.salary = min
  c.twoWay = true
  return true
}

/** What a man would count against the cap on the big club today (see {@link onNhlSideOfDeal}). */
export const nhlCapHit = (player: Player): number =>
  onNhlPay(player) ? player.contract.salary : leagueMinSalary()

/** Is his deal an NHL one: at least today's minimum, or the minimum of the day he signed? */
export function onNhlPay(player: Player): boolean {
  const c = player.contract
  return c.salary >= Math.min(leagueMinSalary(), c.signedMinimum ?? Infinity)
}

/**
 * The league minimum goes up: a deal already signed at the old one stays as signed. Marks every NHL deal the new
 * minimum would otherwise lift ({@link onNhlSideOfDeal}). `was` is the minimum those deals were signed under.
 */
export function keepSignedMinimums(players: Iterable<Player>, was: number, now: number): void {
  for (const p of players) {
    const c = p.contract
    if (c.salary < now && c.signedMinimum === undefined && c.salary >= was) c.signedMinimum = was
  }
}

/** Remaining cap room, computed from the live roster (not the cached value). */
export function capSpace(team: Team, players: Map<PlayerId, Player>): number {
  return team.finances.salaryCap - capUsedFor(team, players)
}

/** Contract length demand: young stars want term, old veterans take short deals. */
function askYears(age: number, ovr: number, rng: Rng): number {
  let base: number
  if (age <= 24) base = ovr >= 80 ? 7 : ovr >= 68 ? 5 : 3
  else if (age <= 28) base = ovr >= 85 ? 7 : ovr >= 72 ? 5 : 3
  else if (age <= 32) base = ovr >= 80 ? 4 : 2
  else base = ovr >= 85 ? 2 : 1
  const years = base + rng.range(-1, 1)
  // Old men sign short: two years at most from 35 and one from 38, a year more
  // for an elite player. (The ceiling is the open-market maximum of the day.)
  const elite = ovr >= 85
  const oldCap = age >= 38 ? (elite ? 2 : 1) : age >= 35 ? (elite ? 3 : 2) : maxTermFreeAgent()
  return Math.min(maxTermFreeAgent(), oldCap, Math.max(1, years))
}

/** A goalie's price as a share of the cap: a starter's by league tier, and the
 *  backup's flat band. */
const goalieStarterShare = (tier: number): number => 0.015 + 0.09 * Math.pow(tier, 2.5)
const goalieBackupShare = (tier: number): number => 0.009 + 0.022 * tier
/** How far a well-ranked goalie who has not been starting is paid toward a
 *  starter's price on his rating alone (the 1A/1B tandem money, not a No. 1's). */
const GOALIE_RATING_PULL = 0.35

/**
 * WHAT A GOALIE ASKS. Clubs pay for the man who starts, not for a rating:
 * the league's best starters take 8-11% of the cap, a solid starter 4-6%,
 * and a backup 1-3% however well he is rated, because nobody pays a No. 1's
 * money for 25 starts. The price runs from the backup band to the starter
 * curve by how much of a starter he has been (see `goalieMarketFor`); a goalie
 * ranked among the league's best who has been backing up gets part of the way
 * on his rating, which is the tandem money a 1B gets on the market. Old men
 * come down: from 34 the price falls 8% a year (to half at most).
 *
 * Before 2026-12-20 goalies were priced on the skaters' curve. The goalie
 * ratings run high (backups rated 78-80 were common), so career backups asked
 * 5-7% of the cap, a 35-year-old extended for one year at 11.3%, and one
 * re-signed at $17.7M a season (docs/CONTRACTS-AUDIT.md).
 */
function goalieAsk(player: Player, ovr: number, rng: Rng): number {
  const read = goalieMarketFor(player)
  // No Career installed (pure tests): the league ladder read off his rating.
  const tier = read?.tier ?? Math.max(0, Math.min(1, (ovr - 65) / 28))
  const onRating = Math.max(0, Math.min(1, (tier - 0.6) / 0.3))
  const standing = read?.standing ?? (read ? onRating : Math.max(0, Math.min(1, (tier - 0.45) / 0.3)))
  const eff = Math.max(standing, GOALIE_RATING_PULL * onRating)
  const backup = goalieBackupShare(tier)
  let share = backup + eff * Math.max(0, goalieStarterShare(tier) - backup)
  if (player.age >= 34) share *= Math.max(0.5, 1 - 0.08 * (player.age - 33))
  share *= rng.float(0.96, 1.04)
  // In base-year dollars against the ceiling the league opened with, then the
  // wage index and the season he just had, like every other ask.
  const baseCap = ceilingNow() > 0 ? ceilingNow() / wageIndex() : SALARY_SCALE_BASE_CAP
  const m = share * baseCap * wageIndex() * marketLevel() * askModifierFor(player)
  return Math.max(leagueMinSalary(), Math.min(maxContract(), roundTo25k(m)))
}

/**
 * Market asking terms. Deterministic per (player, year): the same player asks
 * the same terms every time they're queried in a given offseason.
 */
export function askTerms(player: Player, year: number): { salary: number; years: number } {
  // Priced by his standing in today's league (economy.ts talent anchor).
  const ovr = playerOverall(player) + talentShift()
  const rng = new Rng(deriveSeed(hashId(player.id), year))
  if (player.position === 'G') {
    const salary = goalieAsk(player, ovr, rng)
    return { salary, years: askYears(player.age, ovr, rng) }
  }

  // Same shape as the generation curve, in millions.
  let m = 0.7 + Math.pow(Math.max(0, ovr - 45) / 45, 2.2) * 11
  if (player.age >= 24 && player.age <= 28) m *= 1.1 // prime years premium
  if (player.age >= 33) m *= Math.max(0.6, 1 - 0.07 * (player.age - 32)) // veteran discount
  if (ovr >= 90) m *= 1.15 // star tax
  m *= rng.float(0.96, 1.04)
  // The economy: base-year dollars moved with the cap, and the season he just
  // had (a contract-year breakout, a ring, a slump) — see economy.ts.
  m *= wageIndex() * marketLevel() * askModifierFor(player)

  const salary = Math.max(leagueMinSalary(), Math.min(maxContract(), roundTo25k(m * 1e6)))
  const years = askYears(player.age, ovr, rng)
  return { salary, years }
}

/** Share of the open-market ask a restricted man gives up for each year of the
 *  deal his club still controls: no arbitration rights, then with them. */
const RFA_DISCOUNT = 0.2
const RFA_ARB_DISCOUNT = 0.1

/**
 * What a man asks HIS OWN club for. A UFA asks his market price. A restricted
 * man has no open market to threaten with, so the years of the deal that his
 * club controls anyway come cheaper: 20% under the market for each of them
 * with no arbitration rights, 10% once he can take the club to a hearing. A
 * two-year bridge is all restricted years and gets the whole discount; a
 * seven-year deal that buys his unrestricted years pays close to market for
 * those. Before 2026-12-20 restricted men re-signed at the full open-market
 * price: 75-79 RFAs took 6.3% of the cap against 5.3% for UFAs of the same
 * level (docs/CONTRACTS-AUDIT.md). An offer sheet from a rival is still
 * priced at the market (askTerms): that is the leverage it buys him.
 */
export function ownClubAsk(player: Player, year: number): { salary: number; years: number } {
  const ask = askTerms(player, year)
  const then = atDealStart(player)
  if (then === player ? contractStatus(player) !== 'RFA' : contractStatus(then) === 'UFA') return ask
  const restricted = Math.min(ask.years, yearsToUnrestricted(then)) / Math.max(1, ask.years)
  const d = (arbitrationEligible(then) ? RFA_ARB_DISCOUNT : RFA_DISCOUNT) * restricted
  return { salary: Math.max(leagueMinSalary(), roundTo25k(ask.salary * (1 - d))), years: ask.years }
}

/* ─────────────────────────── the price of term ─────────────────────────── */

/** Age at which a player is free to sign anywhere (see contractStatus). */
const UFA_AGE = 27

/**
 * TERM IS A CONCESSION THE CLUB ASKS FOR, NOT A GIFT IT GIVES.
 *
 * A year of term past what the player asked for is a year the CLUB wants: cap
 * certainty, his prime locked up, and — if it runs past his UFA age — a year of
 * open-market freedom the club is buying off him. Real contracts price that:
 * the AAV goes UP with term, it does not stay flat. (The playtest found the
 * opposite — offering the ask AAV over MORE years was an automatic yes, which
 * is backwards and made every re-signing free.)
 *
 * Returns a multiplier on his asking AAV — the number he actually needs to see
 * for THAT term. 1.0 at exactly the term he asked for. Shorter deals are a
 * little cheaper per year (he keeps his optionality), but only a little.
 */
export function termPriceMultiplier(
  player: Player,
  askYears: number,
  years: number
): number {
  let mult = 1
  if (years > askYears) {
    for (let i = askYears; i < years; i++) {
      const ageThatSeason = player.age + i
      // Base cost of an extra guaranteed year the club wanted and he didn't.
      let step = 0.045
      // A year at or past UFA age is a year of free agency he is selling.
      if (ageThatSeason >= UFA_AGE) step += 0.03
      // Decline years are the ones clubs regret; his camp prices them highest.
      if (ageThatSeason >= 31) step += 0.015 * (ageThatSeason - 30)
      mult += step
    }
  } else if (years < askYears) {
    mult -= 0.03 * (askYears - years)
  }
  return Math.max(0.88, Math.min(2.2, mult))
}

/**
 * How much of the security he asked for a shorter deal actually delivers, 0–1.
 * Falling short of his term costs real points with players who want roots —
 * veterans and the loyal ones — so a bridge deal has to be bought with money.
 */
export function termSecurityScore(
  player: Player,
  askYears: number,
  years: number
): number {
  if (years >= askYears) return 1
  const appetite =
    (player.age >= 30 ? 0.9 : player.age >= 26 ? 0.7 : 0.5) +
    (player.personality.loyalty - 10.5) / 19 * 0.2
  const shortfall = (askYears - years) / Math.max(1, askYears)
  return Math.max(0, 1 - shortfall * appetite)
}

/**
 * The qualifying offer a club must tender to keep a restricted free agent's
 * rights (real CBA ladder, by prior salary: 110% under $1M, 105% to $2M, 100%
 * above). Let the deadline pass without tendering and he walks to the open
 * market for nothing — the club has walked away.
 */
export function qualifyingOffer(player: Player): number {
  const prior = player.contract.salary
  const pct = prior < 1_000_000 ? 1.1 : prior < 2_000_000 ? 1.05 : 1.0
  return Math.max(leagueMinSalary(), roundTo25k(prior * pct))
}

/**
 * Does the player take the offer? Offer value is measured against the ask —
 * money weighted 75%, security 25%. The money is measured against the price of
 * the TERM OFFERED (termPriceMultiplier), not the bare ask, so buying extra
 * years costs extra dollars instead of being free value. At exactly his asking
 * term the arithmetic is unchanged: full ask = 1.0. The acceptance threshold
 * sits near 95% of ask, nudged by personality (ambitious players hold out,
 * loyal players settle) plus a small rng wiggle, clamped so a full-ask offer
 * always lands and an 85%-value offer never does.
 */
export function offerAcceptable(
  player: Player,
  offer: { salary: number; years: number },
  ask: { salary: number; years: number },
  rng: Rng
): boolean {
  const required = Math.max(1, ask.salary * termPriceMultiplier(player, ask.years, offer.years))
  const money = Math.min(1.4, offer.salary / required)
  const value = 0.75 * money + 0.25 * termSecurityScore(player, ask.years, offer.years)

  let threshold =
    0.95 +
    (player.personality.ambition - 10.5) * 0.003 -
    (player.personality.loyalty - 10.5) * 0.003 +
    rng.float(-0.02, 0.02)
  threshold = Math.min(0.995, Math.max(0.88, threshold))

  return value >= threshold
}

/**
 * Commit a signing: sets the contract, adds the player to the roster if absent
 * (re-signing an own expiring player replaces their old cap hit), and updates
 * `finances.capUsed`. Throws when the deal would bust the cap or push the
 * roster past 26. Does not touch lines — the career layer repairs deployment.
 */
export function signPlayer(args: {
  team: Team
  player: Player
  salary: number
  years: number
  year: number
  players: Map<PlayerId, Player>
  /** The league year whose summer it is: the cap check reads next season's
   *  books (see {@link capHitFor}). Absent: this season's. */
  summerOf?: number | undefined
  /** Cap relief the club holds on men on long-term injured reserve. The caller's own
   *  "does it fit" counts it, so this check must too, or a deal the GM was told fits throws. */
  ltirRelief?: number
}): void {
  const { team, player, salary, years, year, players, summerOf, ltirRelief = 0 } = args
  const onRoster = team.roster.includes(player.id)

  if (!onRoster && team.roster.length >= MAX_ROSTER_SIZE) {
    throw new Error(
      `cannot sign ${player.name}: ${team.name} roster is full (${MAX_ROSTER_SIZE})`
    )
  }
  const prospective =
    capUsedFor(team, players, summerOf) - (onRoster ? (summerOf === undefined ? player.contract.salary : capHitFor(player, summerOf)) : 0) + salary
  if (prospective - ltirRelief > team.finances.salaryCap) {
    throw new Error(
      `cannot sign ${player.name} at ${salary}: ${team.name} would be ${
        prospective - ltirRelief - team.finances.salaryCap
      } over the cap`
    )
  }

  player.contract = newDeal(player, salary, years, year)
  if (!onRoster) team.roster.push(player.id)
  team.finances.capUsed = summerOf === undefined ? prospective : capUsedFor(team, players)
}

function newDeal(player: Player, salary: number, years: number, year: number): Player['contract'] {
  // No-trade protection follows real practice: only a UFA-eligible player (age
  // ≥27 or 7+ pro seasons) on a substantial multi-year deal earns an NTC — and a
  // player who already holds one keeps it when he re-signs while still eligible.
  // Young players and cheap/short deals never carry one.
  const ntcEligible = clauseEligible(player)
  const ntcWorthy = ntcEligible && salary >= indexed(NTC_MIN_SALARY) && years >= NTC_MIN_YEARS
  const keepsExisting = ntcEligible && player.contract.noTradeClause
  return {
    salary,
    yearsRemaining: years,
    expiryYear: year + years,
    noTradeClause: ntcWorthy || keepsExisting,
    twoWay: salary < indexed(TWO_WAY_THRESHOLD),
    termYears: years,
    ...(player.age >= 35 ? { signedAge: player.age } : {}),
  }
}

/**
 * A no-move clause in force: he cannot be sent down, put on waivers, released
 * or traded without his say-so. Every automatic roster path checks this, not
 * just the GM's send-down button. A man who has waived his protection
 * (`ntcWaived`) is movable.
 */
export function holdsNoMove(p: Pick<Player, 'contract' | 'ntcWaived'>): boolean {
  return p.contract.clause === 'full' && !p.ntcWaived
}

/** What a two-way deal pays while he is in the minors, as a share of the NHL salary. */
const TWO_WAY_MINOR_SHARE = 0.2

/** Does this deal fit a parent club that keeps the man on its farm? A two-way deal
 *  sits off the books while he's down there. A one-way deal is NHL money, and the
 *  club has to be able to carry it the day he comes up. */
export function farmDealFits(parent: Team, salary: number, players: Map<PlayerId, Player>, reserved = 0, summerOf?: number): boolean {
  return salary < twoWayCeiling() || capUsedFor(parent, players, summerOf) + reserved + salary <= parent.finances.salaryCap
}

/**
 * Commit a deal for a man who stays on the farm: the affiliate holds him and the
 * parent club's roster and cap hit don't move. A call-up is what puts him on the
 * NHL books. Throws, as signPlayer does, when a one-way deal doesn't fit.
 */
export function signFarmDeal(args: {
  parent: Team
  farm: Team
  player: Player
  salary: number
  years: number
  year: number
  players: Map<PlayerId, Player>
  /** Dead cap and the like, on top of the roster's cap hits. */
  reserved?: number
  /** The summer's year: check against next season's books (see {@link capHitFor}). */
  summerOf?: number | undefined
}): void {
  const { parent, farm, player, salary, years, year, players } = args
  if (!farmDealFits(parent, salary, players, args.reserved ?? 0, args.summerOf)) {
    throw new Error(`cannot sign ${player.name} at ${salary}: ${parent.name} can't carry a one-way deal`)
  }
  const deal = newDeal(player, salary, years, year)
  if (deal.twoWay) deal.minorSalary = Math.round((salary * TWO_WAY_MINOR_SHARE) / 5_000) * 5_000
  player.contract = deal
  if (!farm.roster.includes(player.id)) farm.roster.push(player.id)
  farm.finances.capUsed = capUsedFor(farm, players)
}

/**
 * Remove a player from the roster and drop their cap hit. Lines are left
 * untouched — the career layer repairs deployment after roster moves.
 */
export function releasePlayer(args: {
  team: Team
  playerId: PlayerId
  players: Map<PlayerId, Player>
}): void {
  const { team, playerId, players } = args
  const idx = team.roster.indexOf(playerId)
  if (idx === -1) return
  team.roster.splice(idx, 1)
  team.finances.capUsed = capUsedFor(team, players)
}

/**
 * Expire contracts: every rostered player whose `yearsRemaining` has reached 0
 * becomes an unrestricted free agent — removed from the roster, cap recomputed.
 * Does NOT decrement `yearsRemaining`; the career layer does that once at
 * season rollover (see module doc). Run after the resign stage so re-signed
 * keepers (fresh `yearsRemaining >= 1`) are skipped.
 */
export function processExpiries(args: {
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  year: number
  /** Men whose lapsed paper is not a deal ending. World clubs settle their own
   *  contracts; a stub running out there sends nobody to the NHL market. */
  keep?: (player: Player, team: Team) => boolean
}): { expired: Array<{ playerId: PlayerId; teamId: TeamId }> } {
  const { teams, players } = args
  const expired: Array<{ playerId: PlayerId; teamId: TeamId }> = []
  for (const team of teams.values()) {
    const keep: PlayerId[] = []
    for (const id of team.roster) {
      const p = players.get(id)
      if (p && p.contract.yearsRemaining <= 0 && !args.keep?.(p, team)) {
        expired.push({ playerId: id, teamId: team.id })
      } else {
        keep.push(id)
      }
    }
    if (keep.length !== team.roster.length) {
      team.roster = keep
      team.finances.capUsed = capUsedFor(team, players)
    }
  }
  return { expired }
}

/** Rostered players in the group whose contracts extend beyond this season. */
function secureCount(team: Team, players: Map<PlayerId, Player>, group: PositionGroup): number {
  let n = 0
  for (const id of team.roster) {
    const p = players.get(id)
    if (p && groupOf(p) === group && p.contract.yearsRemaining > 0) n++
  }
  return n
}

/** AI keeps quality, youth, and anyone whose exit would gut a position group. */
function isKeeper(team: Team, player: Player, players: Map<PlayerId, Player>): boolean {
  const group = groupOf(player)
  if (secureCount(team, players, group) < ROSTER_MINIMUMS[group]) return true
  const ovr = playerOverall(player)
  return ovr >= KEEPER_OVERALL || (player.age <= 23 && ovr >= 48)
}

/**
 * Does THIS GM want his expiring UFA back? A position group below its minimum
 * always does. Otherwise the player must still be a regular (at or above the
 * club's weakest regular at his spot) — a loyal GM gives his own a few points
 * of benefit of the doubt, a rebuilding one lets a 30-something walk unless he
 * is loyal to a fault, and a young player with a future is kept.
 */
function personaWantsBack(
  team: Team,
  player: Player,
  players: Map<PlayerId, Player>,
  gm: { loyalty: number; capDiscipline: number },
  posture: 'contend' | 'retool' | 'rebuild',
): boolean {
  const group = groupOf(player)
  if (secureCount(team, players, group) < ROSTER_MINIMUMS[group]) return true
  const ovr = playerOverall(player)
  if (player.age <= 23 && ovr >= 48) return true
  if (posture === 'rebuild' && player.age >= 30 && gm.loyalty < 0.7) return false
  const n = group === 'G' ? 2 : group === 'D' ? 6 : 12
  const others = team.roster
    .map((id) => players.get(id))
    .filter((p): p is Player => !!p && p.id !== player.id && groupOf(p) === group && p.contract.yearsRemaining > 0)
    .map(playerOverall)
    .sort((a, b) => b - a)
  const bar = others[n - 1] ?? 0
  return ovr >= bar - 4 * gm.loyalty - (posture === 'contend' ? 1 : 0)
}

/** An unrestricted man has to be worth a market to want one. */
const TEST_MARKET_OVERALL = 72
const TEST_MARKET_MAX_AGE = 33

/**
 * Does he want to see July 1 before he signs anything? Some unrestricted men
 * do, whatever their club offers in June: the ambitious more, the loyal less.
 * Before 2026-12-20 every UFA a club wanted and could fit re-signed at his ask
 * in June, so July held only the men nobody kept: 7-13 unrestricted men rated
 * 70+ a summer once clubs priced re-signings on next season's books
 * (docs/CONTRACTS-AUDIT.md). Deterministic per man and summer; his old club
 * can still bid for him on the open market like anyone else.
 */
export function testsMarket(player: Player, year: number): boolean {
  if (rightsWhenUp(player) !== 'UFA') return false
  if (playerOverall(player) < TEST_MARKET_OVERALL || player.age > TEST_MARKET_MAX_AGE) return false
  const pers = player.personality
  const p = 0.25 + ((pers.ambition - 10.5) / 19) * 0.3 - ((pers.loyalty - 10.5) / 19) * 0.3
  const roll = new Rng(deriveSeed(hashId(player.id as string), year, 7717)).float(0, 1)
  return roll < Math.max(0.05, Math.min(0.45, p))
}

/** What a man says to his own club's best honest offer: whether he signs, and the share of his ask it takes. */
export interface Will { signs: boolean; price: number; years?: number }
const willing = (ask: { salary: number; years: number }, will: Will | undefined): { salary: number; years: number } =>
  will ? { salary: Math.max(leagueMinSalary(), Math.min(maxContract(), roundTo25k(ask.salary * will.price))), years: will.years ?? ask.years } : ask

/** Core men only: an AI club extends the players it builds around early and
 *  leaves the depth to June. */
export const AI_EXTENSION_OVERALL = 72

/**
 * WHEN AN AI CLUB EXTENDS ITS MAN, if it does. Real clubs lock up most of
 * their core a year early: some the week the market quiets in July, more
 * through the fall, a few in the run-up to the deadline; the rest go to June.
 * Before 2026-12-20 every AI re-signing happened in one June batch (one AI
 * extension in four autopilot seasons; docs/CONTRACTS-AUDIT.md). Deterministic
 * per man and season: `summer` from FA day 3 on, `fall` and `winter` as a share
 * of the regular season (the deadline sits at 0.75), `june` for no early deal.
 */
export function aiExtensionSlot(player: Player, year: number): { when: 'summer' | 'fall' | 'winter' | 'june'; at: number } {
  const rng = new Rng(deriveSeed(hashId(player.id as string), year, 9101))
  const r = rng.float(0, 1)
  const at = rng.float(0, 1)
  if (r < 0.3) return { when: 'summer', at: 3 + Math.floor(at * 6) }
  if (r < 0.6) return { when: 'fall', at: at * 0.35 }
  if (r < 0.75) return { when: 'winter', at: 0.45 + at * 0.28 }
  return { when: 'june', at: 0 }
}

/**
 * The deal an AI club offers its own final-year man today, or null when it
 * won't: he isn't core, it doesn't want him back, his camp wants July 1, or
 * the deal doesn't fit NEXT season's books with a cushion. `committedNext` is
 * the club's payroll already promised to next season (deals running past this
 * one plus extensions already signed). Priced like a June re-signing
 * (ownClubAsk), so an early deal is neither a bargain nor a premium.
 */
export function aiExtensionOffer(args: {
  team: Team
  player: Player
  players: Map<PlayerId, Player>
  year: number
  committedNext: number
  persona: { loyalty: number; capDiscipline: number }
  posture: 'contend' | 'retool' | 'rebuild'
  /** What the man himself wants (engine/mind). Absent: the old roll ({@link testsMarket}). */
  will?: (player: Player) => Will
}): { salary: number; years: number } | null {
  const { team, player, players, year } = args
  const will = args.will?.(player)
  if (player.contract.yearsRemaining !== 1 || player.retiredYear !== undefined) return null
  if (playerOverall(player) < AI_EXTENSION_OVERALL) return null
  if (rightsWhenUp(player) === 'UFA') {
    if (!personaWantsBack(team, player, players, args.persona, args.posture)) return null
    if (will ? !will.signs : testsMarket(player, year)) return null
  }
  const ask = willing(ownClubAsk(player, year), will)
  const cushion = team.finances.salaryCap * 0.03 * args.persona.capDiscipline
  if (args.committedNext + ask.salary > team.finances.salaryCap - cushion) return null
  return { salary: ask.salary, years: Math.min(maxTermOwnClub(), ask.years) }
}

/**
 * WHY an AI club's core man has no extension when one was due (the Wire's
 * "talks have stalled" line): the same checks as {@link aiExtensionOffer}, in
 * the same order, named. `null` when the offer would be made (or he isn't a
 * final-year core man at all).
 */
export function aiExtensionBlocker(args: Parameters<typeof aiExtensionOffer>[0]): 'notWanted' | 'market' | 'cap' | null {
  const { team, player, players, year } = args
  if (player.contract.yearsRemaining !== 1 || player.retiredYear !== undefined) return null
  if (playerOverall(player) < AI_EXTENSION_OVERALL) return null
  const will = args.will?.(player)
  if (rightsWhenUp(player) === 'UFA') {
    if (!personaWantsBack(team, player, players, args.persona, args.posture)) return 'notWanted'
    if (will ? !will.signs : testsMarket(player, year)) return 'market'
  }
  const ask = willing(ownClubAsk(player, year), will)
  const cushion = team.finances.salaryCap * 0.03 * args.persona.capDiscipline
  if (args.committedNext + ask.salary > team.finances.salaryCap - cushion) return 'cap'
  return null
}

/**
 * Resign stage: each AI club offers its expiring keepers their full ask, best
 * players first, while the new deal fits under the cap (the expiring player's
 * old salary comes off as the new one goes on). Players the club can't afford
 * or doesn't rate are left to expire into the FA pool. The user's club is
 * never touched.
 */
export function aiResignDay(args: {
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  userTeamId: TeamId
  year: number
  /** The season these deals start in (next season, in a summer). Default: year. */
  dealYear?: number
  rng: Rng
  /** LW-econ: the GM's character decides who is worth keeping (loyalty keeps
   *  his own, capDiscipline keeps a cushion, a rebuild lets veterans walk).
   *  Absent -> the original "keep anyone >= 55" rule. */
  personaOf?: (teamId: TeamId) => { loyalty: number; capDiscipline: number }
  postureOf?: (teamId: TeamId) => 'contend' | 'retool' | 'rebuild'
  /** The league year whose summer it is. A re-signing is a deal for NEXT
   *  season, so it has to fit next season's books (see {@link capHitFor}):
   *  every other expiring contract is already off them. Absent: this
   *  season's books, with every expiring deal still counted, which made
   *  clubs with real room let their best young RFAs walk for nothing
   *  (docs/CONTRACTS-AUDIT.md). */
  summerOf?: number
  /** The cap floor. A club headed under it next season with every one of its own
   *  men back keeps the ones it would have let walk, and pays its own the market
   *  price and a little over (see {@link floorPremium}): it has to spend the
   *  money somewhere. */
  floorOf?: (team: Team) => number
  /** Club-elected arbitration, filed at most once a club, on a restricted man
   *  with hearing rights: the deal a hearing gets him at, or null to pay his
   *  ask. `fits` says whether that ask fits the club's books. */
  arbitrate?: (team: Team, player: Player, ask: { salary: number; years: number }, fits: boolean) => { salary: number; years: number } | null
  /** What each man wants (engine/mind). Absent: the old roll ({@link testsMarket}). */
  will?: (player: Player, team: Team) => Will
}): {
  signings: Array<{ playerId: PlayerId; teamId: TeamId; salary: number; years: number; arbitration?: true }>
  /** Wanted unrestricted men who chose to hear July 1 offers instead. */
  testing: Array<{ playerId: PlayerId; teamId: TeamId }>
} {
  const { teams, players, userTeamId, year, rng, summerOf } = args
  const signings: Array<{ playerId: PlayerId; teamId: TeamId; salary: number; years: number; arbitration?: true }> = []
  const testing: Array<{ playerId: PlayerId; teamId: TeamId }> = []

  // The farm side is aiResignFarmDay.
  const aiTeams = [...teams.values()]
    .filter((t) => t.id !== userTeamId && t.tier !== 'ahl')
    .sort(byId)
  for (const team of aiTeams) {
    const expiring = team.roster
      .map((id) => players.get(id))
      .filter((p): p is Player => p !== undefined && p.contract.yearsRemaining <= 0)
      .sort(byOverallDesc)
    const spendUp = args.floorOf === undefined || summerOf === undefined ? 0 : floorPremium({
      used: capUsedFor(team, players, summerOf) + expiring.reduce((sum, p) => sum + ownClubAsk(p, year).salary, 0),
      floor: args.floorOf(team), cap: team.finances.salaryCap, rosterSize: team.roster.length,
    })
    const mustSpend = spendUp > 0

    let filed = false
    for (const player of expiring) {
      const restricted = contractStatus(player) !== 'UFA'
      const will = args.will?.(player, team)
      if (restricted) {
        // A restricted FA has no leverage — his club qualifies him and he can't
        // walk, so we skip the acceptance check. The club only declines a fringe
        // RFA when the position is already stocked (he then reaches the open pool).
        const group = groupOf(player)
        if (
          playerOverall(player) < RFA_WALKAWAY_OVERALL &&
          secureCount(team, players, group) >= ROSTER_MINIMUMS[group]
        ) {
          continue
        }
      } else {
        // Unrestricted: the club must both want him and win the negotiation.
        const wanted = args.personaOf
          ? personaWantsBack(team, player, players, args.personaOf(team.id), args.postureOf?.(team.id) ?? 'retool')
          : isKeeper(team, player, players)
        if (!wanted && !(mustSpend && isKeeper(team, player, players))) continue
        // His camp may want July 1 more than June's number (testsMarket).
        if (summerOf !== undefined && (will ? !will.signs : testsMarket(player, year))) {
          testing.push({ playerId: player.id, teamId: team.id })
          continue
        }
        const ask = ownClubAsk(player, year)
        if (!offerAcceptable(player, ask, ask, rng) && !will) continue
      }
      const without = summerOf === undefined
        ? capUsedFor(team, players) - player.contract.salary
        : capUsedFor(team, players, summerOf) - capHitFor(player, summerOf)
      let ask = willing(ownClubAsk(player, year), will)
      if (mustSpend) {
        // The money goes to the men who play for it, not to a stranger in September.
        const going = askTerms(player, year)
        ask = { ...going, salary: Math.max(going.salary, Math.min(roundTo25k(going.salary * (1 + spendUp)), maxContract())) }
      }
      let ruled = false
      if (args.arbitrate && restricted && !filed && !mustSpend && arbitrationEligible(player)) {
        const cushion = team.finances.salaryCap * 0.03 * (args.personaOf?.(team.id).capDiscipline ?? 0)
        const deal = args.arbitrate(team, player, ask, without + ask.salary <= team.finances.salaryCap - cushion)
        if (deal) {
          ask = deal
          ruled = true
          filed = true
        }
      }
      const prospective = without + ask.salary
      if (prospective > team.finances.salaryCap) continue
      // A disciplined GM keeps a cushion — but never at the cost of his best.
      if (args.personaOf) {
        const gm = args.personaOf(team.id)
        const cushion = team.finances.salaryCap * 0.03 * gm.capDiscipline
        const topThree = team.roster
          .map((id) => players.get(id))
          .filter((p): p is Player => !!p)
          .sort(byOverallDesc)
          .slice(0, 3)
          .some((p) => p.id === player.id)
        if (!topThree && prospective > team.finances.salaryCap - cushion) continue
      }
      signPlayer({ team, player, salary: ask.salary, years: ask.years, year: args.dealYear ?? year, players, summerOf })
      signings.push({ playerId: player.id, teamId: team.id, salary: ask.salary, years: ask.years, ...(ruled ? { arbitration: true as const } : {}) })
    }
  }
  return { signings, testing }
}

/** The farm's term: a prospect's camp doesn't get long money for a minor-league year. */
const FARM_RESIGN_MAX_YEARS = 2

/**
 * Resign stage, the farm side: each AI organisation keeps the affiliate men it
 * still holds restricted rights on, if they're worth keeping (see {@link
 * farmPriority}). Like an NHL RFA he has no leverage, so he signs at his ask; if
 * a one-way ask doesn't fit the cap or the GM's cushion the club tenders him
 * instead, a year at his qualifying offer, and he takes it. It only passes when
 * even that won't fit or the 50-contract list is full. Unrestricted veterans
 * walk. He stays on the farm either way. The user's club is never touched.
 */
export function aiResignFarmDay(args: {
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  userTeamId: TeamId
  year: number
  /** The season these deals start in (next season, in a summer). Default: year. */
  dealYear?: number
  personaOf?: (teamId: TeamId) => { loyalty: number; capDiscipline: number }
  /** An unsigned draft pick on the farm's paper is not a deal coming up. */
  skip?: (player: Player) => boolean
  /** Room on the organisation's contract list. */
  hasContractRoom?: (team: Team) => boolean
}): { signings: Array<{ playerId: PlayerId; teamId: TeamId; salary: number; years: number }> } {
  const { teams, players, userTeamId, year } = args
  const signings: Array<{ playerId: PlayerId; teamId: TeamId; salary: number; years: number }> = []
  const clubs = [...teams.values()]
    .filter((t) => t.id !== userTeamId && t.tier !== 'ahl' && t.tier !== 'world' && t.affiliateId)
    .sort(byId)
  for (const parent of clubs) {
    const farm = teams.get(parent.affiliateId as TeamId)
    if (!farm) continue
    const expiring = farm.roster
      .map((id) => players.get(id))
      .filter((p): p is Player =>
        !!p && p.contract.yearsRemaining <= 0 && !args.skip?.(p) && contractStatus(p) === 'RFA' && farmPriority(p) === 'key')
      .sort(byOverallDesc)
    const cushion = args.personaOf ? parent.finances.salaryCap * 0.03 * args.personaOf(parent.id).capDiscipline : 0
    for (const player of expiring) {
      if (args.hasContractRoom && !args.hasContractRoom(parent)) break
      const ask = ownClubAsk(player, year)
      const tender = !farmDealFits(parent, ask.salary, players, cushion)
      const salary = tender ? qualifyingOffer(player) : ask.salary
      if (tender && !farmDealFits(parent, salary, players, cushion)) continue
      const years = tender ? 1 : Math.min(ask.years, FARM_RESIGN_MAX_YEARS)
      signFarmDeal({ parent, farm, player, salary, years, year: args.dealYear ?? year, players })
      signings.push({ playerId: player.id, teamId: parent.id, salary, years })
    }
  }
  return { signings }
}

/**
 * One free-agency day. The pool is ranked by overall; a player decides once
 * `faDay` reaches `1 + floor(rank / 3)`, so the best names come off the board
 * first. A deciding player signs with the AI club (never the user's) that has
 * the largest positional shortfall vs the 14F/7D/2G targets — cap space breaks
 * ties, with a small rng jitter for variety — provided the club can fit the
 * salary and has a roster spot. Lingering free agents discount their ask 5%
 * per day they've gone unsigned (floor 70%). Unsigned players stay in the pool
 * and re-test on later days; the caller removes signed ids from its pool.
 *
 * Posture (optional, LW3): a club's competitive window shapes who it chases. A
 * rebuilding team builds through youth — it won't hand a 30-something UFA
 * multi-year term, and it stays out of the top of the market; it'll still take a
 * cheap short-term stopgap. A contender leans in: high-impact UFAs get a scoring
 * nudge so the best names actually land with clubs trying to win now. Absent
 * `postureOf`, every club is treated as 'retool' and behaviour is unchanged.
 */
const REBUILD_MAX_UFA_AAV = 5_500_000 // rebuilders don't shop the top of the market
export function aiFreeAgencyDay(args: {
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  freeAgentIds: PlayerId[]
  userTeamId: TeamId
  year: number
  /** The season these deals start in (next season, in a summer). Default: year. */
  dealYear?: number
  rng: Rng
  faDay: number
  postureOf?: (teamId: TeamId) => 'contend' | 'retool' | 'rebuild'
  /** The living market (LW-econ). When supplied, clubs BID on talent by upgrade x
   *  posture x their GM, and each player CHOOSES between competing offers
   *  (money, term, a contender, a role). Absent -> the original deficit rule. */
  market?: FaMarketContext
  /** The user's standing offers, entered into the same market (market only). */
  userBids?: Map<string, FaUserBid>
  /** Each man's decision day (market only); default {@link faDecisionDay}. */
  decisionDayOf?: (p: Player) => number
  /** Market only: the camps' memory (see {@link FaMarketMemo}). When supplied,
   *  a close race is worked the way faDecision.ts says: the agent takes the
   *  leading number to the runner-up once, and a top name in the opening days
   *  sleeps on it once. Absent -> every man signs the best offer on his day. */
  memo?: FaMarketMemo
}): { signings: FaSigning[]; userOutcomes?: FaUserOutcome[] } {
  if (args.market) return marketFreeAgencyDay({ ...args, market: args.market })
  const { teams, players, freeAgentIds, userTeamId, year, rng, faDay } = args
  const postureOf = args.postureOf ?? ((): 'retool' => 'retool')
  const signings: Array<{ playerId: PlayerId; teamId: TeamId; salary: number; years: number }> = []

  const rostered = new Set<PlayerId>()
  for (const team of teams.values()) {
    for (const id of team.roster) rostered.add(id)
  }

  const pool = freeAgentIds
    .map((id) => players.get(id))
    .filter((p): p is Player => p !== undefined && !rostered.has(p.id))
    .sort(byOverallDesc)

  // Exclude AHL affiliates — they are not part of the NHL free-agency pool.
  const aiTeams = [...teams.values()]
    .filter((t) => t.id !== userTeamId && t.tier !== 'ahl')
    .sort(byId)

  for (let rank = 0; rank < pool.length; rank++) {
    const player = pool[rank]
    const decisionDay = 1 + Math.floor(rank / FA_DECISIONS_PER_DAY)
    if (decisionDay > faDay) continue

    const ask = askTerms(player, year)
    const discount = Math.max(0.7, 1 - 0.05 * (faDay - decisionDay))
    const salary = Math.max(leagueMinSalary(), roundTo25k(ask.salary * discount))
    const group = groupOf(player)
    const ovr = playerOverall(player)

    let best: Team | null = null
    let bestScore = -Infinity
    for (const team of aiTeams) {
      if (team.roster.length >= MAX_ROSTER_SIZE) continue
      const deficit = ROSTER_TARGETS[group] - secureCount(team, players, group)
      if (deficit <= 0) continue
      const space = capSpace(team, players)
      if (space < salary) continue
      const posture = postureOf(team.id)
      if (posture === 'rebuild') {
        // A rebuilding club builds through youth: no multi-year money to an
        // aging vet, and no shopping at the top of the market. Cheap, short
        // stopgaps only.
        if (player.age >= 30 && ask.years >= 2) continue
        if (salary >= indexed(REBUILD_MAX_UFA_AAV)) continue
      }
      // Contenders chase the difference-makers — a nudge so the best available
      // gravitates to a club actually pushing for now.
      const contendPull = posture === 'contend' && ovr >= 78 ? 5e8 : 0
      const score = deficit * 1e9 + contendPull + space + rng.float(0, 1e6)
      if (score > bestScore) {
        bestScore = score
        best = team
      }
    }
    if (!best) continue

    signPlayer({ team: best, player, salary, years: ask.years, year: args.dealYear ?? year, players })
    signings.push({ playerId: player.id, teamId: best.id, salary, years: ask.years })
  }
  return { signings }
}

/**
 * Seed pick ownership at career start: every club owns its own picks for the
 * next `yearsAhead` drafts (default 3) across `rounds` rounds (default 2).
 * Ordered year → round → team for stable display.
 */
export function initialPicks(args: {
  teamIds: TeamId[]
  firstDraftYear: number
  yearsAhead?: number
  rounds?: number
}): DraftPick[] {
  const { teamIds, firstDraftYear, yearsAhead = 3, rounds = 2 } = args
  const picks: DraftPick[] = []
  for (let y = 0; y < yearsAhead; y++) {
    for (let round = 1; round <= rounds; round++) {
      for (const teamId of teamIds) {
        picks.push({
          year: firstDraftYear + y,
          round,
          originalTeamId: teamId,
          ownerTeamId: teamId
        })
      }
    }
  }
  return picks
}

/* ─────────────────────── the living FA market (LW-econ) ─────────────────────── */

/** What a club's front office brings to the July market. */
export interface FaMarketContext {
  /** GM axes the market reads (a GmPersona satisfies this). */
  personaOf: (teamId: TeamId) => { aggression: number; capDiscipline: number; name: string }
  postureOf: (teamId: TeamId) => 'contend' | 'retool' | 'rebuild'
  /** 1 = the best contender (a contender is a selling point to a veteran).
   *  The career reads it from last season's finish blended with the roster
   *  as it stands, so a club is not a non-contender for a day because its own
   *  free agents are on the market. */
  strengthRankOf: (teamId: TeamId) => number
  /** The club's cap floor — a club below it bids hard to get there. */
  floorOf: (team: Team) => number
  /** Big free agents (a top-of-the-market ask) this club has already signed
   *  this summer. Each one cools its next bid for another: the budget and the
   *  ice time are spoken for (playtest 2026-12-14: one club signed every top
   *  free agent two summers running). Absent: none. */
  landedOf?: (teamId: TeamId) => number
  /** What moves this man between offers (engine/mind): how he bends the parts that are not money, and what a club means
   *  to him that no offer sheet shows. Absent: the rule by age and character alone. */
  tasteOf?: (player: Player) => MarketTaste | undefined
}

export interface MarketTaste {
  term: number
  win: number
  role: number
  /** Share of his asking price, small and bounded. */
  pull: (teamId: TeamId) => number
}

/** A free agent whose ask is this share of the ceiling or more is a top name
 *  (faDecision.ts TOP_ASK_SHARE): the ones a stacked club stops chasing. */
export const BIG_FA_SHARE = 0.04
/** How many big free agents one club signs in a summer before it stops bidding
 *  on another. */
export const MAX_BIG_FA_PER_SUMMER = 2

export interface FaSigning {
  playerId: PlayerId
  teamId: TeamId
  salary: number
  years: number
  /** How many clubs bid (market only). */
  suitors?: number
  /** The factor that won him (market only). */
  reason?: string
}

/** The weakest regular at a group, among players under contract beyond now. */
function marketReplacementLevel(team: Team, players: Map<PlayerId, Player>, group: PositionGroup): number {
  const n = group === 'G' ? 2 : group === 'D' ? 6 : 12
  const ovrs = team.roster
    .map((id) => players.get(id))
    .filter((p): p is Player => !!p && groupOf(p) === group && p.contract.yearsRemaining > 0)
    .map(playerOverall)
    .sort((a, b) => b - a)
  return ovrs[n - 1] ?? 0
}

/** What a club brings to the July market, read once and refreshed when it
 *  signs someone — the inputs every one of its bids is built from. */
export interface ClubMarketState {
  team: Team
  gm: { aggression: number; capDiscipline: number; name: string }
  posture: 'contend' | 'retool' | 'rebuild'
  room: number
  underFloor: boolean
  /** What it bids over the going rate because it has to spend ({@link floorPremium}). */
  floorPay: number
  deficit: Record<PositionGroup, number>
  replacement: Record<PositionGroup, number>
  /** Big free agents it has signed this summer ({@link FaMarketContext.landedOf}). */
  landed?: number
  /** The men it is after ({@link setShortlists}). Absent: it bids on anyone it wants. */
  targets?: ReadonlySet<string>
}

/** A floor club's bid over the going rate: at least this, at most FLOOR_PAY_MAX. */
const FLOOR_PAY_MIN = 0.05
export const FLOOR_PAY_MAX = 0.3
/** Short by this share of the ceiling once its roster is filled, a club bids the most. */
const FLOOR_PAY_FULL_GAP = 0.12

/**
 * What a club under the floor bids over the going rate. The gap that counts is
 * the one left once its empty seats are filled with depth men, because half a
 * roster is open on July 1 and most clubs read as under the floor that day. A
 * club that has to find $12M signs real players at a premium in July; before
 * 2026-12-21 it bid 5% over whatever the gap, lost them, and paid what was left
 * in September up to three times their price (docs/CONTRACTS-AUDIT.md).
 */
export function floorPremium(args: { used: number; floor: number; cap: number; rosterSize: number }): number {
  const open = Math.max(0, 23 - args.rosterSize)
  const gap = args.floor - args.used - open * 1.5 * leagueMinSalary()
  if (gap <= 0) return 0
  return FLOOR_PAY_MIN + (FLOOR_PAY_MAX - FLOOR_PAY_MIN) * Math.min(1, gap / (FLOOR_PAY_FULL_GAP * args.cap))
}

export function clubMarketState(team: Team, players: Map<PlayerId, Player>, market: FaMarketContext): ClubMarketState {
  const used = capUsedFor(team, players)
  const groups: PositionGroup[] = ['F', 'D', 'G']
  const landed = market.landedOf?.(team.id) ?? 0
  return {
    ...(landed > 0 ? { landed } : {}),
    team,
    gm: market.personaOf(team.id),
    posture: market.postureOf(team.id),
    room: team.finances.salaryCap - used,
    underFloor: used < market.floorOf(team),
    floorPay: floorPremium({ used, floor: market.floorOf(team), cap: team.finances.salaryCap, rosterSize: team.roster.length }),
    deficit: Object.fromEntries(groups.map((g) => [g, ROSTER_TARGETS[g] - secureCount(team, players, g)])) as Record<PositionGroup, number>,
    replacement: Object.fromEntries(groups.map((g) => [g, marketReplacementLevel(team, players, g)])) as Record<PositionGroup, number>,
  }
}

/** Every AI club's market state, in the market's own (stable) order. */
export function marketClubs(teams: Map<TeamId, Team>, players: Map<PlayerId, Player>, userTeamId: TeamId, market: FaMarketContext): ClubMarketState[] {
  return [...teams.values()]
    .filter((t) => t.id !== userTeamId && t.tier !== 'ahl' && t.tier !== 'world')
    .sort(byId)
    .map((t) => clubMarketState(t, players, market))
}

/**
 * The day a free agent makes his decision. July 1 is the FRENZY: the big
 * contracts (an ask of 2.5% of the ceiling or more) are all decided on day 1,
 * the way the real market moves at noon ET. The middle class follows over the
 * next two days, and the depth market trickles through the rest of the week.
 * Keyed to the ask (economy-scaled), not the day's pool rank, so the day is
 * stable as the pool thins.
 */
export function faDecisionDay(player: Player, year: number, salaryCap: number): number {
  const share = askTerms(player, year).salary / Math.max(1, salaryCap)
  if (share >= 0.025) return 1
  if (share >= 0.015) return 2
  if (share >= 0.011) return 3
  return 4 + (hashId(player.id as string) % 4)
}

/** How many of the class decide on July 1 itself — the frenzy — and how
 *  many a day after that. */
export const FRENZY_SHARE = 0.25
export const FRENZY_MIN = 12
export const FRENZY_MAX = 40
const AFTER_FRENZY_PER_DAY = 6

/**
 * Decision day from a man's place in the class as it stood at the open (see
 * OffseasonState.faClassOrder): the top quarter of the class (12–40 men) on
 * day 1, then six a day. A man who joined the market later decides on the day
 * he is asked (`today`).
 */
export function faClassDecisionDay(rank: number, classSize: number, today: number): number {
  if (rank < 0) return Math.max(1, today)
  const frenzy = Math.max(FRENZY_MIN, Math.min(FRENZY_MAX, Math.round(classSize * FRENZY_SHARE)))
  if (rank < frenzy) return 1
  return 2 + Math.floor((rank - frenzy) / AFTER_FRENZY_PER_DAY)
}

/** How much a club wants a free agent: what he adds over its weakest
 *  regular at his position, weighed by its window, plus an empty roster slot
 *  or a payroll under the floor. The same rule for every club, the GM's too
 *  (it is also the pitch: the club that wants him most sells hardest). */
export function clubWant(c: ClubMarketState, player: Player): number {
  const group = groupOf(player)
  const upgrade = playerOverall(player) - c.replacement[group]
  const deficit = c.deficit[group]
  const postureW = c.posture === 'contend' ? 1.35 : c.posture === 'retool' ? 1 : player.age <= 25 ? 0.9 : 0.45
  return Math.max(0, upgrade) * postureW + (deficit > 0 ? 2 + deficit : 0) + (c.underFloor ? 4 : 0)
}

/** One club's offer to one free agent, as the market builds it. */
export interface FaMarketBid {
  teamId: TeamId
  salary: number
  years: number
  /** His overall over the club's weakest regular at his position. */
  upgrade: number
  /** How much the club wants him (its bid's priority on the day). */
  want: number
  /** The user's own standing offer, entered into the same choice. */
  user?: boolean
  /** What this club has going for it with him beyond the offer (his agent's
   *  trust in its GM, the GM's name, a role promised, old ties). Small and
   *  bounded; only the GM's own offer carries one today. */
  edge?: number
}

/**
 * The prove-it deal. A man still on the market two days after he was ready to sign has found that nobody can pay his price, and takes one
 * year for what there is, the way it goes in the real league: any club may offer it, a rebuilding one too (it can move him at the
 * deadline), and the GM's own one-year offer is held to the same floor. By days past his decision day, the least share of that day's price
 * he takes. Until 2026-12-30 nobody proposed it: by the third summer 16 to 20 clubs had no room, the rebuilding ones would not talk, and
 * 3 to 9 men of 74+ a summer, a 93 goalie among them, went abroad without one offer.
 */
export const PROVE_IT = { from: 2, share: 0.9, perDay: 0.1, least: 0.6, extra: 2 }

/** The least a free agent takes today on a deal this long. */
export function faFloor(player: Player, year: number, faDay: number, decisionDay: number, years: number): number {
  const base = marketTerms(player, year, faDay, decisionDay).base
  const late = faDay - decisionDay - PROVE_IT.from
  return years === 1 && late >= 0 ? Math.max(leagueMinSalary(), base * Math.max(PROVE_IT.least, PROVE_IT.share - PROVE_IT.perDay * late)) : 0.9 * base
}

/** His price today: his ask, a little less for every day he has waited past his decision day. */
interface MarketTerms { base: number; years: number; proveIt?: number }
function marketTerms(player: Player, year: number, faDay: number, decisionDay: number): MarketTerms & { ask: number } {
  const ask = askTerms(player, year)
  const discount = Math.max(0.7, 1 - 0.05 * Math.max(0, faDay - decisionDay))
  const base = Math.max(leagueMinSalary(), roundTo25k(ask.salary * discount))
  const late = faDay - decisionDay - PROVE_IT.from
  return {
    ask: ask.salary, years: ask.years, base,
    ...(late >= 0 ? { proveIt: Math.max(leagueMinSalary(), base * Math.max(PROVE_IT.least, PROVE_IT.share - PROVE_IT.perDay * late)) } : {}),
  }
}

/** What one club would put in front of him, or null when it can't or won't. */
function clubBid(c: ClubMarketState, player: Player, terms: MarketTerms & { ask: number }): FaMarketBid | null {
  if (c.team.roster.length >= MAX_ROSTER_SIZE) return null
  const { gm, posture, room, underFloor } = c
  const upgrade = playerOverall(player) - c.replacement[groupOf(player)]
  const tooOld = posture === 'rebuild' && player.age >= 30 && terms.years >= 2 && !underFloor
  const tooDear = posture === 'rebuild' && terms.base >= indexed(REBUILD_MAX_UFA_AAV) && player.age > 25 && c.floorPay <= FLOOR_PAY_MIN
  if ((tooOld || tooDear) && terms.proveIt === undefined) return null
  // Diminishing pull: a club that has already landed big names this summer
  // wants the next one less, and past the limit it is out of that market.
  const landed = terms.ask >= BIG_FA_SHARE * c.team.finances.salaryCap ? c.landed ?? 0 : 0
  // The limit is there so one club does not buy the whole class on July 1. For a man who is left it stretches by two, on one year.
  const stretched = landed >= MAX_BIG_FA_PER_SUMMER
  if (landed >= MAX_BIG_FA_PER_SUMMER + (terms.proveIt === undefined ? 0 : PROVE_IT.extra)) return null
  const want = clubWant(c, player) / (1 + 0.6 * landed)
  if (want <= 0.5) return null
  const over = (0.1 * gm.aggression * Math.min(1, Math.max(0, upgrade) / 6)) / (1 + landed) + Math.max(c.floorPay, underFloor ? FLOOR_PAY_MIN : 0)
  // A club may bid over his ask, never over the most one man can earn (20% of the ceiling).
  const salary = Math.min(maxContract(), roundTo25k(terms.base * (1 + over)))
  const cushion = underFloor ? 0 : c.team.finances.salaryCap * 0.02 * gm.capDiscipline
  if (salary > room - cushion) {
    // He has waited: one year, for the room there is.
    const left = Math.floor((room - cushion) / 25_000) * 25_000
    return terms.proveIt !== undefined && left >= terms.proveIt ? { teamId: c.team.id, salary: left, years: 1, upgrade, want } : null
  }
  return { teamId: c.team.id, salary, years: stretched || tooOld || tooDear || (posture === 'rebuild' && player.age >= 30) ? 1 : terms.years, upgrade, want }
}

/** How far a club's own taste moves a man up or down its list: its scouts like some men more than others. */
const TASTE = 0.65
/** A club chases more men than it has seats for, because it will lose some of them. */
const CHASE_PER_SEAT = 1.8
/** ...and it can only promise its money so many times over. */
const CHASE_MONEY = 2.6
/** Real front offices work the phones for a handful of men on 1 July. */
const SHORTLIST_MAX = 12

/**
 * Who each club is really after. A club that could use any winger alive still calls about a few: enough to fill the
 * seats it has open at each position and to look at one upgrade, inside the money it has, starting with the men it
 * wants most (what they add, by {@link clubWant}, and its own scouts' taste). Before 2026-12-23 every club bid on every
 * man who would have been any help at all, and a third-pair defenceman had 24 offers. No Rng: a club's list is the same
 * whenever it is read, and moves only when a man on it signs or its own roster changes.
 */
export function setShortlists(args: {
  clubs: ClubMarketState[]
  pool: readonly Player[]
  year: number
  faDay: number
  decisionDayOf: (p: Player) => number
}): void {
  const { clubs, pool, year, faDay } = args
  const priced = pool.map((p) => ({ p, group: groupOf(p), terms: marketTerms(p, year, faDay, args.decisionDayOf(p)) }))
  for (const c of clubs) {
    const list = priced
      .flatMap(({ p, group, terms }) => {
        const bid = clubBid(c, p, terms)
        if (!bid) return []
        const taste = 1 - TASTE + 2 * TASTE * ((hashId(`${c.team.id as string}|${p.id as string}|${year}`) % 1000) / 1000)
        return [{ id: p.id as string, group, salary: bid.salary, pull: bid.want ** 0.7 * taste }]
      })
      .sort((a, b) => b.pull - a.pull || (a.id < b.id ? -1 : 1))
    const seats: Record<PositionGroup, number> = {
      F: 1 + Math.round(Math.max(0, c.deficit.F) * CHASE_PER_SEAT),
      D: 1 + Math.round(Math.max(0, c.deficit.D) * CHASE_PER_SEAT),
      G: c.deficit.G > 0 ? 2 : 1,
    }
    let money = c.room * CHASE_MONEY
    const targets = new Set<string>()
    for (const t of list) {
      if (targets.size >= SHORTLIST_MAX) break
      if (seats[t.group] <= 0 || t.salary > money) continue
      seats[t.group]--
      money -= t.salary
      targets.add(t.id)
    }
    c.targets = targets
  }
}

/**
 * The bids a free agent draws TODAY, each club's own: wanting him is about
 * what he adds (his overall over the club's weakest regular), weighed by the
 * club's window, an empty roster slot or a payroll under the floor; the GM
 * shapes the money (aggression pays over for a real upgrade, a disciplined GM
 * keeps a cushion). Pure — the July market, the needs board and the agent's
 * "who has called" all read this one function. `rng` only adds the daily
 * jitter to how keen each club is; the offers themselves don't depend on it.
 */
export function marketBidsFor(args: {
  player: Player
  clubs: ClubMarketState[]
  year: number
  faDay: number
  decisionDay: number
  rng?: Rng
}): FaMarketBid[] {
  const { player, clubs, year, faDay, decisionDay, rng } = args
  const terms = marketTerms(player, year, faDay, decisionDay)
  const bids: FaMarketBid[] = []
  for (const c of clubs) {
    // Its list was made for July 1. Word gets round about a man who is still there and has come down.
    if (c.targets && !c.targets.has(player.id as string) && terms.proveIt === undefined) continue
    const bid = clubBid(c, player, terms)
    if (!bid) continue
    if (rng) bid.want += rng.float(0, 0.5)
    bids.push(bid)
  }
  return bids
}

/** Why a player picks an offer, in his words. */
export type FaReason = 'the money' | 'the term' | 'a chance to win' | 'the role'

export interface FaChoice {
  bid: FaMarketBid
  utility: number
  reason: FaReason
  /** His score of the offer by part: money, term, a contender, a role (the
   *  units of `utility`). Lets a caller say why one offer beat another
   *  ({@link reasonAhead}). */
  parts?: number[]
}

const FA_REASONS: FaReason[] = ['the money', 'the term', 'a chance to win', 'the role']

/** Why `ahead` beats `behind` in his eyes: the part where it leads by most
 *  (alone on the table, what the offer is mostly made of). True of the two
 *  offers it compares, so "the money" is never the reason a lower offer won. */
export function reasonAhead(ahead: FaChoice, behind?: FaChoice): FaReason {
  const a = ahead.parts
  if (!a) return ahead.reason
  const b = behind?.parts
  const edge = b ? a.map((v, i) => v - b[i]!) : a
  let bi = 0
  for (let i = 1; i < 4; i++) if (edge[i]! > edge[bi]!) bi = i
  return FA_REASONS[bi]!
}

/**
 * The PLAYER's choice among offers. MONEY leads: every offer is first its
 * salary against his ask, at his weight on a dollar ({@link faMoneyWeight}).
 * Term, a contender and a role are real but BOUNDED next to it: at an average
 * weight on money the whole contender spread (first-place club against the
 * last) is worth about 7% of his salary to a ring-chasing veteran and about 4%
 * to a young man, the term about 8% / 4%, the role about 4%. So an offer 20%
 * richer wins against any mix of the rest, and a close one can lose to a
 * contender, which is the market a GM can read.
 *
 * (Until 2026-12-14 the contender term ran to 0.45 against a money term of
 * about 0.45 x salary/ask: a playtester outbid the leader on seven top free
 * agents, one by 20%, and lost all seven to "a chance to win".)
 *
 * Returns every offer scored, best first, each with a reason that is true of
 * the offers it compares: the winner's is the part where it beats the
 * runner-up most (why he signs there), every other offer's is its pull, the
 * part where it comes closest to (or beats) the winner. A man never says he
 * went for "the money" to a club that paid less than the one he turned down.
 * Why the winner beat one particular offer is {@link reasonAhead}.
 */
/** His weight on money when he ranks offers ({@link rankOffers}): what a
 *  dollar is worth to him next to term, a contender and a role. */
export function faMoneyWeight(player: Player): number {
  return 0.45 + ((player.personality.ambition - 10.5) / 19) * 0.4
}

/** The non-money weights, in the same units as the money term. Exported for
 *  the tests that hold the bounds. */
export function faSideWeights(player: Player): { term: number; win: number; role: number } {
  const pers = player.personality
  return {
    term: 0.018 + (player.age >= 30 ? 0.018 : 0) - ((pers.determination - 10.5) / 19) * 0.008,
    win: 0.016 + (player.age >= 30 ? 0.014 : 0) + ((pers.ambition - 10.5) / 19) * 0.008,
    role: player.age <= 27 ? 0.018 : 0.008,
  }
}

export function rankOffers(args: {
  player: Player
  bids: FaMarketBid[]
  year: number
  strengthRankOf: (teamId: TeamId) => number
  nTeams: number
  rng?: Rng
  taste?: MarketTaste | undefined
}): FaChoice[] {
  const { player, bids, year, strengthRankOf, nTeams, rng } = args
  const ask = askTerms(player, year)
  const wMoney = faMoneyWeight(player)
  const plain = faSideWeights(player)
  const taste = args.taste
  const bent = taste ? { term: plain.term * taste.term, win: plain.win * taste.win, role: plain.role * taste.role } : plain
  // His wants move weight between the parts. They never add to the whole, so a clearly richer offer still wins.
  const keep = taste ? Math.min(1, (plain.term + plain.win + plain.role) / Math.max(1e-6, bent.term + bent.win + bent.role)) : 1
  const w = { term: bent.term * keep, win: bent.win * keep, role: bent.role * keep }
  const scored = bids.map((b) => {
    const money = b.salary / Math.max(1, ask.salary)
    const term = termSecurityScore(player, ask.years, b.years)
    const win = 1 - (strengthRankOf(b.teamId) - 1) / Math.max(1, nTeams - 1)
    const role = b.upgrade >= 4 ? 1 : b.upgrade >= 0 ? 0.6 : 0.25
    const parts = [wMoney * money, w.term * term, w.win * win, w.role * role]
    // Clubs that want him most also sell hardest: a small, capped pitch.
    const u = parts[0]! + parts[1]! + parts[2]! + parts[3]! + 0.001 * Math.min(10, b.want) + (b.edge ?? 0) + (taste ? wMoney * taste.pull(b.teamId) : 0) + (rng ? rng.float(0, 0.012) : 0.006)
    return { b, parts, u }
  })
  // Stable: the first offer at the top score wins ties (the market's order).
  const order = scored
    .map((x, i) => ({ x, i }))
    .sort((p, q) => q.x.u - p.x.u || p.i - q.i)
    .map((p) => p.x)
  const why = (ahead: (typeof scored)[number], behind: (typeof scored)[number] | undefined): FaReason =>
    reasonAhead({ bid: ahead.b, utility: ahead.u, reason: 'the money', parts: ahead.parts }, behind && { bid: behind.b, utility: behind.u, reason: 'the money', parts: behind.parts })
  return order.map((x, k) => ({
    bid: x.b,
    utility: x.u,
    // The winner: why he beats the runner-up. Everyone else: its pull against the winner.
    reason: k === 0 ? why(x, order[1]) : why(x, order[0]!),
    parts: x.parts,
  }))
}

/** What a free agent's camp has already done with his market this summer:
 *  taken its one extra night, gone back to the runner-up for more. Each
 *  happens once a man (faDecision.ts). Keyed by player id; the market writes it. */
export type FaMarketMemo = Record<string, { extended?: true; leveraged?: true }>

/** The user's standing offer, entered into the July market. */
export interface FaUserBid {
  salary: number
  years: number
}

/** What became of a user's standing offer on the day the player decided. */
export interface FaUserOutcome {
  playerId: PlayerId
  won: boolean
  salary: number
  years: number
  /** Why he chose the winner (you, or the club that beat you). */
  reason: FaReason | 'holdout'
  /** The club that won him when it wasn't you. */
  winnerTeamId?: TeamId
  winnerSalary?: number
  winnerYears?: number
  suitors: number
}

/**
 * July, alive. Each deciding free agent draws BIDS from every AI club that
 * wants him ({@link marketBidsFor}), and the user's standing offer goes into
 * the same pile. Then the PLAYER chooses ({@link rankOffers}), so the best
 * offer on paper doesn't always win. A user offer below his floor is a
 * holdout. The user's wins are returned for the career to sign (cap and
 * roster checks are the career's); every AI win is signed here.
 */
function marketFreeAgencyDay(args: {
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  freeAgentIds: PlayerId[]
  userTeamId: TeamId
  year: number
  /** The season these deals start in (next season, in a summer). Default: year. */
  dealYear?: number
  rng: Rng
  faDay: number
  market: FaMarketContext
  userBids?: Map<string, FaUserBid>
  decisionDayOf?: (p: Player) => number
  memo?: FaMarketMemo
}): { signings: FaSigning[]; userOutcomes: FaUserOutcome[] } {
  const { teams, players, freeAgentIds, userTeamId, year, rng, faDay, market } = args
  const signings: FaSigning[] = []
  const userOutcomes: FaUserOutcome[] = []
  const rostered = new Set<PlayerId>()
  for (const team of teams.values()) for (const id of team.roster) rostered.add(id)
  const pool = freeAgentIds
    .map((id) => players.get(id))
    .filter((p): p is Player => p !== undefined && !rostered.has(p.id))
    .sort(byOverallDesc)
  const clubs = marketClubs(teams, players, userTeamId, market)
  const nTeams = Math.max(2, clubs.length + 1)
  const userTeam = teams.get(userTeamId)
  const userState = userTeam ? clubMarketState(userTeam, players, market) : undefined
  const landedToday = new Map<string, number>()
  const decisionDayOf = args.decisionDayOf ?? ((p: Player): number => faDecisionDay(p, year, userTeam?.finances.salaryCap ?? SALARY_SCALE_BASE_CAP))
  const open = new Set(pool)
  const relist = (): void => setShortlists({ clubs, pool: [...open], year, faDay, decisionDayOf })
  relist()

  for (const player of pool) {
    const decisionDay = decisionDayOf(player)
    if (decisionDay > faDay) continue
    const bids = marketBidsFor({ player, clubs, year, faDay, decisionDay, rng })
    const ub = args.userBids?.get(player.id as string)
    if (ub && userState) {
      const floor = faFloor(player, year, faDay, decisionDay, ub.years)
      if (ub.salary < floor) {
        userOutcomes.push({ playerId: player.id, won: false, salary: ub.salary, years: ub.years, reason: 'holdout', suitors: bids.length })
      } else {
        bids.push({ teamId: userTeamId, salary: ub.salary, years: ub.years, upgrade: playerOverall(player) - userState.replacement[groupOf(player)], want: clubWant(userState, player), user: true })
      }
    }
    if (bids.length === 0) continue
    const taste = market.tasteOf?.(player)
    let ranked = rankOffers({ player, bids, year, strengthRankOf: market.strengthRankOf, nTeams, rng, taste })
    // A close race is not settled on the spot (faDecision.ts): his agent takes
    // the leading number back to the runner-up, once, and a top name in the
    // opening days takes one more night, once. The same rule the GM's own
    // offers are answered by.
    if (args.memo && ranked.length > 1 && ranked[0]!.utility - ranked[1]!.utility <= CLEAR_MARGIN) {
      const m = (args.memo[player.id as string] ??= {})
      const askSalary = askTerms(player, year).salary
      if (!m.leveraged) {
        m.leveraged = true
        const chaser = ranked[1]!
        const club = chaser.bid.user ? undefined : clubs.find((c) => c.team.id === chaser.bid.teamId)
        if (club) {
          const need = salaryToLead({ mine: chaser, rival: ranked[0]!, moneyWeight: faMoneyWeight(player), askSalary })
          const cushion = club.underFloor ? 0 : club.team.finances.salaryCap * 0.02 * club.gm.capDiscipline
          const raise = need === null ? null : rivalRaise({ bid: chaser.bid, need, aggression: club.gm.aggression, room: club.room - cushion })
          if (raise !== null) {
            chaser.bid.salary = raise
            ranked = rankOffers({ player, bids, year, strengthRankOf: market.strengthRankOf, nTeams, rng, taste })
          }
        }
      }
      const cap = userTeam?.finances.salaryCap ?? SALARY_SCALE_BASE_CAP
      if (
        !m.extended && faDay <= OPENING_MARKET_DAYS && faStature(askSalary, cap) === 'top' &&
        ranked[0]!.utility - ranked[1]!.utility <= COIN_FLIP_MARGIN
      ) {
        m.extended = true
        continue
      }
    }
    const best = ranked[0]!
    const suitors = bids.filter((b) => !b.user).length
    if (best.bid.user) {
      userOutcomes.push({ playerId: player.id, won: true, salary: best.bid.salary, years: best.bid.years, reason: best.reason, suitors })
      continue
    }
    const winner = clubs.find((c) => c.team.id === best.bid.teamId)!
    try {
      signPlayer({ team: winner.team, player, salary: best.bid.salary, years: best.bid.years, year: args.dealYear ?? year, players })
    } catch {
      continue
    }
    // The winner's books and depth changed: refresh its market state. A big
    // name counts against its appetite for the next one from this moment, not
    // from tomorrow's wire (the frenzy decides the top of the class in a day).
    Object.assign(winner, clubMarketState(winner.team, players, market))
    if (askTerms(player, year).salary >= BIG_FA_SHARE * winner.team.finances.salaryCap) {
      const n = (landedToday.get(winner.team.id as string) ?? 0) + 1
      landedToday.set(winner.team.id as string, n)
    }
    const today = landedToday.get(winner.team.id as string) ?? 0
    if (today > 0) winner.landed = (market.landedOf?.(winner.team.id) ?? 0) + today
    // He is off every list, and the clubs that missed him turn to the next name on theirs.
    open.delete(player)
    relist()
    if (ub && bids.some((b) => b.user)) {
      // Why the winner beat HIS offer (not the field's runner-up).
      const mine = ranked.find((c) => c.bid.user)
      userOutcomes.push({
        playerId: player.id, won: false, salary: ub.salary, years: ub.years, reason: reasonAhead(best, mine),
        winnerTeamId: best.bid.teamId, winnerSalary: best.bid.salary, winnerYears: best.bid.years, suitors,
      })
    }
    signings.push({ playerId: player.id, teamId: best.bid.teamId, salary: best.bid.salary, years: best.bid.years, suitors, reason: best.reason })
  }
  return { signings, userOutcomes }
}

/** The roster size at which the floor top-up stops signing: a club this full
 *  has to send someone down before it can sign its way to the floor. */
export const FLOOR_TOP_UP_SEATS = 25

/**
 * THE FLOOR BINDS. After the summer market, any AI club still under the cap
 * floor signs the best free agents it can fit (a roster spot and the money),
 * paying a one-year floor premium if that is what it takes. Real clubs below
 * the lower limit must get there before the season; this is them doing it.
 */
export function aiFloorTopUp(args: {
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  freeAgentIds: PlayerId[]
  userTeamId: TeamId
  year: number
  /** The season these deals start in (next season, in a summer). Default: year. */
  dealYear?: number
  floorOf: (team: Team) => number
  /** Bodies a club may carry while it tops up. Default {@link FLOOR_TOP_UP_SEATS}
   *  (camp is still to come); the working 23 once the season is on, or the men it
   *  just paid are the ones the next roster cut sends down. */
  seats?: number
  /** The most a deal may pay over the man's ask, as a multiple of it. Default 3. */
  most?: number
}): { signings: FaSigning[] } {
  const { teams, players, userTeamId, year } = args
  const maxSeats = args.seats ?? FLOOR_TOP_UP_SEATS
  const most = args.most ?? 3
  const signings: FaSigning[] = []
  const taken = new Set<string>()
  const rostered = new Set<string>()
  for (const t of teams.values()) for (const id of t.roster) rostered.add(id as string)
  const pool = args.freeAgentIds
    .map((id) => players.get(id))
    .filter((p): p is Player => !!p && !rostered.has(p.id as string))
    .sort(byOverallDesc)
  const aiTeams = [...teams.values()].filter((t) => t.id !== userTeamId && t.tier !== 'ahl' && t.tier !== 'world').sort(byId)
  for (const team of aiTeams) {
    for (let guard = 0; guard < 6; guard++) {
      const used = capUsedFor(team, players)
      const short = args.floorOf(team) - used
      if (short <= 0 || team.roster.length >= maxSeats) break
      const room = team.finances.salaryCap - used
      const cand = pool.find((p) => !taken.has(p.id as string) && askTerms(p, year).salary <= room)
      if (!cand) break
      taken.add(cand.id as string)
      const ask = askTerms(cand, year)
      // A club far under the floor spreads the shortfall over the few seats it
      // has left — one-year overpays, the way real floor clubs comply.
      const seats = Math.max(1, Math.min(6 - guard, maxSeats - team.roster.length))
      const salary = Math.min(room, Math.max(ask.salary, roundTo25k(Math.min(short, Math.max(short / seats, ask.salary * 1.5), ask.salary * most))))
      try {
        signPlayer({ team, player: cand, salary, years: 1, year: args.dealYear ?? year, players })
      } catch {
        continue
      }
      signings.push({ playerId: cand.id, teamId: team.id, salary, years: 1 })
    }
  }
  return { signings }
}
