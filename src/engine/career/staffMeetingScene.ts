/**
 * The convened Staff Meeting — your hockey-ops room, sitting when something needs the GM.
 *
 * Your staff read the LIVE club (form and the race, injuries, a goalie who has
 * lost the net, a worn body, a kid ready on the farm, the deadline, a sore
 * player) and table concrete proposals. You accept one option per item and the
 * career layer applies the REAL consequence (moves a line, rests a player,
 * flips the goalies, calls up a prospect, shifts the system). Delegating the
 * meeting to the AGM applies each item's safe default instead.
 *
 * Staff V2 (docs/STAFF-MEETINGS-V2.md): the room remembers. Decisions taken
 * at earlier meetings come back as follow-ups with what has happened since
 * ("we moved him up three weeks ago — 6 points in 7 games"); a second voice
 * argues when the staff's own leanings say he would (a head coach wary of
 * kids pushes back on a call-up, a patient one defends a slumping scorer);
 * and the lines come from state-keyed pools that skip what the room said in
 * its last meetings, so two meetings a fortnight apart read differently.
 *
 * This module is PURE: the career layer detects `StaffFinding`s from live state
 * and supplies the staff `cast`; this turns them into a `StaffMeetingScene` whose
 * options carry an executable `StaffAction`. It never mutates anything and never
 * decides an outcome — the engine applies the chosen action, deterministically.
 */
import type { MeetingSpeaker, MeetingLine } from './boardMeeting'
import type { SuggestionDirection } from '@engine/league/coachTactics'
import type { PracticeFocus } from '@engine/league/practice'
import { askDefault, askOpening, type AskFacts, askOptions, askTitle, type StaffAsk } from './staffRoom'
import { poDefault, poOptions, poTitle, type PoFacts, type PoMoment } from './playoffRoom'
import type { ContentVariant } from '@engine/story/contentEngine'
import { TRADE_HINDSIGHT_LEAD_POOL } from './consequenceWords'
import {
  OPENING_POOL, FORM_LEAD_POOL, INJURY_LEAD_POOL, STRETCH_LEAD_POOL, DEADLINE_POOL, MORALE_POOL, FARM_LEAD_POOL, CHEM_LEAD_POOL, SLUMP_POOL, CAP_POOL, sayFresh, capFirst,
} from './staffMeetingLines'


/* ────────────────────────── the executable action ────────────────────────── */

/** What accepting an option actually does. The career layer dispatches each to a
 *  real mutation method; `none` = leave things as they are. */
export type StaffAction =
  | { type: 'none' }
  | { type: 'moveLine'; playerId: string; toLine: number } // forward line index 0..3
  | { type: 'scratch'; playerId: string }
  | { type: 'rest'; playerId: string }
  | { type: 'ltir'; playerId: string }
  | { type: 'callUp'; playerId: string }
  | { type: 'tactic'; direction: SuggestionDirection }
  | { type: 'setDevFocus'; playerId: string } // apply the coach's recommended development plan
  | { type: 'swapGoalies' } // the backup takes the net; the starter becomes the backup
  // docs/PLAYOFFS.md §2 — the pre-game playoff meeting's calls:
  | { type: 'playThrough'; playerId: string } // cleared against medical advice: he dresses hurt
  | { type: 'lineMatching'; on: boolean } // chase the matchup (last change) or roll four lines
  // The regular meeting's calls (staffRoom.ts). A hold stands for ten club games while the coach
  // runs the lines, so his next line change does not undo it; on the GM's own board it is simply set.
  | { type: 'hold'; slot: 'line' | 'pp' | 'net'; playerId: string; overId: string; tier: number }
  // The playoff room's (playoffRoom.ts). A hurt man dresses against advice: `tier` is his own job, `small`
  // the smaller one he starts in. Matching lines uses lineMatching above and lasts the series.
  | { type: 'playHurt'; playerId: string; overId: string; tier: number; small?: { tier: number; overId: string; games: number } }
  | { type: 'recall'; playerId: string; overId: string; tier: number; downId?: string }
  | { type: 'sendDown'; playerId: string }
  | { type: 'dress'; playerId: string }
  | { type: 'train'; playerId: string; focus: PracticeFocus }

