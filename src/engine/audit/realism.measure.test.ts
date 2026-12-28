/**
 * REALISM LEDGER: the watched engine and the quick sim against the NHL on the numbers a viewer can count (docs/SHOT-REALISM.md):
 * missed shots, second shots after a save, zone entries, hits, the last minute of the third, and everything that must not move with them.
 *
 *   RL=1 RL_ENGINE=agent|quick RL_GAMES=40 RL_FROM=0 RL_LEAGUE=99 [RL_DB=<a mod's database.json>] [RL_SET=TABLE.key=v,...] RL_OUT=<file.jsonl> npx vitest run src/engine/audit/realism.measure.test.ts
 *   RL=read RL_IN=<a.jsonl,b.jsonl;c.jsonl,...>: prints one column per ';' group (mean +/- 95%)
 *
 * One JSON line a game, so a run splits into short pieces and two settings pair up seed by seed.
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { GameEvent, Player, PlayerId, Position, Team } from '@domain'
import { generateLeague } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { analyzeGame } from '@engine/analysis/analyze'
import { attackRead } from '@engine/analysis/attackRead'
import { emptyNet } from '@engine/analysis/emptyNet'
import { oddPlay } from '@engine/analysis/oddPlay'
import { lookSplit, slotLooks } from '@engine/analysis/slotLook'
import { judgeSpecialTeams } from '@engine/analysis/specialTeams'
import * as sim from '@engine/agent/agentSim'
import * as brain from '@engine/agent/brain'
import * as physics from '@engine/agent/physics'
import * as constraints from '@engine/agent/constraints'
import * as shotSpot from '@engine/agent/shotSpot'
import * as goalieSpot from '@engine/agent/goalieSpot'
import * as goaliePuck from '@engine/agent/goaliePuck'
import * as goalieBeat from '@engine/agent/goalieBeat'
import * as full from '@engine/full/fullSim'
import * as quick from '@engine/quick/quickSim'
import * as pull from '@engine/shared/goaliePull'

type Rec = Record<string, number>
const MODE = process.env.RL
const isAttempt = (e: GameEvent): boolean => e.type === 'shot' || e.type === 'missedShot' || e.type === 'blockedShot'

/** What one game's stream and box score say; totals of both teams. */
function readGame(out: ReturnType<typeof quick.quickSimGame>, home: Team, away: Team, players: ReadonlyMap<PlayerId, Player>, agent: boolean): Rec {
  const r: Rec = {}
  const inc = (k: string, n = 1): void => { r[k] = (r[k] ?? 0) + n }
  for (const k of ['goal', 'shot', 'missedShot', 'blockedShot', 'hit', 'penalty', 'faceoff', 'en', 'ppGoal', 'second3', 'second3shot', 'second45', 'last60', 'last60en', 'last60puller', 'p3', 'reg', 'enLast2']) r[k] = 0
  const homeIds = new Set<string>(home.roster as string[])
  const goalsAt = { h: 0, a: 0 }
  let lastSave: { t: number; home: boolean } | null = null
  // the net is empty while a side has no goalie in the frame's skater count (six skaters, not on a delayed call: past the 55th minute, trailing)
  let prevT = -1
  const pulled = { h: false, a: false }
  const sawPull = { h: false, a: false }
  for (const e of out.stream) {
    if (e.period === 3 && e.type === 'frame') {
      const trailing = goalsAt.h < goalsAt.a ? 'h' : goalsAt.a < goalsAt.h ? 'a' : null
      const h = e.home.length >= 6 && trailing === 'h'
      const a = e.away.length >= 6 && trailing === 'a'
      if (prevT >= 0 && e.t > prevT && (pulled.h || pulled.a)) inc('enSec', e.t - prevT)
      pulled.h = h
      pulled.a = a
      if (h && !sawPull.h && e.t > 900) { sawPull.h = true; inc('pulls'); inc('pullLeft', 1200 - e.t) }
      if (a && !sawPull.a && e.t > 900) { sawPull.a = true; inc('pulls'); inc('pullLeft', 1200 - e.t) }
      prevT = e.t
    }
    if (e.type === 'faceoff' || e.type === 'whistle' || e.type === 'periodEnd') lastSave = null
    if (e.type in r && e.type !== ('en' as string)) inc(e.type)
    if (isAttempt(e)) {
      const s = e as Extract<GameEvent, { type: 'shot' }>
      const by = homeIds.has(s.shooter as string)
      // whole seconds, as the NHL logs them; one second shot a save
      if (lastSave && by === lastSave.home) {
        const d = Math.floor(e.t) - Math.floor(lastSave.t)
        if (d <= 3) { inc('second3'); if (e.type === 'shot') inc('second3shot') }
        if (d <= 4) inc('second45')
      }
      lastSave = null
      if (e.period === 3 && (pulled.h || pulled.a)) {
        const puller = by === pulled.h
        inc(puller ? 'pullerAtt' : 'enAtt')
        if (e.type === 'shot') inc(puller ? 'pullerSog' : 'enSog')
      }
    }
    if (e.type === 'save') {
      // the shooting side: the goalie is the other one's
      lastSave = { t: e.t, home: !homeIds.has(e.goalie as string) }
    }
    if (e.type === 'goal') {
      const by = homeIds.has(e.scorer as string)
      if (e.strength === 'en') inc('en')
      if (e.strength === 'pp') inc('ppGoal')
      if (e.period <= 3) inc('reg')
      if (e.period === 3) {
        inc('p3')
        const diff = by ? goalsAt.h - goalsAt.a : goalsAt.a - goalsAt.h
        if (e.t >= 1140) { inc('last60'); if (e.strength === 'en') inc('last60en'); else if (diff < 0) inc('last60puller') }
        if (e.strength !== 'en' && (by ? pulled.h : pulled.a)) inc('pullerGoal')
        if (diff === -1 && e.t >= 1080) inc('lateTie')
      }
      if (by) goalsAt.h++
      else goalsAt.a++
    }
  }
  r.homeWin = out.homeGoals > out.awayGoals ? 1 : 0
  r.ot = out.decidedBy === 'regulation' ? 0 : 1
  r.goalAll = out.homeGoals + out.awayGoals
  let sa = 0, ga = 0
  for (const [, s] of out.playerStats) { sa += s.shotsAgainst; ga += s.goalsAgainst }
  r.sa = sa
  r.ga = ga
  for (const t of [home, away]) {
    const f = t.roster.filter((id) => players.get(id)?.position !== 'G' && players.get(id)?.position !== 'D').map((id) => out.playerStats.get(id)?.toi ?? 0).sort((p, q) => q - p)
    const d = t.roster.filter((id) => players.get(id)?.position === 'D').map((id) => out.playerStats.get(id)?.toi ?? 0).sort((p, q) => q - p)
    inc('toiTopF', (f[0]! + f[1]! + f[2]!) / 180)
    inc('toiTopD', (d[0]! + d[1]!) / 120)
  }
  // (the quick sim hands its hits out at the end: box score, not stream)
  if (!agent) {
    r.hit = [...out.playerStats.values()].reduce((p, x) => p + x.hits, 0)
    return r
  }
  const st = judgeSpecialTeams(out.stream)
  r.ppOpp = st.opps.home + st.opps.away
  const pos = new Map<string, Position>([...players].map(([id, p]) => [id as string, p.position]))
  let entries5 = 0
  const n: Record<string, number> = {}
  const ents: Array<{ period: number; t: number; side: 'home' | 'away'; kind: string }> = []
  const m = analyzeGame(out.stream, { positions: pos, onEntry: (x) => { n[x.kind] = (n[x.kind] ?? 0) + 1; entries5++; ents.push(x) } })
  // a puck sent all the way from his own end is a clear (or an icing), not the entry a tracker writes down
  let at = 0
  const last: { home: number; away: number } = { home: 0, away: 0 }
  r.entClear = 0
  for (const e of out.stream) {
    for (; at < ents.length && (ents[at]!.period < e.period || (ents[at]!.period === e.period && ents[at]!.t <= e.t)); at++) if (ents[at]!.kind === 'dump' && last[ents[at]!.side] < -25) r.entClear++
    if (e.type === 'frame' && e.puckCarrier) {
      const side = homeIds.has(e.puckCarrier as string) ? 'home' : 'away'
      last[side] = e.puck.x * 100 * (side === 'home' ? 1 : -1) * (e.period % 2 === 1 ? 1 : -1)
    }
  }
  r.entries = entries5
  r.minutes = m.minutes
  r.entCarry = n.carry ?? 0
  r.entPass = n.pass ?? 0
  r.entDump = n.dump ?? 0
  r.oz = m.counts['zone.oz'] ?? 0
  r.nz = m.counts['zone.nz'] ?? 0
  r.dz = m.counts['zone.dz'] ?? 0
  // the shooter's own facing at the release, and the most any man turns in the last quarter second before it
  r.shots = r.shotsBack = r.shotsSpin = r.passes = r.passesBack = 0
  const trail: Array<{ t: number; period: number; f: Map<string, { x: number; y: number; h: number }> }> = []
  const off = (h: number, x: number, y: number): number => Math.abs(Math.atan2(Math.sin(h - Math.atan2(y, x)), Math.cos(h - Math.atan2(y, x)))) * 57.3
  for (const e of out.stream) {
    if (e.type === 'frame') {
      const f = new Map<string, { x: number; y: number; h: number }>()
      for (const b of [...e.home, ...e.away]) if (b.facing !== undefined) f.set(b.player as string, { x: b.pos.x * 100, y: b.pos.y * 42.5, h: b.facing })
      trail.push({ t: e.t, period: e.period, f })
      if (trail.length > 6) trail.shift()
    } else if (e.type === 'shot' || e.type === 'missedShot' || e.type === 'pass') {
      const id = (e.type === 'pass' ? e.from : e.shooter) as string
      const now = trail[trail.length - 1]?.f.get(id)
      if (!now) continue
      if (e.type === 'pass') { inc('passes'); continue }
      const a = (homeIds.has(id) ? 1 : -1) * (e.period % 2 === 1 ? 1 : -1)
      inc('shots')
      if (off(now.h, a * 89 - now.x, -now.y) > 115) inc('shotsBack')
      const was = [...trail].reverse().find((q) => e.t - q.t >= 0.24 && q.period === e.period)?.f.get(id)
      if (was && Math.abs(Math.atan2(Math.sin(now.h - was.h), Math.cos(now.h - was.h))) * 57.3 > 90) inc('shotsSpin')
    }
  }
  // (blind passes: his facing as the puck leaves, true drop passes apart - oddPlay.ts; it read the frame before until 2026-12-24)
  r.passesBack = oddPlay(out.stream).blind.filter((b) => !b.trueDrop).length
  const s = lookSplit(slotLooks(out.stream))
  r.looks = s.n
  r.lookShot = s.by.shot
  r.lookBack = s.by['pass back']
  r.lookWasted = s.wasted
  // the leaders and the empty net (Max, 2026-12-27)
  for (const k of ['es', 'esTry', 'esTryS', 'esS', 'esZone', 'esZoneTry', 'esZoneS', 'esOpenS', 'esPp', 'esPpTry', 'esPpGoal', 'esNear', 'esMid', 'esFar']) r[k] = 0
  for (const x of emptyNet(out.stream)) {
    const did = x.end === 'goal' || x.end === 'attempt'
    inc('es'); inc('esS', x.s)
    if (did) { inc('esTry'); inc('esTryS', x.s); inc(x.shotFrom! > 25 ? 'esNear' : x.shotFrom! > -25 ? 'esMid' : 'esFar') }
    if (x.zoneS > 0) { inc('esZone'); inc('esZoneS', x.zoneS); inc('esOpenS', x.openS); if (did) inc('esZoneTry') }
    if (x.pp) { inc('esPp'); if (did) inc('esPpTry'); if (x.end === 'goal') inc('esPpGoal') }
  }
  // what the attack decides (Max's reel, 2026-12-25, part A)
  const ar = attackRead(out.stream)
  for (const k of ['bx', 'bxShot', 'bxGood', 'bxOther', 'bxOut', 'bxLost', 'bxHigh', 'bxHighShot', 'bxClear', 'bxClearShot', 'bxS', 'hw', 'hwPoint', 'hwSlot', 'hwDoor', 'hwSlotOk', 'hwDoorOk', 'pt', 'ptDeep', 'ptShot', 'ptLost', 'ptIn']) r[k] = 0
  for (const b of ar.box) {
    inc('bx'); inc('bxS', b.holdS)
    inc(({ shot: 'bxShot', 'good pass': 'bxGood', 'other pass': 'bxOther', 'carried out': 'bxOut', lost: 'bxLost' })[b.end])
    if (b.high) { inc('bxHigh'); if (b.end === 'shot') inc('bxHighShot') }
    if (b.clear) { inc('bxClear'); if (b.end === 'shot') inc('bxClearShot') }
  }
  r.feeds = r.feedsFree = 0
  for (const h of ar.wall) if (!h.pp && h.to === 'slot') { r.feeds++; if (h.room >= 9) r.feedsFree++ }
  for (const h of ar.wall) if (!h.pp) {
    inc('hw')
    if (h.to === 'point') inc('hwPoint')
    if (h.to === 'slot') { inc('hwSlot'); if (h.ok) inc('hwSlotOk') }
    if (h.to === 'back door') { inc('hwDoor'); if (h.ok) inc('hwDoorOk') }
  }
  for (const p of ar.point) { inc('pt'); if (p.end !== 'pass') inc(({ deep: 'ptDeep', shot: 'ptShot', lost: 'ptLost', 'carried in': 'ptIn' })[p.end]) }
  r.sentDeep = ar.sentDeep
  r.passOk = ar.completed
  r.passPicked = ar.picked
  r.passNobody = ar.nobody.length
  r.passPast = ar.nobody.filter((n) => n.past).length
  r.holds3 = ar.holds.length
  r.holds3stood = ar.holds.filter((h) => h.stood).length
  r.dzMid = ar.dzMiddle
  r.dzMidLost = ar.dzMiddleLost
  r.offCarried = ar.offsideCarried
  r.offOther = ar.offsideOther
  r.bxBack = ar.box.filter((b) => b.back).length
  r.bxClearBack = ar.box.filter((b) => b.back && b.clear).length
  r.zoneOut = ar.out.length
  r.zoneOutMan = ar.out.filter((o) => o.man < 12).length
  r.zoneOutOff = ar.out.filter((o) => o.off).length
  // where the unblocked shots come from (analysis of the NHL's play-by-play, 60 games of 2023-24, a team-game: slot 12.3, wide 8.3, 30-55 ft 16.1, out 7.4)
  r.sfSlot = r.sfWide = r.sfMid = r.sfOut = 0
  for (const e of out.stream) if (e.type === 'shot' || e.type === 'missedShot') {
    const dx = 89 - Math.abs(e.from.x) * 100, dy = Math.abs(e.from.y) * 42.5, d = Math.hypot(dx, dy)
    inc(d >= 55 ? 'sfOut' : d >= 30 ? 'sfMid' : dy <= dx ? 'sfSlot' : 'sfWide')
  }
  return r
}

