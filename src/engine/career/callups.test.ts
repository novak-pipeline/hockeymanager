/**
 * Lineup holes: an injury produces a call-up, not a double-shift, on every club
 * and on every path to puck drop. The harness (callups.harness.test.ts) measures
 * the league; these pin each rule.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { LeagueData } from '@data/generate'
import type { Player, PlayerId, Team, TeamId } from '@domain'
import { MAX_ROSTER_SIZE, capUsedFor, leagueMinSalary } from '@engine/league/contracts'
import { repairLines } from '@engine/league/lineup'
import { renderTemplate, type ContentVariant } from '@engine/story/contentEngine'
import {
  CALLUP_CAP_POOL, CALLUP_DOWN_POOL, CALLUP_HEAD_POOL, CALLUP_STAYS_POOL, CALLUP_UP_POOL, OUT_OF_BODIES_POOL,
} from '@engine/story/inboxBeats'
import { ratedOverall } from '@engine/ratings/composites'
import { Career } from './career'
import { groupOf, pickCallup, wantedForward } from './callups'

interface Rig {
  data: LeagueData
  career: Career
  /** The private surface these rules live on. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  c: any
  user: Team
  userFarm: Team
  ai: Team
  aiFarm: Team
}

function rig(): Rig {
  const data = generateLeague({ seed: 2029 })
  const userId = data.league.teams[3]!
  const career = new Career(data, 2029, userId)
  const aiId = data.league.teams[5]!
  const user = data.teams.get(userId)!
  const ai = data.teams.get(aiId)!
  return { data, career, c: career, user, userFarm: data.teams.get(user.affiliateId!)!, ai, aiFarm: data.teams.get(ai.affiliateId!)! }
}

const hurt = (p: Player, games = 20): void => {
  p.injuryStatus = { kind: 'lowerBody', gamesRemaining: games, description: 'Knee sprain' } as Player['injuryStatus']
}
const men = (r: Rig, t: Team): Player[] => t.roster.map((id) => r.data.players.get(id)!)
const healthy = (r: Rig, t: Team): Player[] => men(r, t).filter((p) => p.injuryStatus === null)
const inGroup = (ps: Player[], g: 'F' | 'D' | 'G'): Player[] => ps.filter((p) => groupOf(p) === g)
const dressed = (t: Team): PlayerId[] => [...t.lines.forwards.flat(), ...t.lines.defensePairs.flat()]
const doubled = (t: Team): number => dressed(t).length - new Set(dressed(t)).size

/** Hurt men in the group until exactly `left` healthy remain on the roster. */
function hurtDownTo(r: Rig, t: Team, g: 'F' | 'D' | 'G', left: number): Player[] {
  const out: Player[] = []
  for (const p of inGroup(healthy(r, t), g).reverse()) {
    if (inGroup(healthy(r, t), g).length <= left) break
    hurt(p)
    out.push(p)
  }
  return out
}

/** Empty a farm of a group, into the void of another club's farm. */
function emptyFarm(r: Rig, farm: Team, g: 'F' | 'D' | 'G'): void {
  const away = r.data.teams.get(r.data.league.ahlTeams!.find((id) => id !== farm.id && id !== r.aiFarm.id && id !== r.userFarm.id) as TeamId)!
  for (const p of inGroup(men(r, farm), g)) {
    farm.roster = farm.roster.filter((id) => id !== p.id)
    away.roster.push(p.id)
  }
}

/** Depth from other clubs' farms: callUp keeps a farm's minimums for a GM's
 *  discretionary move, and these tests are about something else. */
function padFarm(r: Rig): void {
  for (const id of r.data.league.ahlTeams!) {
    if (id === r.userFarm.id) continue
    const farm = r.data.teams.get(id)!
    r.userFarm.roster.push(...farm.roster)
    farm.roster = []
  }
}

const mail = (r: Rig): Array<{ headline: string; body: string; action?: { label: string; screen: string } }> =>
  r.c.news.filter((n: { category: string; headline: string }) => n.category === 'contract' && /call|up|down|shuttle|moves|back to|returns to|out,|Out of|no .* left|short in net/i.test(n.headline))

