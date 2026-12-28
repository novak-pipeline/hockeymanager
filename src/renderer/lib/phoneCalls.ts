/**
 * phoneCalls.ts — who is on the line, and what they actually SAY.
 *
 * The living phone used to quote whatever string the inbox happened to hold. Those
 * strings are written for a *card*: third-person narration, stage directions, and
 * UI consequence hints. Put in a caller's mouth they were nonsense —
 * the owner ringing you to say "the owner is looking at the balance sheet", a
 * winger phoning to narrate himself closing your office door, a club's front
 * office reading out an asset list. That is the "calls make no sense" bug.
 *
 * The rule this module enforces: **the phone rings only when somebody is actually
 * speaking, and the call card shows only their words.** (Calls are text only;
 * synthesised voices were removed 2026-12-13.)
 *
 *   • An authored office scene is prose with dialogue embedded in it. We lift the
 *     dialogue (`spokenFromScene`) to know that somebody speaks. A scene with no real
 *     dialogue in it has nobody on the line: it waits in its thread on the phone.
 *   • A player concern is already first-person speech, so it is quoted whole.
 *   • The owner and rival GMs get an authored first-person line from the engine
 *     (`spoken`), separate from the written body.
 *
 * Pure and renderer-agnostic so the whole trigger table is unit-testable without
 * mounting React.
 */
import type { InboxView, OwnerRequestView, PlayerInteractionView } from '../../worker/protocol'
import type { StaffView, TradesView } from '@engine/career/views'
import type { PhoneView } from '@engine/phone/view'
import type { ScreenId } from '../components/NavContext'

/** Who is talking in an authored scene. Mirrors DecisionEvent['speaker']. */
export type SceneSpeaker = 'player' | 'agent' | 'owner' | 'press'

/** A unified incoming call, whoever is on the line. */
export interface PhoneCall {
  id: string
  callerName: string
  callerRole: string
  faceId?: string
  /** Only what the caller says out loud, never narration. */
  spoken: string
  actionLabel: string
  actionTarget: ScreenId
  /** A talk on the phone itself (docs/PHONE.md): the engine runs the exchange. */
  talkId?: string
  /** A player's call (or his agent's, or the owner about him): Answer opens this thread on the Phone page. */
  threadId?: string
  /** He is at your door, not on the phone. */
  door?: true
  /** Things you can say right now. */
  options?: Array<{ id: string; label: string }>
  /** The owner's question: yes or no, on the line. */
  owner?: true
}

/** Minimum words for a quoted run to count as a real utterance rather than a
 *  fragment lifted out of a sentence ("something to announce"). */
const MIN_SPOKEN_WORDS = 6

/**
 * Lift the spoken line out of an authored scene, or null when nobody speaks in it.
 *
 * Takes the LAST substantial quoted run: scenes with two speakers (a reporter's
 * question, then the player's reaction to it) must not put the first man's words
 * in the second man's mouth, and the last thing said is the thing you answer.
 * "Substantial" = a whole sentence of at least MIN_SPOKEN_WORDS, which rejects
 * quoted sentence-fragments and quoted newspaper phrases.
 */
export function spokenFromScene(scene: string): string | null {
  const norm = scene.replace(/[“”]/g, '"')
  let best: string | null = null
  for (const m of norm.matchAll(/"([^"]+)"/g)) {
    const q = (m[1] ?? '').trim()
    if (q.split(/\s+/).length >= MIN_SPOKEN_WORDS && /[.!?]$/.test(q)) best = q
  }
  return best
}

/** Name, role label and face for the man speaking in a scene. */
function sceneCaller(
  speaker: SceneSpeaker,
  it: PlayerInteractionView,
  staff: StaffView | null,
): { callerName: string; callerRole: string; faceId?: string } {
  switch (speaker) {
    case 'owner':
      return {
        callerName: staff?.owner.name ?? 'The Owner',
        callerRole: 'Club Owner',
        ...(staff?.owner.faceId ? { faceId: staff.owner.faceId } : {}),
      }
    case 'press':
      return { callerName: 'The beat writer', callerRole: 'Press' }
    case 'agent':
      return {
        callerName: `${it.playerName}'s agent`,
        callerRole: 'Player agent',
      }
    case 'player':
    default:
      return {
        callerName: it.playerName,
        callerRole: 'Player',
        ...(it.faceId ? { faceId: it.faceId } : {}),
      }
  }
}

/**
 * Turn one open talk into a ring, or null when it only waits on the phone. The strip
 * rings and nothing more: Answer opens the call on the Phone page, where the talk has
 * room (docs/PHONE.md, "When a player calls").
 *
 * A scene that happens in your office comes to the door when somebody in it speaks; one
 * that is pure narration waits in its thread. The coach about a feud never interrupts.
 */
