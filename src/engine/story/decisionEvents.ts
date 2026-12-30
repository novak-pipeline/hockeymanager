/**
 * The decision-event library — Narrative Engine layer 2
 * (docs/NARRATIVE-ENGINE.md §"Decision events", EXCELLENCE.md B5.5).
 *
 * CK3-shaped: a character-driven SITUATION, 2–4 options with REAL tradeoffs
 * (never an obviously-correct answer), and effects that map to sim levers the
 * engine already has. Events live here as pure data so writing one never
 * touches engine code; the career layer scans triggers and delivers the
 * winner through the existing interaction machinery.
 *
 * Rules every event must satisfy (enforced by tests):
 *  - ≥2 options, and every option costs something real;
 *  - at least one option plants a delayed consequence (a promise or a flag);
 *  - the scene names the player and states WHY it's happening now.
 */
import type { Player } from '@domain'
import type { ResidueKind } from '@engine/career/livingLedger'
import type { Rng } from '@engine/shared/rng'
import { isEligible, type ContentCtx } from './contentEngine'

/** Sim levers an option may pull. All optional; the career layer applies them. */
export interface DecisionEffects {
  /** Morale delta for the subject player. */
  morale?: number
  /** Room-wide morale delta (the locker room is watching). */
  roomMorale?: number
  /** Standing the GM gains/loses with the room's veterans. */
  roomRespect?: number
  /** Write a promise into the LW5 ledger: he'll hold you to it. */
  promise?: 'iceTime' | 'newDeal' | 'exploreTrade' | 'farmTrip'
  /** How an ice-time promise is judged (default: his minutes go up). */
  promiseKeep?: 'minutesUp' | 'holdMinutes' | 'minutesDown' | 'dressed' | 'stays'
  /** Leave a permanent residue flag (the Living Ledger remembers). Shares the
   *  ledger's own union so the two can never drift apart. */
  residue?: ResidueKind
  /** Chance (0–1) the choice leaks to the press as a story. */
  leakChance?: number
  /**
   * An early-extension concession the player's camp will honour for the rest of
   * this season: a multiplier (<1) on his asking price at the extension table.
   *
   * This exists because a scene must never promise an action the engine
   * refuses (Playtest 2026-08-26 §E2). Taking this option opens a REAL
   * extension negotiation at a REAL discount; letting the season end lets it
   * lapse, exactly as the agent said it would.
   */
  extensionDiscount?: number
  /**
   * The concrete thing this option says HAPPENS — the label or the receipt
   * describes it as done. The career layer performs it through the same API the
   * screens use; if the engine refuses (roster full, market closed, no-trade
   * clause…) the receipt is replaced with the refusal, so a blocked action is
   * never silent and a scene never claims something the game did not do
   * (E3 audit, docs/PRESSURE-AND-FIRINGS.md). Enforced by the content-integrity
   * tests in decisionEvents.test.ts.
   */
  act?: DecisionAct
  /**
   * Board confidence, small (the owner and his board hear what you chose).
   * Bounded by DECISION_EFFECT_BOUNDS; the career layer clamps the board to 0–100.
   */
  board?: number
  /** Standing with the beat writer (press rapport, -100..100), small. */
  press?: number
  /**
   * Something this answer leaves in the club's memory, beyond the generic
   * reading of it (a warm answer is remembered as `backedHim`, a cold one as
   * `burnedHim`, the AGM's meeting as `sentToAgm` without being written here).
   * Later scenes condition on these tags and quote the answer back.
   */
  remember?: DecisionMemoryTag
}

/**
 * What the club remembers a GM said in a decision scene. Each tag is also a
 * ctx key (true when this man carries it from an earlier scene), so a callback
 * scene can condition on it and quote the line back with {said} and {when}.
 */
export type DecisionMemoryTag =
  | 'backedHim'
  | 'burnedHim'
  | 'sentToAgm'
  | 'toldTruth'
  | 'ownerPromisedName'
  | 'keptLinemate'
  | 'promisedAdd'

export const DECISION_MEMORY_TAGS: readonly DecisionMemoryTag[] = [
  'backedHim', 'burnedHim', 'sentToAgm', 'toldTruth', 'ownerPromisedName', 'keptLinemate', 'promisedAdd',
]

/** One remembered answer. Persisted in the career snapshot (additive). */
export interface DecisionMemory {
  playerId: string
  eventId: string
  optionId: string
  /** The GM's own line, as the option label put it. */
  said: string
  tags: DecisionMemoryTag[]
  year: number
  /** The day he heard it (the answer). */
  day: number
  /** The day the scene was raised. Optional: older memories lack it. */
  raisedDay?: number
}

/**
 * How far a single answer may move each lever. These are the largest values the
 * first twenty scenes already used (morale 16, room 10, respect 12, leak 0.7);
 * the newer levers are smaller still. A test holds every event to them: the
 * library grows in breadth, never in the size of what one answer can do
 * (docs/LEVER-AUDIT.md: never widen a bound).
 */
export const DECISION_EFFECT_BOUNDS = {
  morale: 16,
  roomMorale: 10,
  roomRespect: 12,
  board: 3,
  press: 8,
  leakChance: 0.7,
} as const

/** The tags an answer leaves, explicit and read from its size. */
export function memoryTagsFor(effects: DecisionEffects, optionId: string): DecisionMemoryTag[] {
  const tags = new Set<DecisionMemoryTag>()
  if (optionId === AGM_OPTION_ID) tags.add('sentToAgm')
  else if ((effects.morale ?? 0) >= 8) tags.add('backedHim')
  else if ((effects.morale ?? 0) <= -10) tags.add('burnedHim')
  if (effects.remember) tags.add(effects.remember)
  return [...tags]
}

/** The actions a scene may perform. Every one has an engine performer. */
export type DecisionAct =
  /** Take him off the healthy-scratch list: he dresses next game. */
  | 'dress'
  /** Clear a MINOR injury against medical advice: he dresses, hurt. */
  | 'playThrough'
  /** Recall him from the farm to the NHL roster. */
  | 'callUp'
  /** Grant the release he asked for: contract terminated, he walks. */
  | 'release'
  /** Move him now for the best offer the league will table. */
  | 'sell'
  /** Take him off the market (trade status: untouchable). */
  | 'untouchable'
  /** Name him the starting goaltender. */
  | 'makeStarter'
  /** Sit the struggling starter: the backup takes the net. */
  | 'benchStarter'
  /** Put him on the first power-play unit. */
  | 'topPowerPlay'
  /** Put him on the trade block (trade status: listed). */
  | 'list'
  /** Send him to the farm club. */
  | 'sendDown'
  /** Take the linemate the scene names ({mate}) off the market. */
  | 'keepMate'
  /** Sit him: he goes on the healthy-scratch list for the next game. */
  | 'scratch'

/** Every act, for exhaustiveness checks in tests. */
export const DECISION_ACTS: readonly DecisionAct[] = [
  'dress', 'playThrough', 'callUp', 'release', 'sell', 'untouchable', 'makeStarter', 'benchStarter', 'topPowerPlay',
  'list', 'sendDown', 'keepMate', 'scratch',
]

export interface DecisionOption {
  id: string
  label: string
  effects: DecisionEffects
  /** What the GM sees after choosing — the receipt. */
  outcome: string
}

/** Who does the talking in a scene. Most dilemmas are the player himself; a few
 *  are brought to you by his agent, the owner, or a reporter. The living phone
 *  reads this to know whose face and voice to put on the call — without it a
 *  beat writer's question came out of the winger's mouth. */
export type SceneSpeaker = 'player' | 'agent' | 'owner' | 'press'

export interface DecisionEvent {
  id: string
  /** Conditions on the ctx the career layer builds (min/max prefixes + equality). */
  conditions?: ContentCtx
  /** Rarity tiebreak when several are eligible; higher wins. */
  weight?: number
  /** The scene. Slots: {name} {last} {age} {gp} {team}. */
  scene: string
  /** Whose voice says the dialogue in `scene`. Defaults to the player. */
  speaker?: SceneSpeaker
  /** Inbox headline that announces the scene. Same slots as `scene`. It must
   *  name whoever actually brings it to you: the owner's call is not "{name}
   *  is waiting in your office". Falls back to `sceneHeadline(speaker)`. */
  headline?: string
  options: DecisionOption[]
}

/** The default headline for a scene with no authored one, by who raises it. */
export function sceneHeadline(ev: Pick<DecisionEvent, 'speaker' | 'headline'>): string {
  if (ev.headline) return ev.headline
  switch (ev.speaker) {
    case 'agent': return `{last}'s agent is on the line`
    case 'owner': return `The owner wants to talk about {last}`
    case 'press': return `A reporter asks about {last}`
    default: return `{name} wants a word`
  }
}

/**
 * The context keys the career runner actually populates — the CONTRACT between
 * authored events and the engine.
 *
 * This exists because a condition on a key the runner never sets fails
 * silently (a missing key can't satisfy min/max or equality), so the event
 * simply never fires: authored content sitting dark, with no error anywhere.
 * A test asserts every event's conditions are a subset of this list, which
 * makes that whole bug class impossible to ship.
 */
export const DECISION_CTX_KEYS = [
  'age',
  'gamesPlayed',
  'scratched',
  'isLeader',
  'roomTension',
  'losingStreak',
  'mediaHeat',
  'nursingInjury',
  'importance',
  'contractYearsRemaining',
  'position',
  'potential',
  'inMinors',
  'formerlyShopped',
  'formerlyDismissed',
  'deadlineWeek',
  'savePct',
  // Percent of the regular season played, 0–100. Gates any scene whose promised
  // action has its own calendar window. A one-year deal can't be extended before
  // January 1, about the halfway mark, so a scene that sells one waits for it.
  'seasonPct',
  // Games the current injury still has to run (0 when healthy). Gates any scene
  // that lets a player PLAY THROUGH it — only a minor knock can be overruled.
  'injuryGames',
  // ── added with the 50-event library (2026-12-21) ──
  // Personality, 1–20 as generated.
  'loyalty',
  'ambition',
  'temperament',
  'professionalism',
  // His morale now, 0–100.
  'morale',
  // Form, the hot/cold modifier (about -5..+5).
  'form',
  // Fatigue, 0–100.
  'fatigue',
  // This season: games, goals, points, penalty minutes.
  'seasonGp',
  'seasonGoals',
  'seasonPoints',
  'seasonPim',
  // Minutes a night he has lost against last season (0 when up or no sample).
  'toiDropMin',
  // 1 = the club's leading scorer this season.
  'teamPointsRank',
  // Goalie: he is the named starter.
  'isStarter',
  // He has a feud in the room.
  'hasFeud',
  // Born outside North America (nationality known and not Canada / United States).
  'overseas',
  // On the trade block / has a no-trade clause.
  'listed',
  'ntc',
  // Cap hit in whole millions.
  'capHitM',
  // Club context: conference place, win streak, board confidence.
  'confRank',
  'winStreak',
  'boardConfidence',
  // A regular linemate ({mate}) is in his last year or on the block.
  'mateAtRisk',
  // Memory: what the GM said to this man in an earlier scene (see DecisionMemoryTag).
  'backedHim',
  'burnedHim',
  'sentToAgm',
  'toldTruth',
  'ownerPromisedName',
  'keptLinemate',
  'promisedAdd',
] as const

