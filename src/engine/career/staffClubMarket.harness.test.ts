/**
 * Season harness for the one staff market (docs/STAFF-CONTRACTS.md, "One market for everybody"): plays seasons and prints who was
 * hired, when, from where, how long men stay on the list, and whether staff quality spreads between clubs. It reads the staffs
 * themselves, so it runs on any version of the engine. Runs only when asked:
 *
 *   SM_RUN=1 SM_SEED=2029 SM_SEASONS=5 [SM_TIERS=1] SM_OUT=<file> [SM_SAVES=<dir>] npx vitest run src/engine/career/staffClubMarket.harness.test.ts
 */
import { describe, expect, it } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { applyTiers } from '@engine/league/tiers'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

/* eslint-disable @typescript-eslint/no-explicit-any */
const SEED = Number(process.env.SM_SEED ?? 2029)
const SEASONS = Number(process.env.SM_SEASONS ?? 5)
const ROLES = ['headCoach', 'assistantGM', 'assistantCoach', 'scout', 'physio'] as const
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const band = (r: number): 'good' | 'average' | 'weak' => (r >= 65 ? 'good' : r >= 52 ? 'average' : 'weak')
const days = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
/** Days of the hiring season (mid April to the end of September) between two dates: hardly anybody is hired in the winter. */
const openDays = (a: string, b: string): number => { let n = 0; for (let t = Date.parse(a); t < Date.parse(b); t += 86_400_000) { const d = new Date(t).toISOString().slice(5, 10); if (d >= '04-15' && d < '10-01') n++ } return n }
const med = (xs: number[]): number => (xs.length ? [...xs].sort((a, b) => a - b)[xs.length >> 1]! : NaN)

