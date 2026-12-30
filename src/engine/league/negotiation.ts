/**
 * Contract negotiation sessions — the stateful, multi-round replacement for
 * the one-shot offer/accept vending machine in contracts.ts.
 *
 * The model (docs/DEPTH-OFFSEASON-CONTRACTS-TRADES.md Part 1):
 *  - Every player has an AGENT, derived deterministically from his id: a
 *    persona (combative/patient/leaker/comparable-obsessed) that shapes how
 *    talks feel and how fast patience burns.
 *  - Every player has hidden PRIORITY WEIGHTS (money, term, role, loyalty,
 *    clauses) derived from personality + age. They decide what an offer is
 *    worth to HIM — two identical-overall players value the same offer
 *    differently — and they leak out as hints during talks.
 *  - A NEGOTIATION is a persisted session: rounds of offer → response, a
 *    patience meter, a moving ask (concessions), and an ending (signed /
 *    paused / walked). Responses are prose with content: comparables cited
 *    from real league contracts, barter moves generated from the weights.
 *
 * Everything is pure and JSON-safe; the career layer owns persistence and
 * the actual signing. askTerms() from contracts.ts remains the opening-ask
 * anchor so market scale stays calibrated. Determinism: personas and
 * priorities are hash-derived (no rng draw — recompute identically forever);
 * per-round wiggle flows through the caller's seeded Rng.
 */
import type { ContractPayYear, Player } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { deriveSeed, Rng } from '@engine/shared/rng'
import { askTerms, atDealStart, ownClubAsk, clauseEligible, contractStatus, leagueMinSalary, termPriceMultiplier, termSecurityScore, twoWayCeiling } from './contracts'
import { aavOf, frontLoadIndex, totalPay } from './contractStructure'
import { clausesAllowed } from './customRules'
import { entryLevelAsk, type ProspectStance } from './entryLevel'
import { elcOpeningLine, elcRoundLine, faOpeningLine, type OfferBand, type ValueKey } from './contractProse'

/* ────────────────────────────── offer shape ────────────────────────────── */

export type ClauseLevel = 'none' | 'modified' | 'full'

/** A structured contract offer — what the offer builder produces. */
export interface ContractOffer {
  salary: number
  years: number
  /** Percent of salary paid as signing bonus (0–50). Buyout/lockout-proof
   *  money — agents price it as a sweetener worth a few % of value. */
  signingBonusPct: number
  /** Trade protection: modified = partial no-trade list, full = NMC. */
  clause: ClauseLevel
  twoWay: boolean
  /** Year-by-year pay. When present it is the deal: salary, years and bonus
   *  percent above are read back from it ({@link normalizeOffer}). */
  payYears?: ContractPayYear[]
  /** Modified no-trade: how many clubs he may refuse. */
  noTradeListSize?: number
  /** Entry-level: the most he can earn in performance bonuses in a season. */
  perfBonus?: number
  /** Two-way: what he is paid in the minors. */
  minorSalary?: number
}

/** A structured offer's headline numbers, read back from its pay table so a
 *  client can never send a cap hit that disagrees with the money. */
export function normalizeOffer(offer: ContractOffer): ContractOffer {
  const y = offer.payYears
  if (!y || y.length === 0) return offer
  const total = totalPay(y)
  const bonus = y.reduce((s, r) => s + r.bonus, 0)
  return {
    ...offer,
    salary: aavOf(y),
    years: y.length,
    signingBonusPct: total > 0 ? Math.round((bonus / total) * 100) : 0,
  }
}

export const defaultOffer = (salary: number, years: number): ContractOffer => ({
  salary,
  years,
  signingBonusPct: 0,
  clause: 'none',
  twoWay: false,
})

/* ─────────────────────────────── the agent ─────────────────────────────── */

export interface AgentPersona {
  name: string
  /** 0–1 axes. combative: anchors hard, concedes slowly. patient: big
   *  patience pool. leaker: talks to the press. comparableFocus: argues
   *  from other players' deals. */
  combative: number
  patient: number
  leaker: number
  comparableFocus: number
  /** One-line read for the UI ("a deadline squeezer who works the press"). */
  style: string
}

const AGENT_FIRST = [
  'Marty', 'Don', 'Pat', 'Rich', 'Alan', 'Judd', 'Craig', 'Lewis', 'Gerry',
  'Kurt', 'Claude', 'Peter', 'Wade', 'Darren', 'Mike', 'J.P.', 'Allan', 'Ray',
]
const AGENT_LAST = [
  'Belanger', 'Meehan', 'Walsh', 'Overhardt', 'Brisson', 'Moldaver', 'Oates',
  'Gross', 'Johansson', 'Babcock', 'Lemieux', 'Fish', 'Arnott', 'Ferris',
  'Liut', 'Barry', 'Cohen', 'Petrov',
]

