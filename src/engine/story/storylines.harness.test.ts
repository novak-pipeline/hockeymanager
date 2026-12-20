/**
 * STORYLINES + MENTOR HARNESS (docs/STORYLINES.md, docs/MENTOR.md) — plays
 * autopilot seasons with the mentor on and measures:
 *  - storyline fire rates per season and per kind (the "noticeable, not
 *    spammy" bar), answers, callbacks, lapses;
 *  - every storyline and mentor string the GM would read, against the
 *    game-writing gates (AI tells, unfilled slots, repeats).
 *
 * Excluded from the normal suite (it sims minutes). Run it explicitly:
 *   SL_RUN=1 SL_SEASONS=3 HOCKEY_MUTE=1 npx vitest run src/engine/story/storylines.harness.test.ts --no-file-parallelism
 * Env: SL_SEASONS (default 3) · SL_SEED (default 2029) · SL_TAG (report name) · SL_TEAMS (careers, default 2)
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import type { LeagueData } from '@data/generate'
import { loadModDatabase, validateModDatabase, modCareerStartYear } from '@data'
import { Career } from '../career/career'
import { runAutopilot } from '../career/autopilot/autopilot'
import { STORYLINE_KINDS, type StorylineState } from './storylines'

const SEED = Number(process.env.SL_SEED ?? 2029)
const SEASONS = Number(process.env.SL_SEASONS ?? 3)
const CAREERS = Number(process.env.SL_TEAMS ?? 2)
const MOD_DB = process.env.SL_MOD ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

function loadLeague(seed: number): { data: LeagueData; source: string } {
  if (process.env.SL_VANILLA !== '1' && existsSync(MOD_DB)) {
    try {
      const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
      return { data: loadModDatabase(db, { seed, startYear: modCareerStartYear(db, 'offseason') }), source: `imported: ${db.meta?.name ?? 'nhl-ehm'}` }
    } catch { /* fall through */ }
  }
  return { data: generateLeague({ seed }), source: 'vanilla generated league' }
}

const TELLS = /\b(?:delve|testament|tapestry|realm|showcas\w*|underscor\w*|foster\w*|bolster\w*|garner\w*|pivotal|crucial|robust|meticulous|intricate|vibrant|enduring|invaluable|seamless\w*|elevat\w*)\b|it'?s worth noting|at the end of the day|only time will tell|remains to be seen|a reminder that|speaks volumes|sends? a message|game-changer|\bnot just\b|\bquietly\b|many believe|experts say/i

