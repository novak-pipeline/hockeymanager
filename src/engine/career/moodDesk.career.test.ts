/** The mood desk in a real career: what you do reaches the men it touches, the
 *  Dynamics screen says why, and nobody is punished for leaving it alone. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player } from '@domain'
import { MEMORY_NOTES, rememberMorale } from '@engine/league/moraleMemory'
import { Career } from './career'
import { emptyMoodDesk, tickMoodDesk } from './moodDesk'

/* eslint-disable @typescript-eslint/no-explicit-any */
function make(seed: number): { career: Career; c: any; roster: Player[] } {
  const data = generateLeague({ seed })
  const career = new Career(data, seed, data.league.teams[0]!)
  const c = career as any
  for (let i = 0; i < 60 && c.phase !== 'regularSeason'; i++) career.advanceDay()
  return { career, c, roster: c.userTeam.roster.map((id: string) => c.data.players.get(id)) }
}
const kinds = (p: Player): string[] => (p.moraleMemory ?? []).map((m) => m.kind)
const hurt = (c: any, p: Player): void => { rememberMorale(p, {
  kind: 'friendTraded', year: c.year, day: c.currentDay, date: '2026-11-10',
  note: MEMORY_NOTES.friendTraded('Bo Doyle', 'traded'), scale: 1.2, about: { friend: 'Doyle', friendFull: 'Bo Doyle', date: 'Nov 10' },
}) }

describe('the mood desk', () => {
  const w = make(801)

  it('letting a man go hurts his friends, and says who', () => {
    const { c, roster } = w
    const [a, b, other] = roster.filter((p) => p.position !== 'G') as [Player, Player, Player]
    const lr = c.lockerRooms.get(c.userTeamId)
    lr.relationships = [{ a: a.id, b: b.id, kind: 'friendship', strength: 70, sinceYear: c.year }]
    c.userTeam.roster = c.userTeam.roster.filter((x: string) => x !== a.id)
    c.moodFriendLeft(a.id, 'traded')
    c.userTeam.roster.push(a.id)
    expect(kinds(b)).toContain('friendTraded')
    expect(b.moraleMemory!.find((m) => m.kind === 'friendTraded')!.note).toContain(a.name)
    expect(kinds(other)).not.toContain('friendTraded')
  })

  it('his mood, the reasons and the remedy are on Dynamics, for your club only', () => {
    const { career, c } = w
    const d = career.getTeamDynamics(c.userTeamId as string)
    expect(Object.keys(d.moods!).length).toBe(d.happinessRows.length)
    for (const m of Object.values(d.moods!)) {
      expect(m.reasons.length).toBeGreaterThan(0)
      for (const r of m.reasons) expect(r.text).not.toMatch(/undefined|NaN|\{|influence/)
    }
    expect(Object.values(d.moods!).some((m) => m.reasons.some((r) => /good friend|traded|Traded/.test(r.text)))).toBe(true)
    const rival = [...c.data.teams.keys()].find((id: string) => id !== c.userTeamId) as string
    expect(career.getTeamDynamics(rival).moods).toBeUndefined()
  })

  it('you can call him in: a good answer takes the edge off, and he is not asked twice', () => {
    const { career, c, roster } = w
    const p = roster.filter((x) => x.position !== 'G')[4]!
    p.moraleMemory = []; hurt(c, p)
    const before = p.moraleMemory!.find((m) => m.kind === 'friendTraded')!.weight
    const res = career.haveWord(p.id as string)
    expect(res.ok).toBe(true)
    const open = career.getInbox().interactions!.find((i) => i.id === res.interactionId)!
    expect(open.byGm).toBe(true)
    expect(open.options.length).toBeGreaterThanOrEqual(3)
    expect(career.respondToInteraction(open.id, 'supportive').ok).toBe(true)
    expect(p.moraleMemory!.find((m) => m.kind === 'friendTraded')?.weight ?? 0).toBeGreaterThanOrEqual(before)
    expect(career.haveWord(p.id as string).ok).toBe(false)
  })

  it('a conversation about something you did, left unanswered, costs nothing', () => {
    const { c, roster } = w
    const p = roster.filter((x) => x.position !== 'G')[6]!
    p.moraleMemory = []; hurt(c, p)
    const res = c.haveWord(p.id)
    expect(res.ok).toBe(true)
    const morale = p.morale
    c.expireStaleInteractions(c.currentDay + Career.CONCERN_EXPIRY_DAYS)
    const it = c.interactions.find((i: any) => i.id === res.interactionId)
    expect(it.outcome).toMatch(/You didn't get to it\./)
    expect(p.morale).toBeGreaterThanOrEqual(morale)
    expect(kinds(p)).not.toContain('ignored')
  })

  it('an A for the man passed over settles it, and he wears it', () => {
    const { c, roster } = w
    c.userTeam.alternateCaptainIds = []
    const p = roster.filter((x) => x.position !== 'G' && x.id !== c.userTeam.captainId)[8]!
    p.moraleMemory = []
    rememberMorale(p, { kind: 'passedOver', year: c.year, day: c.currentDay, date: '2026-11-10', note: MEMORY_NOTES.passedOver('Bo Doyle'), scale: 1.2, about: { captain: 'Doyle', captainFull: 'Bo Doyle' } })
    c.interactions = []
    const res = c.haveWord(p.id)
    expect(res.ok).toBe(true)
    expect(c.interactions[0].options[0].id).toBe('letter')
    c.respondToInteraction(res.interactionId, 'letter')
    expect(c.userTeam.alternateCaptainIds).toContain(p.id)
    expect(kinds(p)).not.toContain('passedOver')
  })

  it('at most two talks in any seven days, however much you have done', () => {
    const { c, roster } = w
    c.interactions = []
    c.moodDesk = emptyMoodDesk(c.year)
    const start = c.currentDay
    for (const p of roster) { p.moraleMemory = []; p.personality.ambition = 18; hurt(c, p); c.moodDesk.pending.push({ playerId: p.id, cause: 'friendTraded', day: start }) }
    for (let i = 1; i <= 15; i++) {
      c.currentDay = start + i
      c.interactions.forEach((x: any) => { x.status = 'resolved'; x.resolvedDay ??= c.currentDay })
      tickMoodDesk(c.moodDesk, c.moodHost(), false)
    }
    c.currentDay = start
    const days: number[] = c.interactions.map((i: any) => i.day)
    expect(days.length).toBeGreaterThan(0)
    for (const d of days) expect(days.filter((x) => x >= d && x < d + 7).length).toBeLessThanOrEqual(2)
  })

  it('a coach run board never writes a demotion, and the desk survives a save', () => {
    const { career, c } = make(802)
    for (let i = 0; i < 25; i++) career.advanceDay()
    c.interactions.forEach((x: any) => { x.status = 'resolved' })
    for (const id of c.userTeam.roster) expect(kinds(c.data.players.get(id))).not.toContain('movedDown')
    const back = Career.fromSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-12-22')))) as any
    expect(back.moodDesk).toEqual(JSON.parse(JSON.stringify(c.moodDesk)))
    const old = JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-12-22')))
    delete old.moodDesk
    expect((Career.fromSnapshot(old) as any).moodDesk.pending).toEqual([])
  })
})
