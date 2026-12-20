/**
 * Viewer-truth probe (docs/gameplan-2026-09-28 W1, ROOT-CAUSES §2.1).
 *
 * What the 3D match screen actually DREW on one rendered frame: every rig's
 * drawn root and screen projection next to the sim's position for the same
 * player, the drawn puck, the camera, the playback speed and the clocks. The
 * viewer-truth detectors (viewerTruth.ts) judge these frames, never the
 * stream — the stream can be right while the picture is wrong.
 *
 * DEV ONLY: the renderer builds frames only while a sink is attached, and
 * MatchViewer attaches one only when the main process enabled the probe
 * (`window.hockey.devViewerProbe`, never true in a packaged build).
 */

export interface ProbeRig {
  team: 'home' | 'away'
  goalie: boolean
  /** Player bound to the rig (null = an idle bench rig). */
  id: string | null
  /** 'play' | 'arriving' | 'departing' | 'idle' (goalies: 'play'). */
  mode: string
  visible: boolean
  /** Drawn root, world feet (x along the ice, z across). */
  x: number
  z: number
  /** Screen position (css px) of the chest (3 ft up); onScreen = inside the viewport. */
  sx: number
  sy: number
  onScreen: boolean
  /** The sim's position for this player at this clock (null = not on the sim's ice). */
  simX: number | null
  simZ: number | null
  /** Max body-core (hips…head) LOCAL bone angular speed this frame, rad/s of wall time. */
  boneW: number
  /**
   * How the drawn skater holds his stick (gripTruth.ts; skaters only, optional:
   * older probes). `carrying` = he has the puck on his blade (not mid-swing),
   * `swing` = an action clip is playing (shot, pass, deke, poke, the draw, a
   * check or hit reaction, a celebration).
   */
  grip?: { lance: boolean; oneHand: boolean; bladeY: number; carrying: boolean; swing: boolean; state: string; puckGap?: number }
  /** W3 S4: his name plate was drawn this frame (optional: older probes). */
  label?: boolean
  /** The drawn chest, world feet (optional: older probes) — where a check's bodies meet (VT11). */
  chest?: { x: number; z: number }
  /**
   * VT28 (optional: older probes): how the drawn skater stands, holds the stick
   * and bends his arms (postureTruth.ts; degrees and feet, rounded): torso lean
   * from vertical, face below the horizontal, the bent knee and the mean knee,
   * hips above the knees, shaft to the ice, blade ahead of the skates and off
   * the ice, the top hand above the hips, no stick in hand; the arms (an elbow
   * bent backward, the worst wrist bend and forearm twist, each palm off the
   * shaft, the drawn stick's length). `busy` = a full-body clip (a fight, a
   * celebration, a stop) owns him.
   */
  posture?: ProbePosture
}

export interface ProbePosture {
  torso: number
  head: number
  knee: number
  kneeAvg: number
  hok: number
  shaft: number
  ahead: number
  bladeY: number
  topHip: number
  noStick: boolean
  elbowBack: boolean
  wrist: number
  twist: number
  palmTop: number
  palmLow: number
  stickLen: number
  busy: boolean
}

/** A sim hit contact near this frame's clock (world feet, absolute t). */
export interface ProbeContact {
  t: number
  by: string
  on: string
  x: number
  z: number
}

/**
 * W3 S4: name plates only over men ON the ice. A man within this many feet of
 * the boards' line or past it (at the bench, hopping over the dasher) gets no
 * plate: it floated above the boards (reel S3 offsideCall).
 */
export const LABEL_BOARDS_FT = 1

/** Whether a skater at world z (across the rink) may carry a name plate. */
export function plateOnIce(z: number, rinkHalfW: number): boolean {
  return Math.abs(z) <= rinkHalfW - LABEL_BOARDS_FT
}

