/**
 * Front-office mail that used to be literal strings in career.ts — the welcome note, free agency opening, the frenzy, captaincy, recalls, trade replies and the result line — moved into authored variants (one per shape, picked by the caller) so l10n/pools can translate them. English output is unchanged.
 *
 * Each is rendered with `say(variant, slots)` (story/l10n/say.ts). Ids are
 * stable: translations key on them.
 */
import type { ContentVariant } from '@engine/story/contentEngine'

/* ── the summer takeover ── */
export const FO_WELCOME_SUMMER: ContentVariant = {
  id: 'fo.welcome.summer',
  text: `Welcome to the {team} front office`,
  text2: `The draft is behind the league and the summer is yours: run development camp, re-sign the men you want to keep, work July 1, and pick your 23 out of training camp. The season will judge all of it.`,
}

/* ── a career that opens with a fantasy draft (engine/league/fantasyDraft.ts) ── */
/** The welcome when the club was drafted. slots: {team} {count} */
export const FO_WELCOME_FANTASY: ContentVariant = {
  id: 'fo.welcome.fantasy',
  text: `Welcome to the {team} front office`,
  text2: `Your club is drafted and the staff has filled out the farm behind it. Everyone is under contract, so there is nobody to re-sign this June. The {count} players no club picked go on the market July 1. After that it's development camp, then training camp in September.`,
}
/** The papers on the draft. slots: {n} {first} {firstClub} {second} {secondClub} {third} {thirdClub} {best} {worst} {team} {rank} */
export const FO_FANTASY_RECAP: ContentVariant = {
  id: 'fo.fantasy.recap',
  text: `{first} goes first as all {n} clubs draft from scratch`,
  text2: `{firstClub} opened with {first}. {secondClub} took {second}, {thirdClub} took {third}. By our count {best} drafted the strongest club and {worst} the weakest. We have {team} at number {rank} of {n}.`,
}
/** The same when the GM's club came out best, or worst. */
export const FO_FANTASY_RECAP_BEST: ContentVariant = {
  id: 'fo.fantasy.recap.best',
  text: `{first} goes first as all {n} clubs draft from scratch`,
  text2: `{firstClub} opened with {first}. {secondClub} took {second}, {thirdClub} took {third}. By our count {team} drafted the strongest club of the {n}, and {worst} the weakest.`,
}
export const FO_FANTASY_RECAP_WORST: ContentVariant = {
  id: 'fo.fantasy.recap.worst',
  text: `{first} goes first as all {n} clubs draft from scratch`,
  text2: `{firstClub} opened with {first}. {secondClub} took {second}, {thirdClub} took {third}. By our count {best} drafted the strongest club. {team} come out last of the {n}.`,
}
/** The first season's end. slots: {team} {was} {now} {n} {steal} {stealClub} {stealAt} {points} */
export const FO_FANTASY_LATER: ContentVariant = {
  id: 'fo.fantasy.later',
  text: `One season after the draft: {team} finish number {now} of {n}`,
  text2: `Last summer we had {team} at number {was} of {n} on what they drafted. The table has them at number {now}. The best pick after round three was {steal}: {stealClub} got him at number {stealAt}, and he finished with {points} points.`,
}

