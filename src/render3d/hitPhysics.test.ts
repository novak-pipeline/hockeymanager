import { describe, it, expect, beforeAll } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from './athlete'
import { skaterPose } from './pose'
import { HitPhysics, RAGDOLL_MAX, VISUAL_OFFSET_MAX_FT, motorStrength, ragdollWeight, type HitImpact } from './hitPhysics'
import { nearestBoards } from './rinkShape'

const DT = 1 / 60

function rigAt(x: number, z: number, heading = 0): AthleteRig {
  const rig = new AthleteRig(false, 0, new THREE.MeshStandardMaterial())
  rig.apply(x, z, heading, skaterPose(0, 0.3, 0), { mode: 'carry' })
  return rig
}

/** World quaternion of each bone. */
function snapshot(rig: AthleteRig): Map<string, THREE.Quaternion> {
  rig.root.updateMatrixWorld(true)
  const out = new Map<string, THREE.Quaternion>()
  for (const [n, b] of Object.entries(rig.bones)) out.set(n, b.getWorldQuaternion(new THREE.Quaternion()))
  return out
}

function chestWorld(rig: AthleteRig): THREE.Vector3 {
  rig.root.updateMatrixWorld(true)
  return rig.bones.chest.getWorldPosition(new THREE.Vector3())
}

const imp = (o: Partial<HitImpact> = {}): HitImpact => ({ force: 0.8, dirX: 1, dirZ: 0, x: 0, z: 0, knockdown: false, boards: false, holdS: 0.7, vx: 0, vz: 0, ...o })

it('warms up unseen: the man, his visibility and the counters are as they were', async () => {
  const phys = (await HitPhysics.create())!
  const rig = rigAt(10, 5)
  rig.visible = false
  const before = snapshot(rig)
  phys.warm(rig)
  expect(rig.visible).toBe(false)
  expect(phys.active).toBe(0)
  expect(phys.stats.begun).toBe(0)
  for (const [n, q] of snapshot(rig)) expect(q.angleTo(before.get(n)!), n).toBeLessThan(1e-3)
  phys.dispose()
})

/** Run `secs` of frames: animation pose first, then the ragdoll over it. */
function play(phys: HitPhysics, rig: AthleteRig, secs: number, each?: (t: number) => void): void {
  const pose = skaterPose(0, 0.3, 0)
  for (let t = 0; t < secs; t += DT) {
    rig.apply(rig.root.position.x, rig.root.position.z, rig.root.rotation.y, pose, { mode: 'carry' })
    phys.afterApply(rig, 'p1', DT, false)
    each?.(t)
  }
}

let phys: HitPhysics
beforeAll(async () => {
  const p = await HitPhysics.create()
  expect(p).not.toBeNull()
  phys = p!
})

