import { describe, expect, it } from 'vitest'
import { renderTemplate, type ContentUse } from './contentEngine'
import {
  emptyWireState,
  groupWords,
  queueWireStall,
  runWireDay,
  WIRE_INSIDERS,
  WIRE_POOLS,
  type WireCall,
  type WireClubFacts,
  type WirePlayerFacts,
  type WireTalkFacts,
  type WireTickInput,
} from './wire'

const SLOTS: Record<string, string> = {
  Seller: 'The Detroit Red Wings', seller: 'the Detroit Red Wings', Buyer: 'The Boston Bruins', buyer: 'the Boston Bruins',
  Club: 'The Detroit Red Wings', club: 'the Detroit Red Wings', city: 'Detroit', abbr: 'DET',
  name: 'Moritz Seider', last: 'Seider', age: '25', pos: 'defenceman', posPlural: 'defencemen', cap: '$8.6 million',
  term: 'four years left', ask: 'a first-round pick', back: 'Mason Lohrei', backPos: 'defenceman', sellerRoom: '$1.2 million',
  ago: 'two days ago', right: '4', wrong: '1', total: '5', count: 'three', group: 'right-shot defencemen',
  list: 'Moritz Seider (DET) and Adam Fox (NYR)', need: 'a top-four defenceman',
  room: '$1.4 million', over: '$600,000', used: '$94.2 million', committed: '$81.5 million', days: '14 days',
}

const TELLS = /\b(?:delve|testament|tapestry|realm|showcas\w*|underscor\w*|foster\w*|bolster\w*|garner\w*|pivotal|crucial|robust|meticulous|intricate|vibrant|enduring|invaluable|seamless\w*|elevat\w*|quietly|arguably|perhaps)\b|it'?s worth noting|at the end of the day|only time will tell|remains to be seen|sends? a message|are believed to be|many believe/i

function man(id: string, over: Partial<WirePlayerFacts> = {}): WirePlayerFacts {
  return { id, name: `Player ${id.toUpperCase()}`, pos: 'D', age: 28, salary: 4_500_000, years: 1, shoots: 'R', ...over }
}

function club(id: string, over: Partial<WireClubFacts> = {}): WireClubFacts {
  return {
    teamId: id, name: `${id} Bruins`, abbr: id.toUpperCase().slice(0, 3), city: id,
    posture: 'contend', inSpot: true, gap: 4, pts: 60, gp: 50, gamesLeft: 32,
    cap: 95_500_000, capUsed: 90_000_000, squeezed: false, movable: [], ...over,
  }
}

function input(over: Partial<WireTickInput> = {}, ledger: ContentUse[] = []): WireTickInput {
  const clubs = new Map<string, WireClubFacts>([['sel', club('sel', { posture: 'rebuild', inSpot: false, gap: -12 })], ['buy', club('buy')]])
  return {
    day: 40, year: 2026, deadlineDay: 100, seed: 7,
    clubs, talks: [], fizzled: new Set(), teamOf: () => 'sel', extended: new Set(), block: [], newCalls: [], ledger,
    ...over,
  }
}

function talk(id: string, willClose: boolean, over: Partial<WireTalkFacts> = {}): WireTalkFacts {
  return {
    id, shape: 'rental', sellerTeamId: 'sel', buyerTeamId: 'buy', main: man(`m${id}`), sweetener: false,
    openedDay: 39, beatsToClose: 2, willClose, notable: true, ...over,
  }
}

describe('the Wire pools', () => {
  it('every variant renders slot-clean, with no AI tell', () => {
    for (const [name, pool] of Object.entries(WIRE_POOLS)) {
      for (const v of pool) {
        const out = renderTemplate(v.text, SLOTS)
        expect(out, `${name}/${v.id}`).not.toMatch(/\{[a-zA-Z]+\}/)
        expect(out, `${name}/${v.id}`).not.toMatch(TELLS)
        expect(out, `${name}/${v.id}: one dash at most`).not.toMatch(/—.*—/)
      }
    }
  })

  it('siblings at equal specificity: every condition set has at least three lines', () => {
    for (const [name, pool] of Object.entries(WIRE_POOLS)) {
      const bySig = new Map<string, number>()
      for (const v of pool) {
        const sig = JSON.stringify(Object.entries(v.conditions ?? {}).sort())
        bySig.set(sig, (bySig.get(sig) ?? 0) + 1)
      }
      for (const [sig, n] of bySig) expect(n, `${name} ${sig}`).toBeGreaterThanOrEqual(3)
    }
  })

  it('names handedness only when every man shares it', () => {
    expect(groupWords([man('a'), man('b')])).toBe('right-shot defencemen')
    expect(groupWords([man('a'), man('b', { shoots: 'L' })])).toBe('defencemen')
    expect(groupWords([man('a', { pos: 'C' }), man('b', { pos: 'C' })])).toBe('centres')
    expect(groupWords([man('a', { pos: 'C' }), man('b', { pos: 'LW' })])).toBe('forwards')
  })
})

