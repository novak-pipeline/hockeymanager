/**
 * The pre-draft war room — the scouting year's one big meeting, a week before
 * the draft, after the lottery and the combine (owner, 2026-12-13: "there should
 * also be a more important scout meeting before the draft").
 *
 * The head scout lays out the final board; the area scouts argue for the kids
 * they personally watched, with the evidence their coverage actually gathered
 * (who saw him, the season line, the combine, our own interview) and nothing
 * they did not: a kid nobody in the building has seen is called unseen. Red
 * flags are raised (a concerning interview in OUR room, a current injury, a
 * body our scouts do not trust, a top name we never got eyes on); the AGM sets
 * our slots against the board and lays out trade-up and trade-down prices off
 * the same pick-value chart the trade desk uses.
 *
 * The GM makes real calls: lock the top of the board, move a scout's man up,
 * take a name off the board, and choose the plan (best available, or draft for
 * a position the system is short at). Those calls become the club's
 * `PreDraftPlan`, which draft day reads (career.userAutoPick and the war-room
 * advice cards). If he skips it, the head scout runs it: the staff's top three
 * locked, nobody removed, best available. Skipping is never penalised.
 *
 * PURE: the career layer gathers the facts; this composes the scene and maps
 * picks to plan changes. Text follows the game-writing skill: no hidden
 * ratings, no percentages, every claim from a fact passed in.
 */
import type { MeetingLine, MeetingSpeaker } from './boardMeeting'
import type { ContentVariant } from '@engine/story/contentEngine'
import { sayFresh } from './staffMeetingLines'
import { SINK_PLACES, SPLIT_AGAINST, SPLIT_FOR, SPLIT_FRAME } from './scoutSplits'
import { roundWord, type WarRoomRecord } from './scoutFinds'

export type DraftGroupW = 'F' | 'D' | 'G'

/** One kid on the final board, as the club knows him. */
export interface PreDraftProspect {
  playerId: string
  name: string
  position: string
  group: DraftGroupW
  age: number
  /** "London (OHL)" or similar; '' when unknown. */
  club: string
  ourRank: number
  consensusRank: number
  /** Our staff has a real read on him (knowledge over the seen threshold). */
  seen: boolean
  /** Names of OUR scouts who personally watched him. */
  watchedBy: string[]
  /** "38 goals, 81 points in 64 games" — the scoresheet, no fog. */
  statLine?: string
  /** Our projection in words ("top-six forward"), only when seen. */
  role?: string
  /** Combine, when he tested: ranks in the class on each test (1 = best). */
  combine?: { sprintRank: number; strengthRank: number; agilityRank: number; tested: number; riser: boolean; faller: boolean }
  /** OUR interview read, only when we sat down with him. */
  interview?: 'impressive' | 'solid' | 'concerning'
  /** A real current injury ("broken wrist"). */
  injury?: string
  /** Our scouts, having seen plenty of him, do not trust how his body holds up. */
  durability?: boolean
  /** Each area scout's tilt on him (positive = higher than the room). */
  scoutTilt?: Record<string, number>
  /** Two of the scouts in this room far apart on him (scoutSplits.ts): the
   *  high and low man, where each has him on the whole board, and why. */
  split?: { hi: SplitSide; lo: SplitSide; readers: number }
}

/** One end of a split: the scout (a speaker id in this room) and his take. */
export interface SplitSide { speakerId: string; name: string; rank: number; reason: string }

export interface PreDraftPick {
  overall: number
  round: number
  /** Original owner when it came to us in a trade ("via BOS"). */
  via?: string
  /** The trade desk's id for this pick (so "make the call" can load it). */
  pickId?: string
}

/** Who holds each slot, for building a real pick swap. */
export interface PreDraftSlot {
  overall: number
  round: number
  teamId: string
  abbr: string
  pickId: string
}

/** A pick swap the AGM laid out, ready to load into the trade builder. */
export interface PreDraftMove {
  kind: 'up' | 'down'
  label: string
  detail: string
  teamId: string
  teamAbbr: string
  givePicks: string[]
  receivePicks: string[]
}

export interface PreDraftInput {
  draftYear: number
  year: number
  day: number
  headScout: MeetingSpeaker
  /** Area scouts (key = speaker id), with the region they cover. */
  areaScouts: Array<MeetingSpeaker & { region?: string }>
  agm: MeetingSpeaker
  coach: MeetingSpeaker
  picks: PreDraftPick[]
  /** How the lottery treated us, when we were in it. */
  lottery?: { from: number; to: number } | null
  board: PreDraftProspect[]
  /** Under-24 count in the system per group, and how short of target. */
  depth: Record<DraftGroupW, number>
  deficit: Record<DraftGroupW, number>
  /** The coach's system leans to this group. */
  coachLean: DraftGroupW
  /** Pick value on the trade chart for an overall slot (1-based); 0 past the table. */
  slotValues: number[]
  /** Variant ids used in earlier years' war rooms. */
  recentLines?: readonly string[]
  /** Every slot's holder (first rounds at least), for real pick swaps. */
  order?: PreDraftSlot[]
  /** Our club's id, so we never "trade" with ourselves. */
  userTeamId?: string
  /** Each scout's judged record on finds (scoutFinds.warRoomRecord), by speaker
   *  id: a pitch can throw back a find of his that came good, and the head scout
   *  a push that didn't. Absent = nothing judged yet. Additive. */
  records?: Record<string, WarRoomRecord>
}

/** What a GM call in this room does to the club's draft plan. */
export type PreDraftAction =
  | { type: 'none' }
  | { type: 'lock'; ids: string[] }
  | { type: 'boost'; id: string }
  | { type: 'dnd'; id: string }
  | { type: 'sink'; id: string }
  | { type: 'plan'; plan: 'bpa' | 'need'; group?: DraftGroupW }

export interface PreDraftOption {
  id: string
  label: string
  detail: string
  action: PreDraftAction
}

export interface PreDraftItem {
  id: string
  speakerId: string
  title: string
  intro: MeetingLine[]
  replies?: MeetingLine[]
  facts?: string[]
  options: PreDraftOption[]
  defaultOptionId: string
  info?: boolean
}

/** The club's draft-day plan, set in the war room (or by the staff). JSON-safe. */
export interface PreDraftPlan {
  draftYear: number
  /** Locked order at the top of our list: take the first one available. */
  locked: string[]
  /** Moved up our list by a scout's pitch. */
  boosted: string[]
  /** Off our board: never auto-picked, never recommended. */
  dnd: string[]
  /** Moved down our list (the GM sided with the low scout on a split). Additive. */
  sunk?: string[]
  plan: 'bpa' | 'need'
  needGroup?: DraftGroupW
  /** The head scout ran it (the GM skipped the room). */
  delegated: boolean
}

