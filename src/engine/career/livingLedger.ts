/**
 * The Living Ledger — Layer 0 of the Narrative Engine (docs/NARRATIVE-ENGINE.md).
 *
 * Actions have witnesses. Every meaningful GM action is recorded as a
 * WorldAction; the stakeholders who'd plausibly learn of it react in character
 * and on a delay — a leak to the press, a knock on your office door, a quiet
 * word from an agent — always with explicit "because you…" attribution. What
 * doesn't erupt now becomes RESIDUE: a permanent flag the world remembers
 * ("he knows he was shopped") that resurfaces later.
 *
 * Design rules enforced here:
 *  - No omniscience: a player only reacts once he'd plausibly KNOW (a quiet
 *    shop must leak first; an open shop he reads about at breakfast).
 *  - Conservation of drama: at most MAX_OPEN_THREADS scheduled person-scenes
 *    at once — overflow collapses into residue instead of spam.
 *  - Compounding: a second offense against the same man escalates.
 *
 * Pure + deterministic (seeded Rng), JSON-safe (lives in the save).
 */
import type { Player } from '@domain'
import type { Rng } from '@engine/shared/rng'
import type { InteractionOption } from '@engine/league/interactions'
import {
  markUsed,
  renderTemplate,
  selectVariant,
  type ContentCtx,
  type ContentUse,
  type ContentVariant,
} from '@engine/story/contentEngine'

/* ────────────────────────────── types ────────────────────────────── */

export type WorldActionKind = 'shopped' | 'scratched' | 'sentDown' | 'released'

export interface WorldAction {
  id: string
  kind: WorldActionKind
  year: number
  day: number
  playerId: string
  playerName: string
  /** quiet = feelers to a few GMs (can leak); open = league/public knowledge. */
  visibility: 'quiet' | 'open'
}

export type LedgerReactionKind = 'mediaLeak' | 'confrontation' | 'agentNote' | 'roomRipple'

/** A scheduled in-character response to a WorldAction. JSON-safe. */
export interface PendingLedgerReaction {
  id: string
  actionId: string
  kind: LedgerReactionKind
  playerId: string
  dueDay: number
  /** 0 = first offense; 1+ escalates tone and stakes. */
  escalation: number
}

export type ResidueKind = 'wasShopped' | 'wasScratched' | 'wasDemoted' | 'wasDismissed'

/** What the world permanently remembers about what you did to a man. */
export interface ResidueFlag {
  playerId: string
  kind: ResidueKind
  year: number
  day: number
  actionId: string
  /** Whether HE knows. A quiet shop that never leaked is residue only you
   *  and three rival GMs carry — until the day it surfaces. */
  known: boolean
}

/* ─────────────────────────── scheduling ─────────────────────────── */

/**
 * Personality bands on the scale personalities are ACTUALLY generated on:
 * 1–20 (generate.ts makePersonality, the offseason intake, the mod schema).
 * These used to be written as if the scale were 0–100 (temperament < 45,
 * ambition > 55, professionalism > 60…), which made every "hot-headed" test
 * true and every "proud / professional" test false — one flat reaction for
 * every man (depth audit 2026-09, PHASE 0).
 */
export const PERSONALITY = {
  /** At or below: a short fuse. */
  HOT_TEMPER: 9,
  /** At or above: slow to boil. */
  CALM_TEMPER: 10,
  /** Above: wants more than he has. */
  AMBITIOUS: 11,
  /** Above: handles things through the proper channels. */
  PROFESSIONAL: 12,
  /** At or above: a pro's pro — says it to your face, calmly. */
  CONSUMMATE_PRO: 14,
  /** At or above: has given this room years and feels it. */
  LOYAL: 13,
  /** Below: one foot out of the door already. */
  DISLOYAL: 8,
} as const

/** Cap on concurrently scheduled person-scenes (confrontations/agent notes)
 *  so consequences land as scenes, not spam. Overflow → residue. */
