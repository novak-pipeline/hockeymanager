/**
 * The regular staff meeting: it sits only when the staff are split on something
 * the club can really do, each answer pulls the lever it names and outlasts the
 * coach's next line change, the call is judged on what happened since, and the
 * GM learns a man from what he has argued. Leaving it to the staff is safe, the
 * same save plays the same, and saves from before it still open.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import type { RoomPerson } from './deadlineRoom'
import { buildAskScene, delegatedChoices } from './staffMeetingScene'
import {
  askOptions, buildAsk, callCallbacks, callRecord, callRipe, callVerdict, settleCall, staffReads,
  type AskFacts, type AskMan, type CallBase, type CallSince, type StaffCall, type Swing,
} from './staffRoom'
import { STAFF_ROOM_POOLS } from './staffRoomLines'

type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any
const NOW = '2026-07-02T00:00:00.000Z'
const copy = (c: Career): Career => Career.fromSnapshot(structuredClone(c.exportSnapshot('t', NOW)))
const step = (c: Career): void => { c.advanceDay() }

/** The first morning the staff are split. Other tests branch from its snapshot. */
function firstMeeting(seed: number): Career {
  const data = generateLeague({ seed })
  const c = new Career(data, seed, data.league.teams[seed % data.league.teams.length]!)
  for (let g = 0; g < 120 && !c.getStaffMeeting(); g++) step(c)
  expect(c.getStaffMeeting()).not.toBeNull()
  return c
}
const base = firstMeeting(6182)

const man = (over: Partial<AskMan>): AskMan => ({
  id: 'a', name: 'Alex Holm', last: 'Holm', age: 25, position: 'C', gp: 30, goals: 6, pts: 15, shots: 60, pm: 0, min: 14, pk: 0, blocks: 5, hits: 5,
  l10: { gp: 10, pts: 5, pm: 0, strip: [] }, exempt: false, ...over,
})
const CAST: RoomPerson[] = [
  { id: 'hc', name: 'A Coach', role: 'headCoach', seat: 'hc', title: 'Head Coach' },
  { id: 'ac', name: 'B Bench', role: 'headCoach', seat: 'ac', title: 'Assistant Coach' },
  { id: 'agm', name: 'C Deputy', role: 'agm', seat: 'agm', title: 'Assistant GM' },
]
const FLAT = new Map<string, Swing>(CAST.map((p) => [p.id, { youth: 0, patience: 0 }]))
const SPLIT: AskFacts = {
  kind: 'spot', spot: 'the second line', from: 'the third line', team: { w: 5, gp: 30 },
  a: man({ l10: { gp: 10, pts: 9, pm: 3, strip: [] } }), b: man({ id: 'b', name: 'Leo Kask', last: 'Kask', pts: 26, l10: { gp: 10, pts: 1, pm: -6, strip: [] } }),
}

describe('the pools', () => {
  it('no line stands alone, and none reads like a machine', () => {
    for (const [name, vs] of Object.entries(STAFF_ROOM_POOLS)) {
      const groups = new Map<string, number>()
      for (const v of vs) {
        const k = JSON.stringify(v.conditions ?? {})
        groups.set(k, (groups.get(k) ?? 0) + 1)
        expect(v.text, name).not.toMatch(/—|;|%|\bOVR\b/)
      }
      for (const [k, n] of groups) expect(n, `${name} ${k}`).toBeGreaterThanOrEqual(4)
    }
  })
})

