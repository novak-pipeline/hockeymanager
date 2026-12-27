/**
 * THE LEAGUE MARKET — AI-to-AI trades with character
 * (docs/LIVING-WORLD-ECONOMY-AND-AI.md).
 *
 * The old generator had one shape (a seller's best short-term veteran, never a
 * goalie, for 1–2 picks), priced at market value, in-season only. This one:
 *
 *  - picks an INITIATOR weighted by his GM's aggression and builds a deal of a
 *    SHAPE that fits the window and the club's situation: a rental, a veteran
 *    for a prospect-led return, a player-for-player hockey trade (need for
 *    need), a goalie trade, or a cap dump with a sweetener attached;
 *  - runs in the offseason too (draft floor + July: hockey trades, dumps,
 *    goalies, "sell before camp" veterans);
 *  - prices every deal through BOTH clubs' own lens (`evaluateProposal`, the
 *    same judge the user faces) — each side must say yes on its own book;
 *  - lets the persona colour everything: pickHoarding picks the return mix,
 *    loyalty protects a club's own draftees, capDiscipline decides when a club
 *    dumps salary, aggression is the overpay (a friendlier threshold) and the
 *    frequency, patience shapes who is selling at all (via the live posture).
 *
 * Returns a PROPOSED deal (talks). The Career holds it as pending talks for a
 * few days and executes it only if it still stands (two-phase; see
 * `PendingLeagueDeal` in career.ts) — the hook a later insider layer reads.
 *
 * Pure given its inputs + the seeded Rng.
 */
import type { DraftPick, Player, PlayerId, Team, TeamId } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import type { Rng } from '@engine/shared/rng'
import { personaPhilosophy as personaPhilosophyLens, type GmPersona, type PostureKind } from './gmPersona'
import {
  blockReasonOf,
  clubDepthOf,
  clubRoleOf,
  evaluateProposal,
  fairSalaryFor,
  groupOf,
  MAX_RETAIN_PCT,
  MAX_RETAIN_SLOTS,
  HEADLINE_MIN_VALUE,
  LATE_PICK_GAP,
  MIN_SHOP_VALUE,
  isRental,
  isYoungRegular,
  onTheWayOut,
  onIceValue,
  perriPickValue,
  pickValue,
  playerValue,
  rosterCapUsed,
  type AiAiTradeResult,
  type BlockReason,
  type ClubLens,
  type PositionGroup,
  netHit,
} from './trades'
import type { AiTradeShape } from './worldTelemetry'
import { wageIndex } from './economy'
import { clubNeeds, needGroup, needMetBy, type ClubNeed } from './clubNeeds'

export type MarketWindow = 'inSeason' | 'deadline' | 'offseason'

export interface MarketClub {
  team: Team
  persona: GmPersona
  posture: PostureKind
  /** 1 = strongest roster in the league. */
  strengthRank: number
}

export interface LeagueDealArgs {
  window: MarketWindow
  /** 0 = October … 1 = deadline day. */
  deadlineProximity: number
  /** Every club in the world (affiliates are looked up here). */
  teams: Map<TeamId, Team>
  /** The AI NHL clubs that may deal (never the user's). */
  clubs: MarketClub[]
  players: Map<PlayerId, Player>
  picks: DraftPick[]
  rng: Rng
  /** The club's cap floor. */
  floorOf: (team: Team) => number
  /** Prospects (AHL / rights) the club could put in a deal. */
  prospectsOf: (team: Team) => Player[]
  /** Players already committed to a pending deal (can't be in two). */
  busy?: ReadonlySet<string>
  /** Would a man with a no-trade clause waive it to go from one club to the
   *  other? Asked for pending free agents near the deadline only: most real
   *  deadline rentals hold a clause, and they waive it for a run at a Cup.
   *  Left out, nobody with a clause moves. */
  waives?: (player: Player, seller: MarketClub, buyer: MarketClub) => boolean
  /** Diagnostics: told why an attempt came back empty (harness only). */
  why?: (reason: string) => void
}

/** The persona's reasoning for the wire — plain facts, no prose pools. */
export interface DealRationale {
  seller: string
  buyer: string
}

export interface LeagueDeal extends AiAiTradeResult {
  shape: AiTradeShape
  rationale: DealRationale
}

/* ───────────────────────── helpers ───────────────────────── */

/**
 * What an AI club needs, as the market reads it: the shared model
 * (clubNeeds.ts) on the same stance, philosophy, cap room and date its trade
 * evaluation uses. So a club goes looking for what it would also pay for.
 */
export function marketNeeds(c: MarketClub, players: Map<PlayerId, Player>, deadlineProximity: number): ClubNeed[] {
  return clubNeeds(c.team, players, {
    posture: c.posture, philosophy: personaPhilosophyLens(c.persona, c.posture),
    capSpace: c.team.finances.salaryCap - rosterCapUsed(c.team, players), deadlineProximity,
  }).needs
}

const GROUP_REGULARS: Record<PositionGroup, number> = { F: 9, D: 5, G: 1 }

/** The weakest REGULAR at a group — the man an arrival must beat to matter. */
function replacementLevel(team: Team, players: Map<PlayerId, Player>, g: PositionGroup, leaving: ReadonlySet<string> = new Set()): number {
  const ovrs = team.roster
    .filter((id) => !leaving.has(id as string))
    .map((id) => players.get(id))
    .filter((p): p is Player => !!p && groupOf(p.position) === g)
    .map((p) => ratedOverall(p))
    .sort((a, b) => b - a)
  return ovrs[GROUP_REGULARS[g] - 1] ?? (ovrs.length ? ovrs[ovrs.length - 1]! - 6 : 40)
}

function groupCount(team: Team, players: Map<PlayerId, Player>, g: PositionGroup): number {
  let n = 0
  for (const id of team.roster) {
    const p = players.get(id)
    if (p && groupOf(p.position) === g) n++
  }
  return n
}

const capUsed = (t: Team, players: Map<PlayerId, Player>): number => rosterCapUsed(t, players)

function ownedPicks(picks: DraftPick[], owner: TeamId, year: number, ranks: Map<string, number>): Array<{ pick: DraftPick; value: number }> {
  return picks
    .filter((p) => p.ownerTeamId === owner)
    .map((pick) => {
      const rank = ranks.get(pick.originalTeamId as string)
      // Valued the way evaluateProposal will see it (it discounts from the deal's
      // own earliest pick year, so a lone future pick carries no discount).
      void year
      return { pick, value: pickValue(pick, rank === undefined ? { year: pick.year } : { year: pick.year, teamStrengthRank: rank }) }
    })
    .sort((a, b) => b.value - a.value || a.pick.year - b.pick.year || a.pick.round - b.pick.round)
}

/** Did this club draft him (and does it know it)? Loyal GMs don't move these. */
function isOwnDraftee(p: Player, team: Team): boolean {
  return p.nhlDrafted === true && p.draftClub !== undefined && p.draftClub === team.name
}

function movable(p: Player | undefined, busy: ReadonlySet<string> | undefined): p is Player {
  return !!p && p.injuryStatus === null && !p.contract.noTradeClause && !(busy?.has(p.id as string) ?? false)
}