/** FNV-1a — same shape contracts.ts uses, kept local so the module is pure. */
function hashId(id: string, salt: number): number {
  let h = (0x811c9dc5 ^ salt) >>> 0
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** 0–1 float from an id + salt; stable forever, no rng stream consumed. */
const stable01 = (id: string, salt: number): number => hashId(id, salt) / 0xffffffff

/** The player's agent — hash-derived, so it never changes and never needs
 *  to be persisted. Star agents recur naturally: the name pool is small. */
export function agentFor(player: Player): AgentPersona {
  const combative = stable01(player.id, 11)
  const patient = stable01(player.id, 23)
  const leaker = stable01(player.id, 37)
  const comparableFocus = stable01(player.id, 53)
  const name = `${AGENT_FIRST[hashId(player.id, 71) % AGENT_FIRST.length]} ${
    AGENT_LAST[hashId(player.id, 89) % AGENT_LAST.length]
  }`

  const styleBits: string[] = []
  styleBits.push(combative > 0.6 ? 'a hard-line anchor' : combative < 0.35 ? 'a dealmaker' : 'a steady hand')
  if (patient < 0.35) styleBits.push('works on short fuses')
  if (leaker > 0.65) styleBits.push('talks to the press')
  if (comparableFocus > 0.6) styleBits.push('argues from comparables')
  return { name, combative, patient, leaker, comparableFocus, style: styleBits.join(', ') }
}

/* ───────────────────────── the player's priorities ─────────────────────── */

/** What the player actually wants, weights summing ~1. Hidden; hints leak
 *  out during talks. Derived from personality (1–20 axes) + age. */
export interface PriorityWeights {
  money: number
  term: number
  loyalty: number
  clauses: number
}

export function priorityWeights(player: Player): PriorityWeights {
  const p = player.personality
  // Raw appetites, each ~0..1.
  const money = 0.5 + (p.ambition - 10.5) / 19 * 0.8
  // Security matters more with age; determined young players bet on themselves.
  const term =
    0.35 + (player.age >= 29 ? 0.35 : player.age >= 26 ? 0.15 : 0) - (p.determination - 10.5) / 19 * 0.3
  const loyalty = 0.2 + (p.loyalty - 10.5) / 19 * 0.7
  // Trade protection: veterans and families want roots.
  const clauses = !clausesAllowed() ? 0 : player.age >= 27 ? 0.25 + (p.loyalty - 10.5) / 19 * 0.3 : 0.08
  const sum = money + term + loyalty + clauses
  return { money: money / sum, term: term / sum, loyalty: loyalty / sum, clauses: clauses / sum }
}

/** The hints a GM can uncover, phrased as agent-meeting intel. Ordered by
 *  weight so the strongest trait leaks first. */
export function priorityHints(player: Player): string[] {
  const w = priorityWeights(player)
  const entries: Array<[number, string]> = [
    [w.money, 'He wants to be paid what the market says he is worth — the number is the message.'],
    [w.term, 'Security matters to his camp: years move him more than dollars.'],
    [w.loyalty, 'He values where he is — a fair hometown deal beats a bidding war.'],
    [w.clauses, 'His family wants roots: trade protection will move the conversation.'],
  ]
  return entries.sort((a, b) => b[0] - a[0]).map(([, s]) => s)
}

/* ─────────────────────────────── comparables ───────────────────────────── */

/** A signed contract the agent can point at. The career layer builds the
 *  pool from real league rosters — the argument is never invented. */
export interface Comparable {
  name: string
  teamAbbr: string
  overall: number
  age: number
  salary: number
  years: number
}

/** Pick the 3 most argument-worthy comps: closest in overall, then age.
 *  Agents cherry-pick upward — ties break toward the richer deal. */
export function findComparables(player: Player, pool: Comparable[]): Comparable[] {
  const ovr = ratedOverall(player)
  return [...pool]
    .filter((c) => Math.abs(c.overall - ovr) <= 3 && Math.abs(c.age - player.age) <= 4)
    .sort(
      (a, b) =>
        Math.abs(a.overall - ovr) - Math.abs(b.overall - ovr) ||
        b.salary - a.salary ||
        a.name.localeCompare(b.name)
    )
    .slice(0, 3)
}

/* ───────────────────────────── the session ─────────────────────────────── */

export type NegotiationKind = 'resign' | 'freeAgent' | 'extension' | 'entryLevel'
export type NegotiationStatus = 'open' | 'signed' | 'paused' | 'walked'
export type RoundVerdict = 'accept' | 'close' | 'reject' | 'walk'

export interface NegotiationRound {
  offer: ContractOffer
  verdict: RoundVerdict
  /** The agent's response, one paragraph per entry. */
  agentLines: string[]
  /** Where the ask stands after this round (concessions applied). */
  askAfter: ContractOffer
  patienceAfter: number
  /** Not an offer: something said across the table (the role pitch). Rounds
   *  like this don't count when the camp asks whether the GM has moved. */
  aside?: true
}

export interface NegotiationState {
  playerId: string
  kind: NegotiationKind
  year: number
  /** Current ask — moves toward the offers as rounds progress. */
  ask: ContractOffer
  openingAsk: ContractOffer
  /** 0–100. Lowballs burn it; empty = talks end. */
  patience: number
  rounds: NegotiationRound[]
  status: NegotiationStatus
  /** Priority hints revealed so far (indexes into priorityHints order). */
  revealedHints: number[]
  /** E1: the role the GM has told this camp the player will have. Absent until
   *  he says it; once said it is priced into every round AND becomes a promise
   *  the lineup card has to keep. Optional/additive for save compatibility. */
  rolePitch?: RolePitch
  /** You told his camp you will add a real player by the next deadline. Optional/additive. */
  helpPromised?: true
  /** Entry-level talks: where his camp stands this year. */
  elcStance?: ProspectStance
  /** FA day (freeAgent kind) or offseason press count after which paused
   *  talks can be reopened. */
  pausedUntil?: number
}

/**
 * How much a free agent's asking price softens the longer he goes unsigned in the
 * open-market window. Day 0 = full ask; it slides ~2%/day down to a floor of 82%,
 * so a GM can wait out a player who's overpricing himself. Neutral (1.0) at day 0.
 */
export function faAskDecay(faDaysUnsigned: number): number {
  return Math.max(0.82, 1 - Math.max(0, faDaysUnsigned) * 0.02)
}

/** Clause expectations scale with stature: stars want full protection. */
function expectedClause(player: Player): ClauseLevel {
  const ovr = ratedOverall(player)
  if (!clauseEligible(atDealStart(player))) return 'none'
  if (ovr >= 84) return 'full'
  if (ovr >= 76) return 'modified'
  return 'none'
}

export function openNegotiation(args: {
  player: Player
  year: number
  kind: NegotiationKind
  /** >1 when rivals are bidding (raises the floor), <1 in a dead market. */
  marketHeat?: number
  /** Persistent GM↔agent rapport, −1…+1 (0 = neutral/none). A trusted agent
   *  opens a touch lower and more patiently; a burned one opens harder. */
  rapportTilt?: number
  /** His price as the caller has already worked it out (the Career caps an
   *  arbitration-eligible man's ask at what a hearing would award). */
  baseAsk?: { salary: number; years: number }
  /** The most his camp can ask, whatever the heat: what an arbitrator would
   *  give him, which is all a restricted man can threaten the club with. */
  salaryCeiling?: number
}): NegotiationState {
  const { player, year, kind, marketHeat = 1, rapportTilt = 0 } = args
  // His own club gets the restricted price for the years it controls (ownClubAsk).
  const base = args.baseAsk ?? (kind === 'resign' || kind === 'extension' ? ownClubAsk(player, year) : askTerms(player, year))
  const w = priorityWeights(player)
  const agent = agentFor(player)

  // Re-sign talks open a touch warmer than open-market ones (hometown
  // continuity); heat from rival bidding raises any ask. Rapport shaves (or
  // adds) up to 5% on the open — 0 at neutral, so this is inert without history.
  const kindMult = kind === 'resign' || kind === 'extension' ? 0.97 : 1.0
  // Never below the league minimum: the ask has to be a deal he can legally sign.
  const priced = Math.round((base.salary * kindMult * marketHeat * (1 - rapportTilt * 0.05)) / 25_000) * 25_000
  const salary = Math.max(leagueMinSalary(), args.salaryCeiling !== undefined ? Math.min(priced, args.salaryCeiling) : priced)

  const ask: ContractOffer = {
    salary,
    years: base.years,
    signingBonusPct: w.money > 0.32 && ratedOverall(player) >= 78 ? 20 : 0,
    clause: expectedClause(player),
    twoWay: salary < twoWayCeiling(),
  }
  return {
    playerId: player.id,
    kind,
    year,
    ask,
    openingAsk: { ...ask },
    // Rapport buys up to ±18 opening patience (0 at neutral).
    patience: Math.max(10, Math.min(100, Math.round(55 + agent.patient * 40 + rapportTilt * 18))),
    rounds: [],
    status: 'open',
    revealedHints: [],
  }
}

/** A first contract: the term is fixed by his age, the ask by his standing. */
export function openEntryLevelNegotiation(args: {
  player: Player
  year: number
  stance: ProspectStance
  rapportTilt?: number
}): NegotiationState {
  const { player, year, stance, rapportTilt = 0 } = args
  const a = entryLevelAsk(player, stance === 'holdout')
  const agent = agentFor(player)
  const ask: ContractOffer = {
    salary: a.salary,
    years: a.years,
    signingBonusPct: a.signingBonusPct,
    clause: 'none',
    twoWay: true,
    perfBonus: a.perfBonus,
    minorSalary: a.minorSalary,
  }
  return {
    playerId: player.id,
    kind: 'entryLevel',
    year,
    ask,
    openingAsk: { ...ask },
    // Kids want this done. These camps stay at the table a long time.
    patience: Math.max(30, Math.min(100, Math.round(70 + agent.patient * 25 + rapportTilt * 18))),
    rounds: [],
    status: 'open',
    revealedHints: [],
    elcStance: stance,
  }
}

/* ─────────────────────────── offer valuation ───────────────────────────── */

const clauseRank: Record<ClauseLevel, number> = { none: 0, modified: 1, full: 2 }

/** A limited list counts for less than a long one; ten clubs is par. */
function clauseStrength(o: ContractOffer): number {
  if (o.clause !== 'modified') return clauseRank[o.clause]
  return 0.6 + 0.04 * (o.noTradeListSize ?? 10)
}

/** A first contract's worth to the kid signing it. Meeting the ask is 1.0. The
 *  term is fixed, so it is all in the money and how it is paid. */
function entryLevelValue(offer: ContractOffer, ask: ContractOffer): number {
  const r = (o: number, a: number): number => (a <= 0 ? 1 + Math.min(0.15, o > 0 ? 0.1 : 0) : Math.min(1.15, o / a))
  return (
    0.72 * r(offer.salary, ask.salary) +
    0.07 * r(offer.signingBonusPct, ask.signingBonusPct) +
    0.15 * r(offer.perfBonus ?? 0, ask.perfBonus ?? 0) +
    0.06 * r(offer.minorSalary ?? 0, ask.minorSalary ?? 0)
  )
}

/**
 * What this offer is worth to THIS player, as a fraction of his ask (~1.0 =
 * met). Salary and term are weighted by his priorities; clause protection
 * and signing bonus are worth real points to players who care.
 *
 * Term is priced, not gifted: the money is measured against what the TERM
 * OFFERED costs (termPriceMultiplier), so tacking extra years onto the asking
 * AAV lowers the offer's worth instead of raising it. Meeting the ask exactly
 * is still exactly 1.0.
 */
export function offerValue(player: Player, offer: ContractOffer, ask: ContractOffer, weights?: PriorityWeights): number {
  const w = weights ?? priorityWeights(player)
  if (ask.perfBonus !== undefined) return entryLevelValue(offer, ask)
  const ratio = (o: number, a: number): number => (a <= 0 ? 1 : Math.min(1.35, o / a))

  // Money and term carry the decision, tilted by his weights. Meeting the
  // full ask on both is exactly 1.0 — the ask is always acceptable.
  const moneyShare = 0.45 + w.money * 0.6
  const termShare = 0.2 + w.term * 0.5
  const norm = moneyShare + termShare
  const requiredSalary = ask.salary * termPriceMultiplier(player, ask.years, offer.years)
  let value =
    (moneyShare / norm) * ratio(offer.salary, requiredSalary) +
    (termShare / norm) * termSecurityScore(player, ask.years, offer.years)

  // Clause protection, measured against what he asked for: short of the ask
  // costs a clause-hungry veteran real points; exceeding it adds goodwill, but
  // only as much as he values roots. Before 2026-12-20 an unasked-for no-move
  // clause was worth ~4-5% of salary even to a depth man who never wanted one,
  // so handing them out was the cheapest way to shave a deal
  // (docs/CONTRACTS-AUDIT.md).
  const clauseGap = clauseStrength(offer) - clauseStrength(ask)
  value += clauseGap < 0
    ? Math.max(-2, clauseGap) * (0.03 + w.clauses * 0.12)
    : Math.min(1, clauseGap) * w.clauses * 0.12

  // Signing bonus above/below the asked structure (guaranteed money = respect).
  const bonusGap = Math.min(offer.signingBonusPct, 30) - Math.min(ask.signingBonusPct, 30)
  value += (bonusGap / 30) * (0.01 + w.money * 0.05)

  // Money up front is safer money. A camp that cares about dollars pays for it
  // in AAV; the same lean backwards is money he may never see. Capped small: the
  // price a club pays for it is at the buyout and the retirement, not here.
  if (offer.payYears) value += frontLoadIndex(offer.payYears) * (0.008 + w.money * 0.05)

  // A two-way offer to an established player is an insult.
  if (offer.twoWay && !ask.twoWay && ratedOverall(player) >= 60) value -= 0.15
  // A man who expected two-way money and gets a one-way knows what that means.
  if (!offer.twoWay && ask.twoWay) value += 0.01

  return value
}

/** The bar an offer must clear, mirroring offerAcceptable's personality
 *  band: ambitious players hold out, loyal players settle. */
export function acceptThreshold(player: Player, kind: NegotiationKind, rng: Rng): number {
  let t =
    0.97 +
    (player.personality.ambition - 10.5) * 0.003 -
    (player.personality.loyalty - 10.5) * 0.003 +
    rng.float(-0.015, 0.015)
  if (kind === 'resign' || kind === 'extension') t -= 0.015
  return Math.min(1.0, Math.max(0.9, t))
}

/* ───────────────────────── the round evaluator ─────────────────────────── */

export interface RoundContext {
  rng: Rng
  comparables: Comparable[]
  /** Rival interest, 0–1 — raises confidence in FA talks. */
  marketHeat?: number
  teamName?: string
  /** Persistent GM↔agent rapport, −1…+1 (0 = neutral/none). A trusted agent
   *  burns less patience on a lowball and concedes a touch faster. */
  rapportTilt?: number
  /** E1: what the GM has told this camp the player's ROLE will be. A promise
   *  of real minutes is worth money at the table — see rolePitchValue. */
  rolePitch?: RolePitch | undefined
  /** What your club itself is worth to him: a contender to a man chasing a
   *  ring, staying put to a man who wants roots. A few points of his ask. */
  clubFit?: number
  /** One of the club's own men: what his mind does to this table (engine/mind). It replaces the club fit and the flat
   *  worth of a role, because both are already in it. */
  mind?: MindAtTable
}

/** A man's mind as the table meets it. */
export interface MindAtTable {
  /** Share of his ask he leaves on the table to stay (plus), or wants on top of it (minus). */
  shift: number
  weights: PriorityWeights
  /** What his side says when the number is met and it is not about the number. */
  hold: string
}

/** The price he would really sign at, given his mind: the ask, less what he gives up to stay, or more to skip the market. */
const mindedAsk = (ask: ContractOffer, mind: MindAtTable | undefined): ContractOffer => (mind ? { ...ask, salary: ask.salary * (1 - mind.shift) } : ask)

/* ────────────────────── the role pitch (E1) ────────────────────── */

/**
 * The conversation the user asked for: "a meeting with a newly acquired player
 * about role, needs and wants — AND that conversation should also exist inside
 * NEGOTIATION beforehand."
 *
 * A player will sign for less to be the guy, and more to be a spare part. That
 * is not flavour — it is the single most reliable discount in the sport. So the
 * pitch is priced, and (in the career layer) it becomes a PROMISE the lineup
 * card has to honour.
 */
export type RolePitch = 'star' | 'topSix' | 'middleSix' | 'specialist' | 'depth' | 'none' | 'path'

export const ROLE_PITCH_LABEL: Record<RolePitch, string> = {
  star: 'The man we build around',
  topSix: 'A top-six / top-pair role',
  middleSix: 'A middle-six regular',
  specialist: 'A defined job — special teams, hard minutes',
  depth: 'Depth. You compete for a spot.',
  none: 'No promises about deployment',
  path: 'A real shot at the roster at camp',
}

/** The same pitch in the words his position uses: a defenceman is promised pairs, a goalie starts (Max,
 *  2026-12-21: "for defenceman it shouldn't say top 6 middle 6"). */
const ROLE_PITCH_LABEL_D: Partial<Record<RolePitch, string>> = {
  topSix: 'A top-pair role',
  middleSix: 'A top-four regular',
  specialist: 'A defined job: the penalty kill, hard minutes',
  depth: 'Third pair or the press box. You compete for a spot.',
}
const ROLE_PITCH_LABEL_G: Partial<Record<RolePitch, string>> = {
  star: 'Our starter, the man we build around',
  topSix: "The starter's job",
  middleSix: 'A real share of the starts',
  specialist: "The backup's job",
  depth: 'Third goalie. You compete for the job.',
}
export function rolePitchLabel(pitch: RolePitch, position?: string): string {
  const byPos = position === 'D' ? ROLE_PITCH_LABEL_D : position === 'G' ? ROLE_PITCH_LABEL_G : undefined
  return byPos?.[pitch] ?? ROLE_PITCH_LABEL[pitch]
}

/**
 * What the pitch is worth as a fraction of his ask — added to the offer's value
 * at the table. A role ABOVE what his ability says he should get is worth real
 * money; one below it costs you.
 *
 * `overall` is his rated ability, so the same words mean different things said
 * to a 62 and to an 88.
 */
export function rolePitchValue(pitch: RolePitch, overall: number): number {
  if (pitch === 'none' || pitch === 'path') return 0
  // What role his ability alone entitles him to, on the same 0–4 ladder.
  const earned = overall >= 84 ? 4 : overall >= 76 ? 3 : overall >= 69 ? 2 : overall >= 63 ? 1 : 0
  const offered: Record<Exclude<RolePitch, 'none' | 'path'>, number> = {
    star: 4, topSix: 3, middleSix: 2, specialist: 1, depth: 0,
  }
  const gap = offered[pitch] - earned
  // Each rung above what he has earned is worth ~4.5 % of his ask; each rung
  // below costs a little more than it gives, because being told you are depth
  // is not a negotiating position, it is an insult with a number attached.
  return gap >= 0 ? Math.min(0.135, gap * 0.045) : Math.max(-0.16, gap * 0.055)
}

/** The agent's one-line reaction to being told the role. */
export function rolePitchLine(pitch: RolePitch, overall: number, playerLast: string): string {
  const v = rolePitchValue(pitch, overall)
  if (pitch === 'path') return `"That's what he needed to hear. ${playerLast} will be there early."`
  if (pitch === 'none') return `"You won't commit to a role. Fine — then we're only talking about money."`
  if (v >= 0.09) return `"Now that is worth something to him. ${playerLast} has never been asked to be that."`
  if (v > 0) return `"He likes the sound of that. It doesn't sign the contract, but it moves us."`
  if (v === 0) return `"That's about where he sees himself. No argument, and no discount either."`
  if (v > -0.1) return `"You're offering him less than he is. He heard it, and the number just went up."`
  return `"Depth? For him? Then we're done pretending this is a hometown discount."`
}

const fmtM = (n: number): string => `$${(n / 1e6).toFixed(2)}M`

/**
 * THE CAMP'S FLOOR. How far below his opening ask an agent will come before
 * he stops giving ground, as a share of that ask: 0.92 for a dealmaker, 0.97
 * for a hard-line anchor, a point or so lower for a loyal client. Concessions
 * stop here however long the GM keeps talking. Until 2026-12-20 nothing
 * stopped them: the same 75% offer tabled eight to twelve times walked the
 * ask down to it and he signed (docs/CONTRACTS-AUDIT.md).
 */
export function walkAwayRatio(player: Player): number {
  const agent = agentFor(player)
  const loyal = ((player.personality.loyalty - 10.5) / 19) * 0.02
  return Math.max(0.9, Math.min(0.97, 0.92 + agent.combative * 0.05 - loyal))
}

/** The bar for this session: the same all the way through, so tabling the
 *  same offer again can't re-roll a no into a yes. */
function sessionThreshold(state: NegotiationState, player: Player): number {
  return acceptThreshold(player, state.kind, new Rng(deriveSeed(hashId(player.id, 131), state.year)))
}

/** His camp's read of an offer against the ask it opened with: a fixed scale,
 *  so "did the GM move?" means the same thing in round six as in round one. */
function scaleValue(player: Player, state: NegotiationState, offer: ContractOffer): number {
  return offerValue(player, offer, state.openingAsk)
}

/** The best offer the GM has put on the table so far, on that fixed scale.
 *  -Infinity before his first one. */
function bestSoFar(player: Player, state: NegotiationState): number {
  let best = -Infinity
  for (const r of state.rounds) if (!r.aside) best = Math.max(best, scaleValue(player, state, r.offer))
  return best
}

/** Moving less than this is standing still. */
const MOVED = 0.005

/**
 * Run one round: the offer goes in, the agent's verdict + prose + a possibly
 * softened ask come out. Mutates nothing — returns the round and the next
 * state fields; the caller commits them.
 */
export function evaluateRound(
  state: NegotiationState,
  player: Player,
  offer: ContractOffer,
  ctx: RoundContext
): { round: NegotiationRound; status: NegotiationStatus; ask: ContractOffer; patience: number; revealedHints: number[] } {
  if (state.kind === 'entryLevel') return evaluateEntryLevelRound(state, player, offer, ctx)
  const agent = agentFor(player)
  const tilt = ctx.rapportTilt ?? 0
  // E1: the role you have promised him is part of the offer, whether or not it
  // is written on the paper.
  const pitched = ctx.rolePitch ? rolePitchValue(ctx.rolePitch, ratedOverall(player)) : 0
  // A role below him is still an insult; one above him is in his mind's read already.
  const roleWorth = ctx.mind ? Math.min(0, pitched) : pitched
  const paper = offerValue(player, offer, state.ask, ctx.mind?.weights) + roleWorth
  const value = ctx.mind ? offerValue(player, offer, mindedAsk(state.ask, ctx.mind), ctx.mind.weights) + roleWorth : paper + (ctx.clubFit ?? 0)
  const threshold = sessionThreshold(state, player)
  const lines: string[] = []
  const revealed = [...state.revealedHints]
  // Did he move? Measured against the best he has offered before, on the
  // scale of the opening ask. A camp gives ground for ground, not for asking.
  const before = bestSoFar(player, state)
  const nowScaled = scaleValue(player, state, offer)
  const firstOffer = before === -Infinity
  const stoodPat = !firstOffer && nowScaled < before + MOVED
  const movedUp = !firstOffer && nowScaled >= before + 0.01

  /* accept ── */
  if (value >= threshold) {
    lines.push(
      agent.combative > 0.6
        ? `"You got there in the end. ${fmtM(offer.salary)} over ${offer.years} — my client accepts."`
        : `"That's a fair deal for both sides. ${fmtM(offer.salary)} over ${offer.years} years — we have an agreement."`
    )
    if (offer.clause !== 'none') lines.push(`"The trade protection mattered to him. Good touch."`)
    const round: NegotiationRound = {
      offer, verdict: 'accept', agentLines: lines, askAfter: { ...state.ask }, patienceAfter: state.patience,
    }
    return { round, status: 'signed', ask: state.ask, patience: state.patience, revealedHints: revealed }
  }

  /* the number is met, and it is not about the number ── */
  if (ctx.mind && ctx.mind.shift < 0 && paper >= threshold) {
    const patience = Math.max(0, state.patience - Math.round(stoodPat ? 14 + agent.combative * 6 : 5 + agent.combative * 4))
    const over = patience <= 0
    const round: NegotiationRound = {
      offer, verdict: over ? 'walk' : 'close',
      agentLines: over ? [ctx.mind.hold, `"You keep bringing me the same thing. We are done talking for now."`] : [ctx.mind.hold],
      askAfter: { ...state.ask }, patienceAfter: patience,
    }
    return { round, status: over ? 'paused' : 'open', ask: state.ask, patience, revealedHints: revealed }
  }

  /* lowball — burn patience, maybe end talks ── */
  const lowballBar = 0.82
  // A man who wants more than his ask is not insulted by an offer near it.
  const fair = Math.max(value, paper)
  if (fair < lowballBar) {
    // A trusted agent burns a touch less patience on a lowball; a burned one more.
    const raw = Math.max(4, Math.round(22 + agent.combative * 14 - agent.patient * 8 + ctx.rng.float(0, 6) - tilt * 8))
    // Coming up in real steps is bargaining in good faith, even from far
    // below: it costs half. The same low number again costs more.
    const burn = movedUp ? Math.max(3, Math.round(raw * 0.5)) : stoodPat ? Math.round(raw * 1.25) : raw
    const patience = Math.max(0, state.patience - burn)
    const insulted = fair < 0.7

    if (patience <= 0) {
      const walked = state.kind === 'freeAgent' || insulted
      lines.push(
        walked
          ? `"We're done here. My client will find a club that values him."`
          : `"I'm pulling my client from the table. Call us when you're serious — we'll be busy for a while."`
      )
      const round: NegotiationRound = {
        offer, verdict: 'walk', agentLines: lines, askAfter: { ...state.ask }, patienceAfter: 0,
      }
      return { round, status: walked ? 'walked' : 'paused', ask: state.ask, patience: 0, revealedHints: revealed }
    }

    lines.push(
      offer.years > state.ask.years
        ? `"${fmtM(offer.salary)} over ${offer.years} years? You're asking him to sign away ${offer.years - state.ask.years} extra year${offer.years - state.ask.years > 1 ? 's' : ''} at the price of ${state.ask.years}. Term costs money — it doesn't save you any."`
        : insulted
          ? `"${fmtM(offer.salary)}? I have to assume that's a typo. Don't waste my client's summer."`
          : `"That's not a serious number. We're asking ${fmtM(state.ask.salary)} on ${state.ask.years} years for a reason."`
    )
    if (agent.comparableFocus > 0.45 && ctx.comparables.length > 0) {
      const c = ctx.comparables[0]
      lines.push(
        `"${c.name} signed for ${fmtM(c.salary)} × ${c.years} with ${c.teamAbbr} — same tier, and my client stacks up."`
      )
    }
    if (agent.leaker > 0.65 && state.kind === 'freeAgent') {
      lines.push(`(Within the hour, an insider posts that talks between you and ${player.name}'s camp are "not close.")`)
    }
    const round: NegotiationRound = {
      offer, verdict: 'reject', agentLines: lines, askAfter: { ...state.ask }, patienceAfter: patience,
    }
    return { round, status: 'open', ask: state.ask, patience, revealedHints: revealed }
  }

  /* close — concede, counter, teach ── */
  // Concession: collaborative agents move ~40% toward the offer, hard-liners
  // ~15%; a hot market stiffens the ask.
  const heat = ctx.marketHeat ?? 0
  // No ground for the same offer twice, and never past his floor.
  const concede = stoodPat ? 0 : Math.max(0.08, (0.4 - agent.combative * 0.25) * (1 - heat * 0.5) * (1 + tilt * 0.35))
  const floor = Math.round((state.openingAsk.salary * walkAwayRatio(player)) / 25_000) * 25_000
  const conceded = Math.round((state.ask.salary - (state.ask.salary - offer.salary) * concede) / 25_000) * 25_000
  const ask: ContractOffer = {
    ...state.ask,
    salary: Math.min(state.ask.salary, Math.max(floor, conceded)),
    years:
      offer.years >= state.ask.years
        ? state.ask.years
        : Math.max(offer.years, state.ask.years - (!stoodPat && ctx.rng.chance(concede + 0.2) ? 1 : 0)),
  }
  const patience = Math.max(stoodPat ? 0 : 1, state.patience - Math.round(stoodPat ? 8 + agent.combative * 6 : 4 + agent.combative * 5))
  if (patience <= 0) {
    // The same number, round after round: his camp stops coming to the table.
    const round: NegotiationRound = {
      offer, verdict: 'walk',
      agentLines: [`"You've made that offer enough times. We're done for now. If you want him, put a real number in writing."`],
      askAfter: { ...state.ask }, patienceAfter: 0,
    }
    return { round, status: state.kind === 'freeAgent' ? 'walked' : 'paused', ask: state.ask, patience: 0, revealedHints: revealed }
  }

  // A "counter" that asks for nothing the offer doesn't already give is a yes.
  // (Playtest 2026-12-14: two agents "countered" with exactly the GM's offer.)
  if (!(ctx.mind && ctx.mind.shift < 0) && ask.salary <= offer.salary && ask.years === offer.years && clauseRank[ask.clause] <= clauseRank[offer.clause] && (ask.signingBonusPct ?? 0) <= (offer.signingBonusPct ?? 0)) {
    const round: NegotiationRound = {
      offer, verdict: 'accept',
      agentLines: [`"Fine. ${fmtM(offer.salary)} over ${offer.years} year${offer.years === 1 ? '' : 's'}. We have a deal."`],
      askAfter: { ...offer }, patienceAfter: state.patience,
    }
    return { round, status: 'signed', ask: { ...offer }, patience: state.patience, revealedHints: revealed }
  }

  const gapNow = ask.salary - offer.salary
  lines.push(
    stoodPat
      ? `"That's the number you gave us last time. We're still at ${fmtM(ask.salary)}, and we'll stay there until you move."`
      : gapNow <= 0 && offer.years === ask.years && clauseRank[offer.clause] < clauseRank[ask.clause]
        ? `"The money's right and so is the term. What's missing is the ${ask.clause === 'full' ? 'no-move clause' : 'no-trade list'}. Put it in and we're done."`
        : ask.salary <= floor && state.ask.salary <= floor
        ? `"${fmtM(ask.salary)} is where we stop. He won't go under it, and I won't ask him to."`
        : gapNow <= 300_000
          ? `"We're close. Split the difference and we can shake hands today."`
          : `"The structure works — the number doesn't yet. We've come to ${fmtM(ask.salary)}; meet us there."`
  )

  // Term is a concession the CLUB is asking for. Say so, with the number.
  if (offer.years > state.ask.years) {
    const extra = offer.years - state.ask.years
    const priced = Math.round((state.ask.salary * termPriceMultiplier(player, state.ask.years, offer.years)) / 25_000) * 25_000
    lines.push(
      `"You want ${extra} year${extra > 1 ? 's' : ''} past what we asked for — that's your cost certainty, not his. ` +
      `${offer.years} years is ${fmtM(priced)} a season, not ${fmtM(state.ask.salary)}."`
    )
  }

  // Cite a comparable when the money is the sticking point.
  if (agent.comparableFocus > 0.35 && ctx.comparables.length > 0 && offer.salary < state.ask.salary) {
    const c = ctx.comparables[Math.min(state.rounds.length, ctx.comparables.length - 1)]
    lines.push(`"Look at ${c.name} — ${fmtM(c.salary)} × ${c.years} at age ${c.age}. That's the market we live in."`)
  }

  // Barter move: generate a genuine trade from the weights.
  const w = ctx.mind?.weights ?? priorityWeights(player)
  if (offer.clause === 'none' && clauseRank[state.ask.clause] > 0 && w.clauses >= 0.12) {
    lines.push(
      `"Here's a path: give him the ${state.ask.clause === 'full' ? 'no-move' : 'modified no-trade'} protection and we'll take ${fmtM(Math.max(500_000, Math.round(state.ask.salary * 0.05 / 25_000) * 25_000))} less. Roots matter to this family."`
    )
    if (!revealed.includes(3)) revealed.push(3)
  } else if (offer.years < state.ask.years && w.term > 0.28) {
    lines.push(`"Add the ${state.ask.years}th year and the AAV gets friendlier. He wants to settle, not re-negotiate at ${player.age + offer.years}."`)
    if (!revealed.includes(1)) revealed.push(1)
  } else if (w.money > 0.34 && offer.signingBonusPct < 15) {
    lines.push(`"Structure some of it as signing bonus and my client hears respect. Guaranteed money talks."`)
    if (!revealed.includes(0)) revealed.push(0)
  }

  if (heat > 0.4 && state.kind === 'freeAgent') {
    lines.push(`"And I'll be straight with you — there are other numbers on my desk. Don't sit on this."`)
  }

  const round: NegotiationRound = {
    offer, verdict: 'close', agentLines: lines, askAfter: ask, patienceAfter: patience,
  }
  return { round, status: 'open', ask, patience, revealedHints: revealed }
}

/** One round on a first contract. Same shape as {@link evaluateRound}; the camp
 *  is kinder, and a kid who wants a road to the roster won't sign without one. */
function evaluateEntryLevelRound(
  state: NegotiationState,
  player: Player,
  offer: ContractOffer,
  ctx: RoundContext,
): { round: NegotiationRound; status: NegotiationStatus; ask: ContractOffer; patience: number; revealedHints: number[] } {
  const agent = agentFor(player)
  const last = player.name.split(' ').slice(-1)[0] ?? player.name
  const key = `${player.id}-${state.year}`
  const roundNo = state.rounds.length
  const value = offerValue(player, offer, state.ask)
  const needsPath = state.elcStance === 'wantsPath' && ctx.rolePitch !== 'path'
  const threshold = 0.985 + ctx.rng.float(-0.01, 0.01)
  const askLine = fmtM(state.ask.salary)

  if (value >= threshold && !needsPath) {
    const round: NegotiationRound = {
      offer, verdict: 'accept', agentLines: [elcRoundLine('accept', key, roundNo, { last, ask: askLine })],
      askAfter: { ...state.ask }, patienceAfter: state.patience,
    }
    return { round, status: 'signed', ask: state.ask, patience: state.patience, revealedHints: state.revealedHints }
  }
  if (value >= threshold) {
    const patience = Math.max(1, state.patience - 4)
    const round: NegotiationRound = {
      offer, verdict: 'close', agentLines: [elcRoundLine('path', key, roundNo, { last, ask: askLine })],
      askAfter: { ...state.ask }, patienceAfter: patience,
    }
    return { round, status: 'open', ask: state.ask, patience, revealedHints: state.revealedHints }
  }
  if (value < 0.88) {
    const burn = Math.max(4, Math.round(14 + agent.combative * 10 - agent.patient * 6))
    const patience = Math.max(0, state.patience - burn)
    const ended = patience <= 0
    const round: NegotiationRound = {
      offer, verdict: ended ? 'walk' : 'reject',
      agentLines: [ended
        ? `"We're done for this year. ${last} will play out the season and we'll see where we are."`
        : elcRoundLine('low', key, roundNo, { last, ask: askLine })],
      askAfter: { ...state.ask }, patienceAfter: patience,
    }
    return { round, status: ended ? 'paused' : 'open', ask: state.ask, patience, revealedHints: state.revealedHints }
  }
  // Close: the camp gives ground, unless it is a holdout.
  const give = state.elcStance === 'holdout' ? 0.1 : 0.45
  const salary = Math.round((state.ask.salary - Math.max(0, state.ask.salary - offer.salary) * give) / 5_000) * 5_000
  const ask: ContractOffer = { ...state.ask, salary }
  const patience = Math.max(1, state.patience - Math.round(3 + agent.combative * 4))
  const round: NegotiationRound = {
    offer, verdict: 'close', agentLines: [elcRoundLine('close', key, roundNo, { last, ask: fmtM(salary) })],
    askAfter: ask, patienceAfter: patience,
  }
  return { round, status: 'open', ask, patience, revealedHints: state.revealedHints }
}

/* ───────────────────────── reading an offer, live ───────────────────────── */

/**
 * Where an offer lands, as a band the screen can word. Reads the same scale the
 * round uses but with a little per-camp fuzz, so the screen tells you the
 * neighbourhood and not the exact dollar he breaks at.
 */
export function offerBand(args: { player: Player; state: NegotiationState; offer: ContractOffer; rolePitch?: RolePitch | undefined; clubFit?: number; mind?: MindAtTable }): OfferBand {
  const { player, state, offer, clubFit = 0, mind } = args
  const pitch = args.rolePitch ?? state.rolePitch
  const entry = state.kind === 'entryLevel'
  const pitched = pitch && !entry ? rolePitchValue(pitch, ratedOverall(player)) : 0
  const roleWorth = mind ? Math.min(0, pitched) : pitched
  const value = offerValue(player, offer, mindedAsk(state.ask, mind), mind?.weights) + roleWorth + (entry || mind ? 0 : clubFit)
  const fuzz = (stable01(`${player.id}:${state.year}`, 401) - 0.5) * 0.012
  const bar = entry
    ? 0.995
    : 0.985 + (player.personality.ambition - 10.5) * 0.003 - (player.personality.loyalty - 10.5) * 0.003 -
      (state.kind === 'resign' || state.kind === 'extension' ? 0.015 : 0)
  if (entry && state.elcStance === 'wantsPath' && pitch !== 'path' && value >= bar) return 'close'
  const v = value + fuzz
  if (v >= Math.min(1.01, bar)) return 'yes'
  if (v >= (entry ? 0.93 : 0.9)) return 'close'
  if (v >= (entry ? 0.88 : 0.82)) return 'short'
  return 'far'
}

/** How much each thing counts with him, by weight. */
export function valueWeights(player: Player): Record<ValueKey, number> {
  const w = priorityWeights(player)
  const pers = player.personality
  const raw: Record<ValueKey, number> = {
    money: w.money,
    term: w.term,
    role: player.age <= 27 ? 0.24 + (pers.ambition - 10.5) * 0.008 : 0.1,
    winning: 0.1 + (player.age >= 30 ? 0.2 : 0) + ((pers.ambition - 10.5) / 19) * 0.12,
    home: w.loyalty + w.clauses,
  }
  return raw
}

/** The order he'd put them in, top first. */
export function valuesInOrder(player: Player): ValueKey[] {
  const w = valueWeights(player)
  return (Object.keys(w) as ValueKey[]).sort((a, b) => w[b] - w[a] || a.localeCompare(b))
}

/**
 * What your club is worth to him before the money: a contender to a man who
 * wants a ring, the place he already is to a man who wants roots. −0.03…+0.03
 * of his ask at the extremes. `strength` is 1 for the best roster, 0 the worst.
 */
export function clubFitValue(player: Player, strength: number, sameClub: boolean): number {
  const w = valueWeights(player)
  const win = (strength - 0.5) * 2 * Math.min(0.03, w.winning * 0.08)
  const home = sameClub ? Math.min(0.015, w.home * 0.03) : 0
  return win + home
}

/* ─────────────────────── opening pleasantries (UI) ─────────────────────── */

/** The agent's opening statement when a session begins. `month` (1-12) is the one it is held in. */
export function openingLines(player: Player, state: NegotiationState, ctx: { comparables: Comparable[]; month?: number }): string[] {
  const agent = agentFor(player)
  const lines: string[] = []
  if (state.kind === 'entryLevel') {
    const last = player.name.split(' ').slice(-1)[0] ?? player.name
    const yrs = state.ask.years
    const askLine = `We're at ${fmtM(state.ask.salary)} on ${yrs === 1 ? 'one year' : `${yrs} years`}.`
    const slot = player.draftOverall
    const slotLine = slot !== undefined ? `kids picked around ${slot} sign` : `a kid with his upside signs`
    lines.push(elcOpeningLine({ stance: state.elcStance ?? 'ready', key: `${player.id}-${state.year}`, last, askLine, slotLine }))
    return lines
  }
  const status = contractStatus(atDealStart(player))
  const intro =
    state.kind === 'resign'
      ? `"Good to sit down. My client likes it here — but ${status === 'RFA' ? 'restricted or not, ' : ''}he's earned a real contract."`
      : state.kind === 'extension'
        ? `"Talking extension a year out — smart. Cost certainty cuts both ways."`
        : faOpeningLine(`${player.id}-${state.year}`, ctx.month)
  lines.push(intro)
  lines.push(`"We're asking ${fmtM(state.ask.salary)} a year on ${state.ask.years} years${state.ask.clause !== 'none' ? `, with ${state.ask.clause === 'full' ? 'full no-move protection' : 'a modified no-trade'}` : ''}."`)
  if (agent.comparableFocus > 0.5 && ctx.comparables.length > 0) {
    const c = ctx.comparables[0]
    lines.push(`"Before you counter: ${c.name} makes ${fmtM(c.salary)}. We both know where my client sits next to him."`)
  }
  return lines
}