describe('an injury produces a call-up, not a double-shift', () => {
  it('an AI club fills a defence hole from its farm, on the lines, before puck drop', () => {
    const r = rig()
    hurtDownTo(r, r.ai, 'D', 4)
    const farmBefore = r.aiFarm.roster.length
    r.c.prepareTeamsForDay()
    expect(doubled(r.ai)).toBe(0)
    expect(inGroup(healthy(r, r.ai), 'D').length).toBe(6)
    expect(r.aiFarm.roster.length).toBe(farmBefore - 2)
    for (const id of r.ai.lines.defensePairs.flat()) expect(r.data.players.get(id)!.injuryStatus).toBeNull()
  })

  it('injured men do not block a call-up: a club with a full sick bay still fills its lines', () => {
    const r = rig()
    // Twenty-eight on the roster used to be the ceiling, hurt or not.
    for (const p of inGroup(men(r, r.aiFarm), 'F').slice(0, 5)) {
      r.aiFarm.roster = r.aiFarm.roster.filter((id) => id !== p.id)
      r.ai.roster.push(p.id)
      hurt(p, 40)
    }
    expect(r.ai.roster.length).toBeGreaterThanOrEqual(MAX_ROSTER_SIZE)
    hurtDownTo(r, r.ai, 'F', 9)
    r.c.prepareTeamsForDay()
    expect(inGroup(healthy(r, r.ai), 'F').length).toBeGreaterThanOrEqual(12)
    expect(doubled(r.ai)).toBe(0)
  })

  it('does not call anyone up when a healthy scratch already covers the hole', () => {
    const r = rig()
    const f = inGroup(healthy(r, r.ai), 'F').length
    expect(f).toBeGreaterThan(12)
    hurtDownTo(r, r.ai, 'F', 12)
    const size = r.ai.roster.length
    r.c.prepareTeamsForDay()
    expect(r.ai.roster.length).toBe(size)
    expect(doubled(r.ai)).toBe(0)
  })

  it('the double-shift tier never wins while the farm has a man (fill order)', () => {
    const r = rig()
    hurtDownTo(r, r.user, 'F', 11)
    // repairLines alone, with no reach into the farm, does double a man here.
    repairLines(r.user, r.data.players)
    expect(doubled(r.user)).toBeGreaterThan(0)
    // Every puck drop runs the call-up first, and the duplicate heals.
    r.c.prepareTeamsForDay()
    expect(doubled(r.user)).toBe(0)
  })

  it('the Tactics board never shows a doubled man while the farm has one', () => {
    const r = rig()
    const start = r.c.currentDay
    // A trade, a send-down, a claim: anything that repairs lines off the game path.
    for (const p of inGroup(healthy(r, r.user), 'D').slice(2)) r.user.roster = r.user.roster.filter((id) => id !== p.id)
    repairLines(r.user, r.data.players)
    expect(doubled(r.user)).toBeGreaterThan(0)
    const view = r.career.getTactics()
    expect(view.lines.issues.filter((s) => s.includes('multiple even-strength'))).toEqual([])
    expect(doubled(r.user)).toBe(0)
    expect(r.c.currentDay).toBe(start)
  })

  it('a game day leaves the GM a whole board, not one with an injured man on it', () => {
    const r = rig()
    hurtDownTo(r, r.user, 'F', 11)
    r.career.advance(1)
    const issues = r.career.getTactics().lines.issues
    expect(issues.filter((s) => s.includes('is injured') || s.includes('multiple even-strength'))).toEqual([])
  })

  it('runs on a playoff day too', () => {
    const r = rig()
    r.c.enterPlayoffs()
    const ids = new Set<TeamId>(r.c.playoffs.rounds[0].series.flatMap((s: { highSeedTeamId: TeamId; lowSeedTeamId: TeamId }) => [s.highSeedTeamId, s.lowSeedTeamId]))
    const clubId = [...ids].find((id) => id !== r.user.id)!
    const club = r.data.teams.get(clubId)!
    hurtDownTo(r, club, 'D', 4)
    r.c.playPlayoffDay(false)
    expect(inGroup(healthy(r, club), 'D').length).toBeGreaterThanOrEqual(6)
    expect(doubled(club)).toBe(0)
  })
})