/* ── promotion and relegation ── slots: {up} {down} · {team} {place} */
export const TIER_LEAGUE: ContentVariant = {
  id: 'fo.tier.league',
  text: `Going up: {up}`,
  text2: `{down} drop into Division Two and lose the gate that comes with Division One. {up} take their places in the autumn.`,
}
export const TIER_OPEN_ONE: ContentVariant = {
  id: 'fo.tier.open.one',
  text: `{team} start in Division One`,
  text2: `The league plays in two divisions of sixteen this year. We are in the top one. Eight make its playoffs and play for the championship. The last three go down to Division Two, where the gate and the budget are smaller.`,
}
export const TIER_OPEN_TWO: ContentVariant = {
  id: 'fo.tier.open.two',
  text: `{team} start in Division Two`,
  text2: `The league plays in two divisions of sixteen this year. We are in the lower one. The first two in the table go up, and so does the winner of our playoffs. The championship is played for in Division One.`,
}
export const TIER_UP: ContentVariant = {
  id: 'fo.tier.up',
  text: `{team} are going up`,
  text2: `{place} in Division Two was enough. Next season is in Division One, with a fuller building, a bigger budget and fifteen clubs that expect to beat us. The board will be happy to stay there for a year.`,
}
export const TIER_TITLE: ContentVariant = {
  id: 'fo.tier.title',
  text: `{team} win the Division Two playoffs and go up`,
  text2: `We finished {place} in the table and won the playoffs, and the winner always goes up. Next season is in Division One. The money gets better and so does everybody we play.`,
}
export const TIER_DOWN: ContentVariant = {
  id: 'fo.tier.down',
  text: `{team} are relegated`,
  text2: `{place} in Division One was not enough. Next season is in Division Two. Expect about a quarter off the gate and 15% off the owner's budget. The salary cap is the same in both divisions, so nobody has to go for cap reasons. Three clubs come back up every year.`,
}

/** The day before the GM's last game. slots: {place} {pts} {opp} {rivals} */
export const TIER_EVE_DOWN: ContentVariant = {
  id: 'fo.tier.eve.down',
  text: `One game left, and a win keeps us up`,
  text2: `We are {place} in Division One with {pts} points and we finish against {opp}. Win and nobody can push us into the last three. Lose and it is out of our hands. Still in it: {rivals}.`,
}
export const TIER_EVE_DOWN_HELP: ContentVariant = {
  id: 'fo.tier.eve.down.help',
  text: `One game left, and a win may not keep us up`,
  text2: `We are {place} in Division One with {pts} points and we finish against {opp}. We need the win and we need somebody else to slip. The clubs to watch: {rivals}.`,
}
export const TIER_EVE_UP: ContentVariant = {
  id: 'fo.tier.eve.up',
  text: `One game left, and a win takes us up`,
  text2: `We are {place} in Division Two with {pts} points and we finish against {opp}. Win and we are in the first two whatever the others do. Lose and it can still go through the playoffs. Still in it: {rivals}.`,
}
export const TIER_EVE_UP_HELP: ContentVariant = {
  id: 'fo.tier.eve.up.help',
  text: `One game left, and the first two are in reach`,
  text2: `We are {place} in Division Two with {pts} points and we finish against {opp}. We need the win and a slip above us. If it doesn't come, the playoffs are the other way up. The clubs to watch: {rivals}.`,
}
/** The last night of the regular season. slots: {down} {up} {safe} {last} {safePts} {lastPts} */
export const TIER_NIGHT: ContentVariant = {
  id: 'fo.tier.night',
  text: `Going down: {down}`,
  text2: `{down} finish in the last three of Division One and are relegated. {safe} stayed up with {safePts} points, {last} go down with {lastPts}. {up} go up as the first two in Division Two. One more place goes to the winner of its playoffs.`,
}
export const TIER_NIGHT_LEVEL: ContentVariant = {
  id: 'fo.tier.night.level',
  text: `Going down: {down}`,
  text2: `{down} finish in the last three of Division One and are relegated. {safe} and {last} ended level on points, and the tiebreak kept {safe} up. {up} go up as the first two in Division Two. One more place goes to the winner of its playoffs.`,
}
/** slots: {team} {place} */
export const TIER_TITLE_UP: ContentVariant = {
  id: 'fo.tier.title.up',
  text: `{team} win the Division Two playoffs`,
  text2: `We were going up already. Now we go up as the club that beat everybody else in Division Two, and the third place goes to the next club in the table.`,
}
/** The owner writes. slots: {team} {place} {owner} {gm} */
export const TIER_BOARD_DOWN: ContentVariant = {
  id: 'fo.tier.board.down',
  text: `{owner}: this club should not be in Division Two`,
  text2: `{gm}, nobody on the board planned for this. We will take in less and spend less next year, and I have to explain that to people who bought their seats for Division One. I want to be back up in a year. Come to the season review with a plan for it. {owner}`,
}
export const TIER_BOARD_DOWN_SEEN: ContentVariant = {
  id: 'fo.tier.board.down.seen',
  text: `{owner}: we go down, and we start again`,
  text2: `{gm}, I looked at this roster in September and I knew the risk. It still hurts tonight. The budget will be smaller. Use the year to build something that stays up when it gets there. {owner}`,
}
export const TIER_BOARD_UP: ContentVariant = {
  id: 'fo.tier.board.up',
  text: `{owner}: thank you for tonight`,
  text2: `{gm}, I have waited to write this letter. The budget goes up with the club, and so does the size of the job. Three clubs go down from Division One next spring and I don't want to be one of them. Enjoy it first. {owner}`,
}

