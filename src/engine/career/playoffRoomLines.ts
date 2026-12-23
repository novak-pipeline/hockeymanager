/**
 * What gets said in the playoff staff meeting (playoffRoom.ts): the reasons for
 * and against each call, what a man adds when the GM pushes him, what he says
 * once the GM has decided, and how the call reads when the series is over.
 *
 * The rule here is stricter than in the other rooms: every line has to make
 * sense read on its own. It names the man it is about, it says what the speaker
 * would do or why, and it never opens on a grunt ("Look.", "Hm."). Numbers come
 * with their unit already on them ("six points", "three games"), so a slot is
 * never left to agree with a noun.
 *
 * Slots: {last} the man the change is for (their scorer, for the matchup);
 * {man} the man who has the job now; {spot} the job ("the top line").
 */
import type { ContentVariant } from '@engine/story/contentEngine'

type Cond = Record<string, string | number | boolean>
const pool = (id: string, groups: Array<[Cond, string[]]>): ContentVariant[] =>
  groups.flatMap(([conditions, lines], g) => lines.map((text, i) => ({ id: `${id}.${g}.${i}`, conditions, text })))

/* ────────────────────────── the net ────────────────────────── */

/** {saves} "84 of 98 shots", {g} "three games". */
export const PR_NET_LEAK_POOL = pool('pr.nleak', [[{}, [
  `{man} has stopped {saves} in this series. We need better than that to win a game.`,
  `I would give {last} the next one. {man} has stopped {saves} in this series.`,
  `{man} is letting in too much. He has stopped {saves} in this series.`,
  `{man} has had {g} to find it in this series, and he has stopped {saves}.`,
]]])
/** {sv} ".884", {g} "five starts". */
export const PR_NET_COLD_POOL = pool('pr.ncold', [[{}, [
  `{man}'s save percentage over his last {g} is {sv}. I would not start a series on that.`,
  `I don't like how {man} is playing right now. His save percentage is {sv} over his last {g}.`,
  `{man} comes into this series cold. Over his last {g} his save percentage is {sv}.`,
  `I would start {last}. {man} is at {sv} over his last {g}, and a series is too short to wait for him.`,
]]])
/** {x} {last}'s season, {y} {man}'s, {n} "24 starts". */
export const PR_NET_BETTER_POOL = pool('pr.nbet', [[{}, [
  `{last} had the better season. His save percentage was {x} in {n}, and {man}'s was {y}.`,
  `{last} stopped more of what he saw this season than {man} did, {x} against {y}.`,
  `Go by the season and {last} is our best goalie. His save percentage was {x}, and {man}'s was {y}.`,
  `In {n} this season {last} had a {x} save percentage. {man} finished at {y}, and I would go with the better number.`,
]]])
export const PR_NET_BODY_POOL = pool('pr.nbody', [[{}, [
  `{man} played {n} for us this season. He got us here, and I'm staying with him.`,
  `I don't take the net from {man} after he played {n} for us this season.`,
  `If we take the net from {man} now, it will be hard to give it back to him later. I would leave him in.`,
  `{man} played {n} this season. A few goals don't change who our goalie is.`,
]]])
export const PR_NET_THIN_POOL = pool('pr.nthin', [
  [{}, [
    `{last} has played {n} all season. A playoff series is a lot to hand him.`,
    `I like {last}, but he has played {n} this season. I don't want to learn about him in the playoffs.`,
    `We don't know enough about {last}. He has had {n} all season.`,
    `{last} has played {n} this season, and none of them mattered as much as the next one will.`,
  ]],
])
/** {since} "March 28". */
export const PR_NET_IDLE_POOL = pool('pr.nidle', [[{}, [
  `{last} has not played since {since}. He would be coming in cold.`,
  `The last game {last} played was {since}. That's a long time to sit and then face {opp}.`,
  `{last} last played on {since}. I'd worry about his first period.`,
]]])

/* ────────────────────────── how the series is going ────────────────────────── */

/** We lost the last two. */
export const PR_LOST_POOL = pool('pr.lost', [[{}, [
  `We have lost two in a row. I would rather change something now than after a third.`,
  `We have lost the last two playing it this way. I'd make the change.`,
  `We can't bring the same lineup back after two straight losses and expect something else.`,
]]])
/** We won {w} of the last ten before the playoffs. */
export const PR_WON_POOL = pool('pr.won', [[{}, [
  `We won {w} of our last ten games. I would not change anything before the first one.`,
  `We come in having won {w} of our last ten. I'd leave the lineup alone.`,
  `I'd keep it the way it is. We won {w} of our last ten.`,
]]])

