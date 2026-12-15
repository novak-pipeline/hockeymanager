/** Bare hands for the four striped officials. One merged draw per wrist, in feet. */
import { Mesh, MeshStandardMaterial, SphereGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { AthleteRig } from './athlete'
import { rigSection } from './rigSections'

export type Fingers = 'open' | 'fist' | 'point' | 'puck'

function model(pose: Fingers, side: number) {
  const parts: SphereGeometry[] = []
  function oval(x:number,y:number,z:number,w:number,h:number,d:number,angle=0) {
    parts.push(new SphereGeometry(1,9,6).scale(w,h,d).rotateX(angle).translate(x*side,y,z))
  }
  oval(0,.04,0,.123,.235,.104)
  oval(0,-.158,0,.158,.19,.084)
  for (let i=0;i<4;i++) {
    const x = (1.5-i)*.071
    const curl = pose==='fist' || (pose==='point' && i!==0)
    const len = [.267,.29,.267,.216][i]!
    if (curl) {
      oval(x,-.295,.045,.046,.099,.047,-.84)
      oval(x,-.277,.124,.043,.081,.04,.45)
    } else if (pose==='puck') {
      oval(x,-.339,-.048,.042,.117,.045,.55)
      oval(x,-.458,-.086,.039,.079,.039,-.29)
    } else oval(x*1.09,-.25-len/2,0,.035,len/2+.023,.04,-.07)
  }
  oval(.135,-.17,.054,.066,.111,.062,-.45)
  if (pose==='puck') oval(.111,-.314,.123,.055,.113,.054,-.14)
  else if (pose==='open') oval(.192,-.259,.12,.048,.103,.045,-.56)
  else oval(.074,-.206,.145,.097,.052,.043)
  return mergeGeometries(parts)!
}

// Owner faces use the gear diffuse map. Average warm midtones on that map, excluding the yellow kit mask.
function complexion(r: AthleteRig) {
  const gear = Array.isArray(r.mesh.material) ? r.mesh.material[1] : null
  const image = gear instanceof MeshStandardMaterial && gear.map?.image
  if (!image || typeof document === 'undefined') return r.skin
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (!ctx) return r.skin
  ctx.drawImage(image as CanvasImageSource,0,0,128,128)
  const data = ctx.getImageData(0,0,128,128).data
  let red=0, green=0, blue=0, n=0
  for (let i=0;i<data.length;i+=4) {
    const a=data[i]!, b=data[i+1]!, c=data[i+2]!
    if (a>120 && a>b*1.12 && b>c && c>a*.45) { red+=a; green+=b; blue+=c; n++ }
  }
  return n ? (Math.round(red/n)<<16) | (Math.round(green/n)<<8) | Math.round(blue/n) : r.skin
}

const poses = new WeakMap<AthleteRig, (right:Fingers,left:Fingers)=>void>()

export function bareHands(r: AthleteRig) {
  r.mesh.geometry = rigSection(r,false)
  const material = new MeshStandardMaterial({color:complexion(r),roughness:.77})
  r.mesh.geometry.addEventListener('dispose',()=>material.dispose())
  function wrist(h: 'L'|'R') {
    const sign = h==='R' ? 1 : -1
    const shapes = {open:model('open',sign), fist:model('fist',sign), point:model('point',sign), puck:model('puck',sign)}
    const mesh = new Mesh(shapes.open,material)
    mesh.name = 'official-hand-'+h
    r.bones[`hand_${h}`].add(mesh)
    r.mesh.geometry.addEventListener('dispose',()=>Object.values(shapes).forEach(g=>g.dispose()))
    return (pose: Fingers) => { mesh.geometry = shapes[pose] }
  }
  const R = wrist('R'), L = wrist('L')
  poses.set(r,(right,left)=>{ R(right); L(left) })
}

export function fingers(r: AthleteRig,right: Fingers,left: Fingers='open') {
  poses.get(r)?.(right,left)
}
