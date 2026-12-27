/**
 * The fantasy draft (docs/LEAGUE-MODES.md §2): every club ends legal whatever the settings and however badly the GM
 * picks, the same picks give the same league, and the career that follows runs a whole year and round-trips.
 */
import { describe, expect, it } from 'vitest'
import { generateFictionalWorld } from '@data/fictionalWorld'
import type { LeagueData } from '@data/generate'
import { Career } from '@engine/career/career'
import { FantasyDraft, type FantasySettings } from './fantasyDraft'

const world = (): LeagueData => generateFictionalWorld({ seed: 77 })

function checkLegal(d: LeagueData): void {
  const seen = new Set<string>()
  for (const id of d.league.teams) {
    const t = d.teams.get(id)!
    const men = t.roster.map((p) => d.players.get(p)!)
    const n = (q: string): number => men.filter((p) => q.includes(p.position)).length
    expect(men.length, t.name).toBe(23)
    expect(n('CW'), t.name).toBeGreaterThanOrEqual(12)
    expect(n('C'), t.name).toBeGreaterThanOrEqual(3)
    expect(n('D'), t.name).toBeGreaterThanOrEqual(6)
    expect(n('G'), t.name).toBeGreaterThanOrEqual(2)
    expect(men.reduce((s, p) => s + p.contract.salary, 0), t.name).toBeLessThanOrEqual(t.finances.salaryCap)
    const farm = d.teams.get(t.affiliateId!)!.roster.map((p) => d.players.get(p)!)
    expect(farm.length, t.name).toBeGreaterThanOrEqual(20)
    expect(farm.filter((p) => p.position === 'G').length, t.name).toBeGreaterThanOrEqual(2)
    for (const p of [...men, ...farm]) {
      expect(seen.has(p.id as string)).toBe(false)
      seen.add(p.id as string)
      expect(p.contract.yearsRemaining).toBeGreaterThan(0)
    }
  }
}

describe('fantasy draft', () => {
  const sets: Array<Partial<FantasySettings>> = [
    { rounds: 23, picks: 'pool' },
    { rounds: 10, contracts: 'even', prospects: 'stay', slot: 'last' },
  ]
  it.each(sets)('leaves every club legal: %j', (set) => {
    const d = world()
    const pros = d.league.teams.flatMap((id) => { const t = d.teams.get(id)!; return [...t.roster, ...d.teams.get(t.affiliateId!)!.roster] })
    const f = new FantasyDraft(d, d.league.teams[3]!, set, 5)
    const { freeAgents, record } = f.finish()
    checkLegal(d)
    // Nobody is lost on the way.
    const placed = d.league.teams.flatMap((id) => { const t = d.teams.get(id)!; return [...t.roster, ...d.teams.get(t.affiliateId!)!.roster] })
    expect(placed.length + freeAgents.length).toBe(pros.length)
    if (set.slot === 'last') expect(record.picks.find((p) => p.teamId === (d.league.teams[3] as string))!.overall).toBe(32)
  })

  it('refuses what would leave no legal club, even from a GM who only wants the dearest men', () => {
    const d = world()
    const me = d.league.teams[0]!
    const f = new FantasyDraft(d, me, { slot: 'first' }, 5)
    const board = [...f.view(true).board!].filter((r) => r.kind === 'pro').sort((a, b) => b.salary! - a.salary!)
    let refusals = 0
    while (!f.done) {
      f.act({ kind: 'toMe' })
      if (f.done) break
      const ok = board.some((r) => { const res = f.act({ kind: 'pick', id: r.id }); if (!res.ok) refusals++; return res.ok })
      expect(ok).toBe(true)
    }
    expect(refusals).toBeGreaterThan(0)
    f.finish()
    checkLegal(d)
  })

  it('takes the queue first, and replays to the same league', () => {
    const a = world(), b = world()
    const me = a.league.teams[8]!
    const f = new FantasyDraft(a, me, { slot: 'last' }, 5)
    const wish = f.view(true).board!.slice(60, 64).map((r) => r.id)
    f.act({ kind: 'queue', ids: wish })
    f.act({ kind: 'toMe' })
    f.act({ kind: 'auto' })
    expect(f.mine[0]).toBe(wish[0])
    f.act({ kind: 'toMe' })
    f.act({ kind: 'auto' })
    const g = new FantasyDraft(b, me, { slot: 'last' }, 5, f.mine)
    f.act({ kind: 'queue', ids: [] })
    f.finish(); g.finish()
    expect(a.league.teams.map((id) => a.teams.get(id)!.roster)).toEqual(b.league.teams.map((id) => b.teams.get(id)!.roster))
  })

  it('opens a career that plays a year, reads the drafted club and looks back once', () => {
    const d = world()
    const me = d.league.teams[5]!
    const f = new FantasyDraft(d, me, { picks: 'pool', rounds: 10 }, 5)
    const { freeAgents, record } = f.finish()
    const drafted = new Set(d.teams.get(me)!.roster.map(String))
    let c = new Career(d, 77, me)
    c.startAtOffseason({ freeAgents })
    const mail = c.getInbox().items
    expect(mail.filter((n) => n.headline.includes('draft from scratch'))).toHaveLength(1)
    expect(mail.some((n) => /undefined|\{/.test(n.headline + n.body))).toBe(false)
    // His club opened with the men he drafted, bar the odd farm move.
    expect(d.teams.get(me)!.roster.filter((id) => drafted.has(id as string)).length).toBeGreaterThanOrEqual(20)
    const snap = c.exportSnapshot('t', '2026-01-01T00:00:00Z')
    // Every first-rounder of the next open draft belongs to whoever drafted it.
    const firsts = snap.picks.filter((x) => x.year === record.firstsYear && x.round === 1)
    expect(firsts).toHaveLength(32)
    for (const p of firsts) expect(p.ownerTeamId).toBe(record.firsts![p.originalTeamId as string])

    c = Career.fromSnapshot(JSON.parse(JSON.stringify(snap)))
    // Nobody on his club gets hurt: this test is about the year, not about his call-ups.
    for (const t of [c.data.teams.get(me)!, c.data.teams.get(c.data.teams.get(me)!.affiliateId!)!]) for (const id of t.roster) c.data.players.get(id)!.injuryProneness = 0
    let looks = 0
    for (let i = 0; i < 2000 && looks === 0; i++) {
      if (c.draftPending()) { c.autoDraft(); continue }
      c.step()
      if (c.data.league.fantasyDraft!.lookedBack !== undefined) looks = c.getInbox().items.filter((n) => n.headline.startsWith('One season after the draft')).length
    }
    expect(looks).toBe(1)
    expect(c.data.league.fantasyDraft!.lookedBack).toBe(record.year + 1)
  }, 1_800_000)
})
