/**
 * The farm clubs' emblems: one original glyph per affiliate motif (src/data/affiliates.ts), in the same box and inks as
 * emblems.ts (100×100, `c` charge, `a` accent, `f` field cut-outs). Drawn here from basic shapes.
 */
import { bar, circle, ellipse, leaf, line, poly, rect, ring, star, wave } from './geom'
import type { Emblem, EmblemPart, Ink } from './emblems'

const S = (d: string, stroke: Ink, sw: number): EmblemPart => ({ d, stroke, sw })
const F = (d: string, fill: Ink, evenodd = false): EmblemPart => (evenodd ? { d, fill, evenodd } : { d, fill })
const polar = (cx: number, cy: number, r: number, deg: number): [number, number] => [cx + Math.cos((deg * Math.PI) / 180) * r, cy + Math.sin((deg * Math.PI) / 180) * r]
const FLAME = 'M50 8 C54 24 72 32 70 54 C69 68 60 76 50 76 C40 76 31 68 30 54 C30 44 36 40 38 30 C42 34 44 38 44 42 C50 34 50 20 50 8 Z'
const FLAME_IN = 'M50 40 C54 48 61 52 60 62 C59 70 55 73 50 73 C45 73 41 70 40 62 C40 54 48 50 50 40 Z'

export const FARM_GLYPHS: Record<string, Emblem> = {
  cutters: [
    F(poly(20, 62, 80, 62, 86, 88, 14, 88), 'a'),
    S(`${line(34, 62, 34, 88)} ${line(62, 62, 62, 88)}`, 'f', 1.6),
    F(`${bar(24, 58, 66, 16, 6)} ${bar(54, 8, 78, 32, 14)}`, 'c'),
    F(`${bar(76, 58, 40, 22, 7)} ${poly(28, 10, 44, 18, 36, 27)}`, 'c'),
  ],
  barge: [
    F('M6 56 L94 56 L86 74 L16 74 Z', 'c'),
    F(`${rect(58, 38, 24, 18)} ${rect(18, 46, 32, 10)}`, 'a'),
    F(`${rect(63, 43, 6, 6)} ${rect(72, 43, 6, 6)}`, 'f'),
    S(line(52, 56, 34, 14), 'c', 3.6),
    S(wave(6, 94, 84, 2.6, 4), 'a', 3.4),
  ],
  press: [
    F(`${rect(18, 10, 64, 14)} ${rect(18, 24, 9, 62)} ${rect(73, 24, 9, 62)} ${rect(18, 78, 64, 12)}`, 'c'),
    F(`${rect(42, 24, 16, 18)} ${rect(33, 42, 34, 12)}`, 'a'),
    F(rect(33, 68, 34, 10), 'a'),
    S(`${line(36, 60, 30, 57)} ${line(36, 64, 29, 66)} ${line(64, 60, 70, 57)} ${line(64, 64, 71, 66)}`, 'c', 2.4),
  ],
  snapper: [
    F('M10 50 Q34 20 66 36 L90 20 Q82 50 90 80 L66 62 Q36 80 10 56 L26 53 Z', 'c'),
    F(poly(28, 32, 32, 14, 38, 27, 44, 10, 49, 26, 56, 13, 60, 31, 44, 27), 'a'),
    F(circle(27, 43, 4), 'f'),
    S('M39 36 Q46 50 39 66', 'f', 2.4),
    S(`${line(52, 44, 58, 50, 52, 56)} ${line(62, 45, 67, 50, 62, 55)}`, 'f', 2),
  ],
  rapids: [
    F('M4 88 L14 48 L30 38 L38 60 L34 88 Z M96 88 L88 40 L74 30 L62 54 L68 88 Z', 'a'),
    S('M36 12 Q60 24 48 40 Q36 56 52 68 Q60 76 52 92', 'c', 8),
    S('M54 10 Q74 20 62 34 M36 60 Q30 72 40 88', 'c', 4),
  ],
  timber: [[50, 32], [30, 66], [70, 66]].flatMap(([x, y]) => [
    F(circle(x!, y!, 19), 'c'),
    S(`${circle(x!, y!, 12.5)} ${circle(x!, y!, 6.5)}`, 'f', 2.4),
    F(circle(x!, y!, 2.6), 'a'),
  ]),
  mullet: [
    // two long fish leaping the same way, one behind the other
    ...[[0, 0], [16, 26]].flatMap(([dx, dy], i) => {
      const at = (pts: number[]): number[] => pts.map((v, k) => v + (k % 2 === 0 ? dx! : dy!))
      const [bx, by, tx, ty] = at([12, 56, 72, 22])
      return [
        F(leaf(bx!, by!, tx!, ty!, 9, -6), i === 0 ? 'c' : 'a'),
        F(poly(...at([15, 54, 0, 48, 5, 60, 2, 72])), i === 0 ? 'c' : 'a'),
        F(poly(...at([32, 32, 38, 16, 46, 26])), i === 0 ? 'c' : 'a'),
        F(circle(tx! - 11, ty! + 3, 2.4), 'f'),
      ]
    }),
    S(wave(4, 96, 93, 2.4, 4), 'c', 3.4),
  ],
  muskets: [
    S(`${line(16, 90, 78, 22)} ${line(84, 90, 22, 22)}`, 'a', 5.5),
    S(`${line(66, 35, 86, 13)} ${line(34, 35, 14, 13)}`, 'c', 3),
    F(FLAME, 'c'),
    F(FLAME_IN, 'a'),
  ],
  oars: [
    ...[-24, 0, 24].flatMap((deg) => {
      const [x, y] = polar(50, 92, 62, deg - 90)
      const [tx, ty] = polar(50, 92, 84, deg - 90)
      return [S(line(50, 92, x, y), 'c', 4), F(leaf(x, y, tx, ty, 4.6), 'c')]
    }),
    F('M2 90 Q10 58 38 58 Q56 60 54 74 Q46 66 40 74 Q46 90 98 80 L98 94 L2 94 Z', 'a'),
  ],
  arrows: [
    ...[-26, 0, 26].flatMap((deg) => {
      const [x, y] = polar(50, 62, 52, deg - 90)
      const [x0, y0] = polar(50, 62, 26, deg + 90)
      const [fx, fy] = polar(50, 62, 26, deg - 90)
      return [
        S(line(x0, y0, x, y), 'c', 3.4),
        F(leaf(fx, fy, x, y, 5), 'a'),
        F(poly(...polar(50, 62, 34, deg + 90), ...polar(50, 62, 24, deg + 78), ...polar(50, 62, 24, deg + 102)), 'c'),
      ]
    }),
    F(rect(38, 60, 24, 7), 'c'),
  ],
  ferry: [
    F(`${rect(44, 8, 12, 18)} ${rect(28, 26, 44, 14)} ${rect(20, 42, 60, 14)}`, 'c'),
    F('M12 58 L88 58 L78 80 L22 80 Z', 'c'),
    F(rect(44, 13, 12, 5), 'a'),
    F([...[31, 41, 51, 61].map((x) => rect(x, 30, 7, 6)), ...[24, 35, 46, 57, 68].map((x) => rect(x, 46, 8, 6))].join(' '), 'f'),
    S(wave(6, 94, 88, 3, 4), 'a', 4),
  ],
  brownstone: [
    F(`${rect(24, 14, 52, 76)} ${rect(20, 9, 60, 7)}`, 'c'),
    F([30, 45, 60].flatMap((x) => [rect(x, 22, 9, 15), rect(x, 43, 9, 15)]).join(' '), 'f'),
    F(`${rect(58, 63, 12, 17)} ${rect(30, 64, 9, 12)} ${rect(45, 64, 9, 12)}`, 'f'),
    F(poly(56, 80, 72, 80, 72, 84, 78, 84, 78, 88, 84, 88, 84, 92, 50, 92, 50, 88, 53, 88, 53, 84, 56, 84), 'a'),
  ],
  wheel: [
    S([0, 45, 90, 135].map((d) => line(...polar(50, 50, 42, d), ...polar(50, 50, 42, d + 180))).join(' '), 'c', 5),
    F([0, 45, 90, 135, 180, 225, 270, 315].map((d) => circle(...polar(50, 50, 41, d), 4)).join(' '), 'c'),
    F(ring(50, 50, 30, 8), 'a', true),
    F(circle(50, 50, 9), 'c'),
    F(circle(50, 50, 3.6), 'f'),
  ],
  keg: [
    F('M28 32 Q50 26 72 32 Q80 60 72 88 Q50 94 28 88 Q20 60 28 32 Z', 'c'),
    S('M25 44 Q50 50 75 44 M25 76 Q50 82 75 76', 'f', 4),
    S('M50 29 Q50 18 60 18 Q70 18 72 12', 'a', 3.2),
    F(star(76, 10, 11, 4, 8), 'a'),
  ],
  pitcart: [
    F('M22 40 Q26 28 36 32 Q42 20 52 27 Q62 20 68 31 Q78 28 80 40 Z', 'a'),
    F('M12 40 L88 40 L78 72 L22 72 Z', 'c'),
    S(`${line(34, 46, 37, 66)} ${line(50, 46, 50, 66)} ${line(66, 46, 63, 66)}`, 'f', 2.2),
    F(`${ring(33, 78, 9, 4)} ${ring(67, 78, 9, 4)}`, 'c', true),
    S(line(6, 90, 94, 90), 'a', 3.6),
  ],
  letter: [
    F('M28 46 Q10 40 2 20 Q20 20 32 34 Z M28 56 Q12 54 4 40 Q20 42 30 48 Z M72 46 Q90 40 98 20 Q80 20 68 34 Z M72 56 Q88 54 96 40 Q80 42 70 48 Z', 'a'),
    F(rect(20, 30, 60, 46), 'f'),
    F(rect(24, 34, 52, 38), 'c'),
    S(line(25, 36, 50, 57, 75, 36), 'f', 2.8),
    F(circle(50, 57, 7), 'a'),
  ],
  shovel: [
    F(FLAME, 'a'),
    S(line(50, 24, 50, 62), 'c', 5),
    F(rect(40, 18, 20, 6), 'c'),
    F('M34 60 L66 60 L66 80 Q58 92 50 94 Q42 92 34 80 Z', 'c'),
    S(line(50, 64, 50, 80), 'f', 2),
  ],
  fox: [
    F(poly(12, 10, 36, 30, 50, 34, 64, 30, 88, 10, 86, 48, 72, 66, 50, 92, 28, 66, 14, 48), 'c'),
    F(`${poly(19, 23, 31, 34, 21, 43)} ${poly(81, 23, 69, 34, 79, 43)}`, 'f'),
    F(`${poly(18, 52, 40, 62, 50, 86, 30, 66)} ${poly(82, 52, 60, 62, 50, 86, 70, 66)}`, 'a'),
    F(`${poly(30, 48, 43, 54, 34, 56)} ${poly(70, 48, 57, 54, 66, 56)} ${circle(50, 86, 4)}`, 'f'),
  ],
  horseshoe: [
    S('M30 84 L27 82 Q10 44 24 26 Q50 0 76 26 Q90 44 73 82 L70 84', 'c', 11),
    F([[23, 62], [20, 44], [28, 28], [72, 28], [80, 44], [77, 62]].map(([x, y]) => circle(x!, y!, 1.9)).join(' '), 'f'),
    S(line(50, 94, 50, 42), 'a', 4.4),
    F(`${rect(36, 32, 28, 7)} ${rect(36, 46, 28, 7)}`, 'a'),
  ],
  paddles: [-1, 1].flatMap((s) => [
    S(line(50 + s * 34, 88, 50 - s * 14, 34), s < 0 ? 'c' : 'a', 4.4),
    F(leaf(50 - s * 12, 38, 50 - s * 33, 6, 7), s < 0 ? 'c' : 'a'),
    S(line(50 + s * 29, 92, 50 + s * 40, 83), s < 0 ? 'c' : 'a', 4.4),
  ]),
  fiddle: [
    F('M42 40 Q28 40 31 52 Q38 58 32 66 Q22 78 36 90 Q50 98 64 90 Q78 78 68 66 Q62 58 69 52 Q72 40 58 40 Z', 'c'),
    F(`${rect(46, 10, 8, 40)} ${circle(50, 9, 6)} ${rect(38, 14, 24, 4)}`, 'c'),
    F(`${rect(46.5, 38, 7, 26)} ${rect(43, 78, 14, 4)}`, 'f'),
    S('M39 62 Q35 70 40 76 M61 62 Q65 70 60 76', 'f', 2.2),
    S(line(12, 84, 88, 34), 'a', 4),
  ],
  bollard: [
    F(`${ellipse(50, 20, 25, 9)} ${poly(34, 26, 66, 26, 64, 82, 36, 82)} ${rect(20, 80, 60, 12)}`, 'c'),
    S('M32 46 Q50 54 68 46 M32 56 Q50 64 68 56 M32 66 Q50 74 68 66', 'a', 6.4),
    S('M68 66 Q86 66 94 48', 'a', 6.4),
  ],
  hotrod: [
    F('M4 64 L8 50 L40 46 L46 28 L68 28 L74 46 L94 50 L94 64 Z', 'c'),
    F(poly(50, 33, 57, 33, 57, 45, 46, 45), 'f'),
    F('M10 60 Q26 50 48 56 Q38 57 34 61 Q50 57 66 61 Q50 64 10 62 Z', 'a'),
    F(`${rect(16, 38, 5, 12)} ${rect(25, 36, 5, 12)}`, 'a'),
    F(`${circle(24, 68, 11)} ${circle(76, 66, 14)}`, 'c'),
    F(`${circle(24, 68, 5)} ${circle(76, 66, 7)}`, 'f'),
  ],
  haybale: [
    F(circle(42, 62, 30), 'c'),
    S('M42 62 Q50 54 54 62 Q54 74 42 74 Q28 72 28 60 Q30 46 44 45 Q60 48 61 62', 'f', 2.8),
    S(line(66, 92, 82, 34), 'a', 4.4),
    S('M72 10 L70 28 Q70 36 82 36 Q92 40 95 30 L98 16 M85 12 L82 36', 'a', 3.8),
  ],
  smudge: [
    F('M34 60 L66 60 L74 90 L26 90 Z', 'c'),
    F(`${rect(43, 38, 14, 22)} ${rect(39, 34, 22, 6)}`, 'c'),
    F(`${rect(36, 70, 28, 4)} ${rect(35, 78, 30, 4)}`, 'f'),
    F('M50 32 C36 28 42 18 34 12 C48 8 50 14 56 10 C68 4 78 14 70 22 C64 28 56 24 50 32 Z', 'a'),
  ],
  cowbell: [
    S('M34 24 Q34 8 50 8 Q66 8 66 24', 'a', 7),
    F(poly(34, 24, 66, 24, 78, 78, 22, 78), 'c'),
    F(`${rect(18, 76, 64, 7)} ${circle(50, 88, 7)}`, 'c'),
    S(line(27, 62, 73, 62), 'f', 3),
    F(star(50, 44, 9, 3.8, 4), 'f'),
  ],
  drill: [
    F(`${rect(36, 6, 28, 12)} ${rect(42, 18, 16, 8)}`, 'c'),
    F(poly(40, 26, 60, 26, 60, 66, 50, 82, 40, 66), 'c'),
    S(`${line(38, 40, 62, 30)} ${line(38, 53, 62, 43)} ${line(38, 66, 62, 56)}`, 'f', 3.6),
    F('M6 94 L22 68 L38 74 L50 90 L62 74 L78 68 L94 94 Z', 'a'),
  ],
  tern: [
    F('M4 22 Q30 22 46 42 Q60 12 96 6 Q76 26 64 50 L78 64 L64 62 L70 80 L52 62 Q40 64 26 78 L18 84 L24 70 Q30 56 38 52 Q26 32 4 22 Z', 'c'),
    F(poly(18, 84, 24, 70, 31, 73), 'a'),
    F(circle(31, 66, 1.8), 'f'),
    S(wave(8, 92, 92, 2.6, 4), 'a', 3.4),
  ],
  balance: [
    F(`${rect(47, 14, 6, 66)} ${circle(50, 12, 6)} ${poly(30, 90, 36, 80, 64, 80, 70, 90)}`, 'c'),
    S(line(14, 26, 86, 26), 'c', 5),
    S(`${line(16, 26, 6, 56)} ${line(16, 26, 28, 56)} ${line(84, 26, 72, 56)} ${line(84, 26, 94, 56)}`, 'c', 1.8),
    F('M2 56 L32 56 Q28 70 17 70 Q6 70 2 56 Z M68 56 L98 56 Q94 70 83 70 Q72 70 68 56 Z', 'a'),
  ],
  sawblade: [
    F(poly(...Array.from({ length: 14 }, (_, i) => [...polar(50, 50, 46, i * (360 / 14)), ...polar(50, 50, 35, i * (360 / 14) + 6)]).flat()), 'c'),
    S(circle(50, 50, 24), 'f', 2.4),
    F(circle(50, 50, 13), 'a'),
    F(circle(50, 50, 5), 'f'),
  ],
  firsaw: [
    F(`${poly(50, 4, 66, 28, 34, 28)} ${poly(50, 16, 72, 46, 28, 46)} ${poly(50, 32, 78, 66, 22, 66)} ${rect(44, 66, 12, 26)}`, 'c'),
    F(poly(8, 72, 92, 72, 92, 80, 86, 86, 80, 80, 74, 86, 68, 80, 62, 86, 56, 80, 50, 86, 44, 80, 38, 86, 32, 80, 26, 86, 20, 80, 14, 86, 8, 80), 'a'),
    S(`${line(8, 62, 8, 80)} ${line(92, 62, 92, 80)}`, 'a', 5),
  ],
  gila: [
    // seen from above: blunt head, heavy banded body, short splayed legs, fat curled tail
    S('M38 34 L22 28 L18 18 M62 34 L78 28 L82 18 M38 56 L22 60 L18 72 M62 56 L78 60 L82 72', 'c', 5.6),
    S('M50 60 Q50 80 62 86 Q76 90 82 80', 'c', 9),
    F(`${ellipse(50, 46, 14, 22)} ${ellipse(50, 17, 10, 11)}`, 'c'),
    S('M38 36 Q50 42 62 36 M36 47 Q50 53 64 47 M39 58 Q50 64 61 58', 'a', 4.4),
    S(`${line(45, 74, 56, 70)} ${line(57, 90, 63, 80)}`, 'a', 4),
    F(`${circle(46, 13, 1.7)} ${circle(54, 13, 1.7)}`, 'f'),
  ],
}

