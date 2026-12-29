/**
 * Season Wrapped — the authored copy (docs/SEASON-WRAPPED.md).
 *
 * Hades-model pools, one per card kind, picked with {@link pickStable} keyed on
 * `${year}:${kind}:${subject}` so a card reads the same every time the yearbook
 * reopens it, and different years/subjects get different phrasings. `text` is
 * the card headline, `text2` the body.
 *
 * House rules for this file (owner: "a hockey writer, not a spreadsheet"):
 *  - The big number lives on the card (hero/stats). The prose says what it
 *    MEANT. A body line never lists a stat line the card already shows.
 *  - Specific over grand. No "journey", "testament", "showcased", "a season to
 *    remember". Short declaratives; the odd fragment is fine.
 *  - Author siblings at EQUAL specificity (project_content-pool-craft: the most
 *    specific eligible variant wins every time, so a lone 3-condition line
 *    would be the only line a state ever shows).
 */
import type { ContentVariant } from './contentEngine'

type Pool = ContentVariant[]

/* ── YOUR YEAR ─────────────────────────────────────────────────────────── */

/** ctx: result = 'champ' | 'final' | 'semi' | 'second' | 'first' | 'missed'; vsPick = 'over' | 'under' | 'par' */
export const RUN_POOL: Pool = [
  { id: 'run-champ-1', conditions: { result: 'champ' }, text: 'Champions.', text2: '{springWinsCap} wins in the spring. {seriesLine} There is a banner to hang in the fall.' },
  { id: 'run-champ-2', conditions: { result: 'champ' }, text: 'You won the whole thing.', text2: '{seriesLine} The {teamShort} are Cup champions.' },
  { id: 'run-champ-3', conditions: { result: 'champ', vsPick: 'over' }, text: 'Picked {predicted}. Won the Cup.', text2: 'The previews in September had the {teamShort} {predicted}. {seriesLine}' },
  { id: 'run-champ-4', conditions: { result: 'champ', vsPick: 'over' }, text: 'From {predicted} in the previews to the Cup.', text2: '{seriesLine} Not many people had you there in September.' },
  { id: 'run-final-1', conditions: { result: 'final' }, text: 'One series short.', text2: '{seriesLine} The {oppShort} won the Cup in the Final.' },
  { id: 'run-final-2', conditions: { result: 'final' }, text: 'All the way to the Final.', text2: '{seriesLine} The {oppShort} beat you for the Cup.' },
  { id: 'run-semi-1', conditions: { result: 'semi' }, text: 'A conference final, and a loss to the {oppShort}.', text2: '{seriesLine} You were one of the last four teams playing.' },
  { id: 'run-semi-2', conditions: { result: 'semi' }, text: 'Three rounds deep.', text2: '{seriesLine} The {oppShort} beat you one round before the Final.' },
  { id: 'run-lastfour-1', conditions: { result: 'lastFour' }, text: 'Into the last four.', text2: '{seriesLine} The {oppShort} beat you in the semifinal.' },
  { id: 'run-lastfour-2', conditions: { result: 'lastFour' }, text: 'One round short of the Final.', text2: '{seriesLine}' },
  { id: 'run-d2title-1', conditions: { result: 'd2title' }, text: 'You won the Division Two playoffs.', text2: '{seriesLine} The winner goes up, and the {teamShort} are the winner.' },
  { id: 'run-d2title-2', conditions: { result: 'd2title' }, text: 'Up, by winning the last game.', text2: '{seriesLine} Next season is in Division One.' },
  { id: 'run-d2final-1', conditions: { result: 'd2final' }, text: 'You lost the Division Two final.', text2: '{seriesLine} The {oppShort} won it.' },
  { id: 'run-d2semi-1', conditions: { result: 'd2semi' }, text: 'Out in the Division Two semifinal.', text2: '{seriesLine} The {oppShort} beat you with one round to go.' },
  { id: 'run-relegated-1', conditions: { result: 'relegated' }, text: 'You went down.', text2: 'The {teamShort} finished {rank} in Division One, and the last three are relegated.' },
  { id: 'run-relegated-2', conditions: { result: 'relegated' }, text: 'Next season is in Division Two.', text2: '{rank} was in the last three. The way back is the first two places, or the playoffs.' },
  { id: 'run-goingup-1', conditions: { result: 'goingUp' }, text: 'You are going up.', text2: 'The {teamShort} finished {rank} in Division Two. {seriesLine} Next season is in Division One.' },
  { id: 'run-goingup-2', conditions: { result: 'goingUp' }, text: 'Next season is in Division One.', text2: 'Finishing {rank} was enough. {seriesLine}' },
  { id: 'run-second-1', conditions: { result: 'second' }, text: 'Won a round. Lost the next.', text2: '{seriesLine} The {oppShort} knocked you out in the second round.' },
  { id: 'run-second-2', conditions: { result: 'second' }, text: 'Out in round two.', text2: '{seriesLine} You won a round and lost the next one.' },
  { id: 'run-first-1', conditions: { result: 'first' }, text: 'In, and out quickly.', text2: '{seriesLine} The {oppShort} ended it in the first round.' },
  { id: 'run-first-2', conditions: { result: 'first', vsPick: 'over', forecastOut: true }, text: 'Nobody had you in the playoffs.', text2: 'Picked {predicted} in September, the {teamShort} got in. {seriesLine}' },
  { id: 'run-first-5', conditions: { result: 'first', vsPick: 'over', forecastOut: true }, text: 'You made the playoffs against the odds.', text2: 'The previews had the {teamShort} {predicted} and out of it. {seriesLine} You lost early, but getting in was more than anybody expected.' },
  { id: 'run-first-6', conditions: { result: 'first', vsPick: 'over' }, text: 'Better than expected, then out early.', text2: 'Picked {predicted}, finished {rank}. {seriesLine}' },
  { id: 'run-first-7', conditions: { result: 'first', vsPick: 'over' }, text: 'A good season and a short playoff.', text2: 'Finished {rank} after a {predicted}-place forecast. {seriesLine}' },
  { id: 'run-first-3', conditions: { result: 'first', vsPick: 'under' }, text: 'Expected more than one round.', text2: '{seriesLine} The previews had this team {predicted}. One round is less than you were built for.' },
  { id: 'run-first-4', conditions: { result: 'first', vsPick: 'par' }, text: 'Out in the first round.', text2: '{seriesLine} That is about where the previews had you.' },
  { id: 'run-missed-1', conditions: { result: 'missed' }, text: 'No playoffs.', text2: 'The {teamShort} finished {rank}{missedLine} The season ended in April.' },
  { id: 'run-missed-2', conditions: { result: 'missed', vsPick: 'under' }, text: 'This was supposed to go better.', text2: 'Picked {predicted}, finished {rank}{missedLine} The owner will want to know why.' },
  { id: 'run-missed-3', conditions: { result: 'missed', vsPick: 'over' }, text: 'Better than expected, and still out.', text2: 'Picked {predicted}, finished {rank}{missedLine} That is better than the previews had you, and still no playoffs.' },
  { id: 'run-missed-4', conditions: { result: 'missed', vsPick: 'par' }, text: 'About what everyone expected.', text2: 'Picked {predicted}, finished {rank}{missedLine}' },
]

