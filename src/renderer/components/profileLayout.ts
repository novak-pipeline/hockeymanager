/**
 * Player profile body layout: three columns that end level.
 *
 * Every card says which columns it may live in (first = where it belongs) and
 * roughly how tall it is. Single-home cards go first; a card with two homes
 * goes to its first home unless that column is already clearly taller than the
 * alternative. Within a column cards keep their declared order. The CSS then
 * stretches the last card of each column to absorb what's left, so no column
 * ends in a hole.
 */
export interface LayoutCard<N> {
  key: string
  node: N
  /** Rough rendered height in px. */
  est: number
  /** Allowed columns (0 = left, 1 = middle, 2 = right), preferred first. */
  cols: number[]
  /** Render last in whichever column it lands in (a card that can grow into
   *  spare height, like a chart). Placement still follows declared order. */
  sinkToBottom?: boolean
}

/** How much taller the preferred column may run before a flexible card moves. */
const SLACK = 90

export function balanceColumns<N>(cards: LayoutCard<N>[], nCols = 3): LayoutCard<N>[][] {
  const heights = new Array<number>(nCols).fill(0)
  const placed = new Map<string, number>()
  for (const c of cards) {
    if (c.cols.length === 1) {
      const col = c.cols[0]!
      placed.set(c.key, col)
      heights[col]! += c.est
    }
  }
  for (const c of cards) {
    if (c.cols.length === 1) continue
    let best = c.cols[0]!
    for (const alt of c.cols.slice(1)) {
      if (heights[best]! - heights[alt]! > SLACK) best = alt
    }
    placed.set(c.key, best)
    heights[best]! += c.est
  }
  const out: LayoutCard<N>[][] = Array.from({ length: nCols }, () => [])
  for (const c of cards) if (!c.sinkToBottom) out[placed.get(c.key)!]!.push(c)
  for (const c of cards) if (c.sinkToBottom) out[placed.get(c.key)!]!.push(c)
  return out
}
