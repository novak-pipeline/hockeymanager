/** Faceoff posing (faceoffPose.ts): when each man is down, where the blades go, and that bent over the dot nobody is in anybody. */
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { FACEOFF_LINEUP } from '@engine/agent/faceoff'
import { ALL_DOTS_FT } from '@engine/agent/rink'
import { AthleteRig } from './athlete'
import { centreBlade, crouchRig, FACEOFF_POSE, FACEOFF_ROOM, faceoffRoom, linesmanBend, LINESMAN, stanceAt, wingFrom, wingHold, wingSet, type FaceoffCue } from './faceoffPose'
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

  it('lets a wing skate off across the dot\'s line without holding him back or throwing him over', () => {
    for (let k = 0; k < 40; k++) for (const own of [1, -1]) {
      const c = { t: 40 + k * 61.3, set: 38 + k * 61.3, x: 69, z: -22, winner: 'a', loser: 'b', tieUp: false }, id = `p${k}`
      // (off across the dot, as hard as skates push)
      const lineAt = (t: number) => ({ x: c.x + own * (FACEOFF_LINEUP.wingFt - 6 * Math.max(0, t - c.t) ** 2), z: -38.5 })
      let was: number | null = null
      for (let t = c.t; t < c.t + 1.6; t += 1 / 60) {
        const at = wingFrom(c, id, t, lineAt), off = wingSet(c, id, at.x, at.z, t).dx * wingHold(c, id, t)
        // (what the set adds to his speed: the ease off his spot, never a leap)
        if (was !== null) expect(Math.abs(off - was) * 60).toBeLessThan(9)
        was = off
      }
      expect(was).toBeCloseTo(0)
    }
  })

  it('stands the wings beside each other, turned to the dot, on their own sides, sticks in their own lanes, at every dot', () => {
    const off = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
    const bent = new Set<string>()
    for (const d of ALL_DOTS_FT) for (let k = 0; k < 12; k++) {
      const c = { t: 40 + k * 61.3, set: 38, x: d.x, z: d.y, winner: 'a', loser: 'b', tieUp: false }
      for (const s of [-1, 1]) {
        const men = ([1, -1] as const).map((own) => {
          const x = d.x + own * FACEOFF_LINEUP.wingFt
          const z = d.y + s * FACEOFF_LINEUP.hashFt
          const id = `p${own}${s}${k}`
          return { own, id, x, z, w: wingSet(c, id, x, z, c.t, k % 2 > 0) }
        })
        const lanes = men.map(({ own, id, x, z, w }) => {
          const px = x + w.dx
          expect(off(w.yaw, Math.atan2(d.x - px, d.y - z)) * 180 / Math.PI).toBeLessThan(35)
          // his own side, both skates (about a foot either side of his hips) behind the hash mark at an end dot
          expect((px - d.x) * own).toBeGreaterThan(Math.abs(d.x) > 30 ? 2.96 + 1 : 2)
          expect(Math.hypot(px - d.x, z - d.y)).toBeGreaterThan(15.5)
          expect(wingHold(c, id, c.t)).toBeGreaterThan(0.99)
          bent.add(`${w.drop.toFixed(2)} ${w.widen.toFixed(2)} ${w.lean.toFixed(2)}`)
          // the shaft on the ice, from his hands to the blade, for either hand
          return [1, -1].map((h) => {
            const at = (a: number, side: number) => ({ x: px + Math.sin(w.yaw) * a + Math.cos(w.yaw) * side, z: z + Math.cos(w.yaw) * a - Math.sin(w.yaw) * side })
            return [at(0.8, 0), at(FACEOFF_POSE.wing.ahead, h * (FACEOFF_POSE.wing.side + 0.1))] as const
          })
        })
        // (each stays on his own side of the line between them: no shaft can cross the other)
        for (const [i, m] of men.entries()) for (const [a, b] of lanes[i]!) for (const p of [a, b]) expect((p.x - d.x) * m.own).toBeGreaterThan(0)
        const gap = Math.abs(men[0]!.x + men[0]!.w.dx - men[1]!.x - men[1]!.w.dx)
        expect(gap).toBeGreaterThan(4)
        expect(gap).toBeLessThan(10.4)
        // never two the same
        expect(Math.abs(men[0]!.w.yaw + men[1]!.w.yaw) + Math.abs(men[0]!.w.dx + men[1]!.w.dx) + Math.abs(men[0]!.w.drop - men[1]!.w.drop)).toBeGreaterThan(0.01)
      }
    }
    expect(bent.size).toBeGreaterThanOrEqual(48) // (every one of them his own)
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
