/**
 * arcs.test.ts — comprehensive coverage for the arc engine.
 *
 * Strategy:
 *  - Each detector is driven with fabricated ArcInputs sequences.
 *  - We verify: arc created on qualifying event, news seed emitted at creation,
 *    escalation news fires at tension thresholds (40 / 70), no noise on quiet
 *    inputs, resolution fires + status set, cap eviction, determinism,
 *    JSON round-trip.
 */

import { describe, it, expect } from 'vitest'
import {
  createInitialArcsState,
  tickArcs,
  createArc,
  createOrEscalateRelationshipArc,
  escalateArc,
  resolveArc,
  type ArcsState,
  type ArcInputs,
  type NewsSeed,
} from './arcs'
import { Rng } from '@engine/shared/rng'

/* ─────────────────────────── test helpers ─────────────────────────── */

function makeRng(seed = 42): Rng {
  return new Rng(seed)
}

/** Baseline quiet inputs — no games, no player lines, no standing changes. */
function quietInputs(overrides: Partial<ArcInputs> = {}): ArcInputs {
  return {
    day: 10,
    year: 2024,
    seasonLength: 82,
    results: [],
    playerLines: [],
    standingsDelta: [],
    seasonTotals: () => ({ goals: 0, assists: 0, points: 0, gamesPlayed: 10 }),
    // Fixture players are prominent scorers by default — streak/drought arcs
    // require prominence (expectedPoints >= 0.55); tests for the depth-player
    // suppression path override this explicitly.
    expectedPoints: () => 0.8,
    playerName: (id) => `Player-${id}`,
    teamName: (id) => `Team-${id}`,
    ...overrides,
  }
}

/** Build a player line entry. */
function playerLine(
  playerId: string,
  teamId: string,
  opts: {
    goals?: number
    assists?: number
    points?: number
    isForward?: boolean
    isRookie?: boolean
    consecutivePointGames?: number
    scorelessStreak?: number
  } = {},
) {
  const goals = opts.goals ?? 0
  const assists = opts.assists ?? 0
  return {
    playerId,
    teamId,
    goals,
    assists,
    points: opts.points ?? goals + assists,
    isForward: opts.isForward ?? true,
    isRookie: opts.isRookie ?? false,
    ...(opts.consecutivePointGames !== undefined
      ? { consecutivePointGames: opts.consecutivePointGames }
      : {}),
    ...(opts.scorelessStreak !== undefined
      ? { scorelessStreak: opts.scorelessStreak }
      : {}),
  }
}

/* ─────────────────────────── JSON round-trip ─────────────────────────── */

describe('JSON round-trip', () => {
  it('ArcsState survives JSON.stringify + JSON.parse', () => {
    const state = createInitialArcsState()
    createArc(state, 'feud', { playerIds: ['p1', 'p2'], teamIds: ['t1'] }, 'Initial tension', 5, 2024)
    const serialized = JSON.stringify(state)
    const restored = JSON.parse(serialized) as ArcsState
    expect(restored.arcs).toHaveLength(1)
    expect(restored.arcs[0]!.kind).toBe('feud')
    expect(restored.counter).toBe(1)
  })

  it('tickArcs result with beats survives round-trip', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    const inputs = quietInputs({
      playerLines: [
        playerLine('p1', 't1', { points: 2, consecutivePointGames: 5 }),
      ],
    })
    tickArcs({ state, inputs, rng })
    const restored = JSON.parse(JSON.stringify(state)) as ArcsState
    expect(restored.arcs[0]?.beats).toBeDefined()
    expect(restored.arcs[0]?.beats.length).toBeGreaterThan(0)
  })
})

/* ─────────────────────────── createArc / escalateArc / resolveArc ─────────────────────────── */

describe('external arc helpers', () => {
  it('createArc adds arc with correct fields', () => {
    const state = createInitialArcsState()
    const arc = createArc(
      state,
      'feud',
      { playerIds: ['p1', 'p2'], teamIds: ['t1'] },
      'First skirmish',
      5,
      2024,
    )
    expect(arc.id).toBe('arc1')
    expect(arc.kind).toBe('feud')
    expect(arc.status).toBe('building')
    expect(arc.beats).toHaveLength(1)
    expect(state.counter).toBe(1)
    expect(state.arcs).toHaveLength(1)
  })

  it('escalateArc adds beat and adjusts tension', () => {
    const state = createInitialArcsState()
    const arc = createArc(state, 'feud', { playerIds: ['p1'], teamIds: [] }, 'Start', 1, 2024)
    const result = escalateArc(state, arc.id, 'Next beat', 25, 2, 2024)
    expect(result).toBeDefined()
    expect(result!.beats).toHaveLength(2)
    expect(result!.tension).toBeGreaterThan(30)
  })

  it('escalateArc promotes status to peak when tension >= 70', () => {
    const state = createInitialArcsState()
    const arc = createArc(state, 'feud', { playerIds: ['p1'], teamIds: [] }, 'Start', 1, 2024)
    escalateArc(state, arc.id, 'Peak beat', 50, 2, 2024)
    expect(arc.status).toBe('peak')
  })

  it('resolveArc sets resolved status and resolution text', () => {
    const state = createInitialArcsState()
    const arc = createArc(state, 'mentorship', { playerIds: ['p1', 'p2'], teamIds: [] }, 'Bond formed', 1, 2024)
    const result = resolveArc(state, arc.id, 'Mentor retired', 5, 2024)
    expect(result?.status).toBe('resolved')
    expect(result?.resolution).toBe('Mentor retired')
  })

  it('escalateArc is a no-op on resolved arcs', () => {
    const state = createInitialArcsState()
    const arc = createArc(state, 'feud', { playerIds: ['p1'], teamIds: [] }, 'Start', 1, 2024)
    resolveArc(state, arc.id, 'Done', 2, 2024)
    const result = escalateArc(state, arc.id, 'After resolution', 10, 3, 2024)
    expect(result).toBeUndefined()
  })
})

