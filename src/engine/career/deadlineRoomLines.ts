/**
 * What gets said on deadline day: the staff arguing in the GM's room, the two
 * insiders on the desk, and the day's results coming back (deadlineRoom.ts).
 *
 * Same bar as meetingTakeLines.ts: one reason per line, said once, by a man in
 * a room. Every slot is a fact the career handed in; the conditions are as
 * tight as the claim. Siblings sit at equal specificity.
 *
 * Slots: {last}/{name} the player; {kid}/{man} somebody going the other way;
 * {price}/{Price} the pieces we would send ("our 2027 first and Moreau");
 * {ret}/{Ret} what comes back; counts arrive spoken ("seven", "34").
 */
import type { ContentVariant } from '@engine/story/contentEngine'

type Cond = Record<string, string | number | boolean>
const pool = (id: string, groups: Array<[Cond, string[]]>): ContentVariant[] =>
  groups.flatMap(([conditions, lines], g) => lines.map((text, i) => ({ id: `${id}.${g}.${i}`, conditions, text })))

/* ────────────────────────── the room: reasons ────────────────────────── */

/** The job he does. ctx: what ('pk' minutes a night | 'blocks' | 'hits' on the
 *  season), side ('theirs': we would get him | 'ours': we would lose him). */
export const ROOM_JOB_POOL = pool('dr.job', [
  [{ what: 'pk', side: 'theirs' }, [
    `{last} kills {value} minutes a night over there. I'd use him tomorrow.`,
    `I need another penalty killer. He does {value} minutes of it a night.`,
    `{Value} minutes a night short-handed. I know exactly where he plays.`,
    `Give me {last} on the kill. {Value} minutes a night, he's already doing it.`,
    `He's out there {value} minutes a night when they're a man down. That's a job I can hand him.`,
  ]],
  [{ what: 'blocks', side: 'theirs' }, [
    `{Value} blocked shots. I'll take a guy who does that.`,
    `{last} gets in front of pucks. {Value} blocks this year.`,
    `{Value} blocks. You know how many of ours do that?`,
    `He's blocked {value} shots this year. Think about that in April.`,
    `Somebody has to eat pucks for us. He's got {value} blocks.`,
  ]],
  [{ what: 'hits', side: 'theirs' }, [
    `{last} finishes checks. {Value} hits. I want that on our side.`,
    `{Value} hits. I'm tired of being the easy night.`,
    `He's hard to play against. {Value} hits this year.`,
    `Get me {last}. {Value} hits, and he doesn't pick his spots.`,
    `{Value} hits. I'd rather have him than play him.`,
  ]],
  [{ what: 'pk', side: 'ours' }, [
    `Who kills those {value} minutes if {last}'s gone? Tell me who.`,
    `{last} does {value} minutes of penalty kill a night. That's not lying around.`,
    `Take {last} out and I'm rebuilding the penalty kill.`,
    `That's {value} short-handed minutes a night you're sending away.`,
    `When we're a man down, I send {last}. {Value} minutes a night.`,
  ]],
  [{ what: 'blocks', side: 'ours' }, [
    `{last} has blocked {value} shots this season.`,
    `{Value} blocks. The guys see that, you know.`,
    `You're trading {value} blocked shots. I'm the one who has to coach after that.`,
    `He's got {value} blocks and the bruises to go with them. I want him here.`,
    `{last} blocks shots when it's a one-goal game. {Value} of them so far.`,
  ]],
  [{ what: 'hits', side: 'ours' }, [
    `{last}'s got {value} hits. We get a lot smaller without him.`,
    `{Value} hits. Teams know when he's on the ice.`,
    `You take {last} out of here, we get pushed around.`,
    `Who's going to finish a check in this room? He's got {value}.`,
    `Who else hits like that in here? {Value} this year. You want to move him?`,
  ]],
])

/** Points this season. ctx: side, hot. */
export const ROOM_POINTS_POOL = pool('dr.pts', [
  [{ side: 'theirs', hot: true }, [
    `{Pts} points in {gp} games. Put him on our power play.`,
    `He's got {pts} points. We could use {pts} points.`,
    `{Pts} in {gp}, over there. Put him with our guys.`,
    `The guy produces. {Pts} points in {gp} games.`,
    `{Pts} points. I don't need to hear the rest.`,
  ]],
  [{ side: 'theirs', hot: false }, [
    `{Pts} points in {gp} games. That's who we're paying for?`,
    `He's got {pts} points. In {gp} games.`,
    `Has anybody looked at the sheet? {Pts} in {gp}.`,
    `{Pts} points in {gp} games, and they want how much?`,
    `If he had {pts} points here, we'd be shopping him.`,
  ]],
  [{ side: 'ours', hot: true }, [
    `{Pts} points. Who scores those if he goes?`,
    `He's got {pts} in {gp} games. You don't trade that.`,
    `{last} has {pts} points. Go find me {pts} points.`,
    `We don't score enough to send {pts} points somewhere else.`,
    `{Pts} in {gp}. I'm not giving that away.`,
  ]],
  [{ side: 'ours', hot: false }, [
    `{Pts} points in {gp} games. We can find that.`,
    `He's got {pts} points. We'll live.`,
    `{Pts} in {gp}. If somebody wants that, let them have it.`,
    `What are we protecting? {Pts} points in {gp} games.`,
    `I like {last}. {Pts} points, though. We'd get by.`,
  ]],
])

/** He answers a need of ours, in the need's own words. */
export const ROOM_NEED_POOL = pool('dr.need', [
  [{}, [
    `We need {need}. He is one.`,
    `{Need}. That's what we're short, and that's what he is.`,
    `I keep coming back to {need}. {last} is that.`,
    `You asked me what's missing. It's {need}. There he is.`,
    `We've got a hole and it's {need}. {last} fills it.`,
  ]],
])

