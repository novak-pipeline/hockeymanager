/**
 * The banners in the rafters: one family of cloth. How a title or a retired number is painted (the club's own colours, its crest, the
 * game's display letters, a woven edge), the folds and the slow sway of the cloth, and the light on it. The arena hangs them
 * (arena.ts) and banner night raises the newest (pregame/bannerNight.ts).
 */
import * as THREE from 'three'
import { css, kitFor, luminance, mix, rgb } from './palette'
import { drawLogo, type LogoImage, type RafterBanner } from './textures'

/** How big a banner is, ft. */
export const BANNER_W = 11, BANNER_H = BANNER_W * (416 / 256)
/** Never paper white: a lit banner stays under the ice. */
const THREAD = 0xe9e4d8, INK = 0x14161b, W = 512, H = 832
const DISPLAY = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif'

export interface BannerCloth { field: number; band: number; line: number; ink: number }

const loud = (c: number): number => { const v = rgb(c); return Math.max(...v) - Math.min(...v) }
/** Two colours that stand apart as cloth: by light, or by hue. */
const apart = (a: number, b: number): boolean => Math.abs(luminance(a) - luminance(b)) > 0.2 || Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]!)) > 130

/**
 * What a club's banners are sewn from. The field is the sweater's colour; a black or charcoal club hangs its other colour, if that is a
 * strong one, with black in the band (a black cloth in a dark roof is a hole). A club of one colour has thread white for the rest.
 */
export function bannerCloth(color: number, club?: readonly number[]): BannerCloth {
  const kit = kitFor(color, 'home', club), all = [kit.jersey, ...(club ?? []), kit.trim, kit.trim2]
  const dark = luminance(kit.jersey) < 0.1 && loud(kit.jersey) < 60
  const own = dark ? all.find((c) => loud(c) > 80 && luminance(c) < 0.75) : undefined
  const field = own ?? (dark ? mix(kit.jersey, 0x59616e, 0.45) : luminance(kit.jersey) > 0.8 ? mix(kit.jersey, 0x8d96a3, 0.35) : kit.jersey)
  const ink = luminance(field) > 0.5 ? INK : THREAD
  const band = (own ? kit.jersey : all.find((c) => c !== kit.jersey && apart(c, field))) ?? (ink === INK ? INK : mix(field, 0x000000, 0.45))
  const line = [...all, THREAD, INK].find((c) => apart(c, field) && apart(c, band)) ?? THREAD
  return { field, band, line: luminance(line) > 0.85 ? THREAD : line, ink }
}

