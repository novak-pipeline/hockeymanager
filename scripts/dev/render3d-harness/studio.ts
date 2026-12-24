/** The owner skater alone under a copy of a Blender scene's lamps, in poses kept from real games: window.shoot(job) draws a contact sheet. Driven by studio.mjs. */
import * as THREE from 'three'
import { AthleteRig, BONE_NAMES } from '@render3d/athlete'
import { FollowSkeleton } from '@render3d/follow'
import { loadOwnerAssets } from '@render3d/gltfAthlete'
import { NEW_SKATER, newLayout } from '@render3d/newSkater'
import { OwnerKitPainter, buildOwnerAtlasCanvas } from '@render3d/ownerKit'
import { kitFor } from '@render3d/palette'
import { wholeCloth, wholeGear, wholeVisor } from '@render3d/wholeSkater'
import { SKIN_TONES } from '../../../src/domain/skinTone'

export interface Shot { pose: number; kit: 'home' | 'away'; /** round him from his front, rad */ az: number; el?: number; /** which bone it looks at, and how much of him it takes in (ft) */ at: string; up?: number; h: number; /** the man is turned this far under the lamps (rad) */ turn?: number }
interface Job { shots: Shot[]; poses: { names: string[]; joints: number[][]; out: Array<{ m: number[][] }> }; cell: number; cols: number; color: number; tone?: number; stick?: boolean; dump?: boolean }

NEW_SKATER.on = true
const ready = (async () => {
  const own = (await loadOwnerAssets())!, whole = own.fresh!.whole!
  const painter = await OwnerKitPainter.load(own.tex, own.layout)
  painter.addNew(newLayout(own.layout.skater))
  return { own, whole, painter }
})()