it.skipIf(!MODE || MODE === 'read')('realism ledger', () => {
  const agent = (process.env.RL_ENGINE ?? 'agent') === 'agent'
  for (const kv of (process.env.RL_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [tn, k] = path.split('.') as [string, string]
    const t = ({ ...sim, ...brain, ...constraints, ...physics, ...shotSpot, ...goalieSpot, ...goaliePuck, ...goalieBeat, ...full, ...quick, ...pull } as unknown as Record<string, Record<string, number | boolean>>)[tn]
    if (!t || !(k in t)) throw new Error(`unknown ${path}`)
    t[k] = typeof t[k] === 'boolean' ? v === '1' : Number(v)
  }
  const data = process.env.RL_DB
    ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(process.env.RL_DB, 'utf8'))), { seed: 2029 })
    : generateLeague({ seed: Number(process.env.RL_LEAGUE ?? 99) })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const from = Number(process.env.RL_FROM ?? 0)
  const games = Number(process.env.RL_GAMES ?? 40)
  for (let g = from; g < from + games; g++) {
    const i = g % teams.length
    const home = data.teams.get(teams[i]!)!
    const away = data.teams.get(teams[(i + 1 + (Math.floor(g / teams.length) % (teams.length - 1))) % teams.length]!)!
    const tm = sim.emptyAgentTelemetry()
    const out = agent ? sim.agentSimGame(home, away, res, { seed: 810_000 + g, agentTelemetry: tm }) : quick.quickSimGame(home, away, res, { seed: 810_000 + g })
    const rec = readGame(out, home, away, data.players, agent)
    if (agent) {
      rec.icing = tm.icings
      rec.freeze = tm.stoppages.goalieFreeze
      // each goalie's own night (rating, shots, goals) and what opened him (goalieBeat.ts), for the spread between good and bad ones
      for (const [q, t, foe] of [['H', home, away], ['A', away, home]] as const) {
        const them = new Set<string>(foe.roster as string[])
        rec['gr' + q] = res(t.lines.goalies[0]!).composites.goaltending
        for (const e of out.stream) {
          if (e.type === 'shot' && e.goalieOffFt !== undefined && them.has(e.shooter as string)) rec['sa' + q] = (rec['sa' + q] ?? 0) + 1
          if (e.type === 'goal' && e.beat && e.beat.how !== 'emptyNet' && them.has(e.scorer as string)) { rec['ga' + q] = (rec['ga' + q] ?? 0) + 1; rec['how:' + e.beat.how] = (rec['how:' + e.beat.how] ?? 0) + 1 }
        }
      }
      for (const [k, v] of Object.entries(tm.dbg)) if (k.startsWith('open:')) rec[k] = v
      // the defending side's stick, and the arm that goes up (docs/handoff/defending.md)
      rec.delayed = tm.delayedCalls
      rec.delayGoals = tm.dbg['delay:goals'] ?? 0
      rec.sticks = rec.sticksWon = rec.stickCalls = 0
      for (const e of out.stream) {
        if (e.type === 'pokeCheck') { rec.sticks++; if (e.success) rec.sticksWon++ }
        if (e.type === 'penalty' && (e.infraction === 'tripping' || e.infraction === 'slashing' || e.infraction === 'hooking')) rec.stickCalls++
      }
    }
    rec.g = g
    appendFileSync(process.env.RL_OUT!, JSON.stringify(rec, (_k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)) + '\n')
  }
}, 3_600_000)

