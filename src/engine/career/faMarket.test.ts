/**
 * docs/WORK-QUEUE.md K: the Free Agents market redesign — the market reads
 * through our scouts (type, tier, stars), the camp tryout is open to any
 * unsigned free agent nobody holds (PTO or amateur tryout), it locks once camp
 * is built and opens again the next summer, and it reaches the player's
 * Actions menu.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { roleTierOf } from './offseasonNeeds'
import type { PlayerId } from '@domain'

function summerCareer(seed: number, stage: 'freeAgency' | 'preseason'): { c: Career; data: ReturnType<typeof generateLeague> } {
  const data = generateLeague({ seed })
  const c = new Career(data, seed, data.league.teams[0])
  c.startAtOffseason()
  for (let i = 0; i < 40 && c.getOffseason()?.stage !== stage; i++) {
    if (c.getDashboard().draftPending) c.autoDraft()
    else c.advanceOffseason()
  }
  expect(c.getOffseason()?.stage).toBe(stage)
  return { c, data }
}

describe('roleTierOf', () => {
  const bench = { F: [80, 78, 76, 74, 72, 70, 68, 66, 64, 62, 60, 58], D: [78, 75, 72, 69, 66, 63], G: [80, 70] }
  it('names a league depth-chart tier in words, with a filterable key', () => {
    expect(roleTierOf('F', 75, bench.F)).toEqual({ key: 'top', label: 'Top-six forward' })
    expect(roleTierOf('D', 70, bench.D)).toEqual({ key: 'middle', label: 'Second-pair defenceman' })
    expect(roleTierOf('G', 68, bench.G)).toEqual({ key: 'bottom', label: 'Backup' })
    expect(roleTierOf('F', 40, bench.F).key).toBe('fringe')
    // Never a number in the label.
    for (const o of [40, 60, 70, 85]) expect(roleTierOf('F', o, bench.F).label).not.toMatch(/\d/)
  })
})

describe('the free-agent market (item K)', () => {
  it('every market row carries a depth-chart tier, and the stars are our read', () => {
    const { c } = summerCareer(515, 'freeAgency')
    const hub = c.getFaHub()
    expect(hub.rows.length).toBeGreaterThan(20)
    for (const r of hub.rows) expect(r.roleTier?.label).toBeTruthy()
    // A man we have only glimpsed reads as a range, not a hidden number.
    expect(hub.rows.some((r) => r.scouted && r.scouted.overallHi > r.scouted.overallLo)).toBe(true)
    // Most pros are typed (the cheapest read in the game).
    const typed = hub.rows.filter((r) => r.archetype).length
    expect(typed / hub.rows.length).toBeGreaterThan(0.6)
    // The RFA list carries the tier too.
    for (const r of c.getRfaBoard().rows) expect(r.roleTier?.label).toBeTruthy()
    // The player search can be limited to the market's ids (the attribute filter).
    const ids = hub.rows.slice(0, 5).map((r) => r.playerId)
    const v = c.searchPlayers({ ids, limit: 50 })
    expect(v.total).toBe(5)
    expect(new Set(v.rows.map((r) => r.playerId))).toEqual(new Set(ids))
  })
})

describe('camp tryouts for any unsigned free agent (item K)', () => {
  it('invites are closed in season, with the reason', () => {
    const data = generateLeague({ seed: 640 })
    const c = new Career(data, 640, data.league.teams[0])
    const v = c.getCampInvites()
    expect(v.closedReason).toMatch(/season ends/)
    expect(v.available.length).toBe(0)
    const fa = c.getFaHub().rows[0]
    if (fa) expect(c.toggleCampInvite(fa.playerId).ok).toBe(false)
  })

  it('in the summer: anyone unsigned nobody holds, young men on an amateur tryout, pros on a PTO; rostered men never', () => {
    const { c, data } = summerCareer(616, 'preseason')
    const v = c.getCampInvites()
    const offered = [...v.invited, ...v.available]
    for (const r of offered) {
      const p = data.players.get(r.playerId as PlayerId)!
      expect(p.rightsTeamId ?? null).toBeNull()
      expect([...data.teams.values()].some((t) => t.roster.includes(p.id))).toBe(false)
      expect(r.kind === 'amateur' || r.kind === 'pro').toBe(true)
    }
    // Wider than the old veterans-only band.
    expect(offered.some((r) => r.age < 28)).toBe(true)
    // A rostered man has no tryout action.
    const mine = data.teams.get(data.league.teams[0])!.roster[0] as string
    expect(c.getPlayer(mine).actionFacts!.campInvite).toBeUndefined()
    expect(c.toggleCampInvite(mine).ok).toBe(false)

    // The Actions menu facts offer the invite, and the toggle answers in words.
    if (!v.locked) {
      const target = v.available[0]!
      expect(c.getPlayer(target.playerId).actionFacts!.campInvite).toMatchObject({ invited: false, open: true })
      const res = c.toggleCampInvite(target.playerId)
      expect(res.ok).toBe(true)
      expect(res.message).toMatch(/tryout/)
      expect(c.getPlayer(target.playerId).actionFacts!.campInvite?.invited).toBe(true)
      expect(c.getFaHub().rows.find((r) => r.playerId === target.playerId)?.campInvited).toBe(true)
      expect(c.toggleCampInvite(target.playerId).invited).toBe(false)
    }
  })

  it('locks while camp runs (and after a reload), then the next summer is not locked by last September', () => {
    const { c } = summerCareer(616, 'preseason')
    for (let i = 0; i < 40 && c.getTrainingCamp() === null; i++) c.advanceOffseason()
    expect(c.getTrainingCamp()).not.toBeNull()
    expect(c.getCampInvites().locked).toBe(true)
    expect(Career.fromSnapshot(c.exportSnapshot('t', '2026-09-01')).getCampInvites().locked).toBe(true)
    // Break camp: the record stays on file, but it no longer locks anything.
    let guard = 0
    while (c.getDashboard().campPending && guard++ < 12) c.advanceDay()
    expect(c.getDashboard().campPending).toBe(false)
    const v = c.getCampInvites()
    expect(v.locked).toBe(false)
    // In season the list is shut for a different reason: camp comes once a year.
    expect(v.closedReason).toMatch(/season ends/)
  })
})
