/**
 * Where the names go on a scatter chart: each is tried beside, above and below
 * its dot, biggest players first, and a name that would touch a dot, another
 * name or a fixed label is left off (the hover card still has it).
 */
export interface ScatterDot { id: string; x: number; y: number; r: number; text: string; weight: number }
export interface ScatterBox { x: number; y: number; w: number; h: number }
export interface ScatterName { x: number; y: number; anchor: 'start' | 'middle' | 'end'; box: ScatterBox }

const CHAR = 6.6
const LINE = 13

const hit = (a: ScatterBox, b: ScatterBox): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

export function placeScatterNames(
  dots: ScatterDot[],
  plot: { left: number; right: number; top: number; bottom: number },
  fixed: ScatterBox[] = [],
): Map<string, ScatterName> {
  const out = new Map<string, ScatterName>()
  const taken: ScatterBox[] = [...fixed]
  const dotBoxes = dots.map((d) => ({ id: d.id, x: d.x - d.r, y: d.y - d.r, w: d.r * 2, h: d.r * 2 }))
  for (const d of [...dots].filter((x) => x.text).sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id))) {
    const w = d.text.length * CHAR
    const g = d.r + 4
    const tries: ScatterName[] = [
      { x: d.x + g, y: d.y + 4, anchor: 'start', box: { x: d.x + g, y: d.y - 7, w, h: LINE } },
      { x: d.x - g, y: d.y + 4, anchor: 'end', box: { x: d.x - g - w, y: d.y - 7, w, h: LINE } },
      { x: d.x, y: d.y - g, anchor: 'middle', box: { x: d.x - w / 2, y: d.y - g - 11, w, h: LINE } },
      { x: d.x, y: d.y + g + 9, anchor: 'middle', box: { x: d.x - w / 2, y: d.y + g - 2, w, h: LINE } },
    ]
    const spot = tries.find((t) =>
      t.box.x >= plot.left && t.box.x + t.box.w <= plot.right && t.box.y >= plot.top && t.box.y + t.box.h <= plot.bottom &&
      !taken.some((b) => hit(t.box, b)) && !dotBoxes.some((b) => b.id !== d.id && hit(t.box, b)))
    if (!spot) continue
    taken.push(spot.box)
    out.set(d.id, spot)
  }
  return out
}
