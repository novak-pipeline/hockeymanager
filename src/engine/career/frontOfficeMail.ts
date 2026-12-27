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
export const FRONT_OFFICE_MAIL_POOL: ContentVariant[] = [
  FO_WELCOME_FANTASY, FO_FANTASY_RECAP, FO_FANTASY_RECAP_BEST, FO_FANTASY_RECAP_WORST, FO_FANTASY_LATER,
  TIER_LEAGUE, TIER_OPEN_ONE, TIER_OPEN_TWO, TIER_UP, TIER_TITLE, TIER_DOWN,
  FO_WELCOME_SUMMER, FO_CAP_UP, FO_CAP_UP_OVER, FO_RULES_BOTH, FO_RULES_MIN, FO_RULES_TERMS, FO_FA_OPEN, FO_FA_OPEN_MORE, FO_FRENZY, FO_FRENZY_GM, FO_FRENZY_ITEM, FO_FRENZY_DAY2,
  FO_AI_EXTENSION_HEAD, FO_CAPTAIN, FO_RECALL, FO_ASSIGN, FO_ASSIGN_WAIVERS, FO_TRADE_WEIGHING, FO_TRADE_MOVED,
  ...Object.values(FO_RESULT).flatMap((r) => [r.home, r.away]),
]
