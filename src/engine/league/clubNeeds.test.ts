/**
 * What a club needs (clubNeeds.ts): the derivation, and the link that makes a
 * stated need TRUE: the club pays more for the man who answers it, the AI
 * market reads the same list, and the list is what the trade evaluation uses.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { generateLeague, type LeagueData } from '@data/generate'
import type { DraftPick, Player, PlayerId, Team } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { Rng } from '@engine/shared/rng'
import { DEFAULT_SALARY_CAP } from '@data/generate'
import { SALARY_SCALE_BASE_CAP } from '@data/leagueRules'
import { setCeiling, setWageIndex } from './economy'
import { clubNeeds, needFitMultiplier, needMetBy, MAX_NEEDS, NEED_FIT_BONUS, urgencyWord, type ClubNeed, type NeedPosture, YOUNG_NEED_MAX_AGE } from './clubNeeds'
import {
  arrivalValue, clubDepthOf, clubPickValue, evaluateProposal, judgePackages, lensNeeds, pickValue, playerValue, rosterCapUsed,
  type ClubLens, type TeamPhilosophy,
} from './trades'
import { marketNeeds, type MarketClub } from './aiMarket'
import { buildGmPersona, personaPhilosophy } from './gmPersona'
import { agmNeedsLine, agmNeedsPool } from './tradeRead'

// The league's contracts are priced at its opening ceiling; a Career installs the matching wage index, so do the same.
beforeAll(() => { setWageIndex(DEFAULT_SALARY_CAP / SALARY_SCALE_BASE_CAP); setCeiling(DEFAULT_SALARY_CAP) })
afterAll(() => { setWageIndex(1); setCeiling(0) })

const POSTURES: NeedPosture[] = ['contend', 'retool', 'rebuild']
const PHIL: Record<NeedPosture, TeamPhilosophy[]> = {
  contend: ['WinNow', 'Balanced'], retool: ['FavorYoung', 'Balanced'], rebuild: ['RebuildDraft', 'RebuildProspects'],
}

function lensFor(team: Team, players: Map<PlayerId, Player>, posture: NeedPosture, philosophy: TeamPhilosophy, prox = 0.5): ClubLens {
  const lens: ClubLens = {
    philosophy, posture, depth: clubDepthOf(team, players),
    capSpace: team.finances.salaryCap - rosterCapUsed(team, players), deadlineProximity: prox,
  }
  lens.needs = lensNeeds(team, players, lens)
  return lens
}
const clubsOf = (d: LeagueData): Team[] => d.league.teams.map((id) => d.teams.get(id)!)
const rosterOf = (t: Team, d: LeagueData): Player[] => t.roster.map((id) => d.players.get(id)!).filter(Boolean)

describe('what a club needs', () => {
  it('every club in every stance has at least one concrete line, most pressing first, in plain words', () => {
    for (const seed of [3, 11, 2029]) {
      const d = generateLeague({ seed })
      for (const team of clubsOf(d)) {
        for (const posture of POSTURES) {
          for (const philosophy of PHIL[posture]) {
            for (const capSpace of [8_000_000, 200_000, -1_500_000]) {
              const { needs } = clubNeeds(team, d.players, { posture, philosophy, capSpace, deadlineProximity: 0.7 })
              expect(needs.length).toBeGreaterThanOrEqual(1)
              expect(needs.length).toBeLessThanOrEqual(MAX_NEEDS)
              // A spot on the ice is always named: "none identified" cannot happen.
              expect(needs.some((n) => n.kind === 'player') || needs.length === MAX_NEEDS).toBe(true)
              for (let i = 1; i < needs.length; i++) expect(needs[i - 1]!.urgency).toBeGreaterThanOrEqual(needs[i]!.urgency)
              expect(new Set(needs.map((n) => n.key)).size).toBe(needs.length)
              for (const n of needs) {
                expect(n.label).toMatch(/^(an? [a-z]|draft picks|young players and prospects|cap room)/)
                expect(n.why.length).toBeGreaterThan(3)
                expect(`${n.label} ${n.why}`).not.toMatch(/undefined|NaN|null|\{|[Nn]one identified/)
                // Never a rating: the only figure a reason may carry is the cap line.
                expect(n.why.replace('$1 million', '')).not.toMatch(/\d/)
                expect(n.urgency).toBeGreaterThanOrEqual(0)
                expect(n.urgency).toBeLessThanOrEqual(1)
                expect(['pressing', 'real', 'mild']).toContain(urgencyWord(n.urgency))
              }
            }
          }
        }
      }
    }
  })

  it('reads the depth chart: a missing centre, a lopsided blue line, a lone goalie, an injury', () => {
    const d = generateLeague({ seed: 5 })
    const team = clubsOf(d)[2]!
    const men = rosterOf(team, d)
    const by = (pos: string): Player[] => men.filter((p) => p.position === pos).sort((a, b) => ratedOverall(b) - ratedOverall(a))
    const ctx = { posture: 'contend' as const, philosophy: 'WinNow' as const, capSpace: 5_000_000 }

    // Take the two best centres away: a top-six centre is the pressing need.
    const centres = by('C')
    const noC = clubNeeds(team, d.players, { ...ctx, leaving: centres.slice(0, 2) }).needs
    expect(noC[0]!.key).toBe('C:top')
    expect(noC[0]!.label).toBe('a top-six centre')
    expect(urgencyWord(noC[0]!.urgency)).not.toBe('mild')

    // Every defenceman a left shot: the need on the blue line is a right shot.
    const dmen = by('D')
    const hands = dmen.map((p) => p.handedness)
    dmen.forEach((p) => { p.handedness = 'L' })
    const lop = clubNeeds(team, d.players, { ...ctx, leaving: dmen.slice(1, 3) }).needs.find((n) => n.spot === 'RD')
    expect(lop).toBeDefined()
    expect(lop!.label).toMatch(/^a right-shot .* defenceman$/)
    dmen.forEach((p, i) => { p.handedness = hands[i]! })

    // One goalie left: a goalie is a need, and the reason says how many there are.
    const goalies = by('G')
    const oneG = clubNeeds(team, d.players, { ...ctx, leaving: goalies.slice(1) }).needs.find((n) => n.spot === 'G')
    expect(oneG).toBeDefined()
    expect(oneG!.label).toBe('a backup goalie')
    expect(oneG!.why).toBe('one healthy goalie')

    // The first-line centre is hurt: the centre need rises and names him.
    const before = clubNeeds(team, d.players, ctx).needs.find((n) => n.spot === 'C')?.urgency ?? 0
    const top = centres[0]!
    top.injuryStatus = { type: 'lower-body', gamesRemaining: 20 } as unknown as Player['injuryStatus']
    const hurt = clubNeeds(team, d.players, ctx).needs.find((n) => n.spot === 'C')
    // A week out is three or four games: he still counts.
    top.injuryStatus = { type: 'lower-body', gamesRemaining: 8 } as unknown as Player['injuryStatus']
    const week = clubNeeds(team, d.players, ctx).needs.find((n) => n.spot === 'C')?.urgency ?? 0
    top.injuryStatus = null
    expect(hurt).toBeDefined()
    expect(week).toBe(before)
    expect(hurt!.urgency).toBeGreaterThan(before)
    expect(hurt!.why).toContain(top.name)
  })

  it('reads the stance: a contender shops for now, a rebuilder for picks and young men, a capped club for room', () => {
    const d = generateLeague({ seed: 9 })
    for (const team of clubsOf(d)) {
      const contend = clubNeeds(team, d.players, { posture: 'contend', philosophy: 'WinNow', capSpace: 6e6 }).needs
      expect(contend.every((n) => n.kind === 'player')).toBe(true)
      expect(contend.every((n) => n.maxAge === undefined)).toBe(true)

      const draft = clubNeeds(team, d.players, { posture: 'rebuild', philosophy: 'RebuildDraft', capSpace: 6e6 }).needs
      expect(draft[0]!.key).toBe('picks')
      for (const n of draft.filter((x) => x.kind === 'player')) { expect(n.label).toMatch(/^a young /); expect(n.maxAge).toBe(YOUNG_NEED_MAX_AGE) }

      const kids = clubNeeds(team, d.players, { posture: 'rebuild', philosophy: 'RebuildProspects', capSpace: 6e6 }).needs
      expect(kids[0]!.key).toBe('prospects')
      expect(kids.some((n) => n.key === 'picks')).toBe(true)

      const capped = clubNeeds(team, d.players, { posture: 'contend', philosophy: 'WinNow', capSpace: -2e6 }).needs
      expect(capped.find((n) => n.key === 'capRoom')?.why).toBe('over the cap')
      // A contender's player needs press harder on deadline day than in October.
      const oct = clubNeeds(team, d.players, { posture: 'contend', capSpace: 6e6, deadlineProximity: 0 }).needs.filter((n) => n.kind === 'player')
      const feb = clubNeeds(team, d.players, { posture: 'contend', capSpace: 6e6, deadlineProximity: 1 }).needs.filter((n) => n.kind === 'player')
      const sum = (xs: ClubNeed[]): number => xs.reduce((s, n) => s + n.urgency, 0)
      expect(sum(feb)).toBeGreaterThanOrEqual(sum(oct))
    }
  })
})

describe('a stated need is true: the club pays for it', () => {
  it('across clubs and stances, the man who answers a need is worth more to that club than a like man who does not', () => {
    let pairs = 0
    let won = 0
    let lift = 0
    const byStance: Record<string, { pairs: number; won: number }> = { contend: { pairs: 0, won: 0 }, retool: { pairs: 0, won: 0 }, rebuild: { pairs: 0, won: 0 } }
    // More leagues since the default became 32 NHL-balanced clubs: closer clubs
    // mean fewer outsiders who beat a club's soft spot, so more seeds for the sample.
    for (const seed of [3, 11, 21, 29, 37, 45, 53, 61]) {
      const d = generateLeague({ seed })
      const clubs = clubsOf(d)
      for (const team of clubs) {
        const outsiders = clubs.filter((c) => c !== team).flatMap((c) => rosterOf(c, d)).filter((p) => p.position !== 'G')
        for (const posture of POSTURES) {
          const lens = lensFor(team, d.players, posture, PHIL[posture][0]!)
          const playerNeeds = (lens.needs ?? []).filter((n) => n.kind === 'player')
          if (playerNeeds.length === 0) continue
          for (const x of outsiders) {
            const n = needMetBy(x, playerNeeds)
            const vx = playerValue(x)
            if (!n || vx < 4) continue
            // The same man at a spot the club is NOT short of: a centre moved to
            // the wing (or the reverse), a defenceman on his other hand. Nothing
            // else about him changes, so the market prices the two alike.
            const twin = (x.position === 'D'
              ? { ...x, id: `${x.id as string}-twin` as PlayerId, handedness: x.handedness === 'L' ? 'R' : 'L' }
              : { ...x, id: `${x.id as string}-twin` as PlayerId, position: x.position === 'C' ? 'W' : 'C' }) as Player
            if (needMetBy(twin, playerNeeds) !== null) continue
            if (Math.abs(ratedOverall(twin) - ratedOverall(x)) > 1 || Math.abs(playerValue(twin) - vx) > vx * 0.03) continue
            const ax = arrivalValue(x, team, d.players, lens) / vx
            const ay = arrivalValue(twin, team, d.players, lens) / playerValue(twin)
            if (ay <= 0) continue
            pairs++; byStance[posture]!.pairs++
            if (ax > ay) { won++; byStance[posture]!.won++ }
            lift += ax / ay - 1
          }
        }
      }
    }
    expect(pairs).toBeGreaterThan(60)
    // Like for like, the man who fills the need wins nine times in ten, and by a real margin.
    expect(won / pairs).toBeGreaterThan(0.9)
    expect(lift / pairs).toBeGreaterThan(0.03)
    for (const s of POSTURES) if (byStance[s]!.pairs >= 10) expect(byStance[s]!.won / byStance[s]!.pairs).toBeGreaterThan(0.85)
  })

  it('the premium is the need and nothing else: strip the need from the lens and the same man is worth less', () => {
    const d = generateLeague({ seed: 21 })
    const clubs = clubsOf(d)
    let checked = 0
    for (const team of clubs) {
      for (const posture of POSTURES) {
        const lens = lensFor(team, d.players, posture, PHIL[posture][0]!)
        const bare: ClubLens = { ...lens, needs: [] }
        for (const p of clubs.filter((c) => c !== team).flatMap((c) => rosterOf(c, d)).slice(0, 120)) {
          const n = needMetBy(p, (lens.needs ?? []).filter((x) => x.kind === 'player'))
          const m = needFitMultiplier(p, lens.needs)
          if (!n) { expect(m).toBe(1); expect(arrivalValue(p, team, d.players, lens)).toBe(arrivalValue(p, team, d.players, bare)); continue }
          checked++
          expect(m).toBeGreaterThan(1)
          expect(m).toBeLessThanOrEqual(1 + NEED_FIT_BONUS)
          const withNeed = arrivalValue(p, team, d.players, lens)
          const without = arrivalValue(p, team, d.players, bare)
          if (without > 0) expect(withNeed).toBeGreaterThan(without)
        }
      }
    }
    expect(checked).toBeGreaterThan(100)
  })

  it('a package that fills the need gets the yes a like package elsewhere on the ice does not', () => {
    // The same deal put to the same club twice: once the man coming back plays
    // the spot it is short of, once he is the same man moved to a spot it is not.
    let flips = 0
    let tried = 0
    let worse = 0
    for (const seed of [3, 11, 21, 29, 37, 45, 53, 61]) {
      const d = generateLeague({ seed })
      const clubs = clubsOf(d)
      for (const team of clubs) {
        for (const posture of ['contend', 'retool'] as const) {
          const lens = lensFor(team, d.players, posture, PHIL[posture][0]!)
          const need = (lens.needs ?? []).find((n) => n.kind === 'player' && (n.spot === 'C' || n.spot === 'W'))
          if (!need) continue
          const other = need.spot === 'C' ? 'W' : 'C'
          if ((lens.needs ?? []).some((n) => n.spot === other)) continue
          const x = clubs.filter((c) => c !== team).flatMap((c) => rosterOf(c, d))
            .find((p) => p.position === need.spot && needMetBy(p, [need]) !== null && playerValue(p) >= 8 && !p.contract.noTradeClause)
          if (!x) continue
          // The club's own picks coming back: find the price at which the deal turns.
          const picks: DraftPick[] = [1, 2, 3, 4, 5].map((round) => ({ year: 2026, round, originalTeamId: team.id, ownerTeamId: team.id }))
          const answer = (man: Player, back: DraftPick[]): string => evaluateProposal({
            give: { players: [man], picks: [] }, receive: { players: [], picks: back },
            partnerTeam: team, partnerPlayers: d.players, rng: new Rng(1), mood: 0, year: 2025,
            philosophy: PHIL[posture][0]!, context: { posture, deadlineProximity: 0.5 },
          }).verdict
          // The same man at the spot they are not short of: position is the only thing changed.
          const twin = { ...x, id: `${x.id as string}-twin` as PlayerId, position: other } as Player
          if (Math.abs(ratedOverall(twin) - ratedOverall(x)) > 1 || needMetBy(twin, lens.needs ?? []) !== null) continue
          for (const back of [picks.slice(0, 1), picks.slice(1, 2), picks.slice(2, 3), picks.slice(0, 2), picks.slice(1, 3), picks.slice(3, 5)]) {
            tried++
            const a = answer(x, back)
            const b = answer(twin, back)
            if (a === 'accept' && b !== 'accept') flips++
            if (a !== 'accept' && b === 'accept') worse++
          }
        }
      }
    }
    expect(tried).toBeGreaterThan(40)
    // The need turns a no into a yes at some prices, and never the other way.
    expect(flips).toBeGreaterThan(0)
    expect(worse).toBe(0)
  })

  it('a club that says it wants picks pays more for one than a contender does', () => {
    const d = generateLeague({ seed: 4 })
    for (const team of clubsOf(d)) {
      const pick: DraftPick = { year: 2026, round: 2, originalTeamId: clubsOf(d)[0]!.id, ownerTeamId: clubsOf(d)[0]!.id }
      const market = pickValue(pick, { year: 2025 })
      for (const posture of POSTURES) {
        for (const philosophy of PHIL[posture]) {
          const lens = lensFor(team, d.players, posture, philosophy)
          const wants = (lens.needs ?? []).some((n) => n.kind === 'picks')
          const v = clubPickValue(pick, lens, { year: 2025 })
          if (wants) expect(v).toBeGreaterThan(market)
          else expect(v).toBeLessThanOrEqual(market)
        }
      }
    }
  })

  it('the AI market reads the list the trade evaluation prices with', () => {
    const d = generateLeague({ seed: 6 })
    for (const team of clubsOf(d)) {
      for (const posture of POSTURES) {
        const persona = buildGmPersona({ seed: 6, teamId: team.id as string, year: 2025 })
        const club: MarketClub = { team, persona, posture, strengthRank: 8 }
        const lens = lensFor(team, d.players, posture, personaPhilosophy(persona, posture), 0.4)
        expect(marketNeeds(club, d.players, 0.4)).toEqual(lens.needs)
      }
    }
  })

  it('the evaluation judges a deal on the needs left AFTER its own men have gone', () => {
    const d = generateLeague({ seed: 5 })
    // A club for whom losing its top two centres opens a top-of-the-lineup hole
    // (the generated league changed shape with the 32-club default, so find one).
    const setup = (team: Team) => {
      const centres = rosterOf(team, d).filter((p) => p.position === 'C').sort((a, b) => ratedOverall(b) - ratedOverall(a))
      const lens = lensFor(team, d.players, 'contend', 'WinNow')
      const after: ClubLens = { ...lens, depth: clubDepthOf(team, d.players, centres.slice(0, 2)) }
      after.needs = lensNeeds(team, d.players, after, centres.slice(0, 2))
      return { team, centres, after }
    }
    const found = clubsOf(d).map(setup).find((x) => x.after.needs![0]!.key === 'C:top')
    expect(found).toBeDefined()
    const { team, centres, after } = found!
    expect(after.needs![0]!.key).toBe('C:top')
    // A centre coming back for them answers the hole the deal opens.
    const back = clubsOf(d).filter((c) => c !== team).flatMap((c) => rosterOf(c, d))
      .find((p) => p.position === 'C' && needMetBy(p, after.needs ?? []) !== null)!
    const j = (l: ClubLens): number => judgePackages({
      give: { players: [back], picks: [] }, receive: { players: centres.slice(0, 2), picks: [] },
      partnerTeam: team, partnerPlayers: d.players, lens: l, ctx: { year: 2025 }, isFarm: () => false,
      partnerCapUsed: rosterCapUsed(team, d.players), outgoingSalary: centres.slice(0, 2).reduce((s, p) => s + p.contract.salary, 0),
    }).gain
    expect(j(after)).toBeGreaterThan(j({ ...after, needs: [] }))
  })
})

describe('the assistant GM on their needs', () => {
  it('says which piece answers a need, or names what they are after; no unfilled slot, no percentage', () => {
    const met = agmNeedsLine({ team: 'Riverton Rapids', met: [{ piece: 'Bjorn Tennant', need: 'a top-six centre', futures: false }], open: ['a backup goalie'] }, 'k1')
    expect(met).toContain('Bjorn Tennant')
    expect(met).toContain('a top-six centre')
    const fut = agmNeedsLine({ team: 'Riverton Rapids', met: [{ piece: 'the picks', need: 'draft picks', futures: true }], open: [] }, 'k2')
    expect(fut).toContain('draft picks')
    const open = agmNeedsLine({ team: 'Riverton Rapids', met: [], open: ['a top-six centre', 'a right-shot second-pair defenceman', 'cap room'] }, 'k3')
    expect(open).toContain('a top-six centre or a right-shot second-pair defenceman')
    expect(agmNeedsLine({ team: 'Riverton Rapids', met: [], open: [] }, 'k4')).toBe('')
    for (const key of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
      for (const line of [
        agmNeedsLine({ team: 'Riverton Rapids', met: [{ piece: 'Bjorn Tennant', need: 'a top-six centre', futures: false }], open: [] }, key),
        agmNeedsLine({ team: 'Riverton Rapids', met: [{ piece: 'the pick', need: 'draft picks', futures: true }], open: [] }, key),
        agmNeedsLine({ team: 'Riverton Rapids', met: [], open: ['a top-six centre'] }, key),
      ]) {
        expect(line).not.toMatch(/\{|\}|undefined|%/)
        expect(line.length).toBeGreaterThan(20)
      }
    }
    // Enough ways to say each thing that two deals side by side do not read alike.
    expect(agmNeedsPool().length).toBeGreaterThanOrEqual(10)
  })
})
