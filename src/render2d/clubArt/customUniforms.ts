/**
 * The uniforms players and mods have made, as the running game knows them: which club wears which (by its name, abbreviation or
 * database id), and the pictures that go with them (a painted sheet, a shoulder patch). liveIdentity asks here first, so every
 * place that draws a sweater gets the made one. Big pictures stay packed until a sweater is worn on the ice; for the flat
 * drawings each sheet is read once into a small front, back and set of colours.
 */
import type { ClubIdentity, KitSpec } from '@domain/clubIdentity'
import { overKit, picturesOf, plainKits, UNIFORM_KEYS, type ThirdNights, type UniformSet } from '@domain/uniform'

export interface MadeUniform {
  /** Which club: its full name, its abbreviation, or its id in the database. */
  club: string
  set: UniformSet
  /** The mod it comes from (part of its pictures' ids). */
  mod: string
}

/** What the flat drawings need of a painted sheet: its colours where they matter, and the sweater's front and back. */
export interface SheetLook {
  /** Median colour of each garment, or null where the painter left it mostly clear. */
  body: number | null
  sleeve: number | null
  socks: number | null
  pants: number | null
  /** The cloth under the back number. */
  underNumber: number | null
  front: HTMLCanvasElement
  back: HTMLCanvasElement
  /** The same two as pictures an SVG can hold. */
  frontUrl: string
  backUrl: string
}

/** Where a picture comes from: its data URL, asked for when it is needed and not kept. */
type Fetch = () => Promise<string | null>
interface Picture { fetch: Fetch; img?: HTMLImageElement; look?: SheetLook; loading?: Promise<void>; bad?: boolean; /** the editor's, not saved yet */ draft?: boolean }

let clubs = new Map<string, MadeUniform>()
let pictures = new Map<string, Picture>()
/** The id each file goes by today (its stamp is part of it, so a painter sees a changed picture as another one). */
let ids = new Map<string, string>()
let version = 0
const heard = new Set<() => void>()
/** Changes whenever a uniform or one of its pictures does. */
export const uniformsVersion = (): number => version
export function onUniforms(cb: () => void): () => void { heard.add(cb); return () => heard.delete(cb) }
const tell = (): void => { version++; dressed.clear(); for (const cb of heard) cb() }

const keyOf = (s: string): string => s.trim().toLowerCase()
const pathOf = (mod: string, file: string): string => `${mod}/${file}`

/** Everything made, last one wins for a club. `stamps`: every picture there is, as "mod/file", with what changes when it does. */
export function setMadeUniforms(list: readonly MadeUniform[], stamps: Readonly<Record<string, string>>, fetch: (path: string) => Promise<string | null>): void {
  clubs = new Map(list.map((m) => [keyOf(m.club), m]))
  const next = new Map<string, Picture>(), worn = [...clubs.values()], sheets: string[] = []
  ids = new Map()
  for (const m of worn) for (const p of picturesOf(m.set)) {
    const path = pathOf(m.mod, p.file), stamp = stamps[path]
    if (stamp === undefined) continue
    const id = `${path}?${stamp}`
    ids.set(path, id)
    next.set(id, pictures.get(id) ?? { fetch: () => fetch(path) })
    if (p.kind === 'sheet') sheets.push(id)
  }
  for (const [id, p] of pictures) if (p.draft) next.set(id, p)
  pictures = next
  tell()
  // (one after another, so a pack of many sheets does not hold the page)
  void (async () => { for (const id of sheets) await unpack(id) })()
}

/** The one made for this club, if any. */
export function madeFor(name: string, abbr?: string, dbId?: string): MadeUniform | undefined {
  return clubs.get(keyOf(name)) ?? (dbId ? clubs.get(keyOf(dbId)) : undefined) ?? (abbr ? clubs.get(keyOf(abbr)) : undefined)
}

const dressed = new Map<string, { of: ClubIdentity | undefined; is: ClubIdentity }>()
/** The club's identity with its made sweaters on it. A club without one gets plain sweaters under them. */
export function wearMade(own: ClubIdentity | undefined, name: string, abbr?: string): ClubIdentity | undefined {
  if (!clubs.size) return own
  const made = madeFor(name, abbr)
  if (!made) return own
  const key = `${name}|${abbr ?? ''}`, hit = dressed.get(key)
  if (hit && hit.of === own) return hit.is
  const base: ClubIdentity = own ?? {
    character: 'expansion', note: '', founded: 0, alternateConcept: 'third', kits: plainKits(),
    crest: { shape: 'roundel', motif: '', colours: ['primary', 'secondary', 'white'], description: '' },
  }
  const id = (file: string): string | null => { const i = ids.get(pathOf(made.mod, file)), p = i && pictures.get(i); return i && p && !p.bad ? i : null }
  const is: ClubIdentity = {
    ...base,
    kits: { home: overKit(base.kits.home, made.set.home, id), away: overKit(base.kits.away, made.set.away, id), alternate: overKit(base.kits.alternate, made.set.third, id) },
  }
  dressed.set(key, { of: own, is })
  return is
}

/** How often this club wears its third sweater. */
export const thirdNightsOf = (name: string, abbr?: string): ThirdNights => madeFor(name, abbr)?.set.thirdNights ?? 'some'
export const isMade = (name: string, abbr?: string): boolean => !!madeFor(name, abbr) && UNIFORM_KEYS.some((k) => madeFor(name, abbr)!.set[k])

/* ── the pictures ── */

