/**
 * Every line on the phone (docs/PHONE.md). Pools only: who may say what, and what it
 * does, is in stories.ts. Rules: the skill in .claude/skills/game-writing. A text is
 * short, says one thing, and never claims a fact that is not in the slots.
 *
 * Slots used here are filled by scan.ts and stories.ts; a line whose slot is missing
 * is never picked (fillable). `voice` splits: players quiet / loud / dry, rival GMs
 * shark / stone / straight. Voiced siblings always come in threes, for every voice.
 */
import type { ContentCtx, ContentVariant } from '@engine/story/contentEngine'

type Line = string | [string, ContentCtx]
export const PHONE_LINES: ContentVariant[] = []
/** A pool: ids are `ph.<name>.<n>`, so add at the end, never in the middle. */
function P(name: string, ...lines: Line[]): ContentVariant[] {
  const out = lines.map((l, i): ContentVariant => {
    const id = `ph.${name}.${i + 1}`
    return typeof l === 'string' ? { id, text: l } : { id, text: l[0], conditions: l[1] }
  })
  PHONE_LINES.push(...out)
  return out
}
const v = (voice: string, ...ts: string[]): Line[] => ts.map((t): Line => [t, { voice }])

/* ═════════════ a hurt player ═════════════ */

export const HURT_OPEN = P('hurt.open',
  ...v('quiet', 'Saw the trainer this morning. {Left} for the {injury}. Sorry.', 'Still {left} they say. I hate watching from upstairs.', '{Left} left on the {injury}. Doing everything they tell me.', '{Left} more with the {injury}. I ride the bike and count.', 'The trainer says {left}. I told him I can be patient. I lied.', 'Not long now. {Left}. I miss the small things, even the bus.'),
  ...v('loud', '{Left} more. I\'m going insane up in that press box.', 'Tell the trainers I\'m fine. They say {left}. I say tomorrow.', 'Has anyone ever died of watching hockey from the ninth floor? {Left} to go.', '{Left}!! I\'ve started coaching the TV.', 'They won\'t let me on the ice. {Left}. I asked twice today.', 'Tell the guys I yell at them from the ninth floor. {Left} of this left.'),
  ...v('dry', '{Left} left. I have now watched every show there is.', 'Trainer says {left}. He also said that last week.', 'The {injury} and I have {left} left together. It isn\'t going to last after that.', '{Left}. I know the name of everybody in the medical room and their kids.', 'Status report: {injury}, {left}, bad coffee.', '{Left} to go. My stick has started to forget me.'),
)
export const HURT_ME_REST = P('hurt.me.rest', 'Take the time it takes. Your spot is here when you get back.', 'No rush. I want you right, not early.', 'Do what the trainers say. Nobody is taking your stall.')
export const HURT_ME_NEED = P('hurt.me.need', 'We miss you out there. Get back as fast as they let you.', 'I need you back. Push it as far as the trainers allow.', 'Every day counts for us. Get after the rehab.')
export const HURT_ME_ROAD = P('hurt.me.road', 'Come on the next trip with us. No sense sitting at home.', 'Be around the boys. Meals, meetings, all of it.', 'You\'re still on this team. I want you in the room every day.')
export const HURT_RE_REST = P('hurt.re.rest',
  ...v('quiet', 'Thanks. Needed to hear that.', 'Appreciate it. Really.', 'Ok. Thank you.'),
  ...v('loud', 'Best boss in the league. Don\'t tell my agent I said that.', 'Ok ok. I\'ll be good.', 'Easy for you to say. You get to choose your seat.'),
  ...v('dry', 'Finally somebody who isn\'t in a hurry.', 'Then I\'m going back to the couch. Doctor and GM approved.', 'Noted. Printing this out for the coach.'),
)
export const HURT_RE_NEED = P('hurt.re.need',
  ['On it. First one in tomorrow.', { determined: true }], ['Good. Me too. I\'ll be ready.', { determined: true }], ['That\'s all I wanted to hear.', { determined: true }],
  ['I\'m going as fast as I can.', { determined: false }], ['Ok. They won\'t let me do more than I\'m doing.', { determined: false }], ['Yeah. I know.', { determined: false }],
)
export const HURT_RE_ROAD = P('hurt.re.road',
  ...v('quiet', 'I\'d like that.', 'Yes please. It\'s quiet here.', 'Thanks. I\'ll be there.'),
  ...v('loud', 'Already packed.', 'YES. Who has my seat on the plane, tell him to move.', 'I\'m running the card game then.'),
  ...v('dry', 'Do I get per diem for sitting?', 'Fine. Somebody has to tell them what they\'re doing wrong.', 'I\'ll bring a book. I\'ll pretend to read it.'),
)
/* the GM starts it */
export const ASKHURT_ME = P('askhurt.me', 'How\'s the {injury}?', 'Checking in. How are you holding up?', 'How did it feel today?', 'No hockey question. How are you doing?')
export const ASKHURT_RE = P('askhurt.re',
  ...v('quiet', 'Better every day. They say {left}. Thanks for asking.', 'Ok. {Left} still. Nice of you to check.', 'Getting there. {Left}.'),
  ...v('loud', 'Bored!! {Left}. Come visit.', 'Honestly? Terrible. {Left} and I count the hours.', 'The {injury} is fine. My head isn\'t. {Left} of this.'),
  ...v('dry', 'Still attached. {Left}.', '{Left}. The dog is thrilled to have me home.', 'You\'re the first one upstairs to ask. {Left}.'),
)

/* ═════════════ after a good night, in a cold stretch ═════════════ */

export const PRAISE_ME = P('praise.me',
  ['{Line} against {opp}. That\'s what I pay to see.', { goalie: false }], ['Watched it twice. {Line}. Keep shooting.', { goalie: false }], ['Good night last time out. {Line}. We needed it.', { goalie: false }],
  ['{Line} against {opp}. You were the difference.', { goalie: true }], ['{Line}. Slept well after that one. Thanks.', { goalie: true }], ['That was a goalie game. {Line}.', { goalie: true }],
)
export const PRAISE_RE = P('praise.re',
  ...v('quiet', 'Thank you. The guys made it easy.', 'Means a lot.', 'Thanks. Just trying to help.', 'Appreciate you saying so.'),
  ...v('loud', 'Told you.', 'More coming.', 'Frame that one for the office.', 'Is this you offering me a raise?'),
  ...v('dry', 'I had to do it eventually.', 'My mother texted the same thing.', 'I\'ll take it. Don\'t get used to it.', 'Thanks. The post helped in the second.'),
)
export const PRAISE_RE_AGAIN = P('praise.again', 'Ha. Thanks again.', 'You said that last time too. Still nice.', 'Careful, I\'ll start believing it.', 'Thanks boss.')
export const SLUMP_ME = P('slump.me', '{Dry}. I\'m not worried. Keep going to the net.', 'It will come. {Dry} happens to everybody.', 'Anything I can do? {Dry} isn\'t you.')
export const SLUMP_ME_PUSH = P('slumppush.me', '{Dry}. I need more from you.', 'Straight with you: {dry} isn\'t good enough for the minutes you get.', '{Dry}. What\'s going on out there?')
export const SLUMP_RE = P('slump.re',
  ...v('quiet', 'Thanks. I\'m squeezing the stick a bit.', 'I know. Working on it before practice.', 'Good to hear that from you.'),
  ...v('loud', 'It\'s coming. I can feel it.', 'When one goes in, ten go in. Watch.', 'Goalies are lucky right now. All of them.'),
  ...v('dry', 'I\'m saving them for spring.', 'I have hit every post in this league. Thanks for noticing.', 'Net keeps moving. I have complained.'),
)
export const SLUMP_RE_PUSH = P('slumppush.re',
  ['Fair. You\'ll see it next game.', { determined: true }], ['I\'m not happy with it either. I\'ll fix it.', { determined: true }], ['Heard. Watch me.', { determined: true }],
  ['You think I don\'t know that?', { determined: false }], ['Ok.', { determined: false }], ['I read that before breakfast. Great start.', { determined: false }],
)

/* ═════════════ the man who was traded, and the man who comes back ═════════════ */

