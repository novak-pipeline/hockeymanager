/** Your coach on the phone (docs/PHONE.md): the rules you give him hold in the games that are played, and cost nothing when there are none. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { ruleHolds, type LineupRuleAsk } from '@engine/league/lineupRules'
import { quickSimGame } from '@engine/quick/quickSim'
import { ratedOverall } from '@engine/ratings/composites'
import { Career } from './career'
import { readRule } from './coachDesk'

const make = (seed = 77): any => { const data = generateLeague({ seed }); return new Career(data, seed, data.league.teams[0]!) }
const strip = (x: any): string => JSON.stringify({ ...x.exportSnapshot('a', 'b'), phone: null })
/** Every game of ours, as it was dressed when the puck dropped. */
function watchGames(c: any): Array<{ lines: any; day: number }> {
  const seen: Array<{ lines: any; day: number }> = []
  const was = c.setBenchPlans.bind(c)
  c.setBenchPlans = (h: any, a: any, day: number) => {
    const undo = was(h, a, day)
    if (h === c.userTeam || a === c.userTeam) seen.push({ lines: structuredClone(c.userTeam.lines), day })
    return undo
  }
  return seen
}
const said = (c: any): string => c.phone.threads.find((t: any) => t.id === 'coach')?.msgs.map((m: any) => m.text).join('\n') ?? ''
const give = (c: any, ask: LineupRuleAsk): void => {
  c.phoneRule(ask)
  const a = c.phone.coach.asks[0]
  if (a?.kind === 'push') c.phoneAnswer(a.id, 'insist')
}
const rosterMen = (c: any, pos: string): any[] => c.userTeam.roster.map((id: string) => c.data.players.get(id)).filter((p: any) => p.position === pos && !p.injuryStatus).sort((a: any, b: any) => ratedOverall(b) - ratedOverall(a))
const holds = (c: any, lines: any, ask: LineupRuleAsk): boolean => ruleHolds(lines, ask, c.ruleCtx())
const run = (c: any, days: number): void => { const to = c.currentDay + days; for (let i = 0; i < 200 && c.currentDay < to; i++) c.step() }

