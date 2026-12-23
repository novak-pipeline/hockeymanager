/**
 * What gets said in the owner's room (boardRoom.ts): how he takes the evidence
 * the GM puts in front of him, what he says to a commitment, how he brings up
 * an old one, and the coach and the assistant GM pulling different ways before
 * he answers. Same bar as staffRoomLines.ts: one true reason a line, siblings
 * at equal specificity, no ratings and no percentages.
 */
import type { ContentVariant } from '@engine/story/contentEngine'

type Cond = Record<string, string | number | boolean>
const pool = (id: string, groups: Array<[Cond, string[]]>): ContentVariant[] =>
  groups.flatMap(([conditions, lines], g) => lines.map((text, i) => ({ id: `${id}.${g}.${i}`, conditions, text })))

/* ────────────────────────── the case ────────────────────────── */

/** One card on the table. ctx.card, ctx.lands. Slots {kid} {rank} {asked} {room} {age} {paper} {said}. */
export const BR_CARD_POOL = pool('br.card', [
  [{ card: 'results', lands: true }, [`I asked for {asked} and got {rank}. You don't have to sell me that one.`, `{Rank}. I remember. I bought a round that night.`, `{Rank}, yes. That buys you a hearing.`, `I had {asked} written down. You beat it. Go on.`]],
  [{ card: 'results', lands: false }, [`{Rank} was last year. I'm asking about this one.`, `I was there. What have you got that's new?`, `Everybody brings me last season when they want something.`, `Banners I'll look at. {Rank} is a finish.`]],
  [{ card: 'kids', lands: true }, [`I've seen {kid} skate. I'd wait for that.`, `{kid}. People ask me about him already, and he hasn't done anything yet.`, `I like watching kids turn into something. Tell me more about {kid}.`, `{kid}'s the one name on your list I'd have picked myself. All right.`]],
  [{ card: 'kids', lands: false }, [`There's always a kid. I've been hearing about the next kid since I bought the place.`, `{kid}'s going to be good. When? I've got a building to fill in October.`, `Kids. Everybody in this league has kids.`, `I can't put {kid} in the standings.`]],
  [{ card: 'cap', lands: true }, [`{room} of room. So you haven't spent it just because it was there. Good.`, `That I understand. {room} not spent is {room} I still have.`, `You kept {room} dry. Most of your friends in this league can't say it.`, `Now you're talking my language. {room}. What's it for?`]],
  [{ card: 'cap', lands: false }, [`{room} doesn't score goals.`, `So we saved {room}. Nobody ever bought a ticket to look at cap room.`, `I gave you that money to use it.`, `{room} in the drawer. And that's supposed to make me feel better?`]],
  [{ card: 'word', lands: true }, [`You did say it, and you did do it. I keep track of both.`, `Yes. {said}. You kept that one, so I'm listening.`, `That's why you still get the good chair.`, `I've got a short list of people who do what they say. You're on it.`]],
  [{ card: 'word', lands: false }, [`You kept a promise. That's the job.`, `I'm not going to thank you for doing what you said.`, `One. You've kept one. Let's not frame it.`, `Good. Now do it again and don't bring it up.`]],
  [{ card: 'crowd', lands: true }, [`They're with you. So am I, a little longer.`, `People stop me at the gas station to talk hockey. That hasn't always been true.`, `The ticket office is happy. You have no idea how rare that is.`, `You can feel it in the building. I'll give you that one.`]],
  [{ card: 'crowd', lands: false }, [`They'll cheer anything in September.`, `The crowd's in a good mood. Crowds change their mind in one road trip.`, `They bought tickets to watch us win. That's rather the point.`, `I'm glad they like us. I'm not taking a poll.`]],
  [{ card: 'paper', lands: true }, [`{Paper}. I had it about there too.`, `{Paper} on paper. I can read a roster, and I don't argue with that one.`, `I went down the list myself this summer and came out in the same place.`, `{Paper}. That's honest. Most people come in here and round up.`]],
  [{ card: 'paper', lands: false }, [`Nobody plays on paper.`, `{Paper} according to who? You built the thing.`, `If I wanted a ranking I'd buy a magazine.`, `Paper. Fine. Then coach them past the paper.`]],
  [{ card: 'age', lands: true }, [`{age} on average. I hadn't looked at it that way.`, `I did the sum on the plane and got {age} too. It matters.`, `{age}. So there's a clock on this. I like knowing where the clock is.`, `That's the kind of number I want in this room. {age}. Keep going.`]],
  [{ card: 'age', lands: false }, [`I don't care how old they are. I care where they finish.`, `{age}. I've got shoes that age. What's the point?`, `Age is what people bring me when they've run out of players.`, `They're {age}. They've got legs, don't they?`]],
])

