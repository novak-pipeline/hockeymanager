/**
 * PLAYOFF CALIBRATION HARNESS — sims many springs with the quick sim (the engine
 * that plays every unwatched playoff game) and measures the numbers real NHL
 * spring is judged by: goals per game vs the regular season, overtime and
 * multi-overtime frequency, home win %, series length distribution, upset rate
 * by seed, penalties/hits/fights per game. docs/PLAYOFFS.md holds the targets
 * and the before/after table.
 *
 * Self-excluded from the suite (it sims thousands of games):
 *   PO_RUN=1 PO_SPRINGS=40 npx vitest run src/engine/league/playoffCalibration.harness.test.ts --no-file-parallelism
 * Env: PO_SPRINGS (30) · PO_SEED (4100) · PO_MOD (path to a mod database.json;
 * absent → the vanilla generated league) · PO_INTENSITY (0) · PO_OUT (report path)
 */
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { generateLeague, type LeagueData } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import type { Player, PlayerId, TeamId } from '@domain'
import { quickSimGame } from '@engine/quick/quickSim'
import { applyGameResult as applyRsResult, gameSeed, sortStandings } from '@engine/quick/season'
import type { Standing } from '@domain'
import { applyGameResult, pendingGames, seedBracket } from './playoffs'
import { playoffSimOptions, springSeed } from './playoffFeel'

const RUN = process.env.PO_RUN === '1'
const SPRINGS = Number(process.env.PO_SPRINGS ?? 30)
const SEED = Number(process.env.PO_SEED ?? 4100)
const MOD = process.env.PO_MOD
const INTENSITY = Number(process.env.PO_INTENSITY ?? 0)
/** PO_FEEL=0 measures the bare engine (rules:'playoff' only), 1 adds the
 *  playoff-feel inputs the career passes (docs/PLAYOFFS.md §3). */
const FEEL = process.env.PO_FEEL !== '0'

function loadLeague(seed: number): LeagueData {
  if (MOD && existsSync(MOD)) return loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MOD, 'utf8'))), { seed })
  return generateLeague({ seed })
}

interface Tally {
  games: number
  goals: number
  ot: number
  multiOt: number
  homeWins: number
  pim: number
  hits: number
  fights: number
}
const tally = (): Tally => ({ games: 0, goals: 0, ot: 0, multiOt: 0, homeWins: 0, pim: 0, hits: 0, fights: 0 })

function addGame(t: Tally, res: ReturnType<typeof quickSimGame>): void {
  t.games++
  t.goals += res.homeGoals + res.awayGoals
  if (res.decidedBy !== 'regulation') t.ot++
  // A second overtime period means the deciding goal came after 80 minutes.
  const lastGoal = [...res.stream].reverse().find((e) => e.type === 'goal')
  if (res.decidedBy === 'overtime' && lastGoal && lastGoal.period >= 5) t.multiOt++
  if (res.homeGoals > res.awayGoals) t.homeWins++
  for (const s of res.playerStats.values()) { t.pim += s.penaltyMinutes; t.hits += s.hits }
  t.fights += res.stream.filter((e) => e.type === 'fight').length || res.stream.filter((e) => e.type === 'penalty' && e.infraction === 'fighting').length / 2
}

