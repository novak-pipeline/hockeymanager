/**
 * The words on the consequences layer (docs/CONSEQUENCES.md): a burned rival
 * GM's price, the AGM's warning after a lopsided deal, revenge-game callbacks,
 * trade re-grades, coach grades, the GM-identity column, the owner's season
 * letter, "the one that got away", approaches and resignations.
 *
 * Every pool is picked with `pickSeasonal` and the save's content ledger (no
 * repeat inside three seasons while a fresh sibling exists). Siblings sit at
 * equal specificity. Facts come from the caller; no hidden ratings, ever.
 * Follows .claude/skills/game-writing/SKILL.md.
 */
import type { ContentVariant } from '@engine/story/contentEngine'

/** The rival GM's line when a repeat fleecing has put a price on you.
 *  Slots: {gm} {deal} {when}. ctx: fleeces (2 | 3). */
export const GRUDGE_ASK_POOL: ContentVariant[] = [
  { id: 'cq.gr.2.1', conditions: { fleeces: 2 }, text: `{gm}: "After {deal} {when}, you'll pay full price. Every time."` },
  { id: 'cq.gr.2.2', conditions: { fleeces: 2 }, text: `{gm}: "I remember {deal}. So does my owner. Bring me something real."` },
  { id: 'cq.gr.2.3', conditions: { fleeces: 2 }, text: `{gm} brings up {deal} before you finish the pitch. The price went up the day that deal closed.` },
  { id: 'cq.gr.2.4', conditions: { fleeces: 2 }, text: `{gm}: "You got me once with {deal}. I'm reading the fine print on this one twice."` },
  { id: 'cq.gr.3.1', conditions: { fleeces: 3 }, text: `{gm}: "Three times now. {deal} was the last. Overpay or call someone else."` },
  { id: 'cq.gr.3.2', conditions: { fleeces: 3 }, text: `{gm} takes the call and says almost nothing. Since {deal} {when}, you only get his asking price.` },
  { id: 'cq.gr.3.3', conditions: { fleeces: 3 }, text: `{gm}: "My scouts have a folder on your deals. {deal} is on top. Full value or nothing."` },
  { id: 'cq.gr.3.4', conditions: { fleeces: 3 }, text: `{gm}: "I've been burned by you enough. {deal} cost me a lot of sleep. No discounts."` },
]

/** The AGM after a lopsided deal closes. Slots: {agm} {gm} {club}. ctx: repeat. */
export const TRUST_HIT_POOL: ContentVariant[] = [
  { id: 'cq.th.f.1', conditions: { repeat: false }, text: `{gm} will look at this one again`, text2: `{agm}: "We won that trade by a lot. {gm} will figure it out by the weekend, and he'll remember it the next time we call {club}."` },
  { id: 'cq.th.f.2', conditions: { repeat: false }, text: `A good day for us, a long one in {clubPoss} office`, text2: `{agm}: "That's a deal people will talk about. {gm} won't be thrilled when his owner asks about it. One of those is fine. Two and he stops picking up."` },
  { id: 'cq.th.f.3', conditions: { repeat: false }, text: `{agm} on the {club} deal: enjoy it`, text2: `{agm}: "We got the better end, clearly. {gm} took a hit with his own people on this. Expect him to be careful with us for a while."` },
  { id: 'cq.th.f.4', conditions: { repeat: false }, text: `{gm} is getting calls about that trade`, text2: `{agm}: "The papers in {clubPoss} market are already asking how he lost that one. He'll want it back someday. Keep that in mind before we go back to him."` },
  { id: 'cq.th.r.1', conditions: { repeat: true }, text: `{gm} has stopped laughing about our deals`, text2: `{agm}: "That's twice now we've taken {club} to the cleaners. {gm} won't give us a fair price again for a while. If we need him, it will cost us."` },
  { id: 'cq.th.r.2', conditions: { repeat: true }, text: `Word is out on how we deal with {club}`, text2: `{agm}: "Another lopsided one with {gm}. Other GMs notice that. He will make us overpay next time, and I wouldn't blame him."` },
  { id: 'cq.th.r.3', conditions: { repeat: true }, text: `{agm}: we've burned {club} again`, text2: `{agm}: "{gm} called me after this one. He wasn't yelling. He said the next deal starts at full price, and I believe him."` },
  { id: 'cq.th.r.4', conditions: { repeat: true }, text: `{clubPoss} front office is done giving us breaks`, text2: `{agm}: "That's a pattern now, and {gm} knows it. The relationship will heal if we leave him alone for a season. Until then, every ask from {club} goes up."` },
]