export const MAX_OPEN_THREADS = 3

export interface ScheduleArgs {
  action: WorldAction
  player: Player
  rng: Rng
  /** Prior residue for this player (compounding check). */
  priorResidue: ResidueFlag[]
  /** Currently scheduled person-scenes for the user club (conservation). */
  openThreads: number
  nextId: () => string
}

export interface ScheduleResult {
  reactions: PendingLedgerReaction[]
  residue: ResidueFlag[]
}

/**
 * Decide who reacts to an action, how, and when. Returns the scheduled
 * reactions plus any immediate residue. Personality shapes everything:
 * a low-temperament vet storms in; a professional asks through his agent;
 * a man who already asked out is quietly relieved (no scene at all).
 */
export function scheduleReactions(args: ScheduleArgs): ScheduleResult {
  const { action, player, rng, priorResidue, openThreads, nextId } = args
  const reactions: PendingLedgerReaction[] = []
  const residue: ResidueFlag[] = []
  const p = player.personality
  const capped = openThreads >= MAX_OPEN_THREADS
  const repeat = priorResidue.some((r) => r.kind === residueFor(action.kind) && r.year === action.year)
  const escalation = repeat ? 1 : 0

  const flag = (known: boolean): ResidueFlag => ({
    playerId: action.playerId, kind: residueFor(action.kind),
    year: action.year, day: action.day, actionId: action.id, known,
  })

  switch (action.kind) {
    case 'shopped': {
      // Quiet feelers leak ~40% (more GMs talk than you'd like); an open shop
      // is known immediately. Once it's known, HE reacts — unless he's the one
      // who wanted out, in which case relief is the whole story (no scene).
      const leaks = action.visibility === 'open' || rng.chance(0.4)
      if (!leaks) {
        residue.push(flag(false))
        // A careful agent still hears things ~25% of the time — a quiet word,
        // not a headline. Costs little today; remembered forever.
        if (!capped && rng.chance(0.25)) {
          reactions.push({ id: nextId(), actionId: action.id, kind: 'agentNote', playerId: action.playerId, dueDay: action.day + 2 + rng.int(3), escalation })
        }
        break
      }
      const leakDay = action.day + (action.visibility === 'open' ? 0 : 1 + rng.int(3))
      reactions.push({ id: nextId(), actionId: action.id, kind: 'mediaLeak', playerId: action.playerId, dueDay: leakDay, escalation })
      const wantsOut = player.morale < 35
      if (!wantsOut && !capped) {
        reactions.push({ id: nextId(), actionId: action.id, kind: 'confrontation', playerId: action.playerId, dueDay: leakDay + 1, escalation })
      } else {
        residue.push(flag(true))
      }
      break
    }
    case 'scratched': {
      // A healthy scratch stings in proportion to pride. First time: he takes
      // it (residue). A repeat, or a proud low-temperament vet: he's at your door.
      const proud = p.temperament <= PERSONALITY.HOT_TEMPER && p.ambition > PERSONALITY.AMBITIOUS
      if ((repeat || proud) && !capped) {
        reactions.push({ id: nextId(), actionId: action.id, kind: 'confrontation', playerId: action.playerId, dueDay: action.day + 1, escalation })
      } else if (!capped && p.professionalism > PERSONALITY.PROFESSIONAL && rng.chance(0.5)) {
        reactions.push({ id: nextId(), actionId: action.id, kind: 'agentNote', playerId: action.playerId, dueDay: action.day + 2, escalation })
      }
      residue.push(flag(true))
      break
    }
    case 'sentDown': {
      // He's in Wilkes-Barre now — the reaction arrives by phone, not door.
      if (!capped) {
        reactions.push({ id: nextId(), actionId: action.id, kind: 'agentNote', playerId: action.playerId, dueDay: action.day + 1 + rng.int(2), escalation })
      }
      residue.push(flag(true))
      break
    }
    case 'released': {
      // The man is gone; the ROOM reacts. His friends notice how it was done.
      reactions.push({ id: nextId(), actionId: action.id, kind: 'roomRipple', playerId: action.playerId, dueDay: action.day + 1, escalation })
      break
    }
  }
  return { reactions, residue }
}

