/**
 * What the sim gives a drawn board battle (off unless BB_MEASURE=1): how many a game, how long, and while they last how far
 * the nearest two opponents are from each other and from the boards, and how fast they move. Writes BB_OUT.
 */
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { playAbsT } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { generateLeague } from '@data/generate'
import { MatchTimeline } from '@render2d/timeline'
import { nearestBoards } from './rinkShape'

it.skipIf(!process.env.BB_MEASURE)('board battles: what the sim gives', () => {
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const T = data.league.teams
  const games = Number(process.env.BB_GAMES ?? 4)
  const dur: number[] = []
  const rows: { gap: number; wall: number; wall2: number; v: number; puck: number }[] = []
  let n = 0
  let pairS = 0
  for (let g = 0; g < games; g++) {
    const home = data.teams.get(T[(g * 7) % T.length]!)!
    const away = data.teams.get(T[(g * 7 + 3) % T.length]!)!
    const out = agentSimGame(home, away, res, { seed: 7000 + g })
    const mine = new Set(home.roster.map((r) => r as string))
    const tl = new MatchTimeline(out.stream, (id) => mine.has(id as string))
    for (const ev of out.stream) {
      if (ev.type !== 'battle' || ev.kind !== 'boards' || ev.holdS) continue
      n++
      dur.push(ev.durationS)
      const t1 = playAbsT(ev)
      const in0 = new Set(ev.players as string[])
      for (let t = t1 - ev.durationS; t < t1; t += 0.1) {
        const s = tl.sampleAt(t)
        const b = tl.sampleAt(t + 0.1)
        if (!s || !b) continue
        const men = (q: typeof s): { id: string; x: number; y: number }[] => [[q.homeIds, q.home], [q.awayIds, q.away]].flatMap(([ids, pos]) => ((ids ?? []) as string[]).map((id, k) => ({ id, ...(pos as { x: number; y: number }[])[k]! })))
        const all = men(s).filter((p) => in0.has(p.id)).map((p) => ({ id: p.id, x: p.x * 100, z: p.y * 42.5 }))
        const next = new Map(men(b).map((p) => [p.id, p]))
        let best: (typeof rows)[number] | null = null
        for (const h of all) for (const a of all) {
          if (!mine.has(h.id) || mine.has(a.id)) continue
          const gap = Math.hypot(h.x - a.x, h.z - a.z)
          if (best && gap >= best.gap) continue
          const w = [nearestBoards(h.x, h.z).dist, nearestBoards(a.x, a.z).dist].sort((p, q) => p - q)
          const q = next.get(h.id)
          best = { gap, wall: w[0]!, wall2: w[1]!, v: q ? Math.hypot(q.x * 100 - h.x, q.y * 42.5 - h.z) / 0.1 : 0, puck: Math.min(Math.hypot(s.puck.x * 100 - h.x, s.puck.y * 42.5 - h.z), Math.hypot(s.puck.x * 100 - a.x, s.puck.y * 42.5 - a.z)) }
        }
        if (best) { rows.push(best); if (best.gap < 4 && best.wall < 4) pairS += 0.1 }
      }
    }
  }
  const q = (a: number[]): string => { const s = [...a].sort((x, y) => x - y); return [0.1, 0.25, 0.5, 0.75, 0.9].map((k) => s[Math.floor(k * s.length)]?.toFixed(1)).join(' / ') }
  writeFileSync(process.env.BB_OUT ?? 'bb.txt', `games ${games}, board battles a game ${(n / games).toFixed(1)}, close on the wall ${(pairS / games).toFixed(0)} s a game\nlast (s) ${q(dur)}\ngap ${q(rows.map((r) => r.gap))}\nnearer man to boards ${q(rows.map((r) => r.wall))}\nother man ${q(rows.map((r) => r.wall2))}\nspeed ${q(rows.map((r) => r.v))}\npuck ${q(rows.map((r) => r.puck))}\n`)
  expect(n).toBeGreaterThan(0)
}, 300000)
