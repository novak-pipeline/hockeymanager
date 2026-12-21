/** Resolve the posed line after the follow springs. Translate the whole rig so neither grip changes. */
import { Vector3 } from 'three'
import type { AthleteRig } from './athlete'
import { clampToRink } from './math'

type Skater = { playerId?: string | null; vx?: number; vz?: number; team: string; rig: AthleteRig; worldX: { pos: number }; worldZ: { pos: number } }
type Segment = [Vector3, Vector3, number]
/** A gathering teammate's drawn spot, its velocity and the spot it is chasing. */
export type Arrival = { x: number; z: number; vx: number; vz: number; tx: number; tz: number }
/** ft/s^2 and 1/s: a hard two-skate push, not a step; the gain closes a lag in ~0.2 s. `top`: no faster than the
 *  renderer lets any skater go (MAX_RENDER_SPEED), however far behind the spot he is. */
const FOLLOW = { accel: 45, gain: 5, top: 38 } as const

function shape(p: Skater) {
  const B = p.rig.bones
  const at = (b: keyof typeof B) => new Vector3().setFromMatrixPosition(B[b].matrixWorld)
  const chest = at('chest')
  const parts: Segment[] = [[at('hips'), at('neck'), .56], [at('head'), at('head'), .5]]
  parts[1]![1].y += .36
  for (const h of ['L','R'] as const) {
    const knee = at(`shin_${h}`), foot = at(`foot_${h}`), elbow = at(`forearm_${h}`)
    const toe = new Vector3().setFromMatrixColumn(B[`foot_${h}`].matrixWorld, 2)
    toe.y = 0
    toe.setLength(.6).add(foot).y = .25
    parts.push([at(`thigh_${h}`), knee, .32], [knee, foot, .25], [foot, toe, .21],
      [at(`upperarm_${h}`), elbow, .23], [elbow, at(`hand_${h}`), .21])
  }
  const heel = at('stick')
  const axis = new Vector3().setFromMatrixColumn(B.stick.matrixWorld, 1).setLength(p.rig.dims.stickLen)
  const shaft: Segment = [heel, axis.add(heel), .07]
  const centre = p.rig.bladeWorld()
  const blade: Segment = [heel, centre ? centre.clone().lerp(heel,-1) : heel, .085]
  const root = p.rig.root.position
  return { p, chest, parts, shaft, blade, x: root.x, z: root.z, dx: 0, dz: 0 }
}

type Shape = ReturnType<typeof shape>
const u = new Vector3(), v = new Vector3(), gap = new Vector3()
const unit = (x: number) => Math.min(1, Math.max(0,x))

// Closest points of two finite segments, including parallel shafts.
function intersects(a: Shape, b: Shape, [p,q,r]: Segment, [s,t,h]: Segment) {
  u.subVectors(q,p)
  v.subVectors(t,s)
  gap.subVectors(p,s)
  gap.x += a.dx-b.dx
  gap.z += a.dz-b.dz
  const A = u.lengthSq() || 1e-9, C = v.lengthSq() || 1e-9, B = u.dot(v)
  const D = u.dot(gap), E = v.dot(gap)
  const det = A*C-B*B
  const x = det > 1e-8 ? unit((B*E-C*D)/det) : 0
  const y = unit((B*x+E)/C)
  gap.addScaledVector(u, unit((B*y-D)/A)).addScaledVector(v,-y)
  return gap.lengthSq() < (r+h)**2
}


function blocked(a: Shape,b: Shape, close: boolean) {
  const x = a.chest.x+a.dx-b.chest.x-b.dx, z = a.chest.z+a.dz-b.chest.z-b.dz
  const d = x*x+z*z
  if (d > 225) return false
  if (d < (close ? 1.98 : 2.42)**2 || intersects(a,b,a.shaft,b.shaft)) return true
  if (d < 36 && (intersects(a,b,a.parts[0]!,b.parts[0]!) || intersects(a,b,a.parts[1]!,b.parts[1]!))) return true
  for (const part of a.parts) if (intersects(a,b,part,b.shaft) || intersects(a,b,part,b.blade)) return true
  for (const part of b.parts) if (intersects(b,a,part,a.shaft) || intersects(b,a,part,a.blade)) return true
  return intersects(a,b,a.blade,b.blade) || intersects(a,b,a.shaft,b.blade) || intersects(a,b,a.blade,b.shaft)
}