/* ────────────────────────── a hurt man ────────────────────────── */

/** {pts} "61 points". */
export const PR_HURT_POINTS_POOL = pool('pr.hpts', [[{}, [
  `{last} had {pts} for us this season. We don't have anybody else who does that.`,
  `I want {last} out there. He had {pts} this season, and we need the goals.`,
  `Without {last} we are missing a man who had {pts} this season. I would play him, hurt or not.`,
]]])
/** {min} "23 minutes". */
export const PR_HURT_MINUTES_POOL = pool('pr.hmin', [[{}, [
  `{last} plays {min} a night for us. That's a lot of ice to hand to somebody else.`,
  `Take {last} out and somebody has to cover {min} a night. I would rather have him at less than his best.`,
  `Nobody on the bench can do {min} a night the way {last} does. I'd play him.`,
]]])
export const PR_HURT_LAST_POOL = pool('pr.hlast', [[{}, [
  `If we lose the next game, our season is over. I want {last} in the lineup, even hurting.`,
  `There may not be another game to save {last} for. I would dress him.`,
  `If we lose this one, {last} has all summer to heal. I'd play him.`,
]]])
/** {games} "one game" | "two games". */
export const PR_HURT_CLOSE_POOL = pool('pr.hclose', [[{}, [
  `{last} is {games} away from being cleared anyway. I would take him now.`,
  `We are talking about {games}. {last} is nearly healthy, and I'd play him.`,
  `The physio would clear {last} in {games}. I don't see the difference, so I'd dress him now.`,
]]])
/** {fill} is playing in his place; {fpts} "no points" in {fg} "three games". */
export const PR_HURT_FILL_POOL = pool('pr.hfill', [[{}, [
  `{fill} is playing on {spot} because {last} is out. He has {fpts} in {fg} in this series.`,
  `We have {fill} on {spot} in {last}'s place, and he has {fpts} in {fg} against {opp}. I would play {last}.`,
  `{fill} has {fpts} in {fg} in {last}'s place. I'd take {last} hurt over that.`,
]]])
/** {injury} "a sprained ankle". */
export const PR_HURT_RISK_POOL = pool('pr.hrisk', [[{}, [
  `{last} has {injury}. Playing on it will wear him out, and he is more likely to get hurt again.`,
  `I can get {last} into the lineup with {injury}. I can't promise you he finishes the series.`,
  `My advice is to keep {last} out. With {injury} he won't play the way you're used to.`,
  `{last} will tell you he's fine. He has {injury}, and he won't be himself until it heals.`,
  `I would not clear {last}. He has {injury}, and one bad hit could end his spring.`,
]]])
export const PR_HURT_BOOK_POOL = pool('pr.hbook', [[{}, [
  `{last} needs {games} more to heal properly. I would give him that.`,
  `{last} has {games} left before the doctors clear him. I'd stick to that.`,
  `Give {last} the {games} he needs and you get him back healthy.`,
]]])
/** {k}: the game number he could be back for. */
export const PR_HURT_LATER_POOL = pool('pr.hlater', [[{}, [
  `Leave {last} alone and he can play in Game {k}. I'd rather have him healthy for the end of this series.`,
  `{last} should be healthy by Game {k}. This series will still be going, and I would wait.`,
  `If we wait, {last} is back for Game {k} at full strength. That's worth more to me than half of him now.`,
]]])
/** {w} of {g}, in this series, without him. */
export const PR_HURT_WITHOUT_POOL = pool('pr.hwout', [[{}, [
  `We have won {w} of the {g} we have played without {last} in this series. We can manage one more night.`,
  `The team is holding up without {last}. We have won {w} of {g} in this series with him out.`,
  `Keep {last} out. We have won {w} of {g} without him in this series, so nobody has to rush.`,
]]])
export const PR_HURT_AGE_POOL = pool('pr.hage', [[{}, [
  `{last} is {age}. At that age you don't play an injury off, you make it worse.`,
  `{last} is {age}, and he heals slower than he used to. I'd leave him out.`,
  `I wouldn't do this to a man who is {age}. Let {last} heal.`,
]]])