describe('position sense', () => {
  const stub = (id: string, position: Player['position'], ovr: number, salary = 800_000): Player =>
    ({ id, position, contract: { salary }, composites: new Proxy({}, { get: () => ovr }), age: 22 }) as unknown as Player

  it('a centre for a centre hole, when the farm has one', () => {
    const pool = [stub('w', 'W', 70), stub('c', 'C', 60)]
    expect(pickCallup({ pool, want: 'C', capRoom: 5e6, needsWaivers: () => false })?.id).toBe('c')
  })

  it('reads the hole off the healthy roster', () => {
    const roster = (c: number, w: number): Player[] => [
      ...Array.from({ length: c }, (_, i) => stub(`c${i}`, 'C', 60)),
      ...Array.from({ length: w }, (_, i) => stub(`w${i}`, 'W', 60)),
    ]
    expect(wantedForward(roster(3, 8))).toBe('C')
    expect(wantedForward(roster(4, 7))).toBe('W')
    expect(wantedForward(roster(4, 8))).toBeNull()
  })

  it('falls back to the best man who fits when the farm has no centre', () => {
    const pool = [stub('w1', 'W', 60), stub('w2', 'W', 70)]
    expect(pickCallup({ pool, want: 'C', capRoom: 5e6, needsWaivers: () => false })?.id).toBe('w2')
  })

  it('prefers a man who fits the cap, and takes the cheapest when nobody does', () => {
    const pool = [stub('rich', 'W', 80, 4e6), stub('fits', 'W', 60, 8e5), stub('mid', 'W', 70, 2e6)]
    expect(pickCallup({ pool, want: null, capRoom: 1e6, needsWaivers: () => false })?.id).toBe('fits')
    expect(pickCallup({ pool, want: null, capRoom: 1e5, needsWaivers: () => false })?.id).toBe('fits')
  })

  it('a waiver-exempt man wins a near-tie, because he can go back down', () => {
    const pool = [stub('vet', 'W', 62), stub('kid', 'W', 60)]
    expect(pickCallup({ pool, want: null, capRoom: 5e6, needsWaivers: (p) => p.id === 'vet' })?.id).toBe('kid')
  })
})

describe('when the regular returns', () => {
  it('the extra goes back down, and a run of injuries does not ratchet the roster', () => {
    const r = rig()
    const size = r.ai.roster.length
    for (let i = 0; i < 6; i++) {
      const out = hurtDownTo(r, r.ai, 'D', 5)
      r.c.prepareTeamsForDay()
      expect(doubled(r.ai)).toBe(0)
      for (const p of out) p.injuryStatus = null
      r.c.currentDay += 7
      r.c.prepareTeamsForDay()
    }
    expect(r.ai.roster.length).toBeLessThanOrEqual(Math.max(size, 23))
    expect(r.c.emergencyCallups.size).toBe(0)
  })

  it('an AI club with a surplus veteran exposes him on waivers rather than sending him straight down', () => {
    const r = rig()
    // One-way veteran deals at NHL money: a farm salary under the league minimum
    // is bumped onto a two-way deal the moment he is up, and two-way men need no
    // waivers, so the fixture states the contract it means.
    const vetDeal = (p: Player): Player['contract'] => ({ ...p.contract, twoWay: false, salary: Math.max(p.contract.salary, leagueMinSalary()) })
    const vets = inGroup(men(r, r.aiFarm), 'F').slice(0, 6)
    for (const p of vets) {
      p.age = 31
      p.contract = vetDeal(p)
      r.aiFarm.roster = r.aiFarm.roster.filter((id) => id !== p.id)
      r.ai.roster.push(p.id)
    }
    for (const p of men(r, r.ai)) if (p.position !== 'G') { p.age = 31; p.contract = vetDeal(p) }
    expect(healthy(r, r.ai).length).toBeGreaterThan(23)
    r.c.prepareTeamsForDay()
    expect(r.c.waiverWire.filter((w: { fromTeamId: string }) => w.fromTeamId === (r.ai.id as string)).length).toBe(1)
  })

  it('an AI club past the legal maximum conforms outright, counting healthy men only', () => {
    const r = rig()
    while (healthy(r, r.ai).length <= MAX_ROSTER_SIZE) {
      const id = r.aiFarm.roster.shift()!
      r.ai.roster.push(id)
    }
    r.c.prepareTeamsForDay()
    expect(healthy(r, r.ai).length).toBeLessThanOrEqual(MAX_ROSTER_SIZE)
  })

  it('a healthy scratch is not sent down to make room for an injured man', () => {
    const r = rig()
    while (r.ai.roster.length > 23) r.aiFarm.roster.push(r.ai.roster.pop()!)
    const hurtMen = hurtDownTo(r, r.ai, 'D', 5)
    r.c.prepareTeamsForDay()
    const active = healthy(r, r.ai).length
    expect(r.ai.roster.length).toBe(active + hurtMen.length + men(r, r.ai).filter((p) => p.injuryStatus !== null && !hurtMen.includes(p)).length)
    expect(inGroup(healthy(r, r.ai), 'F').length).toBeGreaterThanOrEqual(12)
  })
})

