/** Faceoff posing (faceoffPose.ts): when each man is down, where the blades go, and that bent over the dot nobody is in anybody. */
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { FACEOFF_LINEUP } from '@engine/agent/faceoff'
import { AthleteRig } from './athlete'
import { centreBlade, crouchRig, FACEOFF_POSE, FACEOFF_ROOM, faceoffRoom, linesmanBend, LINESMAN, stanceAt, type FaceoffCue } from './faceoffPose'
import { skaterPose } from './pose'

const cue = (o: Partial<FaceoffCue> = {}): FaceoffCue => ({ t: 10, set: 8.6, x: 69, z: 22, winner: 'w', loser: 'l', tieUp: false, dir: { x: 1, z: 0 }, ...o })

describe('faceoff stance', () => {
  it('is down by the drop, held through the clash and gone within a second, for everybody', () => {
    for (const tieUp of [false, true]) {
      const c = cue({ tieUp })
      for (const [role, id] of [['centre', 'w'], ['centre', 'l'], ['wing', 'a'], ['wing', 'b'], ['back', 'd']] as const) {
        expect(stanceAt(c, role, id, c.set - 0.1)).toBe(0)
        expect(stanceAt(c, role, id, c.t - 0.1)).toBe(1)
        expect(stanceAt(c, role, id, c.t + 1)).toBe(0)
        // never a step in or out of it
        let was = 0
        for (let t = c.set - 0.2; t < c.t + 1.2; t += 1 / 60) {
          const w = stanceAt(c, role, id, t)
          expect(Math.abs(w - was)).toBeLessThan(0.12)
          was = w
        }
      }
      // locked up, the centres stay down longer than after a clean win
      if (tieUp) expect(stanceAt(c, 'centre', 'w', c.t + 0.45)).toBeGreaterThan(stanceAt(cue(), 'centre', 'w', c.t + 0.45))
    }
  })

  it('keeps each blade on its own side until the drop, meets over the dot, and the winner pulls it back', () => {
    const c = cue()
    for (const right of [false, true]) {
      const w0 = centreBlade(c, 'w', 1, 9.9, right)
      const l0 = centreBlade(c, 'l', -1, 9.9, right)
      expect(w0.x).toBeGreaterThan(c.x + 0.3)
      expect(l0.x).toBeLessThan(c.x - 0.3)
      const at = c.t + FACEOFF_POSE.clashS
      expect(Math.hypot(centreBlade(c, 'w', 1, at, right).x - c.x, centreBlade(c, 'w', 1, at, right).z - c.z)).toBeLessThan(0.2)
      expect(Math.hypot(centreBlade(c, 'l', -1, at, right).x - c.x, centreBlade(c, 'l', -1, at, right).z - c.z)).toBeLessThan(0.2)
      // back toward the winner's own end, round to his blade side (a left shot facing -x has his left at +z)
      const w1 = centreBlade(c, 'w', 1, c.t + 0.4, right)
      expect(w1.x).toBeGreaterThan(c.x + 1)
      expect(Math.sign(w1.z - c.z)).toBe(right ? -1 : 1)
      expect(centreBlade(c, 'l', -1, c.t + 0.4, right).x).toBeGreaterThan(c.x)
    }
    // tied up: still on the dot where a clean win is long gone
    const tie = centreBlade(cue({ tieUp: true }), 'w', 1, c.t + 0.3)
    expect(Math.hypot(tie.x - c.x, tie.z - c.z)).toBeLessThan(0.4)
  })

  it('draws men on top of each other apart after the drop, not before, and lets go', () => {
    const men = [{ id: 'w', x: 0, z: 0, centre: true }, { id: 'l', x: 2.7, z: 0, centre: true }, { id: 'q', x: 30, z: 0 }]
    expect(faceoffRoom(men, -0.1).size).toBe(0)
    const r = faceoffRoom(men, 0.3)
    expect(2.7 + r.get('l')!.dx - r.get('w')!.dx).toBeCloseTo(FACEOFF_ROOM.centreFt)
    expect(r.has('q')).toBe(false)
    for (const o of r.values()) expect(Math.hypot(o.dx, o.dz)).toBeLessThanOrEqual(FACEOFF_ROOM.maxFt + 1e-9)
    expect(faceoffRoom(men, FACEOFF_ROOM.offS).size).toBe(0)
  })

  it('has the linesman bent over the dot before he lets go and up again after', () => {
    expect(linesmanBend(10, 8.6, 8.6)).toBe(0)
    expect(linesmanBend(10, 8.6, 9.7)).toBe(1)
    expect(linesmanBend(10, 9.6, 9.75)).toBe(1) // a short hold too
    expect(linesmanBend(10, 8.6, 10 + LINESMAN.upAt + LINESMAN.upS)).toBe(0)
  })

  it('bends two centres to each other without a head or a trunk in the other man, skates where they were', () => {
    const rigs = [1, -1].map((own) => {
      const rig = new AthleteRig(false, 0, new THREE.MeshStandardMaterial())
      const p = { lean: FACEOFF_POSE.lean.centre, twist: -FACEOFF_POSE.twist.centre, look: 0.5, drop: FACEOFF_POSE.drop.centre, widen: 0, fwd: FACEOFF_POSE.fwd.centre }
      const body = skaterPose(0, 0, 0)
      const yaw = Math.atan2(-own, 0)
      rig.apply(own * FACEOFF_LINEUP.centreFt, 0, yaw, body, { mode: 'carry' })
      rig.root.updateMatrixWorld(true)
      const foot0 = rig.bones.foot_L.getWorldPosition(new THREE.Vector3())
      rig.preStick = (r) => crouchRig(r, p, 1)
      rig.apply(own * FACEOFF_LINEUP.centreFt, 0, yaw, body, { mode: 'carry' })
      rig.root.updateMatrixWorld(true)
      expect(rig.bones.foot_L.getWorldPosition(new THREE.Vector3()).distanceTo(foot0)).toBeLessThan(0.25)
      const at = (b: THREE.Bone) => b.getWorldPosition(new THREE.Vector3())
      const chest = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.bones.chest.getWorldQuaternion(new THREE.Quaternion()))
      // square down the rink at him, and down over it
      expect(Math.abs(Math.atan2(chest.z, -own * chest.x))).toBeLessThan(0.45)
      expect(at(rig.bones.head).y).toBeLessThan(foot0.y + 4.6)
      return { own, head: at(rig.bones.head), chest: at(rig.bones.chest) }
    })
    const [a, b] = rigs
    expect(a!.head.distanceTo(b!.head)).toBeGreaterThan(1.3)
    expect(a!.head.distanceTo(b!.head)).toBeLessThan(4.5) // ...but over the dot, not standing off it
    expect(a!.chest.distanceTo(b!.chest)).toBeGreaterThan(2)
    expect(a!.head.x).toBeGreaterThan(0.3)
    expect(b!.head.x).toBeLessThan(-0.3)
  })
})
