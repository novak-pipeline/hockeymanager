/**
 * Dev harness (skipped unless OFFICE_COUNTS is set): how many collectibles a career earns, by
 * season and kind, on the fictional DB and on the real-roster mod (docs/OFFICE-10X-PLAN.md P0/P1).
 *   OFFICE_COUNTS=<out.txt> [OFFICE_SEASONS=3] [MODDB=<database.json>] npx vitest run src/engine/career/office.counts.harness.test.ts
 * Each club gets a fresh league. "On display" = items that may go on the wall, the shelves, the desk or
 * in the puck case (binder-only items are kept but never displayed). Takes about 10–15 minutes.
 */
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { loadModDatabase, validateModDatabase } from '@data/modSchema'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

const OUT = process.env.OFFICE_COUNTS
const MODDB = process.env.MODDB ?? 'K:/Hockey Game/mods/nhl-ehm/database.json'
const SEASONS = Number(process.env.OFFICE_SEASONS ?? 3)

describe.skipIf(!OFFICE_COUNTS_ON())('office collectible counts', () => {
  it('counts items per season by kind', () => {
    const lines: string[] = []
    const sources: Array<'fictional' | 'mod'> = existsSync(MODDB) ? ['mod', 'fictional'] : ['fictional']
    for (const src of sources) {
      for (const ti of [0, 7]) {
        const data = src === 'mod'
          ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MODDB, 'utf8')) as unknown), { seed: 4242, startYear: 2026 })
          : generateLeague({ seed: 4242 })
        const team = data.league.teams[ti]!
        const career = new Career(data, 4242, team)
        runAutopilot(career, { seasons: SEASONS, source: 'office counts' })
        const v = career.getOfficeView()
        const years = [...new Set(v.items.map((i) => i.year))].sort()
        const display = new Set(v.items.filter((i) => i.slotId !== null || (v.puckCase ?? []).includes(i.id)).map((i) => i.id))
        const row = (pred: (i: (typeof v.items)[number]) => boolean): string => years.map((y) => v.items.filter((i) => i.year === y && pred(i)).length).join(' / ')
        lines.push(`${src} club#${ti} (${v.clubName}), seasons ${years.join(', ')}`)
        lines.push(`  all items        ${row(() => true)}`)
        lines.push(`  eligible to show ${row((i) => i.slotId !== null || (v.puckCase ?? []).includes(i.id) || !binderOnly(career, i.id))}`)
        lines.push(`  milestone pucks  ${row((i) => i.kind === 'milestonePuck')}`)
        const kinds = [...new Set(v.items.map((i) => i.kind))].sort()
        for (const k of kinds) lines.push(`    ${k.padEnd(16)} ${row((i) => i.kind === k)}`)
        for (const i of v.items.filter((x) => x.kind === 'milestonePuck')) lines.push(`    puck: ${i.plaque}`)
        lines.push(`  on display now: ${display.size}; puck case ${Math.min(32, v.puckCase?.length ?? 0)}/${v.puckCase?.length ?? 0}`)
      }
    }
    writeFileSync(OUT!, lines.join(String.fromCharCode(10)))
    expect(lines.length).toBeGreaterThan(0)
  }, 3_600_000)
})

function OFFICE_COUNTS_ON(): boolean { return !!OUT }

/** Items earned into the binder only (affinity empty) never go on display. */
function binderOnly(career: Career, id: string): boolean {
  const s = (career as unknown as { officeState: { items: Array<{ id: string; affinity: string[] }> } | null }).officeState
  return (s?.items.find((i) => i.id === id)?.affinity.length ?? 0) === 0
}
