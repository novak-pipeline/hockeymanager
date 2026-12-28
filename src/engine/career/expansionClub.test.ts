import { describe, expect, it } from 'vitest'
import { FRANCHISES } from '@data/clubs'
import { generateFictionalWorld } from '@data/fictionalWorld'
import type { Player } from '@domain'
import { asTeamId } from '@domain'
import { EXPANSION_FARM_ID, EXPANSION_FLOOR, EXPANSION_TEAM_ID, ExpansionDraft, addExpansionClub, clubSpecProblems, expansionResumeOf, type ExpansionClubSpec } from '@engine/league/expansion'
import { holdsNoMove, leagueMinSalary, onNhlPay } from '@engine/league/contracts'
import { EXPANSION_IDEAS } from '@data/expansionClubs'
import { dropBrokenDraft, keepDraft, readKeptDraft, type KeptExpansion } from '../../renderer/lib/draftKeep'
import { specOfForm, type ClubForm } from '../../renderer/lib/clubForm'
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

  it('left midway and taken up again, it is the same draft', () => {
    const { data: a, draft: d } = found(9)
    const v = d.view(true)
    const [x, y, z] = v.offers
    d.act({ kind: 'offer', id: x!.id, answer: 'more' })
    d.act({ kind: 'offer', id: x!.id, answer: 'accept' })
    d.act({ kind: 'offer', id: y!.id, answer: 'decline' })
    d.act({ kind: 'offer', id: z!.id, answer: 'more' })
    for (const r of v.board!.filter((r) => ![x, y, z].some((o) => o!.teamId === r.teamId)).slice(0, 3)) d.act({ kind: 'take', id: r.id })
    // Through the disk and back, the club's look with it.
    const disk = new Map<string, string>()
    const store = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, s: string) => void disk.set(k, s), removeItem: (k: string) => void disk.delete(k) }
    const idea = EXPANSION_IDEAS[0]!
    const form = { city: idea.city, nickname: idea.nickname, abbreviation: idea.abbreviation, division: 'x', colours: [...idea.colours], shape: idea.shape, emblem: idea.emblem, design: idea.design, farm: { ...idea.farm } } as ClubForm
    const bookmark: KeptExpansion = { v: 1, kind: 'expansion', seed: 9, modId: '', team: { teamId: EXPANSION_TEAM_ID, name: 'Us', abbreviation: 'US' }, form, rules: {}, mentor: true, clubs: 32, resume: expansionResumeOf(d.view(), v.boardKey!) }
    keepDraft(bookmark, store)
    const kept = readKeptDraft(store) as KeptExpansion
    expect(kept).toEqual(bookmark)
    expect(specOfForm(kept.form)).toEqual(specOfForm(form))
    const { data: b, draft: e } = found(9)
    expect(e.resume(kept.resume)).toBe(true)
    expect(e.view()).toEqual(d.view())
    d.act({ kind: 'rest' }); e.act({ kind: 'rest' })
    expect(e.finish()).toEqual(d.finish())
    expect(b.league.teams.map((id) => b.teams.get(id)!.roster)).toEqual(a.league.teams.map((id) => a.teams.get(id)!.roster))

    // Another league's board is refused, and so is a man or a deal that isn't there.
    expect(found(10).draft.resume(kept.resume)).toBe(false)
    expect(found(9).draft.resume({ ...kept.resume, picks: ['nobody'] })).toBe(false)
    expect(found(9).draft.resume({ ...kept.resume, offers: [{ id: 'o99', state: 'agreed' }] })).toBe(false)
    // What can't be read goes, and says so once.
    const key = [...disk.keys()][0]!, whole = disk.get(key)!
    const spoil = (p: object): string => JSON.stringify({ ...JSON.parse(whole), ...p })
    for (const bad of [whole.slice(0, 200), 'null', '7', spoil({ form: null }), spoil({ form: { ...form, colours: [1, 2] } }), spoil({ form: { ...form, shape: 'blob' } }), spoil({ form: { ...form, farm: undefined } }), spoil({ resume: null }), spoil({ resume: { ...kept.resume, offers: [null] } }), spoil({ seed: 'x' }), spoil({ team: null })]) {
      disk.set(key, bad)
      expect(readKeptDraft(store), bad.slice(0, 40)).toBeNull()
      expect(dropBrokenDraft(store)).toBe(true)
      expect(dropBrokenDraft(store)).toBe(false)
    }
    disk.set(key, whole)
    expect(dropBrokenDraft(store)).toBe(false)
    expect(disk.get(key)).toBe(whole)
  })

  it('shows the money the GM has on the first morning, and nobody up top is under the league minimum', () => {
    for (const seed of [11, 21]) {
      const { data: league, draft: d } = found(seed)
      const board = d.view(true).board!
      // Somebody on farm pay is on the list, at what he costs up top.
      const cheap = board.find((r) => league.players.get(r.id as Player['id'])!.contract.salary < 500_000)!
      d.act({ kind: 'take', id: cheap.id })
      d.act({ kind: 'rest' })
      const v = d.view()
      expect(v.morning.big + v.morning.farm).toBe(32)
      expect(v.capUsed).toBe(Object.values(v.picks).reduce((s, id) => s + board.find((r) => r.id === id)!.salary, 0))
      d.finish()
      const c = new Career(league, seed, asTeamId(EXPANSION_TEAM_ID))
      c.startAtOffseason(undefined, true)
      expect(cheap.salary).toBe(leagueMinSalary())
      expect(Math.min(...board.map((r) => r.salary))).toBeGreaterThanOrEqual(775_000)
      const dash = c.getDashboard()
      expect(dash.capUsed).toBe(v.morning.used)
      expect(dash.salaryCap - dash.capUsed).toBe(v.morning.room)
      for (const id of league.league.teams) for (const p of league.teams.get(id)!.roster) expect(onNhlPay(league.players.get(p)!)).toBe(true)
    }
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
    // No season came before this June: no trophies in the labels, the calendar or the desk, and the draft on its own day.
    const days = c.getCalendarView().entries.filter((e) => e.kind === 'keydate')
    expect(days.some((e) => e.kind === 'keydate' && e.label === 'Awards Night' && e.dateISO.startsWith(`${data.league.season.year + 1}`))).toBe(false)
    expect(c.getOffseason()).toMatchObject({ firstJune: true, awards: null, stageLabel: 'Before the draft' })
    // June: third in the draw, and the picks of the deals on our books.
    const lot = c.getDraftLottery()!
    expect(lot.pool).toHaveLength(17)
    expect(lot.pool.findIndex((x) => x.teamId === uid)).toBe(2)
    expect(lot.seeded).toBe(true)
    const mine = (c as unknown as { picks: Array<{ ownerTeamId: string; originalTeamId: string; year: number; round: number }> }).picks.filter((p) => p.ownerTeamId === uid)
    for (const d of deals) for (const r of d.picks) expect(mine.some((p) => p.originalTeamId === d.teamId && p.year === r.year && p.round === r.round)).toBe(true)
    const founded = data.league.season.year
    const labels: string[] = []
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
      if (c.data.league.season.year === founded && c.getOffseason()?.stage === 'awards') labels.push(c.getDashboard().continueLabel ?? '')
      if (c.data.league.season.year === founded + 1 && phase() === 'offseason') expect(c.getOffseason()?.firstJune).toBeUndefined()
      c.step()
      if (c.data.league.season.year === founded + 1 && phase() === 'playoffs' && c.data.league.schedule.every((g) => g.result)) {
        const played = new Map<string, number>()
        for (const g of c.data.league.schedule) for (const t of [g.homeTeamId as string, g.awayTeamId as string]) played.set(t, (played.get(t) ?? 0) + 1)
        expect(new Set(played.values()).size).toBe(1)
        expect(played.size).toBe(33)
      }
    }
    expect(saved).toBe(true)
    expect(labels.slice(0, 2)).toEqual(['Continue to the combine', 'Continue to draft week'])
    expect(labels.join()).not.toMatch(/award/i)
    expect(firstClass).toBeGreaterThanOrEqual(6) // it drafted in its first June
    expect(c.data.league.season.year).toBe(founded + 2)
    expect(c.data.league.expansion?.firstDraft).toBe(founded + 1)
    expect(c.data.league.expansion?.lookedBack).toBe(founded + 1)
    expect(c.data.league.schedule.some((g) => (g.homeTeamId as string) === uid)).toBe(true)
  }, 3_600_000)
})
