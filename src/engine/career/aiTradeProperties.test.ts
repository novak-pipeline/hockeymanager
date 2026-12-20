/**
 * Every AI-to-AI trade the league makes is held to the realism rules the GM's
 * own trades are (tradeProperties.test.ts): junk never buys a core piece, the
 * man has a job where he lands, the money fits, and neither front office is
 * robbed. Checked on the deals as they close, over whole seasons and summers,
 * because the market acting on needs and surpluses more often (2026-12-07) is
 * only an improvement if what it produces is still a deal a real GM would make.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { DraftPick, Player, Team } from '@domain'
import {
  HEADLINE_MIN_VALUE, MIN_SHOP_VALUE, clubRoleOf, isRental, evaluateProposal, isQualityPick, pickValue, playerValue, rosterCapUsed,
  type AiAiTradeResult,
} from '@engine/league/trades'
import { personaPhilosophy } from '@engine/league/gmPersona'
import { Rng } from '@engine/shared/rng'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Seen { shape: string; summary: string; problems: string[] }

function watch(seed: number, teamIdx: number, steps: number): Seen[] {
  const data = generateLeague({ seed })
  const career = new Career(data, seed, data.league.teams[teamIdx]!)
  const c = career as any
  c.trainingCamp = null
  c.boardMeetingYear = null
  const seen: Seen[] = []
  const movedOn = new Map<string, string>() // player id → ISO date he last moved
  const execute = c.executeAiAiDeal.bind(c)
  c.executeAiAiDeal = (deal: AiAiTradeResult & { shape?: string }, day: number, hint?: string): void => {
    const players: Map<string, Player> = c.data.players
    const seller: Team = c.data.teams.get(deal.sellerTeamId)
    const buyer: Team = c.data.teams.get(deal.buyerTeamId)
    const out = deal.playerIds.map((id) => players.get(id as string)!)
    const back = (deal.buyerPlayerIds ?? []).map((id) => players.get(id as string)!)
    const kids = deal.prospectIds.map((id) => players.get(id as string)!)
    const picksBack: DraftPick[] = deal.picks
    const picksOut: DraftPick[] = deal.sellerPicks ?? []
    const problems: string[] = []
    const year: number = c.year
    const pv = (pk: DraftPick): number => pickValue(pk, { year })

    // Nobody moves who could not: a clause, or an injury.
    for (const p of [...out, ...back]) {
      if (p.contract.noTradeClause) problems.push(`${p.name} has a no-trade clause`)
    }
    // Both rosters hold the men they are sending.
    for (const p of out) if (!seller.roster.includes(p.id)) problems.push(`${p.name} is not on the seller's roster`)
    for (const p of back) if (!buyer.roster.includes(p.id)) problems.push(`${p.name} is not on the buyer's roster`)

    if (deal.shape !== 'pickSwap' && deal.shape !== 'capDump') {
      // JUNK NEVER BUYS A CORE PIECE: a key or core man of real value goes only
      // for quality (a pick in the first two rounds, a prospect worth a call,
      // or a man with a lineup job where he lands).
      for (const p of out) {
        const role = clubRoleOf(p, seller, players as any)
        if ((role === 'key' || role === 'core') && playerValue(p) >= HEADLINE_MIN_VALUE) {
          const quality = picksBack.some(isQualityPick) || kids.some((k) => playerValue(k) >= MIN_SHOP_VALUE) ||
            back.some((b) => ['key', 'core', 'regular'].includes(clubRoleOf(b, seller, players as any, { arriving: true, leaving: out })))
          if (!quality) problems.push(`${p.name} (${role}) went for no quality`)
        }
      }
      // HE HAS A JOB WHERE HE LANDS: nobody trades for a body they will not dress.
      for (const p of out) {
        const role = clubRoleOf(p, buyer, players as any, { arriving: true, leaving: back })
        if (role === 'fringe') problems.push(`${p.name} has no job on the buyer's roster`)
      }
      // NEITHER SIDE IS ROBBED on the market's own numbers.
      const outV = out.reduce((s, p) => s + Math.max(0, playerValue(p)), 0) + picksOut.reduce((s, pk) => s + pv(pk), 0)
      const backV = back.reduce((s, p) => s + Math.max(0, playerValue(p)), 0) + kids.reduce((s, p) => s + Math.max(0, playerValue(p)), 0) + picksBack.reduce((s, pk) => s + pv(pk), 0)
      if (outV >= MIN_SHOP_VALUE && (backV < outV * 0.35 || backV > outV * 2.6)) problems.push(`lopsided: ${outV.toFixed(1)} out for ${backV.toFixed(1)} back`)
    }
    // THE MONEY FITS on both books once the deal is done.
    const capAfter = (t: Team, gone: Player[], come: Player[], retainedIn = 0): number =>
      rosterCapUsed(t, players as any) - gone.reduce((s, p) => s + p.contract.salary, 0) + come.reduce((s, p) => s + p.contract.salary, 0) - retainedIn
    const buyerAfter = capAfter(buyer, back, out, deal.retainedAmount ?? 0)
    const moneyIn = out.reduce((s, p) => s + p.contract.salary, 0) - (deal.retainedAmount ?? 0)
    const moneyOut = back.reduce((s, p) => s + p.contract.salary, 0)
    if (buyerAfter > buyer.finances.salaryCap + 1 && moneyIn > moneyOut) problems.push(`buyer over the cap by ${Math.round(buyerAfter - buyer.finances.salaryCap)}`)
    const sellerAfter = capAfter(seller, out, back) + (deal.retainedAmount ?? 0)
    if (sellerAfter > seller.finances.salaryCap + 1 && moneyOut > moneyIn) problems.push(`seller over the cap by ${Math.round(sellerAfter - seller.finances.salaryCap)}`)

    // THE SAME JUDGE THE GM FACES still stops on a hard rule for neither club:
    // a clause, a gutted position, a cornerstone going for a package. (Talks
    // open days before they close, so the price is not re-argued here; the
    // rules no price changes are. A cap dump is paid for, not bought, and is
    // judged on its own terms above.)
    if (deal.shape !== 'pickSwap' && deal.shape !== 'capDump') {
      const ranks = c.strengthRanks()
      const rules = (team: Team, give: { players: Player[]; picks: DraftPick[] }, receive: { players: Player[]; picks: DraftPick[] }): string => {
        const posture = c.livePostureFor(team.id, ranks).posture
        const farm = new Set(kids.map((k) => k.id as string))
        return evaluateProposal({
          give, receive, partnerTeam: team, partnerPlayers: players as any, rng: new Rng(1), mood: 0, year,
          philosophy: personaPhilosophy(c.gmPersonaFor(team.id), posture), context: { posture, deadlineProximity: 0.5 },
          nonRosterIds: farm, betweenClubs: true,
        }).code ?? 'accept'
      }
      const forBuyer = rules(buyer, { players: out, picks: picksOut }, { players: [...back, ...kids], picks: picksBack })
      const forSeller = rules(seller, { players: [...back, ...kids], picks: picksBack }, { players: out, picks: picksOut })
      const HARD = new Set(['noTrade', 'rosterShort', 'cornerstone'])
      if (HARD.has(forBuyer)) problems.push(`the buyer's own rule says no: ${forBuyer}`)
      if (HARD.has(forSeller)) problems.push(`the seller's own rule says no: ${forSeller}`)
    }
    // "RENTAL" MEANS RENTAL: the label and the "for the run" line only for a
    // man whose deal ends this season and who can walk in July.
    const rationale = (deal as { rationale?: { buyer: string; seller: string } }).rationale
    if (deal.shape === 'rental' || rationale?.buyer.includes('for the run') || rationale?.seller.includes('expiring veteran')) {
      for (const p of out) if (!(p.contract.yearsRemaining <= 1 && isRental(p))) problems.push(`${p.name} (${p.contract.yearsRemaining}y) called a rental`)
    }
    // A CONTENDER KEEPS ITS CORE IN-SEASON: no key or core man leaves a club
    // chasing a Cup for futures between opening night and the deadline (the
    // 2026-12-20 audit's contending BUF selling its starting goalie for picks).
    if (deal.shape !== 'hockey' && deal.shape !== 'pickSwap' && c.phase === 'regularSeason') {
      const posture = c.livePostureFor(seller.id, c.strengthRanks()).posture
      if (posture === 'contend') {
        for (const p of out) {
          const role = clubRoleOf(p, seller, players as any)
          if (role === 'key' || role === 'core') problems.push(`contending ${seller.abbreviation} sold ${p.name} (${role}) in-season`)
        }
      }
    }
    // NOBODY IS FLIPPED: a man a club just acquired is not moved again within
    // a month (bug hunt 2026-12-13: one winger changed clubs three times in
    // three days, twice on one of them).
    const today: string = c.beatDateISO(c.currentDay)
    for (const p of [...out, ...back, ...kids]) {
      const last = movedOn.get(p.id as string)
      if (last && Date.parse(`${today}T12:00:00Z`) - Date.parse(`${last}T12:00:00Z`) < 30 * 86_400_000) {
        problems.push(`${p.name} moved again on ${today}, ${last} was his last trade`)
      }
      movedOn.set(p.id as string, today)
    }
    seen.push({ shape: deal.shape ?? '?', summary: deal.summary, problems })
    execute(deal, day, hint)
  }
  for (let i = 0; i < steps; i++) {
    const d = career.getDashboard()
    if (d.captainsPending) career.nameCaptainByCoach()
    const gate = career.counterOfferGate()
    if (gate) career.rejectTrade(gate.offerId)
    if (career.draftPending()) career.autoDraft()
    if (d.julyFirstPrompt?.length) career.answerJulyFirstPrompt()
    try { career.step() } catch { try { career.signEmergencyCover(); career.step() } catch { break } }
    if (career.getDashboard().phase === 'regularSeason' && career.getDashboard().day > 20 && i > 420) break
  }
  return seen
}

describe('AI-to-AI trades are deals a real GM would make', () => {
  it('over a season and a summer, every deal that closes keeps the realism rules', () => {
    const all: Seen[] = []
    for (const [seed, idx] of [[7401, 2], [7402, 9]] as const) all.push(...watch(seed, idx, 520))
    const shapes: Record<string, number> = {}
    for (const s of all) shapes[s.shape] = (shapes[s.shape] ?? 0) + 1
    // A real sample, of more than one kind.
    expect(all.length).toBeGreaterThan(40)
    expect(Object.keys(shapes).length).toBeGreaterThanOrEqual(3)
    const bad = all.filter((s) => s.problems.length > 0)
    expect(bad.map((s) => `${s.shape}: ${s.summary} => ${s.problems.join('; ')}`)).toEqual([])
  }, 900_000)
})
