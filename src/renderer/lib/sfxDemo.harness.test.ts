/**
 * The moments of the listening page (on demand: `npm run build:sfx -- --demo`, or SFX_DEMO=1 npx vitest run <this>).
 *
 * Sims watched games, finds each kind of moment in them and writes the game around it (all events, the frames of
 * its seconds, the heat and the score as the viewer has them) to .cache/sfx-demo/scenes.json. scripts/sfx/listen.cjs
 * then plays them through the real MatchSfx and MatchSoundscape into files (an OfflineAudioContext; never a speaker).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { GameEvent, Player, PlayerId } from '@domain'
import { playAbsT } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { computeGameHeat, gameHeatAt } from '@engine/story/rivalryHeat'
import { runningOrder } from '../../render2d/broadcast/pregameScript'
import { periodBases } from '../../render2d/timeline'

const RUN = !!process.env.SFX_DEMO
const OUT = join(__dirname, '../../../.cache/sfx-demo')
type Timed = { at: number; ev: GameEvent }

/** What the page plays: `at` = the moment, `from`/`to` = the clip, in playback seconds. */
interface Want { id: string; before: number; after: number; ot?: boolean; find: (l: Timed[], home: Set<string>) => number | null }

const quietFor = (l: Timed[], a: number, b: number, types: string[]): boolean => !l.some((x) => x.at >= a && x.at <= b && types.includes(x.ev.type))
const near = (l: Timed[], at: number, after: number): GameEvent | undefined => l.find((x) => x.ev.type === 'save' && x.at >= at && x.at <= at + after)?.ev
const LOUD = ['goal', 'whistle', 'periodEnd', 'gameEnd', 'penalty', 'fight']
const best = <T extends Timed>(l: T[], score: (x: T) => number): number | null => l.length ? l.reduce((a, b) => (score(b) > score(a) ? b : a)).at : null
const shots = (l: Timed[], home: Set<string>, ours: boolean): number | null => {
  const s = l.filter((x) => x.ev.type === 'shot' && home.has(x.ev.shooter) === ours && near(l, x.at, 1.5) && quietFor(l, x.at - 6, x.at + 7, ['goal', 'periodEnd', 'gameEnd', 'fight']) && x.at > 60)
  return best(s, (x) => (x.ev.type === 'shot' ? x.ev.danger : 0))
}

const feet = (p: { x: number; y: number }): number => Math.hypot((0.89 - Math.abs(p.x)) * 100, p.y * 42.5)
/** Home passes and shots less the visitors' in the ten seconds before: a rush that builds. */
const press = (l: Timed[], home: Set<string>, at: number): number => l.filter((x) => x.at > at - 10 && x.at < at).reduce((n, x) => {
  const who = x.ev.type === 'pass' ? x.ev.from : x.ev.type === 'shot' || x.ev.type === 'missedShot' ? x.ev.shooter : null
  return who === null ? n : n + (home.has(who) ? 1 : -2)
}, 0)
const CALM = ['goal', 'whistle', 'periodEnd', 'gameEnd', 'fight', 'penalty']

