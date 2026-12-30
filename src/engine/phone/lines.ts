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
  ...v('quiet', 'Saw the trainer this morning. {Left} for the {injury}. Sorry.', 'They say I\'ve still got {left}. I hate watching from upstairs.', 'They say {left} until I\'m back from the {injury}. I\'m doing everything they tell me.', '{Left} until I\'m back from the {injury}. I\'m riding the bike and counting the days.', 'The trainer says {left}. I told him I can be patient. I lied.', 'Not long now. {Left}. I miss the small things, even the bus.'),
  ...v('loud', '{Left} more. I\'m going insane up in that press box.', 'Tell the trainers I\'m fine. They say {left}, but I feel ready to play tomorrow.', 'I hate watching from the ninth floor. {Left} to go.', '{Left} until I\'m back!! I\'m yelling at the TV now.', 'They won\'t let me on the ice. {Left}. I asked twice today.', 'Tell the guys I\'m yelling from upstairs. Still {left} to go.'),
  ...v('dry', '{Left} left. I have now watched every show there is.', 'Trainer says {left}. He also said that last week.', 'I\'ve got {left} to go with the {injury}. I expect to be fine after that.', '{Left}. I know the name of everybody in the medical room and their kids.', 'Status report: {injury}, {left}, bad coffee.', '{Left} to go. I miss playing.'),
)
export const HURT_ME_REST = P('hurt.me.rest', 'Take as long as you need. Your spot will be here when you get back.', 'Take your time. I want you healthy when you get back.', 'Do what the trainers say. Nobody is taking your stall.')
export const HURT_ME_NEED = P('hurt.me.need', 'We miss you out there. Get back as fast as they let you.', 'I need you back. Push it as far as the trainers allow.', 'Every day matters for us. Work hard at rehab.')
export const HURT_ME_ROAD = P('hurt.me.road', 'Come on the next trip with us. No sense sitting at home.', 'Be around the boys. Meals, meetings, all of it.', 'You\'re still on this team. I want you in the room every day.')
export const HURT_RE_REST = P('hurt.re.rest',
  ...v('quiet', 'Thanks. Needed to hear that.', 'Appreciate it. Really.', 'Ok. Thank you.'),
  ...v('loud', 'Best boss in the league. Don\'t tell my agent I said that.', 'Ok ok. I\'ll be good.', 'Easy for you to say. You get to choose your seat.'),
  ...v('dry', 'Finally somebody who isn\'t in a hurry.', 'I\'ll take it easy like you and the doctor said.', 'Noted. Printing this out for the coach.'),
)
export const HURT_RE_NEED = P('hurt.re.need',
  ['On it. First one in tomorrow.', { determined: true }], ['Good. Me too. I\'ll be ready.', { determined: true }], ['That\'s all I wanted to hear.', { determined: true }],
  ['I\'m going as fast as I can.', { determined: false }], ['Ok. They won\'t let me do more than I\'m doing.', { determined: false }], ['Yeah. I know.', { determined: false }],
)
export const HURT_RE_ROAD = P('hurt.re.road',
  ...v('quiet', 'I\'d like that.', 'Yes please. It\'s quiet here.', 'Thanks. I\'ll be there.'),
  ...v('loud', 'Already packed.', 'YES. Tell whoever\'s in my seat on the plane to move.', 'I\'m running the card game then.'),
  ...v('dry', 'Do I get per diem for sitting?', 'Fine. Somebody has to tell them what they\'re doing wrong.', 'I\'ll bring a book. I\'ll pretend to read it.'),
)
/* the GM starts it */
export const ASKHURT_ME = P('askhurt.me', 'How\'s the {injury}?', 'Checking in. How are you holding up?', 'How did it feel today?', 'No hockey question. How are you doing?')
export const ASKHURT_RE = P('askhurt.re',
  ...v('quiet', 'Better every day. They say {left}. Thanks for asking.', 'Ok. {Left} still. Nice of you to check.', 'Getting there. {Left}.'),
  ...v('loud', 'Bored!! {Left}. Come visit.', 'Honestly? Terrible. {Left} and I count the hours.', 'The {injury} feels fine. I\'m struggling mentally with {left} still to go.'),
  ...v('dry', 'Still healing. {Left} to go.', '{Left} until I\'m back. The dog\'s happy I\'m home.', 'You\'re the first one upstairs to ask. {Left}.'),
)

/* ═════════════ after a good night, in a cold stretch ═════════════ */

export const PRAISE_ME = P('praise.me',
  ['{Line} against {opp}. That\'s what I pay to see.', { goalie: false }], ['Watched it twice. {Line}. Keep shooting.', { goalie: false }], ['Good night last time out. {Line}. We needed it.', { goalie: false }],
  ['{Line} against {opp}. You were the difference.', { goalie: true }], ['{Line}. Slept well after that one. Thanks.', { goalie: true }], ['Goaltending made the difference. {Line}.', { goalie: true }],
)
export const PRAISE_RE = P('praise.re',
  ...v('quiet', 'Thank you. The guys made it easy.', 'Means a lot.', 'Thanks. Just trying to help.', 'Appreciate you saying so.'),
  ...v('loud', 'Told you.', 'More coming.', 'Frame that one for the office.', 'Is this you offering me a raise?'),
  ...v('dry', 'I had to do it eventually.', 'My mother texted the same thing.', 'I\'ll take it. Don\'t get used to it.', 'Thanks. The post helped in the second.'),
)
export const PRAISE_RE_AGAIN = P('praise.again', 'Ha. Thanks again.', 'You said that last time too. Still nice.', 'Careful, I\'ll start believing it.', 'Thanks boss.')
export const SLUMP_ME = P('slump.me', '{Dry}. I\'m not worried. Keep going to the net.', 'It will come. {Dry} happens to everybody.', 'Anything I can do? {Dry} isn\'t you.')
export const SLUMP_ME_PUSH = P('slumppush.me', '{Dry}. I need more from you.', 'I\'ll be straight with you. {Dry} isn\'t good enough for the minutes you\'re getting.', '{Dry}. What\'s going on out there?')
export const SLUMP_RE = P('slump.re',
  ...v('quiet', 'Thanks. I\'m squeezing the stick a bit.', 'I know. Working on it before practice.', 'Good to hear that from you.'),
  ...v('loud', 'It\'s coming. I can feel it.', 'I think once you get one you\'ll start scoring a lot.', 'Feels like every goalie is getting lucky against me lately.'),
  ...v('dry', 'I\'m saving them for spring.', 'I have hit every post in this league. Thanks for noticing.', 'I keep missing the net.'),
)
export const SLUMP_RE_PUSH = P('slumppush.re',
  ['Fair. You\'ll see it next game.', { determined: true }], ['I\'m not happy with it either. I\'ll fix it.', { determined: true }], ['Heard. Watch me.', { determined: true }],
  ['You think I don\'t know that?', { determined: false }], ['Ok.', { determined: false }], ['I read that before breakfast. Great start.', { determined: false }],
)

/* ═════════════ the man who was traded, and the man who comes back ═════════════ */

