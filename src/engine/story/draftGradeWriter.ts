/**
 * The words on the draft grades: the league report card, the piece on the GM's
 * own class, the re-grades, and the front-office review that names the scouts.
 *
 * Speakers: the columnist owns the card and the re-grades and writes in the
 * first person, so he can be wrong in his own voice. The club's beat writer
 * covers the GM's class. The assistant GM writes the review, the only one of
 * the four who has seen the scouts' file.
 *
 * Every number printed is public: pick slots, board ranks, games, points, wins.
 * Hidden ratings only ever reach the page as role words.
 *
 * One-time beats, so selection runs through the Content Engine's no-repeat
 * ledger on an Rng of its own: nothing here can touch a sim outcome.
 */
import { Rng } from '@engine/shared/rng'
import { markUsed, renderTemplate, selectVariant, tidyProse, type ContentCtx, type ContentUse, type ContentVariant } from './contentEngine'
import { plural, possessive, prosaicList, stableSeed, withArticle } from './prose'
import {
  gradeBand, letterIndex, draftPosGroup, pickHit, pickMissed, pickSurplus,
  type ArguedKind, type ClassRegrade, type ClubDraftGrade, type DraftBoardKind, type DraftClassRecord, type DraftLetter,
  type DraftPosGroup, type DraftStorylines, type GradedPick, type PickOutcome,
} from '@engine/career/draftGrades'

/* ═══════════════════════════════ mechanics ═══════════════════════════════ */

export interface DraftDesk {
  /** The ledger's season, and the day the pieces run. */
  seasonYear: number
  day: number
  ledger: ContentUse[]
  key: string
}

interface Picker {
  (pool: ContentVariant[], ctx: ContentCtx, fill: Record<string, string | number>): string
}

function picker(desk: DraftDesk): Picker {
  const rng = new Rng(stableSeed(desk.key))
  return (pool, ctx, fill) => {
    const v = selectVariant({ pool, ctx, rng, ledger: desk.ledger, year: desk.seasonYear })
    if (!v) return ''
    markUsed(desk.ledger, v.id, desk.seasonYear, desk.day)
    const slots: Record<string, string> = {}
    for (const [k, val] of Object.entries(fill)) slots[k] = String(val)
    return renderTemplate(v.text, slots)
  }
}

function ordinal(n: number): string {
  const r100 = n % 100
  if (r100 >= 11 && r100 <= 13) return `${n}th`
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
}

const ORDINAL_WORDS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth']
const place = (n: number): string => ORDINAL_WORDS[n] ?? ordinal(n)

const cap = (s: string): string => (s.length > 0 ? s[0]!.toUpperCase() + s.slice(1) : s)

/** "an A-", "a B+", "an F". */
function withLetter(l: DraftLetter): string {
  return l === 'INC' ? 'an incomplete' : withArticle(l)
}

function posWord(pos: string): string {
  const g = draftPosGroup(pos)
  return g === 'G' ? 'goalie' : g === 'D' ? 'defenceman' : g === 'C' ? 'centre' : 'winger'
}

const THIN_AT: Record<DraftPosGroup, string> = {
  C: 'down the middle', W: 'on the wing', D: 'on the blue line', G: 'in goal',
}

const boardWord = (k: DraftBoardKind): string => (k === 'analyst' ? 'the board' : 'my list')

/** The board's opinion of a man, as a clause: "the board had him 40th". */
function boardClause(p: GradedPick, k: DraftBoardKind): string {
  return p.rank === null ? `he wasn't on ${boardWord(k)}` : `${boardWord(k)} had him ${ordinal(p.rank)}`
}

const YEARS_WORD: Record<number, string> = { 3: 'three', 5: 'five' }
const yearsWord = (n: number): string => YEARS_WORD[n] ?? String(n)

/** A man's league line: "212 games, 143 points". */
function statLine(pos: string, o: PickOutcome): string {
  return `${plural(o.gp, 'game')}, ${pos === 'G' ? plural(o.wins, 'win') : plural(o.pts, 'point')}`
}

/** What became of him, as a clause that follows "and" or a name. */
function fateClause(pos: string, o: PickOutcome | undefined): string {
  if (!o) return 'is out of hockey'
  if (o.gp > 0) return `has ${statLine(pos, o)}`
  switch (o.status) {
    case 'league': return 'has yet to play a game'
    case 'farm': return 'is still in the minors'
    case 'amateur': return 'has yet to play a game in the league'
    case 'unsigned': return 'is still unsigned'
    case 'lapsed': return 'never signed'
    case 'retired': return 'retired without playing a game'
    case 'gone': return 'is out of hockey'
  }
}

const ROLE_WORDS: Record<string, string> = {
  'Franchise F': 'a franchise forward', 'First-line F': 'a first-line forward', 'Top-six F': 'a top-six forward',
  'Middle-six F': 'a middle-six forward', 'Bottom-six F': 'a bottom-six forward', 'AHL F': 'a minor-league forward', 'Farm F': 'a minor-league forward',
  '#1 D': 'a No. 1 defenceman', 'Top-pair D': 'a top-pair defenceman', '2nd-pair D': 'a second-pair defenceman',
  '3rd-pair D': 'a third-pair defenceman', 'Depth D': 'a depth defenceman', 'AHL D': 'a minor-league defenceman', 'Farm D': 'a minor-league defenceman',
  'Franchise G': 'a franchise goalie', Starter: 'a starting goalie', '1B / Tandem': 'a tandem goalie',
  Backup: 'a backup goalie', 'AHL G': 'a minor-league goalie', 'Farm G': 'a minor-league goalie',
}

const roleWord = (role: string): string => ROLE_WORDS[role] ?? role

/* ═══════════════════════════════ pools: the card ═══════════════════════════════ */

const CARD_HEAD: ContentVariant[] = [
  { id: 'dg.h.a', text: `{year} draft report card: {bestNick} on top, {worstNick} at the bottom` },
  { id: 'dg.h.b', text: `Grading all {clubs} clubs on the {year} draft` },
  { id: 'dg.h.c', text: `{year} draft grades: {aBest} for the {bestNick}, {aWorst} for the {worstNick}` },
  { id: 'dg.h.d', text: `The {year} draft report card is in` },
  { id: 'dg.h.e', text: `Who won the {year} draft? The {bestNick}, on my card` },
]

const CARD_OPEN: ContentVariant[] = [
  { id: 'dg.o.a', conditions: { proxy: false }, text: `All {clubs} clubs, graded the morning after. The measure is where each man went against the consensus board, what the club needed, and how many picks it had to spend.` },
  { id: 'dg.o.b', conditions: { proxy: false }, text: `Here's my card on the {year} draft. I'm marking picks against the consensus board, the holes on each roster and the number of swings each club got.` },
  { id: 'dg.o.c', conditions: { proxy: false }, text: `Every club gets a letter this morning. They rest on what I can see from here: where a man went against the consensus board, what the roster lacked, and how many picks the club held.` },
  { id: 'dg.o.d', conditions: { proxy: true }, text: `All {clubs} clubs, graded the morning after. Nobody published a consensus board on this class, so the yardstick is my own list, built from the public scouting reports. If it's off, that's on me.` },
  { id: 'dg.o.e', conditions: { proxy: true }, text: `Here's my card on the {year} draft. There was no consensus board to lean on this year, so I built my own list from the public reports and marked every club against it.` },
  { id: 'dg.o.f', conditions: { proxy: true }, text: `Every club gets a letter this morning. No service ranked this class, which leaves my own list from the public reports as the measure. Argue with it all you like.` },
]

const CARD_CAVEAT: ContentVariant[] = [
  { id: 'dg.c.a', text: `These are teenagers and this is one man's read. I'll be back in three years and again in five to see what I missed.` },
  { id: 'dg.c.b', text: `None of them has played a shift in the league yet. I'll come back to this card in three years, and again in five, and print the corrections.` },
  { id: 'dg.c.c', text: `Grade a draft in June and you'll be wrong by October of some other year. I'll check my work after three seasons and after five.` },
  { id: 'dg.c.d', text: `I've been wrong on these before and I'll be wrong on some of this. The re-grades come in three years and in five.` },
]

const CARD_FIRST: ContentVariant[] = [
  { id: 'dg.f.a', conditions: { chalk: true }, text: `{Club} made {name} the first pick, and nobody can quarrel with that. He was first on {board} too.` },
  { id: 'dg.f.b', conditions: { chalk: true }, text: `{name} went first overall to {club}, the man {board} had at No. 1.` },
  { id: 'dg.f.c', conditions: { chalk: true }, text: `No surprise at the top. {Club} took {name}, first on {board} and first on the podium.` },
  { id: 'dg.f.d', conditions: { chalk: false }, text: `{Club} opened it with {name} at first overall, and {boardClause}.` },
  { id: 'dg.f.e', conditions: { chalk: false }, text: `The first name called was {name}, by {club}, and {boardClause}. That set the tone for the room.` },
  { id: 'dg.f.f', conditions: { chalk: false }, text: `{Club} had the first pick and went with {name}. For the record, {boardClause}.` },
]

const CARD_ENDS: ContentVariant[] = [
  { id: 'dg.e.a', text: `Top of my card: {best}, {aBest}. Bottom: {worst}, {aWorst}.` },
  { id: 'dg.e.b', text: `{Best} had the best day at {aBest}. {Worst} had the worst, and {aWorst} is what they earned.` },
  { id: 'dg.e.c', text: `The range runs from {aBest} for {best} down to {aWorst} for {worst}.` },
  { id: 'dg.e.d', text: `Nobody did better than {best}, who get {aBest}. Nobody did worse than {worst}, who get {aWorst}.` },
]

