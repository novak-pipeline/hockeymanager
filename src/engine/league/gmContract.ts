/**
 * The GM's own contract, his earnings, his legacy and the journeyman track
 * (docs/CONSEQUENCES.md, phase 2). Pure + deterministic + JSON-safe: the
 * career layer owns the state and calls in at the hire, the season review and
 * a dismissal; this module does the arithmetic.
 *
 * Money is in dollars. A real NHL GM earns roughly $1M to $5M a year; the
 * offer here scales with the club's market (its owner budget against the
 * league) and the GM's reputation, and reputation also decides how much he
 * can ask for at the table (salary, term, and three control clauses).
 */

/** Control clauses a GM can win in his contract. Read by the career layer:
 *  coachFinalSay → the owner never overrules a head-coach hire;
 *  budgetFloor   → the owner budget never drops below this share of its
 *                  base at the rollover (e.g. 0.95);
 *  noMeddling    → owner directives (and, later, meddling owners) stay out. */
export interface GMClauses {
  coachFinalSay: boolean
  budgetFloor: number | null
  noMeddling: boolean
}

export interface GMContract {
  teamId: string
  teamAbbr: string
  /** Base salary per season. */
  salary: number
  /** Seasons signed for. */
  years: number
  /** First season covered (the league year at signing). */
  signedYear: number
  /** Seasons still to be paid, counting the current one. */
  yearsLeft: number
  clauses: GMClauses
}

export type EarningKind = 'salary' | 'bonus' | 'payout'

export interface GMEarning {
  year: number
  teamId: string
  teamAbbr: string
  kind: EarningKind
  amount: number
  /** "Playoff bonus", "Two rounds won", "Severance, 2 years left". */
  note: string
}

/** The whole money + legacy ledger. Saved in CareerSnapshot.consequences. */
export interface GMMoneyState {
  contract: GMContract | null
  earnings: GMEarning[]
  /** Clubs whose roster he took over in the bottom five and later led to the
   *  playoffs (one per club). */
  turnarounds: string[]
  /** Clubs he posted a winning season with. */
  winningClubs: string[]
  /** Clubs he won the Cup with. */
  cupClubs: string[]
  /** Clubs he left mid-contract (resigned or poached) with the year. */
  walkedOut: Array<{ teamId: string; year: number }>
  /** League rank of the club's roster when he took over, by teamId (for turnarounds). */
  inheritedRank: Record<string, number>
  /** The board's new deal for him, on the table until the draft opens. Optional for saves. */
  extension?: GMExtensionOffer | null
  /** He turned the board's offer down and is working out the last year of his deal. */
  lastYear?: { teamId: string; year: number } | null
}

/** A new contract the board has put in front of its own GM. */
export interface GMExtensionOffer {
  teamId: string
  /** The league year of the review it came out of. */
  year: number
  /** early = a year still to run on his deal; final = the deal has run out. */
  kind: 'early' | 'final'
  salary: number
  years: number
  /** The clauses he has now; the offer carries them over. */
  clauses: GMClauses
  /** He gambled on his last year and lost: one year, take it or leave it. */
  proveIt?: boolean
  /** Times he has asked for something else. */
  asks: number
  /** The day it was made, and what it said before any bargaining. Absent on older saves. */
  on?: string
  first?: { salary: number; years: number }
  /** The owner's last answer. */
  reply?: string
}

/** The owner says no this many times, then the offer on the table is the offer. */
export const EXTENSION_ASKS = 3

export function emptyGMMoney(): GMMoneyState {
  return { contract: null, earnings: [], turnarounds: [], winningClubs: [], cupClubs: [], walkedOut: [], inheritedRank: {} }
}

/* ───────────────────────────── the offer ───────────────────────────── */

export interface OfferInput {
  /** 0–100 GM reputation. */
  reputation: number
  /** The club's owner budget rank among the league (1 = richest). */
  budgetRank: number
  teamsInLeague: number
  /** Legacy score (see legacyScore); a proven winner costs more. */
  legacy?: number
}

