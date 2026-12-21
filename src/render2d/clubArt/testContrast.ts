/** WCAG contrast ratio between two colours (for the kit legibility tests). */
export function contrast(a: number, b: number): number {
  const l = (c: number): number => {
    const f = (v: number): number => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
    return 0.2126 * f((c >> 16) & 255) + 0.7152 * f((c >> 8) & 255) + 0.0722 * f(c & 255)
  }
  const [x, y] = [l(a), l(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