export interface PreDraftBoardRow {
  playerId: string
  name: string
  position: string
  age: number
  club: string
  ourRank: number
  consensusRank: number
  seen: boolean
  watchedBy: string[]
  evidence: string
  /** At our first pick: 'gone' (likely taken before), 'coinflip', 'there'. */
  availability: 'gone' | 'coinflip' | 'there'
  flag?: 'character' | 'medical' | 'unseen'
}

export interface PreDraftScene {
  draftYear: number
  year: number
  day: number
  cast: MeetingSpeaker[]
  hostId: string
  opening: MeetingLine[]
  picksLine: string
  needsLine: string
  board: PreDraftBoardRow[]
  items: PreDraftItem[]
  usedLines: string[]
  /** Trade-up/down swaps the GM can take to the trade desk. */
  moves?: PreDraftMove[]
  /** Every prospect the room may name, so the screen can link each name to his profile (Max, 2026-12-21). */
  named?: Array<{ playerId: string; name: string }>
  /** Who argued for or against which kid in this room (scout credit, scoutFinds.ts). Additive. */
  argued?: Array<{ playerId: string; speakerId: string; side: 'for' | 'against' }>
}

/* ────────────────────────── helpers ────────────────────────── */

const ord = (n: number): string => {
  const v = n % 100
  return `${n}${v >= 11 && v <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
}
const GROUP_WORD: Record<DraftGroupW, string> = { F: 'forward', D: 'defenceman', G: 'goalie' }
const GROUP_PLURAL: Record<DraftGroupW, string> = { F: 'forwards', D: 'defencemen', G: 'goalies' }
const last = (name: string): string => name.split(' ').slice(-1)[0] ?? name

function evidenceOf(p: PreDraftProspect): string {
  const parts: string[] = []
  if (p.watchedBy.length === 0) parts.push('nobody of ours has seen him')
  else parts.push(`seen by ${p.watchedBy.length === 1 ? p.watchedBy[0] : `${p.watchedBy.length} of our scouts`}`)
  if (p.statLine) parts.push(p.statLine)
  if (p.combine) {
    const best = Math.min(p.combine.sprintRank, p.combine.strengthRank, p.combine.agilityRank)
    parts.push(best <= 10 ? `${combineBest(p.combine)} at the combine` : 'tested at the combine')
  }
  if (p.interview) parts.push(`our interview: ${p.interview}`)
  return parts.join(' · ')
}

function flagOf(p: PreDraftProspect, firstPick: number): PreDraftBoardRow['flag'] | undefined {
  if (p.interview === 'concerning') return 'character'
  if (p.injury || p.durability) return 'medical'
  if (!p.seen && p.consensusRank <= firstPick + 4) return 'unseen'
  return undefined
}

function availabilityAt(p: PreDraftProspect, pick: number): PreDraftBoardRow['availability'] {
  if (p.consensusRank < pick - 2) return 'gone'
  if (p.consensusRank <= pick + 2) return 'coinflip'
  return 'there'
}

/** Find the overall slot whose chart value is closest to `v` (for "that's about a 3rd-rounder"). */
function slotNear(values: number[], v: number): number {
  let best = 1
  let gap = Infinity
  values.forEach((x, i) => {
    if (x > 0 && Math.abs(x - v) < gap) { gap = Math.abs(x - v); best = i + 1 }
  })
  return best
}

/* ────────────────────────── the scene ────────────────────────── */

export function buildPreDraftScene(input: PreDraftInput): PreDraftScene {
  const used = new Set<string>()
  const avoid = new Set(input.recentLines ?? [])
  const seed = `${input.draftYear}`
  const say = (pool: ContentVariant[], c: Record<string, string | number | boolean>, key: string, slots: Record<string, string>): string =>
    sayFresh(pool, c, `${seed}:${key}`, slots, avoid, used)

  const hs = input.headScout
  const agm = input.agm
  const coach = input.coach
  const picks = [...input.picks].sort((a, b) => a.overall - b.overall)
  const first = picks[0]
  const firstPick = first?.overall ?? 999
  // The meeting works the kids we can reach: one the public has well ahead of our first pick is gone before we
  // are on the clock (Max, 2026-12-21: a late first-rounder's plan locked three top-five kids). The very top of
  // our list still drives the trade-up talk below.
  const reachable = input.board.filter((p) => availabilityAt(p, firstPick) !== 'gone')
  const board = (reachable.length >= 3 ? reachable : input.board).slice(0, 15)
  const top = board.slice(0, 3)

  // ── opening: our slots, and what the lottery did ──
  const picksLine = picks.length === 0
    ? 'No picks this year'
    : picks.slice(0, 4).map((p) => `${ord(p.overall)} (round ${p.round}${p.via ? `, via ${p.via}` : ''})`).join(', ') + (picks.length > 4 ? `, and ${picks.length - 4} more` : '')
  const lot = input.lottery
  const lotCtx = !lot ? 'none' : lot.to < lot.from ? 'up' : lot.to > lot.from ? 'down' : 'held'
  const opening: MeetingLine[] = [{
    speakerId: hs.id,
    text: picks.length === 0
      ? say(OPEN_NOPICK, {}, 'open', {})
      : say(OPEN_POOL, { lot: lotCtx }, 'open', {
          first: ord(firstPick), from: lot ? ord(lot.from) : '', to: lot ? ord(lot.to) : '',
          n: String(picks.length), year: String(input.draftYear),
        }),
  }]
  const needGroups = (['D', 'F', 'G'] as DraftGroupW[]).filter((g) => input.deficit[g] > 0).sort((a, b) => input.deficit[b] - input.deficit[a])
  const needsLine = needGroups.length === 0
    ? `No position is short in the system (${input.depth.F} forwards, ${input.depth.D} defencemen, ${input.depth.G} goalies under 24)`
    : `Short in the system: ${needGroups.map((g) => `${GROUP_PLURAL[g]} (${input.depth[g]} under 24)`).join(', ')}`

  // The top of our own board stays in view even when it will be gone by our pick (Max, 2026-12-21: our 10th, a
  // franchise goalie, vanished from the room). Marked gone; the room argues and locks only kids we can reach.
  const goneTop = board === input.board ? [] : input.board
    .filter((p) => availabilityAt(p, firstPick) === 'gone' && !board.includes(p))
    .sort((a, b) => a.ourRank - b.ourRank)
    .slice(0, 3)
  const rows: PreDraftBoardRow[] = [...goneTop, ...board].sort((a, b) => a.ourRank - b.ourRank).map((p) => {
    const flag = flagOf(p, firstPick)
    return {
      playerId: p.playerId, name: p.name, position: p.position, age: p.age, club: p.club,
      ourRank: p.ourRank, consensusRank: p.consensusRank, seen: p.seen, watchedBy: p.watchedBy,
      evidence: evidenceOf(p), availability: availabilityAt(p, firstPick), ...(flag ? { flag } : {}),
    }
  })

  const items: PreDraftItem[] = []
  let n = 0
  const nextId = (): string => `pd${n++}`

  // ── 1. the top of the board (head scout) ──
  if (top.length >= 2) {
    const lead = top[0]!
    const facts = top.map((p, i) => `${i + 1}. ${p.name} (${p.position}${p.club ? `, ${p.club}` : ''}) — ${evidenceOf(p)}`)
    const reach = availabilityAt(lead, firstPick)
    const text = say(TOP_POOL, { reach }, 'top', {
      name: lead.name, last: last(lead.name), role: lead.role ?? 'a real player', first: ord(firstPick),
      cons: ord(lead.consensusRank),
    })
    const coachLine = lead.group === input.coachLean
      ? say(TOP_COACH_FOR, {}, 'topc', { last: last(lead.name), group: GROUP_WORD[lead.group] })
      : say(TOP_COACH_SHRUG, {}, 'topc', { last: last(lead.name), group: GROUP_WORD[input.coachLean] })
    items.push({
      id: nextId(),
      speakerId: hs.id,
      title: 'The top of our board',
      intro: [{ speakerId: hs.id, text }],
      replies: coachLine ? [{ speakerId: coach.id, text: coachLine }] : [],
      facts,
      options: [
        { id: 'lock', label: `Lock our top ${top.length} in this order`, detail: `On draft day, take the first of ${top.map((p) => last(p.name)).join(', ')} still there`, action: { type: 'lock', ids: top.map((p) => p.playerId) } },
        { id: 'leadOnly', label: `Lock ${last(lead.name)} only`, detail: `If ${lead.name} is there, he's the pick; otherwise the board decides`, action: { type: 'lock', ids: [lead.playerId] } },
        { id: 'open', label: 'Keep the board open', detail: 'No locks; we pick off the board as it falls', action: { type: 'none' } },
      ],
      defaultOptionId: 'lock',
    })
  }

  // ── 2. the area scouts push their guys (only kids they watched) ──
  const argued: NonNullable<PreDraftScene['argued']> = []
  const pitched = new Set(top.map((p) => p.playerId))
  for (const sc of input.areaScouts.slice(0, 3)) {
    const theirs = board
      .filter((p) => !pitched.has(p.playerId) && p.watchedBy.includes(sc.name) && (p.scoutTilt?.[sc.id] ?? 0) > 2)
      .sort((a, b) => (b.scoutTilt?.[sc.id] ?? 0) - (a.scoutTilt?.[sc.id] ?? 0))[0]
    if (!theirs) continue
    pitched.add(theirs.playerId)
    const ahead = board.find((p) => p.ourRank < theirs.ourRank && p.ourRank >= Math.max(1, theirs.ourRank - 4) && !pitched.has(p.playerId)) ?? board[Math.max(0, theirs.ourRank - 3)]
    const hasCombine = !!theirs.combine && Math.min(theirs.combine.sprintRank, theirs.combine.strengthRank, theirs.combine.agilityRank) <= 8
    const hasStats = !!theirs.statLine
    const text = say(PITCH_POOL, { hasStats, hasCombine, interview: theirs.interview === 'impressive' }, `pitch:${theirs.playerId}`, {
      name: theirs.name, last: last(theirs.name), stats: theirs.statLine ?? '', region: sc.region ?? 'my area',
      rank: ord(theirs.ourRank), combine: theirs.combine ? `${combineBest(theirs.combine)} at the combine` : '',
    })
    // The counter: the honest reason he is not higher (consensus, fog, the combine, size of the sample).
    const conKind = theirs.watchedBy.length <= 1 ? 'thin' : theirs.combine?.faller ? 'faller' : theirs.consensusRank > theirs.ourRank + 5 ? 'consensus' : 'value'
    const con = say(PITCH_CON, { con: conKind }, `con:${theirs.playerId}`, {
      last: last(theirs.name), cons: ord(theirs.consensusRank), scout: sc.name.split(' ')[0] ?? sc.name,
    })
    // His record, when the save has judged one: the find he throws back, or the
    // push the head scout throws back at him.
    const rec = input.records?.[sc.id]
    const intro: MeetingLine[] = [{ speakerId: sc.id, text }]
    const replies: MeetingLine[] = con ? [{ speakerId: hs.id, text: con }] : []
    if (rec?.hit) {
      const how = rec.hit.how !== 'found' ? rec.hit.how : rec.hit.round ? 'foundRound' : 'found'
      const back = say(FIND_BACK_POOL, { how }, `fb:${sc.id}`, {
        other: last(rec.hit.other), round: rec.hit.round ? roundWord(rec.hit.round) : '', stat: rec.hit.stat, Stat: capFirst(rec.hit.stat),
      })
      if (back) intro.push({ speakerId: sc.id, text: back })
    } else if (rec?.miss) {
      const back = say(MISS_BACK_POOL, {}, `mb:${sc.id}`, {
        other: last(rec.miss.other), stat: rec.miss.stat, Stat: capFirst(rec.miss.stat), first: sc.name.split(' ')[0] ?? sc.name,
      })
      if (back) replies.push({ speakerId: hs.id, text: back })
    }
    argued.push({ playerId: theirs.playerId, speakerId: sc.id, side: 'for' })
    items.push({
      id: nextId(),
      speakerId: sc.id,
      title: `${sc.name.split(' ').slice(-1)[0]}'s guy: ${theirs.name}`,
      intro,
      replies,
      facts: [`Our ${ord(theirs.ourRank)}, the public lists ${ord(theirs.consensusRank)}`, evidenceOf(theirs), ...(rec ? [`${last(sc.name)}'s record: ${rec.line.split('. ')[0]!.replace(/\.$/, '')}`] : [])],
      options: [
        { id: 'boost', label: `Move ${last(theirs.name)} up our list`, detail: ahead ? `${theirs.name} goes ahead of ${ahead.name} on draft day` : `${theirs.name} moves up our list`, action: { type: 'boost', id: theirs.playerId } },
        { id: 'hold', label: 'Leave him where he is', detail: 'The board stays as the staff built it', action: { type: 'none' } },
      ],
      defaultOptionId: 'hold',
    })
    if (items.length >= 4) break
  }

  // ── 2b. where the room splits: two scouts far apart on a kid we can reach ──
  const split = board
    .filter((p) => !pitched.has(p.playerId) && p.split && availabilityAt(p, firstPick) !== 'gone')
    .sort((a, b) => (b.split!.lo.rank - b.split!.hi.rank) - (a.split!.lo.rank - a.split!.hi.rank) || a.ourRank - b.ourRank)[0]
  if (split?.split) {
    const { hi, lo, readers } = split.split
    pitched.add(split.playerId)
    argued.push({ playerId: split.playerId, speakerId: hi.speakerId, side: 'for' }, { playerId: split.playerId, speakerId: lo.speakerId, side: 'against' })
    const kid = last(split.name)
    const frame = say(SPLIT_FRAME, { many: readers > 2 }, `spf:${split.playerId}`, { last: kid, n: String(readers), room: ord(split.ourRank) })
    items.push({
      id: nextId(),
      speakerId: hi.speakerId,
      title: `Where we split: ${split.name}`,
      intro: [{ speakerId: hi.speakerId, text: say(SPLIT_FOR, {}, `spa:${split.playerId}`, { last: kid, rank: ord(hi.rank), reason: hi.reason }) }],
      replies: [
        { speakerId: lo.speakerId, text: say(SPLIT_AGAINST, {}, `spb:${split.playerId}`, { last: kid, rank: ord(lo.rank), reason: lo.reason, hi: hi.name.split(' ')[0] ?? hi.name }) },
        ...(frame ? [{ speakerId: hs.id === hi.speakerId || hs.id === lo.speakerId ? (input.agm.id) : hs.id, text: frame }] : []),
      ],
      facts: [`${last(hi.name)} has him ${ord(hi.rank)}, ${last(lo.name)} ${ord(lo.rank)}; our board ${ord(split.ourRank)}, the public ${ord(split.consensusRank)}`, evidenceOf(split)],
      options: [
        { id: 'hi', label: `Go with ${last(hi.name)}`, detail: `${split.name} moves up our list`, action: { type: 'boost', id: split.playerId } },
        { id: 'lo', label: `Go with ${last(lo.name)}`, detail: `${split.name} drops ${SINK_PLACES} places on our list`, action: { type: 'sink', id: split.playerId } },
        { id: 'room', label: 'Leave it to the room', detail: `He stays ${ord(split.ourRank)}, where the scouts' reads average out`, action: { type: 'none' } },
      ],
      defaultOptionId: 'room',
    })
  }

  // ── 2c. sleepers: kids our scouts rate well above the public, there at one of our later picks ──
  // (Max, 2026-12-21: the room highlights the sleepers it found, without walking every round.) Only kids we
  // have really seen, out of reach of the first pick, and still 'there' (not a coin flip) at the pick named.
  const sleepers = input.board
    .filter((p) => p.seen && !pitched.has(p.playerId) && p.consensusRank - p.ourRank >= SLEEPER_GAP && p.consensusRank > firstPick + 2)
    .map((p) => ({ p, at: [...picks].reverse().find((k) => k.overall > firstPick && availabilityAt(p, k.overall) === 'there') }))
    .filter((x): x is { p: PreDraftProspect; at: PreDraftPick } => !!x.at)
    .sort((a, b) => (b.p.consensusRank - b.p.ourRank) - (a.p.consensusRank - a.p.ourRank) || a.p.ourRank - b.p.ourRank)
    .slice(0, 3)
  if (sleepers.length > 0) {
    const top = sleepers[0]!
    for (const s of sleepers) pitched.add(s.p.playerId)
    items.push({
      id: nextId(),
      speakerId: hs.id,
      title: sleepers.length === 1 ? `A sleeper: ${top.p.name}` : 'Sleepers',
      intro: [{ speakerId: hs.id, text: say(SLEEPER_POOL, {}, `slp:${top.p.playerId}`, { last: last(top.p.name), rank: ord(top.p.consensusRank), ours: ord(top.p.ourRank), pick: ord(top.at.overall) }) }],
      facts: sleepers.map((s) => `${s.p.name}: the public ${ord(s.p.consensusRank)}, our board ${ord(s.p.ourRank)}${s.p.statLine ? `, ${s.p.statLine}` : ''}; our ${ord(s.at.overall)} should still get him`),
      options: [
        ...sleepers.map((s) => ({ id: `slp:${s.p.playerId}`, label: `Move ${last(s.p.name)} up our list`, detail: `${s.p.name} goes higher on our board for draft day`, action: { type: 'boost', id: s.p.playerId } as PreDraftAction })),
        { id: 'hold', label: 'Leave the board as it is', detail: 'The staff takes them where they sit on our list', action: { type: 'none' } },
      ],
      defaultOptionId: 'hold',
    })
  }

  // ── 3. red flags (character, medical, a top name we never saw) ──
  // When most of the board is unseen, that is one honest admission about the
  // department's year, not a string of per-player flags.
  const unseenCount = board.filter((p) => !p.seen).length
  const coverageGap = board.length > 0 && unseenCount >= Math.ceil(board.length * 0.6)
  if (coverageGap) {
    items.push({
      id: nextId(),
      speakerId: hs.id,
      title: 'What we didn\'t see',
      intro: [{ speakerId: hs.id, text: say(COVERAGE_GAP, {}, 'gap', { n: String(unseenCount), of: String(board.length) }) }],
      facts: [`${unseenCount} of our top ${board.length} have no read from our own scouts`],
      options: [],
      defaultOptionId: '',
      info: true,
    })
  }
  let flags = 0
  for (const p of board) {
    if (flags >= 2) break
    const flag = flagOf(p, firstPick)
    if (!flag) continue
    if (flag === 'unseen' && coverageGap) continue
    if (availabilityAt(p, firstPick) === 'gone' && flag === 'unseen') continue
    flags++
    const pool = flag === 'character' ? FLAG_CHAR : flag === 'medical' ? FLAG_MED : FLAG_UNSEEN
    const text = say(pool, { injured: !!p.injury }, `flag:${p.playerId}`, {
      name: p.name, last: last(p.name), injury: p.injury ?? '', rank: ord(p.ourRank), cons: ord(p.consensusRank),
    })
    const speaker = flag === 'unseen' ? hs.id : flag === 'character' ? (input.areaScouts[0]?.id ?? hs.id) : hs.id
    items.push({
      id: nextId(),
      speakerId: speaker,
      title: flag === 'character' ? `A question about ${p.name}` : flag === 'medical' ? `${p.name}'s health` : `We never saw ${p.name}`,
      intro: [{ speakerId: speaker, text }],
      facts: [evidenceOf(p)],
      options: [
        { id: 'dnd', label: 'Take him off our board', detail: `${p.name} won't be picked or recommended on draft day`, action: { type: 'dnd', id: p.playerId } },
        { id: 'keep', label: 'Keep him on the board', detail: 'He stays where the staff has him', action: { type: 'none' } },
      ],
      defaultOptionId: 'keep',
    })
  }

  // ── 4. the plan (AGM, with the coach's lean) ──
  const need = needGroups.sort((a, b) => input.deficit[b] - input.deficit[a])[0]
  if (picks.length > 0) {
    const text = need
      ? say(PLAN_NEED, {}, 'plan', { group: GROUP_PLURAL[need], count: String(input.depth[need]) })
      : say(PLAN_BPA, {}, 'plan', {})
    const coachSays = need && need === input.coachLean
      ? say(PLAN_COACH, { agree: true }, 'planc', { group: GROUP_PLURAL[need] })
      : say(PLAN_COACH, { agree: false }, 'planc', { group: GROUP_PLURAL[input.coachLean] })
    items.push({
      id: nextId(),
      speakerId: agm.id,
      title: 'How we pick',
      intro: [{ speakerId: agm.id, text }],
      replies: coachSays ? [{ speakerId: coach.id, text: coachSays }] : [],
      facts: [needsLine],
      options: [
        { id: 'bpa', label: 'Best player available', detail: 'Take the highest name left on our board, any position', action: { type: 'plan', plan: 'bpa' } },
        ...(need ? [{ id: 'need', label: `Lean to ${GROUP_PLURAL[need]}`, detail: `When it's close, take the ${GROUP_WORD[need]}`, action: { type: 'plan', plan: 'need', group: need } as PreDraftAction }] : []),
      ],
      defaultOptionId: 'bpa',
    })
  }

  // ── 5. the trade chart (AGM, info), with the calls ready to make ──
  const moves: PreDraftMove[] = []
  if (first && input.slotValues.length > 0) {
    const v = (o: number): number => input.slotValues[o - 1] ?? 0
    const facts: string[] = []
    const slotAt = (o: number): PreDraftSlot | undefined => input.order?.find((x) => x.overall === o)
    const uid = input.userTeamId
    // The trade-up target: the best kid ranked out of our reach whom our other picks can pay to go and get
    // (Max, 2026-12-21). Nobody covered: the cheapest jump, so the fact says what it would take.
    const coverFor = (rank: number) => {
      const cost = v(Math.max(1, rank - 1)) - v(firstPick)
      return picks.slice(1).find((p) => v(p.overall) >= cost * 0.9)
    }
    const ahead = input.board
      .filter((p) => p.consensusRank >= 1 && p.consensusRank < firstPick - 1)
      .sort((a, b) => a.consensusRank - b.consensusRank)
    const lead = ahead.find((p) => coverFor(p.consensusRank)) ?? ahead[ahead.length - 1]
    if (lead) {
      const target = Math.max(1, lead.consensusRank - 1)
      const covering = coverFor(lead.consensusRank)
      facts.push(`Up to ${ord(target)} for ${last(lead.name)}: ${covering ? `our ${ord(covering.overall)} on top of the ${ord(firstPick)} covers it on the chart` : `none of our other picks covers the gap on the chart`}`)
      const there = slotAt(target)
      if (covering && there && there.teamId !== uid && first.pickId && covering.pickId) {
        moves.push({
          kind: 'up', teamId: there.teamId, teamAbbr: there.abbr,
          label: `Call ${there.abbr} about ${ord(target)}`,
          detail: `Our ${ord(firstPick)} and ${ord(covering.overall)} for their ${ord(target)}`,
          givePicks: [first.pickId, covering.pickId], receivePicks: [there.pickId],
        })
      }
    }
    const down = Math.min(firstPick + 6, input.slotValues.length)
    if (down > firstPick) {
      const gain = v(firstPick) - v(down)
      const like = slotNear(input.slotValues, gain)
      facts.push(`Down to ${ord(down)}: the chart says we'd get back about the value of the ${ord(like)} pick`)
      const there = slotAt(down)
      if (there && there.teamId !== uid && first.pickId) {
        // The sweetener: their pick closest to the gap on the chart.
        const theirs = (input.order ?? []).filter((x) => x.teamId === there.teamId && x.overall > down)
        const sweet = theirs.sort((a, b) => Math.abs(v(a.overall) - gain) - Math.abs(v(b.overall) - gain))[0]
        moves.push({
          kind: 'down', teamId: there.teamId, teamAbbr: there.abbr,
          label: `Call ${there.abbr} about moving back to ${ord(down)}`,
          detail: `Our ${ord(firstPick)} for their ${ord(down)}${sweet ? ` and ${ord(sweet.overall)}` : ''}`,
          givePicks: [first.pickId], receivePicks: [there.pickId, ...(sweet ? [sweet.pickId] : [])],
        })
      }
    }
    if (facts.length > 0) {
      items.push({
        id: nextId(),
        speakerId: agm.id,
        title: 'If we move',
        intro: [{ speakerId: agm.id, text: say(TRADE_POOL, {}, 'trade', { first: ord(firstPick) }) }],
        facts,
        options: [],
        defaultOptionId: '',
        info: true,
      })
    }
  }

  return {
    draftYear: input.draftYear,
    year: input.year,
    day: input.day,
    cast: [hs, ...input.areaScouts, agm, coach],
    hostId: hs.id,
    opening,
    picksLine,
    needsLine,
    board: rows,
    items,
    usedLines: [...used],
    ...(moves.length ? { moves } : {}),
    named: input.board.map((p) => ({ playerId: p.playerId, name: p.name })),
    ...(argued.length ? { argued } : {}),
  }
}

