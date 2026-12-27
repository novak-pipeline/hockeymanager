/**
 * The Preseason Board Meeting — first MeetingScene of the Season Rhythm spine
 * (docs/SEASON-RHYTHM.md, M1).
 *
 * Once a year, before the puck drops, the GM sits down with ownership. This is
 * a NEGOTIATION, not a memo: the board states its expectation, and the GM can
 * accept it, promise more in exchange for backing, or ask for patience at a
 * price. Every commitment becomes a chronicle-tracked PROMISE with quantified
 * criteria, evaluated at season's end — your own words, read back to you.
 *
 * Anti-generic rules (from the FM research):
 *  - Characters speak from their actual profiles (owner demeanor, coach system,
 *    AGM judgment) and cite REAL numbers (last season's finish vs the media
 *    pick, payroll vs cap, named prospects). No filler lines.
 *  - Options are trades with teeth, not flavor. Asking for patience costs you;
 *    promising more is a real bet.
 *  - One condition-driven wildcard item per year keeps runs different.
 *
 * Pure module: builders take plain facts, return JSON-safe scenes/results.
 * The career layer supplies state and applies effects.
 */
import { clubVerb, possessive, stableSeed } from '@engine/story/prose'
import type { Rng } from '@engine/shared/rng'
import type { BoardState, Mandate } from '@engine/league/board'
import { FIRED_OPTIONS, firedOutcome, firingLines, type FiringFacts } from './gmFiring'
import { planOverdue } from '@engine/league/rebuildPlan'
import { raisedBar, softerBar, spokenRank } from '@engine/league/tiers'
import { LAND_GOODWILL, cardsForTime, landedCards, refusalOf, ownerSays, type BoardCard, type BoardRoomView, type BoardSpringView } from './boardRoom'

/* ────────────────────────── scene model ────────────────────────── */

export interface MeetingSpeaker {
  id: string
  name: string
  /** "Owner", "Head Coach", "Assistant GM"… */
  title: string
  faceId?: string
  /** Personality hint for voice casting + tone. Optional/additive. */
  demeanor?: 'fiery' | 'calm' | 'analytical' | 'motivator' | 'pragmatic'
}

export interface MeetingLine {
  speakerId: string
  text: string
}

export interface MeetingOption {
  id: string
  /** Short imperative label ("Promise them the playoffs"). */
  label: string
  /** What you're actually committing to — the receipt preview. */
  detail: string
}

export interface MeetingAgendaItem {
  id: string
  title: string
  intro: MeetingLine[]
  options: MeetingOption[]
}

export interface BoardMeetingScene {
  year: number
  venue: 'boardroom'
  cast: MeetingSpeaker[]
  opening: MeetingLine[]
  agenda: MeetingAgendaItem[]
  /** The same meeting as the GM sits through it: evidence, arguments, stakes (boardRoom.ts). Additive. */
  room?: BoardRoomView
  /** The April review, the same way. Additive. */
  spring?: BoardSpringView
}

/** A quantified commitment the season will be judged against. */
export interface MeetingPromise {
  /** 'finishAtLeast' | 'playoffBerth' | 'winRound' | 'youthGames' | 'shedSalary' */
  kind: string
  /** Human sentence for the chronicle + review ("Finish 8th or better"). */
  text: string
  /** Criterion value: rank for finishAtLeast, GP threshold for youthGames, etc. */
  value: number
  /** For youthGames: how many U23 players must hit the GP threshold. */
  count?: number
  dueYear: number
}

export interface MeetingEffects {
  confidenceDelta: number
  patienceDelta: number
  /** Board grants a softer target (replaces targetRank). */
  targetRankOverride?: number
  mandateOverride?: { mandate: Mandate; text: string }
  sanctionRebuild?: boolean
  direction?: 'compete' | 'retool' | 'rebuild'
  promises: MeetingPromise[]
  /** Money the owner put up for a higher number. */
  perk?: string
  /** He was asked for time: did he agree? */
  granted?: boolean
  /** One-line owner reaction per resolved item, in agenda order. */
  closingLines: MeetingLine[]
  /** Inbox summary body. */
  summary: string
}

/* ────────────────────────── facts in ────────────────────────── */

export interface BoardMeetingFacts {
  year: number
  teamName: string
  board: BoardState
  owner: { id: string; name: string; faceId?: string; demeanor?: string }
  coach: { id: string; name: string; faceId?: string; systemLabel: string }
  agm: { id: string; name: string; faceId?: string }
  /** Last season, if one has been played. */
  lastSeason?: { predictedRank: number; actualRank: number; madePlayoffs: boolean; wonCup: boolean }
  capUsed: number
  salaryCap: number
  /** User club stance from roster shape (LW2). */
  posture: 'contend' | 'retool' | 'rebuild'
  postureReason: string
  /** Average age of the top-6 core. */
  coreAge: number
  /** 0–100 fan interest. */
  fanInterest: number
  /** Up to 3 best U23 prospects in the org, best first (names for dialogue). */
  topProspects: string[]
  /** Number of teams (for rank talk). */
  teamCount: number
  /** What the GM can put in front of him; `choices.evidence` names the ones he did. Additive. */
  cards?: BoardCard[]
}

