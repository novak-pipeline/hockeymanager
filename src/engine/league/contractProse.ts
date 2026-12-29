/**
 * What contract talks sound like: the agent across the table on a first deal,
 * the live read on an offer, the mail about rights running out.
 *
 * Every pool is rendered through {@link renderStable} so a view reads the same
 * on every render, keyed by player and year. Slots are filled by the caller
 * from sim facts. Sibling variants sit at equal specificity (see the
 * game-writing skill). No hidden ratings, no percentages.
 */
import { renderTemplate, type ContentUse, type ContentVariant } from '@engine/story/contentEngine'
import { pickFresh, renderStable } from '@engine/story/prose'
import type { ProspectAdvice, ProspectPath, ProspectStance } from './entryLevel'

export type OfferBand = 'yes' | 'close' | 'short' | 'far'

const pool = (prefix: string, lines: string[], conditions?: Record<string, string | boolean>): ContentVariant[] =>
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

/* ───────────────────────── the agent of a free agent ───────────────────────── */

const FA_OPEN: ContentVariant[] = [
  ...pool('fa.open.july', [
    `"July is a seller's market, and you called us. Let's see how serious you are."`,
    `"You called in July, so you know what July costs. Give me a real one."`,
    `"It's July and he can sign with anybody. Give him a reason to stop here."`,
  ], { when: 'july' }),
  ...pool('fa.open.camp', [
    `"It's {month} and camp is close. He wants to know where he's going. Give me something I can take to him."`,
    `"He's unsigned in {month}, so you think he's a bargain. He isn't. Let's hear it."`,
    `"You waited until {month}. So did he. Let's see if we can both stop."`,
  ], { when: 'camp' }),
  ...pool('fa.open.season', [
    `"It's {month} and he's still without an NHL deal. He'll sign, at the right number."`,
    `"Nobody calls me in {month} unless they need a player. You need one, I've got one. Let's talk money."`,
    `"I know what month it is. So does he. Don't try to use it against him."`,
  ], { when: 'season' }),
  ...pool('fa.open.any', [
    `"He's free to sign with anybody, and you called. Let's see how serious you are."`,
    `"You've got my attention. Give me a number I can take to him."`,
    `"He'll listen. He won't listen twice to a bad one. Go ahead."`,
  ], { when: 'any' }),
]
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** What the agent of a free agent says first, for the month (1-12) the call is made in. */
export function faOpeningLine(key: string, month?: number): string {
  const when = month === 7 ? 'july' : month === 8 || month === 9 ? 'camp' : month !== undefined && (month >= 10 || month <= 3) ? 'season' : 'any'
  return renderStable(FA_OPEN, { when }, `fa-open-${key}`, { month: MONTHS[(month ?? 1) - 1]! })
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
  `Your rights to {name} run out on {date}. He's still in {where} with {club} and he hasn't signed. {tail}`,
  `{name} is in his last year on your list. If nothing is signed by {date} he's free to go. {tail}`,
  `Clock's running on {name}. He stays yours through {date} and not a day longer. {tail}`,
  `Time is short on {name} at {club}. Unsigned on {date}, he walks for nothing. {tail}`,
  `The rights to {name} lapse on {date}. {tail}`,
  `{name} ({pos}, {age}) comes off your reserve list on {date} unless he has a contract. {tail}`,
])

/** The same mail for a man with no club to name. */
const RIGHTS_WARN_UNATTACHED: ContentVariant[] = pool('rights.warn.free', [
  `Your rights to {name} run out on {date}. He has no club and he hasn't signed. {tail}`,
  `{name} is in his last year on your list. If nothing is signed by {date} he's free to go. {tail}`,
  `Clock's running on {name}. He stays yours through {date} and not a day longer. {tail}`,
  `Time is short on {name}. He's unattached, and unsigned on {date} he walks for nothing. {tail}`,
  `The rights to {name} lapse on {date}. {tail}`,
  `{name} ({pos}, {age}) comes off your reserve list on {date} unless he has a contract. {tail}`,
])

const RIGHTS_WARN_HEAD: ContentVariant[] = pool('rights.warn.h', [
  `Last year on {name}'s rights`,
  `{name}: sign by {date}`,
  `{name}'s rights run out on {date}`,
  `Decision due on {name}`,
])

/** One line per stage of the year, for the mail that names several men at once. */
const RIGHTS_DIGEST_LEAD: Record<RightsWarnStage, ContentVariant[]> = {
  summer: pool('rights.dg.summer', [
    `These rights are in their last year, and summer is the easy time to get them done.`,
    `Every name here runs out on {date}. Talks are open now.`,
    `Nobody here has a contract, and all of them come off the list on {date}.`,
  ]),
  camp: pool('rights.dg.camp', [
    `Camp's open and these rights are in their last year.`,
    `Season's about to start. These names are all on the last year of their rights.`,
    `One more season on these rights, then {date} and they're gone.`,
  ]),
  late: pool('rights.dg.late', [
    `The deadline's here. Before it eats your week, these rights run out on {date}.`,
    `Deadline day is a good day to look at the list. All of these run out on {date}.`,
    `Trades aside, this list needs an answer. {date} is the date on all of them.`,
  ]),
  final: pool('rights.dg.final', [
    `Last stretch on these. Playoffs or not, you can still talk to them through {date}.`,
    `This is the last run at these rights. Talks stay open through the spring and stop on {date}.`,
    `Get to these while you can. The playoffs don't shut the phones, but {date} does.`,
  ]),
  college: pool('rights.dg.college', [
    `College kids on the clock. The market closes next, and the calendar stops on {date} for these. Unsigned that night, they're gone.`,
    `The market closes next, camp comes after it, and {date} falls in between. The calendar holds on that day. These rights don't outlast it.`,
    `Nobody here has signed. {date} is the end of it. You get that day to close, and not one more.`,
  ]),
  last: pool('rights.dg.last', [
    `Last call. Today is {date}. Press on and these rights are gone.`,
    `This is the day. Unsigned tonight means gone tomorrow.`,
    `Today, {date}, is the end of the line on every name here.`,
  ]),
}

