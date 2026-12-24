/**
 * What a club's crowd wears, so that you can name the club from the wide camera: its colours in the order they count, and
 * how many of its fans wear each. A black or white club is told by its second colour, so that one leads the stands.
 */
type Rgb = readonly [number, number, number]
const rgb = (h: number): Rgb => [(h >> 16) & 255, (h >> 8) & 255, h & 255]
const chroma = (h: number): number => { const v = rgb(h); return Math.max(...v) - Math.min(...v) }
const top = (h: number): number => Math.max(...rgb(h))
const apart = (a: number, b: number): number => { const p = rgb(a), q = rgb(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) }
const WHITE = 0xf4f4f2

/** A colour that says something from far away: not black, white or grey, nor so deep that it reads as black. */
export const isLoud = (h: number): boolean => chroma(h) > 70 && top(h) > 120

/** Deep navy or maroon cloth turns black in the stands: the same colour, as light as a fan's replica needs to show it. */
export function readable(h: number): number {
  const m = top(h)
  if (chroma(h) < 24 || m >= 125) return h
  const [r, g, b] = rgb(h).map((v) => Math.round((v * 125) / m)) as unknown as Rgb
  return (r << 16) | (g << 8) | b
}

/** The colours of `list` that are really different, first come first. */
export function distinct(list: ReadonlyArray<number | undefined>, n = 3): number[] {
  const out: number[] = []
  for (const c of list) if (c !== undefined && out.length < n && out.every((o) => apart(o, c) > 60)) out.push(c)
  return out
}

/** The club's colours, and the share of its fans in each (adds up to 1). `list`: the home sweater first. */
export function fanMix(list: readonly number[]): Array<readonly [colour: number, share: number]> {
  const all = distinct(list, 4), main = all[0] ?? WHITE, loud = all.filter(isLoud), light = top(main) > 200 && chroma(main) < 40
  const parts: Array<[number, number]> = []
  const add = (c: number | undefined, w: number): void => {
    if (c === undefined) return
    const was = parts.find((p) => apart(p[0], c) < 60)
    if (was) was[1] += w; else parts.push([c, w])
  }
  // (deep navy or maroon still leads, a little lighter, but its second colour does more of the work)
  const deep = !isLoud(main)
  if (chroma(main) >= 24) { add(main, deep ? 0.52 : 0.62); add(all.find((c) => c !== main && chroma(c) >= 24), deep ? 0.32 : 0.2); add(WHITE, 0.17) }
  else if (loud.length) { add(loud[0], light ? 0.46 : 0.5); add(main, light ? 0.42 : 0.32); add(loud[1], 0.08); if (!light) add(WHITE, 0.1) }
  else { add(main, 0.5); add(all[1], 0.26); add(light ? 0x9aa0a8 : WHITE, 0.24) }
  const sum = parts.reduce((a, p) => a + p[1], 0)
  return parts.map(([c, w]) => [readable(c), w / sum] as const)
}

/** One of them, by a roll 0..1. */
export function pickMix(mix: ReadonlyArray<readonly [number, number]>, roll: number): number {
  let r = roll
  for (const [c, w] of mix) { r -= w; if (r < 0) return c }
  return mix[mix.length - 1]![0]
}