describe('a bare farm', () => {
  it('an AI club signs a body off the market rather than double-shift', () => {
    const r = rig()
    emptyFarm(r, r.aiFarm, 'D')
    // The cheapest kind of man the market has: last on another club's depth chart.
    const free = r.data.league.players.map((id) => r.data.players.get(id)!)
      .filter((p) => p.position === 'D' && !r.ai.roster.includes(p.id))
      .sort((a, b) => ratedOverall(a) - ratedOverall(b))[0]!
    // Anyone unsigned at the position will do; lift one off another club.
    for (const t of r.data.teams.values()) t.roster = t.roster.filter((id) => id !== free.id)
    r.c.faPool = [free.id]
    free.contract = { ...free.contract, salary: 750_000, yearsRemaining: 0 }
    free.injuryStatus = null
    delete free.rightsTeamId
    free.age = 27
    const out = hurtDownTo(r, r.ai, 'D', 5)
    expect(out.length).toBeGreaterThan(0)
    r.c.prepareTeamsForDay()
    expect(r.ai.roster).toContain(free.id)
    expect(free.contract.twoWay).toBe(true)
    expect(free.contract.yearsRemaining).toBe(1)
    expect(r.c.faPool).not.toContain(free.id)
    expect(doubled(r.ai)).toBe(0)
  })

  it('the user\'s club signs nobody: the man doubles, and the GM gets one mail with a link', () => {
    const r = rig()
    emptyFarm(r, r.userFarm, 'D')
    const contracts = new Map(men(r, r.user).map((p) => [p.id, p.contract]))
    const rosterBefore = new Set(r.user.roster)
    hurtDownTo(r, r.user, 'D', 5)
    r.c.faPool = r.data.league.players.slice(0, 40)
    r.c.prepareTeamsForDay()
    expect(r.user.roster.every((id) => rosterBefore.has(id))).toBe(true)
    for (const p of men(r, r.user)) expect(p.contract).toBe(contracts.get(p.id))
    expect(doubled(r.user)).toBeGreaterThan(0)
    const notes = r.c.news.filter((n: { action?: unknown }) => n.action)
    expect(notes.length).toBe(1)
    expect(notes[0].action.screen).toBe('squad')
    expect(notes[0].salience).toBeGreaterThanOrEqual(55)
    expect(notes[0].body).not.toMatch(/[{}]|undefined/)
    // Once per hole, not per game.
    r.c.prepareTeamsForDay()
    r.c.prepareTeamsForDay()
    expect(r.c.news.filter((n: { action?: unknown }) => n.action).length).toBe(1)
  })
})

