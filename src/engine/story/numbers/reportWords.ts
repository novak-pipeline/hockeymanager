/**
 * What our analyst writes in a report the GM asked for (docs/STORIES-IN-NUMBERS-DESIGN.md). It can be about any
 * club, so these lines never say "we" about the subject. `text` heads the section, `text2` is the section.
 */
import type { ContentVariant } from '../contentEngine'

const p = (key: string, rows: Array<[string, string]>): ContentVariant[] => rows.map(([text, text2], i) => ({ id: `nr.${key}.${i + 1}`, text, text2 }))
const one = (key: string, rows: string[]): ContentVariant[] => rows.map((text, i) => ({ id: `nr.${key}.${i + 1}`, text }))

export const REPORT_POOLS: Record<string, ContentVariant[]> = {
  'finish:cold': p('fc', [
    ['Scoring under his chances', '{g} goals on {shots} shots worth {exp}. The shots are what tends to last, so I would expect more from here than he has given so far.'],
    ['{gap} goals light', 'He gets to the right places. {exp} goals\' worth of chances, {g} finished. If his price is set by the {g}, it is a good day to ask about him.'],
    ['The finish is missing, the chances are not', 'Worth {exp}, scored {g}. A gap that size closes more often than it stays open.'],
  ]),
  'finish:hot': p('fh', [
    ['Scoring over his chances', '{g} goals on chances worth {exp}. Somebody paying for {g} is paying for {gap} goals of good fortune.'],
    ['{gap} goals of heat', 'He is shooting {sh} percent. I would not bet on that number lasting, and I would not put it in a contract.'],
    ['The goals are ahead of the work', 'His {shots} shots are worth {exp}. He has {g}. A good player on a good run, and the run is the part that ends.'],
  ]),
  'finish:even': p('fe', [
    ['The goals are honest', '{g} scored, {exp} expected. What you see is what he is this year.'],
    ['No luck to find here', 'I went looking for a gap and there is not one: {g} goals on chances worth {exp}.'],
    ['He has what he has earned', 'Chances worth {exp}, goals {g}. If anyone tells you he is due, or that he is about to cool off, ask them for their numbers.'],
  ]),
  'goalies:best': p('gb', [
    ['Better than his shots', '{sa} shots worth {exp} goals, {ga} allowed. That is {gap} kept out. Goalies move around from year to year, so I trust this for now and no further.'],
    ['{gap} goals to the good', 'An average man lets in {exp} on what he has faced. He has let in {ga}. Save percentage: {svp}.'],
    ['He is winning them games', 'The shots say {exp} against. The scoreboard says {ga}. I would be slower to say he will do it again.'],
  ]),
  'goalies:worst': p('gw', [
    ['Worse than his shots', '{ga} allowed on shots worth {exp}. The chances against do not explain it. A bad run for a goalie can turn, and nobody can tell you the week.'],
    ['{gap} goals the wrong way', 'I gave him credit for the hard ones. It still comes to {exp} expected and {ga} in.'],
    ['The shots are not the excuse', '{sa} faced, {svp} saved, and {gap} goals more than an average goalie gives up on the same work.'],
  ]),
  'goalies:even': p('ge', [
    ['About what the shots deserve', '{ga} allowed, {exp} expected. He is not costing them games and he is not stealing any.'],
    ['An average year in net', '{sa} shots, worth {exp}, and {ga} in. Take the {svp} at face value.'],
    ['Nothing hiding in the save percentage', 'It says {svp}. The shots he has faced agree with it: {exp} expected, {ga} allowed.'],
  ]),
  'clubs:flattered': p('cf', [
    ['More points than the play has earned', '{pts} points where the goals and chances say {fair}. {tableRank} in the table, {playRank} in the play.'],
    ['Their record is ahead of them', 'They have {gap} points that came from close games. If they come shopping, let them pay for the record they think they have.'],
    ['Better placed than they are good', 'I have them {playRank} on goals and chances and the table has them {tableRank}. The first number is the one I would plan around.'],
  ]),
  'clubs:unlucky': p('cu', [
    ['Better than the table', 'The play has been worth {fair} points and they have {pts}. {playRank} on the ice, {tableRank} in the standings.'],
    ['{gap} points short of the play', 'They lose the close ones. That tends to stop. I would not count them out.'],
    ['Do not go by the standings', '{tableRank} is where they are and {playRank} is how they have played. If their GM is nervous, he may sell something he should keep.'],
  ]),
  'clubs:even': p('ce', [
    ['They are what the table says', '{pts} points, and the play is worth {fair}. No trick to it.'],
    ['Placed about right', '{tableRank} in points, {playRank} on goals and chances. I would take the standings at their word.'],
    ['The record is a fair one', 'The goals and chances come to about {fair} points over {gp} games. They have {pts}.'],
  ]),
  'money:bargain': p('mb', [
    ['Cheap for what he does', '{cap} usually buys {fair} points a season from a {role}. He is at {per}.'],
    ['{gap} points above his price', 'He scores at {per} a season for {cap}. Whoever holds that contract will not give it up for a fair offer.'],
  ]),
  'money:dear': p('md', [
    ['A lot of money for the points', '{per} a season at {cap}. The league gets {fair} for that. He may earn the rest in ways I do not count.'],
    ['{gap} points under his price', 'At {cap} a {role} usually gives {fair}. He is giving {per}. If you want him, ask them to keep part of the hit.'],
  ]),
  'money:even': p('me', [
    ['Paid about right', '{cap}, {per} points a season, and the going rate is {fair}.'],
    ['The price is the price', 'A {role} at {cap} usually gives {fair} points. He gives {per}. You would be paying what he is worth, no more and no less.'],
  ]),
  'pace:slows': p('ps', [
    ['On pace for {pace}. I have him at {mid}.', 'The pace assumes the rest of his year goes like the start of it. His chances say it will not.'],
    ['{mid} goals, not {pace}', 'He keeps what he has scored. I do not think he keeps scoring at that rate, and the band on the chart is how sure I am.'],
  ]),
  'pace:rises': p('pr', [
    ['On pace for {pace}. I have him at {mid}.', 'He is getting more than he is finishing. If nothing about his minutes changes, the second half is better than the first.'],
    ['{mid} goals, not {pace}', 'The start is dragging the pace down. What he creates now points higher.'],
  ]),
  'pace:even': p('pe', [
    ['On course for about {mid}', 'The pace and the chances agree, which does not happen as often as you would think.'],
    ['{mid} goals, near enough', 'No argument between what he has done and what his chances are worth. I would plan on it.'],
  ]),
  'partner': p('gp', [
    ['Him and the other man in that net', 'Same club in front of both of them, so this is the fairest comparison there is. {name} has kept out {mineSaved}. {other} is at {otherSaved}.'],
    ['Against his own partner', 'Two goalies, one defence. {mineSaved} goals against expected for {name}, {otherSaved} for {other}.'],
  ]),
}