/* ────────────────────────── dialogue helpers ────────────────────────── */

/** Every number said here is a club's place. */
const ord = (place: number): string => {
  const n = spokenRank(place)
  if (n % 100 >= 11 && n % 100 <= 13) return `${n}th`
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
}

const money = (v: number): string => `$${(Math.abs(v) / 1e6).toFixed(1)}M`

/**
 * One line from a pool, ROTATED by season: the same owner never opens two
 * Septembers in a row with the same words, and a pool of n lines runs n years
 * before it comes round again (playtest 2026-12-14: the meeting was word for
 * word the same six years running). `key` keeps two pools from moving in step.
 */
function rotate<T>(arr: readonly T[], key: string, year: number): T {
  return arr[(stableSeed(key) + Math.max(0, year)) % arr.length]!
}

/** Owner tone banks keyed by demeanor: same fact, different voice. `year`
 *  rotates every pool (see {@link rotate}); `rng` is kept for the callers. */
function ownerVoice(demeanor: string | undefined, _rng: Rng, year = 0, seedKey = ''): {
  greet: (team: string) => string
  demand: (mandateText: string) => string
  onExceeded: (actual: number, predicted: number) => string
  onMissed: (actual: number, predicted: number) => string
  /** In April it was his number, not the pundits'. */
  aprilOver: (actual: number, asked: number) => string
  aprilUnder: (actual: number, asked: number) => string
} {
  const pick = (arr: string[], slot: string): string => rotate(arr, `${seedKey}|${demeanor ?? 'pragmatic'}|${slot}`, year)
  switch (demeanor) {
    case 'fiery':
      return {
        greet: (t) => pick([
          `Sit down. I don't do long meetings, so let's get to it. This is about the ${t}.`,
          `Good, you're here. I've had a summer of season-ticket holders in my ear about the ${t}. Let's talk.`,
          `Close the door. I've read every column about the ${t} since June and I'm tired of reading.`,
          `You know why you're here. Camp opens in days and I want to hear what the ${t} are going to be.`,
          `I'll keep this short because I'm angry about half of it. The ${t}. Talk to me.`,
        ], 'greet'),
        demand: (m) => pick([
          `Here's where I stand: ${m} Anything less and we're having a very different meeting in April.`,
          `${m} That's not a hope, that's the bar. Clear?`,
          `Write this down. ${m} I'm not moving off it.`,
          `${m} I've told the board that's what they're getting. Don't make me a liar.`,
        ], 'demand'),
        onExceeded: (a, p) => `The press had us ${ord(p)} and you delivered ${ord(a)}. Good. Do it again.`,
        onMissed: (a, p) => `They picked us ${ord(p)}. We finished ${ord(a)}. I don't pay for backsliding.`,
        aprilOver: (a, p) => `I asked for ${ord(p)}. You gave me ${ord(a)}. Good. Do it again.`,
        aprilUnder: (a, p) => `I asked for ${ord(p)} and I got ${ord(a)}. I don't pay for that.`,
      }
    case 'analytical':
      return {
        greet: (t) => pick([
          `Thanks for coming in. I've been through ${possessive(`the ${t}`)} numbers twice this summer. Let's compare notes.`,
          `Right on time. I have the season model in front of me; let's see if we read the ${t} the same way.`,
          `Sit down. I've had the analysts rerun the ${t} with the summer's moves in. I want your read before I show you theirs.`,
          `Morning. Two things I trust: shot share and cap tables. Let's go through the ${t} with both.`,
          `I'll put the projections on the screen in a minute. First, tell me what you think the ${t} are this year.`,
        ], 'greet'),
        demand: (m) => pick([
          `The projection supports it: ${m} I think that's the rational target.`,
          `${m} That's where the underlying numbers say we should land. I'd like your read.`,
          `${m} I've stress-tested that number. It holds even if the goaltending is only average.`,
          `My target is the model's median, not its best case: ${m}`,
        ], 'demand'),
        onExceeded: (a, p) => `Projection said ${ord(p)}; you returned ${ord(a)}. That's real signal, not noise.`,
        onMissed: (a, p) => `We modelled ${ord(p)} and landed ${ord(a)}. I want to understand the variance.`,
        aprilOver: (a, p) => `I had us down for ${ord(p)} and you came in ${ord(a)}. I'll have to look at my numbers.`,
        aprilUnder: (a, p) => `The number was ${ord(p)}. We landed ${ord(a)}. Walk me through it.`,
      }
    case 'calm':
      return {
        greet: (t) => pick([
          `Come in, sit down. Coffee's fresh. Let's talk about the year ahead for the ${t}.`,
          `Good to see you. Before camp opens I like to make sure we're rowing in the same direction with the ${t}.`,
          `Have a seat. No agenda surprises today, just the ${t} and the season in front of us.`,
          `Thanks for making the time. I don't come down to the rink much, so let's make this one count for the ${t}.`,
          `Pull up a chair. I want to hear how you see the ${t} before anyone else in this room talks.`,
        ], 'greet'),
        demand: (m) => pick([
          `${m} I think that's fair to ask, and I'll back you while you chase it.`,
          `I've got one ask this season. ${m} Nothing you can't handle.`,
          `${m} I'm not asking for a miracle. I'm asking for that.`,
          `I'll measure you on one thing. ${m} The rest is your department.`,
        ], 'demand'),
        onExceeded: (a, p) => `The pundits projected us ${ord(p)} in the league last season; we finished ${ord(a)}. That overachievement didn't go unnoticed.`,
        onMissed: (a, p) => `We were projected ${ord(p)} last season and finished ${ord(a)}. I'm not panicking, but I am paying attention.`,
        aprilOver: (a, p) => `${ord(p)} was the number and you finished ${ord(a)}. People noticed. So did I.`,
        aprilUnder: (a, p) => `We said ${ord(p)}. It was ${ord(a)}. I'm not panicking, but I'm paying attention.`,
      }
    case 'motivator':
      return {
        greet: (t) => pick([
          `There he is! Big year coming for the ${t}. I can feel it. Sit, sit.`,
          `Welcome back. I've told everyone in this building: this is the year the ${t} take a step.`,
          `Get in here. I've been waiting all summer to talk ${t} hockey with somebody.`,
          `Morning! The phones in the ticket office haven't stopped. People want to believe in the ${t}. Let's give them a reason.`,
          `Sit down, sit down. Every year I walk into this meeting thinking it's our year. The ${t}. Let's go.`,
        ], 'greet'),
        demand: (m) => pick([
          `${m} And I believe this group can do it. Sell me on how.`,
          `Here's the dream: ${m} Now tell me you believe it too.`,
          `${m} Say it with me. I want to hear it out loud.`,
          `I'll tell you what I tell the sponsors: ${m}`,
        ], 'demand'),
        onExceeded: (a, p) => `Picked ${ord(p)}, finished ${ord(a)}. That's the kind of story this city needed!`,
        onMissed: (a, p) => `We wanted more than ${ord(a)} when they'd picked us ${ord(p)}. This year we answer.`,
        aprilOver: (a, p) => `${ord(a)}! I said ${ord(p)}, and I'd have been happy with ${ord(p)}.`,
        aprilUnder: (a, p) => `I wanted ${ord(p)} so badly. ${ord(a)}. That was a long spring.`,
      }
    default: // pragmatic
      return {
        greet: (t) => pick([
          `Let's keep this efficient. One hour, three decisions, and the ${t} ${clubVerb(t, 'has its', 'have their')} marching orders.`,
          `Appreciate you coming in early. Camp's around the corner and I want ${possessive(`the ${t}`)} plan on one page.`,
          `Sit down. Budget's signed off, the schedule's out, and the ${t} need a plan the board can read.`,
          `I've got a board call at noon. Let's settle the ${t} before then.`,
          `Same drill as every September: where the ${t} are, where they're going, what it costs.`,
        ], 'greet'),
        demand: (m) => pick([
          `${m} That's the business case. Hit it and everyone's job gets easier, mine included.`,
          `${m} It's what the market expects of this roster. I won't dress it up.`,
          `The number I'm taking to the board: ${m}`,
          `${m} That's what this payroll is supposed to buy.`,
        ], 'demand'),
        onExceeded: (a, p) => `${ord(a)} against a ${ord(p)} projection. That's over-delivery. Noted.`,
        onMissed: (a, p) => `${ord(a)} when the market priced us ${ord(p)}. That gap costs money and goodwill.`,
        aprilOver: (a, p) => `${ord(a)} against ${ord(p)}. That's more than I asked for.`,
        aprilUnder: (a, p) => `${ord(a)}, when we'd agreed on ${ord(p)}. That cost me money.`,
      }
  }
}

