import type { XY, Zone } from './geometry'
import type { PlayerRef, TeamRef } from './ids'

/**
 * THE KEYSTONE (see docs/ARCHITECTURE.md §4).
 *
 * Everything reads from this stream. Both engines emit it; both renderers, the
 * box-score builder, and the calibrator consume it. This contract must not need
 * a rewrite — variants may be ADDED over time, but existing variant shapes are
 * frozen.
 *
 *   - The full-fidelity engine emits the dense stream (positions on every
 *     event → animatable).
 *   - The quick-sim engine emits a sparse subset of the SAME type (shots, goals,
 *     penalties; no carry/pass positions) — same contract, less resolution.
 *
 * Renderers never compute outcomes. They interpolate positions between events
 * and play canned animations keyed off `type`. That rule is enforced here by
 * the type system: a renderer is handed `GameEvent[]` and nothing else.
 */

/** Strength state a goal was scored under. */
export type GoalStrength = 'ev' | 'pp' | 'sh' | 'en'

/**
 * Fields on every event.
 *   t      — game-clock seconds elapsed within the period.
 *   period — 1..3 for regulation, 4+ for overtime periods.
 */
export interface GameEventBase {
  t: number
  period: number
  /**
   * Additive (agent engine, W3 S3): absolute PLAYBACK seconds since the opening
   * faceoff. The agent engine stops the period clock (`t`) at every whistle, as
   * the NHL does, while the line-up, the change and the celebration still take
   * real time on screen: `playT` keeps running through them. Consumers that
   * place events on a playback timeline (renderers, replays, detectors) use it
   * when present (see `playAbsT` in @domain/streamTime); box scores and clock
   * displays keep reading `t`. Absent → the event's place is period base + t.
   */
  playT?: number
}

export type FaceoffEvent = GameEventBase & {
  type: 'faceoff'
  zone: Zone
  winner: PlayerRef
  pos: XY
  /** Additive (agent engine): the centre who lost the draw. */
  loser?: PlayerRef
  /**
   * Additive (agent engine): period clock (s) at which every skater was set
   * on his spot and the linesman could drop the puck — the lining-up phase
   * runs from the whistle to `setAt`, the drop is at `t`.
   */
  setAt?: number
  /** Additive (agent engine): neither centre won it clean — a tie-up / scrum at the dot before the puck squirts out. */
  tieUp?: boolean
  /** Additive (agent engine, W3 S3): `setAt` on the playback timeline (absolute s, like `playT`); the period clock is stopped while the men line up. */
  setPlayT?: number
}

export type CarryEvent = GameEventBase & {
  type: 'carry'
  player: PlayerRef
  from: XY
  to: XY
}

/** How a pass was played (additive; agent engine). */
export type PassKind = 'tape' | 'saucer' | 'stretch' | 'dToD' | 'drop' | 'rim' | 'oneTimerFeed'

export type PassEvent = GameEventBase & {
  type: 'pass'
  from: PlayerRef
  to: PlayerRef
  a: XY
  b: XY
  completed: boolean
  /** Additive (agent engine): release speed in mph. */
  speedMph?: number
  /** Additive (agent engine): what kind of pass it was. */
  kind?: PassKind
  /** Additive (agent engine): the opponent who picked it off, when not completed. */
  interceptedBy?: PlayerRef
  /** Additive (agent engine, W3 S2): seconds the passer was committed to the release before the puck left (its event time). */
  releaseS?: number
  /** Additive (agent engine, W3 S2): seconds the receiver needs to settle it (not his to use until then; one-timers 0). */
  settleS?: number
}

/** How a shot was released (additive; agent engine). */
export type ShotType = 'wrist' | 'snap' | 'slap' | 'backhand' | 'oneTimer' | 'tip'

/**
 * Additive (agent engine, 2026-12-22, WORK-QUEUE W): where a shot on goal went on the net, named from the
 * goalie's side - `Glove` is his catching side, `Blocker` his stick side. `top` is top shelf (just under the bar),
 * `mid` waist to shoulder, `lowGlove` / `lowPad` pad height on the glove / blocker side, `fiveHole` between his
 * pads, `ice` flat along the ice.
 */
export type ShotSpot = 'topGlove' | 'topBlocker' | 'midGlove' | 'midBlocker' | 'lowGlove' | 'fiveHole' | 'lowPad' | 'ice'