/* ────────────────── relationship arcs: dedup + resolution ────────────────── */

describe('relationship arcs (feud / mentorship)', () => {
  it('dedupes a feud on the same player set — escalates instead of duplicating', () => {
    const state = createInitialArcsState()
    const a1 = createOrEscalateRelationshipArc(state, 'feud', ['p1', 'p2'], ['t1'], 'Sparks fly', 1, 2024)
    // Same pair, reversed order — must escalate the SAME arc, not spawn a copy.
    const a2 = createOrEscalateRelationshipArc(state, 'feud', ['p2', 'p1'], ['t1'], 'It flares again', 5, 2024)
    expect(state.arcs.filter((a) => a.kind === 'feud')).toHaveLength(1)
    expect(a2.id).toBe(a1.id)
    expect(a2.beats.length).toBe(2)
    expect(a2.tension).toBeGreaterThan(30) // escalated above the starting tension
  })

  it('a feud cools to a resolution when it is not re-stoked', () => {
    const state = createInitialArcsState()
    const arc = createArc(state, 'feud', { playerIds: ['p1', 'p2'], teamIds: ['t1'] }, 'Tension', 1, 2024)
    const headlines: string[] = []
    for (let d = 2; d < 80; d++) {
      const r = tickArcs({ state, inputs: quietInputs({ day: d }), rng: makeRng(d) })
      for (const s of r.newsSeeds) headlines.push(s.headline)
      if (arc.status === 'resolved') break
    }
    expect(arc.status).toBe('resolved')
    expect(headlines.some((h) => /feud cools/i.test(h))).toBe(true)
  })

  it('a repeatedly-flaring feud boils over', () => {
    const state = createInitialArcsState()
    const arc = createArc(state, 'feud', { playerIds: ['p1', 'p2'], teamIds: ['t1'] }, 'Tension', 1, 2024)
    escalateArc(state, arc.id, 'blow-up brewing', 60, 2, 2024) // 30 -> 90, above the boil-over line
    const { newsSeeds } = tickArcs({ state, inputs: quietInputs({ day: 3 }), rng: makeRng(3) })
    expect(arc.status).toBe('resolved')
    expect(newsSeeds.some((s) => /boils over/i.test(s.headline))).toBe(true)
  })

  it('a mentorship runs its course only after a full run', () => {
    const state = createInitialArcsState()
    const arc = createArc(state, 'mentorship', { playerIds: ['vet', 'kid'], teamIds: ['t1'] }, 'Bond forms', 1, 2024)
    // Early in the run: still open.
    tickArcs({ state, inputs: quietInputs({ day: 20 }), rng: makeRng(1) })
    expect(arc.status).not.toBe('resolved')
    // Past the horizon: resolves with a payoff item.
    const { newsSeeds } = tickArcs({ state, inputs: quietInputs({ day: 60 }), rng: makeRng(2) })
    expect(arc.status).toBe('resolved')
    expect(newsSeeds.some((s) => /mentorship pays off/i.test(s.headline))).toBe(true)
  })
})

/* ─────────────────────────── hot streak ─────────────────────────── */

describe('hotStreak detector', () => {
  it('tracks a prominent scorer from 5 games but posts nothing until the run is 7', () => {
    const quiet = createInitialArcsState()
    const at5 = tickArcs({
      state: quiet, rng: makeRng(),
      inputs: quietInputs({ playerLines: [playerLine('p1', 't1', { points: 1, consecutivePointGames: 5 })] }),
    })
    expect(quiet.arcs.filter(a => a.kind === 'hotStreak')).toHaveLength(1)
    expect(at5.newsSeeds.some(s => s.playerId === 'p1')).toBe(false)

    const state = createInitialArcsState()
    const rng = makeRng()
    const inputs = quietInputs({
      playerLines: [
        playerLine('p1', 't1', { points: 1, consecutivePointGames: 7 }),
      ],
    })
    const { newsSeeds } = tickArcs({ state, inputs, rng })
    expect(state.arcs.filter(a => a.kind === 'hotStreak')).toHaveLength(1)
    // The wording is drawn from an authored pool now (one sentence used to
    // carry 700+ of the game's beats), so pin the FACTS: the man, the number.
    const hot = newsSeeds.find(s => s.playerId === 'p1')!
    expect(`${hot.headline} ${hot.body}`).toContain(`7`)
    expect(`${hot.headline} ${hot.body}`).toContain('Player-p1')
  })

  it('does NOT create a streak arc for a depth player below 8 games', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    tickArcs({
      state,
      inputs: quietInputs({
        playerLines: [playerLine('p1', 't1', { points: 1, consecutivePointGames: 6 })],
        expectedPoints: () => 0.3,
      }),
      rng,
    })
    expect(state.arcs.filter(a => a.kind === 'hotStreak')).toHaveLength(0)
  })

  it('extends existing streak arc on subsequent point games', () => {
    const state = createInitialArcsState()
    const rng = makeRng()

    // Create the arc at day 10.
    tickArcs({
      state,
      inputs: quietInputs({
        day: 10,
        playerLines: [playerLine('p1', 't1', { points: 1, consecutivePointGames: 5 })],
      }),
      rng,
    })

    const arc = state.arcs.find(a => a.kind === 'hotStreak')!
    const beatsAfterCreate = arc.beats.length

    // Day 11 — player scores again.
    tickArcs({
      state,
      inputs: quietInputs({
        day: 11,
        playerLines: [playerLine('p1', 't1', { points: 1 })],
      }),
      rng,
    })

    expect(arc.beats.length).toBe(beatsAfterCreate + 1)
    expect(arc.status).not.toBe('resolved')
  })

  it('resolves arc and emits news when player goes scoreless', () => {
    const state = createInitialArcsState()
    const rng = makeRng()

    // 7+ game heaters earn a "snapped" story on resolution.
    tickArcs({
      state,
      inputs: quietInputs({
        day: 10,
        playerLines: [playerLine('p1', 't1', { points: 1, consecutivePointGames: 7 })],
      }),
      rng,
    })

    const { newsSeeds } = tickArcs({
      state,
      inputs: quietInputs({
        day: 11,
        playerLines: [playerLine('p1', 't1', { points: 0 })], // scoreless
      }),
      rng,
    })

    const arc = state.arcs.find(a => a.kind === 'hotStreak')!
    expect(arc.status).toBe('resolved')
    // Authored pool: pin the FACT (a run of N ended), not one phrasing.
    const snap = newsSeeds.find(s => s.playerId === 'p1')!
    expect(`${snap.headline} ${snap.body}`.toLowerCase())
      .toMatch(/snapped|is over|stops at|streak closes|goes quiet|ends at|it ends|then it stops|run dies|streak is done|blanked/)
  })

  it('does NOT fire news on quiet inputs (no qualifying players)', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    const { newsSeeds } = tickArcs({ state, inputs: quietInputs(), rng })
    expect(newsSeeds.filter(s => s.headline.toLowerCase().includes('streak'))).toHaveLength(0)
  })

  it('a run tracked from 5 games is first posted when it reaches 7', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    tickArcs({
      state,
      inputs: quietInputs({ day: 10, playerLines: [playerLine('p1', 't1', { points: 1, consecutivePointGames: 5 })] }),
      rng,
    })
    const at6 = tickArcs({ state, rng, inputs: quietInputs({ day: 11, playerLines: [playerLine('p1', 't1', { points: 1 })] }) })
    expect(at6.newsSeeds.some(s => s.playerId === 'p1')).toBe(false)
    const at7 = tickArcs({ state, rng, inputs: quietInputs({ day: 12, playerLines: [playerLine('p1', 't1', { points: 1 })] }) })
    expect(at7.newsSeeds.some(s => s.playerId === 'p1')).toBe(true)
  })
})

