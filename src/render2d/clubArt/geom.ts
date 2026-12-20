/**
 * Tiny path kit for the club art (crests, emblems, jersey swatches): SVG path strings made only of
 * absolute M / L / Q / C / T / Z commands, so one string serves an SVG <path> and a canvas Path2D,
 * and `place()` can scale and move any of them by rewriting its coordinate pairs.
 */

const f = (n: number): string => (Math.round(n * 100) / 100).toString()

/** Polygon through the given points (x0, y0, x1, y1, ...). */
export function poly(...p: number[]): string {
  let d = `M${f(p[0]!)} ${f(p[1]!)}`
  for (let i = 2; i < p.length; i += 2) d += ` L${f(p[i]!)} ${f(p[i + 1]!)}`
  return d + ' Z'
}

/** Open polyline (for strokes). */
export function line(...p: number[]): string {
  let d = `M${f(p[0]!)} ${f(p[1]!)}`
  for (let i = 2; i < p.length; i += 2) d += ` L${f(p[i]!)} ${f(p[i + 1]!)}`
  return d
}

export function rect(x: number, y: number, w: number, h: number): string {
  return poly(x, y, x + w, y, x + w, y + h, x, y + h)
}

const K = 0.5523

/** Ellipse as four cubic arcs, optionally rotated (degrees). */
export function ellipse(cx: number, cy: number, rx: number, ry: number, rot = 0): string {
  const a = (rot * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  const P = (x: number, y: number): string => `${f(cx + x * c - y * s)} ${f(cy + x * s + y * c)}`
  return (
    `M${P(rx, 0)}` +
    ` C${P(rx, ry * K)} ${P(rx * K, ry)} ${P(0, ry)}` +
    ` C${P(-rx * K, ry)} ${P(-rx, ry * K)} ${P(-rx, 0)}` +
    ` C${P(-rx, -ry * K)} ${P(-rx * K, -ry)} ${P(0, -ry)}` +
    ` C${P(rx * K, -ry)} ${P(rx, -ry * K)} ${P(rx, 0)} Z`
  )
}

export const circle = (cx: number, cy: number, r: number): string => ellipse(cx, cy, r, r)

/** A ring (fill with evenodd). */
export const ring = (cx: number, cy: number, r: number, w: number): string => `${circle(cx, cy, r)} ${circle(cx, cy, r - w)}`

/** n-pointed star, first point straight up (rot in degrees). */
export function star(cx: number, cy: number, R: number, r: number, n: number, rot = 0): string {
  const p: number[] = []
  for (let i = 0; i < n * 2; i++) {
    const a = ((rot - 90) * Math.PI) / 180 + (i * Math.PI) / n
    const rr = i % 2 === 0 ? R : r
    p.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr)
  }
  return poly(...p)
}

/** A thick bar between two points (capsule-free rectangle), width w. */
export function bar(x0: number, y0: number, x1: number, y1: number, w: number): string {
  const dx = x1 - x0
  const dy = y1 - y0
  const L = Math.hypot(dx, dy) || 1
  const nx = (-dy / L) * (w / 2)
  const ny = (dx / L) * (w / 2)
  return poly(x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny)
}

/** A leaf / feather: pointed both ends, from (x0,y0) to (x1,y1), max half-width w. */
export function leaf(x0: number, y0: number, x1: number, y1: number, w: number, bend = 0): string {
  const mx = (x0 + x1) / 2
  const my = (y0 + y1) / 2
  const dx = x1 - x0
  const dy = y1 - y0
  const L = Math.hypot(dx, dy) || 1
  const nx = -dy / L
  const ny = dx / L
  const a = w * 2 + bend
  const b = -w * 2 + bend
  return `M${f(x0)} ${f(y0)} Q${f(mx + nx * a)} ${f(my + ny * a)} ${f(x1)} ${f(y1)} Q${f(mx + nx * b)} ${f(my + ny * b)} ${f(x0)} ${f(y0)} Z`
}

/** Wavy line across [x0, x1] at height y (for strokes): n crests of amplitude a. */
export function wave(x0: number, x1: number, y: number, a: number, n: number): string {
  const step = (x1 - x0) / (n * 2)
  let d = `M${f(x0)} ${f(y)}`
  for (let i = 0; i < n * 2; i++) {
    const xa = x0 + step * i
    d += ` Q${f(xa + step / 2)} ${f(y + (i % 2 === 0 ? -a : a))} ${f(xa + step)} ${f(y)}`
  }
  return d
}

/**
 * Scale a path by `s` about (cx, cy) of its own box, then move that point to (tx, ty).
 * Works because every command in this kit carries only absolute coordinate pairs.
 */
export function place(d: string, s: number, tx: number, ty: number, cx = 50, cy = 50): string {
  let i = 0
  return d.replace(/-?\d+(?:\.\d+)?/g, (m) => {
    const v = Number(m)
    const out = i % 2 === 0 ? tx + (v - cx) * s : ty + (v - cy) * s
    i++
    return f(out)
  })
}
