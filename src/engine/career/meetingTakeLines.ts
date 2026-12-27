/**
 * What the staff say to EACH OTHER in a meeting — the variant pools behind the
 * take model (meetingTakes.ts, docs/MEETINGS-VOICES.md).
 *
 * Owner's bar (2026-12-21): "they need to speak like actual humans". So every
 * line here is one reason, said once, in a voice: short, uneven, sometimes
 * unfinished, first names, no stat dumps, never the UI read aloud. A pool is
 * keyed on the fact that makes it true (a read on a trait, a stat sign, a
 * waiver status); siblings sit at equal specificity so no single line takes
 * over a whole population, and the picker's no-repeat ledger rotates them.
 *
 * Slots: {kid}/{name}/{vet} are surnames; {to} is the first name of the man
 * being answered; numbers arrive already spoken ("seven", "34").
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import type { EyeLens } from './scoutEye'

const v = (id: string, conditions: Record<string, string | number | boolean>, text: string): ContentVariant => ({ id, conditions, text })

/* ────────────────────────── the eye (scouts) ────────────────────────── */

/** Skater lines for one trait: love+ (the kid has what this scout pays for)
 *  and doubt+ (the kid's strength is the thing this scout does not buy). */
const EYE_LENS_LINES: Record<EyeLens, { love: string[]; doubt: string[] }> = {
  skating: {
    love: [
      `{kid} can fly. You can't teach that.`,
      `Watch his first three strides. He's gone.`,
      `He beats guys wide with the puck on his stick. I'll take that all day.`,
      `The kid skates. Everything else, we coach.`,
      `He's on the puck before the other guy has turned around.`,
      `Feet. {kid} has feet.`,
    ],
    doubt: [
      `Everybody's in love with how {kid} skates. Fast to where, though?`,
      `Fast. Fine. I've seen a hundred fast kids.`,
      `He skates. That's the pitch? He skates?`,
      `{kid}'s quick. I want to know what he does when he gets there.`,
      `Speed gets you noticed in junior. It doesn't keep you in the league.`,
    ],
  },
  compete: {
    love: [
      `{kid} goes to the hard areas. Every shift.`,
      `He hates losing a puck battle. You can see it from the press box.`,
      `Nobody outworks him. Nobody.`,
      `{kid} plays like the puck owes him money.`,
      `He gets knocked down and he's first to the next puck. That's {kid}.`,
    ],
    doubt: [
      `Sure, he works. Everybody works at that age.`,
      `Hustle's nice. I can't put hustle on the power play.`,
      `{kid} tries hard. I need more than trying hard.`,
      `Lots of guys finish checks. Can he make a play?`,
      `Grit is what you say when there isn't much else.`,
    ],
  },
  sense: {
    love: [
      `{kid}'s always in the right spot. Always.`,
      `He sees it before it happens. You don't teach that either.`,
      `Smartest kid I saw all year.`,
      `{kid} makes the play a second before you see it.`,
      `He never panics with it.`,
    ],
    doubt: [
      `Smart, sure. Smart and slow is still slow.`,
      `Everybody says he reads the game. I want to see him do something with it.`,
      `{kid} thinks the game fine. I don't draft thinkers.`,
      `Hockey sense. That's what people say when they can't name a tool.`,
      `He's smart. So's my accountant.`,
    ],
  },
  size: {
    love: [
      `{kid} is a man already. Look at him next to the other kids.`,
      `Big body, and he uses it. The corners are his.`,
      `You can't get him off the puck.`,
      `He wins the wall. That's what he does.`,
      `Size you can't coach. He's got it.`,
    ],
    doubt: [
      `He's big. That's it. That's the whole report.`,
      `Everybody loves the size. Big kids stall out at twenty all the time.`,
      `Big kids are easy to fall for.`,
      `Size is nice. Can he skate with it?`,
      `Take away the frame and what's left?`,
    ],
  },
  skill: {
    love: [
      `{kid}'s got hands. Real ones.`,
      `He does things with the puck I've only seen on video.`,
      `{kid} makes guys miss in a phone booth.`,
      `The puck just sticks to him.`,
      `Best hands I saw this year.`,
    ],
    doubt: [
      `Pretty hands. Junior goalies make a lot of kids look like that.`,
      `{kid} does tricks. I want to know if he goes to the net.`,
      `Highlight kid. I don't draft highlights.`,
      `The hands are real. I'm not sure the rest is.`,
      `Everybody's watching the dangles. Watch him without the puck.`,
    ],
  },
}

/** Generic eye lines (the trait arrives as {tool}/{gtool}): the knocks, and every goalie read. */
const EYE_GENERIC: Record<'love-' | 'doubt-', string[]> = {
  'love-': [
    `I can't get past the {tool}.`,
    `{kid}'s {tool} isn't there. That's the first thing I look at.`,
    `The {tool} worries me. It's the part you can't hide.`,
    `For me it's the {tool}. Not good enough yet.`,
    `I keep waiting on the {tool}. Haven't seen it.`,
  ],
  'doubt-': [
    `People knock his {tool}. I don't care about that.`,
    `So his {tool} isn't great. Nobody's perfect.`,
    `The {tool} is the knock on him. It's the one I care least about.`,
    `Fine, the {tool} needs work. The rest of him doesn't.`,
    `I'll live with the {tool}.`,
  ],
}
const EYE_GOALIE: Record<'love+' | 'love-' | 'doubt+' | 'doubt-', string[]> = {
  'love+': [
    `Look at {gtool}. That's a pro goalie already.`,
    `I keep coming back to {gtool}.`,
    `With a goalie I look at one thing first. With {kid}, it's {gtool}, and it's good.`,
    `Goalies are voodoo. But {gtool}? That's real.`,
    `It's {gtool}. That's why.`,
  ],
  'love-': [
    `I can't get past {gtool}.`,
    `It's {gtool} for me. Not there yet.`,
    `A goalie lives on {gtool}. Not good enough yet.`,
    `I keep waiting on {gtool}.`,
    `{gtool} worries me. You can't hide that in net.`,
  ],
  'doubt+': [
    `Everybody's selling {gtool}. That's not how you stop pucks.`,
    `{gtool} gets him noticed. I need more than that in a goalie.`,
    `Goalies are voodoo. Don't draft one on {gtool}.`,
    `I don't buy goalies on {gtool}.`,
    `Fine, {gtool}. What happens on the second shot?`,
  ],
  'doubt-': [
    `People knock {gtool}. I don't care.`,
    `So {gtool} isn't great. He stops the puck.`,
    `{gtool} is the knock. It's the one I care least about.`,
    `I'll live with {gtool}.`,
    `Fine, {gtool} needs work. The rest of him doesn't.`,
  ],
}

