/** The looks reader (scripts/modding) on drawn heads, and the hand-correction rule. No real picture is used. */
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { deflateSync } from 'node:zlib'
import { beforeAll, describe, expect, it } from 'vitest'
import { BEARDS, HAIR_COLOURS, HAIR_CUTS, readLook } from '../domain/manLook'

type Image = { w: number; h: number; data: Uint8Array }
type Words = { hair: string; cut: string; beard: string }
type Rgb = [number, number, number]
let R: { readPng(b: Buffer): Image | null; measure(i: Image): unknown; words(m: unknown): Words }
let S: { addLooks(had: Record<string, unknown>, ids: string[], read: (id: string) => Words, again?: boolean): { out: Record<string, Record<string, string>>; fresh: number; kept: number }; asText(l: unknown): string; faceIds(n: string[]): string[] }
const load = async (f: string): Promise<unknown> => import(pathToFileURL(resolve(process.cwd(), 'scripts/modding', f)).href)
beforeAll(async () => { R = (await load('look-reader.mjs')) as typeof R; S = (await load('read-looks.mjs')) as typeof S })

/** A head from the front: skull, eyes, lips, hair as a cap over it, a beard as speckled dark hair on lip, chin and jaw. */
function head(o: { skin?: Rgb; hair?: Rgb | null; beard?: Rgb | null; back?: Rgb } = {}): Image {
  const w = 180, h = 200, data = new Uint8Array(w * h * 4), skin = o.skin ?? [214, 168, 145], cx = 90, eye = 95, d = 38
  let seed = 7
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x - cx) / d, v = (y - eye) / d, i = (y * w + x) * 4
    let c: Rgb | null = o.back ?? null
    const face = (u / 1.18) ** 2 + ((v - 0.1) / 1.85) ** 2 < 1, neck = Math.abs(u) < 0.8 && v > 1
    if (face || neck) c = skin
    if (o.hair && (u / 1.3) ** 2 + ((v + 0.1) / 2) ** 2 < 1 && v < -0.95) { const g = 1 + 0.25 * Math.sin(x * 1.3) ; c = [o.hair[0] * g, o.hair[1] * g, o.hair[2] * g] }
    if (o.beard && face && ((v > 1.28 || (Math.abs(u) > 0.62 && v > 0.8)) || (v > 0.8 && v < 0.98 && Math.abs(u) < 0.45))) { const k = 0.6 + 0.8 * rnd(); c = [o.beard[0] * k, o.beard[1] * k, o.beard[2] * k] }
    if (Math.abs(v - 1.1) < 0.07 && Math.abs(u) < 0.36) c = [176, 92, 88]
    if (v > 2.05) c = [30, 40, 90]
    for (const s of [-0.5, 0.5]) if (((u - s) / 0.2) ** 2 + (v / 0.1) ** 2 < 1) c = [50, 36, 30]
    if (c) { data[i] = Math.min(255, c[0]); data[i + 1] = Math.min(255, c[1]); data[i + 2] = Math.min(255, c[2]); data[i + 3] = 255 }
  }
  return { w, h, data }
}
const read = (o: Parameters<typeof head>[0]): Words => R.words(R.measure(head(o)))

/** A PNG of an image, all rows with the same filter. */
function png(i: Image, filter: 0 | 1 | 2): Buffer {
  const row = i.w * 4, raw = Buffer.alloc((row + 1) * i.h)
  for (let y = 0; y < i.h; y++) { raw[y * (row + 1)] = filter; for (let x = 0; x < row; x++) { const at = y * row + x, before = filter === 1 ? (x >= 4 ? i.data[at - 4]! : 0) : filter === 2 ? (y ? i.data[at - row]! : 0) : 0; raw[y * (row + 1) + 1 + x] = i.data[at]! - before } }
  const part = (type: string, d: Buffer): Buffer => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(type, 4, 'latin1'); d.copy(b, 8); return b }
  const top = Buffer.alloc(13); top.writeUInt32BE(i.w, 0); top.writeUInt32BE(i.h, 4); top[8] = 8; top[9] = 6
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), part('IHDR', top), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))])
}

