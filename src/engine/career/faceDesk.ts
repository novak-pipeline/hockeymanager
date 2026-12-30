/**
 * Hands out the built-in portraits (domain/facePool.ts): who in a career has a face from the pool, who goes first when it runs low, when a retired man's face goes back in, and who shares one when there is none left: nobody made up is ever without. The career calls it with everyone it knows; the only thing it changes is `faceId`, `skinTone` and a staff man's `born`.
 */
import type { Player } from '@domain'
import { CLOSE_BY, FACE_STAGES, faceBase, faceHash, faceStage, farFrom, FreeFaces, isPoolFace, nextShare, OUT_OF_PLACE, outOfPlace, type PoolFace } from '@domain/facePool'
import { familyOf, homeByName } from '@domain/roots'
import { resolveSkinTone, isSkinTone } from '@domain/skinTone'
import type { StaffMember } from '@engine/league/staff'

/** Seasons a retired man keeps his face before it can be someone else's; the others are for a pool that has run dry. */
export const FACE_REST = [8, 3, 1] as const
/** While less than this share of the pool is free, undrafted juniors nobody expects much of share a face, and the free ones wait for men the GM will meet. */
const JUNIOR_RESERVE = 0.1

/** How many faces are looked at for a man who may never matter. */
const FAR_LOOK = 40

/** Made up by the game, or from a fictional league saved in the roster editor. Anyone else in a mod is a real man: he keeps his own photo, or none. */
export function isMadeUp(p: Player): boolean {
  return p.externalId === undefined || /^(gen|fic)-/.test(p.externalId)
}

/** A staff man the game made up. In a real-roster career the database's own staff are real people. */
export function isMadeUpStaff(m: StaffMember, realWorld: boolean): boolean {
  return !realWorld || /^(coach|agm|analyst|gmface|agentface)-/.test(m.id) || /-20\d\d$/.test(m.id)
}

const STAFF_AGE: Record<StaffMember['role'], [number, number]> = {
  headCoach: [46, 64], assistantCoach: [38, 58], assistantGM: [38, 57], scout: [40, 66], physio: [30, 58], owner: [56, 76], dataAnalyst: [27, 42],
}

/**
 * A rival GM or a player's agent, as the portrait round sees a man on a staff: what it writes on him goes straight to where he
 * is kept. A new man in the chair is a new man here (`key`).
 */
export function deskMan(key: string, name: string, kept: { faceId?: string; born?: number }, formerPlayerId?: string): StaffMember {
  return {
    id: key, name, role: 'assistantGM', ...(formerPlayerId !== undefined ? { formerPlayerId } : {}),
    get faceId() { return kept.faceId }, set faceId(v) { if (v !== undefined) kept.faceId = v },
    get born() { return kept.born }, set born(v) { if (v !== undefined) kept.born = v },
  } as StaffMember
}

/** The year he was born: a former player's own, else a likely one for the job, the same every time. */
function bornOf(m: StaffMember, year: number, former: { age: number } | undefined): number {
  if (former) return year - former.age
  const [lo, hi] = STAFF_AGE[m.role]
  return year - (lo + (faceHash(`born:${m.id}`) % (hi - lo + 1)))
}

/** Where his portrait should be from. Staff have no flag, and nor have the few men a mod's farm club is filled up with: they are North Americans, whatever their surname. */
function rootsOf(key: string, man: { nationality?: string; name: string; birthplace?: string }): { nation: string; family: string | undefined } {
  return { nation: man.nationality ?? (faceHash(`home:${key}`) % 5 < 3 ? 'Canada' : 'United States'), family: familyOf(man) }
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
  /** In the NHL, or a prospect likely to be: nobody else who matters has his face. */
  matters?: boolean
  staff?: boolean
  /** The GM's own club or its farm team. */
  mine?: boolean
}

/** A great the game made up with the league's past: he has a line in the books and no player record. */
export interface PastGreat {
  /** His name in lower case: the season's book, the career's book and the awards each know him under another id. */
  key: string
  name: string
}

/** Ids of the invented past (seedRecordsHistory in story/records.ts). An imported book's ids carry a name: those are real men. */
export function isInventedPast(id: string): boolean {
  return /^(legend-\d+|(hist|ss)-\d{4}-(p|g|a|w|mvp))$/.test(id)
}