/** Where we sit. ctx: say ('buyIn' ahead of the line and close | 'buyOut' behind
 *  it and close | 'sellOut' well out | 'keepIn' in it). {gap} = "four points". */
export const ROOM_RACE_POOL = pool('dr.race', [
  [{ say: 'buyIn' }, [
    `We're {gap} up with {left} to play. That's not a cushion.`,
    `{Gap}. That's all we've got on the team behind us. Help us.`,
    `{Left} games left and we're {gap} clear. I'd like to sleep in April.`,
    `We're in by {gap}. You want to find out if this group holds on by itself?`,
    `The guys have us in a spot. {Gap}. Give them something for it.`,
  ]],
  [{ say: 'buyOut' }, [
    `We're {gap} out with {left} left. That's one good week.`,
    `{Gap}. If we don't add now, when do we?`,
    `The guys look at the standings too. {Gap} out. Show them something.`,
    `{Left} games to make up {gap}. I need a body.`,
    `We're {gap} back. That's catchable. With help.`,
  ]],
  [{ say: 'sellOut' }, [
    `We're {gap} back with {left} left. Be honest with yourself.`,
    `{Gap}. Nobody makes that up in {left} games.`,
    `Look at the standings. {Gap} out. What are we keeping him for?`,
    `{Left} games left, {gap} out. They're playing for April. We're playing for next year.`,
    `I can add. {Gap} back, {left} to play. We're selling.`,
  ]],
  [{ say: 'keepIn' }, [
    `We're in this. You don't sell a guy off a team that's in it.`,
    `{Left} games left and we've got a shot. I'm not going in there to say we quit.`,
    `Look at the standings, then look at me. Why are we selling?`,
    `The room thinks it's good enough. Don't tell them it isn't.`,
    `We trade {last} today and we lose more than {last}.`,
  ]],
])

/** What he costs. ctx: rental (a free agent in July). */
export const ROOM_PRICE_POOL = pool('dr.price', [
  [{ rental: true }, [
    `{Price} for {left} games of regular season. Then he's a free agent if we can't sign him.`,
    `If he walks in July, we're out {price}.`,
    `{Left} games of regular season. That's what {price} buys us, plus whatever comes after.`,
    `{Price}. For a rental. Say it out loud.`,
    `I wouldn't pay {price} for a rental.`,
  ]],
  [{ rental: false }, [
    `{Price}. They don't hand those back.`,
    `I like {last}. I don't like him at {price}.`,
    `They're asking for {price}. That's their number, not mine.`,
    `{Price}. And next deadline we need something, and it's gone.`,
    `You say yes to {price} once and every GM in the league hears about it.`,
  ]],
])

/** The assistant GM's own read at the trade desk is that we overpay. ctx: buying
 *  (we send {price} for {last} | they send {got} for him), steep (by a long way). */
export const ROOM_OVERPAY_POOL = pool('dr.over', [
  [{ buying: true, steep: true }, [
    `{Price} for {last}? They get the better end of that by a long way.`,
    `{Price}. Too much. Take something off it or leave him there.`,
    `Not at {price}. They'd say yes before I finished the sentence.`,
    `I've put {price} next to {last} on paper. It isn't close.`,
    `{last} for {price} is a steep overpay. I won't put my name on it.`,
  ]],
  [{ buying: true, steep: false }, [
    `{Price} is a bit more than {last} is worth. I'd try them lower.`,
    `We give up more than we get. {Price}, and they come out ahead.`,
    `{Price}. That's an overpay. Not a crazy one, but it's one.`,
    `{last} at {price} is a premium. I'd want a piece of that back.`,
    `They win this one on paper at {price}. I don't love that.`,
  ]],
  [{ buying: false, steep: true }, [
    `{Got} for {last}? That's nowhere near him.`,
    `{Got}. Hang up. {last} is worth a lot more than that.`,
    `They're trying us. {Got} doesn't get {last}.`,
    `I've put {got} next to {last} on paper. It isn't close.`,
    `Not for {got}. We'd be giving {last} away.`,
  ]],
  [{ buying: false, steep: false }, [
    `{Got} is a little light for {last}. Ask for more.`,
    `{Got}. They come out ahead on that. I'd make them add to it.`,
    `Close, but {got} is short for {last}.`,
    `We give up more than we get there. {Got} needs another piece.`,
    `{last} is worth more than {got}. Not a lot more, but more.`,
  ]],
])

/** The deal does not fit under the cap as it stands. {over} = "$1.2 million". */
export const ROOM_OVER_CAP_POOL = pool('dr.overcap', [
  [{}, [
    `It puts us {over} over the cap. Somebody has to go out first.`,
    `We can't fit him. {Over} over, the way it's drawn up.`,
    `{Over} over the cap. The league won't even take the call.`,
    `Find me {over} in cap room and we can talk about {last}.`,
    `I ran the cap on it. {Over} too much, and that's before anybody gets hurt.`,
  ]],
])

/** The price is light: no first, no kid, nobody off the roster. */
export const ROOM_CHEAP_POOL = pool('dr.cheap', [
  [{}, [
    `{Price}. That's all they want? Pay it.`,
    `It's {price}. I've lost more than that in the couch.`,
    `{Price}, and we keep everybody. I don't see the problem.`,
    `Nobody's going to remember {price}.`,
    `For {price}? Call them back before they think about it.`,
  ]],
])

/** A kid goes the other way. */
export const ROOM_KID_POOL = pool('dr.kid', [
  [{}, [
    `{kid} is {age}. You're going to watch him do it for somebody else.`,
    `Not {kid}. Pick somebody else.`,
    `{kid}'s {age}. We haven't even seen what he is yet.`,
    `{kid}? No. I want to see how that one ends.`,
    `You're putting {kid} in this? He's {age}.`,
  ]],
])

