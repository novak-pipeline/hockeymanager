/**
 * Arc pools: the words of the arc engine's streak, slump, pace and forecast posts (arcs.ts), and the fact sentences that follow each lead: the run's own line, the club's record in it, his last point, his minutes, last season, his contract.
 *
 * Every line states only what its slots carry. Leads are siblings at equal
 * specificity inside a band; every fact line has exactly ONE condition, so no
 * fact outranks another and the no-repeat ledger does the spreading.
 */
import type { ContentVariant } from './contentEngine'

type Row = [id: string, head: string, body: string]
const rows = (list: Row[], conditions?: ContentVariant['conditions']): ContentVariant[] =>
  list.map(([id, text, text2]) => ({ id, ...(conditions ? { conditions } : {}), text, text2 }))

/** A point in each of the last {n}. Bands: 14+, 10+, any. */
export const HOT_STREAK_POOL: ContentVariant[] = [
  ...rows([
    ['arc.hot.monster.a', `{n} straight for {name}, and counting`, `Two weeks of games became a month of them. {name} has a point in {n} in a row.`],
    ['arc.hot.monster.b', `{name} has not been stopped in {n} games`, `{n} games, at least a point in every one of them.`],
    ['arc.hot.monster.c', `{name} is at {n} and still going`, `Nobody has kept {name} off the sheet since the run began, and that is {n} opponents who have tried.`],
    ['arc.hot.monster.d', `The {name} streak reaches {n}`, `{n} consecutive games with a point is the kind of number a club puts in its media guide.`],
    ['arc.hot.monster.e', `{n} games in a row for {name}`, `The {team} have a man on a {n}-game point streak.`],
  ], { minN: 14 }),
  ...rows([
    ['arc.hot.long.a', `{name} makes it {n} in a row`, `Double digits now. {name} has a point in each of his last {n}.`],
    ['arc.hot.long.b', `{n} games, {n} nights on the scoresheet for {name}`, `The streak went into double figures and kept going.`],
    ['arc.hot.long.c', `{n} opponents, {n} failures to stop {name}`, `Checking lines, top pairs, last change: {name} has had a point against all of it.`],
    ['arc.hot.long.d', `{name} pushes his run to {n}`, `You have to go back more than {n} games to find a night he was blanked.`],
    ['arc.hot.long.e', `{n} games and {name} still hasn't been held`, `Every {team} box score since the run started has his name in it.`],
    ['arc.hot.long.f', `The run reaches {n} for {name}`, `A point a night, every night, for {n} games.`],
    ['arc.hot.long.g', `{name}, {n} for {n}`, `{n} games played, {n} games with a point.`],
    ['arc.hot.long.h', `Another night on the sheet for {name}: {n} straight`, `It was a hot week at seven games. At {n} it is one of the longer runs of anybody's season.`],
  ], { minN: 10 }),
  ...rows([
    ['arc.hot.a', `{name} on a {n}-game point streak`, `{name} has a point in each of his last {n}.`],
    ['arc.hot.b', `{n} in a row for {name}`, `That's {n} straight games on the scoresheet.`],
    ['arc.hot.c', `{name} keeps finding the sheet`, `{n} games, {n} times his name was in the summary.`],
    ['arc.hot.d', `{name} rides a {n}-game run`, `He hasn't been blanked in {n} games.`],
    ['arc.hot.e', `{n} straight for {name}`, `No blanks in {n} games for the {pos}.`],
    ['arc.hot.f', `A point a night for {name}`, `The streak is at {n} games.`],
    ['arc.hot.g', `Hard to keep {name} off the board right now`, `{n} teams in a row have failed to.`],
    ['arc.hot.h', `{name} is rolling`, `Points in {n} consecutive games for the {team} {pos}.`],
    ['arc.hot.i', `{n} up, {n} down: {name} has a streak going`, `He has at least a point in every game of the last {n}.`],
    ['arc.hot.j', `The {team} have a hot hand in {name}`, `{n} games running with a point.`],
  ]),
]