/** ctx: role = 'skater' | 'goalie'; share = 'huge' | 'big' | 'normal'; award = true/false */
export const MVP_POOL: Pool = [
  { id: 'mvp-sk-1', conditions: { role: 'skater', share: 'big' }, text: 'Your best player was {player}.', text2: 'He was in on {shareWords} the goals this club scored.' },
  { id: 'mvp-sk-2', conditions: { role: 'skater', share: 'big' }, text: 'The offence ran through {player}.', text2: 'He scored or set up {shareWords} the goals.' },
  { id: 'mvp-sk-7', conditions: { role: 'skater', share: 'normal' }, text: 'Your leading scorer: {player}.', text2: 'Nobody on the team had more points. The scoring was spread around, and he still finished on top.' },
  { id: 'mvp-sk-8', conditions: { role: 'skater', share: 'normal' }, text: '{player} led the team in scoring.', text2: 'He finished first on the club in points.' },
  { id: 'mvp-sk-3', conditions: { role: 'skater', share: 'huge' }, text: '{player}, and then everybody else.', text2: 'He was in on {shareWords} the goals. If he gets hurt next year, somebody else has to score.' },
  { id: 'mvp-sk-4', conditions: { role: 'skater', share: 'huge' }, text: '{player} was the {teamShort} offence.', text2: 'He was in on {shareWords} the goals. Every team that played you knew who to check.' },
  { id: 'mvp-sk-5', conditions: { role: 'skater', award: true }, text: '{player} won the {awardName}.', text2: 'He was your best player, and the voters had him as one of the best in the league.' },
  { id: 'mvp-sk-6', conditions: { role: 'skater', award: true }, text: 'A trophy for {player}.', text2: 'The {awardName} is his, and he won it playing for you.' },
  { id: 'mvp-g-1', conditions: { role: 'goalie' }, text: '{player} was your best player.', text2: 'You won games this year because of your goalie.' },
  { id: 'mvp-g-2', conditions: { role: 'goalie' }, text: 'The season was {player}’s.', text2: 'Nobody on the roster did more for you than the goalie.' },
  { id: 'mvp-g-3', conditions: { role: 'goalie', award: true }, text: 'Your goalie won the {awardName}.', text2: '{player} had the best season of any goalie in the league, and he had it for you.' },
  { id: 'mvp-g-4', conditions: { role: 'goalie', award: true }, text: '{player} took the {awardName}.', text2: 'The best goalie in the league this season plays for you.' },
]