/** Additive (agent engine, 2026-12-22): what the goalie stopped a shot with. */
export type SaveWith = 'glove' | 'blocker' | 'chest' | 'pad' | 'stick'

/** Where a shot came from, as the engine decided it (additive; agent engine). */
export type ShotOrigin = 'rush' | 'cycle' | 'point' | 'rebound' | 'oneTimer' | 'scramble'

export type ShotEvent = GameEventBase & {
  type: 'shot'
  shooter: PlayerRef
  from: XY
  target: XY
  /** 0..1 shot quality; drives sim outcome AND renderer drama cues. */
  danger: number
  /** Additive (agent engine): release type, speed in mph, origin, odd-man count. */
  shotType?: ShotType
  speedMph?: number
  origin?: ShotOrigin
  oddMan?: { attackers: number; defenders: number }
  /** Additive (agent engine, W2): seconds the shooter wound up (committed → release); renderers time the swing to it. */
  windupS?: number
  /** Additive (agent engine): set on a tip. See TipSource. */
  tippedFrom?: TipSource
  /** Additive (agent engine): on a tip, seconds from this event (the original release) until the puck reaches the tipper's stick at `from`. */
  tipAfterS?: number
  /**
   * Additive (agent engine, 2026-12-07): the goalie at the release - how far (ft) he was from the
   * spot that squares him to this puck, and the share (0..1) of the mouth that left open over what
   * he would leave from there. (`target.y` is now where the shot is going on the goal line.)
   */
  goalieOffFt?: number
  goalieGap?: number
  /**
   * Additive (agent engine, 2026-12-22): the spot on the net it went for (see ShotSpot) and how high (ft above
   * the ice) it was when it reached the goalie or the goal line. Absent at an empty net and on older streams.
   */
  spot?: ShotSpot
  spotZ?: number
  /**
   * Additive (agent engine, 2026-12-24): where to DRAW the release, when that is not `from`: a backhand leaves his backhand side, and the
   * engine keeps the puck on his forehand. The frames around it lead there and back. `from` is still where the shot was judged from.
   */
  drawnFrom?: XY
}

/**
 * Additive (agent engine, 2026-12-07): HOW a goal beat the goalie, so the picture can show the cause.
 *   - `moving`: he was still travelling across (a pass through the slot, a one-timer): the open side of the net;
 *   - `deked`: he went with the fake and the puck went the other way;
 *   - `screened`: bodies on his sightline at the release;
 *   - `downAndOut`: a rebound while he was still down from the first save;
 *   - `tipped`: redirected in front of him;
 *   - `cleanBeat`: set and square, beaten by the shot;
 *   - `emptyNet`: nobody home.
 * `side`: which way it went by him across the rink (+1 toward +y, -1 toward -y); `y`: where it
 * crossed the goal line (normalized like every y); `goalieOffFt`: how far he was from his set spot.
 */
export interface GoalBeat {
  how: 'moving' | 'deked' | 'screened' | 'downAndOut' | 'tipped' | 'cleanBeat' | 'emptyNet'
  side: 1 | -1
  y: number
  goalieOffFt: number
}

/**
 * Additive (agent engine): who really shot a TIPPED puck. For a `shot` /
 * `missedShot` with `shotType: 'tip'`:
 *   - `t` / `playT` are the moment the ORIGINAL shot leaves the point man's stick;
 *   - `shooter` is the man credited (the tipper, as the NHL scores it) and `from`
 *     is where the tip happens (his stick, where the puck changes direction);
 *   - `tippedFrom.by` is the man who shot it, `tippedFrom.from` where he released
 *     it, `tippedFrom.shotType` / `windupS` how (his swing ends at this event);
 *   - `tipAfterS` later the puck reaches the tipper: his touch is at `playT + tipAfterS`.
 * No other shot type has a second man: a one-timer and a rebound are released by `shooter` at `from` at `t`.
 */
export interface TipSource {
  by: PlayerRef
  from: XY
  shotType: ShotType
  windupS?: number
}

/**
 * Additive variant (agent engine): an unblocked attempt that MISSED the net —
 * wide, high, or off the iron. Not a shot on goal (box scores ignore it; the
 * NHL records ~14 per team-game).
 */
