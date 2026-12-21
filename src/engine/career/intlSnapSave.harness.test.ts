/**
 * Save maker for the international photo walk (scripts/dev/intl-live-snap.mjs).
 * Runs only when asked: it plays a career up to the World Juniors, opens the
 * tournament, plays its first days, and parks the calendar the evening before
 * a tournament day that has one of the GM's players on the ice, then writes
 * the career as a save the built app can load.
 *
 *   INTL_SNAP_SAVES=<dir> [AP_MOD_DB=<database.json>] npx vitest run src/engine/career/intlSnapSave.harness.test.ts --no-file-parallelism
 *
 * <dir>/saves/intl-live.json is then a HOCKEY_USER_DATA folder. Never the real one.
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { Career } from './career'

const OUT = process.env.INTL_SNAP_SAVES ?? ''
const SEED = 2033

describe.skipIf(!OUT)('save maker for the international photo walk', () => {
  it('parks a career inside a live World Juniors', () => {
    const db = process.env.AP_MOD_DB
    const data = db && existsSync(db)
      ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(db, 'utf8'))), { seed: SEED })
      : generateLeague({ seed: SEED })
    const career = new Career(data, SEED, data.league.teams[0]!)
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const c = career as any
    for (let i = 0; i < 400 && !c.intlLive; i++) {
      if (career.getStaffMeeting()) career.submitStaffMeeting({})
      career.step()
    }
    expect(c.intlLive?.kind).toBe('worldJuniors')
    // Into the tournament: step the calendar until games have been played and
    // the next tournament day can be watched before the calendar moves again.
    for (let k = 0; k < 8; k++) {
      const v = career.getWorldHistory().live
      if (!v) break
      if (v.fixtures.some((f) => f.result) && v.nextDayPlayable && v.yours.some((l) => l.gp > 0)) break
      if (v.nextDayPlayable && k % 2 === 0) c.simIntlDay()
      else career.step()
    }
    mkdirSync(join(OUT, 'saves'), { recursive: true })
    writeFileSync(join(OUT, 'saves', 'intl-live.json'), JSON.stringify(career.exportSnapshot('intl-live', new Date(0).toISOString())))
    const v = career.getWorldHistory().live!
    console.log('live:', v.label, 'next', v.nextDayISO, 'playable', v.nextDayPlayable, 'yours', v.yours.length,
      'watchable', v.fixtures.filter((f) => f.watchable).map((f) => `${f.homeCode}-${f.awayCode}${f.yours.length ? '*' : ''}`).join(' '))
  }, 3_600_000)
})