/** ctx: kind = 'jump' | 'rookie' */
export const BREAKOUT_POOL: Pool = [
  { id: 'bo-jump-1', conditions: { kind: 'jump' }, text: '{player} broke out.', text2: 'He had a lot more points than last year, and the team needed them.' },
  { id: 'bo-jump-2', conditions: { kind: 'jump' }, text: 'The big step: {player}.', text2: 'He is not the player he was a year ago. Whatever he did last summer, he should do it again.' },
  { id: 'bo-jump-3', conditions: { kind: 'jump' }, text: 'Nobody took a bigger step than {player}.', text2: 'He scored a lot more than he did last season, and nobody on the club improved as much.' },
  { id: 'bo-rook-1', conditions: { kind: 'rookie' }, text: 'Rookie year: {player}.', text2: 'He is {age}, and it was his first season in the league. He looked like he belonged.' },
  { id: 'bo-rook-2', conditions: { kind: 'rookie' }, text: '{player} made the team and stayed.', text2: 'He is {age}, it was his first year, and he finished as one of your best {posPlural}.' },
  { id: 'bo-rook-3', conditions: { kind: 'rookie' }, text: 'The kid, {player}.', text2: 'He is {age} and he already played like a regular. His next contract will cost you.' },
]

/** ctx: verdict = 'won' | 'lost' | 'even' | 'early' */
export const YOUR_TRADE_POOL: Pool = [
  { id: 'yt-won-1', conditions: { verdict: 'won' }, text: 'Your biggest deal. It worked.', text2: '{summary} {gotName} did a lot more for you than {gaveName} did for them.' },
  { id: 'yt-won-2', conditions: { verdict: 'won' }, text: 'The trade that paid off.', text2: '{summary} You got the better of it.' },
  { id: 'yt-lost-1', conditions: { verdict: 'lost' }, text: 'Your biggest deal has not worked.', text2: '{summary} So far, {gaveName} has done more for them than {gotName} has done for you.' },
  { id: 'yt-lost-2', conditions: { verdict: 'lost' }, text: 'The trade people will bring up.', text2: '{summary} So far the other club got the better of it.' },
  { id: 'yt-even-1', conditions: { verdict: 'even' }, text: 'Your biggest deal of the year.', text2: '{summary} Both sides got about what they paid for. Ask again in two years.' },
  { id: 'yt-even-2', conditions: { verdict: 'even' }, text: 'The move of the year.', text2: '{summary} So far it looks fair for both clubs.' },
  { id: 'yt-buyhit-1', conditions: { verdict: 'buyHit' }, text: 'You paid in futures and {gotName} delivered.', text2: '{summary} The picks may turn into players one day. He helped you now.' },
  { id: 'yt-buyhit-2', conditions: { verdict: 'buyHit' }, text: 'Your biggest deal. It worked.', text2: '{summary} You gave up picks and got a good season for them.' },
  { id: 'yt-buy-1', conditions: { verdict: 'buy' }, text: 'Your biggest deal of the year.', text2: '{summary} You paid in picks and prospects, and it has not paid off yet.' },
  { id: 'yt-buy-2', conditions: { verdict: 'buy' }, text: 'Futures for help now.', text2: '{summary} The help has not been enough yet.' },
  { id: 'yt-sell-1', conditions: { verdict: 'sell' }, text: 'You traded {gaveName} for futures.', text2: '{summary} It will be a few years before anybody knows who won it.' },
  { id: 'yt-sell-2', conditions: { verdict: 'sell' }, text: 'A trade for the future.', text2: '{summary} You will not know for a few years.' },
  { id: 'yt-early-1', conditions: { verdict: 'early' }, text: 'Your biggest deal of the year.', text2: '{summary} Picks for picks. Nobody can grade this one yet.' },
  { id: 'yt-early-2', conditions: { verdict: 'early' }, text: 'Futures for futures.', text2: '{summary} Nobody will know who won it for years.' },
]

/** ctx: kind = 'bargain' | 'star' */
export const SIGNING_POOL: Pool = [
  { id: 'sg-barg-1', conditions: { kind: 'bargain' }, text: 'Best money you spent: {player}.', text2: 'He signed for {salaryWords} and played like he should cost twice that.' },
  { id: 'sg-barg-2', conditions: { kind: 'bargain' }, text: '{player} was a steal.', text2: 'You signed him cheap and he played like an expensive player.' },
  { id: 'sg-star-1', conditions: { kind: 'star' }, text: 'The big signing delivered.', text2: '{player} signed for {salaryWords}, and he played up to it.' },
  { id: 'sg-star-2', conditions: { kind: 'star' }, text: '{player} was worth the money.', text2: 'You paid him like a top player and he played like one.' },
]

/** ctx: kind = 'signing' | 'trade' */
export const WORST_CALL_POOL: Pool = [
  { id: 'wc-sign-1', conditions: { kind: 'signing' }, text: 'The signing you would take back.', text2: '{player} signed for {salaryWords} and gave you very little for it.' },
  { id: 'wc-sign-2', conditions: { kind: 'signing' }, text: 'Not every signing works.', text2: '{player} cost you {salaryWords} and never played up to it.' },
  { id: 'wc-trade-1', conditions: { kind: 'trade' }, text: 'The one you traded away.', text2: 'You sent {player} to the {oppShort}, and he had a very good year there.' },
  { id: 'wc-trade-2', conditions: { kind: 'trade' }, text: '{player} had a big year. Not for you.', text2: 'You traded him to the {oppShort}. They are happy with the deal.' },
]

