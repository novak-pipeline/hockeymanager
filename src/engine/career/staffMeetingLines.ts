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
  { id: 'op.early.2', conditions: { early: true }, text: `{rec} out of the gate. Here's what the staff has after the first week.` },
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
  { id: 'op.dl.1', conditions: { deadline: true }, text: `{days} to the deadline. Hockey first, then {agm} has the market.` },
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
  { id: 'fm.skid.1', conditions: { skid: true }, text: `{streak}. {last10} over ten, and the room knows it.` },
  { id: 'fm.skid.2', conditions: { skid: true }, text: `{streak}, {last10} in the last ten. That's past a slump. It's a trend.` },
  { id: 'fm.skid.3', conditions: { skid: true }, text: `Here's the hole: {streak} and {last10} over ten.` },
  { id: 'fm.hot.1', conditions: { streakW: true }, text: `{streak}. {last10} in the last ten. I'll take it.` },
  { id: 'fm.hot.2', conditions: { streakW: true }, text: `We've {streak}, scoring {gf} a night. Here's the sheet.` },
  { id: 'fm.hot.3', conditions: { streakW: true }, text: `The run: {streak}. Don't let the room read it as finished business.` },
  { id: 'fm.good.1', conditions: { last10good: true }, text: `{last10} in the last ten. Better than the record says.` },
  { id: 'fm.good.2', conditions: { last10good: true }, text: `We're trending up: {last10} over ten.` },
  { id: 'fm.good.3', conditions: { last10good: true }, text: `Ten-game form is {last10}. That's the group I thought we had.` },
  { id: 'fm.bad.1', conditions: { last10bad: true }, text: `{last10} in the last ten. We've cooled off and the sheet shows where.` },
  { id: 'fm.bad.2', conditions: { last10bad: true }, text: `The last ten went {last10}. That's the number I care about, not the season record.` },
  { id: 'fm.bad.3', conditions: { last10bad: true }, text: `We're {last10} over ten. Not a crisis yet. It gets there if we shrug at it.` },
  { id: 'fm.bad.4', conditions: { last10bad: true }, text: `{last10} in the last ten. I want to see a response this week.` },
  { id: 'fm.good.4', conditions: { last10good: true }, text: `{last10} over ten. Keep doing what we're doing.` },
  { id: 'fm.flat.4', conditions: { flat: true }, text: `{last10} in the last ten. Nothing's broken, nothing's humming.` },
  { id: 'fm.flat.1', conditions: { flat: true }, text: `{last10} over ten. Treading water.` },
  { id: 'fm.flat.2', conditions: { flat: true }, text: `Even stretch, {last10} in the last ten. Nothing to panic about, nothing to frame.` },
  { id: 'fm.flat.3', conditions: { flat: true }, text: `Win one, lose one: {last10} over ten.` },
  { id: 'fm.early.1', conditions: { early: true }, text: `{rec} after {gp}. Here's the sheet, for what a week is worth.` },
  { id: 'fm.early.2', conditions: { early: true }, text: `First numbers of the year. Don't frame them.` },
  { id: 'fm.early.3', conditions: { early: true }, text: `{gp} in. Here's where we sit.` },
]

/* ────────────────────────── the follow-up (whoever raised it) ────────────────────────── */

/** The first half of a follow-up: what we did and what has happened since. */
export const FOLLOW_LEAD_POOL: ContentVariant[] = [
  { id: 'fu.l.1', text: `{when}, we {what}. {stat} since.` },
  { id: 'fu.l.2', text: `{stat} since we {what} {whenLower}.` },
  { id: 'fu.l.3', text: `On {name}: we {whatHim} {whenLower}, and he has {stat} since.` },
  { id: 'fu.l.4', text: `Back to {name}. Since we {whatHim}, he has {stat}.` },
  // a team-level decision has no man to name
  { id: 'fu.t.1', conditions: { team: true }, text: `{when}, we {what}. We're {stat} since.` },
  { id: 'fu.t.2', conditions: { team: true }, text: `Since we {what} {whenLower}: {stat}.` },
  { id: 'fu.t.3', conditions: { team: true }, text: `We {what} {whenLower}. The record since is {stat}.` },
  // he got hurt after we kept him in
  { id: 'fu.h.1', conditions: { hurtNow: true }, text: `We {what} {whenLower}. He's on the shelf now.` },
  { id: 'fu.h.2', conditions: { hurtNow: true }, text: `{when}, we {what}. He's in the treatment room today.` },
  { id: 'fu.h.3', conditions: { hurtNow: true }, text: `For the record: we {what} {whenLower}, and he's hurt now.` },
]

