/**
 * The man whose number goes up, on a body: a suit from the home bench (the assistant coach stays away for the length of the show),
 * with his own head, skin and hair. numberNight.ts says where he is and what he does; this measures his shoes, poses him last in
 * the frame, lays the carpet, and hands the body back.
 */
import * as THREE from 'three'
import type { AthleteRig } from '../athlete'
import { skaterPose } from '../pose'
import { fingers } from '../officialHands'
import { wear, type Body, type Spot } from '../cup/man'
import { LEGS, type Legs } from './numberNight'

/** Sole, toe and heel of the shoes this body wears, from its mesh as it was built. */
export function legsOf(rig: AthleteRig): Legs {
  const g = rig.mesh.geometry, P = g.getAttribute('position'), I = g.getAttribute('skinIndex'), W = g.getAttribute('skinWeight'), sk = rig.mesh.skeleton, foot = sk.bones.indexOf(rig.bones.foot_L)
  const inv = foot >= 0 ? sk.boneInverses[foot] : undefined, leg = rig.dims.thigh + rig.dims.shin
  if (!inv || !I || !W) return { ...LEGS, leg }
  const at = new THREE.Vector3().setFromMatrixPosition(inv.clone().invert()), lo = new THREE.Vector3(0, Infinity, Infinity), hi = new THREE.Vector3(0, -Infinity, -Infinity)
  let n = 0
  for (let i = 0; i < P.count; i++) for (let j = 0; j < 4; j++) if (I.getComponent(i, j) === foot && W.getComponent(i, j) > 0.6) {
    n++
    lo.y = Math.min(lo.y, P.getY(i)); lo.z = Math.min(lo.z, P.getZ(i)); hi.z = Math.max(hi.z, P.getZ(i))
  }
  const ankle = at.y - lo.y
  return n > 20 && ankle > 0.1 && ankle < 1 ? { ankle, leg, toe: Math.max(0.3, (hi.z - at.z) * 0.72), heel: Math.max(0.1, (at.z - lo.z) * 0.8) } : { ...LEGS, leg }
}

/** The way out to centre ice and the round he stands on. */
export function carpet(gate: { x: number; z: number }, club: THREE.Color): THREE.Group {
  const g = new THREE.Group(), L = Math.hypot(gate.x, gate.z) + 1.5, cloth = new THREE.MeshStandardMaterial({ color: club.clone().multiplyScalar(0.42), roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), edge = new THREE.MeshStandardMaterial({ color: 0x8d877a, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  const lay = (geo: THREE.BufferGeometry, m: THREE.Material, y: number, along: number): void => {
    const o = new THREE.Mesh(geo.rotateX(-Math.PI / 2), m)
    o.position.set((gate.x / L) * along, y, (gate.z / L) * along); o.rotation.y = Math.atan2(gate.x, gate.z); o.receiveShadow = true
    g.add(o)
  }
  lay(new THREE.PlaneGeometry(5.4, L), edge, 0.018, L / 2); lay(new THREE.CircleGeometry(6.2, 48), edge, 0.02, 0)
  lay(new THREE.PlaneGeometry(5, L), cloth, 0.026, L / 2); lay(new THREE.CircleGeometry(6, 48), cloth, 0.03, 0)
  g.name = 'number-carpet'
  return g
}

export class Honoured {
  readonly legs: Legs
  private readonly was: { castShadow: boolean; update: (() => void) | undefined }
  constructor(readonly rig: AthleteRig, readonly ground: THREE.Group, scene: THREE.Object3D) {
    // (a man of the bench is posed once and stands still: his bones are let go for the show)
    const sk = rig.mesh.skeleton as THREE.Skeleton & { __frozen?: () => void }
    this.was = { castShadow: rig.mesh.castShadow, update: sk.__frozen }
    if (sk.__frozen) sk.update = sk.__frozen
    rig.root.traverse((o) => { o.matrixAutoUpdate = true })
    rig.mesh.castShadow = true
    rig.mirrorW = 0
    rig.bones.stick.scale.setScalar(1e-4)
    rig.bones.stick_blade.scale.setScalar(1e-4)
    this.legs = legsOf(rig)
    scene.add(ground)
  }
  /** Where he is and what he does now; null = he is not to be seen. */
  pose(at: Spot | null, body: Body | null): void {
    const r = this.rig
    r.visible = !!at && !!body
    this.ground.visible = true
    if (!at || !body) return
    r.apply(at.x, at.z, at.yaw, skaterPose(0, 0, 0), { mode: 'carry' }, null, null)
    r.root.position.y = 0.03 // (the carpet)
    r.root.updateMatrixWorld(true)
    wear(r, body)
    fingers(r, body.R.hand ?? 'soft', body.L.hand ?? 'soft')
    r.root.updateMatrixWorld(true)
  }
  end(): void {
    this.rig.mesh.castShadow = this.was.castShadow
    this.rig.visible = false
    this.ground.removeFromParent()
    this.ground.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } })
  }
}
