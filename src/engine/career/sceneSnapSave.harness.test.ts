/**
 * Save maker for the decision-scene photo walk (scripts/dev/scene-snap.mjs):
 * one save with a scene the season raised on its own, one with a callback
 * that quotes the GM's earlier answer back to him. Runs only when asked and
 * writes into an ISOLATED user-data folder:
 *
 *   SCENE_SNAP_SAVES=<dir> [AP_MOD_DB=<database.json>] npx vitest run src/engine/career/sceneSnapSave.harness.test.ts --no-file-parallelism
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { Career } from './career'

const OUT = process.env.SCENE_SNAP_SAVES ?? ''
/* eslint-disable @typescript-eslint/no-explicit-any */

function data(seed: number): any {
  const db = process.env.AP_MOD_DB
  return db && existsSync(db)
    ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(db, 'utf8'))), { seed })
    : generateLeague({ seed })
}

function save(career: Career, name: string, extra: Record<string, unknown> = {}): void {
  mkdirSync(join(OUT, 'saves'), { recursive: true })
  writeFileSync(join(OUT, 'saves', `${name}.json`), JSON.stringify(career.exportSnapshot(name, new Date(0).toISOString())))
  writeFileSync(join(OUT, `${name}.meta.json`), JSON.stringify(extra, null, 2))
}

describe.skipIf(!OUT)('decision-scene saves', () => {
  it('a scene the season raised, and a callback', () => {
    const seed = 2029
    const d = data(seed)
    const career = new Career(d, seed, d.league.teams[0]!)
    const c = career as any
    const scanned = (): any => c.interactions.find((i: any) => i.status === 'open' && c.decisionEventFor.has(i.id))
    // Play on (leaving any scene that isn't a library scene to the AGM) until
    // the library raises one by itself.
    for (let i = 0; i < 300 && !scanned(); i++) {
      if (career.getStaffMeeting()) career.submitStaffMeeting({})
      for (const it of c.interactions.filter((x: any) => x.status === 'open')) career.respondToInteraction(it.id, it.options[it.options.length - 1].id)
      career.step()
    }
    const first = scanned()
    expect(first, 'a scene should have come up').toBeDefined()
    save(career, 'scene-a', { eventId: c.decisionEventFor.get(first.id), player: first.playerId })

    // Answer it in his face, then bring the callback forward: a month later,
    // his agent comes back with what the GM said.
    const firm = first.options.find((o: any) => o.id !== 'agm') ?? first.options[0]
    career.respondToInteraction(first.id, firm.id)
    const p = c.userTeam.roster.map((id: any) => c.data.players.get(id)).find((x: any) => x.position !== 'G' && x.id !== first.playerId)
    p.contract.yearsRemaining = 1
    p.form = 0
    c.decisionMemory.push({
      playerId: p.id, eventId: 'ev.room.healthy-scratch-vet', optionId: 'door',
      said: "I don't owe minutes to anyone. Door's behind you.", tags: ['burnedHim'], year: c.year, day: c.currentDay - 30,
    })
    c.lastDecisionDay = -999
    for (const k of ['staffMeetingScene', 'scoutMeetingScene']) c[k] = null
    c.scoutDigestPending = false
    c.deadlineHold = false
    const keep = c.userTeam.roster
    const aff = c.userTeam.affiliateId
    c.userTeam.roster = [p.id]
    c.userTeam.affiliateId = undefined
    c.interactions = c.interactions.filter((i: any) => i.status !== 'open')
    c.maybeRaiseDecisionEvent(c.currentDay)
    c.userTeam.roster = keep
    c.userTeam.affiliateId = aff
    const cb = scanned()
    expect(cb, 'the callback should be open').toBeDefined()
    save(career, 'scene-b', { eventId: c.decisionEventFor.get(cb.id), player: p.name })
  }, 900_000)
})