/* ────────────────────────── the matchup ────────────────────────── */

/** {pts} in {g} in the series; {chk} the names of our checking line. */
export const PR_MATCH_RUN_POOL = pool('pr.mrun', [[{}, [
  `{last} has {pts} in {g} in this series. I want {chk} on the ice against him every time we get the choice.`,
  `{last} is the one beating us. He has {pts} in {g}, and I'd put {chk} on him.`,
  `We can't let {last} keep going like this. He has {pts} in {g} in this series.`,
]]])
export const PR_MATCH_STAR_POOL = pool('pr.mstar', [[{}, [
  `{last} had {pts} this season. If {chk} can hold him down, {opp} will have to win it with somebody else.`,
  `Everything they do goes through {last}. He had {pts} this season, and I want {chk} on him.`,
  `We don't have to stop all of {opp}. We have to stop {last}, who had {pts} this season.`,
  `{last} had {pts} this season, and he did that against teams who let him play. I would put {chk} on him.`,
  `I'd give {chk} one job, and that job is {last}. He had {pts} this season.`,
]]])
export const PR_MATCH_HOME_POOL = pool('pr.mhome', [[{}, [
  `The next game is in our building, so we get the last change. We can choose who plays against {last}.`,
  `We are at home and the last change is ours. I'd use it on {last}.`,
  `At home we see who they send out before we change. When it's {last}, I want {chk} out there.`,
]]])
/** {two} their next man, with {pts2}. */
export const PR_MATCH_SECOND_POOL = pool('pr.msec', [[{}, [
  `{last} is not the only one. {two} had {pts2} for them this season, and he'd get the easy shifts.`,
  `Put our checkers on {last} and {two} gets the room. He had {pts2} this season too.`,
  `They have two lines that score. Chase {last} all night and {two}, with {pts2}, plays against whoever is left.`,
  `If we send our best checkers after {last}, who takes {two}? He had {pts2} this season.`,
  `I worry about {two} more than {last} in a matchup game. {two} had {pts2}, and nobody would be watching him.`,
]]])
export const PR_MATCH_ROAD_POOL = pool('pr.mroad', [[{}, [
  `The next game is in their building and they get the last change. We can't choose who plays against {last} there.`,
  `They have the last change next game, so they decide who {last} plays against. I'd save the matchup and play our lines.`,
  `You can only match lines at home, and the next one is away. I would roll our four lines.`,
  `{opp} have the last change next game. They'll keep {last} away from {chk} whatever we plan.`,
]]])
/** {star} our own scorer, {spts} his season. */
export const PR_MATCH_OURS_POOL = pool('pr.mours', [[{}, [
  `Every shift {chk} spend on {last} is a shift {star} doesn't get. {star} had {spts} for us this season.`,
  `I'd rather make them worry about {star}. He had {spts} for us, and I want him out there instead of a line that only chases {last}.`,
  `{star} had {spts} this season. Play him, and let them figure out how to stop us.`,
  `We didn't get here by chasing people. {star} had {spts} this season, so send him out and make them defend.`,
]]])
/** We are matching already, and he scores anyway. */
export const PR_MATCH_TRIED_POOL = pool('pr.mtried', [[{}, [
  `We have been matching lines against {last}, and he still has {pts} in {g}. It isn't working.`,
  `{chk} have been on {last} at home and he has {pts} in {g} anyway. I'd stop chasing him.`,
  `The matchup hasn't stopped {last}. He has {pts} in {g}, and we have worn out {chk} trying.`,
]]])

/* ────────────────────────── who has the job ────────────────────────── */

