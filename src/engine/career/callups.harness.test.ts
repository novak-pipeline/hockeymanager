/**
 * Lineup-hole harness: how often does a skater occupy two lineup slots at puck
 * drop, and why? Sims a full season and playoffs on the real mod DB (vanilla
 * league when the DB is absent) and counts, per club-game, for AI clubs and the
 * user's club. Sims minutes, so it self-skips; run it with
 *   CU_RUN=1 npx vitest run src/engine/career/callups.harness.test.ts --no-file-parallelism
 *
 * Env: CU_SEED (2029) Â· CU_TEAM (index, 3) Â· CU_SEASONS (1) Â·
 *      CU_MODE=passive|autopilot (passive = a GM who only presses Continue, so
 *      nothing hides the engine's own behaviour; autopilot = the playtester GM) Â·
 *      CU_WATCH=1 (passive only: the user's fixtures go through watchNext, the
 *      full-fidelity path, instead of the quick sim) Â·
 *      CU_MOD_DB (path) Â· CU_OUT (write the report to a file).
 *
 * The probe wraps Career.prepareTeamsForDay, which every game day runs (regular
 * season, watched day, playoff day) directly before the games are simmed, so it
 * reads the lines the engines are about to read. Both engines read Team.lines
 * as is; neither re-picks a lineup. The watched run proves that on the numbers.
 */
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Player, PlayerId, Team, TeamId } from '@domain'
import { generateFictionalWorld } from '@data/fictionalWorld'
import type { LeagueData } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { pendingGames } from '@engine/league/playoffs'
import { capUsedFor } from '@engine/league/contracts'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

const SEED = Number(process.env.CU_SEED ?? 2029)
const TEAM = Number(process.env.CU_TEAM ?? 3)
const SEASONS = Number(process.env.CU_SEASONS ?? 1)
const MODE = process.env.CU_MODE ?? 'passive'
const WATCH = !!process.env.CU_WATCH
const MOD_DB = process.env.CU_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

type Grp = 'F' | 'D' | 'G'
const grpOf = (p: Player): Grp => (p.position === 'G' ? 'G' : p.position === 'D' ? 'D' : 'F')

interface Row {
  clubGames: number
  doubledGames: number
  doubledMen: number
  causes: Record<string, number>
  miscast: number
  skaterInNet: number
  backupDup: number
  nonCentreAtC: number
  injuredOnLines: number
  rosterSum: number
  activeSum: number
  rosterMax: number
  activeMax: number
  over23: number
  over26: number
  activeOver23: number
  activeOver26: number
  overCap: number
}
const emptyRow = (): Row => ({
  clubGames: 0, doubledGames: 0, doubledMen: 0, causes: {}, miscast: 0, skaterInNet: 0, backupDup: 0,
  nonCentreAtC: 0, injuredOnLines: 0, rosterSum: 0, activeSum: 0, rosterMax: 0, activeMax: 0,
  over23: 0, over26: 0, activeOver23: 0, activeOver26: 0, overCap: 0,
})

function loadLeague(): { data: LeagueData; source: string } {
  if (existsSync(MOD_DB)) {
    const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
    return { data: loadModDatabase(db, { seed: SEED }), source: 'mod DB' }
  }
  return { data: generateFictionalWorld({ seed: SEED }), source: 'vanilla' }
}

