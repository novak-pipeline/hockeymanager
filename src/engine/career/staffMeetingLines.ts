/**
 * What the staff room says out loud — the variant pools behind the convened
 * staff meeting (staffMeetingScene.ts), and the picker that keeps two meetings
 * a fortnight apart from reading the same.
 *
 * Every pool is keyed on the state the line claims (a skid, a race, who
 * proposed what and whether it worked), so a line is only eligible when it is
 * true. Siblings sit at equal specificity (the dominance trap), and
 * `pickFresh` skips any variant the room used in its last few meetings before
 * falling back, so the same sentence does not come round every time.
 */
import type { ContentCtx, ContentVariant } from '@engine/story/contentEngine'
import { isEligible, renderTemplate } from '@engine/story/contentEngine'
import { stableSeed } from '@engine/story/prose'
import { localizeVariant } from '@engine/story/l10n/localize'

/**
 * Most-specific eligible variant not in `avoid`, tie-broken by a stable hash
 * of `key`; falls back to the most-specific eligible one when every candidate
 * was used recently. Records the pick in `used`. Pure and deterministic.
 */
export function pickFresh(
  pool: ContentVariant[],
  ctx: ContentCtx,
  key: string,
  avoid: ReadonlySet<string>,
  used: Set<string>,
): ContentVariant | null {
  const eligible = pool.filter((v) => isEligible(v, ctx))
  if (eligible.length === 0) return null
  const spec = (v: ContentVariant): number => Object.keys(v.conditions ?? {}).length
  const top = Math.max(...eligible.map(spec))
  const best = eligible.filter((v) => spec(v) === top)
  const fresh = best.filter((v) => !avoid.has(v.id) && !used.has(v.id))
  const from = fresh.length > 0 ? fresh : best.filter((v) => !used.has(v.id)).length > 0 ? best.filter((v) => !used.has(v.id)) : best
  const pick = from[stableSeed(key) % from.length]!
  used.add(pick.id)
  return localizeVariant(pick)
}

/** Render a fresh pick; '' when nothing is eligible. */
export function sayFresh(
  pool: ContentVariant[],
  ctx: ContentCtx,
  key: string,
  slots: Record<string, string>,
  avoid: ReadonlySet<string>,
  used: Set<string>,
): string {
  const v = pickFresh(pool, ctx, key, avoid, used)
  if (!v) return ''
  // A save percentage (".912") would lose its leading space to the tidy-up
  // pass that closes " ." gaps; carry the point through as a marker.
  const safe: Record<string, string> = {}
  for (const [k, val] of Object.entries(slots)) safe[k] = /^\.\d/.test(val) ? `\u0001${val.slice(1)}` : val
  // A club name opening a sentence ('the Iron Lake Forge…') takes a capital.
  return capFirst(renderTemplate(v.text, safe).replace(/\u0001/g, '.').replace(/([.!?] )the /g, '$1The '))
}

export function capFirst(s: string): string {
  return s.length > 0 ? s[0]!.toUpperCase() + s.slice(1) : s
}

/* ────────────────────────── the opening (head coach) ────────────────────────── */

