/**
 * What gets said when the scouts argue (scoutRoom.ts): the third voice on a
 * thin file, why a pro scout wants one man watched before another, what a scout
 * admits when he is pushed, and how a call reads when the draft or two weeks of
 * viewings have settled it. The case for or against a kid himself comes from
 * the scout's own eye and the sheet (meetingTakes.scoutPitches).
 *
 * Same bar as staffRoomLines.ts: one reason a line, true to the facts handed
 * in, five siblings at equal specificity. Never a rating, never a percentage.
 */
import type { ContentVariant } from '@engine/story/contentEngine'

type Cond = Record<string, string | number | boolean>
const pool = (id: string, groups: Array<[Cond, string[]]>): ContentVariant[] =>
  groups.flatMap(([conditions, lines], g) => lines.map((text, i) => ({ id: `${id}.${g}.${i}`, conditions, text })))

/** The head scout opens. ctx.n one|two, ctx.on kids|pros. */
export const SC_OPEN_POOL = pool('sc.open', [
  [{ n: 'one', on: 'kids' }, [
    `One kid. Two of my guys saw him, and you'd think they saw different players.`,
    `I need you for one thing. We can't agree on a kid, and I've stopped trying.`,
    `Sit anywhere. We've been on the same name since breakfast.`,
    `One name today. It got loud in the car, so I said we'd bring it to you.`,
    `Just one. If I could settle it myself, you'd never have heard about it.`,
  ]],
  [{ n: 'two', on: 'kids' }, [
    `Two things on the board. My guys don't agree on either.`,
    `Two for you. The first one nearly ended a friendship.`,
    `We've got the board up. Two names on it nobody can agree on.`,
    `Couple of things I can't settle in this room. That's why you're here.`,
    `Two today. Read the reports later. Listen to these guys first.`,
  ]],
  [{ n: 'one', on: 'pros' }, [
    `Pro side today. We've got a free week and two names.`,
    `One thing. The boys have a week to spend, and they want to spend it on different guys.`,
    `No kids today. Two pros, and we only get a proper look at one.`,
    `This is about who we go and watch. We don't agree, obviously.`,
    `We've got a week before I need everybody back. Two guys worth it.`,
  ]],
])

/** Somebody else on a kid only one man has seen. Slots {last} {only}; ctx.why eyes|book|ours. */
export const SC_LOOK_POOL = pool('sc.look', [
  [{ why: 'eyes' }, [
    `We're running on one man's notes with {last}. That bothers me.`,
    `Has anybody but {only} been to see {last}? No. So let's go.`,
    `If {only}'s right about {last}, I want a second name on the report.`,
    `One set of eyes on {last}. I don't put a kid that high on one set of eyes.`,
    `I trust {only}. I'd still like somebody to check his homework on {last}.`,
  ]],
  [{ why: 'book' }, [
    `The lists have {last} {book}. Either we know something or we don't. Find out.`,
    `Everybody else has {last} {book}. We've got him {ours}. Somebody should make sure.`,
    `{last} is {ours} for us and {book} for the rest of the world. I'd check that one first.`,
    `Look at the gap on {last}. {Ours} here, {book} out there. That's the trip I'd make.`,
    `{Book} on the lists, {ours} on ours. If we're wrong on {last}, I want to know now.`,
  ]],
])

/* ────────────────────────── a week on one pro ────────────────────────── */

