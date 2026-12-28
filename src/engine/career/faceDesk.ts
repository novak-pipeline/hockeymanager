/**
 * Hands out the built-in portraits (domain/facePool.ts): who in a career has a face from the pool, who goes first when it runs low, when a retired man's face goes back in, and who shares one when there is none left: nobody made up is ever without. The career calls it with everyone it knows; the only thing it changes is `faceId`, `skinTone` and a staff man's `born`.
 */
import type { Player } from '@domain'
import { FACE_STAGES, faceBase, faceHash, faceStage, FreeFaces, isPoolFace, nextShare, type PoolFace } from '@domain/facePool'
import { resolveSkinTone, isSkinTone } from '@domain/skinTone'
import type { StaffMember } from '@engine/league/staff'

/** Seasons a retired man keeps his face before it can be someone else's; the others are for a pool that has run dry. */
export const FACE_REST = [8, 3, 1] as const
/** While less than this share of the pool is free, undrafted juniors nobody expects much of share a face, and the free ones wait for men the GM will meet. */
const JUNIOR_RESERVE = 0.1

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

/** Where a man is, for who may share a face with whom. */
export interface FacePlace {
  club?: string
  /** 'nhl', 'farm', 'world' (other leagues), 'free' (no club) or 'gone' (retired). */
  level: 'nhl' | 'farm' | 'world' | 'free' | 'gone'
  /** The year of his draft, drafted or not: two of one class would hang side by side on the board. */
  draft?: number
  /** 0 to 1: how likely he plays in the NHL in the years ahead. He keeps his face, so two who may both get there should not share one today. */
  reach?: number
  /** The GM's own club or its farm team. */
  mine?: boolean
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
  placeOf: (p: Player) => FacePlace
  staffPlaceOf: (m: StaffMember) => FacePlace
  /** Hall, retired number, a card, a long career: his face is his for good. */
  remembered: (p: Player) => boolean
  /** faceId -> the last season a staff man wore it; old mail still shows him, so it rests like a retired player's. Updated here. */
  staffFaces: Record<string, number>
}

