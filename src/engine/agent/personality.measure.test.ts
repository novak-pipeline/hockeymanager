/**
 * Personality on the ice (dev only, skipped unless PERS_MEASURE=1; owner 2026-12-13: "snipers hang in the high slot,
 * physical players finish checks, stars try 1-on-1 dekes"). Player types from the existing ratings, league-relative
 * (forwards for the sniper and the star): sniper = top quarter by `composites.scoring`; physical = top quarter by
 * `composites.hitting`; star = top tenth by scoring + playmaking + puckControl. Each type against the rest, per 60
 * minutes of his own ice time: share of his offensive-zone time spent in the high slot (54-72 ft out, within 14 ft of
 * the middle), hits, and dekes put on a skater.
 *
 *   PERS_MEASURE=1 PERS_GAMES=16 npx vitest run src/engine/agent/personality.measure.test.ts
 *
 * Writes .cache/personality<-tag>.txt (PERS_TAG). PERS_SET=PERSONA.on=0 tries a value without editing source.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { it } from 'vitest'
import type { FrameEvent, Player, PlayerId } from '@domain'
import { playAbsT } from '@domain'
import { generateLeague } from '@data/generate'
import { agentSimGame } from './agentSim'
import { PERSONA } from './brain'

it.skipIf(!process.env.PERS_MEASURE)('personality: snipers, hitters, stars', () => {
  const games = Number(process.env.PERS_GAMES ?? 16)
  for (const kv of (process.env.PERS_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [obj, key] = path.split('.') as [string, string]
    const tbl = ({ PERSONA } as unknown as Record<string, Record<string, number | boolean>>)[obj]
    if (tbl && key in tbl) tbl[key] = typeof tbl[key] === 'boolean' ? v === '1' || v === 'true' : Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  const all = [...data.players.values()].filter((p) => p.position !== 'G')
  const fwd = all.filter((p) => p.position !== 'D')
  const q = (xs: number[], p: number): number => [...xs].sort((a, b) => a - b)[Math.floor(p * (xs.length - 1))]!
  const snipeCut = q(fwd.map((p) => p.composites.scoring), 0.75)
  const hitCut = q(all.map((p) => p.composites.hitting), 0.75)
  const starOf = (p: Player): number => p.composites.scoring + p.composites.playmaking + p.composites.puckControl
  const starCut = q(fwd.map(starOf), 0.9)
  const types = (p: Player): string[] => {
    const t: string[] = []
    if (p.position !== 'D' && p.composites.scoring >= snipeCut) t.push('sniper')
    if (p.composites.hitting >= hitCut) t.push('physical')
    if (p.position !== 'D' && starOf(p) >= starCut) t.push('star')
    return t
  }
  type Acc = { ice: number; oz: number; slot: number; hits: number; dekes: number }
  const acc: Record<string, Acc> = {}
  const add = (k: string, f: (a: Acc) => void): void => f((acc[k] ??= { ice: 0, oz: 0, slot: 0, hits: 0, dekes: 0 }))
  const keysFor = (p: Player, kind: 'sniper' | 'physical' | 'star'): string => (types(p).includes(kind) ? kind : 'not ' + kind) + (kind === 'physical' ? '' : '')
  const groups = ['sniper', 'physical', 'star'] as const
  for (let g = 0; g < games; g++) {
    const out = agentSimGame(team(g), team(g + 1), res, { seed: 5000 + g })
    let prev: FrameEvent | null = null
    const goalies = new Set<string>()
    for (const e of out.stream) {
      if (e.type === 'frame') {
        goalies.add(e.homeGoalie.player as string)
        goalies.add(e.awayGoalie.player as string)
        const t = playAbsT(e)
        const dt = prev ? t - playAbsT(prev) : 0
        if (prev && dt > 0.2 && dt < 0.3) {
          const homeA = Math.sign(e.awayGoalie.pos.x || 1)
          for (const [list, a] of [[e.home, homeA], [e.away, -homeA]] as const) {
            for (const s of list) {
              const p = res(s.player as PlayerId)
              if (!p) continue
              const adv = s.pos.x * 100 * a
              const puckAdv = e.puck.x * 100 * a
              for (const k of groups) {
                if (k !== 'physical' && p.position === 'D') continue
                add(keysFor(p, k), (x) => {
                  x.ice += dt
                  if (puckAdv > 25 && adv > 25) {
                    x.oz += dt
                    if (adv > 89 - 35 && adv < 89 - 17 && Math.abs(s.pos.y * 42.5) < 14) x.slot += dt
                  }
                })
              }
            }
          }
        }
        prev = e
      } else if (e.type === 'hit') {
        const p = res(e.by as PlayerId)
        if (p) for (const k of groups) if (k === 'physical' || p.position !== 'D') add(keysFor(p, k), (x) => x.hits++)
      } else if (e.type === 'deke' && e.on && !goalies.has(e.on as string)) {
        const p = res(e.by as PlayerId)
        if (p) for (const k of groups) if (k === 'physical' || p.position !== 'D') add(keysFor(p, k), (x) => x.dekes++)
      }
    }
  }
  const per60 = (n: number, s: number): string => ((n * 3600) / Math.max(1, s)).toFixed(2)
  const lines = [`games ${games} | PERSONA ${JSON.stringify(PERSONA)}`]
  for (const k of groups) {
    for (const key of [k, 'not ' + k]) {
      const x = acc[key]
      if (!x) continue
      lines.push(`${key.padEnd(13)} ice ${(x.ice / 60).toFixed(0)} min | high slot ${((100 * x.slot) / Math.max(1, x.oz)).toFixed(1)}% of his OZ time | hits/60 ${per60(x.hits, x.ice)} | dekes on a skater/60 ${per60(x.dekes, x.ice)}`)
    }
  }
  mkdirSync('.cache', { recursive: true })
  writeFileSync(join('.cache', `personality${process.env.PERS_TAG ? '-' + process.env.PERS_TAG : ''}.txt`), lines.join('\n') + '\n')
  // eslint-disable-next-line no-console
  console.log(lines.join('\n'))
}, 3_600_000)
