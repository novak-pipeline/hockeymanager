/**
 * Deadline day, round 2: the league trades at a real day's volume and each deal
 * says why; clubs ring about ordinary men with offers that stand up; a caller
 * whose job is filled stops calling; the day adds up afterwards. All of it the
 * sim's own trades and rosters, and the same day from either side of a save.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { pickValue, playerValue } from '@engine/league/trades'
import { Rng } from '@engine/shared/rng'
import { Career } from './career'
import { DEADLINE_DESK_MAX, DEADLINE_INBOUND_MAX, type DeadlineClockState } from './deadlineClock'
import { DAY_DEALS_PER_CLUB, callPackage, dayRoom, depthTalksDue, planCalls } from './deadlineDepth'
import { dealForYou, dealStory, needParts, type StoryFacts } from './deadlineStory'

/* eslint-disable @typescript-eslint/no-explicit-any */
const NOW = '2026-07-02T00:00:00.000Z'
const copy = (c: Career): any => Career.fromSnapshot(structuredClone(c.exportSnapshot('t', NOW)))
function atDeadline(seed: number, club: number): Career {
  const data = generateLeague({ seed })
  const c = new Career(data, seed, data.league.teams[club % data.league.teams.length]!)
  for (let g = 0; g < 400 && c.getDeadlineDay() === null; g++) if (!c.advanceDay()) break
  expect(c.getDeadlineDay()).not.toBeNull()
  return c
}

describe('the plan for the day', () => {
  it('books seven to nine calls, two at most about the best four, spread out', () => {
    for (let s = 1; s < 60; s++) {
      const day = planCalls(new Rng(s), s % 2 === 0)
      expect(day.length).toBeGreaterThanOrEqual(7)
      expect(day.length).toBeLessThanOrEqual(DEADLINE_INBOUND_MAX)
      expect(day.filter((c) => c.tier === 'top').length).toBeLessThanOrEqual(2)
      expect(day[0]).toEqual({ tier: 'depth', block: 0 })
      expect(new Set(day.map((c) => c.block)).size).toBeGreaterThanOrEqual(5)
      expect(Math.max(...day.map((c) => c.block))).toBeLessThanOrEqual(13)
    }
  })
  it('tops up a thin day and leaves a busy one alone', () => {
    expect(depthTalksDue(20, 0, 0)).toBe(5)
    expect(depthTalksDue(20, 9, 20)).toBe(0)
    expect(depthTalksDue(20, 13, 30)).toBe(0)
    // and the market stops a quarter over the target, however hot it runs
    expect(dayRoom(20, 0, 0)).toBe(7)
    expect(dayRoom(20, 13, 24)).toBe(1)
    expect(dayRoom(20, 13, 40)).toBe(0)
  })
  it('a package is the cheapest one both sides take, or nothing', () => {
    const assets = [2, 3, 5, 9].map((value) => ({ value, pick: { round: value } as never }))
    const got = callPackage({ value: 4, assets, pays: () => true, fair: (p) => p.worth >= 4, opener: false })
    expect(got).toEqual({ pkg: expect.objectContaining({ worth: 5 }), light: false })
    expect(callPackage({ value: 4, assets, pays: () => true, fair: () => false, opener: false })).toBeNull()
    expect(callPackage({ value: 4, assets, pays: () => false, fair: () => true, opener: false })).toBeNull()
    expect(callPackage({ value: 4, assets, pays: () => true, fair: () => false, opener: false, short: 0.85 })!.light).toBe(true)
  })
})