/** Revenge game, after the whistle. Slots: {name} {month} {line} {opp} {club}.
 *  ctx: side ('against' = a man you traded burned you; 'for' = a man you got
 *  burned his old club). */
export const REVENGE_POST_POOL: ContentVariant[] = [
  { id: 'cq.rv.a.1', conditions: { side: 'against' }, text: `{name} gets his night against {club}`, text2: `Moved in {month}, {line} tonight against the club that traded him.` },
  { id: 'cq.rv.a.2', conditions: { side: 'against' }, text: `{name} remembers the trade`, text2: `First game against {club} since the {month} deal. {name} had {line}, and he didn't hide what it meant.` },
  { id: 'cq.rv.a.3', conditions: { side: 'against' }, text: `The old face burns {club}`, text2: `{name} went to {opp} in {month}. Tonight he put up {line} on his old teammates.` },
  { id: 'cq.rv.a.4', conditions: { side: 'against' }, text: `{name}: {line} against his old team`, text2: `The {month} trade came up in every pregame segment, and {name} gave them something to talk about after it too.` },
  { id: 'cq.rv.a.5', conditions: { side: 'against' }, text: `{name} makes {club} pay`, text2: `Traded in {month}. Back in the building tonight with {opp}, and {line} on the scoresheet.` },
  { id: 'cq.rv.f.1', conditions: { side: 'for' }, text: `{name} gets one back on {opp}`, text2: `{opp} moved him in {month}. Tonight, against them, {name} had {line}.` },
  { id: 'cq.rv.f.2', conditions: { side: 'for' }, text: `{name} against his old club: {line}`, text2: `The {month} trade looks good for {club} tonight. {name} had {line} against the team that let him go.` },
  { id: 'cq.rv.f.3', conditions: { side: 'for' }, text: `{name} shows {opp} what they gave up`, text2: `First meeting since {opp} dealt him in {month}. {line}, and a long skate past their bench after the last one.` },
  { id: 'cq.rv.f.4', conditions: { side: 'for' }, text: `Revenge game goes to {name}`, text2: `{opp} traded him in {month}. {name} answered with {line} tonight.` },
  { id: 'cq.rv.f.5', conditions: { side: 'for' }, text: `{name} had this one circled`, text2: `He never said it out loud after the {month} trade. He didn't have to: {line} against {opp}.` },
]

/** The beat writer's re-grade of a trade. Slots: {deal} {partner} {years}
 *  {now} {verdict} {when}. ctx: verdict. */
export const TRADE_REGRADE_POOL: ContentVariant[] = [
  { id: 'cq.tr.wb.1', conditions: { verdict: 'wonBig' }, text: `{Deal}, {years} later: a robbery`, text2: `{when}, the deal with {partner} looked close. It doesn't now. {now}` },
  { id: 'cq.tr.wb.2', conditions: { verdict: 'wonBig' }, text: `Re-grading {deal}: the GM won it going away`, text2: `{Years} on, the trade with {partner} reads one way. {now}` },
  { id: 'cq.tr.wb.3', conditions: { verdict: 'wonBig' }, text: `{partner} would like {deal} back`, text2: `Look at what each side has to show {years} later. {now}` },
  { id: 'cq.tr.w.1', conditions: { verdict: 'won' }, text: `{Deal}, {years} later: the edge is ours`, text2: `Not a landslide, but the trade with {partner} has tilted our way. {now}` },
  { id: 'cq.tr.w.2', conditions: { verdict: 'won' }, text: `Re-grading {deal}: a win`, text2: `{Years} after the deal with {partner}, the better end is here. {now}` },
  { id: 'cq.tr.w.3', conditions: { verdict: 'won' }, text: `How {deal} has aged: well`, text2: `{when} it was a hockey trade with {partner}. {Years} on, we got more out of it. {now}` },
  { id: 'cq.tr.e.1', conditions: { verdict: 'even' }, text: `{Deal}, {years} later: nobody won`, text2: `The trade with {partner} still reads even. {now}` },
  { id: 'cq.tr.e.2', conditions: { verdict: 'even' }, text: `Re-grading {deal}: a fair trade`, text2: `{Years} later, both sides got about what they paid for. {now}` },
  { id: 'cq.tr.e.3', conditions: { verdict: 'even' }, text: `How {deal} has aged: a wash`, text2: `Neither {partner} nor this front office can claim it yet. {now}` },
  { id: 'cq.tr.l.1', conditions: { verdict: 'lost' }, text: `{Deal}, {years} later: {partner} got the better of it`, text2: `It isn't a disaster, but the trade has tilted their way. {now}` },
  { id: 'cq.tr.l.2', conditions: { verdict: 'lost' }, text: `Re-grading {deal}: a loss`, text2: `{Years} after the deal, {partner} can point to more. {now}` },
  { id: 'cq.tr.l.3', conditions: { verdict: 'lost' }, text: `How {deal} has aged: not well`, text2: `{when} it looked fair. {Years} on, the edge belongs to {partner}. {now}` },
  { id: 'cq.tr.lb.1', conditions: { verdict: 'lostBig' }, text: `{Deal}, {years} later: one to forget`, text2: `{partner} won that trade, and it isn't close. {now}` },
  { id: 'cq.tr.lb.2', conditions: { verdict: 'lostBig' }, text: `Re-grading {deal}: the one that stings`, text2: `{Years} on, the deal with {partner} is the worst on this GM's record. {now}` },
  { id: 'cq.tr.lb.3', conditions: { verdict: 'lostBig' }, text: `{partner} fleeced us in {deal}`, text2: `There is no kind way to put it {years} later. {now}` },
]

