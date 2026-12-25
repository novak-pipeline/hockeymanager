import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LETTER_CAP, LETTER_HALF, LETTER_PAD, LETTER_SPOTS, letterInk, letterRoom, letterSpot, manKey, markCell, quarterOf } from './captainLetter'
import { packCuts, SHEET_SAMPLE } from './kitSheet'
import { newLayout } from './newSkater'
import { OwnerKitPainter } from './ownerKit'
import type { OwnerKitLayout } from './gltfAthlete'
import type { Kit } from './palette'

const TODAY: OwnerKitLayout = {
  boxes: {
    numberBack: [0.453, 0.284, 0.548, 0.355], name: [0.457, 0.367, 0.544, 0.39], crestFront: [0.466, 0.636, 0.531, 0.711],
    numberLeft: [0.656, 0.485, 0.691, 0.528], numberRight: [0.309, 0.485, 0.344, 0.528], crestLeft: [0.575, 0.486, 0.612, 0.519], crestRight: [0.387, 0.486, 0.425, 0.519],
  },
  rotation: { numberBack: 180, name: 180, numberLeft: -90, numberRight: 90 },
}
const WHITE = [250, 250, 250] as const, GOLD = [250, 190, 40] as const, NAVY = [20, 30, 70] as const

describe("the captain's letter on his sweater", () => {
  it('sits on his own left, clear of the crest, the collar, the shoulder patch and the arm', () => {
    for (const L of [TODAY, newLayout(TODAY)]) for (const [u, v] of LETTER_SPOTS) {
      const half = LETTER_CAP / 2
      expect(u - half > 0.5532 || v + half < 0.587).toBe(true) // (beside the 28 cm crest, or above it)
      expect(v - half).toBeGreaterThan(L.boxes.crestLeft![3])
      expect(((u - half - 0.5) / 0.036) ** 2 + ((v - half - 0.508) / 0.058) ** 2).toBeGreaterThan(1)
      expect(u + half).toBeLessThan(0.628) // (where the arm is sewn on)
      // (the side of his left arm's number)
      expect(L.boxes.numberLeft![0]).toBeGreaterThan(0.5)
    }
  })
  it('is 7 to 8 cm tall on him', () => {
    expect(LETTER_CAP * 230).toBeGreaterThan(7)
    expect(LETTER_CAP * 230).toBeLessThan(8)
  })
  it('stays put on plain cloth, and moves clear of a chest band and onto a yoke', () => {
    expect(letterSpot(() => WHITE)).toEqual({ spot: 0, cloth: 0xfafafa })
    const alone = (at: (u: number, v: number) => readonly [number, number, number]): number => {
      const { spot } = letterSpot(at), [u, v] = LETTER_SPOTS[spot]!, seen = new Set<string>()
      for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) seen.add(at(u + x * LETTER_HALF * 0.99, v + y * LETTER_HALF * 0.99).join())
      expect(seen.size).toBe(1)
      return spot
    }
    expect(alone((_u, v) => (v > 0.576 ? GOLD : WHITE))).toBe(1)
    expect(alone((u, v) => (((u - 0.5) / 0.15) ** 2 + ((v - 0.49) / 0.11) ** 2 < 1 ? NAVY : WHITE))).toBeGreaterThan(0)
  })
  it('stays on the chest over a pinstripe, and off a contrast shoulder', () => {
    expect(letterSpot((u) => (Math.abs(u - 0.5) > 0.07 ? NAVY : Math.abs((u * 40) % 1) < 0.12 ? NAVY : GOLD)).spot).toBeLessThan(5)
    expect(letterSpot((u, v) => (Math.abs(u - 0.5) > 0.07 && v < 0.6 ? NAVY : WHITE)).spot).toBeLessThan(2)
    // (belts that cross up there: over their edge, not down beside the crest where his arm hides it)
    expect(letterSpot((u, v) => (u + v * 0.6 > 0.89 ? NAVY : WHITE)).spot).toBeLessThan(5)
  })
  it('takes the least broken cloth when none is whole, and is never dropped', () => {
    const { spot } = letterSpot((u, v) => (Math.floor(u * 200) + Math.floor(v * 200)) % 2 ? NAVY : WHITE)
    expect(LETTER_SPOTS[spot]).toBeDefined()
  })
  it("wears his number's colours, and others only where those would not read", () => {
    expect(letterInk(0x141e46, 0xffffff, 0xfabe28)).toEqual({ fill: 0xffffff, outline: 0xfabe28 })
    expect(letterInk(0xffffff, 0xffffff, 0x141e46).fill).not.toBe(0xffffff)
  })
  it('finds room in the cell beside the other cut-outs, which stay as they were packed', () => {
    for (const L of [TODAY, newLayout(TODAY)]) {
      const cuts = packCuts((Object.keys(L.boxes) as Array<keyof OwnerKitLayout['boxes']>).filter((k) => k !== 'name').map((k) => ({ keys: [k], box: k === 'crestFront' ? [0.4468, 0.588, 0.5532, 0.711] : L.boxes[k]! })))
      const before = JSON.stringify(cuts), room = letterRoom(cuts)!, w = 2 * (LETTER_HALF + LETTER_PAD) * room.scale
      expect(JSON.stringify(cuts)).toBe(before)
      expect(Math.max(room.x, room.y) + w).toBeLessThan(1)
      expect(room.scale * 512).toBeGreaterThan(1024)
      for (const c of cuts.cuts) {
        const x1 = c.x + (c.u1 - c.u0) * cuts.scale, y1 = c.y + (c.v1 - c.v0) * cuts.scale
        expect(room.x + w <= c.x || x1 <= room.x || room.y + w <= c.y || y1 <= room.y).toBe(true)
      }
    }
  })
  it('marks only the cells that wear one', () => {
    for (const q of [-1, 0, 3]) { expect(markCell(q, null)).toBe(q); expect(quarterOf(q)).toBe(q) }
    LETTER_SPOTS.forEach((_, s) => { for (const q of [0, 1, 2, 3]) { expect(markCell(q, s)).toBeGreaterThan(3); expect(quarterOf(markCell(q, s))).toBe(q) } })
    expect(markCell(-1, 2)).toBe(-1)
    expect(SHEET_SAMPLE).toContain('kitQ > 3.5')
  })
  it('is part of what a finished cell is kept under', () => {
    const man = { quarter: 0, size: 512, num: 9, name: 'Holm', fill: 1, outline: 2, numberScale: 1, logo: 0 }
    expect(new Set([null, 'C', 'A'].map((letter) => manKey({ ...man, letter: letter as 'C' | 'A' | null }))).size).toBe(3)
    expect(manKey({ ...man, letter: null })).toBe('0:512:9:Holm:1:2:1:0')
  })
})