function eyePool(): ContentVariant[] {
  const out: ContentVariant[] = []
  const lenses = Object.keys(EYE_LENS_LINES) as EyeLens[]
  for (const lens of lenses) {
    EYE_LENS_LINES[lens].love.forEach((t, i) => out.push(v(`tk.eye.${lens}.l${i}`, { read: 'love+', g: false, lens }, t)))
    EYE_LENS_LINES[lens].doubt.forEach((t, i) => out.push(v(`tk.eye.${lens}.d${i}`, { read: 'doubt+', g: false, lens }, t)))
    // The knocks are generic, cloned onto every trait so siblings stay equally specific.
    for (const read of ['love-', 'doubt-'] as const) {
      EYE_GENERIC[read].forEach((t, i) => out.push(v(`tk.eye.${read === 'love-' ? 'lm' : 'dm'}${i}.${lens}`, { read, g: false, lens }, t)))
    }
    for (const read of ['love+', 'love-', 'doubt+', 'doubt-'] as const) {
      EYE_GOALIE[read].forEach((t, i) => out.push(v(`tk.eye.g.${read.replace('+', 'p').replace('-', 'm')}${i}.${lens}`, { read, g: true, lens }, t)))
    }
  }
  return out
}
export const EYE_POOL: ContentVariant[] = eyePool()

/** A scout who watched the same kid and came away with nothing: his eye has no strong read
 *  (scoutEyeVoice 'flat'), said only in answer to a man who loves the kid. Slots: {kid}, {to}. */
export const UNSOLD_POOL: ContentVariant[] = [
  v('tk.un.1', { stance: 'against' }, `I saw him. I didn't see that.`),
  v('tk.un.2', { stance: 'against' }, `I had {kid} too. Nothing jumped out.`),
  v('tk.un.3', { stance: 'against' }, `Same games, {to}. I came away with nothing to write down.`),
  v('tk.un.4', { stance: 'against' }, `Didn't do it for me. Sorry.`),
  v('tk.un.5', { stance: 'against' }, `I watched him. Nice player. That's all I've got.`),
  v('tk.un.6', { stance: 'against' }, `I keep waiting for the thing you saw. Never saw it.`),
]

/* ────────────────────────── production (scouts, analytics) ────────────────────────── */

export const GOALS_POOL: ContentVariant[] = [
  v('tk.gl.f1', { stance: 'for' }, `{kid} scored {goals}. Somebody explain that to me.`),
  v('tk.gl.f2', { stance: 'for' }, `Forget the rest. {goals} goals.`),
  v('tk.gl.f3', { stance: 'for' }, `The kid scores. {goals} this year.`),
  v('tk.gl.f4', { stance: 'for' }, `{goals} goals. Kids who score like that usually keep scoring.`),
  v('tk.gl.f5', { stance: 'for' }, `He had {goals} goals. I don't know what else he's supposed to do.`),
  v('tk.gl.f6', { stance: 'for' }, `You want the one number? {goals}. Goals.`),
  v('tk.gl.a1', { stance: 'against' }, `Goals in junior. I've seen a lot of junior goals.`),
  v('tk.gl.a2', { stance: 'against' }, `Sure, {goals} goals. Draft-year numbers lie more than anything in this room.`),
  v('tk.gl.a3', { stance: 'against' }, `I don't care what he scored. Watch him without the puck.`),
  v('tk.gl.a4', { stance: 'against' }, `Numbers in that league don't travel.`),
  v('tk.gl.a5', { stance: 'against' }, `{goals} goals, and I still want to see him against men.`),
]

export const COMBINE_POOL: ContentVariant[] = [
  v('tk.cb.f1', { stance: 'for' }, `Did you see his {test}? {Top} in the whole class.`),
  v('tk.cb.f2', { stance: 'for' }, `The combine didn't lie. He was {top} in the {test}.`),
  v('tk.cb.f3', { stance: 'for' }, `{Top} in the {test}. That's not nothing.`),
  v('tk.cb.f4', { stance: 'for' }, `He was {top} in the {test}. The body's ahead of the kids his age.`),
  v('tk.cb.f5', { stance: 'for' }, `People forget the {test}. He was {top}.`),
  v('tk.cb.a1', { stance: 'against' }, `He tested badly. Everybody in the league saw it.`),
  v('tk.cb.a2', { stance: 'against' }, `The combine was rough for him. I'd want to know why.`),
  v('tk.cb.a3', { stance: 'against' }, `He slid after the combine. On everybody's list, not just ours.`),
  v('tk.cb.a4', { stance: 'against' }, `Bad week in testing. It's one week, but it was bad.`),
  v('tk.cb.a5', { stance: 'against' }, `I watched the testing. He didn't look ready.`),
]

export const INTERVIEW_POOL: ContentVariant[] = [
  v('tk.iv.f1', { read: 'impressive' }, `Great kid in the room. Straight answers.`),
  v('tk.iv.f2', { read: 'impressive' }, `I'd go to war with that kid. You heard him in the interview.`),
  v('tk.iv.f3', { read: 'impressive' }, `That interview? I'd want him in our room tomorrow.`),
  v('tk.iv.f4', { read: 'impressive' }, `Sat in on his interview. Good kid. Really good kid.`),
  v('tk.iv.f5', { read: 'impressive' }, `Whatever he becomes, he's a pro. You could tell in the room.`),
  v('tk.iv.a1', { read: 'concerning' }, `I didn't like the interview. At all.`),
  v('tk.iv.a2', { read: 'concerning' }, `{kid} talked himself off my list in that interview.`),
  v('tk.iv.a3', { read: 'concerning' }, `Something's off with that kid. Everybody who sat in felt it.`),
  v('tk.iv.a4', { read: 'concerning' }, `Ask anybody who was in the room. That interview was bad.`),
  v('tk.iv.a5', { read: 'concerning' }, `We all heard that interview. I don't want him in our room.`),
]

/* ────────────────────────── the lists (sleepers, patience) ────────────────────────── */

export const LISTS_POOL: ContentVariant[] = [
  v('tk.ls.f1', { stance: 'for' }, `Nobody's on {kid}. He'll be there at {pick}.`),
  v('tk.ls.f2', { stance: 'for' }, `The lists have him {pub}. They're wrong.`),
  v('tk.ls.f3', { stance: 'for' }, `Wait on him. {pick}, he's still there. Bet you a coffee.`),
  v('tk.ls.f4', { stance: 'for' }, `{kid}'s the one nobody's talking about. Good. Keep it that way.`),
  v('tk.ls.f5', { stance: 'for' }, `We don't have to reach. He'll be sitting there at {pick}.`),
  v('tk.ls.f6', { stance: 'for' }, `Everybody else has him {pub}. Let them.`),
  v('tk.ls.a1', { stance: 'against' }, `He's {pub} on the public lists. Why spend the pick on him now?`),
  v('tk.ls.a2', { stance: 'against' }, `He'll be there later. Take him later.`),
  v('tk.ls.a3', { stance: 'against' }, `Nobody else wants him at that spot. We don't have to either.`),
  v('tk.ls.a4', { stance: 'against' }, `The league has him {pub}. Don't pay sticker price for a guy nobody's shopping for.`),
  v('tk.ls.a5', { stance: 'against' }, `If he's that good, he's still good two rounds from now.`),
]