describe('the question', () => {
  it('is only asked when somebody would argue the other side', () => {
    const ask = buildAsk(SPLIT, CAST, FLAT, new Map(), 'k', new Set())
    expect(new Set(ask!.takes.map((t) => t.stance))).toEqual(new Set(['for', 'against']))
    // Nothing between them on the sheet, and nothing to say for the change.
    const quiet = man({ id: 'b', name: 'Leo Kask', last: 'Kask' })
    expect(buildAsk({ ...SPLIT, a: man({}), b: quiet }, CAST, FLAT, new Map(), 'k', new Set())).toBeNull()
  })
  it('every kind of question offers two answers with a cost on both', () => {
    for (const kind of ['spot', 'pair', 'pp', 'mood', 'net', 'kidup', 'rest', 'minutes', 'plan', 'system'] as const) {
      const o = askOptions({ ...SPLIT, kind, fix: 'his skating', build: 'his scoring' })
      expect(o.map((x) => x.id)).toEqual(['for', 'against'])
      for (const x of o) { expect(x.stake.length).toBeGreaterThan(0); expect(x.result.length).toBeGreaterThan(0) }
    }
  })
  it('left to them, the staff never put a man on waivers', () => {
    const facts: AskFacts = { ...SPLIT, kind: 'kidup', spot: 'a job up here', a: man({ age: 21, gp: 0, farm: { gp: 20, pts: 18 } }), down: { id: 'd', last: 'Moss', waivers: true } }
    const ask = buildAsk(facts, CAST, FLAT, new Map(), 'k', new Set())!
    const none = { type: 'none' as const }
    const scene = buildAskScene({ asks: [{ facts, ask, actions: { for: none, against: none } }], cast: [], day: 60, year: 2026, used: new Set(), before: new Set(), payoffs: [] })
    expect(delegatedChoices(scene)).toEqual({ ask0: 'against' })
  })
})