/** Slots: {last}, and what the reason needs. */
export const SC_PRO_BLANK_POOL = pool('sc.blank', [[{}, [
  `We've got half a page on {last}. Half a page.`,
  `Ask me what {last} does without the puck. I can't tell you. That's the problem.`,
  `Somebody calls about {last} tomorrow, we're guessing.`,
  `{last} is a blank on our sheet. I don't like blanks.`,
  `All I know about {last} is what's on the back of his card.`,
]]])
export const SC_PRO_POINTS_POOL = pool('sc.pts', [[{}, [
  `{last}'s got {n} points in {g} games. I want to know how.`,
  `{N} points in {g}. Is {last} driving that or riding along? I'd like to find out.`,
  `{last} keeps showing up on the scoresheet. {N} points, {g} games.`,
  `Look at {last}'s line. {N} in {g}. That's worth a week of anybody's time.`,
  `{N} points in {g} games, and I couldn't tell you what {last} is like to play against.`,
]]])
export const SC_PRO_MIN_POOL = pool('sc.min', [[{}, [
  `{last}'s coach plays him {n} minutes a night. Coaches know.`,
  `{N} minutes a night for {last}. I'd like to see what he does with them.`,
  `They lean on {last}. {N} minutes a night. I want to know if he holds up.`,
  `You don't get {n} minutes by accident. Let me go and watch {last}.`,
  `{last} plays {n} minutes a night over there. He'd play for us.`,
]]])
export const SC_PRO_NEED_POOL = pool('sc.need', [[{}, [
  `We're short {group}. {last} is one. It isn't complicated.`,
  `Where are we thin? {Group}. So watch {last}.`,
  `If I get a call to make, it's about {group}. I need to know about {last}.`,
  `I can't go shopping for {group} off a stat sheet. Put somebody on {last}.`,
  `{Group}. That's the hole. {last} fills it, if he's any good.`,
]]])
export const SC_PRO_UFA_POOL = pool('sc.ufa', [[{}, [
  `{last}'s deal is up this summer. I want the book done before anybody's agent calls.`,
  `{last} can walk in July. Do the work now, while everybody else is busy.`,
  `He's a free agent in July, {last}. That's when I'll get asked, so tell me now.`,
  `No contract past this year for {last}. That's a guy you can really get.`,
  `In July I get about an hour to decide on {last}. I'd like to have read something.`,
]]])
export const SC_PRO_SELL_POOL = pool('sc.sell', [[{}, [
  `{club} are out of it. They'll listen on {last}.`,
  `Look at {club} in the standings. {last} can be had.`,
  `{club} are going to move people. I'd like to know if {last} is one we want.`,
  `If {club} call me about {last}, I want an answer ready.`,
  `They're finished over there. {last} will be on somebody's list by the deadline. Ours?`,
]]])
export const SC_PRO_OLD_POOL = pool('sc.old', [[{}, [
  `{other}'s {age}. I don't need a week to know how that goes.`,
  `You want to spend the week on a {age}-year-old? Give me {last}.`,
  `{other} is {age}. {last} still has hockey in front of him.`,
  `At {age}, {other} is what he is. We'd learn something about {last}.`,
  `I'm not sending anybody to watch a guy who's {age}. {last}.`,
]]])
export const SC_PRO_PAID_POOL = pool('sc.paid', [[{}, [
  `{other} makes {money}. We can't fit him, so why watch him?`,
  `Nice player, {other}. {Money}. I can't fit that in.`,
  `{Money} for {other}. That's a week spent on a guy we can't pay.`,
  `Have you seen what {other} makes? {Money}. {last} we could fit.`,
  `I'd love {other}. I'd also love {money} of cap space.`,
]]])

/* ────────────────────────── when the GM leans on him ────────────────────────── */

