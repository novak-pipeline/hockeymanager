/**
 * What gets written about the hockey soul leftovers (docs/HOCKEY-SOUL.md): a goalie who has lost or found it, a night
 * that stays with a man, the outdoor game, and a former player's first job.
 */
import type { ContentVariant } from './contentEngine'

const v = (id: string, conditions: NonNullable<ContentVariant['conditions']>, text: string, text2: string): ContentVariant => ({ id, conditions, text, text2 })

/** The goalie coach to the GM. Slots: {last} {lastPoss} {opp} (a nickname) {n} and {N} (a word) {ga} {sa} {sv}. */
export const GOALIE_MIND_POOL: ContentVariant[] = [
  v('gm.shutouts.a', { why: 'shutouts' }, `{last} is seeing everything`, `{N} straight shutouts, {sa} shots. I'd leave him alone and keep him in.`),
  v('gm.shutouts.b', { why: 'shutouts' }, `Nobody can score on {last}`, `{sa} shots over {n} games and none of them went in. Nothing I tell him this week makes that better, so I'm staying out of his way.`),
  v('gm.shutouts.c', { why: 'shutouts' }, `{N} shutouts running for {last}`, `The {opp} were the latest to get nothing. He's as sure of himself as a goalie gets. Keep giving him the net.`),
  v('gm.shutout.a', { why: 'shutout' }, `{last} has his game`, `{sa} shots from the {opp} and nothing past him. He's a confident goalie right now, and he's a better one for it.`),
  v('gm.shutout.b', { why: 'shutout' }, `{last} after the shutout`, `He stopped all {sa} against the {opp}. He's in a good place. I'd ride it.`),
  v('gm.shutout.c', { why: 'shutout' }, `Good place for {last} to be`, `He just shut out the {opp} on {sa} shots, and it had been coming. He should have the net again next time.`),
  v('gm.goodRun.a', { why: 'goodRun' }, `{last} is feeling it`, `{sv} over his last {n}. I'd ride him while it lasts.`),
  v('gm.goodRun.b', { why: 'goodRun' }, `{last} has settled in`, `{ga} goals on {sa} shots in his last {n}. He's sure of himself, and it shows on the second and third chances.`),
  v('gm.goodRun.c', { why: 'goodRun' }, `The net is {lastPoss} right now`, `{N} games at {sv}. When a goalie gets like this you find him starts.`),
  v('gm.wonNet.a', { why: 'wonNet' }, `{last} likes being the man`, `He has the net now and he's playing like he means to keep it. Let him have a few in a row.`),
  v('gm.wonNet.b', { why: 'wonNet' }, `The net suits {last}`, `Knowing the job is his has done him good. I'd stay with him.`),
  v('gm.wonNet.c', { why: 'wonNet' }, `{last} since he took over the net`, `Being the number one agrees with him. No reason to change it back yet.`),
  v('gm.shelled.a', { why: 'shelled' }, `{last} is fighting the puck`, `{ga} on {sa} shots against the {opp}, and he wasn't sure of himself going in. It costs him a goal here and there, no more than that. A night off and some easy work and he'll come back.`),
  v('gm.shelled.b', { why: 'shelled' }, `Rough one for {last}`, `The {opp} put {ga} past him. It's in his head, and it passes. A night at the end of the bench would do no harm.`),
  v('gm.shelled.c', { why: 'shelled' }, `{last} needs a good one`, `He gave up {ga} to the {opp} and he's second-guessing the ones he normally eats. I've got him on simple stuff this week. Goalies get through this.`),
  v('gm.roughRun.a', { why: 'roughRun' }, `{last} has lost his feel for it`, `{sv} over his last {n}. We're back to basics in practice. It comes back on its own if we don't make a fuss.`),
  v('gm.roughRun.b', { why: 'roughRun' }, `A bad stretch for {last}`, `{ga} goals on {sa} shots in {n} games. He knows the number, so I don't bring it up. One solid night turns it.`),
  v('gm.roughRun.c', { why: 'roughRun' }, `{last} isn't himself`, `{N} games at {sv}. I'd find him a softer start, or a night on the bench. He'll be fine either way.`),
  v('gm.lostNet.a', { why: 'lostNet' }, `{last} took it hard`, `Losing the net stung. A start in the next couple of weeks would help, and time will do the rest.`),
  v('gm.lostNet.b', { why: 'lostNet' }, `{last} on the other end of the bench`, `He's not over losing the net yet. He'll come around. A start would speed it up.`),
  v('gm.lostNet.c', { why: 'lostNet' }, `{last} without the net`, `Going from starter to opening the door for line changes is hard on anybody, and it shows. It won't last.`),
]

