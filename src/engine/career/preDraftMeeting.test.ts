/**
 * The pre-draft war room: what the room may claim, and what the GM's calls do
 * on draft day. A scout only pushes a kid he personally watched; a kid nobody
 * saw is called unseen; the plan the GM sets (or the head scout, if he skips)
 * is what the auto-pick reads.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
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
    picks: [{ overall: 8, round: 1 }, { overall: 40, round: 2 }],
    lottery: { from: 10, to: 8 },
    board: Array.from({ length: 12 }, (_, i) => prospect(i + 1)),
    depth: { F: 9, D: 2, G: 2 }, deficit: { F: 0, D: 3, G: 0 },
    coachLean: 'D',
    slotValues: Array.from({ length: 96 }, (_, i) => Math.max(1, 100 - i * 1.5)),
    ...over,
  }
}

describe('the pre-draft war room scene', () => {
  it('opens on our slots and the lottery, and lays out the top of the board as a lockable call', () => {
    const s = buildPreDraftScene(input())
    expect(s.opening[0]!.text).toMatch(/10th|8th/)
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
    board[4] = prospect(5, { seen: false, watchedBy: [], consensusRank: 9 })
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
    const lockedId = view!.board[0]!.playerId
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
    expect(up.teamId).toBe('t1')
    expect(up.givePicks).toEqual(['2026-r1-t7', '2026-r3-t39'])
    expect(up.receivePicks).toEqual(['2026-r1-t1'])
    const down = s.moves!.find((m) => m.kind === 'down')!
    expect(down.givePicks).toEqual(['2026-r1-t7'])
    expect(down.receivePicks[0]).toBe('2026-r1-t13')
    expect(down.teamId).not.toBe('me')
  })
})
