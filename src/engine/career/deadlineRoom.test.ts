/**
 * Deadline day as a broadcast with the GM's room inside it: questions are real
 * and answerable, the desk never says what the sim does not hold, a delegated
 * day is the simmed day, and old saves still open.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { airBlock, type AirInput } from './deadlineBroadcast'
import { betFollowUp, betVerdict, castArgument, roomOptions, roomReasons, sinceWords, type DeadlineBet, type RoomFacts, type RoomPerson } from './deadlineRoom'
import { DEADLINE_ROOM_POOLS } from './deadlineRoomLines'
import { insiderFor } from '@engine/story/wire'

const NOW = '2026-07-02T00:00:00.000Z'

function atDeadline(seed: number, club: number): Career {
  const data = generateLeague({ seed })
  const c = new Career(data, seed, data.league.teams[club % data.league.teams.length]!)
  for (let g = 0; g < 400 && c.getDeadlineDay() === null; g++) if (!c.advanceDay()) break
  expect(c.getDeadlineDay()).not.toBeNull()
  return c
}
const copy = (c: Career): Career => Career.fromSnapshot(structuredClone(c.exportSnapshot('t', NOW)))
const rosters = (c: Career): string => JSON.stringify([...c.data.teams.values()].map((t) => [t.id, [...t.roster].sort()]))

/* Seed 5138's morning opens with a question about paying for a man (measured
 * with deadlineOpen.harness.test.ts). One career, branched from its snapshot. */
// a club that opens deadline day buying
const base = atDeadline(5138, 6)

describe('the pools', () => {
  it('no line stands alone, and none reads like a machine', () => {
    for (const [name, vs] of Object.entries(DEADLINE_ROOM_POOLS)) {
      const groups = new Map<string, number>()
      for (const v of vs) {
        const k = JSON.stringify(v.conditions ?? {})
        groups.set(k, (groups.get(k) ?? 0) + 1)
        expect(v.text, name).not.toMatch(/—|;|%|\bOVR\b/)
      }
      for (const [k, n] of groups) expect(n, `${name} ${k}`).toBeGreaterThanOrEqual(name === 'ROOM_LATER_POOL' ? 3 : 4)
    }
  })
})

