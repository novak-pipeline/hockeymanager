import { describe, expect, it } from 'vitest'
import { FRANCHISES } from '@data/clubs'
import { generateFictionalWorld } from '@data/fictionalWorld'
import type { Player } from '@domain'
import { asTeamId } from '@domain'
import { EXPANSION_FARM_ID, EXPANSION_FLOOR, EXPANSION_TEAM_ID, ExpansionDraft, addExpansionClub, clubSpecProblems, type ExpansionClubSpec } from '@engine/league/expansion'
import { holdsNoMove } from '@engine/league/contracts'
import { Career } from './career'

const club = (division: string): ExpansionClubSpec => ({
  city: 'Halifax', nickname: 'Keepers', abbreviation: 'hfx', colors: { primary: 0x12355b, secondary: 0xf2f2f2 }, division,
  identity: { ...structuredClone(FRANCHISES[0]!.identity!), character: 'expansion', note: '' },
  farm: { city: 'Lunenburg', nickname: 'Dorymen', abbreviation: 'LUN' },
})
const found = (seed: number): { data: ReturnType<typeof generateFictionalWorld>; draft: ExpansionDraft } => {
  const data = generateFictionalWorld({ seed })
  const { team } = addExpansionClub(data, club(data.league.divisions[2]!.id))
  return { data, draft: new ExpansionDraft(data, team, seed, data.league.season.year + 1) }
}
const group = (p: { position: string }): 'F' | 'D' | 'G' => (p.position === 'G' ? 'G' : p.position === 'D' ? 'D' : 'F')