const CARD_STEAL: ContentVariant[] = [
  { id: 'dg.s.a', text: `Steal of the draft: {name} to {club} at {pick}. {Board} had the {pos} {rank}.` },
  { id: 'dg.s.b', text: `The best value on the floor was {name}, {rank} on {board} and still there for {club} at {pick}.` },
  { id: 'dg.s.c', text: `If I were {club}, I'd be smiling about {name}. {Board} had him {rank} and he lasted to {pick}.` },
  { id: 'dg.s.d', text: `{name} fell {gap} spots to {club} at {pick}, and that's my steal of the draft.` },
]

const CARD_REACH: ContentVariant[] = [
  { id: 'dg.r.a', conditions: { offBoard: false }, text: `Reach of the draft: {club} on {name} at {pick}. {Board} had the {pos} {rank}.` },
  { id: 'dg.r.b', conditions: { offBoard: false }, text: `The pick I can't square is {name} to {club} at {pick}, {gap} spots ahead of {board}.` },
  { id: 'dg.r.c', conditions: { offBoard: false }, text: `{Club} took {name} at {pick}. {Board} had him {rank}. That's the biggest reach of the weekend.` },
  { id: 'dg.r.d', conditions: { offBoard: true }, text: `Reach of the draft: {club} on {name} at {pick}. He wasn't on {board} at all.` },
  { id: 'dg.r.e', conditions: { offBoard: true }, text: `The pick I can't square is {name} to {club} at {pick}. I went looking for him on {board} and came up empty.` },
  { id: 'dg.r.f', conditions: { offBoard: true }, text: `{Club} took {name} at {pick}, and he wasn't on {board}. Either they saw something or they're about to hear about it.` },
]

const CARD_ARGUE: ContentVariant[] = [
  { id: 'dg.a.g1', conditions: { argued: 'goalie' }, text: `The one we'll be arguing about is {name}. {Club} took a goalie at {pick}, and that's early to bet on a teenager in the crease.` },
  { id: 'dg.a.g2', conditions: { argued: 'goalie' }, text: `Save your arguments for {name}. A goalie at {pick} takes nerve, and {club} will wear it either way.` },
  { id: 'dg.a.g3', conditions: { argued: 'goalie' }, text: `{Club} spent {pick} on a goalie, {name}. Half the room will call that smart and half will call it a waste.` },
  { id: 'dg.a.p1', conditions: { argued: 'gap' }, text: `The one we'll be arguing about is {name}, {pick} to {club}, when {boardClause}.` },
  { id: 'dg.a.p2', conditions: { argued: 'gap' }, text: `Save your arguments for {name}. {Club} took him {pick} and {boardClause}. Somebody is going to look very smart or very wrong.` },
  { id: 'dg.a.p3', conditions: { argued: 'gap' }, text: `{name} at {pick} will split the room. {Club} clearly saw more than the rest of us, since {boardClause}.` },
  { id: 'dg.a.f1', conditions: { argued: 'fall' }, text: `The one we'll be arguing about is why {name} lasted to {pick}. {Board} had him {rank}, and {passed} clubs passed before {club} stepped up.` },
  { id: 'dg.a.f2', conditions: { argued: 'fall' }, text: `{name} was {rank} on {board} and his name wasn't called until {pick}. That's {passed} picks somebody will have to explain.` },
  { id: 'dg.a.f3', conditions: { argued: 'fall' }, text: `Keep an eye on {name}. He went {pick} to {club}, well behind his {rank} on {board}, and we'll be asking who passed on him and why.` },
]

const CARD_NOPICKS: ContentVariant[] = [
  { id: 'dg.n.a', text: `No picks, no grade.` },
  { id: 'dg.n.b', text: `They didn't make a selection, so there's nothing to mark.` },
  { id: 'dg.n.c', text: `They sat this one out. I don't grade an empty table.` },
  { id: 'dg.n.d', text: `Not one name called. That's an incomplete, and an honest one.` },
]

const LEAD: ContentVariant[] = [
  { id: 'dg.l.s1', conditions: { shape: 'steal' }, text: `{sName} at {sPick} is the pick here. {Board} had him {sRank} and he had no business being there.` },
  { id: 'dg.l.s2', conditions: { shape: 'steal' }, text: `They took {sName} at {sPick}, {sGap} spots after {board} said he'd be gone.` },
  { id: 'dg.l.s3', conditions: { shape: 'steal' }, text: `{sRank} on {board}, {sPick} on draft day. {sName} is the reason for the grade.` },
  { id: 'dg.l.s4', conditions: { shape: 'steal' }, text: `{sName} sliding to {sPick} is a gift. {Board} had the {sPos} {sRank}.` },
  { id: 'dg.l.s5', conditions: { shape: 'steal' }, text: `Everybody ahead of them passed on {sName}, which suits them fine. He went {sPick} against {sRank} on {board}.` },
  { id: 'dg.l.s6', conditions: { shape: 'steal' }, text: `The value is {sName}: {sRank} on {board}, still there at {sPick}.` },
  { id: 'dg.l.s7', conditions: { shape: 'steal' }, text: `I like {sName} at {sPick} a lot. That's {sGap} spots better than {board} said they'd do.` },
  { id: 'dg.l.s8', conditions: { shape: 'steal' }, text: `{sPick} for a {sPos} {board} had {sRank}? I'll take that every year. {sName} is the find.` },
  { id: 'dg.l.s9', conditions: { shape: 'steal' }, text: `Patience paid. {sName} waited until {sPick}, and {board} had him gone by {sRank}.` },
  { id: 'dg.l.s10', conditions: { shape: 'steal' }, text: `Whoever was on the phone for {sName} at {sPick} earned his dinner. {Board} had the {sPos} {sRank}.` },
  { id: 'dg.l.s11', conditions: { shape: 'steal' }, text: `Circle {sName}. A {sPos} {board} rated {sRank} shouldn't be there at {sPick}, and he was.` },
  { id: 'dg.l.s12', conditions: { shape: 'steal' }, text: `{sGap} spots of free value on {sName} at {sPick}. That's where this grade comes from.` },

  { id: 'dg.l.r1', conditions: { shape: 'reach' }, text: `{rName} at {rPick} is a reach. {Board} had him {rRank}.` },
  { id: 'dg.l.r2', conditions: { shape: 'reach' }, text: `They went {rGap} spots ahead of {board} on {rName}, and I'd like to hear why.` },
  { id: 'dg.l.r3', conditions: { shape: 'reach' }, text: `{rName} at {rPick} will need explaining. {Board} had the {rPos} {rRank}.` },
  { id: 'dg.l.r4', conditions: { shape: 'reach' }, text: `{Board} had {rName} {rRank}. They took him {rPick}. That's a long jump for a {rPos}.` },
  { id: 'dg.l.r5', conditions: { shape: 'reach' }, text: `Spending No. {rPick} on a man {board} had {rRank} is a big bet on their own scouts. {rName} had better be right.` },
  { id: 'dg.l.r6', conditions: { shape: 'reach' }, text: `I can't get past {rName} at {rPick}, not with {board} on him at {rRank}.` },
  { id: 'dg.l.r7', conditions: { shape: 'reach' }, text: `{rRank} on {board} and {rPick} on the podium. Somebody in that room fell hard for {rName}.` },
  { id: 'dg.l.r8', conditions: { shape: 'reach' }, text: `{rName} could have waited. {Board} had him {rRank}, and they called his name at {rPick}.` },
  { id: 'dg.l.r9', conditions: { shape: 'reach' }, text: `There were better names left at {rPick} than {rName}, if {board} is any guide. It had him {rRank}.` },
  { id: 'dg.l.r10', conditions: { shape: 'reach' }, text: `{rGap} spots early on {rName}. They'd better have seen something the rest of us missed.` },
  { id: 'dg.l.r11', conditions: { shape: 'reach' }, text: `Taking {rName} at {rPick} was a head-scratcher. The {rPos} sat {rRank} on {board}.` },
  { id: 'dg.l.r12', conditions: { shape: 'reach' }, text: `I'd have traded down before taking {rName} at {rPick}. {Board} had him {rRank}.` },

  { id: 'dg.l.o1', conditions: { shape: 'offBoard' }, text: `{rName} at {rPick} came from nowhere. He wasn't on {board}.` },
  { id: 'dg.l.o2', conditions: { shape: 'offBoard' }, text: `I had to look up {rName}. They took him {rPick} and {board} didn't list him.` },
  { id: 'dg.l.o3', conditions: { shape: 'offBoard' }, text: `{rName} wasn't on {board}, and they took him {rPick}. Either they know something or they don't.` },
  { id: 'dg.l.o4', conditions: { shape: 'offBoard' }, text: `The name that stands out is {rName} at {rPick}, because {board} never had him.` },
  { id: 'dg.l.o5', conditions: { shape: 'offBoard' }, text: `A {rPos} off {board} at {rPick}. {rName} is their guy and nobody else's.` },
  { id: 'dg.l.o6', conditions: { shape: 'offBoard' }, text: `Good luck finding {rName} on {board}. They took him {rPick} all the same.` },
  { id: 'dg.l.o7', conditions: { shape: 'offBoard' }, text: `{rPick} on a name {board} left out. {rName} will have to answer a lot of questions for them.` },

  { id: 'dg.l.t1', conditions: { shape: 'top' }, text: `{fName} at {fPick} was the obvious call and they made it.` },
  { id: 'dg.l.t2', conditions: { shape: 'top' }, text: `Picking {fPick} makes the day easy. {fName} was the man and they took him.` },
  { id: 'dg.l.t3', conditions: { shape: 'top' }, text: `{fName} was there at {fPick} and they didn't overthink it.` },
  { id: 'dg.l.t4', conditions: { shape: 'top' }, text: `No drama at {fPick}. {fName} is the {fPos} everybody had in that range.` },
  { id: 'dg.l.t5', conditions: { shape: 'top' }, text: `{fPick} bought them {fName}, and {board} says they spent it well.` },

  { id: 'dg.l.n1', conditions: { shape: 'need' }, text: `They came in thin {thin} and answered it with {nName} at {nPick}.` },
  { id: 'dg.l.n2', conditions: { shape: 'need' }, text: `{nName} at {nPick} fills the hole {thin}, and that's the job.` },
  { id: 'dg.l.n3', conditions: { shape: 'need' }, text: `The roster is short {thin}. {nName} at {nPick} says they know it.` },
  { id: 'dg.l.n4', conditions: { shape: 'need' }, text: `They drafted for the need, taking {nName} at {nPick} with the depth {thin} running out.` },
  { id: 'dg.l.n5', conditions: { shape: 'need' }, text: `Nobody had to tell them about the shortage {thin}. {nName} went at {nPick}.` },

  { id: 'dg.l.f1', conditions: { shape: 'few' }, text: `Only {nWord} to work with, and {fName} at {fPick} carries the class.` },
  { id: 'dg.l.f2', conditions: { shape: 'few' }, text: `A short day. {nWordCap} all weekend, led by {fName} at {fPick}.` },
  { id: 'dg.l.f3', conditions: { shape: 'few' }, text: `They'd spent most of their draft before it opened. {fName} at {fPick} is the bulk of what's left.` },
  { id: 'dg.l.f4', conditions: { shape: 'few' }, text: `Hard to do much with {nWord}. {fName} at {fPick} is the name to know.` },

  { id: 'dg.l.v1', conditions: { shape: 'volume' }, text: `{n} picks is a lot of chances. {fName} at {fPick} leads them.` },
  { id: 'dg.l.v2', conditions: { shape: 'volume' }, text: `They bought plenty of tickets, {n} in all, with {fName} at {fPick} first in line.` },
  { id: 'dg.l.v3', conditions: { shape: 'volume' }, text: `Few clubs called more names. {n} picks, starting with {fName} at {fPick}.` },
  { id: 'dg.l.v4', conditions: { shape: 'volume' }, text: `Quantity is the plan: {n} picks, {fName} at {fPick} the first of them.` },

  { id: 'dg.l.c1', conditions: { shape: 'chalk' }, text: `{fName} at {fPick} landed about where {board} said he would.` },
  { id: 'dg.l.c2', conditions: { shape: 'chalk' }, text: `They took {fName} at {fPick}, right in the range {board} gave him.` },
  { id: 'dg.l.c3', conditions: { shape: 'chalk' }, text: `A straight read of the board: {fName} at {fPick}, and nobody blinked.` },
  { id: 'dg.l.c4', conditions: { shape: 'chalk' }, text: `{fName} at {fPick} is a safe pick, and he fit the slot.` },
  { id: 'dg.l.c5', conditions: { shape: 'chalk' }, text: `Their first call was {fName} at {fPick}. Hard to find fault with the slot.` },
  { id: 'dg.l.c6', conditions: { shape: 'chalk' }, text: `They stayed on script with {fName} at {fPick}.` },

  { id: 'dg.l.p1', conditions: { shape: 'plain' }, text: `Their first call was {fName} at {fPick}, and {fBoard}.` },
  { id: 'dg.l.p2', conditions: { shape: 'plain' }, text: `It starts with {fName} at {fPick}. For what it's worth, {fBoard}.` },
  { id: 'dg.l.p3', conditions: { shape: 'plain' }, text: `{fName} went to them at {fPick}, and {fBoard}.` },
  { id: 'dg.l.p4', conditions: { shape: 'plain' }, text: `They opened with {fName} at {fPick}, a {fPos}, and {fBoard}.` },
  { id: 'dg.l.p5', conditions: { shape: 'plain' }, text: `{fName} at {fPick} heads the class, and {fBoard}.` },
]