export type MissedShotEvent = GameEventBase & {
  type: 'missedShot'
  shooter: PlayerRef
  from: XY
  /** Where it went by the net (goal-line coordinates). */
  target: XY
  result: 'wide' | 'high' | 'post'
  /** Additive (agent engine, 2026-12-13): on `result: 'post'`, which iron it rang off. */
  iron?: 'post' | 'crossbar'
  shotType?: ShotType
  speedMph?: number
  /** Additive (W2): seconds the shooter wound up (see ShotEvent.windupS). */
  windupS?: number
  /** Additive (agent engine): set on a tip (see TipSource). */
  tippedFrom?: TipSource
  /** Additive (agent engine): on a tip, seconds from this event until the puck reaches the tipper's stick at `from`. */
  tipAfterS?: number
  /** Additive (agent engine): see ShotEvent.drawnFrom. */
  drawnFrom?: XY
}

/**
 * Additive variant (agent engine): a contested puck — along the boards, in
 * front of the net, or loose — fought over by both teams, and who came out
 * with it (null when the whistle went first).
 */
export type BattleEvent = GameEventBase & {
  type: 'battle'
  kind: 'boards' | 'netFront' | 'loosePuck'
  pos: XY
  players: PlayerRef[]
  winner: PlayerRef | null
  durationS: number
  /** Additive (agent engine, W3 S2): a tie-up's hold — both men committed this long before somebody won it. */
  holdS?: number
}

/** The move a puck carrier puts on a defender or the goalie. */
export type DekeKind = 'forehandBackhand' | 'toeDrag' | 'shoulderFake' | 'wide'
/**
 * What left the defender open to it: his stick had just gone for the puck and missed, he was flat-footed, skating across, turned the wrong way,
 * on the wrong side of the carrier, or too close to turn with him.
 */
export type DekeOpen = 'jab' | 'flat' | 'crossing' | 'turned' | 'wrongSide' | 'close'

/**
 * Additive variant (agent engine): a carrier's 1-on-1 move, emitted when the
 * move STARTS. It plays out over ~0.4–0.7 s of game time before the shot or
 * pass that follows it (renderers animate the stickhandle across that window).
 * `on` is the defender or goalie it was put on; `success` is whether he was
 * beaten (a failed deke ends in a poke check / takeaway or a smother).
 */
export type DekeEvent = GameEventBase & {
  type: 'deke'
  by: PlayerRef
  on?: PlayerRef
  kind: DekeKind
  success: boolean
  pos: XY
  /** Additive: why the man was open (absent: he was set, the carrier did not see it, or it is the goalie). `jab`: his missed `pokeCheck` came within the 0.5 s before. */
  open?: DekeOpen
  /** Additive: the side the puck goes to (+1 / -1 in y) and how long the move lasts (s of game time). */
  exit?: 1 | -1
  durS?: number
}

/**
 * Additive variant (agent engine): a defender's stick-reach attempt to take
 * the puck off a carrier (poke / stick lift / sweep), whether it worked or
 * not. A successful one is usually followed by a takeaway.
 */
export type PokeCheckEvent = GameEventBase & {
  type: 'pokeCheck'
  by: PlayerRef
  on: PlayerRef
  success: boolean
  pos: XY
  /** Additive (agent engine, 2026-12-13): from behind a carrier with nobody else goal-side - the breakaway stick-lift. */
  fromBehind?: boolean
  /** Additive (agent engine, 2026-12-25): what his stick did - a poke at the puck, a lift of the carrier's stick, a whack down at puck and stick. Absent = a poke. */
  move?: StickMove
}

/** Additive (agent engine, 2026-12-25): the kinds of stick check (PokeCheckEvent.move). */
export type StickMove = 'poke' | 'lift' | 'whack'

export type SaveEvent = GameEventBase & {
  type: 'save'
  goalie: PlayerRef
  rebound: boolean
  pos: XY
  /** Additive (agent engine, 2026-12-07): where the puck met him (`pos` is his middle): the side he reached to. */
  at?: XY
  /** Additive (agent engine, 2026-12-13): feet he slid across between the release and the save (set from 3 ft: a sliding save). */
  across?: number
  /** Additive (agent engine, 2026-12-22): where the shot was going (the shot event's spot) and what he stopped it with. */
  spot?: ShotSpot
  saveWith?: SaveWith
}