describe('the room', () => {
  const facts: RoomFacts = {
    kind: 'buy', last: 'Holm', name: 'Alex Holm', age: 28, position: 'C', gp: 60, pts: 44, pkMin: 2, blocks: 20, hits: 30,
    race: { inSpot: true, gap: 3, left: 22, gp: 60 }, expiring: true, years: 1, capHit: '$4 million',
  }
  const cast: RoomPerson[] = [
    { id: 'hc', name: 'A Coach', role: 'headCoach', seat: 'hc', title: 'Head Coach' },
    { id: 'agm', name: 'B Deputy', role: 'agm', seat: 'agm', title: 'Assistant GM' },
    { id: 'ac', name: 'C Bench', role: 'devCoach', seat: 'ac', title: 'Assistant Coach' },
  ]
  it('is only asked when somebody would argue the other side', () => {
    const oneSided = roomReasons(facts)
    expect(new Set(oneSided.map((r) => r.side))).toEqual(new Set(['for']))
    expect(castArgument(oneSided, cast, { hcYouth: 10, agmCaution: 10 })).toBeNull()
    const split = castArgument(roomReasons({ ...facts, price: 'our 2027 first', priceFirst: true }), cast, { hcYouth: 10, agmCaution: 10 })
    expect(new Set(split!.map((t) => t.stance))).toEqual(new Set(['for', 'against']))
  })
  it('the assistant GM never argues against his own read at the trade desk', () => {
    const agm = (f: RoomFacts): Array<{ stance: string; pool: unknown }> =>
      (castArgument(roomReasons(f), cast.concat({ id: 'sc', name: 'D Eyes', role: 'headScout', seat: 'sc', title: 'Scout' }), { hcYouth: 10, agmCaution: 16 }) ?? [])
        .filter((t) => t.speaker.id === 'agm').map((t) => ({ stance: t.stance, pool: (t.fact as { pool: unknown }).pool }))
    const light = { ...facts, need: 'a second-line centre', price: 'our 2027 second' }
    const dear = { ...light, price: 'our 2027 first', priceFirst: true }
    const offer: RoomFacts = { ...facts, kind: 'offer', got: 'a 2027 second', ret: 'a 2027 second', letter: 'captain' }
    for (const f of [light, dear, offer]) {
      for (const desk of ['steep', 'over'] as const) {
        expect(agm({ ...f, desk })).toEqual([{ stance: 'against', pool: DEADLINE_ROOM_POOLS.ROOM_OVERPAY_POOL }])
      }
      expect(agm({ ...f, desk: 'blocked', overCap: '$1.2M' })).toEqual([{ stance: 'against', pool: DEADLINE_ROOM_POOLS.ROOM_OVER_CAP_POOL }])
      for (const t of agm({ ...f, desk: 'good' })) expect(t.stance).toBe('for')
      for (const t of agm({ ...f, desk: 'fair' })) {
        expect([DEADLINE_ROOM_POOLS.ROOM_PRICE_POOL, DEADLINE_ROOM_POOLS.ROOM_CHEAP_POOL, DEADLINE_ROOM_POOLS.ROOM_RETURN_POOL]).not.toContain(t.pool)
      }
    }
    // The others may still want the deal he will not sign.
    expect(castArgument(roomReasons({ ...light, desk: 'steep' }), cast, { hcYouth: 10, agmCaution: 10 })!.some((t) => t.stance === 'for')).toBe(true)
  })
  it('every kind of question offers a real choice', () => {
    for (const kind of ['buy', 'closing', 'sell', 'offer'] as const) {
      const o = roomOptions(kind, { last: 'Holm', club: 'the Boston Ironsides', price: 'your 2027 first', got: 'A 2026 second', offerDies: '3:00 PM', expiring: true })
      expect(o.length).toBeGreaterThanOrEqual(2)
      for (const x of o) { expect(x.stake.length).toBeGreaterThan(0); expect(x.result.length).toBeGreaterThan(0) }
    }
  })
})

describe('the desk', () => {
  const club = (teamId: string, name: string) => ({ teamId, name, city: name, abbr: teamId, posture: 'middle', squeezed: false, cap: 1, capUsed: 0 })
  const input = (over: Partial<AirInput>): AirInput => ({
    seed: 1, year: 2026, minute: 510, tick: 1, air: [], ends: [], talks: [], clubs: new Map([['a', club('a', 'Boston Ironsides')], ['b', club('b', 'Utah Canyoneers')]]) as never,
    block: [], dealt: new Set(), shopped: [], user: { teamId: 'u', name: 'Ottawa Shiners', city: 'Ottawa' }, heard: new Set(), used: new Set(), ...over,
  })
  // Not every talk reaches an insider: take one that does.
  const id = Array.from({ length: 30 }, (_, k) => `t${k}`).find((t) => insiderFor(1, t))!
  const talk = { id, notable: true, shape: 'rental', sellerTeamId: 'a', buyerTeamId: 'b', willClose: true, main: { id: 'p', name: 'Leo Virtanen' } }
  it('has nothing to say when the sim has nothing', () => {
    expect(airBlock(input({}))).toEqual([])
  })
  it('reports an open talk once, and never as done', () => {
    const [r] = airBlock(input({ talks: [talk] as never }))
    expect(r!.source).toBe(id)
    expect(r!.text).toContain('Virtanen')
    expect(airBlock(input({ talks: [talk] as never, air: [r!] }))).toEqual([])
  })
  it('owns an earlier call only after the talk has ended', () => {
    const [r] = airBlock(input({ talks: [talk] as never }))
    const [f] = airBlock(input({ air: [r!], ends: [{ talkId: id, out: 'done', minute: 540 }], minute: 540, tick: 2 }))
    expect(f!.kind).toBe('follow')
    expect(f!.right).toBe(r!.claim === 'close')
  })
})