// Place the scorer first. If a shaft is trapped between limbs, the shortest way
// out can be sideways along the boards. Test the clamped pose, including its stick.
export function goalRoom(line: Skater[], scorer: Skater, arrivals?: Map<string, Arrival>, dt = 0, spacing = 1.94) {
  const group = line.map(shape)
  const priority = (a: Shape) => a.p === scorer ? 0 : a.p.team === scorer.team ? 1 : 2
  group.sort((a,b)=>priority(a)-priority(b))
  for (let i=1;i<group.length;i++) {
    const a = group[i]!
    const near = group.slice(0,i).filter(b=>b.p.team===scorer.team &&
      Math.abs(a.x-b.x)<20 && Math.abs(a.z-b.z)<20)
    const occupied = () => near.find(b => blocked(a,b,!!arrivals && a.p.team === scorer.team))
    const other = occupied()
    if (other) {
      const angle = Math.atan2(a.x-other.x-other.dx,a.z-other.z-other.dz)
      search: for (let step=1;step<=(arrivals && a.p.team === scorer.team ? 6 : 18);step++) {
        for (let k=0;k<16;k++) {
          const dir = angle + (k%2 ? -1 : 1)*Math.ceil(k/2)*Math.PI/8
          const pos = clampToRink(a.x+step*.22*Math.sin(dir),a.z+step*.22*Math.cos(dir),1.35)
          a.dx = pos.x-a.x
          a.dz = pos.z-a.z
          if (!occupied()) break search
          a.dx = a.dz = 0
        }
      }
    }
    const p = a.p
    if (arrivals && p.playerId && p.team === scorer.team) {
      // Do not feed the contact correction back into the skating spring.
      // A different clear side of a crossing shaft can win on the next frame, and the
      // greeting pins him to a moving chest: follow both with a skater's acceleration,
      // never a step (no snap into the huddle, no rubber band out of it).
      const key = p.playerId!
      const last = arrivals.get(key)
      const tx = a.x + a.dx, tz = a.z + a.dz
      // He joins at his own skating speed. Read off the first two targets, a spacing hop
      // counts as velocity and flings him out of the huddle.
      let state: Arrival = { x: p.worldX.pos, z: p.worldZ.pos, vx: p.vx ?? 0, vz: p.vz ?? 0, tx, tz }
      if (last && dt > 0 && dt < .1) {
        const ex = tx - last.x, ez = tz - last.z
        let ax = ((tx - last.tx) / dt + ex * FOLLOW.gain - last.vx) / dt
        let az = ((tz - last.tz) / dt + ez * FOLLOW.gain - last.vz) / dt
        const m = Math.hypot(ax, az)
        if (m > FOLLOW.accel) { ax *= FOLLOW.accel / m; az *= FOLLOW.accel / m }
        let vx = last.vx + ax * dt, vz = last.vz + az * dt
        const sp = Math.hypot(vx, vz)
        if (sp > FOLLOW.top) { vx *= FOLLOW.top / sp; vz *= FOLLOW.top / sp }
        state = { x: last.x + vx * dt, z: last.z + vz * dt, vx, vz, tx, tz }
      }
      a.dx = state.x - a.x
      a.dz = state.z - a.z
      // The speed cap must never take a skater back through a body.
      for (let pass = 0; pass < 3; pass++) for (const b of near) {
        const x = a.chest.x + a.dx - b.chest.x - b.dx
        const z = a.chest.z + a.dz - b.chest.z - b.dz
        const d = Math.hypot(x,z)
        if (d >= spacing || !d) continue
        a.dx += x * (spacing / d - 1)
        a.dz += z * (spacing / d - 1)
      }
      state.x = a.x + a.dx; state.z = a.z + a.dz
      arrivals.set(key, state)
      p.rig.root.position.x = a.x + a.dx
      p.rig.root.position.z = a.z + a.dz
      p.rig.root.updateMatrixWorld(true)
      continue
    }
    if (!other) continue
    p.rig.root.position.x = p.worldX.pos = a.x+a.dx
    p.rig.root.position.z = p.worldZ.pos = a.z+a.dz
    p.rig.root.updateMatrixWorld(true)
  }
}

/** A paused frame: draw every follower where he was, or the huddle jumps on pause. */
export function holdRoom(line: Skater[], arrivals: Map<string, Arrival>) {
  for (const p of line) {
    const at = p.playerId ? arrivals.get(p.playerId) : undefined
    if (!at) continue
    p.rig.root.position.x = at.x
    p.rig.root.position.z = at.z
    p.rig.root.updateMatrixWorld(true)
  }
}