/** A man off our roster goes the other way. */
export const ROOM_MAN_POOL = pool('dr.man', [
  [{}, [
    `That's {man} out of my lineup. We fix one hole and dig another.`,
    `And who takes {man}'s shifts?`,
    `{man}'s in the deal? Then I'm not better. I'm just different.`,
    `You're taking {man} from me to give me {last}.`,
    `I use {man} every night. Did anybody think about that?`,
  ]],
])

/** Years left on an older man. */
export const ROOM_TERM_POOL = pool('dr.term', [
  [{}, [
    `He's {age} with {years} years left at {cap}. We'd own that too.`,
    `{Years} more years. He's {age}. Do that math in two summers.`,
    `This year, fine. It's the other years at {cap} I'm looking at.`,
    `He's {age}. The deal has {years} years on it. That's the part they want rid of.`,
    `{cap} a year, {years} years, and he's {age}. That's why he's available.`,
  ]],
])

/** What he does to our cap room. */
export const ROOM_CAP_POOL = pool('dr.cap', [
  [{}, [
    `That leaves us {room} in room. One injury and we can't replace the guy.`,
    `{Room}. That's all we'd have left under the cap until summer.`,
    `He fits. Barely. {Room} left, and it's a long spring.`,
    `We'd be down to {room}. I don't like being down to {room}.`,
    `Money works, but only just. {Room} to spare.`,
  ]],
])

/** He can leave in July and we get nothing. */
export const ROOM_WALKS_POOL = pool('dr.walks', [
  [{}, [
    `He's up in July. We get something today or we risk getting a handshake.`,
    `{last} could leave this summer.`,
    `If he walks in July, what do we have to show for it?`,
    `He's a free agent in July. He hasn't signed with us. That's the whole story.`,
    `Today somebody pays for him. In July nobody has to.`,
  ]],
])

/** Age, when it is a reason to sell. */
export const ROOM_AGE_POOL = pool('dr.age', [
  [{}, [
    `He's {age}. Nobody's calling about him next year.`,
    `{last}'s {age}. You sell a year early or a year late. I pick early.`,
    `At {age}, this is as good as the phone gets.`,
    `He's {age}. I like him too. He's still {age}.`,
    `Give me one team that got better by keeping a {age}-year-old too long.`,
  ]],
])

/** A kid on the farm who has earned the spot. */
export const ROOM_READY_POOL = pool('dr.ready', [
  [{}, [
    `{kid} has {points} points in {games} games on the farm. Give him the spot.`,
    `If {last} goes, {kid} gets his shot. {Points} in {games} down there.`,
    `{kid}'s {age} and he's got {points} points on the farm. What's he waiting for?`,
    `I've got {kid} sitting down there with {points} points in {games} games.`,
    `Move {last}, call up {kid}. {Points} points in {games}. He's ready to try.`,
  ]],
])

/** He wears a letter. ctx: captain. */
export const ROOM_LETTER_POOL = pool('dr.letter', [
  [{ captain: true }, [
    `He's the captain. You want to walk in there and tell them?`,
    `That's the C you're trading. Think about that for a second.`,
    `They follow him. That's why he wears it.`,
    `Trade the captain and see who talks to you tomorrow.`,
    `{last}'s the captain. Are we really doing this?`,
  ]],
  [{ captain: false }, [
    `He wears an A. The room listens to him.`,
    `{last}'s one of my letters. That's a hole you can't see on paper.`,
    `You're moving a guy with an A on his chest. They'll notice.`,
    `Half my messages go through {last}. He wears a letter for a reason.`,
    `There's an A on that sweater. That means something in here.`,
  ]],
])

/** What they put on the table for him. ctx: expiring. */
export const ROOM_RETURN_POOL = pool('dr.ret', [
  [{ expiring: true }, [
    `{Ret}. For a guy who's up in July. Take it.`,
    `They're giving us {ret}. In July he gives us nothing.`,
    `{Ret} is real. {last} past July isn't, not yet.`,
    `I'd have taken less than {ret}. Don't tell them that.`,
    `{Ret}, for {left} games of {last}. That's a good day.`,
  ]],
  [{ expiring: false }, [
    `{Ret} for {last}. I'd say yes before they count again.`,
    `They said it out loud. {Ret}. Take it before they hear themselves.`,
    `{Ret}. That's more than he is to us.`,
    `{Ret}. I'd have opened lower than that if I was them.`,
    `Put {last} on one side and {ret} on the other. I know which side I want.`,
  ]],
])

export const ROOM_REASON_POOLS: Record<string, ContentVariant[]> = {
  ROOM_JOB_POOL, ROOM_POINTS_POOL, ROOM_NEED_POOL, ROOM_RACE_POOL, ROOM_PRICE_POOL, ROOM_CHEAP_POOL, ROOM_KID_POOL,
  ROOM_MAN_POOL, ROOM_TERM_POOL, ROOM_CAP_POOL, ROOM_WALKS_POOL, ROOM_AGE_POOL, ROOM_READY_POOL, ROOM_LETTER_POOL, ROOM_RETURN_POOL,
  ROOM_OVERPAY_POOL, ROOM_OVER_CAP_POOL,
}

/* ────────────────────────── the room: after the call ────────────────────────── */