export const THIN_POOL: ContentVariant[] = [
  v('tk.th.y1', { you: true }, `You're the only one who's seen him, {to}.`),
  v('tk.th.y2', { you: true }, `One look. Yours. That's all we've got on him.`),
  v('tk.th.y3', { you: true }, `Nobody else in this room has seen him. Just you.`),
  v('tk.th.y4', { you: true }, `I'd want somebody else's eyes on him first. No offence.`),
  v('tk.th.y5', { you: true }, `You love him. Fine. Who else has seen him?`),
  v('tk.th.n1', { you: false }, `Only {only} has seen him.`),
  v('tk.th.n2', { you: false }, `{only}'s the only one who's been to see him. That's one read.`),
  v('tk.th.n3', { you: false }, `One guy's seen him, and it's {only}. Good scout. Still one guy.`),
  v('tk.th.n4', { you: false }, `We've got one set of eyes on {kid}. {only}'s.`),
  v('tk.th.n5', { you: false }, `Has anybody besides {only} actually seen this kid?`),
]

/** The home patch: a small minority of pitches, when his eye and the sheet have nothing stronger
 *  (scoutPitch). It is about the league he works, never the country he is filed under. Slots: {kid}, {league}. */
export const HOME_POOL: ContentVariant[] = [
  v('tk.hm.1', {}, `I've watched the {league} for years. He's not like the others in it.`),
  v('tk.hm.2', {}, `I've seen every good kid come through the {league}. He's one of them.`),
  v('tk.hm.3', {}, `I'm in those {league} rinks more than anybody in this room. {kid}'s the one I keep writing down.`),
  v('tk.hm.4', {}, `You see enough {league} hockey, you know who's different. He's different.`),
  v('tk.hm.5', {}, `I know what a good one looks like in the {league}. That's what he looks like.`),
]

/* ────────────────────────── what he actually saw (scoutPitch) ────────────────────────── */

/** Where he saw him: a scouting trip the save records (ScoutTrip.seen). A lead sentence in
 *  front of the trait he noticed there. Slots: {where} ("the World Juniors in January"), {Where}. */
export const WHERE_POOL: ContentVariant[] = [
  v('tk.wh.1', {}, `I had him at {where}.`),
  v('tk.wh.2', {}, `Saw him at {where}.`),
  v('tk.wh.3', {}, `{Where}. I was in the building.`),
  v('tk.wh.4', {}, `Watched him at {where}.`),
  v('tk.wh.5', {}, `I was at {where}.`),
]

/** This season against last (world sim totals vs careerHistory). ctx: stance (up = for).
 *  Slots: {last}, {Last} ("31 points in 60 games"), {now}, {Now}. */
export const TREND_POOL: ContentVariant[] = [
  v('tk.td.f1', { stance: 'for' }, `Last year he had {last}. This year, {now}. That's a kid going somewhere.`),
  v('tk.td.f2', { stance: 'for' }, `{Now} this year. {Last} the year before. Look at that line.`),
  v('tk.td.f3', { stance: 'for' }, `He's a different player from last year. {Last} then, {now} now.`),
  v('tk.td.f4', { stance: 'for' }, `Everybody's looking at the total. Look at the jump. {Last}, then {now}.`),
  v('tk.td.f5', { stance: 'for' }, `He took a step. {Last} last year, {now} this year.`),
  v('tk.td.a1', { stance: 'against' }, `He's gone backwards. {Last} last year, {now} this year.`),
  v('tk.td.a2', { stance: 'against' }, `Last year {last}. This year {now}. Which one's real?`),
  v('tk.td.a3', { stance: 'against' }, `{Now}. He had {last} the year before. That's not the direction you want.`),
  v('tk.td.a4', { stance: 'against' }, `The line's going the wrong way. {Last}, then {now}.`),
  v('tk.td.a5', { stance: 'against' }, `{Last} last year. {Now} now. Somebody tell me what happened.`),
]

/** How his own coach uses him (world sim ice time). ctx: what (minutes, pp, pk), stance.
 *  Slots: {mins}, {Mins} (a night, spoken), {team}, {age}. */
export const ROLE_POOL: ContentVariant[] = [
  v('tk.ro.mf1', { what: 'minutes', stance: 'for' }, `{team} plays him {mins} minutes a night.`),
  v('tk.ro.mf2', { what: 'minutes', stance: 'for' }, `{Mins} minutes a night. The coach there leans on him.`),
  v('tk.ro.mf3', { what: 'minutes', stance: 'for' }, `He's on the ice {mins} minutes a night. At {age}.`),
  v('tk.ro.mf4', { what: 'minutes', stance: 'for' }, `{Mins} minutes a night for {team}. They don't do that for kids who can't play.`),
  v('tk.ro.mf5', { what: 'minutes', stance: 'for' }, `Watch how much he plays. {Mins} minutes a night.`),
  v('tk.ro.ma1', { what: 'minutes', stance: 'against' }, `{Mins} minutes a night. His own coach doesn't trust him yet.`),
  v('tk.ro.ma2', { what: 'minutes', stance: 'against' }, `He doesn't play much. {Mins} minutes a night.`),
  v('tk.ro.ma3', { what: 'minutes', stance: 'against' }, `{team} has him out there {mins} minutes a night. That tells you something.`),
  v('tk.ro.ma4', { what: 'minutes', stance: 'against' }, `{Mins} minutes. The people who see him every day keep him on the bench.`),
  v('tk.ro.ma5', { what: 'minutes', stance: 'against' }, `If he's that good, why is he playing {mins} minutes a night?`),
  v('tk.ro.pf1', { what: 'pp', stance: 'for' }, `He runs the first power play for {team}.`),
  v('tk.ro.pf2', { what: 'pp', stance: 'for' }, `Their power play goes through him.`),
  v('tk.ro.pf3', { what: 'pp', stance: 'for' }, `First unit on the power play, every night, at {age}.`),
  v('tk.ro.pf4', { what: 'pp', stance: 'for' }, `{team} puts the power play in his hands.`),
  v('tk.ro.pf5', { what: 'pp', stance: 'for' }, `The puck finds him on the power play. That's not an accident.`),
  v('tk.ro.pa1', { what: 'pp', stance: 'against' }, `Take away the power play and what's left?`),
  v('tk.ro.pa2', { what: 'pp', stance: 'against' }, `A lot of his night is power play. Five-on-five, I don't know.`),
  v('tk.ro.pa3', { what: 'pp', stance: 'against' }, `Big power-play minutes. That's where the points come from.`),
  v('tk.ro.pa4', { what: 'pp', stance: 'against' }, `Ask yourself what he does at five-on-five.`),
  v('tk.ro.pa5', { what: 'pp', stance: 'against' }, `{team} gives him the power play. Anybody looks good with that.`),
  v('tk.ro.kf1', { what: 'pk', stance: 'for' }, `He kills penalties at {age}. Coaches don't trust kids with that.`),
  v('tk.ro.kf2', { what: 'pk', stance: 'for' }, `{team} sends him out on the kill.`),
  v('tk.ro.kf3', { what: 'pk', stance: 'for' }, `He kills penalties. You know what that says about his head.`),
  v('tk.ro.kf4', { what: 'pk', stance: 'for' }, `He's on their penalty kill. At {age}.`),
  v('tk.ro.kf5', { what: 'pk', stance: 'for' }, `He kills penalties for {team}. Nobody makes a kid do that for fun.`),
]

/** His team (world standings, team scoring). ctx: what (carry = he leads it, second = a teammate
 *  does), bad (bottom third of his league). Slots: {team}, {league}, {mate}. */
