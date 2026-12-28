/** Every hand of the scenes after a game, put on a man's bones: on what it holds, looking the right way, with a wrist a man has; and a handshake that is one. */
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { AthleteRig } from '../athlete'
import { DT } from '../pregame/mover'
import type { Show } from '../pregame/stage'
import { handFrame, WRIST } from './hand'
import { wear, type Spot, type V3 } from './man'
import { planAfter, type AfterInput } from './plan'

const ids = (k: string): string[] => Array.from({ length: 15 }, (_, i) => `${k}${i}`)
const input = (seed: number, winner: 'home' | 'away', cup?: AfterInput['cup']): AfterInput => ({ home: { ids: ids('h'), goalie: 'hg' }, away: { ids: ids('a'), goalie: 'ag' }, winner, captains: { home: 'h3', away: 'a0' }, seed, colours: { home: [1, 2], away: [3, 4] }, ...(cup ? { cup } : {}) })
const rigs = [0, 1].map(() => { const r = new AthleteRig(false, 0, new THREE.MeshStandardMaterial()); r.gripPalm.L.set(-0.08, -0.36, 0); r.gripPalm.R.set(0.08, -0.36, 0); return r }) as [AthleteRig, AthleteRig]

export interface Hand { part: string; id: string; s: number; h: 'L' | 'R'; palm: THREE.Vector3; look: THREE.Vector3; fingers: THREE.Vector3; turn: number; flex: number; side: number; hold?: { p: V3; miss: number; over: number } }
function handsOf(rig: AthleteRig, part: string, id: string, s: number): Hand[] {
  const at = (n: 'upperarm_L') => new THREE.Vector3().setFromMatrixPosition(rig.bones[n].matrixWorld)
  return (['L', 'R'] as const).map((h) => {
    const S = at(`upperarm_${h}` as 'upperarm_L'), E = at(`forearm_${h}` as 'upperarm_L'), W = at(`hand_${h}` as 'upperarm_L'), l = h === 'L' ? 1 : -1
    const F = W.clone().sub(E).normalize(), C = S.clone().sub(E); C.addScaledVector(F, -C.dot(F)).normalize()
    const q = rig.bones[`hand_${h}`].getWorldQuaternion(new THREE.Quaternion()).multiply(handFrame(rig, h).turn), look = new THREE.Vector3(-l, 0, 0).applyQuaternion(q), fingers = new THREE.Vector3(0, -1, 0).applyQuaternion(q), thumb = new THREE.Vector3(0, 0, 1).applyQuaternion(q)
    const side = Math.asin(THREE.MathUtils.clamp(F.dot(thumb), -1, 1)), flex = Math.asin(THREE.MathUtils.clamp(F.dot(look), -1, 1)), t = thumb.clone().addScaledVector(F, -thumb.dot(F)).normalize(), turn = Math.atan2(C.clone().cross(t).dot(F), C.dot(t))
    return { part, id, s, h, palm: rig.bones[`hand_${h}`].localToWorld(rig.gripPalm[h].clone()), look, fingers, turn, flex, side, hold: rig.root.userData.holds?.[h] }
  })
}
function put(rig: AthleteRig, p: Show['parts'][number], k: number, id: string): Hand[] {
  const s = k * DT, at = (q: string): Spot | null => { for (const h of [p.home, p.away]) { const i = h.ids.indexOf(q); if (i >= 0) return { x: h.x[i]![k]!, z: h.z[i]![k]!, yaw: h.yaw[i]![k]! } } return null }
  const me = at(id)!
  rig.root.position.set(me.x, 0, me.z); rig.root.rotation.y = me.yaw
  wear(rig, p.act!.body(id, s, { ...me, v: 1, beat: 0 }, at))
  rig.root.updateMatrixWorld(true)
  return handsOf(rig, p.name, id, s)
}
const shows: Array<[string, Show]> = ([1, 2, 3] as const).flatMap((seed) => { const w = seed % 2 ? 'home' : 'away', k = w[0]!; return [[`series ${seed}`, planAfter(input(seed, w))], [`won ${seed}`, planAfter(input(seed, w, { ours: 'won', lap: [`${k}5`, `${k}9`, `${k}1`], mvp: { id: `${k}2`, side: w } }))], [`lost ${seed}`, planAfter(input(seed, w, { ours: 'lost', lap: [`${k}5`] }))]] as Array<[string, Show]> })