const SALARY_FLOOR = 900_000
const SALARY_SPAN = 3_600_000

/** What the owner opens at: market share × reputation, rounded to $50k. */
export function baseOffer(i: OfferInput): { salary: number; years: number } {
  const n = Math.max(2, i.teamsInLeague)
  const market = 1 - (Math.max(1, Math.min(n, i.budgetRank)) - 1) / (n - 1) // 1 = richest
  const rep = Math.max(0, Math.min(100, i.reputation)) / 100
  const legacy = Math.min(1, Math.max(0, (i.legacy ?? 0) / 200))
  const salary = SALARY_FLOOR + SALARY_SPAN * (0.45 * rep + 0.35 * market + 0.2 * legacy)
  const years = i.reputation >= 75 ? 4 : i.reputation >= 55 ? 3 : 2
  return { salary: round50k(salary), years }
}

function round50k(v: number): number {
  return Math.round(v / 50_000) * 50_000
}

/** Bonus schedule, scaled to the base salary so a rich club pays richer bonuses. */
export function bonusSchedule(salary: number): { playoffs: number; perRound: number; cup: number; exceeded: number } {
  const k = salary / 2_000_000
  return {
    playoffs: round50k(150_000 * k),
    perRound: round50k(100_000 * k),
    cup: round50k(500_000 * k),
    exceeded: round50k(200_000 * k),
  }
}

/* ───────────────────────────── negotiation ───────────────────────────── */

export interface ContractAsk {
  /** Salary as a multiple of the opening offer (0.8–1.5). */
  salaryMult: number
  years: number
  coachFinalSay: boolean
  budgetFloor: boolean
  noMeddling: boolean
}

export interface NegotiationResult {
  accepted: boolean
  /** Ask points used against what his name allows. */
  cost: number
  allowance: number
  /** The owner's line. */
  reply: string
  contract?: { salary: number; years: number; clauses: GMClauses }
}

/** How much a GM of this reputation can push: an unproven name gets the
 *  offer as written plus a little; a legend names his terms. */
export function askAllowance(reputation: number, legacy = 0): number {
  return Math.round(4 + Math.max(0, reputation - 35) * 0.22 + Math.min(6, legacy / 40))
}

/** Ask points: salary over the offer, term away from the owner's, clauses. */
export function askCost(ask: ContractAsk, offerYears: number): number {
  const salary = Math.max(0, (ask.salaryMult - 1) * 30) // +10% → 3 points
  const termGap = Math.abs(ask.years - offerYears) * 1.5
  return Math.round(salary + termGap + (ask.coachFinalSay ? 4 : 0) + (ask.budgetFloor ? 3 : 0) + (ask.noMeddling ? 5 : 0))
}

