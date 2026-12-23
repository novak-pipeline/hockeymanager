/**
 * The roster editor's model (docs/WORKSHOP.md, "The roster editor"): one database opened for editing as a flat list of
 * men and clubs, with every change undoable and every man and club able to go back to how he was. Pure: the screen
 * draws it, the main process stores what `toDatabase` gives back, and the original database is never touched.
 *
 * Attributes read 1–20 as the player profile shows them; the file keeps 1–99, so only what is edited is rounded.
 */
import type { Position, RawAttributes } from '@domain'
import { computeComposites, overall } from '@engine/ratings/composites'
import { LEAGUE_RULES } from './leagueRules'
import { parseColor, type ModAffiliate, type ModDatabase, type ModPlayer, type ModPlayerAttributes, type ModTeam } from './modSchema'

export type AttrKey = keyof ModPlayerAttributes
export type ClubTier = 'big' | 'farm' | 'other'

/** What can be changed about a club. The rest of its entry (staff, logo key…) is carried along untouched. */
export interface ClubFields { city: string; nickname: string; abbreviation: string; primary: string; secondary: string; tertiary?: string; crest?: string }

export interface EditClub extends ClubFields {
  key: string
  tier: ClubTier
  /** The league it plays in, as a short tag ("" for the big league and its farms). */
  league: string
  /** Big clubs: their farm's key; farm clubs: their parent's. */
  linked?: string
}

export interface EditMan {
  id: string
  club: string
  /** Where he sits in his club's list: a database that was not edited goes back out in the order it came in. */
  ord: number
  p: ModPlayer
}

type Change =
  | { kind: 'man'; id: string; before: EditMan | undefined; after: EditMan | undefined }
  | { kind: 'club'; id: string; before: EditClub; after: EditClub }

export interface EditIssue {
  /** Blocking: the league cannot be played like this. */
  level: 'error' | 'warning'
  code: 'skaters' | 'goalies' | 'centres' | 'defence' | 'overCap' | 'overMinimum' | 'clubName' | 'abbrev' | 'abbrevTwice' | 'colour'
    | 'name' | 'age' | 'under18' | 'years' | 'salary' | 'number' | 'numberTwice' | 'size'
  club?: string
  man?: string
  /** Numbers and names the message is filled with. */
  vars: Record<string, string | number>
}

export const POSITIONS: readonly Position[] = ['C', 'W', 'D', 'G']
const GOALIE_KEYS: readonly AttrKey[] = ['reflexes', 'positioningG', 'reboundControl', 'glove', 'blocker', 'recovery', 'puckHandlingG']
const GROUPS: ReadonlyArray<readonly [keyof RawAttributes, readonly AttrKey[]]> = [
  ['technical', ['wristShot', 'slapShot', 'stickhandling', 'passing', 'deflections', 'faceoffs']],
  ['physical', ['speed', 'acceleration', 'strength', 'balance', 'stamina', 'agility', 'height']],
  ['mental', ['offensiveIQ', 'defensiveIQ', 'positioning', 'vision', 'aggression', 'composure', 'workRate', 'discipline', 'anticipation']],
  ['defensive', ['checking', 'shotBlocking', 'stickChecking', 'takeaway']],
  ['goalie', GOALIE_KEYS],
]
/** Attributes that say what kind of player he is rather than how good: raising a man's ability leaves them alone. */
const TEMPER: ReadonlySet<AttrKey> = new Set(['height', 'aggression', 'discipline'])

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
const show20 = (v: number): number => clamp(Math.round(v / 5), 1, 20)

function rated(a: ModPlayerAttributes | undefined, p: ModPlayer): number | undefined {
  if (!a || Object.keys(a).length === 0) return undefined
  const raw = Object.fromEntries(GROUPS.filter(([g]) => g !== 'goalie' || p.position === 'G')
    .map(([g, keys]) => [g, Object.fromEntries(keys.map((k) => [k, a[k] ?? p.overall ?? 55]))])) as unknown as RawAttributes
  return overall(computeComposites(raw, p.role ?? (p.position === 'G' ? 'starter' : p.position === 'D' ? 'stayAtHomeD' : 'twoWay'), p.position), p.position)
}

