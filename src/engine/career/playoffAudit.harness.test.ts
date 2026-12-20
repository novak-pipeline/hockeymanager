/**
 * PLAYOFF AUDIT HARNESS — plays careers on the autopilot through spring and
 * dumps everything the GM is shown while the playoffs run: every inbox item
 * (headline + body), the bracket view, staff meetings offered. One run with a
 * contender (deep runs), one with a bottom club (the missed-playoff spring).
 * It is the yardstick for docs/PLAYOFFS.md: run it before and after.
 *
 *   PA_RUN=1 PA_SEASONS=2 PA_TAG=before npx vitest run src/engine/career/playoffAudit.harness.test.ts --no-file-parallelism
 * Env: PA_SEASONS (2) · PA_SEED (2031) · PA_TAG · PA_MOD (mod database.json; absent → vanilla)
 * PA_CLUB (contender|bottom, default both) · PA_OUT (dir, default docs/autopilot)
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague, type LeagueData } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { ratedOverall } from '@engine/ratings/composites'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

const RUN = process.env.PA_RUN === '1'
const SEED = Number(process.env.PA_SEED ?? 2031)
const SEASONS = Number(process.env.PA_SEASONS ?? 2)
const TAG = process.env.PA_TAG ?? 'run'
const MOD = process.env.PA_MOD
const OUT = process.env.PA_OUT ?? join(process.cwd(), 'docs', 'autopilot')
const CLUBS = (process.env.PA_CLUB ?? 'contender,bottom').split(',')
/** PA_SAVE_DIR: also write app-loadable saves (plain JSON) at spring moments:
 *  the bracket set, mid-series, and the night it ends — for the screenshot run. */
const SAVE_DIR = process.env.PA_SAVE_DIR

function league(): LeagueData {
  if (MOD && existsSync(MOD)) return loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MOD, 'utf8'))), { seed: SEED })
  return generateLeague({ seed: SEED })
}

/** Mask names and numbers to the authored skeleton (repetition measure). */
function skeleton(s: string): string {
  return s.replace(/\d[\d,.:%$–-]*/g, '#').replace(/\b[A-Z][a-zA-Z'’.-]*(?:\s+[A-Z][a-zA-Z'’.-]*)*/g, 'N').replace(/\s+/g, ' ').trim()
}

describe.skipIf(!RUN)('playoff audit', () => {
  for (const kind of CLUBS) {
    it(`${kind}: what spring shows the GM`, () => {
      const data = league()
      const nhl = data.league.teams
      const strength = (tid: (typeof nhl)[number]): number => {
        const t = data.teams.get(tid)!
        const top = t.roster.map((id) => data.players.get(id)!).filter(Boolean).map((p) => ratedOverall(p)).sort((a, b) => b - a).slice(0, 18)
        return top.reduce((s, x) => s + x, 0) / Math.max(1, top.length)
      }
      const ranked = [...nhl].sort((a, b) => strength(b) - strength(a))
      const userTid = kind === 'bottom' ? ranked[ranked.length - 1]! : ranked[0]!
      const career = new Career(data, SEED, userTid)
      const seen = new Set<string>()
      const lines: string[] = [`# Playoff audit — ${kind} (${data.teams.get(userTid)!.name}), ${SEASONS} season(s), tag ${TAG}`, '']
      const skel = new Map<string, number>()
      /** The run wearing on the room: mean fatigue and men hurt, per spring day. */
      const wear: string[] = []
      let playoffItems = 0
      let lastPhase = ''
      let bracketDumped = -1
      const saved = new Set<string>()
      const saveAt = (c: Career, moment: string): void => {
        if (!SAVE_DIR || saved.has(`${c.year}:${moment}`)) return
        saved.add(`${c.year}:${moment}`)
        if (!existsSync(SAVE_DIR)) mkdirSync(SAVE_DIR, { recursive: true })
        const name = `playoffs-${kind}-${c.year}-${moment}`
        writeFileSync(join(SAVE_DIR, `${name}.json`), JSON.stringify(c.exportSnapshot(name, new Date(0).toISOString())))
      }
      runAutopilot(career, {
        seasons: SEASONS,
        source: MOD ? 'mod' : 'vanilla',
        onStep: (c) => {
          const phase = c.seasonPhase
          if (phase !== lastPhase) {
            lines.push('', `## ${c.year} — ${phase} (day ${(c as unknown as { currentDay: number }).currentDay})`, '')
            lastPhase = phase
          }
          if (phase === 'playoffs') {
            const team = c.data.teams.get(c.userTeamId)!
            const men = team.roster.map((id) => c.data.players.get(id)!).filter((p) => p && p.position !== 'G')
            const hurt = men.filter((p) => p.injuryStatus).length
            const fat = men.filter((p) => !p.injuryStatus).reduce((a, p) => a + p.fatigue, 0) / Math.max(1, men.filter((p) => !p.injuryStatus).length)
            wear.push(`${c.year} d${(c as unknown as { currentDay: number }).currentDay}: fatigue ${fat.toFixed(1)}, hurt ${hurt}`)
            const po = c.getPlayoffs()
            const mine = po?.userSeriesId ? po.rounds.flatMap((r) => r.series).find((x) => x.seriesId === po.userSeriesId) : undefined
            if (po && po.rounds[0]!.series.every((x) => x.games.length === 0)) saveAt(c, 'start')
            if (mine && mine.games.length >= 3 && !mine.finished) saveAt(c, `r${mine.round}-mid`)
            if (c.getStaffMeeting()) saveAt(c, 'meeting')
          }
          if (phase === 'offseason' && bracketDumped !== c.year) saveAt(c, 'end')
          if (phase !== 'playoffs' && !(phase === 'offseason' && bracketDumped !== c.year)) return
          if (phase === 'offseason' && bracketDumped !== c.year) {
            bracketDumped = c.year
            const po = c.getPlayoffs()
            if (po) {
              lines.push('### Final bracket view', '```', JSON.stringify(po, null, 1).slice(0, 6000), '```')
            }
          }
          for (const n of c.getInbox().items) {
            const key = n.id
            if (seen.has(key)) continue
            seen.add(key)
            if (phase !== 'playoffs' && n.category !== 'playoffs' && n.category !== 'award') continue
            playoffItems++
            lines.push(`- **[${n.category}] d${n.day} ${n.headline}** — ${n.body.replace(/\n/g, ' / ')}`)
            const k = skeleton(`${n.headline} ${n.body}`)
            skel.set(k, (skel.get(k) ?? 0) + 1)
          }
        },
      })
      const repeats = [...skel].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 25)
      lines.push('', '## Wear through the spring (skaters)', ...wear.map((w) => `- ${w}`))
      lines.push('', '## Repeated skeletons', ...repeats.map(([k, n]) => `- ×${n}: ${k.slice(0, 200)}`))
      if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true })
      const path = join(OUT, `playoff-audit-${kind}-${TAG}.md`)
      writeFileSync(path, lines.join('\n') + '\n')
      process.stdout.write(`\nplayoff audit (${kind}): ${playoffItems} spring items → ${path}\n`)
      expect(playoffItems).toBeGreaterThan(0)
    }, 3_600_000)
  }
})
