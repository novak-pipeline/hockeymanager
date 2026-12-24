/**
 * Loop audit F15: one way to name a season. The takeover summer of a 2026-27
 * database read "2025 season", "Owner sets the 2025 mandate" and "2025–2026
 * season begins".
 */
import { describe, expect, it } from 'vitest'
import { Rng } from '@engine/shared/rng'
import { setSeasonMandate } from '@engine/league/board'
import { buildPreseasonOdds } from '@engine/story/expectations'
import { managedSeasonLabel, seasonLabel } from './seasonLabel'

describe('season labels', () => {
  it('names a season "2026-27", and the summer by the season it builds toward', () => {
    expect(seasonLabel(2026)).toBe('2026-27')
    expect(seasonLabel(2099)).toBe('2099-00')
    expect(managedSeasonLabel(2026, 'regularSeason')).toBe('2026-27')
    expect(managedSeasonLabel(2026, 'playoffs')).toBe('2026-27')
    // June 2027, the summer after the 2026-27 season: the club is building for 2027-28.
    expect(managedSeasonLabel(2026, 'offseason')).toBe('2027-28')
  })

  it('the mandate and the power rankings speak the same label', () => {
    const m = setSeasonMandate({ teamStrengthRank: 5, teamsInLeague: 32, rng: new Rng(1), year: 2025, teamName: 'Pittsburgh', seasonLabel: '2026-27' })
    expect(m.newsSeed.headline).toMatch(/^Owner sets the 2026-27 mandate for Pittsburgh/)
    expect(m.newsSeed.body).not.toMatch(/\b2025\b/)
    const plain = setSeasonMandate({ teamStrengthRank: 5, teamsInLeague: 32, rng: new Rng(1), year: 2026, teamName: 'Pittsburgh' })
    expect(plain.newsSeed.headline).toMatch(/^Owner sets the 2026-27 mandate/)
    const teams = Array.from({ length: 8 }, (_, i) => ({ teamId: `t${i}`, name: `Team ${i}`, strength: 60 + i, lastYearRank: i + 1 }))
    const odds = buildPreseasonOdds({ teams: teams as never, year: 2025, rng: new Rng(2), seasonLabel: '2026-27' })
    expect(odds.newsSeeds.some((s) => s.headline.startsWith('2026-27 Power Rankings'))).toBe(true)
  })
})

describe('titles', () => {
  it('carry the spring they were won in', async () => {
    const { titleYear } = await import('./seasonLabel')
    expect(titleYear(2026)).toBe(2027)
  })

  it('and no file writes a season its own way', async () => {
    const { readdirSync, readFileSync, statSync } = await import('node:fs')
    const { join } = await import('node:path')
    const bad: string[] = []
    const walk = (dir: string): void => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f)
        if (statSync(p).isDirectory()) { walk(p); continue }
        if (!/\.tsx?$/.test(f) || /\.test\./.test(f)) continue
        readFileSync(p, 'utf8').split('\n').forEach((l, i) => {
          if (/–\$\{[^}]*(?:year|season|\by\b)[^}]*\+ ?1/i.test(l)) bad.push(`${p}:${i + 1}`)
        })
      }
    }
    for (const d of ['src/engine', 'src/renderer']) walk(d)
    expect(bad).toEqual([])
  })
})
