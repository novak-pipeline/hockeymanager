/**
 * The built-in face pool: which generated portrait a fictional man gets, and which of its age stages he shows. Pure; no dice (a pick is a hash of the man's id), so faces never move a simulation.
 *
 * docs/FACES-AND-CRESTS.md, section 1.5. An identity (`dhm-0423`) is one fictional man drawn at several ages. While the
 * pool lasts one living man holds an identity at a time. When it has no face left that fits, a man shares one with somebody
 * he is unlikely ever to meet (career/faceDesk.ts): he is written `dhm-0423a`, then `b`, `c`, and after `z` `aa`, `ab`, so each has his own club and
 * age, and every other one of them shows the picture mirrored. Nobody the game made up goes without.
 */
import { countryOf, familyOf, kindred, NAMED, neighbours } from './roots'
import { isSkinTone, toneMix } from './skinTone'

export const FACE_STAGES = [20, 28, 36, 55] as const
/** He takes on the next stage a little before he reaches it. */
const STAGE_LEAD = 2

export type FaceHair = 'fair' | 'red' | 'brown' | 'dark' | 'none'
const HAIR: ReadonlySet<string> = new Set<FaceHair>(['fair', 'red', 'brown', 'dark', 'none'])

export interface PoolFace {
  id: string
  /** The 3D player's swatch (domain/skinTone.ts), measured off the portrait. */
  tone: number
  hair?: FaceHair
  /** The ages he is drawn at, youngest first. */
  stages: number[]
  /**
   * The countries this invented man can come from, his own first, then his family's: he was cast that way (scripts/faces/cast.py) before he
   * was ever drawn. Nothing is read off a picture, and nothing of the kind is kept or guessed for a real man or a mod's photo.
   */
  from?: string[]
}

const POOL_ID = /^dhm-\d{4,5}[a-z]{0,2}$/
/** The built-in picture for a real man nobody has a photo of: a dark head in the shirt that takes his club's sweater (scripts/faces/nobody.py). */
export const NOBODY_FACE = 'nobody'

/** An identity of the built-in pool (as against a photo from a mod). */
export function isPoolFace(faceId: string | undefined): faceId is string {
  return faceId !== undefined && POOL_ID.test(faceId)
}

/** The identity a face is a picture of: `dhm-0423b` -> `dhm-0423`. A mod's photo is its own. */
export function faceBase(faceId: string): string {
  return isPoolFace(faceId) ? faceId.replace(/[a-z]+$/, '') : faceId
}

/** Whether this wearer shows the picture the other way round. */
export function faceMirrored(faceId: string): boolean {
  return isPoolFace(faceId) && /[acegikmoqsuwy]$/.test(faceId)
}

/** What the next man to share an identity is written as, given those who have it; undefined when all 702 names are gone. */
export function nextShare(base: string, held: ReadonlySet<string>): string | undefined {
  const letter = (i: number): string => String.fromCharCode(97 + i)
  for (let i = 0; i < 26 * 27; i++) { const id = base + (i < 26 ? letter(i) : letter(Math.floor(i / 26) - 1) + letter(i % 26)); if (!held.has(id)) return id }
  return undefined
}

/** faces.json -> the identities in it, in id order. Broken entries are dropped; anything else gives an empty pool. */
export function readFacePool(raw: unknown): PoolFace[] {
  const faces = (raw as { faces?: unknown } | null)?.faces
  if (!faces || typeof faces !== 'object' || Array.isArray(faces)) return []
  const out: PoolFace[] = []
  for (const [id, v] of Object.entries(faces)) {
    if (!isPoolFace(id) || faceBase(id) !== id || !v || typeof v !== 'object') continue
    const { tone, hair, stages, from } = v as Record<string, unknown>
    if (!isSkinTone(tone) || !Array.isArray(stages)) continue
    const ages = [...new Set(stages.filter((s): s is number => Number.isInteger(s) && s >= 18 && s <= 90))].sort((a, b) => a - b)
    if (!ages.length) continue
    const lands = Array.isArray(from) ? from.filter((c): c is string => typeof c === 'string' && c.length > 1 && c.length < 40).slice(0, 4) : []
    out.push({ id, tone, stages: ages, ...(lands.length ? { from: lands } : {}), ...(typeof hair === 'string' && HAIR.has(hair) ? { hair: hair as FaceHair } : {}) })
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : 1))
}

/** The stage a man of this age shows: the last one he has reached (with a short lead), or the youngest there is. */
export function faceStage(stages: readonly number[], age: number): number | undefined {
  let best: number | undefined
  let youngest: number | undefined
  for (const s of stages) {
    if (youngest === undefined || s < youngest) youngest = s
    if (s <= age + STAGE_LEAD && (best === undefined || s > best)) best = s
  }
  return best ?? youngest
}

/** Drawn for his age: the identity has the very stage a full set would show him at. */
function fitsAge(face: PoolFace, age: number): boolean {
  return face.stages.includes(faceStage(FACE_STAGES, age)!)
}

/** What the 3D view asks the pack for: the identity and the man's age. */
export function headKey(faceId: string, age: number): string {
  return `${faceBase(faceId)}@${faceStage(FACE_STAGES, age)}`
}

