/**
 * Does anybody reach into anybody else? Every man of a scene after a game on his bones: his hands, arms and legs, a goalie's pads, glove,
 * blocker and stick too, against the trunk, head, arms and legs of every other man. For the tests and the harness.
 */
import * as THREE from 'three'
import { AthleteRig } from '../athlete'
import { bodyOf, depthIn, type Body as Room } from '../armRoom'
import { gapOf } from '../downClear'
import { gloveMiddle, poseGoalie } from '../goalie/goalieRig'
import type { ShowPart } from '../pregame/stage'
import type { ShowShot3 } from '../pregame/shots'
import { lensOf } from '../pregame/scout'
import { DT } from '../pregame/mover'
import { wear, type Spot } from './man'

interface Limb { what: string; a: THREE.Vector3; b: THREE.Vector3; r: number }
interface Shape3 { id: string; at: Spot; goalie: boolean; limbs: Limb[]; room: Room; inv: THREE.Matrix4; /** Where a hand of his is meant to be (on a mate's shoulder, in another man's hand). */ holds: Array<readonly number[]> }
export interface Clip { part: string; s: number; who: string; what: string; into: string; deep: number; seen: boolean; far: number }

const V = (): THREE.Vector3 => new THREE.Vector3(), T1 = V(), A = V(), B = V()
/** A hand on a shoulder, a sleeve against a sleeve: less than this is touching (ft). */
export const TOUCH = 0.1

function shapeOf(rig: AthleteRig, id: string, at: Spot, holds: Shape3['holds'] = []): Shape3 {
  rig.root.updateMatrixWorld(true)
  const p = (n: keyof typeof rig.bones): THREE.Vector3 => V().setFromMatrixPosition(rig.bones[n].matrixWorld), limbs: Limb[] = []
  for (const h of ['L', 'R'] as const) {
    const e = p(`forearm_${h}`), w = p(`hand_${h}`), tip = rig.bones[`hand_${h}`].localToWorld(rig.gripPalm[h].clone().multiplyScalar(rig.goalie ? 1 : 1.6))
    limbs.push({ what: 'upper arm', a: p(`upperarm_${h}`), b: e, r: 0.2 }, { what: 'forearm', a: e, b: w, r: 0.17 }, { what: 'hand', a: w, b: tip, r: 0.11 })
    limbs.push({ what: rig.goalie ? 'pad' : 'thigh', a: p(`thigh_${h}`), b: p(`shin_${h}`), r: rig.goalie ? 0.42 : 0.3 }, { what: rig.goalie ? 'pad' : 'shin', a: p(`shin_${h}`), b: p(`foot_${h}`), r: rig.goalie ? 0.5 : 0.24 })
  }
  if (rig.goalie) {
    const m = gloveMiddle(rig, V()), w = p('hand_R')
    limbs.push({ what: 'glove', a: m, b: m.clone(), r: 0.42 }, { what: 'blocker', a: w, b: w.clone().add(V().setFromMatrixColumn(rig.bones.hand_R.matrixWorld, 1).normalize().multiplyScalar(-0.7)), r: 0.35 })
    const heel = p('stick'); limbs.push({ what: 'stick', a: heel, b: heel.clone().add(V().setFromMatrixColumn(rig.bones.stick.matrixWorld, 1).normalize().multiplyScalar(rig.dims.stickLen)), r: 0.06 })
  }
  return { id, at, goalie: rig.goalie, limbs, room: bodyOf(rig), inv: rig.root.matrixWorld.clone().invert(), holds }
}

const spare: { men: AthleteRig[]; goalies: AthleteRig[] } = { men: [], goalies: [] }
const rigOf = (l: AthleteRig[], i: number, goalie: boolean): AthleteRig => (l[i] ??= new AthleteRig(goalie, 0, new THREE.MeshStandardMaterial()))

/** Every clip of one moment (`k`, in the plan's steps) of a stretch, worst first; men who hold each other (Act.holds) are left out. */
export function clipsAt(p: ShowPart, k: number, shots: readonly ShowShot3[] = []): Clip[] {
  const s = k * DT, sides = ['home', 'away'] as const, act = p.act!, out: Clip[] = []
  const at = (id: string): Spot | null => { for (const h of sides) { const i = p[h].ids.indexOf(id); if (i >= 0) return { x: p[h].x[i]![k]!, z: p[h].z[i]![k]!, yaw: p[h].yaw[i]![k]! }; if (p[h].goalie === id) return act.goalie?.[h]?.(s).at ?? null } return null }
  const men: Shape3[] = []
  let n = 0
  for (const h of sides) {
    for (const id of p[h].ids) {
      const me = at(id)!, i = p[h].ids.indexOf(id), j = Math.max(0, k - 1), rig = rigOf(spare.men, n++, false)
      rig.root.position.set(me.x, 0, me.z); rig.root.rotation.set(0, me.yaw, 0)
      const body = act.body(id, s, { ...me, v: k ? Math.hypot(me.x - p[h].x[i]![j]!, me.z - p[h].z[i]![j]!) / DT : 0, beat: 0 }, at)
      wear(rig, body)
      men.push(shapeOf(rig, id, me, [body.L.world, body.R.world].flatMap((w) => (w && w.k > 0.02 ? [w.p] : []))))
    }
    const g = act.goalie?.[h]?.(s)
    if (g) { const rig = rigOf(spare.goalies, h === 'home' ? 0 : 1, true); poseGoalie(rig, { ...g.at, shape: g.shape, puck: [0, 4, 12] }); men.push(shapeOf(rig, p[h].goalie, g.at)) }
  }
  const t = p.from + s, q = shots.find((c) => t >= c.from && t < c.to), lens = q && lensOf(q.cam(s, (t - q.from) / (q.to - q.from))), ndc = { x: 0, y: 0, front: false }
  const seen = (m: Shape3): boolean => !lens || (lens(m.at.x, 3, m.at.z, ndc).front && Math.abs(ndc.x) < 1.15)
  const held = new Set((act.holds ?? []).flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]))
  for (const m of men) for (const o of men) {
    if (m === o || held.has(`${m.id}|${o.id}`) || Math.hypot(m.at.x - o.at.x, m.at.z - o.at.z) > 7) continue
    // (an arm round him or a hand in his: those arms lie on him and on each other)
    const on = (a: Shape3, b: Shape3): boolean => a.holds.some((h) => Math.hypot(h[0]! - b.at.x, h[2]! - b.at.z) < (b.goalie ? 2.4 : 1.75)), meant = on(m, o) || on(o, m), arm = (w: string): boolean => /arm|hand|blocker/.test(w)
    for (const l of m.limbs) {
      let deep = depthIn(o.room, A.copy(l.a).applyMatrix4(o.inv), B.copy(l.b).applyMatrix4(o.inv), l.r), into = 'body'
      if (m.id < o.id) for (const e of o.limbs) { if (meant && arm(l.what) && arm(e.what)) continue; const d = l.r + e.r - gapOf(l.a, l.b, e.a, e.b, T1); if (d > deep) { deep = d; into = e.what } }
      if (deep > TOUCH) out.push({ part: p.name, s, who: m.id, what: l.what, into: `${o.id} ${into}`, deep, seen: seen(m) || seen(o), far: Math.hypot(m.at.x - o.at.x, m.at.z - o.at.z) })
    }
  }
  return out.sort((a, b) => b.deep - a.deep)
}