/** ctx: reg (blunt | dry | warm | plain), backed (the GM went his way). */
export const ROOM_REACT_POOL = pool('dr.react', [
  [{ reg: 'blunt', backed: true }, [`Good.`, `About time.`, `That's the one.`, `Thank you.`, `Right call. Next.`]],
  [{ reg: 'dry', backed: true }, [`Good. Put my name on that one.`, `I can live with that.`, `Fine by me.`, `Noted. I'll take the blame if it's wrong.`, `Well. All right, then.`]],
  [{ reg: 'warm', backed: true }, [`I like it. I really do.`, `That's a good one. You'll see.`, `Love it. Let's go.`, `You won't be sorry.`, `That's what I was hoping to hear.`]],
  [{ reg: 'plain', backed: true }, [`Okay. Good.`, `That works.`, `I'd have done the same.`, `Good. I'll make the call.`, `Right. Moving on.`]],
  [{ reg: 'blunt', backed: false }, [`Your call. I don't like it.`, `I said what I said.`, `Fine. Remember I said no.`, `It's your name on the door.`, `I'll be bringing this up again.`]],
  [{ reg: 'dry', backed: false }, [`Then I hope I'm wrong.`, `We'll see. I've been wrong before. Once.`, `Write down the time.`, `Okay. I'll stop talking.`, `Interesting.`]],
  [{ reg: 'warm', backed: false }, [`You're the boss. I'll make it work.`, `Okay. I'm with you either way.`, `I don't see it, but I'm in.`, `All right. No hard feelings.`, `I'd have gone the other way. We're good.`]],
  [{ reg: 'plain', backed: false }, [`Okay. Not how I'd have done it.`, `Understood.`, `All right. It's done.`, `I'd have gone the other way, but okay.`, `You heard me out. That's all I ask.`]],
])

/* ────────────────────────── the room: why this man ────────────────────────── */

/** Why he is in front of the GM at all, one line under the question. ctx: how
 *  ('list': on one of the GM's own lists | 'need': he answers a need of ours | 'block': neither, his club wants to move him
 *   | 'on': the GM flagged him today | 'talks': the GM has talks open on him | 'desk': he is in an offer on the desk
 *   | 'out': the GM put his name out | 'called': they rang unprompted | 'july': no extension, free in July | 'years': older, with years left).
 *  Slots: {last} {need} {because} (a whole sentence on why his club would move him) {Club} {left} (years after this one, in words) {at} (a time). */
export const ROOM_WHY_POOL = pool('dr.why', [
  [{ how: 'list' }, [
    `He's on your list. {because}`,
    `You have {last} on your own list. {because}`,
    `One of the names you've been tracking. {because}`,
    `{last} is a name you saved. {because}`,
    `You've had an eye on him: he's on your list. {because}`,
  ]],
  [{ how: 'need' }, [
    `You're short {need}, and he is one. {because}`,
    `You need {need}. {because}`,
    `He'd fill the hole: you're looking for {need}. {because}`,
    `{last} is {need}, the thing you're missing. {because}`,
    `You have a job open for {need}. {because}`,
  ]],
  [{ how: 'block' }, [
    `His club is taking calls. {because}`,
    `He's on the block. {because}`,
    `{last} can be had today. {because}`,
    `They've put his name out. {because}`,
    `{Club} are listening on him. {because}`,
  ]],
  [{ how: 'on' }, [
    `You asked to be told before {last} went anywhere.`,
    `You're on him today. This is the warning you asked for.`,
    `You flagged {last}, and somebody else got further.`,
    `He's one of the names you're on today.`,
    `You said stay on him, so here it is.`,
  ]],
  [{ how: 'talks' }, [
    `You have talks open on {last}.`,
    `You've been talking to {club} about him.`,
    `He's in the deal you've been working on with {club}.`,
    `{club} already have your number on {last}. Now they have another one.`,
    `You opened this one: you asked {club} about him.`,
  ]],
  [{ how: 'desk' }, [
    `He's part of an offer on your phone right now.`,
    `{last} is in an offer you haven't answered.`,
    `An offer on your desk has {last} coming here.`,
    `He's been offered to you. That offer is still open.`,
    `You could have him today: he's in an offer on your phone.`,
  ]],
  [{ how: 'out' }, [
    `You put his name out at {at}. This came back.`,
    `You told the league {last} was available at {at}.`,
    `They're answering you: his name went out at {at}.`,
    `His name has been out there since {at}, and {club} bit.`,
    `You shopped {last} at {at}. {Club} called.`,
  ]],
  [{ how: 'called' }, [
    `You didn't put his name out today. They called.`,
    `{Club} rang about him on their own.`,
    `{Club} asked. You haven't shopped him today.`,
    `They picked up the phone. You never offered {last} around today.`,
    `This one came to you: {club} phoned about {last}.`,
  ]],
  [{ how: 'july' }, [
    `No extension is signed, and the window shuts at three.`,
    `He hasn't signed an extension. You have until three to get something for him.`,
    `{last} has no deal past June, and today is the last day to move him.`,
    `There's no extension with {last}, so it's today or July.`,
    `His contract runs out in June with nothing signed behind it.`,
  ]],
  [{ how: 'years' }, [
    `He's {age}, with {left} still to pay after this season.`,
    `{last} is {age} and signed for {left} more after this one.`,
    `At {age}, he has {left} left once this season is done.`,
    `You owe him {left} after this one, and he's {age}.`,
    `{age} years old, {left} to go after this season.`,
  ]],
])

/** The GM took neither side and left it open. ctx: reg. Said by the assistant GM. */
export const ROOM_WAIT_POOL = pool('dr.wait', [
  [{ what: 'watch' }, [
    `I'll stay on him. If somebody gets close, you'll know before it's done.`,
    `Okay. I keep a line open to {city}, and I shout if it moves.`,
    `Fine. We wait. If I put my head in the door, pick up fast.`,
    `I'll sit on {last}. You get a warning before he goes anywhere.`,
    `We're on him, then. That's not the same as having him.`,
  ]],
  [{ what: 'wait' }, [
    `I'll tell {city} we're thinking. They won't think with us all day.`,
    `Okay. It stays on the desk. It dies at three.`,
    `Let them sweat. Just remember they can spend it somewhere else.`,
    `I'll stall them. I'm good at stalling.`,
    `Fine. It's there until it isn't.`,
  ]],
])

/* ────────────────────────── the room: the same day's results ────────────────────────── */

/** Said by the assistant GM when a call from earlier comes back the same day.
 *  ctx: res. Slots: {last} {name} {club} {Club} {rival} {Rival} {got} {n}. */
