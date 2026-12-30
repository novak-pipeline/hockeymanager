/**
 * The words on a numbers story (docs/STORIES-IN-NUMBERS-DESIGN.md). Two speakers who never mix: the league's
 * public analytics account, dry and a little pleased with itself, writing for fans; and our own analyst, talking
 * to the GM about what he would do with it. `text` is the headline, `text2` the piece. Every number is a slot.
 */
import type { ContentVariant } from '../contentEngine'
import type { NumbersShape } from './types'

const p = (key: string, rows: Array<[string, string]>): ContentVariant[] => rows.map(([text, text2], i) => ({ id: `nm.${key}.${i + 1}`, text, text2 }))

/** The public account in The Feed. */
export const NUMBERS_PUBLIC: Record<string, ContentVariant[]> = {
  'finish:cold': p('fc', [
    ['{name} has earned {exp} goals. He has {g}.', '{shots} shots in {gp} games, and nearly nothing to show for them. Give those chances to a {role} who finishes like he does and you get about {exp} goals. {last} has {g}. Keep shooting, son.'],
    ['Where did {last}\'s goals go?', 'The chances are there: {shots} shots, worth about {exp} goals. The goals are not: {g}. That is {gap} missing through {gp} games, and nobody can point to a reason.'],
    ['{gap} goals short, and still shooting', '{name} is getting his looks for {club}. {shots} shots should have bought him {exp} goals by now and he has {g}. If you own him in a pool, sit tight.'],
    ['The coldest good season going', 'Start with shooting percentage and you get a list of men who hardly shoot. Count the chances instead and you get {name}: {exp} goals\' worth, {g} in the net.'],
    ['{last} is owed {gap}', 'Goalies have had {name}\'s number all year. {shots} shots, {g} goals, and chances that usually turn into {exp}. I would not want to be the next goalie on his schedule.'],
    ['{g} goals looks bad. Look again.', '{name} has {g} in {gp} games and I have seen the word "slump". A slump is when the chances dry up. He has had {exp} goals\' worth of them for {club}.'],
  ]),
  'finish:hot': p('fh', [
    ['{name} has {g} goals. The chances say {exp}.', '{shots} shots, {g} goals. Shots like those from a {role} like him usually come to about {exp}. Enjoy it, {clubShort}. Do not frame it yet.'],
    ['Everything {last} touches goes in', '{g} goals on chances worth {exp}. That is {gap} more than {name} has earned, and he is going at {sh} percent. Great fun. Hard to keep up.'],
    ['{gap} goals from nowhere', 'I took out his position and his own record and {name} is still {gap} goals over what his chances for {club} are worth. No other explanation left on the desk but a hot stick.'],
    ['The hottest stick in the league gets a cold look', '{name} is shooting {sh} percent through {gp} games. Same shots, ordinary luck: {exp} goals, where he has {g}. The bill for these tends to arrive in the spring.'],
    ['{last}, {g} goals, and a word of caution', 'Before anybody hands {name} the big contract: the chances have been worth about {exp} goals. The other {gap} came from pucks that found a hole.'],
    ['How long can {last} shoot {sh} percent?', '{shots} shots and {g} goals for {name}. The model has him at {exp}, and that already gives him credit for being a good finisher if he has been one.'],
  ]),
  'goalies:best': p('gb', [
    ['{name} has kept out {gap} goals nobody else would', 'Wins say one thing, save percentage says another. Weigh the shots and it is {name}: {exp} goals expected against {club}, {ga} allowed.'],
    ['The best goaltending of the year is in {city}', '{sa} shots, worth {exp} goals to an ordinary goalie. {name} has let in {ga}. That is {gap} goals {club} did not have to go and score.'],
    ['{last} is stealing it', 'Take the shots {name} has faced, put an average goalie behind them, and {exp} go in. {ga} have. {svp} is his save percentage and it undersells him.'],
    ['{gap} goals. That is {last}\'s season.', '{name} has faced {sa} shots for {club} and beaten the expected count by {gap}. Leave the wins column to the people who hand out trophies.'],
    ['What is {name} worth to {clubShort}?', 'About {gap} goals so far. {exp} were due on the shots he has seen and {ga} went in. Goaltending bounces around from year to year, so I would enjoy this one while it is here.'],
  ]),
  'goalies:worst': p('gw', [
    ['{name} and the {gap} extra goals', '{sa} shots against, worth {exp} goals. {ga} have gone in behind {name}. {Club} can play well most nights and still lose like that.'],
    ['It is not the defence in {city}', 'People are blaming the blue line. The shots {name} has faced are worth {exp} goals, and he has allowed {ga}. That is {gap} on the goaltending.'],
    ['{last} is having a bad year, and the shots do not excuse it', 'I gave {name} credit for every hard shot he has seen. He still comes out {gap} goals behind an average goalie: {exp} expected, {ga} in the net.'],
    ['{gap} goals {clubShort} would like back', '{name} has a {svp} save percentage on {sa} shots. The shots were ordinary. An average night\'s work on them would have cost {exp} goals, not {ga}.'],
    ['The toughest season in any crease', '{ga} allowed, {exp} expected: {name} is {gap} goals under water for {club}. For what it is worth, goalies come back from these all the time.'],
  ]),
  'clubs:flattered': p('cf', [
    ['{Club} are {tableRank} in the league. They play like {playRank}.', 'The table says {pts} points in {gp} games. The play says about {fair}. Somebody will notice around the time the bounces stop.'],
    ['Do not trust the {clubShort} record', '{Club} have {pts} points, about {gap} more than the run of play has earned. They sit {tableRank} in points and {playRank} once you count goals and chances.'],
    ['{gap} points of good fortune', 'Rank the clubs by points and {club} come {tableRank}. Rank them by goals and chances, for and against, and they come {playRank}. The two lists usually meet in the end.'],
    ['Who is the luckiest club in the league?', 'Right now it is hard to look past {club}. {pts} points from {gp} games of hockey that normally brings {fair}.'],
    ['{tableRank} in the table, {playRank} on the ice', 'I like a good story as much as anyone, but {club} are getting {gap} points more than their play is worth. A playoff race is a bad place to find that out.'],
  ]),
  'clubs:unlucky': p('cu', [
    ['{Club} are better than this', '{pts} points in {gp} games puts them {tableRank}. Count the goals and the chances and they are {playRank}. That is about {gap} points they have earned and not been paid.'],
    ['The unluckiest good team in hockey', 'Somebody in {city} should buy a lottery ticket, or possibly never buy one again. {Club} have {pts} points from play that normally brings {fair}.'],
    ['Ignore the standings on {clubShort}', '{tableRank} in points. {playRank} in how they play. If you are selling low on {club}, the club across the table thanks you.'],
    ['{gap} points gone missing in {city}', 'Close games have not gone their way. {Club} should be sitting on about {fair} points and have {pts}. I would not want to draw them in the spring.'],
    ['{playRank} on the ice, {tableRank} in the table', 'Every year one club loses the coin flips for months. This year it is {club}: {pts} points where the play says {fair}.'],
  ]),
  'pace:slows': p('ps', [
    ['No, {last} will not score {pace}', '{name} has {g} in {gp} games, and everybody can multiply. His chances and his record multiply to something else: about {mid}, and most likely between {low} and {high}.'],
    ['The {pace}-goal pace', '{name} is on it. I ran the rest of his season on the chances he is getting and he lands on {mid}. Eight times in ten he finishes between {low} and {high}.'],
    ['{last} has {g}. Now the hard part.', 'A pace assumes the next {left} games go like the last {gp}. {name}\'s chances say they will not: call it {mid} goals by the end, {high} if it keeps falling his way.'],
    ['What {last} is really on pace for', 'Not {pace}. {name} has banked {g} goals and nobody can take those back, but the shots he is getting point to {mid}.'],
    ['I hate to do this to {clubShort} fans', '{name}, {g} goals, {gp} games, a {pace}-goal pace. The model has him finishing around {mid}. Still a fine year.'],
  ]),
  'pace:rises': p('pr', [
    ['{last} is about to start scoring', '{name} has {g} in {gp} games, a {pace}-goal pace. The chances say {mid}. Buy now.'],
    ['Better days for {name}', 'On pace for {pace}. Getting chances for more: the model has him at {mid} by the end, and most likely somewhere from {low} to {high}.'],
    ['{last}\'s second half', '{g} goals so far will not scare anybody. {name} is creating enough for {club} to finish with about {mid}, and that is where I would put my money.'],
    ['The pace says {pace}. The shots say {mid}.', 'I will take the shots. {name} has been getting his looks for {club} and finishing few of them, and there are {left} games left to fix it.'],
  ]),
  'trade:won': p('tw', [
    ['{Winner} won that one', 'The deal {when} that sent {best} to {winner}. Add up points and goalie wins since and it is {winV} to {loseV}. It looked closer on the day.'],
    ['Re-scoring a trade: {winShort} and {loseShort}', 'Score a deal by what each side got to use. {Winner} are at {winV} from the one they made {when}. {Loser} are at {loseV}. {best} is most of it.'],
    ['{winV} to {loseV}', 'That is the count on the {winShort} and {loseShort} trade {when}, in points and goalie wins for the new club. {best} did the damage.'],
    ['Would {loseShort} like that trade back?', 'They made it {when}. The count since then is {winV} for {winner} and {loseV} for {loser}, and {best} is still the name people bring up.'],
    ['An old trade, a clear winner', '{when}, {winner} and {loser} made a deal. Counting only what each side got from it afterwards, it stands {winV} to {loseV}.'],
  ]),
  'money:bargain': p('mb', [
    ['The best {cap} in hockey', '{name} costs {club} {cap}. A {role} at that price usually gives you {fair} points a season. He is going at {per}.'],
    ['{last} is making somebody look clever', '{per} points a season for {cap}. The going rate for that is {fair}. Whoever signed {name} should ask for a raise.'],
    ['What {cap} buys', 'For most clubs, about {fair} points from a {role}. For {club}, {name} and a {per}-point season. I left entry-level deals out, or this list is all children.'],
    ['{gap} free points', 'Draw a line through every {role}\'s cap hit and scoring. {name} sits {gap} points above it at {cap}.'],
    ['Nobody is getting better value than {clubShort} are here', '{name}: {cap} on the cap, {per} points over a full season. The line through the league says {fair}.'],
  ]),
  'money:dear': p('md', [
    ['{cap} for this?', '{name} is scoring at {per} points a season for {club}. That kind of money usually brings {fair} from a {role}. Points are not everything he does. They are most of what he is paid for.'],
    ['The {gap}-point hole in {city}', 'A {role} at {cap} should bring about {fair} points over a season. {name} is at {per}.'],
    ['{last}\'s contract is having a bad year', '{Club} pay {name} {cap}. The league gets {fair} points for that, and they are getting {per}.'],
    ['Somebody has to be furthest under the line', 'Cap hit along the bottom, scoring up the side, and at the wrong end of it {name}: {cap}, {per} points a season, {fair} expected.'],
    ['What {cap} is not buying', '{fair} points is the going rate for a {role}. {name} is on {per} for {club}. The cheque clears either way.'],
  ]),
}