export const BYE_OPEN = P('bye.open',
  'Just landed in {city}. {Games} games with you guys. Wanted to say thanks before it gets busy.',
  'So that\'s that. {Games} games. Say hi to the trainers for me, I didn\'t get to all of them.',
  'Not going to lie, I didn\'t see {club} coming. No hard feelings. {Games} games is a lot of games.',
  'Cleaned out my stall today. {Games} games in that room. Good luck the rest of the way.',
  'First skate with {club} tomorrow. Weird putting on a different sweater after {games} games.',
)
export const BYE_SUMMER = P('bye.summer',
  'So it\'s {city} next season. {Games} games with you guys. Wanted to say thanks before the summer gets busy.',
  '{Games} games in that room. Strange to think I won\'t walk in there in September. Say hi to the trainers for me.',
  'Told the family tonight. {City}. Thanks for the {games} games, I mean that.',
  'I cleaned out my stall and found a glove from my first year. {Games} games. Have a good summer.',
)
export const BYE_ME_THANKS = P('bye.me.thanks', 'You gave us {games} good games. That doesn\'t get forgotten here.', 'Thank you for all of it. {City} got a good one.', 'I should have said it in person. You were a pro here every day.')
export const BYE_ME_DOOR = P('bye.me.door', 'It was business. If it ever makes sense, I\'d have you back.', 'I hated making that call. The door here stays open.', 'You were not the problem. I\'d like to do this again some day.')
export const BYE_ME_COLD = P('bye.me.cold', 'Good luck. We play you hard next time.', 'That\'s the business. All the best.', 'Good luck over there.')
export const BYE_RE_THANKS = P('bye.re.thanks', 'That means more than you think. See you out there.', 'Thanks. Showed it to my family. They still hate you a little.', 'Appreciate it. I\'ll tell the boys you said so.', 'Ok now I\'m sad. Thanks.')
export const BYE_RE_DOOR = P('bye.re.door', 'I\'ll remember you said that.', 'Careful. I have a good memory.', 'Good to know. My agent will love that one.')
export const BYE_RE_COLD = P('bye.re.cold', 'Yeah. Ok.', 'Wow. Alright.', 'Sure. See you when we play.')
export const FACE_OPEN = P('face.open',
  ['You guys on {day}. You told me "{said}" {when}. Going to say hello after I score.', { remembers: true }],
  ['See you {day}. I still have your message from {whenBare}. No mercy though.', { remembers: true }],
  ['{Day}. First time against you. You wrote "{said}". Hope you still think so after.', { remembers: true }],
)
export const FACE_ME_FUN = P('face.me.fun', 'Keep your head up. Our guys know all your moves.', 'Say hello before. After you won\'t want to.', 'We told the goalie about you. He laughed.')
export const FACE_ME_WARM = P('face.me.warm', 'Good to see you soon. The building will give you a hand.', 'I\'ll come down and find you. How\'s it over there?', 'Play well. Just not that well.')
export const FACE_RE_FUN = P('face.re.fun', 'Haha. We\'ll see.', 'Your goalie should worry.', 'That\'s the spirit. See you {day}.')
export const FACE_RE_WARM = P('face.re.warm', 'It\'s good here. Not the same. See you {day}.', 'Would like that.', 'Coffee is on you then.')
export const HI_ME = P('hi.me', 'How\'s life in {city}?', 'Saw your line. Treating you well over there?', 'No reason. How are you?')
export const HI_RE = P('hi.re', 'Good to hear from you. {Stat} so far, so they haven\'t sent me home.', 'All fine. {Stat}. The coffee was better at your place.', 'Can\'t complain. {Stat}. Say hi to the room.')

/* ═════════════ a promise that came true ═════════════ */

export const KEPT_OPEN = P('kept.open',
  'You said "{promise}" {when}. You did it. Just wanted to tell you I noticed.',
  'Not many guys do what they say in this league. You said "{promise}". Thanks.',
  '"{promise}". Your words. And here we are. Thank you.',
  'My dad asked if you kept your word. Told him yes. So, thanks.',
)
export const KEPT_ME_YOU = P('kept.me.you', 'You earned it. I only opened the door.', 'That was all you.', 'You did the hard part.')
export const KEPT_ME_MORE = P('kept.me.more', 'Good. Now I want more.', 'My half is done. Now show me yours.', 'Then we\'re even. Go win me some games.')
export const KEPT_RE = P('kept.re', 'Will do.', 'You\'ll get it.', 'Ok boss. See you at the rink.', 'Deal.')

/* ═════════════ agents ═════════════ */

export const ASK_ME = P('ask.me', 'What would it take to get {last} done?', 'Give me a number on {last}. No games.', 'Where is {last} on his next deal?', 'If we did something with {last} now, what does it look like?')
export const ASK_RE = P('ask.re',
  ['{Ask} a year, {years}. I won\'t waste your time with a higher one.', { combative: false }], ['We see it around {ask} for {years}. He likes it there, that helps you.', { combative: false }], ['{years} at {ask}. That\'s close to where it ends, not where it starts.', { combative: false }],
  ['{Ask}. {Years}. And that\'s before he has a big month.', { combative: true }], ['You know what these men get now. {Ask} for {years}.', { combative: true }], ['{Years}, {ask} per. Call me when you\'re sitting down.', { combative: true }],
)
export const ASK_ME_FAIR = P('ask.me.fair', 'That\'s a fair number. Let us get it on paper.', 'I can work with that.', 'Ok. We\'re close. I\'ll send something.')
export const ASK_ME_HIGH = P('ask.me.high', 'That\'s a lot. He has to come down.', 'I\'m not there. Not near there.', 'Try again with a number I can show the owner.')
export const ASK_ME_WAIT = P('ask.me.wait', 'Thanks. Let me think about it.', 'Ok. I\'ll come back to you.', 'Good to know. Nothing yet from my side.')
export const ASK_RE_FAIR = P('ask.re.fair', 'Good. I\'ll tell him tonight. He\'ll be happy to hear it.', 'That\'s how this should always go.', 'I\'ll keep my phone on.')
export const ASK_RE_HIGH = P('ask.re.high',
  ['I hear you. The number is the number, but we can talk about the years.', { combative: false }], ['Understood. He isn\'t going to be insulted, he knows how it works.', { combative: false }], ['Then make me an offer. I\'ll read it.', { combative: false }],
  ['Then somebody else will be there.', { combative: true }], ['Show the owner his last ten games. That\'s my answer.', { combative: true }], ['Fine. It won\'t be cheaper in the summer.', { combative: true }],
)
export const ASK_RE_WAIT = P('ask.re.wait', 'No problem. You know where I am.', 'Take your time. Not too much of it.', 'Sure. He\'s in no hurry this week.')

export const FA_CALL = P('fa.call',
  ['It\'s {agent}. I have {name} sitting at home with no contract. {Pos}, {age}. You\'re thin there and we both know it.', { why: 'need' }],
  ['{agent} here. Quick one. {name} is still out there and he\'d come to you. {Age} years old, {pos}. You need one.', { why: 'need' }],
  ['Have you got a minute? {agent}. I represent {name}. Everybody can see you\'re short a {pos}, and he has no team. That\'s the whole call.', { why: 'need' }],
  ['It\'s {agent}. I saw {hurtLast} went down. I have {name}, {pos}, no contract, and he skates every morning.', { why: 'hurt' }],
  ['{agent} here. Sorry about {hurtLast}. I don\'t like calling on days like this, but {name} is free and he\'s a {pos}.', { why: 'hurt' }],
  ['Have you got a minute? {agent}. You lost {hurtLast} and I have a {pos} with nothing to do. {name}. {Age}.', { why: 'hurt' }],
  ['It\'s {agent}. I count {bodies} on your side. I have {name}, {pos}, and he\'s ready to fly.', { why: 'thin' }],
  ['{agent} here. {Bodies}. That\'s all you have tonight if I read it right. {name} is a {pos} with no team.', { why: 'thin' }],
  ['Have you got a minute? {agent}. One more bad night and you\'re dressing the trainer. {Bodies}, and I have {name} at home.', { why: 'thin' }],
  ['It\'s {agent}. I went through your lineup last night. {name} is better than your last {pos} in it, and he\'s at home.', { why: 'better' }],
  ['{agent} here. {name}. {Pos}, {age}, no team. You have men dressing who aren\'t as good and I think you know who.', { why: 'better' }],
  ['Have you got a minute? {agent}. Nobody has signed {name} yet and I don\'t understand it. He\'d make your bottom of the lineup better tomorrow.', { why: 'better' }],
  ['It\'s {agent}. {name} is on the market and he\'d be in your lineup tomorrow. I thought I\'d save us both some time.', { why: 'july' }],
  ['{agent} here. {name}. {Pos}, {age}. He\'s better than the end of your lineup and he\'s listening to people this week.', { why: 'july' }],
  ['Busy day, I know. {agent}. {name}, {pos}. He hasn\'t signed anywhere yet. Do you want to be in on it?', { why: 'july' }],
)
export const FA_ME_NUMBER = P('fa.me.number', 'What does he want?', 'Give me the number first.', 'How much?')
export const FA_ME_WHY = P('fa.me.why', ['Why is he still at home?', { july: false }], ['If he\'s that good, why has nobody called?', { july: false }], ['What\'s wrong with him?', { july: false }],
  ['Why us?', { july: true }], ['How many of these calls have you made today?', { july: true }], ['What\'s the catch with him?', { july: true }],
)
export const FA_ME_NO = P('fa.me.no', 'We\'re fine there. Thanks for thinking of us.', 'Not for us. Good luck with him.', 'I have kids coming up in that spot. No.')
export const FA_RE_NUMBER = P('fa.re.number', ['{ask}, one year. That\'s a phone call, not a negotiation.', { july: false }], ['One year at {ask}. He wants a sweater, not a pension.', { july: false }], ['{ask}. For one year. You have spent more on worse.', { july: false }],
  ['{ask} a year, {years}. That\'s where he is today.', { july: true }], ['{Years} at {ask}. I didn\'t round it up for you.', { july: true }], ['{ask} per, {years}. If that\'s too much, better to say so now.', { july: true }],
)
export const FA_RE_WHY = P('fa.re.why', ['Because he asked for too much in July. That one is on me. He\'d sign for {ask} now.', { july: false }], ['He\'s {age}, that\'s why. Everybody wants a kid. {ask} and he\'s yours.', { july: false }], ['He waited for a better offer and it didn\'t come. It happens. It\'s {ask} today.', { july: false }],
  ['You\'d play him and he wants to play. {ask}, {years}. There is no catch.', { july: true }], ['He\'s {age} and he wants to know where he lives in October. {ask} for {years}.', { july: true }], ['It\'s July. I call everybody who could use a {pos}. {ask}, {years}.', { july: true }],
)
export const FA_RE_NO = P('fa.re.no', 'Fair enough. You picked up, half of them don\'t.', 'Alright. I had to ask.', 'Ok. You have my number.')
export const FA_ME_YES = P('fa.me.yes', 'Tell him I\'m interested. I\'ll look at it today.', 'Ok. Hold him for me a couple of days.', 'I can live with that. Let me look at my roster.')
export const FA_ME_LATER = P('fa.me.later', 'Too much for a man with no team.', 'I\'ll pass at that price.', 'No. Call me if it changes.')
export const FA_RE_YES = P('fa.re.yes', 'I\'ll tell him to keep his skates sharp.', 'You won\'t regret that. He\'s on your free agent list.', 'Good. Don\'t wait too long, I\'m still dialing.')
export const FA_RE_LATER = P('fa.re.later', 'It won\'t change. But fine.', 'Then I call the next one. No hard feelings.', 'He\'s worth it. Your choice.')

