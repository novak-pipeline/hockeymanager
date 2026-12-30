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
    hot: ['You saw what I did against {foe}. {Did}. Can we talk about that?', '{Did} against {foe}, and I\'m still wound up.', 'Before you say anything: {did} against {foe}.'],
    joker: ['Yes, it\'s really me. {Did} against {foe} and I still pay for my own coffee.', 'Figured I\'d call after a good game. {Did} against {foe}.', '{Did} against {foe}. I\'d have called sooner, but I was signing autographs. One autograph.'],
    quiet: ['Hi. Good night against {foe}. This is about something else.', 'I won\'t keep you long. {Foe} went well, so it felt like the right time.', 'Evening. {Did} against {foe}. I\'d rather call after a good one than a bad one.'],
    rookie: ['Hi, it\'s me. Did you see the {foe} game? Sorry. That\'s not why I\'m calling.', 'Hi. I haven\'t really slept since {foe}. {Did}. Anyway.', 'Hello. Is this OK? After the {foe} game I told myself I\'d call.'],
    vet: ['{Did} against {foe}. Not bad for a man my age.', 'I waited for a good game to call. The game against {foe} seemed like one.', 'You probably saw the scoresheet from the game against {foe}. Whatever they\'re writing, I\'m not done yet.'],
  }),
  ...V('hi.won', { night: 'won' }, {
    hot: ['We beat {foe} and I\'m still mad. That should tell you something.', 'Good win over {foe}. Can we talk about something else?', 'Got a minute? I waited until we won to call.'],
    joker: ['We beat {foe}, so I figured you\'d be in a good mood. Are you?', 'It\'s me. No, nobody\'s hurt. We won, remember?', 'I waited until we beat {foe}. I\'m not stupid.'],
    quiet: ['Hi. Good win over {foe}. Do you have a few minutes?', 'I didn\'t want to bring this up in the room after {foe}.', 'Evening. Nice to win that one. I have one thing for you.'],
    rookie: ['Hi. Um. Good win against {foe}. Do you have a second?', 'Hello, it\'s me. I hope I\'m not interrupting. We won, so I thought maybe now.', 'Hi. I\'ve been trying to figure out how to say this since the {foe} game.'],
    vet: ['Good two points against {foe}. I\'ve got something for you.', 'I don\'t usually call upstairs. Can we talk about something besides the win over {foe}?', 'We beat {foe}. Now let me handle this.'],
  }),
  ...V('hi.lost', { night: 'lost' }, {
    hot: ['I can\'t sit still after {foe}. So I\'m calling.', 'That {foe} game made me sick. And that\'s not even the reason.', 'You watched {foe}? Then you know what mood I\'m in.'],
    joker: ['I know we lost to {foe}. I was there for most of it.', 'Is it a bad time? We lost to {foe}, so I\'m guessing it\'s a bad time.', 'I called about something besides the {foe} game.'],
    quiet: ['Hi. I know it\'s not a great week to call, after {foe}.', 'Sorry about {foe}. I\'ll be quick.', 'Evening. I waited a bit after the {foe} game before calling.'],
    rookie: ['Hi. I know we lost to {foe}. I can call another day if you want.', 'Hello? Hi. I wasn\'t sure if I should call after {foe}.', 'Hi, it\'s me. I\'m sorry about my part in the {foe} game.'],
    vet: ['I\'ve lost to {foe} enough to know you\'re having a rough week. I\'ll be quick.', 'Tough one against {foe}. We\'ll be fine. This is something else.', 'I gave it a day after {foe}. That\'s a rule I have.'],
  }),
  ...V('hi.sat', { night: 'sat' }, {
    hot: ['I hated watching the {foe} game from upstairs.', 'I was in a suit for the game against {foe}.', 'I had popcorn during the {foe} game. I\'m a hockey player.'],
    joker: ['I\'ve got notes on the {foe} game. I had a very good seat.', 'I watched the game against {foe} from the press box.', 'I was up in the press box again for the {foe} game.'],
    quiet: ['Hi. I wasn\'t in against {foe}, as you know.', 'I watched {foe} from upstairs. I thought I should call you myself.', 'Evening. I had time to think during the {foe} game.'],
    rookie: ['Hi. I felt awkward watching the {foe} game from upstairs.', 'Hello. I didn\'t play against {foe}, so, um, I had time to think.', 'Hi, it\'s me. I had to redo my tie a couple times before the {foe} game.'],
    vet: ['I was in a suit for the {foe} game. I\'m tired of sitting out.', 'I was in the press box for the game against {foe}.', 'I sat out the game against {foe}. It doesn\'t get easier after all these years.'],
  }),
  ...V('hi.none', { night: 'none' }, {
    hot: ['Good, you picked up.', 'It\'s me. I\'ll get to it.', 'Have you got a minute? You do now.'],
    joker: ['It\'s me. I want to talk about a few things, including money.', 'Relax. I\'m not calling from a police station.', 'Didn\'t think you\'d pick up. Now I owe someone dinner.'],
    quiet: ['Hi. Do you have a few minutes?', 'Evening. I\'ll keep it short.', 'Hello. I don\'t like to bother you with this.'],
    rookie: ['Hi, um, it\'s me. Is this a good time?', 'Hello? Hi. I wasn\'t sure you\'d pick up.', 'Hi. I wrote down what I wanted to say and now I can\'t find it.'],
    vet: ['It\'s me. You know I only call when it\'s important.', 'Got a minute for an old man?', 'I\'ve been around long enough to call you myself. Can we talk?'],
  }),
]