describe('the user\'s club', () => {
  it('one short note says who came up, who for, and who went down', () => {
    const r = rig()
    // Hurt the healthy scratches first, then a man who dresses: the note names
    // the lineup spot the call-up fills, so the last man hurt must be a regular.
    const inLineup = new Set(r.user.lines.defensePairs.flat() as string[])
    const order = inGroup(healthy(r, r.user), 'D').sort((a, b) => Number(inLineup.has(a.id as string)) - Number(inLineup.has(b.id as string)))
    const out: Player[] = []
    for (const p of order) {
      if (inGroup(healthy(r, r.user), 'D').length <= 5) break
      hurt(p)
      out.push(p)
    }
    expect(inLineup.has(out[out.length - 1]!.id as string)).toBe(true)
    r.c.prepareTeamsForDay()
    const up = r.user.roster.find((id) => r.c.emergencyCallups.has(id as string))!
    const name = r.data.players.get(up)!.name
    const first = mail(r)
    expect(first.length).toBe(1)
    expect(`${first[0]!.headline} ${first[0]!.body}`).toContain(name)
    expect(first[0]!.body).toContain(out[out.length - 1]!.name)
    expect(first[0]!.body).not.toMatch(/[{}]|undefined/)
    for (const p of out) p.injuryStatus = null
    // A club doesn't fly a kid in for one game: he sits out the week first.
    r.c.prepareTeamsForDay()
    expect(r.user.roster).toContain(up)
    r.c.currentDay += 6
    r.c.prepareTeamsForDay()
    expect(r.user.roster).not.toContain(up)
    expect(r.userFarm.roster).toContain(up)
    // Still one mail: the return folded into the open note.
    const after = mail(r)
    expect(after.length).toBe(1)
    expect(after[0]!.body.split('. ').length).toBeGreaterThan(1)
    expect(after[0]!.body).toContain(name)
  })

  it('a run of injuries is one mail while the note is unread, a new one once it is read', () => {
    const r = rig()
    padFarm(r)
    for (let i = 0; i < 3; i++) {
      hurtDownTo(r, r.user, 'D', 5)
      r.c.prepareTeamsForDay()
    }
    expect(mail(r).length).toBe(1)
    r.c.news.find((n: { id: string }) => n.id === r.c.callupNote.newsId).read = true
    hurtDownTo(r, r.user, 'D', 5)
    r.c.prepareTeamsForDay()
    expect(mail(r).length).toBe(2)
  })

  it('says when a call-up takes the club over the cap', () => {
    const r = rig()
    r.user.finances.salaryCap = r.c.userCapUsed() + r.c.userDeadCap
    // Short injuries: a man out ten games and 24 days goes on LTIR and pays for his
    // call-up (see the LTIR block below), so only a short one takes the club over.
    for (const p of hurtDownTo(r, r.user, 'D', 5)) hurt(p, 4)
    r.c.prepareTeamsForDay()
    expect(mail(r)[0]!.body).toMatch(/\$\d+\.\d\d million/)
  })

  it('does not pin a cap overage on a call-up when the club was already over', () => {
    const r = rig()
    r.user.finances.salaryCap = r.c.userCapUsed() - 20_000_000
    hurtDownTo(r, r.user, 'D', 5)
    r.c.prepareTeamsForDay()
    expect(mail(r)[0]!.body).not.toMatch(/million/)
  })

  it('past the legal maximum, an exempt scratch goes down and the note says so', () => {
    const r = rig()
    padFarm(r)
    while (healthy(r, r.user).length <= MAX_ROSTER_SIZE) r.user.roster.push(r.userFarm.roster.shift()!)
    const size = healthy(r, r.user).length
    for (const p of men(r, r.user)) { p.age = 21; p.contract = { ...p.contract, twoWay: true } }
    r.c.prepareTeamsForDay()
    expect(healthy(r, r.user).length).toBeLessThan(size)
    expect(healthy(r, r.user).length).toBeLessThanOrEqual(MAX_ROSTER_SIZE)
    expect(mail(r).length).toBe(1)
  })

  it('a call-up who needs waivers stays up, and the GM is told once', () => {
    const r = rig()
    const out = hurtDownTo(r, r.user, 'D', 5)
    r.c.prepareTeamsForDay()
    const up = r.data.players.get(r.user.roster.find((id) => r.c.emergencyCallups.has(id as string))!)!
    up.age = 31
    up.contract = { ...up.contract, twoWay: false }
    for (const p of out) p.injuryStatus = null
    r.c.currentDay += 7
    r.c.prepareTeamsForDay()
    r.c.prepareTeamsForDay()
    expect(r.user.roster).toContain(up.id)
    expect(mail(r).flatMap((m) => m.body.match(/waivers/g) ?? []).length).toBe(1)
  })

  it('fillGaps: the board is touched only at the hole, and a dressed call-up stays', () => {
    const r = rig()
    r.career.setLineManagementMode('fillGaps')
    const before = structuredClone(r.user.lines)
    const victim = r.data.players.get(r.user.lines.defensePairs[1]![0]!)!
    const extras = inGroup(healthy(r, r.user), 'D').filter((p) => !before.defensePairs.flat().includes(p.id))
    for (const p of extras) hurt(p)
    hurt(victim)
    r.c.prepareTeamsForDay()
    const up = r.user.lines.defensePairs[1]![0]!
    expect(up).not.toBe(victim.id)
    expect(r.c.emergencyCallups.has(up as string)).toBe(true)
    expect(r.user.lines.forwards).toEqual(before.forwards)
    expect(r.user.lines.defensePairs[0]).toEqual(before.defensePairs[0])
    expect(r.user.lines.defensePairs[1]![1]).toBe(before.defensePairs[1]![1])
    expect(r.user.lines.defensePairs[2]).toEqual(before.defensePairs[2])
    victim.injuryStatus = null
    r.c.currentDay += 7
    r.c.prepareTeamsForDay()
    expect(r.user.roster).toContain(up)
    expect(r.user.lines.defensePairs[1]![0]).toBe(up)
  })

  it('a man the GM keeps on his own is not sent down by the AGM', () => {
    const r = rig()
    padFarm(r)
    r.user.finances.salaryCap = 500_000_000
    while (r.user.roster.length > 23) r.userFarm.roster.push(r.user.roster.pop()!)
    const extra = r.userFarm.roster.find((id) => r.data.players.get(id)!.position === 'W')!
    expect(r.career.callUp(extra as string).ok).toBe(true)
    r.c.prepareTeamsForDay()
    expect(r.user.roster).toContain(extra)
  })

  it('injured men do not fill the GM\'s roster when he calls someone up himself', () => {
    const r = rig()
    padFarm(r)
    const fill = [...r.userFarm.roster.filter((id) => r.data.players.get(id)!.position === 'D')]
    while (r.user.roster.length < MAX_ROSTER_SIZE) { const id = fill.shift()!; r.userFarm.roster = r.userFarm.roster.filter((x) => x !== id); r.user.roster.push(id) }
    r.user.finances.salaryCap = 500_000_000
    hurt(men(r, r.user)[0]!)
    const target = r.userFarm.roster.find((id) => r.data.players.get(id)!.position === 'W')!
    expect(r.career.callUp(target as string).ok).toBe(true)
  })

  it('a thin farm doesn\'t stop the GM filling a hole himself', () => {
    const r = rig()
    hurtDownTo(r, r.user, 'D', 5)
    const keep = inGroup(men(r, r.userFarm), 'D')[0]!
    for (const p of inGroup(men(r, r.userFarm), 'D')) if (p !== keep) r.userFarm.roster = r.userFarm.roster.filter((id) => id !== p.id)
    r.user.finances.salaryCap = 500_000_000
    expect(r.career.callUp(keep.id as string).ok).toBe(true)
  })
})