/* ═════════════ rival general managers ═════════════ */

export const FEEL_CALL = P('feel.call',
  ...v('shark', '{gmName}, {club}. I\'ll be quick. {name}. Talk to me.', 'It\'s {gmName}. I want {last}. You want something too. Everybody does.', '{gmName} here. I\'ve had {last} on my board all week. What are we doing?'),
  ...v('stone', '{gmName}. I do not call often. {name}. Is he available?', 'It is {gmName} in {city}. One question. {last}.', '{gmName} here. We are looking for {need}. I thought of {last}.'),
  ...v('straight', 'Hi, it\'s {gmName} from {club}. We need {need}, and {last} would fit. Is it worth talking about?', '{gmName} here. I won\'t dance around it. Would you ever move {name}?', 'It\'s {gmName}. I\'m looking for {need}. If {last} is off limits, tell me and we talk about the weather.'),
)
export const FEEL_ME_PAPER = P('feel.me.paper', 'Everything has a price. Put it on paper.', 'Send me your best offer. In writing.', 'I listen to everybody. What have you got?')
export const FEEL_ME_WHO = P('feel.me.who', 'Who else knows you\'re asking?', 'Before anything else. Who else have you told?', 'Who else is in on this? I don\'t want to read about it tomorrow.')
export const FEEL_ME_NO = P('feel.me.no', 'He isn\'t going anywhere.', 'No. Not him.', 'Good player, is he not? No.')
export const FEEL_RE_PAPER_YES = P('feel.re.paper',
  ...v('shark', 'It\'s on your desk. That one is good today, not next week.', 'Sent. Read it twice before you say no.', 'Done. You\'ll like the first line.'),
  ...v('stone', 'You have it now. I do not have a second one in the drawer.', 'Sent. That is my offer.', 'It is there. Take your time with it.'),
  ...v('straight', 'I just sent it over. I tried to make it fair.', 'It\'s with you now. Have a look and call me either way.', 'Sent. If something in there bothers you, tell me.'),
)
export const FEEL_RE_PAPER_NO = P('feel.re.none',
  ...v('shark', 'I ran it. At his price I\'d be robbing myself.', 'I can\'t get to what you\'ll want. Forget I called.', 'My people say no at that price. They\'re wrong, but they say no.'),
  ...v('stone', 'We looked. We can not match his value. That is all.', 'No. Not at what he costs.', 'I do not have the pieces. Thank you for the time.'),
  ...v('straight', 'I went through my roster and I don\'t have a fair offer. Sorry to bother you.', 'I\'d only insult you with what I can give. Let us leave it.', 'We can\'t make it work on our side. Thanks for listening.'),
)
export const FEEL_RE_WHO = P('feel.re.who',
  ['Me and my assistant. It stays there.', { tight: true }], ['Nobody. I called you from the car.', { tight: true }], ['Only me. I don\'t talk to writers.', { tight: true }],
  ['My staff. The usual people.', { tight: false }], ['You know how it is. A few people were in the room.', { tight: false }], ['Nobody important.', { tight: false }],
)
export const FEEL_RE_NO = P('feel.re.no',
  ...v('shark', 'Everybody has a number. You\'ll call me.', 'For now. I\'ll ask again.', 'Your loss. Say hi to him.'),
  ...v('stone', 'Understood.', 'Clear answer. Good.', 'Fine. Thank you.'),
  ...v('straight', 'I\'d say the same. Had to ask.', 'Fair. If it ever changes, call me first.', 'No problem. Good luck this week.'),
)
export const FEEL_AGMLINE = P('feel.agm', '{gmName} from {club} called about {last}. I told him he isn\'t on the block and to go through you if he\'s serious.', 'Took a call for you. {gmName}, {club}, asking on {last}. I said no and thanked him.', '{club} rang about {last}. {gmName} was fishing. I gave him nothing.')
export const RIB_OPEN = P('rib.open',
  ['{us}-{them}. I turned it off in the third. Enjoy it.', { won: true }], ['You could have stopped at {less}. {us}-{them} is just rude.', { won: true }], ['My coach isn\'t speaking to anyone after {us}-{them}. Well played.', { won: true }], ['{us}-{them}. My owner called me twice. Thanks for that.', { won: true }],
  ['{them}-{us}. I\'d say sorry but I slept very well.', { won: false }], ['That was fun the other night. {them}-{us}. For me.', { won: false }], ['{them}-{us}. If you want to sell anything now, I\'m at my desk.', { won: false }], ['Don\'t take {them}-{us} too hard. We had bounces. A few.', { won: false }],
)
export const RIB_ME_JOKE = P('rib.me.joke', ['We were being polite. Wait for the next one.', { won: true }], ['Tell your goalie we said thank you.', { won: true }], ['I have it on in the office right now.', { won: true }], ['Frame it. You won\'t get another.', { won: false }], ['We felt sorry for you. Never again.', { won: false }], ['My intern was coaching.', { won: false }],
  ['{us}-{them} has a nice ring to it. I may get it printed.', { won: true }], ['Send me the bill for your goalie\'s therapy.', { won: true }], ['I thought {city} played with five men too?', { won: true }],
  ['Your guys can score {them}. Who knew.', { won: false }], ['We left our legs in the hotel. Did housekeeping find them?', { won: false }], ['Save some for the playoffs. You\'ll want them back.', { won: false }],
)
export const RIB_ME_CLASS = P('rib.me.class', 'It evens out. Good luck the rest of the way.', 'Your team works. I wouldn\'t worry.', 'One night. We both know that.', 'You\'ve built something decent in {city}. Nights like that happen.', 'Next time it goes the other way. It always does.', 'Forget the score. Good to hear from you.')
export const RIB_ME_COLD = P('rib.me.cold', 'I\'m working. Is there anything else?', 'Is this a trade call or not?', 'Do you text everybody after games?', 'I don\'t do this after games. Good night.', 'Was there a question in there?', 'Save it for somebody in {city}.')
export const RIB_RE_JOKE = P('rib.re.joke', 'Ha. Next one is mine.', 'I\'m saving this message.', 'You\'re lucky I like you.', 'Dinner is on you in {city}.')
export const RIB_RE_CLASS = P('rib.re.class', 'Same to you. Call me if you\'re ever selling.', 'Classy. Annoying, but classy.', 'True. Talk soon.')
export const RIB_RE_COLD = P('rib.re.cold', 'Wow. Ok.', 'Noted.', 'Forget it.')
export const LOOK_OPEN = P('look.open',
  '{theirs} has {theirStat} for us since the trade. I see {ours} has {ourStat} for you. Still happy?',
  'I was looking at our deal again. {ours}: {ourStat} with you. {theirs}: {theirStat} here. Who won?',
  'My owner asked about the trade today. {theirs}, {theirStat}. I said ask me in the spring. What do you tell yours?',
)
export const LOOK_ME_HAPPY = P('look.me.happy', 'I\'d do it again tomorrow.', 'Both of us got what we needed. That\'s a good trade.', 'Happy here. You?')
export const LOOK_ME_WON = P('look.me.won', 'I think you owe me a pick.', 'Between us? I robbed you.', 'Don\'t look at it too long. It only hurts.')
export const LOOK_ME_MISS = P('look.me.miss', 'Honestly, I miss {theirs}.', 'You got the better of me. This time.', 'Ask me on a good day. Today I want {theirs} back.')
export const LOOK_RE_HAPPY = P('look.re.happy', 'Same. Let us do another one some day.', 'Then nobody has to be fired. Good.', 'Agreed. I like deals like that.')
export const LOOK_RE_WON = P('look.re.won',
  ['Ha. I\'ll get it back from you.', { warm: true }], ['Enjoy it. I remember these things.', { warm: true }], ['You\'re a thief and I respect that.', { warm: true }],
  ['We\'ll see in two years.', { warm: false }], ['Is that so.', { warm: false }], ['I\'ll remember that next time you call.', { warm: false }],
)
export const LOOK_RE_MISS = P('look.re.miss', 'Not for sale. But that\'s nice to hear.', 'I\'ll tell him you said so.', 'Honest man. I\'ll buy you a beer for that.')
export const SOUND_ME = P('sound.me', 'Quick one. What are you looking for these days?', 'What does your team need? Maybe I have it.', 'Anyone on your side I should ask about?', 'Are you buying or selling?',
  'What\'s missing in {city}?', 'If you could fix one thing on your roster tomorrow, what is it?', 'Making my round of calls. Where are you short?', 'What are the {club} shopping for?',
  'Is there a spot in your lineup that keeps you up at night?', 'No offer yet, only a question. What would help you most?', 'Who in {city} could use a new address?', 'I\'m looking at my roster and thinking of yours. What do you need?',
)
export const SOUND_RE = P('sound.re',
  ...v('shark', '{Need}. Yesterday. What have you got?', 'I buy {need} and I don\'t haggle long. Bring me a name.', '{Need}. If you have that, stop texting and call.', 'You know what I want. {Need}.', '{Need}, and I\'m willing to overpay a little. A little.', 'Same as every good team. {Need}.'),
  ...v('stone', '{Need}. That is the list.', 'We could use {need}. No hurry.', 'Looking at {need}. Nothing else.', '{Need}. We can wait until the price is right.', 'Our scouts say {need}. I agree with them.', 'For now, {need}.'),
  ...v('straight', 'Honestly, {need}. We have been thin there for a while.', '{Need} would help us most. And you?', 'If you have {need} to spare, I\'m listening.', 'My coach asks me for {need} every morning.', 'We\'d be a better team with {need}. No secret.', '{Need}, if I\'m honest. The rest I can live with.'),
)
export const SOUND_RE_MOVE = P('sound.move', 'We want {need}. I\'d move {mover} for the right thing.', 'Looking for {need}. And {mover} can be had, since you ask.', '{Need}. Between us, {mover} isn\'t untouchable.', 'Bring me {need} and we can talk about {mover}.', 'We\'re after {need}. Ask me about {mover} some time.', 'My list is short: {need}. And I\'d listen on {mover}. That stays here.', 'You first? Fine. {Need}. {mover} could go the other way.')
export const SOUND_RE_COLD = P('sound.cold', 'We\'re happy with our group.', 'Nothing for you at the moment.', 'I\'ll call you if that changes.', 'We\'re staying quiet for now.')
export const SOUND_ME_THANKS = P('sound.me.thanks', 'Good to know. That stays with me.', 'Thanks. I\'ll look at my side.', ['Understood. Not a word to anyone about {mover}.', { hasMover: true }],
  '{Need}. Ok, I wrote it down.', 'Clear. If I hear of {need} somewhere, I\'ll think of you.', 'So {need}. You and half the league.', 'Fair. I don\'t have {need} lying around, but now I know.', 'Thanks for being straight with me.', 'That helps. I\'ll keep {city} in mind.',
  ['{mover}, huh. I\'ll sleep on that.', { hasMover: true }], ['I didn\'t expect to hear {mover}. Thanks for telling me.', { hasMover: true }], ['I know {mover}. That one I have to think about.', { hasMover: true }], ['{mover} is a name I like. Let me think.', { hasMover: true }],
)
export const SOUND_ME_GIVE = P('sound.me.give', 'I might have something there. Give me a few days.', 'Let me look at who I can spare.', 'I\'ll send you something if I can make it work.',
  '{Need}? I may be able to help with that.', 'I can think of a man of mine for that. Let me run the numbers.', 'You need {need}, I need a thing or two. We should talk.', 'Let me see what {need} would cost me.', 'There could be a deal in this. I\'ll put something together.',
  ['What if we started with {mover} and worked from there?', { hasMover: true }], ['{mover} for the right man of mine. I could see that.', { hasMover: true }], ['Keep {mover} on your side of the table until you hear from me.', { hasMover: true }],
)
export const SOUND_RE_THANKS = P('sound.re.thanks', 'Appreciate that.', 'Good. Talk soon.', 'You know where I am.', 'Ok. I\'ll keep an eye on the phone.', 'Good talk. Rare in this league.', 'Same goes for you. If you need something, ask.', 'Fine. Say hi to your coach.', 'Deal.',
  'Ok. Ball is on your side now.', 'Thanks for asking. Not many do.', 'I\'ll be around.', 'Good. Now let me get back to my coffee.', 'Understood. Safe travels this week.', 'Alright. Call before you text next time, I\'m old.', 'That\'s fair.', 'You too. Good luck out there.')

