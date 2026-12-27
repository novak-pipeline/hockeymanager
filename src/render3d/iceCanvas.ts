/**
 * Paints the ice sheet — NHL markings at true scale plus the "lived-in" layer
 * (painted-under-ice softness, skate scuffs, snow at the boards) — to offscreen
 * canvases the 3D renderer uses as CanvasTextures. Pure DOM canvas ops, no THREE.
 *
 * Canvas ↔ world mapping (1 world unit = 1 ft, rink 200 × 85, 28 ft corners):
 *   canvas x = (worldX + 100) * PX     canvas y = (worldZ + 42.5) * PX
 * The ice mesh's UVs are built to match (see arena.ts), so canvas pixels are
 * SQUARE in world space — circles stay circles (the old 2048×1024 canvas
 * stretched every faceoff circle into an ellipse).
 *
 * All geometry below is NHL rulebook spec in feet.
 */

import { mulberry32 } from './rng'

/** Canvas pixels per foot. */
export const ICE_PX_PER_FT = 14
export const RINK_HALF_L = 100
export const RINK_HALF_W = 42.5
/**
 * The faceoff dots as painted (NHL sheet, feet: end dots 20 ft off the goal
 * line and 44 ft apart, neutral dots 5 ft outside the blue line). The agent
 * engine drops the puck on these (src/engine/agent/rink.ts DOT_*), and VT7
 * judges the drawn puck and centres against them (W3 S3).
 */
export const ICE_DOTS = { endX: 69, neutralX: 20, y: 22 } as const
export const RINK_CORNER_R = 28

const PX = ICE_PX_PER_FT
const W = Math.round(RINK_HALF_L * 2 * PX)
const H = Math.round(RINK_HALF_W * 2 * PX)

// (matched to broadcast footage, 2026-12-22: paint under an inch of ice reads washed out, never poster-bright)
// (deeper than they look right on a flat canvas: the frost, the light and the lens all lift them. Max, 2026-12-24:
// stronger lines)
const RED = '#a01c33'
const BLUE = '#26327a'
const CREASE = 'rgba(74, 132, 206, 0.62)'
const INCH = 1 / 12

const X = (x: number) => (x + RINK_HALF_L) * PX
const Z = (z: number) => (z + RINK_HALF_W) * PX

function rinkPath(ctx: CanvasRenderingContext2D, inset = 0): void {
  ctx.beginPath()
  ctx.roundRect(inset * PX, inset * PX, W - inset * 2 * PX, H - inset * 2 * PX, (RINK_CORNER_R - inset) * PX)
}

function line(ctx: CanvasRenderingContext2D, x1: number, z1: number, x2: number, z2: number, widthFt: number, color: string): void {
  ctx.strokeStyle = color
  ctx.lineWidth = Math.max(1.5, widthFt * PX)
  ctx.beginPath()
  ctx.moveTo(X(x1), Z(z1))
  ctx.lineTo(X(x2), Z(z2))
  ctx.stroke()
}

function circle(ctx: CanvasRenderingContext2D, x: number, z: number, r: number, widthFt: number, color: string): void {
  ctx.strokeStyle = color
  ctx.lineWidth = Math.max(1.5, widthFt * PX)
  ctx.beginPath()
  ctx.arc(X(x), Z(z), r * PX, 0, Math.PI * 2)
  ctx.stroke()
}

function disc(ctx: CanvasRenderingContext2D, x: number, z: number, r: number, color: string): void {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(X(x), Z(z), r * PX, 0, Math.PI * 2)
  ctx.fill()
}

