import { expect, it } from 'vitest'
import { BoxGeometry, Group, Mesh, MeshDepthMaterial, MeshStandardMaterial, SkinnedMesh, Texture } from 'three'
import { ShadowDepth } from './shadowDepth'

it('gives each kind of solid caster its own depth material and leaves cut-outs alone', () => {
  const cast = <T extends Mesh>(m: T): T => { m.castShadow = true; return m }
  const geo = new BoxGeometry()
  const body = cast(new SkinnedMesh(geo, new MeshStandardMaterial({ map: new Texture() })))
  const other = cast(new SkinnedMesh(geo, new MeshStandardMaterial()))
  const stick = cast(new Mesh(geo, new MeshStandardMaterial()))
  const net = cast(new Mesh(geo, new MeshStandardMaterial({ alphaTest: 0.5 })))
  const glass = new Mesh(geo, new MeshStandardMaterial())
  const g = new Group().add(body, other, stick, net, glass)
  const d = new ShadowDepth()
  expect(d.assign(g)).toBe(3)
  expect(body.customDepthMaterial).toBeInstanceOf(MeshDepthMaterial)
  expect(other.customDepthMaterial).toBe(body.customDepthMaterial)
  expect(stick.customDepthMaterial).not.toBe(body.customDepthMaterial)
  expect(net.customDepthMaterial).toBeUndefined()
  expect(glass.customDepthMaterial).toBeUndefined()
  // three copies the drawn map onto it before every draw: a solid caster must not pick the texture up
  ;(body.customDepthMaterial as MeshDepthMaterial).map = new Texture()
  expect((body.customDepthMaterial as MeshDepthMaterial).map).toBeNull()
  expect(d.assign(g)).toBe(0)
})