/** The second half: the speaker's read, by whether the GM backed him and how it went. */
export const FOLLOW_VERDICT_POOL: ContentVariant[] = [
  // he proposed it, the GM backed it, it worked
  { id: 'fu.bw.1', conditions: { backed: true, verdict: 'worked' }, text: `That one worked. I'd leave it alone.` },
  { id: 'fu.bw.2', conditions: { backed: true, verdict: 'worked' }, text: `Keep it that way.` },
  { id: 'fu.bw.3', conditions: { backed: true, verdict: 'worked' }, text: `Good call to make. Nothing to change.` },
  { id: 'fu.bw.4', conditions: { backed: true, verdict: 'worked' }, text: `It took. I'm not touching it.` },
  // backed, has not worked
  { id: 'fu.bd.1', conditions: { backed: true, verdict: 'didnt' }, text: `It hasn't taken. I'd give it one more week before calling it.` },
  { id: 'fu.bd.2', conditions: { backed: true, verdict: 'didnt' }, text: `Not the answer so far, and that one is on me.` },
  { id: 'fu.bd.3', conditions: { backed: true, verdict: 'didnt' }, text: `I pushed for it and it hasn't paid. I'll have something else by next time.` },
  // the GM went the other way and was right
  { id: 'fu.ow.1', conditions: { backed: false, verdict: 'worked' }, text: `You were right on that one.` },
  { id: 'fu.ow.2', conditions: { backed: false, verdict: 'worked' }, text: `I wanted the other call. I'll take the loss on it.` },
  { id: 'fu.ow.3', conditions: { backed: false, verdict: 'worked' }, text: `He answered it. Credit where it's due.` },
  // the GM went the other way and it has not worked
  { id: 'fu.od.1', conditions: { backed: false, verdict: 'didnt' }, text: `I'd still make the move.` },
  { id: 'fu.od.2', conditions: { backed: false, verdict: 'didnt' }, text: `I'm raising it again, for the record.` },
  { id: 'fu.od.3', conditions: { backed: false, verdict: 'didnt' }, text: `Your call, but it hasn't turned yet.` },
  // too soon to say
  { id: 'fu.m.1', conditions: { verdict: 'mixed' }, text: `Too early to call either way.` },
  { id: 'fu.m.2', conditions: { verdict: 'mixed' }, text: `Hard to read yet. I'll keep an eye on it.` },
  { id: 'fu.m.3', conditions: { verdict: 'mixed' }, text: `Somewhere in the middle. Nothing to change today.` },
]

/* ────────────────────────── the decisions ────────────────────────── */

export const COLD_POOL: ContentVariant[] = [
  { id: 'cold.1', text: `{name} has been invisible at five-on-five. He's pressing, and it's dragging the {line} down. I'd shake it up.` },
  { id: 'cold.2', text: `I've watched {name} on video all week. He's gripping the stick. A few nights lower in the lineup might loosen him up.` },
  { id: 'cold.3', text: `{name} isn't winning a battle right now and the {line} is paying for it. I want to move him.` },
  { id: 'cold.4', conditions: { hasPace: true }, text: `{name} has {pace}. That isn't top-six production, and the {line} has gone quiet with him.` },
  { id: 'cold.5', conditions: { hasPace: true }, text: `{pace} for {name}. I'd drop him a line and let him find it with less on him.` },
  { id: 'cold.6', conditions: { hasPace: true }, text: `{name}: {pace}. He's fighting it and I don't think the {line} can wait on him.` },
]