const REACH_TAIL: ContentVariant[] = [
  { id: 'dg.t.a', conditions: { offBoard: false }, text: `Then they gave some back with {rName} at {rPick}, {rGap} spots early.` },
  { id: 'dg.t.b', conditions: { offBoard: false }, text: `{rName} at {rPick} is the one I'd take back, with {board} on him at {rRank}.` },
  { id: 'dg.t.c', conditions: { offBoard: false }, text: `The other side of the ledger is {rName}, gone at {rPick} when {board} had him {rRank}.` },
  { id: 'dg.t.d', conditions: { offBoard: false }, text: `{rName} at {rPick} was early, though, {rGap} spots ahead of {board}.` },
  { id: 'dg.t.e', conditions: { offBoard: true }, text: `Then they gave some back with {rName} at {rPick}, who wasn't on {board}.` },
  { id: 'dg.t.f', conditions: { offBoard: true }, text: `{rName} at {rPick} is the one I can't explain. {Board} never listed him.` },
  { id: 'dg.t.g', conditions: { offBoard: true }, text: `The other side of the ledger is {rName}, gone at {rPick} without a line on {board}.` },
]

const CLOSER: ContentVariant[] = [
  { id: 'dg.x.eh1', conditions: { band: 'high', earlier: true }, text: `And that's on top of {second} at {secondPick}.` },
  { id: 'dg.x.eh2', conditions: { band: 'high', earlier: true }, text: `They'd already added {second} at {secondPick}, so it's a good haul.` },
  { id: 'dg.x.eh3', conditions: { band: 'high', earlier: true }, text: `Throw in {second} at {secondPick} and it's a deep first day.` },
  { id: 'dg.x.em1', conditions: { band: 'mid', earlier: true }, text: `They'd opened with {second} at {secondPick}.` },
  { id: 'dg.x.em2', conditions: { band: 'mid', earlier: true }, text: `{second} at {secondPick} came first and doesn't move the needle either way.` },
  { id: 'dg.x.em3', conditions: { band: 'mid', earlier: true }, text: `The bigger investment was {second} at {secondPick}, and that one is fine.` },
  { id: 'dg.x.el1', conditions: { band: 'low', earlier: true }, text: `They'd opened with {second} at {secondPick}, which doesn't change much.` },
  { id: 'dg.x.el2', conditions: { band: 'low', earlier: true }, text: `{second} at {secondPick} came first and isn't enough to lift it.` },
  { id: 'dg.x.el3', conditions: { band: 'low', earlier: true }, text: `Even {second} at {secondPick} can't carry this one.` },
  { id: 'dg.x.h1', conditions: { band: 'high', earlier: false }, text: `{second} at {secondPick} is a good add on top of that.` },
  { id: 'dg.x.h2', conditions: { band: 'high', earlier: false }, text: `They kept working later, too, with {second} at {secondPick}.` },
  { id: 'dg.x.h3', conditions: { band: 'high', earlier: false }, text: `{second} at {secondPick} is the kind of depth pick that makes a class.` },
  { id: 'dg.x.h4', conditions: { band: 'high', earlier: false }, text: `Add {second} at {secondPick} and that's one of the better days in the league.` },
  { id: 'dg.x.h5', conditions: { band: 'high', earlier: false }, text: `Don't sleep on {second} at {secondPick} either.` },
  { id: 'dg.x.h6', conditions: { band: 'high', earlier: false }, text: `{second} at {secondPick} rounds out a good weekend.` },
  { id: 'dg.x.m1', conditions: { band: 'mid', earlier: false }, text: `{second} at {secondPick} is fine, and nothing there moves the grade.` },
  { id: 'dg.x.m2', conditions: { band: 'mid', earlier: false }, text: `The rest is {second} at {secondPick} and a lot of waiting.` },
  { id: 'dg.x.m3', conditions: { band: 'mid', earlier: false }, text: `{second} at {secondPick} is a dart I can live with.` },
  { id: 'dg.x.m4', conditions: { band: 'mid', earlier: false }, text: `After that it's {second} at {secondPick} and the long odds of the later rounds.` },
  { id: 'dg.x.m5', conditions: { band: 'mid', earlier: false }, text: `I'd watch {second} at {secondPick}. The rest will have to prove it.` },
  { id: 'dg.x.m6', conditions: { band: 'mid', earlier: false }, text: `{second} at {secondPick} is the next name down, a reasonable swing.` },
  { id: 'dg.x.l1', conditions: { band: 'low', earlier: false }, text: `{second} at {secondPick} doesn't rescue it.` },
  { id: 'dg.x.l2', conditions: { band: 'low', earlier: false }, text: `There isn't much behind that. {second} at {secondPick} is the next best thing.` },
  { id: 'dg.x.l3', conditions: { band: 'low', earlier: false }, text: `{second} at {secondPick} is the best I can say for the rest.` },
  { id: 'dg.x.l4', conditions: { band: 'low', earlier: false }, text: `A weak day. {second} at {secondPick} was the other name worth writing down.` },
  { id: 'dg.x.l5', conditions: { band: 'low', earlier: false }, text: `I went looking for a bright spot and found {second} at {secondPick}. It'll have to do.` },
  { id: 'dg.x.l6', conditions: { band: 'low', earlier: false }, text: `They'll point to {second} at {secondPick}. I wouldn't lean on it.` },
]