export type GoalEvent = GameEventBase & {
  type: 'goal'
  scorer: PlayerRef
  assists: PlayerRef[]
  strength: GoalStrength
  pos: XY
  /** Additive (agent engine, 2026-12-07): how the goalie was beaten. */
  beat?: GoalBeat
  /** Additive (agent engine, 2026-12-22): where it went in (see ShotSpot) and how high (ft) it crossed the line. */
  spot?: ShotSpot
  spotZ?: number
  /** Additive (2026-12-26): which goal of his night it is, this one included. Written on cut tapes only, which have lost the
   *  ones before it; in a whole game's stream it is counted. */
  tonight?: number
}

/** What kind of check it was (additive; agent engine). */
export type HitKind = 'boards' | 'openIce' | 'finish' | 'battle'

export type HitEvent = GameEventBase & {
  type: 'hit'
  by: PlayerRef
  on: PlayerRef
  pos: XY
  /** Additive (agent engine): impact 0 (a bump) … 1 (a thunderous hit). */
  force?: number
  /** Additive (agent engine): boards pin / open ice / finishing a check / a battle collision. */
  kind?: HitKind
  /** Additive (agent engine): the target had the puck (or had just moved it). */
  targetHadPuck?: boolean
  /** Additive (agent engine): the target went off his feet (down for ~1–1.5 s). */
  knockdown?: boolean
  /** Additive (agent engine): the target was pinned against the boards after the hit. */
  pinned?: boolean
  /** Additive (agent engine, W3 S2): seconds the man hit is committed (stagger, fall and get-up, or pinned). */
  receiverS?: number
  /** Additive (agent engine, 2026-12-14): which way the man hit was driven, hitter to him at contact (unit vector in feet, pos's axes). */
  push?: XY
}

export type PenaltyEvent = GameEventBase & {
  type: 'penalty'
  player: PlayerRef
  infraction: string
  minutes: number
  /** Additive (2026-12-29): two of his club's penalties were running, so his clock starts this many game seconds after the call (sooner if a power-play goal ends one). */
  waitS?: number
  /** Additive (agent engine): the player who drew the penalty. */
  drawnBy?: PlayerRef
  /** Additive (agent engine, 2026-12-23): a trip put `drawnBy` on the ice: when (absolute playback s, like `playT`; the call itself comes at the whistle), where, and the way he was going (ft/s). */
  fell?: { playT: number; pos: XY; vel: XY }
  /** Additive (agent engine, 2026-12-25): the moment of the foul itself on `drawnBy`, whatever it did to him: when (as `fell`), where, and the way he was going (ft/s). */
  fouled?: { playT: number; pos: XY; vel: XY }
}

export type TakeawayEvent = GameEventBase & {
  type: 'takeaway'
  by: PlayerRef
  from: PlayerRef
  pos: XY
}

export type GiveawayEvent = GameEventBase & {
  type: 'giveaway'
  player: PlayerRef
  pos: XY
}

export type BlockedShotEvent = GameEventBase & {
  type: 'blockedShot'
  shooter: PlayerRef
  blocker: PlayerRef
  pos: XY
  /** Additive (agent engine, 2026-12-13): the blocker laid out in the lane, well out from the shooter. */
  dive?: boolean
}

export type LineChangeEvent = GameEventBase & {
  type: 'lineChange'
  team: TeamRef
  onIce: PlayerRef[]
  /** Additive (agent engine): changed during live play (true) vs at a whistle. */
  onTheFly?: boolean
}

/** Why play stopped — additive optional field; consumers must tolerate absence. */
export type StoppageReason = 'offside' | 'icing' | 'goalieFreeze' | 'penalty' | 'goal' | 'other'

/**
 * What exactly stopped play (additive, agent engine, W3 S3) — finer than the
 * frozen `StoppageReason` union, which it leaves alone (owner decision: a
 * `detail` string, not a wider union). It also fixes where the faceoff goes
 * (NHL rule 76; see @engine/analysis/faceoffRule).
 */
