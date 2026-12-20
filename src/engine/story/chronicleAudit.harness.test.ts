/**
 * CHRONICLE AUDIT HARNESS — what does a long save REMEMBER, and what does it
 * tell the player about it? Sims N autopilot seasons, then dumps the memory
 * (chronicle kinds, record books, club record books, trade books, season
 * archives) next to every line the game wrote that cites history (records,
 * chases, milestones, trades re-graded, "first since", anniversaries).
 * Writes docs/autopilot/chronicle-audit-<tag>.md. Self-excluded:
 *
 *   CA_RUN=1 CA_SEASONS=4 CA_TAG=before npx vitest run \
 *     src/engine/story/chronicleAudit.harness.test.ts --no-file-parallelism
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import type { LeagueData } from '@data/generate'
import { validateModDatabase, loadModDatabase, modCareerStartYear } from '@data'
import { Career } from '../career/career'
import { runAutopilot } from '../career/autopilot/autopilot'

const SEED = Number(process.env.CA_SEED ?? 2029)
const SEASONS = Number(process.env.CA_SEASONS ?? 4)
const MOD_DB = process.env.CA_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

function loadLeague(): { data: LeagueData; source: string } {
  if (!process.env.CA_VANILLA && existsSync(MOD_DB)) {
    const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
    return { data: loadModDatabase(db, { seed: SEED, startYear: modCareerStartYear(db, 'offseason') }), source: `imported: ${db.meta?.name ?? 'nhl-ehm'}` }
  }
  return { data: generateLeague({ seed: SEED }), source: 'vanilla generated league' }
}

/** Lines that cite the save's memory. Matched loosely; the report lists them all. */
const HISTORY_RE = /record|on pace|chase|milestone|career (?:goal|point|game|shutout)|first time since|since \d{4}|years ago|anniversar|re-grade|the deal|trade tree|became|drafted with|franchise|all-time|history|streak/i

