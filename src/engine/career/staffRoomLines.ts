/**
 * What gets said in the regular staff meeting (staffRoom.ts): the reasons men
 * give for and against a change, what they say when the GM presses one of them,
 * and how a call reads when it comes back ten games later.
 *
 * Same bar as deadlineRoomLines.ts: one reason per line, said once, by a man in
 * a room, true to the numbers the career handed in. Siblings sit at equal
 * specificity, five to a group.
 *
 * Slots: {last} the man the change is for; {man} the man who has the job now;
 * {spot} the job ("the second line", "the net"); counts arrive spoken, {N} is
 * {n} with a capital; {sv} is a save percentage the way it is said out loud
 * ("nine twelve").
 */
import type { ContentVariant } from '@engine/story/contentEngine'

type Cond = Record<string, string | number | boolean>
const pool = (id: string, groups: Array<[Cond, string[]]>): ContentVariant[] =>
  groups.flatMap(([conditions, lines], g) => lines.map((text, i) => ({ id: `${id}.${g}.${i}`, conditions, text })))

/* ────────────────────────── who should have the job ────────────────────────── */

export const SR_HOT_POOL = pool('sr.hot', [[{}, [
  `{last}'s got {n} points in his last {g}. Give him {spot}.`,
  `{N} points in {g} games. That's what {last}'s doing while we sit here.`,
  `Who's going better than {last} right now? {N} points in {g}.`,
  `{N} in {g}. You don't leave that sitting down the bench.`,
  `I keep watching {last}. {N} points in {g} games, and he wants the puck.`,
]]])

export const SR_COLD_POOL = pool('sr.cold', [[{}, [
  `{man} has {n} points in his last {g}. How long do we wait?`,
  `{N} points in {g} games for {man}. I can't sell that to the bench.`,
  `{man}'s squeezing the stick. {N} points in {g}.`,
  `{N} points in {g}. If {man} was a rookie, he'd be sitting already.`,
  `Take some weight off {man}. {N} points in his last {g}.`,
]]])

export const SR_BODY_POOL = pool('sr.body', [[{}, [
  `{man}'s got {n} points this year. {last} has {m}. I know who I'm playing.`,
  `Two weeks. {man} has {n} points on the season, {last} has {m}.`,
  `Look at the whole sheet. {N} for {man}, {m} for {last}.`,
  `I'm not taking {n} points off {spot} over a couple of weeks.`,
  `{man} comes out of it. He's got {n} points. He always comes out of it.`,
]]])

export const SR_MINUS_MAN_POOL = pool('sr.mman', [[{}, [
  `They score when {man}'s out there. Minus {n}, last {g} games.`,
  `Forget the points. {man}'s minus {n} in {g} games.`,
  `Minus {n} in {g}. {man} keeps fishing it out of our net.`,
  `I could live with the points. I can't live with minus {n} in {g}.`,
  `{man}'s minus {n} over {g} games. That costs us nights.`,
]]])

export const SR_MINUS_LAST_POOL = pool('sr.mlast', [[{}, [
  `And at the other end? {last}'s minus {n} in his last {g}.`,
  `Minus {n} in {g}. More ice won't fix that.`,
  `{last} gives it right back. Minus {n}, last {g} games.`,
  `I'd be hiding {last} with minus {n} in {g}. You want to promote him.`,
  `{last}'s minus {n} over {g} games. Has anybody else noticed that?`,
]]])

export const SR_YOUNG_POOL = pool('sr.young', [[{}, [
  `He's {age}. When do we find out, when he's 27?`,
  `{last}'s {age}. He gets better playing with good players.`,
  `You don't learn that job from the bench. He's {age}.`,
  `{last}'s {age}. Give him ten games and let him make his mistakes.`,
  `{last}'s {age}. This is when you push him.`,
]]])

export const SR_GREEN_POOL = pool('sr.green', [[{}, [
  `He's {age}. Let him get comfortable first.`,
  `{last}'s {age}. I've seen kids lose a year that way.`,
  `He's {age}. He'll have a bad night, and then what do I tell him?`,
  `{last}'s {age}. A kid gets {spot} when he takes it.`,
  `I like him. He's {age}. There's time.`,
]]])

