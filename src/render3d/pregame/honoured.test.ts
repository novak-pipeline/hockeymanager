/** The man whose number goes up, on bones: his wrists stay in what a wrist does, the wave shows its palm to the stands, his soles are on the carpet, and he looks where his banner is. */
import * as THREE from 'three'
import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AthleteRig } from '../athlete'
import { numberTimes, NUMBER_S } from '@render2d/broadcast/pregameScript'
import { handFrame, WRIST } from '../cup/hand'
import { guestBody, LEGS, numberBanner, route, shoe } from './numberNight'
import { gait, through } from './walk.meter'
import { carpet, Honoured, pile } from './honoured'

const rig = new AthleteRig(false, 0, new THREE.MeshStandardMaterial())
rig.gripPalm.L.set(-0.08, -0.36, 0); rig.gripPalm.R.set(0.08, -0.36, 0)
const T = numberTimes(30), gate = { x: -22, z: 41 }, way = route(T, gate), slot = { x: -53, y: 76, z: 100.5 }, legs = { ...LEGS, leg: rig.dims.thigh + rig.dims.shin }
const scene = new THREE.Scene(), man = new Honoured(rig, carpet(gate, new THREE.Color(0x224466)), scene)
const at = (n: keyof typeof rig.bones): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(rig.bones[n].matrixWorld)
const put = (t: number): void => man.pose(way(t), guestBody('p9', T, way, t, numberBanner(t, T, slot), legs))
const hand = (h: 'L' | 'R') => {
  const l = h === 'L' ? 1 : -1, S = at(`upperarm_${h}`), E = at(`forearm_${h}`), W = at(`hand_${h}`), F = W.clone().sub(E).normalize(), C = S.clone().sub(E); C.addScaledVector(F, -C.dot(F)).normalize()
  const q = rig.bones[`hand_${h}`].getWorldQuaternion(new THREE.Quaternion()).multiply(handFrame(rig, h).turn), look = new THREE.Vector3(-l, 0, 0).applyQuaternion(q), fingers = new THREE.Vector3(0, -1, 0).applyQuaternion(q), thumb = new THREE.Vector3(0, 0, 1).applyQuaternion(q), t = thumb.clone().addScaledVector(F, -thumb.dot(F)).normalize()
  return { look, fingers, at: W, elbow: Math.acos(THREE.MathUtils.clamp(C.dot(F), -1, 1)), bend: S.clone().sub(E).angleTo(W.clone().sub(E)), turn: Math.atan2(C.clone().cross(t).dot(F), C.dot(t)), flex: Math.asin(THREE.MathUtils.clamp(F.dot(look), -1, 1)), side: Math.asin(THREE.MathUtils.clamp(F.dot(thumb), -1, 1)) }
}
describe('the honoured man', () => {
  it('on bones, through the whole of it', () => {
    const out: string[] = [], bad: string[] = []
    for (let t = 0; t < T.home; t += 0.1) {
      put(t)
      const f = [at('foot_L').y, at('foot_R').y], head = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.bones.head.getWorldQuaternion(new THREE.Quaternion()))
      for (const h of ['L', 'R'] as const) {
        const q = hand(h), txt = `${t.toFixed(1)} ${h} turn ${q.turn.toFixed(2)} flex ${q.flex.toFixed(2)} side ${q.side.toFixed(2)} bend ${q.bend.toFixed(2)} palm ${q.look.toArray().map((v) => v.toFixed(2))} fingers ${q.fingers.toArray().map((v) => v.toFixed(2))} at ${q.at.toArray().map((v) => v.toFixed(2))} feet ${f.map((v) => v.toFixed(2))} eyes ${head.toArray().map((v) => v.toFixed(2))}`
        out.push(txt)
        if (Math.abs(q.turn) > WRIST.turn + 0.1 || Math.abs(q.flex) > WRIST.flex + 0.1 || Math.abs(q.side) > WRIST.side + 0.1 || q.bend > 2.85) bad.push(txt)
      }
    }
    if (process.env.OUT) writeFileSync(process.env.OUT, `bad ${bad.length} of ${out.length}\n${bad.join('\n')}\n\n${out.join('\n')}`)
    expect(bad).toEqual([])
  })
  it.each([30, NUMBER_S.short.with])('nothing of his trousers comes through his jacket, from the gate to the banner under the roof (%i s)', (secs) => {
    const T = numberTimes(secs), way = route(T, gate), suit = rig.mesh.getObjectByName('number-suit') as THREE.SkinnedMesh, bad: string[] = []
    // (every step of the walk is much like the last: a few of them, then all of the stop, the waves and the turn)
    for (let t = 0; t < T.home; t += t > 2.5 && t < T.stop - 2.5 ? 0.37 : 0.12) { man.pose(way(t), guestBody('p9', T, way, t, numberBanner(t, T, slot), man.legs)); const q = through(suit, rig); if (q.points) bad.push(`${t.toFixed(2)}: ${q.points} by ${q.worst.toFixed(3)}`) }
    expect(bad).toEqual([])
  }, 90_000)
  it('walks like a man in shoes: feet close to one line, knees over his toes, heel first and off the toe, and nothing slides', () => {
    const held: Partial<Record<'L' | 'R', { on: string; p: THREE.Vector3 }>> = {}, apart: number[] = [], heel: number[] = [], toe: number[] = [], swing: number[] = [], stand: number[] = []
    for (let t = 1; t < T.stop + 1.5; t += 1 / 30) {
      man.pose(way(t), guestBody('p9', T, way, t, null, man.legs))
      const g = gait(rig, man.legs), walking = t < T.stop - 2.2
      if (walking) apart.push(g.apart)
      for (const [h, l] of [['L', 1], ['R', -1]] as const) {
        const q = shoe(way, l, t, man.legs), on = q.tip > 0.02 ? 'toe' as const : q.tip < -0.02 ? 'heel' as const : 'foot' as const
        // (as wide as the knee of a leg that is bent over a foot turned a few degrees out; a bow leg was twice that on a straight one)
        expect(g[h].out, `knee ${h} at ${t.toFixed(2)}`).toBeLessThan(walking ? 0.09 : 0.14)
        if (!q.down) { delete held[h]; if (walking) swing.push(g[h].bend); continue }
        if (walking) { if (on === 'heel') heel.push(-g[h].tip); if (on === 'toe') toe.push(g[h].tip); if (on === 'foot') { stand.push(g[h].bend); expect(g[h].out).toBeLessThan(0.05) } }
        if (held[h]?.on !== on) held[h] = { on, p: g[h][on].clone() }
        expect(Math.hypot(g[h][on].x - held[h]!.p.x, g[h][on].z - held[h]!.p.z), `${h} ${on} at ${t.toFixed(2)}`).toBeLessThan(0.0328) // (1 cm)
      }
    }
    apart.sort((a, b) => a - b)
    const mid = apart[apart.length >> 1]!, deg = 180 / Math.PI
    expect(mid).toBeGreaterThan(0.25); expect(mid).toBeLessThan(0.45) // (8 to 14 cm)
    expect(Math.max(...heel) * deg).toBeGreaterThan(15); expect(Math.max(...toe) * deg).toBeGreaterThan(40)
    expect(Math.max(...swing) * deg).toBeGreaterThan(50); expect(Math.max(...stand) * deg).toBeLessThan(28)
  })
  it('waves at the near stands with an open palm at the height of his head', () => {
    for (let t = T.stop + 0.8; t < T.board; t += 0.1) { put(t); const q = hand('R'); expect(q.look.z).toBeLessThan(-0.6); expect(q.fingers.y).toBeGreaterThan(0.6); expect(q.at.y).toBeGreaterThan(5.1) }
  })
  it('looks up at his banner, his hand on his heart', () => {
    put(T.rise + 3.5)
    const eyes = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.bones.head.getWorldQuaternion(new THREE.Quaternion())), q = hand('R'), chest = at('chest')
    expect(eyes.y).toBeGreaterThan(0.35); expect(eyes.z).toBeGreaterThan(0.5)
    expect(q.look.z).toBeLessThan(-0.5); expect(Math.hypot(q.at.x - chest.x, q.at.y - chest.y)).toBeLessThan(1)
  })
  it('is drawn once piece by piece under the ice before he is due, and is whole on it when he is', () => {
    const suit = rig.mesh.getObjectByName('number-suit') as THREE.SkinnedMesh, shown = (): number => (suit.material as THREE.Material[]).filter((m) => m.visible).length
    man.rehearse(1); expect(rig.visible).toBe(false)
    const seen = new Set<number>()
    for (let s = 2; s < 2.65; s += 1 / 60) { man.rehearse(s); if (rig.visible) { expect(rig.root.position.y).toBeLessThan(-50); expect(shown()).toBeLessThan(2); (suit.material as THREE.Material[]).forEach((m, i) => { if (m.visible) seen.add(i) }) } }
    expect(seen.size).toBe(4)
    put(1); expect(rig.root.position.y).toBeGreaterThan(-1); expect(shown()).toBe(4); expect(man.ground.position.y).toBe(0)
  })
  it('stands on a carpet that is cloth under a black club too, and its own colour under the rest', () => {
    const lum = (c: THREE.Color): number => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
    for (const club of [0x000000, 0x111111, 0x0a1a2a]) expect(lum(pile(new THREE.Color(club)))).toBeGreaterThanOrEqual(0.0359)
    const blue = pile(new THREE.Color(0x1f4fbf)); expect(blue.b).toBeGreaterThan(blue.r * 4)
  })
  it('hands the suit back and takes the carpet up', () => { man.end(); expect(rig.visible).toBe(false); expect(scene.getObjectByName('number-carpet')).toBeUndefined() })
})