export type StoppageDetail =
  | 'offsideCarried' // carried over the line with a man ahead: neutral-zone dot outside that zone
  | 'offsideTouch' // delayed offside, touched in the zone: neutral-zone dot outside that zone
  | 'offsideShot' // delayed offside, a shot on goal: the offending side's end
  | 'icing' // the icing side's end
  | 'goalieFreeze' // that goalie's end, the side the puck was on
  | 'puckOutOfPlay' // over the glass: nearest dot in that zone
  | 'boardPin' // frozen along the boards: nearest dot in that zone
  | 'misc' // high stick, hand pass, net off: nearest dot in that zone
  | 'penalty' // a penalty called: the offending side's end
  | 'fight' // a fight: nearest dot in that zone
  | 'goal' // centre ice
  | 'injury' // additive (2026-12-14): a man is down hurt: nearest dot in that zone

export type StoppageEvent = GameEventBase & {
  type: 'whistle' | 'periodEnd' | 'gameEnd'
  pos?: XY
  reason?: StoppageReason
  /** Additive (agent engine, W3 S3): see StoppageDetail. */
  detail?: StoppageDetail
  /** Additive (agent engine, W3 S3): the team whose infraction it was (offside, icing, a penalty) or whose goalie froze it. */
  team?: TeamRef
  /** Additive (agent engine, 2026-12-13): after a freeze, the men shoving round the net and for how long (dead time, s). */
  scrum?: { players: PlayerRef[]; s: number }
  /** Additive (agent engine, 2026-12-13): the man sent off has a word with the referee, for `s` seconds. */
  jaw?: { player: PlayerRef; s: number }
}

/**
 * Additive variant (agent engine, W3 S3): a team changed its tactics, lines or
 * goalie at a stop point (never in live play). `stop` is the stop point's index
 * in the game (every whistle and goal counts, from 0; intermissions are
 * `kind: 'period'`). Emitted when the change takes effect.
 */
export type ScorePlan = 'protect' | 'easeOff' | 'pushTie' | 'push' | 'own'
export type TacticChangeEvent = GameEventBase & {
  type: 'tacticChange'
  team: TeamRef
  what: 'tactics' | 'lines' | 'goalie' | 'timeout' | 'score'
  /** Additive (2026-12-29), what = 'score': the coach plays the score (agent engine EASE_OFF); 'own' = back to his own plan. */
  plan?: ScorePlan
  /** Additive, with `plan`: which bench. */
  side?: 'home' | 'away'
  /** Additive (2026-12-30), what = 'goalie': the shelled starter and the man who relieves him. */
  goalies?: { out: PlayerRef; in: PlayerRef }
  /** The tactics fields changed (what = 'tactics'). */
  fields?: string[]
  at: { kind: 'stop'; index: number } | { kind: 'period'; period: number }
}

/**
 * Additive variant (agent engine): a fight, as a timed sequence at a stoppage
 * (src/engine/agent/fight.ts). Emitted ONCE, when the gloves drop (`t` is the
 * stopped period clock, `playT` the drop on the playback timeline), carrying
 * the whole plan so a renderer can choreograph it: beats are seconds after the
 * drop. The two fighting majors follow as ordinary `penalty` events when the
 * men reach the box (`boxAt`). Consumers that do not draw fights ignore it.
 */