export const SR_LUCK_POOL = pool('sr.luck', [[{}, [
  `{last}'s got {n} goals on {m} shots. Nobody keeps that up.`,
  `It's the shooting. {N} goals on {m} shots. That dries up.`,
  `{N} goals on {m} shots. Ask me about {last} again in ten games.`,
  `Pucks are going in for {last}. {N} on {m} shots. They stop going in.`,
  `I'd bet against it. {N} goals on {m} shots is a hot stick.`,
]]])

/** ctx.who: 'last' gets the shots | 'man' still does. */
export const SR_SHOTS_POOL = pool('sr.shots', [
  [{ who: 'last' }, [
    `{last} gets {x} shots a night. {man} gets {y}.`,
    `Shots. {last}, {x} a game. {man}, {y}.`,
    `{last}'s the one shooting. He's at {x} a game, {man}'s at {y}.`,
    `Look who's getting pucks to the net. {last}, {x} a game. {man}, {y}.`,
    `You score by shooting. {last} takes {x} a night. {man} takes {y}.`,
  ]],
  [{ who: 'man' }, [
    `{man}'s still getting {y} shots a night. They'll go in.`,
    `{man} takes {y} shots a game. {last} takes {x}. I'd stay where the shots are.`,
    `The chances are there for {man}. {Y} shots a night. It turns.`,
    `I'd worry if {man} stopped shooting. He's at {y} a game.`,
    `{Y} shots a night for {man}, {x} for {last}. I'd leave it alone.`,
  ]],
])

export const SR_WIN_POOL = pool('sr.win', [[{}, [
  `We've won {w} of ten. I'm not touching a thing.`,
  `{W} of the last ten. You want to mess with that?`,
  `Leave it. We've won {w} of the last ten.`,
  `You don't fix it when you're winning. {W} of the last ten.`,
  `The guys walk in here happy. {W} of the last ten. Let them be happy.`,
]]])

export const SR_LOSE_POOL = pool('sr.lose', [[{}, [
  `We've won {w} of ten. Something has to move.`,
  `We can't keep doing the same thing. We've won {w} of ten.`,
  `{W} of the last ten. What are we protecting?`,
  `If we were winning I'd leave it. We've won {w} of ten.`,
  `The room can count. We've won {w} of ten. Do something.`,
]]])

/** What the man with the job does that doesn't show in his points. ctx.what. */
export const SR_JOB_POOL = pool('sr.job', [
  [{ what: 'pk' }, [
    `{man} kills {value} minutes a night. Who takes those?`,
    `I need {man} on the penalty kill. {Value} minutes a night.`,
    `Short-handed, {value} minutes a night. That's {man}'s job and he does it.`,
    `{last} can have the points. {man} kills penalties, {value} minutes a night.`,
    `Take {man} out and I'm short a penalty killer. {Value} minutes a night.`,
  ]],
  [{ what: 'blocks' }, [
    `{man}'s blocked {value} shots. That's who I want out there late.`,
    `{Value} blocks for {man}. Nobody puts that on a poster.`,
    `{man} gets in front of everything. {Value} blocks.`,
    `You'd miss {man} by the second period. {Value} blocked shots.`,
    `{Value} blocks. The bench sees that, even if the paper doesn't.`,
  ]],
  [{ what: 'hits' }, [
    `{man}'s got {value} hits. We're not big without him.`,
    `{Value} hits. Teams know when {man}'s out there.`,
    `Who finishes checks if {man} sits? He's got {value} hits.`,
    `{man} makes their defence look over its shoulder. {Value} hits.`,
    `Every shift with {man} costs them something. {Value} hits.`,
  ]],
])

