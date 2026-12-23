/**
 * MARKET BALANCE — the playtest-2026-12-14 exploits and imbalances, measured on
 * autopilot seasons (docs/autopilot/playtest-cup-run-2026-12-14.md §3, §5):
 *
 *  - where the top free agents go each summer (club counts, the winner's
 *    strength rank, the reason the player gave): no club should hoard them;
 *  - AI trade volume per season, deadline-day count, shapes, and the deals that
 *    move an 80+ player for futures only or move a starting goalie;
 *  - what a GM can buy at the takeover and at each season's opening with one
 *    first-round pick (80+ players from rebuilding clubs), with a third (cap-
 *    tight clubs' 77+ men), what salary dumps clear, and whether any club will
 *    trade its starting goalie for a real return;
 *  - phantom picks: picks for a draft that has already been held.
 *
 * Pure observation over the real Career + autopilot. Excluded from the normal
 * suite (it sims minutes). Run on demand:
 *   MB_RUN=1 AP_SEASONS=3 AP_SEED=2029 MB_OUT=<file.json> MB_TAKEOVER=1 \
 *     npx vitest run src/engine/career/autopilot/marketBalance.harness.test.ts --no-file-parallelism
 */
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateFictionalWorld } from '@data/fictionalWorld'
import type { LeagueData } from '@data/generate'
import { validateModDatabase, loadModDatabase, modCareerStartYear } from '@data'
import { ratedOverall } from '@engine/ratings/composites'
import { rosterCapUsed } from '@engine/league/trades'
import { Career } from '../career'
import { runAutopilot } from './autopilot'

const SEED = Number(process.env.AP_SEED ?? 2029)
const SEASONS = Number(process.env.AP_SEASONS ?? 3)
const MOD_DB = process.env.AP_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')
const OUT = process.env.MB_OUT ?? ''
const TOP_FA = Number(process.env.MB_TOP_FA ?? 15)

