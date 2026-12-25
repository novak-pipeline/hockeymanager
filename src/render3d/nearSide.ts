/**
 * The strip between the near boards and the first rows on the camera's side, which the wide camera looks straight down on:
 * the rubber walkway with the ice's light spilling over the boards onto it, and the backs of the penalty boxes and the
 * timekeepers' desk in the club's colours; and the back of the boards themselves, braces and all. Dim, like all of the
 * house; three draw calls.
 */
import * as THREE from 'three'
import type { StandLight } from './standLight'
import { sweptMesh } from './arenaFit'
import { RINK_HALF_W } from './iceCanvas'
import { mulberry32 } from './rng'
import { panelColour, type BoardClubs } from './scoreboard'
import { drawLogo } from './textures'

/** How far out the walkway runs from the boards (ft), and what the boxes take of it either side of centre. */
export const WALKWAY = { from: 0.8, to: 6.4, y: 0.03, boxesX: 14.4 } as const
const FLOOR = { w: 1536, h: 256, periodFt: 48 }
const BACKS = { w: 2048, h: 384 }

/** Black rubber matting rolled out along the boards, worn grey down the middle, a cable run under a ramp. v: 0 at the boards. */
function floorCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = FLOOR.w
  c.height = FLOOR.h
  const x = c.getContext('2d')!, rng = mulberry32(0xf100), W = c.width, H = c.height, px = W / FLOOR.periodFt
  x.fillStyle = '#46474a'
  x.fillRect(0, 0, W, H)
  // (crumb: grey specks in the black)
  for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${rng() < 0.55 ? '0,0,0' : '200,202,206'},${0.05 + rng() * 0.16})`; x.fillRect(rng() * W, rng() * H, 1 + rng() * 2, 1 + rng() * 2) }
  // where people walk
  const worn = x.createLinearGradient(0, 0, 0, H)
  worn.addColorStop(0.1, 'rgba(190,192,196,0)'); worn.addColorStop(0.42, 'rgba(190,192,196,.16)'); worn.addColorStop(0.8, 'rgba(190,192,196,0)')
  x.fillStyle = worn
  x.fillRect(0, 0, W, H)
  // wet from the ice, dried
  for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(${rng() < 0.7 ? '10,12,16' : '196,200,206'},${0.05 + rng() * 0.09})`; x.beginPath(); x.ellipse(rng() * W, rng() * H, 14 + rng() * 60, 5 + rng() * 16, 0, 0, 7); x.fill() }
  // two rolls side by side; the ends meet where they meet
  x.fillStyle = 'rgba(0,0,0,.5)'
  x.fillRect(0, H * 0.47, W, 2)
  for (const [at, side] of [[0.13, 0], [0.71, 0], [0.42, 1]] as const) x.fillRect(at * W, side * H * 0.47, 2, H * 0.47)
  for (let i = 0; i < 260; i++) {
    x.strokeStyle = `rgba(${rng() < 0.6 ? '0,0,0' : '210,215,225'},${0.04 + rng() * 0.1})`
    x.lineWidth = 1 + rng() * 2
    const a = rng() * W, b = rng() * H
    x.beginPath(); x.moveTo(a, b); x.lineTo(a + (rng() - 0.5) * 60, b + (rng() - 0.5) * 24); x.stroke()
  }
  // the cable ramp along the first row, its lid lighter where feet go over it
  x.fillStyle = '#1a1c20'
  x.fillRect(0, H * 0.84, W, H * 0.07)
  x.fillStyle = 'rgba(150,154,160,.35)'
  x.fillRect(0, H * 0.862, W, H * 0.022)
  x.fillStyle = 'rgba(0,0,0,.6)'
  for (let i = 0; i < 48; i += 3) x.fillRect(i * px, H * 0.84, 2, H * 0.07)
  return c
}