/** The power play so far. ctx.good. */
export const SR_PP_POOL = pool('sr.pp', [
  [{ good: false }, [
    `We've scored on {n} of {m} power plays. Something's wrong with that unit.`,
    `{N} goals on {m} power plays. Change a body.`,
    `Teams don't mind taking penalties against us. {N} goals on {m} chances.`,
    `The unit's stale. {N} goals on {m} tries.`,
    `{N} for {m} on the power play. I wouldn't be precious about who's on it.`,
  ]],
  [{ good: true }, [
    `The power play's scored on {n} of {m}. Leave it alone.`,
    `{N} for {m}. That unit works. Don't touch it.`,
    `They know where everybody is. {N} goals on {m} chances.`,
    `Why would we break up a power play that's {n} for {m}?`,
    `{N} goals on {m} power plays. That's the last thing I'd change.`,
  ]],
])

export const SR_SOUR_POOL = pool('sr.sour', [[{}, [
  `{last}'s unhappy with his ice time. I'd rather fix it than hear about it.`,
  `He comes to work with a face on. {last} wants more ice, and he can play.`,
  `You can lose a guy over this. {last} thinks he should be on {spot}.`,
  `{last}'s not happy. Give him something to play for.`,
  `I've got {last} looking at me every time the lines go up. Play him.`,
]]])

export const SR_EARN_POOL = pool('sr.earn', [[{}, [
  `You don't get {spot} for sulking.`,
  `If {last} wants {spot}, he can take it off {man} in practice.`,
  `Do that for {last} and I've got five more at my door tomorrow.`,
  `{last}'s mad? Good. Play mad.`,
  `Everybody in that room wants more ice. {man} earned his.`,
]]])

/* ────────────────────────── the net ────────────────────────── */

export const SR_NET_COLD_POOL = pool('sr.ncold', [[{}, [
  `{man}'s at {sv} over his last {g}. We can't win with that.`,
  `Last {g} starts, {man}'s at {sv}. Everybody on the bench can count.`,
  `He's fighting the puck. {Sv} in his last {g}.`,
  `I like {man}. But he's at {sv} the last {g}.`,
  `Sit {man} down before it gets in his head. {Sv} over {g} starts.`,
]]])
export const SR_NET_BETTER_POOL = pool('sr.nbet', [[{}, [
  `{last}'s at {sv} this year. {man}'s at {x}.`,
  `{Sv} for {last}, {x} for {man}. Tell me why that's hard.`,
  `When {last} plays, he stops it. {Sv} this year.`,
  `{last} has been better. {Sv} against {x}.`,
  `Forget the names. One guy's at {sv} and the other's at {x}.`,
]]])
export const SR_NET_BODY_POOL = pool('sr.nbody', [[{}, [
  `{man}'s started {n} games for us. You don't throw that away over a bad week.`,
  `Pull him now and he looks over his shoulder all year. He's our guy. {N} starts.`,
  `{N} starts. {man} got us here.`,
  `Goalies go through this. {man}'s started {n}. He'll find it.`,
  `You sit {man}, you're telling the room we're in trouble. He's started {n}.`,
]]])
export const SR_NET_LOAD_POOL = pool('sr.nload', [[{}, [
  `{man}'s started {n} of the last {m}. He's tired.`,
  `{N} starts out of {m}. No goalie does that all year anymore.`,
  `He's played {n} of our last {m}. Give {man} a breather and call it that.`,
  `{man}'s legs are gone. {N} of the last {m}.`,
  `We've leaned on {man} too hard. {N} of the last {m} games.`,
]]])
export const SR_NET_THIN_POOL = pool('sr.nthin', [[{}, [
  `{last}'s started {n} games. I don't know what he is yet.`,
  `{N} starts for {last}. You can't read a goalie off that.`,
  `Backups look great until you need them every night. {last}'s started {n}.`,
  `{last} plays once in a while and he's fine. Every night is a different job.`,
  `He's started {n}. Ask me about {last} when it's twenty.`,
]]])

/* ────────────────────────── a tired man ────────────────────────── */