export const TEAM_POOL: ContentVariant[] = [
  v('tk.tm.cb1', { what: 'carry', bad: true }, `He's the whole offence on a bad team. Everybody knows it's him and he still scores.`),
  v('tk.tm.cb2', { what: 'carry', bad: true }, `{team} is bad. He leads them anyway.`),
  v('tk.tm.cb3', { what: 'carry', bad: true }, `Put him on a real team and see what happens. He's carrying {team}.`),
  v('tk.tm.cb4', { what: 'carry', bad: true }, `They're near the bottom of the {league}. He's the reason they win at all.`),
  v('tk.tm.cb5', { what: 'carry', bad: true }, `Every team they play knows who to check. He leads {team} anyway.`),
  v('tk.tm.cg1', { what: 'carry', bad: false }, `He leads {team} in scoring. Good team, too.`),
  v('tk.tm.cg2', { what: 'carry', bad: false }, `Best player on a good team.`),
  v('tk.tm.cg3', { what: 'carry', bad: false }, `{team}'s top scorer, and they win.`),
  v('tk.tm.cg4', { what: 'carry', bad: false }, `On a team that good the top guy usually gets carried. Not him.`),
  v('tk.tm.cg5', { what: 'carry', bad: false }, `He's the one {team} goes to.`),
  v('tk.tm.s1', { what: 'second' }, `He's not even the best player on his team. {mate} is.`),
  v('tk.tm.s2', { what: 'second' }, `Watch {team} and you come away talking about {mate}, not him.`),
  v('tk.tm.s3', { what: 'second' }, `{mate} drives that team. He's along for it.`),
  v('tk.tm.s4', { what: 'second' }, `Second on {team} behind {mate}. I keep coming back to that.`),
  v('tk.tm.s5', { what: 'second' }, `How much of that is {mate}?`),
]

/** A kid HE watched in an earlier class and how it went since (scoutHistory, draftYear, the
 *  pro line). Same position group only. ctx: went (good, bad). Slots: {other}, {line}, {Line}. */
export const COMP_POOL: ContentVariant[] = [
  v('tk.cp.g1', { went: 'good' }, `I had {other} at the same age. {Line} now.`),
  v('tk.cp.g2', { went: 'good' }, `Remember {other}? I watched him the same way. {Line}.`),
  v('tk.cp.g3', { went: 'good' }, `Last time I pounded the table it was {other}. {Line}.`),
  v('tk.cp.g4', { went: 'good' }, `I was right on {other}. {Line}. I'm telling you the same thing now.`),
  v('tk.cp.g5', { went: 'good' }, `{other} was mine. {Line}. Same feeling with this one.`),
  v('tk.cp.b1', { went: 'bad' }, `I fell for {other} too. {Line}. I'm not doing that twice.`),
  v('tk.cp.b2', { went: 'bad' }, `I watched {other} the same way. {Line}. I'm careful now.`),
  v('tk.cp.b3', { went: 'bad' }, `{other} looked like this to me. {Line}.`),
  v('tk.cp.b4', { went: 'bad' }, `I got burned on {other}. {Line}.`),
  v('tk.cp.b5', { went: 'bad' }, `Last kid I liked like this was {other}. {Line}.`),
]

/** His contacts: flavour only, on top of a read the save holds (our interview). Never a fact of
 *  its own. ctx: read. Slots: {kid}. */
export const CONTACT_POOL: ContentVariant[] = [
  v('tk.ct.i1', { read: 'impressive' }, `His billet family loves him. Billet families love everybody, but still.`),
  v('tk.ct.i2', { read: 'impressive' }, `I talked to his junior coach. He's a fan. For what that's worth.`),
  v('tk.ct.i3', { read: 'impressive' }, `People around that team like him. You hear things.`),
  v('tk.ct.i4', { read: 'impressive' }, `I know his trainer. Says he's first in the gym. Trainers say that, but I believe this one.`),
  v('tk.ct.i5', { read: 'impressive' }, `Sat with him, then called around. Nobody had a bad word.`),
  v('tk.ct.c1', { read: 'concerning' }, `I asked around about {kid}. I didn't love what I heard.`),
  v('tk.ct.c2', { read: 'concerning' }, `His coach was careful on the phone. Coaches aren't careful about kids they like.`),
  v('tk.ct.c3', { read: 'concerning' }, `Talked to a couple of people around that team. Nobody said much. That bugs me.`),
  v('tk.ct.c4', { read: 'concerning' }, `The interview was rehearsed. The people around him didn't help.`),
  v('tk.ct.c5', { read: 'concerning' }, `I made some calls on {kid}. Short calls.`),
]

export const NEED_POOL: ContentVariant[] = [
  v('tk.nd.f1', { stance: 'for' }, `We've got {count} {group} in the whole system. {Count}.`),
  v('tk.nd.f2', { stance: 'for' }, `Look at the pipeline. {Count} {group}.`),
  v('tk.nd.f3', { stance: 'for' }, `When it's close, I want the {one}.`),
  v('tk.nd.f4', { stance: 'for' }, `I'm not saying draft for need. But {count} {group}?`),
  v('tk.nd.f5', { stance: 'for' }, `We're thin at {one}. Everybody in this room knows it.`),
  v('tk.nd.a1', { stance: 'against' }, `Don't draft for need. The need changes before he's ready.`),
  v('tk.nd.a2', { stance: 'against' }, `Best player. Always. We'll trade for a {one} if we have to.`),
  v('tk.nd.a3', { stance: 'against' }, `Need is how you end up with the fourth-best kid.`),
  v('tk.nd.a4', { stance: 'against' }, `He's four years away. Who knows what we need in four years.`),
  v('tk.nd.a5', { stance: 'against' }, `Take the best one. Sort out positions later.`),
]

/* ────────────────────────── roster takes (coaches, AGM, analytics) ────────────────────────── */

export const FARM_POOL: ContentVariant[] = [
  v('tk.fm.f1', { stance: 'for' }, `{points} points in {games} games down there. What else does he have to do?`),
  v('tk.fm.f2', { stance: 'for' }, `He's done everything we asked on the farm. {points} in {games}.`),
  v('tk.fm.f3', { stance: 'for' }, `Bring him up. {points} in {games}, he's earned a look.`),
  v('tk.fm.f4', { stance: 'for' }, `{kid}'s outgrown that league. {points} points.`),
  v('tk.fm.f5', { stance: 'for' }, `How many more points does he need down there? He's got {points}.`),
  v('tk.fm.f6', { stance: 'for' }, `{kid}'s got {points} in {games}. He's ready, or close enough to find out.`),
  v('tk.fm.a1', { stance: 'against' }, `Points down there. I need him to defend up here.`),
  v('tk.fm.a2', { stance: 'against' }, `Farm points don't kill penalties.`),
  v('tk.fm.a3', { stance: 'against' }, `He comes up, he plays eight minutes. What does that do for him?`),
  v('tk.fm.a4', { stance: 'against' }, `I'm not taking out a guy I trust for a guy I don't know yet.`),
  v('tk.fm.a5', { stance: 'against' }, `Let him dominate down there another month. It won't hurt him.`),
  v('tk.fm.a6', { stance: 'against' }, `Good for him. That's the farm. Who sits up here so he can play?`),
]

