/**
 * Hands out the built-in portraits (domain/facePool.ts): who in a career has a face from the pool, who goes first when it runs low, and when a retired man's face goes back in. The career calls it with everyone it knows; the only thing it changes is `faceId`, `skinTone` and a staff man's `born`.
 */
import type { Player } from '@domain'
import { faceHash, FreeFaces, isPoolFace, type PoolFace } from '@domain/facePool'
import { resolveSkinTone, isSkinTone } from '@domain/skinTone'
import type { StaffMember } from '@engine/league/staff'

/** Seasons a retired man keeps his face before it can be someone else's; the second number is for a pool that has run dry. */
export const FACE_REST = [8, 3] as const
/** Undrafted juniors wait while less than this share of the pool is free, so the men the GM meets come first. */
const JUNIOR_RESERVE = 0.25

/** Made up by the game, or from a fictional league saved in the roster editor. Anyone else in a mod is a real man: he keeps his own photo, or none. */
export function isMadeUp(p: Player): boolean {
  return p.externalId === undefined || /^(gen|fic)-/.test(p.externalId)
}

/** A staff man the game made up. In a real-roster career the database's own staff are real people. */
export function isMadeUpStaff(m: StaffMember, realWorld: boolean): boolean {
  return !realWorld || /^(coach|agm|analyst)-/.test(m.id) || /-20\d\d$/.test(m.id)
}

const STAFF_AGE: Record<StaffMember['role'], [number, number]> = {
  headCoach: [46, 64], assistantCoach: [38, 58], assistantGM: [38, 57], scout: [40, 66], physio: [30, 58], owner: [56, 76], dataAnalyst: [27, 42],
}

/** The year he was born: a former player's own, else a likely one for the job, the same every time. */
function bornOf(m: StaffMember, year: number, former: { age: number } | undefined): number {
  if (former) return year - former.age
  const [lo, hi] = STAFF_AGE[m.role]
  return year - (lo + (faceHash(`born:${m.id}`) % (hi - lo + 1)))
}

export interface FaceRound {
  pool: readonly PoolFace[]
  year: number
  players: ReadonlyMap<string, Player>
  /** Everyone with a staff job or looking for one; the same man may appear twice. */
  staff: readonly StaffMember[]
  realWorld: boolean
  /** Lower goes first. */
  rank: (p: Player) => number
  staffRank: (m: StaffMember) => number
  ageOf: (p: Player) => number
  /** Hall, retired number, a card, a long career: his face is his for good. */
  remembered: (p: Player) => boolean
  /** faceId -> the last season a staff man wore it; old mail still shows him, so it rests like a retired player's. Updated here. */
  staffFaces: Record<string, number>
}

/** One round. Returns how many men got a face. The same career always hands out the same faces. */
export function settleFaces(r: FaceRound): number {
  const taken = new Set<string>()
  const wanting: Player[] = []
  const resting: Player[] = []
  for (const p of r.players.values()) {
    if (p.faceId !== undefined) {
      if (!isPoolFace(p.faceId)) continue
      taken.add(p.faceId)
      if (p.retiredYear !== undefined && r.year - p.retiredYear >= FACE_REST[1]) resting.push(p)
    } else if (p.retiredYear === undefined && isMadeUp(p)) wanting.push(p)
  }

  const staffById = new Map<string, StaffMember[]>()
  for (const m of r.staff) {
    const same = staffById.get(m.id)
    if (same) { if (!same.includes(m)) same.push(m) } else staffById.set(m.id, [m])
  }
  const wantingStaff: StaffMember[][] = []
  for (const same of staffById.values()) {
    const first = same[0]!
    const former = first.formerPlayerId !== undefined ? r.players.get(first.formerPlayerId) : undefined
    const born = same.find((m) => m.born !== undefined)?.born ?? bornOf(first, r.year, former && { age: r.ageOf(former) })
    const faceId = same.find((m) => m.faceId !== undefined)?.faceId ?? former?.faceId
    for (const m of same) {
      m.born = born
      if (faceId !== undefined) m.faceId = faceId
    }
    if (faceId === undefined) {
      if (former ? isMadeUp(former) : isMadeUpStaff(first, r.realWorld)) wantingStaff.push(same)
    } else if (isPoolFace(faceId)) {
      taken.add(faceId)
      r.staffFaces[faceId] = r.year
    }
  }
  for (const [faceId, last] of Object.entries(r.staffFaces)) {
    if (r.year - last >= FACE_REST[0]) delete r.staffFaces[faceId]
    else taken.add(faceId)
  }
  if (!wanting.length && !wantingStaff.length) return 0

  const free = new FreeFaces(r.pool, taken)
  const known = new Map(r.pool.map((f) => [f.id, f]))
  // Faces of men long gone go back in, the longest gone first, and only as many as today's newcomers need.
  if (free.left < wanting.length + wantingStaff.length && resting.length) {
    const working = new Set(Object.keys(r.staffFaces))
    resting.sort((a, b) => a.retiredYear! - b.retiredYear! || (a.id < b.id ? -1 : 1))
    for (const rest of FACE_REST) {
      for (const p of resting) {
        if (free.left >= wanting.length + wantingStaff.length) break
        const face = p.faceId !== undefined ? known.get(p.faceId) : undefined
        if (!face || r.year - p.retiredYear! < rest || working.has(face.id) || r.remembered(p)) continue
        delete p.faceId
        free.add(face)
      }
    }
  }
  if (!free.left) return 0

  let given = 0
  const reserve = Math.floor(r.pool.length * JUNIOR_RESERVE)
  type Want = { rank: number; key: string; player?: Player; staff?: StaffMember[] }
  const line: Want[] = [
    ...wanting.map((p): Want => ({ rank: r.rank(p), key: p.id as string, player: p })),
    ...wantingStaff.map((s): Want => ({ rank: r.staffRank(s[0]!), key: s[0]!.id, staff: s })),
  ].sort((a, b) => a.rank - b.rank || (a.key < b.key ? -1 : 1))
  for (const w of line) {
    if (!free.left) break
    if (w.player) {
      const p = w.player
      if (w.rank >= JUNIOR_RANK && free.left <= reserve) continue
      const own = isSkinTone(p.skinTone)
      const face = free.pick({ key: w.key, tone: own ? p.skinTone! : resolveSkinTone(w.key), toneFixed: own, age: r.ageOf(p), nation: p.nationality })
      if (!face) continue
      p.faceId = face.id
      // without this the 3D player would fall back to the neutral tone a face photo implies (domain/skinTone.ts)
      if (!own) p.skinTone = face.tone
    } else {
      const same = w.staff!
      const face = free.pick({ key: w.key, tone: resolveSkinTone(w.key), age: r.year - same[0]!.born! })
      if (!face) continue
      for (const m of same) m.faceId = face.id
      r.staffFaces[face.id] = r.year
    }
    given++
  }
  return given
}

/** `rank` at or past this is an undrafted junior: see JUNIOR_RESERVE. */
export const JUNIOR_RANK = 1_000_000
