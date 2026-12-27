/**
 * The uniform editor's model: the three sweaters being drawn, what they differ from the club's own by, undo, copying from
 * another club, and what a viewer in the stands could not read or tell apart. Pure.
 */
import type { ClubIdentity, KitSpec } from '@domain/clubIdentity'
import { overKit, type KitPatch, type ThirdNights, type UniformKey, type UniformSet } from '@domain/uniform'
import { hexOfRole, reads, type ClubPalette } from './colour'
import { sheetLook } from './customUniforms'
import { sweatersClash } from './gameKits'
import { resolveKit } from './kit'

export const KIT_OF: Record<UniformKey, 'home' | 'away' | 'alternate'> = { home: 'home', away: 'away', third: 'alternate' }

/** One sweater in the editor: a whole spec, and the names of its picture files. */
export interface DraftKit { spec: KitSpec; sheet?: string; patchImage?: string }
export interface Draft { kits: Record<UniformKey, DraftKit>; thirdNights: ThirdNights }

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

/** The club as it is worn: its own kits with what has been made for it. */
export function draftOf(kits: ClubIdentity['kits'], set?: UniformSet): Draft {
  const one = (k: UniformKey): DraftKit => {
    const m = set?.[k]
    return { spec: overKit(kits[KIT_OF[k]], m && withoutPictures(m)), ...(m?.sheet ? { sheet: m.sheet } : {}), ...(m?.patchImage ? { patchImage: m.patchImage } : {}) }
  }
  return { kits: { home: one('home'), away: one('away'), third: one('third') }, thirdNights: set?.thirdNights ?? 'some' }
}
function withoutPictures(m: KitPatch): KitPatch { const { sheet: _s, patchImage: _p, ...rest } = m; return rest }

/** What a draft changes about the club's own kits, as the file holds it; null = nothing. */
export function setOf(kits: ClubIdentity['kits'], d: Draft): UniformSet | null {
  const out: UniformSet = {}
  for (const k of ['home', 'away', 'third'] as const) {
    const own = kits[KIT_OF[k]], now = d.kits[k], p: Record<string, unknown> = {}
    const { patch, sheet: _sheet, helmetOwn, ...parts } = now.spec
    for (const [key, v] of Object.entries(parts)) if (v !== undefined && !same(v, own[key as keyof KitSpec])) p[key] = v
    if (helmetOwn) p['helmet'] = now.spec.helmet
    if (own.pattern && !now.spec.pattern) p['pattern'] = null
    if (own.hemShape && !now.spec.hemShape) p['hemShape'] = 'straight'
    if (patch === 'none') p['patch'] = 'none'
    if (now.sheet) p['sheet'] = now.sheet
    if (now.patchImage) p['patchImage'] = now.patchImage
    if (Object.keys(p).length) out[k] = p as KitPatch
  }
  if (d.thirdNights !== 'some') out.thirdNights = d.thirdNights
  return Object.keys(out).length ? out : null
}

/** A sweater as the painters take it; `id` turns a picture's file name into the one they know it by. */
export const specOf = (k: DraftKit, id: (file: string) => string | null): KitSpec => overKit(k.spec, { ...(k.sheet ? { sheet: k.sheet } : {}), ...(k.patchImage ? { patchImage: k.patchImage } : {}) }, id)

/** Another club's sweater in its own colours: every slot of its palette becomes the colour it stands for. */
export function inOwnColours(k: KitSpec, p: ClubPalette): KitSpec {
  const walk = (v: unknown, key?: string): unknown => {
    if (Array.isArray(v)) return v.map((x) => walk(x))
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([a, b]) => [a, walk(b, a)]))
    if (key !== 'style' && (v === 'primary' || v === 'secondary' || v === 'tertiary')) return `#${hexOfRole(v, p).toString(16).padStart(6, '0')}`
    return v
  }
  return walk(k) as KitSpec
}

export interface KitWarning { code: 'numbers' | 'name' | 'clash' | 'thirdClash'; kit?: UniformKey; /** the colour the game puts there instead */ swap?: number }

/** What will not read or cannot be told apart, most important first. */
export function warningsOf(d: Draft, p: ClubPalette, id: (file: string) => string | null): KitWarning[] {
  const out: KitWarning[] = [], body = {} as Record<UniformKey, number>
  for (const k of ['home', 'away', 'third'] as const) {
    const spec = specOf(d.kits[k], id), r = resolveKit(spec, p), cloth = sheetLook(spec.sheet)?.underNumber ?? r.body
    body[k] = r.body
    if (!reads(hexOfRole(spec.numbers.fill, p, r.body), cloth, 0.3)) out.push({ code: 'numbers', kit: k, swap: r.numbers.fill })
    if (spec.name?.fill && !reads(hexOfRole(spec.name.fill, p, r.body), cloth, 0.3)) out.push({ code: 'name', kit: k, swap: r.name!.fill })
  }
  if (sweatersClash(body.home, body.away)) out.push({ code: 'clash' })
  if (d.thirdNights !== 'never' && sweatersClash(body.third, body.away)) out.push({ code: 'thirdClash' })
  return out
}

/** Undo and redo over whole drafts. Quick changes to one thing (a colour being dragged) count as one step. */
export class History<T> {
  private past: T[] = []
  private ahead: T[] = []
  private last = { tag: '', at: 0 }
  constructor(public now: T) {}
  set(next: T, tag = '', at = Date.now()): void {
    if (same(next, this.now)) return
    if (!tag || tag !== this.last.tag || at - this.last.at > 800) this.past.push(this.now)
    if (this.past.length > 100) this.past.shift()
    this.last = { tag, at }
    this.ahead = []
    this.now = next
  }
  get canUndo(): boolean { return this.past.length > 0 }
  get canRedo(): boolean { return this.ahead.length > 0 }
  undo(): void { const p = this.past.pop(); if (p !== undefined) { this.ahead.push(this.now); this.now = p; this.last.tag = '' } }
  redo(): void { const n = this.ahead.pop(); if (n !== undefined) { this.past.push(this.now); this.now = n; this.last.tag = '' } }
}
