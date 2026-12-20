/**
 * The board's mail — the three notes ownership sends every season (the
 * preseason meeting's minutes, the AGM's report when he sat in for you, the
 * deadline checkpoint). They used to be one fixed sentence each, so season two
 * read word for word like season one (career bug hunt, round 2).
 *
 * Once-a-season beats need a cross-season memory, not the content engine's
 * per-season ledger: `pickSeasonal` skips any variant the save used in the
 * last three seasons before falling back to the one used longest ago.
 * Text follows the game-writing skill: facts from the caller, no hidden numbers.
 */
import type { ContentCtx, ContentUse, ContentVariant } from '@engine/story/contentEngine'
import { isEligible, markUsed, renderTemplate } from '@engine/story/contentEngine'
import { stableSeed } from '@engine/story/prose'
import { localizeVariant } from '@engine/story/l10n/localize'

export function pickSeasonal(
  pool: ContentVariant[],
  ctx: ContentCtx,
  key: string,
  ledger: ContentUse[],
  year: number,
  day: number,
  slots: Record<string, string>,
): { headline: string; body: string } | null {
  const eligible = pool.filter((v) => isEligible(v, ctx))
  if (eligible.length === 0) return null
  const spec = (v: ContentVariant): number => Object.keys(v.conditions ?? {}).length
  const top = Math.max(...eligible.map(spec))
  const best = eligible.filter((v) => spec(v) === top)
  const recent = new Set(ledger.filter((u) => u.year >= year - 3).map((u) => u.variantId))
  const fresh = best.filter((v) => !recent.has(v.id))
  let pick: ContentVariant
  if (fresh.length > 0) pick = fresh[stableSeed(key) % fresh.length]!
  else {
    const lastUse = new Map<string, number>()
    ledger.forEach((u, i) => lastUse.set(u.variantId, i))
    pick = [...best].sort((a, b) => (lastUse.get(a.id) ?? -1) - (lastUse.get(b.id) ?? -1))[0]!
  }
  markUsed(ledger, pick.id, year, day)
  pick = localizeVariant(pick)
  return { headline: renderTemplate(pick.text, slots), body: pick.text2 !== undefined ? renderTemplate(pick.text2, slots) : '' }
}

/** The AGM sat the preseason board meeting for you. ctx: mood ('warm'|'flat'|'cold'). */
export const BOARD_DELEGATED_POOL: ContentVariant[] = [
  { id: 'bd.dl.w.1', conditions: { mood: 'warm' }, text: `{agm} sat in for you with the board`, text2: `{agm} took the board meeting. The room was friendly and he kept it that way: he took the objective as written and asked for nothing.` },
  { id: 'bd.dl.w.2', conditions: { mood: 'warm' }, text: `Board meeting: {agm} took the objective`, text2: `Ownership was in a good mood and {agm} didn't test it. Objective accepted, no promises beyond it.` },
  { id: 'bd.dl.w.3', conditions: { mood: 'warm' }, text: `{agm}'s notes from the boardroom`, text2: `A short one. The board likes where this is going, {agm} said thank you, and the objective stands as they wrote it.` },
  { id: 'bd.dl.f.1', conditions: { mood: 'flat' }, text: `{agm} handled the board meeting`, text2: `You sent {agm} to the preseason board meeting. He played it safe: accepted the objective and made no waves.` },
  { id: 'bd.dl.f.2', conditions: { mood: 'flat' }, text: `Board meeting: {agm} kept it short`, text2: `{agm} went in your place and kept his head down. He signed off on the objective and committed to nothing else.` },
  { id: 'bd.dl.f.3', conditions: { mood: 'flat' }, text: `{agm} reports back from the board`, text2: `The board set its target and {agm} didn't argue it. No new promises on the record.` },
  { id: 'bd.dl.c.1', conditions: { mood: 'cold' }, text: `{agm} took the heat in the boardroom`, text2: `It was a tense room and {agm} sat it for you. He accepted the objective and asked for nothing.` },
  { id: 'bd.dl.c.2', conditions: { mood: 'cold' }, text: `Board meeting: {agm} went in alone`, text2: `Ownership wanted answers. {agm} gave them the objective back, word for word, and promised nothing he couldn't keep.` },
  { id: 'bd.dl.c.3', conditions: { mood: 'cold' }, text: `{agm}'s boardroom report`, text2: `Nobody smiled. {agm} accepted the target and kept the club out of new promises.` },
]