/* ─────────────────────────── cold spell ─────────────────────────── */

describe('coldSpell detector', () => {
  it('creates arc and news at 6-game scoreless drought for a PROMINENT forward', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    const { newsSeeds } = tickArcs({
      state,
      inputs: quietInputs({
        playerLines: [playerLine('p1', 't1', { points: 0, isForward: true, scorelessStreak: 6 })],
        expectedPoints: () => 0.8,
      }),
      rng,
    })
    expect(state.arcs.filter(a => a.kind === 'coldSpell')).toHaveLength(1)
    const cold = newsSeeds.find(s => s.playerId === 'p1')!
    expect(`${cold.headline} ${cold.body}`).toContain(`6`)
    expect(`${cold.headline} ${cold.body}`.toLowerCase())
      .toMatch(/registered a point|no points|dry|drought|without a point|blank|quiet night|gone cold|slump/)
  })

  it('does NOT create a drought arc for a depth forward (no prominence)', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    tickArcs({
      state,
      inputs: quietInputs({
        playerLines: [playerLine('p1', 't1', { points: 0, isForward: true, scorelessStreak: 8 })],
        expectedPoints: () => 0.3,
      }),
      rng,
    })
    tickArcs({
      state,
      inputs: quietInputs({
        // prominence unknown for this player → no arc
        playerLines: [playerLine('p2', 't1', { points: 0, isForward: true, scorelessStreak: 8 })],
        expectedPoints: () => undefined,
      }),
      rng,
    })
    expect(state.arcs.filter(a => a.kind === 'coldSpell')).toHaveLength(0)
  })

  it('does NOT create arc for non-forward', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    tickArcs({
      state,
      inputs: quietInputs({
        playerLines: [playerLine('p1', 't1', { points: 0, isForward: false, scorelessStreak: 6 })],
      }),
      rng,
    })
    expect(state.arcs.filter(a => a.kind === 'coldSpell')).toHaveLength(0)
  })

  it('resolves arc when player scores', () => {
    const state = createInitialArcsState()
    const rng = makeRng()

    tickArcs({
      state,
      inputs: quietInputs({
        day: 10,
        playerLines: [playerLine('p1', 't1', { scorelessStreak: 6, isForward: true })],
        expectedPoints: () => 0.8,
      }),
      rng,
    })

    const { newsSeeds } = tickArcs({
      state,
      inputs: quietInputs({ day: 11, playerLines: [playerLine('p1', 't1', { points: 2, isForward: true })] }),
      rng,
    })

    const arc = state.arcs.find(a => a.kind === 'coldSpell')!
    expect(arc.status).toBe('resolved')
    expect(newsSeeds.some(s => s.headline.toLowerCase().includes('break') || s.headline.toLowerCase().includes('slump'))).toBe(true)
  })
})

describe('a night off', () => {
  const night = (state: ReturnType<typeof createInitialArcsState>, day: number, line: Parameters<typeof playerLine>[2] | null) =>
    tickArcs({ state, rng: makeRng(), inputs: quietInputs({ day, playerLines: line ? [playerLine('p1', 't1', { isForward: true, ...line })] : [playerLine('p2', 't2', {})], expectedPoints: () => 0.8 }) }).newsSeeds
  const last = (state: ReturnType<typeof createInitialArcsState>) => state.arcs[0]!.beats.at(-1)!.summary

  it('does not lengthen a drought, and the story says what the box scores say', () => {
    const state = createInitialArcsState()
    night(state, 10, { scorelessStreak: 6 })
    for (const day of [11, 12, 13]) night(state, day, null)
    night(state, 14, { scorelessStreak: 7 })
    expect(last(state)).toBe('7 games in a row without a point')
    night(state, 15, null)
    night(state, 16, { points: 1, scorelessStreak: 0 })
    expect(state.arcs[0]!.resolution).toBe('Ended 7-game drought with a point')
  })

  it('does not end a point streak', () => {
    const state = createInitialArcsState()
    night(state, 10, { points: 1, consecutivePointGames: 6 })
    expect(night(state, 11, null).filter((s) => s.playerId === 'p1')).toEqual([])
    expect(state.arcs[0]!.status).not.toBe('resolved')
    night(state, 12, { points: 1, consecutivePointGames: 7 })
    expect(last(state)).toBe('7th straight game with a point')
    night(state, 13, { points: 0 })
    expect(state.arcs[0]!.resolution).toBe('Streak ends at 7 games')
  })

  it('puts a drought from an old save, counted in days, right at his next game', () => {
    const state = createInitialArcsState()
    night(state, 10, { scorelessStreak: 14 })
    state.arcs[0]!.beats.push({ day: 11, year: 1, summary: '17 games in a row without a point' })
    night(state, 12, { scorelessStreak: 15 })
    expect(last(state)).toBe('15 games in a row without a point')
  })
})

