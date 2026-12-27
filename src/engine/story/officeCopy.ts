/**
 * The Office — plaque and card text for collectibles (docs/THE-OFFICE.md §2.2).
 *
 * Two layers per item, following .claude/skills/game-writing/SKILL.md:
 *  - PLAQUE: engraved label, PA/UI voice. Terse, upper case, no sentence.
 *  - CARD:   what you read when you pick it up. Beat-writer voice: the fact first, then one detail
 *            the trigger actually holds. 1–3 sentences.
 *
 * Every slot is a fact the trigger stored. A variant names the facts it needs (`needs`); a variant
 * whose claim the facts cannot support is never selectable. Siblings are chosen with equal weight
 * (no most-specific-wins), stably by the item id, so the card never changes between visits and one
 * richly-conditioned line cannot become the only line for its whole population.
 *
 * Trophy and award names are NEVER written here: they arrive as facts from the league's naming
 * (`OfficeNames`, mod data for real leagues, fictional defaults for the vanilla DB).
 */
import { stableSeed, plural } from './prose'
import { renderTemplate } from './contentEngine'

export type Facts = Record<string, string | number>

export interface CardVariant {
  id: string
  /** Facts that must be present (non-empty string or number) for this line to be true. */
  needs?: string[]
  /** Extra truth conditions on numeric facts: fact >= value. */
  min?: Record<string, number>
  /** Fact must equal value. */
  is?: Record<string, string | number>
  text: string
}

export interface CopyPool {
  plaque: string
  cards: CardVariant[]
}

const has = (f: Facts, k: string): boolean => f[k] !== undefined && f[k] !== '' && !(typeof f[k] === 'number' && !Number.isFinite(f[k] as number))

export function eligibleCards(pool: CopyPool, facts: Facts): CardVariant[] {
  return pool.cards.filter((v) =>
    (v.needs ?? []).every((k) => has(facts, k)) &&
    Object.entries(v.min ?? {}).every(([k, m]) => typeof facts[k] === 'number' && (facts[k] as number) >= m) &&
    Object.entries(v.is ?? {}).every(([k, want]) => facts[k] === want))
}

const isFactual = (v: CardVariant): boolean => (v.needs?.length ?? 0) > 0 || !!v.is || !!v.min

function slots(facts: Facts): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(facts)) out[k] = typeof v === 'number' ? v.toLocaleString('en-US') : v
  return out
}

/** Upper-case the plaque the way an engraver would (names keep their apostrophes). */
function engrave(s: string): string {
  return s.toUpperCase().replace(/\s+/g, ' ').trim()
}

/** Render one item's plaque and card. Stable for a given key. */
export function writeCollectible(pool: CopyPool, facts: Facts, key: string): { plaque: string; card: string; variantId: string } {
  const s = slots(facts)
  const plaque = engrave(renderTemplate(pool.plaque, s))
  // A line that names facts beats the bare fallback ("{name}, {season}."); among the factual lines
  // every eligible sibling has equal weight.
  const ok = eligibleCards(pool, facts)
  const factual = ok.filter(isFactual)
  const choose = factual.length ? factual : ok
  const v = choose.length ? choose[stableSeed(key) % choose.length]! : pool.cards[pool.cards.length - 1]!
  return { plaque, card: renderTemplate(v.text, s), variantId: v.id }
}

/** "1st", "22nd", "103rd" */
export function ordinalOf(n: number): string {
  const v = n % 100
  if (v >= 11 && v <= 13) return `${n.toLocaleString('en-US')}th`
  const suffix = n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'
  return `${n.toLocaleString('en-US')}${suffix}`
}

/** "in his first game" / "nine games into his career" */
export function gamesIntoCareer(gp: number): string {
  if (gp <= 1) return 'in his first game'
  return `${plural(gp, 'game')} into his career`
}

/* ─────────────────────────── the pools ─────────────────────────── */