const abilityCache = new WeakMap<ModPlayer, { now: number; ceiling: number | undefined }>()
function figures(p: ModPlayer): { now: number; ceiling: number | undefined } {
  let hit = abilityCache.get(p)
  if (!hit) {
    hit = { now: p.overall ?? rated(p.attributes, p) ?? 55, ceiling: p.potential ?? (p.potentialRange ? Math.round((p.potentialRange[0] + p.potentialRange[1]) / 2) : rated(p.potentialAttributes, p)) }
    abilityCache.set(p, hit)
  }
  return hit
}
/** How good he is now, 1–99: the file's own rating, or what his attributes add up to. */
export const abilityOf = (p: ModPlayer): number => figures(p).now
/** His ceiling on the same scale; undefined when the file leaves it to the game. */
export const ceilingOf = (p: ModPlayer): number | undefined => figures(p).ceiling
/** An attribute as the profile shows it, or undefined when the file does not state it. */
export const attr20 = (p: ModPlayer, k: AttrKey): number | undefined => {
  const v = p.attributes?.[k]
  return v === undefined ? undefined : show20(v)
}

/** Move a block of attributes up or down together until they rate `target`. */
function shiftTo(a: ModPlayerAttributes, target: number, p: ModPlayer): ModPlayerAttributes {
  const at = (d: number): ModPlayerAttributes =>
    Object.fromEntries(Object.entries(a).map(([k, v]) => [k, TEMPER.has(k as AttrKey) ? v : clamp((v as number) + d, 1, 99)])) as ModPlayerAttributes
  let best = a
  let miss = Math.abs((rated(a, p) ?? target) - target)
  for (let step = 1; step <= 98 && miss > 0; step++) {
    for (const d of [step, -step]) {
      const tried = at(d)
      const m = Math.abs((rated(tried, p) ?? target) - target)
      if (m < miss) { best = tried; miss = m }
    }
  }
  return best
}

export function withAbility(p: ModPlayer, value: number): ModPlayer {
  const v = clamp(Math.round(value), 1, 99)
  const next: ModPlayer = { ...p }
  if (p.attributes) next.attributes = shiftTo(p.attributes, clamp((rated(p.attributes, p) ?? v) + v - abilityOf(p), 1, 99), p)
  if (p.overall !== undefined || !p.attributes) next.overall = v
  // Nobody is better than his own ceiling: it comes up with him.
  const ceiling = ceilingOf(next)
  return ceiling !== undefined && ceiling < v ? withCeiling(next, v) : next
}

export function withCeiling(p: ModPlayer, value: number): ModPlayer {
  const v = clamp(Math.round(value), 1, 99)
  const { potentialRange: _range, ...rest } = p
  if (p.potentialAttributes && p.potential === undefined && !p.potentialRange) return { ...rest, potentialAttributes: shiftTo(p.potentialAttributes, v, p) }
  return { ...rest, potential: v }
}

/** Change where he plays. Crossing between forward, defence and goal gives him a plain role there, and a new goalie
 *  the goaltending his ability says he has. */
export function withPosition(p: ModPlayer, position: Position): ModPlayer {
  if (p.position === position) return p
  const line = (x: Position): string => (x === 'G' || x === 'D' ? x : 'F')
  const next: ModPlayer = { ...p, position }
  if (line(p.position) !== line(position)) next.role = position === 'G' ? 'starter' : position === 'D' ? 'stayAtHomeD' : 'twoWay'
  if (position === 'G') {
    const fill = (a: ModPlayerAttributes, v: number): ModPlayerAttributes => ({ ...Object.fromEntries(GOALIE_KEYS.map((k) => [k, v])), ...a })
    if (p.attributes) next.attributes = fill(p.attributes, abilityOf(p))
    if (p.potentialAttributes) next.potentialAttributes = fill(p.potentialAttributes, ceilingOf(p) ?? abilityOf(p))
  }
  return next
}

/** Set one attribute on the 1–20 scale. A file that also states an overall rating moves with it, or the edit would
 *  count for less than a third of what the page says. */
export function withAttribute(p: ModPlayer, key: AttrKey, value: number): ModPlayer {
  const v = clamp(Math.round(value), 1, 20)
  if (attr20(p, key) === v) return p
  const attributes = { ...p.attributes, [key]: clamp(v * 5, 1, 99) }
  const next: ModPlayer = { ...p, attributes }
  if (p.overall !== undefined && p.attributes) {
    next.overall = clamp(p.overall + (rated(attributes, p) ?? 0) - (rated(p.attributes, p) ?? 0), 1, 99)
  }
  // A man cannot be better at something than his ceiling for it.
  if (p.potentialAttributes && (p.potentialAttributes[key] ?? 0) < attributes[key]!) {
    next.potentialAttributes = { ...p.potentialAttributes, [key]: attributes[key]! }
  }
  return next
}