/* ═════════════ what he rang about ═════════════ */

export const MATTER_POOL: ContentVariant[] = [
  ...V('m.ice', { topic: 'iceTime' }, {
    hot: ['I want to play more. I\'m sick of watching the clock from the bench.', 'I\'m not getting enough ice and it\'s driving me nuts. What\'s the plan?', 'I just want to play.'],
    joker: ['I\'ve got plenty left in my legs. Can I get more ice?', 'I\'m spending too much time on the bench. I\'d like to play more.', 'I\'m spending a lot of time on the bench. Can I play more?'],
    quiet: ['I think I can handle more ice time.', 'I\'d like a bigger role. I wanted to tell you myself.', 'I\'ve kept quiet about my ice time. I don\'t think that helped either of us.'],
    rookie: ['I was wondering if, maybe, I could play a bit more? I think I\'m ready.', 'Do you think I\'m doing OK? Because I\'d really like more ice.', 'I don\'t want to sound ungrateful. I just want to play more.'],
    vet: ['I can do more than this. I won\'t be able to forever.', 'I didn\'t stick around this league to barely play.', 'I know how teams see guys my age. I\'ve still got plenty left.'],
  }),
  ...V('m.sat', { topic: 'scratched' }, {
    hot: ['Why am I sitting? Tell me to my face.', 'You scratched me. I want a reason, and I want it now.', 'I\'m healthy and I\'m mad about sitting. Why am I out?'],
    joker: ['I\'m tired of watching from the press box. I\'d like to get back in the lineup.', 'I keep getting scratched. How do I get back in?', 'I\'m the best dressed man on the team. I\'d rather be the worst dressed and playing.'],
    quiet: ['I\'d like to understand why I\'m out of the lineup.', 'I\'ve kept quiet until now, but why am I sitting?', 'I can take being scratched. I\'d like to know what it\'s for.'],
    rookie: ['Did I do something wrong? I\'m not in the lineup and nobody said why.', 'I just want to know if you still see me here. I\'m sitting out and I can\'t tell.', 'I don\'t know if I\'m allowed to ask. Why am I not playing?'],
    vet: ['I think I\'ve earned a talk before you scratch me. Can we talk now?', 'If I\'m finished here, say it. Don\'t let me read it off a lineup sheet.', 'I\'ve helped young guys deal with scratches. It\'s hard being scratched myself.'],
  }),
  // (the reason he rings is in the line itself: Max could not tell what "the first step to being sent down" was about, 2026-12-29)
  ...V('m.down', { topic: 'movedDown' }, {
    hot: ['Why am I on the {line}? I\'m better than that.', 'You\'ve got me on the {line} and nobody\'s told me why. So you tell me.', 'I don\'t belong on the {line}. What do I have to do to get off it?'],
    joker: ['I looked for my name on the lineup and found it on the {line}. Is that a typo?', 'I\'m on the {line} now. How do I move up?', 'I like the guys on the {line}, but I\'d like to move up.'],
    quiet: ['I\'m on the {line} now. I\'d like to know what I need to fix.', 'Can we talk about me being on the {line}? I\'d like to hear the reason.', 'I\'ll play on the {line} if that\'s the job. I think I can do more.'],
    rookie: ['I\'m on the {line} now. Did I do something wrong?', 'I saw I\'m on the {line}. Does that mean I\'m getting sent down?', 'How do I get off the {line}? I\'ll work on whatever you want.'],
    vet: ['You\'ve got me on the {line}. I\'d have liked to hear it from you.', 'I can play on the {line}. I can\'t do it if nobody tells me what the job is.', 'I\'ve played big minutes in this league. I\'m not ready for the {line}.'],
  }),
  ...V('m.future', { topic: 'future' }, {
    hot: ['Do you want me here or not? I need to know about my contract.', 'My contract\'s almost up. Can we talk about it?', 'I\'m not going to beg for a contract. Are we doing one?'],
    joker: ['I\'m thinking of buying a couch. Is that a mistake? My contract says {left}.', 'My agent called me "a pending situation". Am I a situation?', 'I\'ve still got a box I haven\'t unpacked. Am I getting a new contract, or do I leave it taped?'],
    quiet: ['I\'d like to know where I stand on a new contract.', 'I have {left} on my deal. Are you thinking about bringing me back?', 'It\'s about my contract. I play better when I know where I\'ll be.'],
    rookie: ['My agent said not to call you about my contract. So please don\'t tell him.', 'Is it normal that nobody\'s said anything about my contract? I don\'t know how this works.', 'I really like it here. Is there going to be a new deal, do you think?'],
    vet: ['There aren\'t many contracts left in me. I\'d like the next one to be here.', 'I\'m {age} and my contract is running out. Are you bringing me back?', 'Tell me straight if you\'re going younger. I\'d respect that more than silence.'],
  }),
  ...V('m.snub', { topic: 'contractSnub' }, {
    hot: ['So the talks are dead. Is that what you think of me?', 'You walked away from the table. I want to hear why from you, not from {agent}.', 'I saw where the talks ended. I\'m insulted. I thought you should know.'],
    joker: ['I heard our contract talks are over. Why didn\'t anyone tell me?', '{Agent} told me how the talks went. I didn\'t understand all of it.', 'So it came down to money. Are we still on good terms?'],
    quiet: ['I was disappointed that the talks ended. I wanted to tell you that myself.', 'The contract talks stopped. I\'d like to know if that\'s for good.', '{Agent} gave me his side of it. I\'d like yours.'],
    rookie: ['The talks stopped. Does that mean you don\'t want me?', 'Did {agent} ask for too much? I might\'ve pushed him a little.', 'I don\'t know what happens now that the talks are off. Am I in trouble?'],
    vet: ['I\'ve been through a few negotiations. That one left a bad taste.', 'You and {agent} couldn\'t get it done. You and I might.', 'I\'d have taken less if you\'d kept talking to me.'],
  }),
  ...V('m.unhappy', { topic: 'unhappy' }, {
    hot: ['I\'m in a foul mood and I\'ve been in it for weeks. Somebody up there should know.', 'I nearly broke a stick over the bench today. I need to talk to somebody.', 'I hate how this feels right now. All of it.'],
    joker: ['I haven\'t made a joke in the room for a week. People are asking if I\'m sick.', 'I\'m usually the guy having fun. Lately I\'m not enjoying it.', 'I could use some cheering up myself right now.'],
    quiet: ['I don\'t usually call about how I feel. I\'m not doing well at the moment.', 'Something\'s off with me. I thought you should hear it from me first.', 'This has been bothering me for a while.'],
    rookie: ['I\'m kind of struggling. I don\'t really know who to tell.', 'I thought I\'d be happier up here. Is that bad to say?', 'I go home after practice and I just sit there. I don\'t think that\'s good.'],
    vet: ['I\'ve had bad stretches before. This one I don\'t like the look of.', 'I drive to the rink and sit in the car for ten minutes. That\'s new for me.', 'Ask anyone, I rarely complain. Please take this seriously.'],
  }),
  ...V('m.out', { topic: 'tradeRequest' }, {
    hot: ['Trade me. I\'m done here.', 'I want out. You\'re the first person I\'ve told.', 'I can\'t do this any more. Get me a new team.'],
    joker: ['I want a trade.', 'I\'m serious. I think I need to move on.', 'I\'ve joked about it for months, but I\'m serious now. I want a trade.'],
    quiet: ['I\'ve thought about this for a long time. I\'d like you to trade me.', 'I won\'t make noise about it. I\'m asking you, privately, for a trade.', 'I think we should part ways. I\'d like us to do it properly.'],
    rookie: ['I don\'t know how you\'re supposed to say this. I think I want to be traded.', 'I\'ve talked to {agent}, and, um, I\'d like to go somewhere else. I\'m sorry.', 'Please don\'t be mad. I want a trade.'],
    vet: ['I don\'t have years to waste. I\'d like a move.', 'I\'ve never asked for a trade before, but I want one.', 'I want to finish somewhere that needs me. I don\'t think that\'s here.'],
  }),
  ...V('m.broken', { topic: 'brokenPromise' }, {
    hot: ['"{Promised}." You said that on {saidOn}. You lied to me.', 'You told me "{promised}" on {saidOn}. Do you remember that?', 'You said "{promised}." What happened?'],
    joker: ['Do you remember telling me "{promised}"? That was {saidOn}.', '"{Promised}." You said that on {saidOn}. Were you joking?', 'On {saidOn} you said "{promised}". I\'m not counting on it anymore.'],
    quiet: ['On {saidOn} you told me "{promised}". It didn\'t happen.', '"{Promised}." I believed you. That\'s all I called to say.', 'I\'ve held up my end since {saidOn}. You said "{promised}" and didn\'t follow through.'],
    rookie: ['You said "{promised}". On {saidOn}. Did I get it wrong?', 'I told everybody at the rink you said "{promised}". I feel a bit stupid now.', 'On {saidOn} you said "{promised}". I\'ve been waiting. Should I have reminded you?'],
    vet: ['You said "{promised}" on {saidOn}. I\'ve had GMs break their word before. I didn\'t think you would.', 'You said "{promised}" and you didn\'t follow through.', 'On {saidOn} you said "{promised}". I took you at your word.'],
  }),
  // good news: nothing to fix
  ...V('m.first', { topic: 'firstGoal' }, {
    hot: ['I SCORED. I know you know. I just had to yell it at somebody upstairs.', 'I scored my first goal! I was so excited I almost punched through the glass.', 'I got my first. They can\'t take that away from me.'],
    joker: ['One goal in the best league in the world. I\'ve got some work to do on that record.', 'I\'ve got the puck from my first goal in my jacket. I\'ve shown it to two taxi drivers.', 'They asked what I was thinking when my first goal went in. I was thinking: finally.'],
    quiet: ['I scored my first. I wanted to thank you for the chance.', 'The puck from my first goal is on my kitchen table. I keep looking at it. Thank you.', 'I don\'t have a lot to say. I scored, and you put me here. Thanks.'],
    rookie: ['I scored! I know you saw it. I just wanted to call.', 'I\'m still shaking. I got my first one. Thanks for picking me.', 'I don\'t remember my first goal going in. Is that normal? I remember everybody jumping on me.'],
    vet: ['Took me long enough to get my first. I\'m pretty excited about it.', 'I thought that ship had sailed. My first goal in this league, at {age}.', 'I\'ve waited my whole career for that first goal. Thanks for giving me the ice time.'],
  }),
  ...V('m.back', { topic: 'backFromInjury' }, {
    hot: ['I\'m BACK. {Out} games of watching. I wanted to hit everybody.', '{Out} games out. First shift I nearly ran over our own guy.', 'Please don\'t put me in the press box again. {Out} games. I was going nuts.'],
    joker: ['Felt good to be back after missing {out} games.', 'First game back, and the doctor says I\'m a new man. The new man is slower.', 'Just wanted to let you know I felt fine in my first game back.'],
    quiet: ['First game back after missing {out} games. Thanks for not rushing me.', 'It held up. {Out} games is a long time to wonder about that.', 'I\'m back, and I\'m all right. I thought you\'d want to hear it from me.'],
    rookie: ['I played! After {out} games I was scared I\'d forgotten how.', 'First game back, and it didn\'t hurt. I kept waiting for it to.', 'Thank you for keeping my spot. I thought about that a lot in those {out} games.'],
    vet: ['I missed {out} games. At my age I was worried I might be done.', 'First game back, and I\'m sore in all the right places. It\'s good to be playing.', 'They told me to take it easy my first game back. I did.'],
  }),
  ...V('m.years', { topic: 'milestone' }, {
    hot: ['{Games} games for this team. I\'ve fought half the league in this sweater. Thanks for having me.', 'I got a little emotional when they put {games} on the board. Keep that between us.', '{Games} games here. I\'d do anything for this team.'],
    joker: ['{Games} games here. You could\'ve moved me anytime. I know that.', 'That was number {games} for us. I\'ve started leaving my own mug in the kitchen.', '{Games} games. The parking guy finally knows my name.'],
    quiet: ['That was {games} games for this club. I wanted to say thank you.', '{Games} games here. I never took one of them for granted.', 'I don\'t like a fuss. {Games} games with this team means a lot to me, though.'],
    rookie: ['{Games} games here already. It feels like I just got lost looking for the rink.', 'Somebody told me it was {games} games for us. I thought they were joking. Thank you.', '{Games}! I called to say thanks. I didn\'t plan further than that.'],
    vet: ['{Games} games in this sweater. Thanks for keeping me here when you could\'ve traded me.', 'After {games} games I got thinking about all the guys who\'ve left. I\'m glad you\'re still here.', 'I\'ve been happy here for {games} games. I wanted to say that while I\'m still playing.'],
  }),
]

