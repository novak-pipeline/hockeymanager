/**
 * How one man sounds on the phone (docs/PHONE.md, "Five voices"): hello, what he rang
 * about, how he takes your answer, and the good news he has. Conditions are equality on
 * the facts playerCall.ts passes; a line with a slot nobody filled is never picked. A line
 * may open with what you hear him do: [laughs], [quiet], [snaps], [sighs], [hangs].
 */
import type { ContentVariant } from '@engine/story/contentEngine'

export type CallVoice = 'hot' | 'joker' | 'quiet' | 'rookie' | 'vet'
export type CallAct = 'laughs' | 'quiet' | 'snaps' | 'sighs' | 'hangs'
/** He only wants to be heard; you may ask one thing; or he has one question and wants it answered. */
export type CallShape = 'talk' | 'ask' | 'answer'

export function splitAct(text: string): { text: string; act?: CallAct } {
  const m = /^\[(laughs|quiet|snaps|sighs|hangs)\]\s*/.exec(text)
  return m ? { text: text.slice(m[0].length), act: m[1] as CallAct } : { text }
}

/** Short fuse first, then age, then habit. `seed` settles the men with nothing that stands out. */
export function voiceOf(p: { age: number; personality: { temperament: number; professionalism: number } }, dry: boolean): CallVoice {
  if (p.personality.temperament <= 7) return 'hot'
  if (p.age >= 32) return 'vet'
  if (p.age <= 21) return 'rookie'
  if (p.personality.professionalism >= 14) return 'quiet'
  return dry ? 'joker' : 'quiet'
}

type By = Record<CallVoice, string[]>
const V = (id: string, cond: Record<string, string>, by: By): ContentVariant[] =>
  (Object.keys(by) as CallVoice[]).flatMap((voice) => by[voice].map((text, i) => ({ id: `cv.${id}.${voice}.${i + 1}`, conditions: { ...cond, voice }, text })))
const L = (id: string, cond: Record<string, string>, ...lines: string[]): ContentVariant[] => lines.map((text, i) => ({ id: `cv.${id}.${i + 1}`, conditions: cond, text }))

/* ═════════════ he picks the moment: last night, or none ═════════════ */

export const HELLO_POOL: ContentVariant[] = [
  ...V('hi.big', { night: 'big' }, {
    hot: ['You saw {foe}. {Did}. Good. Then you know why I\'m calling.', '{Did} against {foe}, and I\'m still wound up.', 'Before you say anything: {did} against {foe}.'],
    joker: ['Yes, it\'s really me. {Did} against {foe} and I still pay for my own coffee.', 'I\'m calling while my stock is high. {Did} against {foe}, in case you left early.', '{Did} against {foe}. I\'d have called sooner, but I was signing autographs. One autograph.'],
    quiet: ['Hi. Good night against {foe}. This is about something else.', 'I won\'t keep you long. {Foe} went well, so it felt like the right time.', 'Evening. {Did} against {foe}. I\'d rather call after a good one than a bad one.'],
    rookie: ['Hi, it\'s me. Did you see the {foe} game? Sorry. That\'s not why I\'m calling.', 'Hi. I haven\'t really slept since {foe}. {Did}. Anyway.', 'Hello. Is this OK? After the {foe} game I told myself I\'d call.'],
    vet: ['{Did} against {foe}. Not bad for a man my age.', 'I waited for a good night to call. {Foe} was a good night.', 'You\'ll have seen the {foe} sheet. I\'m not done yet, whatever they write.'],
  }),
  ...V('hi.won', { night: 'won' }, {
    hot: ['We beat {foe} and I\'m still mad. That should tell you something.', 'Good win over {foe}. That\'s not what this is.', 'Got a minute? We won, so nobody can say I\'m calling because we lost.'],
    joker: ['We beat {foe}, so I figured you\'d be in a good mood. Are you?', 'It\'s me. No, nobody\'s hurt. We won, remember?', 'I waited until we beat {foe}. I\'m not stupid.'],
    quiet: ['Hi. Good win over {foe}. Do you have a few minutes?', 'I didn\'t want to bring this up in the room after {foe}.', 'Evening. Nice to win that one. I have one thing for you.'],
    rookie: ['Hi. Um. Good win against {foe}. Do you have a second?', 'Hello, it\'s me. I hope I\'m not interrupting. We won, so I thought maybe now.', 'Hi. I practiced this in the car after {foe}. It went better in the car.'],
    vet: ['Good two points against {foe}. I\'ve got something for you.', 'I don\'t call upstairs often. We just beat {foe}, so it isn\'t about that.', 'We took care of {foe}. Now let me take care of this.'],
  }),
  ...V('hi.lost', { night: 'lost' }, {
    hot: ['I can\'t sit still after {foe}. So I\'m calling.', 'That {foe} game made me sick. And that\'s not even the reason.', 'You watched {foe}? Then you know what mood I\'m in.'],
    joker: ['I know, we lost to {foe}. I was there. Most of it, anyway.', 'Is it a bad time? We lost to {foe}, so I\'m guessing it\'s a bad time.', 'If this is about {foe}, I called you first, so it can\'t be.'],
    quiet: ['Hi. I know it\'s not a great week to call, after {foe}.', 'Sorry about {foe}. I\'ll be quick.', 'Evening. I let the {foe} game settle before I rang.'],
    rookie: ['Hi. I know we lost to {foe}. I can call another day if you want.', 'Hello? Hi. I wasn\'t sure if I should call after {foe}.', 'Hi, it\'s me. Sorry about {foe}. I mean, not only me. Sorry.'],
    vet: ['I\'ve lost to {foe} enough times to know you\'re not enjoying this week. I\'ll be short.', 'Tough one against {foe}. We\'ll be fine. This is something else.', 'I gave it a day after {foe}. That\'s a rule I have.'],
  }),
  ...V('hi.sat', { night: 'sat' }, {
    hot: ['I watched {foe} from upstairs. Great view. I hated it.', 'You know where I was against {foe}? A suit. That\'s where.', 'I had popcorn during the {foe} game. I\'m a hockey player.'],
    joker: ['I\'ve got notes on the {foe} game. I had a very good seat.', 'Your tallest fan calling. I watched {foe} from the press box.', 'They don\'t give you a discount on the popcorn up there, by the way. I asked, against {foe}.'],
    quiet: ['Hi. I wasn\'t in against {foe}, as you know.', 'I watched {foe} from upstairs. I thought I should call you myself.', 'Evening. I had time to think during the {foe} game.'],
    rookie: ['Hi. I was upstairs for {foe}. I didn\'t know where to look.', 'Hello. I didn\'t play against {foe}, so, um, I had time to think.', 'Hi, it\'s me. I tied my tie three times for the {foe} game.'],
    vet: ['I don\'t own enough suits for this. I needed one for {foe}.', 'It\'s a long walk up to the press box. I made it for {foe}.', 'I sat for {foe}. I\'ve been in this league a while, and it doesn\'t get easier.'],
  }),
  ...V('hi.none', { night: 'none' }, {
    hot: ['Good, you picked up.', 'It\'s me. I\'ll get to it.', 'Have you got a minute? You do now.'],
    joker: ['It\'s me. Don\'t hang up, it\'s not about money. Not only money.', 'Relax. I\'m not calling from a police station.', 'You actually answer this thing. I owe somebody a dinner.'],
    quiet: ['Hi. Do you have a few minutes?', 'Evening. I\'ll keep it short.', 'Hello. I don\'t like to bother you with this.'],
    rookie: ['Hi, um, it\'s me. Is this a good time?', 'Hello? Hi. I wasn\'t sure you\'d pick up.', 'Hi. I wrote down what I wanted to say and now I can\'t find it.'],
    vet: ['It\'s me. You know I don\'t ring for nothing.', 'Got a minute for an old man?', 'I\'ve been around long enough to just pick up the phone. So.'],
  }),
]

