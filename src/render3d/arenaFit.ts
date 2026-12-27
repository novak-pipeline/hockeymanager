/**
 * What stands round the ice besides the wall and the seats: the benches' and boxes' fittings, the timekeepers' table, the
 * photographers' places, the aisles with their lit steps and rails, the ways in through the stands, and the staff at work
 * there (people.ts draws them). Plain geometry in a few merged or instanced draws; arena.ts places the seats round it.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RINK_CORNER_R, RINK_HALF_L, RINK_HALF_W } from './iceCanvas'
import type { PeoplePose } from './people'
import { type CrowdPerson, STAIRS, WALKER } from './crowdImpostor'
import { mulberry32 } from './rng'
import type { StandLight } from './standLight'
import { outlineLength, rinkOutline, stationsAlong, sweepProfile, type ProfilePoint } from './rinkShape'
import { drawLogo, type LogoImage } from './textures'

/** The boards' line, and a wall or a step swept round it. */
export const OUTLINE = rinkOutline(RINK_HALF_L, RINK_HALF_W, RINK_CORNER_R, 14)
export function sweptMesh(profile: ProfilePoint[], mat: THREE.Material, offset = 0, uPeriod = 1): THREE.Mesh {
  const out = offset === 0 ? OUTLINE : rinkOutline(RINK_HALF_L + offset, RINK_HALF_W + offset, RINK_CORNER_R + offset, 14)
  const sw = sweepProfile(out, profile, uPeriod)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(sw.positions, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(sw.uvs, 2))
  g.setIndex(new THREE.BufferAttribute(sw.indices, 1))
  g.computeVertexNormals()
  return new THREE.Mesh(g, mat)
}

/** Aisles up the stands: x on the long sides, the angle in the corners (deg), z on the ends. */
const AISLE = { x: [-66, -44, -22, 0, 22, 44, 66], deg: [30, 62], z: [-11, 11], halfFt: 1.7 } as const
/** Ways in, through the lower bowl and the upper: at these places, from this row, this many rows, this wide and high (ft). */
const PORTALS = [{ x: [-44, 44], z: [0], row: 9, rows: 5, halfFt: 4.4, high: 7.2 }, { x: [-66, -22, 22, 66], z: [0], row: 4, rows: 4, halfFt: 4, high: 7 }] as const

interface Stand { x: number; z: number; nx: number; nz: number }
/** How far along the wall from the nearest aisle's middle a seat is (ft, signed), and which aisle: sides, corners, ends. */
function off(x: number, z: number, xs: readonly number[], degs: readonly number[], zs: readonly number[]): number {
  const cx = RINK_HALF_L - RINK_CORNER_R, cz = RINK_HALF_W - RINK_CORNER_R
  const best = (v: number, list: readonly number[]): number => list.reduce((b, q) => (Math.abs(v - q) < Math.abs(b) ? v - q : b), 1e3)
  if (Math.abs(x) <= cx) return best(x, xs)
  if (Math.abs(z) <= cz) return best(z, zs)
  const dx = Math.abs(x) - cx, dz = Math.abs(z) - cz, r = Math.hypot(dx, dz)
  return degs.reduce((b, a) => { const v = (Math.atan2(dz, dx) - (a * Math.PI) / 180) * r; return Math.abs(v) < Math.abs(b) ? v : b }, 1e3)
}
export const inAisle = (x: number, z: number): boolean => Math.abs(off(x, z, AISLE.x, AISLE.deg, AISLE.z)) < AISLE.halfFt
export const inPortal = (x: number, z: number, row: number, tier = 0): boolean => {
  const p = PORTALS[tier]!
  return row >= p.row - 1 && row < p.row + p.rows && z > -30 && Math.abs(off(x, z, p.x, [], p.z)) < p.halfFt
}

/** Every place an aisle crosses a line `o` ft out from the boards. */
function aisleStands(o: number): Stand[] {
  const out: Stand[] = [], cx = RINK_HALF_L - RINK_CORNER_R, cz = RINK_HALF_W - RINK_CORNER_R, r = RINK_CORNER_R + o
  for (const s of [-1, 1]) {
    for (const x of AISLE.x) out.push({ x, z: s * (RINK_HALF_W + o), nx: 0, nz: s })
    for (const z of AISLE.z) out.push({ x: s * (RINK_HALF_L + o), z, nx: s, nz: 0 })
    for (const t of [-1, 1]) for (const d of AISLE.deg) {
      const a = (d * Math.PI) / 180, nx = s * Math.cos(a), nz = t * Math.sin(a)
      out.push({ x: s * cx + nx * r, z: t * cz + nz * r, nx, nz })
    }
  }
  return out
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number, turn = 0): THREE.BufferGeometry => {
  const g = new THREE.BoxGeometry(w, h, d)
  if (turn) g.rotateY(turn)
  return g.translate(x, y, z)
}
const merged = (list: THREE.BufferGeometry[], m: THREE.Material): THREE.Mesh => {
  const mesh = new THREE.Mesh(mergeGeometries(list)!, m)
  for (const g of list) g.dispose()
  return mesh
}

export interface Tier { o0: number; y0: number; rows: number; depth: number; rise: number }

/**
 * Aisle steps with a lit edge, a handrail up the middle, and the ways in. `drop` = the shader line that lowers the near
 * bowl under the wide camera (crowdImpostor.ts NEAR_ROWS), so the steps go down with their rows.
 */