export const HOT_POOL: ContentVariant[] = [
  { id: 'hot.1', text: `{name} has been our best forward on the {line}. He has earned a look with better linemates on the {dest}.` },
  { id: 'hot.2', text: `Every shift {name} gets, something happens. I want to see him on the {dest}.` },
  { id: 'hot.3', text: `{name} is outplaying the minutes we give him. Bump him to the {dest}.` },
  { id: 'hot.4', conditions: { hasPace: true }, text: `{name} has {pace} from the {line}. That plays on the {dest}.` },
  { id: 'hot.5', conditions: { hasPace: true }, text: `{pace} for {name}, most of it in a bottom-six role. I'd move him up to the {dest}.` },
  { id: 'hot.6', conditions: { hasPace: true }, text: `{name}: {pace}. He's ready for the {dest}.` },
]

export const PROSPECT_POOL: ContentVariant[] = [
  { id: 'pr.1', conditions: { hasAhl: false }, text: `{name} has nothing left to prove in the minors. He's a better player than {weakest} right now.` },
  { id: 'pr.2', conditions: { hasAhl: false }, text: `Our people in the AHL say {name} is ready. I'd rather find out in our building than theirs.` },
  { id: 'pr.3', conditions: { hasAhl: false }, text: `I'd bring up {name}. Put him in for {weakest} and see what we have.` },
  { id: 'pr.4', conditions: { hasAhl: true }, text: `{name} has {ahl} on the farm. He's better than {weakest} today.` },
  { id: 'pr.5', conditions: { hasAhl: true }, text: `{ahl} for {name} in the AHL. I want him up.` },
  { id: 'pr.7', conditions: { hasAhl: true }, text: `Our AHL coach has {name} on his top unit, {ahl}. He's done what we asked down there.` },
  { id: 'pr.8', conditions: { hasAhl: true }, text: `I've got {name} at {ahl}. He's outgrown the league. I'd swap him in for {weakest}.` },
  { id: 'pr.9', conditions: { hasAhl: true }, text: `{name} is forcing the issue: {ahl}. Bring him up and see if it carries.` },
  { id: 'pr.6', conditions: { hasAhl: true }, text: `Look at {name}: {ahl} down there. He's ready for {weakest}'s spot.` },
]

export const INJURY_RISK_POOL: ContentVariant[] = [
  { id: 'ir.1', text: `I'm not comfortable with {name}. He's flagging at {risk}% re-injury risk. Push him and we could lose him for weeks.` },
  { id: 'ir.2', text: `{name} is at {risk}% on our injury model. He's playing through something and I'd rather sit him now than lose him for a month.` },
  { id: 'ir.3', text: `My concern is {name}. {risk}% risk. That's where the soft-tissue stuff comes from.` },
]

export const FATIGUE_POOL: ContentVariant[] = [
  { id: 'fa.1', text: `{name} is down to {cond}% condition. He's a passenger out there. A night off would bring him back.` },
  { id: 'fa.2', text: `{name} has nothing in the legs: {cond}% condition. I'd rest him before he gets hurt.` },
  { id: 'fa.3', text: `Look at {name}: {cond}%. Rest him now or carry him later.` },
  { id: 'fa.4', conditions: { b2b: true }, text: `{name} is at {cond}% and we've a back-to-back coming. He can't play both.` },
  { id: 'fa.5', conditions: { b2b: true }, text: `Back-to-back this week and {name} is at {cond}%. Pick one night for him.` },
  { id: 'fa.6', conditions: { b2b: true }, text: `{cond}% for {name}, with a back-to-back coming. I'd sit him for one of them.` },
]

export const GOALIE_POOL: ContentVariant[] = [
  { id: 'gk.1', text: `{name} is at {sv} over {gp}. I'd give {backup} the net and let {name} reset.` },
  { id: 'gk.2', text: `{name}: {sv} in {gp}. We're not winning on that. {backup} should start.` },
  { id: 'gk.3', text: `The crease is the problem. {name} is at {sv} and {backup} has earned a run.` },
  { id: 'gk.4', conditions: { backupBetter: true }, text: `{name} is at {sv}, {backup} is at {bsv}. I'd flip them.` },
  { id: 'gk.5', conditions: { backupBetter: true }, text: `{backup} has been better, {bsv} to {name}'s {sv}. Give him the net.` },
  { id: 'gk.6', conditions: { backupBetter: true }, text: `{sv} for {name}, {bsv} for {backup}. The numbers say switch.` },
]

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
  { id: 'st.s.3', conditions: { soft: true }, text: `{softCount} of the next {games} are teams below us. This is where you bank points.` },
]