/** He sits back once he has heard it. ctx.landed none|some|all. */
export const BR_HEARD_POOL = pool('br.heard', [
  [{ landed: 'none' }, [`Okay. I've heard it. It doesn't change my number.`, `That's your case? Then we're where we started.`, `I let you finish. Now let me tell you what I want.`, `You came in with that. All right. My turn.`]],
  [{ landed: 'some' }, [`Some of that I can use. Let's talk about the number.`, `Half of that was for me. I'll take the half.`, `All right. I've got something to hold on to there.`, `You're not wrong about all of it. So, the season.`]],
  [{ landed: 'all' }, [`You did your homework. That makes this easier.`, `I came in with my mind made up. It's a bit less made up.`, `Good. That's how you talk to me.`, `I've got no quarrel with any of that. Let's settle the season.`]],
  [{ landed: 'silent' }, [`No speech? Good. Then I'll go first.`, `You're not selling me anything. I appreciate that.`, `Straight to it, then. Fine with me.`, `Nothing? All right. Here's mine.`]],
])

/* ────────────────────────── what he says to an answer ────────────────────────── */

/** ctx.what, and ctx.reg for the season's number. Slots {bar}. */
export const BR_SAY_POOL = pool('br.say', [
  [{ what: 'accept', reg: 'blunt' }, [`Good. Then don't come up here in March with a story.`, `Fine. I hold you to it.`, `That's settled. Go win some games.`, `Good. One less thing to shout about.`]],
  [{ what: 'accept', reg: 'dry' }, [`Agreed. I'll write it down, you do it.`, `Good. A short conversation. I like those.`, `Then we both know what April looks like.`, `All right. I'll see you at the end of it.`]],
  [{ what: 'accept', reg: 'warm' }, [`That's what I wanted to hear. We'll have a year.`, `Thank you. You've got me behind you.`, `Then let's go do it. I can't wait to get started.`, `Great. I'll be in my seat every night.`]],
  [{ what: 'accept', reg: 'plain' }, [`Good. That's the number, then.`, `Okay. We're agreed.`, `That's all I needed from you.`, `Fine. I'll tell the others it's done.`]],
  [{ what: 'more', reg: 'blunt' }, [`{bar}. You said it, I didn't. You get your time.`, `I like it. If you miss, I'll be quoting you to your face.`, `{bar}. Big talk. I'll leave you alone until you've earned a phone call.`, `Now that's an answer. Don't make me regret the rope.`]],
  [{ what: 'more', reg: 'dry' }, [`{bar}. I had something lower in my notes. I'll cross it out.`, `You've talked yourself into a harder year. I'll be patient while you have it.`, `{bar}. All right. I'll remember the wording.`, `I'd have settled for less, you know. Too late.`]],
  [{ what: 'more', reg: 'warm' }, [`{bar}! I love it. Take the time you need.`, `You believe it. So I believe it. I'm not going to hover.`, `That gave me goosebumps. {bar}. Go get it.`, `See, that's why I hired you. You've got my patience.`]],
  [{ what: 'more', reg: 'plain' }, [`{bar}. All right. You'll have room to work.`, `That's higher than I asked. I'll give you the time that goes with it.`, `Okay, {bar}. I'll stay out of your way.`, `Done. {bar}, and I keep the board quiet for you.`]],
  [{ what: 'money', reg: 'blunt' }, [`{bar} costs me money? Fine. It had better cost somebody else points.`, `You get the money. I get {bar}. That's the trade.`, `I'll sign it. You miss {bar} and I'm asking where it went.`, `Take it. I don't want to hear the word budget until spring.`]],
  [{ what: 'money', reg: 'dry' }, [`So you'd like {bar} and my chequebook. All right.`, `I'll fund it. The invoice says {bar}.`, `That's what {bar} costs? I've paid more for less.`, `Approved. I'll be reading the results like a bank does.`]],
  [{ what: 'money', reg: 'warm' }, [`If it gets us {bar}, I'm glad to pay for it.`, `You put your name on {bar}, I'll put mine on the cheque.`, `Yes. Let's do this properly for once.`, `Money I can find. {bar} I can't. Deal.`]],
  [{ what: 'money', reg: 'plain' }, [`{bar}, and I pay for the project. Agreed.`, `Okay. I'll have the money moved this week.`, `Fine. You've got the budget, I've got {bar}.`, `That's a fair trade. I'll sign it today.`]],
  [{ what: 'granted', reg: 'blunt' }, [`All right. You get your year. But I want to see those kids play, not hear about them.`, `Fine. Time. If the kids are in the press box, we're done talking.`, `I hate this. Okay. Put the kids on the ice.`, `You get it once. Play the kids.`]],
  [{ what: 'granted', reg: 'dry' }, [`I can wait. I'd like something to look at while I do. Play the kids.`, `Very well. Lower number, younger team. I'll be counting their games.`, `You've made the case. The price is that they play.`, `I'll take the number down. The kids go up.`]],
  [{ what: 'granted', reg: 'warm' }, [`Okay. Let's grow this thing. Just let me see them play.`, `You've got your time. I want to know those kids by Christmas.`, `I can be patient for a good reason. Give those kids a real go.`, `All right, we'll do it your way. Get them on the ice.`]],
  [{ what: 'granted', reg: 'plain' }, [`Okay. I'll come down on the number. The kids have to play.`, `You can have the time. In return, two of them play a real season.`, `Agreed. Lower bar, and I check who's dressed.`, `Fine. That's the deal, and the kids are half of it.`]],
  // He could have waited; nobody gave him a reason to.
  [{ what: 'unheard', reg: 'blunt' }, [`Time for what? You haven't told me why.`, `No. Bring me a reason and ask again next year.`, `You want an easier number and that's your whole case? No.`, `I heard the question. I didn't hear an argument.`]],
  [{ what: 'unheard', reg: 'dry' }, [`That's a request. I was waiting for the reason.`, `I'd have listened to an argument. The number stays.`, `No. Nothing you showed me says this club needs longer.`, `You've told me what you want. You left out why.`]],
  [{ what: 'unheard', reg: 'warm' }, [`Help me out here. Why should I? No, the number stays.`, `I'd give you time if you gave me a reason. Not today.`, `I like you, but I can't sell that to anybody. No.`, `Come to me with more than that. We'll keep the number.`]],
  [{ what: 'unheard', reg: 'plain' }, [`No. I haven't heard why this team needs more time.`, `I'd need a better reason than that. The number stays.`, `You haven't made the case. We'll leave it where it is.`, `No. Show me why and I might have said yes.`]],
  [{ what: 'refused', reg: 'blunt' }, [`No. And I don't like being asked.`, `No. You've had time. The number stands.`, `Time? What do you think last year was?`, `You came up here for that? No.`]],
  [{ what: 'refused', reg: 'dry' }, [`No. I think you knew that when you asked.`, `I'm out of time to give you. The number stays.`, `I've been patient. You can look up how long.`, `I don't see it. We stay where we were, and I'll remember the question.`]],
  [{ what: 'refused', reg: 'warm' }, [`I can't. I want to, and I can't. The number stays.`, `You know I like you. No.`, `Not this year. I need you to find a way.`, `That's hard to hear from you in September. No. We go for it.`]],
  [{ what: 'refused', reg: 'plain' }, [`No. The number stays where it is.`, `I can't give you that. Not after the way it's gone.`, `The answer's no. I'd rather you hadn't asked.`, `No. We've run through the patience already.`]],
  [{ what: 'now' }, [`Playoffs, then. I'm telling people you said so.`, `Win now. Good. I'll keep April open.`, `All right. Playoffs. That's what I heard, so that's what you said.`, `I like hearing it said out loud. Playoffs.`]],
  [{ what: 'balance' }, [`A bit of both. Fine. Just don't end up with neither.`, `No promise, then. I noticed.`, `Careful answer. I'll take it.`, `All right. You run it, I'll watch.`]],
  [{ what: 'youth' }, [`Then I'll keep quiet about the standings and count the kids' games.`, `The kids, then. Forty games each. I can count to forty.`, `Okay. I'll take some ugly nights if they're playing.`, `Good. If I'm going to lose, I'd like to lose with somebody I'll recognise in three years.`]],
  [{ what: 'shed' }, [`Under the ceiling by the end of the season. Thank you.`, `Good. I'll stop opening the mail from the league.`, `Then it's off my desk. Make sure it's off yours.`, `All right. Who goes is up to you. Something goes.`]],
  [{ what: 'defend' }, [`You're spending my money on your hunch. All right. I'm watching it closer now.`, `Okay. You get the players. You've used up some goodwill getting them.`, `Fine. I'll pay it. I won't smile about it.`, `If they're worth it, show me soon.`]],
  [{ what: 'sanction' }, [`Then we do it right. I'll take the losing. I want the picks.`, `I've been waiting for somebody to say it. Tear it down.`, `All right. I'll stand up in front of the fans for you. Once.`, `Hard thing to hear. Okay. Do it properly or don't do it.`]],
  [{ what: 'ride' }, [`One more go with this group. Good. I'm fond of them.`, `Okay. They've earned one more.`, `All right, you're the one who believes in them. I'll go along.`, `Good. I wasn't ready to say goodbye to them either.`]],
  [{ what: 'star' }, [`A name. I'll hold the front of the programme for him.`, `Get me somebody the kids want on a sweater.`, `Now I've got something to tell the ticket office.`, `Good. A real one, mind you. I know the difference.`]],
  [{ what: 'wins' }, [`Then win. It's cheaper, anyway.`, `Everybody tells me that. All right, show me.`, `Fine. I'll tell marketing to wait for you.`, `Okay. I'd have liked a poster.`]],
  [{ what: 'scouting' }, [`Two more scouts, then. Find me somebody nobody else has heard of.`, `Done. Send them somewhere cold.`, `Good. I like the ones who find the kid in the small town.`, `Scouts. Fine. I'll want to hear a name out of it one day.`]],
  [{ what: 'development' }, [`Then let's make the ones we've got better. Done.`, `Good. That one I can go and watch.`, `Done. I'll come down to the farm and see what I paid for.`, `The kids' coaches. Good. Nobody ever asks me for that.`]],
  // April.
  [{ what: 'credit' }, [`That's good of you. They'll hear it from me too.`, `You could have taken a bow. I noticed you didn't.`, `I'll pass it on downstairs. Now go home for a week.`, `They earned it. So did you. Get some sleep.`]],
  [{ what: 'leverage' }, [`You pick your moments. All right, you get more time next fall.`, `I'd do the same in your chair. You've got it. Don't push it.`, `Fine. While I'm in a good mood. Next September I go easier on you.`, `That's what a good year buys. Use it.`]],
  [{ what: 'steady' }, [`That's all I ever ask. Good year.`, `You said it and you did it. See you in September.`, `Good. I'll take ten more like it.`, `I don't need fireworks. Go home.`]],
  [{ what: 'raise' }, [`The next step. I'm writing that down for September.`, `Good. I'll put a place on the number for you.`, `I hoped you'd say that. It goes on the number next fall.`, `Say it again in September. I will if you don't.`]],
  [{ what: 'own' }, [`Good. No speech. I can work with that.`, `Thank you. The last one blamed the ice.`, `All right. That helps. It doesn't fix it, but it helps.`, `I needed to hear you say it. We go again.`]],
  [{ what: 'defend2' }, [`I looked at the same things you did. There's a case. It has to show next year.`, `You're not wrong. I'd like you to be right a little faster.`, `I follow it. I don't enjoy it. All right.`, `Okay. I believe you. The standings don't yet.`]],
  [{ what: 'defend3' }, [`That's an explanation. I asked for a season.`, `I can't hang that in the lobby.`, `I've had that speech from better talkers. No.`, `Tell it to the people who sat through February.`]],
])

