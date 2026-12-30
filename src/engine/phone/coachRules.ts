/**
 * You ask your coach for a standing lineup rule (docs/PHONE.md, "Your coach"). What you say, what he makes of it in his
 * own voice, and what he writes when a rule stops, starts again or has had its games. The career measures (ruleRead);
 * here is only the wording, and every line says no more than the facts it is picked on.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import type { LineupRule, LineupRuleAsk, RulePause } from '@engine/league/lineupRules'

export type CoachVoice = 'fiery' | 'calm' | 'analytical' | 'motivator' | 'pragmatic'
export type RuleVerdict = 'agree' | 'warn' | 'push'
/** Why he thinks so. Each has a pool in REASON; the career picks the one that weighs most. */
export type RuleReason =
  | 'already' | 'close' | 'better' | 'friends' | 'mates' | 'feudApart' | 'rest' | 'kid' | 'none'
  | 'rank' | 'cold' | 'tired' | 'hide' | 'hot' | 'feudTogether' | 'far' | 'hotPair' | 'unit' | 'unitLoss' | 'load' | 'net' | 'netSelf' | 'tiredSit' | 'nobody'
export interface RuleRead { verdict: RuleVerdict; reason: RuleReason; slots: Record<string, string> }

const ORD = ['first', 'second', 'third', 'fourth']
export interface RuleNames { last: string; mate?: string; d: boolean }

/** The rule in the list and in his later messages: "Kowal on the first line". */
export function ruleWords(r: LineupRuleAsk, m: RuleNames): string {
  const n = ORD[r.n ?? 0] ?? 'first'
  const row = m.d ? 'pair' : 'line'
  switch (r.kind) {
    case 'line': return `${m.last} on the ${n} ${row}`
    case 'pp': return `${m.last} on the ${n} power play`
    case 'pk': return `${m.last} on the ${n} penalty kill`
    case 'noPp': return `${m.last} off the power play`
    case 'noPk': return `${m.last} off the penalty kill`
    case 'together': return `${m.last} and ${m.mate ?? ''} together`
    case 'apart': return `${m.last} and ${m.mate ?? ''} apart`
    case 'dress': return `${m.last} dresses every night`
    case 'sit': return `${m.last} sits until you say`
    case 'minutes': return `${m.last} no lower than the ${m.d ? 'second pair' : 'third line'}`
    case 'b2b': return `${m.last} starts the second night of a back to back`
    case 'share': return shareWords(r, m.last)
  }
}
const shareWords = (r: LineupRuleAsk, last: string): string => {
  const [n, of] = [r.n ?? 1, r.of ?? 2]
  return n >= of ? `${last} starts every game` : n * 2 === of ? `${last} starts every other game` : `${last} starts ${n === 1 ? 'one game' : n === 2 ? 'two games' : 'three games'} in ${of === 3 ? 'three' : 'four'}`
}

/** What you write him. */
export function askWords(r: LineupRuleAsk, m: RuleNames): string {
  const n = ORD[r.n ?? 0] ?? 'first'
  switch (r.kind) {
    case 'line': return `I want ${m.last} on the ${n} ${m.d ? 'pair' : 'line'}. Every night.`
    case 'pp': return `Put ${m.last} on the ${n} power play and leave him there.`
    case 'pk': return `I want ${m.last} on the ${n} penalty kill.`
    case 'noPp': return `Take ${m.last} off the power play.`
    case 'noPk': return `Take ${m.last} off the penalty kill.`
    case 'together': return `Keep ${m.last} and ${m.mate ?? ''} together.`
    case 'apart': return `I don't want ${m.last} and ${m.mate ?? ''} on the same ${m.d ? 'pair' : 'line'}.`
    case 'dress': return `${m.last} dresses every night from now on.`
    case 'sit': return `Sit ${m.last} until I tell you.`
    case 'minutes': return `I want ${m.last} to play. No lower than the ${m.d ? 'second pair' : 'third line'}.`
    case 'b2b': return `When we play two nights in a row, ${m.last} gets the second one.`
    case 'share': return `${shareWords(r, m.last)}. That's how I want it.`
  }
}

const V = (id: string, when: Record<string, string | boolean>, ...text: string[]): ContentVariant[] =>
  text.map((t, i) => ({ id: `cr.${id}.${i}`, text: t, conditions: when }))