export function buildAisles(tiers: readonly Tier[], nearRows: string, light: StandLight): THREE.Group {
  const g = new THREE.Group()
  const SINK = 'transformed.y -= nearDrop(instanceMatrix[3].xyz, cameraPosition);'
  const steps: Array<{ s: Stand; y: number }> = [], rails: Array<{ s: Stand; y: number }> = []
  for (const t of tiers) for (let r = 0; r < t.rows; r++) for (const half of [0, 1]) {
    const o = t.o0 + r * t.depth + half * t.depth * 0.5
    for (const s of aisleStands(o + t.depth * 0.25)) {
      if (inPortal(s.x, s.z, r, tiers.indexOf(t))) continue
      steps.push({ s, y: t.y0 + (r + 1) * t.rise + half * t.rise * 0.5 - t.rise * 0.5 })
      if (half === 0 && r % 2 === 0) rails.push({ s, y: t.y0 + (r + 1) * t.rise })
    }
  }
  const put = (geo: THREE.BufferGeometry, m: THREE.Material, list: typeof steps, dy: number, dout: number): void => {
    const im = new THREE.InstancedMesh(geo, m, list.length), M = new THREE.Matrix4()
    list.forEach(({ s, y }, i) => im.setMatrixAt(i, M.makeRotationY(Math.atan2(s.nx, s.nz)).setPosition(s.x + s.nx * dout, y + dy, s.z + s.nz * dout)))
    im.frustumCulled = false
    g.add(im)
  }
  put(new THREE.BoxGeometry(AISLE.halfFt * 2 - 0.3, 0.62, 1.4), light.surface({ color: 0x64676c }, 'aisle', nearRows, SINK), steps, 0.32, 0)
  // the strip along each step's edge: seen, never a lamp (it stays on in a dark house)
  const edge = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.17, 0.1), fog: false })
  edge.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${nearRows}`).replace('#include <project_vertex>', `${SINK}\n#include <project_vertex>`) }
  edge.customProgramCacheKey = () => 'aisle-edge'
  put(new THREE.BoxGeometry(AISLE.halfFt * 2 - 0.4, 0.05, 0.1), edge, steps, 0.64, -0.66)
  const rail = mergeGeometries([box(0.09, 2.7, 0.09, 0, 1.4, 0), box(0.1, 0.1, 5.6, 0, 0, 0).rotateX(-Math.atan2(1.25, 2.8)).translate(0, 2.85, 0)])!
  put(rail, light.surface({ color: 0x9aa0a7 }, 'aisle', nearRows, SINK), rails, 0, 0)

  // the ways in: a concrete mouth with light down the corridor
  const conc: THREE.BufferGeometry[] = [], lit: THREE.BufferGeometry[] = [], railing: THREE.BufferGeometry[] = []
  for (const [ti, P] of PORTALS.entries()) for (const m of [...P.x.map((x): Stand => ({ x, z: RINK_HALF_W, nx: 0, nz: 1 })), ...[-1, 1].map((s): Stand => ({ x: s * RINK_HALF_L, z: 0, nx: s, nz: 0 }))]) {
    const t = tiers[ti]!, o = t.o0 + (P.row - 1) * t.depth, y = t.y0 + (P.row - 1) * t.rise + t.rise, H = P.high, W = P.halfFt * 2, D = P.rows * t.depth + t.depth, turn = Math.atan2(m.nx, m.nz)
    const at = (list: THREE.BufferGeometry[], w: number, h: number, d: number, side: number, up: number, out: number): void => {
      list.push(box(w, h, d, side, y + up, o + out).applyMatrix4(new THREE.Matrix4().makeRotationY(turn)).translate(m.x, 0, m.z))
    }
    at(conc, 0.7, H, D, -W / 2, H / 2, D / 2); at(conc, 0.7, H, D, W / 2, H / 2, D / 2)
    at(conc, W, 1.1, D, 0, H, D / 2); at(conc, W, 0.3, D, 0, 0, D / 2)
    at(lit, W - 0.7, H - 0.9, 0.1, 0, H / 2 - 0.3, D * 0.55)
    for (const sx of [-W / 2, W / 2]) at(railing, 0.08, 0.08, D, sx, H + 3.1, D / 2)
    at(railing, W, 0.08, 0.08, 0, H + 3.1, 0.1); at(railing, W, 0.08, 0.08, 0, H + 1.9, 0.1)
    for (let k = 0; k <= 4; k++) at(railing, 0.07, 2.7, 0.07, -W / 2 + (k * W) / 4, H + 1.8, 0.1)
  }
  g.add(merged(conc, light.surface({ color: 0x83868a }, 'plain')))
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')!, gr = x.createLinearGradient(0, 0, 0, 64)
  gr.addColorStop(0, '#caa877'); gr.addColorStop(0.18, '#7d6446'); gr.addColorStop(1, '#241d16')
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64)
  // somebody on his way back to his seat
  x.fillStyle = '#0c0b0c'; x.fillRect(38, 26, 9, 38); x.beginPath(); x.arc(42.5, 21, 4.6, 0, 7); x.fill()
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  g.add(merged(lit, light.lamp(new THREE.MeshBasicMaterial({ map, color: new THREE.Color(0.55, 0.55, 0.55), fog: false }), 0.3)))
  g.add(merged(railing, light.surface({ color: 0xb9bec4 }, 'plain')))
  return g
}