/* ═══════════════════════════════ pools: the GM's class ═══════════════════════════════ */

const OWN_HEAD: ContentVariant[] = [
  { id: 'dg.oh.a', conditions: { graded: true }, text: `{nick} draft grade: {letter}` },
  { id: 'dg.oh.b', conditions: { graded: true }, text: `Grading the {nick} draft: {letter}` },
  { id: 'dg.oh.c', conditions: { graded: true }, text: `{nick} get {aLetter} for their {year} draft` },
  { id: 'dg.oh.d', conditions: { graded: true }, text: `The {nick} draft, marked: {letter}` },
  { id: 'dg.oh.e', conditions: { graded: true }, text: `{hero} and the {nick} draft: {aLetter} on the league card` },
  { id: 'dg.oh.f', conditions: { graded: false }, text: `No picks, no grade for the {nick}` },
  { id: 'dg.oh.g', conditions: { graded: false }, text: `The {nick} sit out the {year} draft` },
  { id: 'dg.oh.h', conditions: { graded: false }, text: `{nick} draft grade: incomplete` },
]

const OWN_LEDE: ContentVariant[] = [
  { id: 'dg.ol.h1', conditions: { band: 'high' }, text: `The {nick} had a good draft and the league card agrees. {writer} gave them {aLetter}, {place} of {clubs}.` },
  { id: 'dg.ol.h2', conditions: { band: 'high' }, text: `{letter} for the {nick}. {writer} has them {place} of {clubs} on his card, and that's a fair read of the weekend.` },
  { id: 'dg.ol.h3', conditions: { band: 'high' }, text: `Good reviews for the {nick} this morning. {writer} marked their draft {aLetter}, {place} of {clubs}.` },
  { id: 'dg.ol.h4', conditions: { band: 'high' }, text: `The league card is out, and the {nick} are near the top of it: {aLetter}, {place} of {clubs}.` },
  { id: 'dg.ol.m1', conditions: { band: 'mid' }, text: `{letter} for the {nick}, {place} of {clubs} on {possWriter} league card. Middle of the pack, and most of the argument is below.` },
  { id: 'dg.ol.m2', conditions: { band: 'mid' }, text: `{writer} gave the {nick} {aLetter}, {place} of {clubs}. Nobody in the building will frame it and nobody will lose sleep.` },
  { id: 'dg.ol.m3', conditions: { band: 'mid' }, text: `The {nick} came away with {aLetter} from {writer}, which put them {place} of {clubs}.` },
  { id: 'dg.ol.m4', conditions: { band: 'mid' }, text: `The league card has the {nick} {place} of {clubs} with {aLetter}. Not a bad day and not a great one.` },
  { id: 'dg.ol.l1', conditions: { band: 'low' }, text: `{writer} gave the {nick} {aLetter} on his league card, {place} of {clubs}. The front office won't be framing that one.` },
  { id: 'dg.ol.l2', conditions: { band: 'low' }, text: `{letter} for the {nick}. {writer} put them {place} of {clubs}, and the fans will want to know why.` },
  { id: 'dg.ol.l3', conditions: { band: 'low' }, text: `It was not a good morning for the {nick}. {writer} marked their draft {aLetter}, {place} of {clubs}.` },
  { id: 'dg.ol.l4', conditions: { band: 'low' }, text: `The league card is out and the {nick} sit low on it with {aLetter}, {place} of {clubs}.` },
]

const OWN_STEAL: ContentVariant[] = [
  { id: 'dg.os.a', text: `The pick they'll like best is {name} at {pick}. {boardCap}, so the {pos} came {gap} spots later than the public book said he should.` },
  { id: 'dg.os.b', text: `{name} at {pick} is what the grade leans on. {boardCap}.` },
  { id: 'dg.os.c', text: `The value came at {pick}. {name} was still on the table, and {boardClause}.` },
  { id: 'dg.os.d', text: `Start with {name}. {boardCap} and he was there at {pick}.` },
]

const OWN_REACH: ContentVariant[] = [
  { id: 'dg.or.a', text: `The pick that will get argued about on the radio is {name} at {pick}, because {boardClause}.` },
  { id: 'dg.or.b', text: `{name} at {pick} is the one that will be argued over. {boardCap}. If he plays, the club looks smart. If he doesn't, this is the pick people remember.` },
  { id: 'dg.or.c', text: `The room took {name} at {pick}, and {boardClause}. Expect that one to come up all summer.` },
  { id: 'dg.or.d', text: `Fans will ask about {name} at {pick}. {boardCap}, and the club went anyway.` },
]

const OWN_QUIET: ContentVariant[] = [
  { id: 'dg.oq.a', text: `There won't be much of an argument. {first} at {pick} and the rest went about where the book had them.` },
  { id: 'dg.oq.b', text: `No big swings either way. {first} at {pick} sets the tone: a straight read, nothing to shout about on the radio.` },
  { id: 'dg.oq.c', text: `Nobody will be calling in about this one. The class started with {first} at {pick} and held to the book from there.` },
  { id: 'dg.oq.d', text: `The {nick} stayed close to the public book all day, starting with {first} at {pick}.` },
]

const OWN_NEED: ContentVariant[] = [
  { id: 'dg.on.a', conditions: { met: true }, text: `The roster was thin {thin} and {name} at {pick} goes straight at that, even if he's years away.` },
  { id: 'dg.on.b', conditions: { met: true }, text: `They were short {thin} going in, and {name} at {pick} is a start on it.` },
  { id: 'dg.on.c', conditions: { met: true }, text: `{name} also answers the shortage {thin}, though not any time soon.` },
  { id: 'dg.on.d', conditions: { met: false }, text: `The roster is thin {thin} and the draft didn't go there early, so that job falls to the phone.` },
  { id: 'dg.on.e', conditions: { met: false }, text: `What the draft did not do is help {thin}, where the depth chart is short.` },
  { id: 'dg.on.f', conditions: { met: false }, text: `Anyone looking for help {thin} will have to wait. The early picks went elsewhere.` },
]

const OWN_UNSIGNED: ContentVariant[] = [
  { id: 'dg.ou.a', conditions: { many: false }, text: `{names} still needs a deal.{clock}` },
  { id: 'dg.ou.b', conditions: { many: false }, text: `Nothing is signed yet. {names} is waiting on an offer.{clock}` },
  { id: 'dg.ou.c', conditions: { many: false }, text: `One piece of business left: {names} has no contract.{clock}` },
  { id: 'dg.ou.d', conditions: { many: true }, text: `{names} still need deals.{clock}` },
  { id: 'dg.ou.e', conditions: { many: true }, text: `Nothing is signed yet. {names} are all waiting on offers.{clock}` },
  { id: 'dg.ou.f', conditions: { many: true }, text: `The paperwork comes next: {names} have no contracts.{clock}` },
]

const OWN_NOPICKS: ContentVariant[] = [
  { id: 'dg.op.a', text: `The {nick} made no selection at the {year} draft, so the league card lists them as incomplete. Every pick they held went out the door before the first name was called.` },
  { id: 'dg.op.b', text: `There's nothing to grade. The {nick} held no picks when the {year} draft opened and left without a new name in the system.` },
  { id: 'dg.op.c', text: `{writer} left the {nick} blank on his card, and he had no choice. The club didn't call a name at the {year} draft.` },
]

/* ═══════════════════════════════ pools: the re-grade ═══════════════════════════════ */

const RG_HEAD: ContentVariant[] = [
  { id: 'dg.gh.a', conditions: { years: 3 }, text: `The {year} draft, three years on` },
  { id: 'dg.gh.b', conditions: { years: 3 }, text: `Regrading the {year} draft after three seasons` },
  { id: 'dg.gh.c', conditions: { years: 3 }, text: `Three years later: what I got wrong on the {year} draft` },
  { id: 'dg.gh.d', conditions: { years: 5 }, text: `The {year} draft, five years on` },
  { id: 'dg.gh.e', conditions: { years: 5 }, text: `Final marks on the {year} draft` },
  { id: 'dg.gh.f', conditions: { years: 5 }, text: `Five years later: the last word on the {year} draft` },
]

const RG_OPEN: ContentVariant[] = [
  { id: 'dg.go.a', conditions: { years: 3 }, text: `Three years ago I graded the {year} draft the morning after, which is the easy part. Here's what the class has actually done.` },
  { id: 'dg.go.b', conditions: { years: 3 }, text: `I said I'd be back in three years. The {year} class has had time to play, so the letters get a second look.` },
  { id: 'dg.go.c', conditions: { years: 3 }, text: `Time to check my work on the {year} draft. Three seasons is enough to start seeing who was right.` },
  { id: 'dg.go.d', conditions: { years: 5 }, text: `Five years on from the {year} draft, most of the argument is over. These are my final marks.` },
  { id: 'dg.go.e', conditions: { years: 5 }, text: `This is the last time I grade the {year} class. Five seasons is enough to know.` },
  { id: 'dg.go.f', conditions: { years: 5 }, text: `Five years is the real test of a draft, and the {year} class has now sat it.` },
]

const RG_COUNT: ContentVariant[] = [
  { id: 'dg.gc.a', text: `{played} of the {picks} men taken have played in the league, and {regulars} of them have reached 100 games.` },
  { id: 'dg.gc.b', text: `Of {picks} picks, {played} have played at least one game. {regulars} have 100 or more.` },
  { id: 'dg.gc.c', text: `The count so far: {picks} drafted, {played} who have played a league game, {regulars} past 100.` },
]