const by = (id: string, when: Record<string, string | boolean>, x: Record<CoachVoice, string[]>): ContentVariant[] =>
  (Object.keys(x) as CoachVoice[]).flatMap((v) => V(`${id}.${v}`, { ...when, voice: v }, ...x[v]))

/** The first thing he says. */
export const RULE_TAKE: ContentVariant[] = [
  ...by('take.agree', { verdict: 'agree' }, {
    fiery: ['Good. Done.', 'Yes. I\'m with you on that.', 'Fine. I like it.'],
    calm: ['That works for me.', 'All right. I can do that.', 'Yes, that\'s fine.'],
    analytical: ['I looked at that this week. Yes.', 'That fits. I\'ll write it in.', 'No objection from me.'],
    motivator: ['Sure, boss. Happy to.', 'Yes. I\'ll tell the guys.', 'I like that. Done.'],
    pragmatic: ['Okay.', 'Can do.', 'Fine by me.'],
  }),
  ...by('take.warn', { verdict: 'warn' }, {
    fiery: ['I\'ll do it. I don\'t love it.', 'Okay. But hear me first.', 'You\'re the boss. One thing, though.'],
    calm: ['I can do that. You should know one thing.', 'All right. I have a small worry about it.', 'Yes, with one remark.'],
    analytical: ['I\'ll do it, but look at this first.', 'Possible. There is a cost.', 'I can write it in. It isn\'t free.'],
    motivator: ['I\'ll make it work. I\'m not sure about it yet.', 'Okay, we\'ll try. I\'d keep an eye on it.', 'Sure. I\'ll be honest with you, though.'],
    pragmatic: ['Okay. You should know this.', 'I\'ll do it. Not my first choice.', 'Fine. It costs us something.'],
  }),
  ...by('take.push', { verdict: 'push' }, {
    fiery: ['No. Come on.', 'I don\'t want to do that.', 'You\'re killing me with this one.'],
    calm: ['I\'d rather not.', 'I don\'t think that\'s right.', 'Can I talk you out of it?'],
    analytical: ['I wouldn\'t. It makes us worse.', 'That hurts us.', 'I can\'t find a reason for that.'],
    motivator: ['I have to push back on this one, boss.', 'Please don\'t make me do that.', 'I\'m not there with you on this.'],
    pragmatic: ['Bad idea.', 'I\'d leave that alone.', 'I wouldn\'t do it.'],
  }),
]

