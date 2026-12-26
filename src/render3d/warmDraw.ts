/**
 * The first draw of everything, a piece at a time. A program the driver calls finished is still built again for the exact shape of
 * the first mesh it draws, in the queue the page's next question waits behind: one picture of the whole rink held the page for 12 s
 * (measured in Electron, 2026-12-25). So: draw one new kind of thing, let the queue run dry while the page answers, draw the next.
 */
import * as THREE from 'three'

type Drawn = THREE.Object3D & { material: THREE.Material | THREE.Material[]; geometry: THREE.BufferGeometry }
const drawn = (o: THREE.Object3D): o is Drawn => {
  const k = o as unknown as Record<string, unknown>
  return !!(k.isMesh || k.isPoints || k.isLine || k.isSprite) && !!k.material
}

/** What the driver builds anew: the material, and how the mesh hands over its corners. */
export function drawKind(o: THREE.Object3D, program: (m: THREE.Material) => string = (m) => m.uuid): string {
  const d = o as Drawn, mats = Array.isArray(d.material) ? d.material : [d.material]
  const shape = Object.entries(d.geometry?.attributes ?? {}).map(([n, a]) => `${n}${a.itemSize}${a.normalized ? 'n' : ''}${(a as THREE.BufferAttribute).array?.constructor.name ?? ''}`).sort().join()
  return `${o.type}|${mats.map(program).join()}|${shape}`
}

/** One of each kind among what would be drawn now. */
export function kindsOf(scene: THREE.Object3D, program?: (m: THREE.Material) => string): THREE.Object3D[] {
  const out = new Map<string, THREE.Object3D>()
  scene.traverseVisible((o) => { if (drawn(o)) { const k = drawKind(o, program); if (!out.has(k)) out.set(k, o) } })
  return [...out.values()]
}

/** Every picture the scene's materials read, once each: after `compile`, when their uniforms are known. */
export function texturesOf(renderer: THREE.WebGLRenderer, scene: THREE.Object3D): THREE.Texture[] {
  const out = new Set<THREE.Texture>()
  const add = (v: unknown): void => {
    const t = v as THREE.Texture & { isRenderTargetTexture?: boolean; isDepthTexture?: boolean } | null
    if (Array.isArray(v)) v.forEach(add)
    else if (t?.isTexture && !t.isRenderTargetTexture && !t.isDepthTexture && t.version > 0 && t.image) out.add(t)
  }
  scene.traverse((o) => {
    if (!drawn(o)) return
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      Object.values(m).forEach(add)
      const known = (renderer.properties.get(m) as { uniforms?: Record<string, THREE.IUniform> }).uniforms
      for (const u of Object.values(known ?? {})) add(u?.value)
    }
  })
  return [...out]
}

/** The materials a pass of the picture draws with. */
export function materialsOf(pass: object): THREE.Material[] {
  const out = new Set<THREE.Material>(), see = (v: unknown, deep: number): void => {
    const o = v as { isMaterial?: boolean; material?: unknown } | null
    if (!o || typeof o !== 'object') return
    if (o.isMaterial) out.add(o as THREE.Material)
    else if (Array.isArray(v)) v.forEach((x) => see(x, deep))
    else if (deep && 'material' in o) see(o.material, 0)
  }
  Object.values(pass).forEach((v) => see(v, 1))
  return [...out]
}

/** Which program a material got from `compile`: men in the same cloth are one kind. */
export const programOf = (renderer: THREE.WebGLRenderer) => (m: THREE.Material): string => {
  const p = (renderer.properties.get(m) as { currentProgram?: { id: number } }).currentProgram
  return p ? `p${p.id}` : m.uuid
}

/** Until the driver has done all it was given. The page is free meanwhile. */
export async function driverIdle(gl: WebGL2RenderingContext, limitMs = 20_000): Promise<void> {
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  if (!sync) return
  gl.flush()
  for (const t0 = performance.now(); performance.now() - t0 < limitMs;) {
    await new Promise((r) => setTimeout(r, 2))
    if (gl.isContextLost() || gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) break
  }
  gl.deleteSync(sync)
}

/** Draw one of each kind through `draw`, alone, with a turn for the page after each. Everything is on its own layers again afterwards. */
export async function drawByKind(scene: THREE.Object3D, draw: () => void, turn: (part: number) => Promise<void>, program?: (m: THREE.Material) => string): Promise<number> {
  const all: Array<[THREE.Object3D, number]> = []
  scene.traverse((o) => { if (drawn(o)) all.push([o, o.layers.mask]) })
  const mask = new Map(all), kinds = kindsOf(scene, program)
  // (a man is one mesh in several materials: each is a draw of its own)
  const seen = new Set<string>()
  const parts = kinds.flatMap((o): Array<{ o: THREE.Object3D; only: THREE.Material; mats: THREE.Material[] }> => {
    const m = (o as Drawn).material, mats = Array.isArray(m) ? m : [m]
    // (the same cloth on the same kind of mesh, already drawn with another man)
    return [...new Set(mats)].filter((only) => { const k = drawKind({ ...o, type: o.type, geometry: (o as Drawn).geometry, material: only } as unknown as THREE.Object3D, program); return !seen.has(k) && seen.add(k) }).map((only) => ({ o, only, mats }))
  })
  const hidden: Array<[THREE.Material, boolean]> = []
  const show = (): void => { for (const [m, v] of hidden.splice(0).reverse()) m.visible = v }
  try {
    for (const [o] of all) o.layers.mask = 0
    for (let i = 0; i < parts.length; i++) {
      const { o, only, mats } = parts[i]!
      if (!only.visible) continue
      o.layers.mask = mask.get(o)!
      for (const m of mats) if (m !== only) { hidden.push([m, m.visible]); m.visible = false }
      draw()
      show()
      o.layers.mask = 0
      await turn((i + 1) / parts.length)
    }
  } finally {
    show()
    for (const [o, m] of all) o.layers.mask = m
  }
  return parts.length
}