describe.skipIf(!RUN)('playoff calibration', () => {
  it('measures spring against the regular season', () => {
    const rs = tally()
    const po = tally()
    const lengths = new Map<number, number>()
    const bySeedGap = new Map<string, { n: number; upsets: number }>()
    let series = 0
    let higherSeedWon = 0
    let comebacks31 = 0
    let leads31 = 0
    let game7s = 0

    for (let k = 0; k < SPRINGS; k++) {
      const seed = SEED + k * 7919
      const data = loadLeague(seed)
      const resolve = (id: PlayerId): Player => data.players.get(id)!
      // Regular season: the same engine the career runs for unwatched games.
      const year = data.league.season.year
      const table = new Map<TeamId, Standing>(data.league.teams.map((t) => [t, { teamId: t, gamesPlayed: 0, wins: 0, losses: 0, overtimeLosses: 0, regulationOtWins: 0, points: 0, goalsFor: 0, goalsAgainst: 0 }]))
      for (const g of data.league.schedule) {
        const res = quickSimGame(data.teams.get(g.homeTeamId)!, data.teams.get(g.awayTeamId)!, resolve, { seed: gameSeed(seed, year, g.id) })
        addGame(rs, res)
        applyRsResult(table, res)
      }
      const order = sortStandings([...table.values()]).map((s) => s.teamId)
      const conferences = data.league.conferences.map((c) => ({
        name: c.name,
        teamIds: data.league.teams.filter((tid) => data.teams.get(tid)!.conferenceId === c.id),
      }))
      const teamDivision = new Map<TeamId, string>()
      for (const tid of data.league.teams) { const d = data.teams.get(tid)?.divisionId; if (d) teamDivision.set(tid, d) }
      const state = seedBracket({ year, conferences, standingsOrder: order, teamDivision })
      const rankOf = new Map(order.map((t, i) => [t, i]))
      for (let guard = 0; guard < 200 && !state.championTeamId; guard++) {
        for (const g of pendingGames(state)) {
          const s = state.rounds.flatMap((r) => r.series).find((x) => x.id === g.seriesId)!
          const hw = g.homeTeamId === s.highSeedTeamId ? s.highSeedWins : s.lowSeedWins
          const aw = g.homeTeamId === s.highSeedTeamId ? s.lowSeedWins : s.highSeedWins
          const opts = FEEL
            ? playoffSimOptions({ gameNumber: g.gameNumber, homeWins: hw, awayWins: aw, toWin: 4, round: s.round, rivalryIntensity: INTENSITY, springSeed: springSeed(seed, year) })
            : { intensity: INTENSITY }
          const res = quickSimGame(data.teams.get(g.homeTeamId)!, data.teams.get(g.awayTeamId)!, resolve, {
            seed: gameSeed(seed, year, `${g.seriesId}-g${g.gameNumber}`), rules: 'playoff', ...opts,
          })
          addGame(po, res)
          applyGameResult(state, g.seriesId, {
            gameId: `${g.seriesId}-g${g.gameNumber}` as never, gameNumber: g.gameNumber,
            homeTeamId: g.homeTeamId, awayTeamId: g.awayTeamId,
            homeGoals: res.homeGoals, awayGoals: res.awayGoals, decidedBy: res.decidedBy === 'shootout' ? 'overtime' : res.decidedBy,
          })
          // 3-1 tracking.
          if (s.games.length === 4 && Math.max(s.highSeedWins, s.lowSeedWins) === 3) leads31++
          if (s.status === 'finished') {
            series++
            const len = s.games.length
            lengths.set(len, (lengths.get(len) ?? 0) + 1)
            if (len === 7) game7s++
            const hiWon = s.winnerTeamId === s.highSeedTeamId
            if (hiWon) higherSeedWon++
            // Was the winner down 3-1?
            let w = 0, l = 0, down31 = false
            for (const gm of s.games) {
              const winner = gm.homeGoals > gm.awayGoals ? gm.homeTeamId : gm.awayTeamId
              if (winner === s.winnerTeamId) w++; else l++
              if (w === 1 && l === 3) down31 = true
            }
            if (down31) comebacks31++
            if (s.round === 1) {
              const gap = Math.abs((rankOf.get(s.highSeedTeamId) ?? 0) - (rankOf.get(s.lowSeedTeamId) ?? 0))
              const bucket = gap <= 3 ? 'close (≤3 ranks)' : gap <= 9 ? 'mid (4-9)' : 'wide (10+)'
              const b = bySeedGap.get(bucket) ?? { n: 0, upsets: 0 }
              b.n++
              if (!hiWon) b.upsets++
              bySeedGap.set(bucket, b)
            }
          }
        }
      }
    }

    const per = (t: Tally, v: number): string => (v / Math.max(1, t.games)).toFixed(2)
    const pct = (a: number, b: number): string => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`
    const lines = [
      `# Playoff calibration (${SPRINGS} springs, ${MOD ? 'mod league' : 'vanilla league'}, feel=${FEEL ? 'on' : 'off'}, intensity ${INTENSITY})`,
      '',
      '| metric | regular season | playoffs | NHL playoff target |',
      '|---|---|---|---|',
      `| games | ${rs.games} | ${po.games} | |`,
      `| goals/game | ${per(rs, rs.goals)} | ${per(po, po.goals)} | ~0.90-0.95 × RS |`,
      `| PO/RS goals ratio | | ${(po.goals / po.games / (rs.goals / rs.games)).toFixed(3)} | 0.90-0.95 |`,
      `| OT games | ${pct(rs.ot, rs.games)} | ${pct(po.ot, po.games)} | 20-25% |`,
      `| multi-OT games | | ${pct(po.multiOt, po.games)} | ~3-5% |`,
      `| home win % | ${pct(rs.homeWins, rs.games)} | ${pct(po.homeWins, po.games)} | 54-57% |`,
      `| PIM/game | ${per(rs, rs.pim)} | ${per(po, po.pim)} | ≤ RS (refs put whistles away) |`,
      `| hits/game | ${per(rs, rs.hits)} | ${per(po, po.hits)} | ~1.10-1.20 × RS |`,
      `| fights/game | ${per(rs, rs.fights)} | ${per(po, po.fights)} | well below RS |`,
      '',
      `Series: ${series}. Higher seed won ${pct(higherSeedWon, series)} (NHL ~58-62%). Game 7s ${pct(game7s, series)}.`,
      `Length: ${[4, 5, 6, 7].map((n) => `${n}: ${pct(lengths.get(n) ?? 0, series)}`).join(' · ')} (NHL ~15 / 25 / 33 / 27%)`,
      `3-1 leads: ${leads31}; comebacks from 3-1: ${comebacks31} (${pct(comebacks31, leads31)}; NHL ~9-10%)`,
      `Round-1 upsets by standings gap: ${[...bySeedGap].map(([k, v]) => `${k} ${pct(v.upsets, v.n)} of ${v.n}`).join(' · ')} (NHL: close ~45%, mid ~35%, wide ~25%)`,
    ]
    const out = lines.join('\n')
    process.stdout.write(`\n${out}\n`)
    if (process.env.PO_OUT) writeFileSync(process.env.PO_OUT, out + '\n')
    expect(po.games).toBeGreaterThan(0)
  }, 3_600_000)
})
