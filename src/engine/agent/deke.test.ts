/** Dekes go at a defender who is open to one (deke.ts; Max, 29 December). */
import { describe, expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { agentSimGame } from './agentSim'
import { dekeSkill } from './brain'
import { EXPOSED, openingOf, reachIn } from './deke'
import { makeBody, type Body } from './physics'

const league = generateLeague({ seed: 99 })
const res = (id: PlayerId): Player => league.players.get(id)!
const team = (i: number) => league.teams.get(league.league.teams[i]!)!
const man = team(0).roster.map(res).filter((p) => p.position !== 'G')
/** The carrier at (0, 10) going up ice at 22 ft/s; the defender 9 ft in front of him, backing up square to him. */
const pair = (): { c: Body; o: Body } => {
  const c = makeBody(man[0]!, 0, 10, 1)
  c.vx = 22
  const o = makeBody(man[1]!, 9, 9, -1)
  o.vx = 16
  return { c, o }
}

describe('when a defender is open', () => {
  it('a man square to him and backing up is set', () => {
    const { c, o } = pair()
    expect(openingOf(o, c, 5).open).toBeLessThan(0.2)
  })
  it('his stick missed a moment ago: away from the reach; later he has it back', () => {
    const { c, o } = pair()
    o.jabAt = 4.9
    o.jabSide = 1
    expect(openingOf(o, c, 5)).toMatchObject({ why: 'jab', side: -1 })
    expect(openingOf(o, c, 5).open).toBeGreaterThan(EXPOSED.at)
    expect(openingOf(o, c, 5.6).open).toBeLessThan(0.2)
  })
  it('standing still against speed: the outside', () => {
    const { c, o } = pair()
    o.vx = 0
    expect(openingOf(o, c, 5)).toMatchObject({ why: 'flat', side: 1 })
  })
  it('skating across: back behind him', () => {
    const { c, o } = pair()
    o.vy = 14
    const r = openingOf(o, c, 5)
    expect(r).toMatchObject({ why: 'crossing', side: -1 })
    expect(r.open).toBeGreaterThan(EXPOSED.at)
  })
  it('waits until the man is near', () => {
    const { c, o } = pair()
    o.vx = 12
    expect(reachIn(o, c)).toBeCloseTo((Math.hypot(9, 1) - 5) / 10, 1)
    o.vx = 25
    expect(reachIn(o, c)).toBe(99)
  })
})

/**
 * 60 games, in five parts so that no single test runs long. It was 12: blocks of 12 swing by about two dekes a game either way (29.3 to 35.6 over
 * ten blocks), and the limits stand near the average. The 60 games had 31.9 a game before the defenders held a tighter gap and 33.2 after (+1.3 +/-1.1).
 */
describe('in a game', () => {
  const PARTS = 5
  const G = 12
  const N = league.league.teams.length
  let played = 0
  let n = 0
  let open = 0
  let won = 0
  const tries: Array<{ s: number; n: number }> = []
  for (let part = 0; part < PARTS; part++) {
    it(`games ${part * G + 1} to ${(part + 1) * G}: every move goes to a side, a stick that missed did miss`, () => {
      for (let g = part * G; g < (part + 1) * G; g++) {
        const h = team(g % N)
        const a = team((g + 5) % N)
        const count = new Map<string, number>()
        const st = agentSimGame(h, a, res, { seed: 4100 + g }).stream as unknown as Array<Record<string, any>>
        st.forEach((e, i) => {
          if (e.type !== 'deke' || res(e.on).position === 'G') return
          n++
          if (e.success) won++
          if (e.open) open++
          count.set(e.by, (count.get(e.by) ?? 0) + 1)
          expect([1, -1]).toContain(e.exit)
          if (e.open === 'jab') {
            const jab = st.slice(Math.max(0, i - 60), i).some((q) => q.type === 'pokeCheck' && !q.success && q.by === e.on && e.t - q.t <= EXPOSED.jabS + 0.1)
            expect(jab).toBe(true)
          }
        })
        for (const id of [...h.roster, ...a.roster]) {
          const p = res(id)
          if (p.position !== 'D' && p.position !== 'G') tries.push({ s: dekeSkill({ player: p } as Body), n: count.get(id as string) ?? 0 })
        }
        played++
      }
    }, 600_000)
  }

  it('mostly open men, the poke before the move, and the best hands try the most', () => {
    expect(played).toBe(PARTS * G)
    tries.sort((x, y) => y.s - x.s)
    const q = Math.floor(tries.length / 4)
    const sum = (xs: typeof tries): number => xs.reduce((s, x) => s + x.n, 0)
    console.log(`dekes ${(n / played).toFixed(1)} a game, ${((100 * won) / n).toFixed(0)}% won, ${((100 * open) / n).toFixed(0)}% at an open man`)
    expect(n / played).toBeGreaterThan(14)
    expect(n / played).toBeLessThan(34)
    expect(open / n).toBeGreaterThan(0.6)
    expect(won / n).toBeGreaterThan(0.35)
    expect(won / n).toBeLessThan(0.65)
    expect(sum(tries.slice(0, q))).toBeGreaterThan(4 * sum(tries.slice(-q)))
  })
})