const capFirst = (s: string): string => (s.length > 0 ? s[0]!.toUpperCase() + s.slice(1) : s)

/** His best combine test in words. Ranks arrive as the WORST place he could
 *  hold with ties counted ("top 4"), so a shared score is never called 1st. */
function combineBest(c: NonNullable<PreDraftProspect['combine']>): string {
  const best = Math.min(c.sprintRank, c.strengthRank, c.agilityRank)
  const test = best === c.sprintRank ? 'sprint' : best === c.strengthRank ? 'strength test' : 'agility test'
  return best === 1 ? `the best ${test}` : `top ${best} in the ${test}`
}

/** The plan the staff sets when the GM skips the room: their defaults. */
export function delegatedPreDraftChoices(scene: PreDraftScene): Record<string, string> {
  return Object.fromEntries(scene.items.filter((i) => !i.info).map((i) => [i.id, i.defaultOptionId]))
}

/** Fold the chosen options into the club's draft plan. */
export function applyPreDraftChoices(scene: PreDraftScene, choices: Record<string, string>, delegated: boolean): { plan: PreDraftPlan; receipts: string[] } {
  const plan: PreDraftPlan = { draftYear: scene.draftYear, locked: [], boosted: [], dnd: [], plan: 'bpa', delegated }
  const receipts: string[] = []
  const nameOf = new Map(scene.board.map((r) => [r.playerId, r.name]))
  for (const it of scene.items) {
    if (it.info) continue
    const opt = it.options.find((o) => o.id === (choices[it.id] ?? it.defaultOptionId))
    if (!opt) continue
    const a = opt.action
    switch (a.type) {
      case 'lock':
        plan.locked = a.ids
        receipts.push(`Locked: ${a.ids.map((id) => nameOf.get(id) ?? '?').join(', ')}.`)
        break
      case 'boost':
        plan.boosted.push(a.id)
        receipts.push(`${nameOf.get(a.id) ?? 'He'} moves up our list.`)
        break
      case 'dnd':
        plan.dnd.push(a.id)
        receipts.push(`${nameOf.get(a.id) ?? 'He'} is off our board.`)
        break
      case 'sink':
        plan.sunk = [...(plan.sunk ?? []), a.id]
        receipts.push(`${nameOf.get(a.id) ?? 'He'} drops down our list.`)
        break
      case 'plan':
        plan.plan = a.plan
        if (a.group) plan.needGroup = a.group
        receipts.push(a.plan === 'bpa' ? 'Plan: best player available.' : `Plan: lean to ${GROUP_PLURAL[a.group ?? 'F']} when it's close.`)
        break
      case 'none':
        break
    }
  }
  // A man taken off the board can't stay locked.
  plan.locked = plan.locked.filter((id) => !plan.dnd.includes(id))
  return { plan, receipts }
}