describe('the meeting', () => {
  it('opens on a real split, with the men in it, and nobody shows his hand', () => {
    const v = copy(base).getStaffMeeting()!
    const asks = v.proposals.filter((p) => p.ask)
    expect(asks.length).toBeGreaterThan(0)
    expect(asks.length).toBeLessThanOrEqual(2)
    for (const p of asks) {
      expect(p.ask!.takes.length).toBeGreaterThanOrEqual(2)
      expect(p.ask!.takes.length).toBeLessThanOrEqual(4)
      expect(new Set(p.ask!.takes.map((t) => t.stance)).size).toBe(2)
      expect(p.ask!.pressed).toBeUndefined()
      // What a man would say if pushed, and how he leans, stay in the engine.
      expect(p.ask).not.toHaveProperty('more')
      expect(p.ask).not.toHaveProperty('axis')
      for (const o of p.options) { expect(o.stake).toBeTruthy(); expect(o.result).toBeTruthy() }
    }
  })
  it('one man can be pushed, once, and only before the answer', () => {
    const c = copy(base)
    const p = c.getStaffMeeting()!.proposals.find((x) => x.ask)!
    const [one, two] = p.ask!.takes
    expect(c.pressStaff(p.id, one!.speakerId).ok).toBe(true)
    expect(c.getStaffMeeting()!.proposals.find((x) => x.id === p.id)!.ask!.pressed!.text.length).toBeGreaterThan(0)
    expect(c.pressStaff(p.id, two!.speakerId).ok).toBe(false)
    const d = copy(base)
    d.answerStaffQuestion(p.id, 'against')
    expect(d.pressStaff(p.id, one!.speakerId).ok).toBe(false)
  })
  it('an answer pulls its lever, stands a week later, and cannot be given twice', () => {
    for (const p of base.getStaffMeeting()!.proposals.filter((x) => x.ask)) {
      const action = (base as Any).staffMeetingScene.proposals.find((x: Any) => x.id === p.id).options
      const spots = (['for', 'against'] as const).map((side) => {
        const c = copy(base)
        expect(c.answerStaffQuestion(p.id, side).ok).toBe(true)
        expect(c.getStaffMeeting()!.proposals.find((x) => x.id === p.id)!.ask!.took).toBe(true)
        expect(c.answerStaffQuestion(p.id, side === 'for' ? 'against' : 'for').ok).toBe(false)
        c.submitStaffMeeting({})
        const act = action.find((o: Any) => o.side === side).action
        const at = (): string => {
          const l = (c as Any).userTeam.lines
          const tier = [...l.forwards, ...l.defensePairs].findIndex((r: string[]) => r.includes(act.playerId))
          return JSON.stringify([tier, l.goalies[0] === act.playerId, l.powerPlayUnits[0].includes(act.playerId), (c as Any).practiceState.perPlayerFocus.find(([id]: [string]) => id === act.playerId), (c as Any).userTeam.roster.includes(act.playerId)])
        }
        const now = at()
        for (let k = 0; k < 5; k++) step(c)
        const hurt = (c as Any).data.players.get(act.playerId)?.injuryStatus
        if (act.type !== 'none' && !hurt) expect(at()).toBe(now)
        return JSON.stringify([act, now])
      })
      expect(spots[0]).not.toBe(spots[1])
    }
  })
  it('left to the staff it is settled, on the record as theirs, with no letter about it later', () => {
    const c = copy(base)
    const n = c.getStaffMeeting()!.proposals.filter((p) => p.ask).length
    c.delegateStaffMeeting()
    expect(c.getStaffMeeting()).toBeNull()
    const calls = (c as Any).staffCalls as StaffCall[]
    expect(calls).toHaveLength(n)
    expect(calls.every((x) => x.delegated)).toBe(true)
    const morale = (c as Any).userTeam.roster.map((id: string) => (c as Any).data.players.get(id).morale)
    expect(Math.min(...morale)).toBeGreaterThan(0)
  })
  it('is the same meeting twice, across a save in the middle', () => {
    const play = (save: boolean): string => {
      let c = copy(base)
      const p = c.getStaffMeeting()!.proposals.find((x) => x.ask)!
      c.pressStaff(p.id, p.ask!.takes[0]!.speakerId)
      if (save) c = copy(c)
      c.answerStaffQuestion(p.id, 'for')
      if (save) c = copy(c)
      const v = JSON.stringify(c.getStaffMeeting())
      c.submitStaffMeeting({})
      for (let k = 0; k < 6; k++) step(c)
      return v + JSON.stringify([(c as Any).staffCalls, (c as Any).staffHolds, (c as Any).userTeam.lines])
    }
    expect(play(true)).toBe(play(false))
  })
  it('a save from before it still opens, with its old agenda on the table', () => {
    const snap = structuredClone(base.exportSnapshot('t', NOW)) as Any
    delete snap.staffCalls
    delete snap.staffHolds
    const who = snap.staffMeetingScene.cast[0]
    const pid = (base as Any).userTeam.lines.forwards[0][0]
    snap.staffMeetingScene = {
      day: snap.staffMeetingScene.day, year: snap.staffMeetingScene.year, cast: snap.staffMeetingScene.cast, opening: [{ speakerId: who.id, text: 'Morning.' }],
      proposals: [{ id: 'sm0', speakerId: who.id, title: 'He has gone cold', intro: [{ speakerId: who.id, text: 'Two points in thirteen games.' }], defaultOptionId: 'keep', proposedOptionId: 'drop',
        options: [{ id: 'drop', label: 'Drop him', detail: 'Third line', action: { type: 'moveLine', playerId: pid, toLine: 2 } }, { id: 'keep', label: 'Leave it', detail: 'No change', action: { type: 'none' } }] }],
    }
    snap.staffMeetingMemory = { recentLines: ['x'], decisions: [{ year: 2026, day: 3, kind: 'coldTopSix', speaker: 'asstCoach', action: 'moveLine', backed: true, delegated: false, playerId: pid }], trackRecord: { asstCoach: { score: 2 } } }
    const c = Career.fromSnapshot(snap)
    expect(c.getStaffMeeting()!.proposals[0]!.ask).toBeUndefined()
    expect(c.submitStaffMeeting({ sm0: 'drop' }).applied.length).toBe(1)
    expect((c as Any).userTeam.lines.forwards[2]).toContain(pid)
    for (let k = 0; k < 10; k++) step(c)
  })
})

