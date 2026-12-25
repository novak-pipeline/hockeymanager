/** The Overhead preset: both nets and the play are in the picture whatever its shape, and nothing of the building is over the ice. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as THREE from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { Arena } from '../arena'
import { cameraFovFor, cameraTargetFor, overheadFraming } from '../math'
import { parsePeople } from '../people'

vi.mock('../people', async (real) => ({
  ...(await real<typeof import('../people')>()),
  // (the far fans' cards are painted on the graphics card: there is none here)
  bakePeopleCards: () => new Proxy({}, { get: (_o, k) => (k === 'then' ? undefined : new THREE.Texture()) }),
}))

const SHAPES = [4 / 3, 1.6, 16 / 9, 1.79, 2, 2.35, 2.6]
/** Where the picture's left and right edges cut the ice. */
const edges = (focusX: number, aspect: number): [number, number] => {
  const p = overheadFraming(focusX, aspect), half = p.py * Math.tan((cameraFovFor('overhead') * Math.PI) / 360) * aspect
  return [p.px - half, p.px + half]
}

describe('the overhead picture', () => {
  it('has both nets from centre ice, in every shape the match picture can have', () => {
    for (const a of SHAPES) {
      const [l, r] = edges(0, a)
      expect(l, `${a}`).toBeLessThan(-93)
      expect(r, `${a}`).toBeGreaterThan(93)
    }
  })
  it('has the ice behind the net when the play is there, and never loses the net at that end on the way', () => {
    for (const a of SHAPES) for (const end of [1, -1]) {
      for (let x = 0; x <= 89; x += 5) {
        const [l, r] = edges(end * x, a)
        expect(end > 0 ? r : -l, `${a} at ${x}`).toBeGreaterThan(93)
      }
      const [l, r] = edges(end * 89, a)
      expect(end > 0 ? r : -l, `${a}`).toBeGreaterThan(100)
    }
  })
  it('has the rink from side to side, and stays no higher than both nets need', () => {
    for (const a of SHAPES) {
      const p = overheadFraming(0, a)
      expect(p.py * Math.tan((cameraFovFor('overhead') * Math.PI) / 360)).toBeGreaterThan(42.5)
      if (a >= 16 / 9) expect(p.py).toBeLessThan(130)
    }
  })
  it('is the old picture where that already had the whole rink', () => {
    expect(overheadFraming(40, 2.35)).toEqual(cameraTargetFor('overhead', 40))
    expect(overheadFraming(40, 2.35).py).toBe(110)
  })
})

describe('the building seen from the overhead camera', () => {
  let arena: Arena
  beforeAll(async () => {
    const pen: unknown = new Proxy({} as Record<string, unknown>, {
      get: (o, k: string) => o[k] ?? ((...a: number[]) => {
        if (k === 'getImageData' || k === 'createImageData') {
          const [w, h] = k === 'getImageData' ? [a[2]!, a[3]!] : [a[0]!, a[1]!]
          return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }
        }
        return { addColorStop: () => {}, setTransform: () => {}, width: 10 }
      }),
      set: (o, k: string, v) => { o[k] = v; return true },
    })
    vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) })
    const bare = Arena.prototype as unknown as { buildEnvironment: () => unknown }
    vi.spyOn(bare, 'buildEnvironment').mockReturnValue({ texture: new THREE.Texture(), dispose: () => {} })
    const file = readFileSync(join(__dirname, '..', 'assets', 'people.bin'))
    const people = (await parsePeople(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer))!
    const card = { capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer
    arena = new Arena(card, { home: 0x7a1f2b, away: 0xffffff }, { people, concrete: null, metal: null })
    arena.group.updateMatrixWorld(true)
  }, 60000)
  afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

  /** The parts between the camera and a man's head, over a grid of the ice. */
  const inTheWay = (aspect: number, focusX: number): string[] => {
    const p = overheadFraming(focusX, aspect), from = new THREE.Vector3(p.px, p.py, p.pz), ray = new THREE.Raycaster(), out = new Set<string>()
    const parts: THREE.Mesh[] = []
    arena.group.traverseVisible((o) => { if (o instanceof THREE.Mesh) parts.push(o) })
    for (let x = -96; x <= 96; x += 12) for (let z = -39; z <= 39; z += 6.5) {
      if (Math.hypot(Math.max(0, Math.abs(x) - 72), Math.max(0, Math.abs(z) - 14.5)) > 26) continue // (the round corners)
      const to = new THREE.Vector3(x, 6.3, z).sub(from), d = to.length()
      ray.set(from, to.normalize())
      ray.far = d
      for (const m of parts) for (const h of ray.intersectObject(m, false)) out.add(`${m.geometry.type} at ${h.point.toArray().map((q) => q.toFixed(0)).join(', ')}`)
    }
    return [...out]
  }

  it('would hide the ice with the roof up: this test can see it', () => {
    arena.setCeilingVisible(true)
    expect(inTheWay(16 / 9, 0).length).toBeGreaterThan(5)
  })
  it('has nothing between the camera and the men, in any shape of picture and at either end', () => {
    arena.setCeilingVisible(false)
    for (const a of [4 / 3, 16 / 9, 2.35]) for (const x of [-89, 0, 89]) expect(inTheWay(a, x), `${a} at ${x}`).toEqual([])
  })
})
