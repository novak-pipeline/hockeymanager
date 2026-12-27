/**
 * The default league is not the NHL, and its farm league is not the AHL: nothing the player can read may say so. Every
 * view the shell can ask for without arguments is walked, plus a spread of player pages.
 */
import { describe, expect, it } from 'vitest'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from './career'

/** Fields that carry a code the screens translate, not words. */
const CODE = /(^|\.)(leagueAbbr|location|tier|key|id|leagueKey|leagueId|playerId)$/

function realNames(v: unknown, path: string, out: Map<string, string>, seen = new Set<unknown>()): void {
  if (typeof v === 'string') {
    if (/\b(NHL|AHL)\b/.test(v) && !CODE.test(path)) out.set(path.replace(/\[\d+\]/g, '[]'), v)
    return
  }
  if (v === null || typeof v !== 'object' || seen.has(v)) return
  seen.add(v)
  if (Array.isArray(v)) v.forEach((x, i) => realNames(x, `${path}[${i}]`, out, seen))
  else if (v instanceof Map) for (const [k, x] of v) realNames(x, `${path}.${String(k)}`, out, seen)
  else for (const [k, x] of Object.entries(v)) realNames(x, `${path}.${k}`, out, seen)
}

function sweep(career: Career, label: string): Map<string, string> {
  const out = new Map<string, string>()
  const c = career as unknown as Record<string, (...a: unknown[]) => unknown>
  const names = Object.getOwnPropertyNames(Career.prototype).filter((n) => /^get[A-Z]/.test(n) && c[n]!.length === 0)
  for (const n of names) {
    let v: unknown
    try { v = c[n]!() } catch { continue }
    realNames(v, `${label}:${n}`, out)
  }
  const inner = career as unknown as { data: { players: Map<string, { age: number }> }; userTeam: { roster: string[] } }
  const young = [...inner.data.players].filter(([, p]) => p.age <= 20).map(([id]) => id)
  for (const id of [...inner.userTeam.roster.slice(0, 12), ...young.slice(0, 40), ...young.slice(-40)]) {
    realNames(career.getPlayer(id), `${label}:getPlayer`, out)
  }
  return out
}

describe('the default league never calls itself the NHL', () => {
  it('in any view, in the summer, at camp and in season', () => {
    const data = generateFictionalWorld({ seed: 311 })
    const career = new Career(data, 311, data.league.teams[4]!)
    career.startAtOffseason()
    const found = new Map(sweep(career, 'summer'))
    for (let i = 0; i < 80 && career.seasonPhase !== 'regularSeason'; i++) {
      if (career.getDashboard().draftPending) career.autoDraft()
      else career.advanceOffseason()
    }
    for (const [k, v] of sweep(career, 'camp')) found.set(k, v)
    for (let i = 0; i < 60; i++) career.advanceDay()
    for (const [k, v] of sweep(career, 'season')) found.set(k, v)
    expect([...found].map(([k, v]) => `${k}: ${v.slice(0, 160)}`)).toEqual([])
  }, 1_200_000)
})