/* ═════════════ what he rang about ═════════════ */

export const MATTER_POOL: ContentVariant[] = [
  ...V('m.ice', { topic: 'iceTime' }, {
    hot: ['I want to play more. I\'m sick of watching the clock from the bench.', 'I\'m not getting enough ice and it\'s driving me nuts. What\'s the plan?', 'Put me on the ice. That\'s it. That\'s the call.'],
    joker: ['My legs are so fresh I could play tomorrow twice. Any chance I get more ice?', 'I\'ve got the warmest seat on the bench. I\'d like to give it up.', 'I counted the lights in our rink again. I have time for that. Could I play more?'],
    quiet: ['I think I can give you more minutes than I\'m playing.', 'I\'d like a bigger role. I wanted to say it to you, not around you.', 'I\'ve kept quiet about my ice time. I don\'t think that helped either of us.'],
    rookie: ['I was wondering if, maybe, I could play a bit more? I think I\'m ready.', 'Do you think I\'m doing OK? Because I\'d really like more ice.', 'I don\'t want to sound ungrateful. I just want to play more.'],
    vet: ['I\'ve got more in me than I\'m being asked for. I won\'t have it for ever.', 'I didn\'t stay in this league to play spare minutes.', 'I know what a team does with a man my age. I\'m telling you it\'s too early for that.'],
  }),
  ...V('m.sat', { topic: 'scratched' }, {
    hot: ['Why am I sitting? Tell me to my face.', 'You scratched me. I want a reason, and I want it now.', 'I\'m healthy, I\'m angry and I\'m not in the lineup. Explain it.'],
    joker: ['The press box has a lovely view. I\'d still like to get back in the lineup.', 'I\'ve been scratched so clean I should be on a lottery ticket. What do I do?', 'I\'m the best dressed man on the team. I\'d rather be the worst dressed and playing.'],
    quiet: ['I\'d like to understand why I\'m out of the lineup.', 'I haven\'t said a word about sitting. I think it\'s time I asked.', 'I can take being scratched. I\'d like to know what it\'s for.'],
    rookie: ['Did I do something wrong? I\'m not in the lineup and nobody said why.', 'I just want to know if you still see me here. I\'m sitting out and I can\'t tell.', 'I don\'t know if I\'m allowed to ask. Why am I not playing?'],
    vet: ['I\'ve earned a conversation before I get put upstairs. So let\'s have it.', 'If I\'m finished here, say it. Don\'t let me read it off a lineup sheet.', 'I\'ve told young players how to handle being scratched. Turns out it\'s easy advice to give.'],
  }),
  // (the reason he rings is in the line itself: Max could not tell what "the first step to being sent down" was about, 2026-12-29)
  ...V('m.down', { topic: 'movedDown' }, {
    hot: ['Why am I on the {line}? I\'m better than that.', 'You\'ve got me on the {line} and nobody\'s told me why. So you tell me.', 'I don\'t belong on the {line}. What do I have to do to get off it?'],
    joker: ['I looked for my name on the lineup and found it on the {line}. Is that a typo?', 'I\'m on the {line} now. Is there a ladder, or do I climb?', 'The guys on the {line} are great. I\'d still like to visit them less.'],
    quiet: ['I\'m on the {line} now. I\'d like to know what I need to fix.', 'Can we talk about me being on the {line}? I\'d like to hear the reason.', 'I\'ll play on the {line} if that\'s the job. I think I can do more.'],
    rookie: ['I\'m on the {line} now. Did I do something wrong?', 'I saw I\'m on the {line}. Does that mean I\'m getting sent down?', 'How do I get off the {line}? I\'ll work on whatever you want.'],
    vet: ['You\'ve got me on the {line}. I\'d have liked to hear it from you.', 'I can play on the {line}. I can\'t do it if nobody tells me what the job is.', 'I\'ve played big minutes in this league. I\'m not ready for the {line}.'],
  }),
  ...V('m.future', { topic: 'future' }, {
    hot: ['Do you want me here or not? I need to know about my contract.', 'My deal\'s running down and nobody\'s talking. So I am.', 'I\'m not going to beg for a contract. Are we doing one?'],
    joker: ['I\'m thinking of buying a couch. Is that a mistake? My contract says {left}.', 'My agent called me "a pending situation". Am I a situation?', 'I\'ve still got a box I haven\'t unpacked. Am I getting a new contract, or do I leave it taped?'],
    quiet: ['I\'d like to know where I stand on a new contract.', 'I have {left} on my deal. I\'d rather ask you than guess.', 'It\'s about my contract. I play better when I know where I\'ll be.'],
    rookie: ['My agent said not to call you about my contract. So please don\'t tell him.', 'Is it normal that nobody\'s said anything about my contract? I don\'t know how this works.', 'I really like it here. Is there going to be a new deal, do you think?'],
    vet: ['There aren\'t many contracts left in me. I\'d like the next one to be here.', 'I\'m {age} and my contract is running out. Are you bringing me back?', 'Tell me straight if you\'re going younger. I\'d respect that more than silence.'],
  }),
  ...V('m.snub', { topic: 'contractSnub' }, {
    hot: ['So the talks are dead. Is that what you think of me?', 'You walked away from the table. I want to hear why from you, not from {agent}.', 'I saw where the talks ended. I\'m insulted. I thought you should know.'],
    joker: ['I hear our contract talks passed away. I wasn\'t invited to the funeral.', '{Agent} told me how the talks went. He used words I had to look up.', 'So we broke up over money. Very modern. Can we still be friends?'],
    quiet: ['I was disappointed that the talks ended. I wanted to tell you that myself.', 'The contract talks stopped. I\'d like to know if that\'s for good.', '{Agent} gave me his side of it. I\'d like yours.'],
    rookie: ['The talks stopped. Does that mean you don\'t want me?', 'Did {agent} ask for too much? I didn\'t tell him to. I mean, I sort of did.', 'I don\'t know what happens now that the talks are off. Am I in trouble?'],
    vet: ['I\'ve been through a few negotiations. That one left a bad taste.', 'You and {agent} couldn\'t get it done. You and I might.', 'I didn\'t need the last dollar. I needed you to stay at the table.'],
  }),
  ...V('m.unhappy', { topic: 'unhappy' }, {
    hot: ['I\'m in a foul mood and I\'ve been in it for weeks. Somebody up there should know.', 'I nearly broke a stick over the bench today. I need to talk to somebody.', 'I hate how this feels right now. All of it.'],
    joker: ['I haven\'t made a joke in the room for a week. People are asking if I\'m sick.', 'I\'m not having fun. And I\'m the fun one. So that\'s a problem.', 'I\'m the one who cheers people up around here. Right now I\'m the one who needs it.'],
    quiet: ['I don\'t usually call about how I feel. I\'m not doing well at the moment.', 'Something\'s off with me. I thought you should hear it from me first.', 'I\'ve been carrying this around for a while. It isn\'t getting lighter.'],
    rookie: ['I\'m kind of struggling. I don\'t really know who to tell.', 'I thought I\'d be happier up here. Is that bad to say?', 'I go home after practice and I just sit there. I don\'t think that\'s good.'],
    vet: ['I\'ve had bad stretches before. This one I don\'t like the look of.', 'I drive to the rink and sit in the car for ten minutes. That\'s new for me.', 'I don\'t complain. You can ask anybody. So take this for what it is.'],
  }),
  ...V('m.out', { topic: 'tradeRequest' }, {
    hot: ['Trade me. I\'m done here.', 'I want out. I\'m telling you before I tell anybody else, and that\'s the last favour.', 'I can\'t do this any more. Get me a new team.'],
    joker: ['I\'d normally open with a joke. I want a trade.', 'No punchline this time. I think I need to go somewhere else.', 'I\'ve been funny about it for months. I\'m not joking now. I want to be moved.'],
    quiet: ['I\'ve thought about this for a long time. I\'d like you to trade me.', 'I won\'t make noise about it. I\'m asking you, privately, for a trade.', 'I think we should part ways. I\'d like us to do it properly.'],
    rookie: ['I don\'t know how you\'re supposed to say this. I think I want to be traded.', 'I\'ve talked to {agent}, and, um, I\'d like to go somewhere else. I\'m sorry.', 'Please don\'t be mad. I want a trade.'],
    vet: ['I don\'t have years to waste. I\'d like a move.', 'I\'ve never asked a team for this. I\'m asking you. Trade me.', 'I want to finish somewhere that needs me. I don\'t think that\'s here.'],
  }),
  ...V('m.broken', { topic: 'brokenPromise' }, {
    hot: ['"{Promised}." You said that on {saidOn}. You lied to me.', '{SaidOn}. "{Promised}." I remember it word for word. Do you?', 'Don\'t hello me. "{Promised}." Where is it?'],
    joker: ['I\'m doing a quiz. Who said "{promised}" on {saidOn}? Take your time.', '"{Promised}." You, {saidOn}. I thought I was the one who told jokes.', 'I had "{promised}" in my calendar from {saidOn}. I\'ve crossed it out now.'],
    quiet: ['On {saidOn} you told me "{promised}". It didn\'t happen. I wanted to say that out loud once.', '"{Promised}." I believed you. That\'s all I called to say.', 'I kept my side after {saidOn}. You said "{promised}". You didn\'t.'],
    rookie: ['You said "{promised}". On {saidOn}. Did I get it wrong?', 'I told everybody at the rink you said "{promised}". I feel a bit stupid now.', 'I waited after {saidOn}. You said "{promised}". Should I have reminded you?'],
    vet: ['"{Promised}." {SaidOn}. I\'ve heard that kind of thing from worse managers. I expected more of you.', 'When I was young I\'d have shouted. You said "{promised}" and you didn\'t do it.', 'A man\'s word is what he\'s got in this league. On {saidOn} yours was "{promised}".'],
  }),
  // good news: nothing to fix
  ...V('m.first', { topic: 'firstGoal' }, {
    hot: ['I SCORED. I know you know. I just had to yell it at somebody upstairs.', 'My first goal\'s in. I nearly put my fist through the glass, I was so happy.', 'I got my first. They can\'t take that off me now.'],
    joker: ['One goal in the best league in the world. I\'m on pace to catch the record when I\'m four hundred.', 'I\'ve got the puck from my first goal in my jacket. I\'ve shown it to two taxi drivers.', 'They asked what I was thinking when my first goal went in. I was thinking: finally.'],
    quiet: ['I scored my first. I wanted to thank you for the chance.', 'The puck from my first goal is on my kitchen table. I keep looking at it. Thank you.', 'I don\'t have a lot to say. I scored, and you put me here. Thanks.'],
    rookie: ['I scored! Sorry. I scored. I just wanted to tell you, in case you, well, you were there.', 'I still can\'t feel my hands. I got my first one. Thank you for calling my name.', 'I don\'t remember my first goal going in. Is that normal? I remember everybody jumping on me.'],
    vet: ['It took me long enough. First one. I\'m not too old to be silly about it.', 'I thought that ship had sailed. My first goal in this league, at {age}.', 'You wait your whole career for a first goal in this league. Thank you for giving me the ice.'],
  }),
  ...V('m.back', { topic: 'backFromInjury' }, {
    hot: ['I\'m BACK. {Out} games of watching. I wanted to hit everybody.', '{Out} games out. First shift I nearly ran over our own guy.', 'Never put me in the press box again. {Out} games. I was going mad.'],
    joker: ['{Out} games off and I still found the right bench. I\'ll take it.', 'First game back, and the doctor says I\'m a new man. The new man is slower.', 'First game back from the injury. Nothing fell off. I thought you\'d like a report.'],
    quiet: ['First game back after {out} games out. I wanted to thank you for not rushing me.', 'It held up. {Out} games is a long time to wonder about that.', 'I\'m back, and I\'m all right. I thought you\'d want to hear it from me.'],
    rookie: ['I played! After {out} games I was scared I\'d forgotten how.', 'First game back, and it didn\'t hurt. I kept waiting for it to.', 'Thank you for keeping my spot. I thought about that a lot in those {out} games.'],
    vet: ['{Out} games. At my age you wonder if that\'s the one that ends it. It wasn\'t.', 'First game back, and I\'m sore in all the right places. It\'s good to be playing.', 'They told me to take it slowly in my first game back. I\'ve only got the one speed left, so that was easy.'],
  }),
  ...V('m.years', { topic: 'milestone' }, {
    hot: ['{Games} games for this team. I\'ve fought half the league in this sweater. Thanks for having me.', 'They put {games} on the board and I had to look at the roof. Don\'t tell anybody.', '{Games} games here. I\'d go through a wall for this place. I nearly have.'],
    joker: ['{Games} games here. You could have got rid of me at any point. I want that noted.', 'That was number {games} for us. I\'ve started leaving my own mug in the kitchen.', '{Games} games. The parking guy finally knows my name.'],
    quiet: ['That was {games} games for this club. I wanted to say thank you.', '{Games} games here. I never took one of them for granted.', 'I don\'t like a fuss. {Games} games with this team means a lot to me, though.'],
    rookie: ['{Games} games here already. It feels like I just got lost looking for the rink.', 'Somebody told me it was {games} games for us. I thought they were joking. Thank you.', '{Games}! I called to say thanks. I didn\'t plan further than that.'],
    vet: ['{Games} games in this sweater. You could have moved me on. You didn\'t. Thank you.', 'I looked up at that number, {games}, and thought of everybody who isn\'t here any more. So I\'m calling the one who is.', 'I\'ve been happy here. {Games} games. A man should say that while he still plays.'],
  }),
]