const strip = (t: ModTeam | ModAffiliate): ClubFields => ({
  city: t.city, nickname: t.nickname, abbreviation: t.abbreviation, primary: t.primary, secondary: t.secondary,
  ...(t.tertiary !== undefined ? { tertiary: t.tertiary } : {}), ...(t.crest !== undefined ? { crest: t.crest } : {}),
})

/** The clubs and men of a database, keyed so the same man has the same id in every copy of it. */
function flatten(db: ModDatabase): { clubs: Map<string, EditClub>; men: Map<string, EditMan> } {
  const clubs = new Map<string, EditClub>()
  const men = new Map<string, EditMan>()
  const seat = (club: string, list: readonly ModPlayer[]): void => list.forEach((p, ord) => {
    let id = p.externalId
    for (let n = 2; men.has(id); n++) id = `${p.externalId}#${n}`
    men.set(id, { id, club, ord, p })
  })
  db.conferences.forEach((c, ci) => c.divisions.forEach((d, di) => d.teams.forEach((t, ti) => {
    const key = `b${ci}.${di}.${ti}`
    clubs.set(key, { key, tier: 'big', league: '', ...strip(t), ...(t.affiliate ? { linked: `${key}f` } : {}) })
    seat(key, t.players)
    if (t.affiliate) {
      clubs.set(`${key}f`, { key: `${key}f`, tier: 'farm', league: '', ...strip(t.affiliate), linked: key })
      seat(`${key}f`, t.affiliate.players)
    }
  })))
  db.competitions?.forEach((c, ci) => c.teams.forEach((t, ti) => {
    const key = `o${ci}.${ti}`
    clubs.set(key, { key, tier: 'other', league: c.abbrev, ...strip(t) })
    seat(key, t.players)
  }))
  return { clubs, men }
}

const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b)

export class RosterEdit {
  readonly clubs: Map<string, EditClub>
  readonly men: Map<string, EditMan>
  private readonly from: { clubs: Map<string, EditClub>; men: Map<string, EditMan> }
  private readonly past: Change[][] = []
  private readonly future: Change[][] = []
  private added = 0
  /** Counts every change, undo and redo, so a screen knows when to redraw and whether it has unsaved work. */
  revision = 0

  /** Open `db` for editing. `original` is what "back to the original" means; without one it is the database itself. */
  constructor(private readonly db: ModDatabase, original: ModDatabase = db) {
    const now = flatten(db)
    this.clubs = now.clubs
    this.men = now.men
    this.from = original === db ? { clubs: new Map(now.clubs), men: new Map(now.men) } : flatten(original)
  }

  get canUndo(): boolean { return this.past.length > 0 }
  get canRedo(): boolean { return this.future.length > 0 }

  private put(c: Change, to: 'before' | 'after'): void {
    if (c.kind === 'club') { this.clubs.set(c.id, c[to]); return }
    const v = c[to]
    if (v) this.men.set(c.id, v)
    else this.men.delete(c.id)
  }

  private commit(changes: Change[]): void {
    const real = changes.filter((c) => !same(c.before, c.after))
    if (real.length === 0) return
    for (const c of real) this.put(c, 'after')
    this.past.push(real)
    this.future.length = 0
    this.revision++
  }

  undo(): void {
    const step = this.past.pop()
    if (!step) return
    for (const c of [...step].reverse()) this.put(c, 'before')
    this.future.push(step)
    this.revision++
  }

  redo(): void {
    const step = this.future.pop()
    if (!step) return
    for (const c of step) this.put(c, 'after')
    this.past.push(step)
    this.revision++
  }

  setMan(id: string, change: (p: ModPlayer) => ModPlayer): void {
    const m = this.men.get(id)
    if (m) this.commit([{ kind: 'man', id, before: m, after: { ...m, p: change(m.p) } }])
  }

  setClub(key: string, fields: Partial<ClubFields>): void {
    const c = this.clubs.get(key)
    if (c) this.commit([{ kind: 'club', id: key, before: c, after: { ...c, ...fields } }])
  }

  roster(club: string): EditMan[] {
    return [...this.men.values()].filter((m) => m.club === club).sort((a, b) => a.ord - b.ord)
  }

  private lastSeat(club: string): number {
    let last = -1
    for (const m of this.men.values()) if (m.club === club && m.ord > last) last = m.ord
    return last + 1
  }