const RIGHTS_DIGEST_HEAD: Record<RightsWarnStage, ContentVariant[]> = {
  summer: pool('rights.dgh.summer', [`{count} prospects in the last year of their rights`, `Rights run out on {date}: {count} names`]),
  camp: pool('rights.dgh.camp', [`{count} prospects on the clock`, `Rights run out on {date}: {count} names`]),
  late: pool('rights.dgh.late', [`{count} prospects still unsigned at the deadline`, `Rights run out on {date}: {count} names`]),
  final: pool('rights.dgh.final', [`Last stretch on {count} prospects`, `{count} prospects, rights gone on {date}`]),
  college: pool('rights.dgh.college', [`{count} college rights run out on {date}`, `College rights: {count} names gone on {date}`]),
  last: pool('rights.dgh.last', [`Last call: {count} prospects lapse today`, `Today's the day on {count} prospects`]),
}

const LAPSED: ContentVariant[] = pool('rights.lapsed', [
  `{name} never signed and his rights have run out. {after}`,
  `That's the end of the line for {name} in your system. The deadline passed unsigned. {after}`,
  `The deadline came and went with no deal for {name}. {after}`,
  `You no longer hold {name}. {after}`,
])

const AGM_SIGNED: ContentVariant[] = pool('agm.elc', [
  `{agm} got {name} done before the deadline: {term}, {money} a season on the cap. He reports {where}.`,
  `With his rights about to run out, {agm} closed {name}: {term} at {money} a season. He reports {where}.`,
  `{name} is under contract. {agm} wrote the standard deal, {term} at {money} a season. He reports {where}.`,
])

const SIGNED_BODY: ContentVariant[] = pool('elc.signed', [
  `{name} has his first pro contract: {term} at {money} a season{extras}. {after}`,
  `Pen to paper. {name} signs for {term} at {money} a season{extras}. {after}`,
  `{name} is a pro. It's {term}, {money} on the cap each year{extras}. {after}`,
  `{name} is under contract for {term}, at {money} a season{extras}. {after}`,
  `The deal with {name} is done: {money} a season for {term}{extras}. {after}`,
  `{term} for {name}, at {money} a season{extras}. {after}`,
])

const AI_SIGNED_BODY: ContentVariant[] = pool('elc.ai', [
  `The {team} have signed {name} to an entry-level deal.`,
  `{name} signs his first pro contract with the {team}, a {pos} taken {slot}.`,
  `First contract for {name}. The {team} drafted him {slot}.`,
  `The {team} got their pick {slot} under contract: {name}, {age}.`,
  `{name}, {age}, turns pro with the {team}, who took him {slot}.`,
  `The kid the {team} took {slot} has signed. {name} gets the standard entry-level deal.`,
  `{name} is signed. He was picked {slot}, and the {team} have the {pos} for camp.`,
  `An entry-level deal for {name}, the {pos} the {team} drafted {slot}.`,
])

const REFUSED: ContentVariant[] = pool('rights.refused', [
  `{agent} called. {name} is {plan} and won't sign this year. You keep his rights until {date}.`,
  `No deal with {name} for now. He is {plan}. His rights are yours through {date}.`,
  `{name} told his camp to say thanks and no thanks. He is {plan}, and the rights run to {date}.`,
])

/* ───────────────────────── the staff's advice ───────────────────────── */

/** What the staff say about an unsigned kid. Advice: it never says he signed. */
const ADVICE: Record<ProspectAdvice, ContentVariant[]> = {
  sign: pool('adv.sign', [
    `Ready to sign. His camp will take a fair deal.`,
    `Ready for a contract, and his agent is ready to talk.`,
    `Sign him. His camp wants this done.`,
    `Worth a contract now. A fair first deal gets it done.`,
    `We'd make the offer. He's ready and so is his camp.`,
    `He's earned the offer. His agent won't make it hard.`,
  ]),
  lastChance: pool('adv.last', [
    `Not ready for pro hockey yet, but his time is up. Sign him now or lose him.`,
    `He could use more time, and the rights can't give it to him. A contract keeps him.`,
    `Still a project. If you want to keep him, this is the year to sign him.`,
    `We'd want another year, but there isn't one. He's worth a deal to keep him in the system.`,
    `He isn't there yet. A first deal is the only way to hold on to him.`,
  ]),
  wantsPath: pool('adv.path', [
    `Wants a path to the roster. Show him one at the table and he signs.`,
    `His camp wants to see a way onto the big club before he signs.`,
    `He'll sign, but his agent wants to hear how he gets to the big club.`,
    `Signable if you can tell him where he fits.`,
  ]),
  holdoutPay: pool('adv.hpay', [
    `Holding out for the top of the scale. We'd pay it for this kid.`,
    `His camp wants the most a first deal allows. He's worth it.`,
    `He won't sign below the top of the scale. The staff would go there.`,
    `It'll cost the maximum on a first deal. We'd still do it.`,
  ]),
  holdoutPass: pool('adv.hpass', [
    `Holding out for the top of the scale. The staff wouldn't pay that.`,
    `His camp wants the maximum. We don't see it in him.`,
    `Top of the scale or nothing, his agent says. We wouldn't.`,
    `He wants more than we'd give him. Your call.`,
  ]),
  returning: pool('adv.ret', [
    `Not signing this year. He's {plan}.`,
    `His camp says no for now. He's {plan}.`,
    `Nothing to sign yet. He's {plan}.`,
    `He's {plan}, so there's no offer to make this year.`,
  ]),
  walking: pool('adv.walk', [
    `His camp says he'll run out the clock and go free. An offer won't change it.`,
    `He's not signing. He means to let the rights run out.`,
    `No deal coming. He plans to walk when the rights lapse.`,
  ]),
  anotherYear: pool('adv.year', [
    `Needs another year with {club}. No rush on a contract.`,
    `One more season with {club}, then we look again.`,
    `Not ready yet. Let him play at {club} and hold the rights.`,
    `Leave him at {club} for now. There's time on his rights.`,
    `We'd wait. Another year at {club} won't hurt him.`,
    `Too early for a deal. He goes back to {club} and keeps working.`,
  ]),
  noContract: pool('adv.none', [
    `The staff don't see a contract in him.`,
    `We wouldn't use a contract on him. Your call.`,
    `Not a contract we'd write. If you see something we don't, the offer's there.`,
    `We'd pass. He hasn't shown enough to take a spot on the list.`,
    `He's a long way from a pro deal. We'd let him play it out.`,
  ]),
}