const RG_NONE: ContentVariant[] = [
  { id: 'dg.gn.a', text: `Nobody from the class has played a league game yet. I'm grading patience here.` },
  { id: 'dg.gn.b', text: `Not one of the {picks} men taken has reached the league. These marks are thin, and I'll say so.` },
  { id: 'dg.gn.c', text: `The league is still waiting on this class. None of the {picks} picks has played a game.` },
]

const RG_BEST: ContentVariant[] = [
  { id: 'dg.gb.a', text: `The best of it is {name}: {stats}, and he's {role} now. {Club} took him at {pick}. {boardCap}.` },
  { id: 'dg.gb.b', text: `If you ran it again today, {name} goes first. He has {stats} and he's {role}. {Club} got him at {pick}.` },
  { id: 'dg.gb.c', text: `{name} is the prize of the class. {Club} called his name at {pick}, and he has {stats} as {role}.` },
  { id: 'dg.gb.d', text: `No one has done more than {name}, {role} with {stats}. He went {pick} to {club}, and {boardClause}.` },
]

const RG_STEAL_HIT: ContentVariant[] = [
  { id: 'dg.gs.a', text: `I called {name} the steal of the draft at {pick}. He {fate}. I'll keep that one.` },
  { id: 'dg.gs.b', text: `{name} was my steal of the draft, and he {fate}. Put that one in the win column.` },
  { id: 'dg.gs.c', text: `Credit where I can take it: {name} at {pick} was my steal, and he {fate}.` },
]

const RG_STEAL_MISS: ContentVariant[] = [
  { id: 'dg.gt.a', conditions: { years: 3 }, text: `I called {name} the steal of the draft at {pick}. He {fate}. So far, the clubs who passed on him look fine.` },
  { id: 'dg.gt.b', conditions: { years: 3 }, text: `My steal of the draft was {name}. He {fate}. That one isn't aging the way I said it would.` },
  { id: 'dg.gt.c', conditions: { years: 3 }, text: `{name} at {pick} was my steal. He {fate}, and I'm not taking a bow.` },
  { id: 'dg.gt.d', conditions: { years: 5 }, text: `I called {name} the steal of the draft at {pick}. He {fate}. The clubs who passed on him knew something I didn't.` },
  { id: 'dg.gt.e', conditions: { years: 5 }, text: `My steal of the draft was {name}. He {fate}. I got that one wrong.` },
  { id: 'dg.gt.f', conditions: { years: 5 }, text: `{name} at {pick} was my steal, and he {fate}. Chalk that up to me.` },
]

const RG_REACH_WRONG: ContentVariant[] = [
  { id: 'dg.gr.a', text: `I called {name} the reach of the draft at {pick}. He {fate}. {Club} saw it and I didn't.` },
  { id: 'dg.gr.b', text: `{name} at {pick} was my reach of the draft. He {fate}. I had that wrong, and {club} had it right.` },
  { id: 'dg.gr.c', text: `I owe {club} one. I said {name} at {pick} was a reach, and he {fate}.` },
]

const RG_REACH_RIGHT: ContentVariant[] = [
  { id: 'dg.gu.a', text: `I called {name} the reach of the draft at {pick}. He {fate}. No joy in being right about that.` },
  { id: 'dg.gu.b', text: `{name} at {pick} was my reach of the draft, and he {fate}. {Club} would like that pick back.` },
  { id: 'dg.gu.c', text: `The reach holds up as a reach. {name} went {pick} and he {fate}.` },
]

const RG_RISER: ContentVariant[] = [
  { id: 'dg.gi.a', text: `I gave {club} {aOld}. They get {aNew} now, and {why} is the reason.` },
  { id: 'dg.gi.b', text: `Biggest miss on my card: {club}. {aOldCap} then, {aNew} today, because of {why}.` },
  { id: 'dg.gi.c', text: `{Club} earned {aOld} from me that morning. Blame me, not them. {whyCap} has moved them up to {aNew}.` },
  { id: 'dg.gi.d', text: `Nobody climbed like {club}. I had them at {aOld}, and {why} has made that look silly. {aNewCap} now.` },
]

const RG_FALLER: ContentVariant[] = [
  { id: 'dg.gf.a', text: `Going the other way, {club} drop from {aOld} to {aNew}. {why}` },
  { id: 'dg.gf.b', text: `I was too kind to {club}. {aOldCap} then, {aNew} now. {why}` },
  { id: 'dg.gf.c', text: `{Club} looked good that morning at {aOld}. They've slid to {aNew}. {why}` },
  { id: 'dg.gf.d', text: `The steepest fall on the card is {club}, {aOld} down to {aNew}. {why}` },
]

const RG_PASSED: ContentVariant[] = [
  { id: 'dg.gp.a', text: `The pick that hurts most: {club} took {name} at {pick}, and he {fate}. {later} was still there. He went {laterPick} to {laterClub} and {laterFate}.` },
  { id: 'dg.gp.b', text: `At {pick}, {club} took {name}, who {fate}. {LaterClub} took {later} at {laterPick}, and he {laterFate}.` },
  { id: 'dg.gp.c', text: `Ask {club} about {pick}. They chose {name} over {later}. {name} {fate}. {later} {laterFate}.` },
  { id: 'dg.gp.d', text: `{later} lasted to {laterPick} and {laterFate}. {name} went {pick} to {club} ahead of him and {fate}.` },
]

const RG_SIGNOFF: ContentVariant[] = [
  { id: 'dg.gz.a', conditions: { years: 3 }, text: `I'll be back in two years for the final marks.` },
  { id: 'dg.gz.b', conditions: { years: 3 }, text: `Some of these will move again. Final marks come after five seasons.` },
  { id: 'dg.gz.c', conditions: { years: 3 }, text: `Two more seasons, then I close the book on this class.` },
  { id: 'dg.gz.d', conditions: { years: 5 }, text: `That closes the book on the {year} class.` },
  { id: 'dg.gz.e', conditions: { years: 5 }, text: `That's my last word on {year}. Take it up with the record book.` },
  { id: 'dg.gz.f', conditions: { years: 5 }, text: `The card is final. The arguments never are.` },
]

/* ═══════════════════════════════ pools: the review ═══════════════════════════════ */

const RV_HEAD: ContentVariant[] = [
  { id: 'dg.vh.a', text: `Our {year} draft file, {yearsWord} years on` },
  { id: 'dg.vh.b', text: `The {year} class: what the scouts called and what happened` },
  { id: 'dg.vh.c', text: `Checking the {year} draft file` },
  { id: 'dg.vh.d', text: `{yearsCap} years on: how our {year} picks turned out` },
]

const RV_OPEN: ContentVariant[] = [
  { id: 'dg.vo.a', text: `{writer} gave us {aOld} the morning after the {year} draft. He has us at {aNew} now. Here's the file against what happened.` },
  { id: 'dg.vo.b', text: `The {year} class is {yearsWord} years old. It went from {aOld} in the papers to {aNew} today. I pulled what the scouts wrote at the time.` },
  { id: 'dg.vo.c', text: `{aOldCap} on draft day, {aNew} now, per {writer}. His letter isn't the one that counts, so I went through our own file on the {year} class.` },
]

const RV_CREDIT: ContentVariant[] = [
  { id: 'dg.vc.a', text: `{Who} had {name} pegged as {role} before the draft. He {fate}. That call holds up.` },
  { id: 'dg.vc.b', text: `Credit to {who}: {name} went on our sheet as {role}, and he {fate}.` },
  { id: 'dg.vc.c', text: `{name} was the call from {who}, {role} on our sheet. He {fate}. Good work.` },
  { id: 'dg.vc.d', text: `Mark this one down for {who}: {role} on our sheet for {name}, and he {fate}.` },
]

const RV_MISS: ContentVariant[] = [
  { id: 'dg.vm.a', text: `{Who} had {name} as {role}. He {fate}. That one is on the file.` },
  { id: 'dg.vm.b', text: `We took {name} at {pick} on the read from {who}, {role}. He {fate}. It hasn't come in.` },
  { id: 'dg.vm.c', text: `{name} is the miss. {Who} projected {role}, and he {fate}.` },
  { id: 'dg.vm.d', text: `The file says {role}, and the name beside it is {who}. {name} {fate}.` },
]

const RV_PASSED: ContentVariant[] = [
  { id: 'dg.vp.a', text: `{Who} liked {name} too, {role} on our sheet. We went with {ours} at {ourPick}. {name} went {pick} to {club} and {fate}.` },
  { id: 'dg.vp.b', text: `The one that stings: {who} had {name} as {role}, we took {ours} at {ourPick}, and {club} got him at {pick}. He {fate}.` },
  { id: 'dg.vp.c', text: `{name} was on our sheet as {role}, and {who} wrote the report. We passed at {ourPick} for {ours}. {Club} didn't pass at {pick}, and he {fate}.` },
]

const RV_EARLY: ContentVariant[] = [
  { id: 'dg.ve.a', text: `Too early on {name}. {Who} had him as {role}, and he {fate}.` },
  { id: 'dg.ve.b', text: `{name} is still open. The read from {who} was {role}, and he {fate}.` },
  { id: 'dg.ve.c', text: `I wouldn't close the file on {name} yet. {Who} projected {role}. He {fate}.` },
]