export interface StaffProposalOption {
  id: string
  /** Short imperative label. */
  label: string
  /** The receipt preview — what accepting commits you to. */
  detail: string
  action: StaffAction
  /** The regular meeting: what goes up, what follows, and whose side it is. */
  stake?: string
  result?: string
  side?: 'for' | 'against'
}

/** Whom a briefing was about, so it is not read out again next week. */
export interface StaffSubject {
  kind: StaffFinding['kind']
  playerId?: string
  name?: string
}

export interface StaffProposal {
  id: string
  /** Which cast member is pitching (speaker id). */
  speakerId: string
  /** Headline for the item ("Nyberg has gone cold"). */
  title: string
  /** The pitch, including the WHY (grounded in the finding). */
  intro: MeetingLine[]
  /** Another staff member's answer to the pitch (agreement or pushback). */
  replies?: MeetingLine[]
  options: StaffProposalOption[]
  /** Option the AGM applies if you delegate/skip the meeting. */
  defaultOptionId: string
  /** True for an INFO briefing — a staff member reporting real numbers with no
   *  decision to make. Info items carry `facts` and an empty `options` array. */
  info?: boolean
  /** Cited, data-grounded bullet points shown under an INFO briefing's pitch. */
  facts?: string[]
  subject?: StaffSubject
  /** The regular meeting: the argument over this question, and the GM's answer once given. */
  ask?: StaffAsk
}

export interface StaffMeetingScene {
  day: number
  year: number
  cast: MeetingSpeaker[]
  opening: MeetingLine[]
  proposals: StaffProposal[]
  /** Variant ids this meeting spoke (the career layer remembers them so the
   *  next meetings pick other lines). Optional: absent on old saves. */
  usedLines?: string[]
  /** Ids of earlier calls (career's staffCalls) this meeting opens on. */
  payoffs?: string[]
  /** Called before a playoff game: which series, which game, and why now. */
  po?: { seriesId: string; game: number; at: PoMoment }
}

/** The meeting before a playoff game (playoffRoom.ts). */
export function buildPlayoffScene(args: {
  asks: Array<{ facts: PoFacts; ask: StaffAsk; actions: Record<string, StaffAction> }>
  opening: string
  po: NonNullable<StaffMeetingScene['po']>
  cast: MeetingSpeaker[]
  day: number
  year: number
  used: Set<string>
  before: ReadonlySet<string>
  payoffs: string[]
}): StaffMeetingScene {
  return {
    day: args.day, year: args.year, cast: args.cast, po: args.po,
    opening: [{ speakerId: 'hc', text: args.opening }],
    proposals: args.asks.map(({ facts, ask, actions }, i) => {
      const lead = ask.takes[0]!
      return {
        id: `po${i}`, speakerId: lead.speakerId, title: poTitle(facts),
        intro: [{ speakerId: lead.speakerId, text: lead.text }],
        options: poOptions(facts).map((o) => ({ id: o.id, label: o.label, detail: o.result, stake: o.stake, result: o.result, side: o.side, action: actions[o.id]! })),
        defaultOptionId: poDefault(facts, ask.takes), ask,
      }
    }),
    usedLines: [...args.used].filter((id) => !args.before.has(id)),
    ...(args.payoffs.length ? { payoffs: args.payoffs } : {}),
  }
}

