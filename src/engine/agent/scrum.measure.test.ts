/**
 * Scrum measure (dev only, skipped unless SCRUM_MEASURE=1): what the men in a post-whistle scrum
 * (`StoppageEvent.scrum`) do while it is on - how far each is from the nearest man of the other side, how far he
 * skates, and whether he stays on the ice.
 *
 *   SCRUM_MEASURE=1 ML_GAMES=24 npx vitest run src/engine/agent/scrum.measure.test.ts
 *
 * SCRUM_OFF=1 measures the old behaviour (AFTER_WHISTLE.hold false). Writes .cache/scrum-<SCRUM_TAG>.txt.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { AFTER_WHISTLE, agentSimGame } from './agentSim'
import { judgeScrums } from '@engine/analysis/scrums'

const q = (a: number[], p: number): string => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))]! : 0).toFixed(1)

it.skipIf(!process.env.SCRUM_MEASURE)('scrums: pair distance and distance skated', () => {
  const games = Number(process.env.ML_GAMES ?? 24)
  if (process.env.SCRUM_OFF && 'hold' in AFTER_WHISTLE) (AFTER_WHISTLE as { hold: boolean }).hold = false
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  const all = []
  for (let i = 0; i < games; i++) all.push(...judgeScrums(agentSimGame(team(i), team(i + 1), res, { seed: 5000 + i }).stream).map((r) => ({ ...r, seed: 5000 + i })))
  const men = all.flatMap((s) => s.men)
  const line = [
    `scrums ${all.length} in ${games} games (${(all.length / games).toFixed(2)} a game), men ${(men.length / Math.max(1, all.length)).toFixed(2)}, ${(all.reduce((a, s) => a + s.s, 0) / Math.max(1, all.length)).toFixed(2)} s`,
    `nearest opponent, ft (each man, every frame): p10 ${q(men.flatMap((m) => m.gaps), 0.1)} p50 ${q(men.flatMap((m) => m.gaps), 0.5)} p90 ${q(men.flatMap((m) => m.gaps), 0.9)}`,
    `  from 0.75 s in: p10 ${q(men.flatMap((m) => m.settled), 0.1)} p50 ${q(men.flatMap((m) => m.settled), 0.5)} p90 ${q(men.flatMap((m) => m.settled), 0.9)}; frames at 2-4 ft ${((100 * men.flatMap((m) => m.settled).filter((d) => d >= 2 && d <= 4.05).length) / Math.max(1, men.flatMap((m) => m.settled).length)).toFixed(0)}%`,
    `skated during it, ft a man: p10 ${q(men.map((m) => m.path), 0.1)} p50 ${q(men.map((m) => m.path), 0.5)} p90 ${q(men.map((m) => m.path), 0.9)}; from 0.75 s in p50 ${q(men.map((m) => m.settledPath), 0.5)} p90 ${q(men.map((m) => m.settledPath), 0.9)}`,
    `men off the ice before it ended: ${men.filter((m) => m.gone).length}`,
    ...all.slice(0, 40).map((s) => `  seed ${s.seed} playT ${s.t.toFixed(1)} ${s.s} s: ${s.men.map((m) => `${m.settled.length ? m.settled.map((d) => d.toFixed(1)).join('/') : '-'} (${m.path.toFixed(0)} ft)`).join(' | ')}`)
  ].join('\n')
  console.log(line)
  mkdirSync('.cache', { recursive: true })
  writeFileSync(`.cache/scrum-${process.env.SCRUM_TAG ?? 'run'}.txt`, line)
}, 3600000)
