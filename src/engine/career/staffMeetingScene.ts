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
import type { ContentVariant } from '@engine/story/contentEngine'
import { TRADE_HINDSIGHT_LEAD_POOL } from './consequenceWords'
import {
  OPENING_POOL, FORM_LEAD_POOL, FOLLOW_LEAD_POOL, FOLLOW_VERDICT_POOL, COLD_POOL, HOT_POOL, PROSPECT_POOL,
  INJURY_RISK_POOL, FATIGUE_POOL, GOALIE_POOL, INJURY_LEAD_POOL, STRETCH_LEAD_POOL, DEADLINE_POOL, MORALE_POOL,
  REPLY_POOL, FARM_LEAD_POOL, CHEM_LEAD_POOL, SLUMP_POOL, TRACK_POOL, CAP_POOL, FOLLOW_PLAN_POOL, FOLLOW_BENCH_POOL, DEVPLAN_POOL, sayFresh, capFirst,
} from './staffMeetingLines'
import { PLAYOFF_OPEN_POOL, PLAYOFF_GOALIE_POOL, PLAYOFF_HURT_POOL, PLAYOFF_HURT_REPLY_POOL, PLAYOFF_MATCHUP_POOL } from './playoffMeetingLines'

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

export interface StaffProposalOption {
  id: string
  /** Short imperative label. */
  label: string
  /** The receipt preview — what accepting commits you to. */
  detail: string
  action: StaffAction
}

/** What a decision item was about, kept so the room can follow it up later. */
export interface StaffSubject {
  kind: StaffFinding['kind']
  playerId?: string
  name?: string
  /** The line he sat on when it was raised (0..3). */
  lineIdx?: number
  /** For a goalie item: the man who would take the net. */
  otherId?: string
  otherName?: string
  /** Development plans: the area his practice was pointed at. */
  area?: string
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
  /** Option that is the pitching staff member's own proposal (for the
   *  follow-up's "you backed him / you went the other way"). */
  proposedOptionId?: string
  /** True for an INFO briefing — a staff member reporting real numbers with no
   *  decision to make. Info items carry `facts` and an empty `options` array. */
  info?: boolean
  /** Cited, data-grounded bullet points shown under an INFO briefing's pitch. */
  facts?: string[]
  /** Decision items: what it was about (for the follow-up memory). */
  subject?: StaffSubject
  /** Follow-up items: the decision record they report on. */
  followKey?: string
  /** Follow-up items: whose call it was and how it went (feeds the track record). */
  followMeta?: { speaker: keyof StaffCast; verdict: 'worked' | 'didnt' | 'mixed'; backed: boolean; name: string }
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
  // ── decisions (mutate the sim) ──
  | { kind: 'coldTopSix'; playerId: string; name: string; lineIdx: number; form: number; points?: number; games?: number }
  | { kind: 'hotDepth'; playerId: string; name: string; lineIdx: number; form: number; points?: number; games?: number }
  | { kind: 'injuryRisk'; playerId: string; name: string; risk: number; ltirEligible: boolean }
  | { kind: 'fatigued'; playerId: string; name: string; condition: number }
  | { kind: 'prospectReady'; playerId: string; name: string; overall: number; weakestName?: string; ahlPoints?: number; ahlGames?: number }
  | { kind: 'tacticMisfit'; coachFit: number; direction: SuggestionDirection }
  | { kind: 'devFocusUnset'; playerId: string; name: string; potential: number; suggested: string; where: string }
  | { kind: 'goalieStruggle'; playerId: string; name: string; gp: number; svText: string; backupId: string; backupName: string; backupGp: number; backupSvText?: string; backupBetter: boolean }
  // ── the playoffs (docs/PLAYOFFS.md §2): decided before the next game ──
  | { kind: 'playoffGoalie'; starterId: string; starterName: string; starterLine: string; backupId: string; backupName: string; backupLine: string; lean: 'switch' | 'ride' }
  | { kind: 'playoffPlayHurt'; playerId: string; name: string; games: number; injury: string; elimination: boolean }
  | { kind: 'playoffMatchup'; star: string; starLine: string; opp: string; home: boolean; on: boolean; lean: 'on' | 'off' }
  | { kind: 'seriesInfo'; title: string; facts: string[] }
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
  /** V2: an earlier decision, and what has happened since. */
  | {
      kind: 'followUpInfo'
      key: string
      speaker: keyof StaffCast
      name: string
      /** "moved Kasper Ulmer up to the second line" */
      what: string
      /** "moved him up to the second line" */
      whatHim: string
      /** "5 points in 7 games" / "4-2-1" */
      stat: string
      team: boolean
      hurtNow: boolean
      verdict: 'worked' | 'didnt' | 'mixed'
      /** The GM took the speaker's own proposal (delegating counts as the staff's call). */
      backed: boolean
      weeksAgo: number
      lastMeeting: boolean
      facts: string[]
      /** A development plan: "stat" is a verdict in words, not a stat line. */
      plan?: boolean
      /** A one-game scratch that became several: he has barely dressed since. */
      benched?: boolean
    }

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
  /** Head coach: patience with a slumping veteran. */
  hcPatience: number
  /** Head coach plays through knocks (fiery) rather than resting. */
  hcPlaysHurt: boolean
  /** AGM: wariness about reading a hot streak as a new level. */
  agmCaution: number
  /** Physio: how hard he stands his ground on a flagged player (physiotherapy). Optional. */
  physioFirm?: number
  /** Assistant coach: his read of systems (tactics). Optional. */
  acTactics?: number
}

