/**
 * The authored scenes that are a phone call (docs/PHONE.md). The scene keeps its answers
 * and its consequences (decisionEvents.ts, clubScenes.ts); here is what the caller says
 * when he rings instead of standing in the office, what you may ask him, and your answers
 * as speech where the scene only names the act. A scene that is not in this table happens
 * in your office: it is told, or a reporter asks it, or it is the night of the game.
 * Slots are the scene's own.
 */
import { stableSeed } from '@engine/story/prose'
import type { CallRead } from './playerCall'

type Ask = keyof CallRead['asks']
export interface SceneCall {
  /** His opening, in his own words. */
  say: string
  /** Other ways to open the same talk, for a scene that comes back in a season. */
  more?: readonly string[]
  /** What you can ask him. The agent and the owner answer nothing about the room or the ice. */
  asks: readonly Ask[]
  /** What his "what happened" is about. */
  about?: 'ice' | 'mood' | 'out' | 'deal'
  /** Option id → your words, for the answers the scene names as an act. */
  you?: Record<string, string>
}

/** How he opens it: the same man always the same way, another man perhaps not. */
export const openerOf = (id: string, who: string): string => {
  const c = SCENE_CALLS[id]!
  const all = [c.say, ...(c.more ?? [])]
  return all[stableSeed(`open|${id}|${who}`) % all.length]!
}

