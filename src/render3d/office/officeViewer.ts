// The Office — real-time viewer for the baked GM-office GLB.
//
// The GLB is built and Cycles-baked in Blender (scripts/blender/office). Static surfaces are grouped
// into LM_* meshes with a second UV set for their lightmap. Round 5 art is baked twice, by day and in the
// evening: the lightmaps, the room panorama and the light probes of one state are files beside the GLB and only
// the state the room opens in is read. Older art carries one lightmap in the emissive slot; both are supported.
// Indirect light comes from the bake, specular from the panorama (PMREM), the sun from one light with a still shadow.
//
// Two windows: the club's arena to the north (officeWindow.ts) and its city to the south (officeCity.ts).
// Camera: fixed composed first-person shots with smooth glides between them; no avatar, no walking.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { cardMaterial } from '../people'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js'
import { blenderToThree, glideAt, glideDuration, shotToThree, verticalFov, type OfficeShot, type OfficeShotName, type Vec3 } from './officeGlide'
import { buildItem, cardboardBox, clearGlass, clubPrint, contactShadow, crestBoard, engravedPlate, itemLibrary, makeKit, type ItemLibrary, type ItemSpec, type Kit } from './officeItems'
import { BATCHED_LAYER, FLAT_LAYER, batchStill } from './officeBatch'
import { GLASS_CLIP, OfficeWindowArena } from './officeWindow'
import { builtOrGone } from '../opening'
import { OfficeCity } from './officeCity'
import type { OfficeLight, OfficeMood } from './officeMood'
import { accentOf, crestRugTexture, crestTexture, deep, monitorTexture, paperTexture, sweaterTexture, tvTexture, whiteboardTexture, type Crest, type MonitorText, type TvBoard, type WhiteBoardText } from './officeBoards'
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
  /** Round 5: the light states of the bake and each lightmap group's scale in them. */
  states?: Partial<Record<OfficeLight, { scale: Record<string, number> }>>
}

/** The files of one light state (round 5 art). */
export interface OfficeLightFiles { lm: Record<string, string>; envUrl: string; probeUrls: Record<string, string> }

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
  /** the room panorama of art baked before the light states (round 5 art: `lightFiles`) */
  envUrl?: string
  /** round 5 art: the files of a light state, read when it is needed */
  lightFiles?: (light: OfficeLight) => Promise<OfficeLightFiles>
  /** the light the room opens in */
  light?: OfficeLight
  /** the club's city, for the street window */
  city?: string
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
  windowArena?: { colors: { home: number; away: number }; art: ArenaArt | null; level?: number }
  /** Waited on between the steps of opening the room. Made ahead of time, it takes its turns when the game is idle; absent = no waiting. */
  pace?: () => Promise<void>
  /** True once somebody stands at the door: the pictures not unpacked yet come as their small copies, and settle() brings the full ones. */
  hurry?: () => boolean
  firstLook?: { room?: Array<Uint8Array | null>; items?: Array<Uint8Array | null> }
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

/** A pane shows the room's reflection, not a hot dot for every small lamp in it. */
function noLampGlints(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', 'reflectedLight.directSpecular = vec3( 0.0 );\n#ifdef USE_CLEARCOAT\n  clearcoatSpecularDirect = vec3( 0.0 );\n#endif\n#include <lights_fragment_maps>') }
  mat.customProgramCacheKey = () => 'office-pane'
  return mat
}

/**
 * Furniture that is not lightmapped is lit by a panorama. The room's own was shot from the middle at eye height, so the
 * sofa wore the light of the rink window; each piece now takes the probe nearest to it (round 5 art).
 */
