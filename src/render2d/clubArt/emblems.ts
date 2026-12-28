/**
 * The crest emblem library: one simple, original glyph per club motif, drawn here in a 100×100 box
 * (centre 50,50) from basic shapes. Two inks: `c` the charge (the crest's main emblem colour) and
 * `a` the accent; `f` paints in the field colour (cut-outs). None copies or echoes a real club mark.
 * `emblemFor(motif)` picks a glyph by keywords in the club's crest motif; unknown motifs (mod
 * identities) get a plain heraldic fallback chosen by the abbreviation.
 */
import { bar, circle, ellipse, leaf, line, poly, rect, ring, star, wave } from './geom'
import { FARM_GLYPHS, FARM_KEYWORDS } from './farmEmblems'

export type Ink = 'c' | 'a' | 'f'

export interface EmblemPart {
  d: string
  fill?: Ink
  stroke?: Ink
  /** Stroke width in emblem units. */
  sw?: number
  evenodd?: boolean
}

export type Emblem = EmblemPart[]

const S = (d: string, stroke: Ink, sw: number): EmblemPart => ({ d, stroke, sw })
const F = (d: string, fill: Ink, evenodd = false): EmblemPart => (evenodd ? { d, fill, evenodd } : { d, fill })

function sail(x: number, y0: number, y1: number, hw: number): string {
  return `M${x - hw} ${y0} Q${x} ${y0 + 3} ${x + hw} ${y0} L${x + hw * 1.12} ${y1} Q${x} ${y1 + 4} ${x - hw * 1.12} ${y1} Z`
}

function gear(cx: number, cy: number, R: number, r: number, teeth: number): string {
  const p: number[] = []
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2
    const w = (Math.PI * 2) / teeth
    for (const [t, rr] of [[0, r], [0.18, R], [0.5, R], [0.68, r]] as const) {
      const a = a0 + w * t
      p.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr)
    }
  }
  return poly(...p)
}

function fish(x0: number, y0: number, x1: number, y1: number, w: number): string {
  // a leaping body from tail (x0,y0) to head (x1,y1) arched upward, plus a forked tail
  const body = leaf(x0, y0, x1, y1, w, -w * 1.6)
  const dx = x1 - x0
  const dy = y1 - y0
  const L = Math.hypot(dx, dy)
  const ux = dx / L
  const uy = dy / L
  const tx = x0 - ux * w * 1.6
  const ty = y0 - uy * w * 1.6
  const tail = poly(x0 + ux * 2, y0 + uy * 2, tx - uy * w * 1.4, ty + ux * w * 1.4, x0 - ux * w * 0.6, y0 - uy * w * 0.6, tx + uy * w * 1.4, ty - ux * w * 1.4)
  return `${body} ${tail}`
}

/** Palm fronds fanned from the crown at (x, y). */
function fronds(x: number, y: number, dir: 1 | -1): string {
  const out: string[] = []
  for (const [ang, len] of [[-175, 21], [-135, 19], [-95, 14], [-50, 19], [-5, 21]] as const) {
    const a = ((ang + dir * 6) * Math.PI) / 180
    out.push(leaf(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len + 9, 3.4, 3))
  }
  return out.join(' ')
}

