/**
 * You ring one of your own men (docs/PHONE.md, "You call a player"): how he is, his ice, his body, who he likes playing with,
 * the room, his next deal, and things you ask of him. Facts come from the career (`ManAsk`); here are the words and what an
 * answer does. How much he says goes by how much he trusts you (`open`).
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import type { Story, StoryOption } from './stories'
import { dayGap, type PhoneFacts, type PhoneState } from './types'

/** What the career knows about one man, for a call you make. */
export interface ManAsk {
  f: PhoneFacts
  /** Which calls make sense with him today. */
  topics: ManTopic[]
}
export type ManTopic = 'mcMood' | 'mcRole' | 'mcBody' | 'mcMates' | 'mcRoom' | 'mcDeal' | 'mcWork' | 'mcMentor' | 'mcJob' | 'mcLead' | 'mcNight'

/** Days before he has anything new to say about the same thing. */
export const MAN_AGAIN = 21
const P = (id: string, ...text: string[]): ContentVariant[] => text.map((t, i) => ({ id: `mc.${id}.${i}`, text: t }))
const W = (id: string, conditions: Record<string, string | boolean>, ...text: string[]): ContentVariant[] => text.map((t, i) => ({ id: `mc.${id}.${i}`, text: t, conditions }))
const id = (f: PhoneFacts): string => String(f.playerId ?? '')

const AGAIN = P('again',
  'Nothing new since we talked. I\'d tell you.', 'Same as last time you asked.', 'We went over that already. Nothing\'s changed.', 'You asked me that not long ago. Same answer.')
/** The first group of lines whose conditions hold: what matters most stands first in each list, so a man with a grievance never says he is fine. */
export function firstOf(pool: ContentVariant[], f: PhoneFacts): ContentVariant[] {
  const hit = pool.find((v) => Object.entries(v.conditions ?? {}).every(([k, x]) => f[k] === x))
  const group = hit?.id.replace(/\.\d+$/, '')
  return pool.filter((v) => v.id.replace(/\.\d+$/, '') === group)
}
const orAgain = (pool: ContentVariant[]) => (f: PhoneFacts): ContentVariant[] => (f.again ? AGAIN : firstOf(pool, f))
const fresh = (o: StoryOption): StoryOption => ({ ...o, when: (f) => !f.again && (o.when?.(f) ?? true) })

