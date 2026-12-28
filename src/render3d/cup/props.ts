/**
 * What is on the ice after the last game: the Cup, the award of the playoffs' best man, the table they stand on, and what comes down
 * from the roof. The Cup and the award are the game's own: a tall fluted two-handled bowl on an eight-sided dark foot, and a gold puck
 * standing in a wreath. No real trophy looks like either, and none may be made to.
 */
import * as THREE from 'three'
import { mulberry32 } from '../rng'
import type { V3 } from './man'

/** The Cup, ft: how high its foot and its lip are, and where a hand goes: on a handle, higher up it, at the foot when it is overhead (its own frame: handles along x, the foot's middle at 0). */
export const CUP = { high: 2.15, grip: [0.737, 1.08, 0] as V3, low: [0.735, 1.42, 0] as V3, base: [0.375, 0.12, 0] as V3 } as const
/** ... and the award: where the two hands hold it. */
export const AWARD = { grip: [0.21, 0.2, 0.02] as V3 } as const
/** The table's top, ft over the ice. */
export const TABLE_FT = 2.55

const lathe = (p: Array<[number, number]>, mat: THREE.Material, segs: number): THREE.Mesh => new THREE.Mesh(new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), segs), mat)

/**
 * What polished metal mirrors in here, painted once as seen on a ball: the lamps in two bright strips, the dark roof, the stands as a dark
 * belt, the white ice from below. (The building's own soft picture has nothing sharp in it: the Cup looked like plaster.)
 */
let mirror: THREE.CanvasTexture | null = null
function mirrored(): THREE.CanvasTexture {
  if (mirror) return mirror
  const c = document.createElement('canvas'), N = (c.width = c.height = 256), x = c.getContext('2d')!, g = x.createLinearGradient(0, 0, 0, N)
  for (const [at, v] of [[0, 70], [0.14, 105], [0.26, 190], [0.33, 250], [0.4, 205], [0.47, 120], [0.53, 48], [0.6, 62], [0.68, 150], [0.8, 226], [1, 170]] as const) g.addColorStop(at, `rgb(${v},${v},${Math.min(255, v + 5)})`)
  x.fillStyle = g; x.fillRect(0, 0, N, N)
  const strip = (cx: number, w: number, a: number): void => { const s = x.createLinearGradient(cx - w, 0, cx + w, 0); s.addColorStop(0, 'rgba(255,255,255,0)'); s.addColorStop(0.5, `rgba(255,255,255,${a})`); s.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = s; x.fillRect(cx - w, 10, 2 * w, 200) }
  strip(82, 20, 0.95); strip(186, 11, 0.7)
  const dim = (cx: number, w: number): void => { const s = x.createLinearGradient(cx - w, 0, cx + w, 0); s.addColorStop(0, 'rgba(12,16,24,0)'); s.addColorStop(0.5, 'rgba(12,16,24,0.62)'); s.addColorStop(1, 'rgba(12,16,24,0)'); x.fillStyle = s; x.fillRect(cx - w, 0, 2 * w, N) }
  dim(22, 34); dim(134, 26); dim(236, 30)
  mirror = new THREE.CanvasTexture(c)
  mirror.colorSpace = THREE.SRGBColorSpace
  return mirror
}
/** Silver and gold. */
const metal = (color: number): THREE.MeshMatcapMaterial => new THREE.MeshMatcapMaterial({ color, matcap: mirrored(), side: THREE.DoubleSide })

