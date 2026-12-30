/**
 * 3D rink renderer — implements MatchRenderer using three.js.
 *
 * Architecture:
 *   - Pure math/data helpers live in math.ts, pose.ts, palette.ts, rinkShape.ts
 *     (unit-testable, no THREE).
 *   - arena.ts builds the static world (ice, boards, bowl, crowd, video board, IBL).
 *   - athlete.ts owns the procedural player rigs + instanced body parts.
 *   - This file owns playback, the per-frame pose/puck/camera pipeline, event
 *     cues, lights and the post chain (MSAA → bloom → ACES output).
 *   - 1 unit = 1 foot; rink is 200ft × 85ft; y-up world.
 *   - Normalized domain positions mapped via normXtoWorld / normYtoWorld.
 *   - Wall-clock playback loop: setAnimationLoop drives clockPos forward.
 *   - MatchView emitted on every frame (matching 2D semantics exactly).
 */

import { drawByKind, driverIdle, materialsOf, programOf, texturesOf } from './warmDraw'
import { breathe, OpeningCancelled, openingShare, programsReady, type OpeningStep } from './opening'
import { resolveSkinTone } from '../domain/skinTone'
import { newBodyDyn, stepBodyDyn, type BodyDyn } from './bodyDynamics'
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { type MatchTimeline, type PosSnapshot } from '@render2d/timeline'
import { madePicture, readyPictures } from '@render2d/clubArt/customUniforms'
import type { MatchRenderer, MatchView, RinkColors, PlayerLabels } from '@render2d/rendererContract'
import type { GameEvent, GameStream, PlayerId } from '@domain'
import { boxSchedule, boxPose, crossing, toBox, type Stay } from './penaltyBox'
import { callerCost } from './signalMotion'
import { gesture, officialCalls, signal, signalDuration, type Call } from './officialSignals'
import { shootoutTakes, takeAt, type Take as ShootoutTake } from '@render2d/broadcast/shootout'
import { tryAngle, tryCamera } from './camera/shootout'
import { tryShape } from './goalie/shootout'
import { addMarks, blowsOn, nominalGoal, playAbsT } from '@domain'
import { planNight, nightAt, holdsAt, toLocal, type Night } from './goalie/night'
import { tapsFor, winner, WINNER, type Tap } from './goalie/after'
import { blend, type Shape } from './goalie/shapes'
import { CHEER_S } from './goalie/shoots'
import { eyesOn, type Eyes } from './goalie/eyes'
import { gloveMiddle, poseGoalie } from './goalie/goalieRig'
import { beatenShape, beatenTurn, LOOP, postStand } from './goalie/beaten'
import { DRINK_OUT, DRINK_S, drinkStand, poseDrink } from './goalie/drink'
import { BOTTLE, bottleGeometry, bottleMaterial, HOLDER, holderGeometry, jetGeometry, lightBottleGeometry } from './bottle'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  normXtoWorld,
  normYtoWorld,
  springStep,
  springLeadS,
  followLeadStep,
  type FollowLead,
  snapSpring,
  clampTurnRate,
  jerseyNumber,
  extractCues,
  cameraTargetFor,
  overheadFraming,
  endzoneChooseEnd,
  puckCarriedOffset,
  puckTrackStep,
  pickupStep,
  PUCK_HANDOFF_HL,
  clampToRink,
  gameStepDt,
  capLookYaw,
  broadcastFraming,
  followHeadingStep,
  type FollowHeading,
  type PuckTrack,
  softDeadzone,
  emaStep,
  clampSpeed,
  wrapAngle,
  cameraFovFor,
  celebrationTarget,
  type CameraPreset,
  type EventCue,
  type Spring1D,
} from './math'
import { advanceStridePhase, strideRateHz, skaterPose, bankTurn, pathTurn, goaliePose, celebrationWeight, crowdExcitement, facingTarget } from './pose'
import { effortRateHz, newSkateEffort, stepSkateEffort, type SkateEffort } from './skateEffort'
import { coverBody, newCover, stepCover, type CoverState } from './coverPuck'
import { newRush, RUSH, stepRush, type Rush } from './carrierRush'
import { POKE_IN, newPress, newTurnIn, pressBody, pressChase, stepJab, stepPress, stepTurnIn, TURN_IN, type PressState, type TurnIn } from './pressStick'
import { followStep, type Spring } from './springs'
import { benchIdles, easeFace, idleFace, type BenchIdle, type Face } from './benchIdle'
import { manShare, markFade } from './camera/markFade'
import { seedOf } from './motion/style'
import { START_V_S, startSpeeds } from './startSpeed'
import { CLIMB, climbAt, climbMove, climbPose, type ClimbMove, type ClimbWay } from './climb'
import { CORE, SkatingCore } from './motion/core'
import { LastWord, type PassWord, keepHold, type Kept } from './motion/lastWord'
import { skatesOnIce, TieStance } from './motion/tieStance'
import { BodyWord } from './motion/bodyWord'
import { addAsk, noAsk, plugFor } from './motion/plugs'
import { ARM_DRIVE, loosely } from './armDrive'
import { ELBOW_WAY } from './elbowWay'
import { HABITS, bladeAim, newHabits, ownNumber, postureHip, postureLean, splitLook, stepHabits, strideSurge, type HabitInput, type HabitState } from './skaterHabits'
import { Arena, NET_X, REFLECT_LAYER, BOARD_H } from './arena'
import { ManLighting } from './manLight'
import { FootShade } from './footShade'
import type { SheetSource } from './iceWear'
import { accentOf, type CrowdColours } from './crowdImpostor'
import { CrowdMoods } from './crowdMood'
import { isLoud } from './clubCrowd'
import { AthleteBatch, AthleteRig, RIDE, athleteMaterial, visorGlassMaterial, type PoseOverlay } from './athlete'
import { plateOnIce, viewerProbeEnabled, type ProbeFrame, type ProbeGeometry, type ProbePosture, type ProbeRig, type ProbeSink } from './viewerProbe'
import { isLance, isOneHanded, measureGrip, type GripSample } from './gripTruth'
import { measurePosture } from './postureTruth'
import { blendGrip, chooseGrip, gripBend, PUCK_HOLD_TAU, type GripInput, type GripState, type GripWeights, type HabitPose } from './gripState'
import { loadAthleteAssets, loadOwnerAssets, mergeClips, type AthleteAssets, type BakedClip, type OwnerAssets, type OwnerTextures } from './gltfAthlete'
import { carryPoint, carryShare } from './captureTouch'
import { CaptureSkating } from './captureSkating'
import { SkateAhead } from './captureAhead'
import { captureHinge, followPalms, settleCapture } from './capturePose'
import { LiveBlend } from './liveBlend'
import { boardRoom } from './boardRoom'
import { CAPTURE_BLEND, CaptureBlend } from './captureBlend'
import { CLIPS, withMocapClips } from './animCatalog'
import { ArtStyleRuntime, artStyleSpec, type ArtStyle, type BankSpec } from './artStyle'
import { AtlasUploader, type Rect } from './atlasUpload'
import { applyKitDetail, kitDetailTexture } from './kitDetail'
import { letGo } from './letGo'
import { dropShadow, holdEvery, OneShadow, Parked, quietBones } from './lessWork'
import type { HouseState } from './houseLights'
import { StickBatch } from './stickBatch'
import { JerseyCloth } from './jerseyCloth'
import { Swing, snugCuffs } from './swing'
import { FootagePass, type ClassicLook } from './classic/footage'
import { bareSkull, growHair, oldKit, oldMen, woodenGoalieStick, woodenStick } from './classic/oldGear'
import { OLD_STICKS } from './stickMesh'
import { OwnerKitPainter, buildOwnerAtlasCanvas, clothesMaterial, gearMaterial, loadClothesNormal, loadTexture, visorMaterial } from './ownerKit'

/** A player's slot in a jersey atlas (canvas px, top-left origin). */
function slotRect(atlas: HTMLCanvasElement, slot: number): Rect {
  const S = atlas.width / ATLAS_GRID
  return { x: (slot % ATLAS_GRID) * S, y: Math.floor(slot / ATLAS_GRID) * S, w: S, h: S }
}

interface OwnerRoleTex {
  clothesN: THREE.Texture
  gearD: THREE.Texture
  gearN: THREE.Texture
}
import { ActionLayer } from './animLayer'
import { blockedReleases } from './blockedRelease'
import { BLOCKED, Choreographer, DEKE_CLIP, extractActionCues, type ActionCue, tipSplits, FACEOFF_LEAD_S, type HitLanded, type LocoMode } from './choreo'
import { GATHER_S, HitPhysics, ragdollWeight } from './hitPhysics'
import { ShadowDepth } from './shadowDepth'
import { HelmetCamera } from './camera/helmet'
import { MotionBlurPass } from './motionBlur'
import { ContactShadePass } from './contactShade'
import { LENS, LensBlurPass } from './lensBlur'
import { applyFightBlow } from './fightPhysics' // PHYSICS-HITS hook
import { boardsRoom, nearestBoards } from './rinkShape'
import { ESCORT_WALK_S, FightStager, clearOf, extractFights, fightAt, fightProps, beyondThem, gloveFall, dropGlove, linesmenSpots, STICK_OFF_S, type FightProp, type StagedFight } from './fightChoreo'
import { bareHands as glovesOff, FightSolver, GLOVES_OFF_S, lyingPoints } from './fightPose' // FIGHT-POSE hook
import { markedAt, putMarks } from './faceMarks'
import { wholeCloth, wholeGear, wholeVisor, type WholeTex } from './wholeSkater'
import { FollowSkeleton } from './follow'
import { SteadyPace } from './steadyPace'
import { AutoQuality } from './autoQuality'
import { buildOf } from './build'
import { facesOffCard, headStart, loadManFace, putFace, readFacesAhead, type FaceUniforms, type ManFace } from './manFace'
import { BEARD_CUTS, cutHair, hairCloth, PLAIN_LINE, putLook, type HairUniforms } from './manHair'
import { coachHair } from './wholeCoach'
import { dressHair, hairOf, Heads } from './cup/heads'
import { NEW_SKATER, newGearMaterial, newLayout, newVisorMaterial, shadeCloth, wearFace, type NewSkaterTex } from './newSkater'
import { goalieGear, paintGoalie, type GoalieUniforms } from './goalieGear'
import { gearAccent, gloveColour, helmetFor, kitFor, kitFromArt, maskColours, type Kit } from './palette'
import { paintArtSlot } from './kitPaint'
import { edgeOf, sewLogo } from './sewnLogo'
import { ATLAS_GRID, ATLAS_REGIONS, buildAtlasCanvas, paintJerseySlot, paintOfficialSlot, paintSuitSlot } from './textures'
import { ICE_DOTS, RINK_HALF_W } from './iceCanvas'
import { assignRigs, capStep, type RigMode } from './lineChange'
import { layoutLabels, type LabelRequest, type PlacedLabel } from '@render2d/labelLayout'
import { MOMENT_CHOREOGRAPHY, type MomentCue, type ShotCue } from '@render2d/broadcast/types'
import { BroadcastCamera, fallbackFocus, type BroadcastInput } from './camera/broadcast'
import { cameraPath, puckAhead, turnovers } from './camera/ahead'
import { GOALIE_REACT_S, GOALIE_TURN_S, goalieReactPose, reactionsFor, type GoalieReaction } from './goalieReact'
import { LONG_SHOT_FT, netPoint, shotWindowAt, type ShotMark } from './camera/shotFrame'
import { Director, LINESMAN_EYES, REF_EYES, type DirectorPace, type DirectorShot } from './camera/director'
import { refereeLens, roomForReferee, signalStop } from './camera/refereeRoom'
import { BENCH_RIDE, BOX_DOOR, CROWD_POSE, seatedFor, seatedPush, seatedStand, signFacing, StandCamera } from './camera/directorCams'
import { assignBench, benchAssistantSpot, benchCoachSpot, benchGoalieSpot, benchHash, benchLook, benchSpots, BENCH_BOTTLES, benchCellys, stickHand, withStick, benchVariety, benchWalkAt, benchWalkS, boxSpot, seatVariants, BENCH_CX, BENCH_FLOOR_Y, BENCH_STAND_Z, DEJECTEDS, type BenchAct, type BenchLook, type BenchMood, type BenchSpot } from './benchPeople'
import { STICK_LEN_FT, propStickGeometry } from './stickMesh'
import { deadWindowAt, whistleLook, deadWindowsOf, type DeadWindow } from './camera/stoppages'
import { atOnce, netViewSteps, openingSteps, planSave, planTight, REPLAY_CAM, ReplayCamera, type ReplayMode } from './camera/replay'
import { OverheadPath } from './camera/overhead'
import { ClearLine, LATER_S, type Mover, onHisWay } from './camera/clearLine'
import { COMING_HOME } from './camera/comingHome'
import { HatRain } from './hatRain'
import { HATS_VIEW_S, HatNight } from '../render2d/hats'
import { hatsPose } from './camera/directorCams'
import { FINAL, finalLens, finalMeet, HORN, hornMan, hornWalk, inHisNet, type Won } from './hornLook'
import { closeUpPose, FIGHT_PUSH, lensBlocked, MARKED_SHOT, fightPush, markedPose, CUT_END_BEFORE_DROP_S, CUT_WAIT_MS, fightCloseUpPose, fightAxisStep, fightCutNow, fightHidden, fightNormal, fightSideKept, FIGHT_TURN, type CameraCutConsumer, type CameraCutRequest, type FightLens } from './camera/cuts'
import { largestCover, projectNdc, type BodyPart, type CamPose } from './camera/project'
import { loadArenaArt, type ArenaArt } from './arenaArt'
import { crowdUp, PregameStage, type Show } from './pregame/stage'
import { ShowPucks } from './pregame/pucks'
import { OnIce as AfterMen, showProps, type DrawnMan } from './cup/onIce'
import { planAfter, type AfterInput } from './cup/plan'
import { LightShow } from './pregame/lightShow'
import { boardKeyOf, boardPicture, type BoardArt } from './pregame/boardShow'
import { tributePicture, tributeScene, type BoardTribute } from './tributeBoard'
import { RisingBanner } from './pregame/bannerNight'
import { carpet, Honoured } from './pregame/honoured'
import type { NightMan } from './pregame/numberNight'
import { agedFace, between, greyAt, laterHead, shownSkin } from './faceAge'
import { own } from './cup/man'
import { bannerFontReady } from './rafterBanner'
import { planShow, planShowSteps, type ShowClub, type ShowInput } from './pregame/show'
import type { ShowLength } from '@render2d/broadcast/pregameScript'
import { bodyPose, restUntil, standPose } from './pregame/bodies'
import type { RafterBanner } from './textures'
import { officialSpots, clearSpot, crewSpot, refWay, afterGoal, BENCH_CLEAR, simFacingOf, OFFICIALS, PACE, cruiseFor, newWalk, readZone, squareUp, walkTo, type OfficialRole, type Walk } from './officials'
import { OfficialSkating } from './officialSkating'
import { CREW_WAY, lookAhead, type Ahead } from './crewWay'
import { extractIronHits, extractSurges, surgeAt, extractStoppageBeats, beatWeight, scrumPairs, SURGE, type IronHit, type SurgeSpan, type Scrum, type Jaw } from './matchMarks'
import { Inertializer } from './inertia'
import { approachHandle, approachPush, approachCarry, DEKE_PUCK, tryHandle, dekeBody, dekeFollow, dekeTarget, dekeWait, lineFree } from './dekeMove'
import { armsOf, backhandFor, contactOf, JAM, jamFor, LOAD_FROM, moveFor, rushOf, shotAt, shotPose, tipFor, TIP_REACH, type PlannedShot, type ShotMove } from './shotMoves'
import { seatLowerGlove, atOwnLean, downEase, keyArm, keyDown, keyWhole, stickInHand, clearHold, keyRig, noteDown, stickInGlove, type DownEase } from './swingRig'
import { GETUP, KNEELING, getupPose, type GetupKind } from './getupPose'
import { DOWN_CLEAR, STAND_CLEAR, StickRoom, bodyCaps, wayClear } from './downClear'
import { softShadowParams } from './softShadow'
import { QUALITY_LADDER, QUALITY_LAST, QUALITY_MODE_STEP, type QualityMode } from './qualityLadder'
import { IceSpray, SPRAY } from './iceSpray'
import { ARM_ROOM } from './armRoom'
import { elbowSide, leanOver, layStick, CARRIED, turnAtBoards, type BenchTurn, armsKey, BENCH_ARMS, hang, poseBenchArms, restArms } from './benchArms'
import { applyMove, hold, manMood, moveAt, onTheWay, seek, stepBump, type BenchMove, type Bump } from './benchMoves'
import type { Rail } from './rail'
import { idleAt, idleW, kneesPose, lookYaw, TAP_SPOT, tapLift, type IdleCue, type IdleKind, type IdleSense } from './idleLife'
import { BACKHAND_FROM, PASS_SPOT, passMoveFor, passPose, passQuick, TAKE, SHIELD, shieldPose, takeGo, takeHands, takePose, type PassMove, type PassPose, type PlannedPass, PASS_FACE, passFacing } from './passMoves'
import { ManWear, sweatAt } from './manWear'
import { noMirror, takeArena } from './arenaMirror'
import { START_BODY, startWeight, strokeAt, strokeBody, type Stroke, type StrokeKind } from './strokeBody'
import { GAIN, keeps, startTake, stepTake, takeReach, type Take } from './takePuck'
import { backStep, CARRY_BACK, newBack, type Back, newOff, offRoom, offStep, type Off, asideStep, newAside, type Aside } from './carryAside'
export { CARRY_BACK, CARRY_OFF, CARRY_ASIDE } from './carryAside'
import { HANDLE_BODY, HANDLE, handleSwing, stickhandle, wantHandle, type Handled } from './stickhandle'
import { PuckPath } from './puckPath'
import { WALL_POSE, extractWallTies, wallBlade, wallFacing, bulkApart, wallKick, type Bulk, wallShove, wallSide, wallStyle, type WallMan, type WallTie } from './boardBattle'
import { FootLock, followSpring } from './footLock'
import { INJURY_POSE, bentAt, extractInjuries, fallOf, injuryAt, type InjuryScene } from './injuryScene'
import { LOW_GLOVE, PUSH, besideHim, byHim, forRig, himPose, mixBody } from './injuryPose'
import { HIT_BODY, MEET, bendEnd, bendRig, checkClearance, hitBend, hitterBend, joltOf, meetShare, meetShift, meetTime, throwOf, type HitBeat, type HitBend } from './hitBody'
import { clearLens, renderFromHelmet } from './rigSections'
import { goalRoom, holdRoom } from './goalRoom'
import { quietGesture, settleEdges } from './scorerGesture'
import { keepGrip, stickTap } from './goalFinish'
import { clearFree, soundArm, noLoneArm, swingFree, poseRaise } from './loneArm'
import { answerOf, poseAnswer, tamePoint, posePoint, restFinger } from './pointCelly'
import { GLIDE, GoalGlide } from './goalGlide'
import { clearOwn, clearShafts, greet, greetPlace, standScorer, standTall } from './goalContact'
import { GoalGather, previousReaction, goalAngle, goalEnergy, rise, GATHER_END } from './goalGather'
import { hash01 } from './animCatalog'
import { FOUL_STICKS, foulPose } from './foulStick'
import { bareHands, fingers, handShapes } from './officialHands'
import { lyingGear, lyingGlove, rawHands } from './fightGear'
import { doorSpot, leaveStep, WAY_ROUND, wayRound, type OnIce } from './wayRound'
import { dropFingers, centreBlade, crouchRig, faceoffRoom, FACEOFF_POSE, FACEOFF_POSE_END, LINESMAN, linesmanBend, stanceAt, wingFrom, wingHold, WING_SET, wingSet, type FaceoffCue, type FaceoffRole } from './faceoffPose'
import { extractBlocks, blockAt, BLOCK, DIVE, type ShotBlock, extractNetTies, extractRebounds, tieAt, braceRig, jabTarget, trunkSurface, trunkGap, reachClear, clearLowHand, saveArm, restoreArm, NET_TIE, REBOUND_JAB_S, REBOUND_JAB_FT, REBOUND_JAB_ARC, type NetTie, shoveBody } from './netFront'

// ── Name labels (screen space, E1 / F-18) ──────────────────────────────────
// Only the carrier and the players near the puck get a name — like FM — at a
// constant readable pixel size, de-conflicted so they never overlap.
/** Plates on the men around the puck too, not only on the man who has it. */
const LABELS_NEAR: boolean = false
const LABEL_NEAR_FT = 24
const LABEL_GOALIE_NEAR_FT = 28
const LABEL_MAX = 5

/** Bench gates on the far boards (home bench at x = -26, away at +26, matching arena.ts). */
/** Bench doors — the agent engine's own (agentSim BENCH_GATE: x ∓22 on the far boards). */
const BENCH_GATE = { home: { x: -22, z: RINK_HALF_W - 1.5 }, away: { x: 22, z: RINK_HALF_W - 1.5 } } as const
/** The bench floor behind the boards, where a changing man hops to / from. */
const BENCH_Z = RINK_HALF_W + 3
/** Penalty boxes, near side either side of centre (arena.ts buildPenaltyBoxes). */
const PENALTY_BOX = { home: { x: -9, z: -(RINK_HALF_W + 3) }, away: { x: 9, z: -(RINK_HALF_W + 3) } } as const
/** A change within this far of the door is drawn through it; farther, the sim moved him (seek, stoppage). */
const DOOR_NEAR_FT = 12
/** Between two officials as one skates past the other (ft): nearer, they are one striped shape from the seats. */
const CREW_PASS_FT = 4.5
/** He starts over the boards no further along them than this from his own place there (ft). */
const CLIMB_NEAR_FT = 4
/** Between a man coming over the boards and the next man there, coming or going (ft): they lean and carry a stick. */
const PASS_FT = 3.4
/** A bench's boards are climbed no further from its door than this (ft). */
const BENCH_HALF_FT = 12
/** The men going on get up from the bench so long before they climb over (s; `far` those with a long way), and climb over no further than this from their door (ft). */
const GO_S = { near: 1.4, far: 2.3, along: 5 } as const
/** From the bench to the ice (s). */
const LAND_S = 0.75
/** Skating through the penalty box's door (ft/s). */
const HOP_SPEED = 16
/** Into the climb's own path from wherever and however fast he comes to it (s, half of what is left). */
const CLIMB_IN = { z: 0.09, x: 0.16 }
/** Standing spots along each bench (arena.ts: 30 ft benches centred on the gates). */

/**
 * Athlete source: 'owner' = the owner-supplied rigged athletes imported by
 * `npm run import:owner-assets` (git-ignored; see gltfAthlete loadOwnerAssets),
 * with the Blender clips filling every action they lack; 'blender' = the rigged
 * glTF bodies + authored clips built by scripts/blender; 'procedural' =
 * athlete.ts's code-built bodies; 'auto' = owner if built locally, else
 * blender (each falls back to the next if loading fails). Locomotion: 'code' =
 * the integrated procedural stride, 'clip' = the authored cycles phase-locked
 * to the sim, 'hybrid' = code stride + authored crossovers / backward skating.
 * Owner athletes default to 'clip' (their own skating cycles).
 */
export interface Render3dOptions {
  athletes?: 'auto' | 'owner' | 'blender' | 'procedural'
  locomotion?: LocoMode
  /** Video-mocap pilot clips stand in for their slots (animCatalog withMocapClips). Off by default. */
  mocap?: boolean
  /** Art-direction look test (artStyle.ts): 'tvBroadcast' is the default and the only look the game offers. */
  artStyle?: ArtStyle
  /** Motion blur on the players, sticks and puck (motionBlur.ts): 0 = off (default), 1 = light. */
  motionBlur?: number
  /** 'auto' (default) = full detail, stepping down when frames run slow; the others hold one step (qualityLadder.ts). */
  quality?: QualityMode
  /** Blood in fights (faceMarks.ts; default); off = bruises only. */
  fightBlood?: boolean
  /** An even pace on a screen faster than the PC (steadyPace.ts; default), or every picture as soon as it is there. */
  steadyPace?: boolean
  /** Told how far the opening is, 0..1 (opening.ts). */
  onOpening?: (share: number, step: OpeningStep) => void
  /** The night as an old broadcast (classic/footage.ts, classic/oldGear.ts); absent = today's picture, no pass, nothing changed. */
  classic?: ClassicLook
  /** True once nobody wants this match any more: the opening stops and create() throws OpeningCancelled. */
  cancelled?: () => boolean
}
// Bake-off verdict (docs/graphics/BLENDER-PIPELINE.md): the Blender body wins;
// the code stride stays (locked to sim speed), authored cycles add crossovers +
// backward skating, authored actions ride on top. Procedural is the fallback.
export const RENDER3D_DEFAULTS: Required<Omit<Render3dOptions, 'onOpening' | 'cancelled' | 'classic'>> = { athletes: 'auto', locomotion: 'hybrid', mocap: false, artStyle: 'tvBroadcast', motionBlur: 0, fightBlood: true, quality: 'auto', steadyPace: true }

// Regulation size (3" across, 1" thick); the halo does the work at distance.
const PUCK_R = 0.125
const PUCK_H = 0.083

// ── Spring half-lives ───────────────────────────────────────────────────────
const PLAYER_FOLLOW_HL = 0.09
/** A carried puck further than this from the carrier's drawn root is not reached for (the carry keeps its spot). */
const CARRY_REACH_FT = 6.5
/** A swing's blade keeps the puck only while the sim's puck is within this of it (ft; W3 S4). */
const SWING_HOLD_FT = 2.5
/** A wind-up keeps the puck on the drawn blade while it is within this of the sim's puck (ft); beyond, it waits. */
const WINDUP_HOLD_FT = 12
/** ... following the sim's carried puck with this half-life (s). */
const WINDUP_FOLLOW_HL = 0.05
/** A carried puck rides the drawn blade while within this of the sim's puck (ft; VT17's bound is 1). */
const CARRY_SIM_FT = 0.8
/** A pass is drawn onto its receiver's blade from this far out (ft). */
const CATCH_FT = 7
/** ... by at most this much (ft). */
const CATCH_SIM_FT = 0.25
/** A carrier opens his shoulders until his puck is this far to his forehand side (ft) ... */
const CARRY_OPEN_FORE = 1.5
/** ... by at most this yaw (rad) ... */
const CARRY_OPEN_MAX = 0.4
/** ... or this, to a puck beside or behind him. */
const CARRY_TURN_MAX = 1.3
/** A puck coming to a one-timer / one-touch pass is drawn onto his blade over this last beat before contact (s) ... */
const ARRIVE_S = 0.22
/** ... while the sim's puck can still get there by then: no further off than a pass covers in the time left (ft/s; the engine's pass cap is 95) plus this (ft) ... */
const ARRIVE_FTS = 100
const ARRIVE_FT = 3
/** ... and the drawn puck, a few feet behind the sim's since the feed left the passer's blade, need not outrun a shot to make it (ft/s). */
const ARRIVE_MAX_FTS = 140
/** ... and a shot on its way to a man who tips it: the hardest, and what it is drawn behind the sim's. */
const TIP_MAX_FTS = 220
/** A frame this near before a tip's contact (share of a frame) is the one that shows it: the puck is not held for the next as well. */
const TIP_SHOWN = 0.15
/** The front of a shin or a skate, off the ankle (ft). */
const LEG_FACE_FT = 0.35
/** Upper-body turn to a pass target / incoming pass / the net on a shot (setEventStream passAims): window lead before the release, follow after, ease, and the most the torso turns off the chest facing (rad). */
export const FACE_AIM = { on: true, leadS: 0.35, shotLeadS: 0.5, followS: 0.2, easeS: 0.15, maxRad: 0.7 }
/** No man's id: the tracker re-bases its handoff blend on the frame after a directly drawn puck. */
const PUCK_REBASE_KEY = '\u0000rebase'
/** A puck drawn away from the blade of a man in his wind-up comes onto it no faster than this (ft/s; a hard pass is 95). */
const WINDUP_JOIN_FTS = 100
/** A swing's contact is shown by the first frame drawn after it, when that frame is no later than this (game s). */
const CONTACT_FRAME_S = 0.1

/** setHelmetPlayer's id for the referees' view, and how much nearer (ft) the other referee must be to take it over. */
export const REF_HELMET = REF_EYES
export const LINESMAN_HELMET = LINESMAN_EYES
const REF_SWAP_FT = 35

/** A hurt man within this of the near boards (ft) is hidden by them from the broadcast camera. */
const HURT_BOARDS_FT = 16

/** Bench men re-posed in one frame at most, and how many frames a calm bench takes to go round. */
const BENCH_BUDGET = 10
const BENCH_TURNS = 4
/** ...and from the wide camera, where a man there fills less than this share of the picture's height: his head is a few dots. */
const BENCH_TURNS_FAR = 10
const BENCH_FAR_SHARE = 0.2

/** From straight above a name plate stands this far clear of the man (px; his ring is 15 round him). */
const OVERHEAD_PLATE_PX = 16

/** The wide camera goes at most this far from the man fouled towards the referee who calls it (ft; the picture is about 80 wide). */
const FOUL_PULL_FT = 22
/** About how fast an official goes to his next place (ft/s), for a lens that has to know where he will be. */
const CREW_FTS = 14

// ── Camera follow tuning (calm broadcast) ───────────────────────────────────
// Pipeline: puck → soft dead-band → slow EMA → focus speed limit → critically
// damped spring. The broadcast shot is deliberately slow and heavy, like a
// real operator on a fluid head; the tighter presets stay more responsive.
const CAMERA_TUNING: Record<CameraPreset, { tauX: number; tauZ: number; maxFocusSpeed: number; springHL: number }> = {
  // tighter zone framing (D3) needs a little less lag than the old wide shot
  broadcast: { tauX: 0.4, tauZ: 1.0, maxFocusSpeed: 60, springHL: 0.45 },
  director: { tauX: 0.4, tauZ: 1.0, maxFocusSpeed: 60, springHL: 0.45 },
  action: { tauX: 0.4, tauZ: 1.0, maxFocusSpeed: 60, springHL: 0.45 },
  helmet: { tauX: 0.4, tauZ: 1.0, maxFocusSpeed: 60, springHL: 0.45 },
  // (off the tape, evened out there: camera/overhead.ts)
  overhead: { tauX: 0.8, tauZ: 0.8, maxFocusSpeed: 60, springHL: 0.03 },
  endzone: { tauX: 0.6, tauZ: 0.6, maxFocusSpeed: 80, springHL: 0.5 },
  follow: { tauX: 0.45, tauZ: 0.45, maxFocusSpeed: 90, springHL: 0.45 },
}

// Hard cap on how fast each preset's view may yaw (rad/s). The follow cam
// peaked at 3,856°/s before (audit D1); a TV operator pans ≲ 30–60°/s.
const MAX_CAM_YAW_RATE: Record<CameraPreset, number> = {
  broadcast: (30 * Math.PI) / 180,
  director: (30 * Math.PI) / 180,
  action: (30 * Math.PI) / 180,
  helmet: Infinity,
  overhead: Infinity,
  endzone: (60 * Math.PI) / 180,
  follow: (60 * Math.PI) / 180,
}

// Soft dead-band around the focus: puck motion inside it never moves the shot.
const PLAY_FOCUS_DEADZONE_X = 6.0   // ft on the long axis
const PLAY_FOCUS_DEADZONE_Z = 5.0   // ft on the width axis

// ── Orientation turn-rate clamp ─────────────────────────────────────────────
// Max body rotation speed: ~200°/s. Prevents whips on direction reversal and the
// twitch that the sim's constant micro-steering caused at 270°/s.
/**
 * A watched game runs at this share of real time at "1x" (Rink3dRenderer.pace). 0.85 from 2026-12-05 (the owner:
 * "try .85") to 2026-12-07; back to real time after the owner set the game beside an NHL broadcast clip and found
 * ours "way too slow". Measured the same way on both pictures the skaters were not slower than the broadcast's;
 * the 15% was all playback.
 */
export const WATCH_PACE = 1
/** The sim's own facing of one man in a frame, as a renderer yaw (nothing when the frame has none). */
function simYawOf(f: Extract<GameEvent, { type: 'frame' }> | null, id: string): { yaw?: number } {
  const a = f ? [...f.home, ...f.away].find((m) => (m.player as string) === id)?.facing : undefined
  return a === undefined ? {} : { yaw: Math.atan2(Math.cos(a), Math.sin(a)) }
}
const MAX_TURN_RATE_RAD_PER_SEC = (Math.PI * 200) / 180
/** ... and while he swings (a shot, a pass, a deke): his body keeps its line. */
const SWING_TURN_RATE_RAD_PER_SEC = (Math.PI * 60) / 180
/** A shooter's body is at most this far off the line to the net at his release, turning from this long before it, at this rate. */
const SHOT_FACE_MAX = (70 * Math.PI) / 180
/** ... and a backhand's: side-on, the puck on the far side of him. */
const BACK_FACE_MAX = (85 * Math.PI) / 180
const SHOT_FACE_LEAD_S = 0.9
const SHOT_TURN_RATE_RAD_PER_SEC = (Math.PI * 150) / 180
// Facing follows a SMOOTHED direction of travel, not the per-frame velocity.
const FACING_VEL_TAU = 0.3
/**
 * A skate turns to the way it travels (skateHeading) over this long (game s) ...
 * A stride at speed is half a second and a skate is down for a fifth of one: at
 * 0.05 s the turn arrived as the skate left the ice again, and the recovering skate
 * came down toe-out at 30 ft/s and slid 8-15 ft/s across its blade (motion-probe).
 */
const SKATE_TURN_TAU_S = 0.016
/** ... turning at most this fast (rad per game s). Off: 12 takes the flick out of the fold (max 64 -> 33 deg) but the
 * blades skid more (13.7 -> 14.7% of on-ice frames over 3 ft/s, seed 3); docs/3D-ANIM-HANDOFF.md 2026-12-21. */
const SKATE_TURN_RATE = Infinity
/** ... and runs heel-first only once the travel is this far (rad) past square to the blade, and back. */
const SKATE_FOLD_HOLD = 0.35
interface SkateTrack { x: number; z: number; off: number; back: boolean }
/** ... starting this far above its rest height (ft), full from the first: it lines up on its way down, as a skater sets his blade before it lands. */
const SKATE_TURN_LIFT_FT = [0.1, 0.45] as const
/** The drawn blade's middle stays this far inside the boards (ft): the turn takes a few frames, so it starts before the wall. */
const STICK_OFF_BOARDS_FT = 0.6
/** A skater on the motion core: how far ahead he sees the boards with his stick (s), and how hard it may be swung round (rad/s²). */
/** A defender backing up in front of the puck carrier (feet away, rad off his nose, ft/s): easier to stay in than to start. */
const kindOfGuard = (ft: number, off: number, speed: number, ahead: number, on: boolean): boolean =>
  speed > 5 && ahead < -0.6 * speed && ft > 5 && ft < (on ? 20 : 16) && off < (on ? 0.9 : 0.6)
const WALL_AHEAD_S = 0.14
const WALL_TURN_MOST = 70
// Action clips that are really locomotion: the stick stays on the ice through them (groundStick).
const GROUNDED_CLIPS = new Set(['hockey_stop', 'skate_start', 'stickhandle'])
/** Grips an event sets at once (gripState.ts); the others wait out GRIP_DWELL_S. */
const EVENT_GRIPS = new Set<GripState>(['carry', 'receive', 'faceoff'])
const GRIP_DWELL_S = 0.35
/** Clips that swing the stick on purpose (shots, passes, dekes, pokes, the draw). */
/** localStorage read that never throws (private windows, previews). */
function safeLocal(k: string): string | null {
  try {
    return window.localStorage.getItem(k)
  } catch {
    return null
  }
}

/** The clips a skater's own carriage (skaterHabits.ts) lives alongside; anything else (a check, the boards, a fall) has his body. */
const HABIT_CLIP = /^(hold_|skate_|hockey_stop$|stickhandle$|pass$|poke$|shot_|deke_|receive|catch)/
const SWING_CLIP = /^(shot_|pass$|deke_|poke$|faceoff_draw$|faceoff_tieup$)/
/** … and clips where the body is thrown about on purpose (a check given or taken, a fall, a celebration): VT17 doesn't judge the grip through them. */
const ACTION_CLIP = /^(shot_|pass$|deke_|poke$|faceoff_draw$|faceoff_tieup$|check|hit_|pinned_|getup|celly_)/

const smoothstep01 = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

// ── Movement limits ─────────────────────────────────────────────────────────
// Nothing on the ice moves faster than an elite skater: a residual teleport in
// the stream (faceoff resets, a stoppage) becomes a skate, never a snap.
const MAX_RENDER_SPEED = 40   // ft/s
const DEPART_SPEED = 30       // heading off to the bench
/** How a man who was down when his line was changed gets going once he is up (ft/s²). */
const UP_ACCEL = 14
/** ...and how hard a man leaving for the bench may push, turn or stop on his way (ft/s²): he goes from the speed he has. */
const LEAVE_ACCEL = 48
/** A shot release the drawn shooter is led onto (sim time, shooter id, puck start in world ft). */
type ShotRelease = { t: number; by: string; x: number; z: number; st?: string; tx?: number; tz?: number; /** the sim's own facing then (renderer yaw) */ yaw?: number; /** a backhand whose puck was brought to that side of him */ back?: boolean }
/**
 * SHOT_SWEEP (Match logic 4c, owner: "the shooter is side-on with his stick swinging out to his RIGHT, away from the net"):
 * where each shot clip's blade sweep points relative to his chest (deg, left-shot terms; a right shot is the mirror),
 * measured on the owner rig (blade sweep through the release: wrist -62, snap -78, one-timer -18). Through the shot window
 * his body is turned HALF that offset off the shot line: the whole offset put the sweep on the line (median 36 deg off)
 * but the follow-through then wrapped out to the other side; half of it puts the sweep at a median 42 deg (was 62, within
 * 70 deg of the net before) and the follow-through up and at the target, seen from a camera at the net (seed 5, the shot at
 * 499.5 s). A backhand sweeps to the other side.
 */
export const SHOT_SWEEP: { on: boolean; deg: Record<string, number> } = { on: true, deg: { wrist: -31, snap: -39, oneTimer: -9, slap: -9, backhand: 31 } }
const DEPART_TIMEOUT_S = 2.2  // a departing player is off the ice by this (a change is quick)
/** The longest walk to the door (a stoppage change from the far end), then he hops regardless. */
const DEPART_WALK_MAX_S = 10
/** How fast the fight close-up's lens follows the pair turning (s): slow, it never swings on a punch. */
const FIGHT_AXIS_TAU_S = 1.2
/** The fight lens's move round its arc / back / up when a man comes too near it (wall s; FIGHT_CLEAR). */
const FIGHT_LENS_TAU_S = 0.5
/** The wide camera leaves the men led off from a fight this long before the draw at the latest (s). */
const LED_TILL_S = 4
/** How far ahead the fight lens looks at a skater's path for its clearance (s). */
const FIGHT_LENS_LOOKAHEAD_S = 0.7
/** The fight close-up drifts this far each way round the pair (deg), one way and back in about 2 pi times this (wall s). */
const FIGHT_ORBIT_DEG = 9
/** The close picture of a marked man is held this long at the most: on his way off, and in the box (game s). */
const MARKED_S = 3.6
const SEATED_S = 2.8
const FIGHT_ORBIT_S = 4.5
/** The drawn puck's track key once a goal is in (a dead puck finishes its path into the net; puckTrackStep's free-puck speed cap is for live play). */
const GOAL_PUCK_KEY = '#goal'
/**
 * The release lead (VT30): from `pre` s before a shot until `post` after it the
 * shooter's drawn root is led so his blade sits on the puck's start; full from
 * `hold` before to `after` after, at most `maxFt` off the sim, on a quicker spring.
 */
/** The carrier drawn back from his puck (carryStand): at most this far, this quickly, no faster than this; his middle stays `wallFt` off the
 *  boards and `manFt` off a man behind him (he comes off him at `giveS` ft/s). */
/** A puck about to be his: looked for this far ahead (s), drawn onto the blade over the last `easeS` by at most `pullFt`, the rest over
 *  `settleS` after; he reaches for it over `reachS`; a blade comes down no nearer than `nearFt`, so he eases back for it at `ftS` (least, most, per ft/s of his skating). */
const CATCH = { lookS: 0.5, reachS: 0.42, easeS: 0.15, pullFt: 0.9, settleS: 0.25, nearFt: 4.2, ftS: [2.5, 5, 0.15] } as const
/** Room behind a man who stands back from his puck: what he likes to have to a man and to the boards, and what he must have (ft). */
const CARRY_STAND = { wallFt: 3.2, wallHardFt: 2, manFt: 3.4, hardFt: 2.8, giveS: 10 } as const
const RELEASE_LEAD = { pre: 0.5, hold: 0.12, after: 0.08, post: 0.4, maxFt: 1.0, followHL: 0.035, touchFt: 3.5 } as const
/** Action clips over which a skater's skates stay on the ice (footLock.ts GROUND): the stick actions. */
/** The net-front glove's reach eases on and off over this long (s). */
const NF_REACH_TAU_S = 0.1
/** The whole net-front glove correction eases over this (s), whatever the reach chose this frame. */
const NF_CORR_TAU_S = 0.08
/** The bank into a turn to the carrier's / tie-up's upright lean and back (s). */
const UPRIGHT_TAU_S = 0.18
/** The scorer's celebrations (celly.py). */
const SCORER_CLIP = /^celly_(knee|pump|swipe|drag|snipe|up|point|raise|ear|outta)$/
const SKATES_DOWN_CLIP = /^(shot_|pass|deke_|poke|stickhandle|mocap_shot|skate_start|hockey_stop)/
/** A round soft dot (white, alpha falling off): a snowflake up close is no square. */
function softDot(): THREE.DataTexture {
  const n = 16, d = new Uint8Array(n * n * 4).fill(255)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) d[(y * n + x) * 4 + 3] = 255 * Math.max(0, 1 - (Math.hypot(x - 7.5, y - 7.5) / 8) ** 2)
  const t = new THREE.DataTexture(d, n, n)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}
const smooth01 = (u: number): number => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x) }
/** After a goal for, the men coming off in the dead time skate along their bench first (s after the goal), slowly enough for the fist bumps. */
const GOAL_LAP_WINDOW_S = 14
/** How long his men are with a goalie who scored (s from the goal: agentSim GOALIE_SCORED.least). */
const GOALIE_GOAL_S = 11
/**
 * The engine's walk after a goal (agentSim GOAL_HUG_S / GOAL_GO_S / GOAL_TAPS_S, its lane 1.1 ft in from the gate
 * line - 39.9 ft - and its file 4.2 ft apart) and where the line is drawn instead (goalLineOffset): fileFt apart, in
 * to laneZ (a body 1.6 ft off the boards), eased out over outS of the dead time after.
 */
const GOAL_LINE = { hugS: 3.6, goS: 4.6, tapsS: 3.4, outS: 2.5, simLaneZ: 39.9, simFileFt: 4.2, fileFt: 7, laneZ: 40.9, alongBoardsFt: 5 } as const
/** The water bottle on top of each net (bottle.ts), in its holder on the crossbar: where its foot stands (ft from the goal line toward the end boards; the roof's height). */
const NET_BOTTLE = { back: 0.34, y: 4.05 + HOLDER.floor } as const
/** The beaten man is at his net (his bottle and his posts within reach) when he stands this near the line and the middle (ft). */
const AT_NET_FT = { out: 2.6, side: 3.6 } as const
const LAP_SPEED = 11
/** VT29 probe: the helmet's centre above the head bone, and how near a ray may pass another man's spine / helmet before he hides it (ft). */
const HELMET_UP_FT = 0.3
const OCCLUDE_TORSO_FT = 0.75
const OCCLUDE_HELMET_FT = 0.55

/** Closest distance between segments p0-p1 and q0-q1, and where along p (0..1) it falls. */
function segSegDist(p0: THREE.Vector3, p1: THREE.Vector3, q0: THREE.Vector3, q1: THREE.Vector3): { d: number; t: number } {
  const ux = p1.x - p0.x, uy = p1.y - p0.y, uz = p1.z - p0.z
  const vx = q1.x - q0.x, vy = q1.y - q0.y, vz = q1.z - q0.z
  const wx = p0.x - q0.x, wy = p0.y - q0.y, wz = p0.z - q0.z
  const a = ux * ux + uy * uy + uz * uz
  const b = ux * vx + uy * vy + uz * vz
  const c = vx * vx + vy * vy + vz * vz
  const d = ux * wx + uy * wy + uz * wz
  const e = vx * wx + vy * wy + vz * wz
  const D = a * c - b * b
  let s = D > 1e-9 ? (b * e - c * d) / D : 0
  s = Math.max(0, Math.min(1, s))
  let t = c > 1e-9 ? (b * s + e) / c : 0
  if (t < 0 || t > 1) {
    t = Math.max(0, Math.min(1, t))
    s = a > 1e-9 ? Math.max(0, Math.min(1, (b * t - d) / a)) : 0
  }
  const dx = wx + ux * s - vx * t, dy = wy + uy * s - vy * t, dz = wz + uz * s - vz * t
  return { d: Math.hypot(dx, dy, dz), t: s }
}
// Rigs per team: up to 6 skaters on the ice + 6 skating off during a full change.
/** 5 on + 5 walking off + 5 coming on in a stoppage change (+1): no rig is ever stolen from a man still on the ice. */
const SKATER_RIGS_PER_TEAM = 16
// Body yaw eases toward its target on a critically damped spring (no chasing a
// wobbling target at the max turn rate), then the rate clamp still applies.
const FACING_HL = 0.16

// ── Animation smoothing ─────────────────────────────────────────────────────
const SPEED_TAU = 0.18        // stride-amplitude smoothing (s) — no leg flicker
/** Lean from the path, not from the body swinging round (harness: &pathbank=0 = the old lean). */
export const PATH_BANK = { on: true }
const TURN_TAU = 0.25         // bank-into-turn smoothing (s)
const SHOT_SWING_S = 0.32     // stick swing duration on a shot cue
const GOAL_CUE_S = 4.2
/** The red light behind the net after a goal, and the share of it a replay keeps (the replay stands right beside it). */
const GOAL_LIGHT = 900
const GOAL_LIGHT_REPLAY = 0.015
/** The linesman has the puck in his hand (faceoffPose.ts) for at least this long before the drop, and it falls from over the dot in this long. */
const FACEOFF_HOLD_MIN_S = 2.5
/** A helmet camera is left when one hand or body covers this much of its picture. */
const LENS_COVER_MAX = 0.1
const FACEOFF_DROP_S = 8 / 30
/** At a hit's contact each man is drawn this far from the contact point (shoulder to shoulder ≈ 2.4 ft). */
const HIT_SHOULDER_FT = 1.2        // lifetime of the goal cue (celebration cam)
/**
 * Post-goal sequence timing (s of game time from the goal), on the engine's own beats (agentSim.ts GOAL_HUG_S
 * 3.6, GOAL_GO_S 4.6, GOAL_TAPS_S 3.4): the game camera for a second, then close on the scorer while the five
 * gather on him ('celly'), a wider shot that goes with them to their bench ('bench'), and the glove taps from
 * inside the bench looking out at him going by ('crowd': the bench's reaching gloves in the foreground, no
 * bench bodies in the picture - the owner, 2026-12-06: "a shot of the player that scored ... skating past
 * bench taping gloves ... cam in a way you only see their gloves to avoid jank"). Cuts between them, no moves.
 */
export const GOAL_SEQ = { celly: 1.1, bench: 5.36, crowd: 8.3, back: 11.7, end: 11.7 } as const
/** Bench and coach close-ups, the post-goal shot to the bench and the glove-tap lens. Off: the owner,
 *  2026-12-21, "remove that cut to people on bench, anything close up on bench looks bad". */
export const BENCH_CLOSEUPS = false
type GoalPhase = 'hold' | 'celly' | 'bench' | 'crowd' | 'done'
function goalPhaseAt(t: number): GoalPhase {
  return t < GOAL_SEQ.celly ? 'hold' : t < GOAL_SEQ.bench ? 'celly' : t < GOAL_SEQ.crowd ? 'bench' : t < GOAL_SEQ.back ? 'crowd' : 'done'
}

// Atlas cells (6×6): home rigs 0-15 + G 16, away rigs 17-32 + G 33, linesman 34
// — same-team neighbours, so mip bleed between cells rarely mixes teams.
const HOME_G_SLOT = SKATER_RIGS_PER_TEAM
const AWAY_SKATER_SLOT0 = SKATER_RIGS_PER_TEAM + 1
const AWAY_G_SLOT = AWAY_SKATER_SLOT0 + SKATER_RIGS_PER_TEAM
// the linesman: a spare atlas cell, white / black stripes, black breezers + socks
const OFFICIAL_SLOT = AWAY_G_SLOT + 1
/**
 * The people off the ice (benchPeople.ts) draw from their OWN kit atlas (a
 * second 6x6): per team 16 skater figures, the backup goalie and the coach.
 */
/** 15 skater figures (18 dressed, 3+ on the ice), the backup and two coaches: one team's 18 cells of the bench atlas. */
const BENCH_SKATERS_PER_TEAM = 15
const BENCH_SLOT0 = { home: 0, away: 18 } as const
/** The coach's suit (no number): charcoal, a hair-dark "helmet", skin "gloves". */
/** Coaches' hair (the helmet shell pulled in to a hair line, athlete.ts suitUp). */
const COACH_HAIR = [0x2b2119, 0x4a3a2c, 0x8f8a84, 0x1a1715, 0x5e4630] as const
/** ...how it is cut, and what is on their chins. */
const COACH_CUTS = ['short', 'medium', 'short', 'buzz', 'short'] as const, COACH_BEARDS = ['stubble', 'none', 'none', 'short', 'none'] as const
/** A coach who stands taller than this share of the picture (manShare) has his hair drawn in layers. */
const COACH_HAIR_SHARE = 0.2
/** Their hands are so much darker than their tone, as the head they have is painted: they were as pale as paper beside it. */
const COACH_HANDS = new THREE.Color(0.62, 0.46, 0.42)
/** Coaches' jackets: charcoal, navy, black, dark grey. */
const SUIT_JACKETS = [0x24272e, 0x1b2233, 0x141518, 0x34363c] as const
/** What hair turns to, seen from the far side of the rink. */
const GREY_HAIR = new THREE.Color(0x8f8a84)
const SUIT_TIES = [0x7a1f2b, 0x9a8a6a, 0x2f4f7f, 0x5a1a1a] as const
/** A man on the bench reaches a fist this far along the boards to the men skating past (ft). */
const BUMP_REACH_FT = 3.2
/** A seated man gets up to the boards for a glove tap only with no man standing at the boards within this of him (ft). */
const SEAT_BUMP_CLEAR_FT = 2.2
/** A glove tap after a goal: a skater within offFt of the boards reaches for a bench glove within alongFt of him along the bench, no higher than maxY (ft). */
/** After a whistle (matchMarks.ts): a man in a scrum braced and leaning into his man (ft, ft, rad). */
const STOP_BRACE = { drop: 0.22, widen: 0.18, lean: 0.28 } as const
/** The back-checker's stick lift (PokeCheckEvent.fromBehind): a lunge over the carrier's hip (ft, ft, rad) from `inS` before the poke to `outS` after. */
const LUNGE = { drop: 0.3, widen: 0.12, lean: 0.1, inS: 0.3, outS: 0.35 } as const
/** A shot off the iron: the broadcast keeps the net in frame for this long after the ring (game s), and the crowd's gasp. */
const IRON_BEAT = { holdS: 0.9, crowd: 0.45, crowdDecayS: 0.8 } as const
/** A man barking at the referee: his free glove works this far out from his chest (ft) at this rate (Hz). */
const JAW_GESTURE = { outFt: 1.25, upFt: 0.15, swingFt: 0.3, hz: 1.4 } as const
/** A scrum's shove: the glove works in and out this far (ft) at this rate (Hz). */
/** A linesman breaking up a scrum still gets to the dot: he leaves it this long before the set (s). */
const SCRUM_DOT_S = 1.2
/** A scrum's pairs drawn in to this far apart (ft, root to root), each man moved at most maxFt. */
const SCRUM_PULL = { gapFt: 2.6, maxFt: 1.8 } as const
const SCRUM_SHOVE = { ft: 0.4, hz: 1.9, pad: -0.1 } as const
/** A scrum pair surging together: this far either way along the pair (ft), this many pushes a second. */
const SCRUM_SURGE = { ft: 0.75, hz: 0.8 } as const
/** How much the broadcast tightens on a scrum (BroadcastInput.tighten, which the camera caps at 0.2). */
const SCRUM_TIGHTEN = 0.2
/** The most a knee one-timer's nudge onto the puck may move him (ft/s). */
const KNEE_NUDGE_FTPS = 7
/** How fast a braking man leans into the stop (s, half-life; it was 0.065: harness ?gentle=0). */
export const STOP_LEAN = { hl: 0.085 }
/** The scoring line's gloves along its bench (gloveTaps; ft, and the springs' half-lives in s). */
const GLOVE_TAP = { offFt: 6, alongFt: 3.4, maxY: 4.4, gloveFt: 0.3, alongHL: 0.06, outHL: 0.09 } as const
/** The coaches' step behind the bench (benchPeople BENCH_COACH_Y). */
const BENCH_COACH_Y_FT = 1.7
const COACH_KIT: Kit = { jersey: 0x24272e, trim: 0x24272e, trim2: 0x24272e, number: 0x24272e, numberOutline: 0x24272e, pants: 0x1b1d22, helmet: 0x2a2018, gloves: 0xc99a7c, socks: 0x15171a }

/** The boards in a man's own frame. */
const railIn = (r: AthleteRig, b: Rail): Rail => { r.root.updateMatrixWorld(true); const inv = r.root.matrixWorld.clone().invert(); return { at: b.at.clone().applyMatrix4(inv), across: b.across.clone().transformDirection(inv) } }
interface BenchFig {
  rig: AthleteRig
  layer: ActionLayer | null
  team: 'home' | 'away'
  /** The man drawn here (a coach / an unnamed backup: a fixed key). */
  id: string | null
  spot: BenchSpot | null
  /** What the pose was last built for (re-posed only when it changes). */
  posed: string
  /** The clip and the stick he was last posed with. */
  posedAs?: { clip: string; stick: string }
  /** Someone is drawn here (the rig itself is also culled when off camera). */
  shown: boolean
  /** Where he is drawn now (his spot, or on his way between the door and it). */
  pos: { x: number; z: number }
  /** Walking between the door and his seat (absolute game s). */
  walk: { fx: number; fz: number; tx: number; tz: number; t0: number; dur: number } | null
  /** A story beat acted on him (absolute game s). */
  act: { kind: BenchAct; t0: number; until: number } | null
  /** The look he is held in, and where his head is (the camera frames it). */
  look: BenchLook | null
  /** How far he has turned to the play, standing at the boards. */
  turn?: BenchTurn | undefined
  /** What he is doing, and his way there from what he did (benchMoves.ts). */
  doing?: string | undefined
  move?: BenchMove | undefined
  /** The glove he holds out to the line going past: which, how far along, and until when. */
  bump?: Bump | undefined
  headAt: { x: number; y: number; z: number } | null
  posedWall: number
  /** Drinking: how far the bottle is up (0..1), and where it is (its foot, and the way its spout points). */
  sip?: number
  face?: (Face & { sip: number }) | null
  bottle?: { base: THREE.Vector3; up: THREE.Vector3 }
  /** The eased angle his head follows the puck at (rad, off his heading). */
  lookS?: number
  /** When he came into the penalty box (absolute game s), when it was seen. */
  boxAt?: number
}
/** How soon the other officials are out of the signalling referee's picture (s): a purposeful stride, not a dash. */
const ROOM_IN_S = 2.6
/** Playback speed through a scoring shot, how long before the goal it holds (game s), how long after, and the ease either side. */
const GOAL_PACE = 0.55
const GOAL_PACE_LEAD_S = 1.3
const GOAL_PACE_TAIL_S = 0.3
const GOAL_PACE_EASE_S = 0.35
/** As far as an official turns to watch the puck over his shoulder (rad, chest + neck + head). */
const OFFICIAL_LOOK_MAX = 1.9
/** The bottle comes to his mouth from his right hand's side (rad off straight ahead): from in front the arm hid his face. */
const SIP_SIDE = 1
/** How quickly a man on the bench turns his head after the puck (s). */
const BENCH_LOOK_TAU = 0.35
const OFFICIAL_KIT: Kit = { jersey: 0xf2f2ee, trim: 0x121212, trim2: 0x121212, number: 0x121212, numberOutline: 0xf2f2ee, pants: 0x121212, helmet: 0x121212, gloves: 0x121212, socks: 0x121212 }
/** He waits along the far boards (the benches are on +Z). */
const LINESMAN_BOARDS_Z = 38
/** A linesman's skates keep this far from the body of a fighter who is down (ft). */
const LINESMAN_CLEAR_FT = 2.4


interface PlayerPose {
  liveBlend?: LiveBlend
  captureName?: string | null
  skating?: CaptureSkating
  captureReach?: number
  captureRoll?: number
  /** A linesman: no stick, no push-off / hockey-stop clips, stands up straighter than a player. */
  official?: boolean
  /** An official: how far his head is turned after the puck (rad, eased). */
  offLook?: number
  /** In a faceoff stance: how far off its spot the blade is aimed so that it lands on it (world ft, faceoffBlade). */
  foTrim?: { x: number; z: number } | null
  /** The net-front tie-up he is in this frame (netFront.ts), his part in it and its weight; null = none. */
  /** How far the man behind gives way to the one on the wall (world ft, sprung). */
  wallGive?: Spring | undefined
  /** The side of him the puck is on in a battle on the boards, held through it (boardBattle.ts). */
  wallSide?: { tie: NetTie; side: number }
  /** How far the boards turned his drawn stick this frame (rad). */
  wallTurn?: number
  wallTurnV?: number
  netTie?: { tie: NetTie; role: 'd' | 'f'; w: number; close?: number; room?: number } | null
  /** Net-front: the weight his free glove kept on the other man this frame (0 = still on the stick; netFrontArms). */
  netReach?: number
  /** The net-front reach's eased weight (netFrontArms). */
  nfReachW?: number
  /** The eased net-front glove correction (ft, world), null when there is none. */
  nfCorr?: THREE.Vector3 | null
  /** 0 = the full bank into a turn, 1 = the carrier's / tie-up's small lean. */
  uprightW?: number
  /** Going off after his team scored: 1 = skating to the far end of his bench, 2 = along it past the men there to the door (fist bumps). */
  lap?: 0 | 1 | 2
  worldX: Spring1D
  worldZ: Spring1D
  angle: number            // current orientation (Y-axis, radians) — clamped not sprung
  prevWx: number
  prevWz: number
  speed: number            // raw 0..1 from spring velocity
  speedSm: number          // smoothed speed driving the stride amplitude
  turnSm: number           // smoothed turn rate (rad/s) of the body
  pathSm: number           // the same for his travel: he leans no more than his path curves (pose.ts bankTurn)
  stridePhase: number
  animTime: number
  butterflyTimer: number
  /** Goalie: how far (rad) his head is turned off his chest to the puck (the look over the shoulder), eased. */
  goalieLook?: number
  /** A planned goalie's eyes (goalie/eyes.ts). */
  eyes?: Eyes
  butterfly: number        // smoothed 0..1 butterfly blend
  armsTimer: number        // scorer celebration
  staggerTimer: number     // hit reaction
  shotTimer: number        // stick swing
  playerId: PlayerId | null
  /** How he moves on his way off (ft/s), null = not leaving: it carries on from his skating. */
  leaveV?: { x: number; z: number } | null
  /** On his way off: the place along the boards that is his (ft). */
  offX?: number | null
  /** On his way over the bench boards (climb.ts): since when (game s), the spot along them, and what is left of the way he came to it. */
  climb?: { id: string; way: ClimbWay; move: ClimbMove; t0: number; x: number; dx: Spring; dz: Spring } | null
  /** Just over the boards: how far he still is from where the play has him (ft, ft/s). */
  join?: { x: Spring; z: Spring } | null
  /** The show left him out of the last picture (PregameStage.seen). */
  unseen?: boolean
  /** Line-change state: 'play' follows the sim; 'arriving'/'departing' skate to/from the bench gate. */
  mode: RigMode
  departT: number          // seconds spent skating off (departing only)
  departSeq: number        // when he started departing (oldest is reused first)
  /** the way round he turns into the shot released at `t` (+1 / -1), when it is not the short way */
  shotWay?: { t: number; way: number }
  velSmX: number           // smoothed velocity (ft/s) — drives facing
  velSmZ: number
  angVel: number           // body-yaw spring velocity (rad/s)
  rig: AthleteRig
  team: 'home' | 'away'
  /** Name label ("59 Garrity"), drawn in SCREEN space by drawLabels(); null = none. */
  labelText: string | null
  /** False while he skates off to the bench (no label for a departing player). */
  labelOn: boolean
  /** Label anchor height (ft) above the ice — just over the helmet. */
  labelY: number
  // authored-clip state (Blender athletes; see choreo.ts)
  vx: number
  vz: number
  layer: ActionLayer | null
  overlay: PoseOverlay | null
  faceOverride: { angle: number; until: number } | null
  /** 0..1: how much of him a keyed swing or get-up has this frame (swingPose.ts). */
  swingW?: number
  followHL: number
  lastSpeedFt: number
  stopCooldown: number
  stopAccum: number
  stopFrom: number
  /** The stick grip blend (gripState.ts) and the grip it is heading for. */
  gripW?: GripWeights | null
  gripTarget?: GripState | null
  /** Game seconds a different read-of-play grip has been asked for (the dwell). */
  gripPend?: number
  /** The blade's hold on the carried puck (0..1, PUCK_HOLD_TAU) and the last puck spot it held (root frame). */
  puckW?: number
  /** His stickhandling (stickhandle.ts): how much, the blade's drawn side of the puck and hop (ft), since when he has it. */
  handle?: { id: string; amt: Spring; off: number; lift: number; across: number; on?: number; since: number; seen: number }
  puckLast?: { x: number; z: number } | null
  /** The follower lead (math.ts followLeadStep): his sim target last frame and its eased velocity. */
  lead?: FollowLead | null
}

interface ActiveCue {
  cue: EventCue
  elapsed: number
}

interface GoalLight {
  light: THREE.PointLight
  lamp: THREE.MeshStandardMaterial | undefined
  timer: number
  side: 'left' | 'right'
}

/** A man off the bench closes on his place in the play: half the gap in `hl` s, pushing no harder than `push` (ft/s2). */
const JOIN = { hl: 0.45, push: 45 }
/** What a pose keeps from one frame to the next, beyond where he is and who he is (forgetBodies). */
const BODY_PAST = [
  'liveBlend', 'lap', 'leaveV', 'offX', 'climb', 'join', 'uprightW', 'handle', 'puckLast', 'puckW', 'gripW', 'gripTarget', 'gripPend', 'shotWay', 'goalieLook', 'offLook', 'foTrim',
  'wallGive', 'wallSide', 'wallTurn', 'wallTurnV', 'netTie', 'netReach', 'nfReachW', 'nfCorr', 'swingW', 'lead', 'unseen',
] as const satisfies readonly (keyof PlayerPose)[]
const LEG_BONES = ['thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R'] as const

/** How far the lamps go down in the pregame show's dark (1 = all the way). */
const RIG_DOWN = 0.86

/** Start reading the bodies and the building while the game itself is being made (each is read once a session). */
export function preloadMatchModels(): void {
  void loadOwnerAssets()
  void loadAthleteAssets()
  void loadArenaArt()
}

/** What a replay is asked to show, besides the moment itself. */
type ReplayTerms = { mode?: ReplayMode; net?: 1 | -1; side?: 1 | -1; subject?: string; /** The man who fouled the subject with his stick. */ by?: string; finishS?: number; from?: number; fromEnd?: boolean }
/** Its cameras, worked out: `keep` = the stretch the clip should keep to (absolute s). */
interface ReplayPlan { cam: ReplayCamera; keep: { from: number; to: number } | null }

export class Rink3dRenderer implements MatchRenderer, CameraCutConsumer {
  private pushesIn(end: ShootoutTake['end']): boolean {
    return end.finish === 'oneHandReach' || !!end.finish?.endsWith('Tuck')
  }
  private readonly skateAhead = new SkateAhead((t) => this.timeline?.sampleAt(t), normXtoWorld, normYtoWorld)
  private readonly captureEnabled = typeof location !== 'undefined' && new URLSearchParams(location.search).get('mc') === '1'
  // ── THREE objects ──────────────────────────────────────────────────────────
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private composer!: EffectComposer
  private bloom!: UnrealBloomPass
  private blurPass: MotionBlurPass | null = null
  private lensPass: LensBlurPass | null = null
  private contactPass: ContactShadePass | null = null
  private blurK = 0
  private classic: ClassicLook | null = null
  private footage: FootagePass | null = null
  /** How strong the old picture's faults are, 0..1 (nothing without a classic look). */
  set classicStrength(k: number) { if (this.footage) this.footage.strength = k }
  /** Motion blur on the movers (motionBlur.ts): 0 = off, 1 = the usual light touch. */
  set motionBlur(strength: number) {
    this.blurK = Math.max(0, strength)
    if (!this.blurPass) return // (set before the passes are built: buildPost picks it up)
    this.blurPass.strength = this.blurK
    this.blurPass.enabled = this.blurK > 0
    this.blurPass.forget()
  }
  get motionBlur(): number {
    return this.blurK
  }
  /** Non-default art style (null = 'current': nothing restyled). */
  private art: ArtStyleRuntime | null = null
  private hemiLight!: THREE.HemisphereLight
  private keyLight!: THREE.DirectionalLight
  private readonly rimLights: THREE.DirectionalLight[] = []
  private arena!: Arena
  /** Arena art (npm run build:arena) for the Clean Broadcast style; null = the procedural arena. */
  private arenaArt: ArenaArt | null = null
  private batch!: AthleteBatch
  private atlasCanvas!: HTMLCanvasElement
  private atlasTex!: THREE.CanvasTexture
  private atlasDirty = false
  private blobs!: THREE.InstancedMesh
  private footShade!: FootShade
  private shavings!: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>
  /** Snow off the skates (iceSpray.ts); `sprayNew` false = as before 2026-12-23 (harness ?spray=0). */
  private readonly spray = new IceSpray()
  /** Snow and sweat on the men (manWear.ts). */
  private readonly manWear = new ManWear()
  sprayNew = true
  private reflectRT!: THREE.WebGLRenderTarget
  private readonly reflectCam = new THREE.PerspectiveCamera()
  private static readonly BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)

  // ── Playback state ─────────────────────────────────────────────────────────
  private timeline: MatchTimeline | null = null
  private clockPos = 0
  private playing = false
  private speed = 1
  private listener: ((v: MatchView) => void) | null = null

  // ── Colors ─────────────────────────────────────────────────────────────────
  private colors: RinkColors = { home: 0x4c9aff, away: 0xff6b6b }
  private homeKit: Kit = kitFor(0x4c9aff, 'home')
  private awayKit: Kit = kitFor(0xff6b6b, 'away')

  // ── Player labels ──────────────────────────────────────────────────────────
  private labels: PlayerLabels = {}

  // ── Players ────────────────────────────────────────────────────────────────
  private homePoses: PlayerPose[] = []
  private awayPoses: PlayerPose[] = []
  private homeGoaliePose: PlayerPose | null = null
  private awayGoaliePose: PlayerPose | null = null

  // ── Puck ───────────────────────────────────────────────────────────────────
  private puckMesh!: THREE.Mesh
  private puckGlowRing!: THREE.Mesh
  /** Ring on the ice under the puck carrier's skates (FM-style ball-carrier mark). */
  private carrierRing!: THREE.Mesh
  private carrierMarkPose: PlayerPose | null = null
  private labelCanvas!: HTMLCanvasElement
  /** The labels placed last frame (CSS px) — read by the dev probes. */
  labelRects: PlacedLabel[] = []
  private puck: PuckTrack = { x: 0, z: 0, cx: 0, cz: 0, key: '' }
  /** Game time of the last drawn puck (s), and the one-timer feed being brought onto its shooter's blade (renderAt). */
  private puckAbsT = 0
  /** The last drawn puck was set directly (no tracker): the next tracked target blends in from it. */
  private puckDirect = false
  private arrive: { id: string; absT: number } | null = null
  /** The swing in progress at the last drawn frame (choreo.windupCue). */
  private lastSwing: ReturnType<Choreographer['windupCue']> = null

  // ── Goal lights ────────────────────────────────────────────────────────────
  private goalLights: GoalLight[] = []

  // ── Event cues ─────────────────────────────────────────────────────────────
  private cues: EventCue[] = []
  private lastEvaluatedClock = -1
  private activeCues: ActiveCue[] = []
  private sinceGoal = Infinity
  /** Who scored it, as the scoreboard shows him. */
  private goalBy: { name: string; number?: number } | null = null
  /** Which side scored the last goal (the impostor crowd: whose fans stand). */
  private goalSide: 'home' | 'away' = 'home'
  /** A big hit the crowd reacts to (arena art): where, how hard; decays on game time. */
  private crowdHit: { x: number; z: number; strength: number; by?: 'home' | 'away' | undefined } = { x: 0, z: 0, strength: 0 }
  private celebration: { elapsed: number; x: number; z: number } | null = null
  /**
   * The post-goal TV sequence (broadcast camera, when no director shot is
   * running): hold on the goal → cut to the scorer's celebration → the
   * scoring bench → the crowd → cut back to the game. Every change is a CUT.
   */
  private deadTimes: DeadWindow[] = []
  /** The camera's stoppages (W3 S7): the dead times plus each period's end to the next opening draw. */
  private camDead: DeadWindow[] = []
  /** Fallback sweater numbers, unique per team (setEventStream). */
  private readonly teamNumbers = new Map<string, number>()
  /** DEV A/B (viewer-truth --director=off, probe builds only): no bench people, no shot coverage - the old director. */
  private readonly directorFix = !(viewerProbeEnabled() && safeLocal('hockey.dev.director') === 'off')
  /** Every shot release (absolute s, the net, the shooter): the live camera holds both around it. */
  private shotMarks: ShotMark[] = []
  /** Every shot release (absolute s, the shooter, where the sim's puck left from, world ft). */
  private releases: ShotRelease[] = []
  /**
   * FACE_AIM (Match logic 3, owner: "a no-look pass... the receiver won't be facing the puck"): per player, the windows in
   * which his upper body turns to a point - the passer to his target through the release, the receiver to the puck coming
   * at him until it arrives - on top of the sim's chest facing, within the torso's reach (FACE_AIM.maxRad).
   */
  /** The body behind each man's shots and passes (strokeBody.ts); off with harness ?stroke=0. */
  strokeMove = true
  private strokes = new Map<string, Stroke[]>()
  /** The slap shot as a whole keyed swing (swingPose.ts). Off = its old clip (harness ?swing=0). */
  swingMove = true
  /** Wrist, snap, one-timer and backhand as whole-body moves too (shotMoves.ts; harness ?shots=0: arm clips over the skating). */
  shotMoves = true
  /** Dev/harness ?move=wrist_pull: every shot that is not a slap shot is this one. */
  shotForce: ShotMove | null = null
  /** Falls braced with the stick kept in the top glove, and the keyed way up: a knee, one skate, stick down (getupPose.ts). Off = the clips (harness ?getup=0). */
  getupMove = true
  /** Each man down or on his way up: when the ragdoll lets go of him (game s), which way he lies, and how fast he rises. */
  private getups = new WeakMap<PlayerPose, { id: string | null; from: number; free: number; kind: GetupKind; rate: number; skip: number; ease: DownEase }>()
  private readonly stickRoom = new StickRoom()
  /** Where each man stands off the sim's spot to be clear of one who is down: [x, rate], [z, rate] (ft). */
  private readonly standOff = new WeakMap<PlayerPose, { x: Spring; z: Spring }>()
  /** Where he is in getting up: `u` seconds in, `w` how much of him the keys have over the ragdoll. */
  private getupFor(pose: PlayerPose): { p: NonNullable<ReturnType<typeof getupPose>>; w: number; ease: DownEase } | null {
    const g = this.getups.get(pose)
    if (!g) return null
    const u = this.clockPos - (g.free - GETUP.leadS)
    if (g.id !== (pose.playerId as string | null) || u < -30 || this.fightSolver?.owns(pose.rig)) { this.getups.delete(pose); return null }
    if (u < GETUP.leadS - GATHER_S) return null
    const p = getupPose(g.kind, g.skip ? g.skip + Math.max(0, u) * g.rate : u * g.rate)
    if (!p) { if (u > 6) this.getups.delete(pose); return null }
    const w = p.w * (1 - ragdollWeight(Math.max(0.1, u + 1 - GETUP.leadS), 1))
    // (all of him is the keys': the clip under them is done, so what takes him back as he stands is his skating)
    if (w >= 0.999 && pose.layer?.playing.some((n) => n.startsWith('getup') || n.startsWith('hit_fall'))) pose.layer.clear()
    return { p, w, ease: g.ease }
  }
  /** Over the bench boards: his keyed pose there, in place of the skating. */
  private climbFor(pose: PlayerPose): { p: NonNullable<ReturnType<typeof getupPose>>; w: number; ease?: DownEase } | null {
    const c = pose.climb
    if (!c) return null
    const p = c.id === (pose.playerId as string | null) ? climbPose(c.way, c.move, this.clockPos - c.t0, (c.way === 'off' ? 1 : -1) * (pose.worldZ.pos - RINK_HALF_W)) : null
    if (!p) { pose.climb = null; return null }
    return { p, w: p.w }
  }
  /** 0..1: how much of his skating lean is gone while he is down and getting up. */
  private flatOf(pose: PlayerPose): number {
    const g = this.getups.get(pose)
    if (!g || g.id !== (pose.playerId as string | null)) return 0
    const p = getupPose(g.kind, g.skip + (this.clockPos - (g.free - GETUP.leadS)) * g.rate)
    return p ? p.w * Math.min(1, Math.max(0, (this.clockPos - g.from) / 0.3)) : 0
  }
  /** He is down: the way up starts from the way the physics left him lying, and he is turned to it. */
  private willGetUp(pose: PlayerPose, holdS: number, clip: string, rate: number): (headYaw: number, onBack?: boolean, chestY?: number) => number {
    const g = { id: (pose.playerId as string | null) ?? null, from: this.clockPos, free: this.clockPos + holdS, kind: (clip === 'hit_fall_fwd' ? 'front' : 'back') as GetupKind, rate, skip: 0, ease: downEase() }
    this.getups.set(pose, g)
    return (yaw, onBack, chestY = 0) => {
      g.kind = onBack ? 'back' : 'front'
      // (he came to rest on his knees, against the boards mostly: he gets up from there, and does not kneel stiff till his time is up)
      const kneels = DOWN_CLEAR.on && !onBack && chestY > KNEELING.chestFt && holdS < 3
      if (kneels) { g.skip = KNEELING.skip; g.free -= KNEELING.sooner }
      const clock = this.choreo?.clock ?? this.clockPos
      pose.faceOverride = { angle: wrapAngle(onBack ? yaw + Math.PI : yaw), until: clock + (g.free - this.clockPos) + 0.75 }
      return kneels ? KNEELING.sooner : 0
    }
  }
  private swings = new Map<string, PlannedShot[]>()
  /** Every pass as he plays it (passMoves.ts); harness ?passes=0 turns them off, ?pass=<move> makes them all one. */
  passMoves = true
  passForce: PassMove | null = null
  private passes = new Map<string, PlannedPass[]>()
  private readonly passHit = new WeakMap<PlayerPose, { t: number; aim: number; move: PassMove; x: number; z: number }>()
  /** A shooter's arms and stick kept out of him (clearHold); null = backhands only, the forehand shots are cleaner without); harness ?sroom=0|1. */
  shotRoom: boolean | null = null
  /** A centre's stick: it goes round him, his top glove stays down by his hip (armRoom.ts Limits). */
  drawRoom = { lo: { turn: -1.4, up: -0.4, top: 0, low: 0 }, hi: { turn: 1.4, up: 0, top: 3, low: 3 } }
  /** Whose two-handed hold is kept out of his own body (swingRig.ts clearHold); harness ?hold=0|all. */
  holdRoom: 'faceoff' | 'all' | null = 'faceoff'
  /** After a jump in time his hands are on the stick from the first picture (false = the hold fades in, for comparing). */
  holdAtOnce = true
  /** The carrier with a man on him gets low and puts his back between (passMoves.ts shieldPose); harness ?shield=0. */
  shieldMoves = false
  private readonly shields = new WeakMap<PlayerPose, { id: string; now: number; foe: number; w: number }>()
  private shieldFor(pose: PlayerPose): PassPose | null {
    const id = pose.playerId as string | null, now = this.clockPos
    if (!this.shieldMoves || id === null) return null
    let k = this.shields.get(pose)
    if (k && (k.id !== id || now < k.now || now - k.now > 0.2)) { this.shields.delete(pose); k = undefined }
    const mine = this.lastSnap?.carrier === id && this.deadAt(now) === null && !pose.layer?.playing.some((n) => SWING_CLIP.test(n) || n.startsWith('deke_') || n === 'hockey_stop')
    if (!mine && !k) return null
    const x = pose.rig.root.position.x, z = pose.rig.root.position.z, m = pose.rig.rightHanded ? -1 : 1
    let near = Infinity, at = 0
    for (const o of pose.team === 'home' ? this.awayPoses : this.homePoses) {
      if (!o.rig.visible || o.mode !== 'play' || o.rig.goalie) continue
      const dx = o.worldX.pos - x, dz = o.worldZ.pos - z, d = Math.hypot(dx, dz)
      if (d < near) { near = d; at = m * wrapAngle(Math.atan2(dx, dz) - pose.angle) }
    }
    const on = mine && near < (k ? SHIELD.farFt : SHIELD.nearFt)
    if (!k) {
      if (!on) return null
      this.shields.set(pose, (k = { id, now, foe: at, w: 0 }))
    }
    const dt = now - k.now
    k.now = now
    if (on) k.foe += Math.max(-4 * dt, Math.min(4 * dt, wrapAngle(at - k.foe)))
    k.w = Math.max(0, Math.min(1, k.w + (on ? dt / SHIELD.inS : -dt / SHIELD.outS)))
    if (k.w <= 0 && !on) { this.shields.delete(pose); return null }
    const b = pose.rig.bladeWorld?.()
    if (!b) return null
    const c = Math.cos(pose.angle), s = Math.sin(pose.angle), dx = b.x - x, dz = b.z - z
    return shieldPose(k.foe, { x: m * (dx * c - dz * s), z: dx * s + dz * c }, smooth01(k.w), id)
  }
  /** Small life off the puck (idleLife.ts); harness ?idle=0, or ?idle=<kind> to have every free man do it over and over. */
  idleMoves = true
  idleForce: IdleKind | null = null
  private readonly senses = new WeakMap<PlayerPose, { t: number; s: IdleSense }>()
  private readonly idles = new WeakMap<PlayerPose, { id: string; now: number; cue: IdleCue; w: number }>()
  private readonly stands = new WeakMap<PlayerPose, { now: number; w: number }>()
  /** The show: a man who stands and waits has both hands on the stick and the blade on the ice (his playing hold is made for a crouch: up tall it sticks out in the air). */
  private preStand(pose: PlayerPose): void {
    const id = pose.playerId as string | null, now = this.clockPos, pre = this.pre!
    pose.rig.hang = 0
    if (id === null || pose.official || pose.rig.goalie || pre.show.after) return
    let k = this.stands.get(pose)
    // (before the drop each man goes down into his playing crouch in his own time, so nothing changes when the game starts)
    const free = now < restUntil(id) && Math.hypot(pose.vx, pose.vz) < 1.6 && this.lastSnap?.carrier !== id && this.pickup === null && !pre.body(id, now) && !pose.layer?.playing.some((n) => !HABIT_CLIP.test(n) || SWING_CLIP.test(n))
    if (!k || now < k.now || now - k.now > 0.2) this.stands.set(pose, (k = { now, w: free ? 1 : 0 }))
    k.w = Math.max(0, Math.min(1, k.w + (free ? 2.2 : now < restUntil(id) ? -3.4 : -1.7) * (now - k.now)))
    k.now = now
    if (k.w <= 0) return
    pose.rig.hang = smooth01(k.w)
    const p = standPose(id, now, pre.partAt(now).officials ? 1 : 0)
    keyRig(pose.rig, p, smooth01(k.w), { ...p.blade, wide: 0 }, 1, true)
    pose.rig.settleTwist()
  }
  /** Lays it on the drawn man, last. */
  private idleLife(pose: PlayerPose): void {
    if (this.pre) { this.preStand(pose); return }
    pose.rig.hang = 0
    const id = pose.playerId as string | null, now = this.clockPos, sense = this.senses.get(pose)
    if (!this.idleMoves || id === null || !sense || Math.abs(sense.t - now) > 0.1) { this.idles.delete(pose); return }
    let k = this.idles.get(pose)
    if (k && (k.id !== id || now < k.now || now - k.now > 0.2)) { this.idles.delete(pose); k = undefined }
    if (!k) {
      const cue = this.idleForce && !sense.s.busy ? { kind: this.idleForce, t0: now, dur: this.idleForce === 'knees' ? 5 : 0.95, side: 1 as const } : idleAt(id, now, sense.s)
      if (!cue) return
      this.idles.set(pose, (k = { id, now, cue, w: 1 }))
    }
    const u = now - k.cue.t0
    this.idleDt = Math.max(0, now - k.now)
    // (the puck comes to him, or play starts again: he is out of it at once)
    const off = sense.s.busy || (k.cue.kind === 'knees' && (!sense.s.dead && !this.idleForce || sense.s.speedFt > 7))
    k.w = Math.max(0, Math.min(1, k.w + (off ? -5 : 5) * (now - k.now)))
    k.now = now
    if (u >= k.cue.dur || k.w <= 0) { this.idles.delete(pose); return }
    const w = idleW(k.cue, u) * k.w, rig = pose.rig, m = rig.rightHanded ? -1 : 1
    if (k.cue.kind === 'look') {
      // (no further round than a neck goes, with where he looks already)
      const y = lookYaw(k.cue, u), at = this.habits.get(pose)?.s.look[0] ?? 0, all = Math.max(-1.45, Math.min(1.45, at + y.chest + y.head)) - at, turn = (b: THREE.Bone, a: number): void => { b.quaternion.premultiply(this.idleQ.setFromAxisAngle(this.idleY, a * k.w)) }
      turn(rig.bones.neck, all * 0.6)
      turn(rig.bones.head, all * 0.4)
      rig.bones.neck.updateMatrixWorld(true)
    } else if (k.cue.kind === 'tap') {
      const c = Math.cos(pose.angle), s = Math.sin(pose.angle), px = this.puck.x - rig.root.position.x, pz = this.puck.z - rig.root.position.z
      const aim = Math.atan2(m * (px * c - pz * s), px * s + pz * c)
      const p = takePose(Math.max(-1.2, Math.min(1.2, aim)), TAP_SPOT, 0.35, w, takeHands(id))
      p.trunk[1] = 0.66
      p.look[1] = 0.05
      keyRig(rig, atOwnLean(rig, p, CORE.passLean), w, { ...p.blade, lift: tapLift(u, k.cue.dur), wide: 0 }, 1, true, { now, dt: this.idleDt, of: 'take' })
      rig.settleTwist()
    } else {
      keyRig(rig, kneesPose(u), w)
      rig.settleTwist()
    }
  }
  private idleDt = 0
  private readonly idleQ = new THREE.Quaternion()
  private readonly idleY = new THREE.Vector3(0, 1, 0)
  /** Taking a pass (passMoves.ts takePose); harness ?takes=0. */
  // (off, 2026-12-24: from the wide camera it reads no better than the old one, and touches the body a little more)
  takeMoves = false
  private readonly takes = new WeakMap<PlayerPose, { id: string; now: number; t: number; aim: number; back: boolean | null; touch: number | null; w: number }>()
  /** The pass he is taking: his arms, or null. Read off what is DRAWN: the puck on its way to his blade, then the moment it is there. */
  private takeFor(pose: PlayerPose): PassPose | null {
    const id = pose.playerId as string | null, now = this.clockPos
    if (!this.takeMoves || id === null || !this.choreo) return null
    let k = this.takes.get(pose)
    if (k && (k.id !== id || now < k.now || now - k.now > 0.2)) { this.takes.delete(pose); k = undefined }
    // (not while he throws his skates across to stop: his legs are where the blade would go)
    const stops = !!pose.layer?.playing.includes('hockey_stop')
    const on = !stops && this.choreo.incomingPass(id, now) !== null
    if (!on && !k) return null
    const b = pose.rig.bladeWorld?.()
    if (!b) return null
    const c = Math.cos(pose.angle), s = Math.sin(pose.angle), m = pose.rig.rightHanded ? -1 : 1
    const local = (x: number, z: number): { x: number; z: number } => ({ x: m * (x * c - z * s), z: x * s + z * c })
    const root = pose.rig.root.position, own = local(b.x - root.x, b.z - root.z), px = this.puck.x - b.x, pz = this.puck.z - b.z
    const d = Math.hypot(px, pz)
    // (the reach is on top of where his blade is, so the puck meets it that much sooner)
    const eta = Math.max(0, d - TAKE.out) / 62
    if (!k) {
      if (!on || eta > TAKE.seeS || this.lastSnap?.carrier === id) return null
      this.takes.set(pose, (k = { id, now, t: now, aim: 0, back: null, touch: null, w: 0 }))
    }
    if (k.touch === null) {
      const l = local(px, pz)
      // (one from right behind him stays on the side he first saw it)
      if (d > 1.5) { const a = Math.atan2(l.x, l.z); k.aim = k.back === null ? a : k.aim + wrapAngle(a - k.aim) }
      // (forehand or backhand: made up his mind when he sees it, changed only for good reason)
      if (k.back === null || k.w < 0.25) k.back = k.aim > (k.back === null ? BACKHAND_FROM : k.back ? -0.1 : 0.6)
      if (d < TAKE.out + 0.5) k.touch = now
    }
    const since = k.touch === null ? null : now - k.touch
    const want = stops ? 0 : since === null ? (on && eta < TAKE.seeS ? 1 : 0) : 1 - smooth01((since - (TAKE.holdS - TAKE.outS)) / TAKE.outS)
    k.w += Math.max(-(now - k.now) / TAKE.outS, Math.min((now - k.now) / TAKE.inS, want - k.w))
    k.now = now
    if (k.w <= 0.001 && (since !== null || !on)) { this.takes.delete(pose); return null }
    const h = takeHands(id), L = ARM_ROOM.leadS
    const n = takePose(k.aim, own, takeGo(Math.max(0, eta - L), since === null ? null : since + L, h), smooth01(k.w), h, k.back ?? false)
    this.takeSoon.set(pose, { p: n, w: n.w, blade: { ...n.blade, wide: 0 } })
    return takePose(k.aim, own, takeGo(eta, since, h), smooth01(k.w), h, k.back ?? false)
  }
  /** The stick fouls, by when (foulStick.ts). */
  private foulSticks: Array<{ t: number; by: string; on: string; kind: string }> = []
  /** The stick of a man who fouls somebody with it: at the man, not along the ice. */
  private foulFor(pose: PlayerPose): PassPose | null {
    const id = pose.playerId as string | null, now = this.clockPos
    if (id === null || !this.foulSticks.length) return null
    const k = this.foulSticks.find((q) => q.by === id && Math.abs(now - q.t) < 1.05)
    const him = k && this.allPoses().find((q) => q.playerId === k.on && q.rig.visible)
    if (!k || !him) return null
    const c = Math.cos(pose.angle), s = Math.sin(pose.angle), m = pose.rig.rightHanded ? -1 : 1
    const dx = him.worldX.pos - pose.worldX.pos, dz = him.worldZ.pos - pose.worldZ.pos
    return foulPose(k.kind, now - k.t, { x: m * (dx * c - dz * s), z: dx * s + dz * c })
  }
  private readonly takeSoon = new WeakMap<PlayerPose, { p: PassPose; w: number; blade: PassPose['blade'] & { wide: number } }>()
  private readonly passSoon = new WeakMap<PlayerPose, { p: PassPose; w: number; blade: PassPose['blade'] & { wide: number } }>()
  /** The pass he is in now: which, how far in, which way it goes off the way he faces and where the puck leaves from. */
  private passFor(pose: PlayerPose): PassPose | null {
    const id = pose.playerId as string | null
    if (!this.passMoves || id === null) return null
    const now = this.clockPos
    let p: PlannedPass | null = null
    for (const q of this.passes.get(id) ?? []) if (now > q.t - 1 && now < q.t + 1) this.seePass(q, id)
    for (const q of this.passes.get(id) ?? []) if (now > q.t - 0.4 && now < q.t + 0.7 && (!p || Math.abs(now - q.t) < Math.abs(now - p.t))) p = q
    if (!p) return null
    const u = now - p.t
    let h = this.passHit.get(pose)
    if (!h || h.t !== p.t || u < 0) {
      const c = Math.cos(pose.angle), s = Math.sin(pose.angle), m = pose.rig.rightHanded ? -1 : 1
      // (where he is now: his figure is put there later this frame, and after a jump it still stands where it was)
      const rx = pose.worldX.pos - pose.vx * Math.min(0, u), rz = pose.worldZ.pos - pose.vz * Math.min(0, u)
      const off = (x: number, z: number): [number, number] => [m * ((x - rx) * c - (z - rz) * s), (x - rx) * s + (z - rz) * c]
      const [ax, az] = off(p.x, p.z), [bx, bz] = off(p.tx, p.tz)
      const ex = ax - PASS_SPOT.x, ez = az - PASS_SPOT.z, k = Math.min(1, PASS_SPOT.room / (Math.hypot(ex, ez) || 1))
      const aim = Math.atan2(bx, bz)
      // (forehand or backhand is settled once it has begun)
      const held = h && h.t === p.t ? h : null
      const a = held && Math.abs(wrapAngle(aim - held.aim)) < 0.5 ? held.aim + wrapAngle(aim - held.aim) * 0.2 : held ? held.aim : aim
      h = { t: p.t, aim: a, move: held?.move ?? this.passForce ?? passMoveFor(p, id, aim), x: PASS_SPOT.x + ex * k, z: PASS_SPOT.z + ez * k }
      this.passHit.set(pose, h)
    }
    const n = passPose(h.move, u + ARM_ROOM.leadS, h.aim, h)
    if (n) this.passSoon.set(pose, { p: n, w: n.w, blade: { ...n.blade, wide: 0.3 } })
    else this.passSoon.delete(pose)
    return passPose(h.move, u, h.aim, h)
  }
  /**
   * A pass is timed by when the puck is SEEN to leave him, and from where. The stream's frames are 0.23 s apart and the puck runs straight
   * between them, so it is off his blade up to 0.2 s before the pass's own moment: he swung at a puck that had gone.
   */
  private seePass(q: PlannedPass, id: string): void {
    if (q.seen || !this.timeline) return
    q.seen = true
    let had = false
    for (let t = q.t - 0.35; t <= q.t + 0.05; t += 1 / 120) {
      const s = this.timeline.sampleAt(t)
      if (s?.carrier === id) had = true
      else if (had && s) {
        q.t = Math.min(q.t, t)
        q.x = normXtoWorld(s.puck.x)
        q.z = normYtoWorld(s.puck.y)
        return
      }
    }
  }
  /** What the last word has to know of the pass he is making: how quick, how long to go, and where the blade meets the puck. */
  private passWordFor(pose: PlayerPose): PassWord | null {
    const h = this.passHit.get(pose)
    if (!h) return null
    const u = this.clockPos - h.t, m = pose.rig.rightHanded ? -1 : 1
    return { quick: passQuick(h.move, u), left: -u, at: { x: h.x * m, z: h.z }, go: { x: Math.sin(h.aim) * m, z: Math.cos(h.aim) } }
  }
  /** The releases of each man's one-knee one-timers (a clip; Max, 2026-12-23: the old one). */
  private kneeShots = new Map<string, number[]>()
  private swingsOf: unknown = null
  /** Each swinging man's blade spot at the release (left shot's frame, ft) and what is left between it and the puck's start (world ft). */
  private readonly swingHit = new WeakMap<PlayerPose, { t: number; x: number; z: number; dx: number; dz: number }>()
  private swingFor(id: string | null): { u: number; t: number; move: ShotMove; at: number; from?: number } | null {
    if (!this.swingMove || id === null) return null
    this.readSwings()
    return shotAt(this.swings.get(id), this.clockPos)
  }
  /** The whole-body move planned for his release at `t`, whether it has begun or not. */
  private swingOf(id: string, t: number): PlannedShot | null {
    if (!this.swingMove) return null
    this.readSwings()
    return this.swings.get(id)?.find((x) => Math.abs(x.t - t) < 0.01) ?? null
  }
  /** The way he slides off the way he faces (rad, + = his stick's side), as far as skates can follow it; none at a standstill. */
  private travelOf(pose: PlayerPose): number {
    const v = Math.hypot(pose.vx, pose.vz)
    let a = wrapAngle(Math.atan2(pose.vx, pose.vz) - pose.angle)
    if (Math.abs(a) > Math.PI / 2) a = wrapAngle(a + Math.PI) // (backward: the same edges the other way)
    return Math.max(-0.8, Math.min(0.8, a)) * Math.min(1, Math.max(0, (v - 3) / 5)) * Math.max(0, 1 - Math.max(0, Math.abs(a) - 1.1) / 0.45) * (pose.rig.rightHanded ? -1 : 1)
  }
  /** Seconds from the release of the one-knee one-timer he is in (negative before it), or null. */
  private kneeShotAt(id: string | null): number | null {
    if (id === null) return null
    this.readSwings()
    const t = this.kneeShots.get(id)?.find((r) => Math.abs(this.clockPos - r) < 0.6)
    return t === undefined ? null : this.clockPos - t
  }
  /** The keyed backhands: null picks one where the puck is on that side of him (backhandFor); 'old' the clip for all, or one for all (harness ?back=0|sweep|roof). */
  // (2026-12-24: 'old', the clip, until the new ones' finish keeps the forearm out of the trunk; null picks one of the three by where the net is)
  backMove: 'back_sweep' | 'back_across' | 'back_roof' | 'old' | null = 'old'
  /** Harness ?jams=0: a puck jammed at the net from the edge of the crease is an ordinary snap or wrist shot. */
  jamMoves = true
  /** Harness ?load=0: a load takes him over in its first moment, whether he has the puck yet or not. */
  loadWaits = true
  private readSwings(): void {
    if (this.choreo && this.swingsOf !== this.choreo.planned) {
      this.swingsOf = this.choreo.planned
      this.swings = new Map()
      this.kneeShots = new Map()
      for (const p of this.choreo.planned) {
        const id = p.cue.actorId, t = p.cue.absT
        if (p.clip === 'shot_onetimer_knee') this.kneeShots.set(id, [...(this.kneeShots.get(id) ?? []), t])
        const net = Math.hypot(NET_X - Math.abs(normXtoWorld(p.cue.nx)), normYtoWorld(p.cue.ny))
        const jam = this.jamMoves && p.clip && /^shot_(wrist|snap)/.test(p.clip) && net < JAM.ft && this.heldBefore(id, t) >= JAM.heldS ? jamFor(id, t) : null
        const own = jam ?? moveFor(p.clip ?? undefined, id, t) ?? (p.clip === 'shot_backhand' && this.backMove !== 'old' ? this.backMove ?? (p.cue.brought ? backhandFor(id, t, Math.hypot(89 - Math.abs(normXtoWorld(p.cue.nx)), normYtoWorld(p.cue.ny)), this.netOnStickSide(id, t)) : null) : null)
        const lane = p.cue.shotType === 'tip' && this.tipMoves ? this.tipLane(id, t) : undefined
        const tip = typeof lane === 'number' ? tipFor(id, t, lane) : null
        // (a puck his blade cannot get to goes in off his leg)
        p.offLeg = lane !== undefined && !tip
        if (tip) { this.swings.set(id, [...(this.swings.get(id) ?? []), { t, move: tip }]); continue }
        const move = own && own !== 'slap' && this.shotForce ? this.shotForce : own
        const held = move ? this.heldBefore(id, t) : 0
        if (move && (move === 'slap' || this.shotMoves)) this.swings.set(id, [...(this.swings.get(id) ?? []), /^back/.test(move) ? { t, move, rush: rushOf(move, held) } : this.loadWaits && move !== 'slap' && held >= LOAD_FROM.touchS && held < LOAD_FROM.mostS ? { t, move, from: -held } : { t, move }])
      }
    }
  }
  /** Harness ?armswing=1: the hands of a man without the puck go with his push (armDrive.ts), his top elbow the way round his chest (elbowWay.ts). Off: not yet clearly better from the broadcast camera. */
  get armSwing(): boolean { return this.armSwings }
  set armSwing(on: boolean) { this.armSwings = on; ELBOW_WAY.on = on }
  private armSwings = false
  private readonly looseArms = new WeakMap<PlayerPose, Spring>()
  /** Harness ?tips=0: a tip is the old clip, wherever the puck goes by. */
  tipMoves = true
  /** The engine's puck now, off his root in his own frame (ft; x to his stick side), within reach of a stick. */
  private puckOff(pose: PlayerPose): { x: number; z: number } | null {
    const p = this.timeline?.sampleAt(this.clockPos)?.puck
    if (!p) return null
    const x = normXtoWorld(p.x) - pose.worldX.pos, z = normYtoWorld(p.y) - pose.worldZ.pos, c = Math.cos(pose.angle), n = Math.sin(pose.angle)
    const q = { x: (pose.rig.rightHanded ? -1 : 1) * (x * c - z * n), z: x * n + z * c }, d = Math.hypot(q.x, q.z)
    return d < 7 ? q : null
  }

  /** The puck's lane past a tipper at `t`: how far to his stick side it goes by in front of him (ft); null where his blade cannot get to it, undefined when the sim does not say how he stands. */
  private tipLane(id: string, t: number): number | null | undefined {
    const s = this.timeline?.sampleAt(t), h = s ? (s.homeIds ?? []).findIndex((x) => x === id) : -1, a = s ? (s.awayIds ?? []).findIndex((x) => x === id) : -1
    const pos = h >= 0 ? s!.home[h] : s?.away[a], facing = h >= 0 ? s!.homeFacing?.[h] : s?.awayFacing?.[a]
    if (!pos || facing === undefined) return undefined
    const at = this.tipMeet(t, normXtoWorld(pos.x), normYtoWorld(pos.y), Math.atan2(Math.cos(facing), Math.sin(facing)), this.labels[id]?.handedness === 'R', TIP_REACH)
    return at && Math.hypot(at.x - TIP_REACH.x, at.z - TIP_REACH.z) < TIP_REACH.room ? at.x : null
  }
  /** Where the puck's path comes nearest to `c` (ft to his stick side and ahead) of a man who stands at `x`, `z` at `t`, in his own frame. */
  private tipMeet(t: number, x: number, z: number, yaw: number, right: boolean, c: { x: number; z: number }): { x: number; z: number } | null {
    const co = Math.cos(yaw), si = Math.sin(yaw), m = right ? -1 : 1
    let best: { x: number; z: number } | null = null, far = Infinity
    for (let u = -0.12; u <= 0.02; u += 0.004) {
      const p = this.timeline?.sampleAt(t + u)?.puck
      if (!p) continue
      const dx = normXtoWorld(p.x) - x, dz = normYtoWorld(p.y) - z, q = { x: m * (dx * co - dz * si), z: dx * si + dz * co }, d = Math.hypot(q.x - c.x, q.z - c.z)
      if (d < far) { far = d; best = q }
    }
    return best
  }
  /** Whether his tip at `t` goes in off his leg. */
  private offLeg(id: string, t: number): boolean {
    this.readSwings()
    return this.choreo?.planned.some((p) => p.offLeg && p.cue.actorId === id && Math.abs(p.cue.absT - t) < 0.01) ?? false
  }
  /** The shin or skate nearer the drawn puck, its face to it (world ft). */
  private legGround(pose: PlayerPose): { x: number; z: number } {
    const [a, b] = [pose.rig.bones.foot_L, pose.rig.bones.foot_R].map((f) => ({ x: f.matrixWorld.elements[12]!, z: f.matrixWorld.elements[14]! })), d = (f: { x: number; z: number }): number => Math.hypot(f.x - this.puck.x, f.z - this.puck.z)
    const f = d(a!) < d(b!) ? a! : b!, k = Math.min(1, LEG_FACE_FT / (d(f) || 1))
    return { x: f.x + (this.puck.x - f.x) * k, z: f.z + (this.puck.z - f.z) * k }
  }
  /** Whether the net is on his stick side as the sim has him facing at his release at `t`. */
  private netOnStickSide(id: string, t: number): boolean {
    const r = this.releases.find((x) => x.by === id && Math.abs(x.t - t) < 0.01), right = this.labels[id]?.handedness === 'R' // (not off his rig: the plan is made with most of them on the bench)
    return !!r && r.yaw !== undefined && wrapAngle(Math.atan2(Math.sign(r.x || 1) * NET_X - r.x, -r.z) - r.yaw) * (right ? -1 : 1) > 0
  }
  /** How long he has had the puck when he lets it go at `t` (s, as far back as a load goes). */
  private heldBefore(id: string, t: number): number {
    let s = 0
    while (s < 0.7 && this.timeline?.sampleAt(t - s - 0.03)?.carrier === id) s += 0.03
    return s
  }
  private passAims = new Map<string, Array<{ t0: number; t1: number; x: number; z: number }>>()
  /** Each shooter's drawn blade relative to his root, last frame (the release lead aims the blade, not the body). */
  private readonly bladeRel = new Map<PlayerPose, { dx: number; dz: number }>()
  /**
   * The release lead and touch (VT30) on/off (harness ?lead=0). The owner, 2026-12-14: "still seeing them rubber
   * band when they shoot": the body was set up to 3.5 ft onto the puck and pulled on a quicker spring through the
   * release, then let go.
   */
  leadOn = true
  /** How far the release lead may move the body (ft; RELEASE_LEAD.maxFt was 1.0), the touch on top of it, and the quicker spring through it. */
  leadMaxFt = 0.4
  leadTouch = true
  leadTouchFt = 0.5
  /** The touch's room eases with its window, and a knee one-timer's blade stays on the ice to the release (harness ?touch=0). */
  touchEased = true
  /** The nudge onto the puck each shooter has (world ft) and its weight; from the release on, the one he had then. */
  private readonly touchHeld = new WeakMap<PlayerPose, { t: number; x: number; z: number; w: number }>()
  leadQuick = false

  /**
   * The release lead (owner, 2026-11: "shots where the puck isnt near the player
   * who shoots and it goes into the net"; VT30): the sim takes a puck anywhere
   * within a stick's reach (5 ft) and a one-timer leaves from there, but the
   * drawn body holds its stick ~2-3 ft out and lags the sim on its spring. So
   * through the release window the shooter's drawn root is led onto the spot
   * that puts his drawn blade on the puck's start, eased in and out (no snap).
   * Returns the root offset (world ft) and its weight, or null.
   */
  /** The release `id` is in the window of at `t`, and how far in (0..1), or null. */
  private releaseAt(id: string, t: number): { r: ShotRelease; w: number } | null {
    let best: ShotRelease | null = null
    let w = 0
    for (const r of this.releases) {
      if (r.t < t - RELEASE_LEAD.post) continue
      if (r.t > t + RELEASE_LEAD.pre) break
      if (r.by !== id) continue
      const u = t - r.t
      const k = u < -RELEASE_LEAD.hold ? smooth01((u + RELEASE_LEAD.pre) / (RELEASE_LEAD.pre - RELEASE_LEAD.hold)) : u <= RELEASE_LEAD.after ? 1 : 1 - smooth01((u - RELEASE_LEAD.after) / (RELEASE_LEAD.post - RELEASE_LEAD.after))
      if (k > w) { w = k; best = r }
    }
    return best && w > 0 ? { r: best, w } : null
  }

  /**
   * How far (ft) the man with the puck is drawn back from the sim's spot so that his blade comes down ON the puck: a stick from a glove at
   * his ribs lands further out than the sim carries it. It follows what his drawn blade overshoots, slowly, and goes when the puck does.
   * Harness ?stand=0.
   */
  carryBack = true
  /** Harness ?hands=0: the plain hold until he starts stickhandling. */
  carryHands = true
  /** Harness ?catch=0: no step back for a puck on its way, and it hops onto the blade as it is caught. */
  softCatch = true
  private readonly standBack = new WeakMap<PlayerPose, Back>()
  private readonly standNow = new WeakMap<PlayerPose, Off>()
  /** Where he is drawn off the engine's spot for the sake of his puck: back from it and to the side of it, never moved faster than CARRY_OFF. */
  private carryOff(pose: PlayerPose, id: string | null, dt: number, px: number, pz: number, tx: number, tz: number): Off {
    const back = this.carryStand(pose, id, dt, px, pz, tx, tz), as = this.carryAside(pose, id, dt, px, pz, tx, tz)
    const m = this.standNow.get(pose) ?? newOff()
    this.standNow.set(pose, m)
    let wx = as.dx - Math.sin(pose.angle) * back, wz = as.dz - Math.cos(pose.angle) * back
    // the way he is off it now, not the way he faces: in a turn that is another man's side of him
    const s = Math.hypot(m.x, m.z)
    if (s > 0.05) {
      const bx = m.x / s, bz = m.z / s, soon = this.roomAt(pose, CARRY_BACK.maxFt, bx, bz, tx, tz, [0.3, 0.6, 0.9], CARRY_STAND.manFt, CARRY_STAND.wallFt)
      const w = wx * bx + wz * bz, over = w - Math.max(0, soon)
      if (over > 0) { wx -= bx * over; wz -= bz * over }
      offRoom(m, this.roomAt(pose, s, bx, bz, tx, tz, [0], CARRY_STAND.hardFt, CARRY_STAND.wallHardFt), dt)
    }
    return offStep(m, wx, wz, dt, (id ?? pose.playerId) ? this.aheadMen.get((id ?? pose.playerId) as string) : undefined)
  }
  private carryStand(pose: PlayerPose, id: string | null, dt: number, px: number, pz: number, tx: number, tz: number): number {
    const m = this.standBack.get(pose) ?? newBack()
    this.standBack.set(pose, m)
    const has = this.carryBack && id !== null && (this.lastSnap?.carrier as string | null) === id && pose.handle?.id === id && !pose.netTie
    const b = has ? this.bladePoint(pose) : null
    const bx = -Math.sin(pose.angle), bz = -Math.cos(pose.angle)
    if (!has && this.softCatch && this.carryBack && id !== null && this.pickup?.id === id && this.lastSnap?.carrier === null && !pose.netTie) {
      // about to get it: the puck comes to him nearer than any stick comes down, so he is eased back by then
      const u = this.pickup
      const ahead = (u.x - u.mx) * Math.sin(pose.angle) + (u.z - u.mz) * Math.cos(pose.angle)
      const want = Math.min(CARRY_BACK.maxFt, Math.max(0, CATCH.nearFt - ahead))
      const most = Math.min(CATCH.ftS[1], CATCH.ftS[0] + CATCH.ftS[2] * Math.hypot(pose.vx, pose.vz)) * dt
      const s = m.s + Math.max(-most, Math.min(most, ((want - m.s) * dt) / Math.max(dt, (u.at - this.clockPos) * 0.6)))
      m.s = this.standRoom(pose, Math.min(CARRY_BACK.maxFt, Math.max(0, s)), bx, bz, tx, tz, dt)
      m.v = 0
      return m.s
    }
    // (a blade off the ice for a moment says nothing: he keeps to what it needed before)
    const over = !has ? null : b ? (b.x - px) * Math.sin(pose.angle) + (b.z - pz) * Math.cos(pose.angle) - HANDLE.aheadFt : (m.mid ?? 0) - m.s
    const need = CARRY_BACK.maxFt
    return backStep(m, over, m.s || has ? this.roomAt(pose, need, bx, bz, tx, tz, [0, 0.3, 0.6, 0.9, 1.2], CARRY_STAND.manFt, CARRY_STAND.wallFt) : need, m.s ? this.roomAt(pose, need, bx, bz, tx, tz, [0], CARRY_STAND.hardFt, CARRY_STAND.wallHardFt) : need, dt)
  }
  /** Of `s` ft along (bx, bz) from (tx, tz), how much there is before the boards or a man there, now or `aheads` seconds on. */
  private roomAt(pose: PlayerPose, s: number, bx: number, bz: number, tx: number, tz: number, aheads: readonly number[], manFt: number, wallFt: number): number {
    const wall = nearestBoards(tx, tz), out = bx * wall.nx + bz * wall.nz
    let room = out > 0.05 ? Math.min(s, Math.max(0, wall.dist - wallFt) / out) : s
    for (const o of this.allPoses()) {
      if (o === pose || !o.rig.visible || o.official) continue
      for (const a of aheads) {
        const dx = o.worldX.pos - tx + (o.vx - pose.vx) * a, dz = o.worldZ.pos - tz + (o.vz - pose.vz) * a
        const along = dx * bx + dz * bz, side = Math.abs(dx * bz - dz * bx)
        if (along > -1 && side < manFt) room = Math.min(room, along - Math.sqrt(manFt ** 2 - side ** 2))
      }
    }
    return room
  }
  /**
   * And off to the side of it (docs/FILM-STUDY.md P1: 2.5 to 3 ft ahead, 1.5 to 2 ft to the forehand side). A stick is as long as it is: with
   * the puck in front of his top glove it points straight ahead of him and the blade is five feet out; beside him it lies across, and nearer.
   */
  carrySide = true
  private readonly standSide = new WeakMap<PlayerPose, Aside>()
  private carryAside(pose: PlayerPose, id: string | null, dt: number, px: number, pz: number, tx: number, tz: number): { dx: number; dz: number; ft: number } {
    const has = this.carrySide && id !== null && (this.lastSnap?.carrier as string | null) === id && pose.handle?.id === id && !pose.netTie
    const m = this.standSide.get(pose) ?? newAside()
    const h = pose.rig.rightHanded ? -1 : 1, fx = h * Math.cos(pose.angle), fz = -h * Math.sin(pose.angle)
    // (with a man on him he keeps it in close; and a wide stand given up in a hurry pulled him two feet in a fifth of a second)
    let foe = Infinity
    if (has) for (const o of this.allPoses()) if (o !== pose && o.rig.visible && !o.official) foe = Math.min(foe, Math.hypot(o.worldX.pos - tx, o.worldZ.pos - tz), Math.hypot(o.worldX.pos - tx + (o.vx - pose.vx) * 0.4, o.worldZ.pos - tz + (o.vz - pose.vz) * 0.4))
    // (off the middle of his stickhandling, not after the puck as it goes from side to side: carryAside.ts)
    m.s = this.standRoom(pose, asideStep(m, has ? (px - tx) * fx + (pz - tz) * fz : null, foe, dt), -fx, -fz, tx, tz, dt)
    if (!has && m.s < 0.01) m.s = 0
    this.standSide.set(pose, m)
    return { dx: -fx * m.s, dz: -fz * m.s, ft: m.s }
  }
  /** `s` ft along (bx, bz) from his spot, as far as the boards and the men there let him. */
  private standRoom(pose: PlayerPose, s: number, bx: number, bz: number, tx: number, tz: number, dt: number): number {
    if (s > 0) {
      const wall = nearestBoards(tx, tz)
      const out = bx * wall.nx + bz * wall.nz
      if (out > 0.05) s = Math.min(s, Math.max(0, wall.dist - CARRY_STAND.wallFt) / out)
      let room = Infinity
      for (const o of this.allPoses()) {
        if (o === pose || !o.rig.visible || o.official) continue
        // (now, and as the two of them go on: a man cutting behind him is there in three tenths of a second)
        for (const ahead of [0, 0.15, 0.3]) {
          const dx = o.worldX.pos - tx + (o.vx - pose.vx) * ahead, dz = o.worldZ.pos - tz + (o.vz - pose.vz) * ahead
          const along = dx * bx + dz * bz
          const side = Math.abs(dx * bz - dz * bx)
          if (along > -1 && side < CARRY_STAND.manFt) room = Math.min(room, along - Math.sqrt(CARRY_STAND.manFt ** 2 - side ** 2))
        }
      }
      if (s > room) s = Math.max(0, room, s - CARRY_STAND.giveS * dt)
    }
    return s
  }

  private releaseLead(pose: PlayerPose, id: string, t: number, tx: number, tz: number): { dx: number; dz: number } | null {
    const at = this.releaseAt(id, t)
    if (!at) return null
    const best = at.r
    const w = at.w
    // (from the first moment of the lead, before the move itself begins: two rules for one step moved him in one frame)
    const plan = this.swingOf(id, best.t)
    const sw = plan ? { t: plan.t, u: t - plan.t, move: plan.move } : null
    if (sw) {
      // a full swing: the blade is ten feet from the puck a moment before it hits it, so he is led by where it WILL
      // meet the ice. The swing reaches for the puck a little; the rest is a step of his, set before the release.
      const C = contactOf(sw.move)
      let hit = this.swingHit.get(pose)
      if (!hit || hit.t !== best.t || sw.u < 0) {
        const c = Math.cos(pose.angle), s = Math.sin(pose.angle), m = pose.rig.rightHanded ? -1 : 1
        const wx = best.x - tx + pose.vx * sw.u
        const wz = best.z - tz + pose.vz * sw.u
        const ex = m * (wx * c - wz * s) - C.x
        const ez = wx * s + wz * c - C.z
        const e = Math.hypot(ex, ez) || 1
        // (his step first, as far as the lead goes; the arms take what is left, inside their room)
        const k = Math.min(C.room, Math.max(0, e - C.lead)) / e
        const x = C.x + ex * k, z = C.z + ez * k
        hit = { t: best.t, x, z, dx: wx - (m * x * c + z * s), dz: wz - (z * c - m * x * s) }
        this.swingHit.set(pose, hit)
      }
      const d = Math.hypot(hit.dx, hit.dz)
      const k = Math.min(1, C.lead / (d || 1)) * w
      return { dx: hit.dx * k, dz: hit.dz * k }
    }
    const rel = this.bladeRel.get(pose) ?? { dx: 0, dz: 0 }
    let dx = best.x - rel.dx - tx
    let dz = best.z - rel.dz - tz
    const d = Math.hypot(dx, dz)
    if (d > this.leadMaxFt) { dx *= this.leadMaxFt / d; dz *= this.leadMaxFt / d }
    return { dx: dx * w, dz: dz * w }
  }
  /** How many shot-coverage points the live camera held last frame (probe). */
  private lastKeep = 0
  /** The people off the ice (benchPeople.ts): null without authored athletes. */
  private bench: Record<'home' | 'away', { skaters: BenchFig[]; goalie: BenchFig | null; coach: BenchFig | null; assistants: BenchFig[] }> | null = null
  private benchAtlas: HTMLCanvasElement | null = null
  /** The clear visor (athlete.ts glassVisor), one material for every authored body. */
  private readonly visorGlass = visorGlassMaterial()
  private benchAtlasTex: THREE.CanvasTexture | null = null
  private benchUp: AtlasUploader | null = null
  private benchOwnerAtlas: HTMLCanvasElement | null = null
  /** Bench coaches drawn on the owner's street-clothes body (OwnerAssets.civilian). */
  private readonly benchCivilians = new Set<AthleteRig>()
  private benchOwnerAtlasTex: THREE.CanvasTexture | null = null
  private benchOwnerUp: AtlasUploader | null = null
  private benchDirty = false
  /** Each side's dressed skaters and goalies (every man the stream puts on the ice). */
  private dressed: Record<'home' | 'away', { skaters: string[]; goalies: string[] }> = { home: { skaters: [], goalies: [] }, away: { skaters: [], goalies: [] } }
  private benchPens: Stay[] = []
  private gather: GoalGather | null = null
  private benchGoals: Array<{ passer?: string; period: number; clock: number; t: number; side: 'home' | 'away'; scorer?: string }> = []
  /** Per goal (by its time): the scoring line's file along the bench, frozen when they set off (goalLineOffset). */
  private goalFiles = new Map<number, { rank: Map<string, number>; along: number } | null>()
  /** Every faceoff (drop time, set time, dot) — the linesman's schedule. */
  private faceoffs: Array<FaceoffCue & { deadFrom: number }> = []
  /** The faceoff whose stance is on now (set → half a second after the drop) and each man's part in it (faceoffPose.ts). */
  private foNow: FaceoffCue | null = null
  private foRoles = new Map<string, FaceoffRole>()
  /** Off the draw: how far each man is drawn off a man he is on top of (faceoffRoom). */
  private foRoom = new Map<string, { dx: number; dz: number }>()
  /** Where the linesman's hand had the puck when he let it go (world ft). */
  private readonly foHand = new THREE.Vector3()
  private foHeld = -1
  private readonly foPuck = new THREE.Vector3()
  /** The linesman: a stick-less skater rig in stripes who drops the puck (null without authored athletes). */
  private linesman: PlayerPose | null = null
  /** The second linesman: he only comes out to break up a fight (fightChoreo.ts). */
  private linesman2: PlayerPose | null = null
  /** The two referees (officials.ts): deep at the goal line in their end, trailing at the far blue line. */
  private referees: PlayerPose[] = []
  /** Which linesman drops each faceoff (by drop time; chosen when it comes up). */
  private readonly dropperFor = new Map<number, PlayerPose>()
  /** The linesmen have traded boards (officials.ts roles L1 / L2), and the drop that was last weighed for it. */
  private lineSwap = false
  private lineSwapFor = -1
  /** Fights (agent engine `fight` events): clips on the fighters, the linesmen, gear on the ice, the close shot. */
  private fightStager: FightStager | null = null
  /** FIGHT-POSE hook: the two men of a fight posed together (fightPose.ts). `fightPose` off = the solo clips (harness ?fightpose=0). */
  private fightSolver: FightSolver | null = null
  /** Net-front play (netFront.ts): the engine's tie-ups braced and engaged, rebounds jabbed at. Off = as before (harness ?netfront=0). */
  netFront = true
  /**
   * Inertialized switching (inertia.ts, docs/3D-ANIM-HANDOFF.md "Animation smoothness"): clips, base holds and
   * grip changes switch in one frame and the pose's offset decays on a spring. OFF: measured worse than the
   * fixed cross-fades (seed 5: score 15.7 vs 14.9 spikes/skater-min, mean pop 4.2 vs 3.5 cm, hand off the shaft
   * 1.2% vs 0.3%); the pops were in the grip solve, not the fades. Harness ?inertia=1 to try it.
   */
  inertia = false
  /** A scrum's pairs surge together and the broadcast frames it (harness ?scrumsurge=0: the old, glove-only shove). */
  scrumSurge = true
  /** A deke moves the carried puck (dekeMove.ts; harness ?dekemove=0: the old, the puck at its carry spot). */
  dekeMove = true
  /** A single active puck move. The engine supplies the outcome and steers the beaten opponent. */
  private fake: { rush?: number; by: string; on?: string; t: number; won: boolean; through: boolean; goalie: boolean } | null = null
  /** The deke clip a carrier is in, when it started (game s) and how long it runs. */
  private readonly dekeAt = new WeakMap<PlayerPose, { clip: string; t0: number; span: number }>()
  /** The skater in a deke clip with the sim's loose puck within his reach, or null. */
  private dekerOf(snap: PosSnapshot): string | null {
    const px = normXtoWorld(snap.puck.x)
    const pz = normYtoWorld(snap.puck.y)
    for (const p of [...this.homePoses, ...this.awayPoses]) {
      if (p.playerId === null || !p.rig.visible || p.mode !== 'play' || !p.layer?.playing.some((n) => n.startsWith('deke_'))) continue
      if (Math.hypot(px - p.worldX.pos, pz - p.worldZ.pos) < CARRY_REACH_FT) return p.playerId as string
    }
    return null
  }
  /** A deke is seen when he has the puck (dekeMove.ts; harness ?dekepuck=0). */
  private actionCues: ActionCue[] | null = null
  private dekesWithPuck(cues: ActionCue[], tl: MatchTimeline | null): ActionCue[] {
    if (!tl || !DEKE_PUCK.on) return cues
    return cues.flatMap((c) => {
      if (c.kind !== 'deke') return [c]
      const has = (t: number, near = false): boolean => {
        const s = tl.sampleAt(t)
        if (!s) return false
        if (s.carrier !== null || !near) return s.carrier === c.actorId
        const h = s.homeIds?.indexOf(c.actorId as PlayerId) ?? -1, w = s.awayIds?.indexOf(c.actorId as PlayerId) ?? -1
        const at = h >= 0 ? s.home[h] : w >= 0 ? s.away[w] : undefined
        return !!at && Math.hypot(normXtoWorld(s.puck.x) - normXtoWorld(at.x), normYtoWorld(s.puck.y) - normYtoWorld(at.y)) < 3.5
      }
      const w = dekeWait(c.absT, CLIPS[DEKE_CLIP[c.dekeKind ?? ''] ?? 'deke_fb']?.contact ?? 0.3, has)
      if (w === null) return []
      const wait = w.wait
      if (wait > DEKE_PUCK.late) {
        const s = tl.sampleAt(c.absT + wait), home = s?.homeIds?.indexOf(c.actorId as PlayerId) ?? -1
        const me = !s ? undefined : home >= 0 ? s.home[home] : s.away[s.awayIds?.indexOf(c.actorId as PlayerId) ?? -1]
        const near = !!s && !!me && [...(home >= 0 ? s.away : s.home), home >= 0 ? s.awayGoalie : s.homeGoalie].some((o) => Math.hypot(normXtoWorld(o.x) - normXtoWorld(me.x), normYtoWorld(o.y) - normYtoWorld(me.y)) < DEKE_PUCK.nearFt)
        if (!near) return []
      }
      return [wait > 0 || w.rush > 1 ? { ...c, absT: c.absT + wait, rush: w.rush } : c]
    })
  }
  /** How free of a blue line his deke is (0..1): all of it while none of his mates is over that line to look offside. */
  private dekeLine(pose: PlayerPose, puckX: number): number {
    const free = lineFree(puckX)
    if (free >= 1 || !DEKE_PUCK.on) return free
    const side = Math.sign(puckX)
    return this.allPoses().some((p) => p !== pose && p.team === pose.team && p.rig.visible && p.mode === 'play' && p.worldX.pos * side > 24) ? free : 1
  }
  private dekeProgress(pose: PlayerPose): { kind: string; u: number } | null {
    const clip = pose.layer?.playing.find((n) => n.startsWith('deke_')) ?? null
    if (!clip) { this.dekeAt.delete(pose); return null }
    let d = this.dekeAt.get(pose)
    if (!d || d.clip !== clip || this.clockPos < d.t0) { d = { clip, t0: this.clockPos, span: pose.layer?.span(clip) ?? 0.7 }; this.dekeAt.set(pose, d) }
    const kind = clip === 'deke_toedrag' ? 'toeDrag' : clip === 'deke_fake' ? 'shoulderFake' : clip === 'deke_wide' ? 'wide' : 'forehandBackhand'
    const ev = this.fake
    const move = ev && ev.by === pose.playerId && Math.abs(this.clockPos - ev.t) < 1 ? ev : null
    const duration = Math.max(0.2, Math.min(d.span, move?.goalie ? 0.54 : 0.69) / (move?.rush ?? 1))
    return { kind: move?.through ? 'through' : kind, u: Math.min(1, Math.max(0, (this.clockPos - d.t0) / duration)) }
  }
  /** Poses ease between rules (lean, net-front glove) and a blade never goes under the ice. Off = as before (harness ?ease=0). */
  easeSwitches = true
  private readonly inertializer = new Inertializer(
    ['hips', 'spine', 'chest', 'neck', 'head', 'shoulder_L', 'upperarm_L', 'forearm_L', 'hand_L', 'shoulder_R', 'upperarm_R', 'forearm_R', 'hand_R', 'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R', 'stick', 'stick_blade'],
    ['hips', 'stick', 'stick_blade']
  )
  /** ?mc=1: the same bones handed from one captured take to the next (captureBlend.ts). */
  private readonly captureBlend = new CaptureBlend(
    ['hips', 'spine', 'chest', 'neck', 'head', 'shoulder_L', 'upperarm_L', 'forearm_L', 'hand_L', 'shoulder_R', 'upperarm_R', 'forearm_R', 'hand_R', 'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R', 'stick', 'stick_blade'],
    ['hips', 'stick', 'stick_blade']
  )
  private inertiaT = 0
  /** Skates on the ice (footLock.ts): planted while he stands, level hips with the legs re-solved onto the skates. */
  footLock = true
  private readonly feet = new FootLock()
  /** How long the live blend's last lag in his arms takes to go once the skating core has him (s; 0 = dropped at once). */
  blendOutS = 0.15
  private readonly blendArms = (['shoulder_L', 'upperarm_L', 'forearm_L', 'hand_L', 'shoulder_R', 'upperarm_R', 'forearm_R', 'hand_R', 'stick', 'stick_blade'] as const).map((n) => ({ n, q: new THREE.Quaternion(), p: new THREE.Vector3() }))
  /**
   * After a rig is fully posed: start an inertial transition on a switch, apply the decaying offset (inertia.ts),
   * then the skates' contact (footLock.ts).
   */
  private inertialize(pose: PlayerPose, dt: number): void {
    const r = pose.rig
    if (!r.visible || this.fightSolver?.owns(r)) { this.inertializer.reset(r); this.captureBlend.reset(r); this.feet.reset(r); return }
    const who = String(pose.playerId ?? '')
    if (this.captureEnabled && pose.skating) {
      const B = r.bones as unknown as Record<string, THREE.Bone>
      if (pose.captureName) {
        this.feet.reset(r)
        this.captureBlend.step(r, r.root, B, `${pose.captureName}#${pose.skating?.leg ?? 0}`, dt, who, this.inertiaT, CAPTURE_BLEND.takeS)
        for (const h of ['L', 'R'] as const) {
          captureHinge(B[`upperarm_${h}`]!.quaternion, B[`forearm_${h}`]!.quaternion, B[`hand_${h}`]!.quaternion)
        }
        followPalms(r, pose.captureRoll, pose.skating.twoHands)
        this.captureBlend.commit(r, r.root, B)
        return
      }
      // (the ordinary pose is finished first, skates and all: what settles it after the hand-off is not carried across it)
      this.lockFeet(pose, who, dt)
      r.fitHeldStick()
      this.captureBlend.step(r, r.root, B, `${(pose.layer?.playing ?? []).join('+')}|${r.gripState ?? ''}|${pose.netTie ? 1 : 0}`, dt, who, this.inertiaT, CAPTURE_BLEND.actionS)
      r.settleTwist()
      return
    } else if (this.inertia) {
      const sig = `${(pose.layer?.playing ?? []).join('+')}|${r.gripState ?? ''}|${pose.mode}|${pose.netTie ? 1 : 0}`
      this.inertializer.step(r, r.bones as unknown as Record<string, THREE.Bone>, sig, dt, who, this.inertiaT)
    } else this.inertializer.reset(r)
    if (this.coreShare(pose) < 1) this.lockFeet(pose, who, dt)
    else this.feet.reset(r)
    // Carry the finished leg pose across line changes. The rigid grip is
    // fitted after blending so the shaft still goes through both palms.
    const coreHas = this.coreShare(pose) > 0.999
    // (a man just over the boards: what his arms and stick still lag behind as the skating core has him whole is let go over a
    // moment; dropped with the blend, both hands jumped 0.4 ft in one picture)
    const old = pose.liveBlend
    if (old) old.out = coreHas ? old.out + dt : 0
    if (coreHas && old && (old.out >= this.blendOutS || !(pose.climb || old.out > dt))) delete pose.liveBlend
    if (!this.inertia && !r.goalie && !pose.official && (!coreHas || pose.liveBlend)) {
      const blend = pose.liveBlend ??= new LiveBlend()
      const paired = r.rideStat.on && r.rideStat.kR >= 0.999 && r.rideStat.kL >= 0.999
      // The reach starts before the carry pose becomes dominant.
      const reaching = r.gripState === 'relaxed' && pose.gripTarget === 'carry'
      const grip = paired ? r.gripState ?? 'held' : 'free'
      const contact = this.hitPhys?.isActive(r) ? this.hitPhys : null
      // A long held stop already settles under the regular body filter.
      // Only short impulses need a slower response at entry.
      const impulse = pose.layer?.playing.some(n => n === 'skate_start' || n === 'pass' || n === 'poke' || n === 'shot_snap' || n === 'shot_onetimer')
      const action = !!contact || impulse || pose.layer?.playing.includes('hockey_stop')
      const swing = this.feet.swing(r) * (pose.netTie ? 1 : r.skatingLoad)
      const share = coreHas ? smoothstep01(0, this.blendOutS, blend.out) : 0, arms = this.blendArms
      if (share > 0) arms.forEach((a) => { a.q.copy(r.bones[a.n].quaternion); a.p.copy(r.bones[a.n].position) })
      blend.step(r.bones as unknown as Record<string, THREE.Bone>, who, pose.mode + !!pose.netTie,
        grip, this.inertiaT, dt, action, contact?.isDown(r), swing, !!pose.netTie, paired && reaching, impulse,
        r.rideStat.free > 0 ? { low: r.rightHanded ? 'R' : 'L', k: Math.min(1, r.rideStat.free) } : null)
      if (share > 0) arms.forEach((a) => { r.bones[a.n].quaternion.slerp(a.q, share); r.bones[a.n].position.lerp(a.p, share) })
    }
    // (not over a hit: the physics starts from the pose he was drawn in, and the skating pose laid back over it held his legs and trunk out of his fall)
    if (this.coreShare(pose) > 0 && !this.hitPhys?.isActive(r)) this.core.restore(r)
    // (while a blow has his arms the two gloves do not say which way the stick points: they came together and it jumped round him)
    const blow = this.hitPhys?.share(r) ?? 0, st = r.bones.stick
    if (blow > 0) { this.gV.copy(st.position); this.gQ.copy(st.quaternion) }
    r.fitHeldStick()
    if (blow > 0) {
      st.position.lerp(this.gV, blow); st.quaternion.slerp(this.gQ, blow)
      r.bones.stick_blade.position.copy(st.position)
      st.updateMatrixWorld(true); r.bones.stick_blade.updateMatrixWorld(true)
    }
    r.settleTwist()
  }
  // (a scorer's clip puts his skates and his knee where they go: the lock threw the front one 1.6 ft for a frame)
  private lockFeet(pose: PlayerPose, who: string, dt: number): void {
    const r = pose.rig
    if (this.footLock && !r.goalie && !pose.layer?.playing.some((n) => SCORER_CLIP.test(n))) this.feet.step(r, who, dt, !!this.hitPhys?.isActive(r), (pose.layer?.playing ?? []).some((c) => SKATES_DOWN_CLIP.test(c)))
    else this.feet.reset(r)
  }
  /** After a goal the line's free hands meet the bench's gloves (gloveTaps). Off = as before (harness ?glovetap=0). */
  gloveTap = true
  /** The bench's own small life (benchIdle.ts). Off = the old held looks (harness ?benchlife=0, for the cost). */
  benchLife = true
  /** The beaten goalie's reaction (goalieReact.ts). Off = his stance only (harness ?dejected=0). */
  dejectedGoalie = true
  /** The stream's marks drawn (matchMarks.ts: iron, surge, scrums, jaws, lunges). Off = none of them (harness ?marks=0). */
  marks = true
  /** A defender near the man with the puck plays it with his stick (pressStick.ts). Off = as before (harness ?press=0). */
  pressing = true
  private presses = new WeakMap<PlayerPose, PressState>()
  /** ...and strides after him instead of gliding along (harness ?chase=0). */
  chasing = true
  /** The man with the puck puts his back to a man on him (coverPuck.ts); harness ?cover=1. */
  /** Off: his chest went over and back 8.8 times a minute with a man near, 6.4 without it (seed 610), however slowly he turned. */
  covering = false
  /** A defender on the puck pokes at it now and then, one hand (pressStick.ts JAB); harness ?jab=0. */
  jabbing = true
  /** ...round the man too, with his body behind it (pressStick.ts POKE_IN); harness ?lunge=0. */
  lunging = true
  private covers = new WeakMap<PlayerPose, CoverState>()
  private pressOn: PlayerId | null = null
  private netTies: (NetTie | WallTie)[] = []
  private tieStream: GameStream | null = null
  /** Board battles drawn as a tie-up on the wall (boardBattle.ts); harness ?boards=0 = as before. */
  boardBattles = true
  private readonly wallV = new THREE.Vector3()
  private rebounds: number[] = []
  private blocks: ShotBlock[] = []
  private readonly nfV = new THREE.Vector3()
  private readonly nfV2 = new THREE.Vector3()
  /** The stream's marks (matchMarks.ts): shots off the iron, momentum surges, post-whistle scrums, men barking at the referee, back-checkers' stick lifts. */
  private ironHits: IronHit[] = []
  private ironPrev = -Infinity
  private ironBeat: { until: number; sign: -1 | 1 } | null = null
  private ironCrowd = 0
  private surges: SurgeSpan[] = []
  /** The momentum surge as drawn (probes read these): its eased level 0..1, whose it is, the crowd lift it gives, the lens it closes. */
  surgeLevel = 0
  surgeSide: 'home' | 'away' | null = null
  surgeCrowd = 0
  surgeTighten = 0
  private scrums: Scrum[] = []
  private jaws: Jaw[] = []
  private lunges: Array<{ t: number; id: string }> = []
  /** Every poke of the engine's, by the man who makes it (game seconds, in order). */
  private pokeTimes = new Map<string, number[]>()
  /** This frame's drawn pull of each man in a scrum toward his man (scrumOffsets). */
  private scrumOff = new Map<string, { dx: number; dz: number }>()
  /** Probes: the last iron ring (game s, net, post/bar) and how many have rung. */
  ironRung = { n: 0, last: -1, sign: 0 as number, bar: false }
  fightPose = true
  /** FIGHT-POSE hook: a landed punch is a physical impact on the man hit (punchPhysics.ts); off = the keyed rock (harness ?punchphys=0). */
  fightPhysics = true
  private fights: StagedFight[] = []
  private fightGear: Array<{ prop: FightProp; mesh: THREE.Mesh; lies: number }> = []
  private fightClock = 0
  private readonly gloveOut = new THREE.Vector3()
  /** Who has marks on him now (faceMarks.ts). */
  private readonly marked = new Set<AthleteRig>()
  /** Blood in fights (a display setting): off = bruises only. */
  fightBlood = true

  /** What a fight left on him, tonight's or one still healing (faceMarks.ts). A plain reckoning from the time, so a replay and a jump show what was there then. */
  private updateFace(rig: AthleteRig, id: string | null, t: number): void {
    if (rig.goalie || rig.kit === COACH_KIT) return
    const m = rig.mesh.material, gear = Array.isArray(m) ? m[1] : undefined, worn = id ? this.labels[id]?.marks : undefined
    const now = id && (worn?.length || this.fights.some((f) => t > f.absT && (f.home === id || f.away === id))) ? markedAt(id, t, worn, this.fights, this.fightBlood) : null
    if (!now && !this.marked.has(rig)) return
    putMarks(gear, now)
    rig.setStained(now?.drops ?? 0, now?.dry ?? 0, id ? ownNumber(id, 73) : 0)
    rawHands(rig, now?.knuckles.L ?? 0, now?.knuckles.R ?? 0, now?.knuckles.blood ?? 0)
    if (now) this.marked.add(rig); else this.marked.delete(rig)
  }
  /** The fight whose close-up was asked for (absT), so it is asked once (W3 S7 requestCut). */
  private fightCutFor = -1
  /** ...and for whose marks the close picture after it. */
  private markedCutFor = -1
  private seatedCutFor = -1
  /**
   * A scoring shot plays a little slower: the wind-up, the puck's flight and the puck crossing the
   * line took about a second at full speed and the owner could not take it in (2026-12-05). Time
   * eases down to GOAL_PACE over the last GOAL_PACE_LEAD_S before a goal and back up just after;
   * the sim is untouched (only the clock the viewer watches it on).
   */
  /** Play the baked neutral two-hand hold under plain skating (harness ?hold=0 turns it off for before/after). */
  neutralHold = true
  /**
   * The carrier takes his own keyed hold (hold_carry) while the puck is his. OFF: he keeps the two-handed
   * skating hold (the pack's own pose) and its blade goes to the puck, so gaining or losing the puck changes
   * no pose at all. Measured 2026-12-06 with the stick riding in the hands and the engine carrying the puck on
   * his forehand side: forearm inside the trunk 100% of carry frames in the keyed hold against 14%, forearm
   * through a thigh 18% against 1.4%.
   */
  carryHold = false
  goalSlowMo = false // off: the owner saw it as play changing speed in a weird way (2026-12-05); a replay is the place for slow motion
  private goalPace(t: number): number {
    if (!this.goalSlowMo) return 1
    let k = 0
    for (const g of this.benchGoals) {
      const d = g.t - t
      if (d > GOAL_PACE_LEAD_S + GOAL_PACE_EASE_S || d < -(GOAL_PACE_TAIL_S + GOAL_PACE_EASE_S)) continue
      const inK = d > GOAL_PACE_LEAD_S ? 1 - (d - GOAL_PACE_LEAD_S) / GOAL_PACE_EASE_S : 1
      const outK = d < -GOAL_PACE_TAIL_S ? 1 - (-d - GOAL_PACE_TAIL_S) / GOAL_PACE_EASE_S : 1
      k = Math.max(k, Math.max(0, Math.min(inK, outK)))
    }
    const e = k * k * (3 - 2 * k)
    return 1 - (1 - GOAL_PACE) * e
  }
  /** Keep the same official through the whole gesture, even as the puck moves. */
  private calls: Call[] = []
  private caller: PlayerPose | null = null
  private call: Call | null = null
  /** Was `id` just penalised (the call up to 20 s ago)? */
  private penaltyFor(id: string, t: number): boolean {
    return this.benchPens.some((p) => p.id === id && t >= p.t - 1 && t <= p.t + 20)
  }

  /** Body contacts (agent engine hit events: who, whom, where). */
  private hits: HitBeat[] = []
  /** The trunks in a hit: the load, the drive, the man hit thrown the way he was pushed (hitBody.ts; harness ?hits=old). */
  get hitBody(): boolean { return this.hitBodyOn }
  set hitBody(on: boolean) { this.hitBodyOn = on; if (this.choreo) this.choreo.directedHits = on }
  private hitBodyOn = true
  /** The push of a hit whose stream does not say it (unit, world), fixed at contact; before it the hitter's line to his man. */
  private readonly hitDir = new WeakMap<object, { x: number; z: number }>()
  /** The bend of a man in a hit now, along the push, or null. */
  private hitBendAt(pose: PlayerPose): { b: HitBend; dx: number; dz: number; thrown: boolean; meet: { rig: AthleteRig; u: number } | null } | null {
    if (!this.hitBody || pose.playerId === null || pose.official || pose.rig.goalie || pose.mode !== 'play' || this.fightSolver?.owns(pose.rig)) return null
    const id = pose.playerId as string
    let best: ReturnType<typeof this.hitBendAt> = null
    for (const h of this.hits) {
      const u = this.clockPos - h.t
      if (u > bendEnd(1)) continue
      if (u < -HIT_BODY.loadS) break
      if (h.by !== id && h.on !== id) continue
      const b = h.by === id ? hitterBend(u, h) : hitBend(u, h)
      if (!b) continue
      let d = h.push ?? (u >= 0 ? this.hitDir.get(h) : undefined)
      if (!d) {
        const find = (q: string) => [...this.homePoses, ...this.awayPoses].find((p) => p.rig.visible && (p.playerId as string | null) === q)
        const by = find(h.by)
        const on = find(h.on)
        if (!by || !on) continue
        const x = on.worldX.pos - by.worldX.pos
        const z = on.worldZ.pos - by.worldZ.pos
        const n = Math.hypot(x, z)
        if (n < 0.1) continue
        d = { x: x / n, z: z / n }
        if (u >= 0) this.hitDir.set(h, d)
      }
      let meet: { rig: AthleteRig; u: number } | null = null
      if (h.by === id) {
        const on = [...this.homePoses, ...this.awayPoses].find((p) => p.rig.visible && (p.playerId as string | null) === h.on)
        if (on && Math.hypot(on.worldX.pos - pose.worldX.pos, on.worldZ.pos - pose.worldZ.pos) < 5) meet = { rig: on.rig, u }
      }
      const c = { b, dx: d.x, dz: d.z, thrown: h.on === id, meet }
      // (two hits at once: the bigger bend)
      if (!best || Math.abs(b.lean) + b.drop > Math.abs(best.b.lean) + best.b.drop) best = c
    }
    return best
  }

  /**
   * Contact at a hit (W2, owner: "he wasn't even hit by anyone when he falls
   * over"): the engine resolves the collision between two 4 Hz frames, so the
   * interpolated bodies can be 5+ ft apart at the moment it says they met. The
   * two men are drawn INTO the engine's own contact point — a fact from the
   * stream, not an invention — as early as it takes to skate there (meetTime:
   * in a fixed quarter of a second the hitter was shot at his man at 40 ft/s).
   */
  private contactAt(id: string, t: number, tx: number, tz: number): { x: number; z: number } {
    let sum = 0, none = 1, dx = 0, dz = 0
    for (const h of this.hits) {
      if (h.t < t - MEET.holdS - MEET.mostS) continue
      if (h.t > t + MEET.holdS + MEET.mostS) break
      if ((h.by !== id && h.on !== id) || !h.by) continue
      const T = this.meetTimes(h, id)
      const w = meetShare(t - h.t, T.in, T.out)
      if (w <= 0) continue
      // (he keeps his own stride all the way, in and out, only shifted: held on the place itself he stood still for a moment
      // and was thrown after the play, 30 to 16 to 25 ft/s on a brush the engine skated through)
      const s = T.off
      // (two hits close together: whichever is nearer its contact has him, all of him at the contact itself)
      const k = w / (1.0001 - w)
      sum += k; none *= 1 - w
      dx += s.x * k; dz += s.z * k
    }
    return sum > 0 ? { x: tx + (dx / sum) * (1 - none), z: tz + (dz / sum) * (1 - none) } : { x: tx, z: tz }
  }
  /** Where a man of a hit is drawn at its contact, when the stream has him at (tx, tz). */
  private meetSpot(h: HitBeat, id: string, tx: number, tz: number): { x: number; z: number } {
    if (this.hitBody && h.push) {
      // the man hit where the engine has him, the hitter behind him along the push: shoulder into him, never past him
      const back = h.by === id ? HIT_BODY.apartFt : 0
      return { x: h.x - h.push.x * back, z: h.z - h.push.z * back }
    }
    // each man on his own side of the contact point, shoulder to shoulder
    const dx = tx - h.x
    const dz = tz - h.z
    const d = Math.hypot(dx, dz) || 1
    return { x: h.x + (dx / d) * HIT_SHOULDER_FT, z: h.z + (dz / d) * HIT_SHOULDER_FT }
  }
  /** How long the two sides of a contact take this man, worked out once a hit. */
  private readonly meets = new WeakMap<HitBeat, Partial<Record<string, { in: number; out: number; off: { x: number; z: number } }>>>()
  private meetOff(h: HitBeat, id: string, p: { x: number; z: number }): { x: number; z: number } {
    const s = this.meetSpot(h, id, p.x, p.z)
    return { x: s.x - p.x, z: s.z - p.z }
  }
  private meetTimes(h: HitBeat, id: string): { in: number; out: number; off: { x: number; z: number } } {
    let all = this.meets.get(h)
    if (!all) this.meets.set(h, (all = {}))
    const had = all[id]
    if (had) return had
    const tl = this.timeline
    if (!tl) return { in: MEET.leastS, out: MEET.leastS, off: { x: 0, z: 0 } }
    const at = (t: number): { x: number; z: number } | null => {
      const s = tl.sampleAt(t)
      if (!s) return null
      for (const [ids, pos] of [[s.homeIds, s.home], [s.awayIds, s.away]] as const) {
        const p = pos[(ids as readonly unknown[] | undefined)?.indexOf(id) ?? -1]
        if (p) return { x: normXtoWorld(p.x), z: normYtoWorld(p.y) }
      }
      return null
    }
    const met = at(h.t)
    const off = met ? this.meetOff(h, id, met) : { x: 0, z: 0 }
    return (all[id] = {
      off,
      in: meetTime((d) => at(h.t - d), () => off, h.by === id ? MEET.pullFt : Infinity),
      out: meetTime((d) => at(h.t + d), () => off, MEET.outFt),
    })
  }

  /**
   * A hit at its contact moment (choreo.ts): the man hit blends into a powered
   * ragdoll kicked along the sim's push, the hitter drives on through, and a man
   * driven into the boards flexes the glass. The sim already chose the clip
   * (stays up / stumbles / goes down / pinned); physics only shapes it.
   */
  private hitLanded(h: HitLanded): void {
    const phys = this.hitPhys
    const tgt = h.target as unknown as PlayerPose
    const beat = this.hits.find((q) => q.on === (tgt.playerId as string | null) && Math.abs(q.t - this.clockPos) < 0.3)
    if (phys && tgt.rig.visible && !tgt.rig.goalie) {
      const up = h.knockdown && this.getupMove
      phys.begin(tgt.rig, (tgt.playerId as string | null) ?? null, {
        ...(up && tgt.rig.stick ? { hold: tgt.rig.mirrorW > 0.5 ? ('L' as const) : ('R' as const) } : {}),
        ...(h.cue.trip && up ? { trip: true, kick: 0.55 } : {}),
        // (a stick in the face: his head goes, not his chest)
        ...(h.cue.foul === 'high-sticking' ? { punch: true } : {}),
        force: h.hardness, dirX: h.dirX, dirZ: h.dirZ, x: h.x, z: h.z,
        ...(beat && this.hitBody && h.knockdown ? { kick: throwOf(beat) } : {}),
        knockdown: h.knockdown, boards: h.pinned, holdS: h.holdS, vx: tgt.vx, vz: tgt.vz,
        other: (h.hitter as unknown as PlayerPose | null)?.rig ?? null, onGather: up ? this.willGetUp(tgt, h.holdS, h.clip, 0.94 + 0.12 * Math.abs(Math.sin(h.cue.absT * 91.7))) : h.face, // PHYSICS-HITS hook: the falling body cannot pass through the hitter; the get-up is turned to the way he lies
      })
    }
    // (the pose he starts from has his stick turned off the boards already: turned by as much again, it jumped 3 ft for a picture)
    if (phys?.isActive(tgt.rig)) tgt.wallTurn = tgt.wallTurnV = 0
    const hitter = h.hitter as unknown as PlayerPose | null
    if (phys && hitter && hitter.rig.visible && !h.battle) phys.followThrough(hitter.rig, h.dirX, h.dirZ, h.hardness * (beat && this.hitBody ? 1 - joltOf(beat) : 1))
    const b = nearestBoards(h.x, h.z)
    if (b.dist < 5 && (h.pinned || h.cue.hitKind === 'boards')) this.arena.flexGlass(h.x, h.z, h.pinned ? h.hardness : 0.5 * h.hardness)
    // the building notices a big one: the fans nearest it come up out of their seats
    const big = h.knockdown || h.pinned ? Math.max(0.7, h.hardness) : h.hardness
    // (a man who stays down hurt: nobody is up cheering it)
    const hurt = this.injuryNow()
    if (big > 0.45 && !(hurt && hurt.id === (tgt.playerId as string | null))) this.crowdReactHit(h.x, h.z, big, hitter ? (this.homePoses.includes(hitter) ? 'home' : 'away') : undefined)
  }

  /** A hit the crowd reacts to (arena art): the strongest recent one wins, then it fades. */
  private crowdReactHit(x: number, z: number, strength: number, by?: 'home' | 'away'): void {
    if (strength < this.crowdHit.strength) return
    this.crowdHit = { x, z, strength: Math.min(1, strength), by }
  }

  /** The drawn chest (world x/z) — where a check's shoulders meet (VT11). */
  private chestOf(rig: AthleteRig): { x: number; z: number } {
    const m = rig.bones.chest.matrixWorld.elements
    return { x: m[12]!, z: m[14]! }
  }

  private separateChecks(t: number): void {
    if (!this.hitBody) return
    for (const h of this.hits) {
      if (h.t < t - 0.2) continue
      if (h.t > t + 0.2) break
      const men = this.homePoses.concat(this.awayPoses)
      const by = men.find(p => p.playerId === h.by && p.rig.visible)?.rig
      const on = men.find(p => p.playerId === h.on && p.rig.visible)?.rig
      if (!by || !on) continue
      by.bones.chest.updateWorldMatrix(true, false)
      on.bones.chest.updateWorldMatrix(true, false)
      const a = this.chestOf(by), b = this.chestOf(on)
      const dx = b.x - a.x, dz = b.z - a.z
      const gap = Math.hypot(dx, dz)
      const back = checkClearance(gap, t - h.t)
      if (!back) continue
      const n = gap > 0.05 ? { x: dx / gap, z: dz / gap } : h.push ?? this.hitDir.get(h)
      if (!n) continue
      const r = by.root.position
      const spot = clampToRink(r.x - back * n.x, r.z - back * n.z, 1)
      r.set(spot.x, r.y, spot.z)
      by.root.updateMatrixWorld(true)
    }
  }

  /**
   * Nobody stands in a man who is down: whoever's body is in him is drawn beside him, eased there and back. The man with
   * the puck keeps his spot (the puck is on his blade), and so do a goalie and a fighter; the one on the ice gives way to them.
   */
  private standClear(dt: number): void {
    if (!DOWN_CLEAR.on) return
    const want = new Map<PlayerPose, { x: number; z: number }>()
    const men = [...this.allPoses(), ...this.officials()].filter((p) => p.rig.visible && p.mode !== 'idle')
    for (const d of men) {
      const g = this.getups.get(d)
      if (!g || this.clockPos - g.from < STAND_CLEAR.fromS || this.clockPos > g.free + GETUP.len + STAND_CLEAR.afterS) continue
      let lying: ReturnType<typeof bodyCaps> | null = null
      for (const o of men) {
        if (o === d) continue
        const a = d.rig.root.position, b = o.rig.root.position
        if (Math.hypot(a.x - b.x, a.z - b.z) > 8) continue
        const off = wayClear((lying ??= bodyCaps(d.rig)), bodyCaps(o.rig))
        if (!off.x && !off.z) continue
        const stays = o.rig.goalie || o.playerId === this.lastCarrier || !!this.fightSolver?.owns(o.rig) || !!this.getups.get(o)
        const who = stays ? d : o, s = stays ? -1 : 1
        const add = (p: PlayerPose, x: number, z: number): void => { const w = want.get(p); want.set(p, { x: (w?.x ?? 0) + x, z: (w?.z ?? 0) + z }) }
        // (where the boards stop him, the other one makes up the rest)
        const r = who.rig.root.position
        const to = clampToRink(r.x + s * off.x, r.z + s * off.z, 1)
        const sx = to.x - r.x - s * off.x, sz = to.z - r.z - s * off.z
        add(who, s * off.x + sx, s * off.z + sz)
        if (who === o && Math.hypot(sx, sz) > 0.05) add(d, sx, sz)
      }
    }
    for (const p of men) {
      const w = want.get(p)
      let st = this.standOff.get(p)
      if (!w && !st) continue
      if (!st) this.standOff.set(p, (st = { x: [0, 0], z: [0, 0] }))
      if (dt <= 0) { this.standOff.delete(p); continue }
      followSpring(st.x, w?.x ?? 0, STAND_CLEAR.hl, dt)
      followSpring(st.z, w?.z ?? 0, STAND_CLEAR.hl, dt)
      if (!w && Math.hypot(st.x[0], st.z[0]) < 0.01) { this.standOff.delete(p); continue }
      const r = p.rig.root.position
      const spot = clampToRink(r.x + st.x[0], r.z + st.z[0], 1)
      r.set(spot.x, r.y, spot.z)
      p.rig.root.updateMatrixWorld(true)
    }
  }

  /** The faceoff whose set/drop window holds `t` (the linesman has the puck over the dot). */
  private faceoffAround(t: number): (typeof this.faceoffs)[number] | null {
    for (const f of this.faceoffs) {
      if (f.t < t) continue
      // (never while the play before it is still live: W3 S9b, the exit period - a period's
      // opening draw comes 1.75 s after the horn, so the 2.5 s hold put the puck in the
      // linesman's hand at centre 0.75 s before the last period ended, 94 ft in a frame)
      return t >= Math.max(Math.min(f.set, f.t - FACEOFF_HOLD_MIN_S), f.deadFrom) ? f : null
    }
    return null
  }
  /** The faceoff the men are set for (or just coming out of) at `t`; who is who in it is settled as the set begins. */
  private faceoffStance(t: number, snap: PosSnapshot): void {
    const f = this.faceoffs.find((x) => x.t + FACEOFF_POSE_END > t) ?? null
    this.foRoom.clear()
    if (f && t >= f.t) {
      const men: Array<{ id: string; x: number; z: number; centre: boolean }> = []
      for (const [ids, pos] of [[snap.homeIds, snap.home], [snap.awayIds, snap.away]] as const) ids?.forEach((id, k) => {
        const q = pos[k]
        if (id && q) men.push({ id, x: normXtoWorld(q.x), z: normYtoWorld(q.y), centre: id === f.winner || id === f.loser })
      })
      this.foRoom = faceoffRoom(men, t - f.t)
    }
    const on = f !== null && t >= Math.min(f.set, f.t - FACEOFF_POSE.minSetS) && t >= f.deadFrom ? f : null
    if (on === this.foNow) return
    this.foNow = on
    this.foRoles.clear()
    if (!on) return
    if (!on.dir) {
      // where the sim's puck goes off it
      const p = this.timeline?.sampleAt(on.t + (on.tieUp ? 0.9 : 0.4))?.puck
      const dx = p ? normXtoWorld(p.x) - on.x : 0
      const dz = p ? normYtoWorld(p.y) - on.z : 0
      const l = Math.hypot(dx, dz)
      if (l > 0.5) on.dir = { x: dx / l, z: dz / l }
    }
    const put = (ids: readonly (PlayerId | undefined)[] | undefined, pos: ReadonlyArray<{ x: number; y: number } | undefined>): void => {
      ids?.forEach((id, k) => {
        const q = pos[k]
        if (!id || !q) return
        const dx = normXtoWorld(q.x) - on.x
        const r = Math.hypot(dx, normYtoWorld(q.y) - on.z)
        if (id === on.winner || id === on.loser) this.foRoles.set(id, 'centre')
        else if (r < 60) this.foRoles.set(id, r < 22 && Math.abs(dx) < 6 ? 'wing' : 'back')
      })
    }
    put(snap.homeIds, snap.home)
    put(snap.awayIds, snap.away)
  }

  /** One man's part in the faceoff and how far he is in the stance (null = none). A man still skating in is not in it yet. */
  private faceoffPart(pose: PlayerPose): { c: FaceoffCue; role: FaceoffRole; w: number } | null {
    const c = this.foNow
    const id = pose.playerId as string | null
    if (!c || id === null || pose.official || pose.rig.goalie || pose.mode !== 'play') return null
    const role = this.foRoles.get(id)
    if (!role) return null
    const moving = this.clockPos < c.t ? 1 - smoothstep01(3, 7, Math.hypot(pose.vx, pose.vz)) : 1
    const w = stanceAt(c, role, id, this.clockPos) * moving
    return w > 0.001 ? { c, role, w } : null
  }

  /** A wing at a draw: how he stands (faceoffPose.ts wingSet) from the sim's spot (x, z), and how much of it; null = the sim's own. */
  private faceoffWing(pose: PlayerPose, x: number, z: number): { set: ReturnType<typeof wingSet>; w: number } | null {
    const c = this.foNow
    const id = pose.playerId as string | null
    if (!c || id === null || pose.official || pose.rig.goalie || pose.mode !== 'play' || this.foRoles.get(id) !== 'wing') return null
    const w = wingHold(c, id, this.clockPos) * (this.clockPos < c.t ? 1 - smoothstep01(3, 7, Math.hypot(pose.vx, pose.vz)) : 1)
    if (w <= 0.001) return null
    const at = this.wingLine(c, id, x, z)
    return { set: wingSet(c, id, at.x, at.z, this.clockPos, pose.rig.rightHanded), w }
  }

  /** The place his set is counted from (wingFrom): (x, z) now, the place he left it from after. */
  private wingLine(c: FaceoffCue, id: string, x: number, z: number): { x: number; z: number } {
    return wingFrom(c, id, this.clockPos, (t) => {
      if (t >= this.clockPos) return { x, z }
      const s = this.timeline?.sampleAt(t), h = s?.homeIds?.indexOf(id as PlayerId) ?? -1
      const q = h >= 0 ? s?.home[h] : s?.away[s.awayIds?.indexOf(id as PlayerId) ?? -1]
      return q ? { x: normXtoWorld(q.x), z: normYtoWorld(q.y) } : { x, z }
    })
  }

  /** The blade's spot for a man in the faceoff stance (world ft): a centre's over the dot, a wing's between him and his man. */
  private faceoffBlade(pose: PlayerPose): { x: number; z: number; w: number; low: number; seat?: GripInput['seat'] } | null {
    const p = this.faceoffPart(pose)
    if (!p) return null
    const id = pose.playerId as string
    const low = FACEOFF_POSE.lowHand[p.role] * p.w
    if (p.role === 'centre') return { ...centreBlade(p.c, id, pose.worldX.pos >= p.c.x ? 1 : -1, this.clockPos, pose.rig.rightHanded), w: p.w, low, seat: { x: -FACEOFF_POSE.seat.out, y: FACEOFF_POSE.seat.up, w: p.w } }
    const s = pose.rig.rightHanded ? -1 : 1
    const W = FACEOFF_POSE.wing
    // (a wing's stick is never quite still on the ice)
    const j = p.role === 'wing' ? 0.1 * Math.sin(this.clockPos * 2.3 + hash01(id) * 6.3) : 0
    const side = s * (W.side + j)
    const a = pose.angle
    let x = pose.worldX.pos + Math.sin(a) * W.ahead + Math.cos(a) * side
    if (p.role === 'wing' && this.clockPos < p.c.t) {
      const own = pose.worldX.pos >= p.c.x ? 1 : -1
      x = p.c.x + own * Math.max(WING_SET.laneFt, (x - p.c.x) * own)
    }
    return { x, z: pose.worldZ.pos + Math.cos(a) * W.ahead - Math.sin(a) * side, w: p.w, low }
  }

  /** The trunk of a man in the faceoff stance (null = not in one). */
  private faceoffCrouch(pose: PlayerPose): { p: Parameters<typeof crouchRig>[1]; w: number } | null {
    const part = this.faceoffPart(pose)
    if (!part) return null
    const { c, role, w } = part
    const F = FACEOFF_POSE
    const id = pose.playerId as string
    const s = -1 // authored left-handed: the bottom hand's shoulder (his left) comes forward; a right shot is mirrored after
    let lean: number = F.lean[role]
    let twist = s * F.twist[role]
    const u = this.clockPos - c.t
    if (role === 'centre' && u > 0) {
      // on the drop: the shoulders go in with the stick; the winner pulls it through
      const go = smoothstep01(0, 0.08, u)
      lean += 0.1 * go * (c.tieUp ? 1 : 1 - smoothstep01(0.1, 0.3, u))
      if (id === c.winner) twist += s * 0.3 * smoothstep01(0.06, 0.3, u)
    }
    if (role === 'wing') {
      const at = this.wingLine(c, id, pose.worldX.pos, pose.worldZ.pos)
      const W = wingSet(c, id, at.x, at.z, this.clockPos, pose.rig.rightHanded)
      const m = pose.rig.rightHanded ? -1 : 1 // (mirrored after, as above)
      return { p: { lean: lean + W.lean, twist, look: 0.3, drop: W.drop, widen: W.widen, flat: true, roll: m * W.roll, head: m * W.head }, w }
    }
    return { p: { lean, twist, look: role === 'centre' ? 0.5 : 0.12, drop: F.drop[role], widen: F.widen[role], fwd: F.fwd[role], flat: true }, w }
  }

  /** A faceoff is coming in this stoppage (the puck has been collected for it). */
  private faceoffAhead(t: number): boolean {
    const d = this.deadAt(t)
    return d !== null && this.faceoffs.some((f) => f.t >= t && f.t <= t + 30)
  }

  private deadAt(t: number): { x: number; z: number } | null {
    if (this.horn && t >= this.horn.at) return { x: this.puck.x, z: this.puck.z }
    return deadWindowAt(this.deadTimes, t)
  }
  /**
   * W3 S7: the play is dead now and stays dead at least `ahead` more game
   * seconds (a whistle until the drop, or the goal sequence) - when the
   * director may cut away, and must be back before the drop.
   */
  private stoppageFor(ahead = 0): boolean {
    if (this.goalSeq && goalPhaseAt(this.goalSeq.t) !== 'done') return true
    const d = deadWindowAt(this.camDead, this.clockPos)
    return d !== null && d.to - this.clockPos > ahead
  }
  /** The stream's goals are followed by the engine's own skate along the bench (agent engine; set with the timeline). */
  engineLap = true
  /** The goal sequence runs on the GAME clock: t = clock − at (W2 one clock; VT6). */
  private goalSeq: { t: number; at: number; scorer: string; side: 'home' | 'away'; phase: GoalPhase; tap?: boolean; tapCut?: boolean; tapDir?: number
    /** The scorer and the men who came in to him: the wide shot after the close-up keeps them in the picture. */
    group?: string[] } | null = null

  // ── Play-focus smoother ────────────────────────────────────────────────────
  // Two-layer approach: raw puck → play-focus EMA (long tau, deadzone) → camera spring.
  private playFocusX = 0
  private playFocusZ = 0

  // ── Camera spring ──────────────────────────────────────────────────────────
  private camX: Spring1D = { pos: 0, vel: 0 }
  private camY: Spring1D = { pos: 40, vel: 0 }
  private camZ: Spring1D = { pos: -75, vel: 0 }
  private lookX: Spring1D = { pos: 0, vel: 0 }
  private lookY: Spring1D = { pos: 0, vel: 0 }
  private lookZ: Spring1D = { pos: 0, vel: 0 }
  private fov: Spring1D = { pos: 30, vel: 0 }
  private camPreset: CameraPreset = 'broadcast'
  private endzoneActiveSide: 1 | -1 = -1
  /** Follow cam: the smoothed, rate-limited heading of play (never body facing). */
  private followHead: FollowHeading = { yaw: Math.PI / 2, reversedFor: 0 }
  private puckVelSmX = 0
  private puckVelSmZ = 0
  private prevPuckX: number | null = null
  /** Broadcast: a small, slow lead in the direction of play (ft). */
  private leadX = 0
  private prevPuckZ = 0
  /** Last rendered look yaw (null after a cut) — for the angular-speed cap. */
  private lastCamYaw: number | null = null
  // ── W3 S7 camera (src/render3d/camera) ─────────────────────────────────────
  /** The broadcast camera: behaviours with speed and acceleration limits. */
  private readonly bcam = new BroadcastCamera()
  /** The broadcast camera drew this frame (not a director's shot or the goal sequence). */
  private bcamActive = false
  /** The instant replay's angles (null outside a replay). */
  private replayCam: ReplayCamera | null = null
  /** Director cuts asked for in live play, waiting for the next stoppage. */
  private cutQueue: Array<{ req: CameraCutRequest; expires: number }> = []
  /** The camera hard-cut on this frame (probe: VT9 "no cut in live play"). */
  private camCutFrame = false
  /** Where the camera looked this frame (probe). */
  private camLook = { x: 0, y: 0, z: 0 }

  // ── Wall clock for animation ───────────────────────────────────────────────
  private lastFrameTime = 0
  private wallTime = 0
  private cpuMsAvg = 0

  // ── Carrier tracking for follow camera ────────────────────────────────────
  private carrierWx = 0
  private carrierWz = 0
  private lastCarrier: PlayerId | null = null
  /** Grip inputs this frame: the agent engine's job per player, the side with the puck, the man mid wind-up. */
  private readonly jobById = new Map<string, string>()
  private possession: 'home' | 'away' | null = null
  private windupNow: string | null = null

  private constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.5, 1400)
    this.camera.position.set(0, 44, -108)
    this.camera.lookAt(0, 0, 0)
  }

  private assets: AthleteAssets | null = null
  /** Owner-supplied athletes (+ their kit painter / materials) when in use. */
  private owner: OwnerAssets | null = null
  private ownerPainter: OwnerKitPainter | null = null
  /** The men drawn as the new skater (newSkater.ts). */
  private readonly freshRigs = new WeakSet<AthleteRig>()
  private ownerTex: { skater: OwnerRoleTex; goalie: OwnerRoleTex | null } | null = null
  private ownerAtlas: HTMLCanvasElement | null = null
  private ownerAtlasTex: THREE.CanvasTexture | null = null
  private ownerAtlasDirty = false
  private atlasUp: AtlasUploader | null = null
  private ownerAtlasUp: AtlasUploader | null = null
  private ownerGearMats: THREE.MeshStandardMaterial[] = []
  /** Legs driven by the sim's acceleration instead of a speed cut-off (skateEffort.ts; off: today's fixed glide under 12 ft/s). */
  effortLegs = false
  /**
   * How a skater carries himself off the puck (skaterHabits.ts): tall on a glide and low when he works, the stick loose
   * and the head up, strides that make the speed. Brings effortLegs' strides with it. Off = the one crouch (?habits=0).
   */
  skaterHabits = true
  /** One authored movement owns a skater's hips, legs, back and head (motion/core.ts). Off = the old layers (harness ?core=0). */
  skatingCore = true
  /** One owner for trunk and legs, after every other layer (motion/bodyWord.ts); harness ?body=1. Off until it beats the old way. */
  oneSolve = false
  readonly core = new SkatingCore()
  /** How much of each man the core has (eased, 0..1). */
  private readonly coreOwn = new WeakMap<PlayerPose, number>()
  private readonly coreNow = new WeakMap<PlayerPose, number>()
  /** Loose sweaters (jerseyCloth.ts), on every owner skater (Max, 2026-12-23). Empty = held stiff (?cloth=0). */
  private readonly cloth: Array<JerseyCloth | Swing> = []
  /** Hang loose cloth on every owner skater who has none yet. Returns how many wear it. */
  loosenSweaters(): number {
    for (const p of [...this.allPoses(), ...this.officials()]) {
      if (this.cloth.some((c) => c.rig === p.rig)) continue
      const c = JerseyCloth.fit(p.rig) ?? Swing.fit(p.rig)
      if (c) this.cloth.push(c)
    }
    return this.cloth.length
  }
  /** Hold every sweater stiff (before/after pictures). */
  stiffenSweaters(): void {
    for (const c of this.cloth) c.still()
    this.cloth.length = 0
  }
  /** The side that last had the puck (a pass in the air is still theirs). */
  private puckSide: 'home' | 'away' | null = null
  private readonly habits = new WeakMap<PlayerPose, { id: string; s: HabitState; w: Spring; load: Spring; lead: Spring; coasting: boolean; leadTo: number }>()
  /** The puck and who has it a moment ahead (skaterHabits.ts HABITS.aheadS), read once a frame off the timeline. */
  private readonly soon = { t: NaN, carrier: null as string | null, x: 0, z: 0 }
  private readonly efforts = new WeakMap<PlayerPose, SkateEffort>()
  private locoMode: LocoMode = 'code'
  private mocap = false
  private choreo: Choreographer | null = null
  private choreoClock = 0
  /** Physics-blended hit reactions (Rapier, visual only; null until the WASM is up or if it failed). */
  private hitPhys: HitPhysics | null = null
  private readonly shadowDepth = new ShadowDepth()
  /** Body dynamics on or off (the harness compares the two). */
  bodyDynamics = true
  private readonly bodyDyn = new WeakMap<PlayerPose, BodyDyn>()

  static async create(parent: HTMLElement, colors?: RinkColors, opts: Render3dOptions = {}): Promise<Rink3dRenderer> {
    const o = { ...RENDER3D_DEFAULTS, ...opts }
    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.12
    renderer.info.autoReset = false // composer renders several passes; reset per frame
    renderer.outputColorSpace = THREE.SRGBColorSpace

    const w = parent.clientWidth || 900
    const h = parent.clientHeight || Math.round(w / 2.35)
    renderer.setSize(w, h)
    parent.appendChild(renderer.domElement)

    const inst = new Rink3dRenderer(renderer)
    inst.classic = opts.classic ?? null
    OLD_STICKS.look = opts.classic?.gear ? woodenStick : null
    // each big step gives the page a turn, and says how far it is (opening.ts)
    const step = async (name: OpeningStep, part: number): Promise<void> => {
      opts.onOpening?.(openingShare(name, part), name)
      await breathe()
      if (!opts.cancelled?.()) return
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
      inst.labelCanvas?.remove()
      throw new OpeningCancelled()
    }
    // name labels: a 2D canvas over the GL canvas (never in the 3D scene)
    const lc = document.createElement('canvas')
    lc.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none'
    if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative'
    parent.appendChild(lc)
    inst.labelCanvas = lc
    if (colors) inst.setKits(colors)
    await step('models', 0)
    if (o.athletes === 'owner' || o.athletes === 'auto') await inst.loadOwner()
    await step('models', 0.6)
    // (a made uniform's painted sheets, unpacked before the sweaters are painted)
    if (colors) await readyPictures([colors.homeKit?.kit, colors.awayKit?.kit])
    inst.assets = o.athletes !== 'procedural' ? await loadAthleteAssets() : null
    // hit physics needs the authored clips' hit reactions to blend over
    // (dev A/B: the viewer-truth runner can switch it off to measure the clip-only baseline)
    if (inst.assets && !(viewerProbeEnabled() && safeLocal('hockey.dev.hitPhysics') === 'off')) inst.hitPhys = await HitPhysics.create()
    inst.locoMode = inst.owner && !opts.locomotion ? 'clip' : o.locomotion
    inst.mocap = o.mocap
    const spec = artStyleSpec(o.artStyle)
    if (spec) {
      inst.art = new ArtStyleRuntime(spec, new THREE.Vector3(20, 160, -72))
      renderer.toneMapping = spec.toneMapping
      renderer.toneMappingExposure = spec.exposure
      if (inst.ownerPainter) {
        inst.ownerPainter.flatten = spec.kitFlatten
        inst.ownerPainter.numberScale = spec.numberScale
      }
    }

    // the arena art (impostor crowd, seats, CC0 textures, banners) whenever it is installed, in every
    // style (owner, 2026-12: the crowd must be people, not shapes; it was Clean Broadcast only)
    inst.arenaArt = await loadArenaArt()
    await step('building', 0)

    inst.camera.aspect = w / h
    inst.camera.updateProjectionMatrix()

    await inst.buildScene((part) => step('building', part))
    await step('building', 0.7)
    inst.applyArtStyle()
    inst.motionBlur = o.motionBlur
    inst.fightBlood = o.fightBlood
    inst.buildPost(w, h)
    if (BENCH_RIDE.on) inst.addRideLens()
    await step('building', 0.8)
    // Compile every program now, so the first line change / goal never hitches
    // on a shader compile mid-game. compile() skips INVISIBLE objects (bench
    // rigs start hidden) and never builds the shadow-depth / reflection-pass
    // variants, so: show every rig and render one real frame of every pass.
    inst.loosenSweaters()
    await step('building', 1)
    inst.qualityAuto = o.quality === 'auto'
    inst.setQuality(QUALITY_MODE_STEP[o.quality])
    await inst.prewarm((name, part) => step(name, part))
    inst.programsBuilt = true
    inst.setSteadyPace(o.steadyPace)
    renderer.setAnimationLoop((time) => inst.onScreen(time))
    return inst
  }

  /** What the building is dressed in: the clubs' colours, and the second colour of their sweaters. */
  private arenaColours(): CrowdColours {
    const { home, away, homeClub, awayClub } = this.colors, second = (kit: Kit, own?: readonly number[]): number | undefined => accentOf(kit) ?? own?.find((c) => c !== kit.jersey && isLoud(c))
    return { home, away, homeAccent: second(this.homeKit, homeClub), awayAccent: second(this.awayKit, awayClub), homeClub, awayClub }
  }

  private setKits(colors: RinkColors): void {
    this.colors = colors
    this.arena?.setNames(colors.homeName, colors.awayName)
    // a club identity's sweater when the host passes one, else a kit derived from the colour
    const had = [this.homeKit, this.awayKit]
    this.homeKit = colors.homeKit ? kitFromArt(colors.homeKit) : kitFor(colors.home, 'home', colors.homeClub)
    this.awayKit = colors.awayKit ? kitFromArt(colors.awayKit) : kitFor(colors.away, 'away', colors.awayClub)
    if (this.classic?.gear) { this.homeKit = oldKit(this.homeKit, this.classic.era); this.awayKit = oldKit(this.awayKit, this.classic.era) }
    // (the same club again keeps its logo; another club must not wear it)
    ;[this.homeKit, this.awayKit].forEach((k, i) => { const { logo, ...was } = had[i]!; if (logo && JSON.stringify(was) === JSON.stringify(k)) k.logo = logo })
    this.updateOwnerAccents()
  }

  /** Render one full frame (reflection, shadows, post) with every rig shown — builds every program up front. */
  private async prewarm(turn: (step: OpeningStep, part: number) => Promise<void>): Promise<void> {
    const rigs = [...this.allPoses().map((p) => p.rig), ...this.benchFigs().map((f) => f.rig)].map((r) => [r, r.visible] as const)
    for (const [r] of rigs) r.visible = true
    // no frustum culling for the warm-up: an object the camera (or the mirrored
    // reflection camera) doesn't see now would compile its variant mid-game —
    // e.g. the goal net's clipped reflection variant cost a 110–130 ms frame
    const culled: THREE.Object3D[] = []
    this.scene.traverse((o) => {
      if (o.frustumCulled) {
        o.frustumCulled = false
        culled.push(o)
      }
    })
    this.shadowDepth.assign(this.scene)
    this.scene.updateMatrixWorld()
    // Ask for every program for the target it is drawn into (a program for the screen itself is another one, never used here), and
    // wait for the driver without holding the page.
    this.renderer.setRenderTarget(this.composer.readBuffer)
    this.renderer.compile(this.scene, this.camera)
    await turn('programs', 0)
    // (and the picture's own passes; the last of them is drawn to the screen)
    const post = new THREE.Scene(), quad = new THREE.PlaneGeometry(2, 2), live = this.composer.passes.filter((p) => p.enabled)
    for (const p of live.slice(1, -1)) for (const m of materialsOf(p)) post.add(new THREE.Mesh(quad, m))
    this.renderer.setRenderTarget(this.composer.readBuffer)
    this.renderer.compile(post, this.camera)
    const blur = this.blurPass?.enabled ? this.blurPass : null, streaks = blur?.firstDraw()
    if (streaks) { this.renderer.setRenderTarget(streaks.into); this.renderer.compile(streaks.men, this.camera) }
    this.renderer.setRenderTarget(null)
    const top = new THREE.Scene()
    for (const m of live.length > 1 ? materialsOf(live[live.length - 1]!) : []) top.add(new THREE.Mesh(quad, m))
    this.renderer.compile(top, this.camera)
    quad.dispose()
    await programsReady(() => (this.renderer.info.programs ?? []) as unknown as Array<{ isReady(): boolean }>, (part) => turn('programs', part))
    await turn('programs', 1)
    // Then the first draw of each kind of thing, alone (warmDraw.ts), and the picture's own passes one by one.
    const gl = this.renderer.getContext() as WebGL2RenderingContext
    const idle = async (part: number): Promise<void> => { await driverIdle(gl); await turn('players', part) }
    const tex = texturesOf(this.renderer, this.scene)
    for (const [i, t] of tex.entries()) { this.renderer.initTexture(t); await idle((0.2 * (i + 1)) / tex.length) }
    await drawByKind(this.scene, () => {
      this.renderer.setRenderTarget(this.composer.readBuffer)
      this.renderer.render(this.scene, this.camera)
      this.renderer.setRenderTarget(null)
    }, (part) => idle(0.2 + part * 0.4), programOf(this.renderer))
    if (streaks) {
      blur!.firstDraw() // (their bones are on the card now)
      await drawByKind(streaks.men, () => {
        this.renderer.setRenderTarget(streaks.into)
        this.renderer.render(streaks.men, this.camera)
        this.renderer.setRenderTarget(null)
      }, (part) => idle(0.6 + part * 0.1), programOf(this.renderer))
    }
    this.renderReflection()
    await idle(0.75)
    const passes = this.composer.passes, on = passes.map((p) => p.enabled), last = on.lastIndexOf(true)
    for (let i = 0; i <= last; i++) {
      if (!on[i]) continue
      passes.forEach((p, k) => { p.enabled = k === i })
      this.composer.renderToScreen = i === last
      try { this.composer.render(0) } finally { passes.forEach((p, k) => { p.enabled = on[k]! }); this.composer.renderToScreen = true }
      await idle(0.75 + 0.2 * ((i + 1) / (last + 1)))
    }
    this.composer.render(0)
    this.renderer.info.reset()
    await idle(1)
    for (const o of culled) o.frustumCulled = true
    for (const [r, v] of rigs) r.visible = v
    const man = this.homePoses[0]?.rig
    if (man) this.hitPhys?.warm(man)
  }

  /** Owner athletes: meshes, textures, kit painter. Leaves `owner` null on any failure. */
  private async loadOwner(): Promise<void> {
    const own = await loadOwnerAssets()
    if (!own) return
    try {
      const role = async (t: OwnerTextures): Promise<OwnerRoleTex> => {
        const [clothesN, gearD, gearN] = await Promise.all([loadClothesNormal(t.clothesN), loadTexture(t.gearD, true), loadTexture(t.gearN, false)])
        return { clothesN, gearD, gearN }
      }
      const [painter, sk, gk] = await Promise.all([
        OwnerKitPainter.load(own.tex, own.layout),
        role(own.tex.skater),
        own.tex.goalie ? role(own.tex.goalie) : Promise.resolve(null),
      ])
      if (own.fresh) painter.addNew(newLayout(own.layout.skater))
      this.ownerPainter = painter
      this.ownerTex = { skater: sk, goalie: gk }
      this.owner = this.classic?.gear ? oldMen(own, this.classic.era) : own
    } catch (e) {
      console.warn('[render3d] owner athlete textures failed, using the Blender athletes', e)
      this.owner = null
    }
  }

  /** The sweaters' folds, as deep as the look asks (artStyle.ts folds). */
  private hangCloth(clothes: Record<'skater' | 'goalie', THREE.MeshStandardMaterial>): void {
    for (const m of [clothes.skater, clothes.goalie]) (m.userData.uKitFolds as { value: number }).value = this.art?.spec.folds ?? 0
  }

  // One uniform set per wearer, sharing textures and a single program.
  private wearerGear(team: 'home' | 'away', goalie: boolean, fresh?: NewSkaterTex | null, whole?: WholeTex): THREE.MeshStandardMaterial {
    const textures = this.ownerTex!
    const t = goalie && textures.goalie ? textures.goalie : textures.skater
    const kit = team === 'home' ? this.homeKit : this.awayKit
    const m = whole ? wholeGear(whole, gloveColour(kit), helmetFor(kit), kit.gloves, this.owner!.fresh!.template.follow!.names, this.arenaMirror.level, headStart(goalie ? this.owner!.fresh!.goalie : this.owner!.fresh!.template)) : fresh ? newGearMaterial(fresh, gloveColour(kit), helmetFor(kit), kit.gloves) : gearMaterial(t.gearD, t.gearN, gearAccent(kit, goalie), t === textures.goalie, helmetFor(kit), maskColours(kit), goalieGear(kit))
    const skull = bareSkull(this.owner?.fresh?.template)
    if (whole && skull) growHair(m, skull)
    if (goalie && !whole && !fresh && this.classic?.gear) woodenGoalieStick(m)
    m.userData.team = team
    m.userData.goalie = goalie
    m.userData.fresh = !!fresh || !!whole
    this.ownerGearMats.push(m)
    return m
  }

  /** The gear accent (yellow in the owner's art) → each team's colour. */
  private updateOwnerAccents(): void {
    for (const m of this.ownerGearMats) {
      if (m.userData.official) continue
      const kit = m.userData.team === 'home' ? this.homeKit : this.awayKit
      const mask = maskColours(kit)
      ;(m.userData.uAccent as { value: THREE.Color }).value.setHex(m.userData.fresh ? gloveColour(kit) : gearAccent(kit, m.userData.goalie === true))
      ;(m.userData.uGlove as { value: THREE.Color } | undefined)?.value.setHex(kit.gloves)
      ;(m.userData.uMask as { value: THREE.Color }).value.setHex(mask.base)
      ;(m.userData.uMaskLine as { value: THREE.Color }).value.setHex(mask.line)
      ;(m.userData.uHelmet as { value: THREE.Color }).value.setHex(helmetFor(kit))
      if (m.userData.goalie === true && m.userData.goalieSet) paintGoalie(m.userData.goalieSet as GoalieUniforms, goalieGear(kit))
    }
  }

  // ── Scene construction ────────────────────────────────────────────────────

  private async buildScene(turn: (part: number) => Promise<void>): Promise<void> {
    this.scene.background = new THREE.Color(0x05070a)
    this.scene.fog = new THREE.Fog(0x263952, 117, 348)

    const environment = Arena.buildEnvironment(this.renderer)
    await turn(0.12)
    this.arena = new Arena(this.renderer, this.arenaColours(), this.arenaArt, environment, this.classic?.gear ? this.classic.era : null)
    this.scene.add(this.arena.group)
    // the arena never moves: bake its matrices once
    this.arena.group.updateMatrixWorld(true)
    this.arena.group.traverse((o) => {
      o.matrixAutoUpdate = false
      o.matrixWorldAutoUpdate = false
    })
    this.scene.matrixWorldAutoUpdate = false
    this.scene.environment = this.arena.environment
    this.scene.environmentIntensity = 1.15

    await turn(0.25)
    this.buildLighting()
    this.buildPuck()
    await this.buildAthletes((part) => turn(0.25 + 0.45 * part))
    // Identity containers must not force a world transform on every frozen bench
    // bone. Dynamic roots still update their own matrices on the scene pass.
    this.scene.matrixAutoUpdate = false
    this.batch.group.matrixAutoUpdate = false
    this.batch.group.traverse((o) => o.layers.enable(REFLECT_LAYER))
    for (const f of this.benchFigs()) f.rig.root.traverse((o) => o.layers.disable(REFLECT_LAYER))
    this.puckMesh.layers.enable(REFLECT_LAYER)
    // lights must be on the reflection layer or the mirrored pass is unlit
    this.scene.traverse((o) => {
      if (o instanceof THREE.Light) o.layers.enable(REFLECT_LAYER)
    })
    this.reflectCam.layers.set(REFLECT_LAYER)
  }

  /**
   * Planar ice reflection: mirror the game camera through the ice plane and
   * draw only REFLECT_LAYER into a half-res target the ice shader samples.
   */
  /** Lights the mirror in the ice does without, and what they give the picture. */
  private readonly mirrorDark: Array<[THREE.Light, number]> = []
  private renderReflection(): void {
    // Ice reflections are off by the owner's call (2026-12-14); skip the mirror pass when unused.
    if (this.arena.reflectUniforms.uReflectStrength.value <= 0) return
    const cam = this.camera
    const rc = this.reflectCam
    rc.fov = cam.fov
    rc.aspect = cam.aspect
    rc.near = cam.near
    rc.far = cam.far
    rc.updateProjectionMatrix()
    const p = cam.position
    const dir = cam.getWorldDirection(new THREE.Vector3())
    rc.position.set(p.x, -p.y, p.z)
    rc.up.set(0, -1, 0)
    rc.lookAt(p.x + dir.x * 100, -(p.y + dir.y * 100), p.z + dir.z * 100)
    rc.updateMatrixWorld()
    this.arena.reflectUniforms.uReflectMatrix.value
      .copy(Rink3dRenderer.BIAS)
      .multiply(rc.projectionMatrix)
      .multiply(rc.matrixWorldInverse)

    const bg = this.scene.background
    this.scene.background = null
    const prevTarget = this.renderer.getRenderTarget()
    const prevClear = this.renderer.getClearAlpha()
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.setRenderTarget(this.reflectRT)
    this.renderer.clear()
    // reuse last frame's shadow maps — don't pay for a second shadow pass (the very first time there are none yet, nor after a
    // step down the quality ladder: a light without its map makes every lit draw of the pass fail)
    const mapless = (l: THREE.DirectionalLight | THREE.SpotLight): boolean => l.castShadow && !l.shadow.map
    this.renderer.shadowMap.autoUpdate = mapless(this.keyLight) || this.bankLights.some(mapless)
    for (const d of this.mirrorDark) { d[1] = d[0].intensity; d[0].intensity = 0 }
    this.renderer.render(this.scene, rc)
    for (const d of this.mirrorDark) d[0].intensity = d[1]
    this.renderer.shadowMap.autoUpdate = true
    this.renderer.setRenderTarget(prevTarget)
    this.renderer.setClearColor(0x000000, prevClear)
    this.scene.background = bg
  }

  private buildLighting(): void {
    // Arena lighting reads as a big overhead rig: a strong near-vertical key
    // (short, soft shadows under the players), a cool sky fill, and two low
    // rim lights from the ends so the athletes separate from the white ice.
    const hemi = new THREE.HemisphereLight(0xe8f0ff, 0xa1b3ca, 0.88)
    this.scene.add(hemi)
    this.hemiLight = hemi

    const key = new THREE.DirectionalLight(0xfffbf6, 1.52)
    // Tilted toward the broadcast side just enough (|z/y| > 0.4) that its mirror
    // glint on the glossy ice lands off the sheet for the overhead AND the
    // broadcast camera, while shadows stay short and soft under the players.
    key.position.set(20, 160, -72)
    key.target.position.set(0, 0, 0)
    key.castShadow = true
    key.shadow.mapSize.setScalar(2048)
    key.shadow.camera.left = -112
    key.shadow.camera.right = 112
    key.shadow.camera.top = 60
    key.shadow.camera.bottom = -60
    key.shadow.camera.near = 60
    key.shadow.camera.far = 260
    key.shadow.bias = -0.0004
    key.shadow.normalBias = 0.03
    key.shadow.radius = 4.5
    this.scene.add(key, key.target)
    this.keyLight = key

    // Goal lights: red wash behind each net, dark until a goal.
    for (const side of ['left', 'right'] as const) {
      const light = new THREE.PointLight(0xff2222, 0, 60, 1.6)
      light.position.set(side === 'left' ? -NET_X - 6 : NET_X + 6, 12, 0)
      this.scene.add(light)
      this.goalLights.push({ light, lamp: this.arena.goalLamps[side === 'left' ? 0 : 1], timer: 0, side })
    }

    for (const x of [-1, 1]) {
      const rim = new THREE.DirectionalLight(0xbadfff, 0.84)
      // High enough that their mirror glint on the glossy ice never faces a
      // game camera (a low rim light made a blinding ice glare).
      rim.position.set(x * 110, 95, x * 20)
      this.scene.add(rim)
      this.rimLights.push(rim)
    }
  }

  /** The bench ride wants a soft background in every look, also those whose own cameras have no lens blur. */
  private addRideLens(): void {
    if (this.lensPass) return
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height, THREE.FloatType)
    this.composer.insertPass(this.lensPass = new LensBlurPass(this.camera, 0), 1)
  }

  private buildPost(w: number, h: number): void {
    const pr = this.renderer.getPixelRatio()
    this.reflectRT = new THREE.WebGLRenderTarget(Math.round(w * 0.5), Math.round(h * 0.5), { type: THREE.HalfFloatType })
    this.arena.reflectUniforms.tReflect.value = this.reflectRT.texture
    const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: 4 })
    const aperture = this.art?.spec.aperture ?? 0
    const contact = this.art?.spec.contactShade
    if (aperture > 0 || contact) rt.depthTexture = new THREE.DepthTexture(w * pr, h * pr, THREE.FloatType)
    this.composer = new EffectComposer(this.renderer, rt)
    this.composer.setPixelRatio(pr)
    this.composer.setSize(w, h)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    // (first: they read the depth the scene was just drawn with)
    if (contact) this.composer.addPass(this.contactPass = new ContactShadePass(this.camera, contact))
    if (aperture > 0) {
      this.composer.addPass(this.lensPass = new LensBlurPass(this.camera, aperture))
      this.lensPass.depthOf = () => (this.contactPass?.enabled ? this.contactPass.depth : null)
    }
    this.blurPass = new MotionBlurPass(this.camera, () => [...this.allPoses(), ...this.officials()].filter((p) => p.rig.visible && p.mode !== 'idle').map((p): THREE.Object3D => p.rig.root).concat(this.puckMesh))
    this.motionBlur = this.blurK
    this.composer.addPass(this.blurPass)
    // Subtle: only the rig fixtures, video board, goal lamps and hot ice
    // specular cross the threshold — broadcast glow, not a music video.
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), this.art?.spec.bloom ?? 0.3, 0.5, 1.35)
    this.bloom.enabled = this.bloom.strength > 0
    this.composer.addPass(this.bloom)
    // Bloom is low frequency. Keep the main image and its 4x MSAA at
    // full resolution, but start the blur pyramid at quarter resolution.
    this.bloom.setSize(w * pr * 0.5, h * pr * 0.5)
    this.composer.addPass(new OutputPass())
    if (this.art) this.composer.addPass(this.art.gradePass())
    // (last of all: an old camera sees the finished picture)
    if (this.classic) this.composer.addPass(this.footage = new FootagePass(this.classic.era, this.classic.strength, w, h))
  }

  private readonly manLight = new ManLighting()

  /**
   * Art-direction look test (artStyle.ts): restyle lights, ice and every
   * athlete material in memory, and give each rig an outline hull. 'current'
   * returns at once — the default look is untouched.
   */
  private applyArtStyle(): void {
    const art = this.art
    if (!art) return
    const s = art.spec
    this.hemiLight.color.setHex(s.hemi.sky)
    this.hemiLight.groundColor.setHex(s.hemi.ground)
    this.hemiLight.intensity = s.hemi.intensity
    this.keyLight.intensity = s.key
    this.keyLight.shadow.radius = s.keyShadowRadius
    for (const r of this.rimLights) r.intensity = s.rims
    this.scene.environmentIntensity = s.envIntensity
    this.arena.reflectUniforms.uReflectStrength.value = s.iceReflect
    this.arena.setCleanIce(s.cleanIce)
    this.arena.setIceWear(s.iceWear ? QUALITY_LADDER[this.quality]!.iceMarks : 0)
    this.arena.reflectUniforms.uLamps.value = s.iceLamps ?? 0
    if (s.posts) this.arena.setPosts(s.posts.color, s.posts.thick)
    if (s.icePanels !== undefined) this.arena.reflectUniforms.uPanels.value = s.icePanels
    if (s.iceSurface) this.arena.setIceSurface(s.iceSurface)
    if (s.iceGloss !== undefined) this.arena.setIceGloss(s.iceGloss)
    if (s.crowd) this.arena.setCrowdLight(s.crowd.bright, s.crowd.tint, s.crowd.rinkside, s.crowd.overhead, s.crowd.building)
    if (s.boards) this.arena.setBoardLook(s.boards.glow, s.boards.haze)
    if (s.fog !== undefined && this.scene.fog) this.scene.fog.color.setHex(s.fog)
    if (s.background !== undefined) this.scene.background = new THREE.Color(s.background)
    if (s.contact !== undefined) (this.blobs.material as THREE.MeshBasicMaterial).color.setScalar(1 / s.contact)
    if (s.banks) this.buildBanks(s.banks)
    // The mirror pass must count the same lights as the picture, or three.js looks every material's program up again twice a
    // frame (2-3 ms). It never had the banks' light, so they are there but dark (renderReflection).
    this.scene.traverse((o) => { if (o instanceof THREE.Light && !o.layers.isEnabled(REFLECT_LAYER)) { o.layers.enable(REFLECT_LAYER); this.mirrorDark.push([o, 0]) } })
    this.manLight.set(s.manLight)
    this.footShade.set(s.footShade)
    if (s.manLight) for (const rig of this.batch.rigs) for (const m of [rig.mesh.material].flat()) if (m instanceof THREE.MeshStandardMaterial) this.manLight.patch(m)
    if (s.restyle === false) return
    const gear = new Set<THREE.Material>(this.ownerGearMats)
    const seen = new Set<THREE.Material>()
    for (const rig of this.batch.rigs) {
      const mats = Array.isArray(rig.mesh.material) ? rig.mesh.material : [rig.mesh.material]
      for (const m of mats) {
        if (seen.has(m)) continue
        seen.add(m)
        if (m instanceof THREE.MeshStandardMaterial) art.stylize(m, gear.has(m))
      }
    }
    const hullMat = art.outlineMaterial()
    if (hullMat) for (const rig of this.batch.rigs) art.addHull(rig.mesh, hullMat)
  }

  /**
   * Four light banks up in the rig, each casting its own soft shadow across the whole sheet: a man stands in four
   * faint overlapping shadows that reach away from each bank, the way a real building lights him, and the sheet
   * falls off to the dark past the boards. They replace the overhead key's single shadow.
   */
  private buildBanks(b: BankSpec): void {
    this.keyLight.castShadow = false
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const l = new THREE.SpotLight(sz > 0 ? b.color : b.fillColor, sz > 0 ? b.intensity : b.fill, 0, b.angle, b.penumbra, 0)
      l.position.set(sx * b.x, b.y, sz * b.z)
      l.target.position.set(sx * b.aimX, 0, sz * b.aimZ)
      // (only the two that make the shadows you see: the fill's are lost in the key's light and cost a pass each)
      l.castShadow = sz > 0
      l.shadow.mapSize.setScalar(b.mapSize)
      l.shadow.radius = b.shadowRadius
      l.shadow.bias = -0.0005
      l.shadow.normalBias = 0.03
      const reach = Math.hypot(b.x, b.y, b.z)
      l.shadow.camera.near = Math.max(20, reach - 190)
      l.shadow.camera.far = reach + 190
      this.scene.add(l, l.target)
      if (l.castShadow) {
        const dist = l.position.distanceTo(l.target.position)
        this.bankLights.push(l)
        this.softIce = softShadowParams(2 * dist * Math.tan(b.angle), l.shadow.camera.near, l.shadow.camera.far, dist)
      }
    }
    this.setSoftShadows(true)
  }
  /** The banks that cast the shadows, and what the ice needs to soften them. */
  private readonly bankLights: THREE.SpotLight[] = []

  /**
   * How far the lights in the building are up: 1 = as in play, 0 = dark, any part on its own (houseLights.ts HouseState). For
   * the show before a game; call it as often as every picture. `rig` turns down every lamp on the ice and the men with its
   * housing in the roof, the light that fills between them, what the ice throws back up at the men, and the boards. No program is built again for it. Setting all to 1 gives the picture of play back exactly.
   */
  setHouse(h: Partial<HouseState>): void {
    const now = Object.assign(this.house, h)
    this.arena.setHouse(now)
    if (!this.rigAsBuilt) {
      const rig: Array<readonly [THREE.Light, number]> = []
      this.scene.traverse((o) => { if (o instanceof THREE.SpotLight || o instanceof THREE.DirectionalLight || o instanceof THREE.HemisphereLight) rig.push([o, o.intensity]) })
      this.rigAsBuilt = rig
    }
    this.envAsBuilt ??= this.scene.environmentIntensity
    this.lampsAsBuilt ??= this.arena.reflectUniforms.uLamps.value
    for (const [l, as] of this.rigAsBuilt) l.intensity = as * now.rig
    this.scene.environmentIntensity = this.envAsBuilt * now.rig
    this.manLight.set(undefined, now.rig)
    this.arenaMirror.level.value = now.rig
    this.arena.reflectUniforms.uLamps.value = this.lampsAsBuilt * now.rig
  }
  private readonly house: HouseState = { stands: 1, signs: 1, rig: 1 }
  private rigAsBuilt: ReadonlyArray<readonly [THREE.Light, number]> | null = null
  private envAsBuilt: number | null = null
  private lampsAsBuilt: number | null = null
  private softIce: [number, number, number, number] | null = null
  setSoftShadows(on: boolean): void {
    this.arena.softShadow.value.fromArray(on && this.softIce ? this.softIce : [0, 0, 0, 1])
  }

  private buildPuck(): void {
    const puckGeo = new THREE.CylinderGeometry(PUCK_R, PUCK_R, PUCK_H, 20)
    const puckMat = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.55, metalness: 0.1 })
    this.puckMesh = new THREE.Mesh(puckGeo, puckMat)
    this.puckMesh.castShadow = true
    this.scene.add(this.puckMesh)

    // Readability at broadcast distance (F-17): the real puck is ~3 px there.
    // A subtle gold halo on the ice around the puck, kept at a minimum SCREEN
    // size (updateMarkers), plus a clearer ring under the carrier's skates.
    const flat = (inner: number): THREE.RingGeometry => {
      const g = new THREE.RingGeometry(inner, 1, 48)
      g.rotateX(-Math.PI / 2)
      return g
    }
    const markMat = (opacity: number): THREE.MeshBasicMaterial =>
      new THREE.MeshBasicMaterial({
        color: 0xffd24a, transparent: true, opacity, depthWrite: false, toneMapped: false,
        polygonOffset: true, polygonOffsetFactor: -3,
      })
    this.puckGlowRing = new THREE.Mesh(flat(0.58), markMat(0.75))
    this.puckGlowRing.renderOrder = 1.6 // (under the near boards where they open, arena.ts: drawn after them it was cut off at their foot)
    this.scene.add(this.puckGlowRing)
    this.carrierRing = new THREE.Mesh(flat(0.8), markMat(0.85))
    ;(this.carrierRing.material as THREE.MeshBasicMaterial).color.setHex(0xffbf1f)
    this.carrierRing.renderOrder = 1.6
    this.carrierRing.visible = false
    this.scene.add(this.carrierRing)
    // (how much of them shows is up to the camera that draws, whichever it is: a harness's own never saw the old fade)
    const at = new THREE.Vector3()
    const eye = new THREE.Vector3()
    for (const m of [this.puckGlowRing, this.carrierRing]) m.onBeforeRender = (_r, _s, cam) => {
      const lens = cam as THREE.PerspectiveCamera
      const share = manShare(at.setFromMatrixPosition(m.matrixWorld).distanceTo(eye.setFromMatrixPosition(lens.matrixWorld)), lens.fov ?? 30)
      ;(m.material as THREE.MeshBasicMaterial).opacity = (m === this.carrierRing ? 0.85 : this.carrierMarkPose ? 0.45 : 0.75) * markFade(share, this.marksOff)
    }
  }
  /** No yellow rings in this shot, however far off: a replay, a face, a shot that follows one man. */
  private marksOff = false

  /**
   * Name labels in SCREEN space: a constant, readable pixel size at every
   * camera (they were 4.4 ft world sprites with no depth test — huge up close,
   * ~7 px at broadcast distance, overlapping in 77% of frames). The carrier
   * always, plus the few players nearest the puck; de-conflicted (a label
   * that can't find a free spot is dropped, never stacked).
   */
  private drawLabels(): void {
    const c = this.labelCanvas
    const W = c.clientWidth
    const H = c.clientHeight
    if (W === 0 || H === 0) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
      c.width = Math.round(W * dpr)
      c.height = Math.round(H * dpr)
    }
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)
    this.labelRects = []
    // TV shows no name plates on a replay or a cut-in (the overlays carry names)
    if (!this.timeline || this.pre || this.replayCam || this.shot || (this.dirShot && !(this.dirShot.live && this.dirShot.view.cam !== 'helmet')) || (this.goalSeq && this.goalSeq.phase !== 'hold')) return

    const carrier = this.carrierMarkPose
    const cands: Array<{ p: PlayerPose; pri: number }> = []
    for (const p of this.allPoses()) {
      if (!p.labelOn || !p.labelText || !p.rig.visible) continue
      // only men on the ice: a man at the bench or hopping the boards has no plate (W3 S4)
      // (his DRAWN z: a hit's physics push can carry him past the line the spring has him inside)
      if (p.mode === 'arriving' || !plateOnIce(p.worldZ.pos + (this.hitPhys?.offsetOf(p.rig).z ?? 0), RINK_HALF_W)) continue
      const d = Math.hypot(p.worldX.pos - this.puck.x, p.worldZ.pos - this.puck.z)
      if (p === carrier) cands.push({ p, pri: 100 })
      // (the man with the puck and nobody else: a clean picture; a goal puts the scorer's and the passer's names up itself)
      else if (LABELS_NEAR && d < (p.rig.goalie ? LABEL_GOALIE_NEAR_FT : LABEL_NEAR_FT)) cands.push({ p, pri: (p.rig.goalie ? 40 : 50) - d })
    }
    cands.sort((a, b) => b.pri - a.pri)
    const v = new THREE.Vector3()
    const reqs: LabelRequest[] = []
    const info = new Map<string, { p: PlayerPose; ax: number; ay: number; carrier: boolean }>()
    for (const { p, pri } of cands.slice(0, LABEL_MAX)) {
      v.set(p.worldX.pos, p.labelY, p.worldZ.pos).project(this.camera)
      if (v.z > 1 || Math.abs(v.x) > 1.02 || Math.abs(v.y) > 1.02) continue // behind the camera / off screen
      const ax = ((v.x + 1) / 2) * W
      // (from straight above, a plate over his head would lie on him: it goes up past the ring)
      const ay = ((1 - v.y) / 2) * H - (this.camPreset === 'overhead' ? OVERHEAD_PLATE_PX : 0)
      const isC = p === carrier
      ctx.font = isC ? '700 13px Arial, sans-serif' : '600 12px Arial, sans-serif'
      const w = Math.ceil(ctx.measureText(p.labelText!).width) + 16
      const h = isC ? 20 : 18
      const key = `${p.team}:${p.rig.slot}`
      reqs.push({ key, x: ax, y: ay - 3, w, h, priority: pri })
      info.set(key, { p, ax, ay, carrier: isC })
    }
    const placed = layoutLabels(reqs, { w: W, h: H })
    this.labelRects = placed
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    for (const r of placed) {
      const it = info.get(r.key)!
      const kit = it.p.team === 'home' ? this.homeKit : this.awayKit
      // nudged off its default spot: a hairline back to the player
      if (Math.abs(r.dx) > 1 || Math.abs(r.dy) > 1) {
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(it.ax, it.ay)
        ctx.lineTo(Math.max(r.left, Math.min(r.left + r.w, it.ax)), r.top + r.h)
        ctx.stroke()
      }
      ctx.fillStyle = it.carrier ? 'rgba(10,12,16,0.86)' : 'rgba(10,12,16,0.7)'
      ctx.beginPath()
      ctx.roundRect(r.left, r.top, r.w, r.h, 4)
      ctx.fill()
      if (it.carrier) {
        ctx.strokeStyle = '#ffbf1f'
        ctx.lineWidth = 1.5
        ctx.stroke()
      }
      ctx.fillStyle = `#${(it.p.team === 'home' ? kit.jersey : kit.trim).toString(16).padStart(6, '0')}`
      ctx.fillRect(r.left + 2, r.top + 3, 4, r.h - 6)
      ctx.fillStyle = '#ffffff'
      ctx.font = it.carrier ? '700 13px Arial, sans-serif' : '600 12px Arial, sans-serif'
      ctx.fillText(it.p.labelText!, r.left + 10, r.top + r.h / 2 + 0.5)
    }
  }

  /**
   * Size the puck halo / carrier ring for the CURRENT camera: never smaller
   * on screen than a readable minimum (px), never smaller than real scale.
   * Runs after the camera moved this frame.
   */
  private updateMarkers(): void {
    const k = this.shotNow().kind
    this.marksOff = k === 'replay' || k === 'man' || this.camPreset === 'follow' || this.camPreset === 'helmet'
    const H = this.renderer.domElement.clientHeight || 400
    const tanHalf = Math.tan((this.camera.fov * Math.PI) / 360)
    const wpp = (x: number, z: number): number => (2 * this.camera.position.distanceTo(new THREE.Vector3(x, 0, z)) * tanHalf) / H
    const px = this.puck.x
    const pz = this.puck.z
    // halo: ≥ 7 px radius; quieter while the carrier ring already marks the play
    const w = wpp(px, pz)
    const haloR = Math.max(PUCK_R + 0.45, 8 * w)
    this.puckGlowRing.position.set(px, 0.05, pz)
    this.puckGlowRing.scale.setScalar(haloR)
    // the puck never shrinks below ~2 px radius on screen (real size up close; owner 2026-12-14: 3.5 px read too big at the broadcast camera)
    const ps = Math.max(1, ((this.attempt ? 3.1 : 2) * w) / PUCK_R)
    this.puckMesh.scale.set(ps, Math.min(ps, 2), ps)
    const c = this.carrierMarkPose
    this.carrierRing.visible = c !== null && c.rig.visible && !this.pre // (the show has a puck for every man: nobody to point out)
    if (c) {
      const cx = c.worldX.pos
      const cz = c.worldZ.pos
      this.carrierRing.position.set(cx, 0.045, cz)
      const r = wpp(cx, cz)
      this.carrierRing.scale.setScalar(Math.max(2.4, 15 * r))
    }
  }

  private async buildAthletes(turn: (part: number) => Promise<void>): Promise<void> {
    this.atlasCanvas = buildAtlasCanvas()
    this.atlasTex = new THREE.CanvasTexture(this.atlasCanvas)
    this.atlasTex.colorSpace = THREE.SRGBColorSpace
    this.atlasTex.anisotropy = 4
    this.atlasUp = new AtlasUploader(this.renderer, this.atlasTex, this.atlasCanvas)

    const rigs: AthleteRig[] = []
    const material = applyKitDetail(athleteMaterial(this.atlasTex), 'body')
    // owner athletes: kit atlas + clothes / gear / visor materials (gear per team & role)
    const own = this.owner
    let ownerMats: ((team: 'home' | 'away', goalie: boolean) => THREE.Material[]) | null = null
    let freshMats: ((team: 'home' | 'away', goalie?: boolean) => THREE.Material[] | null) | null = null
    if (own && this.ownerTex) {
      this.ownerAtlas = buildOwnerAtlasCanvas()
      this.ownerAtlasTex = new THREE.CanvasTexture(this.ownerAtlas)
      this.ownerAtlasTex.colorSpace = THREE.SRGBColorSpace
      this.ownerAtlasTex.anisotropy = 8
      this.ownerAtlasUp = new AtlasUploader(this.renderer, this.ownerAtlasTex, this.ownerAtlas)
      const visor = visorMaterial()
      const T = this.ownerTex
      const paint = this.ownerPainter!
      const fresh = (team: 'home' | 'away') => !!own.fresh && NEW_SKATER.teams.includes(team)
      for (const n of paint.sheetSteps([[fresh('home') ? 'new' : 'skater', this.homeKit], [fresh('away') ? 'new' : 'skater', this.awayKit], ['goalie', this.homeKit], ['goalie', this.awayKit]], this.renderer.capabilities.maxTextureSize)) await turn(0.02 * n)
      const clothes = {
        skater: clothesMaterial(this.ownerAtlasTex, T.skater.clothesN, paint.sheetFor(this.ownerAtlas, 'skater')),
        goalie: clothesMaterial(this.ownerAtlasTex, (T.goalie ?? T.skater).clothesN, paint.sheetFor(this.ownerAtlas, 'goalie')),
      }
      this.hangCloth(clothes)
      ownerMats = (team, goalie) => [clothes[goalie ? 'goalie' : 'skater'], this.wearerGear(team, goalie), visor]
      if (own.fresh) {
        const { whole, tex } = own.fresh, sheet = paint.sheetFor(this.ownerAtlas, 'new')
        const cloth = whole ? wholeCloth(whole, this.ownerAtlasTex, sheet, own.fresh.template.follow!.names, own.fresh.template.sleeves, this.menShade) : shadeCloth(clothesMaterial(this.ownerAtlasTex, tex!.clothesN, sheet), tex!.clothesR)
        const glass = whole ? wholeVisor(this.arenaMirror) : newVisorMaterial()
        freshMats = (team, goalie = false) => {
          if (!fresh(team)) return null
          const gear = this.wearerGear(team, false, tex, whole)
          if (goalie) return [cloth, gear, glass, this.wearerGear(team, true)]
          return own.fresh!.todaysHelmet ? [cloth, gear, visor, this.wearerGear(team, false)] : [cloth, gear, glass, gear]
        }
      }
    }
    const mocap = (m: Map<string, BakedClip> | null): Map<string, BakedClip> | null => {
      const out = m && this.mocap ? withMocapClips(m) : m
      return out && tamePoint(out)
    }
    const blenderClips = { skater: mocap(this.assets?.skater.clips ?? null), goalie: this.assets?.goalie.clips ?? null }
    const ownClips = own
      ? {
          skater: mocap(mergeClips(own.skater.clips, this.assets?.skater.clips))!,
          goalie: own.goalie ? mergeClips(own.goalie.clips, blenderClips.goalie) : blenderClips.goalie,
        }
      : null
    await turn(0.1)
    const mk = (team: 'home' | 'away', goalie: boolean, slot: number, wx: number, wz: number): PlayerPose => {
      // (the officials wear him when both teams do)
      const crew = slot === OFFICIAL_SLOT || slot === OFFICIAL_SLOT + 1
      const fresh = !goalie && (crew ? !!own?.fresh?.whole && NEW_SKATER.teams.length > 1 : slot < (team === 'home' ? 0 : AWAY_SKATER_SLOT0) + SKATER_RIGS_PER_TEAM) || (goalie && !!own?.fresh?.goalie) ? freshMats?.(team, goalie) : null
      const ownT = own ? (fresh ? (goalie ? own.fresh!.goalie! : own.fresh!.template) : goalie ? own.goalie : own.skater) : null
      const template = ownT ?? (this.assets ? (goalie ? this.assets.goalie : this.assets.skater) : null)
      const rig = new AthleteRig(goalie, slot, fresh ? fresh : ownT && ownerMats ? ownerMats(team, goalie) : material, template)
      if (fresh) this.freshRigs.add(rig)
      // a clear visor on the authored / procedural body (the owner body has its own glass group)
      if (!ownT && !goalie) rig.glassVisor(this.visorGlass)
      const clips = ownT && ownClips ? (goalie ? ownClips.goalie : ownClips.skater) : goalie ? (template?.clips ?? null) : this.assets ? blenderClips.skater : (template?.clips ?? null)
      rig.kit = team === 'home' ? this.homeKit : this.awayKit
      rigs.push(rig)
      return {
        worldX: snapSpring(wx),
        worldZ: snapSpring(wz),
        angle: team === 'home' ? Math.PI / 2 : -Math.PI / 2,
        angVel: 0,
        prevWx: wx,
        prevWz: wz,
        speed: 0,
        speedSm: 0,
        turnSm: 0,
        pathSm: 0,
        stridePhase: (slot * 1.7) % (Math.PI * 2),
        animTime: 0,
        butterflyTimer: 0,
        butterfly: 0,
        armsTimer: 0,
        staggerTimer: 0,
        shotTimer: -1,
        playerId: null,
        mode: 'idle' as RigMode,
        departT: 0,
        departSeq: 0,
        velSmX: 0,
        velSmZ: 0,
        rig,
        team,
        labelText: null,
        labelOn: false,
        labelY: 6.6,
        vx: 0,
        vz: 0,
        layer: clips ? new ActionLayer(clips) : null,
        overlay: null,
        faceOverride: null,
        followHL: PLAYER_FOLLOW_HL,
        lastSpeedFt: 0,
        stopCooldown: 0,
        stopAccum: 0,
        stopFrom: 0,
      }
    }
    for (let i = 0; i < SKATER_RIGS_PER_TEAM; i++) {
      const h = mk('home', false, i, BENCH_GATE.home.x, BENCH_GATE.home.z)
      const a = mk('away', false, AWAY_SKATER_SLOT0 + i, BENCH_GATE.away.x, BENCH_GATE.away.z)
      h.rig.visible = false
      a.rig.visible = false
      this.homePoses.push(h)
      this.awayPoses.push(a)
      await turn(0.1 + (0.4 * (i + 1)) / SKATER_RIGS_PER_TEAM)
    }
    this.homeGoaliePose = mk('home', true, HOME_G_SLOT, -NET_X + 4, 0)
    this.awayGoaliePose = mk('away', true, AWAY_G_SLOT, NET_X - 4, 0)
    await turn(0.55)
    for (const [i, p] of this.allPoses().entries()) {
      this.paintSlot(p)
      if (i % 4 === 3) await turn(0.55 + (0.35 * i) / 40)
    }
    await turn(0.9)
    if (this.assets) {
      // the linesman: a skater rig variant (spare atlas cell, stripes, no stick)
      const l = mk('home', false, OFFICIAL_SLOT, 0, -LINESMAN_BOARDS_Z)
      l.mode = 'play'
      l.rig.bones.stick.scale.setScalar(1e-4)
      l.rig.bones.stick_blade.scale.setScalar(1e-4)
      this.linesman = l
      const l2 = mk('away', false, OFFICIAL_SLOT + 1, 0, -LINESMAN_BOARDS_Z)
      l2.mode = 'play'
      l2.rig.bones.stick.scale.setScalar(1e-4)
      l2.rig.bones.stick_blade.scale.setScalar(1e-4)
      this.linesman2 = l2
      // the referees share the linesmen's cells (same stripes: there is no spare cell in the atlas)
      const r1 = mk('home', false, OFFICIAL_SLOT, -60, -OFFICIALS.refZ)
      const r2 = mk('away', false, OFFICIAL_SLOT + 1, 60, OFFICIALS.refZ)
      this.referees = [r1, r2]
      for (const o of [r1, r2]) {
        o.mode = 'play'
        o.rig.bones.stick.scale.setScalar(1e-4)
        o.rig.bones.stick_blade.scale.setScalar(1e-4)
      }
      for (const [index, o] of [l, l2, r1, r2].entries()) {
        o.official = true
        o.rig.setSkinTone(resolveSkinTone('official-' + index))
        bareHands(o.rig)
        snugCuffs(o.rig)
        const gear = Array.isArray(o.rig.mesh.material) && o.rig.mesh.material[1]
        if (gear) {
          gear.userData.official = true
          gear.userData.uAccent.value.setHex(0x141414)
          gear.userData.uHelmet.value.setHex(OFFICIAL_KIT.helmet)
        }
      }
      this.paintOfficial()
    }

    if (this.assets) {
      const all = () => this.allPoses()
      this.choreo = new Choreographer(
        (id) => all().find((p) => p.playerId === id && p.rig.visible) ?? null,
        all,
        // the left net is defended by whichever goalie stands on the left
        (side) => [this.homeGoaliePose, this.awayGoaliePose].find((g) => g !== null && (side === 'left') === g.worldX.pos < 0) ?? null,
        this.locoMode,
        ownClips ? { skater: ownClips.skater, goalie: own?.goalie ? ownClips.goalie : null } : { skater: blenderClips.skater ?? this.assets.skater.clips },
        PLAYER_FOLLOW_HL,
        !!own
      )
      for (const p of all()) p.overlay = this.choreo.overlayFor(p)
      this.choreo.onDeke = (c, goalie) => {
        this.fake = { rush: c.rush ?? 1, by: c.actorId, ...(c.targetId ? { on: c.targetId } : {}), t: c.absT, won: !!c.success, goalie,
          through: c.dekeKind === 'toeDrag' && !!c.success && Math.abs(c.nx) < 0.45 }
      }
      this.choreo.goalClip = id => this.gather?.scorer === id ? this.gather.baseClip : null
      this.choreo.goalEnergy = t => goalEnergy(this.benchGoals, this.benchGoals.findIndex(g => g.t === t))
      this.choreo.onHit = (h) => this.hitLanded(h)
      this.choreo.directedHits = this.hitBody
      if (this.linesman) this.linesman.overlay = this.choreo.overlayFor(this.linesman)
      if (this.linesman2) this.linesman2.overlay = this.choreo.overlayFor(this.linesman2)
      for (const r of this.referees) r.overlay = this.choreo.overlayFor(r)
      const fightClips = ownClips ? ownClips.skater : (blenderClips.skater ?? this.assets.skater.clips)
      this.fightStager = new FightStager(
        (id) => all().find((p) => p.playerId === id && p.rig.visible) ?? null,
        (clip) => fightClips?.get(clip)?.duration ?? 0.6,
      )
      this.fightStager.onBlow = (b) => void applyFightBlow(this.hitPhys, (id) => all().find((p) => p.playerId === id && p.rig.visible) ?? null, this.fightSolver?.aimBlow(b) ?? b, this.choreo?.clock ?? 0) // PHYSICS-HITS hook: punches and the fall go to the ragdoll (FIGHT-POSE hook: a punch knockdown falls the way the punch went)
      this.fightSolver = new FightSolver() // FIGHT-POSE hook
      this.fightSolver.onLand = (x, z, heavy) => this.crowdReactHit(x, z, heavy ? 1 : 0.6) // FIGHT-POSE hook: the fans nearest the fight come up on a punch that lands
    }

    if (this.assets && this.directorFix) this.buildBench(rigs, own, ownClips?.skater ?? blenderClips.skater ?? this.assets.skater.clips)

    this.batch = new AthleteBatch(rigs, material)
    this.batch.applyColors()
    this.scene.add(this.batch.group)

    // Contact shadows: one soft blob per player + the puck (grounding at any
    // shadow-map resolution, and they read from the overhead camera too).
    const blobGeo = new THREE.PlaneGeometry(1, 1)
    blobGeo.rotateX(-Math.PI / 2)
    this.blobs = new THREE.InstancedMesh(
      blobGeo,
      new THREE.MeshBasicMaterial({ map: this.arena.blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      rigs.length * 3 + 1
    )
    this.blobs.frustumCulled = false
    this.blobs.renderOrder = 1
    this.scene.add(this.blobs)
    this.footShade = new FootShade(rigs.length)
    this.scene.add(this.footShade.mesh)
    const snow = new THREE.BufferGeometry()
    snow.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * Math.max(SPRAY.max + 300, 72 * rigs.length)), 3))
    snow.setAttribute('color', new THREE.BufferAttribute(new Float32Array(4 * snow.getAttribute('position').count).fill(1), 4))
    this.shavings = new THREE.Points(snow, new THREE.PointsMaterial({
      size: 0.14, transparent: true, opacity: 0.68, depthWrite: false, toneMapped: false, vertexColors: true,
    }))
    this.shavings.material.map = softDot()
    snow.setAttribute('grain', new THREE.BufferAttribute(new Float32Array(snow.getAttribute('position').count).fill(1), 1))
    this.shavings.material.onBeforeCompile = (sh) => { sh.vertexShader = 'attribute float grain;\n' + sh.vertexShader.replace('gl_PointSize = size;', 'gl_PointSize = size * grain;') }
    this.shavings.renderOrder = 1.95 // over the boards, which are drawn late (arena.ts)
    this.shavings.frustumCulled = false
    this.scene.add(this.shavings)
    this.scene.add(this.hatRain.mesh)
  }

  /**
   * The people off the ice (benchPeople.ts): their own kit atlas, the same
   * athlete builders, one held clip frame each (seated / at the boards).
   */
  private buildBench(rigs: AthleteRig[], own: OwnerAssets | null, clips: Map<string, BakedClip> | null): void {
    if (!clips || !clips.has('bench_standup') || !this.assets) return
    const assets = this.assets
    this.benchAtlas = buildAtlasCanvas()
    this.benchAtlasTex = new THREE.CanvasTexture(this.benchAtlas)
    this.benchAtlasTex.colorSpace = THREE.SRGBColorSpace
    this.benchAtlasTex.anisotropy = 4
    this.benchUp = new AtlasUploader(this.renderer, this.benchAtlasTex, this.benchAtlas)
    const mat = applyKitDetail(athleteMaterial(this.benchAtlasTex), 'body')
    let ownerMats: ((team: 'home' | 'away', goalie: boolean) => THREE.Material[]) | null = null
    let freshMats: ((team: 'home' | 'away', goalie: boolean) => THREE.Material[] | null) | null = null
    if (own && this.ownerTex) {
      // half the on-ice resolution: they are small in the picture
      const c = document.createElement('canvas')
      c.width = c.height = ATLAS_GRID * 256
      c.getContext('2d', { willReadFrequently: true })
      this.benchOwnerAtlas = c
      this.benchOwnerAtlasTex = new THREE.CanvasTexture(c)
      this.benchOwnerAtlasTex.colorSpace = THREE.SRGBColorSpace
      this.benchOwnerUp = new AtlasUploader(this.renderer, this.benchOwnerAtlasTex, c)
      const T = this.ownerTex
      const paint = this.ownerPainter!
      const clothes = {
        skater: clothesMaterial(this.benchOwnerAtlasTex, T.skater.clothesN, paint.sheetFor(c, 'skater')),
        goalie: clothesMaterial(this.benchOwnerAtlasTex, (T.goalie ?? T.skater).clothesN, paint.sheetFor(c, 'goalie')),
      }
      this.hangCloth(clothes)
      const visor = visorMaterial()
      ownerMats = (team, goalie) => [clothes[goalie ? 'goalie' : 'skater'], this.wearerGear(team, goalie), visor]
      const whole = own.fresh?.whole
      if (whole) {
        const cloth = wholeCloth(whole, this.benchOwnerAtlasTex, paint.sheetFor(c, 'new'), own.fresh!.template.follow!.names, own.fresh!.template.sleeves, this.menShade), glass = wholeVisor(this.arenaMirror)
        freshMats = (team, goalie) => (NEW_SKATER.teams.includes(team) ? [cloth, this.wearerGear(team, false, null, whole), glass, ...(goalie ? [this.wearerGear(team, true)] : [])] : null)
      }
    }
    const mk = (team: 'home' | 'away', goalie: boolean, slot: number, coach = false): BenchFig => {
      // a coach: the owner's own man in street clothes when he was built (owner, 2026-12: coaches are real
      // people in the players' style), else the authored body in a suit
      const newHead = coach && NEW_SKATER.teams.includes(team) ? own?.fresh?.coach : undefined
      const civ = coach && own?.civilian && ownerMats ? newHead ?? own.civilian : null
      const fresh = coach || (goalie && !own?.fresh?.goalie) ? null : freshMats?.(team, goalie)
      const ownT = civ ?? (own && !coach ? (fresh ? (goalie ? own.fresh!.goalie! : own.fresh!.template) : goalie ? own.plain.goalie : own.plain.skater) : null)
      const template = ownT ?? (goalie ? assets.goalie : assets.skater)
      // (the civilian's third material group is his hair)
      const mats = civ
        ? [...ownerMats!(team, false).slice(0, 2), new THREE.MeshStandardMaterial({ color: COACH_HAIR[slot % COACH_HAIR.length]!, roughness: 0.82, metalness: 0 }), ...(newHead ? [this.wearerGear(team, false, null, own!.fresh!.whole)] : [])]
        : ownT && ownerMats
          ? fresh ?? ownerMats(team, goalie)
          : mat
      // (his head's corners begin elsewhere than a skater's: told the skater's place, a made-up man in a suit had his own colours on another man's shape)
      if (newHead) ((mats as THREE.Material[])[3]!.userData.face as FaceUniforms).uManFrom.value = headStart(newHead, true)
      const rig = new AthleteRig(goalie, slot, mats, template)
      if (fresh) this.freshRigs.add(rig)
      rig.kit = coach ? COACH_KIT : team === 'home' ? this.homeKit : this.awayKit
      rig.visible = false
      // they never move: no shadow (behind the boards)
      rig.mesh.castShadow = false
      rig.stick?.shaft.traverse((o) => { o.castShadow = false })
      if (rig.stick) rig.stick.blade.castShadow = false
      rigs.push(rig)
      // bare-headed in a suit; the players' visors are clear glass (owner, 2026-11: not skin, not a black band)
      if (civ) this.benchCivilians.add(rig)
      if (newHead) { bareHands(rig, true); { const on = rig.onSkin!, c = new THREE.Color(); rig.onSkin = (hex, his) => on(his ? hex : c.setHex(hex).multiply(COACH_HANDS).getHex()); rig.onSkin(rig.skin) } this.combCoach(rig, newHead) }
      else if (coach) rig.suitUp(COACH_HAIR[slot % COACH_HAIR.length]!)
      else if (!ownT && !goalie) rig.glassVisor(this.visorGlass)
      return { rig, layer: new ActionLayer(clips), team, id: null, spot: null, posed: '', shown: false, pos: { x: 0, z: 0 }, walk: null, act: null, look: null, headAt: null, posedWall: 0 }
    }
    const side = (team: 'home' | 'away') => {
      const s0 = BENCH_SLOT0[team]
      return {
        // The final three cells normally dress the backup and coaches. At
        // the shootout only their skater counterparts use those cells.
        skaters: Array.from({ length: BENCH_SKATERS_PER_TEAM + 3 }, (_, i) => mk(team, false, s0 + i)),
        goalie: mk(team, true, s0 + BENCH_SKATERS_PER_TEAM),
        coach: mk(team, false, s0 + BENCH_SKATERS_PER_TEAM + 1, true),
        assistants: [mk(team, false, s0 + BENCH_SKATERS_PER_TEAM + 2, true)],
      }
    }
    this.bench = { home: side('home'), away: side('away') }
    this.buildBenchProps()
  }

  /** Coaches' hair in layers, and the smooth shell under it that stands in from afar. */
  private readonly coachHairs = new Map<AthleteRig, { hair: THREE.SkinnedMesh; shell: THREE.Material; bare?: boolean }>()
  private combCoach(rig: AthleteRig, body: Parameters<typeof coachHair>[0]): void {
    const cloth = hairCloth(), hair = new THREE.SkinnedMesh(coachHair(body), cloth)
    hair.name = 'coach-hair'; hair.castShadow = false; hair.receiveShadow = true; hair.frustumCulled = false
    // (nobody measures him point by point: he is never culled)
    hair.boundingSphere = rig.mesh.boundingSphere ?? new THREE.Sphere(new THREE.Vector3(0, 3, 0), 8)
    hair.bind(rig.mesh.skeleton, rig.mesh.bindMatrix)
    rig.mesh.add(hair)
    this.coachHairs.set(rig, { hair, shell: (rig.mesh.material as THREE.Material[])[2]! })
    this.standIn(rig)
  }
  /** A coach nobody is known for: hair by where he stands, the general head. */
  private standIn(rig: AthleteRig): void {
    const c = this.coachHairs.get(rig)!, u = (c.hair.material as THREE.Material).userData as unknown as HairUniforms, n = rig.slot % COACH_HAIR.length, gear = (rig.mesh.material as THREE.Material[])[3]
    u.uHair.value.setHex(COACH_HAIR[n]!)
    u.uBeard.value.set(...BEARD_CUTS[COACH_BEARDS[n]!])
    u.uBent.value = u.uGrey.value = 0
    u.uLine.value = [...PLAIN_LINE]
    cutHair(u, COACH_CUTS[n]!)
    ;(c.shell as THREE.MeshStandardMaterial).color.setHex(COACH_HAIR[n]!)
    c.bare = false
    putFace(gear, null); putLook(gear, null)
  }
  /** The men behind the benches tonight (PlayerLabel.coach): the head coach, then his assistant. A seat nobody is known for keeps its stand-in. */
  private coachMen: Record<'home' | 'away', Array<string | undefined>> = { home: [], away: [] }
  private readCoaches(labels: PlayerLabels): void {
    this.coachMen = { home: [], away: [] }
    for (const [id, l] of Object.entries(labels)) if (l.coach) this.coachMen[l.coach.side][l.coach.seat] = id
    for (const f of this.benchFigs()) if (f.rig.kit === COACH_KIT) { f.id = null; f.spot = null; f.posed = '' }
  }
  /** Who stands there: himself, unless it is his own number that goes up now (then he is out on the ice). */
  private coachAt(team: 'home' | 'away', seat: number): string | null {
    const id = this.coachMen[team][seat]
    return id === undefined ? `coach:${team}${seat ? `:${seat}` : ''}` : id === this.guest?.id ? null : id
  }
  /** What a coach's face has made for him alone (faceAge.ts): let go when another man takes his place. */
  private readonly coachFaces = new Map<AthleteRig, () => void>()
  /** A man in a suit gets his own head: a made-up man the one after his portrait, at the age he is now; a real one the nearest look, never an invented face. */
  private wearSuitedHead(rig: AthleteRig, id: PlayerId, age: number, still: () => boolean, keep: (drop: () => void) => void, done?: (face: ManFace) => void): boolean {
    const m = [rig.mesh.material].flat(), info = this.labels[id], look = info?.look, gear = m[3] ?? m[1], head = this.headUrl?.(id) ?? info?.head ?? null, later = head && laterHead(head)
    putFace(gear, null)
    putLook(gear, head ? null : look, hairOf(id, rig.skin, look).colour)
    if (head) void Promise.all([loadManFace(head), later && between(age) > 0 ? loadManFace(later) : null]).then(([face, old]) => {
      if (!still() || !face) return
      rig.onSkin?.(shownSkin(face.skin), true) // (the coaches' shift from tone to painted head made his hands browner than his face)
      let his = face
      if (old) { const now = agedFace(this.renderer, face, old, between(age)); keep(now.drop); his = now.face }
      putFace(gear, his)
      done?.(his)
    })
    return !!head
  }
  private dressCoach(f: BenchFig): void {
    const rig = f.rig, c = this.coachHairs.get(rig), id = f.id
    this.coachFaces.get(rig)?.()
    this.coachFaces.delete(rig)
    if (!c || !id) return
    const info = this.labels[id], own_ = info?.coach, cloth = c.hair.material as THREE.MeshStandardMaterial, u = cloth.userData as unknown as HairUniforms, shell = c.shell as THREE.MeshStandardMaterial, gear = (rig.mesh.material as THREE.Material[])[3]
    if (!own_) return this.standIn(rig)
    // (nobody has written down when he was born: a coach's age, the same every night)
    const age = own_.age ?? 42 + Math.floor(own(id, 79) * 20), h = hairOf(id, rig.skin, info.look), years = greyAt(age, own(id, 78))
    // (a photo already shows the grey he had when it was taken)
    const grey = info.look?.hair && own_.picturedAt !== undefined ? years - greyAt(own_.picturedAt, own(id, 78)) : info.look?.hair ? 0 : years
    const comb = (face: ManFace | null): void => {
      dressHair(u, face, (gear!.userData.face as FaceUniforms).uManFrom.value, h, grey)
      // from afar the smooth shell stands in: as grey as the rest of it, and none on a shaved head
      const kind = face ? face.hair?.kind ?? ((face.hair?.long ?? 1) < 0.1 ? 'shaved' : 'short') : h.kind
      c.bare = kind === 'shaved'
      shell.color.copy(u.uHair.value).lerp(GREY_HAIR, 0.7 * u.uGrey.value)
    }
    this.wearSuitedHead(rig, id as PlayerId, age, () => f.id === id && this.guest?.fig !== f, (drop) => this.coachFaces.set(rig, drop), comb)
    comb(null)
  }

  /** Every bench figure (both teams). */
  private benchFigs(): BenchFig[] {
    if (!this.bench) return []
    const out: BenchFig[] = []
    for (const t of ['home', 'away'] as const) {
      const b = this.bench[t]
      out.push(...b.skaters)
      if (b.goalie) out.push(b.goalie)
      if (b.coach) out.push(b.coach)
      out.push(...b.assistants)
    }
    return out
  }

  /** Paint a bench figure's sweater (team kit + number; null = the coach's plain suit). */
  private paintBench(f: BenchFig, num: number | null): void {
    const kit = f.rig.kit ?? (f.team === 'home' ? this.homeKit : this.awayKit)
    if (f.id) f.rig.setSkinTone(resolveSkinTone(f.id, this.labels[f.id]))
    if (f.id && kit !== COACH_KIT) this.wearHead(f.rig, f.id as PlayerId, () => f.id as PlayerId | null)
    if (f.id) f.rig.setBuild(buildOf(f.id, this.labels[f.id]))
    if (f.id) f.rig.cutStick(seedOf(f.id))
    const goalie = f.rig.goalie
    if (this.ownerPainter && this.benchOwnerAtlas && this.benchCivilians.has(f.rig)) {
      // a coach on the owner's body: his suit on the owner unwrap
      this.ownerPainter.paintSuit(this.benchOwnerAtlas, f.rig.slot, SUIT_JACKETS[f.rig.slot % SUIT_JACKETS.length]!, 0x1b1d22, SUIT_TIES[f.rig.slot % SUIT_TIES.length]!)
      this.benchOwnerUp?.mark(slotRect(this.benchOwnerAtlas, f.rig.slot))
      this.dressCoach(f)
      return
    }
    // (a coach on the authored body wears its atlas, owner athletes or not)
    if (this.ownerPainter && this.benchOwnerAtlas && this.owner && (!goalie || this.owner.goalie) && f.rig.kit !== COACH_KIT) {
      if (num === null) this.ownerPainter.paintOfficial(this.benchOwnerAtlas, f.rig.slot, kit, 0)
      else this.ownerPainter.paint(this.benchOwnerAtlas, f.rig.slot, this.freshRigs.has(f.rig) ? 'new' : goalie ? 'goalie' : 'skater', kit, num, f.id ? (this.labels[f.id]?.lastName ?? '') : '', f.id ? this.labels[f.id]?.letter : undefined)
      this.benchOwnerUp?.mark(slotRect(this.benchOwnerAtlas, f.rig.slot))
    } else if (this.benchAtlas) {
      if (num === null) paintSuitSlot(this.benchAtlas, f.rig.slot, SUIT_JACKETS[f.rig.slot % SUIT_JACKETS.length]!, SUIT_TIES[f.rig.slot % SUIT_TIES.length]!)
      // a size up: the numbers have to read across the ice on a bench shot
      else {
        if (kit.art) paintArtSlot(this.benchAtlas, f.rig.slot, kit.art, num, goalie, (this.art?.spec.numberScale ?? 1) * 1.3, kit.logo)
        else paintJerseySlot(this.benchAtlas, f.rig.slot, kit, num, goalie, (this.art?.spec.numberScale ?? 1) * 1.3)
        // big shoulder numbers: on a bench shot the men face the camera, so the
        // sides of the sweater are what shows (the back number never does)
        const ctx = this.benchAtlas.getContext('2d')!
        const S = this.benchAtlas.width / ATLAS_GRID
        const ox = (f.rig.slot % ATLAS_GRID) * S
        const oy = Math.floor(f.rig.slot / ATLAS_GRID) * S
        const [t0, t1] = ATLAS_REGIONS.torso
        const tH = (t1 - t0) * S
        const px = Math.round(tH * 0.24)
        ctx.save()
        ctx.font = `900 ${px}px "Arial Black", Impact, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.lineJoin = 'round'
        ctx.lineWidth = Math.max(2, px * 0.14)
        for (const u of [0.25, 0.75]) {
          const yy = oy + (1 - (t0 + 0.8 * (t1 - t0))) * S
          ctx.strokeStyle = `#${kit.numberOutline.toString(16).padStart(6, '0')}`
          ctx.strokeText(String(num), ox + S * u, yy, S * 0.2)
          ctx.fillStyle = `#${kit.number.toString(16).padStart(6, '0')}`
          ctx.fillText(String(num), ox + S * u, yy, S * 0.2)
        }
        // ...and the upper-arm numbers (as NHL sleeves have): the arm tube's
        // circumference spans the cell's width but its length only a strip, so
        // the digits are drawn stretched across and short, all the way round
        const [s0, s1] = ATLAS_REGIONS.sleeve
        const vMid = s0 + 0.74 * (s1 - s0)
        const hPx = Math.max(6, (s1 - s0) * S * 0.26)
        ctx.font = `900 ${Math.round(hPx)}px "Arial Black", Impact, sans-serif`
        ctx.lineWidth = Math.max(1, hPx * 0.12)
        for (const u of [0.125, 0.375, 0.625, 0.875]) {
          ctx.save()
          ctx.translate(ox + S * u, oy + (1 - vMid) * S)
          ctx.scale(4.2, 1)
          ctx.strokeStyle = `#${kit.numberOutline.toString(16).padStart(6, '0')}`
          ctx.strokeText(String(num), 0, 0, (S * 0.22) / 4.2)
          ctx.fillStyle = `#${kit.number.toString(16).padStart(6, '0')}`
          ctx.fillText(String(num), 0, 0, (S * 0.22) / 4.2)
          ctx.restore()
        }
        ctx.restore()
      }
      this.benchUp?.mark(slotRect(this.benchAtlas, f.rig.slot))
    }
    this.benchDirty = true
  }

  /** Hold one bench figure in a look (a clip frame + a few bone turns), then freeze its matrices and bones. */
  private poseBench(f: BenchFig, spot: BenchSpot, look: BenchLook, x: number, z: number, heading: number, face: Face | null = null, absT = 0): void {
    const r = f.rig
    r.root.traverse((o) => { o.matrixAutoUpdate = true })
    const L = f.layer
    if (L) {
      L.clear()
      const clip = L.has(look.clip) ? look.clip : 'bench_standup'
      const span = L.span(clip) ?? 0
      L.play(clip, { at: Math.max(0, Math.min(span, clip === look.clip ? look.at : look.standing ? span : 0)), speed: 0, fadeless: true })
    }
    const overlay: PoseOverlay | null = L
      ? { body: (B) => L.blendBody(B), stick: (B) => L.blendStick(B), arms: (B) => L.blendArms(B), grip: () => L.gripWeights() }
      : null
    r.mirrorW = 0
    const stick = look.stick === 'held' ? 1 : 1e-4
    r.bones.stick.scale.setScalar(stick)
    r.bones.stick_blade.scale.setScalar(stick)
    r.bones.stick.userData['by'] = look.stick === 'held' ? look.hand ?? 'R' : null
    r.apply(x, z, heading, r.goalie ? goaliePose(0) : skaterPose(0, 0, 0), { mode: 'carry' }, overlay, null)
    r.root.position.y = spot.y + look.dy
    r.root.updateMatrixWorld(true)
    // the turns on top of the clip frame: lean (about his side axis), head turn (world up), nod
    const B = r.bones
    const side = this.benchV.set(Math.cos(heading), 0, -Math.sin(heading))
    // (whoever he is: a man waiting at the door, or up from his seat to bump gloves, as well)
    const atBoards = z > 0 && z < BENCH_Z + 2
    if (look.lean > 0 && atBoards && !r.goalie) leanOver(r, look.lean, BOARD_H + 0.12, (by) => this.turnBone(B.spine, side, by))
    else if (look.lean) this.turnBone(B.spine, side, look.lean)
    if (face) {
      this.aimFace(r, B.neck, face, 0.5)
      this.aimFace(r, B.head, face, 1)
    } else if (look.headYaw) {
      this.turnBone(B.neck, this.benchUp3, look.headYaw * 0.45)
      this.turnBone(B.head, this.benchUp3, look.headYaw * 0.55)
    }
    if (!face && look.headPitch) this.turnBone(B.head, side.set(Math.cos(heading + look.headYaw), 0, -Math.sin(heading + look.headYaw)), look.headPitch)
    // his arms (benchArms.ts); the top of the boards he may lean on, in his own frame
    const arms = r.goalie ? (look.standing ? null : BENCH_ARMS.thighs) : look.arms ?? restArms(look)
    if (arms) {
      const inv = r.root.matrixWorld.clone().invert()
      poseBenchArms(r, arms, atBoards ? { at: new THREE.Vector3(x, BOARD_H + 0.12, RINK_HALF_W + 0.42).applyMatrix4(inv), across: new THREE.Vector3(0, 0, -1).transformDirection(inv) } : null)
    }
    // (a coach's bare hands: fists when he cheers, a finger at the play)
    if (this.benchCivilians.has(r)) { const h = arms?.to && (arms.w ?? 0) > 0.4 ? 'point' : arms?.fists ? 'fist' : look.arms?.L === BENCH_ARMS.folded.L ? 'soft' : 'open'; fingers(r, h, h === 'point' ? 'open' : h) }
    // a glove out over the boards for the line going past: a real arm reach to a point over the ice
    if (look.reach) r.reachHand(look.reach.hand, this.benchV.set(x + look.reach.dx, look.reach.y, RINK_HALF_W - look.reach.over))
    // a drink: the free hand from his lap up to his mouth, the bottle in it (placeSips draws it)
    if (face && f.sip) {
      const d = this.sipAim(f, face)
      const sip = f.sip, was = saveArm(r, 'R'), palm = new THREE.Vector3()
      // (the bottle is in his fist, not at his wrist: the fist goes where the bottle reaches his mouth from)
      const held = (): THREE.Vector3 => B.hand_R.localToWorld(palm.copy(r.gripPalm.R))
      const to = d.mouth.clone().addScaledVector(d.out, 0.55), wrist = to.clone()
      for (let i = 0; i < 3; i++) { r.reachHand('R', wrist); wrist.add(to).sub(held()) }
      const up = saveArm(r, 'R')
      restoreArm(r, 'R', was.map((q, i) => q.slerp(up[i]!, sip)))
      r.place('R', f.sip)
      f.bottle = { base: held().clone().addScaledVector(d.out, 0.3 * f.sip), up: d.out.clone().negate().lerp(this.benchUp3, 1 - f.sip).normalize() }
    } else delete f.bottle
    // (put down, not gone: it lies behind the boards)
    if (look.stick !== 'held' && spot.pose === 'standing' && atBoards && !r.goalie && f.id) {
      for (const b of [r.bones.stick, r.bones.stick_blade]) b.scale.setScalar(1)
      layStick(r, spot.x, BENCH_FLOOR_Y, BENCH_STAND_Z - 0.5, benchHash(f.id) < 0.5 ? 1 : -1)
    }
    if (f.move) {
      const rail = { at: new THREE.Vector3(x, BOARD_H + 0.12, RINK_HALF_W + 0.42), across: new THREE.Vector3(0, 0, -1) }
      applyMove(r, f.move, absT, rail, () => this.benchPlans > 0)
      r.lean(railIn(r, rail))
    }
    // (its blade was never put on its shaft here, only for the men on the ice: it hung a hand's breadth over it)
    if (r.stick && r.bones.stick.scale.x > 0.5) r.syncStick(null, 0)
    // (the drawn man's elbows go to the side ours do: left to himself he had one now over, now under)
    for (const h of ['L', 'R'] as const) r.elbowTo(h, atBoards && !r.goalie ? elbowSide(r, h) : null, f.move ? onTheWay(f.move, absT) : 0)
    r.root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false })
    r.root.updateMatrixWorld(true)
    // the bones never move until the next re-pose: upload them once, then skip the per-frame skeleton update
    const sk = r.mesh.skeleton as THREE.Skeleton & { __frozen?: () => void }
    if (sk.__frozen) sk.update = sk.__frozen
    const real = sk.update
    sk.__frozen = real
    real.call(sk)
    sk.update = () => {}
    f.posedWall = performance.now()
  }

  /** Turn a neck or head bone so that the face (all of it, no tilt left over from the clip) points `face`, `k` of the way. */
  private aimFace(rig: AthleteRig, bone: THREE.Bone, face: Face, k: number): void {
    if (!bone.parent) return
    const sk = rig.mesh.skeleton
    const inv = sk.boneInverses[sk.bones.indexOf(bone)]
    if (!inv) return
    const rest = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().copy(inv).invert())
    const want = new THREE.Quaternion().setFromEuler(new THREE.Euler(face.pitch, face.yaw, face.roll, 'YXZ')).multiply(rest)
    bone.parent.getWorldQuaternion(this.benchQP)
    bone.quaternion.slerp(want.premultiply(this.benchQP.invert()), k)
    bone.updateMatrixWorld(true)
  }

  /** His mouth, and which way the bottle points out of it (tipped up). */
  private sipAim(f: BenchFig, face: Face): { mouth: THREE.Vector3; out: THREE.Vector3 } {
    const mouth = new THREE.Vector3().setFromMatrixPosition(f.rig.bones.head.matrixWorld)
    mouth.x += Math.sin(face.yaw) * 0.45
    mouth.z += Math.cos(face.yaw) * 0.45
    mouth.y += 0.1
    return { mouth, out: new THREE.Vector3(Math.sin(face.yaw - SIP_SIDE), 0.4, Math.cos(face.yaw - SIP_SIDE)).normalize() }
  }

  /** The bottles in the hands of the men drinking (one instanced draw, none when nobody drinks). */
  private sips: THREE.InstancedMesh | null = null
  private placeSips(): void {
    const m = this.sips
    if (!m) return
    let n = 0
    for (const f of this.benchFigs()) if (f.bottle && f.shown && f.rig.visible && n < m.instanceMatrix.count) {
      this.benchQ.setFromUnitVectors(this.benchUp3, f.bottle.up)
      m.setMatrixAt(n++, this.benchMat.compose(f.bottle.base, this.benchQ, this.benchScale))
    }
    m.count = n
    m.visible = n > 0
    m.instanceMatrix.needsUpdate = n > 0
  }

  private readonly benchV = new THREE.Vector3()
  private readonly benchUp3 = new THREE.Vector3(0, 1, 0)
  private readonly benchQ = new THREE.Quaternion()
  private readonly benchQP = new THREE.Quaternion()
  /** Turn one bone about a WORLD axis (its parent's frame taken out), then refresh the affected subtree. */
  private turnBone(bone: THREE.Bone, axis: THREE.Vector3, angle: number): void {
    if (!bone.parent) return
    bone.parent.getWorldQuaternion(this.benchQP)
    this.benchQ.setFromAxisAngle(axis, angle)
    // local' = P⁻¹ · Q · P · local
    this.benchQ.multiply(this.benchQP).premultiply(this.benchQP.invert())
    bone.quaternion.premultiply(this.benchQ)
    bone.updateMatrixWorld(true)
  }

  private placeBench(f: BenchFig, id: string | null, spot: BenchSpot | null, num: number | null): void {
    if (id === null || spot === null) {
      f.id = null
      f.spot = null
      f.turn = f.doing = f.move = f.bump = undefined
      f.posed = ''
      f.shown = false
      f.walk = null
      f.act = null
      f.rig.visible = false
      return
    }
    if (f.id !== id) {
      f.id = id
      // (posed as himself in this picture: he sat there as the man before him, his stick in the other glove, until his turn came)
      f.posed = ''
      f.act = null
      f.turn = f.doing = f.move = f.bump = undefined
      this.paintBench(f, num)
    }
    // (by what it says, not which object it is: the spots are made afresh every frame, and taking each as a new seat
    // re-posed the whole bench 60 times a second)
    const was = f.spot
    if (!was || was.x !== spot.x || was.z !== spot.z || was.y !== spot.y || was.heading !== spot.heading || was.pose !== spot.pose) f.posed = ''
    f.spot = spot
    f.shown = true
  }

  /** Where the man who just came off steps down, or the man going on waits (behind his door). */
  private benchDoor(team: 'home' | 'away', f: BenchFig): { x: number; z: number } {
    const g = BENCH_GATE[team], down = f.id === null ? undefined : this.cameDown.get(f.id)
    if (down !== undefined) { this.cameDown.delete(f.id!); return { x: down, z: BENCH_Z - 0.6 } }
    return { x: g.x + ((f.rig.slot % 3) - 1) * 1.6, z: BENCH_Z - 0.6 }
  }

  /**
   * Draw only the bench figures the camera sees (a held pose costs a draw and
   * a bone upload per frame, whether it is on screen or not).
   */
  private readonly benchFrustum = new THREE.Frustum()
  private readonly benchSphere = new THREE.Sphere()
  private readonly benchMat = new THREE.Matrix4()
  private cullBench(): void {
    if (!this.bench) return
    this.camera.updateMatrixWorld()
    this.benchFrustum.setFromProjectionMatrix(this.benchMat.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse))
    for (const f of this.benchFigs()) {
      if (!f.shown || !f.spot) {
        f.rig.visible = false
        continue
      }
      this.benchSphere.center.set(f.pos.x, f.spot.y + 3, f.pos.z)
      this.benchSphere.radius = 4.5
      f.rig.visible = this.benchFrustum.intersectsSphere(this.benchSphere)
    }
  }

  /**
   * Who is off the ice now, where, and how he looks: the bench (the dressed
   * skaters not drawn on the ice, each in his own seated / leaning look, the
   * head on the play), the box, the backup goalie, the coach. A goal for: on
   * their feet; against: heads down. A man coming off walks from the door to
   * his seat; a man about to go on walks to the door (no pop).
   */
  private benchLastT = -1
  private benchTurn = 0
  private updateBench(absT: number, snap: PosSnapshot, dt: number): void {
    if (!this.bench) return
    const onIce = new Set<string>()
    for (const p of this.allPoses()) if (p.playerId !== null && p.rig.visible && p.mode !== 'idle') onIce.add(p.playerId as string)
    for (const id of [...(snap.homeIds ?? []), ...(snap.awayIds ?? [])]) if (id) onIce.add(id as string)
    for (const id of [snap.homeGoalieId, snap.awayGoalieId]) if (id) onIce.add(id as string)
    // a seek / a replay jump: everyone straight to his seat (no walks)
    // (a paused frame is not a seek: the clock holds still)
    const live = !this.attempt && this.benchLastT >= 0 && Math.abs(absT - this.benchLastT) < 1
    void dt
    this.benchLastT = absT
    // who goes on in the next moments (the stream is known ahead): he gets up and walks to the door
    // (`far`: the men who have a longer way to go than that start sooner)
    const soon = new Set<string>(), far = new Set<string>()
    if (live && this.timeline) for (const [men, s] of [[soon, GO_S.near], [far, GO_S.far]] as const) {
      const s2 = this.timeline.sampleAt(absT + CLIMB.leadS + s)
      for (const id of [...(s2?.homeIds ?? []), ...(s2?.awayIds ?? [])]) if (id && !onIce.has(id as string)) men.add(id as string)
    }
    const boxed = this.benchPens.filter(p => absT >= p.t && (absT < p.end || crossing(p, absT)) && !onIce.has(p.id))
    const now = performance.now()
    const share = QUALITY_LADDER[this.quality]!.bench
    let budget = Math.ceil(BENCH_BUDGET * share)
    const waiting: BenchFig[] = []
    // (when half the bench is on its way at once each man is posed every second picture: the first of them took all the turns)
    const onWay = [...this.bench.home.skaters, ...this.bench.away.skaters].filter((f) => f.move && f.rig.visible).length > 0.7 * budget ? 24 : 12
    let seat = 0
    this.benchTurn++
    for (const team of ['home', 'away'] as const) {
      const b = this.bench[team]
      const inBox = boxed.filter(p => p.side === team)
      const door = PENALTY_BOX[team]
      const incoming = (team === 'home' ? this.homePoses : this.awayPoses).some(p =>
        p.mode === 'departing' && p.playerId && this.penaltyFor(p.playerId, absT) && Math.hypot(p.worldX.pos - door.x, p.worldZ.pos - door.z) < 13)
      this.arena.setBoxDoor(team, incoming ? 1 : this.benchPens.reduce((open, p) => {
        if (p.side !== team) return open
        const dt = absT - p.end
        const start = p.early ? 0 : -0.8
        return Math.max(open, Math.min(1, (dt - start) * 3, (start + 2.3 - dt) * 3))
      }, 0))
      const off = this.dressed[team].skaters.filter((id) => !onIce.has(id))
      const before = b.skaters.map((f) => f.id)
      const next = assignBench(this.attempt ? before : before.slice(0, BENCH_SKATERS_PER_TEAM), off)
      while (next.length < before.length) next.push(null)
      const spots = benchSpots(team, !!this.attempt)
      next.forEach((id, i) => {
        const f = b.skaters[i]!
        const stay = inBox.find(p => p.id === id)
        const spot = id === null ? null : stay ? boxSpot(team, stay.seat) : (spots[i] ?? null)
        const fresh = id !== null && (before[i] !== id || (f.spot !== null && spot !== null && f.spot.z * spot.z < 0))
        if (fresh && f.spot && f.spot.z < 0) delete f.lookS
        this.placeBench(f, id, spot, id === null ? null : this.numberOf(id))
        if (!f.spot) return
        if (fresh || this.attempt) {
          f.pos = { x: f.spot.x, z: f.spot.z }
          f.walk = null
          if (live && f.spot.z < 0) f.boxAt = absT
          else delete f.boxAt
          // just off the ice: down from the door and along to his seat
          if (live && f.spot.z > 0) {
            const d = this.benchDoor(team, f)
            f.walk = { fx: d.x, fz: d.z, tx: f.spot.x, tz: f.spot.z, t0: absT, dur: benchWalkS(d.x, d.z, f.spot.x, f.spot.z) }
            f.pos = { x: d.x, z: d.z }
          }
        }
        // going on soon: up and to the door
        if (live && id !== null && (soon.has(id) || far.has(id)) && f.spot.z > 0 && !f.walk && Math.hypot(f.pos.x - f.spot.x, f.pos.z - f.spot.z) < 0.1) {
          // (each to a place of his own along the boards: they climbed over out of one heap)
          // (and over the boards near where he is, not all of them at the door)
          const door = BENCH_GATE[team].x, d = { x: doorSpot(Math.max(door - GO_S.along, Math.min(door + GO_S.along, f.pos.x)), this.goingOver(team, absT).concat(this.goingOff(team === 'home' ? this.homePoses : this.awayPoses)), PASS_FT), z: BENCH_Z - 0.6 }
          const dur = Math.min(GO_S.far - 0.3, benchWalkS(f.pos.x, f.pos.z, d.x, d.z))
          if (soon.has(id) || dur > GO_S.near - 0.3) {
            this.goSpot.set(id, { team, x: d.x, t: absT, s: soon.has(id) ? GO_S.near : GO_S.far })
            f.walk = { fx: f.pos.x, fz: f.pos.z, tx: d.x, tz: d.z, t0: absT, dur }
          }
        }
        if (!live && f.walk) {
          f.walk = null
          f.pos = { x: f.spot.x, z: f.spot.z }
        }
      })
      // the backup: the dressed goalie not in net (an unnamed one when only one dressed)
      if (this.attempt && b.goalie) this.placeBench(b.goalie, null, null, null)
      else if (b.goalie) {
        const g = this.dressed[team].goalies.find((id) => !onIce.has(id)) ?? `backup:${team}`
        this.placeBench(b.goalie, g, benchGoalieSpot(team), this.numberOf(g))
        if (b.goalie.spot) b.goalie.pos = { x: b.goalie.spot.x, z: b.goalie.spot.z }
      }
      if (this.attempt && b.coach) this.placeBench(b.coach, null, null, null)
      else if (b.coach) {
        this.placeBench(b.coach, this.coachAt(team, 0), benchCoachSpot(team), null)
        if (b.coach.spot) b.coach.pos = { x: b.coach.spot.x, z: b.coach.spot.z }
      }
      b.assistants.forEach((a, k) => {
        if (this.attempt) return this.placeBench(a, null, null, null)
        this.placeBench(a, this.coachAt(team, k + 1), benchAssistantSpot(team, k), null)
        if (a.spot) a.pos = { x: a.spot.x, z: a.spot.z }
      })
      // the bench's mood: a goal for (on their feet), against (heads down)
      let teamMood: BenchMood = 'calm'
      let teamMoodT = 0
      for (const g of this.benchGoals) {
        if (absT < g.t || absT > g.t + (g.side === team ? 10.5 : 12)) continue
        teamMood = g.side === team ? 'celebrate' : 'slump'
        teamMoodT = absT - g.t
      }
      const goals = teamMood === 'calm' ? [] : this.benchGoals.map((g) => ({ t: g.t, ours: g.side === team }))
      const seated = b.skaters.filter((f) => f.shown && f.spot && f.spot.pose === 'seated' && f.spot.z > 0 && f.id)
      const variants = seatVariants(seated.map((f) => ({ x: f.spot!.x, id: f.id! })))
      // each man his own celebration / dejected look, never his neighbour's (owner reel 2026-11)
      const men = b.skaters.filter((f) => f.shown && f.spot && f.spot.z > 0 && f.id).map((f) => ({ x: f.spot!.x, id: f.id! }))
      const cellys = teamMood === 'celebrate' ? benchCellys(b.skaters.filter((f) => f.shown && f.spot && f.spot.z > 0 && f.id).map((f) => ({ x: f.spot!.x, id: f.id!, at: f.spot!.pose === 'standing' }))) : null
      const dejected = teamMood === 'slump' ? benchVariety(men, DEJECTEDS, '#down') : null
      // the scorer's team coming off past the bench: the men there put a fist out over the boards
      const passing = teamMood === 'celebrate' ? this.benchPassers(team) : []
      // what each man does while nothing happens (benchIdle.ts); his hands are free when his stick is on the boards
      // (nobody of theirs in the picture: nothing to work out)
      const idles: Map<string, BenchIdle> | null = this.benchLife && [...b.skaters, b.goalie].some((f) => f?.shown && f.rig.visible)
        ? benchIdles([...b.skaters, b.goalie].filter((f): f is BenchFig => !!f && f.shown && !!f.spot && f.spot.z > 0 && !f.walk && !!f.id)
          .map((f) => ({ x: f.pos.x, id: f.id!, free: f.spot!.pose === 'seated' && !f.rig.goalie && f.look?.hand === 'L' })), absT)
        : null
      const standAt = b.skaters.filter((f) => f.shown && f.spot && f.spot.pose === 'standing' && f.spot.z > 0).map((f) => f.pos.x)
      for (const f of [...b.skaters, b.goalie, b.coach, ...b.assistants]) {
        seat++ // (his own turn, whoever else has nothing to do this frame)
        if (!f || !f.shown || !f.spot || !f.id) continue
        // (everyone but the coaches sees it a moment of his own after it happens)
        const { mood, t: moodT } = f.spot.pose === 'coach' ? { mood: teamMood, t: teamMoodT } : manMood(goals, f.id, absT)
        // walking: on his feet, facing the way he goes
        let x = f.pos.x
        let z = f.pos.z
        let walking = false
        let heading = f.spot.heading
        if (f.walk) {
          const w = f.walk
          const u = Math.max(0, Math.min(1, (absT - w.t0) / w.dur))
          const k = benchWalkAt(u)
          x = w.fx + (w.tx - w.fx) * k
          z = w.fz + (w.tz - w.fz) * k
          heading = Math.atan2(w.tx - w.fx, w.tz - w.fz)
          walking = true
          if (u >= 1) {
            // at his seat: sit; at the door: wait there until he is on the ice
            f.walk = Math.hypot(w.tx - f.spot.x, w.tz - f.spot.z) < 0.1 ? null : w
            walking = f.walk !== null
            heading = walking ? Math.PI : f.spot.heading
          }
          f.pos = { x, z }
        }
        // the head eases after the puck (it used to snap to it in tenth-of-a-radian steps four times a second: the bench twitched)
        const lookRaw = wrapAngle(Math.atan2(this.puck.x - x, this.puck.z - z) - heading)
        f.lookS = f.lookS === undefined || !(dt > 0) ? lookRaw : f.lookS + wrapAngle(lookRaw - f.lookS) * Math.min(1, 1 - Math.exp(-dt / (BENCH_LOOK_TAU * (0.6 + 1.4 * benchHash(f.id)))))
        const lookYaw = f.lookS
        const act = f.act && absT >= f.act.t0 && absT <= f.act.until ? f.act : null
        if (f.act && !act && absT > f.act.until) f.act = null
        const stay = f.spot.z < 0 && inBox.find(p => p.id === f.id)
        const serving = stay && boxPose(stay, absT, lookYaw, f.boxAt === undefined ? undefined : absT - f.boxAt)
        if (serving) {
          x = serving.x
          z = serving.z
          f.pos = { x, z }
        }
        // (a seated man gets up and steps to the boards for the line going past too, where no man standing there is in his way)
        const reaches = !walking && mood === 'celebrate' && f.spot.z > 0 && (f.spot.pose === 'standing' || (f.spot.pose === 'seated' && !standAt.some((q) => Math.abs(q - f.pos.x) < SEAT_BUMP_CLEAR_FT)))
        const nearest = passing.reduce((q, w) => (Math.abs(w - f.pos.x) < Math.abs(q) ? w - f.pos.x : q), 99)
        f.bump = reaches ? stepBump(f.bump, Math.abs(nearest) < BUMP_REACH_FT ? nearest : null, absT, dt) : undefined
        const has = f.rig.goalie || f.spot.pose === 'coach' || f.spot.z < 0 || (f.spot.pose === 'standing' && !walking) ? null : stickHand(f.id)
        const bare: BenchLook = serving ? serving.look : walking
          ? { clip: 'bench_standup', at: 1.33, dy: 0, lean: 0.12, yaw: 0, headYaw: 0, headPitch: 0.05, stick: 'none', standing: true, arms: { L: hang(Math.sin((x + z) * 1.9)), R: hang(-Math.sin((x + z) * 1.9)) } }
          : benchLook(f.spot.pose, variants.get(f.id) ?? 0, f.spot.z < 0 ? (mood === 'slump' ? 'slump' : 'calm') : mood, f.id, lookYaw, act ? absT - act.t0 : f.spot.pose === 'coach' && mood === 'calm' ? absT : moodT, act?.kind ?? null, {
            ...(cellys?.has(f.id) ? { celly: cellys.get(f.id)! } : {}),
            ...(dejected?.has(f.id) ? { dejected: dejected.get(f.id)! } : {}),
            bump: f.bump !== undefined,
            bumpDx: f.bump?.dx ?? 0,
          })
        // (he has his stick with him wherever he goes: it was gone from the moment he got up)
        const look = !has || serving ? bare : walking ? { ...bare, stick: 'held' as const, hand: has, arms: { ...bare.arms!, [has]: CARRIED, up: has } } : withStick(bare, has)
        // on his feet at a seat: a stride out from the bench (not inside it); reaching over the boards: up at them
        if (look.standing && !walking && f.spot.pose === 'seated' && f.spot.z > 0) z = look.reach ? BENCH_STAND_Z : f.spot.z - 1.0
        if (look.reach && f.bump && !has) look.reach.hand = f.bump.hand
        // (whatever he does next he goes over to from how he was drawn last: benchMoves.ts. At the door he turns to the ice, and a line change may have him sit another way)
        const doing = serving ? 'box' : walking ? (f.walk && absT - f.walk.t0 >= f.walk.dur ? 'door' : 'walk') : `${act?.kind ?? (mood === 'calm' ? `calm${variants.get(f.id) ?? ''}` : mood)}|${look.reach ? look.reach.hand : cellys?.get(f.id) ?? dejected?.get(f.id) ?? ''}`
        if (doing !== f.doing) {
          const lively = mood === 'celebrate' || act !== null
          f.move = live && dt > 0 && f.doing !== undefined && f.doing !== 'box' && !serving && f.posed !== '' && f.rig.visible && f.spot.pose !== 'coach' && !f.rig.goalie ? { from: hold(f.rig), t0: absT, up: lively, ...(doing === 'walk' ? { off: true } : {}) } : undefined
          f.doing = doing
        } else if (f.move && (!live || absT < f.move.t0 || moveAt(f.move, absT).done)) f.move = undefined
        // (he turns after the play in his own time)
        f.turn = f.spot.pose === 'standing' && f.spot.z > 0 && !walking ? turnAtBoards(f.turn, look.yaw, lookYaw, mood === 'calm', dt) : undefined
        const turning = f.turn !== undefined && Math.abs(f.turn.v) > 0.05
        if (f.turn) look.yaw = f.turn.at
        f.look = look
        // (aimed, not turned on top of the frame: the seated frame bows, and every head hung at the same angle)
        const idle = !this.benchLife || !f.rig.visible ? undefined : f.spot.pose === 'coach' ? { kind: 'play', w: 0, toward: 1 } as const : idles?.get(f.id)
        const want = mood === 'calm' && !act && !walking && !serving && f.spot.z > 0 && idle
          ? idleFace(f.id, idle, lookYaw, Math.hypot(this.puck.x - x, this.puck.z - z), look.yaw, Math.cos(f.spot.heading) >= 0 ? 1 : -1, absT)
          : null
        const face = f.face = want ? easeFace(f.face, want, idle?.kind === 'drink' ? idle.w : 0, dt) : null
        f.sip = face && face.sip > 0.01 ? face.sip : 0
        const seatHeading = heading
        heading += look.yaw
        // (a man out of the picture keeps his pose, unless he is doing something else altogether: no need to describe it first)
        const same = !serving && !walking && f.posed !== '' && f.posedAs?.clip === look.clip && f.posedAs.stick === look.stick
        if (same && !f.rig.visible) continue
        // (still looking for his way: he waits as he is)
        if (f.move?.quest && !f.move.way) { f.move.t0 = absT; if (f.walk && doing === 'walk') f.walk.t0 = absT; waiting.push(f); continue }
        const key = `${look.clip}|${look.at.toFixed(2)}|${look.lean.toFixed(2)}|${heading.toFixed(2)}|${look.headYaw.toFixed(2)}|${look.headPitch.toFixed(2)}|${look.stick}|${x.toFixed(2)}|${z.toFixed(2)}|${look.dy.toFixed(2)}|${face ? `${face.yaw.toFixed(2)},${face.pitch.toFixed(2)},${f.sip.toFixed(2)}` : ''}|${look.reach ? `${look.reach.hand}${look.reach.dx.toFixed(1)}` : ''}|${look.arms ? armsKey(look.arms) : ''}`
        if (key === f.posed && !f.move) continue
        const structural = !same
        const moving = turning || f.move !== undefined || mood !== 'calm' || act !== null || (serving && f.boxAt !== undefined && absT >= f.boxAt && absT - f.boxAt < 3.5)
        // the head follows the play a few times a second, and only on screen
        if (!structural && now - f.posedWall < (f.move ? onWay : moving ? 33 : 50)) continue
        // ...and only so many men a frame, in turn: on wall time alone a slow frame posed the whole bench, which made
        // the next one slower still (it was 10 ms of a 27 ms frame)
        const turns = Math.round((manShare(this.camera.position.distanceTo(this.benchV.set(x, f.spot.y + 3, z)), this.camera.fov) < BENCH_FAR_SHARE ? BENCH_TURNS_FAR : BENCH_TURNS) / share)
        if (!structural && (budget <= 0 || ((this.benchTurn + seat) % turns !== 0 && !moving))) continue
        budget--
        f.posed = key
        f.posedAs = { clip: look.clip, stick: look.stick }
        f.headAt = { x, y: f.spot.y + look.dy + (look.standing ? 5.6 : 4.4), z }
        this.poseBench(f, f.spot, look, x, z, heading, face ? { ...face, yaw: face.yaw + seatHeading } : null, absT)
      }
    }
    // the ways of those who wait, first of all of whoever has to go on: as many steps as the posing left time for
    waiting.sort((a, b) => Number(!!b.move!.off) - Number(!!a.move!.off))
    for (let n = Math.max(waiting[0]?.move?.off ? 3 : 1, Math.min(4, Math.floor(budget / 2))); n > 0 && waiting.length; n--) {
      const m = waiting[0]!.move!
      seek(m, absT)
      if (m.way) waiting.shift()
    }
    this.placeSips()
    for (const [rig, c] of this.coachHairs) if (rig === this.guest?.fig.rig) c.hair.visible = false /* (tonight he is another man, with hair of his own) */; else c.shell.visible = !(c.hair.visible = manShare(this.camera.position.distanceTo(rig.root.position), this.camera.fov) > COACH_HAIR_SHARE) && !c.bare
  }

  /** Whether a man posed looks for his arms' whole way there and then: in a test. In a match he waits for his turns (`waiting` in updateBench). */
  private benchPlans = 0

  private readonly benchScale = new THREE.Vector3(1, 1, 1)

  /** Where along the boards the team's men skating off past the bench are (x), for the fist bumps. */
  /**
   * After a goal the scoring line goes along its bench (agentSim celebration) and the men there put a glove out
   * over the boards (benchLook bump). Here each skater going past puts his free hand - the bottom one, off the
   * stick - out along the row of those gloves, so they meet: a real tap, not two men waving past each other.
   * The top hand keeps the stick. The man has to be close to the boards and level with a glove. The arm is on
   * springs (tapArms): taken to the nearest glove outright it changed gloves in one frame at every man he passed.
   */
  private gloveTaps(absT: number, dt: number): void {
    if (!this.bench || !this.gloveTap) return
    for (const team of ['home', 'away'] as const) {
      const lap = this.benchGoals.some((g) => g.side === team && absT >= g.t && absT - g.t < GOAL_LAP_WINDOW_S)
      const figs = lap ? this.bench[team].skaters.filter((f) => f.shown && f.look?.reach && f.rig.visible) : []
      for (const p of team === 'home' ? this.homePoses : this.awayPoses) {
        const h = p.rig.rightHanded ? 'R' : 'L'
        const o = h === 'L' ? 'R' : 'L'
        const who = `${p.playerId}${h}`
        let arm = this.tapArms.get(p)
        if (arm && (arm.who !== who || !p.rig.visible)) { this.tapArms.delete(p); arm = undefined }
        if (!arm && !figs.length) continue
        if (!p.rig.visible || p.rig.goalie || p.official) continue
        // his bottom hand, only if it is the one on the bench side (the top hand holds the stick)
        const sh = this.nfV.setFromMatrixPosition(p.rig.bones[`upperarm_${h}`].matrixWorld)
        const sx = sh.x, sy = sh.y, sz = sh.z
        const oz = this.nfV2.setFromMatrixPosition(p.rig.bones[`upperarm_${o}`].matrixWorld).z
        let near = 0, sum = 0, gx = 0, gy = 0, gz = 0
        if (figs.length && p.rig.bones.stick.scale.x > 0.5 && p.worldZ.pos >= RINK_HALF_W - GLOVE_TAP.offFt && sz >= oz) {
          for (const f of figs) {
            const d = Math.abs(f.pos.x - p.worldX.pos)
            if (d >= GLOVE_TAP.alongFt) continue
            // (meet a little on his side of the boards, at the height his arm gets to; glove to glove, not wrist to
            // wrist: his wrist stops a glove's length short of the other man's)
            const g = this.nfV2.setFromMatrixPosition(f.rig.bones[`hand_${f.look!.reach!.hand}`].matrixWorld)
            g.z = Math.min(g.z, RINK_HALF_W - 0.25)
            g.y = Math.min(g.y, GLOVE_TAP.maxY)
            const bl = Math.hypot(sx - g.x, sy - g.y, sz - g.z)
            const k = bl > GLOVE_TAP.gloveFt ? GLOVE_TAP.gloveFt / bl : 0
            const u = 1 - d / GLOVE_TAP.alongFt
            const w = u * u * (3 - 2 * u)
            near = Math.max(near, w)
            sum += w
            // (where it is from his shoulder: the arm travels with him, along the row of gloves)
            gx += w * (g.x + (sx - g.x) * k - sx)
            gy += w * (g.y + (sy - g.y) * k - sy)
            gz += w * (g.z + (sz - g.z) * k - sz)
          }
        }
        if (!arm) {
          if (sum <= 0) continue
          this.tapArms.set(p, (arm = { who, w: [0, 0], x: [gx / sum, 0], y: [gy / sum, 0], z: [gz / sum, 0] }))
        }
        if (sum > 0) {
          followSpring(arm.x, gx / sum, GLOVE_TAP.alongHL, dt)
          followSpring(arm.y, gy / sum, GLOVE_TAP.alongHL, dt)
          followSpring(arm.z, gz / sum, GLOVE_TAP.alongHL, dt)
        }
        // (with a row of men in reach the arm stays out; it comes in and goes out once, not at every glove)
        followSpring(arm.w, near, GLOVE_TAP.outHL, dt)
        if (sum <= 0 && arm.w[0] < 0.002) { this.tapArms.delete(p); continue }
        const w = Math.max(0, Math.min(1, arm.w[0]))
        // (the hand's place is eased, never the joints' turns: hold to reach is nearly half a turn and flips over)
        const hand = p.rig.bones[`hand_${h}`]
        const now = new THREE.Vector3().setFromMatrixPosition(hand.matrixWorld)
        // (the reach puts the palm on its mark, not the wrist: aimed at where the wrist is, it moved him half a foot)
        p.rig.reachHand(h, now)
        now.multiplyScalar(2).sub(this.nfV.setFromMatrixPosition(hand.matrixWorld))
        p.rig.reachHand(h, new THREE.Vector3(sx + arm.x[0], sy + arm.y[0], sz + arm.z[0]).lerp(now, 1 - w))
        p.rig.place(h, w)
      }
    }
  }
  /** The arm each man of the scoring line holds out along the bench (from his shoulder, world ft), and how far out it is. */
  private readonly tapArms = new Map<PlayerPose, { who: string; w: Spring; x: Spring; y: Spring; z: Spring }>()

  private benchPassers(team: 'home' | 'away'): number[] {
    const poses = team === 'home' ? this.homePoses : this.awayPoses
    // (a man going off for his change, or the scoring five skating past the bench after a goal)
    return poses.filter((p) => p.rig.visible && (p.mode === 'departing' || p.mode === 'play') && p.worldZ.pos > RINK_HALF_W - 5.5).map((p) => p.worldX.pos)
  }

  /** Water bottles on the dasher ledge in front of each bench (static). */
  private buildBenchProps(): void {
    const bottle = lightBottleGeometry()
    const xs = BENCH_BOTTLES
    /** ...and in the penalty boxes, on the ledge beside each seat. */
    const boxed = [-12.2, -6.1, 6.1, 12.2]
    const bottles = new THREE.InstancedMesh(bottle, bottleMaterial(), xs.length * 2 + boxed.length)
    let n = 0
    for (const team of ['home', 'away'] as const) {
      const s = team === 'home' ? 1 : -1
      for (const o of xs) {
        this.benchMat.makeTranslation(BENCH_CX[team] + o * s, 3.62, RINK_HALF_W + 0.58)
        bottles.setMatrixAt(n++, this.benchMat)
      }
    }
    for (const x of boxed) bottles.setMatrixAt(n++, this.benchMat.makeTranslation(x, 3.62, -(RINK_HALF_W + 0.58)))
    bottles.name = 'bench-bottles'
    this.scene.add(bottles)
    this.sips = new THREE.InstancedMesh(bottle, bottles.material, 8)
    this.sips.count = 0
    this.sips.visible = false
    this.sips.frustumCulled = false
    this.scene.add(this.sips)
    // ...and one on top of each net, the goalie's own, in its holder
    const his = bottleGeometry(), black = new THREE.MeshStandardMaterial({ color: 0x15181b, roughness: 0.55, side: THREE.DoubleSide })
    const holder = mergeGeometries(holderGeometry(NET_BOTTLE.back, 4 - 4.05).map((g) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q }))!
    this.netBottles = [0, 1].map(() => new THREE.Mesh(his, bottleMaterial()))
    for (const [i, b] of this.netBottles.entries()) {
      b.name = 'net-bottle'
      b.castShadow = true
      const cup = new THREE.Mesh(holder, black)
      cup.name = 'net-bottle-holder'
      cup.position.set((i ? 1 : -1) * (NET_X + NET_BOTTLE.back), 4.05, 0)
      if (!i) cup.rotation.y = Math.PI
      this.scene.add(b, cup)
    }
    this.jet = new THREE.Mesh(jetGeometry(), new THREE.MeshStandardMaterial({ color: 0xdfeefc, roughness: 0.08, transparent: true, opacity: 0.62, emissive: 0x8fb0c8, emissiveIntensity: 0.18, depthWrite: false }))
    this.jet.visible = false
    this.jet.frustumCulled = false
    this.scene.add(this.jet)
    this.restBottles()
  }

  /** A sweater number, as the on-ice rigs paint it (an unnamed backup takes a free goalie number). */
  /** Each side's men in the stream (setEventStream): for the stand-in numbers. */
  private readonly streamIds: Record<'home' | 'away', string[]> = { home: [], away: [] }
  /**
   * Stand-in sweater numbers for the men whose labels carry none (owner reel 2026-11:
   * every rig wore a stand-in until the watched game carried the real numbers). The
   * id hash, unique within the team and clear of the numbers his teammates really wear.
   */
  private assignFallbackNumbers(): void {
    this.teamNumbers.clear()
    for (const side of ['home', 'away'] as const) {
      const ids = this.streamIds[side]
      const used = new Set<number>()
      for (const id of ids) { const n = this.labels[id]?.number; if (n !== undefined) used.add(n) }
      for (const id of ids) {
        if (this.labels[id]?.number !== undefined) continue
        let n = jerseyNumber(id)
        while (used.has(n)) n = (n % 99) + 1
        used.add(n)
        this.teamNumbers.set(id, n)
      }
    }
  }

  private numberOf(id: string): number {
    if (id.startsWith('backup:')) {
      const team = id.slice(7) as 'home' | 'away'
      const used = new Set([...this.dressed[team].skaters, ...this.dressed[team].goalies].map((x) => this.labels[x]?.number ?? this.teamNumbers.get(x)))
      return [31, 35, 30, 1, 33, 29].find((n) => !used.has(n)) ?? 31
    }
    return this.labels[id]?.number ?? this.teamNumbers.get(id) ?? jerseyNumber(id)
  }

  /** The bench figure (on the bench or in the box) of one man, when he is drawn there. */
  private benchFigOf(id: string): BenchFig | null {
    return this.benchFigs().find((f) => f.id === id && f.shown) ?? null
  }

  private allPoses(): PlayerPose[] {
    return [
      ...this.homePoses,
      ...this.awayPoses,
      ...(this.homeGoaliePose ? [this.homeGoaliePose] : []),
      ...(this.awayGoaliePose ? [this.awayGoaliePose] : []),
    ]
  }

  /** The linesman's stripes (his own atlas cell; repainted with the kits). */
  private paintOfficial(): void {
    if (this.linesman2) this.paintOfficialPose(this.linesman2)
    if (this.linesman) this.paintOfficialPose(this.linesman)
  }

  private paintOfficialPose(l: PlayerPose): void {
    if (this.ownerPainter && this.ownerAtlas && this.owner) {
      this.ownerPainter.paintOfficial(this.ownerAtlas, l.rig.slot, OFFICIAL_KIT, undefined, l.rig.mesh.skeleton instanceof FollowSkeleton ? 1.2 : 1) // (his collar is wider on the new body)
      this.ownerAtlasUp?.mark(slotRect(this.ownerAtlas, l.rig.slot))
      this.ownerAtlasDirty = true
      return
    }
    l.rig.kit = OFFICIAL_KIT
    l.rig.recolor()
    paintOfficialSlot(this.atlasCanvas, l.rig.slot, OFFICIAL_KIT)
    this.atlasUp?.mark(slotRect(this.atlasCanvas, l.rig.slot))
    this.atlasDirty = true
  }

  /** Every official on the ice tonight (the two linesmen and the two referees), built or not. */
  private officials(): PlayerPose[] {
    return [this.linesman, this.linesman2, ...this.referees].filter((p): p is PlayerPose => p !== null)
  }

  /**
   * The crew (officials.ts): two linesmen on their blue lines, two referees deep at the goal line and trailing,
   * all on the boards and out of the traffic. The linesman of the dot's half skates in as the set begins, squares
   * up beside the dot, drops the puck on the drop and backs out; the others stand off the circle. Skated through
   * updatePose (springs, stride, skate heading) like everyone else; each turns his head after the puck.
   */
  /** The hats of a hat trick (render2d/hats.ts, hatRain.ts). */
  private readonly hatRain = new HatRain()
  private hatNight: HatNight | null = null
  private hatClubs = ''
  private updateHats(absT: number): void {
    const tl = this.timeline
    if (this.pre || !tl || !this.nightStream) return this.hatRain.update(null, absT)
    if (!this.hatNight) {
      const home = new Set(this.streamIds.home)
      this.hatNight = new HatNight(this.nightStream, (id) => home.has(id), (t) => {
        const s = tl.sampleAt(t)
        return s ? [...s.home, ...s.away, s.homeGoalie, s.awayGoalie].map((m) => ({ x: normXtoWorld(m.x), z: normYtoWorld(m.y) })) : []
      })
    }
    // (another tape than the last: its hats do not stay on this one's ice)
    if (this.hatNight.tricks.length === 0) return this.hatRain.update(null, absT)
    const c = this.arenaColours()
    const clubs = [c.home, c.homeAccent, ...(c.homeClub ?? []), '/', c.away, c.awayAccent, ...(c.awayClub ?? [])].join()
    if (clubs !== this.hatClubs) {
      this.hatClubs = clubs
      const own = (a: number, b: number | undefined, more: readonly number[] = []): number[] => [...new Set([a, ...(b === undefined ? [] : [b]), ...more])]
      this.hatRain.setClubs(own(c.home, c.homeAccent, c.homeClub), own(c.away, c.awayAccent, c.awayClub))
    }
    this.hatNight.ready(absT)
    this.hatRain.update(this.hatNight.at(absT), absT)
  }
  /** The picture is of the hats coming down (a highlight's last part): the director's own shot of it, whatever camera is chosen. */
  private hatsView: { end: 1 | -1; few: boolean; from: number } | null = null
  showHats(on: boolean): void {
    if (!on && !this.hatsView) return
    if (on) this.updateHats(this.clockPos)
    const night = on ? this.hatNight?.tricks[0] : undefined
    this.hatsView = night ? { end: night.end, few: !night.home, from: night.at + HATS_VIEW_S } : null
    this.snapCameraSprings()
  }

  private updateOfficials(absT: number, dt: number, simDt: number, puckWx: number, puckWz: number): void {
    const crew = this.officials()
    if (!crew.length) return
    if (this.pre) {
      const on = this.pre.partAt(absT).officials
      for (const o of crew) o.rig.visible = on
      if (!on) return
    }
    // a seek / load (dt 0): drop whatever they were doing (a paused drop would resume at the new time)
    if (dt === 0) {
      for (const l of crew) l.layer?.clear()
      this.foHeld = -1
    }
    const fight = this.fightOfficials(absT)
    // the faceoff being worked: the next drop from its whistle on (the linesman takes the puck to the dot in the
    // dead time - from 2.2 s before the set he skated 60 ft and was still short of the dot at the drop), or the
    // one just dropped
    let f: (typeof this.faceoffs)[number] | null = null
    for (const x of this.faceoffs) {
      if (x.t + 1.6 < absT) continue
      // (before the game he stands at centre ice from the start of the ceremony: setting off as the teams broke from their lines he
      // gave way to every one of them, and raced in with both centres already bent)
      if (this.pre || Math.min(x.set - 2.2, Math.max(x.deadFrom ?? -Infinity, x.set - 9)) <= absT) f = x
      break
    }
    // ...dropped by the linesman nearer the dot when it came up (kept for that faceoff)
    let dropper: PlayerPose | null = null
    if (f) {
      dropper = this.dropperFor.get(f.t) ?? null
      if (!dropper) {
        const ls = [this.linesman, this.linesman2].filter((p): p is PlayerPose => p !== null && p.rig.visible)
        ls.sort((a, b) => Math.hypot(a.worldX.pos - f!.x, a.worldZ.pos - f!.z) - Math.hypot(b.worldX.pos - f!.x, b.worldZ.pos - f!.z))
        dropper = ls[0] ?? this.linesman
        if (dropper) this.dropperFor.set(f.t, dropper)
      }
    }
    // (he reads the play: he sets off for where the puck is going, so he can glide there; not across a whistle)
    const live = this.deadAt(absT) === null
    const soon = live && this.deadAt(absT + PACE.aheadS) === null ? this.timeline?.sampleAt(absT + PACE.aheadS)?.puck : undefined
    this.crewPuckX = readZone(dt > 0 ? this.crewPuckX : 0, soon ? normXtoWorld(soon.x) : puckWx)
    const spots = officialSpots(this.crewPuckX, f ? { x: f.x, z: f.z } : null)
    // (everyone on the ice to keep clear of: the skaters standing, and anyone lying there)
    const bodies: Array<{ x: number; z: number }> = []
    const lying: Array<{ x: number; z: number }> = []
    const movers: Ahead[] = []
    for (const p of [...this.homePoses, ...this.awayPoses]) {
      if (!p.rig.visible || p.mode === 'idle') continue
      const ly = lyingPoints(p.rig)
      if (ly.length) lying.push(...ly)
      else {
        bodies.push({ x: p.worldX.pos + p.vx * 0.3, z: p.worldZ.pos + p.vz * 0.3 })
        movers.push(lookAhead(this.benchWay(p) ?? this.withPath(p)))
      }
    }
    // (and off the puck, where it is going; not before it is dropped: on the opening dot it held the man about to drop it off his place)
    if (live && !(f && absT < f.t)) {
      const to = [0.3, 0.6, 0.9, 1.2, 1.5].flatMap((t) => { const q = this.timeline?.sampleAt(absT + t)?.puck; return q ? [{ t, x: normXtoWorld(q.x), z: normYtoWorld(q.y) }] : [] })
      movers.push(lookAhead({ x: puckWx, z: puckWz, vx: 0, vz: 0, path: to }, CREW_WAY.puckFt, 3, 0.5))
    }
    // (the benches changing, and for a moment after: nobody off the puck stands in front of them)
    const benches: number[] = []
    for (const team of ['home', 'away'] as const) {
      const gate = BENCH_GATE[team], men = team === 'home' ? this.homePoses : this.awayPoses
      const busy = this.goingOver(team, absT).length > 0 || men.some((p) => p.rig.visible && (p.climb || (p.mode === 'departing' && p.worldZ.pos > RINK_HALF_W - 14 && Math.abs(p.worldX.pos - gate.x) < 20)))
      if (busy) this.benchBusy[team] = absT
      const since = absT - this.benchBusy[team]
      if (since >= 0 && since < BENCH_CLEAR.holdS) benches.push(gate.x)
    }
    const taken: Array<{ x: number; z: number }> = [], lane = this.goalEndAt(absT)
    const fp = fight ? this.fightPair(absT) : null
    // Just after a drop at a dot off the middle the two linesmen trade sides if the one who dropped it works the
    // other boards: he takes the boards by the dot and the other crosses the neutral zone (the dropper used to
    // skate back across the end zone through the players). (L1 works -z, L2 +z.)
    if (f && absT > f.t && this.lineSwapFor !== f.t && this.linesman && this.linesman2 && dropper && !fight) {
      this.lineSwapFor = f.t
      const dropperRole = (dropper === this.linesman) !== this.lineSwap ? 'L1' : 'L2'
      if (Math.abs(f.z) > 10 && (f.z > 0) === (dropperRole === 'L1')) this.lineSwap = !this.lineSwap
    }
    const [l1p, l2p] = this.lineSwap ? [this.linesman2, this.linesman] : [this.linesman, this.linesman2]
    // a scrum: the nearer linesman steps in
    const scrum = fight ? null : this.scrumNow()
    let scrumLines: PlayerPose | null = null
    if (scrum) {
      // (the nearer of the two: a scrum is 2-3 s long, the far man never got there; the one taking the puck to the
      // dot breaks it up first - the dot is by the net anyway after a freeze)
      const ls = [this.linesman, this.linesman2].filter((p): p is PlayerPose => p !== null && p.rig.visible)
      ls.sort((a, b) => Math.hypot(a.worldX.pos - scrum.sc.x, a.worldZ.pos - scrum.sc.z) - Math.hypot(b.worldX.pos - scrum.sc.x, b.worldZ.pos - scrum.sc.z))
      scrumLines = ls[0] ?? null
    }
    const roles: Array<[PlayerPose | null, OfficialRole]> = [[l1p, 'L1'], [l2p, 'L2'], [this.referees[0] ?? null, 'R1'], [this.referees[1] ?? null, 'R2']]
    const call = fight ? null : this.calls.find(c => absT >= c.t && absT - c.t < signalDuration(c)) ?? null
    const at = call && this.timeline?.sampleAt((call.whistle ?? call.t) - 0.05)?.puck
    const gx = call?.end ? call.end * NET_X : at ? normXtoWorld(at.x) : puckWx
    const gz = call?.end ? 0 : at ? normYtoWorld(at.y) : puckWz
    const liveSpots = call ? officialSpots(gx, null) : spots
    if (call !== this.call || dt === 0) {
      this.call = call
      this.callFacing = null
      this.crewRoom.clear()
      const distance = (p: PlayerPose): number => {
        const sp = liveSpots[roles.find(([man]) => man === p)![1]]
        return dt > 0 && p.rig.visible ? callerCost(call!.kind, p.worldX.pos, p.worldZ.pos, gx, gz) : callerCost(call!.kind, sp.x, sp.z, gx, gz)
      }
      this.caller = call ? crew.filter(p => this.referees.includes(p) !== (call.kind === 'line'))
        .sort((a, b) => distance(a) - distance(b))[0] ?? null : null
      // (a penalty: where he stops for it, and the way he turns, known before anybody else is sent anywhere and the lens picks its side)
      const him = call?.kind === 'penalty' ? this.caller : null
      if (him) {
        const own = liveSpots[roles.find(([man]) => man === him)![1]]
        const stop = clearSpot(dt > 0 && him.rig.visible ? signalStop({ x: him.worldX.pos, z: him.worldZ.pos }, him.vx, him.vz) : own, bodies, lying)
        this.crewRoom.set(him, stop)
        const o = call!.offender ? this.allPoses().find((p) => p.playerId === call!.offender && p.rig.visible) : undefined
        this.callFacing = this.callTurn(stop.x, stop.z, o?.worldX.pos ?? gx, o?.worldZ.pos ?? gz)
      }
    }
    // (the box doors somebody is on his way to, and how far he still has to go)
    const doors: Array<{ x: number; left: number }> = []
    if (this.deadAt(absT) !== null) for (const team of ['home', 'away'] as const) for (const p of team === 'home' ? this.homePoses : this.awayPoses) {
      if (p.mode !== 'departing' || !p.rig.visible || p.playerId === null || !this.penaltyFor(p.playerId as string, absT)) continue
      const box = PENALTY_BOX[team]
      doors.push({ x: box.x, left: Math.hypot(p.worldX.pos - box.x, p.worldZ.pos - box.z) })
    }
    for (const [l, role] of roles) {
      if (!l) continue
      // a fight: both linesmen work it (updateFight places them); the referees hang back, on the boards
      if (fight && (role === 'L1' || role === 'L2')) continue
      if (!l.rig.visible) {
        l.rig.visible = true
        const sp0 = spots[role]
        l.worldX = snapSpring(sp0.x)
        l.worldZ = snapSpring(sp0.z)
      }
      // (arms at rest whenever nothing else is playing - never on top of the drop)
      if (l.layer && l.layer.playing.length === 0) l.layer.play('official_arms')
      let tx: number
      let tz: number
      let face: number | undefined
      let bend = 0
      // (how soon he has to be there; the time a drop, a scrum or a man on him leaves him no choice)
      let inS: number | undefined
      let rest: number = PACE.restFt
      let maxV: number = PACE.top
      let wedgeIn = f !== null && l === dropper
      if (f && l === dropper && !(scrum && l === scrumLines && absT < f.set - SCRUM_DOT_S)) {
        const sd = f.z >= 0 ? 1 : -1 // stand on the dot's boards side
        tx = f.x
        tz = f.z + sd * LINESMAN.standFt
        inS = f.set - 0.4 - absT
        // (a penalty being signalled: he waits out of the picture as long as he still gets to the dot in good time)
        if (call?.kind === 'penalty' && this.caller && this.caller !== l && this.callFacing !== null && inS > Math.max(5, Math.hypot(tx - l.worldX.pos, tz - l.worldZ.pos) / 11 + 1.5)) {
          const to = clearSpot(this.roomFor(l, this.caller, { x: tx, z: tz }), bodies, lying)
          tx = to.x
          tz = to.z
          inS = ROOM_IN_S
        } else if (lane && inS > Math.max(4, Math.hypot(tx - l.worldX.pos, tz - l.worldZ.pos) / 11 + 1.5)) {
          // (nor does he wait at the centre dot while they celebrate)
          const to = clearSpot(afterGoal(role, lane, spots[role]), bodies, lying)
          tx = to.x
          tz = to.z
          inS = 2
        }
        rest = 0.3
        if (absT > f.t) {
          // the puck is down: he backs off toward the boards, on the side the puck did not go (the wingers
          // jump in on the other), round anybody coming in behind him
          const c = clearSpot({ x: f.x - Math.sign(f.dir?.x ?? 0) * 5, z: f.z + sd * 7.5 }, bodies.filter((b) => (b.z - f.z) * sd > 4), lying)
          tx = c.x
          tz = c.z
          maxV = LINESMAN.backFts
        }
        face = simFacingOf(Math.atan2(f.x - l.worldX.pos, f.z - l.worldZ.pos))
        // (bent over it only once he is there)
        const there = absT > f.t ? 1 : 1 - smoothstep01(1.5, 3, Math.hypot(tx - l.worldX.pos, tz - l.worldZ.pos))
        bend = linesmanBend(f.t, f.set, absT) * there
      } else {
        let sp: { x: number; z: number } = spots[role]
        if (fp) {
          // a referee at a fight: some way off the pair, one to each side, beyond them as the lens sees it
          const mx = (fp.h.worldX.pos + fp.a.worldX.pos) / 2
          const mz = (fp.h.worldZ.pos + fp.a.worldZ.pos) / 2
          sp = beyondThem(mx, mz, this.toFightLens(fp), role === 'R1' ? -13 : 13, 12)
        }
        // after a goal the scorer comes home along his bench and the lens stands there for him: nobody waits on that side
        if (lane) sp = afterGoal(role, lane, sp)
        // (the referee signalling a penalty is alone in his picture; a scrum, a fight and the drop come first)
        const him = call?.kind === 'penalty' && !fight && l !== this.caller && l !== scrumLines ? this.caller : null
        if (him && this.callFacing !== null) {
          sp = this.roomFor(l, him, sp)
        }
        const at = { x: l.worldX.pos, z: l.worldZ.pos }, own = lane || fp ? crewSpot(at, sp, [], doors, []) : crewSpot(at, sp, benches, doors, taken), moved = own.x !== sp.x || own.z !== sp.z
        sp = clearSpot(own, bodies, lying)
        tx = sp.x
        tz = sp.z
        if (lane || fp) inS = 2
        else if (him) inS = ROOM_IN_S
        else if (bodies.some((b) => Math.hypot(b.x - l.worldX.pos, b.z - l.worldZ.pos) < 4)) { inS = 1; rest = 0.8 }
        else if (moved) { inS = BENCH_CLEAR.inS; rest = 0.8 }
        // a scrum after the whistle: the linesman not taking the puck to the dot steps in between them
        const wedge = (role === 'L1' || role === 'L2') && scrum && l === scrumLines ? this.scrumWedge(scrum.sc, l) : null
        if (wedge) {
          wedgeIn = true
          tx = wedge.x
          tz = wedge.z
          inS = 0.8
          rest = 0.3
          face = simFacingOf(Math.atan2(wedge.cx - l.worldX.pos, wedge.cz - l.worldZ.pos))
          if (l.layer && !l.layer.playing.includes('official_separate')) l.layer.play('official_separate')
        } else if (l.layer?.playing.includes('official_separate') && !fight) l.layer.stop('official_separate')
        // a man sent off barking at him: the referee turns to him and lets him have his say
        const jm = (role === 'R1' || role === 'R2') ? this.jawFor(l) : null
        if (jm) {
          const d = Math.hypot(jm.worldX.pos - l.worldX.pos, jm.worldZ.pos - l.worldZ.pos)
          if (d > 12) {
            tx = jm.worldX.pos + ((l.worldX.pos - jm.worldX.pos) / d) * 9
            tz = jm.worldZ.pos + ((l.worldZ.pos - jm.worldZ.pos) / d) * 9
          }
          face = simFacingOf(Math.atan2(jm.worldX.pos - l.worldX.pos, jm.worldZ.pos - l.worldZ.pos))
        }
      }
      const signing = call && l === this.caller && !fight && l !== scrumLines &&
        !(l === dropper && f && absT >= f.set - 0.6)
      const eyes = this.camPreset === 'helmet' ? this.helmetId : this.dirShot?.view.cam === 'helmet' ? this.dirShot.view.who : null
      const motion = signing && signal(call, absT, eyes === (call.kind === 'line' ? LINESMAN_EYES : REF_EYES))
      const report = motion && call.kind === 'penalty' && absT - call.t > 0.86
      const offender = motion && !report && call.offender
        ? this.homePoses.find(p => p.playerId === call.offender) ?? this.awayPoses.find(p => p.playerId === call.offender)
        : null
      let aimX = report ? 0 : motion && call.name === 'offside' ? Math.sign(gx || 1) * 25 : offender?.worldX.pos ?? gx
      let aimZ = report ? -RINK_HALF_W : offender?.worldZ.pos ?? gz
      if (motion) {
        const sp = clearSpot(this.crewRoom.get(l) ?? liveSpots[role], bodies, lying)
        tx = sp.x
        tz = sp.z
        const [hx, hz] = dt ? [l.worldX.pos, l.worldZ.pos] : [tx, tz]
        if (call.kind === 'penalty') {
          const b = signFacing(hx, hz, aimX, aimZ, report === true)
          // (between the way he calls it and the way he reports it: where his close-up opens)
          if (!report) {
            this.callFacing = this.callTurn(hx, hz, aimX, aimZ)
          }
          aimX = hx + Math.sin(b) * 30
          aimZ = hz + Math.cos(b) * 30
        }
        face = simFacingOf(Math.atan2(aimX - hx, aimZ - hz))
      }
      this.lineBend.set(l, bend)
      taken.push({ x: tx, z: tz })
      // he gets there like a man on skates (officials.ts walkTo): a push, a cruise no faster than the trip asks, a glide in
      let w = this.walks.get(l)
      if (!w || dt === 0 || Math.hypot(w.x - l.worldX.pos, w.z - l.worldZ.pos) > 3) {
        w = newWalk(dt === 0 ? tx : l.worldX.pos, dt === 0 ? tz : l.worldZ.pos, l.angle)
        if (dt > 0) { w.vx = l.vx; w.vz = l.vz }
        this.walks.set(l, w)
      }
      const far = Math.hypot(tx - w.x, tz - w.z)
      this.crewGoal.set(l, { x: tx, z: tz, v: Math.min(maxV, cruiseFor(far, inS)) })
      const way = role[0] === 'R' && !motion && !fp && !wedgeIn ? refWay(w, { x: tx, z: tz }, benches) : { x: tx, z: tz }
      walkTo(w, way.x, way.z, Math.min(maxV, cruiseFor(far, inS)), inS !== undefined && inS < 2.5, rest, simDt, crew.filter((o) => o !== l && o.rig.visible).map((o): { x: number; z: number; lone?: boolean } => ({ x: o.worldX.pos, z: o.worldZ.pos })).concat(wedgeIn ? [] : bodies.map((b) => ({ ...b, lone: true }))),
        // (not the scrum he steps into, nor the two centres while he bends over the dot; on his way there and back, yes)
        wedgeIn && !(f && l === dropper && (absT > f.t + 0.3 || absT < f.set - 0.5)) ? []
          // (and round the rest of the crew, wide enough to see ice between them; not one he is on his way to)
          // (the men wait close round the dot: on the last stretch to it no more than room for his shoulders, or he stood off till the drop)
          : (f && l === dropper && absT < f.t && far < 14 ? movers.map((m) => ({ ...m, room: WAY_ROUND.roomFt, least: 2.2 })) : movers).concat(crew.filter((o) => o !== l && o.rig.visible && Math.hypot(o.worldX.pos - tx, o.worldZ.pos - tz) > CREW_PASS_FT).map((o) => lookAhead({ x: o.worldX.pos, z: o.worldZ.pos, vx: o.vx, vz: o.vz, room: CREW_PASS_FT }))))
      // (standing, his feet turn to the play only when his head can't follow it any more; skating he faces the way he
      // goes, or backs up in front of it: updatePose)
      const eyeX = motion ? aimX : puckWx
      const eyeZ = motion ? aimZ : puckWz
      const turn = squareUp(w, Math.atan2(puckWx - w.x, puckWz - w.z), dt > 0 ? undefined : 0)
      this.updatePose(l, w.x, w.z, dt, simDt, w.x + Math.sin(turn) * 30, w.z + Math.cos(turn) * 30, 30, face)
      this.officialPosture(l, dt, simDt, eyeX, eyeZ, bend)
      const loose = bend < 0.01 && this.crewSkating.skating(l.rig) ? 'fist' : 'open'
      fingers(l.rig, motion ? motion.rightHand : loose, motion ? motion.leftHand : loose)
      if (f && l === dropper) this.dropHand(l, f, absT, bend)
      if (motion) {
        this.turnBone(l.rig.bones.spine, this.benchV.set(Math.cos(l.angle), 0, -Math.sin(l.angle)), motion.lean)
        gesture(l.rig, l.angle, motion)
      }
    }
  }

  /**
   * An official watches the puck: the chest, neck and head turn after it, eased, as far as a man can look over his
   * shoulder (the owner saw one staring into space).
   */
  private readonly lineBend = new WeakMap<PlayerPose, number>()
  private readonly crewSkating = new OfficialSkating()
  private readonly walks = new WeakMap<PlayerPose, Walk>()
  /** The puck's x the crew has set up for (officials.ts readZone). */
  private crewPuckX = 0
  private readonly startLow = new WeakMap<PlayerPose, [number, number]>()
  private readonly puckSway = new WeakMap<PlayerPose, [number, number]>()
  private readonly puckLow = new WeakMap<PlayerPose, [number, number]>()
  /**
   * The linesman's dropping hand: the puck in it from the moment he has it (at his side, then out over the dot as he
   * bends), open over the dot once he lets go and back to him as he straightens up.
   */
  private dropHand(l: PlayerPose, f: FaceoffCue, absT: number, bend: number): void {
    const hand = l.rig.bones.hand_R
    hand.updateWorldMatrix(true, false)
    const at = this.foHand.setFromMatrixPosition(hand.matrixWorld)
    const gone = f.t - FACEOFF_DROP_S
    fingers(l.rig,dropFingers(absT,gone))
    const k = bend * (1 - smoothstep01(f.t - 0.05, f.t + 0.3, absT))
    if (k > 0.001) {
      // the wrist just above the puck and back toward him
      const sd = Math.sign(l.worldZ.pos - f.z) || 1
      at.lerp(this.benchV.set(f.x, LINESMAN.handY + 0.3 + (absT > gone ? 0.25 * smoothstep01(gone, gone + 0.15, absT) : 0), f.z + sd * 0.38), k)
      // (the reach solves the whole arm anew, elbow and wrist: eased in, or the arm jumps as the bend begins)
      const arm = [l.rig.bones.upperarm_R, l.rig.bones.forearm_R, hand], were = arm.map((b) => b.quaternion.clone())
      l.rig.reachHand('R', at)
      const w = smoothstep01(0, 0.4, k)
      if (w < 1) {
        arm.forEach((b, i) => b.quaternion.slerp(were[i]!, 1 - w))
        l.rig.settleTwist()
      }
      hand.updateWorldMatrix(true, false)
    }
    // the puck in his fingers: a hand's length down the arm
    at.set(0, -0.42, 0).applyMatrix4(hand.matrixWorld)
    if (absT <= gone) this.foHeld = f.t
  }

  /** His own stance and stride (officialSkating.ts), his eyes on the puck; bent over the dot by `bend`. */
  private officialPosture(l: PlayerPose, dt: number, simDt: number, puckWx: number, puckWz: number, bend = 0): void {
    const off = wrapAngle(Math.atan2(puckWx - l.worldX.pos, puckWz - l.worldZ.pos) - l.angle)
    const want = Math.max(-OFFICIAL_LOOK_MAX, Math.min(OFFICIAL_LOOK_MAX, off))
    const was = l.offLook ?? want
    l.offLook = !(dt > 0) ? want : was + (want - was) * Math.min(1, 1 - Math.exp(-dt / 0.3))
    this.crewSkating.pose(l.rig, {
      dt: simDt, cut: dt === 0, vx: l.vx, vz: l.vz, look: l.offLook * (1 - bend), bend,
      busyArms: !!l.layer?.playing.includes('official_separate'),
    })
    if (bend > 0.001) crouchRig(l.rig, { lean: LINESMAN.lean, twist: 0, look: 0.55, drop: LINESMAN.drop, widen: LINESMAN.widen }, bend)
  }

  // ── Fights (fightChoreo.ts) ───────────────────────────────────────────────

  private setFights(fights: StagedFight[]): void {
    this.fights = fights
    this.fightStager?.setFights(fights)
    for (const g of this.fightGear) {
      this.scene.remove(g.mesh)
      g.mesh.geometry.dispose()
      ;(g.mesh.material as THREE.Material).dispose()
    }
    this.fightGear = []
    // the gear the two men drop: their own gloves (a block in the team colour on the other bodies), the stick dark
    const own = this.owner?.fresh
    const gloveGeo = new THREE.BoxGeometry(0.42, 0.28, 0.62)
    const stickGeo = propStickGeometry(true)
    for (const f of fights) {
      for (const prop of fightProps(f)) {
        const kit = prop.side === 'home' ? this.homeKit : this.awayKit
        const worn = prop.hand && own?.whole && NEW_SKATER.teams.includes(prop.side) ? lyingGlove(own.template, prop.hand) : null
        const mat = worn ? lyingGear(own!.whole!, gloveColour(kit), kit.gloves) : new THREE.MeshStandardMaterial({ color: prop.kind === 'glove' ? kit.gloves : 0x1b1b1b, roughness: 0.7 })
        const mesh = new THREE.Mesh(worn ?? (prop.kind === 'glove' ? gloveGeo.clone() : stickGeo.clone()), mat)
        const lies = worn ? 0 : prop.kind === 'glove' ? 0.14 : 0.05
        mesh.rotation.order = 'YXZ'
        mesh.position.set(prop.x, lies, prop.z)
        mesh.rotation.y = prop.yaw
        mesh.castShadow = true
        mesh.visible = false
        this.scene.add(mesh)
        this.fightGear.push({ prop, mesh, lies })
      }
    }
    gloveGeo.dispose()
    stickGeo.dispose()
  }

  /** The fight on at `t`, with both men drawn on the ice (null otherwise). */
  private fightPair(t: number): { f: StagedFight; h: PlayerPose; a: PlayerPose } | null {
    const f = fightAt(this.fights, t)
    if (!f) return null
    const h = this.homePoses.find((p) => p.playerId === f.home && p.rig.visible)
    const a = this.awayPoses.find((p) => p.playerId === f.away && p.rig.visible)
    return h && a ? { f, h, a } : null
  }

  /** The middle of the two men being led to the box after their fight, or of the one still on the ice; null when both are in, and when the draw is near. */
  private ledToTheBox(): { x: number; z: number } | null {
    const t = this.clockPos
    // (not fightAt: that ends with the walk, and the second man is still at his door then)
    const f = this.fights.find((q) => t >= q.absT + q.separateAt && q.clearAt - t >= LED_TILL_S)
    if (!f || t > f.absT + f.boxAt + ESCORT_WALK_S + 3) return null
    const men = this.allPoses().filter((q) => q.rig.visible && q.mode !== 'idle' && ((q.playerId as string | null) === f.home || (q.playerId as string | null) === f.away))
    return men.length ? { x: men.reduce((n, q) => n + q.worldX.pos, 0) / men.length, z: men.reduce((n, q) => n + q.worldZ.pos, 0) / men.length } : null
  }

  /** The way from the two men to the close picture's lens, or to where it will stand (unit): the officials keep to the other side of them. */
  private fightTo: { absT: number; x: number; z: number } | null = null
  private toFightLens(fp: { f: StagedFight; h: PlayerPose; a: PlayerPose }): { x: number; z: number } {
    const was = this.fightTo?.absT === fp.f.absT ? this.fightTo : null
    // (once it has stood, the line it stood on; before that, square to them on the side the marks will be seen from)
    if (was && (this.fightCam?.absT === fp.f.absT || this.clockPos >= fp.f.absT + fp.f.separateAt)) return was
    const dx = fp.a.worldX.pos - fp.h.worldX.pos, dz = fp.a.worldZ.pos - fp.h.worldZ.pos, d = Math.hypot(dx, dz) || 1
    const side = this.fightSide(fp.f, dx / d, dz / d) ?? 1, mx = fp.h.worldX.pos + dx / 2, mz = fp.h.worldZ.pos + dz / 2
    const { pose } = fightCloseUpPose(mx - (dx / d) * 2, mz - (dz / d) * 2, mx + (dx / d) * 2, mz + (dz / d) * 2, side)
    const l = Math.hypot(pose.px - mx, pose.pz - mz) || 1
    this.fightTo = { absT: fp.f.absT, x: (pose.px - mx) / l, z: (pose.pz - mz) / l }
    return this.fightTo
  }

  /** The side of the pair (camera/cuts.ts) from which the worst of what this fight leaves on a face is seen; undefined = either. (ux, uz) = from the home man to the other. */
  private fightSide(f: StagedFight, ux: number, uz: number): 1 | -1 | undefined {
    const n = fightNormal(ux, uz)
    let sum = 0
    for (const who of ['home', 'away'] as const) {
      const k = who === 'home' ? 1 : -1
      // (his left, facing the other man, against the lens on side +1)
      const left = uz * k * n.x - ux * k * n.z > 0 ? 1 : -1
      for (const b of blowsOn(f.beats, who)) sum += left * (b.side === 'L' ? 1 : -1) * (b.force * b.force + (b.cut ? 1 : 0))
    }
    return Math.abs(sum) < 0.15 ? undefined : sum > 0 ? 1 : -1
  }

  /** The way his face looks over the ice (rad, as his root turns). */
  private faceYaw(p: PlayerPose): number {
    const e = p.rig.bones.head.matrixWorld.elements
    return Math.atan2(e[8]!, e[10]!)
  }

  /** The man this fight marked worst, if there is something to see, and the side of his face it is on. */
  private worstMarked(f: StagedFight): { id: string; to: 1 | -1 } | null {
    let best: { id: string; to: 1 | -1 } | null = null, most = 0.55
    for (const who of ['home', 'away'] as const) for (const m of addMarks(blowsOn(f.beats, who))) {
      const w = m.force + (m.cut && this.fightBlood ? 1 : 0)
      if (w > most) { most = w; best = { id: who === 'home' ? f.home : f.away, to: m.side === 'L' ? 1 : -1 } }
    }
    return best
  }

  /** Is a fight on? Then the linesmen are placed by updateFight (and the faceoff schedule waits). */
  private fightOfficials(t: number): boolean {
    return this.fightPair(t) !== null
  }

  /** Those of the two fighters still drawn at `t`, once `since` seconds have gone from the drop: one may be off the ice before the other. */
  private fightMen(t: number, since: number): PlayerPose[] {
    const f = this.fights.find((q) => t >= q.absT + since && t < q.clearAt)
    if (!f) return []
    return [this.homePoses.find((p) => p.playerId === f.home), this.awayPoses.find((p) => p.playerId === f.away)].filter((p): p is PlayerPose => !!p?.rig.visible)
  }

  /** Everyone else on the ice during a fight. */
  private roundTheFight(a: PlayerPose, b: PlayerPose): PlayerPose[] {
    return [...this.allPoses(), ...this.officials()].filter((q) => q !== a && q !== b && q.rig.visible && q.mode !== 'idle')
  }

  /** What the fight's lens keeps clear of him for: where he is and where he is skating to (the camera's springs lag its target by about this long). */
  private lensBodies(q: PlayerPose): Array<{ x: number; z: number }> {
    return [{ x: q.worldX.pos, z: q.worldZ.pos }, { x: q.worldX.pos + q.vx * FIGHT_LENS_LOOKAHEAD_S, z: q.worldZ.pos + q.vz * FIGHT_LENS_LOOKAHEAD_S }]
  }

  /** FIGHT-POSE hook: this frame's fight for the two-body solver (fightPose.ts): which, when, and where the sim has the two men. */
  private fightFrame(absT: number, snap: PosSnapshot, simDt: number, seek: boolean): void {
    const s = this.fightSolver
    if (!s) return
    s.enabled = this.fightPose
    s.physics = this.fightPhysics
    if (this.fightStager) this.fightStager.solver = this.fightPose
    const fp = this.fightPair(absT)
    const at = (id: string, ids: PosSnapshot['homeIds'], pos: PosSnapshot['home']): { x: number; z: number } | null => {
      const p = pos[(ids ?? []).findIndex((i) => (i as string | undefined) === id)]
      return p ? { x: normXtoWorld(p.x), z: normYtoWorld(p.y) } : null
    }
    const h = fp ? at(fp.f.home, snap.homeIds, snap.home) : null
    const a = fp ? at(fp.f.away, snap.awayIds, snap.away) : null
    s.begin(fp && h && a ? { f: fp.f, tau: absT - fp.f.absT, home: { rig: fp.h.rig, x: h.x, z: h.z }, away: { rig: fp.a.rig, x: a.x, z: a.z } } : null, simDt, seek, this.fightMen(absT, GLOVES_OFF_S).map((p) => p.rig))
  }

  /**
   * Per frame during a fight: no sticks in the fighters' hands (theirs lie on
   * the ice with the gloves), both linesmen hover, step in, part them and walk
   * them off, and the gear is on the ice until the faceoff.
   */
  private updateFight(absT: number, dt: number, simDt: number, puckWx: number, puckWz: number): void {
    this.fightSolver?.finish((rig) => this.hitPhys?.isDown(rig) ?? false) // FIGHT-POSE hook: both are posed: heads and hands onto the other man
    const fp = this.fightPair(absT)
    // the gloves and the stick leave his hands as they are drawn (after a jump past that moment they lie where the sim dropped them)
    const went = absT - this.fightClock
    if (fp && went > 0 && went < 0.25) for (const g of this.fightGear) {
      if (!g.prop.drop || g.prop.from <= this.fightClock || g.prop.from > absT) continue
      const man = g.prop.side === 'home' ? fp.h : fp.a
      dropGlove(g.prop, this.gloveOut.setFromMatrixPosition(man.rig.bones[`hand_${g.prop.hand ?? 'R'}`].matrixWorld), man.worldX.vel, man.worldZ.vel)
    }
    this.fightClock = absT
    for (const g of this.fightGear) {
      g.mesh.visible = absT >= g.prop.from && absT < g.prop.until
      if (!g.mesh.visible || !g.prop.drop) continue
      const at = gloveFall(g.prop, absT - g.prop.from)
      g.mesh.position.set(at.x, at.y + g.lies, at.z)
      if (g.prop.hand) g.mesh.rotation.set(at.turn * 1.4, g.prop.yaw, at.turn * (g.prop.hand === 'L' ? 0.8 : -1.1))
    }
    const fighting = new Set(this.fightMen(absT, STICK_OFF_S))
    for (const p of [...this.homePoses, ...this.awayPoses]) {
      const s = fighting.has(p) || this.hurtStickless(p) ? 1e-4 : 1
      if (p.rig.bones.stick.scale.x !== s) {
        p.rig.bones.stick.scale.setScalar(s)
        p.rig.bones.stick_blade.scale.setScalar(s)
      }
    }
    // the close-up: one director cut (W3 S7) from when both fit in it until the linesmen have them apart
    if (fp && dt > 0 && this.camPreset === 'broadcast' && this.fightCutFor !== fp.f.absT) {
      const tau = absT - fp.f.absT
      const gap = Math.hypot(fp.h.worldX.pos - fp.a.worldX.pos, fp.h.worldZ.pos - fp.a.worldZ.pos)
      if (fightCutNow(tau, gap, fp.f.beats.find((b) => b.kind === 'square')?.at ?? 1, fp.f.separateAt, () => {
        const spot = (q: PlayerPose): { x: number; z: number } => ({ x: q.worldX.pos, z: q.worldZ.pos })
        const near = this.roundTheFight(fp.h, fp.a)
        this.toFightLens(fp)
        return fightHidden(spot(fp.h), spot(fp.a), near.map(spot), near.flatMap((q) => this.lensBodies(q)))
      })) {
        this.fightCutFor = fp.f.absT
        // (with a marked man to show, it stays till the linesmen's arms are down and he can be seen)
        const holdMs = (((this.worstMarked(fp.f) ? fp.f.boxAt + 0.6 : fp.f.separateAt + 1.5) - tau) * 1000) / Math.max(0.25, this.speed)
        this.requestCut({ kind: 'fight', players: [fp.f.home, fp.f.away], holdMs, waitMs: 0 })
      }
    }
    // ...then the man it marked, close, on his way off
    if (fp && dt > 0 && this.camPreset === 'broadcast' && this.markedCutFor !== fp.f.absT && (!this.shot || this.shot.cut?.kind === 'fight') && absT - fp.f.absT > fp.f.boxAt && absT + 1 < fp.f.clearAt - LED_TILL_S) {
      const him = this.worstMarked(fp.f), p = him && (him.id === fp.f.home ? fp.h : fp.a)
      if (!him || absT - fp.f.absT > fp.f.boxAt + 1.5) this.markedCutFor = fp.f.absT
      // (on his feet, not on the move yet, with nobody in front of him)
      else if (p && Math.hypot(p.vx, p.vz) < 5 && p.rig.bones.head.getWorldPosition(this.projTmp).y > 4.5 && this.cutTarget({ kind: 'marked', players: [him.id], holdMs: 1 })) {
        this.markedCutFor = fp.f.absT
        this.requestCut({ kind: 'marked', players: [him.id], holdMs: (MARKED_S * 1000) / Math.max(0.25, this.speed), waitMs: 0 })
      }
      if (this.shot?.cut?.kind !== 'marked') this.markedCam = null
    }
    // (he has turned his back, or is off through his door: enough of him)
    const on = this.shot?.cut?.kind === 'marked' && this.markedCam ? this.shot : null, seen = on && this.posesOf(on.cut!.players ?? [])[0]
    if (on && (!seen || Math.cos(this.faceYaw(seen) - Math.atan2(this.camera.position.x - seen.worldX.pos, this.camera.position.z - seen.worldZ.pos)) < 0.25 || Math.hypot(seen.worldX.pos - this.lookX.pos, seen.worldZ.pos - this.lookZ.pos) > 0.7)) on.until = Math.min(on.until, performance.now())
    // ...and once more in the box
    const sat = dt > 0 && this.camPreset === 'broadcast' && !this.shot ? this.fights.find((q) => absT > q.absT + q.boxAt && absT < q.clearAt - SEATED_S - 1) : undefined
    if (sat && this.seatedCutFor !== sat.absT) {
      const him = this.worstMarked(sat), f = him && this.benchFigOf(him.id)
      if (!him) this.seatedCutFor = sat.absT
      // (once nobody stands at the glass in front of him)
      else if (f?.spot && f.spot.z < 0 && !this.posesOf([him.id]).length && !lensBlocked(f.pos.x + 4 * him.to, -32, [f.pos], [...this.allPoses(), ...this.officials()].filter((q) => q.rig.visible && q.mode !== 'idle').map((q) => ({ x: q.worldX.pos, z: q.worldZ.pos })), 1.3)) {
        this.seatedCutFor = sat.absT
        this.requestCut({ kind: 'marked', players: [him.id], holdMs: (SEATED_S * 1000) / Math.max(0.25, this.speed), waitMs: 0 })
      }
    }
    const l1 = this.linesman
    const l2 = this.linesman2
    // (no fight: the crew is placed by updateOfficials)
    if (!fp || !l1) return
    const spots = linesmenSpots(fp.f, absT - fp.f.absT, { x: fp.h.worldX.pos, z: fp.h.worldZ.pos }, { x: fp.a.worldX.pos, z: fp.a.worldZ.pos }, this.toFightLens(fp))
    if (!spots) return
    const lines = l2 ? [l1, l2] : [l1]
    // FIGHT-POSE hook: nobody stands on a man who is down: the linesmen keep off his body
    const lying = fp.f.down ? lyingPoints((fp.f.down === 'home' ? fp.h : fp.a).rig) : []
    lines.forEach((l, i) => {
      let sp = spots[i]!
      if (lying.length) sp = { ...sp, ...clearOf(sp, lying, LINESMAN_CLEAR_FT, sp.x - (fp.h.worldX.pos + fp.a.worldX.pos) / 2, sp.z - (fp.h.worldZ.pos + fp.a.worldZ.pos) / 2) }
      if (!l.rig.visible || dt === 0) {
        // the second linesman skates in from the far boards
        if (!l.rig.visible) {
          l.worldX = snapSpring(sp.x)
          l.worldZ = snapSpring(-LINESMAN_BOARDS_Z)
        }
        l.rig.visible = true
      }
      if (l.layer) {
        const pl = l.layer.playing
        if (sp.separating && !pl.includes('official_separate')) l.layer.play('official_separate')
        else if (!sp.separating && pl.includes('official_separate')) l.layer.stop('official_separate')
        if (l.layer.playing.length === 0) l.layer.play('official_arms')
      }
      // (sp.face is a renderer angle; updatePose takes the sim's convention: passed raw he faced off to one side)
      this.updatePose(l, sp.x, sp.z, dt, simDt, puckWx, puckWz, 24, simFacingOf(sp.face))
      this.officialPosture(l, dt, simDt, l.worldX.pos + Math.sin(sp.face) * 10, l.worldZ.pos + Math.cos(sp.face) * 10)
    })
  }

  /** Whose sweater a rig wears, also while it stands idle. */
  private readonly worn = new WeakMap<PlayerPose, PlayerId | null>()
  private paintSlot(p: PlayerPose): void {
    this.worn.set(p, p.playerId)
    const kit = p.team === 'home' ? this.homeKit : this.awayKit
    const num = p.playerId ? (this.labels[p.playerId]?.number ?? this.teamNumbers.get(p.playerId) ?? jerseyNumber(p.playerId)) : p.rig.goalie ? 30 : 10 + p.rig.slot
    if (this.ownerPainter && this.ownerAtlas && this.owner && (!p.rig.goalie || this.owner.goalie)) {
      const name = p.playerId ? (this.labels[p.playerId]?.lastName ?? '') : ''
      this.ownerPainter.paint(this.ownerAtlas, p.rig.slot, this.freshRigs.has(p.rig) ? 'new' : p.rig.goalie ? 'goalie' : 'skater', kit, num, name, p.playerId ? this.labels[p.playerId]?.letter : undefined)
      this.ownerAtlasUp?.mark(slotRect(this.ownerAtlas, p.rig.slot))
      this.ownerAtlasDirty = true
      return
    }
    if (kit.art) paintArtSlot(this.atlasCanvas, p.rig.slot, kit.art, num, p.rig.goalie, this.art?.spec.numberScale ?? 1, kit.logo)
    else paintJerseySlot(this.atlasCanvas, p.rig.slot, kit, num, p.rig.goalie, this.art?.spec.numberScale ?? 1)
    this.atlasUp?.mark(slotRect(this.atlasCanvas, p.rig.slot))
    this.atlasDirty = true
  }

  /** Where the faces fitted to the invented men's portraits are read (manFace.ts): his id to the start of his files' names. Null = none. */
  private headUrl: ((id: PlayerId) => string | null) | null = null
  setHeads(url: ((id: PlayerId) => string | null) | null): void {
    this.headUrl = url
    for (const p of this.allPoses()) if (p.playerId) this.wearHead(p.rig, p.playerId, () => p.playerId)
    for (const f of this.benchFigs()) if (f.id) { if (f.rig.kit !== COACH_KIT) this.wearHead(f.rig, f.id as PlayerId, () => f.id as PlayerId | null); else this.dressCoach(f) }
  }
  /** `now` = who wears this body when a face has been read. */
  private wearHead(rig: AthleteRig, id: PlayerId, now: () => PlayerId | null): void {
    const look = this.labels[id]?.look, m = rig.mesh.material, gear = Array.isArray(m) ? m[1] : undefined, headOf = (): string | null => this.headUrl?.(id) ?? this.labels[id]?.head ?? null, base = headOf()
    // (until it is read he has the general head in his own tone, never another man's face)
    putFace(gear, null)
    putLook(gear, base ? null : look, look && !look.hair ? hairOf(id, rig.skin, look).colour : undefined)
    if (base) void loadManFace(base).then((face: ManFace | null) => { if (now() === id && headOf() === base) putFace(gear, face) })
  }

  /**
   * Update the label + jersey slot whenever the player in this slot changes
   * (or on first population). Reuses the existing sprite — no allocation.
   */
  private updatePoseLabelForPlayer(pose: PlayerPose, newId: PlayerId | undefined | null): void {
    const id = newId ?? null
    if (id === pose.playerId) return
    pose.playerId = id
    if (id) pose.stridePhase = (seedOf(id) * 1.7) % (Math.PI * 2)
    if (id && this.worn.get(pose) !== id) this.paintSlot(pose)
    const info = id ? this.labels[id] : undefined
    if (id) pose.rig.setSkinTone(resolveSkinTone(id, info))
    if (id) wearFace(pose.rig, id, resolveSkinTone(id, info))
    if (id) this.wearHead(pose.rig, id, () => pose.playerId)
    if (id) pose.rig.setBuild(buildOf(id, info))
    if (id) pose.rig.cutStick(seedOf(id))
    // a right-handed shooter's pose is mirrored (athlete.ts mirrorPose); goalies keep theirs
    pose.rig.rightHanded = !pose.rig.goalie && info?.handedness === 'R'
    // A replacement starts with his own grip on his first visible frame.
    if (id && !this.captureEnabled) pose.rig.mirrorW = pose.rig.rightHanded ? 1 : 0
    if (!id || !info) {
      pose.labelText = null
      return
    }
    pose.labelText = info.number !== undefined ? `${info.number} ${info.lastName}` : info.lastName
    pose.labelOn = true
  }

  // ── MatchRenderer interface ───────────────────────────────────────────────

  /** The opening's own slice of `load`: who had the puck when, read once and kept with the timeline. */
  readAhead(timeline: MatchTimeline): void {
    turnovers(timeline)
  }

  load(timeline: MatchTimeline, colors?: RinkColors, labels?: PlayerLabels): void {
    if (colors) {
      this.setKits(colors)
      this.arena.setColors(this.arenaColours())
      for (const p of this.allPoses()) p.rig.kit = p.team === 'home' ? this.homeKit : this.awayKit
      for (const f of this.benchFigs()) if (f.rig.kit !== COACH_KIT) f.rig.kit = f.team === 'home' ? this.homeKit : this.awayKit
      this.batch.applyColors()
      // (another club's painted sheet may still be packed: its men are painted again when it is open)
      const kits = [colors.homeKit?.kit, colors.awayKit?.kit]
      if (kits.some((k) => k?.sheet && !madePicture(k.sheet))) void readyPictures(kits).then(() => {
        if (!this.renderer.domElement.isConnected || this.colors !== colors) return
        this.ownerPainter?.forget()
        for (const p of this.allPoses()) this.paintSlot(p)
      })
    }
    if (labels) {
      this.labels = labels
      this.readCoaches(labels)
      this.assignFallbackNumbers()
      void readFacesAhead(Object.values(labels).flatMap((l) => l.head ?? []), (t) => this.renderer.initTexture(t), () => this.labels === labels && this.renderer.domElement.isConnected)
    }
    this.timeline = timeline
    // (the stream may have come before it: who has the puck when is only known now)
    if (this.actionCues) this.choreo?.setCues(this.dekesWithPuck(this.actionCues, timeline))
    this.horn = this.hold = this.camWas = null
    this.tail = 0
    this.nights = null
    this.buildTies()
    this.speedHits()
    this.clockPos = 0
    this.arena.resetIceWear()
    this.playing = false
    this.lastEvaluatedClock = -1
    this.activeCues = []
    this.celebration = null
    this.goalSeq = null
    this.gather = null
    this.fake = null
    this.sinceGoal = Infinity
    if (this.tribute) { this.tribute = null; this.arena.setBoardGuest(null) }
    this.crowdHit.strength = 0

    this.choreo?.reset()
    this.fightStager?.reset()
    this.fightCutFor = this.markedCutFor = this.seatedCutFor = -1
    this.hitPhys?.reset()
    this.getups = new WeakMap()
    this.choreoClock = 0
    // Reset per-slot state so jerseys/labels repaint for the new game
    for (const p of this.allPoses()) {
      p.playerId = null
      p.labelText = null
      p.labelOn = false
      p.butterflyTimer = p.armsTimer = p.staggerTimer = 0
      p.butterfly = 0
      p.shotTimer = -1
      this.paintSlot(p)
    }

    for (const f of this.benchFigs()) this.placeBench(f, null, null, null)
    this.benchLastT = -1

    // Goal lights off (they live for the renderer's lifetime — re-adding
    // lights would change the light set and recompile every material)
    for (const gl of this.goalLights) gl.timer = 0

    this.renderAt(0)
    // Snap play-focus to initial puck position so there is no EMA warmup lag
    this.playFocusX = this.puckMesh.position.x
    this.playFocusZ = this.puckMesh.position.z
    this.snapAllSprings()
    // Snap the camera to the correct broadcast pose for the opening puck position
    // so there is zero fly-in / settle wobble on the first frame.
    this.snapCameraToTarget()
    this.foreseeGame()
    this.emit()
  }

  onUpdate(cb: (v: MatchView) => void): void {
    this.listener = cb
    this.emit()
  }

  play(): void {
    if (!this.timeline) return
    if (this.clockPos >= this.timeline.duration) this.clockPos = 0
    this.playing = true
    this.emit()
  }

  pause(): void {
    this.playing = false
    this.emit()
  }

  toggle(): void {
    this.playing ? this.pause() : this.play()
  }

  private oneFrame = 0
  /** While paused: the picture moves on by `seconds` of game and holds (the playback bar's frame step). */
  stepFrame(seconds: number): void {
    if (!this.playing && this.timeline && this.clockPos < this.timeline.duration) this.oneFrame = seconds
  }

  /**
   * How fast "1x" really runs. A watched game at true speed was too quick to take in (shot to goal
   * in under a second); the owner found 0.75-0.8 of real time the natural pace (2026-12-05). The
   * speed buttons multiply this; the sim and its clock are untouched.
   */
  pace = WATCH_PACE

  setSpeed(x: number): void {
    if (this.pre) this.preSpeed = x
    else this.speed = x
  }

  seekFraction(f: number): void {
    if (!this.timeline) return
    this.endPregame()
    this.endHornLook()
    // (a replay after the end of the game hands back to where it cut in: past the end of the tape)
    this.clockPos = Math.max(0, Math.min(1 + this.tail / Math.max(1, this.timeline.duration), f)) * this.timeline.duration
    // On seek: bump stale cues, reset spring state so no rubber-band flight
    this.lastEvaluatedClock = this.clockPos
    this.activeCues = []
    this.celebration = null
    this.goalSeq = null
    this.gather = null
    this.fake = null
    this.sinceGoal = Infinity
    if (this.tribute) { this.tribute = null; this.arena.setBoardGuest(null) }
    this.crowdHit.strength = 0
    for (const p of this.allPoses()) {
      p.butterflyTimer = p.armsTimer = p.staggerTimer = 0
      p.shotTimer = -1
    }
    this.choreo?.reset()
    this.fightStager?.reset()
    this.fightCutFor = this.markedCutFor = this.seatedCutFor = -1
    this.hitPhys?.reset()
    this.getups = new WeakMap()
    this.choreoClock = this.clockPos
    this.forgetBodies()

    this.renderAt(this.clockPos)
    this.playFocusX = this.puckMesh.position.x
    this.playFocusZ = this.puckMesh.position.z
    this.snapAllSprings()
    this.snapCameraToTarget()
    this.emit()
  }

  /**
   * After a jump everybody is at his new place before the first of them is posed: a man looks at who is near him, and those after him
   * in the list still stood at the old place.
   */
  private seatAll(snap: PosSnapshot): void {
    const put = (pose: PlayerPose, q: { x: number; y: number }, facing?: number): void => {
      pose.worldX = { pos: normXtoWorld(q.x), vel: 0 }
      pose.worldZ = { pos: normYtoWorld(q.y), vel: 0 }
      pose.angle = facing === undefined ? Math.atan2(this.puck.x - pose.worldX.pos, this.puck.z - pose.worldZ.pos) : Math.atan2(Math.cos(facing), Math.sin(facing))
    }
    for (const [poses, pos, ids, facing] of [[this.homePoses, snap.home, snap.homeIds, snap.homeFacing], [this.awayPoses, snap.away, snap.awayIds, snap.awayFacing]] as const) {
      const slots = poses.map((p) => ({ id: p.playerId as string | null, mode: p.mode }))
      const { follow } = assignRigs(slots, (ids ?? []).map((id) => id as string | undefined), poses.map((p) => p.departSeq), this.wornBy(poses))
      poses.forEach((pose, r) => {
        const k = follow[r]!, q = k < 0 ? undefined : pos[k]
        pose.rig.visible = q !== undefined
        pose.mode = q ? 'play' : 'idle'
        this.updatePoseLabelForPlayer(pose, q ? (slots[r]!.id as PlayerId | null) : null)
        if (q) put(pose, q, facing?.[k])
        else pose.labelOn = false
      })
    }
  }

  /**
   * The one place where a man's past is dropped: he is somewhere else in the game now (a seek; every replay is one). Anything new that
   * remembers a man from frame to frame belongs here too. scripts/dev/render3d-harness/seek-clean.mjs finds what does not.
   */
  private forgetBodies(): void {
    // (the puck first: the blades and the eyes go to it from the first frame, and it lay where the old place left it)
    const snap = this.timeline?.sampleAt(this.clockPos) ?? null
    this.lastSnap = snap
    this.lastCarrier = snap?.carrier ?? null
    this.puckSide = null
    this.puckDirect = false
    this.puckAbsT = this.clockPos
    this.lastSwing = null
    this.arrive = null
    if (snap) {
      this.puck = { x: normXtoWorld(snap.puck.x), z: normYtoWorld(snap.puck.y), cx: 0, cz: 0, key: '' }
      this.puckMesh.position.set(this.puck.x, PUCK_H / 2, this.puck.z)
      this.seatAll(snap)
    }
    for (const p of [...this.allPoses(), ...this.officials()]) this.forgetBody(p)
  }
  /** One man starts afresh where he is put next. */
  private forgetBody(p: PlayerPose): void {
    const byPose: Array<{ delete(p: PlayerPose): boolean }> = [
      this.standOff, this.passHit, this.shields, this.senses, this.idles, this.takes, this.takeSoon, this.passSoon, this.swingHit, this.bladeRel, this.touchHeld,
      this.standBack, this.standNow, this.standSide, this.dekeAt, this.coreOwn, this.coreNow, this.habits, this.efforts, this.bodyDyn, this.tapArms, this.lineBend, this.walks, this.crewGoal, this.crewRoom, this.startLow,
      this.puckSway, this.puckLow, this.skates, this.onFloor, this.groundW, this.lastWordFor, this.stands, this.looseArms, this.presses, this.covers, this.rushes, this.turns,
    ]
    for (const m of byPose) m.delete(p)
    for (const k of BODY_PAST) delete p[k]
    p.angVel = p.speed = p.speedSm = p.turnSm = p.pathSm = p.animTime = p.velSmX = p.velSmZ = p.vx = p.vz = p.lastSpeedFt = p.departT = p.departSeq = 0
    p.stopCooldown = p.stopAccum = p.stopFrom = p.butterfly = 0
    p.stridePhase = (seedOf(p.playerId ?? '') * 1.7) % (Math.PI * 2)
    p.rig.forget()
    if (p.rig.mesh.skeleton instanceof FollowSkeleton) p.rig.mesh.skeleton.afresh()
    this.core.drop(p.rig); this.tieStance.drop(p.rig); this.lastWord.drop(p.rig); this.bodyWord.drop(p.rig)
    this.feet.reset(p.rig); this.inertializer.reset(p.rig); this.cellyIn.reset(p.rig)
  }

  /** Hard-snap all position springs (after seek / camera switch). */
  private snapAllSprings(): void {
    // (the men are put down where they are, with their speed, in renderAt: putDown)
    this.puck = { x: this.puckMesh.position.x, z: this.puckMesh.position.z, cx: 0, cz: 0, key: this.puck.key }
  }

  /** What the overhead camera follows, off this game's tape. */
  private overheadPath(): OverheadPath | null {
    const tl = this.timeline
    if (!tl) return null
    const o = this.overPath
    if (o?.tape !== tl || o.dead !== this.deadTimes || o.goals !== this.benchGoals) this.overPath = { tape: tl, dead: this.deadTimes, goals: this.benchGoals, path: new OverheadPath(tl, this.deadTimes, this.benchGoals) }
    return this.overPath!.path
  }
  private overPath: { tape: MatchTimeline; dead: unknown; goals: unknown; path: OverheadPath } | null = null

  /** The follow camera goes with the man who scored (it stood over the puck in the net while they celebrated out of its picture). */
  private followsScorer(): PlayerPose | null {
    const g = this.goalSeq
    if (!g || this.camPreset !== 'follow' || g.t < GOAL_SEQ.celly || goalPhaseAt(g.t) === 'done') return null
    return this.allPoses().find((q) => q.playerId === g.scorer && q.rig.visible) ?? null
  }

  private currentTarget(): ReturnType<typeof broadcastFraming> {
    if (this.shot) {
      const t = this.shot.cut ? this.cutTarget(this.shot.cut) : this.shotTarget(this.shot.cue)
      if (t) return t
    }
    const gs = this.goalSeq && this.camPreset === 'broadcast' ? this.goalSeqTarget() : null
    if (gs) return gs
    if (this.camPreset === 'broadcast') return broadcastFraming(this.playFocusX, this.playFocusZ, this.leadX, this.camera.aspect)
    if (this.camPreset === 'overhead') {
      const a = this.overheadPath()?.at(this.clockPos) ?? { x: this.playFocusX, z: this.playFocusZ, more: 0 }
      return { ...overheadFraming(a.x, this.camera.aspect, a.z, a.more), fov: cameraFovFor('overhead') }
    }
    const scorer = this.followsScorer()
    const t = cameraTargetFor(this.camPreset, this.playFocusX, {
      endzoneActiveSide: this.endzoneActiveSide,
      carrierAngle: this.followHead.yaw,
      carrierWx: scorer?.worldX.pos ?? this.carrierWx,
      carrierWz: scorer?.worldZ.pos ?? this.carrierWz,
      puckWz: this.playFocusZ,
    })
    return { ...t, fov: cameraFovFor(this.camPreset) }
  }

  /**
   * Hard-snap the camera spring state to the correct target for the current
   * preset + play-focus position (after load / seek) — zero fly-in.
   */
  private snapCameraToTarget(): void {
    this.endzoneActiveSide = endzoneChooseEnd(this.endzoneActiveSide, this.playFocusX)
    // follow: start behind the play, looking toward the end it is in
    this.followHead = { yaw: this.playFocusX >= 0 ? Math.PI / 2 : -Math.PI / 2, reversedFor: 0 }
    this.puckVelSmX = this.puckVelSmZ = 0
    this.prevPuckX = null
    this.leadX = 0
    this.lastCamYaw = null
    this.snapCameraSprings()
  }

  /** Hard-cut the camera to the current preset's target (a cut, never a fly-through). */
  private snapCameraSprings(): void {
    this.lastCamYaw = null
    this.camCutFrame = true
    if (this.camPreset === 'broadcast' && !this.shot && !(this.goalSeq && this.goalSeqTarget())) {
      this.bcam.snap(this.broadcastInput(0))
      const p = this.bcam.pose(this.camera.aspect)
      this.syncSprings(p)
      this.arena.setCeilingVisible(true)
      this.applyPose(p)
      return
    }
    const target = this.currentTarget()
    this.camX = snapSpring(target.px)
    this.camY = snapSpring(target.py)
    this.camZ = snapSpring(target.pz)
    this.lookX = snapSpring(target.lx)
    this.lookY = snapSpring(target.ly)
    this.lookZ = snapSpring(target.lz)
    this.fov = snapSpring(target.fov)
    this.applyFov(this.fov.pos)
    this.camera.position.set(target.px, target.py, target.pz)
    this.fromAbove()
    this.camera.lookAt(target.lx, target.ly, target.lz)
  }

  /**
   * Looking down (the overhead preset, but not a cutaway or a replay shown in it): the roof and all that hangs from it is out of
   * the way, and up in the picture is the far boards (+z), as from the broadcast camera. Every other picture has its roof, and is level.
   */
  private fromAbove(top = this.camPreset === 'overhead' && !this.shot): boolean {
    this.arena.setCeilingVisible(!top)
    this.camera.up.set(0, top ? 0 : 1, top ? 1 : 0)
    return top
  }

  private applyFov(f: number): void {
    if (Math.abs(this.camera.fov - f) > 1e-3) {
      this.camera.fov = f
      this.camera.updateProjectionMatrix()
    }
  }

  resize(): void {
    const canvas = this.renderer.domElement
    const parent = canvas.parentElement
    if (!parent) return
    const w = parent.clientWidth || 900
    const h = parent.clientHeight || Math.round(w / 2.35)
    this.renderer.setSize(w, h)
    this.composer.setSize(w, h)
    const bloomScale = this.renderer.getPixelRatio() * 0.5
    this.bloom.setSize(w * bloomScale, h * bloomScale)
    const mirrorScale = QUALITY_LADDER[this.quality]!.mirror
    this.reflectRT.setSize(Math.max(1, Math.round(w * mirrorScale)), Math.max(1, Math.round(h * mirrorScale)))
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  /**
   * Draw or not (an inline Feed clip scrolled out of view, the shared clip renderer parked between posts): while
   * off, no frame is drawn at all and the GPU rests; back on, playback resumes where it was.
   */
  setRunning(on: boolean): void {
    if (on === this.running) return
    this.running = on
    this.lastFrameTime = 0
    this.steady.forget()
    this.renderer.setAnimationLoop(on ? (time) => this.onScreen(time) : null)
  }
  private running = true

  /**
   * The picture at the current clock, the camera settled on it, read back as an image: a clip's poster frame.
   * One frame is drawn here and captured in the same task (so no preserved drawing buffer is needed); the image is
   * encoded off the main thread. Resolves to an object URL.
   */
  snapshot(mime = 'image/jpeg', quality = 0.82): Promise<string> {
    const was = this.playing
    this.playing = false
    this.renderAt(this.clockPos)
    this.snapAllSprings()
    this.snapCameraToTarget()
    const t = (this.lastFrameTime || performance.now()) + 16
    this.animLoop(t)
    this.playing = was
    return blobUrl(this.renderer.domElement, mime, quality)
  }

  destroy(): void {
    this.renderer.setAnimationLoop(null)
    this.warmHeads?.end()
    this.warmDark?.dispose()
    this.warmProps?.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); for (const m of [o.material].flat()) (m as THREE.Material).dispose() } })
    for (const drop of this.coachFaces.values()) drop()
    facesOffCard()
    this.batch.dispose()
    this.hatRain.dispose()
    this.hitPhys?.dispose()
    this.hitPhys = null
    this.shadowDepth.dispose()
    this.arena.dispose()
    this.atlasTex.dispose()
    this.ownerAtlasTex?.dispose()
    this.ownerPainter?.disposeSheet()
    this.benchAtlasTex?.dispose()
    this.benchOwnerAtlasTex?.dispose()
    for (const t of [this.ownerTex?.skater, this.ownerTex?.goalie]) if (t) for (const x of Object.values(t)) x.dispose()
    this.labelCanvas.remove()
    letGo(this.scene, [kitDetailTexture(), ...handShapes()], this.renderer)
    for (const p of this.composer.passes) p.dispose()
    this.composer.dispose()
    this.reflectRT.dispose()
    this.arenaTaken?.dispose()
    this.renderer.dispose()
    // (the card's memory now, not whenever the page's garbage is next collected; browsers also allow only 16 contexts)
    this.renderer.forceContextLoss()
    this.renderer.domElement.parentElement?.removeChild(this.renderer.domElement)
  }

  // ── The pregame show (pregame/): the match clock below zero ───────────────

  private pre: PregameStage | null = null
  private prePucks: ShowPucks | null = null
  private preSpeed = 1
  /** The show starts now and runs on into the opening faceoff. The game must be loaded. */
  startPregame(show: Show | null): void {
    if (!show) return
    if (!this.timeline || !this.directorStream) return
    this.endPregame()
    const stream = this.directorStream
    // (the show's shots and passes are told to the same planners as the game's; the lists are made again so a second start adds nothing twice)
    const nights = this.nights
    this.setEventStream(stream)
    this.nights = nights // (the same game: the goalies' plan stands)
    const pre = new PregameStage(show, this.timeline, (id) => this.labels[id]?.handedness !== 'R')
    const cues = pre.cues()
    pre.each((h, off) => {
      for (const s of h.shots) if (s.type !== 'slap') this.addTo(this.strokes, s.id, { t: s.t + off, kind: s.type === 'snap' ? 'snap' : 'wrist' })
      for (const s of h.passes) {
        const t = s.t + off, t1 = s.t1 + off, dist = Math.hypot(s.tx - s.x, s.tz - s.z)
        this.addTo(this.strokes, s.id, { t, kind: 'pass' })
        this.addTo(this.passes, s.id, { t, x: s.x, z: s.z, tx: s.tx, tz: s.tz, kind: 'tape', releaseS: 0.2, dist, first: false })
        this.addTo(this.passAims, s.id, { t0: t - FACE_AIM.leadS, t1: t + FACE_AIM.followS, x: s.tx, z: s.tz })
        this.addTo(this.passAims, s.to, { t0: t, t1: t1 + FACE_AIM.followS, x: s.x, z: s.z })
      }
    })
    for (const m of [this.strokes, this.passes]) for (const l of m.values()) (l as Array<{ t: number }>).sort((a, b) => a.t - b.t)
    for (const l of this.passAims.values()) l.sort((a, b) => a.t0 - b.t0)
    const shots: ShotRelease[] = []
    pre.each((h, off) => { for (const s of h.shots) shots.push({ t: s.t + off, by: s.id, x: s.x, z: s.z, st: s.type, tx: s.tx, tz: s.tz }) })
    this.releases = [...shots.sort((a, b) => a.t - b.t), ...this.releases]
    this.choreo?.setCues([...cues, ...this.dekesWithPuck(extractActionCues(stream), pre.timeline)])
    if (!this.prePucks) this.scene.add((this.prePucks = new ShowPucks(this.puckMesh.geometry, this.puckMesh.material as THREE.Material, PUCK_H / 2)).mesh)
    this.pre = pre
    this.timeline = pre.timeline
    if (show.after) this.scene.add((this.afterMen = new AfterMen(show.after.look)).group)
    if (show.light) {
      this.setHouse({ stands: 1, signs: 1, rig: 1 }) // (the dimmer notes every lamp as built before the show moves any)
      const banks: THREE.SpotLight[] = []
      this.scene.traverse((o) => { if (o instanceof THREE.SpotLight) banks.push(o) })
      banks.sort((a, b) => Number(b.castShadow) - Number(a.castShadow))
      const c = show.colours ?? this.arenaColours()
      this.preLight = new LightShow({ banks, house: (k, club, turn, bowl, ice) => this.preHouse(k, club, turn, bowl, ice) }, c.home, c.homeAccent ?? 0xffffff, this.arena.homeCrest, this.colors.homeName ?? '', Math.round(show.secs * 1000) ^ stream.length)
      this.scene.add(this.preLight.group)
      this.setSoftShadows(false)
    }
    this.risingFor = null
    if (show.guest) this.guestOn(show.guest)
    this.preSpeed = this.speed
    this.speed = 1
    while (this.chores.length) this.chores.shift()!() // (started before they were done: better now than in the picture)
    this.clockPos = -show.secs
    this.preCut()
    this.playing = true
  }
  /**
   * Tonight's show, from the game that is loaded: both clubs' own men (`rookie` = the man in his first game), their first
   * frame of play, the club's colours. Null when there is no game to go in front of.
   */
  planPregame(o: { seed: number; length: ShowLength; order?: ShowInput['order']; dressed: { home: string[]; away: string[] }; rookie?: { id: string; side: 'home' | 'away' }; banner?: true; number?: Omit<NightMan, 'slot'>; stars?: string[]; club?: ShowInput['colours']; cards?: ShowInput['cards']; only?: string }): Show | null {
    const had = this.foreseen.get(JSON.stringify(o))
    if (had) return had
    const inp = this.preInput(o)
    return inp && planShow(inp)
  }
  private preInput(o: Parameters<Rink3dRenderer['planPregame']>[0]): ShowInput | null {
    const f = this.timeline?.sampleAt(0)
    if (!f || !f.homeGoalieId || !f.awayGoalieId) return null
    const club = (side: 'home' | 'away'): ShowClub => {
      const ids = (side === 'home' ? f.homeIds : f.awayIds) as string[], pos = side === 'home' ? f.home : f.away, face = side === 'home' ? f.homeFacing : f.awayFacing
      const g = side === 'home' ? f.homeGoalie : f.awayGoalie, gid = (side === 'home' ? f.homeGoalieId : f.awayGoalieId) as string, end = g.x < 0 ? -1 : 1
      const look = (a: number | undefined, x: number, z: number): number => a === undefined ? Math.atan2(-x, -z) : Math.PI / 2 - a
      const start = pos.map((p, i) => { const x = normXtoWorld(p.x), z = normYtoWorld(p.y); return { id: ids[i]!, x, z, yaw: look(face?.[i], x, z) } }).filter((p) => p.id)
      // (whoever a graphic is about is out there, and the starters; then the best known)
      const told = new Set((o.cards ?? []).flatMap((c) => c.ids)), rest = o.dressed[side].filter((id) => id !== gid && !ids.includes(id))
      const men = [...start.map((p) => p.id), ...rest.filter((id) => told.has(id)), ...rest.filter((id) => !told.has(id))]
      return { ids: men.slice(0, 14), goalie: gid, end, gate: { x: BENCH_GATE[side].x, z: BENCH_GATE[side].z }, start, net: { id: gid, x: normXtoWorld(g.x), z: normYtoWorld(g.y), yaw: -end * Math.PI / 2 } }
    }
    const c = this.arenaColours(), num = o.number, slot = num && (this.arena.newBanner(num.number) ?? { x: -53, y: 76, z: 100.5 }), up = o.banner ? this.arena.newBanner() ?? { x: 53, y: 76, z: 100.5 } : null // (a building without banners has the evening all the same)
    // (a building without a man in a suit has only the banner to show)
    return { ...(up ? { banner: { x: up.x, y: up.y, z: up.z } } : {}), ...(num && slot ? { number: { ...num, here: num.here && !!this.bench?.home.assistants[0], slot: { x: slot.x, y: slot.y, z: slot.z } } } : {}), home: club('home'), away: club('away'), lefty: (id) => this.labels[id]?.handedness !== 'R', seed: o.seed, length: o.length, ...(o.order ? { order: o.order } : {}), ...(o.rookie ? { rookie: o.rookie } : {}), ...(o.cards ? { cards: o.cards } : {}), ...(o.stars ? { stars: o.stars } : {}), ...(o.only ? { only: o.only } : {}), colours: o.club ?? { home: c.home, homeAccent: c.homeAccent ?? 0xffffff } }
  }
  /**
   * The show for these terms, worked out a piece a frame while the picture stands still; the same goes for what the game's own
   * camera and goalies otherwise work out at their first use (both were a stutter in the last seconds before the puck drop).
   */
  foreseePregame(o: Parameters<Rink3dRenderer['planPregame']>[0]): void {
    this.chores.push(() => {
      const inp = this.preInput(o)
      if (!inp) return
      const key = JSON.stringify(o), steps = planShowSteps(inp), step = (): void => {
        const r = steps.next()
        if (r.done) this.foreseen.set(key, r.value)
        else this.chores.unshift(step)
      }
      step()
    })
  }
  private chores: Array<() => void> = []
  private foreseen = new Map<string, Show>()
  private foreseeGame(): void {
    this.foreseen.clear()
    this.replaysAhead.clear()
    this.replayChores.length = 0
    this.chores = [() => { if (this.timeline) turnovers(this.timeline) }, () => { this.nightOf('home') }]
  }
  private wornBy(poses: readonly PlayerPose[]): Array<string | null> { return this.pre ? poses.map((p) => this.worn.get(p) ?? null) : [] }
  /** One man of the show's next part gets his sweater now, on a rig nobody uses: all of them at the cut was a frame of 0.3 s. */
  private dressAhead(): void {
    const pre = this.pre!, next = pre.after(this.clockPos)
    if (!next || (this.dressTurn = (this.dressTurn + 1) % 3)) return
    for (const side of ['home', 'away'] as const) {
      const poses = side === 'home' ? this.homePoses : this.awayPoses, has = new Set(poses.map((p) => this.worn.get(p) as string | null)), ids = next[side].ids
      const id = ids.find((q) => !has.has(q)), rig = id && poses.find((p) => !p.playerId && p.mode === 'idle' && !ids.includes(this.worn.get(p) as string))
      if (rig) { rig.playerId = id as PlayerId; this.paintSlot(rig); rig.playerId = null; return }
    }
    for (const side of ['home', 'away'] as const) pre.night(side, next.from - pre.show.secs)
  }
  private dressTurn = 0
  /** Back to the game's own clock (the caller seeks where it wants to be). */
  endPregame(): void {
    const pre = this.pre
    if (!pre) return
    this.pre = null
    this.guestOff()
    this.afterMen?.end()
    this.afterMen = null
    this.timeline = Object.getPrototypeOf(pre.timeline) as MatchTimeline
    this.speed = this.preSpeed
    if (this.prePucks) this.prePucks.mesh.count = 0
    if (this.rising) { this.rising.end(); this.rising = null }
    this.arena.holdNew(false) // (skipped or seen, it hangs there)
    if (this.preLight) { this.preLight.end(); this.preLight = null; this.setSoftShadows(true) }
    this.arena.setCrowdPregame(null)
    this.preBoard()
    this.preCam = ''
    this.snapCameraSprings()
    for (const o of this.officials()) o.rig.visible = true
    if (this.clockPos < 0) this.clockPos = 0
  }
  /**
   * A show that fails (banner night, the Cup) never costs the game: it is taken down, however much of it stands, and the men are at
   * the opening faceoff. After a game the scenes are over.
   */
  dropShow(e: unknown): void {
    console.error('[render3d] show dropped, the game goes on:', e)
    const pre = this.pre
    try { this.endPregame() } catch (again) { console.error('[render3d] while taking it down:', again) }
    if (pre) this.timeline = Object.getPrototypeOf(pre.timeline) as MatchTimeline
    this.chores.length = 0
    this.showFailed = !!pre?.show.after
    if (this.timeline) try { this.seekFraction(pre?.show.after ? 1 : 0) } catch (again) { console.error('[render3d] back to the game:', again) }
    if (pre?.show.after) { this.playing = false; this.emit() }
  }
  private showFailed = false
  /** The night a number goes up: the man himself, in the assistant coach's suit (pregame/honoured.ts). */
  private guest: { man: Honoured; fig: BenchFig; id: string; drop?: () => void } | null = null
  private guestOn(g: NonNullable<Show['guest']>): void {
    const b = this.bench?.home, fig = b?.assistants.shift()
    if (!fig) return
    const rig = fig.rig, id = g.id as PlayerId, info = this.labels[id]
    this.paintBench(fig, null) // (his suit, if nobody has worn it yet tonight)
    rig.setSkinTone(resolveSkinTone(id, info))
    rig.setBuild(buildOf(id, info))
    const age = g.age ?? (Number(info?.head?.split('@')[1]) || 45)
    this.wearSuitedHead(rig, id, age, () => this.guest?.fig === fig, (drop) => { this.guest!.drop = drop })
    const club = new THREE.Color((this.pre?.show.colours ?? this.arenaColours()).home)
    this.guest = { man: new Honoured(rig, carpet(g.gate, club), this.scene, id, club, greyAt(age, own(id, 78))), fig, id }
    this.warmGuest(this.guest.man)
  }
  /** What only he wears is asked of the driver while the lights still play: left to his first picture, that one stood still for a second and a half. */
  private warmGuest(man: Honoured): void {
    const parts: THREE.Object3D[] = []
    man.ground.traverse((o) => { parts.push(o) })
    man.rig.mesh.traverse((o) => { if (o !== man.rig.mesh && /^number-/.test(o.name)) parts.push(o) })
    this.shadowDepth.assign(man.rig.mesh)
    const ask = (of: THREE.Object3D[]): void => { this.renderer.compile({ traverse: (f: (o: THREE.Object3D) => void) => of.forEach(f), traverseVisible: () => undefined } as unknown as THREE.Scene, this.camera, this.scene) }, was = this.renderer.getRenderTarget()
    this.renderer.setRenderTarget(this.composer.readBuffer)
    ask(parts)
    for (const o of parts) if (o instanceof THREE.Mesh) for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) if (m.map) this.renderer.initTexture(m.map)
    // (and his shadow: the players' is drawn with the one that hangs their sleeves, so a plain one is new. Asked as the shadow pass draws it: from behind, no fog, no sky)
    const suit = parts.find((o) => o.name === 'number-suit') as THREE.SkinnedMesh | undefined, dark = suit?.customDepthMaterial
    if (suit && dark) {
      const s = new THREE.SkinnedMesh(suit.geometry, dark), { fog, environment } = this.scene, side = dark.side
      s.skeleton = suit.skeleton
      this.scene.fog = this.scene.environment = null
      dark.side = THREE.BackSide
      ask([s])
      dark.side = side
      this.scene.fog = fog; this.scene.environment = environment
    }
    this.renderer.setRenderTarget(was)
  }
  private guestOff(): void {
    const g = this.guest
    if (!g) return
    this.guest = null
    g.man.end()
    g.fig.rig.onSkin?.(g.fig.rig.skin)
    g.drop?.()
    const gear = [g.fig.rig.mesh.material].flat()[3] ?? [g.fig.rig.mesh.material].flat()[1]
    putFace(gear, null); putLook(gear, null)
    // (back behind the bench, as if he had just been told off for the night)
    g.fig.id = null; g.fig.spot = null; g.fig.posed = ''; g.fig.shown = false
    this.bench?.home.assistants.unshift(g.fig)
  }
  private rising: RisingBanner | null = null
  private risingFor: { crest: unknown; font: boolean } | null = null
  /** Banner night: the new banner where the show has it, and its place in the rafters free until it is there. */
  private preBanner(): void {
    const show = this.pre!.show, at = show.banner?.(this.clockPos + show.secs) ?? null
    this.arena.holdNew(!!at, show.raises)
    if (!at && !this.rising) return
    const seen = at === 'out' ? null : at
    const b = this.arena.newBanner(show.raises), crest = this.arena.homeCrest, font = bannerFontReady(), as = this.risingFor
    if (!this.rising && b) { this.rising = new RisingBanner(b.paint(), this.arena.clothTime); this.risingFor = { crest, font }; this.scene.add(this.rising.mesh) }
    else if (this.rising && b && (as?.crest !== crest || as.font !== font)) { this.risingFor = { crest, font }; this.rising.repaint(b.paint()) }
    this.rising?.place(seen)
  }
  private preLight: LightShow | null = null
  /** The scenes after a game (cup/): the men without sticks and gloves, the Cup. */
  private afterMen: AfterMen | null = null
  /** The heads the driver was asked about, kept so their programs stay. */
  private warmHeads: Heads | null = null
  private warmProps: THREE.Object3D | null = null
  private warmDark: THREE.Material | null = null
  /**
   * For a game that ends a series: the hair, caps and teeth of its scenes, the bare hands and their shadow, the paper, the Cup and the
   * table are made ready while it loads. Left to the first picture of the show, that one stood still for a second.
   */
  warmAfterShow(): void {
    const rig = this.allPoses().find((p) => !p.official && !p.rig.goalie)?.rig
    if (!rig || this.warmHeads) return
    this.warmHeads = new Heads([0, 0, 0])
    const ask = (parts: THREE.Object3D[], camera: THREE.Camera = this.camera, target: THREE.WebGLRenderTarget = this.composer.readBuffer): void => {
      const list = { traverse: (f: (o: THREE.Object3D) => void) => parts.forEach(f), traverseVisible: () => undefined } as unknown as THREE.Scene
      this.renderer.setRenderTarget(target)
      // (nobody waits for them; three's own waiting would go on after the match is left)
      this.renderer.compile(list, camera, this.scene)
      this.renderer.setRenderTarget(null)
    }
    const meshes = (o: THREE.Object3D): THREE.Mesh[] => { const out: THREE.Mesh[] = []; o.traverse((q) => { if (q instanceof THREE.Mesh) out.push(q) }); return out }
    this.warmHeads.warm(rig, ask)
    ask(meshes((this.warmProps = showProps())))
    glovesOff(rig, true)
    const hands = rig.mesh.children.filter((o) => o.name === 'bare-fists').flatMap(meshes)
    ask(hands)
    // their shadow: drawn into a lamp's own picture, without fog, from behind (as three's shadow map does it)
    let lamp: THREE.SpotLight | THREE.DirectionalLight | null = null
    this.scene.traverse((o) => { if ((o instanceof THREE.SpotLight || o instanceof THREE.DirectionalLight) && o.castShadow && o.shadow.map) lamp ??= o })
    const from = lamp as THREE.SpotLight | null
    if (from) {
      const dark = new THREE.MeshDepthMaterial({ side: THREE.BackSide }), fog = this.scene.fog
      this.scene.fog = null
      for (const h of hands) { const m = h.material; h.material = dark; ask([h], from.shadow.camera, from.shadow.map as THREE.WebGLRenderTarget); h.material = m }
      this.scene.fog = fog
      this.warmDark = dark
    }
    glovesOff(rig, false)
  }
  /**
   * The handshake line, the Cup: a show that runs when the game is over, from this moment on. The clock stays at the end for everybody
   * else; when `afterShowOver` says so the last picture stays up.
   */
  startAfterShow(show: Show): void {
    if (!this.timeline || !show.after) return
    this.showFailed = false
    this.endHornLook()
    this.celebration = null
    this.goalSeq = null
    this.gather = null
    this.fake = null
    this.hitPhys?.reset()
    this.getups = new WeakMap()
    this.startPregame(show)
  }
  /** The show for the end of this game: both clubs' dressed men and the goalies who finished it. Null when there is no game. */
  planAfterShow(o: Omit<AfterInput, 'home' | 'away'> & { dressed: { home: string[]; away: string[] } }): Show | null {
    const f = this.timeline?.sampleAt(this.timeline.duration)
    if (!f?.homeGoalieId || !f.awayGoalieId) return null
    const { dressed, ...rest } = o, goalies = [f.homeGoalieId as string, f.awayGoalieId as string]
    const club = (side: 'home' | 'away'): AfterInput['home'] => ({ ids: dressed[side].filter((id) => !goalies.includes(id)).slice(0, SKATER_RIGS_PER_TEAM - 1), goalie: goalies[side === 'home' ? 0 : 1]! })
    return planAfter({ ...rest, home: club('home'), away: club('away') })
  }
  /** Who is in goal at the end. */
  goalieIds(): { home: string; away: string } { const f = this.timeline?.sampleAt(this.timeline.duration); return { home: (f?.homeGoalieId ?? '') as string, away: (f?.awayGoalieId ?? '') as string } }
  /** Skipped, or run out: its last picture stays up. */
  settleAfterShow(): void {
    if (!this.pre?.show.after) return
    this.clockPos = -0.1
    this.playing = false
    this.preCut()
    this.renderAt(this.clockPos)
    this.emit()
  }
  get afterShowOver(): boolean { if (this.showFailed) return true; const a = this.pre?.show.after; return !!a && this.clockPos >= -a.hold }
  private preCam = ''
  /** The building goes down with the show (setHouse), and the club's colour goes round the stands: a breath of it, the seats are dark and the phones are what is seen there. */
  private preHouse(k: number, club: THREE.Color, turn: number, b: number, ice: number): void {
    this.arena.showDim = { k: b, turn, club }
    this.setHouse({ stands: 1 - 0.97 * b, signs: 1 - 0.72 * b, rig: 1 - RIG_DOWN * k })
    // (the lamps behind them go down less: a man between the spots is a dark shape with a lit edge, never a hole in the dark)
    for (const l of this.rimLights) l.intensity *= (1 - 0.62 * k) / (1 - RIG_DOWN * k)
    // (a projector on white ice is a lamp from below: what it throws back up shows the men as men, not as cut-outs)
    if (ice > 0) this.manLight.set(undefined, 1 - RIG_DOWN * k + 2.6 * ice)
    // (the people: their own light down, phones up as it gets dark, the club's colour along heads and shoulders)
    this.arena.setCrowdPregame(this.pre && b > 0.02 ? { dim: 0.98 * b, phones: 0.38 * Math.max(0, b - 0.3) / 0.7, rim: club.getHex(), rimLevel: 0.1 * b } : null)
  }
  /** The show's own camera. True = it has drawn; false = the game's camera is to. */
  private preCamera(): boolean {
    const c = this.pre?.show.camera?.(this.clockPos + this.pre.show.secs)
    if (!c) { if (this.preCam !== '') { this.preCam = ''; this.snapCameraSprings(); this.camCutFrame = true } return false }
    if (c.cut !== this.preCam) { this.preCam = c.cut; this.camCutFrame = true }
    this.syncSprings(c.pose)
    this.applyPose(c.pose)
    this.arena.setNearCut(0, 0)
    this.applyDebugCam()
    return true
  }
  /** Tonight's portraits for the scoreboard, as far as they are loaded (the viewer has them; without them it shows the crest). */
  setShowFaces(face: (id: string) => BoardArt | null): void { this.showFace = face }
  private showFace: (id: string) => BoardArt | null = () => null
  private boardUp = ''
  /** What the show has on the scoreboard now; handed back when there is nothing. */
  private preBoard(): void {
    const now = this.pre?.show.board?.(this.clockPos + this.pre.show.secs) ?? null
    if (!now) { if (this.boardUp) { this.boardUp = ''; this.arena.setBoardGuest(null) } return }
    const c = this.pre!.show.colours ?? this.arenaColours(), facts = {
      home: this.colors.homeName ?? 'Home', colour: c.home, accent: c.homeAccent ?? 0xffffff, crest: this.arena.homeCrest as BoardArt | null, face: this.showFace,
      man: (id: string) => { const l = this.labels[id]; return l && { name: l.lastName, number: l.number } },
    }, key = boardKeyOf(now, facts)
    if (key !== this.boardUp) { this.boardUp = key; this.arena.setBoardGuest(boardPicture(now, facts)) }
  }
  get inPregame(): boolean { return this.pre !== null }
  /** How far the show's picture is (s), null when there is none: the graphics go by this. */
  get showClock(): number | null { return this.pre && this.pre.show.secs + this.clockPos }
  private addTo<T>(m: Map<string, T[]>, id: string, v: T): void { const l = m.get(id); if (l) l.push(v); else m.set(id, [v]) }
  /** The picture cuts: everybody is at once where the next stretch has him. */
  private preCut(): void {
    this.forgetBodies() // (he is somewhere else in the building now, as after a seek)
    this.choreo?.reset()
    this.choreoClock = this.lastEvaluatedClock = this.clockPos
    this.pickup = null
    this.renderAt(this.clockPos)
    this.snapAllSprings()
  }
  /**
   * Before a man is posed in the show: the renderer knows one puck, so what it knows is made his for his turn. Returns the
   * puck he has, waits for or watches (world ft).
   */
  private preTurn(id: string | null): { x: number; z: number } {
    const pre = this.pre!, t = this.clockPos
    pre.viewer = id
    const snap = this.timeline!.sampleAt(t)!
    this.lastSnap = snap
    this.lastCarrier = snap.carrier
    this.soon.t = NaN
    this.windupNow = null
    this.pickup = null
    const x = normXtoWorld(snap.puck.x), z = normYtoWorld(snap.puck.y)
    this.puck = { x, z, cx: 0, cz: 0, key: snap.carrier ?? '' }
    if (id === null) return { x, z }
    for (const p of this.choreo?.planned ?? []) {
      if (p.cue.absT > t + 1.5) break
      if (p.cue.actorId === id && p.cue.absT > t && p.clip && p.cue.absT - p.lead - (p.hold ?? 0) <= t) this.windupNow = id
    }
    const inc = pre.incoming(id, t)
    if (inc && snap.carrier === null) {
      const there = this.timeline!.sampleAt(inc.at)!, h = there.homeIds?.indexOf(id as PlayerId) ?? -1, man = h >= 0 ? there.home[h] : there.away[there.awayIds?.indexOf(id as PlayerId) ?? -1]
      this.pickup = { id, at: inc.at, x: inc.x, z: inc.z, mx: man ? normXtoWorld(man.x) : inc.x, mz: man ? normYtoWorld(man.y) : inc.z, keep: 1 }
    }
    return { x, z }
  }
  /** After the men: nobody's puck again, and the show's own ones drawn. */
  private preDone(snap: PosSnapshot): void {
    const pre = this.pre!
    pre.viewer = null
    this.lastSnap = snap
    this.lastCarrier = null
    this.windupNow = null
    this.pickup = null
  }
  private drawPrePucks(dt: number): void {
    const by = new Map(this.allPoses().filter((p) => p.playerId && p.rig.visible).map((p) => [p.playerId as string, p]))
    const pucks = this.pre!.pucks(this.clockPos)
    for (const p of pucks) {
      const g = p.now.held ? [this.homeGoaliePose, this.awayGoaliePose].find((q) => q?.playerId === p.now.held) : null
      if (g?.rig.visible) { const v = gloveMiddle(g.rig, new THREE.Vector3()); p.now = { ...p.now, x: v.x, y: v.y - PUCK_H / 2, z: v.z } }
    }
    this.prePucks!.update(pucks, (id) => { const p = by.get(id); return p ? this.bladePoint(p) : null }, dt, this.camera, this.renderer.domElement.clientHeight || 720)
  }

  // ── Event stream ──────────────────────────────────────────────────────────

  private tries: ShootoutTake[] = []
  private attempt: ShootoutTake | undefined
  private releaseBlade: { x: number; z: number } | null = null

  setEventStream(stream: GameStream): void {
    this.tries = shootoutTakes(stream)
    this.attempt = undefined
    this.puckPath = new PuckPath(stream)
    this.hatNight = null
    this.nights = null
    this.nightStream = stream
    const actionStream = this.tries.length ? stream.filter(e => !nominalGoal(e)) : stream
    this.cues = extractCues(actionStream)
    this.directorStream = stream
    this.director = null
    this.directorLog.length = 0
    this.dirShot = this.dirSkip = null
    this.passAims = new Map()
    this.passes = new Map()
    const took = new Map<string, number>()
    this.strokes = new Map()
    const stroke = (id: string, t: number, kind: StrokeKind): void => { const l = this.strokes.get(id); if (l) l.push({ t, kind }); else this.strokes.set(id, [{ t, kind }]) }
    for (const e of stream) {
      // (a slap shot's clip moves the whole body already)
      if (e.type === 'shootoutEnd' && e.shotType && !this.pushesIn(e)) stroke(e.shooter, e.releasePlayT, e.shotType === 'backhand' ? 'backhand' : e.shotType === 'snap' ? 'snap' : 'wrist')
      else if ((e.type === 'shot' || e.type === 'missedShot') && e.shotType !== 'slap') stroke(e.shooter as string, playAbsT(e), e.shotType === 'snap' || e.shotType === 'oneTimer' || e.shotType === 'backhand' || e.shotType === 'tip' ? e.shotType : 'wrist')
      else if (e.type === 'pass') stroke(e.from as string, playAbsT(e), 'pass')
      // (a shot: the shooter's upper body to the net he shoots at through the set - owner: "the player isn't facing the net")
      if ((e.type === 'shot' || e.type === 'missedShot') && e.shotType !== 'tip') {
        // (SHOT_SWEEP turns the whole body onto the shot line: a torso twist on top of it would take the sweep off it again)
        if (SHOT_SWEEP.on) continue
        const t = playAbsT(e)
        const l = this.passAims.get(e.shooter as string) ?? []
        l.push({ t0: t - FACE_AIM.shotLeadS, t1: t + FACE_AIM.followS, x: normXtoWorld(e.target.x), z: normYtoWorld(e.target.y) })
        this.passAims.set(e.shooter as string, l)
        continue
      }
      if (e.type !== 'pass') continue
      const t = playAbsT(e)
      const ax = normXtoWorld(e.a.x)
      const az = normYtoWorld(e.a.y)
      const bx = normXtoWorld(e.b.x)
      const bz = normYtoWorld(e.b.y)
      const fly = Math.hypot(bx - ax, bz - az) / Math.max((e.speedMph ?? 40) * 1.4667, 20)
      const add = (id: string, w: { t0: number; t1: number; x: number; z: number }): void => {
        const l = this.passAims.get(id) ?? []
        l.push(w)
        this.passAims.set(id, l)
      }
      const mine = this.passes.get(e.from as string) ?? []
      const had = took.get(e.from as string)
      mine.push({ t, x: ax, z: az, tx: bx, tz: bz, kind: e.kind ?? 'tape', releaseS: e.releaseS ?? 0.2, dist: Math.hypot(bx - ax, bz - az), first: had !== undefined && t - had < 0.42 && t >= had - 0.1 })
      this.passes.set(e.from as string, mine)
      if (e.completed) took.set(e.to as string, t + fly)
      add(e.from as string, { t0: t - Math.max(FACE_AIM.leadS, e.releaseS ?? 0), t1: t + FACE_AIM.followS, x: bx, z: bz })
      add(e.to as string, { t0: t, t1: t + fly + FACE_AIM.followS, x: ax, z: az })
    }
    this.shotMarks = stream.flatMap((e) =>
      e.type === 'shot' || e.type === 'missedShot' ? [{ t: playAbsT(e), net: (e.target.x < 0 ? -1 : 1) as 1 | -1, by: e.shooter as string }] : [],
    )
    // where each shot leaves from (the sim's puck at the release): the shooter's blade is drawn there (VT30)
    // (a tipped shot leaves the POINT man's stick: choreo.tipSplits; the tipper has no release of his own to be drawn onto)
    const tips = tipSplits(stream)
    const blocks = BLOCKED.on ? blockedReleases(stream) : null
    let lastFrame: Extract<GameEvent, { type: 'frame' }> | null = null
    this.releases = stream.flatMap((e) => {
      if (e.type === 'frame') lastFrame = e
      const blocked = blocks?.get(e)
      if (blocked && e.type === 'blockedShot') return [{ t: blocked.t, by: e.shooter as string, x: normXtoWorld(blocked.x), z: normYtoWorld(blocked.y) }]
      if (e.type !== 'shot' && e.type !== 'missedShot') return []
      const tip = tips.get(e)
      return tip ? [{ t: playAbsT(e), by: tip.pointId, x: normXtoWorld(tip.px), z: normYtoWorld(tip.py) }] : [{ t: playAbsT(e), by: e.shooter as string, x: normXtoWorld((e.drawnFrom ?? e.from).x), z: normYtoWorld((e.drawnFrom ?? e.from).y), ...(e.shotType ? { st: e.shotType } : {}), ...(e.drawnFrom && e.shotType === 'backhand' ? { back: true } : {}), ...simYawOf(lastFrame, e.shooter as string), tx: normXtoWorld(e.target.x), tz: normYtoWorld(e.target.y) }]
    })
    // Sweater numbers when the labels carry none: the id hash, made unique
    // within each team (a bare hash put two #14s on one team's ice in reel S2's
    // offsideCall clip — 23 men on 99 numbers collide more often than not).
    for (const side of ['home', 'away'] as const) {
      const ids = new Set<string>()
      for (const e of stream) if (e.type === 'frame') { for (const s of e[side]) ids.add(s.player as string); ids.add(e[`${side}Goalie`].player as string) }
      this.streamIds[side] = [...ids].sort()
    }
    this.assignFallbackNumbers()
    // the people off the ice (benchPeople.ts): each side's dressed men, its penalties, the goals
    {
      const side = new Map<string, 'home' | 'away'>()
      const sk = { home: new Set<string>(), away: new Set<string>() }
      const gk = { home: new Set<string>(), away: new Set<string>() }
      for (const e of stream) {
        if (e.type !== 'frame') continue
        for (const t of ['home', 'away'] as const) {
          for (const x of e[t]) { sk[t].add(x.player as string); side.set(x.player as string, t) }
          gk[t].add(e[`${t}Goalie`].player as string)
          side.set(e[`${t}Goalie`].player as string, t)
        }
      }
      for (const t of ['home', 'away'] as const) {
        for (const g of gk[t]) sk[t].delete(g)
        this.dressed[t] = { skaters: [...sk[t]].sort(), goalies: [...gk[t]] }
      }
      this.benchPens = boxSchedule(stream, side)
      this.crowdMoods = new CrowdMoods(stream, side)
      this.benchGoals = stream.flatMap((e) => {
        if (e.type !== 'goal' || nominalGoal(e)) return []
        const sd = side.get(e.scorer as string)
        return sd ? [{ ...(e.assists[0] ? { passer: e.assists[0] as string } : {}), period: e.period, clock: e.t, t: playAbsT(e), side: sd, scorer: e.scorer as string }] : []
      })
      this.goalFiles.clear()
      this.reactions = null
      this.hooks = null
      for (const f of this.benchFigs()) this.placeBench(f, null, null, null)
    }
    // stoppages (goal / whistle) and the faceoffs that end them: during the dead
    // time the game camera frames the NEXT faceoff, not the dead puck in the net
    this.deadTimes = deadWindowsOf(stream)
    this.camDead = deadWindowsOf(stream, { periodEnds: true })
    const cues = extractActionCues(actionStream)
    for (const { end } of this.tries) {
      const at = { actorId: end.shooter, nx: end.from.x, ny: end.from.y }
      if (end.deke) cues.push({ ...at, kind: 'deke', absT: end.releasePlayT - .95, dekeKind: end.deke, targetId: end.goalie, success: end.goalieRead === 'bite' })
      if (end.shotType && !this.pushesIn(end)) cues.push({ ...at, kind: 'shot', absT: end.releasePlayT, shotType: end.shotType })
    }
    this.calls = officialCalls(stream)
    this.caller = null
    this.call = null
    // (a stick foul bends the man fouled like a hit nobody made: no second man in it)
    this.hits = cues
      .filter((c) => c.kind === 'hit' && (c.actorId || c.foul) && c.targetId)
      .map((c) => ({ t: c.absT, x: normXtoWorld(c.nx), z: normYtoWorld(c.ny), by: c.actorId, on: c.targetId!, force: Math.min(1, Math.max(0, c.force ?? 0.4)), knockdown: c.knockdown === true, pinned: c.pinned === true, battle: c.hitKind === 'battle', ...(c.push ? { push: c.push } : {}) }))
    this.injuries = extractInjuries(stream)
    this.tieStream = stream
    this.buildTies()
    this.speedHits()
    this.rebounds = extractRebounds(stream)
    this.blocks = extractBlocks(stream)
    this.ironHits = extractIronHits(stream)
    this.ironPrev = -Infinity
    this.surges = extractSurges(stream)
    {
      const sb = extractStoppageBeats(stream)
      this.scrums = sb.scrums
      this.jaws = sb.jaws
    }
    this.foulSticks = cues.filter((c) => c.kind === 'poke' && c.foul && FOUL_STICKS[c.foul] && c.targetId).map((c) => ({ t: c.absT, by: c.actorId, on: c.targetId!, kind: c.foul! }))
    this.lunges = cues.filter((c) => c.kind === 'poke' && c.fromBehind).map((c) => ({ t: c.absT, id: c.actorId }))
    this.pokeTimes.clear()
    for (const c of cues) if (c.kind === 'poke') { const l = this.pokeTimes.get(c.actorId); if (l) l.push(c.absT); else this.pokeTimes.set(c.actorId, [c.absT]) }
    if (viewerProbeEnabled()) {
      // DEV (viewer-truth runner): every hit with what the sim said about it, so the
      // reel can pin one of each kind (open ice / boards / glancing)
      try {
        ;(window as unknown as { __hits3d?: unknown }).__hits3d = cues
          .filter((c) => c.kind === 'hit')
          .map((c) => ({ t: c.absT, by: c.actorId, on: c.targetId, kind: c.hitKind, force: c.force, knockdown: c.knockdown, pinned: c.pinned, x: normXtoWorld(c.nx), z: normYtoWorld(c.ny) }))
      } catch {
        /* no window (tests) */
      }
    }
    this.faceoffs = cues
      .filter((c) => c.kind === 'faceoff')
      .map((c) => ({ t: c.absT, set: c.setT ?? c.absT - FACEOFF_LEAD_S, x: normXtoWorld(c.nx), z: normYtoWorld(c.ny), winner: c.actorId, loser: c.loserId, tieUp: c.tieUp ?? false, deadFrom: this.camDead.find((w) => Math.abs(w.to - c.absT) < 1e-3)?.from ?? -Infinity }))
    this.foHeld = -1
    this.actionCues = cues
    this.choreo?.setCues(this.dekesWithPuck(cues, this.timeline))
    this.setFights(extractFights(stream))
  }

  /**
   * Switch camera preset.
   * Hard-resets ALL camera spring state and snaps to the new pose immediately
   * so there is no bounce/transition from the old position.
   */
  setCamera(preset: CameraPreset): void {
    // the Action Cam is the broadcast camera on a longer lens: every broadcast rule (cuts, goal sequence) holds
    // (and the Director's home is the broadcast camera: drawDirector cuts away from it)
    this.directorOn = preset === 'director'
    this.camPreset = preset === 'action' || preset === 'director' ? 'broadcast' : preset
    this.bcam.action = preset === 'action'
    this.dirShot = this.dirSkip = null
    this.dirLastT = -1
    this.helmetCam.reset()
    this.helmetNow = null
    const puckWx = this.puckMesh.position.x
    const puckWz = this.puckMesh.position.z
    this.endzoneActiveSide = endzoneChooseEnd(this.endzoneActiveSide, puckWx)
    this.playFocusX = puckWx
    this.playFocusZ = puckWz
    this.celebration = null
    this.goalSeq = null
    this.gather = null
    this.fake = null
    this.snapCameraToTarget()
  }

  // ── Broadcast hand-off (render2d/broadcast/types: BroadcastShotConsumer + BroadcastProjector) ──
  // The director's camera requests. Every shot is a CUT in and a cut back out,
  // then a locked-off (steady) frame — impact comes from the overlays, never shake.
  private wearer: AthleteRig | null = null
  private readonly helmetCam = new HelmetCamera()
  private helmetId: string | null = null
  /** Whose eyes the helmet camera uses (null = whoever the play is around). He stays picked while he is on the bench. */
  setHelmetPlayer(id: string | null): void {
    if (id !== this.helmetId) this.helmetNow = null
    this.helmetId = id
  }
  /** The man the helmet camera is on now: the one picked, or while he is off the ice the nearest team-mate to the puck. */
  helmetNow: string | null = null

  /** (`only`: that man or nobody - the Director never swaps him for a team-mate.) */
  private helmetPose(gameDt: number, id: string | null = this.helmetId, only = false): CamPose | null {
    if (id === LINESMAN_HELMET) {
      // the man making the call, or the one taking the puck to the dot
      const ls = [this.linesman, this.linesman2].filter((q): q is PlayerPose => q !== null && q.rig.visible)
      const next = this.faceoffs.find((f) => f.t + 1.6 > this.clockPos)
      const drop = next ? this.dropperFor.get(next.t) : undefined
      const was = ls.find((_, i) => `line${i}` === this.helmetNow)
      const l = this.caller && ls.includes(this.caller) ? this.caller : was ?? (drop && ls.includes(drop) ? drop : ls[0])
      if (!l) return null
      this.helmetNow = `line${ls.indexOf(l)}`
      return this.eyes(l, this.helmetNow, gameDt)
    }
    // the referee's view: the one nearer the puck, kept until the play has clearly gone to the other end's man
    if (id === REF_HELMET) {
      const refs = this.referees.filter((q) => q.rig.visible)
      const d = (q: PlayerPose): number => Math.hypot(q.worldX.pos - this.puck.x, q.worldZ.pos - this.puck.z)
      const near = [...refs].sort((a, b) => d(a) - d(b))[0]
      if (!near) return null
      const was = refs.find((q) => `ref${this.referees.indexOf(q)}` === this.helmetNow)
      const ref = this.caller && refs.includes(this.caller) ? this.caller : was && d(was) < d(near) + REF_SWAP_FT ? was : near
      this.helmetNow = `ref${this.referees.indexOf(ref)}`
      return this.eyes(ref, this.helmetNow, gameDt)
    }
    const up = this.allPoses().filter((q) => q.rig.visible && q.playerId !== null && (q.mode === 'play' || q.rig.goalie) && !q.official)
    if (!up.length) return null
    const dist = (q: PlayerPose): number => Math.hypot(q.worldX.pos - this.puck.x, q.worldZ.pos - this.puck.z)
    let p = id ? up.find((q) => q.playerId === id) : undefined
    if (!p && only) return null
    if (!p) {
      const team = id ? this.allPoses().find((q) => q.playerId === id)?.team : undefined
      const pool = up.filter((q) => !q.rig.goalie && (!team || q.team === team))
      // (stay with the man it is on: a new one only when he goes off)
      p = pool.find((q) => q.playerId === this.helmetNow) ?? pool.sort((a, b) => dist(a) - dist(b))[0] ?? up[0]!
    }
    this.helmetNow = p.playerId as string
    return this.eyes(p, this.helmetNow, gameDt)
  }

  private eyes(p: PlayerPose, who: string, gameDt: number): CamPose {
    const h = p.rig.bones.head
    h.updateWorldMatrix(true, false)
    const e = h.matrixWorld.elements
    const snap = this.lastSnap
    const own = p.team === 'home' ? this.homeGoaliePose : this.awayGoaliePose
    const motion = p === this.caller && this.call ? signal(this.call, this.clockPos, true) : null
    // the linesman bent over the dot looks at the dot, not at the puck in his own hand
    const bent = p.official && this.foNow ? this.lineBend.get(p) ?? 0 : 0
    this.wearer = p.rig
    return this.helmetCam.step(who, {
      signalWeight: motion?.weight ?? 0,
      raised: motion ? 1 - motion.down : 0, signalPitch: motion?.pitch ?? 0, signalYaw: motion?.yaw ?? 0,
      dt: gameDt,
      root: { x: p.worldX.pos, z: p.worldZ.pos },
      facing: p.angle,
      head: { x: e[12]!, y: e[13]! * p.rig.build.tall, z: e[14]! },
      puck: bent > 0.3 && this.foNow && this.clockPos < this.foNow.t ? { x: this.foNow.x, y: 0, z: this.foNow.z } : { x: this.puck.x, y: this.puckMesh.position.y, z: this.puck.z },
      bent,
      hasPuck: p.playerId !== null && snap?.carrier === p.playerId,
      netX: -(Math.sign(own?.worldX.pos || 1)) * NET_X,
    })
  }

  // ── The Director camera (camera/director.ts plans the night's shots; this only draws them) ──
  private directorOn = false
  private director: Director | null = null
  private directorStream: GameStream | null = null
  private directorPace: DirectorPace = 'normal'
  /** The cutaway on screen (null = home, the broadcast camera), and one it passed over (a seek landed in its last moments, or nobody to frame). */
  private dirShot: DirectorShot | null = null
  private dirSkip: DirectorShot | null = null
  private dirStand: StandCamera | null = null
  private dirFresh = false
  private dirLastT = -1
  private dirLostS = 0
  /** When the Director last came home (the glove-tap cut does not land on top of that one). */
  private dirHomeAt = -Infinity
  private dirPush: Spring1D = snapSpring(0)
  /** How close home sits for the way the game is going (Director.press). */
  private dirPress: Spring1D = snapSpring(0)
  /** Every cut the Director made and why (newest last), for debugging: `window.__r3d.directorLog` on the harness. */
  readonly directorLog: Array<{ t: number; cam: string; why: string }> = []

  /** How often the Director cuts away: 'calm' | 'normal' | 'lively'. */
  setDirectorPace(pace: DirectorPace): void {
    if (pace === this.directorPace) return
    this.directorPace = pace
    this.director = null
    this.dirShot = this.dirSkip = null
    this.dirLastT = -1
  }

  /** The last look after a period's horn (hornLook.ts): on from `at` until the host ends it. */
  private horn: { at: number; shots: DirectorShot[]; faceoffs: Array<FaceoffCue & { deadFrom: number }>; endS: number; won?: Won; react?: GoalieReaction; over?: boolean } | null = null
  /** Seconds there are past the end of the tape: the last look at a finished game (and the replay of the goal that ended it). */
  private tail = 0
  /** The wide camera at the horn: it comes to rest there, it does not go after a dead puck. */
  private hold: { at: CamPose; v: number[] } | null = null
  private camWas: { p: number[]; v: number[] } | null = null
  /**
   * The seconds after the horn at `at` (absolute s), asked for by the host every frame as it comes up: the men let their skates
   * run and turn for their benches, and the director goes to one of them coming home; at the end of the game to the beaten goalie
   * and to the winners round theirs. Returns how long the look has run (0 before the horn) and when it is over (`goal`: the game ended on one, whose replay is still to come), or null when
   * there is none to give (a goal still being celebrated; a game that ends level). `endHornLook` puts the tape back.
   */
  hornLook(at: number): { s: number; endS: number; goal: boolean } | null {
    if (!this.timeline || this.pre || this.replayCam) return null
    const final = at >= this.timeline.duration - 1e-3
    if (this.goalSeq && !final) {
      this.endHornLook()
      return null
    }
    if (!this.horn) {
      if (this.clockPos >= at) return null
      const last = this.timeline.sampleAt(at - 0.02)
      if (!last) return null
      const before = this.timeline.sampleAt(at - 0.27)
      const goals = this.cues.filter((c) => c.kind === 'goal' && c.absT <= at && c.absT > at - 2400).map((c) => c.actorId as string)
      const coming = (who: string | null, from: number, to: number, why: string): DirectorShot[] => (who ? [{ from: at + from, to: at + to, view: { cam: 'comingHome', end: 1, x: 0, z: 0, who }, why, live: false }] : [])
      let walk: (u: number) => PosSnapshot
      if (!final) {
        walk = hornWalk(last, before, 0.25)
        this.horn = { at, faceoffs: this.faceoffs, endS: HORN.until, shots: coming(hornMan(walk, goals), HORN.shot, HORN.secs, 'the horn: home to his bench') }
      } else {
        const score = this.timeline.scoreAt(at)
        if (score.home === score.away) return null
        const side = score.home > score.away ? 'home' as const : 'away' as const
        const lost = side === 'home' ? 'away' as const : 'home' as const
        // (won, or finished off, by a goal in the last seconds: they are on the scorer, and the goal's own pictures and replay have it)
        const late = this.benchGoals.find((g) => g.t > at - GOAL_SEQ.back && g.t <= at + 1e-3)
        if (late && late.side !== side) return null
        const deciding = this.tries.at(-1)?.end
        const scorer = deciding?.made ? deciding.shooter : late ? this.cues.find((c) => c.kind === 'goal' && Math.abs(c.absT - late.t) < 0.05)?.actorId : undefined
        // Send the first wave over the boards through the regular final-horn walk.
        if (this.tries.length) {
          const ids = side === 'home' ? last.homeIds : last.awayIds
          const goalie = side === 'home' ? last.homeGoalie : last.awayGoalie
          if (!scorer && Math.abs(goalie.y) > .8) {
            goalie.x = BENCH_CX[side] * .0046
            goalie.y = .89
          }
          for (const id of this.dressed[side].skaters) {
            if (!ids || ids.length >= 6) break
            if (ids.includes(id as PlayerId)) continue
            last[side].push({ x: (BENCH_GATE[side].x + (ids.length - 2) * 3) / 100, y: .95 })
            ids.push(id as PlayerId)
          }
        }
        let won: Won = { side, ...(scorer ? { scorer } : deciding ? { departing: deciding.shooter } : {}) }
        walk = hornWalk(last, before, 0.25, won)
        const shots: DirectorShot[] = []
        let endS = GOAL_SEQ.bench + 0.6
        let react: GoalieReaction | undefined
        if (deciding) {
          endS = FINAL.secs
        } else if (late) {
          // (after the hug: the man he beat, as after any other goal; his reaction is the goal's own)
          const [beaten, who] = side === 'home' ? [last.awayGoalie, last.awayGoalieId] : [last.homeGoalie, last.homeGoalieId]
          // (his third: the hats)
          if (this.hatNight?.tricks.some((h) => Math.abs(h.at - late.t) < 0.05)) shots.push({ from: late.t + GOAL_SEQ.bench, to: late.t + GOAL_SEQ.back, view: { cam: 'hats', end: beaten.x < 0 ? -1 : 1, x: 0, z: 0, ...(side === 'away' ? { along: 1 } : {}) }, why: 'goal: a hat trick, the hats', live: false }), (endS = GOAL_SEQ.back - 0.4)
          else if (who && inHisNet(beaten)) shots.push({ from: late.t + GOAL_SEQ.bench, to: late.t + GOAL_SEQ.back, view: { cam: 'man', end: beaten.x < 0 ? -1 : 1, x: 0, z: 0, who: who as string }, why: 'goal: the beaten goalie', live: false })
        } else {
          won = { ...won, lens: finalLens(walk, won) }
          walk = hornWalk(last, before, 0.25, won)
          const meet = finalMeet(walk, side)
          endS = meet.s + FINAL.hold
          const [his, theirs] = side === 'home' ? [last.homeGoalieId, last.awayGoalieId] : [last.awayGoalieId, last.homeGoalieId]
          const beaten = side === 'home' ? last.awayGoalie : last.homeGoalie
          if (theirs && inHisNet(beaten)) {
            react = reactionsFor([{ t: at, atNet: Math.abs(NET_X - Math.abs(normXtoWorld(beaten.x))) < AT_NET_FT.out && Math.abs(normYtoWorld(beaten.y)) < AT_NET_FT.side }])[0]
            if (react === 'bottle') react = 'net' // (at the last horn nothing is planned that brings him to it)
            shots.push({ from: at + HORN.shot, to: at + meet.s, view: { cam: 'man', end: beaten.x < 0 ? -1 : 1, x: 0, z: 0, who: theirs as string }, why: 'the end: the beaten goalie', live: false })
          } else shots.push(...coming(hornMan(walk, [], lost), HORN.shot, meet.s, 'the end: a beaten man, home'))
          if (his) shots.push({ from: at + meet.s, to: at + FINAL.secs, view: { cam: 'together', end: meet.x < 0 ? -1 : 1, x: meet.x, z: meet.z, along: won.lens ?? -1, who: his as string }, why: 'the end: the winners and their goalie', live: false })
        }
        this.tail = FINAL.secs
        this.horn = { at, faceoffs: this.faceoffs, endS, shots, won, ...(react ? { react } : {}) }
      }
      this.timeline.setAfter({ from: at, at: walk })
      this.faceoffs = this.faceoffs.filter((f) => f.t < at)
    }
    return { s: Math.max(0, this.clockPos - this.horn.at), endS: this.horn.endS, goal: this.horn.won?.scorer !== undefined }
  }
  /** The last look at a finished game has been seen: the game is over for everybody (`ended`), the picture goes on under what comes up. */
  overAfterHorn(): void {
    if (this.horn?.won) this.horn.over = true
  }
  endHornLook(): void {
    this.hold = null
    this.winnerWay = null
    if (!this.horn) return
    this.faceoffs = this.horn.faceoffs
    // (past the end of the game there is nothing else to give back, and the replay of the last goal runs on into it)
    if (!this.horn.won) this.timeline?.setAfter(null)
    this.horn = null
  }

  /** What the Director has on now (null = the Director is off or this is home). */
  /** The director's ride along the bench after the goal at `goalAbsT` ends then (absolute s); null = none planned. */
  rideEndAfter(goalAbsT: number): number | null {
    return this.director?.shots.find((s) => s.view.cam === 'ride' && s.from > goalAbsT && s.from < goalAbsT + 15)?.to ?? null
  }

  directorNow(): { cam: string; why: string; who?: string } | null {
    const s = this.directorOn && !this.shot && !this.replayCam ? this.dirShot : null
    return s ? { cam: s.view.cam, why: s.why, ...('who' in s.view && s.view.who ? { who: s.view.who } : {}) } : null
  }

  /** What the picture is about, for the captions (renderer/lib/captions.ts): whose shot it is and how long until the next cut. */
  shotNow(): { kind: 'wide' | 'man' | 'replay' | 'other'; who?: string; untilS: number } {
    if (this.replayCam) return { kind: 'replay', untilS: 0 }
    const t = this.clockPos
    if (this.shot) {
      const who = this.shot.cue.playerId ?? (this.shot.cut?.players?.length === 1 ? this.shot.cut.players[0] : undefined)
      return { kind: who ? 'man' : 'other', ...(who ? { who } : {}), untilS: Math.max(0, (this.shot.until - performance.now()) / 1000) }
    }
    const s = this.directorOn ? this.dirShot : null
    if (s) {
      const who = 'who' in s.view ? s.view.who : undefined
      return { kind: who ? 'man' : s.view.cam === 'endzone' ? 'wide' : 'other', ...(who ? { who } : {}), untilS: Math.max(0, s.to - t) }
    }
    if (this.goalSeq && this.goalSeq.phase === 'celly') return { kind: 'man', who: this.goalSeq.scorer, untilS: 3 }
    const next = this.directorOn ? this.director?.shots.find((q) => q.from > t && q.view.cam !== 'push') : undefined
    return { kind: 'wide', untilS: next ? next.from - t : Infinity }
  }

  private logCut(cam: string, why: string): void {
    this.directorLog.push({ t: this.clockPos, cam, why })
    if (this.directorLog.length > 600) this.directorLog.splice(0, 200)
    if (viewerProbeEnabled()) console.debug(`[director] ${this.clockPos.toFixed(1)} ${cam}: ${why}`)
  }

  /** Draw the Director's cutaway for this moment; false = home is on (the broadcast camera draws it). */
  private drawDirector(dt: number, gameDt: number): boolean {
    if (!this.directorStream) return false
    this.director ??= new Director(this.directorStream, this.directorPace)
    const t = this.clockPos
    const landed = this.dirLastT < 0 || t < this.dirLastT - 1e-3 || t - this.dirLastT > 1
    this.dirLastT = t
    const horn = this.horn && t >= this.horn.at ? this.horn : null
    let s = horn ? (horn.shots.find((q) => t >= q.from && t < q.to) ?? null) : this.director.at(t)
    if (landed) {
      this.dirShot = this.dirSkip = null
      this.dirHomeAt = -Infinity
      // (a jump, or the end of a replay, into the last moments of a shot would cut twice in a breath: stay home)
      if (s && s.view.cam !== 'push' && s.to - t < 3 && s.from < t - 0.3) {
        // ... unless another follows straight on: that one now
        const next = this.director.at(s.to + 0.02)
        if (s.to - t < 1 && next && next !== s && next.view.cam !== 'push') this.dirSwap = { from: s, to: next }
        else this.dirSkip = s
      }
    }
    if (s === this.dirSkip) s = null
    // (a man is down hurt: the game camera stays with him until he is off, nothing is cut to)
    if (this.injuryNow()) s = null
    const press = this.director.press(t)
    this.dirPress = landed ? snapSpring(press) : springStep(this.dirPress, press, gameDt, 0.8)
    const push = s?.view.cam === 'push' ? s.view.push : 0
    this.dirPush = landed ? snapSpring(push) : springStep(this.dirPush, push, gameDt, 0.45)
    this.bcam.push = this.dirPush.pos
    let cut = s && s.view.cam !== 'push' ? s : null
    if (cut && cut === this.dirSwap?.from) cut = this.dirSwap.to
    if (cut !== this.dirShot) {
      this.dirShot = cut
      this.dirLostS = 0
      this.dirStand = null
      this.dirFresh = true
      this.helmetCam.reset()
      this.helmetNow = null
      if (!cut) this.directorHome('home')
    }
    if (!cut) return false
    const first = this.dirFresh
    this.dirFresh = false
    let pose = this.directorPose(cut, dt, gameDt, first)
    // somebody's glove or shoulder over the lens (a hug after a goal): in play home has it, else the same man from outside
    if (pose && cut.view.cam === 'helmet' && this.lensCovered(pose, cut.view.who) > LENS_COVER_MAX) {
      const who = cut.view.who
      const him = this.allPoses().find((p) => p.playerId === who)
      if (cut.live || !him) pose = null
      else {
        const to: DirectorShot = { ...cut, view: { cam: 'man', end: him.worldX.pos >= 0 ? 1 : -1, x: him.worldX.pos, z: him.worldZ.pos, who }, why: `${cut.why}, covered: him from outside` }
        this.dirSwap = { from: cut, to }
        this.wearer = null
        this.dirStand = null
        return this.drawDirector(dt, gameDt)
      }
    }
    // nobody there to frame, or the drawn puck has left a live picture: home has it
    const pm = this.puckMesh.position
    const n = pose ? projectNdc(pose, this.camera.aspect, pm.x, pm.y, pm.z) : null
    const live = cut.live && this.deadAt(t) === null
    this.dirLostS = live && n && !(n.front && Math.abs(n.x) < 1 && Math.abs(n.y) < 1) ? this.dirLostS + gameDt : 0
    if (!pose || this.dirLostS > 0.2) {
      this.dirSkip = cut
      this.dirShot = null
      this.directorHome(pose ? 'home: the puck left the picture' : `home: nobody to frame (${cut.why})`)
      return false
    }
    if (first) this.logCut(cut.view.cam, cut.why)
    if (first) this.camCutFrame = true
    this.syncSprings(pose)
    this.applyPose(pose)
    this.arena.setCeilingVisible(true)
    this.arena.setNearCut(0, 0)
    this.applyDebugCam()
    return true
  }

  /** A shot swapped for another on the way (a helmet camera somebody got in front of). */
  private dirSwap: { from: DirectorShot; to: DirectorShot } | null = null
  /** The share of the picture hidden by the one hand, arm, head or body near a helmet camera that hides the most (its wearer's own arms count, his head and trunk are behind the lens). */
  private lensCovered(c: CamPose, who: string): number {
    const parts: BodyPart[] = []
    for (const p of [...this.allPoses(), ...this.officials()]) {
      const his = p.playerId === who || p.rig === this.wearer
      if (!p.rig.visible || Math.hypot(p.worldX.pos - c.px, p.worldZ.pos - c.pz) > 7) continue
      const B = p.rig.bones
      const at = (b: THREE.Object3D): number[] => { b.updateWorldMatrix(true, false); return b.matrixWorld.elements as unknown as number[] }
      const put = (a: number[], b: number[], r: number): void => void parts.push({ ax: a[12]!, ay: a[13]!, az: a[14]!, bx: b[12]!, by: b[13]!, bz: b[14]!, r })
      const head = at(B.head)
      if (!his) {
        put(at(B.hips), at(B.neck), 0.75)
        parts.push({ ax: head[12]!, ay: head[13]!, az: head[14]!, bx: head[12]!, by: head[13]! + 0.4, bz: head[14]!, r: 0.5 })
      }
      for (const h of ['L', 'R'] as const) {
        const e = at(B[`forearm_${h}`])
        const g = at(B[`hand_${h}`])
        if (!his) put(at(B[`upperarm_${h}`]), e, 0.3)
        put(e, g, 0.27)
        put(g, g, 0.42)
      }
    }
    return largestCover(c, this.camera.aspect, parts)
  }

  /** Cut back to the broadcast camera, framed for where the play is now. */
  private directorHome(why: string): void {
    this.logCut('broadcast', why)
    this.dirHomeAt = this.clockPos
    const at = this.deadAt(this.clockPos) ?? { x: this.puck.x, z: this.puck.z }
    this.playFocusX = at.x
    this.playFocusZ = at.z
    this.prevPuckX = null
    this.snapCameraSprings()
  }

  /** The referee to look at: the one making the call, or the one nearer the puck. */
  private refNow(): PlayerPose | undefined {
    const refs = this.referees.filter((q) => q.rig.visible)
    if (this.caller && refs.includes(this.caller)) return this.caller
    const d = (q: PlayerPose): number => Math.hypot(q.worldX.pos - this.puck.x, q.worldZ.pos - this.puck.z)
    return refs.sort((a, b) => d(a) - d(b))[0]
  }

  private boxSeated: { x: number; y: number; at: number; forS: number } | null = null
  /** The door (world x) of the box a man goes to. */
  private boxDoorOf(id: string | undefined): number {
    return PENALTY_BOX[this.benchPens.find((p) => p.id === id)?.side ?? 'home'].x
  }

  private directorPose(s: DirectorShot, dt: number, gameDt: number, first: boolean): CamPose | null {
    const v = s.view
    const pm = this.puckMesh.position
    if (v.cam === 'push') return null
    if (v.cam === 'helmet') return this.helmetPose(gameDt, v.who, true)
    if ('side' in v) {
      const cue: ShotCue = { channel: 'shot', id: 'director', clock: 'game', at: s.from, holdMs: 3000, shot: v.cam === 'bench' ? 'benchReaction' : v.cam === 'coach' ? 'coachCloseup' : 'crowd', side: v.side }
      const at = v.cam === 'crowd' ? CROWD_POSE : v.cam === 'box' ? this.cutTarget({ kind: 'penalty', players: [v.who ?? ''], holdMs: 3000 }) : this.shotTarget(cue)
      // (his head in the upper third, not the seats behind him)
      const want = at && v.cam === 'coach' ? { ...at, ly: at.ly - 1.7 } : at
      if (!want || first) return want
      // (he is followed, not chased: the springs the last frame left behind)
      const k = (q: Spring1D, to: number): number => springStep(q, to, dt, 0.25).pos
      return { px: k(this.camX, want.px), py: k(this.camY, want.py), pz: k(this.camZ, want.pz), lx: k(this.lookX, want.lx), ly: k(this.lookY, want.ly), lz: k(this.lookZ, want.lz), fov: want.fov }
    }
    this.dirStand ??= new StandCamera(v.cam, { end: v.end, x: v.cam === 'boxDoor' ? this.boxDoorOf(v.who) : v.x, z: v.z, ...(v.face ? { face: true } : {}), ...(v.along ? { along: v.along } : {}) })
    const man = v.who === REF_EYES ? this.refNow() : v.who === LINESMAN_EYES ? (this.linesman?.rig.visible ? this.linesman : undefined) : v.who ? this.allPoses().find((q) => q.playerId === v.who && q.rig.visible) : undefined
    // (sent off and in through the door: him sitting down in the box, a cut)
    if (v.cam === 'boxDoor' && !man) {
      const seated = this.cutTarget({ kind: 'penalty', players: [v.who ?? ''], holdMs: 3000 })
      if (!seated) { this.boxSeated = null; return null }
      if (!this.boxSeated) {
        // (too late for a look at him there: the open door is held)
        if (!first && s.to - this.clockPos < BOX_DOOR.seatedS) return { px: this.camX.pos, py: this.camY.pos, pz: this.camZ.pos, lx: this.lookX.pos, ly: this.lookY.pos, lz: this.lookZ.pos, fov: this.camera.fov }
        this.camCutFrame = true
        this.boxSeated = { ...seatedStand({ x: seated.lx, z: seated.lz }, [...this.allPoses(), ...this.officials()].filter((q) => q.rig.visible).map((q) => ({ x: q.worldX.pos, z: q.worldZ.pos, vx: q.vx, vz: q.vz }))), at: this.clockPos, forS: seatedFor(s.to - this.clockPos) }
      }
      const b = this.boxSeated
      const on = this.clockPos - b.at
      // (a look at him, not a stay: the ice again until the next shot)
      if (on > b.forS + 1e-6) { this.boxSeated = null; return null }
      return { ...seated, px: b.x, py: b.y, pz: seated.pz - seatedPush(on, b.forS) }
    }
    this.boxSeated = null
    const ahead = this.timeline ? puckAhead(this.timeline, this.camDead, this.clockPos, [0.15, 0.3]) : []
    return this.dirStand.step({
      dt: gameDt, t: this.clockPos, aspect: this.camera.aspect, puck: { x: this.puck.x, y: pm.y, z: this.puck.z }, ahead,
      subject: man ? { x: man.worldX.pos, z: man.worldZ.pos, vx: man.vx, vz: man.vz, ...(v.cam === 'man' || v.cam === 'comingHome' ? this.laterOf(man, s.to) : {}), facing: v.who === REF_EYES && this.call?.kind === 'penalty' && this.callFacing !== null ? this.callFacing : man.angle, apart: man.official === true, ...(v.face || v.cam === 'comingHome' ? { headY: man.rig.bones.head.getWorldPosition(this.projTmp).y } : {}) } : null,
      men: v.cam === 'lowDot' ? (first ? this.othersThan(null, s.to) : []) : man && (v.cam === 'man' || v.cam === 'boxDoor' || (v.cam === 'comingHome' && first)) ? this.othersThan(man, s.to) : [],
    })
  }

  private shot: { cue: ShotCue; until: number; cut?: CameraCutRequest } | null = null
  /** Where the lens on a man sent off wanted to stand last frame. */
  private sentOffAt: { px: number; pz: number } | null = null
  private readonly projTmp = new THREE.Vector3()

  requestShot(cue: ShotCue): boolean {
    if (cue.shot === 'broadcast') {
      if (this.shot) {
        this.shot = null
        this.snapCameraSprings()
      }
      return true
    }
    // W3 S7: the goal is replayed from the replay camera's angles (setReplay);
    // the director's fixed corner angle sat on the celebration instead
    if (cue.shot === 'goalReplay') return false
    // a man is down hurt: the game camera stays on the ice, nothing is cut to (owner: the camera stays respectful)
    if (cue.clock === 'game' && this.injuryNow()) return false
    // the Director has its own shots for a whistle: it takes the story's and the ceremonies' (they are about a man), not the stock ones
    if (this.directorOn && cue.clock === 'game' && !cue.id.startsWith('story:') && cue.shot !== 'jumbotron' && !(cue.shot === 'crowd' && cue.playerId)) return false
    // the man sent off, followed to the box (a cut, so at the stoppage)
    if (cue.shot === 'penaltyBox') return cue.playerId ? this.requestCut({ kind: 'penalty', players: [cue.playerId], holdMs: cue.holdMs }) : false
    // a story beat on the bench: the man acts it on the bench whether or not the camera may cut to him (the benched man slams his stick, the captain talks)
    if (cue.shot === 'benchReaction' && cue.playerId && cue.id.startsWith('story:')) {
      const f = this.benchFigOf(cue.playerId)
      const kind = cue.id.split(':')[1] ?? ''
      if (f) f.act = { kind: kind === 'benched' ? 'slam' : kind === 'captainRally' ? 'rally' : 'stand', t0: this.clockPos, until: this.clockPos + cue.holdMs / 1000 + 1 }
    }
    // never a cut mid-play: in-game shots only while the play is dead (and never over a replay)
    if (cue.clock === 'game' && (!this.stoppageFor(CUT_END_BEFORE_DROP_S + 0.3) || this.replayCam)) return false
    if (!this.shotTarget(cue)) return false
    this.shot = { cue, until: performance.now() + cue.holdMs }
    this.snapCameraSprings()
    return true
  }

  /**
   * W3 S7 director cuts (camera/cuts.ts CameraCutConsumer): a goal, penalty,
   * faceoff or fight close-up, taken at a stoppage only. Asked in live play,
   * it waits for the next stoppage (up to waitMs); declined when there is
   * nobody to frame. The cut-away ends before the next drop.
   */
  requestCut(req: CameraCutRequest): boolean {
    if (this.injuryNow()) return false
    if (req.kind !== 'faceoff' && !req.at && !(req.players ?? []).some((id) => this.posesOf([id]).length > 0 || ((req.kind === 'penalty' || req.kind === 'marked') && this.benchFigOf(id) !== null))) return false
    if (this.stoppageFor(CUT_END_BEFORE_DROP_S + 0.3)) {
      this.takeCut(req)
      return true
    }
    const wait = req.waitMs ?? CUT_WAIT_MS
    if (wait <= 0) return false
    this.cutQueue.push({ req, expires: performance.now() + wait })
    return true
  }

  /** The fight close-up's eased line between the two men and the side it shoots from (cutTarget). */
  private fightCam: { absT: number; ux: number; uz: number; side: 1 | -1 | undefined; n?: { x: number; z: number }; wall: number; lens?: FightLens; want?: FightLens; lensWall?: number; t0?: number } | null = null

  /** The close picture of a marked man: where it stands (cutTarget). */
  private markedCam: { px: number; pz: number } | null = null

  private takeCut(req: CameraCutRequest): void {
    this.fightCam = null
    this.markedCam = null
    this.sentOffAt = null
    const cue: ShotCue = { channel: 'shot', id: `cut:${req.kind}`, clock: 'game', at: this.clockPos, holdMs: req.holdMs, shot: 'broadcast' }
    this.shot = { cue, until: performance.now() + req.holdMs, cut: req }
    this.snapCameraSprings()
  }

  /** Queued cuts: taken at the first stoppage, dropped once they have waited too long. */
  private serviceCuts(now: number): void {
    if (!this.cutQueue.length) return
    this.cutQueue = this.cutQueue.filter((c) => c.expires > now)
    if (this.shot || !this.cutQueue.length || !this.stoppageFor(CUT_END_BEFORE_DROP_S + 0.3)) return
    this.takeCut(this.cutQueue.shift()!.req)
  }

  private posesOf(ids: readonly string[]): PlayerPose[] {
    return this.allPoses().filter((q) => q.playerId !== null && ids.includes(q.playerId as string) && q.rig.visible && q.mode !== 'idle')
  }

  /** Where a director's cut stands this frame (it follows its subject). */
  private cutTarget(req: CameraCutRequest): CamPose | null {
    let at = req.at ?? null
    if (!at && req.kind === 'faceoff') at = this.deadAt(this.clockPos) ?? { x: 0, z: 0 }
    if (!at && req.kind === 'fight' && (req.players ?? []).length === 2) {
      // side-on to the pair (owner reel 2026-11: the lens behind one man hid the other)
      const [pa, pb] = (req.players ?? []).map((id) => this.posesOf([id])[0])
      if (pa && pb) {
        const ax = pa.worldX.pos
        const az = pa.worldZ.pos
        let ux = pb.worldX.pos - ax
        let uz = pb.worldZ.pos - az
        const d = Math.hypot(ux, uz) || 1
        ux /= d
        uz /= d
        // the line between them, eased (a punch or the knockdown must not swing the lens)
        const now = this.wallTime
        const fc = this.fightCam
        const f = this.fights.find((q) => q.home === (req.players ?? [])[0] && this.clockPos >= q.absT - 0.05 && this.clockPos < q.clearAt)
        if (!fc) this.fightCam = { absT: f?.absT ?? -1, ux, uz, side: f && this.fightSide(f, ux, uz), wall: now }
        else {
          const dt = Math.max(0, now - fc.wall)
          const to = fightAxisStep({ x: fc.ux, z: fc.uz }, { x: ux, z: uz }, 1 - Math.exp(-dt / FIGHT_AXIS_TAU_S), FIGHT_TURN.axis * dt)
          fc.ux = to.x
          fc.uz = to.z
          fc.wall = now
        }
        const c = this.fightCam!
        const n = fightNormal(c.ux, c.uz)
        c.side = fightSideKept(c.side, c.n, n)
        c.n = n
        const mx = (ax + pb.worldX.pos) / 2
        const mz = (az + pb.worldZ.pos) / 2
        // everyone else on the ice keeps clear of the lens (owner reel 2026-11b #81: a
        // helmet filled the corner): the lens it wants, then eased there (never a jump)
        const bodies: Array<{ x: number; z: number }> = []
        for (const q of this.roundTheFight(pa, pb)) bodies.push(...this.lensBodies(q))
        const want = fightCloseUpPose(mx - c.ux * 2, mz - c.uz * 2, mx + c.ux * 2, mz + c.uz * 2, c.side, { bodies, ...(c.want ? { prefer: c.want } : {}) })
        c.side = want.side
        c.want = want.lens
        if (!c.lens) c.lens = { ...want.lens }
        else {
          const dt = Math.max(0, now - (c.lensWall ?? now))
          const k = 1 - Math.exp(-dt / FIGHT_LENS_TAU_S)
          c.lens.arc += Math.max(-FIGHT_TURN.arc * dt, Math.min(FIGHT_TURN.arc * dt, (want.lens.arc - c.lens.arc) * k))
          c.lens.back += (want.lens.back - c.lens.back) * k
          c.lens.lift += (want.lens.lift - c.lens.lift) * k
        }
        c.lensWall = now
        // (never a locked-off shot: the lens drifts slowly round the pair, inside the arc it was cleared for)
        const orbit = FIGHT_ORBIT_DEG * Math.sin((now - (c.t0 ??= now)) / FIGHT_ORBIT_S)
        const r = fightCloseUpPose(mx - c.ux * 2, mz - c.uz * 2, mx + c.ux * 2, mz + c.uz * 2, c.side, { at: { ...c.lens, arc: c.lens.arc + orbit } })
        const l = Math.hypot(r.pose.px - mx, r.pose.pz - mz) || 1
        if (f) this.fightTo = { absT: f.absT, x: (r.pose.px - mx) / l, z: (r.pose.pz - mz) / l }
        const at_ = (k: string): number | undefined => f?.beats.find((b) => b.kind === k)?.at
        const push = f ? fightPush(this.clockPos - f.absT, at_('grab') ?? 2, Math.min(at_('down') ?? Infinity, at_('linesmen') ?? f.separateAt)) : 0
        return { ...r.pose, fov: r.pose.fov * (1 - (1 - FIGHT_PUSH.fov) * push), ly: r.pose.ly + (FIGHT_PUSH.ly - r.pose.ly) * push }
      }
    }
    if (req.kind === 'marked') {
      const p = this.posesOf(req.players ?? [])[0], f = this.fights.find((q) => this.clockPos >= q.absT && this.clockPos < q.clearAt)
      if (!p) {
        // (in the box: the same look at him there)
        const s = this.benchFigOf((req.players ?? [])[0] ?? ''), side = f ? (this.worstMarked(f)?.to ?? 1) : 1
        return s?.spot && s.spot.z < 0 ? { px: s.pos.x + 4 * side, py: 5.8, pz: -32, lx: s.pos.x, ly: 4.5, lz: s.pos.z, fov: 10.5 } : null
      }
      const was = this.markedCam
      // (the lens stands still and turns after him: carried round with his face, it lost him as he left)
      if (was) return { px: was.px, py: MARKED_SHOT.y, pz: was.pz, lx: p.worldX.pos, ly: p.rig.bones.head.getWorldPosition(this.projTmp).y - 0.25, lz: p.worldZ.pos, fov: MARKED_SHOT.fov }
      const H = p.rig.bones.head.getWorldPosition(this.projTmp), y = H.y, to = (f && this.worstMarked(f)?.to) ?? 1
      // (the way his face looks, not his skates: he is still turning as he gets up)
      const face = this.faceYaw(p)
      const bodies = [...this.allPoses(), ...this.officials()].filter((q) => q !== p && q.rig.visible && q.mode !== 'idle').flatMap((q) => this.lensBodies(q))
      const r = markedPose(p.worldX.pos, y, p.worldZ.pos, face, to, bodies)
      if (!r) return null
      this.markedCam = { px: r.pose.px, pz: r.pose.pz }
      return r.pose
    }
    if (!at) {
      const ps = this.posesOf(req.players ?? [])
      if (!ps.length) {
        // seated in the box already (benchPeople.ts): frame him there
        const f = req.kind === 'penalty' ? (req.players ?? []).map((id) => this.benchFigOf(id)).find((x) => x?.spot && x.spot.z < 0) : null
        if (!f?.spot) return null
        if (this.camPreset === 'endzone') {
          // From the end stands on the same side as the active endzone lens.
          return { px: this.endzoneActiveSide * 112, py: 30, pz: 0, lx: f.pos.x, ly: 4, lz: f.pos.z, fov: 8 }
        }
        return { px: f.pos.x + 1, py: 8.5, pz: -31, lx: f.pos.x, ly: 4.1, lz: f.pos.z, fov: 24 }
      } else at = { x: ps.reduce((a, q) => a + q.worldX.pos, 0) / ps.length, z: ps.reduce((a, q) => a + q.worldZ.pos, 0) / ps.length }
    }
    return closeUpPose(req.kind, at.x, at.z)
  }

  /**
   * W3 S7: the instant replay is on (the host rewinds to the build-up); the
   * goal it shows went in at `goalAbsT`. null = the replay is over. The replay
   * camera shows it from end-zone high, then from behind the net.
   */
  /** Returns the stretch the clip should keep to (absolute s) when the camera's plan found one: a save with nobody skating across him. */
  setReplay(goalAbsT: number | null, opts: ReplayTerms = {}): { from: number; to: number } | null {
    this.replaySubject = this.replayBy = null
    // (a whistle's replay comes back to the moment it left: a landing all the same, or the director finishes the old shot for a blink)
    if (this.replayCam) this.dirLastT = -1
    if (goalAbsT === null || !this.timeline) {
      this.replayCam = null
      this.replaysAhead.clear()
      this.replayChores.length = 0
      return null
    }
    const key = this.replayKey(goalAbsT, opts), begun = this.replayChores.findIndex((c) => c.key === key)
    // (ready; or begun, and the rest of it now; or never foretold. A second angle's plan stays for its own cut)
    const plan = this.replaysAhead.get(key) ?? atOnce(begun < 0 ? this.replaySteps(goalAbsT, opts) : this.replayChores.splice(begun, 1)[0]!.steps)
    this.replaysAhead.delete(key)
    this.replayCam = plan.cam
    this.replaySubject = opts.subject ?? null
    this.replayBy = opts.by ?? null
    return plan.keep
  }
  /**
   * This replay is coming: where its cameras stand is worked out now, a step a picture, while the call or the celebration is on. On
   * the frame of the cut it was all done at once, on top of putting everybody in his new place: the hitch as a replay started.
   */
  foreseeReplay(goalAbsT: number, opts: ReplayTerms = {}): void {
    const key = this.replayKey(goalAbsT, opts)
    if (!this.timeline || this.replaysAhead.has(key) || this.replayChores.some((c) => c.key === key)) return
    this.replayChores.push({ key, steps: this.replaySteps(goalAbsT, opts) })
  }
  private replayChores: Array<{ key: string; steps: Generator<undefined, ReplayPlan, undefined> }> = []
  private readonly replaysAhead = new Map<string, ReplayPlan>()
  // (the picture's shape is part of it: what fits in a narrow window is not what fits in a wide one)
  private replayKey(goalAbsT: number, opts: ReplayTerms): string { return JSON.stringify([goalAbsT, opts, this.camera.aspect.toFixed(3)]) }
  private replayChore(): void {
    const c = this.replayChores[0], r = c?.steps.next()
    if (!c || !r?.done) return
    this.replayChores.shift()
    this.replaysAhead.set(c.key, r.value)
  }
  private *replaySteps(goalAbsT: number, opts: ReplayTerms): Generator<undefined, ReplayPlan, undefined> {
    const s = this.timeline?.sampleAt(goalAbsT)
    const net = opts.net ?? (s && s.puck.x < 0 ? -1 : 1)
    const finish = opts.finishS ?? REPLAY_CAM.behindNetS
    const view = !opts.mode || opts.mode === 'auto' || opts.mode === 'behindNet' || opts.mode === 'save'
      ? yield* netViewSteps((t) => {
        const q = this.timeline?.sampleAt(t)
        return q ? { puck: { x: normXtoWorld(q.puck.x), z: normYtoWorld(q.puck.y) }, men: [...q.home, ...q.away, q.homeGoalie, q.awayGoalie].map((m) => ({ x: normXtoWorld(m.x), z: normYtoWorld(m.y) })) } : null
      }, goalAbsT, net, finish, opts.mode === 'behindNet' || opts.mode === 'save' ? finish : opts.finishS ?? 0.9)
      : null
    yield
    const open = yield* openingSteps((t) => {
      const q = this.deadAt(t) === null ? this.timeline?.sampleAt(Math.max(0, t)) : null
      return q ? { puck: { x: normXtoWorld(q.puck.x), z: normYtoWorld(q.puck.y) }, men: [...q.home, ...q.away].map((m) => ({ x: normXtoWorld(m.x), z: normYtoWorld(m.y) })) } : null
    }, goalAbsT, net, view?.finishS ?? finish, this.camera.aspect, opts.from === undefined ? undefined : goalAbsT - opts.from, opts.fromEnd)
    yield
    const subject = opts.subject
    // (the crew too, by the rule that sends them: a linesman stood in front of a hook from its first moment to its last)
    const crewFrom = goalAbsT - 1.6, crew: Array<Array<{ x: number; z: number }>> = []
    if (opts.mode === 'tight') {
      let zone = 0
      for (let t = crewFrom; t <= goalAbsT + 1.7; t += 0.15) {
        const ahead = this.timeline?.sampleAt(Math.min(goalAbsT + 1.7, t + PACE.aheadS))
        zone = readZone(zone, normXtoWorld(ahead?.puck.x ?? 0))
        const to = Object.values(officialSpots(zone, null)), was = crew.at(-1)
        crew.push(was ? was.map((p, i) => {
          const d = Math.hypot(to[i]!.x - p.x, to[i]!.z - p.z), k = Math.min(1, (CREW_FTS * 0.15) / (d || 1))
          return { x: p.x + (to[i]!.x - p.x) * k, z: p.z + (to[i]!.z - p.z) * k }
        }) : to)
      }
    }
    const tight = opts.mode === 'tight' && subject
      ? planTight((t) => {
        const q = this.timeline?.sampleAt(t)
        if (!q) return null
        const all = [...q.home.map((m, i) => ({ m, id: q.homeIds?.[i] })), ...q.away.map((m, i) => ({ m, id: q.awayIds?.[i] })), { m: q.homeGoalie, id: undefined }, { m: q.awayGoalie, id: undefined }]
          .map((k) => ({ x: normXtoWorld(k.m.x), z: normYtoWorld(k.m.y), id: k.id as string | undefined }))
        const him = all.find((k) => k.id === subject)
        const by = opts.by ? all.find((k) => k.id === opts.by) : undefined
        return him ? { him, men: [...all.filter((k) => k !== him), ...(crew[Math.max(0, Math.min(crew.length - 1, Math.round((t - crewFrom) / 0.15)))] ?? [])], ...(by ? { by } : {}) } : null
      }, goalAbsT)
      : undefined
    yield
    const save = opts.mode === 'save'
      ? planSave((t) => {
        const q = this.timeline?.sampleAt(Math.max(0, t)) // (after the whistle too: the men skate on through the picture)
        if (!q) return null
        const w = (m: { x: number; y: number }): { x: number; z: number } => ({ x: normXtoWorld(m.x), z: normYtoWorld(m.y) })
        const [k, o] = Math.abs(normXtoWorld(q.homeGoalie.x) - net * 89) < Math.abs(normXtoWorld(q.awayGoalie.x) - net * 89) ? [q.homeGoalie, q.awayGoalie] : [q.awayGoalie, q.homeGoalie]
        return { puck: w(q.puck), keeper: w(k), men: [...q.home, ...q.away, o].map(w) }
      }, goalAbsT, net)
      : undefined
    const cam = new ReplayCamera(goalAbsT, net, { ...(save ? { save } : {}), ...(tight ? { tightStand: tight } : {}), ...(opts.by ? { near: true } : {}), railSide: open.railSide, opening: open.opening, ...(open.fromEnd ? { fromEnd: true } : {}), ...(open.closeStand ? { closeStand: open.closeStand } : {}), ...(opts.mode ? { mode: opts.mode } : {}), ...(opts.side ? { side: opts.side } : {}), ...(view ? { finishS: opts.mode === 'behindNet' || opts.mode === 'save' ? view.finishS : open.finishS ?? view.finishS, netZ: view.netZ } : {}), ...(opts.from !== undefined ? { from: opts.from } : {}), ...(save?.before !== undefined && save.after !== undefined ? { from: goalAbsT - save.before, to: goalAbsT + save.after } : {}),
      tape: (t) => { const q = this.timeline?.sampleAt(Math.max(0, t)); return q ? { puck: { x: normXtoWorld(q.puck.x), z: normYtoWorld(q.puck.y) } } : null } })
    // (its shots, a stretch a picture)
    yield* cam.plan(this.camera.aspect)
    return { cam, keep: save?.before !== undefined && save.after !== undefined ? { from: goalAbsT - save.before, to: goalAbsT + save.after } : null }
  }

  /** The replay package's tight clips follow a man (a hit replay: the man it was done to). */
  private replaySubject: string | null = null
  private replayBy: string | null = null
  /** Rivalry heat (story/rivalryHeat.ts), 0..1: the crowd never settles below it. */
  private crowdHeat = 0
  setCrowdHeat(h: number): void {
    this.crowdHeat = Math.max(0, Math.min(1, h))
  }

  private moment: { until: number; crowd: number } | null = null
  private tribute: { t: BoardTribute; id: string; from: number; holdMs: number; up: string } | null = null
  /** The picture is on the tribute video: the cut to the next draw waits for it. */
  get tributeUp(): boolean { return this.tribute !== null && performance.now() - this.tribute.from < this.tribute.holdMs }
  /** The tribute video has the scoreboard for its time, then the score is back. */
  private tributeBoard(): void {
    const v = this.tribute
    if (!v) return
    const ms = performance.now() - v.from
    // (kept until the picture has left it; a goal takes the board back at once)
    if (ms >= v.holdMs + 800 || this.sinceGoal < 3.5) {
      this.tribute = null
      this.arena.setBoardGuest(null)
      return
    }
    const c = this.arenaColours()
    const g = tributePicture(v.t, tributeScene(ms, v.holdMs), { name: this.colors.homeName ?? 'Home', colour: c.home, accent: c.homeAccent, crest: this.arena.homeCrest as BoardArt | null }, this.showFace(v.id))
    if (g.key !== v.up) { v.up = g.key; this.arena.setBoardGuest(g) }
  }
  /**
   * Ceremonies through the arena: the crowd rises (standing ovation, banner,
   * tribute) or cheers, and the honoured player raises his stick. The rookie
   * lap needs a skated path — declined for now (the caption overlay runs).
   */
  playMoment(cue: MomentCue): boolean {
    const ch = MOMENT_CHOREOGRAPHY[cue.moment]
    if (!ch || cue.moment === 'rookieLap') return false
    if (cue.tribute) this.tribute = { t: cue.tribute, id: cue.playerId ?? '', from: performance.now(), holdMs: cue.holdMs, up: '' }
    this.moment = { until: performance.now() + cue.holdMs, crowd: ch.crowd === 'standing' ? 0.8 : ch.crowd === 'cheer' ? 0.5 : 0 }
    if (cue.playerId && ch.poses.includes('stickRaise')) {
      const p = this.allPoses().find((q) => q.playerId === cue.playerId && q.rig.visible)
      if (p) p.armsTimer = Math.max(p.armsTimer, Math.min(6, cue.holdMs / 1000))
    }
    return true
  }

  /** Who is under a point of the picture (CSS px in the host): a man's name plate, or his body. 'referee' / 'linesman' for an official. */
  pickPlayer(x: number, y: number): string | null {
    const all = this.allPoses()
    for (const l of this.labelRects) {
      if (x < l.left || x > l.left + l.w || y < l.top || y > l.top + l.h) continue
      const p = all.find((q) => `${q.team}:${q.rig.slot}` === l.key)
      if (p?.playerId) return p.playerId as string
    }
    const el = this.renderer.domElement
    const at = (p: PlayerPose, h: number): THREE.Vector3 => this.projTmp.set(p.worldX.pos, h, p.worldZ.pos).project(this.camera)
    let best: { id: string; z: number } | null = null
    for (const p of [...all, ...this.officials()]) {
      const id = p.official ? (this.referees.includes(p) ? REF_HELMET : LINESMAN_HELMET) : (p.playerId as string | null)
      if (!id || !p.rig.visible || p.mode === 'idle') continue
      const a = at(p, 0)
      if (a.z > 1) continue
      const fx = ((a.x + 1) / 2) * el.clientWidth
      const fy = ((1 - a.y) / 2) * el.clientHeight
      const z = a.z
      const b = at(p, 6.3)
      const hx = ((b.x + 1) / 2) * el.clientWidth
      const hy = ((1 - b.y) / 2) * el.clientHeight
      // his standing height on the screen, and about half of it either side (a man bent over his stick is wide)
      const tall = Math.max(16, fy - hy)
      if (y < hy - 4 || y > fy + 6 || Math.abs(x - (fx + hx) / 2) > Math.max(12, tall * 0.42)) continue
      if (!best || z < best.z) best = { id, z }
    }
    return best?.id ?? null
  }

  /** A player's head in CSS px on the host (for the on-ice goal / assist tag); null when off the ice or off camera. */
  projectPlayer(playerId: string): { x: number; y: number } | null {
    const p = this.allPoses().find((q) => q.playerId === playerId && q.rig.visible && q.mode !== 'idle')
    if (!p) return null
    const v = this.projTmp.set(p.worldX.pos, p.labelY || 6.5, p.worldZ.pos).project(this.camera)
    if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) return null
    const el = this.renderer.domElement
    return { x: ((v.x + 1) / 2) * el.clientWidth, y: ((1 - v.y) / 2) * el.clientHeight }
  }

  /** Where each director shot stands (world ft; +z = the benches' side, the main camera looks toward +z). */
  private shotTarget(cue: ShotCue): { px: number; py: number; pz: number; lx: number; ly: number; lz: number; fov: number } | null {
    const end = this.playFocusX >= 0 ? 1 : -1
    const side = cue.side ?? 'home'
    switch (cue.shot) {
      case 'goalReplay':
        // high in the corner behind the goal line, looking out at the play
        return { px: end * 96, py: 12, pz: -16, lx: end * 72, ly: 1, lz: this.playFocusZ * 0.5, fov: 34 }
      case 'saveReplay': {
        // the goalie at the end the play is in
        const gs = [this.homeGoaliePose, this.awayGoaliePose].filter((q): q is PlayerPose => !!q && q.rig.visible)
        const g = gs.sort((a, b) => Math.abs(a.worldX.pos - this.playFocusX) - Math.abs(b.worldX.pos - this.playFocusX))[0]
        const gx = g?.worldX.pos ?? end * 86
        const gz = g?.worldZ.pos ?? 0
        const ge = gx >= 0 ? 1 : -1
        return { px: gx - ge * 26, py: 7, pz: gz - 12, lx: gx, ly: 2.2, lz: gz, fov: 26 }
      }
      case 'benchReaction':
      case 'coachCloseup':
        // never a close-up of the bench (the owner, 2026-12-21): null keeps the game camera
        return BENCH_CLOSEUPS ? this.benchShot(cue.shot === 'coachCloseup' ? 'coach' : 'bench', side, cue.playerId) : null
      case 'crowd':
        return { px: this.playFocusX * 0.3, py: 10, pz: -4, lx: this.playFocusX * 0.3 + (side === 'home' ? -18 : 18), ly: 22, lz: RINK_HALF_W + 40, fov: 30 }
      case 'jumbotron':
        return { px: 0, py: 42, pz: -78, lx: 0, ly: 63, lz: 0, fov: 22 } // (the whole screen, clock and all)
      case 'faceoffClose':
        return { px: 0, py: 5.5, pz: -21, lx: 0, ly: 1.4, lz: 0, fov: 22 }
      case 'lineups':
      case 'anthem': {
        const bl = side === 'home' ? -25 : 25
        return { px: bl, py: 6, pz: -36, lx: bl, ly: 3.2, lz: 6, fov: cue.shot === 'anthem' ? 35 : 28 }
      }
      case 'establishing':
        return { px: 0, py: 78, pz: -150, lx: 0, ly: 4, lz: 0, fov: 55 }
      case 'penaltyBox':
        return cue.playerId ? this.cutTarget({ kind: 'penalty', players: [cue.playerId], holdMs: cue.holdMs }) : null
      default:
        return null
    }
  }

  /**
   * A bench shot (owner: "cutting to the bench shows nobody"): from the ice in
   * front of the bench, a little above the dasher, on the people who are there.
   * With a player it frames HIM (the benched man, the captain rallying) and is
   * declined when he is not on the bench; the coach shot frames the coach. No
   * people drawn there = no shot (the host keeps the game camera).
   */
  private benchShot(kind: 'bench' | 'coach', side: 'home' | 'away', playerId?: string): { px: number; py: number; pz: number; lx: number; ly: number; lz: number; fov: number } | null {
    if (!this.directorFix) {
      // DEV A/B baseline (--director=off): the old fixed bench angle, people or not
      const bx = BENCH_GATE[side].x
      const coach = kind === 'coach'
      return { px: bx + (coach ? 4 : 0), py: coach ? 6.5 : 7, pz: RINK_HALF_W - 22, lx: bx, ly: coach ? 5.8 : 4.6, lz: RINK_HALF_W + (coach ? 6.5 : 4.9), fov: coach ? 14 : 24 }
    }
    const b = this.bench?.[side]
    if (!b) return null
    const head = (f: BenchFig): { x: number; y: number; z: number } => f.headAt ?? { x: f.pos.x, y: f.spot!.y + 4.4, z: f.pos.z }
    // from the centre-ice side of the bench: the shoulder numbers and the faces both read
    const at = (h: { x: number; y: number; z: number }, back: number, up: number, fov: number, side = 13) => {
      const toward = Math.sign(h.x) === 0 ? 0 : -Math.sign(h.x)
      return { px: h.x + toward * side, py: h.y + up, pz: h.z - back, lx: h.x, ly: h.y - 0.4, lz: h.z, fov }
    }
    if (kind === 'coach') {
      const c = b.coach
      if (!c || !c.shown || !c.spot) return null
      return at(head(c), 26, 4.5, 13, 5)
    }
    if (playerId) {
      const f = this.benchFigOf(playerId)
      // he must be on THIS bench (not on the ice, not in the box)
      if (!f || f.team !== side || !f.spot || f.spot.z < 0) return null
      return at(head(f), 24, 5, 15)
    }
    const on = b.skaters.filter((f) => f.shown && f.spot && f.spot.z > 0)
    if (on.length === 0) return null
    // the middle of the bench's people (the busiest stretch, not the empty end)
    const xs = on.map((f) => f.pos.x).sort((a, c) => a - c)
    const mid = xs[Math.floor(xs.length / 2)]!
    return at({ x: mid, y: 5.0, z: 46.2 }, 28, 9, 23)
  }

  /** Everybody on the ice but him (null: everybody), officials too (for a close shot's clear line). */
  private othersThan(him: PlayerPose | null, until?: number): Mover[] {
    return [...this.allPoses(), ...this.officials()].filter((q) => q !== him && q.rig.visible).map((q) => ({ x: q.worldX.pos, z: q.worldZ.pos, vx: q.vx, vz: q.vz, ...((!him || him.official) && q.official ? { aside: true } : {}), ...(until !== undefined ? this.laterOf(q, until) : {}) }))
  }
  /** Where the tape has a man over the next seconds (LATER_S, as far as the shot's end `until`), so a close shot opens on the side nobody will cross; an official: on his way to where he is sent. */
  private laterOf(p: PlayerPose, until: number): { later?: Array<{ x: number; z: number }>; withFt?: number } {
    const id = p.playerId as string | null
    const goal = this.crewGoal.get(p)
    // (a linesman sets off for the next dot at the whistle: he crossed in front of the referee making the call)
    if (goal) return { later: onHisWay({ x: p.worldX.pos, z: p.worldZ.pos }, goal, goal.v), withFt: 1.5 }
    if (id === null || p.official) return {}
    // (a goalie stays about where he is, and nobody hugs him: a defenceman a stride away hides him)
    if (p.rig.goalie) return { later: LATER_S.map(() => ({ x: p.worldX.pos, z: p.worldZ.pos })), withFt: 1.5 }
    const later: Array<{ x: number; z: number }> = []
    for (const s of LATER_S) {
      const q = this.timeline?.sampleAt(Math.max(this.clockPos, Math.min(until, this.clockPos + s)))
      const h = q?.homeIds?.findIndex((k) => k === id) ?? -1
      const a = q?.awayIds?.findIndex((k) => k === id) ?? -1
      const at = h >= 0 ? q?.home[h] : a >= 0 ? q?.away[a] : undefined
      if (!at) return {}
      later.push({ x: normXtoWorld(at.x), z: normYtoWorld(at.y) })
    }
    return { later }
  }
  /** The middle of the two ways the referee turns while he makes a penalty call (world bearing). */
  private callFacing: number | null = null
  /** Where each official is sent, and how fast (updateOfficials). */
  private readonly crewGoal = new Map<PlayerPose, { x: number; z: number; v: number }>()
  /** While a referee signals a penalty: where the other officials go to leave him alone in the picture (chosen once a call). */
  /** When each bench was last changing (game s). */
  private readonly benchBusy = { home: -Infinity, away: -Infinity }
  private readonly crewRoom = new Map<PlayerPose, { x: number; z: number }>()
  /** The middle of the two ways a referee at (x, z) turns for a penalty: to the man, and to the ice when he reports it. */
  private callTurn(x: number, z: number, toX: number, toZ: number): number {
    const b = signFacing(x, z, toX, toZ, false)
    const r = signFacing(x, z, 0, -RINK_HALF_W, true)
    return Math.atan2(Math.sin(b) + Math.sin(r), Math.cos(b) + Math.cos(r))
  }
  /** Where `l`, wanted at `to`, goes while the referee `him` signals. */
  private roomFor(l: PlayerPose, him: PlayerPose, to: { x: number; z: number }): { x: number; z: number } {
    const was = this.crewRoom.get(l)
    if (was) return was
    const now = { x: him.worldX.pos, z: him.worldZ.pos }
    const room = roomForReferee({ x: l.worldX.pos, z: l.worldZ.pos }, to, [now, this.crewRoom.get(him) ?? now].map((h) => ({ him: { x: h.x, z: h.z }, lens: refereeLens(h, this.callFacing ?? 0), walks: [-0.8, 0.8].map((w) => refereeLens(h, this.callFacing ?? 0, w)) })))
    this.crewRoom.set(l, room)
    return room
  }
  /** The scorer's close-up walks round him when somebody comes between him and the lens. */
  private readonly cellyLine = new ClearLine()

  /** Camera for the current post-goal phase (null = the normal game camera). */
  private goalSeqTarget(): ReturnType<typeof broadcastFraming> | null {
    const g = this.goalSeq!
    const ph = goalPhaseAt(g.t)
    if (ph === 'hold' || ph === 'done') return null
    // the wide shot to the bench and the glove taps along it frame the bench figures: off (owner, 2026-12-21)
    if (!BENCH_CLOSEUPS && ph !== 'celly') return null
    const p = this.allPoses().find((q) => q.playerId === g.scorer && q.rig.visible)
    if (!p) return null
    const x = p.worldX.pos
    const z = p.worldZ.pos
    // (only once he is going ALONG the boards: on his way in to them the lens ahead of him looked at empty ice)
    if (ph === 'crowd' && (g.tap || (this.clockPos - this.dirHomeAt > 1.4 && z > RINK_HALF_W - 9 && Math.abs(x - BENCH_CX[g.side]) < 26 && Math.abs(p.vx) > 4 && Math.abs(p.vx) > 1.5 * Math.abs(p.vz)))) {
      if (!g.tap) { g.tap = true; g.tapDir = Math.sign(p.vx) }
      // the glove taps: from out on the ice a little ahead of him, level with the gloves, as he comes along the
      // bench (a lens on the boards looking out was tried: he is two feet from it and out of the picture at once)
      const dir = g.tapDir ?? 1
      // further out and tighter (2026-12-13): at 13 ft a teammate on the inside skated through the lens and a
      // helmet filled the frame; from 21 ft at 22 deg the line and the gloves over the boards fill it instead
      return { px: x + dir * 7, py: 5.0, pz: z - 21, lx: x + dir * 1.5, ly: 4.0, lz: z + 1.0, fov: 22 }
    }
    // from the centre-ice side (boards and glass behind him), above head height so the huddle is not in the lens
    const a = this.gather && ph === 'celly'
      ? this.gather.view(x,z,this.gather.viewOffset === undefined ? [...this.allPoses(),...this.officials()]
        .filter(q => q !== p && q.rig.visible).flatMap(q => [0, .35, .75].map(t => ({
          x: q.worldX.pos + (q.vx - p.vx) * t, z: q.worldZ.pos + (q.vz - p.vz) * t,
        }))) : [])
      : goalAngle(x,z)
    const wide = ph !== 'celly'
    const glide = !!this.gather?.glide
    const d = wide ? 30 : glide ? 17 : 20
    const b = ph !== 'celly' ? a : this.cellyLine.step(this.clockPos, { x, z, vx: p.vx, vz: p.vz }, a, d, this.othersThan(p), (c) => Math.abs(c.x) < 97 && Math.abs(c.z) < 40.5)
    return { px: x + Math.sin(b) * d, py: wide ? 9.5 : glide ? 7 : 10.5, pz: z + Math.cos(b) * d, lx: x, ly: glide ? 3.1 : 3.6, lz: z, fov: wide ? 32 : 31 }
  }

  /**
   * Club branding in the arena (image URLs / data URLs from the mod logo
   * pack): the HOME logo at centre ice, on dasher panels, the ribbon board and
   * behind the benches; home AND away on the video board's matchup. A key left
   * out is unchanged; null clears it (the league roundel / plain boards).
   * Resolves once the images have loaded (a failed image counts as none).
   */
  async setTeamLogos(logos: { home?: string | null; away?: string | null }): Promise<void> {
    const kits = [this.homeKit, this.awayKit]
    const load = async (url: string | null | undefined): Promise<HTMLImageElement | null> => {
      if (!url) return null
      const img = new Image()
      img.decoding = 'async'
      img.src = url
      try {
        await img.decode()
        return img
      } catch {
        return null
      }
    }
    const [home, away] = await Promise.all([load(logos.home), load(logos.away)])
    this.arena.setLogos({
      ...(logos.home !== undefined ? { home } : {}),
      ...(logos.away !== undefined ? { away } : {}),
    })
    const on = [this.homeKit, this.awayKit]
    if (logos.home !== undefined && on[0] === kits[0]) this.sewLogo('home', home, logos.home)
    if (logos.away !== undefined && on[1] === kits[1]) this.sewLogo('away', away, logos.away)
  }

  /** The picture each side's sweaters wear, and the men still to be given it, one a frame: those on the ice, then the bench. */
  private readonly sewn = { home: null as string | null, away: null as string | null }
  private readonly toSew = { ice: [] as Array<() => void>, bench: [] as Array<() => void> }

  /** The club's logo picture on its sweaters. The crest it is drawn with already (a club of ours) needs nothing. */
  private sewLogo(team: 'home' | 'away', img: HTMLImageElement | null, url: string | null): void {
    const kit = team === 'home' ? this.homeKit : this.awayKit
    if (this.sewn[team] === url && !!kit.logo === !!img) return
    this.sewn[team] = url
    const had = kit.logo
    kit.logo = img && kit.art?.crest.image !== url ? sewLogo(img, edgeOf(kit)) ?? undefined : undefined
    if (kit.logo === had) return
    const repaint = (rig: AthleteRig, bench: boolean): boolean => {
      const atlas = bench ? this.benchOwnerAtlas : this.ownerAtlas
      if (!atlas || !this.ownerPainter || !this.owner || (rig.goalie && !this.owner.goalie)) return false
      if (!this.ownerPainter.repaintCrests(atlas, rig.slot, this.freshRigs.has(rig) ? 'new' : rig.goalie ? 'goalie' : 'skater', kit)) return false
      ;(bench ? this.benchOwnerUp : this.ownerAtlasUp)?.mark(slotRect(atlas, rig.slot))
      if (bench) this.benchDirty = true
      else this.ownerAtlasDirty = true
      return true
    }
    const ice = this.allPoses().filter((p) => p.team === team).sort((a, b) => Number(b.rig.visible) - Number(a.rig.visible)) // (who is in the picture first)
    for (const p of ice) this.toSew.ice.push(() => { if (!repaint(p.rig, false)) this.paintSlot(p) })
    for (const f of this.benchFigs()) if (f.team === team && f.rig.kit === kit) this.toSew.bench.push(() => { if (!repaint(f.rig, true)) f.id = null }) // (painted whole when he is next seated)
  }

  /** Dev harness only (the contact sheet): hold the camera on one bench's group shot; null = off. */
  debugBench(side: 'home' | 'away' | null, playerId?: string): boolean {
    this.closeUpReq = null
    const t = side ? this.benchShot('bench', side, playerId) : null
    this.debugCam = t
    return t !== null
  }

  /** Dev harness only: pin the camera to a fixed pose (null = normal presets). */
  setDebugCamera(pose: { px: number; py: number; pz: number; lx: number; ly: number; lz: number; fov?: number } | null): void {
    this.debugCam = pose
  }
  private debugCam: { px: number; py: number; pz: number; lx: number; ly: number; lz: number; fov?: number } | null = null

  /** Dev/perf probe: draw calls, triangles, CPU ms per frame (EMA). */
  /**
   * Dev harness only: play a clip on one player (team slot index; goalie =
   * index 99), optionally frozen at time `at` (speed 0) for close-ups.
   */
  debugClip(team: 'home' | 'away', index: number, name: string, at = 0, freeze = false): boolean {
    const p = index === 99 ? (team === 'home' ? this.homeGoaliePose : this.awayGoaliePose) : (team === 'home' ? this.homePoses : this.awayPoses)[index]
    if (!p?.layer) return false
    p.layer.clear()
    return p.layer.play(name, { at, speed: freeze ? 0 : 1, fadeless: freeze })
  }

  debugInfo(): { calls: number; triangles: number; cpuMs: number; athleteDraws: number; quality: number; athletes: string } {
    return {
      athletes: this.owner ? `owner/${this.locoMode}` : this.assets ? `blender/${this.locoMode}` : 'procedural',
      quality: this.quality,
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      cpuMs: +this.cpuMsAvg.toFixed(2),
      athleteDraws: this.batch.drawCalls,
    }
  }

  // ── Animation loop ────────────────────────────────────────────────────────

  // ── DEV viewer-truth probe (viewerProbe.ts) ─────────────────────────────
  private lastSnap: PosSnapshot | null = null
  /** Harness ?take=0: the gap to a man's blade closed at full force as he gets the puck. */
  softTake = true
  private taking: Take | null = null
  private puckVel = { x: 0, z: 0 }
  /** `keep`: 0 when he only touches it, 1 when he carries it off (keeps). */
  private pickup: { id: string; at: number; x: number; z: number; mx: number; mz: number; keep: number } | null = null

  // Locate the possession boundary once per loose puck, on playback time.
  // Aim at the meeting point, not the fast-moving puck upstream of it.
  private anticipatePickup(t: number, snap: PosSnapshot, seek: boolean): void {
    const tl = this.timeline
    if (seek || !tl || this.pickup && (t < this.pickup.at - CATCH.lookS - 0.01 || t > this.pickup.at + CATCH.settleS)) this.pickup = null
    if (!tl || this.pickup || snap.carrier !== null || this.goalSeq) return
    let lo = t
    let hi = t + CATCH.lookS
    const next = tl.sampleAt(hi)
    if (!next?.carrier) return
    for (let i = 0; i < 8; i++) {
      const mid = (lo + hi) / 2
      if (tl.sampleAt(mid)?.carrier === next.carrier) hi = mid
      else lo = mid
    }
    const meet = tl.sampleAt(hi)
    if (!meet) return
    const h = meet.homeIds?.indexOf(next.carrier) ?? -1
    const man = h >= 0 ? meet.home[h] : meet.away[meet.awayIds?.indexOf(next.carrier) ?? -1]
    const x = normXtoWorld(meet.puck.x), z = normYtoWorld(meet.puck.y)
    this.pickup = { id: next.carrier, at: hi, x, z, mx: man ? normXtoWorld(man.x) : x, mz: man ? normYtoWorld(man.y) : z, keep: this.softTake ? keeps(this.staysFor(next.carrier, hi)) : 1 }
  }
  /** How long he has it from `t` on (s, as far as a carry goes). */
  private staysFor(id: string, t: number): number {
    let s = 0
    while (s < GAIN.keepS && this.timeline?.sampleAt(t + s + 0.03)?.carrier === id) s += 0.03
    return s
  }
  private probeSink: ProbeSink | null = null
  private readonly probePrevQ = new WeakMap<AthleteRig, THREE.Quaternion[]>()
  private readonly probeV = new THREE.Vector3()

  /** DEV ONLY: receive what was DRAWN after every rendered frame (null detaches). */
  setProbeSink(sink: ProbeSink | null): void {
    this.probeSink = sink
  }

  /** DEV ONLY: the geometry the viewer-truth detectors judge against. */
  probeGeometry(): ProbeGeometry {
    return {
      rinkHalfL: 100, rinkHalfW: RINK_HALF_W,
      benchGates: { home: { ...BENCH_GATE.home }, away: { ...BENCH_GATE.away } },
      penaltyBoxes: { home: { x: PENALTY_BOX.home.x, z: -(RINK_HALF_W - 1.5) }, away: { x: PENALTY_BOX.away.x, z: -(RINK_HALF_W - 1.5) } },
      faceoffDots: { ...ICE_DOTS },
    }
  }

  /** How one drawn skater holds his stick now (gripTruth.ts), with the context the detector needs. */
  private gripOf(p: PlayerPose): { sample: GripSample; lance: boolean; oneHand: boolean; carrying: boolean; swing: boolean; state: string; speedFt: number } | null {
    const sample = measureGrip(p.rig)
    if (!sample) return null
    const id = p.playerId as string | null
    const carrying = id !== null && id === (this.lastCarrier as string | null) && this.choreo?.windupActor(this.clockPos) !== id
    const swing = !!p.layer?.playing.some((n) => ACTION_CLIP.test(n))
    return { sample, lance: isLance(sample), oneHand: isOneHanded(sample), carrying, swing, state: p.rig.gripState ?? 'n/a', speedFt: Math.hypot(p.vx, p.vz) }
  }

  /** VT28 (dev probe): how one drawn skater stands, holds his stick and bends his arms (postureTruth.ts). */
  private postureOf(p: PlayerPose): { posture?: ProbePosture } {
    const s = measurePosture(p.rig)
    if (!s) return {}
    const r0 = (x: number) => Math.round(x)
    const r2 = (x: number) => Math.round(x * 100) / 100
    const busy = (p.layer?.bodyBusy() ?? 0) > 0.5 || !!p.layer?.playing.some((n) => n.startsWith('fight_'))
    return {
      posture: {
        torso: r0(s.torso), head: r0(s.head), knee: r0(s.knee), kneeAvg: r0(s.kneeAvg), hok: r2(s.hipOverKnee), shaft: r0(s.shaft), ahead: r2(s.bladeAhead), bladeY: r2(s.bladeY), topHip: r2(s.topOverHip),
        noStick: s.noStick, elbowBack: s.elbowBack, wrist: r0(s.wrist), twist: r0(s.twist), palmTop: r2(s.palmOffTop), palmLow: r2(s.palmOffLow), stickLen: r2(s.stickLen), busy,
      },
    }
  }

  /** Dev/harness: the drawn blade's centre to the drawn puck, over the ice (ft; W3 S4 VT17). */
  private bladeGap(p: PlayerPose): number {
    const w = p.rig.bladeWorld?.()
    if (!w) return NaN
    return Math.hypot(w.x - this.puckMesh.position.x, w.z - this.puckMesh.position.z)
  }

  /**
   * VT23 (dev probe): the drawn puck vs the drawn blade of the man who has it,
   * in screen px - while he carries it ('carry') and through his swing
   * ('windup'; the detector judges the swing's last frame, the release).
   */
  private puckContact(project: (x: number, y: number, z: number) => { sx: number; sy: number; onScreen: boolean }): { contact?: { id: string; kind: 'carry' | 'windup'; px: number } } {
    const wind = this.windupNow
    const actor = wind ?? ((this.lastCarrier as string | null) ?? null)
    if (actor === null) return {}
    const p = this.allPoses().find((q) => q.playerId === actor && q.rig.visible && q.mode === 'play')
    const bw = p?.rig.bladeWorld?.()
    if (!p || !bw) return {}
    const pm = this.puckMesh.position
    const a = project(bw.x, bw.y, bw.z)
    const b = project(pm.x, 0, pm.z)
    if (!a.onScreen || !b.onScreen) return {}
    return { contact: { id: actor, kind: wind !== null ? 'windup' : 'carry', px: Math.hypot(a.sx - b.sx, a.sy - b.sy) } }
  }
  /**
   * VT29 probe: during a fight, each fighter's drawn head on screen and whether
   * another man's body stands between the lens and it (the ray from the lens to
   * the helmet's centre passes within a torso / helmet radius of his spine or head).
   */
  private fightHeadsProbe(project: (x: number, y: number, z: number) => { sx: number; sy: number; onScreen: boolean }): { fightHeads?: NonNullable<ProbeFrame['fightHeads']> } {
    const fp = this.fightPair(this.clockPos)
    if (!fp) return {}
    const cam = this.camera.position
    const people = [...this.allPoses(), ...this.officials()].filter((p) => p.rig.visible)
    const at = (b: THREE.Bone): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld)
    const out: NonNullable<ProbeFrame['fightHeads']> = []
    for (const [pose, id] of [[fp.h, fp.f.home], [fp.a, fp.f.away]] as const) {
      const H = at(pose.rig.bones.head).add(new THREE.Vector3(0, HELMET_UP_FT, 0))
      const q = project(H.x, H.y, H.z)
      const ray = H.clone().sub(cam)
      const len = ray.length()
      // the last half-foot is his own helmet
      const end = cam.clone().add(ray.multiplyScalar(Math.max(0, len - 0.5) / Math.max(1e-6, len)))
      let by: string | null = null
      let best = Infinity
      for (const o of people) {
        if (o === pose) continue
        const B = o.rig.bones
        const hip = at(B.hips)
        const neck = at(B.neck)
        const head = at(B.head).add(new THREE.Vector3(0, HELMET_UP_FT, 0))
        const dBody = segSegDist(cam, end, hip, neck)
        const dHead = segSegDist(cam, end, head, head)
        if (dBody.d < OCCLUDE_TORSO_FT || dHead.d < OCCLUDE_HELMET_FT) {
          const t = Math.min(dBody.d < OCCLUDE_TORSO_FT ? dBody.t : 1, dHead.d < OCCLUDE_HELMET_FT ? dHead.t : 1)
          if (t < best) { best = t; by = (o.playerId as string | null) ?? (o.official ? 'linesman' : 'rig') }
        }
      }
      out.push({ id, sx: q.sx, sy: q.sy, onScreen: q.onScreen, occludedBy: by })
    }
    return { fightHeads: out }
  }

  /** VT30 probe: each shooter's drawn blade (world ft) within half a second of his release. */
  private releaseBladesProbe(): { blades?: NonNullable<ProbeFrame['blades']> } {
    const out: NonNullable<ProbeFrame['blades']> = []
    for (const r of this.releases) {
      if (r.t < this.clockPos - 0.5) continue
      if (r.t > this.clockPos + 0.5) break
      const p = this.allPoses().find((q) => q.playerId === r.by && q.rig.visible)
      const b = p?.rig.bladeWorld()
      if (b && !out.some((o) => o.id === r.by)) out.push({ id: r.by, x: b.x, z: b.z })
    }
    return out.length ? { blades: out } : {}
  }

  /** Dev/harness: every visible on-ice skater's grip this frame. */
  gripProbe(): Array<{ id: string | null; team: 'home' | 'away'; clips: string[] } & NonNullable<ReturnType<Rink3dRenderer['gripOf']>>> {
    const out: Array<{ id: string | null; team: 'home' | 'away'; clips: string[] } & NonNullable<ReturnType<Rink3dRenderer['gripOf']>>> = []
    for (const p of [...this.homePoses, ...this.awayPoses]) {
      if (!p.rig.visible || p.mode !== 'play') continue
      const g = this.gripOf(p)
      if (g) out.push({ id: p.playerId as string | null, team: p.team, clips: p.layer?.playing ?? [], ...g })
    }
    return out
  }

  private emitProbe(dt: number): void {
    const sink = this.probeSink
    if (!sink) return
    const canvas = this.renderer.domElement
    const w = canvas.clientWidth || 1
    const h = canvas.clientHeight || 1
    const v = this.probeV
    const project = (x: number, y: number, z: number): { sx: number; sy: number; onScreen: boolean } => {
      v.set(x, y, z).project(this.camera)
      return { sx: ((v.x + 1) / 2) * w, sy: ((1 - v.y) / 2) * h, onScreen: v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 }
    }
    const sim = new Map<string, { x: number; z: number }>()
    const snap = this.lastSnap
    if (snap) {
      snap.home.forEach((p, k) => { const id = snap.homeIds?.[k]; if (id) sim.set(id as string, { x: normXtoWorld(p.x), z: normYtoWorld(p.y) }) })
      snap.away.forEach((p, k) => { const id = snap.awayIds?.[k]; if (id) sim.set(id as string, { x: normXtoWorld(p.x), z: normYtoWorld(p.y) }) })
      if (snap.homeGoalieId) sim.set(snap.homeGoalieId as string, { x: normXtoWorld(snap.homeGoalie.x), z: normYtoWorld(snap.homeGoalie.y) })
      if (snap.awayGoalieId) sim.set(snap.awayGoalieId as string, { x: normXtoWorld(snap.awayGoalie.x), z: normYtoWorld(snap.awayGoalie.y) })
    }
    const CORE = ['hips', 'spine', 'chest', 'neck', 'head'] as const
    const rigs: ProbeRig[] = []
    const goalies = [this.homeGoaliePose, this.awayGoaliePose]
    for (const p of this.allPoses()) {
      const goalie = goalies.includes(p)
      const rig = p.rig
      const pr = project(p.worldX.pos, 3, p.worldZ.pos)
      const id = (p.playerId as string | null) ?? null
      const sp = id ? sim.get(id) : undefined
      // body-core bone angular speed (the motion-probe "pop" measure), per wall second
      let boneW = 0
      const bones = rig.bones as unknown as Record<string, THREE.Bone | undefined>
      const prev = this.probePrevQ.get(rig)
      const cur: THREE.Quaternion[] = []
      CORE.forEach((n, i) => {
        const b = bones[n]
        const q = b ? b.quaternion.clone() : new THREE.Quaternion()
        cur.push(q)
        const pq = prev?.[i]
        if (pq && dt > 0 && rig.root.visible !== false) boneW = Math.max(boneW, pq.angleTo(q) / dt)
      })
      this.probePrevQ.set(rig, cur)
      const grip = !goalie && rig.visible && p.mode !== 'idle' ? this.gripOf(p) : null
      const off = this.hitPhys?.offsetOf(rig) ?? { x: 0, z: 0 }
      rigs.push({
        team: p.team, goalie, id, mode: goalie ? 'play' : p.mode, visible: rig.visible,
        x: p.worldX.pos + off.x, z: p.worldZ.pos + off.z, sx: pr.sx, sy: pr.sy, onScreen: pr.onScreen,
        chest: this.chestOf(rig),
        simX: sp ? sp.x : null, simZ: sp ? sp.z : null, boneW,
        label: this.labelRects.some((l) => l.key === `${p.team}:${rig.slot}`),
        ...(grip ? { grip: { lance: grip.lance, oneHand: grip.oneHand, bladeY: grip.sample.bladeY, carrying: grip.carrying, swing: grip.swing, state: grip.state, ...(grip.carrying ? { puckGap: this.bladeGap(p) } : {}) } } : {}),
        ...(grip ? this.postureOf(p) : {}),
      })
    }
    const pm = this.puckMesh.position
    const pp = project(pm.x, pm.y, pm.z)
    sink({
      wall: performance.now() / 1000, dt, clock: this.clockPos, speed: this.speed, playing: this.playing, dead: this.deadAt(this.clockPos) !== null, w, h,
      cam: {
        x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z, fov: this.camera.fov, preset: this.camPreset,
        lx: this.camLook.x, ly: this.camLook.y, lz: this.camLook.z, nearCut: this.bcamActive ? this.bcam.nearCut : 0, cut: this.camCutFrame,
        keep: this.bcamActive ? this.lastKeep : 0, width: this.bcam.s.width.pos, ...(this.bcam.lastTarget ? { tlx: this.bcam.lastTarget.lx, tw: this.bcam.lastTarget.width } : {}),
      },
      puck: { x: pm.x, y: pm.y, z: pm.z, sx: pp.sx, sy: pp.sy, onScreen: pp.onScreen, simX: snap ? normXtoWorld(snap.puck.x) : NaN, simZ: snap ? normYtoWorld(snap.puck.y) : NaN },
      carrier: (snap?.carrier as string | null | undefined) ?? null,
      windup: this.choreo?.windupActor(this.clockPos) ?? null,
      goalSeq: this.goalSeq ? this.goalSeq.phase : null,
      goalSeqT: this.goalSeq ? this.goalSeq.t : null,
      rigs,
      ...(this.directorOn ? { director: this.dirShot ? { cam: this.dirShot.view.cam, why: this.dirShot.why } : null } : {}),
      shot: this.replayCam ? null : this.shot ? (this.shot.cut ? `cut:${this.shot.cut.kind}` : this.shot.cue.shot) : this.goalSeq && this.goalSeq.phase !== 'hold' && this.goalSeq.phase !== 'done' && this.goalSeqTarget() ? `goal:${this.goalSeq.phase}` : null,
      offIce: (() => {
        let bench = 0
        let box = 0
        for (const f of this.benchFigs()) {
          if (!f.rig.visible || !f.spot) continue
          const hd = f.headAt ?? { x: f.pos.x, y: f.spot.y + 4.2, z: f.pos.z }
          const q = project(hd.x, hd.y, hd.z)
          if (!q.onScreen) continue
          if (f.spot.z < 0) box++
          else bench++
        }
        return { bench, box }
      })(),
      ...this.puckContact(project),
      ...this.fightHeadsProbe(project),
      ...this.releaseBladesProbe(),
      ...(() => {
        // the sim's contact points of hits right at this clock (VT11: the drawn bodies meet there)
        const c = this.hits.filter((x) => Math.abs(x.t - this.clockPos) <= 0.25).map((x) => ({ t: x.t, by: x.by, on: x.on, x: x.x, z: x.z }))
        return c.length ? { contacts: c } : {}
      })(),
    })
  }

  /** A camera close on a man looks through what is on the glass behind him (rinkWall.ts), whether or not it has a lens blur. */
  private focusGlass(dt: number): void {
    const cam = this.camera, v = this.lensV
    let d = 1e4
    for (const p of this.allPoses()) {
      if (!p.rig.visible || p.mode !== 'play') continue
      const z = -v.set(p.worldX.pos, 3.5, p.worldZ.pos).applyMatrix4(cam.matrixWorldInverse).z
      // (how big he is in the picture says whether he is what it is about)
      if (z < 3 || z > d || 6 / (2 * z * Math.tan((cam.fov * Math.PI) / 360)) < 0.4) continue
      v.applyMatrix4(cam.projectionMatrix)
      if (Math.abs(v.x) < 0.8) d = z
    }
    const f = this.arena.glassFocus
    // (eased as 1 / distance, as a focus ring turns; a cut opens in focus)
    f.value = this.camCutFrame ? d : 1 / (1 / f.value + (1 / d - 1 / f.value) * (1 - Math.pow(0.5, dt / 0.15)))
  }

  /** The closer cameras focus on the man in the middle of the picture, and hold the puck sharp with him while it is in play. */
  private focusLens(dt: number): void {
    const L = this.lensPass
    if (!L) return
    // (not through a man's own eyes, and not on a machine that is already dropping quality)
    // (the replay after a ride is not the ride: it was soft all through)
    const ride = !this.replayCam && this.dirShot?.view.cam === 'ride'
    const home = !this.replayCam && (this.dirShot?.view.cam === 'comingHome' || this.dirShot?.view.cam === 'together')
    // (the far stand is the subject: nothing soft)
    const bowl = !this.replayCam && (this.hatsView !== null || this.dirShot?.view.cam === 'bowl' || this.dirShot?.view.cam === 'hats')
    L.enabled = !this.attempt && this.wearer === null && !bowl && QUALITY_LADDER[this.quality]!.lens && (ride || home || (this.art?.spec.aperture ?? 0) > 0)
    L.opening = ride ? BENCH_RIDE.opening : home ? COMING_HOME.opening : L.aperture
    if (!L.enabled) return L.forget()
    const cam = this.camera
    cam.updateMatrixWorld()
    const v = this.lensV
    const see = (x: number, y: number, z: number): { off: number; d: number } => {
      const d = -v.set(x, y, z).applyMatrix4(cam.matrixWorldInverse).z
      v.applyMatrix4(cam.projectionMatrix)
      return { off: d > 1 && Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95 ? Math.hypot(v.x, v.y) : Infinity, d }
    }
    const by = this.debugCam // (a test camera is not where the game's own is: sharp on what that one looks at)
    let d = (by ? see(by.lx, by.ly, by.lz) : see(this.camLook.x, this.camLook.y, this.camLook.z)).d
    let best = 0.55
    // (a picture of the pregame that is about a man is sharp on him, wherever in it he is)
    const about = this.pre?.about(this.clockPos)
    // (a cut to named men is sharp on what it is aimed at: two fighters stand either side of the middle, and it was sharp on a man far behind, between them)
    const aimed = (!by && !this.replayCam && !!this.shot?.cut?.players?.length) || !!this.pre?.show.after
    for (const p of aimed ? [] : this.allPoses()) {
      if (!p.rig.visible || (p.mode !== 'play' && p.playerId !== about)) continue
      if (about && p.playerId === about) { d = see(p.worldX.pos, 3.5, p.worldZ.pos).d; break }
      const s = see(p.worldX.pos, 3.5, p.worldZ.pos)
      // the nearer of two men about as central is the subject
      const score = s.off + s.d * 0.004
      if ((ride || home) && p.playerId === (this.dirShot!.view as { who?: string }).who) { d = s.d; break }
      if (s.off < 0.55 && score < best) { best = score; d = s.d }
    }
    let near = Math.max(4, d), far = near
    const pk = this.puckMesh.position
    // (in a replay the puck in the net is what the shot is about)
    const at = this.puckMesh.visible && !this.pre?.show.after && (this.replayCam !== null || (!this.goalSeq && this.deadAt(this.clockPos) === null)) ? see(pk.x, pk.y, pk.z) : null
    if (at && at.off < Infinity) { near = Math.min(near, at.d); far = Math.max(far, at.d) }
    // (the bench is only a few feet behind him, inside the room the lens normally keeps sharp)
    if (ride) { near = d + LENS.roomFt - 2; far = d - LENS.roomFt + 1.2 }
    L.focus(near, far, dt, this.camCutFrame)
  }
  private readonly lensV = new THREE.Vector3()

  private steadyPace = true
  /** An even pace on a screen faster than the PC (steadyPace.ts), or every refresh it can; at once, also in a running game. ?pace=0 (harness): never even. */
  setSteadyPace(on: boolean): void {
    this.steadyPace = on && (typeof location === 'undefined' || new URLSearchParams(location.search).get('pace') !== '0')
    this.steady.forget()
  }
  /** What was found out about the screen, for the next match or clip. */
  private static screen: { refresh: number; share: number } | undefined
  private readonly steady = new SteadyPace(Rink3dRenderer.screen)
  /** The screen is about to refresh: a picture, or on a fast screen perhaps not this time. */
  private onScreen(time: number): void {
    if (!this.steadyPace) return this.animLoop(time)
    if (!this.steady.due(time)) return
    const t0 = performance.now()
    this.animLoop(time)
    this.steady.done(performance.now() - t0)
    if (this.steady.refresh > 0) Rink3dRenderer.screen = { refresh: this.steady.refresh, share: this.steady.share }
  }

  private animLoop(time: number): void {
    try { this.drawFrame(time) } catch (e) {
      if (!this.pre) throw e
      this.dropShow(e)
    }
  }
  private drawFrame(time: number): void {
    const t0 = performance.now()
    const dtMs = this.lastFrameTime === 0 ? 16 : time - this.lastFrameTime
    this.lastFrameTime = time
    // cap at 100ms to avoid spiral-of-death; a timestamp that runs BACKWARDS is a zero-length frame (a harness
    // taking the clock over stepped it back 5-6 s once: every playing clip got a negative time and sat at zero
    // weight until it had run that long again - a quarter of the skaters without their hold in every probe)
    // (one frame on from a pause: the same step a playing game takes, then held again)
    const one = this.oneFrame
    this.oneFrame = 0
    if (one > 0) this.playing = true
    const dt = one > 0 ? one / Math.max(0.01, this.speed * this.pace) : Math.min(Math.max(0, dtMs) / 1000, 0.1)
    this.wallTime += dt

    let put = false // (a cut of the show puts everybody in his place itself: not a second time in the same frame)
    if (this.pre && this.playing) {
      const part = this.pre.partAt(this.clockPos)
      this.dressAhead()
      this.clockPos += dt
      if (this.pre.show.after) {
        // (nothing follows it: the last picture stays)
        if (this.clockPos >= -0.1) { this.clockPos = -0.1; this.playing = false }
        else if (this.pre.partAt(this.clockPos) !== part) { this.preCut(); put = true }
      } else if (this.clockPos >= 0) {
        // (after the ceremony every man already stands where play begins; after a short show it is a cut)
        this.endPregame()
        if (!part.officials) { this.clockPos = 0; this.preCut(); put = true }
      }
      else if (this.pre.partAt(this.clockPos) !== part) { this.preCut(); put = true }
    } else if (this.playing && this.timeline) {
      this.clockPos += dt * this.speed * this.pace * this.goalPace(this.clockPos)
      const end = this.timeline.duration + this.tail
      if (this.clockPos >= end) {
        this.clockPos = end
        this.playing = false
      }
    }

    else try { this.chores.shift()?.() } catch (e) { this.chores.length = 0; console.error('[render3d] could not prepare the show:', e) }
    this.replayChore()

    // Animation time only advances while the game clock does — a paused game
    // is a frozen frame (crowd keeps breathing via wallTime).
    const simDt = this.playing ? dt * Math.min(this.speed, 4) : 0
    if (this.choreo) {
      // (after the horn the tape's next events are the next period's)
      const upTo = this.horn ? Math.min(this.clockPos, this.horn.at) : this.clockPos
      if (upTo > this.choreoClock) {
        this.choreo.tick(this.choreoClock, upTo)
        this.fightStager?.tick(this.choreoClock, upTo)
        this.injuryTick(this.choreoClock, upTo)
      }
      this.choreoClock = this.clockPos
    }
    if (!put) this.renderAt(this.clockPos, dt, simDt)
    this.updateMarks(dt, simDt)
    this.updateCues(this.clockPos, dt)
    this.wearer = null
    this.updateCamera(dt)
    const wearer = this.wearer as AthleteRig | null
    if (wearer) clearLens(this.camera.position,wearer,[...this.allPoses(),...this.officials()].map(p=>p.rig))
    this.updateMarkers()
    this.drawLabels()
    this.updateArena(dt)
    this.emit()
    // repainted jersey slots go up as sub-images (a full re-upload of the
    // atlas hitched 58–100 ms on every line change)
    ;(this.toSew.ice.shift() ?? this.toSew.bench.shift())?.()
    if (this.atlasDirty) {
      this.atlasUp?.flush()
      this.atlasDirty = false
    }
    if (this.benchDirty) {
      this.benchUp?.flush()
      this.benchOwnerUp?.flush()
      this.benchDirty = false
    }
    if (this.ownerAtlasDirty) {
      this.ownerAtlasUp?.flush()
      this.ownerAtlasDirty = false
    }
    this.adaptQuality(dtMs / 1000)
    this.renderer.info.reset()
    // one world-matrix pass per frame (not one per render call: reflection,
    // shadow and main passes each used to re-traverse the whole scene)
    this.parked.sort(this.camera, this.menOnIce())
    if (this.cloth.length) {
      const k = this.playing || one > 0 ? this.pace * this.goalPace(this.clockPos) : 0
      this.clothTurn++
      this.cloth.forEach((c, i) => {
        if (c instanceof Swing && this.parked.has(c.rig)) return c.away()
        const far = c.rig.root.position.distanceToSquared(this.camera.position), oneIn = far > 110 * 110 ? 4 : far > 55 * 55 ? 2 : 1
        c.step(simDt * k, (this.clothTurn + i) % oneIn !== 0)
      })
    }
    this.cullBench()
    this.worldMatrices()
    FollowSkeleton.begin()
    this.pictures++
    if (QUALITY_LADDER[this.quality]!.visor && !this.arenaTaken && this.pictures > 2) {
      const ice = this.arena.reflectUniforms.uReflectStrength, was = ice.value
      ice.value = 0
      // (always of the lit house, also when a game opens in the dark)
      const h = { ...this.house }, dim = h.stands !== 1 || h.signs !== 1 || h.rig !== 1
      if (dim) this.setHouse({ stands: 1, signs: 1, rig: 1 })
      this.arenaTaken = takeArena(this.renderer, this.scene, this.arena.group, this.arenaMirror)
      if (dim) this.setHouse(h)
      ice.value = was
    }
    if (QUALITY_LADDER[this.quality]!.mirror) this.renderReflection()
    this.art?.frame(this.camera, this.renderer.domElement.clientHeight || 720)
    // Close up only: at the broadcast camera a streak is a pixel or two, which nobody can see (the owner could not
    // tell it was on), so the wide shots stay as sharp as they can be.
    this.focusLens(dt)
    this.focusGlass(dt)
    if (this.blurPass && this.blurK > 0) {
      const close = QUALITY_LADDER[this.quality]!.motionBlur && (this.camPreset === 'helmet' || this.dirShot !== null || this.camPreset === 'follow' || this.replayCam !== null || this.shot !== null || (this.goalSeq !== null && goalPhaseAt(this.goalSeq.t) !== 'done'))
      if (close && !this.blurPass.enabled) this.blurPass.forget()
      this.blurPass.enabled = close
    }
    if (this.footage) this.footage.time = this.wallTime
    if (wearer) renderFromHelmet(wearer, () => this.composer.render(dt))
    else this.composer.render(dt)
    FollowSkeleton.end()
    if (this.probeSink) this.emitProbe(dt)
    // (only now: a cut asked for between two frames, a fight or a man sent off, was forgotten before the lens had heard of it, and opened out of focus)
    this.camCutFrame = false
    if (one > 0) this.pause()
    const cpu = performance.now() - t0
    this.loopMs = cpu
    this.cpuMsAvg = this.cpuMsAvg === 0 ? cpu : this.cpuMsAvg + (cpu - this.cpuMsAvg) * 0.05
  }

  /** The men on the ice out of the picture (lessWork.ts). */
  private readonly parked = new Parked()
  private *menOnIce(): Iterable<AthleteRig> {
    for (const p of this.allPoses()) yield p.rig
    for (const p of this.officials()) yield p.rig
  }

  private benchRoots: Set<THREE.Object3D> | null = null
  /** The frame's one pass over the scene's world matrices, without the bench men the camera does not see: they are three quarters of all bones. */
  private worldMatrices(): void {
    const men = this.batch.group
    if (!this.benchRoots) {
      this.benchRoots = new Set(this.benchFigs().map((f) => f.rig.root))
      const sticks = new StickBatch(this.batch.rigs.concat(this.benchFigs().map((f) => f.rig)).flatMap((r) => r.stick ?? []))
      this.scene.add(sticks.group)
      for (const o of this.batch.group.children) quietBones(o)
      new OneShadow(this.renderer.shadowMap, () => this.batch.rigs.map((r) => r.mesh))
      this.scene.onBeforeRender = () => sticks.sync()
      this.scene.updateMatrixWorld()
    }
    for (const o of this.scene.children) if (o !== men) o.updateMatrixWorld()
    for (const o of men.children) if (o.visible || !this.benchRoots.has(o)) o.updateMatrixWorld()
  }

  /** The automatic quality (autoQuality.ts says when, qualityLadder.ts what). */
  private adaptQuality(rawDt: number): void {
    if (!this.qualityAuto) return
    const go = this.autoQuality.step(rawDt, this.loopMs, this.camCutFrame, this.quality > 0 && this.topStep !== null)
    if (go < 0 && this.quality < QUALITY_LAST) this.setQuality(this.quality + 1)
    else if (go > 0) this.raiseQuality()
  }
  /** Whether it may come back up a step (off until late-pictures.mjs and step-freeze.mjs have been run on it). */
  set qualityClimbs(on: boolean) { this.autoQuality.climbs = on }
  get qualityClimbs(): boolean { return this.autoQuality.climbs }
  private readonly autoQuality = new AutoQuality()
  /** The page's own work on the last picture, ms. */
  private loopMs = 0

  /** Far men's cloth takes turns: every other picture, or one in four. */
  private clothTurn = 0
  /** The building as his visor mirrors it (arenaMirror.ts), taken on the third picture, when the arena's own have been sent to the card. */
  private readonly arenaMirror = noMirror()
  private arenaTaken: THREE.WebGLCubeRenderTarget | null = null
  private pictures = 0

  /**
   * Go down to a step of the ladder (qualityLadder.ts); up is `raiseQuality`. In a running game a step may change numbers only: nothing
   * here may need a new shader program, or the picture freezes while it is built (scripts/dev/render3d-harness/step-freeze.mjs).
   */
  setQuality(step: number): void {
    const to = Math.min(QUALITY_LAST, Math.floor(step))
    if (!(to > this.quality)) return
    if (this.quality === 0 && this.programsBuilt) this.topStep = this.topAsItIs()
    this.quality = to
    const q = QUALITY_LADDER[to]!
    const ratio = Math.min(this.renderer.getPixelRatio(), q.pixelRatio)
    this.renderer.setPixelRatio(ratio)
    this.composer.setPixelRatio(ratio)
    this.resize()
    // Skip the texture taps too. Sampling the last rendered reflection
    // leaves frozen skaters on the ice when the mirror pass stops.
    if (!q.mirror) this.arena.reflectUniforms.uReflectStrength.value = 0
    this.arena.setBoardReflection(q.boards)
    this.arena.setPeopleNear(q.people)
    if (!q.visor) this.arenaMirror.on.value = 0
    if (this.arena.hasIceWear) this.arena.setIceWear(q.iceMarks)
    if (!q.softShadows) this.setSoftShadows(false)
    if (!q.cloth) this.stiffenSweaters()
    if (!q.shade) this.menShade.value = 0
    if (!q.bloom) this.bloom.enabled = false
    for (const l of this.bankLights.filter((b) => b.castShadow).slice(q.shadowLamps)) dropShadow(l, this.programsBuilt)
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.DirectionalLight || o instanceof THREE.SpotLight) || !o.castShadow || !o.shadow.autoUpdate || o.shadow.mapSize.x <= q.shadowMap) return
      o.shadow.mapSize.setScalar(q.shadowMap)
      o.shadow.map?.dispose()
      o.shadow.map = null
    })
  }
  private quality = 0
  private programsBuilt = false
  /** What the top step had, noted as a running game leaves it; null = this game did not start there, so its programs were never built. */
  private topStep: ReturnType<Rink3dRenderer['topAsItIs']> | null = null
  private topAsItIs() {
    const lamps: Array<{ l: THREE.DirectionalLight | THREE.SpotLight; size: number; auto: boolean; dark: number }> = []
    this.scene.traverse((o) => { if ((o instanceof THREE.DirectionalLight || o instanceof THREE.SpotLight) && o.castShadow) lamps.push({ l: o, size: o.shadow.mapSize.x, auto: o.shadow.autoUpdate, dark: o.shadow.intensity }) })
    return { ratio: this.renderer.getPixelRatio(), ice: this.arena.reflectUniforms.uReflectStrength.value, shade: this.menShade.value, bloom: this.bloom.enabled, cloth: this.cloth.length > 0, soft: this.arena.softShadow.value.x > 0, lamps }
  }
  /**
   * One step back up, at a cut. Everything it turns on was built when the game started, so it changes numbers only, as a step down
   * does. The skate marks in the ice stay as they are: a sheet of them that has been let go would need its programs again.
   */
  private raiseQuality(): void {
    const top = this.topStep
    if (!top || this.quality <= 0) return
    const q = QUALITY_LADDER[--this.quality]!
    const ratio = Math.min(top.ratio, q.pixelRatio)
    this.renderer.setPixelRatio(ratio)
    this.composer.setPixelRatio(ratio)
    this.resize()
    if (q.mirror) this.arena.reflectUniforms.uReflectStrength.value = top.ice
    this.arena.setBoardReflection(q.boards)
    this.arena.setPeopleNear(q.people)
    if (q.visor && this.arenaTaken) this.arenaMirror.on.value = 1
    if (q.softShadows && top.soft) this.setSoftShadows(true)
    if (q.cloth && top.cloth) this.loosenSweaters()
    if (q.shade) this.menShade.value = top.shade
    if (q.bloom) this.bloom.enabled = top.bloom
    const banks = this.bankLights.filter((b) => b.castShadow)
    for (const was of top.lamps) {
      const s = was.l.shadow, bank = banks.indexOf(was.l as THREE.SpotLight)
      if (bank >= 0 && bank < q.shadowLamps) { s.autoUpdate = was.auto; s.intensity = was.dark }
      const size = Math.min(was.size, q.shadowMap)
      if (s.mapSize.x === size) continue
      s.mapSize.setScalar(size)
      s.map?.dispose()
      s.map = null
    }
  }
  /** On while the men stand in their own shade (legs.ts, qualityLadder.ts). */
  private readonly menShade = { value: 1 }
  private qualityAuto = true

  /**
   * Hold the in-arena video board on its current score/clock (an instant
   * replay rewinds the picture; the board keeps the live score). Not part of
   * the MatchRenderer contract — MatchViewer calls it on the 3D renderer.
   */
  setBoardHold(on: boolean): void {
    if (!on || !this.timeline) {
      this.boardHold = null
      return
    }
    const s = this.timeline.scoreAt(this.clockPos)
    this.boardHold = { score: { home: s.home, away: s.away }, clock: this.timeline.displayClockAt(this.clockPos) }
  }
  private boardHold: { score: { home: number; away: number }; clock: { period: number; text: string } } | null = null

  /** Where everybody was, in feet, for the marks in the ice (iceWear.ts). */
  private readonly sheet: SheetSource = {
    clockAt: (t) => this.timeline!.clockAt(t),
    sampleAt: (t) => {
      const s = this.timeline!.sampleAt(t)
      const ft = (p: { x: number; y: number }): { x: number; y: number } => ({ x: normXtoWorld(p.x), y: normYtoWorld(p.y) })
      return s && { ...s, home: s.home.map(ft), away: s.away.map(ft), homeGoalie: ft(s.homeGoalie), awayGoalie: ft(s.awayGoalie) }
    },
  }
  private updateArena(dt: number): void {
    if (!this.timeline) return
    if (this.pre) { this.preLight?.setCrest(this.arena.homeCrest); this.preLight?.update(this.pre.show.light!(this.clockPos + this.pre.show.secs)); this.preBoard(); this.preBanner() }
    else this.tributeBoard()
    const score = this.boardHold?.score ?? this.timeline.scoreAt(this.clockPos)
    const clock = this.boardHold?.clock ?? this.timeline.displayClockAt(this.clockPos)
    if (this.playing) this.sinceGoal += dt
    const goalFlash = this.sinceGoal < 3.5 ? 3.5 - this.sinceGoal : 0
    this.arena.updateFlex(this.playing ? dt * Math.min(this.speed, 4) : 0)
    this.arena.updateSnow(this.playing ? dt * Math.min(this.speed, 2) : 0)
    const roar = crowdExcitement(this.sinceGoal)
    // (a momentum surge lifts the building; a shot off the iron draws the gasp: matchMarks.ts)
    const mood = Math.max(this.moment && performance.now() < this.moment.until ? this.moment.crowd : 0, this.crowdHeat * 0.45, this.surgeCrowd, this.ironCrowd, this.pre ? crowdUp(this.pre.show, this.clockPos + this.pre.show.secs) : 0)
    this.arena.update(this.wallTime, {
      homeScore: score.home,
      awayScore: score.away,
      period: clock.period,
      clock: clock.text,
      excite: Math.max(roar, mood),
      goalFlash,
      goalSide: this.goalSide,
      sinceGoal: this.sinceGoal,
      ...(this.goalBy ? { scorer: this.goalBy } : {}),
    })
    this.arena.clearLens(this.camera.position)
    // (the crowd lives in the picture's time: a slow replay slows them down with the play)
    this.crowdTime += dt * (this.playing ? Math.min(1, this.speed) : 1)
    this.arena.lookAtCrowd(this.camera, this.crowdTime)
    if (this.arena.hasIceWear && !this.pre) this.arena.updateIceWear(this.sheet, this.clockPos)
    if (this.arena.hasArt) {
      // a big hit holds the fans up for about a second and a half, then they sit
      const moodAt = this.pre?.show.after ? this.timeline.duration : this.clockPos
      if (this.playing) this.crowdHit.strength = Math.max(0, this.crowdHit.strength - dt * Math.min(this.speed, 4) * 0.45)
      this.arena.updateCrowd(this.crowdTime, {
        homeCheer: this.attempt ? 1 : 0,
        awayCheer: this.attempt ? 1 : 0,
        goal: this.crowdMoods ? this.crowdMoods.goalAt(moodAt) : { s: this.sinceGoal, side: this.goalSide },
        excite: this.attempt ? 1 : mood,
        hit: { x: this.crowdHit.x, z: this.crowdHit.z, strength: this.crowdHit.strength, radius: 70, by: this.crowdHit.by },
        puck: this.puckMesh.position,
        ...(this.crowdMoods ? { mood: this.crowdMoods.at(moodAt) } : {}),
      })
    }
  }
  /** What the game makes the crowd feel (crowdMood.ts). */
  private crowdMoods: CrowdMoods | null = null
  private crowdTime = 0

  /**
   * Rafter banners from the home club's own history (arena art only; no art = nothing hung):
   * its championships, newest first, then its retired numbers. Not part of the MatchRenderer
   * contract — MatchViewer calls it on the 3D renderer.
   */
  setRafterBanners(banners: RafterBanner[]): void {
    this.arena.setRafterBanners(banners)
  }

  /** An outdoor game: open sky over the building, and snow when there is any. Called once, by MatchViewer. */
  setOutdoor(sky: 'clear' | 'cloud' | 'snow'): void {
    this.arena.setOutdoor(sky)
  }

  // ── Render frame ──────────────────────────────────────────────────────────

  /**
   * @param dt    wall-clock frame delta (drives position springs; 0 = seek snap)
   * @param simDt animation delta — 0 while paused so limbs freeze with the play
   */
  private renderAt(absT: number, dt = 0, simDt = dt): void {
    ActionLayer.inertial = this.inertia
    if (dt > 0) this.inertiaT += dt
    const tl = this.timeline
    if (!tl) return
    const take = this.pre ? undefined : takeAt(this.tries, absT)
    if (take || this.attempt) this.arena.shootoutNet(take?.end.attack ?? 1, take?.end.made ? absT - take.impact : 0)
    if (take !== this.attempt) {
      dt = simDt = 0
      this.camCutFrame = true
      this.releaseBlade = null
      if (take?.end.finish) {
        // A reused slot can still have the last scorer's stick raised at the cut.
        for (const p of this.allPoses()) if (p.layer?.playing.includes('celly_raise')) p.layer.clear()
      }
      this.attempt = take
      this.snapCameraSprings()
    }
    const snap0 = tl.sampleAt(absT)
    if (!snap0) return
    // a deke is played out while the engine's puck is loose by his stick (it names no carrier through most of the
    // move): the man in his deke clip with the sim's puck in reach is drawn as its carrier, so the puck rides his
    // blade through the move (dekeMove.ts)
    const deker = this.dekeMove && snap0.carrier === null ? this.dekerOf(snap0) : null
    const snap = deker ? { ...snap0, carrier: deker as PlayerId } : snap0
    this.lastSnap = snap
    if (dt <= 0) {
      // (at a cut of the show, from the first moment of the new stretch: a moment earlier he was somewhere else, and he slid a foot or two into his place)
      const from = Math.max(absT - START_V_S / 2, take?.start ?? -Infinity, this.pre ? this.pre.partAt(absT).from - this.pre.show.secs + 1e-4 : -Infinity), to = absT + START_V_S / 2
      this.startV = startSpeeds(tl.sampleAt(from), tl.sampleAt(to), to - from, MAX_RENDER_SPEED)
    }
    this.anticipatePickup(absT, snap, dt <= 0)
    this.lastCarrier = snap.carrier
    // grip inputs (gripState.ts): each man's job (agent engine) and who has the puck (sticky through a loose puck)
    this.jobById.clear()
    snap.homeJobs?.forEach((j, k) => { const id = snap.homeIds?.[k]; if (id && j) this.jobById.set(id as string, j) })
    snap.awayJobs?.forEach((j, k) => { const id = snap.awayIds?.[k]; if (id && j) this.jobById.set(id as string, j) })
    if (snap.carrier !== null) {
      const c = snap.carrier as string
      if (snap.homeIds?.includes(snap.carrier)) this.possession = 'home'
      else if (snap.awayIds?.includes(snap.carrier)) this.possession = 'away'
      else if (c === (snap.homeGoalieId as string | undefined)) this.possession = 'home'
      else if (c === (snap.awayGoalieId as string | undefined)) this.possession = 'away'
    } else if (dt === 0) this.possession = null
    this.readSwings()
    this.windupNow = this.choreo?.windupActor(absT) ?? null
    const puckWx = normXtoWorld(snap.puck.x)
    const puckWz = normYtoWorld(snap.puck.y)

    this.scrumOff = this.scrumOffsets(snap)
    this.faceoffStance(absT, snap)
    // Correct only render targets. Leave choreographed scrums and draws alone.
    const near = []
    for (const side of ['home', 'away'] as const) {
      const ids = side === 'home' ? snap.homeIds : snap.awayIds
      for (const [k, p] of snap[side].entries()) {
        const id = ids?.[k]
        if (!id || !p || this.scrumOff.has(id) || this.foRoom.has(id)) continue
        const x = normXtoWorld(p.x), z = normYtoWorld(p.y)
        if (Math.abs(x) > 90 || Math.abs(z) > 32 || (Math.abs(x) > 72 && Math.abs(z) > 14))
          near.push({ id, x, z })
      }
    }
    if (near.length > 1) for (const [id, offset] of boardRoom(near)) this.scrumOff.set(id, offset)
    if (this.gather && this.goalSeq && this.goalSeq.t < (this.gather.glide ? GATHER_END : 5.2)) {
      this.planGlide(this.gather, this.goalSeq.t)
      const home = this.goalSeq.side === 'home'
      const pos = home ? snap.home : snap.away
      const men: Array<{ id: string; x: number; z: number }> = []
      const ids = home ? snap.homeIds : snap.awayIds
      ids?.forEach((id, k) => {
        const q = pos[k]
        if (q && id) men.push({ id, x: normXtoWorld(q.x), z: normYtoWorld(q.y) })
      })
      const foes = (home ? snap.awayIds : snap.homeIds)?.flatMap((id, k) => {
        const q = (home ? snap.away : snap.home)[k]
        return q && id ? [{ id: id as string, x: normXtoWorld(q.x), z: normYtoWorld(q.y) }] : []
      })
      this.gather.step(men, this.goalSeq.t, foes)
      this.goalSeq.group = [this.gather.scorer, ...this.gather.slots.keys()]
    } else this.gather = null
    this.injuryOffsets(snap)
    this.fightFrame(absT, snap, simDt, dt === 0) // FIGHT-POSE hook: the pair's frame, before the two men are posed
    // Skaters: rigs are bound to PLAYERS, not timeline slots (see lineChange.ts)
    this.placeAhead(dt)
    this.syncSide('home', this.homePoses, snap.home, snap.homeIds, dt, simDt, puckWx, puckWz, snap.homeFacing)
    this.syncSide('away', this.awayPoses, snap.away, snap.awayIds, dt, simDt, puckWx, puckWz, snap.awayFacing)
    if (this.pre) this.preDone(snap)
    this.separateChecks(this.clockPos)
    this.nfDt = dt
    this.netFrontArms()
    this.stoppageArms()

    // Goalies
    this.restBottles()
    if (this.homeGoaliePose) {
      this.updatePoseLabelForPlayer(this.homeGoaliePose, snap.homeGoalieId)
      this.updateGoaliePose(this.homeGoaliePose, snap.homeGoalie.x, snap.homeGoalie.y, snap.puck, dt, simDt, snap.homeGoalieFacing)
    }
    if (this.awayGoaliePose) {
      this.updatePoseLabelForPlayer(this.awayGoaliePose, snap.awayGoalieId)
      this.updateGoaliePose(this.awayGoaliePose, snap.awayGoalie.x, snap.awayGoalie.y, snap.puck, dt, simDt, snap.awayGoalieFacing)
    }

    // The stream already moves a beaten defender or goalie the wrong way. His eyes catch up late.
    const fake = this.fake
    if (fake && absT > fake.t + 1.6) this.fake = null
    if (this.dekeMove && fake?.won && fake.on) {
      const u = absT - fake.t
      if (u > 0.09 && u < 0.65) {
        const pool = fake.goalie ? [this.homeGoaliePose, this.awayGoaliePose] : this.allPoses()
        const p = pool.find(q => q && q.playerId === fake.on && q.rig.visible)
        if (p) {
          const yaw = wrapAngle(Math.atan2(puckWx - p.worldX.pos, puckWz - p.worldZ.pos) - p.angle)
          this.turnBone(p.rig.bones.neck, this.benchUp3, (fake.goalie ? 0.55 : 1) * Math.max(-0.55, Math.min(0.55, yaw)) * Math.sin(Math.PI * (u - 0.09) / 0.56))
        }
      }
    }
    if (take) for (const ref of this.officials()) ref.rig.visible = ref.labelOn = false
    else this.updateOfficials(absT, dt, simDt, puckWx, puckWz)
    this.updateHats(absT)
    this.updateFight(absT, dt, simDt, puckWx, puckWz)
    for (const p of this.allPoses()) this.updateFace(p.rig, p.playerId as string | null, absT)
    for (const f of this.benchFigs()) this.updateFace(f.rig, f.id, absT)
    this.updateBench(absT, snap, dt)
    this.standClear(dt)
    this.gloveTaps(absT, dt)
    if (take && absT > take.impact) {
      const p = this.allPoses().find(m => m.rig.visible && m.playerId === take.end.shooter)
      if (p) {
        const weight = smooth01(Math.min(1, Math.max(0, (absT - take.impact - .25) / .65)))
        const axis = this.nfV.set(Math.cos(p.angle), 0, -Math.sin(p.angle))
        if (take.end.made) {
          for (const arm of [p.rig.bones.upperarm_L, p.rig.bones.upperarm_R]) this.turnBone(arm, axis, -1.65 * weight)
          keepGrip(p.rig, true, true)
        } else {
          this.turnBone(p.rig.bones.neck, axis, .52 * weight)
          keepGrip(p.rig, true, true)
        }
      }
    }

    // Sticks on the ice: skating poses float the blade (up to ~0.6 ft on the
    // owner clips), which puts a carried puck visibly off the blade
    if (this.wallApart && this.boardBattles) this.wallContact(simDt)
    for (const p of this.homePoses) this.groundStick(p, dt)
    for (const p of this.awayPoses) this.groundStick(p, dt)
    if (this.boardBattles) for (const p of this.allPoses()) this.stickOffBoards(p, dt)
    for (const p of this.homePoses) this.skatesDown(p, dt, simDt)
    for (const p of this.awayPoses) this.skatesDown(p, dt, simDt)
    for (const p of [...this.homePoses, ...this.awayPoses]) this.iceUnder(p)
    // Resolve the final shaft and skate positions after grounding and heading corrections.
    for (const p of this.allPoses()) restFinger(p.rig)
    if (this.gather && this.goalSeq) this.goalGestures(this.gather, this.goalSeq.t, simDt)
    for (const [p, a] of this.lastWordFor) this.lastWord.step(p.rig, a.id, a.dt, a.fast, a.watch, a.pass, a.kept && a.kept.q.angleTo(p.rig.bones.stick.quaternion) < 1e-3 ? a.kept : null, this.oneSolve ? this.bodyWord : null)
    if (take && absT <= take.end.releasePlayT + (take.end.finish === 'oneHandReach' ? .55 : 0)) {
      const shooter = this.allPoses().find(p => p.playerId === take.end.shooter && p.rig.visible)
      if (shooter) {
        const rig = shooter.rig
        const left = take.end.releasePlayT - absT
        if (left >= 0) {
          const carry = !!take.end.finish && snap.carrier === shooter.playerId && !shooter.layer?.playing.some(n => ACTION_CLIP.test(n))
          const handle = carry ? approachHandle(take.end, left, take.end.releasePlayT - take.start) : undefined
          seatLowerGlove(rig, carry, handle)
          if (carry) rig.settleTwist()
        }
        // The puck solve keeps both gloves seated. Free only the lower arm for balance.
        if (take.end.finish === 'oneHandReach') {
          const side = rig.topHand === rig.bones.hand_L ? -1 : 1
          const weight = smooth01(Math.max(0, Math.min(1, (.75 - left) * 2, (left + .55) * 3)))
          keyArm(rig, side > 0 ? 'L' : 'R', new THREE.Vector3(side * 2, 2.7, -.45),
            new THREE.Vector3(side, -.5, -1), weight)
        }
      }
    }
    this.lastWordFor.clear()
    if (this.pre && this.afterMen) {
      const s = this.clockPos + this.pre.show.secs, part = this.pre.partAt(this.clockPos)
      this.afterMen.frame(part, s - part.from, s, this.allPoses() as unknown as DrawnMan[], (m) => this.core.beat(m.rig), (id) => this.pre?.where(id, this.clockPos) ?? null)
    }
    if (this.pre && (this.guest || this.pre.show.taps)) {
      const s = this.clockPos + this.pre.show.secs, now = this.guest && this.pre.show.guest?.at(s, this.guest.man.legs)
      const his = this.pre.show.parts.find((p) => p.name === 'number'), early = !!his && s < his.from
      if (early) this.guest?.man.rehearse(s)
      else this.guest?.man.pose(now?.at ?? null, now?.body ?? null, this.pre.show.guest?.smile(s) ?? 0)
      if (this.guest && !early) this.guest.man.ground.visible = this.pre.partAt(this.clockPos).name === 'number'
      if (this.pre.show.taps) for (const p of this.allPoses()) {
        const t = p.playerId && !p.rig.goalie && p.rig.visible ? this.pre.show.taps(p.playerId, s) : null
        if (t !== null) stickTap(p.rig, t, 0)
      }
    }
    for (const p of this.allPoses()) p.rig.tick(simDt, p.playerId)
    // the drawn sticks (stickMesh.ts): blade flat on the ice, shaft never thinner than ~2 px
    {
      const focal = (this.renderer.domElement.clientHeight || 720) / (2 * Math.tan((this.camera.fov * Math.PI) / 360))
      for (const p of this.allPoses()) if (p.rig.visible && !p.rig.goalie) p.rig.syncStick(this.camera, focal)
    }
    // each shooter near his release: where his drawn blade sits off his root (the release lead aims it)
    for (const p of this.allPoses()) {
      if (!p.playerId || !p.rig.visible || p.rig.goalie) continue
      const id = p.playerId as string
      if (!this.releases.some((r) => r.by === id && Math.abs(r.t - absT) < RELEASE_LEAD.pre + 0.2)) { this.bladeRel.delete(p); continue }
      const b = p.rig.bladeWorld()
      if (!b) continue
      this.bladeRel.set(p, { dx: b.x - p.worldX.pos, dz: b.z - p.worldZ.pos })
      // ...and this frame's last few inches: the swing moves the blade faster than the
      // root can follow, so the drawn body is set (not sprung) the rest of the way onto
      // the puck's start, by the window's weight - the spring state is untouched, so it
      // eases back after the release with no snap (VT30)
      const rel = dt > 0 && this.leadOn && this.leadTouch && !this.swingFor(id) ? this.releaseAt(id, absT) : null
      if (rel && !this.swingOf(id, rel.r.t)) {
        let ex = (rel.r.x - b.x) * rel.w
        let ez = (rel.r.z - b.z) * rel.w
        const e = Math.hypot(ex, ez)
        // (the room comes and goes with the window: capped at the full half foot from the start, a puck ten feet off
        // moved him all of it within three frames, and back again at the end: a jump of up to 18 ft/s on a one-timer)
        const room = this.leadTouchFt * (this.touchEased ? rel.w : 1)
        if (e > room) { ex *= room / e; ez *= room / e }
        // (a knee one-timer's blade sweeps past the puck and the nudge turned round with it in a frame or two: 12 to
        // 15 ft/s. It gets there by the release at its own pace, and after it only fades.)
        const held = this.touchEased && this.kneeShotAt(id) !== null ? this.touchHeld.get(p) : undefined
        const same = held?.t === rel.r.t ? held : undefined
        if (same && absT > rel.r.t) {
          const k = same.w > 0.01 ? Math.min(1, rel.w / same.w) : 0
          ex = same.x * k
          ez = same.z * k
        } else if (same) {
          const go = Math.min(1, (KNEE_NUDGE_FTPS * dt) / Math.max(1e-6, Math.hypot(ex - same.x, ez - same.z)))
          ex = same.x + (ex - same.x) * go
          ez = same.z + (ez - same.z) * go
        }
        if (!same || absT <= rel.r.t) this.touchHeld.set(p, { t: rel.r.t, x: ex, z: ez, w: rel.w })
        p.rig.root.position.x += ex
        p.rig.root.position.z += ez
        p.rig.root.updateMatrixWorld(true)
      }
    }

    if (this.pre) this.drawPrePucks(dt)

    // Carrier pose (resolved AFTER the slots updated their ids this frame)
    let carrierPose: PlayerPose | null = null
    // a shooter / passer mid-swing keeps the puck on his blade until contact ...
    const swing = this.choreo?.windupCue(absT) ?? null
    // ... and through the drawn frame his contact falls in: the puck is ON the blade in the
    // frame that shows the contact and leaves on the next. (It was freed in that frame, up to
    // a frame of flight already gone: a one-timer's feed turned round a foot short of the
    // blade and no shot was ever drawn touching it.) A shot, or a one-touch pass brought onto
    // his blade below; an ordinary pass leaves as before (the sim's is already a stride gone at
    // its event, and a frame more behind it is a frame more to make up at the reception).
    const last = this.lastSwing
    const hit = last !== null && (last.kind === 'shot' || (this.arrive !== null && this.arrive.id === last.actorId && this.arrive.absT === last.absT)) ? last : null
    const cue = dt > 0 && hit !== null && hit.absT < absT && hit.absT >= this.puckAbsT + (hit.kind === 'shot' && hit.shotType === 'tip' ? TIP_SHOWN * (absT - this.puckAbsT) : 0) && absT - this.puckAbsT <= CONTACT_FRAME_S && (swing === null || swing.absT !== hit.absT || swing.actorId !== hit.actorId) ? hit : swing
    this.lastSwing = swing
    const carrierId = take && absT <= take.end.releasePlayT ? take.end.shooter : cue?.actorId ?? snap.carrier
    if (carrierId !== null) {
      carrierPose = this.allPoses().find((p) => p.playerId === carrierId && p.rig.visible) ?? null
    }

    this.updateStickhandling(carrierPose, carrierId === snap.carrier)

    // Puck position: if carried, sits on the carrier's blade
    let pTargetX: number
    let pTargetZ: number
    // W3 S8 (VT20): the target is the sim's FREE puck (released from a swing
    // the choreography still holds): tracked as free, never faster than it
    let freeTarget = false
    // (in his own deke the stick is drawn in and may ride up a little: the puck stays under it, it used to leap 4 to 5 ft to the engine's spot and back)
    const deking = DEKE_PUCK.on && carrierPose !== null && carrierId === snap.carrier && this.dekeMove && this.fake?.by === carrierId && this.dekeProgress(carrierPose) !== null
    const blade = carrierPose === null ? null : deking ? this.bladePoint(carrierPose, DEKE_PUCK.far, DEKE_PUCK.high) : this.bladePoint(carrierPose)
    // (2026-11-10, "the puck wasn't even near them when they go into shooting animation"):
    // a one-timer / one-touch pass - his swing has started and the feed is still in the air.
    // The puck is brought from where it is DRAWN (a few feet behind the sim's, since it left
    // the passer's blade on his swing) to the spot his blade meets it, there at his contact:
    // it used to wait for a blade already on the ice within 12 ft of the sim's puck and bleed
    // the difference off from there, so the swing met a puck 1-13 ft short. (A tip has its own
    // contact time now, tipSplits: its puck is brought to the blade in the lane, or to his leg.)
    // The same run-in for his OWN puck under a stick raised for the shot (a slapper's
    // backswing, a wrister that lifts off it): it is on the ice a stride from where the
    // blade comes down, and came onto the blade a couple of frames late.
    const own = cue !== null && cue.kind === 'shot' && snap.carrier === carrierId
    const meet = carrierPose !== null && cue !== null && cue.actorId === carrierId && (cue.shotType !== 'tip' || this.tipMoves) && (snap.carrier === null || own) && cue.absT - absT <= ARRIVE_S ? (cue.shotType === 'tip' && this.offLeg(cue.actorId, cue.absT) ? this.legGround(carrierPose) : this.bladeGround(carrierPose)) : null
    let arr = false
    if (meet !== null && cue !== null) {
      const rem = Math.max(0, cue.absT - absT)
      arr = (this.arrive !== null && this.arrive.id === carrierId && this.arrive.absT === cue.absT)
        // (a puck already his and on his blade stays there: the sim lets his own pass go a substep before its event)
        // (a tip is always brought in: the puck may still be marked as his from a touch just before, and then it lay on the ice two feet off him)
        || ((cue.shotType === 'tip' || this.puck.key !== carrierId || (cue.kind === 'shot' && blade === null)) && Math.hypot(meet.x - puckWx, meet.z - puckWz) <= (cue.shotType === 'tip' ? TIP_MAX_FTS : ARRIVE_FTS) * rem + ARRIVE_FT && Math.hypot(meet.x - this.puck.x, meet.z - this.puck.z) <= (cue.shotType === 'tip' ? TIP_MAX_FTS : ARRIVE_MAX_FTS) * rem + ARRIVE_FT)
    }
    this.arrive = arr && cue !== null ? { id: cue.actorId, absT: cue.absT } : null
    // the target below is already the drawn spot (a run-in, a wait): no handoff correction rides on top of it
    let direct = false
    // the target is his blade and the puck joins it from wherever it is drawn (no snap)
    let join = false
    let catchingDeke = false
    // (a passer the choreography still holds in his swing while the SIM has
    // already given the puck to his receiver: the sim wins too - drawing it
    // on the passer's blade put a puck that never left the zone a few feet
    // outside it for a frame, which read as a fresh carried entry: VT18)
    // Captured hands cannot be re-aimed at a procedural puck target.
    // Follow the actual blade through the contact frame, then let the flight take over.
    if (carrierPose?.captureName && blade && (carrierId === snap.carrier ||
      (carrierPose.captureName === 'mc_shot' && cue?.kind === 'shot' && cue.absT - absT <= CONTACT_FRAME_S))) {
      const dx = blade.x - puckWx, dz = blade.z - puckWz
      const share = carrierPose.captureName === 'mc_shot' ? 1 : carryShare(dx, dz)
      pTargetX = puckWx + dx * share
      pTargetZ = puckWz + dz * share
      direct = true
      this.carrierWx = carrierPose.worldX.pos
      this.carrierWz = carrierPose.worldZ.pos
    } else if (carrierPose !== null && cue !== null && !arr && (carrierId === snap.carrier || (snap.carrier === null && this.puck.key === carrierId))) {
      // (2026-10-31, "the puck doesn't even look like it's on their stick"):
      // a shooter / passer in his swing who still HAS the puck in the sim
      // keeps it on his drawn blade the whole wind-up, so it leaves from the
      // blade at the release (the free puck then merges onto the sim's flight,
      // puckTrackStep). Blade in the air (a slapper's backswing): it waits on
      // the ice where it is.
      // ...while the sim's puck is there too.
      if (blade !== null && Math.hypot(blade.x - puckWx, blade.z - puckWz) <= WINDUP_HOLD_FT) {
        // (2026-11-10) it comes onto the blade from wherever it is drawn, at a puck's pace:
        // a feed still a few feet behind the sim's as he took it in his backswing was
        // over the tracker's snap distance from the blade and jumped 13 ft onto it
        pTargetX = blade.x
        pTargetZ = blade.z
        join = true
      } else if (dt <= 0) {
        pTargetX = puckWx
        pTargetZ = puckWz
      } else {
        // (2026-11-10) A puck the sim carries on under a raised stick (he walks it in)
        // follows the sim's: it froze where it was drawn, up to 14 ft from the spot the
        // stick came down on, and jumped there in one frame.
        const follow = carrierId === snap.carrier ? 1 - Math.pow(0.5, dt / WINDUP_FOLLOW_HL) : 0
        pTargetX = this.puck.x + (puckWx - this.puck.x) * follow
        pTargetZ = this.puck.z + (puckWz - this.puck.z) * follow
        direct = true
      }
      this.carrierWx = carrierPose.worldX.pos
      this.carrierWz = carrierPose.worldZ.pos
    } else if (arr && carrierPose !== null && meet !== null && cue !== null) {
      // Over the last beat before his contact the puck comes onto his blade (it
      // arrives ON it, and leaves from it - never past his skates: "looks like
      // they just kick it in"); the sim's flight is untouched. It aims at the
      // sim's contact spot first and at the drawn blade by the end (the blade
      // is still on its way down there: the release lead, VT30).
      const rem = Math.max(0, cue.absT - absT)
      const u = Math.min(1, Math.max(0, 1 - rem / ARRIVE_S))
      const k = u * u * (3 - 2 * u)
      const sx = normXtoWorld(cue.nx)
      const sz = normYtoWorld(cue.ny)
      const mx = sx + (meet.x - sx) * k
      const mz = sz + (meet.z - sz) * k
      if (dt > 0) {
        // a straight run from where it is drawn, at the pace that lands it at his contact
        const step = Math.max(0, absT - this.puckAbsT)
        // (a tipped shot: in the drawn frame that shows the contact, the first at or after it. Timed to the contact itself it was
        // there a frame early, and stood still on the blade for a frame at 100 ft/s)
        const left = cue.shotType === 'tip' && step > 0 ? Math.ceil(rem / step - TIP_SHOWN) * step : rem
        const f = step > 0 ? Math.min(1, step / (left + step)) : 0
        pTargetX = this.puck.x + (mx - this.puck.x) * f
        pTargetZ = this.puck.z + (mz - this.puck.z) * f
        direct = true
      } else {
        // a seek: the sim's puck, bent onto the meeting spot
        pTargetX = puckWx + (mx - puckWx) * k
        pTargetZ = puckWz + (mz - puckWz) * k
      }
      this.carrierWx = carrierPose.worldX.pos
      this.carrierWz = carrierPose.worldZ.pos
    } else if (carrierPose !== null && snap.carrier !== null) {
      // W3 S4: a carried puck is drawn where the SIM has it, and the carry
      // bends the blade onto it (gripFor → athlete.ts). It used to ride the
      // drawn blade, ~5.5 ft out in front, 2.5-3.8 ft off the sim's puck: at
      // the blue line the screen showed a different entry from the sim's (VT18).
      // (2026-10-31) drawn a little off the sim's spot - to his forehand side
      // and out, rocking side to side as he handles it - so the stick crosses
      // his body to it instead of pointing straight out ahead (the lance)
      const a = carrierPose.angle
      const s = carrierPose.rig.rightHanded ? -1 : 1
      const rx = puckWx - carrierPose.worldX.pos
      const rz = puckWz - carrierPose.worldZ.pos
      const lx = rx * Math.cos(a) - rz * Math.sin(a)
      const lz = rx * Math.sin(a) + rz * Math.cos(a)
      const hd = carrierPose.handle
      const o = this.handled(snap.carrier as string, 0, s * lx, lz, hd?.id === carrierId ? hd.amt[0] : 0).puck
      const ox = s * o.x - lx
      const oz = o.z - lz
      pTargetX = puckWx + ox * Math.cos(a) + oz * Math.sin(a)
      pTargetZ = puckWz - ox * Math.sin(a) + oz * Math.cos(a)
      // ... and it rides his DRAWN blade (bent to that spot, gripFor), as far
      // as it can while staying inside VT17's 1 ft of the sim's: the puck
      // never drifts off the stick while the blade catches up
      if (blade) {
        // (stickhandling: beside the blade that pushes it, not under it)
        const off = hd?.id === carrierId ? s * hd.off : 0
        const bx = blade.x - off * Math.cos(a) - puckWx
        const bz = blade.z + off * Math.sin(a) - puckWz
        const bd = Math.hypot(bx, bz)
        const age = this.pickup?.id === carrierId ? absT - this.pickup.at : 1
        const cap = CATCH_SIM_FT + (CARRY_SIM_FT - CATCH_SIM_FT) * Math.min(1, Math.max(0, age / 0.2))
        // Carry smoothing otherwise leaves the puck sitting still while the blade crosses it.
        // Ease out of the sim leash only during a deke, retaining the sim's blue-line entry.
        const active = this.dekeMove && this.fake?.by === carrierId
        const move = active ? this.dekeProgress(carrierPose) : null
        const timing = active ? this.dekeAt.get(carrierPose) : null
        const follow = move && timing ? dekeFollow(absT - timing.t0, timing.span / (this.fake?.rush ?? 1), puckWx, this.dekeLine(carrierPose, puckWx)) : 0
        catchingDeke = follow > 0
        // Let the puck ride the blade in open ice. Restore the sim leash
        // approaching either blue line, or the goal line anywhere near the net (in the corner it is only a line).
        // (a puck LEADING the sim's over a blue line can make nobody offside: it stays on his blade, it used to pop off it)
        const leads = Math.min(1, Math.max(0, (bx * Math.sign(carrierPose.vx) + 0.2) / 0.4)) * Math.min(1, Math.abs(carrierPose.vx) / 4)
        const line = Math.min(Math.abs(Math.abs(puckWx) - 25) + 5 * leads, Math.max(Math.abs(89 - Math.abs(puckWx)), Math.abs(puckWz) - 7))
        // (and while he handles it: held back on the leash the puck lay a foot short of the blade that was moving it)
        const ride = Math.max(Math.min(1, carrierPose.rig.skatingLoad * 2), hd?.id === carrierId ? Math.max(hd.amt[0], hd.on ?? 0) : 0) * Math.max(0, Math.min(1, (line - 2) / 3))
        // (just caught: from as far off the sim's as the catch had it, not all the way over to the blade in one frame)
        const near = this.softCatch && age < CATCH.settleS ? Math.min(1, (CATCH.pullFt + (Math.max(0, age) / CATCH.settleS) * 2.5) / (bd || 1)) : 1
        const lim = Math.min(near, bd > cap ? 1 - (1 - ride) * (1 - follow) * (1 - cap / bd) : 1)
        const keep = this.pickup?.id === carrierId ? this.pickup.keep : 1
        // (a touch: the puck goes its own way and the blade comes along)
        pTargetX += (puckWx + bx * lim - pTargetX) * keep
        pTargetZ += (puckWz + bz * lim - pTargetZ) * keep
        if (keep < 1) {
          pTargetX = puckWx + (pTargetX - puckWx) * keep
          pTargetZ = puckWz + (pTargetZ - puckWz) * keep
        }
      }
      this.carrierWx = carrierPose.worldX.pos
      this.carrierWz = carrierPose.worldZ.pos
    } else if (carrierPose !== null && blade) {
      // on the posed blade (C3): wherever the clip / IK actually put the stick
      // - the swing's last beat, while the sim's puck is still right there.
      // Once the sim's puck is gone from it (released, deflected) the sim
      // wins (W3 S4: the blade held a passed puck 5 ft back across the blue
      // line, a drawn exit and re-entry the sim never had: VT18).
      const off = Math.hypot(blade.x - puckWx, blade.z - puckWz) > SWING_HOLD_FT
      pTargetX = off ? puckWx : blade.x
      pTargetZ = off ? puckWz : blade.z
      freeTarget = off
      this.carrierWx = carrierPose.worldX.pos
      this.carrierWz = carrierPose.worldZ.pos
    } else if (carrierPose !== null && carrierId !== snap.carrier) {
      // wind-up with the blade in the air: the puck waits on the ice where the
      // stick will come down on it (it doesn't jump to a body offset) - while
      // the sim's puck is still there (W3 S4)
      const off = Math.hypot(this.puck.x - puckWx, this.puck.z - puckWz) > SWING_HOLD_FT
      pTargetX = off ? puckWx : this.puck.x
      pTargetZ = off ? puckWz : this.puck.z
      freeTarget = off
      direct = !off && dt > 0
      this.carrierWx = carrierPose.worldX.pos
      this.carrierWz = carrierPose.worldZ.pos
    } else if (carrierPose !== null) {
      const offset = puckCarriedOffset(carrierPose.angle, carrierPose.rig.bladeSide)
      pTargetX = carrierPose.worldX.pos + offset.dx
      pTargetZ = carrierPose.worldZ.pos + offset.dz
      this.carrierWx = carrierPose.worldX.pos
      this.carrierWz = carrierPose.worldZ.pos
    } else {
      pTargetX = normXtoWorld(snap.puck.x)
      pTargetZ = normYtoWorld(snap.puck.y)
      // a pass arriving: drawn onto the receiver's blade as it comes in (it
      // lands ON his stick, not at his skates); the sim's flight is untouched
      const soft = this.catchPull(pTargetX, pTargetZ, absT)
      const c = soft ? null : this.catchBlade(pTargetX, pTargetZ, absT)
      if (soft) {
        pTargetX += soft.x
        pTargetZ += soft.z
      }
      if (c) {
        // (never more than CATCH_SIM_FT off the sim's: the hand-off to his carry stays inside VT17's 1 ft)
        let ox = (c.x - pTargetX) * c.k
        let oz = (c.z - pTargetZ) * c.k
        const ol = Math.hypot(ox, oz)
        if (ol > CATCH_SIM_FT) {
          ox *= CATCH_SIM_FT / ol
          oz *= CATCH_SIM_FT / ol
        }
        pTargetX += ox
        pTargetZ += oz
      }
      this.carrierWx = pTargetX
      this.carrierWz = pTargetZ
    }

    // The drawn puck TRACKS the stream (loose) or the blade (carried); only a
    // carried↔loose handoff blends, over a few frames (math.ts puckTrackStep).
    // A goal (VT19, owner reel 2026-11b goal 2): a shot that left the drawn blade
    // behind the sim's puck flies on parallel to it, held to the sim's speed (VT20),
    // and was still ~2 ft out in front of the goal line when the goal went in -
    // then crept on at 3 ft/s and was never drawn crossing the line. From the goal
    // on (a dead puck: no speed rule) it finishes its path into the net.
    const tkey = freeTarget ? '' : (carrierPose?.playerId ?? '')
    // (2026-11-10: a WAIT used to go through the tracker with the drawn puck as its own
    // target, so a handoff correction still bleeding off was added again every frame and
    // the waiting puck slid up to 15 ft away from the man winding up over it.)
    const was = this.puck
    const mine = this.softTake && !direct && !catchingDeke && (!cue || (join && this.taking !== null)) && dt > 0 && carrierPose !== null && tkey !== '' && tkey === snap.carrier ? carrierPose : null
    if (!mine || this.taking?.id !== tkey) this.taking = null
    const step = absT - this.puckAbsT
    if (mine && was.key !== tkey && !this.puckDirect && step > 0) {
      this.taking = startTake(tkey, this.puckAbsT, { x: was.x, z: was.z, vx: this.puckVel.x, vz: this.puckVel.z }, { x: mine.worldX.pos - mine.vx * step, z: mine.worldZ.pos - mine.vz * step, vx: mine.vx, vz: mine.vz }, { x: pTargetX - mine.vx * step, z: pTargetZ - mine.vz * step })
    }
    if (this.taking && mine) {
      const p = stepTake(this.taking, absT, step, { x: mine.worldX.pos, z: mine.worldZ.pos }, { x: pTargetX, z: pTargetZ })
      this.puck = { x: p.x, z: p.z, cx: p.x - pTargetX, cz: p.z - pTargetZ, key: tkey }
      if (p.done) this.taking = null
    } else if (direct) {
      this.puck = { x: pTargetX, z: pTargetZ, cx: 0, cz: 0, key: tkey }
    } else {
      // after a directly drawn frame the tracker blends in from the drawn spot
      const from = this.puckDirect ? { ...this.puck, key: PUCK_REBASE_KEY } : this.puck
      const key = tkey === '' && this.goalSeq !== null ? GOAL_PUCK_KEY : tkey
      if (join) {
        const c = from.key === key ? Math.hypot(from.cx, from.cz) : Math.hypot(from.x - pTargetX, from.z - pTargetZ)
        this.puck = puckTrackStep(from, pTargetX, pTargetZ, key, dt, Math.max(PUCK_HANDOFF_HL, (c * Math.LN2) / WINDUP_JOIN_FTS), Infinity)
      } else if (catchingDeke) {
        // A move can start during a reception. Close the last few feet on the same
        // tracker, bounded by the same handoff speed used on a shot.
        const miss = from.key === key ? Math.hypot(from.cx, from.cz) : Math.hypot(from.x - pTargetX, from.z - pTargetZ)
        this.puck = puckTrackStep(from, pTargetX, pTargetZ, key, dt, Math.max(0.018, miss * Math.LN2 / WINDUP_JOIN_FTS), Infinity)
      } else if (this.pickup?.id === key && key === snap.carrier && !cue && from.key === '') {
        this.puck = pickupStep(from, pTargetX, pTargetZ, key, dt)
      } else {
        // Once both hands have settled, bleed off the last few inches of
        // reception error faster. Keep the initial catch and free flight intact.
        const held = key === snap.carrier && from.key === key && !cue && Math.hypot(from.cx, from.cz) < 0.35
        this.puck = puckTrackStep(from, pTargetX, pTargetZ, key, dt, held ? 0.025 : PUCK_HANDOFF_HL)
      }
    }
    if (this.attempt && carrierPose && blade && absT < this.attempt.end.releasePlayT) {
      const a = carrierPose.angle
      // Clear the blade face even when the toe points straight up ice.
      const heel = carrierPose.rig.bones.stick.matrixWorld.elements
      const dx = blade.x - heel[12]!, dz = blade.z - heel[14]!
      const side = carrierPose.rig.rightHanded ? 1 : -1
      const across = side * .24 / Math.max(.4, Math.hypot(dx, dz))
      this.puck = { x: blade.x + .39 * Math.sin(a) - across * dz,
        z: blade.z + .39 * Math.cos(a) + across * dx, cx: 0, cz: 0, key: tkey }
      direct = true
    }
    this.puckDirect = direct
    this.puckAbsT = absT
    // ...and never outside the boards (W3 S8, VT20: the handoff correction
    // carried a puck the sim held 0.3 ft inside the corner 1 ft out through it)
    {
      const c = carrierPose?.captureName && carrierPose.captureName !== 'mc_shot' && carrierPose.playerId === snap.carrier
        ? carryPoint(this.puck.x, this.puck.z, puckWx, puckWz, PUCK_R)
        : clampToRink(this.puck.x, this.puck.z)
      if (c.x !== this.puck.x || c.z !== this.puck.z) this.puck = { ...this.puck, x: c.x, z: c.z, cx: this.puck.cx + c.x - this.puck.x, cz: this.puck.cz + c.z - this.puck.z }
    }

    if (step > 1e-6 && step < 0.1) this.puckVel = { x: (this.puck.x - was.x) / step, z: (this.puck.z - was.z) / step }
    else this.puckVel = { x: 0, z: 0 }

    // a loose puck rides the engine's height (agent engine: chips, saucers, clears; absent = on the ice)
    let puckY = carrierPose === null ? Math.max(0, snap.puckZ ?? 0) : 0
    // The faceoff (W2, owner: "the puck wasn't even dropped in the faceoff
    // circle"): from the set, the linesman holds the puck over the dot and
    // DROPS it there; before the set, in the dead time, it is out of play.
    this.puckMesh.visible = true
    const fo = this.faceoffAround(absT)
    if (fo) {
      const drop = fo.t - FACEOFF_DROP_S
      const u = absT <= drop ? 0 : Math.min(1, (absT - drop) / FACEOFF_DROP_S)
      // in the linesman's hand (dropHand) until he lets go, then down flat onto the dot from there
      const held = this.foHeld === fo.t
      if (u === 0 && held) this.foPuck.copy(this.foHand)
      else if (!held) this.foPuck.set(fo.x, LINESMAN.handY, fo.z)
      this.puck = { x: this.foPuck.x + (fo.x - this.foPuck.x) * u, z: this.foPuck.z + (fo.z - this.foPuck.z) * u, cx: 0, cz: 0, key: '' }
      puckY = Math.max(0, this.foPuck.y - PUCK_H / 2) * (1 - u * u)
    } else if (this.deadAt(absT) !== null && this.goalSeq === null && carrierPose === null && dt > 0 && this.faceoffAhead(absT)) {
      this.puckMesh.visible = false
    }
    if (take) {
      const { end, impact } = take
      const shooter = this.allPoses().find(p => p.rig.visible && p.playerId === end.shooter)
      if (dt === 0) this.releaseBlade = null
      if (shooter && absT <= end.releasePlayT) {
        // A lifted blade still locates the puck on the ice before the
        // swing. Dropping the contact here snaps it to the release spot.
        this.releaseBlade = end.finish && absT < end.releasePlayT
          ? this.bladePoint(shooter, 7, Infinity)
          : this.bladePoint(shooter)
      }
      const contact = this.releaseBlade
      if (contact && shooter && end.finish && absT < end.releasePlayT) {
        const left = end.releasePlayT - absT
        const { face } = approachHandle(end, left, end.releasePlayT - take.start)
        const heel = shooter.rig.bones.stick.matrixWorld.elements
        const dx = contact.x - heel[12]!, dz = contact.z - heel[14]!
        const offset = .145 * face * shooter.rig.bladeSide / Math.max(.1, Math.hypot(dx, dz))
        contact.x += offset * dz
        contact.z -= offset * dx
      }
      const u = absT >= impact ? 1 : Math.max(0, (absT - end.releasePlayT) / Math.max(.001, impact - end.releasePlayT))
      const x = contact?.x ?? normXtoWorld(end.from.x), z = contact?.z ?? normYtoWorld(end.from.y)
      this.puck = { x: x + (normXtoWorld(end.target.x) - x) * u, z: z + (normYtoWorld(end.target.y) - z) * u, key: '', cx: 0, cz: 0 }
      puckY = end.spotZ * u
      if (end.result === 'missed' && this.pushesIn(end)) {
        const loose = smooth01(Math.max(0, Math.min(1, 1 + (absT - end.releasePlayT) / .25)))
        this.puck.x += loose * (normXtoWorld(snap.puck.x) - this.puck.x)
        this.puck.z += loose * (normYtoWorld(snap.puck.y) - this.puck.z)
      }
      if (absT > impact) {
        this.puck.x = normXtoWorld(snap.puck.x)
        this.puck.z = normYtoWorld(snap.puck.y)
        puckY = snap.puckZ ?? 0
      }
      this.puckMesh.visible = true
    }
    this.puckMesh.position.set(this.puck.x, PUCK_H / 2 + puckY, this.puck.z)
    const inGlove = take ? null : this.gloveHolds()
    if (inGlove) this.puckMesh.position.copy(inGlove)
    // (dead time hides the puck: not the one he is holding, or is about to fall on)
    if (inGlove || this.goalieHas()) this.puckMesh.visible = true
    if (this.pre && !(fo && this.pre.partAt(absT).officials)) this.puckMesh.visible = false
    // (the ring stays on the ice under a loose puck; one in his glove has none)
    this.puckGlowRing.visible = !take && this.puckMesh.visible && !inGlove
    this.carrierMarkPose = take ? null : carrierPose

    this.batch.sync()
    this.syncBlobs()
  }

  /** Per skater, per foot: last ankle position (world) and the eased blade-heading offset (rad). */
  private readonly skates = new Map<PlayerPose, { L: SkateTrack | null; R: SkateTrack | null }>()
  private readonly sQ = new THREE.Quaternion()
  private readonly sQ2 = new THREE.Quaternion()
  private static readonly UP = new THREE.Vector3(0, 1, 0)

  /**
   * A skate on the ice can only run along its blade. The skating cycle is
   * phase-locked to the body's speed, but the body also turns, drifts and
   * pushes sideways — so a skate pointing straight ahead while it travelled
   * sideways SKIDDED across the ice (motion-probe footSlip.skid). Each skate on
   * the ice turns (±0.85 rad, eased) toward the way it is actually travelling:
   * pushes toe out, crossovers toe in, as real strides do. Game-time eased;
   * a skate in the air keeps the clip's heading.
   */
  /** A man who falls, lies or gets up has his skates on the ice, not in it (harness ?icefloor=0). */
  iceFloor = true
  private readonly onFloor = new WeakSet<PlayerPose>()
  private iceUnder(pose: PlayerPose): void {
    if (!this.iceFloor || !pose.rig.visible || pose.rig.goalie || this.fightSolver?.owns(pose.rig)) { this.onFloor.delete(pose); return }
    const g = this.getups.get(pose)
    const down = !!this.hitPhys?.isActive(pose.rig) || (!!g && g.id === (pose.playerId as string | null) && this.getupFor(pose) !== null)
    if (!down && !this.onFloor.has(pose)) return
    const deep = skatesOnIce(pose.rig)
    // (kept until he needs it no more: let go in the middle, his skate would drop into the ice)
    if (down || deep > 0.01) this.onFloor.add(pose)
    else this.onFloor.delete(pose)
  }

  /** The skates' last word: turned to their travel (skateHeading), then the shin set in the boot (footLock align). */
  private skatesDown(pose: PlayerPose, dt: number, simDt: number): void {
    const core = this.coreShare(pose)
    // (nor over the boards: turned to his travel with a leg up on the rail, his knee swapped sides from one picture to the next)
    if (core >= 1 || (pose.climb && this.coreOn(pose))) { this.skates.delete(pose); this.tieStance.drop(pose.rig); return }
    // (as much of it as the core has not taken over: all or nothing, his knees jumped in the middle of the hand-over)
    const B = pose.rig.bones
    const was = core > 0 ? LEG_BONES.map((n) => B[n].quaternion.clone()) : null
    this.skateHeading(pose, dt, simDt)
    const s = this.skates.get(pose)
    this.feet.align(pose.rig, dt, s?.L?.off ?? 0, s?.R?.off ?? 0)
    if (was) {
      LEG_BONES.forEach((n, i) => B[n].quaternion.slerp(was[i]!, core))
      B.hips.updateMatrixWorld(true)
    }
    if (this.coreOn(pose) && dt > 0 && pose.playerId) this.tieStance.step(pose.rig, String(pose.playerId), simDt, !!pose.netTie && !this.hitPhys?.isActive(pose.rig) && !this.fightSolver?.owns(pose.rig), 1 - core)
    else this.tieStance.drop(pose.rig)
  }

  private skateHeading(pose: PlayerPose, dt: number, simDt: number): void {
    if (pose.captureName) return
    const rig = pose.rig
    if (!rig.visible || rig.goalie || pose.mode === 'idle' || dt <= 0 || simDt <= 0 || this.fightSolver?.owns(rig)) { // FIGHT-POSE hook: a fighter's skates are planted by the solver
      this.skates.delete(pose)
      return
    }
    let st = this.skates.get(pose)
    if (!st) {
      st = { L: null, R: null }
      this.skates.set(pose, st)
    }
    const rest = rig.dims.skate
    const k = 1 - Math.exp(-simDt / SKATE_TURN_TAU_S)
    for (const side of ['L', 'R'] as const) {
      const foot = rig.bones[`foot_${side}`]
      foot.updateWorldMatrix(true, false)
      const e = foot.matrixWorld.elements
      const x = e[12]!
      const y = e[13]!
      const z = e[14]!
      const prev = st[side]
      const cur: SkateTrack = { x, z, off: prev?.off ?? 0, back: prev?.back ?? false }
      st[side] = cur
      if (!prev) continue
      // game-time velocity of the ankle over the ice
      const vx = (x - prev.x) / simDt
      const vz = (z - prev.z) / simDt
      const v = Math.hypot(vx, vz)
      const onIce = 1 - smoothstep01(rest + SKATE_TURN_LIFT_FT[0], rest + SKATE_TURN_LIFT_FT[1], y)
      let want = 0
      if (v > 2.5 && onIce > 0) {
        const hx = e[8]!
        const hz = e[10]!
        // the blade runs both ways: fold the angle into ±90° (backward skating runs heel-first)
        // (the matrix is the clip's own heading: apply() re-poses the foot every frame)
        // A man drifting sideways travels near 90° off his blades, where the fold flipped the skate from 49° one way
        // to 49° the other and back, frame after frame (owner, 2026-12-21: "jitter one way then the opposite way").
        // The skate keeps the way it was running until the other way is clearly nearer (SKATE_FOLD_HOLD).
        let d = wrapAngle(Math.atan2(vx, vz) - Math.atan2(hx, hz))
        const back = Math.abs(d) > Math.PI / 2 + (prev.back ? -SKATE_FOLD_HOLD : SKATE_FOLD_HOLD)
        cur.back = back
        if (back) d = d > 0 ? d - Math.PI : d + Math.PI
        want = Math.max(-0.85, Math.min(0.85, d)) * onIce * Math.min(1, (v - 2.5) / 3)
      }
      // (capped at SKATE_TURN_RATE, off by default: eased alone, the skate can flick up to ~40 deg in a frame where the
      // ankle's path bends at a plant or a push)
      const lim = SKATE_TURN_RATE * simDt
      cur.off = (prev.off + Math.max(-lim, Math.min(lim, (want - prev.off) * k))) * (1 - rig.brake)
      if (Math.abs(cur.off) < 1e-4) continue
      // turn the foot about world up at the ankle: local' = parentWorld⁻¹ · R_y · world
      foot.getWorldQuaternion(this.sQ)
      this.sQ.premultiply(this.sQ2.setFromAxisAngle(Rink3dRenderer.UP, cur.off))
      foot.parent!.getWorldQuaternion(this.sQ2).invert()
      foot.quaternion.copy(this.sQ2.multiply(this.sQ))
      foot.updateMatrixWorld(true)
    }
  }

  private readonly gPivot = new THREE.Vector3()
  private readonly gV = new THREE.Vector3()
  private readonly gAxis = new THREE.Vector3()
  private readonly gQ = new THREE.Quaternion()
  private readonly gM = new THREE.Matrix4()
  private readonly gM2 = new THREE.Matrix4()
  private readonly gM3 = new THREE.Matrix4()
  /**
   * Swing a skater's stick about his top hand until the blade's low edge sits on
   * the ice. Only for a blade hovering a little (≤ 0.8 ft, full correction up to
   * 0.6) and no action clip playing — a shot, pass or hit lifts it on purpose.
   */
  /** Who is stickhandling now (at most one: the carrier). */
  private handler: PlayerPose | null = null
  /**
   * The puck carrier handles the puck (the looping stickhandle clip) while a
   * checker closes within ~11 ft, and settles back to the carry when he's in
   * open ice — the puck rides the blade through it. Never over an action clip.
   */
  private updateStickhandling(carrier: PlayerPose | null, carrying: boolean): void {
    let want: PlayerPose | null = null
    if (carrier && carrying && carrier.layer && !carrier.rig.goalie) {
      const mine = this.homePoses.includes(carrier) ? this.awayPoses : this.homePoses
      let near = Infinity
      for (const o of mine) {
        if (!o.rig.visible || o.mode === 'idle') continue
        near = Math.min(near, Math.hypot(o.worldX.pos - carrier.worldX.pos, o.worldZ.pos - carrier.worldZ.pos))
      }
      const busy = carrier.layer.playing.some((n) => n !== 'stickhandle' && n !== 'hockey_stop' && n !== 'skate_start')
      // hysteresis: start inside 11 ft, keep going until 15 ft
      const range = this.handler === carrier ? 15 : 11
      // (a rig with the carrier's base hold handles the puck in that hold: the keyed loop stood the stick
      // up like a cane in front of him - the owner: horrible)
      if (near < range && !busy && !(this.neutralHold && carrier.layer.base !== null)) want = carrier
    }
    if (this.handler && this.handler !== want) this.handler.layer?.stop('stickhandle')
    if (want && this.handler !== want) want.layer?.play('stickhandle')
    this.handler = want
  }

  private readonly groundW = new WeakMap<PlayerPose, number>()
  private groundStick(pose: PlayerPose, dt: number): void {
    if (pose.captureName) return
    const rig = pose.rig
    // (not on the bench: his stick would go through the dasher)
    if (!rig.visible || rig.goalie || pose.mode === 'idle') { this.groundW.delete(pose); return }
    // (a scorer's clip has its blade over the ice already: lifting it switched on and off and the stick jumped in his glove)
    if (pose.layer?.playing.some((n) => SCORER_CLIP.test(n))) { this.groundW.set(pose, 0); return }
    const w = rig.bladeWorld()
    if (!w) return
    // (stickhandling: the blade hops over the puck, and the ice is that far under it)
    const rest = 0.02 + (pose.handle && pose.playerId === pose.handle.id ? pose.handle.lift : 0)
    const lift = w.y - rest
    const playing = pose.layer?.playing
    // the puck carrier keeps his blade down harder (the puck rides it)
    const full = pose.playerId !== null && pose.playerId === this.lastCarrier ? 1.1 : 0.6
    const eligible = !(pose.swingW ?? 0) && !(playing && playing.some((n) => !GROUNDED_CLIPS.has(n))) && lift <= full + 0.2
    // eased in / out (~0.1 s half-life) so a clip starting or ending doesn't pop the stick
    const prev = this.groundW.get(pose) ?? (eligible ? 1 : 0)
    // (a one-handed skater carries the blade a little off the ice on purpose —
    // never with the puck: the blade comes down onto it in a few frames)
    const isCarrier = pose.playerId !== null && pose.playerId === this.lastCarrier
    const free = isCarrier ? 1 : (1 - (pose.gripW?.oneHand ?? 0)) * (1 - Math.min(1, 3 * rig.rideStat.raise))
    const goal = eligible ? (lift <= full ? 1 : 1 - (lift - full) / 0.2) * free : 0
    const k = dt > 0 ? 1 - Math.pow(0.5, dt / (isCarrier && goal > prev ? 0.03 : 0.1)) : 0
    const gw = prev + (goal - prev) * k
    this.groundW.set(pose, gw)
    // (a blade UNDER the ice always comes up onto it: a braced tie-up pushed it as far as 1.9 ft in)
    const under = this.easeSwitches && lift < -0.02 && rig.bones.stick.scale.x > 0.5
    // (a one-knee one-timer's blade comes down on the ice and stays there until the puck is off it: it rode up over it)
    const ku = this.touchEased ? this.kneeShotAt(pose.playerId as string | null) : null
    const kw = ku === null ? 0 : smooth01((ku + 0.11) / 0.05) * (1 - smooth01((ku - 0.01) / 0.09))
    if (!under && ((gw < 0.01 && kw < 0.01) || lift < 0.02)) return
    const weight = under ? 1 : Math.max(gw, kw)
    const hand = rig.topHand
    hand.updateWorldMatrix(true, false)
    this.gPivot.setFromMatrixPosition(hand.matrixWorld)
    const v = this.gV.copy(w).sub(this.gPivot)
    const r = v.length()
    const hLen = Math.hypot(v.x, v.z)
    if (r < 1 || hLen < 0.2) return
    const want = (rest - this.gPivot.y) / r
    if (want < -1 || want > 1) return
    // elevation change (negative = down); positive rotation about (h × up) raises h
    const delta = (Math.asin(want) - Math.asin(v.y / r)) * weight
    this.gAxis.set(-v.z / hLen, 0, v.x / hLen) // h × up
    this.gQ.setFromAxisAngle(this.gAxis, delta)
    this.turnStick(pose, under || kw > 0.01)
  }

  /** Turns the drawn stick by gQ about gPivot (world); `withLow`: a low glove on the shaft goes with it. */
  private turnStick(pose: PlayerPose, withLow: boolean): void {
    const rig = pose.rig
    // world' = T(pivot) · R · T(−pivot) · world
    // the low glove, if it is on the shaft, goes with the shaft as the blade comes up
    const low: 'L' | 'R' = rig.rightHanded ? 'R' : 'L'
    let lowTo: THREE.Vector3 | null = null, lowW = 0
    if (withLow) {
      const lh = new THREE.Vector3().setFromMatrixPosition(rig.bones[`hand_${low}`].matrixWorld)
      const e = rig.bones.stick.matrixWorld.elements
      const up = new THREE.Vector3(e[4], e[5], e[6]).normalize()
      const heel = new THREE.Vector3(e[12], e[13], e[14])
      const off = lh.clone().sub(heel)
      // (as much as it is on it: a yes or no at 0.45 ft took a glove that hung just there onto the turned shaft for one picture and let it go again)
      lowW = pose.netReach && pose.netReach > 0.01 ? 0 : 1 - THREE.MathUtils.smoothstep(off.addScaledVector(up, -off.dot(up)).length(), 0.3, 0.75)
      if (lowW > 0) lowTo = lh.sub(this.gPivot).applyQuaternion(this.gQ).add(this.gPivot)
    }
    this.gM.makeTranslation(this.gPivot.x, this.gPivot.y, this.gPivot.z).multiply(this.gM2.makeRotationFromQuaternion(this.gQ)).multiply(this.gM2.makeTranslation(-this.gPivot.x, -this.gPivot.y, -this.gPivot.z))
    for (const b of [rig.bones.stick, rig.bones.stick_blade]) {
      b.updateWorldMatrix(true, false)
      const world = this.gM2.multiplyMatrices(this.gM, b.matrixWorld)
      const local = world.premultiply(this.gM3.copy(b.parent!.matrixWorld).invert())
      local.decompose(b.position, b.quaternion, b.scale)
      b.updateMatrixWorld(true)
    }
    if (lowTo) {
      const arm = [rig.bones[`upperarm_${low}`], rig.bones[`forearm_${low}`], rig.bones[`hand_${low}`]], was = arm.map((b) => b.quaternion.clone())
      rig.reachHand(low, lowTo)
      if (lowW < 1) { arm.forEach((b, i) => b.quaternion.slerpQuaternions(was[i]!, b.quaternion.clone(), lowW)); arm[0]!.updateMatrixWorld(true) }
    }
  }

  /**
   * The boards have the last word on a stick (they are solid): one that ends up through them after all the easing turns
   * round the top hand until its blade is inside, never across his own body. It keeps to the side it went to, and it
   * goes and comes back over a few frames (all at once, the blade jumped: jank 11.5 -> 12.7).
   */
  private stickOffBoards(pose: PlayerPose, dt: number): void {
    const rig = pose.rig
    const held = pose.wallTurn ?? 0
    // (over the boards his stick is where the climb has it: what is left of a turn is let go softly)
    const leaving = (pose.climb ? true : pose.mode !== 'play' && this.coreShare(pose) > 0.5) && Math.abs(held) > 0.005
    if (!rig.visible || rig.goalie || ((pose.mode !== 'play' || pose.climb) && !leaving) || rig.bones.stick.scale.x < 0.5) { pose.wallTurn = pose.wallTurnV = 0; return }
    const w = rig.bladeWorld()
    if (!w) return
    // (a man on the skating core sees the wall coming: his stick starts round before he is there, and keeps to its side)
    const own = this.coreShare(pose) > 0.5
    const aheadX = own ? pose.vx * WALL_AHEAD_S : 0
    const aheadZ = own ? pose.vz * WALL_AHEAD_S : 0
    const clearAt = (x: number, z: number): boolean => boardsRoom(x, z) >= STICK_OFF_BOARDS_FT && (!own || boardsRoom(x + aheadX, z + aheadZ) >= STICK_OFF_BOARDS_FT)
    const through = !leaving && !clearAt(w.x, w.z)
    if (!through && Math.abs(held) < 0.005) { pose.wallTurn = pose.wallTurnV = 0; return }
    const hand = rig.topHand
    hand.updateWorldMatrix(true, false)
    this.gPivot.setFromMatrixPosition(hand.matrixWorld)
    const vx = w.x - this.gPivot.x
    const vz = w.z - this.gPivot.z
    let want = 0
    if (through) {
      const clear = (a: number): boolean => {
        const c = Math.cos(a)
        const s = Math.sin(a)
        return clearAt(this.gPivot.x + vx * c + vz * s, this.gPivot.z - vx * s + vz * c)
      }
      // how far it may go each way before it is across him
      const body = wrapAngle(Math.atan2(pose.worldX.pos - this.gPivot.x, pose.worldZ.pos - this.gPivot.z) - Math.atan2(vx, vz))
      const room = (side: number): number => Math.max(0, (body * side > 0 ? Math.abs(body) : 2 * Math.PI - Math.abs(body)) - 0.5)
      const find = (side: number): number => {
        const most = Math.min(2.4, room(side))
        for (let a = 0.06; a <= most; a += 0.06) {
          if (!clear(a * side)) continue
          let lo = a - 0.06
          for (let i = 0; i < 4; i++) { const m = (lo + a) / 2; if (clear(m * side)) a = m; else lo = m }
          return a
        }
        return Infinity
      }
      const l = find(1)
      const r = find(-1)
      // (the side it is on, unless the other is much nearer)
      const stay = own ? 2.6 : 1
      const side = held > 0.01 ? (l < r + stay ? 1 : -1) : held < -0.01 ? (r < l + stay ? -1 : 1) : l <= r ? 1 : -1
      const a = side > 0 ? l : r
      want = Number.isFinite(a) ? a * side : 0
    }
    // (a spring: it starts and stops softly; a plain ease set the blade off at full speed)
    const sp = dt > 0 ? springStep({ pos: held, vel: pose.wallTurnV ?? 0 }, want, dt, 0.05) : { pos: want, vel: 0 }
    if (own && dt > 0) {
      const s: Spring = [held, pose.wallTurnV ?? 0]
      followStep(s, want, 0.085, dt, WALL_TURN_MOST)
      sp.pos = s[0]; sp.vel = s[1]
    }
    pose.wallTurn = sp.pos
    pose.wallTurnV = sp.vel
    if (Math.abs(pose.wallTurn) < 0.005 && want === 0) return
    this.gQ.setFromAxisAngle(this.gAxis.set(0, 1, 0), pose.wallTurn)
    // (both gloves stay where they are on it, the low one slid up to where its arm reaches, and the hold comes in to an arm that still falls short:
    // lastWord.ts; with the puck the stick stays where it is, and his blade on it)
    const word = this.lastWordFor.get(pose), kept = word && !word.watch ? keepHold(rig) : null
    this.turnStick(pose, true)
    if (word && kept) word.kept = { ...kept, q: rig.bones.stick.quaternion.clone(), still: pose.playerId !== null && pose.playerId === this.lastCarrier }
  }

  private readonly bladeTmp = new THREE.Vector3()
  private readonly bladeDir = new THREE.Vector3()
  /**
   * Where a carried puck sits: on the carrier's POSED blade (audit C3 — a
   * fixed body offset left the drawn puck > 1.5 ft off the blade in 32% of
   * carried frames with the owner athletes, whose clips/IK move the stick
   * elsewhere). The blade bone's origin, a few inches along the blade, on the
   * ice. Null (→ the body offset) if the rig has no blade or it's implausibly
   * far from the body (a clip mid-swing, a missing bone binding).
   */
  /** The drawn blade's spot over the ice, lifted or not (a one-timer's backswing): where an arriving puck meets it. Read from the rig. */
  private bladeGround(pose: PlayerPose): { x: number; z: number } | null {
    const spot = this.swingSpot(pose)
    if (spot) return spot
    const w = pose.rig.bladeWorld?.()
    if (w) {
      const d = Math.hypot(w.x - pose.worldX.pos, w.z - pose.worldZ.pos)
      if (Number.isFinite(d) && d <= 7) return { x: w.x, z: w.z }
    }
    return this.bladePoint(pose)
  }

  /** A full swing still on its way to the puck: where on the ice the blade will meet it (the root carried on to the release), else null. */
  private swingSpot(pose: PlayerPose): { x: number; z: number } | null {
    const sw = (pose.swingW ?? 0) > 0.05 ? this.swingFor(pose.playerId as string | null) : null
    if (sw && !contactOf(sw.move).lifted) return null // (it never leaves the ice: the puck is on it)
    const hit = sw && this.swingHit.get(pose)
    if (!sw || !hit || Math.abs(hit.t - sw.t) > 0.01 || sw.u > -0.012) return null
    const c = Math.cos(pose.angle), s = Math.sin(pose.angle), m = pose.rig.rightHanded ? -1 : 1
    return { x: pose.rig.root.position.x - pose.vx * sw.u + m * hit.x * c + hit.z * s, z: pose.rig.root.position.z - pose.vz * sw.u + hit.z * c - m * hit.x * s }
  }

  private bladePoint(pose: PlayerPose, far = 7, high = 0.6): { x: number; z: number } | null {
    // (a stick on its way back or down is no place for the puck: it waits on the ice where he will hit it)
    if (this.swingSpot(pose)) return null
    // the drawn blade's centre, measured from the stick geometry (athlete.ts bladeAnchor)
    const w = pose.rig.bladeWorld?.()
    if (w) {
      const d = Math.hypot(w.x - pose.worldX.pos, w.z - pose.worldZ.pos)
      // blade lifted (a shot follow-through) or implausibly far: fall through
      if (Number.isFinite(d) && d <= far && w.y < high) return { x: w.x, z: w.z }
      if (Number.isFinite(d) && d <= far) return null
    }
    const b = pose.rig.bones?.stick_blade
    if (!b) return null
    b.updateWorldMatrix(true, false)
    const e = b.matrixWorld.elements
    this.bladeDir.setFromMatrixColumn(b.matrixWorld, 0)
    const len = Math.hypot(this.bladeDir.x, this.bladeDir.z)
    const along = len > 1e-6 ? 0.35 / len : 0
    this.bladeTmp.set(e[12]! + this.bladeDir.x * along, 0, e[14]! + this.bladeDir.z * along)
    const d = Math.hypot(this.bladeTmp.x - pose.worldX.pos, this.bladeTmp.z - pose.worldZ.pos)
    if (!Number.isFinite(d) || d > 6.5) return null
    return { x: this.bladeTmp.x, z: this.bladeTmp.z }
  }

  /** Where each man's skates and chest are, for the shade he stands in. */
  private syncFootShade(poses: ReadonlyArray<{ rig: PlayerPose['rig'] }>): void {
    const s = this.footShade
    s.begin()
    for (const { rig } of poses) {
      if (!rig.visible) continue
      const [a, b] = [rig.bones.foot_L, rig.bones.foot_R].map((f) => {
        const e = f.matrixWorld.elements, l = Math.hypot(e[8]!, e[10]!) || 1, fx = e[8]! / l, fz = e[10]! / l
        // (the bone is the ankle: the middle of the blade is a little ahead of it)
        return { x: e[12]! + fx * 0.22, z: e[14]! + fz * 0.22, fx, fz, up: e[13]! - rig.dims.skate }
      })
      const c = rig.bones.chest.matrixWorld.elements
      s.add(a!, b!, { x: c[12]!, y: c[13]!, z: c[14]! }, rig.goalie ? 0.5 : 0)
    }
    s.end()
  }

  private syncBlobs(): void {
    const m = new THREE.Matrix4()
    const poses = [...this.allPoses(), ...this.officials()], drawn = this.footShade.mesh.visible
    if (drawn) this.syncFootShade(poses)
    poses.forEach((p, i) => {
      if (!p.rig.visible || drawn) {
        m.makeScale(0, 0, 0)
      } else {
        const s = p.rig.goalie ? 5.2 + p.butterfly * 1.5 : 4.4
        m.makeScale(s, 1, s * 0.9).setPosition(p.worldX.pos, 0.04, p.worldZ.pos)
      }
      this.blobs.setMatrixAt(i, m)
    })
    // (the puck's own: gone with it at a whistle, and while a goalie holds it in his glove)
    const puckOnIce = this.puckMesh.visible && !this.gloveHolds() ? 1.1 : 0
    m.makeScale(puckOnIce, 1, puckOnIce).setPosition(this.puck.x, 0.035, this.puck.z)
    this.blobs.setMatrixAt(poses.length, m)
    const snow = this.shavings.geometry.getAttribute('position')
    const tint = this.shavings.geometry.getAttribute('color')
    const grain = this.shavings.geometry.getAttribute('grain')
    let flakes = 0
    const sprayDt = this.sprayNew ? this.spray.frame(this.clockPos) : 0
    const wornDt = this.manWear.frame(this.clockPos), clock = this.timeline?.clockAt(this.clockPos), sweat = clock ? sweatAt(clock.period, 1200 - Number(clock.text.slice(0, -3)) * 60 - Number(clock.text.slice(-2))) : 0
    let count = poses.length + 1
    for (const p of poses) {
      if (p.playerId !== null && p.rig.visible) {
        const id = p.playerId as string, w = this.manWear.step(id, wornDt, Math.max(p.rig.brake, p.rig.coreBrake), Math.hypot(p.vx, p.vz), p.rig.bones.hips.matrixWorld.elements[13]!)
        p.rig.setWorn(w.boots, w.clothes, sweat, ownNumber(id, 71))
      }
      if (this.sprayNew && sprayDt > 0 && p.rig.visible && !p.rig.goalie && p.mode !== 'idle') {
        this.spray.shave(p, {
          vx: p.vx, vz: p.vz, brake: Math.max(p.rig.brake, p.rig.coreBrake),
          skates: [p.rig.bones.foot_L, p.rig.bones.foot_R].map((b) => {
            const e = b.matrixWorld.elements
            if (e[13]! > p.rig.dims.skate + 0.14) return null
            const l = Math.hypot(e[8]!, e[10]!) || 1
            return { x: e[12]!, z: e[14]!, fx: e[8]! / l, fz: e[10]! / l }
          }),
        }, this.clockPos, sprayDt, QUALITY_LADDER[this.quality]!.snow)
      }
      if (!p.rig.visible || !p.rig.skatingLoad) continue
      for (const foot of [p.rig.bones.foot_L, p.rig.bones.foot_R]) {
        const e = foot.matrixWorld.elements
        m.makeScale(1.45, 1, 1.45).setPosition(e[12], 0.042, e[14])
        if (!drawn) this.blobs.setMatrixAt(count++, m)
        if (this.sprayNew || foot !== p.rig.bones.foot_R || p.rig.brake <= 0.3) continue
        // Emit along the runner, out across its edge. Reconstruct the
        // short ballistic arcs from the game clock so paused views hold.
        const force = (p.rig.brake - 0.3) / 0.7 * Math.min(1, p.rig.brakeEntrySpeed / 18)
        for (let j = 0; j < 72 * force; j++) {
          const t = (this.clockPos * 5 + j * 0.618) % 1
          const along = ((j * 0.347) % 1 - 0.5) * (1 + t)
          const out = t * force * (1.2 + 2 * ((j * 0.73) % 1))
          snow.setXYZ(flakes++, e[12] - e[4] * 0.74 + e[8] * along - e[0] * out,
            0.04 + out * (1 - t) * 2.4, e[14] - e[6] * 0.74 + e[10] * along - e[2] * out)
        }
      }
    }
    if (this.sprayNew) this.spray.draw(this.clockPos, (x, y, z, fade, size) => { snow.setXYZ(flakes, x, y, z); grain.setX(flakes, size); tint.setW(flakes++, fade) })
    // the blow through the skates: both men's edges bite, a burst of snow along the push (none in a rub)
    for (const h of this.hits) {
      const u = this.clockPos - h.t
      if (u > 0.7) continue
      if (u <= 0) break
      const j = this.hitBody ? joltOf(h) * (0.45 + 0.55 * h.force) : 0
      if (j < 0.2 || !h.push) continue
      const n = Math.min(Math.floor(150 * j), snow.count - flakes)
      for (let i = 0; i < n; i++) {
        const r1 = (i * 0.618) % 1, r2 = (i * 0.347 + 0.11) % 1, r3 = (i * 0.731 + 0.37) % 1
        const y = 0.05 + (3 + 8 * r2 * j) * u - 16.1 * u * u
        if (y < 0.03) continue
        const side = (r3 - 0.5) * 2
        const go = (2 + 11 * r1 * j) * u * Math.exp(-0.8 * u)
        const w = side * (0.9 + 5 * u)
        tint.setW(flakes, 1)
        grain.setX(flakes, 1)
        snow.setXYZ(flakes++, h.x + h.push.x * go - h.push.z * w, y, h.z + h.push.z * go + h.push.x * w)
      }
    }
    this.shavings.visible = flakes > 0
    if (flakes) {
      this.shavings.geometry.setDrawRange(0, flakes)
      snow.needsUpdate = true
      tint.needsUpdate = true
      grain.needsUpdate = true
    }
    this.blobs.count = count
    this.blobs.instanceMatrix.needsUpdate = true
  }

  private departSeq = 0

  /**
   * Bind one team's on-ice skaters to rigs and move every rig — from the
   * ENGINE's facts (W2). The agent engine changes through the bench door: a
   * man coming on appears at his door, a man going off has skated to it. So
   * the renderer only draws the step through the door (a hop over the boards),
   * and invents nothing on the ice:
   *  - no idle bench rigs standing at the boards (the owner's "too many men");
   *  - a man the sim took off FAR from his door (a stoppage change) walks to it
   *    only while the play is dead, and is gone the instant play is live;
   *  - never more drawn on the ice than the sim has there.
   * On a seek (dt 0) everything snaps and nobody is mid-change.
   */
  private syncSide(
    team: 'home' | 'away',
    poses: PlayerPose[],
    pos: ReadonlyArray<{ x: number; y: number } | undefined>,
    ids: ReadonlyArray<PlayerId | undefined> | undefined,
    dt: number, simDt: number, puckWx: number, puckWz: number,
    facing?: ReadonlyArray<number | undefined>,
  ): void {
    const gate = BENCH_GATE[team]
    const dead = this.deadAt(this.clockPos) !== null
    const idList = (ids ?? []).map((id) => (id as string | undefined))
    // (who the play has on the ice in a moment climbs over now, to land as it does)
    const now = idList.length
    if (!this.attempt) for (const n of this.comingOver(team, poses, idList, dt)) { idList.push(n.id); pos = [...pos, n] }
    const slots = poses.map((p) => ({ id: p.playerId as string | null, mode: p.mode }))
    const { follow, entered, left } = assignRigs(slots, idList, poses.map((p) => p.departSeq), this.wornBy(poses))
    // just scored, play dead: the men coming off go the long way, along their bench (fist bumps)
    const scored = dead && this.benchGoals.some((g) => g.side === team && this.clockPos >= g.t && this.clockPos - g.t < GOAL_LAP_WINDOW_S)
    for (const r of left) {
      poses[r]!.departT = 0
      poses[r]!.departSeq = ++this.departSeq
      poses[r]!.labelOn = false
      // (the agent engine has already brought the scoring five along their bench before the change: no second lap)
      poses[r]!.lap = scored && !this.engineLap ? 1 : 0
    }
    const atDoor: number[] = []
    poses.forEach((pose, r) => {
      const slot = slots[r]!
      if (this.pre) ({ x: puckWx, z: puckWz } = this.preTurn(slot.mode === 'idle' ? null : slot.id))
      pose.mode = slot.mode
      if (slot.id !== (pose.playerId as string | null)) this.updatePoseLabelForPlayer(pose, slot.id as PlayerId | null)
      const k = follow[r]!
      if (pose.mode !== 'departing' || dt === 0) pose.leaveV = null
      if (pose.mode !== 'departing') pose.offX = null
      if (pose.mode !== 'play') pose.join = null
      if (pose.mode !== 'departing' && pose.climb?.way === 'off') pose.climb = null
      if (pose.mode === 'idle' || (pose.mode === 'departing' && dt === 0)) {
        // on the bench: not drawn (the arena's bench is the bench)
        pose.mode = 'idle'
        pose.playerId = null
        pose.labelOn = false
        pose.rig.visible = false
        return
      }
      if (pose.mode === 'departing') {
        // (a man changed for while he is down gets up first, then skates off from a standstill: he was towed to the bench
        // at full speed on one knee)
        const g = this.getupMove ? this.getups.get(pose) : undefined
        const upS = g && g.id === (pose.playerId as string | null) ? this.clockPos - g.free - (GETUP.len - GETUP.outS - GETUP.leadS) / g.rate : Infinity
        if (upS < DEPART_SPEED / UP_ACCEL) {
          pose.rig.visible = true
          const v = Math.max(0, upS) * UP_ACCEL
          this.updatePose(pose, v > 0 ? gate.x : pose.worldX.pos, v > 0 ? gate.z : pose.worldZ.pos, dt, simDt, puckWx, puckWz, Math.max(0.01, v))
          return
        }
        pose.departT += dt
        // a penalised man goes to the PENALTY BOX, not the bench (W2)
        const box = dead && pose.playerId !== null ? this.penaltyFor(pose.playerId as string, this.clockPos) : null
        if (box) {
          pose.rig.visible = true
          const bx = PENALTY_BOX[team].x
          const led = this.fightMen(this.clockPos, 0).includes(pose)
          const to = toBox(pose.worldX.pos, pose.worldZ.pos, bx, RINK_HALF_W - 1.5, BENCH_Z, led, (deadWindowAt(this.deadTimes, this.clockPos)?.to ?? this.clockPos) - this.clockPos)
          this.leave(pose, to.x, to.z, dt, simDt, puckWx, puckWz, to.speed)
          if (pose.worldZ.pos <= -BENCH_Z + 0.5 && Math.abs(pose.worldX.pos - bx) < 2) {
            pose.mode = 'idle'
            pose.playerId = null
            pose.rig.visible = false
          }
          return
        }
        // (on the boards already: he goes on over)
        if (pose.climb?.way === 'on') pose.climb = null
        const door = Math.hypot(pose.worldX.pos - gate.x, pose.worldZ.pos - gate.z)
        // far from his door in live play: the sim has him off — so is the picture
        if (door > DOOR_NEAR_FT && !dead) {
          pose.mode = 'idle'
          pose.playerId = null
          pose.rig.visible = false
          return
        }
        pose.rig.visible = true
        // (beside a mate who is coming over the boards just there, not across his way)
        // (a place of his own among the men going off with him, near where he comes to the boards, and he keeps it: they climbed out of one heap)
        const over = poses.filter((p) => p !== pose && p.rig.visible && (p.mode === 'arriving' || p.join) && p.worldZ.pos > RINK_HALF_W - 7).map((p) => p.worldX.pos).concat(this.goingOver(team, this.clockPos))
        if (pose.offX == null) {
          const mates = this.goingOff(poses, pose), wish = Math.max(gate.x - 7, Math.min(gate.x + 7, pose.worldX.pos + pose.vx * 0.12))
          const free = doorSpot(wish, mates.concat(over), PASS_FT)
          pose.offX = Math.abs(free - gate.x) <= BENCH_HALF_FT ? free : doorSpot(wish, mates, PASS_FT)
        } else if (!pose.climb) for (const p of poses) {
          // (two whose places lie the other way round than they come change places: they crossed at the rail)
          if (p === pose || p.mode !== 'departing' || p.offX == null || p.climb || Math.abs(p.worldX.pos - pose.worldX.pos) < 0.5) continue
          if ((p.worldX.pos - pose.worldX.pos) * (p.offX - pose.offX!) < 0) [p.offX, pose.offX] = [pose.offX!, p.offX]
        }
        const exitX = pose.offX!
        // (somebody is coming over just there: he waits a stride back until the place is clear)
        const wait = !pose.climb && over.some((x) => Math.abs(x - exitX) < PASS_FT - 0.6)
        if (pose.lap && dead && pose.departT < DEPART_WALK_MAX_S) {
          // the lap: to the far end of the bench, then along the boards past the men there
          const far = BENCH_CX[team] - (team === 'home' ? 1 : -1) * 13
          const laneZ = gate.z - 1.6
          if (pose.lap === 1) {
            this.leave(pose, far, laneZ, dt, simDt, puckWx, puckWz, DEPART_SPEED)
            if (Math.hypot(pose.worldX.pos - far, pose.worldZ.pos - laneZ) < 2.5) pose.lap = 2
            return
          }
          if (Math.abs(pose.worldX.pos - exitX) > 2.5) {
            this.leave(pose, exitX, laneZ, dt, simDt, puckWx, puckWz, LAP_SPEED)
            return
          }
          pose.lap = 0
        }
        // (he slows for the boards: his hand goes on the rail from there)
        const upTo = RINK_HALF_W - CLIMB.startFt + (wait ? -2.5 : 0.5)
        // (by the boards but far along them from his bench, after a whistle, he skates to it first: he climbed over where he stood, 50 ft away)
        const soon = pose.departT < DEPART_WALK_MAX_S
        const along = !pose.climb && Math.abs(pose.worldX.pos - exitX) > (soon ? 1.2 : CLIMB_NEAR_FT) || (wait && soon)
        if (along || (!pose.climb && soon && pose.worldZ.pos < RINK_HALF_W - CLIMB.startFt)) {
          this.leave(pose, exitX, upTo, dt, simDt, puckWx, puckWz, DEPART_SPEED)
          if (along && pose.departT > DEPART_WALK_MAX_S + DEPART_TIMEOUT_S) {
            pose.mode = 'idle'
            pose.playerId = null
            pose.rig.visible = false
          }
        } else {
          // over the boards and down onto the bench
          const down = !!pose.climb && this.clockPos - pose.climb.t0 >= CLIMB.downS.off
          if (down) { /* on the bench */ } else if (!pose.climb && pose.worldZ.pos < RINK_HALF_W - CLIMB.startFt) this.leave(pose, exitX, upTo, dt, simDt, puckWx, puckWz, HOP_SPEED)
          else this.climbOver(pose, 'off', exitX, dt, simDt, puckWx, puckWz)
          // (the timeout is a backstop past any walk: a man who walked to the door in a
          // stoppage still climbs the boards rather than popping out at them)
          if (down || pose.departT > DEPART_WALK_MAX_S + DEPART_TIMEOUT_S) {
            // (the bench has him from where he came down)
            if (pose.playerId) this.cameDown.set(pose.playerId as string, pose.worldX.pos)
            pose.climb = null
            pose.mode = 'idle'
            pose.playerId = null
            pose.rig.visible = false
          }
        }
        return
      }
      const p = pos[k]
      if (this.pre && slot.id && dt > 0 && !this.pre.seen(slot.id, this.clockPos)) {
        // (out of every picture for a while: he goes on over the ice, and is a body again a second before he is seen)
        pose.worldX = snapSpring(normXtoWorld(p?.x ?? 0))
        pose.worldZ = snapSpring(normYtoWorld(p?.y ?? 0))
        pose.rig.visible = false
        pose.unseen = true
        return
      }
      // (back in the picture: he is put down there with the speed he has. Kept from when he was last seen, his old place
      // made him "skate" at 100-680 ft/s for a moment, which threw his hips and his skates up to 2.5 ft off the ice)
      const again = pose.unseen === true
      if (again) {
        this.forgetBody(pose)
        const f = facing?.[k]
        if (f !== undefined) pose.angle = Math.atan2(Math.cos(f), Math.sin(f))
      }
      pose.rig.visible = true
      const c = this.contactAt(slot.id ?? '', this.clockPos, normXtoWorld(p?.x ?? 0), normYtoWorld(p?.y ?? 0))
      let tx = c.x
      let tz = c.z
      // The sim may assign the returning man a far-bench spawn. Finish his gate
      // crossing with that same on-ice rig before normal speed-limited pursuit.
      const released = this.benchPens.find(p => p.id === slot.id && crossing(p, this.clockPos))
      if (released) {
        const exit = boxPose(released, this.clockPos, 0)
        pose.mode = 'play'
        pose.worldX = snapSpring(exit.x)
        pose.worldZ = snapSpring(exit.z)
        if (entered.includes(r)) {
          pose.prevWx = exit.x
          pose.prevWz = exit.z
          pose.velSmX = pose.velSmZ = pose.angle = 0
        }
        this.updatePose(pose, exit.x, exit.z, dt, simDt, puckWx, puckWz, HOP_SPEED, simFacingOf(0))
        return
      }
      if (again || entered.includes(r)) {
        const nearDoor = Math.hypot(tx - gate.x, tz - gate.z) < DOOR_NEAR_FT
        if (dt === 0 || again || !nearDoor) {
          // a seek, or a man the sim put straight onto the ice: draw him where he is
          pose.mode = 'play'
          const tl = this.timeline
          if (dt > 0 && tl) this.startV = startSpeeds(tl.sampleAt(this.clockPos - START_V_S / 2), tl.sampleAt(this.clockPos + START_V_S / 2), START_V_S, MAX_RENDER_SPEED)
          const v = this.putDown(pose, tx, tz)
          pose.lead = { x: tx, z: tz, vx: v.x, vz: v.z }
          pose.prevWx = tx
          pose.prevWz = tz
          pose.velSmX = v.x
          pose.velSmZ = v.z
        } else {
          // over the boards from the bench, right behind his door
          // (beside whoever is climbing over there already: two men the play has one behind the other started inside each other;
          // and beside the man he relieves, or they met head on a third of a second later)
          // (where each of them will be when he lands: a mate may still be on his way to this very door)
          const at = doorSpot(this.goSpot.get(slot.id!)?.x ?? tx, atDoor.concat(this.goingOver(team, this.clockPos, slot.id!), this.goingOff(poses, pose), poses.filter((p, j) => p !== pose && p.rig.visible && p.mode !== 'idle' && !entered.includes(j) && p.worldZ.pos + p.vz * LAND_S > RINK_HALF_W - 6).map((p) => p.worldX.pos + (slots[poses.indexOf(p)]!.mode === 'departing' ? 0 : p.vx * LAND_S))), PASS_FT)
          atDoor.push(at)
          // (from where he stands waiting on the bench)
          const from = this.bench?.[team].skaters.find((f) => f.id === slot.id && f.spot && f.spot.z > 0)?.pos.x ?? at
          const x = at + Math.max(-PASS_FT / 4, Math.min(PASS_FT / 4, from - at))
          this.goSpot.set(slot.id!, { team, x: at, t: this.goSpot.get(slot.id!)?.t ?? this.clockPos, s: this.goSpot.get(slot.id!)?.s ?? GO_S.near })
          this.forgetBody(pose)
          const move = climbMove(slot.id!, this.clockPos)
          pose.climb = { id: slot.id!, way: 'on', move, t0: this.clockPos, x: at, dx: [x - at, 0], dz: [0, 0] }
          pose.worldX = snapSpring(x)
          pose.worldZ = snapSpring(RINK_HALF_W - climbAt('on', move, 0).at)
          pose.prevWx = x
          pose.prevWz = pose.worldZ.pos
          pose.velSmX = 0
          pose.velSmZ = 0
          pose.angle = Math.PI
          // (his own speed over the boards, not that of the man this body was before)
          pose.vx = 0
          pose.vz = 0
        }
      }
      if (pose.mode === 'arriving') {
        // once his skates are down he is in the play: the normal follow takes him
        if (k < now && (!pose.climb || this.clockPos - pose.climb.t0 >= CLIMB.downS.on)) {
          pose.mode = 'play'
          // the play is on ahead of him: he skates up to it, from the speed he has
          const pb = dt > 0 && simDt > 0 ? simDt / dt : 1, body = this.pace * this.goalPace(this.clockPos), tl = this.timeline
          const v = (tl && slot.id && startSpeeds(tl.sampleAt(this.clockPos - START_V_S / 2), tl.sampleAt(this.clockPos + START_V_S / 2), START_V_S, MAX_RENDER_SPEED).get(slot.id)) || { x: 0, z: 0 }
          pose.join = { x: [pose.worldX.pos - tx, pose.worldX.vel / pb - v.x * body], z: [pose.worldZ.pos - tz, pose.worldZ.vel / pb - v.z * body] }
        } else {
          // (straight over: he heads for his place in the play once he is on the ice, not across the man he relieves)
          if (pose.climb) this.climbOver(pose, 'on', pose.climb.x, dt, simDt, puckWx, puckWz)
          return
        }
      }
      if (pose.join) {
        const { x, z } = pose.join
        followStep(x, 0, JOIN.hl, simDt, JOIN.push)
        followStep(z, 0, JOIN.hl, simDt, JOIN.push)
        tx += x[0]; tz += z[0]
        if (dt === 0 || Math.hypot(x[0], z[0]) < 0.05 && Math.hypot(x[1], z[1]) < 0.2) pose.join = null
      }
      // a shooter's blade on the puck at his release (VT30)
      const lead = slot.id && this.leadOn ? this.releaseLead(pose, slot.id, this.clockPos, tx, tz) : null
      if (lead && dt > 0) {
        // (standing back from a puck he carried: he comes up to it as the lead comes in, not in a frame)
        const k = 1 - (this.releaseAt(slot.id!, this.clockPos)?.w ?? 1), off = this.carryOff(pose, null, simDt, puckWx, puckWz, tx, tz)
        lead.dx += off.x * k
        lead.dz += off.z * k
        // (and no lag on the spring through it: the body is where the blade needs it)
        this.updatePose(pose, tx + lead.dx, tz + lead.dz, dt, simDt, puckWx, puckWz, MAX_RENDER_SPEED, facing?.[k], this.leadQuick ? RELEASE_LEAD.followHL : pose.followHL)
        return
      }
      // after a goal: the line along its bench drawn a stride nearer the boards and spaced out (goalLineOffset);
      // in a scrum after a whistle: drawn in on his man (scrumOffsets)
      const lo = slot.id ? this.gather?.offsets.get(slot.id)
        ?? (this.gloveTap ? this.goalLineOffset(team, slot.id, tz) : null)
        ?? this.scrumOff.get(slot.id) ?? this.foRoom.get(slot.id) : null
      const fw = this.faceoffWing(pose, tx, tz)
      const fc = fw ? null : this.faceoffPart(pose)
      const away = fc?.role === 'centre' ? (tx >= fc.c.x ? 1 : -1) * FACEOFF_POSE.back * fc.w : 0
      const off = this.carryOff(pose, slot.id, simDt, puckWx, puckWz, tx, tz)
      if (fw) this.updatePose(pose, tx + fw.set.dx * fw.w + (lo?.dx ?? 0), tz + (lo?.dz ?? 0), dt, simDt, puckWx, puckWz, MAX_RENDER_SPEED, facing?.[k], undefined, { yaw: fw.set.yaw, w: fw.w })
      else if (off.x || off.z) this.updatePose(pose, tx + off.x + (lo?.dx ?? 0), tz + off.z + (lo?.dz ?? 0), dt, simDt, puckWx, puckWz, MAX_RENDER_SPEED, facing?.[k])
      else if (lo || away) this.updatePose(pose, tx + (lo?.dx ?? 0) + away, tz + (lo?.dz ?? 0), dt, simDt, puckWx, puckWz, MAX_RENDER_SPEED, facing?.[k])
      else this.updatePose(pose, tx, tz, dt, simDt, puckWx, puckWz, MAX_RENDER_SPEED, facing?.[k])
    })
    // Never too many men: in live play at most one departing skater (inside
    // ~10 ft of his door) may still be drawn alongside the sim's full unit.
    if (dead) return
    // (a man on the boards is not on the ice)
    const onIce = poses.filter((p) => p.rig.visible && (p.mode === 'play' || p.mode === 'arriving') && !p.climb).length
    const leaving = poses
      .filter((p) => p.rig.visible && p.mode === 'departing' && !p.climb)
      .sort((a, b) => Math.hypot(a.worldX.pos - gate.x, a.worldZ.pos - gate.z) - Math.hypot(b.worldX.pos - gate.x, b.worldZ.pos - gate.z))
    const allowed = Math.max(0, Math.min(1, 6 - onIce))
    for (const p of leaving.slice(allowed)) {
      p.mode = 'idle'
      p.playerId = null
      p.labelOn = false
      p.rig.visible = false
    }
  }

  /** Move a rig at the hop's own pace (no position spring lag): a change is a
   *  few feet through the door, not a chase across the ice. */
  /** Everybody else on the ice, for a man who has to find his way among them. */
  private othersOnIce(me: PlayerPose): OnIce[] {
    const all: OnIce[] = []
    for (const p of [...this.allPoses(), ...this.officials()]) if (p !== me && p.rig.visible && (p.official || p.rig.goalie || p.mode !== 'idle') && Math.abs(p.worldZ.pos) < RINK_HALF_W + 1) all.push(this.withPath(p))
    return all
  }
  /** Where a man on his way to the bench or over its boards will be (he turns in to them; straight on he was looked for out on the ice). */
  private benchWay(p: PlayerPose): OnIce | null {
    const at = [0.3, 0.6, 0.9, 1.2, 1.5], me = { x: p.worldX.pos, z: p.worldZ.pos, vx: p.vx, vz: p.vz }, c = p.climb
    if (c) return { ...me, path: at.map((t) => ({ t, x: c.x, z: RINK_HALF_W + (c.way === 'off' ? 1 : -1) * climbAt(c.way, c.move, this.clockPos - c.t0 + t).at })) }
    if (p.mode !== 'departing' || p.lap) return null
    const g = BENCH_GATE[this.homePoses.includes(p) ? 'home' : 'away'], dx = (p.offX ?? g.x) - me.x, dz = RINK_HALF_W - 3 - me.z, d = Math.hypot(dx, dz), v = Math.min(HOP_SPEED, d / 0.6)
    return d < 0.5 ? null : { ...me, path: at.map((t) => { const k = Math.min(1, (v * t) / d); return { t, x: me.x + dx * k, z: me.z + dz * k } }) }
  }
  /** Where the play has everybody 0.2, 0.4 ... 1.2 s from now, by the clock's fifths of a second (one look at the play per fifth). */
  private readonly aheadAt = new Map<number, Map<string, { x: number; z: number }>>()
  private aheadOf: MatchTimeline | null = null
  private withPath(p: PlayerPose): OnIce {
    if (this.aheadOf !== this.timeline) { this.aheadAt.clear(); this.aheadOf = this.timeline }
    const me: OnIce = { x: p.worldX.pos, z: p.worldZ.pos, vx: p.vx, vz: p.vz }
    if (!p.playerId || p.mode !== 'play' || p.join) return me
    const now = Math.floor(this.clockPos * 5), path: Array<{ t: number; x: number; z: number }> = []
    for (const k of [...this.aheadAt.keys()]) if (k <= now || k > now + 6) this.aheadAt.delete(k)
    for (let k = now + 1; k <= now + 6; k++) {
      let at = this.aheadAt.get(k)
      if (!at) {
        at = new Map()
        const s = this.timeline?.sampleAt(k / 5)
        s?.homeIds?.forEach((id, i) => { const q = s.home[i]; if (id && q) at!.set(id, { x: normXtoWorld(q.x), z: normYtoWorld(q.y) }) })
        s?.awayIds?.forEach((id, i) => { const q = s.away[i]; if (id && q) at!.set(id, { x: normXtoWorld(q.x), z: normYtoWorld(q.y) }) })
        this.aheadAt.set(k, at)
      }
      const q = at.get(p.playerId)
      if (!q) break
      path.push({ t: k / 5 - this.clockPos, ...q })
    }
    return path.length ? { ...me, path } : me
  }
  /**
   * On his way off, to a spot: from the way he is moving now, no harder than skates push. He used to have all of his speed in one frame,
   * whichever way he had been going, and his skates were left behind him.
   */
  private leave(pose: PlayerPose, tx: number, tz: number, dt: number, simDt: number, puckWx: number, puckWz: number, speed: number): void {
    if (dt <= 0 || simDt <= 0) { this.updatePose(pose, pose.worldX.pos, pose.worldZ.pos, dt, simDt, puckWx, puckWz, speed); return }
    const pb = simDt / dt
    const v = (pose.leaveV ??= { x: pose.worldX.vel / pb, z: pose.worldZ.vel / pb })
    const dx = tx - pose.worldX.pos, dz = tz - pose.worldZ.pos
    // (round whoever is in between: he went straight to the door through his mates. By the door they stand closer)
    leaveStep(v, dx, dz, speed, LEAVE_ACCEL, simDt, (vx, vz) => wayRound({ x: pose.worldX.pos, z: pose.worldZ.pos, vx, vz }, this.othersOnIce(pose), Math.min(WAY_ROUND.roomFt, 2.3 + Math.hypot(dx, dz) * 0.1)))
    const x = pose.worldX.pos + v.x * simDt, z = pose.worldZ.pos + v.z * simDt
    pose.worldX = { pos: x, vel: v.x * pb }
    pose.worldZ = { pos: z, vel: v.z * pb }
    this.updatePose(pose, x, z, dt, simDt, puckWx, puckWz, DEPART_SPEED)
    // (the follow would let him glide on past where he has got to)
    pose.worldX = { pos: x, vel: v.x * pb }
    pose.worldZ = { pos: z, vel: v.z * pb }
  }

  /** Over the bench boards at his own pace (climb.ts), from the way he came to them. */
  private climbOver(pose: PlayerPose, way: ClimbWay, x: number, dt: number, simDt: number, puckWx: number, puckWz: number): void {
    const s = way === 'off' ? 1 : -1, pb = dt > 0 && simDt > 0 ? simDt / dt : 1
    if (!pose.climb) {
      const move = climbMove(pose.playerId as string, this.clockPos), from = way === 'off' ? CLIMB.fromS : 0, p0 = climbAt(way, move, -from), v = pose.leaveV ?? { x: pose.worldX.vel / pb, z: pose.worldZ.vel / pb }
      pose.climb = { id: pose.playerId as string, way, move, t0: this.clockPos + from, x, dx: [pose.worldX.pos - x, v.x], dz: [pose.worldZ.pos - (RINK_HALF_W + s * p0.at), v.z - s * p0.v] }
    }
    const c = pose.climb, p = climbAt(way, c.move, this.clockPos - c.t0)
    followStep(c.dx, 0, CLIMB_IN.x, simDt)
    followStep(c.dz, 0, CLIMB_IN.z, simDt)
    const at = { x: c.x + c.dx[0], z: RINK_HALF_W + s * p.at + c.dz[0] }, v = { x: c.dx[1], z: s * p.v + c.dz[1] }
    const clock = this.choreo?.clock ?? this.clockPos
    pose.faceOverride = { angle: way === 'off' ? 0 : Math.PI, until: clock + 0.1 }
    pose.worldX = { pos: at.x, vel: v.x * pb }
    pose.worldZ = { pos: at.z, vel: v.z * pb }
    this.updatePose(pose, at.x, at.z, dt, simDt, puckWx, puckWz, HOP_SPEED)
    // (the follow would let him glide on past where he has got to)
    pose.worldX = { pos: at.x, vel: v.x * pb }
    pose.worldZ = { pos: at.z, vel: v.z * pb }
  }

  /** Where along the boards each man about to go on will climb over, given out as he gets up from the bench. */
  private readonly goSpot = new Map<string, { team: 'home' | 'away'; x: number; t: number; /** ...and how long before he climbs (s) */ s: number }>()
  /** The places taken by men who are about to go over, or are on their way (`but` himself). */
  private goingOver(team: 'home' | 'away', t: number, but?: string): number[] {
    const out: number[] = []
    for (const [id, g] of this.goSpot) {
      if (t < g.t || t > g.t + g.s + CLIMB.leadS + CLIMB.downS.on) this.goSpot.delete(id)
      else if (g.team === team && id !== but) out.push(g.x)
    }
    return out
  }

  /** The places along the boards of the men on their way off (`but` himself). */
  private goingOff(poses: PlayerPose[], but?: PlayerPose): number[] {
    return poses.flatMap((p) => p !== but && p.mode === 'departing' && p.offX != null ? [p.offX] : [])
  }

  /** Where each man who climbed off came down on the bench (ft along it). */
  private readonly cameDown = new Map<string, number>()

  /** The men the play puts on the ice by their bench door within the time a climb takes, with where it will have them then. */
  private comingOver(team: 'home' | 'away', poses: PlayerPose[], on: ReadonlyArray<string | undefined>, dt: number): Array<{ id: string; x: number; y: number }> {
    if (this.pre || !this.timeline) return []
    if (this.overAt !== this.clockPos || !this.overSnap) { this.overAt = this.clockPos; this.overSnap = this.timeline.sampleAt(this.clockPos + CLIMB.leadS) }
    const s = this.overSnap, gate = BENCH_GATE[team], out: Array<{ id: string; x: number; y: number }> = []
    const ids = team === 'home' ? s?.homeIds : s?.awayIds, at = team === 'home' ? s?.home : s?.away
    ids?.forEach((id, i) => {
      const q = at?.[i]
      if (!id || !q || on.includes(id)) return
      const own = poses.find((p) => p.playerId === id && p.mode !== 'idle')
      // (begun, he goes on; a held picture or a jump of the clock begins none)
      if (own ? !(own.mode === 'arriving' && own.climb) : dt <= 0) return
      if (!own && Math.hypot(normXtoWorld(q.x) - gate.x, normYtoWorld(q.y) - gate.z) >= DOOR_NEAR_FT) return
      if (this.benchPens.some((p) => p.id === id && this.clockPos + CLIMB.leadS >= p.t && (this.clockPos < p.end || crossing(p, this.clockPos + CLIMB.leadS)))) return
      out.push({ id, x: q.x, y: q.y })
    })
    return out
  }
  private overAt = -1
  private overSnap: PosSnapshot | null | undefined = null

  /** How fast the game has each man going at the spot just jumped to (world ft/s): he is put down skating, not standing (startSpeed.ts). */
  private startV: ReturnType<typeof startSpeeds> = new Map()
  /** Put him down at a spot with the speed he has there: `game` for his body, `wall` for the follow. */
  private putDown(pose: PlayerPose, wx: number, wz: number): { x: number; z: number } {
    const v = (pose.mode === 'play' && pose.playerId !== null && this.startV.get(pose.playerId as string)) || { x: 0, z: 0 }
    const body = this.pace * this.goalPace(this.clockPos), wall = body * Math.min(this.speed, 4)
    pose.worldX = { pos: wx, vel: v.x * wall }
    pose.worldZ = { pos: wz, vel: v.z * wall }
    pose.vx = v.x * body
    pose.vz = v.z * body
    return { x: v.x * wall, z: v.z * wall }
  }

  /**
   * How far the play takes him in the next `s` wall seconds (world ft), read off the line. The follow used to aim along his eased speed, a
   * guess that comes late: every change of speed was drawn up to 1.23 times as big (one or two a second), so a man who eased off by 3 ft/s
   * was seen to stop and go. Aimed at where he really will be, the spring only ever rounds it off. Null: no line, or a jump in it.
   */
  followAhead = true
  private readonly aheadMen = new Map<string, { x: number; z: number; vx: number; vz: number }>()
  private aheadClock = -1
  /** Once a frame, before the men are placed. */
  private placeAhead(dt: number): void {
    this.aheadMen.clear()
    const was = this.aheadClock
    this.aheadClock = this.clockPos
    if (!this.followAhead || this.pre || !this.timeline || was < 0 || dt <= 0) return
    // (as fast as the clock really ran this frame: slowed for a goal, sped up, held)
    const ran = (this.clockPos - was) / dt, s = springLeadS(PLAYER_FOLLOW_HL, dt) * ran, most = MAX_RENDER_SPEED * s + 0.1
    if (ran < 0 || ran > 8) return
    const a = this.timeline.sampleAt(this.clockPos), b = this.timeline.sampleAt(this.clockPos + s)
    for (const [ids, at, had, from] of [[b?.homeIds, b?.home, a?.homeIds, a?.home], [b?.awayIds, b?.away, a?.awayIds, a?.away]] as const) ids?.forEach((id, i) => {
      const q = at?.[i], w = from?.[had?.indexOf(id) ?? -1]
      if (!id || !q || !w) return
      const x = normXtoWorld(q.x) - normXtoWorld(w.x), z = normYtoWorld(q.y) - normYtoWorld(w.y)
      if (Math.hypot(x, z) <= most) this.aheadMen.set(id as string, { x, z, vx: s > 0 ? x / s : 0, vz: s > 0 ? z / s : 0 })
    })
  }

  private updatePose(pose: PlayerPose, wx: number, wz: number, dt: number, simDt: number, puckWx: number, puckWz: number, maxSpeed = MAX_RENDER_SPEED, simFacing?: number, followHL = pose.followHL, turned?: { yaw: number; w: number }): void {
    // the engine's own body facing (agent engine: backward-skating D, pivots) → renderer yaw
    let simAngle = simFacing !== undefined ? Math.atan2(Math.cos(simFacing), Math.sin(simFacing)) : null
    // (a wing at a draw is drawn facing the dot, not the man he is lined up with)
    if (turned && simAngle !== null) simAngle += wrapAngle(turned.yaw - simAngle) * turned.w
    if (dt > 0) {
      const px = pose.worldX.pos
      const pz = pose.worldZ.pos
      // followHL: slower while a player is knocked down (choreo.ts), so his
      // body slides and then catches up on the spring instead of snapping
      const hl = Math.min(followHL, pose.followHL)
      // The lead (owner reel 2026-11b, VT28 / VT17): the spring trailed a
      // skating man by 2·HL/1.678 s of his speed (~0.095 s, ~2 ft at 22 ft/s),
      // and the carrier's blade, bent to the SIM's puck 2.3 ft ahead of the
      // sim's body, reached 4.6 ft out from the drawn skates (the lance on a
      // hard stride). Aimed that far ahead along his own velocity, the spring
      // sits on him and still smooths the stream's jumps. Only in play at the
      // skating half-life: a knocked-down man's slow slide, a hop over the
      // boards and a skate to the door keep the plain follow.
      pose.lead = followLeadStep(pose.lead, wx, wz, dt, gameStepDt(dt, this.speed, this.playing), maxSpeed)
      const ls = pose.mode === 'play' && hl <= PLAYER_FOLLOW_HL ? springLeadS(hl, dt) : 0
      // (where he WILL be, off the line itself; his eased speed of the last tenth of a second only where the line has no answer)
      const on = ls > 0 && pose.playerId ? this.aheadMen.get(pose.playerId as string) : undefined
      pose.worldX = springStep(pose.worldX, wx + (on ? on.x : pose.lead.vx * ls), dt, hl)
      pose.worldZ = springStep(pose.worldZ, wz + (on ? on.z : pose.lead.vz * ls), dt, hl)
      // Nothing skates faster than a skater: a jump in the stream becomes a skate.
      // (W3 S8, VT2: a skater's speed in GAME time - at a fast-forwarded stoppage
      // the sim's men cover the ice faster per wall second, and so do their rigs)
      const c = capStep(px, pz, pose.worldX.pos, pose.worldZ.pos, gameStepDt(dt, this.speed, this.playing), maxSpeed)
      if (c.capped) {
        pose.worldX = { pos: c.x, vel: (c.x - px) / dt }
        pose.worldZ = { pos: c.z, vel: (c.z - pz) / dt }
      }
    } else {
      // dt === 0 is a seek/scrub/replay jump — snap directly to the sampled
      // position, at the speed he has there, so the player doesn't fly in from his old spot
      // nor start from a stand. Sync prev* so no fake velocity spike is computed.
      const v = this.putDown(pose, wx, wz)
      pose.prevWx = wx
      pose.prevWz = wz
      pose.lead = { x: wx, z: wz, vx: v.x, vz: v.z }
    }

    // Velocity-based speed — in GAME ft/s: at 2×/4× playback the positions move
    // 2×/4× per wall second, and reading that as skating speed cycled the legs
    // 4×–16× too fast (a faster cadence for the doubled "speed", on top of the
    // doubled animation clock). `pb` is the playback rate (simDt / dt).
    const pb = dt > 0 && simDt > 0 ? simDt / dt : 1
    const vx = pose.worldX.pos - pose.prevWx
    const vz = pose.worldZ.pos - pose.prevWz
    const distSq = vx * vx + vz * vz
    const speedFt = dt > 0 ? Math.sqrt(distSq) / dt / pb : 0
    pose.speed = Math.min(1, (dt > 0 ? speedFt : Math.hypot(pose.vx, pose.vz)) / 22)
    const wasVx = pose.vx
    const wasVz = pose.vz
    if (dt > 0) {
      pose.vx = emaStep(pose.vx, vx / dt / pb, dt, 0.12)
      pose.vz = emaStep(pose.vz, vz / dt / pb, dt, 0.12)
    }
    pose.prevWx = pose.worldX.pos
    pose.prevWz = pose.worldZ.pos

    // Orientation — clamped turn rate to prevent body whips. Skaters face
    // where they skate, except when gliding slowly or backing up against the
    // play, where (like real players) they square up to the puck.
    const prevAngle = pose.angle
    if (dt > 0) {
      // Face along a SMOOTHED direction of travel: the sim steers continuously,
      // and the raw per-frame velocity made bodies twitch side to side.
      pose.velSmX = emaStep(pose.velSmX, vx / dt, dt, FACING_VEL_TAU)
      pose.velSmZ = emaStep(pose.velSmZ, vz / dt, dt, FACING_VEL_TAU)
      const smSpeed = Math.hypot(pose.velSmX, pose.velSmZ)
      // (on his way to the box or the bench he skates off the way he faces: backing up in front of the puck is for play)
      let target = simAngle ?? facingTarget(Math.atan2(pose.velSmX, pose.velSmZ), smSpeed, Math.atan2(puckWx - pose.worldX.pos, puckWz - pose.worldZ.pos), pose.mode === 'departing' || (pose.playerId !== null && pose.playerId === this.lastCarrier))
      if (target !== null) target += this.carrierOpen(pose, target)
      if (target !== null && this.turningIn) target += this.turnIn(pose, target, puckWx, puckWz, simDt)
      // A man about to shoot turns toward the net BEFORE the release: no more than SHOT_FACE_MAX off the line
      // to it (a shooter stands side-on, never with his back to the net). Measured 2026-12-05: 15 of 40 shots
      // left a body turned more than 100 deg away (the owner: shot by a player not facing the net). He starts
      // SHOT_FACE_LEAD_S early, so it is a pivot into the shot and not a snap at it.
      let shotTurn = false
      // the way round the sim turns him into the shot, when that is the long way round to the drawn set (+1 / -1; 0 = the short way)
      let wayRound = 0
      if (target !== null && pose.playerId !== null) {
        const pid = pose.playerId as string
        for (const rl of this.releases) {
          if (rl.t < this.clockPos - 0.15) continue
          if (rl.t > this.clockPos + SHOT_FACE_LEAD_S) break
          if (rl.by !== pid) continue
          const toNet = Math.atan2(Math.sign(rl.x || 1) * NET_X - pose.worldX.pos, -pose.worldZ.pos)
          // (a backhand keeps the side the sim has to the net: squared up, the puck on his backhand was drawn on his forehand and behind him)
          const back = rl.back && this.backMove !== 'old'
          const sweep = !back && SHOT_SWEEP.on && rl.st !== undefined ? SHOT_SWEEP.deg[rl.st] : undefined
          if (sweep !== undefined && rl.tx !== undefined && rl.tz !== undefined) {
            // the body set so the clip's sweep runs down the shot line (to his target, not just the net's middle)
            const line = Math.atan2(rl.tx - rl.x, rl.tz - rl.z)
            target = line - ((sweep * Math.PI) / 180) * (pose.rig.rightHanded ? -1 : 1)
            shotTurn = true
          } else {
            const offNet = wrapAngle(target - toNet)
            const most = back ? BACK_FACE_MAX : SHOT_FACE_MAX
            if (Math.abs(offNet) > most) { target = toNet + Math.sign(offNet) * most; shotTurn = true }
          }
          // (seed 7, play clock 1497.5: the sim turned him through the front of the net, the short arc to his set went round the
          // back, and he was drawn shooting over his shoulder)
          if (shotTurn && simAngle !== null && rl.yaw !== undefined) {
            const his = wrapAngle(rl.yaw - simAngle)
            const short = wrapAngle(target - pose.angle)
            // (only when the set is nearly behind him, the sim makes a real turn of it and there is time to get round; decided once a shot, so he never turns back halfway)
            if (pose.shotWay?.t !== rl.t && Math.abs(short) > 2.3 && Math.abs(his) > 1 && Math.sign(his) !== Math.sign(short) && 2 * Math.PI - Math.abs(short) < SHOT_TURN_RATE_RAD_PER_SEC * (rl.t - this.clockPos) + SHOT_FACE_MAX) pose.shotWay = { t: rl.t, way: Math.sign(his) }
            // (past the back he is on the short arc again)
            if (pose.shotWay?.t === rl.t && Math.abs(short) > 1.75) wayRound = pose.shotWay.way
          }
          break
        }
      }
      if (PASS_FACE.on && target !== null && !shotTurn && pose.playerId !== null) {
        const to = passFacing(this.passes.get(pose.playerId as string) ?? [], this.clockPos, pose.angle, target)
        if (to !== null) { target = to; shotTurn = true }
      }
      // a hit reaction / check faces the other man (choreo.ts) — through the same spring, never a snap
      if (this.gather && this.goalSeq && pose.playerId && this.goalSeq.t > 0.35 && this.goalSeq.t < (this.gather.glide ? 5.19 : 3.55)) {
        const slot = this.gather.offsets.get(pose.playerId)
        if (slot?.face !== undefined && (pose.playerId === this.gather.scorer || smSpeed < 7 || (this.gather.glide && this.goalSeq.t > 2.85))) target = slot.face
      }
      // a battle on the boards (boardBattle.ts): the pinned man turned in to the wall, the other square on his back
      const wt = pose.netTie
      if (wt && 'wall' in wt.tie && target !== null) {
        const him = this.tiedTo(pose)
        const was = pose.wallSide?.tie === wt.tie ? pose.wallSide.side : 0
        pose.wallSide = { tie: wt.tie, side: wallSide({ x: pose.worldX.pos, z: pose.worldZ.pos }, { x: puckWx, z: puckWz }, was, this.pinned(pose, wt) && him ? { x: him.worldX.pos, z: him.worldZ.pos } : null) }
        if (him) target += wrapAngle(wallFacing(wt.role, { x: pose.worldX.pos, z: pose.worldZ.pos }, { x: him.worldX.pos, z: him.worldZ.pos }, pose.wallSide.side, this.wallKind(wt.tie)) - target) * wt.w
      }
      const fo = pose.faceOverride
      if (fo && this.choreo && this.choreo.clock < fo.until) target = fo.angle
      else pose.faceOverride = null
      if (target !== null) {
        // spring toward the nearest equivalent of the target angle, then clamp the rate
        let turn = wrapAngle(target - pose.angle)
        if (wayRound !== 0 && Math.sign(turn) !== wayRound) turn += wayRound * 2 * Math.PI
        const goal = pose.angle + turn
        const sp = springStep({ pos: pose.angle, vel: pose.angVel }, goal, dt, FACING_HL)
        // through a shot, pass or deke his feet keep the line he was on: the swing turns his shoulders, and a
        // body spun to the net at 200 deg/s as he shot is what read as snapping round (the owner, 2026-12-05)
        const swinging = pose.layer !== null && pose.layer !== undefined && pose.layer.playing.some((n) => SWING_CLIP.test(n))
        pose.angle = clampTurnRate(pose.angle, sp.pos, dt, shotTurn ? SHOT_TURN_RATE_RAD_PER_SEC : swinging ? SWING_TURN_RATE_RAD_PER_SEC : MAX_TURN_RATE_RAD_PER_SEC)
        // clampTurnRate wraps at +/- pi. Feed the spring the short arc too,
        // or crossing that seam reverses his turn and kicks the bank.
        pose.angVel = wrapAngle(pose.angle - prevAngle) / dt
      }
    } else {
      // seek/load: as the sim has him, or squared up to the puck
      pose.angle = simAngle ?? Math.atan2(puckWx - wx, puckWz - wz)
      pose.angVel = 0
      pose.velSmX = pose.worldX.vel
      pose.velSmZ = pose.worldZ.vel
    }
    const turnRate = dt > 0 ? wrapAngle(pose.angle - prevAngle) / dt / pb : 0

    if (dt === 0) {
      pose.speedSm = pose.speed
      pose.turnSm = 0
      pose.pathSm = 0
    } else if (simDt > 0) {
      pose.pathSm = emaStep(pose.pathSm, pathTurn(wasVx, wasVz, pose.vx, pose.vz, simDt), simDt, TURN_TAU)
      pose.speedSm = emaStep(pose.speedSm, pose.speed, simDt, SPEED_TAU)
      pose.turnSm = emaStep(pose.turnSm, turnRate, simDt, TURN_TAU)
    }
    pose.animTime += simDt
    let drive = 0
    const loose = this.skaterHabits && !pose.rig.goalie && !pose.official && !this.captureEnabled
    if ((this.effortLegs || loose) && !pose.rig.goalie) {
      let ef = this.efforts.get(pose)
      if (!ef) this.efforts.set(pose, (ef = newSkateEffort()))
      if (dt === 0) { ef.fresh = true; ef.drive = ef.driveVel = ef.ax = ef.az = ef.debt = 0; ef.paying = false }
      else drive = stepSkateEffort(ef, pose.vx, pose.vz, simDt, loose ? this.habitOf(pose).s.own.foot : undefined)
    }
    // Open ice normally means a relaxed glide. Here the carrier is attacking alone.
    const rush = this.attempt
    if (rush && pose.playerId === rush.end.shooter) {
      const left = rush.end.releasePlayT - this.clockPos
      const cheer = this.clockPos - rush.impact - .42
      if (rush.end.made && cheer >= 0 && cheer < simDt) pose.layer?.play('celly_raise')
      drive = Math.max(drive, smooth01(Math.min(1, Math.max(0, left / .32))) * .93)
    }
    if (drive > 0) pose.stridePhase = (pose.stridePhase + 2 * Math.PI * effortRateHz(strideRateHz(pose.speedSm), drive) * simDt) % (2 * Math.PI)
    else pose.stridePhase = advanceStridePhase(pose.stridePhase, pose.speedSm, simDt)

    const bank = PATH_BANK.on ? bankTurn(pose.turnSm, pose.pathSm, pose.angle - Math.atan2(pose.vx, pose.vz)) : pose.turnSm
    const body = skaterPose(pose.stridePhase, pose.speedSm, bank)
    // Physics bank (pose.ts ROLL) except for two men braced in a net-front tie-up (not carving a turn: it put a
    // forearm through the other man, netfront-probe 2.6% -> 3.5%) and the puck carrier (his blade stays on the
    // puck, so a deeper bank swung his low forearm through his chest: clip-through, carry 18% -> 29% of frames):
    // they keep the old small lean
    // (eased from one lean to the other: switched, a man in a 40 degree turn stood up 1 ft in ONE frame as the puck
    // came onto his blade or a tie-up took him - the owner, 2026-12-14: "glitching of body with players near the net")
    const upright = pose.netTie || pose.rig.gripState === 'carry' ? 1 : 0
    const uw = pose.uprightW ?? upright
    pose.uprightW = dt === 0 || !this.easeSwitches ? upright : uw + (upright - uw) * (1 - Math.exp(-simDt / UPRIGHT_TAU_S))
    if (pose.uprightW > 0.001) {
      const small = Math.max(-0.4, Math.min(0.4, bank * 0.16 * (0.3 + Math.min(1, Math.max(0, pose.speedSm)))))
      body.bodyRoll += (small - body.bodyRoll) * pose.uprightW
    }
    // celebrating: a knee on the ice keeps him level; upright he leans into his curve, not so far as at speed
    // (and the men coming to him are gliding in, not racing a corner: they lay down on the ice as they turned)
    if (this.gather && pose.playerId && this.gather.offsets.has(pose.playerId)) body.bodyRoll = 0.36 * Math.tanh(body.bodyRoll / 0.36)
    if (this.gather?.glide && this.goalSeq && this.gather.scorer === pose.playerId) {
      const t = this.goalSeq.t
      body.bodyRoll *= 1 - (this.gather.slide ? 0.9 : 0.4) * rise((t - 0.85) / 0.6) * (1 - rise((t - 4) / 0.7))
    }
    // the torso thrown by a change of speed (bodyDynamics.ts): weight on the keyed cycle
    if (this.bodyDynamics) {
      let dyn = this.bodyDyn.get(pose)
      if (!dyn) this.bodyDyn.set(pose, (dyn = newBodyDyn()))
      if (dt === 0) dyn.fresh = true
      else stepBodyDyn(dyn, pose.vx, pose.vz, pose.angle, simDt)
      const free = 1 - (pose.layer?.bodyBusy() ?? 0)
      body.lean += dyn.pitch * free
      body.torsoRoll += dyn.roll * free
    }
    // Hit reaction: a decaying stagger in the torso (no positional shake)
    if (pose.staggerTimer > 0) {
      const k = pose.staggerTimer / 0.5
      body.torsoRoll += Math.sin(pose.animTime * 18) * 0.28 * k
      body.lean += 0.25 * k
      pose.staggerTimer = Math.max(0, pose.staggerTimer - simDt)
    }
    // FACE_AIM: the passer's chest to his target through the release, the receiver's to the puck coming to him
    if (FACE_AIM.on && pose.playerId) {
      const ws = this.passAims.get(pose.playerId as string)
      if (ws) {
        const now = this.clockPos
        // (the windows are in stream order: the last one that has started)
        let aim: { t0: number; t1: number; x: number; z: number } | null = null
        for (let i = ws.length - 1; i >= 0; i--) {
          const w0 = ws[i]!
          if (w0.t0 <= now) {
            if (now <= w0.t1) aim = w0
            break
          }
        }
        if (aim) {
          const want = wrapAngle(Math.atan2(aim.x - pose.worldX.pos, aim.z - pose.worldZ.pos) - pose.angle)
          // (eased in and out over the window's ends; nothing past the torso's reach - a target behind him is the sim's turn)
          const ramp = Math.min(1, (now - aim.t0) / FACE_AIM.easeS, (aim.t1 - now) / FACE_AIM.easeS)
          body.torsoYaw += Math.max(-FACE_AIM.maxRad, Math.min(FACE_AIM.maxRad, want)) * Math.max(0, ramp)
        }
      }
    }
    let stick: { mode: 'carry' | 'shoot' | 'raise'; t?: number } = { mode: 'carry' }
    if (pose.armsTimer > 0) {
      stick = { mode: 'raise' }
      body.lean = Math.max(0.05, body.lean - 0.3)
      pose.armsTimer = Math.max(0, pose.armsTimer - simDt)
    } else if (pose.shotTimer >= 0) {
      stick = { mode: 'shoot', t: pose.shotTimer / SHOT_SWING_S }
      body.torsoYaw += Math.sin((pose.shotTimer / SHOT_SWING_S) * Math.PI) * 0.35
      pose.shotTimer += simDt
      if (pose.shotTimer > SHOT_SWING_S) pose.shotTimer = -1
    }
    if (pose.layer) {
      pose.layer.update(simDt)
      // (velocities are already game ft/s: game-time dt, no playback correction)
      // (not an official: the players' push-off and hockey-stop clips threw a linesman into a racing crouch every time he moved)
      // (not in a net-front tie-up: the engine's tie walks the pair a few ft/s and back, and every time it let go a
      // push-off or a stop fired - a lunge in 18% of tie-up frames on seed 5, the owner's "glitching in front of the
      // net"; nor for half a second after one)
      if (pose.netTie) pose.stopCooldown = Math.max(pose.stopCooldown, 0.5)
      else if (!pose.official && !this.coreOn(pose)) this.choreo?.locomotionEvents(pose, simDt, 1)
    }
    // handedness: a rig handed to a player who shoots the other way eases into the mirror
    const mw = pose.rig.rightHanded ? 1 : 0
    pose.rig.mirrorW = dt === 0 ? mw : pose.rig.mirrorW + (mw - pose.rig.mirrorW) * (1 - Math.exp(-dt / 0.08))
    // a net-front tie-up (netFront.ts): both men braced, the defender leaning into the forward
    const nt: PlayerPose['netTie'] = this.netFront && pose.playerId !== null && !pose.official && pose.mode === 'play' && !this.fightSolver?.owns(pose.rig) ? tieAt(this.netTies, pose.playerId as string, this.clockPos) : null
    if (nt) {
      // (how close the other man is: nobody leans into, or reaches for, a man who is not there yet)
      const o = [...this.homePoses, ...this.awayPoses].find((q) => q.rig.visible && (q.playerId as string | null) === (nt.role === 'd' ? nt.tie.f : nt.tie.d))
      const gap = o ? Math.hypot(o.worldX.pos - pose.worldX.pos, o.worldZ.pos - pose.worldZ.pos) : Infinity
      const u = Math.min(1, Math.max(0, (NET_TIE.closeFt[1] - gap) / (NET_TIE.closeFt[1] - NET_TIE.closeFt[0])))
      nt.close = u * u * (3 - 2 * u)
      // ...and nobody leans INTO a man already on top of him (the forward's top glove ended up in the defender's chest)
      const r = Math.min(1, Math.max(0, (gap - NET_TIE.roomFt[0]) / (NET_TIE.roomFt[1] - NET_TIE.roomFt[0])))
      nt.room = r * r * (3 - 2 * r)
    }
    pose.netTie = nt
    // a shot block (netFront.ts BLOCK): he goes down into the lane as the puck gets there
    const blk = this.netFront && pose.playerId !== null && !pose.official && pose.mode === 'play' ? blockAt(this.blocks, pose.playerId as string, this.clockPos) : null
    const bw = blk?.w ?? 0
    const BP = blk?.dive ? DIVE : BLOCK
    // after a whistle (matchMarks.ts): a man in a scrum leans into his man; one barking at the referee squares up
    const sb = pose.playerId !== null && !pose.official && bw <= 0.001 && !nt ? this.stoppageBrace(pose.playerId as string) : 0
    // the back-checker's stick lift reaches long (a lunge over the carrier's hip)
    const lunge = pose.playerId !== null && !pose.official && bw <= 0.001 && !nt ? this.lungeAt(pose.playerId as string) : 0
    // a hit: the hitter's load and drive, the man hit thrown along the push (hitBody.ts)
    const hb = bw <= 0.001 ? this.hitBendAt(pose) : null
    // hurt: bent over on his way off, or leaning over the man who is (injuryScene.ts)
    const ib = this.injuryBrace(pose)
    const fc = pose.official || bw > 0.001 || sb > 0.001 ? null : this.faceoffCrouch(pose)
    const lb = pose.official ? this.lineBend.get(pose) ?? 0 : 0
    const move = this.dekeMove && this.fake?.by === pose.playerId ? this.dekeProgress(pose) : null
    const hands = rush && pose.playerId === rush.end.shooter ? tryHandle(rush.end.deke, rush.end.releasePlayT - this.clockPos) : null
    let feint = hands?.w ? hands.body : move && move.u < 1 ? dekeBody(move.kind, move.u) : null
    if (rush?.end.finish && hands?.w) {
      const left = rush.end.releasePlayT - this.clockPos
      const { sweep, weight: w } = approachHandle(rush.end, left, rush.end.releasePlayT - rush.start)
      if (w) feint = { ...hands.body, w: hands.w,
        turn: hands.body.turn * (1 - w) + .09 * sweep * w,
        shift: hands.body.shift * (1 - w) + .14 * sweep * w }
    }
    const stk = this.strokeMove && pose.playerId !== null && !pose.official && pose.mode === 'play' && !nt && !(pose.layer && pose.layer.bodyBusy() > 0.02) ? strokeAt(this.strokes.get(pose.playerId as string), this.clockPos) : null
    const sbd = stk ? strokeBody(stk.kind, stk.u) : null
    const go = !sbd && this.strokeMove && !nt && !pose.official && pose.mode === 'play' ? pose.layer?.clipIn('skate_start') : null
    // low into the first strides, and out under whatever he does next (a shot or a bump mid-start must not stand him up at once)
    const startS = this.startLow.get(pose) ?? [0, 0]
    this.startLow.set(pose, startS)
    followSpring(startS, go ? startWeight(go.w, Math.hypot(pose.vx, pose.vz)) : 0, START_BODY.halflifeS, simDt)
    const stw = pose.mode === 'play' && !pose.official ? Math.min(1, Math.max(0, startS[0])) : 0
    pose.rig.bodyLed = Math.max(stw, sbd ? sbd.w : 0)
    pose.rig.liftLed = smooth01((sbd ? sbd.kick * sbd.w : 0) / 0.25)
    pose.rig.preStick = lb > 0.001
      ? (rig) => crouchRig(rig, { lean: LINESMAN.lean, twist: 0, look: 0.55, drop: LINESMAN.drop, widen: LINESMAN.widen }, lb)
      : fc
      ? (rig) => crouchRig(rig, fc.p, fc.w)
      : ib
      ? (rig) => { braceRig(rig, ib.drop, ib.widen, ib.lean, ib.w, undefined, (ib.flat ?? 0) * ib.w); if (ib.head) rig.bones.neck.rotateX(ib.head * ib.w) }
      : hb
      ? (rig) => {
          let b = hb.b
          if (hb.meet) {
            rig.root.updateMatrixWorld(true)
            const me = this.chestOf(rig)
            const him = this.chestOf(hb.meet.rig)
            b = { ...b, shift: b.shift + meetShift((him.x - me.x) * hb.dx + (him.z - me.z) * hb.dz, hb.meet.u) }
          }
          bendRig(rig, hb.dx, hb.dz, b, hb.thrown)
        }
      : feint
      ? (rig) => {
          const side = this.benchV.set(Math.cos(pose.angle), 0, -Math.sin(pose.angle))
          braceRig(rig, feint.drop, feint.open, 0.08, feint.w, { x: side.x * feint.shift, z: side.z * feint.shift })
          this.turnBone(rig.bones.chest, this.benchUp3, feint.turn)
          this.turnBone(rig.bones.neck, this.benchUp3, feint.look - feint.turn * 0.5)
        }
      : sbd
      ? (rig) => {
          const c = Math.cos(pose.angle)
          const s = Math.sin(pose.angle)
          braceRig(rig, sbd.drop, sbd.open, sbd.lean, sbd.w, { x: s * sbd.ahead + c * sbd.side, z: c * sbd.ahead - s * sbd.side }, 0, sbd.kick)
          this.turnBone(rig.bones.chest, this.benchUp3, sbd.turn * sbd.w)
          this.turnBone(rig.bones.neck, this.benchUp3, -sbd.turn * 0.6 * sbd.w)
        }
      : bw > 0.001
      ? (rig) => braceRig(rig, BP.drop, BP.widen, BP.lean, bw)
      : sb > 0.001
      ? (rig) => braceRig(rig, STOP_BRACE.drop, STOP_BRACE.widen, STOP_BRACE.lean, sb)
      : lunge > 0.001
      ? (rig) => braceRig(rig, LUNGE.drop, LUNGE.widen, LUNGE.lean, lunge)
      : nt && 'wall' in nt.tie
      ? (rig) => this.braceOnWall(pose, rig, nt)
      : nt
      ? (rig) => this.braceInFront(pose, rig, nt)
      : null
    if (stw > 0.001) {
      const next = pose.rig.preStick
      pose.rig.preStick = (rig) => {
        braceRig(rig, START_BODY.drop, START_BODY.open, START_BODY.lean, stw, { x: Math.sin(pose.angle) * START_BODY.ahead, z: Math.cos(pose.angle) * START_BODY.ahead })
        next?.(rig)
      }
    }
    const sw = pose.mode === 'play' && !pose.official && !nt && !this.hitPhys?.isActive(pose.rig) ? this.swingFor(pose.playerId as string | null) : null
    const swp = sw ? shotPose(sw.move, sw.at, this.travelOf(pose), sw.from) : null
    // his eyes stay on the puck once it is gone, and his head follows it round (shotMoves.ts keeps them on the net)
    if (swp && sw && sw.u > 0.05 && sw.move !== 'slap') {
      const to = wrapAngle(Math.atan2(puckWx - pose.worldX.pos, puckWz - pose.worldZ.pos) - pose.angle) * (pose.rig.rightHanded ? -1 : 1)
      const yaw = Math.max(-1.15, Math.min(1.15, to)) * (1 - smooth01((Math.abs(to) - 1.9) / 0.8))
      swp.look = [swp.look[0]! + (yaw - swp.look[0]!) * smooth01((sw.u - 0.05) / 0.25), swp.look[1]!]
    }
    const over = this.climbFor(pose)
    const ip = over ? null : this.injuryBody(pose)
    const gu = over ?? (ip ? null : this.getupFor(pose))
    const pap = swp || gu || pose.mode !== 'play' || pose.official || ip || nt || this.hitPhys?.isActive(pose.rig) ? null : this.passFor(pose)
    pose.swingW = Math.max(swp?.w ?? 0, gu?.w ?? 0, ip?.w ?? 0)
    if (pose.swingW) body.bodyRoll *= 1 - pose.swingW
    // (down on the ice he has no edge to lean on: his root stands straight under him until he skates again)
    const flatK = over ? over.w : ip ? ip.w : this.flatOf(pose)
    if (flatK) body.bodyRoll *= 1 - flatK
    const hold = this.gripFor(pose, dt, simDt)
    if (hold && pose.layer?.playing.some((n) => SCORER_CLIP.test(n))) hold.ownTorso = true
    const habit = loose ? this.habitFor(pose, hold, drive, dt, simDt, puckWx, puckWz, pose.rig.preStick !== null) : null
    if (habit) {
      hold.habit = habit
      // (the grip asks for a crouch of its own: his posture has the say)
      hold.bend = (hold.bend ?? 0) + (Math.min(hold.bend ?? 0, habit.lean) - (hold.bend ?? 0)) * habit.w
    }
    // stickhandling is not only hands: his hips go over the puck and his shoulders turn with it, his eyes stay up ice
    const swayS = this.puckSway.get(pose) ?? [0, 0]
    this.puckSway.set(pose, swayS)
    const hp = rush ? null : pose.handle
    followSpring(swayS, this.strokeMove && hp && hp.id === (pose.playerId as string | null) && hp.seen === this.clockPos ? hp.across : 0, 0.05, simDt)
    const sway = swayS[0]
    const lowS = this.puckLow.get(pose) ?? [0, 0]
    this.puckLow.set(pose, lowS)
    followSpring(lowS, this.strokeMove && hp && hp.id === (pose.playerId as string | null) && hp.seen === this.clockPos ? hp.on ?? 0 : 0, 0.12, simDt)
    const low = Math.min(1, Math.max(0, lowS[0]))
    if (Math.abs(sway) + low > 0.01 && pose.mode === 'play') {
      const next = pose.rig.preStick
      const s = pose.rig.rightHanded ? -sway : sway
      pose.rig.preStick = (rig) => {
        braceRig(rig, HANDLE_BODY.drop * low, 0, HANDLE_BODY.lean * low, 1, { x: Math.cos(pose.angle) * HANDLE_BODY.shift * s - Math.sin(pose.angle) * HANDLE_BODY.back * low, z: -Math.sin(pose.angle) * HANDLE_BODY.shift * s - Math.cos(pose.angle) * HANDLE_BODY.back * low })
        this.turnBone(rig.bones.chest, this.benchUp3, HANDLE_BODY.turn * s)
        this.turnBone(rig.bones.neck, this.benchUp3, -HANDLE_BODY.turn * HANDLE_BODY.look * s)
        next?.(rig)
      }
    }
    if (this.captureEnabled) {
      if (this.poseCaptured(pose, dt, simDt)) return
    }
    const core = this.coreFor(pose, dt, simDt, hold, habit, fc !== null || ib !== null || hb !== null || bw > 0.001 || sb > 0.001 || lunge > 0.001 || nt !== null, feint, sbd, sway)
    const speed = Math.hypot(pose.vx, pose.vz)
    // The gathering line coasts through contact. A hockey stop here throws
    // the hips forward and leans the shoulders away from the scorer.
    const joining = this.gather?.glide && this.goalSeq && pose.playerId && this.gather.slots.has(pose.playerId)
    const braking = joining ? 0 : pose.layer?.stopWeight() ?? 0
    // Keep both edges planted through the low-speed part of the slide.
    let load = !this.captureEnabled && (pose.mode === 'play' || (habit !== null && pose.mode === 'departing')) && hold && !hold.seat && !pose.netTie && !pose.rig.goalie
      ? (pose.layer?.skatingHold() ?? 0) * Math.min(1, speed / (8 - 3 * braking))
      : 0
    load *= 1 - pose.swingW
    if (loose) {
      // His carriage holds at a standstill too: the skating load follows on a spring, handed back to the
      // plain one as the carriage fades (so it never jumps when the carriage starts or ends).
      const h = this.habitOf(pose)
      const base = load
      const want = habit && hold && !hold.seat && !pose.netTie ? Math.max(load, (pose.layer?.skatingHold() ?? 0) * habit.w) : load
      if (dt === 0 || !habit) h.load = [base, 0]
      else followStep(h.load, want, 0.09, dt, 60)
      if (habit) load = Math.min(1, Math.max(0, base + (h.load[0] - base) * Math.min(1, habit.w * 3)))
      if (load < 0.002) load = 0
    }
    pose.rig.crossBeat = Math.sin(pose.stridePhase + 0.78) * (1 - core) + this.core.beat(pose.rig) * core
    const push = Math.sin(pose.stridePhase + 0.78) * (1 - core) + this.core.beat(pose.rig, ARM_DRIVE.leadS) * core
    const arms = this.looseArms.get(pose) ?? [push, 0]
    this.looseArms.set(pose, arms)
    if (dt === 0) { arms[0] = push; arms[1] = 0 }
    pose.rig.armBeat = loosely(arms, push, simDt)
    const stop = pose.rig.brakeSpring
    if (!pose.rig.brake) pose.rig.brakeEntrySpeed = speed
    if (!load) stop[0] = stop[1] = 0
    else followSpring(stop, load * braking, STOP_LEAN.hl, dt)
    pose.rig.brake = stop[0] < 0.001 ? 0 : stop[0]
    // (off the puck he glides at any speed he is not working for; flat out he never quite stops striding)
    const glides = Math.max(0, Math.min(1, (18 - speed) / 6))
    pose.rig.coast = load * (glides + (habit ? habit.w * (Math.max(0, Math.min(1, (29 - speed) / 6)) - glides) : 0)) * (1 - drive)
    // the surge on each push, drawn along his travel and never more than HABITS.surgeFt off the sim (not on the puck)
    const surge = habit && core < 0.5 && speed > 3 ? strideSurge(pose.stridePhase, drive) * habit.w * (1 - (hold.puckW ?? 0)) * Math.min(1, (speed - 3) / 5) : 0
    pose.rig.seatEvery = holdEvery(this.parked.has(pose.rig), QUALITY_LADDER[this.quality]!.holds)
    pose.rig.apply(pose.worldX.pos + (surge ? (pose.vx / speed) * surge : 0), pose.worldZ.pos + (surge ? (pose.vz / speed) * surge : 0), pose.angle, body, stick, pose.overlay, hold, load)
    pose.rig.preStick = null
    pose.rig.coreSeat = 0
    pose.rig.coreBrake = core > 0 ? this.core.brake(pose.rig) * core : 0
    if (core > 0) this.core.keep(pose.rig, core)
    this.fightSolver?.pose(pose.rig) // FIGHT-POSE hook: a fighter's root, legs and trunk (before the physics: a fall starts from this pose)
    // (a man gathering himself is pulled onto the first pose of his way up, not onto a clip's)
    if (gu && this.hitPhys?.isActive(pose.rig)) keyDown(pose.rig, gu.p, gu.p.w)
    if (ip && this.hitPhys?.isActive(pose.rig)) {
      keyWhole(pose.rig, ip.p, 1)
      // (where both his gloves are to be: that is where the fall hands him over)
      const m = pose.rig.mirrorW > 0.5 ? -1 : 1, at = (ip.p as unknown as { prop: number[] }).prop, lg = LOW_GLOVE[this.injuryFall!.kind]
      keyArm(pose.rig, m > 0 ? 'R' : 'L', new THREE.Vector3(at[0]! * m, at[1]!, at[2]!), new THREE.Vector3(-1.3 * m, 0.2, -1), 1)
      keyArm(pose.rig, m > 0 ? 'L' : 'R', new THREE.Vector3(lg[0] * m, lg[1], lg[2]), new THREE.Vector3(1.3 * m, 0.2, -1), 1)
    }
    // a hit reaction: the physics bends the animated pose (never the root; hitPhysics.ts)
    this.hitPhys?.afterApply(pose.rig, (pose.playerId as string | null) ?? null, simDt, dt === 0)
    pose.rig.settleTwist()
    this.inertialize(pose, dt)
    const kept = this.hitPhys?.holds(pose.rig)
    if (kept) stickInGlove(pose.rig, kept) // (the blends moved the glove: the shaft goes with it)
    const shaftFt = pose.rig.dims.stickLen - RIDE.knobFt
    if (kept && DOWN_CLEAR.on && !(gu && gu.w > 0)) this.stickRoom.apply(pose.rig, kept, shaftFt, 1, simDt, this.clockPos)
    if (gu && gu.w > 0) {
      keyDown(pose.rig, gu.p, gu.w, gu.ease, simDt)
      if (DOWN_CLEAR.on && pose.rig.stick && !over) this.stickRoom.apply(pose.rig, pose.rig.mirrorW > 0.5 ? 'L' : 'R', shaftFt, gu.w * (1 - gu.p.both), simDt, this.clockPos)
      pose.rig.settleTwist()
    } else if (gu?.ease) noteDown(pose.rig, gu.ease)
    if (ip && ip.w > 0) {
      keyWhole(pose.rig, ip.p, ip.w, pose.playerId !== this.injuryFall?.s.id)
      pose.rig.settleTwist()
    }
    // (a pass he is still taking lies under the shot or pass he makes of it: dropped as that began, his chest jumped in one frame)
    const taking = pose.mode === 'play' && !pose.official && !nt && !kept && !gu && !ip && !this.hitPhys?.isActive(pose.rig) ? this.takeFor(pose) : null
    const fouls = pose.mode === 'play' && !pose.official && !kept && !gu && !ip && !this.hitPhys?.isActive(pose.rig) ? this.foulFor(pose) : null
    if (fouls) {
      keyRig(pose.rig, fouls, fouls.w, { ...fouls.blade, wide: 0 }, 1, true, { now: this.clockPos, dt: simDt, of: 'foul' })
      pose.rig.settleTwist()
      this.idles.delete(pose)
    } else if (taking) {
      const next = this.takeSoon.get(pose)
      keyRig(pose.rig, atOwnLean(pose.rig, taking, CORE.passLean), taking.w, { ...taking.blade, wide: 0 }, 1, true, { now: this.clockPos, dt: simDt, of: 'take', next: next && { ...next, p: atOwnLean(pose.rig, next.p, CORE.passLean) } })
      pose.rig.settleTwist()
      this.idles.delete(pose)
    }
    if (fouls) { /* (his arms are at it) */ } else if (swp && sw) {
      let hit = this.swingHit.get(pose)
      const C = contactOf(sw.move)
      if (/^tip/.test(sw.move) && (sw.at < 0 || hit?.t !== sw.t)) {
        // (a tip has no release of his own to be led to: the blade goes to the lane, as far as his arms have room)
        const b = Math.min(0, sw.at), root = pose.rig.root.position, q = this.tipMeet(sw.t, root.x - pose.vx * b, root.z - pose.vz * b, pose.angle, pose.rig.rightHanded, C) ?? C
        const e = Math.hypot(q.x - C.x, q.z - C.z), k = Math.min(1, C.room / (e || 1))
        hit = { t: sw.t, x: C.x + (q.x - C.x) * k, z: C.z + (q.z - C.z) * k, dx: 0, dz: 0 }
        this.swingHit.set(pose, hit)
      }
      const at = hit && Math.abs(hit.t - sw.t) < 0.01 ? hit : C
      // (the load is drawn where it belongs off his body, whatever little of the release spot his arms have to make up)
      const own = C.lifted ? 0 : Math.min(1, Math.max(0, -sw.at / 0.2)) ** 2
      const spot = { x: at.x + (C.x - at.x) * own + swp.at[0], z: at.z + (C.z - at.z) * own + swp.at[1] }
      if (sw.at < 0 && /^back/.test(sw.move)) {
        // (a backhand's load: the blade goes across with the engine's puck, and onto the spot of the release over the last of it. Left to
        // his carrying hands it swung a foot and a half past the puck and back)
        const q = this.puckOff(pose), k = Math.max(0, 1 + sw.at / 0.15) ** 2
        if (q) { spot.x = q.x + (spot.x - q.x) * k; spot.z = q.z + (spot.z - q.z) * k }
      }
      keyRig(pose.rig, swp, swp.w, spot, swp.ice, !C.lifted, undefined, armsOf(sw.move, sw.at))
      // (load and finish both: neither forearm through his chest)
      if (this.shotRoom || (this.shotRoom === null && /^back/.test(sw.move))) clearHold(pose.rig, this.clockPos, simDt, 2)
      pose.rig.settleTwist()
    } else if (pap && !kept) {
      const next = this.passSoon.get(pose)
      keyRig(pose.rig, atOwnLean(pose.rig, pap, CORE.passLean), pap.w, { ...pap.blade, wide: 0.3 }, 1, true, { now: this.clockPos, dt: simDt, of: 'pass', next: next && { ...next, p: atOwnLean(pose.rig, next.p, CORE.passLean) } })
      pose.rig.settleTwist()
    } else if (!taking && pose.mode === 'play' && !pose.official && !nt && !kept && !gu && !ip && !this.hitPhys?.isActive(pose.rig)) {
      const sh = this.shieldFor(pose)
      if (sh) {
        keyRig(pose.rig, sh, sh.w, { ...sh.blade, wide: 0 }, 1, true, { now: this.clockPos, dt: simDt, of: 'take' })
        pose.rig.settleTwist()
        this.idles.delete(pose)
      } else this.idleLife(pose)
      // (a centre down over the dot: the shaft past his thigh, not through it)
      if (this.holdRoom && (this.holdRoom === 'all' || this.faceoffPart(pose)?.role === 'centre') && clearHold(pose.rig, this.clockPos, simDt, 1, this.holdRoom === 'all' ? undefined : this.drawRoom, true)) pose.rig.settleTwist()
    }
    if (feint && feint.release > 0 && this.lastCarrier === pose.playerId) {
      const h = pose.rig.rightHanded ? 'R' : 'L'
      const a = pose.angle + (h === 'L' ? 1 : -1)
      const palm = this.nfV.setFromMatrixPosition(pose.rig.bones[`upperarm_${h}`].matrixWorld)
      palm.x += 1.3 * Math.sin(a)
      palm.z += 1.3 * Math.cos(a)
      palm.y -= 1.25
      reachClear(pose.rig, h, palm.clone(), feint.release, null)
    }

    // the last word on his arms and stick: no throw an arm could not make, nothing inside his own chest
    if (this.coreOn(pose)) {
      const id = pose.playerId as string | null
      if (!id || dt === 0 || !pose.rig.visible) { this.lastWord.drop(pose.rig); this.bodyWord.drop(pose.rig); this.lastWordFor.delete(pose) }
      else this.lastWordFor.set(pose, { id, dt: simDt, watch: !!this.hitPhys?.isActive(pose.rig) || !!this.fightSolver?.owns(pose.rig) || !!(gu && gu.w > 0 && pose.climb?.way !== 'off'), pass: pap && !kept ? this.passWordFor(pose) : null, fast: Math.max(pose.swingW ?? 0, pose.layer?.playing.some((n) => SWING_CLIP.test(n)) ? 0.15 : 0) })
    }
    pose.labelY = body.hipHeight + 3.4
    if (pose.mode === 'play' || pose.mode === 'arriving') pose.labelOn = true
  }

  private readonly lastWord = new LastWord()
  private readonly bodyWord = new BodyWord()
  private readonly tieStance = new TieStance()
  private readonly lastWordFor = new Map<PlayerPose, { id: string; dt: number; fast: number; watch: boolean; pass: PassWord | null; kept?: Kept }>()
  private coreOn(pose: PlayerPose): boolean { return this.skatingCore && !pose.rig.goalie && !pose.official && !this.captureEnabled }
  private coreShare(pose: PlayerPose): number { return this.coreOn(pose) ? this.coreNow.get(pose) ?? 0 : 0 }

  /** The skating core's frame for one man: what has his body, what the action asks of it. Returns the core's share (0..1). */
  private coreFor(pose: PlayerPose, dt: number, simDt: number, hold: GripInput | null, habit: HabitPose | null, held: boolean, feint: ReturnType<typeof dekeBody> | null, stroke: ReturnType<typeof strokeBody> | null, sway: number): number {
    if (!this.coreOn(pose)) return 0
    const rig = pose.rig
    const id = pose.playerId as string | null
    const free = id !== null && !held && !hold?.seat && !pose.netTie && (pose.mode === 'play' || pose.mode === 'departing' || pose.mode === 'arriving') &&
      !this.hitPhys?.isActive(rig) && !this.fightSolver?.owns(rig)
    const was = this.coreOwn.get(pose) ?? 0
    const eased = dt === 0 ? (free ? 1 : 0) : Math.min(1, Math.max(0, was + (free ? simDt / 0.24 : -simDt / 0.14)))
    this.coreOwn.set(pose, eased)
    if (eased <= 0) { this.core.drop(rig); this.coreNow.set(pose, 0); return 0 }
    const ask = noAsk()
    let clip = 0, trunk = 0, bend = 0, set = false
    for (const a of pose.layer?.acting() ?? []) {
      const plug = a.w > 0 ? plugFor(a.name) : null
      if (!plug) continue
      if (plug.legs === 'clip') { clip = Math.max(clip, a.w); continue }
      trunk = Math.max(trunk, a.w * (plug.trunk ?? 1))
      bend = Math.max(bend, plug.bend ?? 0)
      if (plug.legs === 'set') set = true
      if (plug.ask) addAsk(ask, plug.ask(a.t, a.contact, a.args), a.w)
    }
    if (feint) addAsk(ask, { drop: feint.drop, width: feint.open, lean: 0.08, side: feint.shift, turn: feint.turn }, feint.w)
    if (stroke) addAsk(ask, { drop: stroke.drop, width: stroke.open, lean: stroke.lean, ahead: stroke.ahead, side: stroke.side, turn: stroke.turn, kick: stroke.kick }, stroke.w)
    // (at the carrier's puck he turns his chest to it and gets down over his stick: pressStick.ts)
    const at = this.presses.get(pose)
    if (at && habit?.reach) addAsk(ask, pressBody(habit.reach, at.near[0]), Math.min(1, Math.max(0, at.body[0])) * habit.w)
    if (at && at.lunge[0] > 0.001) addAsk(ask, POKE_IN.body, Math.min(1, at.lunge[0]))
    const cover = this.covering ? this.coverFor(pose, simDt, dt === 0, free && !stroke && !feint) : null
    if (cover) addAsk(ask, coverBody(cover.side[0]), cover.w[0])
    if (Math.abs(sway) > 0.01) { const s = rig.rightHanded ? -sway : sway; addAsk(ask, { side: HANDLE_BODY.shift, turn: HANDLE_BODY.turn }, s) }
    const own = eased * eased * (3 - 2 * eased) * (1 - clip) * (1 - (pose.swingW ?? 0))
    if (own <= 0) { this.core.drop(rig); this.coreNow.set(pose, 0); return 0 }
    const h = this.habitOf(pose)
    if (hold) hold.ownTorso = own > 0.5
    // Leave room under the shoulders for the hands to cross.
    if (hold?.deke?.handle) ask.lean -= .33 * hold.deke.handle.weight
    rig.coreSeat = own
    rig.preStick = (r) => {
      const take = this.attempt
      const approach = take?.end.finish && id === take.end.shooter
        ? approachPush(take.end.releasePlayT - this.clockPos, take.end.releasePlayT - take.start, take.end.finish === 'shotInStride')
        : 0
      this.core.pose(r, { approach, id: id!, build: this.labels[id!]?.build ?? null, dt: simDt, cut: dt === 0, vx: pose.vx, vz: pose.vz, posture: h.s.posture[0], gear: h.s.gear, chase: habit ? this.presses.get(pose)?.chase ?? 0 : 0, rush: this.rushes.get(pose)?.w[0] ?? 0, look: h.s.look[0], set, ask, trunk, bend, own, feet: this.tieStance.standing(rig), arms: Math.min(ARM_DRIVE.turnMost, Math.max(0.45 - 0.25 * (hold?.puckW ?? 0), habit ? habit.oneHand * habit.w : 0) + ARM_DRIVE.turn * (habit?.swing ?? 0) * (habit?.w ?? 0)) })
      r.coreHip.copy(this.core.hipAt)
      r.coreTurn = this.core.chestAt
      r.coreLean = this.core.leanAt
    }
    this.coreNow.set(pose, own)
    return own
  }

  private coverFor(pose: PlayerPose, simDt: number, cut: boolean, free: boolean): CoverState | null {
    const has = pose.playerId !== null && pose.playerId === this.lastCarrier
    let s = this.covers.get(pose)
    if (!s && !has) return null
    if (!s) this.covers.set(pose, (s = newCover()))
    let foeFt = Infinity, foe = 0
    if (has) for (const o of pose.team === 'home' ? this.awayPoses : this.homePoses) {
      if (!o.rig.visible || o.mode !== 'play' || o.rig.goalie || o.official) continue
      const dx = o.worldX.pos - pose.worldX.pos, dz = o.worldZ.pos - pose.worldZ.pos, d = Math.hypot(dx, dz)
      if (d < foeFt) { foeFt = d; foe = wrapAngle(Math.atan2(dx, dz) - pose.angle) * (pose.rig.rightHanded ? -1 : 1) }
    }
    const acting = !!pose.layer?.playing.some((n) => SWING_CLIP.test(n))
    stepCover(s, { can: has && free && !acting && this.deadAt(this.clockPos) === null, foeFt, foe }, cut ? 0 : simDt)
    if (!s.on && s.w[0] < 0.001) { this.covers.delete(pose); return null }
    return s
  }

  private habitOf(pose: PlayerPose): { id: string; s: HabitState; w: Spring; load: Spring; lead: Spring; coasting: boolean; leadTo: number } {
    const id = String(pose.playerId ?? '')
    let h = this.habits.get(pose)
    if (!h || h.id !== id) this.habits.set(pose, (h = { id, s: newHabits(id), w: [0, 0], load: h?.load ?? [0, 0], lead: [0, 0], coasting: false, leadTo: 1 }))
    return h
  }

  /** His carriage this frame (skaterHabits.ts), from what the sim says he is doing and is about to do. */
  private habitFor(pose: PlayerPose, hold: GripInput, drive: number, dt: number, simDt: number, puckWx: number, puckWz: number, braced: boolean): HabitPose | null {
    const h = this.habitOf(pose)
    const id = pose.playerId as string | null
    const x = pose.worldX.pos
    const z = pose.worldZ.pos
    const now = this.clockPos
    if (this.soon.t !== now) {
      const a = this.timeline?.sampleAt(now + HABITS.aheadS)
      this.soon.t = now
      this.soon.carrier = (a?.carrier as string | null | undefined) ?? null
      this.soon.x = a ? normXtoWorld(a.puck.x) : puckWx
      this.soon.z = a ? normYtoWorld(a.puck.y) : puckWz
    }
    const dead = this.deadAt(now) !== null
    // his own carriage only while nothing else has his body: a tie-up, a faceoff, a brace, a celebration
    const celly = this.gather !== null && id !== null && this.gather.offsets.has(id)
    const busy = !!pose.layer?.playing.some((n) => !HABIT_CLIP.test(n))
    const free = id !== null && !busy && (pose.mode === 'play' || pose.mode === 'departing') && !braced && !pose.netTie && !hold.seat && !celly && !(hold.w.faceoff > 0.01) && pose.rig.bones.stick.scale.x > 0.5
    if (dt === 0) h.w = [free ? 1 : 0, 0]
    else followStep(h.w, free ? 1 : 0, free ? 0.14 : 0.085, simDt, 34)
    if (h.w[0] < 0.002 && !free) { h.w = [0, 0]; h.s.fresh = true }
    this.stepRushOf(pose, free, simDt, dt === 0)

    let foe = Infinity
    for (const o of pose.team === 'home' ? this.awayPoses : this.homePoses) {
      if (o.rig.visible && o.mode === 'play' && !o.official) foe = Math.min(foe, Math.hypot(o.worldX.pos - x, o.worldZ.pos - z))
    }
    const job = id !== null ? this.jobById.get(id) ?? '' : ''
    const kind = job.split(':')[0]
    let mark: HabitInput['mark'] = null
    const yawTo = (tx: number, tz: number): number => wrapAngle(Math.atan2(tx - x, tz - z) - pose.angle)
    if (kind === 'mark') {
      const m = this.allPoses().find((p) => (p.playerId as string | null) === job.slice(5) && p.rig.visible)
      if (m) mark = { yaw: yawTo(m.worldX.pos, m.worldZ.pos), x: m.worldX.pos, z: m.worldZ.pos }
    }
    const entering = h.s.fresh && dt !== 0
    const speedFt = Math.hypot(pose.vx, pose.vz)
    const act = !!pose.layer?.playing.some((n) => SWING_CLIP.test(n) || n === 'stickhandle' || n.startsWith('deke_') || n === 'poke')
    const mine = id !== null && (id === (this.lastCarrier as string | null) || id === this.windupNow || id === this.pickup?.id || (!dead && id === this.soon.carrier))
    // part of the play in the puck's own end; open when his side has it, nobody is on him and a pass would reach him
    const holder = this.lastCarrier === null ? null : this.allPoses().find((p) => p.playerId === this.lastCarrier)
    if (holder) this.puckSide = holder.team
    const sameEnd = Math.abs(puckWx) > 25 && Math.abs(x) > 23 && puckWx * x > 0
    const open = !dead && !pose.official && this.puckSide === pose.team && foe > HABITS.openFoeFt && (sameEnd || Math.hypot(puckWx - x, puckWz - z) < HABITS.openPassFt)
    if (free) this.senses.set(pose, { t: now, s: { open, dead, busy: mine || act || (hold.puckW ?? 0) > 0.05 || hold.incoming != null || (!dead && Math.hypot(puckWx - x, puckWz - z) < 11), speedFt, foeFt: foe } })
    // backing up in front of the man with the puck, near enough to poke at it
    const facing = holder ? Math.abs(yawTo(holder.worldX.pos, holder.worldZ.pos)) : 9
    const guardFt = holder && holder.team !== pose.team ? Math.hypot(holder.worldX.pos - x, holder.worldZ.pos - z) : 99
    const guarding = !dead && kindOfGuard(guardFt, facing, speedFt, pose.vx * Math.sin(pose.angle) + pose.vz * Math.cos(pose.angle), h.s.hand.on)
    const s = stepHabits(h.s, {
      drive, speedFt, dead, foeFt: foe, mark,
      inPlay: sameEnd, open,
      puckFt: Math.hypot(puckWx - x, puckWz - z),
      puckAheadFt: Math.hypot(this.soon.x - x - pose.vx * HABITS.aheadS, this.soon.z - z - pose.vz * HABITS.aheadS),
      involved: mine || act || (hold.puckW ?? 0) > 0.05 || hold.incoming != null,
      job: kind === 'mark' || kind === 'lane' || kind === 'twoOnOne' ? 'cover' : kind === 'chase' || kind === 'puck' ? 'chase' : 'free',
      guard: this.coreShare(pose) > 0.5 && guarding && !this.pressing,
      backward: speedFt > 2 ? Math.max(0, -Math.cos(wrapAngle(Math.atan2(pose.vx, pose.vz) - pose.angle))) : 0,
      // the carrier reads the ice a little past the puck; everyone else watches the puck
      watch: id !== null && id === (this.lastCarrier as string | null) ? 0 : yawTo(puckWx, puckWz),
    }, dt === 0 ? 0 : simDt)
    const run = this.attempt
    if (run && id === run.end.shooter) {
      const low = .16 + .13 * s.own.stance + .055 * Math.cos(2 * pose.stridePhase)
      s.posture[0] = Math.min(s.posture[0], low + .21 * (1 - drive))
      s.gear = -1
      if (run.end.finish) {
        // Load the legs a quarter second before the hands on a straight shot.
        const carry = approachCarry(run.end.releasePlayT - this.clockPos - (run.end.deke ? 0 : .25), !!run.end.deke)
        s.posture[0] += (.57 - s.posture[0]) * carry
        s.gear += 1.45 * carry + .25 * (hold.deke?.handle?.weight ?? 0)
      }
      s.oneHand = [0, 0]
      s.raise = [0, 0]
    }
    // (coming out of something else he has both hands on and the blade down, and lets go from there)
    if (entering) { s.raise = [0, 0]; s.oneHand = [0, 0] }
    // the skate that led when he stopped pushing leads the glide
    const coasting = drive < 0.35
    if (coasting && !h.coasting) h.leadTo = Math.sin(pose.stridePhase) > 0 ? 1 : -1
    h.coasting = coasting
    if (dt === 0) h.lead = [h.leadTo, 0]
    else followStep(h.lead, h.leadTo, 0.14, simDt)
    const m = pose.rig.rightHanded ? -1 : 1 // posed left-handed and mirrored after
    let press: PressState | null = null, jab = 0
    if (this.pressing) {
      this.presses.set(pose, (press = this.presses.get(pose) ?? newPress()))
      const sin = Math.sin(pose.angle), cos = Math.cos(pose.angle), dx = puckWx - x, dz = puckWz - z
      // (a puck knocked on ahead of him is still his to lose: the last man who had it, until it is well away from him or someone else has it)
      if (this.lastCarrier) this.pressOn = this.lastCarrier
      const his = holder ?? this.allPoses().find((p) => p.playerId === this.pressOn)
      const near = his ? Math.hypot(puckWx - his.worldX.pos, puckWz - his.worldZ.pos) < (holder ? 7 : 10) : false
      const man = his && near && his.team !== pose.team && his.rig.visible && !dead && !mine ? Math.hypot(his.worldX.pos - x, his.worldZ.pos - z) : 99
      const back = speedFt > 2 ? Math.max(0, -Math.cos(wrapAngle(Math.atan2(pose.vx, pose.vz) - pose.angle))) : 0
      const hx = his ? his.worldX.pos - x : 0, hz = his ? his.worldZ.pos - z : 0
      const his1 = this.lunging && man < 90 ? this.pokeTimes.get(id!)?.find((t) => now < t + POKE_IN.engineS[1]) ?? Infinity : Infinity
      const engine = now > his1 - POKE_IN.engineS[0], strike = now > his1 - POKE_IN.engineS[2] && now < his1 + POKE_IN.engineS[3]
      stepPress(press, { engine, can: free && man < 90, manFt: man, x: (dx * cos - dz * sin) * m, z: dx * sin + dz * cos, ...(his ? { manX: (hx * cos - hz * sin) * m, manZ: hx * sin + hz * cos } : {}), backward: back }, dt === 0 ? 0 : simDt)
      press.chase = this.chasing ? pressChase(press, { manFt: man, backward: back }) : 0
      if (this.jabbing) jab = stepJab(press, { can: free && !pose.layer?.playing.some((n) => SWING_CLIP.test(n)), own: s.own.foot, lunge: this.lunging, engine, strike }, dt === 0 ? 0 : simDt)
    }
    const w = Math.min(1, h.w[0])
    if (w <= 0.001) return null
    const p = s.posture[0]
    const turn = splitLook(s.look[0], 1 - (hold.puckW ?? 0))
    const d = pose.rig.dims
    return {
      w, lean: postureLean(p), hip: postureHip(p, d.thigh + d.shin) + d.skate,
      aim: bladeAim(s.own.hand, s.look[0], s.engaged, drive, pose.rig.rightHanded ? -1 : 1),
      swing: this.armSwing ? Math.max(0, s.arms[0]) : 0, swingOwn: s.own.foot,
      raise: Math.max(0, s.raise[0]), oneHand: Math.min(1, Math.max(0, s.oneHand[0], jab)), bladeFt: 1.3 + 1.3 * s.own.stick,
      chest: turn.chest * m, neck: turn.neck * m, drive, lead: h.lead[0] * m,
      ...(press && Math.max(press.w[0], press.body[0]) > 0.001 ? { reach: { x: press.x[0], z: press.z[0], w: Math.min(1, Math.max(0, press.w[0])), jab } } : {}),
    }
  }

  /** ?mc=1: the whole man from one captured take (captureSkating.ts). False = this frame belongs to the ordinary pose. */
  private poseCaptured(pose: PlayerPose, dt: number, simDt: number): boolean {
    const rig = pose.rig
    const clock = pose.skating ??= new CaptureSkating(this.allPoses().indexOf(pose), !!pose.layer?.has('mc_carryA'))
    const id = pose.mode === 'play' ? (pose.playerId as string | null) : null
    clock.step((id !== null && simDt > 0 ? this.skateAhead.read(id, this.clockPos, pose.angle) : null) ?? {
      speed: Math.hypot(pose.vx, pose.vz),
      forward: pose.vx * Math.sin(pose.angle) + pose.vz * Math.cos(pose.angle),
      turn: pose.turnSm,
      accel: 0,
    }, simDt, rig.rightHanded)
    pose.captureName = clock.name && pose.layer && pose.mode === 'play' && !pose.official && !rig.preStick &&
      !this.hitPhys?.isActive(rig) && !this.fightSolver?.owns(rig)
      ? pose.layer.capture(rig.bones, clock.time, clock.name.replace('_flip', ''), true) : null
    if (!pose.captureName) return false
    // the coach turns tight one way only: the other way is his body mirrored, and the stick solved again in the same hands
    const flip = clock.name.endsWith('_flip')
    if (flip) { rig.mirrorPose(1, true); pose.captureName = clock.name }
    rig.root.position.set(pose.worldX.pos, 0, pose.worldZ.pos)
    rig.root.rotation.set(0, pose.angle, 0)
    // Ease a small reach in and out with possession. The elbows stay in the take.
    const snap = this.lastSnap
    const mine = snap && id !== null && id === snap.carrier
    const k = 1 - Math.exp(-Math.max(0, simDt) / 0.12)
    const reach = pose.captureReach ?? 0, roll = pose.captureRoll ?? 0
    const side = mine ? (normXtoWorld(snap.puck.x) - pose.worldX.pos) * Math.cos(pose.angle)
      - (normYtoWorld(snap.puck.y) - pose.worldZ.pos) * Math.sin(pose.angle) : 0
    pose.captureRoll = roll + (0.08 * Math.tanh(side) - roll) * k
    pose.captureReach = reach + ((mine ? 0.045 : 0) - reach) * k
    settleCapture(rig, clock.bank, clock.drop, clock.lean + (clock.twoHands ? 0 : pose.captureReach), clock.wide, clock.recover)
    rig.mirrorW = rig.rightHanded ? 1 : 0
    if (rig.rightHanded) rig.mirrorPose(1)
    this.inertialize(pose, dt)
    rig.root.updateMatrixWorld(true)
    pose.labelY = rig.bones.hips.position.y + 3.4
    pose.labelOn = true
    return true
  }

  /** Every tie-up of the game. The wall ones need the men's places too, and the stream and the timeline come in either order. */
  /** How fast each man of a hit was going along the push just before they met (ft/s): from the drawn game itself. */
  private speedHits(): void {
    const tl = this.timeline
    if (!tl) return
    const at = (t: number, id: string): { x: number; z: number } | null => {
      const s = tl.sampleAt(t)
      if (!s) return null
      for (const [ids, pos] of [[s.homeIds, s.home], [s.awayIds, s.away]] as const) {
        const k = (ids as readonly unknown[] | undefined)?.indexOf(id) ?? -1
        if (k >= 0 && pos[k]) return { x: normXtoWorld(pos[k]!.x), z: normYtoWorld(pos[k]!.y) }
      }
      return null
    }
    for (const h of this.hits) {
      const [a0, a1, b0, b1] = [at(h.t - 0.55, h.by), at(h.t - 0.15, h.by), at(h.t - 0.55, h.on), at(h.t - 0.15, h.on)]
      if (!a0 || !a1 || !b0 || !b1) continue
      const n = Math.hypot(b1.x - a1.x, b1.z - a1.z)
      const d = h.push ?? (n > 0.5 ? { x: (b1.x - a1.x) / n, z: (b1.z - a1.z) / n } : null)
      if (!d) continue
      // (no skater goes faster than this: a jump in the stream is not speed)
      const v = (p: { x: number; z: number }, q: { x: number; z: number }): number => Math.max(-34, Math.min(34, ((q.x - p.x) * d.x + (q.z - p.z) * d.z) / 0.4))
      h.vBy = v(a0, a1)
      h.vOn = v(b0, b1)
    }
  }

  private buildTies(): void {
    const stream = this.tieStream
    if (!stream) return
    this.netTies = extractNetTies(stream)
    if (this.boardBattles) {
      const tl = this.timeline
      const menAt = (t: number): WallMan[] => {
        const s = tl?.sampleAt(t)
        if (!s) return []
        const side = (ids: readonly unknown[] | undefined, pos: readonly { x: number; y: number }[], home: boolean): WallMan[] =>
          (ids ?? []).flatMap((id, k) => (id && pos[k] ? [{ id: id as string, home, x: normXtoWorld(pos[k]!.x), z: normYtoWorld(pos[k]!.y) }] : []))
        return [...side(s.homeIds, s.home, true), ...side(s.awayIds, s.away, false)]
      }
      this.netTies = [...this.netTies, ...extractWallTies(stream, menAt)].sort((a, b) => a.t0 - b.t0)
    }
  }

  /** The kind of battle a tie on the boards is (harness ?wall=lean|hip|dig forces one). */
  wallForce: ReturnType<typeof wallStyle> | null = null
  private wallKind(tie: { d: string; f: string; t0: number }): ReturnType<typeof wallStyle> {
    return this.wallForce ?? wallStyle(tie)
  }

  /** Pinned with a man on his back, and without the puck (a carrier's blade is on it: he faces it). */
  private pinned(pose: PlayerPose, nt: { tie: NetTie; role: 'd' | 'f' }): boolean {
    return nt.role === 'f' && this.wallKind(nt.tie) === 'lean' && (this.lastSnap?.carrier as string | null) !== pose.playerId
  }

  /** The man he is tied up with, if he is drawn. */
  private tiedTo(pose: PlayerPose): PlayerPose | null {
    const nt = pose.netTie
    if (!nt) return null
    const id = nt.role === 'd' ? nt.tie.f : nt.tie.d
    return (pose.team === 'home' ? this.awayPoses : this.homePoses).find((q) => q.rig.visible && (q.playerId as string | null) === id) ?? null
  }

  /** A net-front tie-up (netFront.ts): both men braced, shoves going through the pair, one driving and the other giving, then back. */
  private braceInFront(pose: PlayerPose, rig: AthleteRig, nt: NonNullable<PlayerPose['netTie']>): void {
    const d = nt.role === 'd'
    const close = nt.close ?? 0
    const shift = { x: 0, z: 0 }
    let lean = (d ? NET_TIE.leanD : NET_TIE.leanF) * close * (nt.room ?? 1)
    let drop: number = d ? NET_TIE.dropD : NET_TIE.dropF
    const him = this.tiedTo(pose)
    if (him) {
      const s = d ? 1 : -1
      const dx = (him.worldX.pos - pose.worldX.pos) * s
      const dz = (him.worldZ.pos - pose.worldZ.pos) * s
      const gap = Math.hypot(dx, dz) || 1
      const b = shoveBody(nt.role, this.clockPos, gap, close)
      shift.x = (dx / gap) * b.along
      shift.z = (dz / gap) * b.along
      lean += b.lean
      drop += b.drop
    }
    braceRig(rig, drop, d ? NET_TIE.widenD : NET_TIE.widenF, lean, nt.w, shift)
  }

  /**
   * A battle on the boards (boardBattle.ts): braced low, the man behind with his weight over on the other, shoves going
   * through both, and the boards solid: a chest or a head never goes into them. The skates stay where the sim has them.
   */
  /** Harness ?wallroom=0: two men battling on the boards lean through each other, as before. */
  wallApart = true
  /**
   * Both men posed: in a battle on the boards their upper bodies come up against each other, never through. Each gives half (sprung):
   * his hips a little, and the rest by straightening up away from the other. Before the sticks are put on the ice.
   */
  private wallContact(dt: number): void {
    for (const pose of this.allPoses()) {
      const nt = pose.netTie
      if (nt?.role === 'f' && 'wall' in nt.tie) continue
      const him = nt && 'wall' in nt.tie && pose.mode === 'play' && !this.hitPhys?.isActive(pose.rig) ? this.tiedTo(pose) : null
      if (!nt || !him || this.hitPhys?.isActive(him.rig)) { pose.wallGive = undefined; continue }
      const { ux, uz, need } = bulkApart(this.bulkOf(pose.rig), this.bulkOf(him.rig))
      const st = (pose.wallGive ??= [0, 0])
      // (apart, they come together until they touch; a man not there yet is not reached for. Letting go, still not through each other)
      followSpring(st, need > 0 ? Math.min(WALL_POSE.giveMaxFt, need) * Math.min(1, nt.w * 4) : Math.max(-WALL_POSE.closeMaxFt, need) * (nt.close ?? 0) * nt.w, 0.04, dt)
      const half = st[0] / 2
      if (Math.abs(half) < 0.005) continue
      for (const [rig, s] of [[pose.rig, 1], [him.rig, -1]] as const) {
        const hips = half > 0 ? half * WALL_POSE.giveHips : half
        braceRig(rig, 0, 0, 0, 1, { x: ux * s * hips, z: uz * s * hips })
        // (about the line across: up x the way he gives)
        const axis = new THREE.Vector3(uz * s, 0, -ux * s)
        const a = (half - hips) / WALL_POSE.giveArmFt
        this.turnBone(rig.bones.spine, axis, a * 0.6)
        this.turnBone(rig.bones.chest, axis, a * 0.4)
        this.turnBone(rig.bones.neck, axis, -a * 0.5)
        rig.root.updateMatrixWorld(true)
      }
    }
  }
  private bulkOf(rig: AthleteRig): Bulk {
    const at = (n: 'head' | 'neck' | 'chest' | 'hips'): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(rig.bones[n].matrixWorld)
    const head = at('head'), neck = at('neck'), chest = at('chest'), hips = at('hips')
    head.addScaledVector(new THREE.Vector3().setFromMatrixColumn(rig.bones.head.matrixWorld, 1).normalize(), 0.25)
    return [{ at: hips, r: 0.5 }, { at: chest.clone().lerp(hips, 0.5), r: 0.5 }, { at: chest, r: 0.55 }, { at: chest.clone().lerp(neck, 0.5), r: 0.5 }, { at: neck, r: 0.5 }, { at: head, r: 0.42 }]
  }
  private braceOnWall(pose: PlayerPose, rig: AthleteRig, nt: NonNullable<PlayerPose['netTie']>): void {
    const P = WALL_POSE[nt.role][this.wallKind(nt.tie)]
    const him = this.tiedTo(pose)
    const me = { x: pose.worldX.pos, z: pose.worldZ.pos }
    const shift = { x: 0, z: 0 }
    if (him) {
      // toward the man on the wall, for both: one drives him, the other gives
      const s = nt.role === 'd' ? 1 : -1
      const dx = (him.worldX.pos - me.x) * s
      const dz = (him.worldZ.pos - me.z) * s
      const gap = Math.hypot(dx, dz) || 1
      const push = wallShove(this.clockPos + (nt.role === 'd' ? 0 : -0.07) + (nt.tie.t0 % 7)) * WALL_POSE.shoveFt
      const over = nt.role === 'd' ? Math.min(WALL_POSE.overFt, Math.max(0, gap - WALL_POSE.chestFt)) + push : push * WALL_POSE.give
      const c = (nt.close ?? 0) * over
      shift.x = (dx / gap) * c
      shift.z = (dz / gap) * c
    }
    const kick = nt.role === 'f' && this.wallKind(nt.tie) === 'dig' ? wallKick(this.clockPos + (nt.tie.t0 % 7)) * WALL_POSE.kickFt : 0
    braceRig(rig, P.drop, P.widen, P.lean * (nt.close ?? 0), nt.w, shift, 0, kick)
    let back = 0
    for (const [bone, off] of [['chest', WALL_POSE.chestOffFt], ['head', WALL_POSE.headOffFt]] as const) {
      const at = this.wallV.setFromMatrixPosition(rig.bones[bone].matrixWorld)
      back = Math.max(back, off - boardsRoom(at.x, at.z))
    }
    if (back > 0.005) {
      const b = nearestBoards(me.x, me.z)
      braceRig(rig, 0, 0, 0, 1, { x: -b.nx * back, z: -b.nz * back })
    }
  }

  /**
   * Where a man's blade goes in net-front play (world ft, with its weight), or null: in a tie-up the defender's
   * on the forward's stick and the forward's on the ice in front of him toward the puck; just after a rebound
   * save, an attacker next to the loose puck jabs at it (netFront.ts).
   */
  private netBlade(pose: PlayerPose, snap: PosSnapshot): { x: number; z: number; w: number } | null {
    const nt = pose.netTie
    const mx = pose.worldX.pos
    const mz = pose.worldZ.pos
    if (nt && 'wall' in nt.tie) {
      // both go for the puck along the wall
      return { ...wallBlade({ x: mx, z: mz }, { x: normXtoWorld(snap.puck.x), z: normYtoWorld(snap.puck.y) }, this.pinned(pose, nt) ? pose.wallSide?.side : 0), w: nt.w }
    }
    if (nt) {
      if (nt.role === 'd') {
        const f = [...this.homePoses, ...this.awayPoses].find((p) => p.rig.visible && (p.playerId as string | null) === nt.tie.f)
        const b = f?.rig.bladeWorld()
        if (!f || !b) return null
        let tx = (b.x - mx) * NET_TIE.tieShare
        let tz = (b.z - mz) * NET_TIE.tieShare
        const tl = Math.hypot(tx, tz)
        if (tl < NET_TIE.bladeMinFt) {
          let k = NET_TIE.bladeMinFt / Math.max(tl, 0.1)
          if (tl < 0.1) { tx = Math.sin(pose.angle); tz = Math.cos(pose.angle); k = NET_TIE.bladeMinFt }
          tx *= k
          tz *= k
        }
        return { x: mx + tx, z: mz + tz, w: nt.w }
      }
      // ahead toward the puck and out to one side (NET_TIE.tipSideFt: straight ahead, the low arm came through his belly)
      const px = normXtoWorld(snap.puck.x) - mx
      const pz = normYtoWorld(snap.puck.y) - mz
      const l = Math.hypot(px, pz) || 1
      const s = pose.rig.rightHanded ? -1 : 1
      const lx = (pz / l) * s
      const lz = (-px / l) * s
      // out to the side AWAY from the defender (his top glove follows the stick: on the defender's side it went
      // into the defender's chest), straight ahead with the defender square behind him
      const dm = [...this.homePoses, ...this.awayPoses].find((q) => q.rig.visible && (q.playerId as string | null) === nt.tie.d)
      const dl = dm ? (dm.worldX.pos - mx) * lx + (dm.worldZ.pos - mz) * lz : 0
      const side = NET_TIE.awaySide ? -Math.tanh(dl / NET_TIE.awaySoftFt) * Math.abs(NET_TIE.tipSideFt) : NET_TIE.tipSideFt
      return { x: mx + (px / l) * NET_TIE.tipFt + lx * side, z: mz + (pz / l) * NET_TIE.tipFt + lz * side, w: nt.w }
    }
    if (snap.carrier !== null || this.rebounds.length === 0) return null
    // the latest rebound save at or before now
    let lo = 0
    let hi = this.rebounds.length
    while (lo < hi) {
      const m = (lo + hi) >> 1
      if (this.rebounds[m]! <= this.clockPos) lo = m + 1
      else hi = m
    }
    const since = lo > 0 ? this.clockPos - this.rebounds[lo - 1]! : Infinity
    if (!(since >= 0 && since < REBOUND_JAB_S)) return null
    const px = normXtoWorld(snap.puck.x)
    const pz = normYtoWorld(snap.puck.y)
    const d = Math.hypot(px - mx, pz - mz)
    if (d > REBOUND_JAB_FT || Math.abs(px) < NET_X - 30) return null
    if (d > 1 && Math.abs(wrapAngle(Math.atan2(px - mx, pz - mz) - pose.angle)) > REBOUND_JAB_ARC) return null
    // an attacker: the man going at the net the puck lies by (its goalie is the other side's)
    const g = [this.homeGoaliePose, this.awayGoaliePose].find((q) => q !== null && Math.sign(q.worldX.pos) === Math.sign(px))
    if (!g || g.team === pose.team) return null
    const j = jabTarget(px, pz, mx, mz, since)
    const k = Math.min(1, since / 0.12) * Math.min(1, (REBOUND_JAB_S - since) / 0.3) * Math.min(1, (REBOUND_JAB_FT - d) / 2)
    return { x: j.x, z: j.z, w: k * k * (3 - 2 * k) }
  }

  /**
   * Net-front tie-ups, once every skater is posed this frame: the defender's bottom hand comes off the stick and
   * into the forward's back (the stick stays in his top hand, its blade on the forward's stick).
   */
  /** This frame's step (s) for the net-front reach's easing. */
  private nfDt = 0
  private netFrontArms(): void {
    if (!this.netFront) return
    // The reach below picks between fixed spots (on his man, backed off a third, slid along the shaft, back on the
    // stick for a two-hand ride) and runs after the pose's own smoothing, so each choice moved the glove up to 2 ft
    // in one frame. What it does to the hand is eased as a whole: the correction, not the hand (the hand still
    // moves with the body).
    const men = [...this.homePoses, ...this.awayPoses]
    const before = men.map((p) => {
      if (!this.easeSwitches || !p.rig.visible || p.rig.goalie || (!p.netTie && !p.nfCorr)) return null
      const h: 'L' | 'R' = p.rig.rightHanded ? 'R' : 'L'
      return { p, h, at: new THREE.Vector3().setFromMatrixPosition(p.rig.bones[`hand_${h}`].matrixWorld), arm: saveArm(p.rig, h) }
    })
    this.netFrontReach()
    for (const b of before) {
      if (!b) continue
      const { p, h, at, arm } = b
      const want = new THREE.Vector3().setFromMatrixPosition(p.rig.bones[`hand_${h}`].matrixWorld).sub(at)
      if (!(this.nfDt > 0)) { p.nfCorr = want; continue }
      const corr = (p.nfCorr ??= new THREE.Vector3())
      corr.lerp(want, 1 - Math.exp(-this.nfDt / NF_CORR_TAU_S))
      if (!p.netTie && corr.length() < 0.01) { p.nfCorr = null; continue }
      if (corr.distanceTo(want) < 0.005) continue
      restoreArm(p.rig, h, arm)
      p.rig.reachHand(h, at.add(corr))
    }
  }
  private netFrontReach(): void {
    const men = [...this.homePoses, ...this.awayPoses]
    const byId = (id: string) => men.find((q) => q.rig.visible && (q.playerId as string | null) === id) ?? null
    for (const p of men) {
      const nt = p.netTie
      if (!nt || !p.rig.visible || p.rig.goalie || p.rig.bones.stick.scale.x < 0.5) continue
      if (this.hitPhys?.isDown(p.rig)) continue
      const o = byId(nt.role === 'd' ? nt.tie.f : nt.tie.d)
      if (!o || this.hitPhys?.isDown(o.rig)) continue
      // A two-hand ride already solved both wrists. The fallback reach below puts
      // the wrist itself on the shaft and can change elbow planes in one frame.
      // Keep the brace and blade contest, with both gloves on the stick.
      if (p.rig.rideStat.on && p.rig.rideStat.kL >= 0.999) {
        p.netReach = 0
        continue
      }
      // the bottom hand comes off the stick (the stick stays in the top hand)
      const h = p.rig.rightHanded ? 'R' : 'L'
      // (the glove goes on him as soon as he is near: a half-way reach is a hand waved in the air)
      const w = nt.w * Math.min(1, (nt.close ?? 0) * NET_TIE.reachGain)
      const sh = this.nfV.setFromMatrixPosition(p.rig.bones[`upperarm_${h}`].matrixWorld)
      let kept = 0
      if (w >= 0.01) {
        // aimed at the near surface of the other man's trunk, from this shoulder: the defender's glove on the
        // forward's back (low, a working shove), the forward's on the defender's chest (an arm bar, higher)
        const shove = nt.role === 'd' ? NET_TIE.shoveFt * 0.5 * (1 - Math.cos(2 * Math.PI * NET_TIE.shoveHz * (this.clockPos - nt.tie.t0))) : 0
        const tgt = trunkSurface(o.rig, sh, (nt.role === 'd' ? NET_TIE.padD : NET_TIE.padF) - shove, nt.role === 'd' ? NET_TIE.backDown : NET_TIE.barDown, this.nfV2)
        // never across his own body: the line from his shoulder to the target must stay out of his own trunk
        let across = false
        const q = new THREE.Vector3()
        for (let s = 1; s <= 4; s++) if (trunkGap(p.rig, q.copy(sh).lerp(tgt, s / 4)) < 0.05) { across = true; break }
        // ...and in reach (a glove stretched past his arm is a lance)
        const reach = sh.distanceTo(tgt) < NET_TIE.reachFt
        // (eased, never switched: the glove went from his man's back to the stick and back on single frames as the
        // shoulder-to-target line grazed his own trunk or the reach limit - the owner's "glitching in front of the
        // net"; the jank meter's `tie on` pops 28 cm)
        const want = !across && reach ? w : 0
        const was = p.nfReachW ?? 0
        const ew = this.nfDt > 0 ? was + (want - was) * (1 - Math.exp(-this.nfDt / NF_REACH_TAU_S)) : want
        p.nfReachW = ew
        if (ew >= 0.01) kept = reachClear(p.rig, h, tgt.clone(), ew * (nt.role === 'd' ? 1 : NET_TIE.barW), o.rig)
      } else p.nfReachW = 0
      // a glove left on the stick whose forearm crosses a trunk slides along the shaft until it is clear
      if (kept === 0) clearLowHand(p.rig, h, o.rig)
      p.netReach = kept
    }
  }

  // ── The stream's marks (matchMarks.ts, 2026-12-13) ──────────────────────────────────────────────────────────

  /** A man's brace after a whistle: in a scrum he leans into his man; barking at the referee he squares up a little. */
  private stoppageBrace(id: string): number {
    if (!this.marks) return 0
    const t = this.clockPos
    let w = 0
    for (const sc of this.scrums) {
      if (sc.t0 > t) break
      if (t <= sc.t1 + 0.5 && sc.ids.includes(id)) w = Math.max(w, beatWeight(sc.t0, sc.t1, t))
    }
    for (const j of this.jaws) {
      if (j.t0 > t) break
      if (j.id === id) w = Math.max(w, 0.4 * beatWeight(j.t0, j.t1, t, 0.4, 0.6))
    }
    return w
  }

  /** The back-checker's lunge for a stick lift (PokeCheckEvent.fromBehind), 0..1. */
  private lungeAt(id: string): number {
    if (!this.marks) return 0
    const t = this.clockPos
    let w = 0
    for (const l of this.lunges) {
      if (l.t - LUNGE.inS > t) break
      if (l.id !== id || t > l.t + LUNGE.outS) continue
      const u = t < l.t ? 1 - (l.t - t) / LUNGE.inS : 1 - (t - l.t) / LUNGE.outS
      const k = Math.min(1, Math.max(0, u))
      w = Math.max(w, k * k * (3 - 2 * k))
    }
    return w
  }

  /** Once a frame after the bodies: the iron rings (net, camera beat, the crowd's gasp) and the momentum surge eases. */
  private updateMarks(dt: number, simDt: number): void {
    const t = this.clockPos
    if (!this.marks) {
      this.ironPrev = t
      this.surgeLevel = this.surgeCrowd = this.surgeTighten = this.ironCrowd = 0
      this.ironBeat = null
      return
    }
    if (dt === 0) {
      this.ironBeat = null
      this.ironCrowd = 0
    } else if (this.playing) {
      for (const h of this.ironHits) {
        if (h.t <= this.ironPrev) continue
        if (h.t > t) break
        // No net shake (owner, 2026-12-13: "i dont think a shot would shake the net"): a real net is pegged and
        // doesn't visibly move off a post. The ping, the puck's deflection, the camera hold and the crowd stay.
        this.ironBeat = { until: t + IRON_BEAT.holdS, sign: h.sign }
        this.ironCrowd = IRON_BEAT.crowd * h.amp
        this.ironRung = { n: this.ironRung.n + 1, last: t, sign: h.sign, bar: h.bar }
      }
    }
    this.ironPrev = t
    this.arena.updateNets(simDt)
    if (simDt > 0) this.ironCrowd *= Math.exp(-simDt / IRON_BEAT.crowdDecayS)
    if (this.ironBeat && t > this.ironBeat.until) this.ironBeat = null
    // the surge: eased in and out (a seek snaps it)
    const side = surgeAt(this.surges, t)
    if (side) this.surgeSide = side
    const k = dt === 0 ? 1 : 1 - Math.exp(-simDt / SURGE.easeS)
    this.surgeLevel += ((side ? 1 : 0) - this.surgeLevel) * k
    if (!side && this.surgeLevel < 0.01) this.surgeSide = null
    this.surgeCrowd = this.surgeLevel * (this.surgeSide === 'home' ? SURGE.crowdHome : this.surgeSide === 'away' ? SURGE.crowdAway : 0)
    // the lens closes a touch on the surging side's attack (the puck in the end its opponents' goalie defends)
    const opp = this.surgeSide === 'home' ? this.awayGoaliePose : this.surgeSide === 'away' ? this.homeGoaliePose : null
    const attacking = opp !== null && Math.abs(this.puck.x) > 25 && Math.sign(this.puck.x) === Math.sign(opp.worldX.pos)
    this.surgeTighten = attacking ? this.surgeLevel * SURGE.tighten : 0
  }

  // ── A man hurt (injuryScene.ts) ────────────────────────────────────────────────────────────────────────────
  private injuries: InjuryScene[] = []
  /** How far the near boards are opened over a man hurt against them (0..1, eased). */
  private hurtCut = 0
  /** Whose fall is being drawn, and for which injury. */
  private injuryFall: {
    s: InjuryScene; rig: AthleteRig
    /** The fall lets go of him (playback s), on his front or his back, the way he lies, the way he goes off. */
    free: number; kind: GetupKind; face: number; off: number | null
    /** Which side of each helper he is on; how far each hand is where it is going (0..1); where his own go over their shoulders (his root's axes). */
    sides: Map<string, 1 | -1>; hands: Map<string, number>; over: Map<'L' | 'R', [number, number, number]>
    /** How far each helper is into it (0..1). */
    near: Map<string, number>
    lead?: number; fell?: number; at: number
  } | null = null
  private injuryNow(): InjuryScene | null {
    return this.injuries.length ? injuryAt(this.injuries, this.clockPos) : null
  }

  /**
   * The fall, on the clip and the ragdoll the hits use; from `fallS` on he is keyed (injuryPose.ts). A jump into it finds him keyed already.
   */
  private injuryTick(prev: number, now: number): void {
    const s = this.injuryNow()
    if (!s || s.cause === 'fight') { this.injuryFall = null; return }
    const pose = this.allPoses().find((q) => (q.playerId as string | null) === s.id && q.rig.visible) ?? null
    if (!pose) return
    let I = this.injuryFall
    if (I?.s !== s || I.rig !== pose.rig) {
      const fresh = prev < s.t0 && !!pose.layer
      const g: GetupKind = 'front'
      I = this.injuryFall = { s, rig: pose.rig, free: s.t0 + INJURY_POSE.fallS, kind: g, face: pose.angle, off: null, sides: new Map(), hands: new Map(), over: new Map(), near: new Map(), at: now }
      this.hurtStick.visible = false
      if (fresh) this.injuryDrop(s, pose, I)
    }
    // (a helper goes into it over a moment, however fast he comes)
    for (const id of s.helpers) {
      const p = this.allPoses().find((q) => (q.playerId as string | null) === id && q.rig.visible)
      const want = p && Math.hypot(p.worldX.pos - pose.worldX.pos, p.worldZ.pos - pose.worldZ.pos) < INJURY_POSE.nearFt - 1 ? 1 : 0
      const was = I.near.get(id) ?? want, step = Math.abs(now - prev) > 0.5 || now < prev ? 1 : (now - prev) * 1.7
      I.near.set(id, was + Math.max(-step, Math.min(step, want - was)))
    }
    // (he lies the way he fell; getting up he comes round to the way he will go)
    if (now < I.free) { I.face = pose.faceOverride?.angle ?? pose.angle; return }
    if (now > s.go + 1) return
    if (I.off === null && now > s.rise) {
      const from = this.timeline?.sampleAt(s.go), to = this.timeline?.sampleAt(Math.min(s.off, s.go + 2.5))
      const p = from && this.spotOf(from, s.id), q = to && this.spotOf(to, s.id)
      I.off = p && q && Math.hypot(q.x - p.x, q.z - p.z) > 1 ? Math.atan2(q.x - p.x, q.z - p.z) : I.face
    }
    const k = I.off === null ? 0 : smooth01((now - s.rise - (s.go - s.rise) * 0.45) / ((s.go - s.rise) * 0.55 + 0.6))
    pose.faceOverride = { angle: wrapAngle(I.face + wrapAngle((I.off ?? I.face) - I.face) * k), until: (this.choreo?.clock ?? this.clockPos) + 0.1 }
  }
  private injuryDrop(s: InjuryScene, pose: PlayerPose, I: NonNullable<Rink3dRenderer['injuryFall']>): void {
    const f = fallOf(s, pose.angle), holdS = Math.min(INJURY_POSE.fallS, Math.max(0.6, s.rise - this.clockPos - 0.1))
    pose.layer!.clear()
    pose.layer!.play(f.clip, { at: 0, hold: holdS })
    if (!this.hitPhys) return
    const by = s.by && s.push ? this.allPoses().find((q) => (q.playerId as string | null) === s.by && q.rig.visible) ?? null : null
    const lies = this.willGetUp(pose, holdS, f.clip, 1)
    this.hitPhys.begin(pose.rig, s.id, {
      force: f.force, dirX: f.dx, dirZ: f.dz, x: pose.worldX.pos, z: pose.worldZ.pos, knockdown: true, boards: false, holdS,
      vx: pose.vx, vz: pose.vz, kick: f.kick, other: by?.rig ?? null,
      onGather: (yaw, onBack, chestY) => { const cut = lies(yaw, onBack, chestY); I.kind = onBack ? 'back' : 'front'; I.free = s.t0 + holdS - cut; return cut },
    })
  }
  private spotOf(snap: PosSnapshot, id: string): { x: number; z: number } | null {
    for (const [ids, ps] of [[snap.homeIds, snap.home], [snap.awayIds, snap.away]] as const) {
      const p = ps[ids?.indexOf(id as PlayerId) ?? -1]
      if (p) return { x: normXtoWorld(p.x), z: normYtoWorld(p.y) }
    }
    return null
  }

  /** The hurt man, down, getting up and on his way off, and the men who see to him: their bodies as keyed. Their arms are injuryArms'. */
  private injuryBody(pose: PlayerPose): { p: ReturnType<typeof forRig>; w: number } | null {
    const I = this.injuryFall, s = I?.s, id = pose.playerId as string | null, t = this.clockPos
    if (!I || !s || !id || pose.official || pose.rig.goalie || t > s.off) return null
    const walks = s.serious && s.helpers.length > 0
    if (id === s.id) {
      const u = t - I.free
      if (u < -GATHER_S) return null
      const out = walks ? Math.min(1, (s.off - t) / 0.8) : 1 - (t - s.go) / 1.2
      if (out <= 0) return null
      if (u > 0.3 && pose.layer?.playing.some((n) => n.startsWith('getup') || n.startsWith('hit_fall'))) pose.layer.clear()
      const p = himPose(I.kind, { u, riseS: Math.max(0.8, s.go - s.rise), r: t - s.rise }, t - s.go)
      return { p, w: smooth01(out) * (1 - ragdollWeight(Math.max(0.1, u + 1), 1)) }
    }
    const k = s.helpers.indexOf(id)
    if (k < 0) return null
    const him = this.allPoses().find((q) => (q.playerId as string | null) === s.id && q.rig.visible)
    if (!him) return null
    const dx = him.worldX.pos - pose.worldX.pos, dz = him.worldZ.pos - pose.worldZ.pos, d = Math.hypot(dx, dz)
    const side = this.helperSide(s, id, wrapAngle(Math.atan2(dx, dz) - pose.angle))
    const w = smooth01(I.near.get(id) ?? smooth01((INJURY_POSE.nearFt - d) / 1.5)) * smooth01((t - I.free) / 0.6) * smooth01((s.off - t) / 0.8) * (walks ? 1 : 1 - smooth01((t - s.go) / 0.8))
    if (w <= 0.001) return null
    const own = hash01(id + '#hurt'), v = Math.hypot(pose.vx, pose.vz)
    const by = byHim(k === this.nearHelper(s, him), t, own)
    return { p: forRig(mixBody(by, besideHim(side, t - s.go, v, own), walks ? smooth01((t - s.go + 0.5) / 1) : 0), pose.rig.mirrorW > 0.5), w }
  }
  /** Which side of a helper the hurt man is on: the side he will have him on going off, from the first (a change of side is a change of hands). */
  private helperSide(s: InjuryScene, id: string, turn: number): 1 | -1 {
    const I = this.injuryFall!, known = I.sides.get(id)
    if (known) return known
    let side: 1 | -1 = turn >= 0 ? 1 : -1
    const a = s.serious ? this.timeline?.sampleAt(Math.min(s.off - 1, s.go + 4)) : undefined, b = a && this.timeline?.sampleAt(Math.min(s.off, s.go + 5))
    const him = a && this.spotOf(a, s.id), to = b && this.spotOf(b, s.id), me = a && this.spotOf(a, id)
    if (him && to && me) {
      const left = (him.x - me.x) * (to.z - him.z) - (him.z - me.z) * (to.x - him.x)
      if (Math.abs(left) > 0.5) side = left > 0 ? 1 : -1
    }
    I.sides.set(id, side)
    return side
  }
  /** Which of the helpers bends over him: the first there. */
  private nearHelper(s: InjuryScene, him: PlayerPose): number {
    const I = this.injuryFall!
    if (I.lead !== undefined) return I.lead
    const d = s.helpers.map((h) => { const p = this.allPoses().find((q) => (q.playerId as string | null) === h && q.rig.visible); return p ? Math.hypot(p.worldX.pos - him.worldX.pos, p.worldZ.pos - him.worldZ.pos) : Infinity })
    const k = d.indexOf(Math.min(...d))
    if (d[k]! < INJURY_POSE.nearFt) I.lead = k
    return k
  }

  /** A badly hurt man's stick stays on the ice where he went down (out of his hands only once the loose one lies where it was: injuryStick). */
  private hurtStickless(pose: PlayerPose): boolean {
    const I = this.injuryFall
    return !!I && I.s.serious && (pose.playerId as string | null) === I.s.id && this.clockPos > I.s.t0 + INJURY_POSE.stickS && (this.hurtStick.visible || this.clockPos > I.s.off)
  }
  private readonly hurtStick = ((): THREE.Mesh => {
    const m = new THREE.Mesh(propStickGeometry(true), new THREE.MeshStandardMaterial({ roughness: 0.6 }))
    m.visible = false
    m.castShadow = true
    return m
  })()

  /** The hurt man bent over on his way off (one who needs no help, and one hurt in a fight). */
  private injuryBrace(pose: PlayerPose): { drop: number; widen: number; lean: number; head: number; w: number; flat?: number } | null {
    if (this.pre) return pose.playerId === null || pose.official ? null : bodyPose(this.pre.body(pose.playerId as string, this.clockPos), Math.hypot(pose.vx, pose.vz))
    const s = pose.playerId !== null && !pose.official && !pose.rig.goalie ? this.injuryNow() : null
    if (!s || pose.playerId !== s.id) return null
    const P = INJURY_POSE, w = bentAt(s, this.clockPos)
    return w > 0.001 ? { drop: P.drop[s.serious ? 1 : 0]!, widen: P.widen, lean: P.lean[s.serious ? 1 : 0]!, head: P.head, w } : null
  }

  /** The two men taking him off, drawn level with him, one at each side with his own room (the engine keeps them a body apart and a stride ahead). */
  private injuryOffsets(snap: PosSnapshot): void {
    const s = this.injuryNow()
    if (!s || !s.serious || s.helpers.length < 1) return
    const him = this.spotOf(snap, s.id)
    // while he is down the man seeing to him comes in to where his hand is on him
    const lead = this.injuryFall?.s === s ? this.injuryFall.lead : undefined, one = lead !== undefined && him ? this.spotOf(snap, s.helpers[lead]!) : null
    if (one && him) {
      const d = Math.hypot(him.x - one.x, him.z - one.z)
      const k = (Math.min(INJURY_POSE.pullFt, Math.max(0, d - INJURY_POSE.byFt)) / Math.max(0.5, d)) * smooth01((INJURY_POSE.nearFt - d) / 2) * (1 - smooth01((this.clockPos - s.go - 0.2) / 1))
      this.scrumOff.set(s.helpers[lead!]!, { dx: (him.x - one.x) * k, dz: (him.z - one.z) * k })
    }
    if (this.clockPos < s.go - 0.5) return
    const next = this.timeline?.sampleAt(Math.min(s.off, this.clockPos + 0.8)), to = next && this.spotOf(next, s.id)
    if (!him || !to) return
    const l = Math.hypot(to.x - him.x, to.z - him.z)
    if (l < 1) return
    const ux = (to.x - him.x) / l, uz = (to.z - him.z) / l
    const w = smooth01((this.clockPos - s.go - 0.6) / 1.4) * smooth01((s.off - this.clockPos) / 0.8)
    for (const h of s.helpers) {
      const p = this.spotOf(snap, h)
      if (!p) continue
      const x = p.x - him.x, z = p.z - him.z, along = x * ux + z * uz, across = x * -uz + z * ux
      // (still on his way round to his side: not yet)
      const k = w * smooth01((Math.abs(across) - 1.2) / 1.2) * smooth01((6 - Math.hypot(x, z)) / 1.5)
      const da = Math.max(-INJURY_POSE.pullFt, Math.min(INJURY_POSE.pullFt, INJURY_POSE.levelFt - along)) * k, dc = Math.sign(across) * Math.max(-INJURY_POSE.pullFt, Math.min(0, INJURY_POSE.sideFt - Math.abs(across))) * k
      const was = this.scrumOff.get(h), near = h === s.helpers[lead ?? -1] ? was : undefined
      this.scrumOff.set(h, { dx: ux * da - uz * dc + (near?.dx ?? 0), dz: uz * da + ux * dc + (near?.dz ?? 0) })
    }
  }

  /** Whose hand is where: his on the place that hurts, on the ice, over their shoulders; theirs on his back and round him, their sticks in the other. */
  private injuryArms(): void {
    const I = this.injuryFall, s = I?.s, t = this.clockPos
    if (!I || !s || t > s.off) return
    const dt = Math.min(0.1, Math.max(0, t - I.at)), jump = t < I.at || t - I.at > 0.5
    I.at = t
    const men = this.allPoses().filter((q) => q.rig.visible && q.playerId !== null), him = men.find((q) => (q.playerId as string) === s.id)
    if (!him) return
    // each reach comes and goes over a moment
    const ease = (key: string, want: number): number => {
      const was = I.hands.get(key) ?? want, now = jump ? want : was + Math.max(-dt * 2.2, Math.min(dt * 2.2, want - was))
      I.hands.set(key, now)
      return smooth01(now)
    }
    const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)
    const local = (rig: AthleteRig, w: THREE.Vector3): THREE.Vector3 => rig.root.worldToLocal(w)
    const on = (rig: AthleteRig, b: 'chest' | 'thigh_L' | 'thigh_R' | 'neck', x: number, y: number, z: number): THREE.Vector3 => {
      // (a point off a bone in feet along his own axes there, whatever the bone's scale)
      const e = rig.bones[b].matrixWorld, X = v(0, 0, 0).setFromMatrixColumn(e, 0).normalize(), Y = v(0, 0, 0).setFromMatrixColumn(e, 1).normalize(), Z = v(0, 0, 0).setFromMatrixColumn(e, 2).normalize()
      return v(0, 0, 0).setFromMatrixPosition(e).addScaledVector(X, x).addScaledVector(Y, y).addScaledVector(Z, z)
    }
    const body = this.injuryBody(him), m = him.rig.mirrorW > 0.5 ? -1 : 1, up = smooth01((t - s.rise) / Math.max(0.8, s.go - s.rise))
    const walks = s.serious && s.helpers.length > 0
    const hold: Partial<Record<'L' | 'R', number>> = {}
    for (const id of s.helpers) {
      const p = men.find((q) => (q.playerId as string) === id), b = p && this.injuryBody(p)
      if (!p || !b) continue
      const side = I.sides.get(id) ?? 1, near: 'L' | 'R' = side > 0 ? 'L' : 'R', far = side > 0 ? 'R' : 'L'
      const rel = local(him.rig, v(p.worldX.pos, 0, p.worldZ.pos)), at = rel.x > 0 ? 'L' : 'R', d = Math.hypot(rel.x, rel.z)
      const beside = walks && Math.abs(rel.x) > 1.2 && Math.abs(rel.z) < 2 && d < 3.6
      // his own hand first: on his thigh as he stands there, by his side as he skates
      const free = on(p.rig, side > 0 ? 'thigh_L' : 'thigh_R', 0, -0.95, 0.5)
      const sh = v(0, 0, 0).setFromMatrixPosition(p.rig.bones[`upperarm_${near}`].matrixWorld)
      const back = beside && up > 0.4 ? on(him.rig, 'chest', at === 'L' ? -0.25 : 0.25, -0.35, -0.72) : trunkSurface(him.rig, sh, 0.12, 0.1 + 0.05 * Math.sin(t * 3.1), v(0, 0, 0))
      const r = ease(id, sh.distanceTo(back) < (beside ? 2.9 : 2.5) && t > I.free + 0.8 ? 1 : 0)
      keyArm(p.rig, near, local(p.rig, free.lerp(back, r)), v(side * 0.9, -0.5, -0.7), b.w)
      if (b.w > 0.001) {
        const out = -side, beat = Math.sin(((t - s.go) / PUSH.everyS) * Math.PI) * Math.min(1, Math.hypot(p.vx, p.vz) / 5)
        const c = v(0, 0, 0).setFromMatrixPosition(p.rig.bones[`upperarm_${far}`].matrixWorld)
        const g = local(p.rig, c.clone()).add(v(out * 0.4, -1.4, 0.75 + 0.18 * beat))
        keyArm(p.rig, far, g, v(out * 0.9, -0.4, -0.8), b.w)
        // (behind him as he bends, not across the man on the ice; round to ahead of him as he skates, once clear of the boards)
        const off = walks ? smooth01((t - s.go - 1.9) / 1.5) : 0, way = 3.05 - 2.6 * off
        // (by the boards it points in from them, or the boards turn it for him: stickOffBoards)
        const flat = v(out * Math.sin(way), 0, Math.cos(way)).applyAxisAngle(this.benchUp3, p.angle), e = 0.5
        const nx = (boardsRoom(c.x + e, c.z) - boardsRoom(c.x - e, c.z)) / (2 * e), nz = (boardsRoom(c.x, c.z + e) - boardsRoom(c.x, c.z - e)) / (2 * e)
        const short = 1.5 - (boardsRoom(c.x, c.z) + (flat.x * nx + flat.z * nz) * 4)
        if (short > 0) { flat.x += (nx * short) / 4; flat.z += (nz * short) / 4 }
        flat.normalize().applyAxisAngle(this.benchUp3, -p.angle)
        stickInHand(p.rig, far, v(flat.x * 0.8, -0.6, flat.z * 0.8), b.w)
      }
      p.rig.settleTwist()
      if (beside && up > 0.4) {
        // his arm over that man's shoulders, the glove hanging down in front of the far one
        hold[at] = 1
        const over = on(p.rig, 'neck', -side * 0.62, -0.12, -0.02)
        if (body) I.over.set(at, local(him.rig, over).toArray() as [number, number, number])
      }
    }
    if (!body || body.w <= 0.001 || this.hitPhys?.isDown(him.rig)) return
    const lg = LOW_GLOVE[I.kind], toPlace = smooth01((t - I.free - 0.4) / 0.8)
    const top: 'L' | 'R' = m > 0 ? 'R' : 'L', low: 'L' | 'R' = m > 0 ? 'L' : 'R'
    const hurtLeg = s.cause === 'block' || s.cause === 'nonContact'
    const place = hurtLeg ? on(him.rig, m > 0 ? 'thigh_L' : 'thigh_R', 0, -1.0, 0.42) : on(him.rig, 'chest', -0.3 * m, -0.5, 0.75)
    const prop = (body.p as unknown as { prop: number[] }).prop
    for (const h of ['L', 'R'] as const) {
      const w = ease('him' + h, hold[h] ?? 0), own = h === low ? v(lg[0] * m, lg[1], lg[2]).lerp(local(him.rig, place.clone()), toPlace) : v(prop[0]! * m, prop[1]!, prop[2]!)
      const o = I.over.get(h), hs = h === 'L' ? 1 : -1
      // (on its way it goes up and over, not through him)
      const to = o && w > 0 ? own.lerp(v(o[0], o[1], o[2]), w).add(v(hs * 0.5, 0.5, -0.2).multiplyScalar(4 * w * (1 - w))) : own
      const down = h === low ? v(hs * 1.3, 0.2, -1).lerp(v(hs * 1, -0.5, 0.1), toPlace) : v(hs * 1.3, 0.2, -1)
      keyArm(him.rig, h, to, down.lerp(v(hs * 0.6, 0.6, -0.8), w), body.w)
    }
    if (!s.serious) stickInHand(him.rig, top, v(-0.25 * m, -0.5, 0.85), body.w)
    him.rig.settleTwist()
  }
  /** His stick as it leaves his hands: where it is then, and down onto the ice. */
  private injuryStick(): void {
    const I = this.injuryFall, t = this.clockPos, k = this.hurtStick
    if (!I || !I.s.serious || t > I.s.off + 6) { if (k.visible && (!I || t > I.s.off + 6)) k.visible = false; return }
    const him = this.allPoses().find((q) => (q.playerId as string | null) === I.s.id && q.rig.visible)
    const since = t - I.s.t0 - INJURY_POSE.stickS
    if (since < 0) { k.visible = false; return }
    if (!k.visible && him) {
      const e = him.rig.bones.stick.matrixWorld.elements, l = Math.hypot(e[4]!, e[5]!, e[6]!) || 1
      const drawn = since < 0.2 && him.rig.bones.stick.scale.x > 0.5
      // (from the heel up the shaft; after a jump it lies beside him)
      const yaw = drawn ? Math.atan2(-e[4]! / l, -e[6]! / l) : him.angle + 1.9
      const half = STICK_LEN_FT / 2
      const x = drawn ? e[12]! - Math.sin(yaw) * half : him.worldX.pos + Math.sin(yaw) * 2.2, z = drawn ? e[14]! - Math.cos(yaw) * half : him.worldZ.pos + Math.cos(yaw) * 2.2
      const c = clampToRink(x, z, 1 + Math.abs(Math.cos(yaw)) * half)
      k.position.set(c.x, drawn ? Math.max(0.05, e[13]! + (e[5]! / l) * half) : 0.05, c.z)
      k.rotation.set(0, yaw, 0)
      I.fell = drawn ? k.position.y : 0.05
      ;(k.material as THREE.MeshStandardMaterial).color.setHex(him.rig.stick?.look.shaft ?? him.rig.stickColor)
      if (!k.parent) this.scene.add(k)
      k.visible = true
    }
    k.position.y = Math.max(0.05, (I.fell ?? 0.05) - 16 * since * since)
  }

  /** The scrum on now (the strongest), with its weight. */
  private scrumNow(): { sc: Scrum; w: number } | null {
    if (!this.marks) return null
    const t = this.clockPos
    let best: { sc: Scrum; w: number } | null = null
    for (const sc of this.scrums) {
      if (sc.t0 > t) break
      const w = beatWeight(sc.t0, sc.t1, t)
      if (w > 0 && (!best || w > best.w)) best = { sc, w }
    }
    return best
  }

  /**
   * After a whistle, once every skater is posed: in a scrum each man shoves the nearest man of the other side (his
   * free glove on that man's chest, working); the man sent off turns to the nearest referee and gives him a piece
   * of his mind with his free glove. Every reach is backed off until no forearm is inside a trunk (netFront.ts).
   */
  private goalGestures(group: GoalGather, t: number, dt: number): void {
    const men = [...this.homePoses, ...this.awayPoses]
    const s = men.find(p => p.playerId === group.scorer && p.rig.visible)
    if (!s) return
    if (!group.glide && group.finish === 'glass' && !group.landed && t >= 1.9 && t < 2.4) {
      const board = nearestBoards(s.worldX.pos,s.worldZ.pos)
      if (board.dist < 2.5) {
        group.landed = true
        this.arena.flexGlass(board.x,board.z,.92)
        this.crowdReactHit(board.x,board.z,1,this.homePoses.includes(s) ? 'home' : 'away')
      }
    }
    for (const p of men) {
      if (!p.playerId || p.mode !== 'play' || !p.rig.visible) continue
      const phase = hash01(p.playerId + '#reaction')
      const side = this.benchV.set(Math.cos(p.angle), 0, -Math.sin(p.angle))
      const B = p.rig.bones
      if (p.team !== s.team) {
        const slump = rise((t - 0.4 - phase) / 0.65) * (1 - rise((t - 2.6 - phase) / 1))
        this.turnBone(B.neck, side, (0.22 + phase * 0.22) * slump)
      } else if (p === s && group.glide) {
        if (!group.baseClip) quietGesture(p.rig, p.angle, t)
      } else if (p === s) {
        const nod = Math.sin(Math.PI * rise((t - 0.24) / 0.85))
        const lift = rise((t - 0.5) / 0.6) * (1 - rise((t - 2.3) / 0.8))
        this.turnBone(B.neck, side, 0.3 * nod - 0.17 * lift * group.energy)
        this.turnBone(B.head, this.benchUp3, (phase - 0.5) * 0.85 * lift)
        if (group.finish === 'nod') continue
        // Only the lower glove leaves the shaft. Keep the gesture clear of the top hand.
        const h = p.rig.rightHanded ? 'R' : 'L'
        const sh = this.nfV.setFromMatrixPosition(B[`upperarm_${h}`].matrixWorld)
        const passer = group.finish === 'point' && men.find(q => q.playerId === group.passer && q.rig.visible)
        const start = passer ? 1.85 : 1.12
        const w = rise((t - start) / 0.42) * (1 - rise((t - 2.6) / 0.53)) * Math.min(1, group.energy)
        if (!w) continue
        const dir = group.finish === 'pump' ? Math.atan2(-sh.x,BENCH_Z-sh.z) : p.angle + (h === 'L' ? 0.65 : -0.65)
        const pump = group.finish === 'pump' ? Math.sin((t - start) * 9) : 0
        const v = this.nfV2.set(Math.sin(dir), 1.35 - pump, Math.cos(dir))
        if (passer) {
          v.set(passer.worldX.pos - sh.x, 0, passer.worldZ.pos - sh.z)
          v.y = .18
        }
        const target = v.setLength(1.85).add(sh)
        reachClear(p.rig, h, target.clone(), w, null)
      }
    }
    const line = men.filter(p => p.mode === 'play' && p.rig.visible)
    for (const p of line) if (p.team === s.team && !(p === s && group.glide)) keepGrip(p.rig)
    const passer = group.reaction === 'point' && group.glide ? men.find((p) => p.playerId === group.passer && p.rig.visible && p.mode === 'play') : undefined
    if (passer) {
      posePoint(s.rig, t, passer.worldX.pos, passer.worldZ.pos)
      poseAnswer(passer.rig, answerOf(passer.playerId as string), t, s.worldX.pos, s.worldZ.pos)
    }
    if (group.glide) {
      if (group.reaction === 'raise') poseRaise(s.rig, t)
      if (!passer) { noLoneArm(s.rig, t); soundArm(s.rig, s.rig.mirrorW > 0.5 ? 'R' : 'L'); swingFree(s.rig, t); clearFree(s.rig) }
      this.cellySeam(s, dt)
      keepGrip(s.rig, true, true)
      settleEdges(s.rig, t)
      standScorer(s.rig, t, group.baseClip !== null)
    }
    const close = group.glide && t > 2.9 && t < 6
    const mates = close ? line.flatMap(p => {
      const k = p !== s && p.team === s.team && p.playerId ? group.slots.get(p.playerId) : undefined
      return k ? [{ p, k }] : []
    }) : []
    for (const { p, k } of mates) {
      standTall(p.rig, k, t)
      greetPlace(p.rig, s.rig, s.angle, k, t)
    }
    const following = group.glide && t > 2.6 && t < GATHER_END
    // a little more room as the gloves come off, so no knob ends up in a back
    if (dt > 0) goalRoom(line, s, following ? group.arrivals : undefined, dt, 1.94 + .45 * rise((t - 4.75) / .6))
    else if (following) holdRoom(line, group.arrivals)
    for (const { p, k } of mates) greet(p.rig, s.rig, s.angle, k, t)
    if (following) {
      // (the scorer's own stick too, once his reaction is done: the men are in on him by then)
      const ids = line.flatMap(p => p.team === s.team && p.playerId && (p === s ? t > 3.92 : group.slots.has(p.playerId) || group.outer.has(p.playerId)) ? [{ id: p.playerId, r: p.rig }] : [])
      clearShafts(ids, line.filter(p => p.team === s.team).map(p => p.rig), group.stickYaw, dt)
    }
    if (group.glide) clearOwn(s.rig)
  }

  private readonly cellyIn = new Inertializer(
    ['hips', 'spine', 'chest', 'neck', 'head', 'shoulder_L', 'upperarm_L', 'forearm_L', 'hand_L', 'shoulder_R', 'upperarm_R', 'forearm_R', 'hand_R', 'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R', 'held'],
    ['hips', 'held'],
    // (a stick held up in the air comes down through more than a half turn: the shared limit dropped the rest in one frame)
    { halflife: 0.16, maxAngle: Math.PI },
  )
  private readonly held = new THREE.Bone()
  /**
   * Into and out of the scorer's clip. The first inertializer runs before the hold's fitting, the grounding and the skate
   * headings, so the pose it carries is not the one that was drawn, and his hands jumped 1.4 ft as the clip came in. This
   * one runs last, on what is drawn, and it carries the stick in his TOP HAND's frame: the stick never leaves the glove.
   */
  private cellySeam(s: PlayerPose, dt: number): void {
    const r = s.rig, B = r.bones, hand = r.topHand
    r.root.updateMatrixWorld(true)
    const rel = this.gM.copy(hand.matrixWorld).invert().multiply(B.stick.matrixWorld)
    rel.decompose(this.held.position, this.held.quaternion, this.held.scale)
    // (by its weight, not its name: on its last frame it is still listed and already gone from the pose)
    const on = (s.layer?.bodyBusy() ?? 0) > 0.5 && s.layer!.playing.some((n) => SCORER_CLIP.test(n))
    this.cellyIn.step(r, { ...B, held: this.held }, on ? 'clip' : 'hold', dt, String(s.playerId), this.inertiaT)
    r.root.updateMatrixWorld(true)
    const size = B.stick.scale.x
    rel.compose(this.held.position, this.held.quaternion, this.held.scale).premultiply(hand.matrixWorld).premultiply(this.gM2.copy(B.stick.parent!.matrixWorld).invert())
    rel.decompose(B.stick.position, B.stick.quaternion, this.held.scale)
    B.stick.scale.setScalar(size)
    B.stick.updateMatrixWorld(true)
    r.settleTwist()
  }

  /** Once the scorer is off his shot: his path through the celebration, from where he is drawn and how fast he goes. */
  private planGlide(group: GoalGather, t: number): void {
    if (group.glide || t < GLIDE.from || t > 1) return
    const all = this.allPoses().filter((p) => p.rig.visible && p.mode === 'play')
    const s = all.find((p) => p.playerId === group.scorer)
    const clip = group.baseClip
    if (!s || (clip && !s.layer?.has(clip))) return
    const men = [...all, ...this.officials()].filter((p) => p !== s)
      .map((p) => ({ x: p.worldX.pos, z: p.worldZ.pos, vx: p.vx, vz: p.vz }))
    group.lensSide = s.rig.rightHanded ? 1 : -1
    group.glide = new GoalGlide({ x: s.worldX.pos, z: s.worldZ.pos, vx: s.vx, vz: s.vz, face: s.angle }, group.slide ? 'knee' : 'upright', men, group.lensSide)
  }

  /** A goalie has scored and his men are with him: that goal, else null. */
  private goalieScored(): { t: number; side: 'home' | 'away' } | null {
    for (const g of this.benchGoals) if (this.clockPos >= g.t && this.clockPos < g.t + GOALIE_GOAL_S && this.byGoalie(g)) return g
    return null
  }
  private byGoalie(g: { scorer?: string }): boolean {
    return !!g.scorer && this.allPoses().some((p) => p.rig.goalie && p.playerId === g.scorer)
  }
  /** The winners with their goalie at the end: as they come to rest they stand up out of the skating squat, eyes on him. */
  private winnersStand(): void {
    const h = this.horn, own = this.goalieScored()
    if (!own && (!h?.won || h.won.scorer || this.clockPos < h.at)) return
    const from = own ? own.t + 1.5 : h!.at, side = own ? own.side : h!.won!.side
    const men = side === 'home' ? this.homePoses : this.awayPoses
    const him = [...men, ...this.allPoses().filter((p) => p.team === side)].find((p) => p.rig.goalie && p.rig.visible)
    if (!him) return
    for (const p of men) {
      if (p === him || !p.rig.visible || !p.playerId || p.mode !== 'play') continue
      const near = 1 - rise((Math.hypot(p.worldX.pos - him.worldX.pos, p.worldZ.pos - him.worldZ.pos) - 6) / 5)
      const w = near * (1 - rise((Math.hypot(p.vx, p.vz) - 1) / 6)) * rise((this.clockPos - from - 1.2) / 1)
      if (w <= 0) continue
      const own = hash01(p.playerId + '#end')
      braceRig(p.rig, -0.4, 0, 0, w)
      crouchRig(p.rig, { lean: 0.16 + own * 0.12, twist: 0, look: 0.04 + own * 0.1, drop: 0, widen: 0 }, w * 0.85)
      keepGrip(p.rig, true, true)
    }
  }
  private stoppageArms(): void {
    this.injuryArms()
    this.injuryStick()
    this.winnersStand()
    if (!this.marks) return
    const t = this.clockPos
    const men = [...this.homePoses, ...this.awayPoses].filter((p) => p.rig.visible && p.playerId !== null && !p.official && !this.fightSolver?.owns(p.rig) && !this.hitPhys?.isDown(p.rig))
    const byId = (id: string) => men.find((p) => (p.playerId as string) === id) ?? null
    const sn = this.scrumNow()
    if (sn && sn.w > 0.01) {
      const sc = sn.sc
      const inIt = sc.ids.map(byId).filter((p): p is PlayerPose => p !== null)
      for (const [a, b] of scrumPairs(inIt.map((p) => ({ id: p.playerId as string, side: p.team, x: p.worldX.pos, z: p.worldZ.pos })))) {
        const pa = byId(a)
        const pb = byId(b)
        if (!pa || !pb || pa.rig.bones.stick.scale.x < 0.5 || pa.netTie) continue
        // Only a free glove can shove. Overwriting a two-hand solve here
        // bypasses the grip blend whenever scrum partners change.
        const hold = pa.rig.rideStat
        if (hold.on && hold.kL >= 0.999 && hold.kR >= 0.999) continue
        const h = pa.rig.rightHanded ? 'R' : 'L'
        const sh = this.nfV.setFromMatrixPosition(pa.rig.bones[`upperarm_${h}`].matrixWorld)
        const ph = (a.charCodeAt(0) + a.length) * 0.7
        const shove = SCRUM_SHOVE.ft * 0.5 * (1 - Math.cos(2 * Math.PI * SCRUM_SHOVE.hz * (t - sc.t0) + ph))
        const tgt = trunkSurface(pb.rig, sh, SCRUM_SHOVE.pad - shove, 0.05, this.nfV2)
        let across = false
        const q = new THREE.Vector3()
        for (let k = 1; k <= 4; k++) if (trunkGap(pa.rig, q.copy(sh).lerp(tgt, k / 4)) < 0.05) { across = true; break }
        if (!across && sh.distanceTo(tgt) < NET_TIE.reachFt) reachClear(pa.rig, h, tgt.clone(), sn.w, pb.rig)
      }
    }
    for (const j of this.jaws) {
      if (j.t0 > t) break
      if (t > j.t1 + 0.6) continue
      const w = beatWeight(j.t0, j.t1, t, 0.4, 0.6)
      const p = byId(j.id)
      if (!p || w < 0.01) continue
      const ref = this.jawReferee(p)
      if (!ref) continue
      const B = p.rig.bones
      const off = wrapAngle(Math.atan2(ref.worldX.pos - p.worldX.pos, ref.worldZ.pos - p.worldZ.pos) - p.angle)
      const look = Math.max(-1.3, Math.min(1.3, off)) * w
      this.turnBone(B.chest, this.benchUp3, look * 0.2)
      this.turnBone(B.neck, this.benchUp3, look * 0.35)
      this.turnBone(B.head, this.benchUp3, look * 0.45)
      if (B.stick.scale.x < 0.5) continue
      // the free glove out toward him (never further round than 70 deg off his chest: across his body is a clip)
      const h = p.rig.rightHanded ? 'R' : 'L'
      const ch = this.nfV.setFromMatrixPosition(B.chest.matrixWorld)
      const dir = p.angle + Math.max(-1.2, Math.min(1.2, off))
      const sw = JAW_GESTURE.swingFt * Math.sin(2 * Math.PI * JAW_GESTURE.hz * (t - j.t0))
      const tgt = this.nfV2.set(ch.x + Math.sin(dir) * JAW_GESTURE.outFt, ch.y + JAW_GESTURE.upFt + sw, ch.z + Math.cos(dir) * JAW_GESTURE.outFt)
      reachClear(p.rig, h, tgt.clone(), w, null)
    }
  }

  /**
   * Where a linesman wedges into a scrum: at the middle of the men in it, 2 ft out toward centre ice of the pair
   * nearest that middle (he gets between them from the open side), kept a body's width off every man in it.
   */
  private scrumWedge(sc: Scrum, l: PlayerPose): { x: number; z: number; cx: number; cz: number } | null {
    const ps = [...this.homePoses, ...this.awayPoses].filter((p) => p.rig.visible && p.playerId !== null && sc.ids.includes(p.playerId as string))
    if (ps.length < 2) return null
    const cx = ps.reduce((a, p) => a + p.worldX.pos, 0) / ps.length
    const cz = ps.reduce((a, p) => a + p.worldZ.pos, 0) / ps.length
    let x = cx - Math.sign(cx || 1) * 2.4
    let z = cz
    for (let it = 0; it < 3; it++) {
      for (const p of ps) {
        const dx = x - p.worldX.pos
        const dz = z - p.worldZ.pos
        const d = Math.hypot(dx, dz)
        if (d >= 2.1) continue
        const nx = d > 1e-3 ? dx / d : -Math.sign(cx || 1)
        const nz = d > 1e-3 ? dz / d : 0
        x += nx * (2.1 - d)
        z += nz * (2.1 - d)
      }
    }
    void l
    return { x, z, cx, cz }
  }

  /** The man sent off who is barking at THIS referee now (the nearer referee to him), or null. */
  private jawFor(ref: PlayerPose): PlayerPose | null {
    if (!this.marks) return null
    const t = this.clockPos
    for (const j of this.jaws) {
      if (j.t0 > t) break
      if (t > j.t1 + 0.3) continue
      const p = [...this.homePoses, ...this.awayPoses].find((q) => q.rig.visible && (q.playerId as string | null) === j.id)
      if (p && this.jawReferee(p) === ref) return p
    }
    return null
  }

  /** After a goal, while they celebrate: the end it was scored at (the sign of its x), else null. */
  private goalEndAt(absT: number): number | null {
    for (const g of this.benchGoals) if (absT >= g.t && absT - g.t < GOAL_LAP_WINDOW_S) return Math.sign(normXtoWorld(this.timeline?.sampleAt(g.t)?.puck?.x ?? 0)) || 1
    return null
  }

  /** Seconds since the last goal against `team` while the beaten goalie's moment lasts, else null. */
  private goalAgainstAt(team: 'home' | 'away'): { s: number; kind: GoalieReaction; zSide?: 1 | -1 | undefined } | null {
    // (beaten for good: the same moment, from the horn)
    if (this.horn?.won && this.horn.react && team !== this.horn.won.side && this.clockPos >= this.horn.at) return { s: Math.min(this.clockPos - this.horn.at, GOALIE_REACT_S.out[0]), kind: this.horn.react }
    let best: { s: number; kind: GoalieReaction; zSide?: 1 | -1 | undefined } | null = null
    this.benchGoals.forEach((g, i) => {
      const s = this.clockPos - g.t
      if (g.side !== team && s >= 0 && s < GOALIE_REACT_S.out[1] && !this.hookedAfter(i) && (!best || s < best.s)) best = { s, kind: this.goalieReactions()[i]!, zSide: this.reactSide.get(i) }
    })
    return best
  }
  /** The goal that ended his night: he skates off, so there is no moment at his net (it would hold him there while the backup comes in). */
  private hookedAfter(i: number): boolean {
    this.hooks ??= new Set(this.benchGoals.flatMap((g, k) => (this.nightStream ?? []).some((e) => {
      if (e.type !== 'tacticChange' || e.what !== 'goalie' || e.side === g.side) return false
      const later = playAbsT(e) - g.t
      return later >= 0 && later < 40
    }) ? [k] : []))
    return this.hooks.has(i)
  }
  private hooks: Set<number> | null = null
  /** What the beaten goalie does after each of benchGoals (goalieReact.ts), from where the stream leaves him standing. */
  private goalieReactions(): GoalieReaction[] {
    return (this.reactions ??= reactionsFor(this.benchGoals.map((g) => {
      const q = this.timeline?.sampleAt(g.t + 2.5)
      const p = q && (g.side === 'home' ? q.awayGoalie : q.homeGoalie)
      return { t: g.t, atNet: !!p && Math.abs(NET_X - Math.abs(normXtoWorld(p.x))) < AT_NET_FT.out && Math.abs(normYtoWorld(p.y)) < AT_NET_FT.side }
    })))
  }
  private reactions: GoalieReaction[] | null = null
  /** Which side of his net he comes round to after each of benchGoals: settled when the turn is planned, so the post and the hand on it never change under him. */
  private readonly reactSide = new Map<number, 1 | -1>()

  /** The bottles, back on top of their nets: whoever is drinking takes his off again this frame. */
  private restBottles(): void {
    for (const [i, b] of this.netBottles.entries()) {
      b.position.set((i ? 1 : -1) * (NET_X + NET_BOTTLE.back), NET_BOTTLE.y, 0)
      b.quaternion.identity()
      ;((b.material as THREE.Material).userData.squeeze as { value: number }).value = 0
    }
    if (this.jet) this.jet.visible = false
    for (const g of [this.homeGoaliePose, this.awayGoaliePose]) if (g) this.openFist(g.rig, 0)
  }
  private netBottles: THREE.Mesh[] = []
  private jet: THREE.Mesh | null = null
  /** His blocker fist round a bottle (1) or closed on the stick (0); past 1 it stands open. */
  private openFist(rig: AthleteRig, k: number): void {
    const m = rig.mesh.material
    for (const q of Array.isArray(m) ? m : [m]) if (q.userData.uFist) (q.userData.uFist as { value: number }).value = k
  }

  /** The beaten goalie takes his bottle and drinks (goalie/drink.ts): all of him, the bottle in his hand and the water. */
  private poseDrink(pose: PlayerPose, stand: { x: number; z: number; yaw: number }, shape: Shape, s: number, puck: [number, number, number]): void {
    const i = stand.x >= 0 ? 1 : 0, rig = pose.rig, at = { x: stand.x, z: stand.z, yaw: stand.yaw }
    const foot = toLocal(stand, (i ? 1 : -1) * (NET_X + NET_BOTTLE.back), NET_BOTTLE.y, 0)
    const d = poseDrink(rig, at, shape, s, foot, puck)
    this.openFist(rig, d.open * (1 - 0.12 * d.squeeze))
    const bottle = this.netBottles[i], M = rig.root.matrixWorld
    if (!bottle || !d.bottle) return
    const up = d.bottle.up.transformDirection(M)
    bottle.position.copy(d.bottle.at).applyMatrix4(M).addScaledVector(up, -BOTTLE.grip)
    bottle.quaternion.setFromUnitVectors(this.benchUp3, up)
    ;((bottle.material as THREE.Material).userData.squeeze as { value: number }).value = d.squeeze
    if (!d.jet || !this.jet) return
    const from = d.jet.from.applyMatrix4(M), way = d.jet.to.applyMatrix4(M).sub(from), long = way.length()
    this.jet.visible = true
    this.jet.position.copy(from)
    this.jet.quaternion.setFromUnitVectors(this.benchUp3, way.divideScalar(long))
    this.jet.scale.set(d.jet.on, long, d.jet.on)
  }

  /**
   * After a goal the engine walks the scoring five along their bench (agentSim celebration: GOAL_LINE below) a body
   * 2.6 ft off the boards and 4.2 ft apart - the drawn glove met the bench's only at full stretch, and the five read
   * as one bunch. Moving the engine's line changed its random path (a PP gate and the S1 job-flip gate moved), so
   * the line is DRAWN where it should be instead: each man eased back along the bench by his place in the file
   * (to fileFt apart) and in toward the boards (to laneZ), in over the walk to the bench end, held along it, and
   * out over the dead time after. Dead time only (the puck is at centre); nothing about the play moves.
   */
  private goalLineOffset(team: 'home' | 'away', id: string, tz: number): { dx: number; dz: number } | null {
    const L = GOAL_LINE
    const t = this.clockPos
    const g = this.benchGoals.find((x) => x.side === team && !this.byGoalie(x) && t >= x.t + L.hugS && t < x.t + L.hugS + L.goS + L.tapsS + L.outS)
    if (!g || !this.timeline) return null
    let file = this.goalFiles.get(g.t)
    if (file === undefined) {
      file = this.goalFileOf(g)
      this.goalFiles.set(g.t, file)
    }
    if (!file) return null
    const r = file.rank.get(id)
    if (r === undefined) return null
    const s = t - g.t - L.hugS
    const sm = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k) }
    const w = sm(0, L.goS, s) * (1 - sm(L.goS + L.tapsS, L.goS + L.tapsS + L.outS, s))
    if (w < 1e-3) return null
    const dx = -file.along * (L.fileFt - L.simFileFt) * r * w
    // (only a man already along the boards comes in to the lane)
    const dz = tz > RINK_HALF_W - L.alongBoardsFt ? Math.max(0, L.laneZ - tz) * w : 0
    return { dx, dz }
  }

  /** The scoring line's file for a goal: the scorer first, then by distance to the bench end, as the engine orders it; and which way they go along. */
  private goalFileOf(g: { t: number; side: 'home' | 'away'; scorer?: string }): { rank: Map<string, number>; along: number } | null {
    const L = GOAL_LINE
    const tl = this.timeline
    if (!tl) return null
    // (the way along: their motion while they go along the bench - on the walk to its end they go the other way)
    const a2 = tl.sampleAt(g.t + L.hugS + L.goS + 0.3)
    const b = tl.sampleAt(g.t + L.hugS + L.goS + 2.3)
    if (!a2 || !b) return null
    const ids2 = (g.side === 'home' ? a2.homeIds : a2.awayIds) ?? []
    const pos2 = g.side === 'home' ? a2.home : a2.away
    const idsB = (g.side === 'home' ? b.homeIds : b.awayIds) ?? []
    const posB = g.side === 'home' ? b.home : b.away
    // along: the way the five travel along the bench once there (their mean x motion)
    let mv = 0
    ids2.forEach((id, k) => {
      const kb = idsB.indexOf(id)
      const p0 = pos2[k]
      const p1 = kb >= 0 ? posB[kb] : undefined
      if (p0 && p1) mv += normXtoWorld(p1.x) - normXtoWorld(p0.x)
    })
    const along = mv >= 0 ? 1 : -1
    // the file as it goes along the bench: the man furthest along first (the engine re-sorts it every think on the
    // way there, so the order is read where it is settled)
    const men = ids2.map((id, k) => ({ id: id as string, p: pos2[k] })).filter((m): m is { id: string; p: { x: number; y: number } } => !!m.id && !!m.p)
    men.sort((p, q) => normXtoWorld(q.p.x) * along - normXtoWorld(p.p.x) * along)
    return { rank: new Map(men.map((m, k) => [m.id, k])), along }
  }

  /**
   * A scrum after a freeze (StoppageEvent.scrum): the engine ties the men up in dead time but leaves pairs 3-6 ft
   * apart, out of a glove's reach. Each pair is DRAWN in on each other to SCRUM_PULL.gapFt between their middles
   * (half the closing each), eased in and out with the scrum: dead time, the puck is under the goalie.
   */
  private scrumOffsets(snap: PosSnapshot): Map<string, { dx: number; dz: number }> {
    const out = new Map<string, { dx: number; dz: number }>()
    const sn = this.scrumNow()
    if (!sn || sn.w < 0.01) return out
    const men: Array<{ id: string; side: 'home' | 'away'; x: number; z: number }> = []
    for (const side of ['home', 'away'] as const) {
      const ids = (side === 'home' ? snap.homeIds : snap.awayIds) ?? []
      const pos = side === 'home' ? snap.home : snap.away
      ids.forEach((id, k) => {
        const p = pos[k]
        if (id && p && sn.sc.ids.includes(id as string)) men.push({ id: id as string, side, x: normXtoWorld(p.x), z: normYtoWorld(p.y) })
      })
    }
    const pairs = scrumPairs(men)
    for (const [a, b] of pairs) {
      const ma = men.find((m) => m.id === a)!
      const mb = men.find((m) => m.id === b)!
      const d = Math.hypot(mb.x - ma.x, mb.z - ma.z)
      if (d <= SCRUM_PULL.gapFt || out.has(a)) continue
      const k = (Math.min(d - SCRUM_PULL.gapFt, SCRUM_PULL.maxFt * 2) / 2 / d) * sn.w
      out.set(a, { dx: (mb.x - ma.x) * k, dz: (mb.z - ma.z) * k })
    }
    // (owner, 2026-12-14: "for the scrum I didn't really see anything happen"): each pair surges as one body, one
    // man driving the other back a step and being driven back in turn (a push and a hold, SCRUM_SURGE), so the
    // shove reads from the broadcast camera, not only a glove working on a chest
    if (this.scrumSurge) {
      const t = this.clockPos - sn.sc.t0
      const done = new Set<string>()
      for (const [a, b] of pairs) {
        const key = a < b ? a + '|' + b : b + '|' + a
        if (done.has(key)) continue
        done.add(key)
        const ma = men.find((m) => m.id === a)!
        const mb = men.find((m) => m.id === b)!
        const d = Math.hypot(mb.x - ma.x, mb.z - ma.z) || 1
        // a push-and-hold rather than a sine: quick drive, a hold, back (a smoothstep there and back)
        const ph = ((t * SCRUM_SURGE.hz) % 1 + 1) % 1
        const u = ph < 0.5 ? ph * 2 : 2 - ph * 2
        const s = (u * u * (3 - 2 * u) - 0.5) * 2 * SCRUM_SURGE.ft * sn.w * (key.charCodeAt(0) % 2 ? 1 : -1)
        for (const id of [a, b]) {
          const o = out.get(id) ?? { dx: 0, dz: 0 }
          out.set(id, { dx: o.dx + ((mb.x - ma.x) / d) * s, dz: o.dz + ((mb.z - ma.z) / d) * s })
        }
      }
    }
    return out
  }

  /** The referee a man sent off has his word with: the nearer of the two. */
  private jawReferee(p: PlayerPose): PlayerPose | null {
    let best: PlayerPose | null = null
    let bd = Infinity
    for (const r of this.referees) {
      if (!r.rig.visible) continue
      const d = Math.hypot(r.worldX.pos - p.worldX.pos, r.worldZ.pos - p.worldZ.pos)
      if (d < bd) { bd = d; best = r }
    }
    return best
  }

  /**
   * The stick grip for one skater (gripState.ts), from what the stream says he
   * is doing: the puck on his blade, a pass coming to him, a faceoff, his job,
   * his speed and whether he skates backward. Eased over game time (≈0.3 s), so
   * a grip never pops; a seek snaps it.
   */
  /** How much the carrier is stickhandling now (stickhandle.ts): not a puck he just got, is about to pass or shoot, or dekes with. */
  /** The engine's side-to-side of the carried puck (puckPath.ts), from the stream it was made for; harness ?sway=0 leaves the straight lines. */
  puckCurve = true
  private puckPath: PuckPath | null = null
  private swayAt(id: string, lead: number): ReturnType<PuckPath['at']> {
    return this.puckCurve ? this.puckPath?.at(id, this.clockPos + lead) ?? null : null
  }
  /** The puck and the blade `lead` seconds from now, in his forehand frame, with the sim's puck of now at (x, z). */
  private handled(id: string, lead: number, x: number, z: number, amt: number): Handled {
    const now = this.swayAt(id, 0)
    const then = this.swayAt(id, lead)
    const soon = this.swayAt(id, lead + HANDLE.overS)
    return now && then && soon ? handleSwing(id, this.clockPos + lead, x, z, now, then, soon, amt) : stickhandle(id, this.clockPos + lead, x, z, amt)
  }

  private handleFor(pose: PlayerPose, id: string, dt: number, simDt: number): NonNullable<PlayerPose['handle']> {
    const now = this.clockPos
    let h = pose.handle
    if (!h || h.id !== id || now - h.seen > 0.25 || now < h.seen) h = pose.handle = { id, amt: [0, 0], off: 0, lift: 0, across: 0, since: now, seen: now }
    h.seen = now
    let foe = Infinity
    for (const o of pose.team === 'home' ? this.awayPoses : this.homePoses) {
      if (o.rig.visible && o.mode === 'play' && !o.official) foe = Math.min(foe, Math.hypot(o.worldX.pos - pose.worldX.pos, o.worldZ.pos - pose.worldZ.pos))
    }
    const keeps = (this.timeline?.sampleAt(now + HANDLE.settleS)?.carrier as string | null | undefined) === id && this.choreo?.windupActor(now + HANDLE.settleS) !== id
    const busy = this.fake?.by === id || !!pose.layer?.playing.some((n) => SWING_CLIP.test(n) || n.startsWith('deke_') || !HABIT_CLIP.test(n))
    const on = this.skaterHabits && !pose.rig.goalie && keeps && !busy && now - h.since > HANDLE.gatherS && this.deadAt(now) === null
    const want = on ? wantHandle(Math.hypot(pose.vx, pose.vz), this.habits.get(pose)?.coasting ? 0 : 1, foe) : 0
    if (dt === 0) h.amt = [want, 0]
    else followStep(h.amt, want, HANDLE.easeHl, simDt, 40)
    h.amt[0] = Math.min(1, Math.max(0, h.amt[0]))
    return h
  }

  private gripFor(pose: PlayerPose, dt: number, simDt: number): GripInput {
    const id = pose.playerId as string | null
    const playing = pose.layer?.playing ?? []
    const speedFt = Math.hypot(pose.vx, pose.vz)
    const back = speedFt > 1 ? Math.max(0, -Math.cos(wrapAngle(Math.atan2(pose.vx, pose.vz) - pose.angle))) : 0
    const carrying = id !== null && (id === (this.lastCarrier as string | null) || id === this.windupNow)
    const from = id !== null && !carrying && this.choreo ? this.choreo.incomingPass(id, this.clockPos) : null
    // the baked neutral hold (animCatalog hold_two) while he just skates with both hands on the stick
    // A base hold is ALWAYS on (animCatalog `base`): the carrier's own while the puck is his, else the
    // two-handed skating hold. Every action clip plays over it and fades back out to it; the stick rides in
    // its hands (rideGrip.ts). (It used to be stopped for every action and for a pass coming, and the arms
    // went to the live solve and back each time.)
    if (this.neutralHold && pose.layer && pose.layer.has('hold_two')) {
      // (never on a man with no stick in his hands: a fighter with his gloves off, a linesman. The hold and the
      // fight clips took the upper body from each other every third of a second, the owner's "arms flopping")
      if (pose.rig.bones.stick.scale.x < 0.5) {
        for (const n of ['hold_two', 'hold_carry']) if (playing.includes(n)) pose.layer.stop(n)
      } else {
        const want = this.carryHold && carrying && pose.layer.has('hold_carry') ? 'hold_carry' : 'hold_two'
        // (put down somewhere else in the game, which every replay does twice, he has had both hands on it all along. The hold faded in over
        // an emptied layer: for a third of a second his arms swung free beside a stick that stood in the air)
        if (pose.layer.base !== want) pose.layer.play(want, { settled: dt === 0 && this.holdAtOnce && pose.layer.base === null })
      }
    }
    const target = chooseGrip(
      {
        carrying,
        stickClip: playing.some((n) => SWING_CLIP.test(n) || n === 'stickhandle'),
        faceoff: playing.some((n) => n.startsWith('faceoff_')),
        starting: playing.includes('skate_start'),
        oneHandOk: !(this.neutralHold && pose.layer !== null && pose.layer !== undefined && pose.layer.has('hold_two')),
        receiving: from !== null,
        speedFt,
        backward: back,
        defending: this.possession !== null && this.possession !== pose.team,
        job: id !== null ? this.jobById.get(id) : undefined,
      },
      pose.gripTarget ?? null
    )
    // A read of the play (relaxed ↔ ready ↔ one hand) must hold for a beat before
    // the hands change — the sim's speed and jobs wobble; events (the puck on his
    // blade, a pass to him, a faceoff) change the grip at once.
    const cur = pose.gripTarget ?? null
    if (cur === null || dt === 0 || EVENT_GRIPS.has(target) || EVENT_GRIPS.has(cur)) {
      pose.gripTarget = target
      pose.gripPend = 0
    } else if (target !== cur) {
      pose.gripPend = (pose.gripPend ?? 0) + simDt
      if (pose.gripPend >= GRIP_DWELL_S) {
        pose.gripTarget = target
        pose.gripPend = 0
      }
    } else pose.gripPend = 0
    const tgt = pose.gripTarget!
    // a seek snaps; a paused frame holds; play eases on game time
    if (dt === 0 || !pose.gripW) pose.gripW = blendGrip(null, tgt, 0)
    else if (simDt > 0) pose.gripW = blendGrip(pose.gripW, tgt, simDt)
    let incoming: { x: number; z: number } | null = null
    if (from) {
      // the passer in his own frame (front = (sin a, cos a), left = (cos a, −sin a)), authored left-handed
      const dx = from.x - pose.worldX.pos
      const dz = from.z - pose.worldZ.pos
      const l = Math.hypot(dx, dz) || 1
      const a = pose.angle
      const x = (dx * Math.cos(a) - dz * Math.sin(a)) / l
      incoming = { x: pose.rig.rightHanded ? -x : x, z: (dx * Math.sin(a) + dz * Math.cos(a)) / l }
    }
    // an action clip owns the torso (a shot's wind-up, a check): the grip's waist bend yields to it
    const free = 1 - Math.min(1, pose.layer?.armsWeight() ?? 0)
    const bend = gripBend(pose.gripW) * free
    // W3 S4: the carrier's blade goes to the SIM's puck (it is drawn there,
    // renderAt): in his root frame, authored left-handed. Out of reach (a rig
    // still catching up after a seek or a hop) the carry keeps its own spot.
    let puck: { x: number; z: number } | null = null
    const snap = this.lastSnap
    let deke: GripInput['deke']
    let handle: GripInput['handle']
    let boards: GripInput['boards']
    if (this.boardBattles && pose.netTie && 'wall' in pose.netTie.tie) {
      const b = nearestBoards(pose.worldX.pos, pose.worldZ.pos)
      if (b.dist < 8) {
        const a = pose.angle
        const x = b.nx * Math.cos(a) - b.nz * Math.sin(a)
        boards = { x: pose.rig.rightHanded ? -x : x, z: b.nx * Math.sin(a) + b.nz * Math.cos(a), dist: b.dist }
        const tie = pose.netTie
        // (up × out runs the way of wallSide; the mirror of a right shot turns it about)
        if (tie && 'wall' in tie.tie && pose.wallSide?.tie === tie.tie && tie.w > 0.5) boards.side = pose.wallSide.side * (pose.rig.rightHanded ? 1 : -1)
      }
    }
    if (snap && id !== null && id === (snap.carrier as string | null) && id !== this.windupNow) {
      const dx = normXtoWorld(snap.puck.x) - pose.worldX.pos
      const dz = normYtoWorld(snap.puck.y) - pose.worldZ.pos
      const a = pose.angle
      const x = dx * Math.cos(a) - dz * Math.sin(a)
      const z = dx * Math.sin(a) + dz * Math.cos(a)
      const run = this.attempt
      const approaching = run?.end.finish && id === run.end.shooter && this.clockPos <= run.end.releasePlayT
      if (approaching || Math.hypot(x, z) < CARRY_REACH_FT) {
        // drawn on the forehand side, a little further out, stickhandled (carryDraw)
        const hd = this.handleFor(pose, id, dt, simDt)
        const sh = this.handled(id, HANDLE.leadS, pose.rig.rightHanded ? -x : x, z, hd.amt[0])
        puck = { x: sh.puck.x + sh.blade, z: sh.puck.z }
        // (just got it: the blade goes to the puck where it is seen, not only the puck to the blade)
        const tk = this.taking?.id === id ? this.taking : null
        if (tk) {
          const wx = this.puck.x - pose.worldX.pos, wz = this.puck.z - pose.worldZ.pos
          const gx = (pose.rig.rightHanded ? -1 : 1) * (wx * Math.cos(a) - wz * Math.sin(a)) - puck.x, gz = wx * Math.sin(a) + wz * Math.cos(a) - puck.z
          const g = Math.hypot(gx, gz), k = g > 1e-3 ? takeReach(g, this.clockPos - tk.at, this.pickup?.id === id ? this.pickup.keep : 1) / g : 0
          puck = { x: puck.x + gx * k, z: puck.z + gz * k }
          // (nearer than this the hold cannot lay a stick, and gave up in one picture)
          puck.z = Math.max(puck.z, GAIN.nearFt)
        }
        // (a puck the engine swings is stickhandled as far as it swings, whatever he would do of his own)
        const sw = this.swayAt(id, HANDLE.leadS)
        // (and his hands are the ones that work a puck from the moment he has it: the plain hold cannot reach his backhand side)
        handle = { w: Math.min(1, Math.max(hd.amt[0], sw ? sh.on ?? 0 : 0, this.carryHands ? 0.35 : 0)), lift: sh.lift }
        // (a touch right at his skates: the plain hold lays the blade a stick's length out, past the puck)
        if (tk && this.pickup?.id === id) handle.w = Math.max(handle.w, 1 - this.pickup.keep)
        hd.lift = sh.lift
        hd.off = this.handled(id, 0, pose.rig.rightHanded ? -x : x, z, hd.amt[0]).blade
        hd.across = sh.across
        hd.on = sh.on ?? Math.min(1, hd.amt[0])
        // a deke: the puck makes the move (dekeMove.ts) and the blade carries it there
        const dk = this.dekeMove ? this.dekeProgress(pose) : null
        const touch = run && id === run.end.shooter ? tryHandle(run.end.deke, run.end.releasePlayT - this.clockPos) : null
        if (approaching) {
          // Yield to the recorded pull after the last catch.
          const left = run.end.releasePlayT - this.clockPos
          const carry = approachCarry(left, !!run.end.deke)
          const across = pose.rig.rightHanded ? -x : x
          const rhythm = approachHandle(run.end, left, run.end.releasePlayT - run.start)
          puck = { x: across + (1.65 + rhythm.sweep - across) * carry, z: z + (2.9 - z) * carry }
          deke = { weight: 1, tuck: 0, approach: carry, handle: rhythm }
        } else if (touch?.w) {
          const { w } = touch
          puck = { x: puck.x + (touch.puck.x - puck.x) * w, z: puck.z + (touch.puck.z - puck.z) * w }
          handle = { w: Math.max(handle.w, w), lift: 0 }
          deke = { weight: w, tuck: 0 }
        } else if (dk) {
          const target = dekeTarget(dk.kind, dk.u, puck)
          // (where the puck keeps to the engine's, the blade keeps to the puck)
          const line = DEKE_PUCK.on ? this.dekeLine(pose, normXtoWorld(snap.puck.x)) : 1
          puck = { x: puck.x + (target.puck.x - puck.x) * line, z: puck.z + (target.puck.z - puck.z) * line }
          deke = { weight: target.grip.weight * line, tuck: target.grip.tuck * line }
        }
      }
    }
    // The blade's hold on the puck eases on game time (PUCK_HOLD_TAU): in fast on
    // a reception or a won draw (it lagged the grip blend's 0.3 s, off the puck:
    // VT23), and out over a beat when he loses it - the blade used to jump in one
    // frame from the puck to the carry spot 4 ft out, straight ahead of him (the
    // lance, VT17, 2026-11-05).
    let want = puck ? 1 : 0
    const meet = this.pickup
    if (meet && meet.id === id && id !== this.windupNow && pose.mode === 'play' && pose.rig.gripAxis.L && snap?.carrier === null) {
      const a = pose.angle
      // (where it will be from HIM as he gets it, not where it is on the ice: the blade is there waiting as he comes to it)
      const sb = this.standBack.get(pose)?.s ?? 0
      const dx = this.softCatch ? meet.x - meet.mx + Math.sin(a) * sb : meet.x - pose.worldX.pos
      const dz = this.softCatch ? meet.z - meet.mz + Math.cos(a) * sb : meet.z - pose.worldZ.pos
      const u = Math.min(1, Math.max(0, 1 - (meet.at - this.clockPos) / (this.softCatch ? CATCH.reachS : 0.3)))
      const reach = Math.min(1, Math.max(0, CARRY_REACH_FT - Math.hypot(dx, dz)))
      if (reach > 0) {
        puck = { x: (pose.rig.rightHanded ? -1 : 1) * (dx * Math.cos(a) - dz * Math.sin(a)), z: dx * Math.sin(a) + dz * Math.cos(a) }
        want = reach * u * u * (3 - 2 * u)
        // (with the hands that work a puck: the plain hold lays the blade a stick's length out, 2.5 ft past where the puck comes to him)
        if (this.carryHands && this.softCatch) handle = { w: 0.35, lift: 0 }
      }
    }
    if (dt === 0) pose.puckW = want
    else if (simDt > 0) {
      const cur = pose.puckW ?? 0
      const k = 1 - Math.exp(-simDt / (want > cur ? PUCK_HOLD_TAU.in : PUCK_HOLD_TAU.out))
      pose.puckW = cur + (want - cur) * k
      if (pose.puckW < 0.01) pose.puckW = 0
    }
    if (puck) pose.puckLast = puck
    else if ((pose.puckW ?? 0) > 0 && pose.puckLast) puck = pose.puckLast
    else pose.puckLast = null
    let puckW = puck ? pose.puckW ?? 0 : 0
    // net front (netFront.ts): a tie-up's blade (the defender's on the forward's stick, the forward's on the ice
    // in front for the tip) and a rebound's jab at the loose puck - only while the puck is not his
    if (!puck && this.netFront && snap && id !== null && id !== this.windupNow && pose.mode === 'play') {
      const t = this.netBlade(pose, snap)
      if (t) {
        const dx = t.x - pose.worldX.pos
        const dz = t.z - pose.worldZ.pos
        const a = pose.angle
        const x = dx * Math.cos(a) - dz * Math.sin(a)
        const z = dx * Math.sin(a) + dz * Math.cos(a)
        const margin = CARRY_REACH_FT - Math.hypot(x, z)
        if (margin > 0) {
          puck = { x: pose.rig.rightHanded ? -x : x, z }
          puckW = t.w * (pose.rig.gripAxis.L ? Math.min(1, margin / 1.5) : 1)
          // A tie target can pass behind him as he turns. Let the normal
          // hold take over before the shaft folds upright through his body.
          // This is only the contest for position, never a carried puck.
          if (pose.netTie) puckW *= smoothstep01(-0.5, 2, z)
        }
      }
    }
    // a faceoff (faceoffPose.ts): the blade over the dot, or on the ice in front of the man he is lined up with
    let lowDown = 0
    let seat: GripInput['seat']
    const fb = this.faceoffBlade(pose)
    if (!fb) pose.foTrim = null
    else {
      // the hold gives way to his arms' reach and his own chest, and the drawn blade ends up short of the spot or past
      // it: aimed off by as much, so it lies where it should (learned while he is set, kept through the draw)
      const trim = (pose.foTrim ??= { x: 0, z: 0 })
      const at = this.clockPos < (this.foNow?.t ?? 0) && fb.w > 0.5 && dt > 0 ? pose.rig.bladeWorld() : null
      if (at) {
        const g = 1 - Math.exp(-dt / 0.12)
        trim.x = Math.max(-1.6, Math.min(1.6, trim.x + (fb.x - at.x) * g))
        trim.z = Math.max(-1.6, Math.min(1.6, trim.z + (fb.z - at.z) * g))
      }
      fb.x += trim.x
      fb.z += trim.z
      lowDown = fb.low
      seat = fb.seat
      if (!puck || puckW < fb.w) {
        const dx = fb.x - pose.worldX.pos
        const dz = fb.z - pose.worldZ.pos
        const a = pose.angle
        const x = dx * Math.cos(a) - dz * Math.sin(a)
        const z = dx * Math.sin(a) + dz * Math.cos(a)
        // (the puck coming onto the winner's blade takes it over from the stance as the stance lets go)
        const k = puck ? fb.w * (1 - puckW) : 1
        const fx = pose.rig.rightHanded ? -x : x
        puck = puck ? { x: puck.x + (fx - puck.x) * k, z: puck.z + (z - puck.z) * k } : { x: fx, z }
        puckW = Math.max(puckW, fb.w)
      }
    }
    // (a shooter / passer in his swing keeps the puck on his blade too: the
    // stickhandle loop fading out under the swing must not throw his stick out
    // in front of him at full weight - the lance on the wind-up)
    // (the loop's own stick stays out while the blade holds a puck, the one he
    // is letting go of included: at its full weight it swept the stick across
    // and out ahead of him the frame he lost the puck)
    if (pose.layer) pose.layer.puckHold = puck || (id !== null && id === this.windupNow) ? 1 : 0
    return { w: pose.gripW, dt, incoming, armSwing: this.coreShare(pose) > 0.5 ? this.core.beat(pose.rig) : Math.sin(pose.stridePhase), bend, free, puck, puckW, ...(boards ? { boards } : {}), ...(deke ? { deke } : {}), ...(handle && !deke ? { handle } : {}), ...(lowDown > 0 ? { lowDown } : {}), ...(seat ? { seat } : {}) }
  }

  /**
   * A loose puck closing on the blade of the man a pass is going to: his
   * (on-ice) blade and how far to draw the puck onto it (0..1, by proximity:
   * nothing at CATCH_FT, all of it at the blade).
   */
  /** A loose puck in the last moment before somebody has it: how far it is drawn towards his blade (CATCH). */
  private catchPull(px: number, pz: number, t: number): { x: number; z: number } | null {
    const m = this.pickup
    if (!this.softCatch || !m || t < m.at - CATCH.easeS || t > m.at) return null
    const pose = this.allPoses().find((p) => p.playerId === m.id && p.rig.visible && !p.rig.goalie)
    const b = pose ? this.bladePoint(pose) : null
    if (!b) return null
    const dx = b.x - px, dz = b.z - pz, d = Math.hypot(dx, dz)
    // (at a blue line, or a goal line by the net, the sim's puck says where it is)
    const line = Math.min(Math.abs(Math.abs(px) - 25), Math.max(Math.abs(89 - Math.abs(px)), Math.abs(pz) - 7))
    const k = smoothstep01(0, 1, 1 - (m.at - t) / CATCH.easeS) * Math.max(0, Math.min(1, (line - 1) / 2)) * Math.min(1, CATCH.pullFt / (d || 1)) * m.keep
    return { x: dx * k, z: dz * k }
  }

  private catchBlade(px: number, pz: number, t: number): { x: number; z: number; k: number } | null {
    if (!this.choreo) return null
    let best: { x: number; z: number; k: number } | null = null
    for (const p of this.allPoses()) {
      const id = p.playerId as string | null
      if (id === null || !p.rig.visible || p.mode !== 'play' || p.rig.goalie) continue
      if (this.choreo.incomingPass(id, t) === null) continue
      const b = this.bladePoint(p)
      if (!b) continue
      const d = Math.hypot(b.x - px, b.z - pz)
      if (d >= CATCH_FT) continue
      const u = Math.min(1, (CATCH_FT - d) / (CATCH_FT - 2.5))
      const k = u * u * (3 - 2 * u)
      if (!best || k > best.k) best = { x: b.x, z: b.z, k }
    }
    return best
  }

  /** The man with the puck and ice in front of him digs (carrierRush.ts; harness ?rush=0). */
  rushing = true
  private readonly rushes = new WeakMap<PlayerPose, Rush>()
  private stepRushOf(pose: PlayerPose, free: boolean, simDt: number, cut: boolean): void {
    const id = pose.playerId as string | null, has = this.rushing && id !== null && id === this.lastCarrier && id !== this.windupNow
    let st = this.rushes.get(pose)
    if (!st) { if (!has) return; this.rushes.set(pose, (st = newRush())) }
    if (!has && st.w[0] < 0.001) { this.rushes.delete(pose); return }
    const x = pose.worldX.pos, z = pose.worldZ.pos, v = Math.hypot(pose.vx, pose.vz), ux = pose.vx / (v || 1), uz = pose.vz / (v || 1)
    let frontFt = 99, wallFt = 0, laterFt = 0, bend = 0
    const can = has && free && this.soon.carrier === id && v > RUSH.speedFt[0] && ux * Math.sin(pose.angle) + uz * Math.cos(pose.angle) > 0.5
    if (can) {
      for (const o of pose.team === 'home' ? this.awayPoses : this.homePoses) {
        if (!o.rig.visible || o.mode !== 'play' || o.official) continue
        const dx = o.worldX.pos - x, dz = o.worldZ.pos - z, d = Math.hypot(dx, dz)
        if (dx * ux + dz * uz > RUSH.ahead * d) frontFt = Math.min(frontFt, d)
      }
      wallFt = Math.min(ux ? (Math.sign(ux) * 98 - x) / ux : 99, uz ? (Math.sign(uz) * 41 - z) / uz : 99)
      const s = this.timeline?.sampleAt(this.clockPos + RUSH.aheadS), h = s?.homeIds?.indexOf(pose.playerId!) ?? -1
      const p = h >= 0 ? s?.home[h] : s?.away[s.awayIds?.indexOf(pose.playerId!) ?? -1]
      if (p) {
        const dx = normXtoWorld(p.x) - x, dz = normYtoWorld(p.y) - z
        laterFt = Math.hypot(dx, dz) / RUSH.aheadS
        bend = Math.abs(Math.atan2(dx * uz - dz * ux, dx * ux + dz * uz))
      }
    }
    stepRush(st, { can, speedFt: v, laterFt, bend, frontFt, wallFt }, cut ? 0 : simDt)
  }
  /** Beside the man with the puck on slow feet he turns to it (pressStick.ts TURN_IN; harness ?turnin=0). */
  turningIn = true
  private readonly turns = new WeakMap<PlayerPose, TurnIn>()
  private turnIn(pose: PlayerPose, a: number, puckWx: number, puckWz: number, simDt: number): number {
    const his = this.lastCarrier === null ? undefined : this.allPoses().find((p) => p.playerId === this.lastCarrier)
    let st = this.turns.get(pose)
    if (!st) {
      if (!his || his.team === pose.team) return 0
      this.turns.set(pose, (st = newTurnIn()))
    }
    const x = pose.worldX.pos, z = pose.worldZ.pos
    const can = !!his && his.team !== pose.team && his.rig.visible && !his.rig.goalie && pose.mode === 'play' && !pose.rig.goalie && !pose.official && !pose.netTie && !pose.faceOverride
      && pose.playerId !== null && this.soon.carrier !== pose.playerId && this.deadAt(this.clockPos) === null && !pose.layer?.playing.some((n) => SWING_CLIP.test(n) || /hit|check|bump|stagger|fall|get_?up/.test(n))
    return stepTurnIn(st, { can, manFt: his ? Math.hypot(his.worldX.pos - x, his.worldZ.pos - z) : 99, speedFt: Math.hypot(pose.vx, pose.vz), off: wrapAngle(Math.atan2(puckWx - x, puckWz - z) - a), later: () => {
      const s = this.timeline?.sampleAt(this.clockPos + TURN_IN.way[2]), h = s?.homeIds?.indexOf(pose.playerId!) ?? -1
      const f = h >= 0 ? s?.homeFacing?.[h] : s?.awayFacing?.[s.awayIds?.indexOf(pose.playerId!) ?? -1]
      return f === undefined ? 0 : wrapAngle(Math.atan2(Math.cos(f), Math.sin(f)) - a)
    } }, simDt)
  }
  /**
   * A carrier whose sim puck sits dead ahead or across on his backhand side
   * opens his shoulders to it (a yaw toward his backhand, render only), so the
   * puck - and his blade on it - is on his forehand side: with carryDraw's
   * shift this keeps the stick across his body, never straight out (the lance).
   * Returns the yaw to add (rad) to a facing target `a`.
   */
  private carrierOpen(pose: PlayerPose, a: number): number {
    const id = pose.playerId as string | null
    const snap = this.lastSnap
    if (!snap || id === null || id !== (snap.carrier as string | null) || id === this.windupNow) return 0
    const dx = normXtoWorld(snap.puck.x) - pose.worldX.pos
    const dz = normYtoWorld(snap.puck.y) - pose.worldZ.pos
    const x = (dx * Math.cos(a) - dz * Math.sin(a)) * (pose.rig.rightHanded ? -1 : 1)
    const z = dx * Math.sin(a) + dz * Math.cos(a)
    const d = Math.hypot(x, z)
    if (d < 0.8 || d > CARRY_REACH_FT) return 0
    // the bearing he wants it at (carryDraw moves it up to ~0.75 ft across on its own) vs where it is
    const want = Math.asin(Math.min(1, Math.max(0, CARRY_OPEN_FORE - 0.75) / d))
    const have = Math.atan2(x, z)
    if (have >= want) return 0
    // a puck beside or behind him (protecting it on the wall): he turns to it
    const th = Math.min(z < 1.5 ? CARRY_TURN_MAX : CARRY_OPEN_MAX, want - have)
    return pose.rig.rightHanded ? th : -th
  }

  /** goalie/night.ts: what each goalie does all game, planned when the first frame needs it (`&goaliemotion=0` = the old goalie). */
  private nights: { home: Night; away: Night } | null = null
  private nightStream: GameStream | null = null
  private readonly nightsOn = typeof location === 'undefined' || new URLSearchParams(location.search).get('goaliemotion') !== '0'
  private goalieIdOf(side: 'home' | 'away'): string {
    for (const e of this.nightStream ?? []) if (e.type === 'frame') return (side === 'home' ? e.homeGoalie : e.awayGoalie).player as string
    return side
  }
  private nightOf(team: 'home' | 'away'): Night | null {
    if (!this.nightsOn || !this.nightStream || !this.timeline) return null
    if (!this.nights) {
      const stream = this.nightStream
      const plan = (side: 'home' | 'away'): Night => {
        const ids = new Set<string>()
        for (const e of stream) if (e.type === 'frame') { ids.add((side === 'home' ? e.homeGoalie : e.awayGoalie).player as string); for (const m of side === 'home' ? e.home : e.away) ids.add(m.player as string) }
        return planNight({
          stream, side, id: this.goalieIdOf(side), mine: (id) => ids.has(id), dead: this.deadTimes,
          turnAfter: (t, yaw, x, z) => {
            const i = this.dejectedGoalie ? this.benchGoals.findIndex((g) => g.side !== side && Math.abs(g.t - t) < 0.01) : -1
            if (i < 0 || this.hookedAfter(i)) return null
            const kind = this.goalieReactions()[i]!
            this.reactSide.set(i, z >= 0 ? 1 : -1)
            if (kind === 'bottle') {
              const to = drinkStand(x >= 0 ? 1 : -1, NET_X, NET_BOTTLE.back, yaw)
              return { yaw: to.yaw, at: { x: to.x, z: to.z }, from: DRINK_S.turn, take: DRINK_S.take, to: DRINK_S.back, ...(x < 0 ? { out: DRINK_OUT } : {}) }
            }
            if (kind === 'post') { const to = postStand({ x, z, yaw }); return { yaw: to.yaw, at: { x: to.x, z: to.z }, ...GOALIE_TURN_S } }
            return { yaw: beatenTurn(kind, { x, z, yaw }), ...GOALIE_TURN_S, ...(kind === 'circle' ? { loop: LOOP } : {}) }
          },
        })
      }
      this.nights = { home: plan('home'), away: plan('away') }
    }
    return this.nights[team]
  }

  /** A goalie in the scenes after a game: where his path has him, or out of the picture. */
  private poseAfter(pose: PlayerPose): true {
    const part = this.pre!.partAt(this.clockPos), g = part.act?.goalie?.[pose.team]?.(this.clockPos + this.pre!.show.secs - part.from)
    pose.rig.visible = !!g
    if (!g) return true
    pose.worldX = snapSpring(g.at.x)
    pose.worldZ = snapSpring(g.at.z)
    pose.angle = g.at.yaw
    pose.goalieLook = 0
    poseGoalie(pose.rig, { ...g.at, shape: g.shape, puck: [0, 4, 12] })
    pose.labelOn = false
    return true
  }
  /** The planned goalie on his bones. False = this rig has no plan (the old way draws him). */
  private poseNight(pose: PlayerPose, puck: { x: number; y: number; z: number }, simDt: number): boolean {
    if (this.attempt && this.lastSnap) {
      const { end } = this.attempt
      const resting = end.side === pose.team
      const p = pose.team === 'home' ? this.lastSnap.homeGoalie : this.lastSnap.awayGoalie
      const x = resting ? BENCH_CX[pose.team] * .46 : normXtoWorld(p.x)
      const s = this.clockPos - this.attempt.impact
      const reach = end.result === 'saved' && end.finish !== 'fiveHole' ? smooth01(Math.max(0, Math.min(1, 1 + s / .55))) * smooth01(Math.max(0, Math.min(1, 1 - s / .85))) : 0
      const z = resting ? BENCH_Z : normYtoWorld(p.y) - Math.sign(end.target.y) * reach * (end.goalieRead === 'bite' ? 2.6 : 1.55)
      const yaw = resting ? Math.PI : -end.attack * Math.PI / 2
      pose.worldX = snapSpring(x)
      pose.worldZ = snapSpring(z)
      pose.angle = yaw
      pose.rig.visible = true
      pose.labelOn = !resting
      const shape = tryShape(this.attempt, this.clockPos, resting, this.attempt === this.tries.at(-1))
      poseGoalie(pose.rig, { x, z, yaw, shape, puck: [0, 0, 8] })
      return true
    }
    if (this.pre?.show.after) return this.poseAfter(pose)
    const show = this.pre?.night(pose.team, this.clockPos)
    const n = show?.night ?? this.nightOf(pose.team)
    if (!n) return false
    const { stand: planned, shape: planShape } = nightAt(n, show?.t ?? this.clockPos)
    const ga = this.dejectedGoalie && !show ? this.goalAgainstAt(pose.team) : null
    const { stand, shape } = this.afterPlay(pose.team, planned, planShape, ga)
    pose.worldX = snapSpring(stand.x)
    pose.worldZ = snapSpring(stand.z)
    pose.angle = stand.yaw
    pose.goalieLook = 0
    // (gone when he is at his bench door: a pulled goalie is seen all the way there, and the backup all the way in)
    pose.rig.visible = Math.abs(stand.x) > 45 || Math.abs(stand.z) < 34
    if (!pose.rig.visible) return true
    const { eyes, at: sees } = eyesOn(pose.eyes, puck, toLocal(stand, puck.x, puck.y, puck.z), simDt)
    pose.eyes = eyes
    if (ga?.kind === 'bottle') this.poseDrink(pose, stand, shape, ga.s, sees)
    else poseGoalie(pose.rig, { x: stand.x, z: stand.z, yaw: stand.yaw, shape, puck: sees })
    pose.labelY = shape.hip[1] + 3.6
    pose.labelOn = true
    return true
  }
  /**
   * The play is over for him: beaten he straightens up or bends over his pads; the winner of the game stands up and glides out
   * to his men (hornLook.ts has his place), turned a little their way, a glove for each as they come.
   */
  private afterPlay<S extends { x: number; z: number; yaw: number }>(team: 'home' | 'away', stand: S, shape: Shape, ga: { s: number; kind: GoalieReaction; zSide?: 1 | -1 | undefined } | null): { stand: S; shape: Shape } {
    const h = this.horn, u = h ? this.clockPos - h.at : -1
    if (h?.won && !h.won.scorer && h.won.side === team && u >= 0) {
      const w = (this.winnerWay ??= this.planWinner(team, h.at, stand))
      const g = this.timeline?.sampleAt(this.clockPos)?.[team === 'home' ? 'homeGoalie' : 'awayGoalie']
      const k = rise((u - WINNER.turn[0]) / (WINNER.turn[1] - WINNER.turn[0]))
      const at = { ...stand, yaw: stand.yaw + wrapAngle(w.yaw - stand.yaw) * k }
      if (g) { at.x += (normXtoWorld(g.x) - stand.x) * k; at.z += (normYtoWorld(g.y) - stand.z) * k }
      return { stand: at, shape: winner(shape, u, w.taps) }
    }
    const own = !ga && !h?.won ? this.goalieScored() : null
    if (own?.side === team) {
      // a glove for each of his men as they come to him, once his arms are down
      const at = own.t + CHEER_S.down - 0.7, s = this.clockPos - at
      if (this.scoredWay?.t !== own.t) this.scoredWay = { t: own.t, ...this.planWinner(team, at, stand, GOALIE_GOAL_S - CHEER_S.down) }
      const way = this.scoredWay, k = rise(s / 1.6) * (1 - rise((this.clockPos - own.t - GOALIE_GOAL_S + 1.5) / 1.4))
      if (k <= 0) return { stand, shape }
      return { stand: { ...stand, yaw: stand.yaw + wrapAngle(way.yaw - stand.yaw) * k }, shape: blend(shape, winner(shape, s, way.taps), k) }
    }
    if (!ga) return { stand, shape }
    const p = goalieReactPose(ga.kind, ga.s)
    // (at the last horn there is no plan of his night left to turn his feet)
    const turned = h?.won && u >= 0 ? { ...stand, yaw: stand.yaw + beatenTurn(ga.kind, stand) * p.bodyTurn } : stand
    return { stand: turned, shape: beatenShape(shape, ga.kind, ga.s, turned, ga.zSide) }
  }
  private scoredWay: { t: number; yaw: number; taps: Tap[] } | null = null
  private winnerWay: { yaw: number; taps: Tap[] } | null = null
  /** Which way he faces and when each of his men has come to him, from the walk itself. */
  private planWinner(team: 'home' | 'away', at: number, stand: { x: number; z: number }, secs: number = FINAL.secs): { yaw: number; taps: Tap[] } {
    const men = new Map<number, { came: number; x: number; z: number }>(), dt = 0.1, up = stand.x < 0 ? Math.PI / 2 : -Math.PI / 2
    let was: PosSnapshot | null = null, him = { x: stand.x, z: stand.z }
    for (let u = 1; u <= secs - 0.1; u += dt) {
      const s = this.timeline?.sampleAt(at + u)
      if (!s) break
      const g = team === 'home' ? s.homeGoalie : s.awayGoalie
      him = { x: normXtoWorld(g.x), z: normYtoWorld(g.y) }
      s[team].forEach((p, i) => {
        const x = normXtoWorld(p.x), z = normYtoWorld(p.y), b = was?.[team][i]
        const v = b ? Math.hypot(x - normXtoWorld(b.x), z - normYtoWorld(b.y)) / dt : 99
        if (!men.has(i) && Math.hypot(x - him.x, z - him.z) < WINNER.near && v < WINNER.slow) men.set(i, { came: u, x, z })
        const m = men.get(i)
        if (m && u < 7) { m.x = x; m.z = z }
      })
      was = s
    }
    const off = (m: { x: number; z: number }): number => wrapAngle(Math.atan2(m.x - him.x, m.z - him.z) - up)
    const all = [...men.values()], mid = all.length ? all.reduce((n, m) => n + off(m), 0) / all.length : 0
    const yaw = up + Math.max(-WINNER.most, Math.min(WINNER.most, mid))
    return { yaw, taps: tapsFor(all.map((m) => ({ came: m.came, yaw: wrapAngle(off(m) + up - yaw) })), secs - 1) }
  }
  /** The puck in a goalie's glove right now (world), or null. */
  private goalieHas(): boolean {
    return (['home', 'away'] as const).some((q) => this.nights?.[q]?.holds.some((h) => this.clockPos >= h.seen && this.clockPos <= h.to))
  }

  private gloveHolds(): THREE.Vector3 | null {
    for (const g of [this.homeGoaliePose, this.awayGoaliePose]) {
      const n = g && this.nights?.[g.team]
      if (n && g.rig.visible && holdsAt(n, this.clockPos)) return gloveMiddle(g.rig, new THREE.Vector3())
    }
    return null
  }

  private updateGoaliePose(
    pose: PlayerPose,
    nx: number,
    ny: number,
    puck: { x: number; y: number },
    dt: number,
    simDt: number,
    simFacing?: number
  ): void {
    // (the puck as it is drawn: the sim's lies where the whistle left it until the faceoff, and he looked there while the linesman dropped it)
    if (this.poseNight(pose, { x: this.puck.x, y: this.puckMesh.position.y, z: this.puck.z }, simDt)) return
    const wx = normXtoWorld(nx)
    const wz = normYtoWorld(ny)
    if (dt > 0) {
      pose.worldX = springStep(pose.worldX, wx, dt, PLAYER_FOLLOW_HL)
      pose.worldZ = springStep(pose.worldZ, wz, dt, PLAYER_FOLLOW_HL)
      // goalie locomotion (owner imports) reads the travel direction and speed (game ft/s)
      const pb = simDt > 0 ? simDt / dt : 1
      pose.vx = pose.worldX.vel / pb
      pose.vz = pose.worldZ.vel / pb
    } else this.putDown(pose, wx, wz)
    // A goalie called off sits at the bench position: hide him there (the extra attacker is already in the skater array).
    // On his way he is drawn (he used to vanish at 45 ft, out on the ice).
    pose.rig.visible = Math.abs(wx) > 45 || Math.abs(wz) < 34

    // Face puck — clamped turn rate (goalies can turn faster than skaters)
    const pWx = normXtoWorld(puck.x)
    const pWz = normYtoWorld(puck.y)
    const dx = pWx - pose.worldX.pos
    const dz = pWz - pose.worldZ.pos
    // (the sim's own chest facing when the stream has one: with the puck behind
    // his goal line he stays turned to the ice in front of him, on his post -
    // "he must not turn his back to the play" - and the head does the looking)
    const want = simFacing !== undefined ? Math.atan2(Math.cos(simFacing), Math.sin(simFacing)) : Math.atan2(dx, dz)
    if ((simFacing !== undefined || dx * dx + dz * dz > 0.1) && dt > 0) {
      pose.angle = clampTurnRate(pose.angle, want, dt, MAX_TURN_RATE_RAD_PER_SEC * 1.5)
    } else if (dt === 0) {
      pose.angle = want
    }
    // the look over the shoulder: how far the puck is off his chest's facing
    const off = wrapAngle(Math.atan2(dx, dz) - pose.angle)
    const lookRaw = simFacing !== undefined && Math.abs(off) > 0.35 ? Math.max(-1.3, Math.min(1.3, off)) : 0
    pose.goalieLook = dt > 0 ? (pose.goalieLook ?? 0) + (lookRaw - (pose.goalieLook ?? 0)) * (1 - Math.exp(-dt / 0.12)) : lookRaw

    pose.animTime += simDt
    const wantDown = pose.butterflyTimer > 0 ? 1 : 0
    pose.butterflyTimer = Math.max(0, pose.butterflyTimer - simDt)
    // drop fast, recover slower
    if (dt === 0) pose.butterfly = wantDown
    else if (simDt > 0) pose.butterfly = emaStep(pose.butterfly, wantDown, simDt, wantDown ? 0.06 : 0.22)

    const body = goaliePose(pose.butterfly)
    pose.layer?.update(simDt)
    pose.rig.apply(pose.worldX.pos, pose.worldZ.pos, pose.angle, body, { mode: 'carry' }, pose.overlay)
    if (Math.abs(pose.goalieLook ?? 0) > 0.02 && pose.rig.visible) {
      // head and neck turn to the puck over his shoulder, on top of whatever clip is on the bones
      pose.rig.root.updateMatrixWorld(true)
      this.turnBone(pose.rig.bones.neck, this.benchUp3, pose.goalieLook! * 0.45)
      this.turnBone(pose.rig.bones.head, this.benchUp3, pose.goalieLook! * 0.55)
    }
    this.inertialize(pose, dt)

    pose.labelY = body.hipHeight + 3.6
    pose.labelOn = true
  }

  // ── Event cues ────────────────────────────────────────────────────────────

  private updateCues(absT: number, dt: number): void {
    const upTo = this.horn ? Math.min(absT, this.horn.at) : absT
    if (upTo > this.lastEvaluatedClock) {
      for (const cue of this.cues) {
        if (cue.absT > this.lastEvaluatedClock && cue.absT <= upTo) this.activateCue(cue)
      }
    }
    this.lastEvaluatedClock = absT

    // cue lifetimes are GAME seconds (a replay at 0.6× plays them slower, like the picture)
    const cueDt = this.playing ? dt * this.speed * this.pace : 0
    this.activeCues = this.activeCues.filter((ac) => {
      ac.elapsed += cueDt
      return ac.elapsed < this.cueLifetime(ac.cue.kind)
    })
    if (this.goalSeq) {
      this.goalSeq.t = absT - this.goalSeq.at
      if (this.goalSeq.t >= GOAL_SEQ.end || this.goalSeq.t < 0) this.goalSeq = null
    }
    if (this.celebration) {
      this.celebration.elapsed += cueDt
      if (this.celebration.elapsed >= GOAL_CUE_S) this.celebration = null
    }

    // Goal lights: red wash + lamp strobe
    this.arena.setGoalLamp(0, 0, 0, 0)
    for (const gl of this.goalLights) {
      if (gl.timer > 0) {
        gl.timer -= cueDt
        const k = Math.max(0, gl.timer / 3)
        const strobe = 0.6 + 0.4 * Math.sin(this.wallTime * 14)
        // (on a replay the lamp still flashes, but its light must not paint the ice and the goalie pink: the camera is right there)
        gl.light.intensity = k * GOAL_LIGHT * (this.replayCam ? GOAL_LIGHT_REPLAY : 1) * strobe
        if (gl.lamp) gl.lamp.emissiveIntensity = k > 0 ? 7 * strobe : 0
        this.arena.setGoalLamp(gl.light.position.x, gl.light.position.y, 0, Math.min(1, k * 1.6) * strobe * (this.replayCam ? 0.3 : 1))
      } else {
        gl.light.intensity = 0
        if (gl.lamp) gl.lamp.emissiveIntensity = 0
      }
    }
  }

  private cueLifetime(kind: string): number {
    switch (kind) {
      case 'goal': return GOAL_CUE_S
      case 'save': return 0.6
      case 'hit': return 0.5
      default: return 0.35
    }
  }

  private activateCue(cue: EventCue): void {
    this.activeCues.push({ cue, elapsed: 0 })

    if (cue.kind === 'goal') {
      // cue.nx < 0 → left net, nx > 0 → right net
      const side = cue.nx < 0 ? 'left' : 'right'
      const gl = this.goalLights.find((g) => g.side === side)
      if (gl) gl.timer = 3
      if (!this.choreo) this.setPoseEffect(cue.actorId, 'arms', 2.4)
      this.sinceGoal = 0
      const by = this.labels[cue.actorId]
      this.goalBy = by ? { name: by.lastName, ...(by.number !== undefined ? { number: by.number } : {}) } : null
      // Frame the spot the goal went in from, pulled toward the slot so the
      // net and the celebration both stay in shot. Fixed for the whole cue.
      const gx = normXtoWorld(cue.nx)
      const gz = normYtoWorld(cue.ny)
      const netX = Math.sign(gx || 1) * NET_X
      this.celebration = { elapsed: 0, x: gx + (netX - gx) * 0.35, z: gz * 0.6 }
      const scorer = this.allPoses().find((p) => p.playerId === cue.actorId)
      if (scorer) this.goalSide = this.homePoses.includes(scorer) || scorer === this.homeGoaliePose ? 'home' : 'away'
      if (scorer) {
        const goal = this.benchGoals.find(g => g.t === cue.absT)
        // (a goalie's goal: they all go to him in the stream itself, and goalie/shoots.ts has his arms)
        this.gather = scorer.rig.goalie ? null : new GoalGather(cue.actorId, this.choreo?.goalEnergy(cue.absT) ?? 1, goal?.passer, previousReaction(this.benchGoals, goal ? this.benchGoals.indexOf(goal) : -1, cue.actorId))
        this.goalSeq = { t: 0, at: cue.absT, scorer: cue.actorId, side: this.goalSide, phase: 'hold' }
        // (the wide shot afterwards is on him and them, not on the puck 180 ft away)
        if (scorer.rig.goalie) this.goalSeq.group = [cue.actorId, ...(this.goalSide === 'home' ? this.homePoses : this.awayPoses).flatMap((p) => (p.playerId ? [p.playerId as string] : []))]
      }
    } else if (this.choreo) {
      // authored clips (shots, saves, hits) are started by the choreographer
    } else if (cue.kind === 'save') {
      this.setGoalieEffect(cue.actorId, cue.nx, 0.55)
    } else if (cue.kind === 'hit') {
      this.setPoseEffect(cue.actorId, 'stagger', 0.5)
      this.crowdReactHit(normXtoWorld(cue.nx), normYtoWorld(cue.ny), 0.5)
    } else if (cue.kind === 'shot') {
      this.setPoseEffect(cue.actorId, 'shot', 0)
    }
  }

  private setPoseEffect(actorId: string, kind: 'arms' | 'stagger' | 'shot', duration: number): void {
    for (const p of [...this.homePoses, ...this.awayPoses]) {
      if (p.playerId === actorId) {
        if (kind === 'arms') p.armsTimer = duration
        else if (kind === 'stagger') p.staggerTimer = duration
        else p.shotTimer = 0
        return
      }
    }
  }

  private setGoalieEffect(actorId: string, nx: number, duration: number): void {
    for (const p of [this.homeGoaliePose, this.awayGoaliePose]) {
      if (p && p.playerId === actorId) {
        p.butterflyTimer = duration
        return
      }
    }
    // Fallback: the goalie in the net nearest the save position
    const g = nx < 0 ? this.homeGoaliePose : this.awayGoaliePose
    const other = g === this.homeGoaliePose ? this.awayGoaliePose : this.homeGoaliePose
    const pick = g && Math.sign(g.worldX.pos) === Math.sign(nx) ? g : other
    if (pick) pick.butterflyTimer = duration
  }

  // ── Camera ────────────────────────────────────────────────────────────────

  /** The wide camera after the horn: on for a moment the way it was going, then still. */
  private holdWide(): boolean {
    const w = this.camWas
    if (!w || !this.horn) return false
    this.hold ??= { at: { px: w.p[0]!, py: w.p[1]!, pz: w.p[2]!, lx: w.p[3]!, ly: w.p[4]!, lz: w.p[5]!, fov: w.p[6]! }, v: w.v }
    const k = HORN.still * (1 - Math.exp(-(this.clockPos - this.horn.at) / HORN.still))
    const { at, v } = this.hold
    const pose: CamPose = { px: at.px + v[0]! * k, py: at.py + v[1]! * k, pz: at.pz + v[2]! * k, lx: at.lx + v[3]! * k, ly: at.ly + v[4]! * k, lz: at.lz + v[5]! * k, fov: at.fov + v[6]! * k }
    this.syncSprings(pose)
    this.applyPose(pose)
    return true
  }
  private updateCamera(dt: number): void {
    if (dt > 0) {
      const c = this.camera.position
      const p = [c.x, c.y, c.z, this.camLook.x, this.camLook.y, this.camLook.z, this.camera.fov]
      const was = this.camWas?.p
      const v = p.map((q, i) => (was ? (q - was[i]!) / dt : 0))
      // (a cut is not a move)
      this.camWas = { p, v: v.some((q) => Math.abs(q) > 90) ? v.map(() => 0) : v }
    }
    const nearPlane = this.camPreset === 'helmet' || (this.directorOn && this.attempt && ['shooter', 'goalie'].includes(tryAngle(this.attempt.index))) || this.dirShot?.view.cam === 'helmet' ? .075 : .5
    if (this.camera.near !== nearPlane) {
      this.camera.near = nearPlane
      this.camera.updateProjectionMatrix()
    }
    this.bcamActive = false
    if (this.pre && this.preCamera()) return
    const now = performance.now()
    // a director's shot ran its course, or the drop is coming: CUT back to the
    // game camera (never fly), at the stoppage - never in live play (W3 S7)
    if (this.shot && (now >= this.shot.until || (this.shot.cue.clock === 'game' && !this.stoppageFor(CUT_END_BEFORE_DROP_S)))) {
      this.shot = null
      this.snapCameraSprings()
    }
    this.serviceCuts(now)
    // the camera's behaviours run on GAME time (a 2x playback is a sped-up broadcast)
    const gameDt = this.playing ? dt * Math.min(this.speed, 4) : 0

    // ── The instant replay: its own angles (camera/replay.ts) ────────────────
    if (this.replayCam) {
      const pm = this.puckMesh.position
      const ahead = this.timeline ? puckAhead(this.timeline, [], this.clockPos, [0.15, 0.3]) : []
      // (just after the rewind the drawn puck is still on its way from the net: the tape's)
      const tape = this.timeline?.sampleAt(this.clockPos)?.puck
      const drawn = { x: this.puck.x, z: this.puck.z }
      const real = tape ? { x: normXtoWorld(tape.x), z: normYtoWorld(tape.y) } : drawn
      const at = Math.hypot(real.x - drawn.x, real.z - drawn.z) > 8 ? real : drawn
      const subj = this.replaySubject ? this.allPoses().find((q) => q.playerId === this.replaySubject && q.rig.visible) : undefined
      // (a stick foul: a little toward the man who does it while he is near, and ahead of them as they go: the man fouled left the picture on one side)
      const by = subj && this.replayBy ? this.allPoses().find((q) => q.playerId === this.replayBy && q.rig.visible) : undefined
      const toBy = by && subj ? 0.4 * Math.max(0, Math.min(1, (10 - Math.hypot(by.worldX.pos - subj.worldX.pos, by.worldZ.pos - subj.worldZ.pos)) / 3)) : 0
      const sx = subj ? subj.worldX.pos + (by ? (by.worldX.pos - subj.worldX.pos) * toBy : 0) : 0, sz = subj ? subj.worldZ.pos + (by ? (by.worldZ.pos - subj.worldZ.pos) * toBy : 0) : 0
      const pose = subj
        ? this.replayCam.step(gameDt, this.clockPos, this.camera.aspect, { x: sx, y: 3, z: sz }, by ? [{ x: sx + subj.vx * 0.6, z: sz + subj.vz * 0.6 }] : [])
        : this.replayCam.step(gameDt, this.clockPos, this.camera.aspect, { x: at.x, y: pm.y, z: at.z }, ahead)
      if (this.replayCam.cut) this.camCutFrame = true
      this.syncSprings(pose)
      this.applyPose(pose)
      this.arena.setNearCut(0, 0)
      this.applyDebugCam()
      return
    }

    if (this.directorOn && this.attempt && this.horn?.won && this.clockPos >= this.horn.at) {
      const { end } = this.attempt
      const s = this.clockPos - this.horn.at
      const hero = this.allPoses().find(p => p.playerId === (end.made ? end.shooter : end.goalie) && p.rig.visible)
      const x = hero?.worldX.pos ?? end.attack * 79, z = hero?.worldZ.pos ?? 0
      const wide = s < 2.8
      const pose = wide
        ? { px: x * .34, py: 38, pz: -50, lx: x * .41, ly: 2, lz: 17, fov: 48 }
        : { px: x - end.attack * 14, py: 12, pz: z - 29, lx: x - end.attack * 4, ly: 2, lz: z + 2, fov: 39 }
      this.syncSprings(pose)
      this.applyPose(pose)
      this.arena.setNearCut(0, 0)
      return
    }
    if ((this.directorOn || this.camPreset === 'helmet') && this.attempt && !(this.horn && this.clockPos >= this.horn.at)) {
      const { index, end } = this.attempt
      const selected = tryAngle(index)
      // Keep the two POV slots as outside views until a helmet can frame the blade.
      const outside = selected === 'shooter' ? 'trail' : selected === 'goalie' ? 'net' : selected
      const view = end.finish && end.deke && outside === 'side' ? 'trail' : outside
      const angle = this.directorOn ? view : this.helmetId === end.goalie ? 'goalie' : 'shooter'
      const p = this.allPoses().find(q => q.playerId === (angle === 'goalie' ? end.goalie : end.shooter) && q.rig.visible)
      if (p) {
        const eyes = angle === 'shooter' || angle === 'goalie'
        const pose = eyes ? this.eyes(p, String(p.playerId), gameDt) : tryCamera(angle, end.attack, p.worldX.pos, p.worldZ.pos, p.rig.rightHanded ? 1 : -1)
        if (eyes) {
          pose.lx = angle === 'goalie' ? this.puck.x : end.attack * 89
          pose.lz = angle === 'goalie' ? this.puck.z : 0
          pose.ly = .9
        }
        this.syncSprings(pose)
        this.applyPose(pose)
        this.arena.setNearCut(0, 0)
        return
      }
    }
    if (this.hatsView) {
      const h = this.hatsView, pose = hatsPose(h.end, h.few, this.clockPos - h.from)
      this.syncSprings(pose)
      this.applyPose(pose)
      this.arena.setNearCut(0, 0)
      this.applyDebugCam()
      return
    }

    // ── The Director: a planned cutaway, or home (the broadcast camera below) ─
    if (this.directorOn && !this.shot && this.drawDirector(dt, gameDt)) return
    if (this.horn && this.clockPos >= this.horn.at && this.camPreset === 'broadcast' && !this.goalSeq && !this.shot && this.holdWide()) return

    // ── The helmet camera (camera/helmet.ts): a man's own eyes, no director ──
    if (this.camPreset === 'helmet') {
      const pose = this.helmetPose(gameDt)
      if (pose) {
        if (this.helmetCam.cut) this.camCutFrame = true
        this.syncSprings(pose)
        this.applyPose(pose)
        this.arena.setNearCut(0, 0)
        this.applyDebugCam()
        return
      }
    }

    // A calm TV follow. Every layer only SMOOTHS; nothing here can add wobble.
    const tune = CAMERA_TUNING[this.camPreset]

    // ── Layer 1: soft dead-band on the puck ──────────────────────────────────
    // The focus trails the puck by up to a few feet, so stick-handling and
    // rebounds don't move the shot, and a real rush eases the pan in from zero
    // (the old hard deadzone stepped the target → stop/start pans).
    // a stoppage: frame where the next faceoff will be (players gather there);
    // after a goal, only once the celebration sequence has run
    const dead = this.goalSeq && goalPhaseAt(this.goalSeq.t) !== 'done' ? null : this.deadAt(this.clockPos)
    const him = this.followsScorer()
    const rawX = him ? him.worldX.pos : dead ? dead.x : this.puck.x
    const rawZ = him ? him.worldZ.pos : dead ? dead.z : this.puck.z
    // the zone-framed broadcast shot keeps a tighter band (its frame is ~80 ft)
    const committedX = softDeadzone(rawX, this.playFocusX, this.camPreset === 'broadcast' ? 4 : PLAY_FOCUS_DEADZONE_X)
    const committedZ = softDeadzone(rawZ, this.playFocusZ, PLAY_FOCUS_DEADZONE_Z)

    // ── Layer 2: slow EMA toward the committed point ─────────────────────────
    let newFocusX = emaStep(this.playFocusX, committedX, dt, tune.tauX)
    let newFocusZ = emaStep(this.playFocusZ, committedZ, dt, tune.tauZ)

    // ── Layer 3: focus speed limit (ft/s, frame-rate independent) ────────────
    newFocusX = clampSpeed(this.playFocusX, newFocusX, dt, tune.maxFocusSpeed)
    newFocusZ = clampSpeed(this.playFocusZ, newFocusZ, dt, tune.maxFocusSpeed)
    this.playFocusX = Number.isFinite(newFocusX) ? newFocusX : this.playFocusX
    this.playFocusZ = Number.isFinite(newFocusZ) ? newFocusZ : this.playFocusZ

    // Heading of play for the follow cam: the puck's smoothed direction of
    // travel, turned toward at ≤ 35°/s; a sustained reversal is a CUT.
    let cut = false
    if (dt > 0) {
      if (this.prevPuckX !== null) {
        const vx = (rawX - this.prevPuckX) / dt
        const vz = (rawZ - this.prevPuckZ) / dt
        // A puck teleport (the stoppage reset to the next faceoff dot) is a CUT
        // to the new faceoff, like TV — not a long pan across empty ice. (The
        // broadcast camera makes that cut itself, at the stoppage only.)
        if (Math.hypot(rawX - this.prevPuckX, rawZ - this.prevPuckZ) > 25 && this.camPreset !== 'overhead') {
          this.playFocusX = rawX
          this.playFocusZ = rawZ
          this.puckVelSmX = this.puckVelSmZ = 0
          this.leadX = 0
          if (this.camPreset !== 'broadcast') cut = true
        } else if (Math.hypot(vx, vz) < 200) {
          this.puckVelSmX = emaStep(this.puckVelSmX, vx, dt, 0.5)
          this.puckVelSmZ = emaStep(this.puckVelSmZ, vz, dt, 0.5)
        }
      }
      this.prevPuckX = rawX
      this.prevPuckZ = rawZ
    }
    this.leadX = emaStep(this.leadX, Math.max(-24, Math.min(24, this.puckVelSmX * 0.9)), dt, 0.6)
    if (this.camPreset === 'follow') {
      const sp = Math.hypot(this.puckVelSmX, this.puckVelSmZ)
      const h = followHeadingStep(this.followHead, sp > 10 ? Math.atan2(this.puckVelSmX, this.puckVelSmZ) : null, dt)
      this.followHead = { yaw: h.yaw, reversedFor: h.reversedFor }
      cut ||= h.cut
    }
    const prevSide = this.endzoneActiveSide
    this.endzoneActiveSide = endzoneChooseEnd(this.endzoneActiveSide, this.playFocusX)
    // endzone: the play changed ends → CUT to the other end (it used to fly
    // ~220 ft through the rink at head height, audit D2)
    if (this.camPreset === 'endzone' && this.endzoneActiveSide !== prevSide) cut = true
    if (this.goalSeq && this.camPreset === 'broadcast' && !this.shot) {
      const ph = goalPhaseAt(this.goalSeq.t)
      if (ph !== this.goalSeq.phase) {
        const was = this.goalSeq.phase
        this.goalSeq.phase = ph
        // (with no bench shots the 'bench' -> 'crowd' change is game camera to game camera: no cut)
        cut = BENCH_CLOSEUPS || ph === 'celly' || was === 'celly' || ph === 'done'
        const fo = ph === 'done' ? this.deadAt(this.clockPos) : null
        if (fo) {
          this.playFocusX = fo.x
          this.playFocusZ = fo.z
        }
      }
      // the glove-tap lens comes in as a CUT, once, and stays for the rest of the phase (goalSeqTarget)
      const tap = ph === 'crowd' && this.goalSeqTarget() !== null && this.goalSeq.tap === true
      if (tap && !this.goalSeq.tapCut) {
        this.goalSeq.tapCut = true
        cut = true
      }
    }
    if (cut) this.snapCameraSprings()

    // ── W3 S7: the broadcast camera (camera/broadcast.ts) ────────────────────
    // When no director's shot and no goal-sequence shot is on screen, the
    // main game camera is the behaviour camera: the sim's focus, framing
    // rules, limited pan/tilt/lens/boom. It draws its own pose; the springs
    // only shadow it (so a shot or the goal sequence starts from here).
    if (this.camPreset === 'broadcast' && !this.shot && !(this.goalSeq && this.goalSeqTarget())) {
      const bin = this.broadcastInput(gameDt)
      if (this.probeSink) (window as unknown as { __bcam?: unknown }).__bcam = { cam: this.bcam, inp: bin }
      let pose = this.bcam.step(bin)
      if (this.bcam.cut) this.camCutFrame = true
      // the old goal push-in (no goal sequence running: presentation off)
      if (this.celebration && !this.goalSeq) {
        const w = celebrationWeight(this.celebration.elapsed, GOAL_CUE_S)
        if (w > 0) {
          const c = celebrationTarget(this.celebration.x, this.celebration.z)
          const mix = (a: number, b: number): number => a + (b - a) * w
          pose = { px: mix(pose.px, c.px), py: mix(pose.py, c.py), pz: mix(pose.pz, c.pz), lx: mix(pose.lx, c.lx), ly: mix(pose.ly, c.ly), lz: mix(pose.lz, c.lz), fov: mix(pose.fov, c.fov) }
        }
      }
      this.bcamActive = true
      this.syncSprings(pose)
      this.applyPose(pose)
      // board play: the near dasher softens around the puck as the boom engages
      // (a man hurt on the near boards: they open over him, not over the puck, or the whole scene is behind them)
      const hurtMan = this.injuryNow()
      const hp = hurtMan ? this.allPoses().find((q) => q.rig.visible && (q.playerId as string | null) === hurtMan.id) : undefined
      const atBoards = hp ? Math.max(0, Math.min(1, (-hp.worldZ.pos - (RINK_HALF_W - HURT_BOARDS_FT)) / 6)) : 0
      this.hurtCut += (atBoards - this.hurtCut) * (1 - Math.exp(-dt / 0.35))
      if (hp && this.hurtCut > this.bcam.nearCut) this.arena.setNearCut(this.hurtCut, hp.worldX.pos)
      else this.arena.setNearCut(this.bcam.nearCut, this.puck.x)
      this.applyDebugCam()
      return
    }
    this.arena.setNearCut(0, 0)

    const target = this.currentTarget()
    let fovTarget = target.fov

    // Goal: a slow push-in toward where the goal was scored, held, then eased
    // back. The framing point is FIXED at the moment of the goal (it does not
    // chase the celebrating scorer — that tracking was a wobble source).
    if (this.celebration && this.camPreset === 'broadcast' && !this.goalSeq) {
      const w = celebrationWeight(this.celebration.elapsed, GOAL_CUE_S)
      if (w > 0) {
        const c = celebrationTarget(this.celebration.x, this.celebration.z)
        target.px += (c.px - target.px) * w
        target.py += (c.py - target.py) * w
        target.pz += (c.pz - target.pz) * w
        target.lx += (c.lx - target.lx) * w
        target.ly += (c.ly - target.ly) * w
        target.lz += (c.lz - target.lz) * w
        fovTarget += (c.fov - fovTarget) * w
      }
    }

    const safeTarget = {
      px: Number.isFinite(target.px) ? target.px : this.camX.pos,
      py: Number.isFinite(target.py) ? target.py : this.camY.pos,
      pz: Number.isFinite(target.pz) ? target.pz : this.camZ.pos,
      lx: Number.isFinite(target.lx) ? target.lx : this.lookX.pos,
      ly: Number.isFinite(target.ly) ? target.ly : this.lookY.pos,
      lz: Number.isFinite(target.lz) ? target.lz : this.lookZ.pos,
    }

    // ── Layer 4: critically-damped springs (no overshoot by construction) ────
    // (the goal sequence goes WITH a man skating at 20 ft/s: on the play camera's slow spring the lens trailed him by
    // 15 ft and framed whoever was behind him)
    // (so it is with a man sent off: it trailed him till he was out of the picture; and where its stand jumps, to the ice side of him at the
    // boxes and to his seat, it is a cut there: it flew across empty ice)
    const sentOff = this.shot?.cut?.kind === 'penalty' || this.shot?.cut?.kind === 'marked'
    const hl = sentOff || (this.goalSeq && this.camPreset === 'broadcast' && !this.shot && this.goalSeqTarget()) ? 0.06 : tune.springHL
    if (sentOff && this.sentOffAt && Math.hypot(safeTarget.px - this.sentOffAt.px, safeTarget.pz - this.sentOffAt.pz) > 8) this.snapCameraSprings()
    this.sentOffAt = sentOff ? { px: safeTarget.px, pz: safeTarget.pz } : null
    this.camX = springStep(this.camX, safeTarget.px, dt, hl)
    this.camY = springStep(this.camY, safeTarget.py, dt, hl)
    this.camZ = springStep(this.camZ, safeTarget.pz, dt, hl)
    this.lookX = springStep(this.lookX, safeTarget.lx, dt, hl)
    this.lookY = springStep(this.lookY, safeTarget.ly, dt, hl)
    this.lookZ = springStep(this.lookZ, safeTarget.lz, dt, hl)
    this.fov = springStep(this.fov, fovTarget, dt, 0.9)

    this.applyFov(this.fov.pos)
    this.camera.position.set(this.camX.pos, this.camY.pos, this.camZ.pos)
    // Angular-speed guard: no preset may swing its view faster than this.
    let lx = this.lookX.pos
    let lz = this.lookZ.pos
    if (!this.fromAbove()) {
      const cap = capLookYaw({ x: this.camX.pos, z: this.camZ.pos }, { x: lx, z: lz }, this.lastCamYaw, dt, MAX_CAM_YAW_RATE[this.camPreset])
      lx = cap.x
      lz = cap.z
      this.lastCamYaw = cap.yaw
    }
    this.camera.lookAt(lx, this.lookY.pos, lz)
    this.camLook = { x: lx, y: this.lookY.pos, z: lz }
    this.applyDebugCam()
  }

  /** Between a whistle and the draw: the men, then the dot (null while the puck is live). */
  private whistleAim(): { x: number; z: number } | null {
    const w = deadWindowAt(this.camDead, this.clockPos)
    const s = w && this.timeline?.sampleAt(Math.max(0, w.from - 0.05))
    if (!w || !s) return w
    return whistleLook(w, this.clockPos, { x: normXtoWorld(s.puck.x), z: normYtoWorld(s.puck.y) }, this.allPoses().filter((q) => q.rig.visible && q.mode !== 'idle').map((q) => ({ x: q.worldX.pos, z: q.worldZ.pos })))
  }

  /** The broadcast camera's input this frame (W3 S7). */
  private broadcastInput(gameDt: number): BroadcastInput {
    const group = this.goalGroupInput(gameDt)
    if (group) return group
    let dead: { x: number; z: number } | null = this.goalSeq && goalPhaseAt(this.goalSeq.t) !== 'done' ? null : this.whistleAim()
    // a scrum after the whistle: the broadcast looks at it (not at the faceoff dot) while it is on, a little tighter
    // (a penalty: the man fouled first, then over towards the referee making his sign, but never so far that he is lost: it swung
    // off a man lying on the ice to a referee at the other end of the zone)
    const foul = dead ? this.calls.find((c) => c.look && this.clockPos >= c.whistle! && this.clockPos < Math.max(c.look.until, c.look.at ? c.t + signalDuration(c) : 0)) : undefined
    const down = foul && this.allPoses().find((q) => q.playerId === foul.look!.at && q.rig.visible)
    if (foul && (down || this.clockPos < foul.look!.until)) {
      if (down) {
        dead = { x: down.worldX.pos, z: down.worldZ.pos }
        if (this.clockPos >= foul.look!.until && this.caller) {
          const dx = this.caller.worldX.pos - dead.x, dz = this.caller.worldZ.pos - dead.z
          const k = Math.min(0.5, FOUL_PULL_FT / Math.max(1, Math.hypot(dx, dz)))
          dead = { x: dead.x + dx * k, z: dead.z + dz * k }
        }
      }
    } else if (dead && this.call && this.caller && this.call.kind !== 'line') {
      dead = { x: this.caller.worldX.pos, z: this.caller.worldZ.pos }
    }
    let scrumTight = 0
    const scn = dead && this.scrumSurge ? this.scrumNow() : null
    if (dead && scn && scn.w > 0.2) {
      const ps = this.allPoses().filter((q) => q.rig.visible && scn.sc.ids.includes(q.playerId as string))
      if (ps.length) {
        dead = { x: ps.reduce((a, q) => a + q.worldX.pos, 0) / ps.length, z: ps.reduce((a, q) => a + q.worldZ.pos, 0) / ps.length }
        scrumTight = SCRUM_TIGHTEN * scn.w
      }
    }
    // a man hurt: the broadcast stays with him until he is off, at the same medium size
    const inj = dead ? this.injuryNow() : null
    if (dead && inj) {
      const p = this.allPoses().find((q) => q.rig.visible && (q.playerId as string | null) === inj.id)
      if (p) {
        dead = { x: p.worldX.pos, z: p.worldZ.pos }
        scrumTight = SCRUM_TIGHTEN
      }
    }
    // a fight is over: with the two men till they are in the box, then to the dot (it went ahead to an empty circle)
    const led = dead && !inj ? this.ledToTheBox() : null
    if (led) {
      dead = led
      scrumTight = SCRUM_TIGHTEN
    }
    const snap = this.lastSnap
    const pm = this.puckMesh.position
    const puck = { x: this.puck.x, y: pm.y, z: this.puck.z }
    const carrier = snap?.carrier ? { x: this.carrierWx, z: this.carrierWz } : null
    const focus = snap?.focus
      ? { x: normXtoWorld(snap.focus.x), z: normYtoWorld(snap.focus.y) }
      : fallbackFocus(puck, { x: this.puckVelSmX, z: this.puckVelSmZ })
    const ahead = dead || !this.timeline ? [] : puckAhead(this.timeline, this.camDead, this.clockPos)
    // around a release: the shooter and the net he shoots at stay in frame (shotFrame.ts)
    const keep: Array<{ x: number; y: number; z: number }> = []
    const sw = dead || !this.directorFix ? null : shotWindowAt(this.shotMarks, this.clockPos)
    if (sw) {
      const sp = this.allPoses().find((q) => q.playerId === sw.by && q.rig.visible && q.mode !== 'idle')
      const net = netPoint(sw.net)
      if (!sp || Math.abs(sp.worldX.pos - net.x) <= LONG_SHOT_FT) keep.push(net)
      if (sp) keep.push({ x: sp.worldX.pos, y: 3, z: sp.worldZ.pos })
    }
    // a shot off the iron: the net it rang stays in the frame for a beat (no shake: the net itself rings)
    if (!dead && this.ironBeat && this.directorFix) {
      const net = netPoint(this.ironBeat.sign)
      if (!keep.some((k) => Math.abs(k.x - net.x) < 1)) keep.push(net)
      if (keep.length === 1) keep.push({ x: puck.x, y: puck.y, z: puck.z })
    }
    this.lastKeep = keep.length
    const men = this.allPoses().filter((q) => q.rig.visible && q.mode !== 'idle').map((q) => ({ x: q.worldX.pos, z: q.worldZ.pos }))
    return { dt: gameDt, aspect: this.camera.aspect, puck, carrier, focus, ahead, men, path: dead || !this.timeline ? null : cameraPath(this.timeline, this.camDead, this.clockPos), dead: dead ? { x: dead.x, z: dead.z } : null, ...(keep.length ? { keep } : {}), ...(!dead && this.directorOn ? { press: this.dirPress.pos } : {}), ...(!dead && this.surgeTighten > 0 ? { tighten: this.surgeTighten } : scrumTight > 0 ? { tighten: scrumTight } : {}) }
  }

  /**
   * After the close-up on the scorer the broadcast camera goes wide on HIM AND THE MEN WHO CAME TO HIM (not on the
   * puck sitting in the net) until the faceoff is set: their heads and skates are the points the frame must hold.
   */
  private goalGroupInput(gameDt: number): BroadcastInput | null {
    const g = this.goalSeq
    if (!g?.group || g.t < GOAL_SEQ.bench || goalPhaseAt(g.t) === 'done') return null
    const men = this.allPoses().filter((q) => q.rig.visible && q.mode === 'play' && g.group!.includes(q.playerId as string))
    if (!men.length) return null
    const keep: Array<{ x: number; y: number; z: number }> = []
    let x = 0, z = 0
    for (const q of men) {
      const B = q.rig.bones
      for (const b of [B.head, B.foot_L, B.foot_R]) {
        const v = this.nfV.setFromMatrixPosition(b.matrixWorld)
        keep.push({ x: v.x, y: b === B.head ? v.y + .5 : 0, z: v.z })
      }
      x += q.worldX.pos
      z += q.worldZ.pos
    }
    const mid = { x: x / men.length, z: z / men.length }
    return { dt: gameDt, aspect: this.camera.aspect, puck: { ...mid, y: 3 }, carrier: null, focus: mid, ahead: [], dead: null, keep }
  }

  /** Put the camera at `p` (a pose the camera behaviours chose). */
  private applyPose(p: CamPose): void {
    this.applyFov(p.fov)
    this.fromAbove(false)
    this.camera.position.set(p.px, p.py, p.pz)
    this.camera.lookAt(p.lx, p.ly, p.lz)
    this.camLook = { x: p.lx, y: p.ly, z: p.lz }
    this.lastCamYaw = null
  }

  /** The springs shadow a pose drawn by a behaviour camera (a later shot starts from it). */
  private syncSprings(p: CamPose): void {
    this.camX = snapSpring(p.px)
    this.camY = snapSpring(p.py)
    this.camZ = snapSpring(p.pz)
    this.lookX = snapSpring(p.lx)
    this.lookY = snapSpring(p.ly)
    this.lookZ = snapSpring(p.lz)
    this.fov = snapSpring(p.fov)
  }

  /**
   * Dev harness only (contact sheet): a close-up that follows its subject —
   * 'face' (his visor, from in front), 'back' (his sweater number), 'side' (his
   * stick and the puck, side-on), 'coach' / 'benchWide' (a team's bench). Null =
   * back to the director. Returns false when there is nobody to frame.
   */
  debugCloseUp(kind: 'face' | 'back' | 'side' | 'coach' | 'benchWide' | null, who?: string): boolean {
    this.closeUpReq = kind ? { kind, who: who ?? '' } : null
    if (!kind) { this.debugCam = null; return true }
    const t = this.closeUpPose()
    this.debugCam = t
    return t !== null
  }
  private closeUpReq: { kind: 'face' | 'back' | 'side' | 'coach' | 'benchWide'; who: string } | null = null
  private closeUpPose(): { px: number; py: number; pz: number; lx: number; ly: number; lz: number; fov: number } | null {
    const r = this.closeUpReq
    if (!r) return null
    if (r.kind === 'coach' || r.kind === 'benchWide') {
      const team = r.who === 'away' ? 'away' : 'home'
      const cx = BENCH_CX[team]
      if (r.kind === 'benchWide') return { px: cx, py: 11, pz: RINK_HALF_W - 30, lx: cx, ly: 4.6, lz: RINK_HALF_W + 4.5, fov: 34 }
      const c = this.bench?.[team].coach
      const x = c?.pos.x ?? cx
      return { px: x + 2.5, py: 8.2, pz: RINK_HALF_W - 9, lx: x, ly: BENCH_COACH_Y_FT + 3.4, lz: RINK_HALF_W + 6.1, fov: 26 }
    }
    const p = this.allPoses().find((q) => q.playerId === r.who && q.rig.visible)
    if (!p) return null
    const hd = new THREE.Vector3().setFromMatrixPosition(p.rig.bones.head.matrixWorld)
    const ch = new THREE.Vector3().setFromMatrixPosition(p.rig.bones.chest.matrixWorld)
    // his facing (renderer yaw: 0 = +z)
    const fx = Math.sin(p.angle)
    const fz = Math.cos(p.angle)
    if (r.kind === 'face') return { px: hd.x + fx * 5.5 + fz * 1.2, py: hd.y + 0.2, pz: hd.z + fz * 5.5 - fx * 1.2, lx: hd.x, ly: hd.y - 0.1, lz: hd.z, fov: 26 }
    if (r.kind === 'back') return { px: ch.x - fx * 9, py: ch.y + 0.6, pz: ch.z - fz * 9, lx: ch.x, ly: ch.y - 0.3, lz: ch.z, fov: 32 }
    const b = p.rig.bladeWorld() ?? new THREE.Vector3(p.worldX.pos, 0, p.worldZ.pos)
    const mx = (p.worldX.pos + b.x) / 2
    const mz = (p.worldZ.pos + b.z) / 2
    // side-on to the line body -> blade, from the broadcast side
    let nx = -(b.z - p.worldZ.pos)
    let nz = b.x - p.worldX.pos
    const n = Math.hypot(nx, nz) || 1
    nx /= n
    nz /= n
    if (nz > 0) { nx = -nx; nz = -nz }
    return { px: mx + nx * 13, py: 4.5, pz: mz + nz * 13, lx: mx, ly: 1.6, lz: mz, fov: 34 }
  }

  private applyDebugCam(): void {
    if (this.closeUpReq) this.debugCam = this.closeUpPose() ?? this.debugCam
    if (!this.debugCam) return
    const d = this.debugCam
    this.applyFov(d.fov ?? 35)
    this.camera.up.set(0, 1, 0)
    this.camera.position.set(d.px, d.py, d.pz)
    this.camera.lookAt(d.lx, d.ly, d.lz)
  }

  // ── Emit ──────────────────────────────────────────────────────────────────

  private emit(): void {
    if (!this.listener || !this.timeline) return
    // (the last look after the horn: for everybody else the clock stands at the horn)
    if (this.pre?.show.after) {
      const clock = this.timeline.displayClockAt(-1)
      this.listener({ period: clock.period, clock: clock.text, homeScore: this.timeline.homeFinal, awayScore: this.timeline.awayFinal, playing: this.playing, progress: 1, ended: this.afterShowOver })
      return
    }
    const last = this.horn?.won ? this.horn : null
    const at = this.horn && !last ? Math.min(this.clockPos, this.horn.at - 0.001) : Math.min(this.clockPos, this.timeline.duration)
    const score = this.timeline.scoreAt(at)
    const clock = this.timeline.displayClockAt(at)
    // (the game is over when its last look is: the clock runs on past the end, for the replay of a goal that won it)
    const ended = last ? last.over === true : at >= this.timeline.duration && !(this.tail && this.replayCam)
    if (last && this.clockPos >= last.at && last.won && !last.won.scorer) clock.text = '0:00'
    this.listener({
      period: clock.period,
      clock: clock.text,
      homeScore: ended ? this.timeline.homeFinal : score.home,
      awayScore: ended ? this.timeline.awayFinal : score.away,
      playing: this.playing,
      progress: this.timeline.duration > 0 ? Math.max(0, this.horn && !last ? at : this.clockPos) / this.timeline.duration : 0,
      ended,
    })
  }
}

/** A canvas's current picture as an object URL (captured now, encoded off the main thread). */
function blobUrl(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<string> {
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(URL.createObjectURL(b)) : fail(new Error('no picture'))), mime, quality))
}
