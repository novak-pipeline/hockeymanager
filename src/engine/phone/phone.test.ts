/** The phone (docs/PHONE.md): lines, talks, memory, volume. No career needed here. */
import { describe, expect, it } from 'vitest'
import { Rng } from '@engine/shared/rng'
import { isEligible, type ContentCtx, type ContentVariant } from '@engine/story/contentEngine'
import { fillable } from '@engine/story/prose'
import { answer, begin, letGo, pickUp, receive, settle, slotsOf, type PhoneHost } from './desk'
import { typed } from './hands'
import { PHONE_LINES } from './lines'
import { STALE } from './stale'
import { CALL_GAP, HOT, WEEK, contacts, lineWords, phoneDay, reasons, topicsFor, type PhoneMan, type PhoneWorld } from './scan'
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
    board: { mood: 'mid', mandate: 'the playoffs' }, roomMorale: 60, kept: [], near: [], scouts: [{ id: 's1', name: 'Ada Berg' }],
    feeler: () => ({ teamId: 't9', playerId: '1', need: 'a top-six winger' }),
    freeAgent: () => ({ id: 'fa1', name: 'Kurt Dalby', age: 33, pos: 'centre', agent: 'Dale Pruitt', ask: '$1.2 million', years: 'one year', why: 'need' as const }),
    own: () => false, kidIs: () => 'open',
    kid: () => ({ id: 'k1', name: 'Nils Ahl', age: 17, pos: 'centre', club: 'Norra', reason: 'The feet are quick.', doubt: "He isn't big and he won't be." }),
    trade: () => null, needOf: () => ({ need: 'a second-pair defenceman', mover: 'Igor Vane' }), whereIs: () => null, rng: (s) => new Rng(dayGap(START, today) * 31 + s + 7), ...over,
  }
}
function host(today: string, log: PhoneEffect[] = [], facts: PhoneFacts = {}): PhoneHost {
  return { today, year: 2030, day: dayGap(START, today), hand: () => undefined, apply: (e) => { log.push(e); return { facts } } }
}
const live = { id: 's1', opp: 'Lakeside Owls', us: 2, them: 1, on: START, state: 'live' as const, cup: false }
const base: PhoneFacts = {
  playerId: '1', name: 'Emil Stroud', last: 'Stroud', age: 26, pos: 'winger', agent: 'Dale Pruitt', games: 200, injury: 'upper body thing', left: 'about two weeks', opp: 'Lakeside Owls',
  line: 'two goals and an assist', dry: 'six games without a point', teamId: 't9', gmName: 'Otto Brandt', club: 'Lakeside Owls', city: 'Lakeside', ask: '$4 million', years: 'three years', need: 'a top-six winger',
  mover: 'Igor Vane', until: 'Nov 14', said: 'Good luck over there', whenBare: 'November', day: 'tomorrow', promise: 'a bigger role and more ice time', stat: '12 points in 20 games', streak: 'five', place: '5th in the conference',
  reason: 'The feet are quick.', doubt: "He isn't big.", mandate: 'the playoffs', lowName: 'Vane', newFav: 'Lind', days: 40, capt: 'Holm', us: 6, them: 2, less: 4, load: 'four games in seven nights', min: 23, hurtLast: 'Vane', bodies: 'six healthy defencemen', newClub: 'Lakeside Owls', money: '$3 million', did: 'I\'m playing more', by: 'Nov 14', ref: 'p1', ours: 'Holm', ourStat: '20 points in 30 games', theirs: 'Vane', theirStat: '18 points in 31 games',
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
  const NEUTRAL = new Set(['ask.wait', 'tired.yours', 'room.thanks', 'kid.pass', 'kidAsk.pass', 'old.short', 'dlGm.quiet', 'dlCoach.cost', 'near.wait', 'near.joke', 'mcBody.go', 'mcMates.noted', 'mcRoom.noted', 'ccSystem.leave', 'ccEarn.no', 'ccSlump.wait', 'ccNeed.no', 'ccCallUp.no'])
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
  it('quotes a kept promise once, whatever marks it was filed with', () => {
    const kept = ['"You\'re in my plans. That\'s from me."', '“You dress tomorrow.”', 'Promised at the table: A top-six role'].map((text, i) => ({ id: `pp${i}`, playerId: '1', text, on: START }))
    const said = reasons(emptyPhone(), world(addDays(START, 9), { kept })).filter((c) => c.story === 'kept').map((c) => c.f.promise)
    expect(said).toEqual(["You're in my plans. That's from me", 'You dress tomorrow', 'A top-six role'])
    for (const promise of said) {
      const st = emptyPhone()
      receive(st, host(START), 'kept', 'player:1', { ...base, promise, when: 'in November' })
      const text = st.threads.flatMap((t) => t.msgs).map((m) => m.text).join(' ')
      expect(text).toContain(promise); expect(text).not.toMatch(/["“”]{2}|\."\./)
    }
  })
  it('a scout does not open two messages close together with the same words', () => {
    // As many scouts as lines: the shared ledger comes round in step with each of them.
    const n = PHONE_LINES.filter((v) => v.id.startsWith('ph.kid.open.')).length
    expect(n).toBeGreaterThanOrEqual(12)
    const st = emptyPhone(); const opens = new Map<string, string[]>()
    for (let i = 0; i < n * 20; i++) {
      const who = `scout:s${i % n}`; settle(st, host(addDays(START, i * 9)))
      receive(st, host(addDays(START, i * 9)), 'kid', who, { ...base, name: `Kid${i} Ahl` })
      const id = st.threads.find((t) => t.id === who)!.used!.filter((u) => u.startsWith('ph.kid.open')).at(-1)!
      opens.set(who, [...(opens.get(who) ?? []), id])
    }
    for (const said of opens.values()) for (let i = 1; i < said.length; i++) expect(said.slice(Math.max(0, i - 6), i)).not.toContain(said[i])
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
  it('has a rule for when every kind of talk is over', () => {
    expect(Object.keys(STALE).sort()).toEqual(STORIES.map((s) => s.id).sort())
  })
  /* One case per story: what it was about, and the day after when that is no longer so. `word`: he says something last. */
  const TODAY = addDays(START, 1)
  const hurtMan = man('1', { hurt: { what: 'x', days: 5, total: 20 } })
  const away = { name: 'Emil Stroud', teamId: 't9', club: 'Lakeside Owls', city: 'Lakeside', retired: false, voice: 'quiet' as const, agent: 'x' }
  const lost = { run: { kind: 'L' as const, n: 5, from: START } }
  const won = { run: { kind: 'W' as const, n: 1, from: TODAY } }
  const CASES: Array<[string, string, PhoneFacts, Partial<PhoneWorld>, Partial<PhoneWorld>, boolean]> = [
    ['hurt: he plays again', 'hurt', {}, { men: [hurtMan] }, {}, true],
    ['hurt: traded', 'hurt', {}, { men: [hurtMan] }, { men: [] }, false],
    ['askHurt: he plays again', 'askHurt', {}, { men: [hurtMan] }, {}, true],
    ['kept: traded or sent down', 'kept', {}, {}, { men: [] }, false],
    ['near: settled, one way or the other', 'near', { ref: 'p1' }, { near: [{ id: 'p1', playerId: 'p1', text: 'x', by: 'Nov 14', in: 3 }] }, { near: [] }, false],
    ['bye: he is back', 'bye', {}, { whereIs: () => away }, { own: () => true }, false],
    ['face: the game is played', 'face', { gameOn: START }, { today: START }, {}, false],
    ['ask: he signed', 'ask', {}, {}, { men: [man('1', { signed: true })] }, true],
    ['ask: traded', 'ask', {}, {}, { men: [] }, false],
    ['fa: signed elsewhere', 'fa', {}, {}, { whereIs: () => away }, true],
    ['fa: you signed him', 'fa', {}, {}, { own: () => true }, false],
    ['feeler: the window shut', 'feeler', { voice: 'shark' }, {}, { trading: false }, true],
    ['feeler: he got hurt', 'feeler', { voice: 'stone' }, {}, { men: [hurtMan] }, true],
    ['feeler: you traded him', 'feeler', { voice: 'shark' }, {}, { men: [] }, false],
    ['rib: you met again', 'rib', { gameOn: START, won: true }, {}, { lastGame: { date: TODAY, teamId: 't9', us: 1, them: 2 } }, false],
    ['look: one of the two moved on', 'look', { oursId: '7', theirsId: '8' }, { own: () => true, whereIs: () => away }, { own: () => false }, false],
    ['sound: the window shut', 'sound', { voice: 'straight' }, {}, { trading: false }, true],
    ['dlGm: deadline gone', 'dlGm', { voice: 'shark', left: 'one day' }, {}, { trading: false }, true],
    ['dlCoach: deadline gone', 'dlCoach', { left: 'one day' }, {}, { trading: false }, true],
    ['poGm: you are out', 'poGm', { voice: 'shark', series: 's1' }, { series: live }, { series: { ...live, state: 'lost' } }, false],
    ['tired: he is rested', 'tired', {}, { men: [man('1', { fatigue: 20 })] }, { men: [man('1', { fatigue: 2 })] }, true],
    ['tired: he got hurt', 'tired', {}, { men: [man('1', { fatigue: 20 })] }, { men: [hurtMan] }, false],
    ['room: the season is over', 'room', { room: 'good', low: false }, {}, { playing: false }, false],
    ['kid: drafted', 'kid', {}, {}, { kidIs: () => 'gone' }, true],
    ['kid: you follow him already', 'kidAsk', { playing: true }, {}, { kidIs: () => 'watched' }, false],
    ['ownWin: a loss', 'ownWin', { from: START }, { run: { kind: 'W', n: 6, from: START } }, { run: { kind: 'L', n: 1, from: TODAY } }, true],
    ['ownLoss: a win', 'ownLoss', { from: START }, lost, won, true],
    ['skid: a win', 'skid', { from: START, coach: 'Rolf Haas', agm: 'Pia Lind', games: 20 }, lost, won, true],
    ['skid: the season ended', 'skid', { from: START, coach: 'Rolf Haas', agm: 'Pia Lind', games: 20 }, lost, { run: null }, false],
    ['capt: the run ended', 'capt', { from: START, kind: 'L' }, lost, won, false],
    ['poCapt: another game', 'poCapt', { us: 2, them: 1, lead: 'up' }, { series: live }, { series: { ...live, us: 3 } }, false],
    ['poOwn: the next series is on', 'poOwn', { cup: false }, { series: { ...live, state: 'won' } }, { series: { ...live, id: 's2', opp: 'Norra', us: 1, them: 0 } }, false],
    ['down: he is back', 'down', { coach: 'Rolf Haas', agm: 'Pia Lind' }, { men: [hurtMan] }, {}, false],
    ['old: he is playing again', 'old', {}, { whereIs: () => ({ ...away, retired: true }) }, { whereIs: () => away }, false],
  ]
  it.each(CASES)('a question dies with its reason. %s', (_name, story, f, before, after, word) => {
    const st = { ...emptyPhone(), lastTick: START, reach: 'urgent' as const, lastOf: { '*': TODAY } }
    const log: PhoneEffect[] = []
    const def = storyOf(story)!
    const facts = { ...base, voice: 'quiet', ...f }
    const talk = def.mine && def.mine.wait > 0 ? begin(st, host(START, log), story, 'x:1', facts)! : def.mine ? begin(st, host(START, log), story, 'x:1', facts)! : receive(st, host(START, log), story, 'x:1', facts)!
    log.length = 0
    talk.lapseOn = addDays(START, 400)
    expect(talk.state, 'it was a question').not.toBe('done')
    const d1 = before.today ?? TODAY
    phoneDay(st, host(d1, log), () => world(d1, before))
    expect(talk.state, 'the reason still stands').not.toBe('done')
    const n = st.threads.find((t) => t.id === 'x:1')?.msgs.filter((m) => !m.call).length ?? 0
    const d2 = after.today ?? addDays(d1, 1)
    st.lastOf['*'] = d2
    phoneDay(st, host(d2, log), () => world(d2, after))
    expect(talk.state).toBe('done'); expect(talk.options).toEqual([])
    expect((st.threads.find((t) => t.id === 'x:1')?.msgs.filter((m) => !m.call).length ?? 0) > n).toBe(word)
    expect(log, 'and it costs nothing').toEqual([])
  })
  it('an older save loses the thread with your mother', () => {
    const talk = { id: 'm', story: 'mom', threadId: 'family:mom' }, st = hydratePhone({ threads: [{ id: 'family:mom', msgs: [], read: 0 }, { id: 'coach', msgs: [], read: 0 }], talks: [talk] } as never)
    expect(st.threads.map((t) => t.id)).toEqual(['coach'])
    expect(st.talks).toEqual([])
  })
  it('an answer already sent still gets its reply', () => {
    const st = { ...emptyPhone(), lastTick: START }
    const t = receive(st, host(START), 'old', 'player:1', {})!
    answer(st, host(START), t.id, 'joke')
    phoneDay(st, host('2030-12-28'), () => world('2030-12-28'))
    expect(st.threads[0]!.msgs.length).toBe(3)
  })
  it('closes a text from the press box once the man plays again', () => {
    const st = { ...emptyPhone(), lastTick: START, reach: 'urgent' as const }
    const t = receive(st, host(START), 'hurt', 'player:1', base)!
    phoneDay(st, host(addDays(START, 1)), () => world(addDays(START, 1), { men: [man('1', { hurt: { what: 'x', days: 2, total: 12 } })] }))
    expect(t.state).toBe('mine')
    phoneDay(st, host(addDays(START, 2)), () => world(addDays(START, 2)))
    expect(t.state).toBe('done')
  })
  it('does not hear the same answer from the same man every time you make your round of calls', () => {
    const st = emptyPhone(); const heard = new Map<string, string[]>()
    for (let r = 0; r < 6; r++) for (const id of ['a', 'b', 'c', 'd']) {
      const d = addDays(START, r * 20)
      const t = begin(st, host(d), 'sound', `gm:${id}`, { ...base, voice: 'shark', cold: false, hasMover: true })!
      settle(st, host(addDays(d, 1)))
      answer(st, host(addDays(d, 1)), t.id, 'thanks')
      const msgs = st.threads.find((x) => x.id === `gm:${id}`)!.msgs.slice(-4)
      for (const i of [0, 1, 2, 3]) heard.set(`${id}${i}`, [...(heard.get(`${id}${i}`) ?? []), msgs[i]!.text])
    }
    for (const [k, v] of heard) expect(new Set(v).size, `${k}: ${v.join(' / ')}`).toBeGreaterThanOrEqual(5)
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
        men: [man('1', { fatigue: 60, load: { games: 4, min: 23 } }), man('2', { hurt: { what: 'lower body thing', days: Math.max(6, 30 - (i % 30)), total: 30 } }), man('3')],
        run: { kind: i % 40 < 20 ? 'L' : 'W', n: (i % 20) + 1, from: addDays(START, i - (i % 20)) }, lastGame: { date: d, teamId: 't9', us: 6, them: 1 },
      }))
      for (const t of st.talks) if (Number(t.id.slice(2)) > seen) { seen = Number(t.id.slice(2)); days.push(d); if (t.medium === 'call') calls.push(d) }
    }
    return { st, days, calls }
  }
  it('writes now and then, never in a heap', () => {
    const { days, calls } = season()
    const inAny = (n: number): number => Math.max(...days.map((d) => days.filter((x) => dayGap(d, x) >= 0 && dayGap(d, x) < n).length))
    expect(inAny(7)).toBeLessThanOrEqual(HOT.week)
    expect(days.length).toBeGreaterThan(20)
    expect(days.length / (185 / 7)).toBeLessThan(2.4)
    for (let i = 7; i < 185; i += 7) expect(days.filter((d) => dayGap(START, d) >= i - 7 && dayGap(START, d) < i).length).toBeLessThanOrEqual(4)
    for (let i = 1; i < calls.length; i++) expect(dayGap(calls[i - 1]!, calls[i]!)).toBeGreaterThanOrEqual(CALL_GAP)
  })
  it('is livelier around real events, and still never more than three in a week', () => {
    const run = (over: Partial<PhoneWorld>): number => {
      const st = { ...emptyPhone(), lastTick: START, lastOf: {} as Record<string, string> }
      const days: string[] = []
      for (let i = 1; i <= 70; i++) {
        const d = addDays(START, i); const n = st.counter
        const had = st.talks.length
        phoneDay(st, host(d), () => world(d, { next: [{ date: d, teamId: 't9' }], names: { coach: 'Rolf Haas', agm: 'Pia Lind', captain: 'Emil Stroud1', captainId: '1' }, myNeed: 'a top-six winger', ...over,
          ...(over.series ? { series: { ...over.series, id: `s${Math.floor(i / 12)}`, us: Math.floor((i % 12) / 4) + 1, them: Math.floor((i % 12) / 6) + 1, on: d } } : {}) }))
        if (st.counter > n && st.talks.length > had) days.push(d)
        for (const t of st.talks) if (t.state !== 'done') t.lapseOn = d
      }
      for (const d of days) expect(days.filter((x) => dayGap(d, x) >= 0 && dayGap(d, x) < 7).length).toBeLessThanOrEqual(HOT.week)
      return days.length / 10
    }
    const calm = run({})
    expect(calm).toBeLessThanOrEqual(WEEK)
    for (const over of [{ deadlineIn: 5 }, { series: live }] as Array<Partial<PhoneWorld>>) expect(run(over), JSON.stringify(over)).toBeGreaterThan(calm)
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