export function callFromInteraction(
  it: PlayerInteractionView,
  staff: StaffView | null,
): PhoneCall | null {
  if (it.inPerson) return null
  const base = { id: it.id, spoken: it.spoken ?? it.message, actionLabel: '', actionTarget: 'phone' as const, talkId: it.talkId ?? `pi:${it.id}`, threadId: it.threadId ?? `player:${it.playerId}` }
  if (!it.scene) return { ...base, callerName: it.playerName, callerRole: it.kind === 'oldHand' ? 'Former player' : 'Player', ...(it.faceId ? { faceId: it.faceId } : {}) }
  const spoken = it.spoken ?? spokenFromScene(it.message)
  if (!spoken) return null // narration: nobody is on the line
  return { ...base, ...sceneCaller(it.speaker ?? 'player', it, staff), spoken, ...(it.office ? { door: true as const } : {}) }
}

/** The overall-rating floor at which a trade offer is worth ringing about;
 *  routine offers stay in the Trades tab. */
const BLOCKBUSTER_OVR = 78

/**
 * Rank every live call and return the first one the GM hasn't dealt with. The
 * owner outranks a rival GM's blockbuster, which outranks a player's concern.
 */
export function pickCall(args: {
  ownerReq: OwnerRequestView | null
  trades: TradesView | null
  inbox: InboxView | null
  staff: StaffView | null
  /** The phone's own calls: rival GMs, agents. */
  phone?: PhoneView | null
  /** Call ids already rung (this career). */
  seen: ReadonlySet<string>
  /** Loop audit F4: the GM is standing at the trade desk, with the offers in
   *  front of him. A rival GM ringing about one of them is the same decision
   *  twice — the card already carries his pitch. */
  atTradeDesk?: boolean
}): PhoneCall | null {
  const { ownerReq, trades, inbox, staff, seen } = args

  if (ownerReq?.spoken) {
    const id = `owner:${ownerReq.kind}:${hashStr(ownerReq.body)}`
    if (!seen.has(id)) {
      return {
        id,
        callerName: staff?.owner.name ?? 'The Owner',
        callerRole: 'Club Owner',
        ...(staff?.owner.faceId ? { faceId: staff.owner.faceId } : {}),
        spoken: ownerReq.spoken,
        actionLabel: 'Take it upstairs →',
        actionTarget: 'board',
        owner: true,
      }
    }
  }

  // The GM's own contract: he rings about each offer once, and the paper is on its own screen.
  const own = args.phone?.board
  if (own && !seen.has(own.id)) {
    return {
      id: own.id, callerName: staff?.owner.name ?? 'The Owner', callerRole: 'Club Owner', ...(staff?.owner.faceId ? { faceId: staff.owner.faceId } : {}),
      spoken: own.spoken, actionLabel: 'Read the offer →', actionTarget: 'gmCareer',
    }
  }

  for (const o of args.atTradeDesk ? [] : trades?.incoming ?? []) {
    const id = `trade:${o.offerId}`
    if (seen.has(id)) continue
    if (!o.spoken) continue // an offer with no pitch is paperwork, not a call
    const headliner = [...o.receive.players, ...o.give.players].sort((a, b) => b.overall - a.overall)[0]
    if (!headliner || headliner.overall < BLOCKBUSTER_OVR) continue
    return {
      id,
      callerName: o.gmName ?? `${o.receive.teamName} — front office`,
      callerRole: `${o.receive.teamAbbr} General Manager`,
      spoken: o.spoken,
      actionLabel: 'See the offer →',
      actionTarget: 'trades',
    }
  }

  for (const it of inbox?.interactions ?? []) {
    // A man hanging them up is not angry, so his talk is filed as mild; it is a call all the same.
    // (an old player asking for work rings too)
    if ((it.severity !== 'serious' && it.kind !== 'retiring' && it.kind !== 'oldHand' && it.kind !== 'good') || seen.has(it.id) || it.byGm) continue
    const call = callFromInteraction(it, staff)
    if (call) return call
  }
  const ring = args.phone?.rings.find((r) => !r.letGo && !seen.has(r.talkId))
  if (ring) {
    return {
      id: ring.talkId, talkId: ring.talkId, callerName: ring.name, callerRole: ring.sub, ...(ring.faceId ? { faceId: ring.faceId } : {}),
      spoken: '', actionLabel: '', actionTarget: 'phone',
    }
  }
  return null
}

/** Stable, compact hash of a string — for a seen-key on callers without an id. */
export function hashStr(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0
  return h.toString(36)
}