/** "Another year" for a man with no club to spend it at. */
const ANOTHER_YEAR_UNATTACHED: ContentVariant[] = pool('adv.year.free', [
  `Not ready yet. He has no club, but there's time on his rights.`,
  `We'd wait. Nobody else can sign him and there's time on his rights.`,
  `Too early for a deal. The rights are safe for now.`,
  `Leave it for now. He's unattached and there's time on his rights.`,
  `No rush on a contract. He's unattached and the rights are yours.`,
])

/** "We'd pass" for a man with nothing to play out. */
const NO_CONTRACT_UNATTACHED: ContentVariant[] = pool('adv.none.free', [
  `The staff don't see a contract in him.`,
  `We wouldn't use a contract on him. Your call.`,
  `Not a contract we'd write. If you see something we don't, the offer's there.`,
  `We'd pass. He hasn't shown enough to take a spot on the list.`,
  `He's a long way from a pro deal. We'd let the rights run.`,
])

const RIGHTS_FINAL: ContentVariant[] = pool('adv.rights.last', [
  `Last year on his rights: they run out on {date}.`,
  `His rights are gone on {date} unless he signs.`,
  `{date} is the deadline. After that he's free to go.`,
  `He comes off the list on {date}.`,
])

const RIGHTS_LEFT: ContentVariant[] = pool('adv.rights.left', [
  `Rights run to {date}, {left} from now.`,
  `You hold his rights to {date}.`,
  `{Left} left on his rights, to {date}.`,
  `His rights are yours until {date}.`,
])

/** The same call as a label, for a table or a card. */
export const ADVICE_LABEL: Record<ProspectAdvice, string> = {
  sign: 'Ready to sign',
  lastChance: 'Sign now or lose him',
  wantsPath: 'Wants a path to the roster',
  holdoutPay: 'Holding out, worth paying',
  holdoutPass: 'Holding out',
  returning: 'Not signing this year',
  walking: 'Running out the clock',
  anotherYear: 'Needs another year',
  noContract: 'Staff would pass',
}

const TRYOUT_WORTH: ContentVariant[] = pool('adv.try.yes', [
  `He earned a look at a contract. If you want him, make the offer before he finds another club.`,
  `Best tryout we've had in a while. Nothing's signed, and that's your call.`,
  `We'd make him an offer. He goes back to the open market if you don't.`,
])

const TRYOUT_PASS: ContentVariant[] = pool('adv.try.no', [
  `Nothing here says he needs a deal. He goes back to the open market.`,
  `A fair week, not a contract week. We'd let him go.`,
  `We wouldn't sign him off this. The market's where he goes next.`,
])

/** A tryout's line in the camp report. */
export function tryoutAdvice(key: string, worth: boolean): string {
  return renderStable(worth ? TRYOUT_WORTH : TRYOUT_PASS, {}, `try-${key}`, {})
}

/** The contract call on one kid, in the staff's voice. */
export function adviceLine(key: string, advice: ProspectAdvice, s: { club: string; plan: string; unattached?: boolean }): string {
  const lines = s.unattached && advice === 'anotherYear' ? ANOTHER_YEAR_UNATTACHED
    : s.unattached && advice === 'noContract' ? NO_CONTRACT_UNATTACHED
      : ADVICE[advice]
  return renderStable(lines, {}, `adv-${key}`, { club: s.club, plan: s.plan })
}

/** Where his rights stand, with the date. */
export function rightsClockLine(key: string, s: { date: string; left: string; finalYear: boolean }): string {
  const Left = s.left.charAt(0).toUpperCase() + s.left.slice(1)
  return renderStable(s.finalYear ? RIGHTS_FINAL : RIGHTS_LEFT, {}, `rc-${key}`, { date: s.date, left: s.left, Left })
}

const CAMP_CONTRACTS: ContentVariant[] = pool('camp.contracts', [
  `Contracts are your call. {count} of these kids are unsigned. Here's where the staff stand, and anyone you leave goes back to his club with your rights intact.`,
  `Nobody signs off the back of camp unless you sign him. {count} of the group have no deal yet. Our read on each, and anyone you pass on goes back to his club with the rights still yours.`,
  `{count} of them don't have contracts, and that part is yours. This is what we'd do. Whoever you leave goes back to his club and you keep the rights.`,
])

const CAMP_CONTRACTS_ONE: ContentVariant[] = pool('camp.contracts1', [
  `One of these kids is unsigned, and his contract is your call. If you leave it, he goes back to his club with your rights intact.`,
  `Only one of the group has no deal yet. That one's yours to make. Leave it and he goes back to his club, rights intact.`,
])