const RV_DODGED: ContentVariant[] = [
  { id: 'dg.vd.a', text: `{Who} had {name} as {role}. We passed, {club} took him at {pick}, and he {fate}. That report didn't hold up.` },
  { id: 'dg.vd.b', text: `The biggest read on our sheet that we didn't act on was {name}, {role} per {who}. {Club} got him at {pick}. He {fate}.` },
  { id: 'dg.vd.c', text: `Good thing we didn't listen on {name}. {Who} wrote him up as {role}, {club} took him at {pick}, and he {fate}.` },
]

const RV_BEAT: ContentVariant[] = [
  { id: 'dg.vb.a', text: `{name} has beaten our read. {Who} had him as {role}, and he {fate}.` },
  { id: 'dg.vb.b', text: `We undersold {name}. The sheet from {who} said {role}. He {fate}.` },
  { id: 'dg.vb.c', text: `{Who} was low on {name} at {role}, and we took him anyway. He {fate}.` },
]

const RV_NONE: ContentVariant[] = [
  { id: 'dg.vn.a', text: `Nothing in the scouts' file on this class stands out, good or bad. Nobody went out on a limb, and nobody has to answer for one.` },
  { id: 'dg.vn.b', text: `The file is quiet. None of our scouts put a big projection on a man from this class, so there's no one to credit or call out.` },
  { id: 'dg.vn.c', text: `No big calls on file for the men we took. Nobody on the staff projected a top-of-the-lineup player here, so there's no one to credit or call out.` },
]

/* ═══════════════════════════════ pools: the Feed ═══════════════════════════════ */

const FEED_CARD: ContentVariant[] = [
  { id: 'dg.fc.a', text: `{writer} has his draft grades up. {Best} on top with {aBest}, {worst} at the bottom with {aWorst}.` },
  { id: 'dg.fc.b', text: `Draft report card is out. {aBestCap} for {best}. {aWorstCap} for {worst}. Let the arguing begin.` },
  { id: 'dg.fc.c', text: `{possWriter} {year} draft card: {best} win the weekend at {aBest}. {Worst} get {aWorst} and a long summer.` },
  { id: 'dg.fc.d', text: `All {clubs} clubs graded on the {year} draft. Top mark {best}, bottom mark {worst}.` },
]

const FEED_REGRADE: ContentVariant[] = [
  { id: 'dg.fr.a', text: `{writer} went back to the {year} draft {yearsWord} years on and regraded all {clubs} clubs. {hook}` },
  { id: 'dg.fr.b', text: `Regrades are in on the {year} draft, {yearsWord} years later. {hook}` },
  { id: 'dg.fr.c', text: `{yearsCap} years after the {year} draft, {writer} checked his own card. {hook}` },
]

/** Every pool, for the tests' banned-word and slot gates. */
export const DRAFT_GRADE_POOLS: Record<string, ContentVariant[]> = {
  RV_DODGED, RV_BEAT, CARD_HEAD, CARD_OPEN, CARD_CAVEAT, CARD_FIRST, CARD_ENDS, CARD_STEAL, CARD_REACH, CARD_ARGUE, CARD_NOPICKS,
  LEAD, REACH_TAIL, CLOSER, OWN_HEAD, OWN_LEDE, OWN_STEAL, OWN_REACH, OWN_QUIET, OWN_NEED, OWN_UNSIGNED, OWN_NOPICKS,
  RG_HEAD, RG_OPEN, RG_COUNT, RG_NONE, RG_BEST, RG_STEAL_HIT, RG_STEAL_MISS, RG_REACH_WRONG, RG_REACH_RIGHT, RG_RISER,
  RG_FALLER, RG_PASSED, RG_SIGNOFF, RV_HEAD, RV_OPEN, RV_CREDIT, RV_MISS, RV_PASSED, RV_EARLY, RV_NONE, FEED_CARD, FEED_REGRADE,
}

/* ═══════════════════════════════ the card ═══════════════════════════════ */

export interface WrittenPiece {
  headline: string
  body: string
}

export interface CardInput extends DraftStorylines {
  year: number
  boardKind: DraftBoardKind
  clubs: ClubDraftGrade[]
}

const theClub = (c: Pick<ClubDraftGrade, 'nick'>): string => `the ${c.nick}`
const TheClub = (c: Pick<ClubDraftGrade, 'nick'>): string => `The ${c.nick}`

function findPick(clubs: ClubDraftGrade[], id: string | null): { pick: GradedPick; club: ClubDraftGrade } | null {
  if (!id) return null
  for (const club of clubs) {
    const pick = club.picks.find((p) => p.playerId === id)
    if (pick) return { pick, club }
  }
  return null
}

/** Which angle a club's line takes. The named pick decides, then the shape. */
function clubShape(c: ClubDraftGrade): string {
  const first = c.picks[0]!
  const reach = c.picks.find((p) => p.playerId === c.reachId)
  const band = gradeBand(c.letter)
  if (c.stealId && (band !== 'low' || !reach)) return 'steal'
  // A club near the top of the card doesn't open on its worst pick: the reach
  // goes in the tail instead, after whatever earned the letter.
  if (reach && band !== 'high' && (reach.round <= 3 || band === 'low')) return reach.rank === null ? 'offBoard' : 'reach'
  if (c.picks.length <= 2) return 'few'
  if (first.overall <= 5 && first.rank !== null && Math.abs(first.rank - first.overall) <= 3) return 'top'
  if (c.needId) return 'need'
  if (c.picks.length >= 9) return 'volume'
  if (first.rank !== null && Math.abs(first.rank - first.overall) <= Math.max(6, first.overall * 0.25)) return 'chalk'
  return 'plain'
}

function pickFill(prefix: string, p: GradedPick, k: DraftBoardKind): Record<string, string | number> {
  const gap = p.rank === null ? 0 : Math.abs(p.overall - p.rank)
  return {
    [`${prefix}Name`]: p.name,
    [`${prefix}Pick`]: p.overall,
    [`${prefix}Rank`]: p.rank === null ? '' : ordinal(p.rank),
    [`${prefix}Gap`]: gap,
    [`${prefix}Pos`]: posWord(p.pos),
    [`${prefix}Board`]: boardClause(p, k),
  }
}

function clubLine(pick: Picker, c: ClubDraftGrade, k: DraftBoardKind): string {
  if (c.picks.length === 0) return `${c.name}: incomplete. ${pick(CARD_NOPICKS, {}, {})}`
  const shape = clubShape(c)
  const board = boardWord(k)
  const first = c.picks[0]!
  const steal = c.picks.find((p) => p.playerId === c.stealId)
  const reach = c.picks.find((p) => p.playerId === c.reachId)
  const need = c.picks.find((p) => p.playerId === c.needId)
  const n = c.picks.length
  const fill: Record<string, string | number> = {
    board, Board: cap(board), n,
    nWord: n === 1 ? 'one pick' : 'two picks', nWordCap: n === 1 ? 'One pick' : 'Two picks',
    thin: c.thin ? THIN_AT[c.thin] : '',
    ...pickFill('f', first, k),
    ...(steal ? pickFill('s', steal, k) : {}),
    ...(reach ? pickFill('r', reach, k) : {}),
    ...(need ? pickFill('n', need, k) : {}),
  }
  const parts = [pick(LEAD, { shape }, fill)]
  const named = new Set<string>([first.playerId])
  if (shape === 'steal' && steal) {
    named.delete(first.playerId)
    named.add(steal.playerId)
  }
  // A good pick and a reach on one card: both get said, the reach as the tail.
  if (shape !== 'reach' && shape !== 'offBoard' && reach && reach !== steal && reach !== first && reach.round <= 3) {
    parts.push(pick(REACH_TAIL, { offBoard: reach.rank === null }, fill))
    named.add(reach.playerId)
  }
  if (shape === 'steal') {
    // Said above.
  } else if ((shape === 'reach' || shape === 'offBoard') && reach) {
    named.delete(first.playerId)
    named.add(reach.playerId)
  } else if (shape === 'need' && need) {
    named.delete(first.playerId)
    named.add(need.playerId)
  }
  if (parts.length === 1) {
    const rest = c.picks.filter((p) => !named.has(p.playerId))
    const named0 = c.picks.find((p) => named.has(p.playerId))!
    const earlier = rest.find((p) => p.overall < named0.overall && p.round <= 2)
    const second = earlier ?? [...rest].filter((p) => p.overall > named0.overall).sort((a, b) => pickSurplus(b) - pickSurplus(a) || a.overall - b.overall)[0]
    if (second) parts.push(pick(CLOSER, { band: gradeBand(c.letter), earlier: earlier !== undefined }, { second: second.name, secondPick: second.overall }))
  }
  return `${c.name}: ${c.letter}. ${parts.join(' ')}`
}