/** How each voice's recent calls have aged: + right, - wrong (-3..3), and the
 *  name of the last call it was judged on. From the follow-ups. */
export type StaffTrackRecord = Partial<Record<keyof StaffCast, { score: number; lastName?: string }>>

/** What the room knows about the moment, beyond the findings. */
export interface StaffMeetingContext {
  nextOpp?: string
  gp?: number
  streak?: { kind: 'W' | 'L' | 'O'; n: number }
  race?: { inSpot: boolean; gap: number }
  deadlineDays?: number
  b2bSoon?: boolean
  /** A pre-game playoff meeting: the next game and what it means. */
  playoff?: { n: number; opp: string; series: string; stakes: 'opener' | 'normal' | 'closeout' | 'elimination' | 'game7' }
}

/** Severity for ordering/capping — the meeting shows the most pressing first. */
function severity(f: StaffFinding): number {
  switch (f.kind) {
    case 'injuryRisk':
      return 100 + f.risk
    case 'fatigued':
      return 80 + (100 - f.condition)
    case 'teamFormInfo':
      return 76
    case 'goalieStruggle':
      return 72
    case 'toughStretchInfo':
      return 68
    case 'deadlineInfo':
      return 69
    case 'followUpInfo':
      return f.verdict === 'mixed' ? 54 : 63
    case 'coldTopSix':
      return 60 - f.form
    case 'injuryOutlookInfo':
      return 62 + Math.min(16, f.count * 6)
    case 'slumpingStarInfo':
      return 56 + Math.min(12, f.pointsBehind)
    case 'moraleInfo':
      // A sour player is a room problem; it rides above the routine briefings.
      return 61
    case 'prospectReady':
      return 50 + f.overall / 4
    case 'tradeHindsightInfo':
      return 58
    case 'hotDepth':
      return 45 + f.form
    case 'lineChemistryInfo':
      return 43
    case 'tacticMisfit':
      return 40 + (65 - f.coachFit)
    case 'capRosterInfo':
      // A cap that truly binds (under $1M), or the run-up to re-signing
      // season, is a fact the room leads with; otherwise it waits its turn.
      return f.why === 'resign' ? 67 : f.capSpaceM < 1 ? 64 : 36
    case 'devFocusUnset':
      return 35 + f.potential / 4
    // The system report is real content, not filler, but it never outranks a
    // decision the GM has to make about this Saturday.
    case 'farmReportInfo':
      return 41
    // The playoffs: the series briefing opens; the net, a man playing hurt and
    // the matchup are the calls the game is decided on.
    case 'seriesInfo':
      return 77
    case 'playoffGoalie':
      return 95
    case 'playoffPlayHurt':
      return 92
    case 'playoffMatchup':
      return 88
  }
}

