import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MeshBasicMaterial, Vector3 } from 'three'
import { AthleteRig } from '../athlete'
import { FootLock } from '../footLock'
import { oneHot } from '../gripState'
import { LiveBlend } from '../liveBlend'
import { LastWord } from '../motion/lastWord'
import { braceRig } from '../netFront'
import { skaterPose } from '../pose'
import { bodyPose, standPose } from './bodies'
import { keyRig } from '../swingRig'

/** Half an inch (ft). */
const OFF = 0.042
/** Whichever end of either runner is furthest off the ice, over or under it (ft). */
function furthest(rig: AthleteRig): number {
  rig.root.updateMatrixWorld(true)
  let y = 0
  for (const h of ['L', 'R'] as const) {
    const e = rig.bones[`foot_${h}`].matrixWorld.elements
    for (const z of [-0.3, 0.4]) { const at = e[13]! - e[5]! * rig.dims.skate + e[9]! * z; if (Math.abs(at) > Math.abs(y)) y = at }
  }
  return y
}

describe('a man out of the drill keeps his skates on the ice', () => {
  // (Max, 2026-12-25: "in the pre game vid some people are floating": they stood on their toes for as long as they stretched.
  // The same steps in the same order as the renderer: posed and braced, foot lock, blend, last word)
  it.each(['stretch', 'lean'] as const)('%s: going down, held and coming up, both hands', (how) => {
    for (const right of [false, true]) {
      const rig = new AthleteRig(false, 3, new MeshBasicMaterial()), feet = new FootLock(), blend = new LiveBlend(), word = new LastWord()
      if (right) { rig.rightHanded = true; rig.mirrorW = 1 }
      const dt = 1 / 60, grip = { w: oneHot('relaxed') }
      let worst = 0, at = 0
      for (let k = 0; k < 14 / dt; k++) {
        const s = k * dt, b = bodyPose(s >= 1 && s < 12 ? { id: 'm1', t0: 1, t1: 12, how, s } : null, 0)
        // (the owner's idle clip stands on its toes: heels 2 in up)
        rig.preStick = b && ((r) => { for (const h of ['L', 'R'] as const) r.bones[`foot_${h}`].rotateX(0.25 * b.w); braceRig(r, b.drop, b.widen, b.lean, b.w, undefined, b.flat * b.w) })
        rig.apply(5.5, 38, 0.6, skaterPose(0, 0, 0), { mode: 'carry' }, null, grip)
        rig.preStick = null
        feet.step(rig, 'm1', k ? dt : 0, false)
        blend.step(rig.bones, 'm1', 'play', 'free', s, k ? dt : 0)
        rig.fitHeldStick()
        rig.settleTwist()
        word.step(rig, 'm1', k ? dt : 0, 0)
        const y = furthest(rig)
        if (Math.abs(y) > Math.abs(worst)) { worst = y; at = s }
      }
      expect(Math.abs(worst), `${how}, ${right ? 'right' : 'left'} shot, at ${at.toFixed(2)} s`).toBeLessThan(OFF)
    }
  })
})

describe('a man who comes back into the picture', () => {
  // the show does not pose men nobody sees; one who came back with the place he was last seen at "skated" there at up to 680 ft/s and
  // hung 2 ft over the ice, some of them until the next cut
  const src = readFileSync('src/render3d/rink3dRenderer.ts', 'utf8').replace(/\r/g, '')
  const at = src.indexOf('!this.pre.seen(slot.id, this.clockPos)'), then = src.slice(at, at + 5200)
  it('starts afresh there, at the speed the tape has', () => {
    expect(at).toBeGreaterThan(0)
    expect(then.slice(0, then.indexOf('return'))).toContain('pose.unseen = true')
    expect(then).toMatch(/const again = pose\.unseen === true\s+if \(again\) \{\s+this\.forgetBody\(pose\)/)
    const put = then.slice(then.indexOf('if (again || entered.includes(r))'))
    expect(put).toMatch(/if \(dt === 0 \|\| again \|\| !nearDoor\)/)
    for (const s of ['this.putDown(pose, tx, tz)', 'pose.prevWx = tx', 'pose.prevWz = tz']) expect(put.indexOf(s)).toBeGreaterThan(0)
  })
})

describe('a man who stands and waits', () => {
  // (Max, 2026-12-28, the light show: "the arms are screwed up here still": the top elbow was up at his shoulder in front of his chest,
  // the forearm folded back down onto the stick, in every starter of both teams)
  it.each([0, 1])('has both elbows hanging, by anthem and by light show (solemn %i)', (solemn) => {
    let high = -9, who = ''
    for (const right of [false, true]) for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const rig = new AthleteRig(false, 3, new MeshBasicMaterial()), word = new LastWord()
      if (right) { rig.rightHanded = true; rig.mirrorW = 1 }
      // (a glove with a palm: it is what the wrist is spared for)
      for (const h of ['L', 'R'] as const) { rig.gripPalm[h].set(h === 'L' ? 0.05 : -0.05, -0.28, 0.06); rig.gripAxis[h] = new Vector3(0, 0, -1) }
      for (let k = 0; k < 90; k++) {
        rig.apply(5.5, 38, 0, skaterPose(0, 0, 0), { mode: 'carry' }, null, { w: oneHot('relaxed') })
        rig.fitHeldStick()
        const p = standPose(id, 10 + k / 30, solemn)
        rig.hang = 1
        keyRig(rig, p, 1, { ...p.blade, wide: 0 }, 1, true)
        rig.settleTwist()
        word.step(rig, id, k ? 1 / 30 : 0, 0)
      }
      rig.root.updateMatrixWorld(true)
      const at = (b: `${'forearm' | 'upperarm'}_${'L' | 'R'}`): Vector3 => new Vector3().setFromMatrixPosition(rig.bones[b].matrixWorld)
      for (const h of ['L', 'R'] as const) { const y = at(`forearm_${h}`).y - at(`upperarm_${h}`).y; if (y > high) { high = y; who = `${id} ${right ? 'right' : 'left'} shot, ${h}` } }
    }
    console.log('standing: highest elbow under the shoulder', high.toFixed(2), who)
    expect(high, who).toBeLessThan(-0.7)
  })
})
