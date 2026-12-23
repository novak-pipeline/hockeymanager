/**
 * SCREEN PROBE — the GM's screens against each other and against the state.
 *
 * Plays the real career with the autopilot GM and, every few steps and at
 * every phase/stage change, builds the views the screens render (dashboard,
 * squad, finances, standings, stats, inbox, trades, offseason, profiles…)
 * and checks what a GM would catch by eye: the cap figure differs between
 * two screens, a man is on two rosters or a retired man is on one, an age or
 * a contract year disagrees between the squad list and the profile, the same
 * mail arrives twice, or text leaks "undefined", "NaN", "[object Object]",
 * an unfilled {slot} or "1 games". Writes a findings report; not a gate.
 *
 * Run: SP_RUN=1 [SP_SEASONS=2] [SP_SEED=2029] [SP_TEAM=3] [SP_MOD_DB=path] [SP_OUT=file] [SP_EVERY=15]
 *      npx vitest run src/engine/career/autopilot/screenProbe.harness.test.ts --no-file-parallelism
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { loadModDatabase, validateModDatabase } from '@data'
import { generateFictionalWorld } from '@data/fictionalWorld'
import type { Player, Team } from '@domain'
import { Career } from '../career'
import { runAutopilot } from './autopilot'

const SEED = Number(process.env.SP_SEED ?? 2029)
const SEASONS = Number(process.env.SP_SEASONS ?? 2)
const EVERY = Number(process.env.SP_EVERY ?? 15)

/** Text a player must never see. */
const TEXT_TELLS: Array<[string, RegExp]> = [
  ['undefined', /\bundefined\b/],
  ['NaN', /\bNaN\b/],
  ['null word', /\bnull\b/],
  ['[object Object]', /\[object Object\]/],
  ['unfilled {slot}', /\{[a-zA-Z_]+\}/],
  ['Infinity', /\bInfinity\b/],
  ['"1 games"-style plural', /(?<![\d.,])\b1 (games|goals|assists|points|years|seasons|days|shots|wins|losses|starts|picks|players|weeks|months|nights|minutes|saves)\b/],
  ['"0 game"-style plural', /(?<![\d\-–.,:])\b(0|[2-9]|[1-9]\d) (game|goal|assist|point|year|day|start|pick|player|week)\b(?![-'’])/],
  ['negative money', /-\$\d|\$-\d/],
  ['doubled word', /\b(the|a|an|to|of|and|in|his|their|is|was|for)\s+\1\b/i],
  ['empty possessive', /(^|\s)'s\b/],
  ['raw rating in prose', /\boverall \d|\b\d{2} against \d{2}\b/],
  ['reversed range', /\b(\d+)[–-](\d+) (points|goals|assists|games|wins)\b/],
]

describe.skipIf(!process.env.SP_RUN)('screen probe', () => {
  it('the screens agree with each other and with the state', () => {
    const modPath = process.env.SP_MOD_DB
    const data = modPath && existsSync(modPath)
      ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(modPath, 'utf8'))), { seed: SEED })
      : generateFictionalWorld({ seed: SEED })
    const teamIdx = process.env.SP_TEAM != null ? Number(process.env.SP_TEAM) : Math.min(3, data.league.teams.length - 1)
    const career = new Career(data, SEED, data.league.teams[teamIdx]!)
    const issues = new Map<string, { n: number; samples: string[] }>()
    const flag = (kind: string, detail: string): void => {
      const e = issues.get(kind) ?? { n: 0, samples: [] }
      e.n++
      if (e.samples.length < (process.env.SP_SAMPLES ? Number(process.env.SP_SAMPLES) : 10) && !e.samples.includes(detail)) e.samples.push(detail)
      issues.set(kind, e)
    }
    const seenNews = new Map<string, string>() // headline+body → first where
    const seenNewsIds = new Set<string>()
    let step = 0
    let lastKey = ''

    const where = (c: Career): string => {
      const d = c.getDashboard()
      return `${d.year} ${d.phase}${d.offseasonStageLabel ? ` [${d.offseasonStageLabel}]` : ''} d${d.day} ${d.date}`
    }

    const sweepText = (screen: string, obj: unknown, at: string): void => {
      const walk = (v: unknown, path: string, depth: number): void => {
        if (depth > 9 || v == null) return
        if (typeof v === 'string') {
          if (v.length < 3 || /^[\w-]+$/.test(v)) return // ids, enums
          for (const [kind, re] of TEXT_TELLS) {
            const m = re.exec(v)
            if (m && kind === 'reversed range' && Number(m[1]) <= Number(m[2])) continue
            if (m) flag(`text: ${kind}`, `${at} ${screen}.${path}: "${v.slice(0, 160)}"`)
          }
          return
        }
        if (typeof v === 'number') {
          if (!Number.isFinite(v)) flag('number: NaN/Infinity in a view', `${at} ${screen}.${path} = ${v}`)
          return
        }
        if (Array.isArray(v)) { v.slice(0, 60).forEach((x, i) => walk(x, `${path}[${i}]`, depth + 1)); return }
        if (typeof v === 'object') for (const [k, x] of Object.entries(v as object)) walk(x, path ? `${path}.${k}` : k, depth + 1)
      }
      walk(obj, '', 0)
    }

    const probe = (c: Career): void => {
      const at = where(c)
      const cc = c as any
      const players: Map<string, Player> = cc.data.players
      const teams: Map<string, Team> = cc.data.teams

      // ── integrity: one man, one roster; no retired man on a roster ──
      const owner = new Map<string, string>()
      for (const [, t] of teams) {
        for (const pid of t.roster) {
          const p = players.get(pid as string)
          if (!p) { flag('state: roster id with no player', `${at} ${t.abbreviation} ${pid}`); continue }
          if (owner.has(pid as string)) flag('state: player on two rosters', `${at} ${p.name} on ${owner.get(pid as string)} and ${t.abbreviation}`)
          owner.set(pid as string, t.abbreviation)
          if ((p as any).retired) flag('state: retired man on a roster', `${at} ${p.name} ${t.abbreviation}`)
        }
      }

      for (const id of (cc.faPool ?? []) as string[]) {
        if (owner.has(id)) flag('state: free agent also on a roster', `${at} ${players.get(id)?.name ?? id} (on ${owner.get(id)})`)
      }
      for (const [, t] of teams) {
        if (t.tier === 'world' || !t.lines) continue
        const onRoster = new Set(t.roster.map((x) => x as string))
        const dressed = [...t.lines.forwards.flat(), ...t.lines.defensePairs.flat(), ...t.lines.goalies].map((x) => x as string).filter(Boolean)
        for (const id of dressed) {
          if (!onRoster.has(id)) flag('state: lineup slot holds a man not on the roster', `${at} ${t.abbreviation}: ${players.get(id)?.name ?? id}${players.get(id)?.retiredYear !== undefined ? ' (retired)' : ''}`)
        }
      }
      for (const w of (cc.waiverWire ?? []) as Array<{ playerId: string; fromTeamId: string }>) {
        const o = owner.get(w.playerId)
        const from = teams.get(w.fromTeamId)?.abbreviation
        if (o && o !== from) flag('state: man on waivers is on another roster', `${at} ${players.get(w.playerId)?.name} on ${o}, waived by ${from}`)
      }

      // ── views ──
      const views: Record<string, unknown> = {}
      const get = (name: string, f: () => unknown): any => {
        try { const v = f(); views[name] = v; return v } catch (e) { flag(`crash: ${name}`, `${at} ${(e as Error).message}`); return null }
      }
      const dash = get('dashboard', () => c.getDashboard())
      const squad = get('squad', () => c.getSquad())
      const fin = get('finances', () => c.getFinances())
      const standings = get('standings', () => c.getStandings())
      get('stats', () => c.getStats())
      const inbox = get('inbox', () => c.getInbox())
      get('trades', () => c.getTrades())
      get('offseason', () => c.getOffseason())
      get('tactics', () => c.getTactics())
      get('schedule', () => c.getSchedule())
      get('lockerRoom', () => c.getLockerRoom())
      get('calendar', () => c.getCalendarView())
      get('playoffs', () => c.getPlayoffs())
      get('medical', () => c.getMedical())
      get('development', () => c.getDevelopment())
      get('leadership', () => c.getLeadership())
      get('board', () => c.getBoard())
      get('faHub', () => c.getFaHub())
      get('draft', () => c.getDraft())
      get('scouting', () => c.getScouting())
      get('history', () => c.getHistory())
      get('squadPlanner', () => c.getSquadPlanner())
      get('waiverWire', () => c.getWaiverWire())
      get('rfaBoard', () => c.getRfaBoard())
      get('offseasonNeeds', () => c.getOffseasonNeeds())
      get('feed', () => c.getFeed())
      get('dataHub', () => c.getDataHubView())
      get('matchDayPreview', () => c.getMatchDayPreview())
      get('postgame', () => c.getPostgameReceipt())
      get('roleBoard', () => c.getRoleBoard())
      get('mediaCircuit', () => c.getMediaCircuit())
      get('leagueWire', () => c.getLeagueWire())
      get('gmProfile', () => c.getGMProfile())
      get('deadlineDay', () => c.getDeadlineDay())
      get('seasonReview', () => c.getSeasonReview())
      get('tentpoles', () => c.getTentpoles())
      get('practice', () => c.getPractice())
      get('rivalries', () => c.getRivalries())
      get('wrapped', () => c.getWrappedPending())
      get('combine', () => c.getCombine())
      get('draftLottery', () => c.getDraftLottery())
      get('draftRankings', () => c.getDraftRankings())
      get('trainingCamp', () => c.getTrainingCamp())
      if (step % (EVERY * 2) === 0) {
        const partner = [...teams.values()].find((t) => t.tier !== 'ahl' && t.tier !== 'world' && (t.id as string) !== (cc.userTeamId as string))
        if (partner) get('tradeTexts', () => (c as any).getTradeTexts(partner.id))
      }

      // ── cap: one number on every screen ──
      if (dash && squad && fin) {
        const figs: Array<[string, number]> = [['dashboard', dash.capUsed], ['squad header', squad.capUsed], ['finances', fin.capUsed]]
        if (dash.financesSummary?.capUsed != null) figs.push(['dashboard finance card', dash.financesSummary.capUsed])
        const lo = Math.min(...figs.map((f) => f[1])), hi = Math.max(...figs.map((f) => f[1]))
        if (hi - lo > 1000) flag('cross: cap used differs between screens', `${at} ${figs.map(([k, v]) => `${k} $${(v / 1e6).toFixed(2)}M`).join(' · ')}`)
      }
      // ── record: dashboard vs standings table ──
      if (dash?.userTeam?.standing && standings) {
        const flat: any[] = JSON.stringify(standings).includes('"rows"') ? collectRows(standings) : []
        const mine = flat.find((r) => r.teamId === dash.userTeam.teamId)
        const s = dash.userTeam.standing
        if (mine && (mine.wins !== s.wins || mine.losses !== s.losses || mine.points !== s.points)) {
          flag('cross: record differs dashboard vs standings', `${at} dash ${s.wins}-${s.losses} ${s.points}pts vs table ${mine.wins}-${mine.losses} ${mine.points}pts`)
        }
      }
      // ── squad rows vs the player and his profile ──
      if (squad) {
        let healthy = 0
        for (const r of squad.rows as any[]) {
          const p = players.get(r.playerId)
          if (!p) { flag('cross: squad row with no player', `${at} ${r.name}`); continue }
          if (!r.injury) healthy++
          if (r.age !== p.age) flag('cross: squad age != player age', `${at} ${p.name} ${r.age} vs ${p.age}`)
          if (r.contract.salary !== p.contract.salary) flag('cross: squad salary != contract', `${at} ${p.name}`)
          if (c.seasonPhase !== 'offseason' && r.contract.expiryYear - r.contract.yearsRemaining !== (cc.year as number) && r.contract.yearsRemaining > 0) {
            flag('cross: contract expiry vs years remaining', `${at} ${p.name} expires ${r.contract.expiryYear} with ${r.contract.yearsRemaining}y left in ${cc.year}`)
          }
          if (step % (EVERY * 4) === 0) {
            try {
              const prof: any = c.getPlayer(r.playerId)
              if (prof) {
                views[`profile:${p.name}`] = prof
                if (prof.age !== r.age) flag('cross: profile age != squad age', `${at} ${p.name} ${prof.age} vs ${r.age}`)
                const pc = prof.contract
                if (pc && (pc.salary !== r.contract.salary || pc.yearsRemaining !== r.contract.yearsRemaining)) {
                  flag('cross: profile contract != squad contract', `${at} ${p.name} $${pc.salary}/${pc.yearsRemaining}y vs $${r.contract.salary}/${r.contract.yearsRemaining}y`)
                }
              }
            } catch (e) { flag('crash: getPlayer', `${at} ${p.name} ${(e as Error).message}`) }
          }
        }
        if (c.seasonPhase === 'regularSeason' && healthy > 26) flag('state: user club over 26 healthy in season', `${at} ${healthy} healthy of ${squad.rosterCount}`)
      }
      // ── inbox: same mail twice; mail about players who don't exist ──
      if (inbox) {
        for (const n of inbox.items as any[]) {
          if (seenNewsIds.has(n.id)) continue
          seenNewsIds.add(n.id)
          const key = `${n.headline}␟${n.body}`
          const first = seenNews.get(key)
          if (first) flag('inbox: identical mail twice', `${at} "${n.headline}" (first ${first})`)
          else seenNews.set(key, `${n.year} d${n.day}`)
          if (n.playerId && !players.has(n.playerId)) flag('inbox: mail about a player who does not exist', `${at} "${n.headline}"`)
          if (n.year > (cc.year as number) + 1) flag('inbox: mail dated in the future', `${at} "${n.headline}" year ${n.year}`)
        }
      }
      for (const [name, v] of Object.entries(views)) {
        if (name === 'inbox') sweepText(name, { items: (v as any)?.items?.filter((n: any) => !seenNewsIds.has(`swept:${n.id}`)) }, at)
        else sweepText(name, v, at)
      }
      if (inbox) for (const n of inbox.items as any[]) seenNewsIds.add(`swept:${n.id}`)
    }

    const trace = runAutopilot(career, {
      seasons: SEASONS,
      source: 'screen probe',
      onStep: (c) => {
        step++
        const d = c.getDashboard()
        const key = `${d.phase}|${d.offseasonStageLabel ?? ''}`
        if (key !== lastKey || step % EVERY === 0) { lastKey = key; probe(c) }
      },
    })
    probe(career)

    const out: string[] = [`# Screen probe — seed ${SEED}, club ${career.getDashboard().userTeam.name}, ${trace.meta.seasonsPlayed} season(s), ${step} steps`, '']
    const sorted = [...issues.entries()].sort((a, b) => b[1].n - a[1].n)
    for (const [k, e] of sorted) {
      out.push(`## ${k} — ${e.n}x`)
      for (const s of e.samples) out.push(`- ${s}`)
      out.push('')
    }
    const crit = trace.issues.filter((i) => i.severity !== 'minor')
    out.push(`# Autopilot issues: ${crit.length} critical/major`)
    for (const i of crit.slice(0, 20)) out.push(`- [${i.severity}] ${i.season} d${i.day} ${i.category}: ${i.message}`)
    const text = out.join('\n')
    writeFileSync(process.env.SP_OUT ?? 'screen-probe.md', text)
    console.log(text.slice(0, 4000))
    expect(trace.meta.seasonsPlayed).toBeGreaterThan(0)
  }, Number(process.env.SP_TIMEOUT_MS ?? 3_600_000))
})

/** Every object with a teamId + wins found anywhere in a standings view. */
function collectRows(v: unknown, acc: any[] = []): any[] {
  if (Array.isArray(v)) v.forEach((x) => collectRows(x, acc))
  else if (v && typeof v === 'object') {
    const o = v as any
    if (typeof o.teamId === 'string' && typeof o.wins === 'number') acc.push(o)
    else for (const x of Object.values(o)) collectRows(x, acc)
  }
  return acc
}
