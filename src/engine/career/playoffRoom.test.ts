/**
 * The playoff staff meeting: it sits only when the staff are split on something
 * the club can really do, at most twice a series; every answer changes the club
 * and outlasts the coach's own lines; the series says who was right and the next
 * meeting remembers; saves from before it still open.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { runAutopilot } from './autopilot/autopilot'
import { Career } from './career'
import type { RoomPerson } from './deadlineRoom'
import { buildPoAsk, poDefault, poMemories, poOptions, poVerdict, settlePo, soreLoser, PO_ASK_MAX, type PoCall, type PoFacts, type PoKind, type PoSince } from './playoffRoom'
import { PLAYOFF_ROOM_POOLS } from './playoffRoomLines'
import type { AskMan, StaffCall, Swing } from './staffRoom'

type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any
const NOW = '2026-12-22T00:00:00.000Z'
const copy = (c: Career): Career => Career.fromSnapshot(structuredClone(c.exportSnapshot('t', NOW)))
/** What an answer can move. */
const club = (c: Career): string => {
  const t = (c as Any).userTeam
  return JSON.stringify([t.lines.forwards.map((l: string[]) => [...l].sort()), t.lines.defensePairs.map((l: string[]) => [...l].sort()), t.lines.goalies, [...t.lines.powerPlayUnits[0]].sort(), t.tactics, t.roster.filter((id: string) => (c as Any).data.players.get(id).injuryStatus)])
}

const man = (over: Partial<AskMan>): AskMan => ({
  id: 'a', name: 'Alex Holm', last: 'Holm', age: 24, position: 'C', gp: 80, goals: 20, pts: 60, shots: 200, pm: 5, min: 19, pk: 0, blocks: 5, hits: 5,
  l10: { gp: 10, pts: 9, pm: 3, strip: [] }, exempt: false, ...over,
})
const B = man({ id: 'b', name: 'Leo Kask', last: 'Kask', age: 29, pts: 45, l10: { gp: 10, pts: 1, pm: -6, strip: [] } })
const CAST: RoomPerson[] = [
  { id: 'hc', name: 'A Coach', role: 'headCoach', seat: 'hc', title: 'Head Coach' },
  { id: 'ac', name: 'B Bench', role: 'headCoach', seat: 'ac', title: 'Assistant Coach' },
  { id: 'agm', name: 'C Deputy', role: 'agm', seat: 'agm', title: 'Assistant GM' },
  { id: 'py', name: 'D Doctor', role: 'agm', seat: 'py', title: 'Head Physio' },
]
const FLAT = new Map<string, Swing>(CAST.map((p) => [p.id, { youth: 0, patience: 0, grit: 0, chase: 0 }]))
const facts = (kind: PoKind, over: Partial<PoFacts> = {}): PoFacts => ({
  kind, a: man({}), b: B, spot: 'the second line', from: 'the third line', opp: 'Dallas', at: 'pre', game: 1, home: true, w10: 8, lostTwo: false,
  ...(kind === 'hurt' ? { hurt: { games: 2, injury: 'a sprained ankle', back: 3, small: 'the fourth line' } } : {}),
  ...(kind === 'match' ? { match: { chk: 'Berg, Kane and Holt', on: false, two: { last: 'Moss', pts: 55 }, ours: { last: 'Lind', pts: 70 } } } : {}),
  ...over,
} as PoFacts)
const PO = { seriesId: 's', opp: 'Dallas', round: 1, pictures: {} }