/** He says it himself: nothing to fix. */
export const TALK_ONLY_POOL = V('only', {}, {
  hot: ['Don\'t fix it. Just let me be angry for a minute.', 'I don\'t need anything. I needed to say it.', 'You don\'t have to do anything. I had to get it out.'],
  joker: ['You don\'t need to do anything.', 'You don\'t have to fix it. I just needed to talk.', 'I don\'t want anything. Strange, isn\'t it?'],
  quiet: ['I\'m not asking you for anything. I wanted you to know.', 'There\'s nothing to do about it. I thought you should hear it.', 'I don\'t need an answer.'],
  rookie: ['You don\'t have to do anything. It just helps to say it.', 'I\'m not asking for anything. Is that OK?', 'I don\'t need help or anything. I think I just wanted to tell somebody.'],
  vet: ['I\'m not asking for help. I can handle it.', 'Stay there. I just wanted to say that.', 'You can\'t fix it and I don\'t expect you to.'],
})

/* ═════════════ what you say to good news, and your jokes ═════════════ */

export const GOOD_SAY: Record<string, Partial<Record<string, string[]>>> = {
  firstGoal: {
    supportive: ['You had me on my feet in the office. You earned it.', 'I\'m proud of you. Enjoy it tonight.'],
    firm: ['Good. Now go and get the second one.', 'It counts the same as the next one. Practice is at ten.'],
    dismissive: ['It\'s one goal. Call me at twenty.', 'I saw it. Was there anything else?'],
  },
  backFromInjury: {
    supportive: ['We missed you. It\'s good to see your name in the lineup again.', 'You worked hard to get back. Welcome back.'],
    firm: ['Good. We need you at full speed. Tell the staff the truth about how it feels.', 'Don\'t try to win back all those games in one night.'],
    dismissive: ['Good. I have another call.', 'Then we can stop talking about it.'],
  },
  milestone: {
    supportive: ['We should be thanking you. You\'ve done a lot for us.', 'I\'m glad every one of them was for us.'],
    firm: ['I want more of them. Go and get ready for the next one.', 'You\'re not finished. Don\'t talk like it.'],
    dismissive: ['It\'s a number. Next game matters more.', 'All right. Noted.'],
  },
}

