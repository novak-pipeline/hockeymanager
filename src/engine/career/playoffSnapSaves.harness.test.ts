/**
 * Save maker for the playoff photo walk (scripts/dev/playoff-bracket-snap.mjs).
 * Runs only when asked: it parks one career mid-season (the projected
 * bracket), in the second round of the playoffs, and at the start of the
 * summer (the finished bracket and the spring's stats), and writes each as a
 * save the built app can load.
 *
 *   SNAP_SAVES=<dir> npx vitest run src/engine/career/playoffSnapSaves.harness.test.ts --no-file-parallelism
 *
 * <dir>/saves/*.json is then a HOCKEY_USER_DATA folder. Never the real one.
 */
import { describe, expect, it } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import { ratedOverall } from '@engine/ratings/composites'
import { Career } from './career'

const OUT = process.env.SNAP_SAVES ?? ''
const SEED = 2031

function save(career: Career, name: string): void {
  mkdirSync(join(OUT, 'saves'), { recursive: true })
  writeFileSync(join(OUT, 'saves', `${name}.json`), JSON.stringify(career.exportSnapshot(name, new Date(0).toISOString())))
}

describe.skipIf(!OUT)('save maker for the playoff photo walk', () => {
  it('parks a career before, during and after the playoffs', () => {
    const data = generateLeague({ seed: SEED })
    const strength = (tid: (typeof data.league.teams)[number]): number => (data.teams.get(tid)?.roster ?? [])
      .map((id) => ratedOverall(data.players.get(id)!)).sort((a, b) => b - a).slice(0, 18).reduce((s, v) => s + v, 0)
    const best = [...data.league.teams].sort((a, b) => strength(b) - strength(a))[0]!
    const career = new Career(data, SEED, best)
    for (let i = 0; i < 90 && career.seasonPhase === 'regularSeason'; i++) career.step()
    save(career, 'po-a-projected')
    for (let i = 0; i < 400 && career.seasonPhase === 'regularSeason'; i++) career.step()
    expect(career.seasonPhase).toBe('playoffs')
    // Into the second round, two games deep.
    const round2Games = (): number => career.getPlayoffs()?.rounds[1]?.series.reduce((n, s) => n + s.games.length, 0) ?? 0
    for (let i = 0; i < 60 && career.seasonPhase === 'playoffs' && round2Games() < 8; i++) {
      if (career.getStaffMeeting()) career.submitStaffMeeting({})
      career.step()
    }
    save(career, 'po-b-round2')
    for (let i = 0; i < 200 && career.seasonPhase === 'playoffs'; i++) {
      if (career.getStaffMeeting()) career.submitStaffMeeting({})
      career.step()
    }
    expect(career.seasonPhase).toBe('offseason')
    save(career, 'po-c-summer')
  }, 3_600_000)
})