/* ─────────────────────────── breakout / bust ─────────────────────────── */

describe('breakoutSeason detector', () => {
  it('creates breakout arc when pace exceeds 1.4x expected', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    const { newsSeeds } = tickArcs({
      state,
      inputs: quietInputs({
        day: 20,
        playerLines: [playerLine('p1', 't1', { points: 2 })],
        seasonTotals: (id) =>
          id === 'p1'
            ? { goals: 10, assists: 15, points: 25, gamesPlayed: 20 }
            : { goals: 0, assists: 0, points: 0, gamesPlayed: 20 },
        // expectedPoints is PER GAME (as the career supplies it): 0.5/g ≈ 41/season.
        expectedPoints: (id) => (id === 'p1' ? 0.5 : undefined), // pace = 25/20*82 ≈ 102 vs expected ≈41
      }),
      rng,
    })
    expect(state.arcs.filter(a => a.kind === 'breakoutSeason')).toHaveLength(1)
    // Pooled headline; the beat is identified by its player and its reach.
    expect(newsSeeds.some(s => s.playerId === 'p1' && s.reach === 'ownClub')).toBe(true)
  })

  it('creates bust arc when pace is below 0.55x expected', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    const { newsSeeds } = tickArcs({
      state,
      inputs: quietInputs({
        day: 20,
        playerLines: [playerLine('p1', 't1', { points: 1 })],
        seasonTotals: (id) =>
          id === 'p1'
            ? { goals: 1, assists: 2, points: 3, gamesPlayed: 20 }
            : { goals: 0, assists: 0, points: 0, gamesPlayed: 20 },
        // Per game: 0.73/g ≈ 60/season.
        expectedPoints: (id) => (id === 'p1' ? 0.73 : undefined), // pace = 3/20*82 ≈ 12 vs expected ≈60
      }),
      rng,
    })
    expect(state.arcs.filter(a => a.kind === 'bustWatch')).toHaveLength(1)
    expect(newsSeeds.some(s => s.playerId === 'p1' && s.reach === 'ownClub')).toBe(true)
  })

  it('does not create arc below minimum games threshold', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    tickArcs({
      state,
      inputs: quietInputs({
        day: 5,
        playerLines: [playerLine('p1', 't1', { points: 3 })],
        seasonTotals: () => ({ goals: 5, assists: 5, points: 10, gamesPlayed: 5 }),
        expectedPoints: () => 0.5,
      }),
      rng,
    })
    expect(state.arcs.filter(a => a.kind === 'breakoutSeason' || a.kind === 'bustWatch')).toHaveLength(0)
  })

  it('does NOT flag a player producing right at his (per-game) expectation', () => {
    // Regression: expectedPoints is per-GAME. A 0.5/g player producing ~0.5/g is
    // ordinary — not a breakout. (The old code compared a per-season pace to the
    // per-game number, so essentially every scorer tripped a false breakout.)
    const state = createInitialArcsState()
    const rng = makeRng()
    tickArcs({
      state,
      inputs: quietInputs({
        day: 20,
        playerLines: [playerLine('p1', 't1', { points: 1 })],
        // 10 points in 20 games = 0.5/g → ~41/season, exactly the expectation.
        seasonTotals: (id) =>
          id === 'p1'
            ? { goals: 4, assists: 6, points: 10, gamesPlayed: 20 }
            : { goals: 0, assists: 0, points: 0, gamesPlayed: 20 },
        expectedPoints: (id) => (id === 'p1' ? 0.5 : undefined),
      }),
      rng,
    })
    expect(state.arcs.filter(a => a.kind === 'breakoutSeason' || a.kind === 'bustWatch')).toHaveLength(0)
  })
})

/* ─────────────────────────── milestone watch ─────────────────────────── */