/** What he pays for, said out loud. ctx.lens. */
export const SC_PRESS_EYE_POOL = pool('sc.eye', [
  [{ lens: 'skating' }, [`I like guys who can skate. You know that about me.`, `It's the feet with me. It's always the feet.`, `If he couldn't skate, I'd have gone home after the first period.`, `Take a bit off for me being me. I fall for skaters.`, `Slow kids don't get faster. That's all I really know.`]],
  [{ lens: 'compete' }, [`I like a kid who's angry. Always have.`, `Give me the one who wants it. I know how that sounds.`, `I watch what he does after he loses the puck. That's my whole job.`, `I'm soft on kids who work. You can knock a bit off for that.`, `I'd take a worker over a talent. I've been wrong doing it, too.`]],
  [{ lens: 'sense' }, [`I look for kids who think. The rest I worry about later.`, `Smart ones find a way. That's what I always go back to.`, `I go for the brain. I've missed some athletes because of it.`, `Hockey sense. If that's a bias, it's mine.`, `I sit up high and watch where he goes without the puck. That's it.`]],
  [{ lens: 'size' }, [`I like them big. I grew up watching big hockey.`, `You can't teach six-three. I say it every year.`, `Small kids have to prove it to me twice. That's how I am.`, `I lean to the bigger body. Factor that in.`, `Playoffs are heavy. I always come back to that.`]],
  [{ lens: 'skill' }, [`I'm a sucker for hands. There, I said it.`, `If he can make a play, I forgive a lot. Maybe too much.`, `I pay for skill. Somebody else can worry about the rest.`, `Everybody can be taught to backcheck. Nobody can be taught that.`, `I like the ones who get you out of your seat. Guilty.`]],
])
/** He has nothing more. ctx.reg. */
export const SC_PRESS_DONE_POOL = pool('sc.done', [
  [{ reg: 'blunt' }, [`I told you what I saw. Go see him yourself.`, `That's it. I'm not writing you a poem.`, `What else? I was there. You weren't.`, `No. That's my report.`, `You've got my number on him. Use it or don't.`]],
  [{ reg: 'dry' }, [`Everything else I have is a guess, and I don't bring guesses.`, `I could show you my notes. They say the same thing, slower.`, `No. I'd be padding it.`, `That's the report. The rest is parking receipts.`, `Nobody knows, with kids. I just told you which way I lean.`]],
  [{ reg: 'warm' }, [`That's it. It's a feeling as much as anything.`, `I just think we'd regret it.`, `Nothing more. I drove a long way to be this sure.`, `I've got nothing else, honest. I believe it, though.`, `If you go the other way, I'll still buy the coffee.`]],
  [{ reg: 'plain' }, [`No. That's what I've got.`, `That's all of it.`, `Nothing else that would change your mind.`, `It's in the report. That's the short version.`, `I've seen what I've seen.`]],
])

/** The GM sends somebody else instead of picking a side. ctx.reg, said by the man who was high on him. */
export const SC_THIRD_POOL = pool('sc.third', [
  [{ reg: 'blunt' }, [`He'll come back and tell you what I told you.`, `Another guy. Now it's a committee.`, `Send him. I'll wait.`, `So my word's not enough.`, `Then maybe we can stop talking about it.`]],
  [{ reg: 'dry' }, [`Reasonable. Annoying, but reasonable.`, `Another opinion. We were running low.`, `I'd do the same, if I didn't know I was right.`, `Tell him to bring a warm coat. That rink is a fridge.`, `Two weeks. I've waited longer for less.`]],
  [{ reg: 'warm' }, [`Let him see for himself. I'd like that.`, `The more the better, on this one.`, `I'm okay with that. He'll like him, you watch.`, `I'd want to be certain too.`, `I'll tell him where to sit.`]],
  [{ reg: 'plain' }, [`That's fair.`, `Works for me.`, `Two more weeks, then.`, `Let's see what he says.`, `I'll give him my notes before he goes.`]],
])
/** The GM leaves it where the average has it. ctx.reg. */
export const SC_LEAVE_POOL = pool('sc.leave', [
  [{ reg: 'blunt' }, [`So nobody wins. I hate that.`, `Down the middle. You'll be half wrong whoever's right.`, `We argued for an hour to stay where we were.`, `That's not an answer, but it's your room.`, `The average of two opinions isn't an opinion.`]],
  [{ reg: 'dry' }, [`Splitting it. Very diplomatic.`, `Then the spreadsheet decides. It usually does.`, `I can live with the average. I just don't believe in it.`, `We'll be a bit wrong either way. That's tidy.`, `You've left the door open. I'll keep knocking.`]],
  [{ reg: 'warm' }, [`That's all right. We both got heard.`, `I can live with that. He's still on the list.`, `Fair enough, we'll keep talking about him.`, `You heard us both. That's all I wanted.`, `No hard feelings. We'll see where he goes.`]],
  [{ reg: 'plain' }, [`He stays put, then.`, `We leave him where he is. I can work with that.`, `No change. I'll note it.`, `That's where the reports average out.`, `Then we wait and see who calls his name.`]],
])
/** The week is cut in half. ctx.reg. */
export const SC_BOTH_POOL = pool('sc.both', [
  [{ reg: 'blunt' }, [`Half a look at two guys. It's your week.`, `So we'll know a bit about both and not enough about either.`, `I'll take mine and he can have his.`, `Split it, then. Don't ask me to swear to it after.`, `So it's half a job each.`]],
  [{ reg: 'dry' }, [`A compromise. Everybody goes home a little unhappy.`, `Two short reports. I'll use a bigger font.`, `That works. It'll be thin, and I'll write that at the top.`, `We'll see less of more.`, `I'll pack for three days.`]],
  [{ reg: 'warm' }, [`Everybody gets his guy.`, `I like it. We'll make it work.`, `That's fair on everybody.`, `We'll cover a lot of ground.`, `Happy with that. I'll bring you what I can.`]],
  [{ reg: 'plain' }, [`One each, then.`, `It works. You'll get shorter reports, though.`, `We'll split up and compare after.`, `I'll go this week.`, `You'll get a page on each.`]],
])

