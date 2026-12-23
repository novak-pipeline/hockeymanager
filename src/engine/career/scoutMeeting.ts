/**
 * The scout meeting as a stop on the calendar: who sits, what our board says
 * against the public one, and the questions the scouts cannot settle
 * (scoutRoom.ts). It is called only when there is such a question; otherwise the
 * head of scouting runs the month himself.
 *
 * This module is PURE: the career layer digests the live scouting state into a
 * `ScoutMeetingInput`; this turns it into a `ScoutMeetingScene` whose options
 * carry an executable `ScoutMeetingAction`. It never mutates and never decides an
 * outcome — the engine applies the chosen action, deterministically.
 */

import type { MeetingSpeaker, MeetingLine } from './boardMeeting'
import type { ScoutTarget, ScoutFocus } from '@domain/scouting'
import type { BuiltScoutAsk, ScoutAsk, ScoutRoomAction } from './scoutRoom'

/* ────────────────────────── the executable action ────────────────────────── */

/** What accepting an option actually does. `none` = leave things as they are. */
export type ScoutMeetingAction =
  | { type: 'none' }
  /** Pin a flagged prospect to the shortlist (career.shortlistProspect). */
  | { type: 'track'; playerId: string }
  /** Re-aim a scout onto a coverage gap (career.assignScoutTarget). */
  | { type: 'refocus'; scoutId: string; target: ScoutTarget; focus: ScoutFocus }
  /** The answer to an argument (scoutRoom.ts). `track` and `refocus` live on for meetings saved before it. */
  | ScoutRoomAction

export interface ScoutMeetingProposalOption {
  id: string
  label: string
  /** The receipt preview — what accepting commits you to. */
  detail: string
  /** An argument's answers: what goes up, what follows, whose side it is. */
  stake?: string
  result?: string
  side?: 'for' | 'against' | 'none'
  action: ScoutMeetingAction
}

export interface ScoutMeetingProposal {
  id: string
  /** Which cast member is pitching (speaker id). */
  speakerId: string
  title: string
  intro: MeetingLine[]
  options: ScoutMeetingProposalOption[]
  /** Option the Head of Scouting applies if you delegate/skip. */
  defaultOptionId: string
  /** The argument itself. */
  ask?: ScoutAsk
}

/** One prospect on the board summary (riser or faller vs the public consensus). */
export interface ScoutBoardLine {
  playerId: string
  name: string
  position: string
  /** e.g. "+14 vs consensus" or "R1 · #8". */
  note: string
}

export interface ScoutMeetingScene {
  day: number
  year: number
  cast: MeetingSpeaker[]
  hostId: string
  opening: MeetingLine[]
  /** Prospects your board has climbed above the public consensus. */
  risers: ScoutBoardLine[]
  /** Prospects your board has slid below the consensus. */
  fallers: ScoutBoardLine[]
  /** Human-readable coverage gaps (positions/regions you're thin on). */
  gaps: string[]
  proposals: ScoutMeetingProposal[]
  /** Earlier calls this meeting reports on (ScoutCall ids). */
  payoffs?: string[]
}

/* ────────────────────────── digested input (from live state) ────────────────────────── */

/** A flagged prospect the GM can pin from the meeting. */
export interface TrackableFind {
  playerId: string
  name: string
  position: string
  grade: string
  reason: string
}

/** A scout who can be re-aimed onto a coverage gap. */
export interface RefocusCandidate {
  scoutId: string
  scoutName: string
  target: ScoutTarget
  focus: ScoutFocus
  /** Where he'd go, e.g. "Sweden" or "the draft class". */
  label: string
  /** Why — the gap he'd close, e.g. "you have no coverage in Sweden". */
  why: string
}

export interface ScoutMeetingInput {
  cast: MeetingSpeaker[]
  hostId: string
  day: number
  year: number
  risers: ScoutBoardLine[]
  fallers: ScoutBoardLine[]
  gaps: string[]
  /** Flagged prospects the GM hasn't triaged (up to a couple become "track" items). */
  trackable: TrackableFind[]
  /** At most one refocus proposal — the biggest gap. */
  refocus: RefocusCandidate | null
}

/* ────────────────────────── scene composition ────────────────────────── */

/** The meeting around the questions the scouts brought. */
export function buildScoutMeetingScene(
  input: ScoutMeetingInput, room: { cast: MeetingSpeaker[]; hostId: string; opening: string; asks: readonly BuiltScoutAsk[]; payoffs?: string[] },
): ScoutMeetingScene {
  const { day, year, risers, fallers, gaps } = input
  return {
    day, year, risers, fallers, gaps, cast: room.cast, hostId: room.hostId,
    opening: [{ speakerId: room.hostId, text: room.opening }],
    proposals: room.asks.map((a) => ({
      id: a.id, speakerId: a.speakerId, title: a.title, intro: a.ask.takes.map((t) => ({ speakerId: t.speakerId, text: t.text })),
      options: a.options, defaultOptionId: a.defaultOptionId, ask: a.ask,
    })),
    ...(room.payoffs?.length ? { payoffs: room.payoffs } : {}),
  }
}

/** The delegated choices: apply each item's safe default (Head of Scouting runs it). */
export function delegatedScoutChoices(scene: ScoutMeetingScene): Record<string, string> {
  const out: Record<string, string> = {}
  for (const p of scene.proposals) out[p.id] = p.defaultOptionId
  return out
}