export function writeReportCard(input: CardInput, desk: DraftDesk): WrittenPiece {
  const pick = picker(desk)
  const k = input.boardKind
  const board = boardWord(k)
  const graded = input.clubs.filter((c) => c.letter !== 'INC')
  const best = graded[0]
  const worst = graded[graded.length - 1]
  const base = {
    year: input.year, clubs: input.clubs.length, board, Board: cap(board),
    best: best ? theClub(best) : '', worst: worst ? theClub(worst) : '', Best: best ? TheClub(best) : '', Worst: worst ? TheClub(worst) : '',
    bestNick: best?.nick ?? '', worstNick: worst?.nick ?? '',
    aBest: best ? withLetter(best.letter) : '', aWorst: worst ? withLetter(worst.letter) : '',
  }
  const headline = pick(CARD_HEAD, {}, base)
  const paragraphs: string[] = [`${pick(CARD_OPEN, { proxy: k === 'proxy' }, base)} ${pick(CARD_CAVEAT, {}, base)}`]

  const allPicks = input.clubs.flatMap((c) => c.picks.map((p) => ({ p, c })))
  const top = allPicks.find((x) => x.p.overall === 1)
  const headlines: string[] = []
  if (top) {
    headlines.push(pick(CARD_FIRST, { chalk: top.p.rank === 1 }, {
      ...base, club: theClub(top.c), Club: TheClub(top.c), name: top.p.name, boardClause: boardClause(top.p, k),
    }))
  }
  if (best && worst) headlines.push(pick(CARD_ENDS, {}, base))
  paragraphs.push(headlines.join(' '))

  const steal = findPick(input.clubs, input.stealId)
  if (steal) {
    paragraphs.push(pick(CARD_STEAL, {}, {
      ...base, name: steal.pick.name, club: theClub(steal.club), Club: TheClub(steal.club), pick: steal.pick.overall,
      rank: ordinal(steal.pick.rank ?? 0), pos: posWord(steal.pick.pos), gap: steal.pick.overall - (steal.pick.rank ?? 0),
    }))
  }
  const reach = findPick(input.clubs, input.reachId)
  if (reach) {
    paragraphs.push(pick(CARD_REACH, { offBoard: reach.pick.rank === null }, {
      ...base, name: reach.pick.name, club: theClub(reach.club), Club: TheClub(reach.club), pick: reach.pick.overall,
      rank: reach.pick.rank === null ? '' : ordinal(reach.pick.rank), pos: posWord(reach.pick.pos),
      gap: (reach.pick.rank ?? 0) - reach.pick.overall,
    }))
  }
  const argued = input.argued ? findPick(input.clubs, input.argued.playerId) : null
  if (argued && input.argued) {
    const rank = argued.pick.rank
    paragraphs.push(pick(CARD_ARGUE, { argued: input.argued.kind as ArguedKind }, {
      ...base, name: argued.pick.name, club: theClub(argued.club), Club: TheClub(argued.club), pick: argued.pick.overall,
      rank: rank === null ? '' : ordinal(rank), boardClause: boardClause(argued.pick, k),
      passed: argued.pick.overall - (rank ?? argued.pick.overall),
    }))
  }

  paragraphs.push('THE CARD')
  for (const c of input.clubs) paragraphs.push(clubLine(pick, c, k))
  return { headline: tidyProse(headline), body: paragraphs.map(tidyProse).join('\n\n') }
}

/** The Feed post that points at the card. */
export function writeCardTeaser(input: CardInput, writer: string, desk: DraftDesk): string {
  const pick = picker(desk)
  const graded = input.clubs.filter((c) => c.letter !== 'INC')
  const best = graded[0]
  const worst = graded[graded.length - 1]
  if (!best || !worst) return ''
  const aBest = withLetter(best.letter)
  const aWorst = withLetter(worst.letter)
  return tidyProse(pick(FEED_CARD, {}, {
    writer, possWriter: possessive(writer), year: input.year, clubs: input.clubs.length,
    best: theClub(best), worst: theClub(worst), Best: TheClub(best), Worst: TheClub(worst), aBest, aWorst, aBestCap: cap(aBest), aWorstCap: cap(aWorst),
  }))
}

/* ═══════════════════════════════ the GM's class ═══════════════════════════════ */

export interface OwnPieceInput {
  year: number
  boardKind: DraftBoardKind
  club: ClubDraftGrade
  /** Where the club sits on the card, and out of how many graded. */
  place: number
  clubs: number
  /** The columnist whose card this is. */
  writer: string
  /** The class's unsigned men, and when the first of their rights run out. */
  unsigned: string[]
  rightsTo?: string
}

export interface OwnPiece extends WrittenPiece {
  dek: string
  paragraphs: string[]
  lines: string[]
}

export function writeOwnPiece(input: OwnPieceInput, desk: DraftDesk): OwnPiece {
  const pick = picker(desk)
  const { club, boardKind: k, year, writer } = input
  const nick = club.nick
  const base = { nick, year, writer, possWriter: possessive(writer), clubs: input.clubs, letter: club.letter, aLetter: withLetter(club.letter) }
  if (club.picks.length === 0) {
    const headline = tidyProse(pick(OWN_HEAD, { graded: false }, { ...base, hero: '' }))
    const para = tidyProse(pick(OWN_NOPICKS, {}, base))
    return { headline, dek: para, paragraphs: [para], lines: [], body: para }
  }
  const steal = club.picks.find((p) => p.playerId === club.stealId)
  // A seventh-rounder nobody ranked is not a radio argument.
  const reach = club.picks.find((p) => p.playerId === club.reachId && p.round <= 3)
  const need = club.picks.find((p) => p.playerId === club.needId)
  const first = club.picks[0]!
  const headline = tidyProse(pick(OWN_HEAD, { graded: true }, { ...base, hero: (steal && steal.round <= 3 ? steal : first).name }))
  const lede = pick(OWN_LEDE, { band: gradeBand(club.letter) }, { ...base, place: place(input.place) })
  const paragraphs: string[] = [lede]
  const manFill = (p: GradedPick): Record<string, string | number> => {
    // The beat writer quotes the columnist's list; it is not his own.
    const clause = boardClause(p, k).replace('my list', `${possessive(writer.split(' ').pop() ?? writer)} list`)
    return {
      name: p.name, pick: p.overall, pos: posWord(p.pos), boardClause: clause, boardCap: cap(clause),
      gap: p.rank === null ? 0 : Math.abs(p.overall - p.rank), first: first.name, nick,
    }
  }
  if (steal) paragraphs.push(pick(OWN_STEAL, {}, manFill(steal)))
  if (reach) paragraphs.push(pick(OWN_REACH, {}, manFill(reach)))
  if (!steal && !reach) paragraphs.push(pick(OWN_QUIET, {}, manFill(first)))
  if (club.thin) {
    paragraphs.push(pick(OWN_NEED, { met: need !== undefined }, {
      thin: THIN_AT[club.thin], ...(need ? manFill(need) : {}),
    }))
  }
  const lines = club.picks.map((p) => {
    const on = p.rank === null ? `off the ${k === 'analyst' ? 'board' : 'list'}` : `${k === 'analyst' ? 'board' : 'list'} ${ordinal(p.rank)}`
    return `Round ${p.round}, No. ${p.overall}: ${p.name} (${p.pos}${p.from ? `, ${p.from}` : ''}), ${on}`
  })
  const tail: string[] = []
  if (input.unsigned.length > 0) {
    const clock = input.rightsTo ? ` The club's rights run to ${input.rightsTo}${input.unsigned.length > 1 ? ' at the earliest' : ''}.` : ''
    tail.push(pick(OWN_UNSIGNED, { many: input.unsigned.length > 1 }, { names: prosaicList(input.unsigned), clock }))
  }
  const clean = [...paragraphs, ...tail].map(tidyProse)
  const body = [clean[0]!, ...clean.slice(1, paragraphs.length), 'THE CLASS', ...lines.map(tidyProse), ...clean.slice(paragraphs.length)].join('\n\n')
  return {
    headline,
    dek: `${club.letter} on the league card, ${place(input.place)} of ${input.clubs}. ${plural(club.picks.length, 'pick')}, led by ${first.name}.`,
    paragraphs: clean,
    lines,
    body,
  }
}

/* ═══════════════════════════════ the re-grade ═══════════════════════════════ */

export interface RegradeInput {
  record: DraftClassRecord
  regrade: ClassRegrade
  outcomes: Map<string, PickOutcome>
}

function roleOf(o: PickOutcome | undefined): string {
  return o ? roleWord(o.role) : ''
}

function why(p: GradedPick | undefined, o: PickOutcome | undefined): string {
  return p && o && o.gp > 0 ? `${p.name} (${statLine(p.pos, o)})` : ''
}

