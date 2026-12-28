/** Bare hands for the four striped officials. One merged draw per wrist, in feet. */
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial } from 'three'
import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js'
import type { AthleteRig } from './athlete'
import { rigSection } from './rigSections'

export type Fingers = 'open' | 'fist' | 'point' | 'puck' | 'soft' | 'clasp'

// Bake four continuous skins once. Blend neighbouring bones most at the heel
// and webbing, leaving the fingertips separate. Coordinates are wrist-local.
const shapes = new Map<Fingers,BufferGeometry>()
export function handShape(pose: Fingers) {
  const cached = shapes.get(pose)
  if (cached) return cached
  const fist = pose==='fist', n = fist ? 48 : 36 // (a fist is seen close, in a fight, and the clefts between its fingers are narrow)
  const field = new MarchingCubes(n,new MeshStandardMaterial(),false,false,16000)
  field.isolation = 0
  field.field.fill(-1)
  function bone(ax:number,ay:number,az:number,bx:number,by:number,bz:number,
                radius:number,tip:number,blend:number,depth=1) {
    const dx=bx-ax, dy=by-ay, dz=(bz-az)/depth
    const length2=dx*dx+dy*dy+dz*dz
    for (let z=0,i=0;z<n;z++) {
      const w=((2*z/n-1)*.21+.04-az)/depth
      for (let y=0;y<n;y++) {
        const v=(2*y/n-1)*.47-.15-ay
        for (let x=0;x<n;x++,i++) {
          const u=(2*x/n-1)*.29-ax
          const t=Math.min(1,Math.max(0,(u*dx+v*dy+w*dz)/length2))
          const d=radius+(tip-radius)*t-Math.sqrt((u-t*dx)**2+(v-t*dy)**2+(w-t*dz)**2)
          const old=field.field[i]!
          const overlap=Math.max(0,blend-Math.abs(old-d))
          field.field[i]=Math.max(old,d)+overlap*overlap/(4*blend)
        }
      }
    }
  }
  bone(0,.17,0,0,-.08,0,.111,.124,.04,.81)
  bone(0,-.10,0,0,-.191,0,.125,.15,.06,.55)
  for (let i=0;i<4;i++) {
    const x=(1.5-i)*.074
    const end=[-.519,-.545,-.521,-.472][i]!
    const r=i===3?.032:.036
    bone(x*.81,-.17,0,x,-.284,0,.057,r+.004,.034,.91)
    if (pose==='fist'||(pose==='point'&&i!==0)) {
      if (fist) bone(x,-.268,-.004,x,-.292,.004,.042,.045,.016) // the knuckle
      bone(x,-.28,0,x,-.359,.096,r+(fist?.002:.005),r+(fist?.001:.003),fist?.007:.021)
      bone(x,-.359,.096,x*.92,-.233,.125,r+(fist?.001:.003),r,fist?.007:.024)
    } else if (pose==='puck') {
      bone(x,-.28,0,x,-.414,-.088,r+.003,r,.018)
      bone(x,-.414,-.088,x,-.49,-.071,r,r-.003,.016)
    } else if (pose==='clasp') { // round the edge of another man's hand and onto its back
      bone(x,-.28,0,x*.98,-.388,.034,r+.002,r,.016)
      bone(x*.98,-.388,.034,x*.94,-.43+(i===3?.025:0),.126,r,r-.004,.012)
    } else if (pose==='soft') { // half curled, as a hand hangs, or holds another
      bone(x,-.28,0,x,-.378,.042,r+.002,r,.016)
      bone(x,-.378,.042,x*.98,-.436+(i===3?.03:0),.118,r,r-.004,.012)
    } else {
      bone(x,-.28,0,x*1.08,-.395,.004,r+.002,r,.016)
      bone(x*1.08,-.395,.004,x*1.15,end,.019,r,r-.004,.012)
    }
  }
  bone(.065,-.085,.022,.147,-.208,.081,.081,.055,.045)
  if (fist) { // the thumb lies across the first two fingers
    bone(.147,-.208,.081,.108,-.268,.158,.052,.043,.026)
    bone(.108,-.268,.158,.018,-.284,.182,.043,.036,.01)
  } else if (pose==='open') bone(.147,-.208,.081,.205,-.309,.15,.054,.041,.029)
  else if (pose==='soft') bone(.147,-.208,.081,.168,-.318,.148,.054,.041,.029)
  else if (pose==='clasp') bone(.147,-.208,.081,.142,-.322,.128,.054,.041,.029) // (over the root of his thumb)
  else if (pose==='puck') bone(.147,-.208,.081,.11,-.385,.133,.054,.043,.026)
  else bone(.147,-.208,.081,.027,-.208,.144,.054,.043,.026)

  field.update()
  const geo = new BufferGeometry()
  for (const key of ['position','normal']) {
    const data = field.geometry.getAttribute(key).array.slice(0,field.count*3)
    geo.setAttribute(key,new BufferAttribute(data,3))
  }
  geo.scale(.29,.47,.21).translate(0,-.15,.04)
  // Bake a faint knuckle fold and nail beds into the same draw.
  const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal')
  // How open the skin lies: straight out from it, how much nearer the hand is than on a flat place (0 deep between two fingers, 1 free).
  const inside = (x:number,y:number,z:number): number => {
    const c=[(x/.29+1)*n/2,((y+.15)/.47+1)*n/2,((z-.04)/.21+1)*n/2].map((v)=>Math.min(n-1.001,Math.max(0,v))), [i,j,k]=c.map(Math.floor) as [number,number,number], [a,b,d]=[c[0]!-i,c[1]!-j,c[2]!-k]
    let v=0
    for (let q=0;q<8;q++) v+=(q&1?a:1-a)*(q&2?b:1-b)*(q&4?d:1-d)*field.field[i+(q&1)+n*(j+(q>>1&1)+n*(k+(q>>2)))]!
    return v
  }
  const tint = new Float32Array(pos.count*3)
  for (let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i)
    const digit=Math.max(0,Math.min(3,Math.round(1.5-x/.084)))
    const straight=pose==='open'||(pose==='point'&&digit===0)
    const tip=[-.519,-.545,-.521,-.472][digit]!
    const nail=straight && z<-.006 && ((x-(1.5-digit)*.084)/.024)**2+((y-tip-.011)/.033)**2<1
    const fold=Math.max(0,1-Math.abs(y+(straight?.394:.304))/.019)
    const shade=1-(z<0?.13:.07)*fold
    let open=1
    for (const h of [.018,.04]) open=Math.min(open,Math.max(0,-inside(x+nor.getX(i)*h,y+nor.getY(i)*h,z+nor.getZ(i)*h)/h))
    const q=Math.min(1,Math.max(0,(open-.1)/.8)), o=fist ? q*q*(3-2*q) : 1 // (the light that is left between two fingers has been through skin: it is red)
    tint.set(nail ? [1.12,1.21,1.25] : [shade*(.4+.6*o),shade*(.24+.76*o),shade*(.2+.8*o)],3*i)
  }
  geo.setAttribute('color',new BufferAttribute(tint,3))
  field.geometry.dispose()
  shapes.set(pose,geo)
  return geo
}
/** The same hand with its wrist drawn in: the new skater's cuff ends at the joint, and a bent wrist would stick out of it. */
const shorts = new Map<Fingers,BufferGeometry>()
export function shortHand(pose: Fingers) {
  let geo = shorts.get(pose)
  if (geo) return geo
  geo = handShape(pose).clone()
  const pos = geo.getAttribute('position')
  for (let i=0;i<pos.count;i++) if (pos.getY(i)>-.06) pos.setY(i,-.06+(pos.getY(i)+.06)*.3)
  shorts.set(pose,geo)
  return geo
}
/** Every shape made so far. The session shares them and an official swaps them, so the ones not in his hands are in no scene (letGo.ts). */
export const handShapes = (): BufferGeometry[] => [...shapes.values(), ...shorts.values()]
const poses = new WeakMap<AthleteRig, (right:Fingers,left:Fingers)=>void>()