describe('reading looks off a picture', () => {
  it('reads a PNG as it was written, and nothing that is none', () => {
    const i = head({ hair: [60, 40, 25] })
    for (const f of [0, 1, 2] as const) expect(Buffer.from(R.readPng(png(i, f))!.data).equals(Buffer.from(i.data))).toBe(true)
    expect(R.readPng(Buffer.from('not a picture, only some words in a file'))).toBeNull()
    expect(R.readPng(png(i, 0).subarray(0, 400))).toBeNull()
  })
  it('tells hair colours apart', () => {
    expect(read({ hair: [18, 15, 14] }).hair).toBe('black')
    expect(read({ hair: [46, 31, 22] }).hair).toBe('dark brown')
    expect(read({ hair: [226, 190, 120] }).hair).toBe('blond')
    expect(read({ hair: [140, 62, 30] }).hair).toBe('red')
    expect(read({ hair: [160, 160, 158] }).hair).toBe('grey')
  })
  it('sees a bald head, and does not guess its colour', () => {
    expect(read({ hair: null })).toMatchObject({ cut: 'shaved', hair: 'unknown' })
    expect(read({ hair: [46, 31, 22] }).cut).not.toBe('shaved')
  })
  it('sees a beard and a bare chin', () => {
    expect(read({ hair: [46, 31, 22] }).beard).toBe('none')
    expect(['short', 'full']).toContain(read({ hair: [46, 31, 22], beard: [70, 48, 36] }).beard)
  })
  it('reads the same off a plain backdrop, and says unknown where there is no face', () => {
    expect(read({ hair: [46, 31, 22], back: [120, 140, 160] }).hair).toBe('dark brown')
    const blank = { w: 180, h: 200, data: new Uint8Array(180 * 200 * 4).fill(255) }
    expect(R.words(R.measure(blank))).toEqual({ hair: 'unknown', cut: 'unknown', beard: 'unknown' })
  })
  it('only says words the game knows', () => {
    const w = read({ hair: [46, 31, 22], beard: [70, 48, 36] })
    expect(HAIR_COLOURS).toContain(w.hair); expect(HAIR_CUTS).toContain(w.cut); expect(BEARDS).toContain(w.beard)
    expect(readLook(w)).toEqual(w)
  })
})

describe('the looks file', () => {
  const says = (hair: string): Words => ({ hair, cut: 'short', beard: 'none' })
  it('never touches what a person changed, not even when asked to read again', () => {
    const first = S.addLooks({}, ['a', 'b', 'c'], () => says('brown')).out
    first.a!.hair = 'blond'
    const had = { ...first, c: { beard: 'full' } }, next = S.addLooks(had, ['a', 'b', 'c', 'd'], () => says('red'), true)
    expect(next.out.a!.hair).toBe('blond'); expect(next.out.c).toEqual({ beard: 'full' })
    expect(next.out.b!.hair).toBe('red'); expect(next.out.d!.hair).toBe('red')
    expect(next).toMatchObject({ fresh: 2, kept: 2 })
    expect(S.addLooks(had, ['a', 'b', 'c'], () => says('red')).fresh).toBe(0)
  })
  it('is one man a line and reads back', () => {
    const l = S.addLooks({}, ['b', 'a'], () => says('brown')).out
    expect(JSON.parse(S.asText(l))).toEqual(l); expect(S.asText(l).split('\n')).toHaveLength(5)
  })
  it('leaves masks and other ages alone', () => { expect(S.faceIds(['x.png', 'x.mask.png', 'x.a20.png', 'y.webp', 'z.PNG'])).toEqual(['x', 'z']) })
  it('drops words the game does not know', () => {
    expect(readLook({ hair: 'Blond', cut: 'mohawk', beard: 'unknown' })).toEqual({ hair: 'blond' })
    expect(readLook({ hair: 3 })).toBeNull(); expect(readLook('blond')).toBeNull(); expect(readLook(null)).toBeNull()
  })
})
