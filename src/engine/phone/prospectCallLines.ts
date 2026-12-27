/** The words of a call to a drafted kid about where he plays next (prospectCall.ts). Every line is chosen by a fact it states. */
import type { ContentVariant } from '@engine/story/contentEngine'

const L = (id: string, conditions: Record<string, string>, ...lines: string[]): ContentVariant[] =>
  lines.map((text, n) => ({ id: `ps.${id}.${n + 1}`, conditions, text }))

/** He picks up. */
export const P_HELLO: ContentVariant[] = L('hello', {},
  'Hi. Sorry, I was at the rink. Is everything OK?',
  'Oh, hey. I didn\'t think it would be you.',
  'Hello? Yes, this is {first}. Hi.',
  'Hi. I saw the number and thought somebody was joking.',
  'Hey, thanks for calling. I\'m just in the car, my dad\'s driving.')

export const P_ASK: ContentVariant[] = [
  ...L('ask.weigh', { ask: 'weigh' }, 'What are you weighing?', 'Where\'s your head at for next season?', 'Tell me how you see it. What do you like?'),
  ...L('ask.worry', { ask: 'worry' }, 'What worries you about it?', 'Is there anything about {club} that bothers you?', 'What\'s the part you\'re not sure about?'),
  ...L('ask.deal', { ask: 'deal' }, 'Do you see yourself signing with us?', 'How do you feel about us?', 'What do you need from us?'),
]

export const P_SAY: ContentVariant[] = [
  ...L('say.leave', { say: 'leave' }, 'I only wanted to hear how you see it. It\'s your call.', 'You know what you\'re doing. Pick the one you want.', 'I won\'t push you. Go where you want to play.'),
  ...L('say.cannot', { say: 'cannot' }, 'I can\'t promise you that.', 'No. I won\'t say it if I\'m not sure of it.', 'I\'m not going to give you my word on that today.'),
  ...L('say.yours', { say: 'yours' }, 'All right. It\'s your decision, and I\'ll be watching.', 'Then go there and play well. I said my piece.', 'Fair enough. I wanted you to hear it from me.'),
]

/** `club` is where he leans, `other` his next choice. */
export const P_TOLD: ContentVariant[] = [
  ...L('weigh.level', { ask: 'weigh', state: 'level' },
    'It\'s {club} or {other}. {club} is the better league, so I\'m leaning that way.',
    'I want to play the best hockey I can get. That\'s {club} right now.',
    'Honestly, the league. {club} is a step up on {other}.'),
  ...L('weigh.ice', { ask: 'weigh', state: 'ice' },
    'Ice time. {club} have me as {ice}. With {other} I\'m {otherIce}.',
    'I want to play a lot. I\'d be {ice} for {club}.',
    '{club}, I think. They see me as {ice}, and I don\'t want to sit.'),
  ...L('weigh.school', { ask: 'weigh', state: 'school' },
    'School. {club} means a degree, and my parents care about that. So do I.',
    'I\'d like to study. {club} gives me both, and {other} doesn\'t.',
    'I like {club}. If hockey doesn\'t work out I still have something.'),
  ...L('weigh.home', { ask: 'weigh', state: 'home' },
    '{club} is closer to home. I know how that sounds.',
    'My family gets to see me play if I pick {club}. That\'s worth something.',
    'I don\'t love being far away. {club} is the easy one that way.'),
  ...L('weigh.settled', { ask: 'weigh', state: 'settled' },
    'I like it with {club}. I know the coach, I know the guys.',
    'I\'d go back to {club}. {other} would be starting over.',
    'I\'m happy where I am. I don\'t have a big reason to leave {club}.'),
  ...L('weigh.outgrown', { ask: 'weigh', state: 'outgrown' },
    'I think I\'m done with {other}. I want something harder, and {club} is my favourite.',
    'I\'ve been one of the best with {other}. It\'s time to go. {Club}, probably.',
    'Something new. {Club} is on top of the list today.'),
  ...L('weigh.taste', { ask: 'weigh', state: 'taste' },
    'It\'s close. {Club} or {other}, and I just like {club} a bit more.',
    'I can\'t give you a good reason. I like {club}. {Other} is second.',
    '{Club} today. Ask me tomorrow and it could be {other}.'),
  ...L('worry.ice', { ask: 'worry', state: 'ice' },
    'That I won\'t play. They have me as {ice}.',
    'I\'d start as {ice}. If I have a bad month I could be watching.',
    'The minutes. There are a lot of good players ahead of me with {club}.'),
  ...L('worry.home', { ask: 'worry', state: 'home' },
    'It\'s far. I\'d be a long way from home.',
    'My family couldn\'t just come and see me. I think about that.',
    'The distance. I haven\'t said that to anybody.'),
  ...L('worry.body', { ask: 'worry', state: 'body' },
    'I\'m still pretty light. Some of those guys are men already.',
    'My size. I get pushed off pucks, and it won\'t get easier.',
    'I\'ve been trying to put on weight all year. It\'s slow.'),
  ...L('worry.outgrown', { ask: 'worry', state: 'outgrown' },
    'That it\'s too easy. I was one of the best there already.',
    'I don\'t know how much I have left to learn with {club}.',
    'That I\'ll get bored, if I go back to the same thing.'),
  ...L('worry.none', { ask: 'worry', state: 'none' },
    'Not much. I just don\'t want to pick wrong.',
    'Nothing, really. I change my mind twice a day.',
    'Only that I have to decide.'),
  ...L('deal.ready', { ask: 'deal', state: 'ready' },
    'I want to sign with you. I\'d do it whenever you\'re ready.',
    'You drafted me. I\'d like to play for you, it\'s that simple.',
    'I\'m good with you guys. I just need to know you want me.'),
  ...L('deal.wantsPath', { ask: 'deal', state: 'wantsPath' },
    'I want to know there\'s a place for me. You have a lot of guys.',
    'I\'d sign. I just want to see how I\'d ever get on the ice for you.',
    'I look at your roster and I don\'t see the spot yet. That\'s the thing.'),
  ...L('deal.holdout', { ask: 'deal', state: 'holdout' },
    'My agent says we wait. He\'ll talk to you about that.',
    'I\'m not supposed to talk about money. We\'re in no hurry.',
    'I don\'t know. We think I should get more than the usual.'),
  ...L('deal.returning', { ask: 'deal', state: 'returning' },
    'I\'m not there yet. I want another year before I sign anything.',
    'Not now. Ask me when I\'ve finished what I started.',
    'I haven\'t decided. I don\'t want to turn pro too early.'),
  ...L('deal.signed', { ask: 'deal', state: 'signed' },
    'I signed, so I\'m yours. I want to come to camp and make it hard for you.',
    'We have a deal already. I just want to be ready when you call me.',
    'I\'m in. The next bit is on me.'),
]