export const VET_POOL: ContentVariant[] = [
  v('tk.vt.pk1', { what: 'pk' }, `{vet} kills penalties for me. Who replaces that?`),
  v('tk.vt.pk2', { what: 'pk' }, `{vet} plays {value} minutes a night on the kill.`),
  v('tk.vt.pk3', { what: 'pk' }, `Who kills penalties if {vet} sits? Tell me who.`),
  v('tk.vt.pk4', { what: 'pk' }, `{vet}'s my penalty killer. I'm not sitting my penalty killer.`),
  v('tk.vt.pk5', { what: 'pk' }, `{Value} minutes a night shorthanded. That's {vet}.`),
  v('tk.vt.pk6', { what: 'pk' }, `We take a penalty in the last minute, I'm looking down the bench for {vet}.`),
  v('tk.vt.bk1', { what: 'blocks' }, `{vet}'s blocked {value} shots for us. He'll block the next one too.`),
  v('tk.vt.bk2', { what: 'blocks' }, `{Value} blocked shots. You know what you get with {vet}.`),
  v('tk.vt.bk3', { what: 'blocks' }, `{vet} goes down in front of pucks. {Value} of them this year.`),
  v('tk.vt.bk4', { what: 'blocks' }, `I know what {vet} gives me. {Value} blocks, no nonsense.`),
  v('tk.vt.bk5', { what: 'blocks' }, `He blocks shots, {vet}. {Value} of them.`),
  v('tk.vt.bk6', { what: 'blocks' }, `Ask the goalie about {vet}. {Value} shots he never had to stop.`),
  v('tk.vt.ht1', { what: 'hits' }, `{vet}'s got {value} hits. Teams know when he's out there.`),
  v('tk.vt.ht2', { what: 'hits' }, `{Value} hits. Somebody has to finish checks on that line.`),
  v('tk.vt.ht3', { what: 'hits' }, `{vet} plays heavy. {Value} hits heavy.`),
  v('tk.vt.ht4', { what: 'hits' }, `You take {vet} out, who's hitting? He's got {value}.`),
  v('tk.vt.ht5', { what: 'hits' }, `I like what {vet} brings. {Value} hits says the same.`),
  v('tk.vt.ht6', { what: 'hits' }, `{vet} finishes every check. He's at {value}.`),
]

export const YOUTH_POOL: ContentVariant[] = [
  v('tk.yt.f1', { stance: 'for' }, `{kid}'s {age}. He learns more in ten games up here than in forty down there.`),
  v('tk.yt.f2', { stance: 'for' }, `He's {age}. At some point you have to find out.`),
  v('tk.yt.f3', { stance: 'for' }, `If he's not ready at {age}, when is he?`),
  v('tk.yt.f4', { stance: 'for' }, `Let him struggle up here a bit. That's how they learn.`),
  v('tk.yt.f5', { stance: 'for' }, `He's {age}. The longer he waits, the more it costs him.`),
  v('tk.yt.f6', { stance: 'for' }, `{kid} is {age} and he's ours. I'd like to see him try it.`),
  v('tk.yt.a1', { stance: 'against' }, `He's {age}. There's no rush.`),
  v('tk.yt.a2', { stance: 'against' }, `He plays every night down there. Up here he sits.`),
  v('tk.yt.a3', { stance: 'against' }, `{age} is young. Let him be the man down there a bit longer.`),
  v('tk.yt.a4', { stance: 'against' }, `Rush him and we'll be talking about him in two years for the wrong reasons.`),
  v('tk.yt.a5', { stance: 'against' }, `I'd rather he's a month late than a year late.`),
  v('tk.yt.a6', { stance: 'against' }, `{kid} is {age}. He'll still be here next year.`),
]

export const ONICE_POOL: ContentVariant[] = [
  v('tk.oi.a1', { stance: 'against' }, `When {name}'s out there we're minus {pm}. That's not bad luck anymore.`),
  v('tk.oi.a2', { stance: 'against' }, `Minus {pm} in {games} games. I'm just reading the sheet.`),
  v('tk.oi.a3', { stance: 'against' }, `{name}'s on the ice, we give up goals. Minus {pm}.`),
  v('tk.oi.a4', { stance: 'against' }, `I don't care how he looks. Minus {pm}.`),
  v('tk.oi.a5', { stance: 'against' }, `The numbers on {name} are bad. Minus {pm} bad.`),
  v('tk.oi.f1', { stance: 'for' }, `Plus {pm}. We outscore people when {name}'s out there.`),
  v('tk.oi.f2', { stance: 'for' }, `{name}'s a plus {pm}. The eye test can say what it wants.`),
  v('tk.oi.f3', { stance: 'for' }, `Every time I check, {name}'s on the right side of it. Plus {pm}.`),
  v('tk.oi.f4', { stance: 'for' }, `Plus {pm} in {games}. That isn't luck.`),
  v('tk.oi.f5', { stance: 'for' }, `You want a number? Plus {pm}.`),
]

export const WAIVERS_POOL: ContentVariant[] = [
  v('tk.wv.e1', { exempt: true }, `He's waiver-exempt. We can send him back any time and nobody touches him.`),
  v('tk.wv.e2', { exempt: true }, `No waivers on {name}. It's a free look.`),
  v('tk.wv.e3', { exempt: true }, `It's free. He goes back down without waivers.`),
  v('tk.wv.e4', { exempt: true }, `Worst case he goes back down. No waivers, no risk.`),
  v('tk.wv.e5', { exempt: true }, `We lose nothing trying. He's exempt.`),
  v('tk.wv.n1', { exempt: false }, `Send {name} down and he has to clear waivers. Somebody might claim him.`),
  v('tk.wv.n2', { exempt: false }, `{name} needs waivers to go down. I don't love that.`),
  v('tk.wv.n3', { exempt: false }, `If {name} goes down, he goes through waivers. Think about that.`),
  v('tk.wv.n4', { exempt: false }, `We put {name} on waivers, we might not get him back.`),
  v('tk.wv.n5', { exempt: false }, `He's not exempt. That's a real cost.`),
]

export const FORM_POOL: ContentVariant[] = [
  v('tk.fo.a1', { stance: 'against' }, `{Points} points in {games} games. Something's off.`),
  v('tk.fo.a2', { stance: 'against' }, `{name} has {points} in {games}. I'm not going to pretend that's fine.`),
  v('tk.fo.a3', { stance: 'against' }, `{Points} in {games}. That's a long time.`),
  v('tk.fo.a4', { stance: 'against' }, `He's got {points} in {games}. Move him down, let him breathe.`),
  v('tk.fo.a5', { stance: 'against' }, `I like {name}. {Points} in {games} is still {points} in {games}.`),
  v('tk.fo.f1', { stance: 'for' }, `He's been here before. He comes out of it.`),
  v('tk.fo.f2', { stance: 'for' }, `You don't bury a guy like {name} over {games} games.`),
  v('tk.fo.f3', { stance: 'for' }, `{games} games. It's {games} games.`),
  v('tk.fo.f4', { stance: 'for' }, `Leave him. Move him and he'll squeeze the stick even harder.`),
  v('tk.fo.f5', { stance: 'for' }, `I'd ride it out. Players like {name} find it again.`),
]