function residueFor(kind: WorldActionKind): ResidueKind {
  switch (kind) {
    case 'shopped': return 'wasShopped'
    case 'scratched': return 'wasScratched'
    case 'sentDown': return 'wasDemoted'
    case 'released': return 'wasShopped' // released players hold no future residue; placeholder unused
  }
}

/* ────────────────── residue at the negotiation table ────────────────── */

/**
 * What the world's memory costs you when this player's camp sits down.
 * Known residue (he KNOWS he was shopped/scratched/demoted, this year or
 * last) hardens the open: the ask climbs ~4% per grudge (capped at two) and
 * patience shortens — and the agent says why, so the receipt is explicit.
 */
export function grudgeContext(
  flags: ResidueFlag[],
  playerId: string,
  year: number
): { askMult: number; patienceHit: number; lines: string[] } {
  const grudges = flags.filter(
    (f) => f.playerId === playerId && f.known && f.year >= year - 1
  )
  if (grudges.length === 0) return { askMult: 1, patienceHit: 0, lines: [] }
  const seen = new Set<ResidueKind>()
  const lines: string[] = []
  for (const g of grudges) {
    if (seen.has(g.kind)) continue
    seen.add(g.kind)
    if (g.kind === 'wasShopped') {
      lines.push(`Before we talk numbers: my client knows his name was on the block in ${g.year}. He stayed professional about it. It is, however, context for everything that follows.`)
    } else if (g.kind === 'wasScratched') {
      lines.push(`We both remember the healthy scratches. He answered them on the ice — but a player of his standing doesn't forget watching from the press box, and neither do I.`)
    } else if (g.kind === 'wasDemoted') {
      lines.push(`You put him through waivers in ${g.year}. He cleared, he reported, he produced. Today the invoice for that week arrives.`)
    } else if (g.kind === 'wasDismissed') {
      lines.push(`He came to you in ${g.year} with something that mattered to him and left that office with nothing. He is a professional, so he never said it publicly. He said it to me.`)
    }
  }
  const n = Math.min(grudges.length, 2)
  return { askMult: 1 + n * 0.04, patienceHit: n * 8, lines }
}

/* ─────────────────────── reaction copy (the product) ─────────────────────── */
/* Written to the NARRATIVE-ENGINE.md standard: specific, in-character,
 * economical, consequence-aware — and served through the Content Engine:
 * the MOST SPECIFIC eligible variant wins, and with a ledger attached nothing
 * repeats verbatim within a season (EXCELLENCE.md B4.5). Writers extend these
 * pools without touching logic. Slots: {name} {last} {age}. */

export interface ReactionCopy {
  headline: string
  body: string
  /** For confrontations: what he says to your face + the response options. */
  message?: string
  options?: InteractionOption[]
}

const CONFRONT_OPTIONS: InteractionOption[] = [
  { id: 'promise', label: 'Level with him — and promise him clarity', tone: 'promise' },
  { id: 'supportive', label: 'Reassure him: this is how the business works', tone: 'supportive' },
  { id: 'firm', label: 'Tell him straight: everyone is tradeable', tone: 'firm' },
  { id: 'dismissive', label: 'This meeting is over', tone: 'dismissive' },
]