/** The coach's first grade, on the Feed. Slots: {coach} {club} {letter}
 *  {inherited} {final} {season}. ctx: band ('good' | 'mid' | 'bad'). */
export const COACH_GRADE_POOL: ContentVariant[] = [
  { id: 'cq.cg.g.1', conditions: { band: 'good' }, text: `{coach}'s first year: {letter}`, text2: `{club} handed him a roster that projected {inherited}. He finished {final}. That gap is coaching.` },
  { id: 'cq.cg.g.2', conditions: { band: 'good' }, text: `Grading the hire: {coach} gets an {letter}`, text2: `The roster looked like a {inherited}-place team in {season}. {coach} got {final} out of it.` },
  { id: 'cq.cg.g.3', conditions: { band: 'good' }, text: `{coach} beat the roster he was given`, text2: `Projected {inherited}, finished {final}. Grade: {letter}. The GM who hired him looks smart.` },
  { id: 'cq.cg.m.1', conditions: { band: 'mid' }, text: `{coach}'s first year: {letter}`, text2: `The roster projected {inherited}; {club} finished {final}. He got what the lineup was worth, no more.` },
  { id: 'cq.cg.m.2', conditions: { band: 'mid' }, text: `Grading the hire: {coach}, {letter}`, text2: `A {final}-place finish from a roster built for {inherited}. Hard to praise, hard to fault.` },
  { id: 'cq.cg.m.3', conditions: { band: 'mid' }, text: `{coach} gets a {letter} for {season}`, text2: `He finished about where the roster said he would: {final}, projected {inherited}. Year two will tell more.` },
  { id: 'cq.cg.b.1', conditions: { band: 'bad' }, text: `{coach}'s first year: {letter}`, text2: `{club} gave him a {inherited}-place roster. He finished {final}. The GM chose him, and the GM will answer for it.` },
  { id: 'cq.cg.b.2', conditions: { band: 'bad' }, text: `Grading the hire: {coach} gets a {letter}`, text2: `Projected {inherited}, finished {final}. That's points left on the table by the bench.` },
  { id: 'cq.cg.b.3', conditions: { band: 'bad' }, text: `{coach} lost ground on his roster`, text2: `{season}: a lineup built for {inherited} finished {final}. Grade {letter}, and the owner noticed.` },
]

