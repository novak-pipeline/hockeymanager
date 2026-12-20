// The Office — real-time viewer for the baked GM-office GLB (prototype).
//
// The GLB is built and Cycles-baked in Blender (K:/office-lab/scripts). Static surfaces are grouped
// into LM_* meshes that carry their lightmap in the emissive slot on TEXCOORD_1; here it is moved to
// material.lightMap. Indirect light therefore comes from the bake, specular from a room panorama
// (PMREM), and props that were not lightmapped are lit by that panorama alone. No dynamic lights.
//
// Camera: fixed composed first-person shots with smooth glides between them; no avatar, no walking.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js'
import { blenderToThree, glideAt, glideDuration, shotToThree, verticalFov, type OfficeShot, type OfficeShotName, type Vec3 } from './officeGlide'
import { buildItem, cardboardBox, clearGlass, clubPrint, contactShadow, crestBoard, engravedPlate, itemLibrary, makeKit, type ItemLibrary, type ItemSpec, type Kit } from './officeItems'
import { GLASS_CLIP, OfficeWindowArena } from './officeWindow'
import type { ArenaArt } from '../arenaArt'
import type { RafterBanner } from '../textures'

export interface OfficeHotspotBox { center: Vec3; size: Vec3 }

const WORLD_UP = new THREE.Vector3(0, 1, 0)
/** How far the head turns from a composed shot: about 75 degrees either way, 30 up or down. */
const HEAD_YAW_MAX = 1.3
const HEAD_PITCH_MAX = 0.52
/** Scroll zoom: down to 45% of the shot's field of view. */
const ZOOM_MIN = 0.45

/** A collectible slot authored in Blender (build_office.py): Blender coords, yaw = facing (0 = +X). */
export interface OfficeSlotDef {
  id: string
  affinity: string
  pos: Vec3
  yaw: number
  probe: string
  size: Vec3
  mount: string
}

export interface OfficeManifest {
  cams: Record<OfficeShotName, OfficeShot>
  hotspots?: Partial<Record<Exclude<OfficeShotName, 'hero'>, OfficeHotspotBox>>
  groups?: Record<string, { scale: number }>
  /** Phase 1 bake: collectible slots + their light probes (absent on the prototype bake). */
  slots?: OfficeSlotDef[]
  probes?: Record<string, Vec3>
}

/** One item to place: the renderer spec plus the slot it goes in. */
export type PlacedItem = Omit<ItemSpec, 'mount' | 'size'> & { slotId: string }

export interface OfficeLook {
  exposure: number
  /** multiplier on the baked lightmaps (1 = as baked) */
  bake: number
  /** reflection / IBL strength */
  env: number
  /** brightness of the arena seen through the window */
  window: number
  bloom: number
  vignette: number
  /** lightmap irradiance at which reflections are fully unoccluded */
  specRef: number
  /** screen-space ambient occlusion over the room (0 = off): seats the items the bake never saw */
  ao: number
  /** strength of the navy/amber split-tone grade (0 = neutral) */
  grade: number
}

export const DEFAULT_LOOK: OfficeLook = { exposure: 1.0, bake: 1.0, env: 1.0, window: 0.88, bloom: 0.22, vignette: 0.22, specRef: 0.8, ao: 0.65, grade: 1.0 }

export interface OfficeViewerOptions {
  glbUrl: string
  envUrl: string
  manifest: OfficeManifest
  width: number
  height: number
  pixelRatio?: number
  look?: Partial<OfficeLook>
  /** keep the drawing buffer for toDataURL captures */
  preserveDrawingBuffer?: boolean
  /** per-slot light probes (equirect HDR urls by probe id) */
  probeUrls?: Record<string, string>
  /**
   * The club's real arena through the window (the match renderer's arena at true scale, real
   * parallax). Absent = the baked matte painting (the Phase 1 look).
   */
  windowArena?: { colors: { home: number; away: number }; art: ArenaArt | null }
  /** The item library (office_items.glb, build_items.py). Absent = the procedural kit, no puck case. */
  itemsUrl?: string
}

/** The puck case: four bays (the trophy wall's bottom row) × two tiers × four stands. */
const CASE_BAYS = 4
/** Stand positions inside a bay, in the bay's own frame (origin front-bottom centre, +X = out of the case). */
const CASE_TIERS = [{ x: -0.287, z: 0.2655 }, { x: -0.1, z: 0.0755 }] as const
const CASE_COLS = [-0.36, -0.12, 0.12, 0.36] as const

/**
 * The grade, before tone mapping (linear HDR): a split tone in the game's own palette, the shadows
 * leaning navy and the lights amber, weighted by luminance and kept subtle (`grade`); a gentle contrast
 * around mid-grey; then the vignette and the state tint (playoffs warmer).
 */
const VignetteShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null }, amount: { value: 0.22 }, tint: { value: new THREE.Vector3(1, 1, 1) },
    grade: { value: 1.0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float amount; uniform vec3 tint; uniform float grade; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      float t = smoothstep(0.02, 0.9, l / (l + 0.35));
      vec3 navy = vec3(0.93, 0.97, 1.08), amber = vec3(1.06, 1.0, 0.9);
      vec3 split = mix(navy, amber, t);
      vec3 g = c.rgb * mix(vec3(1.0), split, grade);
      // contrast in log space around 0.18
      g = 0.18 * pow(max(g, vec3(1e-5)) / 0.18, vec3(1.0 + 0.06 * grade));
      vec2 d = vUv - 0.5; float v = 1.0 - amount * smoothstep(0.25, 0.85, dot(d, d) * 2.2);
      gl_FragColor = vec4(g * v * tint, c.a); }`,
}

/**
 * Lightmapped materials: drop the panorama's diffuse irradiance (the bake already holds it), and
 * occlude the panorama's reflections where the bake is dark (inside niches, under the desk) — the
 * panorama was shot from mid-room and cannot know a shelf hides the window.
 */
const lmSpecRef = { value: 0.6 }
function lightmapShading(mat: THREE.MeshStandardMaterial): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.lmSpecRef = lmSpecRef
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float lmSpecRef;')
      .replace(
        '#include <lights_fragment_maps>',
        THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '') +
          `
#ifdef USE_LIGHTMAP
  float lmSpecOcc = clamp( sqrt( dot( lightMapIrradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) / lmSpecRef ), 0.12, 1.0 );
  radiance *= lmSpecOcc;
  #ifdef USE_CLEARCOAT
    clearcoatRadiance *= lmSpecOcc;
  #endif