/* ────────────────────── the AGM's escape hatch ────────────────────── */

/** Every scene can be handed to the assistant GM; this is that option's id. */
export const AGM_OPTION_ID = 'agm'

/**
 * The "let the AGM handle it" answer, appended to every scanned scene by the
 * runner and applied automatically when a scene sits unanswered. It costs a
 * little (he came to see the general manager and got the assistant), never a
 * promise, a leak or an act: the sensible, forgettable answer. Fun over realism:
 * a GM who delegates is never punished for it beyond a shrug.
 */
export function agmOption(ev: Pick<DecisionEvent, 'id' | 'speaker'>): DecisionOption {
  const pools: Record<SceneSpeaker, string[]> = {
    player: [
      `Your assistant GM took the meeting. {last} got a fair hearing and a promise that it would reach you. He wanted it from you.`,
      `The assistant GM sat down with {last} instead. Sensible answers, nothing promised. {last} noticed whose office it wasn't.`,
      `You sent your assistant GM. He listened, wrote it down and promised nothing, which is what {last} expected to hear from the assistant.`,
    ],
    agent: [
      `Your assistant GM returned the agent's call. Polite, non-committal, nothing on paper. The agent will ask for you next time.`,
      `The assistant GM handled {last}'s agent: thanks for the call, we'll stay in touch. Agents know what that means.`,
    ],
    owner: [
      `Your assistant GM briefed the owner's office. Nothing promised, nothing refused. The owner would rather have heard from you.`,
      `The assistant GM took the owner's call and gave him the club line. He accepted it, and he noticed who wasn't on the phone.`,
    ],
    press: [
      `Your assistant GM gave the reporter the club line and nothing else. It ran in the fourth paragraph.`,
      `The assistant GM handled the question for you. "We don't comment on that" made the notes column and went no further.`,
    ],
  }
  const pool = pools[ev.speaker ?? 'player']
  let h = 0
  for (const ch of ev.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  const owner = ev.speaker === 'owner'
  const press = ev.speaker === 'press'
  return {
    id: AGM_OPTION_ID,
    label: `Let the assistant GM handle it`,
    effects: owner ? { board: -1 } : press ? { press: -1 } : { morale: -3, roomRespect: -1 },
    outcome: pool[h % pool.length]!,
  }
}

/** The options a scanned scene is put to the GM with: the authored ones and the AGM's. */
export function decisionOptions(ev: DecisionEvent): DecisionOption[] {
  return ev.options.some((o) => o.id === AGM_OPTION_ID) ? ev.options : [...ev.options, agmOption(ev)]
}


/* ────────────────────────── the library ────────────────────────── */
/* Seeded with the doc's worked example plus four more; grows toward 50. */

export const DECISION_EVENTS: DecisionEvent[] = [
  {
    id: 'ev.room.healthy-scratch-vet',
    conditions: { minAge: 30, minGamesPlayed: 700, scratched: true },
    weight: 2,
    headline: `{name} wants to know where he stands`,
    scene:
      `{name} closed the office door behind him and didn't sit down. {gp} games in this league, and tonight he's in a suit. ` +
      `"Just tell me straight. Am I done here, or am I in your plans? I've earned the truth either way."`,
    options: [
      {
        id: 'plans',
        label: `"You're in my plans. You dress tomorrow."`,
        effects: { morale: 10, promise: 'iceTime', promiseKeep: 'dressed', roomRespect: 2, act: 'dress' },
        outcome: `He said "good" and hung up. He's in the lineup tomorrow, and the room will be watching whether he stays in it.`,
      },
      {
        id: 'truth',
        label: `"You deserve the truth: we're going younger."`,
        effects: { morale: -8, roomRespect: 6, residue: 'wasScratched' },
        outcome: `It hurt him to hear it. The veterans heard about it by lunch and respected that you told him yourself.`,
      },
      {
        id: 'door',
        label: `"I don't owe minutes to anyone. Door's behind you."`,
        effects: { morale: -14, roomMorale: -4, roomRespect: -10, leakChance: 0.4, residue: 'wasScratched' },
        outcome: `The line went dead. Whether that conversation stays between the two of you is up to him now.`,
      },
    ],
  },
  {
    id: 'ev.room.captain-defends-teammate',
    conditions: { isLeader: true, minRoomTension: 55 },
    weight: 2,
    headline: `Your captain, {last}, asks for five minutes`,
    scene:
      `{name} asked for five minutes and used all of them. "The room's fine. But the guys see how the young ones are getting ` +
      `treated, and they're waiting to see if anyone says anything. So I'm saying something."`,
    options: [
      {
        id: 'back-him',
        label: `Back your captain publicly`,
        effects: { morale: 6, roomMorale: 8, roomRespect: 5, leakChance: 0.3 },
        outcome: `You said his name to the cameras and agreed with him. The players had heard about it before the reporters filed.`,
      },
      {
        id: 'private',
        label: `Agree privately, say nothing publicly`,
        effects: { morale: 3, roomMorale: 3, roomRespect: -2 },
        outcome: `He got what he asked for and none of the credit. He noticed you kept your own name out of it.`,
      },
      {
        id: 'overstep',
        label: `Tell him the letter doesn't make him management`,
        effects: { morale: -10, roomMorale: -6, roomRespect: -8, residue: 'wasDismissed' },
        outcome: `He didn't argue. He'll stop bringing things to you, and his agent will hear about this conversation before you hear about the next problem.`,
      },
    ],
  },
  {
    id: 'ev.medical.play-through-it',
    // maxInjuryGames: "manageable" means a knock the GM can overrule. A torn
    // ligament cannot be played through, so the scene must not offer it.
    conditions: { nursingInjury: true, minImportance: 70, maxInjuryGames: 4 },
    weight: 3,
    headline: `{last} says he can play hurt`,
    scene:
      `The physio's report is careful. {name} is not. "It's manageable. I want to play." The medical staff won't ` +
      `say no outright. They've written "GM's call" at the bottom of the report.`,
    options: [
      {
        id: 'play',
        label: `Let him play. The standings won't wait.`,
        effects: { morale: 8, roomRespect: 3, promise: 'iceTime', promiseKeep: 'dressed', act: 'playThrough' },
        outcome: `He's in. If the knock gets worse, the report with your name at the bottom is still in the trainer's file.`,
      },
      {
        id: 'sit',
        label: `Sit him. The season is long.`,
        effects: { morale: -6, roomMorale: 2, roomRespect: 4 },
        outcome: `He's furious, politely. The trainers were relieved.`,
      },
    ],
  },
  {
    id: 'ev.media.criticized-in-press',
    conditions: { minLosingStreak: 4, minMediaHeat: 50 },
    weight: 2,
    headline: `A column singles out {last}`,
    scene:
      `A columnist wrote that your club has "no identity and no urgency," named {name} as the example, and asked ` +
      `whether the GM has a plan. You have three messages about it. So does he.`,
    options: [
      {
        id: 'defend',
        label: `Defend him publicly, take the shot yourself`,
        effects: { morale: 12, roomMorale: 6, roomRespect: 8, promise: 'iceTime', promiseKeep: 'holdMinutes' },
        outcome: `You put your name where his was, on camera. Tomorrow's column will be about you, and you've tied yourself to his ice time in public.`,
      },
      {
        id: 'silent',
        label: `Say nothing. Let it burn out.`,
        effects: { morale: -4, roomMorale: -2 },
        outcome: `It burned out in four days. He noticed it took four days.`,
      },
      {
        id: 'agree',
        label: `Publicly agree the urgency isn't good enough`,
        effects: { morale: -12, roomMorale: -8, roomRespect: -6, leakChance: 0.5 },
        outcome: `The quote ran with his name next to yours. Every player in the room now knows what you say when a microphone is on.`,
      },
    ],
  },
  {
    id: 'ev.contract.young-star-early-extension',
    // minSeasonPct 50: extension talks are not legal before the turn of the
    // calendar year, and a scene must never offer an action the game refuses.
    conditions: { maxAge: 24, minImportance: 75, contractYearsRemaining: 1, minSeasonPct: 50 },
    weight: 3,
    speaker: 'agent',
    headline: `{last}'s agent offers an early extension`,
    scene:
      `{name}'s agent floated something unusual: sign the extension now, a year early, below what he'll be worth ` +
      `if the season keeps going like this. "He likes it here. That discount has an expiry date, and it's June."`,
    options: [
      {
        id: 'sign-now',
        label: `Take the discount. Open extension talks today.`,
        effects: { morale: 8, promise: 'newDeal', roomRespect: 3, extensionDiscount: 0.87 },
        outcome:
          `His camp will hold the number until the season ends. Open extension talks from his profile. ` +
          `The deal starts next season and counts against next season's cap, not this one. In June the discount is gone.`,
      },
      {
        id: 'wait',
        label: `Wait. Let the season finish and negotiate on facts.`,
        effects: { morale: -6, residue: 'wasShopped' },
        outcome: `A sensible answer, and he heard it as hesitation. His agent made a note of it.`,
      },
      {
        id: 'lowball',
        label: `Counter well below even the discount`,
        effects: { morale: -12, roomRespect: -4, leakChance: 0.35 },
        outcome: `The agent laughed, then stopped laughing. The goodwill he walked in with is gone, and next summer's talks start from here.`,
      },
    ],
  },
  {
    id: 'ev.goalie.pulled-again',
    // savePct is a whole-number percent in the runner's ctx; the old 0.888 could
    // never be met, so this scene had never once fired.
    conditions: { position: 'G', maxSavePct: 88, minGamesPlayed: 20 },
    weight: 2,
    headline: `{last} wants to talk about getting pulled`,
    scene:
      `{name} caught you in the hallway, still in his gear. "Third time this month you've pulled me. ` +
      `I can wear that. But I need to know if you're pulling the goalie or pulling me."`,
    options: [
      {
        id: 'starter',
        label: `"You're my starter. I'll stop pulling you."`,
        effects: { morale: 12, promise: 'iceTime', promiseKeep: 'dressed', roomRespect: -3 },
        outcome: `He straightened up. You've also just taken the hook away from your coach, and the first night it costs a game, the bench will know why.`,
      },
      {
        id: 'earn-it',
        label: `"You're pulled when you're beaten. Same as anyone."`,
        effects: { morale: -6, roomRespect: 7 },
        outcome: `He didn't like it. The skaters who heard about it did: one set of rules for everybody.`,
      },
      {
        id: 'tandem',
        label: `"We're going to a tandem for a while."`,
        effects: { morale: -10, roomMorale: 3, leakChance: 0.3, residue: 'wasDemoted' },
        outcome: `He heard "you're not the starter any more," because that's what it means. His agent will date the end of his run from today.`,
      },
    ],
  },
  {
    id: 'ev.media.trade-block-question',
    conditions: { formerlyShopped: true, minMediaHeat: 55 },
    weight: 3,
    speaker: 'press',
    headline: `A reporter asks if {last} is available`,
    scene:
      `The beat writer skips the small talk. "We hear {name} was available. Is he in your plans, or is he a rental ` +
      `for somebody else?" The recorder is already running.`,
    options: [
      {
        id: 'deny',
        label: `"He's not going anywhere."`,
        effects: { morale: 8, promise: 'iceTime', promiseKeep: 'stays', roomRespect: -5, leakChance: 0.45, act: 'untouchable' },
        outcome: `He'll read that tonight and believe it. So will the GMs you were talking to, and one of them knows you offered him last week.`,
      },
      {
        id: 'honest',
        label: `"I listen on everybody. That's the job."`,
        effects: { morale: -9, roomRespect: 8, residue: 'wasShopped' },
        outcome: `The room respects a GM who doesn't lie to it. {last} still had to explain the headline to his family.`,
      },
      {
        id: 'nocomment',
        label: `"I don't discuss internal conversations."`,
        effects: { morale: -4, roomMorale: -3, leakChance: 0.55 },
        outcome: `By morning somebody with a source in another front office had filled in the blank for you.`,
      },
    ],
  },
  {
    id: 'ev.injury.play-through-it',
    conditions: { nursingInjury: true, minImportance: 70, maxInjuryGames: 8 },
    weight: 3,
    headline: `{last} wants to play through the injury`,
    scene:
      `The physio's report says {name} sits until it heals. {last} says he's playing. "That report is a guess. ` +
      `I've played through worse and you know it."`,
    options: [
      {
        id: 'let-him',
        label: `Let him play. You need the points.`,
        effects: { morale: 8, roomRespect: 5, roomMorale: -2, act: 'playThrough' },
        outcome: `He dressed. The medical staff put their objection in writing and filed it.`,
      },
      {
        id: 'sit-him',
        label: `Sit him. The season is longer than one game.`,
        effects: { morale: -10, roomMorale: 4, promise: 'iceTime', promiseKeep: 'dressed' },
        outcome: `He was furious, and he's protected. When he's healthy he expects his minutes back, and he'll be counting.`,
      },
      {
        id: 'defer',
        label: `Leave it to the medical staff`,
        effects: { morale: -3, roomRespect: -6 },
        outcome: `You didn't decide, so the trainers did. The players noticed you kept your name off it.`,
      },
    ],
  },
  {
    id: 'ev.owner.streak-ultimatum',
    conditions: { minLosingStreak: 6, minMediaHeat: 60 },
    weight: 4,
    speaker: 'owner',
    headline: `The owner calls at 7 a.m.`,
    scene:
      `The owner called at seven in the morning. Six straight losses, and he brought up {name} twice ` +
      `without being asked. "I'm not telling you how to do your job. But I want to hear that somebody is ` +
      `accountable, and I want to hear it today."`,
    options: [
      {
        id: 'coach',
        label: `Put the coach on notice publicly`,
        effects: { roomMorale: -8, roomRespect: -6, leakChance: 0.6, residue: 'wasDismissed' },
        outcome: `The owner is satisfied. Your coach read it at the same time the players did.`,
      },
      {
        id: 'own-it',
        label: `"It's on me. I built this roster."`,
        // Costs standing with the owner rather than the room, so it reads as a
        // real trade rather than the obviously-correct answer.
        effects: { roomMorale: 6, roomRespect: 10, leakChance: 0.35 },
        outcome: `The quote ran by lunchtime and the room got some air. The owner took note of whose name was on it.`,
      },
      {
        id: 'shake',
        label: `Promise changes to the lineup`,
        effects: { roomMorale: -4, roomRespect: -2 },
        outcome: `You bought a week. Every player in the room spent the afternoon wondering if he's one of the changes.`,
      },
    ],
  },
  {
    id: 'ev.deadline.rental-honesty',
    conditions: { deadlineWeek: true, maxContractYearsRemaining: 1, minImportance: 60 },
    weight: 4,
    headline: `{last} asks if he'll finish the year here`,
    scene:
      `The deadline is days away. {name} is on an expiring deal, and he's asked you ` +
      `straight out: "Am I finishing the year here?"`,
    options: [
      {
        id: 'commit',
        label: `"You finish it here. My word."`,
        effects: { morale: 14, promise: 'newDeal', roomRespect: 4, act: 'untouchable' },
        outcome: `He believed you. He's off the market now, and so is the best trade chip you had this week.`,
      },
      {
        id: 'honest',
        label: `"I can't promise that. You've earned honesty."`,
        effects: { morale: -7, roomRespect: 9, residue: 'wasShopped' },
        outcome: `He thanked you. He played the next two nights like a man auditioning for every other team in the league.`,
      },
      {
        id: 'dodge',
        label: `"Let's talk after the deadline."`,
        effects: { morale: -11, roomMorale: -4, leakChance: 0.4 },
        outcome: `He heard "you're available." So did everyone he told.`,
      },
    ],
  },
  {
    id: 'ev.minors.buried-veteran',
    conditions: { inMinors: true, minAge: 28, minGamesPlayed: 300 },
    weight: 2,
    headline: `{name} asks for his release`,
    scene:
      `{name} is {age}, has {gp} games on his record, and is riding the bus in the minors. He isn't asking for a call-up. "Just release me. ` +
      `Let me go be useful somewhere. I'm not doing this for another year."`,
    options: [
      {
        id: 'recall',
        label: `Bring him up`,
        effects: { morale: 12, promise: 'iceTime', promiseKeep: 'dressed', roomMorale: -4, act: 'callUp' },
        outcome: `A younger player just lost his spot to a man you'd written off. Now he has to play like it was the right call.`,
      },
      {
        id: 'release',
        label: `Let him go, with thanks`,
        effects: { morale: 5, roomRespect: 7, residue: 'wasDismissed', act: 'release' },
        outcome: `You lost the depth. Every veteran in your system heard that this club lets a man leave on his own terms.`,
      },
      {
        id: 'keep',
        label: `"I need the insurance. You stay."`,
        effects: { morale: -14, roomRespect: -7, leakChance: 0.4 },
        outcome: `He stays, and so does his contract. He'll spend the year in the minors telling anyone who asks how he got there.`,
      },
    ],
  },
]

/**
 * Pick the dilemma to raise, or null for silence.
 *
 * Deliberately NOT the content engine's selector: flavour text must never go
 * silent (it recycles a least-recently-used line), but a DILEMMA that already
 * fired must not be asked again — the same crossroads twice reads as amnesia.
 * So: eligible → strictly unused this season → most specific → seeded tiebreak.
 */
export function pickDecisionEvent(args: {
  ctx: ContentCtx
  rng: Rng
  /** Event ids already fired, with the season they fired in. */
  used: ReadonlyArray<{ variantId: string; year: number }>
  year: number
}): DecisionEvent | null {
  const { ctx, rng, used, year } = args
  const spent = new Set(used.filter((u) => u.year === year).map((u) => u.variantId))
  const eligible = DECISION_EVENTS.filter(
    (e) => !spent.has(e.id) && isEligible({ id: e.id, ...(e.conditions ? { conditions: e.conditions } : {}), text: '' }, ctx)
  )
  if (eligible.length === 0) return null
  const score = (e: DecisionEvent): number =>
    Object.keys(e.conditions ?? {}).length * 10 + (e.weight ?? 1)
  const top = Math.max(...eligible.map(score))
  const best = eligible.filter((e) => score(e) === top)
  return best[rng.int(best.length)] ?? null
}

/* ── wave 2: the deadline, the owner, the crease, the kid, the returnee ── */

DECISION_EVENTS.push(
  {
    id: 'ev.deadline.rental-vs-room',
    conditions: { deadlineWeek: true, minImportance: 72, contractYearsRemaining: 1 },
    weight: 4,
    headline: `Two clubs call about {last}`,
    scene:
      `Two clubs have called about {name} in two days, and the second offer was serious. He's {age}, on an expiring ` +
      `deal, and one of the three best players in your room. The deadline is days away.`,
    options: [
      {
        id: 'sell',
        label: `Take the picks. He was never signing anyway.`,
        effects: { roomMorale: -10, roomRespect: -4, residue: 'wasShopped', leakChance: 0.6, act: 'sell' },
        outcome: `You got the picks. The room watched a good teammate get traded for futures in February, and every player in it did the math on himself.`,
      },
      {
        id: 'keep-run',
        label: `Keep him. We're going for it.`,
        effects: { morale: 10, roomMorale: 8, roomRespect: 6, promise: 'newDeal', act: 'untouchable' },
        outcome: `You told the room this year counts. If it ends in the first round, that's what they'll remember you said.`,
      },
      {
        id: 'extend-now',
        label: `Try to extend him before the deadline`,
        effects: { morale: 6, promise: 'newDeal', leakChance: 0.3 },
        outcome: `You want the player and the asset. His agent now knows how badly you want the deal, and his number just went up.`,
      },
    ],
  },
  {
    id: 'ev.owner.sell-the-fans-a-story',
    conditions: { minLosingStreak: 5, minMediaHeat: 60 },
    weight: 3,
    speaker: 'owner',
    headline: `The owner wants something to announce`,
    scene:
      `The owner's office called before the ticket report reached you. Attendance is down, season-ticket renewals ` +
      `open in three weeks, and he wants "something to announce." Not a plan. An announcement. He brought up ` +
      `{name} without being asked. Twenty minutes later {last} is at your door. Somebody in the building talks.`,
    options: [
      {
        id: 'make-a-move',
        label: `Give him a move. Trade someone the fans know.`,
        effects: { roomMorale: -8, roomRespect: -6, residue: 'wasShopped', leakChance: 0.5, act: 'sell' },
        outcome: `He got his headline. You traded a player for three weeks of good press, and the room saw how you'll handle the next losing streak.`,
      },
      {
        id: 'hold-the-line',
        label: `Tell him the plan doesn't change for a renewal window`,
        effects: { roomRespect: 8, roomMorale: 4, leakChance: 0.35 },
        outcome: `You told the man who signs your cheques no, in writing. Expect a columnist to hear there was friction.`,
      },
      {
        id: 'sell-the-kids',
        label: `Offer him the prospects story instead`,
        effects: { morale: -4, roomMorale: 2, promise: 'iceTime' },
        outcome: `You promised the owner young faces in the lineup, which means you've promised those kids ice time too.`,
      },
    ],
  },
  {
    id: 'ev.crease.goalie-controversy',
    conditions: { position: 'G', minImportance: 74, maxSavePct: 89 },
    weight: 3,
    headline: `The crease question reaches your office`,
    scene:
      `{name} is under .900 for the season, and your backup has been the better goalie for a month. ` +
      `{last} hasn't asked for a night off. The goalie coach says he's "stopped sleeping."`,
    options: [
      {
        id: 'ride-him',
        label: `He's the starter. He plays through it.`,
        effects: { morale: 4, roomMorale: -4, promise: 'iceTime', promiseKeep: 'dressed', act: 'makeStarter' },
        outcome: `He's your starter, in public and on the lineup card. If the slide continues, any change now will look like panic.`,
      },
      {
        id: 'split',
        label: `Split the net until someone takes it`,
        effects: { morale: -8, roomMorale: 4, roomRespect: 4 },
        outcome: `You told a starting goalie he's in a competition. His agent will call before the week is out.`,
      },
      {
        id: 'bench-him',
        label: `Sit him. Let the backup run with it.`,
        effects: { morale: -14, roomMorale: 2, residue: 'wasScratched', leakChance: 0.45, act: 'benchStarter' },
        outcome: `A benched starter is a story by the next morning skate. You'll know in a month whether you saved his season or ended his time here.`,
      },
    ],
  },
  {
    id: 'ev.prospect.rush-or-ripen',
    conditions: { maxAge: 20, minPotential: 82, inMinors: true },
    weight: 3,
    headline: `Your staff are split on {last}`,
    scene:
      `{name} is {age} and has nothing left to prove where he is. Your development staff want another half-season of ` +
      `big minutes in the minors. Your coach wants him tomorrow. His agent has started saying "clear runway." ` +
      `{last} put it his own way: "I've done what you asked down here. Tell me what's left."`,
    options: [
      {
        id: 'call-up',
        label: `Bring him up now, top-nine minutes`,
        effects: { morale: 10, roomMorale: -3, promise: 'iceTime', act: 'callUp' },
        outcome: `He's up, and you've promised him top-nine minutes. If he ends up in the press box, his camp will say you wasted a year of him.`,
      },
      {
        id: 'ripen',
        label: `Leave him down. He plays every situation there.`,
        effects: { morale: -8, roomRespect: 4 },
        outcome: `Right for his development, and he took it as a door that didn't open. His camp is counting the games.`,
      },
    ],
  },
  {
    id: 'ev.room.returning-face',
    conditions: { formerlyShopped: true, minImportance: 70, maxContractYearsRemaining: 1 },
    weight: 5,
    headline: `{last} wants to talk about next year`,
    scene:
      `{name} asked for the meeting himself this time. He's played well since you shopped him, said nothing publicly, ` +
      `and wants to talk about next year while he still has leverage. "I'd like to stay. I'd like to know you want that too."`,
    options: [
      {
        id: 'commit',
        label: `Tell him plainly: you want him here`,
        effects: { morale: 14, roomRespect: 6, promise: 'newDeal' },
        outcome: `He'll hold you to the deal that conversation implied. Until it's signed, the room is watching whether your word survives a negotiation.`,
      },
      {
        id: 'noncommittal',
        label: `"Let's see where we are in the summer."`,
        effects: { morale: -10, residue: 'wasShopped', leakChance: 0.3 },
        outcome: `That's the second time he's heard he might be available. He'll take meetings this summer, and not only with you.`,
      },
      {
        id: 'honest-rebuild',
        label: `Be straight: the club is going younger`,
        effects: { morale: -6, roomRespect: 10, residue: 'wasShopped' },
        outcome: `He thanked you and meant it. Then he called his agent to start looking.`,
      },
    ],
  },
)

/* ── wave 3: the room's politics, the aging contract, the tanking question ── */

DECISION_EVENTS.push(
  {
    id: 'ev.room.dismissed-leader-returns',
    conditions: { formerlyDismissed: true, minImportance: 68 },
    weight: 5,
    headline: `{last} brings you a problem, again`,
    scene:
      `{name} hasn't brought you a room problem since the last time you waved him off. He's bringing you one now, and he ` +
      `opened with it: "I know how this went before. I'm telling you anyway, because somebody has to."`,
    options: [
      {
        id: 'listen-properly',
        label: `Hear him out fully this time`,
        // U: this used to file an ice-time promise ("Hear him out fully this
        // time" in the ledger, with nothing to keep). Acting on his word is done
        // on the spot; the price is the men who didn't agree with him.
        effects: { morale: 12, roomMorale: -2, roomRespect: 6 },
        outcome: `You let him finish, then did what he asked. Not everyone in the room agreed with him, and a couple of them noticed whose word moved you.`,
      },
      {
        id: 'polite-nothing',
        label: `Thank him, do nothing`,
        effects: { morale: -8, roomMorale: -4, residue: 'wasDismissed' },
        outcome: `He won't be back a third time, and the room will hear why from him.`,
      },
      {
        id: 'own-it',
        label: `Admit you got it wrong last time`,
        effects: { morale: 10, roomRespect: 12, roomMorale: 4, leakChance: 0.25 },
        outcome: `GMs don't apologize often, and he knew it. If it gets out of the room, it'll be told as weakness by people who weren't there.`,
      },
    ],
  },
  {
    id: 'ev.contract.aging-vet-final-year',
    conditions: { minAge: 33, minGamesPlayed: 600, contractYearsRemaining: 1 },
    weight: 4,
    headline: `{last}, {age}, asks about his future`,
    scene:
      `{name} is {age}, in the last year of his deal, and asked you directly: "Do I finish here, or do I start ` +
      `making other plans? I'm not asking for a number today. I'm asking whether there's a conversation to have."`,
    options: [
      {
        id: 'finish-here',
        label: `"You finish here."`,
        effects: { morale: 16, roomMorale: 8, roomRespect: 6, promise: 'newDeal' },
        outcome: `You promised a {age}-year-old his last contract. If he slows down faster than you expect, you'll be choosing between your word and your cap sheet in public.`,
      },
      {
        id: 'earn-it',
        label: `"Play like you have been and we'll talk in March."`,
        effects: { morale: -4, roomRespect: 4 },
        outcome: `He heard the "if." He'll play the rest of the season like every game is a tryout.`,
      },
      {
        id: 'make-plans',
        label: `"Make other plans."`,
        effects: { morale: -16, roomMorale: -8, residue: 'wasShopped', leakChance: 0.4 },
        outcome: `He thanked you flatly and called his agent that night. The room will hear his version first.`,
      },
    ],
  },
  {
    id: 'ev.room.kid-takes-the-vets-minutes',
    conditions: { maxAge: 23, minPotential: 84, minRoomTension: 50 },
    weight: 4,
    headline: `Your coach wants {last} on PP1`,
    scene:
      `Your coach wants {name} on the top power-play unit. Those minutes belong to a veteran who's been ` +
      `here longer than you have, is playing fine, and will notice within one game.`,
    options: [
      {
        id: 'promote-kid',
        label: `Give the kid the minutes`,
        effects: { morale: 12, roomMorale: -6, roomRespect: -3, promise: 'iceTime', act: 'topPowerPlay' },
        outcome: `The right hockey call. You'll pay for it in the room, and you've promised the kid minutes you took from someone else.`,
      },
      {
        id: 'keep-vet',
        label: `Leave the unit alone`,
        effects: { morale: -10, roomMorale: 4, residue: 'wasScratched' },
        outcome: `Seniority held. The kid didn't argue. His agent started keeping track of his ice time.`,
      },
      {
        id: 'split-it',
        label: `Split the unit and let form decide`,
        effects: { morale: -4, roomMorale: -3, roomRespect: 5 },
        outcome: `Nobody's insulted and nobody's settled. Two players now share one job, and both know it.`,
      },
    ],
  },
  {
    id: 'ev.crease.backup-wants-a-job',
    conditions: { position: 'G', minGamesPlayed: 100, maxImportance: 74 },
    weight: 3,
    headline: `{last} wants a chance to start somewhere`,
    scene:
      `{name} asked for ten minutes and used three. "I'm {age}. I've been a good soldier here. Somewhere out ` +
      `there is a team that needs a starter, and I'd like your blessing to go find it before I'm too old to be one."`,
    options: [
      {
        id: 'help-him',
        label: `Promise to find him a landing spot`,
        effects: { morale: 14, roomRespect: 10, promise: 'exploreTrade' },
        outcome: `You agreed to trade a useful goalie for his sake, not yours. The room noticed. So will your depth chart in March.`,
      },
      {
        id: 'need-you',
        label: `"I need you here. We're not deep enough."`,
        effects: { morale: -10, roomMorale: 2, residue: 'wasDismissed' },
        outcome: `True, and he knows it, and it doesn't help. You kept a backup and cost him a year of trying to be a starter.`,
      },
    ],
  },
  {
    id: 'ev.media.the-tanking-question',
    conditions: { minLosingStreak: 6, minMediaHeat: 80 },
    weight: 5,
    headline: `"Are you trying to win?" {last} wants an answer`,
    scene:
      `The question came on the record, from a reporter who has covered this club for twenty years: "Are you trying to win ` +
      `these games?" You gave an answer. {name} read it on the bus, and now he's in your office holding his phone. ` +
      `"The guys want to know what that means. I told them I'd ask you instead of guessing."`,
    options: [
      {
        id: 'deny-hard',
        label: `"We try to win every night."`,
        effects: { roomMorale: 6, roomRespect: 4, promise: 'iceTime', promiseKeep: 'dressed' },
        outcome: `Now the lineup card has to agree with it. Every kid scratched and every veteran sat will be quoted back to you.`,
      },
      {
        id: 'admit-rebuild',
        label: `Be honest about the rebuild`,
        effects: { roomMorale: -10, roomRespect: 8, leakChance: 0.7 },
        outcome: `You told a room of competitors that this year isn't for them. The fans got a straight answer. The players got one too.`,
      },
      {
        id: 'deflect',
        label: `Deflect to "process" and end the availability`,
        effects: { roomMorale: -4, roomRespect: -6, leakChance: 0.4 },
        outcome: `Nobody believed it. The players read the same non-answer the reporters did.`,
      },
    ],
  },
)

/* ── wave 4 (2026-12-21): requests, roles, the owner's drive, the room in public ── */

DECISION_EVENTS.push(
  {
    id: 'ev.room.trade-request',
    // Unhappy, ambitious and not attached to the place: the man who asks out.
    conditions: { maxMorale: 35, minAmbition: 13, maxLoyalty: 9, minAge: 22, minSeasonGp: 10, inMinors: false },
    weight: 4,
    headline: `{name} asks to be traded`,
    scene:
      `{name} didn't bring his agent and didn't need one. "I want a trade. I'm {age}, I'm not getting what I need here, ` +
      `and I'd rather you heard it from me than read it." He has {pts} points in {sgp} games this season.`,
    options: [
      {
        id: 'find-a-home',
        label: `"I'll find you a fit. Give me until the deadline."`,
        effects: { morale: 8, roomRespect: 4, promise: 'exploreTrade' },
        outcome: `He thanked you for it. You've promised to move a roster player on his timetable, and the deadline is the date he'll hold you to.`,
      },
      {
        id: 'block',
        label: `Put him on the block, say nothing`,
        effects: { morale: -4, roomMorale: -3, leakChance: 0.45, residue: 'wasShopped', act: 'list' },
        outcome: `He's listed. Every club that calls will know he asked out, and the asking price drops the day that leaks.`,
      },
      {
        id: 'play-out',
        label: `"You're under contract. Play your way into a better role."`,
        effects: { morale: -10, roomRespect: 5, residue: 'wasDismissed', leakChance: 0.3 },
        outcome: `He hung up without a word. The veterans liked that you didn't fold. {last} will be the first name in the room if this goes badly.`,
      },
    ],
  },
  {
    id: 'ev.room.role-truth',
    // A veteran losing minutes: three or more a night against last season.
    conditions: { minAge: 30, minGamesPlayed: 500, minToiDropMin: 3, minSeasonGp: 15, scratched: false, inMinors: false },
    weight: 3,
    headline: `{last} wants to know what his role is`,
    scene:
      `{name} has lost {toi} minutes a night from last season and nobody has told him why. "I can count. I just want ` +
      `somebody to say it. Am I a fourth-liner now, or is this a slump you're riding out?"`,
    options: [
      {
        id: 'riding-it-out',
        label: `"It's a slump. The minutes come back when you're going."`,
        effects: { morale: 8, promise: 'iceTime' },
        outcome: `He'll watch the time-on-ice sheet every night for the next five weeks. So will his agent.`,
      },
      {
        id: 'new-role',
        label: `"You're a fourth-liner and a penalty killer now. Own it."`,
        effects: { morale: -8, roomRespect: 8, remember: 'toldTruth' },
        outcome: `He didn't argue with it. Veterans tell each other which GMs say it straight, and {last} will tell them you did.`,
      },
      {
        id: 'coach-call',
        label: `"That's the coach's call. Take it up with him."`,
        effects: { morale: -6, roomRespect: -5, leakChance: 0.25, residue: 'wasDismissed' },
        outcome: `He went to the coach. The coach sent him back to you. {last} now thinks nobody in the building will give him an answer.`,
      },
    ],
  },
  {
    id: 'ev.owner.big-name-ticket-drive',
    // Out of a playoff place in the second half, with renewals coming.
    conditions: { teamPointsRank: 1, minConfRank: 9, minSeasonPct: 55, maxSeasonPct: 80, inMinors: false },
    weight: 4,
    speaker: 'owner',
    headline: `The owner wants a name for the renewal drive`,
    scene:
      `Season-ticket renewals go out this spring and the club is {rank} in the {table}. The owner put it simply: ` +
      `"People renew for {name} and one other name they've heard of. Get me the other name before the deadline."`,
    options: [
      {
        id: 'promise-name',
        label: `Promise him a name before the deadline`,
        effects: { board: 3, roomMorale: 3, remember: 'ownerPromisedName' },
        outcome: `The owner wrote it down. If the deadline passes without a name, he'll have the note in front of him when he calls.`,
      },
      {
        id: 'no-rental',
        label: `"A rental for a ticket drive costs us a first. No."`,
        effects: { board: -3, roomRespect: 6 },
        outcome: `He heard you out and didn't like it. The board meeting minutes will say the GM declined to add.`,
      },
      {
        id: 'sell-the-star',
        label: `Pitch the drive around {last} and the kids instead`,
        effects: { board: -1, morale: 6, press: 2, roomMorale: -2 },
        outcome: `Marketing has a new poster with {last} on it. The owner agreed to try it for one renewal cycle and not two.`,
      },
    ],
  },
  {
    id: 'ev.media.room-incident-public',
    // A feud, a tense room and a short fuse: the one that ends up in print.
    conditions: { hasFeud: true, minRoomTension: 50, maxTemperament: 8, inMinors: false },
    weight: 4,
    speaker: 'press',
    headline: `A reporter asks about {last} and a teammate`,
    scene:
      `The beat writer has two sources saying {name} and a teammate had to be separated after practice. ` +
      `"I'm running it tonight. Is there anything you want in the story, or do I write 'the club declined to comment'?"`,
    options: [
      {
        id: 'confirm-handle',
        label: `"It happened, it's handled, it stays in the room."`,
        effects: { morale: -4, roomMorale: 3, press: 4, residue: 'wasDismissed' },
        outcome: `It ran as a short item, with your quote doing the work. {last} knows you confirmed it.`,
      },
      {
        id: 'deny',
        label: `"Nothing happened. Healthy competition."`,
        effects: { morale: 4, press: -6, leakChance: 0.6 },
        outcome: `The writer has two sources and now has your denial on the record too. If a third talks, you're the story.`,
      },
      {
        id: 'discipline',
        label: `"We've dealt with it. He'll sit a game."`,
        effects: { morale: -12, roomRespect: 7, press: 3, residue: 'wasScratched' },
        outcome: `You named the consequence before the story ran. {last} found out from his phone.`,
      },
    ],
  },
  {
    id: 'ev.family.closer-to-home',
    conditions: { overseas: true, minAge: 27, maxMorale: 55, maxContractYearsRemaining: 2, inMinors: false },
    weight: 3,
    speaker: 'agent',
    headline: `{last}'s agent says the family wants to go home`,
    scene:
      `{name}'s agent called about the family, not the money. His wife and kids are a long way from {nation}, ` +
      `the winter has been hard on them, and {last} has started saying he'd like to finish his career closer to home. ` +
      `"He won't ask for a trade. I'm asking whether you'd hear one."`,
    options: [
      {
        id: 'hear-it',
        label: `"Tell him I'll look. Quietly."`,
        effects: { morale: 10, roomRespect: 3, promise: 'exploreTrade' },
        outcome: `The agent thanked you and will be calling clubs within the week. You've agreed to move a player you didn't want to move.`,
      },
      {
        id: 'help-family',
        label: `"Let's make it work here. The club will help the family."`,
        effects: { morale: 6, board: -1, roomMorale: 2, remember: 'backedHim' },
        outcome: `The club's people are finding the family a school and a flight home at the break. It's a fix for this winter, and he knows it.`,
      },
      {
        id: 'contract',
        label: `"He signed here. He plays here."`,
        effects: { morale: -12, residue: 'wasDismissed', leakChance: 0.3 },
        outcome: `The agent said he understood. In the summer {last} will be in a different conversation, and not with you.`,
      },
    ],
  },
  {
    id: 'ev.deadline.rival-wants-prospect',
    // A rival GM's call, told without his voice (the phone stays silent).
    conditions: { deadlineWeek: true, maxAge: 22, minPotential: 80, inMinors: false },
    weight: 4,
    headline: `A rival GM calls about {last}`,
    scene:
      `Two days before the deadline a rival GM called with a real offer for {name}, {age}: a roster player who helps ` +
      `you this spring and a pick. He made it clear he would not be calling back with a better one, and that the offer ` +
      `goes to another club at midnight.`,
    options: [
      {
        id: 'sell',
        label: `Take the best offer on the table for {last}`,
        effects: { roomMorale: 4, board: 2, residue: 'wasShopped', act: 'sell' },
        outcome: `The room gets help for the run. The development staff lost the best kid they had.`,
      },
      {
        id: 'untouchable',
        label: `"He isn't available. To anyone."`,
        effects: { morale: 8, roomMorale: -2, act: 'untouchable', remember: 'backedHim' },
        outcome: `He's off the market and he'll hear about it. Your veterans heard that the GM turned down help for the run.`,
      },
      {
        id: 'counter',
        label: `Counter high and let him walk away`,
        effects: { morale: -3, leakChance: 0.5, residue: 'wasShopped' },
        outcome: `He walked away. The kid's camp found out you listened, and that you set a price.`,
      },
    ],
  },
  {
    id: 'ev.room.star-wants-linemate',
    // His regular linemate is expiring or on the block.
    conditions: { maxTeamPointsRank: 2, mateAtRisk: true, minSeasonGp: 20, inMinors: false },
    weight: 4,
    headline: `{last} asks you to keep {mate}`,
    scene:
      `{name} has {pts} points this season, most of them with {mate} on his line, and he's heard {mate} might be moved. ` +
      `"I'm not telling you how to do your job. I'm telling you who I play with. Keep him."`,
    options: [
      {
        id: 'keep-mate',
        label: `"{mate} stays."`,
        effects: { morale: 10, roomMorale: 2, roomRespect: -3, act: 'keepMate', remember: 'keptLinemate' },
        outcome: `{mate} is off the market, and your best player knows he can get a roster move with one conversation.`,
      },
      {
        id: 'no-promises',
        label: `"I'll keep it in mind. No promises."`,
        effects: { morale: -6, residue: 'wasDismissed' },
        outcome: `He heard "no." If {mate} goes, {last} will remember that he asked first.`,
      },
      {
        id: 'business',
        label: `"I build the roster. You make whoever's there better."`,
        effects: { morale: -10, roomRespect: 6, leakChance: 0.2 },
        outcome: `It's the job, said plainly. Your best player now knows where the line is, and he doesn't like where you drew it.`,
      },
    ],
  },
  {
    id: 'ev.crease.backup-wants-starts',
    // A backup outplaying his playing time.
    conditions: { position: 'G', isStarter: false, minSavePct: 91, minSeasonGp: 8, inMinors: false },
    weight: 3,
    headline: `{last} wants more starts`,
    scene:
      `{name} has played {sgp} games and stopped better than nine shots in ten. He knocked on the door frame and ` +
      `kept it short: "I'm not asking for the net. I'm asking for more than one start every couple of weeks."`,
    options: [
      {
        id: 'more-starts',
        label: `"You'll get more starts."`,
        effects: { morale: 10, promise: 'iceTime' },
        outcome: `He'll count them. So will your starter, who'll notice his own number going down before anyone tells him.`,
      },
      {
        id: 'take-the-net',
        label: `Give him the net`,
        effects: { morale: 14, roomMorale: -3, leakChance: 0.35, act: 'makeStarter' },
        outcome: `He's your starter. Your old starter found out from the goalie coach, and his agent will call by the weekend.`,
      },
      {
        id: 'backup-job',
        label: `"You're the backup. Be ready when you're called."`,
        effects: { morale: -8, roomRespect: 3, residue: 'wasDemoted' },
        outcome: `He said "understood" and nothing else. Backups with numbers like his go looking for starting jobs in July.`,
      },
    ],
  },
  {
    id: 'ev.room.kid-wants-to-play-down',
    // A young man on the NHL roster who keeps sitting: he'd rather play.
    conditions: { maxAge: 22, scratched: true, inMinors: false, maxGamesPlayed: 120, minSeasonGp: 3 },
    weight: 3,
    headline: `{last} would rather play in the minors`,
    scene:
      `{name} is {age}, has dressed for {sgp} games this season and watched the rest from the press box. ` +
      `"I'm not complaining about being here. I'd just rather play twenty minutes down there than practise up here."`,
    options: [
      {
        id: 'send-down',
        label: `Send him down to play`,
        effects: { morale: 6, roomRespect: 3, roomMorale: -1, remember: 'backedHim', act: 'sendDown' },
        outcome: `He's on the farm with a top-six job. He took it as the call he wanted, and your spare forward is now somebody else.`,
      },
      {
        id: 'stay',
        label: `"You learn more practising up here. You stay."`,
        effects: { morale: -6, promise: 'iceTime', promiseKeep: 'stays' },
        outcome: `You kept him and promised he'd play. If he's still in the press box in a month, his camp will ask why.`,
      },
      {
        id: 'earn-it',
        label: `"Make it impossible to scratch you."`,
        effects: { morale: -9, residue: 'wasScratched' },
        outcome: `He said OK. He'll be the last off the ice every day this week, and the press box every night anyway.`,
      },
    ],
  },
  {
    id: 'ev.contract.contract-year-ask',
    // A good, not great, man entering the second half of his last year.
    conditions: { contractYearsRemaining: 1, minSeasonPct: 50, minImportance: 64, maxImportance: 74, minAmbition: 11, inMinors: false },
    weight: 3,
    speaker: 'agent',
    headline: `{last}'s agent wants an answer before the deadline`,
    scene:
      `{name}'s agent was polite and specific. {last} is in the last year of a deal at {capHit}, he's {age}, and ` +
      `he wants to know before the deadline whether the club wants him back. "If there's a number, he'll listen. ` +
      `If there isn't, he'd like to know where he's playing in March."`,
    options: [
      {
        id: 'open-talks',
        label: `Open extension talks now`,
        effects: { morale: 8, promise: 'newDeal', extensionDiscount: 0.95 },
        outcome: `His camp will hold a fair number until the season ends. Open talks from his profile; the deal would start next season.`,
      },
      {
        id: 'after-season',
        label: `"We'll talk after the season."`,
        effects: { morale: -6, residue: 'wasShopped' },
        outcome: `The agent took that as a no and will tell his client so. {last} becomes a deadline name whether you list him or not.`,
      },
      {
        id: 'list',
        label: `Tell the agent you'll hear offers`,
        effects: { morale: -8, roomRespect: 3, residue: 'wasShopped', act: 'list' },
        outcome: `He's on the block, and his agent will help you move him to a club that wants to pay him.`,
      },
    ],
  },
)

/* ── wave 5 (2026-12-21): the press, the deadline room, discipline, the owner's face ── */

DECISION_EVENTS.push(
  {
    id: 'ev.media.feature-request',
    // A winning run and the club's leading scorer: the national outlets call.
    conditions: { minWinStreak: 5, teamPointsRank: 1, minSeasonGp: 15, inMinors: false },
    weight: 3,
    speaker: 'press',
    headline: `A national outlet wants a week with {last}`,
    scene:
      `The club is on a winning streak and {name} leads it with {pts} points. A national outlet wants a feature: a day at ` +
      `his house, cameras at practice, a sit-down after a game. {last} has told the media staff he'd like ` +
      `to do it. "He's in if you are. We'd want to start this week, while he's still hot."`,
    options: [
      {
        id: 'open-doors',
        label: `Open the doors`,
        effects: { press: 5, morale: 4, roomMorale: -3 },
        outcome: `The crew is in the building for a week. The writers love you for it. Some of the room would rather not have a camera in the corner of the dressing room in the middle of a streak.`,
      },
      {
        id: 'one-sitdown',
        label: `One interview, no cameras in the room`,
        effects: { press: 1, morale: -2, roomRespect: 3 },
        outcome: `They got their sit-down and nothing else. {last} did the interview and said the right things about his teammates.`,
      },
      {
        id: 'not-now',
        label: `"After the season."`,
        effects: { press: -5, morale: -6, roomRespect: 4, residue: 'wasDismissed' },
        outcome: `The outlet will run something anyway, without access. {last} wanted this one, and he heard that the GM said no.`,
      },
    ],
  },
  {
    id: 'ev.room.captain-deadline-question',
    conditions: { isLeader: true, deadlineWeek: true, inMinors: false },
    weight: 4,
    headline: `Your captain asks what the deadline means for the room`,
    scene:
      `{name} caught you after the morning skate. The deadline is days away and the room has been reading the same ` +
      `rumours you have. "I don't need names. I need to know if we're adding, standing pat or selling, so I know what to tell them."`,
    options: [
      {
        id: 'adding',
        label: `"We're adding. Tell them that."`,
        effects: { morale: 6, roomMorale: 6, remember: 'promisedAdd' },
        outcome: `He'll walk into the room with your word on it. If the deadline passes and nobody new walks in, he's the one they'll ask.`,
      },
      {
        id: 'stand-pat',
        label: `"We're going with this group."`,
        effects: { roomMorale: -3, roomRespect: 4, morale: 2 },
        outcome: `Not what some of them wanted, and they'll respect that you didn't dress it up. {last} delivered it word for word.`,
      },
      {
        id: 'not-yours',
        label: `"That's management's business. Play the games."`,
        effects: { morale: -8, roomMorale: -4, residue: 'wasDismissed' },
        outcome: `He said "fair enough" and meant the opposite. He won't be the one who calms the room this week.`,
      },
    ],
  },
  {
    id: 'ev.injury.wants-to-travel',
    // Out long term, and wants to stay part of the group.
    conditions: { nursingInjury: true, minInjuryGames: 15, minAge: 25, inMinors: false },
    weight: 3,
    headline: `{last} wants to travel with the team while he's hurt`,
    scene:
      `{name} is out for weeks and has spent them in the training room while the team is on the road. He asked to travel ` +
      `with the group on the next trip. "I can rehab in a hotel gym. I can't watch another one from my couch."`,
    options: [
      {
        id: 'travel',
        label: `Put him on the plane`,
        effects: { morale: 8, roomMorale: 3, board: -1 },
        outcome: `He's on the trip, with a trainer and a rehab schedule. The bill goes to the owner, and the room has its man back on the bus.`,
      },
      {
        id: 'stay-home',
        label: `"Rehab here, where the equipment is."`,
        effects: { morale: -6, roomRespect: 2, residue: 'wasDismissed' },
        outcome: `The medical staff agreed with you. {last} watched the next road game from his couch, and said so to anyone who called.`,
      },
    ],
  },
  {
    id: 'ev.discipline.penalties',
    // Too many minutes in the box from a short fuse.
    conditions: { minSeasonPim: 40, maxTemperament: 8, minSeasonGp: 15, inMinors: false },
    weight: 3,
    headline: `The coach wants to sit {last} for his penalties`,
    scene:
      `{name} has {pim} penalty minutes in {sgp} games, and your coach thinks too many of them were temper, not hockey. He wants to ` +
      `sit him for a game to make the point. {last} heard about it and came to see you first. ` +
      `"If I'm sitting, I want to hear it from you, not find it on the lineup board."`,
    options: [
      {
        id: 'sit',
        label: `Back the coach. He sits one.`,
        effects: { morale: -10, roomRespect: 6, residue: 'wasScratched', act: 'scratch' },
        outcome: `The coach got his point made and the room saw management back him. {last} will be on his best behaviour, for a while.`,
      },
      {
        id: 'talk',
        label: `Talk to him instead. One more chance.`,
        effects: { morale: 4, roomRespect: -3, promise: 'iceTime', promiseKeep: 'dressed' },
        outcome: `He promised to stay out of the scrums. You've told your coach no, and promised the player his minutes. Both will remember.`,
      },
      {
        id: 'edge',
        label: `"His edge is why he's here."`,
        effects: { morale: 8, roomRespect: -5, leakChance: 0.25, remember: 'backedHim' },
        outcome: `{last} hung up ten feet tall. Your coach is wondering who runs the bench.`,
      },
    ],
  },
  {
    id: 'ev.contract.ntc-waive-offer',
    // A veteran with a no-trade, on a club out of a playoff place, at the deadline.
    conditions: { ntc: true, minAge: 30, deadlineWeek: true, minConfRank: 9, inMinors: false },
    weight: 4,
    speaker: 'agent',
    headline: `{last}'s agent says he would waive for a contender`,
    scene:
      `{name}'s agent called the week of the deadline. The club is {rank} in the {table}, {last} is {age} and has a ` +
      `no-trade clause, and he'd waive it for the right contender. "He's not demanding anything. He'd like one more real run."`,
    options: [
      {
        id: 'list',
        label: `Take the list and put him on the block`,
        effects: { morale: 6, roomMorale: -4, residue: 'wasShopped', act: 'list' },
        outcome: `He's on the block with the agent's list of clubs attached. The room knows its veteran is going, and so does every club that calls.`,
      },
      {
        id: 'stays',
        label: `"He's part of what we're building."`,
        effects: { morale: -6, roomRespect: 4, act: 'untouchable' },
        outcome: `He's off the market. {last} wanted a run, and he'll spend the spring on a club that isn't making one.`,
      },
      {
        id: 'summer',
        label: `"Not now. We'll find him a fit in the summer."`,
        effects: { morale: -3, promise: 'exploreTrade' },
        outcome: `The agent took it as a promise, because it was one. He'll call in June with the same list.`,
      },
    ],
  },
  {
    id: 'ev.room.vet-mentor',
    // A professional veteran offers to take a young player under his wing.
    conditions: { minAge: 32, minGamesPlayed: 700, minProfessionalism: 14, inMinors: false, scratched: false },
    weight: 2,
    headline: `{last} offers to take a kid under his wing`,
    scene:
      `{name} has {gp} games in this league and asked for one thing: room with the youngest player on the road, and ` +
      `have him at his house for dinner on Sundays. "Somebody did it for me. I'd like to do it for somebody."`,
    options: [
      {
        id: 'yes',
        label: `Pair them up`,
        effects: { morale: 6, roomMorale: 3, roomRespect: -2, remember: 'backedHim' },
        outcome: `The development staff wanted the kid with players his own age, and lost that argument. {last} picked him up for dinner on Sunday.`,
      },
      {
        id: 'staff',
        label: `"Leave it to the development staff."`,
        effects: { morale: -5, roomRespect: 2, residue: 'wasDismissed' },
        outcome: `The staff kept their plan. {last} said he understood, and stopped offering.`,
      },
    ],
  },
  {
    id: 'ev.media.asking-price-leaks',
    // A good player in his last year: his camp's number reaches a reporter.
    conditions: { contractYearsRemaining: 1, minImportance: 70, minSeasonPct: 30, inMinors: false },
    weight: 3,
    speaker: 'press',
    headline: `A reporter has {last}'s asking price`,
    scene:
      `A reporter has a number from {name}'s camp and wants your reaction on the record. {last} is on {capHit} in the last ` +
      `year of his deal. "That's what his side wants. Are you going to pay it?"`,
    options: [
      {
        id: 'get-it-done',
        label: `"We want him here and we'll get it done."`,
        effects: { morale: 8, press: 2, promise: 'newDeal' },
        outcome: `It ran as a commitment, because it was one. His agent now has your quote in every conversation.`,
      },
      {
        id: 'budget',
        label: `"Every club has a budget, including this one."`,
        effects: { morale: -8, press: 3, residue: 'wasShopped' },
        outcome: `The writers liked the candour. {last} read it as the start of his last few months here.`,
      },
      {
        id: 'no-comment',
        label: `"We don't negotiate in the paper."`,
        effects: { morale: -3, press: -2, leakChance: 0.4 },
        outcome: `The story ran with his camp's number and no answer from you. Readers can do that arithmetic themselves.`,
      },
    ],
  },
  {
    id: 'ev.owner.extend-the-face',
    // The owner wants the club's best player signed before he hits the market.
    conditions: { minImportance: 78, contractYearsRemaining: 1, maxTeamPointsRank: 3, minSeasonPct: 50, inMinors: false },
    weight: 4,
    speaker: 'owner',
    headline: `The owner wants {last} signed`,
    scene:
      `The owner doesn't call about contracts, and he called about {name}'s. "He's on every poster we print. ` +
      `I don't want to read about him in July. Tell me he's getting done."`,
    options: [
      {
        id: 'open-talks',
        label: `Open extension talks with his camp now`,
        effects: { board: 2, morale: 6, promise: 'newDeal', extensionDiscount: 0.97 },
        outcome: `His camp will hold a fair number until the season ends; open extension talks from his profile. The owner is expecting a press conference.`,
      },
      {
        id: 'summer',
        label: `"I'll get it done in the summer, on my number."`,
        effects: { board: -2, roomRespect: 2, residue: 'wasShopped' },
        outcome: `The owner said "fine" the way owners say it. {last}'s agent will hear there's no rush on your side.`,
      },
      {
        id: 'price',
        label: `"At his price, I'm not sure we should."`,
        effects: { board: -3, morale: -6, leakChance: 0.3, residue: 'wasShopped' },
        outcome: `The owner went quiet on the line. He'll bring it up at the next board meeting, and so will the papers if it gets out.`,
      },
    ],
  },
  {
    id: 'ev.room.slumping-scorer',
    // A scorer in a cold spell asks what you want from him.
    conditions: { maxForm: -3, minImportance: 70, minSeasonGp: 15, inMinors: false, isStarter: false, maxTeamPointsRank: 12 },
    weight: 3,
    headline: `{last} is fighting it and wants to talk`,
    scene:
      `{name} is in the worst stretch of his season and came in with his own video clips. ` +
      `"I know what it looks like. Tell me what you need from me, and whether I'm keeping my spot."`,
    options: [
      {
        id: 'top-line',
        label: `"You keep your spot. Shoot more."`,
        effects: { morale: 8, roomMorale: -2, promise: 'iceTime', promiseKeep: 'holdMinutes' },
        outcome: `He stays where he is, with your word on it, and he'll be counting his minutes when the coach isn't.`,
      },
      {
        id: 'third-line',
        label: `"Earn your minutes back. Nobody's spot is guaranteed."`,
        effects: { morale: -9, roomRespect: 5, residue: 'wasDemoted' },
        outcome: `He took it without a word. The coach now has your blessing to move him down, and a slump plus a demotion is how players start asking their agents questions.`,
      },
      {
        id: 'two-days',
        label: `"Take two days off the ice. Clear your head."`,
        effects: { morale: 5, roomRespect: -2, remember: 'backedHim' },
        outcome: `He'll skip the optional skates and be back in two days. Some of the veterans think slumps are fixed on the ice, not away from it.`,
      },
    ],
  },
  {
    id: 'ev.contract.bridge-or-long-term',
    // A young player finishing his first deal: bridge or bet long?
    conditions: { maxAge: 23, contractYearsRemaining: 1, minPotential: 78, maxImportance: 74, minSeasonPct: 50, inMinors: false },
    weight: 3,
    speaker: 'agent',
    headline: `{last}'s agent asks: bridge or long-term?`,
    scene:
      `{name}'s agent wants to know which way the club is leaning. {last} is {age}, his deal is up in the summer, ` +
      `and the agent laid it out: "A long deal now and you buy his best years cheap. A bridge and you pay full price later."`,
    options: [
      {
        id: 'long-term',
        label: `Bet on him: open long-term extension talks`,
        effects: { morale: 10, promise: 'newDeal', extensionDiscount: 0.92 },
        outcome: `His camp will hold the long-term number until the season ends; open extension talks from his profile. If he becomes what you think, it's the best deal on your books.`,
      },
      {
        id: 'bridge',
        label: `"A bridge, after the season. Show us more."`,
        effects: { morale: -4, residue: 'wasShopped' },
        outcome: `The agent said fine. Two years from now you'll negotiate with a better player and a bigger number.`,
      },
      {
        id: 'prove-it',
        label: `"He hasn't earned term yet."`,
        effects: { morale: -10, roomRespect: 2, leakChance: 0.3 },
        outcome: `The agent repeated that sentence to his client before he hung up.`,
      },
    ],
  },
)

/* ── wave 6 (2026-12-21): callbacks (what you said comes back) and the room's rituals ── */

DECISION_EVENTS.push(
  {
    id: 'ev.callback.backed-and-delivering',
    // You backed him in an earlier scene, and he's hot now.
    conditions: { backedHim: true, minForm: 2, minSeasonGp: 20, inMinors: false },
    weight: 5,
    speaker: 'press',
    headline: `A reporter asks about {last}'s turnaround`,
    scene:
      `The beat writer has done the reading. He knows that {when} you told {name}: "{said}" Since then {last} has ` +
      `{pts} points this season and has been one of your best players. "Was that you, or was that him?"`,
    options: [
      {
        id: 'all-him',
        label: `"All him. He did the work."`,
        effects: { morale: 6, press: 2, roomRespect: -2, remember: 'backedHim' },
        outcome: `It ran with your quote and his name in the headline. The coaching staff read it too, and noticed their work went unmentioned.`,
      },
      {
        id: 'staff',
        label: `"Credit the coaching staff."`,
        effects: { morale: -3, roomRespect: 4, press: 1 },
        outcome: `The coaches heard it and appreciated it. {last} noticed his own name wasn't in your answer.`,
      },
      {
        id: 'my-call',
        label: `"I believed in him when nobody else did."`,
        effects: { morale: -4, press: 4, roomRespect: -4, leakChance: 0.2 },
        outcome: `Good copy. The room read the GM taking credit for a player's season, and {last} read it twice.`,
      },
    ],
  },
  {
    id: 'ev.callback.burned-agent-returns',
    // You were hard on him in an earlier scene; now his contract is up.
    conditions: { burnedHim: true, contractYearsRemaining: 1, inMinors: false },
    weight: 5,
    speaker: 'agent',
    headline: `{last}'s agent brings up an old conversation`,
    scene:
      `{name}'s agent opened with a quote, and it was yours, said {when}: "{said}" ` +
      `"He hasn't forgotten it. I'm calling to find out whether that's still where the club stands, because his contract is up."`,
    options: [
      {
        id: 'mend',
        label: `"I was hard on him. I'd like him back."`,
        effects: { morale: 10, roomRespect: -2, promise: 'newDeal', remember: 'backedHim' },
        outcome: `The agent said he'd pass it on. You've now promised a new deal to a man you once showed the door, and he'll want the number to say sorry too.`,
      },
      {
        id: 'business',
        label: `"Nothing personal then, nothing personal now."`,
        effects: { morale: -6, roomRespect: 3, residue: 'wasShopped' },
        outcome: `The agent heard a GM who won't chase. {last} will go to market in July with his eyes open.`,
      },
      {
        id: 'list',
        label: `Tell him you'll hear offers before the deadline`,
        effects: { morale: -8, roomMorale: -2, residue: 'wasShopped', act: 'list' },
        outcome: `He's on the block. The agent will help you move him, and he'll tell the next club exactly why.`,
      },
    ],
  },
  {
    id: 'ev.callback.asked-for-you',
    // The last time he came to the office he got your assistant.
    conditions: { sentToAgm: true, inMinors: false },
    weight: 5,
    headline: `{last} asks for you by name this time`,
    scene:
      `{name} came to the office {when} and got your assistant GM. This time he told the receptionist he'd wait. ` +
      `"No offence to him. I wanted to hear it from the guy who makes the decisions. Where do I stand?"`,
    options: [
      {
        id: 'in-plans',
        label: `"You're in my plans. That's from me."`,
        effects: { morale: 10, roomRespect: 2, promise: 'iceTime', promiseKeep: 'dressed' },
        outcome: `He got it from you this time, with a promise attached. He'll judge it by the time-on-ice sheet.`,
      },
      {
        id: 'straight',
        label: `"You're a depth player here. I'd rather you heard it from me."`,
        effects: { morale: -6, roomRespect: 7, remember: 'toldTruth' },
        outcome: `Not what he hoped. He thanked you for the honesty anyway, and the veterans heard you took the meeting yourself.`,
      },
      {
        id: 'apologise',
        label: `"I should have taken the last one. What do you need?"`,
        effects: { morale: 6, roomRespect: 4, roomMorale: -1, remember: 'backedHim' },
        outcome: `He told you, at length. You know more about your fourth line's mood than you did this morning, and you owe him a follow-up.`,
      },
    ],
  },
  {
    id: 'ev.callback.owner-wants-the-name',
    // You promised the owner a name for the renewal drive; the deadline has gone.
    conditions: { ownerPromisedName: true, minSeasonPct: 75, inMinors: false },
    weight: 6,
    speaker: 'owner',
    headline: `The owner asks where the name is`,
    scene:
      `The owner had the note in front of him. You promised him a name {when}, someone to sell next to {name} for the renewal drive. ` +
      `"The deadline came and went. The renewal numbers are on my desk. Tell me what happened."`,
    options: [
      {
        id: 'market',
        label: `"The prices were wrong. I wasn't paying them."`,
        effects: { board: -2, roomRespect: 4 },
        outcome: `The owner accepted the reasoning and not the result. He wrote "GM declined to add" in the margin.`,
      },
      {
        id: 'summer',
        label: `"July. A free agent, and you'll have your name."`,
        effects: { board: 1, morale: -2, remember: 'ownerPromisedName' },
        outcome: `Another promise to the same man. The owner will be at his desk on July 1, and so will the note.`,
      },
      {
        id: 'own-it',
        label: `"I made a promise I couldn't keep. That's on me."`,
        effects: { board: -3, roomRespect: 6, press: 1 },
        outcome: `He respected it and didn't like it. The board will hear the same sentence from him, with your name on it.`,
      },
    ],
  },
  {
    id: 'ev.callback.truth-teller-earns-it',
    // You told a veteran the hard truth about his role, he took it, and he played it.
    conditions: { toldTruth: true, minAge: 29, contractYearsRemaining: 1, minMorale: 50, inMinors: false },
    weight: 5,
    headline: `{last} wants to talk about one more year`,
    scene:
      `{name} remembers what you told him {when}: "{said}" He took it, he played the role, and he hasn't complained once. His contract ` +
      `is up. "I did what you asked. I'd like one more year doing it."`,
    options: [
      {
        id: 'one-more',
        label: `"You earned it. One more year."`,
        effects: { morale: 12, roomRespect: 6, roomMorale: 3, promise: 'newDeal' },
        outcome: `Every role player in the room heard what accepting a hard conversation gets you here. Now the contract has to match the words.`,
      },
      {
        id: 'summer',
        label: `"Let's see where the roster is in the summer."`,
        effects: { morale: -8, roomRespect: -3, residue: 'wasShopped' },
        outcome: `He said OK. He'd done everything you asked, and he heard "maybe." So did the other veterans.`,
      },
    ],
  },
  {
    id: 'ev.crease.starter-wants-to-play',
    // A tired starter and a goalie coach who wants him rested.
    conditions: { position: 'G', isStarter: true, minFatigue: 70, minSeasonGp: 20, inMinors: false },
    weight: 3,
    headline: `{last} doesn't want a night off`,
    scene:
      `The goalie coach wants {name} rested; he's started {sgp} games and the coach can see it in his legs. ` +
      `{last} came straight to you. "I don't need a night off. Starters play."`,
    options: [
      {
        id: 'coach-plan',
        label: `"The goalie coach runs your workload."`,
        effects: { morale: -6, roomRespect: 4, residue: 'wasDismissed' },
        outcome: `He didn't like it and he said so. The goalie coach now knows you'll back his plan, whoever pushes on it.`,
      },
      {
        id: 'ride-him',
        label: `"You're the starter. Play."`,
        effects: { morale: 8, roomRespect: -3, promise: 'iceTime', promiseKeep: 'dressed' },
        outcome: `He'll play, tired. If the save percentage drops in the next month, the goalie coach will remember this meeting.`,
      },
    ],
  },
  {
    id: 'ev.milestone.thousandth-game',
    // Ten games or fewer from a thousand.
    conditions: { minGamesPlayed: 990, maxGamesPlayed: 999, inMinors: false, scratched: false },
    weight: 6,
    headline: `{last} is closing in on 1,000 games`,
    scene:
      `{name} has played {gp} games in this league and his thousandth is days away. He wanted to ask, a little ` +
      `embarrassed, whether his parents could be on the ice for it. "They drove me to every one of the first hundred."`,
    options: [
      {
        id: 'full-night',
        label: `"The club flies the whole family in. Pregame ceremony."`,
        effects: { morale: 12, roomMorale: 4, board: -1, remember: 'backedHim' },
        outcome: `The marketing staff have the night planned to the minute, with his parents at centre ice for the ceremonial faceoff.`,
      },
      {
        id: 'quiet',
        label: `"Of course. Something small, after the game."`,
        effects: { morale: 6, roomMorale: 1, press: -2 },
        outcome: `His parents will be in the dressing room afterwards. The papers will wonder why the club made so little of it.`,
      },
      {
        id: 'later',
        label: `"We do ceremonies at the end of the season."`,
        effects: { morale: -10, roomMorale: -3, residue: 'wasDismissed' },
        outcome: `He said he understood. The thousandth game came and went with an announcement on the scoreboard, and the room noticed.`,
      },
    ],
  },
  {
    id: 'ev.room.captain-out-long',
    // The captain is out for weeks: who carries the C?
    conditions: { isLeader: true, nursingInjury: true, minInjuryGames: 15, inMinors: false },
    weight: 4,
    headline: `{last} asks about the C while he's out`,
    scene:
      `{name} will be out for weeks, and he asked the question before anyone else could. "Do I keep the C while I'm ` +
      `hurt, or do you want somebody wearing it on the ice? I'll be fine either way. I'd rather know."`,
    options: [
      {
        id: 'keep-it',
        label: `"It's yours. The alternates carry it on the ice."`,
        effects: { morale: 8, roomMorale: -1, remember: 'backedHim' },
        outcome: `He keeps the letter and comes to the morning skates in a track suit. The alternates are wearing the A's and doing the captain's job.`,
      },
      {
        id: 'room-decides',
        label: `"Let the room settle it while you're out."`,
        effects: { morale: -4, roomMorale: 3, roomRespect: 2, residue: 'wasDemoted' },
        outcome: `The room will sort it out between the alternates. {last} said he was fine with it, and will be watching who they pick.`,
      },
    ],
  },
  {
    id: 'ev.minors.europe-offer',
    // A depth pro in the minors with a real offer from a European club.
    conditions: { inMinors: true, minAge: 25, maxGamesPlayed: 299, maxPotential: 75 },
    weight: 3,
    speaker: 'agent',
    headline: `{last}'s agent has an offer from Europe`,
    scene:
      `{name}'s agent called with an offer from a European club: a top-six role, more money than his farm salary, and a ` +
      `real chance to be the man somewhere. "He'd need his release. He'd rather leave with your blessing than without it."`,
    options: [
      {
        id: 'release',
        label: `Release him, with thanks`,
        effects: { morale: 8, roomRespect: 5, roomMorale: -1, remember: 'backedHim', act: 'release' },
        outcome: `You lost a body on the farm. The other veterans in your system heard that this club lets a man go when there's a real job waiting.`,
      },
      {
        id: 'look',
        label: `"Give us one call-up first. Bring him up."`,
        effects: { morale: 6, roomMorale: -2, promise: 'iceTime', promiseKeep: 'dressed', act: 'callUp' },
        outcome: `He's up, and the European offer is on hold for a few weeks. If he sits in the press box, he'll be on a plane in the summer.`,
      },
      {
        id: 'depth',
        label: `"We need the depth. He stays."`,
        effects: { morale: -12, roomRespect: -4, residue: 'wasDismissed' },
        outcome: `The agent told the European club no. {last} will spend the winter on the farm knowing what he turned down for you.`,
      },
    ],
  },
  {
    id: 'ev.room.rookie-dinner',
    // A rookie and the oldest bill in hockey.
    conditions: { maxAge: 22, maxGamesPlayed: 82, minSeasonGp: 20, inMinors: false },
    weight: 2,
    speaker: 'agent',
    headline: `{last} has been handed the rookie dinner bill`,
    scene:
      `The veterans took {name} to the rookie dinner on the last road trip and left him the bill, the way it has been done for ` +
      `fifty years. He didn't complain. His agent did. "He won't say a word about it, so I will. He's {age}, he's played {gp} games, and he got the whole bill."`,
    options: [
      {
        id: 'tradition',
        label: `"The room has its traditions. I stay out of them."`,
        effects: { morale: -4, roomRespect: 4, residue: 'wasDismissed' },
        outcome: `{last} paid it. The veterans heard the GM stayed out, which is what they wanted to hear.`,
      },
      {
        id: 'word',
        label: `Have a word with the veterans about the size of the bill`,
        effects: { morale: 4, roomMorale: -3, roomRespect: -2 },
        outcome: `The next dinner will be cheaper. The veterans know who complained, and {last} will hear about it on the bus.`,
      },
      {
        id: 'cover',
        label: `Have the club cover half, quietly`,
        effects: { morale: 6, board: -1, leakChance: 0.3, remember: 'backedHim' },
        outcome: `Half the bill went through the club. If it gets out, the room will think the kid went to management about a dinner.`,
      },
    ],
  },
)

/** Slot fills for a scene/option string. */
export function decisionSlots(
  player: Player,
  gamesPlayed: number,
  teamName: string,
  extra?: Partial<Record<DecisionExtraSlot, string>>
): Record<string, string> {
  const last = player.name.split(' ').slice(-1)[0] ?? player.name
  return {
    name: player.name,
    last,
    age: String(player.age),
    // en-US grouping, not the host locale: "1,287 games".
    gp: gamesPlayed.toLocaleString('en-US'),
    team: teamName,
    ...(extra ?? {}),
  }
}

/**
 * Slots a scene may use beyond the subject's own, filled by the runner from the
 * same facts its conditions read. A scene that uses one must also condition on
 * the fact behind it (a {mate} scene on mateAtRisk, a {said} scene on a memory
 * tag); the slot test checks the pairing.
 */
export type DecisionExtraSlot =
  | 'pts' | 'goals' | 'sgp' | 'pim' | 'capHit' | 'mate' | 'nation' | 'said' | 'when' | 'toi' | 'rank' | 'table'

/** Which ctx condition guarantees each extra slot can be filled. */
export const EXTRA_SLOT_NEEDS: Record<DecisionExtraSlot, readonly string[]> = {
  pts: ['seasonGp'], goals: ['seasonGp'], sgp: ['seasonGp'], pim: ['seasonPim'], capHit: [],
  mate: ['mateAtRisk'], nation: ['overseas'], toi: ['toiDropMin'], rank: ['confRank'], table: ['confRank'],
  said: DECISION_MEMORY_TAGS, when: DECISION_MEMORY_TAGS,
}