/** One round. Returns how many men got a face. The same career always hands out the same faces. */
export function settleFaces(r: FaceRound): number {
  const taken = new Set<string>()
  /** Identity -> everyone who has it (with where they are, for who may share it). */
  const holders = new Map<string, Array<{ faceId: string; at: FacePlace }>>()
  const hold = (faceId: string, at: FacePlace): void => {
    const base = faceBase(faceId), have = holders.get(base)
    taken.add(base)
    if (have) have.push({ faceId, at }); else holders.set(base, [{ faceId, at }])
  }
  const wanting: Player[] = []
  const resting: Player[] = []
  for (const p of r.players.values()) {
    if (p.faceId !== undefined) {
      if (!isPoolFace(p.faceId)) continue
      hold(p.faceId, r.placeOf(p))
      if (p.retiredYear !== undefined && r.year - p.retiredYear >= FACE_REST.at(-1)!) resting.push(p)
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
      hold(faceId, r.staffPlaceOf(first))
      r.staffFaces[faceId] = r.year
    }
  }
  for (const [faceId, last] of Object.entries(r.staffFaces)) {
    if (r.year - last >= FACE_REST[0]) delete r.staffFaces[faceId]
    else taken.add(faceBase(faceId))
  }
  if (!r.pool.length || (!wanting.length && !wantingStaff.length)) return 0

  const free = new FreeFaces(r.pool, taken)
  const known = new Map(r.pool.map((f) => [f.id, f]))
  // Faces of men long gone go back in, the longest gone first, and only as many as today's newcomers need.
  if (free.left < wanting.length + wantingStaff.length && resting.length) {
    const working = new Set(Object.keys(r.staffFaces))
    resting.sort((a, b) => a.retiredYear! - b.retiredYear! || (a.id < b.id ? -1 : 1))
    for (const rest of FACE_REST) {
      for (const p of resting) {
        if (free.left >= wanting.length + wantingStaff.length) break
        const mine = p.faceId, face = mine !== undefined ? known.get(faceBase(mine)) : undefined
        if (!face || r.year - p.retiredYear! < rest || working.has(mine!) || r.remembered(p)) continue
        delete p.faceId
        const left = holders.get(face.id)!.filter((h) => h.faceId !== mine)
        // (somebody else may still have it)
        if (left.length) holders.set(face.id, left)
        else { holders.delete(face.id); if (![...working].some((w) => faceBase(w) === face.id)) free.add(face) }
      }
    }
  }
  /** A face nobody has is worth keeping for a man who fits it better, but not at the price of a poor match. */
  const UNUSED = 20
  // No free face fits: one of somebody far away. The rules give way one after another, the last of them never two at one club.
  const byTone = new Map<number, PoolFace[]>()
  for (const f of r.pool) { const l = byTone.get(f.tone); if (l) l.push(f); else byTone.set(f.tone, [f]) }
  const share = (key: string, tone: number, age: number, at: FacePlace): { id: string; face: PoolFace } => {
    const h = faceHash(`share:${key}`), stage = faceStage(FACE_STAGES, age)!, tones = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7].map((d) => tone + d)
    let best: { id: string; face: PoolFace; cost: number } | undefined
    for (const [away, t] of tones.entries()) {
      // (a man of another tone altogether is worse than any other rule given up)
      if (best && best.cost < away * 60) break
      const list = byTone.get(t) ?? []
      for (let i = 0; i < list.length; i++) {
        const face = list[(h + i) % list.length]!, have = holders.get(face.id) ?? []
        let cost = away * 60 + (face.stages.includes(stage) ? 0 : 50) + have.length * 4 + (have.length ? 0 : UNUSED)
        for (const { at: o } of have) {
          if (o.club !== undefined && o.club === at.club) cost += 2000
          if (o.mine || at.mine) cost += 400
          if (o.level === 'nhl' && at.level === 'nhl') cost += 110
          else cost += (o.level === at.level ? 3 : 0) + 110 * (o.reach ?? 0) * (at.reach ?? 0)
          if (o.level === 'nhl') cost += 2
          if (o.draft !== undefined && o.draft === at.draft) cost += 80
        }
        if (best && cost >= best.cost) continue
        const id = have.length || taken.has(face.id) ? nextShare(face.id, new Set([...have.map((q) => q.faceId), ...Object.keys(r.staffFaces)])) : face.id
        if (id !== undefined) best = { id, face, cost }
        if (cost <= away * 60 + 4) break
      }
    }
    // (one that nobody has, though not of his tone or age: it is his now)
    if (best?.id === best?.face.id && best) free.take(best.face)
    // (twenty-seven men to every face of the pool: only a pool of a handful gets here)
    return best ?? { id: r.pool[h % r.pool.length]!.id, face: r.pool[h % r.pool.length]! }
  }

  let given = 0
  const reserve = Math.floor(r.pool.length * JUNIOR_RESERVE)
  type Want = { rank: number; key: string; player?: Player; staff?: StaffMember[] }
  const line: Want[] = [
    ...wanting.map((p): Want => ({ rank: r.rank(p), key: p.id as string, player: p })),
    ...wantingStaff.map((s): Want => ({ rank: r.staffRank(s[0]!), key: s[0]!.id, staff: s })),
  ].sort((a, b) => a.rank - b.rank || (a.key < b.key ? -1 : 1))
  for (const w of line) {
    if (w.player) {
      const p = w.player
      const own = isSkinTone(p.skinTone), tone = own ? p.skinTone! : resolveSkinTone(w.key), age = r.ageOf(p), at = r.placeOf(p)
      const alone = w.rank >= JUNIOR_RANK && free.left <= reserve ? undefined : free.pick({ key: w.key, tone, toneFixed: own, age, nation: p.nationality })
      const { id, face } = alone ? { id: alone.id, face: alone } : share(w.key, tone, age, at)
      p.faceId = id
      hold(id, at)
      // without this the 3D player would fall back to the neutral tone a face photo implies (domain/skinTone.ts)
      if (!own) p.skinTone = face.tone
    } else {
      const same = w.staff!
      const tone = resolveSkinTone(w.key), age = r.year - same[0]!.born!, at = r.staffPlaceOf(same[0]!)
      const id = free.pick({ key: w.key, tone, age })?.id ?? share(w.key, tone, age, at).id
      for (const m of same) m.faceId = id
      hold(id, at)
      r.staffFaces[id] = r.year
    }
    given++
  }
  return given
}

/** `rank` at or past this is an undrafted junior not expected to be drafted soon: see JUNIOR_RESERVE. */
export const JUNIOR_RANK = 1_000_000