/** The back of the boards: panels between steel posts, a brace to each, a rail along the foot, here and there a club stripe. */
function boardBackCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 1536
  c.height = 160
  const x = c.getContext('2d')!, rng = mulberry32(0xbac), W = c.width, H = c.height, px = W / FLOOR.periodFt
  x.fillStyle = '#5c626c'
  x.fillRect(0, 0, W, H)
  for (let i = 0; i < 12; i++) {
    const a = i * 4 * px
    x.fillStyle = `rgba(0,0,0,${0.02 + rng() * 0.12})`
    x.fillRect(a, 0, 4 * px, H)
    // the frame behind the skin: a post with its shadow, the slanted brace beside it
    x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(a + 9, 0, 8, H)
    x.fillStyle = '#737a85'; x.fillRect(a, 0, 7, H)
    x.strokeStyle = 'rgba(20,22,26,.55)'; x.lineWidth = 6
    x.beginPath(); x.moveTo(a + 12, H * 0.25); x.lineTo(a + 1.1 * px, H); x.stroke()
    if (rng() < 0.3) { x.fillStyle = 'rgba(220,224,230,.5)'; x.fillRect(a + 1.6 * px, H * 0.42, 0.9 * px, 0.5 * px) }
  }
  for (const [y, h, k] of [[0.46, 7, '#7b828d'], [0.9, 16, '#33373e']] as const) { x.fillStyle = k; x.fillRect(0, H * y, W, h); x.fillStyle = 'rgba(0,0,0,.4)'; x.fillRect(0, H * y + h, W, 4) }
  const foot = x.createLinearGradient(0, 0, 0, H)
  // (a little light over the rail, then down into the dark the first row's heads come out of)
  foot.addColorStop(0, 'rgba(0,0,0,.2)'); foot.addColorStop(0.14, 'rgba(0,0,0,0)'); foot.addColorStop(0.5, 'rgba(0,0,0,.45)'); foot.addColorStop(1, 'rgba(0,0,0,.9)')
  x.fillStyle = foot
  x.fillRect(0, 0, W, H)
  return c
}

export class NearSide {
  readonly group = new THREE.Group()
  private readonly canvas = document.createElement('canvas')
  private readonly tex: THREE.CanvasTexture
  private readonly floor: THREE.CanvasTexture
  private readonly backs: THREE.CanvasTexture

