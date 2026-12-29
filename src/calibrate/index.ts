/**
 * Calibration targets derived from real NHL play-by-play (build step #5).
 *
 * This module is the bridge between the calibration DEV TOOL (`importNhl.ts`,
 * which scrapes the free NHL API and writes `targets.json`) and the ENGINE,
 * which consumes the derived aggregates to drive event rates and shot danger
 * instead of hand-tuned constants.
 *
 * IMPORTANT (legal): only *aggregate math* is committed here. Raw NHL
 * play-by-play is cached to a gitignored dir and never checked in. We ship the
 * math, not the data.
 */
import rawTargets from './targets.json'

/** A binned empirical shot-danger (xG) surface: P(goal | unblocked attempt). */
export interface XgSurface {
  /** Distance-to-net bin edges, in feet (net at x = ±89). length = rows + 1. */
  distanceEdges: number[]
  /** Shot-angle bin edges, in degrees (0 = straight on). length = cols + 1. */
  angleEdges: number[]
  /** xg[d][a] = goals / unblocked-attempts in that distance×angle cell. */
  xg: number[][]
  /** Raw unblocked-attempt counts per cell (for confidence / re-weighting). */
  attempts: number[][]
}

/** Mean per-team-per-game counts for every event type the engine models. */
export interface EventRates {
  shotsOnGoal: number
  missedShots: number
  blockedShots: number
  goals: number
  hits: number
  takeaways: number
  giveaways: number
  faceoffs: number
  penalties: number
}

/**
 * Sequence-rhythm targets so the match engine reproduces real hockey cadence.
 * Extracted from NHL play-by-play via importNhl.ts.
 */
export interface SequenceTargets {
  /** Whole-game stoppage counts per game (both teams combined). */
  stoppagesPerGame: {
    offside: number
    icing: number
    goalieFreeze: number
    other: number
  }
  /** Share of event-activity time by rink third (attacking-team perspective). */
  zoneTimeShare: {
    offensive: number
    neutral: number
    defensive: number
  }
  /** Offensive-zone entries leading to at least one recorded event, per team per 60 min. */
  entriesPerTeamPer60: number
  /** Unblocked attempts per offensive-zone entry. */
  shotsPerEntry: number
  /** Share of shots within 6s of the zone-entry proxy (rush shots). */
  rushShotShare: number
  /** Share of shots within 3s of a previous shot-on-goal/save by the same team (rebounds). */
  reboundShotShare: number
  /** Mean game-clock gap (seconds) between consecutive stoppage/faceoff plays. */
  meanSecondsBetweenStoppages: number
  /** Share of faceoffs by dot zone (home-team perspective collapsed to thirds). */
  faceoffZoneMix: {
    offensive: number
    neutral: number
    defensive: number
  }
}

export interface CalibrationTargets {
  meta: {
    source: string
    season: string
    games: number
    generated: string
    note: string
  }
  /** League finishing/goaltending rates over all unblocked attempts. */
  shooting: {
    /** goals / shots-on-goal */
    shootingPct: number
    /** 1 - shootingPct, i.e. saves / shots-on-goal */
    savePct: number
    /** goals / unblocked-attempts (the surface's overall mean). */
    fenwickShootingPct: number
  }
  perTeamPerGame: EventRates
  xgSurface: XgSurface
  sequences?: SequenceTargets
}

export const CALIBRATION_TARGETS = rawTargets as CalibrationTargets

/**
 * Competitive balance of a real 32-club, 82-game NHL season, as points% =
 * points / (2 × games). Best/worst are the final standings of the last four
 * seasons (2021-22 FLA 122 / MTL 55; 2022-23 BOS 135 / ANA 58; 2023-24 NYR 114 /
 * SJ 47; 2024-25 WPG 116 / SJ 52). The typical band leaves out the 135-point
 * outlier; the sd band is the usual spread of a season's points% (~12–16
 * points). The generated default league is tuned to land inside these
 * (TEAM_CALIBER_SD in src/data/generate.ts).
 */
export const NHL_STANDINGS_TARGETS = {
  bestPointsPct: { typical: [0.68, 0.76] as const, seasons: [0.744, 0.823, 0.695, 0.707] },
  worstPointsPct: { typical: [0.28, 0.40] as const, seasons: [0.335, 0.354, 0.287, 0.317] },
  pointsPctSd: [0.07, 0.1] as const
} as const

/** Look up empirical xG for a shot at (distanceFt, angleDeg) on the surface. */
export function lookupXg(
  surface: XgSurface,
  distanceFt: number,
  angleDeg: number,
  fallback = 0
): number {
  const d = binIndex(surface.distanceEdges, distanceFt)
  const a = binIndex(surface.angleEdges, angleDeg)
  return surface.xg[d]?.[a] ?? fallback
}

function binIndex(edges: number[], value: number): number {
  for (let i = 0; i < edges.length - 1; i++) {
    if (value < edges[i + 1]) return i
  }
  return edges.length - 2
}

/**
 * What the 60 sampled games themselves gave: `perTeamPerGame` with the sample's own shots and goals. The older full engine is built on these (its share
 * of tries that reach the net is shots against blocks of the SAME games); `perTeamPerGame` is what the results are held to, its shots and goals the
 * 2024-25 season totals.
 */
export const SAMPLE_RATES: EventRates = { ...CALIBRATION_TARGETS.perTeamPerGame, ...rawTargets.sample }