/** The streak ends. */
export const STREAK_SNAPPED_POOL: ContentVariant[] = [
  ...rows([
    ['arc.snap.long.a', `{namePoss} {n}-game point streak is over`, `{oppCap} kept him off the sheet, the first team to do it in {n} games.`],
    ['arc.snap.long.b', `Held scoreless: {namePoss} run ends at {n}`, `It took {opp} to do it.`],
    ['arc.snap.long.c', `It ends at {n} for {name}`, `No goal, no assist against {opp}, and the streak goes in the books.`],
    ['arc.snap.long.d', `{name} blanked for the first time in {n}`, `{oppCap} had an answer. {n} teams before them did not.`],
    ['arc.snap.long.e', `{n} games, and then it stops for {name}`, `The run died against {opp}.`],
  ], { minN: 10 }),
  ...rows([
    ['arc.snap.a', `{namePoss} {n}-game point streak is over`, `{oppCap} held him without a point.`],
    ['arc.snap.b', `The run stops at {n} for {name}`, `Nothing against {opp}.`],
    ['arc.snap.c', `{name} blanked, streak done at {n}`, `{oppCap} were the team that finally shut him out.`],
    ['arc.snap.d', `{namePoss} streak stops at {n}`, `He went without a point against {opp}.`],
    ['arc.snap.e', `{oppCap} end {namePoss} streak: it stops at {n}`, `{name} had been on the sheet in {n} straight.`],
    ['arc.snap.f', `No point for {name}, and the {n}-game run is over`, `It was {opp} on the other side.`],
  ]),
]

/** A producer goes {n} without a point. */
export const COLD_SPELL_POOL: ContentVariant[] = [
  ...rows([
    ['arc.cold.deep.a', `{n} games without a point for {name}`, `This stopped being a bad week a while ago.`],
    ['arc.cold.deep.b', `{name}: {n} games, no points`, `{n} box scores in a row without his name in the scoring.`],
    ['arc.cold.deep.c', `{namePoss} drought hits {n}`, `No goal and no assist in any of them.`],
    ['arc.cold.deep.d', `What is wrong with {name}?`, `The {team} {pos} has gone {n} straight without a point.`],
    ['arc.cold.deep.e', `{n} blanks for {name}, and the {team} are still waiting`, `A {pos} who is counted on to score has not done it since {since}.`],
    ['arc.cold.deep.f', `{name} is a question now`, `{n} games without a point is too many to call a slump and leave it there.`],
  ], { minN: 12 }),
  ...rows([
    ['arc.cold.long.a', `Still nothing for {name}: {n} games and counting`, `No points since {since}.`],
    ['arc.cold.long.b', `{n} straight blanks for {name}`, `The dry spell goes back to {since}.`],
    ['arc.cold.long.c', `{namePoss} slump reaches {n}`, `Not a goal, not a secondary assist, in {n} games.`],
    ['arc.cold.long.d', `{name}, {n} games dry`, `He was last on the sheet on {since}.`],
    ['arc.cold.long.e', `{n} games since {name} had a point`, `The {team} have played {n} with him in the lineup and got nothing on the sheet from him.`],
    ['arc.cold.long.f', `{name} can't find the scoresheet`, `That is {n} in a row without a point.`],
    ['arc.cold.long.g', `When does it turn for {name}?`, `{n} games without a point now, and it keeps growing by one every time the {team} play.`],
  ], { minN: 9 }),
  ...rows([
    ['arc.cold.a', `{name} in a {n}-game point drought`, `Nothing on the sheet since {since}.`],
    ['arc.cold.b', `{name} has gone cold`, `{n} games without a point for the {team} {pos}.`],
    ['arc.cold.c', `{n} quiet nights in a row for {name}`, `No points in any of them.`],
    ['arc.cold.d', `A dry spell for {name}`, `{n} games, no goals, no assists.`],
    ['arc.cold.e', `{n} without a point: {name} needs one`, `Most teams can carry a quiet {pos} for a week. This is longer than that.`],
    ['arc.cold.f', `{name} looking for his first point in {n}`, `The last one came on {since}.`],
    ['arc.cold.g', `Quiet stretch for {name}`, `He has played {n} games without a point.`],
    ['arc.cold.h', `The {team} need something from {name}`, `{n} straight without a point.`],
    ['arc.cold.i', `{name} stuck without a point`, `It is {n} games now.`],
    ['arc.cold.j', `Blank again for {name}: that's {n}`, `No points since {since}.`],
  ]),
]

