/**
 * A player's spoken reply to a GM meeting — the authored, first-person line for
 * a branch the interaction engine has already resolved.
 *
 * The interaction engine (`interactions.ts`) has ALREADY decided the outcome:
 * the morale delta, whether it escalated to a trade demand, and a deterministic
 * `outcome` line. `outcome` is NARRATION — "Lizotte appreciated being heard, even
 * if nothing was promised." It belongs on a card, not in a mouth, so this module
 * supplies a deterministic first-person line for every branch the engine can
 * resolve. The line never changes the delta or the escalation.
 *
 * Selection is seeded on the player and the topic, so the same man in the same
 * situation says the same thing twice, and two different men do not.
 *
 * (The optional local-model writer that once raised this ceiling was removed
 * 2026-12-13; these authored lines are the whole feature now.)
 *
 * Pure and dependency-free (type-import only).
 */

import type { ReactionSpec } from '@engine/league/interactions'

/** Lines are written to work for any topic; the mood is what has to land. */
const FALLBACK_LINES: Record<ReactionSpec['direction'], readonly string[]> = {
  escalating: [
    "Then we're done talking. Get me out of here — I'll take the call from anyone.",
    "That's the answer, is it. Fine. Find me a team that wants me, because this one clearly doesn't.",
    "I've said my piece twice now. Next time you hear from me it'll be through my agent.",
    "No. I'm not doing another year of this. Move me.",
  ],
  pleased: [
    "That's all I wanted to hear. I'll go and earn it.",
    "Appreciate you being straight with me. You'll see it on the ice.",
    "Good. That's the conversation I came in for — thanks for taking it seriously.",
    "Honestly? That's a weight off. I'll be fine.",
  ],
  reassured: [
    "I hear you. Nothing promised, but I'd rather know where I stand than guess.",
    "Alright. I'll keep my head down and we'll talk again in a month.",
    "That's fair enough. I just needed someone to actually listen to it.",
    "Okay. I'm not going to make noise about it — but I'm not forgetting it either.",
  ],
  neutral: [
    "Right. I'll take that away and think on it.",
    "Understood. Nothing more from me for now.",
    "Sure. We'll see how it goes.",
    "Fine. You know where I am.",
  ],
  unsettled: [
    "Not what I was hoping for, but it's your call. I'll deal with it.",
    "I'll wear it. Doesn't mean I agree with it.",
    "Alright. I'd be lying if I said I was happy, though.",
    "Okay. I'll leave it there before I say something I regret.",
  ],
  angry: [
    "That's rubbish and you know it. I've earned better than that.",
    "So that's it? I come in here and get told to be patient. Great.",
    "Don't sell me that. I've been here long enough to tell when I'm being managed.",
    "Unbelievable. Ask me again in a month and see what mood I'm in.",
  ],
}

/** Small stable hash — same player, same topic, same line. */
function seedOf(spec: ReactionSpec): number {
  const key = `${spec.playerName}|${spec.kind}|${spec.tone}|${spec.direction}`
  let h = 2166136261
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * The player's own words for a resolved reaction.
 *
 * Always returns real first-person dialogue — never narration — so a caller can
 * quote it directly.
 */
export function fallbackReactionLine(spec: ReactionSpec): string {
  const pool = FALLBACK_LINES[spec.direction]
  return pool[seedOf(spec) % pool.length]!
}
