/**
 * Uniforms made by players and modders (docs/WORKSHOP.md, "Uniforms"): the file shape of one club's home, away and third
 * sweater, and the check every one of them goes through. The files are untrusted: anything that is not in the lists below
 * is left out with a plain message, and what is left out is worn as the club wears it today. Pure; the main process, the
 * editor and the tests share it.
 */
import type { CollarStyle, HemShape, KitColour, KitSpec, NumberFont, ShoulderStyle, StripeBand, SweaterPattern } from './clubIdentity'

export const UNIFORM_KEYS = ['home', 'away', 'third'] as const
export type UniformKey = (typeof UNIFORM_KEYS)[number]
export const KIT_ROLES = ['primary', 'secondary', 'tertiary', 'white', 'black', 'base'] as const
export const SHOULDER_STYLES: readonly ShoulderStyle[] = ['none', 'yoke', 'contrastShoulders', 'capeYoke']
export const COLLAR_STYLES: readonly CollarStyle[] = ['crew', 'vNeck', 'laceUp', 'crossover', 'vNeckInsert']
export const NUMBER_FONT_KEYS: readonly NumberFont[] = ['block', 'serif', 'rounded', 'angular', 'condensed']
export const PATTERNS: readonly SweaterPattern[] = ['chestBand', 'sash', 'chevron', 'crossBelts', 'sidePanels', 'pinstripes', 'blanket', 'rays', 'raglan', 'checkSleeves',
  'twinBands', 'jaggedBand', 'centreStripe', 'halves', 'quarters', 'diagonal', 'bars', 'hoops', 'fade', 'slashes', 'shards', 'claws', 'bolt', 'cross', 'diamonds', 'checker', 'stars', 'camo']
export const HEM_SHAPES: readonly HemShape[] = ['straight', 'wave', 'peaks', 'zigzag', 'arch', 'vee', 'slant', 'steps', 'scallops']
export const THIRD_NIGHTS = ['never', 'some', 'often'] as const
export type ThirdNights = (typeof THIRD_NIGHTS)[number]

/** Most stripes in one place, and the widest one (cm). */
export const STRIPE_LIMITS = { count: 8, width: 30 } as const
/** Pictures a uniform may bring: square, PNG, this many pixels a side. */
export const SHEET_PIXELS = { min: 512, max: 4096 } as const
export const PATCH_PIXELS = { min: 32, max: 1024 } as const

/** One sweater as a file has it: any part may be missing. `patch` and `sheet` name PNG files beside kits.json. */
export type KitPatch = Partial<Omit<KitSpec, 'patch' | 'sheet' | 'pattern'>> & { /** null = the club's own pattern comes off */ pattern?: KitSpec['pattern'] | null; patch?: 'crest' | 'none'; patchImage?: string; sheet?: string }

export interface UniformSet {
  home?: KitPatch
  away?: KitPatch
  third?: KitPatch
  /** How often the club wears its third sweater at home; absent = some. */
  thirdNights?: ThirdNights
}

/** One thing left out of a uniform, and where. */
export interface UniformProblem { where: string; code: 'shape' | 'colour' | 'choice' | 'number' | 'tooMany' | 'path' | 'unknown'; got?: string }

const HEX = /^#[0-9a-fA-F]{6}$/
/** A PNG in the mod's own folder: plain names, forward slashes, no way up. */
const PICTURE = /^(?:[A-Za-z0-9_-][A-Za-z0-9._-]{0,63}\/){0,3}[A-Za-z0-9_-][A-Za-z0-9._-]{0,63}\.png$/

export const isKitColour = (v: unknown): v is KitColour => typeof v === 'string' && ((KIT_ROLES as readonly string[]).includes(v) || HEX.test(v))
export const isPicturePath = (v: unknown): v is string => typeof v === 'string' && PICTURE.test(v)

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const show = (v: unknown): string => String(typeof v === 'object' ? JSON.stringify(v) : v).slice(0, 40)