/** A drought ends. {n} = games it lasted. {tonight} = what he had. */
export const SLUMP_BROKEN_POOL: ContentVariant[] = rows([
  ['arc.unslump.a', `{name} breaks a {n}-game slump`, `He had {tonight} against {opp}.`],
  ['arc.unslump.b', `Finally: {name} breaks through`, `{n} games without a point, and then {tonight} against {opp}.`],
  ['arc.unslump.c', `{name} breaks through after {n} quiet games`, `It was {tonight}, and it came against {opp}.`],
  ['arc.unslump.d', `The slump is over for {name}`, `{tonightCap} against {opp} ended it at {n} games.`],
  ['arc.unslump.e', `{name} breaks the drought at {n}`, `{oppCap} were the ones who let him out: {tonight}.`],
  ['arc.unslump.f', `{n}-game slump done: {name} is back on the board`, `He had {tonight} against {opp}.`],
  ['arc.unslump.g', `Slump over, and {name} can stop being asked about it`, `{tonightCap} against {opp}, his first point in {n} games.`],
  ['arc.unslump.h', `{name} breaks the ice after {n}`, `{tonightCap} tonight, and {opp} were on the wrong end of it.`],
])

/** Fact sentences for a hot run. One condition each. */
export const HOT_FACTS: ContentVariant[] = [
  { id: 'arc.hf.line.a', conditions: { line: true }, text: `{runLine} over the run.` },
  { id: 'arc.hf.line.b', conditions: { line: true }, text: `The run is worth {runLine}.` },
  { id: 'arc.hf.line.c', conditions: { line: true }, text: `He has {runLine} in the {n}.` },
  { id: 'arc.hf.line.d', conditions: { line: true }, text: `Add it up and it's {runLine}.` },
  { id: 'arc.hf.win.a', conditions: { won: true }, text: `The {team} are {runRec} in those games.` },
  { id: 'arc.hf.win.b', conditions: { won: true }, text: `They've gone {runRec} while he's done it.` },
  { id: 'arc.hf.win.c', conditions: { won: true }, text: `It has been worth something in the standings: {runRec}.` },
  { id: 'arc.hf.lost.a', conditions: { lost: true }, text: `It hasn't helped much: the {team} are {runRec} in that stretch.` },
  { id: 'arc.hf.lost.b', conditions: { lost: true }, text: `The {team} have still managed to go {runRec}.` },
  { id: 'arc.hf.lost.c', conditions: { lost: true }, text: `Nobody else has followed. They're {runRec} over the same games.` },
  { id: 'arc.hf.lead.a', conditions: { lead: true }, text: `He leads the {team} with {pts} points.` },
  { id: 'arc.hf.lead.b', conditions: { lead: true }, text: `Nobody on the {team} has more than his {pts} points.` },
  { id: 'arc.hf.lead.c', conditions: { lead: true }, text: `{pts} points in {gp} games, and the club lead with it.` },
  { id: 'arc.hf.szn.a', conditions: { notLead: true }, text: `He is up to {pts} points in {gp} games.` },
  { id: 'arc.hf.szn.b', conditions: { notLead: true }, text: `Season line: {seasonLine}.` },
  { id: 'arc.hf.szn.c', conditions: { notLead: true }, text: `That makes {seasonLine} on the year.` },
  { id: 'arc.hf.up.a', conditions: { pastLast: true }, text: `He had {lastPts} in {lastGp} all of last season and has {pts} already.` },
  { id: 'arc.hf.up.b', conditions: { pastLast: true }, text: `He has already passed the {lastPts} points he finished with a year ago.` },
  { id: 'arc.hf.up.c', conditions: { pastLast: true }, text: `Last season he stopped at {lastPts}. This season he's at {pts} after {gp} games.` },
  { id: 'arc.hf.last.a', conditions: { belowLast: true }, text: `A year ago he had {lastPts} points in {lastGp} games.` },
  { id: 'arc.hf.last.b', conditions: { belowLast: true }, text: `Last season's total was {lastPts}. He has {pts} with {left} to play.` },
  { id: 'arc.hf.exp.a', conditions: { expiring: true }, text: `His contract is up this summer, so every one of these costs somebody money.` },
  { id: 'arc.hf.exp.b', conditions: { expiring: true }, text: `He's in the last year of a deal that pays him {cap}.` },
  { id: 'arc.hf.exp.c', conditions: { expiring: true }, text: `Good timing: the {cap} deal he's on ends in the summer.` },
  { id: 'arc.hf.kid.a', conditions: { kid: true }, text: `He is {age}.` },
  { id: 'arc.hf.kid.b', conditions: { kid: true }, text: `Not bad for a {age}-year-old.` },
  { id: 'arc.hf.kid.c', conditions: { kid: true }, text: `At {age}, most players are happy just to be dressed.` },
  { id: 'arc.hf.vet.a', conditions: { vet: true }, text: `He's {age}, and nobody has told him.` },
  { id: 'arc.hf.vet.b', conditions: { vet: true }, text: `He turned {age} and kept scoring.` },
  { id: 'arc.hf.vet.c', conditions: { vet: true }, text: `At {age} he's still doing it.` },
  { id: 'arc.hf.toi.a', conditions: { toiUp: true }, text: `The coach has noticed: {toiNow} minutes a night lately, up from {toiSzn}.` },
  { id: 'arc.hf.toi.b', conditions: { toiUp: true }, text: `His ice time has gone from {toiSzn} minutes to {toiNow} over the last three.` },
]