/** The owner's answer to an ask. Asking for less than the offer always works. */
export function negotiateContract(args: {
  offer: { salary: number; years: number }
  ask: ContractAsk
  reputation: number
  legacy?: number
  ownerName: string
  /** Clauses he already has: keeping one costs nothing, giving one back buys room. */
  held?: GMClauses
  /** Extra room: a man who has just won for this owner. */
  goodwill?: number
}): NegotiationResult {
  const { offer, ask } = args
  const mult = Math.max(0.8, Math.min(1.5, ask.salaryMult))
  const years = Math.max(1, Math.min(5, Math.round(ask.years)))
  const clean: ContractAsk = { ...ask, salaryMult: mult, years }
  const held = args.held
  const cost = askCost({
    ...clean,
    coachFinalSay: clean.coachFinalSay && !held?.coachFinalSay,
    budgetFloor: clean.budgetFloor && (held?.budgetFloor ?? null) === null,
    noMeddling: clean.noMeddling && !held?.noMeddling,
  }, offer.years) - (held
    ? (held.coachFinalSay && !clean.coachFinalSay ? 2 : 0) + (held.budgetFloor !== null && !clean.budgetFloor ? 1 : 0) + (held.noMeddling && !clean.noMeddling ? 2 : 0)
    : 0)
  const allowance = askAllowance(args.reputation, args.legacy ?? 0) + (args.goodwill ?? 0)
  const salary = round50k(offer.salary * mult)
  const clauses: GMClauses = {
    coachFinalSay: clean.coachFinalSay,
    budgetFloor: clean.budgetFloor ? 0.95 : null,
    noMeddling: clean.noMeddling,
  }
  if (cost <= allowance) {
    const money = `$${(salary / 1e6).toFixed(2).replace(/0$/, '')} million`
    const extras = [clauses.coachFinalSay ? 'the final say on the coach' : '', clauses.budgetFloor ? 'a budget floor' : '', clauses.noMeddling ? 'his word to stay out of hockey decisions' : '']
      .filter(Boolean)
    return {
      accepted: true, cost, allowance,
      reply: `${args.ownerName}: "${years} year${years === 1 ? '' : 's'} at ${money}${extras.length ? `, with ${extras.join(' and ')}` : ''}. Done."`,
      contract: { salary, years, clauses },
    }
  }
  const over = cost - allowance
  const reply = over >= 6
    ? `${args.ownerName}: "That's a contract for a man with a Cup ring. Come back with something I can sign."`
    : `${args.ownerName}: "We're close. Drop one of those asks, or the money, and we have a deal."`
  return { accepted: false, cost, allowance, reply }
}

/* ───────────────────────────── the season's money ───────────────────────────── */

export interface SeasonPayInput {
  year: number
  madePlayoffs: boolean
  roundsWon: number
  wonCup: boolean
  mandateExceeded: boolean
}

/** Pay the season: salary plus bonuses, then one year off the deal. Returns
 *  the lines added (for the GM Career screen and the season review). */
export function paySeason(m: GMMoneyState, s: SeasonPayInput): GMEarning[] {
  const c = m.contract
  if (!c || c.yearsLeft <= 0) return []
  const lines: GMEarning[] = []
  const add = (kind: EarningKind, amount: number, note: string): void => {
    if (amount <= 0) return
    const e = { year: s.year, teamId: c.teamId, teamAbbr: c.teamAbbr, kind, amount, note }
    m.earnings.push(e)
    lines.push(e)
  }
  add('salary', c.salary, `Salary, ${c.teamAbbr}`)
  const b = bonusSchedule(c.salary)
  if (s.madePlayoffs) add('bonus', b.playoffs, 'Playoff bonus')
  if (s.roundsWon > 0) add('bonus', b.perRound * s.roundsWon, `${s.roundsWon === 1 ? 'One round' : `${s.roundsWon} rounds`} won`)
  if (s.wonCup) add('bonus', b.cup, 'Championship bonus')
  if (s.mandateExceeded) add('bonus', b.exceeded, 'Mandate exceeded')
  c.yearsLeft -= 1
  return lines
}

/** Fired with years left: the owner pays the deal out. Leaving on your own
 *  (resigning, taking another job) forfeits it. Closes the contract. */
export function closeContract(m: GMMoneyState, year: number, reason: 'fired' | 'resigned' | 'moved' | 'expired'): GMEarning | null {
  const c = m.contract
  m.extension = null
  m.lastYear = null
  if (!c) return null
  m.contract = null
  if (reason !== 'fired' || c.yearsLeft <= 0) {
    if ((reason === 'resigned' || reason === 'moved') && c.yearsLeft > 0) m.walkedOut.push({ teamId: c.teamId, year })
    return null
  }
  const e: GMEarning = {
    year, teamId: c.teamId, teamAbbr: c.teamAbbr, kind: 'payout',
    amount: c.salary * c.yearsLeft,
    note: `Severance, ${c.yearsLeft} year${c.yearsLeft === 1 ? '' : 's'} left`,
  }
  m.earnings.push(e)
  return e
}