function loadLeague(): { data: LeagueData; source: string } {
  if (existsSync(MOD_DB)) {
    const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
    const startYear = modCareerStartYear(db, process.env.MB_TAKEOVER ? 'offseason' : 'season')
    return { data: loadModDatabase(db, { seed: SEED, startYear }), source: 'imported 32-club league' }
  }
  return { data: generateFictionalWorld({ seed: SEED }), source: 'vanilla generated league' }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
interface FaRow { year: number; name: string; ovr: number; age: number; team: string; salary: number; years: number; reason: string; suitors: number; rank: number; posture: string }
interface DealRow { year: number; window: string; shape: string; seller: string; sellerPosture: string; out: string[]; back: string; starForFutures: boolean; goalie: boolean }
interface ProbeRow {
  label: string
  postures: Record<string, number>
  rebuildingStars: string[]
  phantomPicks: number
  firstBuys: string[]
  firstTried: number
  thirdBuys: string[]
  thirdTried: number
  dumpsCleared: number
  dumpsTried: number
  /** The same dump with a 2nd, then a 1st, attached instead. */
  dumpsCleared2nd: number
  dumpsCleared1st: number
  dumpNote: string
  goalieAccepts: string[]
  goalieCreaseBlocks: number
  goalieTried: number
}

/** What a GM can buy right now, asked of every club with the real evaluation. */
function probeMarket(c: any, label: string): ProbeRow {
  const user = c.userTeamId
  const ranks = c.strengthRanks()
  const teams = c.data.league.teams.filter((t: any) => t !== user)
  const postures: Record<string, number> = {}
  const rebuildingStars: string[] = []
  const draftDone = c.phase === 'offseason' && c.offseason && c.offseason.stage !== 'draft' && c.offseason.stage !== 'awards'
  const nextDraft = c.year + 1
  const phantomPicks = draftDone ? c.picks.filter((p: any) => p.year === nextDraft).length : 0
  const userPicks = c.picks.filter((p: any) => p.ownerTeamId === user && !(draftDone && p.year === nextDraft)).sort((a: any, b: any) => a.year - b.year)
  const first = userPicks.find((p: any) => p.round === 1)
  const third = userPicks.find((p: any) => p.round === 3) ?? userPicks.find((p: any) => p.round === 2)
  const fourth = userPicks.find((p: any) => p.round >= 4 && p !== third) ?? userPicks.find((p: any) => p.round >= 3 && p !== third)
  const second = userPicks.find((p: any) => p.round === 2)
  const out: ProbeRow = { label, postures, rebuildingStars, phantomPicks, firstBuys: [], firstTried: 0, thirdBuys: [], thirdTried: 0, dumpsCleared: 0, dumpsTried: 0, dumpsCleared2nd: 0, dumpsCleared1st: 0, dumpNote: '', goalieAccepts: [], goalieCreaseBlocks: 0, goalieTried: 0 }
  // An older checkout (no evaluateUserProposal) measures the rest and skips the probes.
  if (typeof c.evaluateUserProposal !== 'function') return out
  const rng = (): any => c.rngFor(99_001, c.currentDay, c.year)
  const ask = (partner: any, give: { players: any[]; picks: any[] }, receive: { players: any[]; picks: any[] }): any =>
    c.evaluateUserProposal(partner, give, receive, rng(), new Set<string>(), new Set<string>())
  const userRoster = c.userTeam.roster.map((id: any) => c.resolve(id))
  // The user's worst contract: the biggest salary over a 72-or-lower skater.
  const dump = [...userRoster].filter((p: any) => p.position !== 'G' && ratedOverall(p) <= 74 && p.contract.yearsRemaining >= 2)
    .sort((a: any, b: any) => b.contract.salary - a.contract.salary)[0]
  for (const tid of teams) {
    const t = c.data.teams.get(tid)
    const posture = c.clubPostureFor(tid, ranks).posture
    postures[posture] = (postures[posture] ?? 0) + 1
    const roster = t.roster.map((id: any) => c.resolve(id))
    const space = t.finances.salaryCap - rosterCapUsed(t, c.data.players)
    if (posture === 'rebuild') {
      const stars = roster.filter((p: any) => ratedOverall(p) >= 80)
      if (stars.length) rebuildingStars.push(`${t.abbreviation}(#${ranks.get(tid)}): ${stars.map((p: any) => `${p.name} ${ratedOverall(p)}`).join(', ')}`)
    }
    for (const p of roster) {
      if (p.contract.noTradeClause) continue
      const ovr = ratedOverall(p)
      if (first && ovr >= 80 && p.position !== 'G') {
        out.firstTried++
        const r = ask(t, { players: [], picks: [first] }, { players: [p], picks: [] })
        if (r.verdict === 'accept') out.firstBuys.push(`${t.abbreviation} ${posture} ${p.name} ${ovr} age ${p.age} $${(p.contract.salary / 1e6).toFixed(1)}M`)
      }
      if (third && ovr >= 77 && p.position !== 'G' && space < 3e6 && p.contract.salary >= 4e6) {
        out.thirdTried++
        const r = ask(t, { players: [], picks: [third] }, { players: [p], picks: [] })
        if (r.verdict === 'accept') out.thirdBuys.push(`${t.abbreviation} ${posture} ${p.name} ${ovr} $${(p.contract.salary / 1e6).toFixed(1)}M×${p.contract.yearsRemaining}`)
      }
    }
    if (dump && third && fourth && space > dump.contract.salary + 2e6) {
      out.dumpsTried++
      out.dumpNote = `${dump.name} ${ratedOverall(dump)} $${(dump.contract.salary / 1e6).toFixed(1)}M×${dump.contract.yearsRemaining}`
      const r = ask(t, { players: [dump], picks: [third, fourth] }, { players: [], picks: [] })
      if (r.verdict === 'accept') out.dumpsCleared++
      if (second && ask(t, { players: [dump], picks: [second] }, { players: [], picks: [] }).verdict === 'accept') out.dumpsCleared2nd++
      if (first && ask(t, { players: [dump], picks: [first] }, { players: [], picks: [] }).verdict === 'accept') out.dumpsCleared1st++
    }
    const goalies = roster.filter((p: any) => p.position === 'G').sort((a: any, b: any) => ratedOverall(b) - ratedOverall(a))
    const starter = goalies[0]
    if (starter && first && second && ratedOverall(starter) >= 74 && !starter.contract.noTradeClause) {
      out.goalieTried++
      // A real return: the GM's first and second, plus his own backup goalie
      // when he has one (a club will not be left with a single goalie).
      const r = ask(t, { players: [], picks: [first, second] }, { players: [starter], picks: [] })
      if (r.verdict === 'accept' || r.verdict === 'counter') out.goalieAccepts.push(`${t.abbreviation} ${starter.name} ${ratedOverall(starter)} → ${r.verdict}`)
      if (r.code === 'rosterShort' && r.shortGroup === 'G') out.goalieCreaseBlocks++
    }
  }
  return out
}

describe.skipIf(!process.env.MB_RUN)('market balance over autopilot seasons', () => {
  it(`plays ${SEASONS} season(s) and measures the market`, () => {
    const { data, source } = loadLeague()
    const teamIdx = process.env.AP_TEAM != null ? Number(process.env.AP_TEAM) : Math.min(3, data.league.teams.length - 1)
    const career = new Career(data, SEED, data.league.teams[teamIdx]!)
    const c = career as any
    const probes: ProbeRow[] = []
    if (process.env.MB_TAKEOVER) {
      c.startAtOffseason()
      probes.push(probeMarket(c, `takeover ${c.year}`))
    }

    // Free agency: every AI signing on a July market day, with the bidding behind it.
    const fa: FaRow[] = []
    const shape = c.shapeAiDeals.bind(c)
    c.shapeAiDeals = (signings: any[]): void => {
      if (c.phase === 'offseason' && c.offseason?.stage === 'freeAgency') {
        const ranks = c.strengthRanks()
        for (const s of signings) {
          const p = c.resolve(s.playerId)
          const t = c.data.teams.get(s.teamId)
          fa.push({ year: c.year, name: p.name, ovr: ratedOverall(p), age: p.age, team: t?.abbreviation ?? '?', salary: s.salary ?? p.contract.salary, years: s.years ?? p.contract.yearsRemaining, reason: s.reason ?? '-', suitors: s.suitors ?? -1, rank: ranks.get(s.teamId as string) ?? -1, posture: c.clubPostureFor(s.teamId, ranks).posture })
        }
      }
      shape(signings)
    }
    // Trades.
    const deals: DealRow[] = []
    const tele: Array<{ year: number; window: string; shape: string }> = []
    const book = c.telemetry.trade.bind(c.telemetry)
    c.telemetry.trade = (year: number, a: any): void => {
      book(year, a)
      if (a.aiAi) tele.push({ year, window: a.window, shape: a.shape ?? '?' })
    }
    const exec = c.executeAiAiDeal.bind(c)
    c.executeAiAiDeal = (d: any, day: number, hint?: string): void => {
      const seller = c.data.teams.get(d.sellerTeamId)
      const outP = d.playerIds.map((id: any) => c.resolve(id))
      const backP = (d.buyerPlayerIds ?? []).map((id: any) => c.resolve(id))
      const sellerPosture = c.clubPostureFor(d.sellerTeamId).posture
      const window = c.phase === 'offseason' ? 'offseason' : hint ?? (day === c.deadlineDay ? 'deadlineDay' : 'inSeason')
      deals.push({
        year: c.year, window, shape: d.shape ?? '?', seller: seller?.abbreviation ?? '?', sellerPosture,
        out: outP.map((p: any) => `${p.position} ${p.name} ${ratedOverall(p)}`),
        back: [...backP.map((p: any) => `${p.position} ${ratedOverall(p)}`), ...d.picks.map((p: any) => `${p.year}R${p.round}`), ...d.prospectIds.map(() => 'prospect')].join(' + '),
        starForFutures: outP.some((p: any) => ratedOverall(p) >= 80) && backP.length === 0,
        goalie: [...outP, ...backP].some((p: any) => p.position === 'G' && ratedOverall(p) >= 74),
      })
      exec(d, day, hint)
    }
    // Scenes: every player concern the GM was handed, and each September
    // meeting's lines (playtest #4: the same chat 24 times, the meeting word
    // for word six years running).
    const concerns = new Map<string, string>()
    const meetings = new Map<number, string[]>()
    // Probes at each season's opening night.
    let probedYear = -1
    const trace = runAutopilot(career, {
      seasons: SEASONS, source,
      onStep: () => {
        for (const i of c.interactions ?? []) if (!concerns.has(i.id)) concerns.set(i.id, `${i.kind}|${i.message}`)
        if (c.boardMeetingYear !== null && c.phase === 'regularSeason' && !meetings.has(c.year)) {
          const sc = c.getBoardMeeting()
          if (sc) meetings.set(c.year, [...sc.opening, ...sc.agenda.flatMap((a: any) => a.intro)].map((l: any) => l.text))
        }
        if (c.phase === 'regularSeason' && c.currentDay >= 1 && probedYear !== c.year) {
          probedYear = c.year
          probes.push(probeMarket(c, `opening ${c.year}`))
        }
      },
    })

    const years = [...new Set(fa.map((r) => r.year))].sort()
    const faSummers = years.map((y) => {
      const top = fa.filter((r) => r.year === y).sort((a, b) => b.ovr - a.ovr || b.salary - a.salary).slice(0, TOP_FA)
      const byClub: Record<string, number> = {}
      const reasons: Record<string, number> = {}
      for (const r of top) { byClub[r.team] = (byClub[r.team] ?? 0) + 1; reasons[r.reason] = (reasons[r.reason] ?? 0) + 1 }
      const counts = Object.values(byClub)
      return {
        year: y, top: top.map((r) => `${r.name} ${r.ovr} (${r.age}) → ${r.team} #${r.rank} ${r.posture} $${(r.salary / 1e6).toFixed(2)}M×${r.years} "${r.reason}" (${r.suitors} bids)`),
        byClub, maxOneClub: Math.max(0, ...counts), distinctClubs: counts.length, reasons,
        avgWinnerRank: top.length ? Math.round((top.reduce((s, r) => s + r.rank, 0) / top.length) * 10) / 10 : 0,
      }
    })
    const allTopByClub: Record<string, number> = {}
    for (const s of faSummers) for (const [k, v] of Object.entries(s.byClub)) allTopByClub[k] = (allTopByClub[k] ?? 0) + v
    const tradeYears = [...new Set(tele.map((t) => t.year))].sort()
    const trades = tradeYears.map((y) => {
      const ts = tele.filter((t) => t.year === y)
      const ds = deals.filter((d) => d.year === y)
      const byShape: Record<string, number> = {}
      for (const t of ts) byShape[t.shape] = (byShape[t.shape] ?? 0) + 1
      return {
        year: y, aiAi: ts.length, deadlineDay: ts.filter((t) => t.window === 'deadlineDay').length, offseason: ts.filter((t) => t.window === 'offseason').length,
        byShape, starForFutures: ds.filter((d) => d.starForFutures).map((d) => `${d.seller}(${d.sellerPosture}) ${d.out.join('+')} for ${d.back}`),
        goalieDeals: ds.filter((d) => d.goalie).map((d) => `${d.seller} ${d.out.join('+')} for ${d.back}`),
      }
    })
    const lineCounts: Record<string, number> = {}
    for (const v of concerns.values()) lineCounts[v] = (lineCounts[v] ?? 0) + 1
    const topConcerns = Object.entries(lineCounts).sort((a, b) => b[1] - a[1]).slice(0, 8)
    const meetingYears = [...meetings.keys()].sort()
    const meetingRepeats = meetingYears.slice(1).map((y, i) => {
      const prev = new Set(meetings.get(meetingYears[i]!)!)
      return { year: y, linesRepeatedFromLastYear: meetings.get(y)!.filter((l) => prev.has(l)).length, lines: meetings.get(y)!.length }
    })
    const report = {
      scenes: { concerns: concerns.size, distinctConcernLines: Object.keys(lineCounts).length, topConcerns, meetingRepeats },
      source, seed: SEED, seasons: trace.meta.seasonsPlayed, takeover: !!process.env.MB_TAKEOVER,
      fa: { summers: faSummers, allTopByClub, maxClubOverall: Math.max(0, ...Object.values(allTopByClub)) },
      trades,
      probes: probes.map((p) => ({ ...p, firstBuysN: p.firstBuys.length, thirdBuysN: p.thirdBuys.length, goalieAcceptsN: p.goalieAccepts.length })),
      cups: trace.summary.cups,
    }
    if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 2))
    console.log(JSON.stringify({
      fa: faSummers.map((s) => ({ year: s.year, maxOneClub: s.maxOneClub, distinct: s.distinctClubs, avgWinnerRank: s.avgWinnerRank, reasons: s.reasons })),
      allTopByClub, trades: trades.map((t) => ({ year: t.year, aiAi: t.aiAi, deadlineDay: t.deadlineDay, starForFutures: t.starForFutures.length, goalie: t.goalieDeals.length, byShape: t.byShape })),
      scenes: report.scenes,
      probes: report.probes.map((p) => ({ label: p.label, postures: p.postures, phantom: p.phantomPicks, first: `${p.firstBuysN}/${p.firstTried}`, third: `${p.thirdBuysN}/${p.thirdTried}`, dumps: `${p.dumpsCleared}/${p.dumpsTried} (2nd ${p.dumpsCleared2nd}, 1st ${p.dumpsCleared1st}) ${p.dumpNote}`, goalie: `${p.goalieAcceptsN}/${p.goalieTried} crease-blocked ${p.goalieCreaseBlocks}` })),
    }, null, 1))
    expect(trace.meta.seasonsPlayed).toBeGreaterThan(0)
  }, Number(process.env.AP_TIMEOUT_MS ?? 7_200_000))
})
