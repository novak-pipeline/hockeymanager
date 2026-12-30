/** "Why these lines?" (docs/PHONE.md, "Your coach"): the reason he gives is the one that decided the spot. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Rng } from '@engine/shared/rng'
import { coachSetLineup } from '@engine/league/lineup'
import { decide, emptyTrace, sumOf, type WhyTerm } from '@engine/league/lineupWhy'
import { WHY } from '@engine/phone/coachWhy'
import { Career } from './career'
import { readWhy } from './coachLines'

const make = (seed = 77): any => { const data = generateLeague({ seed }); return new Career(data, seed, data.league.teams[0]!) }
const run = (c: any, days: number): void => { const to = c.currentDay + days; for (let i = 0; i < 200 && c.currentDay < to; i++) c.step() }
const c = make(21)
run(c, 40)
const persist = (x: any, l: any): void => {
  const id = (s: any): string => s.player.id ?? s.player.playerId
  x.setLines({ forwards: l.forwards.map((r: any) => r.map(id)), defensePairs: l.defensePairs.map((r: any) => r.map(id)), goalies: l.goalies.map(id), powerPlayUnits: l.powerPlayUnits.map((r: any) => r.map(id)), penaltyKillUnits: l.penaltyKillUnits.map((r: any) => r.map(id)) })
}
/** Take one part of his sum away from both men at the source. */
const NEUTRAL: Partial<Record<WhyTerm, (p: any) => void>> = {
  form: (p) => { p.form = 0 }, mood: (p) => { p.morale = 50 }, tired: (p) => { p.fatigue = 0 }, rust: (p) => { delete p.rustGames }, status: (p) => { delete p.squadStatus },
}