it.skipIf(MODE !== 'read')('realism ledger, read', () => {
  const groups = process.env.RL_IN!.split(';').map((g) => g.split(',').flatMap((f) => readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Rec)))
  /** ratio of sums with a 95% interval by leaving games out in 20 blocks */
  const ratio = (rs: Rec[], num: (r: Rec) => number, den: (r: Rec) => number): string => {
    const f = (x: Rec[]): number => { const d = x.reduce((p, r) => p + den(r), 0); return d ? x.reduce((p, r) => p + num(r), 0) / d : NaN }
    const B = 20
    const js = Array.from({ length: B }, (_, b) => f(rs.filter((_r, i) => i % B !== b)))
    const m = js.reduce((p, q) => p + q, 0) / B
    const se = Math.sqrt(((B - 1) / B) * js.reduce((p, q) => p + (q - m) ** 2, 0))
    const v = f(rs)
    const d = Math.abs(v) < 1.5 ? 3 : 2
    return `${v.toFixed(d)} +/-${(1.96 * se).toFixed(d)}`
  }
  const k = (name: string) => (r: Rec): number => r[name] ?? 0
  const two = (): number => 2
  const rows: Array<[string, (r: Rec) => number, (r: Rec) => number]> = [
    ['goals / team', k('goalAll'), two], ['SOG / team', k('shot'), two], ['save %', (r) => r.sa! - r.ga!, k('sa')],
    ['missed / team', k('missedShot'), two], ['blocked / team', k('blockedShot'), two], ['attempts / team', (r) => r.shot! + r.missedShot! + r.blockedShot!, two],
    ['second attempts <=3 s / team', k('second3'), two], ['second SOG <=3 s / team', k('second3shot'), two], ['second attempts <=4 s / team', k('second45'), two],
    ['entries / team-60', k('entries'), (r) => (2 * (r.minutes ?? 60)) / 60], ['  carried or passed in', (r) => (r.entCarry ?? 0) + (r.entPass ?? 0), k('entries')],
    ['shots leaving > 115 deg off / game', (r) => r.shotsBack ?? 0, () => 1], ['shots after > 90 deg in 1/4 s / game', (r) => r.shotsSpin ?? 0, () => 1], ['blind passes, drops apart / game', (r) => r.passesBack ?? 0, () => 1],
    ['  clears from own end apart', (r) => (r.entClear === undefined ? 0 : r.entries! - r.entClear), (r) => (r.entClear === undefined ? 0 : (2 * (r.minutes ?? 60)) / 60)],
    ['hits / team', k('hit'), two],
    ['last minute x', (r) => r.last60! * 19, (r) => r.p3! - r.last60!], ['last minute goals / game', k('last60'), () => 1], ['  into the empty net', k('last60en'), () => 1], ['  by the trailing side', k('last60puller'), () => 1],
    ['EN goals / game', k('en'), () => 1], ['puller goals / game', k('pullerGoal'), () => 1], ['tying goals, last 2 min / game', k('lateTie'), () => 1], ['empty-net s / game', k('enSec'), () => 1], ['pulls / game', k('pulls'), () => 1], ['left at the pull, s', k('pullLeft'), k('pulls')],
    ['EN attempts / game', k('enAtt'), () => 1], ['EN SOG / game', k('enSog'), () => 1], ['puller attempts / game', k('pullerAtt'), () => 1], ['puller SOG / game', k('pullerSog'), () => 1],
    ['leaders win it, net empty / game', k('es'), () => 1], ['  and try the net', k('esTry'), k('es')], ['  s until the try', k('esTryS'), k('esTry')], ['  s held a try', k('esS'), k('esTry')], ['  in their zone: try it', k('esZoneTry'), k('esZone')], ['  s there a time', k('esZoneS'), k('esZone')], ['  s there with a clear lane', k('esOpenS'), k('esZone')], ['  tries from their zone', k('esNear'), () => 1], ['  from between the lines', k('esMid'), () => 1], ['  from their own end', k('esFar'), () => 1],
    ['PP %', k('ppGoal'), k('ppOpp')], ['PP opps / team', k('ppOpp'), two], ['PP goals / team', k('ppGoal'), two], ['home win %', k('homeWin'), () => 1], ['past regulation %', k('ot'), () => 1],
    ['faceoffs / game', k('faceoff'), () => 1], ['icings / game', k('icing'), () => 1], ['goalie freezes / game', k('freeze'), () => 1], ['penalties / team', k('penalty'), two],
    ['top line min', k('toiTopF'), two], ['top pair min', k('toiTopD'), two], ['OZ share', k('oz'), (r) => (r.oz ?? 0) + (r.nz ?? 0) + (r.dz ?? 0)], ['NZ share', k('nz'), (r) => (r.oz ?? 0) + (r.nz ?? 0) + (r.dz ?? 0)],
    ['slot looks / game', k('looks'), () => 1], ['  shot', k('lookShot'), k('looks')], ['  passed back', k('lookBack'), k('looks')], ['  wasted', k('lookWasted'), k('looks')],
    ['open in the box / game', k('bx'), () => 1], ['  shot', k('bxShot'), k('bx')], ['  a better pass', k('bxGood'), k('bx')], ['  another pass', k('bxOther'), k('bx')], ['  carried out', k('bxOut'), k('bx')], ['  lost', k('bxLost'), k('bx')],
    ['  shot, lane clear', k('bxClearShot'), k('bxClear')], ['  passed back', k('bxBack'), k('bx')], ['  passed back, lane clear', k('bxClearBack'), k('bxClear')], ['  above 35 ft / game', k('bxHigh'), () => 1], ['  shot, above 35 ft', k('bxHighShot'), k('bxHigh')], ['  held, s', k('bxS'), k('bx')],
    ['shots from the slot / team', k('sfSlot'), two], ['  in close but wide', k('sfWide'), two], ['  30-55 ft', k('sfMid'), two], ['  55 ft and out', k('sfOut'), two],
    ['half-wall passes / game (EV)', k('hw'), () => 1], ['  to the point', k('hwPoint'), k('hw')], ['  to the slot', k('hwSlot'), k('hw')], ['  back door', k('hwDoor'), k('hw')], ['  slot ones completed', k('hwSlotOk'), k('hwSlot')], ['  back door completed', k('hwDoorOk'), k('hwDoor')],
    ['held 3 s at the line / game', k('pt'), () => 1], ['  then deep', k('ptDeep'), k('pt')], ['  then a shot', k('ptShot'), k('pt')], ['  then lost', k('ptLost'), k('pt')],
    ['sent deep from the line / game', k('sentDeep'), () => 1],
    ['dump-ins, clears apart', (r) => (r.entDump ?? 0) - (r.entClear ?? 0), (r) => (r.entries ?? 0) - (r.entClear ?? 0)],
    ['offsides carried / game', k('offCarried'), () => 1], ['offsides, other / game', k('offOther'), () => 1], ['carried back out, mates in / game', k('zoneOut'), () => 1], ['  a man within 12 ft', k('zoneOutMan'), k('zoneOut')], ['  offside after', k('zoneOutOff'), k('zoneOut')],
    ['passes / game', k('passes'), () => 1], ['  completed', k('passOk'), k('passes')], ['  picked off', k('passPicked'), k('passes')], ['  to nobody / game', k('passNobody'), () => 1], ['  run past him / game', k('passPast'), () => 1],
    ['held 3 s, a man on him / game', k('holds3'), () => 1], ['  hardly moving', k('holds3stood'), k('holds3')], ['own middle, covered / game', k('dzMid'), () => 1], ['  not completed', k('dzMidLost'), k('dzMid')],
    ['stick checks / game', k('sticks'), () => 1], ['  won', k('sticksWon'), k('sticks')], ['trips, hooks, slashes / team', k('stickCalls'), two], ['delayed calls / game', k('delayed'), () => 1], ['  goals in them / game', k('delayGoals'), () => 1], ['half wall to the slot (EV) / game', k('feeds'), () => 1], ['  to a man with 9 ft of room', k('feedsFree'), k('feeds')],
  ]
  const lines = [`${'games'.padEnd(32)}${groups.map((g) => String(g.length).padEnd(20)).join('')}`]
  for (const [name, a, b] of rows) lines.push(name.padEnd(32) + groups.map((g) => ratio(g, a, b).padEnd(20)).join(''))
  if (process.env.RL_OUT) writeFileSync(process.env.RL_OUT, lines.join('\n') + '\n')
  else console.log(lines.join('\n'))
})
