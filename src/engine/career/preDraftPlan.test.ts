/**
 * The draft plan, pick by pick (docs/DRAFT-PLAN-DESIGN.md): the war room's card names who the scouts want at
 * every pick we hold, and draft day runs exactly that plan.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import {
  applyPreDraftChoices,
  buildPreDraftScene,
  classListOf,
  delegatedPreDraftChoices,
  type PreDraftInput,
  type PreDraftProspect,
} from './preDraftMeeting'

const sp = (id: string, name: string, title: string) => ({ id, name, title })

function prospect(i: number, over: Partial<PreDraftProspect> = {}): PreDraftProspect {
  return {
    playerId: `p${i}`, name: `Kid Number${i}`, position: i % 3 === 0 ? 'D' : 'C', group: i % 3 === 0 ? 'D' : 'F', age: 18,
    club: 'London (OHL)', ourRank: i, consensusRank: i, seen: true, watchedBy: ['Al Area'],
    statLine: `${10 + (i % 20)} goals, ${30 + (i % 20)} points in 60 games`, role: 'a top-six forward', ...over,
  }
}

function input(over: Partial<PreDraftInput> = {}): PreDraftInput {
  return {
    draftYear: 2029, year: 2028, day: 200,
    headScout: sp('hs', 'Hank Head', 'Head Scout'),
    areaScouts: [{ ...sp('as0', 'Al Area', 'Ontario Scout'), region: 'Ontario' }],
    agm: sp('agm', 'Andy Agm', 'Assistant GM'),
    coach: sp('hc', 'Carl Coach', 'Head Coach'),
    picks: [{ overall: 54, round: 2 }, { overall: 118, round: 4 }, { overall: 127, round: 4 }, { overall: 182, round: 6 }],
    lottery: null,
    board: Array.from({ length: 220 }, (_, i) => prospect(i + 1)),
    depth: { F: 9, D: 6, G: 2 }, deficit: { F: 0, D: 0, G: 0 },
    coachLean: 'F',
    slotValues: Array.from({ length: 96 }, (_, i) => Math.max(1, 100 - i)),
    ...over,
  }
}

const text = (s: ReturnType<typeof buildPreDraftScene>): string =>
  [s.pickPlan!.headline, ...s.pickPlan!.lines.map((l) => l.text), s.pickPlan!.tradeUp?.text ?? '', s.pickPlan!.flagLine?.text ?? '', s.pickPlan!.needLine?.text ?? ''].join(' ')

describe('the plan card, pick by pick', () => {
  it('a 54th pick with three later ones: one line each, names there at the pick, nobody named twice', () => {
    const s = buildPreDraftScene(input())
    const lines = s.pickPlan!.lines
    expect(lines.map((l) => l.overall)).toEqual([54, 118, 127, 182])
    expect(lines[0]!.kind).toBe('target')
    expect(lines[0]!.targets).toEqual(['p52', 'p53', 'p54']) // the public has 52nd+ there at 54th
    // round 4 on: best player left on our list, still listing the top three (Max's open call, default yes)
    expect(lines.slice(1).every((l) => l.kind === 'bpa')).toBe(true)
    expect(lines[1]!.targets).toEqual(['p116', 'p117', 'p118'])
    const all = lines.flatMap((l) => l.targets)
    expect(new Set(all).size).toBe(all.length)
    expect(lines[0]!.text).toMatch(/Number52/)
    expect(text(s)).not.toMatch(/\{[a-zA-Z]+\}|undefined|NaN/)
  })

  it('no first-rounder and a single pick both get a card', () => {
    const one = buildPreDraftScene(input({ picks: [{ overall: 40, round: 2 }] }))
    expect(one.pickPlan!.lines).toHaveLength(1)
    expect(one.pickPlan!.lines[0]!.targets).toEqual(['p38', 'p39', 'p40'])
    const none = buildPreDraftScene(input({ picks: [] }))
    expect(none.pickPlan!.lines).toHaveLength(0)
    expect(none.pickPlan!.headline.length).toBeGreaterThan(0)
  })

  it('a sleeper is named on the latest pick that still gets him, instead of the top three', () => {
    const board = Array.from({ length: 220 }, (_, i) => prospect(i + 1))
    // our 60th, the public's 170th: there at 127th, so the 127th line waits for him
    board[59] = prospect(60, { consensusRank: 170 })
    const s = buildPreDraftScene(input({ board }))
    const lines = s.pickPlan!.lines
    const at = lines.find((l) => l.kind === 'sleeper')!
    expect(at.overall).toBe(127)
    expect(at.targets[0]).toBe('p60')
    expect(at.text).toMatch(/Number60/)
    expect(lines.filter((l) => l.targets.includes('p60'))).toHaveLength(1)
  })

  it('the trade-up line shows only when our picks pay for it', () => {
    const paid = buildPreDraftScene(input({ picks: [{ overall: 28, round: 1 }, { overall: 45, round: 2 }], board: Array.from({ length: 80 }, (_, i) => prospect(i + 1)) }))
    expect(paid.pickPlan!.tradeUp?.name).toMatch(/^Kid Number\d+$/)
    expect(paid.pickPlan!.tradeUp!.text).toMatch(/28th and the 45th/)
    const broke = buildPreDraftScene(input({ picks: [{ overall: 50, round: 2 }], board: Array.from({ length: 80 }, (_, i) => prospect(i + 1)) }))
    expect(broke.pickPlan!.tradeUp).toBeUndefined()
  })

  it('a red flag line only for a named target, and a need line only when the system is short', () => {
    const board = Array.from({ length: 220 }, (_, i) => prospect(i + 1))
    board[51] = prospect(52, { interview: 'concerning' })
    const s = buildPreDraftScene(input({ board, deficit: { F: 0, D: 0, G: 2 } }))
    expect(s.pickPlan!.flagLine?.playerId).toBe('p52')
    expect(s.pickPlan!.needLine).toBeUndefined() // no goalie on the board to lean to
    const goalies = Array.from({ length: 220 }, (_, i) => prospect(i + 1, i === 119 ? { group: 'G', position: 'G' } : {}))
    const n = buildPreDraftScene(input({ board: goalies, deficit: { F: 0, D: 0, G: 2 }, picks: [{ overall: 54, round: 2 }, { overall: 118, round: 3 }] }))
    expect(n.pickPlan!.needLine?.overall).toBe(118)
    expect(n.pickPlan!.lines[1]!.targets[0]).toBe('p120')
    expect(buildPreDraftScene(input()).pickPlan!.needLine).toBeUndefined()
  })

  it('going with the plan stores exactly the card; Adjust re-cuts the lines', () => {
    const s = buildPreDraftScene(input())
    const go = applyPreDraftChoices(s, delegatedPreDraftChoices(s), false).plan
    expect(go.byPick!.map((l) => l.targets)).toEqual(s.pickPlan!.lines.map((l) => l.targets))
    const adj = applyPreDraftChoices(s, { ...delegatedPreDraftChoices(s), 'pick:54': 'p55', 'strike:p52': '1', 'pick:118': 'p116' }, false)
    expect(adj.plan.dnd).toContain('p52')
    expect(adj.plan.byPick![0]!.targets[0]).toBe('p55')
    expect(adj.plan.byPick![0]!.targets).not.toContain('p52')
    expect(adj.plan.byPick![1]!.bpa).toBe(false)
    expect(adj.plan.byPick![1]!.targets[0]).toBe('p116')
    expect(adj.receipts.join(' ')).toMatch(/54th: Number55/)
  })

  it('the draft-year list puts the GM\'s names first, by the pick each should be there at', () => {
    const s = buildPreDraftScene(input({ gmList: ['p130', 'p10'] }))
    const cl = classListOf({ draftYear: 2029, kids: s.pickPlan!.kids, picks: s.picks!, lines: s.pickPlan!.lines, mineUnranked: [{ playerId: 'x1', name: 'Unseen Kid', position: 'C', consensusRank: 300 }] })
    expect(cl.gone.map((k) => k.playerId)).toEqual(['p10']) // the public has him 10th: gone before our 54th
    const last = cl.groups.find((g) => g.overall === 182)!
    expect(last.kids[0]!.playerId).toBe('x1')
    expect(last.kids[0]!.unseen).toBe(true)
    const at127 = cl.groups.find((g) => g.overall === 127)!
    expect(at127.kids[0]!.playerId).toBe('p130')
    expect(at127.kids[0]!.source).toBe('yours')
    expect(cl.suggestions.length).toBeGreaterThan(0)
    expect(cl.suggestions[0]!.by).toBe('Al Area')
  })
})

describe('draft day runs the card', () => {
  it('the auto-pick takes the first name on the line still there', () => {
    const data = generateLeague({ seed: 5151 })
    const career = new Career(data, 5151, data.league.teams[2]!)
    ;(career as unknown as { enterOffseason: () => void }).enterOffseason()
    let view = career.getPreDraftMeeting()
    for (let i = 0; i < 10 && !view && career.getOffseason()?.stage === 'awards'; i++) {
      career.advanceOffseason()
      view = career.getPreDraftMeeting()
    }
    expect(view?.pickPlan?.lines.length).toBeGreaterThan(0)
    expect(view!.classList).toBeDefined()
    const first = view!.pickPlan!.lines[0]!
    // Put the line's third name first, as Adjust would.
    const pickId = first.options[2] ?? first.targets[0]!
    career.submitPreDraftMeeting({ [`pick:${first.overall}`]: pickId })
    career.advanceOffseason()
    expect(career.draftPending()).toBe(true)
    const dv = career.getDraft()!
    career.autoDraft()
    const d = (career as unknown as { offseason: { draft: { selections: Array<{ teamId: string; playerId: string }> } } }).offseason.draft
    const at = d.selections[first.overall - 1]!
    expect(at.teamId).toBe(career.userTeamId as string)
    const before = new Set(d.selections.slice(0, first.overall - 1).map((x) => x.playerId as string))
    const expected = [pickId, ...first.targets.filter((t) => t !== pickId)].find((id) => !before.has(id))
    if (expected) expect(at.playerId as string).toBe(expected)
    expect(dv.prospects.some((p) => p.atOurPick !== undefined)).toBe(true)
  }, 180_000)
})
