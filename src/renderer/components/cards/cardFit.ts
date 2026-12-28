/** Fits a surname to its place on a card, whatever its length (docs/CARD-PACKS.md). Sizes are in card ems. */


export interface NamePlace {
  /** The room for a name, and the size a short one is printed at. */
  room: number
  full: number
  font: string
  caps: boolean
  /** Letter spacing, and a fair guess at a letter's width, per em of the size. */
  space: number
  letter: number
}
/** The blue line of a card. */
export const LINE: NamePlace = { room: 20.4, full: 3.15, font: "800 100px 'Barlow Condensed', 'Inter', 'Segoe UI', sans-serif", caps: true, space: 0.01, letter: 0.52 }
/** The name plate of a legend, in small capitals. */
export const PLATE: NamePlace = { room: 18, full: 2.75, font: "small-caps 700 100px 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif", caps: false, space: 0.03, letter: 0.62 }

let pen: CanvasRenderingContext2D | null | undefined
/** Width of the name per em of its size. Without a canvas or the font yet, a guess. */
function widthOf(name: string, at: NamePlace): number {
  const guess = name.length * (at.letter + at.space)
  if (typeof document === 'undefined') return guess
  if (pen === undefined) pen = document.createElement('canvas').getContext('2d')
  if (!pen || !document.fonts.check(at.font)) return guess
  pen.font = at.font
  return pen.measureText(at.caps ? name.toUpperCase() : name).width / 100 + name.length * at.space
}

/** The largest size, up to the full one, at which the whole name fits its place. */
export function nameSize(name: string, at: NamePlace = LINE, width: number = widthOf(name, at)): number {
  return Math.round(Math.min(at.full, at.room / Math.max(0.01, width)) * 100) / 100
}
