// The Office — the view through the window: the club's real arena at true scale (docs/OFFICE-10X-PLAN.md P3).
//
// The match renderer's procedural arena (src/render3d/arena.ts, used read-only) is built into its own
// scene in its own units (feet, x goal-to-goal) and drawn first; the office room is drawn over it
// (depth cleared), so the bowl shows only through the glass. Because it is real geometry at real
// distance, every camera glide gives true parallax: the ribbon board under the suite slides against
// the far end, which slides against the rafters.
//
// Placement: the office sits in a suite above the end of the rink, looking down the ice. Office
// (three.js, metres) → arena (feet): arena +x is the office's forward (−z), arena +z the office's +x.
import * as THREE from 'three'
import { Arena } from '../arena'
import type { ArenaArt } from '../arenaArt'
import type { LogoImage, RafterBanner } from '../textures'

const FT = 0.3048
/**
 * Arena x of the window glass: the suite sits at club level, behind the lower bowl's fascia and its
 * ribbon board (o = 65–71 ft past the end boards at x = −100), under the upper bowl.
 */
const GLASS_X_FT = -172
/** Height of the office floor above the ice (ft): level with the top of the ribbon board. */
const FLOOR_Y_FT = 38
/** Office glass plane (three.js z, metres): Blender y = 3.0 (build_office.py RY). */
const GLASS_Z_M = -3.0

/** Where the arena's origin sits in office space (metres). */
export const ARENA_ORIGIN = new THREE.Vector3(0, -FLOOR_Y_FT * FT, GLASS_Z_M + GLASS_X_FT * FT)

/** Office point (metres) → arena point (feet). */
export function officeToArena(p: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
  const d = p.clone().sub(ARENA_ORIGIN).multiplyScalar(1 / FT)
  return out.set(-d.z, d.y, d.x)
}

/** Arena point (feet) → office point (metres). */
export function arenaToOffice(p: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(p.z, p.y, -p.x).multiplyScalar(FT).add(ARENA_ORIGIN)
}

const R_INV = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2)

export interface WindowState {
  /** 1 = a lit, full house (game day); < 1 = house lights at work level, the seats empty */
  level: number
  /** playoffs: the building is hotter */
  playoffs: boolean
}

/** Everything on the room's side of the glass (the upper bowl the suite sits under) is not drawn. */
export const GLASS_CLIP = new THREE.Plane(new THREE.Vector3(1, 0, 0), -GLASS_X_FT)

/**
 * What goes home after the game: the instanced fans (procedural) or the impostor sheet (arena art). The seats stay. The
 * art's seats are as many as its people and were once taken for them: a day without a game showed bare concrete.
 */
export function crowdOf(group: THREE.Object3D, seats: THREE.Object3D | null): THREE.InstancedMesh[] {
  const out: THREE.InstancedMesh[] = []
  group.traverse((o) => {
    const im = o as THREE.InstancedMesh
    if (!im.isInstancedMesh || im.count < 400 || im === seats) return
    if ((im.material as THREE.Material).type !== 'MeshLambertMaterial') out.push(im)
  })
  return out
}

