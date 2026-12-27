/** The phone (docs/PHONE.md): lines, talks, memory, volume. No career needed here. */
import { describe, expect, it } from 'vitest'
import { Rng } from '@engine/shared/rng'
import { isEligible, type ContentCtx, type ContentVariant } from '@engine/story/contentEngine'
import { fillable } from '@engine/story/prose'
import { answer, begin, letGo, pickUp, receive, settle, slotsOf, type PhoneHost } from './desk'
import { typed } from './hands'
import { PHONE_LINES } from './lines'
import { CALL_GAP, contacts, lineWords, phoneDay, reasons, topicsFor, type PhoneMan, type PhoneWorld } from './scan'
import { STORIES, storyOf, type StoryOption } from './stories'
import { addDays, dayGap, emptyPhone, hydratePhone, whenSaid, type PhoneEffect, type PhoneFacts, type PhoneState } from './types'

const START = '2030-10-08'
const man = (id: string, over: Partial<PhoneMan> = {}): PhoneMan => ({
  id, name: `Emil Stroud${id}`, age: 26, pos: 'winger', goalie: false, voice: 'quiet', determined: true, morale: 70, fatigue: 10, top: true, games: 200, agent: 'Dale Pruitt', dry: 0,
  ask: () => ({ ask: '$4 million', years: 'three years', combative: false, leaker: false }), ...over,
})
function world(today: string, over: Partial<PhoneWorld> = {}): PhoneWorld {
  return {
    today, playing: true, trading: true, club: { nick: 'Kings', city: 'Harbor', games: 20, place: '5th in the conference' },
    names: { coach: 'Rolf Haas', agm: 'Pia Lind', captain: 'Emil Stroud1' }, men: [man('1'), man('2', { voice: 'loud' }), man('3', { voice: 'dry', goalie: true, pos: 'goalie' })],
    run: null, next: [], gms: [{ teamId: 't9', name: 'Otto Brandt', club: 'Lakeside Owls', city: 'Lakeside', persona: 'shark', rel: 55, tight: true }],
    board: { mood: 'mid', mandate: 'the playoffs' }, roomMorale: 60, kept: [], scouts: [{ id: 's1', name: 'Ada Berg' }],
    feeler: () => ({ teamId: 't9', playerId: '1', need: 'a top-six winger' }),
    freeAgent: () => ({ id: 'fa1', name: 'Kurt Dalby', age: 33, pos: 'centre', agent: 'Dale Pruitt', ask: '$1.2 million' }),
    kid: () => ({ id: 'k1', name: 'Nils Ahl', age: 17, pos: 'centre', club: 'Norra', reason: 'The feet are quick.', doubt: "He isn't big and he won't be." }),
    trade: () => null, needOf: () => ({ need: 'a second-pair defenceman', mover: 'Igor Vane' }), whereIs: () => null, rng: (s) => new Rng(dayGap(START, today) * 31 + s + 7), ...over,
  }
}
function host(today: string, log: PhoneEffect[] = [], facts: PhoneFacts = {}): PhoneHost {
  return { today, year: 2030, day: dayGap(START, today), hand: () => undefined, apply: (e) => { log.push(e); return { facts } } }
}
const base: PhoneFacts = {
  playerId: '1', name: 'Emil Stroud', last: 'Stroud', age: 26, pos: 'winger', agent: 'Dale Pruitt', games: 200, injury: 'upper body thing', left: 'about two weeks', opp: 'Lakeside Owls',
  line: 'two goals and an assist', dry: 'six games without a point', teamId: 't9', gmName: 'Otto Brandt', club: 'Lakeside Owls', city: 'Lakeside', ask: '$4 million', years: 'three years', need: 'a top-six winger',
  mover: 'Igor Vane', until: 'Nov 14', said: 'Good luck over there', whenBare: 'November', day: 'tomorrow', promise: 'a bigger role and more ice time', stat: '12 points in 20 games', streak: 'five', place: '5th in the conference',
  reason: 'The feet are quick.', doubt: "He isn't big.", mandate: 'the playoffs', lowName: 'Vane', newFav: 'Lind', days: 40, capt: 'Holm', us: 6, them: 2, less: 4, ours: 'Holm', ourStat: '20 points in 30 games', theirs: 'Vane', theirStat: '18 points in 31 games',
}