describe('saves', () => {
  it('a call-up in flight survives a save, and an old save loads with none', () => {
    const r = rig()
    hurtDownTo(r, r.user, 'D', 5)
    r.c.prepareTeamsForDay()
    const snap = r.career.exportSnapshot('t', new Date(0).toISOString())
    expect(snap.emergencyCallups?.length).toBeGreaterThan(0)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const back = Career.fromSnapshot(structuredClone(snap)) as any
    expect(back.emergencyCallups.size).toBe(r.c.emergencyCallups.size)
    const old = structuredClone(snap)
    delete old.emergencyCallups
    delete old.callupNote
    delete old.outOfBodies
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const legacy = Career.fromSnapshot(old) as any
    expect(legacy.emergencyCallups.size).toBe(0)
    expect(legacy.callupNote).toBeNull()
  })
})

describe('the writing', () => {
  const slots: Record<string, string> = {
    up: 'Zach Dean', for: 'Cole Caufield', forPoss: 'Cole Caufield\'s', farm: 'Laval', pos: 'winger', agm: 'Marc',
    down: 'Zach Dean', back: 'Cole Caufield', name: 'Zach Dean', over: '$0.40 million', summary: '2 up, 1 down',
    names: 'Nick Suzuki', verb: 'covers',
  }
  const pools: Array<[string, ContentVariant[]]> = [
    ['up', CALLUP_UP_POOL], ['down', CALLUP_DOWN_POOL], ['stays', CALLUP_STAYS_POOL],
    ['cap', CALLUP_CAP_POOL], ['head', CALLUP_HEAD_POOL], ['out', OUT_OF_BODIES_POOL],
  ]
  const BANNED = /\b(delve|testament|tapestry|landscape|realm|journey|navigate|underscore|showcase|foster|bolster|garner|pivotal|crucial|robust|vibrant|seamless|game-changer)\b|it's not just/i

  it.each(pools)('%s: every slot fills, nothing banned', (_n, pool) => {
    for (const v of pool) {
      for (const text of [v.text, v.text2 ?? '']) {
        const out = renderTemplate(text, slots)
        expect(out).not.toMatch(/[{}]|undefined/)
        expect(out).not.toMatch(BANNED)
      }
    }
  })

  it('siblings sit at equal depth, so no variant dominates its population', () => {
    const depth = (pool: ContentVariant[], key: string): Map<unknown, number> => {
      const m = new Map<unknown, number>()
      for (const v of pool) m.set(v.conditions?.[key], (m.get(v.conditions?.[key]) ?? 0) + 1)
      return m
    }
    for (const n of depth(CALLUP_UP_POOL, 'cover').values()) expect(n).toBeGreaterThanOrEqual(4)
    for (const n of depth(CALLUP_DOWN_POOL, 'back').values()) expect(n).toBeGreaterThanOrEqual(3)
    for (const n of depth(CALLUP_HEAD_POOL, 'shape').values()) expect(n).toBeGreaterThanOrEqual(3)
    for (const n of depth(OUT_OF_BODIES_POOL, 'grp').values()) expect(n).toBeGreaterThanOrEqual(3)
  })
})