describe('runWireDay', () => {
  it('an insider who hears a talk follows it up, and his record counts the call', () => {
    // Find a talk some insider hears (the draws are seeded per talk id).
    let state = emptyWireState()
    let heard: WireTalkFacts | null = null
    for (let i = 0; i < 40 && !heard; i++) {
      state = emptyWireState()
      const t = talk(`lt${i}`, true)
      const posts = runWireDay(state, input({ talks: [t] }))
      if (posts.some((p) => p.kind === 'rumour')) heard = t
    }
    expect(heard).not.toBeNull()
    const report = state.reports[0]!
    expect(report.status).toBe('open')
    // Next day the talk is gone and he is a Bruin: the deal closed.
    const next = runWireDay(state, input({ day: 41, talks: [], teamOf: () => 'buy' }))
    const follow = next.find((p) => p.kind === 'done')
    expect(follow, 'a closed talk gets its follow-up').toBeDefined()
    expect(follow!.authorId).toBe(report.insiderId)
    expect(follow!.facts.right).toBe(report.claim === 'close')
    const rec = state.records.find((r) => r.insiderId === report.insiderId)!
    expect(rec.right + rec.wrong).toBe(1)
    expect(follow!.text).not.toMatch(/\{[a-zA-Z]+\}/)
  })

  it('a talk that dies is reported as dead, and the call is scored against the claim', () => {
    for (let i = 0; i < 60; i++) {
      const state = emptyWireState()
      const t = talk(`lx${i}`, false)
      if (!runWireDay(state, input({ talks: [t] })).some((p) => p.kind === 'rumour')) continue
      const claim = state.reports[0]!.claim
      const next = runWireDay(state, input({ day: 42, talks: [], fizzled: new Set([t.id]), teamOf: () => 'sel' }))
      const dead = next.find((p) => p.kind === 'dead')!
      expect(dead).toBeDefined()
      expect(dead.facts.right).toBe(claim === 'far')
      return
    }
    throw new Error('no insider heard any of 60 talks')
  })

  it('insiders differ: the one who hears more is wrong more often', () => {
    const [careful, loud] = WIRE_INSIDERS
    expect(loud!.hear).toBeGreaterThan(careful!.hear)
    expect(loud!.read).toBeLessThan(careful!.read)
  })

  it('a club chasing a position needs two real calls in a week, and names them', () => {
    const one: WireCall[] = [{ day: 40, year: 2026, callerId: 'buy', targetTeamId: 'you', player: man('a'), via: 'you' }]
    expect(runWireDay(emptyWireState(), input({ newCalls: one })).some((p) => p.kind === 'chasing')).toBe(false)
    const three: WireCall[] = [
      ...one,
      { day: 38, year: 2026, callerId: 'buy', targetTeamId: 'sel', player: man('b'), via: 'talk' },
      { day: 39, year: 2026, callerId: 'buy', targetTeamId: 'sel', player: man('c'), via: 'talk' },
    ]
    const posts = runWireDay(emptyWireState(), input({ newCalls: three }))
    const chase = posts.find((p) => p.kind === 'chasing')
    expect(chase).toBeDefined()
    expect(chase!.facts.calls).toBe(3)
    expect(chase!.text).toMatch(/Player A/)
    // A call older than a week does not count.
    const stale: WireCall[] = [...one, { day: 20, year: 2026, callerId: 'buy', targetTeamId: 'sel', player: man('d'), via: 'talk' }]
    expect(runWireDay(emptyWireState(), input({ newCalls: stale })).some((p) => p.kind === 'chasing')).toBe(false)
  })

  it('cap trouble only for a club its own GM would call squeezed', () => {
    const loose = input()
    loose.clubs.set('sel', club('sel', { capUsed: 95_000_000, squeezed: false, movable: [man('z', { salary: 6_000_000, years: 3 })] }))
    expect(runWireDay(emptyWireState(), loose).some((p) => p.kind === 'capTrouble')).toBe(false)
    const tight = input()
    tight.clubs.set('sel', club('sel', { capUsed: 95_000_000, squeezed: true, movable: [man('z', { salary: 6_000_000, years: 3 })] }))
    const post = runWireDay(emptyWireState(), tight).find((p) => p.kind === 'capTrouble')
    expect(post).toBeDefined()
    expect(post!.text).toMatch(/\$500,000|\$6 million/)
  })

  it('a stalled extension posts once, and its follow-up fires when the deal is signed', () => {
    const state = emptyWireState()
    const stall = { playerId: 'sx', teamId: 'sel', reason: 'market' as const, player: man('sx', { years: 1 }), committedNext: 70_000_000, day: 40, year: 2026 }
    queueWireStall(state, stall)
    queueWireStall(state, stall)
    expect(state.stalls.length).toBe(1)
    const posts = runWireDay(state, input())
    expect(posts.filter((p) => p.kind === 'stall').length).toBe(1)
    queueWireStall(state, stall)
    expect(state.stalls.length).toBe(0)
    const later = runWireDay(state, input({ day: 60, extended: new Set(['sx']) }))
    expect(later.some((p) => p.kind === 'stallDone')).toBe(true)
  })

  it('is deterministic for the same facts', () => {
    const facts = (): WireTickInput => input({ talks: [talk('la', true), talk('lb', false), talk('lc', true)] })
    const a = runWireDay(emptyWireState(), facts()).map((p) => p.text)
    const b = runWireDay(emptyWireState(), facts()).map((p) => p.text)
    expect(a).toEqual(b)
  })

  it('never prints a rating', () => {
    const posts = runWireDay(emptyWireState(), input({ talks: [talk('la', true), talk('lb', false)] }))
    for (const p of posts) expect(p.text).not.toMatch(/\boverall\b|\(\d{2}\)|\brated\b/i)
  })
})
