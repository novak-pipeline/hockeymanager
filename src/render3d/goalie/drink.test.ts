import { Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { AthleteRig } from '../athlete'
import { BOTTLE } from '../bottle'
import { goalieReactPose } from '../goalieReact'
import { eased } from './after'
import { DRINK_S, DRINK_STAND, drink, drinkAt, drinkBody, drinkStand, IN_FIST, type Drink } from './drink'
import { lastReach, poseGoalie } from './goalieRig'
import { EASY, type V } from './shapes'

const NET = 89, BEHIND = 0.34, FOOT = 4.062

describe('the beaten goalie drinks', () => {
  let rig: AthleteRig
  beforeEach(() => { rig = new AthleteRig(true, 0, new MeshBasicMaterial()) })
  /** The whole picture at `s`, as the renderer makes it, in his own frame. */
  const at = (s: number, foot: V): { d: Drink; hand: Vector3; head: Vector3; short: number } => {
    const body = drinkBody(eased(EASY, goalieReactPose('bottle', s).tall, 0), s, foot), o = { x: 0, z: 0, yaw: 0, puck: foot }
    const head = { p: new Vector3(0, 5.4, 0), q: new Quaternion() }
    if (drinkAt(s).lift > 0) {
      poseGoalie(rig, { ...o, shape: body })
      new Matrix4().copy(rig.root.matrixWorld).invert().multiply(rig.bones.head.matrixWorld).decompose(head.p, head.q, new Vector3())
    }
    const d = drink(body, s, foot, head)
    poseGoalie(rig, { ...o, ...d.frame })
    return { d, hand: IN_FIST.clone().applyMatrix4(rig.bones.hand_R.matrixWorld), head: new Vector3().setFromMatrixPosition(rig.bones.head.matrixWorld), short: lastReach.block }
  }
  const feet = ([['left', DRINK_STAND.out], ['right', DRINK_STAND.out + 0.12]] as const).map(([k, out]) => {
    const a = DRINK_STAND.turn[k], r = out + BEHIND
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
          const v = p.distanceTo(b[i]!) / dt, pull = p.clone().addScaledVector(b[i]!, -2).add(a[i]!).length() / dt / dt
          expect(v, `${k} ${s.toFixed(2)} ${i}`).toBeLessThan(7)
          expect(pull, `${k} ${s.toFixed(2)} ${i}`).toBeLessThan(45)
        })
        if (was.length === 2) was.shift()
        was.push(now)
      }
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
