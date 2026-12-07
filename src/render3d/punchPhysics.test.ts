import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from './athlete'
import { skaterPose } from './pose'
import { loadRapier } from './hitPhysics'
import { PUNCH_PHYS, PunchBody, Stagger, punchSoftness, punchWeight } from './punchPhysics'
import { BARE, FightSolver, bareHands, bareVertex } from './fightPose'
import { fightBlowImpact, type BlowActor } from './fightPhysics'
import type { StagedFight } from './fightChoreo'

const DT = 1 / 60
const angle = (q: THREE.Quaternion): number => 2 * Math.acos(Math.min(1, Math.abs(q.w)))

function rigAt(x: number, z: number, heading = 0): AthleteRig {
  const rig = new AthleteRig(false, 0, new THREE.MeshStandardMaterial())
  rig.apply(x, z, heading, skaterPose(0, 0.3, 0), { mode: 'carry' })
  rig.root.updateMatrixWorld(true)
  return rig
}

/** One frame: the pose again (as the animation would), then the chain over it. */
function frame(rig: AthleteRig, body: PunchBody, dt = DT): void {
  rig.apply(rig.root.position.x, rig.root.position.z, rig.root.rotation.y, skaterPose(0, 0.3, 0), { mode: 'carry' })
  rig.root.updateMatrixWorld(true)
  body.step(dt, rig.bones.neck.quaternion.clone(), rig.bones.head.quaternion.clone())
}

function headPoint(rig: AthleteRig): THREE.Vector3 {
  return new THREE.Vector3(0, 0.3, 0.05).applyMatrix4(rig.bones.head.matrixWorld)
}

/** Play a punch from the +z side (travelling toward -z) and record the head and chest turn per frame. */
async function punch(heavy: boolean, secs = 2.2): Promise<{ head: number[]; chest: number[]; body: PunchBody; rig: AthleteRig }> {
  const R = (await loadRapier())!
  const rig = rigAt(0, 0)
  const body = new PunchBody(R, rig)
  for (let i = 0; i < 5; i++) frame(rig, body)
  body.hit(headPoint(rig).add(new THREE.Vector3(0, 0, 0.4)), new THREE.Vector3(0.2, -0.1, -1), heavy)
  const head: number[] = []
  const chest: number[] = []
  for (let t = 0; t < secs; t += DT) {
    const posed = (frame(rig, body), 0)
    void posed
    head.push(angle(body.headDelta))
    // the chest's share over the pose: against a fresh copy of the same pose
    const clean = rigAt(0, 0)
    chest.push(rig.bones.chest.getWorldQuaternion(new THREE.Quaternion()).angleTo(clean.bones.chest.getWorldQuaternion(new THREE.Quaternion())))
  }
  return { head, chest, body, rig }
}