/* ────────────────────────── scene builder ────────────────────────── */

/** A finish as a bar to clear: "8th or better", and plain "first overall" at the top, where nothing is better. */
export function finishBar(rank: number): string {
  return rank <= 1 ? 'first overall' : spokenRank(rank) === 1 ? 'first' : `${ord(rank)} or better`
}

/** One notch softer than the current mandate (for the ask-patience path). */
function softerMandate(m: Mandate): { mandate: Mandate; text: string } | null {
  switch (m) {
    case 'cupOrBust': return { mandate: 'contend', text: 'Contend seriously — a deep playoff run.' }
    case 'contend': return { mandate: 'makePlayoffs', text: 'Make the playoffs.' }
    case 'makePlayoffs': return { mandate: 'competeRespectably', text: 'Stay competitive and finish respectably.' }
    case 'competeRespectably': return { mandate: 'developYouth', text: 'Develop the young core — results are secondary.' }
    default: return null
  }
}

export function buildBoardMeeting(facts: BoardMeetingFacts, rng: Rng): BoardMeetingScene {
  const cast: MeetingSpeaker[] = [
    { id: 'owner', name: facts.owner.name, title: 'Owner', ...(facts.owner.faceId ? { faceId: facts.owner.faceId } : {}) },
    { id: 'coach', name: facts.coach.name, title: 'Head Coach', ...(facts.coach.faceId ? { faceId: facts.coach.faceId } : {}) },
    { id: 'agm', name: facts.agm.name, title: 'Assistant GM', ...(facts.agm.faceId ? { faceId: facts.agm.faceId } : {}) },
  ]
  const voice = ownerVoice(facts.owner.demeanor, rng, facts.year, facts.owner.id)
  const rot = (arr: readonly string[], slot: string): string => rotate(arr, `${facts.owner.id}|${slot}`, facts.year)

  /* ── opening: the owner reads last season back to you ── */
  const opening: MeetingLine[] = [{ speakerId: 'owner', text: voice.greet(facts.teamName) }]
  if (facts.lastSeason) {
    const ls = facts.lastSeason
    if (ls.wonCup) {
      opening.push({ speakerId: 'owner', text: `And before anything else — that banner is going to hang here forever. Champions. Now everyone in the league wants our throat.` })
    } else if (ls.actualRank < ls.predictedRank) {
      opening.push({ speakerId: 'owner', text: voice.onExceeded(ls.actualRank, ls.predictedRank) })
    } else if (ls.actualRank > ls.predictedRank + 1) {
      opening.push({ speakerId: 'owner', text: voice.onMissed(ls.actualRank, ls.predictedRank) })
    }
  }

  /* ── item 1: the season objective (the negotiation) ── */
  // A rebuild plan past its length leaves no softer bar to ask for.
  const spent = planOverdue(facts.board.plan)
  const softer = spent ? null : softerMandate(facts.board.mandate)
  const objectiveOptions: MeetingOption[] = [
    {
      id: 'accept',
      label: 'Accept the objective',
      detail: `Commit to: ${facts.board.mandateText} The board's target: ${finishBar(facts.board.targetRank)}.`,
    },
    {
      id: 'promiseMore',
      label: 'Promise more — and ask for backing',
      detail: `Stake your credibility on finishing ${finishBar(raisedBar(facts.board.targetRank))}. The board extends patience now — but miss it and the fall is twice as far.`,
    },
  ]
  // No owner puts up money for a club that is already over the ceiling.
  if (facts.capUsed <= facts.salaryCap) {
    objectiveOptions.push({
      id: 'promiseMoney',
      label: 'Promise more, and ask for money',
      detail: `Stake your credibility on finishing ${finishBar(raisedBar(facts.board.targetRank))}. The owner pays for hockey-operations projects this season instead of giving you time.`,
    })
  }
  if (softer) {
    objectiveOptions.push({
      id: 'askPatience',
      label: 'Ask for patience — at a price',
      detail: `Argue the roster read (${facts.postureReason}). If the board accepts the softer bar ("${softer.text}"), they'll want a receipt: ${facts.topProspects[0] ?? 'your top prospects'} and the young core get real big-league minutes this season.`,
    })
  }
  const item1: MeetingAgendaItem = {
    id: 'objective',
    title: "The season's objective",
    intro: [
      { speakerId: 'owner', text: voice.demand(facts.board.mandateText) },
      {
        speakerId: 'coach',
        text: facts.posture === 'contend'
          ? rot([
            `The room is ready. We'll play ${facts.coach.systemLabel} and I like our matchups against anyone.`,
            `I've got the lines I want. We play ${facts.coach.systemLabel}, and I'll take our top six against anybody's.`,
            `The group's ready. ${facts.coach.systemLabel}, four lines, no excuses from my side of the bench.`,
            `I'm not going to oversell it, but this is the deepest room I've had here. ${facts.coach.systemLabel} suits it.`,
          ], 'coach-contend')
          : facts.posture === 'rebuild'
            ? rot([
              `I'll coach whatever you hand me, but I won't lie to the table: this roster is a work in progress, and ${facts.coach.systemLabel} only papers over so much.`,
              `We'll compete every night. Whether that turns into points with this roster is another question.`,
              `I can teach ${facts.coach.systemLabel} to young players. I can't teach them to be 27. Give me patience on results.`,
              `There'll be nights we get outshot by fifteen. I'd rather the board hears that from me now than from the papers in November.`,
            ], 'coach-rebuild')
            : rot([
              `We can push for it. The core's ${facts.coreAge.toFixed(0)} on average. The window's real, but it isn't infinite.`,
              `It's a bubble roster. With a core averaging ${facts.coreAge.toFixed(0)}, we need the goaltending and the power play to carry their share.`,
              `I think we're a playoff team if we stay healthy. That's a big if with a core of ${facts.coreAge.toFixed(0)}-year-olds.`,
              `Middle of the pack on paper. ${facts.coach.systemLabel} gives us a chance in close games, and that's where we'll live.`,
            ], 'coach-retool'),
      },
    ],
    options: objectiveOptions,
  }

  /* ── item 2: the direction (youth vs now) ── */
  const prospectLine = facts.topProspects.length > 0
    ? `${facts.topProspects.slice(0, 2).join(' and ')} ${facts.topProspects.length > 1 ? 'are' : 'is'} knocking on the door.`
    : `The cupboard is thinner than I'd like — that's its own conversation.`
  const item2: MeetingAgendaItem = {
    id: 'direction',
    title: 'The direction of the roster',
    intro: [
      { speakerId: 'agm', text: rot([
        `Second thing. ${prospectLine} We should decide out loud what this season is for: chasing now, or building the next window.`,
        `${prospectLine} Before we leave, we should agree what this season is for. Win now, or grow the next group?`,
        `On the roster: ${prospectLine} The coach needs to know who gets the minutes when it's close.`,
        `${prospectLine} If we're chasing, they wait. If we're building, they play through their mistakes. Which is it?`,
      ], 'agm-direction') },
    ],
    options: [
      {
        id: 'now',
        label: 'This season is for winning',
        detail: 'Veterans play, kids earn every shift. The board raises its playoff expectation accordingly — and holds you to it.',
      },
      {
        id: 'balance',
        label: 'Compete, but grow the core',
        detail: 'Stay the course: no promises either way, no shields either way.',
      },
      {
        id: 'youth',
        label: 'This season is for the kids',
        detail: `Commit to real development minutes: at least two U23 players play 40+ games for the big club. The board tolerates growing pains — IF the receipts show the kids actually played.`,
      },
    ],
  }

  /* ── item 3: the condition-driven wildcard (run variance) ── */
  const item3 = buildWildcard(facts, rng)

  return {
    year: facts.year,
    venue: 'boardroom',
    cast,
    opening,
    agenda: [item1, item2, ...(item3 ? [item3] : [])],
  }
}