/** Fact sentences for a drought. One condition each. */
export const COLD_FACTS: ContentVariant[] = [
  { id: 'arc.cf.lp.a', conditions: { lastPoint: true }, text: `His last one was {lpWhat} against {lpOpp}.` },
  { id: 'arc.cf.lp.b', conditions: { lastPoint: true }, text: `You have to go back to {lpWhat} against {lpOpp}.` },
  { id: 'arc.cf.lp.c', conditions: { lastPoint: true }, text: `{lpOppCap} were the last team he got one against.` },
  { id: 'arc.cf.lp.d', conditions: { lastPoint: true }, text: `Before this it was {lpWhat} on {since}, against {lpOpp}.` },
  { id: 'arc.cf.lost.a', conditions: { lost: true }, text: `The {team} are {runRec} over the same games.` },
  { id: 'arc.cf.lost.b', conditions: { lost: true }, text: `They've gone {runRec} without him on the sheet.` },
  { id: 'arc.cf.lost.c', conditions: { lost: true }, text: `It shows in the results: {runRec}.` },
  { id: 'arc.cf.win.a', conditions: { won: true }, text: `The {team} have covered for him, going {runRec}.` },
  { id: 'arc.cf.win.b', conditions: { won: true }, text: `It has cost them less than it might have: {runRec} in that time.` },
  { id: 'arc.cf.win.c', conditions: { won: true }, text: `Winning hides it. They're {runRec} over the stretch.` },
  { id: 'arc.cf.cut.a', conditions: { toiDown: true }, text: `His minutes have gone with it: {toiNow} a night over the last three, against {toiSzn} for the season.` },
  { id: 'arc.cf.cut.b', conditions: { toiDown: true }, text: `The coach has cut him back to {toiNow} minutes from {toiSzn}.` },
  { id: 'arc.cf.cut.c', conditions: { toiDown: true }, text: `He's down to {toiNow} minutes a night. The season average is {toiSzn}.` },
  { id: 'arc.cf.keep.a', conditions: { toiSame: true }, text: `He's still getting {toiNow} minutes a night.` },
  { id: 'arc.cf.keep.b', conditions: { toiSame: true }, text: `The coach hasn't touched his ice time, {toiNow} minutes a night.` },
  { id: 'arc.cf.keep.c', conditions: { toiSame: true }, text: `The ice time is there, {toiNow} minutes a night.` },
  { id: 'arc.cf.last.a', conditions: { last: true }, text: `He had {lastPts} points in {lastGp} games last season.` },
  { id: 'arc.cf.last.b', conditions: { last: true }, text: `This is a man who put up {lastPts} last season.` },
  { id: 'arc.cf.last.c', conditions: { last: true }, text: `Last year's line was {lastPts} points in {lastGp}. This year's is {pts} in {gp}.` },
  { id: 'arc.cf.szn.a', conditions: { szn: true }, text: `He sits on {pts} points in {gp} games.` },
  { id: 'arc.cf.szn.d', conditions: { szn: true }, text: `{gp} games into his season, he has {pts} points.` },
  { id: 'arc.cf.szn.e', conditions: { szn: true }, text: `It leaves him at {seasonLine} for the year.` },
  { id: 'arc.cf.szn.b', conditions: { szn: true }, text: `Season line, stuck where it was: {seasonLine}.` },
  { id: 'arc.cf.szn.c', conditions: { szn: true }, text: `The {pts} points he does have all came in his other {otherGp} games.` },
  { id: 'arc.cf.rich.a', conditions: { rich: true }, text: `He costs {cap} against the cap.` },
  { id: 'arc.cf.rich.b', conditions: { rich: true }, text: `{cap} buys more than this, or is supposed to.` },
  { id: 'arc.cf.rich.c', conditions: { rich: true }, text: `That's a {cap} cap hit going without.` },
  { id: 'arc.cf.rich.d', conditions: { rich: true }, text: `At {cap} a season, he's paid to be the one fixing this.` },
  { id: 'arc.cf.rich.e', conditions: { rich: true }, text: `Nobody on a {cap} cap hit gets a quiet slump.` },
  { id: 'arc.cf.exp.a', conditions: { expiring: true }, text: `He's playing for a contract, too: his is up this summer.` },
  { id: 'arc.cf.exp.b', conditions: { expiring: true }, text: `The timing is poor. His deal ends in the summer.` },
  { id: 'arc.cf.exp.c', conditions: { expiring: true }, text: `A man in the last year of his deal can't afford many of these.` },
  { id: 'arc.cf.exp.d', conditions: { expiring: true }, text: `His contract runs out in July, and this is the stretch his next one gets priced on.` },
  { id: 'arc.cf.exp.e', conditions: { expiring: true }, text: `He's in the last year of his deal, and the clubs he'll talk to in July are watching this too.` },
  { id: 'arc.cf.kid.a', conditions: { kid: true }, text: `He's {age}. It happens to them all.` },
  { id: 'arc.cf.kid.b', conditions: { kid: true }, text: `He's only {age}.` },
  { id: 'arc.cf.vet.a', conditions: { vet: true }, text: `At {age}, people start asking a different question about it.` },
  { id: 'arc.cf.vet.b', conditions: { vet: true }, text: `He's {age}, and the slumps get read differently at that age.` },
]