/** He says it himself: nothing to fix. */
export const TALK_ONLY_POOL = V('only', {}, {
  hot: ['Don\'t fix it. Just let me be angry for a minute.', 'I don\'t need anything. I needed to say it.', 'You don\'t have to do anything. I had to get it out.'],
  joker: ['No action needed. I\'m told that\'s what you people like to hear.', 'You don\'t have to solve it. I just ran out of people to bore.', 'I don\'t want anything. Strange, isn\'t it?'],
  quiet: ['I\'m not asking you for anything. I wanted you to know.', 'There\'s nothing to do about it. I thought you should hear it.', 'I don\'t need an answer.'],
  rookie: ['You don\'t have to do anything. It just helps to say it.', 'I\'m not asking for anything. Is that OK?', 'I don\'t need help or anything. I think I just wanted to tell somebody.'],
  vet: ['I\'m not asking for anything. I\'m old enough to carry it.', 'Don\'t get up. I only wanted it said.', 'You can\'t fix it and I don\'t expect you to.'],
})

/* ═════════════ what you say to good news, and your jokes ═════════════ */

export const GOOD_SAY: Record<string, Partial<Record<string, string[]>>> = {
  firstGoal: {
    supportive: ['I stood up in my office. You earned every bit of that.', 'I\'m proud of you. Enjoy it tonight.'],
    firm: ['Good. Now go and get the second one.', 'It counts the same as the next one. Practice is at ten.'],
    dismissive: ['It\'s one goal. Call me at twenty.', 'I saw it. Was there anything else?'],
  },
  backFromInjury: {
    supportive: ['We missed you. It\'s good to see your name in the lineup again.', 'You did the hard part when nobody was watching. Welcome back.'],
    firm: ['Good. We need you at full speed. Tell the staff the truth about how it feels.', 'Don\'t try to win back all those games in one night.'],
    dismissive: ['Good. I have another call.', 'Then we can stop talking about it.'],
  },
  milestone: {
    supportive: ['It\'s us who should thank you. You\'ve given this place a lot.', 'I\'m glad every one of them was for us.'],
    firm: ['I want more of them. Go and get ready for the next one.', 'You\'re not finished. Don\'t talk like it.'],
    dismissive: ['It\'s a number. Next game matters more.', 'All right. Noted.'],
  },
}

