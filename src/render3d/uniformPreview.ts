/**
 * One skater in a uniform, standing under studio lamps, turned by hand: the uniform editor's picture. It is the match's own
 * man, cloth and painter (without the bought skater installed, the game's plain one), so what is seen here is what plays.
 */
import * as THREE from 'three'
import type { TeamKitArt } from '@render2d/rendererContract'
import { readyPictures } from '@render2d/clubArt/customUniforms'
import { SKIN_TONES } from '../domain/skinTone'
import { AthleteRig, athleteMaterial } from './athlete'
import { loadAthleteAssets, loadOwnerAssets } from './gltfAthlete'
import { paintArtSlot } from './kitPaint'
import { SHEET_PX } from './kitSheet'
import { newLayout } from './newSkater'
import { buildOwnerAtlasCanvas, OwnerKitPainter } from './ownerKit'
import { gloveColour, helmetFor, kitFromArt, type Kit } from './palette'
import { skaterPose } from './pose'
import { edgeOf, sewLogo } from './sewnLogo'
import { buildAtlasCanvas } from './textures'
import { wholeCloth, wholeGear, wholeVisor } from './wholeSkater'

export interface PreviewMan { art: TeamKitArt; number: number; name: string; /** the club's own logo picture (a mod's), worn instead of the crest */ logo?: string | null }
type Dress = (kit: Kit, man: PreviewMan) => void

/** Arms at his sides, no stick: the crest, both sleeves and the hem in plain sight. */
function stand(rig: AthleteRig): void {
  const B = rig.bones
  rig.apply(0, 0, 0, skaterPose(0, 0, 0), { mode: 'carry' }, null, null)
  B.stick.scale.setScalar(0.001)
  for (const [h, side] of [['L', 1], ['R', -1]] as const) { B[`upperarm_${h}`].rotation.set(0, 0, 0.25 * side); B[`forearm_${h}`].rotation.set(-0.35, 0, 0); B[`hand_${h}`].quaternion.identity() }
}

export class UniformPreview {
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(20, 1, 1, 100)
  private readonly man = new THREE.Group()
  private readonly watch: ResizeObserver
  private dress: Dress = () => {}
  private readonly logos = new Map<string, HTMLImageElement | null>()
  private asked = 0
  private turn = 0.45
  private aim = 0.45
  private frame = 0
  private dead = false
  /** What the last change of clothes took, ms (the harness reads it). */
  lastPaint = 0