/* ── how are you ── */
const MOOD_ME = P('mood.me', 'Nothing special, I just wanted to call. How are you?', 'Just checking in. How are things?', 'How are you, really?', 'Got a minute? I wanted to hear how you are.')
const MOOD_RE: ContentVariant[] = [
  ...W('mood.wary', { open: 'wary', sore: true }, 'I\'m fine.', 'I\'m good. Was there anything else?', 'All good. I\'ve got to get going.', 'It\'s okay. Nothing I want to get into on the phone.'),
  ...W('mood.ice', { why: 'ice' }, 'I think I should play more than I do. That\'s what\'s bothering me.', 'My ice time. I come to the rink every day wondering where I\'ll be on the board.', 'I\'m not happy with where I am in the lineup. You asked, so there it is.'),
  ...W('mood.word', { why: 'word' }, 'You promised me something and it didn\'t happen. I haven\'t forgotten.', 'I\'m still thinking about what you promised me.', 'You gave me your word and then nothing came. That stays with a guy.'),
  ...W('mood.deal', { why: 'deal' }, 'The contract talks. I didn\'t like how they ended.', 'It\'s the contract. I thought we\'d get it done.', 'I still don\'t know why the talks stopped.'),
  ...W('mood.unheard', { why: 'unheard' }, 'I had something to tell you and I don\'t think it got through.', 'I don\'t feel like you hear me when something\'s wrong.', 'I wanted you to listen, and I don\'t think you did.'),
  ...W('mood.friend', { why: 'friend' }, 'I lost a good friend here when you moved him. It\'s been quiet since.', 'It\'s not the same without my buddy. I know it\'s business.', 'I still look over at his stall. He was a friend.'),
  ...W('mood.letter', { why: 'letter' }, 'The letter. I thought it would go another way.', 'The letter meant something to me. I\'m getting over it.', 'I\'d be lying if I said the letter didn\'t bother me.'),
  ...W('mood.media', { why: 'media' }, 'I read my name in the paper and nobody had said a word to me.', 'I don\'t like hearing about myself from reporters.', 'Guys were asking me about the paper. I had no idea what to say.'),
  ...W('mood.side', { why: 'side' }, 'You took his side and not mine. I haven\'t forgotten that.', 'When it was him or me, you backed him.', 'You never heard my side of it.'),
  ...W('mood.called', { why: 'called' }, 'What you said about me to the reporters. You could have told me first.', 'You talked about me in public. I didn\'t like that.', 'If I\'m not playing well, tell me. Don\'t tell the papers.'),
  ...W('mood.system', { why: 'system' }, 'The coach wants a kind of hockey that isn\'t mine.', 'I don\'t fit the way we play now. I\'m trying.', 'The system. I spend too much time doing things I\'m not good at.'),
  ...W('mood.line', { why: 'line' }, 'I had something going with my line and then we got split up.', 'I liked the line we had. It takes a while to find that again.', 'We had a good line. I don\'t know why it got broken up.'),
  ...W('mood.job', { why: 'job' }, 'I\'m playing a game that isn\'t mine. I do it, but I don\'t like it.', 'The role. I told you what I thought about it back then.', 'I do what I\'m asked. It isn\'t the way I play.'),
  ...W('mood.coach', { why: 'coach' }, 'I\'m still getting used to the new way of doing things behind the bench.', 'Me and the new coach aren\'t there yet.', 'I liked how we did it before. I\'m adjusting.'),
  ...W('mood.low', { mood: 'low' }, 'Not great, to be honest.', 'I\'ve been better. It\'s hard to say what it is.', 'I\'m not enjoying it much right now.'),
  ...W('mood.goodice', { why: 'gIce', mood: 'high' }, 'Good. I like where I\'m playing.', 'I\'m good. I got moved up and it feels right.', 'Can\'t complain, not with the ice I\'m getting.'),
  ...W('mood.goodword', { why: 'gWord', mood: 'high' }, 'Good. You did what you said you\'d do. I noticed.', 'I\'m happy. You kept your word to me.', 'Good. I know I can count on what you tell me.'),
  ...W('mood.gooddeal', { why: 'gDeal', mood: 'high' }, 'Good. The contract\'s done and I can just play.', 'I\'m happy. I wanted to stay and I\'m staying.', 'Good. It\'s nice not to think about the contract.'),
  ...W('mood.hot', { mood: 'mid', form: 'hot' }, 'Good. The puck\'s going in for me right now.', 'I feel good out there. It\'s been going well lately.', 'Better these last few games. The points are coming.'),
  ...W('mood.cold', { mood: 'mid', form: 'cold' }, 'I\'m okay. I\'d like to get a point one of these days.', 'All right, I guess. Nothing\'s going in for me.', 'I\'m healthy, I\'m working. The puck won\'t go in.'),
  ...W('mood.won', { run: 'won' }, 'Good. It\'s more fun when we win like this.', 'Good. Everybody\'s in a better mood when we\'re winning.', 'I\'m good. We\'re winning, so what can I say?'),
  ...W('mood.lost', { run: 'lost', mood: 'mid' }, 'I\'m sick of losing. Other than that I\'m fine.', 'I\'d be better if we won one.', 'Me, I\'m fine. The losing gets to you, though.'),
  ...W('mood.mid', { mood: 'mid', form: 'even' }, 'I\'m okay. Nothing to complain about.', 'Fine. Tired some days, but fine.', 'Can\'t complain. I go to work and I go home.'),
  ...W('mood.high', { mood: 'high' }, 'I\'m good. I like coming to the rink.', 'Really good. I\'m enjoying it here.', 'Great, thanks. No problems at all.'),
]
const MOOD_HEAR = P('mood.hear', 'Thanks for telling me. I\'ll keep it in mind.', 'I\'m glad you said it.', 'Okay. I hear you.')
const MOOD_FAIR = P('mood.fair', 'I understand. I still think it was right for the team.', 'I know. I\'d do it the same way again.', 'I get it. It was the right call for us.')
const MOOD_HEARD = P('mood.heard', 'Okay. Thanks for asking.', 'Appreciate it.', 'It helps to say it.', 'Good. Thanks for listening.')
const MOOD_TOOK: ContentVariant[] = [
  ...W('mood.took', { pro: true }, 'Fair. I don\'t have to like it.', 'At least you\'re straight with me.', 'Okay. I can live with that.'),
  ...W('mood.sour', { pro: false }, 'If you say so.', 'Then why did you ask?', 'Right. Okay.'),
]

