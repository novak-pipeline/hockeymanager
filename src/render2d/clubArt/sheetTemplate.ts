/**
 * The blank sheet for painters (docs/WORKSHOP.md, "Uniforms"): every garment of the skater's outfit where the game cuts it
 * from, with its name, the way it hangs, and the places the game sews the number, name and crests on. Drawn, not shipped:
 * none of the bought model is in it, only where our own cuts lie.
 */
type Ctx = CanvasRenderingContext2D
export const TEMPLATE_PX = 2048

/** Garments as outlines in sheet coordinates (0..1 from the top left). */
export const TEMPLATE_AREAS: ReadonlyArray<{ name: string; hex: string; box: readonly [number, number, number, number]; note?: string; turn?: number }> = [
  { name: 'SWEATER BACK', hex: '#8fb7d9', box: [0.34, 0.162, 0.66, 0.49], note: 'hem at the top edge, collar at the bottom', turn: 180 },
  { name: 'SWEATER FRONT', hex: '#a9cbe6', box: [0.34, 0.53, 0.66, 0.845], note: 'collar at the top edge, hem at the bottom' },
  { name: 'SLEEVE', hex: '#d9c48f', box: [0.125, 0.3, 0.34, 0.7], note: 'cuff at the outer edge', turn: 90 },
  { name: 'SLEEVE', hex: '#d9c48f', box: [0.66, 0.3, 0.875, 0.7], note: 'cuff at the outer edge', turn: -90 },
  { name: 'SOCK', hex: '#c5a3d0', box: [0.02, 0.025, 0.31, 0.29], note: 'top of the sock at the top edge' },
  { name: 'SOCK', hex: '#c5a3d0', box: [0.69, 0.025, 0.98, 0.29], note: 'top of the sock at the top edge' },
  { name: 'PANTS', hex: '#a3c9a0', box: [0.02, 0.855, 0.98, 0.985] },
]
const SEWN: ReadonlyArray<{ name: string; box: readonly [number, number, number, number]; turn?: number }> = [
  { name: 'NUMBER', box: [0.445, 0.28, 0.555, 0.36], turn: 180 },
  { name: 'NAME', box: [0.442, 0.3667, 0.558, 0.3899], turn: 180 },
  { name: 'CREST', box: [0.445, 0.597, 0.555, 0.703] },
  { name: 'PATCH', box: [0.5605, 0.4873, 0.5905, 0.5173] },
  { name: 'PATCH', box: [0.4095, 0.4873, 0.4395, 0.5173] },
  { name: 'No.', box: [0.687, 0.497, 0.721, 0.541], turn: -90 },
  { name: 'No.', box: [0.279, 0.497, 0.313, 0.541], turn: 90 },
]

export function drawTemplate(ctx: Ctx, n: number): void {
  ctx.clearRect(0, 0, n, n)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const word = (s: string, x: number, y: number, px: number, turn = 0, hex = '#1c2530'): void => {
    ctx.save()
    ctx.translate(x * n, y * n)
    ctx.rotate((turn * Math.PI) / 180)
    ctx.font = `700 ${Math.round(px * n)}px "Segoe UI", Arial, sans-serif`
    ctx.fillStyle = hex
    ctx.fillText(s, 0, 0)
    ctx.restore()
  }
  for (const a of TEMPLATE_AREAS) {
    const [x0, y0, x1, y1] = a.box
    ctx.fillStyle = a.hex
    ctx.fillRect(x0 * n, y0 * n, (x1 - x0) * n, (y1 - y0) * n)
    ctx.strokeStyle = '#1c2530'
    ctx.lineWidth = n * 0.0012
    ctx.strokeRect(x0 * n, y0 * n, (x1 - x0) * n, (y1 - y0) * n)
    // (the words clear of what is sewn on)
    const cx = (x0 + x1) / 2, back = a.name === 'SWEATER BACK', front = a.name === 'SWEATER FRONT', sleeve = a.name === 'SLEEVE'
    const at: [number, number] = back ? [cx, 0.23] : front ? [cx, 0.765] : sleeve ? [cx + (cx < 0.5 ? -0.05 : 0.05), 0.5] : [cx, (y0 + y1) / 2]
    word(a.name, ...at, 0.019, a.turn)
    if (a.note) { const d = 0.026, r = ((a.turn ?? 0) * Math.PI) / 180; word(a.note, at[0] - Math.sin(r) * d, at[1] + Math.cos(r) * d, 0.0095, a.turn) }
  }
  ctx.setLineDash([n * 0.005, n * 0.004])
  for (const s of SEWN) {
    const [x0, y0, x1, y1] = s.box
    ctx.strokeStyle = '#c0392b'
    ctx.lineWidth = n * 0.001
    ctx.strokeRect(x0 * n, y0 * n, (x1 - x0) * n, (y1 - y0) * n)
    word(s.name, (x0 + x1) / 2, (y0 + y1) / 2, Math.min(0.012, (s.turn && Math.abs(s.turn) === 90 ? y1 - y0 : x1 - x0) / 4), s.turn, '#c0392b')
  }
  ctx.setLineDash([])
  ctx.strokeStyle = '#1c2530'
  ctx.lineWidth = n * 0.0012
  ctx.beginPath()
  ctx.ellipse(0.5 * n, 0.508 * n, 0.036 * n, 0.018 * n, 0, 0, Math.PI * 2)
  ctx.stroke()
  word('COLLAR', 0.5, 0.508, 0.009)
  for (const [i, s] of ['Paint over this sheet and save it as a square PNG,', '1024 or 2048 pixels a side. What you leave clear', 'keeps the kit\'s own colours. Red: the game sews', 'these on itself, over your paint.'].entries()) word(s, 0.5, 0.045 + i * 0.022, 0.0135, 0, '#3a4654')
}

export function templateCanvas(px = TEMPLATE_PX): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = px
  drawTemplate(c.getContext('2d')!, px)
  return c
}