describe('the rules', () => {
  it('no pool line stands alone or reads like a machine', () => {
    for (const [name, vs] of Object.entries(PLAYOFF_ROOM_POOLS)) {
      const groups = new Map<string, number>()
      for (const v of vs) {
        const k = JSON.stringify(v.conditions ?? {})
        groups.set(k, (groups.get(k) ?? 0) + 1)
        expect(v.text, name).not.toMatch(/—|;|%|\bOVR\b|^(Hm|Look|Listen|Well)\b/)
      }
      for (const [k, n] of groups) expect(n, `${name} ${k}`).toBeGreaterThanOrEqual(2)
    }
  })
  it('every kind of question has a voice on both sides, no open slots, and a cost on each answer', () => {
    for (const kind of ['hurt', 'match', 'spot', 'pair', 'pp', 'dress'] as const) {
      const f = facts(kind)
      const ask = buildPoAsk(f, CAST, FLAT, new Map(), `t:${kind}`, new Set(), PO)
      expect(ask, kind).not.toBeNull()
      expect(new Set(ask!.takes.map((t) => t.stance)).size, kind).toBe(2)
      expect(JSON.stringify(ask), kind).not.toMatch(/\{\w+\}|undefined|NaN/)
      const options = poOptions(f)
      expect(options.length).toBe(kind === 'hurt' ? 3 : 2)
      for (const o of options) { expect(o.stake).toBeTruthy(); expect(o.result).toBeTruthy() }
      expect(options.map((o) => o.id)).toContain(poDefault(f, ask!.takes))
    }
  })
  it('left to them, the staff never play a hurt man', () => {
    const f = facts('hurt', { at: 'last' })
    const ask = buildPoAsk(f, CAST, new Map(CAST.map((p) => [p.id, { youth: 0, patience: 0, grit: 9 }])), new Map(), 'g', new Set(), PO)!
    expect(poDefault(f, ask.takes)).toBe('out')
  })
})