/* ── his ice ── */
const ROLE_ME = P('role.me', 'How do you feel about your ice time?', 'Are you happy with where you play?', 'Tell me about your role. Is it working for you?')
const ROLE_RE: ContentVariant[] = [
  ...W('role.warymore', { want: 'more', open: 'wary' }, 'You know where I play. You can see it too.', 'I play when I\'m told to play.', 'Ask the coach.'),
  ...W('role.more', { want: 'more' }, 'I\'m on the {place} and I think I can help more than that.', 'I want more. I don\'t think the {place} is where I belong.', 'I\'d like a chance higher up. The {place} isn\'t it for me.'),
  ...W('role.out', { want: 'out' }, 'I want to play. It\'s hard to help anybody from the press box.', 'I\'m not playing. That\'s how I feel about it.', 'I\'d take any spot right now. I just want to get in.'),
  ...W('role.ok', { want: 'ok' }, 'I\'m on the {place}. That\'s about right for me.', 'I\'m fine with it. I know what I have to do on the {place}.', 'No problem there. I like the {place}.'),
  ...W('role.up', { want: 'up' }, 'I\'m on the {place}. That\'s more than I expected, and I\'ll take it.', 'It\'s a big job. I won\'t say no to the {place}.', 'I like it. I know there are guys here who\'d want that spot.'),
  ...W('role.net', { want: 'net' }, 'I\'m the starter. I couldn\'t ask for more.', 'I like playing a lot. Keep putting me in.', 'I\'m good. I get into a rhythm when I play every night.'),
  ...W('role.backup', { want: 'backup' }, 'I\'d like a few more starts. It\'s hard to stay sharp from the bench.', 'I know my job. I wouldn\'t mind another start here and there.', 'I work every day. I\'d like to play a bit more, that\'s all.'),
  ...W('role.farm', { want: 'farm' }, 'I want to come up. I think I can play there.', 'It\'s good ice down here. But I didn\'t come this far to stay in the minors.', 'I know it takes time. What do I need to do to get the call?'),
]
const ROLE_TRY = P('role.try', 'I\'ll ask the coach to move you up.', 'Let me talk to the coach about a bigger job for you.', 'I think you\'re right. I\'ll ask for you.')
const ROLE_EARN = P('role.earn', 'Keep playing like you can and it comes.', 'Show it on the ice first.', 'It\'s there for you if you go and take it.')
const ROLE_TRY_RE = P('role.tryre', 'Thank you. I won\'t let you down.', 'That\'s all I want, a chance.', 'Good. I\'ll be ready.')
const ROLE_EARN_RE: ContentVariant[] = [
  ...W('role.earned', { determined: true }, 'Okay. Watch me.', 'Then I will.', 'Fine. I\'ll make it hard for him to leave me there.'),
  ...W('role.earnflat', { determined: false }, 'I\'ve heard that before.', 'Sure.', 'Okay. I\'ll keep going.'),
]

/* ── is he hurt ── */
const BODY_ME = P('body.me', 'How\'s the body holding up?', 'Are you hurting anywhere?', 'Be honest with me. How do you feel physically?')
const BODY_RE: ContentVariant[] = [
  ...W('body.tired', { body: 'worn', admits: true }, 'I\'m tired. My legs aren\'t there in the third.', 'I\'m worn down. I wouldn\'t say no to a night off.', 'I\'ve got nothing left at the end of games right now.'),
  ...W('body.hides', { body: 'worn', admits: false }, 'I can play.', 'Don\'t take me out. I can play.', 'I\'m ready to go. Leave me in.'),
  ...W('body.back', { body: 'back' }, 'I feel healthy. My timing isn\'t back yet, that\'s all.', 'The injury\'s gone. The hands need a few more games.', 'No pain. I\'m still half a step late.'),
  ...W('body.fine', { body: 'fine' }, 'I feel good. No problems.', 'Healthy. Nothing to report.', 'The legs are good. Everybody has a bruise somewhere, but I\'m fine.'),
]
const BODY_REST = P('body.rest', 'Take the next game off.', 'Sit the next one out and get your legs back.', 'I want you to rest the next game.')
const BODY_GO = P('body.go', 'Can you give me a few more games?', 'I need you in there. Hang on.', 'Try to get through it.')
const BODY_REST_RE: ContentVariant[] = [
  ...W('body.restok', { admits: true }, 'Thanks. I need it.', 'Okay. I\'ll be better for it.', 'One night. That\'ll help.'),
  ...W('body.restno', { admits: false }, 'I said I can play. But okay, it\'s your call.', 'I don\'t want to. Fine.', 'You\'re the boss. I\'d rather play.'),
]
const BODY_GO_RE = P('body.gore', 'I\'ll manage.', 'Yeah. I can do that.', 'Okay. I\'ll get my rest where I can.')