/** Behind the last row of the lower bowl: a walkway, and over it a row of suites with their lamps on low. `o`, `y`: where the last row ends. */
export function buildConcourse(o: number, y: number, light: StandLight): THREE.Group {
  const g = new THREE.Group()
  g.add(sweptMesh([{ o, y }, { o: 64.9, y }], light.surface({ color: 0x4a4d52, side: THREE.DoubleSide }, 'plain')))
  // one picture, 96 ft of wall: eight rooms, no two lit alike, people standing at the counters
  const c = document.createElement('canvas')
  c.width = 1536
  c.height = 128
  const x = c.getContext('2d')!, rng = mulberry32(0x5e17e)
  x.fillStyle = '#07080a'
  x.fillRect(0, 0, 1536, 128)
  for (let i = 0; i < 8; i++) {
    const l = i * 192 + 7, w = 178, lit = 0.25 + rng() * 0.75, warm = 26 + rng() * 14
    const gr = x.createLinearGradient(0, 8, 0, 112)
    gr.addColorStop(0, `hsl(${warm},38%,${10 + 24 * lit}%)`)
    gr.addColorStop(1, `hsl(${warm},34%,${4 + 9 * lit}%)`)
    x.fillStyle = gr
    x.fillRect(l, 10, w, 102)
    for (let k = 0; k < 3; k++) { x.fillStyle = `hsla(${warm + 8},60%,72%,${0.6 * lit})`; x.fillRect(l + 28 + k * 58, 14, 9, 3) }
    if (rng() < 0.6) { x.fillStyle = 'rgba(70,95,130,.75)'; x.fillRect(l + 20 + rng() * 100, 34, 38, 22) }
    for (let k = 0; k < 5; k++) {
      const px = l + 14 + rng() * (w - 28), h = 48 + rng() * 14
      x.fillStyle = `rgba(6,7,9,${0.75 + rng() * 0.25})`
      x.beginPath(); x.roundRect(px - 9, 112 - h, 18, h, 7); x.fill()
      x.beginPath(); x.arc(px, 112 - h - 6, 6.4, 0, 7); x.fill()
    }
    x.fillStyle = '#0a0b0d'
    x.fillRect(l + w / 2 - 1.5, 10, 3, 102)
  }
  x.fillStyle = '#0c0e11'
  x.fillRect(0, 100, 1536, 28)
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = THREE.RepeatWrapping
  map.anisotropy = 8
  g.add(sweptMesh([{ o: 64.9, y }, { o: 64.9, y: 33.4 }], light.lamp(new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, fog: false, color: new THREE.Color(1, 1, 1) }), 0.3), 0, 96))
  return g
}

/**
 * What closes the bowl over its last row: the upper concourse, open to the seats, with people walking and the stands lit
 * behind them; a floor on columns over it; and on that a glazed row of suites and press desks. One picture and three draws.
 */