/** Letters no wider than `max`: narrowed, never cut. */
function letters(x: CanvasRenderingContext2D, text: string, size: number, cx: number, y: number, max: number, spread = 0): void {
  x.font = `800 ${size}px ${DISPLAY}`
  ;(x as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${spread}px`
  const w = x.measureText(text).width - spread
  x.save()
  x.translate(cx + spread / 2, y)
  if (w > max) x.scale(max / w, 1)
  x.fillText(text, 0, 0)
  x.restore()
}

/** The crest on a round patch of pale cloth with a sewn rim, so it reads on any colour. */
function patch(x: CanvasRenderingContext2D, logo: LogoImage | null | undefined, cy: number, r: number, c: BannerCloth, name: string): void {
  if (!logo && !name) return
  const cx = W / 2
  x.fillStyle = css(c.band); x.beginPath(); x.arc(cx, cy, r + 11, 0, 7); x.fill()
  x.fillStyle = css(THREAD); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill()
  x.setLineDash([7, 5]); x.lineWidth = 3; x.strokeStyle = css(c.line === THREAD ? c.field : c.line)
  x.beginPath(); x.arc(cx, cy, r + 5, 0, 7); x.stroke(); x.setLineDash([])
  const s = r * 1.42
  if (logo) { drawLogo(x, logo, cx - s / 2, cy - s / 2, s, s); return }
  // (a club without a crest: its first letter)
  x.fillStyle = css(luminance(c.band) < 0.5 ? c.band : INK); letters(x, name.trim().charAt(0).toUpperCase(), r * 1.7, cx, cy + r * 0.6, r * 1.5)
}

/** One banner. Only the sim's own records go up: a title and its year, or a number and the man's surname. */
export function paintRafterBanner(b: RafterBanner, c: BannerCloth, logo?: LogoImage | null, name = ''): HTMLCanvasElement {
  const el = document.createElement('canvas'), x = el.getContext('2d')!
  el.width = W; el.height = H
  x.fillStyle = css(c.field); x.fillRect(0, 0, W, H)
  // the woven edge: a band in the second colour, a twisted cord in the third
  const E = 26
  x.fillStyle = css(c.band); x.fillRect(0, 0, W, E); x.fillRect(0, H - E, W, E); x.fillRect(0, 0, E, H); x.fillRect(W - E, 0, E, H)
  x.lineWidth = 9; x.strokeStyle = css(c.line); x.strokeRect(E + 9, E + 9, W - 2 * E - 18, H - 2 * E - 18)
  x.lineWidth = 9; x.strokeStyle = css(mix(c.line, 0x000000, 0.35)); x.setLineDash([6, 8]); x.strokeRect(E + 9, E + 9, W - 2 * E - 18, H - 2 * E - 18); x.setLineDash([])
  x.textAlign = 'center'; x.textBaseline = 'alphabetic'
  const room = W - 2 * E - 56
  if (b.kind === 'title') {
    patch(x, logo, 212, 134, c, name)
    x.fillStyle = css(c.band); x.fillRect(E + 14, 392, W - 2 * E - 28, 124)
    x.fillStyle = css(c.line); x.fillRect(E + 14, 384, W - 2 * E - 28, 8); x.fillRect(E + 14, 516, W - 2 * E - 28, 8)
    x.fillStyle = css(luminance(c.band) > 0.5 ? INK : THREAD); letters(x, 'CHAMPIONS', 112, W / 2, 492, room - 8, 2)
    x.fillStyle = css(c.ink); letters(x, String(b.year), 262, W / 2, 748, room)
  } else {
    patch(x, logo, 138, 70, c, name)
    x.fillStyle = css(c.ink); letters(x, String(b.number), 440, W / 2, 566, room)
    x.fillStyle = css(c.band); x.fillRect(E + 14, 622, W - 2 * E - 28, 124)
    x.fillStyle = css(c.line); x.fillRect(E + 14, 614, W - 2 * E - 28, 8); x.fillRect(E + 14, 746, W - 2 * E - 28, 8)
    x.fillStyle = css(luminance(c.band) > 0.5 ? INK : THREAD); letters(x, b.name.toUpperCase(), 104, W / 2, 720, room - 8, 2)
  }
  // the weave: threads across and down, no two rows quite the same
  for (let y = 0; y < H; y += 3) { x.fillStyle = `rgba(${y % 2 ? '0,0,0' : '255,255,255'},${(0.02 + 0.03 * Math.abs(Math.sin(y * 12.9898) % 1)).toFixed(3)})`; x.fillRect(0, y, W, 1) }
  for (let i = 0; i < W; i += 3) { x.fillStyle = `rgba(0,0,0,${(0.02 + 0.035 * Math.abs(Math.sin(i * 78.233) % 1)).toFixed(3)})`; x.fillRect(i, 0, 1, H) }
  // the pocket the pole runs through, and the seam under it
  x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(0, 13, W, 3); x.fillRect(0, H - 15, W, 3)
  return el
}

/** The display letters are there (or this page has none): what was painted before that is painted again. */
let ready = false
export const bannerFontReady = (): boolean => ready
export function whenBannerFont(then: () => void): void {
  if (ready || typeof document === 'undefined' || !document.fonts?.load) return
  document.fonts.load(`800 64px "Barlow Condensed"`, 'CHAMPIONS 0123456789').then((f) => { if (f.length) { ready = true; then() } }, () => {})
}

export const bannerSheet = (): THREE.PlaneGeometry => new THREE.PlaneGeometry(BANNER_W, BANNER_H, 20, 14)

/**
 * Cloth on a pole: held along its top, free below. It hangs in soft folds, breathes a few inches in the air of the building, and the
 * lamps above rake across it. `time` is the building's clock; two banners side by side do not move together.
 */
export function hangCloth<M extends THREE.MeshBasicMaterial>(m: M, time: { value: number }, seed: number): M {
  const had = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey(), uSeed = { value: seed }
  m.onBeforeCompile = (s, r) => {
    had(s, r)
    Object.assign(s.uniforms, { uClothT: time, uClothSeed: uSeed })
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
uniform float uClothT; uniform float uClothSeed; varying float vRake; varying float vDown;
float clothAt(vec2 q) {
  float free = clamp(0.5 - q.y / ${BANNER_H.toFixed(3)}, 0.0, 1.0), t = uClothT, a = uClothSeed * 2.4;
  float folds = 0.17 * sin(q.x * 1.5 + a) + 0.09 * sin(q.x * 3.1 - a * 1.7 + q.y * 0.12);
  float air = 0.26 * sin(t * 0.7 + a + q.y * 0.28) + 0.13 * sin(t * 1.13 - a + q.x * 0.42 + q.y * 0.35);
  return folds * (0.45 + 0.55 * free) + air * free;
}`).replace('#include <begin_vertex>', `#include <begin_vertex>
  { float z0 = clothAt(position.xy), dx = clothAt(position.xy + vec2(0.1, 0.0)) - z0, dy = clothAt(position.xy + vec2(0.0, 0.1)) - z0;
    transformed.z += z0; vRake = dot(normalize(vec3(-dx, -dy, 0.1)), normalize(vec3(0.62, 0.5, 0.6))); vDown = 0.5 - position.y / ${BANNER_H.toFixed(3)}; }`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRake; varying float vDown;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= (0.42 + 0.78 * clamp(vRake, 0.0, 1.0)) * mix(1.06, 0.84, vDown);')
  }
  m.customProgramCacheKey = () => `${key}-cloth`
  return m
}