export type FightBeatKind = 'drop' | 'square' | 'helmet' | 'grab' | 'punch' | 'clinch' | 'down' | 'tired' | 'linesmen' | 'separate' | 'escort'
export interface FightBeat {
  kind: FightBeatKind
  /** Seconds after the gloves dropped. */
  at: number
  /** Whose beat it is (helmet: whose helmet came off; down: who went down). */
  by?: 'home' | 'away'
  hand?: 'R' | 'L'
  landed?: boolean
  heavy?: boolean
  how?: 'punch' | 'takedown'
}
export type FightEnding = 'knockdown' | 'takedown' | 'tired'
export type FightEvent = GameEventBase & {
  type: 'fight'
  /** The home and away combatant. */
  home: PlayerRef
  away: PlayerRef
  /** Where they meet (normalised rink coords, like every pos). */
  pos: XY
  beats: FightBeat[]
  /** Linesmen have them apart / they are led off / both are in the box (s after the drop). */
  separateAt: number
  boxAt: number
  durationS: number
  ending: FightEnding
  /** Who had the better of it (null = a draw). */
  winner: PlayerRef | null
  /** Who went to the ice, if anybody. */
  down: PlayerRef | null
  thrown: { home: number; away: number }
  landed: { home: number; away: number }
  /** Hurt in the fight: he does not return tonight. */
  injured: PlayerRef | null
  /** Why it started: answering a hit (the code) or a game that boiled over. */
  cause: 'code' | 'boilover'
  /** Additive (agent engine): the facts behind `cause`, all from this game's own stream, for the broadcast to say why. */
  why?: FightWhy
}
/** What the game knew when the gloves dropped (every field a fact already in the stream). */
export interface FightWhy {
  /** A `code` fight: the hit being answered (its `hit` event is earlier in the stream), and who answers for it. */
  hit?: { by: PlayerRef; on: PlayerRef; period: number; t: number; penalty?: string; knockdown?: boolean }
  /** The last hit one of the two fighters threw on the other tonight before this (not the hit above), and how many there were. */
  between?: { by: PlayerRef; on: PlayerRef; period: number; t: number; count: number }
  /** The score when they dropped them. */
  score: { home: number; away: number }
  /** Hits thrown by both clubs so far tonight. */
  hits: number
  /** The heat the two clubs carried into tonight from their rivalry and earlier meetings (0 none .. 1), as the shell handed it in. */
  carried?: number
}

/** What hurt him (InjuryEvent). */
export type InjuryCause = 'hit' | 'boards' | 'block' | 'tangle' | 'nonContact' | 'fight'
/**
 * Additive (agent engine, 2026-12-14): a man goes down hurt and does not return tonight. At the moment it happens;
 * the seconds after it are filled in as they are known (absent when the period ended first).
 */
export type InjuryEvent = GameEventBase & {
  type: 'injury'
  player: PlayerRef
  team: TeamRef
  pos: XY
  cause: InjuryCause
  /** How it looked, not how bad it is: he got himself off, or he was helped off. The diagnosis is the career's. */
  severity: 'light' | 'serious'
  /** The man who hit him, tangled with him, fought him, or whose shot he blocked. */
  byPlayer?: PlayerRef
  /** The team-mates who go to him (and, when serious, take him off). */
  helpers?: PlayerRef[]
  /** Playback seconds after this event: the whistle, he starts to get up, he sets off, he is off the ice. */
  whistleS?: number
  riseS?: number
  goS?: number
  offS?: number
}

/** One skater's position at a single tick. */
export interface SkaterSnapshot {
  player: PlayerRef
  pos: XY
  /**
   * Additive (agent engine): body facing in radians (atan2 in rink feet; 0 =
   * toward +x). Differs from the direction of travel when a defenceman skates
   * backward or a player pivots — renderers may use it to orient the rig.
   */
  facing?: number
  /**
   * Additive (agent engine, W3): the skater's role in his team's current shape
   * (e.g. "DZ_SD" strong-side D in the defensive zone). For detectors and a
   * future coaching overlay; renderers may ignore it.
   */
  role?: string
  /**
   * Additive (agent engine, W3): the job he is executing in that role, as a
   * short name ("puck", "chase", "mark:<player id>", "spot", "change"…). A
   * change of job is a re-plan; detectors count them (target flips).
   */
  job?: string
  /**
   * Additive (agent engine, W3 S2): the action he is committed to on this
   * frame (src/engine/agent/constraints.ts ActName: "windup", "release",
   * "pass", "receive", "deke", "poke", "lifted", "hit", "stagger",
   * "down", "pin", "pinned", "tieUp", "set", "save"), and ctT the
   * seconds into it. Absent = skating / free. Renderers may time clips to it.
   */
  act?: string
  actT?: number
}

/**
 * A positional snapshot of the whole sheet at one tick. Only the full-fidelity
 * engine emits these (the quick-sim omits them). Renderers interpolate puck and
 * skater positions between consecutive frames; discrete events (shot/goal/hit)
 * are layered on top as animation cues.
 */
export interface ShootoutTry {
  round: number // one-based
  side: 'home' | 'away'
  shooter: PlayerRef
  goalie: PlayerRef
  attack: 1 | -1
}