const ord = (n: number): string => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`)
const pickLabel = (p: DraftPick): string => `a ${p.year} ${ord(p.round)}`
const money = (n: number): string => `$${(n / 1e6).toFixed(2)}M`

/** Weighted draw of one club by a score (≥0). */
function weightedPick<T>(rng: Rng, items: T[], weight: (t: T) => number): T | undefined {
  const ws = items.map((t) => Math.max(0, weight(t)))
  const total = ws.reduce((a, b) => a + b, 0)
  if (total <= 0) return undefined
  let r = rng.float(0, total)
  for (let i = 0; i < items.length; i++) {
    r -= ws[i]!
    if (r <= 0) return items[i]
  }
  return items[items.length - 1]
}

/**
 * Two AI GMs a throw-in apart close the deal: one of them adds the late pick.
 * (A 'counter' asking for no more than a fraction of a late-round pick is a yes
 * between clubs; the user, by contrast, is always shown the ask and decides
 * himself.) The fraction is tuned on the volume probe so the league's
 * in-season trade count stays NHL-like under the stricter package judgement.
 */
const closes = (e: { verdict: string; counterAskValue: number }, deadlineDay = false): boolean =>
  e.verdict === 'accept' || (e.verdict === 'counter' && e.counterAskValue <= LATE_PICK_GAP * (deadlineDay ? DEADLINE_DAY_SETTLE : 0.25))

/**
 * Deadline day settles closer gaps: with the clock running out, two GMs a late
 * pick apart split it rather than walk (real deadline days are mostly depth and
 * rentals for late picks, about twenty deals). Only on the day itself
 * (proximity 1), and only for a gap under one late-round pick: a real price
 * gap still ends the talk.
 */
export const DEADLINE_DAY_SETTLE = 0.75

/**
 * Both front offices must say yes on their OWN book. `aGives` / `bGives` are
 * what each club sends. Aggression is the overpay: an aggressive GM's
 * threshold sits lower (the evaluator's relationship dial, ±0.1).
 */
function bothAccept(args: {
  a: MarketClub
  b: MarketClub
  aGives: { players: Player[]; picks: DraftPick[] }
  bGives: { players: Player[]; picks: DraftPick[] }
  players: Map<PlayerId, Player>
  rng: Rng
  deadlineProximity: number
  /** Farm / rights assets in either package (no cap hit, no roster slot). */
  farmIds: ReadonlySet<string>
  retainedByA?: number
  /** Men who have waived their no-trade clause for this deal. */
  waived?: ReadonlySet<string>
  why?: ((reason: string) => void) | undefined
}): boolean {
  const { a, b, aGives, bGives, players, rng, deadlineProximity, farmIds } = args
  const lastDay = deadlineProximity >= 1
  const rel = (c: MarketClub): number => 50 + (c.persona.aggression - 0.5) * 60
  const retained = args.retainedByA && aGives.players[0]
    ? new Map([[aGives.players[0].id as string, args.retainedByA]])
    : undefined
  // B judges: receives aGives, gives bGives.
  const forB = evaluateProposal({
    give: { players: aGives.players, picks: aGives.picks, ...(retained ? { retainedAmounts: retained } : {}) },
    receive: { players: bGives.players, picks: bGives.picks },
    partnerTeam: b.team,
    partnerPlayers: players,
    rng,
    relationship: rel(b),
    philosophy: personaPhilosophyLens(b.persona, b.posture),
    context: { posture: b.posture, deadlineProximity },
    nonRosterIds: farmIds,
    ...(args.waived ? { waivedNtcIds: args.waived } : {}),
    betweenClubs: true,
  })
  if (!closes(forB, lastDay)) { args.why?.(`B:${forB.verdict}:${forB.message.replace(/[A-Z][a-z]+ [A-Z][a-z]+|\d+/g, '#').slice(0, 60)}`); return false }
  const forA = evaluateProposal({
    give: { players: bGives.players, picks: bGives.picks },
    receive: { players: aGives.players, picks: aGives.picks },
    partnerTeam: a.team,
    partnerPlayers: players,
    rng,
    relationship: rel(a),
    philosophy: personaPhilosophyLens(a.persona, a.posture),
    context: { posture: a.posture, deadlineProximity },
    nonRosterIds: farmIds,
    ...(args.waived ? { waivedNtcIds: args.waived } : {}),
    betweenClubs: true,
  })
  if (!closes(forA, lastDay)) args.why?.(`A:${forA.verdict}:${forA.message.replace(/[A-Z][a-z]+ [A-Z][a-z]+|\d+/g, '#').slice(0, 60)}`)
  return closes(forA, lastDay)
}

/** An AI club's own lens, as the market builds it: the one `evaluateProposal`
 *  builds for it when a deal is put to it (stance, philosophy, depth, cap,
 *  date, needs). */
export function marketLens(c: MarketClub, players: Map<PlayerId, Player>, deadlineProximity: number): ClubLens {
  const lens: ClubLens = {
    philosophy: personaPhilosophyLens(c.persona, c.posture), posture: c.posture,
    depth: clubDepthOf(c.team, players),
    capSpace: c.team.finances.salaryCap - rosterCapUsed(c.team, players),
    deadlineProximity,
  }
  lens.needs = marketNeeds(c, players, deadlineProximity)
  return lens
}

/** The reasons a club that is NOT selling still moves a man: a body it has no
 *  job for, money it cannot carry, a man who wants out. */
export const SURPLUS_REASONS: ReadonlySet<BlockReason> = new Set<BlockReason>(['logjam', 'capSqueeze', 'unhappy'])
/** Until the deadline is this close (0 = a month or more out, 1 = deadline
 *  day), a seller holds his real rentals for the deadline market... */
export const RENTAL_HOLD_PROXIMITY = 0.5
/** ...a pending free agent worth at least this (about a 2nd-round pick). */
export const RENTAL_HOLD_MIN_VALUE = 12
/**
 * A club chasing a Cup does not sell a core man during the season, whatever
 * its depth chart says. The 2026-12-20 audit caught a contending BUF sending
 * its 85-rated starting goalie to CGY on deadline day for picks because it
 * carried a second goalie within a point of him: a deal no real GM makes. Key
 * and core roles (the top of the depth chart at his position) are off the
 * sell-side market from opening night until the deadline passes; a contender
 * can still swap like for like (a hockey trade), and the summer is open.
 */
export function contenderKeepsCore(posture: PostureKind, team: Team, p: Player, window: MarketWindow, players: Map<PlayerId, Player>): boolean {
  if (posture !== 'contend' || window === 'offseason') return false
  const role = clubRoleOf(p, team, players)
  return role === 'key' || role === 'core'
}

/** Extra packages a deadline-week buyer puts to both books before hanging up. */
export const DEADLINE_EXTRA_CALLS = 6

/* ───────────────────────── the generator ───────────────────────── */

/** Shape weights per window — the variety the wire should show. */
const SHAPE_WEIGHTS: Record<MarketWindow, Array<[AiTradeShape, number]>> = {
  inSeason: [['rental', 36], ['prospectFor', 16], ['hockey', 28], ['goalie', 12], ['capDump', 3], ['pickSwap', 0]],
  deadline: [['rental', 60], ['prospectFor', 18], ['hockey', 10], ['goalie', 10], ['capDump', 2], ['pickSwap', 0]],
  offseason: [['rental', 30], ['prospectFor', 20], ['hockey', 34], ['goalie', 10], ['capDump', 6], ['pickSwap', 0]],
}

export function generateLeagueDeal(args: LeagueDealArgs): LeagueDeal | null {
  const { rng } = args
  if (args.clubs.length < 2) return null
  // Draw a shape, then try it; fall through the others so an attempt rarely
  // comes back empty just because one shape had no candidates today.
  const weights = SHAPE_WEIGHTS[args.window].filter(([, w]) => w > 0)
  const first = weightedPick(rng, weights, ([, w]) => w)?.[0]
  // A cap dump happens when a squeezed club goes looking for one — it is never
  // the fallback for a day the other shapes found nothing (that made salary
  // dumps a third of the wire).
  const order = first ? [first, ...weights.map(([s]) => s).filter((s) => s !== first && s !== 'capDump')] : []
  const ranks = new Map(args.clubs.map((c) => [c.team.id as string, c.strengthRank]))
  const year = args.picks.length ? Math.min(...args.picks.map((p) => p.year)) : 0
  for (let i = 0; i < order.length; i++) {
    const shape = order[i]!
    const deal =
      shape === 'rental' ? sellVeteran(args, ranks, year, 'rental')
      : shape === 'prospectFor' ? sellVeteran(args, ranks, year, 'prospectFor')
      : shape === 'hockey' ? hockeyTrade(args, ranks, year)
      : shape === 'goalie' ? goalieTrade(args, ranks, year)
      : shape === 'capDump' ? capDump(args, ranks, year)
      : null
    if (!deal) continue
    if (args.window === 'inSeason' && dealBreachesFloor(deal, args.teams, args.players, args.floorOf)) {
      args.why?.(`floor:${shape}`)
      continue
    }
    return deal
  }
  return null
}

/**
 * Would this deal leave either club under the floor, or further under it?
 * A club at the floor can still shop a contract, but it has to take salary back.
 * Only the ordinary in-season market asks; the deadline stays open and the weekly
 * top-up answers for a club that sells itself under.
 */
export function dealBreachesFloor(
  d: Pick<LeagueDeal, 'sellerTeamId' | 'buyerTeamId' | 'playerIds' | 'buyerPlayerIds' | 'retainedAmount'>,
  teams: Map<TeamId, Team>,
  players: Map<PlayerId, Player>,
  floorOf: (team: Team) => number,
): boolean {
  const seller = teams.get(d.sellerTeamId)
  const buyer = teams.get(d.buyerTeamId)
  if (!seller || !buyer) return false
  const sal = (ids: readonly PlayerId[]): number => ids.reduce((s, id) => s + (players.has(id) ? netHit(players.get(id)!) : 0), 0)
  const fromSeller = sal(d.playerIds) - (d.retainedAmount ?? 0)
  const fromBuyer = sal(d.buyerPlayerIds ?? [])
  const breaches = (team: Team, change: number): boolean => change < 0 && capUsed(team, players) + change < floorOf(team)
  return breaches(seller, fromBuyer - fromSeller) || breaches(buyer, fromSeller - fromBuyer)
}

/**
 * Has the price of an agreed deal swung out of line since talks opened? A winger
 * who got hot in those days is not handed over at last week's number, and nobody
 * pays full price for a man who went cold. Pick swaps and cap dumps are judged on
 * their own terms.
 */
export function dealOutOfLine(
  d: Pick<LeagueDeal, 'shape' | 'playerIds' | 'buyerPlayerIds' | 'prospectIds' | 'picks' | 'sellerPicks'>,
  players: Map<PlayerId, Player>,
  year: number,
): boolean {
  if (d.shape === 'pickSwap' || d.shape === 'capDump') return false
  const men = (ids: readonly PlayerId[]): number => ids.reduce((s, id) => {
    const p = players.get(id)
    return s + (p ? Math.max(0, playerValue(p)) : 0)
  }, 0)
  const picks = (pks: readonly DraftPick[]): number => pks.reduce((s, pk) => s + pickValue(pk, { year }), 0)
  const out = men(d.playerIds) + picks(d.sellerPicks ?? [])
  const back = men(d.buyerPlayerIds ?? []) + men(d.prospectIds) + picks(d.picks)
  return out >= MIN_SHOP_VALUE && (back < out * 0.35 || back > out * 2.6)
}

/* ── rental / veteran-for-futures ── */

function sellVeteran(args: LeagueDealArgs, ranks: Map<string, number>, year: number, shape: 'rental' | 'prospectFor'): LeagueDeal | null {
  const { clubs, players, rng, busy } = args
  const rental = shape === 'rental'
  // WHY A MAN IS FOR SALE. The league block's own test (`blockReasonOf`), on
  // the seller's own lens: a pending free agent on a club not chasing a Cup, a
  // veteran with term on a non-contender, a body the lineup has no job for,
  // money a capped club has to shed, a man who wants out. A club acts on its
  // surplus: the men it has a reason to move are the ones it shops first, and
  // a man it has no job for can go for a late pick in any month.
  const lenses = new Map<MarketClub, ClubLens>()
  const lensOf = (c: MarketClub): ClubLens => {
    let l = lenses.get(c)
    if (!l) {
      l = marketLens(c, players, args.deadlineProximity)
      lenses.set(c, l)
    }
    return l
  }
  const floor = MIN_SHOP_VALUE * 0.5
  const reasons = new Map<string, BlockReason | null>()
  const reasonOf = (seller: MarketClub, p: Player): BlockReason | null => {
    const k = p.id as string
    if (!reasons.has(k)) reasons.set(k, blockReasonOf(p, seller.team, players, lensOf(seller), { minValue: floor }))
    return reasons.get(k) ?? null
  }
  // Sellers: rebuilders always; retoolers when the calendar says so. A patient
  // rebuilder sells term too; the rental market is short deals only.
  // A pending free agent with a no-trade clause is asked, once the deadline is
  // near and his club is out of the race; which clubs he'd go to is his call.
  const askable = (seller: MarketClub, p: Player): boolean =>
    !!args.waives && rental && p.contract.noTradeClause && onTheWayOut(p, lensOf(seller)) &&
    p.injuryStatus === null && !(busy?.has(p.id as string) ?? false)
  const vetsOf = (seller: MarketClub): Player[] => seller.team.roster
    .map((id) => players.get(id))
    .filter((p): p is Player => movable(p, busy) || (!!p && askable(seller, p)))
    // Deadline day moves depth too (a bottom-six rental for a late pick), and
    // so does a logjam: the odd man out is a late pick's worth in any month.
    .filter((p) => p.age >= 26 && playerValue(p) >= (args.window === 'deadline' || reasonOf(seller, p) === 'logjam' ? floor : MIN_SHOP_VALUE))
    .filter((p) => (rental ? p.contract.yearsRemaining <= 2 : p.contract.yearsRemaining >= 2 && p.contract.yearsRemaining <= 4))
    // A seller holds his best rental for the deadline, when contenders pay for
    // the run: nobody sells a top-six pending free agent in November. (The
    // 2026-12-20 trading audit found the headline rentals all going October to
    // January and about one a season at the deadline.) A man he has to move
    // still goes: no job for him, or money a club that is actually OVER the cap
    // cannot carry. "Tight to the cap" is most of the league, and a sulking
    // pending free agent is still worth more in March; both let the good
    // rentals go in November.
    .filter((p) => {
      if (!(args.window === 'inSeason' && args.deadlineProximity < RENTAL_HOLD_PROXIMITY &&
        p.contract.yearsRemaining <= 1 && playerValue(p) >= RENTAL_HOLD_MIN_VALUE)) return true
      const r = reasonOf(seller, p)
      return r === 'logjam' || (r === 'capSqueeze' && lensOf(seller).capSpace < 0)
    })
    // A goalie sells only if the club keeps two.
    .filter((p) => p.position !== 'G' || groupCount(seller.team, players, 'G') >= 3)
    .filter((p) => !contenderKeepsCore(seller.posture, seller.team, p, args.window, players))
    .filter((p) => !(seller.persona.loyalty >= 0.65 && isOwnDraftee(p, seller.team)))
    // The men with a reason to go are shopped first; then by what they fetch.
    .sort((a, b) => Number(reasonOf(seller, b) !== null) - Number(reasonOf(seller, a) !== null) || playerValue(b) - playerValue(a) || (a.id < b.id ? -1 : 1))
  // A club chasing a Cup is not a seller, but it still moves a body it has no
  // job for, money it cannot carry, or a man who wants out.
  const SURPLUS = SURPLUS_REASONS
  const selling = (c: MarketClub): boolean =>
    c.posture === 'rebuild' || (c.posture === 'retool' && (args.window !== 'inSeason' || args.deadlineProximity > 0.3))
  const sellers = clubs
    .map((c) => ({ c, vets: selling(c) ? vetsOf(c) : vetsOf(c).filter((p) => { const r = reasonOf(c, p); return r !== null && SURPLUS.has(r) }) }))
    .filter((x) => x.vets.length > 0)
  if (sellers.length === 0) { args.why?.(`sellVeteran:noSeller`); return null }
  // Candidates first, then the choice: every (seller, veteran) pair that has at
  // least one club able to use him. A seller with nobody to call is skipped
  // rather than ending the attempt — the old one-draw version spent most of
  // its attempts on a veteran no contender had a hole for.
  const buyersFor = (seller: MarketClub, vet: Player): MarketClub[] => {
    const g = groupOf(vet.position)
    const vetOvr = ratedOverall(vet)
    return clubs
      // A buyer is a club chasing a Cup, an aggressive retooler out of season,
      // or ANY club that is not rebuilding and has a real need he answers
      // (clubNeeds.ts): a club acts on its own need.
      .filter((c) => c !== seller && (c.posture === 'contend' ||
        (c.posture === 'retool' && c.persona.aggression >= 0.6 && args.window !== 'inSeason') ||
        (c.posture === 'retool' && answersNeed(c, vet, 0.33))))
      .filter((c) => c.team.roster.length < 26)
      .filter((c) => !vet.contract.noTradeClause || (args.waives?.(vet, seller, c) ?? false))
      // A real upgrade over his weakest regular (the deadline's bar is lower —
      // depth for the run counts).
      .filter((c) => vetOvr >= replacementLevel(c.team, players, g) + (args.window === 'deadline' ? 0 : g === 'G' ? 1 : 2))
  }
  /** Does he answer one of the club's stated needs at least this pressing? */
  function answersNeed(c: MarketClub, p: Player, minUrgency: number): boolean {
    const n = needMetBy(p, (lensOf(c).needs ?? []).filter((x) => x.kind === 'player'))
    return n !== null && n.urgency >= minUrgency
  }
  const cands: Array<{ seller: MarketClub; vet: Player; buyers: MarketClub[] }> = []
  for (const { c, vets } of sellers) {
    for (const vet of vets.slice(0, 3)) {
      const buyers = buyersFor(c, vet)
      if (buyers.length) cands.push({ seller: c, vet, buyers })
    }
  }
  if (cands.length === 0) { args.why?.(`sellVeteran:noBuyer`); return null }
  // The seller's eagerness picks whose phone rings first; then the buyers he
  // calls, an eager (aggressive) buyer answering first. A few calls per attempt.
  const tried = new Set<number>()
  // Real players draw the calls: a fringe body worth less than a 7th is shopped,
  // but rarely the one the phones light up for.
  const tries = args.window === 'deadline' ? 5 : 3
  for (let t = 0; t < tries && tried.size < cands.length; t++) {
    const idx = weightedPick(rng, cands.map((_, i) => i).filter((i) => !tried.has(i)), (i) =>
      (cands[i]!.seller.posture === 'rebuild' ? 1.4 : 0.7) * (0.5 + cands[i]!.seller.persona.aggression) *
      Math.min(1, playerValue(cands[i]!.vet) / MIN_SHOP_VALUE) ** 2 *
      // Deadline week: the names draw the calls, not only the depth.
      (args.window === 'deadline' ? 1 + Math.min(2, Math.max(0, playerValue(cands[i]!.vet) - MIN_SHOP_VALUE) / 16) : 1))
    if (idx === undefined) break
    tried.add(idx)
    const { seller, vet, buyers } = cands[idx]!
    const pool = [...buyers]
    for (let k = 0; k < 2 && pool.length; k++) {
      // The first call goes to the club he helps most: the one whose need he answers.
      const buyer = weightedPick(rng, pool, (c) => (0.4 + c.persona.aggression + (c.posture === 'contend' ? 0.4 : 0)) * (answersNeed(c, vet, 0) ? 2 : 1))
      if (!buyer) break
      pool.splice(pool.indexOf(buyer), 1)
      const deal = closeVeteranDeal(args, ranks, year, shape, seller, vet, buyer)
      if (deal) return deal
    }
  }
  return null
}

function closeVeteranDeal(
  args: LeagueDealArgs, ranks: Map<string, number>, year: number, shape: 'rental' | 'prospectFor',
  seller: MarketClub, vet: Player, buyer: MarketClub,
): LeagueDeal | null {
  const { players, rng, busy } = args
  const rental = shape === 'rental'
  const g = groupOf(vet.position)
  const vetValue = playerValue(vet)
  const salary = netHit(vet)
  const slotFree = (seller.team.finances.retained?.length ?? 0) < MAX_RETAIN_SLOTS
  const room = buyer.team.finances.salaryCap - capUsed(buyer.team, players)
  let retained = 0
  // Money has to work. First the seller retains (up to half); failing that the
  // buyer sends salary back — a cheap-value roster body at the same group, the
  // classic "salary in the deal" (the seller needs the roster spot for him).
  let filler: Player | undefined
  if (salary > room) {
    const short = salary - room
    if (slotFree && short <= salary * MAX_RETAIN_PCT) {
      retained = Math.ceil(short)
    } else if (seller.team.roster.length < 26) {
      filler = buyer.team.roster
        .map((id) => players.get(id))
        .filter((p): p is Player => movable(p, busy) && p.position !== 'G' && !isYoungRegular(p, buyer.team, players) && netHit(p) >= short && playerValue(p) >= 0 && playerValue(p) <= vetValue * 0.6)
        .filter((p) => groupCount(buyer.team, players, groupOf(p.position)) > (groupOf(p.position) === 'D' ? 6 : 12) || groupOf(p.position) === g)
        .sort((x, y) => playerValue(x) - playerValue(y) || netHit(x) - netHit(y))[0]
      if (!filler) { args.why?.(`sellVeteran:money`); return null }
    } else { args.why?.(`sellVeteran:money`); return null }
  }

  // The return: a pick-hoarder wants picks; a prospect-minded GM wants a kid.
  const pool = ownedPicks(args.picks, buyer.team.id, year, ranks)
  const depth = vetValue < MIN_SHOP_VALUE
  const prospects = args.prospectsOf(buyer.team)
    // A depth rental (worth less than the cheapest pick) goes for a farm body of
    // like value — the "AHL depth for a deadline depth forward" swap.
    .filter((p) => movable(p, busy) && playerValue(p) >= (depth ? vetValue * 0.5 : MIN_SHOP_VALUE) && playerValue(p) <= vetValue * (depth ? 1.2 : 0.9))
    .filter((p) => !(buyer.persona.loyalty >= 0.7 && isOwnDraftee(p, buyer.team)))
    .sort((a, b) => playerValue(b) - playerValue(a))
  const wantsKid = !rental || depth || rng.chance(0.2 + 0.6 * (1 - seller.persona.pickHoarding))
  const kid = wantsKid ? prospects[rng.int(Math.min(2, prospects.length))] ?? prospects[0] : undefined
  if (!rental && !kid && pool.length === 0) { args.why?.(`sellVeteran:L281`); return null }
  // Out of picks (the deadline eats them): a young roster player headlines instead.
  let youngster: Player | undefined
  // A depth rental with no farm body to swap: a like-valued depth skater from
  // the roster goes back (the deadline "depth for depth" move).
  if (!kid && (pool.length === 0 || depth) && seller.team.roster.length < 26) {
    youngster = buyer.team.roster
      .map((id) => players.get(id))
      .filter((p): p is Player => movable(p, busy) && (depth || p.age <= 25) && p.position !== 'G' && p.id !== filler?.id && p.id !== vet.id)
      // A few months of a man do not cost a club its young regular.
      .filter((p) => !(isRental(vet) && isYoungRegular(p, buyer.team, players)))
      .filter((p) => playerValue(p) >= vetValue * 0.5 && playerValue(p) <= vetValue * 1.1)
      .sort((x, y) => Math.abs(playerValue(x) - vetValue * 0.8) - Math.abs(playerValue(y) - vetValue * 0.8))[0]
  }
  if (!kid && pool.length === 0 && !youngster) { args.why?.(`sellVeteran:L292`); return null }
  const base = (kid ? playerValue(kid) : 0) + (youngster ? playerValue(youngster) : 0) + (filler ? playerValue(filler) * 0.5 : 0)
  // The phone calls: candidate packages (no pick, one pick, two picks), closest
  // to what an aggressive / hoarding pair would land on first. Each is put to
  // BOTH clubs' books; the first they both sign off on is the deal. An eager
  // buyer makes more calls than a cautious one.
  const target = vetValue * (0.9 + 0.3 * buyer.persona.aggression + 0.1 * seller.persona.pickHoarding)
  const packages: Array<{ picks: DraftPick[]; total: number }> = []
  if (kid || youngster) packages.push({ picks: [], total: base })
  for (let i = 0; i < pool.length; i++) {
    packages.push({ picks: [pool[i]!.pick], total: base + pool[i]!.value })
    for (let j = i + 1; j < pool.length; j++) {
      packages.push({ picks: [pool[i]!.pick, pool[j]!.pick], total: base + pool[i]!.value + pool[j]!.value })
    }
  }
  // Both books insist the best piece in a deal comes back their way, so a
  // package with no headline (two late picks for a top-six forward) is a wasted
  // call: packages with a real headline are tried first.
  const headlineOf = (pk: { picks: DraftPick[] }): number => Math.max(
    kid ? playerValue(kid) : 0, youngster ? playerValue(youngster) : 0,
    ...pk.picks.map((p) => pool.find((c) => c.pick === p)?.value ?? 0))
  // (Only a real player needs a headline; a depth rental goes for a late pick.
  // A headline that overpays the buyer's book is no better a call.)
  const headed = (pk: { picks: DraftPick[]; total: number }): number =>
    vetValue < HEADLINE_MIN_VALUE || (headlineOf(pk) >= vetValue * 0.62 && pk.total <= target * 1.3) ? 0 : 1
  packages.sort((x, y) => headed(x) - headed(y) || Math.abs(x.total - target) - Math.abs(y.total - target) || x.picks.length - y.picks.length)
  // Deadline week the phones stay on: more packages get put to both books
  // (both still have to sign off, so it finds a price, never a gift).
  const calls = 2 + Math.round(3 * buyer.persona.aggression) + (args.window === 'deadline' ? DEADLINE_EXTRA_CALLS : 0)
  const farmIds = new Set<string>(kid ? [kid.id as string] : [])
  let chosen: DraftPick[] | null = null
  for (const pk of packages.slice(0, calls)) {
    if (pk.total < vetValue * 0.45) continue
    const ok = bothAccept({
      a: seller, b: buyer,
      aGives: { players: [vet], picks: [] },
      bGives: { players: [...(kid ? [kid] : []), ...(filler ? [filler] : []), ...(youngster ? [youngster] : [])], picks: pk.picks },
      players, rng, deadlineProximity: args.deadlineProximity, farmIds, why: args.why,
      ...(retained > 0 ? { retainedByA: retained } : {}),
      ...(vet.contract.noTradeClause ? { waived: new Set([vet.id as string]) } : {}),
    })
    if (ok) { chosen = pk.picks; break }
  }
  if (!chosen) { args.why?.(`sellVeteran:reject`); return null }
  const parts = [...chosen.map(pickLabel), ...(kid ? [`${kid.position} ${kid.name}`] : []), ...(youngster ? [`${youngster.position} ${youngster.name}`] : []), ...(filler ? [`${filler.position} ${filler.name} (salary)`] : [])]
  const isGoalie = vet.position === 'G'
  // "Rental" and "for the run" only for a man whose deal ends this season and
  // who can walk in July (isRental): the rental market also moves men with a
  // year left, and they go "with term".
  const expiring = vet.contract.yearsRemaining <= 1 && isRental(vet)
  const retainNote = retained > 0 ? ` ${seller.team.abbreviation} keeps ${money(retained)} of the salary (retained).` : ''
  return {
    shape: isGoalie ? 'goalie' : kid || youngster || !expiring ? 'prospectFor' : 'rental',
    sellerTeamId: seller.team.id,
    buyerTeamId: buyer.team.id,
    playerIds: [vet.id],
    picks: chosen,
    prospectIds: kid ? [kid.id] : [],
    ...(filler || youngster ? { buyerPlayerIds: [...(filler ? [filler.id] : []), ...(youngster ? [youngster.id] : [])] } : {}),
    ...(retained > 0 ? { retainedAmount: retained } : {}),
    summary: `${seller.team.abbreviation} sends ${vet.position} ${vet.name} to ${buyer.team.abbreviation} for ${parts.join(' and ')}.${retainNote}`,
    rationale: {
      seller: seller.posture === 'rebuild'
        ? `${seller.persona.name} is rebuilding and ${expiring ? 'wanted something for him before he could leave in July' : "doesn't need a veteran signed for years"}${kid ? '. He asked for a prospect' : seller.persona.pickHoarding >= 0.6 ? '. He always asks for picks' : ''}`
        : `${seller.persona.name} is changing his roster without starting over`,
      buyer: `${buyer.persona.name} ${buyer.persona.aggression >= 0.65 ? 'wants to win now and went after' : 'wanted'} a ${isGoalie ? 'goalie' : g === 'D' ? 'defenceman' : 'forward'} ${expiring ? 'for the rest of the season' : 'he could keep past this season'}. ${vet.name} is better than what he had`,
    },
  }
}

/* ── hockey trade: need for need ── */

function hockeyTrade(args: LeagueDealArgs, ranks: Map<string, number>, year: number): LeagueDeal | null {
  // A GM with a hole makes several calls; if the first club he rings has no
  // fit, the next initiator gets a turn (candidates before the choice).
  const skip = new Set<MarketClub>()
  for (let t = 0; t < 3; t++) {
    const deal = hockeyTradeOnce(args, ranks, year, skip)
    if (deal) return deal
  }
  return null
}

function hockeyTradeOnce(args: LeagueDealArgs, ranks: Map<string, number>, year: number, skip: Set<MarketClub>): LeagueDeal | null {
  const { clubs, players, rng, busy } = args
  // Each club's need: the group whose weakest regular sits furthest below the
  // league's typical regular there; it can deal from the other group when it
  // has a body to spare (keeps 12 F / 6 D after the swap).
  const med = (g: PositionGroup): number => {
    const xs = clubs.map((c) => replacementLevel(c.team, players, g)).sort((x, y) => x - y)
    return xs[Math.floor(xs.length / 2)] ?? 60
  }
  const medF = med('F')
  const medD = med('D')
  // THE SHARED NEED MODEL (clubNeeds.ts): the same list each club's trade
  // evaluation prices with and the trade desk shows the GM. A club's need here
  // is its most pressing skater need; only when it names none (a rebuilder
  // shopping for picks alone) does the old read stand in: the group whose
  // weakest regular sits furthest below the league's.
  const needsMemo = new Map<MarketClub, ClubNeed[]>()
  const needsOf = (c: MarketClub): ClubNeed[] => {
    let n = needsMemo.get(c)
    if (!n) {
      n = marketNeeds(c, players, args.deadlineProximity)
      needsMemo.set(c, n)
    }
    return n
  }
  const needOf = (c: MarketClub): PositionGroup => {
    const top = needsOf(c).map(needGroup).find((g) => g === 'F' || g === 'D')
    if (top) return top
    return replacementLevel(c.team, players, 'F') - medF < replacementLevel(c.team, players, 'D') - medD ? 'F' : 'D'
  }
  /** Does this man answer one of the club's stated needs? */
  const answers = (c: MarketClub, p: Player): boolean => needMetBy(p, needsOf(c)) !== null
  const spare = (c: MarketClub, g: PositionGroup): boolean => groupCount(c.team, players, g) >= (g === 'D' ? 7 : 13)
  const initiators = clubs.filter((c) => !skip.has(c) && spare(c, needOf(c) === 'F' ? 'D' : 'F'))
  const a = weightedPick(rng, initiators, (c) => 0.3 + c.persona.aggression)
  if (!a) { args.why?.(`hockeyTrade:noInitiator`); return null }
  skip.add(a)
  const needA = needOf(a)
  const giveG: PositionGroup = needA === 'F' ? 'D' : 'F'
  // A offers a middle player from its surplus group (never its top two there).
  const aSide = a.team.roster
    .map((id) => players.get(id))
    .filter((p): p is Player => movable(p, busy) && groupOf(p.position) === giveG && playerValue(p) >= MIN_SHOP_VALUE * 0.5)
    .filter((p) => !(a.persona.loyalty >= 0.65 && isOwnDraftee(p, a.team)))
    .sort((x, y) => ratedOverall(y) - ratedOverall(x))
    .slice(1)
  const give = aSide[rng.int(Math.min(4, aSide.length))] ?? aSide[0]
  if (!give) { args.why?.(`hockeyTrade:L351`); return null }
  const gv = playerValue(give)
  // Candidates before the choice: every club that can spare what A needs, would
  // actually play the man A offers (its need, or simply an upgrade over its
  // weakest regular there), and has a like-valued name to send back.
  const offersFrom = (c: MarketClub): Player[] => c.team.roster
    .map((id) => players.get(id))
    .filter((p): p is Player => movable(p, busy) && groupOf(p.position) === needA)
    // Close in value: each side's lens insists the best piece comes back its
    // way, so a lopsided swap is dead on arrival whatever the pick says.
    .filter((p) => Math.abs(playerValue(p) - gv) <= gv * 0.35)
    .filter((p) => ratedOverall(p) >= replacementLevel(a.team, players, needA))
    // A signed young regular is not swapped for a few months of a man, either way.
    .filter((p) => !(isRental(give) && isYoungRegular(p, c.team, players)) && !(isRental(p) && isYoungRegular(give, a.team, players)))
    .filter((p) => !(c.persona.loyalty >= 0.65 && isOwnDraftee(p, c.team)))
    // The man who answers A's stated need is named first; then the closest in value.
    .sort((x, y) => Number(answers(a, y)) - Number(answers(a, x)) || Math.abs(playerValue(x) - gv) - Math.abs(playerValue(y) - gv))
  const partners = clubs
    .filter((c) => c !== a && c.team.roster.length < 26 && spare(c, needA))
    .filter((c) => needOf(c) === giveG || ratedOverall(give) >= replacementLevel(c.team, players, giveG) + 1)
    .map((c) => ({ c, offers: offersFrom(c) }))
    .filter((x) => x.offers.length > 0)
  // A GM rings the club his man helps most: one whose stated need he answers.
  const picked = weightedPick(rng, partners, (x) => (0.4 + x.c.persona.aggression) * (needOf(x.c) === giveG ? 1.5 : 1) * (answers(x.c, give) ? 1.6 : 1))
  if (!picked) { args.why?.(`hockeyTrade:noPartner`); return null }
  const b = picked.c
  const bSide = picked.offers
  if (bSide.length === 0) { args.why?.(`hockeyTrade:L361`); return null }
  // The two GMs talk through a few names before giving up on the fit.
  let get: Player | undefined
  let aPick: DraftPick | undefined
  let bPick: DraftPick | undefined
  for (const cand of bSide.slice(0, 3)) {
    // Salaries must fit both ways.
    const aRoom = a.team.finances.salaryCap - capUsed(a.team, players) + netHit(give)
    const bRoom = b.team.finances.salaryCap - capUsed(b.team, players) + netHit(cand)
    if (netHit(cand) > aRoom || netHit(give) > bRoom) { args.why?.(`hockeyTrade:L365`); continue }
    // Balance the gap with a pick from the side getting the better player.
    const diff = playerValue(cand) - gv
    let ap: DraftPick | undefined
    let bp: DraftPick | undefined
    if (Math.abs(diff) > gv * 0.1) {
      const payer = diff > 0 ? a : b
      const fit = ownedPicks(args.picks, payer.team.id, year, ranks)
        .filter((c) => c.value <= Math.abs(diff) * 1.25)[0]
      if (fit) {
        if (diff > 0) ap = fit.pick
        else bp = fit.pick
      }
    }
    const ok = bothAccept({
      a, b,
      aGives: { players: [give], picks: ap ? [ap] : [] },
      bGives: { players: [cand], picks: bp ? [bp] : [] },
      players, rng, deadlineProximity: args.deadlineProximity, farmIds: new Set(),
    })
    if (ok) { get = cand; aPick = ap; bPick = bp; break }
  }
  if (!get) { args.why?.(`hockeyTrade:reject`); return null }
  const word = (g: PositionGroup): string => (g === 'D' ? 'defenceman' : 'forward')
  const pickNote = aPick ? ` and ${pickLabel(aPick)}` : ''
  const backNote = bPick ? ` and ${pickLabel(bPick)}` : ''
  return {
    shape: 'hockey',
    sellerTeamId: a.team.id,
    buyerTeamId: b.team.id,
    playerIds: [give.id],
    buyerPlayerIds: [get.id],
    picks: bPick ? [bPick] : [],
    ...(aPick ? { sellerPicks: [aPick] } : {}),
    prospectIds: [],
    summary: `Hockey trade: ${a.team.abbreviation} sends ${give.position} ${give.name}${pickNote} to ${b.team.abbreviation} for ${get.position} ${get.name}${backNote}.`,
    rationale: {
      seller: `${a.persona.name} had a ${word(giveG)} to spare and needed a ${word(needA)}`,
      buyer: `${b.persona.name} needed a ${word(giveG)} and gave up a ${word(needA)} to get one`,
    },
  }
}

/* ── goalie trade: a contender with a weak crease buys a starter ── */

function goalieTrade(args: LeagueDealArgs, ranks: Map<string, number>, year: number): LeagueDeal | null {
  const { clubs, players, rng, busy } = args
  const starterOf = (t: Team): number => replacementLevel(t, players, 'G')
  const leagueMedian = [...clubs.map((c) => starterOf(c.team))].sort((x, y) => x - y)[Math.floor(clubs.length / 2)] ?? 70
  const buyers = clubs.filter((c) => c.posture !== 'rebuild' && starterOf(c.team) <= leagueMedian - 2 && c.team.roster.length < 26)
  const buyer = weightedPick(rng, buyers, (c) => 0.3 + c.persona.aggression + (c.posture === 'contend' ? 0.5 : 0))
  if (!buyer) { args.why?.(`goalieTrade:L398`); return null }
  const need = starterOf(buyer.team) + 3
  const cands: Array<{ club: MarketClub; g: Player }> = []
  for (const c of clubs) {
    if (c === buyer) continue
    const gs = c.team.roster.map((id) => players.get(id)).filter((p): p is Player => movable(p, busy) && p.position === 'G')
    if (gs.length < 2) continue
    for (const g of gs) {
      if (ratedOverall(g) < need || g.contract.yearsRemaining > 3 || playerValue(g) < MIN_SHOP_VALUE) continue
      // A club keeps its starter unless it is selling or has a better one.
      const better = gs.some((o) => o !== g && ratedOverall(o) >= ratedOverall(g) - 1)
      if (c.posture !== 'rebuild' && !better) continue
      if (contenderKeepsCore(c.posture, c.team, g, args.window, players)) continue
      cands.push({ club: c, g })
    }
  }
  const pickC = cands[rng.int(Math.max(1, cands.length))]
  if (!pickC) { args.why?.(`goalieTrade:L415`); return null }
  const { club: seller, g } = pickC
  // A club never leaves itself one goalie: if the seller carries only two, the
  // buyer's own backup goes the other way (a goalie swap plus the return).
  const backup = groupCount(seller.team, players, 'G') < 3
    ? buyer.team.roster
      .map((id) => players.get(id))
      .filter((p): p is Player => movable(p, busy) && p.position === 'G')
      .sort((x, y) => ratedOverall(x) - ratedOverall(y))[0]
    : undefined
  if (groupCount(seller.team, players, 'G') < 3 && !backup) { args.why?.(`goalieTrade:noBackup`); return null }
  const room = buyer.team.finances.salaryCap - capUsed(buyer.team, players) + (backup ? netHit(backup) : 0)
  if (netHit(g) > room) { args.why?.(`goalieTrade:L418`); return null }
  const pool = ownedPicks(args.picks, buyer.team.id, year, ranks)
  const target = playerValue(g) * (0.9 + 0.2 * buyer.persona.aggression)
  const chosen: DraftPick[] = []
  let total = backup ? playerValue(backup) : 0
  for (const c of pool) {
    if (chosen.length >= 2 || total >= target * 0.92) break
    if (total + c.value > target * 1.15) continue
    chosen.push(c.pick)
    total += c.value
  }
  if (chosen.length === 0 && !backup) { args.why?.(`goalieTrade:L429`); return null }
  const ok = bothAccept({
    a: seller, b: buyer,
    aGives: { players: [g], picks: [] },
    bGives: { players: backup ? [backup] : [], picks: chosen },
    players, rng, deadlineProximity: args.deadlineProximity, farmIds: new Set(),
  })
  if (!ok) { args.why?.(`goalieTrade:reject`); return null }
  return {
    shape: 'goalie',
    sellerTeamId: seller.team.id,
    buyerTeamId: buyer.team.id,
    playerIds: [g.id],
    ...(backup ? { buyerPlayerIds: [backup.id] } : {}),
    picks: chosen,
    prospectIds: [],
    summary: `${seller.team.abbreviation} sends G ${g.name} to ${buyer.team.abbreviation} for ${[...(backup ? [`G ${backup.name}`] : []), ...chosen.map(pickLabel)].join(' and ')}.`,
    rationale: {
      seller: seller.posture === 'rebuild' ? `${seller.persona.name} is rebuilding and doesn't need a number one goalie yet` : `${seller.persona.name} had a goalie to spare`,
      buyer: `${buyer.persona.name} needed a better goalie${buyer.posture === 'contend' ? ' to have a chance at the Cup' : ''}`,
    },
  }
}