/** The columnist names the GM's habit. Slots: {gm} {club} {why}. ctx: label. */
export const IDENTITY_PRESS_POOL: ContentVariant[] = [
  { id: 'cq.id.wd.1', conditions: { label: 'wheelerDealer' }, text: `{gm} never stops dialing`, text2: `{Why}. Every GM in the league has {clubPoss} number on speed dial, and {gm} is usually the one calling.` },
  { id: 'cq.id.wd.2', conditions: { label: 'wheelerDealer' }, text: `{clubPoss} GM is the busiest man at the deadline`, text2: `{Why}. If a player is available, {gm} has asked about him.` },
  { id: 'cq.id.wd.3', conditions: { label: 'wheelerDealer' }, text: `{clubPoss} roster changes by the week`, text2: `{Why}. Ask {gm} who his third-line centre is and he might have to check the transactions page.` },
  { id: 'cq.id.dr.1', conditions: { label: 'drafter' }, text: `{gm} can draft`, text2: `{Why}. Scouting departments around the league study {clubPoss} lists now.` },
  { id: 'cq.id.dr.2', conditions: { label: 'drafter' }, text: `The draft is where {gm} wins`, text2: `{Why}. That's a front office that sees things the consensus board misses.` },
  { id: 'cq.id.dr.3', conditions: { label: 'drafter' }, text: `{club} keep hitting at the draft`, text2: `{Why}. Other clubs have started watching who {gmPoss} scouts go to see.` },
  { id: 'cq.id.cw.1', conditions: { label: 'capWizard' }, text: `{gm} gets more per dollar than anyone`, text2: `{club} {why}. That doesn't happen by accident.` },
  { id: 'cq.id.cw.2', conditions: { label: 'capWizard' }, text: `{club} wins on a budget`, text2: `{gmPoss} team {why}. Rival capologists want to know how.` },
  { id: 'cq.id.cw.3', conditions: { label: 'capWizard' }, text: `{gm} and the art of the cheap contract`, text2: `{club} {why}. Every dollar on that cap sheet is doing a job.` },
  { id: 'cq.id.pg.1', conditions: { label: 'playersGm' }, text: `Agents like dealing with {gm}`, text2: `{Why}. Players hear about that, and free agents call their agents.` },
  { id: 'cq.id.pg.2', conditions: { label: 'playersGm' }, text: `{gm} keeps his word`, text2: `{Why}. In a league full of broken promises, players notice a GM who doesn't break his.` },
  { id: 'cq.id.pg.3', conditions: { label: 'playersGm' }, text: `Players talk, and they talk about {gm}`, text2: `{Why}. That reputation will be worth a discount or two in July.` },
  { id: 'cq.id.pb.1', conditions: { label: 'promiseBreaker' }, text: `{gmPoss} word has a shelf life`, text2: `{Why}. Agents now want it in writing before their clients sign in {club}.` },
  { id: 'cq.id.pb.2', conditions: { label: 'promiseBreaker' }, text: `Players are wary of {gmPoss} promises`, text2: `{Why}. The next agent across the table from {gm} will ask for guarantees.` },
  { id: 'cq.id.pb.3', conditions: { label: 'promiseBreaker' }, text: `{gm} has a trust problem with players`, text2: `{Why}. Agents in {clubPoss} orbit are telling clients to get it in writing.` },
  { id: 'cq.id.wn.1', conditions: { label: 'winNowGambler' }, text: `{gm} is pushing every chip in`, text2: `{Why}. {club} is built for this spring, and the bill comes later.` },
  { id: 'cq.id.wn.2', conditions: { label: 'winNowGambler' }, text: `{clubPoss} future is on the ice right now`, text2: `{Why}. {gm} is betting on the window. If it closes, the cupboard is bare.` },
  { id: 'cq.id.wn.3', conditions: { label: 'winNowGambler' }, text: `{gm} has bet the farm on this year`, text2: `{Why}. {club} had better be playing in May.` },
  { id: 'cq.id.pt.1', conditions: { label: 'patientBuilder' }, text: `{gm} doesn't chase`, text2: `{Why}. {club} grows its own, and its GM doesn't flinch when the phones ring.` },
  { id: 'cq.id.pt.2', conditions: { label: 'patientBuilder' }, text: `The slow build in {club}`, text2: `{Why}. {gm} has a plan, and so far he hasn't blinked.` },
  { id: 'cq.id.pt.3', conditions: { label: 'patientBuilder' }, text: `{gm} lets his roster grow`, text2: `{Why}. In a league of panic moves, {club} sit still and draft.` },
  { id: 'cq.id.hb.1', conditions: { label: 'hardBargainer' }, text: `GMs are careful around {gm}`, text2: `{Why}. The next time {club} calls, the other side will check its math twice.` },
  { id: 'cq.id.hb.2', conditions: { label: 'hardBargainer' }, text: `{gm} wins trades, and rivals remember`, text2: `{Why}. That works until nobody wants to deal with {club}.` },
  { id: 'cq.id.hb.3', conditions: { label: 'hardBargainer' }, text: `Nobody likes losing a trade to {gm}`, text2: `{Why}. GMs who got burned are slower to call {club} back.` },
]