describe('the expansion draft', () => {
  const { data, draft } = found(11)
  const first = draft.view(true)

  it('every club protects seven, three and one or eight and one, and keeps every man who may not be moved', () => {
    expect(first.lists).toHaveLength(32)
    for (const l of first.lists!) {
      const n = { F: 0, D: 0, G: 0 }
      for (const k of l.kept) n[group(k)]++
      expect(n.G).toBeLessThanOrEqual(1)
      if (l.shape === '7-3-1') { expect(n.F).toBeLessThanOrEqual(7); expect(n.D).toBeLessThanOrEqual(3) } else expect(n.F + n.D).toBeLessThanOrEqual(8)
      const open = first.board!.filter((r) => r.teamId === l.teamId)
      const o = { F: 0, D: 0, G: 0 }
      for (const r of open) o[group(r)]++
      expect(o.F).toBeGreaterThanOrEqual(2)
      expect(o.D).toBeGreaterThanOrEqual(1)
      expect(o.G).toBeGreaterThanOrEqual(1)
      const freed = open.filter((r) => holdsNoMove(data.players.get(r.id as Player['id'])!)).map((r) => r.name)
      expect(freed.sort()).toEqual([...(l.waived ?? [])].sort())
    }
  })

  it('shows stars and never a raw rating', () => {
    for (const r of first.board!) { expect(r.stars).toBeLessThanOrEqual(5); expect(r).not.toHaveProperty('worth'); expect(r).not.toHaveProperty('overall') }
  })

  it('a side deal holds: the man stays off the list, or the contract stays on it, until it is called off', () => {
    const { draft: d } = found(4)
    const v = d.view()
    expect(v.offers.length).toBeGreaterThan(0)
    for (const o of v.offers) {
      expect(o.picks.length).toBeGreaterThan(0)
      expect(d.act({ kind: 'offer', id: o.id, answer: 'more' }).ok).toBe(true)
      const pushed = d.view().offers.find((x) => x.id === o.id)!
      expect(d.act({ kind: 'offer', id: o.id, answer: 'more' }).ok).toBe(true)
      expect(d.view().offers.find((x) => x.id === o.id)).toEqual(pushed)
      d.act({ kind: 'offer', id: o.id, answer: 'accept' })
      if (o.kind === 'leave') expect(d.act({ kind: 'take', id: o.playerId })).toEqual({ ok: false, message: 'agreed' })
      else { expect(d.view().picks[o.teamId]).toBe(o.playerId); expect(d.act({ kind: 'clear', teamId: o.teamId }).ok).toBe(false) }
      d.act({ kind: 'offer', id: o.id, answer: 'undo' })
      expect(d.act({ kind: 'take', id: o.playerId }).ok).toBe(true)
    }
  })

  it('three first-rounders at most change hands, however hard the GM asks', () => {
    for (let seed = 60; seed < 80; seed++) {
      const { draft: d } = found(seed)
      for (const o of d.view().offers) d.act({ kind: 'offer', id: o.id, answer: 'more' })
      const paid = d.view().offers.map((o) => o.picks.filter((p) => p.round === 1).length)
      expect(Math.max(0, ...paid), `seed ${seed}`).toBeLessThanOrEqual(1)
      expect(paid.reduce((a, b) => a + b, 0), `seed ${seed}`).toBeLessThanOrEqual(3)
    }
  }, 300_000)

  it('refuses a list that is not finished, and the staff finishes it inside every rule', () => {
    const { data: league, draft: d } = found(7)
    expect(() => d.finish()).toThrow(/not finished/)
    const own = d.view(true).board![0]!
    d.act({ kind: 'take', id: own.id })
    d.act({ kind: 'rest' })
    const v = d.view()
    expect(v.picks[own.teamId]).toBe(own.id)
    expect(v.open).toEqual([])
    const before = new Map([...league.teams.values()].map((t) => [t.id as string, t.roster.length]))
    const rec = d.finish()
    expect(new Set(rec.picks.map((p) => p.fromTeamId)).size).toBe(32)
    const big = league.teams.get(asTeamId(EXPANSION_TEAM_ID))!, farm = league.teams.get(asTeamId(EXPANSION_FARM_ID))!
    expect(big.roster).toHaveLength(23)
    expect(farm.roster.length).toBeGreaterThanOrEqual(18)
    expect(v.capUsed).toBeLessThanOrEqual(v.cap)
    expect(v.capUsed).toBeGreaterThanOrEqual(v.cap * EXPANSION_FLOOR)
    // Nobody is on two rosters, and nobody was lost.
    const all = [...league.teams.values()].flatMap((t) => t.roster as string[])
    expect(new Set(all).size).toBe(all.length)
    expect(all.length).toBe([...before.values()].reduce((a, b) => a + b, 0))
  })

  it('the staff meets every rule in any league', () => {
    for (let seed = 30; seed < 50; seed++) {
      const { draft: d } = found(seed)
      d.act({ kind: 'rest' })
      expect(d.view().open, `seed ${seed}`).toEqual([])
    }
  }, 300_000)

  it('dresses a team from a list with hardly a centre on it', () => {
    const { data: league, draft: d } = found(12)
    d.act({ kind: 'rest' })
    const v = d.view(true)
    const row = new Map(v.board!.map((r) => [r.id, r]))
    for (const [club, id] of Object.entries(v.picks)) {
      if (row.get(id)!.position !== 'C') continue
      const w = v.board!.find((r) => r.teamId === club && r.position === 'W' && r.salary <= row.get(id)!.salary)
      if (w) d.act({ kind: 'take', id: w.id })
    }
    d.finish()
    const big = league.teams.get(asTeamId(EXPANSION_TEAM_ID))!
    expect(big.roster).toHaveLength(23)
    expect(new Set(big.lines.forwards.flat()).size).toBe(12)
    expect(big.lines.forwards.flat().every((id) => big.roster.includes(id))).toBe(true)
  })

  it('the same choices give the same draft', () => {
    const run = (): string => { const { draft: d } = found(9); d.act({ kind: 'rest' }); return JSON.stringify([d.view(), d.finish()]) }
    expect(run()).toBe(run())
  })

  it('says what is wrong with a club before it joins', () => {
    const clubs = [{ name: 'Boston Ironsides', abbreviation: 'BOS' }]
    const ok = club('')
    expect(clubSpecProblems(ok, clubs)).toEqual([])
    expect(clubSpecProblems({ ...ok, abbreviation: 'bos' }, clubs)).toEqual(['abbrTaken'])
    expect(clubSpecProblems({ ...ok, city: 'boston', nickname: 'ironsides' }, clubs)).toEqual(['nameTaken'])
    expect(clubSpecProblems({ ...ok, city: ' ', farm: { city: '', nickname: '', abbreviation: '' } }, clubs)).toEqual(['city', 'farm'])
  })
})

