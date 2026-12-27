// The Office — many small still things drawn as a few (round 5).
//
// A full trophy wall is four hundred meshes (stands, plates, screws, frames), each with its own copy of the same brass
// or walnut, and the contact-shadow pass draws them all a second time. Nothing on the wall moves, so meshes that look the
// same are merged where they stand. The originals stay in the scene on a layer the camera does not see: picking, plaques
// and the visibility check go on working on them.
import * as THREE from 'three'

/** The layer the merged originals wait on: rays look here too, the camera does not. */
export const BATCHED_LAYER = 1

/** Glass, shadows and engraved faces: in the picture, not in the contact-shadow pass (it has nothing to add on them). */
export const FLAT_LAYER = 2

const SKIP = 'batchSkip'

/** Two materials with the same key draw the same picture. Null: leave the mesh alone. */
export function materialKey(m: THREE.Material): string | null {
  const s = m as THREE.MeshPhysicalMaterial
  if (m.transparent || !m.visible || m.userData[SKIP] || m.alphaTest > 0 || !(s.isMeshStandardMaterial)) return null
  if (s.lightMap || s.aoMap || m.vertexColors || (m as unknown as { transmission?: number }).transmission) return null
  const tex = [s.map, s.normalMap, s.roughnessMap, s.metalnessMap, s.bumpMap, s.emissiveMap, s.envMap].map((t) => t?.uuid ?? '')
  return [m.type, s.color.getHexString(), s.emissive.getHexString(), s.emissiveIntensity, s.roughness, s.metalness, s.envMapIntensity, s.normalScale.x, s.bumpScale,
    m.side, s.flatShading, s.clearcoat ?? 0, s.clearcoatRoughness ?? 0, s.sheen ?? 0, m.depthWrite, m.polygonOffset, m.customProgramCacheKey(), ...tex].join('|')
}

function merge(meshes: THREE.Mesh[]): THREE.BufferGeometry {
  let nv = 0, ni = 0
  for (const m of meshes) { const g = m.geometry; nv += g.getAttribute('position').count; ni += g.index ? g.index.count : g.getAttribute('position').count }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni)
  const v = new THREE.Vector3(), nm = new THREE.Matrix3()
  let o = 0, k = 0
  for (const m of meshes) {
    const p = m.geometry.getAttribute('position'), n = m.geometry.getAttribute('normal'), t = m.geometry.getAttribute('uv')
    nm.getNormalMatrix(m.matrixWorld)
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray(pos, (o + i) * 3)
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize().toArray(nor, (o + i) * 3)
      if (t) { uv[(o + i) * 2] = t.getX(i); uv[(o + i) * 2 + 1] = t.getY(i) }
    }
    const ix = m.geometry.index
    if (ix) for (let i = 0; i < ix.count; i++) idx[k++] = o + ix.getX(i)
    else for (let i = 0; i < p.count; i++) idx[k++] = o + i
    o += p.count
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(new THREE.BufferAttribute(idx, 1))
  return g
}

function shown(o: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false
  return true
}

/** Clear, or thinner than 4 mm (a plate's face, a label). */
function flat(m: THREE.Mesh): boolean {
  if (Array.isArray(m.material)) return false
  if (m.material.transparent) return true
  if (!m.geometry.boundingBox) m.geometry.computeBoundingBox()
  const d = m.geometry.boundingBox!.getSize(new THREE.Vector3())
  return Math.min(d.x, d.y, d.z) < 0.004
}

/** Undo the last batch: the originals are drawn again, the merged meshes are let go. */
export function unbatch(roots: readonly THREE.Object3D[], out: THREE.Group): void {
  for (const c of out.children) (c as THREE.Mesh).geometry.dispose()
  out.clear()
  for (const r of roots) r.traverse((o) => { if (o.userData.batched) { o.layers.set(0); delete o.userData.batched } })
}

/** Merge what looks the same under `roots` into `out` (a group at the world's origin). Returns how many draws it saved. */
export function batchStill(roots: readonly THREE.Object3D[], out: THREE.Group): number {
  unbatch(roots, out)
  const groups = new Map<string, THREE.Mesh[]>()
  for (const r of roots) {
    r.updateWorldMatrix(true, true)
    r.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || Array.isArray(m.material)) return
      if (m.renderOrder !== 0 || !m.geometry.getAttribute('normal') || m.geometry.morphAttributes.position || !shown(m)) return
      const key = materialKey(m.material)
      if (!key || m.matrixWorld.determinant() <= 0) return // a mirrored part would turn inside out
      const id = `${key}|${m.castShadow}|${m.receiveShadow}`
      const list = groups.get(id)
      if (list) list.push(m); else groups.set(id, [m])
    })
  }
  for (const r of roots) r.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && flat(m)) { m.layers.set(FLAT_LAYER); m.userData.batched = true } })
  let saved = 0
  for (const list of groups.values()) {
    if (list.length < 2) continue
    const b = new THREE.Mesh(merge(list), list[0]!.material)
    b.castShadow = list[0]!.castShadow; b.receiveShadow = list[0]!.receiveShadow
    b.matrixAutoUpdate = false
    b.name = 'office-batch'
    out.add(b)
    for (const m of list) { m.layers.set(BATCHED_LAYER); m.userData.batched = true }
    saved += list.length - 1
  }
  return saved
}