/** Pick the one wildcard the season actually calls for — never filler. */
function buildWildcard(facts: BoardMeetingFacts, rng: Rng): MeetingAgendaItem | null {
  const over = facts.capUsed - facts.salaryCap
  if (over > 0) {
    return {
      id: 'wc-payroll',
      title: 'The payroll problem',
      intro: [
        { speakerId: 'owner', text: `One more thing, and it's not optional. Payroll is ${money(over)} over the ceiling. I'm not writing luxury cheques for a roster that hasn't won anything.` },
        { speakerId: 'agm', text: `We have movable contracts. It costs us depth or a sweetener, but it's doable before the deadline.` },
      ],
      options: [
        { id: 'shed', label: 'Promise to fix it by the deadline', detail: `Commit to a cap-compliant payroll by season's end. Fail, and the board's trust takes a real hit.` },
        { id: 'defend', label: 'Defend the spend', detail: `Argue the roster justifies it. The owner backs down this time, but his patience is shorter now.` },
      ],
    }
  }
  if (facts.posture === 'retool' && facts.coreAge >= 30 && !planOverdue(facts.board.plan)) {
    return {
      id: 'wc-rebuild',
      title: 'The question nobody wants to ask',
      intro: [
        { speakerId: 'agm', text: `Before we adjourn — someone has to say it. The core averages ${facts.coreAge.toFixed(0)}. We're mid-pack with an aging spine. Do we retool on the fly… or call it and rebuild properly?` },
        { speakerId: 'coach', text: `Careful. Say "rebuild" out loud and the room hears it too.` },
      ],
      options: [
        { id: 'sanction', label: 'Put the rebuild on the table', detail: `Ask ownership to sanction a teardown: sell veterans for futures, shielded from a firing for the losing that follows.` },
        { id: 'ride', label: 'Ride the core one more year', detail: `No teardown. The window stays open by force of will — and you own the result.` },
      ],
    }
  }
  if (facts.fanInterest < 45) {
    return {
      id: 'wc-fans',
      title: 'The empty seats',
      intro: [
        { speakerId: 'owner', text: `Look at the gate numbers. Interest is at ${facts.fanInterest} — the building's a library on weeknights. Give me something to sell.` },
      ],
      options: [
        { id: 'star', label: 'Promise a name this market cares about', detail: `Commit to acquiring a marquee player this season (trade or signing). Deliver and the gate follows; don't, and the owner remembers.` },
        { id: 'wins', label: '"Winning sells tickets."', detail: `No stunts — the product on the ice is the marketing plan. The owner accepts it, grudgingly.` },
      ],
    }
  }
  // Healthy club: the owner offers a genuine perk choice instead.
  const scoutFirst = rng.chance(0.5)
  return {
    id: 'wc-invest',
    title: "The owner's cheque-book",
    intro: [
      { speakerId: 'owner', text: rotate([
        `Last item, a pleasant one. The books are healthy and I'm willing to invest. One project this year. Where does it go?`,
        `Good news to finish. There's money in the budget for one hockey-operations project. You pick.`,
        `One more. The accountants found room for an investment this year. Scouts or development staff?`,
        `Before you go: I'll fund one project in hockey ops this season. Tell me where it does the most good.`,
      ], `${facts.owner.id}|wc-invest`, facts.year) },
    ],
    options: scoutFirst
      ? [
        { id: 'scouting', label: 'Expand the scouting department', detail: `Two extra scout positions funded — more eyes on the world, better draft intel.` },
        { id: 'development', label: 'Invest in player development', detail: `A development-staff upgrade: your prospects' growth gets a tailwind this season.` },
      ]
      : [
        { id: 'development', label: 'Invest in player development', detail: `A development-staff upgrade: your prospects' growth gets a tailwind this season.` },
        { id: 'scouting', label: 'Expand the scouting department', detail: `Two extra scout positions funded — more eyes on the world, better draft intel.` },
      ],
  }
}