/** ctx: early, skid, streakW, raceOutClose, raceInClose, deadline, hasNext. */
export const OPENING_POOL: ContentVariant[] = [
  // early season
  { id: 'op.early.1', conditions: { early: true }, text: `{rec}. Small sample, but I'd rather fix what I see now than in December.` },
  { id: 'op.early.2', conditions: { early: true }, text: `{rec} out of the gate. Here's what we've seen so far.` },
  { id: 'op.early.3', conditions: { early: true }, text: `Too early for the standings to mean much at {rec}. The habits mean plenty. Let's go through them.` },
  // losing skid
  { id: 'op.skid.1', conditions: { skid: true, hasNext: false }, text: `{n} straight losses. Nobody leaves this room happy with that, so let's get to it.` },
  { id: 'op.skid.2', conditions: { skid: true, hasNext: false }, text: `We've dropped {n} in a row. I don't want speeches. I want changes we can make before the next one.` },
  { id: 'op.skid.3', conditions: { skid: true, hasNext: false }, text: `{n} losses running and {rec} on the year. Here's what we think is broken.` },
  { id: 'op.skid.5', conditions: { skid: true, hasNext: true }, text: `{n} in a row gone. {nextOpp} is next and I'm not walking in there with the same lineup.` },
  { id: 'op.skid.6', conditions: { skid: true, hasNext: true }, text: `We've lost {n} straight. Before {nextOpp}, here's what I'd change.` },
  { id: 'op.skid.4', conditions: { skid: true, hasNext: true }, text: `{n} straight. {nextOpp} next, and I want something different on the ice for it.` },
  // winning streak
  { id: 'op.hot.1', conditions: { streakW: true }, text: `{n} straight wins. That's when the bad habits sneak in, so we look anyway.` },
  { id: 'op.hot.2', conditions: { streakW: true }, text: `Won {n} in a row. Nothing on this list is a fire, but a couple of things need a call.` },
  { id: 'op.hot.3', conditions: { streakW: true }, text: `{rec}, and {n} straight. I'd still change a thing or two.` },
  // the race
  { id: 'op.out.1', conditions: { raceOutClose: true }, text: `{gap} back of a playoff spot at {rec}. Everything on this list is about closing it.` },
  { id: 'op.out.2', conditions: { raceOutClose: true }, text: `We're chasing: {gap} out of the last spot. Here's where I think we find them.` },
  { id: 'op.out.3', conditions: { raceOutClose: true }, text: `{rec} and {gap} on the wrong side of the line. Let's go through it.` },
  { id: 'op.in.1', conditions: { raceInClose: true }, text: `We're in a spot, {gap} clear of the line. That isn't a cushion. Let's go through it.` },
  { id: 'op.in.2', conditions: { raceInClose: true }, text: `{rec}, holding a spot by {gap}. Here's what keeps us there.` },
  { id: 'op.in.3', conditions: { raceInClose: true }, text: `Holding on by {gap}. I want every one of these sorted before the next game.` },
  // deadline weeks
  { id: 'op.dl.1', conditions: { deadline: true }, text: `{days} to the deadline. Hockey first. Then we go through the list.` },
  { id: 'op.dl.2', conditions: { deadline: true }, text: `{rec}, with {days} until the deadline. Let's see what we have before we go shopping.` },
  { id: 'op.dl.3', conditions: { deadline: true }, text: `The phones get busy from here, {days} out. First, our own group.` },
  // ordinary weeks
  { id: 'op.n.1', conditions: { hasNext: false }, text: `{rec}. Let's go through the group.` },
  { id: 'op.n.2', conditions: { hasNext: false }, text: `Short list today. {rec} and a few calls to make.` },
  { id: 'op.n.3', conditions: { hasNext: false }, text: `{rec}. Here's what the staff wants to raise.` },
  { id: 'op.n.7', conditions: { hasNext: true }, text: `{nextOpp} next. Let's get through this so we can get on the ice.` },
  { id: 'op.n.8', conditions: { hasNext: true }, text: `We're {rec}. Here's what we want to talk about before {nextOpp}.` },
  { id: 'op.n.9', conditions: { hasNext: true }, text: `Coffee's on. {rec}, {nextOpp} next, and a few things on the board.` },
  { id: 'op.n.10', conditions: { hasNext: true }, text: `Let's be quick. {nextOpp} next, and the staff has a few calls for you.` },
  { id: 'op.n.4', conditions: { hasNext: true }, text: `{rec}, {nextOpp} next. A few things before we get there.` },
  { id: 'op.n.5', conditions: { hasNext: true }, text: `Before {nextOpp}: a few items, then we're out of here.` },
  { id: 'op.n.6', conditions: { hasNext: true }, text: `{rec}. I want these settled before {nextOpp}.` },
]

/* ────────────────────────── where we stand (head coach) ────────────────────────── */