export const BYE_OPEN = P('bye.open',
  'Just landed in {city}. {Games} games with you guys. Wanted to say thanks before it gets busy.',
  'So that\'s it after {games} games. Say hi to the trainers for me. I didn\'t get to all of them.',
  'Not going to lie, I didn\'t see {club} coming. No hard feelings. {Games} games is a lot of games.',
  'Cleaned out my stall today. {Games} games in that room. Good luck the rest of the way.',
  'First skate with {club} tomorrow. Weird putting on a different sweater after {games} games.',
)
export const BYE_SUMMER = P('bye.summer',
  'So it\'s {city} next season. {Games} games with you guys. Wanted to say thanks before the summer gets busy.',
  '{Games} games in that room. Strange to think I won\'t walk in there in September. Say hi to the trainers for me.',
  'I told the family tonight we\'re headed to {city}. Thanks for those {games} games. I mean it.',
  'I cleaned out my stall and found a glove from my first year. {Games} games. Have a good summer.',
)
export const BYE_ME_THANKS = P('bye.me.thanks', 'You gave us {games} good games. That doesn\'t get forgotten here.', 'Thank you for all of it. {City} got a good one.', 'I should have said it in person. You were a pro here every day.')
export const BYE_ME_DOOR = P('bye.me.door', 'It was business. If it ever makes sense, I\'d have you back.', 'I hated making that call. The door here stays open.', 'You were not the problem. I\'d like to do this again some day.')
export const BYE_ME_COLD = P('bye.me.cold', 'Good luck. We\'ll play you hard next time.', 'That\'s the business. All the best.', 'Good luck over there.')
export const BYE_RE_THANKS = P('bye.re.thanks', 'That means more than you think. See you out there.', 'Thanks. Showed it to my family. They still hate you a little.', 'Appreciate it. I\'ll tell the boys you said so.', 'Ok now I\'m sad. Thanks.')
export const BYE_RE_DOOR = P('bye.re.door', 'I\'ll remember you said that.', 'Careful. I have a good memory.', 'Good to know. My agent will love that one.')
export const BYE_RE_COLD = P('bye.re.cold', 'Yeah. Ok.', 'Wow. Alright.', 'Sure. See you when we play.')
export const FACE_OPEN = P('face.open',
  ['We play you guys on {day}. I remember you told me "{said}" {when}. I\'ll say hi after I score.', { remembers: true }],
  ['See you {day}. I still have your message from {whenBare}. No mercy though.', { remembers: true }],
  ['{Day}. First time against you. You wrote "{said}". Hope you still think so after.', { remembers: true }],
)
export const FACE_ME_FUN = P('face.me.fun', 'Keep your head up. Our guys know all your moves.', 'Say hi before the game. You might not feel like it afterward.', 'We told the goalie about you. He laughed.')
export const FACE_ME_WARM = P('face.me.warm', 'Looking forward to seeing you. The fans will give you a hand.', 'I\'ll come down and find you. How\'s it over there?', 'Play well. Just not that well.')
export const FACE_RE_FUN = P('face.re.fun', 'Haha. We\'ll see.', 'Your goalie should worry.', 'That\'s the spirit. See you {day}.')
export const FACE_RE_WARM = P('face.re.warm', 'It\'s good here. Not the same. See you {day}.', 'Would like that.', 'Coffee is on you then.')
export const HI_ME = P('hi.me', 'How\'s life in {city}?', 'Saw your numbers. Are they treating you well over there?', 'No reason. How are you?')
export const HI_RE = P('hi.re', 'Good to hear from you. {Stat} so far, so they haven\'t sent me home.', 'All fine. {Stat}. The coffee was better at your place.', 'Can\'t complain. {Stat}. Say hi to the room.')

/* ═════════════ a promise that came true ═════════════ */

export const KEPT_OPEN = P('kept.open',
  'You said "{promise}" {when}. You did it. Just wanted to tell you I noticed.',
  'Not many guys do what they say in this league. You said "{promise}". Thanks.',
  'You said "{promise}" and you came through. Thanks.',
  'My dad asked if you kept your word. Told him yes. So, thanks.',
)
/** The same, when he can say what you did. */
export const KEPT_DID = P('kept.did',
  'You said "{promise}" {when}. {Did}. I don\'t forget that.',
  '{Did}. You told me it would happen, and it did. Thank you.',
  'You told me "{promise}" {when}. {Did}. We\'re good.',
  '{Did}. I had my doubts {when}, I\'ll admit it. Thanks.',
)
/** Its day is close. */
export const NEAR_OPEN = P('near.open',
  'Hey, you said "{promise}". When do you think that\'ll happen?',
  'Just a reminder, {by} is coming up.',
  'You remember "{promise}", right? {By}.',
)
export const NEAR_COUNT = P('near.count',
  'Still {left} {games} to go before {by}. Are you keeping track?',
  'You said "{promise}". We\'ve got {left} {games} left.',
  '{By} is coming up. I\'m still {left} {games} short of what you told me.',
)
export const NEAR_ME_YES = P('near.me.yes', 'I haven\'t forgotten. You\'ll have it.', 'It\'s on my desk. You\'ll get what I said.', 'I said I\'d do it and I will.')
export const NEAR_ME_WAIT = P('near.me.wait', 'It\'s tight. I\'m working on it.', 'It\'s too early to say more.', 'I\'ve still got a few days. Give me that time.')
export const NEAR_ME_JOKE = P('near.me.joke', 'Who is this?', 'I was hoping you\'d lost your calendar.', 'You\'re worse than my dentist.')
export const NEAR_RE_YES = P('near.re.yes', 'Good. That\'s all I wanted.', 'OK. See you out there.', 'Thanks. I\'ll be ready.')
export const NEAR_RE_WAIT = P('near.re.wait', 'OK. I\'ll be watching the board.', 'Right. I\'ll wait for the day, then.', 'Fair. But I am counting.')
export const NEAR_RE_JOKE = P('near.re.joke', 'Ha. Very good. {By}.', 'Funny. I still know the date.', 'I knew you\'d say something like that. {By}, boss.')
export const KEPT_ME_YOU = P('kept.me.you', 'You earned it. I only opened the door.', 'That was all you.', 'You did the hard part.')
export const KEPT_ME_MORE = P('kept.me.more', 'Good. Now I want more.', 'I\'ve done my part. Now it\'s your turn.', 'Then we\'re even. Go win me some games.')
export const KEPT_RE = P('kept.re', 'Will do.', 'You\'ll get it.', 'Ok boss. See you at the rink.', 'Deal.')

/* ═════════════ agents ═════════════ */

export const ASK_ME = P('ask.me', 'What would it take to get {last} done?', 'Give me a number on {last}. No games.', 'Where is {last} on his next deal?', 'What would a deal for {last} look like right now?')
export const ASK_RE = P('ask.re',
  ['{Ask} a year, {years}. That\'s what we\'re asking for.', { combative: false }], ['We\'re thinking around {ask} for {years}. It helps that he likes it there.', { combative: false }], ['{Years} at {ask}. That\'s close to our limit.', { combative: false }],
  ['{Ask}. {Years}. And that\'s before he has a big month.', { combative: true }], ['You know what guys like him get now. {Ask} for {years}.', { combative: true }], ['{Years} at {ask} per year. Give me a call.', { combative: true }],
)
export const ASK_ME_FAIR = P('ask.me.fair', 'That\'s a fair number. Let\'s get it on paper.', 'I can work with that.', 'Ok. We\'re close. I\'ll send something.')
export const ASK_ME_HIGH = P('ask.me.high', 'That\'s a lot. He has to come down.', 'I\'m nowhere close.', 'Try again with a number I can show the owner.')
export const ASK_ME_WAIT = P('ask.me.wait', 'Thanks. Let me think about it.', 'Ok. I\'ll come back to you.', 'Good to know. Nothing yet from my side.')
export const ASK_RE_FAIR = P('ask.re.fair', 'Good. I\'ll tell him tonight. He\'ll be happy to hear it.', 'That\'s how this should always go.', 'I\'ll keep my phone on.')
export const ASK_RE_HIGH = P('ask.re.high',
  ['I hear you. The number is the number, but we can talk about the years.', { combative: false }], ['Understood. He won\'t be insulted. He knows how it works.', { combative: false }], ['Then make me an offer. I\'ll read it.', { combative: false }],
  ['Then somebody else will be there.', { combative: true }], ['Show the owner his last ten games. That\'s my answer.', { combative: true }], ['Fine. It won\'t be cheaper in the summer.', { combative: true }],
)
export const ASK_RE_WAIT = P('ask.re.wait', 'No problem. You know where I am.', 'Take a little time, but don\'t wait too long.', 'Sure. He\'s in no hurry this week.')

