/**
 * The lottery is told to the GM by the lottery (Max, 2026-12-27: "i got a
 * message about who won the draft lottery before i even started the draft
 * lottery event", and "the team that won had traded away their pick to me so
 * it should be me"). Awards night keeps its winners to itself the same way.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { lotteryNews } from '@engine/league/tentpoles'
import { asTeamId } from '@domain'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
function toSummer(seed: number, teamIdx: number): { career: Career; c: any } {
  const data = generateLeague({ seed })
  const career = new Career(data, seed, data.league.teams[teamIdx]!)
  const c = career as any
  c.trainingCamp = null
  c.boardMeetingYear = null
  for (let i = 0; i < 900 && career.getDashboard().phase !== 'offseason'; i++) career.step()
  return { career, c }
}
const draftMail = (c: any, year: number): string[] => c.news.filter((n: any) => n.category === 'draft' && new RegExp(`lottery|${year}.*(first pick|pick)|We pick|own the pick`).test(`${n.headline} ${n.body}`)).map((n: any) => n.headline)

describe('the lottery holds its result', () => {
  const { career, c } = toSummer(7301, 5)
  const before = new Set(c.news.map((n: any) => n.id))
  career.step()
  const drawn = JSON.stringify(career.exportSnapshot('t', new Date(0).toISOString()))
  const fork = (): any => Career.fromSnapshot(JSON.parse(drawn))
  const year = c.lastLottery.year as number

  it('nothing in the game names the order before the show', () => {
    const k = fork()
    expect(career.getDraftLottery()!.unseen).toBe(true)
    const fresh = c.news.filter((n: any) => !before.has(n.id))
    expect(fresh.filter((n: any) => /lottery (?:draw|from)|draft lottery|pick swap|move up/i.test(`${n.headline} ${n.body}`))).toEqual([])
    for (const x of [c, k]) {
      expect(x.getTentpoles().lottery).toBeNull()
      expect(x.getDraft()).toBeNull()
      expect(x.picks.filter((p: any) => p.year === year && p.overall !== undefined)).toEqual([])
      expect(x.userFirstDraftSlot()).toBeNull()
      expect(x.ourComingPicks().every((p: any) => p.about)).toBe(true)
    }
  })

  it('watching it sends the news and sets the slots; pressing past it does the same', () => {
    const watched = fork()
    watched.revealLottery()
    expect(watched.revealLottery()).toBe(false)
    const pressed = fork()
    pressed.step()
    for (const x of [watched, pressed]) {
      expect(x.getDraftLottery().unseen).toBeUndefined()
      expect(draftMail(x, year).length).toBeGreaterThan(0)
      expect(x.getTentpoles().lottery).not.toBeNull()
      expect(x.getDraft()).not.toBeNull()
      expect(x.picks.some((p: any) => p.year === year && p.overall === 1)).toBe(true)
    }
    watched.step()
    const order = (x: any): string[] => x.offseason.draft.order.map((p: any) => `${p.originalTeamId}>${p.ownerTeamId}`)
    expect(order(watched)).toEqual(order(pressed))
    const mail = watched.news.find((n: any) => /lottery/.test(n.headline))
    expect(mail.dateISO).toBe(pressed.news.find((n: any) => n.headline === mail.headline).dateISO)
  })

  it('an old save with a pick twice in the order closes up on loading, with the GM\'s plan for it', () => {
    const k = fork()
    k.revealLottery()
    const uid = k.userTeamId as string
    const same = (p: any, q: any): boolean => p.year === q.year && p.round === q.round && p.originalTeamId === q.originalTeamId
    const order = k.offseason.draft.order
    const names = order.map((p: any) => `${p.round}|${p.originalTeamId}`)
    const paid = order.find((p: any, i: number) => i > 0 && p.originalTeamId !== uid)
    const at = order.indexOf(paid)
    paid.ownerTeamId = uid
    k.picks.find((p: any) => same(p, paid)).ownerTeamId = uid
    order.splice(at + 1, 0, { ...paid })
    k.picks.unshift({ ...paid, ownerTeamId: paid.originalTeamId })
    k.preDraftPlan = { draftYear: year, locked: [], boosted: [], dnd: [], plan: 'bpa', delegated: false,
      byPick: [{ overall: at + 1, targets: ['a'], bpa: false }, { overall: at + 2, targets: ['b'], bpa: false }, { overall: at + 9, targets: ['c'], bpa: true }] }
    const loaded = Career.fromSnapshot(JSON.parse(JSON.stringify(k.exportSnapshot('t', new Date(0).toISOString())))) as any
    const now = loaded.offseason.draft.order
    expect(now.map((p: any) => `${p.round}|${p.originalTeamId}`)).toEqual(names)
    expect(now.every((p: any, i: number) => p.overall === i + 1)).toBe(true)
    expect(now[at].ownerTeamId).toBe(uid)
    expect(loaded.picks.filter((p: any) => same(p, paid)).map((p: any) => p.ownerTeamId)).toEqual([uid])
    expect(loaded.preDraftPlan.byPick).toEqual([{ overall: at + 1, targets: ['a', 'b'], bpa: false }, { overall: at + 8, targets: ['c'], bpa: true }])
  })

  it('the winning pick is the club\'s that owns it', () => {
    const k = fork()
    const uid = k.userTeamId as string
    const l = k.lastLottery
    const first = l.orderTeamIds[0] as string
    const other = l.orderTeamIds.find((id: string) => id !== first && id !== uid) as string
    const holder = first === uid ? other : uid
    for (const p of [...k.picks, ...k.offseason.draft.order]) if (p.year === year && p.round === 1 && p.originalTeamId === first) p.ownerTeamId = asTeamId(holder)
    const view = k.getDraftLottery()
    expect(view.order[0].owner.teamId).toBe(holder)
    k.revealLottery()
    const name = (id: string): string => k.data.teams.get(id).name
    const told = k.news.filter((n: any) => /lottery/.test(`${n.headline} ${n.body}`) || /We pick|own the pick/.test(n.headline))
    expect(told.some((n: any) => n.headline.includes(name(holder)) || n.headline === 'We pick first overall')).toBe(true)
    expect(told.some((n: any) => new RegExp(`${name(first)} (keep|win)`).test(n.headline))).toBe(false)
    expect(k.getTentpoles().lottery.ownerAbbrs[0]).toBe(k.data.teams.get(holder).abbreviation)
    if (holder === uid) expect(k.news.find((n: any) => n.headline === 'We pick first overall').body).toContain(name(first))
  })

  it('awards night: no screen names a trophy winner before it', () => {
    const k = fork()
    const voted = k.recordsState.awards.filter((a: any) => a.year === k.year && a.award === 'Most Valuable Player')
    expect(voted).toHaveLength(1)
    const trophies = (x: any): any[] => x.getHistory().awards.filter((a: any) => a.year === k.year && a.award !== 'Stanley Cup' && !a.scope)
    expect(k.getOffseason().awards).toBeNull()
    expect(trophies(k)).toEqual([])
    k.step(); expect(k.getOffseason().awards).toBeNull()
    k.step()
    expect(k.getOffseason().awards.length).toBeGreaterThan(0)
    expect(trophies(k).length).toBeGreaterThan(0)
  })
})

describe('lottery news', () => {
  const ids = ['A', 'B', 'C', 'D'].map(asTeamId)
  const nameOf = (id: any): string => ({ A: 'Arbor Kings', B: 'Bay Hawks', C: 'Cove', D: 'Dune' } as Record<string, string>)[id as string]!
  const base = { year: 2031, seedTeamIds: ids, orderTeamIds: [ids[2]!, ids[0]!, ids[1]!, ids[3]!], draws: [{ teamId: 'C', seed: 3, pick: 1 }, { teamId: 'A', seed: 1, pick: 2 }], drawOdds: [40, 30, 20, 10], nameOf }
  it('names the owner of a traded pick and leaves a kept one as it was', () => {
    expect(lotteryNews(base)[0]!.headline).toBe('Cove win the 2031 draft lottery from the 3rd-worst record')
    const t = lotteryNews({ ...base, ownerOf: (id) => (id === ids[2] ? ids[3] : id) })[0]!
    expect(t.headline).toBe("Dune win the 2031 draft lottery with Cove's pick")
    expect(t.body).toBe("Cove's ball came out first, off the 3rd-worst record and 20% of the draw: Dune own the pick and choose 1st. Arbor Kings' ball won the second draw: they pick 2nd.")
    expect(t.teamId).toBe('D')
  })
})