const GLYPHS: Record<string, Emblem> = {
  frigate: [
    F(`${sail(36, 30, 44, 8)} ${sail(36, 47, 62, 10)} ${sail(50, 22, 38, 9)} ${sail(50, 41, 60, 11)} ${sail(64, 30, 44, 8)} ${sail(64, 47, 62, 10)}`, 'c'),
    F(poly(22, 66, 78, 66, 70, 78, 30, 78), 'c'),
    S(wave(16, 84, 84, 2.2, 4), 'a', 2.6),
  ],
  lockgate: [
    F(`${rect(29, 20, 11, 40)} ${rect(44.5, 15, 11, 45)} ${rect(60, 20, 11, 40)} ${circle(34.5, 20, 5.5)} ${circle(50, 15, 5.5)} ${circle(65.5, 20, 5.5)}`, 'a'),
    F(`${poly(18, 52, 49, 60, 49, 82, 18, 76)} ${poly(82, 52, 51, 60, 51, 82, 82, 76)}`, 'c'),
    S(`${line(22, 60, 46, 66)} ${line(78, 60, 54, 66)} ${line(22, 68, 46, 74)} ${line(78, 68, 54, 74)}`, 'f', 1.6),
  ],
  gear: [
    F(`${gear(50, 52, 31, 25, 10)} ${circle(50, 52, 12)}`, 'c', true),
    F(`${rect(45, 20, 10, 40)} ${rect(39, 14, 22, 10)}`, 'a'),
  ],
  tarpon: [
    F(fish(26, 64, 80, 30, 7), 'a'),
    S(wave(12, 88, 76, 3.2, 3), 'c', 4.2),
  ],
  hammerhead: [
    F('M18 30 Q50 22 82 30 Q84 39 74 39 Q59 38 56 45 Q58 63 53 75 L61 86 L50 81 L39 86 L47 75 Q42 63 44 45 Q41 38 26 39 Q16 39 18 30 Z', 'c'),
    F(`${poly(44, 52, 28, 63, 45, 59)} ${poly(56, 52, 72, 63, 55, 59)}`, 'c'),
    F(`${circle(21, 33, 2.2)} ${circle(79, 33, 2.2)}`, 'a'),
  ],
  compass: [
    F(ring(50, 50, 33, 5), 'a', true),
    F(star(50, 50, 38, 7, 4), 'c'),
    F(star(50, 50, 22, 5, 4, 45), 'a'),
    F(circle(50, 50, 3.5), 'f'),
  ],
  lifeguard: [
    // a ring buoy with its four bands, the grab line looped round it
    S(circle(50, 50, 33), 'c', 2.2),
    F(ring(50, 50, 26, 11), 'a', true),
    F([45, 135, 225, 315].map((deg) => {
      const r = ((deg - 9) * Math.PI) / 180
      const q = ((deg + 9) * Math.PI) / 180
      return poly(50 + Math.cos(r) * 15, 50 + Math.sin(r) * 15, 50 + Math.cos(r) * 26, 50 + Math.sin(r) * 26, 50 + Math.cos(q) * 26, 50 + Math.sin(q) * 26, 50 + Math.cos(q) * 15, 50 + Math.sin(q) * 15)
    }).join(' '), 'c'),
  ],
  spire: [
    F(
      [-58, -38, -18, 0, 18, 38, 58]
        .map((deg) => {
          const a = ((deg - 90) * Math.PI) / 180
          const b = 4 * (Math.PI / 180)
          return poly(50, 72, 50 + Math.cos(a - b) * 48, 72 + Math.sin(a - b) * 48, 50 + Math.cos(a + b) * 48, 72 + Math.sin(a + b) * 48)
        })
        .join(' '),
      'a',
    ),
    F(poly(50, 12, 53, 28, 56, 28, 56, 40, 60, 40, 60, 54, 64, 54, 64, 82, 36, 82, 36, 54, 40, 54, 40, 40, 44, 40, 44, 28, 47, 28), 'c'),
  ],
  lighthouse: [
    S(`M10 38 Q34 28 62 38 M14 52 Q42 42 76 54 M10 66 Q36 58 64 66`, 'c', 4.2),
    F(`${poly(43, 36, 57, 36, 62, 82, 38, 82)} ${rect(42, 26, 16, 9)} ${poly(40, 26, 50, 16, 60, 26)}`, 'a'),
    F(rect(45, 28, 10, 5), 'c'),
  ],
  panaxe: [
    S(line(28, 82, 70, 30), 'c', 5),
    F('M52 18 Q74 22 86 42 L80 45 Q70 31 50 26 Z', 'c'),
    F(circle(42, 58, 17), 'a'),
    S(circle(42, 58, 12), 'f', 1.6),
  ],
  derrick: [
    S(`${line(35, 76, 50, 16, 65, 76)} ${line(39, 60, 61, 60)} ${line(43, 44, 57, 44)} ${line(46, 30, 54, 30)}`, 'c', 4),
    S(`${line(39, 60, 57, 44)} ${line(61, 60, 43, 44)} ${line(43, 44, 54, 30)} ${line(57, 44, 46, 30)}`, 'c', 2),
    F('M8 86 L30 72 L44 78 L60 68 L92 86 Z', 'a'),
  ],
  pineaxe: [
    F(`${poly(50, 12, 68, 40, 32, 40)} ${poly(50, 26, 72, 58, 28, 58)} ${poly(50, 42, 76, 76, 24, 76)} ${rect(46, 76, 8, 9)}`, 'a'),
    S(line(26, 86, 72, 34), 'c', 4.2),
    F(poly(66.1, 39.9, 78.8, 47, 69, 56.8, 61.9, 44.1, 49.2, 37, 59, 27.2), 'c'),
  ],
  blossom: [
    F(`${bar(24, 24, 76, 76, 9)} ${bar(76, 24, 24, 76, 9)}`, 'c'),
    F(
      [0, 72, 144, 216, 288]
        .map((deg) => {
          const a = ((deg - 90) * Math.PI) / 180
          return circle(50 + Math.cos(a) * 12, 50 + Math.sin(a) * 12, 9.5)
        })
        .join(' '),
      'a',
    ),
    F(circle(50, 50, 5.5), 'c'),
  ],
  cloudarch: [
    F('M12 62 C18 18 82 18 88 62 L77 62 C71 32 29 32 23 62 Z', 'c'),
    F('M8 84 L30 58 L42 68 L58 50 L92 84 Z', 'a'),
  ],
  sled: [
    F(star(50, 28, 17, 4, 4), 'a'),
    F('M14 74 L76 74 Q88 74 88 62 L83 62 Q83 69 76 69 L14 69 Z', 'c'),
    F(`${rect(22, 52, 48, 13)} ${rect(24, 65, 4, 5)} ${rect(64, 65, 4, 5)}`, 'c'),
    S(line(26, 58.5, 66, 58.5), 'f', 1.6),
  ],
  palms: [
    F('M30 74 C30 52 70 52 70 74 Z', 'a'),
    S(`M40 86 Q37 60 30 34 M60 86 Q63 60 72 32`, 'c', 4.2),
    F(`${fronds(30, 34, -1)} ${fronds(72, 32, 1)}`, 'c'),
    S(line(14, 74, 86, 74), 'c', 2.2),
  ],
  canoe: [
    F('M10 50 Q14 60 22 64 Q50 76 78 64 Q86 60 90 50 Q84 58 78 59 Q50 66 22 59 Q16 58 10 50 Z', 'c'),
    S(line(30, 20, 64, 74), 'a', 3.2),
    F(ellipse(68, 80, 5.5, 11, -32), 'a'),
  ],
  lograft: [
    S(line(20, 30, 80, 30), 'c', 3.2),
    S('M62 30 Q66 16 78 18', 'c', 3.2),
    F(`${rect(20, 44, 60, 7)} ${rect(20, 54, 60, 7)} ${rect(20, 64, 60, 7)}`, 'c'),
    S(`${line(30, 44, 30, 71)} ${line(70, 44, 70, 71)}`, 'f', 1.4),
    S(`${wave(14, 86, 80, 2.4, 4)} ${wave(14, 86, 88, 2.4, 4)}`, 'a', 2.6),
  ],
  manatee: [
    S('M26 86 Q24 72 30 60 M38 86 Q38 74 42 66 M60 86 Q62 74 58 64 M72 86 Q74 72 68 60', 'a', 3.2),
    F('M16 44 C16 30 58 26 70 38 L86 30 Q92 42 86 54 L70 48 C58 60 18 58 16 44 Z', 'c'),
    F(poly(34, 52, 30, 62, 40, 54), 'c'),
    F(circle(24, 40, 1.8), 'f'),
  ],
  grenade: [
    S(`${line(22, 84, 72, 30)} ${line(78, 84, 28, 30)}`, 'a', 3.4),
    S(`${line(26, 72, 36, 82)} ${line(74, 72, 64, 82)}`, 'a', 3),
    F(`${circle(50, 60, 15)} ${rect(45, 42, 10, 5)}`, 'c'),
    F('M50 42 C38 34 44 24 50 12 C52 24 64 28 56 42 Z M44 40 C38 36 38 30 40 26 C42 32 46 34 48 40 Z M56 40 C62 36 62 30 60 26 C58 32 54 34 52 40 Z', 'c'),
  ],
  rake: [
    F('M14 64 L86 64 L76 78 L26 78 Z', 'a'),
    S(line(36, 26, 66, 60), 'c', 3.4),
    S(line(24, 34, 42, 16), 'c', 4.4),
    S(`${line(26, 32, 20, 26)} ${line(31, 27, 25, 21)} ${line(36, 22, 30, 16)} ${line(41, 17, 35, 11)}`, 'c', 2.2),
  ],
  bell: [
    F(
      Array.from({ length: 13 }, (_, i) => {
        const a = ((200 + (i * 140) / 12) * Math.PI) / 180
        return star(50 + Math.cos(a) * 40, 60 + Math.sin(a) * 40, 3.4, 1.4, 5)
      }).join(' '),
      'c',
    ),
    F('M50 30 C40 30 38 40 38 52 C38 62 33 68 28 72 L72 72 C67 68 62 62 62 52 C62 40 60 30 50 30 Z', 'c'),
    F(`${rect(46, 24, 8, 7)} ${circle(50, 77, 4)}`, 'c'),
    S('M53 42 L48 50 L54 56 L49 66', 'a', 1.8),
  ],
  furnace: [
    F(`${poly(38, 30, 62, 30, 68, 66, 32, 66)} ${rect(45, 14, 10, 17)} ${rect(30, 64, 40, 6)}`, 'c'),
    F(poly(45, 50, 55, 50, 55, 60, 45, 60), 'f'),
    S('M14 74 Q32 76 50 84 M86 74 Q68 76 50 84 M50 84 L50 94', 'a', 3.4),
  ],
  hall: [
    F(`M30 46 C30 26 70 26 70 46 Z ${rect(32, 46, 36, 6)} ${rect(47, 16, 6, 9)}`, 'c'),
    F([34, 41.5, 49, 56.5, 64].map((x) => rect(x - 1.75, 54, 3.5, 15)).join(' '), 'c'),
    F(`${rect(26, 69, 48, 5)} ${rect(22, 74, 56, 5)}`, 'c'),
    F(leaf(24, 90, 82, 58, 4.2, -2), 'a'),
    S(line(26, 89, 78, 60), 'f', 0.9),
  ],
  guitar: [
    F('M42 88 L42 52 Q34 44 37 18 Q50 10 63 18 Q66 44 58 52 L58 88 Z', 'c'),
    F([24, 34, 44].flatMap((y) => [circle(28, y, 4), circle(72, y, 4)]).join(' '), 'a'),
    S([24, 34, 44].map((y) => `${line(32, y, 40, y)} ${line(60, y, 68, y)}`).join(' '), 'a', 2),
    S(`${line(47, 52, 47, 88)} ${line(53, 52, 53, 88)}`, 'f', 1),
  ],
  paddlewheel: [
    F(`${rect(35, 12, 9, 28)} ${rect(56, 12, 9, 28)} ${rect(33, 10, 13, 4)} ${rect(54, 10, 13, 4)}`, 'a'),
    F(ring(50, 62, 22, 5), 'c', true),
    S([0, 45, 90, 135].map((deg) => {
      const a = (deg * Math.PI) / 180
      return line(50 - Math.cos(a) * 19, 62 - Math.sin(a) * 19, 50 + Math.cos(a) * 19, 62 + Math.sin(a) * 19)
    }).join(' '), 'c', 3),
    F(circle(50, 62, 5), 'c'),
  ],
  canyon: [
    F(`${poly(14, 86, 14, 14, 38, 14, 32, 32, 41, 48, 31, 66, 37, 86)} ${poly(86, 86, 86, 14, 62, 14, 68, 30, 59, 48, 69, 64, 63, 86)}`, 'c'),
    S(line(50, 10, 50, 68), 'a', 2.4),
    F(ring(50, 72, 5, 2.2), 'a', true),
  ],
  yorkboat: [
    F(star(50, 16, 9, 3.6, 5), 'a'),
    S(line(50, 28, 50, 70), 'c', 2.8),
    F('M32 32 Q50 36 68 32 L70 62 Q50 58 30 62 Z', 'c'),
    F('M14 68 L86 68 Q80 80 68 82 L32 82 Q20 80 14 68 Z', 'c'),
  ],
  headframe: [
    S(`${line(28, 86, 46, 26)} ${line(72, 86, 54, 26)} ${line(34, 66, 66, 66)} ${line(38, 50, 62, 50)}`, 'c', 4),
    S(`${line(34, 66, 62, 50)} ${line(66, 66, 38, 50)}`, 'c', 2),
    F(ring(50, 22, 10, 3.6), 'c', true),
    F('M50 40 C50 40 41 54 41 60 C41 66 45 69 50 69 C55 69 59 66 59 60 C59 54 50 40 50 40 Z', 'a'),
  ],
  salmon: [
    F(`${rect(28, 46, 44, 42)} ${rect(24, 42, 52, 6)}`, 'c'),
    S([35, 43, 51, 59, 67].map((x) => line(x, 52, x, 86)).join(' '), 'f', 1.8),
    F(fish(20, 50, 78, 22, 6.5), 'a'),
  ],
  cedar: [
    F(poly(62, 20, 90, 68, 34, 68), 'a'),
    F(poly(36, 10, 45, 26, 40, 26, 51, 42, 44, 42, 56, 58, 47, 58, 60, 76, 12, 76, 25, 58, 16, 58, 28, 42, 21, 42, 32, 26, 27, 26), 'c'),
    F(rect(33, 76, 6, 7), 'c'),
    S(wave(10, 90, 86, 2.8, 4), 'a', 3),
  ],
  starburst: [
    F(star(50, 40, 30, 9, 8), 'c'),
    F(star(50, 40, 18, 7, 8, 22.5), 'c'),
    F('M8 86 Q28 62 52 76 Q70 64 92 76 L92 88 L8 88 Z', 'a'),
  ],
  /* ── 2026-12-21 renames ── */
  anchor: [
    S(`${line(22, 24, 74, 80)}`, 'a', 4),
    F(`${ring(50, 17, 7, 3)} ${rect(46.5, 23, 7, 50)} ${rect(32, 30, 36, 6)}`, 'c', true),
    S('M24 56 Q28 80 50 80 Q72 80 76 56', 'c', 6),
    F(`${poly(17, 60, 28, 50, 31, 62)} ${poly(83, 60, 72, 50, 69, 62)}`, 'c'),
    S(wave(12, 88, 90, 2.6, 4), 'a', 3),
  ],
  bow: [
    S('M22 34 Q50 4 78 34', 'a', 3.4),
    S('M32 86 Q12 56 32 26', 'c', 5),
    S(line(32, 26, 32, 86), 'c', 1.4),
    S(line(32, 56, 80, 56), 'c', 2.6),
    F(`${poly(88, 56, 76, 50, 78, 56, 76, 62)} ${poly(32, 56, 24, 50, 28, 56, 24, 62)}`, 'c'),
    F(`${circle(30, 26, 2.4)} ${circle(50, 12, 2.4)} ${circle(70, 26, 2.4)}`, 'a'),
  ],
  scythe: [
    F([-30, -15, 0, 15, 30].map((deg) => {
      const a = ((deg - 90) * Math.PI) / 180
      return leaf(50, 82, 50 + Math.cos(a) * 42, 82 + Math.sin(a) * 52, 3.2)
    }).join(' '), 'a'),
    S(line(40, 64, 60, 64), 'f', 3),
    S(line(30, 88, 64, 16), 'c', 4.2),
    F('M64 16 Q86 22 90 46 Q80 30 60 25 Z', 'c'),
  ],
  ram: [
    F('M8 88 L34 60 L50 72 L66 56 L92 88 Z', 'a'),
    F('M40 30 Q50 24 60 30 L60 56 Q56 70 50 74 Q44 70 40 56 Z', 'c'),
    S('M42 32 Q30 16 18 26 Q8 38 20 48 Q30 54 34 44', 'c', 7),
    S('M58 32 Q70 16 82 26 Q92 38 80 48 Q70 54 66 44', 'c', 7),
    F(`${circle(45, 44, 1.8)} ${circle(55, 44, 1.8)}`, 'f'),
  ],
  lariat: [
    S(`${circle(50, 50, 33)} ${circle(50, 50, 27)}`, 'c', 3.4),
    S('M74 74 Q84 86 90 92', 'c', 3.4),
    F(star(50, 50, 18, 7, 8), 'a'),
    F(circle(50, 50, 4), 'f'),
  ],
  reel: [
    F(`${poly(30, 60, 12, 10, 22, 8)} ${poly(70, 60, 88, 10, 78, 8)}`, 'a'),
    F(`${circle(50, 64, 22)} ${circle(50, 64, 5)} ${circle(50, 51, 5)} ${circle(61.3, 70.5, 5)} ${circle(38.7, 70.5, 5)}`, 'c', true),
  ],
  /* ── fallbacks for identities with an unknown motif ── */
  fbStar: [F(star(50, 50, 34, 14, 5), 'c'), F(star(50, 50, 14, 6, 5), 'a')],
  fbChevron: [F(poly(16, 64, 50, 30, 84, 64, 84, 78, 50, 46, 16, 78), 'c'), F(circle(50, 22, 7), 'a')],
  fbPeak: [F(poly(10, 80, 40, 30, 54, 52, 64, 40, 90, 80), 'c'), F(poly(40, 30, 48, 43, 32, 43), 'a')],
  fbWaves: [S(`${wave(14, 86, 40, 6, 3)} ${wave(14, 86, 56, 6, 3)}`, 'c', 6), S(wave(14, 86, 72, 6, 3), 'a', 6)],
}