#endif
`,
      )
  }
  mat.customProgramCacheKey = () => 'office-lm'
}

export class OfficeViewer {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly shots: Record<OfficeShotName, OfficeShot>
  private composer!: EffectComposer
  private bloom!: UnrealBloomPass
  private ao: HalfResGTAOPass | null = null
  private dof: BokehPass | null = null
  private vignette!: ShaderPass
  private look: OfficeLook
  private lmMats: { mat: THREE.MeshStandardMaterial; scale: number }[] = []
  private windowMats: THREE.MeshBasicMaterial[] = []
  private matteMeshes: THREE.Mesh[] = []
  private windowView: OfficeWindowArena | null = null
  private glassMeshes: THREE.Mesh[] = []
  private hotspotMeshes: THREE.Mesh[] = []
  private phoneLed: THREE.MeshStandardMaterial[] = []
  private probeEnv = new Map<string, THREE.Texture>()
  private slotDefs = new Map<string, OfficeSlotDef>()
  private kit: Kit = makeKit()
  private lib: ItemLibrary | null = null
  private room: THREE.Object3D | null = null
  private itemRoot = new THREE.Group()
  private dressRoot = new THREE.Group()
  private itemMeshes: THREE.Object3D[] = []
  private screenMat: THREE.MeshStandardMaterial | null = null
  private phoneScreenMat: THREE.MeshStandardMaterial | null = null
  private sidelightMats: THREE.MeshStandardMaterial[] = []
  private plateOverlays = new THREE.Group()
  private windowLevel = 1
  private doorGlow = false
  /** a call is waiting: the handset LED blinks (on 0.6 s, off 0.6 s) */
  ringing = false
  private current: OfficeShot
  private glide: { from: OfficeShot; to: OfficeShot; name: OfficeShotName; t0: number; dur: number; done: () => void; head0: { yaw: number; pitch: number; zoom: number } } | null = null
  shotName: OfficeShotName = 'hero'
  /** Free look: a head turn (radians) and lens zoom on top of the composed shot; a glide eases it home. */
  private head = { yaw: 0, pitch: 0, zoom: 1 }

  private constructor(readonly host: HTMLElement, private opts: OfficeViewerOptions) {
    this.look = { ...DEFAULT_LOOK, ...opts.look }
    this.renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(opts.pixelRatio ?? Math.min(2, window.devicePixelRatio || 1))
    this.renderer.setSize(opts.width, opts.height)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.AgXToneMapping
    this.renderer.toneMappingExposure = this.look.exposure
    host.appendChild(this.renderer.domElement)
    const s = {} as Record<OfficeShotName, OfficeShot>
    for (const [k, v] of Object.entries(opts.manifest.cams)) s[k as OfficeShotName] = shotToThree(v)
    this.shots = s
    this.current = s.hero
    this.camera = new THREE.PerspectiveCamera(50, opts.width / opts.height, 0.03, 400)
    this.applyShot(this.current)
  }

  static async create(host: HTMLElement, opts: OfficeViewerOptions): Promise<OfficeViewer> {
    const v = new OfficeViewer(host, opts)
    await v.load()
    v.buildPost()
    v.buildHotspots()
    return v
  }

  private async load(): Promise<void> {
    const [gltf, hdr, items] = await Promise.all([
      new GLTFLoader().loadAsync(this.opts.glbUrl),
      new HDRLoader().loadAsync(this.opts.envUrl),
      this.opts.itemsUrl ? new GLTFLoader().loadAsync(this.opts.itemsUrl).catch(() => null) : Promise.resolve(null),
    ])
    if (items) this.lib = itemLibrary(items.scene)
    hdr.mapping = THREE.EquirectangularReflectionMapping
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    const env = pmrem.fromEquirectangular(hdr).texture
    hdr.dispose(); pmrem.dispose()
    this.scene.environment = env
    this.scene.background = new THREE.Color(0x050506)
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      const scale = Number(mesh.userData.lm_scale ?? mesh.parent?.userData.lm_scale ?? 0)
      if (mats.some((m0) => (m0.name || '').startsWith('arena_matte'))) this.matteMeshes.push(mesh)
      if (mats.some((m0) => (m0.name || '').startsWith('glass_window'))) this.glassMeshes.push(mesh)
      const out = mats.map((m0) => this.adaptMaterial(m0 as THREE.MeshStandardMaterial, scale))
      mesh.material = Array.isArray(mesh.material) ? out : out[0]!
      // a print's canvas fills the artwork's own UV rectangle (the frames' artwork sits in an atlas corner)
      const pm = out.find((m1) => (m1 as THREE.MeshStandardMaterial).userData?.printSlot != null) as THREE.MeshStandardMaterial | undefined
      const uv = mesh.geometry.getAttribute('uv')
      if (pm && uv) {
        let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity
        for (let i = 0; i < uv.count; i++) {
          const u = uv.getX(i), v = uv.getY(i)
          u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v)
        }
        if (u1 > u0 && v1 > v0) pm.userData.printRect = [u0, v0, u1 - u0, v1 - v0]
      }
    })
    this.scene.add(gltf.scene)
    this.room = gltf.scene
    if (this.opts.windowArena) this.buildWindow(this.opts.windowArena)
    // The shelf LED strips are 9 mm tall: from the desk they land on a single pixel row and stair-step
    // into dashes along their slight slope. Draw them ~16 mm (top edge kept tight under the shelf) so
    // the line stays solid at any window size.
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || !/^ShelfLED_\d+$/.test(m.name)) return
      m.scale.y *= 1.8
      m.position.y -= 0.0036
      // a taller strip blooms more: keep the glow to a soft line, not a haze across the niches
      const mat = m.material as THREE.MeshStandardMaterial
      if (mat.isMeshStandardMaterial && !mat.userData.ledDimmed) { mat.emissiveIntensity *= 0.35; mat.userData.ledDimmed = true }
    })
    for (const sl of this.opts.manifest.slots ?? []) this.slotDefs.set(sl.id, sl)
    if (this.lib?.has('case_bay')) for (const sl of this.caseSlots()) this.slotDefs.set(sl.id, sl)
    // per-slot light probes: a small equirect of the baked room from where the item will stand
    const probes = this.opts.probeUrls ?? {}
    if (Object.keys(probes).length) {
      const pm = new THREE.PMREMGenerator(this.renderer)
      const loader = new HDRLoader()
      await Promise.all(Object.entries(probes).map(async ([id, url]) => {
        try {
          const t = await loader.loadAsync(url)
          t.mapping = THREE.EquirectangularReflectionMapping
          this.probeEnv.set(id, pm.fromEquirectangular(t).texture)
          t.dispose()
        } catch { /* a missing probe falls back to the room panorama */ }
      }))
      pm.dispose()
    }
    this.scene.add(this.itemRoot, this.dressRoot, this.plateOverlays)
    this.buildCase()
    this.buildPracticals()
    this.setLook({})
  }

  /** Bay k of the puck case: its origin (Blender: front-bottom centre of the bottom-row niche) from the niche's probe. */
  private caseBay(k: number): { x: number; y: number; z: number; probe: string } | null {
    const p = this.opts.manifest.probes?.[`niche_0${k}`]
    if (!p) return null
    // build_office.py: probe = [NX - 0.02, cy, z0 + 0.2], NX = (UX0 + UX1)/2 - 0.02, depth 0.4 → UX0 = probe.x - 0.16
    return { x: p[0] - 0.16, y: p[1], z: p[2] - 0.2, probe: `niche_0${k}` }
  }

  /** The case's 32 stands as slots, in reading order from the room: bays left to right, back tier first. */
  private caseSlots(): OfficeSlotDef[] {
    const out: OfficeSlotDef[] = []
    // seen from the room (looking +X in Blender) the left is +Y: bays from the highest y down
    const bays = [...Array(CASE_BAYS).keys()].map((k) => this.caseBay(k)).filter((b): b is NonNullable<typeof b> => !!b).sort((a, b) => b.y - a.y)
    let i = 0
    for (const b of bays) {
      for (const t of CASE_TIERS) {
        for (const cy of CASE_COLS) {
          // the bay faces -X (yaw π): its local +X is world -X, its local +Y world -Y (left = local -y)
          out.push({ id: `case_${String(i).padStart(2, '0')}`, affinity: 'case', pos: [b.x - t.x, b.y - cy, b.z + t.z], yaw: Math.PI, probe: b.probe, size: [0.07, 0.12, 0.12], mount: 'stand' })
          i++
        }
      }
    }
    return out
  }

  /** The glass-front case in the bottom row of the trophy wall (empty or not: it is furniture). */
  private buildCase(): void {
    const src = this.lib?.get('case_bay')
    if (!src) return
    for (let k = 0; k < CASE_BAYS; k++) {
      const b = this.caseBay(k)
      if (!b) continue
      const bay = src.clone(true)
      bay.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        const mat = (m.material as THREE.MeshStandardMaterial).clone()
        if (/^glass/.test(mat.name)) {
          clearGlass(mat)
          mat.opacity = 0.18
          m.add(...glassCues(m, k))
        }
        m.material = mat
      })
      bay.position.set(...blenderToThree([b.x, b.y, b.z]))
      bay.rotation.y = Math.PI
      bay.userData.caseBay = true
      this.applyProbe(bay, b.probe)
      this.dressRoot.add(bay)
    }
  }

  /**
   * The room's warm practicals add their light on top of the bake: a soft pool on the door wall round
   * each linen sconce and a warm cone from the desk lamp onto the desk (build_office.py places them;
   * positions here in Blender coordinates). Cheap: three lights, no shadows.
   */
  private buildPracticals(): void {
    if (!this.opts.manifest.probes?.['whiteboard']) return // art built before round 3 has no sconces
    const g = new THREE.Group()
    const add = (l: THREE.Light, p: Vec3, target?: Vec3): void => {
      l.position.set(...blenderToThree(p))
      g.add(l)
      if (target && (l as THREE.SpotLight).isSpotLight) { (l as THREE.SpotLight).target.position.set(...blenderToThree(target)); g.add((l as THREE.SpotLight).target) }
    }
    add(new THREE.PointLight(0xffa860, 2.0, 2.0, 2), [-3.5 + 0.22, -2.42, 1.67])
    add(new THREE.PointLight(0xffa860, 2.0, 2.0, 2), [-3.5 + 0.22, 2.58, 1.64])
    add(new THREE.SpotLight(0xffc27a, 2.2, 2.2, 0.85, 0.8, 2), [-0.83, 1.98, 1.15], [-0.45, 1.5, 0.76])
    g.userData.practicals = true
    this.scene.add(g)
  }

  /** Is the puck case (and the item library) in this art build? */
  hasPuckCase(): boolean { return !!this.lib?.has('case_bay') }

  /**
   * The real arena behind real glass: hide the matte, draw the arena first (its own scene, in feet),
   * and give the pane a faint grey-green tint plus a fresnel reflection of the room.
   */
  private buildWindow(w: NonNullable<OfficeViewerOptions['windowArena']>): void {
    this.windowView = new OfficeWindowArena(this.renderer, w.colors, w.art)
    for (const m of this.matteMeshes) m.visible = false
    this.scene.background = null
    const tint = new THREE.MeshBasicMaterial({ name: 'glass_tint', color: 0x1c2624, transparent: true, opacity: 0.16, depthWrite: false })
    const smudge = glassSmudgeTexture()
    const reflect = new THREE.MeshStandardMaterial({
      name: 'glass_reflect', color: 0x000000, roughness: 0.06, roughnessMap: smudge, metalness: 0, envMapIntensity: 0.55,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    })
    for (const g of this.glassMeshes) {
      g.material = tint
      g.renderOrder = 10
      const r = new THREE.Mesh(g.geometry, reflect)
      r.renderOrder = 11
      g.add(r)
    }
  }

  private adaptMaterial(m: THREE.MeshStandardMaterial, lmScale: number): THREE.Material {
    const name = m.name || ''
    if (name === 'screen' || name.startsWith('screen.')) this.screenMat = m
    if (name.startsWith('phone_screen')) this.phoneScreenMat = m
    if (name.startsWith('sidelight_frost')) { m.userData.baseEmissive = m.emissiveIntensity; this.sidelightMats.push(m) }
    if (name.startsWith('arena_matte')) {
      const b = new THREE.MeshBasicMaterial({ map: m.emissiveMap, name, toneMapped: false })
      this.windowMats.push(b)
      return b
    }
    if (name.startsWith('glass_window')) {
      return new THREE.MeshStandardMaterial({ name, color: 0xffffff, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.07, depthWrite: false, envMapIntensity: 1.4 })
    }
    if (name.startsWith('glass_acrylic')) {
      return new THREE.MeshPhysicalMaterial({ name, color: 0xffffff, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.6, ior: 1.49 })
    }
    // Poly Haven glazing (picture frames, the cabinet doors, the mantel clock, the pendant): their glTF
    // transmission renders as an opaque dark pane over the prints, so they become thin clear glass
    if (/^(hanging_picture_frame_0\d|vintage_cabinet_01|mantel_clock_01|modern_ceiling_lamp_01)_glass/.test(name)) {
      return new THREE.MeshPhysicalMaterial({ name, color: 0xffffff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.1, depthWrite: false, envMapIntensity: 1.3, ior: 1.5 })
    }
    // the lounge's hanging frames (Poly Haven) carry the club's own prints, drawn when the club is known
    const art = /^hanging_picture_frame_0(\d)_artwork/.exec(name)
    if (art) {
      // the bake saw the artwork through its frame glass and left it black: the print skips the lightmap
      // and carries a soft self-light from its own image (a print under the room's light), set in setClub
      m.userData.printSlot = Number(art[1]); this.printMats.push(m)
      m.emissiveMap = null; m.emissive.setRGB(0, 0, 0); m.roughness = 0.55; m.metalness = 0
      return m
    }
    // the sconces' linen shades glow from the bulb inside (a lit fabric drum, not a flat block)
    if (name.startsWith('linen_shade')) { m.color.multiplyScalar(0.7); m.emissive.setRGB(1.0, 0.56, 0.26); m.emissiveIntensity = 1.3; m.userData.keepEmissive = true }
    if (name.startsWith('lampshade_warm')) { m.emissive.setRGB(1.0, 0.6, 0.3); m.emissiveIntensity = Math.min(m.emissiveIntensity, 0.9) }
    if (name.startsWith('led_red')) {
      this.phoneLed.push(m)
      // tone mapping turns a very hot red into pink-white; keep the LED a saturated red
      m.userData.baseEmissive = Math.min(m.emissiveIntensity, 2.5)
      return m
    }
    if (lmScale > 0 && m.emissiveMap) {
      const lm = m.emissiveMap
      lm.channel = 1
      m.lightMap = lm
      m.emissiveMap = null
      if (!m.userData.keepEmissive) { m.emissive.setRGB(0, 0, 0); m.emissiveIntensity = 0 }
      lightmapShading(m)
      // The panorama sees the bright window from mid-room; a rough wall or a niche back would
      // otherwise wear that as a grey sheen. Keep sharp reflections (desk top, lacquer), damp the rest.
      if (m.metalness < 0.5) m.envMapIntensity = 1 - 0.8 * THREE.MathUtils.smoothstep(m.roughness, 0.35, 0.85)
      this.lmMats.push({ mat: m, scale: lmScale })
      m.needsUpdate = true
      return m
    }
    return m
  }

  private buildPost(): void {
    const { width, height } = this.opts
    const pr = this.renderer.getPixelRatio()
    const rt = new THREE.WebGLRenderTarget(width * pr, height * pr, { type: THREE.HalfFloatType, samples: 4 })
    this.composer = new EffectComposer(this.renderer, rt)
    if (this.windowView) {
      // the arena first, then the room over it with a fresh depth buffer: the bowl shows through the glass
      this.composer.addPass(new ClippedRenderPass(this.windowView.scene, this.windowView.camera, [GLASS_CLIP]))
      const room = new RenderPass(this.scene, this.camera)
      room.clear = false
      room.clearDepth = true
      this.composer.addPass(room)
    } else {
      this.composer.addPass(new RenderPass(this.scene, this.camera))
    }
    if (this.look.ao > 0) {
      // contact shadow where the items, the case and the props meet the baked room (the bake has
      // its own AO; this adds what was placed after it). Room scene only: the arena has no depth here.
      this.ao = new HalfResGTAOPass(this.scene, this.camera, width * pr, height * pr)
      this.ao.updateGtaoMaterial({ radius: 0.22, distanceExponent: 1.6, thickness: 1.0, distanceFallOff: 1.0 })
      this.ao.blendIntensity = this.look.ao
      this.composer.addPass(this.ao)
    }
    // a shallow depth of field for the close-ups (the phone, the screen): on only while there
    this.dof = new BokehPass(this.scene, this.camera, { focus: 0.8, aperture: 0.004, maxblur: 0.006 })
    this.dof.enabled = false
    this.composer.addPass(this.dof)
    this.bloom = new UnrealBloomPass(new THREE.Vector2(width, height), this.look.bloom, 0.18, 3.5)
    this.composer.addPass(this.bloom)
    this.vignette = new ShaderPass(VignetteShader)
    this.composer.addPass(this.vignette)
    this.composer.addPass(new OutputPass())
    this.setLook({})
  }

  /** Invisible pick volumes for the hub's hotspots (computer, phone, trophy wall, door). */
  private buildHotspots(): void {
    const hs = this.opts.manifest.hotspots ?? {}
    for (const [name, box] of Object.entries(hs)) {
      if (!box) continue
      const c = new THREE.Vector3(box.center[0], box.center[2], -box.center[1])
      const g = new THREE.BoxGeometry(box.size[0], box.size[2], box.size[1])
      const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ visible: false }))
      mesh.position.copy(c)
      mesh.userData.hotspot = name
      this.scene.add(mesh)
      this.hotspotMeshes.push(mesh)
    }
  }

  setLook(p: Partial<OfficeLook>): void {
    Object.assign(this.look, p)
    this.renderer.toneMappingExposure = this.look.exposure
    // three.js lightmaps are irradiance: out = albedo/PI * lightMap. The bake is stored /scale, sRGB.
    for (const { mat, scale } of this.lmMats) mat.lightMapIntensity = scale * Math.PI * this.look.bake
    this.scene.environmentIntensity = this.look.env
    lmSpecRef.value = this.look.specRef
    this.applyWindow()
    if (this.bloom) this.bloom.strength = this.look.bloom
    if (this.vignette) this.vignette.uniforms.amount!.value = this.look.vignette
    if (this.vignette) this.vignette.uniforms.grade!.value = this.look.grade
    if (this.ao) this.ao.blendIntensity = this.look.ao
  }

  private applyShot(s: OfficeShot): void {
    this.camera.position.set(...s.pos)
    this.camera.fov = verticalFov(s.fov * this.head.zoom, this.camera.aspect)
    this.camera.updateProjectionMatrix()
    this.camera.lookAt(new THREE.Vector3(...s.target))
    if (this.head.yaw !== 0) this.camera.rotateOnWorldAxis(WORLD_UP, this.head.yaw)
    if (this.head.pitch !== 0) this.camera.rotateX(this.head.pitch)
  }

  /** Turn the head from the current shot (drag to look around); clamped so the room stays composed. */
  lookBy(dYaw: number, dPitch: number): void {
    if (this.glide) return
    this.head.yaw = Math.max(-HEAD_YAW_MAX, Math.min(HEAD_YAW_MAX, this.head.yaw + dYaw))
    this.head.pitch = Math.max(-HEAD_PITCH_MAX, Math.min(HEAD_PITCH_MAX, this.head.pitch + dPitch))
    this.applyShot(this.current)
  }

  /** Narrow or widen the lens (scroll to zoom); 1 = the shot as composed. */
  zoomBy(factor: number): void {
    if (this.glide) return
    this.head.zoom = Math.max(ZOOM_MIN, Math.min(1, this.head.zoom * factor))
    this.applyShot(this.current)
  }

  /** Jump straight to a shot (no glide). */
  setShot(name: OfficeShotName): void {
    if (!this.shots[name]) return
    this.glide = null
    this.shotName = name
    this.current = this.shots[name]
    this.applyShot(this.current)
  }

  /** Smooth glide to a shot; resolves on arrival. `now` is in seconds (performance clock by default). */
  glideTo(name: OfficeShotName, now = performance.now() / 1000): Promise<void> {
    const to = this.shots[name]
    if (!to) return Promise.resolve()
    const from = this.current
    return new Promise((done) => {
      this.glide = { from, to, name, t0: now, dur: glideDuration(from, to), done, head0: { ...this.head } }
    })
  }

  /** Show the camera at an arbitrary state (used by the deterministic capture). */
  setCamera(s: OfficeShot): void {
    this.current = s
    this.applyShot(s)
  }

  /** Which hotspot is under the pointer (client px relative to the canvas)? */
  pick(x: number, y: number): OfficeShotName | null {
    const r = this.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1)
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, this.camera)
    const hit = ray.intersectObjects(this.hotspotMeshes, false)[0]
    return (hit?.object.userData.hotspot as OfficeShotName | undefined) ?? null
  }

  /** Which collectible is under the pointer, by item id. */
  pickItem(x: number, y: number): string | null {
    const r = this.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1)
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, this.camera)
    const hit = ray.intersectObjects(this.itemMeshes, true)[0]
    let o: THREE.Object3D | null = hit?.object ?? null
    while (o && !o.userData.itemId) o = o.parent
    return (o?.userData.itemId as string | undefined) ?? null
  }

  /** Screen position (CSS px, relative to the canvas) of a slot — for hover labels. */
  slotScreenPos(slotId: string): { x: number; y: number } | null {
    const sl = this.slotDefs.get(slotId)
    if (!sl) return null
    const p = new THREE.Vector3(...blenderToThree(sl.pos)).project(this.camera)
    const r = this.renderer.domElement.getBoundingClientRect()
    return { x: ((p.x + 1) / 2) * r.width, y: ((1 - p.y) / 2) * r.height }
  }

  /**
   * For each placed item: its on-screen box (CSS px) and whether it is actually seen from the current
   * camera — the centre of its bounds projects inside the viewport, its box is at least `minPx` tall,
   * and a ray from the eye to that centre hits the item before anything else in the room.
   * DEV/QA: the capture script gates "every item on the wall is visible" on this.
   */
  itemVisibility(minPx = 12): Array<{ itemId: string; visible: boolean; x: number; y: number; w: number; h: number }> {
    const r = this.renderer.domElement.getBoundingClientRect()
    const out: Array<{ itemId: string; visible: boolean; x: number; y: number; w: number; h: number }> = []
    const ray = new THREE.Raycaster()
    this.scene.updateMatrixWorld(true)
    for (const holder of this.itemMeshes) {
      const box = new THREE.Box3().setFromObject(holder)
      const c = box.getCenter(new THREE.Vector3())
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      for (let i = 0; i < 8; i++) {
        const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(this.camera)
        const sx = ((p.x + 1) / 2) * r.width, sy = ((1 - p.y) / 2) * r.height
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy)
      }
      const pc = c.clone().project(this.camera)
      const onScreen = pc.z < 1 && Math.abs(pc.x) < 1 && Math.abs(pc.y) < 1
      ray.set(this.camera.position, c.clone().sub(this.camera.position).normalize())
      const hits = ray.intersectObjects(this.scene.children, true).filter((h) => {
        const m = (h.object as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
        const mats = !m ? [] : Array.isArray(m) ? m : [m]
        // glass, acrylic, the window and the hotspot pick volumes do not block the view
        return (h.object as THREE.Mesh).isMesh && h.object.visible && mats.some((x) => x.visible && !x.transparent)
      })
      let o: THREE.Object3D | null = hits[0]?.object ?? null
      while (o && o !== holder) o = o.parent
      out.push({ itemId: String(holder.userData.itemId), visible: onScreen && y1 - y0 >= minPx && o === holder, x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 })
    }
    return out
  }

  /** The Phase 1 bake carries slots; the prototype bake does not (items are then skipped). */
  hasSlots(): boolean { return this.slotDefs.size > 0 }

  private applyProbe(root: THREE.Object3D, probeId: string): void {
    const env = this.probeEnv.get(probeId) ?? null
    if (!env) return
    root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
      if (!m) return
      for (const mat of Array.isArray(m) ? m : [m]) {
        const sm = mat as THREE.MeshStandardMaterial
        if (sm.isMeshStandardMaterial) { sm.envMap = env; sm.needsUpdate = true }
      }
    })
  }

  /** Put the career's collectibles on the wall, shelves and desk (replaces whatever was there). */
  private club: { name: string; primary: number; secondary: number } | null = null
  /** The club (name and colours) for the centre niche's crest board while no Cup stands there. */
  setClub(club: { name: string; primary: number; secondary: number } | null): void {
    this.club = club
    if (!club) return
    for (const m of this.printMats) {
      m.map?.dispose()
      m.map = clubPrint(Number(m.userData.printSlot), club)
      const r = m.userData.printRect as [number, number, number, number] | undefined
      if (r) { m.map.repeat.set(1 / r[2], 1 / r[3]); m.map.offset.set(-r[0] / r[2], -r[1] / r[3]) }
      m.emissiveMap = m.map; m.emissive.setRGB(1, 1, 1); m.emissiveIntensity = 0.32
      m.color.setRGB(1, 1, 1)
      m.needsUpdate = true
    }
  }
  private printMats: THREE.MeshStandardMaterial[] = []

  setItems(items: PlacedItem[]): void {
    this.itemRoot.clear()
    this.itemMeshes = []
    // the centre niche never sits empty: the club's crest board holds it until a Cup arrives
    const centre = this.slotDefs.get('centre')
    if (centre && this.club && !items.some((i) => i.slotId === 'centre')) {
      const b = crestBoard(this.club.name, { primary: this.club.primary, secondary: this.club.secondary }, this.kit)
      b.position.set(...blenderToThree([centre.pos[0] + 0.14, centre.pos[1], centre.pos[2]]))
      b.rotation.y = centre.yaw
      this.applyProbe(b, centre.probe)
      this.itemRoot.add(b)
    }
    for (const it of items) {
      const sl = this.slotDefs.get(it.slotId)
      if (!sl) continue
      const g = buildItem({ ...it, mount: sl.mount, size: [sl.size[0], sl.size[1], sl.size[2]] }, this.kit, this.lib)
      const holder = new THREE.Group()
      holder.add(g)
      if ((sl.mount === 'stand' || sl.mount === 'flat' || sl.mount === 'lean') && sl.affinity !== 'case') {
        holder.add(contactShadow(Math.min(0.3, sl.size[1] * 0.7), Math.min(0.2, sl.size[0] * 0.9 + 0.04), sl.mount === 'lean' ? 0.35 : 0.5))
      }
      holder.position.set(...blenderToThree(sl.pos))
      holder.rotation.y = sl.yaw
      holder.userData.itemId = it.id
      this.applyProbe(holder, sl.probe)
      // items in a lit niche catch more of it: a stronger reflection of the niche probe on metal (a
      // light per niche would cost every lit pixel of the room)
      if (/^niche_\d\d$/.test(sl.probe)) holder.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
        if (m?.isMeshStandardMaterial && m.metalness > 0.5) m.envMapIntensity = 1.45
      })
      this.itemRoot.add(holder)
      this.itemMeshes.push(holder)
    }
  }

  /**
   * DEV/QA: a turntable line-up of item specs (the P2 contact sheet). Items stand on two rows in the
   * open middle of the room in front of a grey card, turned by `yaw` from facing the camera, lit by
   * the desk's probe; the camera is set to frame them.
   */
  kitLineup(specs: Array<Omit<ItemSpec, 'mount' | 'size'>>, yaw: number): void {
    this.itemRoot.clear()
    this.itemMeshes = []
    for (const c of [...this.dressRoot.children]) if (c.userData.kitCard) this.dressRoot.remove(c)
    const perRow = Math.ceil(specs.length / 2)
    specs.forEach((sp, i) => {
      const row = Math.floor(i / perRow), col = i % perRow
      const g = buildItem({ ...sp, mount: 'stand', size: [0.4, 0.42, 0.5] }, this.kit, this.lib)
      const holder = new THREE.Group()
      holder.add(g, contactShadow(0.3, 0.25, 0.5))
      // seen from the camera (looking +X in Blender) left is +Y: the first item stands at the left
      holder.position.set(...blenderToThree([1.6, 1.9 - col * (3.8 / Math.max(1, perRow - 1)), row === 0 ? 1.0 : 0.35]))
      holder.rotation.y = Math.PI + yaw
      this.applyProbe(holder, 'desk')
      this.itemRoot.add(holder)
    })
    const card = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.6), new THREE.MeshStandardMaterial({ color: 0x55585e, roughness: 0.9 }))
    card.position.set(...blenderToThree([2.3, 0, 0.95]))
    card.rotation.y = -Math.PI / 2
    card.userData.kitCard = true
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.02, 4.4), new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: 0.8 }))
    shelf.position.set(...blenderToThree([1.6, 0, 0.99]))
    shelf.userData.kitCard = true
    const floor2 = shelf.clone(); floor2.position.set(...blenderToThree([1.6, 0, 0.34])); floor2.userData.kitCard = true
    this.dressRoot.add(card, shelf, floor2)
    // a clean sheet: the room's lighting (probe + panorama) without the room in the way
    if (this.room) this.room.visible = false
    if (this.windowView) { this.composer.passes[0]!.enabled = false; (this.composer.passes[1] as RenderPass).clear = true }
    this.scene.background = new THREE.Color(0x1b1c1f)
    this.setCamera({ pos: blenderToThree([-1.55, 0, 0.75]), target: blenderToThree([1.6, 0, 0.66]), fov: 74 })
  }

  /**
   * DEV/QA: mean GPU-inclusive frame time over `n` frames (ms): the frames are submitted back to back
   * and one 1-px read-back at the end waits for the GPU, so the number is the real cost per frame.
   */
  measureFrameMs(n = 120): number {
    const gl = this.renderer.getContext()
    const px = new Uint8Array(4)
    this.frame(0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
    const t0 = performance.now()
    for (let i = 0; i < n; i++) this.frame(i / 60)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
    return (performance.now() - t0) / n
  }

  /**
   * The whiteboard on the door wall (where Phase 1 hung a print): the club's current lines in marker,
   * a heading that tells the time of year (the next game, the playoffs, the summer).
   */
  private board: THREE.Group | null = null
  setWhiteboard(b: { heading: string; forwards: string[][]; defence: string[][]; goalies: string[]; note?: string } | null): void {
    if (this.board) { this.dressRoot.remove(this.board); this.board = null }
    if (!b) return
    const W = 1.2, H = 0.8
    const c = document.createElement('canvas'); c.width = 1536; c.height = 1024
    const g = c.getContext('2d')!
    g.fillStyle = '#f4f5f2'; g.fillRect(0, 0, 1536, 1024)
    // ghosting of old marker, faint
    g.fillStyle = 'rgba(120,130,150,0.06)'
    for (let i = 0; i < 6; i++) g.fillRect(120 + i * 190, 260 + (i % 3) * 170, 260, 26)
    const MK = '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive'
    g.textBaseline = 'alphabetic'
    g.fillStyle = '#b3262d'; g.font = `700 64px ${MK}`; g.fillText(b.heading.slice(0, 34), 70, 110)
    g.strokeStyle = '#b3262d'; g.lineWidth = 5; g.beginPath(); g.moveTo(70, 130); g.quadraticCurveTo(500, 142, 980, 126); g.stroke()
    g.fillStyle = '#1f3d8a'; g.font = `600 46px ${MK}`
    let y = 220
    b.forwards.slice(0, 4).forEach((l, i) => { g.fillText(`${i + 1}.  ${l.join(' – ')}`.slice(0, 44), 80, y); y += 82 })
    y += 20
    g.fillStyle = '#1b1b1b'
    b.defence.slice(0, 3).forEach((l, i) => { g.fillText(`D${i + 1}  ${l.join(' – ')}`.slice(0, 44), 80, y); y += 78 })
    g.fillStyle = '#2b6b3a'; g.font = `600 44px ${MK}`
    g.fillText(`G  ${b.goalies.slice(0, 2).join(' / ')}`.slice(0, 40), 80, Math.min(980, y + 30))
    if (b.note) { g.fillStyle = '#b3262d'; g.font = `600 40px ${MK}`; g.fillText(b.note.slice(0, 28), 1040, 960) }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8
    const grp = new THREE.Group()
    const face = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.22, metalness: 0 }))
    face.rotation.y = Math.PI / 2
    face.position.x = 0.012
    grp.add(face)
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xb9bcc2, roughness: 0.35, metalness: 0.9 })
    for (const [sw, sh, oy, oz] of [[0.02, H + 0.04, 0, W / 2 + 0.01], [0.02, H + 0.04, 0, -W / 2 - 0.01], [W + 0.04, 0.02, H / 2 + 0.01, 0], [W + 0.04, 0.02, -H / 2 - 0.01, 0]] as const) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.022, sh, sw === 0.02 ? 0.02 : sw), frameMat)
      bar.position.set(0.011, oy, oz)
      grp.add(bar)
    }
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.015, W * 0.6), frameMat)
    tray.position.set(0.03, -H / 2 - 0.03, 0)
    grp.add(tray)
    for (const [z, col] of [[0.1, 0x1f3d8a], [0.18, 0xb3262d], [0.26, 0x1b1b1b]] as const) {
      const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 12), new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 }))
      pen.rotation.x = Math.PI / 2; pen.position.set(0.035, -H / 2 - 0.014, z)
      grp.add(pen)
    }
    grp.add(contactShadow(0.1, W, 0.25))
    grp.position.set(...blenderToThree([-3.5 + 0.001, 1.72, 1.62]))
    this.applyProbe(grp, 'whiteboard' in (this.opts.manifest.probes ?? {}) ? 'whiteboard' : 'wall_w')
    this.board = grp
    this.dressRoot.add(grp)
  }

  /** Day one: moving boxes on the floor (0–3). */
  setBoxes(n: number): void {
    for (const c of [...this.dressRoot.children]) if (c.userData.box) this.dressRoot.remove(c)
    const floors = [...this.slotDefs.values()].filter((s) => s.affinity === 'floor').slice(0, n)
    const labels = ['OFFICE', 'BOOKS', 'FRAMES']
    floors.forEach((sl, i) => {
      const b = cardboardBox(this.kit, sl.size[1], sl.size[0], sl.size[2], labels[i] ?? 'OFFICE')
      b.add(contactShadow(sl.size[1] * 1.25, sl.size[0] * 1.25, 0.6))
      b.position.set(...blenderToThree(sl.pos))
      b.rotation.y = sl.yaw
      b.userData.box = true
      this.applyProbe(b, sl.probe)
      this.dressRoot.add(b)
    })
  }

  /** Dynasty: the centre niche gets a glass case. */
  setDynasty(on: boolean): void {
    for (const c of [...this.dressRoot.children]) if (c.userData.dynasty) this.dressRoot.remove(c)
    const sl = this.slotDefs.get('centre')
    if (!on || !sl) return
    const g = new THREE.Group()
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.42), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.1, depthWrite: false, ior: 1.5 }))
    glass.position.y = 0.27
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.02, 0.46), this.kit.plinth)
    base.position.y = 0.01
    g.add(glass, base)
    g.position.set(...blenderToThree(sl.pos))
    g.userData.dynasty = true
    this.applyProbe(g, sl.probe)
    this.dressRoot.add(g)
  }

  /** An engraved brass plate fixed flush to the shelf lip under each FILLED niche (niche id 'rk' →
   *  text). Nothing for an empty niche: a plaque only ever sits under an item. Placed from the niche's
   *  light probe (build_office.py: probe = [NX - 0.02, cy, z0 + 0.2]; the unit's front face UX0 =
   *  probe.x - 0.16; the shelf lip runs from z0 - 0.04 to z0). */
  setNameplates(map: Record<string, string>): void {
    this.plateOverlays.clear()
    const probes = this.opts.manifest.probes ?? {}
    for (const [niche, text] of Object.entries(map)) {
      const p = probes[`niche_${niche}`]
      if (!p) continue
      const W = 0.2, H = 0.024
      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(0.002, H, W),
        [this.kit.brass, this.kit.brass, this.kit.brass, this.kit.brass, this.kit.brass,
          new THREE.MeshStandardMaterial({ map: flipped(engravedPlate(text, W / H)), roughness: 0.3, metalness: 0.8 })],
      )
      // the box's -Z face (index 5) carries the engraving; turned to face the room (-X in Blender)
      plate.rotation.y = Math.PI / 2
      plate.position.set(...blenderToThree([p[0] - 0.16 - 0.001, p[1], p[2] - 0.2 - 0.02]))
      this.applyProbe(plate, `niche_${niche}`)
      this.plateOverlays.add(plate)
    }
  }

  /** The live monitor: a cheap render of the dashboard headline. */
  setMonitor(lines: { title: string; sub: string; next: string; cont: string; record: string }): void {
    if (!this.screenMat) return
    const c = document.createElement('canvas')
    c.width = 1600; c.height = 900
    const g = c.getContext('2d')!
    const F = 'Inter, "Segoe UI", sans-serif'
    g.fillStyle = '#0b0d11'; g.fillRect(0, 0, 1600, 900)
    g.fillStyle = '#14171e'; g.fillRect(0, 0, 220, 900); g.fillRect(220, 0, 1380, 72)
    g.fillStyle = '#e8eaf0'; g.font = `600 30px ${F}`; g.fillText(lines.sub.slice(0, 48), 250, 46)
    g.fillStyle = '#8b5cf6'; g.fillRect(1250, 14, 330, 46)
    g.fillStyle = '#fff'; g.font = `700 26px ${F}`; g.fillText(lines.cont.slice(0, 22), 1270, 46)
    const nav = ['Home', 'Inbox', 'Roster', 'Tactics', 'Schedule', 'Scouting', 'Transfers', 'Finances']
    nav.forEach((s, i) => { g.fillStyle = i === 0 ? '#e8eaf0' : '#828c9e'; g.font = `26px ${F}`; g.fillText(s, 40, 140 + i * 56) })
    g.fillStyle = '#1d212b'; g.fillRect(250, 100, 1320, 300); g.fillRect(250, 430, 640, 440); g.fillRect(920, 430, 650, 440)
    g.fillStyle = '#e8eaf0'; g.font = `800 64px ${F}`; g.fillText(lines.title.slice(0, 34), 290, 210)
    g.fillStyle = '#828c9e'; g.font = `34px ${F}`; g.fillText(lines.record.slice(0, 60), 290, 280)
    g.fillStyle = '#828c9e'; g.font = `600 26px ${F}`; g.fillText('NEXT GAME', 950, 480)
    g.fillStyle = '#e8eaf0'; g.font = `700 40px ${F}`; g.fillText(lines.next.slice(0, 26), 950, 545)
    g.fillStyle = '#828c9e'; g.font = `600 26px ${F}`; g.fillText('INBOX', 280, 480)
    for (let i = 0; i < 5; i++) { g.fillStyle = '#262c38'; g.fillRect(280, 510 + i * 66, 580, 50) }
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.flipY = false
    this.screenMat.emissiveMap = t
    this.screenMat.needsUpdate = true
  }

  /** The handset's display: who is calling, or the quiet-line state. */
  setPhoneDisplay(top: string, bottom: string): void {
    if (!this.phoneScreenMat) return
    const c = document.createElement('canvas')
    c.width = 480; c.height = 240
    const g = c.getContext('2d')!
    g.fillStyle = '#080c12'; g.fillRect(0, 0, 480, 240)
    g.fillStyle = this.ringing ? '#f5aa3c' : '#ebf0fa'; g.font = '700 40px "Segoe UI", sans-serif'; g.fillText(top.slice(0, 20), 24, 70)
    g.fillStyle = '#aab4c8'; g.font = '30px "Segoe UI", sans-serif'; g.fillText(bottom.slice(0, 26), 24, 140)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.flipY = false
    this.phoneScreenMat.emissiveMap = t
    this.phoneScreenMat.needsUpdate = true
  }

  /** Someone is waiting in the meeting room: the frosted sidelight glows. */
  setDoorGlow(on: boolean): void { this.doorGlow = on }

  /** The arena: lit and full on a game day (1), house lights down on an off day (< 1). */
  setWindowLevel(level: number): void { this.windowLevel = level; this.applyWindow() }

  private applyWindow(): void {
    const off = this.windowLevel < 0.99
    const k = this.look.window * this.windowLevel
    for (const w of this.windowMats) w.color.setRGB(k * (off ? 0.86 : 1), k * (off ? 0.9 : 1), k)
    this.windowView?.setBrightness(this.look.window)
    this.windowView?.setState({ level: this.windowLevel })
  }

  /** Is the window showing the real arena (rather than the baked matte)? */
  hasArenaWindow(): boolean { return this.windowView !== null }

  /** The GM's titles and retired numbers in the arena's rafters (arena art only). */
  setRafterBanners(b: RafterBanner[]): void { this.windowView?.setBanners(b) }

  /** The club's colours in the arena (seats, ribbon, banners). */
  setArenaColors(c: { home: number; away: number }): void { this.windowView?.setColors(c) }

  /** For QA: where an arena point (feet) lands on screen (CSS px), and whether it is in front of the camera. */
  arenaPointOnScreen(p: Vec3): { x: number; y: number; inFront: boolean } | null {
    if (!this.windowView) return null
    this.windowView.sync(this.camera)
    const v = new THREE.Vector3(...p).project(this.windowView.camera)
    const r = this.renderer.domElement.getBoundingClientRect()
    return { x: ((v.x + 1) / 2) * r.width, y: ((1 - v.y) / 2) * r.height, inFront: v.z < 1 }
  }

  /** Playoffs: the room goes a touch warmer. */
  setWarmth(warm: boolean): void {
    this.windowView?.setState({ playoffs: warm })
    if (this.vignette) (this.vignette.uniforms.tint!.value as THREE.Vector3).set(warm ? 1.05 : 1, 1, warm ? 0.92 : 1)
  }

  /** Advance glides and draw one frame. */
  frame(now = performance.now() / 1000): void {
    const g = this.glide
    if (g) {
      const t = (now - g.t0) / g.dur
      // the head comes back to centre over the first half of the glide
      const k = Math.max(0, 1 - Math.min(1, t * 2))
      const ease = k * k * (3 - 2 * k)
      this.head = { yaw: g.head0.yaw * ease, pitch: g.head0.pitch * ease, zoom: 1 + (g.head0.zoom - 1) * ease }
      if (t >= 1) {
        this.current = g.to
        this.shotName = g.name
        this.glide = null
        this.applyShot(g.to)
        g.done()
      } else {
        this.applyShot(glideAt(g.from, g.to, t))
      }
    }
    for (const sm of this.sidelightMats) {
      const base = Number(sm.userData.baseEmissive ?? 1)
      sm.emissiveIntensity = this.doorGlow ? base * (2.6 + 0.6 * Math.sin(now * 2.2)) : base
    }
    for (const led of this.phoneLed) {
      const on = !this.ringing || Math.floor(now / 0.6) % 2 === 0
      led.emissiveIntensity = on ? Number(led.userData.baseEmissive ?? 1) : 0.04
    }
    if (this.dof) {
      const close = !this.glide && (this.shotName === 'phone' || this.shotName === 'computer')
      this.dof.enabled = close
      if (close) {
        const s = this.shots[this.shotName]
        const dx = s.target[0] - s.pos[0], dy = s.target[1] - s.pos[1], dz = s.target[2] - s.pos[2]
        ;(this.dof.uniforms as Record<string, { value: number }>)['focus']!.value = Math.hypot(dx, dy, dz)
      }
    }
    if (this.windowView) {
      this.camera.updateMatrixWorld()
      this.windowView.sync(this.camera)
      this.windowView.update(now)
    }
    this.composer.render()
  }

  resize(width: number, height: number): void {
    this.opts.width = width; this.opts.height = height
    this.renderer.setSize(width, height)
    this.composer.setSize(width, height)
    this.camera.aspect = width / height
    this.applyShot(this.current)
  }

  dispose(): void {
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      m.geometry?.dispose()
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        const sm = mat as THREE.MeshStandardMaterial
        sm.map?.dispose(); sm.lightMap?.dispose(); sm.emissiveMap?.dispose(); sm.normalMap?.dispose(); sm.roughnessMap?.dispose(); sm.metalnessMap?.dispose()
        mat.dispose()
      }
    })
    for (const t of this.probeEnv.values()) t.dispose()
    this.windowView?.dispose()
    ;(this.scene.environment as THREE.Texture | null)?.dispose()
    this.composer?.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}

/** A faint, uneven roughness for the pane: a clean window still has a few soft hand marks. */
function glassSmudgeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = 'rgb(10,10,10)'
  g.fillRect(0, 0, 256, 256)
  let seed = 7
  const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  for (let i = 0; i < 40; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 6 + rnd() * 26
    const grd = g.createRadialGradient(x, y, 0, x, y, r)
    grd.addColorStop(0, `rgba(70,70,70,${0.25 + rnd() * 0.3})`)
    grd.addColorStop(1, 'rgba(70,70,70,0)')
    g.fillStyle = grd
    g.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(3, 1.5)
  return t
}

/** A render pass drawn with global clipping planes (the arena: nothing on the room's side of the glass). */
class ClippedRenderPass extends RenderPass {
  constructor(scene: THREE.Scene, camera: THREE.Camera, private planes: THREE.Plane[]) { super(scene, camera) }
  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, deltaTime: number, maskActive: boolean): void {
    const prev = renderer.clippingPlanes
    renderer.clippingPlanes = this.planes
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive)
    renderer.clippingPlanes = prev
  }
}

/** A canvas made for glTF UVs, used on a three.js primitive (whose UVs follow the canvas the usual way). */
function flipped(t: THREE.CanvasTexture): THREE.CanvasTexture { t.flipY = true; t.needsUpdate = true; return t }

/**
 * What makes a pane of glass read in a still: a faint diagonal sheen (two soft streaks of the room's
 * light) and bright hairlines along its edges where the light catches the glass's thickness.
 */
let sheenTex: THREE.CanvasTexture | null = null
function glassCues(glass: THREE.Mesh, variant = 0): THREE.Object3D[] {
  glass.geometry.computeBoundingBox()
  const b = glass.geometry.boundingBox!
  const size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3())
  // the pane is thin along one axis; find it and the two others (width, height)
  const dims = [size.x, size.y, size.z]
  const thin = dims.indexOf(Math.min(...dims))
  // the plane's own width/height once turned into the pane (see place())
  const w = thin === 0 ? size.z : size.x
  const h = thin === 2 ? size.y : thin === 1 ? size.z : size.y
  sheenTex ??= (() => {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256
    const g = cv.getContext('2d')!
    g.clearRect(0, 0, 512, 256)
    for (const [x0, wd, a] of [[130, 80, 0.012]] as const) {
      const grd = g.createLinearGradient(x0, 0, x0 + wd, 0)
      grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.5, `rgba(255,248,236,${a})`); grd.addColorStop(1, 'rgba(255,255,255,0)')
      g.save(); g.transform(1, 0, -0.6, 1, 0, 0); g.fillStyle = grd; g.fillRect(x0 - 40, 0, wd + 200, 256); g.restore()
    }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace
    return t
  })()
  const out: THREE.Object3D[] = []
  // each pane catches the light a little differently (the streaks shift from bay to bay)
  const tex = sheenTex.clone(); tex.offset.x = variant * 0.27; tex.wrapS = THREE.RepeatWrapping; tex.needsUpdate = true
  const sheen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xfff1dc, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false })
  const place = (o: THREE.Object3D): void => {
    // orient a plane (XY) into the pane's (ia, ib) axes, just proud of its front (+thin)
    if (thin === 0) o.rotation.y = Math.PI / 2
    else if (thin === 1) o.rotation.x = -Math.PI / 2
    o.position.copy(c)
    o.position.setComponent(thin, c.getComponent(thin) + size.getComponent(thin) / 2 + 0.0006)
  }
  place(sheen)
  out.push(sheen)
  for (const [ew, eh, ox, oy] of [[w, 0.0018, 0, h / 2 - 0.001], [w, 0.0018, 0, -h / 2 + 0.001], [0.0018, h, w / 2 - 0.001, 0], [0.0018, h, -w / 2 + 0.001, 0]] as const) {
    const e = new THREE.Mesh(new THREE.PlaneGeometry(ew, eh), edgeMat)
    const holder = new THREE.Group()
    holder.add(e)
    e.position.set(ox, oy, 0)
    place(holder)
    out.push(holder)
  }
  return out
}

/** GTAO at half resolution (its blend still writes the full-size frame): a quarter of the cost. */
class HalfResGTAOPass extends GTAOPass {
  constructor(scene: THREE.Scene, camera: THREE.Camera, width: number, height: number) { super(scene, camera, Math.max(1, width >> 1), Math.max(1, height >> 1)) }
  override setSize(width: number, height: number): void { super.setSize(Math.max(1, width >> 1), Math.max(1, height >> 1)) }
}