/** ctx: stat = 'depth' | 'oneman' | 'shutouts' | 'overtime' | 'differential' | 'leaky' | 'rookies' */
export const STAT_POOL: Pool = [
  { id: 'st-depth-1', conditions: { stat: 'depth' }, text: 'Scoring by committee.', text2: '{count} different players scored twenty. Teams could not shut you down by stopping one line.' },
  { id: 'st-depth-2', conditions: { stat: 'depth' }, text: 'Everybody scored.', text2: 'You had twenty-goal scorers on more than one line.' },
  { id: 'st-oneman-1', conditions: { stat: 'oneman' }, text: 'A one-man offence.', text2: 'Nobody else on the roster got to twenty goals. {player} was the one player other teams had to stop.' },
  { id: 'st-oneman-2', conditions: { stat: 'oneman' }, text: 'Find him some help.', text2: '{player} was the only one to score twenty. He needs somebody to share it with.' },
  { id: 'st-so-1', conditions: { stat: 'shutouts' }, text: '{countWords} shutouts.', text2: '{player} was in goal for all of them.' },
  { id: 'st-so-2', conditions: { stat: 'shutouts' }, text: 'A lot of zeros for {player}.', text2: '{countWords} times this season, nobody scored on him.' },
  { id: 'st-ot-1', conditions: { stat: 'overtime' }, text: 'You lived in overtime.', text2: 'You lost game after game past regulation. Each one was a point left behind.' },
  { id: 'st-ot-2', conditions: { stat: 'overtime' }, text: 'Too many overtime losses.', text2: 'You were good enough to get to overtime and not good enough to win there.' },
  { id: 'st-gd-1', conditions: { stat: 'differential' }, text: 'You outscored almost everybody.', text2: 'The goal difference was among the best in the league.' },
  { id: 'st-gd-2', conditions: { stat: 'differential' }, text: 'You earned the wins.', text2: 'Teams that outscore the league by this much are usually very good.' },
  { id: 'st-leak-1', conditions: { stat: 'leaky' }, text: 'Too many goals against.', text2: 'You gave up more than you can win with. That has to be fixed this summer.' },
  { id: 'st-leak-2', conditions: { stat: 'leaky' }, text: 'A long year in your own end.', text2: 'You were outscored by a lot over the season.' },
  { id: 'st-rook-1', conditions: { stat: 'rookies' }, text: 'The kids played.', text2: 'Rookies did a good part of the scoring.' },
  { id: 'st-rook-2', conditions: { stat: 'rookies' }, text: 'The rookies scored.', text2: 'A good part of the offence came from players in their first season.' },
]

/* ── THE LEAGUE’S YEAR ─────────────────────────────────────────────────── */

/** ctx: kind = 'favourite' | 'longshot' | 'normal'; sweep = true/false */
export const CHAMPION_POOL: Pool = [
  { id: 'ch-norm-1', conditions: { kind: 'normal' }, text: 'The {teamShort} won the Cup.', text2: 'They beat the {oppShort} in the Final.' },
  { id: 'ch-norm-2', conditions: { kind: 'normal' }, text: 'Champions: the {teamShort}.', text2: '{springWinsCap} playoff wins, and the last one came against the {oppShort}.' },
  { id: 'ch-fav-1', conditions: { kind: 'favourite' }, text: 'The favourites won it.', text2: 'The {teamShort} were the best team in the regular season and the best in the playoffs. They beat the {oppShort} in the Final.' },
  { id: 'ch-fav-2', conditions: { kind: 'favourite' }, text: 'The best team won the Cup.', text2: 'The {teamShort} finished first in the season and beat the {oppShort} in the Final.' },
  { id: 'ch-long-1', conditions: { kind: 'longshot' }, text: 'Nobody saw the {teamShort} coming.', text2: 'They finished {rank} in the standings and won the whole thing anyway, beating the {oppShort} in the Final.' },
  { id: 'ch-long-2', conditions: { kind: 'longshot' }, text: 'A {rank}-place team lifted the Cup.', text2: 'The {teamShort} were ordinary all season and won four rounds in the spring. The {oppShort} lost the Final to them.' },
  { id: 'ch-sweep-1', conditions: { kind: 'normal', sweep: true }, text: 'The {teamShort} swept the Final.', text2: 'They beat the {oppShort} four straight.' },
  { id: 'ch-sweep-2', conditions: { kind: 'normal', sweep: true }, text: 'Four games and it was over.', text2: 'The {teamShort} swept the {oppShort} in the Final.' },
]