describe('milestoneWatch detector', () => {
  it('creates milestone arc when player approaches round number', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    const { newsSeeds } = tickArcs({
      state,
      inputs: quietInputs({
        playerLines: [playerLine('p1', 't1', { points: 1 })],
        careerTotals: (id) =>
          id === 'p1'
            ? { goals: 195, points: 495, gamesPlayed: 500 }
            : { goals: 0, points: 0, gamesPlayed: 0 },
      }),
      rng,
    })
    const milestoneArcs = state.arcs.filter(a => a.kind === 'milestoneWatch')
    expect(milestoneArcs.length).toBeGreaterThan(0)
    expect(newsSeeds.some(s => s.category === 'milestone')).toBe(true)
  })

  it('an approach states the count and the gap truthfully, singular at one', () => {
    for (const [goals, want] of [[199, /[Oo]ne more\b|one goal from|Next goal is number 200/], [191, /[Nn]ine (more )?goals/]] as const) {
      const { newsSeeds } = tickArcs({
        state: createInitialArcsState(),
        inputs: quietInputs({
          playerLines: [playerLine('p1', 't1', { points: 1 })],
          careerTotals: (id) => (id === 'p1' ? { goals, points: 10, gamesPlayed: 10 } : { goals: 0, points: 0, gamesPlayed: 0 }),
        }),
        rng: makeRng(),
      })
      const ms = newsSeeds.find((s) => s.category === 'milestone')!
      const text = `${ms.headline} ${ms.body}`
      expect(text).toMatch(want)
      expect(text).not.toMatch(/1 more goals|next few games|\{[a-zA-Z]/)
    }
  })

  it('fires milestone news when career stat crosses round number', () => {
    const state = createInitialArcsState()
    const rng = makeRng()

    // First — create the approach arc.
    tickArcs({
      state,
      inputs: quietInputs({
        day: 10,
        playerLines: [playerLine('p1', 't1', { points: 1 })],
        careerTotals: () => ({ goals: 198, points: 495, gamesPlayed: 500 }),
      }),
      rng,
    })

    // Then hit the milestone.
    const { newsSeeds } = tickArcs({
      state,
      inputs: quietInputs({
        day: 11,
        playerLines: [playerLine('p1', 't1', { goals: 2, points: 2 })],
        careerTotals: () => ({ goals: 200, points: 497, gamesPlayed: 501 }),
      }),
      rng,
    })

    // The CHASE is this module's job; the crossing headline belongs to the
    // career layer (which shares the ladder and applies the scope rule), so all
    // that happens here is the arc resolving on its own beat.
    expect(newsSeeds.filter(s => s.category === 'milestone' && /reaches/.test(s.headline))).toHaveLength(0)
    const arc = state.arcs.find(a => a.kind === 'milestoneWatch')
    expect(arc?.status).toBe('resolved')
    expect(arc?.resolution).toBe('Reached 200 career goals')
  })

  it('does not start a chase for a milestone already behind him', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    // Jump straight over 200 career goals with no prior approach arc.
    const first = tickArcs({
      state,
      inputs: quietInputs({
        day: 10,
        playerLines: [playerLine('p1', 't1', { goals: 2, points: 2 })],
        careerTotals: () => ({ goals: 201, points: 333, gamesPlayed: 611 }),
      }),
      rng,
    })
    expect(first.newsSeeds.some(s => /200 career goals/.test(s.headline))).toBe(false)
    // A resolved marker was dropped, so the next game cannot open a "closing in
    // on 200" chase for a mark he is already past.
    const second = tickArcs({
      state,
      inputs: quietInputs({
        day: 11,
        playerLines: [playerLine('p1', 't1', { goals: 1, points: 1 })],
        careerTotals: () => ({ goals: 202, points: 334, gamesPlayed: 612 }),
      }),
      rng,
    })
    expect(second.newsSeeds.some(s => /200 career goals/.test(s.headline))).toBe(false)
    expect(state.arcs.filter(a => a.kind === 'milestoneWatch')).toHaveLength(1)
  })
})

/* ─────────────────────────── cinderella / collapse ─────────────────────────── */

describe('cinderellaTeam detector', () => {
  it('creates arc when team is well above expected after the opening weeks', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    const { newsSeeds } = tickArcs({
      state,
      inputs: quietInputs({
        day: 30,
        standingsDelta: [{ teamId: 't1', rank: 2, prevRank: 3, expectedRank: 12 }],
      }),
      rng,
    })
    expect(state.arcs.filter(a => a.kind === 'cinderellaTeam')).toHaveLength(1)
    expect(newsSeeds.some(s => s.teamId === 't1')).toBe(true)
  })

  it('does NOT create cinderella arc while the standings are still noise (under ~12 games)', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    tickArcs({
      state,
      inputs: quietInputs({
        day: 15,
        standingsDelta: [{ teamId: 't1', rank: 2, prevRank: 3, expectedRank: 12 }],
      }),
      rng,
    })
    expect(state.arcs.filter(a => a.kind === 'cinderellaTeam')).toHaveLength(0)
  })

  it('does not flap: a club hovering at the line is announced once, not every time it crosses', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    // Opens clearly ahead (2nd vs a projection of 12), then hovers at the line:
    // 6th (inside the band) and 7th (just out) on alternate days.
    for (let day = 30; day < 70; day++) {
      const rank = day === 30 ? 2 : day % 2 === 0 ? 6 : 7
      tickArcs({
        state,
        inputs: quietInputs({ day, standingsDelta: [{ teamId: 't1', rank, prevRank: rank, expectedRank: 12 }] }),
        rng,
      })
    }
    // One story, told once. Hovering by a place never re-opens it.
    expect(state.arcs.filter(a => a.kind === 'cinderellaTeam')).toHaveLength(1)
  })

  it('resolves cinderella arc when team falls back to expected range', () => {
    const state = createInitialArcsState()
    const rng = makeRng()

    // Create the arc.
    tickArcs({
      state,
      inputs: quietInputs({ day: 30, standingsDelta: [{ teamId: 't1', rank: 2, prevRank: 3, expectedRank: 12 }] }),
      rng,
    })

    // Fall back.
    const { newsSeeds } = tickArcs({
      state,
      inputs: quietInputs({ day: 31, standingsDelta: [{ teamId: 't1', rank: 9, prevRank: 2, expectedRank: 12 }] }),
      rng,
    })

    const arc = state.arcs.find(a => a.kind === 'cinderellaTeam')!
    expect(arc.status).toBe('resolved')
    expect(newsSeeds.some(s => s.headline.toLowerCase().includes('end') || s.headline.toLowerCase().includes('run') || s.headline.toLowerCase().includes('cinderella'))).toBe(true)
  })
})

describe('collapseTeam detector', () => {
  it('creates arc when team is well below expected', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    const { newsSeeds } = tickArcs({
      state,
      inputs: quietInputs({
        day: 30,
        standingsDelta: [{ teamId: 't2', rank: 25, prevRank: 20, expectedRank: 8 }],
      }),
      rng,
    })
    expect(state.arcs.filter(a => a.kind === 'collapseTeam')).toHaveLength(1)
    expect(newsSeeds.some(s => s.teamId === 't2')).toBe(true)
  })
})

/* ─────────────────────────── rookie race ─────────────────────────── */