/** The one that got away: a player you moved on from is a star elsewhere.
 *  Slots: {name} {club} {how} {line}. ctx: kind ('traded' | 'released' | 'passed'). */
export const GOT_AWAY_POOL: ContentVariant[] = [
  { id: 'cq.ga.t.1', conditions: { kind: 'traded' }, text: `{name}, the one we let go`, text2: `{how}. This season with {club}: {line}.` },
  { id: 'cq.ga.t.2', conditions: { kind: 'traded' }, text: `{name} is a star now, in {clubPoss} colours`, text2: `{how}. {line} this year. The fans haven't forgotten who made the call.` },
  { id: 'cq.ga.t.3', conditions: { kind: 'traded' }, text: `Look who's thriving in {club}`, text2: `{name}, {line} this season. {how}.` },
  { id: 'cq.ga.r.1', conditions: { kind: 'released' }, text: `{name} found a home in {club}`, text2: `{how}. {line} this season. Somebody else saw it.` },
  { id: 'cq.ga.r.2', conditions: { kind: 'released' }, text: `{name}, the one we let go`, text2: `{how}. Now: {line} for {club}.` },
  { id: 'cq.ga.r.3', conditions: { kind: 'released' }, text: `{name} made the most of the second chance`, text2: `{how}. {club} gave him minutes and he gave them {line}.` },
  { id: 'cq.ga.p.1', conditions: { kind: 'passed' }, text: `The pick after ours: {name}`, text2: `{how}. This season for {club}: {line}.` },
  { id: 'cq.ga.p.2', conditions: { kind: 'passed' }, text: `{name}, and the draft-day call we made`, text2: `{how}. {line} for {club} this year.` },
  { id: 'cq.ga.p.3', conditions: { kind: 'passed' }, text: `The draft board will hear about {name}`, text2: `{how}. He has {line} for {club} this season.` },
  { id: 'cq.ga.b.1', conditions: { kind: 'brag' }, text: `Our pick, their regret: {name}`, text2: `{how}. {line} this season, more than anyone taken after him.` },
  { id: 'cq.ga.b.2', conditions: { kind: 'brag' }, text: `{name} is making the scouts look smart`, text2: `{how}. {line} this year. The players taken right after him aren't close.` },
  { id: 'cq.ga.b.3', conditions: { kind: 'brag' }, text: `The draft call that paid off: {name}`, text2: `{how}. {line} this season.` },
]

/** A club with an open seat approaches the employed GM. Slots: {club} {money}
 *  {years} {rank}. */
export const APPROACH_POOL: ContentVariant[] = [
  { id: 'cq.ap.1', text: `{club} want to talk to you`, text2: `{clubPoss} owner called your agent before the review minutes were typed. Their GM chair is empty, the roster projects {rank}, and the offer is {years} years at {money} a season. The GM Career screen has it until the draft opens.` },
  { id: 'cq.ap.2', text: `An offer from {club}`, text2: `Word travels after a season like yours. {club} need a GM and want you: {years} years, {money} a year, a roster that projects {rank}. You have until the draft to answer on the GM Career screen.` },
  { id: 'cq.ap.3', text: `{club} come calling`, text2: `{club} have asked for permission to speak with you. {years} years at {money}. Their roster projects {rank}. Answer on the GM Career screen before the draft.` },
  { id: 'cq.ap.4', text: `Your phone rings: {club}`, text2: `{clubPoss} owner wants a new GM and has your name at the top of his list. The offer: {years} years, {money} a season. The roster projects {rank}. It stands until the draft opens.` },
]

/** The board's new deal for its own GM. Slots: {owner} {years} {money} {left}.
 *  ctx: kind ('early' | 'final' | 'proveIt'). */
