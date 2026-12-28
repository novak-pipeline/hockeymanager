/**
 * Save maker for the Steam store pictures (docs/STEAM-PAGE.md, scripts/release/store/). It plays a few years on the shipped
 * FICTIONAL league, so the tables, history, news and cards are full, then parks saves on the days the store shows.
 * Never reads a mod. Runs only when asked:
 *
 *   STORE_SAVES=<scratch dir> STORE_TEAM=SEA STORE_SEASONS=4 vitest run src/engine/career/storeSaves.harness.test.ts
 *
 * <dir>/saves is then a HOCKEY_USER_DATA folder. Then, for the film tool (scripts/dev/broadcast-film.mjs, a job's "game"):
 *
 *   STORE_SAVES=<dir> STORE_FROM=y5-playoffs STORE_SEASONS=3            that spring over again until the club wins the Cup, and on from there
 *   STORE_SAVES=<dir> STORE_FROM=y5-midseason STORE_GAMES=SJO:1,VEG:2   games at home against these clubs, by seed
 *   STORE_SAVES=<dir> STORE_FROM=y5-final-g5 STORE_GAMES=next           the save's own next game at home, on another seed until it wins the Cup
 *
 * <dir>/games/<name>.json is the game as the match screen gets it; <dir>/games.txt says what happens in it.
 */
import { describe, expect, it } from 'vitest'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

/* eslint-disable @typescript-eslint/no-explicit-any */
const OUT = process.env.STORE_SAVES ?? ''
const SEED = Number(process.env.STORE_SEED ?? 2027)
const SEASONS = Number(process.env.STORE_SEASONS ?? 4)

describe.skipIf(!OUT || !!process.env.STORE_GAMES)('store saves', () => {
  it('plays the years and parks the days', () => {
    mkdirSync(join(OUT, 'saves'), { recursive: true })
    const from = process.env.STORE_FROM
    const start = (): Career => {
      const data = generateFictionalWorld({ seed: SEED })
      const abbr = process.env.STORE_TEAM ?? 'SEA'
      return new Career(data, SEED, data.league.teams.find((id) => (data.teams.get(id) as any).abbreviation === abbr)!)
    }
    const first = 2025
    const done = new Set<string>()
    const note = (s: string): void => appendFileSync(join(OUT, 'log.txt'), `${s}\n`)
    const save = (c: Career, name: string): void => {
      if (done.has(name)) return
      done.add(name)
      writeFileSync(join(OUT, 'saves', `${name}.json`), gzipSync(JSON.stringify(c.exportSnapshot(name, new Date(Date.UTC(2027, 0, 1)).toISOString()))))
      note(`saved ${name}`)
    }
    let last = ''
    // the same spring over again, on another seed, until his club wins the Cup (a manager who has won one: a banner, a page of history)
    const lost = new Error('no Cup')
    let won = !from
    const play = (career: Career): any => runAutopilot(career, {
      seasons: SEASONS,
      source: 'fictional',
      onStep: (c) => {
        const d = c.getDashboard() as any
        const y = c.year - first + 1
        const at = `${c.year} ${c.seasonPhase}`
        if (won && at !== last) { note(`${at} ${d.userTeam?.standing?.wins}-${d.userTeam?.standing?.losses} ${Math.round(process.uptime())}s`); last = at }
        if (!won && c.seasonPhase === 'offseason') {
          const champ = (c.getDashboard() as any).championTeamName as string | null
          if (!champ?.includes((c.data.teams.get(c.userTeamId) as any).name)) throw lost
          won = true
          note(`${c.year}: won the Cup`)
        }
        if (y < 3) return
        if (c.seasonPhase === 'regularSeason') {
          if (d.day >= 70) save(c, `y${y}-midseason`)
          if (d.deadlinePending) save(c, `y${y}-deadline`)
        } else if (c.seasonPhase === 'playoffs') {
          save(c, `y${y}-playoffs`)
          const po = c.getPlayoffs() as any
          const fin = (po?.rounds ?? [])[3]?.series?.[0]
          if (fin?.involvesUser && !fin.finished) { note(`final ${c.year}: ${fin.statusLabel}`); save(c, `y${y}-final-g${fin.games.length + 1}`) }
        } else {
          const os = c.getOffseason() as any
          save(c, `y${y}-summer`)
          if (d.lotteryPending) save(c, `y${y}-lottery`)
          if (c.draftPending()) save(c, `y${y}-draft`)
          if (os?.stage === 'resign') save(c, `y${y}-resign`)
          if (os?.stage === 'freeAgency') save(c, `y${y}-free-agency`)
        }
      },
    })
    let career = start(), trace: any = null
    if (!from) trace = play(career)
    else {
      const snap = gunzipSync(readFileSync(join(OUT, 'saves', `${from}.json`))).toString('utf8')
      for (let k = 1; k <= 80 && !trace; k++) {
        done.clear()
        career = Career.fromSnapshot({ ...JSON.parse(snap), seed: SEED + 1000 * k })
        try { trace = play(career) } catch (e) { if (e !== lost) throw e; note(`try ${k}: no Cup`) }
      }
    }
    for (const s of trace.seasons) note(`${s.year}: ${s.record} ${s.playoffResult}`)
    save(career, 'end')
    expect(done.size).toBeGreaterThan(3)
  }, 7_200_000)
})

