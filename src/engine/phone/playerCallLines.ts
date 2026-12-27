/**
 * What is said on a player's call (docs/PHONE.md, "When a player calls"). Two halves:
 * your answers as speech (SAY, by what the call is about and which answer it is), and
 * the lines of the exchange. Conditions are equality or min/max on the facts
 * playerCall.ts passes; a line with a slot nobody filled is never picked.
 */
import type { ContentVariant } from '@engine/story/contentEngine'

type Cond = ContentVariant['conditions']
const L = (id: string, cond: Cond, ...lines: string[]): ContentVariant[] =>
  lines.map((text, i) => ({ id: `pc.${id}.${i + 1}`, ...(cond ? { conditions: cond } : {}), text }))

/* ═════════════ what you ask ═════════════ */

export const ASK_POOL: Record<string, ContentVariant[]> = {
  why: L('ask.why', {}, 'What happened?', 'Walk me through it. What changed?', 'Where is this coming from?', 'Start from the beginning. What\'s going on?'),
  want: L('ask.want', {}, 'What do you want from me?', 'What would you like me to do about it?', 'Tell me what you need to hear.', 'What does a good answer look like to you?'),
  coach: L('ask.coach', {}, 'What did {coach} tell you?', 'Have you talked to {coach} about it?', 'What does {coach} say?', 'Did you take this to {coach} first?'),
  number: L('ask.number', {}, 'What are you looking for?', 'What does the deal look like in your head?', 'Give me an idea. How much, how long?'),
  mind: L('ask.mind', {}, 'Is there anything that would change your mind?', 'Is this done, or can I still fix it?', 'What would have to happen for you to stay?'),
  room: L('ask.room', {}, 'How is the room taking it?', 'What are the guys saying?', 'What is it like in there right now?'),
  form: L('ask.form', {}, 'How do you feel on the ice?', 'Is it getting into your game?', 'How has it been out there for you?'),
  plan: L('ask.plan', {}, 'Have you thought about what comes next?', 'What do you want to do after this?', 'What does September look like for you now?'),
  sure: L('ask.sure', {}, 'Are you sure about this?', 'Is there one more in you?', 'How settled is this in your head?'),
  rather: L('ask.rather', {}, 'Which job do you see yourself in?', 'What would you want to do here?', 'What kind of work are you after?'),
  mates: L('ask.mates', {}, 'Who do you still know in our room?', 'Anybody left here from your day?', 'You\'d know some of these guys, wouldn\'t you?'),
  else: L('ask.else', {}, 'Have you asked anybody else?', 'Who else have you called?', 'Is anyone else in on this?'),
  home: L('ask.home', {}, 'How is life without hockey?', 'What are you doing with yourself these days?', 'How\'s home?'),
  bother: L('ask.bother', {}, 'What bothers you about it?', 'What is it you don\'t like?', 'How strongly do you feel about this?'),
}

/* ═════════════ what he answers ═════════════ */

