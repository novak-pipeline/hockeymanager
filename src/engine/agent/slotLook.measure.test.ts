/**
 * What a man does with a good look in the slot (owner 2026-12-14, 2026-12-22: "a great position in the slot and pass it backwards
 * instead of just shooting"). src/engine/analysis/slotLook.ts draws the looks from the picture; this counts what became of them and,
 * with the engine's own reads (AgentTelemetry.read), what the option he chose was up against.
 *
 *   SLOT_MEASURE=1 SLOT_GAMES=48 [SLOT_TAG=x] [SLOT_SET=TABLE.key=v,...] npx vitest run src/engine/agent/slotLook.measure.test.ts
 *
 * Writes .cache/slot-<tag>.txt.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { LOOK, type LookEnd, type SlotLook, lookSplit, slotLooks } from '@engine/analysis/slotLook'
import { passShape } from '@engine/full/passShape'
import * as sim from './agentSim'
import * as brain from './brain'
import { emptyAgentTelemetry } from './telemetry'
import type { CarrierRead } from './world'

it.skipIf(!process.env.SLOT_MEASURE)('good looks in the slot: what he did with them, and why', () => {
  const games = Number(process.env.SLOT_GAMES ?? 24)
  for (const kv of (process.env.SLOT_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [tn, k] = path.split('.') as [string, string]
    const t = ({ ...sim, ...brain } as unknown as Record<string, Record<string, number | boolean>>)[tn]
    if (!t || !(k in t)) throw new Error(`unknown ${path}`)
    t[k] = typeof t[k] === 'boolean' ? v === '1' : Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  const all: (SlotLook & { g: number; why?: CarrierRead; first?: CarrierRead })[] = []
  const outside: SlotLook[] = []
  const bodies: SlotLook[] = []
  const smothered: SlotLook[] = []
  const un: number[] = new Array(8).fill(0)
  const E = [0, 8, 15, 22, 30, 40, 55, 75, 999]
  const n: Record<string, number> = {}
  const inc = (k: string, by = 1): void => void (n[k] = (n[k] ?? 0) + by)
  const dist: Record<string, [number, number, number]> = {}
  let xgSum = 0
  for (let g = 0; g < games; g++) {
    const tm = emptyAgentTelemetry()
    const reads: CarrierRead[] = []
    tm.read = (r) => void reads.push(r)
    const out = sim.agentSimGame(team(g), team(g + 1), res, { seed: 5000 + g, agentTelemetry: tm })
    const ps = passShape(out.stream)
    inc('oz', ps.ozPasses)
    inc('ozBack', ps.ozBackward)
    let last = ''
    for (const e of out.stream) {
      if (e.type === 'pass') { inc('pass'); if (e.completed) inc('passOk') }
      if (e.type === 'goal') { inc('goal'); if (e.strength === 'pp') inc('ppGoal'); if (e.strength === 'en') inc('en'); if (last) dist[last]![2]++ }
      if (e.type === 'shot' || e.type === 'missedShot' || e.type === 'blockedShot') {
        inc(e.type)
        if (e.type !== 'blockedShot') {
          const ud = Math.hypot(89 - Math.abs(e.from.x) * 100, e.from.y * 42.5)
          un[E.findIndex((_, i) => ud < E[i + 1]!)]!++
        }
        const d = e.type === 'shot' ? Math.hypot(89 - Math.abs(e.from.x) * 100, e.from.y * 42.5) : -1
        if (e.type === 'shot') {
          const k = d < 15 ? '0-15' : d < 25 ? '15-25' : d < 35 ? '25-35' : d < 45 ? '35-45' : '45+'
          const r = (dist[k] ??= [0, 0, 0])
          r[0]++
          last = k
          xgSum += e.danger
          inc('type:' + (e.shotType ?? '?'))
          if (res(e.shooter as PlayerId)?.position === 'D') inc('dShot')
        }
      }
    }
    outside.push(...slotLooks(out.stream, { ...LOOK, ft: 42, outFt: 47 }).filter((l) => l.dist >= 35))
    bodies.push(...slotLooks(out.stream, { ...LOOK, laneFt: 0 }).filter((l) => !l.clear))
    smothered.push(...slotLooks(out.stream, { ...LOOK, roomFt: 3 }).filter((l) => l.room <= LOOK.roomFt))
    for (const l of slotLooks(out.stream)) {
      const mine = reads.filter((r) => r.id === l.id && r.t >= l.playT - 0.3 && r.t <= l.endPlayT + 0.01)
      all.push({ ...l, g, why: mine[mine.length - 1], first: mine[0] })
    }
  }
  const pc = (x: number, y: number): string => `${((100 * x) / Math.max(1, y)).toFixed(1)}%`
  const ends: LookEnd[] = ['shot', 'pass forward', 'pass across', 'pass back', 'carried out', 'carried behind', 'lost']
  const row = (name: string, ls: SlotLook[]): string => {
    const s = lookSplit(ls)
    return `${name.padEnd(26)} ${(s.n / games).toFixed(1).padStart(6)} a game | ${ends.map((e) => `${e} ${pc(s.by[e], s.n)}`).join(' | ')} | WASTED (look on, back or out) ${pc(s.wasted, s.n)} | held ${s.holdS.toFixed(2)} s`
  }
  const lines = [`games ${games} ${process.env.SLOT_SET ?? ''}`, row('ALL', all)]
  lines.push(row('even strength', all.filter((l) => !l.pp)), row('man advantage', all.filter((l) => l.pp)))
  for (const h of ['pass', 'carry', 'loose'] as const) lines.push(row('came by ' + h, all.filter((l) => l.how === h)))
  for (const [a, b] of [[0, 12], [12, 20], [20, 28], [28, 35]] as const) lines.push(row(`${a}-${b} ft`, all.filter((l) => l.dist >= a && l.dist < b)))
  lines.push(row('look on 0.5 s or more', all.filter((l) => l.onS >= 0.49)))
  lines.push(row('just outside (35-42 ft)', outside), row('a body in the lane', bodies), row('a man 3-5 ft off him', smothered))
  const back = all.filter((l) => l.end === 'pass back')
  lines.push(`PASS BACK ${(back.length / games).toFixed(1)} a game: look still on ${pc(back.filter((l) => l.onAtEnd).length, back.length)}, not one a viewer agrees with ${pc(back.filter((l) => !l.agreed).length, back.length)}, mean ${(back.reduce((x, l) => x + (l.backBy ?? 0), 0) / Math.max(1, back.length)).toFixed(0)} ft back, by a D ${pc(back.filter((l) => res(l.id as PlayerId)?.position === 'D').length, back.length)}`)
  const why = (name: string, ls: typeof all): void => {
    const c: Record<string, number> = {}
    const add = (k: string): void => void (c[k] = (c[k] ?? 0) + 1)
    let sh = 0, ch = 0, q = 0
    for (const l of ls) {
      const r = l.why
      if (!r) { add('no read (committed before it opened)'); continue }
      const s = r.evs.filter((e) => e.kind === 'shoot')
      const m = Math.max(...r.evs.map((e) => e.ev))
      add(r.pp ? 'pp' : 'not pp')
      add(r.strict ? 'strict rule on' : 'strict rule OFF')
      if (!r.strict) add(r.xg < brain.SLOT_SHOOT.minXg ? `  off: xG under SLOT_SHOOT.minXg` : r.lane < brain.SLOT_SHOOT.lane ? '  off: lane' : '  off: other')
      add(r.moment >= 0.99 ? 'moment 1' : r.moment > 0 ? 'moment part' : 'moment 0')
      if (r.moment === 0) add(r.xg < brain.DANGER.minXg ? '  0: xG under DANGER.minXg' : r.lane < brain.DANGER.lane ? '  0: lane' : '  0: better ahead')
      if (s.length === 0) add('no shot on offer')
      else { q++; sh += s[0]!.ev; ch += m; if (s[0]!.ev >= m - 1e-9) add('shot WAS best (dice)') }
      add('chose ' + r.chosen)
    }
    lines.push(`WHY ${name} (${ls.length}): ${Object.entries(c).sort((x, y) => y[1] - x[1]).map(([k, x]) => `${k} ${pc(x, ls.length)}`).join(', ')} | shot worth ${(sh / Math.max(1, q)).toFixed(3)}, best ${(ch / Math.max(1, q)).toFixed(3)}`)
  }
  why('pass back', back)
  why('pass back, look on', back.filter((l) => l.onAtEnd && !l.agreed))
  why('carried out', all.filter((l) => l.end === 'carried out'))
  why('pass across', all.filter((l) => l.end === 'pass across'))
  why('lost', all.filter((l) => l.end === 'lost'))
  why('shot', all.filter((l) => l.end === 'shot'))
  const g2 = games * 2
  const x = (k: string): number => n[k] ?? 0
  lines.push(`PER TEAM: goals ${(x('goal') / g2).toFixed(2)} (en ${(x('en') / g2).toFixed(2)}, pp ${(x('ppGoal') / g2).toFixed(2)}), shots ${(x('shot') / g2).toFixed(1)}, missed ${(x('missedShot') / g2).toFixed(1)}, blocked ${(x('blockedShot') / g2).toFixed(1)}, save% ${(1 - (x('goal') - x('en')) / Math.max(1, x('shot') - x('en'))).toFixed(3)}, passes ${(x('pass') / g2).toFixed(0)} (${pc(x('passOk'), x('pass'))} complete), oz back ${(x('ozBack') / Math.max(1, x('oz'))).toFixed(3)}, D share of shots ${pc(x('dShot'), x('shot'))}, mean danger ${(xgSum / Math.max(1, x('shot'))).toFixed(3)}`)
  lines.push(`SHOTS ON GOAL BY DISTANCE: ${['0-15', '15-25', '25-35', '35-45', '45+'].map((k) => `${k} ft ${pc(dist[k]?.[0] ?? 0, x('shot'))} (${pc(dist[k]?.[2] ?? 0, dist[k]?.[0] ?? 0)} in)`).join(', ')}`)
  const nhl = [7.2, 15.6, 11.3, 12.8, 17.1, 19.4, 14.7, 2.0]
  const ut = un.reduce((p, q) => p + q, 0)
  lines.push(`UNBLOCKED ATTEMPTS BY DISTANCE, ours / NHL: ${un.map((q, i) => `${E[i]}+ ${pc(q, ut)} / ${nhl[i]}%`).join(', ')}`)
  lines.push(`TYPES: ${Object.entries(n).filter(([k]) => k.startsWith('type:')).sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k.slice(5)} ${pc(v, x('shot'))}`).join(', ')}`)
  const clock = (l: SlotLook): string => `seed ${'g' in l ? 5000 + (l as { g: number }).g : '?'} P${l.period} ${l.t.toFixed(1)}-${l.endT.toFixed(1)} s (${l.dist.toFixed(0)} ft, ${l.how}, look on ${l.onS.toFixed(1)} s)`
  const pick = (name: string, ls: typeof all): void => void lines.push(`${name}: ${[...ls].sort((p, q) => q.onS - p.onS).slice(0, 14).map(clock).join('; ')}`)
  pick('WORST PASSES BACK', back.filter((l) => l.onAtEnd && !l.agreed))
  pick('WORST CARRIES OUT', all.filter((l) => l.end === 'carried out' && l.onAtEnd))
  lines.push(`SLOT SHOTS: ${all.filter((l) => l.end === 'shot' && l.how === 'pass' && l.dist > 14 && l.holdS < 1).filter((_, i) => i % Math.max(1, Math.floor(games / 3)) === 0).slice(0, 16).map(clock).join('; ')}`)
  mkdirSync('.cache', { recursive: true })
  writeFileSync(`.cache/slot${process.env.SLOT_TAG ? '-' + process.env.SLOT_TAG : ''}.txt`, lines.join('\n') + '\n')
}, 3_600_000)
