/**
 * The pre-game playoff meeting's lines (docs/PLAYOFFS.md §2). Same room as the
 * regular-season staff meeting (staffMeetingScene.ts), same voices: the head
 * coach on the goalie, the physio on a man who wants to play hurt, the
 * assistant coach on the matchup. Pools, picked around what the room said at
 * its last meetings. Every slot is a fact the career layer computed.
 */
import type { ContentVariant } from '@engine/story/contentEngine'

/** Head coach opens. ctx: stakes. Slots: {n} {opp} {series} */
export const PLAYOFF_OPEN_POOL: ContentVariant[] = [
  { id: 'po.open.g1.a', conditions: { stakes: 'opener' }, text: `Game 1 against {opp}. A few things to settle before the morning skate.` },
  { id: 'po.open.g1.b', conditions: { stakes: 'opener' }, text: `{opp} in Game 1. Here's what we need from you before we post the lineup.` },
  { id: 'po.open.g1.c', conditions: { stakes: 'opener' }, text: `First game of the series. Let's get the lineup right and get out of here.` },
  { id: 'po.open.n.a', conditions: { stakes: 'normal' }, text: `{series}. Game {n} next, and a couple of calls to make.` },
  { id: 'po.open.n.b', conditions: { stakes: 'normal' }, text: `Game {n}. {series}. Here's where we are.` },
  { id: 'po.open.n.c', conditions: { stakes: 'normal' }, text: `Quick one before Game {n}. {series}.` },
  { id: 'po.open.cl.a', conditions: { stakes: 'closeout' }, text: `Game {n}, and we can close it out. Nobody gets comfortable.` },
  { id: 'po.open.cl.b', conditions: { stakes: 'closeout' }, text: `{series}. One more win. Let's not give them a reason to believe.` },
  { id: 'po.open.cl.c', conditions: { stakes: 'closeout' }, text: `We can finish it in Game {n}. Same approach, same lineup, unless something in here changes it.` },
  { id: 'po.open.el.a', conditions: { stakes: 'elimination' }, text: `Game {n}, and if we lose it we're done. I want the best twenty we have.` },
  { id: 'po.open.el.b', conditions: { stakes: 'elimination' }, text: `{series}. Win or go home. Let's make the calls.` },
  { id: 'po.open.el.c', conditions: { stakes: 'elimination' }, text: `Elimination game. Nothing gets held back.` },
  { id: 'po.open.g7.a', conditions: { stakes: 'game7' }, text: `Game 7. I don't need to say much. Here are the lineup questions.` },
  { id: 'po.open.g7.b', conditions: { stakes: 'game7' }, text: `One game for the series. Everything we've got goes in.` },
  { id: 'po.open.g7.c', conditions: { stakes: 'game7' }, text: `Game 7 against {opp}. Last decisions of the series, then it's on the players.` },
]

/** Head coach on the net. ctx: lean ('switch' | 'ride'). Slots: {starter} {sline} {backup} {bline} */
export const PLAYOFF_GOALIE_POOL: ContentVariant[] = [
  { id: 'po.gk.sw.a', conditions: { lean: 'switch' }, text: `{starter} is at {sline} in this series. I'd go to {backup}, who gave us {bline}, and see if it changes the look.` },
  { id: 'po.gk.sw.b', conditions: { lean: 'switch' }, text: `We're not getting saves. {starter} has {sline}. {backup} gave us {bline} and I'd start him.` },
  { id: 'po.gk.sw.c', conditions: { lean: 'switch' }, text: `I'd change the goalie. {starter}: {sline}, and the room knows it. {backup} is ready.` },
  { id: 'po.gk.rd.a', conditions: { lean: 'ride' }, text: `{starter} hasn't been good, {sline}. I'd still ride him. Pulling him now tells the room we've panicked.` },
  { id: 'po.gk.rd.b', conditions: { lean: 'ride' }, text: `{sline} isn't good enough, but you don't win a round by chasing goalies. I'd stay with {starter}.` },
  { id: 'po.gk.rd.c', conditions: { lean: 'ride' }, text: `I'm not pulling {starter}. {sline}, yes. But {backup} at {bline} isn't the answer either.` },
]