/** How he puts each of the other questions. ctx.on. Slots {over}. */
export const BR_ASK_POOL = pool('br.ask', [
  [{ on: 'direction' }, [`So what am I watching this winter? A team, or a nursery?`, `Tell me who plays when it's close. The old guys or the new ones?`, `People will ask me what this season is. What do I say?`, `I need to know what I'm cheering for. This year or the next ones?`, `When it's 3-3 in the third, who's on the ice?`]],
  [{ on: 'payroll' }, [`You're {over} over. I see that number every morning.`, `We're {over} past the ceiling. Who signed all this? Don't answer that.`, `{over} too much. I'm not a bank.`, `Let's talk about {over} I didn't plan to spend.`]],
  [{ on: 'rebuild' }, [`I like these guys. I'm just not sure they're going anywhere.`, `Be honest with me. Is this team finished?`, `Same faces, a year older. What are we doing?`, `I keep hearing the word rebuild from people who don't work here. Do you use it?`]],
  [{ on: 'fans' }, [`I can hear my own shoes in that building on a Tuesday.`, `I counted the empty rows last spring. I stopped at twenty.`, `The ticket office wants something to put on a poster.`, `Nobody's angry with us out there. That's the worst part. They're just not coming.`]],
  [{ on: 'invest' }, [`I've got a bit of money left. One project. Sell me one.`, `The accountant's in a good mood. You get one thing. What is it?`, `I'll pay for one more thing this year. Where does it go?`, `Before you go. I can fund something downstairs. One thing.`]],
])

