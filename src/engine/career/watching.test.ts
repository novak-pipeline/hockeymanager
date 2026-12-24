/**
 * Watching: the stash-and-check list (docs/LISTS-DESIGN.md).
 *
 * Max: "I just stash a ton of people on my watch list then check it every now
 * and then." So: stashing is free and uncapped, opening the list leads with
 * what changed since the last look, gone names fold away, and the whole thing
 * survives a save (old saves load, their pins fold in).
 */
import { describe, expect, it } from 'vitest'
import type { Player, PlayerId, Team, TeamId } from '@domain'
import type { ScoutingState } from '@domain/scouting'
import { generateLeague } from '@data/generate'
import { MAX_WATCH_LIST } from '@engine/league/scouting'
import { Career } from './career'

interface Internals {
  data: { players: Map<PlayerId, Player>; teams: Map<TeamId, Team>; league: { teams: TeamId[] } }
  scouting: ScoutingState
  userTeamId: TeamId
  news: Array<{ headline: string; body: string; press?: { kind: string } }>
}
const inside = (c: Career): Internals => c as unknown as Internals

function newCareer(seed = 5150): Career {
  const data = generateLeague({ seed })
  return new Career(data, seed, data.league.teams[0]!)
}

/** Players on other NHL clubs (not ours), in a stable order. */
function otherClubPlayers(c: Career, n: number): Player[] {
  const d = inside(c).data
  const out: Player[] = []
  for (const tid of d.league.teams) {
    if (tid === inside(c).userTeamId) continue
    for (const id of d.teams.get(tid)!.roster) {
      const p = d.players.get(id)
      if (p && p.position !== 'G') out.push(p)
      if (out.length >= n) return out
    }
  }
  return out
}

describe('Watching — stash freely', () => {
  it('is uncapped and costs no pin', () => {
    const c = newCareer()
    const ids = [...inside(c).data.players.keys()].slice(0, MAX_WATCH_LIST * 8).map((id) => id as string)
    for (const id of ids) expect(c.addToWatching(id).ok).toBe(true)
    const v = c.getWatching()
    expect(v.rows.length + v.gone.length).toBe(ids.length)
    expect(v.pinCount).toBe(0)
    expect(c.getScouting().watchList).toHaveLength(0)
  })

  it('toggles on and off, and a pin always lands on the list', () => {
    const c = newCareer()
    const [a, b] = otherClubPlayers(c, 2)
    expect(c.toggleWatching(a!.id as string).watching).toBe(true)
    expect(c.isOnWatching(a!.id as string)).toBe(true)
    expect(c.toggleWatching(a!.id as string).watching).toBe(false)
    expect(c.isOnWatching(a!.id as string)).toBe(false)
    c.watchPlayer(b!.id as string)
    expect(c.getWatching().rows.find((r) => r.playerId === (b!.id as string))?.pinned).toBe(true)
  })

  it('opens quiet: a fresh stash has nothing changed', () => {
    const c = newCareer()
    for (const p of otherClubPlayers(c, 20)) c.addToWatching(p.id as string)
    const v = c.getWatching()
    expect(v.changedCount).toBe(0)
    expect(v.summary).toEqual([])
    expect(v.rows.every((r) => r.changes.length === 0)).toBe(true)
  })
})