/** What the GM does on the trade desk with a suggested package: sends it as it is. */
const send = (c: Career, q: { id: string; teamId: string; playerId: string }, i = 0): string => {
  const give = c.getDeadlineDay()!.room!.question!.packages![i]!.give
  return c.proposeTrade({ partnerTeamId: q.teamId, givePlayerIds: give.playerIds, givePickIds: give.pickIds, receivePlayerIds: [q.playerId], receivePickIds: [] } as never).verdict
}

describe('the day itself', () => {
  it('opens with a question whose staff disagree, and links the man', () => {
    const q = base.getDeadlineDay()!.room!.question!
    expect(q.kind).toBe('buy')
    expect(new Set(q.takes.map((t) => t.stance)).size).toBe(2)
    expect(q.player.playerId).toBe(q.playerId)
    for (const t of q.takes) expect(t.text).not.toMatch(/[{}%]|undefined/)
  })

  it('his price is a suggestion: no answer on this page closes a deal for him', () => {
    const q = base.getDeadlineDay()!.room!.question!
    const c = copy(base)
    const before = rosters(c)
    expect(c.answerDeadlineQuestion(q.id, 'pay').ok).toBe(false)
    expect(rosters(c)).toBe(before)
    expect(c.getDeadlineDay()!.room!.question!.id).toBe(q.id)
    // What is suggested is what his club would take, each one named and really ours.
    expect(q.packages!.length).toBeGreaterThan(0)
    for (let i = 0; i < q.packages!.length; i++) {
      expect(q.packages![i]!.label).toMatch(/^\S.*[^.{}]$/)
      expect(send(copy(base), q, i)).toBe('accept')
    }
  })

  it('an answer pulls the lever it names', () => {
    const q = base.getDeadlineDay()!.room!.question!
    const pay = copy(base)
    expect(send(pay, q)).toBe('accept')
    // The deal he sent himself is his answer, and the room has its say on it.
    const past = pay.getDeadlineDay()!.room!.past[0]!
    expect([past.id, past.chosen, past.status]).toEqual([q.id, 'pay', 'answered'])
    expect(past.reactions!.length).toBeGreaterThan(0)
    const mine = (c: Career): string[] => c.data.teams.get((c as unknown as { userTeamId: never }).userTeamId)!.roster as unknown as string[]
    expect(mine(base)).not.toContain(q.playerId)
    expect(mine(pay)).toContain(q.playerId)
    const deal = pay.getDeadlineDay()!.broadcast!.deals[0]!
    expect(deal.yours).toBe(true)
    expect(deal.size).toBe(3)
    const watch = copy(base)
    expect(watch.answerDeadlineQuestion(q.id, 'watch').ok).toBe(true)
    expect(watch.getDeadlineDay()!.shopped.find((s) => s.playerId === q.playerId)?.watching).toBe(true)
    // Asked and answered: the same question cannot be answered twice.
    expect(watch.answerDeadlineQuestion(q.id, 'pay').ok).toBe(false)
  })

  it('the broadcast never runs ahead of the clock or the wire', () => {
    const c = copy(base)
    while (!c.getDeadlineDay()!.clock!.closed) {
      const d = c.getDeadlineDay()!
      const b = d.broadcast!
      for (const r of b.reports) expect(r.minute).toBeLessThanOrEqual(d.clock!.minute)
      expect(b.deals.length).toBe(d.clock!.dealsLeague + d.clock!.dealsYou)
      c.advanceDeadlineClock('block')
    }
  })

  it('a day left to the assistant is the simmed day, with no deal in your name', () => {
    // One at a time, as in the game: the trade market reads its players through
    // the career opened last, so two open at once would read each other's.
    const sim = copy(base)
    sim.advanceDeadlineClock('buzzer', { force: true })
    const del = copy(base)
    del.advanceDeadlineClock('buzzer', { delegate: true })
    expect(rosters(del)).toBe(rosters(sim))
    const d = del.getDeadlineDay()!
    expect(d.clock!.closed).toBe(true)
    expect(d.clock!.dealsYou).toBe(0)
    expect(d.room!.question).toBeNull()
    expect(d.room!.delegatedLabel).toBe('8:00 AM')
  })

  it('is the same day twice, across a save in the middle', () => {
    const play = (c: Career, save: boolean): string => {
      let x = c
      for (let g = 0; g < 40 && !x.getDeadlineDay()!.clock!.closed; g++) {
        const q = x.getDeadlineDay()!.room!.question
        if (q) x.answerDeadlineQuestion(q.id, q.options[1]!.id)
        x.advanceDeadlineClock('block')
        if (save && g === 5) x = copy(x)
      }
      const d = x.getDeadlineDay()!
      return JSON.stringify([d.broadcast, d.room, rosters(x)])
    }
    expect(play(copy(base), true)).toBe(play(copy(base), false))
  })

  it('a save from before the broadcast still opens and runs', () => {
    const snap = structuredClone(base.exportSnapshot('t', NOW)) as unknown as Record<string, unknown>
    delete snap.deadlineBets
    const strip = (o: unknown): void => {
      if (!o || typeof o !== 'object') return
      const r = o as Record<string, unknown>
      if ('wire' in r && 'minute' in r) for (const k of ['room', 'air', 'airUsed', 'ends', 'delegatedAt']) delete r[k]
      for (const v of Object.values(r)) if (v && typeof v === 'object' && !Array.isArray(v)) strip(v)
    }
    strip(snap)
    const c = Career.fromSnapshot(snap as never)
    expect(c.getDeadlineDay()!.room!.past).toEqual([])
    c.advanceDeadlineClock('buzzer', { force: true })
    expect(c.getDeadlineDay()!.clock!.closed).toBe(true)
  })
})