/* ═════════════ the coach ═════════════ */

export const TIRED_OPEN = P('tired.open',
  '{name} is running on fumes. I\'d give him a night off. Your call, he\'s your money.',
  'I don\'t like how {last} looks. Heavy legs. I can sit him one game or ride him. What do you want?',
  '{last} is gassed. If he sits one now I think we get him back. If you want him in, he\'s in.',
  'Medical says {last} is tired. He says he isn\'t. I believe medical.',
)
export const TIRED_ME_SIT = P('tired.me.sit', 'Sit him one. Tell him it comes from me.', 'Give him the night. He\'ll thank us in spring.', 'Rest him. One game.')
export const TIRED_ME_PLAY = P('tired.me.play', 'We need the points. He plays.', 'Keep him in. Watch his minutes.', 'Not now. He plays.')
export const TIRED_ME_YOURS = P('tired.me.yours', 'Your bench, your call.', 'You see him every day. You decide.', 'I trust your eyes on that one.')
export const TIRED_RE_SIT = P('tired.re.sit', 'Good. He\'ll complain. I\'ll survive.', 'Done. He sits the next one.', 'Right call. I\'ll talk to him in the morning.')
export const TIRED_RE_PLAY = P('tired.re.play', 'Ok. I\'ll shorten his shifts where I can.', 'You got it. He\'ll like that answer more than I do.', 'Fine. He\'s in.')
export const TIRED_RE_YOURS = P('tired.re.yours', 'Then I play it by feel. Thanks.', 'Appreciate that. I\'ll see how the morning skate goes.', 'Ok. I\'ll keep him in and watch him.')
export const ROOM_ME = P('room.me', 'How\'s the room?', 'What do I not know about the room right now?', 'Anyone I should talk to down there?')
export const ROOM_RE = P('room.re',
  ['The room is good. Loud. {lowName} is the quiet one, you might talk to him.', { room: 'good', low: true }], ['They like each other. That\'s half of it. {lowName} is a bit down though.', { room: 'good', low: true }], ['Good mood in there. Only {lowName} isn\'t smiling.', { room: 'good', low: true }],
  ['Fine. Not great. {lowName} is the one I\'d talk to.', { room: 'ok', low: true }], ['It\'s ok. {lowName} goes home right after practice. Something is there.', { room: 'ok', low: true }], ['Normal. A bit tired of each other. Keep an eye on {lowName}.', { room: 'ok', low: true }],
  ['Not good. It starts with {lowName}, and it isn\'t only him.', { room: 'bad', low: true }], ['Quiet. Bad quiet. Talk to {lowName} first.', { room: 'bad', low: true }], ['I\'ve had better rooms. {lowName} is the unhappiest one in it.', { room: 'bad', low: true }],
  ['No complaints. Really. Leave it alone.', { room: 'good' }], ['The best I\'ve had it. I\'m not touching anything.', { room: 'good' }], ['Good. They stay for lunch without being asked.', { room: 'good' }],
  ['Fine. Win two and it\'s great.', { room: 'ok' }], ['Normal room. Nobody at your door this week.', { room: 'ok' }], ['Nothing to report. That\'s good news.', { room: 'ok' }],
  ['Heavy. We need a win more than a speech.', { room: 'bad' }], ['It isn\'t nice in there right now.', { room: 'bad' }], ['They\'re down. All of them, a little.', { room: 'bad' }],
)
export const ROOM_ME_DINNER = P('room.me.dinner', 'Take them for dinner on the road. The club pays.', 'Book a proper dinner for the whole team. Send me the bill.', 'Get everyone out together this week. My treat.')
export const ROOM_ME_THANKS = P('room.me.thanks', 'Good. Keep me posted.', 'Thanks. That helps.', 'Ok. My door is open if it changes.')
export const ROOM_RE_DINNER = P('room.re.dinner', 'They\'ll order the most expensive thing on the menu. You know that.', 'That will do more than my next three meetings.', 'Done. I\'ll keep the receipts.')
export const ROOM_RE_THANKS = P('room.re.thanks', 'Will do.', 'Always.', 'Ok. See you at the rink.')