/* ── who he likes playing with ── */
const MATES_ME = P('mates.me', 'Who do you like playing with?', 'If you made the lines, who would you play with?', 'Who are you best with out there?')
const MATES_RE: ContentVariant[] = [
  ...W('mates.wary', { open: 'wary' }, 'I play with who I\'m told to.', 'Doesn\'t matter to me.', 'That\'s the coach\'s job, not mine.'),
  ...W('mates.both', { tie: 'both' }, '{Mate}. We\'re friends, and I always know where he is out there.', '{Mate}. We get along, and it shows when we play together.', 'Put me with {mate}. We talk all the time and we find each other.'),
  ...W('mates.used', { tie: 'used' }, '{Mate}. We\'ve played together a lot and I know where he goes.', 'I\'m used to {mate}. We don\'t have to look for each other.', '{Mate}. It took a while, but we read each other now.'),
  ...W('mates.friend', { tie: 'friend' }, '{Mate}. He\'s my best friend here, and we hardly play together.', 'I\'d like to play with {mate}. We\'re close, and I think it would work.', '{Mate}, if it was up to me. We\'re good friends.'),
  ...W('mates.none', { tie: 'none' }, 'Nobody in particular.', 'I haven\'t played with one guy long enough to say.', 'I get along with everybody. There isn\'t one guy.'),
  ...W('mates.not', { tie: 'not' }, 'Anybody except {foe}. We don\'t get along.', 'Just not {foe}. We don\'t talk.', 'I\'d be happier away from {foe}. You probably know that.'),
]
const MATES_ASK = P('mates.ask', 'I\'ll ask the coach to put you with {mate}.', 'Let me ask the coach about you and {mate}.', 'I\'ll see if the coach will play you with {mate}.')
const MATES_ASK_RE = P('mates.askre', 'That would be great.', 'I\'d like that.', 'Good. He\'ll be happy too.')
const APART_ASK = P('mates.apart', 'I\'ll ask the coach to keep you two apart.', 'I\'ll make sure the coach knows.', 'I\'ll ask for you two on different lines.')
const APART_RE = P('mates.apartre', 'Thanks. It\'s better for everybody.', 'Good. That helps.', 'I appreciate that.')
const NOTED = P('noted', 'Good to know. Thanks.', 'Thanks for telling me.', 'Okay. That helps me.')
const NOTED_RE = P('noted.re', 'Any time.', 'Sure.', 'No problem.')