const WANT: Want[] = [
  { id: 'rush', before: 12, after: 7, find: (l, h) => { const s = l.filter((x) => x.ev.type === 'shot' && h.has(x.ev.shooter) && x.ev.danger >= 0.4 && x.at > 80 && quietFor(l, x.at - 13, x.at - 0.1, CALM) && quietFor(l, x.at, x.at + 7, ['goal', 'fight', 'periodEnd']) && press(l, h, x.at) >= 4); return best(s, (x) => press(l, h, x.at)) } },
  { id: 'nearMiss', before: 5, after: 8, find: (l, h) => { const s = l.filter((x) => x.ev.type === 'missedShot' && x.ev.result === 'wide' && h.has(x.ev.shooter) && feet(x.ev.from) < 22 && x.at > 60 && quietFor(l, x.at - 6, x.at + 7, CALM)); return best(s, (x) => (x.ev.type === 'missedShot' ? -feet(x.ev.from) : 0)) } },
  { id: 'slap', before: 5, after: 6, find: (l, h) => { const s = l.filter((x) => x.ev.type === 'missedShot' && x.ev.result === 'wide' && x.ev.shotType === 'slap' && h.has(x.ev.shooter) && x.at > 60 && quietFor(l, x.at - 5, x.at + 6, CALM)); return best(s, (x) => (x.ev.type === 'missedShot' ? x.ev.speedMph ?? 0 : 0)) } },
  { id: 'quiet', before: 0, after: 16, find: (l) => { for (let t = 120; t < 1100; t += 10) if (quietFor(l, t - 4, t + 17, [...LOUD, 'missedShot']) && !l.some((x) => x.ev.type === 'shot' && x.at > t - 4 && x.at < t + 17 && x.ev.danger > 0.12)) return t; return null } },
  { id: 'chance', before: 7, after: 9, find: (l, h) => shots(l, h, true) },
  { id: 'save', before: 6, after: 9, find: (l, h) => shots(l, h, false) },
  { id: 'homeGoal', before: 6, after: 19, find: (l, h) => l.find((x) => x.ev.type === 'goal' && h.has(x.ev.scorer) && x.ev.period < 3 && x.at > 60)?.at ?? null },
  { id: 'awayGoal', before: 6, after: 13, find: (l, h) => l.find((x) => x.ev.type === 'goal' && !h.has(x.ev.scorer) && x.ev.period < 4 && x.at > 60)?.at ?? null },
  { id: 'hit', before: 5, after: 8, find: (l, h) => { const s = l.filter((x) => x.ev.type === 'hit' && h.has(x.ev.by) && (x.ev.kind === 'boards' || x.ev.kind === 'finish' || x.ev.pinned) && x.at > 60 && quietFor(l, x.at - 6, x.at + 8, ['goal', 'periodEnd', 'fight']) && quietFor(l, x.at, x.at + 5, ['whistle', 'penalty'])); const t = best(s, (x) => (x.ev.type === 'hit' ? x.ev.force ?? 0 : 0)); return t !== null && s.some((x) => x.at === t && x.ev.type === 'hit' && (x.ev.force ?? 0) >= 0.75) ? t : null } },
  { id: 'post', before: 5, after: 8, find: (l, h) => l.find((x) => x.ev.type === 'missedShot' && x.ev.result === 'post' && h.has(x.ev.shooter) && x.at > 60 && quietFor(l, x.at - 6, x.at + 7, ['goal', 'periodEnd']))?.at ?? null },
  { id: 'otWinner', before: 8, after: 24, ot: true, find: (l, h) => l.find((x) => x.ev.type === 'goal' && h.has(x.ev.scorer) && x.ev.period >= 4)?.at ?? null },
]

describe.skipIf(!RUN)('sfx demo scenes', () => {
  it('writes the moments of the listening page', () => {
    const data = generateLeague({ seed: 41 })
    const resolve = (id: PlayerId): Player => data.players.get(id)!
    const team = (i: number) => data.teams.get(data.league.teams[i]!)!
    const scenes: Array<Record<string, unknown>> = []
    const left = new Set(WANT.map((w) => w.id))
    for (let s = 1; s <= 60 && left.size; s++) {
      const home = team(s % 12), away = team(12 + (s % 11))
      const g = agentSimGame(home, away, resolve, { seed: 100 + s, intensity: 1 })
      const homeIds = new Set<string>(home.roster)
      const bases = periodBases(g.stream)
      const timed: Timed[] = g.stream.map((ev) => ({ at: playAbsT(ev, bases), ev })).sort((a, b) => a.at - b.at)
      const plays = timed.filter((x) => x.ev.type !== 'frame')
      const heat = computeGameHeat(g.stream, { sideOf: (id) => (homeIds.has(id) ? 'home' : 'away') })
      for (const w of WANT) {
        if (!left.has(w.id)) continue
        const at = w.find(plays, homeIds)
        if (at === null) continue
        left.delete(w.id)
        const from = at - w.before, to = at + w.after
        const views: Array<Record<string, unknown>> = []
        for (let t = from - 6; t <= to; t += 0.25) {
          const past = plays.filter((x) => x.at <= t), last = past[past.length - 1]?.ev ?? plays[0]!.ev
          const long = last.period >= 4 ? 300 : 1200
          // the scoreboard's clock runs on between the events
          const since = t - (past[past.length - 1]?.at ?? t), sec = Math.max(0, long - last.t - Math.min(since, 5))
          views.push({
            t, heat: gameHeatAt(heat, t), period: last.period, clock: `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`,
            homeScore: past.filter((x) => x.ev.type === 'goal' && homeIds.has(x.ev.scorer)).length, awayScore: past.filter((x) => x.ev.type === 'goal' && !homeIds.has(x.ev.scorer)).length,
          })
        }
        scenes.push({ id: w.id, at, from, to, end: timed[timed.length - 1]!.at, playoff: w.id === 'otWinner', homeIds: [...homeIds], views, stream: timed.filter((x) => x.ev.type !== 'frame' || (x.at > from - 12 && x.at < to + 1)).map((x) => ({ ...x.ev, playT: x.at })) })
      }
    }
    expect([...left]).toEqual([])
    mkdirSync(OUT, { recursive: true })
    writeFileSync(join(OUT, 'scenes.json'), JSON.stringify({ scenes, pregame: runningOrder('full', false, 7) }))
  }, 900_000)
})
