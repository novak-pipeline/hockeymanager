/**
 * The centre-hung scoreboard: eight sides of screens in a dark housing (four big ones with the score, period and clock, four
 * narrow corners with the clubs' crests), a lit band above and below, and the home crest on its underside. Everything on it
 * is the game's own: the real score, clock and clubs. Two pictures (one repainted as the clock runs, one only when the clubs
 * change) and three draw calls.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { drawLogo, type LogoImage } from './textures'

export interface BoardState { homeScore: number; awayScore: number; period: number; clock: string; goalFlash: number; goalSide?: 'home' | 'away' }
export interface BoardClubs { homeColor: number; awayColor: number; /** Second colours, for a club that plays in black or white. */ homeAccent?: number | undefined; awayAccent?: number | undefined; homeLogo?: LogoImage | null; awayLogo?: LogoImage | null }

/** The live picture: the main screen, and under it the low clock bar for the ends. The still one: two bands, then crests. */
const LIVE = { w: 1024, h: 832, main: 576 }, STILL = { w: 2048, h: 768, band: 160 }
/** Its eight corners (ft from its middle), going round. */
const PLAN: ReadonlyArray<readonly [number, number]> = [[-11, 12.5], [11, 12.5], [16, 7.5], [16, -7.5], [11, -12.5], [-11, -12.5], [-16, -7.5], [-16, 7.5]]