export const P_WHYTHERE: ContentVariant[] = [
  ...L('why', { step: 'why' }, '{club}? Why there?', 'OK. I was thinking {lean}. What do you like about it?', 'Huh. Why {club}?', 'That\'s not the one I\'d have guessed. How come?'),
]

export const P_GO: ContentVariant[] = [
  ...L('go.stay', { stay: 'yes' }, 'I\'d go back to {club}.', 'Stay with {club} another year.', 'If you ask me, go back to {club}.'),
  ...L('go.new', { stay: 'no' }, 'I\'d go to {club}, in the {league}.', 'I like {club} for you. The {league}.', 'Take the {club} offer. {League}.'),
]

/** Your reason. `club` is the place you name, `lean` the one he likes. */
export const P_WHY: ContentVariant[] = [
  ...L('why.ice', { why: 'ice' },
    'You\'d play. {Ice} there, and {leanIce} with {lean}.',
    'Ice time. You\'d be {ice}. With {lean} you\'d be {leanIce}.',
    'I want you on the ice, and {club} would have you as {ice}.'),
  ...L('why.iceSame', { why: 'ice', same: 'yes' },
    'There are fewer good players ahead of you there. That matters over a long year.',
    'You\'d have less of a line in front of you than with {lean}.',
    'Look at who is ahead of you in both places. It\'s a shorter list with {club}.'),
  ...L('why.level', { why: 'level' },
    'It\'s better hockey than you\'d get with {lean}. You learn faster against better players.',
    'The league. You\'d be up against stronger players every night.',
    'You need to be tested. {club} play in a harder league than {lean}.'),
  ...L('why.school', { why: 'school' },
    'You get a degree out of it. Nobody can trade that away.',
    'School. You can study and play, and there\'s no rush from our side.',
    'It\'s four years if you want them, with classes. I like that for you.'),
  ...L('why.home', { why: 'home' },
    'You\'d be nearer to home. You said the distance bothers you, and that counts.',
    'Your family could see you play. Don\'t pretend that doesn\'t matter.',
    'It\'s closer to home. There\'s no shame in wanting that.'),
  ...L('why.settled', { why: 'settled' },
    'You know the coach and the room. No new start, only hockey.',
    'They know you. You can walk in on the first day and play.',
    'Another year where everybody knows you. That\'s worth more than people think.'),
  ...L('why.body', { why: 'body' },
    'Your body needs a year. Don\'t spend it getting knocked around by grown men.',
    'You\'re still light. Take the year and get stronger first.',
    'Give yourself a year in the gym before you play against men.'),
  ...L('why.gut', { why: 'gut' },
    'I don\'t have a big speech. It\'s where I see you.',
    'It\'s a feeling. I think it suits you.',
    'Because I\'ve thought about it, and that\'s my answer.'),
]

/** He would do it, for this. */
export const P_WANTS: ContentVariant[] = [
  ...L('wants.elc', { word: 'elc' },
    'If I do that, do I get a contract with you after the season?',
    'I could do that. But I\'d want to know you\'re signing me when it\'s over.',
    'Maybe. Would you sign me in the spring? That would make it easy.'),
  ...L('wants.visit', { word: 'visit' },
    'OK, but would anybody come and see me there? I don\'t want to disappear.',
    'I\'d go if I knew somebody from the club was coming to watch.',
    'Would you send someone? I\'d like to hear how I\'m doing from you guys.'),
  ...L('wants.camp', { word: 'camp' },
    'Can I come to your camp this summer first? I\'d like to meet the coaches.',
    'I\'d say yes if I could come to development camp and see how you do things.',
    'Is there a place for me at camp this summer? Then I\'d know where I stand.'),
]