/** Said when a camper has no club to go back to. */
const CAMP_CONTRACTS_FREE: ContentVariant[] = pool('camp.contracts.free', [
  `Contracts are your call. {count} of these kids are unsigned. Here's where the staff stand, and your rights hold on anyone you leave.`,
  `Nobody signs off the back of camp unless you sign him. {count} of the group have no deal yet. Our read on each, and the rights stay yours on anyone you pass on.`,
  `{count} of them don't have contracts, and that part is yours. This is what we'd do. Whoever you leave, you keep the rights.`,
])

const CAMP_CONTRACTS_ONE_FREE: ContentVariant[] = pool('camp.contracts1.free', [
  `One of these kids is unsigned, and his contract is your call. If you leave it, your rights stay intact.`,
  `Only one of the group has no deal yet. That one's yours to make. Leave it and the rights stay yours.`,
])

/** The camp report's lead-in to the contract advice. */
export function campContractsIntro(key: string, count: number, someUnattached = false): string {
  if (someUnattached) {
    return count === 1
      ? renderStable(CAMP_CONTRACTS_ONE_FREE, {}, `cc1-${key}`, {})
      : renderStable(CAMP_CONTRACTS_FREE, {}, `cc-${key}`, { count: String(count) })
  }
  return count === 1
    ? renderStable(CAMP_CONTRACTS_ONE, {}, `cc1-${key}`, {})
    : renderStable(CAMP_CONTRACTS, {}, `cc-${key}`, { count: String(count) })
}

/* ─────────────── a signed teenager on a major-junior ticket ─────────────── */

const JUNIOR_CAMP: ContentVariant[] = [
  ...pool('jr.camp.up', [
    `Signed, {age}, and on the coach's opening chart. If he doesn't stay, the only place he can go is back to {club}.`,
    `He has his deal and the coach has a spot for him at {age}. Keep him, or he goes back to {club}: the minors are shut to him until twenty.`,
    `On his entry-level deal and in the coach's lineup. There's no farm for him at {age}. It's here or {club}.`,
  ], { plan: 'nhl' }),
  ...pool('jr.camp.back', [
    `Signed, but the coach doesn't have him ready at {age}. He's too young for the minors, so he goes back to {club}.`,
    `He has his deal and he isn't taking a job this fall. At {age} the farm is shut to him. Back to {club}.`,
    `On his entry-level deal and below the cut line. He can't go to the farm before twenty, so it's {club} for the year.`,
  ], { plan: 'ahl' }),
]

/** The coach's cut-day line on a signed junior in camp. */
export function juniorCampLine(key: string, plan: 'nhl' | 'ahl', s: { age: number; club: string }): string {
  return renderStable(JUNIOR_CAMP, { plan }, `jrc-${key}`, { age: String(s.age), club: s.club })
}

const JUNIOR_BACK: ContentVariant[] = pool('jr.back', [
  `{name} goes back to {club} on his entry-level deal.`,
  `{name} is returned to {club}. His entry-level deal stays in place.`,
  `{name} heads back to {club} for the season, still under contract to you.`,
])

/** The cut-day note for a signed junior who doesn't make the team. */
export function juniorReturnNote(key: string, s: { name: string; club: string }): string {
  return renderStable(JUNIOR_BACK, {}, `jrb-${key}`, s)
}

const JUNIOR_KEPT: ContentVariant[] = pool('jr.kept', [
  `{name} makes the team out of camp at {age}.`,
  `{name} stays with the big club at {age}.`,
  `{name}, {age}, is on the opening-night roster.`,
])

/** The cut-day note for a signed junior who stays. */
export function juniorKeptNote(key: string, s: { name: string; age: number }): string {
  return renderStable(JUNIOR_KEPT, {}, `jrk-${key}`, { name: s.name, age: String(s.age) })
}

const JUNIOR_SENT: ContentVariant[] = pool('jr.sent', [
  `{name} ({pos}, {age}) goes back to {club}. Under twenty he can't be assigned to the minors, so junior is where he plays the rest of the year. His entry-level deal stays in place.`,
  `You've returned {name} ({pos}, {age}) to {club}. The minors are shut to a junior-age player, so he finishes the season there, still under contract to you.`,
  `{name} ({pos}, {age}) is back with {club} for the rest of the season. He's too young for the farm. The contract doesn't change.`,
])

/** The mail when the GM sends a signed teenager down in season. */
export function juniorSentBody(key: string, s: { name: string; pos: string; age: number; club: string }): string {
  return renderStable(JUNIOR_SENT, {}, `jrs-${key}`, { name: s.name, pos: s.pos, age: String(s.age), club: s.club })
}

/* ───────────── in the system: late-season moves (work queue L) ───────────── */

const PROSPECT_UP: ContentVariant[] = pool('sys.up', [
  `{club}'s season is over, and {name} ({pos}, {age}) reports to the big club for the rest of yours. {slide}`,
  `{name} ({pos}, {age}) joins the big club from {club}, whose season ended. He skates with the team from today. {slide}`,
  `You've called up {name} ({pos}, {age}) now that {club} are done for the year. He's on the big-club roster for the stretch. {slide}`,
])

const PROSPECT_ATO: ContentVariant[] = pool('sys.ato', [
  `{name} ({pos}, {age}) joins {farm} on an amateur tryout now that {club}'s season is over. He plays the stretch with the farm club and goes back to junior in the summer.`,
  `{club} are done for the year, so {name} ({pos}, {age}) reports to {farm} on an amateur tryout for the rest of the season. He's junior-eligible again in the fall.`,
  `{farm} add {name} ({pos}, {age}) on an amateur tryout. His season with {club} is over, and the stretch run is pro hockey.`,
])