export const EXTENSION_POOL: ContentVariant[] = [
  { id: 'cq.ex.e.1', conditions: { kind: 'early' }, text: `The board wants to extend you`, text2: `{owner} has a new contract on the table: {years} at {money} a season, starting next season in place of the last year of your deal. Sign it, ask for something else, or say no and work out the year you have left. The offer comes down when the draft opens.` },
  { id: 'cq.ex.e.2', conditions: { kind: 'early' }, text: `A new contract, a year early`, text2: `You have one year left. {owner} would sooner settle it now: {years}, {money} a season. You can take it, bargain, or turn it down. After the draft opens it is gone and you go into your last year.` },
  { id: 'cq.ex.e.3', conditions: { kind: 'early' }, text: `{owner} opens talks on your contract`, text2: `One year to run on your deal, and an offer to replace it: {years} at {money} a season. The number and the term can move, and so can the clauses. You have until the draft opens.` },
  { id: 'cq.ex.f.1', conditions: { kind: 'final' }, text: `Your contract is up, and the board has an offer`, text2: `{owner} wants you back: {years} at {money} a season. Sign it, bargain, or let your deal run out and go to the job market. No answer by the time the draft opens and you stay on for one more year at your old salary.` },
  { id: 'cq.ex.f.2', conditions: { kind: 'final' }, text: `The board offers you a new deal`, text2: `The season's last pay cheque closed out your contract. The new one reads {years} at {money} a season. You can sign, ask for more or walk away. If the draft opens first, the club keeps you one more year on the old money.` },
  { id: 'cq.ex.f.3', conditions: { kind: 'final' }, text: `{owner} wants your signature`, text2: `Your deal has run out. The offer in front of you is {years}, {money} a season. Answer before the draft opens. Leave it unanswered and you carry on for a year at what you made this season.` },
  { id: 'cq.ex.p.1', conditions: { kind: 'proveIt' }, text: `One year, take it or leave it`, text2: `You turned down {ownerPoss} offer last summer and the season went the other way. The new one is a single year at {money}, and he is not bargaining. You can sign it or leave for the job market. No answer by the draft and the club holds you to that same year.` },
  { id: 'cq.ex.p.2', conditions: { kind: 'proveIt' }, text: `{owner} remembers last summer`, text2: `He offered you a contract a year ago and you said no. After this season he is offering one year at {money} and will not move off it. Sign, or leave when the draft opens. Say nothing and that year is your deal.` },
  { id: 'cq.ex.p.3', conditions: { kind: 'proveIt' }, text: `A one-year offer from the board`, text2: `You bet on your last year and lost it. {owner} puts one season at {money} on the table, final. If you want out, the job market is open until the draft. Left alone, the one year stands.` },
]

/** The old club's press after the GM walks out. Slots: {gm} {club} {to}
 *  {left}. ctx: why ('poached' | 'resigned'). */
export const WALKOUT_POOL: ContentVariant[] = [
  { id: 'cq.wo.p.1', conditions: { why: 'poached' }, text: `{gm} leaves {club} for {to}`, text2: `{gm} had {left} left on his deal. He walks away from that money and from a fanbase that thought he was staying. The owner's statement was two lines long.` },
  { id: 'cq.wo.p.2', conditions: { why: 'poached' }, text: `{club} lose their GM to {to}`, text2: `{gm} is gone with {left} left on his contract. The phones in {clubPoss} front office have been busy all day, and not with good news.` },
  { id: 'cq.wo.p.3', conditions: { why: 'poached' }, text: `{to} poach {gm} from {club}`, text2: `{left} left on his deal and he took the call anyway. Fans in {club} are split between a thank-you and a shrug.` },
  { id: 'cq.wo.r.1', conditions: { why: 'resigned' }, text: `{gm} resigns as {club} GM`, text2: `{gm} has stepped down with {left} left on his contract and forfeits the rest of it. The club says the search for a replacement starts today.` },
  { id: 'cq.wo.r.2', conditions: { why: 'resigned' }, text: `{clubPoss} GM walks away`, text2: `{gm} resigned this morning. {left} left on the deal, and he leaves every dollar of it on the table.` },
  { id: 'cq.wo.r.3', conditions: { why: 'resigned' }, text: `{gm} is out in {club}, by his own choice`, text2: `The resignation letter was short. {gm} gives up {left} of salary. The owner thanked him and changed the subject.` },
]