export const SR_WORN_POOL = pool('sr.worn', [[{}, [
  `That's {n} games in {d} days for {last}. His legs are gone.`,
  `{last}'s running on fumes. {N} games in {d} days.`,
  `{N} games in {d} days. That's when guys pull something.`,
  `Give {last} one night. {N} games in {d} days is a lot of hockey.`,
  `He won't say it, but {last} needs a night off. {N} games in {d} days.`,
]]])
export const SR_AGE_POOL = pool('sr.age', [[{}, [
  `He's {age}. He doesn't come back overnight anymore.`,
  `{last}'s {age}. If you want him in April, sit him now.`,
  `At {age} you pick your nights. Pick one.`,
  `He won't ask. He's {age}, they never ask.`,
  `{age} years old. One night off costs us nothing.`,
]]])
export const SR_MILES_POOL = pool('sr.miles', [[{}, [
  `{last} plays {n} minutes a night. Nobody does that all year.`,
  `{N} minutes a night. We've been riding him.`,
  `Look at his ice time. {N} minutes, every night.`,
  `He's at {n} minutes a night. That adds up in the legs.`,
  `We ask {last} for {n} minutes and then wonder why he's tired.`,
]]])
export const SR_NEED_POOL = pool('sr.need', [[{}, [
  `{last}'s got {n} points. Which night do you want to play without that?`,
  `Sit {last} and who scores? He's got {n} points.`,
  `{N} points. I'm not leaving that in the stands.`,
  `I need {last}. {N} points, that's a big hole for one night.`,
  `You tell the other guys {last}'s not playing. {N} points, in a suit.`,
]]])
/** ctx.inSpot. {gap} = "three points" / "level". */
export const SR_RACE_POOL = pool('sr.race', [
  [{ inSpot: true }, [
    `We're {gap} up on the last spot. I'm not giving away a night.`,
    `{Gap} clear, and you want to sit a regular?`,
    `Every point counts. We're {gap} clear.`,
    `We've got {gap} on the teams behind us. That's one bad week.`,
    `I'd love to rest guys. We're {gap} up. We can't.`,
  ]],
  [{ inSpot: false }, [
    `We're {gap} out. Nobody gets a night off.`,
    `{Gap} back, and we're sitting people?`,
    `We need points, and we need them now. We're {gap} out.`,
    `Rest him when we're in a spot. We're {gap} back.`,
    `{Gap} out of it. I'm playing my best twenty.`,
  ]],
])
export const SR_FINE_POOL = pool('sr.fine', [[{}, [
  `Ask {last}. He'll tell you he's fine.`,
  `Everybody's tired. It's the season.`,
  `He'll be mad all day if I sit him.`,
  `I'll cut his shifts. I'm not taking his sweater.`,
  `You sit a guy like that, he comes back a step behind.`,
]]])

/* ────────────────────────── a kid who isn't playing ────────────────────────── */

export const SR_LOWMIN_POOL = pool('sr.lowmin', [[{}, [
  `{last}'s playing {n} minutes a night. He'd play twenty down there.`,
  `{N} minutes a night. What's he learning in {n} minutes?`,
  `He gets {n} minutes. Send him somewhere he plays.`,
  `You don't grow on {n} minutes a night. {last} needs the puck.`,
  `I'd send {last} down tomorrow. {N} minutes up here does nothing for him.`,
]]])
export const SR_SAT_POOL = pool('sr.sat', [[{}, [
  `{last}'s dressed for {n} of our last {m}. He's not learning in a suit.`,
  `He's played {n} of the last {m}. That's a waste of a kid.`,
  `{N} games out of {m}. Let {last} go play somewhere.`,
  `{last} skates in the morning and watches at night. He's dressed for {n} of {m}.`,
  `Either he plays or he goes down. He's dressed for {n} of the last {m}.`,
]]])
export const SR_HOLDS_POOL = pool('sr.holds', [[{}, [
  `He isn't hurting us. We're not getting outscored when {last}'s out there.`,
  `{last}'s holding his own. You don't send a kid down for that.`,
  `He's doing what I ask. Why would I send {last} away?`,
  `{last}'s not in over his head. Look at the plus-minus.`,
  `I trust {last} out there. I don't say that about many kids.`,
]]])
export const SR_UPHERE_POOL = pool('sr.uphere', [[{}, [
  `He practises against big-league players every day. That counts.`,
  `He sees how the older guys live. You don't get that down there.`,
  `Send {last} down and he thinks we've given up on him.`,
  `{last}'s getting faster just from being around it. I see it every morning.`,
  `I'll find him more ice. Leave him with me.`,
]]])
export const SR_BODIES_POOL = pool('sr.bodies', [[{}, [
  `We've got {n} healthy {group}. Send him down and I'm one bad shift from short.`,
  `Count them. {N} healthy {group}. I need {last} here.`,
  `And when somebody gets hurt? We've got {n} healthy {group}.`,
  `{N} {group}. That's all I've got. He stays.`,
  `I can't run with fewer. We've got {n} healthy {group} right now.`,
]]])

