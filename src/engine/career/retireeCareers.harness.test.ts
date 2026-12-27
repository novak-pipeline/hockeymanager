/**
 * RETIRED PLAYERS ON STAFFS, over summers (docs/handoff/RETIREES-TO-STAFF.md): plays seasons and counts what becomes of
 * the men who stop: who gets a job, how long after, which job, where, how good he is at it, who moves up, who hears of it,
 * and what breaks. Runs only when asked:
 *
 *   RC_RUN=1 RC_SEED=2029 RC_SEASONS=10 RC_OUT=<file> [RC_SAVE=<file, gzip JSON to start from>] [RC_KEEP=<file to write the last save to>] \
 *     npx vitest run src/engine/career/retireeCareers.harness.test.ts
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

/* eslint-disable @typescript-eslint/no-explicit-any */
const SEED = Number(process.env.RC_SEED ?? 2029)
const SEASONS = Number(process.env.RC_SEASONS ?? 10)

const pct = (xs: number[], q: number): number => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * q))] ?? 0 }
const five = (xs: number[]): string => `n ${xs.length}, 10% ${pct(xs, 0.1)}, half ${pct(xs, 0.5)}, 90% ${pct(xs, 0.9)}, best ${xs.length ? Math.max(...xs) : 0}`
const bump = (r: Record<string, number>, k: string): void => { r[k] = (r[k] ?? 0) + 1 }