const TOP = { o: 119, foot: 66, floor: 75.4, head: 84 } as const
export function buildTopDeck(light: StandLight): THREE.Group {
  const g = new THREE.Group(), c = document.createElement('canvas'), W = c.width = 2048, H = c.height = 256
  const x = c.getContext('2d')!, rng = mulberry32(0x70bdec), F = 122 // (F: where the upper floor is in the picture; 16 px a foot along)
  const man = (px: number, foot: number, h: number, colour: string): void => {
    x.fillStyle = colour
    x.beginPath(); x.roundRect(px - h * 0.14, foot - h * 0.86, h * 0.28, h * 0.86, h * 0.08); x.fill()
    x.beginPath(); x.arc(px, foot - h * 0.92, h * 0.08, 0, 7); x.fill()
  }
  const cloth = ['#15171b', '#20242b', '#2c2620', '#33302e', '#1b2230', '#3a3d42']
  // the concourse: a warm wall, a counter with its board lit in every other bay, doors in the rest
  for (let i = 0; i < 8; i++) {
    const l = i * 256, lit = 0.65 + rng() * 0.35, gr = x.createLinearGradient(0, F, 0, H)
    gr.addColorStop(0, `hsl(34,26%,${46 * lit}%)`); gr.addColorStop(1, `hsl(30,18%,${20 * lit}%)`)
    x.fillStyle = gr
    x.fillRect(l, F, 256, H - F)
    if (i % 2) {
      x.fillStyle = '#17191d'; x.fillRect(l + 40, F + 30, 176, 74)
      x.fillStyle = `hsl(38,48%,${62 * lit}%)`; x.fillRect(l + 48, F + 34, 160, 18)
      for (let k = 0; k < 4; k++) { x.fillStyle = 'rgba(30,26,22,.7)'; x.fillRect(l + 54 + k * 40, F + 39, 28, 2); x.fillRect(l + 54 + k * 40, F + 44, 20, 2) }
      x.fillStyle = `hsl(32,30%,${30 * lit}%)`; x.fillRect(l + 48, F + 54, 160, 36)
    } else for (const d of [52, 156]) { x.fillStyle = '#24272c'; x.fillRect(l + d, F + 36, 44, 98); x.fillStyle = 'rgba(255,255,255,.1)'; x.fillRect(l + d + 21, F + 36, 2, 98) }
    for (let k = 0; k < 6; k++) { x.fillStyle = `hsla(42,45%,82%,${0.75 * lit})`; x.fillRect(l + 14 + k * 42, F + 5, 18, 4) }
    for (let k = 0; k < 7; k++) man(l + rng() * 256, H, 78 + rng() * 14, cloth[Math.floor(rng() * cloth.length)]!)
  }
  // over it: two suites, then a press bay, and so on, behind glass
  for (let i = 0; i < 16; i++) {
    const l = i * 128 + 4, w = 120, press = i % 8 > 4, lit = press ? 0.6 : 0.35 + rng() * 0.65, gr = x.createLinearGradient(0, 6, 0, F - 12)
    const hue = press ? 210 : 32 + rng() * 10, sat = press ? 8 : 27
    gr.addColorStop(0, `hsl(${hue},${sat}%,${42 * lit}%)`); gr.addColorStop(1, `hsl(${hue},${sat}%,${17 * lit}%)`)
    x.fillStyle = gr
    x.fillRect(l, 6, w, F - 18)
    for (let k = 0; k < 3; k++) { x.fillStyle = `hsla(${press ? 200 : 40},50%,84%,${0.8 * lit})`; x.fillRect(l + 16 + k * 36, 11, 12, 3) }
    if (!press && rng() < 0.6) { x.fillStyle = '#5b7ea6'; x.fillRect(l + 14 + rng() * 60, 28, 30, 17) }
    for (let k = 0; k < (press ? 4 : 5); k++) {
      const px = press ? l + 17 + k * 29 : l + 10 + rng() * (w - 20)
      man(px, F - 10, press ? 54 : 58 + rng() * 14, cloth[Math.floor(rng() * cloth.length)]!)
      if (press) { x.fillStyle = '#8fb0cf'; x.fillRect(px + 8, F - 38, 10, 7) }
    }
    x.fillStyle = 'rgba(190,215,235,.07)'
    x.beginPath(); x.moveTo(l + 30, 6); x.lineTo(l + 70, 6); x.lineTo(l + 40, F - 12); x.lineTo(l, F - 12); x.fill()
    x.fillStyle = '#101216'; x.fillRect(l, F - 28, w, 16) // the counter
    x.fillStyle = '#2b2f36'; x.fillRect(l - 4, 0, 5, F)
  }
  x.fillStyle = '#2b2f36'; x.fillRect(0, 0, W, 6); x.fillRect(0, F - 12, W, 12)
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = THREE.RepeatWrapping
  map.anisotropy = 8
  const round = outlineLength(rinkOutline(RINK_HALF_L + TOP.o, RINK_HALF_W + TOP.o, RINK_CORNER_R + TOP.o, 14))
  g.add(sweptMesh([{ o: 0, y: TOP.foot }, { o: 0, y: TOP.head }], light.lamp(new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, fog: false }), 0.3), TOP.o, round / Math.round(round / 128)))
  // the floor between them, with its front edge, and the wall's own cap; the way behind the last row
  g.add(sweptMesh([{ o: 113.6, y: TOP.foot }, { o: TOP.o, y: TOP.foot }], light.surface({ color: 0x4a4d52, side: THREE.DoubleSide }, 'plain')))
  const edge = light.surface({ color: 0x737982, side: THREE.DoubleSide }, 'plain')
  g.add(sweptMesh([{ o: TOP.o, y: TOP.floor - 0.4 }, { o: 115.6, y: TOP.floor - 0.4 }, { o: 115.6, y: TOP.floor + 1.1 }, { o: TOP.o, y: TOP.floor + 1.1 }], edge))
  g.add(sweptMesh([{ o: TOP.o, y: TOP.head }, { o: 117.4, y: TOP.head }, { o: 117.4, y: TOP.head + 1.6 }, { o: 121, y: TOP.head + 1.6 }], edge))
  const at = stationsAlong(rinkOutline(RINK_HALF_L + 116.2, RINK_HALF_W + 116.2, RINK_CORNER_R + 116.2, 14), 24, 0), M = new THREE.Matrix4()
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.55, 0.55, TOP.floor - TOP.foot, 10), edge, at.length)
  at.forEach((s, i) => posts.setMatrixAt(i, M.makeTranslation(s.x, (TOP.floor + TOP.foot) / 2, s.z)))
  posts.frustumCulled = false
  g.add(posts)
  return g
}

/** The front of the upper deck: a low wall on the ribbon board's edge and a rail over it. */
export function buildParapet(light: StandLight): THREE.Group {
  const g = new THREE.Group(), steel = light.surface({ color: 0x9aa0a7, side: THREE.DoubleSide }, 'plain')
  g.add(sweptMesh([{ o: 70.9, y: 37.8 }, { o: 70.9, y: 39.9 }, { o: 71.4, y: 39.9 }, { o: 71.4, y: 37.8 }], light.surface({ color: 0x53575e, side: THREE.DoubleSide }, 'plain')))
  for (const y of [40.9, 41.9]) g.add(sweptMesh([{ o: 71.1, y }, { o: 71.1, y: y + 0.14 }], steel))
  const at = stationsAlong(rinkOutline(RINK_HALF_L + 71.1, RINK_HALF_W + 71.1, RINK_CORNER_R + 71.1, 14), 6, 0)
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 2.2, 0.14), steel, at.length), M = new THREE.Matrix4()
  at.forEach((s, i) => posts.setMatrixAt(i, M.makeTranslation(s.x, 41, s.z)))
  posts.frustumCulled = false
  g.add(posts)
  return g
}