export const SCENE_CALLS: Record<string, SceneCall> = {
  'ev.room.healthy-scratch-vet': { say: `It's {last}. {gp} games in this league, and tonight I'm in a suit. Just tell me straight. Am I done here, or am I in your plans?`, asks: ['coach', 'form', 'want'], about: 'ice' },
  'ev.room.captain-defends-teammate': {
    say: `Have you got five minutes? The room's fine. But the guys see how the young ones are getting treated, and they're waiting to see if anyone says anything. So I'm saying something.`, asks: ['room', 'want'],
    you: { 'back-him': `You're right, and I'll say so in public.`, private: `Between us, you're right. I'm not going to say it out loud.`, overstep: `You wear a letter. That doesn't make you management.` },
  },
  'ev.medical.play-through-it': { say: `I talked to the physio. He won't say no and he won't say yes, so now it's your call. It's manageable. I want to play.`, asks: ['form', 'want'], you: { play: `Then play. We need the points.`, sit: `You're sitting. It's a long season.` } },
  'ev.contract.young-star-early-extension': {
    say: `I've got something unusual for you. {name} would sign now, a year early, for less than he'll be worth if he keeps this up. He likes it there. That discount has an expiry date, and it's June.`, asks: ['number'],
    you: { 'sign-now': `I'll take that. Let's start today.`, wait: `Let him finish the season. We'll talk when we know what he is.`, lowball: `I like a discount. I'd want a much bigger one.` },
  },
  'ev.goalie.pulled-again': { say: `Third time this month you've pulled me. I can wear that. But I need to know if you're pulling the goalie or pulling me.`, asks: ['form', 'coach', 'want'], about: 'ice' },
  'ev.injury.play-through-it': {
    say: `The physio says I sit until it heals. That report is a guess. I've played through worse and you know it. I'm playing.`, asks: ['want'],
    you: { 'let-him': `All right. Play. We need the points.`, 'sit-him': `No. The season is longer than one game. You sit, and you're back in when it's healed.`, defer: `That's up to the medical staff. I'm not going over their heads.` },
  },
  'ev.owner.streak-ultimatum': {
    say: `Six straight. I'm not telling you how to do your job. But I want to hear that somebody is accountable, and I want to hear it today. And what is going on with {name}?`, asks: [],
    you: { coach: `The coach hears it from me today, and so does everybody else.`, shake: `The lineup changes. You'll see it next game.` },
  },
  'ev.deadline.rental-honesty': { say: `The deadline is days away and my deal is up. Am I finishing the year here?`, asks: ['number', 'room', 'want'], about: 'deal' },
  'ev.minors.buried-veteran': { say: `I'm {age}. I've played {gp} games and I'm riding a bus. I'm not asking you to call me up. Just release me. Let me go be useful somewhere. I'm not doing this for another year.`, asks: ['want'], you: { recall: `I don't want to release you. I want you up here. Pack a bag.`, release: `You've earned that. I'll let you go, and thank you.` } },
  'ev.owner.sell-the-fans-a-story': {
    say: `Attendance is down and renewals open in three weeks. I need something to announce. Not a plan. An announcement. What about {name}?`, asks: [],
    you: { 'make-a-move': `You'll have a trade to announce. Somebody the fans know.`, 'hold-the-line': `The plan doesn't change because of a renewal window.`, 'sell-the-kids': `Sell them the kids. They'll be in the lineup, I'll see to it.` },
  },
  'ev.prospect.rush-or-ripen': { say: `I've done what you asked down here. I'm {age}. Tell me what's left.`, asks: ['want'], you: { 'call-up': `Nothing's left. You're coming up, and you'll play in the top nine.`, ripen: `I want you down there a while longer. You'll play in every situation.` } },
  'ev.room.returning-face': { say: `I know my name was out there. I've played, and I've kept my mouth shut. I'd like to stay. I'd like to know you want that too.`, asks: ['number', 'form', 'want'], about: 'deal', you: { commit: `I want you here. Plain as that.`, 'honest-rebuild': `I'll be straight with you. We're going younger.` } },
  'ev.room.dismissed-leader-returns': { say: `I know how this went before. I'm telling you anyway, because somebody has to. The room isn't right.`, asks: ['room', 'want'], you: { 'listen-properly': `Go on. All of it. I've got time.`, 'polite-nothing': `Thanks for telling me. I'll keep it in mind.`, 'own-it': `I got it wrong last time. I should have listened to you.` } },
  'ev.contract.aging-vet-final-year': { say: `I'm {age} and it's the last year of my deal. Do I finish here, or do I start making other plans? I'm not asking for a number today. I'm asking whether there's a conversation to have.`, asks: ['form', 'want'], about: 'deal' },
  'ev.crease.backup-wants-a-job': { say: `I'm {age}. I've been a good soldier here. Somewhere out there is a team that needs a starter, and I'd like your blessing to go find it before I'm too old to be one.`, asks: ['why', 'mind', 'want'], about: 'out', you: { 'help-him': `You've earned that. I'll find you a place.` } },
  'ev.media.the-tanking-question': { say: `They asked you if we're trying to win and I read your answer on the bus. The guys want to know what it means. I told them I'd ask you instead of guessing.`, asks: ['room', 'want'], you: { 'admit-rebuild': `It's a rebuild. This year isn't about the standings, and you should know that.`, deflect: `It's a process. I'm not going to say more than that.` } },
  'ev.room.trade-request': { say: `I want a trade. I'm {age}, I'm not getting what I need here, and I'd rather you heard it from me than read it.`, asks: ['why', 'mind', 'want'], about: 'out', you: { block: `I hear you. I'll see what's out there.` } },
  'ev.room.role-truth': { say: `I've lost {toi} minutes a night from last season. I can count. I just want somebody to say it. Am I a fourth-liner now, or is this a slump you're riding out?`, asks: ['coach', 'form', 'want'], about: 'ice' },
  'ev.owner.big-name-ticket-drive': {
    say: `Renewals go out this spring and we're {rank} in the {table}. People renew for {name} and one other name they've heard of. Get me the other name before the deadline.`, asks: [],
    you: { 'promise-name': `You'll have your name before the deadline.`, 'sell-the-star': `Build it around {last} and the kids. That's your drive.` },
  },
  'ev.family.closer-to-home': { say: `This isn't about money. {name}'s wife and kids are a long way from {nation} and the winter has been hard on them. He's started talking about finishing closer to home. He won't ask for a trade. I'm asking whether you'd hear one.`, asks: [] },
  'ev.room.star-wants-linemate': { say: `I'm hearing {mate} might be moved. I've got {pts} points and most of them came with him on my line. I'm not telling you how to do your job. I'm telling you who I play with. Keep him.`, asks: ['form', 'room', 'want'], about: 'mood' },
  'ev.crease.backup-wants-starts': { say: `I've had {sgp} games and I think I've done my part. I'm not asking for the net. I'm asking for more than one start every couple of weeks.`, asks: ['why', 'coach', 'want'], about: 'ice', you: { 'take-the-net': `Forget every couple of weeks. The net is yours.` } },
  'ev.room.kid-wants-to-play-down': { say: `I'm not complaining about being here. I've dressed for {sgp} games and watched the rest. I'd just rather play twenty minutes down there than practise up here.`, asks: ['coach', 'want'], about: 'ice', you: { 'send-down': `Then go down and play. That's the right way to think about it.` } },
  'ev.contract.contract-year-ask': { say: `{last} is in the last year of his deal at {capHit}. He's {age}, and he wants to know before the deadline whether you want him back. If there's a number, he'll listen. If there isn't, he'd like to know where he's playing in March.`, asks: ['number'], you: { 'open-talks': `There's a number. Let's start.`, list: `I'll hear offers on him. You should know that.` } },
  'ev.room.captain-deadline-question': { say: `The deadline is days away and the room reads the same rumours you do. I don't need names. I need to know if we're adding, standing pat or selling, so I know what to tell them.`, asks: ['room', 'want'] },
  'ev.injury.wants-to-travel': { say: `Take me on the next trip. I can rehab in a hotel gym. I can't watch another one from my couch.`, asks: ['room', 'want'], you: { travel: `You're on the plane. Bring your program with you.` } },
  'ev.discipline.penalties': { say: `I hear the coach wants to sit me because of the penalties. {pim} minutes, I know. If I'm sitting, I want to hear it from you, not find it on the lineup board.`, asks: ['coach', 'form', 'want'], about: 'ice', you: { sit: `You're hearing it from me. You sit one.`, talk: `You're not sitting. This is your one warning. Stay out of the box.` } },
  'ev.contract.ntc-waive-offer': { say: `{last} is {age}, you're {rank} in the {table}, and he has a no-trade clause. He'd waive it for the right contender. He's not demanding anything. He'd like one more real run.`, asks: [], you: { list: `Send me the list. I'll put him out there.` } },
  'ev.room.vet-mentor': { say: `One thing. Put me with the youngest guy on the road, and I'll have him at my house for dinner on Sundays. Somebody did it for me. I'd like to do it for somebody.`, asks: ['room'], you: { yes: `Done. He's yours. Look after him.` } },
  'ev.owner.extend-the-face': { say: `I don't call about contracts. I'm calling about {name}'s. He's on every poster we print. I don't want to read about him in July. Tell me he's getting done.`, asks: [], you: { 'open-talks': `I'm calling his camp today.` } },
  'ev.room.slumping-scorer': { say: `I've been through my own clips. I know what it looks like. Tell me what you need from me, and whether I'm keeping my spot.`, asks: ['form', 'coach', 'want'], about: 'ice' },
  'ev.contract.bridge-or-long-term': { say: `Which way are you leaning on {last}? He's {age} and he's up in the summer. A long deal now and you buy his best years cheap. A bridge and you pay full price later.`, asks: ['number'], you: { 'long-term': `Long term. I'll bet on him.` } },
  'ev.callback.burned-agent-returns': { say: `I want to read you something you said {when}. "{said}" He hasn't forgotten it. His contract is up, so I'm calling to find out whether that's still where you stand.`, asks: ['number'], you: { list: `I'll hear offers before the deadline. That's where I stand.` } },
  'ev.callback.asked-for-you': { say: `I got your assistant {when}. No offence to him. I wanted to hear it from the guy who makes the decisions. Where do I stand?`, asks: ['coach', 'form', 'want'], about: 'ice' },
  'ev.callback.owner-wants-the-name': { say: `You promised me a name {when}. The deadline came and went, and the renewal numbers are on my desk. Tell me what happened.`, asks: [] },
  'ev.callback.truth-teller-earns-it': { say: `You told me {when}, "{said}" I took it and I did what you asked. My contract is up. I'd like one more year doing it.`, asks: ['number', 'form', 'want'], about: 'deal' },
  'ev.crease.starter-wants-to-play': { say: `The goalie coach wants to give me a night off. I've started {sgp} games and I'm fine. I don't need a night off. Starters play.`, asks: ['form', 'want'] },
  'ev.milestone.thousandth-game': { say: `This is a bit embarrassing. My thousandth is coming up. Could my parents be on the ice for it? They drove me to every one of the first hundred.`, asks: ['form'] },
  'ev.room.captain-out-long': { say: `I'll be out for weeks. Do I keep the C while I'm hurt, or do you want somebody wearing it on the ice? I'll be fine either way. I'd rather know.`, asks: ['room', 'want'] },
  'ev.minors.europe-offer': { say: `I've got a club in Europe for {last}. Top six, more than he makes on the farm, and a real chance to be the man somewhere. He'd need his release. He'd rather leave with your blessing than without it.`, asks: [], you: { release: `He has it. Tell him thank you from me.` } },
  'ev.room.rookie-dinner': { say: `The veterans took {name} to the rookie dinner and left him with the whole bill. He won't say a word about it, so I will. He's {age} and he's played {gp} games.`, asks: [], you: { word: `I'll have a word with the veterans about the size of it.`, cover: `Tell him the club has half of it. And keep it between us.` } },
  'ev.draft.first-pick-call': { say: `Thank you. I mean it. What do you want from me? Tell me what the year looks like and I'll go do it.`, asks: [] },
  'ev.draft.slid-to-us-call': { say: `Everyone had a reason. Nobody told me the reason. Do you know what it is?`, asks: [], you: { 'tell-him': `I do. I'll read you what the reports said.` } },
  'ev.arrival.role-and-wants': { say: `Just checked in at the hotel. I've been a fourth option and I've been the guy, and being the guy was easier. So which am I here? Say it plainly and I'll be fine with either.`, more: [
      `I've unpacked one bag. Before I open the other one: where do you see me? I've sat at the end of a bench and I've played the big minutes. I can do both if somebody tells me which.`,
      `Everybody here has been very nice to me and nobody has told me what my job is. So I'm asking you. What did you bring me in for?`,
      `I'm not calling about the apartment. That's fine. I want to know my job. Am I here to play, or am I here in case somebody gets hurt?`,
    ], asks: ['want'], you: { 'specific-job': `I've got a job for you. Kill penalties and play the hard minutes.` } },
}

/** Your words for passing it to your assistant. */
export const SAY_AGM = `My assistant GM will take this one with you.`