/* ────────────────────────── resolution ────────────────────────── */

export function resolveBoardMeeting(
  scene: BoardMeetingScene,
  facts: BoardMeetingFacts,
  choices: Record<string, string>,
): MeetingEffects {
  const fx: MeetingEffects = {
    confidenceDelta: 0, patienceDelta: 0, promises: [], closingLines: [], summary: '',
  }
  const say = (what: string, bar = ''): void => {
    const text = ownerSays(what, facts.owner.demeanor, facts.owner.id, facts.year, bar)
    if (text) fx.closingLines.push({ speakerId: 'owner', text })
  }
  // Evidence he listened to: goodwill whatever follows, and what he needs to hear before he agrees to wait.
  fx.patienceDelta += landedCards(facts.cards, choices['evidence'], facts.owner.demeanor).length * LAND_GOODWILL
  const forTime = landedCards(facts.cards, choices['evidence'], facts.owner.demeanor, 'time').length
  const summaryBits: string[] = []

  /* objective */
  switch (choices['objective']) {
    case 'promiseMore':
    case 'promiseMoney': {
      const money = choices['objective'] === 'promiseMoney'
      const target = raisedBar(facts.board.targetRank)
      if (money) fx.perk = scene.agenda.some((x) => x.id === 'wc-invest') ? 'scouting+development' : 'development'
      else fx.patienceDelta += 10
      fx.confidenceDelta += 4
      fx.promises.push({
        kind: 'finishAtLeast',
        text: `Finish ${finishBar(target)} — your own raised bar`,
        value: target,
        dueYear: facts.year,
      })
      say(money ? 'money' : 'more', finishBar(target))
      summaryBits.push(`You raised the bar: ${finishBar(target)}, in exchange for ${money ? 'the owner\'s money' : 'the board\'s patience'}.`)
      break
    }
    case 'askPatience': {
      const softer = planOverdue(facts.board.plan) ? null : softerMandate(facts.board.mandate)
      if (softer) {
        if (forTime >= cardsForTime(facts.board.patience, facts.posture === 'rebuild')) {
          fx.granted = true
          fx.mandateOverride = { mandate: softer.mandate, text: softer.text }
          fx.targetRankOverride = softerBar(facts.board.targetRank, facts.teamCount)
          fx.confidenceDelta -= 3
          fx.promises.push({
            kind: 'youthGames',
            text: 'Two U23 players play 40+ games for the big club — the price of patience',
            value: 40,
            count: 2,
            dueYear: facts.year,
          })
          say('granted')
          summaryBits.push(`The owner came down to ${finishBar(softerBar(facts.board.targetRank, facts.teamCount))}. Two kids have to play forty games for it.`)
        } else {
          fx.granted = false
          fx.patienceDelta -= 8
          fx.confidenceDelta -= 4
          say(refusalOf(facts.board.patience, facts.posture === 'rebuild'))
          summaryBits.push(`The owner said no to an easier number. The objective stands: ${facts.board.mandateText}`)
        }
      }
      break
    }
    default: {
      fx.confidenceDelta += 2
      say('accept')
      summaryBits.push(`You accepted the objective: ${facts.board.mandateText}`)
    }
  }

  /* direction */
  switch (choices['direction']) {
    case 'now':
      fx.direction = 'compete'
      fx.promises.push({
        kind: 'playoffBerth',
        text: 'A playoff berth — the price of declaring a win-now season',
        value: 0,
        dueYear: facts.year,
      })
      say('now')
      summaryBits.push('You promised him the playoffs.')
      break
    case 'youth':
      fx.direction = 'retool'
      fx.patienceDelta += 6
      fx.promises.push({
        kind: 'youthGames',
        text: 'Two U23 players play 40+ games for the big club — the development season, made real',
        value: 40,
        count: 2,
        dueYear: facts.year,
      })
      say('youth')
      summaryBits.push('You promised him a season for the kids: two of them play forty games.')
      break
    default:
      say('balance')
      summaryBits.push('You made no promise about who plays.')
  }

  /* wildcard */
  const wc = scene.agenda.find((a) => a.id.startsWith('wc-'))
  // Money for a higher number pays for both projects: there is nothing left to choose.
  if (wc && fx.perk && wc.id === 'wc-invest') summaryBits.push('The owner pays for two more scouts and for player development this season.')
  else if (wc) {
    const choice = choices[wc.id]
    switch (`${wc.id}:${choice}`) {
      case 'wc-payroll:shed':
        fx.promises.push({
          kind: 'shedSalary',
          text: 'Bring payroll under the cap by season\'s end',
          value: 0,
          dueYear: facts.year,
        })
        say('shed')
        summaryBits.push('You promised to be under the cap by the end of the season.')
        break
      case 'wc-payroll:defend':
        fx.patienceDelta -= 10
        say('defend')
        summaryBits.push('You kept the payroll over the cap. It cost you patience.')
        break
      case 'wc-rebuild:sanction':
        fx.sanctionRebuild = true
        fx.direction = 'rebuild'
        say('sanction')
        summaryBits.push('He agreed to a rebuild. Veterans can go for picks and prospects, and he won\'t hold the standings against you for a year.')
        break
      case 'wc-rebuild:ride':
        fx.confidenceDelta += 2
        say('ride')
        summaryBits.push('You kept the older group together for one more year.')
        break
      case 'wc-fans:star':
        fx.promises.push({
          kind: 'marqueeName',
          text: 'Acquire a marquee player this season — something the market can sell',
          value: 0,
          dueYear: facts.year,
        })
        say('star')
        summaryBits.push('You promised him a big name this season.')
        break
      case 'wc-fans:wins':
        say('wins')
        summaryBits.push('You told him winning is what sells tickets.')
        break
      case 'wc-invest:scouting':
        say('scouting')
        summaryBits.push('He is paying for two more scouts this season.')
        break
      case 'wc-invest:development':
        say('development')
        summaryBits.push('He is paying for player development this season.')
        break
    }
  }

  // Time in return for the kids, and then a season for the kids: the same promise, so it is written down (and settled) once.
  fx.promises = fx.promises.filter((p, i, all) => all.findIndex((q) => q.kind === p.kind && q.value === p.value) === i)
  fx.summary = summaryBits.join(' ')
  return fx
}