/** The roof over the steel: ribbed metal deck, brightest over the ice, which lights it from below, and the air ducts under it. */
export function buildRoofDeck(light: StandLight): THREE.Group {
  const g = new THREE.Group(), c = document.createElement('canvas')
  c.width = 1024
  c.height = 512
  const x = c.getContext('2d')!, glow = x.createRadialGradient(512, 256, 40, 512, 256, 512)
  glow.addColorStop(0, '#3b4048'); glow.addColorStop(0.45, '#262a31'); glow.addColorStop(1, '#101217')
  x.fillStyle = glow
  x.fillRect(0, 0, 1024, 512)
  for (let i = 0; i < 1024; i += 8) { x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(i, 0, 3, 512) }
  for (let i = 0; i < 512; i += 48) { x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, i, 1024, 3) }
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const deck = new THREE.Mesh(new THREE.PlaneGeometry(420, 330).rotateX(Math.PI / 2).translate(0, 104.4, 0), light.lamp(new THREE.MeshBasicMaterial({ map, fog: false })))
  const ducts: THREE.BufferGeometry[] = []
  for (const z of [-56, 56, -84, 84]) {
    ducts.push(new THREE.CylinderGeometry(2.3, 2.3, 300, 14, 1, true).rotateZ(Math.PI / 2).translate(0, 98.6, z))
    for (let k = -5; k <= 5; k++) ducts.push(new THREE.CylinderGeometry(2.5, 2.5, 0.5, 14, 1, true).rotateZ(Math.PI / 2).translate(k * 27, 98.6, z))
  }
  g.add(deck, merged(ducts, light.surface({ color: 0x8d949c }, 'plain')))
  return g
}

/**
 * The front wall of the lower bowl behind the benches and the penalty boxes, where nobody sits at the glass: dark panels, a
 * stripe and the name in the home club's colours, a rail over it. It covers the bare slope up to the first row. Not there for
 * the wide camera on its own side: the rows are lower then.
 */
export class FrontWall {
  readonly group = new THREE.Group()
  private readonly canvas = document.createElement('canvas')
  private readonly map: THREE.CanvasTexture
  constructor(light: StandLight) {
    this.canvas.width = 1024
    this.canvas.height = 112
    this.map = new THREE.CanvasTexture(this.canvas)
    this.map.colorSpace = THREE.SRGBColorSpace
    this.map.wrapS = THREE.RepeatWrapping
    this.map.anisotropy = 8
    const only = `if (!(vStand.z > 30.0 && abs(vStand.x) < 43.4) && !(vStand.z < -40.0 && abs(vStand.x) < 15.5 && !(cameraPosition.z < -60.0 && abs(cameraPosition.y) > 28.0))) discard;`
    this.group.add(sweptMesh([{ o: 8.6, y: 3.6 }, { o: 8.6, y: 7.1 }], light.surface({ map: this.map, side: THREE.DoubleSide }, 'front-wall', '', '', only), 0, 32))
    const steel = light.surface({ color: 0xaab0b8, side: THREE.DoubleSide }, 'front-rail', '', '', only)
    this.group.add(sweptMesh([{ o: 8.5, y: 7.1 }, { o: 8.8, y: 7.1 }], steel), sweptMesh([{ o: 8.55, y: 8.1 }, { o: 8.65, y: 8.2 }, { o: 8.75, y: 8.1 }], steel))
  }
  paint(cloth: string, name: string): void {
    const x = this.canvas.getContext('2d')!, W = 1024, H = 112
    x.fillStyle = '#59606a'
    x.fillRect(0, 0, W, H)
    x.fillStyle = cloth
    x.fillRect(0, 0, W, 16)
    x.fillStyle = 'rgba(0,0,0,.28)'
    x.fillRect(0, 0, W, 16)
    for (let i = 0; i < 8; i++) { x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(i * 128, 0, 3, H); x.fillStyle = 'rgba(255,255,255,.08)'; x.fillRect(i * 128 + 3, 20, 2, H) }
    x.fillStyle = '#eef0f3'
    x.font = '900 40px "Arial Black", Impact, sans-serif'
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.save(); x.translate(W / 2, 62); x.fillText(name.toUpperCase(), 0, 0, 420); x.restore()
    this.map.needsUpdate = true
  }
  dispose(): void { this.map.dispose() }
}

/** The second colour, unless it would be lost on the first: then near black or off white, whichever stands out. */
export function readable(on: string, colour: string): string {
  const light = (c: string): number => { const k = new THREE.Color(c); return 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b }
  const a = light(on), b = light(colour)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 2.5 ? colour : a > 0.2 ? '#14181f' : '#f4f4f2'
}

