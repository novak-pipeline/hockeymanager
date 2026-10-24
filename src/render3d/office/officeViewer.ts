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
import { glideAt, glideDuration, shotToThree, verticalFov, type OfficeShot, type OfficeShotName, type Vec3 } from './officeGlide'

export interface OfficeHotspotBox { center: Vec3; size: Vec3 }

export interface OfficeManifest {
  cams: Record<OfficeShotName, OfficeShot>
  hotspots?: Partial<Record<Exclude<OfficeShotName, 'hero'>, OfficeHotspotBox>>
  groups?: Record<string, { scale: number }>
}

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
}

const VignetteShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, amount: { value: 0.22 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float amount; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 d = vUv - 0.5; float v = 1.0 - amount * smoothstep(0.25, 0.85, dot(d, d) * 2.2);
      gl_FragColor = vec4(c.rgb * v, c.a); }`,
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
  /** a call is waiting: the handset LED blinks (on 0.6 s, off 0.6 s) */
  ringing = false
  private current: OfficeShot
  private glide: { from: OfficeShot; to: OfficeShot; name: OfficeShotName; t0: number; dur: number; done: () => void } | null = null
  shotName: OfficeShotName = 'hero'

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
    this.setLook({})
  }

  private adaptMaterial(m: THREE.MeshStandardMaterial, lmScale: number): THREE.Material {
    const name = m.name || ''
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
    for (const w of this.windowMats) w.color.setScalar(this.look.window)
    if (this.bloom) this.bloom.strength = this.look.bloom
    if (this.vignette) this.vignette.uniforms.amount!.value = this.look.vignette
  }

  private applyShot(s: OfficeShot): void {
    this.camera.position.set(...s.pos)
    this.camera.fov = verticalFov(s.fov, this.camera.aspect)
    this.camera.updateProjectionMatrix()
    this.camera.lookAt(new THREE.Vector3(...s.target))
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
      this.glide = { from, to, name, t0: now, dur: glideDuration(from, to), done }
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

  /** Advance glides and draw one frame. */
  frame(now = performance.now() / 1000): void {
    const g = this.glide
    if (g) {
      const t = (now - g.t0) / g.dur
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
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