export const JOKE_SAY: Record<string, string[]> = {
  iceTime: ['More ice? I\'ll have them bring you a bucket.', 'If you played any more we\'d have to charge you rent.', 'Fine, but then who holds the bench down?'],
  scratched: ['Somebody has to test the popcorn.', 'You look good in a suit. That\'s half the problem.', 'I needed one man up there who understands hockey.'],
  movedDown: ['I moved you down so you\'d have something to climb.', 'The view is better from below. You see everybody\'s mistakes.', 'It\'s a line, not your bank account. You\'ll get it back.'],
  future: ['Keep your bags packed. Just put them somewhere nice.', 'I\'d tell you, but then your agent would have nothing to do.', 'Contract? I thought you did this for the free sticks.'],
  contractSnub: ['Your agent asked for my car. I like my car.', 'We\'re not divorced. We\'re sleeping in separate rooms.', 'I walked away from the table because he\'d eaten all the sandwiches.'],
  unhappy: ['You think you\'re miserable? I have to watch all of you.', 'Come up here for a day. You\'ll run back to the ice.', 'I\'ll send you a clown. Actually, we have one. He plays left wing.'],
  shopped: ['If I were trading you, I\'d at least have a better poker face.', 'Half the league calls. I tell them you snore.', 'They offered me a bag of pucks. I asked for two.'],
  splitLine: ['You two were finishing each other\'s sentences. It was getting creepy.', 'I had to split you up. You were passing to nobody else.', 'Think of it as a trial separation.'],
  systemClash: ['If it helps, I don\'t understand it all either.', 'It\'s only arrows on a board. Follow the arrows.', 'I\'ll have the coach draw it bigger.'],
  firstGoal: ['Was that you? I thought it went in off the referee.', 'Great. Now you\'ll want a statue.', 'I\'ve seen it four times. You had your eyes closed in all of them.'],
  backFromInjury: ['We\'d started renting out your stall.', 'About time. I was running out of nice things to say about you.', 'Do me a favour and stay out of the doctor\'s office. He sends me bills.'],
  milestone: ['That many? I should have checked your ticket.', 'And you still can\'t find the coffee machine.', 'Do you get a gold watch now, or do I?'],
}

