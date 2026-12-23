/**
 * DEADLINE DAY, THE ORDINARY MEN: the depth deals clubs make with each other
 * and the calls about the GM's own depth men, spare parts, expiring deals and
 * prospects.
 *
 * The league market (aiMarket.ts) prices real trade chips. Most trades on a
 * real deadline day are smaller than that: a third-pair defenceman for a sixth.
 * They never happened here, because a skater like that is worth less than the
 * cheapest pick and both books said no. At the deadline a club with a hole pays
 * the late pick anyway, so a gap no bigger than one is not a reason to hang up
 * ({@link LATE_PICK_GAP}).
 *
 * Every deal here starts from a need the buyer really has (clubNeeds.ts) and a
 * man who answers it. Nothing is made up for the show: the career runs these
 * through the same talks, checks and execution as every other trade.
 *
 * Pure apart from the seeded rng handed in.
 */
import type { DraftPick, Player, PlayerId, TeamId } from '@domain'
import type { Rng } from '@engine/shared/rng'
import { needMetBy, type ClubNeed } from '@engine/league/clubNeeds'
import { contenderKeepsCore, type LeagueDeal, type MarketClub } from '@engine/league/aiMarket'
import { landingBlock } from './deadlineClock'
import { LATE_PICK_GAP, MIN_SHOP_VALUE, clubRoleOf, isRental, pickValue, playerValue, rosterCapUsed, type BlockReason } from '@engine/league/trades'

/** Trades a deadline day holds per club in the league. Real days run 15 to 35
 *  for 32 clubs, about 21 in 2026 (LIVING-WORLD-ECONOMY-AND-AI.md). */
export const DAY_DEALS_PER_CLUB: readonly [number, number] = [0.5, 0.75]
/** Share of the day's trades already in talks after each block. */
const OPEN_BY: readonly number[] = [0.25, 0.35, 0.45, 0.55, 0.65, 0.72, 0.8, 0.86, 0.92, 1, 1, 1, 1, 1]
/** Depth deals one club makes in a day, at most. */
const PER_CLUB = 3
/** Under this he is a waiver claim, not a trade. */
const MIN_VALUE = 0.3
/** Over this he is a salary, and moving him is another kind of deal. */
const MAX_SALARY = 5_000_000

/** How many more talks this block should open for a day of `target` trades. */
export function depthTalksDue(target: number, block: number, already: number): number {
  return Math.max(0, Math.ceil(target * (OPEN_BY[block] ?? 1)) - already)
}

/** How far over its target a day may run. Without a ceiling a league full of movable veterans did 38 to 50 deals. */
export const DAY_OVER = 1.25

/** How many more trades the market may still agree by this block. */
export function dayRoom(target: number, block: number, already: number): number {
  return Math.max(0, Math.ceil(target * DAY_OVER * (OPEN_BY[block] ?? 1)) - already)
}

/** When a small deal lands. Clubs do the simple ones over breakfast; the rest
 *  wait for the afternoon like everything else. */
export function depthLanding(block: number, rng: Rng): number {
  const early = rng.next() < 0.45
  const soon = block + 2 + rng.int(4)
  const roll = rng.next()
  return early && block < 6 ? soon : landingBlock(block, roll)
}

export interface DepthClub extends MarketClub {
  needs: ClubNeed[]
  /** Position groups with more bodies than jobs. */
  spare: ReadonlyArray<'F' | 'D' | 'G'>
}

const groupOf = (p: Player): 'F' | 'D' | 'G' => (p.position === 'D' ? 'D' : p.position === 'G' ? 'G' : 'F')

const ROUND = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th']

export interface DepthArgs {
  clubs: DepthClub[]
  players: Map<PlayerId, Player>
  picks: DraftPick[]
  year: number
  rng: Rng
  n: number
  /** Men already in a talk, or traded this month. */
  busy: ReadonlySet<string>
  /** Why this club would move him (the league block's own test), or null. */
  reasonOf: (club: DepthClub, p: Player) => BlockReason | null
  /** Depth deals and other trades the club has done or is talking about today. */
  dealsOf: (id: TeamId) => number
  /** Clubs that lost a man today and still have the hole: they go first. */
  first: ReadonlySet<string>
  /** Both rosters, caps and hard rules allow it. */
  legal: (d: LeagueDeal) => boolean
}