/** Leak stories: text = headline, text2 = body. Keyed on how you shopped him. */
const LEAK_POOL: ContentVariant[] = [
  { id: 'leak.open.memo', conditions: { visibility: 'open' },
    text: `{name} openly available, league sources say`,
    text2: `You put {name} on the market and made no secret of it. Every desk in the league has the memo by lunch — and so does his.` },
  { id: 'leak.open.phone', conditions: { visibility: 'open' },
    text: `{name} on the block`,
    text2: `The listing you posted this morning is the league's worst-kept secret by evening. {last} heard it the way everyone else did: from his phone.` },
  { id: 'leak.quiet.talked', conditions: { visibility: 'quiet' },
    text: `Sources: {name} quietly available`,
    text2: `You shopped {name} to a handful of front offices. One of them talked. The story is out, and {last} now knows his name was in other people's mouths before it was in yours.` },
  { id: 'leak.quiet.feelers', conditions: { visibility: 'quiet' },
    text: `Report: {name} shopped behind the scenes`,
    text2: `The feelers you put out on {name} found their way to a beat writer. Quiet was the plan; quiet is over.` },
  { id: 'leak.quiet.threegm', conditions: { visibility: 'quiet' },
    text: `Whispers around the league: {name}'s name is out there`,
    text2: `Three general managers heard {name}'s name from you this week. Before it was out a fourth had heard it from one of them, and he tells reporters things. That is how quiet ends.` },
  // Chronicle-callback variants: when provenance exists these OUTRANK the plain
  // lines (extra condition = higher specificity) and cite real history.
  { id: 'leak.quiet.provenance', conditions: { visibility: 'quiet', hasProvenance: true },
    text: `Sources: {name} available — quietly`,
    text2: `You shopped {name}{callback: — {cb.phrase} —} to a handful of front offices, and one of them talked. Whatever story you planned to tell him, a beat writer is telling it first.` },
  { id: 'leak.open.provenance', conditions: { visibility: 'open', hasProvenance: true },
    text: `{name} on the market, and everyone knows it`,
    text2: `The league got the memo by lunch: {name}{callback: — {cb.phrase} —} can be had. Openness has its price, and the first installment is that he read it too.` },
]

/** What he says at your door. Escalation gates the repeat scene; the action
 *  (shopped vs. healthy-scratched) picks the family; personality gates the
 *  rest (a variant's condition count IS its priority — siblings are authored
 *  at equal specificity so no one line dominates; see the content-pool craft
 *  rules). Thresholds are on the real 1–20 personality scale. */