export const TOLD_POOL: ContentVariant[] = [
  // a man who used to play for you
  ...L('rather.coach', { ask: 'rather', state: 'coach' }, 'On the bench. I want to work with players.', 'Coaching. I\'ll run the cones if that\'s what you have.', 'I want to teach. The rest I can learn.'),
  ...L('rather.scout', { ask: 'rather', state: 'scout' }, 'Scouting. Give me a car and a schedule.', 'I like watching players and arguing about them. So, scouting.', 'I\'d rather be in a cold rink with a notebook than behind a desk.'),
  ...L('rather.office', { ask: 'rather', state: 'office' }, 'Your side of it, one day. I know I don\'t start there.', 'The office. I want to know how a team gets built.', 'Management, in the end. I\'ll scout to get there.'),
  ...L('mates.many', { ask: 'mates', many: 'yes' }, '{Mates}. I played with both of them.', '{Mates} are still there. That would be strange, telling them what to do.', 'I shared a room with {mates}. They\'d give me a hard time.'),
  ...L('mates.one', { ask: 'mates', many: 'no' }, '{Mates}. He\'s about the last one left.', 'Only {mates}. The rest moved on.', '{Mates} and I were in the same room. That\'s all that\'s left of it.'),
  ...L('else', { ask: 'else' }, 'No. You\'re the first.', 'Nobody yet. If you say no, I\'ll start down the list.', 'Not yet. I wanted to try here before I tried the others.'),
  ...L('home.out', { ask: 'home', state: 'out' }, 'Quiet. I like it that way.', 'Good. I told everybody I was finished, and I sleep fine.', 'It\'s good. I don\'t miss the bus.'),
  ...L('home.rest', { ask: 'home', state: 'rest' }, 'I\'m still getting used to it. I promised myself some time.', 'It\'s good. I\'m in no rush to do anything.', 'Slow. I think I like slow, for now.'),
  ...L('home.want', { ask: 'home', state: 'want' }, 'Too quiet. I\'ve been looking for something to do.', 'I\'ve painted everything there is to paint.', 'I\'m restless, if I\'m honest.'),
  // his minutes, by what the game log says
  ...L('why.sat', { ask: 'why', about: 'ice', state: 'sat' },
    'I\'ve sat out {missed} of the last {window}. I\'m healthy. That\'s what happened.',
    '{Missed} of the last {window} in a suit. Nothing wrong with me.',
    'I count {missed} scratches in {window} games. I tape my sticks and then I go upstairs.',
    'You\'ve played {window} and I\'ve watched {missed} of them. It adds up.'),
  ...L('why.less', { ask: 'why', about: 'ice', state: 'less' },
    'I was at {avg} a night. The last five I\'m at {toi}. I can count.',
    '{Toi} a night lately. It was {avg}. Nobody has told me what I did.',
    'It used to be {avg}. Now it\'s {toi}. I\'m sitting there with my legs going cold.',
    'Look at the sheet. {Avg} a night over the season, {toi} over the last five.'),
  ...L('why.same', { ask: 'why', about: 'ice', state: 'same' },
    'I\'m at {avg} a night and I\'ve been there all season. I want to see what I can do with more.',
    'Nothing happened. That\'s the point. {Avg} a night, and it stays {avg} whatever I do.',
    '{Avg} a night. I know exactly how my game is going to go before I get to the rink.'),
  ...L('why.goalie', { ask: 'why', about: 'ice', state: 'goalie' },
    'I\'ve been in for {gp} of {teamGp}. You can\'t find a rhythm like that.',
    '{Gp} games out of {teamGp}. Practice shots don\'t help me with that.',
    'You\'ve played {teamGp} and I\'ve had {gp}. I\'m a goalie. I get better by playing.'),
  ...L('why.none', { ask: 'why', about: 'ice', state: 'none' },
    'I haven\'t played a game yet and I already know where I\'m going to be.',
    'Nothing yet. I\'d like to talk about it before it does.',
    'I\'d rather bring it up now than in the middle of a season.'),
  // the deal
  ...L('why.deal', { ask: 'why', about: 'deal' },
    'I\'ve got {left} on it. That goes quicker than you think.',
    'I\'m {age}. This is the contract that matters for me.',
    '{Left} left. I\'d like to know before somebody else decides it for me.',
    'It\'s {left}. Every time I have a bad week I wonder what it costs me.'),
  // out of sorts, by what is actually wrong
  ...L('why.losing', { ask: 'why', about: 'mood', state: 'losing' },
    'We\'ve won {wins} of the last {window}. I take that home with me.',
    '{Wins} in the last {window}. I don\'t sleep after those.',
    'It\'s the losing. {Wins} in {window}. I hate coming in after a loss, and it\'s every other day.'),
  ...L('why.dry', { ask: 'why', about: 'mood', state: 'dry' },
    '{Last5}. I know what I\'m here to do and I\'m not doing it.',
    'Look at the last five. {Last5}. It\'s all I think about.',
    '{Last5}. Every shot I miss, I\'m still thinking about it on the bench.'),
  ...L('why.moodice', { ask: 'why', about: 'mood', state: 'less' },
    '{Toi} a night. It was {avg}. It\'s hard to feel part of it.',
    'My ice has gone from {avg} to {toi}. I noticed. Everybody notices.',
    'I sit a lot more than I did. {Toi} a night now.'),
  ...L('why.moodsat', { ask: 'why', about: 'mood', state: 'sat' },
    'I\'ve watched {missed} of the last {window}. You try being cheerful about that.',
    '{Missed} scratches in {window} games. That\'s most of it.',
    'It\'s hard to be part of a team from the press box. {Missed} of the last {window}.'),
  ...L('why.mooddeal', { ask: 'why', about: 'mood', state: 'deal' },
    'I\'ve got {left} on my deal. It\'s in the back of my head all day.',
    'Not one thing. {Left} left on the contract doesn\'t help.',
    'I don\'t know where I\'ll be living in a year. {Left} on the deal. That wears on you.'),
  ...L('why.moodnone', { ask: 'why', about: 'mood', state: 'none' },
    'I can\'t point at one thing. If I could I\'d fix it.',
    'It\'s a long season. Some of them get long earlier.',
    'Nothing I can put a date on. It\'s been building.'),
  // why he wants out
  ...L('why.outbroken', { ask: 'why', about: 'out', state: 'broken' },
    'You told me "{promised}". That didn\'t happen. That\'s when I started thinking about it.',
    '"{Promised}". Your words. I waited for it.',
    'I believed you when you said "{promised}". I\'m done waiting.'),
  ...L('why.outice', { ask: 'why', about: 'out', state: 'less' },
    '{Toi} a night. It was {avg}. I can get {avg} somewhere else.',
    'I\'m at {toi}. I\'ve got good years left and I\'m spending them sitting down.',
    'I went from {avg} to {toi} a night. What would you do?'),
  ...L('why.outsat', { ask: 'why', about: 'out', state: 'sat' },
    'I\'ve watched {missed} of the last {window}. There\'s a team out there that would play me.',
    '{Missed} scratches in {window}. I didn\'t come here to watch.',
    'You\'ve dressed somebody else {missed} times in {window}. I got the hint.'),
  ...L('why.outlosing', { ask: 'why', about: 'out', state: 'losing' },
    '{Wins} of the last {window}. I\'m {age}. I want to play for something.',
    'We\'ve won {wins} of the last {window}. I don\'t see it turning.',
    'I want to win. We\'ve done it {winsTimes} in the last {window}.'),
  ...L('why.outnone', { ask: 'why', about: 'out', state: 'none' },
    'No one thing. I come to the rink and I don\'t want to be there. That\'s new for me.',
    'It isn\'t the guys. I need something different, and I\'ve needed it for a while.',
    'I\'ve tried to talk myself out of it. It didn\'t take.'),
  // the coach
  ...L('coach.gm', { ask: 'coach', state: 'gm' },
    'He said talk to you. You make the lines.',
    'He told me it wasn\'t him. He said it was your board.',
    'He pointed upstairs. That\'s why I\'m calling you.'),
  ...L('coach.cold', { ask: 'coach', state: 'cold' },
    'He wants more. {Last5}. I can\'t argue with him on that.',
    'He showed me my last five. {Last5}. He said that\'s the reason.',
    'He says it\'s about production. {Last5}.'),
  ...L('coach.ahead', { ask: 'coach', state: 'ahead' },
    'He likes {ahead} ahead of me. He didn\'t say for how long.',
    'He told me {ahead} have the spot. He didn\'t tell me what I\'m missing.',
    'I asked him. He said {ahead}, and then he had a meeting.'),
  ...L('coach.one', { ask: 'coach', state: 'one' },
    'He likes {ahead} ahead of me. He didn\'t say for how long.',
    'He told me {ahead} has the spot. That was the whole talk.',
    'He said {ahead} is his guy right now. I asked what right now means.'),
  ...L('coach.none', { ask: 'coach', state: 'none' },
    'He said he has nothing against me. I\'d like to see that on the ice.',
    'He told me to keep going. I didn\'t get more than that.',
    'We talked for about a minute. He said be ready.'),
  // the number
  ...L('number', { ask: 'number' },
    'My agent does the math. He says {price} a year, {term}.',
    'Around {price}. {Term}. {Agent} can give you the rest.',
    '{Term} at {price}. I told {agent} I\'d like it done here if it gets close.'),
  // can it be fixed
  ...L('mind.ice', { ask: 'mind', state: 'ice' },
    'If I was playing? Then we\'re having a different talk.',
    'Give me real minutes and ask me again. I don\'t want to move for the sake of it.',
    'I liked it here when I played. So yes. That would do it.'),
  ...L('mind.no', { ask: 'mind', state: 'no' },
    'No. I went over it a lot before I called.',
    'I don\'t think so. I\'m past that.',
    'If there was, I\'d have asked you for it. I want a move.'),
  // the room
  ...L('room.good', { ask: 'room', state: 'good' },
    'The room\'s good. This is mine, it isn\'t theirs.',
    'They\'re fine. It\'s a good group. They know I\'m calling you.',
    'Everybody\'s loose in there. I\'m trying not to be the one who isn\'t.'),
  ...L('room.fine', { ask: 'room', state: 'fine' },
    'Depends who you sit next to. Some guys have an opinion.',
    'Nobody\'s making a thing of it. They ask me and I change the subject.',
    'It\'s all right. A few of them told me to call you.'),
  ...L('room.bad', { ask: 'room', state: 'bad' },
    'It\'s quiet in there. I\'m not the only one with something on his mind.',
    'Not great. You should come down and stand in it for a while.',
    'Guys get dressed, play and go home. That tells you something.'),
  // his game
  ...L('form.cold', { ask: 'form', state: 'cold' },
    'Honestly? {Last5}. So yes, it is.',
    '{Last5}. I\'m half a second late on everything.',
    'You\'ve seen it. {Last5}.'),
  ...L('form.hot', { ask: 'form', state: 'hot' },
    'The game\'s fine. {Last5}. I leave it at the door.',
    '{Last5}. The rink is the one place I don\'t think about it.',
    'I\'m playing well. {Last5}. This is separate.'),
  ...L('form.ok', { ask: 'form', state: 'ok' },
    'I\'m all right out there. I could be better.',
    'Some nights yes, some nights no.',
    'I\'m doing my job. I don\'t feel like I\'m doing much more than that.'),
  // after hockey
  ...L('plan.out', { ask: 'plan', state: 'out' },
    'Nothing with a schedule. I want to be home.',
    'I\'m done with rinks for a while. Maybe for good.',
    'Sleep in. Then we\'ll see. Not hockey, I don\'t think.'),
  ...L('plan.stay', { ask: 'plan', state: 'stay' },
    'I\'d like to stay in the game. {Job}, if somebody would have me.',
    'I\'ve thought about being {job}. I don\'t know if I\'d be any good.',
    'I don\'t want to leave hockey. I just can\'t play it any more. {Job}, maybe.'),
  ...L('sure.maybe', { ask: 'sure', state: 'maybe' },
    'Most days. Ask me in the morning when nothing hurts.',
    'About ninety percent. The other ten is why I called you first.',
    'I was, until you asked me like that.'),
  ...L('sure.no', { ask: 'sure', state: 'no' },
    'I\'m sure. I wouldn\'t have called otherwise.',
    'Yes. I made my peace with it.',
    'It\'s done. I\'m not calling to be talked out of it.'),
  ...L('bother.soft', { ask: 'bother', state: 'soft' },
    'I\'ve never done it, that\'s all. If I know why, I can do it.',
    'I don\'t hate it. I want to know it\'s for a reason.',
    'Mostly that I found out from the lineup. Explain it and I\'ll listen.'),
  ...L('bother.hard', { ask: 'bother', state: 'hard' },
    'It isn\'t what I do. I\'ve built my whole game on something else.',
    'I don\'t see it. You\'d be paying me to be somebody else.',
    'I\'ll be straight with you, I don\'t want it. It would take a lot.'),
  // what he is after: the answer that would sit best with him
  ...L('want.promise', { ask: 'want', state: 'promise' },
    'Something I can hold you to. A date, not a feeling.',
    'Tell me what\'s going to change, and when.',
    'I want you to commit to something. Then I\'ll leave you alone.'),
  ...L('want.supportive', { ask: 'want', state: 'supportive' },
    'I don\'t need anything fixed today. I want to know you\'re on my side.',
    'Honestly? I just needed somebody up there to hear it.',
    'Tell me I still matter here. That would go a long way.'),
  ...L('want.firm', { ask: 'want', state: 'firm' },
    'The truth. If it\'s bad, say it. I can work with bad.',
    'Don\'t be nice about it. Tell me what you see.',
    'A straight answer. I get enough of the other kind.'),
]