export const PR_JOB_HOT_POOL = pool('pr.jhot', [[{}, [
  `{last} has {pts} in his last {g}. I would put him on {spot} while it lasts.`,
  `Right now {last} is playing better than {man}. He has {pts} in his last {g}.`,
  `Give {last} more ice. He has {pts} in his last {g}, and he's doing it from {from}.`,
]]])
export const PR_JOB_COLD_POOL = pool('pr.jcold', [[{}, [
  `{man} has {pts} in his last {g}, and he's playing on {spot}. We need more from that job.`,
  `{man} isn't scoring. He has {pts} in his last {g}, and I would move him down.`,
  `I can't keep {man} on {spot} with {pts} in his last {g}.`,
]]])
/** {pts} {man}'s season, {pts2} {last}'s. */
export const PR_JOB_BODY_POOL = pool('pr.jbody', [[{}, [
  `{man} had {pts} this season and {last} had {pts2}. I'm not forgetting that over ten games.`,
  `Over a whole season {man} gave us {pts}. {last} gave us {pts2}. I would stay with {man}.`,
  `{man} is the better player, and the season says so. He had {pts}, {last} had {pts2}.`,
]]])
/** {n} minus over {g}. */
export const PR_JOB_MINUS_MAN_POOL = pool('pr.jmman', [[{}, [
  `{man} is minus {n} over his last {g}. The other team scores when he's out there.`,
  `I'm looking at the goals against. {man} is minus {n} in his last {g}, and he plays on {spot}.`,
  `{man} is minus {n} over his last {g}. In a playoff series that loses you a game.`,
]]])
export const PR_JOB_MINUS_LAST_POOL = pool('pr.jmlast', [[{}, [
  `{last} is minus {n} over his last {g}. I don't want that on the ice more than it is now.`,
  `More ice for {last} means more goals against us. He is minus {n} over his last {g}.`,
  `Before we give {last} a bigger job, he is minus {n} over his last {g}.`,
]]])
export const PR_JOB_YOUNG_POOL = pool('pr.jyoung', [[{}, [
  `{last} is {age}. He'll learn more from one playoff series than from another year of waiting.`,
  `I'd trust {last}. He's {age}, he has the legs, and a series like this is how a kid grows up.`,
  `{last} is only {age}, but I would find out what he has now instead of next spring.`,
]]])
export const PR_JOB_GREEN_POOL = pool('pr.jgreen', [[{}, [
  `{last} is {age}. I'm not asking a kid to carry that in a playoff series when {man} can do it.`,
  `Playoff hockey is hard on a player who's {age}. I would let {last} wait his turn and keep {man} in the job.`,
  `I like {last}, but he's {age}. If he has a bad night in this series, it stays with him.`,
]]])
/** {x} {y} shots a game. */
export const PR_JOB_SHOTS_POOL = pool('pr.jshots', [
  [{ who: 'last' }, [
    `{last} gets {x} shots a game and {man} gets {y}. The goals usually go to the man who shoots.`,
    `The shots say {last}. He averaged {x} a game this season, and {man} averaged {y}.`,
  ]],
  [{ who: 'man' }, [
    `{man} averaged {y} shots a game this season and {last} averaged {x}. {man}'s will start going in.`,
    `{man} still gets the chances. He averaged {y} shots a game, and {last} averaged {x}.`,
  ]],
])
/** The power play this season: {n} goals on {m} chances. */
export const PR_PP_POOL = pool('pr.pp', [
  [{ good: false }, [
    `Our power play scored on {n} of {m} chances this season. I wouldn't be afraid to change it.`,
    `The first unit isn't good enough. We scored on {n} of {m} power plays this season, so try {last} on it.`,
  ]],
  [{ good: true }, [
    `Our power play scored on {n} of {m} chances this season. I would not touch the first unit.`,
    `The first unit works. We scored on {n} of {m} power plays, and {man} was part of that.`,
  ]],
])

/* ────────────────────────── who dresses ────────────────────────── */