const PROSPECT_FARM: ContentVariant[] = pool('sys.farm', [
  `{name} ({pos}, {age}) reports to {farm} from {club}.`,
  `{name} ({pos}, {age}) leaves {club} and joins {farm}.`,
  `You've assigned {name} ({pos}, {age}) to {farm}. He comes over from {club}.`,
])

const PROSPECT_TEEN: ContentVariant[] = pool('sys.teen', [
  `{name} ({pos}, {age}) will play the season with {farm}, not {club}. He takes your one farm spot for a 19-year-old this year.`,
  `You've used this season's 19-year-old exception on {name} ({pos}, {age}). He leaves {club} and plays the year on the farm with {farm}.`,
  `{name} ({pos}, {age}) won't go back to {club}: he's the one major-junior 19-year-old you may have on the farm this season, and he reports to {farm}.`,
])

/** The mail when the GM brings a prospect in from his amateur club. */
export function prospectMoveBody(key: string, kind: 'up' | 'ato' | 'farm' | 'teen', s: {
  name: string; pos: string; age: number; club: string; farm?: string; slide?: string
}): string {
  const p = kind === 'up' ? PROSPECT_UP : kind === 'ato' ? PROSPECT_ATO : kind === 'farm' ? PROSPECT_FARM : PROSPECT_TEEN
  return renderStable(p, {}, `sys-${kind}-${key}`, {
    name: s.name, pos: s.pos, age: String(s.age), club: s.club, farm: s.farm ?? 'the farm club', slide: s.slide ?? '',
  }).trim()
}

const SEASON_OVER_ONE: ContentVariant[] = pool('sys.over1', [
  `{list} is done for the year. {how} He's on the In the system tab of the Roster screen.`,
  `The season is over for {list}. {how} The In the system tab on the Roster screen has the details.`,
  `{list} has played his last game of the season. {how} See In the system on the Roster screen.`,
])

const SEASON_OVER_MANY: ContentVariant[] = pool('sys.overN', [
  `Seasons over: {list}. Signed men can come up now; an unsigned man needs an entry-level deal first. In the system on the Roster screen has each one.`,
  `Their clubs are done for the year: {list}. The In the system tab on the Roster screen says who can come up and how.`,
  `{list} have played their last games of the season. Who can join you, and how, is on the Roster screen under In the system.`,
])

/** The inbox line when prospects' seasons end. `list` reads "Owen Hayden of the Owen Sound Attack". */
export function prospectSeasonOverBody(key: string, list: string, count: number, how: string): string {
  if (count > 1) return renderStable(SEASON_OVER_MANY, {}, `sys-over-${key}`, { list })
  return renderStable(SEASON_OVER_ONE, {}, `sys-over-${key}`, { list, how })
}

/** Where a signed prospect stands, for his profile: a label, never a sentence
 *  with a verdict in it. */
export function signedProspectLine(s: { club: string; state: 'camp' | 'untilCamp' | 'season'; season?: string }): string {
  if (s.state === 'camp') return `At training camp, from ${s.club}`
  if (s.state === 'untilCamp') return `With ${s.club} until training camp`
  return s.season ? `Returned to ${s.club} for ${s.season}` : `Returned to ${s.club} for the season`
}