/** One mail when a man of ours is marked for good. Slots: {name} {last} {opp} (nickname) {n} {N} (a word). */
export const MARK_POOL: ContentVariant[] = [
  v('mk.cup.a', { why: 'cupGoal' }, `{last} will always have that goal`, `He won the Cup with it, against the {opp}. Nobody in that room will wonder again who wants the puck in the spring. It stays with him.`),
  v('mk.cup.b', { why: 'cupGoal' }, `The goal that won it was {lastPoss}`, `Some players go a whole career without one like it. He knows now that he can, and that comes back every April.`),
  v('mk.cup.c', { why: 'cupGoal' }, `{name}, Cup winner`, `His goal beat the {opp} for the championship. He'll carry that into every playoff game he plays.`),
  v('mk.g7.a', { why: 'gameSevenGoal' }, `{last} ended a Game 7`, `Overtime, season on the line, and it was his shot that beat the {opp}. A man doesn't forget he can do that.`),
  v('mk.g7.b', { why: 'gameSevenGoal' }, `Game 7, overtime, {last}`, `He put the {opp} out. The next time a series gets tight he's been there, and it shows in how he plays them.`),
  v('mk.g7.c', { why: 'gameSevenGoal' }, `{name} and the {opp}`, `He finished them in overtime of a Game 7. That's a night that follows a player around, in a good way.`),
  v('mk.so.a', { why: 'gameSevenShutout' }, `{last} shut the door in a Game 7`, `Nothing for the {opp} with everything on it. He'll go into the next one believing it.`),
  v('mk.so.b', { why: 'gameSevenShutout' }, `A Game 7 shutout for {last}`, `The {opp} had their season on the line and never beat him. That stays with a goalie.`),
  v('mk.so.c', { why: 'gameSevenShutout' }, `{name} against the {opp}`, `Game 7, and he gave up nothing. He's a playoff goalie from here on.`),
  v('mk.cap.a', { why: 'captain' }, `{last} lifted it first`, `He's the captain of a champion now. When he talks, the room goes quiet, and that will be true wherever he plays.`),
  v('mk.cap.b', { why: 'captain' }, `Captain of the champions`, `{name} took the Cup before anybody else touched it. Players listen to that for the rest of a man's career.`),
  v('mk.cap.c', { why: 'captain' }, `{last} is a different kind of captain now`, `He led a team to the Cup. The young ones will want to know how, and he can tell them.`),
  v('mk.back.a', { why: 'injury' }, `{last} is all the way back`, `He missed {n} games hurt. He's played forty since, and he wants it more than he did before.`),
  v('mk.back.b', { why: 'injury' }, `Forty games since the injury for {last}`, `{N} games out, and he came back and stayed in. He's a harder worker than the one who got hurt.`),
  v('mk.back.c', { why: 'injury' }, `{name} made it back`, `{N} games is a long time to sit and watch. It has made him more stubborn, and that's staying.`),
  v('mk.sold.a', { why: 'trade' }, `{last} got a lesson in the business`, `{N} seasons with the {opp} and they traded him. He'll be a pro here. Don't expect him to take a cent less to stay.`),
  v('mk.sold.b', { why: 'trade' }, `{name} gave the {opp} {n} seasons`, `Then they moved him. He's ours now, and he won't fall for a sweater again so easily.`),
  v('mk.sold.c', { why: 'trade' }, `After {n} seasons, {last} had to pack`, `The {opp} sent him here without him asking. Loyalty is a word he'll use more carefully from now on.`),
]