export const JOKE_SAY: Record<string, string[]> = {
  iceTime: ['More ice? I\'ll have them bring you a bucket.', 'If you played any more we\'d have to charge you rent.', 'Fine, but then who holds the bench down?'],
  scratched: ['Somebody has to test the popcorn.', 'You look good in a suit. That\'s half the problem.', 'I needed one man up there who understands hockey.'],
  movedDown: ['I moved you down to see if you could work your way back up.', 'You can see everyone\'s mistakes better from ice level.', 'You\'ll get your spot on the line back.'],
  future: ['Don\'t unpack yet. I\'m kidding.', 'I\'d tell you, but then your agent would have nothing to do.', 'Contract? I thought you did this for the free sticks.'],
  contractSnub: ['Your agent asked for my car. I like my car.', 'We\'re just taking some time apart.', 'I walked away from the table because he\'d eaten all the sandwiches.'],
  unhappy: ['You think you\'re miserable? I have to watch all of you.', 'Come up here for a day. You\'ll run back to the ice.', 'I\'ll send you a clown. Actually, we have one. He plays left wing.'],
  shopped: ['If I were trading you, I\'d at least have a better poker face.', 'Half the league calls. I tell them you snore.', 'They offered me a bag of pucks. I asked for two.'],
  splitLine: ['You two were finishing each other\'s sentences. It was getting creepy.', 'I had to split you up. You only passed to each other.', 'Think of it as a break. You\'ll be back together before you know it.'],
  systemClash: ['If it helps, I don\'t understand it all either.', 'Just follow what we drew up.', 'I\'ll have the coach draw it bigger.'],
  firstGoal: ['Was that you? I thought it went in off the referee.', 'Great. Now you\'ll want a statue.', 'I\'ve seen it four times. You had your eyes closed in all of them.'],
  backFromInjury: ['We\'d started renting out your stall.', 'About time. I was running out of nice things to say about you.', 'Do me a favor and stay out of the trainer\'s room.'],
  milestone: ['That many? I\'d lost count.', 'And you still can\'t find the coffee machine.', 'Do you get a gold watch now, or do I?'],
}