/* ────────────────────────── what a young man works on ────────────────────────── */

/** {fix} / {build}: "his skating", "his scoring". */
export const SR_FIX_POOL = pool('sr.fix', [[{}, [
  `{last}'s problem is {fix}. Until that's better, I can't use him the way I want.`,
  `Everybody sees {fix}. Other teams see it too.`,
  `Work on {fix}. The rest of {last}'s game is fine.`,
  `Good players get found out. With {last} it'll be {fix}.`,
  `Fix the hole. It's {fix}, and he knows it.`,
]]])
export const SR_BUILD_POOL = pool('sr.build', [[{}, [
  `{last} makes the league on {build}. Make it better.`,
  `Take what he's good at and make it great. That's {build}.`,
  `Nobody ever paid a guy for being average at everything. Give me {build}.`,
  `You drill his weak spot all year and he forgets what got him here. It was {build}.`,
  `{Build}. That's his ticket. I'd put every hour there.`,
]]])
export const SR_FIXAGE_POOL = pool('sr.fixage', [[{}, [
  `He's {age}. You can still fix things at {age}.`,
  `Do it now. He's {age}. At 25 he is what he is.`,
  `He's {age}, he's got time to be bad at something for a while.`,
  `{last}'s {age}. The boring work goes in first.`,
  `At {age} you build the floor. The fancy stuff comes later.`,
]]])

/* ────────────────────────── how we play ────────────────────────── */

export const SR_SYSFIT_POOL = pool('sr.sysfit', [[{}, [
  `We don't have the players for how we play.`,
  `I'm asking guys to do things they can't do. That's on us.`,
  `Look at this roster. Then look at the system. They don't match.`,
  `We picked the system before we had the team. Fit it to the team.`,
  `Half the bench is thinking instead of skating. Make it simpler for them.`,
]]])
export const SR_SYSNO_POOL = pool('sr.sysno', [[{}, [
  `You change a system in September. Now you just confuse people.`,
  `They're just starting to do it without thinking. Give it a month.`,
  `Two weeks of new video, new habits. We lose games learning it.`,
  `Every bad week somebody wants a new system.`,
  `The system's fine. Do it harder.`,
]]])

/* ────────────────────────── pressed ────────────────────────── */