async function shoot(job: Job): Promise<{ url: string; info: unknown[]; dump: unknown[] }> {
  const { own, whole, painter } = await ready, { cell, cols, shots } = job, rows = Math.ceil(shots.length / cols)
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  r.setSize(cell * cols, cell * rows); r.setScissorTest(true); document.body.append(r.domElement)
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.AgXToneMapping
  const scene = new THREE.Scene(), grey = new THREE.Color().setRGB(0.25, 0.275, 0.3), H = 6.2
  scene.background = grey
  // three lamps, and the room they stand in for what shines
  const room = new THREE.Scene(), lamps = new THREE.Group(); room.background = grey; scene.add(lamps)
  for (const [p, e, s] of [[[-1.1, 1.2, 1.4], 4.1, 0.5], [[1.4, 0.3, 1], 2.08, 1], [[0.4, 1.1, -1.5], 4.4, 0.5]] as const) {
    const at = new THREE.Vector3(...p).multiplyScalar(H), l = new THREE.SpotLight(0xffffff, e, 0, 0.35, 0.5, 0)
    l.position.copy(at); l.castShadow = true; l.shadow.mapSize.setScalar(4096); l.shadow.radius = 5; l.shadow.bias = -0.0002; l.shadow.normalBias = 0.013; l.shadow.camera.near = 3; l.shadow.camera.far = 32
    lamps.add(l, l.target)
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(s * H * 0.4, s * H * 0.4), new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar((e / ((s * s) / (at.lengthSq() / H / H))) * 0.8), side: THREE.DoubleSide }))
    panel.position.copy(at); panel.lookAt(0, 0, 0); room.add(panel)
  }
  scene.environment = new THREE.PMREMGenerator(r).fromScene(room, 0, 0.1, 100).texture
  scene.environmentIntensity = 0.75
  const atlas = buildOwnerAtlasCanvas(), kits = { home: kitFor(job.color, 'home'), away: kitFor(job.color, 'away') }
  painter.shareSheet([['new', kits.home], ['new', kits.away]], r.capabilities.maxTextureSize)
  painter.paint(atlas, 0, 'new', kits.home, 24, 'LINDQVIST'); painter.paint(atlas, 1, 'new', kits.away, 17, 'HOLLOWAY')
  const map = new THREE.CanvasTexture(atlas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 16
  const cloth = wholeCloth(whole, map, painter.sheetFor(atlas, 'new'), own.fresh!.template.follow!.names, own.fresh!.template.sleeves)
  const men = Object.fromEntries((['home', 'away'] as const).map((k, i) => {
    const gear = wholeGear(whole, kits[k].gloves, kits[k].helmet, kits[k].gloves); (gear.userData.uSkin as { value: THREE.Color }).value.set(SKIN_TONES[job.tone ?? 3]!)
    const rig = new AthleteRig(false, i, [cloth, gear, wholeVisor(), gear], own.fresh!.template)
    rig.mesh.receiveShadow = true; rig.root.visible = false
    if (job.stick === false) rig.stick!.shaft.visible = rig.stick!.blade.visible = false
    scene.add(rig.root); return [k, rig]
  })) as Record<'home' | 'away', AthleteRig>
  for (const m of Object.values(men)) { m.root.updateMatrixWorld(true); for (const n of BONE_NAMES) m.bones[n].matrixWorldAutoUpdate = false }
  const info: unknown[] = [], dump: unknown[] = [], cam = new THREE.PerspectiveCamera(18, 1, 0.5, 200), I = new THREE.Matrix4()
  shots.forEach((s, k) => {
    const rig = men[s.kit], P = job.poses.out[s.pose]!, m = (n: string): THREE.Matrix4 => { const i = job.poses.names.indexOf(n), j = job.poses.joints[i]!; return new THREE.Matrix4().fromArray(P.m[i]!).multiply(I.makeTranslation(j[0]!, j[1]!, j[2]!)) }
    for (const o of Object.values(men)) o.root.visible = o === rig
    // stood in the middle, facing the camera at az 0
    const hips = new THREE.Vector3().setFromMatrixPosition(m('hips')), f = new THREE.Vector3(0, 0, 1).transformDirection(m('hips')), put = new THREE.Matrix4().makeRotationY((s.turn ?? 0) - Math.atan2(f.x, f.z)).multiply(new THREE.Matrix4().makeTranslation(-hips.x, 0, -hips.z))
    for (const n of BONE_NAMES) if (job.poses.names.includes(n)) rig.bones[n].matrixWorld.multiplyMatrices(put, m(n))
    rig.stick?.shaft.updateMatrixWorld(true); rig.stick?.blade.updateMatrixWorld(true)
    const at = new THREE.Vector3().setFromMatrixPosition(rig.bones[s.at as 'hips'].matrixWorld).add(new THREE.Vector3(0, s.up ?? 0, 0)), d = s.h / 2 / Math.tan((9 * Math.PI) / 180), e = s.el ?? 0.06
    cam.position.set(at.x + Math.sin(s.az) * d * Math.cos(e), at.y + d * Math.sin(e), at.z + Math.cos(s.az) * d * Math.cos(e)); cam.lookAt(at)
    lamps.position.set(0, 3.2, 0); lamps.updateMatrixWorld(true)
    r.setViewport((k % cols) * cell, (rows - 1 - Math.floor(k / cols)) * cell, cell, cell); r.setScissor((k % cols) * cell, (rows - 1 - Math.floor(k / cols)) * cell, cell, cell); r.render(scene, cam)
    const sk = rig.mesh.skeleton as FollowSkeleton
    info.push({ pose: s.pose, stretch: { ...sk.stretch } })
    if (job.dump) dump.push({ matrices: Array.from(sk.boneMatrices!.slice(BONE_NAMES.length * 16, (BONE_NAMES.length + sk.follow.names.length) * 16)), camera: cam.matrixWorld.toArray(), fov: cam.fov, lamps: 3.2 })
  })
  return { url: r.domElement.toDataURL('image/jpeg', 0.93), info, dump }
}
;(window as unknown as { shoot: typeof shoot }).shoot = shoot
