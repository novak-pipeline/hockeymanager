/**
 * Where the shots from the slot come from (unblocked, inside 30 ft and 45 degrees): the strength, the time since the puck came over their line, how
 * it got to the shooter, and how near the nearest defender was - at the shot and when the pass left. Off unless SS is set.
 *   SS=1 [SS_GAMES=30] [SS_FROM=0] [SS_SET=TABLE.key=v,...] SS_OUT=<file.jsonl> npx vitest run src/engine/agent/slotShots.measure.test.ts
 *   SS=read SS_IN='a.jsonl;b.jsonl' SS_OUT=<file.txt> npx vitest run ...
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { FrameEvent, Player, PlayerId } from '@domain'
import { playAbsT } from '@domain/streamTime'
import { generateLeague } from '@data/generate'
import * as sim from './agentSim'
import * as brain from './brain'
import * as systems from './systems'

const MODE = process.env.SS
type Row = { g: number; before: number; won: boolean; men: string; pp: string; how: string; since: string; near: number; nearPass: number; d: number }

it.skipIf(!MODE || MODE === 'read')('slot shots', () => {
  const mods = { ...sim, ...brain, ...systems } as unknown as Record<string, Record<string, unknown>>
  for (const kv of (process.env.SS_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [t, k] = path.split('.') as [string, string]
    if (!mods[t] || !(k in mods[t]!)) throw new Error('no such setting ' + path)
    mods[t]![k] = Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const from = Number(process.env.SS_FROM ?? 0), games = Number(process.env.SS_GAMES ?? 30)
  for (let g = from; g < from + games; g++) {
    const home = data.teams.get(teams[g % teams.length]!)!, away = data.teams.get(teams[(g + 1) % teams.length]!)!
    const homeIds = new Set<string>(home.roster as string[])
    const out = sim.agentSimGame(home, away, res, { seed: 810_000 + g })
    let f: FrameEvent | null = null
    let entry = { side: false, at: -99, on: false, won: false, men: '', before: 0 }
    let hold: { id: string; at: number; x: number; y: number } | null = null
    let pass: { to: string; from: string; at: number; x: number; y: number; near: number } | null = null
    let atPass: string[] = []
    let passAt = ''
    let shot = { side: false, at: -99 }
    let draw = -99
    /** The defending side's last spell with the puck before this one: how long. */
    let spell = { side: false, at: -99, last: -99 }, before = 0
    const rows: Row[] = []
    for (const e of out.stream) {
      const at = playAbsT(e)
      if (e.type === 'frame') {
        f = e
        const id = e.puckCarrier as string | null
        if (id !== null) {
          const h = homeIds.has(id), a = (h ? 1 : -1) * (e.period % 2 === 1 ? 1 : -1)
          const x = e.puck.x * 100 * a
          if (spell.side !== h) { before = spell.last - spell.at; spell = { side: h, at, last: at } }
          spell.last = at
          if (x > 25 && (!entry.on || entry.side !== h)) {
            // (men within 30 ft of the puck or nearer the net it goes for: theirs that came along, ours that are back)
            const up = (b: { pos: { x: number } }): number => b.pos.x * 100 * a
            const atk = (h ? e.home : e.away).filter((b) => up(b) > x - 25).length, def = (h ? e.away : e.home).filter((b) => up(b) > x - 4).length
            entry = { side: h, at, on: true, won: entry.on || x > 34, before, men: `${Math.min(4, atk)} on ${Math.min(5, def)}` }
          }
          if (x < 24) entry.on = false
          if (!hold || hold.id !== id) hold = { id, at, x, y: Math.abs(e.puck.y * 42.5) }
        }
        continue
      }
      if (e.type === 'faceoff') { draw = at; entry.on = false; pass = null; hold = null }
      if (e.type === 'pass' && f) {
        const h = homeIds.has(e.from as string), a = (h ? 1 : -1) * (e.period % 2 === 1 ? 1 : -1)
        const to = (h ? f.home : f.away).find((m) => m.player === e.to)
        const near = to ? Math.min(...(h ? f.away : f.home).map((o) => Math.hypot((o.pos.x - to.pos.x) * 100, (o.pos.y - to.pos.y) * 42.5))) : -1
        if (to) passAt = `${(to.pos.x * 100 * a).toFixed(0)},${(to.pos.y * 42.5).toFixed(0)}`
        atPass = to ? (h ? f.away : f.home).map((o) => `${o.role ?? '?'}/${(o.job ?? '?').replace(e.to as string, 'HIM')} ${Math.hypot((o.pos.x - to.pos.x) * 100, (o.pos.y - to.pos.y) * 42.5).toFixed(0)}`) : []
        pass = { to: e.to as string, from: e.from as string, at, x: f.puck.x * 100 * a, y: Math.abs(f.puck.y * 42.5), near }
      }
      if ((e.type === 'shot' || e.type === 'missedShot') && f) {
        const h = homeIds.has(e.shooter as string)
        const x = e.from.x * 100, y = e.from.y * 42.5
        const dx = 89 - Math.abs(x), d = Math.hypot(dx, y)
        const again = shot.side === h && at - shot.at < 3
        shot = { side: h, at }
        if (d >= 30 || Math.abs(y) > dx) continue
        const me = h ? f.home : f.away, opp = h ? f.away : f.home
        const near = Math.min(...opp.map((o) => Math.hypot(o.pos.x * 100 - x, o.pos.y * 42.5 - y)))
        const fed = pass && pass.to === e.shooter && at - pass.at < 2.2
        const place = (px: number, py: number): string => px > 80 ? 'behind' : px < 50 ? (px < 25 ? 'before the line' : 'the point') : py > 27 ? 'half wall' : py < 22 ? 'the house' : 'the dots'
        if (process.env.SS_LIST && me.length === 5 && opp.length === 5) {
          const a = (h ? 1 : -1) * (e.period % 2 === 1 ? 1 : -1)
          const P = (b: { pos: { x: number; y: number } }): string => `${(b.pos.x * 100 * a).toFixed(0)},${(b.pos.y * 42.5).toFixed(0)}`
          const tag = (b: FrameEvent['home'][number]): string => `${b.role ?? '?'}/${(b.job ?? '?').replace(e.shooter as string, 'HIM')} ${P(b)}`
          appendFileSync(process.env.SS_LIST, `g${g} ${at.toFixed(1)} near ${near.toFixed(1)} fed ${fed ? (at - pass!.at).toFixed(1) : '-'} zone ${(at - entry.at).toFixed(1)}${entry.won ? 'w' : 'r'} shot ${(x * a).toFixed(0)},${y.toFixed(0)} from ${pass && fed ? place(pass.x, pass.y).replace(/ /g, '_') : '-'} he ${pass && fed ? passAt : '-'} | then ${atPass.length ? atPass.join('; ') : '-'} | now ${opp.map(tag).join('; ')}\n`)
        }
        const how = again ? 'rebound' : fed ? 'pass from ' + place(pass!.x, pass!.y) : hold && hold.id === e.shooter && at - hold.at > 0.8 ? 'carried from ' + place(hold.x, hold.y) : 'loose puck'
        const s = entry.on && entry.side === h ? at - entry.at : 0
        rows.push({ g, before: entry.before, won: entry.won, men: entry.men, pp: me.length > opp.length ? 'pp' : me.length < opp.length ? 'sh' : 'ev', how, since: at - draw < 5 ? 'off a draw' : s < 4 ? (entry.won ? 'won there <4 s' : 'rush <4 s') : s < 8 ? '4-8 s' : s < 15 ? '8-15 s' : '15 s +', near, nearPass: fed ? pass!.near : -1, d })
      }
    }
    appendFileSync(process.env.SS_OUT!, rows.map((r) => JSON.stringify(r)).join('\n') + '\n')
  }
}, 3_000_000)