/* ═════════════ how he takes it ═════════════ */

const R = (tone: string, went: 'good' | 'bad', by: By): ContentVariant[] => V(`re.${tone}.${went}`, { tone, went }, by)
export const REACT_POOL: ContentVariant[] = [
  ...R('supportive', 'good', {
    hot: ['[quiet] OK. I was ready for a fight. Now I don\'t know what to do with my hands.', 'Huh. All right. Thanks. I mean it.', '[sighs] Good. I needed somebody to say that. See you.'],
    joker: ['Careful. Keep that up and I\'ll start liking you.', '[laughs] I had three comebacks ready and I can\'t use any of them. Thanks.', 'That was nice. Don\'t worry, I won\'t tell anybody.'],
    quiet: ['[quiet] Thank you. That\'s all I needed.', 'I\'ll sleep better. Thanks for picking up.', 'That means something, coming from you.'],
    rookie: ['Really? OK. Wow. Thank you.', '[quiet] Thanks. I was kind of scared to call.', '[laughs] OK! Good. I\'m going to go to bed now. Thank you.'],
    vet: ['You\'d be surprised how rarely anybody up there says that. Thank you.', '[quiet] Well. You got me there. Thanks.', 'Good man. I\'ll see you at the rink.'],
  }),
  ...R('supportive', 'bad', {
    hot: ['[snaps] That\'s a greeting card. I called for an answer.', 'Nice words. I\'ve got a drawer full of them.', '[hangs] Yeah. Whatever.'],
    joker: ['I\'ll put that on a mug. It won\'t help, but I\'ll have a mug.', 'Lovely. My plant says the same thing, and I trust the plant more.', '[quiet] I\'d make a joke, but I don\'t feel like it.'],
    quiet: ['I appreciate it. It doesn\'t change anything, though.', '[quiet] OK. I hoped for more than that.', 'I see. Thanks for your time.'],
    rookie: ['Oh. OK. I thought maybe you\'d say something else.', '[quiet] Right. Sure. Thanks anyway.', 'Everybody keeps being nice to me. That\'s what worries me.'],
    vet: ['I\'ve given that speech myself. To men we were about to let go.', '[sighs] That\'s kind. It\'s also nothing.', 'I\'m too old to be patted on the head.'],
  }),
  ...R('firm', 'good', {
    hot: ['[quiet] Fair. I hate it. But fair.', 'Good. Finally somebody says it. You\'ll see it on the ice.', '[laughs] OK. That I can work with. I\'m going to hit something.'],
    joker: ['Ouch. OK. That one\'s going up in my locker.', '[laughs] You could have softened that a little. No, don\'t. I got it.', 'No jokes from me either, then. Fair enough.'],
    quiet: ['That\'s clear. Thank you.', 'I\'d rather know. I\'ll get to work.', 'Good. I can do something with that.'],
    rookie: ['OK. Yes. I can do that. I\'ll do that.', 'Got it. I wrote it down. Is that weird?', '[quiet] OK. Thanks for not lying to me.'],
    vet: ['That\'s how I\'d have said it. All right.', '[laughs] You don\'t waste words. Good. Neither do I.', 'Fine. You\'ll get your answer on the ice.'],
  }),
  ...R('firm', 'bad', {
    hot: ['[snaps] Unbelievable. You sound just like the last guy.', '[hangs] We\'re done.', 'Great. So it\'s my fault. Got it.'],
    joker: ['[quiet] I had something funny for this. It\'s gone.', 'Tough crowd. OK.', 'And people say I\'m the cruel one.'],
    quiet: ['I don\'t agree. But I heard you.', '[quiet] All right.', 'I expected a different answer. I won\'t argue.'],
    rookie: ['Oh. OK. I hoped you\'d say something else.', '[quiet] OK. Sorry for calling.', 'Right. No, I get it. I think.'],
    vet: ['I\'ve been told worse by better. Good night.', '[sighs] So that\'s where we are.', 'I won\'t forget how you said that.'],
  }),
  ...R('dismissive', 'good', {
    hot: ['[laughs] You\'ve got some nerve. OK. I asked for it.', 'Fine. FINE. See you at practice.', 'You\'re lucky I like you.'],
    joker: ['[laughs] And they told me you were the warm one.', 'Good talk. We should do this never again.', 'I\'ll put you down as a maybe.'],
    quiet: ['Understood.', 'All right. I had to ask.', 'Fair enough. No hard feelings.'],
    rookie: ['OK. Sorry to bother you.', 'Yes. Right. Hockey. I\'ll do that.', '[laughs] My junior coach talked like that. OK.'],
    vet: ['[laughs] I used to hang up on people like me too.', 'Fine. I\'ve had shorter calls.', 'Busy man. All right.'],
  }),
  ...R('dismissive', 'bad', {
    hot: ['[hangs] Forget it. Forget I called.', '[snaps] I call you ONCE, and that\'s what I get? Forget it.', '[hangs] Remember this one. I will.'],
    joker: ['[quiet] Wow. And I thought I had the bad timing.', 'OK. I\'ll take my act somewhere else.', '[hangs] Good night, then.'],
    quiet: ['[quiet] I won\'t call again.', 'I see. Good to know.', 'I don\'t say these things easily. I\'ll remember this one.'],
    rookie: ['[quiet] Oh.', 'I shouldn\'t have called. Sorry.', 'OK. Bye. Sorry.'],
    vet: ['You\'ll need this room one day. We\'ll remember how you answer the phone.', '[hangs] Good night.', '[sighs] I expected better. That\'s on me.'],
  }),
  ...R('joke', 'good', {
    hot: ['[laughs] You idiot. OK. OK. I\'m not even mad any more.', '[laughs] I hate that that was funny.', '[quiet] Was that a joke? All right. That was good.'],
    joker: ['[laughs] I\'m stealing that. I\'ll say it was mine.', '[laughs] So we\'re both comedians. God help this team.', 'Not bad. The timing needs work.'],
    quiet: ['[laughs] That was almost funny. Thanks. I feel better.', '[laughs] I didn\'t know you did jokes.', 'Ha. OK. I\'ll tell the guys you\'re human.'],
    rookie: ['[laughs] OK. I was so nervous. Thank you.', '[laughs] Wait, was that a joke? OK. OK, good.', '[laughs] I\'m telling everybody you said that.'],
    vet: ['[laughs] You\'ve been saving that one.', '[laughs] I\'ve heard it before. You tell it better.', 'Ha. Go home. It\'s late.'],
  }),
  ...R('joke', 'bad', {
    hot: ['[snaps] Do I sound like I\'m laughing?', '[hangs] Very funny.', 'You think this is a joke? OK. Good to know.'],
    joker: ['I do the jokes. You do the answers. That was the deal.', '[quiet] Tonight I was actually asking.', 'Three out of ten. And I still don\'t have an answer.'],
    quiet: ['[quiet] I was being serious.', 'I don\'t find it that funny, to be honest.', 'OK. I\'ll take that as a no.'],
    rookie: ['[quiet] Oh. Ha. OK. So is that a no?', 'I don\'t get it. Sorry.', 'Ha. Um. Right.'],
    vet: ['I didn\'t ring you up for that.', '[sighs] When you\'re ready to talk, you have my number.', 'Save it for the young ones.'],
  }),
]
/** You said this before, or broke your word: he measures warm words against it. */
export const DOUBT_POOL: ContentVariant[] = [
  ...V('doubt.heard', { doubt: 'heard' }, {
    hot: ['[snaps] You said that {when}! The same thing!', 'That\'s what you told me {when}. Look how that went.', 'Different day, same speech. I heard it {when}.'],
    joker: ['I know this one. You played it {when}.', 'Is that a recording? It\'s what you said {when}.', 'Encore. I heard it {when}, and the ending didn\'t change.'],
    quiet: ['You told me something like that {when}. I\'d like it to be true this time.', '[quiet] That\'s what you said {when}.', 'I remember {when}. I was glad then, too.'],
    rookie: ['You said that {when} too. Is it still true?', 'OK. It\'s just, that\'s what you said {when}.', '[quiet] I believed it {when}. I want to believe it now.'],
    vet: ['You told me the same {when}. I keep count of these things.', '[sighs] Same words as {when}. I\'m not a rookie.', 'I heard that {when}. Say it a third time and I\'ll charge you.'],
  }),
  ...V('doubt.broke', { doubt: 'broke' }, {
    hot: ['[snaps] Last time it was "{promised}". Stop talking.', 'You said "{promised}". Why would I believe this?', '[hangs] I\'ve had enough of your words. "{Promised}." Remember?'],
    joker: ['Last time you said "{promised}". That was your best joke yet.', '"{Promised}." I laughed. Later I didn\'t.', 'I keep a list. "{Promised}" is still on top of it.'],
    quiet: ['I\'d like to believe you. Then I think of "{promised}".', '[quiet] You said "{promised}" as well.', 'After "{promised}", I need to see it first.'],
    rookie: ['It\'s just, you said "{promised}". And then it didn\'t happen.', '[quiet] OK. You sounded like that when you said "{promised}", too.', 'I don\'t want to be difficult. But "{promised}"?'],
    vet: ['"{Promised}." You remember saying that? I do.', 'Your credit with me ran out at "{promised}".', '[sighs] First keep the old ones. "{Promised}", for a start.'],
  }),
]

