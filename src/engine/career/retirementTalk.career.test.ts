/** Our own man tells us first (Max, 2026-12-27): nobody else hears it until we have answered, or the draft opens. */
import { beforeAll, describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
let base = ''
let vet = ''
beforeAll(() => {
  const data = generateLeague({ seed: 7306 })
  const career = new Career(data, 7306, data.league.teams[8]!)
  const c = career as any
  c.trainingCamp = null
  c.boardMeetingYear = null
  for (let i = 0; i < 900 && career.getDashboard().phase !== 'offseason'; i++) career.step()
  // One of ours who is certain to stop: 47, on his last contract year.
  const p = c.userTeam.roster.map((id: any) => c.resolve(id)).filter((x: any) => x.position !== 'G').sort((a: any, b: any) => b.age - a.age)[0]
  p.age = 47
  p.contract.yearsRemaining = 1
  p.stats = [0, 1, 2, 3, 4].map((n) => ({ ...(p.stats[0] ?? {}), season: c.year - 5 + n, teamId: c.userTeamId, gamesPlayed: 80, shutouts: 0,
    ev: { goals: 10, assists: 15 }, pp: { goals: 2, assists: 3 }, pk: { goals: 0, assists: 0 } }))
  vet = p.id
  base = JSON.stringify(career.exportSnapshot('t', new Date(0).toISOString()))
}, 900_000)

const summer = (): any => { const k = Career.fromSnapshot(JSON.parse(base)) as any; k.step(); return k }
const talk = (k: any): any => k.interactions.find((i: any) => i.kind === 'retiring' && i.playerId === vet)
const told = (k: any): boolean => [...k.news, ...(k.stagedNews ?? []).map((s: any) => s.item ?? s)].some((n: any) => n.playerId === vet && /retire|career|skates|hang|that's it for/i.test(`${n.headline} ${n.body}`))
const toDraft = (k: any): void => { for (let i = 0; i < 6 && k.offseason.stage === 'awards'; i++) k.advanceOffseason() }

describe('a retiring player tells the GM first', () => {
  it('he is still ours, on no list, and cannot be traded while he waits', () => {
    const k = summer()
    const t = talk(k)
    expect(t?.status).toBe('open')
    expect(t.options.map((o: any) => o.id)).toEqual(expect.arrayContaining(['thank', 'stay', 'job:assistantCoach']))
    expect(k.userTeam.roster).toContain(vet)
    expect(told(k)).toBe(false)
    // (and no mail wonders about the ice time of a man who has said he is done)
    const old = new Set(JSON.parse(base).news.map((n: any) => n.id))
    expect(k.news.filter((n: any) => !old.has(n.id) && n.playerId === vet).map((n: any) => n.headline)).toEqual([])
    expect(k.orgExpiring()).not.toContain(vet)
    expect(k.stalePieceIn({ partnerTeamId: k.data.league.teams[0], givePlayerIds: [vet], receivePlayerIds: [], givePickIds: [], receivePickIds: [] }, k.data.league.teams[0])).toMatch(/retiring/)
    expect(k.getOffseason().decisions.some((d: any) => d.id === 'retiring')).toBe(true)
  })
  it('wished well, he retires and the league hears it', () => {
    const k = summer()
    const before = new Set(k.news.map((n: any) => n.id))
    expect(k.respondToInteraction(talk(k).id, 'thank').ok).toBe(true)
    expect(k.resolve(vet).retiredYear).toBe(k.year)
    expect(k.userTeam.roster).not.toContain(vet)
    const sent = k.news.filter((n: any) => !before.has(n.id) && n.playerId === vet)
    expect(sent.map((n: any) => n.headline)).toHaveLength(1)
    expect(sent[0].digest).toBeUndefined()
  })
  it('left waiting, he retires when the draft opens', () => {
    const k = summer()
    toDraft(k)
    expect(talk(k).status).toBe('resolved')
    expect(k.resolve(vet).retiredYear).toBe(k.year)
  })
  it('a job: yes puts him on the staff, no leaves him with the rest of his answer; the same save answers the same', () => {
    const answers = [0, 1].map(() => {
      const k = summer()
      k.staffBudgetNo = () => null
      const r = k.respondToInteraction(talk(k).id, 'job:assistantCoach')
      expect(r.ok).toBe(true)
      expect(r.message).not.toMatch(/%|\{/)
      const onStaff = k.getTeamStaff(k.userTeamId).assistantCoaches.some((m: any) => m.formerPlayerId === vet)
      expect(onStaff).toBe(talk(k).status === 'resolved')
      if (onStaff) expect(k.resolve(vet).retiredYear).toBe(k.year)
      else expect(talk(k).options.some((o: any) => o.id === 'job:assistantCoach')).toBe(false)
      return r.message
    })
    expect(answers[0]).toBe(answers[1])
  })
  it('talked into one more year, he goes on the re-sign list', () => {
    const k = summer()
    k.retireeMindOf = () => ({ plan: { track: 'coach', roles: [] }, age: 20, determination: 20, ambition: 20, baseline: 5, gamesHere: 400, word: 3, morale: 90, payShare: 0, family: 0, abroad: false })
    expect(k.respondToInteraction(talk(k).id, 'stay').ok).toBe(true)
    expect(talk(k).status).toBe('resolved')
    expect(k.resolve(vet).retiredYear).toBeUndefined()
    expect(k.orgExpiring()).toContain(vet)
  })
})