/** The one Cup of the game, on the ice and on a shelf (office/officeItems.ts gives its own metals: it has a room to mirror). */
export function theCup(as?: { silver: THREE.Material; gold: THREE.Material; dark: THREE.Material }): THREE.Group {
  const g = new THREE.Group(), silver = as?.silver ?? metal(0xf4f6fa), dark = as?.dark ?? new THREE.MeshStandardMaterial({ color: 0x15202e, roughness: 0.38, metalness: 0.25 }), gold = as?.gold ?? metal(0xf6c14a)
  g.name = 'cup'
  // the foot: eight sides, dark, a gold line round it
  const foot = lathe([[0.001, 0], [0.4, 0], [0.4, 0.05], [0.36, 0.09], [0.33, 0.3], [0.29, 0.34], [0.001, 0.34]], dark, 8)
  foot.rotation.y = Math.PI / 8
  const line = lathe([[0.385, 0.05], [0.41, 0.06], [0.385, 0.085]], gold, 8)
  line.rotation.y = Math.PI / 8
  // the stem, a gold ball in it, and the bowl: narrow at the bottom, a tulip at the lip
  const stem = lathe([[0.24, 0.34], [0.2, 0.38], [0.1, 0.48], [0.075, 0.58], [0.085, 0.66], [0.16, 0.72]], silver, 40)
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.125, 24, 14), gold)
  ball.position.y = 0.55; ball.scale.y = 0.72
  const P: Array<[number, number]> = [[0.13, 0.7], [0.27, 0.78], [0.37, 0.93], [0.41, 1.12], [0.405, 1.35], [0.395, 1.6], [0.43, 1.85], [0.52, 2.05], [0.565, 2.13], [0.55, 2.15], [0.49, 2.06], [0.39, 1.85], [0.36, 1.6], [0.36, 1.2], [0.001, 0.9]]
  const bowl = lathe(P, silver, 72), at = bowl.geometry.getAttribute('position')
  // (fluted from the bottom to the waist: eighteen soft ribs)
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), y = at.getY(i), z = at.getZ(i), r = Math.hypot(x, z), k = Math.max(0, 1 - Math.abs((y - 1.02) / 0.34))
    if (r < 0.2 || k <= 0) continue
    const w = 1 + 0.045 * k * Math.cos(Math.atan2(z, x) * 18)
    at.setX(i, x * w); at.setZ(i, z * w)
  }
  bowl.geometry.computeVertexNormals()
  const band = lathe([[0.402, 1.42], [0.425, 1.44], [0.425, 1.56], [0.4, 1.58]], gold, 60)
  g.add(foot, line, stem, ball, bowl, band)
  // the handles: tall ears out from the waist and in again under the lip
  for (const s of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([[0.2, 0.75], [0.48, 0.7], [0.68, 0.86], [0.75, 1.2], [0.72, 1.52], [0.6, 1.74], [0.42, 1.78]].map(([x, y]) => new THREE.Vector3(s * x!, y!, 0)))
    g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 36, 0.042, 10), silver))
  }
  g.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.frustumCulled = false } })
  return g
}

export function theAward(): THREE.Group {
  const g = new THREE.Group(), gold = metal(0xf6c14a), dark = new THREE.MeshStandardMaterial({ color: 0x1a1416, roughness: 0.32, metalness: 0.2 })
  g.name = 'award'
  g.add(lathe([[0.001, 0], [0.25, 0], [0.25, 0.12], [0.2, 0.16], [0.17, 0.3], [0.001, 0.3]], dark, 6), lathe([[0.15, 0.3], [0.07, 0.38], [0.05, 0.56], [0.1, 0.64], [0.001, 0.66]], gold, 32))
  const puck = lathe([[0.001, 0.13], [0.07, 0.122], [0.13, 0.098], [0.175, 0.062], [0.19, 0.05], [0.205, 0.066], [0.25, 0.06], [0.25, -0.06], [0.001, -0.065]], gold, 48) // (domed: a flat face mirrors one point of the building)
  puck.rotation.x = Math.PI / 2; puck.position.y = 0.92
  g.add(puck)
  // the wreath: leaves up both sides of it
  const leaf = new THREE.SphereGeometry(0.075, 10, 6)
  for (const s of [-1, 1]) for (let i = 0; i < 8; i++) {
    const a = -1.35 + i * 0.32, m = new THREE.Mesh(leaf, gold)
    m.position.set(s * Math.cos(a) * 0.37, 0.92 + Math.sin(a) * 0.37, 0)
    m.rotation.z = s * (a + 0.9); m.scale.set(0.55, 1.35, 0.32)
    g.add(m)
  }
  g.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.frustumCulled = false } })
  return g
}

/** The table: a dark cloth to the ice, a carpet in the club's colour under it. */
export function theTable(club: number): THREE.Group {
  const g = new THREE.Group(), cloth = new THREE.MeshStandardMaterial({ color: 0x14161b, roughness: 0.95 }), rug = new THREE.MeshStandardMaterial({ color: new THREE.Color(club).multiplyScalar(0.75), roughness: 1 })
  g.name = 'table'
  const box = new THREE.Mesh(new THREE.BoxGeometry(2.9, TABLE_FT, 1.6), cloth), floor = new THREE.Mesh(new THREE.BoxGeometry(11, 0.05, 6), rug)
  box.position.y = TABLE_FT / 2; floor.position.y = 0.03
  box.castShadow = true; floor.receiveShadow = true
  g.add(floor, box)
  return g
}