/** An ordinary week's meeting: the questions the staff split on, and nothing else on the agenda. */
export function buildAskScene(args: {
  asks: Array<{ facts: AskFacts; ask: StaffAsk; actions: { for: StaffAction; against: StaffAction } }>
  cast: MeetingSpeaker[]
  day: number
  year: number
  used: Set<string>
  /** Lines said at recent meetings (already in `used`), left out of what this one reports. */
  before: ReadonlySet<string>
  payoffs: string[]
}): StaffMeetingScene {
  const opening = askOpening(args.asks.length, `${args.year}:${args.day}:open`, args.used)
  return {
    day: args.day, year: args.year, cast: args.cast,
    opening: [{ speakerId: 'hc', text: opening }],
    proposals: args.asks.map(({ facts, ask, actions }, i) => {
      const lead = ask.takes[0]!
      return {
        id: `ask${i}`, speakerId: lead.speakerId, title: askTitle(facts),
        intro: [{ speakerId: lead.speakerId, text: lead.text }],
        options: askOptions(facts).map((o) => ({ id: o.id, label: o.label, detail: o.result, stake: o.stake, result: o.result, side: o.side, action: actions[o.side] })),
        // Left to them, the staff never put a man on waivers: that is the GM's to risk.
        defaultOptionId: facts.down?.waivers ? 'against' : askDefault(ask), ask,
      }
    }),
    usedLines: [...args.used].filter((id) => !args.before.has(id)),
    ...(args.payoffs.length ? { payoffs: args.payoffs } : {}),
  }
}

/* ────────────────────────── findings (from live state) ────────────────────────── */

/** A digested observation the career layer produces from the live roster.
 *
 *  Two families: DECISION findings (the GM picks an option that mutates the sim)
 *  and `*Info` INFO briefings (a staff member reports real, cited numbers — no
 *  decision). The career layer computes both from live state; this module only
 *  renders them, so all display numbers arrive pre-computed on the finding. */
export type StaffFinding =
  /** Consequences: a significant trade re-graded at 1 or 3 years (docs/CONSEQUENCES.md). */
  | { kind: 'tradeHindsightInfo'; key: string; deal: string; years: number; verdict: 'wonBig' | 'won' | 'even' | 'lost' | 'lostBig'; facts: string[] }
  // ── info briefings (no decision; cite real numbers) ──
  | { kind: 'teamFormInfo'; record: string; points: number; lastTen: string; gfPer: number; gaPer: number; streakText: string; trend: 'up' | 'down' | 'flat'; gp?: number; raceText?: string; streakKind?: 'W' | 'L' | 'O'; streakLen?: number }
  | { kind: 'injuryOutlookInfo'; count: number; items: Array<{ name: string; weeks: number; desc: string; games?: number; back?: string }> }
  | { kind: 'toughStretchInfo'; games: number; oppNames: string[]; toughCount: number; avgRank: number; totalTeams: number; mode?: 'tough' | 'soft'; softCount?: number; cut?: number; backToBacks?: number }
  | { kind: 'lineChemistryInfo'; bestLine: string; bestScore: number; bestReason: string; worstLine: string; worstScore: number; worstReason: string }
  | { kind: 'capRosterInfo'; capSpaceM: number; usedPct: number; rosterSize: number; why?: 'tight' | 'resign'; expiring?: string[]; nextYearSpaceM?: number }
  | { kind: 'slumpingStarInfo'; name: string; ppg: number; expectedPpg: number; games: number; pointsBehind: number; points?: number; playerId?: string }
  // E1: the org's prospects, read out loud. A club is bigger than the twenty
  // men who dress, and the room should sound like it knows that.
  | { kind: 'farmReportInfo'; headline: string; facts: string[] }
  | { kind: 'deadlineInfo'; days: number; stance: 'buy' | 'hold' | 'sell'; raceText: string; capSpaceM: number; expiring: string[] }
  | { kind: 'moraleInfo'; playerId: string; name: string; why: 'scratched' | 'buried' | 'promise' | 'contract' | 'ignored' | 'other'; note?: string }

/** Info briefings are titled `*Info`; everything else is a decision the GM makes. */
export function isInfoFinding(f: StaffFinding): boolean {
  return f.kind.endsWith('Info')
}

/** The four staff voices a meeting can draw on. Built by the career layer from
 *  real hired staff (with sensible fallback names). Speaker ids are stable. */
export interface StaffCast {
  headCoach: MeetingSpeaker
  asstCoach: MeetingSpeaker
  physio: MeetingSpeaker
  asstGM: MeetingSpeaker
}

/** The leanings that decide when a second voice speaks up (EHM 1–20 scale,
 *  from the staff's attributes, or derived from demeanour on fictional staff). */
