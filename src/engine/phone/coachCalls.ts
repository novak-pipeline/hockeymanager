/**
 * You ring your coach (docs/PHONE.md, "You call your coach"): another system, who has earned more ice, who is struggling,
 * what the club is missing, who he would call up. The facts are counted in career/coachTalk.ts; here are the words and what
 * each answer does. (Standing rules and "why" have their own files: coachRules.ts, coachWhy.ts.)
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import type { Story } from './stories'
import type { PhoneFacts } from './types'

export type CoachTopic = 'ccSystem' | 'ccEarn' | 'ccSlump' | 'ccNeed' | 'ccCallUp'
export interface CoachAskView { f: PhoneFacts; topics: CoachTopic[] }

const P = (id: string, ...text: string[]): ContentVariant[] => text.map((t, i) => ({ id: `cc.${id}.${i}`, text: t }))
const W = (id: string, conditions: Record<string, string | boolean>, ...text: string[]): ContentVariant[] => text.map((t, i) => ({ id: `cc.${id}.${i}`, text: t, conditions }))

/** The system as he would say it. */
export const SYSTEM_SAID: Record<string, string> = {
  lowEventTrap: 'the trap', aggressiveForecheck: 'a heavy forecheck', speedTransition: 'speed and quick counters', cyclePossession: 'the cycle game',
  structuredTwoWay: 'a structured two-way game', runAndGun: 'run and gun', defensiveShell: 'a tight defensive shell',
}