/**
 * Draft day reads the plan: our board order, with the war room's calls
 * applied. Locked names first (in order), then the board with boosted men up
 * five places and a need lean worth three, never a man off the board.
 * `boardRank` is our scouts' rank (lower = better); unranked men sort last.
 */
export function planOrder<T extends { id: string; boardRank: number; group: DraftGroupW }>(cands: T[], plan: PreDraftPlan | null): T[] {
  if (!plan) return [...cands].sort((a, b) => a.boardRank - b.boardRank)
  const dnd = new Set(plan.dnd)
  const live = cands.filter((c) => !dnd.has(c.id))
  const lockIdx = new Map(plan.locked.map((id, i) => [id, i]))
  const boosted = new Set(plan.boosted)
  const sunk = new Set(plan.sunk ?? [])
  const key = (c: T): number => {
    const li = lockIdx.get(c.id)
    if (li !== undefined) return -1000 + li
    let k = c.boardRank
    if (boosted.has(c.id)) k -= 5
    if (sunk.has(c.id)) k += SINK_PLACES
    if (plan.plan === 'need' && plan.needGroup && c.group === plan.needGroup) k -= 3
    return k
  }
  return live.sort((a, b) => key(a) - key(b) || a.boardRank - b.boardRank)
}

/* ────────────────────────── the room's words ────────────────────────── */