/** ctx: skid, streakW, last10good, last10bad, flat, early. */
export const FORM_LEAD_POOL: ContentVariant[] = [
  { id: 'fm.skid.1', conditions: { skid: true }, text: `{streak}. {last10} over the last {ten}, and the room knows it.` },
  { id: 'fm.skid.2', conditions: { skid: true }, text: `{streak}, {last10} in the last {ten}. That's past a slump. It's a trend.` },
  { id: 'fm.skid.3', conditions: { skid: true }, text: `Here's the hole: {streak} and {last10} over the last {ten}.` },
  { id: 'fm.hot.1', conditions: { streakW: true }, text: `{streak}. {last10} in the last {ten}. I'll take it.` },
  { id: 'fm.hot.2', conditions: { streakW: true }, text: `We've {streak}, and we're at {gf} goals a game for the season. Here's the sheet.` },
  { id: 'fm.hot.3', conditions: { streakW: true }, text: `The run: {streak}. Don't let the room read it as finished business.` },
  { id: 'fm.good.1', conditions: { last10good: true }, text: `{last10} in the last {ten}. I can work with that.` },
  { id: 'fm.good.2', conditions: { last10good: true }, text: `We're trending up: {last10} over the last {ten}.` },
  { id: 'fm.good.3', conditions: { last10good: true }, text: `Our form is {last10} over {ten} games. That's the group I thought we had.` },
  { id: 'fm.bad.1', conditions: { last10bad: true }, text: `{last10} in the last {ten}. The points have dried up and the sheet shows where.` },
  { id: 'fm.bad.2', conditions: { last10bad: true }, text: `The last {ten} went {last10}. That's the number I care about, not the season record.` },
  { id: 'fm.bad.3', conditions: { last10bad: true }, text: `We're {last10} over the last {ten}. Not a crisis yet. It gets there if we shrug at it.` },
  { id: 'fm.bad.4', conditions: { last10bad: true }, text: `{last10} in the last {ten}. I want to see a response this week.` },
  { id: 'fm.good.4', conditions: { last10good: true }, text: `{last10} over the last {ten}. Keep doing what we're doing.` },
  { id: 'fm.flat.4', conditions: { flat: true }, text: `{last10} in the last {ten}. Nothing's broken, nothing's humming.` },
  { id: 'fm.flat.1', conditions: { flat: true }, text: `{last10} over the last {ten}. Treading water.` },
  { id: 'fm.flat.2', conditions: { flat: true }, text: `Even stretch, {last10} in the last {ten}. Nothing to panic about, nothing to frame.` },
  { id: 'fm.flat.3', conditions: { flat: true }, text: `Win one, lose one: {last10} over the last {ten}.` },
  { id: 'fm.early.1', conditions: { early: true }, text: `{rec} after {gp}. Here's the sheet, for what a week is worth.` },
  { id: 'fm.early.2', conditions: { early: true }, text: `First numbers of the year. Don't frame them.` },
  { id: 'fm.early.3', conditions: { early: true }, text: `{gp} in. Here's where we sit.` },
]

/* ────────────────────────── the follow-up (whoever raised it) ────────────────────────── */

/* ────────────────────────── the decisions ────────────────────────── */

/* ────────────────────────── the briefings ────────────────────────── */

export const INJURY_LEAD_POOL: ContentVariant[] = [
  { id: 'inj.1', conditions: { one: true }, text: `One on the shelf. Here's the timeline.` },
  { id: 'inj.2', conditions: { one: true }, text: `Just {first} in the room right now.` },
  { id: 'inj.3', conditions: { one: true }, text: `{first} is the only one out.` },
  { id: 'inj.7', conditions: { one: true }, text: `Only {first} on the injury list.` },
  { id: 'inj.8', conditions: { many: true }, text: `{count} out. Here's when we get them back.` },
  { id: 'inj.4', conditions: { many: true }, text: `{count} men on the shelf. Here's the outlook.` },
  { id: 'inj.5', conditions: { many: true }, text: `{count} in the treatment room. Longest first.` },
  { id: 'inj.6', conditions: { many: true }, text: `We're missing {count}. Depth is getting tested.` },
]

