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
  /** games left to his 1,000th, this season's counted */
  'gamesToThousand',
  /** on the first power-play unit as the lines stand */
  'onTopPowerPlay',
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
      `Your assistant GM returned the agent's call. Polite, non-committal, nothing on paper. The agent would rather have talked to you.`,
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
      `{name} closed the door behind him and didn't sit down. He came into the season with {gp} games. Now he's a scratch. "Just tell me straight. Am I done here, or am I in your plans?"`,
    options: [
      {
        id: 'plans',
        label: `"You're in my plans. I'll take you off the scratch list."`,
        effects: { morale: 10, promise: 'iceTime', promiseKeep: 'dressed', roomRespect: 2, act: 'dress' },
        outcome: `He said "good." He's off the scratch list, and he expects to play.`,
      },
      {
        id: 'truth',
        label: `"I can't promise you a spot."`,
        effects: { morale: -8, roomRespect: 6, residue: 'wasScratched' },
        outcome: `It hurt him to hear it. The other veterans respected that you told him yourself.`,
      },
      {
        id: 'door',
        label: `"I don't owe anybody minutes."`,
        effects: { morale: -14, roomMorale: -4, roomRespect: -10, leakChance: 0.4, residue: 'wasScratched' },
        outcome: `That was the end of the conversation. He may keep it to himself. He may not.`,
      },
    ],
  },
  {
    id: 'ev.room.captain-defends-teammate',
    conditions: { isLeader: true, minRoomTension: 55 },
    weight: 2,
    headline: `Your captain, {last}, asks for five minutes`,
    scene:
      `{name} asked for five minutes. "The guys are down right now. Nobody wants to be the one to tell you, so I am."`,
    options: [
      {
        id: 'back-him',
        label: `Say in public that he's right`,
        effects: { morale: 6, roomMorale: 8, roomRespect: 5, leakChance: 0.3 },
        outcome: `You told the media your captain was right. The players appreciated it.`,
      },
      {
        id: 'private',
        label: `Agree with him, keep it between you`,
        effects: { morale: 3, roomMorale: 3, roomRespect: -2 },
        outcome: `He was glad you listened. He would have liked you to say it out loud.`,
      },
      {
        id: 'overstep',
        label: `Tell him the letter doesn't make him management`,
        effects: { morale: -10, roomMorale: -6, roomRespect: -8, residue: 'wasDismissed' },
        outcome: `He didn't argue. He got up and left, and he was angry.`,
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
      `{name} is still listed as hurt. He wants to play anyway. "It's manageable. I want to play."`,
    options: [
      {
        id: 'play',
        label: `Let him play`,
        effects: { morale: 8, roomRespect: 3, promise: 'iceTime', promiseKeep: 'dressed', act: 'playThrough' },
        outcome: `He's cleared to dress, and he's playing hurt.`,
      },
      {
        id: 'sit',
        label: `Sit him until it's healed`,
        effects: { morale: -6, roomMorale: 2, roomRespect: 4 },
        outcome: `He's angry about it. The medical staff think it's the right call.`,
      },
    ],
  },
  {
    id: 'ev.media.criticized-in-press',
    conditions: { minLosingStreak: 4, minMediaHeat: 50 },
    weight: 2,
    headline: `A column singles out {last}`,
    scene:
      `A columnist wrote that your club has "no identity and no urgency," and used {name} as the example.`,
    options: [
      {
        id: 'defend',
        label: `Defend him in public and take the blame yourself`,
        effects: { morale: 12, roomMorale: 6, roomRespect: 8, promise: 'iceTime', promiseKeep: 'holdMinutes' },
        outcome: `You took the blame yourself, on camera. You also said he'd keep his minutes.`,
      },
      {
        id: 'silent',
        label: `Say nothing`,
        effects: { morale: -4, roomMorale: -2 },
        outcome: `You let it go. He had hoped you would say something.`,
      },
      {
        id: 'agree',
        label: `Agree with the column`,
        effects: { morale: -12, roomMorale: -8, roomRespect: -6, leakChance: 0.5 },
        outcome: `You agreed with the column. He took it personally, and so did his teammates.`,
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
      `{name}'s agent called about an extension. "He likes it here. Get it done this season and we'll come down on the price."`,
    options: [
      {
        id: 'sign-now',
        label: `Take the discount`,
        effects: { morale: 8, promise: 'newDeal', roomRespect: 3, extensionDiscount: 0.87 },
        outcome:
          `His camp will hold the lower price until the season ends. Open extension talks from his profile. The deal starts next season and counts against next season's cap, not this one.`,
      },
      {
        id: 'wait',
        label: `Wait until the season is over`,
        effects: { morale: -6, residue: 'wasShopped' },
        outcome: `The agent said he understood. His player took it as a no for now.`,
      },
      {
        id: 'lowball',
        label: `Ask for a much bigger discount`,
        effects: { morale: -12, roomRespect: -4, leakChance: 0.35 },
        outcome: `The agent didn't like it. Neither did his player.`,
      },
    ],
  },
  {
    // Was "Third time this month you've pulled me": no goalie is ever pulled here, and a backup with one start got it.
    id: 'ev.goalie.pulled-again',
    // savePct is a whole-number percent in the runner's ctx.
    conditions: { position: 'G', isStarter: true, maxSavePct: 88, minSeasonGp: 12, minGamesPlayed: 20, inMinors: false },
    weight: 2,
    headline: `{last} wants to talk about the net`,
    scene:
      `{name} came by after practice. "I know what my numbers look like. I just want to know if the net's still mine."`,
    options: [
      {
        id: 'starter',
        label: `"You're my starter. Go play."`,
        effects: { morale: 12, promise: 'iceTime', promiseKeep: 'dressed', roomRespect: -3 },
        outcome: `He thanked you and left. He expects to keep starting.`,
      },
      {
        id: 'earn-it',
        label: `"You keep it if you stop pucks. Same as anyone."`,
        effects: { morale: -6, roomRespect: 7 },
        outcome: `He didn't like it. The skaters who heard about it did.`,
      },
      {
        id: 'tandem',
        label: `"I'm not promising you the net."`,
        effects: { morale: -10, roomMorale: 3, leakChance: 0.3, residue: 'wasDemoted' },
        outcome: `He said he understood. He wasn't happy about it.`,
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
      `A beat writer asks you about {name}. "We keep hearing his name. Is he in your plans?"`,
    options: [
      {
        id: 'deny',
        label: `"He's not going anywhere."`,
        effects: { morale: 8, promise: 'iceTime', promiseKeep: 'stays', roomRespect: -5, leakChance: 0.45, act: 'untouchable' },
        outcome: `He's off the market, and he was glad to read it. If you trade him now, he'll remember what you said.`,
      },
      {
        id: 'honest',
        label: `"I listen on everybody. That's the job."`,
        effects: { morale: -9, roomRespect: 8, residue: 'wasShopped' },
        outcome: `It was an honest answer. He didn't like reading it.`,
      },
      {
        id: 'nocomment',
        label: `"I don't discuss internal conversations."`,
        effects: { morale: -4, roomMorale: -3, leakChance: 0.55 },
        outcome: `He noticed you didn't say he was staying.`,
      },
    ],
  },
  {
    id: 'ev.injury.play-through-it',
    conditions: { nursingInjury: true, minImportance: 70, maxInjuryGames: 8 },
    weight: 3,
    headline: `{last} wants to play through the injury`,
    scene:
      `The physio wants {name} out until it heals. {last} wants to play. "I know my body. Let me play."`,
    options: [
      {
        id: 'let-him',
        label: `Let him play`,
        effects: { morale: 8, roomRespect: 5, roomMorale: -2, act: 'playThrough' },
        outcome: `He's cleared to dress. The medical staff don't agree with it.`,
      },
      {
        id: 'sit-him',
        label: `Sit him until it's healed`,
        effects: { morale: -10, roomMorale: 4, promise: 'iceTime', promiseKeep: 'dressed' },
        outcome: `He was angry. He expects to be back in the lineup when he's healthy.`,
      },
      {
        id: 'defer',
        label: `Leave it to the medical staff`,
        effects: { morale: -3, roomRespect: -6 },
        outcome: `The medical staff kept him out. The players noticed you didn't make the call yourself.`,
      },
    ],
  },
  {
    id: 'ev.owner.streak-ultimatum',
    conditions: { minLosingStreak: 6, minMediaHeat: 60 },
    weight: 4,
    speaker: 'owner',
    headline: `The owner calls about the losing streak`,
    scene:
      `The owner called at seven in the morning about the losing streak. He asked about {name} twice. "I'm not telling you how to do your job. But I want to know who's accountable for this."`,
    options: [
      {
        id: 'coach',
        label: `Blame the coaching in public`,
        effects: { roomMorale: -8, roomRespect: -6, leakChance: 0.6, residue: 'wasDismissed' },
        outcome: `The owner was satisfied. The players didn't like seeing the coach take the blame.`,
      },
      {
        id: 'own-it',
        label: `"It's on me."`,
        // Costs standing with the owner rather than the room, so it reads as a
        // real trade rather than the obviously-correct answer.
        effects: { roomMorale: 6, roomRespect: 10, leakChance: 0.35 },
        outcome: `The players liked hearing it. The owner noticed that you blamed yourself.`,
      },
      {
        id: 'shake',
        label: `Tell the players nobody's spot is safe`,
        effects: { roomMorale: -4, roomRespect: -2 },
        outcome: `The owner liked hearing it. The players didn't.`,
      },
    ],
  },
  {
    id: 'ev.deadline.rental-honesty',
    conditions: { deadlineWeek: true, maxContractYearsRemaining: 1, minImportance: 60 },
    weight: 4,
    headline: `{last} asks if he'll finish the year here`,
    scene:
      `The trade deadline is close, and {name}'s contract is up after the season. He asked you straight out: "Am I finishing the year here?"`,
    options: [
      {
        id: 'commit',
        label: `"You finish it here. My word."`,
        effects: { morale: 14, promise: 'newDeal', roomRespect: 4, act: 'untouchable' },
        outcome: `He believed you. He's off the market now.`,
      },
      {
        id: 'honest',
        label: `"I can't promise that. You've earned honesty."`,
        effects: { morale: -7, roomRespect: 9, residue: 'wasShopped' },
        outcome: `He thanked you for telling him. He knows he could be traded.`,
      },
      {
        id: 'dodge',
        label: `"Let's talk after the deadline."`,
        effects: { morale: -11, roomMorale: -4, leakChance: 0.4 },
        outcome: `He took that to mean he could be traded, and he wasn't happy.`,
      },
    ],
  },
  {
    id: 'ev.minors.buried-veteran',
    conditions: { inMinors: true, minAge: 28, minGamesPlayed: 300 },
    weight: 2,
    headline: `{name} asks for his release`,
    scene:
      `{name} is {age}, came into the season with {gp} games, and he's in the minors. He isn't asking for a call-up. "Just release me. Let me go play somewhere I can help."`,
    options: [
      {
        id: 'recall',
        label: `Bring him up`,
        effects: { morale: 12, promise: 'iceTime', promiseKeep: 'dressed', roomMorale: -4, act: 'callUp' },
        outcome: `He's up with the big club, and he expects to dress.`,
      },
      {
        id: 'release',
        label: `Release him`,
        effects: { morale: 5, roomRespect: 7, residue: 'wasDismissed', act: 'release' },
        outcome: `He's a free agent. The other veterans liked how you handled it.`,
      },
      {
        id: 'keep',
        label: `"I need the depth. You stay."`,
        effects: { morale: -14, roomRespect: -7, leakChance: 0.4 },
        outcome: `He stays in the minors, and he's not happy about it.`,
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
    headline: `Trade {last} or keep him?`,
    scene:
      `The trade deadline is close. {name} is {age}, on an expiring deal, and one of your better players. If you don't sign him, you could lose him for nothing.`,
    options: [
      {
        id: 'sell',
        label: `Call around and take the best offer`,
        effects: { roomMorale: -10, roomRespect: -4, residue: 'wasShopped', leakChance: 0.6, act: 'sell' },
        outcome: `You were ready to trade a good player from this team, and his teammates know it.`,
      },
      {
        id: 'keep-run',
        label: `Keep him here`,
        effects: { morale: 10, roomMorale: 8, roomRespect: 6, promise: 'newDeal', act: 'untouchable' },
        outcome: `He's off the market, and his teammates are happy. If you don't sign him, he can still leave.`,
      },
      {
        id: 'extend-now',
        label: `Try to sign him before the deadline`,
        effects: { morale: 6, promise: 'newDeal', leakChance: 0.3 },
        outcome: `He's glad you want him. You can open talks from his profile.`,
      },
    ],
  },
  {
    id: 'ev.owner.sell-the-fans-a-story',
    conditions: { minLosingStreak: 5, minMediaHeat: 60 },
    weight: 3,
    speaker: 'owner',
    headline: `The owner asks about trading {last}`,
    scene:
      `The owner called about the losing streak. He wants something he can tell the fans, and he asked if you would trade {name}.`,
    options: [
      {
        id: 'make-a-move',
        label: `Call around and take the best offer`,
        effects: { roomMorale: -8, roomRespect: -6, residue: 'wasShopped', leakChance: 0.5, act: 'sell' },
        outcome: `The owner got what he asked for. The players saw how you handle a losing streak.`,
      },
      {
        id: 'hold-the-line',
        label: `Tell him the plan doesn't change`,
        effects: { roomRespect: 8, roomMorale: 4, leakChance: 0.35 },
        outcome: `The owner didn't like it. The players did.`,
      },
      {
        id: 'sell-the-kids',
        label: `Tell him {last} is going to play more`,
        effects: { morale: 4, roomMorale: 2, promise: 'iceTime' },
        outcome: `You told the owner {last} will get more ice. {last} is going to hold you to it.`,
      },
    ],
  },
  {
    id: 'ev.crease.goalie-controversy',
    conditions: { position: 'G', isStarter: true, minImportance: 74, maxSavePct: 89, minSeasonGp: 12, inMinors: false },
    weight: 3,
    headline: `Is {last} still your starter?`,
    scene:
      `{name} is under .900 for the season, and your goalie coach called. "Are we sticking with him, or do I get the other guy ready?"`,
    options: [
      {
        id: 'ride-him',
        label: `Stick with him`,
        effects: { morale: 4, roomMorale: -4, promise: 'iceTime', promiseKeep: 'dressed', act: 'makeStarter' },
        outcome: `He's still your starter, and he was glad to hear it.`,
      },
      {
        id: 'split',
        label: `Tell him the job is open`,
        effects: { morale: -8, roomMorale: 4, roomRespect: 4 },
        outcome: `He didn't like it. His teammates thought it was fair.`,
      },
      {
        id: 'bench-him',
        label: `Start somebody else`,
        effects: { morale: -14, roomMorale: 2, residue: 'wasScratched', leakChance: 0.45, act: 'benchStarter' },
        outcome: `He's lost the starting job, and he's not happy about it.`,
      },
    ],
  },
  {
    id: 'ev.prospect.rush-or-ripen',
    conditions: { maxAge: 20, minPotential: 82, inMinors: true },
    weight: 3,
    headline: `{last} wants to know when he's coming up`,
    scene:
      `{name} is {age}, he's in the minors, and he's one of your best prospects. He asked you straight out: "What do I still have to do to get up there?"`,
    options: [
      {
        id: 'call-up',
        label: `Call him up and promise him regular minutes`,
        effects: { morale: 10, roomMorale: -3, promise: 'iceTime', act: 'callUp' },
        outcome: `He's up, and you've promised him regular minutes.`,
      },
      {
        id: 'ripen',
        label: `Leave him down for now`,
        effects: { morale: -8, roomRespect: 4 },
        outcome: `He was disappointed. He stays in the minors.`,
      },
    ],
  },
  {
    id: 'ev.room.returning-face',
    conditions: { formerlyShopped: true, minImportance: 70, maxContractYearsRemaining: 1 },
    weight: 5,
    headline: `{last} wants to talk about next year`,
    scene:
      `{name} asked for the meeting. His contract is up after the season. "I'd like to stay. Do you want me here?"`,
    options: [
      {
        id: 'commit',
        label: `Tell him you want him here`,
        effects: { morale: 14, roomRespect: 6, promise: 'newDeal' },
        outcome: `He's happy. He expects a contract offer from you.`,
      },
      {
        id: 'noncommittal',
        label: `"Let's see where we are in the summer."`,
        effects: { morale: -10, residue: 'wasShopped', leakChance: 0.3 },
        outcome: `He wanted a yes and didn't get one. He'll ask again in the summer.`,
      },
      {
        id: 'honest-rebuild',
        label: `Tell him you don't plan to bring him back`,
        effects: { morale: -6, roomRespect: 10, residue: 'wasShopped' },
        outcome: `He thanked you for telling him yourself. He knows he'll need a new club.`,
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
    headline: `{last} comes to you again`,
    scene:
      `You've turned {name} down before. He came to see you anyway. "I know how it went last time. I still want you to hear this."`,
    options: [
      {
        id: 'listen-properly',
        label: `Hear him out`,
        // U: this used to file an ice-time promise ("Hear him out fully this
        // time" in the ledger, with nothing to keep). Acting on his word is done
        // on the spot; the price is the men who didn't agree with him.
        effects: { morale: 12, roomMorale: -2, roomRespect: 6 },
        outcome: `He said what he came to say, and you listened. He left happier than he came in.`,
      },
      {
        id: 'polite-nothing',
        label: `Thank him, do nothing`,
        effects: { morale: -8, roomMorale: -4, residue: 'wasDismissed' },
        outcome: `He could tell you weren't going to do anything about it.`,
      },
      {
        id: 'own-it',
        label: `Tell him you should have listened last time`,
        effects: { morale: 10, roomRespect: 12, roomMorale: 4, leakChance: 0.25 },
        outcome: `He wasn't expecting that. He respected it.`,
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
        label: `"I want to sign you again."`,
        effects: { morale: 16, roomMorale: 8, roomRespect: 6, promise: 'newDeal' },
        outcome: `He's happy. He expects a contract offer from you.`,
      },
      {
        id: 'earn-it',
        label: `"Keep playing well and we'll talk."`,
        effects: { morale: -4, roomRespect: 4 },
        outcome: `He wanted a new contract now. He'll wait for it.`,
      },
      {
        id: 'make-plans',
        label: `"Make other plans."`,
        effects: { morale: -16, roomMorale: -8, residue: 'wasShopped', leakChance: 0.4 },
        outcome: `He thanked you and left. He knows you don't plan to sign him.`,
      },
    ],
  },
  {
    id: 'ev.room.kid-takes-the-vets-minutes',
    conditions: { maxAge: 23, minPotential: 84, minRoomTension: 50, onTopPowerPlay: false, inMinors: false },
    weight: 4,
    headline: `{last} wants to be on the first power play`,
    scene:
      `{name} is {age} and wants more to do. "Put me on the first power play. I can help."`,
    options: [
      {
        id: 'promote-kid',
        label: `Put him on the first unit`,
        effects: { morale: 12, roomMorale: -6, roomRespect: -3, promise: 'iceTime', act: 'topPowerPlay' },
        outcome: `He's on the first unit. The veteran who lost his spot isn't happy, and neither are his friends.`,
      },
      {
        id: 'keep-vet',
        label: `Leave the unit alone`,
        effects: { morale: -10, roomMorale: 4, residue: 'wasScratched' },
        outcome: `He was disappointed. The veterans liked that you left it alone.`,
      },
      {
        id: 'split-it',
        label: `"Earn it. Then we'll talk."`,
        effects: { morale: -4, roomMorale: -3, roomRespect: 5 },
        outcome: `He wanted more than that. The veterans thought it was a fair answer.`,
      },
    ],
  },
  {
    id: 'ev.crease.backup-wants-a-job',
    conditions: { position: 'G', isStarter: false, inMinors: false, minGamesPlayed: 100, maxImportance: 74 },
    weight: 3,
    headline: `{last} wants to be a starter somewhere`,
    scene:
      `{name} is {age} and tired of being a backup. "I want to be a starter before I'm too old. Would you trade me to a team that would play me?"`,
    options: [
      {
        id: 'help-him',
        label: `Tell him you'll look for a trade`,
        effects: { morale: 14, roomRespect: 10, promise: 'exploreTrade' },
        outcome: `He thanked you. He expects you to look for a trade.`,
      },
      {
        id: 'need-you',
        label: `"I need you here."`,
        effects: { morale: -10, roomMorale: 2, residue: 'wasDismissed' },
        outcome: `He wanted to hear something else. He's not happy about staying.`,
      },
    ],
  },
  {
    id: 'ev.media.the-tanking-question',
    conditions: { minLosingStreak: 6, minMediaHeat: 80 },
    weight: 5,
    headline: `{last} asks if you're trying to win`,
    scene:
      `{name} came to see you about the losing streak. "Are we trying to win this year? The guys are asking me, and I don't know what to tell them."`,
    options: [
      {
        id: 'deny-hard',
        label: `"We try to win every night."`,
        effects: { roomMorale: 6, roomRespect: 4, promise: 'iceTime', promiseKeep: 'dressed' },
        outcome: `That's what he wanted to hear. He's going to tell the others.`,
      },
      {
        id: 'admit-rebuild',
        label: `"Not this year. We're building for later."`,
        effects: { roomMorale: -10, roomRespect: 8, leakChance: 0.7 },
        outcome: `He thanked you for being honest. It was hard for the players to hear.`,
      },
      {
        id: 'deflect',
        label: `Don't give him a clear answer`,
        effects: { roomMorale: -4, roomRespect: -6, leakChance: 0.4 },
        outcome: `He left without an answer. The other players noticed.`,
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
        label: `"I'll look for a trade."`,
        effects: { morale: 8, roomRespect: 4, promise: 'exploreTrade' },
        outcome: `He thanked you for it. He expects you to get it done.`,
      },
      {
        id: 'block',
        label: `Put him on the trade block`,
        effects: { morale: -4, roomMorale: -3, leakChance: 0.45, residue: 'wasShopped', act: 'list' },
        outcome: `He's on the trade block. His teammates weren't happy to see it.`,
      },
      {
        id: 'play-out',
        label: `"You're under contract. Play your way into a better role."`,
        effects: { morale: -10, roomRespect: 5, residue: 'wasDismissed', leakChance: 0.3 },
        outcome: `He left angry. The veterans respected that you didn't give in.`,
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
      `{name} has lost {toi} minutes a night from last season, and nobody has told him why. "Is this my role now, or do I get those minutes back?"`,
    options: [
      {
        id: 'riding-it-out',
        label: `"You'll get the minutes back."`,
        effects: { morale: 8, promise: 'iceTime' },
        outcome: `He was glad to hear it. He's going to keep an eye on his ice time.`,
      },
      {
        id: 'new-role',
        label: `"This is your role now."`,
        effects: { morale: -8, roomRespect: 8, remember: 'toldTruth' },
        outcome: `He didn't argue. He respected that you told him yourself.`,
      },
      {
        id: 'coach-call',
        label: `"That's the coach's call. Take it up with him."`,
        effects: { morale: -6, roomRespect: -5, leakChance: 0.25, residue: 'wasDismissed' },
        outcome: `He came to you for an answer and didn't get one.`,
      },
    ],
  },
  {
    id: 'ev.owner.big-name-ticket-drive',
    // Out of a playoff place in the second half, with renewals coming.
    conditions: { teamPointsRank: 1, minConfRank: 9, minSeasonPct: 55, maxSeasonPct: 80, inMinors: false },
    weight: 4,
    speaker: 'owner',
    headline: `The owner wants another star`,
    scene:
      `The owner called. The club is {rank} in the {table}, and he wants a bigger name on the roster. "People come to see {name}. Get me somebody else they'd come to see."`,
    options: [
      {
        id: 'promise-name',
        label: `Tell him you'll get one`,
        effects: { board: 3, roomMorale: 3, remember: 'ownerPromisedName' },
        outcome: `He liked hearing it. He's going to remember that you said it.`,
      },
      {
        id: 'no-rental',
        label: `Tell him it isn't worth the price`,
        effects: { board: -3, roomRespect: 6 },
        outcome: `He heard you out, and he didn't like it. The players respected it.`,
      },
      {
        id: 'sell-the-star',
        label: `Tell him to build around {last}`,
        effects: { board: -1, morale: 6, press: 2, roomMorale: -2 },
        outcome: `He'll go along with it for now. {last} liked hearing it.`,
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
      `A beat writer has heard that {name} and a teammate don't get along. "Is there a problem in the room?"`,
    options: [
      {
        id: 'confirm-handle',
        label: `"There is. We're dealing with it."`,
        effects: { morale: -4, roomMorale: 3, press: 4, residue: 'wasDismissed' },
        outcome: `The writer got a straight answer. {last} didn't like you talking about it.`,
      },
      {
        id: 'deny',
        label: `"No. There's no problem."`,
        effects: { morale: 4, press: -6, leakChance: 0.6 },
        outcome: `{last} was glad you kept it private. The writer didn't believe you.`,
      },
      {
        id: 'discipline',
        label: `"{last} has to be better about it."`,
        effects: { morale: -12, roomRespect: 7, press: 3, residue: 'wasScratched' },
        outcome: `{last} didn't like being called out in public. His teammates thought he had it coming.`,
      },
    ],
  },
  {
    id: 'ev.family.closer-to-home',
    conditions: { overseas: true, minAge: 27, maxMorale: 55, maxContractYearsRemaining: 2, inMinors: false },
    weight: 3,
    speaker: 'agent',
    headline: `{last}'s agent says he wants to go home`,
    scene:
      `{name}'s agent called. {last} is a long way from {nation}, and he isn't happy. "He won't ask for a trade himself. I'm asking if you'd look for one."`,
    options: [
      {
        id: 'hear-it',
        label: `"Tell him I'll look."`,
        effects: { morale: 10, roomRespect: 3, promise: 'exploreTrade' },
        outcome: `The agent thanked you. He expects you to look for a trade.`,
      },
      {
        id: 'help-family',
        label: `"I want to keep him. How can we help?"`,
        effects: { morale: 6, board: -1, roomMorale: 2, remember: 'backedHim' },
        outcome: `The agent appreciated it, and so did {last}.`,
      },
      {
        id: 'contract',
        label: `"He's under contract. He stays here."`,
        effects: { morale: -12, residue: 'wasDismissed', leakChance: 0.3 },
        outcome: `The agent said he understood. {last} didn't take it well.`,
      },
    ],
  },
  {
    id: 'ev.deadline.rival-wants-prospect',
    // A rival GM's call, told without his voice (the phone stays silent).
    conditions: { deadlineWeek: true, maxAge: 22, minPotential: 80, inMinors: false },
    weight: 4,
    headline: `Do you trade {last} at the deadline?`,
    scene:
      `The trade deadline is close. {name} is {age}, he's one of your best young players, and other clubs would pay for him.`,
    options: [
      {
        id: 'sell',
        label: `Call around and take the best offer`,
        effects: { roomMorale: 4, board: 2, residue: 'wasShopped', act: 'sell' },
        outcome: `Your veterans want help now. They liked that you were ready to trade a young player for it.`,
      },
      {
        id: 'untouchable',
        label: `"He isn't available. To anyone."`,
        effects: { morale: 8, roomMorale: -2, act: 'untouchable', remember: 'backedHim' },
        outcome: `He's off the market, and he was glad to hear it. Some of the veterans wanted help for this season.`,
      },
      {
        id: 'counter',
        label: `Listen if anybody calls`,
        effects: { morale: -3, leakChance: 0.5, residue: 'wasShopped' },
        outcome: `He heard that you were willing to listen, and he didn't like it.`,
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
      `{name} has {pts} points this season. He plays with {mate}, and he's heard {mate} might be traded. "I like playing with him. Please keep him."`,
    options: [
      {
        id: 'keep-mate',
        label: `"{mate} stays."`,
        effects: { morale: 10, roomMorale: 2, roomRespect: -3, act: 'keepMate', remember: 'keptLinemate' },
        outcome: `{mate} is off the market. {last} was glad you listened.`,
      },
      {
        id: 'no-promises',
        label: `"I'll keep it in mind. No promises."`,
        effects: { morale: -6, residue: 'wasDismissed' },
        outcome: `He took that as a no. If {mate} goes, he'll remember that he asked.`,
      },
      {
        id: 'business',
        label: `"I can't run the roster that way."`,
        effects: { morale: -10, roomRespect: 6, leakChance: 0.2 },
        outcome: `He understood, but he didn't like it. The other players respected it.`,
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
      `{name} has played {sgp} games and has a save percentage of .910 or better. "I'm not asking for the net. I just want to play more."`,
    options: [
      {
        id: 'more-starts',
        label: `"You'll play more."`,
        effects: { morale: 10, promise: 'iceTime' },
        outcome: `He was happy with that. He's going to keep track of it.`,
      },
      {
        id: 'take-the-net',
        label: `Give him the net`,
        effects: { morale: 14, roomMorale: -3, leakChance: 0.35, act: 'makeStarter' },
        outcome: `He's your starter now. The goalie he replaced isn't happy about it.`,
      },
      {
        id: 'backup-job',
        label: `"You're the backup. Be ready when you're called."`,
        effects: { morale: -8, roomRespect: 3, residue: 'wasDemoted' },
        outcome: `He said "understood" and left. He wasn't happy about it.`,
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
      `{name} is {age}. He's dressed for {sgp} games this season, and right now he's a scratch. "I'm not complaining about being here. I'd just rather play in the minors than sit up here."`,
    options: [
      {
        id: 'send-down',
        label: `Send him down to play`,
        effects: { morale: 6, roomRespect: 3, roomMorale: -1, remember: 'backedHim', act: 'sendDown' },
        outcome: `You agreed to send him down. It's what he asked for, and he thanked you.`,
      },
      {
        id: 'stay',
        label: `"I want you up here. You stay."`,
        effects: { morale: -6, promise: 'iceTime', promiseKeep: 'stays' },
        outcome: `He's staying with the big club. He was hoping for a different answer.`,
      },
      {
        id: 'earn-it',
        label: `"Then make us play you."`,
        effects: { morale: -9, residue: 'wasScratched' },
        outcome: `He said OK, but he wasn't happy about it.`,
      },
    ],
  },
  {
    id: 'ev.contract.contract-year-ask',
    // A good, not great, man entering the second half of his last year.
    conditions: { contractYearsRemaining: 1, minSeasonPct: 50, minImportance: 64, maxImportance: 74, minAmbition: 11, inMinors: false },
    weight: 3,
    speaker: 'agent',
    headline: `{last}'s agent asks about a new contract`,
    scene:
      `{name}'s agent called. {last} is {age} and in the last year of a deal at {capHit}, and he wants to know if you want him back. "If you do, let's talk about a number. If you don't, tell us now."`,
    options: [
      {
        id: 'open-talks',
        label: `Tell him you want {last} back`,
        effects: { morale: 8, promise: 'newDeal', extensionDiscount: 0.95 },
        outcome: `His camp will hold a fair number until the season ends. Open talks from his profile. The deal would start next season.`,
      },
      {
        id: 'after-season',
        label: `"We'll talk after the season."`,
        effects: { morale: -6, residue: 'wasShopped' },
        outcome: `The agent took that as a no, and he's going to tell {last}.`,
      },
      {
        id: 'list',
        label: `Tell him you'll put {last} on the trade block`,
        effects: { morale: -8, roomRespect: 3, residue: 'wasShopped', act: 'list' },
        outcome: `He's on the trade block, and he heard it from you first.`,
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
      `{name} leads the club with {pts} points, and you're on a winning streak. A national outlet wants to do a feature on him, with cameras around the team. {last} would like to do it.`,
    options: [
      {
        id: 'open-doors',
        label: `Let them in`,
        effects: { press: 5, morale: 4, roomMorale: -3 },
        outcome: `The writers were happy. {last} enjoyed it, but some of his teammates didn't want cameras around them.`,
      },
      {
        id: 'one-sitdown',
        label: `One interview, no cameras in the room`,
        effects: { press: 1, morale: -2, roomRespect: 3 },
        outcome: `{last} did the interview. He would have liked to do more.`,
      },
      {
        id: 'not-now',
        label: `"After the season."`,
        effects: { press: -5, morale: -6, roomRespect: 4, residue: 'wasDismissed' },
        outcome: `The outlet didn't get its story. {last} wanted to do it, and he knows you said no.`,
      },
    ],
  },
  {
    id: 'ev.room.captain-deadline-question',
    conditions: { isLeader: true, deadlineWeek: true, inMinors: false },
    weight: 4,
    headline: `Your captain asks about the trade deadline`,
    scene:
      `The trade deadline is close, and {name} came to see you. "I don't need names. Are we adding, are we selling, or are we staying as we are? The guys keep asking me."`,
    options: [
      {
        id: 'adding',
        label: `"We're adding. Tell them that."`,
        effects: { morale: 6, roomMorale: 6, remember: 'promisedAdd' },
        outcome: `He's going to tell the others. They'll expect you to bring somebody in.`,
      },
      {
        id: 'stand-pat',
        label: `"We're going with this group."`,
        effects: { roomMorale: -3, roomRespect: 4, morale: 2 },
        outcome: `Some of them wanted more. They respected that you told them.`,
      },
      {
        id: 'not-yours',
        label: `"I can't talk about that."`,
        effects: { morale: -8, roomMorale: -4, residue: 'wasDismissed' },
        outcome: `He didn't like that answer, and he has nothing to tell the others.`,
      },
    ],
  },
  {
    id: 'ev.injury.wants-to-travel',
    // Out long term, and wants to stay part of the group.
    conditions: { nursingInjury: true, minInjuryGames: 15, minAge: 25, inMinors: false },
    weight: 3,
    headline: `{last} wants to be around the team while he's hurt`,
    scene:
      `{name} is going to be out for a while. He asked if he can stay with the team on the road while he recovers. "I don't want to sit at home."`,
    options: [
      {
        id: 'travel',
        label: `Let him travel`,
        effects: { morale: 8, roomMorale: 3, board: -1 },
        outcome: `He was happy about it, and so were his teammates. The owner asked what it would cost.`,
      },
      {
        id: 'stay-home',
        label: `"Stay here and do your rehab."`,
        effects: { morale: -6, roomRespect: 2, residue: 'wasDismissed' },
        outcome: `The medical staff agreed with you. {last} was disappointed.`,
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
      `{name} has {pim} penalty minutes in {sgp} games, and your coach wants to sit him for a game. {last} came to see you first. "If I'm sitting, I want to hear it from you."`,
    options: [
      {
        id: 'sit',
        label: `Back the coach and sit him`,
        effects: { morale: -10, roomRespect: 6, residue: 'wasScratched', act: 'scratch' },
        outcome: `He's a scratch. He's angry, but the other players think the coach was right.`,
      },
      {
        id: 'talk',
        label: `Give him one more chance`,
        effects: { morale: 4, roomRespect: -3, promise: 'iceTime', promiseKeep: 'dressed' },
        outcome: `He was relieved, and he expects to keep playing. Your coach didn't get what he asked for.`,
      },
      {
        id: 'edge',
        label: `"Keep playing the way you play."`,
        effects: { morale: 8, roomRespect: -5, leakChance: 0.25, remember: 'backedHim' },
        outcome: `{last} was happy to hear it. Some of his teammates think he takes too many penalties.`,
      },
    ],
  },
  {
    id: 'ev.contract.ntc-waive-offer',
    // A veteran with a no-trade, on a club out of a playoff place, at the deadline.
    conditions: { ntc: true, minAge: 30, deadlineWeek: true, minConfRank: 9, inMinors: false },
    weight: 4,
    speaker: 'agent',
    headline: `{last}'s agent asks about a trade`,
    scene:
      `The trade deadline is close, and the club is {rank} in the {table}. {last} is {age} and has a no-trade clause. His agent called. "He'd think about waiving it, if it's a team with a chance to win."`,
    options: [
      {
        id: 'list',
        label: `Put him on the trade block`,
        effects: { morale: 6, roomMorale: -4, residue: 'wasShopped', act: 'list' },
        outcome: `He's on the trade block. He can still turn down a team he doesn't want to play for.`,
      },
      {
        id: 'stays',
        label: `"I want him here."`,
        effects: { morale: -6, roomRespect: 4, act: 'untouchable' },
        outcome: `He's off the market. {last} was hoping for a chance somewhere else.`,
      },
      {
        id: 'summer',
        label: `"I'll look for a trade, but I'm not rushing it."`,
        effects: { morale: -3, promise: 'exploreTrade' },
        outcome: `The agent expects you to look for one. {last} wanted it done now.`,
      },
    ],
  },
  {
    id: 'ev.room.vet-mentor',
    // A professional veteran offers to take a young player under his wing.
    conditions: { minAge: 32, minGamesPlayed: 700, minProfessionalism: 14, inMinors: false, scratched: false },
    weight: 2,
    headline: `{last} wants to help the young players`,
    scene:
      `{name} came into the season with {gp} games. He wants to spend more time with the younger players on the team. "Somebody did it for me when I was a kid."`,
    options: [
      {
        id: 'yes',
        label: `"Go ahead."`,
        effects: { morale: 6, roomMorale: 3, roomRespect: -2, remember: 'backedHim' },
        outcome: `He was glad you said yes. The younger players like having him around.`,
      },
      {
        id: 'staff',
        label: `"Leave it to the development staff."`,
        effects: { morale: -5, roomRespect: 2, residue: 'wasDismissed' },
        outcome: `He said he understood, but he was disappointed.`,
      },
    ],
  },
  {
    id: 'ev.media.asking-price-leaks',
    // A good player in his last year: his camp's number reaches a reporter.
    conditions: { contractYearsRemaining: 1, minImportance: 70, minSeasonPct: 30, inMinors: false },
    weight: 3,
    speaker: 'press',
    headline: `A reporter asks about {last}'s next contract`,
    scene:
      `{name} is in the last year of a deal at {capHit}, and a reporter wants to know what happens next. "Are you going to pay him what he wants?"`,
    options: [
      {
        id: 'get-it-done',
        label: `"We want him here, and we want to get it done."`,
        effects: { morale: 8, press: 2, promise: 'newDeal' },
        outcome: `{last} was happy to read it. His agent expects an offer now.`,
      },
      {
        id: 'budget',
        label: `"We have a budget like everybody else."`,
        effects: { morale: -8, press: 3, residue: 'wasShopped' },
        outcome: `The writers liked getting a real answer. {last} wondered if you want him back.`,
      },
      {
        id: 'no-comment',
        label: `"I don't talk about contracts in the media."`,
        effects: { morale: -3, press: -2, leakChance: 0.4 },
        outcome: `The reporter didn't get an answer. Neither did {last}.`,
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
      `The owner called about {name}. "He's in the last year of his deal, and I don't want to lose him. Are you going to get it done?"`,
    options: [
      {
        id: 'open-talks',
        label: `Tell him you want {last} signed too`,
        effects: { board: 2, morale: 6, promise: 'newDeal', extensionDiscount: 0.97 },
        outcome: `His camp will hold a fair number until the season ends. Open extension talks from his profile. The owner expects you to get it done.`,
      },
      {
        id: 'summer',
        label: `"I'm going to wait until the summer."`,
        effects: { board: -2, roomRespect: 2, residue: 'wasShopped' },
        outcome: `The owner didn't like it. He thinks you're taking a chance.`,
      },
      {
        id: 'price',
        label: `"At his price, I'm not sure we should."`,
        effects: { board: -3, morale: -6, leakChance: 0.3, residue: 'wasShopped' },
        outcome: `The owner went quiet. He didn't like that answer, and {last} didn't either.`,
      },
    ],
  },
  {
    id: 'ev.room.slumping-scorer',
    // A scorer in a cold spell asks what you want from him.
    conditions: { maxForm: -3, minImportance: 70, minSeasonGp: 15, inMinors: false, isStarter: false, maxTeamPointsRank: 12 },
    weight: 3,
    headline: `{last} wants to talk about his game`,
    scene:
      `{name} is in a slump, and he knows it. "I know how I've been playing. Am I going to lose my spot?"`,
    options: [
      {
        id: 'top-line',
        label: `"No. You'll keep your minutes."`,
        effects: { morale: 8, roomMorale: -2, promise: 'iceTime', promiseKeep: 'holdMinutes' },
        outcome: `He was relieved. He expects you to keep your word about his ice time.`,
      },
      {
        id: 'third-line',
        label: `"Nobody's spot is guaranteed."`,
        effects: { morale: -9, roomRespect: 5, residue: 'wasDemoted' },
        outcome: `He didn't argue. It wasn't what he wanted to hear.`,
      },
      {
        id: 'two-days',
        label: `"Don't worry about it. You'll get going."`,
        effects: { morale: 5, roomRespect: -2, remember: 'backedHim' },
        outcome: `He felt better after talking to you. Some of the veterans thought you went easy on him.`,
      },
    ],
  },
  {
    id: 'ev.contract.bridge-or-long-term',
    // A young player finishing his first deal: bridge or bet long?
    conditions: { maxAge: 23, contractYearsRemaining: 1, minPotential: 78, maxImportance: 74, minSeasonPct: 50, inMinors: false },
    weight: 3,
    speaker: 'agent',
    headline: `{last}'s agent asks about his next deal`,
    scene:
      `{name} is {age}, and his deal is up after the season. His agent wants to know what you're thinking. "Do you want to sign him long-term, or do you want something shorter first?"`,
    options: [
      {
        id: 'long-term',
        label: `"Long-term."`,
        effects: { morale: 10, promise: 'newDeal', extensionDiscount: 0.92 },
        outcome: `His camp will hold a lower number until the season ends. You can open extension talks from his profile.`,
      },
      {
        id: 'bridge',
        label: `"Something shorter, after the season."`,
        effects: { morale: -4, residue: 'wasShopped' },
        outcome: `The agent was hoping for more. He's going to tell {last} what you said.`,
      },
      {
        id: 'prove-it',
        label: `"He hasn't earned a long deal yet."`,
        effects: { morale: -10, roomRespect: 2, leakChance: 0.3 },
        outcome: `The agent didn't like it, and {last} didn't either.`,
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
    headline: `A reporter asks about {last}`,
    scene:
      `{name} has been playing well, and he has {pts} points this season. A beat writer asks you about it. "You stood by him {when}. Did that help?"`,
    options: [
      {
        id: 'all-him',
        label: `"All him. He did the work."`,
        effects: { morale: 6, press: 2, roomRespect: -2, remember: 'backedHim' },
        outcome: `{last} liked reading it. The coaches would have liked a mention.`,
      },
      {
        id: 'staff',
        label: `"Credit the coaching staff."`,
        effects: { morale: -3, roomRespect: 4, press: 1 },
        outcome: `The coaches appreciated it. {last} would have liked a mention.`,
      },
      {
        id: 'my-call',
        label: `"I always believed in him."`,
        effects: { morale: -4, press: 4, roomRespect: -4, leakChance: 0.2 },
        outcome: `The writer got his quote. {last} didn't like you taking the credit, and neither did his teammates.`,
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
      `{name}'s contract is up after the season, and his agent called. He brought up something you said {when}: "{said}" He wants to know if you still feel that way.`,
    options: [
      {
        id: 'mend',
        label: `"I was hard on him. I'd like him back."`,
        effects: { morale: 10, roomRespect: -2, promise: 'newDeal', remember: 'backedHim' },
        outcome: `The agent said he'd pass it on. {last} expects a contract offer now.`,
      },
      {
        id: 'business',
        label: `"That was business. So is this."`,
        effects: { morale: -6, roomRespect: 3, residue: 'wasShopped' },
        outcome: `The agent didn't get much out of you. {last} won't be happy to hear it.`,
      },
      {
        id: 'list',
        label: `Tell him you'll listen to trade offers`,
        effects: { morale: -8, roomMorale: -2, residue: 'wasShopped', act: 'list' },
        outcome: `He's on the trade block. The agent wasn't surprised.`,
      },
    ],
  },
  {
    id: 'ev.callback.asked-for-you',
    // The last time he came to the office he got your assistant.
    conditions: { sentToAgm: true, inMinors: false },
    weight: 5,
    headline: `{last} wants to talk to you, not your assistant`,
    scene:
      `{name} wanted to talk to you, not your assistant GM. "I want to hear it from you. Where do I stand?"`,
    options: [
      {
        id: 'in-plans',
        label: `"You're in my plans."`,
        effects: { morale: 10, roomRespect: 2, promise: 'iceTime', promiseKeep: 'dressed' },
        outcome: `He was glad to hear it from you. He expects to play.`,
      },
      {
        id: 'straight',
        label: `"I can't promise you anything."`,
        effects: { morale: -6, roomRespect: 7, remember: 'toldTruth' },
        outcome: `It's not what he was hoping for. He thanked you for being honest.`,
      },
      {
        id: 'apologise',
        label: `"I should have talked to you myself. What do you need?"`,
        effects: { morale: 6, roomRespect: 4, roomMorale: -1, remember: 'backedHim' },
        outcome: `He talked, and you listened. He left in a better mood.`,
      },
    ],
  },
  {
    id: 'ev.callback.owner-wants-the-name',
    // You promised the owner a name for the renewal drive; the deadline has gone.
    conditions: { ownerPromisedName: true, minSeasonPct: 75, inMinors: false },
    weight: 6,
    speaker: 'owner',
    headline: `The owner asks about your promise`,
    scene:
      `The owner called about something you promised {when}: a bigger name to go with {name}. "Are you happy with what you've done about it?"`,
    options: [
      {
        id: 'market',
        label: `"The prices were too high."`,
        effects: { board: -2, roomRespect: 4 },
        outcome: `He understood why. He still isn't happy about it.`,
      },
      {
        id: 'summer',
        label: `"I'm not done. I'll get you one."`,
        effects: { board: 1, morale: -2, remember: 'ownerPromisedName' },
        outcome: `He's going to hold you to it, the same as last time.`,
      },
      {
        id: 'own-it',
        label: `"I didn't do what I said I would."`,
        effects: { board: -3, roomRespect: 6, press: 1 },
        outcome: `He respected that you said it. He still isn't happy about it.`,
      },
    ],
  },
  {
    id: 'ev.callback.truth-teller-earns-it',
    // You told a veteran the hard truth about his role, he took it, and he played it.
    conditions: { toldTruth: true, minAge: 29, contractYearsRemaining: 1, minMorale: 50, inMinors: false },
    weight: 5,
    headline: `{last} wants to stay`,
    scene:
      `{name}'s contract is up after the season. He hasn't forgotten what you told him {when}: "{said}" He came to ask if there's a chance he can stay. "You were honest with me. I appreciated it."`,
    options: [
      {
        id: 'one-more',
        label: `"Yes. I'd like to keep you."`,
        effects: { morale: 12, roomRespect: 6, roomMorale: 3, promise: 'newDeal' },
        outcome: `He was happy to hear it, and so were his teammates. He expects a contract offer.`,
      },
      {
        id: 'summer',
        label: `"Ask me again in the summer."`,
        effects: { morale: -8, roomRespect: -3, residue: 'wasShopped' },
        outcome: `He said OK, but he was hoping for more than that.`,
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
      `{name} has played {sgp} games, and he's tired. Your goalie coach wants to rest him. {last} disagrees. "I'm fine. I want to play."`,
    options: [
      {
        id: 'coach-plan',
        label: `"Listen to the goalie coach."`,
        effects: { morale: -6, roomRespect: 4, residue: 'wasDismissed' },
        outcome: `He didn't like the answer, and he told you so.`,
      },
      {
        id: 'ride-him',
        label: `"You're the starter. Play."`,
        effects: { morale: 8, roomRespect: -3, promise: 'iceTime', promiseKeep: 'dressed' },
        outcome: `He was happy with that. He expects to keep playing, tired or not.`,
      },
    ],
  },
  {
    id: 'ev.milestone.thousandth-game',
    // Ten games or fewer from a thousand.
    conditions: { minGamesToThousand: 1, maxGamesToThousand: 10, inMinors: false, scratched: false },
    weight: 6,
    headline: `{last} is close to 1,000 games`,
    scene:
      `{name} is getting close to his 1,000th game. "My family wants to be there. Would the club help with that?"`,
    options: [
      {
        id: 'full-night',
        label: `"Of course. The club will look after them."`,
        effects: { morale: 12, roomMorale: 4, board: -1, remember: 'backedHim' },
        outcome: `He was happy, and so were his teammates. The club is paying for the trip.`,
      },
      {
        id: 'quiet',
        label: `"Of course. Tell me how many tickets you need."`,
        effects: { morale: 6, roomMorale: 1, press: -2 },
        outcome: `That was fine with him. He just wanted his family there.`,
      },
      {
        id: 'later',
        label: `"We don't do that during the season."`,
        effects: { morale: -10, roomMorale: -3, residue: 'wasDismissed' },
        outcome: `He said he understood. His teammates thought he deserved better.`,
      },
    ],
  },
  {
    id: 'ev.room.captain-out-long',
    // The captain is out for weeks: who carries the C?
    conditions: { isLeader: true, nursingInjury: true, minInjuryGames: 15, inMinors: false },
    weight: 4,
    headline: `{last} asks about the C while he's hurt`,
    scene:
      `{name} is your captain, and he's going to be out for a while. "Do I keep the C, or do you want somebody else to wear it while I'm hurt?"`,
    options: [
      {
        id: 'keep-it',
        label: `"It's yours."`,
        effects: { morale: 8, roomMorale: -1, remember: 'backedHim' },
        outcome: `He was happy to hear it. He's still your captain.`,
      },
      {
        id: 'room-decides',
        label: `"I have to think about it."`,
        effects: { morale: -4, roomMorale: 3, roomRespect: 2, residue: 'wasDemoted' },
        outcome: `He said he was fine with that. You could tell he wasn't.`,
      },
    ],
  },
  {
    id: 'ev.minors.europe-offer',
    // A depth pro in the minors with a real offer from a European club.
    conditions: { inMinors: true, minAge: 25, maxGamesPlayed: 299, maxPotential: 75 },
    weight: 3,
    speaker: 'agent',
    headline: `{last}'s agent asks about Europe`,
    scene:
      `{name} is {age} and in the minors. His agent called. "He'd like to try Europe. If you don't need him, would you release him?"`,
    options: [
      {
        id: 'release',
        label: `Release him`,
        effects: { morale: 8, roomRespect: 5, roomMorale: -1, remember: 'backedHim', act: 'release' },
        outcome: `He's a free agent. His agent thanked you for it.`,
      },
      {
        id: 'look',
        label: `Call him up instead`,
        effects: { morale: 6, roomMorale: -2, promise: 'iceTime', promiseKeep: 'dressed', act: 'callUp' },
        outcome: `He's up with the big club, and he expects to dress.`,
      },
      {
        id: 'depth',
        label: `"We need the depth. He stays."`,
        effects: { morale: -12, roomRespect: -4, residue: 'wasDismissed' },
        outcome: `He stays in the minors. He wanted to go, and he's not happy about it.`,
      },
    ],
  },
  {
    id: 'ev.room.rookie-dinner',
    // A rookie and the oldest bill in hockey.
    conditions: { maxAge: 22, maxGamesPlayed: 25, minSeasonGp: 20, inMinors: false },
    weight: 2,
    speaker: 'agent',
    headline: `{last} got the bill for the rookie dinner`,
    scene:
      `The veterans took {name} out for the rookie dinner and left him the whole bill. He didn't complain. His agent did. "He won't say anything about it, so I will."`,
    options: [
      {
        id: 'tradition',
        label: `"I'm staying out of that."`,
        effects: { morale: -4, roomRespect: 4, residue: 'wasDismissed' },
        outcome: `{last} paid the bill. The veterans were glad you stayed out of it.`,
      },
      {
        id: 'word',
        label: `Talk to the veterans about it`,
        effects: { morale: 4, roomMorale: -3, roomRespect: -2 },
        outcome: `{last} was glad somebody said something. The veterans weren't.`,
      },
      {
        id: 'cover',
        label: `Have the club pay half of it`,
        effects: { morale: 6, board: -1, leakChance: 0.3, remember: 'backedHim' },
        outcome: `The club paid half, and {last} thanked you for it.`,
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
