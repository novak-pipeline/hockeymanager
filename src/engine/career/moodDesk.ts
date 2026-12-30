/**
 * The mood desk: when the GM's acts reach the men they touch, and when those
 * men reach him (WORK-QUEUE entry U, the depth part).
 *
 * career.ts tells it what the GM did (a trade, a coaching change, a word to the
 * press, a signing). His line board and his letters are read once a match day
 * instead, by comparing with the last game's, so dragging names about before
 * puck drop costs nothing. Each act writes dated memories (moraleMemory.ts) on
 * the men it touches; the strongest of them then either ask to see him or, if
 * they are the quiet kind, somebody in the room mentions it.
 *
 * Paced for a GM who wants to manage a team: at most one thing a match day,
 * at most two conversations in any seven days across every kind (the host
 * counts), at most one word from the room a week. A conversation he never
 * answers goes to a captain, at no cost.
 *
 * Deterministic: the only dice come from the host's seeded Rng.
 */
import type { Lines, MoraleMemory, MoraleMemoryKind, Player } from '@domain'
import type { Rng } from '@engine/shared/rng'
import { overall } from '@engine/ratings/composites'
import { MEMORY_NOTES, MEMORY_SPEC, easeMoraleMemory, rememberMorale, shortDate } from '@engine/league/moraleMemory'
import { leadershipScore, type LockerRoomState } from '@engine/league/lockerRoom'
import { friendsOf } from '@engine/league/moodSpread'
import { soreMen, tickRoomTrust } from '@engine/league/roomTrust'
import { systemFitRead } from '@engine/league/systemFit'
import type { CoachSystemId } from '@engine/league/coachProfile'
import { INTERACTION_COOLDOWN_DAYS, optionsFor, type InteractionKind, type InteractionOption, type PlayerInteraction } from '@engine/league/interactions'
import {
  COACH_ROOM_POOL, MOOD_TALK_POOL, ROOM_TRUST_POOL, ROOM_WORD_POOL, SYSTEM_PHRASE, WORD_POOL,
  easeAfterTalk, friendLeftScale, isTalkCause, losesFocus, mannerOf, movedDownScale,
  outInMediaScale, passedOverScale, speaksUp, splitScale, talkKindOf, talkOptionsFor,
} from '@engine/league/moodReactions'
import { renderTemplate, type ContentUse } from '@engine/story/contentEngine'
import { pickFresh, prosaicList } from '@engine/story/prose'
import { isHometown } from '@engine/story/storylines'

/* ───────────────────────── state (lives in the save) ───────────────────────── */

export interface MoodDeskState {
  /** Men on the injured list at the last look, and those just off it: the games it cost them. Optional/additive. */
  hurt?: Record<string, number>
  back?: Record<string, number>
  year: number
  /** Reactions waiting for a word, oldest first. */
  pending: Array<{ playerId: string; cause: MoraleMemoryKind; day: number }>
  /** The GM's (or coach's) board at the last game. */
  board: { tiers: Array<[string, number]>; pairs: string[] } | null
  /** Letters at the last game. */
  letters: { c: string | null; a: string[] } | null
  /** The staff chose the letters since the last game. */
  staffLetters?: true
  /** Broken-up linemates: healed when they are put back together. */
  splits: Array<[string, string]>
  /** Last day each man's move up or down the board was noted. */
  moved: Array<[string, number]>
  /** Day of the last word from the room. */
  noteDay: number
  /** The room has told you it is losing faith, this season. */
  trustTold?: true
}

export function emptyMoodDesk(year: number): MoodDeskState {
  return { year, pending: [], board: null, letters: null, splits: [], moved: [], noteDay: -99 }
}