const CONFRONT_POOL: ContentVariant[] = [
  // ── shopped ──
  { id: 'confront.repeat', conditions: { actionKind: 'shopped', minEscalation: 1 },
    text: `"We did this dance already. You shopped me, I stayed, I kept my mouth shut. Now my name's out there again — so either move me or tell me to my face that this is how it ends here."` },
  { id: 'confront.hot.loyal', conditions: { actionKind: 'shopped', maxEscalation: 0, maxTemperament: PERSONALITY.HOT_TEMPER, minLoyalty: PERSONALITY.LOYAL },
    text: `"I find out from a REPORTER that I'm on the block? After everything I've given this room? You want to trade me, fine — but you look me in the eye first."` },
  { id: 'confront.hot', conditions: { actionKind: 'shopped', maxEscalation: 0, maxTemperament: PERSONALITY.HOT_TEMPER },
    text: `"I find out from a REPORTER that I'm on the block? You want to trade me, fine — but you look me in the eye first."` },
  { id: 'confront.pro', conditions: { actionKind: 'shopped', maxEscalation: 0, minProfessionalism: PERSONALITY.CONSUMMATE_PRO, minTemperament: PERSONALITY.CALM_TEMPER },
    text: `"I'm not here to blow up. I saw the report. I'd rather hear it from you: am I part of this team's plans, or am I an asset? I can handle either answer — I can't handle reading it."` },
  { id: 'confront.loyal', conditions: { actionKind: 'shopped', maxEscalation: 0, minLoyalty: PERSONALITY.LOYAL, minTemperament: PERSONALITY.CALM_TEMPER },
    text: `"I turned down more money to stay here. I'm not saying that to guilt you — I'm saying it so you understand why reading my name in a trade column hurt more than it should have."` },
  { id: 'confront.plain', conditions: { actionKind: 'shopped', maxEscalation: 0 },
    text: `"So the rumors are real. Look — I'm not going to pretend that doesn't sting. What's the plan for me here?"` },
  // ── healthy scratch ──
  { id: 'confront.scratch.repeat', conditions: { actionKind: 'scratched', minEscalation: 1 },
    text: `"Twice now. I've watched two games from the press box with nothing wrong with me. If I'm not in your plans, say it — I'd rather be somewhere that wants to dress me."` },
  { id: 'confront.scratch.proud', conditions: { actionKind: 'scratched', maxEscalation: 0, maxTemperament: PERSONALITY.HOT_TEMPER, minAmbition: PERSONALITY.AMBITIOUS + 1 },
    text: `"A healthy scratch? Me? I've played through things in this league that would've put half that lineup on IR. I want to know who decided I was the problem, and I want to hear it from you."` },
  { id: 'confront.scratch.hot', conditions: { actionKind: 'scratched', maxEscalation: 0, maxTemperament: PERSONALITY.HOT_TEMPER },
    text: `"I found out I was out when I saw my name wasn't on the board. Nobody said a word. Is that how we do things here now?"` },
  { id: 'confront.scratch.pro', conditions: { actionKind: 'scratched', maxEscalation: 0, minProfessionalism: PERSONALITY.CONSUMMATE_PRO, minTemperament: PERSONALITY.CALM_TEMPER },
    text: `"I'm not here to complain. I just want to know what you need to see from me to get back in. Tell me what it is and I'll do it."` },
  { id: 'confront.scratch.plain', conditions: { actionKind: 'scratched', maxEscalation: 0 },
    text: `"Coach sat me. I get that it's his call — but you run this team, so I'm asking you: is this a message, or a plan?"` },
]

/** The setup line under "X wants a word" — WHY he is at your door. */
const CONFRONT_WHY: Record<WorldActionKind, string> = {
  shopped: 'He saw the report. He is standing in your office because you shopped him.',
  scratched: 'He watched the last game from the press box, healthy. He is standing in your office because you scratched him.',
  sentDown: 'He took the call from the minors. He wants to know why you sent him down.',
  released: 'He is gone, and the room wants to know why.',
}

const CONFRONT_OPTIONS_BY_KIND: Partial<Record<WorldActionKind, InteractionOption[]>> = {
  scratched: [
    { id: 'promise', label: 'Tell him what he has to show — and promise him a way back in', tone: 'promise' },
    { id: 'supportive', label: 'Reassure him: it is a rest, not a verdict', tone: 'supportive' },
    { id: 'firm', label: 'Tell him straight: the lineup is earned', tone: 'firm' },
    { id: 'dismissive', label: 'This meeting is over', tone: 'dismissive' },
  ],
}

/** Agent calls: text = headline, text2 = body. Keyed on what you did. */
const AGENT_POOL: ContentVariant[] = [
  { id: 'agent.demoted.waivers', conditions: { actionKind: 'sentDown' },
    text: `{last}'s agent: a call about the demotion`,
    text2: `"{name} cleared and reported — he's a pro. But you sent a {age}-year-old through waivers, and every GM in the league saw it. When his deal is up, we will both remember this week." He hangs up before you answer.` },
  { id: 'agent.demoted.message', conditions: { actionKind: 'sentDown' },
    text: `A frosty call from {last}'s camp`,
    text2: `"He'll play hard in the minors because that's who he is. Just understand the message you sent — because he received it." Because you assigned him down, this relationship now has a scar.` },
  { id: 'agent.scratched.plan', conditions: { actionKind: 'scratched' },
    text: `{last}'s agent checks in`,
    text2: `"No drama — but a healthy scratch for a player of his standing gets noticed. If there's a plan, share it with him. If there isn't, we should talk." The message is polite. The subtext is not.` },
  { id: 'agent.shopped.whispers', conditions: { actionKind: 'shopped' },
    text: `{last}'s agent has heard whispers`,
    text2: `"I'm not going to ask if you're shopping {name}, because we both know GMs talk. I'll just say: if his name is out there and he learns it from a reporter instead of you, that's a problem you chose." Nothing leaked — but his agent knows, and now you know he knows.` },
  { id: 'agent.shopped.direct', conditions: { actionKind: 'shopped' },
    text: `A pointed call from {last}'s representation`,
    text2: `"Two clubs called me this week to ask about {name}'s family situation. They don't do homework on players who aren't available. If something is happening, my client hears it from you first — that's not a request." You put his name out there; his agent is telling you the clock is running.` },
]