const LOOK_PX = 256
/** Where a painted sheet's garments lie (u, v from the top left; the measured unwrap of ownerKit.ts). */
export const SHEET_AREAS = {
  front: [0.34, 0.5, 0.66, 0.845], back: [0.34, 0.162, 0.66, 0.5],
  sleeveL: [0.125, 0.36, 0.3, 0.64], sleeveR: [0.7, 0.36, 0.875, 0.64],
  sockL: [0.03, 0.05, 0.27, 0.28], sockR: [0.73, 0.05, 0.97, 0.28],
  pants: [0.08, 0.87, 0.92, 0.98], underNumber: [0.45, 0.28, 0.55, 0.36],
} as const

function midColour(ctx: CanvasRenderingContext2D, n: number, boxes: ReadonlyArray<readonly [number, number, number, number]>): number | null {
  const count = new Map<number, number>()
  let all = 0, seen = 0
  for (const [u0, v0, u1, v1] of boxes) {
    const w = Math.max(1, Math.round((u1 - u0) * n)), h = Math.max(1, Math.round((v1 - v0) * n))
    const d = ctx.getImageData(Math.round(u0 * n), Math.round(v0 * n), w, h).data
    for (let i = 0; i < d.length; i += 4) {
      all++
      if (d[i + 3]! < 128) continue
      seen++
      const c = ((d[i]! >> 4) << 8) | ((d[i + 1]! >> 4) << 4) | (d[i + 2]! >> 4)
      count.set(c, (count.get(c) ?? 0) + 1)
    }
  }
  if (seen < all * 0.5) return null
  let best = 0, most = -1
  for (const [c, k] of count) if (k > most) { most = k; best = c }
  const up = (x: number): number => (x << 4) | x
  return (up(best >> 8) << 16) | (up((best >> 4) & 15) << 8) | up(best & 15)
}

function lookOf(img: CanvasImageSource): SheetLook {
  const c = document.createElement('canvas'), n = LOOK_PX * 2
  c.width = c.height = n
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, n, n)
  const half = (view: 'front' | 'back'): HTMLCanvasElement => {
    const h = document.createElement('canvas')
    h.width = h.height = LOOK_PX
    const q = h.getContext('2d')!, [u0, v0, u1, v1] = SHEET_AREAS[view]
    // (the back lies on the sheet upside down)
    if (view === 'back') { q.translate(LOOK_PX, LOOK_PX); q.rotate(Math.PI) }
    q.drawImage(c, u0 * n, v0 * n, (u1 - u0) * n, (v1 - v0) * n, 0, 0, LOOK_PX, LOOK_PX)
    return h
  }
  const front = half('front'), back = half('back'), A = SHEET_AREAS
  return {
    body: midColour(ctx, n, [A.front, A.back]), sleeve: midColour(ctx, n, [A.sleeveL, A.sleeveR]), socks: midColour(ctx, n, [A.sockL, A.sockR]),
    pants: midColour(ctx, n, [A.pants]), underNumber: midColour(ctx, n, [A.underNumber]), front, back, frontUrl: front.toDataURL(), backUrl: back.toDataURL(),
  }
}

async function unpack(id: string, keep = false): Promise<void> {
  const p = pictures.get(id)
  if (!p || p.bad || (p.look && (!keep || p.img)) || typeof Image === 'undefined') return
  if (p.loading) { await p.loading; if (!keep || p.img) return }
  p.loading = (async () => {
    const img = new Image()
    try { const url = await p.fetch(); if (!url) throw new Error('gone'); img.src = url; await img.decode() } catch { p.bad = true; tell(); return }
    if (keep) p.img = img
    if (!p.look) { p.look = lookOf(img); tell() }
  })()
  await p.loading
  delete p.loading
}

/** A sheet's small front, back and colours, once it has been read. */
export const sheetLook = (id: string | undefined): SheetLook | null => (id ? pictures.get(id)?.look ?? null : null)
/** The picture itself, unpacked by `readyPictures`. */
export const madePicture = (id: string | undefined): HTMLImageElement | null => (id ? pictures.get(id)?.img ?? null : null)

const idsOf = (k: { patch?: KitSpec['patch'] | undefined; sheet?: string | undefined }): string[] => [...(k.sheet ? [k.sheet] : []), ...(k.patch?.startsWith('image:') ? [k.patch.slice(6)] : [])]
/** Pictures kept open besides tonight's (another film on the page may still wear them). */
const KEPT = 6
/** Unpack what tonight's sweaters need, and pack away the oldest others (a big sheet is 64 MB open). */
export async function readyPictures(kits: ReadonlyArray<{ patch?: KitSpec['patch'] | undefined; sheet?: string | undefined } | undefined>): Promise<void> {
  const want = new Set(kits.flatMap((k) => (k ? idsOf(k) : [])))
  const spare = [...pictures].filter(([id, p]) => p.img && !want.has(id))
  for (const [, p] of spare.slice(0, Math.max(0, spare.length - KEPT))) delete p.img
  await Promise.all([...want].map((id) => unpack(id, true)))
}

/** A picture put in by the editor before it is saved. */
export async function tryPicture(id: string, url: string): Promise<boolean> {
  pictures.set(id, { fetch: () => Promise.resolve(url), draft: true })
  await unpack(id, true)
  return !pictures.get(id)?.bad
}
/** The editor has closed: its pictures go. */
export function dropTried(): void { for (const [id, p] of pictures) if (p.draft) pictures.delete(id) }
