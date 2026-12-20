/**
 * Release step (docs/YEARLY-UPDATES.md §3): capture this build's save as an old-save fixture, so every later build
 * must load it (src/main/saveRecovery.test.ts plays each fixture on). Self-skips in the normal suite. Run once per
 * release, from the release commit, with a clean tree:
 *
 *   SAVE_FIXTURE=1 npx vitest run src/main/saveFixture.capture.test.ts --no-file-parallelism
 *
 * Writes src/main/__fixtures__/old-saves/<commit date>-<short hash>.json.gz: the fictional default league, seed 7,
 * team t2, 25 days in, exported by Career.exportSnapshot and gzipped like a save on disk — the same recipe as the
 * four fixtures already there. Options: SAVE_FIXTURE_AT=offseason captures a summer save instead (the career starts
 * at the re-sign stage, the phase most exposed to offseason changes), file name suffixed "-offseason";
 * SAVE_FIXTURE_OUT=<dir> writes elsewhere (a dry run). It refuses to overwrite a fixture.
 */
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { generateLeague } from '../data/generate'
import { asTeamId } from '../domain'
import { Career } from '../engine/career/career'
import { validateSnapshot } from '../engine/career/serialize'

const git = (args: string): string => execSync(`git ${args}`, { cwd: __dirname, encoding: 'utf8' }).trim()

describe.skipIf(!process.env.SAVE_FIXTURE)('capture a release save fixture', () => {
  it('writes this build\'s save to the old-save fixtures', () => {
    const at = process.env.SAVE_FIXTURE_AT === 'offseason' ? 'offseason' : 'season'
    const dir = process.env.SAVE_FIXTURE_OUT || join(__dirname, '__fixtures__', 'old-saves')
    const date = git('log -1 --format=%cs')
    const hash = git('rev-parse --short=8 HEAD')
    const dirty = git('status --porcelain --untracked-files=no') !== ''
    const name = `${date}-${hash}${dirty ? '-dirty' : ''}${at === 'offseason' ? '-offseason' : ''}.json.gz`
    const out = join(dir, name)
    if (existsSync(out)) throw new Error(`${name} is already a fixture; fixtures are never overwritten`)

    const seed = 7
    const career = new Career(generateLeague({ seed }), seed, asTeamId('t2'))
    if (at === 'offseason') career.startAtOffseason()
    else career.advance(25)
    const snap = career.exportSnapshot('Old build', '2026-01-01T00:00:00.000Z')
    validateSnapshot(JSON.parse(JSON.stringify(snap)))

    mkdirSync(dir, { recursive: true })
    writeFileSync(out, gzipSync(JSON.stringify(snap)))
    const back = validateSnapshot(JSON.parse(gunzipSync(readFileSync(out)).toString('utf8')))
    expect(back.phase).toBe(at === 'offseason' ? 'offseason' : 'regularSeason')
    expect(Career.fromSnapshot(back).getStandings().overall.length).toBeGreaterThan(0)
    console.log(`fixture written: ${out}${dirty ? ' (tree has uncommitted changes: capture from the release commit instead)' : ''}`)
  }, 300_000)
})