/** Default choices when the GM sends the AGM instead (auto-resolve on sim).
 *  The AGM plays it straight: accept the objective, stay the course, comply
 *  where compliance is mandatory (cap), decline anything ambitious. */
export function defaultChoices(scene: BoardMeetingScene): Record<string, string> {
  const SAFE: Record<string, string> = {
    objective: 'accept',
    direction: 'balance',
    'wc-payroll': 'shed',      // the AGM would never tell the owner "no" on compliance
    'wc-rebuild': 'ride',
    'wc-fans': 'wins',
    'wc-invest': 'development',
  }
  const out: Record<string, string> = {}
  for (const item of scene.agenda) {
    out[item.id] = SAFE[item.id] ?? item.options[item.options.length - 1]!.id
  }
  return out
}

/* ────────────────────────── the End-of-Season Review (M4) ────────────────────────── */

/**
 * The receipts meeting. Same boardroom, same people — but now the season has
 * happened, and the owner reads your September commitments back to you with
 * the verdicts attached. One real choice: how you answer for it.
 */

export interface SeasonReviewFacts {
  year: number
  teamName: string
  owner: { id: string; name: string; faceId?: string; demeanor?: string }
  coach: { id: string; name: string; faceId?: string }
  agm: { id: string; name: string; faceId?: string }
  finalRank: number
  targetRank: number
  mandateText: string
  madePlayoffs: boolean
  wonCup: boolean
  verdict: 'exceeded' | 'met' | 'missed' | 'failed'
  fired: boolean
  /** This season's board-room promises with their verdicts. */
  promises: Array<{ text: string; resolved: 'met' | 'missed' }>
  confidence: number
  patience: number
  /** The record behind a dismissal (gmFiring.ts). Absent on old saves: the
   *  scene falls back to the plain line. Additive. */
  firing?: FiringFacts
}

