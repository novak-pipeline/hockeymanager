/** The owner's room: evidence, commitments, his memory, and April (boardRoom.ts). */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Rng } from '@engine/shared/rng'
import { buildBoardMeeting, resolveBoardMeeting, type BoardMeetingFacts } from './boardMeeting'
import { boardCards, boardRecord, buildBoardRoom, cardLands, seasonFavours, type BoardMemory, type BoardRoomFacts } from './boardRoom'
import { BOARD_ROOM_POOLS } from './boardRoomLines'
import { isClipped } from './meetingTakeLines'
import { Career } from './career'

const DEMEANORS = ['fiery', 'calm', 'analytical', 'motivator', 'pragmatic'] as const
const roomFacts = (over: Partial<BoardRoomFacts> = {}): BoardRoomFacts => ({
  date: 'October 7, 2026', target: 12, softer: 16, raised: 9, paper: 17, teamCount: 32, last: { rank: 9, asked: 14 }, capRoom: 6_000_000, over: 0, coreAge: 25, fanInterest: 70,
  kids: [{ id: 'k1', name: 'Ben Kindel', age: 19, position: 'C', line: '40 points in 70 games' }, { id: 'k2', name: 'Aatu Niemi', age: 20, position: 'D' }],
  vets: [{ id: 'v1', name: 'Carl Moss', age: 34, position: 'D' }], ...over,
})
const facts = (demeanor: string, patience: number): BoardMeetingFacts => ({
  year: 2026, teamName: 'Pittsburgh', board: { mandate: 'makePlayoffs', mandateText: 'Make the playoffs.', targetRank: 12, confidence: 60, patience, firedAtYear: null, warnings: 0 },
  owner: { id: 'own1', name: 'Marlene Brandt', demeanor }, coach: { id: 'hc1', name: 'Ray Solari', systemLabel: 'Heavy Forecheck' }, agm: { id: 'agm1', name: 'Dev Okafor' },
  capUsed: 82_000_000, salaryCap: 88_000_000, posture: 'retool', postureReason: 'mid-pack', coreAge: 25, fanInterest: 70, topProspects: ['Ben Kindel'], teamCount: 32,
})
const memory = (over: Partial<BoardMemory> = {}): BoardMemory => ({
  year: 2025, date: 'October 8, 2025', owner: 'Marlene Brandt', teamId: 't', objective: 'accept', target: 12, cards: ['kids'], landed: ['kids'],
  promises: [{ kind: 'playoffBerth', said: 'the playoffs', kept: true }], takes: [{ name: 'Ray Solari', stance: 'against', line: 'x' }, { name: 'Dev Okafor', stance: 'for', line: 'y' }], finish: 9, favoured: 'against', ...over,
})
function room(demeanor: string, over: Partial<BoardRoomFacts> = {}, mem: BoardMemory[] = [], patience = 60): ReturnType<typeof buildBoardRoom>['view'] {
  const f = facts(demeanor, patience)
  if (over.over) f.capUsed = 91_000_000
  const scene = buildBoardMeeting(f, new Rng(1))
  const rf = roomFacts(over)
  return buildBoardRoom({
    year: 2026, owner: { id: 'own1', name: f.owner.name, title: 'Owner', demeanor: demeanor as 'calm' }, coach: { id: 'coach', name: f.coach.name, title: 'Head Coach', demeanor: 'fiery' }, agm: { id: 'agm', name: f.agm.name, title: 'Assistant GM', demeanor: 'calm' },
    mandateText: f.board.mandateText, greeting: 'Sit.', demand: 'Playoffs.', facts: rf, cards: boardCards(rf, mem), memory: mem, confidence: 60, patience, rebuildPosture: false,
    agenda: scene.agenda.map((a) => ({ id: a.id, title: a.title, options: a.options.map((o) => o.id) })), recentLines: [],
  }).view
}