export interface StaffLeanings {
  /** Head coach: how readily he plays kids (developing youngsters). */
  hcYouth: number
  /** Head coach plays through knocks (fiery) rather than resting. */
  hcPlaysHurt: boolean
  /** AGM: wariness about reading a hot streak as a new level. */
  agmCaution: number
}

/** What the room knows about the moment, beyond the findings. */
export interface StaffMeetingContext {
  nextOpp?: string
  gp?: number
  streak?: { kind: 'W' | 'L' | 'O'; n: number }
  race?: { inSpot: boolean; gap: number }
  deadlineDays?: number
  b2bSoon?: boolean
}

/** Severity for ordering/capping — the meeting shows the most pressing first. */
function severity(f: StaffFinding): number {
  switch (f.kind) {
    case 'teamFormInfo':
      return 76
    case 'toughStretchInfo':
      return 68
    case 'deadlineInfo':
      return 69
    case 'injuryOutlookInfo':
      return 62 + Math.min(16, f.count * 6)
    case 'slumpingStarInfo':
      return 56 + Math.min(12, f.pointsBehind)
    case 'moraleInfo':
      // A sour player is a room problem; it rides above the routine briefings.
      return 61
    case 'tradeHindsightInfo':
      return 58
    case 'lineChemistryInfo':
      return 43
    case 'capRosterInfo':
      // A cap that truly binds (under $1M), or the run-up to re-signing
      // season, is a fact the room leads with; otherwise it waits its turn.
      return f.why === 'resign' ? 67 : f.capSpaceM < 1 ? 64 : 36
    // The system report is real content, not filler, but it never outranks a
    // decision the GM has to make about this Saturday.
    case 'farmReportInfo':
      return 41
  }
}

/** Caps: keep the meeting substantial but not a wall. Decisions can fill up to
 *  MAX_DECISIONS on their own; briefings ride alongside up to MAX_INFO (fewer
 *  on a quiet week with nothing to decide), and the whole agenda is trimmed to MAX_ITEMS. */
const MAX_DECISIONS = 6
const MAX_INFO = 3
const MAX_ITEMS = 7

/**
 * Compose the scene as an EHM-style sequence of agenda items — a mix of INFO
 * briefings (real numbers, no decision), FOLLOW-UPS on earlier calls, and
 * DECISIONS (grounded options that mutate the sim). The team-form briefing
 * always opens; the rest follow by severity. Returns `proposals: []` when
 * there's nothing to raise (the career layer then skips convening a meeting).
 */
export function buildStaffMeetingScene(args: {
  findings: StaffFinding[]
  cast: StaffCast
  day: number
  year: number
  record: { w: number; l: number; otl: number }
  context?: StaffMeetingContext
  /** Variant ids spoken at recent meetings — picked around where possible. */
  recentLines?: readonly string[]
}): StaffMeetingScene {
  const { cast, day, year, record } = args
  const ctx = args.context ?? {}
  const byImportance = (a: StaffFinding, b: StaffFinding): number => severity(b) - severity(a)
  const decisions = args.findings.filter((f) => !isInfoFinding(f)).sort(byImportance).slice(0, MAX_DECISIONS)
  const quiet = decisions.length === 0
  const infos = args.findings
    .filter((f) => isInfoFinding(f))
    .sort(byImportance)
    .slice(0, quiet ? 2 : MAX_INFO)
  const ranked = [...infos, ...decisions]
    .sort((a, b) => {
      // The state-of-the-team briefing always opens the meeting.
      if (a.kind === 'teamFormInfo') return -1
      if (b.kind === 'teamFormInfo') return 1
      return byImportance(a, b)
    })
    .slice(0, MAX_ITEMS)

  const room: Room = {
    cast,
    ctx,
    avoid: new Set(args.recentLines ?? []),
    used: new Set<string>(),
    seed: `${year}:${day}`,
    record,
  }
  const proposals = ranked.map((f, i) => proposalFor(f, room, i))
  const open = openingLine(room)
  return {
    day,
    year,
    cast: [cast.headCoach, cast.asstCoach, cast.physio, cast.asstGM],
    opening: [{ speakerId: cast.headCoach.id, text: open }],
    proposals,
    usedLines: [...room.used],
  }
}

