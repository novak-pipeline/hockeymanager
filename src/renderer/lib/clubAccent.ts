/** A club's colours made to work on a dark ground: Season Wrapped's cards and the numbers charts paint with these. */
export function hex(c: number): string {
  return `#${(c >>> 0).toString(16).padStart(6, '0').slice(-6)}`
}

function luminance(c: number): number {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255
  const f = (v: number): number => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

function lighten(c: number, k: number): number {
  const ch = (shift: number): number => {
    const v = (c >> shift) & 255
    return Math.round(v + (255 - v) * k)
  }
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}

/** The team's most vivid usable colour on a near-black card: a club whose
 *  primary is navy/black leads with its secondary instead. */
export function accentOf(t: { primary: number; secondary: number } | undefined): { a: string; b: string } {
  if (!t) return { a: '#8b5cf6', b: '#22d3ee' }
  const p = t.primary, s = t.secondary
  const pl = luminance(p), sl = luminance(s)
  // Navy/black/deep-maroon primaries vanish on a near-black card; lead with
  // the partner colour when it is the brighter, still-coloured one.
  const lead = pl < 0.07 && sl > pl && sl < 0.8 ? s : p
  const other = lead === p ? s : p
  // Still too deep to glow (navy on black): lift it toward white a little.
  const lit = luminance(lead) < 0.06 ? lighten(lead, 0.28) : lead
  // A white/near-white partner reads as a glare; reuse the lead instead.
  return { a: hex(lit), b: luminance(other) > 0.8 ? hex(lit) : hex(other) }
}

/** One readable line colour for a chart: the accent, lifted until it clears the panel behind it. */
export function chartInk(t: { primary: number; secondary: number } | undefined): string {
  let c = parseInt(accentOf(t).a.slice(1), 16)
  for (let i = 0; i < 5 && luminance(c) < 0.16; i++) c = lighten(c, 0.22)
  return hex(c)
}