export const PR_DRESS_HITS_POOL = pool('pr.dhits', [[{}, [
  `{last} hits people. He had {hits} in {g} this season, and it gets rougher from here.`,
  `I want {last} in for the way he plays. He had {hits} in {g}, and {opp} won't enjoy that.`,
  `Playoff games are heavier. {last} had {hits} in {g} this season, and {man} doesn't play like that.`,
]]])
export const PR_DRESS_POINTS_POOL = pool('pr.dpts', [[{}, [
  `{last} had {pts} in {g} this season. {man} had {pts2} in {g2}, so I would dress {last}.`,
  `If we want a goal from {spot}, it's {last}. He had {pts} in {g} this season, and {man} had {pts2} in {g2}.`,
  `{last} gives us a bit of scoring. He had {pts} in {g}, against {pts2} in {g2} for {man}.`,
]]])
export const PR_DRESS_IDLE_POOL = pool('pr.didle', [[{}, [
  `{last} has not played since {since}. A playoff game is a hard place to start again.`,
  `The last game {last} played was {since}. I'd rather have {man}, who is in rhythm.`,
  `I would worry about {last}'s timing. He has not played since {since}.`,
]]])
export const PR_DRESS_STEADY_POOL = pool('pr.dsteady', [[{}, [
  `{man} played {g} for us this season. He knows his job on {spot}, and I'd keep him in.`,
  `{man} has been on {spot} for us most of the year. He played {g}, and he hasn't lost the job.`,
  `I know what I get from {man}. He played {g} for us this season.`,
]]])
/** {g} "19 games" in {d} "34 days". */
export const PR_DRESS_TIRED_POOL = pool('pr.dtired', [[{}, [
  `{man} is worn down. He could use a night off, and {last} has fresh legs.`,
  `{man}'s legs are tired and {last}'s are not. I would give {last} the game.`,
  `I'd rest {man}. He has played a lot of hockey and he is tired, and {last} is fresh.`,
]]])
/** What {man} does that doesn't show in his points. ctx.what. */
export const PR_DRESS_JOB_POOL = pool('pr.djob', [
  [{ what: 'pk' }, [
    `{man} kills penalties, {value} a night. If he sits, somebody else has to learn that job in a playoff game.`,
    `I need {man} for the penalty kill. He plays {value} a night on it.`,
  ]],
  [{ what: 'blocks' }, [
    `{man} blocked {value} this season. I want him on the ice when we're protecting a lead.`,
    `{man} gets in front of pucks. He blocked {value} this season, and we'll need that.`,
  ]],
  [{ what: 'hits' }, [
    `{man} had {value} this season. I want that in a playoff game.`,
    `{man} finishes his checks. He had {value} this season, and we'd be softer without him.`,
  ]],
])

/* ────────────────────────── answering each other ────────────────────────── */

/** In front of a reason, once an argument. {to} a first name. */
export const PR_REBUT_POOL = pool('pr.rebut', [[{}, [
  `I don't agree with {to}.`, `I see it differently from {to}.`, `I understand {to}, but I'd go the other way.`, `{to} has a point, but I'd still say no.`,
]]])
export const PR_REBUT_FOR_POOL = pool('pr.rebutf', [[{}, [
  `I don't agree with {to}.`, `I see it differently from {to}.`, `I understand {to}, but I'd go the other way.`, `{to} has a point, but I'd still do it.`,
]]])

/** An earlier spring call of his that the GM went along with. {did} "start Berg against Dallas", {got} what came of it. */
export const PR_MEMORY_POOL = pool('pr.mem', [
  [{ right: true }, [
    `{When} I told you to {did}, and it worked out. {Got}. I'm asking you to trust me again.`,
    `You listened when I told you to {did}. {Got}. So I'll speak up again.`,
    `I was right {when} when I told you to {did}. {Got}. I'm just as sure today.`,
  ]],
  [{ right: false }, [
    `{When} I told you to {did}, and I had it wrong. {Got}. I still believe this one.`,
    `I know what happened {when} when I told you to {did}. {Got}. This is a different question.`,
    `You can hold it against me that I told you to {did}. {Got}. I'd still say this.`,
  ]],
])

/* ────────────────────────── when the GM pushes one of them ────────────────────────── */