/* ────────────────────────── history: the callback ────────────────────────── */

/** ctx: whose ('you' = the man being answered, 'me' = the speaker), right. Slots: {callee}, {stat}. */
export const CALLBACK_POOL: ContentVariant[] = [
  // you were wrong before
  v('tk.cbk.yw1', { whose: 'you', right: false }, `You said that about {callee} too. {stat}.`),
  v('tk.cbk.yw2', { whose: 'you', right: false }, `Like {callee}? {stat}.`),
  v('tk.cbk.yw3', { whose: 'you', right: false }, `That's what you said about {callee}.`),
  v('tk.cbk.yw4', { whose: 'you', right: false }, `Remember {callee}? {stat}.`),
  v('tk.cbk.yw5', { whose: 'you', right: false }, `Same speech you gave about {callee}.`),
  // you were right before
  v('tk.cbk.yr1', { whose: 'you', right: true }, `You were right about {callee}, I'll give you that.`),
  v('tk.cbk.yr2', { whose: 'you', right: true }, `Fine. You called {callee}.`),
  v('tk.cbk.yr3', { whose: 'you', right: true }, `Okay, you got {callee} right. Doesn't make you right here.`),
  v('tk.cbk.yr4', { whose: 'you', right: true }, `I know, I know. {callee}.`),
  v('tk.cbk.yr5', { whose: 'you', right: true }, `You had {callee}. I remember.`),
  // I was right before
  v('tk.cbk.mr1', { whose: 'me', right: true }, `I called {callee}. {stat}.`),
  v('tk.cbk.mr2', { whose: 'me', right: true }, `Who wanted {callee}? Me. {stat}.`),
  v('tk.cbk.mr3', { whose: 'me', right: true }, `Same as {callee}. I was right then too.`),
  v('tk.cbk.mr4', { whose: 'me', right: true }, `I said it about {callee}, and look.`),
  v('tk.cbk.mr5', { whose: 'me', right: true }, `Remember {callee}? {stat}. I'm not guessing.`),
  // I was wrong before
  v('tk.cbk.mw1', { whose: 'me', right: false }, `I know. I said it about {callee} too.`),
  v('tk.cbk.mw2', { whose: 'me', right: false }, `Yeah, I missed on {callee}. Not on this one.`),
  v('tk.cbk.mw3', { whose: 'me', right: false }, `I got {callee} wrong. I'm not wrong here.`),
  v('tk.cbk.mw4', { whose: 'me', right: false }, `Don't bring up {callee}. Different player.`),
  v('tk.cbk.mw5', { whose: 'me', right: false }, `{callee} was on me. This isn't that.`),
]

/* ────────────────────────── the voice around the reason ────────────────────────── */

/** Answering a man you disagree with. ctx: reg. Empty text = he just says it. */
export const REBUT_POOL: ContentVariant[] = [
  v('tk.rb.b1', { reg: 'blunt' }, `No.`),
  v('tk.rb.b2', { reg: 'blunt' }, `No, no.`),
  v('tk.rb.b3', { reg: 'blunt' }, `Come on, {to}.`),
  v('tk.rb.b4', { reg: 'blunt' }, `{to}. Stop.`),
  v('tk.rb.b5', { reg: 'blunt' }, `That's crazy.`),
  v('tk.rb.b6', { reg: 'blunt' }, ``),
  v('tk.rb.b7', { reg: 'blunt' }, `You're kidding.`),
  v('tk.rb.b8', { reg: 'blunt' }, `Not a chance, {to}.`),
  v('tk.rb.b9', { reg: 'blunt' }, `Ah, come on.`),
  v('tk.rb.b10', { reg: 'blunt' }, `Not this again.`),
  v('tk.rb.b11', { reg: 'blunt' }, `{to}, no.`),
  v('tk.rb.b12', { reg: 'blunt' }, `Nope.`),
  v('tk.rb.b13', { reg: 'blunt' }, `Get out of here.`),
  v('tk.rb.b14', { reg: 'blunt' }, ``),
  v('tk.rb.d1', { reg: 'dry' }, `Maybe.`),
  v('tk.rb.d2', { reg: 'dry' }, `I don't know, {to}.`),
  v('tk.rb.d3', { reg: 'dry' }, `I'd want to hear more than that, {to}.`),
  v('tk.rb.d4', { reg: 'dry' }, `{to}, I'd slow down.`),
  v('tk.rb.d5', { reg: 'dry' }, `Sure. But.`),
  v('tk.rb.d6', { reg: 'dry' }, ``),
  v('tk.rb.d7', { reg: 'dry' }, `I read it the other way, {to}.`),
  v('tk.rb.d8', { reg: 'dry' }, `{to}, that's half of it.`),
  v('tk.rb.d9', { reg: 'dry' }, ``),
  v('tk.rb.d10', { reg: 'dry' }, ``),
  v('tk.rb.d11', { reg: 'dry' }, ``),
  v('tk.rb.d12', { reg: 'dry' }, ``),
  v('tk.rb.w1', { reg: 'warm' }, `{to}, I love you. But no.`),
  v('tk.rb.w2', { reg: 'warm' }, `I hear you, {to}.`),
  v('tk.rb.w3', { reg: 'warm' }, `Easy, {to}.`),
  v('tk.rb.w4', { reg: 'warm' }, `Look, {to}. I get it.`),
  v('tk.rb.w7', { reg: 'warm' }, `Hang on, {to}.`),
  v('tk.rb.w8', { reg: 'warm' }, `With respect, {to}.`),
  v('tk.rb.w5', { reg: 'warm' }, `Ah, {to}.`),
  v('tk.rb.w6', { reg: 'warm' }, ``),
  v('tk.rb.w9', { reg: 'warm' }, ``),
  v('tk.rb.w10', { reg: 'warm' }, ``),
  v('tk.rb.w11', { reg: 'warm' }, ``),
  v('tk.rb.p1', { reg: 'plain' }, `Here's the thing.`),
  v('tk.rb.p2', { reg: 'plain' }, `{to}.`),
  v('tk.rb.p3', { reg: 'plain' }, `Okay, but.`),
  v('tk.rb.p4', { reg: 'plain' }, `Wait.`),
  v('tk.rb.p5', { reg: 'plain' }, `Hang on.`),
  v('tk.rb.p6', { reg: 'plain' }, ``),
  v('tk.rb.p7', { reg: 'plain' }, `I see it differently, {to}.`),
  v('tk.rb.p8', { reg: 'plain' }, `{to}, that's not what worries me.`),
  v('tk.rb.p9', { reg: 'plain' }, ``),
  v('tk.rb.p10', { reg: 'plain' }, ``),
  v('tk.rb.p11', { reg: 'plain' }, ``),
]