/* ────────────────────────── he remembers ────────────────────────── */

/** An old commitment. ctx.kept. Slots {when} {said}. */
export const BR_MEMORY_POOL = pool('br.mem', [
  [{ kept: true }, [`{When}, you sat there and said {said}. You did it. I don't forget that either.`, `I looked it up. {When}: {said}. Done. Good.`, `You told me {said} on {when}, and I got it. So I'm in a decent mood.`, `{Said}. That was {when}. You kept it, and that's why the coffee's hot.`]],
  [{ kept: false }, [`{When}, you sat there and said {said}. I'm still waiting.`, `I looked it up. {When}: {said}. It didn't happen, did it?`, `You told me {said} on {when}. I told other people. That was a long summer.`, `{Said}. That was {when}. I've still got the page.`]],
])
/** What he asked for in April. ctx.april raise|leverage|own|defend. Slots {when}. */
export const BR_APRIL_POOL = pool('br.apr', [
  [{ april: 'raise' }, [`In April you told me we'd take the next step. So I put the number up one.`, `You said next step. I moved the bar one place. You're welcome.`, `April, your words, the next step. It's in the number.`]],
  [{ april: 'leverage' }, [`In April you asked me for time. You've got it. Don't ask twice.`, `I said I'd go easier this fall, and I will.`, `You cashed in your good year for some patience. It's on the table.`]],
  [{ april: 'own' }, [`You took last year on yourself. I haven't forgotten that.`, `In April you didn't make excuses. That's part of why we're talking.`, `You stood there and said it was on you. I respected it.`]],
  [{ april: 'defend' }, [`In April you told me it was working. I'd like to see it.`, `You had a lot of reasons in April. Leave them at home this year.`, `Last spring you explained it to me. This year just show me.`]],
])