/** A former player on his old GM, when the GM changes jobs. Slots: {name} {gm} {to}. */
export const FORMER_PLAYER_POOL: ContentVariant[] = [
  { id: 'cq.fp.1', text: `{name} on his old GM`, text2: `{name}: "{gm} did right by me. He told me where I stood, and it was true. {to} are getting a good one."` },
  { id: 'cq.fp.2', text: `{name} vouches for {gm}`, text2: `{name}: "Every promise he made me, he kept. Guys around the league know that. {to} will find out."` },
  { id: 'cq.fp.3', text: `A good word for {gm} from {name}`, text2: `{name}: "He traded me fair, and he called me himself to tell me. You remember that. Good for {to}."` },
]

/** Fans react to a big roster move. Slots: {name} {club}. ctx: move. */
export const FAN_MOVE_POOL: ContentVariant[] = [
  { id: 'cq.fm.fo.1', conditions: { move: 'favouriteOut' }, text: `Fans in {club} are not happy about {name}`, text2: `The phone-in shows lit up the minute {name} was traded. Some season-ticket holders say they're done. Attendance will tell if they mean it.` },
  { id: 'cq.fm.fo.2', conditions: { move: 'favouriteOut' }, text: `{name} trade stings in {club}`, text2: `He was the one jersey you saw everywhere in the building. The fans will need a reason to buy a new one.` },
  { id: 'cq.fm.fo.3', conditions: { move: 'favouriteOut' }, text: `The {name} trade goes over badly`, text2: `{club} fans spent the night online arguing about it. The club shop is selling his jersey at half price, and the comments under that post are not kind.` },
  { id: 'cq.fm.si.1', conditions: { move: 'starIn' }, text: `{club} fans buzzing about {name}`, text2: `Ticket office phones were busy within the hour. Fans want to see {name} in person, and they're buying to do it.` },
  { id: 'cq.fm.si.2', conditions: { move: 'starIn' }, text: `{name} sells tickets in {club}`, text2: `The club reports a jump in season-ticket calls since the news broke. A star changes the mood in a building.` },
  { id: 'cq.fm.si.3', conditions: { move: 'starIn' }, text: `{club} has a new face on the billboards`, text2: `{name} is the first star this market has had in a while, and the fans are acting like it.` },
]

/** The room reacts to a leader leaving or arriving. Slots: {name} {voice}
 *  {club}. ctx: move ('leaderOut' | 'leaderIn'). */
export const ROOM_MOVE_POOL: ContentVariant[] = [
  { id: 'cq.rm.o.1', conditions: { move: 'leaderOut' }, text: `{voice} on losing {name}`, text2: `{voice}: "He was the guy who talked in here when things went bad. Somebody has to do that now. I don't know who yet."` },
  { id: 'cq.rm.o.2', conditions: { move: 'leaderOut' }, text: `The room feels the {name} trade`, text2: `{voice}: "It's a business. We all know it. Doesn't make it easy when it's the guy who wore the letter."` },
  { id: 'cq.rm.o.3', conditions: { move: 'leaderOut' }, text: `{voice}: "Strange day"`, text2: `{voice}: "{name} was here before most of us. Practice was quiet. It'll take a while."` },
  { id: 'cq.rm.i.1', conditions: { move: 'leaderIn' }, text: `{voice} on {name}'s arrival`, text2: `{voice}: "He's won before. You can tell in the first practice. The young guys are already following him around."` },
  { id: 'cq.rm.i.2', conditions: { move: 'leaderIn' }, text: `{name} brings a voice to {club}`, text2: `{voice}: "We needed someone who's been there. He talked for two minutes after practice and everybody listened."` },
  { id: 'cq.rm.i.3', conditions: { move: 'leaderIn' }, text: `The room likes the {name} move`, text2: `{voice}: "That's a pro. He was the first one on the ice today. That stuff spreads."` },
]

/** The AGM brings a re-graded trade to the staff meeting. Slots: {deal}
 *  {years}. ctx: band ('won' | 'even' | 'lost'). */
