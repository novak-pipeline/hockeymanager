/** The Overhead preset: the play and the net at its end are in the picture whatever its shape, and nothing of the building is over the ice. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as THREE from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { Arena } from '../arena'
import { FIXED_STAND } from './broadcast'
import { generateLeague } from '@data/generate'
import { playAbsT, type Player, type PlayerId } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { MatchTimeline } from '../../render2d/timeline'
import { cameraFovFor, normXtoWorld, normYtoWorld, overheadFraming } from '../math'
import { OverheadPath } from './overhead'
import { deadWindowsOf } from './stoppages'
import { parsePeople } from '../people'

vi.mock('../people', async (real) => ({
  ...(await real<typeof import('../people')>()),
  // (the far fans' cards are painted on the graphics card: there is none here)
  bakePeopleCards: () => new Proxy({}, { get: (_o, k) => (k === 'then' ? undefined : new THREE.Texture()) }),
}))

const SHAPES = [4 / 3, 1.6, 16 / 9, 1.79, 2, 2.35, 2.6]
const game = (seed: number) => {
  const data = generateLeague({ seed }), T = data.league.teams
  return agentSimGame(data.teams.get(T[0]!)!, data.teams.get(T[1]!)!, (id: PlayerId): Player => data.players.get(id)!, { seed: seed * 7 }).stream
}
/** The overhead camera for this, ready to look through. */
const lens = (focusX: number, focusZ: number, more: number, aspect: number): THREE.PerspectiveCamera => {
  const p = overheadFraming(focusX, aspect, focusZ, more), cam = new THREE.PerspectiveCamera(cameraFovFor('overhead'), aspect, 1, 500)
  cam.up.set(0, 0, 1)
  cam.position.set(p.px, p.py, p.pz)
  cam.lookAt(p.lx, p.ly, p.lz)
  cam.updateMatrixWorld()
  return cam
}
const seen = (cam: THREE.PerspectiveCamera, x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z).project(cam)

// (until 2026-12-25 it looked straight down from 110 ft and had the rink from side to side: a man was a helmet with a stick, and
// Max, the hunter and we all found the men too small. These rules replace the ones for that picture)
describe('the overhead picture', () => {
  it('shows a man as a man: twice as tall in the picture as from straight above at 110 ft, at least', () => {
    const cam = lens(0, 0, 0, 16 / 9), tall = seen(cam, 0, 6.2, 0).y - seen(cam, 0, 0, 0).y
    const old = 2.4 / (110 * Math.tan((45 * Math.PI) / 360)) // (his shoulders and chest from above, ft)
    expect(tall).toBeGreaterThan(2 * old)
  })
  it('leans in a little: nobody hides the man a stick behind him', () => {
    const cam = lens(0, 0, 0, 16 / 9)
    expect(seen(cam, 0, 6.2, 0).y).toBeLessThan(seen(cam, 0, 1, 7).y)
  })
  it('has the whole zone in the picture when the play is in it, in every shape the match picture can have', () => {
    for (const a of SHAPES) for (const end of [1, -1]) {
      const cam = lens(end * 75, 0, 0, a)
      for (const x of [27, 99]) expect(Math.abs(seen(cam, end * x, 0, 0).x), `${a} ${x}`).toBeLessThan(1)
    }
  })
})