/* ── cap dump: a capped-out club pays a sweetener to shed a contract ── */

/** A club pays to shed a contract only when the man can no longer play to it. The bar reads him on
 *  the ice, not net of his deal: every overpaid man is net-poor, and that is not what a dump is for.
 *  Under 30, anyone the market would shop for his hockey is off the list; from 30 the bar is
 *  higher, since an ageing deal is what dumps are for. Above the bar he stays put or moves for
 *  value. Nobody hands over a 1st to give away a prime-age scorer, however rich his deal. */
export function isDumpable(p: Player): boolean {
  // Nobody gives up on a man this young to clear room: San Jose handed a 23-year-old with 42 points in 60 games to
  // Detroit for nothing (deadline day, 2026-12-22). He stays, or he moves for value.
  if (p.age < DUMP_MIN_AGE) return false
  return onIceValue(p) < (p.age < 30 ? MIN_SHOP_VALUE : MIN_SHOP_VALUE * 3)
}

/** Below this age a club is still waiting on the player, not trying to be rid of his deal. */
const DUMP_MIN_AGE = 26

/** How near the ceiling a GM has to be before he pays to clear money: a
 *  disciplined one acts from 95% of it, a gambler only when he is jammed. */
export const capSqueezed = (used: number, cap: number, capDiscipline: number): boolean =>
  used / cap >= 0.995 - 0.05 * capDiscipline