describe('the painter', () => {
  interface Stroke { text: string; x: number; mirrored: boolean }
  let drawn: Stroke[] = []
  const old = { document: globalThis.document, ImageData: globalThis.ImageData }
  /** A canvas that only remembers where text went, and which way round. */
  const canvas = (): HTMLCanvasElement => {
    let m = [1, 0, 0, 1, 0, 0]
    const kept: number[][] = [], by = (n: number[]): void => { const [a, b, c, d, e, f] = m as [number, number, number, number, number, number], [g, h, i, j, k, l] = n as [number, number, number, number, number, number]; m = [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f] }
    const c = { width: 0, height: 0 }, doing: Record<string, unknown> = {
      save: () => kept.push(m), restore: () => { m = kept.pop()! }, translate: (x: number, y: number) => by([1, 0, 0, 1, x, y]), scale: (x: number, y: number) => by([x, 0, 0, y, 0, 0]),
      rotate: (r: number) => by([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]),
      fillText: (text: string) => drawn.push({ text, x: m[4]! / c.width, mirrored: m[0]! * m[3]! - m[1]! * m[2]! < 0 }),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(200) }),
    }
    const ctx = new Proxy(doing, { get: (t, k) => t[k as string] ?? (() => undefined), set: () => true })
    return Object.assign(c, { getContext: () => ctx }) as unknown as HTMLCanvasElement
  }
  beforeAll(() => {
    Object.assign(globalThis, { document: { createElement: canvas }, ImageData: class { data: Uint8ClampedArray; constructor(w: number, h: number) { this.data = new Uint8ClampedArray(w * h * 4) } } })
  })
  afterAll(() => { Object.assign(globalThis, old) })
  const kit = { jersey: 0x141e46, trim: 0xfabe28, trim2: 0xffffff, number: 0xffffff, numberOutline: 0xfabe28, pants: 0, helmet: 0, gloves: 0, socks: 0 } as unknown as Kit
  const painter = (): OwnerKitPainter => {
    const src = { d: new Uint8ClampedArray(8 * 8 * 4), k: new Uint8ClampedArray(8 * 8 * 4).fill(40), size: 8, layout: TODAY }
    return new (OwnerKitPainter as unknown as new (s: unknown) => OwnerKitPainter)({ skater: src, goalie: src, new: { ...src, layout: newLayout(TODAY) } })
  }
  const paint = (p: OwnerKitPainter, atlas: HTMLCanvasElement, role: 'skater' | 'goalie' | 'new', letter?: 'C' | 'A'): Stroke[] => { drawn = []; p.paint(atlas, 0, role, kit, 9, 'Holm', letter); return drawn }
  const sheet = (): HTMLCanvasElement => Object.assign(canvas(), { width: 6 * 512, height: 6 * 512 })
  const letters = (d: Stroke[]): Stroke[] => d.filter((s) => s.text === 'C' || s.text === 'A')

  for (const shared of [false, true]) for (const role of ['skater', 'new'] as const) it(`sews it on the ${role} sweater, upright and on his left (${shared ? 'shared sheet' : 'whole outfit'})`, () => {
    const p = painter(), atlas = sheet()
    if (shared) p.shareSheet([[role, kit]], 1024)
    const plain = paint(p, atlas, role), mark = p.sheetFor(atlas, role).slots.value[0]!
    expect(letters(plain)).toHaveLength(0)
    const cap = paint(p, atlas, role, 'C'), c = letters(cap)
    expect(new Set(c.map((s) => s.text))).toEqual(new Set(['C']))
    expect(c.every((s) => !s.mirrored)).toBe(true)
    // (on the whole outfit his cell is the sheet; on the shared one his number is drawn just as before)
    if (!shared) expect(c[0]!.x * 6).toBeCloseTo(LETTER_SPOTS[0]![0], 2)
    expect(cap.filter((s) => !c.includes(s))).toEqual(plain)
    if (shared) expect(p.sheetFor(atlas, role).slots.value[0]).toBe(4 + mark)
    // the next man in the same slot, same number and name, without it, then with the other letter
    paint(p, atlas, role)
    expect(p.sheetFor(atlas, role).slots.value[0]).toBe(mark)
    expect(new Set(letters(paint(p, atlas, role, 'A')).map((s) => s.text))).toEqual(new Set(['A']))
  })
  it('never on a goalie', () => {
    expect(letters(paint(painter(), sheet(), 'goalie', 'C'))).toHaveLength(0)
  })
})
