import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Rng } from '@engine/shared/rng'
import { processRetirements } from './offseason'

/** An old man who is certain to be near the end. */
function veterans(seed: number) {
  const data = generateLeague({ seed })
  const skaters = [...data.players.values()].filter((p) => p.position !== 'G').slice(0, 60)
  for (const p of skaters) p.age = 42
  return { data, ids: skaters.map((p) => p.id as string) }
}

describe('an extension starting this summer keeps him playing (owner, 2026-11-05)', () => {
  it('a man staying on does not retire, and the rest of the league rolls the same', () => {
    const a = veterans(5)
    const free = processRetirements({ players: a.data.players, teams: a.data.teams, year: 2027, rng: new Rng(9) })
    expect(free.retired.length).toBeGreaterThan(0)
    const target = free.retired[0] as string

    const b = veterans(5)
    const kept = processRetirements({ players: b.data.players, teams: b.data.teams, year: 2027, rng: new Rng(9), stayingOn: new Set([target]) })
    expect(kept.retired.map(String)).not.toContain(target)
    expect(b.data.players.get(free.retired[0]!)?.retiredYear).toBeUndefined()
    expect(kept.retired.map(String)).toEqual(free.retired.map(String).filter((id) => id !== target))
  })
})