describe('hit physics (Rapier powered ragdoll)', () => {
  it('motor schedule: a harder hit is softer and recovers later; the blend fades in and back out', () => {
    const soft = motorStrength(0.1, { force: 0.2, knockdown: false, boards: false, holdS: 0.7 })
    const hard = motorStrength(0.1, { force: 0.9, knockdown: false, boards: false, holdS: 0.7 })
    expect(hard.torso).toBeLessThan(soft.torso)
    expect(motorStrength(5, { force: 0.9, knockdown: false, boards: false, holdS: 0.7 }).torso).toBeCloseTo(1, 5)
    expect(motorStrength(0.1, { force: 0.9, knockdown: true, boards: false, holdS: 1.4 }).hips).toBeLessThan(hard.hips)
    expect(ragdollWeight(0, 0.7)).toBe(0)
    expect(ragdollWeight(0.3, 0.7)).toBe(1)
    expect(ragdollWeight(1.2, 0.7)).toBe(0)
  })

  it('the torso gives along the push, the hips stay within the visual cap, the root never moves', () => {
    phys.reset()
    const rig = rigAt(10, 5)
    const before = chestWorld(rig)
    expect(phys.begin(rig, 'p1', imp({ force: 1, dirX: 1, dirZ: 0, holdS: 0.8 }))).toBe(true)
    let maxAlong = 0
    let maxOff = 0
    play(phys, rig, 0.4, () => {
      maxAlong = Math.max(maxAlong, chestWorld(rig).x - before.x)
      const o = phys.offsetOf(rig)
      maxOff = Math.max(maxOff, Math.hypot(o.x, o.z))
      expect(rig.root.position.x).toBe(10)
      expect(rig.root.position.z).toBe(5)
    })
    expect(maxAlong).toBeGreaterThan(0.3)
    expect(maxOff).toBeLessThanOrEqual(VISUAL_OFFSET_MAX_FT + 1e-6)
  })

  it('hands back to the animation exactly: after the reaction the bones are the clip pose again', () => {
    phys.reset()
    const rig = rigAt(0, 0)
    const anim = snapshot(rig)
    phys.begin(rig, 'p1', imp({ force: 0.9, holdS: 0.6 }))
    play(phys, rig, 0.3)
    const mid = snapshot(rig)
    const bent = Math.max(...[...mid].map(([n, q]) => q.angleTo(anim.get(n)!)))
    expect(bent).toBeGreaterThan(0.1)
    play(phys, rig, 1.0)
    expect(phys.isActive(rig)).toBe(false)
    const end = snapshot(rig)
    for (const [n, q] of end) expect(q.angleTo(anim.get(n)!)).toBeLessThan(1e-4)
  })

  it('no pops: a full-force knockdown never turns a core bone faster than the motion probe allows (VT4)', () => {
    phys.reset()
    const rig = rigAt(0, 0)
    phys.begin(rig, 'p1', imp({ force: 1, knockdown: true, holdS: 1.2 }))
    const core = ['hips', 'spine', 'chest', 'head'] as const
    let prev = core.map((n) => rig.bones[n].quaternion.clone())
    let worst = 0
    play(phys, rig, 2, () => {
      const cur = core.map((n) => rig.bones[n].quaternion.clone())
      cur.forEach((q, i) => (worst = Math.max(worst, q.angleTo(prev[i]!) / DT)))
      prev = cur
    })
    expect(worst).toBeLessThan(12)
    expect(phys.isActive(rig)).toBe(false)
  })

  it('the first pictures of a hit are the pose he was drawn in, not the clip under it', () => {
    for (const knockdown of [true, false]) {
      phys.reset()
      const rig = rigAt(0, 0)
      // drawn: bent over, turned, the arms and the stick elsewhere than the clip has them
      const turn = (n: 'spine' | 'chest' | 'upperarm_L' | 'upperarm_R' | 'thigh_L' | 'hand_L', x: number, y: number): void => { rig.bones[n].quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, 0))) }
      turn('spine', 0.3, 0.3); turn('chest', 0.1, 0.4); turn('upperarm_L', 0.7, 0); turn('upperarm_R', 0.6, 0.3); turn('thigh_L', -0.5, 0); turn('hand_L', 0.4, 0.2)
      rig.bones.hips.position.y -= 0.4
      const drawn = snapshot(rig)
      const hips = rig.bones.hips.getWorldPosition(new THREE.Vector3())
      phys.begin(rig, 'p1', imp({ force: 0.6, knockdown, holdS: 1 }))
      play(phys, rig, DT * 1.5, (t) => {
        const now = snapshot(rig)
        for (const n of ['hips', 'spine', 'chest', 'head', 'upperarm_L', 'upperarm_R', 'thigh_L', 'thigh_R', 'hand_L', 'hand_R', 'foot_L']) expect(now.get(n)!.angleTo(drawn.get(n)!), `${n} at ${t.toFixed(3)}`).toBeLessThan(0.45)
        expect(rig.bones.hips.getWorldPosition(new THREE.Vector3()).distanceTo(hips)).toBeLessThan(0.3)
      })
    }
  })

  it('pinned on the boards: the chest stops at the glass, never through it', () => {
    phys.reset()
    // a man 2 ft off the far boards (z = 42.5), driven straight into them
    const rig = rigAt(0, 40.5, 0)
    phys.begin(rig, 'p1', imp({ force: 1, dirX: 0, dirZ: 1, x: 0, z: 41.5, boards: true, holdS: 1.0 }))
    let maxZ = -Infinity
    play(phys, rig, 0.8, () => {
      rig.root.updateMatrixWorld(true)
      for (const n of ['chest', 'head', 'spine'] as const) maxZ = Math.max(maxZ, rig.bones[n].getWorldPosition(new THREE.Vector3()).z)
    })
    // joints stay inside the boards line (capsule radius keeps them ~0.3 ft off it)
    expect(maxZ).toBeLessThan(42.5)
    expect(maxZ).toBeGreaterThan(40.5)
  })

  it('at most RAGDOLL_MAX at once: a weaker extra hit plays on its clip alone', () => {
    phys.reset()
    const rigs = [rigAt(-30, 0), rigAt(0, 0), rigAt(30, 0)]
    expect(phys.begin(rigs[0]!, 'a', imp({ force: 0.9 }))).toBe(true)
    expect(phys.begin(rigs[1]!, 'b', imp({ force: 0.9 }))).toBe(true)
    expect(phys.begin(rigs[2]!, 'c', imp({ force: 0.3 }))).toBe(false)
    expect(phys.active).toBe(RAGDOLL_MAX)
    phys.reset()
    expect(phys.active).toBe(0)
  })

  it('a seek drops the ragdoll; a different player on the rig drops it too', () => {
    phys.reset()
    const rig = rigAt(0, 0)
    phys.begin(rig, 'p1', imp())
    phys.afterApply(rig, 'p1', 0, true)
    expect(phys.isActive(rig)).toBe(false)
    phys.begin(rig, 'p1', imp())
    phys.afterApply(rig, 'someone else', DT, false)
    expect(phys.isActive(rig)).toBe(false)
  })

  it('the hitter drives on through: hips forward along the push, then back', () => {
    phys.reset()
    const rig = rigAt(0, 0)
    phys.followThrough(rig, 0, 1, 1)
    let peak = 0
    play(phys, rig, 0.6, () => (peak = Math.max(peak, phys.offsetOf(rig).z)))
    expect(peak).toBeGreaterThan(0.3)
    expect(peak).toBeLessThanOrEqual(VISUAL_OFFSET_MAX_FT)
    expect(phys.offsetOf(rig).z).toBe(0)
  })

  it('budget: two ragdolls cost well under a frame', () => {
    phys.reset()
    const a = rigAt(-20, 0)
    const b = rigAt(20, 0)
    phys.begin(a, 'p1', imp({ force: 1, knockdown: true, holdS: 1.5 }))
    phys.begin(b, 'p1', imp({ force: 0.6, holdS: 0.8 }))
    const pose = skaterPose(0, 0.3, 0)
    const t0 = performance.now()
    let frames = 0
    for (let t = 0; t < 1.2; t += DT) {
      for (const r of [a, b]) {
        r.apply(r.root.position.x, r.root.position.z, 0, pose, { mode: 'carry' })
        phys.afterApply(r, 'p1', DT, false)
      }
      frames++
    }
    const msPerFrame = (performance.now() - t0) / frames
    // generous for a cold JIT under a parallel test runner; the renderer measures it live
    expect(msPerFrame).toBeLessThan(4)
  })
})