/** What the desk needs from the career. */
export interface MoodHost {
  year: number
  day: number
  /** Today, ISO. */
  date: string
  /** The last day a trade can be made this season (0 = none). */
  deadlineDay: number
  /** The GM's NHL roster, live objects. */
  roster(): Player[]
  room(): LockerRoomState | null
  lines(): Lines | undefined
  /** The board as the GM drew it himself; null while the coach runs the lines. */
  gmBoard(): Lines | null
  letters(): { c: string | null; a: string[] }
  coachName(): string
  city(): string
  /** He has asked for a trade, or is asking now. */
  wantsOut(playerId: string): boolean
  interactions(): readonly PlayerInteraction[]
  /** There is room this week for this man to come and talk. */
  mayTalk(playerId: string, cause?: MoraleMemoryKind): boolean
  raise(t: { player: Player; kind: InteractionKind; severity: 'mild' | 'serious'; cause: MoraleMemoryKind; message: string; options: InteractionOption[]; byGm?: true }): string
  news(headline: string, body: string, playerId: string): void
  rng(salt: number): Rng
  ledger: ContentUse[]
}

/* ───────────────────────── helpers ───────────────────────── */

const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`)
const lastName = (n: string): string => n.split(' ').slice(-1)[0] ?? n
const TIER_F = ['', 'first line', 'second line', 'third line', 'fourth line']
const TIER_D = ['', 'top pair', 'second pair', 'third pair']
export const tierWord = (tier: number, isD: boolean): string => (isD ? TIER_D : TIER_F)[tier] ?? 'lineup'

/** Where each man plays on a board: forward line or defence pair, 1-based. */
export function boardTiers(lines: Lines | undefined | null): Map<string, number> {
  const m = new Map<string, number>()
  lines?.forwards?.forEach((l, i) => l.forEach((id) => m.set(id as string, i + 1)))
  lines?.defensePairs?.forEach((l, i) => l.forEach((id) => m.set(id as string, i + 1)))
  return m
}

/** Where his game says he belongs among the healthy men at his position. */
export function belongsTiers(roster: Player[]): Map<string, number> {
  const m = new Map<string, number>()
  const rank = (ps: Player[], per: number, max: number): void => {
    [...ps]
      .sort((a, b) => overall(b.composites, b.position) - overall(a.composites, a.position) || ((a.id as string) < (b.id as string) ? -1 : 1))
      .forEach((p, i) => m.set(p.id as string, Math.min(max, Math.floor(i / per) + 1)))
  }
  const fit = roster.filter((p) => p.injuryStatus === null)
  rank(fit.filter((p) => p.position !== 'G' && p.position !== 'D'), 3, 4)
  rank(fit.filter((p) => p.position === 'D'), 2, 3)
  return m
}

function boardPairs(lines: Lines): string[] {
  const out: string[] = []
  for (const unit of [...lines.forwards, ...lines.defensePairs]) {
    for (let i = 0; i < unit.length; i++) for (let j = i + 1; j < unit.length; j++) out.push(pairKey(unit[i] as string, unit[j] as string))
  }
  return out
}

const memoryOf = (p: Player, kind: MoraleMemoryKind): MoraleMemory | undefined => p.moraleMemory?.find((m) => m.kind === kind)

/** A memory must pull at least this hard before he, or anyone, brings it up. */
const WORTH_A_WORD = 2.2

/**
 * One man takes one act of yours to heart: the dated memory, a little form off
 * the men who lose focus over these things, and a place in the queue if it is
 * the kind of thing a player brings to the GM.
 */
function react(
  s: MoodDeskState, h: MoodHost, p: Player, kind: MoraleMemoryKind,
  note: (count: number, since: string) => string, scale: number, about: Record<string, string> = {},
): void {
  if (scale <= 0) return
  rollSeason(s, h)
  const spec = MEMORY_SPEC[kind]
  rememberMorale(p, { kind, year: h.year, day: h.day, date: h.date, note, scale, about: { ...about, date: shortDate(h.date) } })
  const pull = Math.abs(spec.weight * scale)
  if (spec.weight >= 0) return
  if (pull >= WORTH_A_WORD && losesFocus(p)) p.form = Math.max(-5, p.form - 0.8)
  if (pull >= WORTH_A_WORD && isTalkCause(kind)) {
    s.pending = s.pending.filter((w) => !(w.playerId === (p.id as string) && w.cause === kind))
    s.pending.push({ playerId: p.id as string, cause: kind, day: h.day })
  }
}

/* ───────────────────────── what you did ───────────────────────── */

/** You traded or released a man. Call BEFORE the room forgets his friendships;
 *  the roster must already be without him. */
export function onFriendLeft(s: MoodDeskState, h: MoodHost, leaver: Player, how: 'traded' | 'released'): void {
  const here = new Map(h.roster().map((p) => [p.id as string, p]))
  for (const f of friendsOf(h.room(), leaver.id as string)) {
    const p = here.get(f.id)
    if (!p) continue
    react(s, h, p, 'friendTraded', MEMORY_NOTES.friendTraded(leaver.name, how),
      friendLeftScale(p, f.strength, h.wantsOut(leaver.id as string)), { friend: lastName(leaver.name), friendFull: leaver.name })
  }
}

/** You signed one of your own men again: his friends are glad of it. */
export function onFriendKept(s: MoodDeskState, h: MoodHost, signed: Player): void {
  const here = new Map(h.roster().map((p) => [p.id as string, p]))
  for (const f of friendsOf(h.room(), signed.id as string, 35)) {
    const p = here.get(f.id)
    if (!p || memoryOf(p, 'friendKept')?.about?.friendFull === signed.name) continue
    react(s, h, p, 'friendKept', MEMORY_NOTES.friendKept(signed.name), 1, { friendFull: signed.name })
  }
}

/** You gave a former player a job. The men who shared a room with him are glad to see him: a small thing, and it fades. */
export function onOldMateHired(s: MoodDeskState, h: MoodHost, hired: { name: string; job: string }, mates: readonly Player[]): void {
  for (const p of mates) {
    react(s, h, p, 'oldMate', MEMORY_NOTES.oldMate(hired.name, hired.job), 1, { friendFull: hired.name })
  }
}

/** His name in trade talk, or what you said about him in front of the cameras. */
export function onPublicWord(s: MoodDeskState, h: MoodHost, p: Player, what: 'leak' | 'backed' | 'doubted'): void {
  if (!h.roster().some((x) => x.id === p.id)) return
  if (what === 'leak') react(s, h, p, 'outInMedia', MEMORY_NOTES.outInMedia, outInMediaScale(p, h.wantsOut(p.id as string)))
  else if (what === 'backed') {
    react(s, h, p, 'praised', MEMORY_NOTES.praised, 1)
    easeMoraleMemory(p, ['outInMedia', 'calledOut'], 0.4)
  } else react(s, h, p, 'calledOut', MEMORY_NOTES.calledOut, p.personality.professionalism >= 14 ? 0.8 : 1)
}

/** A man joined. If he grew up here, that means something. */
export function onJoined(h: MoodHost, p: Player): void {
  if (!isHometown(p.birthplace, h.city()) || memoryOf(p, 'hometown')) return
  rememberMorale(p, { kind: 'hometown', year: h.year, day: h.day, date: h.date, note: MEMORY_NOTES.hometown(h.city()) })
}

/**
 * The man behind the bench changed. The ones he trusted are sorry; the ones
 * out of favour start again; and a new system suits some men better than others.
 */
export function onCoachChange(s: MoodDeskState, h: MoodHost, c: {
  old: string
  /** The outgoing man was only minding the bench. */
  wasCaretaker: boolean
  next: string
  system: string | undefined
  oldSystem: string | undefined
}): void {
  const roster = h.roster().filter((p) => p.position !== 'G')
  const tiers = boardTiers(h.lines())
  const belongs = belongsTiers(roster)
  const byId = (a: Player, b: Player): number => ((a.id as string) < (b.id as string) ? -1 : 1)

  const old = lastName(c.old)
  const next = lastName(c.next)
  if (!c.wasCaretaker) {
    const OUT: MoraleMemoryKind[] = ['scratched', 'buried', 'movedDown', 'roleForced']
    const up = roster
      .filter((p) => (p.moraleMemory ?? []).some((m) => OUT.includes(m.kind)) ||
        (tiers.get(p.id as string) ?? 9) - (belongs.get(p.id as string) ?? 9) >= 2)
      .sort((a, b) => b.personality.ambition - a.personality.ambition || byId(a, b)).slice(0, 3)
    const down = roster
      .filter((p) => tiers.get(p.id as string) === 1 && p.personality.loyalty >= 11 && !up.includes(p))
      .sort((a, b) => b.personality.loyalty - a.personality.loyalty || byId(a, b)).slice(0, 3)
    for (const p of up) {
      react(s, h, p, 'freshStart', MEMORY_NOTES.freshStart(c.next), 1)
      easeMoraleMemory(p, OUT, 0.5)
    }
    for (const p of down) react(s, h, p, 'coachGone', MEMORY_NOTES.coachGone(c.old), p.personality.loyalty >= 15 ? 1.25 : 0.95, { coach: old })
    if (up.length + down.length > 0) {
      const names = (ps: Player[]): string => prosaicList(ps.slice(0, 1).map((p) => p.name))
      const slots: Record<string, string> = {
        coach: next, old,
        ...(up.length ? { up: names(up) } : {}), ...(down.length ? { down: names(down) } : {}),
      }
      const has = up.length && down.length ? 'both' : down.length ? 'down' : 'up'
      const v = pickFresh(COACH_ROOM_POOL, { has }, `coach|${c.old}|${h.year}|${h.day}`, slots, { ledger: h.ledger, year: h.year, day: h.day })
      if (v) h.news(renderTemplate(v.text, slots), renderTemplate(v.text2 ?? '', slots), (down[0] ?? up[0]!).id as string)
    }
  }

  if (c.system && c.system !== c.oldSystem && c.system in SYSTEM_PHRASE) {
    const style = SYSTEM_PHRASE[c.system as CoachSystemId]
    for (const p of roster) easeMoraleMemory(p, ['systemSuits', 'systemClash'], 0)
    const fits = roster.map((p) => ({ p, i: systemFitRead(p, c.system)?.index ?? 0 })).sort((a, b) => b.i - a.i || byId(a.p, b.p))
    for (const { p } of fits.filter((f) => f.i >= 0.6).slice(0, 2)) react(s, h, p, 'systemSuits', MEMORY_NOTES.systemSuits(c.next, style), 1)
    for (const { p } of fits.filter((f) => f.i <= -0.6).slice(-2)) react(s, h, p, 'systemClash', MEMORY_NOTES.systemClash(c.next, style), 1, { coach: next })
  }
}

/* ───────────────────────── read once a match day ───────────────────────── */

const MOVE_COOLDOWN = 14
/** Familiarity (2 a game together) that makes a line worth missing. */
const SETTLED = 40

function readBoard(s: MoodDeskState, h: MoodHost): void {
  const mine = h.gmBoard()
  const now = mine ?? h.lines()
  if (!now) return
  const tiers = boardTiers(now)
  const pairs = boardPairs(now)
  const last = s.board
  s.board = { tiers: [...tiers], pairs }
  const together = new Set(pairs)
  const byId = new Map(h.roster().map((p) => [p.id as string, p]))
  // Back together: the split is forgiven, whoever drew the board.
  s.splits = s.splits.filter(([a, b]) => {
    if (!together.has(pairKey(a, b))) return true
    const p = byId.get(a)
    if (p) easeMoraleMemory(p, ['splitLine'], 0.2)
    return false
  })
  if (!last || !mine) return

  const belongs = belongsTiers([...byId.values()])
  const was = new Map(last.tiers)
  const movedOn = new Map(s.moved)
  const fit = (p: Player | undefined): p is Player => !!p && p.injuryStatus === null && p.resting !== true && !(p.rustGames ?? 0)
  for (const [id, tier] of tiers) {
    const p = byId.get(id)
    const before = was.get(id)
    if (!fit(p) || before === undefined || before === tier) continue
    // Back up again before he got to the door: he has nothing to come and ask about.
    if (tier < before) s.pending = s.pending.filter((w) => !(w.playerId === id && w.cause === 'movedDown'))
    if (h.day - (movedOn.get(id) ?? -99) < MOVE_COOLDOWN) continue
    const isD = p.position === 'D'
    if (tier > before) {
      // Down, and lower than his game says. A man dropped to his own level gets it.
      if (tier <= (belongs.get(id) ?? tier)) continue
      easeMoraleMemory(p, ['movedUp'], 0)
      react(s, h, p, 'movedDown', MEMORY_NOTES.movedDown(tier, isD), movedDownScale(p), { line: tierWord(tier, isD) })
    } else {
      // Back where he was after you moved him down is a repair, not a present,
      // and being shuffled up again and again pleases nobody twice.
      const repair = memoryOf(p, 'movedDown') || memoryOf(p, 'movedUp')
      easeMoraleMemory(p, ['movedDown', 'buried', 'scratched'], 0.6)
      if (!repair) react(s, h, p, 'movedUp', MEMORY_NOTES.movedUp(tier, isD), 1)
    }
    movedOn.set(id, h.day)
  }
  s.moved = [...movedOn].filter(([, d]) => h.day - d < MOVE_COOLDOWN)

  const fam = new Map(h.room()?.familiarity ?? [])
  for (const key of last.pairs) {
    if (together.has(key) || (fam.get(key) ?? 0) < SETTLED) continue
    const [aId, bId] = key.split('|') as [string, string]
    const a = byId.get(aId)
    const b = byId.get(bId)
    // Both still dressed: an injury or a scratch is a different matter.
    if (!fit(a) || !fit(b) || !tiers.has(aId) || !tiers.has(bId)) continue
    for (const [p, mate] of [[a, b], [b, a]] as const) {
      // A promotion is worth a linemate, and one grievance about the board is enough.
      if (memoryOf(p, 'splitLine') || (memoryOf(p, 'movedDown')?.day === h.day) || (tiers.get(p.id as string)! < (was.get(p.id as string) ?? 9))) continue
      const scale = splitScale(p, mate)
      if (scale <= 0) continue
      react(s, h, p, 'splitLine', MEMORY_NOTES.splitLine(mate.name), scale, { mate: lastName(mate.name), mateFull: mate.name })
      s.splits.push([p.id as string, mate.id as string])
    }
  }
}

function readLetters(s: MoodDeskState, h: MoodHost): void {
  const now = h.letters()
  const last = s.letters
  s.letters = { c: now.c, a: [...now.a] }
  const byStaff = s.staffLetters === true
  delete s.staffLetters
  if (!last) return
  const byId = new Map(h.roster().map((p) => [p.id as string, p]))
  const wears = new Set([...(now.c ? [now.c] : []), ...now.a])
  if (now.c && now.c !== last.c) {
    const c = byId.get(now.c)
    if (c) {
      react(s, h, c, 'captainNamed', MEMORY_NOTES.captainNamed, 1)
      easeMoraleMemory(c, ['passedOver', 'letterTaken'], 0)
    }
    // The staff's pick is the staff's to answer for.
    if (c && !byStaff) {
      const rival = [...byId.values()]
        .filter((p) => p.position !== 'G' && p.id !== c.id && p.age >= 25 && (p.id as string) !== last.c &&
          p.personality.ambition >= 9 && leadershipScore(p) >= leadershipScore(c))
        .sort((x, y) => leadershipScore(y) - leadershipScore(x) || ((x.id as string) < (y.id as string) ? -1 : 1))[0]
      if (rival) react(s, h, rival, 'passedOver', MEMORY_NOTES.passedOver(c.name), passedOverScale(rival), { captain: lastName(c.name), captainFull: c.name })
    }
  }
  for (const id of now.a) {
    const p = byId.get(id)
    if (p && !last.a.includes(id)) easeMoraleMemory(p, ['passedOver', 'letterTaken'], 0.2)
  }
  if (byStaff) return
  for (const [id, letter] of [...(last.c ? [[last.c, 'C'] as const] : []), ...last.a.map((x) => [x, 'A'] as const)]) {
    const p = byId.get(id)
    if (!p || wears.has(id)) continue
    react(s, h, p, 'letterTaken', MEMORY_NOTES.letterTaken(letter), letter === 'C' ? 1 : 0.6, { letter })
  }
}

/** How long a reaction waits for a quiet moment before it is let go. */
const PENDING_DAYS = 16
const NOTE_SPACING = 7

/** A new season: last year's queue and board are over; the letters carry on. */
function rollSeason(s: MoodDeskState, h: MoodHost): void {
  if (s.year === h.year) return
  Object.assign(s, { ...emptyMoodDesk(h.year), letters: s.letters, ...(s.staffLetters ? { staffLetters: true } : {}) })
  for (const p of h.roster()) onJoined(h, p)
}

/** One match day at the desk. Raises at most one thing. */
export function tickMoodDesk(s: MoodDeskState, h: MoodHost, played: boolean): void {
  rollSeason(s, h)
  if (played) {
    readBoard(s, h)
    readLetters(s, h)
  }
  // Many men sore at once is everybody's business. Said once a season, by a man who isn't one of them.
  const men = h.roster()
  if (tickRoomTrust(men) >= 3 && !s.trustTold && trustWord(h, soreMen(men))) {
    s.trustTold = true
    s.noteDay = h.day
  }
  const byId = new Map(men.map((p) => [p.id as string, p]))
  const pull = (w: { playerId: string; cause: MoraleMemoryKind }): number => Math.abs(memoryOf(byId.get(w.playerId)!, w.cause)?.weight ?? 0)
  s.pending = s.pending.filter((w) => byId.has(w.playerId) && h.day - w.day <= PENDING_DAYS && pull(w) >= 1.5)
  if (s.pending.length === 0) return
  const rng = h.rng(1)
  // The man it hurts most first; a night's sleep before anyone knocks.
  const due = s.pending.filter((w) => h.day > w.day).sort((a, b) => pull(b) - pull(a) || a.day - b.day)
  for (const w of due) {
    const p = byId.get(w.playerId)!
    if ((speaksUp(p) || w.cause === 'brokenPromise') && h.mayTalk(w.playerId, w.cause)) {
      if (!rng.chance(0.65)) return
      openTalk(h, p, w.cause)
      // He has said his piece: nothing else he is carrying gets its own visit.
      s.pending = s.pending.filter((x) => x.playerId !== w.playerId)
      return
    }
    if (h.day - s.noteDay >= NOTE_SPACING && (!speaksUp(p) || h.day - w.day >= 6)) {
      s.pending = s.pending.filter((x) => x !== w)
      if (roomWord(h, p, w.cause)) { s.noteDay = h.day; return }
    }
  }
}

/** A named man who can speak for him: a letter-wearer who is not part of it, or the coach. */
function tellerFor(h: MoodHost, p: Player, about: Record<string, string>): string {
  const involved = new Set([p.name, about.mateFull, about.captainFull, about.friendFull])
  const { c, a } = h.letters()
  const byId = new Map(h.roster().map((x) => [x.id as string, x]))
  for (const id of [c, ...a]) {
    const t = id ? byId.get(id) : undefined
    if (t && !involved.has(t.name)) return t.name
  }
  return h.coachName()
}

function trustWord(h: MoodHost, sore: Player[]): boolean {
  const [a, b] = sore
  if (!a || !b) return false
  const names = new Set(sore.map((p) => p.name))
  const { c, a: alts } = h.letters()
  const byId = new Map(h.roster().map((x) => [x.id as string, x]))
  const teller = [c, ...alts].map((id) => (id ? byId.get(id)?.name : undefined)).find((n) => n && !names.has(n)) ?? h.coachName()
  const slots = { teller, one: a.name, two: b.name }
  const v = pickFresh(ROOM_TRUST_POOL, {}, `rt|${h.year}`, slots, { ledger: h.ledger, year: h.year, day: h.day })
  if (!v) return false
  h.news(renderTemplate(v.text, slots), renderTemplate(v.text2 ?? '', slots), a.id as string)
  return true
}

function roomWord(h: MoodHost, p: Player, cause: MoraleMemoryKind): boolean {
  const about = memoryOf(p, cause)?.about ?? {}
  const slots: Record<string, string> = {
    ...about,
    ...(about.friendFull ? { friend: about.friendFull } : {}),
    ...(about.mateFull ? { mate: about.mateFull } : {}),
    ...(about.captainFull ? { captain: about.captainFull } : {}),
    who: p.name, teller: tellerFor(h, p, about),
  }
  const v = pickFresh(ROOM_WORD_POOL, { cause }, `rw|${p.id as string}|${cause}|${h.year}|${h.day}`, slots, { ledger: h.ledger, year: h.year, day: h.day })
  if (!v) return false
  h.news(renderTemplate(v.text, slots), renderTemplate(v.text2 ?? '', slots), p.id as string)
  return true
}

/* ───────────────────────── the conversation ───────────────────────── */

function mayWearLetter(h: MoodHost, p: Player): boolean {
  const { c, a } = h.letters()
  return p.position !== 'G' && c !== (p.id as string) && !a.includes(p.id as string) && a.length < (c ? 2 : 3)
}

function openTalk(h: MoodHost, p: Player, cause: MoraleMemoryKind, byGm?: true): string | null {
  const mem = memoryOf(p, cause)
  if (!mem) return null
  const slots = mem.about ?? {}
  const pool = isTalkCause(cause) ? MOOD_TALK_POOL : WORD_POOL
  const v = pickFresh(pool, { cause, manner: mannerOf(p) }, `mt|${p.id as string}|${cause}|${h.year}|${h.day}`, slots, { ledger: h.ledger, year: h.year, day: h.day })
  if (!v) return null
  const kind = talkKindOf(cause)
  return h.raise({
    player: p, kind, cause,
    severity: 'mild',
    message: renderTemplate(v.text, slots),
    options: isTalkCause(cause)
      ? talkOptionsFor(cause, slots, { stay: h.day < h.deadlineDay, letter: mayWearLetter(h, p) })
      : optionsFor(kind),
    ...(byGm ? { byGm } : {}),
  })
}

/** What he is carrying that a conversation could help with, worst first. */
export function sorestTalkable(p: Player): MoraleMemory | null {
  let worst: MoraleMemory | null = null
  for (const m of p.moraleMemory ?? []) {
    if (m.weight > -1.5 || (worst && m.weight >= worst.weight)) continue
    if (isTalkCause(m.kind) || WORD_POOL.some((v) => v.conditions?.cause === m.kind)) worst = m
  }
  return worst
}

const WORDS_PER_WEEK = 2

/** Can you call him in today, and if not, why not. */
export function wordStatus(h: MoodHost, p: Player): { can: boolean; why?: string } {
  const mem = sorestTalkable(p)
  if (!mem) return { can: false }
  const id = p.id as string
  const mine = h.interactions().filter((i) => i.year === h.year)
  if (h.interactions().some((i) => i.playerId === id && i.status === 'open')) return { can: false, why: 'He is waiting for your answer. It is on your phone.' }
  if (mine.some((i) => i.playerId === id && h.day - (i.resolvedDay ?? i.day) < INTERACTION_COOLDOWN_DAYS)) return { can: false, why: 'You spoke to him not long ago. Give it time.' }
  if (mine.filter((i) => i.byGm && h.day - i.day < 7).length >= WORDS_PER_WEEK) return { can: false, why: 'You have rung two players this week already.' }
  return { can: true }
}

/** You ask him in. Returns the open conversation's id. */
export function haveWord(h: MoodHost, p: Player): { ok: boolean; message?: string; interactionId?: string } {
  const st = wordStatus(h, p)
  if (!st.can) return { ok: false, message: st.why ?? 'He has nothing on his mind.' }
  const id = openTalk(h, p, sorestTalkable(p)!.kind, true)
  return id ? { ok: true, interactionId: id } : { ok: false, message: 'He has nothing on his mind.' }
}

/** After you answered a conversation about something you did. */
export function afterTalk(h: MoodHost, p: Player, i: PlayerInteraction, moraleDelta: number): void {
  if (!i.cause) return
  easeMoraleMemory(p, [i.cause], easeAfterTalk(moraleDelta))
  if (i.byGm && moraleDelta > 0) rememberMorale(p, { kind: 'heardOut', year: h.year, day: h.day, date: h.date, note: MEMORY_NOTES.heardOut })
}

/** You never got to it: a man in the room did. No cost, and it helps a little. */
export function talkLapsed(h: MoodHost, p: Player, i: PlayerInteraction): string {
  if (i.cause) easeMoraleMemory(p, [i.cause], 0.85)
  const about = (i.cause && memoryOf(p, i.cause)?.about) || {}
  return `You didn't get to it. ${tellerFor(h, p, about)} talked it over with him instead.`
}