describe('why these lines', () => {
  it('writing his sums down does not change what he picks', () => {
    const roster = c.userTeam.roster.map((id: any) => c.resolve(id)), coach = c.staff.headCoach
    const args = { roster, coach, finishBar: c.leagueFinishBar(), system: c.userTeam.coachSystem ?? null }
    expect(coachSetLineup({ ...args, rng: new Rng(1), trace: emptyTrace() })).toEqual(coachSetLineup({ ...args, rng: new Rng(1) }))
  })

  it('the stated reason is the one that decided: without it the other man had the spot', () => {
    let turned = 0
    const seen = new Set<string>()
    // A room with form, moods, tired legs and roles in it, so that ability is not the whole story.
    c.userTeam.roster.forEach((id: any, i: number) => { const p = c.data.players.get(id); p.form = [4, -4, 0, 2, -2][i % 5]; p.morale = [50, 20, 90][i % 3]; p.fatigue = i % 7 === 0 ? 75 : 5; if (i % 6 === 0) p.squadStatus = 'keyPlayer'; else delete p.squadStatus })
    c.coachSetLines()
    const h = { ...c.whyHost(), memo: c.phone.lines, lines: c.phone.lines.now, yours: false }
    const trace = c.phone.lines.trace
    const roster = c.userTeam.roster.map((id: any) => c.resolve(id))
    const terms = ['rating', 'lean', 'eye', 'form', 'mood', 'tired', 'rust', 'status', 'fit']
    for (const id of c.userTeam.roster as string[]) {
      const r = readWhy(h, id)
      if (!r) continue
      seen.add(r.why)
      if (!r.loser || !terms.includes(r.why)) continue
      const book = trace.ahead[r.loser] !== undefined || c.data.players.get(id).position === 'G' ? 'dress' : 'depth'
      const [a, b] = [trace[book][r.winner], trace[book][r.loser]]
      expect(sumOf(a), r.why).toBeGreaterThanOrEqual(sumOf(b))
      const k = r.why as WhyTerm
      const gap = (a[k] ?? 0) - (b[k] ?? 0)
      expect(gap, r.why).toBeGreaterThan(0)
      const others = terms.filter((x) => x !== k && sumOf(a) - sumOf(b) - ((a[x] ?? 0) - (b[x] ?? 0)) <= 0)
      const turns = sumOf(a) - sumOf(b) - gap <= 0
      expect(turns || others.length === 0, `${r.why} turns it, or nothing alone does`).toBe(true)
      // And for real: take it away from both and let him choose again.
      const off = NEUTRAL[k]
      if (!turns || !off) continue
      const again = roster.map((p: any) => { const q = structuredClone(p); if (q.id === r.winner || q.id === r.loser) off(q); return q })
      const t2 = emptyTrace()
      coachSetLineup({ roster: again, coach: c.staff.headCoach, rng: new Rng(1), finishBar: c.leagueFinishBar(), system: c.userTeam.coachSystem ?? null, trace: t2 })
      const [a2, b2] = [t2[book][r.winner], t2[book][r.loser]]
      if (a2 && b2) { expect(sumOf(b2), `${k}: ${r.loser} goes past ${r.winner}`).toBeGreaterThanOrEqual(sumOf(a2) - 1e-9); turned++ }
    }
    expect(turned).toBeGreaterThan(2)
    expect(seen.size).toBeGreaterThan(3)
  })

  it('decides between two men by what turns it', () => {
    expect(decide({ rating: 70, form: 4 }, { rating: 72, form: -1 })).toMatchObject({ first: 'form' })
    expect(decide({ rating: 80, form: 1 }, { rating: 70, form: 0 })).toMatchObject({ first: 'rating', close: false })
    expect(decide({ rating: 70 }, { rating: 69 }).close).toBe(true)
  })

  it('names the changes, tells you in his thread, tries the other man for one game and undoes his lines', () => {
    const d = make(8)
    run(d, 30)
    const l = structuredClone(d.userTeam.lines)
    ;[l.forwards[0][0], l.forwards[3][0]] = [l.forwards[3][0], l.forwards[0][0]]
    d.setLines(l)
    const mine = JSON.stringify(d.userTeam.lines)
    persist(d, d.coachSetLines())
    const w = d.getCoachWhy()
    expect(w.moves.length).toBeGreaterThan(1)
    expect(w.moves.some((m: any) => /your board|drew that|That was you/.test(m.why.join(' '))), 'they are his lines now').toBe(false)
    for (const m of w.moves) { expect(m.from).not.toBe(m.to); expect(m.why[0]).toMatch(/^[A-Z"].*[.?]$/); expect(m.why.join(' ')).not.toMatch(/[{}]|\d\d/) }
    expect(w.undo).toBe(true)
    d.phoneWhy()
    d.phoneWhy(w.moves[0].id)
    const msgs = d.phone.threads.find((t: any) => t.id === 'coach').msgs
    expect(msgs.filter((m: any) => m.by === 'me').length).toBe(2)
    d.undoCoachLines()
    expect(JSON.stringify(d.userTeam.lines)).toBe(mine)

    // (about even is not something every room has every night: the first day it does)
    let close: any
    for (let k = 0; k < 30 && !close; k++) {
      persist(d, d.coachSetLines())
      close = Object.entries(d.getCoachWhy().spots).find(([, s]: any) => s.try)
      if (!close) d.step()
    }
    expect(close).toBeTruthy()
    d.coachTry(close[0], true)
    const r = d.phone.coach.rules[0]
    expect(r.playerId).toBe(close[1].try.id)
    const gp = d.userGamesPlayed()
    for (let i = 0; i < 10 && d.userGamesPlayed() === gp; i++) d.step()
    d.step()
    expect(d.phone.coach.rules).toHaveLength(0)
  }, 60_000)

  it('has three ways to say each reason', () => {
    const by = new Map<string, number>()
    for (const v of WHY) by.set(JSON.stringify(v.conditions), (by.get(JSON.stringify(v.conditions)) ?? 0) + 1)
    for (const [k, n] of by) expect(n, k).toBeGreaterThanOrEqual(3)
  })
})
