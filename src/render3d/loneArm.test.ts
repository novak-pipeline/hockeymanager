import { beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { templateFromGltf, type BakedClip } from './gltfAthlete'
import { AthleteRig } from './athlete'
import { samplePos, sampleRot } from './animLayer'
import { SKATER_CLIPS } from './animCatalog'
import { bentArm, clearFree, LONE, noLoneArm, poseRaise, RAISE, raiseArm } from './loneArm'
import { trunkDepth } from './armTruth'
import { elbowOf, POINT, posePoint } from './pointCelly'

let clips: Map<string, BakedClip>
beforeAll(async () => {
  const buf = readFileSync(fileURLToPath(new URL('./assets/skater.glb', import.meta.url)))
  clips = templateFromGltf(await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, ''), false).clips
})
const at = (o: THREE.Object3D): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld)
/** Both arms as drawn: elbow (deg, 180 straight) and the glove's height over the shoulder as a sine. */
function arms(rig: AthleteRig): Record<'L' | 'R', { elbow: number; up: number }> {
  rig.root.updateMatrixWorld(true)
  const one = (h: 'L' | 'R'): { elbow: number; up: number } => {
    const s = at(rig.bones[`upperarm_${h}`]), e = at(rig.bones[`forearm_${h}`]), w = at(rig.bones[`hand_${h}`])
    return { elbow: elbowOf(e.clone().sub(s).normalize(), w.clone().sub(e).normalize()), up: (w.y - s.y) / (rig.dims.upperArm + rig.dims.forearm) }
  }
  return { L: one('L'), R: one('R') }
}
function pose(rig: AthleteRig, clip: BakedClip, t: number): void {
  for (const n of Object.keys(clip.rot) as Array<keyof BakedClip['rot']>) sampleRot(clip, n, t, false, rig.bones[n].quaternion)
  for (const n of Object.keys(clip.pos) as Array<keyof BakedClip['pos']>) samplePos(clip, n, t, false, rig.bones[n].position)
  rig.root.updateMatrixWorld(true)
}