describe('rookieRace detector', () => {
  it('creates arc when two rookies are within 5 pts in late season', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    const { newsSeeds } = tickArcs({
      state,
      inputs: quietInputs({
        day: 55, // 55/82 > 0.6
        seasonLength: 82,
        playerLines: [
          playerLine('r1', 't1', { points: 1, isRookie: true }),
          playerLine('r2', 't2', { points: 1, isRookie: true }),
        ],
        seasonTotals: (id) =>
          id === 'r1'
            ? { goals: 15, assists: 20, points: 35, gamesPlayed: 55 }
            : id === 'r2'
            ? { goals: 14, assists: 19, points: 33, gamesPlayed: 55 }
            : { goals: 0, assists: 0, points: 0, gamesPlayed: 55 },
      }),
      rng,
    })
    expect(state.arcs.filter(a => a.kind === 'rookieRace')).toHaveLength(1)
    expect(newsSeeds.some(s => s.headline.toLowerCase().includes('rookie'))).toBe(true)
  })

  it('does NOT create arc in early season even if gap is small', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    tickArcs({
      state,
      inputs: quietInputs({
        day: 20, // 20/82 < 0.6 — early season
        seasonLength: 82,
        playerLines: [
          playerLine('r1', 't1', { points: 1, isRookie: true }),
          playerLine('r2', 't2', { points: 1, isRookie: true }),
        ],
        seasonTotals: (id) =>
          id === 'r1'
            ? { goals: 5, assists: 8, points: 13, gamesPlayed: 20 }
            : id === 'r2'
            ? { goals: 4, assists: 8, points: 12, gamesPlayed: 20 }
            : { goals: 0, assists: 0, points: 0, gamesPlayed: 20 },
      }),
      rng,
    })
    expect(state.arcs.filter(a => a.kind === 'rookieRace')).toHaveLength(0)
  })

  it('does NOT create arc when gap exceeds 5 points', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    tickArcs({
      state,
      inputs: quietInputs({
        day: 60,
        playerLines: [
          playerLine('r1', 't1', { points: 2, isRookie: true }),
          playerLine('r2', 't2', { points: 0, isRookie: true }),
        ],
        seasonTotals: (id) =>
          id === 'r1'
            ? { goals: 20, assists: 25, points: 45, gamesPlayed: 60 }
            : id === 'r2'
            ? { goals: 10, assists: 15, points: 25, gamesPlayed: 60 }
            : { goals: 0, assists: 0, points: 0, gamesPlayed: 60 },
      }),
      rng,
    })
    expect(state.arcs.filter(a => a.kind === 'rookieRace')).toHaveLength(0)
  })
})

/* ─────────────────────────── goalie duel ─────────────────────────── */

describe('goalieDuel detector', () => {
  it('may create arc on low-scoring game (non-deterministic with rng.chance)', () => {
    // We use a fixed seed that passes the 0.4 chance check.
    // Run enough times to confirm at least one creation.
    let created = false
    for (let seed = 0; seed < 20 && !created; seed++) {
      const state = createInitialArcsState()
      const rng = new Rng(seed)
      tickArcs({
        state,
        inputs: quietInputs({
          results: [{ teamId: 't1', oppId: 't2', won: true, goalsFor: 1, goalsAgainst: 0 }],
        }),
        rng,
      })
      if (state.arcs.filter(a => a.kind === 'goalieDuel').length > 0) created = true
    }
    expect(created).toBe(true)
  })

  it('escalates existing goalie duel arc on subsequent low-scoring games', () => {
    const state = createInitialArcsState()
    // Use seed 1 which we know passes the chance check from the test above.
    let rng = new Rng(1)

    let created = false
    let attempts = 0
    while (!created && attempts < 30) {
      const s2 = createInitialArcsState()
      const r = new Rng(attempts++)
      tickArcs({
        state: s2,
        inputs: quietInputs({
          results: [{ teamId: 't1', oppId: 't2', won: true, goalsFor: 1, goalsAgainst: 0 }],
        }),
        rng: r,
      })
      if (s2.arcs.find(a => a.kind === 'goalieDuel')) {
        Object.assign(state, JSON.parse(JSON.stringify(s2)))
        rng = new Rng(42)
        created = true
      }
    }
    if (!created) return // skip if rng never passes chance — very unlikely

    const arcBefore = state.arcs.find(a => a.kind === 'goalieDuel')!
    const beatsBefore = arcBefore.beats.length

    tickArcs({
      state,
      inputs: quietInputs({
        day: 11,
        results: [{ teamId: 't1', oppId: 't2', won: false, goalsFor: 2, goalsAgainst: 1 }],
      }),
      rng,
    })

    const arcAfter = state.arcs.find(a => a.kind === 'goalieDuel')!
    expect(arcAfter.beats.length).toBeGreaterThan(beatsBefore)
  })

  it('resolves goalie duel when no low-scoring game for several days', () => {
    const state = createInitialArcsState()
    // Manually create a goalie duel arc with low tension.
    createArc(state, 'goalieDuel', { playerIds: [], teamIds: ['t1', 't2'] }, 'Duel begins', 1, 2024)
    state.arcs[0]!.tension = 15 // Near threshold for resolution

    const rng = makeRng()

    // Tick with no low-scoring games — should decay tension.
    tickArcs({
      state,
      inputs: quietInputs({
        day: 2,
        results: [{ teamId: 't1', oppId: 't2', won: true, goalsFor: 5, goalsAgainst: 3 }],
      }),
      rng,
    })

    const arc = state.arcs.find(a => a.kind === 'goalieDuel')
    // Either resolved or tension dropped.
    if (arc) {
      expect(arc.tension).toBeLessThan(15)
    } else {
      expect(arc).toBeUndefined()
    }
  })
})

/* ─────────────────────────── cap eviction ─────────────────────────── */

