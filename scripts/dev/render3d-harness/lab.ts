/** One model alone in three.js under a copy of a Blender scene's lights and camera, to see what our engine can do with it. ?view=body|head &tone=agx|aces */
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
const q = new URLSearchParams(location.search), W = Number(q.get('w') ?? 1100), H0 = Number(q.get('h') ?? 1100)
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
r.setSize(W, H0); document.body.append(r.domElement)
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap
r.toneMapping = q.get('tone') === 'aces' ? THREE.ACESFilmicToneMapping : THREE.AgXToneMapping
const scene = new THREE.Scene(), grey = new THREE.Color().setRGB(0.25, 0.275, 0.3)
scene.background = grey
const g = await new GLTFLoader().loadAsync(q.get('glb')!)
scene.add(g.scene)
const box = new THREE.Box3().setFromObject(g.scene), c = box.getCenter(new THREE.Vector3()), H = box.max.y - box.min.y
g.scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = o.receiveShadow = true; const m = o.material as THREE.MeshStandardMaterial; if (/visor/i.test(m.name)) o.castShadow = false; for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 16 } })
// what the shiny parts see: the same three lamps as panels in a grey room
const room = new THREE.Scene(); room.background = grey
const lamp = (p: number[], e: number, s: number): void => {
  const at = new THREE.Vector3(p[0], p[1], p[2]).multiplyScalar(H)
  const l = new THREE.SpotLight(0xffffff, e, 0, 0.35, 0.5, 0); l.position.copy(c).add(at); l.target.position.copy(c)
  l.castShadow = true; l.shadow.mapSize.setScalar(4096); l.shadow.radius = 5; l.shadow.bias = -0.0002; l.shadow.normalBias = 0.004; l.shadow.camera.near = 1; l.shadow.camera.far = 9
  scene.add(l, l.target)
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(s * H, s * H), new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(e / Math.max(0.05, (s * s) / at.lengthSq() * H * H) * 0.25), side: THREE.DoubleSide }))
  panel.position.copy(at); panel.lookAt(0, 0, 0); room.add(panel)
}
lamp([-1.1, 1.2, 1.4], 4.1, 0.5); lamp([1.4, 0.3, 1], 2.08, 1); lamp([0.4, 1.1, -1.5], 4.4, 0.5)
const plain = new THREE.Scene(); plain.background = grey
scene.environment = new THREE.PMREMGenerator(r).fromScene(q.get('panels') === '0' ? plain : room, 0, 0.1, 100).texture
scene.environmentIntensity = q.get('panels') === '0' ? 1 : 0.75
const cam = new THREE.PerspectiveCamera(q.get('view') === 'head' ? 9 : 34, W / H0, 0.1, 100)
const at = q.get('view') === 'head' ? new THREE.Vector3(c.x, box.max.y - 0.2, c.z) : c
cam.position.set(at.x, at.y + 0.1, c.z + 2.6 * H); cam.lookAt(at)
r.render(scene, cam)
;(window as unknown as { __lab: object }).__lab = { c: c.toArray(), H, head: [at.x, at.y, at.z], tris: r.info.render.triangles }