/** The man's hockey counts for this much of itself in a dump: the taker knows
 *  the seller has to move him. */
const DUMP_PLAYER_SHARE = 0.8
/** Worth less than this (about a 5th), nothing changes hands for him. */
const DUMP_BACK_MIN = 3
/** The most a club pays to be rid of a contract, in pick points: over the
 *  ceiling (about a high 1st), and with room still on the books. */
const DUMP_PAY_OVER = 40
const DUMP_PAY_ROOM = 14

/**
 * THE PRICE OF A CAP DUMP, in pick points: what the club shedding him pays
 * (positive), or what comes back for him (negative). The taker charges for the
 * dead money over the term, less when he needs salary for the floor, and gives
 * credit for the player he is getting. `most` is what the seller can justify: a
 * club over the ceiling pays what it takes, one with 5% of the cap still open
 * gives up a mid-round pick at the most.
 *
 * Before 2026-12-21 the hockey was not counted and nor was the need: a club paid
 * a 1st on top of a 72-rated defenceman, and men worth a 2nd went for nothing
 * with two late picks attached (docs/TRADING-AUDIT.md).
 */
export function dumpPrice(args: { player: Player; used: number; cap: number; takerUnderFloor: boolean; takerHoarding: number }): { want: number; most: number } {
  const { player } = args
  const overM = Math.max(0.5, (netHit(player) - fairSalaryFor(ratedOverall(player))) / (1e6 * wageIndex()))
  const charge = Math.min(DUMP_PAY_OVER, overM * Math.min(3, player.contract.yearsRemaining) * (args.takerUnderFloor ? 1.6 : 3.2) * (0.8 + 0.4 * args.takerHoarding))
  const room = Math.max(0, 1 - args.used / args.cap)
  const most = DUMP_PAY_OVER - (DUMP_PAY_OVER - DUMP_PAY_ROOM) * Math.min(1, room / 0.05)
  return { want: charge - onIceValue(player) * DUMP_PLAYER_SHARE, most: args.used > args.cap ? DUMP_PAY_OVER : most }
}