export const ROOM_RESULT_POOL = pool('dr.res', [
  // stayed on him; a rival closed
  [{ res: 'watchedLost' }, [
    `{Rival} got {last}. We were on him. We didn't call.`,
    `{last}'s gone to {rival}. I did say pick up fast.`,
    `That's {last} off the board. {Rival} paid. We watched.`,
    `{Rival} closed {last}. You had half an hour on it.`,
    `Well, that's {last}. {Rival} wanted him more than we did.`,
  ]],
  // stayed on him; nobody got him
  [{ res: 'watchedStayed' }, [
    `Nobody met the price on {last}. He's staying where he is.`,
    `{last} never moved. All day on him, and nobody paid.`,
    `{Club} hung on to {last}. We waited, and it cost us nothing.`,
    `Buzzer, and {last} is still with {club}.`,
    `They wouldn't come down on {last}, and nobody went up.`,
  ]],
  // left him; he went elsewhere
  [{ res: 'leftWent' }, [
    `{last} went to {rival}. That's the one you passed on.`,
    `{Rival} got {last}. You said leave him, so we left him.`,
    `Remember {last}? {Rival} just did it.`,
    `{last} to {rival}. We'll see who was right about him.`,
    `There goes {last}. {Rival}. We'll be checking his box scores.`,
  ]],
  // put his name out; nobody called
  [{ res: 'shopNone' }, [
    `I called around on {last}. Nobody bit.`,
    `Not one offer for {last}. He's ours for the stretch.`,
    `{last}'s name was out there. The phone didn't ring.`,
    `No takers on {last}. I don't think he needs to hear that from us.`,
    `Nobody came in on {last}. We keep him, whether we meant to or not.`,
  ]],
  // put his name out; offers came and none was taken
  [{ res: 'shopKept', one: true }, [
    `We had one offer for {last} and didn't take it.`,
    `{last} stays. One club called, and it wasn't enough.`,
    `So {last} is still here. One offer, and we let it go.`,
    `One offer on {last} all day. He's still in our room at three o'clock.`,
    `Window's shut. {last}'s ours. There was one offer, and it's gone.`,
  ]],
  [{ res: 'shopKept', one: false }, [
    `We had {offers} for {last} and took none of them.`,
    `{last} stays. {Offers}, and none of them was enough.`,
    `So {last} is still here. {Offers}, and we let them all go.`,
    `{Offers} on {last}, and he's still in our room at three o'clock.`,
    `Window's shut. {last}'s ours. {Offers} came in and they're all gone.`,
  ]],
  // put his name out; he was traded
  [{ res: 'shopSold' }, [
    `{last}'s gone to {rival}. We got {got}.`,
    `Done. {last} to {rival} for {got}.`,
    `You put {last}'s name out and it came back as {got}.`,
    `{Rival} took {last}. {Got} coming our way.`,
    `That's {last} moved. {Got} from {rival}.`,
  ]],
  // made them wait; they pulled it
  [{ res: 'waitPulled' }, [
    `{Rival} pulled the offer on {last}. They spent it somewhere else.`,
    `That {last} offer's off the table. {Rival} got tired of waiting.`,
    `{Rival} are out on {last}. What they had for us is gone.`,
    `We made {rival} wait and they didn't.`,
    `No more {last} offer. {Rival} moved on.`,
  ]],
  // made them wait; it died at the buzzer
  [{ res: 'waitDied' }, [
    `The {last} offer died at three. We never answered it.`,
    `{Rival} waited all day on {last}. Now they can stop.`,
    `Buzzer. {last}'s still ours, and {rival} keep their {gotPlain}.`,
    `We let {rival} hang until it ran out. {last} stays.`,
    `That's the {last} offer gone. Nobody said no. Nobody said yes.`,
  ]],
])

/* ────────────────────────── months on ────────────────────────── */

/** July, for a man we kept through the deadline on an expiring deal. ctx: res. */
export const ROOM_JULY_POOL = pool('dr.july', [
  [{ res: 'walked' }, [
    `{last} signed with {club}. We had a deadline to get something for him, and we got nothing.`,
    `So {last} walked. {Club} have him. We kept him at the deadline and that's the bill.`,
    `{last}'s with {club} now. I'm not going to say it. You know what I said at the deadline.`,
    `Kept {last} at the deadline, lost him in July. {Club} didn't owe us a thing.`,
    `{Club} got {last} for a contract. We could have had something for him at the deadline.`,
  ]],
  [{ res: 'signed' }, [
    `{last} re-signed. So keeping him at the deadline was the right call.`,
    `We kept {last} at the deadline and we kept him in July. I'll give you that one.`,
    `{last} is still here. I'd have moved him at the deadline. You didn't. Good.`,
    `Remember when I wanted something back for {last}? He signed. Forget I spoke.`,
    `{last} stayed. Nobody has to explain the deadline now.`,
  ]],
])

/** The note's opening, the plain facts first. ctx: did. Slots: {name} {club}
 *  {price} {stat} {when} {got}. {When} = "At last season's deadline" style. */
export const ROOM_LATER_POOL = pool('dr.later', [
  [{ did: 'bought' }, [
    `You paid {price} for {name} on deadline day. Since then: {stat}.`,
    `{name} has {stat} since you got him from {club}. He cost {price}.`,
    `Deadline day, you gave {club} {price} for {name}. He has {stat} for us.`,
  ]],
  [{ did: 'passed' }, [
    `You left {name} alone on deadline day and {club} got him. Since then: {stat}.`,
    `{name} has {stat} for {club}. You could have had him for {price}.`,
    `{club} landed {name} after you passed. He has {stat} there.`,
  ]],
  [{ did: 'kept' }, [
    `You kept {name} through the deadline. Since then: {stat}.`,
    `{name} has {stat} since you decided not to move him.`,
    `The deadline came and went with {name} still here. He has {stat} since.`,
  ]],
  [{ did: 'sold' }, [
    `You sent {name} to {club} on deadline day for {got}. He has {stat} there.`,
    `{name} has {stat} for {club} since you moved him. You got {got}.`,
    `{club} have had {stat} from {name} since the deadline. You have {got}.`,
  ]],
])

