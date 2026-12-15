import { expect, it } from 'vitest'
import { Bone, Vector3 } from 'three'
import type { AthleteRig } from './athlete'
import { GoalGather, goalAngle } from './goalGather'
import { goalRoom } from './goalRoom'
import { signal } from './signalMotion'
import { dropFingers } from './faceoffPose'
import { clearLens } from './rigSections'

it('locks a clear view and reserves the big finishes for exceptional goals', () => {
  const g = new GoalGather('nine', 1, 'ten')
  const angle = goalAngle(74, 0)
  const view = g.view(74, 0, [{ x: 66, z: 0 }])
  expect(view).not.toBe(angle)
  expect(g.view(74, 0, [])).toBe(view)
  expect(new GoalGather('nine', 0).clip).toBe('celly_calm')
  const seen = { normal: new Set<string>(), big: new Set<string>() }
  for (let i = 0; i < 200; i++) {
    seen.normal.add(new GoalGather(String(i), 1.1, undefined, i).clip)
    seen.big.add(new GoalGather(String(i), 1.3, undefined, i).clip)
  }
  expect(seen.normal.has('celly_glass')).toBe(false)
  expect(seen.normal.size).toBe(6)
  expect(seen.big.has('celly_glass')).toBe(true)
  expect(seen.big.has('celly_calm')).toBe(false)
})

it('opens the puck hand on release and separates the point from a penalty fist', () => {
  expect(dropFingers(2, 2)).toBe('puck')
  expect(dropFingers(2.01, 2)).toBe('open')
  expect(signal({ kind: 'goal', name: 'goal', t: 0, end: 2 }, 1, false)?.rightHand).toBe('point')
  expect(signal({ kind: 'penalty', name: 'charging', t: 0, end: 4 }, 1.7, false)?.rightHand).toBe('fist')
})

function man(x: number) {
  const root = new Bone()
  root.position.x = x
  const bones = Object.fromEntries('head hips chest neck thigh_L thigh_R shin_L shin_R foot_L foot_R forearm_L forearm_R upperarm_L upperarm_R hand_L hand_R stick'.split(' ').map(name => {
    const bone = new Bone()
    root.add(bone)
    return [name, bone]
  }))
  root.updateMatrixWorld(true)
  const rig = { root, bones, visible: true, dims: { stickLen: 5 }, bladeWorld: () => null } as unknown as AthleteRig
  return { team: 'home', rig, worldX: { pos: x }, worldZ: { pos: 0 } }
}

it('moves a crossing shaft even when the two chests already have room', () => {
  const a = man(0), b = man(3)
  b.rig.bones.stick.position.x = -3
  b.rig.root.updateMatrixWorld(true)
  goalRoom([b, a], a)
  expect(a.worldX.pos).toBe(0)
  expect(b.rig.bones.stick.getWorldPosition(new Vector3()).length()).toBeGreaterThan(.6)
})

it('keeps the wearer out of lens repulsion and bounds the nudge', () => {
  const eye = new Vector3(), self = man(-2), other = man(.25)
  self.rig.bones.head.position.x = 1.8
  self.rig.root.updateMatrixWorld(true)
  clearLens(eye, self.rig, [self.rig, other.rig])
  expect(eye.x).toBeCloseTo(-.75)
})