/* ────────────────────────── settled ────────────────────────── */

/**
 * The facts of how it came out.
 * k split: {last} {hi} {lo} {hr} {lr} {at} ("14th overall") {club}; ctx.drafted, ctx.did hi|lo|third
 * k look: {last} {who} {was} {now}; ctx.moved up|down|same
 * k pro: {last} {who} {wasRole} {nowRole}; ctx.moved up|down|same, ctx.role changed|same
 */
export const SC_LATER_POOL = pool('sc.later', [
  [{ k: 'split', drafted: true, did: 'hi' }, [
    `{last} went {at}. {hi} had him {hr} and you went with him. {lo} had him {lr}.`,
    `{club} took {last}, {at}. You had moved him up on {hi}'s word ({hr}). {lo} said {lr}.`,
    `It took until {at} for somebody to call {last}'s name. You sided with {hi}, who said {hr}. {lo} said {lr}.`,
  ]],
  [{ k: 'split', drafted: true, did: 'lo' }, [
    `{last} went {at}. {lo} had him {lr} and you went with him. {hi} had him {hr}.`,
    `{club} took {last}, {at}. You had moved him down on {lo}'s word ({lr}). {hi} said {hr}.`,
    `{last}'s name was called {at}. You sided with {lo}, who said {lr}. {hi} said {hr}.`,
  ]],
  [{ k: 'split', drafted: true, did: 'third' }, [
    `{last} went {at}. {hi} had him {hr}, {lo} had him {lr}, and you took neither man's word for it.`,
    `{club} took {last}, {at}. {hi} said {hr}. {lo} said {lr}. You sent somebody else to look.`,
    `{last}'s name was called {at}. That's against {hr} from {hi} and {lr} from {lo}.`,
  ]],
  [{ k: 'split', drafted: false }, [
    `Nobody drafted {last}. {hi} had him {hr}, {lo} had him {lr}.`,
    `{last} sat through the whole draft and nobody called his name. {hi} had said {hr}, {lo} {lr}.`,
    `Every club in the league passed on {last}. {hi} had him {hr}. {lo} had him {lr}.`,
  ]],
  [{ k: 'look', moved: 'up' }, [
    `{who} is back from two weeks on {last}. He was {was} on our board. He's {now}.`,
    `Two weeks on {last}, and he's gone from {was} to {now} on our board. {who} did the driving.`,
    `{last} was {was} for us. {who} went, and now he's {now}.`,
  ]],
  [{ k: 'look', moved: 'down' }, [
    `{who} is back from two weeks on {last}. He was {was} on our board. He's {now}.`,
    `Two weeks on {last}, and he's dropped from {was} to {now} on our board. {who} did the driving.`,
    `{last} was {was} for us. {who} went, and now he's {now}.`,
  ]],
  [{ k: 'look', moved: 'same' }, [
    `{who} is back from two weeks on {last}. He's {now} on our board, about where he was.`,
    `Two weeks on {last} didn't move him. {Was} before {who} went, {now} after.`,
    `{who} watched {last} for two weeks and came back where we started. He's {now} for us.`,
  ]],
  [{ k: 'pro', role: 'changed' }, [
    `The week on {last} is done. We had him down as {wasRole}. Now it's {nowRole}.`,
    `{who} is back. {last} was {wasRole} on our sheet. Cross that out and write {nowRole}.`,
    `A week with {last} changed the page. It said {wasRole}. It says {nowRole} now.`,
  ]],
  [{ k: 'pro', role: 'more' }, [
    `Still {nowRole}, {last}, but a better one than we had written down.`,
    `{who} liked {last} more in the building than on paper. {NowRole}, and a good one.`,
    `The week was kind to {last}. Same word on the file, {nowRole}, with more behind it.`,
    `We had {last} as {nowRole}. After a week we have him as a better one.`,
  ]],
  [{ k: 'pro', role: 'less' }, [
    `Still {nowRole}, {last}, but less of one than we thought.`,
    `{who} came back cooler on {last}. {NowRole}, just about.`,
    `The more we saw of {last}, the less we liked. The file still says {nowRole}. Barely.`,
    `We had {last} as {nowRole}. We still do, with a question mark now.`,
  ]],
  [{ k: 'pro', role: 'same' }, [
    `The week on {last} is done. We had him down as {nowRole}, and that's what he looked like.`,
    `{who} is back. {last} is {nowRole}. That's what we thought, and now somebody has seen it.`,
    `A week with {last}, and the page still says {nowRole}. Now it says it with a name under it.`,
  ]],
])