/* ═════════════ the scouts ═════════════ */

export const KID_OPEN = P('kid.open',
  'I\'m at the rink. {name}, {club}. {Reason}',
  'Write this down: {name}. {Pos}, {age}, {club}. {Reason}',
  'Cold rink, bad coffee, good player. {name}, {club}. {Reason}',
  'You want to hear when I like one. {name}, {club}. {Reason}',
  '{name}. I\'d go back tomorrow to see him again. {Reason}',
  'Have you heard of {name}? {Pos}, {club}. {Reason}',
  'Quiet rink tonight. One of them could play. {name}, {club}. {Reason}',
  '{name}, {age}, {club}. I like him more than I thought I would. {Reason}',
  'I stayed at the rink to the last whistle for {name}, {club}. {Reason}',
  'Put {name} in your notebook. {Reason} {Pos}, {club}.',
  'There is a {pos} at {club} I want you to know about. {name}. {Reason}',
  'I went to {club} for somebody else and wrote down {name}. {Reason}',
  '{Reason} That\'s {name}, {pos}, {club}.',
)
export const KID_ASK = P('kid.ask', 'Who should I know about?', 'Who do you like that nobody else talks about?', 'Give me one name.')
export const KID_RE_FULL = P('kid.re.full', 'Your list is full. Take somebody off it and he goes on.', 'No room on the list. Drop a name and tell me.', 'I would, but the list is full. Who comes off?')
export const KID_DOUBT = P('kid.doubt',
  ['He\'s a step slow.', { lens: 'skating' }], ['The first three strides worry me.', { lens: 'skating' }], ['He gets there late. Smart, but late.', { lens: 'skating' }],
  ['He takes shifts off.', { lens: 'compete' }], ['Some nights you look for him and he isn\'t there.', { lens: 'compete' }], ['He doesn\'t like the corners much.', { lens: 'compete' }],
  ['He gets lost without the puck.', { lens: 'sense' }], ['He plays every shift like the first one. No plan.', { lens: 'sense' }], ['He chases. A lot.', { lens: 'sense' }],
  ['He isn\'t big.', { lens: 'size' }], ['He gets pushed around by men.', { lens: 'size' }], ['He needs to eat. All summer.', { lens: 'size' }],
  ['The hands are ordinary.', { lens: 'skill' }], ['He won\'t score much.', { lens: 'skill' }], ['The puck bounces off him now and then.', { lens: 'skill' }],
)
export const KID_ME_FOLLOW = P('kid.me.follow', 'Stay on him. I want to see more.', 'Put him on the list. Go again.', 'Good. Follow him.')
export const KID_ME_WHY = P('kid.me.why', 'What do you not like about him?', 'And the bad part?', 'What would keep you from drafting him?')
export const KID_ME_PASS = P('kid.me.pass', 'We have enough of those. Keep looking.', 'Not for us. What else is there?', 'I\'ll pass on that one.')
export const KID_RE_FOLLOW = P('kid.re.follow', 'Good. I already know where I sit next time.', 'He\'s on the list. I\'ll send you the reports.', 'You won\'t be sorry. Well, probably not.')
export const KID_RE_WHY = P('kid.re.why', '{Doubt} That\'s my worry. I\'d still take him.', '{Doubt} Nobody is perfect at {age}.', 'Fair question. {Doubt}')
export const KID_RE_PASS = P('kid.re.pass', 'Ok. I\'ll remind you in five years.', 'Your call. I liked him.', 'Fine. Two more rinks this week.')

/* ═════════════ the owner ═════════════ */

export const OWNWIN_OPEN = P('ownwin.open',
  '{Streak} in a row. I am wearing the same tie until it ends.',
  'My wife asked why I am in a good mood. I told her: {streak} straight.',
  '{Streak} wins in a row. I do not want to say anything. I am saying it anyway. Well done.',
  'People stop me in the street again. {Streak} straight. Keep going.',
)
export const OWNLOSS_OPEN = P('ownloss.open',
  '{Streak} losses. I do not read the papers but people read them to me.',
  'I watched all of it again. {Streak} in a row. Tell me something.',
  '{Streak} straight. What am I missing?',
  'I promised myself not to text after losses. That is {streak} now.',
)
export const OWNWIN_ME_SHARE = P('ownwin.me.share', 'That is the players and the coach. Tell them, not me.', 'Come down to the room and tell them yourself.', 'The coach deserves that message more than I do.')
export const OWNWIN_ME_HUMBLE = P('ownwin.me.calm', 'Thank you. It is a long season.', 'Enjoy it. We lose again some day.', 'Good stretch. We still have work to do.')
export const OWNWIN_ME_BIG = P('ownwin.me.big', 'Get used to it.', 'This is what I told you when you hired me.', 'Order a second tie. We are not done.')
export const OWNWIN_RE_SHARE = P('ownwin.re.share', 'I will. Good answer.', 'You are right. I am coming down tomorrow.', 'I will send something to the room.')
export const OWNWIN_RE_HUMBLE = P('ownwin.re.calm', 'Spoken like a man who has seen April.', 'Let me have this one week.', 'Fine. I will be calm. Inside.')
export const OWNWIN_RE_BIG = P('ownwin.re.big', 'I like that. I will also remember it.', 'Good. Then I expect it.', 'Ha. Do not make me quote you.')
export const OWNLOSS_ME_PLAN = P('ownloss.me.plan', 'It is my job and I am on it. You will see changes in the lineup, not in the plan.', 'I see it too. We fix it with this group first.', 'We are working on it every day. Give me two weeks.')
export const OWNLOSS_ME_BLAME = P('ownloss.me.blame', 'Ask the coach. I gave him a good team.', 'The bench has to find answers. I can not skate for them.', 'We have had injuries and bad bounces. What do you want me to do?')
export const OWNLOSS_ME_OWN = P('ownloss.me.own', 'That is on me. I built it.', 'Be angry with me, not with them.', 'My team, my fault. I will turn it around.')
export const OWNLOSS_RE_PLAN = P('ownloss.re.plan', 'Two weeks then.', 'Good. That is what I wanted to hear.', 'I will hold you to that.')
export const OWNLOSS_RE_BLAME = P('ownloss.re.blame', 'I did not hire you to point.', 'Hm. I expected a different answer.', 'I see.')
export const OWNLOSS_RE_OWN = P('ownloss.re.own', 'Few people say that to me. Fix it.', 'I respect that. I respect wins more.', 'Alright. Go to work.')
export const HOW_ME = P('how.me', 'Checking in. Are you happy with where we are?', 'Anything on your mind about the club?', 'How do you see it from up there?')
export const HOW_RE = P('how.re',
  ['Very happy. Do not change anything.', { mood: 'high' }], ['I sleep well. That should tell you something.', { mood: 'high' }], ['You have my full support. Use it.', { mood: 'high' }],
  ['It is ok. I want {mandate}. You know that.', { mood: 'mid' }], ['I am patient. I am not asleep.', { mood: 'mid' }], ['Neither happy nor angry. Get me {mandate}.', { mood: 'mid' }],
  ['No. And you know why.', { mood: 'low' }], ['I expected {mandate}. I do not see it yet.', { mood: 'low' }], ['Honestly? People ask me about you now. I do not like that question.', { mood: 'low' }],
)

/* ═════════════ the staff group ═════════════ */