/** `turned`: the hand lies as a glove does, palm to the thigh and thumb ahead (the coaches: benchArms.ts). */
export function bareHands(r: AthleteRig, turned = false) {
  if ('bareHands' in r.mesh.skeleton) r.mesh.skeleton.bareHands = true
  const shape = (r.mesh.skeleton as { follow?: unknown }).follow ? shortHand : handShape
  r.mesh.geometry = rigSection(r,false)
  const material = new MeshStandardMaterial({color:r.skin,roughness:.77,vertexColors:true})
  r.mesh.geometry.addEventListener('dispose',()=>material.dispose())
  r.onSkin = (hex) => material.color.setHex(hex)
  for (const pose of ['open','point','puck','fist'] as const) shape(pose)
  function wrist(h: 'L'|'R') {
    // The baked shape is a LEFT hand (thumb +x, palm +z). The rig faces +z, so
    // the right wrist takes the mirror: thumbs out from the body, not in (Max 2026-12-20).
    const sign = h==='R' ? -1 : 1

    const mesh = new Mesh(shape('open'),material)
    mesh.scale.x = sign
    if (turned) mesh.rotation.y = -sign * Math.PI / 2
    mesh.name = 'official-hand-'+h
    r.bones[`hand_${h}`].add(mesh)

    return (pose: Fingers) => { mesh.geometry = shape(pose) }
  }
  const R = wrist('R'), L = wrist('L')
  poses.set(r,(right,left)=>{ R(right); L(left) })
}

export function fingers(r: AthleteRig,right: Fingers,left: Fingers='open') {
  poses.get(r)?.(right,left)
}