/** 1st, 2nd, 3rd, 11th, 72nd. */
function ordinalOf(n: number): string {
  const v = n % 100
  if (v >= 11 && v <= 13) return `${n}th`
  return `${n}${n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
}

/** What the profile needs to say where a man was drafted. */
export interface DraftLineFacts {
  age: number
  drafted: boolean
  year?: number
  round?: number
  overall?: number
  /** The club that took him, as a fan names it ("Pittsburgh"). */
  club?: string
  /** A selection that lapsed unsigned (he went back in, or walked). */
  lapsed?: { club: string; year: number; draftYear?: number; round?: number; overall?: number }
  /** The next entry draft to be held. */
  nextDraftYear: number
  /** The first draft he can be picked in, or could have been. */
  firstDraftYear?: number
  /** Whether a club can still take him in the next one. Absent = by his age. */
  inNext?: boolean
}

/**
 * Where he was drafted, for the top of his profile: "Drafted 2027, round 3,
 * 72nd overall, Pittsburgh". Real imported history and in-game drafts read the
 * same. A man nobody took says so, and a teenager says when his draft is. A
 * label, never a verdict. Null only for a child years from any draft.
 */
export function draftLine(f: DraftLineFacts): string | null {
  const sel = (year: number | undefined, round: number | undefined, overall: number | undefined, club: string | undefined): string => {
    const bits: string[] = [year !== undefined ? `Drafted ${year}` : 'Drafted']
    if (round !== undefined) bits.push(`round ${round}`)
    if (overall !== undefined) bits.push(`${ordinalOf(overall)} overall`)
    if (club) bits.push(club)
    return bits.join(', ')
  }
  if (f.drafted || f.year !== undefined || f.overall !== undefined) return sel(f.year, f.round, f.overall, f.club)
  if (f.age <= 13) return null
  const lapsed = f.lapsed
  const was = lapsed
    ? (lapsed.draftYear !== undefined || lapsed.overall !== undefined
        ? `${sel(lapsed.draftYear, lapsed.round, lapsed.overall, lapsed.club)}; rights lapsed ${lapsed.year}`
        : `${lapsed.club} let his rights lapse in ${lapsed.year}`)
    : null
  if (f.firstDraftYear !== undefined ? f.firstDraftYear > f.nextDraftYear : f.age <= 16) return f.firstDraftYear ? `First eligible for the ${f.firstDraftYear} draft` : 'Not yet draft eligible'
  if (f.inNext === false) return was ?? 'Undrafted'
  if (!was && f.firstDraftYear !== undefined && f.firstDraftYear < f.nextDraftYear) return `Passed over in ${f.firstDraftYear}, eligible again in ${f.nextDraftYear}`
  if (f.age <= 18) return was ? `${was}. Back in the ${f.nextDraftYear} draft` : `Eligible for the ${f.nextDraftYear} draft`
  if (f.age <= 20) return was ? `${was}. Back in the ${f.nextDraftYear} draft` : `Undrafted, still eligible for the ${f.nextDraftYear} draft`
  return was ?? 'Undrafted'
}

/** When in the year the rights mail goes out. */
export type RightsWarnStage = 'summer' | 'camp' | 'late' | 'final' | 'college' | 'last'

export function rightsDigest(key: string, stage: RightsWarnStage, s: { count: string; date: string }): { headline: string; lead: string } {
  return {
    headline: renderStable(RIGHTS_DIGEST_HEAD[stage], {}, `rdh-${key}`, s),
    lead: renderStable(RIGHTS_DIGEST_LEAD[stage], {}, `rdl-${key}`, s),
  }
}

export function rightsWarning(key: string, s: { name: string; date: string; where: ProspectPath; club: string; pos: string; age: string; tail: string; unattached?: boolean }): { headline: string; body: string } {
  const { unattached, ...facts } = s
  const slots = { ...facts, where: WHERE[s.where] }
  return {
    headline: renderStable(RIGHTS_WARN_HEAD, {}, `rw-h-${key}`, slots),
    body: renderStable(unattached ? RIGHTS_WARN_UNATTACHED : RIGHTS_WARN, {}, `rw-${key}`, slots),
  }
}

export function rightsLapsedBody(key: string, s: { name: string; after: string }): string {
  return renderStable(LAPSED, {}, `rl-${key}`, s)
}

export function agmSignedBody(key: string, s: { agm: string; name: string; term: string; money: string; where: string }): string {
  return renderStable(AGM_SIGNED, {}, `ag-${key}`, s)
}

/** He took somebody else's money: both offers, side by side. */
const FA_CHOSE: ContentVariant[] = pool('fa.chose', [
  `{name} chose {team}: {theirs} against your {mine}.`,
  `{team} got him at {theirs}. You had {mine} on the table.`,
  `{name} goes to {team} for {theirs}. Your offer was {mine}.`,
  `Your {mine} came second. {name} took {theirs} from {team}.`,
  `He signed with {team}, {theirs}, and turned down your {mine}.`,
  `The two offers {name} had in front of him at the end: {theirs} from {team}, {mine} from you. He took theirs.`,
])
export function faChoseLine(key: string, s: { name: string; team: string; theirs: string; mine: string }): string {
  return renderStable(FA_CHOSE, {}, `fch-${key}`, s)
}

/** The headline over a free agent who took another club's offer instead of
 *  yours. A busy July sent two dozen of these, all "You lose X to ABC". */
const FA_LOSS_HEAD: ContentVariant[] = pool('fa.loss.head', [
  `You lose {name} to {abbr}`,
  `{name} signs with {abbr}, not you`,
  `{abbr} beat you to {name}`,
  `{name} picks {abbr} over your offer`,
  `No deal: {name} goes to {abbr}`,
  `{abbr} land {name}`,
  `{name} turns you down for {abbr}`,
  `Your offer to {name} loses out to {abbr}`,
])
/** A one-time mail headline: fresh lines first across the season (the shared ledger). */
export function faLossHeadline(key: string, s: { name: string; abbr: string }, use: { ledger: ContentUse[]; year: number; day: number }): string {
  // Only a club's abbreviation reads as a subject ("PIT land him"); a fallback like "a rival" does not.
  if (!/^[A-Z]{2,4}$/.test(s.abbr)) return `You lose ${s.name} to ${s.abbr}`
  const v = pickFresh(FA_LOSS_HEAD, {}, `flh-${key}`, s, use)
  return v ? renderTemplate(v.text, s) : `You lose ${s.name} to ${s.abbr}`
}

/** True when `headline` is one of the "he signed elsewhere" headlines (for a
 *  given man, when `name` is passed). Tests and filters read the mail by kind. */
export function isFaLossHeadline(headline: string, name?: string): boolean {
  const esc = (x: string): string => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const who = name !== undefined ? esc(name) : '.+'
  return [...FA_LOSS_HEAD.map((v) => v.text), `You lose {name} to {abbr}`].some((t) =>
    new RegExp(`^${esc(t).replace('\\{name\\}', who).replace('\\{abbr\\}', '.+')}$`).test(headline))
}

/** Headline when a rival's offer leads yours and his agent names the number. */
const FA_LEVERAGE_HEAD: ContentVariant[] = pool('fa.lev.head', [
  `{rival} lead for {name}`,
  `{name} leans to {rival}, for now`,
  `{agent} names the number for {name}`,
  `{rival} are ahead on {name}`,
  `What it takes to sign {name}`,
  `{name}: {rival} have the better offer`,
])
export function faLeverageHeadline(key: string, s: { rival: string; name: string; agent: string }, use: { ledger: ContentUse[]; year: number; day: number }): string {
  if (s.rival === 'A rival') return `A rival leads for ${s.name}`
  const v = pickFresh(FA_LEVERAGE_HEAD, {}, `flvh-${key}`, s, use)
  return v ? renderTemplate(v.text, s) : `${s.rival} lead for ${s.name}`
}

/** The tail of a loss mail when his agent had already named the price and the GM stayed short of it. */
const FA_LOSS_PRICE: ContentVariant[] = pool('fa.loss.price', [
  `{agent} had named {price} a season as the number that would sign him.`,
  `{price} a season would have done it. {agent} said so.`,
  `His camp had told you {price} a season. You didn't get there.`,
  `The number {agent} gave you was {price} a season.`,
  `You knew the price: {price} a season, straight from {agent}.`,
  `{agent} put {price} a season on the table as the price. Your offer stayed under it.`,
])
export function faLossPriceLine(key: string, s: { agent: string; price: string }, use: { ledger: ContentUse[]; year: number; day: number }): string {
  const v = pickFresh(FA_LOSS_PRICE, {}, `flp-${key}`, s, use)
  return v ? renderTemplate(v.text, s) : `${s.agent} had named ${s.price} a season as the number that would sign him.`
}