export const UPSET_POOL: Pool = [
  { id: 'up-1', text: 'Upset of the spring.', text2: 'The {teamShort} finished well behind the {oppShort} in the standings and knocked them out anyway, {result}.' },
  { id: 'up-2', text: 'Nobody had the {teamShort} in that series.', text2: 'The {oppShort} were well ahead of them in the standings and lost anyway.' },
  { id: 'up-3', text: 'The {oppShort} went home early.', text2: 'They were near the top of the league all season, and the {teamShort} beat them in {roundName}.' },
]

/** ctx: user = true/false; lottery = true/false; sold = another club's balls won the pick ({fromShort}) */
export const FIRST_OVERALL_POOL: Pool = [
  { id: 'fo-1', conditions: { user: false }, text: 'First overall: {player}.', text2: 'The {teamShort} had the first pick and took him.' },
  { id: 'fo-2', conditions: { user: false }, text: 'The {teamShort} took {player}.', text2: 'He went first overall. They will build around him for years.' },
  { id: 'fo-3', conditions: { user: false, lottery: true }, text: 'The lottery gave the {teamShort} {player}.', text2: 'They moved up on lottery night and used the first pick on him.' },
  { id: 'fo-4', conditions: { user: false, lottery: true }, text: 'The {teamShort} won the lottery and took {player}.', text2: 'He was the first pick in the draft.' },
  { id: 'fo-5', conditions: { user: true }, text: 'You took {player} first overall.', text2: 'You had the first pick, and he is the one you wanted. Now everybody will watch how he turns out.' },
  { id: 'fo-6', conditions: { user: true }, text: 'First overall: {player}, and he is yours.', text2: 'Most clubs go years without a first pick.' },
  { id: 'fo-7', conditions: { user: false, sold: true }, text: 'The {teamShort} took {player} first overall.', text2: 'The {fromShort} won the lottery, but the {teamShort} owned the pick.' },
  { id: 'fo-8', conditions: { user: false, sold: true }, text: 'First overall: {player}.', text2: 'The {fromShort} won the lottery with a pick they had traded. The {teamShort} used it.' },
  { id: 'fo-9', conditions: { user: true, sold: true }, text: 'You took {player} first overall.', text2: 'The {fromShort} won the lottery, and you owned their pick.' },
  { id: 'fo-10', conditions: { user: true, sold: true }, text: 'First overall: {player}, and he is yours.', text2: 'He came with the {fromShort} pick. They won the lottery and had to watch you use it.' },
]

/** ctx: userWinner = true/false */
export const AWARDS_POOL: Pool = [
  { id: 'aw-1', conditions: { userWinner: false }, text: 'The awards.', text2: '{mvp} is the league’s most valuable player. Nobody from your club won one.' },
  { id: 'aw-2', conditions: { userWinner: false }, text: 'Awards night.', text2: '{mvp} was the MVP. None of the trophies went to your players this time.' },
  { id: 'aw-3', conditions: { userWinner: true, userMvp: false }, text: 'Awards night, and one of yours won.', text2: '{mvp} is the MVP. {userWinners} won for your club.' },
  { id: 'aw-4', conditions: { userWinner: true, userMvp: false }, text: 'The awards, and one is yours.', text2: '{userWinners} won a trophy. {mvp} was named most valuable player.' },
  { id: 'aw-5', conditions: { userWinner: true, userMvp: true }, text: 'The MVP plays for you.', text2: '{mvp} is the most valuable player in the league. {otherWinners}' },
  { id: 'aw-6', conditions: { userWinner: true, userMvp: true }, text: 'Your club won the big one.', text2: 'The {mvpAward} went to {mvp}. {otherWinners}' },
]

export const RECORD_POOL: Pool = [
  { id: 'rec-1', text: 'A league record fell.', text2: '{player} went past {prevName}’s mark from {prevYear}. {other}' },
  { id: 'rec-2', text: '{player} set a record.', text2: 'The old one was {prevName}’s, from {prevYear}. {other}' },
  { id: 'rec-3', text: 'There is a new record to beat.', text2: '{player} took the single-season mark from {prevName} ({prevYear}). {other}' },
]

export const MILESTONE_POOL: Pool = [
  { id: 'ms-1', text: 'The milestones.', text2: '{lead}' },
  { id: 'ms-2', text: 'Milestone year.', text2: '{lead}' },
]

export const RETIREMENT_POOL: Pool = [
  { id: 'ret-1', text: 'They retired this year.', text2: '{lead} retired after {seasonsWords} seasons. {others}' },
  { id: 'ret-2', text: '{leadShort} is done.', text2: '{seasonsWordsCap} seasons, and he is retiring. {others}' },
  { id: 'ret-3', text: 'A big name retired.', text2: '{lead} retired. {others}' },
]

