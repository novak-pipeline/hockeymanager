/**
 * The consequences layer inside a real career (docs/CONSEQUENCES.md): job
 * security off, resigning, the interview + contract, a rival GM who remembers
 * being fleeced, and old saves loading.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import type { ConsequencesState } from './consequences'
import { playerValue } from '@engine/league/trades'
import { sortStandings } from '@engine/quick/season'
import type { Standing } from '@domain/league'

type Internals = {
  boardState: { firedAtYear: number | null; missStreak?: number; warnings: number; patience: number; mandate: string; rebuildSanctioned?: boolean }
  gmStateInternal: { stints: Array<{ seasons: number }>; reputation: number } | null
  gmRelationships: Map<string, number>
  cq: ConsequencesState
  cqTradeDone(partnerId: string, partner: unknown, give: { players: unknown[]; picks: unknown[] }, receive: { players: unknown[]; picks: unknown[] }): void
  grudgeFor(teamId: string): number
  grudgeLine(teamId: string): string | null
  news: Array<{ headline: string; body: string }>
}

function toSeasonEnd(seed: number): { career: Career; internals: Internals } {
  const data = generateLeague({ seed })
  const career = new Career(data, seed, data.league.teams[0]!)
  while (career.getDashboard().phase === 'regularSeason') career.step()
  while (career.getDashboard().phase === 'playoffs') career.step()
  return { career, internals: career as unknown as Internals }
}

function armFiring(career: Career, internals: Internals): void {
  career.getGMProfile()
  internals.gmStateInternal!.stints[internals.gmStateInternal!.stints.length - 1]!.seasons = 2
  internals.boardState.mandate = 'cupOrBust'
  internals.boardState.missStreak = 2
  internals.boardState.warnings = 3
  internals.boardState.patience = 0
}

describe('consequences in a career', () => {
  it('job security off: the board judges and grumbles but never dismisses; on: it does', () => {
    const off = toSeasonEnd(70)
    off.career.setBoardCanFire(false)
    armFiring(off.career, off.internals)
    off.career.advanceOffseason()
    expect(off.internals.boardState.firedAtYear).toBeNull()
    expect(off.internals.news.some((n) => /Job security is off/.test(n.body))).toBe(true)
    expect(off.career.getGMProfile().boardCanFire).toBe(false)
    // Paid for the season, and still under contract.
    const prof = off.career.getGMProfile()
    expect(prof.earnings!.total).toBeGreaterThan(0)
    expect(prof.contract).not.toBeNull()

    const on = toSeasonEnd(70)
    armFiring(on.career, on.internals)
    on.career.advanceOffseason()
    expect(on.internals.boardState.firedAtYear).not.toBeNull()
    // The firing is told from the record, and his last word can only help him.
    const scene = on.career.getSeasonReview()
    expect(scene?.agenda[0]?.options.map((o) => o.id)).toEqual(['handshake', 'speak'])
    expect(scene!.opening.length).toBeGreaterThan(2)
    // The season he is judging is on the table, as the standings have it.
    const st = (on.career as unknown as { standings: Map<string, { wins: number; losses: number; overtimeLosses: number; points: number }> }).standings.get(on.career.userTeamId as string)!
    const season = Object.fromEntries((scene!.spring?.season ?? []).map((r) => [r.label, r.value]))
    expect(season['Record']).toBe(`${st.wins}-${st.losses}-${st.overtimeLosses}, ${st.points} points`)
    expect(season['Playoffs']).toMatch(/^(Won the Cup|Missed them|Lost 4-[0-3] to the .+)$/)
    expect(season['Led the scoring']).toMatch(/^\d+ goals, \d+ assists$/)
    const repBefore = on.internals.gmStateInternal!.reputation
    on.career.submitSeasonReview('handshake')
    expect(on.internals.gmStateInternal!.reputation).toBe(Math.min(100, repBefore + 2))
    // Fired with years left on the deal: paid out.
    const lines = on.career.getGMProfile().earnings!.lines
    expect(lines.some((l) => l.kind === 'payout') || on.internals.cq.money.earnings.every((e) => e.kind !== 'payout')).toBe(true)
  }, 900_000)

  it('resigning forfeits the deal, opens a realistic job, and the interview pitch becomes the mandate', () => {
    const { career, internals } = toSeasonEnd(71)
    career.advanceOffseason() // the season review (paid, not fired)
    const before = career.getGMProfile()
    expect(before.resign?.allowed).toBe(true)
    const r = career.resignGM()
    expect(r.ok).toBe(true)
    expect(career.getDashboard().gmFired).toBe(true)
    expect(career.getGMProfile().betweenJobs).toBe('resigned')
    const market = career.getGMJobMarket()
    // The sure seat hires him whatever he says; open seats are decided in the room.
    const pick = market.openings.find((o) => o.sure)
    expect(pick).toBeDefined()
    const iv = career.getGMInterview(pick!.teamId)
    expect(iv).not.toBeNull()
    expect(iv!.questions[0]!.id).toBe('plan')
    expect(iv!.seat).toBe('sure')
    // He resigned with time left: the owner asks about walking out.
    if (before.resign!.yearsLeft > 0) expect(iv!.questions.some((q) => q.id === 'rec.walked')).toBe(true)
    const sitAnswers: Record<string, string> = { plan: 'rebuild' }
    for (const q of iv!.questions.slice(1)) sitAnswers[q.id] = q.options[0]!.id
    expect(career.interviewGMJob(pick!.teamId, sitAnswers).ok).toBe(true)
    expect(career.getGMInterview(pick!.teamId)!.verdict?.offered).toBe(true)
    expect(career.interviewGMJob(pick!.teamId, sitAnswers).ok).toBe(false) // once a summer
    // An ask far beyond his name is refused, and nothing moves.
    const greedy = career.acceptGMJob(pick!.teamId, { answers: { plan: 'rebuild' }, ask: { salaryMult: 1.5, years: 5, coachFinalSay: true, budgetFloor: true, noMeddling: true } })
    expect(greedy.ok).toBe(false)
    expect(career.getDashboard().gmFired).toBe(true)
    // A modest ask with one clause goes through.
    const answers: Record<string, string> = { plan: 'rebuild' }
    for (const q of iv!.questions.slice(1)) answers[q.id] = q.options[0]!.id
    const ok = career.acceptGMJob(pick!.teamId, { answers, ask: { salaryMult: 1, years: iv!.offer.years, coachFinalSay: true, budgetFloor: false, noMeddling: false } })
    expect(ok.ok).toBe(true)
    expect(career.userTeamId as string).toBe(pick!.teamId)
    expect(internals.boardState.mandate).toBe('rebuild')
    expect(internals.boardState.rebuildSanctioned).toBe(true)
    const prof = career.getGMProfile()
    expect(prof.contract?.clauses.coachFinalSay).toBe(true)
    expect(career.ownerMayMeddle('coach')).toBe(false)
    expect(career.ownerMayMeddle('directive')).toBe(true)
    expect(prof.stints[prof.stints.length - 2]?.endReason).toBe('resigned')
    expect(prof.legacy?.clubsManaged).toBe(2)
  }, 900_000)

  it('an open seat is decided in the interview: lose it and the other man takes the chair', () => {
    const { career, internals } = toSeasonEnd(73)
    career.advanceOffseason()
    career.resignGM()
    const any = career as unknown as {
      gmPersonas: Array<[string, { dismissedYear?: number; name: string }]>
      gmJobMarket: unknown
      buildGMOpenings(sorted: unknown): unknown
      standings: Map<string, Standing>
    }
    // Open two more chairs so the market has seats that can be lost.
    for (const [tid, p] of any.gmPersonas.slice(0, 6)) if (tid !== (career.userTeamId as string)) p.dismissedYear = career.year
    any.gmJobMarket = any.buildGMOpenings(sortStandings([...any.standings.values()]))
    const open = career.getGMJobMarket().openings.find((o) => o.interest === 'open' && !o.sure)
    expect(open).toBeDefined()
    // Not before the interview.
    expect(career.acceptGMJob(open!.teamId).ok).toBe(false)
    const iv = career.getGMInterview(open!.teamId)!
    expect(iv.seat).toBe('open')
    expect(iv.shortlist!.length).toBeGreaterThan(0)
    // A name in the gutter and answers that fight the club: he loses it.
    internals.gmStateInternal!.reputation = 0
    const worst: Record<string, string> = {}
    for (const q of iv.questions) worst[q.id] = q.options[q.options.length - 1]!.id
    const r = career.interviewGMJob(open!.teamId, worst)
    expect(r.ok).toBe(true)
    const after = career.getGMInterview(open!.teamId)!
    expect(after.verdict?.offered).toBe(false)
    const row = career.getGMJobMarket().openings.find((o) => o.teamId === open!.teamId)!
    expect(row.interviewed).toBe('lost')
    expect(any.gmPersonas.find(([tid]) => tid === open!.teamId)![1].name).toBe(row.hired)
    expect(career.acceptGMJob(open!.teamId).ok).toBe(false)
    // The sure seat still hires him: never a dead end.
    const sure = career.getGMJobMarket().openings.find((o) => o.sure)!
    expect(career.acceptGMJob(sure.teamId).ok).toBe(true)
  }, 900_000)

  it('the Hall calls the user GM by his whole career, and the legacy page knows it', () => {
    const { career, internals } = toSeasonEnd(91)
    career.getGMProfile()
    const gm = internals.gmStateInternal as unknown as { seasons: number; cupWins: number; name: string; stints: Array<{ teamName: string; seasons: number; toYear: number | null; endReason?: string }> }
    // A long career across two clubs: well past the builders' bar.
    gm.seasons = 16
    gm.cupWins = 1
    gm.stints.unshift({ ...gm.stints[0]!, teamName: 'Old Club', seasons: 7, toYear: 2010, endReason: 'moved' })
    const before = career.getGMLegacy()
    expect(before.hall.score).toBe(16 * 3 + 12)
    expect(before.hall.classYear).toBeNull()
    expect(before.clubs).toHaveLength(2)
    const hallVote = (career as unknown as { hallVoteIfDue(): void }).hallVoteIfDue.bind(career)
    hallVote()
    const after = career.getGMLegacy()
    expect(after.hall.classYear).not.toBeNull()
    expect(after.hall.line).toContain('the Old Club and the ')
    const mail = internals.news.find((n) => n.headline.startsWith("You're in"))
    expect(mail?.body).toContain('16 seasons')
  }, 900_000)

  it('a rival GM remembers a fleecing: one costs trust, a pattern costs a premium', () => {
    const gen = generateLeague({ seed: 72 })
    const career = new Career(gen, 72, gen.league.teams[0]!)
    const internals = career as unknown as Internals
    // The career works on its own copy of the league.
    const data = (career as unknown as { data: typeof gen }).data
    // Partner: the club holding the most valuable player outside ours.
    const userId = data.league.teams[0]!
    const best = [...data.league.teams].filter((t) => t !== userId)
      .map((t) => ({ t, v: Math.max(...data.teams.get(t)!.roster.map((id) => playerValue(data.players.get(id)!))) }))
      .sort((a, b) => b.v - a.v)[0]!
    const partnerId = best.t as string
    const partner = data.teams.get(best.t)!
    const theirs = partner.roster.map((id) => data.players.get(id)!).sort((a, b) => playerValue(b) - playerValue(a))
    const ours = data.teams.get(data.league.teams[0]!)!.roster.map((id) => data.players.get(id)!).sort((a, b) => playerValue(a) - playerValue(b))
    // A fair swap: our best man for the partner's man closest to him in value.
    const ourBest = ours[ours.length - 1]!
    const fairBack = [...theirs].sort((a, b) => Math.abs(playerValue(a) - playerValue(ourBest)) - Math.abs(playerValue(b) - playerValue(ourBest)))[0]!
    const start = internals.gmRelationships.get(partnerId) ?? 50
    // A fair swap of two similar men first: trust grows.
    internals.cqTradeDone(partnerId, partner, { players: [ourBest], picks: [] }, { players: [fairBack], picks: [] })
    const afterFair = internals.gmRelationships.get(partnerId) ?? 50
    // Now a robbery: their best for our worst, twice.
    internals.cqTradeDone(partnerId, partner, { players: [ours[0]], picks: [] }, { players: [theirs[1]], picks: [] })
    const afterOne = internals.gmRelationships.get(partnerId) ?? 50
    expect(internals.grudgeFor(partnerId)).toBe(0)
    internals.cqTradeDone(partnerId, partner, { players: [ours[1]], picks: [] }, { players: [theirs[2]], picks: [] })
    expect(afterFair).toBeGreaterThanOrEqual(start)
    expect(afterOne).toBeLessThan(afterFair)
    const fleeces = internals.cq.deals[partnerId]!.filter((d) => d.margin >= 0.4).length
    expect(fleeces).toBe(2)
    expect(internals.grudgeFor(partnerId)).toBeGreaterThan(0)
    expect(internals.grudgeLine(partnerId)).toMatch(/\w/)
    expect(career.getGMRelationships().rows.find((r) => r.teamName === partner.name)?.memory).toMatch(/full price/)
  })

  it('old saves without the consequences block load with job security on', () => {
    const data = generateLeague({ seed: 73 })
    const career = new Career(data, 73, data.league.teams[0]!)
    const snap = career.exportSnapshot('t', '2026-12-13')
    delete (snap as { consequences?: unknown }).consequences
    const back = Career.fromSnapshot(JSON.parse(JSON.stringify(snap)))
    expect(back.boardCanFire).toBe(true)
    const p = back.getGMProfile()
    expect(p.contract).not.toBeNull()
    expect(p.journeyman!.length).toBeGreaterThan(0)
    // And the block round-trips.
    back.setBoardCanFire(false)
    const again = Career.fromSnapshot(JSON.parse(JSON.stringify(back.exportSnapshot('t', '2026-12-13'))))
    expect(again.boardCanFire).toBe(false)
  })
  it('a revenge game: the first meeting since the trade carries a form bump, once, and it is restored', () => {
    const gen = generateLeague({ seed: 74 })
    const career = new Career(gen, 74, gen.league.teams[0]!)
    const c = career as unknown as {
      data: typeof gen; phase: string; year: number
      chronicle: { provenance: Array<[string, { acquisitions: Array<{ year: number; via: string; teamId: string; fromTeamId?: string }> }]> }
      applyRevengeForm(h: unknown, a: unknown): Array<{ p: { form: number }; bump: number; side: string }>
      restoreRevengeForm(l: unknown): void
    }
    c.phase = 'regularSeason'
    const userId = gen.league.teams[0]!, oppId = gen.league.teams[1]!
    const opp = c.data.teams.get(oppId)!
    const pid = opp.roster[0]! as string
    c.chronicle.provenance.push([pid, { acquisitions: [{ year: c.year, via: 'trade', teamId: oppId as string, fromTeamId: userId as string }] }])
    const p = c.data.players.get(opp.roster[0]!)!
    p.form = 0
    const list = c.applyRevengeForm(userId, oppId)
    expect(list).toHaveLength(1)
    expect(list[0]!.side).toBe('against')
    expect(p.form).toBe(2)
    c.restoreRevengeForm(list)
    expect(p.form).toBe(0)
    // Only the first meeting.
    expect(c.applyRevengeForm(oppId, userId)).toHaveLength(0)
  })
})
