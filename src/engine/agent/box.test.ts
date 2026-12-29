/** Nobody in the penalty box is on the ice: from the first draw after his penalty until it is over he is in no frame, takes no draw and touches no puck. */
import { expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { agentSimGame } from './agentSim'

interface Sat { by: string; from: number; until: number; minor: boolean; team: 0 | 1; ot: boolean; pulled: boolean }

/** Every man caught out there while his penalty runs, one line per penalty. */
function onIceWhileBoxed(stream: readonly unknown[], home: ReadonlySet<string>): { bad: string[]; sat: Sat[] } {
  const ev = stream as Array<Record<string, any>>
  const abs = (e: Record<string, any>): number => (e.period - 1) * 1200 + e.t
  const bad: string[] = []
  const sat: Sat[] = []
  let open: Sat[] = []
  let waiting: Sat[] = []
  let lastPulled = [false, false]
  const seen = new Set<Sat>()
  const caught = (id: unknown, e: Record<string, any>, how: string): void => {
    for (const s of open) {
      if (s.by !== id || seen.has(s) || abs(e) <= s.from + 0.01 || abs(e) >= s.until - 0.01) continue
      seen.add(s)
      bad.push(`${how} ${s.by} P${e.period} ${e.t.toFixed(1)} (penalty at ${(s.from % 1200).toFixed(1)}${s.pulled ? ', net empty' : ''}${s.ot ? ', overtime' : ''})`)
    }
  }
  for (const e of ev) {
    if (e.type === 'penalty') {
      const s: Sat = { by: e.player, from: abs(e), until: abs(e) + e.minutes * 60, minor: e.minutes === 2, team: home.has(e.player) ? 0 : 1, ot: e.period > 3, pulled: lastPulled.some(Boolean) }
      sat.push(s)
      waiting.push(s)
    }
    if (e.type === 'faceoff') {
      open.push(...waiting)
      waiting = []
      caught(e.home, e, 'draw')
      caught(e.away, e, 'draw')
      caught(e.winner, e, 'draw')
      caught(e.loser, e, 'draw')
    }
    // a power-play goal lets the man with the least of a minor left out (a fighting major is served in full)
    if (e.type === 'goal') {
      const t = home.has(e.scorer) ? 1 : 0
      const live = [...open, ...waiting].filter((s) => s.minor && s.team === t && s.until > abs(e)).sort((a, b) => a.until - b.until)[0]
      if (live && e.strength === 'pp') live.until = abs(e)
    }
    if (e.type === 'frame') {
      lastPulled = [e.home.length > 5, e.away.length > 5]
      for (const s of [...e.home, ...e.away]) caught(s.player, e, 'frame')
      caught(e.puckCarrier, e, 'puck')
    }
    if (e.type === 'pass') caught(e.from, e, 'pass')
    if (e.type === 'shot') caught(e.shooter, e, 'shot')
  }
  return { bad, sat }
}

it('nobody in the box is on the ice', () => {
  const G = Number(process.env.BOX_GAMES ?? 40)
  const from = Number(process.env.BOX_FROM ?? 0)
  const league = generateLeague({ seed: 3 })
  const res = (id: PlayerId): Player => league.players.get(id)!
  const ids = league.league.teams
  const bad: string[] = []
  let sat = 0
  let ot = 0
  let empty = 0
  const play = (h: number, a: number, seed: number): void => {
    const home = league.teams.get(ids[h % ids.length]!)!
    const away = league.teams.get(ids[a % ids.length]!)!
    const r = onIceWhileBoxed(agentSimGame(home, away, res, { seed }).stream, new Set(home.roster as unknown as string[]))
    sat += r.sat.length
    ot += r.sat.filter((s) => s.ot).length
    empty += r.sat.filter((s) => s.pulled).length
    bad.push(...r.bad.map((b) => `seed ${seed} ${h}v${a}: ${b}`))
  }
  // Two kinds a man count does not see, both older than the test: a third penalty at three against five, and three-on-three overtime.
  play(0, 1, 21) // (the third penalty: he took and won the next draw)
  play(64, 69, 7064) // (overtime)
  for (let g = from; g < from + G; g++) play(g, g + 5, 7000 + g)
  if (process.env.BOX_LOG) console.error(`${G} games: ${sat} penalties, ${ot} in overtime, ${empty} with a net empty; caught ${bad.length}\n${bad.join('\n')}`)
  expect(bad).toEqual([])
}, 1_800_000)