describe('the verdict', () => {
  const since = (over: Partial<PoSince>): PoSince => ({ gp: 4, pts: 3, pm: 1, sv: 0, sa: 0, hurt: false, missed: { w: 0, g: 0 }, ...over })
  const call = (kind: PoKind, sided: 'for' | 'against', over: Partial<StaffCall> = {}): StaffCall & { po: PoCall } => ({
    id: 'c1', year: 2026, day: 180, kind, axis: 'patience', aId: 'a', bId: 'b', name: 'Alex Holm', last: 'Holm', man: 'Kask', age: 24, spot: '', sided, club: { gp: 82, pts: 100 }, status: 'open',
    takes: [{ speakerId: 'hc', name: 'A Coach', title: 'Head Coach', stance: 'for', line: 'Yes.' }, { speakerId: 'agm', name: 'C Deputy', title: 'Assistant GM', stance: 'against', line: 'No.' }],
    po: { seriesId: 's', opp: 'Dallas', round: 1, game: 1, did: 'do it', wants: { for: 'do it', against: 'leave it' }, rate: 1, season: '80 points in 80 games', goalie: false }, ...over,
  }) as Any
  it('goes by what happened, and says nothing when the games do not', () => {
    expect(poVerdict(call('match', 'for'), since({ pts: 1 }))).toBe('for')
    expect(poVerdict(call('match', 'for'), since({ pts: 6 }))).toBe('against')
    expect(poVerdict(call('match', 'for'), since({ gp: 1 }))).toBe('mixed')
    expect(poVerdict(call('net', 'against'), since({ sv: 80, sa: 100 }))).toBe('for')
    expect(poVerdict(call('net', 'against'), since({ sv: 10, sa: 20 }))).toBe('mixed')
    expect(poVerdict(call('hurt', 'for'), since({ hurt: true }))).toBe('against')
    expect(poVerdict(call('hurt', 'against'), since({ missed: { w: 2, g: 2 } }))).toBe('against')
    expect(poVerdict(call('spot', 'for'), since({ pts: 0, pm: -3 }))).toBe('against')
  })
  it('is written up by one man from each side, and a man reminds the GM of it only once', () => {
    const c = call('match', 'for')
    Object.assign(c, settlePo(c, 'Moss', since({ pts: 0 }), new Set()), { status: 'settled' })
    expect(c.lines!.map((l) => l.stance)).toEqual(['for', 'against'])
    expect(c.text + JSON.stringify(c.lines)).not.toMatch(/\{\w+\}|undefined|NaN/)
    const now = { year: 2027, round: 1, seriesId: 't' }
    const mem = poMemories([c], CAST, [], now)
    expect([...mem.keys()]).toEqual(['hc'])
    expect(poMemories([c], CAST, ['a'], now).size).toBe(0)
    const used = new Set<string>()
    const ask = buildPoAsk(facts('match', { a: man({ id: 'z' }) }), CAST, FLAT, mem, 'm', used, PO)!
    if (ask.takes.some((t) => t.speakerId === 'hc')) expect(poMemories([c], CAST, [], now, used).size).toBe(0)
  })
  it('a few staff make excuses for a miss, mostly the fiery ones, and never for being right', () => {
    const names = Array.from({ length: 400 }, (_, i) => `Coach ${i}`)
    const share = (d?: string): number => names.filter((n) => soreLoser(n, d)).length / names.length
    expect(share('fiery')).toBeGreaterThan(0.45)
    expect(share('calm')).toBeLessThan(0.15)
    const lines = (sore: string[]): string[] => { const c = call('match', 'for'); return settlePo(c, 'Moss', since({ pts: 0 }), new Set(), new Set(sore)).lines!.map((l) => l.text) }
    const [right, wrong] = lines([])
    const [right2, excuse] = lines(c0())
    expect(right2).toBe(right)
    expect(excuse).not.toBe(wrong)
    expect(excuse).not.toMatch(/I was wrong|on me\b|\{/)
  })
})

const c0 = (): string[] => CAST.map((p) => p.id)

/** The strongest club of the seed, on the first morning of the playoffs its staff call him in. */
function firstMeeting(seed: number): Career {
  const data = generateLeague({ seed })
  const pay = (id: Any): number => data.teams.get(id)!.roster.reduce((n, p) => n + (data.players.get(p)!.contract?.salary ?? 0), 0)
  const c = new Career(data, seed, [...data.league.teams].sort((a, b) => pay(b) - pay(a))[0]!)
  while (c.advanceDay()) { /* the season */ }
  for (let g = 0; g < 12 && c.seasonPhase === 'playoffs' && !c.getStaffMeeting()?.series; g++) c.step()
  return c
}

describe('in a career', () => {
  let base: Career
  beforeAll(() => { for (const seed of [113, 154, 31, 72, 195]) { base = firstMeeting(seed); if (base.getStaffMeeting()?.series) break } }, 300_000)

  it('opens before Game 1 with the series, a split and a picture for every answer', () => {
    const v = base.getStaffMeeting()!
    expect(v.series!.games).toHaveLength(7)
    expect(v.proposals.length).toBeGreaterThan(0)
    expect(v.proposals.length).toBeLessThanOrEqual(PO_ASK_MAX)
    for (const p of v.proposals) {
      expect(new Set(p.ask!.takes.map((t) => t.stance)).size).toBe(2)
      expect(Object.keys(p.ask!.pictures!).sort()).toEqual(p.options.map((o) => o.id).sort())
      expect(p.ask).not.toHaveProperty('more')
    }
    expect(JSON.stringify(v)).not.toMatch(/\{\w+\}|undefined|NaN/)
  })
  it('looking at the pictures moves nothing', () => {
    const c = copy(base)
    const was = club(c)
    c.getStaffMeeting()
    expect(club(c)).toBe(was)
    expect(club(base)).toBe(was)
  })
  it.each(['the coach', 'the GM'])('every answer leaves a different club, and still does after the next lines, with %s running them', (who) => {
    for (const p of base.getStaffMeeting()!.proposals) {
      const ends = p.options.map((o) => {
        const c = copy(base)
        if (who === 'the GM') (c as Any).lineManagementMode = 'fillGaps'
        expect(c.answerStaffQuestion(p.id, o.id).ok).toBe(true)
        const ask = c.getStaffMeeting()!.proposals.find((x) => x.id === p.id)!.ask!
        expect(ask.took).toBe(true)
        expect(ask.chosenId).toBe(o.id)
        const now = club(c)
        ;(c as Any).prepareTeamsForDay()
        return [now, club(c)]
      })
      expect(new Set(ends.map((e) => e[0])).size).toBe(ends.length)
      expect(new Set(ends.map((e) => e[1])).size).toBe(ends.length)
    }
  })
  it('a power-play spot given to one man is not given to both by the coach', () => {
    const c = copy(base) as Any
    const [u1, u2] = c.userTeam.lines.powerPlayUnits
    const pos = (id: string): boolean => c.data.players.get(id).position === 'D'
    const other = u1.find((id: string) => u2.some((x: string) => !u1.includes(x) && pos(x) === pos(id)))
    const mate = u1.find((id: string) => id !== other)
    expect(c.holdStaffCall({ type: 'hold', slot: 'pp', playerId: mate, overId: other, tier: 0 }, c.playoffs.rounds[0].series.find((s: Any) => [s.highSeedTeamId, s.lowSeedTeamId].includes(c.userTeamId)).id)).toBe(true)
    c.prepareTeamsForDay()
    const now = c.userTeam.lines.powerPlayUnits
    expect(now[0]).toContain(mate)
    expect(now[0]).not.toContain(other)
    expect(new Set(now[0]).size).toBe(now[0].length)
  })
  it('is the same meeting across a save in the middle', () => {
    const play = (save: boolean): string => {
      let c = copy(base)
      const p = c.getStaffMeeting()!.proposals[0]!
      c.pressStaff(p.id, p.ask!.takes[0]!.speakerId)
      if (save) c = copy(c)
      c.answerStaffQuestion(p.id, p.options[0]!.id)
      if (save) c = copy(c)
      const v = JSON.stringify(c.getStaffMeeting())
      c.submitStaffMeeting({})
      for (let k = 0; k < 3; k++) c.step()
      return v + club(c) + JSON.stringify([(c as Any).staffCalls, (c as Any).staffHolds])
    }
    expect(play(true)).toBe(play(false))
  })
  it('sits at most twice a series, settles with it, puts the bench back, and remembers next spring', () => {
    let c = copy(base)
    const was = (c as Any).userTeam.tactics.lineMatching === true
    const held = new Map<string, number>()
    for (let g = 0; g < 80 && c.seasonPhase === 'playoffs'; g++) {
      const v = c.getStaffMeeting()
      if (v?.series) {
        const id = (c as Any).staffMeetingScene.po.seriesId
        held.set(id, (held.get(id) ?? 0) + 1)
        for (const p of v.proposals) c.answerStaffQuestion(p.id, p.options[0]!.id)
        c.submitStaffMeeting({})
        if (g === 0) c = copy(c)
      }
      c.step()
    }
    expect(Math.max(...held.values())).toBeLessThanOrEqual(2)
    const calls = ((c as Any).staffCalls as StaffCall[]).filter((x) => x.po)
    expect(calls.length).toBeGreaterThan(0)
    for (const x of calls) { expect(x.status).toBe('settled'); expect(x.favoured).toBeTruthy(); expect(x.stat).toBeTruthy() }
    expect((c as Any).staffHolds.filter((h: Any) => h.seriesId)).toEqual([])
    expect((c as Any).userTeam.tactics.lineMatching === true).toBe(was)
    expect(c.getInbox().items.some((i) => /how your decisions turned out/.test(i.headline))).toBe(true)
    runAutopilot(c, { seasons: 1, source: 'playoffRoom.test' })
    expect(((copy(c) as Any).staffCalls as StaffCall[]).filter((x) => x.po && x.year < c.year).length).toBeGreaterThan(0)
  }, 300_000)
  it('left to the staff it is settled as theirs, with no letter about it', () => {
    const c = copy(base)
    const n = c.getStaffMeeting()!.proposals.length
    c.delegateStaffMeeting()
    const calls = ((c as Any).staffCalls as StaffCall[]).filter((x) => x.po)
    expect(calls).toHaveLength(n)
    expect(calls.every((x) => x.delegated)).toBe(true)
  })
  it('a save from before it opens on its old agenda, and the old answers still work', () => {
    const snap = structuredClone(base.exportSnapshot('t', NOW)) as Any
    delete snap.playoffStory.match
    snap.staffCalls = []
    const cast = snap.staffMeetingScene.cast
    const id = snap.playoffStory.meetingsHeld?.[0]?.replace(/:pre$/, ':1')
    if (id) snap.playoffStory.meetingsHeld = [id]
    snap.staffMeetingScene = {
      day: snap.staffMeetingScene.day, year: snap.staffMeetingScene.year, cast, opening: [{ speakerId: cast[0].id, text: 'Game 1.' }],
      proposals: [{ id: 'sm0', speakerId: cast[0].id, title: 'The net', intro: [{ speakerId: cast[0].id, text: 'Who starts?' }], defaultOptionId: 'ride',
        options: [{ id: 'ride', label: 'Ride him', detail: 'He starts', action: { type: 'none' } }, { id: 'switch', label: 'Switch', detail: 'The backup starts', action: { type: 'swapGoalies' } }] }],
    }
    const c = Career.fromSnapshot(snap)
    expect(c.getStaffMeeting()!.series).toBeUndefined()
    const was = (c as Any).userTeam.lines.goalies[0]
    expect(c.submitStaffMeeting({ sm0: 'switch' }).applied.length).toBe(1)
    expect((c as Any).userTeam.lines.goalies[0]).not.toBe(was)
    for (let k = 0; k < 5; k++) c.step()
  })
})
