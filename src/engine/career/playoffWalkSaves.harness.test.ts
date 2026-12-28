/**
 * Save maker for the walk through a playoff round (scripts/dev/playoff-nights-walk.mjs). Runs only when asked: for each seed, the
 * strongest club of a fictional 32-team league on the eve of the playoffs, written as a save the built app can load, and what its
 * spring came to when nobody touched it.
 *
 *   WALK_SAVES=<dir> [WALK_SEEDS=1,2,3] npx vitest run src/engine/career/playoffWalkSaves.harness.test.ts
 *
 * <dir>/saves/*.json is then a HOCKEY_USER_DATA folder. Never the real one.
 */
import { describe, expect, it } from 'vitest'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import { Career, buildTeamList } from './career'

const OUT = process.env.WALK_SAVES ?? ''

describe.skipIf(!OUT)('save maker for the playoff walk', () => {
  for (const seed of (process.env.WALK_SEEDS ?? '11,12,13').split(',').map(Number)) {
    it(`seed ${seed}`, () => {
      const data = generateLeague({ seed })
      const best = buildTeamList(data).sort((a, b) => b.strength - a.strength)[0]!.teamId
      const career = new Career(data, seed, data.league.teams.find((t) => t === best)!)
      for (let i = 0; i < 400 && career.seasonPhase === 'regularSeason'; i++) career.step()
      expect(career.seasonPhase).toBe('playoffs')
      const name = `walk-${seed}`
      mkdirSync(join(OUT, 'saves'), { recursive: true })
      writeFileSync(join(OUT, 'saves', `${name}.json`), JSON.stringify(career.exportSnapshot(name, new Date(0).toISOString())))
      const lines: string[] = []
      for (let i = 0; i < 200 && career.seasonPhase === 'playoffs'; i++) {
        lines.splice(0, lines.length, ...career.getPlayoffs()!.rounds.flatMap((r) => r.series.filter((s) => s.involvesUser).map((s) => `R${r.round} ${s.statusLabel}`)))
        career.step()
      }
      appendFileSync(join(OUT, 'springs.txt'), `${name}: ${lines.join('; ') || 'missed the playoffs'}\n`)
    }, 1_800_000)
  }
})