describe('phone lines', () => {
  it('every line renders from the facts its story carries', () => {
    const slots = slotsOf({ ...base, when: 'in November' })
    for (const v of PHONE_LINES) expect(fillable(v, slots), v.id).toBe(true)
  })
  it('has unique ids and none of the machine tells', () => {
    expect(new Set(PHONE_LINES.map((v) => v.id)).size).toBe(PHONE_LINES.length)
    for (const v of PHONE_LINES) {
      expect(v.text, v.id).not.toMatch(/\b(delve|testament|journey|pivotal|crucial|showcase|elevate|game-changer|navigate|underscore)\b|at the end of the day|remains to be seen|sends a message|not just|—/i)
      expect(v.text, v.id).not.toMatch(/\b(overall|rating) \d/i)
    }
  })
  it('gives equal depth to every state that can pick a line', () => {
    const pools = new Map<string, ContentVariant[]>()
    for (const v of PHONE_LINES) { const k = v.id.replace(/\.\d+$/, ''); pools.set(k, [...(pools.get(k) ?? []), v]) }
    for (const [k, pool] of pools) {
      const ctxs = [...new Map(pool.map((v) => [JSON.stringify(v.conditions ?? {}), v.conditions ?? {}])).values()] as ContentCtx[]
      for (const c of ctxs) {
        const top = pool.filter((v) => isEligible(v, c) && Object.keys(v.conditions ?? {}).length === Object.keys(c).length)
        expect(top.length, `${k} ${JSON.stringify(c)}`).toBeGreaterThanOrEqual(3)
      }
    }
  })
  it('keeps names capitalised for a man who types in lower case', () => {
    const hand = { lower: true, bare: true, bursts: false }
    expect(typed('Thanks. Stroud is fine. I am too.', hand, new Set(['Stroud']))).toEqual(['thanks. Stroud is fine. I am too'])
    expect(typed('St. Louis next. Ok.', { ...hand, bursts: true, lower: false }, new Set())).toEqual(['St. Louis next', 'Ok'])
  })
  it('writes a stat line the way a fan reads it', () => {
    const l = { date: START, opp: 'x', saves: 31, shotsAgainst: 31, won: true }
    expect(lineWords({ ...l, goals: 1, assists: 0 }, false)).toBe('a goal')
    expect(lineWords({ ...l, goals: 2, assists: 1 }, false)).toBe('two goals and an assist')
  })
})

describe('phone talks', () => {
  /** Answers that are meant to leave things as they are. */
  const NEUTRAL = new Set(['ask.wait', 'tired.yours', 'room.thanks', 'kid.pass', 'kidAsk.pass', 'old.short'])
  it('every answer does something, leads on, or is a listed way to leave it', () => {
    for (const s of STORIES) for (const step of Object.values(s.steps)) for (const o of step.options as StoryOption[]) {
      const does = (o.fx?.({ ...base, tight: false }) ?? []).length > 0 || !!o.next || !!o.link
      expect(does || NEUTRAL.has(`${s.id}.${o.id}`), `${s.id}.${o.id}`).toBe(true)
      if (o.next) expect(s.steps[o.next], `${s.id}.${o.next}`).toBeDefined()
    }
  })
  it('a call: ring, let it go, call back, three exchanges, and the offer decides what he says', () => {
    const st = emptyPhone(); const log: PhoneEffect[] = []
    const t = receive(st, host(START, log), 'feeler', 'gm:t9', { ...base, voice: 'shark', tight: false })!
    expect(t.state).toBe('ring')
    letGo(st, host(START, log), t.id)
    expect(st.threads[0]!.msgs.some((m) => m.call === 'missed')).toBe(true)
    expect(log).toEqual([]) // he waits: no price yet
    pickUp(st, host(addDays(START, 1), log), t.id)
    answer(st, host(addDays(START, 1), log), t.id, 'who')
    expect(t.options.map((o) => o.id)).toEqual(['paper', 'no'])
    answer(st, host(addDays(START, 1), log, { offered: true }), t.id, 'paper')
    expect(t.state).toBe('done')
    expect(t.link?.screen).toBe('trades')
    expect(log.map((e) => e.k)).toEqual(['offer']) // you asked for quiet first, so nothing leaks
  })
  it('a call pressed away and never returned costs a little; one nobody saw costs nothing', () => {
    for (const pressed of [true, false]) {
      const st = emptyPhone(); const log: PhoneEffect[] = []
      const t = receive(st, host(START, log), 'fa', 'agent:Dale Pruitt', base)!
      if (pressed) letGo(st, host(START, log), t.id)
      settle(st, host(addDays(START, 2), log)); expect(t.state).toBe('ring')
      settle(st, host(addDays(START, 4), log)); expect(t.state).toBe('done')
      expect(log.length).toBe(pressed ? 1 : 0)
    }
  })
  it('a text left alone closes by itself and changes nothing', () => {
    const st = emptyPhone(); const log: PhoneEffect[] = []
    const t = receive(st, host(START, log), 'tired', 'coach', base)!
    settle(st, host(addDays(START, 9), log))
    expect(t.state).toBe('done'); expect(log).toEqual([])
  })
  it('a reply that takes a day comes the next day, and his clock starts then', () => {
    const st = emptyPhone()
    const t = begin(st, host(START), 'ask', 'agent:Dale Pruitt', { ...base, combative: false })!
    expect(t.state).toBe('theirs'); expect(st.threads[0]!.msgs.length).toBe(1)
    settle(st, host(addDays(START, 1)))
    expect(t.state).toBe('mine'); expect(t.lapseOn).toBe(addDays(START, 9))
    expect(st.threads[0]!.msgs[1]!.text).toContain('4 million')
  })
  it('quotes your own words back when he meets you again', () => {
    const st = emptyPhone()
    const away = { name: 'Emil Stroud', teamId: 't9', club: 'Lakeside Owls', city: 'Lakeside', retired: false, voice: 'quiet' as const, agent: 'x' }
    st.gone.push({ id: '1', on: START, how: 'traded', games: 200 })
    const w = (d: string): PhoneWorld => world(d, { men: [], whereIs: () => away, next: [{ date: addDays(START, 40), teamId: 't9' }] })
    const bye = reasons(st, w(addDays(START, 1))).find((c) => c.story === 'bye')!
    const t = receive(st, host(addDays(START, 1)), 'bye', bye.threadId, bye.f, bye.key)!
    answer(st, host(addDays(START, 1)), t.id, 'door')
    const said = st.memory[0]!.said
    const d = addDays(START, 39)
    const face = reasons(st, w(d)).find((c) => c.story === 'face')!
    expect(face.f.said).toBe(said.replace(/\.$/, ''))
    expect(face.f.day).toBe('tomorrow'); expect(face.f.when).toBe('in October')
  })
  it('offers a topic only for a reason, and not while he owes you an answer', () => {
    const st = emptyPhone()
    expect(topicsFor(st, world(START), 'player:1')).toEqual([])
    const hurt = world(START, { men: [man('1', { hurt: { what: 'upper body thing', days: 12, total: 20 } })] })
    expect(topicsFor(st, hurt, 'player:1').map((t) => t.story)).toEqual(['askHurt'])
    begin(st, host(START), 'sound', 'gm:t9', topicsFor(st, hurt, 'gm:t9')[0]!.f)
    expect(topicsFor(st, hurt, 'gm:t9')).toEqual([])
    expect(contacts(st, hurt).every((c) => c.topics.length > 0)).toBe(true)
  })
  it('closes a text from the press box once the man plays again', () => {
    const st = { ...emptyPhone(), lastTick: START, reach: 'urgent' as const }
    const t = receive(st, host(START), 'hurt', 'player:1', base)!
    phoneDay(st, host(addDays(START, 1)), () => world(addDays(START, 1), { men: [man('1', { hurt: { what: 'x', days: 2, total: 12 } })] }))
    expect(t.state).toBe('mine')
    phoneDay(st, host(addDays(START, 2)), () => world(addDays(START, 2)))
    expect(t.state).toBe('done')
  })
  it('says when something was said', () => {
    expect(whenSaid('2030-11-02', '2031-01-20')).toBe('in November')
    expect(whenSaid('2030-01-02', '2031-01-20')).toBe('last year')
  })
})