/**
 * A real man of the past has no record in the database, so his photo goes by his name: `legend_al_moss` in the mod's faces.json
 * (docs/FACES-AND-CRESTS.md). Where the pack has none, the page shows what it shows for any man without a photo.
 */
export function legendFaceId(name: string): string {
  return `legend_${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`
}

/** The age a great's portrait shows: his playing days, as on his card. */
export const GREAT_AGE = 28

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
  /** The GM has him, has seen him or has read about him: his face stays as it is. */
  pinned: (id: string) => boolean
  /** Everyone whose face was changed: once is all a man gets. Updated here. */
  moved: Set<string>
  /** Hall, retired number, a card, a long career: his face is his for good. */
  remembered: (p: Player) => boolean
  /** Hall, a number in the rafters, a club legend, a record: he gets a face even if he retired without one. */
  great?: (p: Player) => boolean
  /** The greats from before the career, and the faces they have for good (by key). Updated here. */
  past?: { men: readonly PastGreat[]; faces: Record<string, string> }
  /** faceId -> the last season a staff man wore it; old mail still shows him, so it rests like a retired player's. Updated here. */
  staffFaces: Record<string, number>
}

/** Two who may not look alike: men of one club, two who matter, two of one draft class (a junior far down the list aside). */
export function clash(a: FacePlace, b: FacePlace): boolean {
  if (a.level === 'gone' || b.level === 'gone') return false
  if (a.club !== undefined && a.club === b.club && a.level !== 'world') return true
  if (a.staff || b.staff) return false
  if (a.matters && b.matters) return true
  return a.draft !== undefined && a.draft === b.draft && (a.reach ?? 0) > 0.25 && (b.reach ?? 0) > 0.25
}

/** Whose face can no longer be changed: whoever meets him with the same one has to give way. */
const fixed = (r: FaceRound, h: Holder): boolean => (!h.player && !h.staff) || !!h.at.mine || r.moved.has(h.id) || r.pinned(h.id)

/** Never at a club again, but on a card next to today's stars: shares with none of them if it can be helped. After the NHL, before everyone else. */
const PAST: FacePlace = { level: 'gone', reach: 1 }
const PAST_RANK = 1500

interface Holder { faceId: string; at: FacePlace; id: string; player?: Player; staff?: StaffMember[] }

/**
 * Everyone on one face, added up, so what one more would cost is read off and not counted man by man: a career that meets a small pack
 * for the first time puts ten thousand men on 350 faces, thirty and more on each, and counting took half a minute (2026-12-28).
 */
class Crowd {
  readonly names = new Set<string>()
  n = 0
  private mine = 0
  private readonly levels: Record<FacePlace['level'], number> = { nhl: 0, farm: 0, world: 0, free: 0, gone: 0 }
  private reach = 0
  private nhlReach = 0
  private matters = 0
  private readonly clubs = new Map<string, FacePlace[]>()
  private readonly drafts = new Map<number, FacePlace[]>()
  /** How far those go whose face can no longer be changed. */
  private readonly settled: number[] = []
  private settledReach = 0

  constructor(r: FaceRound, list: readonly Holder[]) {
    for (const h of list) this.add(h, fixed(r, h))
  }

  add(h: Pick<Holder, 'faceId' | 'at'>, isFixed: boolean): void {
    const at = h.at, reach = at.reach ?? 0
    this.names.add(h.faceId)
    this.n++
    this.levels[at.level]++
    this.reach += reach
    if (at.mine) this.mine++
    if (at.level === 'nhl') this.nhlReach += reach
    if (counts(at) && at.matters) this.matters++
    if (at.club !== undefined) { const l = this.clubs.get(at.club); if (l) l.push(at); else this.clubs.set(at.club, [at]) }
    if (at.draft !== undefined) { const l = this.drafts.get(at.draft); if (l) l.push(at); else this.drafts.set(at.draft, [at]) }
    if (isFixed && reach > 0) { this.settled.push(reach); this.settledReach += reach }
  }