describe('LTIR pays for an injury call-up (CONTRACTS-AUDIT What is left #4)', () => {
  it('an AI club at the cap puts its long-term injured man on LTIR, and the call-up is paid out of his hit', () => {
    const r = rig()
    const out = hurtDownTo(r, r.ai, 'D', 5)
    for (const p of out) hurt(p, 40) // ten games and 24 days, the real rule
    expect(out.length).toBeGreaterThan(0)
    // Pinned at the ceiling: no room for even the cheapest farm man.
    r.ai.finances.salaryCap = capUsedFor(r.ai, r.data.players)
    r.c.prepareTeamsForDay()
    expect(inGroup(healthy(r, r.ai), 'D').length).toBe(6)
    const onLtir = out.filter((p) => p.ltir)
    expect(onLtir.length).toBeGreaterThan(0)
    // Compliant once the relief is counted.
    expect(capUsedFor(r.ai, r.data.players) - r.c.ltirReliefFor(r.ai)).toBeLessThanOrEqual(r.ai.finances.salaryCap)
  })

  it('two weeks earn no relief: he stays on the books', () => {
    const r = rig()
    for (const p of hurtDownTo(r, r.ai, 'D', 5)) hurt(p, 15)
    r.ai.finances.salaryCap = capUsedFor(r.ai, r.data.players)
    r.c.prepareTeamsForDay()
    expect(men(r, r.ai).some((p) => p.ltir)).toBe(false)
  })

  it("the GM's club: the AGM's note says who went on LTIR and why", () => {
    const r = rig()
    padFarm(r)
    const out = hurtDownTo(r, r.user, 'D', 5)
    for (const p of out) hurt(p, 40)
    r.user.finances.salaryCap = capUsedFor(r.user, r.data.players)
    r.c.prepareTeamsForDay()
    r.c.flushCallupNote()
    expect(out.some((p) => p.ltir)).toBe(true)
    const name = out.find((p) => p.ltir)!.name
    expect(r.c.news.some((n: { body: string }) => n.body.includes(`${name} goes on long-term injured reserve`))).toBe(true)
  })
})

describe('the emergency-recall exemption (CBA): over the cap only while the club cannot dress a legal lineup', () => {
  it('a short injury at a capped-out AI club: the call-up is exempt while the hole lasts, and counts again once it is filled', () => {
    const r = rig()
    const out = hurtDownTo(r, r.ai, 'D', 5)
    for (const p of out) hurt(p, 4)
    r.ai.finances.salaryCap = capUsedFor(r.ai, r.data.players)
    r.c.prepareTeamsForDay()
    expect(inGroup(healthy(r, r.ai), 'D').length).toBe(6)
    // Over on the gross books, compliant with the exemption.
    expect(capUsedFor(r.ai, r.data.players)).toBeGreaterThan(r.ai.finances.salaryCap)
    expect(r.c.emergencyExemptFor(r.ai)).toBeGreaterThan(0)
    expect(r.c.capComplianceUsed(r.ai)).toBeLessThanOrEqual(r.ai.finances.salaryCap)
    // The injured man is back: the exemption ends with the emergency.
    for (const p of out) p.injuryStatus = null
    expect(r.c.emergencyExemptFor(r.ai)).toBe(0)
  })
})