  /** `fades`: makes a material go see-through where the near boards do (arena.ts softenNearBoards). */
  /** `opens`: the same for the backs of the boxes; gives their place in the drawing order. */
  constructor(anisotropy: number, boardH: number, fades: (m: THREE.MeshStandardMaterial) => void, opens: (m: THREE.Material) => number, light: StandLight) {
    this.floor = new THREE.CanvasTexture(floorCanvas())
    this.floor.wrapS = THREE.RepeatWrapping
    Object.assign(this.canvas, { width: BACKS.w, height: BACKS.h })
    this.tex = new THREE.CanvasTexture(this.canvas)
    this.backs = new THREE.CanvasTexture(boardBackCanvas())
    this.backs.wrapS = THREE.RepeatWrapping
    for (const t of [this.floor, this.tex, this.backs]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy }

    const mat = light.lamp(new THREE.MeshBasicMaterial({ map: this.floor, side: THREE.DoubleSide, fog: false }))
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <project_vertex>', '#include <project_vertex>\n  vAt = (modelMatrix * vec4(transformed, 1.0)).xyz;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  if (vAt.z > -16.0 || (vAt.z < -40.0 && abs(vAt.x) < ${WALKWAY.boxesX.toFixed(1)})) discard;
  vec2 q = max(abs(vAt.xz) - vec2(72.0, 14.5), 0.0);
  float out1 = length(q) - 28.0;`)
        // a dark gap between the boards and the first row's heads: a dark foot, then a little of the light over the rail
        .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb *= 0.1 + 0.2 * smoothstep(0.8, 2.6, out1) * exp(-max(out1 - 2.6, 0.0) * 0.42);')
    }
    mat.customProgramCacheKey = () => 'near-walkway'
    this.group.add(sweptMesh([{ o: WALKWAY.from, y: WALKWAY.y }, { o: WALKWAY.to, y: WALKWAY.y }], mat, 0, FLOOR.periodFt))

    const skin = new THREE.MeshStandardMaterial({ map: this.backs, color: 0x5c5e62, roughness: 0.75, side: THREE.DoubleSide })
    fades(skin)
    const back = sweptMesh([{ o: 0.77, y: 0 }, { o: 0.77, y: boardH + 0.06 }], skin, 0, FLOOR.periodFt)
    back.renderOrder = 1.895
    this.group.add(back)

    // the backs of the boxes, seen from the seats: a box each side, the desk between them a little higher
    const pos: number[] = [], uv: number[] = [], index: number[] = []
    const wall = (x0: number, x1: number, y1: number, z: number, u0: number, u1: number): void => {
      const n = pos.length / 3
      pos.push(x0, 0.05, z, x1, 0.05, z, x0, y1, z, x1, y1, z)
      uv.push(u0, 0, u1, 0, u0, 1, u1, 1)
      index.push(n, n + 2, n + 1, n + 1, n + 2, n + 3)
    }
    // (looking from behind, +x is on the left)
    const z = -RINK_HALF_W
    wall(14.25, 4.12, 4, z - 6.34, 0, 0.36)
    wall(4.1, -4.1, 5.5, z - 6.24, 0.36, 0.64)
    wall(-4.12, -14.25, 4, z - 6.34, 0.64, 1)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(index)
    const boxes = new THREE.Mesh(g, light.lamp(new THREE.MeshBasicMaterial({ map: this.tex, side: THREE.DoubleSide, fog: false, color: new THREE.Color(0.24, 0.24, 0.24) })))
    boxes.renderOrder = opens(boxes.material)
    this.group.add(boxes)
  }

  paint(k: BoardClubs): void {
    const x = this.canvas.getContext('2d')!, W = BACKS.w, H = BACKS.h, home = panelColour(k.homeColor, k.homeAccent), away = panelColour(k.awayColor, k.awayAccent)
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    for (const [u0, u1, colour, logo, name] of [[0, 0.36, home, k.homeLogo, k.homeName ?? 'HOME'], [0.36, 0.64, '#141820', k.homeLogo, ''], [0.64, 1, away, k.awayLogo, k.awayName ?? 'AWAY']] as const) {
      // (the back of a box is a dark wall with the club on its edge, not a sign: a hint of the colour, a stripe, a small name)
      const a = u0 * W, w = (u1 - u0) * W, g = x.createLinearGradient(0, 0, 0, H)
      g.addColorStop(0, '#2a2e36')
      g.addColorStop(1, '#0b0d12')
      x.fillStyle = g
      x.fillRect(a, 0, w, H)
      x.globalAlpha = 0.12
      x.fillStyle = colour
      x.fillRect(a, 0, w, H)
      x.globalAlpha = 1
      if (name) x.fillRect(a, 26, w, 20)
      for (let i = 1; i < 4; i++) { x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(a + (w * i) / 4, 0, 4, H) }
      x.fillStyle = 'rgba(200,206,216,.45)'
      x.fillRect(a, 0, w, 10)
      if (!name) {
        x.fillStyle = 'rgba(174,182,196,.6)'
        x.font = '900 40px "Arial Black", Impact, sans-serif'
        if (logo) drawLogo(x, logo, a + w * 0.34, 36, w * 0.32, H * 0.42)
        else x.fillText('DYNASTY', a + w / 2, H * 0.3, w - 60)
        continue
      }
      // (all in the top third: from the wide camera the heads of the first row reach 2.6 ft up these 4 ft panels)
      if (logo) drawLogo(x, logo, a + 24, 58, 120, H * 0.23)
      x.fillStyle = 'rgba(214,219,228,.72)'
      x.font = `900 ${Math.round(H * 0.14)}px "Arial Black", Impact, sans-serif`
      x.fillText(name.toUpperCase(), a + (logo ? 160 + (w - 180) / 2 : w / 2), H * 0.27, w - (logo ? 200 : 60))
    }
    this.tex.needsUpdate = true
  }

  dispose(): void { this.floor.dispose(); this.tex.dispose(); this.backs.dispose() }
}
