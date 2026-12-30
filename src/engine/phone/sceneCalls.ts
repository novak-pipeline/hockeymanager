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
  'ev.room.healthy-scratch-vet': { say: `I came into the season with {gp} games, and now I'm a scratch. Just tell me straight. Am I done here, or am I in your plans?`, asks: ['coach', 'form', 'want'], about: 'ice' },
  'ev.room.captain-defends-teammate': {
    say: `Have you got five minutes? The guys are down right now. Nobody wants to be the one to tell you, so I am.`, asks: ['room', 'want'],
    you: { 'back-him': `You're right, and I'll say so in public.`, private: `Between us, you're right.`, overstep: `You wear a letter. That doesn't make you management.` },
  },
  'ev.medical.play-through-it': { say: `I know I'm still listed as hurt. It's manageable. I want to play.`, asks: ['form', 'want'], you: { play: `Then play.`, sit: `You're sitting until it's healed.` } },
  'ev.contract.young-star-early-extension': {
    say: `I'm calling about an extension for {name}. He likes it there. Get it done this season and we'll come down on the price.`, asks: ['number'],
    you: { 'sign-now': `I'll take that. Tell me what you're looking for.`, wait: `Let him finish the season. We'll talk when we know what he is.`, lowball: `I like a discount. I'd want a much bigger one.` },
  },
  'ev.goalie.pulled-again': { say: `I know what my numbers look like. I just want to know if the net's still mine.`, asks: ['form', 'coach', 'want'], about: 'ice' },
  'ev.injury.play-through-it': {
    say: `The physio wants me out until it heals. I know my body. Let me play.`, asks: ['want'],
    you: { 'let-him': `All right. You can play.`, 'sit-him': `No. You sit until it's healed, and then you're back in.`, defer: `That's up to the medical staff. I'm not going over their heads.` },
  },
  'ev.owner.streak-ultimatum': {
    say: `I'm not telling you how to do your job. But we keep losing, and I want to know who's accountable for this. And what is going on with {name}?`, asks: [],
    you: { coach: `The coaching hasn't been good enough, and I'll say so.`, shake: `I'll tell the players nobody's spot is safe.` },
  },
  'ev.deadline.rental-honesty': { say: `The deadline's coming and my deal is up. Am I finishing the year here?`, asks: ['number', 'room', 'want'], about: 'deal' },
  'ev.minors.buried-veteran': { say: `I'm {age}. I came into the season with {gp} games, and I'm riding a bus. I'm not asking you to call me up. Just release me. Let me go play somewhere I can help.`, asks: ['want'], you: { recall: `I don't want to release you. I want you up here. Pack a bag.`, release: `You've earned that. I'll let you go, and thank you.` } },
  'ev.owner.sell-the-fans-a-story': {
    say: `We keep losing, and I need something I can tell the fans. Would you trade {name}?`, asks: [],
    you: { 'make-a-move': `I'll call around and see what I can get for him.`, 'hold-the-line': `No. The plan doesn't change because of a losing streak.`, 'sell-the-kids': `No. I want to see more of him, not less.` },
  },
  'ev.prospect.rush-or-ripen': { say: `I'm {age} and I'm still down here. What do I have to do to get up there?`, asks: ['want'], you: { 'call-up': `Nothing more. You're coming up, and you'll play.`, ripen: `Keep working down there. I'm not bringing you up yet.` } },
  'ev.room.returning-face': { say: `My deal's up after the season. I'd like to stay. Do you want me here?`, asks: ['number', 'form', 'want'], about: 'deal', you: { commit: `I want you here.`, 'honest-rebuild': `I'll be straight with you. I don't plan to bring you back.` } },
  'ev.room.dismissed-leader-returns': { say: `I know how it went last time. I still want you to hear this. The guys need somebody to talk to you.`, asks: ['room', 'want'], you: { 'listen-properly': `Go on. All of it. I've got time.`, 'polite-nothing': `Thanks for telling me. I'll keep it in mind.`, 'own-it': `I got it wrong last time. I should have listened to you.` } },
  'ev.contract.aging-vet-final-year': { say: `I'm {age} and it's the last year of my deal. Do I finish here, or do I start making other plans? I'm not asking for a number today. I'm asking whether there's a conversation to have.`, asks: ['form', 'want'], about: 'deal' },
  'ev.crease.backup-wants-a-job': { say: `I'm {age} and I'm tired of being a backup. I want to be a starter before I'm too old. Would you trade me to a team that would play me?`, asks: ['why', 'mind', 'want'], about: 'out', you: { 'help-him': `You've earned that. I'll look for a trade.` } },
  'ev.media.the-tanking-question': { say: `We keep losing, and the guys are asking me if we're trying to win this year. I don't know what to tell them.`, asks: ['room', 'want'], you: { 'admit-rebuild': `Not this year. We're building for later.`, deflect: `We'll see how it goes.` } },
  'ev.room.trade-request': { say: `I want a trade. I'm {age}, I'm not getting what I need here, and I'd rather you heard it from me than read it.`, asks: ['why', 'mind', 'want'], about: 'out', you: { block: `I hear you. I'll see what's out there.` } },
  'ev.room.role-truth': { say: `I've lost {toi} minutes a night from last season, and nobody has told me why. Is this my role now, or do I get those minutes back?`, asks: ['coach', 'form', 'want'], about: 'ice' },
  'ev.owner.big-name-ticket-drive': {
    say: `We're {rank} in the {table}. People come to see {name}. Get me somebody else they'd come to see.`, asks: [],
    you: { 'promise-name': `All right. I'll get you one.`, 'sell-the-star': `We've got {last}. Let's build around him.` },
  },
  'ev.family.closer-to-home': { say: `This isn't about money. {name} is a long way from {nation}, and he isn't happy. He won't ask for a trade himself. I'm asking if you'd look for one.`, asks: [] },
  'ev.room.star-wants-linemate': { say: `I heard {mate} might be traded. I like playing with him. Please keep him.`, asks: ['form', 'room', 'want'], about: 'mood' },
  'ev.crease.backup-wants-starts': { say: `I've had {sgp} games, and I think I've played well. I'm not asking for the net. I just want to play more.`, asks: ['why', 'coach', 'want'], about: 'ice', you: { 'take-the-net': `You're going to. The net is yours.` } },
  'ev.room.kid-wants-to-play-down': { say: `I'm not complaining about being here. I've dressed for {sgp} games, and now I'm a scratch. I'd just rather play in the minors than sit up here.`, asks: ['coach', 'want'], about: 'ice', you: { 'send-down': `Then go down and play. That's the right way to think about it.` } },
  'ev.contract.contract-year-ask': { say: `{last} is {age} and in the last year of his deal at {capHit}. Do you want him back? If you do, let's talk about a number. If you don't, tell us now.`, asks: ['number'], you: { 'open-talks': `I want him back. Tell me what he's looking for.`, list: `I'm going to listen to trade offers for him. You should know that.` } },
  'ev.room.captain-deadline-question': { say: `The deadline's close. I don't need names. Are we adding, are we selling, or are we staying as we are? The guys keep asking me.`, asks: ['room', 'want'] },
  'ev.injury.wants-to-travel': { say: `I'm going to be out for a while. Can I stay with the team on the road? I don't want to sit at home.`, asks: ['room', 'want'], you: { travel: `Yes. Come with us.` } },
  'ev.discipline.penalties': { say: `I hear the coach wants to sit me because of the penalties. I know, I've got {pim} minutes. If I'm sitting, I want to hear it from you.`, asks: ['coach', 'form', 'want'], about: 'ice', you: { sit: `You're hearing it from me. You're sitting one.`, talk: `I don't want you sitting. But you have to stay out of the box.` } },
  'ev.contract.ntc-waive-offer': { say: `{last} is {age}, and you're {rank} in the {table}. I know he has a no-trade clause. He'd think about waiving it for a team with a chance to win.`, asks: [], you: { list: `All right. I'll put him on the block and see who calls.` } },
  'ev.room.vet-mentor': { say: `I'd like to spend more time with the younger guys. Somebody did it for me when I was a kid. Is that OK with you?`, asks: ['room'], you: { yes: `Yes. Go ahead. They'll listen to you.` } },
  'ev.owner.extend-the-face': { say: `{name} is in the last year of his deal, and I don't want to lose him. Are you going to get it done?`, asks: [], you: { 'open-talks': `Yes. I want him signed too.` } },
  'ev.room.slumping-scorer': { say: `I know how I've been playing. Am I going to lose my spot?`, asks: ['form', 'coach', 'want'], about: 'ice' },
  'ev.contract.bridge-or-long-term': { say: `{last} is {age}, and his deal is up after the season. Do you want to sign him long-term, or do you want something shorter first?`, asks: ['number'], you: { 'long-term': `Long-term. Tell me what you're looking for.` } },
  'ev.callback.burned-agent-returns': { say: `{last}'s contract is up after the season. You said something {when}: "{said}" Do you still feel that way?`, asks: ['number'], you: { list: `I'm going to listen to trade offers for him.` } },
  'ev.callback.asked-for-you': { say: `I didn't want to go through your assistant this time. I want to hear it from you. Where do I stand?`, asks: ['coach', 'form', 'want'], about: 'ice' },
  'ev.callback.owner-wants-the-name': { say: `You promised me a bigger name {when}. Are you happy with what you've done about it?`, asks: [] },
  'ev.callback.truth-teller-earns-it': { say: `You told me {when}, "{said}" You were honest with me, and I appreciated it. My contract is up after the season, and I'd like to stay. Is there a chance?`, asks: ['number', 'form', 'want'], about: 'deal' },
  'ev.crease.starter-wants-to-play': { say: `The goalie coach wants to give me a night off. I've played {sgp} games, and I'm fine. I want to play.`, asks: ['form', 'want'] },
  'ev.milestone.thousandth-game': { say: `This is a bit embarrassing. My 1,000th game is coming up, and my family wants to be there. Would the club help with that?`, asks: ['form'] },
  'ev.room.captain-out-long': { say: `I'm going to be out for a while. Do I keep the C, or do you want somebody else to wear it while I'm hurt?`, asks: ['room', 'want'] },
  'ev.minors.europe-offer': { say: `{last} is {age}, and he's in the minors. He'd like to try Europe. If you don't need him, would you release him?`, asks: [], you: { release: `Yes. I'll release him. Tell him thanks from me.` } },
  'ev.room.rookie-dinner': { say: `The veterans took {name} out for the rookie dinner and left him the whole bill. He won't say anything about it, so I will.`, asks: [], you: { word: `I'll talk to the veterans.`, cover: `Tell him the club will pay half.` } },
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