describe('Watching — what changed since you looked', () => {
  it('reports injuries, moves, new deals and the block, biggest first, until marked seen', () => {
    const c = newCareer()
    const ps = otherClubPlayers(c, 30)
    for (const p of ps) c.addToWatching(p.id as string)
    const d = inside(c).data
    const [hurt, moved, extended, blocked] = ps
    hurt!.injuryStatus = { kind: 'upperBody' as never, gamesRemaining: 18, description: 'Broken hand', totalGames: 18 }
    // Trade "moved" to another non-user club.
    const from = [...d.teams.values()].find((t) => t.roster.includes(moved!.id))!
    const to = d.teams.get(d.league.teams.find((t) => t !== from.id && t !== inside(c).userTeamId)!)!
    from.roster = from.roster.filter((id) => id !== moved!.id)
    to.roster.push(moved!.id)
    extended!.contract = { ...extended!.contract, expiryYear: extended!.contract.expiryYear + 3, yearsRemaining: extended!.contract.yearsRemaining + 3, salary: 4_250_000 }
    blocked!.tradeStatus = 'listed'

    const v = c.getWatching()
    const row = (p: Player) => v.rows.find((r) => r.playerId === (p.id as string))!
    expect(row(hurt!).changes[0]!.kind).toBe('injury')
    expect(row(hurt!).changes[0]!.text).toMatch(/broken hand, out two to three weeks/i)
    expect(row(moved!).changes.some((x) => x.kind === 'team' && x.text.includes(to.abbreviation))).toBe(true)
    expect(row(extended!).changes.some((x) => x.kind === 'contract' && /\$4\.25 million/.test(x.text))).toBe(true)
    expect(row(blocked!).changes.some((x) => x.kind === 'block')).toBe(true)
    expect(row(blocked!).triage).toBe('look')
    expect(v.changedCount).toBe(4)
    // Changed names lead the default (triage) order; quiet names sit below.
    expect(v.rows.slice(0, 4).every((r) => r.changes.length > 0)).toBe(true)
    expect(v.rows.slice(4).every((r) => r.changes.length === 0)).toBe(true)
    // The summary on top names them, one line each.
    expect(v.summary.map((s) => s.playerId)).toEqual(expect.arrayContaining([hurt, moved, extended, blocked].map((p) => p!.id as string)))
    // No hidden number in any line.
    for (const r of v.rows) for (const x of r.changes) expect(x.text).not.toMatch(/overall|rating|\(\d+\)/i)

    c.markWatchingSeen()
    const after = c.getWatching()
    expect(after.changedCount).toBe(0)
    expect(after.lastLookedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    // The injury is now the baseline: still shown as a status, not a change.
    expect(after.rows.find((r) => r.playerId === (hurt!.id as string))!.injury).toMatch(/out two to three weeks/i)
  })

  it('marks one name seen without touching the rest', () => {
    const c = newCareer()
    const [a, b] = otherClubPlayers(c, 2)
    c.addToWatching(a!.id as string); c.addToWatching(b!.id as string)
    a!.tradeStatus = 'listed'; b!.tradeStatus = 'listed'
    c.markWatchingSeen([a!.id as string])
    const v = c.getWatching()
    expect(v.rows.find((r) => r.playerId === (a!.id as string))!.changes).toHaveLength(0)
    expect(v.rows.find((r) => r.playerId === (b!.id as string))!.changes.length).toBeGreaterThan(0)
  })
})

describe('Watching — gone names fold away', () => {
  it('a retirement or a move to our own club leaves the live list, and folds for good once seen', () => {
    const c = newCareer()
    const [ret, ours, stays] = otherClubPlayers(c, 3)
    for (const p of [ret, ours, stays]) c.addToWatching(p!.id as string)
    ret!.retiredYear = 2026
    const d = inside(c).data
    const from = [...d.teams.values()].find((t) => t.roster.includes(ours!.id))!
    from.roster = from.roster.filter((id) => id !== ours!.id)
    d.teams.get(inside(c).userTeamId)!.roster.push(ours!.id)

    let v = c.getWatching()
    expect(v.rows.map((r) => r.playerId)).toEqual([stays!.id as string])
    const gone = new Map(v.gone.map((g) => [g.playerId, g]))
    expect(gone.get(ret!.id as string)!.why).toBe('Retired')
    expect(gone.get(ret!.id as string)!.canRestore).toBe(false)
    expect(gone.get(ours!.id as string)!.why).toMatch(/^Now ours/)
    expect(v.gone.every((g) => !g.folded)).toBe(true)

    c.markWatchingSeen()
    v = c.getWatching()
    expect(v.gone.every((g) => g.folded)).toBe(true)
    expect(v.changedCount).toBe(0)
    // A folded name the GM still wants comes back with a fresh baseline.
    c.addToWatching(ours!.id as string)
    v = c.getWatching()
    expect(v.rows.some((r) => r.playerId === (ours!.id as string) && r.changes.length === 0)).toBe(true)
  })
})

describe('Watching — persistence', () => {
  it('round-trips the list, the baselines and the last look', () => {
    const c = newCareer(77)
    const ps = otherClubPlayers(c, 5)
    for (const p of ps) c.addToWatching(p.id as string)
    c.markWatchingSeen()
    ps[0]!.tradeStatus = 'listed'
    const back = Career.fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('w', '2026-12-22T00:00:00.000Z'))))
    const v = back.getWatching()
    expect(v.rows).toHaveLength(5)
    expect(v.lastLookedDate).toBe(c.getWatching().lastLookedDate)
    expect(v.rows.find((r) => r.playerId === (ps[0]!.id as string))!.changes.some((x) => x.kind === 'block')).toBe(true)
  })

  it('an old save (no Watching yet) loads, and its pins and shortlist fold in quietly', () => {
    const c = newCareer(78)
    const [a, b] = otherClubPlayers(c, 2)
    c.watchPlayer(a!.id as string)
    const snap = JSON.parse(JSON.stringify(c.exportSnapshot('old', '2026-12-22T00:00:00.000Z')))
    delete snap.scouting.watching
    snap.scouting.shortlist = [b!.id as string]
    const back = Career.fromSnapshot(snap)
    const v = back.getWatching()
    expect(v.rows.map((r) => r.playerId).sort()).toEqual([a!.id as string, b!.id as string].sort())
    expect(v.changedCount).toBe(0)
  })
})

describe('Watching — the weekly inbox line', () => {
  it('is off by default and says nothing', () => {
    const c = newCareer(91)
    const ps = otherClubPlayers(c, 4)
    for (const p of ps) c.addToWatching(p.id as string)
    ps[0]!.tradeStatus = 'listed'
    c.advance(14)
    expect(c.getWatching().weeklyMail).toBe(false)
    expect(inside(c).news.some((n) => n.press?.kind === 'watchList')).toBe(false)
  })

  it('when on, sends one line for a big change and does not repeat it', () => {
    const c = newCareer(91)
    const ps = otherClubPlayers(c, 4)
    for (const p of ps) c.addToWatching(p.id as string)
    c.setWatchingMail(true)
    ps[0]!.injuryStatus = { kind: 'upperBody' as never, gamesRemaining: 60, description: 'Torn shoulder', totalGames: 60 }
    c.advance(21)
    const mails = inside(c).news.filter((n) => n.press?.kind === 'watchList')
    expect(mails.length).toBe(1)
    expect(mails[0]!.body).toContain(ps[0]!.name)
    expect(mails[0]!.body).toMatch(/torn shoulder/i)
  })
})

describe('Watching — stays quick at several hundred names', () => {
  it('builds a 500-name list fast', () => {
    const c = newCareer(12)
    const ids = [...inside(c).data.players.keys()].slice(0, 500).map((id) => id as string)
    for (const id of ids) c.addToWatching(id)
    c.getWatching() // warm
    const t0 = performance.now()
    for (let i = 0; i < 5; i++) c.getWatching()
    const per = (performance.now() - t0) / 5
    expect(per).toBeLessThan(150)
  })
})