const SYS_ME = P('sys.me', 'Can we talk about the way we play?', 'I\'ve been thinking about our system.', 'Would you ever play a different system with this group?')
const SYS_RE: ContentVariant[] = [
  ...W('sys.good', { nowFit: 'good' }, 'We play {now}, and {nowSuit} of the {men} skaters are made for it. What did you have in mind?', 'It\'s {now} today. {NowSuit} of our {men} skaters play better in it. But tell me.', '{NowSuit} of the {men} are at their best in {now}. I\'m listening, though.'),
  ...W('sys.ok', { nowFit: 'ok' }, 'We play {now}. It suits some, and it doesn\'t suit others. What are you thinking?', 'It\'s {now} today. I wouldn\'t say this group was built for it. What would you play?', 'Right now it\'s {now}. I\'m open to talking about it.'),
  ...W('sys.poor', { nowFit: 'poor' }, 'We play {now}, and {nowNot} of the {men} skaters are worse in it. So yes, let\'s talk.', '{Now} costs {nowNot} of our {men} skaters something. I know that. What would you play?', 'I believe in {now}, but {nowNot} of the {men} don\'t fit it. Go ahead.'),
]
const LOOK = (x: string): ContentVariant[] => P(`sys.${x}`, `What about {sys_${x}}?`, `I was thinking of {sys_${x}}.`, `Could we play {sys_${x}}?`)
const SYS_READ: ContentVariant[] = [
  ...W('read.one', { read: 'better', many: false }, 'It fits us a little better than what we do now. {Man} would like it most.', 'A bit better for this roster, yes. {Man} more than anybody.', 'You may be right. {Man} is made for it, and it costs the others less.'),
  ...W('read.better', { read: 'better', many: true }, 'It fits this roster better than what we do now. {Suit} of the {men} would be better in it, {man} more than anybody.', 'You may be right. I count {suit} skaters who\'d play better that way. {Man} would love it.', 'It\'s a better fit for us. {Man} is made for it, and {suit} of the {men} would gain from it.'),
  ...W('read.flat', { read: 'same', mixed: false }, 'It\'s about even for us. I don\'t see much in it either way.', 'It wouldn\'t change much for this group.', 'We could play it. I don\'t think it makes us better or worse.'),
  ...W('read.same', { read: 'same', mixed: true }, 'It\'s about even. {Man} would be better in it. {Foe} would be worse.', 'I don\'t see much in it for us either way. Good for {man}, not so good for {foe}.', 'We\'d win some and lose some. {Man} fits it and {foe} doesn\'t.'),
  ...W('read.worse', { read: 'worse', fewer: true }, 'I\'d rather not. {NowSuit} of our {men} skaters are made for what we do now. {Suit} would be for that.', 'It takes something away from us. It suits {suit} of them, and what we play today suits {nowSuit}.', 'We\'d be giving something up. {NowSuit} fit our game now, and {suit} would fit that one.'),
  ...W('read.worst', { read: 'worse', fewer: false }, 'I\'d rather not. {Foe} would struggle in it, and it doesn\'t help enough of the others.', 'We don\'t have the players for it. {Foe} would look bad.', 'It takes something away from us. {Foe} would be worse, and I like what we have.'),
]
const SYS_TIME = P('sys.time', 'They can play it. We could start with the next game.', 'It\'s a day\'s work on the board. They\'ll pick it up.', 'If you want it, we can play it from the next game.')
const SYS_NOW = P('sys.now', 'Switch now.', 'Let\'s do it, from the next game.', 'I want us to play that from now on.')
const SYS_NOW_RE: ContentVariant[] = [
  ...W('now.ok', { read: 'better' }, 'Good. I\'ll show it to them at practice.', 'Done. I\'ll draw it up tonight.', 'All right. We start with the next game.'),
  ...W('now.same', { read: 'same' }, 'Okay. We\'ll play it.', 'Fine. I\'ll make it work.', 'All right. From the next game.'),
  ...W('now.bad', { read: 'worse' }, 'I don\'t agree. But I\'ll do it.', 'You\'re the boss. You heard what I think.', 'Okay. I\'ll do it your way.'),
]
const SYS_EASE = P('sys.ease', 'Bring it in slowly. Every other game at first.', 'Ease them into it.', 'Mix it in for a while, then switch for good.')
const SYS_EASE_RE = P('ease.re', 'Okay. Every other game for the next six, and then for good.', 'I can do that. Six games of both, then we stay with it.', 'We\'ll go back and forth for six games. After that it\'s our game.')
const SYS_TRY = P('sys.try', 'Try it for five games and tell me.', 'Give it five games. Then we talk.', 'Five games, and then you tell me what you saw.')
const SYS_TRY_RE = P('try.re', 'Five games. I\'ll write you after.', 'Fair. You\'ll hear from me after the fifth.', 'Okay, five games, and I\'ll give you the results as they are.')
const SYS_LEAVE = P('sys.leave', 'Leave it as it is.', 'Okay. We stay with what we have.', 'Forget it. Keep playing our way.')
const SYS_LEAVE_RE = P('leave.re', 'Okay.', 'Fine by me.', 'Good. Then nothing changes.')

const TRIED: ContentVariant[] = [
  ...W('tried', {}, 'That\'s five games of {sys}. {Record}. We scored {gf} and gave up {ga}.', 'Five games with {sys}: {record}. {Gf} goals for us, {ga} against.', 'You wanted to know about {sys}. {Record} in five, with {gf} goals for and {ga} against.'),
]
const TRIED_FIT: ContentVariant[] = [
  ...W('tried.better', { read: 'better' }, 'I\'d stay with it. It fits the players we have.', 'For me we keep it. It suits this group better than the old way.', 'Whatever the results say, it fits us better. I\'d keep it.'),
  ...W('tried.same', { read: 'same' }, 'Five games don\'t tell you a lot. I could live with either.', 'It\'s your call. The group can play both.', 'I don\'t see a big difference in what it asks of us.'),
  ...W('tried.worse', { read: 'worse' }, 'I\'d go back. We don\'t have the players for it.', 'I still think our old way fits better.', 'Five games is a short time, but I\'d go back.'),
]
const KEEP_ME = P('tried.keep', 'We keep it.', 'Stay with it.', 'I want to keep playing it.')
const BACK_ME = P('tried.back', 'Go back to the old way.', 'Let\'s go back.', 'Okay. Back to what we did before.')
const DONE = P('tried.re', 'Okay. I\'ll tell the team.', 'All right.', 'Good. That\'s clear.')