describe.skipIf(!process.env.RC_RUN)('retired players on staffs over summers', () => {
  it('counts', () => {
    let c: any
    if (process.env.RC_SAVE) c = Career.fromSnapshot(JSON.parse(gunzipSync(readFileSync(process.env.RC_SAVE)).toString('utf8')))
    else {
      const data = generateFictionalWorld({ seed: SEED })
      c = new Career(data as any, SEED, (data as any).league.teams[4]!)
    }
    const out: string[] = []
    const say = (s: string): void => { out.push(s); if (process.env.RC_OUT) writeFileSync(process.env.RC_OUT, out.join('\n')) }
    const abbr = (id: string): string => c.data.teams.get(id)?.abbreviation ?? id
    const men = (): Array<{ m: any; tid: string }> => {
      const all: Array<{ m: any; tid: string }> = []
      for (const [tid, ts] of c.teamStaffMap) for (const m of [ts.headCoach, ts.assistantGM, ...ts.assistantCoaches, ...ts.scouts, ...ts.physios]) all.push({ m, tid })
      // (a general manager is a persona, not a staff man: he has no rating)
      for (const [tid, g] of c.gmPersonas) if (g.formerPlayerId !== undefined && tid !== c.userTeamId) all.push({ m: { name: g.name, role: 'gm', formerPlayerId: g.formerPlayerId, gm: true }, tid })
      return all
    }
    const last = new Map<string, string>()
    const first = new Map<string, { year: number; role: string; tid: string; rating: number }>()
    const moves: Record<string, number> = {}
    const faults: Record<string, number> = {}
    const faultSeen = new Set<string>()
    const news: string[] = []
    const newsSeen = new Set<string>()
    let start = true
    const fault = (kind: string, id: string, note: string): void => {
      if (faultSeen.has(`${kind}|${id}`)) return
      faultSeen.add(`${kind}|${id}`); bump(faults, kind)
      if (faults[kind]! <= 5) say(`  FAULT ${c.year} ${kind}: ${note}`)
    }
    const look = (x: any): void => {
      c = x
      const now = new Map<string, string>()
      for (const { m, tid } of men()) {
        const id = m.formerPlayerId as string | undefined
        if (id === undefined) continue
        const p = x.data.players.get(id)
        if (now.has(id)) fault('two jobs at once', id, `${m.name} ${now.get(id)} and ${abbr(tid)} ${m.role}`)
        now.set(id, `${abbr(tid)} ${m.role}`)
        if (x.staffDesk.market.some((k: any) => k.formerPlayerId === id)) fault('employed and on the market', id, m.name)
        if (!p) fault('player record gone', id, m.name)
        else {
          if (p.retiredYear === undefined) fault('still a player', id, m.name)
          if (!m.gm && p.faceId !== undefined && m.faceId !== p.faceId) fault('face lost', id, m.name)
          if (p.name !== m.name) fault('name differs', id, `${m.name} / ${p.name}`)
        }
        if (!m.gm && m.demeanor === undefined) fault('no temper on file', id, m.name)
      }
      for (const [id, job] of now) {
        const was = last.get(id)
        if (was === job) continue
        const p = x.data.players.get(id)
        const m = men().find((k) => k.m.formerPlayerId === id)!
        if (!first.has(id) && !start) first.set(id, { year: x.year, role: m.m.role, tid: m.tid, rating: m.m.rating })
        if (was !== undefined) bump(moves, `${was.split(' ')[1]} -> ${m.m.role}${was.split(' ')[0] === abbr(m.tid) ? ', same club' : ', new club'}`)
        if (!start) say(`  ${x.year} ${p?.name} (${p?.position}, retired ${p?.retiredYear}, ${x.careerTotalsOf(id).gamesPlayed} gp, peak-club ${x.aiClubsOf(p).map(abbr).join('/')}): ${was ?? 'no job'} -> ${job}, rating ${m.m.rating}, judgment ${m.m.judgment}`)
        last.set(id, job)
      }
      for (const [id, job] of [...last]) if (!now.has(id)) { bump(moves, `${job.split(' ')[1]} -> out of work`); last.delete(id) }
      const seekers = x.staffDesk.market.filter((k: any) => k.formerPlayerId !== undefined && x.retiredMen(10).some((p: any) => p.id === k.formerPlayerId))
      if (seekers.length > 0 && x.offseason) for (const k of seekers) {
        if (x.getRetireeMarket().rows.some((r: any) => r.playerId === k.formerPlayerId)) fault('listed twice on the job market', k.formerPlayerId, k.name)
      }
      for (const n of x.news) {
        if (newsSeen.has(n.id)) continue
        newsSeen.add(n.id)
        if (!start && n.playerId && x.data.players.get(n.playerId)?.retiredYear !== undefined && /coach|scout|staff|bench|assistant|front office|adviser|GM\b/i.test(`${n.headline} ${n.body}`)) news.push(`${x.year} ${n.dateISO ?? ''}${n.digest ? ' (digest)' : ''} ${n.headline} | ${n.body.replace(/\n/g, ' / ')}`)
      }
      start = false
    }
    const y0 = c.year
    const t0 = Date.now()
    look(c)
    if (SEASONS > 0) runAutopilot(c, { seasons: SEASONS, source: 'retirees', onStep: look })
    const retired = [...c.data.players.values()].filter((p: any) => p.retiredYear !== undefined)
    const perYear: Record<string, number> = {}
    const named: Record<string, number> = {}
    for (const p of retired as any[]) if (p.retiredYear >= y0) { bump(perYear, p.retiredYear); if (c.careerTotalsOf(p.id).gamesPlayed >= 150) bump(named, p.retiredYear) }
    say(`retired by year ${JSON.stringify(perYear)}; with 150 games or more ${JSON.stringify(named)}`)
    const tracks: Record<string, number> = {}
    for (const p of c.retiredMen(99)) bump(tracks, c.retireePlanOf(p).track)
    say(`what they want ${JSON.stringify(tracks)}`)
    const wait: Record<string, number> = {}; const jobs: Record<string, number> = {}; let back = 0; let mine = 0
    for (const [id, f] of first) {
      const p = c.data.players.get(id)
      bump(wait, String(f.year - p.retiredYear)); bump(jobs, f.role)
      if ([...c.aiClubsOf(p), ...(c.gamesForUs(p) > 0 ? [c.userTeamId] : [])].includes(f.tid)) back++
      if (f.tid === c.userTeamId) mine++
    }
    say(`first jobs ${first.size}: seasons after ${JSON.stringify(wait)}, job ${JSON.stringify(jobs)}, at a club he played for ${back}, with the GM ${mine}`)
    say(`moves ${JSON.stringify(moves)}`)
    for (const role of ['headCoach', 'assistantGM', 'assistantCoach', 'scout']) {
      const xs = men().filter((k) => k.m.role === role)
      say(`${role}: former players rating ${five(xs.filter((k) => k.m.formerPlayerId).map((k) => k.m.rating))}; everybody else ${five(xs.filter((k) => !k.m.formerPlayerId).map((k) => k.m.rating))}`)
      say(`${role}: former players judgment ${five(xs.filter((k) => k.m.formerPlayerId).map((k) => k.m.judgment))}; everybody else ${five(xs.filter((k) => !k.m.formerPlayerId).map((k) => k.m.judgment))}`)
    }
    const top = (retired as any[]).filter((p) => p.retiredYear >= y0 - 10).map((p) => ({ p, t: c.careerTotalsOf(p.id) })).sort((a, b) => b.t.points - a.t.points).slice(0, 15)
    for (const { p, t } of top) say(`STAR ${p.name} (${p.position}) ${t.gamesPlayed} gp ${t.points} pts, retired ${p.retiredYear}, wants ${c.retireePlanOf(p).track}, now ${last.get(p.id) ?? 'no job'}`)
    say(`former players working now: ${last.size}; general managers ${men().filter((k) => k.m.gm).length}; staff sizes ${JSON.stringify(Object.fromEntries(['assistantCoach', 'scout'].map((r) => [r, five([...c.teamStaffMap].map(([, ts]: any) => (r === 'scout' ? ts.scouts : ts.assistantCoaches).length))])))}`)
    for (const i of c.interactions) if (i.kind === 'oldHand') say(`RANG ${i.year} ${c.data.players.get(i.playerId)?.name}: ${i.message} => ${i.chosenOptionId}: ${i.outcome}`)
    say(`faults ${JSON.stringify(faults)}`)
    say(`news ${news.length}`)
    for (const n of news) say(`NEWS ${n}`)
    say(`done in ${Math.round((Date.now() - t0) / 1000)} s`)
    if (process.env.RC_KEEP) writeFileSync(process.env.RC_KEEP, gzipSync(JSON.stringify(c.exportSnapshot('rc', new Date(0).toISOString()))))
    expect(out.length).toBeGreaterThan(0)
  }, 14_400_000)
})