const OPEN_POOL: ContentVariant[] = [
  { id: 'pd.op.up.1', conditions: { lot: 'up' }, text: `The balls bounced our way: {from} to {to}. That changes who we're talking about this morning. Here's the board.` },
  { id: 'pd.op.up.2', conditions: { lot: 'up' }, text: `We jumped from {from} to {to} in the lottery. Let's make it count. Final board, top down.` },
  { id: 'pd.op.up.3', conditions: { lot: 'up' }, text: `{to} overall instead of {from}. I've re-cut the board around that. Here it is.` },
  { id: 'pd.op.dn.1', conditions: { lot: 'down' }, text: `The lottery cost us, {from} to {to}. Some of the names we liked are gone. Here's who's left at our spot.` },
  { id: 'pd.op.dn.2', conditions: { lot: 'down' }, text: `We slid from {from} to {to}. That's the hand. Here's the board for it.` },
  { id: 'pd.op.dn.3', conditions: { lot: 'down' }, text: `{to} now, not {from}. We work with it. Final board.` },
  { id: 'pd.op.h.1', conditions: { lot: 'held' }, text: `We held at {to} in the lottery. Here's the final board, and who we think is there.` },
  { id: 'pd.op.h.2', conditions: { lot: 'held' }, text: `{to} overall, as the standings had it. Let's go through who we take.` },
  { id: 'pd.op.h.3', conditions: { lot: 'held' }, text: `No movement for us in the draw, so we pick {to}. Board's up.` },
  { id: 'pd.op.n.1', conditions: { lot: 'none' }, text: `We pick {first}, {n} picks in all. This is the last time we get to argue about it. Here's the board.` },
  { id: 'pd.op.n.2', conditions: { lot: 'none' }, text: `Final board for {year}. First pick is {first}. Let's hear it.` },
  { id: 'pd.op.n.3', conditions: { lot: 'none' }, text: `A year of driving to rinks comes down to this room. We're at {first}. Here's the board.` },
]