/* ═════════════ what you say: the four answers, about each thing ═════════════ */

type Say = Partial<Record<string, string[]>>
export const SAY: Record<string, Say> = {
  iceTime: {
    promise: ['You\'re going to play more. That\'s a promise.', 'I\'ll get you a bigger role. You have my word.'],
    supportive: ['I see the work. Keep pushing and it will come.', 'You\'re close. I like where your game is going.'],
    firm: ['Earn it. The guys ahead of you did.', 'Ice time isn\'t handed out here. Take it off somebody.'],
    dismissive: ['Everybody wants more ice. I don\'t have time for this one.', 'Play your shifts and let us worry about the rest.'],
  },
  scratched: {
    promise: ['You\'ll be back in. I\'ll see to it.', 'You\'re not staying up there. I promise you that.'],
    supportive: ['It\'s a rest. It isn\'t a verdict on you.', 'Nobody has given up on you. Don\'t read it that way.'],
    firm: ['The lineup is earned. Right now others are earning it.', 'You sat because somebody else played better. Change that.'],
    dismissive: ['You were scratched. It happens to people. Move on.', 'I\'m not going over the lineup with you.'],
  },
  movedDown: {
    promise: ['You\'ll get your minutes back. I give you my word.', 'I\'ll see that you play more than this.'],
    supportive: ['I haven\'t given up on you higher up. Not close.', 'I know what you can do in a bigger spot. That hasn\'t changed.'],
    firm: ['Win your battles down there and you move back up. That\'s how it works.', 'You were moved because it wasn\'t working. Show me it can.'],
    dismissive: ['Play where you\'re put.', 'It\'s a line, not a prison. Get on with it.'],
  },
  sentDown: {
    promise: ['I\'ll tell you where you stand from now on, before it happens.', 'You\'ll hear the next one from me. My word on that.'],
    supportive: ['You\'re there to play a lot. I want you back up here.', 'It\'s minutes I can\'t give you up here right now. That\'s all it is.'],
    firm: ['You weren\'t ready. Get ready.', 'I need more from you than I was getting. That\'s why.'],
    dismissive: ['Report, play, and stop calling me.', 'It\'s done. There\'s nothing to discuss.'],
  },
  future: {
    promise: ['I want you here. We\'re doing a new deal.', 'You\'re getting a contract. I\'ll see to it.'],
    supportive: ['You matter to this team. Don\'t lose sleep over it.', 'We value you. That isn\'t in question.'],
    firm: ['It depends how you play. I won\'t tell you anything else.', 'Give me a reason to write the number. That\'s where we are.'],
    dismissive: ['This isn\'t the time for that.', 'Leave it to your agent. I have a game to think about.'],
    price: ['That\'s more than I have in mind. Come down and it gets done quickly.', 'I can\'t get to that number. Talk to {agent} and find me a lower one.'],
  },
  contractSnub: {
    promise: ['I want it done. We\'ll go back to the table and finish it.', 'You\'re getting a deal here. I\'m telling you that myself.'],
    supportive: ['The talks went wrong. How I see you didn\'t.', 'I want you here. A bad week with {agent} doesn\'t change that.'],
    firm: ['The number was too high. Play up to it and we talk again.', 'We were too far apart. That can change if you play up to it.'],
    dismissive: ['Take it up with {agent}.', 'Talks break off. That\'s how it goes.'],
    price: ['That\'s more than I have in mind. Come down and it gets done quickly.', 'I can\'t get to that number. Find me a lower one and I\'ll sign it.'],
  },
  tradeRequest: {
    promise: ['All right. I\'ll find you a move.', 'I hear you. I\'ll make the calls and get you somewhere.'],
    supportive: ['I don\'t want to lose you. You\'re a big part of what we do.', 'I want one more chance to make this right with you.'],
    firm: ['No. You\'re under contract and I need you here.', 'I\'m not trading you. You should hear that from me.'],
    dismissive: ['You signed a contract. Honour it.', 'I don\'t trade people because they\'re in a mood.'],
    fix: ['What if you played more? Give me a chance to fix that first.', 'Then let me fix the ice time and you stay. Deal?'],
  },
  unhappy: {
    promise: ['I\'ll make it right. I promise you that.', 'You\'ll get a straight word from me from now on. Always.'],
    supportive: ['I\'m glad you called. You\'re not on your own with it.', 'Thanks for telling me. We\'ll get you through it.'],
    firm: ['Then answer it on the ice. That\'s where it gets better.', 'I need you to push through this one. The team needs it from you.'],
    dismissive: ['Everybody has bad weeks. Get on with it.', 'I can\'t do much with that. Play hockey.'],
  },
  shopped: {
    promise: ['You\'re staying. I give you my word.', 'I\'m not trading you. You can hold me to that.'],
    supportive: ['I should have called you before you read it. I\'m sorry about that.', 'You deserved to hear it from me first. That one is on me.'],
    firm: ['Every name comes up. How you play decides what happens to yours.', 'I listen when teams call. I\'d be bad at this if I didn\'t.'],
    dismissive: ['Stop reading the papers.', 'I don\'t run my phone calls past you.'],
  },
  clarity: {
    promise: ['From now on you hear it from me first. I promise you that.', 'No more surprises. If something is coming, I call you before anybody.'],
    supportive: ['It\'s how the business works. It doesn\'t change what I think of you.', 'Teams ask, I answer the phone. You\'re still a big part of this.'],
    firm: ['Everybody on this team can be traded. You too.', 'I\'d be lying if I said you were untouchable. Nobody is.'],
    dismissive: ['We\'re done talking about this.', 'I don\'t owe you a report every time the phone rings.'],
  },
  friendTraded: {
    promise: ['You\'re not next. You have my word you\'re staying.', 'I moved {friend}. I\'m not moving you. That\'s a promise.'],
    supportive: ['I know what {friend} meant to you. I\'m sorry it hit you like this.', 'You two were close. Take the time you need with it.'],
    firm: ['We needed something he couldn\'t give us. I\'d do it again.', 'I moved {friend} because it makes the team better. That\'s the reason, all of it.'],
    dismissive: ['Trades are my job. Yours is on the ice.', 'He\'s gone. We play again soon.'],
  },
  passedOver: {
    letter: ['I want you to wear an A. You\'ve earned it.', 'Put an A on. I mean it, starting today.'],
    supportive: ['The room listens to you with or without a letter.', 'You\'re one of the leaders in there. I count on it.'],
    firm: ['{Captain} was the right man for it. I\'ll tell you why if you want to hear it.', 'I picked {captain} because of how he handles the bad weeks. That\'s what I weighed.'],
    dismissive: ['It\'s decided.', 'It\'s a letter. Somebody had to get it.'],
  },
  letterTaken: {
    letter: ['I got that wrong. You\'re wearing an A again.', 'Put an A back on. You should have one.'],
    supportive: ['You wore it well. Thank you for that.', 'It was never about you as a man. You did it right.'],
    firm: ['I needed somebody louder in it. Show me that and we talk again.', 'You went quiet when we needed you. That\'s the reason.'],
    dismissive: ['It\'s only a letter.', 'I change letters when I want to. That\'s the end of it.'],
  },
  coachGone: {
    supportive: ['What do you need from the new coach? I\'ll make sure he knows it.', 'I know what he did for you. I\'ll see that you get a fair look.'],
    firm: ['Everybody starts level now. Your place too.', 'You earned it once with him. Do it again.'],
    dismissive: ['Coaches come and go.', 'He\'s gone. Get used to the new one.'],
  },
  splitLine: {
    supportive: ['I know what you and {mate} had. I haven\'t forgotten it.', 'You two were good together. I wouldn\'t close the door on it.'],
    firm: ['I need all the lines to work. That comes before one pair of guys.', 'You can both carry somebody. That\'s why I split you.'],
    dismissive: ['You don\'t pick your linemates.', 'You\'ll play with who\'s next to you.'],
  },
  calledOut: {
    supportive: ['I should have backed you up there. I didn\'t, and I\'m sorry.', 'I got that answer wrong. You deserved better from me.'],
    firm: ['I meant what I said. I\'ll tell you why.', 'I wasn\'t going to say something I don\'t believe. I expect more from you.'],
    dismissive: ['It was a press question. Let it go.', 'I say a lot of things to reporters. Don\'t read them.'],
  },
  brokenPromise: {
    promise: ['I\'ll make it right this time.', 'I owe you one, and I\'ll pay it.'],
    supportive: ['You\'re right. I said it and it didn\'t happen. I\'m sorry.', 'I let you down on that. I know it.'],
    firm: ['Things changed and I had to change with them. I\'d make the same call.', 'I meant it when I said it. It stopped being possible.'],
    dismissive: ['That was then.', 'I\'m not going to go over old business.'],
  },
  ignored: {
    supportive: ['I should have called you back. I\'m listening now.', 'That was poor from me. Say what you wanted to say.'],
    firm: ['I had a lot on. If it matters, call me twice.', 'You\'re right to be annoyed. Say it and let\'s get past it.'],
    dismissive: ['I can\'t call everybody back.', 'I\'m busy. You know that.'],
  },
  grievance: {
    supportive: ['It wasn\'t meant as blame. I had to pick something.', 'I didn\'t think you were the problem. I should have said so.'],
    firm: ['I made a call. You two still have to share a room.', 'I heard both of you and I decided. Now leave it there.'],
    dismissive: ['I\'m not refereeing this again.', 'That\'s finished. Move on.'],
  },
  feud: {
    supportive: ['I\'ll come down and deal with it in the room.', 'Leave it with me. I\'ll talk to everybody today.'],
    firm: ['Sort it out between you. You\'re grown men.', 'You go to him first. Today.'],
    dismissive: ['I don\'t care who likes who. Play hockey.', 'You don\'t have to be friends with him.'],
  },
  roleForced: {
    supportive: ['I know you didn\'t want it. I see what you\'re giving us.', 'You\'re doing a hard job for us and I noticed.'],
    firm: ['The team needs it from you. That hasn\'t changed.', 'I asked you for something hard. I\'m still asking.'],
    dismissive: ['It\'s your job now. Do it.', 'We\'ve been over this.'],
  },
  systemClash: {
    supportive: ['It takes time. Nobody expects you to have it down yet.', 'I know it isn\'t natural for you. Stay with it.'],
    firm: ['This is how we play now. Learn it.', 'Put the extra time in with the coaches. It will come.'],
    dismissive: ['Everybody else is learning it.', 'Then think less.'],
  },
  retiring: {
    thank: ['Thank you for all of it. Enjoy what comes next.', 'You did it right here. I wish you nothing but good things.'],
    stay: ['Give me one more year.', 'Don\'t go yet. One more season with us.'],
    'job:assistantCoach': ['Come and coach for me. Assistant, behind our bench.', 'I want you on the coaching staff. Will you do it?'],
    'job:scout': ['Come and scout for us. You see the game well.', 'I have a scouting job for you, if you want to stay in it.'],
    'job:assistantGM': ['Come upstairs. I want you as my assistant GM.', 'I need an assistant GM and I think it\'s you.'],
  },
  oldHand: {
    'job:assistantCoach': ['Come and coach for me. Assistant, behind our bench.', 'I want you on the coaching staff. Will you do it?'],
    'job:scout': ['Come and scout for us. You see the game well.', 'I have a scouting job for you, if you want it.'],
    'job:assistantGM': ['Come upstairs. I want you as my assistant GM.', 'I need an assistant GM and I think it\'s you.'],
    later: ['I have nothing for you right now.', 'There\'s no job here at the moment. I\'m sorry.'],
  },
  oldAsk: {
    'job:assistantCoach': ['Come and coach for me. Assistant, behind our bench.', 'I want you on the coaching staff. Will you do it?'],
    'job:scout': ['Come and scout for us. You see the game well.', 'I have a scouting job for you, if you want it.'],
    'job:assistantGM': ['Come upstairs. I want you as my assistant GM.', 'I need an assistant GM and I think it\'s you.'],
    later: ['I only wanted to hear how you were doing.', 'No reason. I was thinking about the old team and rang you.'],
  },
  roleChange: {
    explain: ['Let me tell you what that line needs and why I thought of you.', 'It\'s not a demotion. That line is missing one thing, and you have it.'],
    insist: ['I\'m not asking. That\'s your job from tonight.', 'You\'re playing it. That\'s an order.'],
    backOff: ['All right. Forget it. Play your game.', 'Fair enough. You stay where you are.'],
  },
}
/** The answer that puts him and the coach in one room. */
export const SAY_COACH = L('say.coach', {}, 'I\'ll get you and {coach} in a room together.', 'You and {coach} are going to sit down and settle this. I\'ll set it up.', 'You need to hear it from {coach}, not from me. I\'ll arrange it.')
export const SAY_LATER = L('say.later', {}, 'Let me think about it. I\'ll call you back.', 'Give me some time on this one. I\'ll ring you.', 'I don\'t want to answer that off the top of my head. I\'ll call you back.')
export const SAY_BACK = L('say.back', {}, 'I said I\'d call. I\'ve thought about it.', 'It\'s me. About the other day.', 'I had a think about what you said.')

