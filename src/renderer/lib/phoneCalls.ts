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
 *     dialogue (`spokenFromScene`) and show only that; the full scene still reads
 *     on its inbox card. A scene with no real dialogue in it has nobody on the
 *     line — it stays in the office, where its news item already points.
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
  /** Only what the caller says out loud. Never narration — the written card
   *  prose stays in the inbox, which is where the call's action deep-links. */
  spoken: string
  actionLabel: string
  actionTarget: ScreenId
  /** A talk on the phone itself (docs/PHONE.md): the engine runs the exchange. */
  talkId?: string
  /** An open conversation the GM can answer on the line. */
  interactionId?: string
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
 * Turn one open concern into a call — or null when it belongs in the office.
 *
 * `scene` interactions are authored dilemmas brought to you in person (their news
 * item announces who is raising it): they ring only if somebody
 * in them speaks. A plain concern is the player's own first-person words, so it
 * always rings and is spoken whole.
 */
export function callFromInteraction(
  it: PlayerInteractionView,
  staff: StaffView | null,
): PhoneCall | null {
  const base = { id: it.id, actionLabel: 'Talk it out →', actionTarget: 'inbox' as const, interactionId: it.id, options: it.options.map((o) => ({ id: o.id, label: o.label })) }
  // Brought to your office in person (the coach about a feud): not a call.
  if (it.inPerson) return null
  if (!it.scene) {
    return {
      ...base,
      callerName: it.playerName,
      callerRole: it.kind === 'oldHand' ? 'Former player' : 'Player',
      ...(it.faceId ? { faceId: it.faceId } : {}),
      spoken: it.message,
    }
  }
  const spoken = spokenFromScene(it.message)
  if (!spoken) return null // narration — nobody is on the line
  return { ...base, ...sceneCaller(it.speaker ?? 'player', it, staff), spoken }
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
    if ((it.severity !== 'serious' && it.kind !== 'retiring' && it.kind !== 'oldHand') || seen.has(it.id)) continue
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