/** What he has left: another reason goes behind one of these. */
export const PR_PRESS_MORE_POOL = pool('pr.more', [[{}, [
  `There is one more thing.`, `I'll give you another reason.`, `That's not the only reason.`, `It isn't just that.`,
]]])
/** His habit, admitted. ctx.lean. */
export const PR_PRESS_LEAN_POOL = pool('pr.lean', [
  [{ lean: 'kids' }, [
    `I usually side with the younger player. You should know that before you listen to me.`,
    `If it's close, I pick the younger man. This one is close.`,
  ]],
  [{ lean: 'vets' }, [
    `I usually side with the older player in the playoffs. You can take that into account.`,
    `If it's close, I pick the man I've known longer. This one is close.`,
  ]],
  [{ lean: 'change' }, [
    `I don't like waiting when something isn't right. That's part of why I'm saying it.`,
    `I would nearly always rather change something than wait, so keep that in mind.`,
  ]],
  [{ lean: 'patience' }, [
    `I'm slow to change things, and you know that about me. I think it's right this time.`,
    `I nearly always say leave it alone. I would say it here even if I didn't.`,
  ]],
  [{ lean: 'grit' }, [
    `I think a player should play hurt in the playoffs if he can stand on his skates. Maybe I expect too much.`,
    `I will nearly always tell you to play the man. You should weigh that.`,
  ]],
  [{ lean: 'careful' }, [
    `I'm careful with hurt players. I would rather lose a game than lose the man.`,
    `I will nearly always tell you to wait with an injury. That's how I see my job.`,
  ]],
  [{ lean: 'chase' }, [
    `I like a matchup. I'd chase their best player in any series, so keep that in mind.`,
    `Give me the last change and I will always use it. That's how I coach.`,
  ]],
  [{ lean: 'roll' }, [
    `I don't believe in chasing one player. I'd say that about anybody they have.`,
    `I nearly always want to play our own lines. You've heard it from me before.`,
  ]],
])
export const PR_PRESS_DONE_POOL = pool('pr.done', [[{}, [
  `No, that's my whole reason. If you go the other way I'll work with it.`,
  `I don't have more than that. I still think it's the right call.`,
  `You've heard my case. It's your decision, and I'll back it with the players.`,
  `That's all I have. It's close, and I lean this way.`,
]]])

/* ────────────────────────── the room opens ────────────────────────── */

/** ctx.at: 'pre' | 'turn' | 'last'. ctx.n: 'one' | 'two' questions. */
export const PR_OPEN_POOL = pool('pr.open', [
  [{ at: 'pre', n: 'one' }, [
    `We open against {opp}, and there's one thing the staff can't agree on.`,
    `Before Game 1 against {opp} we need you to settle one question.`,
    `The plan for {opp} is done except for one decision, and we're split on it.`,
  ]],
  [{ at: 'pre', n: 'two' }, [
    `We open against {opp}, and there are two things the staff can't agree on.`,
    `Before Game 1 against {opp} we need you to settle two questions.`,
    `The plan for {opp} is done except for two decisions, and we're split on both.`,
  ]],
  [{ at: 'turn', n: 'one' }, [
    `We're {score} against {opp}, and I don't like how it's going. We have one change to talk about before Game {g}.`,
    `We're {score} against {opp}. There's one decision to make before Game {g}, and we don't agree on it.`,
  ]],
  [{ at: 'turn', n: 'two' }, [
    `We're {score} against {opp}, and I don't like how it's going. We have two changes to talk about before Game {g}.`,
    `We're {score} against {opp}. There are two decisions to make before Game {g}, and we don't agree on them.`,
  ]],
  [{ at: 'last', n: 'one' }, [
    `If we lose Game {g} against {opp} our season is over. We need one decision from you.`,
    `Game {g} is win or go home. The staff are split on one thing, and you have to settle it.`,
  ]],
  [{ at: 'last', n: 'two' }, [
    `If we lose Game {g} against {opp} our season is over. We need two decisions from you.`,
    `Game {g} is win or go home. The staff are split on two things, and you have to settle them.`,
  ]],
])

/* ────────────────────────── once he has decided ────────────────────────── */

/** {did} what the GM chose, {alt} the other answer. ctx.backed: he argued for it. */
export const PR_REACT_POOL = pool('pr.react', [
  [{ backed: true }, [
    `Good. That's what I would have done.`,
    `Thank you. I'll let the players know this afternoon.`,
    `I'm glad you see it that way. If it goes wrong, you can blame me too.`,
    `Right. I'll get to work on it.`,
    `I think that gives us the best chance.`,
    `That's the answer I was hoping for.`,
    `Good. I'll stand behind that one, whatever happens.`,
  ]],
  [{ backed: false }, [
    `I would have gone the other way, but I'll make it work.`,
    `I still think it's a mistake. The players won't hear that from me.`,
    `All right. I hope I'm wrong about this one.`,
    `It's your decision. We'll know who was right when the series is over.`,
    `I don't like it, but I understand why you did it.`,
    `You heard my reasons. I'll do it your way.`,
    `Then that's what we'll do. I won't bring it up again.`,
  ]],
])

/* ────────────────────────── when the series is over ────────────────────────── */