describe('a punch as a physical impact', () => {
  it('nothing lands: nothing moves, and no world is built', async () => {
    const R = (await loadRapier())!
    const rig = rigAt(0, 0)
    const body = new PunchBody(R, rig)
    const before = rig.bones.chest.quaternion.clone()
    for (let i = 0; i < 30; i++) frame(rig, body)
    expect(body.busy).toBe(false)
    expect(angle(body.headDelta)).toBe(0)
    expect(rig.bones.chest.quaternion.angleTo(before)).toBeLessThan(1e-6)
    expect(body.stagger.still).toBe(true)
    body.dispose()
  })

  it('a landed punch snaps the head, the chest follows, and the springs bring him back', async () => {
    const light = await punch(false)
    const peak = Math.max(...light.head)
    expect(peak).toBeGreaterThan(0.12)
    expect(peak).toBeLessThan(PUNCH_PHYS.limit.head + 0.2)
    // it moves at once, not eased in: most of the way inside a tenth of a second
    expect(Math.max(...light.head.slice(0, 7))).toBeGreaterThan(0.6 * peak)
    // the trunk gives too, less than the head
    const chestPeak = Math.max(...light.chest)
    expect(chestPeak).toBeGreaterThan(0.01)
    expect(chestPeak).toBeLessThan(peak)
    // handed back whole: nothing left of it, and the chain is idle again
    expect(light.head[light.head.length - 1]!).toBe(0)
    expect(light.body.busy).toBe(false)
    light.body.dispose()
  })

  it('a heavy punch knocks the head further and knocks him off his spot', async () => {
    const light = await punch(false)
    const heavy = await punch(true)
    expect(Math.max(...heavy.head)).toBeGreaterThan(Math.max(...light.head) * 1.25)
    expect(Math.max(...heavy.chest)).toBeGreaterThan(Math.max(...light.chest) * 1.5)
    light.body.dispose()
    heavy.body.dispose()
  })

  it('never pops: the physics’ share of a bone changes no faster than the drawn rate', async () => {
    const heavy = await punch(true)
    let worst = 0
    for (let i = 1; i < heavy.head.length; i++) worst = Math.max(worst, Math.abs(heavy.head[i]! - heavy.head[i - 1]!) / DT)
    expect(worst).toBeLessThanOrEqual(PUNCH_PHYS.drawnRate + 1e-6)
    // (the first frame after the blow included: the chain starts ON the pose)
    expect(heavy.head[0]!).toBeLessThanOrEqual(PUNCH_PHYS.drawnRate * DT + 1e-6)
    heavy.body.dispose()
  })

  it('the same punch plays the same', async () => {
    const a = await punch(true, 0.8)
    const b = await punch(true, 0.8)
    expect(a.head).toEqual(b.head)
    a.body.dispose()
    b.body.dispose()
  })

  it('a second punch while he is still rocking adds to it without a restart', async () => {
    const R = (await loadRapier())!
    const rig = rigAt(0, 0)
    const body = new PunchBody(R, rig)
    for (let i = 0; i < 5; i++) frame(rig, body)
    const dir = new THREE.Vector3(0, 0, -1)
    body.hit(headPoint(rig), dir, false)
    let prev = 0
    for (let i = 0; i < 12; i++) { frame(rig, body); prev = angle(body.headDelta) }
    body.hit(headPoint(rig), dir, false)
    frame(rig, body)
    // no jump back to the pose on the second blow
    expect(Math.abs(angle(body.headDelta) - prev)).toBeLessThanOrEqual(PUNCH_PHYS.drawnRate * DT + 1e-6)
    expect(body.hits).toBe(2)
    body.dispose()
  })

  it('the weight and softness schedules', () => {
    expect(punchWeight(0, 0.55)).toBe(1)
    expect(punchWeight(PUNCH_PHYS.holdS.light + PUNCH_PHYS.outS, 0.55)).toBe(0)
    expect(punchWeight(PUNCH_PHYS.holdS.light + 0.1, 1)).toBe(1)
    expect(punchSoftness(0, 1)).toBeCloseTo(PUNCH_PHYS.soft.heavy, 6)
    expect(punchSoftness(0, 0.55)).toBeCloseTo(PUNCH_PHYS.soft.light, 6)
    expect(punchSoftness(1, 1)).toBe(1)
  })
})

