/**
 * CUP-RUN PLAYTEST HARNESS — a human-in-the-loop GM REPL over the real Career.
 *
 * Unlike the autopilot (a fixed heuristic policy), this lets a playtester make
 * his OWN decisions between checkpoints: each invocation loads the last save,
 * runs a decisions module the tester wrote for this beat, advances the calendar
 * to the next stop he asked for, then writes a save (loadable in the real app)
 * plus a digest of what the game told him (inbox, results, table, squad, cap).
 *
 * Self-skips unless CUP_RUN=1. Env:
 *   CUP_DIR      scratch dir (saves + digests); required
 *   CUP_NEW      team abbreviation → start a new career (summer takeover, as the app does)
 *   CUP_SEED     seed for a new career (default 1214)
 *   CUP_ACTIONS  absolute path of a module whose default export (career, h) runs before advancing
 *   CUP_UNTIL    stop condition: none | day:N | deadline | playoffs | offseason | stage:<name> |
 *                draft | camp | year:N | games:N  (always also stops at draft, a counter-offer,
 *                a firing, and the first resign / free-agency day of each summer)
 *   CUP_SLOT     save/digest name for this beat
 *   CUP_USERDATA if set, the save is also written to <dir>/saves/<slot>.json for the real app
 */
import { describe, expect, it } from 'vitest'
import { mkdirSync, writeFileSync, readFileSync, existsSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gzipSync, gunzipSync } from 'node:zlib'
import { validateModDatabase, loadModDatabase, modCareerStartYear } from '@data'
import { generateLeague } from '@data/generate'
import { Career } from '../career'

/* eslint-disable @typescript-eslint/no-explicit-any */
const DIR = process.env.CUP_DIR ?? ''
const MOD_DB = process.env.AP_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

const money = (n: number): string => `$${(n / 1e6).toFixed(2)}M`

export interface Helpers {
  log: (line: string) => void
  money: (n: number) => string
  squadTable: () => string
}

function loadCareer(): Career {
  if (process.env.CUP_NEW) {
    const seed = Number(process.env.CUP_SEED ?? 1214)
    const data = existsSync(MOD_DB)
      ? (() => {
          const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
          return loadModDatabase(db, { seed, startYear: modCareerStartYear(db, 'offseason') })
        })()
      : generateLeague({ seed })
    const abbr = process.env.CUP_NEW
    const team = [...data.teams.values()].find((t: any) => t.abbreviation === abbr) as any
    if (!team) throw new Error(`no team ${abbr}; have ${[...data.teams.values()].map((t: any) => t.abbreviation).join(' ')}`)
    const c = new Career(data, seed, team.id)
    c.startAtOffseason()
    return c
  }
  const buf = readFileSync(join(DIR, 'current.json.gz'))
  return Career.fromSnapshot(JSON.parse(gunzipSync(buf).toString('utf8')))
}

function squadTable(c: Career): string {
  const s = c.getSquad() as any
  const rows = [...s.rows].sort((a: any, b: any) => (a.position === 'G' ? 2 : a.position === 'D' ? 1 : 0) - (b.position === 'G' ? 2 : b.position === 'D' ? 1 : 0) || b.overall - a.overall)
  const L = [`Roster ${s.rosterCount} (dressed ${s.dressedCount}) · cap ${money(s.capUsed)} / ${money(s.salaryCap)}`]
  for (const r of rows) {
    const line = r.skater ? `${r.skater.gamesPlayed}gp ${r.skater.goals}-${r.skater.assists}-${r.skater.points} ${r.skater.plusMinus}` : r.goalie ? `${r.goalie.gamesPlayed}gp ${r.goalie.wins}W sv${r.goalie.savePct?.toFixed?.(3)} gaa${r.goalie.goalsAgainstAverage?.toFixed?.(2)}` : ''
    L.push(`  ${r.position.padEnd(2)} ${r.name.padEnd(24)} ${String(r.age).padStart(2)}y ovr ${r.overall} pot★${r.potentialStars ?? '?'} ${money(r.contract.salary)}×${r.contract.yearsRemaining} ${r.lineLabel ?? ''} mor${r.morale} ${r.injury ? `INJ(${r.injury.gamesRemaining ?? r.injury.days ?? '?'})` : ''} ${line} ${r.role ?? ''}`)
  }
  return L.join('\n')
}