describe('the case', () => {
  it('only true facts are on the table, and every owner has one that lands and one that does not', () => {
    const cards = boardCards(roomFacts(), [memory()])
    expect(cards.map((c) => c.id)).toEqual(['results', 'kids', 'word', 'cap', 'crowd', 'paper', 'age'])
    expect(boardCards(roomFacts({ last: { rank: 20, asked: 14 }, capRoom: 0, fanInterest: 30, coreAge: 28, paper: 12 }), []).map((c) => c.id)).toEqual(['kids'])
    for (const d of DEMEANORS) {
      expect(cards.some((c) => cardLands(c.id, d))).toBe(true)
      expect(cards.some((c) => !cardLands(c.id, d))).toBe(true)
    }
  })

  it('evidence that lands buys goodwill and can turn a no into a yes; evidence that falls flat costs nothing', () => {
    const cards = boardCards(roomFacts(), [])
    const run = (evidence: string, patience: number, objective = 'askPatience'): ReturnType<typeof resolveBoardMeeting> => {
      const f = { ...facts('calm', patience), cards }
      return resolveBoardMeeting(buildBoardMeeting(f, new Rng(1)), f, { objective, direction: 'balance', evidence })
    }
    // nobody gets time for the asking, however patient he is
    expect(run('', 95).granted).toBe(false)
    expect(run('cap,results', 95).granted).toBe(false)
    expect(run('kids', 70).granted).toBe(true)
    expect(run('kids', 45).granted).toBe(false)
    expect(run('kids,paper', 45).granted).toBe(true) // both argue for time, both land with a calm owner
    expect(run('kids,paper', 25).granted).toBe(false) // he is done waiting
    // his no says which it was: no reason given, or no patience left
    expect(run('', 70).closingLines[0]!.text).not.toMatch(/patien|had time/)
    expect(run('', 25).closingLines[0]!.text).not.toBe(run('', 70).closingLines[0]!.text)
    expect(run('cap,results', 25).patienceDelta).toBe(run('', 25).patienceDelta)
    expect(run('kids,paper', 60, 'accept').patienceDelta).toBeGreaterThan(run('', 60, 'accept').patienceDelta)
    // Two cards at most, and only cards that exist.
    expect(run('kids,paper,word,crowd,nonsense', 60, 'accept').patienceDelta).toBe(run('kids,paper', 60, 'accept').patienceDelta)
  })

  it('every kind of owner can be persuaded by a first-year GM with a poor roster, and none by any two cards', () => {
    const cards = boardCards(roomFacts({ last: undefined as never }), [])
    for (const d of DEMEANORS) {
      const granted = cards.map((c) => { const f = { ...facts(d, 65), cards }; return resolveBoardMeeting(buildBoardMeeting(f, new Rng(1)), f, { objective: 'askPatience', direction: 'balance', evidence: c.id }).granted })
      expect(granted, d).toContain(true)
      expect(granted, d).toContain(false)
    }
  })

  it('asking for time and promising the kids is one promise, not two', () => {
    const f = { ...facts('calm', 60), cards: boardCards(roomFacts(), []) }
    const fx = resolveBoardMeeting(buildBoardMeeting(f, new Rng(1)), f, { objective: 'askPatience', direction: 'youth', evidence: 'kids' })
    expect(fx.granted).toBe(true)
    expect(fx.promises.map((p) => p.kind)).toEqual(['youthGames'])
  })

  it('the page and the rules agree on when he will wait', () => {
    for (const d of DEMEANORS) for (const patience of [5, 16, 17, 28, 39, 40, 80]) {
      const v = room(d, {}, [], patience)
      const f = { ...facts(d, patience), cards: boardCards(roomFacts(), []) }
      for (const evidence of ['', 'kids', 'kids,paper', 'paper,age', 'cap,results']) {
        const hits = v.cards.filter((c) => evidence.split(',').includes(c.id) && c.lands && c.time).length
        const fx = resolveBoardMeeting(buildBoardMeeting(f, new Rng(1)), f, { objective: 'askPatience', direction: 'balance', evidence })
        expect(fx.granted, `${d} ${patience} ${evidence}`).toBe(hits >= v.need)
      }
    }
  })

  it('money instead of time: the same bar on the record, both projects paid for, nothing for a club over the cap', () => {
    const f = facts('pragmatic', 60)
    const scene = buildBoardMeeting(f, new Rng(1))
    const fx = resolveBoardMeeting(scene, f, { objective: 'promiseMoney', direction: 'balance' })
    expect(fx.perk).toBe('scouting+development')
    expect(fx.promises).toEqual([expect.objectContaining({ kind: 'finishAtLeast', value: 9 })])
    expect(fx.patienceDelta).toBe(0)
    const over = buildBoardMeeting({ ...f, capUsed: 91_000_000 }, new Rng(1))
    expect(over.agenda[0]!.options.map((o) => o.id)).not.toContain('promiseMoney')
  })
})