export interface ProbeViewerState {
  phase: string
  mode: string
  /** Instant replay on screen. */
  replay: boolean
  /** Additive: what the replay on screen is about (replay package): 'goal' | 'bigSave' | 'bigHit' | 'fight' | 'chance'. */
  replayKind?: string
  /** A goal is between the horn and the replay (celebration wall timer running). */
  replayPending: boolean
  /** Fast-forward spin between highlights. */
  ff: boolean
  nudge: number
  /** Live score/clock the scorebug shows (held through a replay). */
  shownScore: string
}

export interface ProbeFrame {
  /** performance.now() / 1000 at the end of the frame. */
  wall: number
  /** Wall seconds since the previous frame. */
  dt: number
  /** Renderer game clock (absolute seconds). */
  clock: number
  speed: number
  playing: boolean
  /** The play is dead (whistle → drop) at this clock. */
  dead: boolean
  w: number
  h: number
  cam: {
    x: number; y: number; z: number; fov: number; preset: string
    /** W3 S7 (optional: older probes): the look point (world ft). */
    lx?: number; ly?: number; lz?: number
    /** W3 S7: the near boards softened for board play this frame (0..1). */
    nearCut?: number
    /** W3 S7: the camera hard-cut on this frame (a director's cut, a seek, a snap). */
    cut?: boolean
    /** Shot coverage points the live camera held (shotFrame.ts) and its lens width (ft). */
    keep?: number
    width?: number
    /** The look x and lens width the camera is working toward. */
    tlx?: number
    tw?: number
  }
  puck: { x: number; y: number; z: number; sx: number; sy: number; onScreen: boolean; simX: number; simZ: number }
  carrier: string | null
  /** The shooter / passer the renderer holds in a wind-up (choreo), if any. */
  windup: string | null
  /** Renderer goal-sequence phase (its own clock), null outside one. */
  goalSeq: string | null
  goalSeqT: number | null
  rigs: ProbeRig[]
  /** The sim's hit contacts within ±0.25 s of this clock (optional: older probes). */
  contacts?: ProbeContact[]
  /** The director's shot on screen ('benchReaction', 'coachCloseup', 'cut:penalty', 'goal:bench'…); null = the game camera (optional: older probes). */
  shot?: string | null
  /** The people off the ice drawn ON SCREEN this frame (benchPeople.ts): on the benches, in the boxes (optional: older probes). */
  offIce?: { bench: number; box: number }
  /**
   * VT23 (optional: older probes): the drawn puck vs the drawn blade of the man
   * who has it (the sim's carrier, or the shooter / passer in his swing), in
   * screen px. 'windup' = mid-swing; the swing's last frame is the release.
   */
  contact?: { id: string; kind: 'carry' | 'windup'; px: number }
  /**
   * VT29 (optional: older probes): during a fight, each fighter's drawn head (the
   * helmet's centre) on screen, and the nearest man whose body stands between the
   * lens and it (null = nobody: the head is seen).
   */
  fightHeads?: Array<{ id: string; sx: number; sy: number; onScreen: boolean; occludedBy: string | null }>
  /** VT30 (optional: older probes): each shooter's drawn blade (world ft) within half a second of his release. */
  blades?: Array<{ id: string; x: number; z: number }>
  viewer?: ProbeViewerState
}

/** Static facts the detectors need about the renderer's geometry. */
export interface ProbeGeometry {
  rinkHalfL: number
  rinkHalfW: number
  benchGates: { home: { x: number; z: number }; away: { x: number; z: number } }
  /** Where a penalised man leaves the ice (optional: older probes). */
  penaltyBoxes?: { home: { x: number; z: number }; away: { x: number; z: number } }
  /** The painted faceoff dots (iceCanvas ICE_DOTS; optional: older probes). */
  faceoffDots?: { endX: number; neutralX: number; y: number }
}

export type ProbeSink = (frame: ProbeFrame) => void

/** True when the main process enabled the dev probe (never in a packaged build). */
export function viewerProbeEnabled(): boolean {
  try {
    return (window as unknown as { hockey?: { devViewerProbe?: boolean } }).hockey?.devViewerProbe === true
  } catch {
    return false
  }
}
