/** Reactions to what the GM does: the pools hold together, personality matters,
 *  and the spread of mood and personalities stays inside its bounds. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player } from '@domain'
import { Rng } from '@engine/shared/rng'
import { personalityArchetype } from '@engine/career/personalityType'
import { initLockerRoom } from './lockerRoom'
import { rollPersonality } from './personalityRoll'
import { formFriendships, friendsOf, spreadMood } from './moodSpread'
import {
  COACH_ROOM_POOL, MOOD_TALK_POOL, ROOM_WORD_POOL, TALK_CAUSES, WORD_POOL,
  friendLeftScale, movedDownScale, outInMediaScale, passedOverScale, resultScale, talkOptionsFor,
} from './moodReactions'

const SLOTS: Record<string, string[]> = {
  friendTraded: ['friend'], passedOver: ['captain'], letterTaken: ['letter'], coachGone: ['coach'],
  movedDown: ['line'], splitLine: ['mate'], outInMedia: [], calledOut: [], systemClash: ['coach'],
}
const slotsIn = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!)
const man = (over: Partial<Player['personality']>, rest: Partial<Player> = {}): Player =>
  ({ age: 26, morale: 60, personality: { ambition: 10, professionalism: 10, loyalty: 10, temperament: 10, determination: 10, ...over }, ...rest }) as Player

describe('what players say about it', () => {
  it('every cause has at least three lines for every manner, and ids are unique', () => {
    for (const cause of TALK_CAUSES) for (const manner of ['hot', 'pro', 'plain']) {
      expect(MOOD_TALK_POOL.filter((v) => v.conditions?.cause === cause && v.conditions?.manner === manner).length, `${cause}/${manner}`).toBeGreaterThanOrEqual(3)
    }
    // A coach leaving gets one word from the whole room instead (COACH_ROOM_POOL).
    for (const cause of TALK_CAUSES.filter((x) => x !== 'coachGone')) expect(ROOM_WORD_POOL.filter((v) => v.conditions?.cause === cause).length, cause).toBeGreaterThanOrEqual(3)
    for (const has of ['both', 'up', 'down']) expect(COACH_ROOM_POOL.filter((v) => v.conditions?.has === has).length, has).toBeGreaterThanOrEqual(2)
    const all = [...MOOD_TALK_POOL, ...WORD_POOL, ...ROOM_WORD_POOL, ...COACH_ROOM_POOL]
    expect(new Set(all.map((v) => v.id)).size).toBe(all.length)
  })

  it('no line asks for a fact the cause does not carry, prints a digit, or uses an em dash', () => {
    for (const v of [...MOOD_TALK_POOL, ...WORD_POOL, ...ROOM_WORD_POOL]) {
      const cause = v.conditions?.cause as string
      const allowed = [...(SLOTS[cause] ?? []), 'date', 'who', 'teller']
      for (const s of slotsIn(`${v.text} ${v.text2 ?? ''}`)) expect(allowed, `${v.id} {${s}}`).toContain(s)
      expect(`${v.text} ${v.text2 ?? ''}`, v.id).not.toMatch(/[—\d]/)
    }
  })

  it('every cause offers a real choice, and only offers what is there to give', () => {
    for (const cause of TALK_CAUSES) {
      const none = talkOptionsFor(cause, {}, { stay: false, letter: false })
      expect(none.length, cause).toBeGreaterThanOrEqual(3)
      expect(none.some((o) => o.id === 'letter')).toBe(false)
    }
    expect(talkOptionsFor('passedOver', {}, { stay: false, letter: true })[0]!.id).toBe('letter')
    expect(talkOptionsFor('friendTraded', {}, { stay: false, letter: true }).some((o) => o.id === 'promise')).toBe(false)
  })
})

describe('personality decides how much it matters', () => {
  it('the ambitious mind a demotion more, the loyal a friend leaving, the driven a result', () => {
    expect(movedDownScale(man({ ambition: 18 }))).toBeGreaterThan(movedDownScale(man({ ambition: 4 })))
    expect(passedOverScale(man({ ambition: 18 }))).toBeGreaterThan(passedOverScale(man({ ambition: 9 })))
    expect(friendLeftScale(man({ loyalty: 18 }), 50, false)).toBeGreaterThan(friendLeftScale(man({ loyalty: 4 }), 50, false))
    expect(friendLeftScale(man({}), 50, true)).toBeLessThan(friendLeftScale(man({}), 50, false))
    expect(outInMediaScale(man({}), true)).toBeLessThan(outInMediaScale(man({}), false))
    expect(resultScale(man({ determination: 19, temperament: 4 }))).toBeGreaterThan(resultScale(man({ determination: 4, temperament: 18 })))
  })
})

describe('the personality roll', () => {
  it('gives a believable league: some hotheads, no club full of them, most men ordinary', () => {
    for (const seed of [2029, 2030, 2031]) {
      const data = generateLeague({ seed })
      const kinds = (ids: readonly unknown[]): string[] => ids.map((id) => personalityArchetype(data.players.get(id as never)!).key)
      const clubs = data.league.teams.map((t) => kinds(data.teams.get(t)!.roster))
      const all = clubs.flat()
      const share = (xs: string[], k: string): number => xs.filter((x) => x === k).length / xs.length
      expect(share(all, 'volatile')).toBeGreaterThan(0.04)
      expect(share(all, 'volatile')).toBeLessThan(0.13)
      for (const c of clubs) expect(share(c, 'volatile')).toBeLessThan(0.35)
      expect(share(all, 'balanced')).toBeLessThan(0.75)
    }
  })

  it('spends one draw a trait, so the rest of a seeded world is unmoved', () => {
    const a = new Rng(5); const b = new Rng(5)
    rollPersonality(a); for (let i = 0; i < 5; i++) b.next()
    expect(a.next()).toBe(b.next())
  })
})

describe('mood travels, gently', () => {
  const data = generateLeague({ seed: 11 })
  const team = data.teams.get(data.league.teams[0]!)!
  const fresh = (): { room: ReturnType<typeof initLockerRoom>; roster: Player[] } => {
    const roster = team.roster.map((id) => structuredClone(data.players.get(id)!))
    return { room: initLockerRoom({ roster, year: 2026, rng: new Rng(3) }), roster }
  }

  it('no man moves more than half a point a night, and bad news travels slower', () => {
    const { room, roster } = fresh()
    roster.forEach((p, i) => { p.morale = i % 2 ? 95 : 5 })
    const before = roster.map((p) => p.morale)
    spreadMood(room, roster, team.lines)
    roster.forEach((p, i) => {
      expect(p.morale - before[i]!).toBeLessThanOrEqual(0.5 + 1e-9)
      expect(p.morale - before[i]!).toBeGreaterThanOrEqual(-0.25 - 1e-9)
    })
  })

  it('men who play together all season become friends, up to a limit', () => {
    const { room, roster } = fresh()
    const l = team.lines!
    room.familiarity = [...l.forwards, ...l.defensePairs].flatMap((u) => u.flatMap((a, i) => u.slice(i + 1).map((b): [string, number] => [[a as string, b as string].sort().join('|'), 90])))
    const rng = new Rng(9)
    for (let w = 0; w < 60; w++) formFriendships(room, roster, 2026, rng)
    const n = room.relationships.filter((r) => r.kind === 'friendship').length
    expect(n).toBeGreaterThan(2)
    expect(n).toBeLessThanOrEqual(12)
    for (const p of roster) expect(friendsOf(room, p.id as string).length).toBeLessThanOrEqual(5)
  })
})
