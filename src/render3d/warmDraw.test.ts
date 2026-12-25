import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { drawByKind, kindsOf } from './warmDraw'

const scene = (): { root: THREE.Scene; meshes: THREE.Mesh[] } => {
  const root = new THREE.Scene(), box = new THREE.BoxGeometry(), a = new THREE.MeshBasicMaterial(), b = new THREE.MeshBasicMaterial()
  const meshes = [new THREE.Mesh(box, a), new THREE.Mesh(box, a), new THREE.Mesh(box, b), new THREE.Mesh(box, b)]
  meshes[2]!.layers.enable(3)
  meshes[3]!.visible = false
  root.add(new THREE.PointLight(), ...meshes)
  return { root, meshes }
}

describe('the first draw, a piece at a time', () => {
  it('draws one of each kind alone, and every one of them once', async () => {
    const { root, meshes } = scene(), seen: number[][] = [], light = root.children[0]!
    const n = await drawByKind(root, () => { seen.push(meshes.map((m) => m.layers.mask)); expect(light.layers.mask).toBe(1) }, async () => undefined)
    expect(n).toBe(kindsOf(root).length)
    expect(seen).toEqual([[1, 0, 0, 0], [0, 0, 9, 0]])
  })
  it('draws a mesh of several materials one material at a time, and shows them all again', async () => {
    const m = [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()], root = new THREE.Scene(), seen: boolean[][] = []
    m[2]!.visible = false
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), m))
    await drawByKind(root, () => { seen.push(m.map((x) => x.visible)) }, async () => undefined)
    expect(seen).toEqual([[true, false, false], [false, true, false]])
    expect(m.map((x) => x.visible)).toEqual([true, true, false])
  })
  it('puts every layer back, also when the match is left half way', async () => {
    const { root, meshes } = scene()
    await expect(drawByKind(root, () => undefined, async () => { throw new Error('left') })).rejects.toThrow('left')
    expect(meshes.map((m) => m.layers.mask)).toEqual([1, 1, 9, 1])
  })
})
