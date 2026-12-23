/**
 * One depth material per kind of solid shadow caster (skinned / still / instanced), instead of three's single shared one.
 * Drawing bodies and sticks in turn made that one swap its shader about 57 times a frame, looking each program up again
 * (about 1 ms of a 16.7 ms frame, 2026-12-23). The shadows are the same. Cut-out casters (the net, the crowd) keep three's own.
 */
import { InstancedMesh, MeshDepthMaterial, type Material, type Mesh, type Object3D, SkinnedMesh } from 'three'

/** A solid caster's shadow needs no texture; three copies the drawn material's map onto the depth material every draw. */
function solidDepth(): MeshDepthMaterial {
  const m = new MeshDepthMaterial()
  Object.defineProperty(m, 'map', { get: () => null, set: () => {}, configurable: true })
  return m
}

const cutOut = (m: Material): boolean => {
  const k = m as Material & { displacementMap?: unknown }
  return m.alphaTest > 0 || m.alphaToCoverage || !!k.displacementMap || (m.clippingPlanes?.length ?? 0) > 0
}

export class ShadowDepth {
  private readonly kinds = new Map<string, MeshDepthMaterial>()

  /** Give every solid shadow caster under `root` its kind's material. Returns how many were set. */
  assign(root: Object3D): number {
    let n = 0
    root.traverse((o) => {
      const mesh = o as Mesh
      if (!mesh.isMesh || !mesh.castShadow || mesh.customDepthMaterial) return
      if ([mesh.material].flat().some(cutOut)) return
      const kind = `${o instanceof SkinnedMesh}|${o instanceof InstancedMesh}|${Object.keys(mesh.geometry.morphAttributes).length > 0}`
      let m = this.kinds.get(kind)
      if (!m) this.kinds.set(kind, (m = solidDepth()))
      mesh.customDepthMaterial = m
      n++
    })
    return n
  }

  dispose(): void {
    for (const m of this.kinds.values()) m.dispose()
    this.kinds.clear()
  }
}
