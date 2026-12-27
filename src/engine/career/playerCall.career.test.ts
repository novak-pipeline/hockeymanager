/**
 * A player's call is a conversation on the phone (docs/PHONE.md). Every kind of talk and
 * every authored scene is walked to an end by every answer and every second beat, with and
 * without questions, in one real career; nothing may be left hanging, unfilled or untrue.
 */
import { describe, expect, it } from 'vitest'
import { generateFictionalWorld } from '@data/fictionalWorld'
import type { Player } from '@domain'
import { optionsFor, type PlayerInteraction } from '@engine/league/interactions'
import { rememberMorale } from '@engine/league/moraleMemory'
import { talkKindOf, talkOptionsFor } from '@engine/league/moodReactions'
import { answerCall, takeCall } from '@engine/phone/playerCall'
import { SCENE_CALLS } from '@engine/phone/sceneCalls'
import { ASK_POOL, BEAT_POOL, CLOSE_POOL, HOLD_POOL, LATER_POOL, SAY, TOLD_POOL } from '@engine/phone/playerCallLines'
import { DECISION_EVENTS, decisionOptions } from '@engine/story/decisionEvents'
import { CLUB_SCENES } from '@engine/story/clubScenes'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
const data = generateFictionalWorld({ seed: 2029 })
const career = new Career(data, 2029, data.league.teams[3]!)
const c = career as any
for (let i = 0; i < 400 && !(c.phase === 'regularSeason' && c.userTeamGamesPlayed?.() >= 24); i++) {
  if (c.phase === 'regularSeason' && c.schedule?.length === 0) break
  career.advanceDay()
  if (c.phase === 'regularSeason' && [...c.gp.values()].some((n: number) => n >= 24)) break
}
const SLOTS: Record<string, string> = { friend: 'Doyle', friendFull: 'Bo Doyle', mate: 'Hanley', mateFull: 'Ed Hanley', captain: 'Roach', captainFull: 'Al Roach', coach: 'Marsh', date: 'Nov 10', letter: 'A', line: 'third line' }
const men = (): Player[] => c.userTeam.roster.map((id: string) => c.data.players.get(id)).filter(Boolean)
const BAD = /undefined|NaN|\{[a-zA-Z]|\bnull\b|\[object|\bnone times\b| {2}/

let n = 0
type Make = () => PlayerInteraction
const base = (p: Player, x: Partial<PlayerInteraction>): PlayerInteraction => {
  const i = { id: `t${n++}`, playerId: p.id as string, teamId: c.userTeamId, year: c.year, day: c.currentDay, kind: 'unhappy', severity: 'mild', message: `I'd like a word.`, options: optionsFor('unhappy'), status: 'open', ...x } as PlayerInteraction
  c.interactions = [i]
  c.playerPromises = []
  p.morale = 50
  return i
}
/** One talk, by the answers a chooser gives. Returns every line said. */
function run(i: PlayerInteraction, choose: (ids: string[], step: number) => string): string[] {
  // The engine under phoneCall/phoneAnswer, without drawing the page at every step.
  const h = c.callHost(i)
  takeCall(i, h)
  const t = i.talk!
  let steps = 0
  while (i.status === 'open') {
    expect(t.options.length, `stuck: ${i.message}`).toBeGreaterThan(0)
    expect(new Set(t.options.map((o) => o.text)).size, t.options.map((o) => o.text).join(' | ')).toBe(t.options.length)
    for (const o of t.options) expect(`${o.id}: ${o.text}`).not.toMatch(BAD)
    expect(answerCall(i, h, choose(t.options.map((o) => o.id), steps))).toBe(true)
    expect(++steps, `never ends: ${i.message}`).toBeLessThan(12)
  }
  const said = i.talk!.said
  for (const l of said) { expect(l.text).not.toMatch(BAD); if (!l.call) expect(l.text.trim().length).toBeGreaterThan(0) }
  expect(i.talk!.options).toEqual([])
  return said.map((l) => l.text)
}
/** Every answer × every second beat, cold and after every question. */
function walk(make: Make, must: string[]): number {
  let runs = 0
  const reached = new Set<string>()
  for (const askAll of [false, true]) {
    const first: string[] = []
    { const i = make(), h = c.callHost(i); takeCall(i, h); const t = i.talk!
      while (askAll && t.options.some((o) => o.ask)) answerCall(i, h, t.options.find((o) => o.ask)!.id)
      first.push(...t.options.filter((o) => !o.ask && o.id !== 'later').map((o) => o.id)) }
    for (const f of first) {
      for (let b = 0; b < 4; b++) {
        const i = make()
        let done = false, most = 0
        run(i, (ids) => {
          if (askAll && !done) { const a = ids.find((x) => x.startsWith('ask:')); if (a) return a }
          if (!done && ids.includes(f)) { done = true; return f }
          most = Math.max(most, ids.length)
          return [...ids].sort()[Math.min(b, ids.length - 1)]!
        })
        reached.add(i.chosenOptionId!)
        runs++
        if (b >= most - 1) break
      }
    }
  }
  for (const m of must) expect([...reached], `answers of ${make().message}`).toContain(m)
  return runs
}

describe('a player calls', () => {
  it('starts from a season with games in it', () => {
    expect(c.phase).toBe('regularSeason')
    expect(Math.max(...c.gp.values())).toBeGreaterThan(15)
  })

  it('every plain concern runs to an end by every path', () => {
    const [a, b, g] = [men().find((p) => p.position !== 'G' && p.contract.yearsRemaining === 1) ?? men()[0]!, men().find((p) => p.position === 'D')!, men().find((p) => p.position === 'G')!]
    for (const p of [a, b, g]) for (const kind of ['iceTime', 'future', 'tradeRequest', 'unhappy', 'feud'] as const) for (const severity of ['mild', 'serious'] as const) {
      const opts = optionsFor(kind)
      walk(() => base(p, { kind, severity, options: optionsFor(kind) }), opts.map((o) => o.id))
    }
  }, 600_000)

  it('every talk about something you did runs to an end by every path', () => {
    const p = men().find((x) => x.position !== 'G')!
    for (const cause of ['friendTraded', 'passedOver', 'letterTaken', 'coachGone', 'movedDown', 'splitLine', 'outInMedia', 'calledOut'] as const) {
      const make = (): PlayerInteraction => {
        p.moraleMemory = []
        rememberMorale(p, { kind: cause, year: c.year, day: c.currentDay, date: '2026-11-10', note: () => 'x', scale: 1.2, about: SLOTS })
        return base(p, { kind: talkKindOf(cause), cause, options: talkOptionsFor(cause, SLOTS, { stay: true, letter: false }) })
      }
      walk(make, ['supportive', 'firm', 'dismissive'])
    }
    for (const cause of ['scratched', 'buried', 'brokenPromise', 'contractSnub', 'ignored', 'grievance', 'dismissed', 'roleForced', 'systemClash'] as const) {
      walk(() => { p.moraleMemory = []; rememberMorale(p, { kind: cause as never, year: c.year, day: c.currentDay, date: '2026-11-10', note: () => 'x', scale: 1.2 }); return base(p, { kind: talkKindOf(cause as never), cause: cause as never }) }, ['supportive'])
    }
    for (const about of ['shopped', 'scratched', 'sentDown'] as const) walk(() => base(p, { about, severity: 'serious' }), ['supportive'])
  }, 600_000)

  it('every authored scene keeps every one of its answers, on the phone or in the office', () => {
    let calls = 0, office = 0
    for (const ev of [...DECISION_EVENTS, ...CLUB_SCENES]) {
      const p = men().find((x) => (ev.id.includes('goalie') || ev.id.includes('crease') ? x.position === 'G' : x.position !== 'G'))!
      const fill = (s: string): string => s.replace(/\{name\}/g, p.name).replace(/\{last\}/g, p.name.split(' ').pop()!).replace(/\{[a-zA-Z]+\}/g, '12')
      const x = SCENE_CALLS[ev.id]
      const make = (): PlayerInteraction => {
        const i = base(p, { scene: true, severity: 'serious', message: fill(ev.scene), ...(x ? { spoken: fill(x.say) } : {}), ...(ev.speaker ? { speaker: ev.speaker } : {}), options: decisionOptions(ev).map((o) => ({ id: o.id, label: fill(o.label), tone: 'firm' as const })) } as Partial<PlayerInteraction>)
        c.decisionEventFor.set(i.id, ev.id)
        c.decisionMateFor.set(i.id, men()[9]!.id)
        return i
      }
      if (x) calls++; else office++
      // Some acts need the club to be able to do them; the others must all be reachable.
      walk(make, decisionOptions(ev).filter((o) => !(o.effects as any).act).map((o) => o.id))
      for (const k of Object.keys(x?.you ?? {})) expect(decisionOptions(ev).map((o) => o.id), `${ev.id} has no answer ${k}`).toContain(k)
      for (const k of (x?.say.match(/\{(\w+)\}/g) ?? [])) expect(`${ev.scene}${ev.headline ?? ''}{last}{name}{age}{gp}`, `${ev.id} says ${k}`).toContain(k)
    }
    for (const id of Object.keys(SCENE_CALLS)) expect([...DECISION_EVENTS, ...CLUB_SCENES].some((e) => e.id === id), id).toBe(true)
    expect(calls).toBeGreaterThan(40)
    expect(office).toBeGreaterThan(5)
  }, 600_000)

  it('what he tells you is true today', () => {
    const p = men().find((x) => x.position !== 'G' && (c.gp.get(x.id) ?? 0) >= 15)!
    const i = base(p, { kind: 'iceTime', options: optionsFor('iceTime') })
    const f = c.callRead(i).f
    const t = c.totals.get(p.id)
    expect(f.gp).toBe(c.gp.get(p.id))
    const log = c.playerGameLog.get(p.id).filter((e: any) => !e.playoff && e.toi > 0).slice(-5)
    const g = log.reduce((x: number, e: any) => x + e.goals, 0)
    if (g === 0) expect(f.last5).not.toMatch(/goal/); else expect(f.last5).toMatch(/goal/)
    expect(Math.round(t.toi / c.gp.get(p.id) / 60)).toBeGreaterThan(0)
    expect(f.coach).toBe(c.getTeamStaff(c.userTeamId).headCoach.name)
  })

  it('"I\'ll call you back" keeps him waiting for the day he named, once', () => {
    const p = men()[5]!
    const i = base(p, { kind: 'unhappy' })
    career.phoneCall(`pi:${i.id}`, 'take')
    let t = career.phoneAnswer(`pi:${i.id}`, 'later')!
    expect(i.status).toBe('open')
    expect(t.ringing).toBe(true)
    expect(t.talk?.promised).toBe(true)
    const by = i.talk!.back!.day
    i.day = by - 8
    c.expireStaleInteractions(by)
    expect(i.status).toBe('open')
    t = career.phoneCall(`pi:${i.id}`, 'take')!
    expect(t.options.some((o) => o.id === 'later')).toBe(false)
    c.expireStaleInteractions(by + 1)
    expect(i.chosenOptionId).toBe('ignored')
    c.settleCalls()
    expect(i.talk!.step).toBe('over')
    expect(career.getPhoneThread(`player:${i.playerId}`)!.talkId).not.toBe(`pi:${i.id}`)
  })

  it('a promise has the date you gave, and the coach reports back', () => {
    const p = men().find((x) => x.position !== 'G')!
    const due = (beat: string): number => {
      const i = base(p, { kind: 'iceTime', options: optionsFor('iceTime') })
      run(i, (ids) => ids.find((x) => x === beat) ?? 'say:promise')
      return c.playerPromises.at(-1).dueDay - c.currentDay
    }
    expect(due('b:t21')).toBe(21)
    expect(due('b:t35')).toBe(35)
    const i = base(p, { kind: 'iceTime', options: optionsFor('iceTime') })
    run(i, (ids) => ids.find((x) => x === 'ask:coach' || x === 'do:coach' || x === 'b:tomorrow') ?? ids[0]!)
    expect(i.talk!.coachDay).toBe(c.currentDay + 1)
    const said = (): number => career.getPhoneThread('coach')?.msgs.length ?? 0
    const before = said()
    c.currentDay++; c.settleCalls(); c.currentDay--
    expect(said()).toBe(before + 1)
  })

  it('an open talk from before this existed is answered on the phone, and a save carries one half way', () => {
    const p = men()[3]!
    const i = base(p, { message: 'He never got over it.', options: [{ id: 'promise', label: 'Level with him — and promise him clarity', tone: 'promise' }, { id: 'supportive', label: 'x', tone: 'supportive' }], severity: 'serious' })
    expect(c.callRead(i).topic).toBe('clarity')
    career.phoneCall(`pi:${i.id}`, 'take')
    const back = Career.fromSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot("t", "2026-12-27"))))
    const t = back.getPhoneThread(`player:${i.playerId}`)!
    expect(t.talkId).toBe(`pi:${i.id}`)
    expect(t.options.length).toBeGreaterThan(1)
    expect(back.phoneAnswer(t.talkId!, 'say:supportive')!.msgs.length).toBeGreaterThan(t.msgs.length)
    // The old way in (the autopilot, the assistant) still ends it.
    expect(back.respondToInteraction(i.id, 'supportive').ok).toBe(true)
    ;(back as any).settleCalls()
    expect((back as any).interactions.find((x: any) => x.id === i.id).talk.step).toBe('over')
  })

  it('the inbox records the talk and links to it', () => {
    const p = men()[4]!
    const i = base(p, {})
    expect(career.getInbox().interactions![0]!.threadId).toBe(`player:${i.playerId}`)
    run(i, (ids) => ids.find((x) => !x.startsWith('ask:') && x !== 'later')!)
    const box = career.getInbox()
    expect(box.interactions).toBeUndefined()
    expect(box.talked).toMatchObject({ threadId: `player:${i.playerId}`, name: p.name })
  })
})

