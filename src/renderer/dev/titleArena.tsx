/**
 * DEV-ONLY title-art harness (not in the production build: the renderer's
 * rollup input is index.html only). Renders the game's own procedural arena
 * (render3d/arena.ts with no arena-art pack, no athletes, no model files) from
 * a fixed camera, so scripts/dev/title-arena-snap.mjs can capture the
 * front-end backdrops (assets/scenes/fe-*.png). Everything on screen is ours:
 * the fictional "THE SHOW" roundel at centre ice, the fictional dasher and
 * ribbon sponsors, the procedural crowd.
 *
 *   ?shot=rafters|gantry|ice|board  &w=1920&h=1080  &home=0x1f4e8c&away=0xb8202f
 *
 * Sets window.__titleArenaReady = true once a settled frame is on the canvas.
 */
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { Arena, REFLECT_LAYER } from '@render3d/arena'

type Shot = { pos: [number, number, number]; look: [number, number, number]; fov: number; exposure: number }

/** Camera framings (feet; rink centre at the origin, y up, the benches at +z). */
const SHOTS: Record<string, Shot> = {
  // high in the corner rafters, the whole sheet and the far bowl below, the board hanging right
  rafters: { pos: [-150, 92, -118], look: [30, 4, 14], fov: 42, exposure: 0.7 },
  // the TV gantry at centre, looking across at the benches and the far stands
  gantry: { pos: [6, 44, -96], look: [6, 6, 30], fov: 46, exposure: 0.74 },
  // on the ice behind the net, glass at the shoulder, down the length of the sheet
  ice: { pos: [-97, 5.5, -18], look: [30, 4, 8], fov: 50, exposure: 0.82 },
  // under the video board from the near blue line, looking up into the rig
  board: { pos: [-38, 16, -46], look: [0, 54, 0], fov: 52, exposure: 0.78 },
}

function num(v: string | null, d: number): number {
  if (v === null) return d
  const n = Number(v)
  return Number.isFinite(n) ? n : d
}

const params = new URLSearchParams(location.search)
const shot = SHOTS[params.get('shot') ?? 'rafters'] ?? SHOTS.rafters!
const W = num(params.get('w'), 1920)
const H = num(params.get('h'), 1080)

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true })
renderer.setPixelRatio(1)
renderer.setSize(W, H)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = shot.exposure
renderer.outputColorSpace = THREE.SRGBColorSpace
document.body.style.margin = '0'
document.body.style.background = '#05070a'
document.body.appendChild(renderer.domElement)

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x05070a)
scene.fog = new THREE.Fog(0x05070a, 220, 520)

const arena = new Arena(renderer, { home: num(params.get('home'), 0x1f4e8c), away: num(params.get('away'), 0xb8202f) }, null)
scene.add(arena.group)
scene.environment = arena.environment
scene.environmentIntensity = 0.9

// the match renderer's rig, a touch lower: a building between periods, not a lit broadcast
const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x1e222a, 0.5)
const key = new THREE.DirectionalLight(0xfff4e8, 1.15)
key.position.set(20, 160, -72)
key.castShadow = true
key.shadow.mapSize.setScalar(2048)
Object.assign(key.shadow.camera, { left: -112, right: 112, top: 60, bottom: -60, near: 60, far: 260 })
key.shadow.bias = -0.0004
const rims = [-1, 1].map((x) => {
  const r = new THREE.DirectionalLight(0xcfe0ff, 0.45)
  r.position.set(x * 110, 95, x * 20)
  return r
})
scene.add(hemi, key, key.target, ...rims)
scene.traverse((o) => { if (o instanceof THREE.Light) o.layers.enable(REFLECT_LAYER) })

const camera = new THREE.PerspectiveCamera(shot.fov, W / H, 0.5, 1200)
camera.position.set(...shot.pos)
camera.lookAt(...shot.look)
camera.updateMatrixWorld()

// planar ice reflection, as rink3dRenderer.renderReflection does it
const reflectRT = new THREE.WebGLRenderTarget(Math.round(W * 0.5), Math.round(H * 0.5), { type: THREE.HalfFloatType })
arena.reflectUniforms.tReflect.value = reflectRT.texture
const reflectCam = new THREE.PerspectiveCamera()
reflectCam.layers.set(REFLECT_LAYER)
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
function renderReflection(): void {
  Object.assign(reflectCam, { fov: camera.fov, aspect: camera.aspect, near: camera.near, far: camera.far })
  reflectCam.updateProjectionMatrix()
  const p = camera.position
  const dir = camera.getWorldDirection(new THREE.Vector3())
  reflectCam.position.set(p.x, -p.y, p.z)
  reflectCam.up.set(0, -1, 0)
  reflectCam.lookAt(p.x + dir.x * 100, -(p.y + dir.y * 100), p.z + dir.z * 100)
  reflectCam.updateMatrixWorld()
  arena.reflectUniforms.uReflectMatrix.value.copy(BIAS).multiply(reflectCam.projectionMatrix).multiply(reflectCam.matrixWorldInverse)
  const bg = scene.background
  scene.background = null
  renderer.setClearColor(0x000000, 0)
  renderer.setRenderTarget(reflectRT)
  renderer.clear()
  renderer.render(scene, reflectCam)
  renderer.setRenderTarget(null)
  renderer.setClearColor(0x000000, 1)
  scene.background = bg
}

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }))
composer.setSize(W, H)
composer.addPass(new RenderPass(scene, camera))
composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), 0.42, 0.55, 1.2))
composer.addPass(new OutputPass())

let frame = 0
function tick(): void {
  arena.update(frame / 30, { homeScore: 0, awayScore: 0, period: 1, clock: '20:00', excite: 0.15, goalFlash: 0 })
  renderReflection()
  composer.render()
  frame++
  if (frame < 12) requestAnimationFrame(tick)
  else (window as unknown as { __titleArenaReady?: boolean }).__titleArenaReady = true
}
requestAnimationFrame(tick)
