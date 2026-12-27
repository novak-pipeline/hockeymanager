/**
 * The centre-hung scoreboard: eight sides of screens in a dark housing (four big ones with the score, period and clock, four
 * narrow corners with the clubs' crests), a lit band above and below, and under it a smaller ring of screens leaning down to the
 * ice, with speakers hung round it and the home crest on its underside. Everything on it
 * is the game's own: the real score, clock and clubs. Three pictures (one repainted as the clock runs, two only when the
 * clubs change) and four draw calls. Before a game the show may borrow the screens (BoardGuest).
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { canPut, putParts } from './atlasUpload'
import { bulbBoard, bulbKey } from './classic/oldArena'
import type { StandLight } from './standLight'
import { drawLogo, type LogoImage } from './textures'

export interface BoardState { homeScore: number; awayScore: number; period: number; clock: string; goalFlash: number; goalSide?: 'home' | 'away'; sinceGoal?: number; scorer?: BoardScorer }
/** Who scored: what the board shows after a home goal. */
export interface BoardScorer { name: string; number?: number }
export interface BoardClubs { homeColor: number; awayColor: number; /** Second colours, for a club that plays in black or white. */ homeAccent?: number | undefined; awayAccent?: number | undefined; homeLogo?: LogoImage | null; awayLogo?: LogoImage | null; homeName?: string | undefined; awayName?: string | undefined }

/** Somebody else's picture on the board, for a while (the show before a game): painted again only when `key` changes. */
export interface BoardGuest {
  key: string
  /** The main screen is 0..`h`; the ends' low bar starts at `barY`. */
  live(x: CanvasRenderingContext2D, w: number, h: number, barY: number, barH: number): void
  /** The underside: a disc in this square, its top toward the camera's side. */
  under?(x: CanvasRenderingContext2D, w: number, h: number): void
}

/** The live picture: the main screen, and under it the low clock bar for the ends. The still one: two bands, then crests. */
const LIVE = { w: 1024, h: 832, main: 576 }, STILL = { w: 2048, h: 768, band: 160 }
/** The underside's own picture, px square. */
const UNDER = 512
/** The lower ring's place in the still picture. */
const RING = [960, 320, 1088, 230] as const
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
/** What it shows besides the clock; '' = a scene of its own. */
const restOf = (s: BoardState): string => (boardScene(s) === '-' ? `${s.homeScore}|${s.awayScore}|${s.period}` : '')
/** What the live picture shows; repainted only when this changes. */
export const boardKey = (s: BoardState): string => `${s.homeScore}|${s.awayScore}|${s.period}|${s.clock}|${boardScene(s)}`

/** How long the board shouts, and how long the scorer stays up after that (s). */
export const BOARD_GOAL = { shoutS: 3.5, cardS: 13 } as const
/** What the live screen is showing, and its step (the screen is painted at most six times a second). */
export function boardScene(s: BoardState): string {
  if (s.goalSide === 'away') return '-'
  if (s.goalFlash > 0) return `goal${Math.floor((BOARD_GOAL.shoutS - s.goalFlash) * 6)}`
  if (s.goalSide === 'home' && s.scorer && s.sinceGoal !== undefined && s.sinceGoal < BOARD_GOAL.cardS) return `card${Math.min(9, Math.floor((s.sinceGoal - 3.5) * 6))}`
  return '-'
}

const WHITE = '#e9ecf0', FONT = '"Arial Black", Impact, sans-serif'