/* ═════════════ he holds you to it ═════════════ */

const M = (id: string, cond: Record<string, string>, by: { hot: string[]; pro: string[]; plain: string[] }): ContentVariant[] =>
  (['hot', 'pro', 'plain'] as const).flatMap((m) => L(`${id}.${m}`, { ...cond, manner: m }, ...by[m]))

export const HOLD_POOL: ContentVariant[] = [
  ...M('terms.ice', { step: 'terms', about: 'ice' }, {
    hot: ['When? Don\'t give me "soon".', 'By when? I\'m writing it down.', 'Fine. Give me a date.'],
    pro: ['I appreciate that. When should I expect to see it?', 'Good. So we both know: by when?', 'Thank you. What\'s a fair time to look at it again?'],
    plain: ['OK. When are we talking?', 'Really? Like, this month?', 'That\'s good to hear. How long until I notice it?'],
  }),
  ...M('terms.trade', { step: 'terms', about: 'out' }, {
    hot: ['Before the deadline? Because I\'ve heard this one.', 'When? I\'m not doing another winter of this.', 'Say it properly. When am I gone?'],
    pro: ['Thank you. I\'ll keep it out of the papers. What\'s your timing?', 'I respect that. When do you expect to know something?', 'I\'ll play hard until then. When is "then"?'],
    plain: ['OK. How long does something like that take?', 'Thanks. Do I need to do anything? When will I know?', 'All right. When, do you think?'],
  }),
  ...M('terms.deal', { step: 'terms', about: 'deal' }, {
    hot: ['When? This season, or when it suits you?', 'I\'ve heard "we\'ll do a deal" before. When?', 'Then call {agent}. When are you calling him?'],
    pro: ['That\'s good to hear. Are we talking this season?', 'I\'d like it off my mind. Can we get it done this season?', 'Thank you. What should I tell {agent}?'],
    plain: ['OK. Good. Is that soon, or is that next summer?', 'So I can tell them at home? When?', 'Do you mean this year?'],
  }),
  ...M('terms.stay', { step: 'terms', about: 'stay' }, {
    hot: ['Say it again. I\'m here after the deadline?', 'Your word. Through the deadline.', 'So if somebody calls tomorrow, you hang up?'],
    pro: ['I\'d like to be clear. That holds through the deadline?', 'Thank you. Can I plan on that until the deadline?', 'I\'ll take your word. Does it cover the deadline?'],
    plain: ['Through the deadline? I can unpack?', 'So I\'m here in the spring?', 'For sure? Even at the deadline?'],
  }),
  // warm words, and he wants to know what they are worth
  ...L('push.heard.a', { step: 'push', why: 'heard' }, 'You said something like that {when}. What does it mean this time?', 'That\'s what you told me {when}.', 'I heard that {when}. I\'m still here asking.'),
  ...L('push.broke.a', { step: 'push', why: 'broke' }, 'You told me "{promised}" and it didn\'t happen. So what\'s this worth?', 'Last time it was "{promised}". You see my problem.', 'I want to believe that. Then I think about "{promised}".'),
  ...M('push', { step: 'push', why: 'vague' }, {
    hot: ['What does that mean? In hockey words.', 'That\'s nice. What changes tomorrow?', 'So nothing. That\'s what you\'re telling me.'],
    pro: ['I appreciate it. I was hoping for something more concrete.', 'Thank you. Can I ask what that means in practice?', 'I understand. Is there anything behind it I can work with?'],
    plain: ['OK. But what happens now?', 'That\'s good to hear. I\'m still not sure what it means for me.', 'Right. So is anything going to be different?'],
  }),
  // a straight answer, and he wants the rest of it
  ...M('show.ice', { step: 'show', about: 'ice' }, {
    hot: ['Fine. Then tell me what you want to see.', 'Earn it how? Be specific.', 'OK. What am I not doing?'],
    pro: ['That\'s fair. What do you need to see from me?', 'All right. Give me something to work on.', 'I can live with that. Where do I start?'],
    plain: ['OK. What do I have to do?', 'So what should I work on?', 'Right. What does that look like?'],
  }),
  ...M('show.other', { step: 'show', about: 'other' }, {
    hot: ['So that\'s it. That\'s how it is.', 'I don\'t like it. Is there more?', 'And I\'m supposed to be fine with that?'],
    pro: ['All right. I asked and you told me. Anything else I should know?', 'I don\'t agree, but I understand it. Is that your last word?', 'Thank you for not dressing it up. Is there anything you want from me?'],
    plain: ['Oh. OK. Is that final?', 'I was hoping for something else. So that\'s how it stays?', 'Right. What do I do with that?'],
  }),
  ...M('stand', { step: 'stand' }, {
    hot: ['That\'s it? I call you with this and that\'s it?', 'Are you serious right now?', 'Wow. OK. You want to try that again?'],
    pro: ['I\'ll be honest, I expected a better answer than that.', 'Is that really what you want to leave me with?', 'I don\'t call you often. I thought you\'d take it more seriously.'],
    plain: ['Oh. That\'s all?', 'OK. I guess I shouldn\'t have called.', 'Do you mean that?'],
  }),
  ...M('settle', { step: 'settle' }, {
    hot: ['All right. That helps. What do you need from me?', 'OK. I feel better. So what do you want me to do?', 'Good. That\'s all I needed. Anything for me?'],
    pro: ['Thank you. Is there anything you need from my side?', 'I appreciate it. What can I do for you?', 'That\'s fair of you. Anything you want from me?'],
    plain: ['Thanks. That\'s nice to hear. Should I do anything?', 'OK. Good. Is there something you want from me?', 'I\'m glad I called. Anything else?'],
  }),
  ...M('when', { step: 'when' }, {
    hot: ['Good. When? I\'ll be there early.', 'About time. When?', 'Fine by me. When?'],
    pro: ['I\'d welcome that. When?', 'That\'s a good idea. When were you thinking?', 'I\'ll come prepared. What day?'],
    plain: ['OK. Will you be there too? When is it?', 'Sure. When?', 'That would help, I think. When?'],
  }),
  ...L('job', { step: 'job' }, 'How long are we talking about?', 'All right. For how long?', 'Good. One year, or do you want me to unpack?', 'And how many years is that?'),
  ...L('nojob', { step: 'nojob' }, 'Nothing at all? Or nothing right now?', 'OK. Should I keep you in mind, or start calling around?', 'All right. Is that a no for good?'),
  ...L('bye', { step: 'bye' }, 'Thanks. That means a lot. It went fast.', 'I\'m going to miss it. The guys most of all.', 'Thank you. I didn\'t think this would be a hard call to make.', 'You\'ll have me crying in the car. Thank you.'),
  ...L('agent.yes', { step: 'agent', yes: 'yes' }, 'That\'s good news. When do I hear from you?', 'I\'ll tell him tonight. What\'s the next step?', 'Good. I like talking to you. When do we sit down?', 'He\'ll be happy. When can I expect your call?'),
  ...L('agent.no', { step: 'agent', yes: 'no' }, 'He won\'t like that. Is that what I tell him?', 'I\'ll pass it on. Are you sure that\'s the message?', 'That\'s a shame. Is that your last word on it?', 'All right. Do you want to think about how that sounds to him?'),
  ...L('owner', { step: 'owner' }, 'And if it doesn\'t work?', 'I\'ll remember you said that. What if you\'re wrong?', 'Fine. And what do I say when people ask me about it?', 'All right. How sure are you?'),
  ...L('role', { step: 'role' }, 'How long are we talking about?', 'And how long do I do that for?', 'Is that for a couple of weeks, or is that me now?'),
]

