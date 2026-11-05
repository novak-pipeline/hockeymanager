/**
 * What contract talks sound like: the agent across the table on a first deal,
 * the live read on an offer, the mail about rights running out.
 *
 * Every pool is rendered through {@link renderStable} so a view reads the same
 * on every render, keyed by player and year. Slots are filled by the caller
 * from sim facts. Sibling variants sit at equal specificity (see the
 * game-writing skill). No hidden ratings, no percentages.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderStable } from '@engine/story/prose'
import type { ProspectPath, ProspectStance } from './entryLevel'

export type OfferBand = 'yes' | 'close' | 'short' | 'far'

const pool = (prefix: string, lines: string[], conditions?: Record<string, string>): ContentVariant[] =>
  lines.map((text, i) => ({ id: `${prefix}.${i}`, text, ...(conditions ? { conditions } : {}) }))

/* ───────────────────────── the agent, on a first deal ───────────────────────── */

const ELC_OPEN: ContentVariant[] = [
  ...pool('elc.open.ready', [
    `"{last} wants to be a pro and he wants it here. {askLine} We can do this in a day."`,
    `"I won't waste your morning. {askLine} He's excited and his family is too."`,
    `"{askLine} That's where {slotLine}. Give me that and he's at your camp in a week."`,
    `"He grew up wanting this call. {askLine} Nobody here is looking for a fight."`,
  ], { stance: 'ready' }),
  ...pool('elc.open.path', [
    `"{askLine} The paper isn't the problem. He looks at your depth chart and sees bodies in front of him. Tell me where he fits."`,
    `"Money's the easy part. {askLine} What he wants to know is how he gets to the big club, and when."`,
    `"{last} will sign when he believes there's a road up. {askLine} Show him the road."`,
  ], { stance: 'wantsPath' }),
  ...pool('elc.open.hold', [
    `"{askLine} I know that's the top of the scale. He knows what he is, and he can wait you out."`,
    `"He's not signing for slot. {askLine} That's the number, and we've got time."`,
    `"You drafted him, you know what you have. {askLine} We're not moving much off it."`,
  ], { stance: 'holdout' }),
]

export function elcOpeningLine(args: {
  stance: ProspectStance
  key: string
  last: string
  askLine: string
  slotLine: string
}): string {
  return renderStable(ELC_OPEN, { stance: args.stance === 'returning' ? 'ready' : args.stance }, `elc-open-${args.key}`, {
    last: args.last, askLine: args.askLine, slotLine: args.slotLine,
  })
}

const ELC_ACCEPT: ContentVariant[] = pool('elc.accept', [
  `"Done. Send it over and I'll have {last} sign it tonight."`,
  `"That works. He'll be thrilled, and his mother will cry. Send the paper."`,
  `"We have a deal. {last} will be the first guy on the ice at camp."`,
  `"Good. That's a fair first contract and he'll play it out hungry."`,
  `"Yes. I'll call him now. He's been sitting by the phone."`,
])
const ELC_CLOSE: ContentVariant[] = pool('elc.close', [
  `"We're in the neighbourhood. Come to {ask} and it's done."`,
  `"Close. I've got room to {ask} and not a dollar under it."`,
  `"You're nearly there. {ask} and I'll walk it over to him myself."`,
  `"He'd take {ask}. I can't sell him the number you just gave me."`,
])
const ELC_LOW: ContentVariant[] = pool('elc.low', [
  `"That's below slot and you know it. {ask} is the conversation."`,
  `"Other kids at his spot got more than that. We're at {ask}."`,
  `"I can't take that to his parents. {ask}, and then we can talk."`,
  `"He's a first contract, not a charity. {ask} is where this starts."`,
])
const ELC_PATH: ContentVariant[] = pool('elc.path', [
  `"The money's fine. You still haven't told him how he makes your roster."`,
  `"I can't get him to sign that until you tell him what camp means for him."`,
  `"Terms aren't the holdup. He wants to hear there's a real spot to fight for."`,
])

const key3 = (k: string, n: number): string => `${k}-${n}`