/** End-zone faceoff spot: circle, hash marks, L-marks, striped dot. */
function endZoneCircle(ctx: CanvasRenderingContext2D, x: number, z: number): void {
  const w = 2 * INCH
  circle(ctx, x, z, 15, w, RED)
  // Hash marks: 2 ft long, 5'11" apart, off the sides of the circle nearest
  // the boards and nearest the middle (where the wingers line up).
  for (const zs of [-1, 1]) {
    for (const dx of [-2.96, 2.96]) {
      const zEdge = z + zs * Math.sqrt(15 * 15 - dx * dx)
      line(ctx, x + dx, zEdge, x + dx, zEdge + zs * 2, w, RED)
    }
  }
  // L-marks around the dot (centers line up here).
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cx0 = x + sx * 2
      const cz0 = z + sz * 0.75
      line(ctx, cx0, cz0, cx0 + sx * 4, cz0, w, RED)
      line(ctx, cx0, cz0, cx0, cz0 + sz * 3, w, RED)
    }
  }
  // 2 ft dot with the two white inner stripes
  disc(ctx, x, z, 1, RED)
  ctx.fillStyle = 'rgba(240,244,248,0.9)'
  for (const s of [-1, 1]) {
    ctx.fillRect(X(x - 0.8), Z(z + s * 0.42) - 0.12 * PX, 1.6 * PX, 0.24 * PX)
  }
}

function crease(ctx: CanvasRenderingContext2D, sign: 1 | -1): void {
  const gx = sign * 89
  const inward = -sign // toward center ice
  ctx.save()
  // straight 4.5 ft sides at ±4 ft, then the 6 ft arc
  ctx.beginPath()
  ctx.moveTo(X(gx), Z(-4))
  ctx.lineTo(X(gx + inward * 4.5), Z(-4))
  const a0 = Math.asin(4 / 6)
  const cxp = X(gx)
  const czp = Z(0)
  if (inward < 0) {
    ctx.arc(cxp, czp, 6 * PX, Math.PI + a0, Math.PI - a0, true)
  } else {
    ctx.arc(cxp, czp, 6 * PX, -a0, a0, false)
  }
  ctx.lineTo(X(gx + inward * 4.5), Z(4))
  ctx.lineTo(X(gx), Z(4))
  ctx.closePath()
  ctx.fillStyle = CREASE
  ctx.fill()
  ctx.strokeStyle = RED
  ctx.lineWidth = Math.max(1.5, 2 * INCH * PX)
  ctx.stroke()
  ctx.restore()
}

/**
 * The home club's logo at centre ice (a mod logo pack), painted under the ice:
 * fits a ~26 ft circle, slightly faded, oriented to read from the main
 * (-Z) broadcast side.
 */
function clubCenterLogo(ctx: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }): void {
  const cx0 = X(0)
  const cz0 = Z(0)
  const box = 26 * PX
  const k = Math.min(box / img.width, box / img.height)
  const w = img.width * k
  const h = img.height * k
  ctx.save()
  ctx.globalAlpha = 0.88
  ctx.translate(cx0, cz0)
  ctx.rotate(Math.PI)
  ctx.drawImage(img, -w / 2, -h / 2, w, h)
  ctx.restore()
}

/** Fictional center-ice league roundel — shipped DB is fictional by default. */
function centerLogo(ctx: CanvasRenderingContext2D): void {
  const cx0 = X(0)
  const cz0 = Z(0)
  const R = 10.5 * PX
  ctx.save()
  ctx.globalAlpha = 0.86
  const g = ctx.createRadialGradient(cx0, cz0 - R * 0.3, R * 0.1, cx0, cz0, R)
  g.addColorStop(0, '#20355f')
  g.addColorStop(1, '#0f1e3d')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(cx0, cz0, R, 0, Math.PI * 2)
  ctx.fill()
  ctx.lineWidth = 0.55 * PX
  ctx.strokeStyle = '#c9d3e0'
  ctx.beginPath()
  ctx.arc(cx0, cz0, R - 0.8 * PX, 0, Math.PI * 2)
  ctx.stroke()
  ctx.lineWidth = 0.18 * PX
  ctx.strokeStyle = '#b8323c'
  ctx.beginPath()
  ctx.arc(cx0, cz0, R - 1.6 * PX, 0, Math.PI * 2)
  ctx.stroke()
  // Text reads correctly from the main (−Z) broadcast side: that camera sees
  // this canvas rotated 180° (screen-right = world −X, screen-up = world +Z).
  ctx.translate(cx0, cz0)
  ctx.rotate(Math.PI)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#e9eef5'
  ctx.font = `italic 900 ${3.6 * PX}px "Arial Black", Impact, sans-serif`
  ctx.fillText('DYNASTY', 0, 0, 2 * R - 5 * PX)
  ctx.fillStyle = '#d3dbe6'
  ctx.font = `700 ${1.5 * PX}px Arial, sans-serif`
  ctx.fillText('H O C K E Y', 0, 3.9 * PX)
  ctx.restore()
}