/** Something you learn about him before he goes. */
export const TURN_POOL: ContentVariant[] = [
  ...L('turn.friend', { turn: 'friend' }, 'It was {pal} who told me to call, by the way. Don\'t tell him it worked.', '{Pal} bet me you wouldn\'t pick up. He owes me lunch.', 'I tried it out on {pal} first. He said I was too polite.'),
  ...L('turn.letter', { turn: 'letter' }, 'With a letter on my chest I\'m supposed to be the one who listens. It\'s nice to do it the other way round.', 'Don\'t mention it in the room. They think I have the answers.', 'The young guys bring me their problems. I had nowhere to take mine.'),
  ...L('turn.long', { turn: 'long' }, '{Games} games here and I still get nervous dialling this number.', 'I\'ve played {games} for this team and I still don\'t know which light in the parking lot is your office.', '{Games} games with this club. I\'d like to be buried in the sweater. Not soon.'),
  ...L('turn.new', { turn: 'new' }, 'I still get lost on the way to the rink. I haven\'t told anybody that.', 'I have your number saved as "Do not call". I\'m going to change it.', 'I haven\'t unpacked my kitchen yet. Maybe I will now.'),
]

/** The agent or the owner, when you have answered him. */
export const OTHER_END_POOL: ContentVariant[] = [
  ...L('end.agent.yes', { who: 'agent', yes: 'yes' }, 'That\'s good news. I\'ll tell him tonight.', 'Good. I like calls like this one. There aren\'t many.', 'He\'ll be happy. I\'ll wait for your call, then.'),
  ...L('end.agent.no', { who: 'agent', yes: 'no' }, 'He won\'t like that. I\'ll tell him anyway.', 'I\'ll pass it on. I might leave out the tone.', 'That\'s a shame. You know where I am if it changes.'),
  ...L('end.owner', { who: 'owner', yes: 'yes' }, 'Fine. I\'ll remember you said that.', 'All right. It\'s your team. Until it isn\'t.', 'Good. That\'s what I pay you for.'),
  ...L('end.owner.no', { who: 'owner', yes: 'no' }, 'That isn\'t what I wanted to hear. We\'ll see who\'s right.', 'Hm. I\'ll remember you said that.', 'I won\'t overrule you. This time.'),
]