/** The man who had it right. ctx.k, ctx.backed (the GM went with him). Slots {last} {to}. */
export const SC_RIGHT_POOL = pool('sc.right', [
  [{ backed: true }, [
    `Told you about {last}. Put it in my file.`,
    `{last}. I'd like that one framed.`,
    `See? Sometimes I do know something. {last}.`,
    `You listened on {last}. Keep doing that.`,
    `Good call on {last}. Yours and mine.`,
  ]],
  [{ backed: false }, [
    `I did say. {last}. I'm not saying it twice.`,
    `About {last}. I'll let you finish that sentence.`,
    `Next time I talk about a kid like {last}, I'll talk louder.`,
    `I'm not going to say anything about {last}. I'm just going to stand here.`,
    `{last}. It's all right. You'll listen to me on the next one.`,
  ]],
])
/** The man who had it wrong. Slots {last} {to}. */
export const SC_WRONG_POOL = pool('sc.wrong', [[{}, [
  `I had {last} wrong. It happens.`,
  `You had {last}, {to}. Don't make it a thing.`,
  `I'd write the same report on {last} again, but I was wrong.`,
  `I missed on {last}. I'll go back and read my own notes.`,
  `Give {to} that one. I saw a different kid.`,
]]])

/** Every pool here, for the tests and the prose audit. */
export const SCOUT_ROOM_POOLS: Record<string, ContentVariant[]> = {
  SC_OPEN_POOL, SC_LOOK_POOL, SC_PRO_BLANK_POOL, SC_PRO_POINTS_POOL, SC_PRO_MIN_POOL, SC_PRO_NEED_POOL, SC_PRO_UFA_POOL, SC_PRO_SELL_POOL, SC_PRO_OLD_POOL, SC_PRO_PAID_POOL,
  SC_PRESS_EYE_POOL, SC_PRESS_DONE_POOL, SC_THIRD_POOL, SC_LEAVE_POOL, SC_BOTH_POOL, SC_LATER_POOL, SC_RIGHT_POOL, SC_WRONG_POOL,
}