function capDump(args: LeagueDealArgs, ranks: Map<string, number>, year: number): LeagueDeal | null {
  const { clubs, players, rng, busy } = args
  // Who must dump? A disciplined GM clears room early (≥95% of the cap); a
  // gambler only when he is actually jammed against (or over) the ceiling.
  const squeezed = clubs.filter((c) => capSqueezed(capUsed(c.team, players), c.team.finances.salaryCap, c.persona.capDiscipline))
  const dumper = weightedPick(rng, squeezed, (c) => 0.4 + c.persona.capDiscipline)
  if (!dumper) { args.why?.(`capDump:L463`); return null }
  const cap = dumper.team.finances.salaryCap
  // The contract he'd most like gone: overpaid relative to his play, with term.
  const cands = dumper.team.roster
    .map((id) => players.get(id))
    .filter((p): p is Player => movable(p, busy))
    .filter((p) => netHit(p) >= cap * 0.025 && p.contract.yearsRemaining >= 1)
    .filter((p) => p.position !== 'G' || groupCount(dumper.team, players, 'G') >= 3)
    .filter(isDumpable)
    .filter((p) => !contenderKeepsCore(dumper.posture, dumper.team, p, args.window, players))
    .map((p) => ({ p, over: netHit(p) - fairSalaryFor(ratedOverall(p)) }))
    .filter((x) => x.over > 0)
    .sort((x, y) => y.over - x.over)
  const dump = cands[0]?.p
  if (!dump) { args.why?.(`capDump:L475`); return null }
  const salary = netHit(dump)
  // Takers: clubs with the room — rebuilders and clubs under the floor first
  // (a floor club NEEDS the salary), pick-hoarders happily.
  const takers = clubs.filter((c) => c !== dumper && c.team.roster.length < 26 &&
    c.team.finances.salaryCap - capUsed(c.team, players) >= salary)
  const taker = weightedPick(rng, takers, (c) => {
    const under = capUsed(c.team, players) < args.floorOf(c.team)
    return (under ? 2.5 : 0) + (c.posture === 'rebuild' ? 1 : c.posture === 'retool' ? 0.4 : 0.1) + c.persona.pickHoarding * 0.6
  })
  if (!taker) { args.why?.(`capDump:L485`); return null }
  const underFloor = capUsed(taker.team, players) < args.floorOf(taker.team)
  const { want, most } = dumpPrice({
    player: dump, used: capUsed(dumper.team, players), cap, takerUnderFloor: underFloor, takerHoarding: taker.persona.pickHoarding,
  })
  if (want > most) { args.why?.(`capDump:price`); return null }
  // The man is worth more than his dead money: a pick comes back for him, the
  // nearest one under the price. None that cheap, and he stays.
  let back: { pick: DraftPick; value: number } | undefined
  if (want <= -DUMP_BACK_MIN) {
    back = ownedPicks(args.picks, taker.team.id, year, ranks).filter((c) => c.value <= -want * 1.15 && c.value >= -want * 0.5).sort((a, b) => b.value - a.value)[0]
    if (!back) { args.why?.(`capDump:noReturn`); return null }
  }
  const pool = ownedPicks(args.picks, dumper.team.id, year, ranks).reverse() // cheapest first
  const chosen: DraftPick[] = []
  let total = 0
  // One pick that covers it, the cheapest there is; else the two cheapest.
  const single = pool.find((c) => c.value >= want * 0.85)
  if (want > 0 && single && single.value <= want * 1.4 + 1) {
    chosen.push(single.pick)
    total = single.value
  } else for (const c of pool) {
    if (total >= want) break
    if (chosen.length >= 2) break
    chosen.push(c.pick)
    total += c.value
  }
  if (total < want * 0.85 && want > 2) {
    // Try the dumper's best pick if the cheap ones don't cover it — only a
    // disciplined GM pays that much to clear the room.
    const best = ownedPicks(args.picks, dumper.team.id, year, ranks)[0]
    if (!best || dumper.persona.capDiscipline < 0.6 || best.value > want * 1.8) { args.why?.(`capDump:L504`); return null }
    chosen.length = 0
    chosen.push(best.pick)
    total = best.value
  }
  // The taker's own book still has to like it (with nothing going back it always
  // does if he has room), so the real gate is the price above.
  const takerSees = evaluateProposal({
    give: { players: [dump], picks: chosen },
    receive: { players: [], picks: back ? [back.pick] : [] },
    partnerTeam: taker.team,
    partnerPlayers: players,
    rng,
    philosophy: personaPhilosophyLens(taker.persona, taker.posture),
    context: { posture: taker.posture, deadlineProximity: args.deadlineProximity },
    betweenClubs: true,
  })
  if (takerSees.verdict !== 'accept') { args.why?.(`capDump:L521`); return null }
  return {
    shape: 'capDump',
    sellerTeamId: dumper.team.id,
    buyerTeamId: taker.team.id,
    playerIds: [dump.id],
    picks: back ? [back.pick] : [],
    sellerPicks: chosen,
    prospectIds: [],
    summary: `Cap dump: ${dumper.team.abbreviation} sends ${dump.position} ${dump.name} (${money(salary)} × ${dump.contract.yearsRemaining})${chosen.length ? ` and ${chosen.map(pickLabel).join(' and ')}` : ''} to ${taker.team.abbreviation} for ${back ? pickLabel(back.pick) : 'future considerations'}.`,
    rationale: {
      seller: dumper.persona.capDiscipline >= 0.6
        ? `${dumper.persona.name} made the cap space before he needed it`
        : chosen.length ? `${dumper.persona.name} was out of cap space and had to pay somebody to take the contract` : `${dumper.persona.name} was out of cap space and took what he could get`,
      buyer: underFloor
        ? `${taker.persona.name} needed salary to reach the floor${chosen.length ? ' and got paid to take it' : ''}`
        : chosen.length ? `${taker.persona.name} had cap space and took a contract to get picks` : `${taker.persona.name} had the cap space and got a player for it`,
    },
  }
}