export const TRADE_HINDSIGHT_LEAD_POOL: ContentVariant[] = [
  { id: 'cq.th.w.1', conditions: { band: 'won' }, text: `Quick one on {deal}. {Years} later, we came out ahead.` },
  { id: 'cq.th.w.2', conditions: { band: 'won' }, text: `The papers re-graded {deal} this week. {Years} on, it's ours.` },
  { id: 'cq.th.w.3', conditions: { band: 'won' }, text: `For the file: {deal} has aged well. {Years} in, we got the better end.` },
  { id: 'cq.th.e.1', conditions: { band: 'even' }, text: `On {deal}: {years} later, neither side won it.` },
  { id: 'cq.th.e.2', conditions: { band: 'even' }, text: `{Deal} still reads even, {years} on.` },
  { id: 'cq.th.e.3', conditions: { band: 'even' }, text: `The re-grade on {deal} came back a wash after {years}.` },
  { id: 'cq.th.l.1', conditions: { band: 'lost' }, text: `I'll say it so nobody else has to: {deal} hasn't worked. {Years} on, they got more.` },
  { id: 'cq.th.l.2', conditions: { band: 'lost' }, text: `{Deal}, {years} later. They're ahead on it. We should learn from that one.` },
  { id: 'cq.th.l.3', conditions: { band: 'lost' }, text: `The re-grade on {deal} isn't kind. {Years} on, the other side won it.` },
]

/** The owner's sign-off on his season letter. ctx: verdict, raised (the budget
 *  went up this review). No slots. */
export const OWNER_CLOSE_POOL: ContentVariant[] = [
  { id: 'cq.oc.x.1', conditions: { verdict: 'exceeded', raised: true }, text: `Better than I hoped. The budget goes up next year.` },
  { id: 'cq.oc.x.2', conditions: { verdict: 'exceeded', raised: true }, text: `You beat what I asked for. There's more money in next year's budget because of it.` },
  { id: 'cq.oc.x.3', conditions: { verdict: 'exceeded', raised: true }, text: `I'll say it plainly: that was a good year. Next year's budget reflects it.` },
  { id: 'cq.oc.x.4', conditions: { verdict: 'exceeded', raised: false }, text: `Better than I hoped. Do it again.` },
  { id: 'cq.oc.x.5', conditions: { verdict: 'exceeded', raised: false }, text: `You beat what I asked for. I won't forget it.` },
  { id: 'cq.oc.x.6', conditions: { verdict: 'exceeded', raised: false }, text: `I'll say it plainly: that was a good year.` },
  { id: 'cq.oc.m.1', conditions: { verdict: 'met' }, text: `You did what we asked. Keep going.` },
  { id: 'cq.oc.m.2', conditions: { verdict: 'met' }, text: `That's the job done. A little more next year wouldn't hurt.` },
  { id: 'cq.oc.m.3', conditions: { verdict: 'met' }, text: `We set a target and you hit it. Same again, and then some.` },
  { id: 'cq.oc.s.1', conditions: { verdict: 'missed' }, text: `Not good enough. I expect more next year.` },
  { id: 'cq.oc.s.2', conditions: { verdict: 'missed' }, text: `Close isn't what I asked for. Next year has to be better.` },
  { id: 'cq.oc.s.3', conditions: { verdict: 'missed' }, text: `We fell short. I'll be watching the first month closely.` },
  { id: 'cq.oc.f.1', conditions: { verdict: 'failed' }, text: `This is the year I will remember when we talk about your future.` },
  { id: 'cq.oc.f.2', conditions: { verdict: 'failed' }, text: `I don't need to tell you how this season went. Fix it.` },
  { id: 'cq.oc.f.3', conditions: { verdict: 'failed' }, text: `That was a bad year, and the board is asking me about you. Give me a better answer next spring.` },
]

/** Headline over the owner's letter. Slots: {owner} {season}. */
export const OWNER_LETTER_HEAD_POOL: ContentVariant[] = [
  { id: 'cq.ol.1', text: `A letter from {owner}` },
  { id: 'cq.ol.2', text: `{owner}'s notes on {season}` },
  { id: 'cq.ol.3', text: `The owner grades your {season}` },
  { id: 'cq.ol.4', text: `{owner} on your year` },
]

export const CONSEQUENCE_POOLS: Record<string, ContentVariant[]> = {
  GRUDGE_ASK_POOL, TRUST_HIT_POOL, REVENGE_POST_POOL, TRADE_REGRADE_POOL, COACH_GRADE_POOL, IDENTITY_PRESS_POOL,
  GOT_AWAY_POOL, APPROACH_POOL, EXTENSION_POOL, WALKOUT_POOL, FORMER_PLAYER_POOL, FAN_MOVE_POOL, ROOM_MOVE_POOL, TRADE_HINDSIGHT_LEAD_POOL, OWNER_CLOSE_POOL, OWNER_LETTER_HEAD_POOL,
}