describe('phone volume and saves', () => {
  /** A noisy season: a hurt man, a skid, tired legs, blowouts, calls every time somebody looks. */
  const season = (rules: Partial<PhoneState> = {}): { st: PhoneState; days: string[]; calls: string[] } => {
    const st = { ...emptyPhone(), ...rules }
    const days: string[] = []; const calls: string[] = []
    let seen = 0
    for (let i = 0; i < 185; i++) {
      const d = addDays(START, i)
      phoneDay(st, host(d), () => world(d, {
        men: [man('1', { fatigue: 60 }), man('2', { hurt: { what: 'lower body thing', days: Math.max(6, 30 - (i % 30)), total: 30 } }), man('3')],
        run: { kind: i % 40 < 20 ? 'L' : 'W', n: (i % 20) + 1, from: addDays(START, i - (i % 20)) }, lastGame: { date: d, teamId: 't9', us: 6, them: 1 },
      }))
      for (const t of st.talks) if (Number(t.id.slice(2)) > seen) { seen = Number(t.id.slice(2)); days.push(d); if (t.medium === 'call') calls.push(d) }
    }
    return { st, days, calls }
  }
  it('writes now and then, never in a heap', () => {
    const { days, calls } = season()
    expect(days.length).toBeGreaterThan(20)
    expect(days.length / (185 / 7)).toBeLessThan(2.4)
    for (let i = 7; i < 185; i += 7) expect(days.filter((d) => dayGap(START, d) >= i - 7 && dayGap(START, d) < i).length).toBeLessThanOrEqual(4)
    for (let i = 1; i < calls.length; i++) expect(dayGap(calls[i - 1]!, calls[i]!)).toBeGreaterThanOrEqual(CALL_GAP)
  })
  it('keeps to what the GM allowed', () => {
    for (const t of season({ reach: 'urgent' }).st.talks) expect(storyOf(t.story)!.weight).toBe('answer')
    for (const t of season({ reach: 'work' }).st.talks) expect(storyOf(t.story)!.weight).not.toBe('home')
    const agm = season({ agmTakesCalls: true })
    expect(agm.calls).toEqual([])
    expect(agm.st.threads.find((t) => t.id === 'agm')!.msgs.length).toBeGreaterThan(0)
  })
  it('is the same phone for the same days, and survives the save', () => {
    const a = season().st
    expect(JSON.stringify(season().st)).toBe(JSON.stringify(a))
    expect(hydratePhone(JSON.parse(JSON.stringify(a)) as PhoneState)).toEqual(a)
    expect(hydratePhone(undefined)).toEqual(emptyPhone())
  })
})