export const FA_CALL = P('fa.call',
  ['It\'s {agent}. I have {name} sitting at home with no contract. {Pos}, {age}. You\'re thin there and we both know it.', { why: 'need' }],
  ['{agent} here. Quick one. {name} is still out there and he\'d come to you. {Age} years old, {pos}. You need one.', { why: 'need' }],
  ['Got a minute? It\'s {agent}. I represent {name}. You need a {pos} and he\'s available.', { why: 'need' }],
  ['It\'s {agent}. I saw {hurtLast} went down. I have {name}, {pos}, no contract, and he skates every morning.', { why: 'hurt' }],
  ['{agent} here. Sorry about {hurtLast}. I don\'t like calling on days like this, but {name} is free and he\'s a {pos}.', { why: 'hurt' }],
  ['Got a minute? It\'s {agent}. I saw you lost {hurtLast}. I\'ve got a {pos} available. {name}, {age}.', { why: 'hurt' }],
  ['It\'s {agent}. I count {bodies} on your side. I have {name}, {pos}, and he\'s ready to fly.', { why: 'thin' }],
  ['{agent} here. {Bodies}. That\'s all you have tonight if I read it right. {name} is a {pos} with no team.', { why: 'thin' }],
  ['Got a minute? It\'s {agent}. You\'re short on players. {Bodies}. I\'ve got {name} available.', { why: 'thin' }],
  ['It\'s {agent}. I looked at your lineup last night. {name} is better than your last option at {pos}, and he\'s available.', { why: 'better' }],
  ['It\'s {agent}. {name} is still available. {Pos}, {age}. He\'s better than some guys you\'re dressing.', { why: 'better' }],
  ['Got a minute? It\'s {agent}. I can\'t believe {name} is still available. He\'d help the bottom of your lineup right away.', { why: 'better' }],
  ['It\'s {agent}. {name} is on the market and he\'d be in your lineup tomorrow. I thought I\'d save us both some time.', { why: 'july' }],
  ['{agent} here. {name} is taking offers this week. {Pos}, {age}. He\'d help the bottom of your lineup.', { why: 'july' }],
  ['Busy day, I know. {agent}. {name}, {pos}. He hasn\'t signed anywhere yet. Do you want to be in on it?', { why: 'july' }],
)
export const FA_ME_NUMBER = P('fa.me.number', 'What does he want?', 'Give me the number first.', 'How much?')
export const FA_ME_WHY = P('fa.me.why', ['Why is he still at home?', { july: false }], ['If he\'s that good, why has nobody called?', { july: false }], ['What\'s wrong with him?', { july: false }],
  ['Why us?', { july: true }], ['How many of these calls have you made today?', { july: true }], ['What\'What\'s the catch with him?', { july: true }],
)
export const FA_ME_NO = P('fa.me.no', 'We\'re fine there. Thanks for thinking of us.', 'Not for us. Good luck with him.', 'I have kids coming up in that spot. No.')
export const FA_RE_NUMBER = P('fa.re.number', ['{Ask} for one year. We could get that done in one call.', { july: false }], ['One year at {ask}. He just wants to play.', { july: false }], ['{Ask} for one year. You\'ve paid more for less.', { july: false }],
  ['{ask} a year, {years}. That\'s where he is today.', { july: true }], ['We\'re asking for {years} at {ask}.', { july: true }], ['{ask} per, {years}. If that\'s too much, better to say so now.', { july: true }],
)
export const FA_RE_WHY = P('fa.re.why', ['Because he asked for too much in July. That one is on me. He\'d sign for {ask} now.', { july: false }], ['He\'s {age}, that\'s why. Everybody wants a kid. {ask} and he\'s yours.', { july: false }], ['He waited for a better offer and it didn\'t come. It happens. It\'s {ask} today.', { july: false }],
  ['You\'d play him and he wants to play. {ask}, {years}. There is no catch.', { july: true }], ['He\'s {age} and wants to know where he\'ll be living in October. {Ask} for {years}.', { july: true }], ['It\'s July. I call everybody who could use a {pos}. {ask}, {years}.', { july: true }],
)
export const FA_RE_NO = P('fa.re.no', 'Fair enough. At least you picked up. Half of them don\'t.', 'Alright. I had to ask.', 'Ok. You have my number.')
export const FA_ME_YES = P('fa.me.yes', 'Tell him I\'m interested. I\'ll look at it today.', 'Ok. Hold him for me a couple of days.', 'I can live with that. Let me look at my roster.')
export const FA_ME_LATER = P('fa.me.later', 'Too much for a man with no team.', 'I\'ll pass at that price.', 'No. Call me if it changes.')
export const FA_RE_YES = P('fa.re.yes', 'I\'ll tell him to keep his skates sharp.', 'You won\'t regret it. He\'s a free agent.', 'Good. Don\'t wait too long. I\'m still making calls.')
export const FA_RE_LATER = P('fa.re.later', 'It won\'t change. But fine.', 'Then I\'ll call the next guy. No hard feelings.', 'He\'s worth it. Your choice.')

/* ═════════════ rival general managers ═════════════ */