const KEYWORDS: Array<[RegExp, string]> = [
  [/anchor/, 'anchor'],
  [/longbow|drawn bow/, 'bow'],
  [/scythe/, 'scythe'],
  [/bighorn|ram head/, 'ram'],
  [/lariat/, 'lariat'],
  [/searchlight|film reel/, 'reel'],
  [/frigate/, 'frigate'],
  [/lock gate|grain elevator/, 'lockgate'],
  [/piston|gear/, 'gear'],
  [/tarpon/, 'tarpon'],
  [/hammerhead/, 'hammerhead'],
  [/compass|astrolabe/, 'compass'],
  [/lifeguard|ring buoy/, 'lifeguard'],
  [/spire/, 'spire'],
  [/lighthouse/, 'lighthouse'],
  [/pickaxe|gold pan/, 'panaxe'],
  [/derrick/, 'derrick'],
  [/axe/, 'pineaxe'],
  [/blossom/, 'blossom'],
  [/cloud arch|foothills/, 'cloudarch'],
  [/sled/, 'sled'],
  [/palm/, 'palms'],
  [/canoe/, 'canoe'],
  [/log raft|peavey/, 'lograft'],
  [/manatee/, 'manatee'],
  [/grenade|sabre/, 'grenade'],
  [/clam rake|skiff/, 'rake'],
  [/bell/, 'bell'],
  [/furnace/, 'furnace'],
  [/domed hall|quill/, 'hall'],
  [/guitar/, 'guitar'],
  [/paddle wheel|smokestack/, 'paddlewheel'],
  [/canyon/, 'canyon'],
  [/york boat/, 'yorkboat'],
  [/headframe/, 'headframe'],
  [/salmon|sockeye/, 'salmon'],
  [/cedar/, 'cedar'],
  [/starburst/, 'starburst'],
]

const FALLBACKS = ['fbStar', 'fbChevron', 'fbPeak', 'fbWaves']

/** Glyph key for a motif ('' motif → a fallback picked by `seed`). Exported for tests. */
export function emblemKey(motif: string, seed: string): string {
  // "emblem <key>": the glyph itself (a club made by the player, which picks from the drawings)
  const own = /^emblem (\w+)$/.exec(motif)?.[1]
  if (own && Object.hasOwn(GLYPHS, own)) return own
  const m = motif.toLowerCase()
  for (const [re, key] of FARM_KEYWORDS) if (re.test(m)) return key
  for (const [re, key] of KEYWORDS) if (re.test(m)) return key
  let h = 0
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return FALLBACKS[h % FALLBACKS.length]!
}

export function emblemFor(motif: string, seed: string): Emblem {
  const key = emblemKey(motif, seed)
  return GLYPHS[key] ?? FARM_GLYPHS[key]!
}

export const EMBLEM_KEYS = Object.keys(GLYPHS)