/* ── the room ── */
const ROOM_ME = P('room.me', 'What\'s it like in the room right now?', 'What should I know about the room?', 'How are the guys?')
const ROOM_RE: ContentVariant[] = [
  ...W('room.wary', { open: 'wary' }, 'What\'s said in there stays in there.', 'You should ask somebody else.', 'It\'s fine. It\'s a hockey room.'),
  ...W('room.feud', { room: 'feud' }, '{A} and {b} don\'t speak. Everybody sees it.', 'There\'s something between {a} and {b}. People walk around it.', '{A} and {b} are a problem. Nobody wants to sit between them.'),
  ...W('room.ownfeud', { room: 'mine' }, 'You know about me and {b}. I think he started it. He\'d tell you something else.', 'It\'s good, except for {b} and me. I don\'t have much nice to say about him.', 'Me and {b} still aren\'t talking. I\'m not the one who has to say sorry.'),
  ...W('room.pal', { room: 'pal' }, 'Go easy on {a}. He\'s having a hard time. He\'s a friend, so I notice.', '{A} isn\'t himself. He won\'t come to you, so I\'m telling you.', 'Talk to {a} if you can. He\'s a good friend of mine and he\'s down.'),
  ...W('room.sore', { room: 'sore' }, '{A} isn\'t happy. He doesn\'t hide it.', 'I\'d keep an eye on {a}. He\'s down, and it spreads a little.', '{A} isn\'t happy right now. Somebody should talk to him.'),
  ...W('room.voice', { room: 'voice' }, 'People listen to {a}. If he\'s in a good mood, the room is.', 'If you want something done in there, talk to {a}. The guys follow him.', '{A} runs it, really. When he says something, it\'s quiet.'),
  ...W('room.pals', { room: 'pals' }, '{A} and {b} are always together. You get one, you get the other.', '{A} and {b} are good friends. I think it helps both of them.', 'You\'ll never see {a} without {b}.'),
  ...W('room.good', { room: 'good' }, 'It\'s a good room. People stay after practice.', 'Really good. The older guys look after the young ones.', 'Everybody gets along. I\'ve been in worse rooms.'),
  ...W('room.ok', { room: 'ok' }, 'It\'s okay. A few groups, like everywhere.', 'It\'s fine. Not the closest group I\'ve been in, but fine.', 'Normal. Nobody\'s fighting.'),
  ...W('room.bad', { room: 'bad' }, 'It\'s quiet in there. Too quiet.', 'Not good. Guys shower and go home.', 'People are down. You can hear it when nobody turns the music on.'),
]

/* ── his next deal ── */
const DEAL_ME = P('deal.me', 'Do you see yourself staying here? What matters to you in the next deal?', 'I\'m not talking numbers today. What do you want from your next contract?', 'Your deal is coming up one of these days. What\'s important to you?')
const STAY: ContentVariant[] = [
  ...W('deal.wary', { open: 'wary' }, 'Talk to my agent.', 'That\'s for my agent. I just play.', 'I don\'t want to do this on the phone. Call my agent.'),
  ...W('deal.yes', { stay: 'yes' }, 'I want to stay. {Want}', 'I like it here and I\'d like to stay. {Want}', 'Staying is my first choice. {Want}'),
  ...W('deal.maybe', { stay: 'maybe' }, 'I haven\'t decided. {Want}', 'I\'ll listen to you first. {Want}', 'Could be here, could be somewhere else. {Want}'),
  ...W('deal.no', { stay: 'no' }, 'If it was today, I\'d look around. {Want}', 'Right now I don\'t see it. {Want}', 'I\'m not sure this is the place for me any more. {Want}'),
]