const EARN_ME = P('earn.me', 'Who should be playing more?', 'Is there anybody who has earned more ice?', 'Who would you move up right now?')
const EARN_RE: ContentVariant[] = [
  ...W('earn.none', { who: false }, 'Nobody jumps out. I like the order we have.', 'Not right now. The guys at the top are holding their spots.', 'I\'d leave it. Nobody lower down is pushing for it at the moment.'),
  ...W('earn.man', { who: true }, '{Man}. He has {pts} in his last {span}, and he plays on the {place}.', '{Man} has. {Pts} in {span} games from the {place}.', 'I look at {man}. He\'s on the {place} and he has {pts} in the last {span}.'),
]
const EARN_OVER = P('earn.over', 'He\'d take {other}\'s spot. {Other} has {theirs} in that time.', '{Other} would move down for him. He has {theirs} in the same games.', 'It would be instead of {other}, who has {theirs}.')
const EARN_YES = P('earn.yes', 'Move him up.', 'Give him the spot.', 'Do it. He\'s earned it.')
const EARN_NO = P('earn.no', 'Leave him where he is for now.', 'Not yet.', 'Let\'s wait a bit with that.')
const OKAY = P('okay', 'Okay.', 'All right.', 'Fine.')

const SLUMP_ME = P('slump.me', 'Who are you worried about?', 'Who\'s having a hard time right now?', 'Is anybody struggling?')
const SLUMP_RE: ContentVariant[] = [
  ...W('slump.none', { who: false }, 'Nobody I\'d single out.', 'No. Everybody\'s doing about what I expect.', 'Not really. I\'d tell you.'),
  ...W('slump.man', { who: true }, '{Man}. {Pts} in his last {span}, and he plays on the {place}.', '{Man} has {pts} in {span} games. That\'s not enough from the {place}.', 'It\'s {man}. {Pts} in the last {span}.'),
]
const SLUMP_WHY: ContentVariant[] = [
  ...W('why.tired', { why: 'tired' }, 'He\'s tired. You can see it late in games.', 'His legs are gone. He needs a night off.', 'I\'ve played him a lot, and he\'s worn down.'),
  ...W('why.back', { why: 'back' }, 'He\'s just back from an injury. The timing isn\'t there.', 'He missed time and he\'s still catching up.', 'It takes a few games after an injury.'),
  ...W('why.low', { why: 'low' }, 'He isn\'t happy, and it shows in his game.', 'Something\'s bothering him. You could ask him.', 'His head isn\'t in it. He\'d tell you more than me.'),
  ...W('why.system', { why: 'system' }, 'The way we play doesn\'t suit him. That\'s partly on me.', 'He\'d look better in another system.', 'We ask him for things that aren\'t his game.'),
  ...W('why.job', { why: 'job' }, 'We have him in a role that isn\'t his.', 'It isn\'t his kind of job, what he\'s doing on that line.', 'He\'s playing out of his role. That costs him.'),
  ...W('why.unknown', { why: 'unknown' }, 'I can\'t point at one thing. He\'s healthy and he works.', 'I don\'t have a reason for you. It happens to everybody.', 'He isn\'t hurt and he isn\'t tired. It just isn\'t going in.'),
]
const SIT_ME = P('slump.sit', 'Sit him for a game.', 'Give him a night off.', 'Take him out for one game.')
const TALK_ME = P('slump.talk', 'I\'ll talk to him.', 'Let me call him.', 'I\'ll give him a call.')
const PATIENT = P('slump.wait', 'Stay with him.', 'Give him time.', 'Keep playing him.')