/** Fictional ice ads (painted under the surface, so faded). */
function iceAds(ctx: CanvasRenderingContext2D): void {
  const ads: Array<{ x: number; text: string; color: string }> = [
    { x: -12.5, text: 'NORTHPEAK', color: '#1b6fb3' },
    { x: 12.5, text: 'GLACIER AIR', color: '#b3261e' },
  ]
  for (const ad of ads) {
    for (const z of [-31, 31]) {
      ctx.save()
      ctx.translate(X(ad.x), Z(z))
      ctx.rotate(Math.PI) // read from the broadcast side
      ctx.globalAlpha = 0.62
      ctx.fillStyle = ad.color
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `italic 900 ${2.4 * PX}px "Arial Black", Impact, sans-serif`
      ctx.fillText(ad.text, 0, 0, 19 * PX)
      ctx.restore()
    }
  }
}

/**
 * Logos and ads (not the lines, which stay sharp and strong): paint or cloth laid between floods, seen through an inch of
 * ice. Its edges are a little soft, it is worn thin where men turn, and the ice over it takes some of its colour.
 */
const UNDER_ICE = {
  // (a club's black stays black and its crest sharp enough to know: Max's stronger lines, for the paint too)
  logo: { strength: 0.95, blurFt: 0.055, worn: 0.5 },
  ads: { strength: 0.92, blurFt: 0.085, worn: 0.75 },
} as const
function underIce(ctx: CanvasRenderingContext2D, at: ReadonlyArray<readonly [x: number, z: number, r: number]>, look: { strength: number; blurFt: number; worn: number }, draw: (c: CanvasRenderingContext2D) => void): void {
  const layer = document.createElement('canvas')
  layer.width = W
  layer.height = H
  const c = layer.getContext('2d')
  if (!c) throw new Error('Could not get 2D context for the paint under the ice')
  draw(c)
  const rng = mulberry32(0x0ad5)
  c.globalCompositeOperation = 'destination-out'
  c.lineCap = 'round'
  for (const [x, z, r] of at) {
    for (let i = 0; i < r * 2.4; i++) {
      const a = rng() * 6.283, d = Math.sqrt(rng()) * r, px = X(x + Math.cos(a) * d), py = Z(z + Math.sin(a) * d * 0.8), rr = (1 + rng() * 3.4) * PX
      const g = c.createRadialGradient(px, py, 0, px, py, rr)
      g.addColorStop(0, `rgba(0,0,0,${(0.06 + rng() * 0.2) * look.worn})`)
      g.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = g
      c.fillRect(px - rr, py - rr, rr * 2, rr * 2)
    }
    for (let i = 0; i < r * 7; i++) {
      const a = rng() * 6.283, d = Math.sqrt(rng()) * r, R = (3 + rng() * 16) * PX, a0 = rng() * 6.283
      c.strokeStyle = `rgba(0,0,0,${(0.08 + rng() * 0.24) * look.worn})`
      c.lineWidth = (0.05 + rng() * rng() * 0.3) * PX
      c.beginPath()
      c.arc(X(x + Math.cos(a) * d) - Math.cos(a0) * R, Z(z + Math.sin(a) * d * 0.8) - Math.sin(a0) * R, R, a0, a0 + (1 + rng() * 4) * PX / R)
      c.stroke()
    }
  }
  ctx.save()
  ctx.globalAlpha = look.strength
  ctx.filter = `blur(${(look.blurFt * PX).toFixed(2)}px)`
  ctx.drawImage(layer, 0, 0)
  ctx.restore()
}