/** The AGM-delegated choices: apply each item's safe default. */
export function delegatedChoices(scene: StaffMeetingScene): Record<string, string> {
  const out: Record<string, string> = {}
  for (const p of scene.proposals) out[p.id] = p.defaultOptionId
  return out
}

/* ────────────────────────── the room (render state) ────────────────────────── */

interface Room {
  cast: StaffCast
  ctx: StaffMeetingContext
  avoid: Set<string>
  used: Set<string>
  seed: string
  record: { w: number; l: number; otl: number }
}

function say(room: Room, pool: ContentVariant[], c: Record<string, string | number | boolean>, key: string, slots: Record<string, string>): string {
  return sayFresh(pool, c, `${room.seed}:${key}`, slots, room.avoid, room.used)
}

function recText(r: { w: number; l: number; otl: number }): string {
  return `${r.w}-${r.l}-${r.otl}`
}

function ptsText(n: number): string {
  return `${n} point${n === 1 ? '' : 's'}`
}

function paceText(points: number, games: number): string {
  return `${ptsText(points)} in ${games} game${games === 1 ? '' : 's'}`
}

function stateFlags(room: Room): Record<string, boolean> {
  const s = room.ctx.streak
  const gp = room.ctx.gp ?? room.record.w + room.record.l + room.record.otl
  const race = room.ctx.race
  return {
    early: gp > 0 && gp < 6,
    skid: !!s && s.kind !== 'W' && s.n >= 3,
    streakW: !!s && s.kind === 'W' && s.n >= 3,
    raceOutClose: !!race && gp >= 20 && !race.inSpot && race.gap >= -5,
    raceInClose: !!race && gp >= 20 && race.inSpot && race.gap <= 3,
    deadline: room.ctx.deadlineDays !== undefined && room.ctx.deadlineDays >= 0 && room.ctx.deadlineDays <= 14,
    hasNext: !!room.ctx.nextOpp,
  }
}

function openingLine(room: Room): string {
  const r = room.record
  if (r.w + r.l + r.otl === 0) return `Camp's behind us. Let's set the room before puck drop.`
  const f = stateFlags(room)
  // One headline state per meeting, in the order a coach would lead with it.
  const lead: Record<string, boolean> = { hasNext: !!f.hasNext }
  if (f.skid) lead.skid = true
  else if (f.early) lead.early = true
  else if (f.raceOutClose) lead.raceOutClose = true
  else if (f.streakW) lead.streakW = true
  else if (f.deadline) lead.deadline = true
  else if (f.raceInClose) lead.raceInClose = true
  const race = room.ctx.race
  const days = room.ctx.deadlineDays ?? 0
  return say(room, OPENING_POOL, lead, 'open', {
    rec: recText(r),
    n: String(room.ctx.streak?.n ?? 0),
    gap: race ? ptsText(Math.abs(race.gap)) : '',
    days: `${days} day${days === 1 ? '' : 's'}`,
    agm: room.cast.asstGM.name,
    nextOpp: room.ctx.nextOpp ?? '',
  })
}

/* ────────────────────────── per-finding composers ────────────────────────── */