export const P_GIVE: ContentVariant[] = [
  ...L('give.elc', { word: 'elc' },
    'You have my word: we sign you after the season, by June 1.',
    'Go there, and there\'s a contract for you by June 1.',
    'We\'ll sign you when your season is over. June 1 at the latest.'),
  ...L('give.visit', { word: 'visit' },
    'One of our scouts will come and see you play before New Year.',
    'I\'ll send somebody to watch you before New Year. That\'s a promise.',
    'You won\'t be forgotten. A scout of ours will be in the building before New Year.'),
  ...L('give.camp', { word: 'camp' },
    'Come to development camp this summer. There\'s a place for you.',
    'You\'re on the list for our camp this summer. I\'ll see to it.',
    'We\'ll have you at development camp in a few days.'),
]

/** Not on this case. `club` is your place, `lean` his. */
export const P_NO: ContentVariant[] = [
  ...L('no.level', { because: 'level' },
    'I hear you. But {lean} is better hockey, and that\'s what I want.',
    'I don\'t know. I\'d feel like I was ducking the harder league.',
    'I get it. I still think I learn more with {lean}.'),
  ...L('no.ice', { because: 'ice' },
    'But I\'d play more with {lean}. I\'d be {leanIce}.',
    'I want the minutes, and {lean} is where they are.',
    'With {lean} I\'m {leanIce}. I don\'t want to give that up.'),
  ...L('no.school', { because: 'school' },
    'I want to go to school. I\'ve wanted it for a long time.',
    'I\'d be giving up the degree. I don\'t want to do that.',
    'My mind\'s pretty made up about college. I\'m sorry.'),
  ...L('no.home', { because: 'home' },
    'It\'s far. {lean} is close to home, and that matters to me.',
    'I\'d be on my own out there. I\'m not sure I want that yet.',
    'I talked to my family about it. We like {lean} better.'),
  ...L('no.outgrown', { because: 'outgrown' },
    'I\'ve been there. I need something new, and {lean} is new.',
    'I don\'t think there\'s much left for me to learn there.',
    'I\'d be going back to the same thing. I want to try {lean}.'),
  ...L('no.taste', { because: 'taste' },
    'I don\'t know. I just like {lean} more.',
    'It\'s close, but {lean} feels right to me.',
    'You might be right. I still see myself with {lean}.'),
  ...L('no.settled', { because: 'settled' },
    'I like it with {lean}. I don\'t want to start over.',
    'I\'d have to leave my team for that. I don\'t think I want to.',
    'I know what I have with {lean}. I\'m happy there.'),
]

export const P_CLOSE: ContentVariant[] = [
  ...L('c.left', { close: 'left' }, 'OK. Thanks for asking me.', 'That\'s nice to hear. Thank you.', 'Thanks. Everybody else wants to tell me what to do.'),
  ...L('c.same', { close: 'same' }, 'Yeah? That\'s where I was leaning too. Good.', 'That\'s my pick as well. OK. That helps a lot.', 'Oh, good. I was worried you\'d say something else.'),
  ...L('c.yes', { close: 'yes' }, 'OK. That makes sense. I\'ll go there.', 'I hadn\'t looked at it like that. All right, {club}.', 'You know what, yes. I\'ll tell my parents tonight.', 'All right. You\'ve seen more of this than I have.'),
  ...L('c.gut', { close: 'yes', gut: 'yes' }, 'Ha. OK. At least you didn\'t give me a brochure. I\'ll go there.', 'That\'s it? Fine. I was looking for a sign anyway. {Club}.', 'You know, that\'s the first normal answer I\'ve had all week. OK.'),
  ...L('c.deal', { close: 'deal' }, 'Then I\'ll do it. {Club}.', 'OK. That\'s what I wanted to hear. I\'m going there.', 'Deal. I\'ll remember that you said it.', 'All right, I\'ll go there. Thank you.'),
  ...L('c.still', { close: 'still' }, 'That\'s really good of you. But it\'s still {lean} for me.', 'You don\'t have to do that. I\'m going with {lean}.', 'I appreciate it. I\'d be doing it for the wrong reason, though. {Lean}.'),
  ...L('c.cannot', { close: 'cannot' }, 'OK. Then I think I\'ll stick with {lean}.', 'At least you said so. I\'ll go with {lean}, then.', 'Fair. Then it\'s {lean} for me.'),
  ...L('c.yours', { close: 'yours' }, 'Thanks for calling, though. I mean it.', 'Thank you. It\'s good to know you\'re watching.', 'I will. Thanks for not being mad.'),
]

export const PROSPECT_CALL_POOLS: ContentVariant[][] = [P_HELLO, P_ASK, P_SAY, P_TOLD, P_WHYTHERE, P_WHY, P_WANTS, P_GIVE, P_NO, P_CLOSE]