export class OfficeWindowArena {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 3, 2400)
  readonly arena: Arena
  private lights: Array<{ light: THREE.Light; base: number }> = []
  private crowd: THREE.Object3D[] = []
  private state: WindowState = { level: 1, playoffs: false }
  private brightness = 1
  private crowdBright: { value: number } | null = null
  private crowdBase = 1

  constructor(renderer: THREE.WebGLRenderer, colors: { home: number; away: number }, art: ArenaArt | null) {
    this.arena = new Arena(renderer, colors, art, undefined, null, true)
    this.scene.add(this.arena.group)
    this.scene.environment = this.arena.environment
    this.scene.environmentIntensity = 1.15
    this.scene.background = new THREE.Color(0x05070a)
    // nothing mirrors in the ice from up here: the planar pass is the match renderer's
    this.arena.reflectUniforms.uReflectStrength.value = 0
    this.arena.group.updateMatrixWorld(true)
    this.arena.group.traverse((o) => { o.matrixAutoUpdate = false })
    // Match-only pieces the game moves into place while it plays (the flexing glass pane, the puck's
    // shadow) wait at centre ice when no game is on: from the suite they read as junk on the ice.
    this.arena.group.updateMatrixWorld(true)
    this.arena.group.traverse((o) => {
      const m = o as THREE.Mesh
      const im = o as THREE.InstancedMesh
      // an instanced pool the match fills while it plays sits, unfilled, as one stack at the origin
      if (im.isInstancedMesh) {
        const a = im.instanceMatrix.array
        let unset = im.count > 0
        for (let i = 0; i < im.count && unset; i++) unset = Math.abs(a[i * 16 + 12]!) < 1 && Math.abs(a[i * 16 + 13]!) < 3 && Math.abs(a[i * 16 + 14]!) < 1
        if (unset) im.visible = false
        return
      }
      if (!m.isMesh || m.name === 'crowd-impostors' || m.name === 'people-near') return
      m.geometry.computeBoundingBox()
      const bb = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld)
      const c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3())
      if (Math.hypot(c.x, c.z) < 4 && c.y < 10 && Math.max(sz.x, sz.y, sz.z) < 12) m.visible = false
    })
    // the goal-light housings over the end glass: from the suite the near one sits mid-view like a
    // dark puck on the ice (it only matters when a goal lights it)
    const lamps = new Set<THREE.Material>(this.arena.goalLamps)
    this.arena.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && lamps.has(m.material as THREE.Material)) m.visible = false })
    // The centre-hung video board shows a score and a clock, and there is no game in the office: it
    // stays dark (hidden); the rig's light rows stay.
    for (const ch of this.arena.ceiling.children) if (Math.abs(ch.position.y - 62) < 1 && Math.abs(ch.position.x) < 1) ch.visible = false
    this.gatherCrowd()
    // aerial perspective: the far end of a big building is hazier and darker than the near boards
    this.scene.fog = new THREE.Fog(0x0b0e14, 260, 1100)
    this.buildLighting()
  }

  /** Who sits in the bowl (hidden while the house is dark). */
  private gatherCrowd(): void {
    this.crowd = crowdOf(this.arena.group, this.arena.seatMesh)
    const impostor = this.arena.group.getObjectByName('crowd-impostors')
    if (impostor && !this.crowd.includes(impostor)) this.crowd.push(impostor)
    // (and the people in the rows at the glass, people.ts)
    this.arena.group.traverse((o) => { if (o.name === 'people-near') this.crowd.push(o) })
    // the impostor crowd is unlit (its own brightness): from a suite the stands sit in the rig's spill
    this.crowdBright = (this.arena as unknown as { impostors?: { uniforms?: { uBright?: { value: number } } } }).impostors?.uniforms?.uBright ?? null
    this.crowdBase = this.crowdBright?.value ?? 1
  }

  /** The same rig the match uses, minus shadows (no players to shadow). */
  private buildLighting(): void {
    const add = (l: THREE.Light): void => { this.scene.add(l); this.lights.push({ light: l, base: l.intensity }) }
    add(new THREE.HemisphereLight(0xe4ecff, 0x2a2e36, 0.75))
    const key = new THREE.DirectionalLight(0xfff7ee, 1.35)
    key.position.set(20, 160, -72)
    add(key)
    for (const x of [-1, 1]) {
      const rim = new THREE.DirectionalLight(0xcfe0ff, 0.55)
      rim.position.set(x * 110, 95, x * 20)
      add(rim)
    }
  }

  /** Club colours (home = the GM's club). */
  setColors(colors: { home: number; away: number }): void { this.arena.setColors(colors) }

  /** The club's crest at centre ice and round the building (without it the ice carries the league's roundel). */
  setCrest(crest: CanvasImageSource): void { this.arena.setLogos({ home: crest as LogoImage }) }

  /** The GM's own titles and retired numbers in the rafters (arena art only; none = bare rafters). */
  setBanners(b: RafterBanner[]): void { this.arena.setRafterBanners(b) }

  setState(s: Partial<WindowState>): void {
    this.state = { ...this.state, ...s }
    this.apply()
  }

  /** Overall brightness of the view (the office look's `window`). */
  setBrightness(k: number): void { this.brightness = k; this.apply() }

  private apply(): void {
    const off = this.state.level < 0.99
    // the doors open: the people are only made when there is a night to come to
    if (!off && this.arena.raiseCrowd()) {
      this.arena.group.updateMatrixWorld(true)
      this.gatherCrowd()
      for (const c of this.crowd) c.traverse((o) => { o.matrixAutoUpdate = false })
    }
    const k = this.brightness * (off ? Math.max(0.25, this.state.level * 0.75) : 1)
    for (const { light, base } of this.lights) light.intensity = base * k
    this.scene.environmentIntensity = 1.15 * k
    for (const c of this.crowd) c.visible = !off
    if (this.crowdBright) this.crowdBright.value = this.crowdBase * 0.72 * this.brightness
  }

  /** Follow the office camera into arena space (same view, arena units). */
  sync(office: THREE.PerspectiveCamera): void {
    const c = this.camera
    officeToArena(office.getWorldPosition(new THREE.Vector3()), c.position)
    c.quaternion.copy(R_INV).multiply(office.getWorldQuaternion(new THREE.Quaternion()))
    if (c.fov !== office.fov || c.aspect !== office.aspect) {
      c.fov = office.fov
      c.aspect = office.aspect
      c.updateProjectionMatrix()
    }
    c.updateMatrixWorld()
  }

  /** Per frame: the video board, the ribbon, the crowd's idle sway. */
  update(time: number): void {
    const live = this.state.level >= 0.99
    this.arena.update(time, { homeScore: 0, awayScore: 0, period: 1, clock: '20:00', excite: live ? (this.state.playoffs ? 0.35 : 0.12) : 0, goalFlash: 0 })
    if (this.arena.hasArt && live) this.arena.updateCrowd(time, { homeCheer: 0, awayCheer: 0, excite: this.state.playoffs ? 0.35 : 0.1, hit: { x: 0, z: 0, strength: 0, radius: 1 } })
  }

  dispose(): void { this.arena.dispose() }
}