/* ────────────────────────── on the air ────────────────────────── */

/** An insider on a live talk. ctx: claim. */
export const AIR_TALK_POOL = pool('da.talk', [
  [{ claim: 'close' }, [
    `{Seller} and {buyer} are talking about {name}, and I'm told it's close.`,
    `Keep an eye on {name}. {Buyer} are in deep with {seller}.`,
    `{Buyer} are pushing for {name}. {Seller} like what they've been offered.`,
    `I'm hearing {name} to {buyer}. Not done. Close.`,
    `{Seller} have a real offer for {name}. It's from {buyer}.`,
    `If {name} moves today, it's to {buyer}. They're close.`,
  ]],
  [{ claim: 'far' }, [
    `{Buyer} have called {seller} about {name}. They're not near each other on price.`,
    `{Seller} and {buyer} have talked about {name}. I wouldn't hold my breath.`,
    `{Buyer} want {name}. {Seller} want more than {buyer} are offering.`,
    `{name}'s name came up between {seller} and {buyer}. A long way to go on that one.`,
    `{Seller} are listening to {buyer} on {name}. Listening is all it is so far.`,
    `{Buyer} asked about {name}. I'm told {seller} didn't love the answer.`,
  ]],
])

/** What came of a talk he reported on air today. ctx: out, called. */
export const AIR_FOLLOW_POOL = pool('da.follow', [
  [{ out: 'done', called: 'right' }, [
    `There it is. {name} to {buyer}. We had that one for you at {at}.`,
    `{name} is going to {buyer}, as I said at {at}.`,
    `The {name} deal is done. {Buyer} got him.`,
    `At {at} I told you {name} to {buyer} was close. It was.`,
  ]],
  [{ out: 'done', called: 'wrong' }, [
    `{name} to {buyer} is done. I said at {at} they were far apart. They weren't.`,
    `Well, I missed that. {Buyer} have {name}.`,
    `I had {name} as a long shot. {Buyer} just got him.`,
    `{Buyer} closed on {name}. That one got by me.`,
  ]],
  [{ out: 'dead', called: 'right' }, [
    `The {name} talks between {seller} and {buyer} are over. They never got close.`,
    `{Buyer} are out on {name}. That one was always a long shot.`,
    `Cross off {name} to {buyer}. The price never came down.`,
    `No deal on {name}. {Seller} and {buyer} have hung up.`,
  ]],
  [{ out: 'dead', called: 'wrong' }, [
    `I had {name} close to {buyer} at {at}. That's off.`,
    `The {name} deal fell apart. {Buyer} are out, and I had that one wrong.`,
    `{Seller} and {buyer} couldn't finish it on {name}. I thought they would.`,
    `Scratch what I said about {name}. {Buyer} have walked.`,
  ]],
])

/** A club's stated need. ctx: buying (it is in the hunt). Slots {need}. */
export const AIR_NEED_POOL = pool('da.need', [
  [{}, [
    `{Club} want {need} and they've got until three to find one.`,
    `{Club} are shopping for {need} today. Top of the list.`,
    `Every call out of {city} today is about {need}.`,
    `If you've got {need} to sell, {club} are picking up.`,
    `{Club} still don't have {need}. They'd like one by three o'clock.`,
  ]],
])

/** A man on the block. Slots {ask}. ctx: why. */
export const AIR_BLOCK_POOL = pool('da.block', [
  [{ why: 'unhappy', asked: true }, [
    `{name} wants out of {city}, and {club} are taking calls. The ask is {ask}.`,
    `{Club} will move {name}. He's asked for it. They want {ask}.`,
    `{name} and {city} are done with each other. {Ask} gets him.`,
    `{Club} have an unhappy {pos} in {name}. Price: {ask}.`,
  ]],
  [{ why: 'unhappy', asked: false }, [
    `{name} hasn't been happy in {city}, and {club} are taking calls. The ask is {ask}.`,
    `{Club} will listen on {name}. He hasn't asked to go. They want {ask}.`,
    `It hasn't worked for {name} in {city} lately. {Ask} gets him.`,
    `{Club} have an unhappy {pos} in {name}. Price: {ask}.`,
  ]],
  [{ why: 'capSqueeze' }, [
    `{Club} need cap room. {name} at {cap} is how they'd get it. They want {ask}.`,
    `{name}'s {cap} has to come off somebody's books in {city}. The ask is {ask}.`,
    `{Club} are out of money and {name} is available. {Ask}.`,
    `It's a cap call in {city}. {name}, {cap}, for {ask}.`,
  ]],
  [{ why: 'expiring' }, [
    `{name} is a free agent in July and {club} are selling. {Ask}.`,
    `{Club} won't let {name} leave for nothing. They want {ask}.`,
    `Rental on the board: {name}, {age}, at {cap}. {Club} are asking for {ask}.`,
    `{name} can be had. Expiring deal, {cap}. {Club} say {ask}.`,
  ]],
  [{ why: 'decline' }, [
    `{Club} would move {name}. He's {age}, with {term} at {cap}. The ask: {ask}.`,
    `{name} is on the market. {Age} years old, {term}. {Club} want {ask}.`,
    `{Club} are listening on {name}, {age}. {Ask} does it.`,
    `A veteran with term if you want one: {name}, for {ask}.`,
  ]],
  [{ why: 'logjam' }, [
    `{Club} have one {pos} too many. It's {name}. They'd take {ask}.`,
    `No spot for {name} in {city}. {Ask} and he's yours.`,
    `{name} can't get in the lineup in {city}. The ask is {ask}.`,
    `{Club} are carrying an extra {pos}. {name}, for {ask}.`,
  ]],
])

