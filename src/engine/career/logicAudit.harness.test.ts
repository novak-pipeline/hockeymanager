/**
 * Logic audit: follow the money and the rules through whole seasons.
 *
 * Not a unit test. Drives the real career with the autopilot GM and, at fixed
 * points in each season, checks the things that must add up whatever happened
 * on the ice: the table (wins against losses, goals for against goals
 * against), the scoresheet (team goals against the scorers' goals, shots
 * against saves, ice time per game), the books (every club under the ceiling,
 * a legal roster, contract years that match their expiry), and that what the
 * GM's own screens say matches the state underneath. Writes a report.
 *
 * Run: LA_RUN=1 [LA_SEASONS=2] [LA_SEED=2029] [LA_MOD_DB=path] [LA_OUT=file]
 *      npx vitest run src/engine/career/logicAudit.harness.test.ts --no-file-parallelism
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { loadModDatabase, validateModDatabase } from '@data'
import { generateLeague } from '@data/generate'
import type { Player, Standing, Team } from '@domain'
import { capFloorFor, capUsedFor, leagueMinSalary } from '@engine/league/contracts'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

const SEED = Number(process.env.LA_SEED ?? 2029)
const SEASONS = Number(process.env.LA_SEASONS ?? 2)

describe.skipIf(!process.env.LA_RUN)('logic audit', () => {
  it('the table, the scoresheet and the books add up', () => {
    const modPath = process.env.LA_MOD_DB
    const data = modPath && existsSync(modPath)
      ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(modPath, 'utf8'))), { seed: SEED })
      : generateLeague({ seed: SEED })
    const teamIdx = process.env.LA_TEAM != null ? Number(process.env.LA_TEAM) : Math.min(3, data.league.teams.length - 1)
    const career = new Career(data, SEED, data.league.teams[teamIdx]!)
    const c = career as any
    const nhlIds: string[] = data.league.teams.map((id) => id as string)
    const nhl = (): Team[] => nhlIds.map((id) => c.data.teams.get(id) as Team)
    const out: string[] = []
    const issues = new Map<string, { n: number; samples: string[] }>()
    const flag = (kind: string, detail: string): void => {
      const e = issues.get(kind) ?? { n: 0, samples: [] }
      e.n++
      if (e.samples.length < 8) e.samples.push(detail)
      issues.set(kind, e)
    }
    const M = (n: number): string => `$${(n / 1e6).toFixed(2)}M`

    const checkTable = (label: string): void => {
      const rows = nhlIds.map((id) => c.standings.get(id) as Standing).filter(Boolean)
      let w = 0, nonW = 0, gf = 0, ga = 0
      for (const r of rows) {
        w += r.wins; nonW += r.losses + r.overtimeLosses; gf += r.goalsFor; ga += r.goalsAgainst
        if (r.wins + r.losses + r.overtimeLosses !== r.gamesPlayed) flag('table: W+L+OTL != GP', `${label} ${r.teamId}`)
        if (r.points !== 2 * r.wins + r.overtimeLosses) flag('table: PTS != 2W+OTL', `${label} ${r.teamId} ${r.points} vs ${2 * r.wins + r.overtimeLosses}`)
        if (r.regulationOtWins > r.wins) flag('table: ROW > W', `${label} ${r.teamId}`)
      }
      if (w !== nonW) flag('table: league wins != league losses', `${label} W ${w} vs L+OTL ${nonW}`)
      if (gf !== ga) flag('table: league GF != GA', `${label} GF ${gf} GA ${ga}`)
      // The view the GM reads, against the state.
      const view = career.getStandings().overall
      for (let i = 1; i < view.length; i++) {
        if ((view[i - 1] as any).points < (view[i] as any).points) flag('table view: not sorted by points', `${label} row ${i}`)
      }
      for (const v of view as any[]) {
        const r = c.standings.get(v.teamId) as Standing | undefined
        if (r && (v.points !== r.points || v.wins !== r.wins || v.gamesPlayed !== r.gamesPlayed)) flag('table view: differs from state', `${label} ${v.teamId}`)
      }
    }

    const checkScoresheet = (label: string): void => {
      const totals = c.totals as Map<string, any>
      const gp = c.gp as Map<string, number>
      let goals = 0, assists = 0, shots = 0, saves = 0, sa = 0, gaG = 0, pm = 0, toiSk = 0, toiG = 0
      for (const [pid, t] of totals) {
        const p = c.data.players.get(pid) as Player | undefined
        if (!p) continue
        goals += t.goals; assists += t.assists; shots += t.shots; pm += t.plusMinus
        if (p.position === 'G') { saves += t.saves; sa += t.shotsAgainst; gaG += t.goalsAgainst; toiG += t.toi } else toiSk += t.toi
        if (t.saves + t.goalsAgainst !== t.shotsAgainst && p.position === 'G') flag('scoresheet: goalie saves+GA != shots against', `${label} ${p.name} ${t.saves}+${t.goalsAgainst} vs ${t.shotsAgainst}`)
        if (t.goals > t.shots) flag('scoresheet: more goals than shots', `${label} ${p.name} ${t.goals}G on ${t.shots}S`)
        if (t.goals < 0 || t.assists < 0 || t.toi < 0) flag('scoresheet: negative stat', `${label} ${p.name}`)
        const g = gp.get(pid) ?? 0
        if (g === 0 && (t.goals > 0 || t.toi > 0)) flag('scoresheet: stats with no game played', `${label} ${p.name}`)
        if (g > 0 && p.position !== 'G' && t.toi / g > 32 * 60) flag('scoresheet: skater over 32 minutes a game', `${label} ${p.name} ${(t.toi / g / 60).toFixed(1)}`)
      }
      const rows = nhlIds.map((id) => c.standings.get(id) as Standing).filter(Boolean)
      const teamGames = rows.reduce((s, r) => s + r.gamesPlayed, 0)
      const gf = rows.reduce((s, r) => s + r.goalsFor, 0)
      if (teamGames === 0) return
      out.push(`  ${label}: team-games ${teamGames}; goals/team-game ${(gf / teamGames).toFixed(2)}; table GF ${gf} vs scorers' goals ${goals} (diff ${gf - goals}); assists/goal ${(assists / Math.max(1, goals)).toFixed(2)}; ` +
        `skater TOI/team-game ${(toiSk / teamGames / 60).toFixed(1)} min; goalie TOI/team-game ${(toiG / teamGames / 60).toFixed(1)} min; shots ${shots} vs shots against ${sa}; goalie GA ${gaG} vs table GA ${gf}; +/- sum ${pm}; save% ${(saves / Math.max(1, sa)).toFixed(4)}`)
      // A shootout win adds one to the table and to nobody's line: bounded by games.
      if (gf - goals < 0 || gf - goals > teamGames / 2 * 0.2) flag('scoresheet: table goals vs scorers', `${label} table ${gf}, scorers ${goals}`)
      if (assists > 2 * goals) flag('scoresheet: more than two assists a goal', `${label}`)
      const skMin = toiSk / teamGames / 60
      if (skMin < 280 || skMin > 320) flag('scoresheet: skater ice time per team-game off 5 x 60', `${label} ${skMin.toFixed(1)} min`)
      const gMin = toiG / teamGames / 60
      if (gMin < 57 || gMin > 63) flag('scoresheet: goalie ice time per team-game off 60', `${label} ${gMin.toFixed(1)} min`)
      if (Math.abs(shots - sa) > shots * 0.03) flag('scoresheet: shots vs shots against', `${label} ${shots} vs ${sa}`)
      if (gaG > gf || gf - gaG > teamGames * 0.25) flag('scoresheet: goalie GA vs table GA', `${label} goalies ${gaG}, table ${gf}`)
    }

    const checkBooks = (label: string, inSeason: boolean): void => {
      const players = c.data.players as Map<string, Player>
      const seen = new Map<string, string>()
      for (const t of [...(c.data.teams as Map<string, Team>).values()]) {
        for (const id of t.roster as string[]) {
          if (seen.has(id)) flag('books: one man on two rosters', `${label} ${players.get(id)?.name} on ${seen.get(id)} and ${t.abbreviation}`)
          seen.set(id, t.abbreviation)
          if (!players.has(id)) flag('books: roster id with no player', `${label} ${t.abbreviation} ${id}`)
        }
      }
      for (const id of c.faPool as string[]) if (seen.has(id)) flag('books: free agent who is on a roster', `${label} ${players.get(id)?.name} (${seen.get(id)})`)
      for (const t of nhl()) {
        const roster = (t.roster as string[]).map((id) => players.get(id)!).filter(Boolean)
        const used = capUsedFor(t, c.data.players)
        const isUser = t.id === c.userTeamId
        const who = `${label} ${t.abbreviation}${isUser ? ' (GM)' : ''}`
        if (inSeason) {
          if (used > t.finances.salaryCap) flag('books: over the cap in season', `${who} ${M(used)} of ${M(t.finances.salaryCap)}`)
          if (used < capFloorFor(t.finances.salaryCap)) flag('books: under the floor in season', `${who} ${M(used)} floor ${M(capFloorFor(t.finances.salaryCap))}`)
          const f = roster.filter((p) => p.position !== 'D' && p.position !== 'G').length
          const d = roster.filter((p) => p.position === 'D').length
          const g = roster.filter((p) => p.position === 'G').length
          const healthy = (pos: (p: Player) => boolean): number => roster.filter((p) => pos(p) && !(p as any).injury).length
          // Injured men sit outside the 26 (injured reserve), as the game counts it.
          if (healthy(() => true) > 26) flag('books: roster over the hard limit', `${who} ${healthy(() => true)} healthy of ${roster.length}`)
          if (f < 12 || d < 6 || g < 2) flag('books: roster short at a position', `${who} F${f} D${d} G${g}`)
          if (healthy((p) => p.position === 'G') < 1) flag('books: no healthy goalie', who)
          for (const p of roster) {
            if (p.contract.yearsRemaining < 1) flag('books: rostered in season with no years left', `${who} ${p.name}`)
            if (p.contract.salary < Math.min(leagueMinSalary(), p.contract.signedMinimum ?? Infinity) * 0.99) flag('books: NHL man under the league minimum', `${who} ${p.name} (${p.age}) ${M(p.contract.salary)}${(p.contract as any).entryLevel ? ' ELC' : ''}${p.contract.twoWay ? ' two-way' : ''}`)
          }
        }
        for (const p of roster) {
          const cy = p.contract as any
          if (cy.expiryYear !== undefined && inSeason && cy.expiryYear !== c.year + p.contract.yearsRemaining) {
            flag('books: expiry year does not match years left', `${who} ${p.name} (${p.age}) expires ${cy.expiryYear}, year ${c.year} + ${p.contract.yearsRemaining}${cy.entryLevel ? ' ELC' : ''}${cy.termYears ? ` term ${cy.termYears}` : ''} ${M(cy.salary)}`)
          }
          if (p.age < 17 || p.age > 46) flag('books: NHL age out of range', `${who} ${p.name} ${p.age}`)
          if (p.retiredYear !== undefined) flag('books: retired man on a roster', `${who} ${p.name}`)
        }
      }
      // What the GM's screens say, against the state.
      const fin = career.getFinances() as any
      const squad = career.getSquad() as any
      const userUsed = c.userCapUsed() as number
      if (typeof squad.rosterCount === 'number' && squad.rosterCount !== c.userTeam.roster.length) flag('screens: squad roster count', `${label} ${squad.rosterCount} vs ${c.userTeam.roster.length}`)
      for (const key of ['capUsed', 'payroll', 'committed']) {
        if (typeof fin[key] === 'number' && Math.abs(fin[key] - userUsed) > 1 && Math.abs(fin[key] - userUsed - c.userDeadCap) > 1) flag(`screens: finances.${key} differs from the cap sheet`, `${label} ${M(fin[key])} vs ${M(userUsed)} (+${M(c.userDeadCap)} dead)`)
      }
      if (typeof squad.capSpace === 'number' && typeof fin.capSpace === 'number' && Math.abs(squad.capSpace - fin.capSpace) > 1) flag('screens: squad and finances disagree on cap space', `${label} ${M(squad.capSpace)} vs ${M(fin.capSpace)}`)
    }

    const mail = new Map<string, string>()
    const checkText = (label: string): void => {
      for (const n of career.getInbox().items) {
        const text = `${n.headline} ${n.body}`
        mail.set(`${n.headline}|${n.body.slice(0, 40)}`, `[${label}] ${n.headline} :: ${n.body.split(/\s+/).join(' ')}`)
        if (/undefined|NaN|\[object Object\]|\{[a-zA-Z]+\}/.test(text)) flag('text: template hole', `${label} "${n.headline}"`)
        if (/\b1 (games|points|goals|assists|years|days|wins|clubs|offers)\b/.test(text)) flag('text: "1 things"', `${label} "${n.headline}": ${text.match(/.{0,30}\b1 (games|points|goals|assists|years|days|wins|clubs|offers)\b.{0,10}/)?.[0]}`)
        if (/\$-|\$0\.00M|-\$\d|\b0 years\b|× 0\b/.test(text)) flag('text: nonsense money or term', `${label} "${n.headline}": ${text.match(/.{0,30}(\$-|\$0\.00M|-\$\d|\b0 years\b|× 0\b).{0,20}/)?.[0]}`)
      }
    }

    const seen = new Set<string>()
    let lastRsDay = 0
    const trace = runAutopilot(career, {
      seasons: SEASONS,
      source: 'logic-audit',
      onStep: () => {
        const phase = c.phase as string
        const day = c.currentDay as number
        let key = ''
        if (phase === 'regularSeason' && day >= 1 && day % 40 === 1) key = `${c.year} day ${day}`
        if (phase === 'playoffs' && !seen.has(`${c.year} end`)) key = `${c.year} end`
        if (phase === 'offseason' && c.offseason?.stage === 'preseason') key = `${c.year} summer done`
        if (phase === 'regularSeason') lastRsDay = day
        if (!key || seen.has(key)) return
        seen.add(key)
        out.push(`## ${key}`)
        if (phase !== 'offseason') { checkTable(key); checkScoresheet(key) }
        checkBooks(key, phase === 'regularSeason' && day >= 1)
        checkText(key)
        // The screens a GM reads at mid-season, raw, for a read against the facts.
        if (process.env.LA_OUT && /day 81$/.test(key)) {
          writeFileSync(`${process.env.LA_OUT}.${c.year}.screens.json`, JSON.stringify({
            dashboard: career.getDashboard(), finances: career.getFinances(), standings: career.getStandings().overall.slice(0, 6),
            leaders: career.getLeagueLeaders(),
          }, null, 1))
        }
      },
    })
    if (process.env.LA_OUT) writeFileSync(`${process.env.LA_OUT}.mail.txt`, [...mail.values()].join('\n'))

    out.push('', `# Issues (${issues.size} kinds) — seed ${SEED}, ${SEASONS} season(s), ${nhlIds.length} clubs, last RS day ${lastRsDay}`)
    for (const [kind, e] of [...issues.entries()].sort((a, b) => b[1].n - a[1].n)) out.push(`- ${kind}: ${e.n}x`, ...e.samples.map((s) => `    ${s}`))
    out.push('', `# Autopilot: ${trace.issues.filter((i) => i.severity === 'critical').length} critical, ${trace.issues.filter((i) => i.severity === 'major').length} major`)
    for (const i of trace.issues.filter((x) => x.severity !== 'minor').slice(0, 30)) out.push(`- ${i.severity} [${i.category}] ${i.message}`)
    writeFileSync(process.env.LA_OUT ?? 'logic-audit.txt', out.join('\n'))
    expect(seen.size).toBeGreaterThan(0)
  }, Number(process.env.LA_TIMEOUT_MS ?? 3_600_000))
})