/* ── free agency ── slots: {count} {names} {more} */
export const FO_FA_OPEN: ContentVariant = {
  id: 'fo.fa.open',
  text: `Free agency is open: {count} on the market`,
  text2: `The window is open and the board is deep — unsigned veterans, cap casualties and expiring deals all on offer. Names to know: {names}. The Free Agents desk has the whole market.`,
}
export const FO_FA_OPEN_MORE: ContentVariant = {
  id: 'fo.fa.open.more',
  text: `Free agency is open: {count} on the market`,
  text2: `The window is open and the board is deep — unsigned veterans, cap casualties and expiring deals all on offer. Names to know: {names}, and {more} more. The Free Agents desk has the whole market.`,
}

/** July 1 raises the cap; the space on the dashboard jumps with it. slots: {cap} {old} {used} {room} */
export const FO_CAP_UP: ContentVariant = {
  id: 'fo.cap.up',
  text: `The cap goes up to {cap}`,
  text2: `The new league year started this morning, and the cap with it: {cap}, up from {old}. We have {used} committed, so there's {room} to spend.`,
}
/** The same morning, still over. slots: {cap} {old} {used} {over} */
export const FO_CAP_UP_OVER: ContentVariant = {
  id: 'fo.cap.up.over',
  text: `The cap goes up to {cap}`,
  text2: `The new league year started this morning, and the cap with it: {cap}, up from {old}. We have {used} committed. That's still {over} over, and it has to be fixed by opening night.`,
}

/* ── next season's contract rules, in June ── slots: {season} {min} {was} {own} {fa} {ownWas} {faWas} */
export const FO_RULES_BOTH: ContentVariant = {
  id: 'fo.rules.both',
  text: `New contract rules for {season}`,
  text2: `Two things change. A deal that starts in {season} has to pay at least {min}, up from {was}. And once camp opens, the longest contract drops to {own} years for your own player and {fa} for anyone else's. Sign before camp and the old limits still hold: {ownWas} and {faWas}. Contracts already signed stay as they are.`,
}
export const FO_RULES_TERMS: ContentVariant = {
  id: 'fo.rules.terms',
  text: `New contract rules for {season}`,
  text2: `Once camp opens, the longest contract is {own} years for your own player and {fa} for anyone else's. Sign before camp and today's limits still hold: {ownWas} and {faWas}. Contracts already signed stay as they are.`,
}
export const FO_RULES_MIN: ContentVariant = {
  id: 'fo.rules.min',
  text: `League minimum goes to {min}`,
  text2: `A deal that starts in {season} has to pay at least {min}, up from {was}. Contracts already signed stay as they are.`,
}