/** The GM put a man's name out; the desk has it an hour later. */
export const AIR_SHOP_POOL = pool('da.shop', [
  [{}, [
    `{Club} are taking calls on {name}. That one's new today.`,
    `Word is out of {city} that {name} can be had.`,
    `{name}'s name is out there. {Club} put it out themselves.`,
    `Add {name} to the board. {Club} are listening.`,
    `I'm told {club} have called around on {name}.`,
  ]],
])

/** A club against the ceiling. Slots {room}. */
export const AIR_CAP_POOL = pool('da.cap', [
  [{}, [
    `{Club} have {room} under the cap. If they buy, somebody leaves first.`,
    `{room}. That's the room in {city}. {Club} can't add without moving money.`,
    `Don't look for {club} to add salary. They've got {room}.`,
    `{Club} are pinned to the ceiling: {room} of space.`,
    `The cap has {club} stuck. {room} is all they have.`,
  ]],
])

export const AIR_POOLS: Record<string, ContentVariant[]> = { AIR_TALK_POOL, AIR_FOLLOW_POOL, AIR_NEED_POOL, AIR_BLOCK_POOL, AIR_SHOP_POOL, AIR_CAP_POOL }

/* ────────────────────────── why a deal happened ────────────────────────── */

/** Why the buying club did it. ctx how. Slots {Club} {club} {need} {name} {last},
 *  and by how: hurt {hurt}; soft {man} {slot} ("on the third pair"); hole {have}
 *  ("five healthy defencemen"); lost {lost} {at}; clear/chase {gap}; kid {age}. */
export const DEAL_BUY_POOL = pool('dd.buy', [
  [{ how: 'hurt' }, [
    `{hurt} is hurt, and {club} needed {need}.`,
    `{Club} have been short since {hurt} went down. They needed {need}.`,
    `With {hurt} hurt, {club} went looking for {need}.`,
    `{Club} needed {need} with {hurt} out.`,
    `This one is about {hurt}'s injury. {Club} needed {need}.`,
  ]],
  [{ how: 'soft' }, [
    `{man} was playing {slot} for {club}. They wanted better.`,
    `{Club} needed {need}. {man} had been playing {slot}.`,
    `{Club} had {man} playing {slot}. {last} is the upgrade.`,
    `{last} goes in ahead of {man}, who was playing {slot} for {club}.`,
    `{Club} wanted an upgrade on {man} playing {slot}.`,
  ]],
  [{ how: 'hole' }, [
    `{Club} were down to {have}.`,
    `{Club} needed {need}. They had {have}.`,
    `{Have}: that was all {club} had left before this.`,
    `{Club} had {have} and needed one more.`,
    `Down to {have}, {club} had to get somebody.`,
  ]],
  [{ how: 'lost' }, [
    `{Club} lost out on {lost} at {at} and went for {last} instead.`,
    `{lost} was the first choice. That died at {at}, so {club} got {last}.`,
    `{Club} had talks on {lost} fall apart at {at}. {last} is plan B.`,
    `At {at} {club} missed on {lost}. They still needed {need}.`,
    `{Club} still needed {need} after {lost} fell through at {at}.`,
  ]],
  [{ how: 'clear' }, [
    `{Club} are {gap} clear of the playoff line and adding.`,
    `{Club} have {gap} on the pack behind them and still bought.`,
    `{Club} sit {gap} up on the playoff line. They're loading for April.`,
    `{Gap} clear, and {club} want more.`,
    `{Club} are {gap} to the good and spending.`,
  ]],
  [{ how: 'chase' }, [
    `{Club} are {gap} out of a playoff spot and buying anyway.`,
    `{Club} need {gap}. {last} is how they mean to find them.`,
    `{Gap} back, and {club} are still in on it.`,
    `{Club} have {gap} to make up and decided to go for it.`,
    `{Gap} short of a playoff spot, {club} bought.`,
  ]],
  [{ how: 'kid' }, [
    `{last} is {age}. {Club} are buying for the years after this one.`,
    `{Club} wanted somebody young, and {last} is {age}.`,
    `At {age}, {last} fits what {club} are building.`,
    `{Club} are thinking past this spring. {last} is {age}.`,
    `{age} years old, and {club} have time to wait on him.`,
  ]],
])

/** Why the selling club did it. ctx why. Slots {Club} {club} {city} {last} {name},
 *  and by why: expiring; decline {age} {years} {cap}; logjam {n} {posn}; cap {cap};
 *  swap {need} {back}; young {back} {backAge} {more}; first {first}; futures. */
