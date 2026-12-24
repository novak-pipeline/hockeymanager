/**
 * The built-in face pool: which generated portrait a fictional man gets, and which of its age stages he shows. Pure; no dice (a pick is a hash of the man's id), so faces never move a simulation.
 *
 * docs/FACES-AND-CRESTS.md, section 1.5. An identity (`dhm-0423`) is one fictional man drawn at several ages. One
 * living man holds an identity at a time, so no club, match or trade can show the same face twice; when the pool has
 * no face left that fits, the man simply has none and the screens draw what they drew before.
 */
import { isSkinTone } from './skinTone'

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
}

const POOL_ID = /^dhm-\d{4,5}$/
/** An identity of the built-in pool (as against a photo from a mod). */
export function isPoolFace(faceId: string | undefined): faceId is string {
  return faceId !== undefined && POOL_ID.test(faceId)
}

/** faces.json -> the identities in it, in id order. Broken entries are dropped; anything else gives an empty pool. */
export function readFacePool(raw: unknown): PoolFace[] {
  const faces = (raw as { faces?: unknown } | null)?.faces
  if (!faces || typeof faces !== 'object' || Array.isArray(faces)) return []
  const out: PoolFace[] = []
  for (const [id, v] of Object.entries(faces)) {
    if (!isPoolFace(id) || !v || typeof v !== 'object') continue
    const { tone, hair, stages } = v as Record<string, unknown>
    if (!isSkinTone(tone) || !Array.isArray(stages)) continue
    const ages = [...new Set(stages.filter((s): s is number => Number.isInteger(s) && s >= 18 && s <= 90))].sort((a, b) => a - b)
    if (!ages.length) continue
    out.push({ id, tone, stages: ages, ...(typeof hair === 'string' && HAIR.has(hair) ? { hair: hair as FaceHair } : {}) })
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

export function faceHash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

/** Countries whose men are more often fair-haired. A nudge to the hair, nothing more: we never store or guess anyone's origin. */
const FAIR_NATIONS = new Set(['Sweden', 'Finland', 'Norway', 'Denmark', 'Latvia', 'Estonia', 'Lithuania', 'Iceland'])

export interface FaceWant {
  /** The man's own id: the same man always reaches for the same face. */
  key: string
  tone: number
  /** His tone is part of his record: only that tone will do. */
  toneFixed?: boolean
  age: number
  nation?: string | undefined
}

/** The faces nobody holds, ready to be picked from. */
export class FreeFaces {
  private readonly byTone = new Map<number, PoolFace[]>()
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

  /** The face for this man, taken off the list; undefined when nothing fits. */
  pick(want: FaceWant): PoolFace | undefined {
    // a neighbouring tone will do when his own has run out, but never across from the light half to the dark one
    const near = want.toneFixed ? [] : [want.tone - 1, want.tone + 1].filter((t) => t >= 0 && (t < 4) === (want.tone < 4))
    for (const tone of [want.tone, ...near]) {
      const list = this.byTone.get(tone)
      if (!list?.length) continue
      const fits = list.filter((f) => fitsAge(f, want.age))
      if (!fits.length) continue
      const h = faceHash(want.key)
      const fair = want.nation !== undefined && FAIR_NATIONS.has(want.nation) && h % 100 < 60 ? fits.filter((f) => f.hair === 'fair') : []
      const from = fair.length ? fair : fits
      const face = from[(h >>> 7) % from.length]!
      list.splice(list.indexOf(face), 1)
      this.left--
      return face
    }
    return undefined
  }
}