  /** Send men to a club. A number already worn there is given up; the game finds him a free one. */
  move(ids: readonly string[], club: string): void {
    if (!this.clubs.has(club)) return
    let ord = this.lastSeat(club)
    const taken = new Set(this.roster(club).map((m) => m.p.jerseyNumber))
    const out: Change[] = []
    for (const id of ids) {
      const m = this.men.get(id)
      if (!m || m.club === club) continue
      const { jerseyNumber, ...bare } = m.p
      const keep = jerseyNumber !== undefined && !taken.has(jerseyNumber)
      if (keep) taken.add(jerseyNumber)
      out.push({ kind: 'man', id, before: m, after: { ...m, club, ord: ord++, p: keep ? m.p : bare } })
    }
    this.commit(out)
  }

  /** A new man at a club: league average for its level, on a one-year minimum deal. Returns his id. */
  add(club: string, name: string, position: Position = 'C'): string {
    const c = this.clubs.get(club)
    if (!c) throw new Error('No such club')
    let id: string
    do id = `new-${++this.added}`
    while (this.men.has(id) || this.from.men.has(id))
    const now = c.tier === 'big' ? 65 : c.tier === 'farm' ? 55 : 45
    const p: ModPlayer = {
      externalId: id, name, age: c.tier === 'other' ? 18 : 22, position, handedness: 'L', overall: now, potential: now + 5,
      role: position === 'G' ? 'backup' : position === 'D' ? 'stayAtHomeD' : 'twoWay',
      attributes: Object.fromEntries(GROUPS.flatMap(([g, keys]) => (g === 'goalie' && position !== 'G' ? [] : keys.map((k) => [k, now])))) as ModPlayerAttributes,
      contract: { salary: LEAGUE_RULES.leagueMinSalary, years: 1, twoWay: c.tier !== 'big', noTradeClause: false, noMovementClause: false },
    }
    this.commit([{ kind: 'man', id, before: undefined, after: { id, club, ord: this.lastSeat(club), p } }])
    return id
  }

  remove(ids: readonly string[]): void {
    this.commit(ids.flatMap((id): Change[] => {
      const m = this.men.get(id)
      return m ? [{ kind: 'man', id, before: m, after: undefined }] : []
    }))
  }

  /** The man as he was in the original database. */
  originalOf(id: string): EditMan | undefined { return this.from.men.get(id) }

  isNew(id: string): boolean { return !this.from.men.has(id) }

  /** What about him differs from the original: field names of his entry, plus "club". Empty = as he was. */
  changedFields(id: string): string[] {
    const now = this.men.get(id)
    const was = this.from.men.get(id)
    if (!now || !was || now === was) return []
    let hit = this.diffs.get(now)
    if (!hit) this.diffs.set(now, (hit = this.diff(now, was)))
    return hit
  }

  /** A man's entry never changes once made (an edit makes a new one), so what differs is worked out once. */
  private readonly diffs = new WeakMap<EditMan, string[]>()
  private diff(now: EditMan, was: EditMan): string[] {
    if (now.p === was.p && now.club === was.club) return []
    const out = now.club === was.club ? [] : ['club']
    for (const k of new Set([...Object.keys(now.p), ...Object.keys(was.p)]) as Set<keyof ModPlayer>) if (!same(now.p[k], was.p[k])) out.push(k)
    return out
  }

  clubChanged(key: string): boolean { return !same(this.clubs.get(key), this.from.clubs.get(key)) }

  /** Put men back as they were, club and all; a man removed since the original comes back too. */
  resetMen(ids: readonly string[]): void {
    this.commit(ids.flatMap((id): Change[] => {
      const was = this.from.men.get(id)
      return was ? [{ kind: 'man', id, before: this.men.get(id), after: was }] : []
    }))
  }

  resetClub(key: string): void {
    const [now, was] = [this.clubs.get(key), this.from.clubs.get(key)]
    if (now && was) this.commit([{ kind: 'club', id: key, before: now, after: was }])
  }

  /** Men of the original who are gone from this league. */
  removed(): EditMan[] {
    return [...this.from.men.values()].filter((m) => !this.men.has(m.id))
  }

  /** How many men and clubs differ from the original. */
  changeCount(): number {
    let n = this.removed().length
    for (const id of this.men.keys()) if (this.isNew(id) || this.changedFields(id).length > 0) n++
    for (const key of this.clubs.keys()) if (this.clubChanged(key)) n++
    return n
  }