/** The headline over the minutes when the GM sat the meeting himself. */
export const BOARD_CONCLUDED_POOL: ContentVariant[] = [
  { id: 'bd.cn.1', text: `Preseason board meeting concluded` },
  { id: 'bd.cn.2', text: `The board's {season} objective is on the record` },
  { id: 'bd.cn.3', text: `Minutes from the {season} board meeting` },
  { id: 'bd.cn.4', text: `Board meeting: what you agreed for {season}` },
]

/** The deadline checkpoint. ctx: ahead (inside the board's target). */
export const BOARD_DEADLINE_POOL: ContentVariant[] = [
  { id: 'bd.dd.a.1', conditions: { ahead: true }, text: `The board checks in before the deadline`, text2: `You sit {rank} against a target of {target}. Ownership is happy with the direction. They won't stand in the way of a sensible addition, or thank you for a panic move.` },
  { id: 'bd.dd.a.2', conditions: { ahead: true }, text: `Ownership's deadline note: stay sensible`, text2: `{rank}, with a target of {target}. The board likes it. Add if the price is right; don't mortgage next year for it.` },
  { id: 'bd.dd.a.3', conditions: { ahead: true }, text: `A word from the board before the deadline`, text2: `You're ahead of where they asked you to be: {rank} against {target}. They trust you with the phone today.` },
  { id: 'bd.dd.a.4', conditions: { ahead: true }, text: `The board on deadline day: no complaints`, text2: `{rank} in the standings, target {target}. The owner's message is short: keep doing what you're doing.` },
  { id: 'bd.dd.b.1', conditions: { ahead: false }, text: `The board checks in before the deadline`, text2: `You sit {rank} against a target of {target}. Ownership wants to see a plan today, not a shrug. Buy or sell, but don't stand still.` },
  { id: 'bd.dd.b.2', conditions: { ahead: false }, text: `Ownership wants a plan by the deadline`, text2: `{rank}, with a target of {target}. The board has noticed the gap and wants to know what you're doing about it.` },
  { id: 'bd.dd.b.3', conditions: { ahead: false }, text: `The board's deadline message: do something`, text2: `You're behind the target ({rank} against {target}). They'll back a move either way. Standing pat is the one answer they won't like.` },
  { id: 'bd.dd.b.4', conditions: { ahead: false }, text: `A pointed note from ownership`, text2: `{rank} is not {target}. The board expects the deadline to show which way this club is going.` },
]

/** The headline over the end-of-season review's minutes. */
export const BOARD_REVIEW_POOL: ContentVariant[] = [
  { id: 'bd.rv.1', text: `Season review: the year, answered for` },
  { id: 'bd.rv.2', text: `The board's verdict on {season}` },
  { id: 'bd.rv.3', text: `Minutes from the {season} season review` },
  { id: 'bd.rv.4', text: `End of {season}: what you told the board` },
]

/** The GM walked past the season review. Neutral: skipping is never penalised. */
export const BOARD_SKIPPED_REVIEW_POOL: ContentVariant[] = [
  { id: 'bd.sk.1', text: `You skipped the season review`, text2: `The board met to close the book on {season}; you sent regrets. The minutes note your absence.` },
  { id: 'bd.sk.2', text: `The board closed {season} without you`, text2: `Ownership went through the season on its own. Nothing was asked of you in the minutes.` },
  { id: 'bd.sk.3', text: `Season review held in your absence`, text2: `The board reviewed {season} and filed its notes. No new targets came out of it.` },
  { id: 'bd.sk.4', text: `Minutes from a review you missed`, text2: `The owner and the board talked {season} through among themselves. The file is closed.` },
]

export const BOARD_MAIL_POOLS: Record<string, ContentVariant[]> = { BOARD_DELEGATED_POOL, BOARD_CONCLUDED_POOL, BOARD_DEADLINE_POOL, BOARD_REVIEW_POOL, BOARD_SKIPPED_REVIEW_POOL }