describe('no lone straight arm', () => {
  it('in any celebration, at any moment: an empty arm from level to overhead is bent unless both are up', () => {
    const cellys = SKATER_CLIPS.filter((n) => n.startsWith('celly_') && clips.has(n))
    expect(cellys.length).toBeGreaterThan(8)
    const rig = new AthleteRig(false, 0, new THREE.MeshStandardMaterial())
    let caught = 0
    for (const n of cellys) for (let t = 0; t <= clips.get(n)!.duration; t += 1 / 30) {
      pose(rig, clips.get(n)!, t)
      const low = rig.mirrorW > 0.5 ? 'R' : 'L', top = low === 'L' ? 'R' : 'L'
      const bad = (): boolean => { const a = arms(rig); return a[top].up < LONE.both[0] && ((a[low].up > -0.1 && a[low].elbow > LONE.open) || (a[low].up > LONE.high && a[low].elbow > 80 && a[top].up < a[low].up - 0.2)) }
      if (bad()) caught++
      noLoneArm(rig)
      expect(bad(), `${n} ${t.toFixed(2)} ${JSON.stringify(arms(rig))}`).toBe(false)
    }
    // (the old clips do break the rule: it has something to do)
    expect(caught).toBeGreaterThan(10)
  })
  it('bends the arm the same way whatever direction it was thrown in', () => {
    for (let yaw = -3; yaw <= 3; yaw += 0.3) for (let up = -0.1; up <= 1; up += 0.1) for (const side of [1, -1] as const) {
      const d = new THREE.Vector3(Math.sin(yaw), up * 1.5, Math.cos(yaw)).normalize()
      const b = bentArm(d, d, -0.9, side)
      if (d.y > LONE.full) expect(elbowOf(b.upper, b.fore), `${yaw} ${up}`).toBeLessThan(LONE.open)
    }
  })
  it('leaves a glove at his ear', () => {
    expect(bentArm(new THREE.Vector3(0.9, 0.2, 0.3).normalize(), new THREE.Vector3(-0.8, 0.6, -0.1).normalize(), -0.9, 1).w).toBeLessThan(0.01)
  })
  it('leaves an arm that hangs, and two arms up, alone', () => {
    const down = new THREE.Vector3(0.2, -0.95, 0.2).normalize(), high = new THREE.Vector3(0.3, 0.95, 0).normalize()
    expect(bentArm(down, down, -0.9, 1).w).toBe(0)
    expect(bentArm(high, high, 0.95, 1).w).toBe(0)
  })
  it('puts the stick up in the raise, off a bent elbow', () => {
    for (let t = RAISE.on; t < RAISE.off; t += 0.03) for (const side of [1, -1] as const) {
      const a = raiseArm(t, side)
      expect(elbowOf(a.upper, a.fore)).toBeLessThan(LONE.open)
      expect(a.shaft.y).toBeGreaterThan(0.9)
    }
    // ...and on the drawn man over the old clip, which has that arm straight overhead
    const rig = new AthleteRig(false, 0, new THREE.MeshStandardMaterial()), top = rig.mirrorW > 0.5 ? 'L' : 'R'
    for (let t = RAISE.up; t < RAISE.down; t += 0.1) {
      pose(rig, clips.get('celly_raise')!, 1)
      poseRaise(rig, t)
      noLoneArm(rig)
      const a = arms(rig)[top]
      expect(a.elbow, `${t}`).toBeLessThan(LONE.open)
      expect(a.up).toBeGreaterThan(0.1)
    }
  })
  it('the point keeps to the rule too', () => {
    const rig = new AthleteRig(false, 0, new THREE.MeshStandardMaterial())
    for (let t = POINT.start; t < POINT.end; t += 0.05) {
      pose(rig, clips.get('celly_point')!, 0)
      posePoint(rig, t, 8, 8)
      const a = arms(rig).L
      if (a.up > -0.1) expect(a.elbow, `${t}`).toBeLessThan(LONE.open)
    }
  })
})

describe('his empty arm and his own chest', () => {
  const deep = (rig: AthleteRig, h: 'L' | 'R'): number => { rig.root.updateMatrixWorld(true); return trunkDepth(rig.bones.chest.matrixWorld.clone().invert(), at(rig.bones[`forearm_${h}`]), at(rig.bones[`hand_${h}`])) }
  it('never goes through him in any celebration, and an arm that is clear is left alone', () => {
    const rig = new AthleteRig(false, 0, new THREE.MeshStandardMaterial())
    let caught = 0
    for (const n of SKATER_CLIPS.filter((c) => c.startsWith('celly_') && clips.has(c))) for (let t = 0; t <= clips.get(n)!.duration; t += 1 / 15) {
      pose(rig, clips.get(n)!, t)
      const low = rig.mirrorW > 0.5 ? 'R' : 'L'
      // (the stick far off, so the hand is empty; the arm turned in across him by more and more, as when his trunk comes down over it on a knee)
      rig.bones.stick.position.y += 30; rig.bones[`upperarm_${low}`].rotateZ((low === 'L' ? -1 : 1) * (t % 1.2)); rig.bones[`forearm_${low}`].rotateZ((low === 'L' ? -1 : 1) * (t % 1.7))
      const was = deep(rig, low), q = rig.bones[`forearm_${low}`].quaternion.clone()
      clearFree(rig)
      if (was > 0.02) { caught++; expect(deep(rig, low), `${n} ${t.toFixed(2)}`).toBeLessThan(0.03) } else if (was < -0.07) expect(rig.bones[`forearm_${low}`].quaternion.angleTo(q)).toBeLessThan(1e-6)
      rig.bones.stick.position.y -= 30
    }
    expect(caught).toBeGreaterThan(5)
  })
})