export function buildSeasonReviewScene(facts: SeasonReviewFacts, rng: Rng): BoardMeetingScene {
  const cast: MeetingSpeaker[] = [
    { id: 'owner', name: facts.owner.name, title: 'Owner', ...(facts.owner.faceId ? { faceId: facts.owner.faceId } : {}) },
    { id: 'coach', name: facts.coach.name, title: 'Head Coach', ...(facts.coach.faceId ? { faceId: facts.coach.faceId } : {}) },
    { id: 'agm', name: facts.agm.name, title: 'Assistant GM', ...(facts.agm.faceId ? { faceId: facts.agm.faceId } : {}) },
  ]
  const voice = ownerVoice(facts.owner.demeanor, rng, facts.year, `${facts.owner.id}|review`)

  const opening: MeetingLine[] = []
  // A dismissal told from the record (gmFiring.ts): the decision, the reason
  // the record supports, September's promises read back, what he leaves
  // behind, the money, and the market. It replaces the verdict opener.
  if (facts.fired && facts.firing) {
    const lines = firingLines(facts.firing, `fire|${facts.year}|${facts.teamName}`)
    const say = (part: string): void => { for (const l of lines) if (l.part === part) opening.push({ speakerId: l.speakerId, text: l.text }) }
    opening.push({ speakerId: 'owner', text: `You know how this ends. The league office has the paperwork. I wanted to tell you across the table, not through a press release.` })
    say('reason')
    for (const p of facts.promises) {
      opening.push({
        speakerId: 'owner',
        text: p.resolved === 'met'
          ? `September, this room, your words: "${p.text}." Delivered. Noted.`
          : `September, this room, your words: "${p.text}." It didn't happen. I keep the minutes.`,
      })
    }
    if (facts.promises.length === 0) say('promise')
    say('credit')
    say('pay')
    say('phone')
  } else if (facts.wonCup) {
    opening.push({ speakerId: 'owner', text: `Sit down — no, actually, stand. Everyone should be standing. We won the whole thing. Whatever was said in September, tonight it's champagne.` })
  } else {
    switch (facts.verdict) {
      case 'exceeded':
        // On the number is what he asked for: "11th, and you came in 11th. I'll have to look at my numbers" beat nothing.
        opening.push({ speakerId: 'owner', text: facts.finalRank < facts.targetRank ? voice.aprilOver(facts.finalRank, facts.targetRank) : `I asked for ${ord(facts.targetRank)} and you finished ${ord(facts.finalRank)}. You did what you said. In this business that's rarer than it should be.` })
        break
      case 'met':
        opening.push({ speakerId: 'owner', text: facts.finalRank <= facts.targetRank ? `I asked for ${ord(facts.targetRank)} and you finished ${ord(facts.finalRank)}. You did what you said. In this business that's rarer than it should be.` : `I asked for ${ord(facts.targetRank)}. You finished ${ord(facts.finalRank)}. That's close enough for me.` })
        break
      case 'missed':
        opening.push({ speakerId: 'owner', text: voice.aprilUnder(facts.finalRank, facts.targetRank) })
        break
      case 'failed':
        opening.push({ speakerId: 'owner', text: `${ord(facts.finalRank)}. The ask was "${facts.mandateText}" We're not going to pretend that's close. Talk.` })
        break
    }
  }
  // The receipts: every promise, quoted, with its verdict.
  if (!(facts.fired && facts.firing)) for (const p of facts.promises) {
    opening.push({
      speakerId: 'owner',
      text: p.resolved === 'met'
        ? `September, this room, your words: "${p.text}." Delivered. Noted.`
        : `September, this room, your words: "${p.text}." It didn't happen. I keep the minutes.`,
    })
  }
  if (facts.promises.length === 0 && !(facts.fired && facts.firing)) {
    opening.push({ speakerId: 'agm', text: `We made him no promises in September. It was only ever about the standings.` })
  }
  if (facts.fired && !facts.firing) {
    opening.push({ speakerId: 'owner', text: `You know how this ends. The league office has the paperwork. I wanted to tell you across the table, not through a press release.` })
  }

  // One agenda item: your answer. Options vary by how the year went.
  const options: MeetingOption[] =
    facts.fired && facts.firing
      ? FIRED_OPTIONS.map((o) => ({ ...o }))
      : facts.verdict === 'exceeded' || facts.wonCup
      ? [
        { id: 'credit', label: 'Share the credit with the room', detail: `Point at the coach, the staff, the players. Costs nothing; the building hears it.` },
        { id: 'leverage', label: `Ask for more backing while you're up`, detail: `Cash in the goodwill: the board extends patience into next season — though the owner notes the ambition.` },
      ]
      : facts.verdict === 'met'
        ? [
          { id: 'steady', label: `"We did what we said we would."`, detail: `Solid, unremarkable, professional. Confidence firms up.` },
          { id: 'raise', label: `"Next year we take the next step."`, detail: `Signal ambition. The board will remember the phrase when September's objective is set.` },
        ]
        : [
          { id: 'own', label: 'Own it', detail: `No excuses, take the year on the chin. Accountability buys back a little trust.` },
          { id: 'defend', label: 'Defend the process', detail: `Argue injuries, growth, the underlying numbers. The owner has heard this speech before — it lands only if he reads the same numbers you do.` },
        ]

  return {
    year: facts.year,
    venue: 'boardroom',
    cast,
    opening,
    agenda: [{
      id: 'answer',
      title: 'Your answer',
      intro: [{ speakerId: 'owner', text: facts.fired ? `Anything you want on the record before we shake hands?` : `So. What do I tell the papers tomorrow?` }],
      options,
    }],
  }
}

