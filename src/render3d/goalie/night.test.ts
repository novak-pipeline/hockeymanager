import { writeFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import type { GameStream, Player, PlayerId } from '@domain'
import { playAbsT } from '@domain'
import { generateLeague } from '@data/generate'
import { agentSimGame } from '../../engine/agent/agentSim'
import { deadWindowsOf } from '../camera/stoppages'
import { nightAt, planNight, type Night } from './night'
import { standAt } from './footwork'
import * as THREE from 'three'
import { AthleteRig } from '../athlete'
import { poseGoalie } from './goalieRig'

/** The goalie's plan on a whole game: no sliding without a push, the save where the puck is, no two alike running. */
describe('the goalie\'s night', () => {
  let stream: GameStream, nights: Night[]
  beforeAll(() => {
    const data = generateLeague({ seed: 99 }), team = (i: number) => data.teams.get(data.league.teams[i]!)!
    stream = agentSimGame(team(0), team(1), (id: PlayerId): Player => data.players.get(id)!, { seed: 5000 }).stream
    const t0 = performance.now()
    nights = (['home', 'away'] as const).map((side) => {
      const ids = new Set<string>()
      for (const e of stream) if (e.type === 'frame') { ids.add((side === 'home' ? e.homeGoalie : e.awayGoalie).player as string); for (const m of side === 'home' ? e.home : e.away) ids.add(m.player as string) }
      const frame = stream.find((e) => e.type === 'frame')!
      return planNight({ stream, side, id: (side === 'home' ? frame.homeGoalie : frame.awayGoalie).player as string, mine: (id) => ids.has(id), dead: deadWindowsOf(stream) })
    })
    console.log('dead s', deadWindowsOf(stream).map((d) => Math.round(d.to - d.from)).join(' '))
    console.log('plan ms', Math.round(performance.now() - t0), nights.map((n) => [n.steps.length, n.acts.length, n.body.length]))
  }, 120000)

  it('plans every save', () => {
    const saves = stream.filter((e) => e.type === 'save')
    const got = nights.flatMap((n) => n.acts.filter((a) => a.what === 'save'))
    expect(got.length).toBe(saves.length)
  })

  it('keeps a standing skate still whenever he is not in a step', () => {
    for (const n of nights) for (let t = 5; t < 1200; t += 0.37) {
      const a = standAt(n.steps, n.track, t), b = standAt(n.steps, n.track, t + 0.02)
      if (a.u !== null || b.u !== null) continue
      expect(Math.hypot(a.L.x - b.L.x, a.L.z - b.L.z)).toBeLessThan(1e-6)
      expect(Math.hypot(a.R.x - b.R.x, a.R.z - b.R.z)).toBeLessThan(1e-6)
    }
  })

  it('skating home he turns one way round: his heading never changes over in a picture', () => {
    let skates = 0, most = 0, at = 0
    for (const n of nights) for (const s of n.steps) {
      if (s.kind !== 'skate') continue
      skates++
      for (let t = s.a - 0.1; t < s.b + 0.1; t += 1 / 120) {
        const a = standAt(n.steps, n.track, t).yaw, b = standAt(n.steps, n.track, t + 1 / 120).yaw, w = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) * 120
        if (w > most) { most = w; at = t }
      }
    }
    console.log('skates', skates, 'fastest turn rad/s', most.toFixed(1), 'at', at.toFixed(2))
    expect(skates).toBeGreaterThan(5)
    expect(most).toBeLessThan(20)
  })

  it('comes round on his knees by pushing off a planted skate, not like a turntable', () => {
    let turns = 0
    const slip: number[] = []
    for (const n of nights) for (const s of n.steps) {
      const turn = Math.atan2(Math.sin(s.to.yaw - s.from.yaw), Math.cos(s.to.yaw - s.from.yaw)), h = turn > 0 ? 'R' : 'L'
      const at = (t: number): { flat: number; x: number; z: number } => {
        const q = nightAt(n, t), l = q.shape[h], c = Math.cos(q.stand.yaw), k = Math.sin(q.stand.yaw)
        return { flat: l.flat, x: q.stand.x + l.a[0] * c + l.a[2] * k, z: q.stand.z - l.a[0] * k + l.a[2] * c }
      }
      if (!s.knees) continue
      turns++
      expect(Math.abs(turn)).toBeLessThan(1.2)
      expect(s.b - s.a).toBeGreaterThan(0.16 + Math.abs(turn) / 3.01)
      const A = at(s.a + 0.16), B = at(s.b - 0.18)
      if (A.flat > 0.95 && B.flat > 0.95 && s.b - s.a > 0.4 && s.d < 0.9) slip.push(Math.hypot(B.x - A.x, B.z - A.z))
    }
    console.log('knee turns', turns, 'planted', slip.length, 'slip', slip.map((x) => x.toFixed(2)).join(' '))
    expect(turns).toBeGreaterThan(5)
    expect(Math.max(...slip)).toBeLessThan(0.25)
  })

  // NIGHT_LOG=<file>: what was planned, for a look at the whole game at once
  it.skipIf(!process.env.NIGHT_LOG)('writes the night down', () => {
    const f = (v: readonly number[]): string => v.map((x) => x.toFixed(1)).join(',')
    const rows = nights.flatMap((n, i) => n.acts.map((a) => ({ t: a.t, s: `${a.t.toFixed(1)} ${i ? 'away' : 'home'} ${a.what} ${a.how}${a.hit ? ` hit ${f(a.hit)}` : ''}` }))).sort((a, b) => a.t - b.t)
    const steps = nights.flatMap((n) => n.steps), by: Record<string, number> = {}
    for (const s of steps) by[s.kind] = (by[s.kind] ?? 0) + 1
    writeFileSync(process.env.NIGHT_LOG!, JSON.stringify(by) + '\n' + rows.map((r) => r.s).join('\n'))
  })

  it('never jumps: hips, hands and ankles move no faster than a man can', () => {
    const worst: Array<[number, number, string]> = []
    for (const n of nights) {
      let was: ReturnType<typeof nightAt> | null = null
      for (let t = 5; t < 1200; t += 1 / 60) {
        const s = nightAt(n, t)
        if (was && !(s.stand.step?.kind === 'jump')) {
          const v = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!) * 60
          for (const [k, x] of [['hip', v(s.shape.hip, was.shape.hip)], ['glove', v(s.shape.glove.p, was.shape.glove.p)], ['ankle', v(s.shape.L.a, was.shape.L.a)]] as const) worst.push([x, t, k])
        }
        was = s
      }
    }
    worst.sort((a, b) => b[0] - a[0])
    console.log('fastest', worst.slice(0, 8).map((w) => `${w[2]} ${w[0].toFixed(0)}ft/s @${w[1].toFixed(2)}`).join(' | '))
    expect(worst[0]![0]).toBeLessThan(60)
  })

  it('never turns his blocker over in one picture, though a move is cut short', () => {
    let most = 0
    for (const n of nights) {
      let was = nightAt(n, 5).shape.block.n
      for (let t = 5; t < 1200; t += 1 / 60) {
        const now = nightAt(n, t).shape.block.n
        most = Math.max(most, Math.hypot(now[0] - was[0], now[1] - was[1], now[2] - was[2])); was = now
      }
    }
    // (a rebound pushed off to the side was one jump of .8)
    expect(most).toBeLessThan(0.45)
  })

  it('stands up while the puck is far out, and is down in his crouch before a shot leaves the blade', () => {
    const shots = stream.filter((e) => e.type === 'shot'), saves = stream.filter((e) => e.type === 'save')
    let seen = 0
    for (const n of nights) {
      const tr = n.track, at = (t: number): number => tr.deep![Math.min(tr.n - 1, Math.round(t / tr.dt))]!
      for (const a of n.acts) {
        if (a.what !== 'save') continue
        const shot = shots.filter((e) => playAbsT(e) < a.t).at(-1)
        if (!shot || a.t - playAbsT(shot) > 2) continue
        seen++
        expect(at(playAbsT(shot)), `the shot at ${playAbsT(shot).toFixed(2)}`).toBeGreaterThan(0.85)
      }
      let live = 0, up = 0
      for (let i = 0; i < tr.n; i++) if (tr.ready[i]! > 0.99) { live++; if (tr.deep![i]! < 0.5) up++ }
      expect(up / live).toBeGreaterThan(0.2)
    }
    expect(seen).toBeGreaterThan(saves.length * 0.8)
  })

  it('stands nearly straight with the puck at the other end, and never while a shot is on its way', () => {
    const shots = stream.filter((e) => e.type === 'shot')
    for (const n of nights) {
      const tr = n.track, hip = (t: number): number => nightAt(n, t).shape.hip[1]
      let most = 0, straight = 0
      for (let i = 0; i < tr.n; i++) if (tr.tall![i]! > 0.98) { straight++; most = Math.max(most, hip(i * tr.dt)) }
      expect(straight * tr.dt).toBeGreaterThan(60)
      expect(most).toBeGreaterThan(3.15)
      for (const a of n.acts) {
        const shot = a.what === 'save' ? shots.filter((e) => playAbsT(e) < a.t).at(-1) : undefined
        if (shot && a.t - playAbsT(shot) <= 2) expect(tr.tall![Math.round(playAbsT(shot) / tr.dt)]!, `the shot at ${playAbsT(shot).toFixed(2)}`).toBeLessThan(0.15)
      }
    }
  })

  it('no arm is left behind his back: not when he looks round at one that went by, not after a hand flung wide', () => {
    const rig = new AthleteRig(true, 0, new THREE.MeshStandardMaterial()), at = (b: 'chest'): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(rig.bones[b].matrixWorld), bad: string[] = []
    let looked = 0, quick = 0
    for (const n of nights) for (const a of n.acts) {
      if (a.what === 'life' || a.what === 'seal') continue
      let was: Record<string, THREE.Vector3> = {}
      for (let t = a.t - 0.3; t < a.t + 2.2; t += 1 / 30) {
        const { shape } = nightAt(n, t), is: Record<string, THREE.Vector3> = {}
        poseGoalie(rig, { x: 0, z: 0, yaw: 0, shape, puck: [0, 0.1, 20] })
        const inv = rig.bones.chest.matrixWorld.clone().invert(), C = (b: string): THREE.Vector3 => at(b as 'chest').applyMatrix4(inv)
        looked++
        for (const [h, m] of [['L', 1], ['R', -1]] as const) {
          const s = C(`upperarm_${h}`), e = C(`forearm_${h}`).sub(s), w = C(`hand_${h}`).sub(s), on = h === 'L' ? shape.glove.c : shape.block.c
          is[h] = e
          if (was[h]) quick = Math.max(quick, was[h]!.distanceTo(e) * 30)
          // (further back the lower it hangs; the hand that meets the puck is where the puck is)
          if (-e.z > 0.4 + 0.45 * Math.max(0, -e.y / rig.dims.upperArm)) bad.push(`${t.toFixed(1)} ${a.how} elbow ${h} ${e.z.toFixed(2)}`)
          if (on < 0.7 && w.x * m > 0.4 && w.z < 0.05) bad.push(`${t.toFixed(1)} ${a.how} hand ${h} ${w.z.toFixed(2)}`)
        }
        was = is
      }
    }
    console.log('arms: pictures', looked, 'behind him', bad.length, 'quickest elbow ft/s', quick.toFixed(0))
    expect(looked).toBeGreaterThan(2000)
    expect(bad, bad.slice(0, 5).join('; ')).toEqual([])
  })

  it('never makes the same save twice running', () => {
    for (const n of nights) {
      const s = n.acts.filter((a) => a.what === 'save')
      const same = s.filter((a, i) => i > 0 && a.how === s[i - 1]!.how && Math.sign(a.hit![0]) === Math.sign(s[i - 1]!.hit![0])).length
      console.log('saves', s.length, 'same way running', same, s.map((a) => a.how).join(' '))
      expect(same / s.length).toBeLessThan(0.2)
    }
  })
})
