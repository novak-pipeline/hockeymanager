/**
 * The man whose number goes up, on a body: a suit from the home bench (the assistant coach stays away for the length of the show),
 * with his own head, skin and hair. numberNight.ts says where he is and what he does; this measures his shoes, poses him last in
 * the frame, lays the carpet, and hands the body back.
 */
import * as THREE from 'three'
import type { AthleteRig } from '../athlete'
import { skaterPose } from '../pose'
import { fingers } from '../officialHands'
import { ease, wear, type Body, type Spot } from '../cup/man'
import { suitHair } from '../cup/heads'
import type { Legs } from './numberNight'
import { Suit } from './suit'

/** The club's colour as a carpet has it: deep, but a black one is still cloth and not a hole in the ice. */
export function pile(club: THREE.Color): THREE.Color {
  const c = club.clone().multiplyScalar(0.5), l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722, least = 0.036
  return l < least ? c.lerp(new THREE.Color(1, 1, 1), (least - l) / (1 - l)) : c
}
/** Its tufts: short and uneven, seen close and gone from the stands. */
function weave(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas'), N = (c.width = c.height = 128), g = c.getContext('2d')!, d = g.createImageData(N, N)
  for (let i = 0; i < N * N; i++) { const h = Math.sin(i * 127.1 + (i % 7) * 311.7) * 43758.5453, v = 178 + 77 * (h - Math.floor(h)); d.data.set([v, v, v, 255], i * 4) }
  g.putImageData(d, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 5); t.anisotropy = 8
  return t
}

/** The way out to centre ice and the round he stands on. */
export function carpet(gate: { x: number; z: number }, club: THREE.Color): THREE.Group {
  const g = new THREE.Group(), L = Math.hypot(gate.x, gate.z) + 1.5, cloth = new THREE.MeshStandardMaterial({ color: pile(club), map: weave(), roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), edge = new THREE.MeshStandardMaterial({ color: 0x8d877a, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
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
  private readonly suit: Suit
  private readonly hair: (() => void) | null
  private readonly mouth = { value: 0 }
  constructor(readonly rig: AthleteRig, readonly ground: THREE.Group, scene: THREE.Object3D, id = '', club = new THREE.Color(0x1d3557), grey = 0) {
    // (a man of the bench is posed once and stands still: his bones are let go for the show)
    const sk = rig.mesh.skeleton as THREE.Skeleton & { __frozen?: () => void }
    this.was = { castShadow: rig.mesh.castShadow, update: sk.__frozen }
    if (sk.__frozen) sk.update = sk.__frozen
    rig.root.traverse((o) => { o.matrixAutoUpdate = true })
    rig.mesh.castShadow = true
    rig.mirrorW = 0
    rig.bones.stick.scale.setScalar(1e-4)
    rig.bones.stick_blade.scale.setScalar(1e-4)
    this.suit = new Suit(rig, id, club)
    this.legs = this.suit.legs
    this.hair = suitHair(rig, id, 3, grey, this.mouth)
    // (the bench's hair is one cap of it for every coach)
    if (this.hair) this.suit.hide(2)
    scene.add(ground)
  }
  /** Where he is and what he does now; null = he is not to be seen. */
  pose(at: Spot | null, body: Body | null, smile = 0): void {
    const r = this.rig
    r.visible = !!at && !!body
    this.ground.visible = true
    if (this.ground.position.y) { this.ground.position.y = 0; this.suit.only(null) }
    if (!at || !body) return
    this.mouth.value = smile
    this.suit.smile(smile)
    r.apply(at.x, at.z, at.yaw, skaterPose(0, 0, 0), { mode: 'carry' }, null, null)
    r.root.position.y = 0.03 // (the carpet)
    r.root.updateMatrixWorld(true)
    wear(r, body)
    this.suit.hang(1 - ease(0.24, 0.42, Math.abs(body.footL[3] - body.footR[3])))
    fingers(r, body.R.hand ?? 'soft', body.L.hand ?? 'soft')
    r.root.updateMatrixWorld(true)
  }
  /** Before he is due: piece by piece, once each, drawn far under the ice, or the driver does all of it in the first picture of him. `since` = seconds of the show gone. */
  rehearse(since: number): void {
    const step = Math.floor((since - 2) * 10), r = this.rig, n = this.suit.pieces, on = step >= 0 && step < n + 2
    r.visible = this.ground.visible = on
    this.ground.position.y = on ? -80 : 0
    if (!on) { this.suit.only(null); if (this.hairMesh) this.hairMesh.visible = true; return }
    r.root.position.set(0, -80, 0)
    r.root.updateMatrixWorld(true)
    this.suit.only(step)
    if (this.hairMesh) this.hairMesh.visible = step === n
    this.ground.visible = step === n + 1
  }
  private get hairMesh(): THREE.Object3D | undefined { return this.rig.mesh.children.find((o) => o.name === 'number-hair') }
  end(): void {
    this.hair?.()
    this.suit.off()
    this.rig.mesh.castShadow = this.was.castShadow
    this.rig.visible = false
    this.ground.removeFromParent()
    this.ground.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); const m = o.material as THREE.MeshStandardMaterial; m.map?.dispose(); m.dispose() } })
  }
}