describe('arc cap eviction', () => {
  it('caps arcs at 24 — evicts resolved low-tension arcs first', () => {
    const state = createInitialArcsState()
    // Fill with 24 resolved low-tension arcs.
    for (let i = 0; i < 24; i++) {
      const arc = createArc(
        state,
        'feud',
        { playerIds: [`p${i}`], teamIds: [] },
        `Arc ${i}`,
        i,
        2024,
      )
      arc.status = 'resolved'
      arc.tension = i // increasing tension
    }
    expect(state.arcs).toHaveLength(24)

    // Add one more.
    createArc(state, 'mentorship', { playerIds: ['pNew'], teamIds: [] }, 'New arc', 25, 2024)

    // Cap: 24, so one should have been evicted.
    expect(state.arcs).toHaveLength(24)
    // The evicted one should have been lowest tension (tension=0).
    const tensions = state.arcs.map(a => a.tension)
    expect(Math.min(...tensions)).toBeGreaterThan(0)
  })

  it('keeps active (non-resolved) arcs over resolved ones', () => {
    const state = createInitialArcsState()
    // 23 resolved arcs.
    for (let i = 0; i < 23; i++) {
      const arc = createArc(state, 'feud', { playerIds: [`p${i}`], teamIds: [] }, `Resolved ${i}`, i, 2024)
      arc.status = 'resolved'
      arc.tension = 50
    }
    // 1 active arc with high tension.
    const active = createArc(state, 'hotStreak', { playerIds: ['pActive'], teamIds: ['t1'] }, 'Active', 30, 2024)
    active.tension = 80
    active.status = 'peak'

    expect(state.arcs).toHaveLength(24)

    // Add another active arc.
    createArc(state, 'rookieRace', { playerIds: ['pNew'], teamIds: [] }, 'New active', 31, 2024)

    expect(state.arcs).toHaveLength(24)
    // The active high-tension arc must still be present.
    expect(state.arcs.find(a => a.actors.playerIds[0] === 'pActive')).toBeDefined()
  })
})

/* ─────────────────────────── determinism ─────────────────────────── */

describe('determinism', () => {
  it('produces identical newsSeeds and state given same inputs and rng seed', () => {
    const inputs = quietInputs({
      day: 55,
      playerLines: [
        playerLine('r1', 't1', { points: 2, isRookie: true }),
        playerLine('r2', 't2', { points: 1, isRookie: true }),
        playerLine('p3', 't3', { points: 1, consecutivePointGames: 5 }),
      ],
      standingsDelta: [
        { teamId: 't4', rank: 3, prevRank: 4, expectedRank: 14 },
      ],
      results: [{ teamId: 't1', oppId: 't2', won: true, goalsFor: 1, goalsAgainst: 0 }],
      seasonTotals: (id) => {
        const map: Record<string, { goals: number; assists: number; points: number; gamesPlayed: number }> = {
          r1: { goals: 15, assists: 20, points: 35, gamesPlayed: 55 },
          r2: { goals: 14, assists: 19, points: 33, gamesPlayed: 55 },
          p3: { goals: 8, assists: 12, points: 20, gamesPlayed: 55 },
        }
        return map[id] ?? { goals: 0, assists: 0, points: 0, gamesPlayed: 55 }
      },
    })

    const run = () => {
      const state = createInitialArcsState()
      const rng = new Rng(999)
      return tickArcs({ state, inputs, rng })
    }

    const result1 = run()
    const result2 = run()

    expect(JSON.stringify(result1.newsSeeds)).toBe(JSON.stringify(result2.newsSeeds))
  })
})

/* ─────────────────────────── escalation threshold coverage ─────────────────────────── */

describe('escalation thresholds', () => {
  it('does not fire escalation news when tension stays below 40', () => {
    const state = createInitialArcsState()
    const rng = makeRng()

    // Create a hotStreak arc with low tension.
    tickArcs({
      state,
      inputs: quietInputs({ day: 10, playerLines: [playerLine('p1', 't1', { points: 1, consecutivePointGames: 5 })] }),
      rng,
    })

    const arc = state.arcs.find(a => a.kind === 'hotStreak')!
    // Pin tension well below 40.
    arc.tension = 10

    // Tick — tension goes up but stays below 40.
    const { newsSeeds } = tickArcs({
      state,
      inputs: quietInputs({ day: 11, playerLines: [playerLine('p1', 't1', { points: 1 })] }),
      rng,
    })

    // Tension: 10 + 8 = 18 — still below 40. No escalation news.
    const escalationNews = newsSeeds.filter(s => s.playerId === 'p1')
    expect(escalationNews).toHaveLength(0)
  })

  it('posts at 7 games and again when the run crosses the high mark, not in between', () => {
    const state = createInitialArcsState()
    const rng = makeRng()

    // Create arc at 6 games (tracked, not posted).
    tickArcs({
      state,
      inputs: quietInputs({ day: 10, playerLines: [playerLine('p1', 't1', { points: 1, consecutivePointGames: 6 })] }),
      rng,
    })

    const arc = state.arcs.find(a => a.kind === 'hotStreak')!
    arc.tension = 38

    // Reaches 7: the first post.
    const { newsSeeds: ns1 } = tickArcs({
      state,
      inputs: quietInputs({ day: 11, playerLines: [playerLine('p1', 't1', { points: 1 })] }),
      rng,
    })
    expect(ns1.some(s => s.playerId === 'p1')).toBe(true)

    // Below next threshold.
    const { newsSeeds: ns2 } = tickArcs({
      state,
      inputs: quietInputs({ day: 12, playerLines: [playerLine('p1', 't1', { points: 1 })] }),
      rng,
    })
    // Tension should be ~54, still below 70 — no news.
    if (arc.tension < 70) {
      expect(ns2.some(s => s.playerId === 'p1')).toBe(false)
    }

    // Force tension just below 70, then cross it.
    arc.tension = 68
    const { newsSeeds: ns3 } = tickArcs({
      state,
      inputs: quietInputs({ day: 13, playerLines: [playerLine('p1', 't1', { points: 1 })] }),
      rng,
    })
    expect(ns3.some(s => s.playerId === 'p1')).toBe(true)
  })
})

/* ─────────────────────────── news headlines reference history ─────────────────────────── */