const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`
/** The club's colour as a screen shows it: bright enough to read on black, dark enough for white figures. */
export function screenColour(c: number): string {
  const k = new THREE.Color(c), hsl = { h: 0, s: 0, l: 0 }
  k.getHSL(hsl, THREE.SRGBColorSpace)
  return css(k.setHSL(hsl.h, hsl.s, Math.min(0.46, Math.max(0.2, hsl.l)), THREE.SRGBColorSpace).getHex(THREE.SRGBColorSpace))
}
export const periodLabel = (p: number): string => (p <= 3 ? ['1st', '2nd', '3rd'][Math.max(1, p) - 1]! : p === 4 ? 'OT' : `${p - 3}OT`)
/** The colour a club's panel is lit in: its own, or its second when its own is black, white or grey. */
export function panelColour(main: number, accent: number | undefined): string {
  const hsl = { h: 0, s: 0, l: 0 }
  new THREE.Color(main).getHSL(hsl, THREE.SRGBColorSpace)
  return screenColour(accent !== undefined && (hsl.l < 0.12 || hsl.s < 0.12) ? accent : main)
}
/** What the live picture shows; repainted only when this changes. */
export const boardKey = (s: BoardState): string => `${s.homeScore}|${s.awayScore}|${s.period}|${s.clock}|${s.goalFlash > 0 && s.goalSide !== 'away' ? Math.floor(s.goalFlash * 4) : -1}`

const WHITE = '#e9ecf0', FONT = '"Arial Black", Impact, sans-serif'

function paintLive(c: HTMLCanvasElement, s: BoardState, k: BoardClubs): void {
  const x = c.getContext('2d')!, W = LIVE.w, H = LIVE.main
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.fillStyle = '#05070b'
  x.fillRect(0, 0, W, LIVE.h)
  const text = (t: string, px: number, py: number, size: number, max: number, colour = WHITE, face = '900'): void => {
    x.font = `${face} ${size}px ${FONT}`
    x.fillStyle = colour
    x.fillText(t, px, py, max)
  }
  if (s.goalFlash > 0 && s.goalSide !== 'away') {
    // the building shouts for its own club only: a slow swell, no strobe
    const swell = [0.75, 0.9, 1, 0.9][Math.floor(s.goalFlash * 4) % 4]!
    const g = x.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, panelColour(k.homeColor, k.homeAccent))
    g.addColorStop(swell, '#080b12')
    x.fillStyle = g
    x.fillRect(0, 0, W, H)
    text('GOAL', W / 2, H * 0.5, 250, W - 60)
  } else {
    // clubs left and right, the clock between them on top, the score big below
    for (const [i, colour, logo, score] of [[0, panelColour(k.homeColor, k.homeAccent), k.homeLogo, s.homeScore], [1, panelColour(k.awayColor, k.awayAccent), k.awayLogo, s.awayScore]] as const) {
      const x0 = i ? W / 2 + 6 : 0
      const g = x.createLinearGradient(0, 150, 0, H)
      g.addColorStop(0, colour)
      g.addColorStop(1, '#0a0d14')
      x.fillStyle = g
      x.fillRect(x0, 150, W / 2 - 6, H - 150)
      if (logo) drawLogo(x, logo, x0 + (i ? 268 : 24), 200, 214, 250)
      text(String(score), x0 + (logo ? (i ? 140 : 366) : 253), 330, 270, 230)
      text(i ? 'AWAY' : 'HOME', x0 + 253, H - 46, 40, 300, '#b9bfc9')
    }
    x.fillStyle = '#0c1018'
    x.fillRect(0, 0, W, 144)
    text(s.clock, W * 0.7, 78, 124, 500, '#ffd27a')
    text(periodLabel(s.period), W * 0.14, 76, 78, 220)
    if (s.period <= 3) text('PERIOD', W * 0.33, 82, 40, 200, '#8f97a5')
  }
  // the ends' low bar
  const y = LIVE.main, h = LIVE.h - y
  x.fillStyle = '#0c1018'
  x.fillRect(0, y, W, h)
  text(s.clock, W * 0.62, y + h / 2 + 6, 190, 640, '#ffd27a')
  text(periodLabel(s.period), W * 0.15, y + h / 2 + 4, 110, 260)
}

function paintStill(c: HTMLCanvasElement, k: BoardClubs): void {
  const x = c.getContext('2d')!, W = STILL.w, b = STILL.band
  x.fillStyle = '#05070b'
  x.fillRect(0, 0, W, STILL.h)
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  const home = panelColour(k.homeColor, k.homeAccent), away = panelColour(k.awayColor, k.awayAccent)
  for (const row of [0, 1]) {
    const g = x.createLinearGradient(0, row * b, 0, (row + 1) * b)
    g.addColorStop(0, home)
    g.addColorStop(1, '#0a0d14')
    x.fillStyle = g
    x.fillRect(0, row * b, W, b)
    x.fillStyle = WHITE
    x.font = `900 ${row ? 74 : 104}px ${FONT}`
    // (once on each of the eight sides, so no word goes round a corner)
    for (let i = 0; i < 4; i++) x.fillText('DYNASTY', (i + 0.5) * (W / 4), row * b + b / 2 + 6, W / 4 - 40)
  }
  const y = b * 2, h = STILL.h - y
  for (const [x0, w, colour, logo, name] of [[0, 256, home, k.homeLogo, 'HOME'], [256, 256, away, k.awayLogo, 'AWAY'], [512, h, home, k.homeLogo, 'HOME']] as const) {
    const g = x.createLinearGradient(0, y, 0, STILL.h)
    g.addColorStop(0, colour)
    g.addColorStop(1, '#0a0d14')
    x.fillStyle = g
    x.fillRect(x0, y, w, h)
    if (logo) drawLogo(x, logo, x0 + 18, y + 30, w - 36, h - 60)
    else { x.fillStyle = WHITE; x.font = `900 64px ${FONT}`; x.fillText(name, x0 + w / 2, y + h / 2, w - 30) }
  }
}

type Rect = readonly [number, number, number, number] // of the picture, in its own px: x, y, w, h
/** A flat screen between two plan points, `y0`..`y1` high, set `out` ft in front and leaning `lean` ft out at the top. */
function screen(a: readonly [number, number], b: readonly [number, number], share: readonly [number, number], y0: number, y1: number, out: number, lean: number, r: Rect, size: { w: number; h: number }): THREE.BufferGeometry {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), nx = -dz / len, nz = dx / len
  const side = nx * (a[0] + b[0]) + nz * (a[1] + b[1]) > 0 ? 1 : -1
  const at = (u: number, y: number, o: number): number[] => [a[0] + dx * u + nx * side * o, y, a[1] + dz * u + nz * side * o]
  const p = [at(share[0], y0, out), at(share[1], y0, out), at(share[0], y1, out + lean), at(share[1], y1, out + lean)]
  const u0 = r[0] / size.w, u1 = (r[0] + r[2]) / size.w, v1 = 1 - r[1] / size.h, v0 = 1 - (r[1] + r[3]) / size.h
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u0, v1, u1, v1], 2))
  g.setIndex([0, 1, 2, 2, 1, 3])
  g.computeVertexNormals()
  return g
}

/** The housing: rings of the plan at given heights and sizes, closed top and bottom. */
function housing(rings: ReadonlyArray<readonly [y: number, grow: number]>): THREE.BufferGeometry {
  const pos: number[] = []
  const at = (i: number, [y, k]: readonly [number, number]): number[] => { const p = PLAN[i % 8]!; return [p[0] * k, y, p[1] * k] }
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < 8; i++) {
    const a = at(i, rings[r]!), b = at(i + 1, rings[r]!), c = at(i, rings[r + 1]!), d = at(i + 1, rings[r + 1]!)
    pos.push(...a, ...b, ...c, ...c, ...b, ...d)
  }
  for (const [ring, up] of [[rings[0]!, false], [rings[rings.length - 1]!, true]] as const) for (let i = 1; i < 7; i++) {
    const a = at(0, ring), b = at(i, ring), c = at(i + 1, ring)
    pos.push(...a, ...(up ? b : c), ...(up ? c : b))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

export class Scoreboard {
  readonly group = new THREE.Group()
  private readonly live = document.createElement('canvas')
  private readonly still = document.createElement('canvas')
  private readonly liveTex: THREE.CanvasTexture
  private readonly stillTex: THREE.CanvasTexture
  private shown = ''
  private last: BoardState = { homeScore: 0, awayScore: 0, period: 1, clock: '20:00', goalFlash: 0 }

  constructor(private clubs: BoardClubs, anisotropy: number) {
    Object.assign(this.live, { width: LIVE.w, height: LIVE.h })
    Object.assign(this.still, { width: STILL.w, height: STILL.h })
    this.liveTex = new THREE.CanvasTexture(this.live)
    this.stillTex = new THREE.CanvasTexture(this.still)
    for (const t of [this.liveTex, this.stillTex]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy }

    const live: THREE.BufferGeometry[] = [], still: THREE.BufferGeometry[] = []
    for (let i = 0; i < 8; i++) {
      const a = PLAN[i]!, b = PLAN[(i + 1) % 8]!, long = i % 4 === 0, end = i % 4 === 2
      if (long) live.push(screen(a, b, [0.01, 0.99], -6, 6.2, 0.35, 0.9, [0, 0, LIVE.w, LIVE.main], LIVE))
      else if (end) {
        live.push(screen(a, b, [0.01, 0.99], -2, 6.2, 0.35, 0.6, [0, 0, LIVE.w, LIVE.main], LIVE))
        live.push(screen(a, b, [0.01, 0.99], -6, -2.3, 0.35, 0.25, [0, LIVE.main, LIVE.w, LIVE.h - LIVE.main], LIVE))
      } else still.push(screen(a, b, [0.03, 0.97], -6, 6.2, 0.3, 0.8, [i === 1 || i === 5 ? 0 : 256, STILL.band * 2, 256, STILL.h - STILL.band * 2], STILL))
      // bands: a word on each long side and end, plain colour on the corners
      const word: Rect = [0, 0, STILL.w / 4, STILL.band], plain: Rect = [2, 0, 24, STILL.band]
      still.push(screen(a, b, [-0.02, 1.02], 7, 9.6, 1.5, 0, long || end ? word : plain, STILL))
      still.push(screen(a, b, [0.02, 0.98], -9, -7, -0.6, 1.5, long || end ? [0, STILL.band, STILL.w / 4, STILL.band] : [2, STILL.band, 24, STILL.band], STILL))
    }
    // its underside, for whoever looks up from the ice
    const under = new THREE.PlaneGeometry(13, 13)
    under.rotateX(Math.PI / 2)
    under.translate(0, -9.12, 0)
    const uv = under.getAttribute('uv')
    const uh = (STILL.h - STILL.band * 2) / STILL.h
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (512 + (1 - uv.getX(i)) * (STILL.h - STILL.band * 2)) / STILL.w, (1 - uv.getY(i)) * uh)
    under.deleteAttribute('normal')
    under.computeVertexNormals()
    still.push(under)

    const look = (map: THREE.Texture): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ map, color: new THREE.Color(0.62, 0.62, 0.62), side: THREE.DoubleSide }) // (readable, never a lamp)
    this.group.add(new THREE.Mesh(mergeGeometries(live), look(this.liveTex)), new THREE.Mesh(mergeGeometries(still), look(this.stillTex)))

    const parts: THREE.BufferGeometry[] = [housing([[-9.1, 0.9], [-6.6, 1.0], [6.7, 1.0], [6.9, 1.09], [9.8, 1.09], [10.2, 0.8]])]
    const bar = (w: number, h: number, d: number, x: number, y: number, z: number): void => {
      const g = new THREE.BoxGeometry(w, h, d).toNonIndexed()
      g.deleteAttribute('uv')
      parts.push(g.translate(x, y, z))
    }
    // the frame it hangs from, and its cables up into the roof
    for (const z of [-6, 6]) { bar(24, 0.5, 0.5, 0, 13, z); bar(24, 0.3, 0.3, 0, 11, z); for (let x = -12; x <= 12; x += 4) bar(0.25, 3, 0.25, x, 11.7, z) }
    for (const x of [-10, 10]) { bar(0.5, 0.5, 12, x, 13, 0); for (const z of [-6, 6]) bar(0.16, 36, 0.16, x, 31, z) }
    const shell = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color: 0x12151b, roughness: 0.55, metalness: 0.4, side: THREE.DoubleSide }))
    this.group.add(shell)
    this.setClubs(clubs)
  }

  setClubs(k: BoardClubs): void {
    this.clubs = k
    paintStill(this.still, k)
    this.stillTex.needsUpdate = true
    this.shown = ''
    this.update(this.last)
  }

  update(s: BoardState): void {
    this.last = s
    const key = boardKey(s)
    if (key === this.shown) return
    this.shown = key
    paintLive(this.live, s, this.clubs)
    this.liveTex.needsUpdate = true
  }

  dispose(): void {
    this.liveTex.dispose()
    this.stillTex.dispose()
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } })
  }
}