/** The GM asks him what else he has, and he owns up to how he leans. ctx.lean. */
export const SR_PRESS_LEAN_POOL = pool('sr.lean', [
  [{ lean: 'kids' }, [
    `Honestly? I like young players. I'd play them all.`,
    `I got my chance because somebody was stubborn about kids. So I'm stubborn.`,
    `You know me. If it's close, I go with the younger guy.`,
    `I'd rather lose with a kid learning than win with a guy who's done. There, I said it.`,
    `I've got a soft spot for kids. You can knock a bit off for that.`,
  ]],
  [{ lean: 'vets' }, [
    `I sleep better with the older guy out there. That's the truth.`,
    `Fine. If it's close, I take the guy I know.`,
    `Kids scare me with a one-goal lead. They always have.`,
    `I've been burned by kids. Maybe that's me and not him.`,
    `I trust a guy who's done it. I'm not going to change at my age.`,
  ]],
  [{ lean: 'change' }, [
    `I get itchy. If it isn't working, I want to move something.`,
    `I'd rather do something and be wrong. That's how I am.`,
    `Maybe I'm impatient. Somebody in here has to be.`,
    `I can't sit still when it's like this. You know that.`,
    `Would I change something every week? Probably. Yeah.`,
  ]],
  [{ lean: 'patience' }, [
    `I'm slow to move. I've seen too many good players moved too fast.`,
    `You could wait too long with me. I know that.`,
    `I always say wait. Sometimes I'm even right.`,
    `Give me a choice and I'll wait a week. That's just me.`,
    `Most of it fixes itself. That's all I've ever believed.`,
  ]],
])
/** He has nothing more, and says so. ctx.reg. */
export const SR_PRESS_DONE_POOL = pool('sr.done', [
  [{ reg: 'blunt' }, [`That's it. That's the reason.`, `What more do you want? I told you.`, `I don't have a slide show.`, `No. I said it. Decide.`, `If that's not enough, go the other way.`]],
  [{ reg: 'dry' }, [`That's all I have. It's thinner than I'd like.`, `I'd put it at sixty-forty.`, `I could dress it up. That's the whole case.`, `No. One reason. I think it's a good one.`, `If it was obvious we wouldn't be sitting here.`, `You've heard it. I'm not going to pad it.`, `Ask me again and you'll get the same answer.`, `I'm surer than I sound.`, `There's no second page.`]],
  [{ reg: 'warm' }, [`That's it, really. I just believe it.`, `I don't have more. I've got a good feeling.`, `Nothing fancy. That's what I see.`, `If you go the other way, I'll understand.`, `I've told you everything. The rest is a feeling.`]],
  [{ reg: 'plain' }, [`That's the case.`, `No, that's all of it.`, `Nothing else. I'd still do it.`, `That's what I've got.`, `It's close. I just lean this way.`]],
])

/* ────────────────────────── the room opens ────────────────────────── */

/** ctx.n: 'one' | 'two' questions. */
export const SR_OPEN_POOL = pool('sr.open', [
  [{ n: 'one' }, [
    `One thing today, and we don't agree on it.`,
    `Short one. We've been going back and forth on this since practice.`,
    `Sit down. We need you to settle something.`,
    `Just the one. We could use a tiebreaker.`,
    `This won't take long. Unless these two get going again.`,
  ]],
  [{ n: 'two' }, [
    `Two things. We don't agree on either one.`,
    `Couple of things, then I've got a practice to run.`,
    `Two today. The first one's been loud.`,
    `We've got two for you. Coffee's behind you.`,
    `Two things, and I'd like answers before we skate.`,
  ]],
])

/* ────────────────────────── ten games on ────────────────────────── */