  /** The upper limit the big clubs' pay is held to in this database. */
  get salaryCap(): number { return this.db.rules?.salaryCap ?? LEAGUE_RULES.salaryCap }

  payroll(club: string): number {
    let sum = 0
    for (const m of this.men.values()) if (m.club === club) sum += m.p.contract?.salary ?? 0
    return sum
  }

  /** Everything that is wrong or worth a look, the blocking ones first. */
  issues(): EditIssue[] {
    const out: EditIssue[] = []
    const err = (code: EditIssue['code'], at: Partial<EditIssue>, vars: EditIssue['vars'] = {}): void => { out.push({ level: 'error', code, vars, ...at }) }
    const warn = (code: EditIssue['code'], at: Partial<EditIssue>, vars: EditIssue['vars'] = {}): void => { out.push({ level: 'warning', code, vars, ...at }) }
    const rosters = new Map<string, EditMan[]>([...this.clubs.keys()].map((k) => [k, []]))
    for (const m of this.men.values()) rosters.get(m.club)?.push(m)
    const tags = new Map<string, string>()

    for (const c of this.clubs.values()) {
      const at = { club: c.key }
      const label = `${c.city} ${c.nickname}`.trim()
      if (!c.city.trim() || !c.nickname.trim()) err('clubName', at, { club: label || c.abbreviation })
      if (!/^\S{3}$/.test(c.abbreviation) && (c.tier !== 'other' || !c.abbreviation.trim())) err('abbrev', at, { club: label })
      if (c.tier === 'big') {
        const tag = c.abbreviation.toUpperCase()
        const other = tags.get(tag)
        if (other !== undefined) err('abbrevTwice', at, { club: label, other, tag })
        else tags.set(tag, label)
      }
      for (const colour of [c.primary, c.secondary, ...(c.tertiary !== undefined ? [c.tertiary] : [])]) {
        if (parseColor(colour) === null) { err('colour', at, { club: label, value: colour }); break }
      }
      const men = rosters.get(c.key)!
      const count = (pos: string): number => men.reduce((n, m) => n + (m.p.position === pos ? 1 : 0), 0)
      if (c.tier === 'big') {
        const g = count('G')
        if (men.length - g < 18) err('skaters', at, { club: label, count: men.length - g, need: 18 })
        if (g < 2) err('goalies', at, { club: label, count: g, need: 2 })
        if (count('C') < 4) warn('centres', at, { club: label, count: count('C') })
        if (count('D') < 6) warn('defence', at, { club: label, count: count('D') })
        const pay = men.reduce((s, m) => s + (m.p.contract?.salary ?? 0), 0)
        if (pay > this.salaryCap) warn('overCap', at, { club: label, over: pay - this.salaryCap })
      }
      const worn = new Map<number, string>()
      for (const m of men) {
        const p = m.p
        const who = { club: c.key, man: m.id }
        if (!p.name.trim()) err('name', who, { club: label })
        const minAge = c.tier === 'other' ? 15 : 16
        if (!Number.isInteger(p.age) || p.age < minAge || p.age > 45) err('age', who, { name: p.name, min: minAge, max: 45 })
        else if (c.tier !== 'other' && p.age < 18) warn('under18', who, { name: p.name, age: p.age, club: label })
        if (p.contract) {
          if (!Number.isInteger(p.contract.years) || p.contract.years < 1 || p.contract.years > 8) err('years', who, { name: p.name })
          if (!Number.isFinite(p.contract.salary) || p.contract.salary < 0 || p.contract.salary > 100_000_000) err('salary', who, { name: p.name })
          else if (c.tier === 'big' && p.contract.salary < LEAGUE_RULES.leagueMinSalary && this.changedFields(m.id).includes('contract')) warn('overMinimum', who, { name: p.name, min: LEAGUE_RULES.leagueMinSalary })
        }
        // An odd number or size is worth a look, but the game plays on with it, and real rosters carry a few.
        if (p.jerseyNumber !== undefined && c.tier !== 'other') {
          if (!Number.isInteger(p.jerseyNumber) || p.jerseyNumber < 1 || p.jerseyNumber > 98) warn('number', who, { name: p.name })
          else if (c.tier === 'big') {
            const first = worn.get(p.jerseyNumber)
            if (first !== undefined) warn('numberTwice', who, { name: p.name, other: first, number: p.jerseyNumber, club: label })
            else worn.set(p.jerseyNumber, p.name)
          }
        }
        if ((p.heightCm !== undefined && !(p.heightCm >= 140 && p.heightCm <= 230)) || (p.weightKg !== undefined && !(p.weightKg >= 40 && p.weightKg <= 180))) warn('size', who, { name: p.name })
      }
    }
    return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1))
  }

  /** The league as it stands, in the mod format, under its own name. */
  toDatabase(name: string): ModDatabase {
    const rosters = new Map<string, EditMan[]>([...this.clubs.keys()].map((k) => [k, []]))
    for (const m of this.men.values()) rosters.get(m.club)?.push(m)
    const men = (key: string): ModPlayer[] => rosters.get(key)!.sort((a, b) => a.ord - b.ord).map((m) => m.p)
    const club = (key: string): ClubFields => strip(this.clubs.get(key)! as unknown as ModTeam)
    const bare = <T extends ModTeam | ModAffiliate>(t: T): T => {
      const { tertiary: _t, crest: _c, ...rest } = t
      return rest as T
    }
    return {
      ...this.db,
      meta: { ...this.db.meta, name, leagueName: this.db.meta.leagueName ?? this.db.meta.name },
      conferences: this.db.conferences.map((c, ci) => ({
        ...c,
        divisions: c.divisions.map((d, di) => ({
          ...d,
          teams: d.teams.map((t, ti) => {
            const key = `b${ci}.${di}.${ti}`
            return {
              ...bare(t), ...club(key), players: men(key),
              ...(t.affiliate ? { affiliate: { ...bare(t.affiliate), ...club(`${key}f`), players: men(`${key}f`) } } : {}),
            }
          }),
        })),
      })),
      ...(this.db.competitions ? {
        competitions: this.db.competitions.map((c, ci) => ({
          ...c,
          teams: c.teams.map((t, ti) => ({ ...bare(t), ...club(`o${ci}.${ti}`), players: men(`o${ci}.${ti}`) })),
        })),
      } : {}),
    }
  }
}