describe('the overhead camera over a whole game', () => {
  it('keeps the puck and the head of the man with it in the picture, also when it is cleared the length of the ice, and moves calmly', () => {
    const g = game(3), tape = new MatchTimeline(g, () => true), dead = deadWindowsOf(g), path = new OverheadPath(tape, dead, []), dt = 1 / 15
    let n = 0, out = 0, slow = 0, was: number | null = null, turns = 0, way = 0
    for (let t = 5; t < tape.duration - 5; t += dt) {
      if (dead.some((d) => t >= d.from && t < d.to)) { was = null; continue }
      const a = path.at(t), cam = lens(a.x, a.z, a.more, 16 / 9), s = tape.sampleAt(t)!, x = normXtoWorld(s.puck.x), z = normYtoWorld(s.puck.y)
      const p = seen(cam, x, 0, z), h = seen(cam, x, 6.5, z)
      n++
      if (Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(h.x), Math.abs(h.y)) > 1) out++
      if (was !== null) {
        const v = (cam.position.x - was) / dt
        if (Math.abs(v) < 26) slow++
        if (Math.abs(v) > 2) { if (way && Math.sign(v) !== way) turns++; way = Math.sign(v) }
      }
      was = cam.position.x
    }
    // (measured over three games: out 0.02 to 0.04%, slower than 27 ft/s for 95% of the time, 14 to 20 changes of direction a minute)
    expect(out / n).toBeLessThan(0.002)
    expect(slow / n).toBeGreaterThan(0.93)
    expect(turns / ((n * dt) / 60)).toBeLessThan(24)
  }, 120000)
  it('is with the scorer after a goal, then goes to the next draw, and never jumps', () => {
    const g = game(12), tape = new MatchTimeline(g, () => true), dead = deadWindowsOf(g)
    const goals = g.flatMap((e) => (e.type === 'goal' ? [{ t: playAbsT(e), scorer: e.scorer as string }] : [])).slice(0, 3)
    expect(goals.length).toBeGreaterThan(0)
    const path = new OverheadPath(tape, dead, goals)
    for (const q of goals) {
      const s = tape.sampleAt(q.t + 5)!, h = s.homeIds!.findIndex((k) => (k as string) === q.scorer), i = s.awayIds!.findIndex((k) => (k as string) === q.scorer), a = path.at(q.t + 5)
      expect(Math.abs(a.x - normXtoWorld((h >= 0 ? s.home[h] : s.away[i])!.x))).toBeLessThan(15)
      for (let t = q.t - 3, last = path.at(t).x; t < q.t + 25; t += 1 / 30) { const x = path.at(t).x; expect(Math.abs(x - last), `${t - q.t}`).toBeLessThan(4); last = x }
    }
  }, 120000)
})

describe('the building seen from the overhead camera', () => {
  let arena: Arena, late: Arena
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
    const bare = Arena as unknown as { buildEnvironment: () => unknown }
    vi.spyOn(bare, 'buildEnvironment').mockReturnValue({ texture: new THREE.Texture(), dispose: () => {} })
    const file = readFileSync(join(__dirname, '..', 'assets', 'people.bin'))
    const people = (await parsePeople(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer))!
    const card = { capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer
    arena = new Arena(card, { home: 0x7a1f2b, away: 0xffffff }, { people, concrete: null, metal: null })
    late = new Arena(card, { home: 0x7a1f2b, away: 0xffffff }, { people, concrete: null, metal: null }, undefined, null, true)
    arena.group.updateMatrixWorld(true)
  }, 60000)
  afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

  /** The parts between the camera and a man's head, over a grid of the ice. */
  const inTheWay = (aspect: number, focusX: number, above?: number): string[] => {
    const p = overheadFraming(focusX, aspect), from = above ? new THREE.Vector3(focusX, above, 0) : new THREE.Vector3(p.px, p.py, p.pz), ray = new THREE.Raycaster(), out = new Set<string>()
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

  it('can be built with the people still at the doors (the office window), and is the same house once they are in', () => {
    const count = (a: Arena): number => { let n = 0; a.group.traverse((o) => { if (o instanceof THREE.InstancedMesh) n += o.count; else if (o instanceof THREE.Mesh) n++ }); return n }
    const full = count(arena)
    expect(count(late)).toBeLessThan(full)
    expect(late.raiseCrowd()).toBe(true)
    expect(count(late)).toBe(full)
    expect(late.raiseCrowd()).toBe(false) // (only once)
    expect(arena.raiseCrowd()).toBe(false) // (a match has them from the start)
  })

  // (from the old height: the camera is under the roof now)
  it('would hide the ice from above the roof: this test can see it', () => {
    arena.setCeilingVisible(true)
    expect(inTheWay(16 / 9, 0, 110).length).toBeGreaterThan(5)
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