/* ── July 1 ── slots: {total} {signings} {top} {spender} {spend} {gm} {gmStyle} */
export const FO_FRENZY: ContentVariant = {
  id: 'fo.frenzy',
  text: `FRENZY: {total} committed as free agency opens`,
  text2: `The market opened at noon and the money moved fast — {signings} signings on day one, {total} in total commitments. The big tickets: {top}. Biggest spender: {spender} at {spend}.`,
}
export const FO_FRENZY_GM: ContentVariant = {
  id: 'fo.frenzy.gm',
  text: `FRENZY: {total} committed as free agency opens`,
  text2: `The market opened at noon and the money moved fast — {signings} signings on day one, {total} in total commitments. The big tickets: {top}. Biggest spender: {spender} at {spend} — {gm} ({gmStyle}) came to shop.`,
}
/** One big ticket in the frenzy list. slots: {name} {abbr} {aav} {years} */
export const FO_FRENZY_ITEM: ContentVariant = {
  id: 'fo.frenzy.item',
  text: `{name} → {abbr} ({aav} × {years}y)`,
}
/** slots: {names} */
export const FO_FRENZY_DAY2: ContentVariant = {
  id: 'fo.frenzy.day2',
  text: `Frenzy, day two: the second wave signs`,
  text2: `The market kept moving: {names} all found homes as clubs filled the holes day one left open.`,
}

/* ── an AI club extends one of its own ── slots: {abbr} {name} (body: AI_EXTENSION_NEWS) */
export const FO_AI_EXTENSION_HEAD: ContentVariant = {
  id: 'fo.ext.head',
  text: `{abbr} extend {name}`,
}

/* ── the GM names a captain ── slots: {name} {team} */
export const FO_CAPTAIN: ContentVariant = {
  id: 'fo.captain',
  text: `{name} named captain`,
  text2: `{name} will wear the C for the {team}. A vote of confidence from the front office.`,
}

/* ── a recall from the farm ── slots: {name} {ahl} {pos} {age} */
export const FO_RECALL: ContentVariant = {
  id: 'fo.recall',
  text: `{name} recalled from {ahl}`,
  text2: `{name} ({pos}, {age}) has been recalled from the farm.`,
}

/* ── sent down to the farm ── slots: {name} {ahl} {pos} {age} */
export const FO_ASSIGN: ContentVariant = {
  id: 'fo.assign',
  text: `{name} assigned to {ahl}`,
  text2: `{name} ({pos}, {age}) has been assigned to the farm.`,
}
export const FO_ASSIGN_WAIVERS: ContentVariant = {
  id: 'fo.assign.waivers',
  text: `{name} assigned to {ahl}`,
  text2: `{name} ({pos}, {age}) cleared waivers and assigned to the farm.`,
}

/* ── trade replies ── slots: {abbr} {gm} / {abbr} {partner} */
export const FO_TRADE_WEIGHING: ContentVariant = {
  id: 'fo.trade.weighing',
  text: `{abbr} are weighing your offer`,
  text2: `{gm} took your proposal under advisement — he'll get back to you in a day or two.`,
}
export const FO_TRADE_MOVED: ContentVariant = {
  id: 'fo.trade.moved',
  text: `The deal with {abbr} fell through`,
  text2: `By the time {partner} came back, the pieces had moved — the proposal is dead.`,
}

/* ── the result line ── slots: {when} {us} {them} {suffix} {opp}
 * {suffix} is ' (OT)', ' (SO)' or '' — the glossary translates it. */
export const FO_RESULT: Record<'win' | 'loss' | 'otl', Record<'home' | 'away', ContentVariant>> = {
  win: {
    home: { id: 'fo.res.win.home', text: `{when}: Win {us}-{them}{suffix} vs {opp}` },
    away: { id: 'fo.res.win.away', text: `{when}: Win {us}-{them}{suffix} @ {opp}` },
  },
  loss: {
    home: { id: 'fo.res.loss.home', text: `{when}: Loss {us}-{them}{suffix} vs {opp}` },
    away: { id: 'fo.res.loss.away', text: `{when}: Loss {us}-{them}{suffix} @ {opp}` },
  },
  otl: {
    home: { id: 'fo.res.otl.home', text: `{when}: OT loss {us}-{them}{suffix} vs {opp}` },
    away: { id: 'fo.res.otl.away', text: `{when}: OT loss {us}-{them}{suffix} @ {opp}` },
  },
}