/** Motif phrase → glyph. Each phrase belongs to one farm club. */
export const FARM_KEYWORDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/mason hammer/, 'cutters'], [/canal barge/, 'barge'], [/stamping press/, 'press'], [/snapper/, 'snapper'],
  [/river rapids/, 'rapids'], [/timber ends/, 'timber'], [/mullet/, 'mullet'], [/muskets/, 'muskets'],
  [/surfboat oars/, 'oars'], [/fletched arrows/, 'arrows'], [/harbour ferry/, 'ferry'], [/brownstone/, 'brownstone'],
  [/skipper.s wheel/, 'wheel'], [/powder keg/, 'keg'], [/pit cart/, 'pitcart'], [/winged letter/, 'letter'],
  [/coal shovel/, 'shovel'], [/fox head/, 'fox'], [/horseshoe/, 'horseshoe'], [/canoe paddles/, 'paddles'],
  [/fiddle/, 'fiddle'], [/bollard/, 'bollard'], [/hot rod/, 'hotrod'], [/hay bale/, 'haybale'],
  [/smudge pot/, 'smudge'], [/cowbell/, 'cowbell'], [/drill bit/, 'drill'], [/\btern\b/, 'tern'],
  [/assay balance/, 'balance'], [/saw blade/, 'sawblade'], [/two-man saw/, 'firsaw'], [/gila/, 'gila'],
]
