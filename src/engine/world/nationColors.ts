/**
 * NATIONAL TEAM COLOURS — fictional-by-default sweaters for the international
 * game. Each nation dresses in its flag's colours (plain colours, no crests or
 * federation marks); a nation not listed gets a stable pick from a neutral
 * palette. Pure.
 */
export interface NationColors { primary: number; secondary: number; tertiary?: number }

const COLORS: Record<string, NationColors> = {
  'Canada': { primary: 0xc8102e, secondary: 0xffffff },
  'United States': { primary: 0x1d2d5c, secondary: 0xffffff, tertiary: 0xc8102e },
  'Sweden': { primary: 0x0b5fa5, secondary: 0xf2c500 },
  'Finland': { primary: 0x1a3e8c, secondary: 0xffffff },
  'Russia': { primary: 0xb3202a, secondary: 0xffffff, tertiary: 0x1d3f8f },
  'Czechia': { primary: 0xd7141a, secondary: 0xffffff, tertiary: 0x11457e },
  'Slovakia': { primary: 0x0b4ea2, secondary: 0xffffff, tertiary: 0xee1c25 },
  'Switzerland': { primary: 0xd52b1e, secondary: 0xffffff },
  'Germany': { primary: 0x1a1a1a, secondary: 0xffffff, tertiary: 0xdd0000 },
  'Latvia': { primary: 0x9e3039, secondary: 0xffffff },
  'Denmark': { primary: 0xc60c30, secondary: 0xffffff },
  'Norway': { primary: 0xba0c2f, secondary: 0x00205b },
  'Austria': { primary: 0xed2939, secondary: 0xffffff },
  'Belarus': { primary: 0xc8313e, secondary: 0x4aa657 },
  'Kazakhstan': { primary: 0x00afca, secondary: 0xfec50c },
  'France': { primary: 0x0055a4, secondary: 0xffffff, tertiary: 0xef4135 },
  'Slovenia': { primary: 0x1f7a3d, secondary: 0xffffff },
  'Italy': { primary: 0x0066b3, secondary: 0xffffff },
  'Hungary': { primary: 0xce2939, secondary: 0x477050 },
  'Poland': { primary: 0xdc143c, secondary: 0xffffff },
  'Great Britain': { primary: 0x012169, secondary: 0xc8102e },
  'Ukraine': { primary: 0x0057b7, secondary: 0xffd700 },
  'Japan': { primary: 0xffffff, secondary: 0xbc002d },
}

const FALLBACK: NationColors[] = [
  { primary: 0x2d5f8b, secondary: 0xffffff },
  { primary: 0x8b2d2d, secondary: 0xffffff },
  { primary: 0x2d7a4f, secondary: 0xffffff },
  { primary: 0x5a3d8a, secondary: 0xf0d060 },
  { primary: 0x333333, secondary: 0xe0a030 },
]

/** The nation's sweater colours (home set). */
export function nationColors(nation: string): NationColors {
  const c = COLORS[nation === 'USA' ? 'United States' : nation === 'Czech Republic' ? 'Czechia' : nation]
  if (c) return { ...c }
  let h = 0
  for (let i = 0; i < nation.length; i++) h = (h * 31 + nation.charCodeAt(i)) >>> 0
  return { ...FALLBACK[h % FALLBACK.length]! }
}

/** CSS hex for a colour number. */
export function colorHex(n: number): string {
  return '#' + (n & 0xffffff).toString(16).padStart(6, '0')
}

/** Two sweater colours too close to tell apart on the ice. */
export function colorsClash(a: number, b: number): boolean {
  const ch = (n: number, sh: number): number => (n >> sh) & 0xff
  const d = Math.hypot(ch(a, 16) - ch(b, 16), ch(a, 8) - ch(b, 8), ch(a, 0) - ch(b, 0))
  return d < 110
}