export const FEEL_CALL = P('feel.call',
  ...v('shark', 'It\'s {gmName} from {club}. Would you talk about moving {name}?', 'It\'s {gmName}. I\'m interested in {last}. What would you want back?', '{gmName} here. I\'ve had {last} on my board all week. What\'s the asking price?'),
  ...v('stone', 'It\'s {gmName}. I know I rarely call. Is {name} available?', 'It\'s {gmName} in {city}. Is {last} available?', '{gmName} here. We are looking for {need}. I thought of {last}.'),
  ...v('straight', 'Hi, it\'s {gmName} from {club}. We need {need}, and {last} would fit. Is it worth talking about?', '{gmName} here. I won\'t dance around it. Would you ever move {name}?', 'It\'s {gmName}. I\'m looking for {need}. Is {last} available?'),
)
export const FEEL_ME_PAPER = P('feel.me.paper', 'Everything has a price. Put it on paper.', 'Send me your best offer. In writing.', 'I listen to everybody. What have you got?')
export const FEEL_ME_WHO = P('feel.me.who', 'Who else knows you\'re asking?', 'Before anything else. Who else have you told?', 'Who else is in on this? I don\'t want to read about it tomorrow.')
export const FEEL_ME_NO = P('feel.me.no', 'He isn\'t going anywhere.', 'No. Not him.', 'He\'s a good player. I\'m keeping him.')
export const FEEL_RE_PAPER_YES = P('feel.re.paper',
  ...v('shark', 'It\'s on your desk. That one is good today, not next week.', 'Sent. Read it twice before you say no.', 'Done. You\'ll like the first line.'),
  ...v('stone', 'That\'s the only offer I\'ve got.', 'Sent. That is my offer.', 'It is there. Take your time with it.'),
  ...v('straight', 'I just sent it over. I tried to make it fair.', 'It\'s with you now. Have a look and call me either way.', 'Sent. If something in there bothers you, tell me.'),
)
export const FEEL_RE_PAPER_NO = P('feel.re.none',
  ...v('shark', 'I ran the numbers. I\'d be overpaying for him.', 'I don\'t think I can afford what you\'ll ask for. Forget it.', 'My staff thinks the price is too high. I disagree, but we\'ll pass.'),
  ...v('stone', 'We checked. We can\'t offer enough for him.', 'No. Not at what he costs.', 'I don\'t have the pieces. Thanks for your time.'),
  ...v('straight', 'I went through my roster and I don\'t have a fair offer. Sorry to bother you.', 'I can\'t offer you enough. Let\'s leave it there.', 'We can\'t make it work on our side. Thanks for listening.'),
)
export const FEEL_RE_WHO = P('feel.re.who',
  ['Me and my assistant. It stays there.', { tight: true }], ['Nobody. I called you from the car.', { tight: true }], ['Only me. I don\'t talk to writers.', { tight: true }],
  ['My staff. The usual people.', { tight: false }], ['You know how it is. A few people were in the room.', { tight: false }], ['Nobody important.', { tight: false }],
)
export const FEEL_RE_NO = P('feel.re.no',
  ...v('shark', 'Let me know when you\'ve got a price.', 'For now. I\'ll ask again.', 'Your loss. Say hi to him.'),
  ...v('stone', 'Understood.', 'Clear answer. Good.', 'Fine. Thank you.'),
  ...v('straight', 'I\'d say the same. Had to ask.', 'Fair. If it ever changes, call me first.', 'No problem. Good luck this week.'),
)
export const FEEL_AGMLINE = P('feel.agm', '{gmName} from {club} called about {last}. I told him he isn\'t on the block and to go through you if he\'s serious.', 'Took a call for you. {gmName} from {club} asked about {last}. I said no and thanked him.', '{club} called about {last}. {gmName} was fishing. I didn\'t give him anything.')
export const RIB_OPEN = P('rib.open',
  ['{us}-{them}. I turned it off in the third. Enjoy it.', { won: true }], ['You could have stopped at {less}. {us}-{them} is just rude.', { won: true }], ['My coach isn\'t speaking to anyone after {us}-{them}. Well played.', { won: true }], ['{us}-{them}. My owner called me twice. Thanks for that.', { won: true }],
  ['{them}-{us}. I don\'t feel bad about that one.', { won: false }], ['I enjoyed that {them}-{us} win the other night.', { won: false }], ['{them}-{us}. If you want to sell anything now, I\'m at my desk.', { won: false }], ['Don\'t take {them}-{us} too hard. We got a few lucky bounces.', { won: false }],
)
export const RIB_ME_JOKE = P('rib.me.joke', ['We were being polite. Wait for the next one.', { won: true }], ['Tell your goalie we said thank you.', { won: true }], ['I have it on in the office right now.', { won: true }], ['Frame it. You won\'t get another.', { won: false }], ['We felt sorry for you. Never again.', { won: false }], ['My intern was coaching.', { won: false }],
  ['I like seeing {us}-{them}.', { won: true }], ['Send me the bill for your goalie\'s therapy.', { won: true }], ['Is {city} short on skaters?', { won: true }],
  ['Your guys can score {them}. Who knew.', { won: false }], ['We left our legs in the hotel. Did housekeeping find them?', { won: false }], ['Save some for the playoffs. You\'ll want them back.', { won: false }],
)
export const RIB_ME_CLASS = P('rib.me.class', 'It evens out. Good luck the rest of the way.', 'Your team works. I wouldn\'t worry.', 'One night. We both know that.', 'You\'ve built something decent in {city}. Nights like that happen.', 'Next time it goes the other way. It always does.', 'Forget the score. Good to hear from you.')
export const RIB_ME_COLD = P('rib.me.cold', 'I\'m working. Is there anything else?', 'Is this a trade call or not?', 'Do you text everybody after games?', 'I don\'t do this after games. Good night.', 'Was there a question in there?', 'Save it for somebody in {city}.')
export const RIB_RE_JOKE = P('rib.re.joke', 'Ha. Next one is mine.', 'I\'m saving this message.', 'You\'re lucky I like you.', 'Dinner is on you in {city}.')
export const RIB_RE_CLASS = P('rib.re.class', 'Same to you. Call me if you\'re ever selling.', 'That was classy, even if it annoyed me.', 'True. Talk soon.')
export const RIB_RE_COLD = P('rib.re.cold', 'Wow. Ok.', 'Noted.', 'Forget it.')
export const LOOK_OPEN = P('look.open',
  '{theirs} has {theirStat} for us since the trade. I see {ours} has {ourStat} for you. Still happy?',
  'I was looking at our deal again. {ours}: {ourStat} with you. {theirs}: {theirStat} here. Who won?',
  'My owner asked about the trade today. {theirs}, {theirStat}. I said ask me in the spring. What do you tell yours?',
)
export const LOOK_ME_HAPPY = P('look.me.happy', 'I\'d do it again tomorrow.', 'Both of us got what we needed. That\'s a good trade.', 'Happy here. You?')
export const LOOK_ME_WON = P('look.me.won', 'I think you owe me a pick.', 'Between us? I robbed you.', 'Don\'t look at it too long. It only hurts.')
export const LOOK_ME_MISS = P('look.me.miss', 'Honestly, I miss {theirs}.', 'You got the better of me this time.', 'Ask me on a good day. Today I want {theirs} back.')
export const LOOK_RE_HAPPY = P('look.re.happy', 'Same here. Let\'s do another one sometime.', 'Then nobody has to be fired. Good.', 'Agreed. I like deals like that.')
export const LOOK_RE_WON = P('look.re.won',
  ['Ha. I\'ll get it back from you.', { warm: true }], ['Enjoy it. I remember these things.', { warm: true }], ['You\'re a thief and I respect that.', { warm: true }],
  ['We\'ll see in two years.', { warm: false }], ['Is that so.', { warm: false }], ['I\'I\'ll remember that next time you call.', { warm: false }],
)
export const LOOK_RE_MISS = P('look.re.miss', 'Not for sale. But that\'s nice to hear.', 'I\'ll tell him you said so.', 'Honest man. I\'ll buy you a beer for that.')
export const SOUND_ME = P('sound.me', 'Quick one. What are you looking for these days?', 'What does your team need? Maybe I have it.', 'Anyone on your side I should ask about?', 'Are you buying or selling?',
  'What\'s missing in {city}?', 'If you could fix one thing on your roster tomorrow, what is it?', 'Making my round of calls. Where are you short?', 'What does {club} need?',
  'Is there a spot in your lineup that keeps you up at night?', 'No offer yet, only a question. What would help you most?', 'Who are you looking to move in {city}?', 'Looking at both rosters, I think we could make a deal. What do you need?',
)
export const SOUND_RE = P('sound.re',
  ...v('shark', 'We need {need} right away. What have you got?', 'I\'m looking for {need}. Give me a name and we can move fast.', '{Need}. If you have that, stop texting and call.', 'You know what I want. {Need}.', '{Need}. I\'d pay a little extra.', 'Same as every good team. {Need}.'),
  ...v('stone', 'All we need is {need}.', 'We could use {need}. No hurry.', 'Looking at {need}. Nothing else.', '{Need}. We can wait until the price is right.', 'Our scouts say {need}. I agree with them.', 'For now, {need}.'),
  ...v('straight', 'Honestly, {need}. We have been thin there for a while.', '{Need} would help us most. And you?', 'If you have {need} to spare, I\'m listening.', 'My coach asks me for {need} every morning.', 'We\'d be a better team with {need}. No secret.', '{Need}, if I\'m honest. The rest I can live with.'),
)
export const SOUND_RE_MOVE = P('sound.move', 'We want {need}. I\'d move {mover} for the right thing.', 'Looking for {need}. And {mover} can be had, since you ask.', '{Need}. Between us, {mover} isn\'t untouchable.', 'Bring me {need} and we can talk about {mover}.', 'We\'re after {need}. Ask me about {mover} some time.', 'My list is short: {need}. And I\'d listen on {mover}. That stays here.', 'I\'ll go first. We need {need}. We could send {mover} back.')
export const SOUND_RE_COLD = P('sound.cold', 'We\'re happy with our group.', 'Nothing for you at the moment.', 'I\'ll call you if that changes.', 'We\'re staying quiet for now.')
export const SOUND_ME_THANKS = P('sound.me.thanks', 'Good to know. That stays with me.', 'Thanks. I\'ll look at my side.', ['Understood. Not a word to anyone about {mover}.', { hasMover: true }],
  '{Need}. Ok, I wrote it down.', 'Clear. If I hear of {need} somewhere, I\'ll think of you.', 'So {need}. You and half the league.', 'Fair. I don\'t have {need} lying around, but now I know.', 'Thanks for being straight with me.', 'That helps. I\'ll keep {city} in mind.',
  ['{mover}, huh. I\'ll sleep on that.', { hasMover: true }], ['I didn\'t expect to hear {mover}. Thanks for telling me.', { hasMover: true }], ['I know {mover}. That one I have to think about.', { hasMover: true }], ['{mover} is a name I like. Let me think.', { hasMover: true }],
)
export const SOUND_ME_GIVE = P('sound.me.give', 'I might have something there. Give me a few days.', 'Let me look at who I can spare.', 'I\'ll send you something if I can make it work.',
  '{Need}? I may be able to help with that.', 'I might have a guy for that. Let me run the numbers.', 'You need {need}, I need a thing or two. We should talk.', 'Let me see what {need} would cost me.', 'There could be a deal in this. I\'ll put something together.',
  ['What if we started with {mover} and worked from there?', { hasMover: true }], ['I could see moving one of my guys for {mover}. Depends who.', { hasMover: true }], ['Don\'t move {mover} until you hear from me.', { hasMover: true }],
)
export const SOUND_RE_THANKS = P('sound.re.thanks', 'Appreciate that.', 'Good. Talk soon.', 'You know where I am.', 'Ok. I\'ll keep an eye on the phone.', 'Good talk. Rare in this league.', 'Same goes for you. If you need something, ask.', 'Fine. Say hi to your coach.', 'Deal.',
  'OK. The ball\'s in your court.', 'Thanks for asking. Not many do.', 'I\'ll be around.', 'Good. Now let me get back to my coffee.', 'Understood. Safe travels this week.', 'Call me next time. I\'m old school.', 'That\'s fair.', 'You too. Good luck out there.')