describe.skipIf(!process.env.CA_RUN)('chronicle audit', () => {
  it(`remembers ${SEASONS} season(s)`, () => {
    const { data, source } = loadLeague()
    const teamIdx = Math.min(3, data.league.teams.length - 1)
    const career = new Career(data, SEED, data.league.teams[teamIdx]!)
    career.startAtOffseason()
    const self = career as unknown as Record<string, unknown> & {
      pushNews: (...a: unknown[]) => unknown
      year: number; currentDay: number; phase: string
    }
    type Beat = { cat: string; head: string; body: string; year: number; day: number; phase: string; own: boolean }
    const beats: Beat[] = []
    const orig = self.pushNews.bind(career)
    self.pushNews = (...a: unknown[]) => {
      const refs = (a[3] ?? {}) as { teamId?: string; playerId?: string }
      const own = refs.teamId === (career.userTeamId as string) ||
        (refs.playerId !== undefined && (self.userTeam as { roster: string[] }).roster.some((r) => (r as string) === refs.playerId))
      beats.push({ cat: String(a[0]), head: String(a[1]), body: String(a[2]), year: self.year, day: self.currentDay, phase: self.phase, own })
      return orig(...a)
    }
    const t0 = Date.now()
    const trace = runAutopilot(career, { seasons: SEASONS, source })
    const secs = Math.round((Date.now() - t0) / 1000)

    const chron = self.chronicle as { events: Array<{ kind: string; year: number; userInvolved: boolean; headline: string }>; provenance: unknown[]; headToHead: unknown[] }
    const rec = self.recordsState as { singleSeason: Record<string, Array<{ value: number; playerName: string; teamAbbr: string; year: number }>>; career: Record<string, Array<{ value: number; playerName: string; year: number }>>; seasons: unknown[]; awards: unknown[]; retiredLegends: unknown[] }
    const cq = self.cq as { trades: Array<{ label: string; year: number; regrades: unknown[] }> }

    const L: string[] = []
    L.push(`# Chronicle audit: ${source}, seed ${SEED}, ${trace.meta.seasonsPlayed} seasons (${secs}s)`, '')
    L.push('## Chronicle events by kind', '', '| kind | all | user |', '|---|---:|---:|')
    const byKind = new Map<string, { n: number; u: number }>()
    for (const e of chron.events) {
      const k = byKind.get(e.kind) ?? { n: 0, u: 0 }
      k.n++; if (e.userInvolved) k.u++
      byKind.set(e.kind, k)
    }
    for (const [k, v] of [...byKind].sort((a, b) => b[1].n - a[1].n)) L.push(`| ${k} | ${v.n} | ${v.u} |`)
    L.push('', `provenance rows: ${chron.provenance.length}; head-to-head pairs: ${chron.headToHead.length}`)
    L.push(`season archives: ${rec.seasons.length}; awards: ${rec.awards.length}; legends: ${rec.retiredLegends.length}; user trade books (cq.trades): ${cq.trades.length}, re-graded: ${cq.trades.filter((t) => t.regrades.length > 0).length}`, '')
    L.push('## League single-season #1s', '')
    for (const [k, b] of Object.entries(rec.singleSeason)) {
      const top = b[0]
      L.push(`- ${k}: ${top ? `${top.value} ${top.playerName} (${top.teamAbbr} ${top.year})` : 'none'} · board ${b.length}`)
    }
    L.push('', '## Club record book (user club)', '')
    const info = career.getClubInfo() as unknown as { clubRecords?: { career: Array<{ label: string; value: string; name: string; year?: number }>; singleSeason: Array<{ label: string; value: string; name: string; year?: number }> } }
    for (const r of info.clubRecords?.singleSeason ?? []) L.push(`- season ${r.label}: ${r.value} ${r.name} ${r.year ?? ''}`)
    for (const r of info.clubRecords?.career ?? []) L.push(`- career ${r.label}: ${r.value} ${r.name}`)

    const hist = beats.filter((b) => HISTORY_RE.test(`${b.head} ${b.body}`))
    const histCat = new Map<string, number>()
    for (const b of hist) histCat.set(b.cat, (histCat.get(b.cat) ?? 0) + 1)
    L.push('', `## News that cites history: ${hist.length} of ${beats.length} beats`, '')
    L.push('| category | n |', '|---|---:|')
    for (const [k, n] of [...histCat].sort((a, b) => b[1] - a[1])) L.push(`| ${k} | ${n} |`)
    const chase = beats.filter((b) => /on pace|chase|closing in|ties? the|breaks? the|record/i.test(b.head))
    L.push('', `## Record headlines (${chase.length})`, '')
    for (const b of chase) L.push(`- ${b.year} d${b.day}${b.own ? ' **own**' : ''} [${b.cat}] ${b.head} :: ${b.body.slice(0, 220)}`)
    const tr = beats.filter((b) => /re-grade|years on|a year on|the deal|tree|drafted with/i.test(`${b.head} ${b.body}`) && b.cat === 'trade')
    L.push('', `## Trade hindsight lines (${tr.length})`, '')
    for (const b of tr.slice(0, 40)) L.push(`- ${b.year}${b.own ? ' **own**' : ''} ${b.head} :: ${b.body.slice(0, 240)}`)
    const since = beats.filter((b) => /first time since|since \d{4}|years ago|last (?:won|playoff)/i.test(`${b.head} ${b.body}`))
    L.push('', `## "Since / years ago" lines (${since.length})`, '')
    for (const b of since.slice(0, 40)) L.push(`- ${b.year} [${b.cat}] ${b.head} :: ${b.body.slice(0, 200)}`)

    // What the History screen now carries: the season chronicle and trade trees.
    const history = career.getHistory()
    L.push('', `## Season chronicle (${history.seasonStories?.length ?? 0} stories)`, '')
    for (const st of history.seasonStories ?? []) {
      L.push(`### ${st.label}${st.live ? ' (live)' : ''}: ${st.headline}`, '', st.summary, '')
      for (const b of st.beats) L.push(`- ${b.when}: ${b.text}`)
      L.push('')
    }
    const trees = history.tradeTrees ?? []
    L.push(`## Trade trees (${trees.length}; ${trees.filter((t) => t.userInvolved).length} yours)`, '')
    const walk = (n: { label: string; line: string; via?: string; children?: unknown[] }, d: number): void => {
      L.push(`${'  '.repeat(d)}- ${n.label}: ${n.line}${n.via ? ` [${n.via}]` : ''}`)
      for (const c of (n.children ?? []) as typeof n[]) walk(c, d + 1)
    }
    for (const t of trees.slice(0, 12)) {
      L.push(`### ${t.headline} (${t.when})`, '', t.verdict, '')
      for (const sd of t.sides) { L.push(`${sd.name}: ${sd.summary}`); for (const n of sd.nodes) walk(n, 1) }
      L.push('')
    }
    // Profile origin lines, league-wide sample.
    const origins: string[] = []
    const allPlayers = (self.data as { players: Map<string, { id: string; name: string }> }).players
    for (const p of allPlayers.values()) {
      if (origins.length >= 15) break
      let v: { tradeOrigin?: string } | null = null
      try { v = career.getPlayer(p.id) } catch { v = null }
      if (v?.tradeOrigin) origins.push(`- ${p.name}: ${v.tradeOrigin}`)
    }
    L.push(`## Profile origin lines (sample)`, '', ...origins, '')
    // Five/ten-years-on and history-fact news.
    L.push('## Trade anniversaries', '', ...beats.filter((n) => /years (on|later)|one that got away|Looking back/.test(n.head)).map((n) => `- ${n.year} [${n.cat}] ${n.head} :: ${n.body}`), '')

    mkdirSync(join(process.cwd(), 'docs', 'autopilot'), { recursive: true })
    writeFileSync(join(process.cwd(), 'docs', 'autopilot', `chronicle-audit-${process.env.CA_TAG ?? 'latest'}.md`), L.join('\n') + '\n')
    console.log(L.slice(0, 60).join('\n'))
    expect(trace.meta.seasonsPlayed).toBeGreaterThan(0)
  }, 3_600_000)
})