const PROP_PROBE: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(sofa_02|dark_wood|wine_bottles|brass_goblets|potted_plant_02)/, 'table'],
  [/^(potted_plant_04\.001|book_encyclopedia_set_01_(cover|paper)\.001)/, 'wall_s'],
  [/^potted_plant_01/, 'floor_n'],
  [/^potted_plant_04$/, 'credenza'],
  [/^(office_notepads|keys|phone_keys|mug_ceramic|desk_lamp)/, 'desk'],
]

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
  private lmMats: { mat: THREE.MeshStandardMaterial; scale: number; group?: string }[] = []
  /** how long each part of opening the room took (ms), for the capture script */
  readonly timings: Record<string, number> = {}
  private lightNow: OfficeLight = 'day'
  private lmBoost = 1
  private sun: THREE.DirectionalLight | null = null
  private city: OfficeCity | null = null
  private propMats: Array<{ mat: THREE.MeshStandardMaterial; probe: string }> = []
  /** the cloth on the puck case's steps: the club's own dark */
  private caseCloth: THREE.MeshStandardMaterial[] = []
  private reflectMat: THREE.MeshStandardMaterial | null = null
  private streetGlass: THREE.Mesh[] = []
  private streetMat: THREE.MeshStandardMaterial | null = null
  private tvMat: THREE.MeshStandardMaterial | null = null
  private tints: Array<{ mat: THREE.MeshStandardMaterial; what: 'wall' | 'niche' | 'velvet' | 'rug' | 'crest' }> = []
  private summerMeshes: THREE.Object3D[] = []
  private decor = new Map<string, THREE.Object3D>()
  private crest: Crest = null
  private cursor = new THREE.PointLight(0xffd9a0, 0, 1.6, 2)
  private cursorWant = 0
  private visitor: THREE.Mesh | null = null
  private roomPass: RenderPass | null = null
  private arenaPass: ClippedRenderPass | null = null
  private arrive: { t0: number; dur: number } | null = null
  /** No swaying, no drifting snow, no pulsing glow. */
  still = false
  private sway = { x: 0, y: 0, wantX: 0, wantY: 0 }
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
  /** what stands still, merged (officeBatch.ts); made again after the room is dressed */
  private batches = new THREE.Group()
  private batchDue = false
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
    this.windowLevel = opts.windowArena?.level ?? 1
    this.renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false, powerPreference: 'high-performance' })
    this.renderer.debug.checkShaderErrors = false // asking the driver for its error log stops the window until the program is built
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
    this.camera.layers.enable(FLAT_LAYER)
    this.applyShot(this.current)
  }

  static async create(host: HTMLElement, opts: OfficeViewerOptions): Promise<OfficeViewer> {
    const v = new OfficeViewer(host, opts)
    try { await v.load() } catch (e) { v.dispose(); throw e }
    v.buildHotspots()
    return v
  }

  private async load(): Promise<void> {
    const t0 = performance.now()
    const states = this.opts.manifest.states
    this.lightNow = this.opts.light && states?.[this.opts.light] ? this.opts.light : 'day'
    // the models, the lightmaps and the panoramas are unpacked side by side, and the bowl is built while they are
    const light = states && this.opts.lightFiles ? this.opts.lightFiles(this.lightNow).then((f) => this.decodeLight(f)) : null
    light?.catch(() => undefined)
    const models = Promise.all([
      this.roomLoader('room').loadAsync(this.opts.glbUrl),
      this.opts.itemsUrl ? this.roomLoader('items').loadAsync(this.opts.itemsUrl).catch(() => null) : Promise.resolve(null),
    ])
    models.catch(() => undefined)
    await this.pace()
    const tw = performance.now()
    // (the seats first and the people a step later: together they stopped the page for half a second)
    const level = this.windowLevel
    this.windowLevel = Math.min(level, 0.55)
    if (this.opts.windowArena) this.buildWindow(this.opts.windowArena)
    this.timings.arena = performance.now() - tw
    this.buildPost()
    const post = this.compilePost(), fans = this.opts.windowArena?.art?.people?.people.length
    if (fans) this.cardPaint = cardMaterial(fans)
    const cards = this.cardPaint ? this.compileSeen(NOTHING, this.camera, [], [new THREE.Mesh(new THREE.BufferGeometry(), this.cardPaint)]) : null
    if (this.windowView) {
      await this.pace()
      await cards
      await this.drained()
      this.windowLevel = level
      this.windowView.setState({ level }) // (a full house walks in)
      await this.pace()
      this.windowView.sync(this.camera)
      this.arenaReady = this.compileSeen(this.windowView.scene, this.windowView.camera, [GLASS_CLIP])
      this.arenaReady.catch(() => undefined)
    }
    this.windowLevel = level
    await post
    await this.drained()
    this.dryRun()
    const [gltf, items] = await models
    this.timings.models = performance.now() - t0
    await this.pace()
    if (items) this.lib = itemLibrary(items.scene)
    this.scene.background = new THREE.Color(0x050506)
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      const scale = Number(mesh.userData.lm_scale ?? mesh.parent?.userData.lm_scale ?? 0)
      const group = (mesh.userData.lm_group ?? mesh.parent?.userData.lm_group) as string | undefined
      if (/^(wine_bottles|brass_goblet)/.test(mesh.name) || /^(wine_bottles|brass_goblet)/.test(mesh.parent?.name ?? '')) { mesh.visible = false; this.summerMeshes.push(mesh) }
      if (mats.some((m0) => (m0.name || '').startsWith('glass_street'))) this.streetGlass.push(mesh)
      if (mats.some((m0) => (m0.name || '').startsWith('ext_matte'))) mesh.visible = false
      const solid = !mats.some((m0) => m0.transparent || /^(glass|ext_matte|arena_matte|downlight|led_|tv_screen|screen)/.test(m0.name || ''))
      mesh.castShadow = solid; mesh.receiveShadow = !!group || solid
      if (mats.some((m0) => (m0.name || '').startsWith('arena_matte'))) this.matteMeshes.push(mesh)
      if (mats.some((m0) => (m0.name || '').startsWith('glass_window'))) this.glassMeshes.push(mesh)
      const out = mats.map((m0) => this.adaptMaterial(m0 as THREE.MeshStandardMaterial, scale, group))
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
    if (this.windowView) this.glazeWindow()
    if (states) this.buildStreet(this.opts.city ?? '')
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
    const tl = performance.now()
    if (light) await this.applyLight(await light)
    else {
      if (this.opts.envUrl) await this.readEnv(this.opts.envUrl)
      await this.readProbes(this.opts.probeUrls ?? {})
    }
    this.timings.light = performance.now() - tl
    this.scene.add(this.itemRoot, this.dressRoot, this.plateOverlays, this.batches)
    this.batchDue = true
    this.buildCase()
    this.buildPracticals()
    this.cursor.position.set(0, 1, 0)
    this.scene.add(this.cursor)
    this.setLook({})
  }

  private async readEnv(url: string): Promise<void> {
    this.setEnv(await new HDRLoader().loadAsync(url), new THREE.PMREMGenerator(this.renderer))
  }
  private setEnv(hdr: THREE.DataTexture, pmrem: THREE.PMREMGenerator): void {
    hdr.mapping = THREE.EquirectangularReflectionMapping
    ;(this.scene.environment as THREE.Texture | null)?.dispose()
    this.scene.environment = pmrem.fromEquirectangular(hdr).texture
    hdr.dispose(); pmrem.dispose()
  }

  /** The per-slot light probes: a small equirect of the baked room from where each item will stand. */
  private async readProbes(urls: Record<string, string>): Promise<void> { await this.setProbes(await this.decodeProbes(urls)) }
  private decodeProbes(urls: Record<string, string>): Promise<Array<readonly [string, THREE.DataTexture] | null>> {
    const loader = new HDRLoader()
    return Promise.all(Object.entries(urls).map(async ([id, url]) => {
      try { return [id, await loader.loadAsync(url)] as const } catch { return null } // a missing probe falls back to the room panorama
    }))
  }
  private async setProbes(read: Array<readonly [string, THREE.DataTexture] | null>): Promise<void> {
    if (!read.length) return
    const pm = new THREE.PMREMGenerator(this.renderer)
    const old = [...this.probeEnv.values()]
    this.probeEnv.clear()
    for (const r of read) {
      if (!r) continue
      await this.pace()
      r[1].mapping = THREE.EquirectangularReflectionMapping
      this.probeEnv.set(r[0], pm.fromEquirectangular(r[1]).texture)
      r[1].dispose()
    }
    pm.dispose()
    // whatever already stands in the room moves to the new light
    for (const root of [this.itemRoot, this.dressRoot, this.plateOverlays]) root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
      if (m) for (const mat of Array.isArray(m) ? m : [m]) {
        const env = this.probeEnv.get(mat.userData.probeId as string)
        if (env) (mat as THREE.MeshStandardMaterial).envMap = env
      }
    })
    for (const t of old) t.dispose()
    this.batchDue = true
  }

  private async decodeLight(f: OfficeLightFiles): Promise<DecodedLight> {
    const loader = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    const [maps, env, probes] = await Promise.all([
      Promise.all(Object.entries(f.lm).map(async ([g, url]) => {
        const t = new THREE.Texture(await loader.loadAsync(url))
        t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.channel = 1; t.needsUpdate = true
        return [g, t] as const
      })),
      new HDRLoader().loadAsync(f.envUrl),
      this.decodeProbes(f.probeUrls),
    ])
    return { maps, env, probes }
  }

  private async applyLight({ maps, env: panorama, probes }: DecodedLight): Promise<void> {
    await this.pace()
    this.setEnv(panorama, new THREE.PMREMGenerator(this.renderer))
    await this.setProbes(probes)
    const scale = this.opts.manifest.states?.[this.lightNow]?.scale ?? {}
    const old = new Set<THREE.Texture>()
    for (const e of this.lmMats) {
      const m = maps.find(([g]) => g === e.group)
      if (!m) continue
      if (e.mat.lightMap) old.add(e.mat.lightMap)
      e.mat.lightMap = m[1]; e.scale = scale[m[0]] ?? 1
      e.mat.needsUpdate = true
    }
    for (const t of old) t.dispose()
    // three only heeds a material's own strength of reflection when it is given its own map: the damping of rough walls
    // and of the panes was written long ago and never did anything
    const env = this.scene.environment
    for (const e of this.lmMats) e.mat.envMap = env
    for (const m of [this.reflectMat, this.streetMat]) if (m) { m.envMap = env; m.needsUpdate = true }
    for (const m of [this.screenMat, this.tvMat]) if (m) { m.envMap = env; m.envMapIntensity = 0.1; m.needsUpdate = true } // a matt panel, read by day too
    for (const p of this.propMats) { const t = this.probeEnv.get(p.probe); if (t) { p.mat.envMap = t; p.mat.needsUpdate = true } }
    this.setLook({})
  }

  /** The day in the room: its light (read from disk when it changes), the sun, the street's sky, how it is dressed. */
  async setMood(m: OfficeMood): Promise<void> {
    if (m.light !== this.lightNow && this.opts.manifest.states?.[m.light] && this.opts.lightFiles) {
      this.lightNow = m.light
      await this.applyLight(await this.decodeLight(await this.opts.lightFiles(m.light)))
    }
    this.city?.setMood(m)
    const sunny = m.sun > 0 && !!this.sun
    if (this.sun) { this.sun.visible = sunny; this.renderer.shadowMap.needsUpdate = true }
    // sun on the floor warms the whole room; rain and a losing run take some light out of it
    this.lmBoost = sunny ? 1.12 : m.tone === 'skid' ? 0.72 : m.light === 'day' && m.sky !== 'clear' ? 0.86 : 1
    if (this.vignette) (this.vignette.uniforms.tint!.value as THREE.Vector3).set(...(m.tone === 'skid' ? [0.95, 0.99, 1.05] : sunny ? [1.03, 1, 0.96] : [1, 1, 1]) as [number, number, number])
    // the panorama holds the bright street window: by day the rink glass wore it as a white sheet over the whole view
    if (this.reflectMat && this.dressed) this.reflectMat.envMapIntensity = m.light === 'day' ? 0.05 : 0.4
    // against a bright street the polish on the table and the sofa went white: by day they give back less of it
    for (const p of this.propMats) { p.mat.envMapIntensity = (m.light === 'day' ? 0.5 : 1.35) * (p.mat.name.startsWith('dark_wood') ? 0.45 : 1) }
    for (const o of this.summerMeshes) o.visible = m.tone === 'cupSummer'
    this.setLook({})
  }

  /** The street window: the city, the glass, and the sun that comes through it. */
  private buildStreet(city: string): void {
    if (!this.streetGlass.length) return
    this.city = new OfficeCity(city)
    this.scene.add(this.city.group)
    for (const g of this.streetGlass) { g.castShadow = false; g.renderOrder = 10 }
    const sun = new THREE.DirectionalLight(0xffdcae, 2.7)
    // it stands south-east of the building, over the roofs across the street
    sun.position.set(2.8, 5, 6.4); sun.target.position.set(0, 1, 0)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -5.2, right: 5.2, top: 4.2, bottom: -4.2, near: 0.5, far: 18 })
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.015; sun.shadow.radius = 3
    sun.visible = false
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false // nothing in the room moves: drawn once when it is dressed
    this.sun = sun
    this.scene.add(sun, sun.target)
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
      bay.traverse((o) => { const c = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (c && /velvet|navy/.test(c.name)) this.caseCloth.push(c) })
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
    this.windowView.setState({ level: Math.min(this.windowLevel, 0.55) })
    this.windowView.setBrightness(this.look.window)
  }

  /** The room's side of the glass: the painted view goes, the panes come. */
  private glazeWindow(): void {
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
    this.reflectMat = noLampGlints(reflect)
  }

  private adaptMaterial(m: THREE.MeshStandardMaterial, lmScale: number, group?: string): THREE.Material {
    const name = m.name || ''
    if (name.startsWith('tv_screen')) { this.tvMat = m; return m }
    if (name.startsWith('glass_street')) {
      return this.streetMat = noLampGlints(new THREE.MeshStandardMaterial({ name, color: 0x0a0c0c, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.1, depthWrite: false, envMapIntensity: 0.25 }))
    }
    // see-through glass of the physical kind makes three draw the whole room once more, for four bottles on a table
    const glassy = m as THREE.MeshPhysicalMaterial
    if (glassy.transmission > 0) { glassy.transmission = 0; glassy.transparent = true; glassy.opacity = Math.min(glassy.opacity, 0.62); glassy.roughness = Math.min(glassy.roughness, 0.12); glassy.depthWrite = false }
    const near = this.opts.manifest.states ? PROP_PROBE.find(([re]) => re.test(name)) : undefined
    if (near) { this.propMats.push({ mat: m, probe: near[1] }); if (/^(sofa_02|dark_wood)/.test(name)) noLampGlints(m) }
    const tint = /^(wall_accent|niche_back|drape_velvet|rug|crest_rug)\b/.exec(name)?.[1]
    if (tint && group) this.tints.push({ mat: m, what: tint === 'wall_accent' ? 'wall' : tint === 'niche_back' ? 'niche' : tint === 'drape_velvet' ? 'velvet' : tint === 'rug' ? 'rug' : 'crest' })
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
    if (group ? !!this.opts.manifest.states : lmScale > 0 && m.emissiveMap) {
      if (!this.opts.manifest.states) {
        const lm = m.emissiveMap!
        lm.channel = 1
        m.lightMap = lm
        m.emissiveMap = null
      }
      if (!m.userData.keepEmissive) { m.emissive.setRGB(0, 0, 0); m.emissiveIntensity = 0 }
      lightmapShading(m)
      // The panorama sees the bright window from mid-room; a rough wall or a niche back would
      // otherwise wear that as a grey sheen. Keep sharp reflections (desk top, lacquer), damp the rest.
      if (m.metalness < 0.5) m.envMapIntensity = 1 - 0.8 * THREE.MathUtils.smoothstep(m.roughness, 0.35, 0.85)
      this.lmMats.push({ mat: m, scale: lmScale, ...(group ? { group } : {}) })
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
      this.composer.addPass(this.arenaPass = new ClippedRenderPass(this.windowView.scene, this.windowView.camera, [GLASS_CLIP]))
      const room = new RenderPass(this.scene, this.camera)
      room.clear = false
      room.clearDepth = true
      this.composer.addPass(this.roomPass = room)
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
    for (const { mat, scale } of this.lmMats) mat.lightMapIntensity = scale * Math.PI * this.look.bake * this.lmBoost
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
    const yaw = this.head.yaw + this.sway.x, pitch = this.head.pitch + this.sway.y
    if (yaw !== 0) this.camera.rotateOnWorldAxis(WORLD_UP, yaw)
    if (pitch !== 0) this.camera.rotateX(pitch)
  }

  /** Turn the head from the current shot (drag to look around); clamped so the room stays composed. */
  lookBy(dYaw: number, dPitch: number): void {
    if (this.glide) return
    this.head.yaw = Math.max(-HEAD_YAW_MAX, Math.min(HEAD_YAW_MAX, this.head.yaw + dYaw))
    this.head.pitch = Math.max(-HEAD_PITCH_MAX, Math.min(HEAD_PITCH_MAX, this.head.pitch + dPitch))
    this.applyShot(this.current)
  }

  /** The eye follows the pointer a little (−1…1 across the window): the room has depth before you move. */
  setPointer(nx: number, ny: number): void {
    this.sway.wantX = this.still ? 0 : -nx * 0.032
    this.sway.wantY = this.still ? 0 : -ny * 0.018
  }

  /** Is there such a view in this art build? */
  hasShot(name: OfficeShotName): boolean { return !!this.shots[name] }

  /** Where a point of the room (Blender metres) lands on the canvas, and whether it is in the picture. */
  project(p: Vec3): { x: number; y: number; visible: boolean } {
    const v = new THREE.Vector3(...blenderToThree(p)).project(this.camera)
    const w = this.opts.width, h = this.opts.height
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, visible: v.z < 1 && Math.abs(v.x) < 0.98 && Math.abs(v.y) < 0.96 }
  }

  /** A warm light eases onto what the pointer (or the keyboard) is on; null lets it go. */
  setCursor(p: Vec3 | null): void {
    if (p) { this.cursor.position.set(...blenderToThree(p)); this.cursorWant = this.lightNow === 'day' ? 2.4 : 1.6 } else this.cursorWant = 0
  }

  /** The lights come up (opening the room). */
  arriveNow(now = performance.now() / 1000): void { this.arrive = this.still ? null : { t0: now, dur: 0.9 } }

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
    const ray = new THREE.Raycaster(); ray.layers.enable(BATCHED_LAYER); ray.layers.enable(FLAT_LAYER)
    ray.setFromCamera(ndc, this.camera)
    const hit = ray.intersectObjects(this.hotspotMeshes, false)[0]
    return (hit?.object.userData.hotspot as OfficeShotName | undefined) ?? null
  }

  /** Which collectible is under the pointer, by item id. */
  pickItem(x: number, y: number): string | null {
    const r = this.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1)
    const ray = new THREE.Raycaster(); ray.layers.enable(BATCHED_LAYER); ray.layers.enable(FLAT_LAYER)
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
    const ray = new THREE.Raycaster(); ray.layers.enable(BATCHED_LAYER); ray.layers.enable(FLAT_LAYER)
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
        return (h.object as THREE.Mesh).isMesh && h.object.name !== 'office-batch' && h.object.visible && mats.some((x) => x.visible && !x.transparent)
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
        if (sm.isMeshStandardMaterial) { sm.envMap = env; sm.userData.probeId = probeId; sm.needsUpdate = true }
      }
    })
  }

  /** Put the career's collectibles on the wall, shelves and desk (replaces whatever was there). */
  private club: { name: string; primary: number; secondary: number } | null = null
  /** The club: its name, colours and crest (drawn or from the shipped art) on the wall, the rug, the niche backs and the screens. */
  setClub(club: { name: string; primary: number; secondary: number } | null, crest: Crest = null): void {
    this.batchDue = true
    this.club = club
    if (crest && crest !== this.crest) this.windowView?.setCrest(crest)
    this.crest = crest
    if (!club) return
    const P = new THREE.Color(deep(club.primary, 0.34)), A = new THREE.Color(accentOf(club))
    // a room is painted in a club's colour a shade or three down: a bright red or yellow at full strength is a shop front
    const paint = P.clone().multiplyScalar(Math.min(1, 0.2 / Math.max(P.r, P.g, P.b, 0.004)))
    for (const { mat, what } of this.tints) {
      if (what === 'wall') mat.color.copy(paint).multiplyScalar(1 / 0.13).lerp(new THREE.Color(0.8, 0.8, 0.84), 0.16)
      else if (what === 'niche') {
        // lit hard by the shelf lamps: the same darkness for every club, or a red one turns pink
        const l = 0.2126 * P.r + 0.7152 * P.g + 0.0722 * P.b, top = Math.max(P.r, P.g, P.b)
        mat.color.copy(P).multiplyScalar(Math.min(0.8, 0.075 / Math.max(l, 0.004), 0.1 / Math.max(top, 0.004))).add(new THREE.Color(0.022, 0.022, 0.026))
      }
      else if (what === 'velvet') mat.color.copy(paint).multiplyScalar(1 / 0.36).add(new THREE.Color(0.02, 0.02, 0.022))
      else if (what === 'rug') mat.color.setRGB(0.74, 0.72, 0.7).lerp(A, 0.08)
      else { mat.map?.dispose(); mat.map = crestRugTexture(club, crest); mat.color.setRGB(1, 1, 1); mat.needsUpdate = true }
    }
    for (const m of this.caseCloth) { const top = Math.max(P.r, P.g, P.b, 0.004); m.color.copy(P).multiplyScalar(Math.min(1, 0.06 / top)).add(new THREE.Color(0.006, 0.006, 0.007)) }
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
      const b = crestBoard(this.club.name, { primary: this.club.primary, secondary: this.club.secondary }, this.kit, this.crest ? crestTexture(this.crest) : null)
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
    this.renderer.shadowMap.needsUpdate = true
    this.batchDue = true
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
    if (this.arenaPass && this.roomPass) { this.arenaPass.enabled = false; this.roomPass.clear = true }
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
  setWhiteboard(b: WhiteBoardText | null): void {
    this.batchDue = true
    if (this.board) { this.dressRoot.remove(this.board); this.board = null }
    if (!b) return
    const W = 1.2, H = 0.8
    const tex = whiteboardTexture(b)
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
    this.batchDue = true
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
    this.batchDue = true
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
    this.batchDue = true
    this.plateOverlays.clear()
    const probes = this.opts.manifest.probes ?? {}
    for (const [niche, text] of Object.entries(map)) {
      const p = probes[`niche_${niche}`]
      if (!p) continue
      const W = 0.2, H = 0.024
      // fixed flush to the shelf's lip: only its face is ever seen
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: flipped(engravedPlate(text, W / H)), roughness: 0.3, metalness: 0.8 }))
      plate.rotation.y = -Math.PI / 2
      plate.position.set(...blenderToThree([p[0] - 0.16 - 0.002, p[1], p[2] - 0.2 - 0.02]))
      this.applyProbe(plate, `niche_${niche}`)
      this.plateOverlays.add(plate)
    }
  }

  /** The live monitor: the game's home screen in small, with the real mail on it. */
  setMonitor(m: MonitorText): void {
    if (!this.screenMat || !this.club) return
    this.screenMat.emissiveMap?.dispose()
    this.screenMat.emissiveMap = monitorTexture(m, this.club, this.crest)
    this.screenMat.needsUpdate = true
  }

  /** The television on the lounge wall. */
  setTv(b: TvBoard): void {
    if (!this.tvMat || !this.club) return
    this.tvMat.emissiveMap?.dispose()
    this.tvMat.emissiveMap = tvTexture(b, this.club, this.crest)
    this.tvMat.color.setRGB(0, 0, 0); this.tvMat.emissive.setRGB(1, 1, 1); this.tvMat.emissiveIntensity = 0.95
    this.tvMat.needsUpdate = true
  }

  private setDecor(id: string, o: THREE.Object3D | null, probe: string): void {
    const old = this.decor.get(id)
    if (old) { this.dressRoot.remove(old); this.decor.delete(id) }
    if (!o) return
    this.applyProbe(o, probe)
    o.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh && !(m.material as THREE.Material).transparent) { m.castShadow = true; m.receiveShadow = true } })
    this.decor.set(id, o)
    this.dressRoot.add(o)
    this.renderer.shadowMap.needsUpdate = true
    this.batchDue = true
  }

  /** Round 5 art has the lounge wall, the coffee table and the desk corner these stand on. */
  private get dressed(): boolean { return !!this.opts.manifest.states }

  /** The framed sweater on the lounge wall: the newest retired number, else the captain's, else the club's own with its crest. */
  setSweater(j: { number: number; name: string; why: 'retired' | 'captain' } | null): void {
    if (!this.dressed || !this.club) return
    const W = 0.86, H = 0.96, D = 0.06
    const g = new THREE.Group()
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m }
    for (const [w, h, x, y] of [[W, 0.03, 0, H / 2 - 0.015], [W, 0.03, 0, -H / 2 + 0.015], [0.03, H - 0.06, -W / 2 + 0.015, 0], [0.03, H - 0.06, W / 2 - 0.015, 0]] as const) add(new THREE.BoxGeometry(w, h, D), this.kit.blackFrame, x, y, D / 2)
    const last = j ? j.name.trim().split(/\s+/).pop() ?? j.name : ''
    const cloth = sweaterTexture({ number: j ? String(j.number) : '', name: last }, this.club, this.crest)
    // the case has its own small light over the cloth, as framed sweaters do
    add(new THREE.PlaneGeometry(W - 0.06, H - 0.06), new THREE.MeshStandardMaterial({ map: cloth, roughness: 0.85, emissive: 0xffffff, emissiveMap: cloth, emissiveIntensity: 0.22 }), 0, 0, 0.018)
    add(new THREE.PlaneGeometry(W - 0.06, H - 0.06), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, transparent: true, opacity: 0.05, depthWrite: false, envMapIntensity: 0.8 }), 0, 0, D - 0.006)
    const pl = engravedPlate(j ? `${j.why === 'retired' ? 'NUMBER RETIRED' : 'CAPTAIN'} · ${j.name.toUpperCase()}` : this.club.name.toUpperCase(), 0.24 / 0.036); pl.flipY = true
    add(new THREE.BoxGeometry(0.24, 0.036, 0.003), new THREE.MeshStandardMaterial({ map: pl, roughness: 0.3, metalness: 0.75 }), 0, -H / 2 + 0.062, 0.024)
    // the lounge wall faces the desk: a frame's front (+z) turns to look that way
    g.position.set(...blenderToThree([-0.33, -2.998, 1.58])); g.rotation.y = Math.PI
    this.setDecor('sweater', g, 'wall_s')
  }

  /** The local paper on the coffee table, open at the club's latest story. */
  setPaper(p: { outlet: string; headline: string; date: string } | null): void {
    if (!this.dressed || !this.club) return
    if (!p) { this.setDecor('paper', null, 'table'); return }
    const g = new THREE.Group()
    const face = new THREE.MeshStandardMaterial({ map: paperTexture(p, this.club, this.crest), roughness: 0.95 })
    const edge = new THREE.MeshStandardMaterial({ color: 0xcfc9ba, roughness: 1 })
    // folded newsprint: two soft layers, the top one a hair askew
    const under = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.006, 0.38), edge); under.position.set(0.006, 0.003, 0.004); under.rotation.y = 0.02
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.005, 0.38), [edge, edge, face, edge, edge, edge]); top.position.y = 0.0085
    const sh = contactShadow(0.42, 0.33, 0.45); sh.position.y = 0.0012
    g.add(under, top, sh)
    g.position.set(...blenderToThree([1.52, -1.55, 0.391])); g.rotation.y = Math.PI - 0.28
    this.setDecor('paper', g, 'table')
  }

  /** The in-tray on the desk corner: one letter for each unread mail, up to a stack that leans. */
  setMail(unread: number): void {
    if (!this.dressed) return
    const g = new THREE.Group()
    const wire = this.kit.blackFrame
    const W = 0.25, D = 0.33
    const base = new THREE.Mesh(new THREE.BoxGeometry(W, 0.006, D), wire); base.position.y = 0.004; g.add(base)
    for (const [w, d, x, z] of [[0.006, D, -W / 2, 0], [0.006, D, W / 2, 0], [W, 0.006, 0, -D / 2]] as const) { const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, d), wire); r.position.set(x, 0.025, z); g.add(r) }
    const n = Math.min(26, unread)
    const paper = [0xf3f0e8, 0xeae4d6, 0xf7f6f2, 0xe2d8c0].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.92 }))
    for (let i = 0; i < n; i++) {
      // the same pile every time: the turn of each sheet comes from its place in the stack
      const h = Math.sin(i * 12.9898) * 43758.5453, r = h - Math.floor(h)
      const envelope = r > 0.55
      const m = new THREE.Mesh(new THREE.BoxGeometry(envelope ? 0.22 : 0.205, 0.0032, envelope ? 0.12 : 0.29), paper[i % 4]!)
      m.position.set((r - 0.5) * 0.02, 0.009 + i * 0.0038, (envelope ? (r - 0.75) * 0.3 : 0) + (r - 0.5) * 0.016); m.rotation.y = (r - 0.5) * (i > 12 ? 0.3 : 0.14)
      g.add(m)
    }
    const sh = contactShadow(0.36, 0.28, 0.5); g.add(sh)
    g.position.set(...blenderToThree([0.87, 1.62, 0.7605])); g.rotation.y = -0.12
    this.setDecor('mail', g, 'desk')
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
  setDoorGlow(on: boolean): void {
    this.doorGlow = on
    if (!on || !this.dressed) { if (this.visitor) this.visitor.visible = false; return }
    if (!this.visitor) {
      // whoever is waiting stands just behind the frosted glass: a soft dark shape, no face
      const c = document.createElement('canvas'); c.width = 128; c.height = 1024
      const g = c.getContext('2d')!
      g.filter = 'blur(9px)'; g.fillStyle = 'rgba(16,11,8,0.86)'
      g.beginPath(); g.ellipse(70, 292, 27, 38, 0, 0, Math.PI * 2); g.fill()
      g.fillRect(56, 318, 28, 50)
      g.beginPath(); g.moveTo(12, 420); g.quadraticCurveTo(20, 352, 70, 345); g.quadraticCurveTo(122, 352, 130, 420); g.lineTo(124, 720); g.lineTo(112, 1024); g.lineTo(30, 1024); g.lineTo(20, 720); g.closePath(); g.fill()
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
      this.visitor = new THREE.Mesh(new THREE.PlaneGeometry(0.23, 2.2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }))
      this.visitor.position.set(...blenderToThree([-3.574, -1.975, 1.13])); this.visitor.rotation.y = Math.PI / 2
      this.scene.add(this.visitor)
    }
    this.visitor.visible = true
  }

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
    if (this.vignette && !this.dressed) (this.vignette.uniforms.tint!.value as THREE.Vector3).set(warm ? 1.05 : 1, 1, warm ? 0.92 : 1)
  }

  private swayDrawn = { x: 0, y: 0 }

  /** The rink window's rectangle in the picture (0–1, from the bottom left), or null when it is out of sight. */
  private glassOnScreen(): { x: number; y: number; w: number; h: number } | null {
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0
    const v = new THREE.Vector3()
    for (const m of this.glassMeshes) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox()
      const b = m.geometry.boundingBox!
      let behind = 0
      for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(m.matrixWorld).applyMatrix4(this.camera.matrixWorldInverse)
        if (v.z > -this.camera.near) { behind++; continue }
        v.applyMatrix4(this.camera.projectionMatrix)
        x0 = Math.min(x0, (v.x + 1) / 2); x1 = Math.max(x1, (v.x + 1) / 2); y0 = Math.min(y0, (v.y + 1) / 2); y1 = Math.max(y1, (v.y + 1) / 2)
      }
      // the pane runs past the eye (standing at the glass, or looking along it): no tight rectangle, take the picture
      if (behind > 0 && behind < 8) return { x: 0, y: 0, w: 1, h: 1 }
    }
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(1, x1); y1 = Math.min(1, y1)
    return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null
  }

  /**
   * Everything the first picture needs, made ready behind the "opening" card: the shaders compile side by side in the
   * driver's own threads (one at a time, on the first frame, they were most of the wait and froze the window), then one
   * frame of each kind of view is drawn, so the first glide does not stop to build something either.
   */
  async warm(): Promise<void> {
    const t0 = performance.now()
    this.joinStill()
    await Promise.all([this.compileSeen(this.scene, this.camera), this.arenaReady])
    if (this.gone) return
    this.timings.shaders = performance.now() - t0
    const t1 = performance.now()
    if (this.opts.pace) await this.uploadTextures(this.seenFrom(this.scene, this.camera))
    this.timings.textures = performance.now() - t1
    this.timings.madeAhead = this.renderer.info.programs?.length ?? 0
    await this.drained()
    this.frame()
    this.timings.firstFrames = performance.now() - t1
    this.timings.programs = this.renderer.info.programs?.length ?? 0
  }

  private settling = false
  /**
   * What the opening view did not need, made ready behind it (or while the room waits to be opened), so the first walk to
   * the lounge does not stop to build something. A texture or a program at a time, when the game is idle.
   */
  async settle(): Promise<void> {
    if (this.settling) return
    this.settling = true
    try {
      await this.sharpen()
      this.joinStill()
      const all = this.seenFrom(this.scene, null)
      await this.compileSeen(this.scene, this.camera, [], all)
      if (this.windowView) await this.compileSeen(this.windowView.scene, this.windowView.camera, [GLASS_CLIP], this.seenFrom(this.windowView.scene, null))
      if (this.gone) return
      await this.uploadTextures(all)
      await this.pace()
      if (this.gone || this.glide || !this.hasShot('lounge')) return
      // drawn and drawn over at once: nobody sees it, the walls behind the camera are on the card
      const home = this.shotName, head = { ...this.head }
      this.setShot('lounge'); this.frame(); this.setShot(home); this.head = head; this.applyShot(this.current); this.frame()
      this.timings.settledPrograms = this.renderer.info.programs?.length ?? 0
    } finally { this.settling = false }
  }

  /** The programs of the picture's finish (contact shadow, bloom, grade): the same for every room, so made while its files unpack. */
  private compilePost(): Promise<void> {
    const quad = new THREE.PlaneGeometry(2, 2), mats = new Set<THREE.Material>()
    for (const p of this.composer.passes) for (const v of (Object.values(p) as unknown[]).flat()) if ((v as THREE.Material | null)?.isMaterial) mats.add(v as THREE.Material)
    return this.compileSeen(NOTHING, this.camera, [], [...mats].map((m) => new THREE.Mesh(quad, m)))
  }

  /** One picture of two small boxes and a sun: whatever else the first real frame would stop to build (the shadow's own programs) is built here. */
  private dryRun(): void {
    const g = new THREE.Group(), sun = new THREE.DirectionalLight(0xffffff, 1), box = new THREE.BoxGeometry(0.1, 0.1, 0.1)
    for (const side of [THREE.FrontSide, THREE.DoubleSide]) { const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ side })); m.castShadow = true; m.frustumCulled = false; g.add(m) }
    sun.castShadow = true; sun.shadow.mapSize.set(16, 16)
    g.add(sun)
    const map = this.renderer.shadowMap, arena = this.arenaPass?.enabled
    if (this.opts.manifest.states) { map.enabled = true; map.type = THREE.PCFShadowMap; map.autoUpdate = false; map.needsUpdate = true }
    if (this.arenaPass) this.arenaPass.enabled = false
    this.scene.add(g)
    this.composer.render()
    this.scene.remove(g)
    if (this.arenaPass) this.arenaPass.enabled = arena ?? true
    sun.shadow.dispose(); sun.dispose(); box.dispose()
  }

  /** Kept while the room stands: the program that paints the far crowd stays built for the day the house fills. */
  private cardPaint: THREE.Material | null = null
  private gone = false
  private arenaReady: Promise<void> = Promise.resolve()
  /**
   * A turn, once the graphics card has done what it was given. The first use of a program asks the card a question, and the
   * page stands still until everything queued before it is finished: here it waits without holding the page.
   */
  private async drained(): Promise<void> {
    const gl = this.renderer.getContext() as WebGL2RenderingContext, mark = this.opts.hurry?.() === false ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null
    if (mark) {
      gl.flush()
      for (let i = 0; i < 200 && !this.gone && !this.opts.hurry?.() && gl.getSyncParameter(mark, gl.SYNC_STATUS) !== gl.SIGNALED; i++) await new Promise((r) => setTimeout(r, 16))
      gl.deleteSync(mark)
    }
    await this.pace()
  }
  private pace(): Promise<void> { return this.opts.pace?.() ?? Promise.resolve() }

  /** The meshes a camera would draw; no camera: every one that is not hidden, wherever it stands. */
  private seenFrom(scene: THREE.Scene, camera: THREE.PerspectiveCamera | null): THREE.Mesh[] {
    const out: THREE.Mesh[] = [], f = new THREE.Frustum()
    scene.updateMatrixWorld()
    if (camera) { camera.updateMatrixWorld(); f.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)) }
    scene.traverseVisible((o) => {
      const m = o as THREE.Mesh
      if (!(m.isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as unknown as THREE.Sprite).isSprite) || !m.material || !m.layers.test(this.camera.layers)) return
      if (!Array.isArray(m.material) && !m.material.visible) return
      if (!camera || !m.frustumCulled || !m.isMesh || f.intersectsObject(m)) out.push(m)
    })
    return out
  }

  /**
   * The programs for what is seen, built side by side by the driver while the page goes on. three's own compile takes the
   * whole scene, hidden things too, and does not hear of clipping planes until something has been drawn with them: the bowl
   * was built twice, the second time in the first frame, one program after the other.
   */
  private async compileSeen(scene: THREE.Scene, camera: THREE.PerspectiveCamera, planes: THREE.Plane[] = [], meshes = this.seenFrom(scene, camera)): Promise<void> {
    if (!meshes.length || this.gone) return
    const r = this.renderer, prev = r.clippingPlanes, list = { traverse: (f: (o: THREE.Object3D) => void) => meshes.forEach(f), traverseVisible: () => undefined } as unknown as THREE.Scene
    // a program is made for the target it draws to: the composer's, not the screen's
    r.setRenderTarget(this.composer.readBuffer)
    r.clippingPlanes = planes
    r.render(NOTHING, camera)
    const known = (r as unknown as { properties: { get(m: THREE.Material): { currentProgram?: { isReady(): boolean } } } }).properties
    const made = [...r.compile(list, camera, scene) as unknown as Set<THREE.Material>].map((m) => known.get(m).currentProgram)
    r.clippingPlanes = prev
    r.setRenderTarget(null)
    // (left while they are built: nobody may ask a renderer that is gone)
    await builtOrGone(made, () => this.gone)
  }

  /** Pictures shown as their small copies for now, and how to get the full ones. */
  private small = new Map<THREE.Source<unknown>, () => Promise<ImageBitmap>>()

  /**
   * A model loader that unpacks a file's pictures straight from its bytes: three gives each a temporary address first, and
   * ninety of those stopped the page for most of a second. With somebody at the door it takes the small copies.
   */
  private roomLoader(file: 'room' | 'items'): GLTFLoader {
    return new GLTFLoader().register((parser) => {
      interface Source { bufferView?: number; mimeType?: string }
      const p = parser as unknown as { json: { images?: Source[] }; sourceCache: Record<number, Promise<THREE.Texture>>; loadImageSource(i: number, loader: unknown): Promise<THREE.Texture>; getDependency(t: string, i: number): Promise<ArrayBuffer> }
      const usual = p.loadImageSource.bind(p)
      p.loadImageSource = (i, loader) => {
        const def = p.json.images?.[i], view = def?.bufferView
        if (i in p.sourceCache || view === undefined || typeof createImageBitmap === 'undefined') return usual(i, loader)
        const unpack = (bytes: BlobPart, type = def?.mimeType ?? ''): Promise<ImageBitmap> => createImageBitmap(new Blob([bytes], { type }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
        const full = (): Promise<ImageBitmap> => p.getDependency('bufferView', view).then((b) => unpack(b))
        const copy = this.opts.hurry?.() ? this.opts.firstLook?.[file]?.[i] : null
        return p.sourceCache[i] = (copy ? unpack(copy as unknown as BlobPart, 'image/webp') : full()).then((bitmap) => {
          const t = new THREE.Texture(bitmap)
          t.needsUpdate = true; t.userData.mimeType = def?.mimeType
          if (copy) this.small.set(t.source, full)
          return t
        })
      }
      return { name: 'office_bitmaps' }
    })
  }

  /** The full pictures in place of the small copies the room was first shown in: what is on the screen first, one a turn. */
  private async sharpen(): Promise<void> {
    if (!this.small.size) return
    const worn = new Map<THREE.Source<unknown>, Set<THREE.Texture>>()
    for (const m of [...this.seenFrom(this.scene, this.camera), ...this.seenFrom(this.scene, null)]) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) for (const v of Object.values(mat) as unknown[]) {
      const t = v as THREE.Texture | null
      if (!t?.isTexture || !this.small.has(t.source)) continue
      let set = worn.get(t.source); if (!set) worn.set(t.source, set = new Set())
      set.add(t)
    }
    // (a picture nothing wears yet, an item still in the library, comes last: it may be put up tomorrow)
    for (const s of this.small.keys()) if (!worn.has(s)) worn.set(s, new Set())
    const todo = [...worn], open = todo.slice(0, 4).map(([s]) => this.small.get(s)!())
    for (let i = 0; i < todo.length; i++) {
      const [source, textures] = todo[i]!
      const bitmap = await open[i]!
      if (i + 4 < todo.length) { const next = this.small.get(todo[i + 4]![0])!(); next.catch(() => undefined); open.push(next) }
      do await nextFrame(); while (this.glide && !this.gone) // (not in the middle of a walk)
      await this.pace()
      if (this.gone) return
      const was = source.data as ImageBitmap
      // the card's copy has a fixed size: it is given back before the larger one goes up, all in one step
      for (const t of textures) t.dispose()
      source.data = bitmap
      source.needsUpdate = true
      for (const t of textures) this.renderer.initTexture(t)
      this.small.delete(source)
      was.close()
    }
    this.restSig = '' // (a room at rest draws again)
  }

  /** Put the pictures these meshes wear on the graphics card, one a turn. */
  private async uploadTextures(meshes: THREE.Mesh[]): Promise<void> {
    const seen = new Set<THREE.Texture>()
    for (const m of meshes) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) for (const t of Object.values(mat) as unknown[]) {
      const tex = t as THREE.Texture | null
      if (tex?.isTexture && tex.image && !tex.isRenderTargetTexture) seen.add(tex)
    }
    for (const t of seen) {
      await this.pace()
      if (this.gone) return
      this.renderer.initTexture(t)
    }
  }

  /** Join what stands still (officeBatch.ts), if anything was put up or taken down since. */
  private joinStill(): void {
    if (!this.batchDue) return
    this.batchDue = false
    batchStill([this.itemRoot, this.dressRoot, this.plateOverlays], this.batches)
  }

  private restSig = ''
  private restAt = 0
  /**
   * The room's own loop: a full picture while anything moves (the camera, the light under the pointer, a full house, rain),
   * a few a second when the GM is only looking. A still room should not keep the graphics card at work.
   */
  tick(now = performance.now() / 1000): void {
    const c = this.camera, busy = !!this.glide || !!this.arrive || this.batchDue || (this.doorGlow && this.shotName === 'door')
      || Math.abs(this.sway.wantX - this.sway.x) + Math.abs(this.sway.wantY - this.sway.y) > 0.002 || Math.abs(this.cursorWant - this.cursor.intensity) > 0.01
      || (!this.still && ((this.windowLevel >= 0.99 && !!this.arenaPass?.enabled) || (!!this.city?.falling && (this.shotName === 'lounge' || this.shotName === 'tv'))))
    const sig = `${c.position.x.toFixed(4)},${c.position.y.toFixed(4)},${c.position.z.toFixed(4)},${this.head.yaw.toFixed(4)},${this.head.pitch.toFixed(4)},${c.fov.toFixed(3)},${this.shotName}`
    if (!busy && sig === this.restSig && now - this.restAt < 0.15) return
    this.restSig = sig; this.restAt = now
    this.frame(now)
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
    // not in the middle of a move: joining the wall takes a few hundredths of a second
    if (!this.glide) this.joinStill()
    this.sway.x += (this.sway.wantX - this.sway.x) * 0.06
    this.sway.y += (this.sway.wantY - this.sway.y) * 0.06
    if (!g && Math.abs(this.sway.x - this.swayDrawn.x) + Math.abs(this.sway.y - this.swayDrawn.y) > 1e-5) { this.applyShot(this.current); this.swayDrawn = { x: this.sway.x, y: this.sway.y } }
    this.cursor.intensity += (this.cursorWant - this.cursor.intensity) * (this.still ? 1 : 0.14)
    if (this.arrive) {
      const t = Math.min(1, (now - this.arrive.t0) / this.arrive.dur)
      this.renderer.toneMappingExposure = this.look.exposure * (0.02 + 0.98 * t * t * (3 - 2 * t))
      if (t >= 1) this.arrive = null
    }
    for (const sm of this.sidelightMats) {
      const base = Number(sm.userData.baseEmissive ?? 1)
      sm.emissiveIntensity = this.doorGlow ? base * (2.6 + (this.still ? 0 : 0.6 * Math.sin(now * 2.2))) : base
    }
    for (const led of this.phoneLed) {
      const on = this.ringing && Math.floor(now / 0.6) % 2 === 0 // it means a call: dark when nobody rings
      led.emissiveIntensity = on ? Number(led.userData.baseEmissive ?? 1) : 0.04
    }
    if (this.ao && this.look.ao > 0) {
      // contact shadows cost a second drawing of the room: they fade out as the camera sets off and back in as it lands
      const g2 = this.glide, t = g2 ? (now - g2.t0) / g2.dur : 1
      const k = g2 ? Math.max(0, 1 - t * 7, (t - 0.84) / 0.16) : 1
      this.ao.enabled = k > 0.01
      this.ao.blendIntensity = this.look.ao * Math.min(1, k)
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
      const seen = this.glassOnScreen()
      if (this.arenaPass && this.roomPass) { this.arenaPass.enabled = !!seen; this.arenaPass.area = seen; this.roomPass.clear = !seen }
      if (seen) {
        this.windowView.sync(this.camera)
        this.windowView.update(this.still ? 0 : now)
      }
    }
    this.city?.update(now, this.opts.height * this.renderer.getPixelRatio(), this.still)
    this.composer.render()
  }

  resize(width: number, height: number): void {
    if (width === this.opts.width && height === this.opts.height) return
    this.opts.width = width; this.opts.height = height
    this.renderer.setSize(width, height)
    this.composer.setSize(width, height)
    this.camera.aspect = width / height
    this.applyShot(this.current)
  }

  dispose(): void {
    this.gone = true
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
    this.cardPaint?.dispose()
    this.windowView?.dispose()
    this.city?.dispose()
    this.sun?.shadow.dispose()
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

/** One picture a frame, so the camera can move while they arrive (a hidden page has no frames: a timer then). */
function nextFrame(): Promise<void> { return new Promise((r) => { if (document.hidden) setTimeout(r, 16); else requestAnimationFrame(() => r()) }) }

/** An empty scene: drawing it tells the renderer which clipping planes are in force. */
const NOTHING = new THREE.Scene()

interface DecodedLight { maps: ReadonlyArray<readonly [string, THREE.Texture]>; env: THREE.DataTexture; probes: Array<readonly [string, THREE.DataTexture] | null> }

/** A render pass drawn with global clipping planes (the arena: nothing on the room's side of the glass). */
class ClippedRenderPass extends RenderPass {
  /** Only this part of the picture is drawn (0–1 from the bottom left): the rest is behind the room's walls. */
  area: { x: number; y: number; w: number; h: number } | null = null
  constructor(scene: THREE.Scene, camera: THREE.Camera, private planes: THREE.Plane[]) { super(scene, camera) }
  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, deltaTime: number, maskActive: boolean): void {
    const prev = renderer.clippingPlanes
    renderer.clippingPlanes = this.planes
    const a = this.area
    if (a) {
      // the whole picture is wiped first: outside the glass the last frame would stay, and its bloom feed on itself to white
      renderer.setRenderTarget(readBuffer)
      renderer.clear(true, true, true)
      const w = readBuffer.width, h = readBuffer.height
      readBuffer.scissor.set(Math.floor(a.x * w), Math.floor(a.y * h), Math.ceil(a.w * w) + 1, Math.ceil(a.h * h) + 1)
      readBuffer.scissorTest = true
    }
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive)
    readBuffer.scissorTest = false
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
  /** Glass, shadows and engraved faces take no contact shadow: a third of the room's draws, saved. */
  override render(...a: Parameters<GTAOPass['render']>): void {
    this.camera.layers.disable(FLAT_LAYER)
    super.render(...a)
    this.camera.layers.enable(FLAT_LAYER)
  }
}