export const STRETCH_LEAD_POOL: ContentVariant[] = [
  { id: 'st.t.1', conditions: { tough: true }, text: `The next {games} won't be easy. {toughCount} of them are top-{cut} clubs.` },
  { id: 'st.t.2', conditions: { tough: true }, text: `Hard part of the calendar: {opps}. {toughCount} of those are among the best in the league.` },
  { id: 'st.t.3', conditions: { tough: true }, text: `{toughCount} of the next {games} are top-{cut} teams. I want the lineup set before we start it.` },
  { id: 'st.s.1', conditions: { soft: true }, text: `Soft stretch coming: {softCount} of the next {games} are bottom-{cut} clubs. These are the points we can't leave behind.` },
  { id: 'st.s.2', conditions: { soft: true }, text: `{opps} next. On paper we should take most of those.` },
  { id: 'st.s.3', conditions: { soft: true }, text: `{softCount} of the next {games} are against teams near the bottom. This is where you bank points.` },
]

export const DEADLINE_POOL: ContentVariant[] = [
  { id: 'dl.b.1', conditions: { stance: 'buy' }, text: `{days} to the deadline. We're a playoff team and I'd add, but not with a first.` },
  { id: 'dl.b.2', conditions: { stance: 'buy' }, text: `At {days} out, I'd be a buyer. One piece, the right price, nothing from the top of the pipeline.` },
  { id: 'dl.b.3', conditions: { stance: 'buy' }, text: `We're in it. I'd look to add before the deadline, {days} from now.` },
  { id: 'dl.h.1', conditions: { stance: 'hold' }, text: `{days} to the deadline and we're on the line. I'd not buy rentals and I'd not sell.` },
  { id: 'dl.h.2', conditions: { stance: 'hold' }, text: `Close race, {days} out. Listen on everything, commit to nothing yet.` },
  { id: 'dl.h.3', conditions: { stance: 'hold' }, text: `We're close enough that selling would cost the room and far enough that buying is a gamble. {days} to decide.` },
  { id: 'dl.s.1', conditions: { stance: 'sell' }, text: `{days} to the deadline. We're a long way out. I'd take calls on anyone expiring.` },
  { id: 'dl.s.2', conditions: { stance: 'sell' }, text: `At {days} out and this far back, our expiring deals are worth more to someone else.` },
  { id: 'dl.s.3', conditions: { stance: 'sell' }, text: `The honest read, {days} out: we're sellers. I'd get what we can for the rentals.` },
]

export const MORALE_POOL: ContentVariant[] = [
  { id: 'mo.1', text: `{name} isn't happy, and it's starting to show in the room.` },
  { id: 'mo.2', text: `Heads up on {name}. He's sour, and the guys can tell.` },
  { id: 'mo.3', text: `{name} isn't in a good place, and he's bringing it into the room.` },
  { id: 'mo.s.1', conditions: { why: 'scratched' }, text: `{name} hasn't taken the scratches well. He thinks he should be playing.` },
  { id: 'mo.s.2', conditions: { why: 'scratched' }, text: `Sitting {name} has cost us something with him. He's sore about it.` },
  { id: 'mo.s.3', conditions: { why: 'scratched' }, text: `{name} wants to know why he's in the press box.` },
  { id: 'mo.b.1', conditions: { why: 'buried' }, text: `{name} thinks he's buried in the lineup. He wants more ice.` },
  { id: 'mo.b.2', conditions: { why: 'buried' }, text: `{name} is unhappy with his minutes, and he's not hiding it.` },
  { id: 'mo.b.3', conditions: { why: 'buried' }, text: `The role is eating at {name}. He expected more than this.` },
  { id: 'mo.p.1', conditions: { why: 'promise' }, text: `{name} thinks we went back on our word. That needs a conversation.` },
  { id: 'mo.p.2', conditions: { why: 'promise' }, text: `{name} remembers what he was told, and he doesn't think we've kept it.` },
  { id: 'mo.p.3', conditions: { why: 'promise' }, text: `A promise to {name} has gone sideways. He has noticed.` },
  { id: 'mo.c.1', conditions: { why: 'contract' }, text: `The contract talks are still on {name}'s mind. He's not over it.` },
  { id: 'mo.c.2', conditions: { why: 'contract' }, text: `{name} took the contract business personally.` },
  { id: 'mo.c.3', conditions: { why: 'contract' }, text: `The way the talks ended has stuck with {name}.` },
  { id: 'mo.i.1', conditions: { why: 'ignored' }, text: `{name} asked to talk and never got the meeting. He's stewing.` },
  { id: 'mo.i.2', conditions: { why: 'ignored' }, text: `{name} feels brushed off. He raised something and heard nothing back.` },
  { id: 'mo.i.3', conditions: { why: 'ignored' }, text: `{name} wanted a word with you. He's still waiting, and he knows it.` },
]