/** The clock's own two places on the live screen: over the score, and on the ends' low bar. Nothing else is ever drawn in them. */
const CLOCKS = [
  { x: 460, y: 0, w: 512, h: 144, at: [LIVE.w * 0.7, 78], px: 124, most: 500 },
  { x: 312, y: LIVE.main, w: 648, h: LIVE.h - LIVE.main, at: [LIVE.w * 0.62, LIVE.main + (LIVE.h - LIVE.main) / 2 + 6], px: 190, most: 640 },
] as const
function clockText(x: CanvasRenderingContext2D, clock: string, i: 0 | 1): void {
  const c = CLOCKS[i]
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.font = `900 ${c.px}px ${FONT}`
  x.fillStyle = '#ffd27a'
  x.fillText(clock, c.at[0], c.at[1], c.most)
}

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
    // the building shouts for its own club only: GOAL and its name by turns, about once a second, never a strobe
    const t = Math.max(0, BOARD_GOAL.shoutS - s.goalFlash), turn = t / 0.9, name = Math.floor(turn) % 2 === 1 && !!k.homeName
    const colour = panelColour(k.homeColor, k.homeAccent)
    x.fillStyle = name ? '#080b12' : colour
    x.fillRect(0, 0, W, H)
    // bars sweeping across it
    x.save()
    x.beginPath(); x.rect(0, 0, W, H); x.clip()
    for (let i = -1; i < 7; i++) {
      const at = (i + (t * 1.6) % 1) * 190
      x.fillStyle = name ? colour : 'rgba(0,0,0,.22)'
      x.globalAlpha = name ? 0.55 : 1
      x.beginPath(); x.moveTo(at, H); x.lineTo(at + 210, 0); x.lineTo(at + 290, 0); x.lineTo(at + 80, H); x.fill()
    }
    x.restore()
    const pop = 1 + 0.12 * Math.max(0, 1 - (turn % 1) * 3)
    if (name) {
      // a long name goes on two lines, the town over the nickname
      const words = k.homeName!.toUpperCase().split(' '), last = words.pop()!
      if (words.length) { text(words.join(' '), W / 2, H * 0.3, 120 * pop, W - 60); text(last, W / 2, H * 0.64, 210 * pop, W - 60) } else text(last, W / 2, H / 2 + 8, 230 * pop, W - 60)
    } else text('GOAL', W / 2, H * 0.52, 330 * pop, W - 50)
  } else if (boardScene(s).startsWith('card')) {
    // the man who scored it: his number big in the club's colour, his name, and the score still there under them
    const came = Math.min(1, (s.sinceGoal! - 3.5) / 1.4), slide = (1 - came) ** 3, colour = panelColour(k.homeColor, k.homeAccent)
    const g = x.createLinearGradient(0, 0, W, 0)
    g.addColorStop(0, colour); g.addColorStop(0.62, '#0b0f17'); g.addColorStop(1, '#0b0f17')
    x.fillStyle = g
    x.fillRect(0, 0, W, H)
    if (k.homeLogo) drawLogo(x, k.homeLogo, W * 0.6 + slide * 420, 24, 380, 250)
    if (s.scorer!.number !== undefined) text(String(s.scorer!.number), W * 0.29 - slide * 500, 170, 330, 500)
    x.fillStyle = 'rgba(4,6,10,.82)'
    x.fillRect(0, 306, W, 142)
    text(s.scorer!.name.toUpperCase(), W / 2 + slide * 600, 382, 130, W - 60)
    x.fillStyle = '#0c1018'
    x.fillRect(0, 448, W, H - 448)
    text(`HOME ${s.homeScore}`, W * 0.2, 516, 84, 360)
    text(`AWAY ${s.awayScore}`, W * 0.8, 516, 84, 360, '#b9bfc9')
    text(s.clock, W / 2, 516, 76, 260, '#ffd27a')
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
    clockText(x, s.clock, 0)
    text(periodLabel(s.period), W * 0.14, 76, 78, 220)
    if (s.period <= 3) text('PERIOD', W * 0.33, 82, 40, 200, '#8f97a5')
  }
  // the ends' low bar
  const y = LIVE.main, h = LIVE.h - y
  x.fillStyle = '#0c1018'
  x.fillRect(0, y, W, h)
  clockText(x, s.clock, 1)
  text(periodLabel(s.period), W * 0.15, y + h / 2 + 4, 110, 260)
}