/* ────────────────────────── the coach and the assistant GM ────────────────────────── */

/** Give us time. ctx.why. */
export const BR_TIME_POOL = pool('br.time', [
  [{ why: 'paper' }, [`Go down the rosters and we're {paper}. He wants {asked}. I'd rather say that now than in February.`, `{Paper} on paper, and he's asking for {asked}. Ask him for a year.`, `I count {gap} clubs with better rosters standing between us and {asked}. I'd ask for time.`, `We're a {paper} roster with a {asked} target. Somebody has to tell him.`, `If we finish where the roster says, that's {paper}. He'll call it a failure. Move the number first.`]],
  [{ why: 'kids' }, [`{kid} is {age}. Give him a year before you hang a number on him.`, `The best thing we've got is {age} years old. I'd buy {kid} some time.`, `If {kid} has to win right away, he'll sit. Get him a year.`, `I've got {kid} at {age}. You don't rush that for one spring.`, `{kid}'s the reason I'd wait. He's {age}, and he needs the bad nights too.`]],
  [{ why: 'missed' }, [`We were {rank} last year. You don't go from there to {asked} by asking nicely.`, `Last year was {rank}. I'd want to walk before anybody says run.`, `{Rank}, and the bar's {asked}. That doesn't happen in a summer.`, `He remembers {rank}. So do I. Ask for the time.`, `After {rank}, don't promise anybody anything.`]],
])
/** Aim higher. ctx.why. */
export const BR_UP_POOL = pool('br.up', [
  [{ why: 'paper' }, [`I've got us {paper} going down the rosters. He's only asking for {asked}. Take more and get something for it.`, `We're better than {asked}. {Paper}, the way I count it. So say it.`, `He's asking for {asked} from a {paper} roster. That's a gift. Trade on it.`, `{Asked}? With this group? I'd be embarrassed to say yes to that.`, `On paper we clear that by {gap}. Get paid for it.`]],
  [{ why: 'results' }, [`He asked for {before} last year and we were {rank}. They'll believe you if you go higher.`, `We were {rank}. That room isn't going to get excited about {asked}.`, `{Rank} last year. Set it higher. They play up to it.`, `You beat his number once already. Go again.`, `Don't let him talk that room down. We finished {rank}.`]],
  [{ why: 'age' }, [`The top six are {age} on average. When exactly were you planning to win?`, `{age}. That's how old the core is. Nobody's giving us another year.`, `This group's got a year or two in it. Go for it now.`, `With a {age}-year-old core, time is the one thing I wouldn't ask for.`, `They're {age}. If we wait, we wait without them.`]],
  [{ why: 'room' }, [`We've got {room} to spend. Say a bigger number and go spend it.`, `{room} of room and nobody's hurt yet. I'd bet on that.`, `I can add a player tomorrow. {room}. So aim higher.`, `He'll want to know what {room} is for. Tell him.`, `We're sitting on {room}. That's not a team asking for patience.`]],
  [{ why: 'none' }, [`I'm not telling a hockey team to aim for {asked}.`, `You give players a small number and they'll play small.`, `I've never had a room get up for {asked}. Give me something to sell them.`, `Go higher. If we miss, we miss trying.`, `Nobody down there wants to hear {asked}. They want to hear playoffs.`]],
])
/** Win now. ctx.why vet|bench. */
export const BR_NOW_POOL = pool('br.now', [
  [{ why: 'vet' }, [`{vet}'s {age}. I'm not telling him this year's for learning.`, `You want to go tell {vet} he's here to babysit? He's {age}. I won't.`, `{vet} isn't lacing them up at {age} to develop anybody.`, `Half that room is {vet}'s age. They want to win, and they want it now.`, `I look at {vet}, he's {age}, and I think we owe him a real go.`]],
  [{ why: 'bench' }, [`I dress who helps me win. Don't make me dress anybody else.`, `Kids earn it with me. I don't hand out forty games in September.`, `If a kid's better, he plays. I don't want a quota.`, `Give me the best twenty and let me coach.`, `The minute you promise ice time, I've lost the room.`]],
])
/** The kids. Slots {kid} {age} {line}. ctx.why. */
export const BR_KIDS_POOL = pool('br.kids', [
  [{ why: 'line' }, [`{kid} had {line} last year. He's {age}. What's he waiting for?`, `{line}. That's {kid}, at {age}. Give him a job and leave him in it.`, `I'd build it around {kid}. {line} at {age}, and he's only starting.`, `You don't get many like {kid}. {line} last year. Play him.`, `{kid}'s {age} with {line} behind him. If he sits, I've drafted for nothing.`]],
  [{ why: 'age' }, [`{kid}'s {age}. He won't learn it from the press box.`, `We drafted {kid} so he'd play. He's {age}. Let him play.`, `Say it out loud and {name1} can't bury {kid} on the fourth line.`, `{kid} is {age} and he's ours. I'd rather lose with him than with somebody's leftovers.`, `If we're ever going to find out about {kid}, it's this year.`]],
])
/** The room's side item. ctx.on = wildcard, ctx.side. Slots {vet} {hit} {over} {age}. */
export const BR_WILD_POOL = pool('br.wild', [
  [{ on: 'payroll', side: 'for' }, [`I can move {vet}. {hit} a year. It won't be free, but I can do it.`, `We're {over} over. {vet}'s {hit}, and there are clubs who'd take it off us.`, `Say yes. {over} is one contract. I'd start with {vet}.`, `Let me make a few calls on {vet}. That's {hit}, and the problem's gone.`]],
  [{ on: 'payroll', side: 'against' }, [`You move {vet} and I've got nobody to put in his place.`, `Everybody wants to cut {over} until they see who's gone. It's always my guy.`, `Tell him no. {vet} plays for me every night.`, `I can't coach a balance sheet. I need {vet}.`]],
  [{ on: 'rebuild', side: 'for' }, [`{vet} is {age}. Sell now and somebody pays. Wait and nobody does.`, `The core's {age}. We're not getting better, we're getting older. Sell.`, `I'd rather do it a year early. {vet}'s still worth something.`, `Somebody has to say it. This group's done what it's going to do.`]],
  [{ on: 'rebuild', side: 'against' }, [`You say rebuild in here and {vet} hears it by lunch.`, `Give me one more year with {vet}. We're not dead yet.`, `I've seen teardowns take eight years. Everybody plans for three.`, `That room still thinks it can win. I'm not going to be the one to tell {vet} it can't.`]],
  [{ on: 'fans', side: 'for' }, [`One real name and the phones start ringing. I can find one.`, `We've got a nice team nobody can name. Let me go get somebody.`, `I'd do it. A star fills seats while the rest of them learn.`, `There's always one good player who wants out of somewhere. Let me look.`]],
  [{ on: 'fans', side: 'against' }, [`I don't need a poster. I need a second pair that can skate.`, `Win ten in a row and see how empty it is.`, `You buy a name and I've got to play him. No thanks.`, `They'll come back when we're good. They always do.`]],
  [{ on: 'invest', side: 'for' }, [`Scouts. Every good player we've got, somebody had to go and find.`, `Two more scouts. We can't pick kids we've never seen.`, `I'd take the scouts. A good one pays for himself with one pick.`, `Put it into scouting. I'm tired of hearing about kids from the other GMs.`]],
  [{ on: 'invest', side: 'against' }, [`Development. We've already got the kids. Somebody has to teach them to play.`, `Give me a skills coach. I'll have a better {kid} by spring.`, `I don't need more names. I need the ones we have to be ready.`, `Spend it on the farm. That's where {kid} gets made.`]],
])