/** ctx: veteran = true/false (31+) */
export const LEAGUE_BREAKOUT_POOL: Pool = [
  { id: 'lb-1', conditions: { veteran: false }, text: 'The breakout of the year.', text2: '{player} of the {teamShort} had a much quieter season last year. This year he was one of the best in the league.' },
  { id: 'lb-2', conditions: { veteran: false }, text: 'Where did that come from, {player}?', text2: 'The {teamShort} {posWord} was nowhere near this last season. Now every team has to plan for him.' },
  { id: 'lb-3', conditions: { veteran: false }, text: '{player} had a breakout year.', text2: 'He had a lot more points than he did last season.' },
  { id: 'lb-4', conditions: { veteran: true }, text: '{player} is {age} and had a big year.', text2: 'Most players are slowing down at that age. The {teamShort} {posWord} got better.' },
  { id: 'lb-5', conditions: { veteran: true }, text: 'The best comeback was an old man’s.', text2: '{player} is {age}, and he had a much better year for the {teamShort} than the one before.' },
]

/** ctx: cup = true/false */
export const LEAGUE_TRADE_POOL: Pool = [
  { id: 'lt-1', conditions: { cup: false }, text: 'The biggest deal in the league.', text2: '{summary}' },
  { id: 'lt-2', conditions: { cup: false }, text: 'The trade everyone talked about.', text2: '{summary}' },
  { id: 'lt-3', conditions: { cup: true }, text: 'The trade that won a Cup.', text2: '{summary} The {teamShort} went on to win the Cup.' },
  { id: 'lt-4', conditions: { cup: true }, text: 'They went for it and won.', text2: '{summary} A few months later the {teamShort} were champions.' },
]

export const COACHING_POOL: Pool = [
  { id: 'cc-1', text: 'Coaches lost their jobs.', text2: '{lead} It was a bad year to be on the hot seat.' },
  { id: 'cc-2', text: 'New faces behind the bench.', text2: '{lead}' },
]

/** The season off the ice. ctx: heat = 'coach' | 'request' | 'room'.
 *  slots: {lead} {countWords} */
export const OFF_ICE_POOL: Pool = [
  { id: 'oi-c1', conditions: { heat: 'coach' }, text: 'Questions about the coach.', text2: '{lead} The press asked, and you had to answer.' },
  { id: 'oi-c2', conditions: { heat: 'coach' }, text: 'The coach was under pressure.', text2: '{lead} You spent part of the year answering for him.' },
  { id: 'oi-c3', conditions: { heat: 'coach' }, text: 'The coach was in the news.', text2: '{lead} People talked about him all year.' },
  { id: 'oi-r1', conditions: { heat: 'request' }, text: 'Somebody wanted out.', text2: '{lead} You had to deal with it during the season.' },
  { id: 'oi-r2', conditions: { heat: 'request' }, text: 'Players came to see you.', text2: '{lead} The room gave you work this year.' },
  { id: 'oi-r3', conditions: { heat: 'request' }, text: 'Off the ice.', text2: '{lead} {countWords} things you had to handle away from the rink.' },
  { id: 'oi-m1', conditions: { heat: 'room' }, text: 'Off the ice.', text2: '{lead} {countWords} things you had to handle away from the rink.' },
  { id: 'oi-m2', conditions: { heat: 'room' }, text: 'The dressing room had news too.', text2: '{lead} You had some of it on your desk.' },
  { id: 'oi-m3', conditions: { heat: 'room' }, text: 'What happened in the room.', text2: '{lead} The rest is in the season chronicle.' },
]

/* ── HISTORY ───────────────────────────────────────────────────────────── */

/** ctx: found = true/false (a prior mark exists in the book) */
export const SINCE_POOL: Pool = [
  { id: 'since-1', conditions: { found: true }, text: 'First {mark} since {sinceYear}.', text2: '{player} of the {teamShort} did it. The league had waited {gapWords}.' },
  { id: 'since-2', conditions: { found: true }, text: 'The first {mark} in {gapWords}: {player}.', text2: 'The last {mark} was in {sinceYear}.' },
  { id: 'since-3', conditions: { found: false }, text: 'A {mark}.', text2: '{player} did something nobody else has in {depthWords} of league records.' },
  { id: 'since-4', conditions: { found: false }, text: 'The first {mark} on record.', text2: '{player} did it. There is no other in {depthWords} of league records.' },
]

export const DROUGHT_POOL: Pool = [
  { id: 'dr-1', text: 'They finally won it again.', text2: 'The {teamShort} won the Cup for the first time since {lastYear}. {gapWordsCap} is a long wait.' },
  { id: 'dr-2', text: '{gapWordsCap} without a Cup, and now they have one.', text2: 'The {teamShort} last won in {lastYear}.' },
]

export const FIRST_CUP_POOL: Pool = [
  { id: 'fc-1', text: 'Their first Cup.', text2: 'The {teamShort} had never won it in {depthWords} of league history.' },
  { id: 'fc-2', text: 'The {teamShort} had never won before.', text2: 'This is their first championship in {depthWords} of league records.' },
]