describe.skipIf(!process.env.SM_RUN)('one staff market over seasons', () => {
  it('plays', () => {
    const data = generateFictionalWorld({ seed: SEED })
    if (process.env.SM_TIERS) applyTiers(data)
    const c: any = new Career(data, SEED, data.league.teams[4]!)
    const out: string[] = [`seed ${SEED}${process.env.SM_TIERS ? ', two divisions' : ''}, ${SEASONS} seasons`]
    const say = (s: string): void => { out.push(s); if (process.env.SM_OUT) writeFileSync(process.env.SM_OUT, out.join('\n')) }
    const men = (t: string): any[] => { const q = c.getTeamStaff(t); return [q.headCoach, q.assistantGM, ...q.assistantCoaches, ...q.scouts, ...q.physios] }
    const market = (): any[] => [...c.staffDesk.market, ...(c.coachMarket ?? []).map((e: any) => e.coach)]
    type Seat = { club: string; role: string; rating: number; name: string }
    const read = (): Map<string, Seat> => {
      const m = new Map<string, Seat>()
      for (const t of c.data.league.teams) for (const x of men(t)) {
        if (m.has(x.id)) say(`TWO STAFFS ${x.id} ${x.name} ${m.get(x.id)!.club} ${t}`)
        m.set(x.id, { club: t, role: x.role, rating: x.rating, name: x.name })
      }
      return m
    }
    const by: Record<string, Record<string, number>> = {}
    const src: Record<string, Record<string, number>> = {}
    const wait: Record<string, number[]> = { good: [], average: [], weak: [] }
    const open: Record<string, number[]> = { good: [], average: [], weak: [] }
    const unhired: Record<string, number> = { good: 0, average: 0, weak: 0 }
    const listed = new Map<string, { on: string; m: any }>()
    const sizes: Record<string, number[]> = {}
    let was = read()
    let last = c.todayISO()
    const seenNews = new Set<string>(c.news.map((n: any) => n.id))
    let mails: Record<string, number> = {}
    let lost = 0
    let empty = 0
    let photo = ''
    let year = c.year
    let clock = performance.now()
    let cpu = process.cpuUsage()
    // What the market itself costs, whatever else the machine is doing.
    let spent = 0
    for (const k of ['tickStaffMarket', 'closeClubChairs', 'runLeagueStaffMoves']) {
      const run = c[k]?.bind(c)
      if (run) c[k] = (...a: unknown[]) => { const t = performance.now(); try { return run(...a) } finally { spent += performance.now() - t } }
    }
    const quality = (): string => {
      const means = c.data.league.teams.map((t: string) => { const x = men(t); return x.reduce((s, m) => s + m.rating, 0) / x.length }) as number[]
      const mean = means.reduce((s, x) => s + x, 0) / means.length
      const sd = Math.sqrt(means.reduce((s, x) => s + (x - mean) ** 2, 0) / means.length)
      const role = (r: string): string => { const xs = c.data.league.teams.flatMap((t: string) => men(t).filter((m) => m.role === r).map((m) => m.rating)) as number[]; return `${r} ${(xs.reduce((s, x) => s + x, 0) / xs.length).toFixed(1)}` }
      return `mean ${mean.toFixed(1)} sd ${sd.toFixed(2)} best ${Math.max(...means).toFixed(1)} worst ${Math.min(...means).toFixed(1)} | ${ROLES.map(role).join(', ')} | men ${c.data.league.teams.reduce((s: number, t: string) => s + men(t).length, 0)}`
    }
    const size = (): string => { const raw = JSON.stringify(c.exportSnapshot('x', new Date(0).toISOString())); return `save ${(raw.length / 1e6).toFixed(2)} MB raw, ${(gzipSync(raw).length / 1e6).toFixed(2)} MB gz, staff desk ${(JSON.stringify([c.staffDesk, c.coachMarket]).length / 1e3).toFixed(0)} kB` }
    say(`opening: ${quality()}; ${size()}`)
    const step = (): void => {
      const today = c.todayISO()
      const now = read()
      const month = MONTHS[Number(today.slice(5, 7)) - 1]!
      for (const [id, s] of now) {
        const before = was.get(id)
        if (before && before.club === s.club && before.role === s.role) continue
        if (s.club === (c.userTeamId as string)) { listed.delete(id); continue }
        const from = listed.get(id)
        const kind = from ? 'market' : before ? 'other club' : id.startsWith('retiree') || c.staffDesk && men(s.club).find((m) => m.id === id)?.formerPlayerId ? 'former player' : 'new man'
        ;(by[s.role] ??= {})[month] = (by[s.role]![month] ?? 0) + 1
        ;(src[s.role] ??= {})[kind] = (src[s.role]![kind] ?? 0) + 1
        if (from) { wait[band(s.rating)]!.push(days(from.on, today)); open[band(s.rating)]!.push(openDays(from.on, today)); listed.delete(id) }
        // Let go and signed between two looks at the calendar (a few days, in the summer up to some weeks): he hardly waited.
        else if (kind === 'other club') { wait[band(s.rating)]!.push(0); open[band(s.rating)]!.push(0) }
      }
      const on = new Set<string>()
      for (const m of market()) { on.add(m.id); if (!listed.has(m.id)) listed.set(m.id, { on: today, m }); if (now.has(m.id)) say(`ON STAFF AND MARKET ${m.id}`) }
      for (const [id, l] of listed) if (!on.has(id) && !now.has(id)) { unhired[band(l.m.rating)]!++; listed.delete(id) }
      for (const [id, s] of was) if (!now.has(id) && !on.has(id) && !id.startsWith('cover-') && !id.startsWith('caretaker-')) { lost++; if (process.env.SM_LOUD) say(`  gone ${today} ${s.role} ${s.rating} ${id}`) }
      for (const r of ROLES) (sizes[r] ??= []).push(market().filter((m) => m.role === r).length)
      for (const t of c.data.league.teams) { const q = c.getTeamStaff(t); if (c.seasonPhase === 'regularSeason' && q.assistantCoaches.length * q.scouts.length * q.physios.length === 0) empty++ }
      for (const n of c.news) {
        if (seenNews.has(n.id)) continue
        seenNews.add(n.id)
        if (n.action?.screen === 'jobMarket' || n.action?.screen === 'staffDeals') { mails[n.action.screen] = (mails[n.action.screen] ?? 0) + 1; if (n.action.screen === 'jobMarket') say(`  MAIL ${today}: ${n.headline} / ${n.body.replace(/\n+/g, ' / ')}`) }
      }
      was = now
      last = today
      if (c.year !== year && c.seasonPhase === 'regularSeason') {
        const used = process.cpuUsage(cpu)
        say(`${c.year} opens after ${((performance.now() - clock) / 1000).toFixed(0)} s (${((used.user + used.system) / 1e6).toFixed(0)} s of processor, ${(spent / 1000).toFixed(2)} s in the staff market): ${quality()}; ${size()}; staff mails ${JSON.stringify(mails)}`)
        const ids = c.data.league.teams.flatMap((t: string) => men(t).map((m) => m.id))
        expect(new Set(ids).size).toBe(ids.length)
        for (const t of c.data.league.teams) for (const m of men(t)) expect(m.contract, m.name).toBeTruthy()
        if (process.env.SM_SAVES) { mkdirSync(join(process.env.SM_SAVES, 'saves'), { recursive: true }); writeFileSync(join(process.env.SM_SAVES, 'saves', `market-${c.year}.json`), JSON.stringify(c.exportSnapshot(`market-${c.year}`, new Date(0).toISOString()))) }
        year = c.year; mails = {}; clock = performance.now(); cpu = process.cpuUsage(); spent = 0
      }
      if (process.env.SM_SAVES && today.slice(5, 7) === '07' && today.slice(0, 4) !== photo) { photo = today.slice(0, 4); mkdirSync(join(process.env.SM_SAVES, 'saves'), { recursive: true }); writeFileSync(join(process.env.SM_SAVES, 'saves', `july-${today.slice(0, 4)}.json`), JSON.stringify(c.exportSnapshot('july', new Date(0).toISOString()))) }
    }
    try { runAutopilot(c, { seasons: SEASONS, source: 'staffMarket', onStep: step }) } finally {
      say('hires at the other clubs by job and month')
      for (const r of ROLES) say(`  ${r}: ${MONTHS.map((m) => `${m} ${by[r]?.[m] ?? 0}`).join(' ')} | from ${JSON.stringify(src[r] ?? {})}`)
      say('days on the list before another club signed him (median, p90, n), and how many left it unsigned')
      for (const k of ['good', 'average', 'weak']) { const xs = [...wait[k]!].sort((a, b) => a - b); say(`  ${k}: median ${med(xs)} p90 ${xs[Math.floor(xs.length * 0.9)] ?? '-'} n ${xs.length}; unsigned ${unhired[k]}; days of the hiring season: median ${med(open[k]!)}, within 30 days ${Math.round((open[k]!.filter((x) => x <= 30).length / Math.max(1, open[k]!.length)) * 100)} %`) }
      say('stored men on the list (low, median, high)')
      for (const r of ROLES) { const xs = sizes[r] ?? []; say(`  ${r}: ${Math.min(...xs)} ${med(xs)} ${Math.max(...xs)}`) }
      say(`men who left a staff and are on no list: ${lost}; empty rooms in season: ${empty}; last day ${last}`)
    }
  }, 3_600_000)
})