/** A man who played for the GM's club takes a job with another one. Slots: {name} {last} {gp} {team} {job} {season}. */
export const OUR_RETIREE_JOB_POOL: ContentVariant[] = [
  { id: 'orj.a', text: `{name} lands with the {team}`, text2: `He's {job} there now. {last} played {gp} games for us and retired after {season}.` },
  { id: 'orj.b', text: `One of ours: {name} is {job}`, text2: `The {team} hired him. He had {gp} games in our sweater before he stopped in {season}.` },
  { id: 'orj.c', text: `The {team} hire {name}`, text2: `You'll remember him from {gp} games here. He starts as {job}.` },
  { id: 'orj.d', text: `{name} has a job in hockey again`, text2: `He's {job} with the {team}. {gp} of his games were for this club.` },
]

/** The league names an outdoor game. Slots: {home} {away} (nicknames) {city} {date} ("New Year's Day" / "February 14"). */
export const OUTDOOR_NAMED_POOL: ContentVariant[] = [
  v('od.n.oursHome.a', { ours: 'home' }, `We play outside on {date}`, `The league has given us an outdoor game. The {away} come here, under the open sky.`),
  v('od.n.oursHome.b', { ours: 'home' }, `Outdoor game for us on {date}`, `Our home game against the {away} moves outside. Same two points, a lot colder.`),
  v('od.n.oursHome.c', { ours: 'home' }, `{date}: the {away}, outdoors`, `The league picked us to host. Tell the players to pack something warm.`),
  v('od.n.oursAway.a', { ours: 'away' }, `We play outside on {date}`, `The {home} host us in an outdoor game in {city}. It was on the schedule anyway. Now it has no roof.`),
  v('od.n.oursAway.b', { ours: 'away' }, `Outdoor game in {city} on {date}`, `Our trip to the {home} moves outside. It still counts for two points.`),
  v('od.n.oursAway.c', { ours: 'away' }, `{date}: outdoors against the {home}`, `The league picked our game in {city}. Tell the players to pack something warm.`),
  v('od.n.none.a', { ours: 'no' }, `{home} and {away} get an outdoor game`, `They play outside in {city} on {date}.`),
  v('od.n.none.b', { ours: 'no' }, `Outdoor game goes to {city}`, `The {home} host the {away} in the open air on {date}.`),
  v('od.n.none.c', { ours: 'no' }, `{date}: hockey outside in {city}`, `The league has moved the game between the {away} and the {home} outdoors.`),
  v('od.n.none.d', { ours: 'no' }, `No roof for {away} at {home}`, `Their game on {date} will be played outside in {city}.`),
]

/** The morning after. Slots: {winner} {loser} (nicknames) {city} {score} {how} ("" / " in overtime" / " in a shootout") {temp}. */
export const OUTDOOR_RESULT_POOL: ContentVariant[] = [
  v('od.r.clear.a', { sky: 'clear' }, `{winner} win outdoors, {score}`, `They beat the {loser}{how} in {city} under a clear sky. It was {temp} at the drop of the puck.`),
  v('od.r.clear.b', { sky: 'clear' }, `{winner} take the outdoor game`, `{score} over the {loser}{how}. {temp} in {city} and not a cloud.`),
  v('od.r.clear.c', { sky: 'clear' }, `{score} in the open air`, `The {winner} beat the {loser}{how} outside in {city}. Clear sky, {temp}.`),
  v('od.r.cloud.a', { sky: 'cloud' }, `{winner} win outdoors, {score}`, `They beat the {loser}{how} in {city} under heavy cloud. It was {temp} at the drop of the puck.`),
  v('od.r.cloud.b', { sky: 'cloud' }, `{winner} take the outdoor game`, `{score} over the {loser}{how}. {temp} and grey in {city}.`),
  v('od.r.cloud.c', { sky: 'cloud' }, `{score} in the open air`, `The {winner} beat the {loser}{how} outside in {city}. Overcast, {temp}.`),
  v('od.r.snow.a', { sky: 'snow' }, `{winner} win in the snow, {score}`, `It came down in {city} and the {winner} beat the {loser}{how}. {temp} at the drop of the puck.`),
  v('od.r.snow.b', { sky: 'snow' }, `Snow in {city}, and the {winner} win`, `{score} over the {loser}{how}. It was {temp}, with snow on everybody's shoulders.`),
  v('od.r.snow.c', { sky: 'snow' }, `{score} with snow on the ice`, `The {winner} beat the {loser}{how} outside in {city}. It was {temp}.`),
]