const ROOM_POOL: ContentVariant[] = [
  { id: 'room.oneword',
    text: `The room took notice of {last}'s exit`,
    text2: `Cutting {name} was your call to make — but he had friends in that room, and lockers don't empty quietly. A few players gave one-word answers at practice today. How you handle the next departure will decide whether this becomes a mood or a memory.` },
  { id: 'room.stall',
    text: `A quiet skate after {last}'s release`,
    text2: `{name}'s stall was cleared out before morning skate, and the players filed past it without looking. Nobody said anything to the press — which is itself something. The room understands the business; it is deciding what it understands about you.` },
]

export function reactionCopy(args: {
  kind: LedgerReactionKind
  action: WorldAction
  player: Player
  escalation: number
  rng: Rng
  /** The save's no-repeat ledger. Omit (or []) to disable repeat tracking. */
  ledger?: ContentUse[]
  year?: number
  day?: number
  /** Chronicle callback slots ({cb.*}). When present, provenance-citing
   *  variants become eligible and outrank the generic lines. */
  callback?: Record<string, string>
}): ReactionCopy {
  const { kind, action, player, escalation, rng } = args
  const ledger = args.ledger ?? []
  const year = args.year ?? action.year
  const day = args.day ?? action.day
  const last = player.name.split(' ').slice(-1)[0] ?? player.name
  const p = player.personality
  const slots = { name: player.name, last, age: String(player.age) }
  const ctx: ContentCtx = {
    visibility: action.visibility,
    actionKind: action.kind,
    escalation,
    temperament: p.temperament,
    professionalism: p.professionalism,
    loyalty: p.loyalty,
    ambition: p.ambition,
    morale: player.morale,
    hasProvenance: args.callback !== undefined,
  }
  const pick = (pool: ContentVariant[]): ContentVariant => {
    const v = selectVariant({ pool, ctx, rng, ledger, year })
    // Pools are authored with an unconditional fallback per family, so a null
    // here is a writing bug — fail soft to the first entry rather than crash.
    const chosen = v ?? pool[0]
    if (args.ledger) markUsed(args.ledger, chosen.id, year, day)
    return chosen
  }

  switch (kind) {
    case 'mediaLeak': {
      const v = pick(LEAK_POOL)
      return {
        headline: renderTemplate(v.text, slots, args.callback),
        body: renderTemplate(v.text2 ?? '', slots, args.callback),
      }
    }
    case 'confrontation': {
      const v = pick(CONFRONT_POOL)
      return {
        headline: `${player.name} wants a word`,
        body: CONFRONT_WHY[action.kind],
        message: renderTemplate(v.text, slots),
        options: CONFRONT_OPTIONS_BY_KIND[action.kind] ?? CONFRONT_OPTIONS,
      }
    }
    case 'agentNote': {
      const v = pick(AGENT_POOL)
      return { headline: renderTemplate(v.text, slots), body: renderTemplate(v.text2 ?? '', slots) }
    }
    case 'roomRipple': {
      const v = pick(ROOM_POOL)
      return { headline: renderTemplate(v.text, slots), body: renderTemplate(v.text2 ?? '', slots) }
    }
  }
}