/* ═════════════ the coach ═════════════ */

export const TIRED_OPEN = P('tired.open',
  '{name} looks exhausted. I\'d give him a night off. Your call.',
  'I don\'t like how {last} looks. Heavy legs. I can sit him one game or ride him. What do you want?',
  '{last} is gassed. If he sits one now I think we get him back. If you want him in, he\'s in.',
  'The trainers say {last} is tired. He disagrees, but I trust them.',
)
export const TIRED_ME_SIT = P('tired.me.sit', 'Sit him one. Tell him it comes from me.', 'Give him the night off. He\'ll appreciate it in the spring.', 'Rest him. One game.')
export const TIRED_ME_PLAY = P('tired.me.play', 'We need the points. He plays.', 'Keep him in. Watch his minutes.', 'Not now. He plays.')
export const TIRED_ME_YOURS = P('tired.me.yours', 'Your bench, your call.', 'You see him every day. You decide.', 'I trust your eyes on that one.')
export const TIRED_RE_SIT = P('tired.re.sit', 'Good. I can handle him complaining.', 'Done. He sits the next one.', 'Right call. I\'ll talk to him in the morning.')
export const TIRED_RE_PLAY = P('tired.re.play', 'Ok. I\'ll shorten his shifts where I can.', 'You got it. He\'ll like that answer more than I do.', 'Fine. He\'s in.')
export const TIRED_RE_YOURS = P('tired.re.yours', 'Then I\'ll go by feel. Thanks.', 'Appreciate that. I\'ll see how the morning skate goes.', 'Ok. I\'ll keep him in and watch him.')
export const ROOM_ME = P('room.me', 'How\'s the room?', 'What\'s going on in the room that I\'m missing?', 'Anyone I should talk to down there?')
export const ROOM_RE = P('room.re',
  ['The room\'s good. The guys are loud except for {lowName}. You might want to talk to him.', { room: 'good', low: true }], ['They like each other. That\'s half of it. {lowName} is a bit down though.', { room: 'good', low: true }], ['Good mood in there. Only {lowName} isn\'t smiling.', { room: 'good', low: true }],
  ['Fine. Not great. {lowName} is the one I\'d talk to.', { room: 'ok', low: true }], ['It\'s OK. {lowName} heads home right after practice. I think something\'s bothering him.', { room: 'ok', low: true }], ['Normal. A bit tired of each other. Keep an eye on {lowName}.', { room: 'ok', low: true }],
  ['Not good. It starts with {lowName}, and it isn\'t only him.', { room: 'bad', low: true }], ['It\'s too quiet in there. Talk to {lowName} first.', { room: 'bad', low: true }], ['I\'ve had better rooms. {lowName} seems the unhappiest of the group.', { room: 'bad', low: true }],
  ['No complaints. Really. Leave it alone.', { room: 'good' }], ['The best I\'ve had it. I\'m not touching anything.', { room: 'good' }], ['Good. They stay for lunch without being asked.', { room: 'good' }],
  ['Fine. Win two and it\'s great.', { room: 'ok' }], ['Normal room. Nobody at your door this week.', { room: 'ok' }], ['Nothing to report. That\'s good news.', { room: 'ok' }],
  ['The guys are down. I think a win would help more than another talk.', { room: 'bad' }], ['It isn\'t nice in there right now.', { room: 'bad' }], ['They\'re down. All of them, a little.', { room: 'bad' }],
)
export const ROOM_ME_DINNER = P('room.me.dinner', 'Take them out for dinner on the road. The team\'s paying.', 'Take the whole team out for a nice dinner. Send me the bill.', 'Get everyone out together this week. My treat.')
export const ROOM_ME_THANKS = P('room.me.thanks', 'Good. Keep me posted.', 'Thanks. That helps.', 'Ok. My door is open if it changes.')
export const ROOM_RE_DINNER = P('room.re.dinner', 'They\'ll order the most expensive thing on the menu. You know that.', 'That will do more than my next three meetings.', 'Done. I\'ll keep the receipts.')
export const ROOM_RE_THANKS = P('room.re.thanks', 'Will do.', 'Always.', 'Ok. See you at the rink.')

/* ═════════════ the scouts ═════════════ */

export const KID_OPEN = P('kid.open',
  'I\'m at the rink. {name}, {club}. {Reason}',
  'Write this down: {name}. {Pos}, {age}, {club}. {Reason}',
  'I liked {name} from {club}. {Reason}',
  'You asked me to call when someone stood out. I like {name} from {club}. {Reason}',
  '{name}. I\'d go back tomorrow to see him again. {Reason}',
  'Have you heard of {name}? {Pos}, {club}. {Reason}',
  'Quiet rink tonight. I liked {name} from {club}. {Reason}',
  '{name}, {age}, {club}. I like him more than I thought I would. {Reason}',
  'I stayed until the final whistle to watch {name} from {club}. {Reason}',
  'Put {name} in your notebook. {Reason} {Pos}, {club}.',
  'There is a {pos} at {club} I want you to know about. {name}. {Reason}',
  'I went to {club} for somebody else and wrote down {name}. {Reason}',
  '{Reason} That\'s {name}, {pos}, {club}.',
)
export const KID_ASK = P('kid.ask', 'Who should I know about?', 'Who do you like that nobody else talks about?', 'Give me one name.')
export const KID_RE_FULL = P('kid.re.full', 'Your list is full. Take somebody off it and he goes on.', 'The list\'s full. Let me know when you\'ve taken someone off.', 'I would, but the list is full. Who comes off?')
export const KID_DOUBT = P('kid.doubt',
  ['He\'s a step slow.', { lens: 'skating' }], ['The first three strides worry me.', { lens: 'skating' }], ['He reads the play well but gets there late.', { lens: 'skating' }],
  ['He takes shifts off.', { lens: 'compete' }], ['Some nights he barely gets involved in the play.', { lens: 'compete' }], ['He doesn\'t like the corners much.', { lens: 'compete' }],
  ['He gets lost without the puck.', { lens: 'sense' }], ['He goes hard every shift, but I don\'t see a plan.', { lens: 'sense' }], ['He chases. A lot.', { lens: 'sense' }],
  ['He isn\'t big.', { lens: 'size' }], ['He gets pushed around by men.', { lens: 'size' }], ['He needs to put on weight this summer.', { lens: 'size' }],
  ['The hands are ordinary.', { lens: 'skill' }], ['He won\'t score much.', { lens: 'skill' }], ['Sometimes he has trouble settling the puck.', { lens: 'skill' }],
)
export const KID_ME_FOLLOW = P('kid.me.follow', 'Stay on him. I want to see more.', 'Add him to the list. Who else have you got?', 'Good. Follow him.')
export const KID_ME_WHY = P('kid.me.why', 'What do you not like about him?', 'And the bad part?', 'What would keep you from drafting him?')
export const KID_ME_PASS = P('kid.me.pass', 'We have enough of those. Keep looking.', 'Not for us. What else is there?', 'I\'ll pass on that one.')
export const KID_RE_FOLLOW = P('kid.re.follow', 'Good. I already know where I sit next time.', 'He\'s on the list. I\'ll send you the reports.', 'You won\'t be sorry.')
export const KID_RE_WHY = P('kid.re.why', '{Doubt} That\'s my worry. I\'d still take him.', '{Doubt} Nobody is perfect at {age}.', 'Fair question. {Doubt}')
export const KID_RE_PASS = P('kid.re.pass', 'Ok. I\'ll remind you in five years.', 'Your call. I liked him.', 'Fine. Two more rinks this week.')

/* ═════════════ the owner ═════════════ */

