/** Resolve the posed line after the follow springs. Translate the whole rig so neither grip changes. */
import { Vector3 } from 'three'
import type { AthleteRig } from './athlete'
import { clampToRink } from './math'

type Skater = { team: string; rig: AthleteRig; worldX: { pos: number }; worldZ: { pos: number } }
type Segment = [Vector3, Vector3, number]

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


function blocked(a: Shape,b: Shape) {
  const x = a.chest.x+a.dx-b.chest.x-b.dx, z = a.chest.z+a.dz-b.chest.z-b.dz
  const d = x*x+z*z
  if (d > 225) return false
  if (d < 2.42**2 || intersects(a,b,a.shaft,b.shaft)) return true
  if (d < 36 && (intersects(a,b,a.parts[0]!,b.parts[0]!) || intersects(a,b,a.parts[1]!,b.parts[1]!))) return true
  for (const part of a.parts) if (intersects(a,b,part,b.shaft) || intersects(a,b,part,b.blade)) return true
  for (const part of b.parts) if (intersects(b,a,part,a.shaft) || intersects(b,a,part,a.blade)) return true
  return intersects(a,b,a.blade,b.blade) || intersects(a,b,a.shaft,b.blade) || intersects(a,b,a.blade,b.shaft)
}

// Place the scorer first. If a shaft is trapped between limbs, the shortest way
// out can be sideways along the boards. Test the clamped pose, including its stick.
export function goalRoom(line: Skater[], scorer: Skater) {
  const group = line.map(shape)
  const priority = (a: Shape) => a.p === scorer ? 0 : a.p.team === scorer.team ? 1 : 2
  group.sort((a,b)=>priority(a)-priority(b))
  for (let i=1;i<group.length;i++) {
    const a = group[i]!
    const near = group.slice(0,i).filter(b=>b.p.team===scorer.team &&
      Math.abs(a.x-b.x)<20 && Math.abs(a.z-b.z)<20)
    const occupied = () => near.find(b => blocked(a,b))
    const other = occupied()
    if (!other) continue
    const angle = Math.atan2(a.x-other.x-other.dx,a.z-other.z-other.dz)
    search: for (let step=1;step<=18;step++) {
      for (let k=0;k<16;k++) {
        const dir = angle + (k%2 ? -1 : 1)*Math.ceil(k/2)*Math.PI/8
        const pos = clampToRink(a.x+step*.22*Math.sin(dir),a.z+step*.22*Math.cos(dir),1.35)
        a.dx = pos.x-a.x
        a.dz = pos.z-a.z
        if (!occupied()) break search
        a.dx = a.dz = 0
      }
    }
    const p = a.p
    p.rig.root.position.x = p.worldX.pos = a.x+a.dx
    p.rig.root.position.z = p.worldZ.pos = a.z+a.dz
    p.rig.root.updateMatrixWorld(true)
  }
}