/** Lowest drawn joint less its limb radius (ft): < 0 = through the ice. */
function lowest(rig: AthleteRig): number {
  rig.root.updateMatrixWorld(true)
  const R: Record<string, number> = { hips: 0.4, spine: 0.38, chest: 0.42, head: 0.32, forearm_L: 0.17, forearm_R: 0.17, hand_L: 0.16, hand_R: 0.16, shin_L: 0.21, shin_R: 0.21, foot_L: 0.14, foot_R: 0.14, thigh_L: 0.27, thigh_R: 0.27 }
  let y = Infinity
  for (const [n, r] of Object.entries(R)) y = Math.min(y, rig.bones[n as 'hips'].getWorldPosition(new THREE.Vector3()).y - r)
  return y
}

/** Angle at a hinge (rad, 0 = straight). */
function fold(rig: AthleteRig, a: string, b: string, c: string): number {
  const p = (n: string) => rig.bones[n as 'hips'].getWorldPosition(new THREE.Vector3())
  const u = p(b).sub(p(a)).normalize()
  const v = p(c).sub(p(b)).normalize()
  return Math.acos(Math.max(-1, Math.min(1, u.dot(v))))
}

function joints(rig: AthleteRig): number[] {
  rig.root.updateMatrixWorld(true)
  const out: number[] = []
  for (const b of Object.values(rig.bones)) { const e = b.matrixWorld.elements; out.push(e[12]!, e[13]!, e[14]!) }
  return out
}