function paintStill(c: HTMLCanvasElement, k: BoardClubs, second: string): void {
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
  for (const [x0, w, colour, logo, name] of [[0, 256, home, k.homeLogo, 'HOME'], [256, 256, away, k.awayLogo, second]] as const) {
    const g = x.createLinearGradient(0, y, 0, STILL.h)
    g.addColorStop(0, colour)
    g.addColorStop(1, '#1b212c')
    x.fillStyle = g
    x.fillRect(x0, y, w, h)
    x.strokeStyle = 'rgba(214,220,230,.5)'
    x.lineWidth = 5
    x.strokeRect(x0 + 4, y + 4, w - 8, h - 8)
    if (logo) drawLogo(x, logo, x0 + 18, y + 30, w - 36, h - 60)
    else { x.fillStyle = WHITE; x.font = `900 64px ${FONT}`; x.fillText(name, x0 + w / 2, y + h / 2, w - 30) }
  }
  // the lower ring: the club's name on the colour, a line over and under it
  const [rx, ry, rw, rh] = RING, g = x.createLinearGradient(0, ry, 0, ry + rh)
  g.addColorStop(0, '#0a0d14'); g.addColorStop(1, home)
  x.fillStyle = g
  x.fillRect(rx, ry, rw, rh)
  x.fillStyle = WHITE
  x.fillRect(rx, ry + 12, rw, 6); x.fillRect(rx, ry + rh - 18, rw, 6)
  x.font = `900 120px ${FONT}`
  x.fillText((k.homeName ?? 'DYNASTY').toUpperCase(), rx + rw / 2, ry + rh / 2 + 8, rw - 90)
}

