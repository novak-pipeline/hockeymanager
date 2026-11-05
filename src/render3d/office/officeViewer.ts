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
import { blenderToThree, glideAt, glideDuration, shotToThree, verticalFov, type OfficeShot, type OfficeShotName, type Vec3 } from './officeGlide'
import { buildItem, cardboardBox, contactShadow, makeKit, plateTexture, type ItemSpec, type Kit } from './officeItems'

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
}

export const DEFAULT_LOOK: OfficeLook = { exposure: 1.0, bake: 1.0, env: 1.0, window: 0.88, bloom: 0.22, vignette: 0.22, specRef: 0.8 }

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
}

const VignetteShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, amount: { value: 0.22 }, tint: { value: new THREE.Vector3(1, 1, 1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float amount; uniform vec3 tint; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 d = vUv - 0.5; float v = 1.0 - amount * smoothstep(0.25, 0.85, dot(d, d) * 2.2);
      gl_FragColor = vec4(c.rgb * v * tint, c.a); }`,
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
  private vignette!: ShaderPass
  private look: OfficeLook
  private lmMats: { mat: THREE.MeshStandardMaterial; scale: number }[] = []
  private windowMats: THREE.MeshBasicMaterial[] = []
  private hotspotMeshes: THREE.Mesh[] = []
  private phoneLed: THREE.MeshStandardMaterial[] = []
  private probeEnv = new Map<string, THREE.Texture>()
  private slotDefs = new Map<string, OfficeSlotDef>()
  private kit: Kit = makeKit()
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
    const [gltf, hdr] = await Promise.all([
      new GLTFLoader().loadAsync(this.opts.glbUrl),
      new HDRLoader().loadAsync(this.opts.envUrl),
    ])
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
      const out = mats.map((m0) => this.adaptMaterial(m0 as THREE.MeshStandardMaterial, scale))
      mesh.material = Array.isArray(mesh.material) ? out : out[0]!
    })
    this.scene.add(gltf.scene)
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
    this.setLook({})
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
      m.emissive.setRGB(0, 0, 0)
      m.emissiveIntensity = 0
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
    this.composer.addPass(new RenderPass(this.scene, this.camera))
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
    this.glide = null
    this.shotName = name
    this.current = this.shots[name]
    this.applyShot(this.current)
  }

  /** Smooth glide to a shot; resolves on arrival. `now` is in seconds (performance clock by default). */
  glideTo(name: OfficeShotName, now = performance.now() / 1000): Promise<void> {
    const to = this.shots[name]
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
  setItems(items: PlacedItem[]): void {
    this.itemRoot.clear()
    this.itemMeshes = []
    for (const it of items) {
      const sl = this.slotDefs.get(it.slotId)
      if (!sl) continue
      const g = buildItem({ ...it, mount: sl.mount, size: [sl.size[0], sl.size[1], sl.size[2]] }, this.kit)
      const holder = new THREE.Group()
      holder.add(g)
      if (sl.mount === 'stand' || sl.mount === 'flat' || sl.mount === 'lean') {
        holder.add(contactShadow(Math.min(0.3, sl.size[1] * 0.7), Math.min(0.2, sl.size[0] * 0.9 + 0.04), sl.mount === 'lean' ? 0.35 : 0.5))
      }
      holder.position.set(...blenderToThree(sl.pos))
      holder.rotation.y = sl.yaw
      holder.userData.itemId = it.id
      this.applyProbe(holder, sl.probe)
      this.itemRoot.add(holder)
      this.itemMeshes.push(holder)
    }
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

  /** An engraved plate on a walnut stand at the lip of each FILLED niche (niche id 'rk' → text).
   *  Nothing is drawn for an empty niche: a plaque only ever sits under an item. Placed from the
   *  niche's light probe (build_office.py puts it at the niche centre, 0.2 m up, NX - 0.02 deep). */
  setNameplates(map: Record<string, string>): void {
    this.plateOverlays.clear()
    const probes = this.opts.manifest.probes ?? {}
    for (const [niche, text] of Object.entries(map)) {
      const p = probes[`niche_${niche}`]
      if (!p) continue
      const g = new THREE.Group()
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.15), this.kit.walnut)
      stand.position.set(0.0, 0.006, 0)
      const plate = new THREE.Mesh(
        new THREE.PlaneGeometry(0.14, 0.03),
        new THREE.MeshStandardMaterial({ map: plateTexture(text, 512, 112), roughness: 0.35, metalness: 0.75 }),
      )
      plate.rotation.y = Math.PI / 2 // faces +X locally; the group turns it into the room
      plate.rotation.z = -0.35
      plate.position.set(0.012, 0.024, 0)
      g.add(stand, plate)
      // Blender: plate front at UX0 + 0.034 = probe.x - 0.126, base z0 = probe.z - 0.2
      g.position.set(...blenderToThree([p[0] - 0.126, p[1], p[2] - 0.2]))
      g.rotation.y = Math.PI
      this.applyProbe(g, `niche_${niche}`)
      this.plateOverlays.add(g)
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
  }

  /** Playoffs: the room goes a touch warmer. */
  setWarmth(warm: boolean): void {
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
    ;(this.scene.environment as THREE.Texture | null)?.dispose()
    this.composer?.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}