/** New small deals between two clubs, best-matched first. */
export function depthDeals(a: DepthArgs): LeagueDeal[] {
  const out: LeagueDeal[] = []
  if (a.n <= 0) return out
  const busy = new Set(a.busy)
  const usedPicks = new Set<DraftPick>()
  const load = new Map<string, number>()
  const loadOf = (c: DepthClub): number => (load.get(c.team.id as string) ?? 0) + a.dealsOf(c.team.id)

  const men: Array<{ seller: DepthClub; p: Player; reason: BlockReason; roll: number }> = []
  for (const seller of a.clubs) {
    for (const id of seller.team.roster) {
      const p = a.players.get(id)
      if (!p || p.position === 'G' || p.injuryStatus !== null || p.contract.noTradeClause || busy.has(id as string)) continue
      const v = playerValue(p)
      if (v < MIN_VALUE || v >= MIN_SHOP_VALUE || p.contract.salary >= MAX_SALARY) continue
      if (clubRoleOf(p, seller.team, a.players) === 'key') continue
      const reason = a.reasonOf(seller, p)
      if (!reason || contenderKeepsCore(seller.posture, seller.team, p, 'deadline', a.players)) continue
      // Better men are likelier to be wanted; the roll keeps the days different.
      men.push({ seller, p, reason, roll: a.rng.next() * 6 + v })
    }
  }
  men.sort((x, y) => y.roll - x.roll || (x.p.id < y.p.id ? -1 : 1))

  for (const { seller, p, reason } of men) {
    if (out.length >= a.n) break
    if (loadOf(seller) >= PER_CLUB || seller.team.roster.length < 21) continue
    const v = playerValue(p)
    const buyers = a.clubs
      .filter((b) => b !== seller && loadOf(b) < PER_CLUB && b.team.roster.length < 25)
      .map((b) => ({ b, need: needMetBy(p, b.needs.filter((n) => n.kind === 'player')) }))
      .filter((x): x is { b: DepthClub; need: ClubNeed } => x.need !== null
        && clubRoleOf(p, x.b.team, a.players, { arriving: true }) !== 'fringe')
      .map((x) => ({ ...x, score: x.need.urgency + (a.first.has(x.b.team.id as string) ? 1 : 0) + a.rng.next() * 0.5 }))
      .sort((x, y) => y.score - x.score || (x.b.team.id < y.b.team.id ? -1 : 1))
      .slice(0, 5)
    for (const { b, need } of buyers) {
      const deal = priceDepth(a, seller, b, p, v, reason, need, usedPicks, busy)
      if (!deal || !a.legal(deal)) continue
      out.push(deal)
      for (const id of [...deal.playerIds, ...(deal.buyerPlayerIds ?? [])]) busy.add(id as string)
      for (const pk of deal.picks) usedPicks.add(pk)
      for (const c of [seller, b]) load.set(c.team.id as string, (load.get(c.team.id as string) ?? 0) + 1)
      break
    }
  }
  return out
}

function priceDepth(
  a: DepthArgs, seller: DepthClub, buyer: DepthClub, p: Player, v: number, reason: BlockReason, need: ClubNeed,
  usedPicks: ReadonlySet<DraftPick>, busy: ReadonlySet<string>,
): LeagueDeal | null {
  const room = buyer.team.finances.salaryCap - rosterCapUsed(buyer.team, a.players)
  const sa = seller.team.abbreviation
  const ba = buyer.team.abbreviation
  const base = { sellerTeamId: seller.team.id, buyerTeamId: buyer.team.id, playerIds: [p.id], prospectIds: [] as PlayerId[] }

  // A straight swap where each club has too many of what the other is short of.
  const sellerNeeds = seller.needs.filter((n) => n.kind === 'player')
  const backs = buyer.team.roster
    .map((id) => a.players.get(id))
    .filter((q): q is Player => !!q && q.position !== 'G' && groupOf(q) !== groupOf(p) && q.injuryStatus === null
      && !q.contract.noTradeClause && !busy.has(q.id as string)
      && Math.abs(playerValue(q) - v) <= Math.max(1, v * 0.35)
      && q.contract.salary - p.contract.salary + room >= 0
      && needMetBy(q, sellerNeeds) !== null
      && clubRoleOf(q, seller.team, a.players, { arriving: true, leaving: [p] }) !== 'fringe'
      && !contenderKeepsCore(buyer.posture, buyer.team, q, 'deadline', a.players))
  if (backs.length > 0 && a.rng.next() < 0.5) {
    const q = backs[a.rng.int(backs.length)]!
    return {
      ...base, picks: [], buyerPlayerIds: [q.id], shape: 'hockey',
      summary: `Hockey trade: ${sa} send ${p.position} ${p.name} to ${ba} for ${q.position} ${q.name}.`,
      rationale: { seller: reason, buyer: need.label },
    }
  }

  if (room < p.contract.salary) return null
  // The late pick nearest his value. He is worth less than a seventh as often
  // as not; the club with the hole pays it anyway.
  const want = v * 0.9 + need.urgency * a.rng.next() * LATE_PICK_GAP
  const pick = a.picks
    .filter((pk) => pk.ownerTeamId === buyer.team.id && !usedPicks.has(pk) && pk.round >= 3 && pk.year <= a.year + 3)
    .map((pk) => ({ pk, val: pickValue(pk, { year: a.year }) }))
    .filter((x) => x.val >= v * 0.55 && x.val <= Math.max(v * 1.6, v + LATE_PICK_GAP))
    .map((x) => ({ ...x, off: Math.abs(x.val - want) }))
    .sort((x, y) => x.off - y.off || x.pk.year - y.pk.year || y.pk.round - x.pk.round)[0]?.pk
  if (!pick) return null
  return {
    ...base, picks: [pick],
    shape: p.contract.yearsRemaining <= 1 && isRental(p) ? 'rental' : 'prospectFor',
    summary: `${sa} send ${p.position} ${p.name} to ${ba} for a ${pick.year} ${ROUND[pick.round - 1]}.`,
    rationale: { seller: reason, buyer: need.label },
  }
}

