/**
 * MOOD OVER A SEASON: what morale does at a well-run club, one the GM sims past
 * and one he runs into the ground, how many talks a week reach his desk, and
 * whether the league's scoring and standings spread stay put. Sims seasons, so
 * it self-skips; run one style and seed at a time:
 *   MOOD_RUN=1 MOOD_STYLE=well|neglect|chaos MOOD_SEED=2029 MOOD_OUT=x.txt \
 *     npx vitest run src/engine/career/mood.harness.test.ts --no-file-parallelism --maxWorkers=1
 */
import { describe, expect, it } from 'vitest'
import { appendFileSync, writeFileSync } from 'node:fs'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { toneDelta } from '@engine/league/interactions'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'
import { personalityArchetype } from './personalityType'

/* eslint-disable @typescript-eslint/no-explicit-any */
const SEED = Number(process.env.MOOD_SEED ?? 2029)
const SEASONS = Number(process.env.MOOD_SEASONS ?? 1)
const STYLE = (process.env.MOOD_STYLE ?? 'well') as 'well' | 'neglect' | 'chaos'

/** The words the screens print (renderer/components/format.ts moraleWord). */
const BANDS: Array<[string, number]> = [['Miserable', 25], ['Unhappy', 40], ['Unsettled', 55], ['Content', 70], ['Happy', 85], ['Delighted', 101]]
const bandOf = (m: number): string => BANDS.find(([, hi]) => m < hi)![0]
const pct = (n: number, d: number): string => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`
const sd = (xs: number[]): number => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length)
}

/** The mood a chaotic GM makes: shuffled lines, benched talent, a sacked coach, passed-around letters. */
function wreck(c: any, day: number, done: Set<string>): void {
  const once = (k: string, fn: () => void): void => { if (!done.has(k)) { done.add(k); try { fn() } catch { /* the league said no */ } } }
  const week = Math.floor(day / 7)
  const team = c.userTeam
  once(`mode|${c.year}`, () => c.setLineManagementMode('fillGaps'))
  once(`lines|${c.year}|${week}`, () => {
    const l = structuredClone(team.lines)
    // Fourth line up, first line down; pairs turned over: every week.
    l.forwards.reverse()
    l.defensePairs.reverse()
    c.setLines(l)
  })
  once(`scratch|${c.year}|${Math.floor(day / 21)}`, () => {
    const best = team.roster.map((id: any) => c.data.players.get(id)).filter((p: any) => p && p.position !== 'G' && !p.injuryStatus)
      .sort((a: any, b: any) => b.composites.overall - a.composites.overall)
    const pick = best[week % 6]
    if (pick) { c.toggleScratchPlayer(pick.id); done.add(`sat|${pick.id}`) }
  })
  if (day > 60) once(`coach|${c.year}`, () => c.fireCoach())
  if (day > 30) once(`capt|${c.year}|${Math.floor(day / 45)}`, () => {
    const sk = team.roster.filter((id: any) => c.data.players.get(id)?.position !== 'G')
    c.setCaptain(sk[(week * 5) % sk.length])
  })
}

describe.skipIf(!process.env.MOOD_RUN)('mood over a season', () => {
  it(`${STYLE} club`, () => {
    const data = generateFictionalWorld({ seed: SEED })
    const career = new Career(data, SEED, data.league.teams[3]!)
    const c = career as any
    const t0 = Date.now()

    // Personality mix, club by club, on day one.
    const volatile: number[] = []
    const mix: Record<string, number> = {}
    let men = 0
    for (const tid of data.league.teams) {
      const r = data.teams.get(tid)!.roster.map((id) => data.players.get(id)!)
      volatile.push(r.filter((p) => personalityArchetype(p).key === 'volatile').length / r.length)
      for (const p of r) { const k = personalityArchetype(p).key; mix[k] = (mix[k] ?? 0) + 1; men++ }
    }

    const real = c.respondToInteraction.bind(career)
    if (STYLE === 'neglect') c.respondToInteraction = () => ({ ok: false })
    const seen = new Map<string, { kind: string; week: string; msg: string; day: number; cause: string }>()
    const bands: Record<string, number> = {}
    const byMonth = new Map<string, number[]>()
    const ai: number[] = []
    const userAll: number[] = []
    const room: number[] = []
    let lastWeek = ''
    const goals: string[] = []
    const weeks = new Set<string>()
    const done = new Set<string>()
    let leagueDone = -1
    const memKinds: Record<string, number> = {}
    const memSeen = new Set<string>()
    const notes: string[] = []
    const newsSeen = new Set<string>()

    runAutopilot(career, {
      seasons: SEASONS, source: 'vanilla',
      onStep: () => {
        const day = c.currentDay as number
        const inSeason = career.seasonPhase === 'regularSeason'
        if (!inSeason) {
          if (career.seasonPhase === 'playoffs' && leagueDone !== career.year) {
            leagueDone = career.year
            const st = [...c.standings.values()] as any[]
            const gp = st.reduce((n, s) => n + s.gamesPlayed, 0)
            const gf = st.reduce((n, s) => n + s.goalsFor, 0)
            const u = c.standings.get(c.userTeamId)
            goals.push(`${career.year}: goals per team-game ${(gf / gp).toFixed(3)}, points spread sd ${sd(st.map((s) => s.points)).toFixed(1)}, user points ${u?.points}`)
          }
          return
        }
        const week = `${career.year}|${Math.floor(day / 7)}`
        weeks.add(week)
        for (const i of c.interactions as any[]) {
          if (i.year !== career.year || seen.has(i.id) || i.kind === 'roleChange' || i.byGm) continue
          seen.set(i.id, { kind: i.kind + (i.scene ? '/scene' : ''), week: `${i.year}|${Math.floor(i.day / 7)}`, msg: i.message, day: i.day, cause: i.cause ?? '' })
        }
        for (const id of c.userTeam.roster) {
          for (const m of c.data.players.get(id)?.moraleMemory ?? []) {
            const k = `${id}|${m.kind}|${m.date}`
            if (!memSeen.has(k)) { memSeen.add(k); memKinds[m.kind] = (memKinds[m.kind] ?? 0) + 1 }
          }
        }
        for (const n of c.news as any[]) {
          if (!n.moodCause || newsSeen.has(n.id)) continue
          newsSeen.add(n.id)
          notes.push(`d${n.day} ${n.headline} | ${n.body}`)
        }
        if (STYLE === 'well') {
          for (const i of (c.interactions as any[]).filter((x) => x.status === 'open')) {
            const p = c.data.players.get(i.playerId)
            const tones = i.options.map((o: any) => o.tone)
            const best = new Set(tones).size > 1 && p
              ? [...i.options].filter((o: any) => o.tone !== 'promise').sort((a: any, b: any) => toneDelta(b.tone, p.personality) - toneDelta(a.tone, p.personality))[0]
              : i.options[0]
            if (best) real(i.id, best.id)
          }
        }
        if (STYLE === 'chaos') {
          for (const i of (c.interactions as any[]).filter((x) => x.status === 'open')) {
            real(i.id, (i.options.find((o: any) => o.tone === 'dismissive') ?? i.options[i.options.length - 1]).id)
          }
          wreck(c, day, done)
        }
        // MOOD_SAVE=<file> MOOD_SAVE_DAY=<n>: the career as it stands that day, to open in the built app.
        if (process.env.MOOD_SAVE && day >= Number(process.env.MOOD_SAVE_DAY ?? 75) && !done.has('saved')) {
          done.add('saved')
          writeFileSync(process.env.MOOD_SAVE, JSON.stringify(career.exportSnapshot('mood', new Date(0).toISOString())))
          if (process.env.MOOD_SAVE_ONLY) throw new Error('saved')
        }
        if (week === lastWeek || day < 14) return
        lastWeek = week
        for (const tid of c.data.league.teams) {
          const ms = c.data.teams.get(tid).roster.map((id: any) => c.data.players.get(id)?.morale ?? 60)
          if (tid === c.userTeamId) {
            for (const m of ms) { bands[bandOf(m)] = (bands[bandOf(m)] ?? 0) + 1; userAll.push(m) }
            const mk = `${career.year} m${Math.floor(day / 30)}`
            byMonth.set(mk, [...(byMonth.get(mk) ?? []), ...ms])
            room.push(c.lockerRooms.get(tid)?.roomMorale ?? 50)
          } else ai.push(...ms)
        }
      },
    })

    const perWeek = new Map<string, number>()
    for (const s of seen.values()) perWeek.set(s.week, (perWeek.get(s.week) ?? 0) + 1)
    const counts = [...weeks].map((w) => perWeek.get(w) ?? 0)
    // Any seven days in a row, not calendar weeks.
    const days = [...seen.values()].map((s) => s.day).sort((a, b) => a - b)
    const worst7 = SEASONS === 1 ? Math.max(0, ...days.map((d) => days.filter((x) => x >= d && x < d + 7).length)) : -1
    const kinds: Record<string, number> = {}
    for (const s of seen.values()) { const k = s.cause ? `${s.kind}:${s.cause}` : s.kind; kinds[k] = (kinds[k] ?? 0) + 1 }
    const total = userAll.length
    const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)
    const vs = [...volatile].sort((a, b) => a - b)
    const lines = [
      `== ${process.env.MOOD_TAG ?? ''} ${STYLE} seed ${SEED} (${((Date.now() - t0) / 1000).toFixed(0)}s)`,
      `mood: ${BANDS.map(([b]) => `${b} ${pct(bands[b] ?? 0, total)}`).join('  ')}  mean ${mean(userAll).toFixed(1)}  sd ${sd(userAll).toFixed(1)}  room ${mean(room).toFixed(0)}`,
      `months: ${[...byMonth].map(([k, v]) => `${k.slice(5)} ${mean(v).toFixed(0)}`).join('  ')}`,
      `AI clubs: mean ${mean(ai).toFixed(1)} sd ${sd(ai).toFixed(1)} under 55 ${pct(ai.filter((x) => x < 55).length, ai.length)} under 40 ${pct(ai.filter((x) => x < 40).length, ai.length)}`,
      `talks: ${seen.size} in ${weeks.size} weeks, ${(seen.size / Math.max(1, weeks.size)).toFixed(2)} a week, busiest week ${Math.max(0, ...counts)}, most in any 7 days ${worst7}; ${JSON.stringify(kinds)}`,
      `memories: ${JSON.stringify(memKinds)}`,
      `league: ${goals.join(' | ')}`,
      `personality: volatile ${pct(mix.volatile ?? 0, men)} of men, per club median ${pct(vs[16]!, 1)} max ${pct(vs[vs.length - 1]!, 1)}; ${JSON.stringify(mix)}`,
      ...(process.env.MOOD_TEXT ? [...[...seen.values()].filter((s) => s.cause).map((s) => `  TALK d${s.day} [${s.cause}] ${s.msg}`), ...notes.map((n) => `  NOTE ${n}`)] : []),
    ].join('\n')
    process.stdout.write(lines + '\n')
    if (process.env.MOOD_OUT) appendFileSync(process.env.MOOD_OUT, lines + '\n\n')
    expect(weeks.size).toBeGreaterThan(10)
  }, 1_800_000)
})