/** A player running well above his own past. Conditions: last (a full season to compare with). */
export const BREAKOUT_POOL: ContentVariant[] = [
  ...rows([
    ['arc.bo.last.a', `{name} is having the year of his career`, `{pts} points in {gp} games. He had {lastPts} in {lastGp} last season.`],
    ['arc.bo.last.b', `Nobody saw {name} coming`, `A {pace}-point pace from a {pos} who finished last season with {lastPts}.`],
    ['arc.bo.last.c', `{name} has left last season behind`, `He took {lastGp} games to get {lastPts} points a year ago. He's at {pts} after {gp}.`],
    ['arc.bo.last.d', `Breakout season: {name} on pace for {pace}`, `Last year's total was {lastPts}. The {team} did not plan for this and will not complain.`],
    ['arc.bo.last.e', `Where did this come from? {name} has {pts} in {gp}`, `He's {age}, and last season he had {lastPts} all year.`],
    ['arc.bo.last.f', `{name}, {lastPts} points last year, is on pace for {pace}`, `{seasonLine} through {gp} games for the {team}.`],
  ], { careerYear: true }),
  ...rows([
    ['arc.bo.a', `{name} on pace for {pace} points`, `{seasonLine} in {gp} games, more than the {team} had any reason to count on.`],
    ['arc.bo.b', `{name} is ahead of every forecast`, `{pts} points through {gp} games for the {age}-year-old {pos}.`],
    ['arc.bo.c', `The {team} have found something in {name}`, `{pts} points in {gp} games. Keep that up and it's {pace} by April.`],
    ['arc.bo.d', `{name} is scoring like a different player`, `The {pos} has {seasonLine} after {gp} games.`],
    ['arc.bo.e', `Is {name} for real?`, `{gp} games is a fair sample, and he has {pts} points in them.`],
    ['arc.bo.f', `Surprise of the season: {name}`, `{age} years old, {cap} on the cap, {pts} points in {gp} games.`],
  ]),
]