/** Backing the man before you. ctx: reg. */
export const AGREE_POOL: ContentVariant[] = [
  v('tk.ag.b1', { reg: 'blunt' }, `Yep.`),
  v('tk.ag.b2', { reg: 'blunt' }, `Exactly.`),
  v('tk.ag.b3', { reg: 'blunt' }, `{to}'s right.`),
  v('tk.ag.b4', { reg: 'blunt' }, ``),
  v('tk.ag.b5', { reg: 'blunt' }, `What he said.`),
  v('tk.ag.d1', { reg: 'dry' }, `For once I'm with {to}.`),
  v('tk.ag.d2', { reg: 'dry' }, `Agreed.`),
  v('tk.ag.d3', { reg: 'dry' }, ``),
  v('tk.ag.d4', { reg: 'dry' }, `I'll go along with that.`),
  v('tk.ag.d5', { reg: 'dry' }, `Same.`),
  v('tk.ag.w1', { reg: 'warm' }, `{to}'s right.`),
  v('tk.ag.w2', { reg: 'warm' }, `I'm with {to} on this.`),
  v('tk.ag.w3', { reg: 'warm' }, `Yes. Good.`),
  v('tk.ag.w4', { reg: 'warm' }, ``),
  v('tk.ag.w5', { reg: 'warm' }, `Love it.`),
  v('tk.ag.p1', { reg: 'plain' }, `Same.`),
  v('tk.ag.p2', { reg: 'plain' }, `Agreed.`),
  v('tk.ag.p3', { reg: 'plain' }, ``),
  v('tk.ag.p4', { reg: 'plain' }, `Yeah.`),
  v('tk.ag.p5', { reg: 'plain' }, `I'm there.`),
]

/** Opening the subject. ctx: reg. Mostly nothing: a man just starts talking. */
export const LEAD_POOL: ContentVariant[] = [
  v('tk.ld.b1', { reg: 'blunt' }, `Look.`),
  v('tk.ld.b2', { reg: 'blunt' }, ``),
  v('tk.ld.b3', { reg: 'blunt' }, ``),
  v('tk.ld.b4', { reg: 'blunt' }, `I'll say it.`),
  v('tk.ld.b5', { reg: 'blunt' }, ``),
  v('tk.ld.d1', { reg: 'dry' }, ``),
  v('tk.ld.d2', { reg: 'dry' }, ``),
  v('tk.ld.d3', { reg: 'dry' }, `One thing.`),
  v('tk.ld.d4', { reg: 'dry' }, ``),
  v('tk.ld.d5', { reg: 'dry' }, ``),
  v('tk.ld.w1', { reg: 'warm' }, `Okay, so.`),
  v('tk.ld.w2', { reg: 'warm' }, ``),
  v('tk.ld.w3', { reg: 'warm' }, `Can I just say.`),
  v('tk.ld.w4', { reg: 'warm' }, ``),
  v('tk.ld.w5', { reg: 'warm' }, ``),
  v('tk.ld.p1', { reg: 'plain' }, ``),
  v('tk.ld.p2', { reg: 'plain' }, ``),
  v('tk.ld.p3', { reg: 'plain' }, `So.`),
  v('tk.ld.p4', { reg: 'plain' }, ``),
  v('tk.ld.p5', { reg: 'plain' }, `Quick one.`),
]

/** A way in that is only a throat-clearer ("Hang on.", "Same.", "Look."): one in an exchange, and not in every exchange. */
export const isClipped = (opener: string): boolean => opener !== '' && (opener === '{to}.' || (!opener.includes('{to}') && opener.split(/\s+/).length <= 4))

/** The cut-off: what a man was starting to say when the next one talked over him. */
export const TRAIL_POOL: ContentVariant[] = [
  v('tk.tr.1', {}, `And the—`),
  v('tk.tr.2', {}, `Plus he—`),
  v('tk.tr.3', {}, `And if we—`),
  v('tk.tr.4', {}, `I'm telling you, he—`),
  v('tk.tr.5', {}, `And—`),
  v('tk.tr.6', {}, `The thing is—`),
  v('tk.tr.7', {}, `If you watch him—`),
  v('tk.tr.8', {}, `Which is why—`),
]

/** The lean behind a take, heard in what a man adds. ctx: bias. These are what
 *  the GM learns to hear: the same tell, meeting after meeting. */
export const BIAS_TAIL_POOL: ContentVariant[] = [
  v('tk.bt.sk1', { bias: 'eye:skating' }, `I'll take the skater. Every time.`),
  v('tk.bt.sk2', { bias: 'eye:skating' }, `You can't teach feet.`),
  v('tk.bt.sk3', { bias: 'eye:skating' }, `Skaters play.`),
  v('tk.bt.sk4', { bias: 'eye:skating' }, `The game only gets faster.`),
  v('tk.bt.sk5', { bias: 'eye:skating' }, `Feet first. Always.`),
  v('tk.bt.cp1', { bias: 'eye:compete' }, `Give me the guy who competes.`),
  v('tk.bt.cp2', { bias: 'eye:compete' }, `I'll take heart over hands.`),
  v('tk.bt.cp3', { bias: 'eye:compete' }, `Talent's everywhere. Compete isn't.`),
  v('tk.bt.cp4', { bias: 'eye:compete' }, `Some kids want it more. You can see it.`),
  v('tk.bt.cp5', { bias: 'eye:compete' }, `I'll always bet on the worker.`),
  v('tk.bt.se1', { bias: 'eye:sense' }, `Smart players find a way.`),
  v('tk.bt.se2', { bias: 'eye:sense' }, `Give me a brain.`),
  v('tk.bt.se3', { bias: 'eye:sense' }, `You can't coach a read.`),
  v('tk.bt.se4', { bias: 'eye:sense' }, `The smart ones last.`),
  v('tk.bt.se5', { bias: 'eye:sense' }, `Hockey sense ages well.`),
  v('tk.bt.sz1', { bias: 'eye:size' }, `Big men win in May.`),
  v('tk.bt.sz2', { bias: 'eye:size' }, `You can't teach big.`),
  v('tk.bt.sz3', { bias: 'eye:size' }, `The playoffs get heavy.`),
  v('tk.bt.sz4', { bias: 'eye:size' }, `Little guys get pushed around in the spring.`),
  v('tk.bt.sz5', { bias: 'eye:size' }, `I like a body. Sue me.`),
  v('tk.bt.sl1', { bias: 'eye:skill' }, `Hands win.`),
  v('tk.bt.sl2', { bias: 'eye:skill' }, `Skill is the one thing you can't add later.`),
  v('tk.bt.sl3', { bias: 'eye:skill' }, `You draft the guy who can score.`),
  v('tk.bt.sl4', { bias: 'eye:skill' }, `The rest you can coach. Not hands.`),
  v('tk.bt.sl5', { bias: 'eye:skill' }, `I'll take the guy who can make something out of nothing.`),
  v('tk.bt.hm1', { bias: 'home' }, `I know those rinks.`),
  v('tk.bt.hm2', { bias: 'home' }, `That's my backyard.`),
  v('tk.bt.hm3', { bias: 'home' }, `I'd know if he wasn't real.`),
  v('tk.bt.hm4', { bias: 'home' }, `Nobody covers that league like I do.`),
  v('tk.bt.hm5', { bias: 'home' }, `I grew up on that hockey.`),
  v('tk.bt.vt1', { bias: 'vets' }, `I know what I get from him.`),
  v('tk.bt.vt2', { bias: 'vets' }, `Give me the guy I trust.`),
  v('tk.bt.vt3', { bias: 'vets' }, `Kids cost you games in March.`),
  v('tk.bt.vt4', { bias: 'vets' }, `I need men out there.`),
  v('tk.bt.vt5', { bias: 'vets' }, `He's earned it.`),
  v('tk.bt.kd1', { bias: 'kids' }, `Play the kids.`),
  v('tk.bt.kd2', { bias: 'kids' }, `They only get better by playing.`),
  v('tk.bt.kd3', { bias: 'kids' }, `Somebody gave all of us a chance once.`),
  v('tk.bt.kd4', { bias: 'kids' }, `Let him play. That's how they grow.`),
  v('tk.bt.kd5', { bias: 'kids' }, `I'd rather find out now.`),
  v('tk.bt.pk1', { bias: 'picks' }, `Picks are cheap until you need one.`),
  v('tk.bt.pk2', { bias: 'picks' }, `Picks don't get hurt.`),
  v('tk.bt.pk3', { bias: 'picks' }, `I'd keep the pick.`),
  v('tk.bt.pk4', { bias: 'picks' }, `Never trade a pick you don't have to.`),
  v('tk.bt.pk5', { bias: 'picks' }, `A pick's a lottery ticket. I like tickets.`),
  v('tk.bt.nm1', { bias: 'numbers' }, `The sheet doesn't care who he is.`),
  v('tk.bt.nm2', { bias: 'numbers' }, `I just go where the numbers go.`),
  v('tk.bt.nm3', { bias: 'numbers' }, `Feelings aren't a stat.`),
  v('tk.bt.nm4', { bias: 'numbers' }, `It's not my opinion. It's the sheet.`),
  v('tk.bt.nm5', { bias: 'numbers' }, `Numbers don't have favourites.`),
  v('tk.bt.ey1', { bias: 'eyeTest' }, `I trust my eyes.`),
  v('tk.bt.ey2', { bias: 'eyeTest' }, `Go watch him. Then show me a spreadsheet.`),
  v('tk.bt.ey3', { bias: 'eyeTest' }, `I've been in the rinks. That's my number.`),
  v('tk.bt.ey4', { bias: 'eyeTest' }, `You have to see him live.`),
  v('tk.bt.ey5', { bias: 'eyeTest' }, `Paper doesn't skate.`),
]