/** Reads one sweater; what does not fit is left out and named in `out`. */
function readKit(raw: unknown, at: string, out: UniformProblem[]): KitPatch | undefined {
  const r = obj(raw)
  if (!r) { out.push({ where: at, code: 'shape' }); return undefined }
  const colour = (v: unknown, where: string): KitColour | undefined => {
    if (v === undefined) return undefined
    if (isKitColour(v)) return v
    out.push({ where, code: 'colour', got: show(v) })
    return undefined
  }
  const choice = <T extends string>(v: unknown, list: readonly T[], where: string): T | undefined => {
    if (v === undefined) return undefined
    if (typeof v === 'string' && (list as readonly string[]).includes(v)) return v as T
    out.push({ where, code: 'choice', got: show(v) })
    return undefined
  }
  const part = (v: unknown, where: string): Record<string, unknown> | undefined => {
    if (v === undefined) return undefined
    const o = obj(v)
    if (!o) out.push({ where, code: 'shape' })
    return o ?? undefined
  }
  const stripes = (v: unknown, where: string): StripeBand[] | undefined => {
    if (v === undefined) return undefined
    if (!Array.isArray(v)) { out.push({ where, code: 'shape' }); return undefined }
    if (v.length > STRIPE_LIMITS.count) out.push({ where, code: 'tooMany', got: String(v.length) })
    const bands: StripeBand[] = []
    v.slice(0, STRIPE_LIMITS.count).forEach((b, i) => {
      const o = obj(b), c = o ? colour(o['colour'], `${where}[${i + 1}].colour`) : undefined, w = o?.['width']
      if (!o) { out.push({ where: `${where}[${i + 1}]`, code: 'shape' }); return }
      if (typeof w !== 'number' || !(w > 0) || w > STRIPE_LIMITS.width) { out.push({ where: `${where}[${i + 1}].width`, code: 'number', got: show(w) }); return }
      if (c) bands.push({ colour: c, width: w })
    })
    return bands
  }
  const known = new Set(['base', 'hem', 'hemShape', 'pattern', 'sleeve', 'shoulders', 'collar', 'socks', 'numbers', 'name', 'pants', 'helmet', 'cuffs', 'gloves', 'patch', 'patchImage', 'sheet'])
  for (const k of Object.keys(r)) if (!known.has(k)) out.push({ where: `${at}.${k.slice(0, 30)}`, code: 'unknown' })

  const k: KitPatch = {}
  for (const key of ['base', 'pants', 'helmet', 'cuffs', 'gloves'] as const) { const c = colour(r[key], `${at}.${key}`); if (c) k[key] = c }
  for (const key of ['hem', 'sleeve'] as const) { const b = stripes(r[key], `${at}.${key}`); if (b) k[key] = b }
  const hem = choice(r['hemShape'], HEM_SHAPES, `${at}.hemShape`)
  if (hem) k.hemShape = hem
  // (null takes the club's own pattern off)
  const p = r['pattern'] === null ? undefined : part(r['pattern'], `${at}.pattern`)
  if (p) {
    const style = choice(p['style'] ?? '', PATTERNS, `${at}.pattern.style`), c = colour(p['colour'] ?? 'secondary', `${at}.pattern.colour`), trim = colour(p['trim'], `${at}.pattern.trim`)
    if (style && c) k.pattern = { style, colour: c, ...(trim ? { trim } : {}) }
  } else if (r['pattern'] === null) k.pattern = null
  const sh = part(r['shoulders'], `${at}.shoulders`)
  if (sh) {
    const style = choice(sh['style'] ?? 'none', SHOULDER_STYLES, `${at}.shoulders.style`), c = colour(sh['colour'], `${at}.shoulders.colour`)
    if (style) k.shoulders = { style, ...(c ? { colour: c } : {}) }
  }
  const co = part(r['collar'], `${at}.collar`)
  if (co) {
    const style = choice(co['style'] ?? 'crew', COLLAR_STYLES, `${at}.collar.style`), c = colour(co['colour'] ?? 'secondary', `${at}.collar.colour`)
    if (style && c) k.collar = { style, colour: c }
  }
  const so = part(r['socks'], `${at}.socks`)
  if (so) {
    const c = colour(so['base'] ?? 'base', `${at}.socks.base`), b = stripes(so['stripes'] ?? [], `${at}.socks.stripes`)
    if (c && b) k.socks = { base: c, stripes: b }
  }
  const letters = (key: 'numbers' | 'name'): { font?: NumberFont; fill?: KitColour; outline?: KitColour } | undefined => {
    const o = part(r[key], `${at}.${key}`)
    if (!o) return undefined
    const font = choice(o['font'], NUMBER_FONT_KEYS, `${at}.${key}.font`), fill = colour(o['fill'], `${at}.${key}.fill`), outline = colour(o['outline'], `${at}.${key}.outline`)
    return { ...(font ? { font } : {}), ...(fill ? { fill } : {}), ...(outline ? { outline } : {}) }
  }
  const nu = letters('numbers')
  if (nu?.fill) k.numbers = { font: nu.font ?? 'block', fill: nu.fill, ...(nu.outline ? { outline: nu.outline } : {}) }
  else if (nu) out.push({ where: `${at}.numbers.fill`, code: 'colour', got: '' })
  const na = letters('name')
  if (na && Object.keys(na).length) k.name = na
  const pa = choice(r['patch'], ['crest', 'none'] as const, `${at}.patch`)
  if (pa) k.patch = pa
  for (const key of ['patchImage', 'sheet'] as const) {
    if (r[key] === undefined) continue
    if (isPicturePath(r[key])) k[key] = r[key]
    else out.push({ where: `${at}.${key}`, code: 'path', got: show(r[key]) })
  }
  return k
}

