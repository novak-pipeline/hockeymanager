/**
 * Save maker for the photo walk of the profile's development line (scripts/dev/dev-year-snap.mjs):
 * one season on autopilot, then our own men who had a breakout summer and a lost year.
 * Runs only when asked; writes into an ISOLATED user-data folder:
 *
 *   DEVYEAR_SNAP_SAVES=<dir> npx vitest run src/engine/career/devYearSnapSave.harness.test.ts --no-file-parallelism
 */
import { describe, expect, it } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import type { PlayerId } from '@domain'
import { runAutopilot } from './autopilot/autopilot'
import { Career } from './career'

const OUT = process.env.DEVYEAR_SNAP_SAVES ?? ''

describe.skipIf(!OUT)('save maker for the development line', () => {
  it('one season in, with a breakout and a lost year on our books', () => {
    const data = generateLeague({ seed: 5150 })
    const career = new Career(data, 5150, data.league.teams[3]!)
    runAutopilot(career, { seasons: 1, source: 'devYearSnap' })
    const ours = data.teams.get(data.league.teams[3]!)!
    const ids: PlayerId[] = [...ours.roster, ...(ours.affiliateId ? data.teams.get(ours.affiliateId)!.roster : [])]
    const men = ids.map((id) => data.players.get(id)!).filter((p) => p.devYear)
    const of = (kind: string): string[] => men.filter((p) => p.devYear!.kind === kind).map((p) => p.name)
    expect(of('breakout').length).toBeGreaterThan(0)
    expect(of('stall').length).toBeGreaterThan(0)
    mkdirSync(join(OUT, 'saves'), { recursive: true })
    writeFileSync(join(OUT, 'saves', 'dev-year.json'), JSON.stringify(career.exportSnapshot('dev-year', new Date(0).toISOString())))
    writeFileSync(join(OUT, 'dev-year.meta.json'), JSON.stringify({ breakout: of('breakout'), stall: of('stall'), all: men.map((p) => ({ name: p.name, age: p.age, pos: p.position, ...p.devYear })) }, null, 2))
  }, 600_000)
})