/** What the board puts in front of its own GM, read off the season just played.
 *  `gambled` = he turned down a deal a year ago and worked out his last year. */
export function extensionTerms(a: {
  base: { salary: number; years: number }
  current: number
  verdict: string
  wonCup: boolean
  gambled: boolean
}): { salary: number; years: number; proveIt: boolean } {
  const bad = a.verdict === 'missed' || a.verdict === 'failed'
  if (a.gambled && bad) return { salary: round50k(Math.min(a.current, Math.max(a.base.salary, a.current * 0.8))), years: 1, proveIt: true }
  if (bad) return { salary: round50k(Math.max(a.base.salary, a.current * 0.9)), years: a.verdict === 'failed' ? 1 : Math.min(2, a.base.years), proveIt: false }
  const raise = (a.wonCup ? 1.15 : a.verdict === 'exceeded' ? 1.08 : 1) * (a.gambled ? 1.1 : 1)
  return { salary: round50k(Math.max(a.base.salary, a.current) * raise), years: Math.min(5, a.base.years + (a.wonCup ? 1 : 0)), proveIt: false }
}

/** Sign the GM's new deal with his own club: it runs from next season and replaces what was left. */
export function signExtension(m: GMMoneyState, year: number, deal: { salary: number; years: number; clauses: GMClauses }): void {
  const c = m.contract
  if (!c) return
  c.salary = deal.salary
  c.years = deal.years
  c.yearsLeft = deal.years
  c.signedYear = year
  c.clauses = { ...deal.clauses }
  m.extension = null
  m.lastYear = null
}

export function totalEarnings(m: GMMoneyState): number {
  return m.earnings.reduce((s, e) => s + e.amount, 0)
}

/** Per-stint money: salary, bonus and payout totals per club stint. */
export function earningsByClub(m: GMMoneyState): Array<{ teamId: string; teamAbbr: string; salary: number; bonus: number; payout: number }> {
  const out: Array<{ teamId: string; teamAbbr: string; salary: number; bonus: number; payout: number }> = []
  for (const e of m.earnings) {
    let row = out[out.length - 1]
    if (!row || row.teamId !== e.teamId) {
      row = { teamId: e.teamId, teamAbbr: e.teamAbbr, salary: 0, bonus: 0, payout: 0 }
      out.push(row)
    }
    row[e.kind] += e.amount
  }
  return out
}

/* ───────────────────────────── legacy ───────────────────────────── */

export interface LegacyInput {
  cupWins: number
  /** Seasons that reached at least the conference final. */
  deepRuns: number
  playoffApps: number
  seasons: number
  turnarounds: number
  /** Draft classes judged sharper than the public board. */
  draftWins: number
  /** Rebuilds sanctioned by a board that ended in the playoffs within 3 years. */
  rebuildsDone: number
}

/** One number for a career: titles, runs, turnarounds and the draft. */
export function legacyScore(i: LegacyInput): number {
  return Math.round(
    i.cupWins * 30 + i.deepRuns * 8 + i.playoffApps * 3 + i.turnarounds * 15 + i.rebuildsDone * 10 + i.draftWins * 4 + i.seasons,
  )
}

export function legacyLabel(score: number): string {
  if (score >= 220) return 'Hall of Fame résumé'
  if (score >= 140) return 'A name the league knows'
  if (score >= 80) return 'Proven builder'
  if (score >= 35) return 'Making a name'
  return 'Just getting started'
}

/* ───────────────────────────── journeyman track ───────────────────────────── */

export interface JourneymanTier {
  id: string
  label: string
  done: boolean
  progress: string
}

