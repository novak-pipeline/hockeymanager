/** The Overhead preset: the play and the net at its end are in the picture whatever its shape, and nothing of the building is over the ice. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as THREE from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { Arena } from '../arena'
import { FIXED_STAND } from './broadcast'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { MatchTimeline } from '../../render2d/timeline'
import { cameraFovFor, cameraTargetFor, clampSpeed, emaStep, normXtoWorld, overheadFraming, OVERHEAD_FOLLOW, softDeadzone, springStep } from '../math'
import { Director } from './director'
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
  // (both nets at once, the first version, made the men an eighth smaller than they had been at 110 ft: the far net gave way)
  it('has the men as big as from the old height in a 16 : 9 picture and wider', () => {
    for (const a of [16 / 9, 1.79, 2, 2.35, 2.6]) expect(overheadFraming(0, a).py, `${a}`).toBeLessThan(110.2)
  })
  it('has both blue lines and the circles behind them from centre ice, in every shape the match picture can have', () => {
    for (const a of SHAPES) {
      const [l, r] = edges(0, a)
      expect(l, `${a}`).toBeLessThan(-80)
      expect(r, `${a}`).toBeGreaterThan(80)
    }
  })
  it('has the net at the end the play is in from the blue line in, and the ice behind it when the play is there', () => {
    for (const a of SHAPES) for (const end of [1, -1]) {
      for (let x = 25; x <= 89; x += 4) {
        const [l, r] = edges(end * x, a)
        expect(end > 0 ? r : -l, `${a} at ${x}`).toBeGreaterThan(93)
      }
      const [l, r] = edges(end * 89, a)
      expect(end > 0 ? r : -l, `${a}`).toBeGreaterThan(100)
    }
  })
  it('has the rink from side to side, and stays low', () => {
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

describe('the overhead camera over a whole game', () => {
  it('keeps the puck in a 16 : 9 picture, also when it is cleared the length of the ice, and moves calmly', () => {
    const data = generateLeague({ seed: 3 }), T = data.league.teams
    const g = agentSimGame(data.teams.get(T[0]!)!, data.teams.get(T[1]!)!, (id: PlayerId): Player => data.players.get(id)!, { seed: 21 }).stream
    const tape = new MatchTimeline(g, () => true), stops = new Director(g, 'normal').game.stops, dt = 1 / 30, K = OVERHEAD_FOLLOW
    const puck = (t: number): number => normXtoWorld(tape.sampleAt(Math.min(t, tape.duration))?.puck.x ?? 0)
    let focus = 0, cam = { pos: 0, vel: 0 }, out = 0, n = 0, fastest = 0
    for (let t = 0; t < tape.duration; t += dt) {
      focus = clampSpeed(focus, emaStep(focus, softDeadzone(puck(t + K.aheadS), focus, 6), dt, K.tauX), dt, K.maxFocusSpeed)
      cam = springStep(cam, overheadFraming(focus, 16 / 9).px, dt, K.springHL)
      if (stops.some((q) => t >= q.from - 1 && t < q.to + 1)) continue // (the puck is carried to the next dot)
      n++
      if (Math.abs(puck(t) - cam.pos) > 80) out++
      fastest = Math.max(fastest, Math.abs(cam.vel))
    }
    // (following from behind, as it did while it hardly moved: 5% of the time)
    expect(out / n).toBeLessThan(0.002)
    expect(fastest).toBeLessThan(30)
  }, 60000)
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
  }, 90000)

  /** Down to the foot of the near boards, where skates and puck are, from the wide camera's stand: what lies in between, the seats' own shader-lowered rows left out ('stand-front-deck': it is cut there for this camera). */
  const nearSide = (x: number): THREE.Mesh[] => {
    const from = new THREE.Vector3(x * 0.8, FIXED_STAND.y, FIXED_STAND.z), to = new THREE.Vector3(x, 0.05, -42).sub(from)
    const ray = new THREE.Raycaster(from, to.clone().normalize(), 0, to.length()), out = new Set<THREE.Mesh>()
    arena.group.traverseVisible((o) => {
      if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) for (const h of ray.intersectObject(o, false)) if (h.point.z > -50) out.add(o)
    })
    return [...out]
  }
  it('lets the wide camera through to a man at the near boards: all that stands before him opens, or is glass', () => {
    let boxes = 0
    for (let x = -66; x <= 66; x += 3) {
      const keys = nearSide(x).map((m) => (m.material as THREE.Material).customProgramCacheKey())
      expect(keys.some((k) => k.startsWith('near-cut')), `the boards at ${x}`).toBe(true)
      for (const k of keys) expect(['near-cut', 'near-cut-lines', 'near-wall', 'near-desk', 'rink-glass', 'bench-glass', 'open-at-benches', 'stand-front-deck'], `${x}`).toContain(k)
      if (keys.some((k) => k === 'near-wall' || k === 'near-desk')) boxes++
    }
    expect(boxes).toBeGreaterThan(3)
  })
  it('draws the near side from the ice outwards, each part over what is behind it', () => {
    const at = nearSide(9).filter((m) => (m.material as THREE.Material).customProgramCacheKey().startsWith('near-')).sort((a, b) => a.renderOrder - b.renderOrder)
    expect(at.length).toBeGreaterThanOrEqual(4)
    const where = at.map((m) => { const from = new THREE.Vector3(7.2, FIXED_STAND.y, FIXED_STAND.z), to = new THREE.Vector3(9, 0.05, -42).sub(from); return new THREE.Raycaster(from, to.normalize()).intersectObject(m, false).at(-1)!.distance })
    for (let i = 1; i < where.length; i++) expect(where[i]!, `${where.map((d) => d.toFixed(2))}`).toBeLessThan(where[i - 1]! + 1e-3)
    // (the puck's and the carrier's rings are drawn at 1.6: before all of it)
    expect(at[0]!.renderOrder).toBeGreaterThan(1.6)
  })
})