describe('the argument', () => {
  it('the coach and the assistant GM take opposite sides, each option has words from the owner, and no slot is left open', () => {
    for (const d of DEMEANORS) for (const over of [{}, { over: 3_000_000, capRoom: 0, heavy: { id: 'h', name: 'Lars Holm', age: 30, position: 'LW', hit: 7_000_000 } }]) {
      const v = room(d, over, [memory()])
      const all = JSON.stringify(v)
      expect(all).not.toMatch(/[{][a-zA-Z0-9]+[}]/)
      expect(all).not.toMatch(/undefined|NaN/)
      for (const a of v.asks) {
        expect(new Set(a.takes.map((t) => t.stance)).size, a.id).toBe(2)
        for (const t of a.takes) { expect(t.text).not.toBe(''); expect(a.more[t.speakerId]).toBeTruthy() }
        for (const o of a.options) if (o.id !== 'askPatience') expect(a.says[o.id], `${a.id} ${o.id}`).toBeTruthy()
      }
      expect(v.asks[0]!.says['granted']).toBeTruthy()
      expect(v.asks[0]!.says['refused']).toBeTruthy()
    }
  })

  it('he remembers with the date, and what moved him last time is marked', () => {
    const v = room('calm', {}, [memory()])
    expect(v.recall).toContain('October 8, 2025')
    expect(v.book).toEqual([{ date: 'October 8, 2025', said: 'the playoffs', kept: true }])
    expect(v.cards.find((c) => c.id === 'kids')!.before).toContain('2025')
    expect(boardRecord([memory()], 'Ray Solari')).toEqual({ right: 1, wrong: 0 })
    expect(boardRecord([memory()], 'Dev Okafor')).toEqual({ right: 0, wrong: 1 })
    expect(seasonFavours(12, 12)).toBe('mixed')
  })

  it('the pools: no raw percentages, and few clipped openers', () => {
    for (const [name, p] of Object.entries(BOARD_ROOM_POOLS)) for (const v of p) {
      expect(v.text, name).not.toMatch(/%|rating|overall \d/)
      expect(v.text, name).not.toMatch(/—/)
    }
    expect(isClipped('Hm.')).toBe(true)
  })
})

describe('in a career', () => {
  it('a September is remembered, settled and carried, and survives a save', () => {
    const data = generateLeague({ seed: 7301 })
    const c = new Career(data, 7301, data.league.teams[4]!)
    const scene = c.getBoardMeeting()!
    expect(c.getBoardMeeting()).toEqual(scene)
    const room = scene.room!
    expect(room.asks.map((a) => a.id)).toEqual(scene.agenda.map((a) => a.id))
    for (const a of room.asks) for (const m of a.men) expect(data.players.get(m.playerId as never)?.name).toBe(m.name)
    const res = c.submitBoardMeeting({ objective: 'promiseMore', direction: 'youth', evidence: room.cards.slice(0, 2).map((x) => x.id).join(',') })
    expect(res.ok).toBe(true)
    const book = (x: Career): BoardMemory[] => (x as unknown as { boardMemory: BoardMemory[] }).boardMemory
    expect(book(c)).toHaveLength(1)
    expect(book(c)[0]!.promises.map((p) => p.kind)).toEqual(['finishAtLeast', 'youthGames'])
    // Old saves have no book.
    const snap = c.exportSnapshot("t", "2026-01-01")
    expect(book(Career.fromSnapshot(structuredClone(snap)))).toEqual(book(c))
    const old = structuredClone(snap)
    delete (old as { boardMemory?: unknown }).boardMemory
    expect(book(Career.fromSnapshot(old))).toEqual([])
  })
})