/** The journeyman track: clubs managed, clubs turned around, clubs won with. */
export function journeymanTrack(args: { clubsManaged: number; turnarounds: number; winningClubs: number; cupClubs: number }): JourneymanTier[] {
  const tiers: Array<[string, string, number, number]> = [
    ['clubs-2', 'Managed 2 clubs', args.clubsManaged, 2],
    ['clubs-3', 'Managed 3 clubs', args.clubsManaged, 3],
    ['clubs-5', 'Managed 5 clubs', args.clubsManaged, 5],
    ['turn-1', 'Turned a club around', args.turnarounds, 1],
    ['turn-2', 'Turned 2 clubs around', args.turnarounds, 2],
    ['turn-3', 'Turned 3 clubs around', args.turnarounds, 3],
    ['win-2', 'Winning seasons with 2 clubs', args.winningClubs, 2],
    ['win-3', 'Winning seasons with 3 clubs', args.winningClubs, 3],
    ['cup-2', 'Cups with 2 clubs', args.cupClubs, 2],
  ]
  return tiers.map(([id, label, have, need]) => ({ id, label, done: have >= need, progress: `${Math.min(have, need)}/${need}` }))
}

/** Fold a finished season into the journeyman tallies. */
export function noteSeasonForTrack(m: GMMoneyState, s: { teamId: string; wins: number; losses: number; madePlayoffs: boolean; wonCup: boolean; teamsInLeague: number }): { turnaround: boolean } {
  if (s.wins > s.losses && !m.winningClubs.includes(s.teamId)) m.winningClubs.push(s.teamId)
  if (s.wonCup && !m.cupClubs.includes(s.teamId)) m.cupClubs.push(s.teamId)
  const inherited = m.inheritedRank[s.teamId]
  if (s.madePlayoffs && inherited !== undefined && inherited > s.teamsInLeague - 5 && !m.turnarounds.includes(s.teamId)) {
    m.turnarounds.push(s.teamId)
    return { turnaround: true }
  }
  return { turnaround: false }
}

/* ───────────────────────────── approaches ───────────────────────────── */

export interface GMApproach {
  teamId: string
  teamName: string
  teamAbbr: string
  projectedRank: number
  salary: number
  years: number
  /** Last league day/stage the offer stands: it lapses when the draft opens. */
  year: number
}

/**
 * Which open seats come calling for an employed GM after a season. Only a GM
 * with a real name gets calls (reputation 60+, or 50+ with a fresh playoff
 * run); the best name gets up to two. Deterministic given its inputs.
 */
export function approachesFor(args: {
  reputation: number
  madePlayoffs: boolean
  legacy: number
  vacancies: Array<{ teamId: string; teamName: string; teamAbbr: string; projectedRank: number; budgetRank: number }>
  teamsInLeague: number
  year: number
  /** His deal is running out and he has not signed: he is easier to call. */
  expiring?: boolean
}): GMApproach[] {
  const { reputation: rep } = args
  const ease = args.expiring ? 10 : 0
  const hot = rep >= 60 - ease || (rep >= 50 - ease && args.madePlayoffs)
  if (!hot || args.vacancies.length === 0) return []
  const max = (rep >= 75 ? 2 : 1) + (args.expiring ? 1 : 0)
  return [...args.vacancies]
    .sort((a, b) => a.projectedRank - b.projectedRank)
    // An elite club wants an elite name; a rebuilding one takes the hot one.
    .filter((v) => v.projectedRank > Math.ceil(args.teamsInLeague * 0.33) || rep >= 70)
    .slice(0, max)
    .map((v) => {
      const o = baseOffer({ reputation: rep, budgetRank: v.budgetRank, teamsInLeague: args.teamsInLeague, legacy: args.legacy })
      // A club poaching a man under contract pays a premium to do it.
      return { teamId: v.teamId, teamName: v.teamName, teamAbbr: v.teamAbbr, projectedRank: v.projectedRank, salary: round50k(o.salary * 1.15), years: o.years, year: args.year }
    })
}

/** Reputation after leaving: walking out mid-deal costs a little; leaving
 *  after a good run raises your market. */
export function departureReputation(rep: number, args: { midContract: boolean; recentSuccess: boolean }): number {
  let d = 0
  if (args.midContract) d -= 3
  if (args.recentSuccess) d += 4
  return Math.max(0, Math.min(100, rep + d))
}
