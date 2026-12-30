import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from './athlete'
import { FootLock } from './footLock'
import { LastWord } from './motion/lastWord'
import { TieStance } from './motion/tieStance'
import { normXtoWorld } from './math'
import { startSpeeds } from './startSpeed'
import type { PosSnapshot } from '../render2d/timeline'
import type { PlayerId } from '@domain'

const src = readFileSync('src/render3d/rink3dRenderer.ts', 'utf8')
const forget = src.slice(src.indexOf('private forgetBodies()'), src.indexOf('/** Hard-snap all position springs'))

/** What a seek may leave: it says who the man is or where he is staged, not what he was doing. */
const KEPT = new Set(['getups' /* made new in seekFraction */, 'benchCivilians', 'marked' /* reckoned anew every picture */, 'hitDir', 'dropperFor', 'probePrevQ', 'freshRigs', 'worn' /* whose sweater is painted */, 'coachHairs' /* the coach's own hair */, 'coachFaces' /* and whose head he has */])

describe('a seek forgets the bodies', () => {
  it('every memory kept per man is dropped in the one place', () => {
    const maps = [...src.matchAll(/^ {2}(?:private )?(?:readonly )?(\w+) = new (?:Weak)?(?:Map|Set)<(?:PlayerPose|AthleteRig|object)\b/gm)].map((m) => m[1]!)
    expect(maps.length).toBeGreaterThan(20)
    expect(maps.filter((n) => !KEPT.has(n) && !forget.includes(`this.${n}`))).toEqual([])
    expect(src.slice(src.indexOf('seekFraction(f: number)'), src.indexOf('private forgetBodies()'))).toContain('this.forgetBodies()')
  })

  it('everybody is at his new place before anybody is posed: a man looks at who is near him', () => {
    expect(forget).toContain('this.seatAll(snap)')
    expect(forget.indexOf('this.seatAll(snap)')).toBeLessThan(forget.indexOf('m.delete(p)'))
  })

  it('into a tie-up, out of it and back in: he stands as a man who was never anywhere else', () => {
    const tie = new TieStance(), word = new LastWord(), feet = new FootLock()
    const man = (): AthleteRig => { const r = new AthleteRig(false, 3, new THREE.MeshBasicMaterial()); r.root.updateMatrixWorld(true); return r }
    const rest = new Map(Object.entries(man().bones).map(([n, b]) => [n, { p: b.position.clone(), q: b.quaternion.clone() }]))
    const play = (r: AthleteRig, x: number, tied: boolean, n: number): THREE.Vector3[] => {
      const seen: THREE.Vector3[] = []
      for (let i = 0; i < n; i++) {
        for (const [k, b] of Object.entries(r.bones)) { b.position.copy(rest.get(k)!.p); b.quaternion.copy(rest.get(k)!.q) }
        r.root.position.set(x + i * 0.002, 0, 0)
        r.root.updateMatrixWorld(true)
        tie.step(r, 'a', 1 / 60, tied, 1)
        word.step(r, 'a', 1 / 60, 0)
        r.root.updateMatrixWorld(true)
        for (const b of ['foot_L', 'foot_R', 'hand_L', 'hand_R'] as const) seen.push(new THREE.Vector3().setFromMatrixPosition(r.bones[b].matrixWorld))
      }
      return seen
    }
    const seek = (r: AthleteRig): void => { r.forget(); tie.drop(r); word.drop(r); feet.reset(r) }
    const r = man()
    play(r, -60, true, 30); seek(r)
    play(r, 65, false, 30); seek(r)
    const back = play(r, 10, true, 30), fresh = play(man(), 10, true, 30)
    expect(Math.max(...back.map((v, i) => v.distanceTo(fresh[i]!)))).toBeLessThan(1e-6)
  })
})

describe('the same man with another figure', () => {
  it('has the same stick', () => {
    const a = new AthleteRig(false, 3, new THREE.MeshBasicMaterial()), b = new AthleteRig(false, 4, new THREE.MeshBasicMaterial())
    expect(a.dims.stickLen).not.toBe(b.dims.stickLen)
    a.cutStick(41); b.cutStick(41)
    expect(a.dims.stickLen).toBe(b.dims.stickLen)
    expect(a.stick!.len).toBe(a.dims.stickLen)
    expect(a.stick!.shaft.children.map((o) => [o.position.y, o.scale.y])).toEqual(b.stick!.shaft.children.map((o) => [o.position.y, o.scale.y]))
  })
  it('and nothing about him is read off a figure that is not put there yet', () => {
    // (a pass was aimed from where the figure last stood: after a jump that is the old place)
    const pass = src.slice(src.indexOf('private passFor('), src.indexOf('private seePass('))
    expect(pass).toContain('pose.worldX.pos')
    expect(pass).not.toContain('rig.root.position')
  })
})

describe('a man put down in the middle of play', () => {
  const at = (x: number, y: number): PosSnapshot => ({ home: [{ x, y }, { x: 0.5, y: 0.5 }], away: [], homeGoalie: { x: 0.05, y: 0.5 }, awayGoalie: { x: 0.95, y: 0.5 }, puck: { x: 0.5, y: 0.5 }, carrier: null, homeIds: ['a', 'b'] as PlayerId[], awayIds: [] })
  it('has the speed the tape has, the one who stands none', () => {
    const v = startSpeeds(at(0.4, 0.5), at(0.405, 0.5), 0.1, 40)
    expect(v.get('a')!.x).toBeCloseTo((normXtoWorld(0.405) - normXtoWorld(0.4)) / 0.1, 6)
    expect(v.get('b')).toEqual({ x: 0, z: 0 })
  })
  it('but not when the tape set him somewhere else', () => { expect(startSpeeds(at(0.2, 0.5), at(0.6, 0.5), 0.1, 40).has('a')).toBe(false) })
})