describe('a career as the GM of a new club', () => {
  it('goes from the draft room through a season into the next, saved and loaded halfway', () => {
    const { data, draft } = found(21)
    for (const o of draft.view().offers) draft.act({ kind: 'offer', id: o.id, answer: 'accept' })
    draft.act({ kind: 'rest' })
    const deals = draft.finish().deals
    let c = new Career(data, 21, asTeamId(EXPANSION_TEAM_ID))
    c.startAtOffseason(undefined, true)
    const uid = EXPANSION_TEAM_ID
    const cap = (): void => {
      const f = c.data.teams.get(asTeamId(uid))!.finances
      expect(f.capUsed).toBeLessThanOrEqual(f.salaryCap)
    }
    cap()
    expect(c.getOffseason()?.stage).toBe('awards')
    expect(c.getDashboard().continueLabel).toBe('Continue to the combine')
    // June: third in the draw, and the picks of the deals on our books.
    const lot = c.getDraftLottery()!
    expect(lot.pool).toHaveLength(17)
    expect(lot.pool.findIndex((x) => x.teamId === uid)).toBe(2)
    expect(lot.seeded).toBe(true)
    const mine = (c as unknown as { picks: Array<{ ownerTeamId: string; originalTeamId: string; year: number; round: number }> }).picks.filter((p) => p.ownerTeamId === uid)
    for (const d of deals) for (const r of d.picks) expect(mine.some((p) => p.originalTeamId === d.teamId && p.year === r.year && p.round === r.round)).toBe(true)
    const founded = data.league.season.year
    let saved = false, firstClass = 0
    const phase = (): string => (c as unknown as { phase: string }).phase
    for (let i = 0; i < 900 && c.data.league.season.year < founded + 2; i++) {
      if (c.draftPending()) {
        c.autoDraft()
        if (c.data.league.season.year === founded) firstClass = (c as unknown as { offseason: { draft: { selections: Array<{ teamId: unknown }> } } }).offseason.draft.selections.filter((s) => (s.teamId as string) === uid).length
      }
      if (!saved && phase() === 'regularSeason' && c.data.league.schedule.filter((g) => g.result).length > 500) {
        // A load fills in fields the running game leaves out, so the first load is compared with the second.
        const save = (x: Career): string => JSON.stringify(x.exportSnapshot('t', 'now'))
        const was = JSON.stringify([c.getStandings(), c.data.league.expansion])
        c = Career.fromSnapshot(JSON.parse(save(c)))
        expect(JSON.stringify([c.getStandings(), c.data.league.expansion])).toBe(was)
        expect(save(Career.fromSnapshot(JSON.parse(save(c))))).toBe(save(c))
        saved = true
      }
      c.step()
      if (c.data.league.season.year === founded + 1 && phase() === 'playoffs' && c.data.league.schedule.every((g) => g.result)) {
        const played = new Map<string, number>()
        for (const g of c.data.league.schedule) for (const t of [g.homeTeamId as string, g.awayTeamId as string]) played.set(t, (played.get(t) ?? 0) + 1)
        expect(new Set(played.values()).size).toBe(1)
        expect(played.size).toBe(33)
      }
    }
    expect(saved).toBe(true)
    expect(firstClass).toBeGreaterThanOrEqual(6) // it drafted in its first June
    expect(c.data.league.season.year).toBe(founded + 2)
    expect(c.data.league.expansion?.firstDraft).toBe(founded + 1)
    expect(c.data.league.expansion?.lookedBack).toBe(founded + 1)
    expect(c.data.league.schedule.some((g) => (g.homeTeamId as string) === uid)).toBe(true)
  }, 3_600_000)
})
