/**
 * Leaving the match: everything a scene put on the graphics card is given back, and nobody keeps the closed renderer alive.
 * three.js lets a renderer listen to every texture, material and geometry it draws; the ones the session shares between
 * games (stick tape, the cloth's weave, the arena art) went on holding each closed renderer, with its canvas and its
 * graphics context. dispose() on a shared thing only drops the card's copy: its pixels stay, the next match uploads them again.
 */
import * as THREE from 'three'

/** What a renderer keeps about a material: the uniforms it really used, the ones added in onBeforeCompile and three.js's own tables among them. */
type Used = { properties: { get(m: THREE.Material): unknown } }

export function letGo(root: THREE.Object3D, also: Array<{ dispose(): void } | null | undefined> = [], by?: Used): void {
  const seen = new Set<{ dispose(): void }>()
  const drop = (o: { dispose(): void }): void => { if (!seen.has(o)) { seen.add(o); o.dispose() } }
  const material = (m: THREE.Material | undefined): void => {
    if (!m) return
    for (const v of Object.values(m)) if (v instanceof THREE.Texture) drop(v)
    const used = (by?.properties.get(m) as { uniforms?: Record<string, THREE.IUniform> } | undefined)?.uniforms
    for (const set of [used, m instanceof THREE.ShaderMaterial ? m.uniforms : undefined]) if (set) for (const u of Object.values(set)) if (u?.value instanceof THREE.Texture) drop(u.value)
    drop(m)
  }
  root.traverse((o) => {
    const d = o as THREE.Mesh & Partial<THREE.SkinnedMesh> & { dispose?: () => void }
    if (d.geometry) drop(d.geometry)
    for (const m of Array.isArray(d.material) ? d.material : [d.material]) material(m)
    material(o.customDepthMaterial)
    material(o.customDistanceMaterial)
    if (d.skeleton) drop(d.skeleton)
    // (instanced meshes hold their own matrices; lights hold their shadow maps)
    if (o instanceof THREE.InstancedMesh || o instanceof THREE.Light) drop(o)
  })
  if (root instanceof THREE.Scene) for (const t of [root.background, root.environment]) if (t instanceof THREE.Texture) drop(t)
  for (const t of also) if (t) drop(t)
}