/** One club's `uniforms` block. Nothing usable in it: no `set`. */
export function readUniformSet(raw: unknown): { set?: UniformSet; problems: UniformProblem[] } {
  const problems: UniformProblem[] = [], r = obj(raw)
  if (!r) return { problems: [{ where: 'uniforms', code: 'shape' }] }
  const set: UniformSet = {}
  for (const k of Object.keys(r)) if (k !== 'thirdNights' && !(UNIFORM_KEYS as readonly string[]).includes(k)) problems.push({ where: k.slice(0, 30), code: 'unknown' })
  for (const key of UNIFORM_KEYS) if (r[key] !== undefined) { const k = readKit(r[key], key, problems); if (k && Object.keys(k).length) set[key] = k }
  if (r['thirdNights'] !== undefined) {
    if ((THIRD_NIGHTS as readonly unknown[]).includes(r['thirdNights'])) set.thirdNights = r['thirdNights'] as ThirdNights
    else problems.push({ where: 'thirdNights', code: 'choice', got: show(r['thirdNights']) })
  }
  return { ...(Object.keys(set).length ? { set } : {}), problems }
}

/** The pictures a set asks for: [sweater, which, file]. */
export function picturesOf(set: UniformSet): Array<{ key: UniformKey; kind: 'sheet' | 'patchImage'; file: string }> {
  return UNIFORM_KEYS.flatMap((key) => (['sheet', 'patchImage'] as const).flatMap((kind) => { const file = set[key]?.[kind]; return file ? [{ key, kind, file }] : [] }))
}

/**
 * A made sweater over the club's own: every part it names is taken whole, the rest stays. `pictureId` turns a file name into
 * the id the painters know it by, or null when the picture is broken or missing (then it is not worn).
 */
export function overKit(own: KitSpec, made: KitPatch | undefined, pictureId: (file: string) => string | null = () => null): KitSpec {
  if (!made) return own
  const { patchImage, sheet, pattern, ...rest } = made
  const k: KitSpec = { ...own, ...rest, ...(rest.helmet ? { helmetOwn: true as const } : {}) }
  if (pattern) k.pattern = pattern
  else if (pattern === null) delete k.pattern
  const patch = patchImage ? pictureId(patchImage) : null, painted = sheet ? pictureId(sheet) : null
  if (patch) k.patch = `image:${patch}`
  if (painted) k.sheet = painted
  return k
}

/** What a club without sweaters of its own (an imported league's) starts from: today's plain look, as a spec. */
export function plainKits(): { home: KitSpec; away: KitSpec; alternate: KitSpec } {
  const bands = (a: KitColour, b: KitColour): StripeBand[] => [{ colour: a, width: 3 }, { colour: b, width: 6 }, { colour: a, width: 3 }]
  const make = (base: KitColour, a: KitColour, b: KitColour, num: KitColour): KitSpec => ({
    base, hem: bands(a, b), sleeve: bands(a, b), shoulders: { style: 'none' }, collar: { style: 'crew', colour: b },
    socks: { base, stripes: bands(a, b) }, numbers: { font: 'block', fill: num, outline: a }, pants: 'primary', helmet: 'primary',
  })
  return { home: make('primary', 'white', 'secondary', 'white'), away: make('white', 'secondary', 'primary', 'primary'), alternate: make('secondary', 'white', 'primary', 'primary') }
}