/* ═════════════ how he takes it ═════════════ */

const R = (tone: string, went: 'good' | 'bad', by: By): ContentVariant[] => V(`re.${tone}.${went}`, { tone, went }, by)
export const REACT_POOL: ContentVariant[] = [
  ...R('supportive', 'good', {
    hot: ['[quiet] OK. I thought we\'d have an argument. You caught me off guard.', 'Huh. All right. Thanks. I mean it.', '[sighs] Good. I needed somebody to say that. See you.'],
    joker: ['Careful. Keep that up and I\'ll start liking you.', '[laughs] You got me. Thanks.', 'That was nice. Don\'t worry, I won\'t tell anybody.'],
    quiet: ['[quiet] Thank you. That\'s all I needed.', 'I\'ll sleep better. Thanks for picking up.', 'That means something, coming from you.'],
    rookie: ['Really? OK. Wow. Thank you.', '[quiet] Thanks. I was kind of scared to call.', '[laughs] OK! Good. I\'m going to go to bed now. Thank you.'],
    vet: ['You\'d be surprised how rarely anybody up there says that. Thank you.', '[quiet] Well. You got me there. Thanks.', 'Good man. I\'ll see you at the rink.'],
  }),
  ...R('supportive', 'bad', {
    hot: ['[snaps] You didn\'t answer my question.', 'I\'ve heard that before.', '[hangs] Yeah. Whatever.'],
    joker: ['That sounds nice, but it doesn\'t help.', 'Yeah, I don\'t believe you.', '[quiet] I don\'t feel like joking right now.'],
    quiet: ['I appreciate it. It doesn\'t change anything, though.', '[quiet] OK. I hoped for more than that.', 'I see. Thanks for your time.'],
    rookie: ['Oh. OK. I thought maybe you\'d say something else.', '[quiet] Right. Sure. Thanks anyway.', 'Everybody keeps being nice to me. That\'s what worries me.'],
    vet: ['I\'ve said that to guys I was about to let go.', '[sighs] Thanks, but that doesn\'t help me.', 'I\'m too old to be patted on the head.'],
  }),
  ...R('firm', 'good', {
    hot: ['[quiet] I don\'t like it, but it\'s fair.', 'Good. Finally somebody says it. You\'ll see it on the ice.', '[laughs] OK, I can do that. I\'ll go throw a hit.'],
    joker: ['Ouch. OK. That one\'s going up in my locker.', '[laughs] You could have softened that a little. No, don\'t. I got it.', 'No jokes from me either, then. Fair enough.'],
    quiet: ['That\'s clear. Thank you.', 'I\'d rather know. I\'ll get to work.', 'Good. I can do something with that.'],
    rookie: ['OK. Yes. I can do that. I\'ll do that.', 'Got it. I wrote it down. Is that weird?', '[quiet] OK. Thanks for not lying to me.'],
    vet: ['That\'s how I\'d have said it. All right.', '[laughs] I like that you get to the point.', 'Fine. You\'ll get your answer on the ice.'],
  }),
  ...R('firm', 'bad', {
    hot: ['[snaps] Unbelievable. You sound just like the last guy.', '[hangs] We\'re done.', 'Great. So it\'s my fault. Got it.'],
    joker: ['[quiet] I don\'t know what to say.', 'Tough crowd. OK.', 'And people say I\'m the cruel one.'],
    quiet: ['I don\'t agree. But I heard you.', '[quiet] All right.', 'I expected a different answer. I won\'t argue.'],
    rookie: ['Oh. OK. I hoped you\'d say something else.', '[quiet] OK. Sorry for calling.', 'Right. No, I get it. I think.'],
    vet: ['I\'ve heard worse. Good night.', '[sighs] So that\'s where we are.', 'I won\'t forget how you said that.'],
  }),
  ...R('dismissive', 'good', {
    hot: ['[laughs] You\'ve got some nerve. OK. I asked for it.', 'Fine. FINE. See you at practice.', 'You\'re lucky I like you.'],
    joker: ['[laughs] And they told me you were the warm one.', 'I\'d rather not have this conversation again.', 'I\'ll put you down as a maybe.'],
    quiet: ['Understood.', 'All right. I had to ask.', 'Fair enough. No hard feelings.'],
    rookie: ['OK. Sorry to bother you.', 'Right. I\'ll focus on hockey.', '[laughs] My junior coach talked like that. OK.'],
    vet: ['[laughs] I used to hang up on people like me too.', 'Fine. I\'ve had shorter calls.', 'Busy man. All right.'],
  }),
  ...R('dismissive', 'bad', {
    hot: ['[hangs] Forget it. Forget I called.', '[snaps] I call you ONCE, and that\'s what I get? Forget it.', '[hangs] I won\'t forget this.'],
    joker: ['[quiet] Wow. I thought I had bad timing.', 'OK. I\'ll take my act somewhere else.', '[hangs] Good night, then.'],
    quiet: ['[quiet] I won\'t call again.', 'I see. Good to know.', 'I don\'t say these things easily. I\'ll remember this one.'],
    rookie: ['[quiet] Oh.', 'I shouldn\'t have called. Sorry.', 'OK. Bye. Sorry.'],
    vet: ['The guys will remember how you handled this when you need their help.', '[hangs] Good night.', '[sighs] I expected better. That\'s on me.'],
  }),
  ...R('joke', 'good', {
    hot: ['[laughs] You idiot. OK. OK. I\'m not even mad any more.', '[laughs] I hate that that was funny.', '[quiet] Was that a joke? All right. That was good.'],
    joker: ['[laughs] I\'m stealing that. I\'ll say it was mine.', '[laughs] So we\'re both comedians. God help this team.', 'Not bad. The timing needs work.'],
    quiet: ['[laughs] That was almost funny. Thanks. I feel better.', '[laughs] I didn\'t know you were funny.', 'Ha. OK. I\'ll tell the guys you\'re human.'],
    rookie: ['[laughs] OK. I was so nervous. Thank you.', '[laughs] Wait, was that a joke? OK. OK, good.', '[laughs] I\'m telling everybody you said that.'],
    vet: ['[laughs] You\'ve been saving that one.', '[laughs] I\'ve heard it before. You tell it better.', 'Ha. Go home. It\'s late.'],
  }),
  ...R('joke', 'bad', {
    hot: ['[snaps] Do I sound like I\'m laughing?', '[hangs] Very funny.', 'You think this is a joke? OK. Good to know.'],
    joker: ['I\'m kidding around, but I\'d still like an answer.', '[quiet] Tonight I was actually asking.', 'Three out of ten. And I still don\'t have an answer.'],
    quiet: ['[quiet] I was being serious.', 'I don\'t find it that funny, to be honest.', 'OK. I\'ll take that as a no.'],
    rookie: ['[quiet] Oh. Ha. OK. So is that a no?', 'I don\'t get it. Sorry.', 'Ha. Um. Right.'],
    vet: ['That\'s not why I called.', '[sighs] When you\'re ready to talk, you have my number.', 'Save it for the young ones.'],
  }),
]
/** You said this before, or broke your word: he measures warm words against it. */
export const DOUBT_POOL: ContentVariant[] = [
  ...V('doubt.heard', { doubt: 'heard' }, {
    hot: ['[snaps] You said that {when}! The same thing!', 'That\'s what you told me {when}. Look how that went.', 'You told me the same thing {when}.'],
    joker: ['You told me the same thing {when}.', 'Is that a recording? It\'s what you said {when}.', 'You told me that {when}. Nothing changed.'],
    quiet: ['You told me something like that {when}. I\'d like it to be true this time.', '[quiet] That\'s what you said {when}.', 'I remember {when}. I was glad then, too.'],
    rookie: ['You said that {when} too. Is it still true?', 'OK. It\'s just, that\'s what you said {when}.', '[quiet] I believed it {when}. I want to believe it now.'],
    vet: ['You told me the same {when}. I keep count of these things.', '[sighs] Same words as {when}. I\'m not a rookie.', 'You told me that {when}. I don\'t need to hear it again.'],
  }),
  ...V('doubt.broke', { doubt: 'broke' }, {
    hot: ['[snaps] Last time it was "{promised}". Stop talking.', 'You said "{promised}". Why would I believe this?', '[hangs] I\'m tired of promises. Remember when you said "{promised}"?'],
    joker: ['Last time you said "{promised}". I can\'t take that seriously anymore.', '"{Promised}." I laughed. Later I didn\'t.', 'I\'m still waiting for you to follow through on "{promised}".'],
    quiet: ['I\'d like to believe you. Then I think of "{promised}".', '[quiet] You said "{promised}" as well.', 'After "{promised}", I need to see it first.'],
    rookie: ['It\'s just, you said "{promised}". And then it didn\'t happen.', '[quiet] OK. You sounded like that when you said "{promised}", too.', 'I don\'t want to be difficult. But "{promised}"?'],
    vet: ['"{Promised}." You remember saying that? I do.', 'I stopped trusting you after you said "{promised}".', '[sighs] Start by keeping your promise. You said "{promised}".'],
  }),
]

