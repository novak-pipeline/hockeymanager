/**
 * Save maker for UI photo walks (scripts/dev/draftside-snap.mjs). Runs only when
 * asked: it parks careers on the states the draft, scouting and offseason
 * screens need and writes each as a save the built app can load.
 *
 *   SNAP_SAVES=<dir> npx vitest run src/engine/career/snapSaves.harness.test.ts --no-file-parallelism
 *
 * <dir>/saves/*.json is then a HOCKEY_USER_DATA folder. Never the real one.
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague, type LeagueData } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { Career } from './career'
import { ratedOverall } from '@engine/ratings/composites'

const OUT = process.env.SNAP_SAVES ?? ''
const MOD_DB = join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')
const SEED = 2029

/* eslint-disable @typescript-eslint/no-explicit-any */
function imported(): LeagueData {
  if (existsSync(MOD_DB)) {
    try { return loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8'))), { seed: SEED }) } catch { /* vanilla */ }
  }
  return generateLeague({ seed: SEED })
}
function save(career: Career, name: string): void {
  mkdirSync(join(OUT, 'saves'), { recursive: true })
  writeFileSync(join(OUT, 'saves', `${name}.json`), JSON.stringify(career.exportSnapshot(name, new Date(0).toISOString())))
}

describe.skipIf(!OUT)('save maker for the draft-side photo walk', () => {
  it('parks a career on every state the walk photographs', () => {
    // SNAP_TEAM picks the club (an index, default 3; "best" = the strongest roster, a likely
    // playoff club); SNAP_STOP=lottery stops once the lottery save is written.
    const data = imported()
    const strength = (tid: string): number => (data.teams.get(tid as any)?.roster ?? [])
      .map((id) => data.players.get(id)).filter((p) => !!p).map((p) => ratedOverall(p!))
      .sort((a, b) => b - a).slice(0, 18).reduce((s, v) => s + v, 0)
    const pick = process.env.SNAP_TEAM === 'best'
      ? [...data.league.teams].sort((a, b) => strength(b as string) - strength(a as string))[0]!
      : data.league.teams[Number(process.env.SNAP_TEAM ?? 3)]!
    const career = new Career(data, SEED, pick)
    const c = career as any
    // Mid-season, reports on the desk, two of them shortlisted.
    for (let i = 0; i < 70 && career.seasonPhase === 'regularSeason'; i++) career.step()
    const waiting = career.getScouting().recommendations
    for (const r of waiting.slice(0, 2)) career.shortlistProspect(r.playerId)
    save(career, 'a-midseason')
    // The playoffs, with the club out of them.
    for (let i = 0; i < 400 && career.seasonPhase === 'regularSeason'; i++) career.step()
    for (let i = 0; i < 200 && career.seasonPhase === 'playoffs' && !c.userOutOfPlayoffs(); i++) career.step()
    if (career.seasonPhase === 'playoffs') { career.step(); career.step(); save(career, 'b-playoffs-out') }
    if (career.seasonPhase === 'playoffs') career.skipPlayoffs('cup')
    expect(career.seasonPhase).toBe('offseason')
    save(career, 'c-summer-start')
    career.step()
    expect(career.getDashboard().lotteryPending).toBe(true)
    save(career, 'd-lottery')
    if (process.env.SNAP_STOP === 'lottery') return
    career.step()
    expect(career.getDashboard().combinePending).toBe(true)
    save(career, 'e-combine')
    for (let i = 0; i < 6 && !career.draftPending(); i++) career.step()
    save(career, 'f-draft')
    career.autoDraft()
    for (let i = 0; i < 8 && career.getOffseason()?.stage !== 'resign'; i++) career.step()
    for (let i = 0; i < 6 && c.devCampShowable?.(); i++) career.step()
    save(career, 'g-resign')
    for (let i = 0; i < 12 && career.getOffseason()?.stage === 'resign'; i++) {
      if (career.getDashboard().julyFirstPrompt?.length) career.answerJulyFirstPrompt()
      career.step()
    }
    for (let i = 0; i < 3; i++) career.step()
    if ((career.getOffseason()?.arbitration ?? []).length === 0 && career.getOffseason()?.stage === 'freeAgency') {
      // No case arose this summer: put one on the docket so the screen has it.
      const pid = c.userTeam.roster[2]
      c.arbitrationCases = [{ playerId: pid, salary: 2_400_000, years: 1, clubFiling: 1_900_000, playerFiling: 3_100_000, hearingDay: 6, heard: false }]
    }
    save(career, 'h-free-agency')
    expect(career.getOffseason()?.stage).toBe('freeAgency')
  }, 3_600_000)
})