/** Long drapes in the home club's colours over both ends, by turns its crest and its name down the cloth: `paint` when either changes. */
export class ClubDrapes {
  readonly mesh: THREE.Mesh
  private readonly canvas = document.createElement('canvas')
  private readonly map: THREE.CanvasTexture
  constructor(light: StandLight) {
    this.canvas.width = 512
    this.canvas.height = 640
    this.map = new THREE.CanvasTexture(this.canvas)
    this.map.colorSpace = THREE.SRGBColorSpace
    this.map.anisotropy = 8
    const list: THREE.BufferGeometry[] = []
    for (const s of [-1, 1]) for (const z of [-46, -23, 0, 23, 46]) {
      const g = new THREE.PlaneGeometry(10, 25), uv = g.getAttribute('uv'), named = Math.abs(z) === 23
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / 2 + (named ? 0.5 : 0))
      list.push(g.rotateY(-s * Math.PI / 2).translate(s * (138 - Math.abs(z) * 0.2), 83, z))
    }
    this.mesh = merged(list, light.surface({ map: this.map, side: THREE.DoubleSide, color: 0xd8d8d8 }, 'plain'))
  }
  paint(cloth: string, second: string, crest: LogoImage | null | undefined, name = ''): void {
    const trim = readable(cloth, second)
    const x = this.canvas.getContext('2d')!
    x.setTransform(1, 0, 0, 1, 0, 0)
    this.one(x, cloth, trim, crest, '')
    // (the other cloth the other way round: the second colour, the first in its stripes)
    x.setTransform(1, 0, 0, 1, 256, 0)
    this.one(x, name ? trim : cloth, name ? cloth : trim, crest, name)
    this.map.needsUpdate = true
  }
  private one(x: CanvasRenderingContext2D, cloth: string, trim: string, crest: LogoImage | null | undefined, name: string): void {
    const W = 256, H = 640
    x.fillStyle = cloth
    x.fillRect(0, 0, W, H)
    x.fillStyle = trim
    x.fillRect(14, 0, 9, H); x.fillRect(W - 23, 0, 9, H); x.fillRect(0, H - 34, W, 12)
    // (the folds it hangs in)
    for (let i = 0; i < W; i++) { x.fillStyle = `rgba(0,0,0,${0.1 + 0.1 * Math.sin(i * 0.11) + 0.05 * Math.sin(i * 0.29 + 1)})`; x.fillRect(i, 0, 1, H) }
    // (it hangs out of the lamps' way: darker toward the top)
    const shade = x.createLinearGradient(0, 0, 0, H)
    shade.addColorStop(0, 'rgba(0,0,0,.5)'); shade.addColorStop(0.7, 'rgba(0,0,0,0)')
    x.fillStyle = shade
    x.fillRect(0, 0, W, H)
    if (name) {
      x.save()
      x.translate(W / 2, H / 2)
      x.rotate(Math.PI / 2)
      x.fillStyle = trim
      x.font = '900 104px "Arial Black", Impact, sans-serif'
      x.textAlign = 'center'
      x.textBaseline = 'middle'
      x.fillText(name.toUpperCase(), 0, 4, H - 110)
      x.restore()
    } else if (crest) drawLogo(x, crest, 44, 190, W - 88, 240)
    else { x.strokeStyle = trim; x.lineWidth = 7; x.beginPath(); x.arc(W / 2, 310, 74, 0, 7); x.stroke(); x.beginPath(); x.arc(W / 2, 310, 54, 0, 7); x.stroke() }
  }
  dispose(): void { this.map.dispose() }
}

/** The steel under the roof: trusses, catwalks and hung speakers, just caught by what comes up off the ice. */
export function buildRoof(light: StandLight): THREE.Group {
  const g = new THREE.Group(), steel: THREE.BufferGeometry[] = [], black: THREE.BufferGeometry[] = []
  const bar = (list: THREE.BufferGeometry[], a: THREE.Vector3, b: THREE.Vector3, t: number): void => {
    const d = b.clone().sub(a), geo = new THREE.BoxGeometry(t, t, d.length())
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize()))
    list.push(geo.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2))
  }
  const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)
  // across the building, deeper in the middle
  for (let i = -5; i <= 5; i++) {
    const x = i * 30, P = 14, half = 154, low = (z: number): number => 91 + 7 * (z / half) ** 2
    bar(steel, v(x, 103, -half), v(x, 103, half), 0.9)
    for (let z = -half, k = 0; z < half - 1; z += P, k++) {
      bar(steel, v(x, low(z), z), v(x, low(z + P), z + P), 0.9)
      bar(steel, v(x, k % 2 ? low(z) : 103, z), v(x, k % 2 ? 103 : low(z + P), z + P), 0.45)
      bar(steel, v(x, low(z), z), v(x, 103, z), 0.4)
    }
  }
  for (const z of [-126, -98, -70, -42, -14, 14, 42, 70, 98, 126]) bar(steel, v(-190, 103.6, z), v(190, 103.6, z), 0.5)
  // catwalks with rails, along the lamps
  for (const z of [-24, 24]) {
    steel.push(box(260, 0.25, 3, 0, 88.6, z))
    for (const s of [-1.5, 1.5]) steel.push(box(260, 0.14, 0.14, 0, 91.6, z + s), box(260, 0.1, 0.1, 0, 90.1, z + s))
  }
  // speakers: curved hangs, facing the stands
  for (const [x, z] of [[-52, -30], [-52, 30], [52, -30], [52, 30], [0, -40], [0, 40]] as const) {
    const turn = Math.atan2(x * 0.8, z)
    for (let k = 0; k < 9; k++) {
      const tilt = 0.02 + k * k * 0.008
      black.push(new THREE.BoxGeometry(4.2, 1.25, 2.2).rotateX(tilt).translate(0, 78 - k * 1.36, -k * k * 0.03).rotateY(turn).translate(x, 0, z))
    }
    bar(black, v(x, 79, z), v(x, 91, z), 0.12)
  }
  g.add(merged(steel, light.lamp(new THREE.MeshBasicMaterial({ color: 0x2c323b, fog: false }))), merged(black, light.surface({ color: 0x23262b }, 'plain')))
  return g
}

const BENCH_Z = RINK_HALF_W + 0.75
/** The holes in the glass where the photographers work, on the corners' arcs (deg from the end wall toward the side). */
const CAMERAS: ReadonlyArray<readonly [number, number, number]> = [[1, 1, 24], [-1, 1, 24], [1, 1, 58], [-1, 1, 58]]
export function cameraSpots(): Array<{ x: number; z: number; nx: number; nz: number }> {
  return CAMERAS.map(([sx, sz, deg]) => {
    const a = (deg * Math.PI) / 180, nx = sx * Math.cos(a), nz = sz * Math.sin(a), r = RINK_CORNER_R + 1.75
    return { x: sx * (RINK_HALF_L - RINK_CORNER_R) + nx * r, z: sz * (RINK_HALF_W - RINK_CORNER_R) + nz * r, nx, nz }
  })
}
/** Seats give way to a photographer and to the guards at the ends of the benches. */
export const keepClear = (x: number, z: number): boolean => cameraSpots().some((c) => Math.hypot(c.x - x, c.z - z) < 2.6)

