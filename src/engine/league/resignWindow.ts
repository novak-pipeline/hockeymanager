/**
 * The re-signing window — offers answered over DAYS, not on the spot.
 *
 * Playtest 2026-07-31 (docs/PLAYTEST-2026-07-31.md §B): re-signing was one
 * screen with instant accepts. A real June window is a queue: you table terms,
 * the camp takes them away, and a day or three later you get an answer — yes,
 * a counter with a number in it, or a flat no with your patience burned. This
 * module is the pure decision layer for that queue; the career layer owns the
 * clock, the persistence and the actual signing, exactly the way it already
 * does for FA standing offers (#167), offer sheets (#183) and trades (#184).
 *
 * It deliberately reuses the negotiation vocabulary (agent persona, priority
 * weights, offer value) rather than inventing a second personality model — a
 * player is the same man across the table as he is on the phone. The one thing
 * it adds is COUNTERS: the camp doesn't just say no, it names the smallest
 * terms it would say yes to, priced through termPriceMultiplier so extra years
 * arrive with a bill attached.
 *
 * Pure and JSON-safe; determinism flows through the caller's seeded Rng.
 */
import type { Player } from '@domain'
import type { Rng } from '@engine/shared/rng'
import { qualifyingOffer, termPriceMultiplier } from './contracts'
import { acceptThreshold, agentFor, offerValue, priorityWeights, walkAwayRatio, type ContractOffer } from './negotiation'

/** How many Continue presses the June window lasts before July 1 arrives. */
export const RESIGN_WINDOW_DAYS = 4

/** Development camp's beats (arrival, scrimmage, final reads), run before the window opens. */
export const DEV_CAMP_BEATS = 3

/**
 * Work queue J (Max 2026-12-21): the re-signing window's day, counted ONCE.
 * The Continue label, the stage chip, the decisions header, the panel title and
 * the "July 1 arrives after N presses" line all read this, so they cannot
 * disagree. `resignDay` 0..3 are June 27..30 (shown as day 1..4 of 4);
 * `resignDay` 4 is July 1, the window's last day, and the next press opens the
 * market. While development camp runs (it comes BEFORE the window), the window
 * has not opened: `campDay` is the camp beat on show (1..3) and its remaining
 * presses are added to the count to July 1.
 */
export interface ResignWindowClock {
  /** Camp is on and the window has not opened yet. */
  camp: boolean
  /** The camp beat on show (1..3) while `camp`. */
  campDay: number | null
  /** The window day on show, 1-based (1..total); total+1 is July 1. */
  day: number
  total: number
  /** Today in words, e.g. "window day 1 of 4", "last day, July 1". */
  todayLabel: string
  /** Presses of Continue until July 1 arrives (camp presses included). */
  pressesToJulyFirst: number
  /** The beat the NEXT press lands on, for the Continue button. */
  nextLabel: string
}

export function resignWindowClock(resignDay: number, campDay: number | null = null): ResignWindowClock {
  const total = RESIGN_WINDOW_DAYS
  const r = Math.max(0, Math.min(total, Math.floor(resignDay)))
  if (campDay !== null && r === 0) {
    const d = Math.max(1, Math.min(DEV_CAMP_BEATS, Math.floor(campDay)))
    return {
      camp: true,
      campDay: d,
      day: 0,
      total,
      todayLabel: `development camp, day ${d} of ${DEV_CAMP_BEATS}. The re-signing window opens when camp ends`,
      // From camp day d: (3 - d) more camp beats, one press to close camp onto window day 1, then the window.
      pressesToJulyFirst: DEV_CAMP_BEATS - d + 1 + total,
      nextLabel: d === 1 ? 'Continue — development camp scrimmage'
        : d === 2 ? 'Continue — development camp, final reads'
        : 'Continue — re-signing window, day 1',
    }
  }
  return {
    camp: false,
    campDay: null,
    day: r + 1,
    total,
    todayLabel: r >= total ? 'last day, July 1' : `window day ${r + 1} of ${total}`,
    pressesToJulyFirst: total - r,
    nextLabel: r < total - 1 ? `Continue — re-signing window, day ${r + 2}`
      : r === total - 1 ? 'Continue — re-signing window, last day'
      : 'Continue — open free agency',
  }
}

/** What the camp did with an offer that was left on their desk. */
export type ResignVerdict = 'accept' | 'counter' | 'refuse' | 'walk'

export interface ResignResponse {
  verdict: ResignVerdict
  /** Named terms the camp WOULD sign — present on 'counter'. */
  counter?: { salary: number; years: number }
  /** The camp's answer, in their words. Always at least one line. */
  lines: string[]
  patienceAfter: number
}

const fmtM = (n: number): string => `$${(n / 1e6).toFixed(2)}M`
const to25k = (n: number): number => Math.round(n / 25_000) * 25_000

/**
 * The smallest deal this camp would actually sign, given what you just offered.
 * It keeps YOUR term (you asked for those years — that's the club's call) and
 * prices them honestly, then meets you part-way on the dollars if the agent is
 * a dealmaker. This is the number the counter names.
 */