function proposalFor(f: StaffFinding, room: Room, idx: number): StaffProposal {
  const id = `sm${idx}`
  const { cast } = room
  switch (f.kind) {
    /* ── INFO briefings: a staff voice reports real numbers; no decision ── */
    case 'teamFormInfo': {
      const flags = stateFlags(room)
      const last10 = f.lastTen
      const [w10, l10, o10] = last10.split('-').map((x) => Number(x))
      const c: Record<string, boolean> = {}
      if (flags.early) c.early = true
      else if (flags.skid) c.skid = true
      else if (flags.streakW) c.streakW = true
      else if ((w10 ?? 0) >= (l10 ?? 0) + (o10 ?? 0) + 2) c.last10good = true
      else if ((l10 ?? 0) + (o10 ?? 0) >= (w10 ?? 0) + 2) c.last10bad = true
      else c.flat = true
      const lead = say(room, FORM_LEAD_POOL, c, 'form', {
        streak: f.streakText, last10, gf: f.gfPer.toFixed(1), ga: f.gaPer.toFixed(1),
        rec: f.record, gp: `${f.gp ?? 0} game${(f.gp ?? 0) === 1 ? '' : 's'}`,
      })
      return info(id, cast.headCoach.id, 'Where we stand', lead, [
        `Record ${f.record} · ${f.points} pts`,
        `Last 10: ${f.lastTen}`,
        `${f.gfPer.toFixed(1)} goals for / ${f.gaPer.toFixed(1)} against per game`,
        ...(f.raceText ? [f.raceText] : []),
      ])
    }
    case 'injuryOutlookInfo': {
      const lead = f.count === 0
        ? `The room's healthy right now.`
        : say(room, INJURY_LEAD_POOL, f.count === 1 ? { one: true } : { many: true }, 'inj', {
            count: String(f.count), first: f.items[0]?.name ?? '',
          })
      return info(id, cast.physio.id, 'Injury outlook', lead,
        f.items.map((it) => `${it.name} — ${it.desc} (${outlookText(it.weeks, it.games, it.back)})`))
    }
    case 'toughStretchInfo': {
      const soft = f.mode === 'soft'
      const cut = f.cut ?? 10
      const lead = say(room, STRETCH_LEAD_POOL, soft ? { soft: true } : { tough: true }, 'stretch', {
        games: String(f.games), toughCount: String(f.toughCount), softCount: String(f.softCount ?? 0),
        cut: String(cut), opps: f.oppNames.join(', '),
      })
      const facts = soft
        ? [`Next up: ${f.oppNames.join(', ')}`, `${f.softCount ?? 0} of ${f.games} rank in the bottom ${cut} (of ${f.totalTeams})`]
        : [`Next up: ${f.oppNames.join(', ')}`, `${f.toughCount} of ${f.games} opponents rank top-${cut} (of ${f.totalTeams})`, `Average opponent rank: ${f.avgRank} of ${f.totalTeams}`]
      if (f.backToBacks && f.backToBacks > 0) facts.push(`${f.backToBacks === 1 ? 'A back-to-back' : `${f.backToBacks} back-to-backs`} in that run`)
      return info(id, cast.asstCoach.id, soft ? 'Points to bank' : 'The road ahead', lead, facts)
    }
    case 'lineChemistryInfo':
      return info(id, cast.asstCoach.id, 'Line chemistry', say(room, CHEM_LEAD_POOL, {}, 'chem', { line: f.worstLine.toLowerCase().replace('2nd', 'second').replace('3rd', 'third').replace('4th', 'fourth') }), [
        `Watch: ${f.worstLine} — ${f.worstReason}`,
        `Best: ${f.bestLine} — ${f.bestReason}`,
      ])
    case 'capRosterInfo': {
      const lead = say(room, CAP_POOL, { why: f.why === 'resign' ? 'resign' : f.capSpaceM < 1 ? 'tight' : 'snug' }, 'cap', {
        space: `$${f.capSpaceM.toFixed(1)} million`,
        next: f.nextYearSpaceM !== undefined ? `$${f.nextYearSpaceM.toFixed(1)} million` : '',
        n: String(f.expiring?.length ?? 0),
      })
      const p = info(id, cast.asstGM.id, f.why === 'resign' ? "Next year's cap" : 'Cap & roster', lead, [
        `Cap space: $${f.capSpaceM.toFixed(1)}M`,
        ...(f.nextYearSpaceM !== undefined ? [`Committed for next season leaves $${f.nextYearSpaceM.toFixed(1)}M`] : [`Cap used: ${f.usedPct}%`]),
        ...(f.expiring && f.expiring.length ? [`Deals running out: ${f.expiring.join(', ')}`] : [`Active roster: ${f.rosterSize}`]),
      ])
      return { ...p, subject: { kind: f.kind, playerId: 'org' } }
    }
    case 'slumpingStarInfo': {
      const pts = f.points ?? Math.round(f.ppg * f.games)
      const lead = say(room, SLUMP_POOL, {}, `slump:${f.name}`, { name: f.name, pace: paceText(pts, f.games) })
      const p = info(id, cast.headCoach.id, `${f.name} is pressing`, lead, [
        `${paceText(pts, f.games)}`,
        `About ${ptsText(f.pointsBehind)} short of where a player in his role should be`,
      ])
      return f.playerId ? { ...p, subject: { kind: f.kind, playerId: f.playerId, name: f.name } } : p
    }
    case 'farmReportInfo': {
      // E1: the AGM owns the system, so the system report is his.
      const lead = say(room, FARM_LEAD_POOL, {}, 'farm', {})
      return { ...info(id, cast.asstGM.id, f.headline, lead, f.facts), subject: { kind: f.kind, playerId: 'org' } }
    }
    case 'deadlineInfo': {
      const days = `${f.days} day${f.days === 1 ? '' : 's'}`
      const lead = say(room, DEADLINE_POOL, { stance: f.stance }, 'dl', { days })
      return info(id, cast.asstGM.id, 'The deadline', lead, [
        f.raceText,
        `Cap space: $${f.capSpaceM.toFixed(1)}M`,
        ...(f.expiring.length ? [`Expiring this summer: ${f.expiring.join(', ')}`] : []),
      ])
    }
    case 'moraleInfo': {
      const lead = say(room, MORALE_POOL, f.why === 'other' ? {} : { why: f.why }, `mo:${f.playerId}`, { name: f.name })
      return { ...info(id, cast.asstGM.id, `${f.name} is unhappy`, lead, f.note ? [f.note] : []), subject: { kind: f.kind, playerId: f.playerId, name: f.name } }
    }
    case 'tradeHindsightInfo': {
      const band = f.verdict === 'wonBig' || f.verdict === 'won' ? 'won' : f.verdict === 'even' ? 'even' : 'lost'
      const yearsText = f.years === 1 ? 'a year' : 'three years'
      const lead = say(room, TRADE_HINDSIGHT_LEAD_POOL, { band }, `th:${f.key}:${f.years}`, { deal: f.deal, years: yearsText })
      return info(id, cast.asstGM.id, `The trade, ${yearsText} on`, lead, f.facts)
    }
  }
}