export interface SeasonReviewOutcome {
  confidenceDelta: number
  patienceDelta: number
  /** A dismissed GM's last word reaches the league (gmFiring.ts). */
  reputationDelta?: number
  closingLines: MeetingLine[]
  summary: string
}

export function resolveSeasonReview(facts: SeasonReviewFacts, choice: string): SeasonReviewOutcome {
  const out = (what: string, confidenceDelta: number, patienceDelta: number, summary: string): SeasonReviewOutcome =>
    ({ confidenceDelta, patienceDelta, closingLines: [{ speakerId: 'owner', text: ownerSays(what, facts.owner.demeanor, facts.owner.id, facts.year) }], summary })
  if (facts.fired && facts.firing && (choice === 'handshake' || choice === 'speak')) {
    const o = firedOutcome(choice, facts.owner.name)
    return { confidenceDelta: 0, patienceDelta: 0, reputationDelta: o.reputationDelta, closingLines: [{ speakerId: 'owner', text: o.text }], summary: o.summary }
  }
  switch (choice) {
    case 'credit':
      return out(
        'credit',
        2, 0, 'You shared the credit; the building noticed.'
      )
    case 'leverage':
      return out(
        'leverage',
        -1, 8, 'You cashed in the goodwill: the board extends its patience into next season.'
      )
    case 'steady':
      return out(
        'steady',
        3, 0, 'A professional year, closed professionally.'
      )
    case 'raise':
      return out(
        'raise',
        2, 0, `You promised a step forward — expect September's bar to reflect it.`
      )
    case 'own':
      return out(
        'own',
        3, 0, 'You owned the season. It bought back a little trust — not much, but real.'
      )
    case 'defend': {
      const patientOwner = facts.owner.demeanor === 'calm' || facts.owner.demeanor === 'analytical'
      return patientOwner
        ? out(
          'defend2',
          1, 0, 'You defended the process — and this owner, to his credit, actually read the numbers.'
        )
        : out(
          'defend3',
          -2, -4, 'You defended the process; the owner has heard that speech before.'
        )
    }
    default:
      return { confidenceDelta: 0, patienceDelta: 0, closingLines: [], summary: 'The meeting adjourned.' }
  }
}