describe.skipIf(!process.env.SL_RUN)('storylines + mentor over autopilot seasons', () => {
  it(`measures fire rates over ${SEASONS} season(s) × ${CAREERS} career(s)`, () => {
    type Row = { career: number; team: string; year: number; kind: string; status: string; delegated: boolean; beats: number; text: string[] }
    const rows: Row[] = []
    const tips: Array<{ career: number; id: string; text: string; year: number; phase: string }> = []
    let seasonsPlayed = 0
    let source = ''
    const started = Date.now()
    for (let c = 0; c < CAREERS; c++) {
      const loaded = loadLeague(SEED + c)
      source = loaded.source
      const data = loaded.data
      const team = data.league.teams[(3 + c * 5) % data.league.teams.length]!
      const career = new Career(data, SEED + c, team)
      career.startAtOffseason()
      career.startMentor(true)
      const readTips = (): void => {
        const d = career.getDashboard()
        for (const t of d.mentor?.tips ?? []) {
          tips.push({ career: c, id: t.id, text: `${t.title}. ${t.body}`, year: d.year, phase: d.phase })
          career.dismissMentorTip(t.id)
        }
      }
      readTips()
      // SL_EXPORT=<file>: write the career out the first time a storyline scene
      // waits on the desk after an earlier arc has paid off (for app screenshots).
      const exportTo = c === 0 ? process.env.SL_EXPORT : undefined
      let exported = false
      const maybeExport = (): void => {
        if (!exportTo || exported) return
        const st = (career as unknown as { storylines: StorylineState }).storylines
        const waiting = st.arcs.find((a) => a.status === 'awaiting' && a.kind !== 'mentor')
        if (!waiting || !st.arcs.some((a) => a.beats.length >= 2)) return
        writeFileSync(exportTo, JSON.stringify(career.exportSnapshot(`Storyline: ${waiting.kind}`, new Date().toISOString())))
        exported = true
        console.log(`exported ${waiting.kind} to ${exportTo}`)
      }
      const trace = runAutopilot(career, { seasons: SEASONS, source, onEvent: () => readTips(), onStep: () => { readTips(); maybeExport() } })
      readTips()
      seasonsPlayed += trace.meta.seasonsPlayed
      const st = (career as unknown as { storylines: StorylineState }).storylines
      const inter = (career as unknown as { interactions: Array<{ id: string; outcome?: string }> }).interactions
      for (const a of st.arcs) {
        const receipt = inter.find((i) => i.id === a.interactionId)?.outcome
        rows.push({
          career: c, team: career.getDashboard().userTeam.name, year: a.startedYear, kind: `${a.kind}${a.variant ? `:${a.variant}` : ''}`,
          status: a.status, delegated: !!a.delegated, beats: a.beats.length,
          text: [...a.beats.map((b) => `${b.headline} — ${b.text}`), ...(receipt ? [`(answer) ${a.choiceLabel ?? ''} → ${receipt}`] : [])],
        })
      }
    }
    const minutes = ((Date.now() - started) / 60000).toFixed(1)

    // Fire rates.
    const seasons = Math.max(1, seasonsPlayed)
    const byKind = new Map<string, number>()
    for (const r of rows) { const k = r.kind.split(':')[0]!; byKind.set(k, (byKind.get(k) ?? 0) + 1) }
    const bySeason = new Map<string, number>()
    for (const r of rows) { const k = `${r.career}|${r.year}`; bySeason.set(k, (bySeason.get(k) ?? 0) + 1) }
    const perSeason = [...bySeason.values()]
    const withCallback = rows.filter((r) => r.beats >= 2).length

    // Prose gates over every string the GM read.
    const texts = [...rows.flatMap((r) => r.text), ...tips.map((t) => t.text)]
    const count = (re: RegExp): number => texts.reduce((n, t) => n + (t.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))?.length ?? 0), 0)
    const gates: Array<[string, number]> = [
      ['tell: AI vocabulary / stock phrase', count(TELLS)],
      ['bug: unfilled {slot}', count(/\{[a-zA-Z0-9_.]+\}/)],
      ['bug: undefined / NaN', count(/\bundefined\b|\bNaN\b|\[object/)],
      ['bug: "1 points"-style plural', count(/(?<![\d.,])\b1 (?:points|goals|games|assists|wins|seasons)\b/)],
    ]
    const sentences = new Map<string, number>()
    for (const t of rows.flatMap((r) => r.text)) {
      for (const s of t.split(/(?<=[.!?])\s+/)) {
        const k = s.replace(/\d[\d,.:%$]*/g, '#').replace(/\b[A-Z][a-zA-Z'’-]*(?:\s+[A-Z][a-zA-Z'’-]*)*/g, 'N').trim()
        if (k.length < 20) continue
        sentences.set(k, (sentences.get(k) ?? 0) + 1)
      }
    }
    const topRepeat = [...sentences.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)

    const L: string[] = []
    L.push(`# Storylines + mentor harness — ${source} · seed ${SEED} · ${CAREERS} career(s) × ${SEASONS} season(s) · ${minutes} min`, '')
    L.push(`- seasons played: **${seasonsPlayed}**; storylines spawned: **${rows.length}** (**${(rows.length / seasons).toFixed(2)} per season**)`)
    L.push(`- per career-season: ${perSeason.length ? `min ${Math.min(...perSeason)}, max ${Math.max(...perSeason)}` : 'none'} (cap 6)`)
    L.push(`- paid off with a callback beat: **${withCallback}** of ${rows.length}; answered by the staff after a lapse: **${rows.filter((r) => r.delegated).length}**`)
    L.push(`- mentor notes read: **${tips.length}** (${new Set(tips.map((t) => t.id)).size} distinct) over ${CAREERS} first season(s)`, '')
    L.push('| kind | fired | per season |', '|---|---:|---:|')
    for (const k of [...STORYLINE_KINDS]) L.push(`| ${k} | ${byKind.get(k) ?? 0} | ${((byKind.get(k) ?? 0) / seasons).toFixed(2)} |`)
    L.push('', '| gate | hits |', '|---|---:|')
    for (const [g, n] of gates) L.push(`| ${g} | ${n} |`)
    L.push('', '## Most repeated storyline sentences (names/numbers masked)', '', '| n | shape |', '|---:|---|')
    for (const [s, n] of topRepeat) L.push(`| ${n} | ${s.replace(/\|/g, '\\|')} |`)
    L.push('', '## Mentor notes, in the order the GM read them', '')
    for (const t of tips) L.push(`- \`c${t.career} ${t.year} ${t.phase} · ${t.id}\` ${t.text}`)
    L.push('', '## Every storyline', '')
    for (const r of rows) {
      L.push(`### c${r.career} ${r.team} ${r.year} · ${r.kind} · ${r.status}${r.delegated ? ' · staff answered' : ''}`, '')
      for (const t of r.text) L.push(`- ${t}`)
      L.push('')
    }
    mkdirSync(join(process.cwd(), 'docs', 'autopilot'), { recursive: true })
    writeFileSync(join(process.cwd(), 'docs', 'autopilot', `storylines-${process.env.SL_TAG ?? 'latest'}.md`), L.join('\n') + '\n')
    console.log('\n' + L.slice(0, 30).join('\n'))
    for (const [g, n] of gates) expect(n, g).toBe(0)
    expect(rows.length).toBeGreaterThan(0)
  }, 7_200_000)
})
