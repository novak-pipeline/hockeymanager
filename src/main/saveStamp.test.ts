/**
 * Each save records the game version and rules edition it was started on and saved with (docs/YEARLY-UPDATES.md
 * §4, item 4). Additive: a save from before stamps still loads, stays "unknown" for where it started, and picks up
 * the build it is saved with next.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { Career } from '../engine/career/career'
import { validateSnapshot } from '../engine/career/serialize'
import { generateLeague } from '../data/generate'
import { LEAGUE_RULES } from '../data/leagueRules'
import { GAME_VERSION, currentBuildStamp, readBuildStamp } from '../data/buildStamp'
import { extractHeader } from './saveHeader'
import { version as packageVersion } from '../../package.json'

const OLD = join(__dirname, '__fixtures__', 'old-saves', '2026-06-19-76e4bbbf.json.gz')

describe('save version stamp', () => {
  it('is this build: package.json version and the rules edition', () => {
    expect(GAME_VERSION).toBe(packageVersion)
    expect(currentBuildStamp()).toEqual({ gameVersion: packageVersion, rulesEdition: LEAGUE_RULES.edition })
    expect(readBuildStamp({ gameVersion: '1.0.0', rulesEdition: '2026-27' })).toEqual({ gameVersion: '1.0.0', rulesEdition: '2026-27' })
    expect(readBuildStamp({ gameVersion: 1 })).toBeNull()
    expect(readBuildStamp(undefined)).toBeNull()
  })

  it('a new career writes where it started and what saved it; the header lifts both for the save card', () => {
    const data = generateLeague({ seed: 4, teamCount: 4 })
    const snap = new Career(data, 4, data.league.teams[0]!).exportSnapshot('s', '2026-12-20T00:00:00.000Z')
    expect(snap.startedOn).toEqual(currentBuildStamp())
    expect(snap.savedWith).toEqual(currentBuildStamp())
    const json = JSON.parse(JSON.stringify(snap))
    expect(extractHeader(json).startedOn).toEqual(currentBuildStamp())
    expect(extractHeader(json).savedWith).toEqual(currentBuildStamp())
    // The start stamp survives a reload and a later build: it is never rewritten.
    const older = { ...json, startedOn: { gameVersion: '0.9.0', rulesEdition: '2024-25' } }
    const again = Career.fromSnapshot(validateSnapshot(older)).exportSnapshot('s', '2026-12-21T00:00:00.000Z')
    expect(again.startedOn).toEqual({ gameVersion: '0.9.0', rulesEdition: '2024-25' })
    expect(again.savedWith).toEqual(currentBuildStamp())
  })

  it('a save from before stamps loads, stays unknown for its start, and is stamped with the build that saves it', () => {
    const raw = JSON.parse(gunzipSync(readFileSync(OLD)).toString('utf8'))
    expect(raw.startedOn).toBeUndefined()
    expect(extractHeader(raw).startedOn).toBeUndefined()
    const again = Career.fromSnapshot(validateSnapshot(raw)).exportSnapshot('reloaded', '2026-12-20T00:00:00.000Z')
    expect(again.startedOn).toBeUndefined()
    expect(again.savedWith).toEqual(currentBuildStamp())
  }, 120_000)
})