export type ShootoutStart = GameEventBase & ShootoutTry & { type: 'shootoutStart' }
export type ShootoutFinish = 'shotInStride' | 'slowWaitAndPick' | 'fiveHole' | 'toeDragShot'
  | 'forehandTuck' | 'backhandTuck' | 'backhandRoof' | 'forehandRoof' | 'oneHandReach'

export type ShootoutEnd = GameEventBase & ShootoutTry & {
  type: 'shootoutEnd'
  finish?: ShootoutFinish
  puckControl?: number
  made: boolean
  result: 'goal' | 'saved' | 'missed' | 'post' | 'poked'
  shotType?: ShotType // absent on a poke
  deke?: DekeKind
  spot: ShotSpot
  releasePlayT: number
  from: XY
  target: XY // final puck position, including contact on a save
  spotZ: number // feet
  goalieRead: 'bite' | 'hold' | 'poke'
}

export function nominalGoal(e: GameEvent): boolean {
  return e.type === 'goal' && e.period >= 4 && !e.assists.length && e.pos.x === 0 && e.pos.y === 0
}

export type FrameEvent = GameEventBase & {
  type: 'frame'
  /** Hard cut between tries. Only the defending goalie is on the ice. */
  shootout?: ShootoutTry
  home: SkaterSnapshot[]
  away: SkaterSnapshot[]
  homeGoalie: SkaterSnapshot
  awayGoalie: SkaterSnapshot
  puck: XY
  puckCarrier: PlayerRef | null
  /** Additive (agent engine): puck height above the ice in feet (chips, saucers, clears). */
  puckZ?: number
  /**
   * Additive (agent engine, 2026-12-24): the carried puck handled side to side. `puck` above already has it in; this is how far (ft, + = the
   * carrier's forehand side) it was moved from where the sim had it, so a renderer can lead the hands by it. Absent = not moved.
   */
  puckSway?: number
  /** He holds the carried puck to one side with a man near him, 0..1 (puckSway.ts): no swing in it. Absent = not. */
  puckHeld?: number
  /**
   * Additive (agent engine, W3 S4): each side's phase and the play its system
   * runs in it, "phase:play" ("forecheck:2-1-2", "dzone:collapse",
   * "breakout:reverse", "regroup:controlled"); absent outside those phases.
   * For the system-legibility detector (VT15) and a coaching overlay.
   */
  homeSystem?: string
  awaySystem?: string
  /** Additive (agent engine, 2026-12-13): the side riding a momentum surge (after a goal, a big hit, a long spell pinning them in). */
  surge?: 'home' | 'away'
  /**
   * Additive (agent engine, W3 S6): the player (skater or goalie) a free puck
   * bounced off since the previous frame - skates, shins, a body, the pads. A
   * touch the frame's carrier cannot show (offside: who propelled it over the
   * line; icing: it was touched).
   */
  puckTouch?: PlayerRef
  /**
   * Additive (agent engine, W3 S6): a delayed offside is open against this
   * side (its attackers must not touch the puck in the zone until they tag up).
   * Detectors: a man leaving a free puck alone then is obeying the linesman.
   */
  delayedOffside?: 'home' | 'away'
  /**
   * Additive (agent engine, W3 S7): where the play is about to be, for the
   * camera - the carrier's next stride, the man a pass is going to, or where
   * a free puck will be (the puck path predictor), pulled a little toward the
   * skaters near it. Normalized like `puck`; live play only.
   */
  focus?: XY
}

export type GameEvent =
  | ShootoutStart
  | ShootoutEnd
  | FaceoffEvent
  | CarryEvent
  | PassEvent
  | ShotEvent
  | SaveEvent
  | GoalEvent
  | HitEvent
  | PenaltyEvent
  | TakeawayEvent
  | GiveawayEvent
  | BlockedShotEvent
  | LineChangeEvent
  | StoppageEvent
  | FrameEvent
  | MissedShotEvent
  | BattleEvent
  | DekeEvent
  | PokeCheckEvent
  | TacticChangeEvent
  | FightEvent
  | InjuryEvent

export type GameEventType = GameEvent['type']

/** A full game (or a slice of one) as the ordered stream every consumer reads. */
export type GameStream = GameEvent[]

/** Narrowing helper for consumers that switch on a single variant. */
export const isEvent = <T extends GameEventType>(
  ev: GameEvent,
  type: T
): ev is Extract<GameEvent, { type: T }> => ev.type === type