describe('the call coming back', () => {
  const bet = (did: DeadlineBet['did']): DeadlineBet => ({
    id: 'q', year: 2026, did, choice: 'keep', playerId: 'p', name: 'Alex Holm', age: 28, position: 'C', teamId: 'a', expiring: true,
    price: 'a 2027 first-round pick', got: 'a 2027 first-round pick', base: { gp: 60, pts: 45, pm: 0 }, sided: 'against', status: 'open',
    takes: [
      { speakerId: 'hc', name: 'A Coach', title: 'Head Coach', stance: 'against', line: 'x' },
      { speakerId: 'agm', name: 'B Deputy', title: 'Assistant GM', stance: 'for', line: 'y' },
    ],
  })
  it('judges on what he did since, not on the outcome of the argument', () => {
    expect(betVerdict(bet('kept'), { gp: 10, pts: 9, pm: 3 })).toBe('against')
    expect(betVerdict(bet('kept'), { gp: 10, pts: 1, pm: -4 })).toBe('for')
    expect(betVerdict(bet('bought'), { gp: 10, pts: 9, pm: 3 })).toBe('for')
    expect(sinceWords({ gp: 10, pts: 0, pm: 0 })).toBe('no points in 10 games')
  })
  it('names him, and the man who was right speaks first', () => {
    const f = betFollowUp(bet('kept'), { gp: 10, pts: 1, pm: -4 }, 'Boston Ironsides', new Set())
    expect(f.text).toContain('Alex Holm')
    expect(f.lines[0]!.name).toBe('B Deputy')
  })
  it('a kept man comes back by name in the inbox, and survives a save', () => {
    const c = copy(base)
    const q = c.getDeadlineDay()!.room!.question!
    expect(send(c, q)).toBe('accept')
    c.advanceDeadlineClock('buzzer', { force: true })
    let x = copy(c)
    for (let g = 0; g < 60; g++) x.advanceDay()
    const mail = x.getInbox().items.filter((i) => i.headline.startsWith('Your deadline call'))
    expect(mail.map((m) => m.headline).join()).toContain(q.player.name)
    // Bought at 19: the staff may not send him down for "hardly playing" in games he was not here for.
    expect(x.data.teams.get(x.userTeamId)!.roster.some((id) => x.data.players.get(id)?.name === q.player.name)).toBe(true)
    x = copy(x)
    expect((x as unknown as { deadlineBets: DeadlineBet[] }).deadlineBets.length).toBeGreaterThan(0)
  })
})