/** Our own analyst, to the GM. The trade lines only ever speak about our deals. */
export const NUMBERS_STAFF: Record<string, ContentVariant[]> = {
  'finish:cold': p('sfc', [
    ['{last} is {gap} goals short of his chances', 'He has {g} on {shots} shots. For a {role} with his record that is usually {exp}. I would leave him where he is and not let anyone talk us into selling low.'],
    ['Nothing is wrong with {last}\'s chances', '{exp} goals\' worth, {g} scored. When the looks dry up I will come and tell you. They have not.'],
    ['Wait on {last}', 'I know what {g} goals in {gp} games looks like. The shots are worth {exp}. Give it a month before anybody changes his line.'],
    ['{last} should have {exp} by now', 'He has {g}. I checked his position and his earlier seasons, and neither explains it. It is mostly luck, and luck does not have a grudge.'],
  ]),
  'finish:hot': p('sfh', [
    ['{last} is {gap} goals ahead of his chances', '{g} goals, and the shots are worth about {exp}. If his agent wants to talk this month, I would rather talk next month.'],
    ['Careful with {last}\'s number', 'He is shooting {sh} percent. I would plan for {exp} goals\' worth of player and treat the other {gap} as a gift.'],
    ['{last}\'s price will never be higher', '{g} goals on chances worth {exp}. If you were ever going to take a call on him, the time is while the other club is looking at the goals.'],
    ['Enjoy {last}. Do not budget for him.', 'The chances say {exp}, the scoresheet says {g}. I would not build the second power play around the gap.'],
  ]),
  'goalies:best': p('sgb', [
    ['{last} has saved {gap} goals over average', '{exp} expected on the shots he has faced, {ga} in. We are winning games in our own crease. I would not count on the same again next year, goalies move around.'],
    ['We are living off {last}', 'An average goalie gives up {exp} on those shots. He has given up {ga}. If he gets hurt, we find out what the rest of us are worth.'],
    ['{last}: {gap} goals to the good', 'That is on {sa} shots, so it is not one hot week. Worth remembering when we argue about his starts.'],
  ]),
  'goalies:worst': p('sgw', [
    ['{last} has cost us {gap} goals', '{ga} allowed on shots worth {exp}. The defence is giving up an ordinary diet. It does turn around for goalies more often than people think, but we should talk about the starts.'],
    ['The goals against are not on the defence', 'Shots worth {exp} goals, {ga} in the net behind {last}. I would look at the crease before I looked for a defenseman.'],
    ['{last} is {gap} goals under average', '{sa} shots is enough to say he has had a bad run and not enough to say he is finished. I would give the other man a few more nights.'],
  ]),
  'clubs:flattered': p('scf', [
    ['We are {gap} points luckier than we are good', '{pts} points. The way we have played is worth about {fair}. I would keep that in mind before we pay deadline prices.'],
    ['The table is being kind to us', '{tableRank} in points, {playRank} when I count goals and chances. The gap is close games, and close games turn.'],
    ['Do not buy our own record', 'We have {gap} more points than the play has earned. If we need help, we need it now, while nobody thinks we do.'],
  ]),
  'clubs:unlucky': p('scu', [
    ['We are better than {tableRank}', '{pts} points, and the play is worth about {fair}. I would not tear anything up over it.'],
    ['{gap} points we earned and did not get', 'Goals and chances have us {playRank}. The standings have us {tableRank}. If the owner asks, bring him this one.'],
    ['Hold your nerve', 'We should have about {fair} points and we have {pts}. The next stretch ought to look better without anybody doing anything.'],
  ]),
  'pace:slows': p('sps', [
    ['Plan on {mid} from {last}, not {pace}', 'He has {g} in {gp}. On the chances he gets he finishes around {mid}, eight times in ten between {low} and {high}. That is the number to take into contract talks.'],
    ['{last} will not finish at {pace}', 'I have him at {mid}. He is still a good player at {mid}. I just would not pay for {pace}.'],
    ['{last}\'s pace is ahead of him', '{pace} is what you get if every night goes like the last {gp} games. His chances are worth about {mid} by the end.'],
  ]),
  'pace:rises': p('spr', [
    ['{last} has more coming', 'On pace for {pace}, and getting the chances for {mid}. If he is unhappy, tell him I said so.'],
    ['I would bet on {last} from here', '{g} in {gp} games so far. I have him finishing between {low} and {high}, most likely around {mid}.'],
    ['Do not sell {last} at {pace}', 'That is the pace. The shots say {mid}. Whoever is calling about him can probably count too.'],
  ]),
  'trade:mineWon': p('stw', [
    ['The {partShort} trade: we won it', 'I scored the deal {when} on points and goalie wins since. {mineV} for us, {theirV} for them, and {best} is the reason.'],
    ['{best} settled that one', 'We made the {partShort} deal {when}. Since then it is {mineV} to {theirV} our way.'],
    ['Worth another look: us and {partShort}', 'I went back over the deal {when}. {mineV} to us, {theirV} to them. {best} is most of ours.'],
  ]),
  'trade:mineLost': p('stl', [
    ['The {partShort} trade has gone against us', 'Points and goalie wins since the deal {when}: {theirV} for them, {mineV} for us. {best} is most of it. I do not enjoy bringing you this one.'],
    ['What the {partShort} deal cost', 'Season by season, they are ahead: {theirV} to {mineV}. It was made {when}, and it was {best} who made the difference.'],
    ['We lost the {partShort} trade', 'Take the deal {when} and count what came after. It is {theirV} to {mineV} their way. Better we say it in here than read it in the paper.'],
  ]),
  'money:bargain': p('smb', [
    ['{last} gives us {gap} points more than we pay for', '{cap}, and scoring at {per} a season. That money usually gets you {fair}. His next deal will not look like this one.'],
    ['Our best contract is {last}\'s', 'The going rate for {per} points is a good deal more than {cap}. I would get to his agent before somebody shows him this chart.'],
    ['{last}, {cap}, {per} points', 'League-wide, that money buys {fair} from a {role}. This is where our cap room is coming from.'],
  ]),
  'money:dear': p('smd', [
    ['{last} is {gap} points under his price', '{cap} should bring about {fair} points a season from a {role}. He is at {per}. I count points here, so ask the coach what else he gives us.'],
    ['What we get for {last}\'s {cap}', '{per} points a season. The league gets {fair} for that. I would want a reason from the bench before we add a year to it.'],
    ['{last}\'s deal is the one under the line', '{fair} points is the going rate at {cap} and he is giving us {per}. It could be his minutes. It is still our cap space.'],
  ]),
  // From our own box scores (ownBook.ts).
  'periods:leak': p('spl', [
    ['We leak in the {period}', '{n} of the {all} goals against us came in the {period}. The usual share is {fair}. I would ask the coach who is on the ice for them.'],
    ['The {period} period is costing us', 'Over {gp} games it is {n} against in the {period}, where I would expect {fair}. Goals into our empty net are not in that count.'],
    ['Look at our {period} periods', '{extra} more against than the usual split gives you. Take the other two together and we are better than it.'],
  ]),
  'periods:burst': p('spb', [
    ['We do our scoring in the {period}', '{n} of our {all} goals, and {fair} is the usual share. If the lines change, watch that this does not go with them.'],
    ['The {period} is our period', '{n} goals in it over {gp} games. A normal split of what we have scored would be {fair}.'],
    ['Other clubs do not enjoy our {period}', 'We have {extra} more goals there than the usual split. The other side of it is that the rest of the game has been quieter.'],
  ]),
  'duo:apart': p('sda', [
    ['{a} and {b} are on different lines', 'They have made {n} goals together at even strength in {gp} games. Right now they do not start a shift together. I would ask the coach why, or put them back.'],
    ['We split up {a} and {b}', '{n} times this season one of them has set the other up at evens. No two men we have on different units have done it more.'],
    ['Put {a} back with {b}?', '{n} even-strength goals with one scoring and the other passing. It may be the matchup the coach is after. It is still {n} goals.'],
  ]),
  'duo:pair': p('sdp', [
    ['{a} and {b} make goals together', '{n} of our {ours} goals had one of them scoring and the other with an assist, {ev} of those at even strength. I would leave them alone.'],
    ['Our best pair is {a} and {b}', '{n} goals between them in {gp} games, one finishing what the other started. No other two men of ours have more.'],
    ['{n} goals from {a} and {b}', 'One passes, the other scores. If one of them gets hurt, plan on losing some of the other one too.'],
  ]),
  'tired:legs': p('sti', [
    ['The second night is hurting us', '{ta} against on back-to-backs, {ra} when we are rested. We are {w} and {l} on those nights. The backup and a fresh fourth line are the two things we control.'],
    ['We are a different club on tired legs', 'Second game in two nights: {ta} goals against. Any other night: {ra}. That is {n} games, so do not carve it in stone.'],
    ['Back-to-backs: {w} wins, {l} losses', 'It is at our end that it shows, {ta} against to {ra}. I would look at who is in net before I looked at anything else.'],
  ]),
  'box:taken': p('sbt', [
    ['We take too many penalties', '{taken} taken, {drawn} drawn in {gp} games. {man} has {k} of them. That is a word with him, or fewer shifts when it is close.'],
    ['{gap} more taken than drawn', 'That is where we are after {gp} games. {last} leads the way with {k}.'],
    ['{last} has been in the box {k} times', 'As a team it is {taken} taken and {drawn} drawn. Every one of ours is two minutes with a man short.'],
  ]),
  'box:drawn': p('sbd', [
    ['We stay out of the box', '{taken} taken, {drawn} drawn. Over {gp} games that is {gap} more calls for us than against us.'],
    ['{gap} penalties to the good', 'Other clubs have to hold us to stop us. {drawn} drawn against {taken} taken. {man} has the most of ours, with {k}.'],
    ['The whistle has been our friend', 'We have drawn {drawn} and taken {taken}. A second power-play unit that scores would get more out of this than anything I can think of.'],
  ]),
  'leads:blown': p('slb', [
    ['{lost} leads after two, gone', 'We have been ahead after forty minutes {n} times and won {won}. With leads that size I would expect about {fair} to get away.'],
    ['We do not close games', 'Ahead after two in {n} games, {lost} of them lost. Ask the coach who he sends out for the last ten minutes.'],
    ['The third period keeps costing us points', '{won} wins from {n} leads. The list below is the last of the ones we gave back.'],
  ]),
  'leads:held': p('slh', [
    ['When we lead after two, we win', '{won} of {n}. The size of those leads says about {fair} should have slipped, and we have let {lost} go.'],
    ['We close', 'Ahead after forty minutes {n} times, {won} wins. Whoever the coach has out late, I would leave alone.'],
    ['A lead is safe with us', '{lost} lost out of {n} after two periods. That is better than the leads deserved.'],
  ]),
}

