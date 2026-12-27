import { beforeAll, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { LEAN_ROOM, buildItem, makeKit, type ItemSpec } from './officeItems'

// the builders paint on canvases: a node run needs only something that takes the calls
beforeAll(() => {
  const ctx: unknown = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' ? () => ({ data: [] }) : () => ({ addColorStop: () => undefined })), set: () => true })
  const g = globalThis as unknown as { document?: unknown; Path2D?: unknown }
  g.Path2D ??= class { moveTo(): void {} lineTo(): void {} quadraticCurveTo(): void {} closePath(): void {} }
  g.document ??= { createElement: () => ({ width: 1, height: 1, getContext: () => ctx, style: {} }) }
})

const spec = (o: Partial<ItemSpec>): ItemSpec => ({
  id: 'x', slotId: 'top_00', model: 'photo', kind: 'draftPhoto', plaque: 'JONAH OKAFOR · 7TH OVERALL · 2027', card: '', seasonLabel: '2026–27',
  mount: 'lean', size: [0.06, 0.42, 0.463], ...o,
} as ItemSpec)

describe('things that lean on the back of a niche', () => {
  const kit = makeKit()
  for (const [name, s] of [['a photo', {}], ['a sheet of paper', { model: 'frame', kind: 'bigTrade' }], ['a retired sweater', { model: 'sweater', kind: 'retiredNumber', plaque: 'NO. 19 · TOMAS REHAK', badge: '19' }]] as const) {
    it(`${name} stands in front of the wall behind it, top to bottom`, () => {
      const g = buildItem(spec(s as Partial<ItemSpec>), kit)
      const b = new THREE.Box3().setFromObject(g)
      // front is +X: nothing may reach further back than the wall, or the wall covers the picture
      expect(b.min.x).toBeGreaterThanOrEqual(-LEAN_ROOM - 0.012)
      expect(b.max.y).toBeLessThan(0.47)
    })
  }
})
