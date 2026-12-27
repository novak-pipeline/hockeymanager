import { beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { templateFromGltf, type BakedClip } from './gltfAthlete'
import { AthleteRig } from './athlete'
import { samplePos, sampleRot } from './animLayer'
import { SKATER_CLIPS } from './animCatalog'
import { clearFree, LONE, noLoneArm, poseRaise, SOUND, soundArm, upTo } from './loneArm'
import { armTruth, FOLDED, type ArmTruth } from './armTruth'
import { POINT, posePoint } from './pointCelly'

// Max, 25 Dec, the third time: "all bending backwards". No celebration folds an arm behind his back or bends a forearm to it.
let clips: Map<string, BakedClip>
beforeAll(async () => {
  const buf = readFileSync(fileURLToPath(new URL('./assets/skater.glb', import.meta.url)))
  clips = templateFromGltf(await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, ''), false).clips
})
const reading = (rig: AthleteRig, h: 'L' | 'R'): ArmTruth => {
  rig.root.updateMatrixWorld(true)
  const at = (n: 'upperarm' | 'forearm' | 'hand'): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(rig.bones[`${n}_${h}`].matrixWorld)
  const q = (n: 'upperarm' | 'forearm' | 'hand'): THREE.Quaternion => rig.bones[`${n}_${h}`].getWorldQuaternion(new THREE.Quaternion())
  return armTruth({ S: at('upperarm'), E: at('forearm'), W: at('hand'), upper: q('upperarm'), fore: q('forearm'), hand: q('hand'), chest: rig.bones.chest.matrixWorld }, h === 'L' ? 1 : -1)
}
function pose(rig: AthleteRig, clip: BakedClip, t: number): void {
  for (const n of Object.keys(clip.rot) as Array<keyof BakedClip['rot']>) sampleRot(clip, n, t, false, rig.bones[n].quaternion)
  for (const n of Object.keys(clip.pos) as Array<keyof BakedClip['pos']>) samplePos(clip, n, t, false, rig.bones[n].position)
  rig.root.updateMatrixWorld(true)
}
/** How far the glove is behind the elbow, seen from his chest (sine). */
const rearward = (rig: AthleteRig, h: 'L' | 'R'): number => { const at = (n: 'forearm' | 'hand'): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(rig.bones[`${n}_${h}`].matrixWorld); return -at('hand').sub(at('forearm')).normalize().transformDirection(rig.bones.chest.matrixWorld.clone().invert()).z }
/** The glove's height over the shoulder (sine). */
const height = (rig: AthleteRig, h: 'L' | 'R' = 'L'): number => (rig.bones[`hand_${h}`].matrixWorld.elements[13]! - rig.bones[`upperarm_${h}`].matrixWorld.elements[13]!) / (rig.dims.upperArm + rig.dims.forearm)
const wrong = (a: ArmTruth): string => a.elbow <= FOLDED.elbow ? '' : a.crease > FOLDED.crease ? `forearm to his back ${a.crease.toFixed(0)}` : a.behind > FOLDED.behind ? `arm behind him ${a.behind.toFixed(0)}` : ''

it('a limit is met softly', () => {
  for (let a = -90; a < 180; a++) {
    expect(upTo(a, SOUND.behind)).toBeLessThanOrEqual(SOUND.behind[1])
    expect(upTo(a + 1, SOUND.behind) - upTo(a, SOUND.behind)).toBeLessThanOrEqual(1 + 1e-9)
  }
  expect(upTo(5, SOUND.behind)).toBe(5)
})
describe('no arm bends to his back in a celebration', () => {
  it('in any clip as it is drawn', () => {
    const rig = new AthleteRig(false, 0, new THREE.MeshStandardMaterial()), bad: string[] = []
    for (const n of SKATER_CLIPS.filter((c) => c.startsWith('celly_') && c !== 'celly_point' && clips.has(c))) for (let t = 0; t <= clips.get(n)!.duration; t += 1 / 15) {
      pose(rig, clips.get(n)!, t)
      if (n === 'celly_raise') poseRaise(rig, t + POINT.start)
      noLoneArm(rig, t + POINT.start)
      soundArm(rig, 'L')
      clearFree(rig)
      for (const h of ['L', 'R'] as const) { const a = reading(rig, h), w = wrong(a); if (w) bad.push(`${n} ${t.toFixed(2)} ${h} ${w}`); else if (h === 'L' && a.elbow > 30 && rearward(rig, h) > 0.6) bad.push(`${n} ${t.toFixed(2)} glove behind him ${rearward(rig, h).toFixed(2)}`)
        else if (h === 'L' && height(rig) > -0.1 && height(rig) < 0.9 && height(rig, 'R') < 0.45 && a.elbow < 180 - LONE.open - 12) bad.push(`${n} ${t.toFixed(2)} a salute ${a.elbow.toFixed(0)} ${height(rig).toFixed(2)}`) }
    }
    expect(bad).toEqual([])
  })
  it('in the point, wherever the man is and whichever way he shoots; and the wrist on the stick stays inside its range', () => {
    const bad: string[] = []
    for (const right of [0, 1]) {
      const rig = new AthleteRig(false, 0, new THREE.MeshStandardMaterial())
      rig.mirrorW = right
      for (let k = 0; k < 8; k++) for (let t = POINT.start; t <= POINT.end; t += 1 / 15) {
        pose(rig, clips.get('celly_point')!, 0)
        posePoint(rig, t, 12 * Math.sin((k * Math.PI) / 4), 12 * Math.cos((k * Math.PI) / 4))
        for (const h of ['L', 'R'] as const) {
          const a = reading(rig, h), w = wrong(a), top = h === (right ? 'L' : 'R')
          if (w) bad.push(`${right} ${k} ${t.toFixed(2)} ${h} ${w}`)
          else if (top && Math.max(Math.abs(a.flex) - 60, Math.abs(a.side) - 35) > 8) bad.push(`${right} ${k} ${t.toFixed(2)} ${h} wrist ${a.flex.toFixed(0)} ${a.side.toFixed(0)}`)
        }
      }
    }
    expect(bad).toEqual([])
  })
})