  private constructor(private readonly r: THREE.WebGLRenderer, private readonly host: HTMLElement) {
    r.outputColorSpace = THREE.SRGBColorSpace
    r.toneMapping = THREE.ACESFilmicToneMapping
    r.toneMappingExposure = 1.05
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    r.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab'
    host.appendChild(r.domElement)
    const room = new THREE.Scene()
    room.background = new THREE.Color(0x39424e)
    for (const [p, e, s] of [[[-7, 8, 8], 5, 4], [[9, 4, 6], 2.4, 6], [[2, 8, -9], 5, 4]] as const) {
      const at = new THREE.Vector3(...p), lamp = new THREE.SpotLight(0xffffff, e * 0.62, 0, 0.5, 0.6, 0)
      lamp.position.copy(at)
      lamp.target.position.set(0, 3, 0)
      if (e > 4 && p[2] > 0) { lamp.castShadow = true; lamp.shadow.mapSize.setScalar(2048); lamp.shadow.bias = -0.0003; lamp.shadow.normalBias = 0.02; lamp.shadow.camera.near = 4; lamp.shadow.camera.far = 30 }
      this.scene.add(lamp, lamp.target)
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(e * 1.6), side: THREE.DoubleSide }))
      panel.position.copy(at)
      panel.lookAt(0, 3, 0)
      room.add(panel)
    }
    const pm = new THREE.PMREMGenerator(r)
    this.scene.environment = pm.fromScene(room, 0, 0.1, 100).texture
    this.scene.environmentIntensity = 0.8
    pm.dispose()
    const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 64), new THREE.ShadowMaterial({ opacity: 0.35 }))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    this.scene.add(floor, this.man)
    this.watch = new ResizeObserver(() => this.resize())
    this.watch.observe(host)
    this.hands()
    this.resize()
  }

  static async create(host: HTMLElement): Promise<UniformPreview> {
    const p = new UniformPreview(new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }), host)
    try { await p.build() } catch (e) { p.dispose(); throw e }
    return p
  }

  private async build(): Promise<void> {
    const own = await loadOwnerAssets().catch(() => null), whole = own?.fresh?.whole
    let rig: AthleteRig
    if (own && whole) {
      const painter = await OwnerKitPainter.load(own.tex, own.layout), names = own.fresh!.template.follow!.names
      painter.addNew(newLayout(own.layout.skater))
      const atlas = buildOwnerAtlasCanvas(), map = new THREE.CanvasTexture(atlas), max = SHEET_PX * 2 - 1 // (the painter's half size: one man half a screen tall, and four times quicker to repaint)
      map.colorSpace = THREE.SRGBColorSpace
      map.anisotropy = 16
      painter.shareSheet([], max)
      const cloth = wholeCloth(whole, map, painter.sheetFor(atlas, 'new'), names, own.fresh!.template.sleeves), gear = wholeGear(whole, 0, 0, 0, names)
      ;(gear.userData.uSkin as { value: THREE.Color }).value.set(SKIN_TONES[2]!)
      rig = new AthleteRig(false, 0, [cloth, gear, wholeVisor(), gear], own.fresh!.template)
      const set = (k: string, c: number): void => { (gear.userData[k] as { value: THREE.Color }).value.setHex(c) }
      this.dress = (kit, m) => {
        painter.forget()
        painter.shareSheet([['new', kit]], max)
        painter.paint(atlas, 0, 'new', kit, m.number, m.name)
        map.needsUpdate = true
        set('uAccent', gloveColour(kit)); set('uHelmet', helmetFor(kit)); set('uGlove', kit.gloves)
      }
    } else {
      const assets = await loadAthleteAssets(), atlas = buildAtlasCanvas(), tex = new THREE.CanvasTexture(atlas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 8
      rig = new AthleteRig(false, 0, athleteMaterial(tex), assets?.skater)
      this.dress = (kit, m) => { rig.kit = kit; rig.recolor(); paintArtSlot(atlas, 0, m.art, m.number, false, 1.3, kit.logo); tex.needsUpdate = true }
    }
    if (this.dead) return
    rig.mesh.castShadow = rig.mesh.receiveShadow = true
    this.man.add(rig.root)
    stand(rig)
    this.man.updateMatrixWorld(true)
    this.draw()
  }

  /** Dress him. Only the newest call paints; resolves true when it did. */
  async show(m: PreviewMan): Promise<boolean> {
    const mine = ++this.asked
    await readyPictures([m.art.kit])
    let logo: HTMLImageElement | null = null
    if (m.logo && m.logo !== m.art.crest.image) {
      if (!this.logos.has(m.logo)) { const img = new Image(); img.src = m.logo; this.logos.set(m.logo, await img.decode().then(() => img, () => null)) }
      logo = this.logos.get(m.logo) ?? null
    }
    if (this.dead || mine !== this.asked) return false
    const t = performance.now(), kit = kitFromArt(m.art)
    if (logo) kit.logo = sewLogo(logo, edgeOf(kit)) ?? undefined
    this.dress(kit, m)
    this.draw()
    this.lastPaint = performance.now() - t
    return true
  }

  /** Turn him so far round (rad; 0 = his chest to the camera). */
  face(rad: number): void { this.aim = rad; this.spin() }

  private spin(): void {
    if (this.frame || this.dead) return
    const go = (): void => {
      this.frame = 0
      this.turn += (this.aim - this.turn) * 0.2
      if (Math.abs(this.aim - this.turn) > 0.002) this.frame = requestAnimationFrame(go)
      else this.turn = this.aim
      this.draw()
    }
    this.frame = requestAnimationFrame(go)
  }

  private hands(): void {
    const el = this.r.domElement
    let from: number | null = null
    el.addEventListener('pointerdown', (e) => { from = e.clientX; el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing' })
    el.addEventListener('pointermove', (e) => { if (from === null) return; this.aim += (e.clientX - from) * 0.01; this.turn = this.aim; from = e.clientX; this.spin() })
    const up = (): void => { from = null; el.style.cursor = 'grab' }
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }

  private resize(): void {
    const w = this.host.clientWidth || 400, h = this.host.clientHeight || 500
    this.r.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.draw()
  }

  private draw(): void {
    if (this.dead) return
    const tan = Math.tan((this.camera.fov * Math.PI) / 360), d = Math.max(3.45 / tan, 2.3 / (tan * this.camera.aspect))
    this.camera.position.set(Math.sin(this.turn) * d, 4.1, Math.cos(this.turn) * d)
    this.camera.lookAt(0, 3.15, 0)
    this.r.render(this.scene, this.camera)
  }

  /** The picture as it stands, for the harness. */
  picture(): string { this.draw(); return this.r.domElement.toDataURL('image/png') }

  dispose(): void {
    this.dead = true
    cancelAnimationFrame(this.frame)
    this.watch.disconnect()
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); for (const m of [o.material].flat() as THREE.Material[]) m.dispose() } })
    this.scene.environment?.dispose()
    this.r.dispose()
    this.r.forceContextLoss()
    this.r.domElement.remove()
  }
}