export const REPORT_OPEN: Record<'team' | 'player' | 'compare', ContentVariant[]> = {
  team: one('ot', [
    'You asked about {club}. I went through every game they have played, {gp} of them.',
    '{Club}, as asked. Results first, then who is behind them.',
    'Here is what I have on {club} after {gp} games.',
    'I spent the time on {club} and I will keep it to what matters.',
  ]),
  player: one('op', [
    '{name}, as you asked. {gp} games to go on.',
    'Here is what the season says about {name}.',
    'I pulled everything we have on {name} this year. {gp} games, so the picture is a fair one.',
    'You wanted {name} looked at. I started with the goals and worked back.',
  ]),
  compare: one('oc', [
    '{a} or {b}. I put them side by side and kept to the things that are the same question for both.',
    'You asked about {a} and {b}. Here is where they part.',
    '{a} against {b}, over a full season so the games missed do not decide it.',
  ]),
}

/** A goalie report opens on goals against, never on goals. */
export const REPORT_OPEN_GOALIE = one('og', [
  '{name}, as you asked. I went by the shots he has faced, not the wins.',
  'Here is what the season says about {name}. {gp} games, {sa} shots.',
  'You wanted {name} looked at. The shots first, then what got past him.',
])

export const REPORT_VERDICT: Record<string, ContentVariant[]> = {
  clear: p('vc', [
    ['I would take {w}', 'More points and better chances. {l} does not lead on either, and it has not been close enough to blame on luck.'],
    ['{w}, and I did not need long', 'He is ahead in what he has scored and ahead in what he has created. The rest is price.'],
    ['This one goes to {w}', 'He leads on points and he leads on chances. If the ask is the same for both, there is no question.'],
  ]),
  split: p('vs', [
    ['{l} has the points. I would take {w}.', '{w} is getting the better chances, and chances are what carries over. Next year I think the order turns.'],
    ['Depends what you are paying for', '{l} has scored more. {w} is creating more. If you are buying what comes next, you want {w}.'],
    ['Look past the points here', 'On points it is {l}. On the quality of what they get, it is {w}, and I trust that more.'],
  ]),
  close: p('vq', [
    ['Too close for the numbers', 'I cannot separate them on scoring or on chances. Go by age, contract and what the scouts tell you.'],
    ['Call it even', 'Any gap between {a} and {b} is smaller than a month of good bounces. Take the cheaper one.'],
  ]),
  net: p('vn', [
    ['{w}, on the shots they have faced', 'He has kept out more against expected. That is this season. Goaltending does not repeat the way scoring does, so do not pay for it twice.'],
    ['I lean {w}', 'Same yardstick for both, and he comes out ahead on it. I would not call it a promise about next year.'],
  ]),
  netClose: p('vnc', [
    ['No difference worth paying for', '{a} and {b} have done about the same with the shots they have seen.'],
    ['Even, in the crease', 'I have them within a couple of goals of each other. Let the contracts decide it.'],
  ]),
}