const OPEN_NOPICK: ContentVariant[] = [
  { id: 'pd.op.np.1', text: `We don't pick this year. The board still matters if the AGM finds us a way in.` },
  { id: 'pd.op.np.2', text: `No picks. I want the board right anyway, in case a deal comes up on the floor.` },
  { id: 'pd.op.np.3', text: `We're not on the clock this year, but the list is the list. Here it is.` },
]

const TOP_POOL: ContentVariant[] = [
  { id: 'pd.top.g.1', conditions: { reach: 'gone' }, text: `{name} is our top guy, and he won't get to {first}. The public has him {cons}. If we want him, we have to go get him.` },
  { id: 'pd.top.g.2', conditions: { reach: 'gone' }, text: `{last} is first on our board. Realistically he's gone before {first}, so the real question is who's behind him.` },
  { id: 'pd.top.g.3', conditions: { reach: 'gone' }, text: `We have {name} at the top. Every list has him early. Plan for him being gone.` },
  { id: 'pd.top.c.1', conditions: { reach: 'coinflip' }, text: `{name} is our first name and he could be there at {first}. Coin flip. I want him locked if he is.` },
  { id: 'pd.top.c.2', conditions: { reach: 'coinflip' }, text: `Top of our board is {name}. The public has him {cons}, right around us. If he's there, we don't overthink it.` },
  { id: 'pd.top.c.3', conditions: { reach: 'coinflip' }, text: `{last} could fall to us. If he does, that's the pick, and I'd want that settled before the floor gets loud.` },
  { id: 'pd.top.t.1', conditions: { reach: 'there' }, text: `{name} is our top guy and the public has him {cons}. We think he's {role}. He should be there at {first}.` },
  { id: 'pd.top.t.2', conditions: { reach: 'there' }, text: `We're higher on {last} than anyone. The lists have him {cons}. He's {role} for us, and we can get him at {first}.` },
  { id: 'pd.top.t.3', conditions: { reach: 'there' }, text: `{name}. We have him first, the public has him {cons}. If we believe our own work, he's the pick.` },
]

