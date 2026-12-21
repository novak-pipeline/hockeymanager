/**
 * The 2026-12-21 club renames (docs/CLUB-NAMES.md) change only new careers. A save carries its own teams, so a career
 * started before the renames keeps its clubs' old names, colours and identities (and so their procedural crests:
 * the shipped crest art is matched by the identity it was drawn for, render2d/clubArt/crestImages.ts).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { FRANCHISES } from '../data/clubs'
import { Career } from '../engine/career/career'
import { validateSnapshot } from '../engine/career/serialize'

const PRE_RENAME = join(__dirname, '__fixtures__', 'old-saves', '2026-12-20-5b650237-offseason.json.gz')

describe('a save from before the club renames', () => {
  it('loads and shows its own club names, not the new ones', () => {
    const snap = validateSnapshot(JSON.parse(gunzipSync(readFileSync(PRE_RENAME)).toString('utf8')))
    const career = Career.fromSnapshot(snap)
    const view = career.getLeagueTeams()
    const names = new Set([...view.nhl, ...view.ahl].map((t) => t.name))
    for (const old of ['New York Empire', 'Anaheim Groves', 'Chicago Gales', 'Los Angeles Palms', 'Vancouver Cedars']) expect(names.has(old), old).toBe(true)
    for (const renamed of ['New York Sandhogs', 'Anaheim Vaqueros', 'Chicago Reapers', 'Los Angeles Moguls', 'Vancouver Rainmakers']) expect(names.has(renamed), renamed).toBe(false)
    // an unchanged club is still itself
    expect(names.has('Boston Ironsides')).toBe(true)
    // the old identity rides along with the old name
    const nye = view.nhl.find((t) => t.abbreviation === 'NYE')!
    expect(nye.identity?.crest.motif).toContain('spire')
    expect(FRANCHISES.find((f) => f.abbreviation === 'NYE')!.identity!.crest.motif).not.toBe(nye.identity?.crest.motif)
  }, 120_000)
})