export const OWNWIN_OPEN = P('ownwin.open',
  '{Streak} in a row. I am wearing the same tie until it ends.',
  'My wife asked why I am in a good mood. I told her: {streak} straight.',
  '{Streak} wins in a row. I almost didn\'t say anything. Nice work.',
  'People stop me in the street again. {Streak} straight. Keep going.',
)
export const OWNLOSS_OPEN = P('ownloss.open',
  '{Streak} losses. I keep hearing what the papers are saying.',
  'I watched it all again. {Streak} in a row. What\'s going on?',
  '{Streak} straight. What am I missing?',
  'I promised myself not to text after losses. That is {streak} now.',
)
export const OWNWIN_ME_SHARE = P('ownwin.me.share', 'Tell the players and the coach. They\'re the ones responsible.', 'Come down to the room and tell them yourself.', 'The coach deserves that message more than I do.')
export const OWNWIN_ME_HUMBLE = P('ownwin.me.calm', 'Thank you. It is a long season.', 'Enjoy it. We\'ll lose again someday.', 'Good stretch. We still have work to do.')
export const OWNWIN_ME_BIG = P('ownwin.me.big', 'Get used to it.', 'This is what I told you when you hired me.', 'You\'ll need another tie. We\'ve got more games to play.')
export const OWNWIN_RE_SHARE = P('ownwin.re.share', 'I will. Good answer.', 'You are right. I am coming down tomorrow.', 'I will send something to the room.')
export const OWNWIN_RE_HUMBLE = P('ownwin.re.calm', 'Sounds like you\'ve been through the playoffs before.', 'Let me have this one week.', 'Fine. I\'ll try to stay calm.')
export const OWNWIN_RE_BIG = P('ownwin.re.big', 'I like that. I will also remember it.', 'Good. Then I expect it.', 'Ha. Do not make me quote you.')
export const OWNLOSS_ME_PLAN = P('ownloss.me.plan', 'I\'m on it. I\'m changing the lineup and sticking with the plan.', 'I see it too. We fix it with this group first.', 'We are working on it every day. Give me two weeks.')
export const OWNLOSS_ME_BLAME = P('ownloss.me.blame', 'Ask the coach. I gave him a good team.', 'The coaches need to figure it out. I can\'t play for these guys.', 'We have had injuries and bad bounces. What do you want me to do?')
export const OWNLOSS_ME_OWN = P('ownloss.me.own', 'That is on me. I built it.', 'Be angry with me, not with them.', 'I\'m responsible for this team. I\'ll turn it around.')
export const OWNLOSS_RE_PLAN = P('ownloss.re.plan', 'Two weeks then.', 'Good. That is what I wanted to hear.', 'I will hold you to that.')
export const OWNLOSS_RE_BLAME = P('ownloss.re.blame', 'I didn\'t hire you to point fingers.', 'Hm. I expected a different answer.', 'I see.')
export const OWNLOSS_RE_OWN = P('ownloss.re.own', 'Few people say that to me. Fix it.', 'I respect that, but I want wins.', 'Alright. Go to work.')
export const HOW_ME = P('how.me', 'Checking in. Are you happy with where we are?', 'Anything on your mind about the club?', 'How do you see it from up there?')
export const HOW_RE = P('how.re',
  ['Very happy. Do not change anything.', { mood: 'high' }], ['I\'m sleeping fine.', { mood: 'high' }], ['You have my full support. Use it.', { mood: 'high' }],
  ['It is ok. I want {mandate}. You know that.', { mood: 'mid' }], ['I\'m patient, but I\'m paying attention.', { mood: 'mid' }], ['I\'m OK with it. I still expect {mandate}.', { mood: 'mid' }],
  ['No. And you know why.', { mood: 'low' }], ['I expected {mandate}. I do not see it yet.', { mood: 'low' }], ['People are asking me about your job now. I don\'t like that.', { mood: 'low' }],
)

/* ═════════════ the staff group ═════════════ */

export const SKID_COACH = P('skid.coach', '{Streak} straight. I\'ll take it.', 'Ok. {Streak} in a row. Ideas?', '{Streak} losses. They haven\'t quit on us. I\'d tell you.', 'I guess nobody slept. {Streak} straight.')
export const SKID_AGM = P('skid.agm', 'I can make some calls if we want to shake it up.', 'We have played {games} games. This happens to every team once.', 'I wouldn\'t touch the roster over one bad week.', 'We\'re in {place}. It\'s not the end of the world.')
export const SKID_COACH2 = P('skid.coach2', 'They need a day off or a kick. I can do either.', 'Legs or head. I\'m not sure which one it is.', 'I can skate them hard tomorrow or give them the day off.')
export const SKID_ME_REST = P('skid.me.rest', 'Give them a day off. No rink, no video.', 'Everyone take tomorrow off and get some rest.', 'Rest them. I want them fresh and ready to play.')
export const SKID_ME_WORK = P('skid.me.work', 'A hard practice spent entirely on our defensive zone play.', 'Back to defending. Until they\'re sick of it.', 'Work on our play in our own end.')
export const SKID_ME_CALM = P('skid.me.calm', 'Let\'s stick with it. It\'ll turn around.', 'Same plan. Let\'s stay calm here.', 'I like this group. Stay with it.')
export const SKID_RE_REST = P('skid.re.rest', 'I\'ll tell them. Somebody will come to the rink anyway.', 'They\'ll love you for a day.', 'Good. I could use one too.')
export const SKID_RE_WORK = P('skid.re.work', 'Bag skate it is. I\'ll bring the whistle.', 'Good. That\'s what I wanted to hear.', 'They\'re going to hate us both.')
export const SKID_RE_CALM = P('skid.re.calm', 'Ok. Thank you. That helps, honestly.', 'Copy. I\'ll tell them that came from you.', 'Good. That\'ll help keep the coaches calm too.')
export const DOWN_AGM = P('down.agm', 'With {name} out for {left}, we\'ve got a hole to fill.', 'Got the report. {name} is out {left}.', 'Looks like {name} will miss {left}. I hoped it\'d be less.')
export const DOWN_COACH = P('down.coach', 'I can shuffle guys around, but nobody can replace {last}.', 'We played before he got here. We can play without him, but it\'ll be tougher.', 'Give me a day with the lines.')
export const DOWN_ME_NEXT = P('down.me.next', 'Next man up. Somebody in that room wants those minutes.', 'We\'ve got guys who can do it. Give them a chance.', 'No excuses. This is a chance for somebody.')
export const DOWN_ME_MARKET = P('down.me.market', 'Find out who is available. Quietly.', 'I\'ll look at the market. Give me names.', 'Start a list. Someone who can help now.')
export const DOWN_ME_HIM = P('down.me.him', 'First, how\'s he doing? Can someone go see him?', 'I\'m calling him tonight. Then we talk hockey.', 'Someone drive him home today. Hockey can wait an hour.')
export const DOWN_RE_NEXT = P('down.re.next', 'I\'ll say exactly that in the room.', 'I know who I want to see there.', 'Good. They\'ll like that.')
export const DOWN_RE_MARKET = P('down.re.market', 'I\'m on it. I\'m open to trades.', 'I\'ll have names tomorrow. They won\'t be cheap.', 'OK. Everyone knows we\'re short, so expect high prices.')
export const DOWN_RE_HIM = P('down.re.him', 'I\'m with him now. He says thanks.', 'Good. I\'ll go by after practice.', 'He\'ll like that. So will the others.')

/* ═════════════ the old friend ═════════════ */