/** The staff: who stands or sits where. `who` finds a member of the cast by the clothes he wears. */
export function rinksideStaff(who: (top: 'suit' | 'coat' | 'hoodie') => number): CrowdPerson[] {
  const rng = mulberry32(0x57aff), out: CrowdPerson[] = []
  const add = (x: number, y: number, z: number, ry: number, top: 'suit' | 'coat' | 'hoodie', pose: PeoplePose, light = 0.55): void => {
    out.push({ x, y, z, ry, who: who(top), team: 0, seed: rng(), light, pose, scale: 0.98 + rng() * 0.05, talk: 0, leave: 1 })
  }
  // photographers, down at the glass
  for (const c of cameraSpots()) add(c.x, 0.05, c.z, Math.atan2(-c.nx, -c.nz), 'hoodie', 'film', 0.5)
  // the timekeepers between the penalty boxes
  for (const [x, p] of [[-2.3, 'lean'], [0.1, 'sit'], [2.4, 'lean']] as const) add(x, 0.55, -(RINK_HALF_W + 2.9), 0, 'suit', p, 0.62)
  // an attendant in each box, by the door (seated: the wide camera looks over him)
  for (const s of [-1, 1]) add(s * 13.2, 0, -(RINK_HALF_W + 3.6), 0.2 * -s, 'suit', 'sit', 0.5)
  // security at the ends of the benches and where the teams come out; the equipment men behind them
  for (const s of [-1, 1]) {
    add(s * 42.6, 0.6, BENCH_Z + 2.4, Math.PI, 'coat', 'stand', 0.5)
    add(s * 8.6, 0.6, BENCH_Z + 3.6, Math.PI + 0.3 * s, 'suit', 'stand', 0.5)
    add(s * 12.6, 1.5, BENCH_Z + 5.5, Math.PI, 'hoodie', 'cross', 0.5)
  }
  return out
}

/** People on the stairs of the lower bowl, up with an empty cup or down with a full one: one or two a flight, now and then. */
export function stairWalkers(cast: readonly number[]): CrowdPerson[] {
  const rng = mulberry32(0x57a1e), out: CrowdPerson[] = []
  // (o: half a tread before the first step's middle, or that much and a whole flight on; y: the line through the middles of the
  // steps' tops (buildAisles) there. So his stride meets the treads: people.py STAIR)
  for (const up of [true, false]) for (const s of aisleStands(up ? 9 : 9 + STAIRS.ft)) {
    // (under the wide camera they would walk across its picture of the near boards)
    if (s.z < -30) continue
    // (a flight with a way in under it is broken off by its roof: nobody goes right through)
    if (inPortal(s.x, s.z, 9)) continue
    for (let k = 0; k < 2; k++) out.push({
      x: s.x + s.nz * (up ? 0.92 : -0.92), y: up ? 5.455 : 5.455 + STAIRS.ft * STAIRS.rise, z: s.z - s.nx * (up ? 0.92 : -0.92),
      ry: Math.atan2(up ? s.nx : -s.nx, up ? s.nz : -s.nz), who: cast[Math.floor(rng() * cast.length)]!, team: rng() < 0.7 ? 1 : 0, seed: rng(), light: 0.36, pose: WALKER, scale: 1, talk: 0, leave: 1,
    })
  }
  return out
}

