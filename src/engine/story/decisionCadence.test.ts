/**
 * Decision scenes in a running career (docs/STORY-ALIVE-DESIGN.md pillar 2):
 * the cadence cap, the AGM's escape, the beat-gate hold, and callbacks that
 * quote the GM's own words back. The library's own rules live in
 * decisionEvents.test.ts; this file is about how the career delivers them.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from '@engine/career/career'
import { AGM_OPTION_ID } from './decisionEvents'

/* eslint-disable @typescript-eslint/no-explicit-any */
function freshCareer(seed: number): Record<string, any> {
  const data = generateLeague({ seed })
  return new Career(data, seed, data.league.teams[0]!) as unknown as Record<string, any>
}

/** Raise with only these men in the scan, so a test can pin its subject. */
function raiseFor(c: Record<string, any>, ids: unknown[], day: number): void {
  const keepRoster = c.userTeam.roster
  const keepAffiliate = c.userTeam.affiliateId
  c.userTeam.roster = ids
  c.userTeam.affiliateId = undefined
  c.maybeRaiseDecisionEvent(day)
  c.userTeam.roster = keepRoster
  c.userTeam.affiliateId = keepAffiliate
}

describe('decision scenes — delivery in a career', () => {
  it('a season of scenes: never two within ten days, no man more than twice, every unanswered one goes to the AGM', () => {
    const c = freshCareer(61)
    const career = c as unknown as Career
    // Sim the regular season without answering anything.
    for (let i = 0; i < 400 && c.phase !== 'playoffs' && c.phase !== 'offseason'; i++) career.step()
    const year = c.year
    const raised = c.contentLedger.filter((u: any) => u.variantId.startsWith('ev.') && u.year === year)
      .map((u: any) => u.day).sort((a: number, b: number) => a - b)
    console.info(`decision scenes this season: ${raised.length} on days ${raised.join(', ')}`)
    expect(raised.length, 'a season should raise some scenes').toBeGreaterThan(2)
    for (let i = 1; i < raised.length; i++) expect(raised[i] - raised[i - 1]).toBeGreaterThanOrEqual(10)
    const per = new Map<string, number>()
    for (const m of c.decisionMemory.filter((m: any) => m.year === year)) per.set(m.playerId, (per.get(m.playerId) ?? 0) + 1)
    for (const n of per.values()) expect(n).toBeLessThanOrEqual(2)
    // Nobody answered: the assistant GM took every one that has run its course,
    // and none was booked as "you never answered".
    const scenes = c.interactions.filter((i: any) => i.scene && i.year === year && i.status === 'resolved')
    for (const i of scenes) {
      if (!c.decisionMemory.some((m: any) => m.day === i.day && m.playerId === i.playerId)) continue
      expect(i.chosenOptionId).toBe(AGM_OPTION_ID)
      expect(i.outcome).not.toMatch(/never answered/)
    }
    expect(c.decisionMemory.filter((m: any) => m.year === year).every((m: any) => m.tags.includes('sentToAgm'))).toBe(true)
  }, 300_000)

  it('a one-moment scene (rematch, arrival, elimination) still owes a week to the last one', () => {
    const c = freshCareer(66)
    c.phase = 'regularSeason'
    c.interactions = []
    c.lastDecisionDay = 100
    const scenes = (): number => c.interactions.filter((i: any) => i.scene).length
    for (const day of [100, 103, 106]) {
      c.currentDay = day
      c.raiseRaceScene('ev.race.eliminated', 'x')
      expect(scenes(), `day ${day}`).toBe(0)
    }
    c.currentDay = 107
    c.raiseRaceScene('ev.race.eliminated', 'x')
    expect(scenes()).toBe(1)
    expect(c.lastDecisionDay).toBe(107)
  })

  it('a feud or a storyline scene starts the same week, and waits for it', () => {
    const c = freshCareer(66)
    c.phase = 'regularSeason'
    c.interactions = []
    c.currentDay = 100
    c.lastDecisionDay = -999
    const [a, b] = c.userTeam.roster as string[]
    c.raiseFeud({ kind: 'roleTaken', aId: a, bId: b, year: c.year, day: 99, date: '2026-12-01', slot: 'first line' }, 100)
    expect(c.lastDecisionDay).toBe(100)
    c.interactions = []
    c.currentDay = 106
    expect(c.storylineWorld().deskFree).toBe(false)
    c.raiseRaceScene('ev.race.eliminated', 'x')
    expect(c.interactions).toHaveLength(0)
    c.currentDay = 107
    expect(c.storylineWorld().deskFree).toBe(true)
    c.storylineHost().raiseScene({ subjectId: a, speaker: 'player', headline: 'h', text: 't', options: [] })
    expect(c.lastDecisionDay).toBe(107)
  })

  it('stays silent while a beat gate holds the desk', () => {
    const c = freshCareer(62)
    const vet = c.data.players.get(c.userTeam.roster[0])!
    vet.age = 34
    vet.contract.yearsRemaining = 2
    vet.stats = [{ season: 2024, gamesPlayed: 800, ev: { timeOnIce: 0 }, pp: { timeOnIce: 0 }, pk: { timeOnIce: 0 } }]
    c.practiceState = { ...c.practiceState, scratched: [vet.id as string] }
    c.phase = 'regularSeason'
    c.lastDecisionDay = -999
    c.interactions = []
    c.deadlineHold = true
    raiseFor(c, [vet.id], 40)
    expect(c.interactions.filter((i: any) => i.status === 'open')).toHaveLength(0)
    c.deadlineHold = false
    raiseFor(c, [vet.id], 40)
    expect(c.interactions.filter((i: any) => i.status === 'open')).toHaveLength(1)
  })

  it('every scene carries the AGM option, and taking it is remembered', () => {
    const c = freshCareer(63)
    const vet = c.data.players.get(c.userTeam.roster[0])!
    vet.age = 34
    vet.contract.yearsRemaining = 2
    vet.stats = [{ season: 2024, gamesPlayed: 800, ev: { timeOnIce: 0 }, pp: { timeOnIce: 0 }, pk: { timeOnIce: 0 } }]
    c.practiceState = { ...c.practiceState, scratched: [vet.id as string] }
    c.phase = 'regularSeason'
    c.lastDecisionDay = -999
    c.interactions = []
    raiseFor(c, [vet.id], 40)
    const open = c.interactions.find((i: any) => i.status === 'open')
    expect(open.options.map((o: any) => o.id)).toContain(AGM_OPTION_ID)
    const before = vet.morale
    const r = c.respondToInteraction(open.id, AGM_OPTION_ID)
    expect(r.ok).toBe(true)
    expect(r.message).toMatch(/assistant GM/)
    expect(before - vet.morale).toBeLessThanOrEqual(3)
    expect(c.decisionMemory.at(-1).tags).toEqual(['sentToAgm'])
    expect(c.playerPromises.filter((p: any) => p.playerId === (vet.id as string))).toHaveLength(0)
  })

  it('a callback quotes the GM back: what he said, and when', () => {
    const c = freshCareer(64)
    const p = c.data.players.get(c.userTeam.roster.find((id: any) => c.data.players.get(id).position !== 'G'))!
    p.contract.yearsRemaining = 1
    p.form = 0
    c.phase = 'regularSeason'
    c.interactions = []
    // He was told something hard in an earlier scene, last season.
    c.decisionMemory = [{
      playerId: p.id as string, eventId: 'ev.room.healthy-scratch-vet', optionId: 'door',
      said: "I don't owe minutes to anyone. Door's behind you.", tags: ['burnedHim'], year: c.year - 1, day: 60,
    }]
    c.lastDecisionDay = -999
    raiseFor(c, [p.id], 90)
    const open = c.interactions.find((i: any) => i.status === 'open')
    expect(open, 'the callback should fire').toBeDefined()
    expect(c.decisionEventFor.get(open.id)).toBe('ev.callback.burned-agent-returns')
    expect(open.message).toContain("Door's behind you.")
    expect(open.message).toContain('last season')
    expect(open.message).not.toMatch(/\{[a-zA-Z]+\}/)
  })

  it('a remembered answer survives save and load', () => {
    const c = freshCareer(65)
    c.decisionMemory = [{ playerId: 'p1', eventId: 'ev.x', optionId: 'y', said: 'Hello.', tags: ['backedHim'], year: c.year, day: 3 }]
    const snap = c.exportSnapshot('t', 'now')
    const restored = Career.fromSnapshot(structuredClone(snap)) as unknown as Record<string, any>
    expect(restored.decisionMemory).toEqual(c.decisionMemory)
  })
})