/** Something you learn about him before he goes. */
export const TURN_POOL: ContentVariant[] = [
  ...L('turn.friend', { turn: 'friend' }, 'It was {pal} who told me to call, by the way. Don\'t tell him it worked.', '{Pal} bet me you wouldn\'t pick up. He owes me lunch.', 'I tried it out on {pal} first. He said I was too polite.'),
  ...L('turn.letter', { turn: 'letter' }, 'Wearing a letter means I usually do the listening. Thanks for listening to me.', 'Don\'t mention it in the room. They think I have the answers.', 'The young guys talk to me about their problems. I didn\'t know who to talk to about mine.'),
  ...L('turn.long', { turn: 'long' }, '{Games} games here and I still get nervous dialling this number.', 'I\'ve played {games} games here and I still can\'t tell which window is yours from the parking lot.', 'After {games} games here I want to wear this sweater the rest of my career.'),
  ...L('turn.new', { turn: 'new' }, 'I still get lost on the way to the rink. I haven\'t told anybody that.', 'I might start calling you more often.', 'I haven\'t unpacked my kitchen yet. Maybe I will now.'),
]

/** The agent or the owner, when you have answered him. */
export const OTHER_END_POOL: ContentVariant[] = [
  ...L('end.agent.yes', { who: 'agent', yes: 'yes' }, 'That\'s good news. I\'ll tell him tonight.', 'Good. I like calls like this one. There aren\'t many.', 'He\'ll be happy. I\'ll wait for your call, then.'),
  ...L('end.agent.no', { who: 'agent', yes: 'no' }, 'He won\'t like that. I\'ll tell him anyway.', 'I\'ll pass it on. I might leave out the tone.', 'That\'s a shame. You know where I am if it changes.'),
  ...L('end.owner', { who: 'owner', yes: 'yes' }, 'Fine. I\'ll remember you said that.', 'All right. It\'s still your team for now.', 'Good. That\'s what I pay you for.'),
  ...L('end.owner.no', { who: 'owner', yes: 'no' }, 'That isn\'t what I wanted to hear. We\'ll see who\'s right.', 'Hm. I\'ll remember you said that.', 'I\'ll go along with you this time.'),
]