describe('the words', () => {
  const pools = { ...Object.fromEntries(Object.entries(ASK_POOL).map(([k, v]) => [`ask.${k}`, v])), TOLD_POOL, HOLD_POOL, CLOSE_POOL, LATER_POOL, ...Object.fromEntries(Object.entries(BEAT_POOL).map(([k, v]) => [`beat.${k}`, v])) }
  it('no sibling stands alone: every condition has at least three lines', () => {
    for (const [name, pool] of Object.entries(pools)) {
      const by = new Map<string, number>()
      for (const v of pool) { const k = JSON.stringify(v.conditions ?? {}); by.set(k, (by.get(k) ?? 0) + 1) }
      for (const [k, count] of by) expect(count, `${name} ${k}`).toBeGreaterThanOrEqual(3)
      expect(new Set(pool.map((v) => v.id)).size, name).toBe(pool.length)
    }
  })
  it('no tells, no effect on a label', () => {
    const all = [...Object.values(pools).flat().map((v) => v.text), ...Object.values(SAY).flatMap((x) => Object.values(x).flat()), ...Object.values(SCENE_CALLS).flatMap((x) => [x.say, ...Object.values(x.you ?? {})])]
    expect(all.length).toBeGreaterThan(400)
    for (const t of all) expect(t).not.toMatch(/at the end of the day|speaks volumes|sends? a message|crucial|pivotal|not just|morale|undefined|\boverall\b|\(\+|—/i)
  })
})