/** Every variant above, as one pool — for the translation check and the coverage table. */
/* ── the club one level under the farm (engine/league/lowerFarm.ts) ── slots: {name} {club} {farm} {age} {pos} */
export const FO_LOWER_SEND: ContentVariant = {
  id: 'fo.lower.send',
  text: `{name} sent to {club}`,
  text2: `{name} ({pos}, {age}) leaves {farm} for {club}, where there's a spot in the lineup for him. His contract doesn't change and he's still your player. You can bring him back to the farm any day.`,
}
export const FO_LOWER_UP: ContentVariant = {
  id: 'fo.lower.up',
  text: `{name} back with {farm}`,
  text2: `{name} ({pos}, {age}) is up from {club} and joins {farm}.`,
}
/** The farm ran short and took him back. slots: {need} */
export const FO_LOWER_SHORT: ContentVariant = {
  id: 'fo.lower.short',
  text: `{farm} call {name} back from {club}`,
  text2: `{farm} are short of healthy {need}, so {name} is on his way up from {club}.`,
}
export const FO_LOWER_ADVISE_GOALIE: ContentVariant = {
  id: 'fo.lower.advise.goalie',
  text: `{name} isn't getting a net`,
  text2: `{name} is {age} and third in line with {farm}. Third goalies don't dress. {club} would give him starts, and we can have him back the day we need him. I'd send him. You'll find it on the roster page, under the farm.`,
}
export const FO_LOWER_ADVISE_KID: ContentVariant = {
  id: 'fo.lower.advise.kid',
  text: `{name} is watching from the press box`,
  text2: `{name} is {age} and he isn't in the {farm} lineup. {club} would play him every night. I'd send him down until a spot opens. You'll find it on the roster page, under the farm.`,
}
export const FO_LOWER_ADVISE_KID_B: ContentVariant = {
  id: 'fo.lower.advise.kid.b',
  text: `No ice time for {name}`,
  text2: `{farm} have a full lineup and {name}, {age}, isn't in it. He needs games more than he needs practices. {club} have a spot for him. Say the word on the roster page, under the farm.`,
}
export const FO_LOWER_ADVISE_KID_C: ContentVariant = {
  id: 'fo.lower.advise.kid.c',
  text: `A spot for {name} with {club}`,
  text2: `{name} is {age} and sitting out with {farm}. {club} would put him in the lineup right away. If someone gets hurt on the farm he's a day away. The button is on the roster page, under the farm.`,
}
export const FO_LOWER_ADVISE_UP: ContentVariant = {
  id: 'fo.lower.advise.up',
  text: `{name} has earned a look with {farm}`,
  text2: `{name} is running hot with {club}. I'd bring him up and see if it holds against better players. His numbers are on the roster page, under the farm.`,
}
/** That league is finished. slots: {names} {farm} {league} */
export const FO_LOWER_HOME_ONE: ContentVariant = {
  id: 'fo.lower.home.one',
  text: `{names} is back with {farm}`,
  text2: `The {league} season is over, so {names} is on the farm's roster again.`,
}
export const FO_LOWER_HOME: ContentVariant = {
  id: 'fo.lower.home',
  text: `Your {league} men are back with {farm}`,
  text2: `The {league} season is over. {names} are on the farm's roster again.`,
}
/** A pairing changes hands. slots: {team} {from} {to} {league} */
export const FO_LOWER_SWITCH: ContentVariant = {
  id: 'fo.lower.switch',
  text: `We have a new {league} club: {to}`,
  text2: `The agreement with {from} has run out. From this season the men we send down a level play for {to}.`,
}
export const FO_LOWER_SWITCH_OTHER: ContentVariant = {
  id: 'fo.lower.switch.other',
  text: `{team} leave {from} for {to}`,
  text2: `{team} have changed their {league} affiliate. {to} take their players from this season, and {from} keep their other partner.`,
}