/* ────────────────────────── the second voice (disagreement) ────────────────────────── */

export const FARM_LEAD_POOL: ContentVariant[] = [
  { id: 'farm.1', text: `Before we get to the games, the kids. This is where the next roster comes from.` },
  { id: 'farm.2', text: `Quick word on the system. Here's who's pushing.` },
  { id: 'farm.3', text: `The farm report. Here's who I'm watching.` },
  { id: 'farm.4', text: `Down the pipeline, here's who has my attention.` },
]

export const CHEM_LEAD_POOL: ContentVariant[] = [
  { id: 'ch.1', text: `The {line} isn't working as a group.` },
  { id: 'ch.2', text: `I don't like what I'm seeing from the {line}. The pieces don't fit.` },
  { id: 'ch.3', text: `Look at the {line} on video. Three guys, no plan.` },
  { id: 'ch.4', text: `The {line} needs a different piece. Here's why.` },
]

export const SLUMP_POOL: ContentVariant[] = [
  { id: 'sl.1', text: `{name} isn't producing like we need him to. Worth watching before it gets in his head.` },
  { id: 'sl.2', text: `{pace} for {name}. That's light for what we ask of him.` },
  { id: 'sl.3', text: `I want to keep an eye on {name}. {pace}, and he knows it.` },
  { id: 'sl.4', text: `{name} is grinding. {pace}. I'm not moving him, but I'm watching.` },
]

/** The cap, when it matters. ctx: why ('tight'|'snug'|'resign'). */
export const CAP_POOL: ContentVariant[] = [
  { id: 'cap.t.1', conditions: { why: 'tight' }, text: `We're right up against the cap: {space} of room. Look at the cap hit before we add anyone.` },
  { id: 'cap.t.2', conditions: { why: 'tight' }, text: `{space} in space. If you want to add, tell me who goes the other way.` },
  { id: 'cap.t.3', conditions: { why: 'tight' }, text: `The cap is the story: {space} left. Any call-up has to fit under it.` },
  { id: 'cap.s.1', conditions: { why: 'snug' }, text: `The cap is tight enough that any add needs planning. {space} left.` },
  { id: 'cap.s.2', conditions: { why: 'snug' }, text: `We have {space} to work with. Not nothing, not much.` },
  { id: 'cap.s.3', conditions: { why: 'snug' }, text: `{space} of room. Enough for a depth piece, not a difference-maker.` },
  { id: 'cap.r.1', conditions: { why: 'resign' }, text: `Re-signing season is coming. At today's cap we'd have {next} left after the men already signed.` },
  { id: 'cap.r.2', conditions: { why: 'resign' }, text: `Before the summer: {next} of room at today's cap once the signed deals count, and our own men to decide on.` },
  { id: 'cap.r.3', conditions: { why: 'resign' }, text: `I want you thinking about next year's cap now. {next} free at today's ceiling, with our own men still to sign.` },
]