/** A player running well below what his club counts on. */
export const BUST_POOL: ContentVariant[] = [
  ...rows([
    ['arc.bu.last.a', `{name} off to a slow start`, `{pts} points in {gp} games. Last season he had {lastPts} in {lastGp}.`],
    ['arc.bu.last.b', `Where is {namePoss} offence?`, `He's on a {pace}-point pace a year after putting up {lastPts}.`],
    ['arc.bu.last.c', `{name} is a long way off last season`, `{lastPts} points then, {pace} on the current pace.`],
    ['arc.bu.last.d', `Last year's {name} hasn't shown up yet`, `He gave them {lastPts} points last year. He has {pts} so far, {gp} games in.`],
    ['arc.bu.last.e', `Early questions about {name}`, `{gp} games, {pts} points, from a {pos} who had {lastPts} last season.`],
    ['arc.bu.last.f', `{name} searching for last year's game`, `At {pts} points through {gp}, he'd finish with {pace}. He had {lastPts} a year ago.`],
  ], { downYear: true }),
  ...rows([
    ['arc.bu.a', `Slow start for {name}`, `{seasonLine} in {gp} games, and the {team} counted on more.`],
    ['arc.bu.b', `{name} not producing yet`, `{pts} points through {gp} games for a {pos} who costs {cap}.`],
    ['arc.bu.c', `The {team} need more from {name}`, `He is on pace for {pace} points.`],
    ['arc.bu.d', `{gp} games in, {name} has {pts} points`, `That's a {pace}-point season, and it isn't what the {team} drew up.`],
    ['arc.bu.e', `{name} and the scoresheet are not on speaking terms`, `The {age}-year-old {pos} has {seasonLine} after {gp} games.`],
    ['arc.bu.f', `{name} well short of what was asked of him`, `The number after {gp} games is {pts} points.`],
    ['arc.bu.g', `Not the start {name} wanted`, `{seasonLine} for the {pos}, {gp} games into it.`],
    ['arc.bu.h', `Eyes on {name}`, `At {pts} points in {gp} games, he's one of the men the {team} can't afford to have cold.`],
    ['arc.bu.i', `{name}: {pts} points, {gp} games`, `The {team} built their forecast with him scoring more than that. On this pace he finishes with {pace}.`],
    ['arc.bu.j', `The {team} are still waiting on {name}`, `{seasonLine} so far. The {age}-year-old has {left} to turn it around.`],
    ['arc.bu.k', `A {pace}-point pace for {name}`, `That's where {gp} games have left the {pos}, and nobody in the {team} front office planned for it.`],
    ['arc.bu.l', `{name} hasn't got going`, `{pts} points in {gp} games. He costs {cap}, and the {team} are paying for more.`],
  ]),
]