/** Build an INFO briefing proposal (no options; `facts` render as cited bullets). */
function info(id: string, speakerId: string, title: string, lead: string, facts: string[]): StaffProposal {
  return { id, speakerId, title, intro: [{ speakerId, text: lead }], options: [], defaultOptionId: '', info: true, facts }
}

/** A return-timeline phrase. With the games left: "day-to-day" only for one
 *  or two games, "out N games" up to a week and a half, then weeks; `back` (a
 *  short date, "Nov 14") is when he should next be available. Without the
 *  games (older callers) it reads the weeks estimate alone. */
function outlookText(weeks: number, games?: number, back?: string): string {
  if (games !== undefined) {
    if (games <= 2) return 'day-to-day'
    const span = games <= 5 ? `out ${games} games` : `out ~${Math.max(2, Math.round(games / 3.5))} weeks`
    return back ? `${span}, back around ${back}` : span
  }
  if (weeks <= 0) return 'day-to-day'
  if (weeks === 1) return 'out ~1 week'
  return `out ~${weeks} weeks`
}

/* ────────────────────────── the room's memory (persisted) ────────────────────────── */

export interface StaffMeetingMemory {
  /** Variant ids spoken at the last few meetings, newest last. */
  recentLines: string[]
  /** Calls recorded before the meeting was rebuilt (staffRoom.ts keeps them now). Old saves only. */
  decisions?: unknown[]
  /** When the last meeting sat (for "at the last meeting"). */
  lastMeeting?: { year: number; day: number }
  /** Briefings already given on a man (`kind:playerId`), so the room does
   *  not read the same slump or the same grievance out every meeting. */
  briefed?: Array<{ key: string; year: number; day: number }>
}

export function emptyStaffMemory(): StaffMeetingMemory {
  return { recentLines: [] }
}