describe.skipIf(!process.env.CU_RUN)('lineup holes: double-shifts at puck drop', () => {
  it('measures', () => {
    const { data, source } = loadLeague()
    const userId = data.league.teams[TEAM]!
    const career = new Career(data, SEED, userId)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c = career as any
    const rows = new Map<string, Row>()
    const row = (k: string): Row => { let r = rows.get(k); if (!r) { r = emptyRow(); rows.set(k, r) } return r }
    const examples: string[] = []
    const moves = { up: 0, down: 0, upUser: 0, downUser: 0 }
    const postDay = { checks: 0, doubled: 0, injuredOnLines: 0, why: {} as Record<string, number> }

    const player = (id: PlayerId): Player | undefined => data.players.get(id)
    const healthy = (ids: PlayerId[], grp: Grp): number =>
      ids.reduce((n, id) => { const p = player(id); return p && p.injuryStatus === null && grpOf(p) === grp ? n + 1 : n }, 0)
    const dressedSkaters = (t: Team): PlayerId[] => [...t.lines.forwards.flat(), ...t.lines.defensePairs.flat()]

    const causeOf = (t: Team, id: PlayerId): string => {
      const p = player(id)!
      const g = grpOf(p)
      const dressed = new Set(dressedSkaters(t))
      const bench = t.roster.some((r) => { const b = player(r); return b && b.injuryStatus === null && grpOf(b) === g && !dressed.has(r) })
      if (bench) return 'healthy man on the bench'
      const ahl = t.affiliateId ? data.teams.get(t.affiliateId) : undefined
      if (!ahl) return 'no affiliate'
      if (healthy(ahl.roster, g) > 0) return t.roster.length >= 28 ? 'recall blocked: 28-man ceiling' : 'recall skipped (farm had a man)'
      return `org empty at ${g}`
    }

    const probe = (t: Team, phase: string): void => {
      const isUser = (t.id as string) === (userId as string)
      const r = row(`${phase} ${isUser ? 'user' : 'AI'}`)
      r.clubGames++
      const ids = dressedSkaters(t).filter(Boolean)
      const seen = new Map<string, number>()
      for (const id of ids) seen.set(id as string, (seen.get(id as string) ?? 0) + 1)
      const doubled = [...seen].filter(([, n]) => n > 1)
      if (doubled.length > 0) {
        r.doubledGames++
        for (const [id, n] of doubled) {
          r.doubledMen += n - 1
          const cause = causeOf(t, id as PlayerId)
          r.causes[cause] = (r.causes[cause] ?? 0) + 1
          if (examples.length < 30) {
            const ahl = t.affiliateId ? data.teams.get(t.affiliateId) : undefined
            examples.push(`${phase} d${c.currentDay} ${t.abbreviation}${isUser ? '*' : ''} ${player(id as PlayerId)?.position} ${player(id as PlayerId)?.name} x${n}: ${cause}; roster ${t.roster.length}, healthy F${healthy(t.roster, 'F')} D${healthy(t.roster, 'D')} G${healthy(t.roster, 'G')}; farm F${ahl ? healthy(ahl.roster, 'F') : 0} D${ahl ? healthy(ahl.roster, 'D') : 0} G${ahl ? healthy(ahl.roster, 'G') : 0} of ${ahl?.roster.length ?? 0}`)
          }
        }
      }
      for (const id of t.lines.forwards.flat()) if (player(id)?.position === 'D') r.miscast++
      for (const id of t.lines.defensePairs.flat()) { const p = player(id); if (p && p.position !== 'D') r.miscast++ }
      for (const line of t.lines.forwards) { const p = line[1] ? player(line[1]) : undefined; if (p && p.position !== 'C') r.nonCentreAtC++ }
      const [g1, g2] = t.lines.goalies
      if (player(g1)?.position !== 'G') r.skaterInNet++
      if (g1 === g2) r.backupDup++
      for (const id of [...ids, g1]) if (player(id)?.injuryStatus !== null) r.injuredOnLines++
      const active = t.roster.filter((id) => player(id)?.injuryStatus === null).length
      r.rosterSum += t.roster.length
      r.activeSum += active
      r.rosterMax = Math.max(r.rosterMax, t.roster.length)
      r.activeMax = Math.max(r.activeMax, active)
      if (t.roster.length > 23) r.over23++
      if (t.roster.length > 26) r.over26++
      if (active > 23) r.activeOver23++
      if (active > 26) r.activeOver26++
      if (capUsedFor(t, data.players) > t.finances.salaryCap) r.overCap++
    }

    // The farm at each season's opening night: how deep is the pool a call-up
    // draws from, and what is left on the market behind it?
    let censusYear = -1
    const farmCensus: string[] = []
    const census = (): void => {
      const med = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0
      const farm = data.league.teams.map((id) => data.teams.get(data.teams.get(id)!.affiliateId as TeamId)).filter((t): t is Team => !!t)
      const by = (g: Grp): number[] => farm.map((t) => t.roster.filter((id) => { const p = player(id); return p && grpOf(p) === g }).length)
      const pool = (c.faPool as PlayerId[]).map(player).filter((p): p is Player => !!p && p.retiredYear === undefined)
      farmCensus.push(`${c.year}: farm size median ${med(farm.map((t) => t.roster.length))} min ${Math.min(...farm.map((t) => t.roster.length))}; F med ${med(by('F'))} min ${Math.min(...by('F'))}; D med ${med(by('D'))} min ${Math.min(...by('D'))}; G med ${med(by('G'))} min ${Math.min(...by('G'))}; market F${pool.filter((p) => grpOf(p) === 'F').length} D${pool.filter((p) => grpOf(p) === 'D').length} G${pool.filter((p) => grpOf(p) === 'G').length}`)
    }

    const prep = c.prepareTeamsForDay.bind(career)
    c.prepareTeamsForDay = (): void => {
      const before = new Map<string, string[]>()
      for (const id of data.league.teams) before.set(id as string, [...data.teams.get(id)!.roster].map(String))
      prep()
      for (const id of data.league.teams) {
        const t = data.teams.get(id)!
        const was = new Set(before.get(id as string)!)
        const now = new Set(t.roster.map(String))
        const up = [...now].filter((x) => !was.has(x)).length
        const down = [...was].filter((x) => !now.has(x)).length
        moves.up += up
        moves.down += down
        if ((id as string) === (userId as string)) { moves.upUser += up; moves.downUser += down }
      }
      let clubs: TeamId[] = []
      let phase = 'RS'
      if (c.phase === 'playoffs') {
        phase = 'PO'
        clubs = pendingGames(c.playoffs).flatMap((g: { homeTeamId: TeamId; awayTeamId: TeamId }) => [g.homeTeamId, g.awayTeamId])
      } else {
        const nextDay = c.matchDays.find((d: number) => d > c.currentDay)
        for (const g of data.league.schedule) if (g.day === nextDay) clubs.push(g.homeTeamId, g.awayTeamId)
      }
      for (const id of new Set(clubs)) probe(data.teams.get(id)!, phase)
      if (phase === 'RS' && c.year !== censusYear) { censusYear = c.year; census() }
    }

    // What the GM and the wire actually saw: the AGM's notes, the last-resort
    // mail, and the league's waiver and market traffic this work can cause.
    const notes = new Map<string, string>()
    const traffic = { wire: 0, signed: 0, lastResort: 0 }
    if (c.flushCallupNote) {
      const flush = c.flushCallupNote.bind(career)
      c.flushCallupNote = (): void => {
        flush()
        const id = c.callupNote?.newsId
        const item = id ? c.news.find((n: { id: string }) => n.id === id) : undefined
        if (item) notes.set(id, `${item.headline} | ${item.body}`)
      }
      const expose = c.exposeOnWaivers.bind(career)
      c.exposeOnWaivers = (t: Team, p: Player, d: number): void => { traffic.wire++; expose(t, p, d) }
      const sign = c.aiEmergencySign.bind(career)
      c.aiEmergencySign = (t: Team, g: Grp): boolean => { const ok = sign(t, g); if (ok) traffic.signed++; return ok }
      const flag = c.flagOutOfBodies.bind(career)
      c.flagOutOfBodies = (): void => {
        const before = c.news[0]
        flag()
        if (c.news[0] !== before && c.news[0].action) { traffic.lastResort++; notes.set(c.news[0].id, `LAST RESORT ${c.news[0].headline} | ${c.news[0].body}`) }
      }
    }

    const afterDay = (): void => {
      if (c.phase !== 'regularSeason' && c.phase !== 'playoffs') return
      const v = career.getTactics().lines
      postDay.checks++
      if (v.issues.some((s: string) => s.includes('multiple even-strength'))) {
        postDay.doubled++
        const t = data.teams.get(userId)!
        const ahl = t.affiliateId ? data.teams.get(t.affiliateId) : undefined
        const live = c.userSeasonLive ? c.userSeasonLive() : true
        const key = `${c.phase}${live ? '' : ' (camp or out of the playoffs: board left alone)'}: farm healthy F${ahl ? Math.min(1, healthy(ahl.roster, 'F')) : 0} D${ahl ? Math.min(1, healthy(ahl.roster, 'D')) : 0}, big club F${Math.min(12, healthy(t.roster, 'F'))} D${Math.min(6, healthy(t.roster, 'D'))}`
        postDay.why[key] = (postDay.why[key] ?? 0) + 1
      }
      if (v.issues.some((s: string) => s.includes('is injured'))) postDay.injuredOnLines++
    }

    const start = career.year
    if (MODE === 'autopilot') {
      runAutopilot(career, { seasons: SEASONS, source })
    } else {
      let guard = 0
      while (career.year < start + SEASONS && guard++ < 6000) {
        if (career.draftPending()) { career.autoDraft(); continue }
        if (WATCH && c.phase !== 'offseason' && !(c.trainingCamp && !c.trainingCamp.resolved)) {
          const w = career.watchNext()
          if (w) { afterDay(); continue }
        }
        try {
          if (!career.step() && c.phase === 'offseason' && guard > 5900) break
        } catch (e) {
          const msg = (e as Error).message
          if (/legal lineup/.test(msg)) { career.signEmergencyCover(); continue }
          throw e
        }
        afterDay()
      }
    }

    const out: string[] = []
    out.push(`callups harness: ${source}, seed ${SEED}, team ${data.teams.get(userId)?.abbreviation}, mode ${MODE}${WATCH ? ' (user games watched)' : ''}, seasons ${SEASONS}`)
    out.push(`row | club-games | with a double | doubled men | miscast | skater in net | backup=starter | non-C at C | injured dressed | avg roster | max | avg active | max active | >23 | >26 | active>23 | active>26 | over cap`)
    for (const [k, r] of [...rows].sort()) {
      const pct = r.clubGames ? ((r.doubledGames / r.clubGames) * 100).toFixed(2) : '0'
      out.push(`${k} | ${r.clubGames} | ${r.doubledGames} (${pct}%) | ${r.doubledMen} | ${r.miscast} | ${r.skaterInNet} | ${r.backupDup} | ${r.nonCentreAtC} | ${r.injuredOnLines} | ${(r.rosterSum / r.clubGames).toFixed(1)} | ${r.rosterMax} | ${(r.activeSum / r.clubGames).toFixed(1)} | ${r.activeMax} | ${r.over23} | ${r.over26} | ${r.activeOver23} | ${r.activeOver26} | ${r.overCap}`)
      for (const [cause, n] of Object.entries(r.causes).sort((a, b) => b[1] - a[1])) out.push(`    ${n}  ${cause}`)
    }
    out.push(`prep-day roster moves: ${moves.up} up / ${moves.down} down (user club ${moves.upUser} / ${moves.downUser})`)
    out.push(`user Tactics view after each day: ${postDay.checks} looks, ${postDay.doubled} showed a doubled man, ${postDay.injuredOnLines} showed an injured man on the board`)
    for (const [k, n] of Object.entries(postDay.why)) out.push(`    ${n}  ${k}`)
    out.push(`AGM notes: ${notes.size} over ${SEASONS} season(s); waiver exposures ${traffic.wire} (all wire placements, weekly + conform); AI market call-ups ${traffic.signed}; last-resort mails ${traffic.lastResort}`)
    out.push('sample mail:', ...[...notes.values()].slice(0, 8).map((e) => `  ${e}`))
    out.push('farm at each opening night:', ...farmCensus.map((e) => `  ${e}`))
    out.push('examples:', ...examples.map((e) => `  ${e}`))
    const report = out.join('\n')
    process.stdout.write(report + '\n')
    if (process.env.CU_OUT) writeFileSync(process.env.CU_OUT, report)
    expect(rows.size).toBeGreaterThan(0)
  }, 3_600_000)
})