/* ═════════════ a promise with a name and a date on it ═════════════ */

/** You offered him less than he asked for. */
export const LESS_POOL: ContentVariant[] = [
  ...V('less.push', { less: 'push' }, {
    hot: ['That\'s half of what I asked for. Try again.', 'No. I said minutes. Real ones.', 'You\'re bargaining with me. I don\'t like it. Do better.'],
    joker: ['I ordered a steak and you\'re offering me the bread. Is there steak?', 'That\'s an opening bid, right? Tell me that\'s an opening bid.', 'I\'ll say no once, to see what happens. No.'],
    quiet: ['It\'s something. I asked for more, though. Is that all there is?', 'I\'d hoped for regular minutes. Can you go that far?', 'Thank you. It\'s less than I need. Is there room to move?'],
    rookie: ['Oh. I was kind of hoping for more ice in general. Is that too much?', 'That\'s cool. But, um, could it be more than that?', '{Agent} says I should always ask once more. So I\'m asking once more.'],
    vet: ['That\'s a treat, not a role. I asked for a role.', 'I know a consolation prize when I hear one. Anything better?', 'I\'d take that at nineteen. What else have you got?'],
  }),
  ...V('less.take', { less: 'take' }, {
    hot: ['Fine. I\'ll make you regret not giving me more.', 'OK. Deal. I\'ll take what I can get and I\'ll wreck somebody with it.', 'All right. You said the date. I heard the date.'],
    joker: ['Sold. No refunds.', '[laughs] I\'ll take it. My expectations were on the floor anyway.', 'Deal. I\'m writing it on my hand.'],
    quiet: ['That\'s fair. I\'ll take it. Thank you.', 'OK. That\'s a real thing. I can work with a real thing.', 'Good. I\'ll do my part.'],
    rookie: ['Yes! Yes. That\'s great. Thank you.', 'Really? OK. I won\'t waste it.', '[laughs] I\'m going to tell everybody. No. I\'m not. Thank you.'],
    vet: ['That\'ll do. A date is a date.', 'All right. I\'ll shake on that.', 'Good. I\'ve built more on less.'],
  }),
  ...V('less.refuse', { less: 'refuse' }, {
    hot: ['Then keep it. I don\'t want your charity.', '[hangs] Forget I asked.', '[snaps] No. If that\'s it, then nothing.'],
    joker: ['Then no, thanks. I don\'t want to owe you for that.', 'I\'ll pass. My mechanic makes better offers.', '[quiet] No. Keep it for somebody who needs less.'],
    quiet: ['Then I\'d rather not have a promise at all.', '[quiet] No. Thank you. I\'ll earn it another way.', 'I\'ll leave it, then.'],
    rookie: ['Then maybe let\'s not. I don\'t want it to be weird.', 'I think I\'ll just work, then. OK?', '[quiet] No, that\'s OK. Forget it.'],
    vet: ['Then keep it. I don\'t collect small promises.', '[sighs] No. Let\'s not insult each other.', 'I\'ll go without. I\'ve gone without before.'],
  }),
]
export const DEAL_BEATS: Record<string, ContentVariant[]> = {
  more: L('d.more', {}, 'More ice, every night, by {d21}. Hold me to it.', 'You\'ll be playing more by {d21}. That\'s the date.', 'By {d21} your minutes are up. If they aren\'t, call me and shout.'),
  later: L('d.later', {}, 'More ice by {d35}. I need time to move people around.', 'Give me until {d35}. Your minutes will be up by then.', '{D35}. I won\'t say sooner and miss it.'),
  beside: L('d.beside', {}, 'Five games next to {partner}, before {d35}.', 'You get a look beside {partner}. Five games, by {d35}.', 'I\'ll put you with {partner} for five games. You have until {d35} to make it yours.'),
  net: L('d.net', {}, 'You start one of the next three. By {dNet} at the latest.', 'One of the next three games is yours. {DNet}, or sooner.', 'You\'re in net by {dNet}. I\'ll tell the coach.'),
  dressed: L('d.dressed', {}, 'You\'ll dress most nights between now and {d35}.', 'You\'re in the lineup most nights until {d35}. Minutes are up to the bench.', 'No more press box as a habit. Most nights, through {d35}.'),
  up: L('d.up', {}, 'All right. More ice, by {d35}. You drive a hard bargain.', 'OK. Real minutes. Give me until {d35}.', 'Fine. You\'ll play more, by {d35}. My word.'),
  thats: L('d.thats', {}, 'That\'s what I can keep. I won\'t promise the rest.', 'It\'s that or nothing. I don\'t want to lie to you.', 'No. That\'s the one I\'m sure of.'),
}