export const DEADLINE_POOL: ContentVariant[] = [
  { id: 'dl.b.1', conditions: { stance: 'buy' }, text: `{days} to the deadline. We're a playoff team and I'd add, but not with a first.` },
  { id: 'dl.b.2', conditions: { stance: 'buy' }, text: `At {days} out, I'd be a buyer. One piece, the right price, nothing from the top of the pipeline.` },
  { id: 'dl.b.3', conditions: { stance: 'buy' }, text: `We're in it. I'd spend some of the space before the deadline, {days} from now.` },
  { id: 'dl.h.1', conditions: { stance: 'hold' }, text: `{days} to the deadline and we're on the line. I'd not buy rentals and I'd not sell.` },
  { id: 'dl.h.2', conditions: { stance: 'hold' }, text: `Close race, {days} out. Listen on everything, commit to nothing yet.` },
  { id: 'dl.h.3', conditions: { stance: 'hold' }, text: `We're close enough that selling would cost the room and far enough that buying is a gamble. {days} days to decide.` },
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

export const REPLY_POOL: ContentVariant[] = [
  // head coach on a call-up: wary of kids
  { id: 'rp.pr.no.1', conditions: { topic: 'prospect', stance: 'against' }, text: `I know what I get from {weakest} every night. I don't know that yet with him.` },
  { id: 'rp.pr.no.2', conditions: { topic: 'prospect', stance: 'against' }, text: `I'd rather he dominates down there another month. Call him up and he plays eight minutes.` },
  { id: 'rp.pr.no.3', conditions: { topic: 'prospect', stance: 'against' }, text: `If he comes up, he plays. I'm not sitting him in the press box.` },
  { id: 'rp.pr.no.4', conditions: { topic: 'prospect', stance: 'against' }, text: `Points in that league don't tell me he can defend in this one.` },
  { id: 'rp.pr.no.5', conditions: { topic: 'prospect', stance: 'against' }, text: `{weakest} kills penalties and blocks shots. Show me the kid does that first.` },
  { id: 'rp.pr.no.6', conditions: { topic: 'prospect', stance: 'against' }, text: `I'm not against it. I just don't want him up here to sit.` },
  { id: 'rp.pr.yes.4', conditions: { topic: 'prospect', stance: 'for' }, text: `Get him here. {weakest} has had his chance.` },
  { id: 'rp.pr.yes.5', conditions: { topic: 'prospect', stance: 'for' }, text: `I'll take him. He'll start on the fourth line and we'll see.` },
  { id: 'rp.pr.yes.1', conditions: { topic: 'prospect', stance: 'for' }, text: `Bring him. I'll find him minutes.` },
  { id: 'rp.pr.yes.2', conditions: { topic: 'prospect', stance: 'for' }, text: `I've seen the tape. He can help us now.` },
  { id: 'rp.pr.yes.3', conditions: { topic: 'prospect', stance: 'for' }, text: `Agreed. He's done his time down there.` },
  // head coach on dropping a cold top-six man
  { id: 'rp.cold.no.1', conditions: { topic: 'cold', stance: 'against' }, text: `He's been here before. Give him a week before we bury him.` },
  { id: 'rp.cold.no.2', conditions: { topic: 'cold', stance: 'against' }, text: `Drop him and he grips it harder. I'd rather leave him and talk to him.` },
  { id: 'rp.cold.no.3', conditions: { topic: 'cold', stance: 'against' }, text: `Slumps end. I don't want to make one longer by demoting him.` },
  { id: 'rp.cold.yes.1', conditions: { topic: 'cold', stance: 'for' }, text: `Agreed. Ice time is earned.` },
  { id: 'rp.cold.yes.2', conditions: { topic: 'cold', stance: 'for' }, text: `I'd go further and sit him a night.` },
  { id: 'rp.cold.yes.3', conditions: { topic: 'cold', stance: 'for' }, text: `Move him. The room is watching what we do with the top six.` },
  // head coach on resting a man the physio flags
  { id: 'rp.ir.no.1', conditions: { topic: 'risk', stance: 'against' }, text: `We need him. Can he go at all, or is that a no?` },
  { id: 'rp.ir.no.2', conditions: { topic: 'risk', stance: 'against' }, text: `Every one of these guys is playing through something this time of year.` },
  { id: 'rp.ir.no.3', conditions: { topic: 'risk', stance: 'against' }, text: `If he says he can play, I want him in.` },
  // AGM on the goalie
  { id: 'rp.gk.1', conditions: { topic: 'goalie', stance: 'for' }, text: `{backup} is at {bsv} in his starts. He's given us a chance when he's played.` },
  { id: 'rp.gk.2', conditions: { topic: 'goalie', stance: 'against' }, text: `{name} is the guy we pay to carry this. Sit him too long and that becomes its own problem.` },
  { id: 'rp.gk.3', conditions: { topic: 'goalie', stance: 'against' }, text: `One bad month doesn't make {backup} a starter. I'd be careful.` },
  { id: 'rp.gk.4', conditions: { topic: 'goalie', stance: 'against' }, text: `Goalies come out of these. I'd give {name} one more start.` },
  // AGM on a hot depth man
  { id: 'rp.rp.1', conditions: { topic: 'riskPhysio', stance: 'for' }, text: `If {name} plays, it's against my advice, and I want that on the record.` },
  { id: 'rp.rp.2', conditions: { topic: 'riskPhysio', stance: 'for' }, text: `I'm not budging on {name}. One night now or a month later.` },
  { id: 'rp.rp.3', conditions: { topic: 'riskPhysio', stance: 'for' }, text: `With respect, coach, sit {name}. I've seen how this ends.` },
  { id: 'rp.tc.f.1', conditions: { topic: 'tactic', stance: 'for' }, text: `I've charted it. Our forecheck asks for legs this group doesn't have. Adjust.` },
  { id: 'rp.tc.f.2', conditions: { topic: 'tactic', stance: 'for' }, text: `Agreed. We're asking guys to play a role they've never played.` },
  { id: 'rp.tc.f.3', conditions: { topic: 'tactic', stance: 'for' }, text: `The video backs it up. Change it.` },
  { id: 'rp.tc.a.1', conditions: { topic: 'tactic', stance: 'against' }, text: `Give it another week. Systems take time to settle.` },
  { id: 'rp.tc.a.2', conditions: { topic: 'tactic', stance: 'against' }, text: `If we change the system every time we lose, we never learn one.` },
  { id: 'rp.tc.a.3', conditions: { topic: 'tactic', stance: 'against' }, text: `I'd rather fix the details than the whole thing.` },
  { id: 'rp.hot.1', conditions: { topic: 'hot', stance: 'against' }, text: `Careful. He's doing it against other teams' depth, in easier minutes.` },
  { id: 'rp.hot.2', conditions: { topic: 'hot', stance: 'against' }, text: `He's good where he is. Move him up and two lines change, not one.` },
  { id: 'rp.hot.3', conditions: { topic: 'hot', stance: 'against' }, text: `I like him in the role. I wouldn't break up a line that's working.` },
]

export const FARM_LEAD_POOL: ContentVariant[] = [
  { id: 'farm.1', text: `Before we get to the games, the kids. This is where the next roster comes from.` },
  { id: 'farm.2', text: `Quick word on the system. Here's who's pushing.` },
  { id: 'farm.3', text: `The farm report. A couple of these names will be in this room by spring.` },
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

/** The speaker's track record, said as a coda to his pitch. ctx: st ('hot'|'cold'). */
export const TRACK_POOL: ContentVariant[] = [
  { id: 'tr.h.1', conditions: { st: 'hot' }, text: `I was right about {last}. I'm right about this.` },
  { id: 'tr.h.2', conditions: { st: 'hot' }, text: `You saw how {last} went. Trust me on this one too.` },
  { id: 'tr.h.3', conditions: { st: 'hot' }, text: `Same as with {last}: I wouldn't raise it if I wasn't sure.` },
  { id: 'tr.c.1', conditions: { st: 'cold' }, text: `I know I got {last} wrong. I still think this is the call.` },
  { id: 'tr.c.2', conditions: { st: 'cold' }, text: `Take it with a grain of salt after {last}, but that's my read.` },
  { id: 'tr.c.3', conditions: { st: 'cold' }, text: `I've missed lately, {last} included. Your call.` },
]

/** The cap, when it matters. ctx: why ('tight'|'snug'|'resign'). */
export const CAP_POOL: ContentVariant[] = [
  { id: 'cap.t.1', conditions: { why: 'tight' }, text: `We're right up against the cap: {space} of room. Nothing comes in without money going out.` },
  { id: 'cap.t.2', conditions: { why: 'tight' }, text: `{space} in space. If you want to add, tell me who goes the other way.` },
  { id: 'cap.t.3', conditions: { why: 'tight' }, text: `The cap is the story: {space} left. Any call-up has to fit under it.` },
  { id: 'cap.s.1', conditions: { why: 'snug' }, text: `The cap is tight enough that any add needs planning. {space} left.` },
  { id: 'cap.s.2', conditions: { why: 'snug' }, text: `We have {space} to work with. Not nothing, not much.` },
  { id: 'cap.s.3', conditions: { why: 'snug' }, text: `{space} of room. Enough for a depth piece, not a difference-maker.` },
  { id: 'cap.r.1', conditions: { why: 'resign' }, text: `Re-signing season is coming. {n} deals run out, and what's already committed leaves {next} for next year.` },
  { id: 'cap.r.2', conditions: { why: 'resign' }, text: `Before the summer: {next} of room next season once the signed deals count, and {n} of ours to decide on.` },
  { id: 'cap.r.3', conditions: { why: 'resign' }, text: `I want you thinking about next year's cap now. {next} free, {n} contracts expiring.` },
]

/** A development plan, a month or more on. ctx: verdict. slots: what, when, name, stat. */
export const FOLLOW_PLAN_POOL: ContentVariant[] = [
  { id: 'fp.w.1', conditions: { verdict: 'worked' }, text: `{when}, we {what}. It's showing: he's a better player than when we started.` },
  { id: 'fp.w.2', conditions: { verdict: 'worked' }, text: `The work on {name} is paying off. Since we {whatHim} {whenLower}, you can see it in practice and in games.` },
  { id: 'fp.w.3', conditions: { verdict: 'worked' }, text: `On {name}'s plan: we {whatHim} {whenLower}, and he's taken a step.` },
  { id: 'fp.d.1', conditions: { verdict: 'didnt' }, text: `{when}, we {what}. Nothing to show for it yet.` },
  { id: 'fp.d.2', conditions: { verdict: 'didnt' }, text: `The plan for {name} hasn't moved him yet. We {whatHim} {whenLower}.` },
  { id: 'fp.d.3', conditions: { verdict: 'didnt' }, text: `I'll be honest about {name}: we {whatHim} {whenLower} and he's the same player.` },
  { id: 'fp.m.1', conditions: { verdict: 'mixed' }, text: `{when}, we {what}. Small steps so far.` },
  { id: 'fp.m.2', conditions: { verdict: 'mixed' }, text: `{name}'s plan is moving slowly. We {whatHim} {whenLower}.` },
  { id: 'fp.m.3', conditions: { verdict: 'mixed' }, text: `Some progress with {name} since we {whatHim}. Not a lot.` },
]

/** A one-game scratch that turned into a spell in the press box. slots: what, when, name, stat. */
export const FOLLOW_BENCH_POOL: ContentVariant[] = [
  { id: 'fb.1', text: `{when}, we sat {name} for a game. He's dressed for {stat} since. That's longer than we talked about.` },
  { id: 'fb.2', text: `{name} was meant to sit one. He's played {stat} since we {whatHim} {whenLower}. Worth a look at the lineup.` },
  { id: 'fb.3', text: `For the record: {name} has dressed for {stat} since we {whatHim}. One game became a few.` },
]

/** A young player with no development plan. slots: name, where, area. */
export const DEVPLAN_POOL: ContentVariant[] = [
  { id: 'dv.1', text: `We've got {name} {where} and nobody is steering his work. He's worth the time. I'd put his practice on {area}.` },
  { id: 'dv.2', text: `{name} is {where} without a plan. I'd point his practice at {area} and see where it takes him.` },
  { id: 'dv.3', text: `Nobody's working on {name} specifically. I want his practice on {area}.` },
  { id: 'dv.4', text: `{name} has upside and no plan. Give me {area} with him and I'll show you something by spring.` },
]