export function elcRoundLine(kind: 'accept' | 'close' | 'low' | 'path', key: string, round: number, slots: { last: string; ask: string }): string {
  const p = kind === 'accept' ? ELC_ACCEPT : kind === 'close' ? ELC_CLOSE : kind === 'low' ? ELC_LOW : ELC_PATH
  return renderStable(p, {}, key3(`elc-${kind}-${key}`, round), slots)
}

/* ───────────────────────── the live read on an offer ───────────────────────── */

const READ: ContentVariant[] = [
  ...pool('read.yes', [
    'He signs that.',
    '{last} takes this today.',
    'His camp says yes to that.',
    'That gets it done.',
  ], { band: 'yes' }),
  ...pool('read.close', [
    'Close. A small move gets it over the line.',
    'Near enough that his camp will counter, not walk.',
    'In range. They come back with one more ask.',
    '{last} is listening at that number. Not signing yet.',
  ], { band: 'close' }),
  ...pool('read.short', [
    'Short. Expect a flat no and a reminder of the ask.',
    '{agent} will call that light.',
    'Not there. It costs you some goodwill.',
    'A real gap. Move the money or the term.',
  ], { band: 'short' }),
  ...pool('read.far', [
    'That one insults his camp. Patience burns.',
    'Nowhere near. {agent} may stop picking up.',
    'Well under. Table it and talks may end.',
    'Way off. {last} hears about this one.',
  ], { band: 'far' }),
]

export function offerReadLine(band: OfferBand, key: string, slots: { last: string; agent: string }): string {
  return renderStable(READ, { band }, `read-${band}-${key}`, slots)
}

/* ───────────────────────── what he values ───────────────────────── */

export type ValueKey = 'money' | 'term' | 'role' | 'winning' | 'home'

export const VALUE_LABEL: Record<ValueKey, string> = {
  money: 'Money', term: 'Term', role: 'Role', winning: 'Winning', home: 'Home',
}

const AGENT_READ: ContentVariant[] = [
  ...pool('ar.money', [
    `{agent} is here for the number. Pay in the early years and bonus money will move him further than anything you say about the room.`,
    `It's a money conversation. {agent} will quote every comparable in the league and front-loaded dollars carry weight with him.`,
    `{last} goes where the cheque is biggest. Structure helps; speeches won't.`,
  ], { top: 'money' }),
  ...pool('ar.term', [
    `{agent} wants years. Give {last} security and the AAV gets easier.`,
    `Term is what his camp came for. A short deal costs you on the annual number.`,
    `{last} wants to settle somewhere. Years will buy more than dollars here.`,
  ], { top: 'term' }),
  ...pool('ar.role', [
    `{last} wants to know his minutes before he talks money. Say what he's here to do.`,
    `{agent} keeps coming back to ice time. A clear job is worth more to him than the last few dollars.`,
    `Role first. Tell him where he slots and {agent} gets a lot easier to deal with.`,
  ], { top: 'role' }),
  ...pool('ar.win', [
    `{last} is chasing a ring. {clubLine}`,
    `{agent} keeps asking about your roster, not your cap. {clubLine}`,
    `He wants to play in May. {clubLine}`,
  ], { top: 'winning' }),
  ...pool('ar.home', [
    `{last} wants roots. {clubLine} Protection in the contract matters to his family.`,
    `{agent} says he'd rather stay put than chase the last dollar. A clause goes a long way with him.`,
    `Family first with this one. He'll give a little to stop moving.`,
  ], { top: 'home' }),
]

export function agentReadLine(top: ValueKey, key: string, slots: { last: string; agent: string; clubLine: string }): string {
  return renderStable(AGENT_READ, { top }, `agent-read-${key}`, slots)
}

/* ───────────────────────── rights: the inbox ───────────────────────── */

const WHERE: Record<ProspectPath, string> = {
  junior: 'junior', college: 'college', europe: 'Europe',
}

const RIGHTS_WARN: ContentVariant[] = pool('rights.warn', [
  `Your rights to {name} run out in June {deadline}. He's still in {where} with {club} and he hasn't signed. {tail}`,
  `{name} is in his last year on your list. If nothing is signed by June {deadline} he's free to go. {tail}`,
  `Clock's running on {name}. He stays yours through June {deadline} and not a day longer. {tail}`,
  `One season left on {name} at {club}. Unsigned in June {deadline}, he walks for nothing. {tail}`,
  `The rights to {name} lapse in June {deadline}. {tail}`,
  `{name} ({pos}, {age}) comes off your reserve list in June {deadline} unless he has a contract. {tail}`,
])