/* ═════════════ a promise with a name and a date on it ═════════════ */

/** You offered him less than he asked for. */
export const LESS_POOL: ContentVariant[] = [
  ...V('less.push', { less: 'push' }, {
    hot: ['That\'s half of what I asked for. Try again.', 'No. I said minutes. Real ones.', 'I\'m not interested in haggling. I need a better offer.'],
    joker: ['That\'s a lot less than I asked for. Can you do better?', 'That\'s an opening bid, right? Tell me that\'s an opening bid.', 'I\'ll pass for now.'],
    quiet: ['It\'s something. I asked for more, though. Is that all there is?', 'I\'d hoped for regular minutes. Can you go that far?', 'Thank you. It\'s less than I need. Is there room to move?'],
    rookie: ['Oh. I was kind of hoping for more ice in general. Is that too much?', 'That\'s cool. But, um, could it be more than that?', '{Agent} told me to ask one more time.'],
    vet: ['I asked for a regular role. That\'s not enough.', 'I know a consolation prize when I hear one. Anything better?', 'I\'d take that at nineteen. What else have you got?'],
  }),
  ...V('less.take', { less: 'take' }, {
    hot: ['Fine. I\'ll make you regret not giving me more.', 'OK. I\'ll take whatever time I get and throw some hits.', 'All right. I\'ll hold you to that date.'],
    joker: ['Sold. No refunds.', '[laughs] I\'ll take it. My expectations were on the floor anyway.', 'Deal. I\'m writing it on my hand.'],
    quiet: ['That\'s fair. I\'ll take it. Thank you.', 'OK, I can work with that.', 'Good. I\'ll do my part.'],
    rookie: ['Yes! Yes. That\'s great. Thank you.', 'Really? OK. I won\'t waste it.', '[laughs] I\'ll keep it to myself. Thanks.'],
    vet: ['Good. Now I\'ve got a date.', 'All right. I\'ll shake on that.', 'Good. I\'ve worked with less.'],
  }),
  ...V('less.refuse', { less: 'refuse' }, {
    hot: ['Then keep it. I don\'t want your charity.', '[hangs] Forget I asked.', '[snaps] No. If that\'s it, then nothing.'],
    joker: ['Then no, thanks. I don\'t want to owe you for that.', 'I\'ll pass. That\'s not much of an offer.', '[quiet] No. Keep it for somebody who needs less.'],
    quiet: ['Then I\'d rather not have a promise at all.', '[quiet] No. Thank you. I\'ll earn it another way.', 'I\'ll leave it, then.'],
    rookie: ['Then maybe let\'s not. I don\'t want it to be weird.', 'I think I\'ll just work, then. OK?', '[quiet] No, that\'s OK. Forget it.'],
    vet: ['Forget it. That\'s not enough for me.', '[sighs] No. Let\'s not insult each other.', 'I\'ll go without. I\'ve gone without before.'],
  }),
]
export const DEAL_BEATS: Record<string, ContentVariant[]> = {
  more: L('d.more', {}, 'More ice, every night, by {d21}. Hold me to it.', 'You\'ll be playing more by {d21}. That\'s the date.', 'You\'ll get more ice by {d21}. If you don\'t, call me on it.'),
  later: L('d.later', {}, 'More ice by {d35}. I need time to move people around.', 'Give me until {d35}. Your minutes will be up by then.', '{D35}. I won\'t say sooner and miss it.'),
  beside: L('d.beside', {}, 'Five games next to {partner}, before {d35}.', 'You\'ll get five games with {partner} by {d35}.', 'I\'ll put you with {partner} for five games. You have until {d35} to make it yours.'),
  net: L('d.net', {}, 'You start one of the next three. By {dNet} at the latest.', 'One of the next three games is yours. {DNet}, or sooner.', 'You\'re in net by {dNet}. I\'ll tell the coach.'),
  dressed: L('d.dressed', {}, 'You\'ll dress most nights between now and {d35}.', 'You\'ll dress most nights until {d35}. The coach decides how much you play.', 'You\'ll dress most nights through {d35}.'),
  up: L('d.up', {}, 'All right. More ice, by {d35}. You drive a hard bargain.', 'OK. Real minutes. Give me until {d35}.', 'I promise you\'ll play more by {d35}.'),
  thats: L('d.thats', {}, 'That\'s all I can promise.', 'It\'s that or nothing. I don\'t want to lie to you.', 'No. That\'s the one I\'m sure of.'),
}