const NEED_ME = P('need.me', 'What are we missing?', 'If you could add one player, what would he be?', 'What does this team need most?')
const NEED_RE: ContentVariant[] = [
  ...W('need.some', { has: true }, 'I\'d take {need}.', 'If you\'re asking, {need}.', 'I want {need}. That\'s where we\'re short.'),
  ...W('need.none', { has: false }, 'Nothing big. I can work with this group.', 'I wouldn\'t change much. The spots are covered.', 'There\'s no hole I\'d call you about.'),
]
const NEED_LOOK = P('need.look', 'I\'ll see what\'s out there.', 'Okay. I\'ll have a look around.', 'Let me see who\'s available.')
const NEED_NO = P('need.no', 'We go with what we have.', 'It won\'t happen soon. Work with this group.', 'I can\'t promise you anything there.')

const CALL_ME = P('call.me', 'Who would you call up?', 'Is there anybody on the farm you want?', 'If somebody goes down, who do you want from the farm?')
const CALL_RE: ContentVariant[] = [
  ...W('call.better', { rank: 'better' }, '{Man}. He\'s better than {other}, and {other} dresses for us.', '{Man}, today. I\'d play him ahead of {other}.', 'I\'d like {man} up here. {Other} would sit.'),
  ...W('call.close', { rank: 'close' }, '{Man}. He and {other} are about even for me.', '{Man} would be my first call. He\'d be fighting {other} for a spot.', 'If I need somebody, {man}. There isn\'t much between him and {other}.'),
  ...W('call.behind', { rank: 'behind' }, '{Man}, if somebody gets hurt. He wouldn\'t play ahead of {other} today.', '{Man} is next in line. Right now I\'d leave him down there to play.', 'Only if we need a body. Then {man}.'),
]
const CALL_YES = P('call.yes', 'I\'ll bring him up.', 'Okay. He\'s on his way.', 'I\'ll call him up today.')
const CALL_NO = P('call.no', 'He stays down for now.', 'Good to know. Not today.', 'Let him play down there.')

const base = { medium: 'call' as const, weight: 'work' as const, lapse: 3, every: 0 }
const man = (f: PhoneFacts): string => String(f.manId ?? '')