/** Physio on a man who wants to play hurt. ctx: elimination. Slots: {name} {games} {injury} ({Injury} at a sentence start) */
export const PLAYOFF_HURT_POOL: ContentVariant[] = [
  { id: 'po.hurt.a', conditions: { elimination: false }, text: `{name} wants to play. {Injury}, {games} out if we rest it. He can dress, but he'll be heavy-legged and likelier to get hurt again.` },
  { id: 'po.hurt.b', conditions: { elimination: false }, text: `{name} has asked to be cleared. {Injury}; rested, he's back in {games}. Played on, it stays sore and the legs go.` },
  { id: 'po.hurt.c', conditions: { elimination: false }, text: `My advice is to keep {name} out. {Injury}, {games}. He'll tell you he's fine. He isn't yet.` },
  { id: 'po.hurt.el.a', conditions: { elimination: true }, text: `It's an elimination game and {name} wants in. {Injury}, {games} out by the book. Medically I'd keep him out; I know what the game is.` },
  { id: 'po.hurt.el.b', conditions: { elimination: true }, text: `{name} will play through {injury} if you let him. The book says {games}. Your call, with the season on it.` },
  { id: 'po.hurt.el.c', conditions: { elimination: true }, text: `{name} has been in the training room all day asking. {Injury}. I'd hold him, but I won't pretend tomorrow is an ordinary game.` },
]

/** Head coach answering the physio. ctx: stance ('for' = let him play | 'against'). Slots: {name} */
export const PLAYOFF_HURT_REPLY_POOL: ContentVariant[] = [
  { id: 'po.hurt.rp.for.a', conditions: { stance: 'for' }, text: `If he can skate, I want him. It's the playoffs.` },
  { id: 'po.hurt.rp.for.b', conditions: { stance: 'for' }, text: `Every guy in that room is playing with something. Put {name} in.` },
  { id: 'po.hurt.rp.for.c', conditions: { stance: 'for' }, text: `I'll take {name} at three-quarters over anybody else at full.` },
  { id: 'po.hurt.rp.ag.a', conditions: { stance: 'against' }, text: `Agreed. I'd rather have him for the next round.` },
  { id: 'po.hurt.rp.ag.b', conditions: { stance: 'against' }, text: `Keep him out. A hurt player gets exposed this time of year.` },
  { id: 'po.hurt.rp.ag.c', conditions: { stance: 'against' }, text: `No. We've got guys who can do his job for a game or two.` },
]

/** Assistant coach on the matchup. ctx: lean ('on' | 'off'), home. Slots: {star} {sline} {opp} */
export const PLAYOFF_MATCHUP_POOL: ContentVariant[] = [
  { id: 'po.mu.on.h.a', conditions: { lean: 'on', home: true }, text: `{star} has {sline} in the series. We have last change next game. I want our checkers on him every shift we can get.` },
  { id: 'po.mu.on.h.b', conditions: { lean: 'on', home: true }, text: `We're at home, so we get the matchup. {star} ({sline}) sees our shutdown line, and nobody else does.` },
  { id: 'po.mu.on.h.c', conditions: { lean: 'on', home: true }, text: `Last change is ours. Let's use it on {star}. He has {sline}.` },
  { id: 'po.mu.on.r.a', conditions: { lean: 'on', home: false }, text: `{star} has {sline}. They have the last change, but I'd still chase the matchup when we can.` },
  { id: 'po.mu.on.r.b', conditions: { lean: 'on', home: false }, text: `On the road it's harder, but {star} is the series. {sline}. I want our best defenders out against him.` },
  { id: 'po.mu.on.r.c', conditions: { lean: 'on', home: false }, text: `I'd keep chasing {star}, even without last change. {sline} is too much to leave alone.` },
  { id: 'po.mu.off.a', conditions: { lean: 'off' }, text: `I'd roll four lines. {star} has {sline}, and chasing him shortens our bench.` },
  { id: 'po.mu.off.b', conditions: { lean: 'off' }, text: `We don't need to hunt {star}. {sline}. Play our game and let the lines come.` },
  { id: 'po.mu.off.c', conditions: { lean: 'off' }, text: `Matching on {star} hasn't bought us anything: {sline}. I'd go back to rolling the lines.` },
]