  /** What it costs to put one more man, who is at `at`, on this face; `enough` or more is not worked out to the end. */
  cost(at: FacePlace, enough: number): number {
    const reach = at.reach ?? 0, nhl = this.levels.nhl
    let cost = this.n * 4 + nhl * 2 + 400 * (at.mine ? this.n : this.mine)
    cost += at.level === 'nhl' ? 110 * (nhl + (this.reach - this.nhlReach) * reach) : 3 * this.levels[at.level] + 110 * this.reach * reach
    if (cost >= enough) return cost
    const club = at.club !== undefined ? this.clubs.get(at.club) : undefined
    if (club) cost += 2000 * club.length
    const draft = at.draft !== undefined ? this.drafts.get(at.draft) : undefined
    if (draft) cost += 80 * draft.length
    // `clash`, for those of other clubs
    if (counts(at)) {
      if (at.matters) cost += 300 * (this.matters - (club ? club.filter((o) => counts(o) && o.matters).length : 0))
      if (draft && reach > 0.25) for (const o of draft) if (counts(o) && (o.reach ?? 0) > 0.25 && !(o.matters && at.matters) && (at.club === undefined || o.club !== at.club)) cost += 300
    }
    for (const x of this.settled) if (x * reach > 0.05) cost += 60 * x * reach
    return cost
  }

  /** One of the GM's own is on it, or somebody `clash` keeps apart from a man at `at`. */
  shuts(at: FacePlace): boolean {
    if (this.mine) return true
    if (at.level === 'gone') return false
    if (at.club !== undefined && this.clubs.get(at.club)?.some((o) => clash(o, at))) return true
    if (at.staff) return false
    if (at.matters && this.matters) return true
    return at.draft !== undefined && (at.reach ?? 0) > 0.25 && !!this.drafts.get(at.draft)?.some((o) => clash(o, at))
  }

  /** What it costs to move a man who has met his double here. */
  moveCost(at: FacePlace): number {
    return this.n * 4 + (40 * this.reach + 160 * this.settledReach) * (at.reach ?? 0)
  }
}
const counts = (at: FacePlace): boolean => at.level !== 'gone' && !at.staff

/** Those of one face who have met somebody else on it: `clash` for every two of them, found without asking every two. */
function whoMet(list: readonly Holder[]): Holder[] {
  const clubs = new Map<string, number>(), drafts = new Map<number, number>()
  const club = (at: FacePlace): string | undefined => (at.level === 'gone' || at.level === 'world' ? undefined : at.club)
  const draft = (at: FacePlace): number | undefined => (counts(at) && (at.reach ?? 0) > 0.25 ? at.draft : undefined)
  let matters = 0
  for (const { at } of list) {
    const c = club(at), d = draft(at)
    if (c !== undefined) clubs.set(c, (clubs.get(c) ?? 0) + 1)
    if (d !== undefined) drafts.set(d, (drafts.get(d) ?? 0) + 1)
    if (counts(at) && at.matters) matters++
  }
  return list.filter(({ at }) => {
    const c = club(at), d = draft(at)
    return (c !== undefined && clubs.get(c)! > 1) || (d !== undefined && drafts.get(d)! > 1) || (matters > 1 && counts(at) && !!at.matters)
  })
}

/** One round, all of it. Returns how many men got a face. The same career always hands out the same faces. */
export function settleFaces(r: FaceRound): number {
  const round = facesInPieces(r)
  for (;;) { const at = round.next(); if (at.done) return at.value }
}

/**
 * The same round in small pieces: at every 'free' the caller may leave it for a while and do something else. Left for good, whoever
 * has his face keeps it and the next round does the rest.
 */