export const COACH_STORIES: Story[] = [
  { id: 'ccSystem', ...base, everyMan: 1, mine: { label: 'Talk about the system', say: SYS_ME, wait: 0 }, steps: {
    start: { say: [{ pool: SYS_RE }], options: [
      ...['a', 'b', 'c'].map((x) => ({ id: x, tone: 'straight' as const, say: LOOK(x), reply: [] as ContentVariant[], when: (f: PhoneFacts) => !!f[`sys_${x}`], fx: (f: PhoneFacts) => [{ k: 'sysLook' as const, system: String(f[`sysId_${x}`]) }], next: 'sys' })),
      { id: 'leave', tone: 'warm', say: SYS_LEAVE, reply: SYS_LEAVE_RE },
    ] },
    sys: { say: [{ pool: SYS_READ }, { pool: SYS_TIME }], options: [
      { id: 'now', tone: 'push', say: SYS_NOW, reply: SYS_NOW_RE, fx: (f) => [{ k: 'system', system: String(f.sysId), how: 'now', against: f.read === 'worse' }] },
      { id: 'ease', tone: 'warm', say: SYS_EASE, reply: SYS_EASE_RE, fx: (f) => [{ k: 'system', system: String(f.sysId), how: 'ease', against: f.read === 'worse' }] },
      { id: 'try', tone: 'straight', say: SYS_TRY, reply: SYS_TRY_RE, when: (f) => !!f.live, fx: (f) => [{ k: 'system', system: String(f.sysId), how: 'try', against: false }] },
      { id: 'leave', tone: 'warm', say: SYS_LEAVE, reply: SYS_LEAVE_RE },
    ] },
  } },
  { id: 'ccTried', medium: 'text', weight: 'answer', lapse: 6, every: 0, everyMan: 0, steps: { start: { say: [{ pool: TRIED }, { pool: TRIED_FIT }], options: [
    { id: 'keep', tone: 'warm', say: KEEP_ME, reply: DONE, fx: (f) => [{ k: 'system', system: String(f.sysId), how: 'now', against: false }] },
    { id: 'back', tone: 'straight', say: BACK_ME, reply: DONE, fx: (f) => [{ k: 'system', system: String(f.oldId), how: 'now', against: false }] },
  ] } } },
  { id: 'ccEarn', ...base, everyMan: 4, mine: { label: 'Who has earned more ice?', say: EARN_ME, wait: 0 }, steps: { start: { say: [{ pool: EARN_RE }, { pool: (f) => (f.who ? EARN_OVER : []) }], options: [
    { id: 'up', tone: 'warm', say: EARN_YES, reply: [], when: (f) => !!f.who, fx: (f) => [{ k: 'coachRule', playerId: man(f), line: Number(f.line) }] },
    { id: 'no', tone: 'straight', say: EARN_NO, reply: OKAY, when: (f) => !!f.who },
  ] } } },
  { id: 'ccSlump', ...base, everyMan: 4, mine: { label: 'Who is struggling?', say: SLUMP_ME, wait: 0 }, steps: { start: { say: [{ pool: SLUMP_RE }, { pool: (f) => (f.who ? SLUMP_WHY : []) }], options: [
    { id: 'sit', tone: 'push', say: SIT_ME, reply: OKAY, when: (f) => !!f.who, fx: (f) => [{ k: 'sit', playerId: man(f) }] },
    { id: 'talk', tone: 'warm', say: TALK_ME, reply: OKAY, when: (f) => !!f.who, link: (f) => ({ label: `Call ${String(f.man)}`, screen: 'phone', threadId: `player:${man(f)}` }) },
    { id: 'wait', tone: 'straight', say: PATIENT, reply: OKAY, when: (f) => !!f.who },
  ] } } },
  { id: 'ccNeed', ...base, everyMan: 7, mine: { label: 'What are we missing?', say: NEED_ME, wait: 0 }, steps: { start: { say: [{ pool: NEED_RE }], options: [
    { id: 'look', tone: 'warm', say: NEED_LOOK, reply: OKAY, when: (f) => !!f.has, link: () => ({ label: 'Open the trade desk', screen: 'trades' }) },
    { id: 'no', tone: 'straight', say: NEED_NO, reply: OKAY, when: (f) => !!f.has },
  ] } } },
  { id: 'ccCallUp', ...base, everyMan: 4, mine: { label: 'Who would you call up?', say: CALL_ME, wait: 0 }, steps: { start: { say: [{ pool: CALL_RE }], options: [
    { id: 'up', tone: 'warm', say: CALL_YES, reply: OKAY, fx: (f) => [{ k: 'callUp', playerId: man(f) }] },
    { id: 'no', tone: 'straight', say: CALL_NO, reply: OKAY },
  ] } } },
]
const REMIND: ContentVariant[] = P('remind', 'You asked me to bring up {about} today.', 'It\'s the day you gave me for {about}.', 'You wanted a reminder about {about}. This is it.')
export const REMIND_STORY: Story = { id: 'remind', medium: 'text', weight: 'work', lapse: 5, every: 0, everyMan: 0, steps: { start: { say: [{ pool: REMIND }], options: [
  { id: 'now', tone: 'warm', say: P('remind.now', 'Thanks. I\'ll do it now.', 'Good, I had forgotten. I\'m on it.', 'Thanks. Let me do it right away.'), reply: OKAY, link: (f) => ({ label: `Open the thread with ${String(f.about)}`, screen: 'phone', threadId: String(f.aboutId) }) },
  { id: 'later', tone: 'straight', say: P('remind.later', 'Ask me again in a week.', 'Not today. Next week.', 'Give me another week.'), reply: OKAY, fx: (f) => [{ k: 'remind', threadId: String(f.aboutId), days: 7 }] },
] } } }
export const COACH_STORY_IDS: ReadonlySet<string> = new Set(COACH_STORIES.map((s) => s.id))
