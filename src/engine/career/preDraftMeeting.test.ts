/**
 * The pre-draft war room: what the room may claim, and what the GM's calls do
 * on draft day. A scout only pushes a kid he personally watched; a kid nobody
 * saw is called unseen; the plan the GM sets (or the head scout, if he skips)
 * is what the auto-pick reads.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from './career'
import {
  applyPreDraftChoices,
  buildPreDraftScene,
  delegatedPreDraftChoices,
  planOrder,
  PRE_DRAFT_POOLS,
  type PreDraftInput,
  type PreDraftProspect,
} from './preDraftMeeting'

const sp = (id: string, name: string, title: string) => ({ id, name, title })

function prospect(i: number, over: Partial<PreDraftProspect> = {}): PreDraftProspect {
  return {
    playerId: `p${i}`, name: `Kid Number${i}`, position: i % 3 === 0 ? 'D' : 'C', group: i % 3 === 0 ? 'D' : 'F', age: 18,
    club: 'London (OHL)', ourRank: i, consensusRank: i, seen: true, watchedBy: ['Al Area'],
    statLine: `${10 + i} goals, ${30 + i} points in 60 games`, role: 'a top-six forward', ...over,
  }
}

function input(over: Partial<PreDraftInput> = {}): PreDraftInput {
  return {
    draftYear: 2026, year: 2025, day: 200,
    headScout: sp('hs', 'Hank Head', 'Head Scout'),
    areaScouts: [{ ...sp('as0', 'Al Area', 'Ontario Scout'), region: 'Ontario' }],
    agm: sp('agm', 'Andy Agm', 'Assistant GM'),
    coach: sp('hc', 'Carl Coach', 'Head Coach'),
    picks: [{ overall: 3, round: 1 }, { overall: 40, round: 2 }],
    lottery: { from: 5, to: 3 },
    board: Array.from({ length: 12 }, (_, i) => prospect(i + 1)),
    depth: { F: 9, D: 2, G: 2 }, deficit: { F: 0, D: 3, G: 0 },
    coachLean: 'D',
    slotValues: Array.from({ length: 96 }, (_, i) => Math.max(1, 100 - i * 1.5)),
    ...over,
  }
}

describe('the pre-draft war room scene', () => {
  it('a late first-rounder locks kids he can reach, not the top of the class (Max, 2026-12-21)', () => {
    const board = Array.from({ length: 40 }, (_, i) => prospect(i + 1))
    const s = buildPreDraftScene(input({ picks: [{ overall: 28, round: 1 }, { overall: 60, round: 2 }], lottery: null, board }))
    const top = s.items.find((i) => i.title === 'The top of our board')!
    const lock = top.options.find((o) => o.id === 'lock')!.action as { type: 'lock'; ids: string[] }
    expect(lock.ids).toEqual(['p26', 'p27', 'p28'])
    // the head scout's default plan, if the GM skips the room, is the same reachable three
    const { plan } = applyPreDraftChoices(s, delegatedPreDraftChoices(s), true)
    expect(plan.locked).toEqual(['p26', 'p27', 'p28'])
    // and nobody the public has well ahead of 28th is argued for anywhere in the room
    for (const it of s.items) for (const o of it.options) {
      if (o.action.type === 'lock' || o.action.type === 'boost') for (const id of 'ids' in o.action ? o.action.ids : [(o.action as { id: string }).id]) {
        expect(Number(id.slice(1))).toBeGreaterThanOrEqual(26)
      }
    }
  })

  it('opens on our slots and the lottery, and lays out the top of the board as a lockable call', () => {
    const s = buildPreDraftScene(input())
    expect(s.opening[0]!.text).toMatch(/5th|3rd/)
    const top = s.items.find((i) => i.title === 'The top of our board')!
    expect(top.options.find((o) => o.id === 'lock')!.action).toEqual({ type: 'lock', ids: ['p1', 'p2', 'p3'] })
    expect(top.defaultOptionId).toBe('lock')
  })

  it('an area scout only pushes a kid he personally watched', () => {
    const board = Array.from({ length: 12 }, (_, i) => prospect(i + 1, { watchedBy: [], scoutTilt: { as0: 9 } }))
    board[6] = prospect(7, { watchedBy: ['Al Area'], scoutTilt: { as0: 6 } })
    const s = buildPreDraftScene(input({ board }))
    const pitches = s.items.filter((i) => i.speakerId === 'as0' && i.options.some((o) => o.action.type === 'boost'))
    expect(pitches).toHaveLength(1)
    expect(pitches[0]!.title).toContain('Kid Number7')
  })

  it('a top name nobody saw is flagged unseen, and the room says so instead of grading him', () => {
    const board = Array.from({ length: 12 }, (_, i) => prospect(i + 1))
    board[4] = prospect(5, { seen: false, watchedBy: [], consensusRank: 6 })
    delete board[4].role
    const s = buildPreDraftScene(input({ board }))
    expect(s.board.find((r) => r.playerId === 'p5')!.flag).toBe('unseen')
    const flag = s.items.find((i) => i.title.includes('never saw'))!
    expect(flag.options.find((o) => o.id === 'dnd')!.action).toEqual({ type: 'dnd', id: 'p5' })
    expect(flag.defaultOptionId).toBe('keep') // the staff never strikes a name for you
    expect(s.board.find((r) => r.playerId === 'p5')!.evidence).toContain('nobody of ours has seen him')
  })

  it('offers a need lean only when the system is really short somewhere', () => {
    const short = buildPreDraftScene(input())
    expect(short.items.find((i) => i.title === 'How we pick')!.options.map((o) => o.id)).toEqual(['bpa', 'need'])
    const even = buildPreDraftScene(input({ deficit: { F: 0, D: 0, G: 0 } }))
    expect(even.items.find((i) => i.title === 'How we pick')!.options.map((o) => o.id)).toEqual(['bpa'])
  })

  it('every rendered line is filled and free of banned tells', () => {
    for (let y = 0; y < 6; y++) {
      const s = buildPreDraftScene(input({ draftYear: 2026 + y, lottery: y % 2 ? null : { from: 5, to: 3 + y } }))
      const text = [s.opening[0]!.text, ...s.items.flatMap((i) => [...i.intro.map((l) => l.text), ...(i.replies ?? []).map((r) => r.text), ...(i.facts ?? [])])].join(' ')
      expect(text).not.toMatch(/\{[a-zA-Z]+\}|undefined|NaN/)
      expect(text).not.toMatch(/\b(?:delve|testament|showcase|pivotal|crucial|robust|it's worth noting)\b/i)
    }
    // Siblings at equal specificity: no state is served by a single line.
    for (const [name, pool] of Object.entries(PRE_DRAFT_POOLS)) {
      const bySpec = new Map<string, number>()
      for (const v of pool) {
        const k = JSON.stringify(v.conditions ?? {})
        bySpec.set(k, (bySpec.get(k) ?? 0) + 1)
      }
      for (const [k, n] of bySpec) expect(n, `${name} ${k}`).toBeGreaterThanOrEqual(2)
    }
  })
})

describe('the plan draft day reads', () => {
  it('delegating locks the staff top three, strikes nobody, best available', () => {
    const s = buildPreDraftScene(input())
    const { plan } = applyPreDraftChoices(s, delegatedPreDraftChoices(s), true)
    expect(plan.locked).toEqual(['p1', 'p2', 'p3'])
    expect(plan.dnd).toEqual([])
    expect(plan.plan).toBe('bpa')
    expect(plan.delegated).toBe(true)
  })

  it('locked names come first, a struck name never, a need lean breaks close calls', () => {
    const cands = [
      { id: 'a', boardRank: 1, group: 'F' as const },
      { id: 'b', boardRank: 2, group: 'D' as const },
      { id: 'c', boardRank: 3, group: 'F' as const },
      { id: 'd', boardRank: 4, group: 'D' as const },
    ]
    expect(planOrder(cands, { draftYear: 1, locked: ['c'], boosted: [], dnd: [], plan: 'bpa', delegated: false })[0]!.id).toBe('c')
    expect(planOrder(cands, { draftYear: 1, locked: [], boosted: [], dnd: ['a'], plan: 'bpa', delegated: false })[0]!.id).toBe('b')
    const lean = planOrder(cands, { draftYear: 1, locked: [], boosted: [], dnd: [], plan: 'need', needGroup: 'D', delegated: false })
    expect(lean.map((c) => c.id)).toEqual(['b', 'a', 'd', 'c'])
  })
})

describe('the war room in a real career', () => {
  it('convenes on awards night, holds no hard gate, and its locks drive the auto-pick', () => {
    const data = generateLeague({ seed: 4242 })
    const career = new Career(data, 4242, data.league.teams[1]!)
    const c = career as unknown as { enterOffseason: () => void; offseason: { summerBeat?: number } | null }
    c.enterOffseason()
    let view = career.getPreDraftMeeting()
    for (let i = 0; i < 10 && !view && career.getOffseason()?.stage === 'awards'; i++) {
      career.advanceOffseason()
      view = career.getPreDraftMeeting()
    }
    expect(view).not.toBeNull()
    expect(c.offseason?.summerBeat).toBe(3)
    expect(career.getDashboard().preDraftMeetingPending).toBe(true)
    // Lock the second name on the board at the top, then sim the draft.
    const top = view!.items.find((i) => i.title === 'The top of our board')!
    const r = career.submitPreDraftMeeting({ [top.id]: 'leadOnly' })
    expect(r.applied.length).toBeGreaterThan(0)
    expect(career.getDashboard().preDraftMeetingPending).toBeFalsy()
    // The man the lead locked: the top name he thinks will still be there, not always the first on the board.
    const lockedId = career.exportSnapshot('t', '2026-01-01T00:00:00Z').preDraftPlan!.locked[0]!
    career.advanceOffseason() // to the draft floor
    expect(career.draftPending()).toBe(true)
    career.autoDraft()
    const d = (career as unknown as { offseason: { draft: { selections: Array<{ teamId: string; playerId: string }> } } }).offseason.draft
    const mine = d.selections.filter((s) => s.teamId === (career.userTeamId as string)).map((s) => s.playerId as string)
    const takenBefore = d.selections.findIndex((s) => (s.playerId as string) === lockedId)
    const myFirst = d.selections.findIndex((s) => s.teamId === (career.userTeamId as string))
    // Either we took him with our first pick, or someone took him before we were up.
    if (takenBefore === -1 || takenBefore >= myFirst) expect(mine[0]).toBe(lockedId)
  }, 120_000)

  it('does not claim a lottery pick we traded, and nobody has fallen to us before we are up', () => {
    const data = generateLeague({ seed: 4242 })
    const career = new Career(data, 4242, data.league.teams[1]!)
    const c = career as any
    c.enterOffseason()
    for (let i = 0; i < 10 && !career.getPreDraftMeeting() && career.getOffseason()?.stage === 'awards'; i++) career.advanceOffseason()
    const us = c.userTeamId as string
    const other = data.league.teams.find((id) => (id as string) !== us)!
    // We sat 13th in the draw and stayed there.
    const ids = Array.from({ length: 16 }, (_, i) => (i === 12 ? us : `x${i}`))
    c.lastLottery = { ...c.lastLottery, seedTeamIds: ids, orderTeamIds: ids, pool: [{ teamId: us }] }
    const draft = c.offseason.draft
    draft.order[12] = { ...draft.order[12], ownerTeamId: us }
    expect(c.preDraftInputNow().lottery).toEqual({ from: 13, to: 13 })
    draft.order[12] = { ...draft.order[12], ownerTeamId: other }
    expect(c.preDraftInputNow().lottery).toBeNull()

    // On the floor, with the first pick somebody else's, the plan speaks of names, not of men who fell.
    draft.order[0] = { ...draft.order[0], ownerTeamId: other }
    for (let i = 0; i < 4 && !career.draftPending(); i++) career.advanceOffseason()
    expect(career.draftPending()).toBe(true)
    expect(career.getDraft()!.planLine?.text ?? '').not.toMatch(/has fallen to us/)
  }, 120_000)

  it('a kid keeps his number on both lists as the names ahead of him are called', () => {
    const data = generateFictionalWorld({ seed: 2029 })
    const career = new Career(data, 2029, data.league.teams[4]!)
    const c = career as any
    c.enterOffseason()
    for (let i = 0; i < 12 && !career.draftPending(); i++) career.advanceOffseason()
    expect(career.draftPending()).toBe(true)
    const row = (id: string): number[] => {
      const r = career.getDraftRankings().scoutBoard.find((x) => x.playerId === id)!
      return [r.rank, r.consensusRank]
    }
    const last = career.getDraftRankings().scoutBoard.slice(-1)[0]!.playerId
    const before = row(last)
    for (let i = 0; i < 12; i++) {
      const d = c.offseason.draft
      const left = c.remainingProspects().filter((p: any) => p.playerId !== last)
      c.makeSelection(left[0].playerId)
      expect(d.selections.length).toBe(i + 1)
    }
    expect(row(last)).toEqual(before)
  }, 300_000)

  it('walking past the room lets the head scout run it', () => {
    const data = generateLeague({ seed: 4243 })
    const career = new Career(data, 4243, data.league.teams[1]!)
    ;(career as unknown as { enterOffseason: () => void }).enterOffseason()
    for (let i = 0; i < 12 && career.getOffseason()?.stage === 'awards'; i++) career.advanceOffseason()
    expect(career.draftPending()).toBe(true)
    expect(career.getPreDraftMeeting()).toBeNull()
    const snap = career.exportSnapshot('t', '2026-01-01T00:00:00Z')
    expect(snap.preDraftPlan?.delegated).toBe(true)
    // And the plan survives a save/load.
    const back = Career.fromSnapshot(snap)
    expect(back.exportSnapshot('t', '2026-01-01T00:00:00Z').preDraftPlan?.locked.length).toBeGreaterThan(0)
  }, 120_000)
})

describe('the war room makes the call', () => {
  it('lays out real pick swaps the trade builder can load', () => {
    const order = Array.from({ length: 48 }, (_, i) => ({ overall: i + 1, round: i < 16 ? 1 : i < 32 ? 2 : 3, teamId: i === 7 || i === 39 ? 'me' : `t${i % 16}`, abbr: `T${i % 16}`, pickId: `2026-r${i < 16 ? 1 : i < 32 ? 2 : 3}-t${i}` }))
    const board = Array.from({ length: 12 }, (_, i) => prospect(i + 1))
    board[0] = prospect(1, { consensusRank: 3 })
    const s = buildPreDraftScene(input({
      board, userTeamId: 'me', order,
      picks: [{ overall: 8, round: 1, pickId: '2026-r1-t7' }, { overall: 40, round: 3, pickId: '2026-r3-t39' }],
    }))
    const up = s.moves!.find((m) => m.kind === 'up')!
    expect(up.teamId).toBe('t0') // the 2nd-ranked kid, at 1st: our 40th covers it
    expect(up.givePicks).toEqual(['2026-r1-t7', '2026-r3-t39'])
    expect(up.receivePicks).toEqual(['2026-r1-t0'])
    const down = s.moves!.find((m) => m.kind === 'down')!
    expect(down.givePicks).toEqual(['2026-r1-t7'])
    expect(down.receivePicks[0]).toBe('2026-r1-t13')
    expect(down.teamId).not.toBe('me')
  })
})

describe('the trade-up the AGM pitches (Max, 2026-12-21)', () => {
  it('is the best kid out of reach that our other picks can pay for, not the top of the class', () => {
    const s = buildPreDraftScene(input({
      picks: [{ overall: 28, round: 1 }, { overall: 45, round: 2 }], lottery: null,
      board: Array.from({ length: 45 }, (_, i) => prospect(i + 1)),
    }))
    const facts = s.items.find((i) => i.title === 'If we move')!.facts!.join(' ')
    // linear chart: our 45th covers a jump from 28th up to 3rd, so the pitch is the 4th-ranked kid, at 3rd
    expect(facts).toContain('Up to 3rd for Number4')
    expect(facts).toContain('covers it')
  })
  it('with no pick to spend, it says what the cheapest jump would take', () => {
    const s = buildPreDraftScene(input({
      picks: [{ overall: 50, round: 2 }], lottery: null,
      board: Array.from({ length: 60 }, (_, i) => prospect(i + 1)),
    }))
    const facts = s.items.find((i) => i.title === 'If we move')!.facts!.join(' ')
    expect(facts).toContain('Up to 47th for Number48')
  })
})

describe('sleepers (Max, 2026-12-21)', () => {
  it('names kids our board rates well above the public, with the later pick that should still get them', () => {
    const board = Array.from({ length: 20 }, (_, i) => prospect(i + 1))
    board.push(prospect(21, { ourRank: 21, consensusRank: 60 }), prospect(22, { ourRank: 22, consensusRank: 30 }), prospect(23, { ourRank: 23, consensusRank: 70, seen: false, watchedBy: [] }))
    const s = buildPreDraftScene(input({ picks: [{ overall: 10, round: 1 }, { overall: 42, round: 2 }], lottery: null, board }))
    const item = s.items.find((i) => i.title.startsWith('A sleeper') || i.title === 'Sleepers')!
    expect(item).toBeDefined()
    // only p21: p22 is gone before our 42nd, p23 nobody of ours has seen
    expect(item.title).toBe('A sleeper: Kid Number21')
    expect(item.facts!.join(' ')).toContain('the public 60th, our board 21st')
    expect(item.facts!.join(' ')).toContain('our 42nd should still get him')
    expect(item.options.find((o) => o.id === 'slp:p21')!.action).toEqual({ type: 'boost', id: 'p21' })
    expect(item.defaultOptionId).toBe('hold')
  })
  it('stays quiet with no later pick to take one at', () => {
    const board = Array.from({ length: 20 }, (_, i) => prospect(i + 1))
    board.push(prospect(21, { ourRank: 21, consensusRank: 60 }))
    const s = buildPreDraftScene(input({ picks: [{ overall: 10, round: 1 }], lottery: null, board }))
    expect(s.items.some((i) => i.title.startsWith('A sleeper') || i.title === 'Sleepers')).toBe(false)
  })
})

describe('the top of our board stays in view (Max, 2026-12-21)', () => {
  it('shows our best names marked gone, but locks only kids we can reach', () => {
    const board = Array.from({ length: 45 }, (_, i) => prospect(i + 1))
    const s = buildPreDraftScene(input({ picks: [{ overall: 28, round: 1 }, { overall: 60, round: 2 }], lottery: null, board }))
    const gone = s.board.filter((r) => r.availability === 'gone').map((r) => r.playerId)
    // Our top 10 (here also the public's top 10) stay in view, marked gone (QA seed 61222, 2026-12-22: 4-22 vanished).
    expect(gone).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'])
    expect(s.board[0]!.playerId).toBe('p1')
    const lock = s.items.flatMap((i) => i.options).find((o) => o.action.type === 'lock')!.action as { type: 'lock'; ids: string[] }
    expect(lock.ids.some((id) => gone.includes(id))).toBe(false)
  })
})

describe('loading a save made while the war room sat (Max, 2026-12-21)', () => {
  it('rebuilds the waiting room from today\'s board, so an old save gets the fixes', () => {
    const data = generateLeague({ seed: 4242 })
    const career = new Career(data, 4242, data.league.teams[1]!)
    const c = career as unknown as { enterOffseason: () => void }
    c.enterOffseason()
    for (let i = 0; i < 10 && !career.getPreDraftMeeting() && career.getOffseason()?.stage === 'awards'; i++) career.advanceOffseason()
    const live = career.getPreDraftMeeting()!
    expect(live).not.toBeNull()
    const snap = career.exportSnapshot('war room', '2026-12-21T00:00:00.000Z')
    // a room saved by an older build: stale board, stale agenda
    const stale = snap.preDraftScene as { board: unknown[]; items: unknown[] }
    stale.board = stale.board.slice(0, 1)
    stale.items = []
    const back = Career.fromSnapshot(JSON.parse(JSON.stringify(snap)))
    const view = back.getPreDraftMeeting()!
    expect(view.board.length).toBe(live.board.length)
    expect(view.items.length).toBe(live.items.length)
    expect(back.getDashboard().preDraftMeetingPending).toBe(true)
  })
})

describe("a scout's record in the war room (scout credit, scoutFinds.ts)", () => {
  const pitchBoard = (): PreDraftProspect[] => {
    const board = Array.from({ length: 12 }, (_, i) => prospect(i + 1, { watchedBy: [] }))
    board[6] = prospect(7, { watchedBy: ['Al Area'], scoutTilt: { as0: 6 } })
    return board
  }
  it('throws his judged find back while he pitches, and puts the record in the facts', () => {
    const s = buildPreDraftScene(input({
      board: pitchBoard(),
      records: { as0: { line: '3 finds, 1 miss in 4 drafts. 2 still too early.', hit: { other: 'Jonas Danford', how: 'found', round: 5, stat: '212 games in the league' } } },
    }))
    const pitch = s.items.find((i) => i.speakerId === 'as0' && i.title.includes('Kid Number7'))!
    expect(pitch.intro).toHaveLength(2)
    expect(pitch.intro[1]!.text).toMatch(/Danford/)
    expect(pitch.intro[1]!.text).not.toMatch(/\{|undefined/)
    expect(pitch.facts).toContain("Area's record: 3 finds, 1 miss in 4 drafts")
    expect(s.argued).toContainEqual({ playerId: 'p7', speakerId: 'as0', side: 'for' })
  })
  it('with only a miss on file, the head scout throws it back at him', () => {
    const s = buildPreDraftScene(input({
      board: pitchBoard(),
      records: { as0: { line: '0 finds, 1 miss in 2 drafts.', miss: { other: 'Ari Kask', stat: 'never played a game in the league' } } },
    }))
    const pitch = s.items.find((i) => i.speakerId === 'as0' && i.title.includes('Kid Number7'))!
    const back = pitch.replies!.find((r) => /Kask/.test(r.text))!
    expect(back.speakerId).toBe('hs')
    expect(back.text).toMatch(/He never played a game in the league\./)
  })
  it('says nothing of a record the save does not hold', () => {
    const s = buildPreDraftScene(input({ board: pitchBoard() }))
    const pitch = s.items.find((i) => i.speakerId === 'as0' && i.title.includes('Kid Number7'))!
    expect(pitch.intro).toHaveLength(1)
    expect(pitch.facts!.some((f) => /record/.test(f))).toBe(false)
  })
})

describe('a kid ranked off old reports (4d)', () => {
  const said = (board: PreDraftProspect[]): string => JSON.stringify(buildPreDraftScene(input({ board })))
  it('is never called unseen when there are reports on him', () => {
    const board = Array.from({ length: 12 }, (_, i) => prospect(i + 1, { watchedBy: [] }))
    const text = said(board)
    expect(text).not.toMatch(/of ours has seen him/)
    expect(text).toContain('none from a scout we have now')
  })
  it('still is when there are none', () => {
    const board = Array.from({ length: 12 }, (_, i) => prospect(i + 1, { watchedBy: [], seen: false }))
    expect(said(board)).toMatch(/of ours has seen him/)
  })
  it('the best-player line says who he expects, never who is there "today"', () => {
    for (const v of PRE_DRAFT_POOLS.LINE_BPA ?? []) expect(v.text).not.toMatch(/today|right now/i)
  })
})
