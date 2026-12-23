/**
 * How many posted highlight clips open, by kind of play and scorer's position.
 *   CH_RUN=1 [CH_SEED=5] npx --no-install vitest run src/engine/audit/clipHit.harness.test.ts
 */
import { it } from 'vitest'
import { generateLeague } from '@data'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from '@engine/career/career'

/* eslint-disable @typescript-eslint/no-explicit-any */
it.runIf(process.env['CH_RUN'] === '1')('clips that open', () => {
  const seed = Number(process.env['CH_SEED'] ?? 5)
  const data: any = process.env['CH_WORLD'] ? generateFictionalWorld({ seed }) : generateLeague({ seed })
  const c: any = new Career(data, seed, data.league.teams[0])
  const t: Record<string, [number, number]> = {}
  const seen = new Set<string>()
  for (let i = 0; i < 26; i++) {
    c.step()
    for (const m of c.highlightDesk.moments) {
      if (seen.has(m.id) || seen.size > 90) continue
      seen.add(m.id)
      const k = `${m.kind} ${data.players.get(m.playerId)?.position} ${m.strength ?? ''} ${m.tape}`
      const row = (t[k] ??= [0, 0])
      row[1]++
      if (c.getHighlightClip(m.id)) row[0]++
    }
  }
  // The same clips asked for later, as a man scrolling back does.
  let later = 0, gone = 0
  const posted = new Set<string>(c.feedPosts.flatMap((p: any) => p.highlight?.momentIds ?? []))
  for (const id of posted) {
    const m = c.highlightDesk.moments.find((x: any) => x.id === id)
    if (!m) { gone++; continue }
    const before = c.highlightClips.get(id)
    c.highlightClips.delete(id)
    if (c.getHighlightClip(id)) { later++; continue }
    const g = c.highlightDesk.games.find(([k]: any) => k === m.gameKey)?.[1]
    const lineup = g ? (m.homeSide ? g.home : g.away) : null
    const team = data.teams.get(m.homeSide ? m.homeTeamId : m.awayTeamId)
    const men = lineup ? [...lineup.forwards.flat(), ...lineup.defensePairs.flat(), ...lineup.goalies] : []
    process.stdout.write(`CH   shut: ${m.kind} ${data.players.get(m.playerId)?.position} ${m.strength} day ${m.day}, opened that day ${before !== null}, game kept ${!!g}, in lineup ${men.includes(m.playerId)}, still on club ${team.roster.includes(m.playerId)}, others gone ${men.filter((x: string) => x && !team.roster.includes(x)).length}\n`)
  }
  process.stdout.write(`CH posted, asked for at the end: ${later} of ${posted.size - gone} open (${gone} off the desk), ${c.highlightDesk.games.length} games kept, ${(JSON.stringify(c.highlightDesk).length / 1e6).toFixed(2)} MB, ${c.feedPosts.length} posts\n`)
  const all = Object.values(t).reduce((s, r) => [s[0] + r[0], s[1] + r[1]] as [number, number], [0, 0] as [number, number])
  process.stdout.write(`CH ${process.env['CH_WORLD'] ? 'world' : 'bare'} seed ${seed}: ${all[0]} of ${all[1]} open\n`)
  for (const [k, v] of Object.entries(t).sort()) process.stdout.write(`CH   ${k}: ${v[0]}/${v[1]}\n`)
}, 900_000)
