/**
 * Dev harness (not part of the suite unless OFFICE_SCRATCH is set): autopilot a few seasons and
 * write the career as a save into a SCRATCH user-data folder, so the real built app can be opened
 * on an office full of real collectibles without touching anyone's saves.
 *   OFFICE_SCRATCH=<dir> OFFICE_SEASONS=3 npx vitest run src/engine/career/office.scratchSave.harness.test.ts
 * Writes <dir>/saves/autosave.json (gzip, the app's save format) and <dir>/office-items.txt.
 */
import { describe, expect, it } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'
import { ratedOverall } from '@engine/ratings/composites'

const DIR = process.env.OFFICE_SCRATCH

describe.skipIf(!DIR)('office scratch save', () => {
  it('autopilots a career and writes it as a save', () => {
    const seed = Number(process.env.OFFICE_SEED ?? 2468)
    const data = generateLeague({ seed })
    // a strong club, so a few seasons put titles and awards on the wall
    const team = [...data.teams.values()].filter((t) => data.league.teams.includes(t.id))
      .map((t) => ({ t, s: t.roster.reduce((a, id) => a + (data.players.get(id) ? ratedOverall(data.players.get(id)!) : 0), 0) }))
      .sort((a, b) => b.s - a.s)[0]!.t
    const career = new Career(data, seed, team.id)
    runAutopilot(career, { seasons: Number(process.env.OFFICE_SEASONS ?? 3), source: 'office scratch' })
    const view = career.getOfficeView()
    const lines = view.items.map((i) => `[${i.kind}] ${i.slotId ?? 'binder'} | ${i.plaque} | ${i.card}`)
    lines.push(`challenges: ${view.challenges.filter((c) => c.done).map((c) => c.name).join(', ')}`)
    const snap = career.exportSnapshot('Office scratch', new Date().toISOString())
    mkdirSync(join(DIR!, 'saves'), { recursive: true })
    writeFileSync(join(DIR!, 'saves', 'autosave.json'), gzipSync(JSON.stringify(snap)))
    writeFileSync(join(DIR!, 'office-items.txt'), lines.join(String.fromCharCode(10)))
    expect(view.items.length).toBeGreaterThan(0)
  }, 3_600_000)
})