export function writeRegrade(input: RegradeInput, desk: DraftDesk): WrittenPiece & { hook: string } {
  const pick = picker(desk)
  const { record, regrade, outcomes } = input
  const k = record.boardKind
  const y = regrade.years
  const board = boardWord(k)
  const base = {
    year: record.year, yearsWord: yearsWord(y), played: regrade.played, picks: regrade.picks, regulars: regrade.regulars,
    board, Board: cap(board),
  }
  const ctx = { years: y }
  const headline = tidyProse(pick(RG_HEAD, ctx, base))
  const newOf = new Map(regrade.clubs.map((c) => [c.teamId, c]))
  const clubOf = (id: string): ClubDraftGrade | undefined => record.clubs.find((c) => c.teamId === id)
  const paragraphs: string[] = []
  paragraphs.push(`${pick(RG_OPEN, ctx, base)} ${regrade.played > 0 ? pick(RG_COUNT, {}, base) : pick(RG_NONE, {}, base)}`)

  let hook = ''
  const bestFound = findPick(record.clubs, regrade.bestId)
  if (bestFound) {
    const o = outcomes.get(bestFound.pick.playerId)!
    const clause = boardClause(bestFound.pick, k)
    paragraphs.push(pick(RG_BEST, {}, {
      name: bestFound.pick.name, stats: statLine(bestFound.pick.pos, o), role: roleOf(o), club: theClub(bestFound.club), Club: TheClub(bestFound.club),
      pick: bestFound.pick.overall, boardClause: clause, boardCap: cap(clause),
    }))
    hook = `${bestFound.pick.name} is the best of the class.`
  }

  const manFill = (p: GradedPick, club: ClubDraftGrade): Record<string, string | number> => ({
    name: p.name, pick: p.overall, club: theClub(club), Club: TheClub(club), fate: fateClause(p.pos, outcomes.get(p.playerId)),
  })
  const stealCall = findPick(record.clubs, record.storylines.stealId)
  if (stealCall) {
    const o = outcomes.get(stealCall.pick.playerId)
    const hit = o !== undefined && pickHit(stealCall.pick.pos, o, y)
    paragraphs.push(pick(hit ? RG_STEAL_HIT : RG_STEAL_MISS, ctx, manFill(stealCall.pick, stealCall.club)))
  }
  const reachCall = findPick(record.clubs, record.storylines.reachId)
  if (reachCall) {
    const o = outcomes.get(reachCall.pick.playerId)
    const proved = o !== undefined && pickHit(reachCall.pick.pos, o, y)
    paragraphs.push(pick(proved ? RG_REACH_WRONG : RG_REACH_RIGHT, ctx, manFill(reachCall.pick, reachCall.club)))
  }

  const moveFill = (club: ClubDraftGrade): Record<string, string | number> => {
    const now = newOf.get(club.teamId)!
    const aOld = withLetter(club.letter)
    const aNew = withLetter(now.letter)
    return { club: theClub(club), Club: TheClub(club), aOld, aNew, aOldCap: cap(aOld), aNewCap: cap(aNew) }
  }
  const riser = regrade.riserId ? clubOf(regrade.riserId) : undefined
  if (riser) {
    const bestMan = riser.picks.find((p) => p.playerId === newOf.get(riser.teamId)!.bestId)
    const reason = why(bestMan, bestMan ? outcomes.get(bestMan.playerId) : undefined)
    if (reason) paragraphs.push(pick(RG_RISER, {}, { ...moveFill(riser), why: reason, whyCap: reason }))
    hook = `Biggest miss on the card: ${riser.name}, ${riser.letter} then and ${newOf.get(riser.teamId)!.letter} now.`
  }
  const faller = regrade.fallerId ? clubOf(regrade.fallerId) : undefined
  if (faller) {
    const first = faller.picks[0]!
    const o = outcomes.get(first.playerId)
    paragraphs.push(pick(RG_FALLER, {}, {
      ...moveFill(faller),
      why: `Their first pick, ${first.name}, ${fateClause(first.pos, o)}.`,
    }))
  }
  if (regrade.passedOver) {
    const a = findPick(record.clubs, regrade.passedOver.pickId)
    const b = findPick(record.clubs, regrade.passedOver.laterId)
    if (a && b) {
      paragraphs.push(pick(RG_PASSED, {}, {
        ...manFill(a.pick, a.club), later: b.pick.name, laterPick: b.pick.overall, laterClub: theClub(b.club), LaterClub: TheClub(b.club),
        laterFate: fateClause(b.pick.pos, outcomes.get(b.pick.playerId)),
      }))
    }
  }

  paragraphs.push('THEN AND NOW')
  for (const now of regrade.clubs) {
    const club = clubOf(now.teamId)
    if (!club) continue
    if (club.picks.length === 0) { paragraphs.push(`${club.name}: no picks, no grade.`); continue }
    const man = club.picks.find((p) => p.playerId === now.bestId)
    const o = man ? outcomes.get(man.playerId) : undefined
    const line = man && o && o.gp > 0 ? `${man.name}, ${statLine(man.pos, o)}.`
      : man ? `Nobody has played a league game. ${man.name} is the closest.` : 'Nobody has played a league game.'
    paragraphs.push(`${club.name}: ${club.letter} then, ${now.letter} now. ${line}`)
  }
  paragraphs.push(pick(RG_SIGNOFF, ctx, base))
  return { headline, body: paragraphs.map(tidyProse).join('\n\n'), hook }
}

export function writeRegradeTeaser(input: { year: number; years: number; writer: string; clubs: number; hook: string }, desk: DraftDesk): string {
  const pick = picker(desk)
  const yw = yearsWord(input.years)
  return tidyProse(pick(FEED_REGRADE, {}, { ...input, yearsWord: yw, yearsCap: cap(yw) }))
}

/* ═══════════════════════════════ the review ═══════════════════════════════ */

export interface ReviewInput extends RegradeInput {
  /** The assistant GM's own club. */
  teamId: string
}

/**
 * The front office's own look at a class: each pick against the file, and the
 * scouts named. Null when the GM's club had no pick in the class.
 */
export function writeReview(input: ReviewInput, desk: DraftDesk): WrittenPiece | null {
  const { record, regrade, outcomes, teamId } = input
  const mine = record.clubs.find((c) => c.teamId === teamId)
  if (!mine || mine.picks.length === 0) return null
  const pick = picker(desk)
  const now = regrade.clubs.find((c) => c.teamId === teamId)!
  const y = regrade.years
  const yw = yearsWord(y)
  const writer = record.writer
  const aOld = withLetter(mine.letter)
  const aNew = withLetter(now.letter)
  const base = { year: record.year, yearsWord: yw, yearsCap: cap(yw), writer, aOld, aNew, aOldCap: cap(aOld) }
  const headline = tidyProse(pick(RV_HEAD, {}, base))
  const paragraphs = [pick(RV_OPEN, {}, base)]

  const lines = mine.picks.map((p) => {
    const o = outcomes.get(p.playerId)
    const role = o && o.gp >= 40 && !o.role.startsWith('AHL') && !o.role.startsWith('Farm') ? ` He's ${roleOf(o)} now.` : ''
    return `No. ${p.overall} ${p.name} (${p.pos}) ${fateClause(p.pos, o)}.${role}`
  })
  paragraphs.push('THE CLASS', ...lines)

  const reads = new Map(record.scoutReads.map((r) => [r.playerId, r]))
  const whoOf = (name: string | null): string => name ?? 'the department'
  const calls: string[] = []
  for (const p of mine.picks) {
    const read = reads.get(p.playerId)
    if (!read) continue
    const o = outcomes.get(p.playerId)
    if (!read.high) {
      if (o && pickHit(p.pos, o, y)) {
        const who = whoOf(read.scoutName)
        calls.push(pick(RV_BEAT, {}, { who, Who: cap(who), name: p.name, role: roleWord(read.role), fate: fateClause(p.pos, o) }))
      }
      continue
    }
    const fill = { who: whoOf(read.scoutName), Who: cap(whoOf(read.scoutName)), name: p.name, role: roleWord(read.role), fate: fateClause(p.pos, o), pick: p.overall }
    if (o && pickHit(p.pos, o, y)) calls.push(pick(RV_CREDIT, {}, fill))
    else if (!o || pickMissed(o, y)) calls.push(pick(y >= 5 || p.round <= 2 ? RV_MISS : RV_EARLY, {}, fill))
    else if (y < 5) calls.push(pick(RV_EARLY, {}, fill))
    if (calls.length >= 3) break
  }
  // The one we had on the sheet, passed on, and watched come good elsewhere.
  const firstMine = mine.picks[0]!
  const passed = record.clubs
    .filter((c) => c.teamId !== teamId)
    .flatMap((c) => c.picks.map((p) => ({ p, c })))
    .filter(({ p }) => p.overall > firstMine.overall && reads.get(p.playerId)?.high === true)
    .filter(({ p }) => { const o = outcomes.get(p.playerId); return o !== undefined && pickHit(p.pos, o, y) })
    .sort((a, b) => (outcomes.get(b.p.playerId)?.pts ?? 0) - (outcomes.get(a.p.playerId)?.pts ?? 0))[0]
  if (passed) {
    const read = reads.get(passed.p.playerId)!
    const ours = [...mine.picks].filter((p) => p.overall < passed.p.overall).pop() ?? firstMine
    calls.push(pick(RV_PASSED, {}, {
      who: whoOf(read.scoutName), Who: cap(whoOf(read.scoutName)), name: passed.p.name, role: roleWord(read.role), ours: ours.name, ourPick: ours.overall,
      pick: passed.p.overall, club: theClub(passed.c), Club: TheClub(passed.c), fate: fateClause(passed.p.pos, outcomes.get(passed.p.playerId)),
    }))
  }
  // The other way round: the big report on a man we left alone, and how it aged.
  if (!passed) {
    const dodged = record.scoutReads
      .filter((r) => r.high)
      .map((r) => ({ r, found: findPick(record.clubs, r.playerId) }))
      .find(({ found }) => {
        if (!found || found.club.teamId === teamId || found.pick.overall <= firstMine.overall) return false
        const o = outcomes.get(found.pick.playerId)
        return !o || pickMissed(o, y)
      })
    if (dodged?.found) {
      const who = whoOf(dodged.r.scoutName)
      const { pick: man, club } = dodged.found
      calls.push(pick(RV_DODGED, {}, {
        who, Who: cap(who), name: man.name, role: roleWord(dodged.r.role), pick: man.overall,
        club: theClub(club), Club: TheClub(club), fate: fateClause(man.pos, outcomes.get(man.playerId)),
      }))
    }
  }
  if (calls.length > 0) paragraphs.push('THE SCOUTS', ...calls)
  else paragraphs.push(pick(RV_NONE, {}, base))
  return { headline, body: paragraphs.map(tidyProse).join('\n\n') }
}

/** Letter gap, for a caller that wants to know if a class moved. */
export const lettersMoved = (a: DraftLetter, b: DraftLetter): number => letterIndex(a) - letterIndex(b)