/** April, before he answers. ctx.on, ctx.side. Slots {rank} {asked}. */
export const BR_SPRING_POOL = pool('br.spring', [
  [{ on: 'good', side: 'for' }, [`Give it to the players. They'll hear about it by tonight.`, `I'd point downstairs. {Rank} was their work, and they know it.`, `Say thank you and get out. They did it.`, `Tell him about the guys. They blocked the shots.`]],
  [{ on: 'good', side: 'against' }, [`{Rank}. He'll never like you more than today. Ask for something.`, `Ask him now. By October he'll have forgotten {rank}.`, `He's smiling. Get some time out of him for next year.`, `You beat {asked}. That's worth something. Cash it.`]],
  [{ on: 'even', side: 'for' }, [`He asked for {asked}, he got it. Leave it there.`, `We did the job. Don't make next year harder for nothing.`, `Keep it short. {Rank} says it for you.`, `I'd say thanks and go home.`]],
  [{ on: 'even', side: 'against' }, [`{Rank} isn't where I want to stop. Tell him that.`, `Tell him there's more in that room. There is.`, `Say it. Next step. I want to hear it too.`, `If we're happy with {rank}, I'm in the wrong building.`]],
  [{ on: 'bad', side: 'for' }, [`{Rank}. Just say it's on us. Anything else sounds like whining.`, `No excuses. He's seen the standings.`, `I'd take it. Half of it's mine anyway.`, `Say you got it wrong and let him shout.`]],
  [{ on: 'bad', side: 'against' }, [`We're closer than {rank}. Somebody should tell him why.`, `I'd make the case. The plan's right. The year wasn't.`, `Don't apologise for the plan. Explain it.`, `If you say sorry, he'll think the whole thing was wrong. It wasn't.`]],
])
/** What they argued in September, once the season is in. ctx.side for|against (time|higher), ctx.right. Slots {rank}. */
export const BR_SETTLED_POOL = pool('br.settled', [
  [{ side: 'for', right: true }, [`I said we needed time. {Rank}. I didn't enjoy being right.`, `In September I told you to ask for a year. I'd still ask.`, `That's about where I thought we'd be. I said so.`]],
  [{ side: 'for', right: false }, [`I wanted you to ask for time. We didn't need it. {Rank}. I was wrong.`, `Forget what I said in September. This group was ready.`, `I had us lower. Happy to be an idiot.`]],
  [{ side: 'against', right: true }, [`I told you to aim higher in September. {Rank}.`, `I said this team was better than his number.`, `{Rank}. I'd like it noted who said so.`]],
  [{ side: 'against', right: false }, [`I told you to aim higher. {Rank}. That one's on me.`, `I read that team wrong in September. I thought we were better.`, `I talked big in September. We were {rank}.`]],
])

export const BOARD_ROOM_POOLS: Record<string, ContentVariant[]> = {
  BR_CARD_POOL, BR_HEARD_POOL, BR_SAY_POOL, BR_ASK_POOL, BR_MEMORY_POOL, BR_APRIL_POOL, BR_TIME_POOL, BR_UP_POOL, BR_NOW_POOL, BR_KIDS_POOL, BR_WILD_POOL, BR_SPRING_POOL, BR_SETTLED_POOL,
}