/* ═════════════ how you answer that ═════════════ */

export const BEAT_POOL: Record<string, ContentVariant[]> = {
  't21': L('b.t21', {}, 'Three weeks. Look at your minutes then.', 'Give me three weeks and you\'ll see it.', 'Inside three weeks.'),
  't35': L('b.t35', {}, 'Five weeks. I need time to move people around.', 'Give me five weeks. If it isn\'t better, call me.', 'About five weeks. I won\'t say sooner and miss it.'),
  start: L('b.start', {}, 'When the season starts. Watch the first five weeks.', 'From opening night. You\'ll know within five weeks.', 'Opening night. I want five weeks of it before anybody judges you.'),
  dressed: L('b.dressed', {}, 'I can\'t give you minutes. I can tell you you\'ll dress most nights.', 'You\'ll be in the lineup most nights from here. That much I can say.', 'Minutes are up to the bench. Being dressed most nights, I can give you that.'),
  vague: L('b.vague', {}, 'I can\'t give you a date.', 'I don\'t want to name a day and get it wrong.', 'I\'m not going to put a date on it.'),
  deadline: L('b.deadline', {}, 'By the deadline. You\'ll be somewhere else.', 'Before the deadline. I\'ll make it happen.', 'You\'ll have a new team by the deadline.'),
  spring: L('b.spring', {}, 'Before next season. The deadline is behind us.', 'This summer, before we start again.', 'Over the summer. I can\'t move anybody now.'),
  fair: L('b.fair', {}, 'If the right deal is there. I won\'t give you away.', 'I\'ll listen to everybody. I won\'t take a bad trade to please you.', 'I\'ll look. It has to make sense for us too.'),
  season: L('b.season', {}, 'This season. I\'ll call {agent}.', 'Before this season is over. Tell {agent} to expect me.', 'I\'ll have an offer for {agent} before the year is out.'),
  wait: L('b.wait', {}, 'Let\'s see how the year goes first.', 'I want to see where we finish before I put numbers down.', 'Not yet. I want to see the rest of the season first.'),
  word: L('b.word', {}, 'You\'re here after the deadline. My word.', 'Yes. Deadline and all.', 'You\'re not going anywhere this season. You have my word.'),
  asof: L('b.asof', {}, 'As of today, nobody is trading you. I can\'t speak for next month.', 'Today you\'re staying. I don\'t want to promise past that.', 'Nobody is moving you today. That\'s as far as I can go.'),
  make: L('b.make', {}, 'You\'re right. Let me put something behind it.', 'Fair. Then I\'ll commit to it properly.', 'OK. No more talk. I\'ll promise you something.'),
  mean: L('b.mean', {}, 'It means I heard you. I can\'t give you more than that today.', 'I won\'t promise what I can\'t deliver. I do mean it, though.', 'It means what I said. That\'s all I have right now.'),
  work: [
    ...L('b.work.cold', { state: 'cold' }, 'Points. {Last5}. Start there.', '{Last5}. I need more than that from you.', 'I need you on the scoresheet. {Last5} isn\'t enough.'),
    ...L('b.work.hot', { state: 'hot' }, 'More of this. {Last5}. Do it for a month.', '{Last5}. Now do it every week and I can\'t say no.', 'You\'re on the way. {Last5}. Keep it going.'),
    ...L('b.work.ok', { state: 'ok' }, 'Win your shifts. Be hard to take off the ice.', 'Your own end first. Then the rest comes.', 'Make the coach look bad for sitting you. That\'s what I want to see.'),
    ...L('b.work.goalie', { state: 'goalie' }, 'Win the next one you get. Then the one after it.', 'Be ready when you\'re called and don\'t let the net go again.', 'Give the coach a night he can\'t ignore.'),
  ],
  up: L('b.up', {}, 'You\'ll have to work that out yourself.', 'You\'re the player. You know what it is.', 'If I have to spell it out, we have a bigger problem.'),
  final: L('b.final', {}, 'That\'s how it is. You asked, so I told you.', 'That\'s my answer. It won\'t change this week.', 'Yes. I\'d sooner you hear it from me than guess.'),
  open: L('b.open', {}, 'Call me again in a couple of weeks. Tell me how it is then.', 'It stays open. If it still bothers you in a month, ring me.', 'For now. I\'ll listen if you bring it back.'),
  stand: L('b.stand', {}, 'That\'s it.', 'That\'s all I have for you.', 'I\'ve said what I had to say.'),
  soften: L('b.soften', {}, 'Hold on. That came out wrong. I heard you, but the answer is no.', 'Wait. I shouldn\'t have put it that way. It\'s still no.', 'Sorry, bad day. You deserve a straight no, so here it is: no.'),
  keep: L('b.keep', {}, 'Nothing. Keep being yourself in there.', 'Get some rest. That\'s all I want from you today.', 'No. Just call me sooner next time.'),
  more: L('b.more', {}, 'Yes. Be the hardest worker on the ice this week.', 'I want to hear you in that room. Speak up.', 'Give me your best game next time out. That\'s all.'),
  tomorrow: L('b.tomorrow', {}, 'Tomorrow. I\'ll tell him tonight.', 'Tomorrow, after practice.', 'First thing tomorrow. I\'ll make sure of it.'),
  week: L('b.week', {}, 'Some time this week. He picks the day.', 'This week, when he has an hour to do it properly.', 'Give him a few days. It\'ll happen this week.'),
  soon: L('b.soon', {}, 'This week. I\'ll ring you.', 'You\'ll hear from me in a day or two.', 'Soon. Keep your phone on.'),
  ready: L('b.ready', {}, 'When I have something real to say. Not before.', 'I won\'t waste your time. When it\'s ready, I\'ll call.', 'Let me get my side in order first.'),
  reopen: L('b.reopen', {}, 'For now. Call me again in a month.', 'It\'s where we are today. That can change.', 'Tell him the door isn\'t locked.'),
  stake: L('b.stake', {}, 'Then it\'s on me.', 'Then you know who to call.', 'Then I was wrong, and I\'ll say so.'),
  calm: L('b.calm', {}, 'Then we try something else. I\'m not going to panic.', 'One thing at a time. We\'re not there yet.', 'We look at it again when we know more.'),
  one: L('b.one', {}, 'One season. Then we both know if it works.', 'A year to start with. Show me and we talk again.', 'One. I\'d say the same to anybody new at a job.'),
  full: L('b.full', {}, '{Term}. I want you to have time to learn it.', '{Term}. Unpack.', '{Term}, so you can do it properly.'),
  nothing: L('b.nothing', {}, 'Call around. I don\'t want to hold you up.', 'For good, I think. Go and find somebody who needs you.', 'Don\'t wait for me. You\'ll find something.'),
  ring: L('b.ring', {}, 'Nothing right now. If a chair opens, I have your number.', 'Right now. But take a job if you\'re offered one.', 'Not today. I\'ll think of you when something comes up.'),
  stories: L('b.stories', {}, 'Come by the rink before you go. The guys will want to see you.', 'Say goodbye to the room yourself. They should hear it from you.', 'Come in once more before you clear out. There are people who want to shake your hand.'),
  door: L('b.door', {}, 'You always have a seat here. Any game you like.', 'Call me when you miss it. You will.', 'You\'re welcome here whenever you want. I mean that.'),
  spell: L('b.spell', {}, 'A few weeks. Then we look at it together.', 'Try it for ten games and tell me what you think.', 'Until the end of the month. Then you tell me how it feels.'),
  stays: L('b.stays', {}, 'As long as that line needs it.', 'I don\'t know yet. Could be the rest of the year.', 'No date. It\'s your job until I say otherwise.'),
}