/** The reason, always the measured one. */
export const RULE_REASON: Record<RuleReason, ContentVariant[]> = {
  none: [],
  already: V('already', {}, 'It\'s how I have it already.', 'That\'s what I\'m doing now.', 'I wasn\'t going to change that.'),
  close: V('close', {}, 'There isn\'t much between him and {other}.', 'Him or {other}, I go back and forth on it.', 'He and {other} are about even for me.'),
  better: V('better', {}, 'I have him ahead of {other} anyway.', 'He\'s a better player than {other}.', '{Other} is behind him for me.'),
  friends: V('friends', {}, 'They\'re friends. They want to play together.', 'Those two are close, so they\'ll like it.', 'They get along. That helps.'),
  mates: V('mates', {}, 'They\'ve played a lot together.', 'They know each other\'s game by now.', 'They\'ve had plenty of shifts together already.'),
  feudApart: V('feudApart', {}, 'They don\'t talk to each other.', 'Those two can\'t stand each other. It\'s easier for me too.', 'You know they don\'t get along, right? So yes.'),
  rest: V('rest', {}, 'It gives {other} a night off.', '{Other} gets some rest that way.', 'That keeps {other} fresh.'),
  kid: V('kid', {}, 'He\'s {age}. He has to play somewhere.', 'At {age} he needs the shifts.', 'He won\'t learn anything on the bench at {age}.'),
  rank: V('rank', {}, 'I have {other} ahead of him, and {other} is the one who moves.', '{Other} is better than him today, and he\'d lose the spot.', 'It pushes {other} down, and {other} is the better player.'),
  cold: V('cold', {}, 'He has {mine} in his last {span}. {Other}, who loses the spot, has {theirs}.', '{Mine} in {span} games. {Other} has {theirs}, and he\'s the one I\'d have to move.', '{Other} has {theirs} in his last {span}, he has {mine}.'),
  tired: V('tired', {}, 'He\'s tired. I wanted to give him less, not more.', 'His legs are heavy right now.', 'He\'s worn down at the moment.'),
  hide: V('hide', {}, 'He\'s our {rank} best {kind}. That\'s too good for that spot.', 'You\'d have {other} playing ahead of him, and he\'s better than {other}.', 'He\'s a better player than {other}, and {other} would be playing more.'),
  hot: V('hot', {}, 'He has {mine} in his last {span}.', '{Mine} in {span} games, and you want him to do less?', 'He\'s going well. {Mine} in the last {span}.'),
  feudTogether: V('feudTogether', {}, 'Those two don\'t speak to each other.', 'They can\'t stand each other. Everybody in the room knows.', 'They had a falling out and it isn\'t over.'),
  far: V('far', {}, '{Mover} has to jump up the lineup, and {other} has to make room.', 'I have them far apart in the lineup. {Other} makes way.', 'It means {mover} plays more than I\'d give him, and {other} plays less.'),
  hotPair: V('hotPair', {}, 'They have {mine} between them in the last {span}.', 'It\'s been working. {Mine} between them in {span} games.', '{Mine} between the two of them, last {span} games.'),
  unit: V('unit', {}, '{Other} is better at it, and he\'d come off.', 'It costs {other} his place, and he\'s the better man there.', 'I\'d have to take {other} off, and I trust him more in that job.'),
  unitLoss: V('unitLoss', {}, '{Other} takes his place, and he isn\'t as good at it.', 'He\'s one of our better ones there. {Other} is next in line.', 'Then it\'s {other}, and that\'s a step down.'),
  load: V('load', {}, 'He\'s the starter. That\'s a lot of nights in a row for him.', 'I\'d give him the second night off if he plays the first.', 'He needs his nights off.'),
  net: V('net', {}, '{Other} is the better goalie.', '{Other} gives us a better chance to win most nights.', 'I trust {other} more, and he\'d sit for it.'),
  netSelf: V('netSelf', {}, 'He\'s the better goalie. I want him in there more than that.', '{Other} would play more, and {other} isn\'t as good.', 'That gives {other} a lot of games. He isn\'t as good.'),
  tiredSit: V('tiredSit', {}, 'He\'s tired anyway.', 'His legs are heavy. He can use it.', 'He\'s worn down right now, so it\'s a good time.'),
  nobody: V('nobody', {}, 'I have nobody else to dress there today. He plays until I do.', 'There\'s no other healthy body for that spot right now.', 'If he sits, I\'m a man short. I need somebody first.'),
}