export const SKID_COACH = P('skid.coach', '{Streak} straight. I\'ll take it before anyone gives it to me.', 'Ok. {Streak} in a row. Ideas?', '{Streak} losses. They haven\'t quit on us. I\'d tell you.', 'Nobody slept I guess. {Streak} straight.')
export const SKID_AGM = P('skid.agm', 'I can make some calls if we want to shake it up.', 'We have played {games} games. This happens to every team once.', 'I wouldn\'t touch the roster over one bad week.', 'For the record: {place}. It isn\'t the end of the world.')
export const SKID_COACH2 = P('skid.coach2', 'They need a day off or a kick. I can do either.', 'Legs or head. I\'m not sure which one it is.', 'I can skate them hard tomorrow or leave them home.')
export const SKID_ME_REST = P('skid.me.rest', 'Give them a day off. No rink, no video.', 'Everybody stays home tomorrow. Kids, dogs, sleep.', 'Rest. I want them hungry, not tired.')
export const SKID_ME_WORK = P('skid.me.work', 'Hard practice. Our own end, all of it.', 'Back to defending. Until they\'re sick of it.', 'Work. Start from our own net.')
export const SKID_ME_CALM = P('skid.me.calm', 'We change nothing. It turns.', 'Same plan. No panic in this chat please.', 'I like this group. Stay with it.')
export const SKID_RE_REST = P('skid.re.rest', 'I\'ll tell them. Somebody will come to the rink anyway.', 'They\'ll love you. For one day.', 'Good. I could use one too.')
export const SKID_RE_WORK = P('skid.re.work', 'Bag skate it is. I\'ll bring the whistle.', 'Good. That\'s what I wanted to hear.', 'They\'ll hate us both. Good.')
export const SKID_RE_CALM = P('skid.re.calm', 'Ok. Thank you. That helps, honestly.', 'Copy. I\'ll tell them that came from you.', 'Good. Calm at the top, calm on the bench.')
export const DOWN_AGM = P('down.agm', 'So. {name}, {left}. That\'s a hole.', 'Got the report. {name} is out {left}.', '{name}: {left}. I hoped it was less.')
export const DOWN_COACH = P('down.coach', 'I can move people around. I can\'t move people into {last}.', 'We played before him and we play without him. It just costs more.', 'Give me a day with the lines.')
export const DOWN_ME_NEXT = P('down.me.next', 'Next man up. Somebody in that room wants those minutes.', 'We have people. Let them show it.', 'No excuses. This is a chance for somebody.')
export const DOWN_ME_MARKET = P('down.me.market', 'Find out who is available. Quietly.', 'I\'ll look at the market. Give me names.', 'Start a list. Someone who can help now.')
export const DOWN_ME_HIM = P('down.me.him', 'First, how\'s he? Somebody go see him.', 'I\'m calling him tonight. Then we talk hockey.', 'Someone drive him home today. Hockey can wait an hour.')
export const DOWN_RE_NEXT = P('down.re.next', 'I\'ll say exactly that in the room.', 'I know who I want to see there.', 'Good. They\'ll like that.')
export const DOWN_RE_MARKET = P('down.re.market', 'On it. The trade desk is open on my side.', 'I\'ll have names tomorrow. They won\'t be cheap.', 'Ok. Everybody knows we\'re short, so expect prices.')
export const DOWN_RE_HIM = P('down.re.him', 'I\'m with him now. He says thanks.', 'Good. I\'ll go by after practice.', 'He\'ll like that. So will the others.')

/* ═════════════ home ═════════════ */

export const NEPH_OPEN = P('neph.open',
  'did you see {last}?? {Line}!!',
  '{last} is the best player on your team. {Line}. I\'m just saying',
  'I told everyone at school {last} would do that. {Line}!!!',
  'can you tell {last} my name. he had {line}',
)
export const NEPH_ME_SIGN = P('neph.me.sign', 'He\'s signing a stick for you as we speak.', 'I told him about you. There is a puck in the mail.', 'Come to a game. I\'ll show you his stall.')
export const NEPH_ME_SCHOOL = P('neph.me.school', 'I saw it! Now do your homework.', 'Yes. Bed. It\'s late.', 'He practises every day. Do you?')
export const NEPH_ME_BUSY = P('neph.me.busy', 'At work, talk later.', 'Busy. Say hi to your mom.', 'Yes. Good game.')
export const NEPH_RE_SIGN = P('neph.re.sign', 'WHAT', 'you\'re the best ever', 'no way no way no way', 'I\'m never washing it')
export const NEPH_RE_SCHOOL = P('neph.re.school', 'boring', 'ok fine', 'you sound like mom')
export const NEPH_RE_BUSY = P('neph.re.busy', 'ok', 'k', 'you\'re always busy')
export const FAVGONE_OPEN = P('favgone.open', 'you traded {last}', 'why did you trade {last}. he was MY player', 'mom said it\'s your job but why {last}', 'I have his sweater. what do I do with it now')
export const FAVGONE_ME_TRUE = P('favgone.me.true', 'I know. I\'m sorry. We needed something else, and I had to choose.', 'It was hard for me too. Sometimes a trade helps the team and still hurts.', 'You can keep liking him. I still do.')
export const FAVGONE_ME_NEW = P('favgone.me.new', 'Wait until you see {newFav}. I\'ll get you his sweater.', 'Give {newFav} a chance. Trust me.', 'I think {newFav} is your next one.')
export const FAVGONE_ME_BIZ = P('favgone.me.biz', 'That\'s hockey, buddy.', 'It\'s a business.', 'You\'ll understand when you\'re older.')
export const FAVGONE_RE_TRUE = P('favgone.re.true', 'ok. can I still wear it', 'ok. thank you for telling me', 'I hope he scores but not against us')
export const FAVGONE_RE_NEW = P('favgone.re.new', '{newFav} is ok I guess', 'can he sign it', 'fine. but if you trade him too I\'m done')
export const FAVGONE_RE_BIZ = P('favgone.re.biz', 'I hate business', 'ok', 'mom says you should call')
export const MOM_OPEN = P('mom.open',
  ['I put a plate aside for you at Christmas. In case.', { when: 'xmas' }], ['Are you coming for Christmas or is there a game again?', { when: 'xmas' }], ['Your father already asked what time you\'re here on the 25th.', { when: 'xmas' }],
  ['I watched the last game. You looked tired on television.', { when: 'any', playing: true }], ['Your father says the power play is too slow. I said I would pass it on.', { when: 'any', playing: true }], ['I had the game on until the end. It was so late. When do you sleep?', { when: 'any', playing: true }], ['You haven\'t called in a while. I\'m not saying anything.', { when: 'any' }], ['The neighbour asked about the team again. I said I only know what\'s in the news.', { when: 'any' }], ['Do you eat? Real food?', { when: 'any' }],
)
export const MOM_ME_CALL = P('mom.me.call', 'Calling you now, mom.', 'Tonight at eight. I promise.', 'You\'re right. Pick up, I\'m dialing.')
export const MOM_ME_COME = P('mom.me.come', 'I\'ll come by. Keep the plate warm.', 'I\'ll be there. Even if it\'s late.', 'Sunday. I bring dessert.')
export const MOM_ME_WORK = P('mom.me.work', 'Crazy week. Soon.', 'Work, mom. I\'ll call.', 'Let me get through this week. Ok?')
export const MOM_RE_CALL = P('mom.re.call', 'That was nice. Eat something green tonight.', 'Good. Now I can sleep.', 'You sounded better at the end than at the start.')
export const MOM_RE_COME = P('mom.re.come', 'I\'ll make the thing you like.', 'Then I need to go shopping.', 'Good. Your father pretends he doesn\'t care.')
export const MOM_RE_WORK = P('mom.re.work', 'I know. It\'s always a crazy week.', 'Alright. I\'m here.', 'Ok. Eat something.')
export const HOME_ME = P('home.me', 'Hi mom. Just checking in.', 'How\'s everybody at home?', 'I have ten minutes. How are you?')
export const HOME_RE = P('home.re', 'All good here. You didn\'t have to call. I\'m glad you did.', 'Your nephew talks about nothing but your team.', 'Fine, fine. Your father says fix the power play.', 'We\'re well. I watch every game, you know. Even the late ones.')

/* ═════════════ the old friend ═════════════ */

export const OLD_OPEN = P('old.open',
  'Day {days} of not being a hockey player. I made breakfast. For no reason at all.',
  'I miss the bus. Can you believe that? The BUS.',
  'Watched your last game from the couch. I had a lot to say. Nobody was listening.',
  'The mailman asked me what I injured. Nothing. I just live here now.',
  'I drove to the rink this morning. Out of habit. Turned around in the parking lot.',
)
export const OLD_ME_COME = P('old.me.come', 'Come skate with us. The room would love it.', 'You have a seat upstairs any night you want.', 'Next time don\'t turn around. Come in.')
export const OLD_ME_JOKE = P('old.me.joke', 'Our fourth line could use you. Don\'t tempt me.', 'You were slower than that couch by the end.', 'Send me your breakfast. I\'ll scout it.')
export const OLD_ME_SHORT = P('old.me.short', 'Good to hear from you. Bit busy today.', 'Ha. Enjoy it.', 'Talk soon.')
export const OLD_RE_COME = P('old.re.come', 'Don\'t say that twice. I still have my gear in the car.', 'I\'ll be there. Tell {capt} to get out of my stall.', 'You mean that? Ok. Ok, I\'m coming.')
export const OLD_RE_JOKE = P('old.re.joke', 'There he is.', 'I had one more year in me and you know it.', 'I\'m going to print that and hang it up.')
export const OLD_RE_SHORT = P('old.re.short', 'Sure. Good luck this week.', 'Ok boss.', 'No problem.')

