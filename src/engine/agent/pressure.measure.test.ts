/**
 * Pressure measure (dev only, skipped unless PRESS_MEASURE=1; owner 2026-12-14: "players 'miss' a pass a lot which ends up
 * making the puck go out of the zone... a lot of downtime with puck retrievals or a shot that rims all the way to the other
 * side"). Read off the stream only, so it runs on any version of the engine:
 *   - every pass: taken clean by the man it was meant for, or why not - a defender in it (a stick or body within reach of the
 *     puck's way or on the receiver), or a plain MISS with nobody of theirs involved (what the owner sees) and its cause;
 *   - offensive-zone passes that end with the puck out over the line; point-to-point ones;
 *   - offensive-zone spells: length, passes, shots, how they end; loose-puck time by zone; where missed / blocked shots go.
 * (`PassEvent.completed` is true for ANY team-mate who ends up with it, so it hides misses the team recovers.)
 *
 *   PRESS_MEASURE=1 PRESS_GAMES=10 [PRESS_FROM=0] [PRESS_TAG=x] [PRESS_SET=TABLE.key=v,...] npx vitest run src/engine/agent/pressure.measure.test.ts
 *
 * Writes .cache/pressure<-tag>.txt: totals, then single cases and the best sustained spells with seed and time.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { FrameEvent, Player, PlayerId } from '@domain'
import { playAbsT } from '@domain'
import { generateLeague } from '@data/generate'
import * as sim from './agentSim'
import * as brain from './brain'
import * as physics from './physics'

const HX = 100
const HY = 42.5
type P = { x: number; y: number }
type Sk = P & { id: string; home: boolean; f: number; vx: number; vy: number }
type F = { t: number; sk: Sk[]; puck: P; c: string | null; live: boolean; homeA: number; period: number; gt: number }

it.skipIf(!process.env.PRESS_MEASURE)('pressure: missed passes, zone spells, loose pucks', () => {
  const games = Number(process.env.PRESS_GAMES ?? 8)
  const from = Number(process.env.PRESS_FROM ?? 0)
  for (const kv of (process.env.PRESS_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [tn, k] = path.split('.') as [string, string]
    const t = ({ ...sim, ...brain, ...physics } as unknown as Record<string, Record<string, number | boolean>>)[tn]
    if (!t || !(k in t)) throw new Error(`unknown ${path}`)
    t[k] = typeof t[k] === 'boolean' ? v === '1' : Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  const inc = (r: Record<string, number>, k: string, n = 1): void => void (r[k] = (r[k] ?? 0) + n)
  const N: Record<string, number> = {}
  const cause: Record<string, number> = {}
  const causeOz: Record<string, number> = {}
  const byType: Record<string, [number, number, number]> = {}
  const skill: Array<[number, number, number, number]> = [0, 1, 2, 3].map(() => [0, 0, 0, 0])
  const spells: Array<{ s: number; passes: number; shots: number; end: string; seed: number; p: number; t: number }> = []
  const loose: Record<string, number[]> = { OZ: [], NZ: [], DZ: [] }
  const missDist: number[] = []
  const looseRuns: Record<string, number> = {}
  const cases: string[] = []
  for (let g = from; g < from + games; g++) {
    const seed = 5000 + g
    const out = sim.agentSimGame(team(g), team(g + 1), res, { seed })
    const fr: F[] = []
    const evs: Array<{ t: number; e: any }> = []
    let live = false
    let pf: FrameEvent | null = null
    for (const e of out.stream) {
      const t = playAbsT(e)
      if (e.type === 'faceoff') live = true
      if (e.type === 'whistle' || e.type === 'periodEnd' || e.type === 'goal') live = false
      if (e.type !== 'frame') {
        evs.push({ t, e })
        continue
      }
      const prev = pf && t - playAbsT(pf) < 0.3 && t > playAbsT(pf) ? pf : null
      const dt = prev ? t - playAbsT(prev) : 1
      const was = new Map(prev ? [...prev.home, ...prev.away].map((s) => [s.player as string, s] as const) : [])
      const mk = (s: FrameEvent['home'][number], home: boolean): Sk => {
        const w = was.get(s.player as string)
        return { id: s.player as string, home, x: s.pos.x * HX, y: s.pos.y * HY, f: s.facing ?? 0, vx: w ? ((s.pos.x - w.pos.x) * HX) / dt : 0, vy: w ? ((s.pos.y - w.pos.y) * HY) / dt : 0 }
      }
      fr.push({ t, sk: [...e.home.map((s) => mk(s, true)), ...e.away.map((s) => mk(s, false))], puck: { x: e.puck.x * HX, y: e.puck.y * HY }, c: e.puckCarrier as string | null, live, homeA: Math.sign(e.awayGoalie.pos.x || 1), period: e.period, gt: e.t })
      pf = e
    }
    const at = (t: number): number => {
      let lo = 0
      let hi = fr.length - 1
      while (lo < hi) {
        const m = (lo + hi + 1) >> 1
        if (fr[m]!.t <= t + 1e-6) lo = m
        else hi = m - 1
      }
      return lo
    }
    const homeOf = (f: F, id: string): boolean | null => f.sk.find((s) => s.id === id)?.home ?? null
    // ---- passes ----
    for (const { t, e } of evs) {
      if (e.type !== 'pass') continue
      const i0 = at(t)
      const f0 = fr[i0]!
      const me = f0.sk.find((s) => s.id === e.from)
      if (!me || !f0.live) continue
      const a = me.home ? f0.homeA : -f0.homeA
      const A = { x: e.a.x * HX, y: e.a.y * HY }
      const B = { x: e.b.x * HX, y: e.b.y * HY }
      const L = Math.hypot(B.x - A.x, B.y - A.y)
      const v = Math.max(20, (e.speedMph ?? 35) * 1.4667)
      const tf = L / v
      const zone = A.x * a > 25 ? 'OZ' : A.x * a < -25 ? 'DZ' : 'NZ'
      // the man it is meant for: whoever will be nearest the spot it is sent to
      let to: Sk | null = null
      let bd = Infinity
      for (const s of f0.sk) {
        if (s.home !== me.home || s.id === me.id) continue
        const d = Math.hypot(s.x + s.vx * (tf + t - f0.t) - B.x, s.y + s.vy * (tf + t - f0.t) - B.y)
        if (d < bd) {
          bd = d
          to = s
        }
      }
      if (!to) continue
      // follow the puck to the next man on it
      let gotBy: string | null = null
      let tGot = t
      let exit = false
      let dead = false
      let dMin = Infinity
      let tMin = t
      let opp = Infinity
      let cover = Infinity
      let recvF = 0
      let sideways = 0
      let prevP = A
      let j = i0 + 1
      for (; j < fr.length; j++) {
        const f = fr[j]!
        if (!f.live || f.t - fr[j - 1]!.t > 0.3) {
          dead = true
          break
        }
        const t0 = Math.max(t, fr[j - 1]!.t)
        const inFlight = t0 < t + tf + 0.3
        for (let k = 1; k <= 5; k++) {
          const u = k / 5
          const px = prevP.x + (f.puck.x - prevP.x) * u
          const py = prevP.y + (f.puck.y - prevP.y) * u
          const uf = (t0 + (f.t - t0) * u - fr[j - 1]!.t) / Math.max(1e-6, f.t - fr[j - 1]!.t)
          const pos = (id: string): P | null => {
            const s0 = fr[j - 1]!.sk.find((s) => s.id === id)
            const s1 = f.sk.find((s) => s.id === id)
            return s0 && s1 ? { x: s0.x + (s1.x - s0.x) * uf, y: s0.y + (s1.y - s0.y) * uf } : null
          }
          if (!inFlight) continue
          const r = pos(to.id)
          if (r) {
            const d = Math.hypot(r.x - px, r.y - py)
            if (d < dMin) {
              dMin = d
              tMin = t0 + (f.t - t0) * u
              const rs = f.sk.find((s) => s.id === to!.id)!
              recvF = Math.abs(Math.atan2(Math.sin(Math.atan2(A.y - r.y, A.x - r.x) - rs.f), Math.cos(Math.atan2(A.y - r.y, A.x - r.x) - rs.f))) * (180 / Math.PI)
              const ux = (B.x - A.x) / Math.max(L, 1)
              const uy = (B.y - A.y) / Math.max(L, 1)
              // how far ahead of him the puck crossed, along his own way
              const sp = Math.hypot(rs.vx, rs.vy)
              sideways = sp > 4 ? ((px - r.x) * rs.vx + (py - r.y) * rs.vy) / sp : (px - r.x) * -uy + (py - r.y) * ux
              cover = Math.min(...f.sk.filter((s) => s.home !== me.home).map((s) => Math.hypot(s.x - r.x, s.y - r.y)))
            }
          }
          for (const s of f.sk) {
            if (s.home === me.home) continue
            const q = pos(s.id)
            if (q) opp = Math.min(opp, Math.hypot(q.x - px, q.y - py))
          }
        }
        prevP = f.puck
        if (f.c === null && f.puck.x * a < 25) exit = true
        if (f.c !== null) {
          if (f.c === e.from && f.t < t + 0.2) continue
          gotBy = f.c
          tGot = f.t
          break
        }
        if (f.t - t > 12) break
      }
      const end = fr[Math.min(j, fr.length - 1)]!
      const gotHome = gotBy !== null ? homeOf(end, gotBy) : null
      const clean = gotBy === to.id && tGot <= t + tf + 0.65
      inc(N, 'pass')
      inc(N, `pass ${zone}`)
      if (e.completed) inc(N, 'flag completed')
      const passing = res(e.from as PlayerId).ratings.technical.passing
      const q = passing < 45 ? 0 : passing < 55 ? 1 : passing < 65 ? 2 : 3
      skill[q]![0]++
      const ty = (byType[e.kind ?? '?'] ??= [0, 0, 0])
      ty[0]++
      const aAdv = A.x * a
      const bAdv = B.x * a
      const p2p = aAdv > 25 && aAdv < 52 && bAdv > 22 && bAdv < 52 && Math.abs(B.y - A.y) > 15
      if (p2p) inc(N, 'p2p')
      if (zone === 'OZ' && bAdv > 25) {
        inc(N, 'ozIn')
        if (!clean && exit) inc(N, 'ozIn out')
        if (p2p && !clean) {
          inc(N, 'p2p missed')
          if (exit) inc(N, 'p2p out')
        }
      }
      if (clean) {
        inc(N, 'clean')
        inc(N, `clean ${zone}`)
        skill[q]![1]++
        ty[1]++
        continue
      }
      const defended = opp < 4.5 || (cover < 4 && dMin < 8)
      if (defended) {
        inc(N, 'defended')
        inc(N, `defended ${zone}`)
        skill[q]![2]++
        if (gotHome === me.home) inc(N, 'defended, kept')
        continue
      }
      ty[2]++
      skill[q]![3]++
      inc(N, 'MISS')
      inc(N, `MISS ${zone}`)
      if (gotHome === me.home) inc(N, 'MISS kept')
      if (zone === 'OZ' && exit) inc(N, 'MISS OZ out')
      const why = dead && gotBy === null ? 'whistle'
        : gotBy !== null && gotBy !== to.id && gotHome === me.home && tGot <= t + tf + 0.65 ? 'another mate took it'
          : dMin <= 5 ? (recvF > 100 ? 'in reach, his back to it' : gotBy === to.id ? 'in reach, bobbled then got it' : 'in reach, went by him')
            : dMin <= 9 ? (sideways > 0 ? 'ahead of him (5-9 ft)' : 'behind him (5-9 ft)') : 'nobody near (9+ ft)'
      inc(cause, why)
      if (zone === 'OZ') inc(causeOz, why)
      if (zone === 'OZ' && cases.length < 40) cases.push(`seed ${seed} P${f0.period} ${f0.gt.toFixed(1)} ${e.kind} ${L.toFixed(0)}ft ${(v).toFixed(0)}ft/s passing ${passing} sent to (${B.x.toFixed(0)},${B.y.toFixed(0)}); closest ${dMin.toFixed(1)}ft at +${(tMin - t).toFixed(2)}s (flight ${tf.toFixed(2)}), facing off ${recvF.toFixed(0)}, along his way ${sideways.toFixed(1)} | ${why} | got by ${gotBy === null ? 'nobody' : gotHome === me.home ? 'us' : 'them'} after ${(tGot - t).toFixed(1)}s${exit ? ' OUT' : ''}`)
    }
    // ---- loose pucks and spells ----
    let run: { t: number; zone: string; why: string } | null = null
    let lastOut = { t: -99, e: null as any }
    let ei = 0
    const cur: { side: boolean | null; t0: number; i0: number; passes: number; shots: number; oppSince: number; lastEv: string; lastEvT: number } = { side: null, t0: 0, i0: 0, passes: 0, shots: 0, oppSince: -1, lastEv: '', lastEvT: 0 }
    const close = (f: F, why: string): void => {
      if (cur.side !== null) spells.push({ s: f.t - cur.t0, passes: cur.passes, shots: cur.shots, end: why, seed, p: fr[cur.i0]!.period, t: fr[cur.i0]!.gt })
      cur.side = null
    }
    for (let i = 1; i < fr.length; i++) {
      const f = fr[i]!
      while (ei < evs.length && evs[ei]!.t <= f.t + 1e-6) {
        const { t, e } = evs[ei++]!
        if (['pass', 'shot', 'missedShot', 'blockedShot', 'save'].includes(e.type)) lastOut = { t, e }
        if (cur.side !== null) {
          const who = (e.from && typeof e.from === 'string' ? e.from : e.shooter) as string | undefined
          const h = who ? homeOf(f, who) : null
          if (e.type === 'pass' && h === cur.side) {
            cur.passes++
            cur.lastEv = 'pass'
            cur.lastEvT = t
          }
          if ((e.type === 'shot' || e.type === 'missedShot' || e.type === 'blockedShot') && h === cur.side) {
            cur.shots++
            cur.lastEv = e.type
            cur.lastEvT = t
          }
        }
      }
      if (!f.live || f.t - fr[i - 1]!.t > 0.3) {
        if (cur.side !== null) close(fr[i - 1]!, 'whistle')
        run = null
        continue
      }
      const dt = f.t - fr[i - 1]!.t
      inc(N, 'liveS', dt)
      // loose: nobody on it, and not a pass or a shot still on its way
      const L = lastOut.e
      const flying = L && (L.type === 'pass' ? f.t < lastOut.t + Math.hypot((L.b.x - L.a.x) * HX, (L.b.y - L.a.y) * HY) / Math.max(20, (L.speedMph ?? 35) * 1.4667) + 0.15 : L.type === 'shot' && f.t < lastOut.t + 0.5)
      if (f.c === null) inc(N, 'nobodyS', dt)
      if (f.c === null && !flying) {
        inc(N, 'looseS', dt)
        const side = cur.side ?? true
        void side
        if (!run) run = { t: f.t - dt, zone: Math.abs(f.puck.x) < 25 ? 'NZ' : 'END', why: L && f.t - lastOut.t < 4 ? L.type : 'other' }
        inc(looseRuns, run.why, dt)
      } else if (f.c !== null && run) {
        const h = homeOf(f, f.c)
        const a = h ? f.homeA : -f.homeA
        loose[run.zone === 'NZ' ? 'NZ' : f.puck.x * a > 0 ? 'OZ' : 'DZ']!.push(f.t - run.t)
        run = null
      }
      // spells: the puck stays in their end and they never hold it a full second
      const h = f.c !== null ? homeOf(f, f.c) : null
      if (cur.side === null) {
        if (h !== null && f.puck.x * (h ? f.homeA : -f.homeA) > 25) Object.assign(cur, { side: h, t0: f.t, i0: i, passes: 0, shots: 0, oppSince: -1, lastEv: '', lastEvT: 0 })
      } else {
        const a = cur.side ? f.homeA : -f.homeA
        if (f.puck.x * a < 24.5) {
          const recent = f.t - cur.lastEvT < 4
          close(f, cur.oppSince >= 0 || (h !== null && h !== cur.side) ? 'they cleared it' : h === cur.side ? 'carried it out' : recent && cur.lastEv === 'pass' ? 'our pass went out' : recent && cur.lastEv !== '' ? 'our shot went out' : 'loose puck went out')
        } else if (h !== null && h !== cur.side) {
          if (cur.oppSince < 0) cur.oppSince = f.t
          else if (f.t - cur.oppSince >= 1) close(f, 'they took it')
        } else if (h === cur.side) cur.oppSince = -1
      }
    }
    // ---- missed and blocked shots ----
    for (const { t, e } of evs) {
      if (e.type !== 'missedShot' && e.type !== 'blockedShot') continue
      const i0 = at(t)
      const f0 = fr[i0]!
      const h = homeOf(f0, e.shooter)
      if (h === null || !f0.live) continue
      const a = h ? f0.homeA : -f0.homeA
      let d = 0
      let exit = false
      let got: boolean | null = null
      let tg = t
      for (let j = i0 + 1; j < fr.length; j++) {
        const f = fr[j]!
        if (!f.live || f.t - fr[j - 1]!.t > 0.3) break
        d += Math.hypot(f.puck.x - fr[j - 1]!.puck.x, f.puck.y - fr[j - 1]!.puck.y)
        if (f.puck.x * a < 25) exit = true
        tg = f.t
        if (f.c !== null && f.t > t + 0.2) {
          got = homeOf(f, f.c)
          break
        }
      }
      const k = e.type === 'missedShot' ? 'miss' : 'block'
      inc(N, `${k}Shot`)
      if (exit) inc(N, `${k}Shot out`)
      if (got === h) inc(N, `${k}Shot kept`)
      inc(N, `${k}Shot s`, tg - t)
      inc(N, `${k}Shot ft`, d)
      if (k === 'miss') missDist.push(d)
    }
    for (const { e } of evs) if (['shot', 'goal', 'giveaway', 'icing', 'missedShot', 'blockedShot', 'takeaway'].includes(e.type)) inc(N, `ev ${e.type}`)
  }
  const n = (k: string): number => N[k] ?? 0
  const pc = (x: number, y: number): string => `${((100 * x) / Math.max(1, y)).toFixed(1)}%`
  const pg = (x: number): string => (x / games).toFixed(1)
  const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)
  const top = (r: Record<string, number>, d: number): string => Object.entries(r).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${pc(v, d)}`).join(', ')
  const tot = spells.reduce((x, s) => x + s.s, 0)
  const ends: Record<string, number> = {}
  for (const s of spells) inc(ends, s.end)
  const lines = [
    `games ${games} (seeds ${5000 + from}+) ${process.env.PRESS_SET ?? ''}: goals ${pg(n('ev goal'))} shots on goal ${pg(n('ev shot'))} missed ${pg(n('ev missedShot'))} blocked ${pg(n('ev blockedShot'))} giveaways ${pg(n('ev giveaway'))} takeaways ${pg(n('ev takeaway'))}`,
    `PASSES ${pg(n('pass'))} a game: taken clean ${pc(n('clean'), n('pass'))} (OZ ${pc(n('clean OZ'), n('pass OZ'))} NZ ${pc(n('clean NZ'), n('pass NZ'))} DZ ${pc(n('clean DZ'), n('pass DZ'))}) | a defender in it ${pc(n('defended'), n('pass'))} (kept ${pc(n('defended, kept'), n('defended'))}) | MISSED, nobody of theirs involved ${pc(n('MISS'), n('pass'))} = ${pg(n('MISS'))} a game (OZ ${pc(n('MISS OZ'), n('pass OZ'))} = ${pg(n('MISS OZ'))}, NZ ${pc(n('MISS NZ'), n('pass NZ'))}, DZ ${pc(n('MISS DZ'), n('pass DZ'))}; kept ${pc(n('MISS kept'), n('MISS'))}) | stream 'completed' ${pc(n('flag completed'), n('pass'))}`,
    `WHY MISSED: ${top(cause, n('MISS'))}`,
    `WHY MISSED in their zone: ${top(causeOz, n('MISS OZ'))}`,
    `BY TYPE (clean / missed): ${Object.entries(byType).map(([k, v]) => `${k} ${pg(v[0])} a game ${pc(v[1], v[0])} / ${pc(v[2], v[0])}`).join(' | ')}`,
    `BY PASSER (<45, 45-55, 55-65, 65+): ${skill.map((v) => `${v[0]} clean ${pc(v[1], v[0])} defended ${pc(v[2], v[0])} missed ${pc(v[3], v[0])}`).join(' | ')}`,
    `OUT OF THE ZONE: passes kept inside their zone that end out over the line ${pg(n('ozIn out'))} a game (${pc(n('ozIn out'), n('ozIn'))}); missed with no defender and out ${pg(n('MISS OZ out'))} | point to point ${pg(n('p2p'))} a game, not taken clean ${pc(n('p2p missed'), n('p2p'))}, out ${pc(n('p2p out'), n('p2p'))}`,
    `ZONE SPELLS ${pg(spells.length)} a game, ${(tot / games / 60).toFixed(1)} min (both sides): mean ${mean(spells.map((s) => s.s)).toFixed(1)} s, over 10 s ${pc(spells.filter((s) => s.s > 10).length, spells.length)} (${pg(spells.filter((s) => s.s > 10).length)} a game), over 20 s ${pc(spells.filter((s) => s.s > 20).length, spells.length)} (${pg(spells.filter((s) => s.s > 20).length)}) | passes a spell ${mean(spells.map((s) => s.passes)).toFixed(2)}, attempts ${mean(spells.map((s) => s.shots)).toFixed(2)} | end: ${top(ends, spells.length)}`,
    `LOOSE PUCK ${pc(n('looseS'), n('liveS'))} of live time (nobody on it, passes and shots in flight included, ${pc(n('nobodyS'), n('liveS'))}); seconds a retrieval OZ ${mean(loose['OZ']!).toFixed(2)} NZ ${mean(loose['NZ']!).toFixed(2)} DZ ${mean(loose['DZ']!).toFixed(2)} (${pg(loose['OZ']!.length + loose['NZ']!.length + loose['DZ']!.length)} a game) | after: ${top(looseRuns, n('looseS'))}`,
    `MISSED SHOTS ${pg(n('missShot'))} a game: out of the zone ${pc(n('missShot out'), n('missShot'))}, kept ${pc(n('missShot kept'), n('missShot'))}, ${(n('missShot s') / Math.max(1, n('missShot'))).toFixed(1)} s and ${mean(missDist).toFixed(0)} ft to the next man | BLOCKED ${pg(n('blockShot'))}: out ${pc(n('blockShot out'), n('blockShot'))}, kept ${pc(n('blockShot kept'), n('blockShot'))}, ${(n('blockShot s') / Math.max(1, n('blockShot'))).toFixed(1)} s`,
    'BEST SPELLS (seed, period, from-to, passes, attempts):',
    ...spells.filter((s) => s.s > 14 && s.passes > 5).sort((x, y) => y.passes + y.shots * 2 - x.passes - x.shots * 2).slice(0, 12).map((s) => `  seed ${s.seed} P${s.p} ${s.t.toFixed(0)}-${(s.t + s.s).toFixed(0)} s: ${s.passes} passes, ${s.shots} attempts, ends: ${s.end}`),
    'CASES (their zone, missed, no defender):',
    ...cases.map((c) => '  ' + c)
  ]
  mkdirSync('.cache', { recursive: true })
  writeFileSync(`.cache/pressure${process.env.PRESS_TAG ? '-' + process.env.PRESS_TAG : ''}.txt`, lines.join('\n') + '\n')
}, 3_600_000)