/* ─────────────────────────── the table ─────────────────────────── */

export interface TableQuery {
  text?: string
  /** A club key, a tier ("big", "farm", "other"), or absent for everybody. */
  club?: string
  position?: Position
  /** Only men who differ from the original. */
  changedOnly?: boolean
  sort?: { by: string; desc: boolean }
}

const fold = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** What a column holds for a man: a number or a string, or undefined for a blank cell. */
export function cellOf(edit: RosterEdit, m: EditMan, column: string): number | string | undefined {
  const p = m.p
  switch (column) {
    case 'name': return p.name
    case 'club': return edit.clubs.get(m.club)?.abbreviation
    case 'position': return p.position
    case 'handedness': return p.handedness
    case 'age': return p.age
    case 'nationality': return p.nationality
    case 'jerseyNumber': return p.jerseyNumber
    case 'heightCm': return p.heightCm
    case 'weightKg': return p.weightKg
    case 'years': return p.contract?.years
    case 'salary': return p.contract?.salary
    case 'ability': return abilityOf(p)
    case 'ceiling': return ceilingOf(p)
    default: return attr20(p, column as AttrKey)
  }
}

/** The men a query shows, in the order asked for. Blanks sort last either way. */
export function queryMen(edit: RosterEdit, q: TableQuery): EditMan[] {
  const words = fold(q.text ?? '').split(/\s+/).filter(Boolean)
  const rows: EditMan[] = []
  for (const m of edit.men.values()) {
    if (q.position && m.p.position !== q.position) continue
    if (q.club && m.club !== q.club && edit.clubs.get(m.club)?.tier !== q.club) continue
    if (words.length > 0) { const n = fold(m.p.name); if (!words.every((w) => n.includes(w))) continue }
    if (q.changedOnly && !edit.isNew(m.id) && edit.changedFields(m.id).length === 0) continue
    rows.push(m)
  }
  const { by, desc } = q.sort ?? { by: 'ability', desc: true }
  const dir = desc ? -1 : 1
  const keyed = rows.map((m) => ({ m, v: cellOf(edit, m, by) }))
  keyed.sort((a, b) => {
    if (a.v === undefined || b.v === undefined) return (a.v === undefined ? 1 : 0) - (b.v === undefined ? 1 : 0)
    const c = typeof a.v === 'number' && typeof b.v === 'number' ? a.v - b.v : String(a.v).localeCompare(String(b.v))
    return c !== 0 ? c * dir : a.m.p.name.localeCompare(b.m.p.name)
  })
  return keyed.map((k) => k.m)
}