/** A breakout holds: {pace} {pts} {gp}. */
export const BREAKOUT_HOLDS_POOL: ContentVariant[] = rows([
  ['arc.boh.a', `{namePoss} breakout is holding`, `{pts} points in {gp} games now, a {pace}-point pace.`],
  ['arc.boh.b', `{name} keeps it up`, `{gp} games in, it's still a {pace}-point season.`],
  ['arc.boh.c', `No sign of {name} slowing down`, `He's at {seasonLine} after {gp} games.`],
  ['arc.boh.d', `{gp} games of this from {name}`, `The pace says {pace}. He has {pts} of them already.`],
])
/** A breakout cools. */
export const PACE_COOLS_POOL: ContentVariant[] = rows([
  ['arc.boc.a', `{namePoss} pace cools`, `He sits at {pts} points in {gp} games, and the pace is down to {pace}.`],
  ['arc.boc.b', `{name} comes back to earth`, `{pts} points in {gp} games. It projects to {pace} now.`],
  ['arc.boc.c', `The hot start is over for {name}`, `{pts} points in {gp} games is still a good season. It is no longer a surprising one.`],
  ['arc.boc.d', `{namePoss} scoring levels off`, `He has {pts} in {gp}, on course for about {pace}.`],
])
/** A slow start deepens. */
export const BUST_DEEPENS_POOL: ContentVariant[] = rows([
  ['arc.bud.a', `Still no offence from {name}`, `{pts} points in {gp} games.`],
  ['arc.bud.b', `{namePoss} slow start is now a slow season`, `{gp} games in, he has {seasonLine}.`],
  ['arc.bud.c', `{name} is still searching`, `It's a {pace}-point pace after {gp} games.`],
  ['arc.bud.d', `Nothing has changed for {name}`, `{gp} games, {pts} points, {cap} on the cap.`],
])
/** A slow start recovers. */
export const BUST_LIFTS_POOL: ContentVariant[] = rows([
  ['arc.bul.a', `{name} quiets the talk about his start`, `He now has {pts} points in {gp} games.`],
  ['arc.bul.b', `{name} has found his game`, `The slow start is behind him: {pts} points in {gp} games, a {pace}-point pace.`],
  ['arc.bul.c', `{name} is producing again`, `{seasonLine} through {gp} games.`],
  ['arc.bul.d', `Back on track for {name}`, `After a quiet first stretch, he's up to {pts} points in {gp} games.`],
])

/** A club running well ahead of its projection. {name} {rank} {expected} {gap} {record} */
export const CINDERELLA_POOL: ContentVariant[] = rows([
  ['arc.cin.a', `{name} beating all expectations`, `Projected {expected}, sitting {rank}.`],
  ['arc.cin.b', `Nobody picked {name} to be here`, `They are {rank}. The preseason consensus had them {expected}.`],
  ['arc.cin.c', `{name} {gap} places ahead of schedule`, `{rank} overall, against a forecast of {expected}.`],
  ['arc.cin.d', `{name} keep making the forecast look silly`, `It said {expected}. The standings say {rank}.`],
  ['arc.cin.e', `Can {name} keep this up?`, `{rank} overall is {gap} places better than the forecast.`],
  ['arc.cin.f', `{name} are {rank}, and it isn't a typo`, `They were supposed to finish {expected}.`],
])
/** A club running well behind its projection. */
export const COLLAPSE_TEAM_POOL: ContentVariant[] = rows([
  ['arc.col.a', `{name} {gap} places below projection`, `They were picked {expected} and sit {rank}.`],
  ['arc.col.b', `What happened to {name}?`, `A preseason {expected} is now {rank}.`],
  ['arc.col.c', `{name} well off the pace`, `They were meant to be {expected}. They are {rank}.`],
  ['arc.col.d', `Trouble for {name}, {rank} overall`, `The forecast was {expected}.`],
  ['arc.col.e', `{name} can't find their game`, `{rank} in the league, {gap} places worse than the forecast.`],
  ['arc.col.f', `This is not the season {name} were promised`, `{expected} on paper, {rank} in the standings.`],
])
/** The run ends: the club is back near its forecast. {days} {rank} {expected} */
export const CINDERELLA_ENDS_POOL: ContentVariant[] = rows([
  ['arc.cin.end.a', `The run comes to an end for {name}`, `They're {rank} now, close to the {expected} the forecast gave them.`],
  ['arc.cin.end.b', `{name} slip back toward the forecast`, `{rank} overall. Picked {expected}, they spent {days} days well above it.`],
  ['arc.cin.end.c', `{namePoss} run above the forecast ends after {days} days`, `They have dropped to {rank}.`],
])
export const COLLAPSE_ENDS_POOL: ContentVariant[] = rows([
  ['arc.col.end.a', `{name} steady the ship`, `They're up to {rank}, back within reach of the {expected} they were picked to finish.`],
  ['arc.col.end.b', `{name} dig themselves out`, `{days} days well below the forecast, and now {rank} overall.`],
  ['arc.col.end.c', `The worst looks over for {name}`, `They have climbed to {rank}. The preseason pick was {expected}.`],
])