/** Skate-mark arcs clustered where play actually happens. */
function scuffs(ctx: CanvasRenderingContext2D, rng: () => number, forRoughness: boolean): void {
  const hot: Array<[number, number, number, number]> = [
    // x, z, radius, weight
    [0, 0, 18, 1.2],
    [-69, -22, 16, 1.4], [-69, 22, 16, 1.4], [69, -22, 16, 1.4], [69, 22, 16, 1.4],
    [-80, 0, 14, 2.2], [80, 0, 14, 2.2],
    [-20, -22, 9, 0.7], [-20, 22, 9, 0.7], [20, -22, 9, 0.7], [20, 22, 9, 0.7],
    [-45, 0, 40, 1.6], [45, 0, 40, 1.6],
  ]
  const total = hot.reduce((a, h) => a + h[3], 0)
  ctx.save()
  ctx.lineCap = 'round'
  for (let i = 0; i < 2600; i++) {
    let pick = rng() * total
    let h = hot[0]!
    for (const c of hot) {
      pick -= c[3]
      if (pick <= 0) { h = c; break }
    }
    const ang = rng() * Math.PI * 2
    const rr = Math.sqrt(rng()) * h[2]
    const x = h[0] + Math.cos(ang) * rr
    const z = h[1] + Math.sin(ang) * rr * 0.8
    const arcR = (4 + rng() * 22) * PX
    const a0 = rng() * Math.PI * 2
    const sweep = (0.08 + rng() * 0.35) * (rng() < 0.5 ? -1 : 1)
    if (forRoughness) {
      ctx.strokeStyle = `rgba(255,255,255,${0.12 + rng() * 0.2})`
      ctx.lineWidth = 0.18 * PX + rng() * 0.25 * PX
    } else {
      ctx.strokeStyle = rng() < 0.7 ? `rgba(255,255,255,${0.08 + rng() * 0.16})` : `rgba(118,126,136,${0.05 + rng() * 0.08})`
      ctx.lineWidth = 0.05 * PX + rng() * 0.08 * PX
    }
    ctx.beginPath()
    ctx.arc(X(x) - Math.cos(a0) * arcR, Z(z) - Math.sin(a0) * arcR, arcR, a0, a0 + sweep, sweep < 0)
    ctx.stroke()
  }
  ctx.restore()
}

/** Snow / shaved ice piled against the boards. */
function boardSnow(ctx: CanvasRenderingContext2D, alpha: number): void {
  ctx.save()
  rinkPath(ctx, 0)
  ctx.clip()
  for (let i = 0; i < 6; i++) {
    ctx.strokeStyle = `rgba(255,255,255,${alpha * (1 - i / 6)})`
    ctx.lineWidth = (0.6 + i * 0.9) * PX
    rinkPath(ctx, 0)
    ctx.stroke()
  }
  ctx.restore()
}