/** The headline over a first contract. */
const SIGNED_HEAD: ContentVariant[] = pool('elc.head', [
  `{name} signs his first contract`,
  `{name} is under contract`,
  `First pro deal for {name}`,
  `{name} turns pro`,
  `{name} puts his name on an entry-level deal`,
  `You have {name} signed`,
])
export function prospectSignedHead(key: string, name: string): string {
  return renderStable(SIGNED_HEAD, {}, `psh-${key}`, { name })
}

const AI_SIGNED_HEAD: ContentVariant[] = pool('elc.aihead', [
  `{abbr} get {name} under contract`,
  `{name} turns pro with {abbr}`,
  `First deal done for {name}, {abbr}`,
  `{abbr} and {name} agree on an entry-level deal`,
  `{name}, picked {slot}, signs`,
  `Entry-level deal for {name} ({abbr})`,
])
export function aiProspectSignedHead(key: string, s: { name: string; abbr: string; slot: string }): string {
  return renderStable(AI_SIGNED_HEAD, {}, `pah-${key}`, s)
}

export function prospectSignedBody(key: string, s: { name: string; term: string; money: string; extras: string; after: string }): string {
  return renderStable(SIGNED_BODY, {}, `ps-${key}`, s)
}

export function aiProspectSignedBody(key: string, s: { name: string; team: string; pos: string; age: string; slot: string }): string {
  return renderStable(AI_SIGNED_BODY, {}, `pa-${key}`, s)
}