describe('knockdown: the ragdoll owns the fall', () => {
  const kd = (o: Partial<HitImpact> = {}): HitImpact => imp({ force: 1, knockdown: true, holdS: 1.5, ...o })

  it('he goes down along the push, lands on the ice (never through it) and is handed back exactly', () => {
    phys.reset()
    const rig = rigAt(10, 5)
    const anim = snapshot(rig)
    const head0 = rig.bones.head.getWorldPosition(new THREE.Vector3())
    expect(phys.begin(rig, 'p1', kd())).toBe(true)
    expect(phys.isDown(rig)).toBe(true)
    let minY = Infinity
    let headLow = Infinity
    let headAlong = 0
    let maxOff = 0
    play(phys, rig, 1.2, () => {
      minY = Math.min(minY, lowest(rig))
      const h = rig.bones.head.getWorldPosition(new THREE.Vector3())
      headLow = Math.min(headLow, h.y)
      headAlong = Math.max(headAlong, h.x - head0.x)
      const o = phys.offsetOf(rig)
      maxOff = Math.max(maxOff, Math.hypot(o.x, o.z))
      expect(rig.root.position.x).toBe(10)
    })
    expect(headLow).toBeLessThan(head0.y * 0.45) // really down, not a lean
    expect(headAlong).toBeGreaterThan(1.5) // the way the hit went
    expect(minY).toBeGreaterThan(-0.02)
    expect(maxOff).toBeLessThan(4.5) // tethered to the sim's man
    play(phys, rig, 2.2, () => (minY = Math.min(minY, lowest(rig))))
    expect(minY).toBeGreaterThan(-0.02)
    expect(phys.isActive(rig)).toBe(false)
    const end = snapshot(rig)
    for (const [n, q] of end) expect(q.angleTo(anim.get(n)!)).toBeLessThan(1e-4)
    expect(phys.offsetOf(rig)).toEqual({ x: 0, z: 0 })
  })

  it('knees and elbows only fold the natural way', () => {
    phys.reset()
    const rig = rigAt(0, 0)
    const knee0 = fold(rig, 'thigh_L', 'shin_L', 'foot_L')
    phys.begin(rig, 'p1', kd({ dirX: 0.3, dirZ: -1 }))
    let maxKnee = 0
    let maxElbow = 0
    play(phys, rig, 1.1, () => {
      for (const s of ['L', 'R']) {
        maxKnee = Math.max(maxKnee, fold(rig, `thigh_${s}`, `shin_${s}`, `foot_${s}`))
        maxElbow = Math.max(maxElbow, fold(rig, `upperarm_${s}`, `forearm_${s}`, `hand_${s}`))
      }
    })
    expect(knee0).toBeGreaterThan(0.1)
    expect(maxKnee).toBeLessThan(2.6)
    expect(maxElbow).toBeLessThan(2.7)
  })

  it('deterministic: the same hit falls the same way, frame for frame; another hit falls another way', () => {
    const run = (seedId: string, dt = DT): number[] => {
      phys.reset()
      const rig = rigAt(-20, 3, 0.4)
      phys.begin(rig, seedId, kd({ dirX: 1, dirZ: 0.4, x: -19, z: 3 }))
      const pose = skaterPose(0, 0.3, 0)
      for (let t = 0; t < 0.9 - 1e-9; t += dt) {
        rig.apply(-20, 3, 0.4, pose, { mode: 'carry' })
        phys.afterApply(rig, seedId, dt, false)
      }
      return joints(rig)
    }
    const a = run('p1')
    const b = run('p1')
    expect(b).toEqual(a)
    // a different frame rate steps the same fixed physics clock: the same fall to within a hair
    const c = run('p1', 1 / 30)
    const diff = Math.max(...a.map((v, i) => Math.abs(v - c[i]!)))
    expect(diff).toBeLessThan(0.05)
    const other = run('p7')
    expect(Math.max(...a.map((v, i) => Math.abs(v - other[i]!)))).toBeGreaterThan(0.1)
  })

  it('braced: the stick stays in his top glove, and he is told apart lying on his back from lying on his front', () => {
    for (const [dirZ, back] of [[-1, true], [1, false]] as const) {
      phys.reset()
      const rig = rigAt(10, 5)
      let told: boolean | undefined
      const h = rig.mirrorW > 0.5 ? 'L' : 'R'
      expect(phys.begin(rig, 'p1', kd({ dirX: 0, dirZ, hold: h, ...(back ? {} : { trip: true, kick: 0.6 }), onGather: (_y, b) => (told = b) }))).toBe(true)
      expect(phys.holds(rig)).toBe(h)
      let off = 0
      let low = Infinity
      play(phys, rig, 1.3, () => {
        rig.root.updateMatrixWorld(true)
        const palm = rig.bones[`hand_${h}`].localToWorld(rig.gripPalm[h].clone())
        const e = rig.bones.stick.matrixWorld.elements
        const up = new THREE.Vector3(e[4], e[5], e[6]).normalize()
        const d = palm.sub(new THREE.Vector3(e[12], e[13], e[14]))
        off = Math.max(off, d.addScaledVector(up, -d.dot(up)).length())
        low = Math.min(low, rig.bones.head.getWorldPosition(new THREE.Vector3()).y)
      })
      expect(low).toBeLessThan(1.6)
      expect(off).toBeLessThan(0.4)
      expect(told).toBe(back)
    }
    phys.reset()
  })

  it('rides with the sim: the body goes where the root goes while he is down', () => {
    phys.reset()
    const rig = rigAt(0, 0)
    phys.begin(rig, 'p1', kd({ dirX: 0, dirZ: 1 }))
    const pose = skaterPose(0, 0.3, 0)
    let x = 0
    for (let t = 0; t < 1.0; t += DT) {
      x += 6 * DT // the sim slides him 6 ft/s along x
      rig.apply(x, 0, 0, pose, { mode: 'carry' })
      phys.afterApply(rig, 'p1', DT, false)
    }
    rig.root.updateMatrixWorld(true)
    const hips = rig.bones.hips.getWorldPosition(new THREE.Vector3())
    expect(Math.abs(hips.x - x)).toBeLessThan(2)
    expect(hips.y).toBeLessThan(1.6)
  })

  it('a fall beside the boards stays inside them', () => {
    phys.reset()
    const rig = rigAt(0, 40.5, 0)
    phys.begin(rig, 'p1', kd({ dirX: 0.2, dirZ: 1, x: 0, z: 41 }))
    let maxZ = -Infinity
    let minY = Infinity
    play(phys, rig, 2.6, () => {
      rig.root.updateMatrixWorld(true)
      for (const b of Object.values(rig.bones)) if (b.name !== 'stick' && b.name !== 'stick_blade') maxZ = Math.max(maxZ, b.getWorldPosition(new THREE.Vector3()).z)
      minY = Math.min(minY, lowest(rig))
    })
    expect(maxZ).toBeLessThan(42.5)
    expect(minY).toBeGreaterThan(-0.02)
  })

  it('a punch snaps the head, not the feet; a man already falling keeps his fall', () => {
    phys.reset()
    const rig = rigAt(0, 0)
    const head0 = rig.bones.head.getWorldPosition(new THREE.Vector3())
    const foot0 = rig.bones.foot_L.getWorldPosition(new THREE.Vector3())
    expect(phys.begin(rig, 'p1', imp({ force: 1, punch: true, dirX: 0, dirZ: 1, holdS: 0.45 }))).toBe(true)
    let headMove = 0
    let footMove = 0
    play(phys, rig, 0.3, () => {
      headMove = Math.max(headMove, rig.bones.head.getWorldPosition(new THREE.Vector3()).distanceTo(head0))
      footMove = Math.max(footMove, rig.bones.foot_L.getWorldPosition(new THREE.Vector3()).distanceTo(foot0))
    })
    expect(headMove).toBeGreaterThan(0.25)
    expect(footMove).toBeLessThan(headMove * 0.6)
    phys.reset()
    phys.begin(rig, 'p1', kd())
    play(phys, rig, 0.3)
    expect(phys.begin(rig, 'p1', imp({ force: 1, punch: true }))).toBe(false)
    expect(phys.isDown(rig)).toBe(true)
    phys.reset()
  })
})

describe('nearestBoards', () => {
  it('straights and corners', () => {
    expect(nearestBoards(0, 40)).toMatchObject({ x: 0, z: 42.5, nx: 0, nz: 1 })
    expect(nearestBoards(95, 0)).toMatchObject({ x: 100, z: 0, nx: 1, nz: 0 })
    const c = nearestBoards(90, 35)
    expect(Math.hypot(c.x - 72, c.z - 14.5)).toBeCloseTo(28, 6)
    expect(c.dist).toBeGreaterThan(0)
  })
})