/** One line under the chart: how the number is made. */
export const NUMBERS_HOW: Record<NumbersShape, string> = {
  finish: 'Expected goals: how often shots like these go in around the league, allowing for his position and how he has finished in earlier seasons.',
  goalies: 'Goals an average goalie would allow on the same shots, less the goals he did allow.',
  clubs: 'The play is half goals and half expected goals, for and against. The line is what play like that usually brings in points.',
  pace: 'The goals he has, plus the games he has left at the rate his chances and his last three seasons support. The band catches about eight in ten.',
  trade: 'Points for skaters and two for each goalie win, for the new club, in seasons after the deal. Picks count as the men taken with them.',
  money: 'Points over a full season against cap hit, with a line through every man at his position. Entry-level deals are left out.',
  periods: 'Goals by period from our box scores, empty nets left out, against how goals usually fall in this league: a few more in the third than in the first.',
  duo: 'Every goal where one of the two scored and the other had an assist.',
  tired: 'Goals against a game on the second of two nights running, and on every other night.',
  box: 'Every penalty in our box scores, theirs and ours.',
  leads: 'Games we led after two periods, against how often leads of that size are usually held.',
}

/** What it cannot tell you. */
export const NUMBERS_CAVEAT: Record<NumbersShape, string> = {
  finish: 'It cannot see a sore wrist or a man thinking too much. It only knows the chances were there.',
  goalies: 'It says what happened, not what comes next. Goaltending is the hardest thing in hockey to predict.',
  clubs: 'Injuries are in here. If half the lineup has been out, this is not all luck.',
  pace: 'A new linemate or a new club changes the chances, and then this changes too.',
  trade: 'Goals kept out, leadership and cap room are not in it. A defender can lose this count and win the trade.',
  money: 'It counts points. A shutdown man earns his money where this chart is not looking.',
  periods: 'It knows when, not why. Tired legs, one bad pair and bad luck all look the same from here.',
  duo: 'It counts goals and not minutes. Two men who play every shift together will always look good.',
  tired: 'There are not many of these nights in a season, and some clubs on them were better than others.',
  box: 'A hook that saves a goal counts the same as a lazy one.',
  leads: 'One bad bounce late can put a game on this list.',
}