/* ────────────────────────── calls about the GM's men ────────────────────────── */

/** Who a caller is after, by where the man sits on the GM's own books. */
export type CallTier = 'top' | 'regular' | 'depth' | 'expiring' | 'prospect'

export interface CallPlan { block: number; tier: CallTier }

/**
 * The day's unprompted calls: seven to nine, spread from breakfast to 2:30, at
 * most two of them about the best four. A club that is selling hears more about
 * its expiring deals.
 */
export function planCalls(rng: Rng, selling: boolean): CallPlan[] {
  const day: CallPlan[] = [
    { block: 0, tier: 'depth' },
    { block: 1, tier: 'regular' },
    { block: 3, tier: 'expiring' },
    { block: 4, tier: 'top' },
    { block: 6, tier: 'prospect' },
    { block: 7, tier: selling ? 'expiring' : 'depth' },
    { block: 9, tier: 'regular' },
    { block: 11, tier: 'expiring' },
    { block: 12, tier: 'depth' },
  ]
  if (rng.next() < 0.4) day[6] = { block: 9, tier: 'top' }
  // One or two of them do not ring on a given day.
  const quiet = new Set([1 + rng.int(3), ...(rng.next() < 0.5 ? [5 + rng.int(3)] : [])])
  return day.filter((_, i) => !quiet.has(i)).map((c) => ({ tier: c.tier, block: c.block === 0 ? 0 : Math.min(13, c.block + rng.int(2)) }))
}

/** The tiers to try, the planned one first: a call is only made about a man
 *  somebody has a real offer for. */
export function tierOrder(t: CallTier): CallTier[] {
  return [t, ...(['depth', 'expiring', 'regular', 'prospect'] as const).filter((x) => x !== t)]
}

export interface CallAsset { player?: Player; pick?: DraftPick; value: number }
export interface CallPackage { players: Player[]; picks: DraftPick[]; worth: number }

/**
 * What a club puts up for one man: the smallest package his own club would say
 * yes to that the caller can live with. `light` is an opener under that, close
 * enough to be worth a counter. Null when there is no deal here.
 */
export function callPackage(a: {
  value: number
  assets: CallAsset[]
  /** The caller's own answer to paying this. */
  pays: (p: CallPackage) => boolean
  /** Would the GM's side of the table take it? */
  fair: (p: CallPackage) => boolean
  opener: boolean
  /** A better man: a caller may open this far under and leave the rest to a
   *  counter (share of his value). Absent, a short offer is no call at all. */
  short?: number
}): { pkg: CallPackage; light: boolean } | null {
  const top = Math.max(a.value * 1.45, a.value + LATE_PICK_GAP)
  const floor = a.value * 0.8
  const assets = [...a.assets].filter((x) => x.value > 0 && x.value <= top).sort((x, y) => y.value - x.value).slice(0, 26)
  const out: CallPackage[] = []
  const add = (xs: CallAsset[]): void => {
    const worth = xs.reduce((n, x) => n + x.value, 0)
    if (worth < floor || worth > top) return
    if (xs.filter((x) => x.player).length > 2) return
    out.push({ players: xs.flatMap((x) => (x.player ? [x.player] : [])), picks: xs.flatMap((x) => (x.pick ? [x.pick] : [])), worth })
  }
  for (let i = 0; i < assets.length; i++) {
    add([assets[i]!])
    for (let j = i + 1; j < assets.length; j++) {
      add([assets[i]!, assets[j]!])
      // Three pieces only for a man no two pieces reach.
      if (a.value >= MIN_SHOP_VALUE * 2) for (let k = j + 1; k < Math.min(assets.length, j + 9); k++) add([assets[i]!, assets[j]!, assets[k]!])
    }
  }
  // Fewest pieces, then cheapest: how a GM opens.
  const pieces = (p: CallPackage): number => p.players.length + p.picks.length
  out.sort((x, y) => x.worth + pieces(x) * a.value * 0.12 - (y.worth + pieces(y) * a.value * 0.12) || x.worth - y.worth)
  let light: CallPackage | null = null
  const paid: CallPackage[] = []
  let tries = 0
  for (const p of out) {
    if (++tries > 40) break
    if (!a.pays(p)) continue
    if (a.fair(p)) return a.opener && light ? { pkg: light, light: true } : { pkg: p, light: false }
    light ??= p
    paid.push(p)
  }
  // Nothing his club would take as it stands: a call only for a man worth
  // haggling over.
  const best = a.short === undefined ? undefined : paid.filter((p) => p.worth >= a.value * a.short!).sort((x, y) => y.worth - x.worth)[0]
  return best ? { pkg: best, light: true } : null
}
