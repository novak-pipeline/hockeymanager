/**
 * Save maker for the hockey soul photo walk (scripts/dev/soul-snap.mjs): a GM whose club plays the season's outdoor
 * game next, with a goalie who has lived through three months, two marked men and an old player on the staff.
 * Runs only when asked; writes into an ISOLATED user-data folder:
 *
 *   SOUL_SNAP_SAVES=<dir> [AP_MOD_DB=<database.json>] npx vitest run src/engine/career/soulSnapSave.harness.test.ts
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { loadModDatabase, validateModDatabase } from '@data/modSchema'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

const OUT = process.env.SOUL_SNAP_SAVES ?? ''
const SEED = Number(process.env.SOUL_SNAP_SEED ?? 2029)
/* eslint-disable @typescript-eslint/no-explicit-any */

function data(): any {
  const db = process.env.AP_MOD_DB
  return db && existsSync(db)
    ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(db, 'utf8'))), { seed: SEED } as any)
    : generateFictionalWorld({ seed: SEED })
}

describe.skipIf(!OUT)('save maker for the hockey soul walk', () => {
  it('the day before the outdoor game', () => {
    // Which club hosts this year? Then be that club.
    const probe: any = new Career(data(), SEED, data().league.teams[0]!)
    probe.markOutdoorGames(probe.data.league.schedule, probe.year)
    const host = probe.outdoorGames[0].homeId
    const c: any = new Career(data(), SEED, host)
    c.markOutdoorGames(c.data.league.schedule, c.year)
    const pick = c.outdoorGames[0]
    const game = c.data.league.schedule.find((g: any) => g.id === pick.gameId)
    pick.tempC = game.outdoor.tempC = -6
    pick.sky = game.outdoor.sky = 'snow'
    expect([pick.homeId, pick.awayId]).toContain(c.userTeamId)
    let saved = false
    const write = (): void => {
      // The marks are given by hand (a real one takes a spring); everything else is the season as it was played.
      const [a, b] = c.userTeam.lines.forwards.flat()
      const opp = c.data.league.teams.find((t: string) => t !== c.userTeamId)
      c.giveMark(a, { kind: 'bigGame', why: 'gameSevenGoal', year: c.year - 1, teamId: c.userTeamId, oppId: opp })
      c.giveMark(a, { kind: 'raisedCup', why: 'captain', year: c.year - 1, teamId: c.userTeamId })
      c.giveMark(b, { kind: 'cameBack', why: 'injury', year: c.year, teamId: c.userTeamId, n: 17 })
      const name = (id: any): string => c.data.players.get(id).name
      // A goalie somewhere in the league the season really has got to, for the profile card.
      const felt = c.data.league.teams.flatMap((t: string) => c.data.teams.get(t).lines.goalies).filter((id: any) => c.goalieMindView(c.data.players.get(id))?.why)
        .sort((x: any, y: any) => Math.abs(c.data.players.get(y).netMind.v) - Math.abs(c.data.players.get(x).netMind.v))
      mkdirSync(join(OUT, 'saves'), { recursive: true })
      writeFileSync(join(OUT, 'saves', 'soul-snap.json'), JSON.stringify(c.exportSnapshot('soul-snap', new Date(0).toISOString())))
      writeFileSync(join(OUT, 'soul-snap.meta.json'), JSON.stringify({ goalies: c.userTeam.lines.goalies.map(name), marked: [name(a), name(b)], felt: felt.slice(0, 2).map(name), day: c.currentDay, gameDay: game.day }))
      saved = true
    }
    try {
      runAutopilot(c, { seasons: 1, source: 'soul-snap', onStep: () => {
        if (!saved && c.seasonPhase === 'regularSeason' && c.currentDay >= game.day - 1) { write(); throw new Error('saved') }
      } })
    } catch (e) { if (!saved) throw e }
    expect(saved).toBe(true)
  }, 1_200_000)
})