it.skipIf(MODE !== 'read')('slot shots, read', () => {
  const files = process.env.SS_IN!.split(';').map((f) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Row))
  const n = files.map((r) => new Set(r.map((x) => x.g)).size * 2)
  const out: string[] = ['a team-game: count, median ft to the nearest defender at the shot, share with 6 ft or more']
  const med = (v: number[]): number => v.length ? [...v].sort((a, b) => a - b)[v.length >> 1]! : NaN
  const line = (name: string, pick: (r: Row) => boolean): void => {
    out.push(name.padEnd(34) + files.map((rows, i) => { const v = rows.filter(pick); return `${(v.length / n[i]!).toFixed(2)}  ${med(v.map((r) => r.near)).toFixed(1)} ft  ${(v.filter((r) => r.near >= 6).length / Math.max(1, v.length)).toFixed(2)}`.padEnd(26) }).join(''))
  }
  line('all', () => true)
  for (const k of ['pp', 'since', 'how'] as const) for (const v of [...new Set(files.flat().map((r) => r[k]))].sort()) line(`${k}: ${v}`, (r) => r[k] === v)
  for (const s of ['rush <4 s', 'won there <4 s', '4-8 s', '8-15 s', '15 s +']) for (const h of ['pass', 'carried', 'rebound', 'loose']) line(`ev ${s}, ${h}`, (r) => r.pp === 'ev' && r.since === s && r.how.startsWith(h))
  for (const m of [...new Set(files.flat().filter((r) => r.pp === 'ev' && r.since === 'rush <4 s').map((r) => r.men))].sort()) line(`ev rush, ${m}`, (r) => r.pp === 'ev' && r.since === 'rush <4 s' && r.men === m)
  for (const [lo, hi] of [[-9, 0.01], [0.01, 0.6], [0.6, 1.5], [1.5, 3], [3, 99]] as const) line(`ev won there, they had had it ${lo} to ${hi} s`, (r) => r.pp === 'ev' && r.since === 'won there <4 s' && r.before >= lo && r.before < hi)
  line('fed: marker 9 ft+ off as it left', (r) => r.nearPass >= 9)
  line('fed: marker nearer', (r) => r.nearPass >= 0 && r.nearPass < 9)
  writeFileSync(process.env.SS_OUT!, out.join('\n') + '\n')
})
