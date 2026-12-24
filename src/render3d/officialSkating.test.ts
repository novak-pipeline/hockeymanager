import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from './athlete'
import { OfficialSkating } from './officialSkating'

const DT = 1 / 60
/** Skate a rig along `speed`/`turn` for `secs`; what his skates and legs did, frame by frame. */
function skate(secs: number, speed: (t: number) => number, turn: (t: number) => number = () => 0) {
  const rig = new AthleteRig(false, 3, new THREE.MeshBasicMaterial())
  const crew = new OfficialSkating()
  const names = ['thigh_L', 'thigh_R', 'shin_L', 'shin_R', 'foot_L', 'foot_R'] as const
  const was = new Map<string, THREE.Quaternion>()
  const at = new Map<string, THREE.Vector3>()
  let yaw = 0, fastest = 0, lowest = Infinity, highestLow = 0, slide = 0
  for (let i = 0; i < secs * 60; i++) {
    const t = i * DT, v = speed(t)
    yaw += turn(t) * DT
    rig.root.rotation.y = yaw
    rig.root.position.x += Math.sin(yaw) * v * DT
    rig.root.position.z += Math.cos(yaw) * v * DT
    rig.root.updateMatrixWorld(true)
    crew.pose(rig, { dt: DT, cut: i === 0, vx: Math.sin(yaw) * v, vz: Math.cos(yaw) * v, look: 0, bend: 0, busyArms: false })
    rig.root.updateMatrixWorld(true)
    const blades: number[] = []
    for (const n of names) {
      const q = rig.bones[n].quaternion
      const p = was.get(n)
      if (p && i > 30) fastest = Math.max(fastest, q.angleTo(p) / DT)
      was.set(n, q.clone())
      if (!n.startsWith('foot')) continue
      const steel = new THREE.Vector3(0, -rig.dims.skate, 0).applyMatrix4(rig.bones[n].matrixWorld)
      blades.push(steel.y)
      const s = at.get(n)
      if (s && i > 30 && steel.y < 0.02 && s.y < 0.02) slide = Math.max(slide, Math.hypot(steel.x - s.x, steel.z - s.z) / DT)
      at.set(n, steel)
    }
    lowest = Math.min(lowest, ...blades)
    highestLow = Math.max(highestLow, Math.min(...blades))
  }
  return { fastest, lowest, highestLow, slide }
}

describe('how an official skates', () => {
  it('standing, his skates do not move', () => {
    const r = skate(6, () => 0)
    expect(r.slide).toBeLessThan(0.05)
    expect(r.lowest).toBeGreaterThan(-0.03)
  })
  it('always has a blade on the ice and never one through it', () => {
    const r = skate(12, (t) => 9 + 8 * Math.sin(t))
    expect(r.highestLow).toBeLessThan(0.05)
    expect(r.lowest).toBeGreaterThan(-0.05)
  })
  it('turning as he skates, forward or round behind himself, no leg jumps', () => {
    const r = skate(12, (t) => 9 + 4 * Math.sin(t * 0.8), (t) => 2.2 * Math.sin(t * 0.9))
    expect(r.fastest).toBeLessThan(25)
  })
})