/** One line of club fact under a forecast post. One condition each. */
export const CLUB_FACTS: ContentVariant[] = [
  { id: 'arc.tf.rec.a', conditions: { rec: true }, text: `The record is {record}.` },
  { id: 'arc.tf.rec.b', conditions: { rec: true }, text: `They're {record}, {clubPts} points.` },
  { id: 'arc.tf.rec.c', conditions: { rec: true }, text: `{record} after {clubGp} games.` },
  { id: 'arc.tf.top.a', conditions: { top: true }, text: `{topName} leads them with {topPts} points.` },
  { id: 'arc.tf.top.b', conditions: { top: true }, text: `{topPts} of the points belong to {topName}.` },
  { id: 'arc.tf.top.c', conditions: { top: true }, text: `Their leading scorer is {topName}, with {topPts}.` },
  { id: 'arc.tf.gd.a', conditions: { gd: true }, text: `Goals for and against: {gf} and {ga}.` },
  { id: 'arc.tf.gd.b', conditions: { gd: true }, text: `They've scored {gf} and allowed {ga}.` },
  { id: 'arc.tf.win.a', conditions: { winning: true }, text: `They've won {streak} in a row.` },
  { id: 'arc.tf.win.b', conditions: { winning: true }, text: `The streak is at {streak} wins.` },
  { id: 'arc.tf.lose.a', conditions: { losing: true }, text: `They've lost {streak} straight.` },
  { id: 'arc.tf.lose.b', conditions: { losing: true }, text: `It's {streak} losses in a row now.` },
]

/** The rookie scoring race opens. {a} leads {b}; {ap}/{bp} points, {ag}/{bg} games. */
export const ROOKIE_RACE_POOL: ContentVariant[] = [
  ...rows([
    ['arc.rook.a', `Rookie race: {a} and {b}, nothing between them`, `They have {ap} points each. {a} has played {ag} games, {b} {bg}.`],
    ['arc.rook.b', `Two men tied on top of the rookie race`, `{a} and {b}, {ap} points apiece.`],
    ['arc.rook.c', `The rookie scoring lead is shared`, `{a} has {ap} points in {ag} games. {b} has {bp} in {bg}.`],
  ], { tied: true }),
  ...rows([
    ['arc.rook.d', `Rookie race: {a} leads, {b} is right there`, `{ap} points to {bp}, with the season into its last stretch.`],
    ['arc.rook.e', `{b} is chasing {a} for the rookie scoring lead`, `{a} has {ap} points in {ag} games, {b} {bp} in {bg}.`],
    ['arc.rook.f', `The rookie race is close`, `{a} is on {ap} points and {b} on {bp}.`],
  ], { tied: false }),
]
