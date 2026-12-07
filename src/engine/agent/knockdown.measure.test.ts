/**
 * Knockdown-rate measure (dev only, skipped unless KD_MEASURE=1): hits, knockdowns
 * and pins per game for a list of HIT_PHYS.downDv values, with goals, shots and
 * penalties beside them so a change that moves the scoring shows.
 *
 *   KD_MEASURE=1 KD_GAMES=12 KD_DV=11,9,8 npx vitest run src/engine/agent/knockdown.measure.test.ts
 *
 * Writes .cache/knockdown.txt (the reporter swallows console output).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { agentSimGame } from './agentSim'
import { HIT_PHYS } from './physical'

it.skipIf(!process.env.KD_MEASURE)('knockdowns per game by downDv', () => {
  const games = Number(process.env.KD_GAMES ?? 12)
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  const base = HIT_PHYS.downDv
  const lines: string[] = []
  for (const dv of (process.env.KD_DV ?? String(base)).split(',').map(Number)) {
    ;(HIT_PHYS as { downDv: number }).downDv = dv
    let hits = 0
    let kd = 0
    let pin = 0
    let goals = 0
    let shots = 0
    let pens = 0
    const kinds: Record<string, number> = {}
    for (let i = 0; i < games; i++) {
      const out = agentSimGame(team(i), team(i + 1), res, { seed: 5000 + i })
      for (const e of out.stream) {
        if (e.type === 'hit') {
          hits++
          if (e.knockdown) {
            kd++
            const k = String((e as { kind?: string }).kind ?? 'none')
            kinds[k] = (kinds[k] ?? 0) + 1
          }
          if ((e as { pinned?: boolean }).pinned) pin++
        } else if (e.type === 'goal') goals++
        else if (e.type === 'shot') shots++
        else if (e.type === 'penalty') pens++
      }
    }
    const per = (n: number, d = 1) => (n / games).toFixed(d)
    const byKind = Object.entries(kinds).map(([k, n]) => `${k} ${per(n)}`).join(', ')
    lines.push(`downDv ${dv}: per game hits ${per(hits)} knockdowns ${per(kd)} (${byKind}) pinned ${per(pin)} goals ${per(goals, 2)} shots ${per(shots)} penalties ${per(pens)}`)
  }
  ;(HIT_PHYS as { downDv: number }).downDv = base
  mkdirSync('.cache', { recursive: true })
  writeFileSync('.cache/knockdown.txt', lines.join(String.fromCharCode(10)) + String.fromCharCode(10))
}, 3_600_000)