describe('standing lineup rules', () => {
  it('hold for thirty days, wait out an injury, and end with a trade', () => {
    const c = make()
    run(c, 6)
    const ws = rosterMen(c, 'W')
    const low = ws[ws.length - 1]
    const ds = rosterMen(c, 'D')
    const line: LineupRuleAsk = { kind: 'line', playerId: low.id, n: 0 }
    const pair: LineupRuleAsk = { kind: 'apart', playerId: ds[0].id, mateId: ds[1].id }
    c.phoneRule(line)
    // The worst winger on the first line: he argues once, with a reason, and does it when told again.
    expect(c.phone.coach.rules).toHaveLength(0)
    expect(c.phone.coach.asks[0].kind).toBe('push')
    expect(c.getPhoneThread('coach').options.map((o: any) => o.id)).toEqual(['insist', 'leave'])
    const trust = c.phone.coach.trust
    c.phoneAnswer(c.phone.coach.asks[0].id, 'insist')
    expect(c.phone.coach.trust).toBeLessThan(trust)
    give(c, pair)
    expect(c.getLineupRules().rules).toHaveLength(2)

    const games = watchGames(c)
    run(c, 30)
    expect(games.length).toBeGreaterThan(8)
    for (const g of games) for (const ask of [line, pair]) if (c.phone.coach.rules.some((r: any) => r.kind === ask.kind && !r.pausedOn)) expect(holds(c, g.lines, ask), `${ask.kind} day ${g.day}`).toBe(true)

    // Hurt: it waits, he says so, and somebody else takes the spot.
    low.injuryStatus = { kind: 'upperBody', gamesRemaining: 4, severity: 'minor', description: 'upper body' }
    const n = games.length
    c.step()
    const rule = (): any => c.phone.coach.rules.find((r: any) => r.kind === 'line')
    for (let i = 0; i < 4 && games.length === n; i++) c.step()
    expect(rule().paused).toBe('hurt')
    expect(said(c)).toMatch(/hurt/)
    expect(games[games.length - 1]!.lines.forwards.flat()).not.toContain(low.id)
    low.injuryStatus = null
    if (!c.userTeam.roster.includes(low.id)) { c.userTeam.roster.push(low.id); const farm = c.data.teams.get(c.userTeam.affiliateId); farm.roster = farm.roster.filter((x: string) => x !== low.id) }
    for (let i = 0, m = games.length; i < 8 && games.length < m + 2; i++) c.step()
    expect(rule().paused).toBeUndefined()
    expect(holds(c, games[games.length - 1]!.lines, line)).toBe(true)

    // Traded: it is over, he says so, and the other one stands.
    const other = c.data.league.teams.find((t: string) => t !== c.userTeamId)
    c.userTeam.roster = c.userTeam.roster.filter((x: string) => x !== low.id)
    c.data.teams.get(other).roster.push(low.id)
    c.step()
    expect(rule()).toBeUndefined()
    expect(c.phone.coach.rules.map((r: any) => r.kind)).toEqual(['apart'])
    expect(said(c).split('\n').slice(-3).join(' ')).toMatch(/off the list|off\.|is over/)
  }, 120_000)

  it('every kind is on the ice in the next games, whoever runs the lines', () => {
    for (const mode of ['coach', 'fillGaps']) {
      const c = make(91)
      run(c, 4)
      c.lineManagementMode = mode
      const [w, d, ce] = [rosterMen(c, 'W'), rosterMen(c, 'D'), rosterMen(c, 'C')]
      const sets: LineupRuleAsk[][] = [
        [{ kind: 'line', playerId: w[6].id, n: 1 }, { kind: 'together', playerId: ce[0].id, mateId: w[3].id }, { kind: 'pp', playerId: w[5].id, n: 0 }, { kind: 'noPk', playerId: ce[1].id }, { kind: 'line', playerId: d[5].id, n: 0 }, { kind: 'pk', playerId: d[4].id, n: 0 }],
        [{ kind: 'sit', playerId: w[0].id }, { kind: 'dress', playerId: w[w.length - 1].id }, { kind: 'noPp', playerId: ce[0].id }, { kind: 'minutes', playerId: d[d.length - 1].id }],
      ]
      const games = watchGames(c)
      for (const set of sets) {
        c.phone.coach = undefined
        for (const ask of set) give(c, ask)
        const n = games.length
        run(c, 8)
        expect(games.length).toBeGreaterThan(n + 1)
        for (const g of games.slice(n)) {
          for (const r of c.phone.coach.rules) if (!r.paused) expect(holds(c, g.lines, r), `${mode} ${r.kind} day ${g.day}`).toBe(true)
          const skaters = [...g.lines.forwards.flat(), ...g.lines.defensePairs.flat()]
          expect(new Set(skaters).size).toBe(18)
          for (const u of [...g.lines.powerPlayUnits, ...g.lines.penaltyKillUnits]) { expect(new Set(u).size).toBe(u.length); for (const x of u) expect(skaters).toContain(x) }
        }
        // The auto-lineup button obeys as well.
        const drawn = c.coachSetLines()
        const dressed = [...drawn.forwards.flat(), ...drawn.defensePairs.flat()].map((s: any) => s.player.id ?? s.player.playerId)
        for (const r of c.phone.coach.rules) if (!r.paused && (r.kind === 'sit' || r.kind === 'dress')) expect(dressed.includes(r.playerId)).toBe(r.kind === 'dress')
      }
    }
  }, 180_000)

  it('the goalie you name starts, in the quick sim and in the games you watch', () => {
    for (const watch of [false, true]) {
      const c = make(33)
      run(c, 3)
      const backup = c.userTeam.lines.goalies[1]
      give(c, { kind: 'share', playerId: backup, n: 1, of: 2 })
      const from = { gp: c.userGamesPlayed(), g: c.gp.get(backup) ?? 0 }
      // (the watched engines start lines.goalies[0]; the quick sim stands in for them here, the next test plays a real one)
      const handed: string[] = []
      // (a night he comes in for the starter counts in his games, not in his starts)
      let relief = 0
      const extra = c.creditExtraStats.bind(c)
      c.creditExtraStats = (res: any) => { relief += (res.hooks ?? []).filter((h: any) => h.in === backup).length; extra(res) }
      c.watchSim = () => (h: any, a: any, res: any, opts: any) => { handed.push((h === c.userTeam ? h : a).lines.goalies[0]); return quickSimGame(h, a, res, opts) }
      for (let i = 0; i < 60 && c.userGamesPlayed() < from.gp + 10; i++) { if (watch) c.watchRegularDay(); else c.step() }
      const games = c.userGamesPlayed() - from.gp
      expect(games).toBeGreaterThanOrEqual(10)
      expect(Math.abs((c.gp.get(backup) ?? 0) - relief - from.g - games / 2), `watch ${watch}`).toBeLessThanOrEqual(0.5)
      if (watch) expect(Math.abs(handed.filter((x) => x === backup).length - handed.length / 2)).toBeLessThanOrEqual(0.5)
      expect(c.userTeam.starterSet).toBeUndefined()
    }
  }, 180_000)

  it('and he really is in the net of a watched game', () => {
    const c = make(33)
    run(c, 3)
    const backup = c.userTeam.lines.goalies[1]
    give(c, { kind: 'share', playerId: backup, n: 1, of: 1 })
    const was = c.gp.get(backup) ?? 0
    for (let i = 0, gp = c.userGamesPlayed(); i < 8 && c.userGamesPlayed() === gp; i++) c.watchRegularDay()
    expect(c.gp.get(backup)).toBe(was + 1)
  }, 300_000)

  it('a career that never asks plays the same days, and the rules survive a save', () => {
    const a = make(5), b = make(5)
    b.followRules = () => undefined
    b.setRuledGoalie = () => () => undefined
    for (let i = 0; i < 25; i++) { a.step(); b.step(); a.getLineupRules(); a.getPhoneBook() }
    expect(strip(a)).toBe(strip(b))
    expect(a.phone.coach).toBeUndefined()
    give(a, { kind: 'dress', playerId: rosterMen(a, 'W')[3].id })
    const snap = JSON.parse(JSON.stringify(a.exportSnapshot('a', 'b')))
    expect((Career.fromSnapshot(snap) as any).phone.coach).toEqual(a.phone.coach)
    delete snap.phone
    expect((Career.fromSnapshot(snap) as any).getLineupRules().rules).toEqual([])
  }, 60_000)

  it('takes six, answers a seventh with the reason, and a new order replaces the one it contradicts', () => {
    const c = make(12)
    run(c, 3)
    const w = rosterMen(c, 'W')
    for (let i = 0; i < 6; i++) give(c, { kind: 'dress', playerId: w[i].id })
    expect(c.phone.coach.rules).toHaveLength(6)
    c.phoneRule({ kind: 'dress', playerId: w[6].id })
    expect(c.phone.coach.rules).toHaveLength(6)
    expect(said(c).split('\n').pop()).toMatch(/six|seven|Six/i)
    give(c, { kind: 'sit', playerId: w[2].id })
    expect(c.phone.coach.rules.filter((r: any) => r.playerId === w[2].id).map((r: any) => r.kind)).toEqual(['sit'])
    c.phoneRuleOff(c.phone.coach.rules[0].id)
    expect(c.phone.coach.rules).toHaveLength(5)
  }, 60_000)

  it('your own board has the last word', () => {
    const c = make(12)
    run(c, 3)
    const w = rosterMen(c, 'W')
    give(c, { kind: 'line', playerId: w[7].id, n: 0 })
    const l = structuredClone(c.userTeam.lines)
    const i = l.forwards[0].indexOf(w[7].id)
    ;[l.forwards[0][i], l.forwards[3][i]] = [l.forwards[3][i], l.forwards[0][i]]
    c.setLines(l)
    c.getTactics()
    expect(c.userTeam.lines.forwards[3]).toContain(w[7].id)
    expect(c.getLineupRules().rules[0].drawn).toBe(true)
    c.step()
    expect(c.phone.coach.rules).toHaveLength(0)
    expect(said(c)).toMatch(/board|drew/)
  }, 60_000)

  it('the reason he gives is the one in the numbers', () => {
    const c = make(12)
    run(c, 3)
    const h = c.coachHost()
    const fwd = rosterMen(c, 'W')
    for (const p of fwd) {
      const r = readRule(h, { kind: 'line', playerId: p.id, n: 0 }, [])
      if (r.reason !== 'rank' && r.reason !== 'better') continue
      const off = c.userTeam.lines.forwards[0].map((id: string) => c.data.players.get(id)).find((q: any) => r.slots.other === q.name || q.name.endsWith(` ${r.slots.other}`))
      expect(off, p.name).toBeTruthy()
      expect(h.score(off) > h.score(p)).toBe(r.reason === 'rank')
    }
  }, 60_000)

  it('the phone book has everybody in one group, with the reason when there is nothing to do', () => {
    const c = make(12)
    run(c, 3)
    const p = rosterMen(c, 'C')[0]
    p.injuryStatus = { kind: 'upperBody', gamesRemaining: 9, severity: 'minor', description: 'upper body' }
    const book = c.getPhoneBook()
    expect(new Set(book.map((b: any) => b.threadId)).size).toBe(book.length)
    for (const id of c.userTeam.roster) expect(book.some((b: any) => b.playerId === id)).toBe(true)
    expect(book.find((b: any) => b.playerId === p.id).today.k).toBe('hurt')
    expect(book.filter((b: any) => b.pinned).map((b: any) => b.threadId).slice(0, 1)).toEqual(['coach'])
    for (const b of book) expect(!!b.off, b.threadId).toBe(b.topics.length === 0 && b.threadId !== 'coach' && b.today?.k !== 'waiting')
  }, 60_000)
})