/** ctx: kind = 'repeat' | 'threepeat' | 'dynasty' */
export const DYNASTY_POOL: Pool = [
  { id: 'dy-rep-1', conditions: { kind: 'repeat' }, text: 'Back-to-back.', text2: 'The {teamShort} won it again. With the salary cap, not many teams can.' },
  { id: 'dy-rep-2', conditions: { kind: 'repeat' }, text: 'Two in a row for the {teamShort}.', text2: 'Everybody had a year to work out how to beat them, and nobody could.' },
  { id: 'dy-3p-1', conditions: { kind: 'threepeat' }, text: 'Three straight.', text2: 'The {teamShort} have won the last three Cups. That is a dynasty.' },
  { id: 'dy-3p-2', conditions: { kind: 'threepeat' }, text: 'Dynasty.', text2: 'The {teamShort} won their third Cup in a row.' },
  { id: 'dy-dyn-1', conditions: { kind: 'dynasty' }, text: 'They won it again.', text2: 'The {teamShort} have won {countWords} of the last {windowWords} championships.' },
  { id: 'dy-dyn-2', conditions: { kind: 'dynasty' }, text: 'The {teamShort} keep winning.', text2: 'That is {countWords} titles in {windowWords} years.' },
]

/* ── HINDSIGHT ─────────────────────────────────────────────────────────── */

/** ctx: kind = 'passed' | 'steal'; award = true/false */
export const HS_DRAFT_POOL: Pool = [
  { id: 'hd-pass-1', conditions: { kind: 'passed' }, text: 'You passed on him at #{userPick}.', text2: 'In {draftYear} you took {userPlayer}. The {laterTeamShort} took {laterPlayer} at #{laterPick}, and he has been the better player.' },
  { id: 'hd-pass-2', conditions: { kind: 'passed' }, text: 'The one you did not take.', text2: '{laterPlayer} was still on the board when you picked {userPlayer} at #{userPick} in {draftYear}. The {laterTeamShort} took him at #{laterPick}.' },
  { id: 'hd-pass-3', conditions: { kind: 'passed', award: true }, text: 'You passed on him at #{userPick}. He just won the {laterAward}.', text2: 'In {draftYear} you took {userPlayer}. {laterPlayer} went to the {laterTeamShort} at #{laterPick}.' },
  { id: 'hd-pass-4', conditions: { kind: 'passed', award: true }, text: '{laterPlayer}: {laterAward} winner. Not your pick.', text2: 'You could have had him at #{userPick} in {draftYear} and took {userPlayer}. The {laterTeamShort} got him at #{laterPick}.' },
  { id: 'hd-steal-1', conditions: { kind: 'steal' }, text: 'Your pick at #{userPick} was a good one.', text2: '{userPlayer} has been better than nearly everybody picked ahead of him in {draftYear}.' },
  { id: 'hd-steal-2', conditions: { kind: 'steal' }, text: 'The steal of the {draftYear} draft.', text2: '{userPlayer} went #{userPick}. Your scouts had him right.' },
  { id: 'hd-steal-3', conditions: { kind: 'steal', award: true }, text: 'Taken #{userPick}. Now a {userAward} winner.', text2: 'The clubs ahead of you passed on {userPlayer} in {draftYear}, and you took him.' },
  { id: 'hd-steal-4', conditions: { kind: 'steal', award: true }, text: '{userPlayer} should have gone earlier.', text2: 'A #{userPick} pick in {draftYear}, and now the {userAward} winner.' },
]

/** ctx: verdict = 'won' | 'lost' */
export const HS_TRADE_POOL: Pool = [
  { id: 'ht-won-1', conditions: { verdict: 'won' }, text: 'The {tradeYear} trade: you won it.', text2: 'You sent {gaveSummary} to the {oppShort} for {gotSummary}. Since the deal, {gotName} has given you far more than {gaveName} has given them.' },
  { id: 'ht-won-2', conditions: { verdict: 'won' }, text: 'Remember the {oppShort} trade?', text2: 'In {tradeYear} you gave up {gaveSummary} for {gotSummary}. You got the better of it.' },
  { id: 'ht-won-3', conditions: { verdict: 'won' }, text: 'You beat the {oppShort} on that one.', text2: 'Back in {tradeYear}: {gaveSummary} out, {gotSummary} in. Their GM would like that one back.' },
  { id: 'ht-won-4', conditions: { verdict: 'won' }, text: 'The {tradeYear} trade still looks good.', text2: 'You sent {gaveSummary} to the {oppShort} for {gotSummary}. {gotName} is still helping you.' },
  { id: 'ht-lost-1', conditions: { verdict: 'lost' }, text: 'The {tradeYear} trade: you lost it.', text2: 'You sent {gaveSummary} to the {oppShort} for {gotSummary}. Since then {gaveName} has done more for them than {gotName} has done for you.' },
  { id: 'ht-lost-2', conditions: { verdict: 'lost' }, text: 'That {oppShort} trade looks bad now.', text2: 'In {tradeYear} you gave up {gaveSummary} for {gotSummary}. They got the better players.' },
  { id: 'ht-lost-3', conditions: { verdict: 'lost' }, text: 'The {oppShort} got the better of it.', text2: 'Back in {tradeYear}: {gaveSummary} out, {gotSummary} in. You would not do it again.' },
  { id: 'ht-lost-4', conditions: { verdict: 'lost' }, text: 'A trade people still bring up.', text2: 'In {tradeYear} you moved {gaveSummary} to the {oppShort} for {gotSummary}. {gaveName} is why.' },
]