/* ═════════════ nobody answered ═════════════ */

export const LATE_ME = P('late.me', 'You called. What can I do for you?', 'Sorry, I missed you. What\'s up?', 'Calling you back. I have a minute now.')
export const LETGO_GM = P('letgo.gm', 'Tried you. Call me back when you have a minute.', 'Missed you. It\'s about one of yours. I\'m around until {until}.', 'No answer. Fine. I try somebody else after {until}.')
export const LETGO_AGENT = P('letgo.agent', 'Tried to reach you. I have a player for you. Call me before {until}.', 'You\'re busy, I get it. {last} won\'t wait past {until}.', 'It\'s {agent}. Call me. I think you want this one.')
export const GONE_GM = P('gone.gm', 'Never mind {last}. I went another way.', 'You didn\'t call back. It\'s off the table.', 'Too late. We moved on.')
export const GONE_AGENT = P('gone.agent', 'I stopped waiting for your call. Next time pick up.', 'Forget {last}. I\'m talking to other people now.', 'No answer is an answer. Ok.')

/* ═════════════ the reason is gone: one last word ═════════════ */

export const OVER_HURT = P('over.hurt',
  ...v('quiet', 'They cleared me. Good to be back.', 'Doctor signed the paper. I can play.', 'Back in the room. Thanks for everything.'),
  ...v('loud', 'I\'M BACK. Somebody tell the coach.', 'Free at last. Give my seat upstairs to somebody boring.', 'Cleared!! Tell everybody to pass me the puck.'),
  ...v('dry', 'They let me out. The popcorn upstairs was fine.', 'Cleared to play. My couch will miss me.', 'The trainer and I are finished with each other.'),
)
export const OVER_TIRED = P('over.tired', 'Forget what I said about {last}. The rest did it, he looks fine.', 'Never mind {last}. He jumped around this morning like a kid.', '{last} got his legs back. No need for an answer.')
export const OVER_SHUT = P('over.shut',
  ...v('shark', 'Window\'s closed. You missed a good one.', 'Too late for both of us. The window is shut.', 'And that\'s the window. I\'ll be back when it opens.'),
  ...v('stone', 'The window is closed. Another time.', 'No more trades now. That settles it.', 'It is too late for a deal. Good luck.'),
  ...v('straight', 'Trades are closed, so that\'s that. We\'ll pick it up when it opens again.', 'Well, the window shut on us. Next time.', 'Too late to do anything now. No harm done.'),
)
export const OVER_FEELHURT = P('over.feelhurt',
  ...v('shark', 'Saw {last} got hurt. I\'ll pass for now.', 'Heard about {last}. Call me when he skates.', '{last} is hurt, so I\'m out. Bad luck for you.'),
  ...v('stone', '{last} is injured. I withdraw the question.', 'I read about {last}. We look elsewhere.', 'With {last} hurt there is nothing to discuss.'),
  ...v('straight', 'Sorry about {last}. Forget my call, get him healthy.', 'I heard about {last}. Let us leave it there. Hope it isn\'t bad.', 'Tough news on {last}. We\'ll talk another time.'),
)
export const OVER_FA = P('over.fa', '{last} signed with {newClub}. You can cross him off.', 'For your files: {last} is with {newClub} now.', '{newClub} got {last}. Next time pick up a bit faster.')
export const OVER_ASK = P('over.ask', '{last} signed, so that question is answered. Pleasure.', 'It\'s signed. {last} is happy, I\'m happy.', 'Ink is dry on {last}. We don\'t need the rest of this chat.')
export const OVER_SKID = P('over.skid', 'We won one. I\'ll sleep tonight. Forget the question.', 'That\'s the skid done. Leave everything as it is.', 'Finally. One win and they\'re singing in there. Never mind.')
export const OVER_OWNLOSS = P('over.ownloss', 'A win. Good. You do not have to answer that.', 'That is better. I take back half of what I wrote.', 'We won. My wife says I can talk to people again.')
export const OVER_OWNWIN = P('over.ownwin', 'Well. It was nice while it lasted.', 'All streaks end. I was hoping for one more week.', 'Back to losing sleep. It was a good run.')
export const OVER_KID = P('over.kid', '{last} is drafted now. You can forget my question.', 'Too late on {last}. He heard his name at the draft.', 'The draft answered it for you. {last} is taken.')
export const OVER_XMAS = P('over.xmas', 'Christmas was nice. Your plate is in the freezer.', 'We kept a chair for you. Next year then.', 'It\'s over now. Your father ate your dessert.')
export const OVER_DLC = P('over.dlc', 'Deadline is gone. I coach the men I have. It\'s fine.', 'So that\'s our team. Good. Now I know who to yell at.', 'Trades are closed. I\'ll make it work.')

/* ═════════════ deadline week ═════════════ */

export const DLGM_OPEN = P('dlgm.open',
  ...v('shark', '{Left} to the deadline. Buying, selling or hiding?', '{Left}. I make my moves early so I can laugh on the day. What are you doing?', 'Everybody is lying to me this week. {Left} to go. Where are you?'),
  ...v('stone', '{Left} until the deadline. Do you plan something?', 'I ask everyone once. {Left} to go. Buyer or seller?', 'Deadline in {left}. Tell me if I should count on you.'),
  ...v('straight', '{Left} to the deadline. Are you doing anything or can I stop refreshing?', 'Checking in before it gets silly. {Left}. Are you in the market?', '{Left} left. If there\'s something we can do for each other, let us do it before the last hour.'),
)
export const DLGM_ME_BUY = P('dlgm.me.buy', 'Buying. Who could I get from {city}?', 'I\'d add somebody. What would you move?', 'In the market, yes. Give me one name of yours.', 'Buying, if the price is sane. Who is available over there?')
export const DLGM_ME_LISTEN = P('dlgm.me.listen', 'I listen to everybody until the clock runs out.', 'Open to ideas. If you have a serious one, send it.', 'Haven\'t decided. Convince me.', 'My phone is on. That\'s all I can say today.')
export const DLGM_ME_QUIET = P('dlgm.me.quiet', 'Neither. I like my team.', 'Nothing planned. Boring year.', 'We\'re done. I\'ll watch the rest of you panic.', 'Hiding.')
export const DLGM_RE_BUY = P('dlgm.re.buy', '{mover}. For the right price.', 'You could ask me about {mover}.', 'I\'d talk about {mover}. Not much else.', 'If it\'s {mover}, we can start today.')
export const DLGM_RE_BUY_NONE = P('dlgm.re.none', 'Nobody I want to lose. But put a name in front of me.', 'I\'m not selling much. Try me.', 'My list is empty. Lists change this week.')
export const DLGM_RE_LISTEN = P('dlgm.re.listen', 'Same here. Good.', 'Fine. Then we both sit by the phone.', 'That\'s a yes with extra steps.', 'Ok. At least you answered.')
export const DLGM_RE_QUIET = P('dlgm.re.quiet', 'Lucky man.', 'I don\'t believe you, but fine.', 'Then go home early on the day. I would.', 'Ha. Enjoy the show.')

export const DLC_OPEN = P('dlc.open',
  '{Left} to the deadline. If you ask what I want, it\'s {need}. If you don\'t ask, I manage.',
  'I know you\'re busy this week. {Need}. That\'s my whole letter to Santa.',
  'The boys read the rumours all day. For what it\'s worth, I\'d take {need}.',
  '{Left}. I can win with this group. I could win easier with {need}.',
)
export const DLC_ME_LOOK = P('dlc.me.look', 'I see it too. I\'m looking. No promises.', '{Need} is on my list as well.', 'If the price is right you get your man.')
export const DLC_ME_GROUP = P('dlc.me.group', 'We go with this group. You can tell them that.', 'I believe in the ones we have. Say it in the room.', 'Nobody is leaving. Tell them to stop reading.')
export const DLC_ME_COST = P('dlc.me.cost', 'And who would you give up for it?', 'What would you pay?', 'Name the man you\'d lose for that.')
export const DLC_RE_LOOK = P('dlc.re.look', 'That\'s all I ask.', 'Good. I say nothing to the players.', 'Then I let you work.')
export const DLC_RE_GROUP = P('dlc.re.group', 'They\'ll like hearing that. I do too.', 'I tell them in the morning. That helps.', 'Good. Then we stop looking at phones and practise.')
export const DLC_RE_COST = P('dlc.re.cost', 'Now you see why I coach and you sign the papers.', 'Nobody I like. So, difficult.', 'Not the kids. After that it\'s your problem.')