describe.skipIf(!process.env.CUP_RUN)('cup run — playtester GM REPL', () => {
  it('runs one beat', async () => {
    if (!DIR) throw new Error('CUP_DIR required')
    mkdirSync(DIR, { recursive: true })
    const slot = process.env.CUP_SLOT ?? `beat-${Date.now()}`
    const out: string[] = []
    const log = (l: string): void => { out.push(l) }
    const t0 = Date.now()
    const c = loadCareer()
    const stateFile = join(DIR, 'state.json')
    const state: { seenNews: string[]; stopped: string[] } = existsSync(stateFile) && !process.env.CUP_NEW ? JSON.parse(readFileSync(stateFile, 'utf8')) : { seenNews: [], stopped: [] }
    const seen = new Set(state.seenNews)
    const stopped = new Set(state.stopped)
    log(`# ${slot} — loaded in ${((Date.now() - t0) / 1000).toFixed(0)}s · ${c.year} ${c.seasonPhase}`)

    // 1. The GM's own decisions for this beat.
    let mod: any = {}
    if (process.env.CUP_POLICY) mod = { ...(await import(pathToFileURL(process.env.CUP_POLICY).href)) }
    if (process.env.CUP_ACTIONS) {
      const act = await import(pathToFileURL(process.env.CUP_ACTIONS).href)
      mod = { ...mod, ...act }
      log('\n## Decisions')
      try { await mod.default(c, { log, money, squadTable: () => squadTable(c) } satisfies Helpers) }
      catch (e) { log(`!! actions threw: ${(e as Error).stack}`) }
    }

    // 2. Advance to the stop.
    const until = process.env.CUP_UNTIL ?? 'none'
    const startYear = c.year
    let games = 0
    const results: string[] = []
    const auto: string[] = []
    let lastResultKey = ''
    let pStart = -1
    let guard = 0
    let stopReason = until === 'none' ? 'no advance asked' : ''
    const once = (key: string): boolean => { if (stopped.has(key)) return false; stopped.add(key); return true }
    while (until !== 'none' && guard++ < 200000) {
      const d = c.getDashboard() as any
      const os = c.seasonPhase === 'offseason' ? (c.getOffseason() as any) : null
      // Hard stops — the GM decides these himself.
      if (d.gmFired && !d.reviewPending) { stopReason = 'FIRED'; break }
      if (c.draftPending()) { stopReason = 'draft on the clock'; break }
      if (d.counterOfferGate) { stopReason = `counter-offer gate: ${d.counterOfferGate}`; break }
      if (d.offerSheetGate) {
        // The GM's own call when the beat's decisions module has one; otherwise stop for him.
        const g = (c as any).offerSheetGate()
        const pick = mod.offerSheet ? mod.offerSheet(g, c) : undefined
        if (pick === 'match' || pick === 'decline') {
          const r = pick === 'match' ? c.matchOfferSheet(g.playerId) : c.declineOfferSheet(g.playerId)
          auto.push(`offer sheet ${g.playerId}: ${pick} (${r.message})`)
          if (!r.ok && pick === 'match') c.declineOfferSheet(g.playerId)
          continue
        }
        stopReason = `offer-sheet gate: ${d.offerSheetGate}`; break
      }
      if (os?.stage === 'resign' && once(`resign-${c.year}`)) { stopReason = 'resign window opened'; break }
      if (os?.stage === 'freeAgency' && once(`fa-${c.year}`)) { stopReason = 'free agency opened'; break }
      if (d.campPending && once(`camp-${c.year}`)) { stopReason = 'training camp'; break }
      if (d.deadlinePending && once(`deadline-${c.year}`)) { stopReason = 'deadline day'; break }
      if (d.reviewPending && once(`review-${c.year}`)) { stopReason = 'season review with the board'; break }
      // Requested stops.
      const [k, v] = until.split(':')
      if (k === 'day' && c.seasonPhase === 'regularSeason' && d.day >= Number(v)) { stopReason = `day ${d.day}`; break }
      if (k === 'playoffs' && c.seasonPhase === 'playoffs') { stopReason = 'playoffs'; break }
      if (k === 'offseason' && c.seasonPhase === 'offseason') { stopReason = 'offseason'; break }
      if (k === 'stage' && os?.stage === v) { stopReason = `stage ${v}`; break }
      if (k === 'year' && c.year >= Number(v)) { stopReason = `year ${c.year}`; break }
      if (k === 'games' && games >= Number(v)) { stopReason = `${games} games`; break }
      if (k === 'steps' && guard > Number(v)) { stopReason = `${v} steps`; break }
      if (k === 'series' && c.seasonPhase !== 'playoffs' && pStart >= 0) { stopReason = 'playoffs over'; break }
      if (k === 'series' && c.seasonPhase === 'playoffs') {
        const po = c.getPlayoffs() as any
        const mine = (po?.rounds ?? []).flatMap((r: any) => r.series).filter((s: any) => s.involvesUser)
        const done = mine.filter((s: any) => s.finished).length
        if (pStart < 0) pStart = done
        if (done > pStart) { stopReason = `series finished: ${mine.filter((s: any) => s.finished).map((s: any) => s.highSeed.abbr + '-' + s.lowSeed.abbr + ' ' + s.statusLabel).join(' / ')}`; break }
      }
      if (k === 'pgames' && c.seasonPhase === 'playoffs') {
        const po = c.getPlayoffs() as any
        const n = (po?.rounds ?? []).flatMap((r: any) => r.series).filter((s: any) => s.involvesUser).reduce((a: number, s: any) => a + s.games.length, 0)
        if (pStart < 0) pStart = n
        if (n - pStart >= Number(v)) { stopReason = `${n - pStart} playoff games`; break }
        if (po && !po.userAlive && n > pStart) { stopReason = 'eliminated'; break }
      }
      if (k === 'regular' && c.seasonPhase === 'regularSeason') { stopReason = 'regular season'; break }
      if (k === 'opener' && c.seasonPhase === 'regularSeason' && !d.campPending && !d.captainsPending) { stopReason = 'camp broken, before the opener'; break }

      // Soft gates: what a GM clicks through.
      if (d.captainsPending) {
        const sq = c.getSquad() as any
        const cap = [...sq.rows].filter((p: any) => p.position !== 'G').sort((a: any, b: any) => b.overall - a.overall)[0]
        c.setCaptain(cap.playerId); auto.push(`named ${cap.name} captain (gate)`)
      }
      if (d.staffMeetingDue) {
        const m = c.getStaffMeeting() as any
        const r = c.delegateStaffMeeting()
        auto.push(`staff meeting delegated: ${(m?.proposals ?? []).map((p: any) => p.title).join(' | ')} → ${r.summary}`)
      }
      if (d.scoutMeetingDue) { const r = c.delegateScoutMeeting(); auto.push(`scout meeting delegated → ${r.summary}`) }
      if (d.rosterStop) { const r = c.signEmergencyRoster() as any; auto.push(`emergency roster: ${r.message}`) }
      if (d.campPending) {
        const camp = c.getTrainingCamp() as any
        if (camp && (camp.campDay ?? 8) >= 8) {
          const ptos = camp.decisions.filter((x: any) => x.tryout && x.coachPlan === 'nhl').map((x: any) => ({ playerId: x.playerId, place: 'nhl' as const }))
          const r = c.submitTrainingCamp(ptos); auto.push(`broke camp on the coach's plan: ${r.notes.slice(0, 6).join('; ')}`)
        }
      }
      const inbox = c.getInbox() as any
      for (const it of (inbox.interactions ?? []).slice(0, 3)) {
        if (!it.options?.length) continue
        const pick = mod.answer ? mod.answer(it, c) : undefined
        const opt = it.options.find((o: any) => o.id === pick) ?? it.options[0]
        const r = c.respondToInteraction(it.id, opt.id)
        auto.push(`interaction [${it.kind}] ${it.playerName}: "${it.message.slice(0, 160)}" → "${opt.label}" (${r.message ?? ''})`)
      }
      if (c.seasonPhase === 'regularSeason') {
        const sq = c.getSquad() as any
        const healthy = sq.rows.filter((p: any) => !p.injury)
        const g = healthy.filter((p: any) => p.position === 'G').length
        const dd = healthy.filter((p: any) => p.position === 'D').length
        const f = healthy.length - g - dd
        if (g < 2 || dd < 6 || f < 12) {
          const ahl = (c.getAhlSquadView() as any)?.rows ?? []
          const want = g < 2 ? 'G' : dd < 6 ? 'D' : 'F'
          const cand = ahl.filter((p: any) => (want === 'F' ? p.position !== 'G' && p.position !== 'D' : p.position === want)).sort((a: any, b: any) => b.overall - a.overall)[0]
          if (cand) { const r = c.callUp(cand.playerId) as any; if (r.ok) auto.push(`recalled ${cand.name} (${cand.position} ${cand.overall}) for injuries`) }
          else { const r = c.signEmergencyCover() as any; if (r?.ok) auto.push(`emergency cover: ${r.message}`) }
        }
        if (sq.capUsed > sq.salaryCap) for (const p of sq.rows.filter((r: any) => r.injury)) { const r = c.placeOnLtir(p.playerId) as any; if (r.ok) auto.push(`LTIR ${p.name}`) }
      }
      if (d.deadlinePending) c.advanceDeadlineClock(9999, { force: true } as any)
      if (mod.onStep) { try { const note = mod.onStep(c); if (note) auto.push(note) } catch (e) { auto.push(`onStep threw ${(e as Error).message}`) } }

      try { c.step() } catch (e) { log(`!! step threw: ${(e as Error).stack?.split('\n').slice(0, 4).join(' | ')}`); stopReason = 'step threw'; break }
      const lr = (c.getDashboard() as any).lastResult
      if (lr) {
        const key = JSON.stringify(lr).slice(0, 200)
        if (key !== lastResultKey) { lastResultKey = key; games++; results.push(`${lr.awayAbbr} ${lr.awayGoals}@${lr.homeGoals} ${lr.homeAbbr}${lr.decidedBy && lr.decidedBy !== 'regulation' ? ' ' + lr.decidedBy : ''}`) }
      }
      if (c.year > startYear + 1) { stopReason = 'safety: two year rollovers'; break }
    }
    log(`\n## Stopped: ${stopReason} (${guard} steps, ${games} results)`)
    if (auto.length) { log('\n## Auto-handled while advancing'); for (const a of auto) log(`- ${a}`) }
    if (results.length) log(`\n## Results\n${results.join(' · ')}`)

    // 3. Digest — what the game told the GM.
    const d = c.getDashboard() as any
    log(`\n## ${d.date} · ${d.year} ${d.phase} day ${d.day}/${d.totalDays} · continue="${d.continueLabel}"${d.offseasonStageLabel ? ` · ${d.offseasonStageLabel}` : ''}`)
    const st = d.userTeam.standing
    log(`${d.userTeam.name}: ${st.wins}-${st.losses}-${st.overtimeLosses} ${st.points}pts GF${st.goalsFor} GA${st.goalsAgainst} · league #${d.userTeam.rank} conf #${d.userTeam.conferenceRank}${d.predictedRank ? ` · predicted #${d.predictedRank}` : ''}`)
    if (d.board) log(`Board: ${JSON.stringify(d.board).slice(0, 400)}`)
    if (d.staffBrief?.length) log(`Staff brief: ${d.staffBrief.join(' / ')}`)
    if (d.topArcs?.length) log(`Arcs: ${d.topArcs.map((a: any) => a.headline).join(' / ')}`)
    try {
      const odds = c.getPlayoffOdds() as any
      if (odds?.available) { const me = odds.rows.find((r: any) => r.isUser); log(`Playoff odds: ${me?.playoffPct}%`) }
    } catch { /* not in season */ }
    try {
      const sd = c.getStandings() as any
      for (const conf of sd.conferences) log(`${conf.name}: ${conf.rows.slice(0, 16).map((r: any, i: number) => `${i + 1}.${r.abbreviation} ${r.points}`).join(' ')}`)
    } catch { /* */ }
    if (c.seasonPhase === 'playoffs') { try { const po = c.getPlayoffs() as any; for (const r of po?.rounds ?? []) log(`Playoffs ${r.name}: ${r.series.map((s: any) => `${s.involvesUser ? '**' : ''}${s.highSeed.abbr}-${s.lowSeed.abbr} ${s.statusLabel}${s.involvesUser ? '**' : ''}`).join(' · ')}`) } catch (e) { log(`playoffs view err ${(e as Error).message}`) } }
    log('\n## Squad\n' + squadTable(c))
    const inbox = c.getInbox() as any
    const fresh = inbox.items.filter((n: any) => !seen.has(n.id))
    log(`\n## New inbox/news (${fresh.length})`)
    for (const n of fresh.slice(0, 80)) {
      seen.add(n.id)
      log(`- [${n.category}${n.channel ? '/' + n.channel : ''}] d${n.day} **${n.headline}** — ${n.body.replace(/\s+/g, ' ').slice(0, 420)}`)
    }
    for (const n of fresh.slice(80)) seen.add(n.id)
    try {
      const tv = c.getTrades() as any
      if (tv.incoming?.length) { log('\n## Incoming trade offers'); for (const o of tv.incoming) log(`- ${o.offerId} from ${o.receive?.teamName}: they give ${o.receive?.players?.map((p: any) => `${p.name}(${p.overall})`).join('+')} ${o.receive?.picks?.map((p: any) => p.label).join('+')} for ${o.give?.players?.map((p: any) => `${p.name}(${p.overall})`).join('+')} ${o.give?.picks?.map((p: any) => p.label).join('+')} ${o.blockedReason ?? ''}`) }
    } catch { /* */ }

    // 4. Save.
    const snap = JSON.stringify(c.exportSnapshot(`cup-${slot}`, new Date().toISOString()))
    writeFileSync(join(DIR, 'current.json.gz'), gzipSync(snap))
    if (process.env.CUP_USERDATA) {
      mkdirSync(join(process.env.CUP_USERDATA, 'saves'), { recursive: true })
      writeFileSync(join(process.env.CUP_USERDATA, 'saves', `cup-${slot}.json`), gzipSync(snap))
    }
    writeFileSync(stateFile, JSON.stringify({ seenNews: [...seen].slice(-6000), stopped: [...stopped] }))
    log(`\n(saved cup-${slot} · total ${((Date.now() - t0) / 1000).toFixed(0)}s)`)
    writeFileSync(join(DIR, `digest-${slot}.md`), out.join('\n'))
    appendFileSync(join(DIR, 'beats.log'), `${slot}\t${c.year}\t${c.seasonPhase}\t${stopReason}\n`)
    console.log(out.join('\n').slice(0, 3000))
    expect(true).toBe(true)
  }, 3_600_000)
})