/** Maps and sets survive the file the way src/renderer/dev/broadcastHarness.tsx reads them back. */
const tag = (_k: string, v: unknown): unknown => (v instanceof Map ? { $map: [...v] } : v instanceof Set ? { $set: [...v] } : v === Infinity ? { $inf: 1 } : v)

describe.skipIf(!OUT || !process.env.STORE_GAMES)('store games', () => {
  it('plays them', () => {
    mkdirSync(join(OUT, 'games'), { recursive: true })
    const from = process.env.STORE_FROM!
    const snap = gunzipSync(readFileSync(join(OUT, 'saves', `${from}.json`))).toString('utf8')
    const abbr = (c: Career, id: string): string => (c.data.teams.get(id as any) as any).abbreviation
    const keep = (c: Career, game: any, name: string): void => {
      const ctx = c.getBroadcastContext() as any
      writeFileSync(join(OUT, 'games', `${name}.json`), JSON.stringify({ game, ctx }, tag))
      const who = (id: string): string => { const p = ctx.players[id]; return p ? `${p.name} #${p.jerseyNumber} ${p.side}` : id }
      const lines = game.stream.filter((e: any) => ['goal', 'penalty', 'fight', 'injury'].includes(e.type)).map((e: any) => `  ${e.type} p${e.period} ${Math.round(e.t)} play ${Math.round(e.playT ?? 0)} ${who(e.scorer ?? e.player ?? e.by ?? '')}`)
      appendFileSync(join(OUT, 'games.txt'), `${name}: after ${game.after ? JSON.stringify(Object.keys(game.after)) : 'nothing'}, stories ${JSON.stringify((ctx.storylines ?? []).map((s: any) => s.title))}\n${lines.join('\n')}\n`)
    }
    if (process.env.STORE_GAMES === 'next') {
      for (let k = 0; k < 40; k++) {
        const c = Career.fromSnapshot({ ...JSON.parse(snap), ...(k ? { seed: SEED + 1000 * k } : {}) })
        const game = c.watchNext() as any
        appendFileSync(join(OUT, 'games.txt'), `next, try ${k}: ${game?.after?.cup ? game.after.winner : 'not over'}\n`)
        if (game?.after?.cup && game.after.winner === 'home') { keep(c, game, `${from}-cup`); break }
      }
      return
    }
    for (const g of process.env.STORE_GAMES!.split(',')) {
      const c = Career.fromSnapshot(JSON.parse(snap))
      const [opp, seed] = g.split(':')
      const other = c.data.league.teams.find((id) => abbr(c, id) === opp)!
      keep(c, c.devExhibition(c.userTeamId, other, Number(seed), 'agent'), `${from}-${opp}-${seed}`)
    }
  }, 3_600_000)
})