/** ctx: kind = 'bustRight' | 'starRight' | 'starWrong' | 'bustWrong' */
export const HS_SCOUT_POOL: Pool = [
  { id: 'hs-br-1', conditions: { kind: 'bustRight' }, text: 'Your scout called this one.', text2: 'In {draftYear}, {scout} had {player} as {calledRole}, and the league took him #{pick}. {yearsWordsCap} later he is {nowRole}.' },
  { id: 'hs-br-2', conditions: { kind: 'bustRight' }, text: '{scout} was right about {player}.', text2: 'He went #{pick} in {draftYear}, and your scout had him as {calledRole}. That is what he is.' },
  { id: 'hs-sr-1', conditions: { kind: 'starRight' }, text: '{scout} saw it first.', text2: 'In {draftYear} his report on {player} said {calledRole}, and that is what he became.' },
  { id: 'hs-sr-2', conditions: { kind: 'starRight' }, text: 'The scouting report was right.', text2: '{scout} had {player} as {calledRole} when he went #{pick}. He is.' },
  { id: 'hs-sw-1', conditions: { kind: 'starWrong' }, text: 'The report that missed.', text2: '{scout} projected {player} as {calledRole} in {draftYear}. {yearsWordsCap} later he is {nowRole}.' },
  { id: 'hs-sw-2', conditions: { kind: 'starWrong' }, text: 'Scouts miss sometimes.', text2: 'The {draftYear} report on {player} said {calledRole}. He is {nowRole}.' },
  { id: 'hs-bw-1', conditions: { kind: 'bustWrong' }, text: '{player} beat the scouting report.', text2: 'In {draftYear} the report said {calledRole} at best. He is {nowRole}.' },
  { id: 'hs-bw-2', conditions: { kind: 'bustWrong' }, text: 'The scouts had {player} too low.', text2: 'They had him as {calledRole} in {draftYear}. Now he is {nowRole}.' },
]

/** ctx: kind = 'regret' | 'relief' */
export const HS_WALKED_POOL: Pool = [
  { id: 'hw-reg-1', conditions: { kind: 'regret' }, text: 'You let {player} walk.', text2: 'He signed with the {teamShort} last summer and had a very good year.' },
  { id: 'hw-reg-2', conditions: { kind: 'regret' }, text: 'The one who left.', text2: '{player} left as a free agent, and the {teamShort} got a good year out of him.' },
  { id: 'hw-rel-1', conditions: { kind: 'relief' }, text: 'Letting {player} go was the right call.', text2: 'The {teamShort} paid him {salaryWords}. They did not get much for it.' },
  { id: 'hw-rel-2', conditions: { kind: 'relief' }, text: 'The contract you did not give.', text2: '{player} took {salaryWords} from the {teamShort} and had a quiet year.' },
]

/* ── OUTRO ─────────────────────────────────────────────────────────────── */

/** ctx: result as RUN_POOL */
export const OUTRO_POOL: Pool = [
  { id: 'out-champ', conditions: { result: 'champ' }, text: 'Your {season}.', text2: 'Champions. Enjoy the summer.' },
  { id: 'out-final', conditions: { result: 'final' }, text: 'Your {season}.', text2: 'One series short of the Cup.' },
  { id: 'out-semi', conditions: { result: 'semi' }, text: 'Your {season}.', text2: 'You were in the last four.' },
  { id: 'out-lastfour', conditions: { result: 'lastFour' }, text: 'Your {season}.', text2: 'You were in the last four.' },
  { id: 'out-d2title', conditions: { result: 'd2title' }, text: 'Your {season}.', text2: 'Division One is next.' },
  { id: 'out-d2final', conditions: { result: 'd2final' }, text: 'Your {season}.', text2: 'You played in the Division Two final.' },
  { id: 'out-d2semi', conditions: { result: 'd2semi' }, text: 'Your {season}.', text2: 'You were two rounds from winning Division Two.' },
  { id: 'out-relegated', conditions: { result: 'relegated' }, text: 'Your {season}.', text2: 'Division Two is next.' },
  { id: 'out-goingup', conditions: { result: 'goingUp' }, text: 'Your {season}.', text2: 'Division One is next.' },
  { id: 'out-second', conditions: { result: 'second' }, text: 'Your {season}.', text2: 'You won a round.' },
  { id: 'out-first', conditions: { result: 'first' }, text: 'Your {season}.', text2: 'You made the playoffs and lost in the first round.' },
  { id: 'out-missed', conditions: { result: 'missed' }, text: 'Your {season}.', text2: 'No playoffs. The draft and free agency are next.' },
]