/** ctx.k (family), ctx.did ('for' the change was made | 'against' it was not). {stat} is measured since. */
export const SR_LATER_POOL = pool('sr.later', [
  [{ k: 'slot', did: 'for' }, [
    `You gave {last} {spot} ahead of {man}. Since then: {stat}.`,
    `{last} got {spot}. He has {stat} since.`,
    `{spot}, {last} for {man}. He's put up {stat}.`,
    `It's been a while since you moved {last} up. {stat}.`,
  ]],
  [{ k: 'slot', did: 'against' }, [
    `You left {man} on {spot}. Since then: {stat}.`,
    `{man} kept {spot} and {last} waited. {man} has {stat} since.`,
    `{last} wanted {spot}. You stayed with {man}: {stat}.`,
    `You stuck with {man}. He has {stat} since.`,
  ]],
  [{ k: 'net', did: 'for' }, [
    `You gave {last} the net. {stat}.`,
    `{last} has had the net since you sat {man}. {stat}.`,
    `The switch to {last}: {stat}.`,
    `{man} sat, {last} played. {stat}.`,
  ]],
  [{ k: 'net', did: 'against' }, [
    `You stayed with {man} in net. {stat}.`,
    `{man} kept the net. {stat}.`,
    `You could have gone to {last}. You kept {man}: {stat}.`,
    `{man}, since you backed him: {stat}.`,
  ]],
  [{ k: 'kidup', did: 'for' }, [
    `You brought {last} up. He has {stat} since.`,
    `{last}, since the recall: {stat}.`,
    `The recall. {last} has {stat}.`,
    `{last} came up and went into the lineup. {stat} so far.`,
  ]],
  [{ k: 'kidup', did: 'against' }, [
    `You left {last} on the farm and kept {man} in. {man} has {stat} since.`,
    `{man} kept his place over {last}. {stat} since.`,
    `{last} stayed down. {man} has {stat} since.`,
    `No recall for {last}. {man}, in his place: {stat}.`,
  ]],
  [{ k: 'rest', did: 'for' }, [
    `You gave {last} a rest. Since then: {stat}.`,
    `{last} had his time off. {stat} since.`,
    `{last}, since you sat him down: {stat}.`,
    `You rested {last} when he looked done. {stat}.`,
  ]],
  [{ k: 'rest', did: 'against' }, [
    `You kept {last} playing tired. Since then: {stat}.`,
    `{last} never got his night off. {stat} since.`,
    `You played {last} through it. {stat}.`,
    `No rest for {last}. {stat} since.`,
  ]],
  [{ k: 'minutes', did: 'for' }, [
    `You sent {last} down to play. {stat}.`,
    `{last} on the farm: {stat}.`,
    `{last} went down for the ice time. {stat} so far.`,
    `The farm had room for {last}. {stat}.`,
  ]],
  [{ k: 'minutes', did: 'against' }, [
    `You kept {last} up here. {stat} since.`,
    `{last} stayed with the big club: {stat}.`,
    `You didn't send {last} down. {stat} since.`,
    `{last}, since you kept him: {stat}.`,
  ]],
  [{ k: 'plan', did: 'for' }, [
    `{last} has been working on {fix}. {stat}.`,
    `You had {last} fix {fix}. {stat}.`,
    `{last}'s extra hours went into {fix}. {stat}.`,
    `A month on {fix} for {last}. {stat}.`,
  ]],
  [{ k: 'plan', did: 'against' }, [
    `{last} has been building on {build}. {stat}.`,
    `You had {last} work on {build}. {stat}.`,
    `{last}'s extra hours went into {build}. {stat}.`,
    `A month on {build} for {last}. {stat}.`,
  ]],
  [{ k: 'system', did: 'for' }, [
    `You had the coach fit the system to the roster. {stat} since.`,
    `The new system: {stat}.`,
    `Since the change in how we play: {stat}.`,
    `We changed the way we play. {stat} since.`,
  ]],
  [{ k: 'system', did: 'against' }, [
    `You left the system alone. {stat} since.`,
    `Same system, {stat} since.`,
    `No change to how we play: {stat} since the meeting.`,
    `The system stayed. {stat} since.`,
  ]],
])

/** Every pool here, for the tests and the prose audit. */
export const STAFF_ROOM_POOLS: Record<string, ContentVariant[]> = {
  SR_HOT_POOL, SR_COLD_POOL, SR_BODY_POOL, SR_MINUS_MAN_POOL, SR_MINUS_LAST_POOL, SR_YOUNG_POOL, SR_GREEN_POOL,
  SR_LUCK_POOL, SR_SHOTS_POOL, SR_WIN_POOL, SR_LOSE_POOL, SR_JOB_POOL, SR_PP_POOL, SR_SOUR_POOL, SR_EARN_POOL,
  SR_NET_COLD_POOL, SR_NET_BETTER_POOL, SR_NET_BODY_POOL, SR_NET_LOAD_POOL, SR_NET_THIN_POOL,
  SR_WORN_POOL, SR_AGE_POOL, SR_MILES_POOL, SR_NEED_POOL, SR_RACE_POOL, SR_FINE_POOL,
  SR_LOWMIN_POOL, SR_SAT_POOL, SR_HOLDS_POOL, SR_UPHERE_POOL, SR_BODIES_POOL,
  SR_FIX_POOL, SR_BUILD_POOL, SR_FIXAGE_POOL, SR_SYSFIT_POOL, SR_SYSNO_POOL,
  SR_PRESS_LEAN_POOL, SR_PRESS_DONE_POOL, SR_OPEN_POOL, SR_LATER_POOL,
}