/** The call he puts his name to, checked when the season ends. */
export const REPORT_CALL: Record<'goals' | 'points', ContentVariant[]> = {
  goals: one('cg', [
    'My call: {last} finishes with {mid} goals, somewhere from {low} to {high}.',
    'Write this down: {mid} goals for {last} by the end. I would be surprised by fewer than {low} or more than {high}.',
    'If you want a number to hold me to, {mid} goals. The range is {low} to {high}.',
  ]),
  points: one('cp', [
    'My call: {club} finish on {mid} points, somewhere from {low} to {high}.',
    'Write this down: {mid} points for {club}. Under {low} or over {high} and I owe you a coffee.',
    'If you want a number to hold me to, {mid} points. The range is {low} to {high}.',
  ]),
}

export const REPORT_THIN = one('th', [
  'There is not enough here yet. {name}: {gp} games. Ask me again in a few weeks and I will have something worth reading.',
  'I looked, and I would be guessing. {gp} games is too few to say anything about {name} that a good night would not undo.',
])

/** How he made the number, when it is not the full version. The GM can see he took the short road. */
export const HOW_PLAIN = {
  finish: 'Plain expected goals: every shot weighed the same for a forward and a defenseman, and no allowance for how he has finished before.',
  pace: 'The goals he has, plus the games he has left. The estimate leans on the pace he is on.',
}

/** What he trusts. Learned from his reports; shown once he has filed three. */
export const LEAN_WORDS = {
  results: 'Trusts what has already gone in. Quick to believe a hot start.',
  chances: 'Trusts shots and chances. Slow to believe a hot start, or a cold one.',
  record: 'Trusts a track record. Slow to believe a breakout.',
} as const