/* ── the draft floor: pick swaps (move up / move down) ── */

export interface PickSwapArgs {
  clubs: MarketClub[]
  /** Every pick in the world (current draft + future years). */
  picks: DraftPick[]
  draftYear: number
  /** Overall slot (1-based) of a pick in THIS draft, from the real order. */
  slotOf: (pick: DraftPick) => number | undefined
  rng: Rng
  busy?: ReadonlySet<DraftPick>
  why?: (reason: string) => void
}

/**
 * A club that loves a player on its own board trades up to get him: its pick
 * plus a sweetener for an earlier slot. Priced on the REAL draft chart (the
 * Perri curve at the actual slot) — the trade evaluator values every pick at a
 * mid-round slot and cannot see the order, so the floor keeps its own book.
 *
 *  - the mover is drawn by aggression x risk tolerance (the gambler climbs);
 *  - the club moving down wants a premium, smaller for a pick-hoarder (more
 *    picks is the point) and larger for a patient GM who likes his slot;
 *  - the mover pays at most what his GM thinks the jump is worth: more for an
 *    aggressive, risk-tolerant GM (his board has a man he must have).
 */
export function generatePickSwap(args: PickSwapArgs): LeagueDeal | null {
  const { clubs, picks, draftYear, slotOf, rng } = args
  const valueOf = (pk: DraftPick): number => {
    const s = pk.year === draftYear ? slotOf(pk) : undefined
    if (s !== undefined) return perriPickValue(s)
    return pickValue(pk, { year: draftYear })
  }
  const free = (pk: DraftPick): boolean => !(args.busy?.has(pk) ?? false)
  const owned = (c: MarketClub): DraftPick[] => picks.filter((p) => p.ownerTeamId === c.team.id && free(p))
  const mover = weightedPick(rng, clubs, (c) => (0.2 + c.persona.aggression) * (0.3 + c.persona.riskTolerance))
  if (!mover) return null
  const mine = owned(mover)
  // His best pick in this draft, outside the top three (nobody trades into #1).
  const aPick = mine
    .filter((p) => p.year === draftYear && p.round <= 2 && (slotOf(p) ?? 0) >= 4)
    .sort((x, y) => (slotOf(x) ?? 999) - (slotOf(y) ?? 999))[0]
  if (!aPick) { args.why?.('pickSwap:noPick'); return null }
  const aSlot = slotOf(aPick)!
  const targets = picks
    .filter((p) => p.year === draftYear && p.ownerTeamId !== mover.team.id && free(p))
    .map((p) => ({ p, slot: slotOf(p), club: clubs.find((c) => c.team.id === p.ownerTeamId) }))
    .filter((x): x is { p: DraftPick; slot: number; club: MarketClub } =>
      x.slot !== undefined && x.club !== undefined && x.slot >= 2 && x.slot <= aSlot - 2 && x.slot >= aSlot - 14)
  const target = weightedPick(rng, targets, (x) => 1 / (1 + Math.abs(aSlot - x.slot - 5)))
  if (!target) { args.why?.('pickSwap:noTarget'); return null }
  const down = target.club
  // The club moving down: a hoarder takes a thin premium, a patient GM a fat one.
  const wants = valueOf(target.p) * (1.02 + 0.08 * (1 - down.persona.pickHoarding) + 0.04 * down.persona.patience) - valueOf(aPick)
  // The mover's ceiling: the jump is worth more to a gambler with a man on his board.
  const willPay = valueOf(target.p) * (1.0 + 0.12 * mover.persona.aggression + 0.1 * mover.persona.riskTolerance) - valueOf(aPick)
  if (willPay < wants) { args.why?.('pickSwap:price'); return null }
  // The sweetener: the cheapest single pick of his that covers what the other
  // side wants (this draft's later rounds first, then next year's).
  const sweet = mine
    .filter((p) => p !== aPick && (p.year === draftYear || p.year === draftYear + 1))
    .map((p) => ({ p, v: valueOf(p) }))
    .filter((x) => x.v >= wants && x.v <= willPay)
    .sort((x, y) => x.v - y.v)[0]
  if (!sweet) { args.why?.('pickSwap:noSweetener'); return null }
  const label = (p: DraftPick): string => {
    const s = p.year === draftYear ? slotOf(p) : undefined
    return s !== undefined ? `No. ${s}` : pickLabel(p)
  }
  return {
    shape: 'pickSwap',
    sellerTeamId: down.team.id,
    buyerTeamId: mover.team.id,
    playerIds: [],
    picks: [aPick, sweet.p],
    sellerPicks: [target.p],
    prospectIds: [],
    summary: `Pick trade: ${mover.team.abbreviation} move up to ${label(target.p)}, sending ${label(aPick)} and ${label(sweet.p)} to ${down.team.abbreviation}.`,
    rationale: {
      seller: `${down.persona.name} moved down${down.persona.pickHoarding >= 0.6 ? '. He always wants more picks' : ' and got an extra pick for it'}`,
      buyer: `${mover.persona.name}${mover.persona.riskTolerance >= 0.65 ? " wanted a player who wouldn't last to his pick" : ' moved up for a player he likes'}`,
    },
  }
}
