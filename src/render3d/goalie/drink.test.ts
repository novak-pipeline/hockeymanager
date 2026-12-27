import { MeshBasicMaterial, Vector3 } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { AthleteRig } from '../athlete'
import { BOTTLE } from '../bottle'
import { goalieReactPose } from '../goalieReact'
import { eased } from './after'
import { DRINK_S, DRINK_STAND, drinkAt, drinkStand, IN_FIST, poseDrink, type Drink } from './drink'
import { lastReach } from './goalieRig'
import { EASY, type V } from './shapes'

const NET = 89, BEHIND = 0.34, FOOT = 4.062

describe('the beaten goalie drinks', () => {
  let rig: AthleteRig
  beforeEach(() => { rig = new AthleteRig(true, 0, new MeshBasicMaterial()) })
  /** The whole picture at `s`, as the renderer makes it, in his own frame. */
  const at = (s: number, foot: V): { d: Drink; hand: Vector3; head: Vector3; short: number } => {
    const d = poseDrink(rig, { x: 0, z: 0, yaw: 0 }, eased(EASY, goalieReactPose('bottle', s).tall, 0), s, foot, foot)
    return { d, hand: IN_FIST.clone().applyMatrix4(rig.bones.hand_R.matrixWorld), head: new Vector3().setFromMatrixPosition(rig.bones.head.matrixWorld), short: lastReach.block }
  }
  const feet = (['left', 'right'] as const).map((k) => {
    const a = DRINK_STAND.turn[k], r = DRINK_STAND.out[k] + BEHIND
    return [k, [Math.sin(a) * r, FOOT, Math.cos(a) * r] as V] as const
  })

  it('goes to where the bottle is within reach, on the side he turns to', () => {
    for (const end of [-1, 1]) {
      const yaw = end > 0 ? -Math.PI / 2 : Math.PI / 2, s = drinkStand(end, NET, BEHIND, yaw), now = yaw + s.yaw
      const dx = end * (NET + BEHIND) - s.x, local = Math.atan2(dx * Math.cos(now), dx * Math.sin(now))
      expect(local).toBeCloseTo(end > 0 ? DRINK_STAND.turn.right : DRINK_STAND.turn.left, 5)
      expect(Math.abs(s.x)).toBeLessThan(NET)
    }
  })

  it('takes it from its holder and puts it back exactly there', () => {
    for (const [, foot] of feet) for (const s of [DRINK_S.up[0], DRINK_S.put[1]]) {
      const { d } = at(s, foot)
      expect(d.bottle!.at.distanceTo(new Vector3(foot[0], foot[1] + BOTTLE.grip, foot[2]))).toBeLessThan(1e-6)
      expect(d.bottle!.up.y).toBeCloseTo(1, 6)
    }
    for (const s of [0, 4, DRINK_S.up[0] - 0.01, DRINK_S.put[1] + 0.01, 12]) expect(at(s, feet[0]![1]).d.bottle).toBe(null)
  })

  it('has it in his fist as long as he has it: no gap, never out of his reach', () => {
    for (const [k, foot] of feet) for (let s = DRINK_S.down[1]; s <= DRINK_S.put[1]; s += 1 / 30) {
      const { d, hand, short } = at(s, foot), spot = d.bottle?.at ?? new Vector3(foot[0], foot[1] + BOTTLE.grip, foot[2])
      expect(hand.distanceTo(spot), `${k} ${s.toFixed(2)} short ${short.toFixed(2)}`).toBeLessThan(0.02)
    }
  })

  it('moves like a man: no jump of the hand, the stick or the bottle', () => {
    for (const [k, foot] of feet) {
      const was: Vector3[][] = [], dt = 1 / 60
      for (let s = 0.5; s < 12.6; s += dt) {
        at(s, foot)
        const now = (['hand_R', 'hand_L', 'stick', 'head'] as const).map((b) => new Vector3().setFromMatrixPosition(rig.bones[b].matrixWorld))
        const [a, b] = was
        if (a && b) now.forEach((p, i) => {
          // (before he has begun with it the stick is where his straightening body has it: after.ts, night.ts)
          if (i === 2 && (s < DRINK_S.meet[0] || s > DRINK_S.home[1] - 0.3)) return
          const v = p.distanceTo(b[i]!) / dt, pull = p.clone().addScaledVector(b[i]!, -2).add(a[i]!).length() / dt / dt
          expect(v, `${k} ${s.toFixed(2)} ${i}`).toBeLessThan(7)
          expect(pull, `${k} ${s.toFixed(2)} ${i}`).toBeLessThan(45)
        })
        if (was.length === 2) was.shift()
        was.push(now)
      }
    }
  })

  it('takes his blocker over there and back without putting its board through the bottle, the crossbar or his mask', () => {
    for (const [k, foot] of feet) {
      const r = Math.hypot(foot[0], foot[2]), to = new Vector3(foot[0] / r, 0, foot[2] / r)
      for (let s = DRINK_S.lent; s < DRINK_S.had; s += 1 / 30) {
        if (s > DRINK_S.down[0] && s < DRINK_S.off[1]) continue
        at(s, foot)
        const M = rig.bones.hand_R.matrixWorld, head = new Vector3(0, 0.25, 0.1).applyMatrix4(rig.bones.head.matrixWorld)
        for (let y = -0.9; y < 0.31; y += 0.2) for (let z = -0.33; z < 0.34; z += 0.11) for (const x of [-0.26, -0.16]) {
          const p = new Vector3(x, y, z).applyMatrix4(M), up = Math.max(FOOT, Math.min(FOOT + BOTTLE.spout, p.y)), say = `${k} ${s.toFixed(2)}`
          expect(p.distanceTo(new Vector3(foot[0], up, foot[2])) - BOTTLE.r, say).toBeGreaterThan(-0.02)
          expect(Math.hypot(p.dot(to) - (r - BEHIND), p.y - 4) - 0.1, say).toBeGreaterThan(-0.02)
          expect(p.distanceTo(head) - 0.5, say).toBeGreaterThan(0)
        }
      }
    }
  })

  it('is the same picture after a jump in time as when played through', () => {
    const spots = (): number[] => (['hand_R', 'hand_L', 'stick', 'head'] as const).flatMap((b) => rig.bones[b].matrixWorld.toArray())
    for (const [, foot] of feet) for (const s of [4.6, 6.3, 7.2, 9, 10.4]) {
      for (let q = s - 1; q < s; q += 1 / 60) at(q, foot)
      at(s, foot)
      const played = spots()
      at(11.9, foot); at(s, foot)
      spots().forEach((x, i) => expect(x).toBeCloseTo(played[i]!, 9))
    }
  })

  it('is a pose at every moment, the very ends of each move and the pictures right beside them too', () => {
    const ends = Object.values(DRINK_S).flat(2) as number[]
    // (6.899999999992815: the picture that lost his shirt; a share a hair over 1 is a power of less than nothing)
    for (const e of ends) for (let i = -4000; i <= 4000; i++) for (const x of [e + i * 1e-12, e + i * 1e-8]) {
      const d = drinkAt(x)
      if (Math.min(d.lift, d.over, d.down) < 0 || Math.max(d.lift, d.over, d.down) > 1) expect.fail(`${x}: ${d.lift} ${d.over} ${d.down}`)
    }
    for (const [k, foot] of feet) for (const e of ends) for (const s of [e, 6.899999999992815, e - 7.3e-12, e + 7.3e-12, e - 1e-4, e + 1e-4]) {
      const { d } = at(s, foot)
      for (const b of Object.values(rig.bones)) expect(b.matrixWorld.elements.every(Number.isFinite), `${k} ${s}`).toBe(true)
      if (d.bottle) expect(Number.isFinite(d.bottle.at.length() + d.bottle.up.length()), `${k} ${s}`).toBe(true)
    }
  })

  it('squirts it from just off the bars, spout toward him, and only then is there water', () => {
    for (const [, foot] of feet) for (let s = 0; s < 12; s += 0.05) {
      const { d, head } = at(s, foot)
      if (!d.jet) continue
      expect(drinkAt(s).lift).toBeGreaterThan(0.98)
      const long = d.jet.from.distanceTo(d.jet.to)
      expect(long).toBeGreaterThan(0.3)
      expect(long).toBeLessThan(0.7)
      expect(d.jet.to.distanceTo(head)).toBeLessThan(0.55)
    }
  })
})