export function prospectRefusedBody(key: string, s: { name: string; agent: string; plan: string; date: string }): string {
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

/* ───────────────────────── a free agent's answer (faDecision.ts) ───────────────────────── */

const FA_TAKEN: ContentVariant[] = pool('fa.taken', [
  `"{money} for {term} works on our side. He has {offers} to hear out first, so I take yours to him today. You'll have his answer by {by}."`,
  `"No argument with {money} over {term}. He isn't signing before he's heard {offers}, though. I'll call you by {by}."`,
  `"That's a number I can bring him. He's also sitting on {offers}, and he'll answer everybody at once. You hear from me by {by}."`,
])
const FA_TAKEN_QUIET: ContentVariant[] = pool('fa.taken.quiet', [
  `"{money} for {term} works on our side. Nobody else has called yet, and he wants to see whether they do before he signs. You'll have his answer by {by}."`,
  `"I like {money} over {term}. It's the only offer he has, and he's giving the market until {by} to change that. Then you hear from me."`,
  `"That's a number I can bring him. His market opens before {by} and he'll wait for it. If it stays quiet, he's yours."`,
])
const FA_IMPROVED: ContentVariant[] = pool('fa.improved', [
  `"{money} over {term}. I'll put the new number in front of him. Same day for the answer: {by}."`,
  `"Noted, {money} for {term}. That replaces the old offer. You still hear by {by}."`,
  `"{money} for {term}, then. He'll see it tonight, and the answer doesn't move: {by}."`,
])
const FA_LEVERAGE_TABLE: ContentVariant[] = pool('fa.lev.table', [
  `"{rabbr} put {rmoney} over {rterm} in front of him. {price} and he's yours. I'm not shopping that number around."`,
  `"He has {rmoney} for {rterm} from {rabbr}. Get to {price} a season and I close it with you."`,
  `"{rabbr} came in at {rmoney} for {rterm}. {price} from you beats it. Say it and we're done."`,
])
const FA_LEVERAGE_BODY: ContentVariant[] = pool('fa.lev.body', [
  `{agent} called back. {rival} have {rterm} at {rmoney} a season in front of {name}, and he leans there for {reason}. Go to {price} a season on your {term} and he signs with you. That holds until {by}.`,
  `{rival} are ahead on {name}: {rterm} at {rmoney} a season, and {agent} says it is {reason} that pulls him. His number to sign with you is {price} a season for {term}. You have until {by}.`,
  `{agent} isn't hiding it. {name} has {rmoney} a season for {rterm} from {rival} and likes {reason} there. At {price} a season on your {term} he comes to you instead, and the door is open until {by}.`,
])
const FA_MORE_TIME_BODY: ContentVariant[] = pool('fa.wait.body', [
  `{agent} called. {name} has it down to you and {rival}, and he asked for one more night. Your {term} at {money} a season still stands, and he answers by {by}.`,
  `{name} isn't ready. {agent} says it is between your offer and {rival}'s, close enough that he wants to sleep on it. The answer comes by {by}.`,
  `One more day, {agent} says. {name} is choosing between you and {rival}. Your offer of {money} a season for {term} stays where it is until {by}.`,
])

/** The agent at the table when the terms are fine and the player has not answered yet. */
export function faTakenLine(key: string, quiet: boolean, s: { money: string; term: string; offers: string; by: string }): string {
  return renderStable(quiet ? FA_TAKEN_QUIET : FA_TAKEN, {}, `fat-${key}`, s)
}

/** The agent when the GM raises an offer that is already with the player. */
export function faImprovedLine(key: string, s: { money: string; term: string; by: string }): string {
  return renderStable(FA_IMPROVED, {}, `fai-${key}`, s)
}

/** The agent coming back with a rival's real offer and the salary that beats it:
 *  the line at the table and the mail. */
export function faLeverageProse(key: string, s: {
  agent: string; name: string; rival: string; rabbr: string; rmoney: string; rterm: string; reason: string; price: string; term: string; by: string
}): { table: string; body: string } {
  return {
    table: renderStable(FA_LEVERAGE_TABLE, {}, `falt-${key}`, s),
    body: renderStable(FA_LEVERAGE_BODY, {}, `falb-${key}`, s),
  }
}

/** The mail when a free agent takes his one extra day. */
export function faMoreTimeBody(key: string, s: { agent: string; name: string; rival: string; money: string; term: string; by: string }): string {
  return renderStable(FA_MORE_TIME_BODY, {}, `famt-${key}`, s)
}

/* ───────────────────────── a free agent picks somebody else ───────────────────────── */

/** Why, in the reason the choice was made on (faUserChoice). Every line keeps the reason's own words. */
const FA_LOSS_WHY: ContentVariant[] = [
  ...pool('fa.loss.money', [
    `{last}'s side didn't dress it up: it was the money.`,
    `{agent} said it came down to the money.`,
    `Nothing personal, {agent} says. It was the money.`,
    `He followed the money, which at {age} is his right.`,
    `You can file this one under the money.`,
    `{agent} called to say thanks and to say it was the money.`,
  ], { why: 'money' }),
  ...pool('fa.loss.term', [
    `{agent} said it came down to the term.`,
    `He is {age}, and the term is what decided it.`,
    `It was the term, not the annual number.`,
    `The deciding thing, {agent} says, was the term.`,
  ], { why: 'term' }),
  ...pool('fa.loss.win', [
    `He wants a chance to win, and he thinks {rival} are a better one.`,
    `{agent} says it was about a chance to win.`,
    `What he wanted at {age} was a chance to win.`,
    `He picked {rival} for a chance to win.`,
    `It was a chance to win that did it, according to {agent}.`,
  ], { why: 'win' }),
  ...pool('fa.loss.role', [
    `{rival} offered him the role he wanted.`,
    `{agent} says it was the role, not the cheque.`,
    `What mattered to him was the role, and {rival} had the better one.`,
    `It was the role. {rival} have a bigger one for him.`,
    `The role decided it, {agent} says.`,
  ], { why: 'role' }),
]
/** What the two offers say, side by side. Conditions are the comparison itself. */
const FA_LOSS_GAP: ContentVariant[] = [
  ...pool('fa.gap.short', [
    `You were {gap} a season short.`,
    `The difference was {gap} a year.`,
    `Another {gap} a season would have matched it.`,
    `They beat you by {gap} a year.`,
    `{gap} a season is what separated the two offers.`,
    `Your number was {gap} light.`,
  ], { gapKind: 'short' }),
  ...pool('fa.gap.same', [
    `The two offers were worth the same per season.`,
    `There was nothing between the offers on salary.`,
    `Salary wasn't the difference. The numbers matched.`,
  ], { gapKind: 'same' }),
  ...pool('fa.gap.more', [
    `You offered {gap} a season more and lost him anyway.`,
    `Yours was the richer offer by {gap} a year.`,
    `He left {gap} a season on your table.`,
    `You had them beaten by {gap} a year on salary.`,
  ], { gapKind: 'more' }),
]
/** How crowded the race was: {n} counts the GM's own offer. */
const FA_LOSS_FIELD: ContentVariant[] = [
  ...pool('fa.field.crowd', [
    `{n} clubs were in on him.`,
    `He had {n} offers to pick from.`,
    `That was one of {n} offers on his table.`,
    `{n} clubs wanted a {pos} like him.`,
    `Yours was one name on a list of {n}.`,
  ], { crowd: true }),
  ...pool('fa.field.duel', [
    `It was a short list: {n} clubs.`,
    `Only {n} clubs were in on him, so this one was there to be won.`,
    `{n} clubs made offers.`,
  ], { crowd: false }),
]

/** The tail of a "you lost him" mail: why, how far off, how many were in it.
 *  The first sentence (both offers, side by side) is the caller's. */
export function faLossLines(s: {
  key: string; name: string; age: number; pos: string; agent: string; rival: string; reason: string
  theirs: number; mine: number; field: number; money: (n: number) => string
  use: { ledger: ContentUse[]; year: number; day: number }
}): string {
  const why = /money/.test(s.reason) ? 'money' : /term/.test(s.reason) ? 'term' : /win/.test(s.reason) ? 'win' : 'role'
  const diff = s.theirs - s.mine
  const slots: Record<string, string> = {
    last: s.name.split(' ').slice(-1)[0] ?? s.name, age: String(s.age), pos: s.pos, agent: s.agent, rival: s.rival,
    n: String(s.field + 1), gap: s.money(Math.abs(diff)),
  }
  const say = (xs: ContentVariant[], ctx: Record<string, string | boolean>, k: string): string => {
    const v = pickFresh(xs, ctx, `${s.key}|${k}`, slots, s.use)
    const t = v ? renderTemplate(v.text, slots) : ''
    return t.charAt(0).toUpperCase() + t.slice(1)
  }
  return [
    say(FA_LOSS_WHY, { why }, 'why'),
    say(FA_LOSS_GAP, { gapKind: Math.abs(diff) < 25_000 ? 'same' : diff > 0 ? 'short' : 'more' }, 'gap'),
    s.field > 1 ? say(FA_LOSS_FIELD, { crowd: s.field >= 4 }, 'field') : '',
  ].filter(Boolean).join(' ')
}
