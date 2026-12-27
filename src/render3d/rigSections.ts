/** Index complete triangles by their strongest skin influence. Keep the original buffers and UV groups. */
import { BufferAttribute, BufferGeometry, DoubleSide, Material, Vector3 } from 'three'
import type { AthleteRig } from './athlete'
import type { DetailLevels } from './detail'

const firstPerson = new WeakMap<BufferGeometry,BufferGeometry>()

export function rigSection(r: AthleteRig, eyes: boolean) {
  const source = r.mesh.geometry
  const cached = eyes && firstPerson.get(source)
  if (cached) return cached
  const geo = new BufferGeometry()
  for (const [key,value] of Object.entries(source.attributes)) geo.setAttribute(key,value)
  const index: number[] = []
  const joints = source.getAttribute('skinIndex'), weights = source.getAttribute('skinWeight')
  // (the whole bought skater hangs on bones of his own, which come after ours: follow.ts)
  const his = (r.mesh.skeleton as { follow?: { names: string[] } }).follow?.names ?? []
  const names = [...r.mesh.skeleton.bones.map(b=>b.name), ...his]
  // Keep a border of complete faces around the shoulder seam. The interpolated
  // arm influence defines the visible edge, even on a coarse elbow mesh.
  const arm = eyes ? new Float32Array(joints.count) : null
  if (arm) {
    for (let i=0;i<arm.length;i++) {
      for (let j=0;j<4;j++) {
        const name = names[joints.getComponent(i,j)] ?? ''
        if (/^(cloth_fore|upperarm|uptwist|forearm|foretwist|hand|stick)|(Arm|Hand|Index|Middle|Ring|Little|Thumb)/.test(name)) arm[i] = arm[i]! + weights.getComponent(i,j)
      }
    }
    geo.setAttribute('armWeight',new BufferAttribute(arm,1))
  }
  const groups = source.groups.length ? source.groups : [{start:0,count:source.index?.count ?? joints.count,materialIndex:0}]
  const levels = source.userData.levels as DetailLevels | undefined, kept: DetailLevels = []
  const runs = levels ? levels.flatMap((l,level) => l.flatMap((r,materialIndex) => r ? [{...r,materialIndex,level}] : [])) : groups.map(g => ({...g,level:0}))
  for (const group of runs) {
    const start = index.length
    const keep = (i: number) => {
      let k = 0
      for (let j=1;j<4;j++) if (weights.getComponent(i,j)>weights.getComponent(i,k)) k=j
      const name = names[joints.getComponent(i,k)] ?? ''
      if (eyes) return /^(thigh|shin|foot)|Leg|Foot|Toes/.test(name)
      // The owner's separate gear group also has glove cuffs bound to the lower arm.
      if (his.length) return group.materialIndex !== 1 || !/Arm|Hand|Index|Middle|Ring|Little|Thumb/.test(name)
      return !name.startsWith('hand') && !(group.materialIndex===1 && /^fore/.test(name))
    }
    for (let i=group.start;i<group.start+group.count;i+=3) {
      const a = source.index?.getX(i) ?? i
      const b = source.index?.getX(i+1) ?? i+1
      const c = source.index?.getX(i+2) ?? i+2
      if ((arm && Math.max(arm[a]!,arm[b]!,arm[c]!) >= .56) || +keep(a)+ +keep(b)+ +keep(c)>=2) index.push(a,b,c)
    }
    if (!group.level) geo.addGroup(start,index.length-start,group.materialIndex)
    ;(kept[group.level] ??= [])[group.materialIndex ?? 0] = {start,count:index.length-start}
  }
  // (his lighter versions, cut the same way: detail.ts)
  if (levels) {
    const full = kept[0]!.reduce((m,r) => r ? Math.max(m,r.start+r.count) : m,0)
    Object.assign(geo.userData,{levels:kept,full})
    geo.setDrawRange(0,full)
  }
  geo.setIndex(index)
  if (eyes) {
    firstPerson.set(source,geo)
    source.addEventListener('dispose',()=>geo.dispose())
  }
  return geo
}


const variants = new WeakMap<Material, Material>()

function insideSleeve(source: Material) {
  const cached = variants.get(source)
  if (cached) return cached
  const m = source.clone()
  // Material.clone JSON-copies userData, losing Color and the live uniform.
  if (source.userData.uSkin) m.userData.uSkin = source.userData.uSkin
  m.side = DoubleSide
  m.customProgramCacheKey = () => source.customProgramCacheKey() + '-sleeve'
  m.onBeforeCompile = (shader,renderer) => {
    source.onBeforeCompile(shader,renderer)
    shader.vertexShader = 'attribute float armWeight; varying float vArm;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvArm = armWeight;')
    shader.fragmentShader = 'varying float vArm;\n' + shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
       if (length(vViewPosition) < .31 || (vArm > 0.0 && vArm < .56)) discard;`)
  }
  variants.set(source,m)
  source.addEventListener('dispose',()=>m.dispose())
  return m
}

export function renderFromHelmet(r: AthleteRig, draw: () => void) {
  const mesh = r.mesh
  const { geometry, material } = mesh
  mesh.material = Array.isArray(material) ? material.map(insideSleeve) : insideSleeve(material)
  try {
    mesh.geometry = rigSection(r,true)
    draw()
  } finally {
    mesh.geometry = geometry
    mesh.material = material
  }
}

// Check whole arm segments. Both joints can be clear while the sleeve crosses the eye.
export function clearLens(eye: Vector3, wearer: AthleteRig, others: AthleteRig[]) {
  const origin = eye.clone(), d = new Vector3(), axis = new Vector3()
  const avoid = (a: typeof wearer.bones.head, b: typeof a, radius: number) => {
    d.setFromMatrixPosition(a.matrixWorld)
    axis.setFromMatrixPosition(b.matrixWorld).sub(d)
    d.sub(eye)
    const k = -d.dot(axis) / (axis.lengthSq() || 1)
    d.addScaledVector(axis, Math.max(0, Math.min(1, k)))
    const distance = d.length()
    if (distance >= radius) return
    if (!distance) d.set(0, -1, 0)
    eye.sub(d.setLength(radius - distance))
  }
  for (const r of others) {
    if (!r.visible || r.root.position.distanceToSquared(eye)>65) continue
    const B = r.bones
    if (r !== wearer) {
      avoid(B.head, B.neck, 1)
      avoid(B.neck, B.chest, 1)
    }
    for (const h of ['L', 'R'] as const) {
      const elbow = B[`forearm_${h}`]
      if (r !== wearer) avoid(B[`upperarm_${h}`], elbow, 1)
      avoid(elbow, B[`hand_${h}`], r === wearer ? .5 : 1)
    }
  }
  eye.sub(origin).clampLength(0,.85).add(origin)
}