export const DEAL_SELL_POOL = pool('dd.sell', [
  [{ why: 'expiring' }, [
    `{last} is a free agent in July. {Club} took something for him now.`,
    `{last}'s deal is up in July, and {club} weren't going to let him walk for nothing.`,
    `{Club} had {last} until July and no longer.`,
    `With {last} up in July, {club} cashed him in.`,
    `{last} could have left {club} for nothing in July.`,
  ]],
  [{ why: 'decline' }, [
    `{last} is {age} with {years} left at {cap}. {Club} wanted out of it.`,
    `{Club} are off the rest of {last}'s deal: {years} at {cap}.`,
    `{Years} more at {cap} for a man who is {age}. {Club} moved it.`,
    `{last} is {age}, and {club} didn't want the {years} that were left.`,
    `{Club} got {years} at {cap} off the books.`,
  ]],
  [{ why: 'logjam' }, [
    `{Club} had {n} {posn} and no regular job for {last}.`,
    `{last} was the odd man out of {n} {posn}.`,
    `{N} {posn} in {city}, and {last} was at the back of the line.`,
    `{Club} carried {n} {posn}. {last} was spare.`,
    `{last} was stuck behind the other {posn} in {city}.`,
  ]],
  [{ why: 'cap' }, [
    `{Club} are tight to the cap, and {last} counts {cap}.`,
    `{last}'s {cap} was money {club} needed back.`,
    `{Club} needed the {cap} more than they needed {last}.`,
    `{last} was costing {club} {cap} against the cap.`,
    `{Club} are jammed against the cap. {last} was {cap} of it.`,
  ]],
  [{ why: 'dump' }, [
    `{Club} paid to be rid of {last}'s {cap}.`,
    `{Club} put a pick in so somebody would take {last} and his {cap}.`,
    `{last}'s {cap} is off the books, and it cost {club} a pick.`,
    `{last} counts {cap}. {Club} added a pick to move him.`,
    `{Club} wanted the {cap} back badly enough to pay for it.`,
  ]],
  [{ why: 'unhappy' }, [
    `It had gone sour for {last} in {city}.`,
    `{last} hasn't been happy in {city}. Now he's gone.`,
    `{Club} had an unhappy player and moved him.`,
    `{last} needed a new start, and {club} gave him one.`,
    `It hadn't worked for {last} in {city}.`,
  ]],
  [{ why: 'swap' }, [
    `{Club} needed {need} and got {back}.`,
    `{back} is what {club} were after: {need}.`,
    `{Club} gave up {last} to fill their own hole with {back}.`,
    `{Club} wanted {need}. {back} is theirs now.`,
    `For {club} this was about {back}. They needed {need}.`,
  ]],
  [{ why: 'young' }, [
    `{Club} got {back}, who is {backAge} and signed for {more}.`,
    `{back} is {backAge} with {more} on his deal. That's who {club} wanted for {last}.`,
    `{last} got {club} a {backAge}-year-old regular. {back} has {more} on his contract.`,
    `{Club} have {back} for {more} now, and he's {backAge}.`,
    `For {last}, {club} took {back}: {backAge} years old, {more} to run.`,
  ]],
  [{ why: 'first' }, [
    `{Club} got {first} for {last}.`,
    `The price on {last} was {first}, and {club} took it.`,
    `{last} brought {club} {first}.`,
    `{Club} turned {last} into {first}.`,
    `It took {first} to get {last} out of {city}.`,
  ]],
  [{ why: 'futures' }, [
    `{Club} are rebuilding and wanted the futures.`,
    `{Club} are selling for later.`,
    `{Club} aren't playing for this spring.`,
    `{Club} would sooner have what came back than {last} this spring.`,
    `This season is over in {city}. The return is for the next ones.`,
  ]],
])

/** What it changes for the GM. ctx fx. Slots {last} {need} {left} {Left} {seller}
 *  {Seller} {posn} {nth} {pos} {prices}. */
export const DEAL_YOU_POOL = pool('dd.you', [
  [{ fx: 'fitLeft' }, [
    `{last} would have filled your spot for {need}. {Left} on the block still would.`,
    `You need {need}. {last} was one. {Left} left on the block.`,
    `One fewer for you: {last} fit what you need. {Left} left.`,
    `{last} is off your list for {need}. {Left} left who fit.`,
    `Your search for {need} just lost {last}. {Left} left on the block.`,
  ]],
  [{ fx: 'fitNone' }, [
    `{last} was the last man on the block who fit your need: {need}.`,
    `You need {need}, and nobody left on the block is one.`,
    `That empties the block of what you need: {need}.`,
    `{last} is gone, and the block has no other answer for {need}.`,
    `If you want {need} now, you have to ask for a man who isn't on the block.`,
  ]],
  [{ fx: 'dry' }, [
    `{Seller} have no more {posn} on the block.`,
    `That was the last of the {posn} {seller} had for sale.`,
    `{Seller} are out of {posn} to sell.`,
    `Call {seller} about {posn} now and they've got nobody on the block.`,
    `No {posn} left on the block with {seller}.`,
  ]],
  [{ fx: 'price' }, [
    `That's the {nth} {pos} to go today. The others went for {prices}.`,
    `{Nth} {pos} of the day. Before him: {prices}.`,
    `{Prices}: that's what {posn} have gone for today, and now this.`,
    `Today's {posn} have gone for {prices}. Add this one.`,
    `The {nth} {pos} moved today. Earlier prices: {prices}.`,
  ]],
])

/** A caller stops calling: his club filled the job. Slots {Club} {got} {last} {need}. */
export const CALL_DROP_POOL = pool('dd.drop', [
  [{}, [
    `{Club} got {got} instead. Their offer for {last} is off the desk.`,
    `{Club} pull out on {last}. They have {got} now.`,
    `You waited on {last}, and {club} filled the spot with {got}.`,
    `{Club} don't need {last} any more. {got} took the job.`,
    `{got} is going to {club}. Their call on {last} is dead.`,
  ]],
])

/** A caller comes back with more. Slots {Club} {add} {last}. */
export const CALL_RAISE_POOL = pool('dd.raise', [
  [{}, [
    `{Club} are back on {last}. They've added {add}.`,
    `{Club} put {add} on top of their offer for {last}.`,
    `{Club} sweeten it: {add} more for {last}.`,
    `New number from {club} on {last}. Same deal, plus {add}.`,
    `{Club} don't want to lose {last}. They'll throw in {add}.`,
  ]],
])

export const DEAL_POOLS: Record<string, ContentVariant[]> = { DEAL_BUY_POOL, DEAL_SELL_POOL, DEAL_YOU_POOL, CALL_DROP_POOL, CALL_RAISE_POOL }

/** Every pool here, for the integrity tests and the prose audit's coverage. */
export const DEADLINE_ROOM_POOLS: Record<string, ContentVariant[]> = {
  ...ROOM_REASON_POOLS, ROOM_REACT_POOL, ROOM_WHY_POOL, ROOM_WAIT_POOL, ROOM_RESULT_POOL, ROOM_JULY_POOL, ROOM_LATER_POOL, ...AIR_POOLS, ...DEAL_POOLS,
}