/** You gave your word and then would not put a day on it. */
export const BACKED_OFF_POOL: ContentVariant[] = [
  ...V('off', {}, {
    hot: ['[snaps] Then it\'s nothing. Don\'t say it if it\'s nothing.', 'No date. Of course. Save it for somebody new.', '[hangs] Call me when you have a date.'],
    joker: ['No date. So I\'ll put it next to my lottery tickets.', 'Good. I\'ll tell my calendar to relax.', '[sighs] I had a pen ready and everything.'],
    quiet: ['[quiet] Then I\'d rather you hadn\'t said it.', 'I see. Without a day it\'s only talk.', 'All right. I won\'t count on it, then.'],
    rookie: ['Oh. So it\'s more of a maybe.', '[quiet] OK. I got a bit excited there. Sorry.', 'Right. I won\'t tell anybody, then.'],
    vet: ['[sighs] I\'ve heard that one from three GMs.', 'No date, no promise. I know how it works.', 'Then let\'s both forget you said it.'],
  }),
]

export const ALIVE_POOLS: Record<string, ContentVariant[]> = { HELLO_POOL, MATTER_POOL, TALK_ONLY_POOL, REACT_POOL, DOUBT_POOL, TURN_POOL, OTHER_END_POOL, LESS_POOL, BACKED_OFF_POOL, ...DEAL_BEATS }
