import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { GameStream } from '@domain'
import { AthleteRig } from '../athlete'
import { gloveMiddle, poseGoalie } from './goalieRig'
import { nightAt, planNight, toLocal } from './night'
import { lookOf } from './look.meter'
import { CHEER_S } from './shoots'

const rig = new AthleteRig(true, 0, new THREE.MeshStandardMaterial())
const AT = 6, IN = 8.3
/** He stands beside a puck he has stopped, `out` ft off his line, and shoots it the length of the ice at 6 s; `goal` = it goes in. */
function night(e: 1 | -1, goal: boolean, out: number, y: number) {
  const px = e * (89 + out), py = y, to = { x: -e, y: goal ? 0.02 : 0.25 }, own = -e
  const stream = [] as unknown[]
  for (let k = 0; k <= 80; k++) {
    const t = k / 4, s = t - AT, u = Math.max(0, Math.min(1, s / 2.3))
    const g = { player: 'g1', pos: { x: (px + e * 0.5) / 100, y: (py + own * 1.9) / 42.5 }, facing: e > 0 ? Math.PI : 0 }
    stream.push({ type: 'frame', t, period: 1, playT: t, puck: { x: (px + (to.x * 89 - px) * u) / 100, y: (py + (to.y * 42.5 - py) * u) / 42.5 }, home: [], away: [], homeGoalie: g, awayGoalie: { player: 'g2', pos: { x: to.x * 0.88, y: 0 } } })
    if (t === AT) stream.push({ type: goal ? 'shot' : 'missedShot', t, period: 1, playT: t, shooter: 'g1', from: { x: px / 100, y: py / 42.5 }, target: to, ...(goal ? {} : { result: 'wide' }) })
  }
  if (goal) stream.push({ type: 'goal', t: IN, period: 1, playT: IN, scorer: 'g1', assists: [], strength: 'en', pos: { x: px / 100, y: py / 42.5 } })
  return { n: planNight({ stream: stream as GameStream, side: 'home', id: 'g1', mine: (id) => id === 'g1', dead: goal ? [{ from: IN, to: 20 }] : [] }), puck: { x: px, z: py }, way: new THREE.Vector3(to.x * 89 - px, 0, to.y * 42.5 - py).normalize() }
}
const blade = (): THREE.Vector3 => rig.bones.stick_blade.localToWorld(new THREE.Vector3(0.5, 0.35, 0))

describe('a goalie shoots at the empty net', () => {
  for (const e of [1, -1] as const) for (const [out, y] of [[5, 4.6], [5, -4.6], [-6, 3], [-6, -5]] as const) it(`with both hands, the blade from behind the puck through it (end ${e}, ${out} ft behind the line, ${y} over)`, () => {
    const { n, puck, way } = night(e, false, out, y)
    expect(n.acts.filter((a) => a.what === 'shot')).toHaveLength(1)
    const along: Record<string, number> = {}
    for (let s = -1.5; s < 3; s += 0.05) {
      const { stand, shape } = nightAt(n, AT + s)
      poseGoalie(rig, { x: stand.x, z: stand.z, yaw: stand.yaw, shape, puck: toLocal(stand, puck.x, 0.1, puck.z) })
      const b = blade(), d = b.clone().sub(new THREE.Vector3(puck.x, 0, puck.z)), { v } = lookOf(rig, { ...puck, y: 0 }, null, 0), k = s.toFixed(2)
      const f = d.dot(way), side = Math.hypot(d.x - way.x * f, d.z - way.z * f)
      const on = rig.bones.hand_R.localToWorld(new THREE.Vector3(0.02, -0.35, -0.19)), shaft = new THREE.Vector3(0, 1, 0).applyQuaternion(rig.bones.stick.getWorldQuaternion(new THREE.Quaternion())), g = gloveMiddle(rig, new THREE.Vector3()).sub(on)
      const off = g.clone().addScaledVector(shaft, -g.dot(shaft)).length()
      // both hands on it from before he draws it back until he has watched it go; no wrist folded, nothing in his pads or his body
      if (s > -0.36 && s < 0.6) {
        expect(off, `the glove off the shaft at ${k}`).toBeLessThan(0.2)
        expect(v.wristL, `glove wrist at ${k}`).toBeLessThan(58)
        expect(v.wristR, `blocker wrist at ${k}`).toBeLessThan(75)
        expect(Math.max(v.glovePad, v.blockPad), `a hand in a pad at ${k}`).toBeLessThan(0.35)
        expect(Math.max(v.gloveBody, v.blockBody), `a hand in his body at ${k}`).toBeLessThan(0.1)
      }
      expect(v.trunkIron, `in the post at ${k}`).toBeLessThan(0.05)
      along[k] = f
      if (Math.abs(s) < 0.01) { expect(Math.abs(f)).toBeLessThan(0.7); expect(side).toBeLessThan(0.6); expect(b.y).toBeLessThan(0.45) }
    }
    expect(along['-0.15']).toBeLessThan(-1.2)
    expect(along['0.10']).toBeGreaterThan(1)
  })
  it('and when it goes in, his arms go up', () => {
    const { n } = night(1, true, 5, 4.6), up = (t: number): number => {
      const { stand, shape } = nightAt(n, t)
      poseGoalie(rig, { x: stand.x, z: stand.z, yaw: stand.yaw, shape, puck: [0, 0, 40] })
      return gloveMiddle(rig, new THREE.Vector3()).y - rig.bones.head.getWorldPosition(new THREE.Vector3()).y
    }
    expect(n.acts.filter((a) => a.what === 'scored')).toHaveLength(1)
    expect(up(IN - 0.1)).toBeLessThan(0)
    expect(up(IN + CHEER_S.up + 0.3)).toBeGreaterThan(0.2)
  })
})
