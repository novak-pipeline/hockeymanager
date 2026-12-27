/**
 * Carrier rock (dev only, skipped unless CR=1; Max, 2026-12-25: with a defender near him the puck carrier rocks "back and forth in a
 * pattern"). What the viewer sees of a carrier, worked out at 60 pictures a second from the functions the renderer uses, with nothing drawn:
 * the root turned to the puck (carrierOpen) and stood off it (carryAside.ts), chest and hips going with the stickhandling (HANDLE_BODY).
 * The sums around them are a copy of rink3dRenderer.ts, not the drawn bones: the skating core's springs and a room check are left out.
 * A ROCK is three or more turns back, no more than a second apart: path 12 deg, chest 8 deg, hips 0.25 ft, puck 0.8 ft across him.
 *
 *   CR=1 [CR_GAMES=6] [CR_FROM=0] [CR_SPLIT=1: leave each part out in turn] npx vitest run src/render3d/carrierRock.measure.test.ts
 */
import { writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { agentSimGame } from '@engine/agent/agentSim'
import { MatchTimeline } from '@render2d/timeline'
import { asideStep, newAside } from './carryAside'
import { clampTurnRate, springStep, wrapAngle } from './math'
import { followSpring } from './footLock'
import { PuckPath } from './puckPath'
import { HANDLE, HANDLE_BODY, handleSwing, stickhandle, wantHandle } from './stickhandle'

const OPEN_FORE = 1.5, OPEN_MAX = 0.4, TURN_MAX = 1.3, DT = 1 / 60
const ALL = { open: true, aside: true, body: true }
const KINDS = { path: 0.21, chest: 0.14, hips: 0.25, puck: 0.8 } as const
type Kind = keyof typeof KINDS

/** Turning points that come back by `amp`. */
function turns(v: readonly number[], amp: number): number[] {
  const out: number[] = []
  let hi = 0, lo = 0, dir = 0
  for (let i = 1; i < v.length; i++) {
    if (v[i]! > v[hi]!) hi = i
    if (v[i]! < v[lo]!) lo = i
    if (dir >= 0 && v[hi]! - v[i]! >= amp) { if (dir > 0) out.push(hi); dir = -1; lo = i; hi = i }
    else if (dir <= 0 && v[i]! - v[lo]! >= amp) { if (dir < 0) out.push(lo); dir = 1; hi = i; lo = i }
  }
  return out
}

it.skipIf(!process.env.CR)('carrier rock', () => {
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams, n = teams.length
  const from = Number(process.env.CR_FROM ?? 0), games = Number(process.env.CR_GAMES ?? 6)
  const seeds = Array.from({ length: games }, (_, i) => from + i)
  const outs = seeds.map((g) => agentSimGame(data.teams.get(teams[g % n]!)!, data.teams.get(teams[(g + 1) % n]!)!, res, { seed: 5000 + g }).stream)
  const homes = seeds.map((g) => new Set<string>(data.teams.get(teams[g % n]!)!.roster as string[]))
  const L: string[] = [`seeds ${5000 + from}-${5000 + from + games - 1}; near = an opponent within 12 ft; rocks a minute of carrying (share of the carry spent in one)`]
  const run = (name: string, set: Partial<typeof ALL>): void => {
    const o = { ...ALL, ...set }
    const fresh = (): Record<Kind, { rocks: number; s: number }> => ({ path: { rocks: 0, s: 0 }, chest: { rocks: 0, s: 0 }, hips: { rocks: 0, s: 0 }, puck: { rocks: 0, s: 0 } })
    const T = { near: { s: 0, k: fresh() }, open: { s: 0, k: fresh() } }
    for (const [g, stream] of outs.entries()) {
      const tl = new MatchTimeline(stream, (q) => homes[g]!.has(q as string)), path = new PuckPath(stream)
      const end = (tl as unknown as { frames: { absT: number }[] }).frames.at(-1)!.absT
      let id: string | null = null
      const start = (yaw: number, t: number, x: number, z: number) => ({ yaw: { pos: yaw, vel: 0 }, amt: [0, 0] as [number, number], sw: [0, 0] as [number, number], aside: newAside(), since: t, px: x, pz: z, wx: [x], wz: [z] })
      let st = start(0, 0, 0, 0)
      let ser: Record<Kind, number[]> = { path: [], chest: [], hips: [], puck: [] }, near: boolean[] = []
      const flush = (): void => {
        if (near.length > 60) for (const k of Object.keys(KINDS) as Kind[]) {
          const ts = turns(ser[k], KINDS[k])
          for (let i = 0; i < ts.length;) {
            let j = i
            while (j + 1 < ts.length && ts[j + 1]! - ts[j]! <= 60) j++
            if (j - i >= 2) { const w = T[near[ts[i]!] ? 'near' : 'open'].k[k]; w.rocks++; w.s += (ts[j]! - ts[i]!) / 60 }
            i = j + 1
          }
        }
        ser = { path: [], chest: [], hips: [], puck: [] }; near = []
      }
      for (let t = 0; t < end; t += DT) {
        const s = tl.sampleAt(t)
        const c = s?.carrier as string | null | undefined
        const hi = s && c ? s.homeIds!.findIndex((q) => q === c) : -1
        const ai = s && c && hi < 0 ? s.awayIds!.findIndex((q) => q === c) : -1
        const f = s && (hi >= 0 ? s.homeFacing?.[hi] : s.awayFacing?.[ai])
        if (!s || !c || (hi < 0 && ai < 0) || f === undefined || f === null) { flush(); id = null; continue }
        const m = hi >= 0 ? s.home[hi]! : s.away[ai]!
        const x = m.x * 100, z = m.y * 42.5, sim = Math.atan2(Math.cos(f), Math.sin(f))
        const R = res(c as PlayerId).handedness === 'R' ? -1 : 1
        if (id !== c) { flush(); id = c; st = start(sim, t, x, z) }
        // the nearest opponent; and every man, now and 0.4 s on, as carryAside reads them
        let foe = Infinity, any = Infinity
        for (const q of hi >= 0 ? s.away : s.home) foe = Math.min(foe, Math.hypot(q.x * 100 - x, q.y * 42.5 - z))
        const s4 = tl.sampleAt(t + 0.05)
        const me = s4 ? (hi >= 0 ? s4.home[s4.homeIds!.indexOf(c as PlayerId)] : s4.away[s4.awayIds!.indexOf(c as PlayerId)]) : undefined
        for (const [ps, qs, ids, jds] of [[s.home, s4?.home, s.homeIds, s4?.homeIds], [s.away, s4?.away, s.awayIds, s4?.awayIds]] as const) ps.forEach((q, i) => {
          if (ids![i] === c) return
          const j = jds ? jds.indexOf(ids![i]) : -1, dx = q.x * 100 - x, dz = q.y * 42.5 - z
          any = Math.min(any, Math.hypot(dx, dz))
          if (j >= 0 && me) any = Math.min(any, Math.hypot(dx + (qs![j]!.x * 100 - me.x * 100 - dx) * 8, dz + (qs![j]!.y * 42.5 - me.y * 42.5 - dz) * 8))
        })
        const v = Math.hypot(x - st.px, z - st.pz) / DT
        st.px = x; st.pz = z
        const px = s.puck.x * 100, pz = s.puck.y * 42.5
        const a0 = st.yaw.pos, ax = R * Math.cos(a0), az = -R * Math.sin(a0)
        if (o.aside) st.aside.s = asideStep(st.aside, (px - x) * ax + (pz - z) * az, any, DT)
        const X = x - ax * st.aside.s, Z = z - az * st.aside.s
        let to = sim
        if (o.open) {
          const dx = px - X, dz = pz - Z
          const bx = (dx * Math.cos(sim) - dz * Math.sin(sim)) * R, bz = dx * Math.sin(sim) + dz * Math.cos(sim), d = Math.hypot(bx, bz)
          if (d >= 0.8 && d <= 6.5) {
            const want = Math.asin(Math.min(1, (OPEN_FORE - 0.75) / d)), have = Math.atan2(bx, bz)
            if (have < want) to += R * Math.min(bz < 1.5 ? TURN_MAX : OPEN_MAX, want - have)
          }
        }
        const sp = springStep(st.yaw, st.yaw.pos + wrapAngle(to - st.yaw.pos), DT, 0.16)
        const pos = clampTurnRate(st.yaw.pos, sp.pos, DT, (Math.PI * 200) / 180)
        st.yaw = { pos, vel: wrapAngle(pos - st.yaw.pos) / DT }
        const keeps = (tl.sampleAt(t + HANDLE.settleS)?.carrier as string | null) === c
        followSpring(st.amt, keeps && t - st.since > HANDLE.gatherS ? wantHandle(v, 1, foe) : 0, HANDLE.easeHl, DT)
        const lx = ((px - X) * Math.cos(pos) - (pz - Z) * Math.sin(pos)) * R, lz = (px - X) * Math.sin(pos) + (pz - Z) * Math.cos(pos)
        const A = path.at(c, t), B = path.at(c, t + HANDLE.overS)
        const h = A && B ? handleSwing(c, t, lx, lz, A, A, B, st.amt[0]) : stickhandle(c, t, lx, lz, st.amt[0])
        followSpring(st.sw, h.across, 0.05, DT)
        const s1 = o.body ? st.sw[0] * R : 0
        const go = (k: Kind, a: number): void => { const l = ser[k][ser[k].length - 1]; ser[k].push(l === undefined ? a : l + wrapAngle(a - l)) }
        go('chest', pos + HANDLE_BODY.turn * s1)
        ser.hips.push(-st.aside.s * R + HANDLE_BODY.shift * s1)
        ser.puck.push(h.puck.x + st.aside.s)
        // the way the drawn man goes, over a tenth of a second; standing he keeps the last
        st.wx.push(X); st.wz.push(Z)
        const q = st.wx.length - 7, gx = q >= 0 ? X - st.wx[q]! : 0, gz = q >= 0 ? Z - st.wz[q]! : 0
        if (Math.hypot(gx, gz) < 0.3) ser.path.push(ser.path[ser.path.length - 1] ?? pos)
        else go('path', Math.atan2(gx, gz))
        near.push(foe < 12)
        T[foe < 12 ? 'near' : 'open'].s += DT
      }
      flush()
    }
    for (const k of ['near', 'open'] as const) L.push(`${(k === 'near' ? name : '').padEnd(24)} ${k}  ` + (Object.keys(KINDS) as Kind[]).map((q) => `${q} ${((T[k].k[q].rocks / T[k].s) * 60).toFixed(1).padStart(4)} (${((100 * T[k].k[q].s) / T[k].s).toFixed(0).padStart(2)}%)`).join('   '))
  }
  run('as drawn', {})
  if (process.env.CR_SPLIT) { run('the engine alone', { open: false, aside: false, body: false }); run('no HANDLE_BODY', { body: false }); run('no carrierOpen', { open: false }); run('no carryAside', { aside: false }) }
  const text = L.join('\n')
  if (process.env.CR_OUT) writeFileSync(process.env.CR_OUT, text)
  console.log(text)
}, 3_600_000)