/* ────────────────────────── the payoff: a call comes back ────────────────────────── */

/**
 * ctx: mine (the speaker made the call), right (the sim's own verdict on his call), backed (the GM went
 * with him). The four "mine" corners read differently: backed and right is a told-you; overruled and
 * right is a dig at the GM; backed and wrong owns it; overruled and wrong is relief that nobody
 * listened. A man whose call was wrong never gloats, whatever the stat says.
 * Slots: {callee}, {stat}, {Stat}, {to}.
 */
export const PAYOFF_POOL: ContentVariant[] = [
  v('tk.po.mr1', { mine: true, right: true, backed: true }, `{Stat} for {callee}. I'll take a coffee, thanks.`),
  v('tk.po.mr2', { mine: true, right: true, backed: true }, `{callee}. {Stat}. Just saying.`),
  v('tk.po.mr3', { mine: true, right: true, backed: true }, `Somebody remind me whose idea {callee} was.`),
  v('tk.po.mr4', { mine: true, right: true, backed: true }, `{callee}, {stat}. Not bad for my idea.`),
  v('tk.po.mr5', { mine: true, right: true, backed: true }, `Told you about {callee}. {Stat}.`),
  v('tk.po.mo1', { mine: true, right: true, backed: false }, `How's {callee} doing? Oh, right. {Stat}.`),
  v('tk.po.mo2', { mine: true, right: true, backed: false }, `{callee}. {Stat}. I'm not saying anything.`),
  v('tk.po.mo3', { mine: true, right: true, backed: false }, `I did say. On {callee}. I did say.`),
  v('tk.po.mo4', { mine: true, right: true, backed: false }, `{Stat} for {callee} since we didn't do it my way.`),
  v('tk.po.mo5', { mine: true, right: true, backed: false }, `Not going to gloat about {callee}. {Stat}, though.`),
  v('tk.po.mw1', { mine: true, right: false, backed: true }, `{callee}'s got {stat}. That one's on me.`),
  v('tk.po.mw2', { mine: true, right: false, backed: true }, `I pushed for {callee}. {Stat}. I know.`),
  v('tk.po.mw3', { mine: true, right: false, backed: true }, `Go ahead. {callee}, {stat}. Say it.`),
  v('tk.po.mw4', { mine: true, right: false, backed: true }, `{Stat}. I had {callee} wrong.`),
  v('tk.po.mw5', { mine: true, right: false, backed: true }, `Yeah. {callee}. I'm not proud of that one.`),
  v('tk.po.mn1', { mine: true, right: false, backed: false }, `Good thing nobody listened to me on {callee}. {Stat}.`),
  v('tk.po.mn2', { mine: true, right: false, backed: false }, `{callee}, {stat}. Glad you didn't take my advice.`),
  v('tk.po.mn3', { mine: true, right: false, backed: false }, `I wanted to go the other way on {callee}. {Stat}. Shows what I know.`),
  v('tk.po.mn4', { mine: true, right: false, backed: false }, `{Stat} for {callee}. I was wrong there. Happy to be.`),
  v('tk.po.mn5', { mine: true, right: false, backed: false }, `Okay. {callee}. You were right not to listen to me.`),
  v('tk.po.yr1', { mine: false, right: true }, `Fine. You were right on {callee}, {to}.`),
  v('tk.po.yr2', { mine: false, right: true }, `Okay, {to}. You called it. Happy?`),
  v('tk.po.yr3', { mine: false, right: true }, `I'll say it once. You had {callee} right.`),
  v('tk.po.yr4', { mine: false, right: true }, `Credit to {to}. He had {callee} pegged.`),
  v('tk.po.yr5', { mine: false, right: true }, `Give {to} that one.`),
  v('tk.po.yw1', { mine: false, right: false }, `Just so we're all clear on {callee}, {to}.`),
  v('tk.po.yw2', { mine: false, right: false }, `We'll remember {callee}, {to}.`),
  v('tk.po.yw3', { mine: false, right: false }, `Can't win them all, {to}.`),
  v('tk.po.yw4', { mine: false, right: false }, `I'm not saying anything about {callee}. Nope.`),
  v('tk.po.yw5', { mine: false, right: false }, `Next time, {to}. Next time.`),
]

/** Every take pool, for coverage tests and the prose audit. */
export const TAKE_POOLS: Record<string, ContentVariant[]> = {
  EYE_POOL, GOALS_POOL, COMBINE_POOL, INTERVIEW_POOL, LISTS_POOL, THIN_POOL, HOME_POOL, NEED_POOL,
  WHERE_POOL, TREND_POOL, ROLE_POOL, TEAM_POOL, COMP_POOL, CONTACT_POOL,
  FARM_POOL, VET_POOL, YOUTH_POOL, ONICE_POOL, WAIVERS_POOL, FORM_POOL, CALLBACK_POOL, PAYOFF_POOL, UNSOLD_POOL,
  REBUT_POOL, AGREE_POOL, LEAD_POOL, TRAIL_POOL, BIAS_TAIL_POOL,
}