/* ── things you ask of him ── */
const WORK_ME = P('work.me', 'There\'s something I\'d like you to work on.', 'I want you to put extra time into one part of your game.', 'Can we talk about what you work on in practice?')
const WORK_RE: ContentVariant[] = [
  ...W('work.now', { busy: true }, 'Sure. I\'m working on my {now} now. Is it something else?', 'Okay. Right now it\'s my {now}. What do you want instead?', 'I\'ve been doing extra on my {now}. Should I change?'),
  ...W('work.open', { busy: false, known: false }, 'Sure. What is it?', 'Okay. Tell me.', 'I\'m listening.'),
  ...W('work.weak', { busy: false, known: true }, 'Okay. I\'d have said my {weak}, but tell me.', 'Sure. If you ask me, it\'s my {weak}.', 'I\'m listening. I know my {weak} needs work.'),
]
const WORK: Array<[string, string, string]> = [['offense', 'offensive game', 'WORK_O'], ['defense', 'defensive game', 'WORK_D'], ['skating', 'skating', 'WORK_S'], ['physical', 'strength', 'WORK_P']]
export const FOCUS_WORDS: Record<string, string> = Object.fromEntries(WORK.map(([k, w]) => [k, w]))
const WORK_YES: ContentVariant[] = [
  ...W('work.yes', { pro: true }, 'Good. I\'ll stay out after practice for it.', 'Okay. I\'ll get with the coaches tomorrow.', 'I like that. I\'ll start this week.'),
  ...W('work.meh', { pro: false }, 'If you want. Okay.', 'Alright. I\'ll do it.', 'More practice. Fine.'),
]
const MENTOR_ME = P('mentor.me', 'I\'d like you to look after {kid}. Would you do that?', 'Would you take {kid} under your wing?', '{Kid} could use somebody like you. Will you help him?')
const MENTOR_RE: ContentVariant[] = [
  ...W('mentor.yes', { took: true }, 'Sure. Somebody did it for me. I\'ll take him along.', 'Yeah, I\'ll look after {kid}. He can sit with me on the road.', 'I\'d like that. {Kid} asks good questions.'),
  ...W('mentor.no', { took: false }, 'I\'d rather not. I\'ve got enough to do with my own game.', 'I\'m not the right guy for that. Ask somebody else.', 'No, sorry. I\'m no teacher.'),
]
const JOB_ME = P('job.me', 'I\'d like you to play a different way.', 'Would you take on another job for us?', 'I want to talk about how you play. I need something else from you.')
const JOB_RE = P('job.re', 'What do you have in mind?', 'Okay. What do you want me to be?', 'Tell me what you need.')
const JOB_OK: ContentVariant[] = [
  ...W('job.pleased', { took: 'pleased' }, 'Really? I\'d love that.', 'I\'ve been waiting for you to ask me that.', 'Yes. That\'s the way I want to play.'),
  ...W('job.accepts', { took: 'accepts' }, 'Okay. I can do that.', 'If that\'s what we need, I\'ll do it.', 'Sure. I\'ll talk to the coach about it.'),
  ...W('job.talk', { took: 'talk' }, 'I\'m not sure about that. I want to talk about it properly.', 'That\'s not my game. We need to talk about it first.', 'I don\'t love it. Give me a chance to explain.'),
  ...W('job.refuses', { took: 'refuses' }, 'No. That\'s not me.', 'I won\'t do that. I\'m sorry.', 'No. I didn\'t get here playing like that.'),
]
const LEAD_ME = P('lead.me', '{Low} is down. Would you talk to him?', 'Can you have a word with {low}? He\'ll listen to you.', 'I\'m worried about {low}. Could you take him for a coffee?')
const LEAD_RE: ContentVariant[] = [
  ...W('lead.pal', { took: 'pal' }, 'Of course. He\'s a friend. I\'ll go over tonight.', 'I was going to anyway. We\'re close.', 'Yes. He talks to me.'),
  ...W('lead.yes', { took: 'yes' }, 'I\'ll take him to lunch.', 'Leave it to me. I\'ll sit next to him on the plane.', 'Sure. I\'ve noticed it too.'),
  ...W('lead.no', { took: 'no' }, 'Not me. {Low} and I don\'t get along.', 'You\'d better ask somebody else. We don\'t talk.', 'He won\'t want to hear it from me.'),
  ...W('lead.done', { took: 'done' }, 'He\'s had that talk already this month. Give him time.', 'One of the guys sat down with him not long ago. I\'d leave it for now.', 'Somebody did, a while back. Let it sit.'),
]
const NIGHT_ME = P('night.me', 'You were on the ice for a lot against us last game. That can\'t happen again.', 'I watched your last game again. That wasn\'t good enough.', 'Minus {minus} last game. I expect more from you.')
const NIGHT_RE: ContentVariant[] = [
  ...W('night.up', { determined: true }, 'I know. I\'ve been thinking about it since. It won\'t happen again.', 'You\'re right. I was awful. I\'ll be better next game.', 'I watched it too. I\'ll fix it.'),
  ...W('night.down', { determined: false }, 'It was one game.', 'The whole team was bad. But okay.', 'I know what I did. You didn\'t have to call.'),
]

const base = { medium: 'call' as const, weight: 'work' as const, lapse: 3, every: 0, everyMan: 1 }
const morale = (d: number) => (f: PhoneFacts) => [{ k: 'morale' as const, playerId: id(f), d }]