/* ── a brand new club (engine/league/expansion.ts) ── slots: {team} */
export const FO_WELCOME_EXPANSION: ContentVariant = {
  id: 'fo.welcome.expansion',
  text: `Welcome to the {team} front office`,
  text2: `We have a roster and a farm, and we have never played a game. Next is the draft lottery, where the league starts a new club third in the draw. Then the entry draft, development camp and July 1. Everyone you drafted from the other clubs is under contract, so none of them needs a new deal this June.`,
}
/** The database's June draft has been held already. */
export const FO_WELCOME_EXPANSION_LATE: ContentVariant = {
  id: 'fo.welcome.expansion.late',
  text: `Welcome to the {team} front office`,
  text2: `We have a roster and a farm, and we have never played a game. This year's entry draft was held before we joined, so our first is next June. Miss the playoffs and the league starts us no lower than third in that lottery. Until then it's development camp, July 1 and training camp. Everyone you drafted from the other clubs is under contract.`,
}
/** slots: {team} {count} {first} {firstClub} {second} {secondClub} {third} {thirdClub}; with deals also {picks}, a list of "club (year, round)" */
export const FO_EXPANSION_RECAP: ContentVariant = {
  id: 'fo.expansion.recap',
  text: `{team} name their first {count} players`,
  text2: `One man from each club, and three names stand out. {first} was open at {firstClub}, {second} at {secondClub} and {third} at {thirdClub}, and {team} took all three.`,
}
export const FO_EXPANSION_RECAP_DEALS: ContentVariant = {
  id: 'fo.expansion.recap.deals',
  text: `{team} name their first {count} players`,
  text2: `One man from each club, and three names stand out. {first} was open at {firstClub}, {second} at {secondClub} and {third} at {thirdClub}, and {team} took all three. The side deals brought draft picks with them: {picks}.`,
}
/** The first season's end. slots: {team} {now} {n} {top} {points} {topClub} {left} {count} */
export const FO_EXPANSION_LATER: ContentVariant = {
  id: 'fo.expansion.later',
  text: `One season old: {team} finish number {now} of {n}`,
  text2: `{top} led the men from the expansion draft with {points} points. {topClub} had left him open. Still with the club or its farm: {left} of the {count}.`,
}

export const FRONT_OFFICE_MAIL_POOL: ContentVariant[] = [
  FO_WELCOME_EXPANSION, FO_WELCOME_EXPANSION_LATE, FO_EXPANSION_RECAP, FO_EXPANSION_RECAP_DEALS, FO_EXPANSION_LATER,
  FO_LOWER_SEND, FO_LOWER_UP, FO_LOWER_SHORT, FO_LOWER_ADVISE_GOALIE, FO_LOWER_ADVISE_KID, FO_LOWER_ADVISE_KID_B, FO_LOWER_ADVISE_KID_C, FO_LOWER_ADVISE_UP, FO_LOWER_HOME, FO_LOWER_HOME_ONE,
  FO_LOWER_SWITCH, FO_LOWER_SWITCH_OTHER,
  FO_WELCOME_FANTASY, FO_FANTASY_RECAP, FO_FANTASY_RECAP_BEST, FO_FANTASY_RECAP_WORST, FO_FANTASY_LATER,
  TIER_LEAGUE, TIER_OPEN_ONE, TIER_OPEN_TWO, TIER_UP, TIER_TITLE, TIER_DOWN,
  TIER_EVE_DOWN, TIER_EVE_DOWN_HELP, TIER_EVE_UP, TIER_EVE_UP_HELP, TIER_NIGHT, TIER_NIGHT_LEVEL, TIER_TITLE_UP, TIER_BOARD_DOWN, TIER_BOARD_DOWN_SEEN, TIER_BOARD_UP,
  FO_WELCOME_SUMMER, FO_CAP_UP, FO_CAP_UP_OVER, FO_RULES_BOTH, FO_RULES_MIN, FO_RULES_TERMS, FO_FA_OPEN, FO_FA_OPEN_MORE, FO_FRENZY, FO_FRENZY_GM, FO_FRENZY_ITEM, FO_FRENZY_DAY2,
  FO_AI_EXTENSION_HEAD, FO_CAPTAIN, FO_RECALL, FO_ASSIGN, FO_ASSIGN_WAIVERS, FO_TRADE_WEIGHING, FO_TRADE_MOVED,
  ...Object.values(FO_RESULT).flatMap((r) => [r.home, r.away]),
]