/* ═════════════ the captain, on a run ═════════════ */

export const CAPT_OPEN = P('capt.open',
  ['{Streak} straight. The room is so loud I had to go outside to write this.', { kind: 'W' }], ['{Streak} in a row. Nobody is allowed to change seats on the plane now.', { kind: 'W' }], ['We\'ve won {streak}. The guys are having fun. Thought you should know it from inside.', { kind: 'W' }],
  ['{Streak} losses. We\'re not hiding from it. I wanted you to hear that from us.', { kind: 'L' }], ['We talked after the game, only players. {Streak} straight is on us.', { kind: 'L' }], ['{Streak} in a row. Nobody is pointing fingers. I would tell you.', { kind: 'L' }],
)
export const CAPT_ME_EASY = P('capt.me.easy',
  ['Don\'t touch anything. Not even the music.', { kind: 'W' }], ['Tell them I\'m proud of them. Then hide the newspapers.', { kind: 'W' }], ['Enjoy it. You earned it, all of you.', { kind: 'W' }],
  ['I\'m not blowing this up. Tell the room that.', { kind: 'L' }], ['I believe you. Same team, same faith.', { kind: 'L' }], ['Thanks for telling me. I\'m with you guys.', { kind: 'L' }],
)
export const CAPT_ME_PUSH = P('capt.me.push',
  ['Good. Don\'t let them get comfortable.', { kind: 'W' }], ['Nobody hands out anything for {streak}. Keep them hungry.', { kind: 'W' }], ['I want one more. And you leading it.', { kind: 'W' }],
  ['Talking is fine. I want to see it on the ice.', { kind: 'L' }], ['Then lead them out of it.', { kind: 'L' }], ['You wear the letter. The next one is yours.', { kind: 'L' }],
)
export const CAPT_RE_EASY = P('capt.re.easy', 'They\'ll like that.', 'I\'ll tell them. Thanks.', 'Ok. That goes a long way in here.', 'Will do.')
export const CAPT_RE_PUSH = P('capt.re.push', 'Got it. I\'ll start with myself.', 'Fair. You\'ll see it.', 'Ok. Some of them won\'t like it. I\'ll do it anyway.', 'Understood.')

/* ═════════════ the playoffs ═════════════ */

export const POCAPT_OPEN = P('pocapt.open',
  ['We\'re up {us}-{them} on {opp}. Nobody in here says it out loud.', { lead: 'up' }], ['{us}-{them}. {opp} went quiet. I didn\'t say that.', { lead: 'up' }], ['Up {us}-{them}. The guys are calm. It\'s almost scary.', { lead: 'up' }],
  ['Down {them}-{us}. It\'s not over in here. Not close.', { lead: 'down' }], ['{them}-{us} for {opp}. We know what we did wrong. We watched it twice.', { lead: 'down' }], ['We\'re behind {them}-{us}. Quiet room after. Good quiet, I think.', { lead: 'down' }],
  ['{us}-{them}. It\'s a new series now.', { lead: 'even' }], ['All square with {opp}. Everybody has a bruise and nobody is complaining.', { lead: 'even' }], ['{us}-{them} against {opp}. This is why we play.', { lead: 'even' }],
)
export const POCAPT_ME_CALM = P('pocapt.me.calm', 'I trust this room. Get some sleep.', 'One game at a time. You know how this works.', 'Nothing to add. You guys have it.', 'Eat, sleep, play. I\'ll worry for all of us.')
export const POCAPT_ME_PUSH = P('pocapt.me.push', 'Next one is the biggest one yet. Be the best man on the ice.', 'They look at you now. Show them.', 'I want {opp} to hate playing against you.', 'Leave nothing for the summer.')
export const POCAPT_RE_CALM = P('pocapt.re.calm', 'Thanks. We\'re good.', 'I\'ll pass it on. See you at the rink.', 'Sleep. Ha. I\'ll try.', 'That helps.')
export const POCAPT_RE_PUSH = P('pocapt.re.push', 'That\'s the plan.', 'I\'ve been waiting my whole life for these.', 'You\'ll get all of it.', 'Ok. Watch.')
export const POOWN_OPEN = P('poown.open',
  ['We beat {opp}. I have not sat down for an hour.', { cup: false }], ['{Opp} go home and we do not. I like that sentence.', { cup: false }], ['We are through. I shook hands with people I do not know.', { cup: false }],
  ['We won it. I do not have words. Come and find me.', { cup: true }], ['Champions. I am an old fool and I am crying in a parking lot.', { cup: true }], ['I waited so long for this. Thank you. Thank you.', { cup: true }],
)
export const POOWN_ME_ROOM = P('poown.me.room', 'Go down and tell the boys. They\'d love it.', 'It\'s theirs. Go shake their hands.', 'Thank the players. I only watched.')
export const POOWN_ME_CALM = P('poown.me.calm', 'We enjoy it tonight. Tomorrow I\'m back at the desk.', 'One evening of joy, then work.', 'I\'m happy too. Quietly.')
export const POOWN_ME_BIG = P('poown.me.big', 'You hired the right man.', 'Told you. This group is special.', 'Remember tonight when we talk money.')
export const POOWN_RE_ROOM = P('poown.re.room', 'I am on my way down.', 'Yes. You are right. I am going.', 'I will bring something to drink.')
export const POOWN_RE_CALM = P('poown.re.calm', 'You are a strange man. Good night.', 'Fine. Tonight, then.', 'I will be happy loudly for both of us.')
export const POOWN_RE_BIG = P('poown.re.big', 'Ha. Tonight you can say anything.', 'Tonight I agree.', 'I will deny that I read this.')
export const POGM_OPEN = P('pogm.open',
  ...v('shark', 'We\'re done for the year and you\'re still playing. I hate it. Good luck.', 'I\'m watching you on my couch. That\'s your fault somehow. Go win.', 'No games left here. Beat them, then I can say I only miss out on the best.'),
  ...v('stone', 'Our season is over. I wish you luck with yours.', 'You still play and we do not. Well done.', 'I will watch your next one. Good luck.'),
  ...v('straight', 'We\'re finished here. I\'m pulling for you guys now.', 'Clean desks in {city}. Enjoy it, these weeks are the good ones.', 'Season\'s over for us. Go have fun with it. I mean that.'),
)
export const POGM_ME_THANKS = P('pogm.me.thanks', 'Thanks. That means something from you.', 'Appreciate it. {City} will be back.', 'Kind of you. Get some rest.')
export const POGM_ME_JOKE = P('pogm.me.joke', 'I\'ll send you a hat.', 'How\'s the golf?', 'Save me a seat on the couch, just in case.')
export const POGM_ME_COLD = P('pogm.me.cold', 'Busy here. Bye.', 'No time. We\'re working.', 'Call me in July.')
export const POGM_RE_THANKS = P('pogm.re.thanks', 'Any time. Now get off the phone.', 'Of course. Talk in the summer.', 'You\'d do the same.')
export const POGM_RE_JOKE = P('pogm.re.joke', 'Terrible. Thanks for asking.', 'Ha. Fair enough.', 'I walked into that one.')
export const POGM_RE_COLD = P('pogm.re.cold', 'Right. Good luck.', 'Ok then.', 'Sure.')

/* ═════════════ the owner rings about the GM's own contract ═════════════ */

export const BOARD_RING = P('board.ring',
  ['It is about your contract. You have a year left and I would rather not wait. {Years} at {money} a season. Read it and tell me before the draft.', { kind: 'early' }], ['Good news for once. I want to keep you. {Years}, {money} a season. The paper is ready and I need an answer before the draft.', { kind: 'early' }], ['One year left on your deal. I do not like that. {Years} at {money}. Have a look, we have until the draft.', { kind: 'early' }],
  ['Your contract is up and I want you back. {Years} at {money} a season. I need an answer before the draft.', { kind: 'final' }], ['Your deal ran out. The new one says {years}, {money} a season. Read it, and tell me before the draft.', { kind: 'final' }], ['I am not looking for another GM. {Years} at {money}. It is written down, it only needs your name. Before the draft, please.', { kind: 'final' }],
  ['You said no to me last summer and then we had this season. {Years}, {money}. That is the number. I need to know before the draft.', { kind: 'proveIt' }], ['I will be short. {Years} at {money}, and I am not bargaining this time. Answer before the draft.', { kind: 'proveIt' }], ['{Years} at {money}. Show me something and we talk again. You have until the draft to sign it.', { kind: 'proveIt' }],
)