/** Caps: keep the meeting substantial but not a wall. Decisions can fill up to
 *  MAX_DECISIONS on their own; briefings ride alongside up to MAX_INFO (fewer
 *  on a quiet week with nothing to decide), follow-ups up to MAX_FOLLOW, and
 *  the whole agenda is trimmed to MAX_ITEMS. */
const MAX_DECISIONS = 6
const MAX_INFO = 3
const MAX_FOLLOW = 2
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
  leanings?: StaffLeanings
  /** Variant ids spoken at recent meetings — picked around where possible. */
  recentLines?: readonly string[]
  /** How each voice's last calls aged (louder when right, quieter when wrong). */
  trackRecord?: StaffTrackRecord
}): StaffMeetingScene {
  const { cast, day, year, record } = args
  const ctx = args.context ?? {}
  const byImportance = (a: StaffFinding, b: StaffFinding): number => severity(b) - severity(a)
  const decisions = args.findings.filter((f) => !isInfoFinding(f)).sort(byImportance).slice(0, MAX_DECISIONS)
  const quiet = decisions.length === 0
  const follows = args.findings.filter((f) => f.kind === 'followUpInfo').sort(byImportance).slice(0, MAX_FOLLOW)
  const infos = args.findings
    .filter((f) => isInfoFinding(f) && f.kind !== 'followUpInfo')
    .sort(byImportance)
    .slice(0, quiet ? 2 : MAX_INFO)
  const ranked = [...infos, ...follows, ...decisions]
    .sort((a, b) => {
      // The state-of-the-team briefing (or, in the playoffs, the series) always opens the meeting.
      if (a.kind === 'teamFormInfo' || a.kind === 'seriesInfo') return -1
      if (b.kind === 'teamFormInfo' || b.kind === 'seriesInfo') return 1
      return byImportance(a, b)
    })
    .slice(0, MAX_ITEMS)

  const room: Room = {
    cast,
    ctx,
    leanings: args.leanings ?? { hcYouth: 11, hcPatience: 11, hcPlaysHurt: false, agmCaution: 11 },
    avoid: new Set(args.recentLines ?? []),
    used: new Set<string>(),
    seed: `${year}:${day}`,
    record,
    track: args.trackRecord ?? {},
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
  leanings: StaffLeanings
  avoid: Set<string>
  used: Set<string>
  seed: string
  record: { w: number; l: number; otl: number }
  track: StaffTrackRecord
}

/** The speaker's standing from his track record: 'hot' after calls that
 *  came good, 'cold' after calls that didn't. */
function standing(room: Room, key: keyof StaffCast): 'hot' | 'cold' | 'even' {
  const t = room.track[key]?.score ?? 0
  return t >= 2 ? 'hot' : t <= -2 ? 'cold' : 'even'
}

/** A decision pitch, with the speaker's track record in his voice: he leans
 *  on a call that came good, or owns the ones that didn't. */
function withRecord(room: Room, key: keyof StaffCast, text: string, subjectKey: string): string {
  const st = standing(room, key)
  if (st === 'even') return text
  const coda = say(room, TRACK_POOL, { st }, `tr:${key}:${subjectKey}`, { last: room.track[key]?.lastName ?? 'the last one' })
  return coda ? `${text} ${coda}` : text
}

/** How readily the head coach answers a pitch: one whose last calls went
 *  wrong lets it go; one who has been right argues past his usual line. */
function hcThreshold(room: Room, base: number, dir: 'high' | 'low'): number {
  const st = standing(room, 'headCoach')
  if (st === 'cold') return dir === 'high' ? 99 : -99
  const shift = st === 'hot' ? 2 : 0
  return dir === 'high' ? base - shift : base + shift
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
  const po = room.ctx.playoff
  if (po) return say(room, PLAYOFF_OPEN_POOL, { stakes: po.stakes }, 'open', { n: String(po.n), opp: po.opp, series: po.series })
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

function lineName(idx: number): string {
  return idx === 0 ? 'top line' : idx === 1 ? 'second line' : idx === 2 ? 'third line' : 'fourth line'
}

function reply(room: Room, speakerId: string, topic: string, stance: 'for' | 'against', key: string, slots: Record<string, string>): MeetingLine[] {
  const text = say(room, REPLY_POOL, { topic, stance }, `rp:${key}`, slots)
  return text ? [{ speakerId, text }] : []
}

function proposalFor(f: StaffFinding, room: Room, idx: number): StaffProposal {
  const id = `sm${idx}`
  const { cast, leanings } = room
  switch (f.kind) {
    case 'coldTopSix': {
      // The season line backs a demotion only when it is genuinely light.
      const hasPace = f.points !== undefined && f.games !== undefined && f.games >= 5 && f.points / f.games < 0.5
      const text = say(room, COLD_POOL, { hasPace }, `cold:${f.playerId}`, {
        name: f.name, line: lineName(f.lineIdx), pace: hasPace ? paceText(f.points!, f.games!) : '',
      })
      const replies = leanings.hcPatience >= hcThreshold(room, 13, 'high')
        ? reply(room, cast.headCoach.id, 'cold', 'against', f.playerId, {})
        : leanings.hcPatience <= hcThreshold(room, 8, 'low')
          ? reply(room, cast.headCoach.id, 'cold', 'for', f.playerId, {})
          : []
      return {
        id,
        speakerId: cast.asstCoach.id,
        title: `${f.name} has gone cold`,
        intro: [{ speakerId: cast.asstCoach.id, text: withRecord(room, 'asstCoach', text, f.playerId) }],
        ...(replies.length ? { replies } : {}),
        options: [
          { id: 'drop', label: 'Drop him to the third line', detail: `Move ${f.name} to the 3rd line to reset him`, action: { type: 'moveLine', playerId: f.playerId, toLine: 2 } },
          { id: 'sit', label: 'Sit him a game', detail: `Scratch ${f.name} for the next game`, action: { type: 'scratch', playerId: f.playerId } },
          { id: 'keep', label: 'Leave it — give him time', detail: 'No change; trust him to play out of it', action: { type: 'none' } },
        ],
        defaultOptionId: 'keep',
        proposedOptionId: 'drop',
        subject: { kind: f.kind, playerId: f.playerId, name: f.name, lineIdx: f.lineIdx },
      }
    }
    case 'injuryRisk': {
      const text = say(room, INJURY_RISK_POOL, {}, `ir:${f.playerId}`, { name: f.name, risk: String(Math.round(f.risk)) })
      const replies = leanings.hcPlaysHurt && standing(room, 'headCoach') !== 'cold'
        ? [
            ...reply(room, cast.headCoach.id, 'risk', 'against', f.playerId, {}),
            // A firm physio stands his ground; a soft one lets the coach have it.
            ...((leanings.physioFirm ?? 11) >= 14 ? reply(room, cast.physio.id, 'riskPhysio', 'for', f.playerId, { name: f.name }) : []),
          ]
        : []
      return {
        id,
        speakerId: cast.physio.id,
        title: `${f.name} is an injury risk`,
        intro: [{ speakerId: cast.physio.id, text: withRecord(room, 'physio', text, f.playerId) }],
        ...(replies.length ? { replies } : {}),
        options: [
          { id: 'rest', label: 'Rest him', detail: `Sit ${f.name} until he's right`, action: { type: 'rest', playerId: f.playerId } },
          ...(f.ltirEligible
            ? [{ id: 'ltir', label: 'Put him on LTIR', detail: `Move ${f.name} to LTIR and free the cap space`, action: { type: 'ltir', playerId: f.playerId } as StaffAction }]
            : []),
          { id: 'play', label: 'Play him', detail: `Keep ${f.name} in the lineup and manage it`, action: { type: 'none' } },
        ],
        defaultOptionId: 'rest',
        proposedOptionId: 'rest',
        subject: { kind: f.kind, playerId: f.playerId, name: f.name },
      }
    }
    case 'fatigued': {
      const b2b = !!room.ctx.b2bSoon
      const text = say(room, FATIGUE_POOL, { b2b }, `fa:${f.playerId}`, { name: f.name, cond: String(Math.round(f.condition)) })
      return {
        id,
        speakerId: cast.physio.id,
        title: `${f.name} is running on empty`,
        intro: [{ speakerId: cast.physio.id, text }],
        options: [
          { id: 'rest', label: 'Rest him', detail: `Give ${f.name} recovery time`, action: { type: 'rest', playerId: f.playerId } },
          { id: 'sit', label: 'Scratch him tonight', detail: `Sit ${f.name} for the next game`, action: { type: 'scratch', playerId: f.playerId } },
          { id: 'push', label: 'Ride him', detail: 'No change; he plays through it', action: { type: 'none' } },
        ],
        defaultOptionId: 'push',
        proposedOptionId: 'rest',
        subject: { kind: f.kind, playerId: f.playerId, name: f.name },
      }
    }
    case 'hotDepth': {
      // Promote ONE line up — never leap a 4th-liner onto the 2nd line. A
      // 3rd-liner earns the 2nd line; a 4th-liner earns the 3rd.
      const toLine = Math.max(1, f.lineIdx - 1)
      const dest = lineName(toLine)
      const hasPace = f.points !== undefined && f.games !== undefined && f.games >= 5 && f.points / f.games >= 0.4
      const text = say(room, HOT_POOL, { hasPace }, `hot:${f.playerId}`, {
        name: f.name, line: lineName(f.lineIdx), dest, pace: hasPace ? paceText(f.points!, f.games!) : '',
      })
      const replies = leanings.agmCaution >= 13 ? reply(room, cast.asstGM.id, 'hot', 'against', f.playerId, {}) : []
      return {
        id,
        speakerId: cast.asstCoach.id,
        title: `${f.name} is heating up`,
        intro: [{ speakerId: cast.asstCoach.id, text: withRecord(room, 'asstCoach', text, f.playerId) }],
        ...(replies.length ? { replies } : {}),
        options: [
          { id: 'promote', label: `Promote him to the ${dest}`, detail: `Move ${f.name} up to the ${dest}`, action: { type: 'moveLine', playerId: f.playerId, toLine } },
          { id: 'keep', label: 'Keep him where he is', detail: 'No change; let the run continue in his role', action: { type: 'none' } },
        ],
        defaultOptionId: 'keep',
        proposedOptionId: 'promote',
        subject: { kind: f.kind, playerId: f.playerId, name: f.name, lineIdx: f.lineIdx },
      }
    }
    case 'prospectReady': {
      // His AHL line is only the argument when it is a real one.
      const hasAhl = f.ahlGames !== undefined && f.ahlPoints !== undefined && f.ahlGames >= 5 && f.ahlPoints / f.ahlGames >= 0.5
      const weakest = f.weakestName ?? 'our last forward'
      const text = say(room, PROSPECT_POOL, { hasAhl }, `pr:${f.playerId}`, {
        name: f.name, weakest, ahl: hasAhl ? paceText(f.ahlPoints!, f.ahlGames!) : '',
      })
      const replies = leanings.hcYouth <= hcThreshold(room, 10, 'low')
        ? reply(room, cast.headCoach.id, 'prospect', 'against', f.playerId, { weakest })
        : leanings.hcYouth >= hcThreshold(room, 14, 'high')
          ? reply(room, cast.headCoach.id, 'prospect', 'for', f.playerId, { weakest })
          : []
      return {
        id,
        speakerId: cast.asstGM.id,
        title: `${f.name} is ready`,
        intro: [{ speakerId: cast.asstGM.id, text: withRecord(room, 'asstGM', text, f.playerId) }],
        ...(replies.length ? { replies } : {}),
        options: [
          { id: 'up', label: 'Call him up', detail: `Recall ${f.name} to the big club`, action: { type: 'callUp', playerId: f.playerId } },
          { id: 'wait', label: 'Leave him on the farm', detail: 'Keep developing him in the minors', action: { type: 'none' } },
        ],
        defaultOptionId: 'wait',
        proposedOptionId: 'up',
        subject: { kind: f.kind, playerId: f.playerId, name: f.name },
      }
    }
    case 'playoffGoalie': {
      const text = say(room, PLAYOFF_GOALIE_POOL, { lean: f.lean }, `pgk:${f.starterId}`, { starter: f.starterName, sline: f.starterLine, backup: f.backupName, bline: f.backupLine })
      return {
        id,
        speakerId: cast.headCoach.id,
        title: f.lean === 'switch' ? `The net: ${f.backupName} or ${f.starterName}?` : `The net: stay with ${f.starterName}?`,
        intro: [{ speakerId: cast.headCoach.id, text }],
        options: [
          { id: 'ride', label: `Ride ${f.starterName}`, detail: `${f.starterName} starts the next game`, action: { type: 'none' } },
          { id: 'switch', label: `Start ${f.backupName}`, detail: `${f.backupName} takes the net; ${f.starterName} backs up`, action: { type: 'swapGoalies' } },
        ],
        defaultOptionId: f.lean === 'switch' ? 'switch' : 'ride',
        proposedOptionId: f.lean === 'switch' ? 'switch' : 'ride',
      }
    }
    case 'playoffPlayHurt': {
      const games = `${f.games} game${f.games === 1 ? '' : 's'}`
      const text = say(room, PLAYOFF_HURT_POOL, { elimination: f.elimination }, `phurt:${f.playerId}`, { name: f.name, games, injury: f.injury, Injury: capFirst(f.injury) })
      const stance: 'for' | 'against' = leanings.hcPlaysHurt || f.elimination ? 'for' : 'against'
      const rp = say(room, PLAYOFF_HURT_REPLY_POOL, { stance }, `phurtrp:${f.playerId}`, { name: f.name })
      return {
        id,
        speakerId: cast.physio.id,
        title: `${f.name} wants to play hurt`,
        intro: [{ speakerId: cast.physio.id, text }],
        ...(rp ? { replies: [{ speakerId: cast.headCoach.id, text: rp }] } : {}),
        options: [
          { id: 'hold', label: 'Keep him out', detail: `${f.name} stays on the injury list until the medical staff clear him`, action: { type: 'none' } },
          { id: 'dress', label: 'Dress him, playing hurt', detail: `${f.name} plays the next game hurt: heavy legs, colder hands, and more likely to be hurt again`, action: { type: 'playThrough', playerId: f.playerId } },
        ],
        // The safe default is the medical staff's: nobody is ever rushed back by a delegated meeting.
        defaultOptionId: 'hold',
        proposedOptionId: 'hold',
      }
    }
    case 'playoffMatchup': {
      const text = say(room, PLAYOFF_MATCHUP_POOL, { lean: f.lean, home: f.home }, `pmu:${f.star}`, { star: f.star, sline: f.starLine, opp: f.opp })
      return {
        id,
        speakerId: cast.asstCoach.id,
        title: f.lean === 'on' ? `Shadow ${f.star}?` : `Stop chasing ${f.star}?`,
        intro: [{ speakerId: cast.asstCoach.id, text }],
        options: [
          { id: 'match', label: `Match lines against ${f.star}`, detail: `Our checkers go out against ${f.star} whenever the bench can get them there (last change at home)`, action: { type: 'lineMatching', on: true } },
          { id: 'roll', label: 'Roll four lines', detail: 'No matchup hunting; the lines take their turns', action: { type: 'lineMatching', on: false } },
        ],
        defaultOptionId: f.lean === 'on' ? 'match' : 'roll',
        proposedOptionId: f.lean === 'on' ? 'match' : 'roll',
      }
    }
    case 'seriesInfo': {
      return {
        id,
        speakerId: cast.asstGM.id,
        title: f.title,
        intro: [{ speakerId: cast.asstGM.id, text: f.facts[0] ?? f.title }],
        options: [],
        defaultOptionId: '',
        info: true,
        facts: f.facts.slice(1),
      }
    }
    case 'goalieStruggle': {
      const slots = { name: f.name, sv: f.svText, gp: `${f.gp} games`, backup: f.backupName, bsv: f.backupSvText ?? '' }
      const text = say(room, GOALIE_POOL, { backupBetter: f.backupBetter && !!f.backupSvText }, `gk:${f.playerId}`, slots)
      const replies = reply(room, cast.asstGM.id, 'goalie', f.backupBetter && f.backupSvText ? 'for' : 'against', f.playerId, slots)
      return {
        id,
        speakerId: cast.headCoach.id,
        title: `${f.name} has lost his game`,
        intro: [{ speakerId: cast.headCoach.id, text: withRecord(room, 'headCoach', text, f.playerId) }],
        ...(replies.length ? { replies } : {}),
        options: [
          { id: 'swap', label: `Start ${f.backupName}`, detail: `${f.backupName} takes the net; ${f.name} backs up`, action: { type: 'swapGoalies' } },
          { id: 'keep', label: `Stay with ${f.name}`, detail: `No change; ${f.name} keeps the net`, action: { type: 'none' } },
        ],
        defaultOptionId: 'keep',
        proposedOptionId: 'swap',
        subject: { kind: f.kind, playerId: f.playerId, name: f.name, otherId: f.backupId, otherName: f.backupName },
      }
    }
    case 'devFocusUnset':
      return {
        id,
        speakerId: cast.asstCoach.id,
        title: `No development plan for ${f.name}`,
        intro: [
          {
            speakerId: cast.asstCoach.id,
            text: say(room, DEVPLAN_POOL, {}, `dev:${f.playerId}`, { name: f.name, where: f.where, area: f.suggested }),
          },
        ],
        options: [
          { id: 'set', label: `Focus his game on ${f.suggested}`, detail: `Set ${f.name}'s development plan to ${f.suggested}`, action: { type: 'setDevFocus', playerId: f.playerId } },
          { id: 'leave', label: 'Leave it to the staff', detail: `No plan set — ${f.name} develops on the general program`, action: { type: 'none' } },
        ],
        defaultOptionId: 'set',
        proposedOptionId: 'set',
        subject: { kind: f.kind, playerId: f.playerId, name: f.name, area: f.suggested },
      }
    case 'tacticMisfit':
      return {
        id,
        speakerId: cast.headCoach.id,
        title: `Our system doesn't fit this roster`,
        intro: [
          {
            speakerId: cast.headCoach.id,
            text: `We're asking these guys to play a game they don't have. I'd adjust how we play to suit what we've got.`,
          },
        ],
        ...((leanings.acTactics ?? 11) >= 14 || (leanings.acTactics ?? 11) <= 8
          ? { replies: reply(room, cast.asstCoach.id, 'tactic', (leanings.acTactics ?? 11) >= 14 ? 'for' : 'against', 'sys', {}) }
          : {}),
        options: [
          { id: 'shift', label: 'Adjust to the roster', detail: 'Shift the system toward what the players do well', action: { type: 'tactic', direction: f.direction } },
          { id: 'stand', label: 'Stand pat', detail: 'Trust the system; make the players fit it', action: { type: 'none' } },
        ],
        defaultOptionId: 'stand',
        proposedOptionId: 'shift',
        subject: { kind: f.kind },
      }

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
    case 'followUpInfo': {
      const speaker = cast[f.speaker]
      const when = f.lastMeeting ? 'at the last meeting' : weeksText(f.weeksAgo)
      const slots = { when: capFirst(when), whenLower: when, what: f.what, whatHim: f.whatHim, stat: f.stat, name: f.name }
      const lead = f.plan
        ? say(room, FOLLOW_PLAN_POOL, { verdict: f.verdict }, `fu:${f.key}`, slots)
        : f.benched
          ? say(room, FOLLOW_BENCH_POOL, {}, `fu:${f.key}`, slots)
          : say(room, FOLLOW_LEAD_POOL, f.hurtNow ? { hurtNow: true } : f.team ? { team: true } : {}, `fu:${f.key}`, slots)
      const verdict = say(room, FOLLOW_VERDICT_POOL, { backed: f.backed, verdict: f.verdict }, `fv:${f.key}`, slots)
      const title = f.team ? 'Since the last change' : `${f.name}, since`
      return {
        ...info(id, speaker.id, title, f.benched || f.plan ? lead : `${lead} ${verdict}`.trim(), f.facts),
        followKey: f.key,
        followMeta: { speaker: f.speaker, verdict: f.verdict, backed: f.backed, name: f.name },
      }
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

function weeksText(weeks: number): string {
  if (weeks <= 1) return 'last week'
  if (weeks <= 3) return `${weeks === 2 ? 'two' : 'three'} weeks ago`
  if (weeks <= 5) return 'about a month ago'
  const words = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
  return `${words[weeks] ?? String(weeks)} weeks ago`
}

/* ────────────────────────── the room's memory (persisted) ────────────────────────── */

/** One decision taken at a staff meeting, with the numbers it started from,
 *  so a later meeting can say what happened since. JSON-safe; in the save. */
export interface StaffDecisionRecord {
  year: number
  day: number
  kind: StaffFinding['kind']
  speaker: keyof StaffCast
  /** What was actually done (the chosen option's action type). */
  action: StaffAction['type']
  /** The chosen option was the pitching staff member's own proposal. */
  backed: boolean
  /** The AGM resolved it (delegated or simmed past). */
  delegated: boolean
  playerId?: string
  name?: string
  lineIdx?: number
  toLine?: number
  otherId?: string
  otherName?: string
  base: { gp: number; pts: number; goals: number; saves: number; sa: number; ahlGp: number; ahlPts: number; teamW: number; teamL: number; teamO: number; ovr?: number }
  /** Development plans: the area his practice was pointed at. */
  area?: string
  /** Followed up already (each decision comes back once). */
  done?: boolean
}

export interface StaffMeetingMemory {
  /** Variant ids spoken at the last few meetings, newest last. */
  recentLines: string[]
  decisions: StaffDecisionRecord[]
  /** When the last meeting sat (for "at the last meeting"). */
  lastMeeting?: { year: number; day: number }
  /** Briefings already given on a man (`kind:playerId`), so the room does
   *  not read the same slump or the same grievance out every meeting. */
  briefed?: Array<{ key: string; year: number; day: number }>
  /** How each voice's calls have aged (follow-ups judged right or wrong). */
  trackRecord?: StaffTrackRecord
}

export function emptyStaffMemory(): StaffMeetingMemory {
  return { recentLines: [], decisions: [] }
}

/** Speaker id → cast key. */
export function castKeyOf(speakerId: string): keyof StaffCast {
  return speakerId === 'hc' ? 'headCoach' : speakerId === 'py' ? 'physio' : speakerId === 'agm' ? 'asstGM' : 'asstCoach'
}