describe('why a deal happened', () => {
  const club = (name: string, city: string, posture: 'contend' | 'rebuild') => ({ name, city, posture, race: { inSpot: true, gap: 6, gp: 60 } })
  const facts = (over: Partial<StoryFacts>): StoryFacts => ({
    key: 'k', name: 'Alex Holm', age: 28, group: 'D', buyer: club('Boston Ironsides', 'Boston', 'contend'), seller: club('Utah Canyoneers', 'Utah', 'rebuild'),
    need: { kind: 'player', key: 'D:depth', urgency: 0.5, label: 'a third-pair defenceman', why: 'Leo Doyle is hurt, so Kai Murphy is playing on the third pair' },
    missed: null, reason: 'expiring', years: 0, cap: '$2 million', bodies: 8, back: null, futures: true, ...over,
  })
  it('reads a need for the man it names', () => {
    expect(needParts('Leo Doyle is hurt, so Kai Murphy is playing on the third pair')).toEqual({ how: 'hurt', hurt: 'Leo Doyle' })
    expect(needParts('Kai Murphy is playing third-line centre')).toEqual({ how: 'soft', man: 'Kai Murphy', slot: 'third-line centre' })
    expect(needParts('five healthy defencemen')).toEqual({ how: 'hole', have: 'five healthy defencemen' })
  })
  it('fills every slot, and says nothing it has no fact for', () => {
    for (const reason of ['expiring', 'decline', 'logjam', 'capSqueeze', 'unhappy'] as const) for (let i = 0; i < 12; i++) {
      const s = dealStory(facts({ key: `${reason}${i}`, reason, years: 2 }), new Set())
      expect(s.buy).toMatch(/Doyle|defenceman/)
      for (const t of [s.buy, s.sell]) expect(t).not.toMatch(/[{}]|undefined|^[a-z]/)
    }
    expect(dealStory(facts({ dump: true, futures: false }), new Set()).sell).toMatch(/\$2 million/)
    for (const inSpot of [true, false]) for (let i = 0; i < 12; i++) {
      const s = dealStory(facts({ key: `g${i}`, need: null, buyer: { ...club('Boston Ironsides', 'Boston', 'contend'), race: { inSpot, gap: inSpot ? 6 : -4, gp: 60 } } }), new Set())
      expect(s.buy).toMatch(/^[A-Z0-9][^{}]+\.$/)
    }
    expect(dealStory(facts({ need: null, reason: null, futures: false, buyer: { ...club('A', 'A', 'rebuild') }, age: 31 }), new Set())).toEqual({})
    const lost = dealStory(facts({ missed: { teamId: 'b', playerId: 'x', name: 'Ivan Petrov', minute: 660 } }), new Set())
    expect(lost.buy).toMatch(/Petrov.*11:00|11:00.*Petrov/)
  })
  it('says what the seller got when it was a young regular or a first', () => {
    for (const reason of [null, 'expiring'] as const) for (let i = 0; i < 12; i++) {
      const first = dealStory(facts({ key: `f${i}`, reason, first: 'a 2031 first', seller: club('Utah Canyoneers', 'Utah', 'contend') }), new Set())
      expect(first.sell).toMatch(/a 2031 first/)
      const kid = dealStory(facts({ key: `y${i}`, reason, first: 'a 2031 first', young: { name: 'Teo Lind', age: 22, years: 4 } }), new Set())
      expect(kid.sell).toMatch(/Lind/)
      expect(kid.sell).toMatch(/22.*four more years|four more years.*22/)
      for (const t of [first.sell, kid.sell]) expect(t).not.toMatch(/[{}]|undefined|^[a-z]/)
    }
    // A man moved for his cap hit is still about the cap hit.
    expect(dealStory(facts({ reason: 'capSqueeze', first: 'a 2031 first' }), new Set()).sell).toMatch(/cap|money|\$2 million/)
  })
  it('puts the GM first: his need, then the shelf, then the price', () => {
    const base = { key: 'k', name: 'Alex Holm', group: 'D' as const, seller: 'Utah Canyoneers', fit: null, shelf: { before: 0, after: 0 }, prices: [] }
    expect(dealForYou(base, new Set())).toBeUndefined()
    expect(dealForYou({ ...base, fit: { label: 'a third-pair defenceman', left: 0 }, prices: ['a', 'b'] }, new Set())).toMatch(/block/)
    expect(dealForYou({ ...base, shelf: { before: 1, after: 0 } }, new Set())).toMatch(/Canyoneers/)
    expect(dealForYou({ ...base, prices: ['a 2027 sixth', 'a 2028 fifth'] }, new Set())).toMatch(/sixth/)
  })
})