export const OLD_OPEN = P('old.open',
  'It\'s been {days} days since I stopped playing. I\'m still getting used to having mornings free.',
  'I miss the bus. Can you believe that? The BUS.',
  'I was talking to myself watching your last game at home.',
  'Even the mailman thinks I\'m hurt because I\'m home so much. I\'m fine.',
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
export const LETGO_GM = P('letgo.gm', 'Tried you. Call me back when you have a minute.', 'Missed you. It\'s about one of yours. I\'m around until {until}.', 'No answer. Fine. I\'ll try someone else after {until}.')
export const LETGO_AGENT = P('letgo.agent', 'Tried to reach you. I have a player for you. Call me before {until}.', 'You\'re busy, I get it. {last} won\'t wait past {until}.', 'It\'s {agent}. Call me. I think you want this one.')
export const GONE_GM = P('gone.gm', 'Never mind {last}. I went another way.', 'You didn\'t call back. It\'s off the table.', 'Too late. We moved on.')
export const GONE_AGENT = P('gone.agent', 'I stopped waiting for your call. Next time pick up.', 'Forget {last}. I\'m talking to other people now.', 'OK, I get why you didn\'t answer.')

/* ═════════════ the reason is gone: one last word ═════════════ */

export const OVER_HURT = P('over.hurt',
  ...v('quiet', 'They cleared me. Good to be back.', 'Doctor signed the paper. I can play.', 'Back in the room. Thanks for everything.'),
  ...v('loud', 'I\'M BACK. Somebody tell the coach.', 'Glad to be out of the press box.', 'Cleared!! Tell everybody to pass me the puck.'),
  ...v('dry', 'I\'m out of the press box. The popcorn was OK.', 'Cleared to play. My couch will miss me.', 'I\'m done working with the trainer.'),
)
export const OVER_TIRED = P('over.tired', 'Forget what I said about {last}. The rest helped. He looks fine.', 'Never mind {last}. He jumped around this morning like a kid.', '{last} got his legs back. No need for an answer.')
export const OVER_SHUT = P('over.shut',
  ...v('shark', 'Window\'s closed. You missed a good one.', 'Too late for both of us. The window is shut.', 'We\'re out of time. I\'ll be back when we can make a deal again.'),
  ...v('stone', 'The window is closed. Another time.', 'No more trades now. That settles it.', 'It is too late for a deal. Good luck.'),
  ...v('straight', 'We can\'t make trades now. Let\'s talk when we can.', 'Well, the window shut on us. Next time.', 'Too late to do anything now. No harm done.'),
)
export const OVER_FEELHURT = P('over.feelhurt',
  ...v('shark', 'Saw {last} got hurt. I\'ll pass for now.', 'Heard about {last}. Call me when he skates.', 'Now that {last} is hurt, I\'m out of the deal. Tough break.'),
  ...v('stone', 'I heard {last} is hurt. Never mind.', 'I read about {last}. Let\'s look elsewhere.', 'With {last} hurt there is nothing to discuss.'),
  ...v('straight', 'Sorry about {last}. Forget my call, get him healthy.', 'I heard about {last}. Let us leave it there. Hope it isn\'t bad.', 'Tough news on {last}. We\'ll talk another time.'),
)
export const OVER_FA = P('over.fa', '{last} signed with {newClub}. You can cross him off.', 'Just letting you know {last} is with {newClub} now.', '{newClub} got {last}. Next time pick up a bit faster.')
export const OVER_ASK = P('over.ask', '{last} signed, so that question is answered. Pleasure.', 'It\'s signed. {last} is happy, I\'m happy.', 'The deal for {last} is signed. I think we\'re done here.')
export const OVER_SKID = P('over.skid', 'We won one. I\'ll sleep tonight. Forget the question.', 'We finally broke the skid. Don\'t change anything.', 'Finally. One win and they\'re singing in there. Never mind.')
export const OVER_OWNLOSS = P('over.ownloss', 'A win. Good. You do not have to answer that.', 'That is better. I take back half of what I wrote.', 'We won. My wife says I can talk to people again.')
export const OVER_OWNWIN = P('over.ownwin', 'Well. It was nice while it lasted.', 'All streaks end. I was hoping for one more week.', 'Back to losing sleep. It was a good run.')
export const OVER_KID = P('over.kid', '{last} is drafted now. You can forget my question.', 'Too late on {last}. He heard his name at the draft.', 'The draft answered it for you. {last} is taken.')
export const OVER_DLC = P('over.dlc', 'The deadline\'s passed. I\'m fine coaching the guys I\'ve got.', 'Good. Now I know who we\'ve got.', 'We can\'t trade now. I\'ll make it work.')

/* ═════════════ deadline week ═════════════ */

export const DLGM_OPEN = P('dlgm.open',
  ...v('shark', '{Left} until the deadline. Are you buying or selling?', '{Left} until the deadline. I like to move early. What are your plans?', 'Everyone\'s lying to me this week. {Left} until the deadline. What are your plans?'),
  ...v('stone', '{Left} until the deadline. Are you planning anything?', 'I ask everyone once. {Left} to go. Buyer or seller?', 'Deadline\'s in {left}. Can I count on a deal with you?'),
  ...v('straight', '{Left} to the deadline. Are you doing anything or can I stop refreshing?', 'Checking in before it gets silly. {Left}. Are you in the market?', '{Left} left. If we\'re going to make a deal, let\'s get it done before the last hour.'),
)
export const DLGM_ME_BUY = P('dlgm.me.buy', 'Buying. Who could I get from {city}?', 'I\'d add somebody. What would you move?', 'Yeah, I\'m looking. Who\'s one player you\'d move?', 'Buying, if the price is sane. Who is available over there?')
export const DLGM_ME_LISTEN = P('dlgm.me.listen', 'I listen to everybody until the clock runs out.', 'Open to ideas. If you have a serious one, send it.', 'Haven\'t decided. Convince me.', 'My phone is on. That\'s all I can say today.')
export const DLGM_ME_QUIET = P('dlgm.me.quiet', 'Neither. I like my team.', 'Nothing planned. Boring year.', 'We\'re done. I\'ll watch the rest of you panic.', 'Hiding.')
export const DLGM_RE_BUY = P('dlgm.re.buy', '{mover}. For the right price.', 'You could ask me about {mover}.', 'I\'d talk about {mover}. Not much else.', 'If it\'s {mover}, we can start today.')
export const DLGM_RE_BUY_NONE = P('dlgm.re.none', 'Nobody I want to lose. But put a name in front of me.', 'I\'m not selling much. Try me.', 'I don\'t have anyone in mind yet. That could change this week.')
export const DLGM_RE_LISTEN = P('dlgm.re.listen', 'Same here. Good.', 'Fine. Then we both sit by the phone.', 'Sounds like a yes to me.', 'Ok. At least you answered.')
export const DLGM_RE_QUIET = P('dlgm.re.quiet', 'Lucky man.', 'I don\'t believe you, but fine.', 'Then go home early on deadline day. I would.', 'Ha. Enjoy the show.')

export const DLC_OPEN = P('dlc.open',
  '{Left} until the deadline. I\'d like {need}, but I can get by without it.',
  'I know you\'re busy this week. All I need is {need}.',
  'The boys read the rumours all day. For what it\'s worth, I\'d take {need}.',
  '{Left} to go. I can win with this group. Having {need} would make it easier.',
)
export const DLC_ME_LOOK = P('dlc.me.look', 'I see it too. I\'m looking. No promises.', '{Need} is on my list as well.', 'If the price is right you get your man.')
export const DLC_ME_GROUP = P('dlc.me.group', 'We go with this group. You can tell them that.', 'I believe in the ones we have. Say it in the room.', 'Nobody\'s leaving. Tell them to ignore the rumors.')
export const DLC_ME_COST = P('dlc.me.cost', 'And who would you give up for it?', 'What would you pay?', 'Who would you give up for that?')
export const DLC_RE_LOOK = P('dlc.re.look', 'That\'s all I ask.', 'Good. I won\'t say anything to the players.', 'Then I\'ll let you get back to work.')
export const DLC_RE_GROUP = P('dlc.re.group', 'They\'ll like hearing that. I do too.', 'I\'ll tell them in the morning. That helps.', 'Good. Then we stop looking at phones and practise.')
export const DLC_RE_COST = P('dlc.re.cost', 'Now you see why I coach and you sign the papers.', 'Nobody I like. So, difficult.', 'Not the kids. After that it\'s your problem.')

/* ═════════════ the captain, on a run ═════════════ */

export const CAPT_OPEN = P('capt.open',
  ['{Streak} straight. You should hear how loud it is in there.', { kind: 'W' }], ['{Streak} in a row. Nobody is allowed to change seats on the plane now.', { kind: 'W' }], ['We\'ve won {streak}. The guys are having fun. Thought you\'d like to hear that from the room.', { kind: 'W' }],
  ['{Streak} losses. We\'re not hiding from it. I wanted you to hear that from us.', { kind: 'L' }], ['We had a players-only meeting after the game. {Streak} straight is on us.', { kind: 'L' }], ['{Streak} in a row. Nobody is pointing fingers. I would tell you.', { kind: 'L' }],
)
export const CAPT_ME_EASY = P('capt.me.easy',
  ['Don\'t touch anything. Not even the music.', { kind: 'W' }], ['Tell them I\'m proud of them. Then hide the newspapers.', { kind: 'W' }], ['Enjoy it. You earned it, all of you.', { kind: 'W' }],
  ['I\'m not blowing this up. Tell the room that.', { kind: 'L' }], ['I believe you. I still have faith in this team.', { kind: 'L' }], ['Thanks for telling me. I\'m with you guys.', { kind: 'L' }],
)
export const CAPT_ME_PUSH = P('capt.me.push',
  ['Good. Don\'t let them get comfortable.', { kind: 'W' }], ['{Streak} doesn\'t win us anything. Keep the guys focused.', { kind: 'W' }], ['I want one more year with you in charge.', { kind: 'W' }],
  ['Talking is fine. I want to see it on the ice.', { kind: 'L' }], ['Then lead them out of it.', { kind: 'L' }], ['You wear a letter. I want you handling it next time.', { kind: 'L' }],
)
export const CAPT_RE_EASY = P('capt.re.easy', 'They\'ll like that.', 'I\'ll tell them. Thanks.', 'Ok. That goes a long way in here.', 'Will do.')
export const CAPT_RE_PUSH = P('capt.re.push', 'Got it. I\'ll start with myself.', 'Fair. You\'ll see it.', 'Ok. Some of them won\'t like it. I\'ll do it anyway.', 'Understood.')

/* ═════════════ the playoffs ═════════════ */

export const POCAPT_OPEN = P('pocapt.open',
  ['We\'re up {us}-{them} on {opp}. Nobody in here says it out loud.', { lead: 'up' }], ['{us}-{them}. Pretty quiet over at {opp}.', { lead: 'up' }], ['Up {us}-{them}. The guys are calm. It\'s almost scary.', { lead: 'up' }],
  ['We\'re down {them}-{us}. The guys still think we can win.', { lead: 'down' }], ['{them}-{us} for {opp}. We know what we did wrong. We watched it twice.', { lead: 'down' }], ['We\'re down {them}-{us}. The room was quiet afterward. I think that\'s a good sign.', { lead: 'down' }],
  ['{us}-{them}. It\'s a new series now.', { lead: 'even' }], ['We\'re tied with {opp}. Everyone\'s banged up but nobody\'s complaining.', { lead: 'even' }], ['{us}-{them} against {opp}. This is why we play.', { lead: 'even' }],
)
export const POCAPT_ME_CALM = P('pocapt.me.calm', 'I trust this room. Get some sleep.', 'One game at a time. You know how this works.', 'Nothing to add. You guys have it.', 'Focus on playing and getting your rest. I\'ll handle the rest.')
export const POCAPT_ME_PUSH = P('pocapt.me.push', 'Next one is the biggest one yet. Be the best man on the ice.', 'The guys look up to you now. Set an example.', 'I want {opp} to hate playing against you.', 'Let\'s get it all done before summer.')
export const POCAPT_RE_CALM = P('pocapt.re.calm', 'Thanks. We\'re good.', 'I\'ll pass it on. See you at the rink.', 'Sleep. Ha. I\'ll try.', 'That helps.')
export const POCAPT_RE_PUSH = P('pocapt.re.push', 'That\'s the plan.', 'I\'ve been waiting my whole life for these.', 'You\'ll get all of it.', 'Ok. Watch.')
export const POOWN_OPEN = P('poown.open',
  ['We beat {opp}. I have not sat down for an hour.', { cup: false }], ['We knocked out {opp}. Feels good to keep playing.', { cup: false }], ['We made it through. I was shaking hands with people I didn\'t even know.', { cup: false }],
  ['We won it. I do not have words. Come and find me.', { cup: true }], ['We won it all. I\'m sitting in the parking lot crying.', { cup: true }], ['I waited so long for this. Thank you. Thank you.', { cup: true }],
)
export const POOWN_ME_ROOM = P('poown.me.room', 'Go down and tell the boys. They\'d love it.', 'It\'s theirs. Go shake their hands.', 'Thank the players. I only watched.')
export const POOWN_ME_CALM = P('poown.me.calm', 'We enjoy it tonight. Tomorrow I\'m back at the desk.', 'Enjoy tonight. We\'re back to work tomorrow.', 'I\'m happy too. I\'m keeping it to myself.')
export const POOWN_ME_BIG = P('poown.me.big', 'You hired the right man.', 'Told you. This group is special.', 'Remember tonight when we talk money.')
export const POOWN_RE_ROOM = P('poown.re.room', 'I am on my way down.', 'Yes. You are right. I am going.', 'I will bring something to drink.')
export const POOWN_RE_CALM = P('poown.re.calm', 'You are a strange man. Good night.', 'Fine. Tonight, then.', 'I\'ll do enough celebrating for both of us.')
export const POOWN_RE_BIG = P('poown.re.big', 'Ha. Tonight you can say anything.', 'Tonight I agree.', 'I will deny that I read this.')
export const POGM_OPEN = P('pogm.open',
  ...v('shark', 'We\'re done for the year and you\'re still playing. I hate it. Good luck.', 'I\'m watching from home. Go win this one.', 'Our season\'s over. Beat them so I can say we lost to the best.'),
  ...v('stone', 'Our season is over. I wish you luck with yours.', 'You\'re still playing and we\'re done. Congrats.', 'I will watch your next one. Good luck.'),
  ...v('straight', 'We\'re finished here. I\'m pulling for you guys now.', 'All done in {city}? Enjoy the next few weeks.', 'Season\'s over for us. Go have fun with it. I mean that.'),
)
export const POGM_ME_THANKS = P('pogm.me.thanks', 'Thanks. That means something from you.', 'Appreciate it. {City} will be back.', 'Kind of you. Get some rest.')
export const POGM_ME_JOKE = P('pogm.me.joke', 'I\'ll send you a hat.', 'How\'s the golf?', 'Save me a seat on the couch, just in case.')
export const POGM_ME_COLD = P('pogm.me.cold', 'Busy here. Bye.', 'No time. We\'re working.', 'Call me in July.')
export const POGM_RE_THANKS = P('pogm.re.thanks', 'Any time. Now get off the phone.', 'Of course. Talk in the summer.', 'You\'d do the same.')
export const POGM_RE_JOKE = P('pogm.re.joke', 'Terrible. Thanks for asking.', 'Ha. Fair enough.', 'I walked into that one.')
export const POGM_RE_COLD = P('pogm.re.cold', 'Right. Good luck.', 'Ok then.', 'Sure.')

/* ═════════════ the owner rings about the GM's own contract ═════════════ */

export const BOARD_RING = P('board.ring',
  ['It is about your contract. You have a year left and I would rather not wait. {Years} at {money} a season. Read it and tell me before the draft.', { kind: 'early' }], ['Good news for once. I want to keep you. {Years} at {money} a season. The contract\'s ready. Let me know before the draft.', { kind: 'early' }], ['I don\'t like having just one year left on your deal. How about {years} at {money}? Take a look. We\'ve got until the draft.', { kind: 'early' }],
  ['Your contract is up and I want you back. {Years} at {money} a season. I need an answer before the draft.', { kind: 'final' }], ['Your deal ran out. The new one says {years}, {money} a season. Read it, and tell me before the draft.', { kind: 'final' }], ['I want you back as GM. {Years} at {money}. The contract\'s ready. Please sign before the draft.', { kind: 'final' }],
  ['You said no to me last summer and then we had this season. {Years}, {money}. That is the number. I need to know before the draft.', { kind: 'proveIt' }], ['I\'ll be quick. {Years} at {money}. That\'s final. Let me know before the draft.', { kind: 'proveIt' }], ['{Years} at {money}. Show me something and we talk again. You have until the draft to sign it.', { kind: 'proveIt' }],
)