export function* facesInPieces(r: FaceRound): Generator<'free' | 'go on', number> {
  const taken = new Set<string>()
  /** Identity -> everyone who has it (with where they are, for who may share it). */
  const holders = new Map<string, Holder[]>()
  const hold = (faceId: string, at: FacePlace, who: Pick<Holder, 'id' | 'player' | 'staff'>): void => {
    const base = faceBase(faceId), have = holders.get(base)
    taken.add(base)
    if (have) have.push({ faceId, at, ...who }); else holders.set(base, [{ faceId, at, ...who }])
  }
  const known = new Map(r.pool.map((f) => [f.id, f]))
  const wanting: Player[] = []
  const resting: Player[] = []
  for (const p of r.players.values()) {
    if (p.faceId !== undefined) {
      if (!isPoolFace(p.faceId)) continue
      // A face from before faces had a country stays his, unless it is plainly from the wrong part of the world: then he gets another, once.
      const worn = known.get(faceBase(p.faceId))
      if (worn && p.retiredYear === undefined && !r.moved.has(p.id as string) && outOfPlace(worn, p) && isMadeUp(p) && !r.remembered(p)) {
        if (p.skinTone === worn.tone) delete p.skinTone
        delete p.faceId
        r.moved.add(p.id as string)
        wanting.push(p)
        continue
      }
      hold(p.faceId, r.placeOf(p), { id: p.id as string, player: p })
      if (p.retiredYear !== undefined && r.year - p.retiredYear >= FACE_REST.at(-1)!) resting.push(p)
    } else if (isMadeUp(p) && (p.retiredYear === undefined || r.great?.(p))) wanting.push(p)
  }

  const wantingPast: PastGreat[] = []
  for (const g of r.past?.men ?? []) if (r.past!.faces[g.key] === undefined) wantingPast.push(g)
  for (const [key, faceId] of Object.entries(r.past?.faces ?? {})) hold(faceId, PAST, { id: `past:${key}` })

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
      // (a former player keeps the face he played with)
      hold(faceId, r.staffPlaceOf(first), former ? { id: first.id } : { id: first.id, staff: same })
      r.staffFaces[faceId] = r.year
    }
  }
  for (const [faceId, last] of Object.entries(r.staffFaces)) {
    if (r.year - last >= FACE_REST[0]) delete r.staffFaces[faceId]
    else taken.add(faceBase(faceId))
  }
  if (!r.pool.length) return 0
  const crowds = new Map<string, Crowd>()
  const crowd = (id: string): Crowd => {
    let c = crowds.get(id)
    if (!c) crowds.set(id, c = new Crowd(r, holders.get(id) ?? []))
    return c
  }
  yield 'free'
  yield* partTwins(r, holders, taken, crowds, crowd)
  if (!wanting.length && !wantingStaff.length && !wantingPast.length) return 0

  const free = new FreeFaces(r.pool, taken)
  // Faces of men long gone go back in, the longest gone first, and only as many as today's newcomers need.
  const need = wanting.length + wantingStaff.length + wantingPast.length
  if (free.left < need && resting.length) {
    const working = new Set(Object.keys(r.staffFaces))
    resting.sort((a, b) => a.retiredYear! - b.retiredYear! || (a.id < b.id ? -1 : 1))
    for (const rest of FACE_REST) {
      for (const p of resting) {
        if (free.left >= need) break
        const mine = p.faceId, face = mine !== undefined ? known.get(faceBase(mine)) : undefined
        if (!face || r.year - p.retiredYear! < rest || working.has(mine!) || r.remembered(p)) continue
        delete p.faceId
        crowds.delete(face.id)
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
  // (old mail still shows a staff man under the very name he had)
  for (const id of Object.keys(r.staffFaces)) crowd(faceBase(id)).names.add(id)
  /** Men with a face of the pool, for how many are on one as a rule. */
  let on = 0
  for (const l of holders.values()) on += l.length
  const give = (faceId: string, at: FacePlace, who: Pick<Holder, 'id' | 'player' | 'staff'>): void => {
    const c = crowd(faceBase(faceId)), h: Holder = { faceId, at, ...who }
    c.add(h, fixed(r, h))
    on++
  }
  const share = (key: string, tone: number, age: number, at: FacePlace, nation: string, family: string | undefined): { id: string; face: PoolFace } => {
    const h = faceHash(`share:${key}`), stage = faceStage(FACE_STAGES, age)!, tones = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7].map((d) => tone + d)
    // (nine thousand men play far away: for them the first good one will do, with no more on it than there are on most)
    const quick = !at.matters && !at.mine, usual = quick ? 4 * (on / r.pool.length) : 0
    let best: { face: PoolFace; cost: number } | undefined
    // (his own country first, then those close by: `far`)
    for (const [far, byTone] of nearFirst(nation, family)) for (const [away, t] of tones.entries()) {
      // (a man of another tone altogether is worse than any other rule given up)
      const base = far + away * 60
      // (a face plainly not of his part of the world only when the pool has nothing else at all)
      if (best && (best.cost < base + usual || far >= OUT_OF_PLACE)) break
      const list = byTone.get(t) ?? []
      for (let i = 0; i < list.length; i++) {
        if (quick && i >= FAR_LOOK && best && best.cost < base + 60 + usual) break
        const { face, on: have } = list[(h + i) % list.length]!, least = base + (face.stages.includes(stage) ? 0 : 50)
        // (four for every man on it, whoever they are)
        if (best && least + have.n * 4 >= best.cost) continue
        const cost = least + (have.n ? have.cost(at, best ? best.cost - least : Infinity) : UNUSED)
        if (best && cost >= best.cost) continue
        best = { face, cost }
        if (cost <= base + 4) break
      }
    }
    const face = best?.face ?? r.pool[h % r.pool.length]!, have = crowd(face.id)
    // (one that nobody has, though not of his tone or age: it is his now)
    if (!have.n && !taken.has(face.id)) { free.take(face); return { id: face.id, face } }
    // (no name left: only a pool of a handful gets here)
    return { id: nextShare(face.id, have.names) ?? face.id, face }
  }

  /** The pool for a man of that country and family: the closest faces first, by tone. */
  type Slot = { face: PoolFace; on: Crowd }
  const slots: Slot[] = r.pool.map((face) => ({ face, on: crowd(face.id) }))
  const sorted = new Map<string, Array<[number, Map<number, Slot[]>]>>()
  const nearFirst = (nation: string, family: string | undefined): Array<[number, Map<number, Slot[]>]> => {
    const key = `${nation}|${family ?? ''}`, have = sorted.get(key)
    if (have) return have
    const by = new Map<number, Map<number, Slot[]>>()
    for (const s of slots) {
      const f = s.face, far = farFrom(f, nation, family), tones = by.get(far) ?? new Map<number, Slot[]>(), l = tones.get(f.tone)
      if (l) l.push(s); else tones.set(f.tone, [s])
      by.set(far, tones)
    }
    const out = [...by].sort((a, b) => a[0] - b[0])
    sorted.set(key, out)
    return out
  }

  let given = 0
  const reserve = Math.floor(r.pool.length * JUNIOR_RESERVE)
  type Want = { rank: number; key: string; player?: Player; staff?: StaffMember[]; past?: PastGreat }
  const line: Want[] = [
    ...wanting.map((p): Want => ({ rank: r.rank(p), key: p.id as string, player: p })),
    ...wantingStaff.map((s): Want => ({ rank: r.staffRank(s[0]!), key: s[0]!.id, staff: s })),
    ...wantingPast.map((g): Want => ({ rank: PAST_RANK, key: `past:${g.key}`, past: g })),
  ].sort((a, b) => a.rank - b.rank || (a.key < b.key ? -1 : 1))
  for (const w of line) {
    // (the GM's own club never waits)
    if (given % 50 === 0 && given) yield w.rank < 1000 ? 'go on' : 'free'
    if (w.player) {
      const p = w.player
      const own = isSkinTone(p.skinTone), tone = own ? p.skinTone! : resolveSkinTone(w.key, p), age = r.ageOf(p), at = r.placeOf(p), { nation, family } = rootsOf(w.key, p)
      const alone = w.rank >= JUNIOR_RANK && free.left <= reserve ? undefined : free.pick({ key: w.key, tone, toneFixed: own, age, nation, family })
      const { id, face } = alone ? { id: alone.id, face: alone } : share(w.key, tone, age, at, nation, family)
      p.faceId = id
      give(id, at, { id: w.key, player: p })
      // without this the 3D player would fall back to the neutral tone a face photo implies (domain/skinTone.ts)
      if (!own) p.skinTone = face.tone
    } else if (w.past) {
      const home = homeByName(w.past.name), { nation, family } = rootsOf(w.key, { name: w.past.name, ...(home ? { nationality: home } : {}) }), tone = resolveSkinTone(w.key, { nationality: nation, name: w.past.name })
      const id = free.pick({ key: w.key, tone, age: GREAT_AGE, nation, family })?.id ?? share(w.key, tone, GREAT_AGE, PAST, nation, family).id
      r.past!.faces[w.past.key] = id
      give(id, PAST, { id: w.key })
    } else {
      const same = w.staff!
      const { nation, family } = rootsOf(w.key, same[0]!), tone = resolveSkinTone(w.key, { nationality: nation, name: same[0]!.name }), age = r.year - same[0]!.born!, at = r.staffPlaceOf(same[0]!)
      const id = free.pick({ key: w.key, tone, age, nation, family })?.id ?? share(w.key, tone, age, at, nation, family).id
      for (const m of same) m.faceId = id
      give(id, at, { id: w.key, staff: same })
      r.staffFaces[id] = r.year
    }
    given++
  }
  return given
}

/** `rank` at or past this is an undrafted junior not expected to be drafted soon: see JUNIOR_RESERVE. */
export const JUNIOR_RANK = 1_000_000

/**
 * Two who share a face and have come together (a draft, a signing, a call-up, a trade): the one fewer people know gets a face that
 * nobody who matters has, once in his life and only while the GM has never seen him. Without such a face, or with both pinned, they stay alike.
 */
function* partTwins(r: FaceRound, holders: Map<string, Holder[]>, taken: Set<string>, crowds: Map<string, Crowd>, crowd: (id: string) => Crowd): Generator<'free', void> {
  let byTone: Map<number, PoolFace[]> | undefined
  const known = (h: Holder): number => (h.player ? r.rank(h.player) : r.staffRank(h.staff?.[0] ?? { id: h.id } as StaffMember))
  const asked = new Map<Player, boolean>()
  const remembered = (p: Player): boolean => {
    let yes = asked.get(p)
    if (yes === undefined) asked.set(p, yes = r.remembered(p))
    return yes
  }
  let looked = 0
  for (const [base, all] of [...holders]) {
    if (all.length < 2) continue
    if (++looked % 25 === 0) yield 'free'
    const stuck = new Set<Holder>()
    for (;;) {
      const list = holders.get(base)!
      // (`remembered` adds up a career, so it is asked last, and once a man)
      const w = whoMet(list).filter((h) => !stuck.has(h) && (h.player || h.staff) && !h.at.mine && !r.moved.has(h.id) && !r.pinned(h.id))
        .sort((a, b) => known(b) - known(a) || (a.id < b.id ? -1 : 1)).find((h) => !(h.player && remembered(h.player)))
      if (!w) break
      if (!byTone) { byTone = new Map(); for (const f of r.pool) { const l = byTone.get(f.tone); if (l) l.push(f); else byTone.set(f.tone, [f]) } }
      const was = r.pool.find((f) => f.id === base), tone = w.player && isSkinTone(w.player.skinTone) ? w.player.skinTone : was?.tone ?? resolveSkinTone(w.id)
      const who = w.player ?? w.staff![0]!, { nation, family } = rootsOf(w.id, who)
      const h = faceHash(`part:${w.id}`), age = w.player ? r.ageOf(w.player) : r.year - (w.staff![0]!.born ?? r.year - 50), stage = faceStage(FACE_STAGES, age)!
      let best: { face: PoolFace; cost: number } | undefined
      for (const t of [tone, tone + 1, tone - 1]) {
        const faces = byTone.get(t) ?? []
        for (let i = 0; i < faces.length; i++) {
          const face = faces[(h + i) % faces.length]!, have = crowd(face.id)
          if (face.id === base || !face.stages.includes(stage) || have.shuts(w.at)) continue
          const far = farFrom(face, nation, family)
          if (far >= OUT_OF_PLACE) continue
          const cost = (t === tone ? 0 : 60) + far + have.moveCost(w.at)
          if (!best || cost < best.cost) best = { face, cost }
        }
        if (best && best.cost < 60 + CLOSE_BY) break
      }
      const have = best ? holders.get(best.face.id) ?? [] : []
      // (a free one that a staff man of old mail still wears is not free)
      const id = best && (have.length || taken.has(best.face.id) ? nextShare(best.face.id, new Set([...have.map((q) => q.faceId), ...Object.keys(r.staffFaces)])) : best.face.id)
      if (!best || id === undefined) { stuck.add(w); continue }
      list.splice(list.indexOf(w), 1)
      if (w.player) {
        w.player.faceId = id
        // (his 3D head and hands go with the picture)
        if (was && w.player.skinTone === was.tone) w.player.skinTone = best.face.tone
      }
      if (w.staff) { for (const m of w.staff) m.faceId = id; delete r.staffFaces[w.faceId]; r.staffFaces[id] = r.year }
      w.faceId = id
      holders.set(best.face.id, [...have, w])
      taken.add(best.face.id)
      r.moved.add(w.id)
      // (counted again when next asked for)
      crowds.delete(base)
      crowds.delete(best.face.id)
    }
  }
}