const COUNT = { paper: 3600, ribbon: 170 } as const
const ROOF = 74
/** Paper and ribbons in the club's colours, down from the roof from `from` s on; what is down stays down. A picture of the clock, so a jump finds it as it would be. */
export class Falling {
  readonly group = new THREE.Group()
  private readonly paper: THREE.InstancedMesh
  private readonly ribbon: THREE.InstancedMesh
  private readonly bits: Array<{ t: number; x: number; z: number; v: number; w: number; a: number; d: number }>
  private readonly o = new THREE.Object3D()
  /** What is drawn of each now: 0 not yet, 1 in the air, 2 down. */
  private readonly was: Uint8Array
  constructor(colours: number[], seed: number, readonly from: number, readonly over: number) {
    const rng = mulberry32(seed ^ 0x51ed), mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide })
    // (a ribbon is a long curl)
    const curl = new THREE.PlaneGeometry(0.17, 6, 1, 44), at = curl.getAttribute('position')
    for (let i = 0; i < at.count; i++) { const y = at.getY(i), a = y * 2.1, r = 0.3 + 0.1 * Math.sin(y * 1.3); at.setXYZ(i, Math.cos(a) * r, y * 0.72 + at.getX(i), Math.sin(a) * r) }
    curl.computeVertexNormals()
    this.paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.4, 0.24), mat, COUNT.paper)
    this.ribbon = new THREE.InstancedMesh(curl, mat, COUNT.ribbon)
    const n = COUNT.paper + COUNT.ribbon, c = new THREE.Color()
    this.bits = Array.from({ length: n }, (_, i) => {
      const r = 34 * Math.sqrt(rng())
      const b = { t: from + (over * i) / COUNT.paper * (i < COUNT.paper ? 1 : 0) + (i < COUNT.paper ? rng() : from * 0 + ((i - COUNT.paper) / COUNT.ribbon) * 9), x: (rng() * 2 - 1) * 62, z: (rng() < 0.5 ? -1 : 1) * r, v: i < COUNT.paper ? 6.5 + rng() * 5 : 7 + rng() * 3, w: 1 + rng() * 2.4, a: rng() * 9, d: 0.5 + rng() }
      c.setHex(colours[Math.floor(rng() * colours.length)]!)
      if (i < COUNT.paper) this.paper.setColorAt(i, c); else this.ribbon.setColorAt(i - COUNT.paper, c)
      return b
    })
    this.was = new Uint8Array(n).fill(9)
    for (const m of [this.paper, this.ribbon]) { m.frustumCulled = false; m.castShadow = false; this.group.add(m) }
  }
  at(s: number): void {
    const { o } = this
    this.bits.forEach((b, i) => {
      const u = s - b.t, m = i < COUNT.paper ? this.paper : this.ribbon, k = i < COUNT.paper ? i : i - COUNT.paper, now = u <= 0 ? 0 : u >= ROOF / b.v ? 2 : 1
      // (lying, or not let go yet: nothing about it changes)
      if (now !== 1 && this.was[i] === now) return
      this.was[i] = now
      if (u <= 0) o.scale.setScalar(0)
      else {
        const rib = m === this.ribbon, land = (ROOF - (rib ? 1.6 : 0)) / b.v, f = Math.min(u, land), y = Math.max(rib ? 0.14 : 0.035 + (i % 7) * 0.002, ROOF - b.v * f), down = u >= land
        o.scale.set(1, rib && down ? 0.8 : 1, rib && down ? 0.35 : 1)
        o.position.set(b.x + Math.sin(f * b.w + b.a) * b.d * 1.6, y, Math.max(-41, Math.min(41, b.z + Math.cos(f * b.w * 0.8 + b.a) * b.d * 1.3)))
        if (down) o.rotation.set(rib ? Math.PI / 2 : -Math.PI / 2, 0, b.a)
        else if (rib) o.rotation.set(0.25 * Math.sin(f * b.w), f * b.w * 0.7, 0.2 * Math.cos(f * b.w * 0.8))
        else o.rotation.set(f * b.w * 2.2 + b.a, f * b.w * 1.4, b.a)
      }
      o.updateMatrix()
      m.setMatrixAt(k, o.matrix)
    })
    this.paper.instanceMatrix.needsUpdate = true
    this.ribbon.instanceMatrix.needsUpdate = true
  }
  dispose(): void { for (const m of [this.paper, this.ribbon]) { m.geometry.dispose(); m.dispose() } (this.paper.material as THREE.Material).dispose() }
}
