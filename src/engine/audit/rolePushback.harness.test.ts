/**
 * Gated (ROLE_AUDIT=1): how often players push back on a role change, over
 * every skater in three generated leagues (docs/ROLES.md numbers).
 */
import { describe, it } from 'vitest'
import { ratedOverall } from '@engine/ratings/composites'
import { appendFileSync } from 'node:fs'
import { generateLeague } from '@data/generate'
import { naturalRole, ROLE_PRESTIGE, rolesFor } from '@engine/league/roles'
import { roleChangeReaction } from '@engine/league/roleTalk'

describe.skipIf(process.env.ROLE_AUDIT !== '1')('role pushback rates', () => {
  it('counts reactions by move kind and player group', () => {
    const tally: Record<string, Record<string, number>> = {}
    const add = (k: string, r: string) => { (tally[k] ??= { n: 0 }); tally[k]!.n!++; tally[k]![r] = (tally[k]![r] ?? 0) + 1 }
    for (const seed of [11, 22, 33]) {
      const data = generateLeague({ seed })
      for (const p of data.players.values()) {
        if (p.position === 'G' || !p.ratings) continue
        const nat = naturalRole(p)
        if (!nat) continue
        for (const to of rolesFor(p)) {
          if (to === nat) continue
          const step = ROLE_PRESTIGE[nat] - ROLE_PRESTIGE[to]
          const move = step > 0 ? `down${Math.min(step, 3)}` : step < 0 ? 'up' : 'sideways'
          const r = roleChangeReaction(p, to, 2026).reaction
          add('all', r); add(move, r)
          if (step > 0) {
            add(p.age <= 23 ? 'down: age<=23' : p.age >= 30 ? 'down: age>=30' : 'down: 24-29', r)
            if (ratedOverall(p) >= 76) add('down: star (76+)', r)
          }
        }
      }
    }
    const lines = Object.entries(tally).map(([k, v]) => {
      const n = v.n!
      const pct = (x: string) => (((v[x] ?? 0) / n) * 100).toFixed(1)
      return `${k.padEnd(18)} n=${String(n).padStart(6)}  pleased ${pct('pleased')}%  accepts ${pct('accepts')}%  talk ${pct('talk')}%  refuses ${pct('refuses')}%`
    })
    if (process.env.ROLE_OUT) appendFileSync(process.env.ROLE_OUT, lines.join('\n') + '\n')
  }, 600_000)
})