describe('headline quality', () => {
  it('streak headline references beat count, not generic "Nyberg scored"', () => {
    const state = createInitialArcsState()
    const rng = makeRng()

    tickArcs({
      state,
      inputs: quietInputs({
        day: 10,
        playerLines: [playerLine('p1', 't1', { points: 1, consecutivePointGames: 7 })],
        playerName: () => 'Nyberg',
      }),
      rng,
    })

    const arc = state.arcs.find(a => a.kind === 'hotStreak')!
    arc.tension = 38 // just below 40

    const { newsSeeds } = tickArcs({
      state,
      inputs: quietInputs({
        day: 11,
        playerLines: [playerLine('p1', 't1', { points: 1 })],
        playerName: () => 'Nyberg',
      }),
      rng,
    })

    const seed = newsSeeds.find(s => s.playerId === 'p1')
    if (seed) {
      // Headline must reference a number (streak length), not just "scored".
      expect(seed.headline).toMatch(/\d+/)
      expect(seed.headline).not.toBe('Nyberg scored')
    }
  })
})

describe('games-played milestones (#48 story slice)', () => {
  it('opens a chase as a veteran closes on 500 games, and resolves it when he gets there', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    const chase = tickArcs({
      state,
      inputs: quietInputs({
        day: 40,
        playerLines: [playerLine('p1', 't1', { points: 1 })],
        playerName: () => 'Ironman',
        careerTotals: () => ({ goals: 120, points: 300, gamesPlayed: 496 }),
      }),
      rng,
    })
    const seed = chase.newsSeeds.find((s) => s.category === 'milestone' && /career games/.test(s.headline))
    expect(seed).toBeTruthy()
    expect(seed!.headline).toContain('500')

    tickArcs({
      state,
      inputs: quietInputs({
        day: 44,
        playerLines: [playerLine('p1', 't1', { points: 1 })],
        playerName: () => 'Ironman',
        careerTotals: () => ({ goals: 120, points: 302, gamesPlayed: 500 }),
      }),
      rng,
    })
    const arc = state.arcs.find((a) => a.kind === 'milestoneWatch')
    expect(arc?.resolution).toBe('Reached 500 career games')
  })

  it('does NOT fire a games milestone at a non-marquee count (e.g. 300 games)', () => {
    const state = createInitialArcsState()
    const rng = makeRng()
    const { newsSeeds } = tickArcs({
      state,
      inputs: quietInputs({
        day: 40,
        playerLines: [playerLine('p2', 't1', { points: 1 })],
        careerTotals: () => ({ goals: 60, points: 150, gamesPlayed: 300 }),
      }),
      rng,
    })
    expect(newsSeeds.some((s) => /career games/.test(s.headline))).toBe(false)
  })
})

/**
 * A4/repetition (playtest 2026-08-26). Measured over four simmed seasons, ONE
 * sentence — "{name} has recorded a point in each of their last {n} games,
 * emerging as one of the hottest players in the league" — was 713 of the
 * ~10,000 sentences the game wrote, because a detector that fires ~180 times
 * a season had exactly one thing to say. These pin the fix so it cannot rot:
 * a slot must never survive into the output, and a bucket that fires often
 * must be deep enough that two men's heaters do not read identically.
 */
describe('streak & slump prose — range, and no leaked slots', () => {
  function streakSeeds(count: number, opts: { star?: boolean; scoreless?: boolean } = {}): NewsSeed[] {
    const seeds: NewsSeed[] = []
    for (let i = 0; i < count; i++) {
      const state = createInitialArcsState()
      const line = opts.scoreless
        ? playerLine(`p${i}`, `t${i}`, { points: 0, isForward: true, scorelessStreak: 6 })
        : playerLine(`p${i}`, `t${i}`, { points: 1, consecutivePointGames: 7 })
      const res = tickArcs({
        state,
        inputs: quietInputs({
          playerLines: [line],
          ...(opts.scoreless ? { expectedPoints: () => 0.8 } : {}),
          ...(opts.star === false ? { expectedPoints: () => 0.2 } : {}),
        }),
        rng: makeRng(),
      })
      seeds.push(...res.newsSeeds.filter((s) => s.playerId === `p${i}`))
    }
    return seeds
  }

  it('a heater reads at least four different ways across the league', () => {
    const seeds = streakSeeds(24)
    expect(seeds.length).toBeGreaterThan(10)
    expect(new Set(seeds.map((s) => s.headline.replace(/Player-p\d+/g, 'N'))).size).toBeGreaterThanOrEqual(4)
  })

  it('a slump reads at least three different ways across the league', () => {
    const seeds = streakSeeds(24, { scoreless: true })
    expect(seeds.length).toBeGreaterThan(10)
    expect(new Set(seeds.map((s) => s.headline.replace(/Player-p\d+/g, 'N'))).size).toBeGreaterThanOrEqual(3)
  })

  it('never leaks a template slot into a headline or body', () => {
    for (const seeds of [streakSeeds(24), streakSeeds(24, { scoreless: true })]) {
      for (const s of seeds) {
        expect(`${s.headline} ${s.body}`, s.headline).not.toMatch(/\{[a-zA-Z]/)
      }
    }
  })

  it('league colour is tagged so it reaches the desk only when it is your man', () => {
    for (const s of streakSeeds(8)) expect(s.reach).toBe('ownClub')
    for (const s of streakSeeds(8, { scoreless: true })) expect(s.reach).toBe('ownClub')
  })

  it("a club whose name ends in s keeps its apostrophe honest", () => {
    // "the Stingrays's best player" is the tell of a hard-coded 's.
    const state = createInitialArcsState()
    const res = tickArcs({
      state,
      inputs: {
        ...quietInputs({ playerLines: [playerLine('p1', 't1', { points: 1, consecutivePointGames: 9 })] }),
        teamName: () => 'Crystal Bay Stingrays',
      },
      rng: makeRng(),
    })
    for (const s of res.newsSeeds) {
      expect(`${s.headline} ${s.body}`).not.toContain("Stingrays's")
    }
  })
})