const RIGHTS_WARN_HEAD: ContentVariant[] = pool('rights.warn.h', [
  `Last year on {name}'s rights`,
  `{name}: sign by June {deadline}`,
  `{name}'s rights run out in June`,
  `Decision due on {name}`,
])

const LAPSED: ContentVariant[] = pool('rights.lapsed', [
  `{name} never signed and his rights have run out. {after}`,
  `That's the end of the line for {name} in your system. The deadline passed unsigned. {after}`,
  `The deadline came and went with no deal for {name}. {after}`,
  `You no longer hold {name}. {after}`,
])

const AGM_SIGNED: ContentVariant[] = pool('agm.elc', [
  `{agm} got {name} done before the deadline: {term}, {money} on the cap. He reports {where}.`,
  `With his rights about to run out, {agm} closed {name} at {money} over {term}. He reports {where}.`,
  `{name} is under contract. {agm} wrote the standard deal, {money} over {term}. He reports {where}.`,
])

const SIGNED_BODY: ContentVariant[] = pool('elc.signed', [
  `{name} has his first pro contract: {term} at {money}{extras}. {after}`,
  `Pen to paper. {name} signs for {term} at {money}{extras}. {after}`,
  `{name} is a pro. {term}, {money} on the cap{extras}. {after}`,
  `{money} over {term}{extras} and {name} is under contract. {after}`,
])

const AI_SIGNED_BODY: ContentVariant[] = pool('elc.ai', [
  `The {team} have signed {name} to an entry-level deal.`,
  `{name} ({pos}) inks his first pro contract with the {team}.`,
  `First contract for {name}. The {team} drafted him {slot}.`,
])

const REFUSED: ContentVariant[] = pool('rights.refused', [
  `{agent} called. {name} is {plan} and won't sign this year. You keep his rights until June {deadline}.`,
  `No deal with {name} for now. He is {plan}. His rights are yours through June {deadline}.`,
  `{name} told his camp to say thanks and no thanks. He is {plan}, and the rights run to June {deadline}.`,
])

export function rightsWarning(key: string, s: { name: string; deadline: string; where: ProspectPath; club: string; pos: string; age: string; tail: string }): { headline: string; body: string } {
  const slots = { ...s, where: WHERE[s.where] }
  return {
    headline: renderStable(RIGHTS_WARN_HEAD, {}, `rw-h-${key}`, slots),
    body: renderStable(RIGHTS_WARN, {}, `rw-${key}`, slots),
  }
}

export function rightsLapsedBody(key: string, s: { name: string; after: string }): string {
  return renderStable(LAPSED, {}, `rl-${key}`, s)
}

export function agmSignedBody(key: string, s: { agm: string; name: string; term: string; money: string; where: string }): string {
  return renderStable(AGM_SIGNED, {}, `ag-${key}`, s)
}

export function prospectSignedBody(key: string, s: { name: string; term: string; money: string; extras: string; after: string }): string {
  return renderStable(SIGNED_BODY, {}, `ps-${key}`, s)
}

export function aiProspectSignedBody(key: string, s: { name: string; team: string; pos: string; slot: string }): string {
  return renderStable(AI_SIGNED_BODY, {}, `pa-${key}`, s)
}

export function prospectRefusedBody(key: string, s: { name: string; agent: string; plan: string; deadline: string }): string {
  return renderStable(REFUSED, {}, `pr-${key}`, s)
}

/** Why the menu is shut, as a label. Short on purpose. */
export function returningReason(path: ProspectPath, club: string, finalYear: boolean): string {
  if (finalYear) return `He plans to run out his rights and go free`
  if (path === 'college') return `His camp says he's staying at ${club} another year`
  if (path === 'europe') return `He wants another year at ${club} first`
  return `He's going back to ${club} this year`
}

/** The plan in a sentence fragment, for the mail. */
export function returningPlan(path: ProspectPath, club: string): string {
  if (path === 'college') return `staying in school at ${club}`
  if (path === 'europe') return `staying home with ${club}`
  return `going back to ${club}`
}
