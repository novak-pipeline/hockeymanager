/**
 * Save maker for the In the system photo walk (scripts/dev/in-system-snap.mjs):
 * a career played to the last week of March, when the major-junior regular
 * season is over and a club out of the playoffs frees its kids. Runs only when
 * asked; writes into an ISOLATED user-data folder:
 *
 *   SYS_SNAP_SAVES=<dir> [AP_MOD_DB=<database.json>] npx vitest run src/engine/career/inTheSystemSnapSave.harness.test.ts --no-file-parallelism
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { Career } from './career'

const OUT = process.env.SYS_SNAP_SAVES ?? ''
/* eslint-disable @typescript-eslint/no-explicit-any */

describe.skipIf(!OUT)('In the system save', () => {
  it('late March, prospects in junior, college and Europe', () => {
    const seed = 2029
    const db = process.env.AP_MOD_DB
    const d: any = db && existsSync(db)
      ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(db, 'utf8'))), { seed })
      : generateLeague({ seed })
    const career = new Career(d, seed, d.league.teams[0]!)
    const c = career as any
    const target = c.amateurCloseDay('chl') + 3
    for (let i = 0; i < 400 && c.phase === 'regularSeason' && c.currentDay < target; i++) {
      if (career.getStaffMeeting()) career.submitStaffMeeting({})
      career.step()
    }
    // Sign unsigned major-junior picks, the GM's own act: one whose club is out
    // (free to come up) and one whose club is still playing (blocked).
    const sys = career.getProspectSystem()
    const chl = sys.rows.filter((r) => !r.signed && ['OHL', 'WHL', 'QMJHL'].includes(r.league) && r.signable !== false && r.age <= 20)
    const picks = [chl.find((r) => /over/i.test(r.seasonLabel)), chl.find((r) => !/over/i.test(r.seasonLabel))].filter((r): r is NonNullable<typeof r> => !!r)
    for (const pk of picks) {
      career.startNegotiation(pk.playerId)
      career.delegateNegotiation(pk.playerId)
    }
    const pick = picks[0]
    // Play on until his junior club is out (their playoffs run beside ours), so
    // the save shows a kid who can come up late in the season.
    const free = () => career.getProspectSystem().rows.find((r) => r.playerId === pick?.playerId)?.nhl.ok === true
    for (let i = 0; pick && i < 160 && !free() && (c.phase === 'regularSeason' || c.phase === 'playoffs'); i++) {
      if (career.getStaffMeeting()) career.submitStaffMeeting({})
      career.step()
    }
    const rows = career.getProspectSystem().rows
    console.log('day', c.currentDay, 'rows', rows.length)
    for (const r of rows.slice(0, 20)) console.log(r.name, r.age, r.league, r.club, r.seasonLabel, r.signed, '|', r.nhl.why, '|', r.ahl.why)
    expect(rows.length).toBeGreaterThan(0)
    // One prospect pencilled into next season's board.
    const best = rows.find((r) => r.position !== 'G')
    if (best) career.setRosterPlan({ op: 'pencilIn', playerId: best.playerId })
    const name = 'in-system-march'
    mkdirSync(join(OUT, 'saves'), { recursive: true })
    writeFileSync(join(OUT, 'saves', `${name}.json`), JSON.stringify(career.exportSnapshot(name, new Date(0).toISOString())))
    writeFileSync(join(OUT, `${name}.meta.json`), JSON.stringify({ signed: picks.map((p) => p.name), free: free(), phase: c.phase, day: c.currentDay, pencilled: best?.name ?? null, rows: rows.slice(0, 12).map((r) => [r.name, r.league, r.seasonLabel, r.signed, r.nhl.why, r.ahl.why]) }, null, 2))
  }, 1_800_000)
})
