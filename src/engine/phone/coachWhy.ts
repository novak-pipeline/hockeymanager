/**
 * "Why?" to the coach about his lines (docs/PHONE.md, "Your coach"). The reason is picked in league/lineupWhy.ts from the
 * sums he decided with; here are only the words for it. {last} is the man in the spot, {other} the one he was measured against.
 */
import type { ContentVariant } from '@engine/story/contentEngine'

const V = (id: string, conditions: Record<string, string | boolean>, ...text: string[]): ContentVariant[] => text.map((t, i) => ({ id: `cw.${id}.${i}`, text: t, conditions }))

export const WHY: ContentVariant[] = [
  ...V('rating', { why: 'rating' }, '{Last} is a better player than {other}.', 'I have {last} ahead of {other}. He\'s the better man.', 'Between {last} and {other} I take {last}. He does more for us.', '{Other} is good, but {last} is better.', '{Last} is ahead of {other} for me. That\'s all it is.', 'I need {last} out there more than I need {other}.'),
  ...V('lean.kid', { why: 'lean', lean: 'kid' }, '{Last} is {age}. I want to give the young ones ice, and {other} had to make room.', 'He\'s {age} and he has to play. That\'s how I do it.', 'I lean to the kid when I can. {Last} is {age}.'),
  ...V('lean.off', { why: 'lean', lean: 'offence' }, 'I coach offence first, and {last} gives me more of it than {other}.', '{Last} makes more happen with the puck than {other} does.', 'I went with the hands. {Last} over {other}.'),
  ...V('lean.def', { why: 'lean', lean: 'defence' }, '{Last} is safer in our own end than {other}. That comes first for me.', 'I trust {last} more without the puck.', 'I look at defending first, and there {last} is ahead of {other}.'),
  ...V('eye', { why: 'eye' }, 'On paper it\'s {other}. I like what I see from {last} better.', 'You could make a case for {other}. My eye says {last}.', 'That\'s a feeling. I see more in {last} than most people do.'),
  ...V('form.hot', { why: 'form', how: 'hot' }, '{Last} is playing well right now, so he gets the spot over {other}.', '{Last} has earned it the last couple of weeks.', 'He\'s hot. I ride that while it lasts, and {other} waits.'),
  ...V('form.cold', { why: 'form', how: 'cold' }, '{Other} is struggling, so {last} goes ahead of him.', '{Other} hasn\'t had it lately. {Last} gets his turn.', 'I can\'t keep {other} there the way he\'s playing now.'),
  ...V('mood.low', { why: 'mood', how: 'low' }, '{Other} isn\'t in a good place right now. You can see it in practice.', '{Other} is unhappy and it shows in his game, so I went with {last}.', 'Something is bothering {other}. I have {last} ahead of him for now.'),
  ...V('mood.high', { why: 'mood', how: 'high' }, '{Last} comes to the rink with a smile and works. That got him past {other}.', '{Last} is in a good place and he plays like it.', 'It was the mood he\'s in. {Last} wants it right now.'),
  ...V('tired', { why: 'tired' }, '{Other} is tired. {Last} has fresh legs.', '{Other} has played a lot and I can see it. So {last}.', 'I\'m saving {other} a little. He\'s worn down.'),
  ...V('rust', { why: 'rust' }, '{Other} just came back. I\'m easing him in.', '{Other} hasn\'t got his timing back yet after the layoff.', 'I don\'t want to throw {other} in the deep end after he\'s been out.'),
  ...V('status.up', { why: 'status', how: 'up' }, 'You have {last} down as one of your main men, so I play him like one.', 'That\'s your word on {last}. You told us what he is for this team.', 'Without what you said about {last}\'s role it would have been {other}.'),
  ...V('status.down', { why: 'status', how: 'down' }, 'You marked {other} as a man we can do without, so he moves down.', 'You told us {other} isn\'t in the plans. I went by that.', 'On ability {other} is close. But you have him down as surplus.'),
  ...V('fit', { why: 'fit' }, 'We play {system}, and {last} fits that better than {other}.', '{Last} suits {system}. {Other} not so much.', 'It\'s how we play. {Last} is made for {system} more than {other} is.', 'I picked for {system}. That\'s {last} before {other}.', 'With the way we want to play, I\'d sooner have {last} there than {other}.'),
  ...V('chem', { why: 'chem' }, 'It\'s about who goes together. {Last} suits that line better than {other} did.', 'I swapped {last} and {other} because the lines work better that way.', '{Last} and {other} traded places. Both lines make more sense to me now.'),
  ...V('finisher', { why: 'finisher' }, 'One of those lines had nobody who could finish. {Last} and {other} trading places fixes that.', 'I want a shooter on each of the top three lines. That\'s why {last} and {other} traded places.', 'With {last} and {other} the other way round, one line had no scorer.'),
  ...V('checker', { why: 'checker' }, 'The fourth line is there to check, so {last} and {other} traded places.', 'I wanted a grinder on the fourth line. That moved {last} and {other}.', 'It\'s about the job on the fourth line. {Last} and {other} fit better this way.'),
  ...V('skill', { why: 'skill' }, 'I get more out of {last} there than out of {other}.', '{Last} for {other}. The better man gets more ice.', 'I want {last} out there more often than {other}.'),
  ...V('unit', { why: 'unit' }, '{Last} is the best I have left for that job.', 'He\'s good at it. {Other} is next in line.', 'For that unit I have {last} ahead of {other}.'),
  ...V('only', { why: 'only' }, 'He\'s what I have for that spot.', 'There\'s nobody else to put there right now.', 'I had no other healthy man for it.'),
  ...V('since', { why: 'since' }, 'That changed after I set the lines. I moved people around with who was healthy.', 'He moved in later, when I had to shuffle things.', 'That isn\'t how I drew it. We had to move people since then.'),
  ...V('yours', { why: 'yours' }, 'That\'s your board. I didn\'t put him there.', 'You drew that one yourself.', 'That was you, not me.'),
  ...V('hurt', { why: 'hurt' }, '{Last} is hurt.', '{Last} can\'t go. He\'s hurt.', 'I\'d have him in if he was healthy.'),
  ...V('rest', { why: 'rest' }, 'You told me to rest {last}.', '{Last} is resting. You asked for that.', 'He has the night off. That came from you.'),
  ...V('rule', { why: 'rule' }, 'That\'s your rule: {rule}.', 'You told me so. "{Rule}."', 'It\'s on your list: {rule}.'),
  ...V('hold', { why: 'hold' }, 'We settled that at the staff meeting.', 'That\'s from the staff meeting. I said I\'d give it some games.', 'You decided that at the meeting, so he keeps it for now.'),
  ...V('feud', { why: 'feud' }, 'You wanted {last} and {other} apart, so they are.', '{Last} and {other} stay apart. That was your call.', 'I can\'t have {last} and {other} on one line after what happened.'),
  ...V('same', { why: 'same' }, 'I had no reason to move anybody.', 'Nothing changed for me since the last time.', 'I looked at it and left it alone.'),
]
/** It was a close call, and he names the other man. */
export const WHY_CLOSE = V('close', {}, 'It was close, though. {Other} could play there too.', '{Other} isn\'t far off. I could live with him there.', 'If you want {other} there, I won\'t argue.')
/** Nothing to explain: he has not set these lines. */
export const WHY_NONE = V('none', {}, 'I haven\'t set the lines since we last talked. Ask me to do it and I\'ll explain every spot.', 'Those aren\'t my lines yet. Let me set them, then ask me again.', 'Let me set the lines first. Then I can tell you why.')
export const TRY_RULE = V('tryRule', {}, 'Then keep {other} there from now on.', 'Put {other} there and leave him there.', 'I want {other} in that spot. Every night.')
export const TRY_ONCE = V('tryOnce', {}, 'Try {other} there next game.', 'Give {other} one game there.', 'Let me see {other} there for a night.')
export const TRY_NO = V('tryNo', {}, 'Okay. Leave it as it is.', 'Makes sense. Keep it.', 'Fine with me.')
export const TRY_OK = V('tryOk', {}, 'Okay, next game. Then I go back to mine.', 'One game, sure.', 'Fine, he gets the next one.')
export const ASK_WHY = V('ask', {}, 'Why {last} there?', 'What\'s behind {last} in that spot?', 'Tell me about {last}. Why there?')
export const ASK_OUT = V('askOut', {}, 'Why isn\'t {last} playing?', 'Why is {last} sitting?', 'What did {last} do to sit out?')
export const ASK_ALL = V('askAll', {}, 'Walk me through the lines.', 'Why these lines?', 'What were you thinking with the lines?')
