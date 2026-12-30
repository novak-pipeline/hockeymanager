import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { playAbsT, type PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { agentSimGame } from '../../engine/agent/agentSim'
import { deadWindowsOf } from '../camera/stoppages'
import { normXtoWorld, normYtoWorld } from '../math'
import { AthleteRig } from '../athlete'
import { GOALIE_REACTIONS, goalieReactPose } from '../goalieReact'
import { TALL } from './after'
import { beatenShape, beatenTurn, LOOP, postStand } from './beaten'
import { eyesOn, type Eyes } from './eyes'
import { poseGoalie } from './goalieRig'
import { lookOf, momentOf, wrong, type Look } from './look.meter'
import { nightAt, planNight, toLocal } from './night'
import { EASY, FLY, REST, SET, STAND, WATCH } from './shapes'
import { styleOf } from './style'

const rig = new AthleteRig(true, 0, new THREE.MeshStandardMaterial())

/** What Max saw: "staring at the puck like that and the glove looking janky a lot". */
describe('how the goalie looks', () => {
  it('holds his glove on a straight wrist, open to the shooter, wherever he only stands and waits', () => {
    const shooter = { x: 0, y: 1, z: 25 }
    for (const [name, shape] of Object.entries({ SET, EASY, WATCH, STAND, FLY, TALL, ...Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].map((k) => [`style ${k}`, styleOf(k).set])) })) {
      poseGoalie(rig, { x: 0, z: 0, yaw: 0, shape, puck: [0, 0.1, 25] })
      const { v } = lookOf(rig, shooter, null, 0)
      expect(v.wristL, name).toBeLessThan(36.5)
      expect(v.gloveShut, name).toBeLessThan(45)
      expect(v.gloveUp, name).toBeLessThan(0)
    }
    poseGoalie(rig, { x: 0, z: 0, yaw: 0, shape: REST, puck: [0, 0.1, 25] })
    expect(lookOf(rig, shooter, null, 0).v.lean).toBeLessThan(55)
  })

  it('beaten, stays up with his trunk and head clear of the iron, and his look back is a short one', () => {
    for (const e of [-1, 1]) for (const z of [-1.8, 0, 1.8]) for (const out of [1.2, 3]) for (const kind of GOALIE_REACTIONS) {
      if (kind === 'bottle') continue
      const from = { x: e * (89 - out), z, yaw: (-e * Math.PI) / 2 }, post = postStand(from), turn = kind === 'post' ? post.yaw : beatenTurn(kind, from)
      for (let s = 3.2; s < 10; s += 0.1) {
        const k = goalieReactPose(kind, s).bodyTurn, at = { x: kind === 'post' ? post.x : from.x, z: kind === 'post' ? post.z : from.z, yaw: from.yaw + turn * k }
        poseGoalie(rig, { ...at, shape: beatenShape(EASY, kind, s, at, z >= 0 ? 1 : -1), puck: [0, 0, 20] })
        const { v } = lookOf(rig, { x: 0, y: 0, z: 0 }, null, 0), what = `${kind} end ${e} z ${z} out ${out} s ${s.toFixed(1)}`
        expect(v.lean, what).toBeLessThan(45)
        expect(v.wristL, what).toBeLessThan(40)
        expect(v.gloveUp > 0.1 && kind !== 'post', what).toBe(false)
        for (const q of ['neck', 'twist', 'headIron', 'trunkIron', 'gloveBody'] as const) expect(v[q], `${what} ${q}`).toBeLessThan({ neck: 78, twist: 42, headIron: 0.05, trunkIron: 0.08, gloveBody: 0.1 }[q])
      }
    }
    let back = 0
    for (let s = 0; s < 12; s += 0.1) if (goalieReactPose('net', s).headTurn > 0.5) back += 0.1
    expect(back).toBeLessThan(2.2)
    expect(LOOP.from + LOOP.secs).toBeLessThan(10)
  })

  it('does next to nothing a body cannot, over two periods of a game', () => {
    const data = generateLeague({ seed: 99 }), team = (i: number) => data.teams.get(data.league.teams[i]!)!
    const stream = agentSimGame(team(0), team(1), (id: PlayerId) => data.players.get(id)!, { seed: 5000 }).stream, frames = stream.flatMap((e) => (e.type === 'frame' ? [e] : [])), dead = deadWindowsOf(stream), T = frames.map((f) => playAbsT(f))
    const n: Record<string, number> = {}, dt = 1 / 15; let secs = 0
    for (const side of ['home', 'away'] as const) {
      const g = `${side}Goalie` as const, id = frames[0]![g].player as string, night = planNight({ stream, side, id, mine: (x) => x === id, dead })
      let was: Look | null = null, eyes: Eyes | undefined, i = 0
      for (let t = 5; t < 2400; t += dt) {
        while (i < T.length - 2 && T[i + 1]! <= t) i++
        const f = frames[i]!, { stand: st, shape } = nightAt(night, t), puck = { x: normXtoWorld(f.puck.x), y: 0.05 + (f.puckZ ?? 0), z: normYtoWorld(f.puck.y) }
        if (Math.abs(st.x) < 45) { was = null; continue }
        const e = eyesOn(eyes, puck, toLocal(st, puck.x, puck.y, puck.z), dt); eyes = e.eyes
        poseGoalie(rig, { x: st.x, z: st.z, yaw: st.yaw, shape, puck: e.at })
        const l = lookOf(rig, puck, was, dt), down = Math.min(rig.bones.foot_L.matrixWorld.elements[13]!, rig.bones.foot_R.matrixWorld.elements[13]!) < 0.6
        was = l; secs += dt
        for (const k of wrong(l, momentOf({ night, dead, goals: [] }, t, down), down, night.acts.some((a) => a.what === 'poke' && t > a.t - 0.3 && t < a.t + 0.9))) n[k] = (n[k] ?? 0) + 1
      }
    }
    const share = (k: string): number => ((n[k] ?? 0) * dt) / secs, all = JSON.stringify(n)
    // (of all the time: his glove wrist was folded in 44 % of it, the blocker's in 24 %)
    for (const k of ['wristL', 'rollL', 'gloveUp', 'neck', 'twist', 'headIron', 'trunkIron']) expect(share(k), all).toBeLessThan(0.0005)
    expect(share('wristR'), all).toBeLessThan(0.01)
    expect(share('glovePad') + share('blockPad') + share('gloveIron') + share('blockIron'), all).toBeLessThan(0.004)
    expect(share('gloveShut'), all).toBeLessThan(0.006)
  }, 120000)
})
