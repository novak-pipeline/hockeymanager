/** Fits a surname to the blue line of a card, whatever its length (docs/CARD-PACKS.md). Sizes are in card ems. */

/** The line's room for a name, and the size a short one is printed at. */
export const NAME_ROOM = 20.4
export const NAME_FULL = 3.15
const FONT = "800 100px 'Barlow Condensed', 'Inter', 'Segoe UI', sans-serif"

let pen: CanvasRenderingContext2D | null | undefined
/** Width of the name in capitals, per em of its size. Without a canvas or the font yet, a fair guess. */
function widthOf(name: string): number {
  const guess = name.length * 0.53
  if (typeof document === 'undefined') return guess
  if (pen === undefined) pen = document.createElement('canvas').getContext('2d')
  if (!pen || !document.fonts.check(FONT)) return guess
  pen.font = FONT
  return pen.measureText(name.toUpperCase()).width / 100 + name.length * 0.01
}

/** The largest size, up to the full one, at which the whole name stands on the line. */
export function nameSize(name: string, width: number = widthOf(name)): number {
  return Math.round(Math.min(NAME_FULL, NAME_ROOM / Math.max(0.01, width)) * 100) / 100
}