export function counterTerms(
  player: Player,
  offer: { salary: number; years: number },
  ask: { salary: number; years: number },
): { salary: number; years: number } {
  const priced = ask.salary * termPriceMultiplier(player, ask.years, offer.years)
  // The camp names its real price for that term: its floor under the ask
  // (walkAwayRatio, the same floor the negotiation room stops at), never below
  // what you already put up. Until 2026-12-20 the counter was the ask less a
  // sliver, the same number however often the GM came back, so the window
  // never negotiated and the room under-cut it (docs/CONTRACTS-AUDIT.md).
  const floor = priced * walkAwayRatio(player)
  return { salary: Math.max(offer.salary, to25k(floor)), years: offer.years }
}

/**
 * Run one tabled offer to its answer. `patience` is the camp's remaining
 * appetite for this negotiation (0–100); every refused offer burns it, and a
 * camp out of patience walks to the open market.
 */
export function evaluateResignOffer(args: {
  player: Player
  offer: { salary: number; years: number }
  ask: { salary: number; years: number }
  patience: number
  rng: Rng
  /** False when the club never tendered him a qualifying offer — an RFA who
   *  knows he is about to be unrestricted negotiates from strength. */
  qualified?: boolean
}): ResignResponse {
  const { player, offer, ask, patience, rng, qualified = true } = args
  const agent = agentFor(player)
  const full: ContractOffer = { ...offer, signingBonusPct: 0, clause: 'none', twoWay: false }
  const fullAsk: ContractOffer = { ...ask, signingBonusPct: 0, clause: 'none', twoWay: false }
  // An unqualified RFA is a UFA in waiting; he prices himself accordingly.
  const value = offerValue(player, full, fullAsk) * (qualified ? 1 : 0.94)
  const threshold = acceptThreshold(player, 'resign', rng)

  // Meeting the number his camp would counter with is a yes: a counter is a
  // price, and tabling it gets the deal (qualified men only; an unqualified
  // RFA has the open market a few days off).
  const meetsCounter = qualified && offer.salary >= counterTerms(player, offer, ask).salary && offer.years >= 1
  if (value >= threshold || (meetsCounter && value >= 0.85)) {
    return {
      verdict: 'accept',
      lines: [
        agent.combative > 0.6
          ? `"He'll sign it. ${fmtM(offer.salary)} over ${offer.years} — send the paper."`
          : `"We talked it over. ${fmtM(offer.salary)} over ${offer.years} years works for both sides — he's staying."`,
      ],
      patienceAfter: patience,
    }
  }

  // A serious-but-short offer earns a counter with a real number on it.
  if (value >= 0.85) {
    const counter = counterTerms(player, offer, ask)
    const burn = Math.max(3, Math.round(6 + agent.combative * 6 - agent.patient * 4))
    const lines: string[] = [
      `"Not at that number. Here's where he signs: ${fmtM(counter.salary)} over ${counter.years} years."`,
    ]
    if (offer.years > ask.years) {
      lines.push(
        `"And understand what you're asking — ${offer.years - ask.years} year${offer.years - ask.years > 1 ? 's' : ''} past what we wanted. ` +
        `Those years are yours to buy, not his to give away."`
      )
    } else if (offer.years < ask.years) {
      lines.push(`"He asked for ${ask.years} years for a reason. If you want it shorter, that's fine — but it isn't cheaper for you."`)
    }
    return { verdict: 'counter', counter, lines, patienceAfter: Math.max(1, patience - burn) }
  }

  // A lowball. Burn real patience; an empty camp leaves for the market.
  const burn = Math.max(8, Math.round(24 + agent.combative * 16 - agent.patient * 10 + rng.float(0, 8)))
  const after = Math.max(0, patience - burn)
  if (after <= 0) {
    return {
      verdict: 'walk',
      lines: [
        `"We're done. He'll take his chances on July 1 — and he'll remember who made him."`,
      ],
      patienceAfter: 0,
    }
  }
  return {
    verdict: 'refuse',
    lines: [
      value < 0.72
        ? `"${fmtM(offer.salary)}? That's not an offer, that's a message. He heard it."`
        : `"No. We're at ${fmtM(ask.salary)} on ${ask.years} years and we haven't moved."`,
    ],
    patienceAfter: after,
  }
}

/**
 * Does he simply take the qualifying offer? A QO is a one-year deal at a number
 * the CBA sets, so a depth player near his market value pockets it and a player
 * worth far more turns it down and keeps negotiating (or files). Deterministic
 * through the caller's Rng.
 */
export function acceptsQualifyingOffer(player: Player, ask: { salary: number }, rng: Rng, moneyWeight = priorityWeights(player).money): boolean {
  const qo = qualifyingOffer(player)
  const generosity = qo / Math.max(1, ask.salary)
  // At/above his ask it's free money; well below it he's insulted by it. The
  // money-motivated hold out longer than the security-motivated.
  let p = (generosity - 0.72) * 2.1 - (moneyWeight - 0.3) * 0.6
  p = Math.max(0.02, Math.min(0.95, p))
  return rng.chance(p)
}