describe('the call coming back', () => {
  const zero: CallBase = { gp: 30, pts: 15, pm: 0, toi: 0, saves: 0, sa: 0, farmGp: 0, farmPts: 0, ovr: 60 }
  const call = (over: Partial<StaffCall>): StaffCall => ({
    id: 'c1', year: 2026, day: 40, kind: 'spot', axis: 'youth', aId: 'a', bId: 'b', name: 'Alex Holm', last: 'Holm', man: 'Kask', age: 21, spot: 'the second line', sided: 'for',
    club: { gp: 30, pts: 33 }, a: zero, b: zero, status: 'open',
    takes: [{ speakerId: 'hc', name: 'A Coach', title: 'Head Coach', stance: 'against', line: 'No.' }, { speakerId: 'agm', name: 'C Deputy', title: 'Assistant GM', stance: 'for', line: 'Yes.' }], ...over,
  })
  const since = (over: Partial<CallSince>): CallSince => ({ gp: 10, pts: 8, pm: 4, toi: 0, saves: 0, sa: 0, farmGp: 0, farmPts: 0, grew: 0, hurt: false, clubGp: 10, clubPts: 11, ...over })

  it('waits for ten games, then goes by what the man did', () => {
    expect(callRipe(call({}), since({ clubGp: 9 }), 20)).toBe(false)
    expect(callRipe(call({}), since({}), 20)).toBe(true)
    expect(callVerdict(call({}), since({}))).toBe('for')
    expect(callVerdict(call({}), since({ pts: 0, pm: -4 }))).toBe('against')
    // Kask kept the job and did nothing with it: the men who wanted Holm were right.
    expect(callVerdict(call({ sided: 'against' }), since({ pts: 0, pm: -4 }))).toBe('for')
  })
  it('names what was done, and counts towards the men who argued it', () => {
    const c = call({})
    Object.assign(c, settleCall(c, since({}), new Set()), { status: 'settled' })
    expect(c.text).toContain('Holm')
    expect(c.text).toContain('8 points in 10 games')
    expect(c.text).not.toMatch(/\{|undefined|NaN/)
    expect(callRecord([c], 'C Deputy')).toEqual({ right: 1, wrong: 0 })
    expect(callRecord([c], 'A Coach')).toEqual({ right: 0, wrong: 1 })
    expect([...callCallbacks([c], CAST, []).keys()]).toEqual(['agm'])
    expect(callCallbacks([c], CAST, ['a']).size).toBe(0)
  })
  it('a lean is read out only once there is a pattern', () => {
    const cs = [1, 2, 3, 4].map((n) => call({ id: `c${n}`, status: 'settled', favoured: n < 3 ? 'for' : 'mixed' }))
    expect(staffReads(cs.slice(0, 3), 'C Deputy')).toHaveLength(0)
    expect(staffReads(cs, 'C Deputy')[0]!.text).toBe('Goes with the younger man: 4 times out of 4. Right on 2 of the 2 that had an answer.')
    expect(staffReads([...cs.slice(0, 2), ...cs.slice(0, 2).map((c) => ({ ...c, takes: c.takes.map((t) => ({ ...t, stance: 'against' as const })) }))], 'C Deputy')).toHaveLength(0)
  })
  it('comes to the inbox, to the next meeting and onto his page, and survives a save', () => {
    let c = copy(base)
    for (const p of c.getStaffMeeting()!.proposals.filter((x) => x.ask)) c.answerStaffQuestion(p.id, 'against')
    c.submitStaffMeeting({})
    const calls = (): StaffCall[] => (c as Any).staffCalls
    for (let g = 0; g < 60 && !calls().some((x) => x.status === 'settled'); g++) {
      if (c.getStaffMeeting()) c.submitStaffMeeting({})
      step(c)
    }
    c = copy(c)
    const done = calls().find((x) => x.status === 'settled')!
    expect(done).toBeTruthy()
    expect(done.favoured).toBeTruthy()
    if (done.text) expect(c.getInbox().items.some((i) => /^Ten games on|^How the change/.test(i.headline))).toBe(true)
    const notes = [c.getTeamStaffView((c as Any).userTeamId)!.headCoach, c.getTeamStaffView((c as Any).userTeamId)!.assistantGM].map((r: Any) => r?.notes).filter(Boolean)
    expect(notes.length).toBeGreaterThan(0)
    expect(notes[0].calls[0].line.length).toBeGreaterThan(0)
  })
})