const TOP_COACH_FOR: ContentVariant[] = [
  { id: 'pd.tc.f.1', text: `A {group} who plays like that fits what we do. I'm in on {last}.` },
  { id: 'pd.tc.f.2', text: `I've watched the {last} tape. I'd find him minutes in three years.` },
  { id: 'pd.tc.f.3', text: `That's the kind of {group} I want coming through.` },
]
const TOP_COACH_SHRUG: ContentVariant[] = [
  { id: 'pd.tc.s.1', text: `I'd want a {group} somewhere in this, but I won't argue with the top of the list.` },
  { id: 'pd.tc.s.2', text: `Fine by me. Get me a {group} later and we're square.` },
  { id: 'pd.tc.s.3', text: `He's not what I'd build around, but the board's the board.` },
]

const PITCH_POOL: ContentVariant[] = [
  { id: 'pd.p.1', text: `I've had eyes on {name} all year. We have him {rank}. He's better than that.` },
  { id: 'pd.p.2', text: `{last} is the one I'd bang the table for. I've seen enough of him to be sure.` },
  { id: 'pd.p.3', text: `I'll say it once: {name} goes higher than {rank} on somebody's list, and I'd rather it was ours.` },
  { id: 'pd.p.s.1', conditions: { hasStats: true }, text: `{name}: {stats}. I watched most of it. He's not a {rank} pick, he's higher.` },
  { id: 'pd.p.s.2', conditions: { hasStats: true }, text: `{stats} for {last}. I was there for plenty of it. Move him up.` },
  { id: 'pd.p.s.3', conditions: { hasStats: true }, text: `Look at the line on {last}: {stats}. I've seen him every way you can see a kid. I want him higher.` },
  { id: 'pd.p.c.1', conditions: { hasStats: true, hasCombine: true }, text: `{name} put up {stats}, then {combine}. I don't know what else he has to do.` },
  { id: 'pd.p.c.2', conditions: { hasStats: true, hasCombine: true }, text: `{stats}, and {combine}. {last} is the kid I'd go to the wall for.` },
  { id: 'pd.p.c.3', conditions: { hasStats: true, hasCombine: true }, text: `{last} has done it on the ice ({stats}) and in the gym ({combine}). We've got him too low.` },
  { id: 'pd.p.i.1', conditions: { hasStats: true, interview: true }, text: `{stats} for {name}, and he was the best kid we had in the interview room. Character and production. Move him up.` },
  { id: 'pd.p.i.2', conditions: { hasStats: true, interview: true }, text: `We had {last} in the interview room and he was impressive. Add {stats} and tell me he's a {rank} pick.` },
  { id: 'pd.p.i.3', conditions: { hasStats: true, interview: true }, text: `{last}: {stats}, and he impressed in our room. That's the guy.` },
]

/** A scout's own find, thrown back while he pitches (scoutFinds.ts). ctx: how
 *  (foundRound = he filed first and the kid went after the first round; found;
 *  pushed = he had him well above the book; argued = he stood up for him in
 *  an earlier war room). Slots: {other} surname, {round}
 *  "the fifth", {stat}/{Stat} "212 games in the league". */
const FIND_BACK_POOL: ContentVariant[] = [
  { id: 'pd.fb.r.1', conditions: { how: 'foundRound' }, text: `I found {other} in {round}. {Stat} now.` },
  { id: 'pd.fb.r.2', conditions: { how: 'foundRound' }, text: `{other} went in {round}, and I was on him before anybody. {Stat}.` },
  { id: 'pd.fb.r.3', conditions: { how: 'foundRound' }, text: `Nobody wanted {other} until {round}. I filed on him first. He's got {stat} now.` },
  { id: 'pd.fb.f.1', conditions: { how: 'found' }, text: `I had {other} before anybody. {Stat} now.` },
  { id: 'pd.fb.f.2', conditions: { how: 'found' }, text: `{other} was my find. {Stat}.` },
  { id: 'pd.fb.f.3', conditions: { how: 'found' }, text: `Remember who filed on {other} first? {Stat} now.` },
  { id: 'pd.fb.p.1', conditions: { how: 'pushed' }, text: `Last time I pushed this hard it was {other}. {Stat}.` },
  { id: 'pd.fb.p.2', conditions: { how: 'pushed' }, text: `I had {other} way above the book too. He's got {stat} now.` },
  { id: 'pd.fb.p.3', conditions: { how: 'pushed' }, text: `Same as {other}. Everybody had him lower. {Stat} now.` },
  { id: 'pd.fb.a.1', conditions: { how: 'argued' }, text: `I stood up for {other} in this room. {Stat} now.` },
  { id: 'pd.fb.a.2', conditions: { how: 'argued' }, text: `You heard me on {other}. He's got {stat} now.` },
  { id: 'pd.fb.a.3', conditions: { how: 'argued' }, text: `I made the case for {other} at this table. {Stat}.` },
]

/** The head scout throws a scout's busted push back at him. Slots: {other},
 *  {first} the scout's first name, {stat}/{Stat} "never played a game in the league". */
const MISS_BACK_POOL: ContentVariant[] = [
  { id: 'pd.mb.1', text: `You said the same about {other}, {first}. He {stat}.` },
  { id: 'pd.mb.2', text: `Last time you banged the table it was {other}. He {stat}.` },
  { id: 'pd.mb.3', text: `{first}, we went down this road with {other}. He {stat}.` },
  { id: 'pd.mb.4', text: `I remember {other}. You had him way up, and he {stat}.` },
]

const PITCH_CON: ContentVariant[] = [
  { id: 'pd.c.t.1', conditions: { con: 'thin' }, text: `{scout}'s the only one of us who's seen him. I want a second set of eyes before he jumps the list.` },
  { id: 'pd.c.t.2', conditions: { con: 'thin' }, text: `One scout's read. Good scout, but one read.` },
  { id: 'pd.c.t.3', conditions: { con: 'thin' }, text: `I've only got {scout}'s reports on him. That's the problem, not the player.` },
  { id: 'pd.c.f.1', conditions: { con: 'faller' }, text: `He tested poorly at the combine. Everybody in the league saw that.` },
  { id: 'pd.c.f.2', conditions: { con: 'faller' }, text: `The combine didn't help him. I'd want to know why before we move him.` },
  { id: 'pd.c.f.3', conditions: { con: 'faller' }, text: `{last} slid after the combine, on our list and everybody else's.` },
  { id: 'pd.c.c.1', conditions: { con: 'consensus' }, text: `The public has him {cons}. If we take him early we're wrong or we're early, and early costs a pick.` },
  { id: 'pd.c.c.2', conditions: { con: 'consensus' }, text: `Every list has him around {cons}. He'll be there later.` },
  { id: 'pd.c.c.3', conditions: { con: 'consensus' }, text: `He's {cons} on the lists. We can get him without spending the pick on him.` },
  { id: 'pd.c.v.1', conditions: { con: 'value' }, text: `I like him. I like the guys ahead of him more.` },
  { id: 'pd.c.v.2', conditions: { con: 'value' }, text: `Fair case. The board has him where the work puts him.` },
  { id: 'pd.c.v.3', conditions: { con: 'value' }, text: `I've got no argument against him, just for the names in front.` },
]