/** Benches, boxes, the timekeepers' table, the photographers' cameras: everything that does not move. */
/** `opens`: makes what stands between the wide camera and the near boards go see-through with them; gives its place in the drawing order. */
export function buildRinkside(light: StandLight, opens: (m: THREE.Material, key: string) => number): THREE.Group {
  const g = new THREE.Group()
  const dark: THREE.BufferGeometry[] = [], metal: THREE.BufferGeometry[] = [], pad: THREE.BufferGeometry[] = [], white: THREE.BufferGeometry[] = [], sticks: THREE.BufferGeometry[] = [], green: THREE.BufferGeometry[] = [], orange: THREE.BufferGeometry[] = [], screens: THREE.BufferGeometry[] = []
  const rng = mulberry32(0xbe9c)
  for (const s of [-1, 1]) {
    const cx = s * 26
    // a shelf along the inside of the boards with bottles and towels on it
    dark.push(box(30, 0.12, 0.7, cx, 2.62, BENCH_Z + 0.42))
    for (let i = 0; i < 13; i++) {
      const x = cx - 13.6 + i * 2.1 + (rng() - 0.5) * 1.1, z = BENCH_Z + 0.35 + rng() * 0.25
      if (rng() < 0.55) {
        // (the same bottles as on the nets, plainer: bottle.ts; foot, light band, body, cap and spout)
        white.push(new THREE.CylinderGeometry(0.133, 0.133, 0.13, 10, 1, true).toNonIndexed().translate(x, 2.83, z))
        green.push(new THREE.CylinderGeometry(0.133, 0.125, 0.085, 10, 1, true).translate(x, 2.722, z), new THREE.CylinderGeometry(0.115, 0.132, 0.225, 10, 1, true).translate(x, 3.007, z), new THREE.CylinderGeometry(0.128, 0.115, 0.255, 10, 1, true).translate(x, 3.247, z))
        orange.push(new THREE.CylinderGeometry(0.126, 0.132, 0.1, 10).translate(x, 3.424, z), new THREE.CylinderGeometry(0.03, 0.038, 0.08, 6).translate(x, 3.514, z))
      } else white.push(box(0.8, 0.12, 0.5, x, 2.74, z).toNonIndexed())
    }
    // the padded wall behind, in bays, a rail over it and a clear screen to the first row
    for (let i = 0; i < 6; i++) pad.push(box(4.86, 2.5, 0.22, cx - 12.5 + i * 5, 3.0, BENCH_Z + 6.0).toNonIndexed())
    metal.push(box(30.4, 0.12, 0.12, cx, 7.9, BENCH_Z + 6.3))
    for (let i = 0; i <= 6; i++) metal.push(box(0.12, 3.7, 0.12, cx - 15 + i * 5, 6.1, BENCH_Z + 6.3))
    // spare sticks in the rack at the far end
    dark.push(box(3.2, 0.3, 0.5, cx + s * 13.2, 4.6, BENCH_Z + 5.6))
    for (let i = 0; i < 11; i++) {
      const x = cx + s * 13.2 - 1.45 + i * 0.29, lean = (rng() - 0.5) * 0.05
      sticks.push(new THREE.BoxGeometry(0.1, 5.2, 0.07).rotateZ(lean).translate(x, 3.5, BENCH_Z + 5.4))
      white.push(new THREE.BoxGeometry(0.62, 0.22, 0.06).translate(x + 0.24, 6.1, BENCH_Z + 5.4).toNonIndexed()) // (taped blades)
    }
    // end walls, so a bench is a room and not a plank
    for (const e of [-1, 1]) pad.push(box(0.35, 4.4, 5.6, cx + e * 15.2, 2.2, BENCH_Z + 3.3).toNonIndexed())
  }
  // between the boxes: the table, its skirt, the screens turned from us, a lamp each
  const zt = -(RINK_HALF_W + 1.55)
  const desk = merged([box(7.2, 0.16, 1.5, 0, 3.3, zt), box(7.2, 2.7, 0.12, 0, 1.9, zt + 0.6), box(8.2, 5.5, 0.4, 0, 2.75, -(RINK_HALF_W + 6))], light.surface({ color: 0x343940 }, 'plain'))
  desk.renderOrder = opens(desk.material as THREE.Material, 'near-desk')
  g.add(desk)
  dark.push(box(8, 0.55, 5, 0, 0.27, -(RINK_HALF_W + 3.3)))
  const monitors: THREE.BufferGeometry[] = []
  for (const x of [-2.2, 0.15, 2.4]) {
    monitors.push(box(1.35, 0.85, 0.09, x, 3.86, zt + 0.42), box(0.1, 0.3, 0.1, x, 3.45, zt + 0.42))
    screens.push(box(1.2, 0.7, 0.02, x, 3.86, zt + 0.36))
  }
  // (they stood in front of the man with the puck at the red line: they go with the desk)
  const backs = merged(monitors, light.surface({ color: 0x343940 }, 'plain'))
  backs.renderOrder = opens(backs.material as THREE.Material, 'near-desk')
  g.add(backs)
  for (const s of [-1, 1]) for (const x of [4, 14.2]) metal.push(box(0.08, 5.8, 0.08, s * x, 6.5, -(RINK_HALF_W + 1.2)), box(0.08, 5.8, 0.08, s * x, 6.5, -(RINK_HALF_W + 5.4)), box(0.06, 0.06, 4.3, s * x, 9.4, -(RINK_HALF_W + 3.3)))
  // the photographers' cameras, held up in front of their faces
  for (const c of cameraSpots()) {
    const turn = Math.atan2(-c.nx, -c.nz), M = new THREE.Matrix4().makeRotationY(turn).setPosition(c.x, 0.05, c.z)
    dark.push(box(0.52, 0.42, 0.34, 0, 5.5, 0.92).applyMatrix4(M))
    dark.push(new THREE.CylinderGeometry(0.19, 0.17, 0.78, 12).rotateX(Math.PI / 2).translate(0, 5.48, 1.42).applyMatrix4(M))
  }
  const std = (color: number, roughness: number, metalness = 0): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness, metalness })
  g.add(merged(dark, light.surface({ color: 0x343940 }, 'plain')), merged(metal, std(0x8b939c, 0.5, 0.15)), merged(white, light.surface({ color: 0xc4c9cf }, 'plain')), merged(sticks, light.surface({ color: 0x6b727c }, 'plain')))
  g.add(merged(green, light.surface({ color: 0x3fae4c }, 'plain')), merged(orange, light.surface({ color: 0xe8741c }, 'plain')))
  g.add(merged(screens, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.26, 0.33) })))
  const pads = merged(pad, light.surface({ color: 0x20304a }, 'plain')) // (the house's light: the lamps over the ice hardly reach in here)
  pads.name = 'bench-pads'
  g.add(pads)
  // the screens behind the benches and round the boxes
  const clear = new THREE.MeshPhysicalMaterial({ color: 0x8b979f, transparent: true, opacity: 0.035, roughness: 0.2, depthWrite: false, side: THREE.DoubleSide })
  const panes = [-26, 26].map((x) => box(30, 3.6, 0.04, x, 6.1, BENCH_Z + 6.3)).concat([-14.2, -4, 4, 14.2].map((x) => box(0.04, 5.6, 4.2, x, 6.5, -(RINK_HALF_W + 3.3))))
  const m = merged(panes, clear)
  m.renderOrder = 1.8
  g.add(m)
  return g
}