/** Lines that say "the most" or "nobody else": only for whoever is first on the list. */
export const TOP_ONLY = new Set(['nm.fc.4', 'nm.fh.4', 'nm.gb.2', 'nm.gw.5', 'nm.cf.4', 'nm.cu.2', 'nm.cu.5', 'nm.mb.1', 'nm.mb.5', 'nm.md.4', 'nm.smb.2', 'nm.sbt.2', 'nm.sbd.1', 'nm.sbd.2'])

/** The yearbook: the season is over, so it speaks of it as done. `text` headline, `text2` the card. */
export const NUMBERS_WRAPPED: Record<string, ContentVariant[]> = {
  'finish:cold': p('wfc', [
    ['{name} was owed {gap} goals', '{shots} shots, worth {exp} goals to a {role} with his record. He finished with {g}.'],
    ['The unlucky one: {name}', 'He scored {g}. The chances he had were worth {exp}. The other {gap} hit a post, a pad or a stick.'],
    ['{g} goals from {exp} goals\' worth of chances', '{name} did the hard part all season and the puck stayed out.'],
  ]),
  'finish:hot': p('wfh', [
    ['{name} beat his chances by {gap}', '{g} goals, on shots that usually come to {exp}. Nobody asked for any of them back.'],
    ['It all went in for {name}', '{sh} percent shooting, {g} goals, and {gap} of them more than the chances were worth.'],
    ['The hot stick of the year', '{name} scored {g} on {exp} goals\' worth of chances. Next year starts from nought like everybody\'s.'],
  ]),
  'goalies:best': p('wgb', [
    ['{name} kept {gap} goals out', 'An average goalie lets in {exp} on the {sa} shots he saw. He let in {ga}.'],
    ['{gap} goals saved in {city}', '{name} faced {sa} shots and allowed {ga}. The shots were worth {exp}.'],
    ['The crease belonged to {last}', '{ga} allowed against {exp} expected over the season. That is {gap} goals {club} never had to score.'],
  ]),
  'goalies:worst': p('wgw', [
    ['{gap} goals over the odds', '{name} let in {ga} on shots worth {exp}. A long year in {city}.'],
    ['A hard season for {name}', '{sa} shots, {ga} goals. An average goalie would have been at {exp}.'],
  ]),
  'clubs:flattered': p('wcf', [
    ['{pts} points, {fair} of them earned', 'By goals and chances {club} played like {playRank} in the league. They finished {tableRank}.'],
    ['The bounces liked {city}', '{Club} took {gap} points more than their play was worth.'],
  ]),
  'clubs:unlucky': p('wcu', [
    ['{Club} deserved better', '{pts} points from play worth {fair}. They finished {tableRank} and played like {playRank}.'],
    ['{gap} points that never came', '{Club} did enough for {fair} and ended on {pts}. Somebody else has the other {gap}.'],
  ]),
  'trade:won': p('wtw', [
    ['The trade that kept giving: {winShort}', 'Points and goalie wins since the deal {when}: {winV} for {winner}, {loseV} for {loser}. {best} is most of it.'],
    ['{winV} to {loseV}', 'The score on the deal {winner} and {loser} made {when}. {best} is the reason.'],
  ]),
  'money:bargain': p('wmb', [
    ['{name} at {cap}', 'He scored at {per} points over a full season. That money usually buys {fair}.'],
    ['{gap} points for free', 'What {club} got from {name} above the going rate for {cap}: {per} points a season where {fair} is normal.'],
  ]),
  'money:dear': p('wmd', [
    ['The expensive end of the chart', '{name} cost {cap} and scored at {per} points over a full season. The going rate was {fair}.'],
    ['{cap}, and {gap} points short', 'A {role} on that money usually gives you {fair} points. {name} gave {per}.'],
  ]),
}