/** The card a call comes back on. {did} "start Berg", {opp} "Dallas", {Got} what came of it. */
export const PR_LATER_POOL = pool('pr.later', [[{}, [
  `In the {opp} series you decided to {did}. {Got}.`,
  `You decided to {did} in the {opp} series. {Got}.`,
  `Your decision in the {opp} series was to {did}. {Got}.`,
]]])
/** The man the series proved right. ctx.backed: the GM went with him. {want} what he argued for. */
export const PR_RIGHT_POOL = pool('pr.right', [
  [{ backed: true }, [
    `I told you to {want}, and I would tell you the same again.`,
    `I'm glad we decided to {want}. It was the right call.`,
    `When I said we should {want}, I believed it. I'm happy it worked.`,
  ]],
  [{ backed: false }, [
    `I wanted us to {want}. I still think that was the better choice.`,
    `I'm not happy to say it, but I told you we should {want}.`,
    `Next time I hope you'll listen. I said we should {want}.`,
  ]],
])
/** The man it proved wrong. ctx.backed: the GM went with him. */
export const PR_WRONG_POOL = pool('pr.wrong', [
  [{ backed: true }, [
    `I told you to {want}, and it was the wrong advice. That one is on me.`,
    `We decided to {want} because I pushed for it. I was wrong.`,
  ]],
  [{ backed: false }, [
    `I said we should {want}. You were right not to listen to me.`,
    `I wanted us to {want}, and I was wrong about it.`,
  ]],
])
/** The same man when he is a sore loser (playoffRoom.ts soreLoser): he makes excuses and still thinks he had it right. */
export const PR_SORE_POOL = pool('pr.sore', [
  [{ backed: true }, [
    `One series. I'd still {want} if you asked me tomorrow.`,
    `Don't put that on me. It was the right call and it went the other way.`,
    `Everybody's a genius afterwards. I'd {want} again.`,
    `Fine, it didn't work. That doesn't make it a bad idea.`,
  ]],
  [{ backed: false }, [
    `You got away with that one. I'd still {want}.`,
    `So it worked out. Play it ten times and I like my way better.`,
    `Enjoy it. Next time I'll tell you to {want} again.`,
    `One series doesn't change my mind. We should {want}.`,
  ]],
])

/** Every pool here, for the tests and the prose audit. */
export const PLAYOFF_ROOM_POOLS: Record<string, ContentVariant[]> = {
  PR_NET_LEAK_POOL, PR_NET_COLD_POOL, PR_NET_BETTER_POOL, PR_NET_BODY_POOL, PR_NET_THIN_POOL, PR_NET_IDLE_POOL,
  PR_LOST_POOL, PR_WON_POOL,
  PR_HURT_POINTS_POOL, PR_HURT_MINUTES_POOL, PR_HURT_LAST_POOL, PR_HURT_CLOSE_POOL, PR_HURT_FILL_POOL, PR_HURT_RISK_POOL,
  PR_HURT_BOOK_POOL, PR_HURT_LATER_POOL, PR_HURT_WITHOUT_POOL, PR_HURT_AGE_POOL,
  PR_MATCH_RUN_POOL, PR_MATCH_STAR_POOL, PR_MATCH_HOME_POOL, PR_MATCH_SECOND_POOL, PR_MATCH_ROAD_POOL, PR_MATCH_OURS_POOL, PR_MATCH_TRIED_POOL,
  PR_JOB_HOT_POOL, PR_JOB_COLD_POOL, PR_JOB_BODY_POOL, PR_JOB_MINUS_MAN_POOL, PR_JOB_MINUS_LAST_POOL, PR_JOB_YOUNG_POOL, PR_JOB_GREEN_POOL, PR_JOB_SHOTS_POOL, PR_PP_POOL,
  PR_DRESS_HITS_POOL, PR_DRESS_POINTS_POOL, PR_DRESS_IDLE_POOL, PR_DRESS_STEADY_POOL, PR_DRESS_TIRED_POOL, PR_DRESS_JOB_POOL,
  PR_REBUT_POOL, PR_REBUT_FOR_POOL, PR_MEMORY_POOL, PR_PRESS_MORE_POOL, PR_PRESS_LEAN_POOL, PR_PRESS_DONE_POOL,
  PR_OPEN_POOL, PR_REACT_POOL, PR_LATER_POOL, PR_RIGHT_POOL, PR_WRONG_POOL, PR_SORE_POOL,
}