/** Paint the full rink color texture. */
export function buildIceCanvas(opts: { centerLogo?: (CanvasImageSource & { width: number; height: number }) | null; clean?: boolean; /** no advertising in the ice (the old broadcasts) */ plain?: boolean } = {}): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not get 2D context for ice canvas')
  const rng = mulberry32(0x1ce)

  // ── base: near-neutral white with faint cloudiness (ice depth variation) ─
  ctx.fillStyle = '#e6e7e7'
  ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 90; i++) {
    const x = rng() * W
    const y = rng() * H
    const r = (10 + rng() * 40) * PX
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    const tint = rng() < 0.5 ? '255,255,255' : '206,210,214'
    g.addColorStop(0, `rgba(${tint},${0.09 + rng() * 0.13})`)
    g.addColorStop(1, `rgba(${tint},0)`)
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }

  ctx.save()
  rinkPath(ctx)
  ctx.clip()

  // ── lines ────────────────────────────────────────────────────────────────
  // Centre red line: 12", with the rulebook's white interruptions.
  line(ctx, 0, -RINK_HALF_W, 0, RINK_HALF_W, 1, RED)
  ctx.fillStyle = 'rgba(238,243,247,0.95)'
  for (let z = -RINK_HALF_W + 1; z < RINK_HALF_W; z += 2.5) {
    ctx.fillRect(X(-0.1), Z(z), 0.2 * PX, 0.9 * PX)
  }
  for (const bx of [-25, 25]) line(ctx, bx, -RINK_HALF_W, bx, RINK_HALF_W, 1, BLUE)
  for (const gx of [-89, 89]) line(ctx, gx, -RINK_HALF_W, gx, RINK_HALF_W, 2 * INCH, RED)

  const club = opts.centerLogo
  underIce(ctx, [[0, 0, 12]], UNDER_ICE.logo, (c) => (club && club.width > 0 ? clubCenterLogo(c, club) : centerLogo(c)))
  circle(ctx, 0, 0, 15, 2 * INCH, BLUE)
  disc(ctx, 0, 0, 0.5, BLUE)

  for (const ex of [-ICE_DOTS.endX, ICE_DOTS.endX]) for (const ez of [-ICE_DOTS.y, ICE_DOTS.y]) endZoneCircle(ctx, ex, ez)
  for (const nx of [-ICE_DOTS.neutralX, ICE_DOTS.neutralX]) for (const nz of [-ICE_DOTS.y, ICE_DOTS.y]) disc(ctx, nx, nz, 1, RED)

  crease(ctx, -1)
  crease(ctx, 1)

  // Trapezoid behind each net: 22 ft at the goal line → 28 ft at the boards.
  for (const s of [-1, 1] as const) {
    line(ctx, s * 89, -11, s * 100, -14, 2 * INCH, RED)
    line(ctx, s * 89, 11, s * 100, 14, 2 * INCH, RED)
  }
  // Referee's crease (10 ft semicircle) on the broadcast-side boards.
  ctx.strokeStyle = RED
  ctx.lineWidth = Math.max(1.5, 2 * INCH * PX)
  ctx.beginPath()
  ctx.arc(X(0), Z(-RINK_HALF_W), 10 * PX, 0, Math.PI)
  ctx.stroke()

  if (!opts.plain) underIce(ctx, [-12.5, 12.5].flatMap((x) => [-31, 31].map((z) => [x, z, 8] as const)), UNDER_ICE.ads, iceAds)

  // ── "painted under the ice": a thin frost veil softens all paint ─────────
  ctx.fillStyle = 'rgba(232,233,234,0.17)'
  ctx.fillRect(0, 0, W, H)

  // clean: a fresh flood (art-style look test) — no skate scuffs, a touch of board snow
  if (!opts.clean) scuffs(ctx, rng, false)
  boardSnow(ctx, opts.clean ? 0.1 : 0.45)

  // The dasher blocks a little of the overhead rig near the kick plate: a touch of shade along the wall (the owner
  // wants the light even, no dark corners), following the corner radius.
  for (let i = 1; i <= 32; i++) {
    rinkPath(ctx)
    ctx.lineWidth = 7 * PX * (i / 32) ** 2
    ctx.strokeStyle = 'rgba(40,46,54,0.0085)'
    ctx.stroke()
  }
  ctx.restore()

  return canvas
}

/**
 * Roughness map (green channel read by three.js): polished ice is dark (glossy),
 * skate-worn areas and board snow are lighter (rougher), which breaks up the
 * overhead-light reflections exactly where the ice gets chewed up.
 */
export function buildIceRoughnessCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not get 2D context for ice roughness')
  const rng = mulberry32(0x1ce)
  ctx.fillStyle = 'rgb(60,60,60)'
  ctx.fillRect(0, 0, W, H)
  scuffs(ctx, rng, true)
  boardSnow(ctx, 0.5)
  return canvas
}