export const OFFICE_COPY = {
  milestonePuck: {
    plaque: '{name} · {nth} career {stat} · {date}',
    cards: [
      { id: 'mp-a', needs: ['opp', 'forYou'], text: '{name} got his {nth} career {stat} against {opp} on {date}. {forYou} of them came in your sweater.' },
      { id: 'mp-b', needs: ['opp', 'age'], text: '{nth} career {stat} for {name}, on {date} against {opp}. He was {age}.' },
      { id: 'mp-c', needs: ['forYou'], text: '{name} reached {n} career {statPlural} on {date}. {forYou} of them with this club.' },
      { id: 'mp-d', needs: ['age'], text: '{date}: {name}, {statSingular} number {n}. He was {age} years old.' },
      { id: 'mp-e', needs: ['opp'], text: 'The puck from {name}\'s {nth} {stat}. {opp} were on the other bench, {date}.' },
      { id: 'mp-f', text: '{name}, {n} career {statPlural}. The night it happened: {date}.' },
    ],
  },
  firstGoal: {
    plaque: '{name} · first career goal · {date}',
    cards: [
      { id: 'fg-a', needs: ['overallOrd', 'draftYear', 'opp', 'gamesIn'], text: 'You took {name} {overallOrd} overall in {draftYear}. He scored against {opp} on {date}, {gamesIn}.' },
      { id: 'fg-b', needs: ['round', 'draftYear', 'opp', 'gamesIn'], text: '{name}\'s first goal came on {date} against {opp}, {gamesIn}. A round-{round} pick of yours in {draftYear}.' },
      { id: 'fg-c', needs: ['round', 'draftYear', 'opp'], text: '{date}, against {opp}: {name} scores for the first time. You drafted him in round {round}, {draftYear}.' },
      { id: 'fg-d', needs: ['draftYear', 'gamesIn'], text: 'Drafted by you in {draftYear}. First goal on {date}, {gamesIn}.' },
      { id: 'fg-e', needs: ['overallOrd', 'draftYear'], text: 'The {overallOrd} pick of {draftYear} has a goal. {name}, {date}.' },
      { id: 'fg-f', text: '{name}\'s first goal, {date}. He was your pick.' },
    ],
  },
  firstGame: {
    plaque: '{name} · first game · {date}',
    cards: [
      { id: 'fgm-a', needs: ['opp', 'draftYear', 'round'], text: '{name} dressed for the first time on {date}, against {opp}. Round {round}, {draftYear}: your pick.' },
      { id: 'fgm-b', needs: ['opp', 'overallOrd'], text: 'The lineup card from {date}. {opp} on the other side, and {name}, the {overallOrd} pick, in yours.' },
      { id: 'fgm-c', needs: ['draftYear', 'age'], text: '{name} played his first game on {date}, at {age}. You drafted him in {draftYear}.' },
      { id: 'fgm-d', needs: ['opp'], text: 'First game: {date}, against {opp}. {name} was on the lineup card.' },
      { id: 'fgm-e', needs: ['draftYear'], text: '{draftYear} draft, {date} debut. {name} made it.' },
      { id: 'fgm-f', text: '{name}\'s first game, {date}.' },
    ],
  },
  draftPhoto: {
    plaque: '{name} · {overallOrd} overall · {year}',
    cards: [
      { id: 'dp-a', needs: ['pos', 'club', 'round'], text: 'Round {round}, {overallOrd} overall: {name}, {pos}, in a {club} sweater for the first time.' },
      { id: 'dp-b', needs: ['age', 'pos'], text: '{name} was {age} when you called his name at the {year} draft. {posLong}, {overallOrd} overall.' },
      { id: 'dp-c', needs: ['club'], text: 'The {year} draft. You made {name} the {overallOrd} pick and put him in a {club} cap.' },
      { id: 'dp-d', needs: ['pos'], text: '{overallOrd} overall in {year}: {name}, {pos}. You made the call from the draft table.' },
      { id: 'dp-e', text: '{name}, drafted {overallOrd} overall in {year}.' },
    ],
  },
  divisionTitle: {
    plaque: '{division} champions · {season}',
    cards: [
      { id: 'dv-a', needs: ['record', 'pointsAhead', 'second'], text: '{teamName}, first in the {division} at {record}. {pointsAheadText} clear of {second}.' },
      { id: 'dv-b', needs: ['points', 'topScorer', 'topPoints'], text: '{points} points and the {division}. {topScorer} led the club with {topPoints}.' },
      { id: 'dv-c', needs: ['record', 'second'], text: 'The {division} went to {teamName} in {season}, {record}. {second} finished second.' },
      { id: 'dv-d', needs: ['points', 'record'], text: '{season}: {record}, {points} points, first in the {division}.' },
      { id: 'dv-e', text: '{division} champions, {season}.' },
    ],
  },
  bestRecord: {
    plaque: '{trophy} · {season}',
    cards: [
      { id: 'br-a', needs: ['points', 'record', 'second', 'pointsAhead'], text: 'Best record in the league in {season}: {record}, {points} points. {second} were {pointsAheadText} back.' },
      { id: 'br-b', needs: ['points', 'topScorer', 'topPoints'], text: '{points} points, first in the whole league. {topScorer} had {topPoints} of the club\'s scoring.' },
      { id: 'br-c', needs: ['record'], text: '{teamName} went {record} in {season}. Nobody in the league did better.' },
      { id: 'br-d', needs: ['points'], text: 'The {trophy} for {season}: {points} points, the most of any club.' },
      { id: 'br-e', text: 'The {trophy}, {season}.' },
    ],
  },
  tierFirst: {
    plaque: 'First in {division} · {season}',
    cards: [
      { id: 'tf-a', needs: ['record', 'pointsAhead', 'second'], text: '{teamName} finished top of {division} at {record}, {pointsAheadText} clear of {second}.' },
      { id: 'tf-b', needs: ['points', 'topScorer', 'topPoints'], text: '{points} points, the most in {division}. {topScorer} led the club with {topPoints}.' },
      { id: 'tf-c', needs: ['record', 'second'], text: 'Sixteen clubs in {division}, and {teamName} came first at {record}. {second} finished second.' },
      { id: 'tf-d', text: 'Top of {division}, {season}.' },
    ],
  },
  tierTitle: {
    plaque: 'Division Two playoff winners · {season}',
    cards: [
      { id: 'tt-a', needs: ['opp', 'series'], text: '{teamName} beat {opp} {series} in the Division Two final. The winner goes up.' },
      { id: 'tt-b', needs: ['opp', 'clinchScore'], text: '{clinchScore} against {opp} in the last game, {season}. {teamName} won the Division Two playoffs and a place in Division One.' },
      { id: 'tt-c', needs: ['opp', 'games'], text: '{opp} made {teamName} play {games} games for it. The prize was Division One.' },
      { id: 'tt-d', text: 'Division Two playoff winners, {season}.' },
    ],
  },
  tierFinalist: {
    plaque: 'Division One finalists · {season}',
    cards: [
      { id: 'tn-a', needs: ['opp', 'series'], text: '{teamName} beat {opp} {series} in the semifinal and played for the championship.' },
      { id: 'tn-b', needs: ['opp', 'clinchScore'], text: 'The semifinal, {season}: {opp} out, {clinchScore} in the last game.' },
      { id: 'tn-c', text: 'Division One finalists, {season}.' },
    ],
  },
  conferenceTitle: {
    plaque: '{conference} champions · {season}',
    cards: [
      { id: 'cf-a', needs: ['opp', 'series'], text: '{teamName} beat {opp} {series} to win the {conference}. The puck is from the clinching game.' },
      { id: 'cf-b', needs: ['opp', 'clinchScore'], text: 'Conference final, {season}: {opp} out, {clinchScore} in the last game. {teamName} went to the final.' },
      { id: 'cf-c', needs: ['opp', 'games'], text: '{opp} took it {games} games. The {conference} went to {teamName} anyway.' },
      { id: 'cf-d', needs: ['series'], text: 'The {conference} title, won {series} in the conference final.' },
      { id: 'cf-e', text: '{conference} champions, {season}.' },
    ],
  },
  cup: {
    plaque: '{trophy} · {season} champions',
    cards: [
      { id: 'cup-a', needs: ['finalOpp', 'series', 'playoffMvp'], text: '{teamName} beat {finalOpp} {series} in the final. {playoffMvp} was the playoff MVP.' },
      { id: 'cup-b', needs: ['finalOpp', 'clinchGame', 'clinchScore', 'captain'], text: '{season}. Game {clinchGame} against {finalOpp}, {clinchScore}. {captain} lifted it first.' },
      { id: 'cup-c', needs: ['yearsSince'], min: { yearsSince: 2 }, text: 'The first one in {yearsSince} years for this club. {finalOppSentence}' },
      { id: 'cup-d', needs: ['firstEver'], text: 'The first {trophy} in club history. {finalOppSentence}' },
      { id: 'cup-e', needs: ['finalOpp', 'series'], text: '{trophy}, {season}: {teamName} over {finalOpp}, {series}.' },
      { id: 'cup-f', text: '{teamName}, {trophy} champions, {season}.' },
    ],
  },
  bigTrade: {
    plaque: 'trade · {date} · with {otherAbbr}',
    cards: [
      { id: 'tr-a', needs: ['outList', 'inList', 'otherGm'], text: 'You sent {outList} to {otherClub} for {inList}. {otherGm} made the call.' },
      { id: 'tr-b', needs: ['inHead', 'outHead', 'outRest'], text: '{date}: {inHead} in, {outHead} out. {otherClub} also got {outRest}.' },
      { id: 'tr-c', needs: ['inList', 'outList'], text: 'The call sheet from {date}. In: {inList}. Out: {outList}.' },
      { id: 'tr-d', needs: ['inHead', 'otherGm'], text: '{otherGm} and {otherClub} wanted {outList}. You wanted {inHead}. It got done on {date}.' },
      { id: 'tr-e', needs: ['inList'], text: '{date}, with {otherClub}. You came away with {inList}.' },
      { id: 'tr-f', text: 'A trade with {otherClub}, {date}.' },
    ],
  },
  award: {
    plaque: '{award} · {name} · {season}',
    cards: [
      { id: 'aw-a', needs: ['value', 'signYear', 'contractYears'], text: '{name} won the {award} with {value}. He was on a {contractYears}-year deal you signed in {signYear}.' },
      { id: 'aw-b', needs: ['value'], text: '{award}, {season}: {name}, {value}.' },
      { id: 'aw-c', needs: ['value', 'pos'], text: 'The {award} went to your {posLong}, {name}. {value} in {season}.' },
      { id: 'aw-d', needs: ['value', 'age'], text: '{name} was {age} and put up {value}. The {award} was his for {season}.' },
      { id: 'aw-e', text: '{name}, the {award}, {season}.' },
    ],
  },
  recordBroken: {
    plaque: 'record · {label} · {value}',
    cards: [
      { id: 'rb-a', needs: ['oldName', 'oldValue', 'oldYear'], text: '{name} went past {oldName}\'s {oldValue} from {oldYear}. {label}: {value}.' },
      { id: 'rb-b', needs: ['oldValue'], text: 'The old mark was {oldValue}. {name} reached {value} on {date}.' },
      { id: 'rb-c', needs: ['oldName', 'oldYear'], text: 'The page from the record book, {season}. {oldName} ({oldYear}) crossed out, {name} written in.' },
      { id: 'rb-d', needs: ['date'], text: '{label}, {value}: {name}, {date}. A new record.' },
      { id: 'rb-e', text: '{name} set the {label} record: {value}.' },
    ],
  },
  streak: {
    plaque: '{plaqueLine}',
    cards: [
      { id: 'st-team-a', is: { type: 'team' }, needs: ['endOpp', 'endScore'], text: '{n} straight wins, {startDate} to {endDate}. It ended against {endOpp}, {endScore}.' },
      { id: 'st-team-b', is: { type: 'team' }, needs: ['firstOpp'], text: 'The streak started on {startDate} against {firstOpp} and ran to {n}.' },
      { id: 'st-team-c', is: { type: 'team' }, needs: ['startDate', 'endDate'], text: '{startDate} to {endDate}: {n} games, {n} wins, nothing in between.' },
      { id: 'st-pt-a', is: { type: 'points' }, needs: ['g', 'a'], text: '{name}\'s point streak: {n} games, {g} goals and {a} assists.' },
      { id: 'st-pt-b', is: { type: 'points' }, needs: ['startDate', 'endDate'], text: '{name} had a point in {n} straight games, {startDate} to {endDate}.' },
      { id: 'st-pt-c', is: { type: 'points' }, needs: ['g', 'a', 'endDate'], text: '{n} games without being held off the sheet. {name} finished it with {g} goals, {a} assists on {endDate}.' },
      { id: 'st-so-a', is: { type: 'shutouts' }, needs: ['opp1', 'opp2'], text: '{name} shut out {opp1}, then {opp2}. Back-to-back zeros, {endDate}.' },
      { id: 'st-so-b', is: { type: 'shutouts' }, needs: ['saves'], text: 'Two straight shutouts for {name}, {saves} saves between them. The second came on {endDate}.' },
      { id: 'st-so-c', is: { type: 'shutouts' }, text: '{name}: back-to-back shutouts, the second on {endDate}.' },
      { id: 'st-z', text: '{plaqueLine}.' },
    ],
  },
  retiredNumber: {
    plaque: 'no. {number} · {name}',
    cards: [
      { id: 'rn-a', needs: ['gpForYou'], text: 'The club retired number {number} for {name} in {season}. He played {gpForYou} games for you.' },
      { id: 'rn-b', needs: ['gpForYou', 'pointsForYou'], text: 'Number {number} goes to the rafters. {name}: {gpForYou} games and {pointsForYou} points while you ran the club.' },
      { id: 'rn-c', text: 'Number {number}, {name}. Nobody wears it again.' },
      { id: 'rn-d', needs: ['season'], text: '{season}: the club took number {number} out of circulation for {name}.' },
    ],
  },
  soulCupDay: {
    plaque: '{name} · a day with the {trophy}',
    cards: [
      { id: 'sc-a', needs: ['home'], text: '{name} took the {trophy} home to {home} for a day in the summer of {season}.' },
      { id: 'sc-b', text: 'The polaroid from {name}\'s day with the {trophy}, {season}.' },
      { id: 'sc-c', needs: ['home'], text: 'Summer {season}, {home}. {name} had the {trophy} for a day.' },
    ],
  },
  soulPlayoffMvp: {
    plaque: '{award} · {name} · {season}',
    cards: [
      { id: 'pm-a', needs: ['why'], text: '{name} was the playoff MVP in {season}: {why}.' },
      { id: 'pm-b', text: 'The {award} went to {name} in the spring of {season}. He was yours.' },
      { id: 'pm-c', text: '{season} playoffs: {name}, the {award}.' },
    ],
  },
  soulBeards: {
    plaque: 'playoff beards · {season}',
    cards: [
      { id: 'pb-a', needs: ['captain'], text: 'The razors went in the drawer in {season}. {captain} started it.' },
      { id: 'pb-b', text: 'Playoffs, {season}. Nobody on the roster shaved.' },
      { id: 'pb-c', needs: ['captain'], text: '{season}: the first playoff beards of your time here. {captain}\'s was the worst.' },
    ],
  },
  keptPromise: {
    plaque: 'a promise kept · {season}',
    cards: [
      { id: 'kp-a', needs: ['promise'], text: 'In the preseason board meeting you said you would {promise}. By the end of {season}, you had.' },
      { id: 'kp-b', needs: ['promise'], text: '{season}: "{promiseQuote}" You delivered.' },
      { id: 'kp-c', needs: ['promise'], text: 'The owner\'s letter, framed. The commitment was to {promise}, and it was met.' },
      { id: 'kp-d', text: 'A board-room promise from {season}, kept.' },
    ],
  },
  challenge: {
    plaque: '{plaqueLine}',
    cards: [
      { id: 'ch-a', needs: ['detail'], text: '{detail}' },
      { id: 'ch-z', text: '{challengeName}, {season}.' },
    ],
  },
} satisfies Record<string, CopyPool>

export type CopyKey = keyof typeof OFFICE_COPY