export const MAN_STORIES: Story[] = [
  { id: 'mcMood', ...base, mine: { label: 'Ask how he is', say: MOOD_ME, wait: 0 }, steps: { start: { say: [{ pool: orAgain(MOOD_RE) }], options: [
    fresh({ id: 'hear', tone: 'warm', say: MOOD_HEAR, reply: MOOD_HEARD, when: (f) => !!f.sore && f.open !== 'wary', fx: (f) => [{ k: 'ease', playerId: id(f), kind: String(f.kind ?? '') }] }),
    fresh({ id: 'fair', tone: 'straight', say: MOOD_FAIR, reply: MOOD_TOOK, when: (f) => !!f.sore && !!f.yours && f.open !== 'wary', fx: (f) => (f.pro ? [{ k: 'morale', playerId: id(f), d: 1 }] : [{ k: 'morale', playerId: id(f), d: -1 }]) }),
  ] } } },
  { id: 'mcRole', ...base, mine: { label: 'Ask about his ice time', say: ROLE_ME, wait: 0 }, steps: { start: { say: [{ pool: orAgain(ROLE_RE) }], options: [
    fresh({ id: 'try', tone: 'warm', say: ROLE_TRY, reply: ROLE_TRY_RE, when: (f) => typeof f.higher === 'number', fx: (f) => [{ k: 'askLine', playerId: id(f), line: Number(f.higher) }, { k: 'morale', playerId: id(f), d: 1 }] }),
    fresh({ id: 'earn', tone: 'push', say: ROLE_EARN, reply: ROLE_EARN_RE, when: (f) => ['more', 'out', 'backup', 'farm'].includes(String(f.want)), fx: (f) => (f.determined ? [{ k: 'form', playerId: id(f), d: 0.4 }] : [{ k: 'morale', playerId: id(f), d: -1 }]) }),
  ] } } },
  { id: 'mcBody', ...base, mine: { label: 'Ask how his body feels', say: BODY_ME, wait: 0 }, steps: { start: { say: [{ pool: orAgain(BODY_RE) }], options: [
    fresh({ id: 'rest', tone: 'warm', say: BODY_REST, reply: BODY_REST_RE, when: (f) => f.body === 'worn' && !!f.playing, fx: (f) => [{ k: 'sit', playerId: id(f) }] }),
    fresh({ id: 'go', tone: 'push', say: BODY_GO, reply: BODY_GO_RE, when: (f) => f.body === 'worn' && !!f.admits }),
  ] } } },
  { id: 'mcMates', ...base, mine: { label: 'Ask who he likes to play with', say: MATES_ME, wait: 0 }, steps: { start: { say: [{ pool: orAgain(MATES_RE) }], options: [
    fresh({ id: 'pair', tone: 'warm', say: MATES_ASK, reply: MATES_ASK_RE, when: (f) => !!f.mateId && !f.beside && f.open !== 'wary', fx: (f) => [{ k: 'askPair', playerId: id(f), mateId: String(f.mateId), apart: false }] }),
    fresh({ id: 'apart', tone: 'straight', say: APART_ASK, reply: APART_RE, when: (f) => f.tie === 'not' && f.open !== 'wary', fx: (f) => [{ k: 'askPair', playerId: id(f), mateId: String(f.foeId), apart: true }] }),
    fresh({ id: 'noted', tone: 'straight', say: NOTED, reply: NOTED_RE, when: (f) => f.open !== 'wary' && ((!!f.mateId && !f.beside) || f.tie === 'not') }),
  ] } } },
  { id: 'mcRoom', ...base, mine: { label: 'Ask him about the room', say: ROOM_ME, wait: 0 }, steps: { start: { say: [{ pool: orAgain(ROOM_RE) }], options: [] } } },
  { id: 'mcDeal', ...base, mine: { label: 'Ask what he wants in his next deal', say: DEAL_ME, wait: 0 }, steps: { start: { say: [{ pool: orAgain(STAY) }], options: [] } } },
  { id: 'mcWork', ...base, mine: { label: 'Ask him to work on something', say: WORK_ME, wait: 0 }, steps: { start: { say: [{ pool: WORK_RE }], options: WORK.map(([k, words, key]) => ({
    id: k, tone: 'straight' as const, say: P(key, `Your ${words}.`, `I want you on your ${words}.`, `Put the time into your ${words}.`), reply: WORK_YES, when: (f: PhoneFacts) => f.focus !== k, fx: (f: PhoneFacts) => [{ k: 'focus' as const, playerId: id(f), focus: k as 'offense' }],
  })) } } },
  { id: 'mcMentor', ...base, everyMan: 30, mine: { label: 'Ask him to look after a kid', say: MENTOR_ME, wait: 0, fx: (f) => (f.took ? [{ k: 'mentor', playerId: id(f), kidId: String(f.kidId) }] : []) }, steps: { start: { say: [{ pool: MENTOR_RE }], options: [] } } },
  { id: 'mcJob', ...base, everyMan: 14, mine: { label: 'Ask him to change how he plays', say: JOB_ME, wait: 0 }, steps: { start: { say: [{ pool: JOB_RE }], options: ['a', 'b', 'c'].map((x) => ({
    id: x, tone: 'straight' as const, say: P(`job.${x}`, `I need you as {role_${x}}.`, `Play like {role_${x}} for us.`, `I see you as {role_${x}}.`), reply: JOB_OK, when: (f: PhoneFacts) => !!f[`role_${x}`], fx: (f: PhoneFacts) => [{ k: 'job' as const, playerId: id(f), role: String(f[`id_${x}`]) }],
  })) } } },
  { id: 'mcLead', ...base, everyMan: 10, mine: { label: 'Ask him to talk to a team-mate', say: LEAD_ME, wait: 0, fx: (f) => (f.took === 'pal' || f.took === 'yes' ? [{ k: 'word', playerId: String(f.lowId), d: f.took === 'pal' ? 3 : 2 }] : []) }, steps: { start: { say: [{ pool: LEAD_RE }], options: [] } } },
  { id: 'mcNight', ...base, everyMan: 14, mine: { label: 'Tell him his last game was not good enough', say: NIGHT_ME, wait: 0, fx: (f) => (f.determined ? [{ k: 'form', playerId: id(f), d: 0.6 }] : morale(-2)(f)) }, steps: { start: { say: [{ pool: NIGHT_RE }], options: [] } } },
]
export const MAN_STORY_IDS: ReadonlySet<string> = new Set(MAN_STORIES.map((s) => s.id))
/** The calls whose answer is worth a note on his page. */
export const MAN_TOLD: ReadonlySet<string> = new Set(['mcMood', 'mcRole', 'mcBody', 'mcMates', 'mcRoom', 'mcDeal'])
/** "I need you as ..." */
export const ROLE_SAID: Record<string, string> = {
  sniper: 'a sniper', playmaker: 'a playmaker', twoWayForward: 'a two-way forward', powerForward: 'a power forward', grinder: 'a grinder', enforcer: 'an enforcer',
  offensiveDefenseman: 'an offensive defenceman', puckMover: 'a puck-moving defenceman', twoWayDefenseman: 'a two-way defenceman', shutdownDefenseman: 'a shutdown defenceman',
}
/** What he says about the next deal, by what counts most with him (negotiation.ts, valuesInOrder). */
export const WANT_WORDS: Record<string, string[]> = {
  money: ['I want to be paid what I\'m worth.', 'The money has to be right.', 'I want a fair number, first of all.'],
  term: ['I want years. I don\'t want to do this again next summer.', 'A long deal matters most to me.', 'I\'d like to sign once and not think about it for a while.'],
  role: ['I want to know what my role is going to be.', 'It depends on how you see me here. I want to play.', 'My role comes first. I don\'t want to sit.'],
  winning: ['I want to win. Show me we can.', 'I want to be on a team that wins.', 'Winning. I\'d take less to win.'],
  home: ['I like living here, and I don\'t want to be moved around.', 'I\'m settled here. That counts for a lot.', 'I don\'t want to pack my things again.'],
  back: ['I\'d like to play close to where I grew up one day.', 'I think about going home. I won\'t lie about that.', 'If a club near home calls, I\'ll listen.'],
  people: ['The guys in the room matter most to me.', 'I want to keep playing with the people I play with now.', 'It comes down to who I\'m doing it with.'],
  prove: ['A short deal. I think I\'ll be worth more in a year.', 'I\'d rather bet on myself than sign long now.', 'Give me a year to show what I can do, and then we talk.'],
}

/** The facts for one call: the names the wording of that call uses. */
export function factsFor(a: ManAsk, topic: ManTopic, st: PhoneState, threadId: string, today: string): PhoneFacts {
  const f: PhoneFacts = { ...a.f }
  const on = st.lastOf[`${topic}|${threadId}`]
  f.again = on !== undefined && dayGap(on, today) < MAN_AGAIN
  if (topic === 'mcLead') f.took = f.leadTook!
  if (topic === 'mcMentor') f.took = f.mentorTook!
  if (topic === 'mcDeal') f.want = f.want1!
  return f
}