describe('the stagger', () => {
  const run = (heavy: boolean): { peak: number; at: number; end: number; maxStep: number } => {
    const s = new Stagger()
    s.kick(0, -2, heavy)
    let peak = 0
    let at = 0
    let maxStep = 0
    let was = 0
    for (let t = 0; t < 3; t += DT) {
      s.advance(DT)
      const d = Math.hypot(s.x, s.z)
      maxStep = Math.max(maxStep, Math.abs(d - was))
      was = d
      if (d > peak) { peak = d; at = t }
      expect(s.x).toBeCloseTo(0, 9)
      expect(s.z).toBeLessThanOrEqual(1e-9)
    }
    return { peak, at, end: Math.hypot(s.x, s.z), maxStep }
  }
  it('a heavy punch is a half step back along the punch, a light one a sway; both come back', () => {
    const heavy = run(true)
    const light = run(false)
    expect(heavy.peak).toBeGreaterThan(0.4)
    expect(heavy.peak).toBeLessThanOrEqual(PUNCH_PHYS.stagger.max)
    expect(heavy.at).toBeGreaterThan(0.15)
    expect(heavy.at).toBeLessThan(0.6)
    expect(light.peak).toBeLessThan(0.2)
    expect(light.peak).toBeGreaterThan(0.04)
    expect(heavy.end).toBeLessThan(0.02)
    // he is pushed, not teleported
    expect(heavy.maxStep).toBeLessThan(PUNCH_PHYS.stagger.v.heavy * DT * 1.05)
  })
  it('still until kicked', () => {
    const s = new Stagger()
    s.advance(1)
    expect(s.still).toBe(true)
    expect(s.x).toBe(0)
  })
})

describe('bare hands', () => {
  it('the hand shrinks about the wrist; the cuff closes in to a wrist and stays on the forearm', () => {
    const J = new THREE.Vector3(1, 3, 0)
    const a = new THREE.Vector3(0, -1, 0)
    const out = new THREE.Vector3()
    // a knuckle 0.6 ft past the wrist, 0.2 ft off the arm's line
    bareVertex(new THREE.Vector3(1.2, 2.4, 0), J, a, out)
    expect(out.x).toBeCloseTo(1 + 0.2 * BARE.fist, 6)
    expect(out.y).toBeCloseTo(3 - 0.6 * BARE.fist, 6)
    // the cuff's rim 0.3 ft up the forearm, flared 0.3 ft out: same height, in on the wrist
    bareVertex(new THREE.Vector3(1.3, 3.3, 0), J, a, out)
    expect(out.y).toBeCloseTo(3.3, 6)
    expect(out.x - 1).toBeLessThanOrEqual(BARE.wristMax + 1e-9)
    expect(out.x - 1).toBeGreaterThan(0.05)
    // continuous at the wrist
    const lo = bareVertex(new THREE.Vector3(1.1, 3 - 1e-6, 0), J, a, new THREE.Vector3())
    const hi = bareVertex(new THREE.Vector3(1.1, 3 + 1e-6, 0), J, a, new THREE.Vector3())
    expect(lo.distanceTo(hi)).toBeLessThan(1e-4)
  })

  it('a default body: the glove takes his skin and a fist’s size, and goes back', () => {
    const rig = rigAt(0, 0)
    bareHands(rig, true)
    expect(rig.bones.hand_L.scale.x).toBeCloseTo(BARE.fist, 6)
    expect(rig.roleOverride?.gloves).toBe(rig.skin)
    bareHands(rig, false)
    expect(rig.bones.hand_R.scale.x).toBe(1)
    expect(rig.roleOverride?.gloves).toBeUndefined()
  })
})