const FLAG_CHAR: ContentVariant[] = [
  { id: 'pd.fc.1', text: `I have to raise {name}. Our interview with him went badly, and everyone who sat in came out with the same read.` },
  { id: 'pd.fc.2', text: `{last} talks a good game on the ice. In our room, he didn't. I'm not comfortable.` },
  { id: 'pd.fc.3', text: `We sat down with {name} and came out worried. I'd want that on the record before we take him.` },
]
const FLAG_MED: ContentVariant[] = [
  { id: 'pd.fm.i.1', conditions: { injured: true }, text: `{name} is hurt right now: {injury}. I can't tell you how he comes back from it.` },
  { id: 'pd.fm.i.2', conditions: { injured: true }, text: `{last} comes into the draft with {injury}. That's a risk at our spot.` },
  { id: 'pd.fm.i.3', conditions: { injured: true }, text: `Medical on {name}: {injury}. We'd be drafting the recovery as much as the player.` },
  { id: 'pd.fm.d.1', conditions: { injured: false }, text: `We've seen a lot of {name}, and our guys don't trust how his body holds up.` },
  { id: 'pd.fm.d.2', conditions: { injured: false }, text: `{last} plays hard and gets hurt doing it. Our people have seen it all year.` },
  { id: 'pd.fm.d.3', conditions: { injured: false }, text: `I like {name} the player. I'm worried about {name} the body.` },
]
const FLAG_UNSEEN: ContentVariant[] = [
  { id: 'pd.fu.1', text: `Honest answer on {name}: nobody in this room has seen him enough. The lists have him {cons}. We'd be drafting their read, not ours.` },
  { id: 'pd.fu.2', text: `{last} is a hole in our coverage. He's {cons} publicly and we have nothing of our own on him.` },
  { id: 'pd.fu.3', text: `I can't give you a read on {name}. We didn't get there. That's on us, but I won't pretend.` },
]

const COVERAGE_GAP: ContentVariant[] = [
  { id: 'pd.cg.1', text: `I'll be straight with you: {n} of our top {of} nobody in this department has seen enough. Past the names we know, we're drafting off the public lists.` },
  { id: 'pd.cg.2', text: `Our coverage didn't reach this class. {n} of the top {of} are other people's reads, not ours.` },
  { id: 'pd.cg.3', text: `Most of this board is the public book: {n} of {of} we never got eyes on. Next year that changes.` },
]

const PLAN_NEED: ContentVariant[] = [
  { id: 'pd.pn.1', text: `We have {count} {group} under 24 in the whole system. I'd lean that way when it's close.` },
  { id: 'pd.pn.2', text: `The depth chart says {group}: {count} in the pipeline. Best available, but break ties toward them.` },
  { id: 'pd.pn.3', text: `If two names are even, I want the one that fills a hole. Right now that's {group}, with {count} coming.` },
]
const PLAN_BPA: ContentVariant[] = [
  { id: 'pd.pb.1', text: `No position is short. Take the best player on the board, every pick.` },
  { id: 'pd.pb.2', text: `The pipeline is balanced. I don't want us reaching for a position.` },
  { id: 'pd.pb.3', text: `Best available. We're not thin anywhere that a draft pick fixes in time.` },
]
const PLAN_COACH: ContentVariant[] = [
  { id: 'pd.pc.a.1', conditions: { agree: true }, text: `Agreed. I could use more {group} coming through.` },
  { id: 'pd.pc.a.2', conditions: { agree: true }, text: `Same page. {group} first when it's close.` },
  { id: 'pd.pc.a.3', conditions: { agree: true }, text: `That suits how we play. Get me {group}.` },
  { id: 'pd.pc.d.1', conditions: { agree: false }, text: `My system eats {group}. Keep that in mind when it's close.` },
  { id: 'pd.pc.d.2', conditions: { agree: false }, text: `I'll always take {group}. But a kid is four years away, so it's your call.` },
  { id: 'pd.pc.d.3', conditions: { agree: false }, text: `For what it's worth, I want {group}. I know that's not what the board says.` },
]
/** How many places ahead of the public our board must have a kid before the room calls him a sleeper. */
const SLEEPER_GAP = 12

const SLEEPER_POOL: ContentVariant[] = [
  { id: 'pd.slp.1', text: `{last} is the one I'd sit on. The public has him {rank}, we have him {ours}, and he should still be there at {pick}.` },
  { id: 'pd.slp.2', text: `Write down {last}. Nobody's talking about him, and he'll be around at {pick}. We have him {ours}.` },
  { id: 'pd.slp.3', text: `The lists have {last} at {rank}. Ours has him {ours}. That's a kid we can take at {pick}.` },
  { id: 'pd.slp.4', text: `Be patient and {last} comes to us at {pick}. The public has him {rank}. I think they're wrong.` },
  { id: 'pd.slp.5', text: `{last} won't go where the lists say. We have him {ours}, and {pick} should still get him.` },
]

const TRADE_POOL: ContentVariant[] = [
  { id: 'pd.tr.1', text: `If we want to move off {first}, here's what the chart says it costs, both ways.` },
  { id: 'pd.tr.2', text: `I've run the numbers on moving from {first}. The desk is open if you want to make a call.` },
  { id: 'pd.tr.3', text: `Two ways out of {first}, and what each one costs on the chart.` },
]

export const PRE_DRAFT_POOLS: Record<string, ContentVariant[]> = {
  OPEN_POOL, OPEN_NOPICK, COVERAGE_GAP, TOP_POOL, TOP_COACH_FOR, TOP_COACH_SHRUG, PITCH_POOL, PITCH_CON, FLAG_CHAR, FLAG_MED, FLAG_UNSEEN,
  PLAN_NEED, PLAN_BPA, PLAN_COACH, TRADE_POOL, SLEEPER_POOL, FIND_BACK_POOL, MISS_BACK_POOL,
}
