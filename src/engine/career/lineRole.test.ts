/**
 * The GM's role & duty lever end to end (docs/ROLES.md): setLineRole's
 * reactions, the inbox talk, the order after a refusal, the profile view, the
 * resolver both sims read, and that old saves (no roles) load as natural.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { naturalRole, ROLE_PRESTIGE, rolesFor } from '@engine/league/roles'
import { roleChangeReaction } from '@engine/league/roleTalk'
import type { Player, SkaterRole } from '@domain'

function makeCareer(seed: number): { career: Career; c: any } {
  const data = generateLeague({ seed })
  const career = new Career(data, seed, data.league.teams[0]!)
  return { career, c: career as any }
}

const skatersOf = (c: any): Player[] =>
  (c.userTeam.roster as string[]).map((id) => c.data.players.get(id)).filter((p: Player) => p.position !== 'G')

/** A (player, role) pair whose deterministic reaction is `want`. */
function findReaction(c: any, want: string): { p: Player; role: SkaterRole } | null {
  for (const p of skatersOf(c)) {
    const nat = naturalRole(p)!
    for (const role of rolesFor(p)) {
      if (role === nat) continue
      if (roleChangeReaction(p, role, c.year).reaction === want) return { p, role }
    }
  }
  return null
}

describe('setLineRole', () => {
  it('a sideways move is just done, and the role reaches the sim resolver', () => {
    const { c } = makeCareer(311)
    const hit = findReaction(c, 'accepts')!
    expect(hit).not.toBeNull()
    const before = c.storyResolve()(hit.p.id).composites
    const r = c.setLineRole(hit.p.id, hit.role)
    expect(r).toMatchObject({ ok: true, result: 'accepts' })
    expect(hit.p.lineRole).toBe(hit.role)
    const after = c.storyResolve()(hit.p.id).composites
    expect(after).not.toEqual(before)
    // Back to natural clears it.
    expect(c.setLineRole(hit.p.id, null)).toMatchObject({ ok: true, result: 'applied' })
    expect(hit.p.lineRole).toBeUndefined()
  })

  it('a move up the pecking order pleases him once a season', () => {
    const { c } = makeCareer(312)
    const hit = findReaction(c, 'pleased')!
    expect(hit).not.toBeNull()
    hit.p.morale = 60
    c.setLineRole(hit.p.id, hit.role)
    expect(hit.p.morale).toBe(63)
    c.setLineRole(hit.p.id, null)
    c.setLineRole(hit.p.id, hit.role)
    expect(hit.p.morale).toBe(63)
  })

  it('a proud man wants a word: the talk lands in the inbox and resolves', () => {
    let c: any = null
    let hit: { p: Player; role: SkaterRole } | null = null
    for (let seed = 313; seed < 330 && !hit; seed++) { c = makeCareer(seed).c; hit = findReaction(c, 'talk') }
    if (!hit) throw new Error('no proud man in 17 rosters')
    const r = c.setLineRole(hit.p.id, hit.role)
    expect(r.result).toBe('talk')
    expect(hit.p.lineRole).toBeUndefined()
    const open = c.interactions.filter((i: any) => i.kind === 'roleChange' && i.status === 'open' && i.playerId === hit.p.id)
    expect(open).toHaveLength(1)
    expect(open[0].message.length).toBeGreaterThan(20)
    expect(c.getPlayer(hit.p.id).lineRole.talkPending).toBe(true)
    // Asking again replaces, never stacks.
    c.setLineRole(hit.p.id, hit.role)
    expect(c.interactions.filter((i: any) => i.kind === 'roleChange' && i.status === 'open' && i.playerId === hit.p.id)).toHaveLength(1)
    const id = c.interactions.find((i: any) => i.kind === 'roleChange' && i.status === 'open' && i.playerId === hit.p.id).id
    c.respondToInteraction(id, 'insist')
    expect(hit.p.lineRole).toBe(hit.role)
    expect(c.interactions.find((i: any) => i.id === id).status).toBe('resolved')
  })

  it('a flat no keeps his role; asking again the same season is an order with a morale cost', () => {
    let c: any = null
    let hit: { p: Player; role: SkaterRole } | null = null
    for (let seed = 314; seed < 330 && !hit; seed++) { c = makeCareer(seed).c; hit = findReaction(c, 'refuses') }
    if (!hit) {
      c = makeCareer(314).c
      // Force the case: a refusal on record makes the next ask an order.
      const p = skatersOf(c).find((q) => ROLE_PRESTIGE[naturalRole(q)!] >= 4)!
      hit = { p, role: rolesFor(p).find((r) => ROLE_PRESTIGE[r] <= 2)! }
      p.roleRefusal = { role: hit.role, year: c.year }
    } else {
      expect(c.setLineRole(hit.p.id, hit.role).result).toBe('refuses')
      expect(hit.p.lineRole).toBeUndefined()
      expect(c.getPlayer(hit.p.id).lineRole.refused).toBe(hit.role)
    }
    hit.p.morale = 70
    const r = c.setLineRole(hit.p.id, hit.role)
    expect(r.result).toBe('forced')
    expect(hit.p.lineRole).toBe(hit.role)
    expect(hit.p.morale).toBeLessThan(70)
    expect(hit.p.roleRefusal).toBeUndefined()
  })

  it('duty is set silently and support clears it', () => {
    const { c } = makeCareer(315)
    const p = skatersOf(c)[0]!
    expect(c.setLineRole(p.id, undefined, 'attack')).toMatchObject({ ok: true })
    expect(p.duty).toBe('attack')
    c.setLineRole(p.id, undefined, 'support')
    expect(p.duty).toBeUndefined()
  })

  it('only your own skaters; no goalies', () => {
    const { c } = makeCareer(316)
    const other = c.data.teams.get(c.data.league.teams[1])
    const theirs = other.roster.map((id: string) => c.data.players.get(id)).find((p: Player) => p.position !== 'G')
    expect(c.setLineRole(theirs.id, 'grinder').ok).toBe(false)
    const g = (c.userTeam.roster as string[]).map((id) => c.data.players.get(id)).find((p: Player) => p.position === 'G')
    expect(c.setLineRole(g.id, 'sniper').ok).toBe(false)
  })

  it('the profile carries the picker for his own skaters only, natural first at five stars', () => {
    const { c } = makeCareer(317)
    const p = skatersOf(c)[0]!
    const lr = c.getPlayer(p.id).lineRole
    expect(lr.natural).toBe(naturalRole(p))
    expect(lr.set).toBe(false)
    expect(lr.options[0]).toMatchObject({ natural: true, stars: 5 })
    const other = c.data.teams.get(c.data.league.teams[1])
    expect(c.getPlayer(other.roster[0]).lineRole).toBeUndefined()
  })

  it('a save without roles loads with everyone in his natural role', () => {
    const { career } = makeCareer(318)
    const snap = career.exportSnapshot('t', '2026-12-20T00:00:00.000Z')
    const json = JSON.parse(JSON.stringify(snap))
    for (const [, p] of json.leagueData.players) { delete p.lineRole; delete p.duty; delete p.roleRefusal }
    const back = Career.fromSnapshot(json) as any
    for (const p of skatersOf(back)) {
      expect(p.lineRole).toBeUndefined()
      expect(back.getPlayer(p.id).lineRole.role).toBe(naturalRole(p))
    }
  })
})