describe('the day on a 32-club league', () => {
  let base: Career
  beforeAll(() => { base = atDeadline(5211, 1) }, 900_000)

  it('trades like a real deadline day, every deal a real roster move with a reason', () => {
    const c = copy(base)
    const where = (): Map<string, string> => new Map([...c.data.teams.values()].filter((t: any) => t.tier !== 'ahl').flatMap((t: any) => t.roster.map((id: string) => [id, t.id as string])))
    const before = where()
    c.advanceDeadlineClock('buzzer', { force: true })
    const clock: DeadlineClockState = c.deadlineClock
    const n = c.data.league.teams.length
    expect(clock.dealsLeague).toBeGreaterThanOrEqual(Math.floor(n * DAY_DEALS_PER_CLUB[0] * 0.75))
    expect(clock.dealsLeague).toBeLessThanOrEqual(n * 1.1)
    const after = where()
    const deals = clock.wire.filter((e) => e.deal && e.kind !== 'you')
    for (const e of deals) {
      const id = e.deal!.a.playerIds[0]!
      expect(before.get(id), e.text).toBe(e.deal!.a.teamId)
      expect(after.get(id), e.text).toBe(e.deal!.b.teamId)
      for (const t of Object.values(e.story ?? {})) expect(t).not.toMatch(/[{}]|undefined|—/)
    }
    expect(deals.filter((e) => e.story?.buy || e.story?.sell).length).toBeGreaterThan(deals.length * 0.85)
    // The morning is not dead and the last hour is the busiest stretch.
    expect(deals.some((e) => e.minute < 12 * 60)).toBe(true)
  })

  it('clubs ring about ordinary men, from a real need, with offers in line with him', () => {
    const c = copy(base)
    const ranked: string[] = [...c.userTeam.roster].sort((a: string, b: string) => playerValue(c.data.players.get(b)) - playerValue(c.data.players.get(a)))
    const seen = new Map<string, any>()
    let most = 0
    const look = (): void => {
      const mine = c.tradeOffers.filter((o: any) => c.deadlineClock.notes?.some((n: any) => n.offerId === o.offerId))
      most = Math.max(most, mine.length)
      for (const o of mine) if (!seen.has(o.offerId)) seen.set(o.offerId, structuredClone(o))
    }
    look()
    for (let i = 0; i < 13; i++) { c.advanceDeadlineClock('block', { force: true }); look() }
    expect(seen.size).toBeGreaterThanOrEqual(3)
    expect(seen.size).toBeLessThanOrEqual(DEADLINE_INBOUND_MAX)
    expect(most).toBeLessThanOrEqual(DEADLINE_DESK_MAX)
    const men = [...seen.values()].map((o) => o.userGivesPlayerIds[0] as string)
    expect(new Set(men).size).toBe(men.length)
    expect(men.filter((id) => ranked.indexOf(id) >= 4 || !ranked.includes(id)).length).toBeGreaterThan(men.length / 2)
    for (const o of seen.values()) {
      const him = playerValue(c.data.players.get(o.userGivesPlayerIds[0]))
      const worth = o.userReceivesPlayerIds.reduce((n: number, id: string) => n + playerValue(c.data.players.get(id)), 0)
        + o.userReceivesPicks.reduce((n: number, k: any) => n + pickValue(k, { year: c.year }), 0)
      expect(worth).toBeGreaterThanOrEqual(him * 0.75)
      expect(c.deadlineClock.notes.find((n: any) => n.offerId === o.offerId).reason).toMatch(/Need: .+\. [A-Z].+\.$/)
    }
  })

  it('a call that ends without his answer says what became of it', () => {
    const c = copy(base)
    const rang = new Map<string, string>()
    const look = (): void => { for (const o of c.tradeOffers) rang.set(o.offerId, o.partnerTeamId as string) }
    look()
    for (let i = 0; i < 6; i++) { c.advanceDeadlineClock('block', { force: true }); look() }
    // One he turned down himself is his own answer, not a call that went away.
    const mine = c.tradeOffers[0]
    if (mine) c.rejectTrade(mine.offerId)
    const from = c.deadlineClock.minute
    c.advanceDeadlineClock('buzzer', { force: true })
    look()
    const ends = c.getDeadlineDay().phoneEnds ?? []
    expect(c.tradeOffers).toEqual([])
    expect(ends.length).toBeGreaterThanOrEqual(rang.size - (mine ? 1 : 0))
    for (const e of ends) expect(e.text).toMatch(/^[A-Z][^{}—]+[.?!"”]$/)
    expect(ends.some((e: any) => e.fresh)).toBe(true)
    const clock: DeadlineClockState = c.deadlineClock
    for (const [i, e] of [...ends].reverse().entries()) expect(e.fresh).toBe(clock.phoneEnds![i]!.minute > from)
    expect(copy(c).getDeadlineDay().phoneEnds).toEqual(ends)
  })

  it('an offer for a depth man can be taken, and he goes', () => {
    const c = copy(base)
    for (let i = 0; i < 13; i++) {
      const o = c.getDeadlineDay().incoming.find((x: any) => x.reason && !x.blockedReason)
      if (o) {
        const id = o.give.players[0].playerId
        expect(c.acceptTrade(o.offerId).ok).toBe(true)
        expect(c.orgHolds(id, c.userTeamId)).toBe(false)
        return
      }
      c.advanceDeadlineClock('block', { force: true })
    }
    throw new Error('nobody called all day')
  })

  it('a caller who fills the job elsewhere takes his offer off the desk', () => {
    const c = copy(base)
    for (let i = 0; i < 12 && !c.deadlineClock.notes?.length; i++) c.advanceDeadlineClock('block', { force: true })
    const note = c.deadlineClock.notes[0]
    const him = c.data.players.get(note.playerId)
    // Hand that club a far better man at the same position, as a trade would.
    const from = [...c.data.league.teams].map((t: string) => c.data.teams.get(t)).find((t: any) => t.id !== c.userTeamId && t.id !== note.teamId
      && t.roster.some((id: string) => c.data.players.get(id).position === him.position))
    const star = from.roster.map((id: string) => c.data.players.get(id)).filter((p: any) => p.position === him.position).sort((a: any, b: any) => playerValue(b) - playerValue(a))[0]
    const real = c.deadlineClubs.bind(c)
    c.deadlineClubs = () => real().map((x: any) => (x.team.id === note.teamId ? { ...x, needs: x.needs.filter((n: any) => n.key !== note.need && n.kind !== 'player' && n.kind !== 'prospects') } : x))
    c.deadlineDropCallers({ buyerTeamId: note.teamId, sellerTeamId: from.id, playerIds: [star.id] })
    expect(c.tradeOffers.some((o: any) => o.offerId === note.offerId)).toBe(false)
    expect(c.deadlineClock.wire.at(-1).text).toContain(star.name)
  })

  it('shows the day at a glance, and adds it up after the buzzer', () => {
    const c = copy(base)
    const g = c.getDeadlineDay().glance
    expect(g.buyers.length).toBeGreaterThan(0)
    expect(g.sellers.length).toBeGreaterThan(0)
    expect(g.retainedMax).toBe(3)
    expect(g.offers).toBe(c.pendingTradeOffers().length)
    expect(c.getDeadlineDay().wrap).toBeUndefined()
    c.advanceDeadlineClock('buzzer', { force: true })
    const wrap = c.getDeadlineDay().wrap
    expect(wrap.length).toBeGreaterThanOrEqual(3)
    expect(wrap.find((r: any) => r.label === 'The league').text).toContain(`${c.deadlineClock.dealsLeague} trades`)
    for (const r of wrap) expect(r.text).not.toMatch(/[{}]|undefined|NaN|—/)
  })

  it('a save from before this round, held on deadline day, still plays to the buzzer', () => {
    const c = copy(base)
    for (const k of ['target', 'missed', 'notes', 'myNeeds', 'diedOnDesk']) delete c.deadlineClock[k]
    for (const call of c.deadlineClock.calls) delete call.tier
    const old = copy(c)
    expect(old.getDeadlineDay().glance).toBeDefined()
    old.advanceDeadlineClock('buzzer', { force: true })
    expect(old.deadlineClock.closed).toBe(true)
    expect(old.getDeadlineDay().wrap.length).toBeGreaterThan(0)
  })

  it('asks two booked questions at most, and plays the same across a save', () => {
    const play = (save: boolean): string => {
      let c = copy(base)
      for (let g = 0; g < 40 && !c.deadlineClock.closed; g++) {
        const q = c.getDeadlineDay().room.question
        if (q) c.answerDeadlineQuestion(q.id, q.options[1].id)
        c.advanceDeadlineClock('block')
        if (save && g === 6) c = copy(c)
      }
      expect(c.deadlineClock.room.questions.filter((q: any) => q.kind !== 'closing').length).toBeLessThanOrEqual(2)
      return JSON.stringify([c.deadlineClock.wire, c.deadlineClock.notes, c.getDeadlineDay().wrap])
    }
    expect(play(true)).toBe(play(false))
  })
})