/* ═════════════ how he hangs up ═════════════ */

export const CLOSE_POOL: ContentVariant[] = [
  ...L('c.promise.good', { tone: 'promise', went: 'good' }, 'OK. I\'ll hold you to it.', 'Good. That\'s what I needed. Thanks.', 'Then we\'re good. See you at the rink.', 'All right. I\'m going to remember this call.', 'Thank you. I\'ll do my part.'),
  ...L('c.promise.bad', { tone: 'promise', went: 'bad' }, 'I\'ll believe it when I see it.', 'Sure. We\'ll see.', 'OK. I\'ve heard good words from you before.', 'Right. I\'ll keep count.'),
  ...L('c.warm.good', { tone: 'supportive', went: 'good' }, 'Thanks. I needed to hear that.', 'OK. I feel better about it. Thank you.', 'All right. Thanks for picking up.', 'That helps. I\'ll see you at the rink.', 'I appreciate it. Really.'),
  ...L('c.warm.bad', { tone: 'supportive', went: 'bad' }, 'OK. I was hoping for more than that.', 'Right. Well, I tried.', 'That\'s kind of you. It doesn\'t change much.', 'Sure. Thanks for your time.'),
  ...L('c.firm.good', { tone: 'firm', went: 'good' }, 'Fair enough. At least I know.', 'OK. That I can work with.', 'All right. Thanks for being straight with me.', 'Got it. You\'ll see it from me.', 'Good. I\'d rather have it like that.'),
  ...L('c.firm.bad', { tone: 'firm', went: 'bad' }, 'OK. I don\'t like it, but I heard you.', 'Fine.', 'That\'s not what I called for. All right.', 'I guess that\'s my answer.'),
  ...L('c.cold.good', { tone: 'dismissive', went: 'good' }, 'All right. Had to ask.', 'Fine. Forget I called.', 'OK. No hard feelings.', 'Message received. See you at practice.'),
  ...L('c.cold.bad', { tone: 'dismissive', went: 'bad' }, 'I won\'t bother you with it again.', 'Yeah. OK. Bye.', 'Good to know where I stand.', 'Unbelievable. Fine.'),
  ...L('c.hired', { went: 'hired' }, 'Done. Thank you. I won\'t make you regret it.', 'I\'ll be there. It\'ll be good to walk back in.', 'Deal. I have to go and tell my family.'),
  ...L('c.refused', { went: 'refused' }, 'Say hello to everybody for me.', 'It was good to hear your voice, though.', 'Good luck this season. I\'ll be watching.'),
  ...L('c.nojob', { went: 'nojob' }, 'OK. Thanks for picking up.', 'Fair enough. I had to try you first.', 'All right. No hard feelings.'),
  ...L('c.hello', { went: 'hello' }, 'That was nice of you. Call any time.', 'Glad you did. Say hello to the guys.', 'You made my day. Take care.'),
  ...L('c.out', { went: 'out' }, 'Then trade me. I mean it. You\'ll hear from my agent.', 'I\'m done here. Find me another team.', 'That\'s it for me. I want a trade, and I\'ll put it in writing.'),
]
export const LATER_POOL: ContentVariant[] = [...M('later', {}, {
  hot: ['{Days}. Then I stop waiting.', 'You have until {day}. I\'m serious.', 'OK. {Day}, and not a day after.'],
  pro: ['Take your time. I\'d like to hear by {day}, if you can.', 'Of course. {Day} is fine.', 'That\'s fair. Call me by {day}.'],
  plain: ['OK. I\'ll be around. {Day}, maybe?', 'Sure. Just don\'t forget. By {day}?', 'All right. I\'ll keep my phone on until {day}.'],
}), ...L('later.old', { manner: 'old' }, 'Take your time. I\'ll wait until the season starts.', 'No rush. If I don\'t hear by opening night, I\'ll ask around.', 'Sure. I\'m not doing anything before the season opens.')]
/** An old player picks up when you ring him. */
export const OLD_HELLO = L('hello', {}, 'I know this number. What did I do?', 'Well, look who it is. How\'s the team?', 'Hey. I was sure you\'d lost my number.', 'Hello, boss. Do I still call you that?')
/** He was promised a call and it never came. */
export const NO_CALL_POOL = L('nocall', {}, 'You said you\'d call.', 'I kept my phone on until {day}.', 'It\'s past {day}. I guess that\'s my answer.')
/** The scene in your office: how the man is doing, told by your assistant. */
export const SCENE_FORM = [
  ...L('scene.form.g', { has: true }, '{name}: {season}. That\'s {last5}. {mood}.', '{season} for {name} this season, {last5}. {mood}.', '{mood}. {season} so far, {last5}.'),
  ...L('scene.form.n', { has: false }, '{name} hasn\'t played a game this season. {mood}.', 'No games yet for {name}. {mood}.', '{mood}. He hasn\'t dressed for a game yet this season.'),
]
/** The coach, after he sat down with him. */
export const COACH_MET = L('coachmet', {}, 'Had my talk with {last}. He listened, and he had a couple of fair points.', 'Sat down with {last} like you asked. He knows what I want from him now.', '{Last} was in my office for half an hour. Glad we did it.', 'Talked to {last}. I told him what gets him more ice. The rest is his job.')
/** A broken promise turned into a request, in his own words. */
export const BROKE_OUT_POOL = L('brokeout', {}, 'You told me I\'d have a bigger role. It never came. I want out.', 'I waited for what you promised me. I\'m done waiting. I want a trade.', 'You gave me your word and nothing changed. Find me another team.')