/** You gave your word and then would not put a day on it. */
export const BACKED_OFF_POOL: ContentVariant[] = [
  ...V('off', {}, {
    hot: ['[snaps] Then it\'s nothing. Don\'t say it if it\'s nothing.', 'You still won\'t give me a date? I\'ve heard this before.', '[hangs] Call me when you have a date.'],
    joker: ['Without a date I can\'t count on it.', 'Good. I\'ll stop worrying about the timing.', '[sighs] I had a pen ready and everything.'],
    quiet: ['[quiet] Then I\'d rather you hadn\'t said it.', 'I see. Without a day it\'s only talk.', 'All right. I won\'t count on it, then.'],
    rookie: ['Oh. So it\'s more of a maybe.', '[quiet] OK. I got a bit excited there. Sorry.', 'Right. I won\'t tell anybody, then.'],
    vet: ['[sighs] I\'ve heard that one from three GMs.', 'I know you can\'t promise me a date.', 'Then let\'s both forget you said it.'],
  }),
]

export const ALIVE_POOLS: Record<string, ContentVariant[]> = { HELLO_POOL, MATTER_POOL, TALK_ONLY_POOL, REACT_POOL, DOUBT_POOL, TURN_POOL, OTHER_END_POOL, LESS_POOL, BACKED_OFF_POOL, ...DEAL_BEATS }