describe('the fight solver with punch physics', () => {
  const fight: StagedFight = {
    absT: 100, home: 'h', away: 'a', x: 0, z: 0,
    beats: [
      { kind: 'drop', at: 0 }, { kind: 'square', at: 0.6 }, { kind: 'grab', at: 1.2, by: 'home' },
      { kind: 'punch', at: 2.4, by: 'home', hand: 'R', landed: false },
      { kind: 'punch', at: 3.6, by: 'home', hand: 'R', landed: true, heavy: true },
      { kind: 'down', at: 3.85, by: 'away', how: 'punch' },
    ],
    separateAt: 8, boxAt: 10, clearAt: 20, dropAt: { home: { x: 0, z: 1.3 }, away: { x: 0, z: -1.3 } },
  } as unknown as StagedFight

  it('a miss moves nothing; a landed punch knocks the head and staggers him; the fall is aimed along the punch', async () => {
    const solver = new FightSolver()
    expect(await solver.ready()).toBe(true)
    const home = rigAt(0, 1.3, Math.PI)
    const away = rigAt(0, -1.3, 0)
    const pose = skaterPose(0, 0.3, 0)
    let missKnock = 0
    let hitKnock = 0
    let sway = 0
    let aimed: { dirX?: number; dirZ?: number } = {}
    for (let tau = 0; tau < 3.84; tau += DT) {
      solver.begin({ f: fight, tau, home: { rig: home, x: 0, z: 1.3 }, away: { rig: away, x: 0, z: -1.3 } }, DT)
      for (const r of [home, away]) {
        r.apply(r === home ? 0 : 0, r === home ? 1.3 : -1.3, r === home ? Math.PI : 0, pose, { mode: 'carry' })
        solver.pose(r)
      }
      solver.finish(() => false)
      const k = solver.debug.away.knock
      if (tau < 3.55) missKnock = Math.max(missKnock, k, solver.debug.away.sway)
      else { hitKnock = Math.max(hitKnock, k); sway = Math.max(sway, solver.debug.away.sway) }
      // the man who throws is never knocked
      expect(solver.debug.home.knock).toBe(0)
    }
    aimed = solver.aimBlow({ kind: 'down' as const, on: 'a', by: 'h', heavy: true })
    expect(missKnock).toBe(0)
    expect(hitKnock).toBeGreaterThan(0.15)
    expect(sway).toBeGreaterThan(0.2)
    // the away man stands at -z: the punch drives him further that way
    expect(aimed.dirZ!).toBeLessThan(-0.3)
    expect(Math.hypot(aimed.dirX!, aimed.dirZ!)).toBeCloseTo(1, 6)
    // a takedown is not a punch's to aim
    expect(solver.aimBlow({ kind: 'down' as const, on: 'a', by: 'h', heavy: true, takedown: true }).dirX).toBeUndefined()
    solver.reset()
    bareHands(home, false)
    bareHands(away, false)
  })

  it('the keyed rock is the fallback with the physics off', async () => {
    const solver = new FightSolver()
    await solver.ready()
    solver.physics = false
    const home = rigAt(0, 1.3, Math.PI)
    const away = rigAt(0, -1.3, 0)
    const pose = skaterPose(0, 0.3, 0)
    for (let tau = 3; tau < 3.8; tau += DT) {
      solver.begin({ f: fight, tau, home: { rig: home, x: 0, z: 1.3 }, away: { rig: away, x: 0, z: -1.3 } }, DT)
      for (const r of [home, away]) {
        r.apply(0, r === home ? 1.3 : -1.3, r === home ? Math.PI : 0, pose, { mode: 'carry' })
        solver.pose(r)
      }
      solver.finish(() => false)
      expect(solver.debug.away.knock).toBe(0)
      expect(solver.debug.away.sway).toBe(0)
    }
    solver.reset()
  })
})

describe('a punch knockdown falls the way the punch went', () => {
  it('the fall takes the aimed direction; a takedown does not', () => {
    const mk = (x: number, z: number): BlowActor => ({ rig: rigAt(x, z), worldX: { pos: x }, worldZ: { pos: z }, vx: 0, vz: 0, layer: { span: () => 1.6 }, faceOverride: null })
    const on = mk(0, 0)
    const by = mk(0, -3)
    const plain = fightBlowImpact({ kind: 'down', on: 'a', by: 'b', heavy: true }, on, by)
    expect(plain.dirX).toBe(0)
    const aimed = fightBlowImpact({ kind: 'down', on: 'a', by: 'b', heavy: true, dirX: 0.6, dirZ: 0.8 }, on, by)
    expect(aimed).toMatchObject({ dirX: 0.6, dirZ: 0.8, knockdown: true })
    const hauled = fightBlowImpact({ kind: 'down', on: 'a', by: 'b', heavy: true, takedown: true, dirX: 0.6, dirZ: 0.8 }, on, by)
    expect(Math.abs(hauled.dirX)).toBeGreaterThan(Math.abs(hauled.dirZ))
  })
})