export const RULE_INSIST = V('me.insist', {}, 'Do it anyway.', 'I heard you. I still want it.', 'I\'ve made up my mind. Do it.')
export const RULE_LEAVE = V('me.leave', {}, 'Fair enough. Leave it.', 'Okay, you run it your way.', 'You\'ve talked me out of it.')
export const RULE_YIELD = by('yield', {}, {
  fiery: ['Fine. Your name on it.', 'You\'re the GM. I\'ll do it.', 'Okay. I said what I think.'],
  calm: ['All right. I\'ll do it your way.', 'It\'s your decision. I\'ll make the change.', 'Okay. I\'ll do it.'],
  analytical: ['Understood. I\'ll keep track of how it goes.', 'All right. We\'ll see in ten games.', 'I\'ll do it. I\'ll tell you what I see.'],
  motivator: ['Okay, boss. I\'ll sell it to the room.', 'Then I\'ll get behind it.', 'All right. I\'ll make it work.'],
  pragmatic: ['Okay. It\'s done.', 'Your call.', 'Fine. I\'ll change it.'],
})
export const RULE_THANKS = by('thanks', {}, {
  fiery: ['Good. Thank you.', 'Thanks for listening.', 'Now we\'re talking.'],
  calm: ['Thank you.', 'I appreciate that.', 'Good. I\'ll keep it as it is.'],
  analytical: ['Good. I\'ll tell you if it changes.', 'Thanks. I\'ll keep looking at it.', 'Okay. It stays as it was.'],
  motivator: ['Thanks, boss. I mean it.', 'I appreciate you hearing me out.', 'Good talk. Thank you.'],
  pragmatic: ['Good.', 'Okay. As it was, then.', 'Thanks.'],
})
/** He cannot take the order at all. Always with the reason. */
export const RULE_NO: ContentVariant[] = [
  ...V('no.full', { no: 'full' }, 'I\'m carrying six of these already. Take one off the list first.', 'That\'s the seventh. I can\'t coach with seven. Which one goes?', 'Six is all I can keep in my head on the bench. Take one off.'),
  ...V('no.farm', { no: 'farm' }, 'He isn\'t with us right now. Call him up and we\'ll talk.', 'He\'s on the farm. Bring him up first.', 'I can\'t play him from down there. Call him up first.'),
  ...V('no.kind', { no: 'kind' }, 'Those two don\'t play the same position.', 'One of them is a defenceman. That doesn\'t work.', 'I can\'t put those two on one line.'),
  ...V('no.room', { no: 'room' }, 'That goes against another one on your list. Take that one off first.', 'I can\'t do that and keep the others on your list. One of them has to go.', 'With what you already told me there\'s no spot for him there. Take one off.'),
  ...V('no.have', { no: 'have' }, 'You told me that already. It stands.', 'It\'s on the list. Nothing changed.', 'I have that one. I\'m doing it.'),
]
/** A new order replaces the old one it contradicts. */
export const RULE_SWAP = V('swap', {}, 'Then I drop what you said before: {old}.', 'That replaces the old one: {old}.', 'So "{old}" is off.')
export const RULE_OFF = V('off', {}, 'Okay. I\'m free to change it again.', 'Good, I\'ll go back to my own read.', 'It\'s off the list.')

/** The rule stops for now, starts again, or is over. */
export const RULE_PAUSED: ContentVariant[] = [
  ...V('p.hurt', { why: 'hurt' }, '{Who} is hurt, so "{rule}" waits until he\'s back.', '"{Rule}" is on hold. {Who} is out hurt.', 'I can\'t do "{rule}" while {who} is hurt. It starts again when he\'s back.'),
  ...V('p.away', { why: 'away' }, '{Who} is with his national team. "{Rule}" waits until he\'s back.', '"{Rule}" is on hold while {who} is away.', '{Who} is away, so no "{rule}" until he returns.'),
  ...V('p.farm', { why: 'farm' }, '{Who} went down, so "{rule}" is on hold. If he comes back up, so does the rule.', '"{Rule}" waits. {Who} is on the farm.', 'With {who} on the farm I can\'t do "{rule}". I\'ll pick it up if you recall him.'),
]
export const RULE_BACK = V('back', {}, '{Who} is back. "{Rule}" is on again.', '"{Rule}" is on again. {Who} can play.', '{Who} is available, so I\'m doing "{rule}" again.')
export const RULE_GONE = V('gone', {}, '{Who} isn\'t ours any more, so "{rule}" is off the list.', 'I took "{rule}" off. {Who} is gone.', '"{Rule}" is over now that {who} has left.')
/** You drew a board that says something else: your last word counts. */
export const RULE_DRAWN = V('drawn', {}, 'You drew it differently, so "{rule}" is off the list.', 'Your board says something else now. I dropped "{rule}".', 'I go by your board. "{Rule}" is off.')

/** Ten games on. */
export const RULE_LATER: ContentVariant[] = [
  ...V('later.bad', { went: 'bad' }, '{Games} games of "{rule}" now. {Pts}, {pm}. I\'d change it.', 'About "{rule}": {pts} and {pm} in {games} games. It isn\'t working.', '"{Rule}", {games} games in: {pts}, {pm}. Can I have it back?'),
  ...V('later.good', { went: 'good' }, 'You had it right with "{rule}". {Pts} in {games} games.', 'I didn\'t like "{rule}" when you asked. {Pts} in {games} games. I was wrong.', '"{Rule}": {pts} in {games} games. I\'ll keep doing that.'),
]

export const pauseWord: Record<RulePause, string> = { hurt: 'hurt', away: 'away', farm: 'farm', rest: 'rest', scratched: 'scratched' }
export type { LineupRule, LineupRuleAsk }