/** The underside: the crest on a disc of the club's colour (no crest: the club's initial). */
function paintUnder(c: HTMLCanvasElement, k: BoardClubs): void {
  const x = c.getContext('2d')!, h = UNDER, cx = h / 2, cy = h / 2, home = panelColour(k.homeColor, k.homeAccent)
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.fillStyle = '#0b0e14'
  x.fillRect(0, 0, h, h)
  for (const [r, c] of [[0.47, home], [0.435, '#0b0e14'], [0.415, home]] as const) { x.fillStyle = c; x.beginPath(); x.arc(cx, cy, h * r, 0, 7); x.fill() }
  if (k.homeLogo) drawLogo(x, k.homeLogo, cx - h * 0.29, cy - h * 0.29, h * 0.58, h * 0.58)
  else { x.fillStyle = WHITE; x.font = `900 ${h * 0.56}px ${FONT}`; x.fillText((k.homeName ?? 'D').slice(0, 1).toUpperCase(), cx, cy + h * 0.03) }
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
  private readonly under = document.createElement('canvas')
  private readonly underTex: THREE.CanvasTexture
  private guest: BoardGuest | null = null
  private shown = ''
  private last: BoardState = { homeScore: 0, awayScore: 0, period: 1, clock: '20:00', goalFlash: 0 }

  /** With `renderer` a second that only moves the clock sends the clock to the card, not the whole screen. */
  constructor(private clubs: BoardClubs, anisotropy: number, light: StandLight, private readonly renderer: THREE.WebGLRenderer | null = null, private readonly bulbs = false) {
    Object.assign(this.live, { width: LIVE.w, height: LIVE.h })
    Object.assign(this.still, { width: STILL.w, height: STILL.h })
    this.liveTex = new THREE.CanvasTexture(this.live)
    this.stillTex = new THREE.CanvasTexture(this.still)
    Object.assign(this.under, { width: UNDER, height: UNDER })
    this.underTex = new THREE.CanvasTexture(this.under)
    for (const t of [this.liveTex, this.stillTex, this.underTex]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy }

    const live: THREE.BufferGeometry[] = [], still: THREE.BufferGeometry[] = []
    for (let i = 0; i < 8; i++) {
      const a = PLAN[i]!, b = PLAN[(i + 1) % 8]!, long = i % 4 === 0, end = i % 4 === 2
      if (long) live.push(screen(a, b, [0.01, 0.99], -6, 6.2, 0.35, 0.9, [0, 0, LIVE.w, LIVE.main], LIVE))
      else if (end) {
        live.push(screen(a, b, [0.01, 0.99], -2, 6.2, 0.35, 0.6, [0, 0, LIVE.w, LIVE.main], LIVE))
        live.push(screen(a, b, [0.01, 0.99], -6, -2.3, 0.35, 0.25, [0, LIVE.main, LIVE.w, LIVE.h - LIVE.main], LIVE))
      } else still.push(screen(a, b, [0.005, 0.995], -6, 6.2, 0.3, 0.8, [i === 1 || i === 5 ? 0 : 256, STILL.band * 2, 256, STILL.h - STILL.band * 2], STILL))
      // bands: a word on each long side and end, plain colour on the corners
      const word: Rect = [0, 0, STILL.w / 4, STILL.band], plain: Rect = [2, 0, 24, STILL.band]
      still.push(screen(a, b, [-0.02, 1.02], 7, 9.6, 1.5, 0, long || end ? word : plain, STILL))
      still.push(screen(a, b, [0.02, 0.98], -9, -7, -0.6, 1.5, long || end ? [0, STILL.band, STILL.w / 4, STILL.band] : [2, STILL.band, 24, STILL.band], STILL))
    }
    // the lower ring, leaning down to the ice: the club's name on its long sides and ends, crests on its corners
    const low = PLAN.map(([x, z]) => [x * 0.7, z * 0.7] as const)
    for (let i = 0; i < 8; i++) still.push(screen(low[i]!, low[(i + 1) % 8]!, [0.02, 0.98], -13.7, -10.3, -0.55, 1.1, i % 2 ? [i === 1 || i === 5 ? 0 : 256, STILL.band * 2 + 96, 256, 256] : RING, STILL))
    // its underside, for whoever looks up from the ice
    const under = new THREE.CircleGeometry(6.2, 48)
    under.rotateX(Math.PI / 2)
    under.translate(0, -14.04, 0)
    const uv = under.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 - (uv.getX(i) - 0.5) * 0.94, 0.5 - (uv.getY(i) - 0.5) * 0.94) // (0.94: out to the disc's own edge)

    const look = (map: THREE.Texture): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ map, color: new THREE.Color(0.62, 0.62, 0.62), side: THREE.DoubleSide }) // (readable, never a lamp)
    this.group.add(new THREE.Mesh(mergeGeometries(live), look(this.liveTex)), new THREE.Mesh(mergeGeometries(still), look(this.stillTex)), new THREE.Mesh(under, look(this.underTex)))

    const BLACK = 0x15181e, STEEL = 0x7d848d, shade: number[] = [] // (each part's colour, in step with `parts`)
    const parts: THREE.BufferGeometry[] = [housing([[-9.1, 0.9], [-6.6, 1.0], [6.7, 1.0], [6.9, 1.09], [9.8, 1.09], [10.2, 0.8]]), housing([[-14, 0.6], [-10, 0.7], [-9, 0.66]])]
    shade.push(0x2a2e35, 0x33383f)
    const bar = (w: number, h: number, d: number, x: number, y: number, z: number): void => {
      const g = new THREE.BoxGeometry(w, h, d).toNonIndexed()
      g.deleteAttribute('uv')
      parts.push(g.translate(x, y, z)); shade.push(STEEL)
    }
    // a frame of pipe under the big ring, and four hangs of speakers from it, each box tipped a little further down
    for (const k of [0.74, 0.88]) for (let i = 0; i < 8; i++) {
      const a = PLAN[i]!, b = PLAN[(i + 1) % 8]!, dx = (b[0] - a[0]) * k, dz = (b[1] - a[1]) * k
      const g = new THREE.BoxGeometry(Math.hypot(dx, dz), 0.22, 0.22).toNonIndexed(); g.deleteAttribute('uv')
      parts.push(g.rotateY(-Math.atan2(dz, dx)).translate((a[0] + b[0]) / 2 * k, -9.45, (a[1] + b[1]) / 2 * k)); shade.push(STEEL)
      if (k === 0.74) for (const t of [0, 0.5]) {
        const px = a[0] + (b[0] - a[0]) * t, pz = a[1] + (b[1] - a[1]) * t, len = Math.hypot(px, pz) * 0.14
        const s = new THREE.BoxGeometry(len, 0.16, 0.16).toNonIndexed(); s.deleteAttribute('uv')
        parts.push(s.rotateY(-Math.atan2(pz, px)).translate(px * 0.81, -9.45, pz * 0.81)); shade.push(STEEL)
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < 5; i++) {
      const turn = Math.atan2(sx * 5, sz * 5), tip = 0.08 + i * 0.11
      for (const [w, h, d, z, c] of [[2.5, 0.86, 1.5, 0, BLACK], [2.2, 0.6, 0.04, 0.78, 0x4a5058]] as const) {
        const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.deleteAttribute('uv')
        parts.push(g.translate(0, 0, z).rotateX(tip).translate(0, -10.1 - i * 0.92, -i * i * 0.045).rotateY(turn).translate(sx * 11.6, 0, sz * 8.6)); shade.push(c)
      }
    }
    // the frame it hangs from, and its cables up into the roof
    for (const z of [-6, 6]) { bar(24, 0.5, 0.5, 0, 13, z); bar(24, 0.3, 0.3, 0, 11, z); for (let x = -12; x <= 12; x += 4) bar(0.25, 3, 0.25, x, 11.7, z) }
    for (const x of [-10, 10]) { bar(0.5, 0.5, 12, x, 13, 0); for (const z of [-6, 6]) bar(0.16, 36, 0.16, x, 31, z) }
    const tint = new THREE.Color()
    parts.forEach((g, i) => {
      tint.setHex(shade[i]!)
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.getAttribute('position').count }, () => tint.toArray()).flat(), 3))
    })
    // (lit like the building: what comes up off the ice reaches its underside, and it goes dark with the house)
    const shell = new THREE.Mesh(mergeGeometries(parts), light.surface({ vertexColors: true, side: THREE.DoubleSide }, 'board'))
    this.group.add(shell)
    this.setClubs(clubs)
  }

  setClubs(k: BoardClubs): void {
    this.clubs = k
    this.sides()
    this.crest()
    this.shown = ''
    this.update(this.last)
  }
  /** The narrow panels: a crest each; while a guest has the board (the home club's show) all of them are the home club's. */
  private sides(): void {
    const k = this.clubs
    paintStill(this.still, this.guest ? { ...k, awayColor: k.homeColor, awayAccent: k.homeAccent, awayLogo: k.homeLogo ?? null } : k, this.guest ? 'HOME' : 'AWAY')
    this.stillTex.needsUpdate = true
  }
  private crest(): void { paintUnder(this.under, this.clubs); this.underTex.needsUpdate = true }

  /** Give the board to a guest, or (null) back to the score and the crest. The same guest with another `key` is painted by `update`. */
  setGuest(g: BoardGuest | null): void {
    if (g === this.guest) return
    const turn = !g !== !this.guest
    this.guest = g
    if (turn) this.sides()
    this.shown = ''
    if (!g?.under) this.crest()
    this.update(this.last)
  }

  update(s: BoardState): void {
    this.last = s
    const g = this.guest, key = g ? `guest ${g.key}` : this.bulbs ? bulbKey(s) : boardKey(s)
    if (key === this.shown) return
    const tick = !g && !this.bulbs && this.shown !== '' && this.rest !== '' && this.rest === restOf(s) && this.ticked(s.clock)
    this.shown = key
    this.rest = g ? '' : restOf(s)
    if (tick) return
    if (g) {
      // (each picture starts from a clean pen, whatever the last one left)
      const pen = (c: HTMLCanvasElement, paint: (x: CanvasRenderingContext2D) => void): void => { const x = c.getContext('2d')!; x.save(); paint(x); x.restore() }
      pen(this.live, (x) => g.live(x, LIVE.w, LIVE.main, LIVE.main, LIVE.h - LIVE.main))
      if (g.under) { pen(this.under, (x) => g.under!(x, UNDER, UNDER)); this.underTex.needsUpdate = true }
    } else if (this.bulbs) bulbBoard(this.live, s, this.clubs, LIVE.main)
    else paintLive(this.live, s, this.clubs)
    this.liveTex.needsUpdate = true
  }

  /** What the screen shows besides the clock; '' = a scene of its own, or a guest: always painted whole. */
  private rest = ''
  private readonly strips = CLOCKS.map((c) => { const e = document.createElement('canvas'); e.width = c.w; e.height = c.h; return e })
  /** Only the clock has moved on: its two places alone, painted apart (the big canvas is painted whole when anything else changes). */
  private ticked(clock: string): boolean {
    if (!this.renderer || !canPut(this.renderer, this.liveTex)) return false
    const parts = this.strips.map((e, i) => {
      const c = CLOCKS[i]!, x = e.getContext('2d')! // (the big canvas's own kind: the reading kind draws the figures a shade beside)
      x.setTransform(1, 0, 0, 1, -c.x, -c.y)
      x.fillStyle = '#0c1018'
      x.fillRect(c.x, c.y, c.w, c.h)
      clockText(x, clock, i as 0 | 1)
      return { x: c.x, y: c.y, h: c.h, image: e }
    })
    putParts(this.renderer, this.liveTex, LIVE.h, parts)
    return true
  }

  dispose(): void {
    this.liveTex.dispose()
    this.stillTex.dispose()
    this.underTex.dispose()
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } })
  }
}