export function faceHash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

/** What `farFrom` says of a face that would look plainly out of place on him. */
export const OUT_OF_PLACE = 1000
/** Up to here the face is of his country, or of one close by. */
export const CLOSE_BY = 30
const KINDRED = 40
/** Anybody else: so far back that two men who never meet share a countryman's face first (measured 2026-12-28: no more look-alikes in the NHL for it). */
const ANYBODY = 200
/** Another tone than his own, when his own has none left: still better than another country. */
const TONE_STEP = 25

/**
 * How far this face is from a made-up man of that country and family: 0 a man like him, then his country, a second choice, a neighbour, a man
 * whose family is from there, anybody. A pack from before faces had a country is the same distance from everybody.
 */
export function farFrom(face: PoolFace, land: string | undefined, family?: string): number {
  const from = face.from
  if (!from || !land) return KINDRED
  const named = from.find((c) => NAMED.has(c)), home = countryOf(land)
  if (named && named !== family && named !== home) return OUT_OF_PLACE
  // (a tone nobody we make up there has: never by a shade)
  if (face.tone > 3 && !from.includes(home) && toneMix(home, family)[face.tone] === 0) return OUT_OF_PLACE
  if (from[0] === home) return !family || from.includes(family) ? 0 : family === named || NAMED.has(family) ? 20 : 8
  // (a surname that says it, and none of his country: better no portrait of another family than a wrong one)
  if (family && from.includes(family)) return 20
  if (from.includes(home)) return 20
  if (neighbours(from[0]!, home)) return CLOSE_BY
  const kin = kindred(from.at(-1)!, home)
  return kin === 'close' ? KINDRED : kin === 'likely' ? ANYBODY : ANYBODY + 25
}

/** A face plainly from the wrong part of the world for this man. */
export function outOfPlace(face: PoolFace, man: { nationality?: string; name?: string; birthplace?: string }): boolean {
  if (!face.from || !man.nationality || face.from.includes(countryOf(man.nationality))) return false
  return farFrom(face, man.nationality, familyOf(man)) >= OUT_OF_PLACE
}

/** Countries whose men are more often fair-haired: only for a pack that does not say where its men are from. */
const FAIR_NATIONS = new Set(['Sweden', 'Finland', 'Norway', 'Denmark', 'Latvia', 'Estonia', 'Lithuania', 'Iceland'])

export interface FaceWant {
  /** The man's own id: the same man always reaches for the same face. */
  key: string
  tone: number
  /** His tone is part of his record: only that tone will do. */
  toneFixed?: boolean
  age: number
  nation?: string | undefined
  /** What his surname says (domain/roots.ts). */
  family?: string | undefined
}

/** The faces nobody holds, ready to be picked from. */
export class FreeFaces {
  private readonly byTone = new Map<number, PoolFace[]>()
  /** `farFrom` for men of one country and family, worked out once for all of them. */
  private readonly far = new Map<string, Map<PoolFace, number>>()
  left = 0

  constructor(pool: readonly PoolFace[], taken: ReadonlySet<string>) {
    for (const f of pool) if (!taken.has(f.id)) this.add(f)
  }

  add(face: PoolFace): void {
    const list = this.byTone.get(face.tone)
    if (list) list.push(face)
    else this.byTone.set(face.tone, [face])
    this.left++
  }

  /** Takes this very face off the list. */
  take(face: PoolFace): void {
    const list = this.byTone.get(face.tone), i = list?.indexOf(face) ?? -1
    if (i < 0) return
    list!.splice(i, 1)
    this.left--
  }

  /** The face for this man, taken off the list; undefined when nothing fits, or only a face of men from elsewhere: he shares one of his own country then. */
  pick(want: FaceWant): PoolFace | undefined {
    // a neighbouring tone will do when his own has run out, but never across from the light half to the dark one
    const near = want.toneFixed ? [] : [want.tone - 1, want.tone + 1].filter((t) => t >= 0 && (t < 4) === (want.tone < 4))
    const roots = `${want.nation ?? ''}|${want.family ?? ''}`
    let known = this.far.get(roots)
    if (!known) this.far.set(roots, known = new Map())
    let best = OUT_OF_PLACE, fits: PoolFace[] = []
    for (const tone of [want.tone, ...near]) {
      const step = tone === want.tone ? 0 : TONE_STEP
      for (const f of this.byTone.get(tone) ?? []) {
        let far = known.get(f)
        if (far === undefined) known.set(f, far = farFrom(f, want.nation, want.family))
        if (far + step > best || far >= OUT_OF_PLACE || far >= ANYBODY || !fitsAge(f, want.age)) continue
        if (far + step < best) { best = far + step; fits = [] }
        fits.push(f)
      }
    }
    if (!fits.length) return undefined
    const h = faceHash(want.key)
    const fair = want.nation !== undefined && FAIR_NATIONS.has(want.nation) && h % 100 < 60 ? fits.filter((f) => !f.from && f.hair === 'fair') : []
    const from = fair.length ? fair : fits
    const face = from[(h >>> 7) % from.length]!
    this.take(face)
    return face
  }
}
