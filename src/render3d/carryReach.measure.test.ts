/**
 * Carry reach harness (dev only, skipped unless CR_MEASURE=1; no GPU): how far
 * out in front of a carrier the puck is, in the SIM's stream and in a model of
 * the DRAWN carry, on seeded agent-engine games of the imported league.
 *
 *   CR_MEASURE=1 CR_GAMES=20 npx vitest run src/render3d/carryReach.measure.test.ts
 *
 * The owner reel 2026-11b measured the drawn carrier's blade 4.6 ft ahead of
 * his skates at p50 (VT28; the rubric's 1.5-2.5 ft). This splits that into
 * the sim's carry point (the puck vs the carrier's body along his facing, from
 * the stream) and what the renderer adds on top: the rig's position spring
 * (rink3dRenderer updatePose, PLAYER_FOLLOW_HL), carrierOpen's yaw and
 * carryDraw's forehand shift, replayed on the same MatchTimeline the renderer
 * samples, at 60 Hz. Every CR_POSE-th carried frame the procedural rig is
 * posed with that carry (CPU only: bone maths, no WebGL) and measured with the
 * VT28 / VT17 measures (postureTruth, gripTruth).
 *
 * CR_LEAD=0 models the follower without the lead (the reel's renderer).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { it } from 'vitest'
import * as THREE from 'three'
import { playAbsT, streamPeriodBases, type Player, type PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { agentSimGame } from '@engine/agent/agentSim'
import { MatchTimeline } from '@render2d/timeline'
import { AthleteRig } from './athlete'
import { skaterPose } from './pose'
import { gripBend, oneHot } from './gripState'
import { isLance, measureGrip } from './gripTruth'
import { measurePosture, POSTURE } from './postureTruth'
import { FOLLOW_LEAD, carryDraw, followLeadStep, springLeadS, springStep, type FollowLead, type Spring1D } from './math'

function findModDb(): string | null {
  let dir = resolve(process.cwd())
  for (let i = 0; i < 6; i++) {
    const p = join(dir, 'mods', 'nhl-ehm', 'database.json')
    if (existsSync(p)) return p
    const up = dirname(dir)
    if (up === dir) break
    dir = up
  }
  return null
}

const q = (a: number[], p: number): number => {
  if (!a.length) return NaN
  const s = [...a].sort((x, y) => x - y)
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]!
}
const f2 = (v: number): string => v.toFixed(2)
const share = (a: number[], ok: (v: number) => boolean): string => `${((a.filter(ok).length / Math.max(1, a.length)) * 100).toFixed(1)}%`

// the renderer's constants (rink3dRenderer.ts), mirrored for the model
const PLAYER_FOLLOW_HL = 0.08
const MAX_RENDER_SPEED = 40
const CARRY_REACH_FT = 6.5
const CARRY_OPEN_FORE = 1.5
const CARRY_OPEN_MAX = 0.4
const CARRY_TURN_MAX = 1.3
const FPS = 60

it.skipIf(!process.env.CR_MEASURE)('carry reach: sim stream vs the drawn-carry model', () => {
  const games = Number(process.env.CR_GAMES ?? 10)
  const lead = process.env.CR_LEAD !== '0'
  const poseEvery = Number(process.env.CR_POSE ?? 12)
  const dbPath = findModDb()
  const data = dbPath ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(dbPath, 'utf8'))), { seed: 2029 }) : generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const rig = new AthleteRig(false, 0, new THREE.MeshStandardMaterial())
  rig.rightHanded = false
  rig.mirrorW = 0
  const w = oneHot('carry')

  const simAhead: number[] = []
  const simSide: number[] = []
  const simAheadFast: number[] = []
  const simAheadSlow: number[] = []
  const lag: number[] = []
  const lagFast: number[] = []
  const drawTgt: number[] = []
  const bladeAhead: number[] = []
  const shaft: number[] = []
  const gap: number[] = []
  const handAhead: number[] = []
  const earlyHand: number[] = []
  const earlyBlade: number[] = []
  const div: number[] = []
  const acc: number[] = []
  const tacc: number[] = []
  const velTau = Number(process.env.CR_VTAU ?? FOLLOW_LEAD.velTau)
  let snaps = 0
  let rigFrames = 0
  let posed = 0
  let lance = 0
  let early = 0
  let earlyLance = 0
  let carried = 0
  let outOfReach = 0

  for (let g = 0; g < games; g++) {
    const k = g
    const home = data.teams.get(teams[(k * 7) % teams.length]!)!
    const away = data.teams.get(teams[(k * 7 + 3 + (k % 5)) % teams.length]!)!
    const out = agentSimGame(home, away, res, { seed: 7000 + g })
    const homeIds = new Set(home.roster.map((r) => r as string))
    const tl = new MatchTimeline(out.stream, (id) => homeIds.has(id as string))
    // live windows: faceoff → whistle / goal / period end
    const live: Array<{ from: number; to: number }> = []
    {
      let open: number | null = null
      const bases = streamPeriodBases(out.stream)
      for (const e of out.stream) {
        const t = playAbsT(e, bases)
        if (e.type === 'faceoff') open = t
        else if ((e.type === 'whistle' || e.type === 'goal' || e.type === 'periodEnd' || e.type === 'gameEnd') && open !== null) {
          live.push({ from: open, to: t })
          open = null
        }
      }
    }
    const fol = new Map<string, { x: Spring1D; z: Spring1D; tx: number; tz: number; vx: number; vz: number; lead?: FollowLead; vPrev?: { x: number; z: number }; hist?: Array<{ x: number; z: number }>; tPrevV?: { x: number; z: number } }>()
    const dt = 1 / FPS
    for (const win of live) {
      fol.clear()
      for (let t = win.from; t < win.to; t += dt) {
        const s = tl.sampleAt(t)
        if (!s) continue
        const sides: Array<[typeof s.home, typeof s.homeIds, typeof s.homeFacing]> = [[s.home, s.homeIds, s.homeFacing], [s.away, s.awayIds, s.awayFacing]]
        const at = new Map<string, { sx: number; sz: number; dx: number; dz: number; face: number | undefined; v: number }>()
        for (const [pos, ids, face] of sides) {
          pos.forEach((p, i) => {
            const id = ids?.[i] as string | undefined
            if (!id) return
            const tx = p.x * 100
            const tz = p.y * 42.5
            let f = fol.get(id)
            if (!f) {
              f = { x: { pos: tx, vel: 0 }, z: { pos: tz, vel: 0 }, tx, tz, vx: 0, vz: 0 }
              fol.set(id, f)
            } else {
              // the renderer's follower (updatePose): the spring, aimed ahead by the target's own velocity
              const px = f.x.pos
              const pz = f.z.pos
              f.lead = followLeadStep(f.lead, tx, tz, dt, dt, MAX_RENDER_SPEED, velTau)
              if (f.tPrevV !== undefined && rigFrames % 4 === 0) tacc.push(Math.hypot((tx - f.tx) / dt - f.tPrevV.x, (tz - f.tz) / dt - f.tPrevV.z) / dt)
              f.tPrevV = { x: (tx - f.tx) / dt, z: (tz - f.tz) / dt }
              f.vx = f.lead.vx
              f.vz = f.lead.vz
              const ls = lead ? springLeadS(PLAYER_FOLLOW_HL, dt) : 0
              f.x = springStep(f.x, tx + f.vx * ls, dt, PLAYER_FOLLOW_HL)
              f.z = springStep(f.z, tz + f.vz * ls, dt, PLAYER_FOLLOW_HL)
              const st = Math.hypot(f.x.pos - px, f.z.pos - pz)
              if (st > MAX_RENDER_SPEED * dt) {
                const kk = (MAX_RENDER_SPEED * dt) / st
                const cx = px + (f.x.pos - px) * kk
                const cz = pz + (f.z.pos - pz) * kk
                f.x = { pos: cx, vel: (cx - px) / dt }
                f.z = { pos: cz, vel: (cz - pz) / dt }
              }
              f.tx = tx
              f.tz = tz
              // VT2 / VT4 on the modelled roots (every skater): drawn vs sim, snaps, and how hard the drawn root accelerates
              if (rigFrames % 4 === 0) div.push(Math.hypot(f.x.pos - tx, f.z.pos - tz))
              const vNow = { x: (f.x.pos - px) / dt, z: (f.z.pos - pz) / dt }
              if (f.vPrev && rigFrames % 4 === 0) acc.push(Math.hypot(vNow.x - f.vPrev.x, vNow.z - f.vPrev.z) / dt)
              f.vPrev = vNow
              f.hist = [...(f.hist ?? []), { x: f.x.pos, z: f.z.pos }].slice(-7)
              rigFrames++
              if (f.hist.length === 7) {
                const o = f.hist[0]!
                if (Math.hypot(f.x.pos - o.x, f.z.pos - o.z) / (6 * dt) > 45 || Math.hypot(f.x.pos - px, f.z.pos - pz) > 3) snaps++
              }
            }
            at.set(id, { sx: tx, sz: tz, dx: f.x.pos, dz: f.z.pos, face: face?.[i], v: Math.hypot(f.vx, f.vz) })
          })
        }
        const cid = s.carrier as string | null
        if (!cid) continue
        const c = at.get(cid)
        if (!c || c.face === undefined) continue
        carried++
        const pxw = s.puck.x * 100
        const pzw = s.puck.y * 42.5
        // the sim: puck vs body along his facing (rink: facing atan2(hy, hx))
        const hx = Math.cos(c.face)
        const hz = Math.sin(c.face)
        const ra = (pxw - c.sx) * hx + (pzw - c.sz) * hz
        const rs = -(pxw - c.sx) * hz + (pzw - c.sz) * hx
        simAhead.push(ra)
        simSide.push(Math.abs(rs))
        if (c.v > 18) simAheadFast.push(ra)
        else if (c.v < 8) simAheadSlow.push(ra)
        // the drawn root behind / ahead of the sim body, along his facing
        const lg = (c.sx - c.dx) * hx + (c.sz - c.dz) * hz
        lag.push(lg)
        if (c.v > 18) lagFast.push(lg)
        // the renderer's carry target in his root frame (gripFor / carrierOpen / carryDraw), left-handed
        let a = Math.atan2(Math.cos(c.face), Math.sin(c.face))
        const rel = (ang: number) => {
          const dx = pxw - c.dx
          const dz = pzw - c.dz
          return { x: dx * Math.cos(ang) - dz * Math.sin(ang), z: dx * Math.sin(ang) + dz * Math.cos(ang) }
        }
        {
          const r0 = rel(a)
          const d = Math.hypot(r0.x, r0.z)
          if (d >= 0.8 && d <= CARRY_REACH_FT) {
            const want = Math.asin(Math.min(1, Math.max(0, CARRY_OPEN_FORE - 0.75) / d))
            const have = Math.atan2(r0.x, r0.z)
            if (have < want) a -= Math.min(r0.z < 1.5 ? CARRY_TURN_MAX : CARRY_OPEN_MAX, want - have)
          }
        }
        const r = rel(a)
        if (Math.hypot(r.x, r.z) >= CARRY_REACH_FT) { outOfReach++; continue }
        const tgt = carryDraw(cid, t, r.x, r.z)
        drawTgt.push(tgt.z)
        const sinceDraw = t - win.from
        if (carried % poseEvery === 0 || sinceDraw < 7) {
          const sp = Math.min(1, c.v / 22)
          const ph = (t * 2.2) % 1
          rig.apply(0, 0, 0, skaterPose(ph * Math.PI * 2, sp, 0), { mode: 'carry' }, null, { w, bend: gripBend(w), armSwing: Math.sin(ph * Math.PI * 2), free: 1, puck: tgt, puckW: 1 })
          rig.root.updateMatrixWorld(true)
          const m = measurePosture(rig)
          const gs = measureGrip(rig)
          if (m && gs) {
            const l = isLance(gs)
            if (sinceDraw < 7) {
              early++
              earlyHand.push(gs.bladeAhead)
              earlyBlade.push(m.bladeAhead)
              if (l) earlyLance++
            }
            if (carried % poseEvery === 0) {
              posed++
              const b = rig.bladeWorld()
              if (b) gap.push(Math.hypot(b.x - tgt.x, b.z - tgt.z))
              handAhead.push(gs.bladeAhead)
              bladeAhead.push(m.bladeAhead)
              shaft.push(m.shaft)
              if (l) lance++
            }
          }
        }
      }
    }
  }
  const lines = [
    `carry reach (${games} games, ${dbPath ? 'imported' : 'generated'} league, follower lead ${lead ? 'ON' : 'off'}): ${carried} carried frames at ${FPS} Hz`,
    `SIM puck ahead of the body along his facing: p10 ${f2(q(simAhead, 0.1))} p50 ${f2(q(simAhead, 0.5))} p90 ${f2(q(simAhead, 0.9))} ft; across |side| p50 ${f2(q(simSide, 0.5))} p90 ${f2(q(simSide, 0.9))}; >18 ft/s p50 ${f2(q(simAheadFast, 0.5))}, <8 ft/s p50 ${f2(q(simAheadSlow, 0.5))}`,
    `drawn root behind the sim body along his facing: p50 ${f2(q(lag, 0.5))} p90 ${f2(q(lag, 0.9))} ft; >18 ft/s p50 ${f2(q(lagFast, 0.5))} p90 ${f2(q(lagFast, 0.9))}`,
    `drawn carry target ahead of the root: p10 ${f2(q(drawTgt, 0.1))} p50 ${f2(q(drawTgt, 0.5))} p90 ${f2(q(drawTgt, 0.9))} ft; out of reach ${outOfReach}`,
    `posed rig (${posed} frames): VT28 blade ahead of the skates p10 ${f2(q(bladeAhead, 0.1))} p50 ${f2(q(bladeAhead, 0.5))} p90 ${f2(q(bladeAhead, 0.9))} ft, rubric 1.5-2.5 ${share(bladeAhead, (v) => v >= 1.5 && v <= 2.5)}, VT28 band ${POSTURE.bladeAheadMin}-${POSTURE.bladeAheadMax} ${share(bladeAhead, (v) => v >= POSTURE.bladeAheadMin && v <= POSTURE.bladeAheadMax)}; shaft p50 ${f2(q(shaft, 0.5))} p90 ${f2(q(shaft, 0.9))} deg; blade to the carry target p50 ${f2(q(gap, 0.5))} p90 ${f2(q(gap, 0.9))} ft, within 0.6 ft ${share(gap, (v) => v <= 0.6)}; blade ahead of the top hand p50 ${f2(q(handAhead, 0.5))} p90 ${f2(q(handAhead, 0.9))} ft, at the lance reach (>= 2.5 ft) ${share(handAhead, (v) => v >= 2.5)}; lance ${((lance / Math.max(1, posed)) * 100).toFixed(1)}%`,
    `every skater (modelled root, ${rigFrames} rig-frames): VT2 drawn vs sim p50 ${f2(q(div, 0.5))} p95 ${f2(q(div, 0.95))} ft, ${share(div, (v) => v > 3)} > 3 ft; VT4 snaps ${((snaps / Math.max(1, rigFrames / FPS))).toFixed(4)} per rig-s; root accel p50 ${q(acc, 0.5).toFixed(1)} p99 ${q(acc, 0.99).toFixed(1)} p99.9 ${q(acc, 0.999).toFixed(1)} ft/s2 (the sim target's own: p50 ${q(tacc, 0.5).toFixed(1)} p99 ${q(tacc, 0.99).toFixed(1)} p99.9 ${q(tacc, 0.999).toFixed(1)}); lead velTau ${velTau}`,
    `first 7 s after each draw: ${early} posed carried frames, blade ahead of the skates p50 ${f2(q(earlyBlade, 0.5))} p90 ${f2(q(earlyBlade, 0.9))} ft, of the top hand p90 ${f2(q(earlyHand, 0.9))} ft, at the lance reach ${share(earlyHand, (v) => v >= 2.5)}, lance ${((earlyLance / Math.max(1, early)) * 100).toFixed(1)}%`,
  ]
  const outPath = join('.cache', `carry-reach-${process.env.CR_TAG ?? (lead ? 'lead' : 'nolead')}.txt`)
  mkdirSync('.cache', { recursive: true })
  writeFileSync(outPath, lines.join('\n') + '\n')
  console.log(lines.join('\n'))
}, 1_800_000)