describe('hands after a game', () => {
  it.each(shows)('%s: no wrist past what a wrist does, every hand on its hold', (_n, show) => {
    const worst = new Map<string, string>(), bad: string[] = []
    let n = 0
    for (const p of show.parts) for (let k = 0; k < p.home.n; k += 14) for (const id of [...p.home.ids, ...p.away.ids]) for (const q of put(rigs[0], p, k, id)) {
      n++
      const m = q.hold?.miss ?? 0, o = q.hold?.over ?? 0, txt = `${q.part} ${q.id} ${q.h} ${q.s.toFixed(1)} turn ${q.turn.toFixed(2)} flex ${q.flex.toFixed(2)} side ${q.side.toFixed(2)} miss ${m.toFixed(2)} over ${o.toFixed(2)}`
      if (Math.abs(q.turn) > WRIST.turn + 0.1 || Math.abs(q.flex) > WRIST.flex + 0.1 || Math.abs(q.side) > WRIST.side + 0.1 || m > 0.12 || o > 0.25) { bad.push(txt); worst.set(`${q.part} ${q.h}`, txt) }
    }
    if (process.env.HANDS) console.log(_n, `${bad.length}/${n}`, '\n' + [...worst.values()].join('\n'))
    expect(bad.length / n).toBeLessThan(0.002)
  })
  it('a handshake: palm on palm between the two, thumbs up, held for a beat, and let go', () => {
    const [A, B] = rigs, lasts: number[] = []
    for (const [, show] of shows) for (const p of show.parts.filter((q) => q.name.startsWith('shake'))) {
      const held = new Map<string, number>(), dt = 5 * DT
      for (let k = 0; k < p.home.n; k += 5) for (const h of p.home.ids) for (const a of p.away.ids) {
        const i = p.home.ids.indexOf(h), j = p.away.ids.indexOf(a)
        if (Math.hypot(p.home.x[i]![k]! - p.away.x[j]![k]!, p.home.z[i]![k]! - p.away.z[j]![k]!) > 3.4) continue
        const one = put(A, p, k, h)[1]!, two = put(B, p, k, a)[1]!
        if (!one.hold || !two.hold || Math.hypot(one.hold.p[0] - two.hold.p[0], one.hold.p[2] - two.hold.p[2]) > 0.2) continue
        held.set(`${h} ${a}`, (held.get(`${h} ${a}`) ?? 0) + dt)
        const txt = `${p.name} ${h} ${a} ${(k * DT).toFixed(2)}`
        expect(one.palm.distanceTo(two.palm), txt).toBeLessThan(0.13)
        expect(one.look.dot(two.look), txt).toBeLessThan(-0.85)
        expect(one.fingers.dot(two.fingers), txt).toBeLessThan(-0.55)
        // (between them: neither man's own side of it)
        const mid = one.palm.clone().add(two.palm).multiplyScalar(0.5), da = Math.hypot(mid.x - A.root.position.x, mid.z - A.root.position.z), db = Math.hypot(mid.x - B.root.position.x, mid.z - B.root.position.z)
        expect(Math.abs(da - db), txt).toBeLessThan(0.3)
      }
      for (const [, t] of [...held]) lasts.push(t)
    }
    lasts.sort((a, b) => a - b)
    if (process.env.HANDS) console.log('shakes', lasts.length, 'held s: least', lasts[0]?.toFixed(2), 'middle', lasts[lasts.length >> 1]?.toFixed(2), 'most', lasts.at(-1)?.toFixed(2))
    expect(lasts.length).toBeGreaterThan(60)
    expect(lasts[lasts.length >> 1]).toBeGreaterThan(0.7)
  })
})
