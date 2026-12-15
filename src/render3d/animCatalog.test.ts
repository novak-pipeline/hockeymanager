/**
 * Animation selection + blending helpers (pure): which authored clip an event
 * plays, how clips mask onto the skeleton, and how weights evolve.
 */
import { describe, it, expect } from 'vitest'
import {
  CLIPS,
  SKATER_CLIPS,
  GOALIE_CLIPS,
  maskWeight,
  envelope,
  shotClipFor,
  SHOT_VARIANTS,
  saveClipFor,
  beatenClipFor,
  distToBoards,
  hitPlan,
  hitPushDir,
  scorerClip,
  locomotionWeights,
  wantsHockeyStop,
  withMocapClips,
  hash01,
  BOARDS_PIN_FT,
} from './animCatalog'
import { planCues, extractActionCues, type ActionCue } from './choreo'
import { asPlayerId, type GameStream } from '@domain'

describe('clip catalogue', () => {
  it('covers the full brief: locomotion, puck skills, hitting, goalie, celebrations, broadcast moments', () => {
    for (const n of [
      'skate_stride', 'skate_glide', 'skate_crossover_L', 'skate_crossover_R', 'skate_back', 'hockey_stop', 'stickhandle',
      'shot_wrist', 'shot_slap', 'shot_onetimer', 'pass', 'faceoff_crouch', 'faceoff_draw',
      'check', 'check_boards', 'hit_stagger', 'hit_stumble', 'hit_fall', 'getup', 'pinned_boards',
      'celly_fistpump', 'celly_armsup', 'celly_hug', 'celly_knee', 'celly_knee_low', 'celly_pump', 'celly_wide', 'celly_stick', 'celly_calm', 'celly_glass', 'celly_huddle', 'mate_open', 'mate_hug', 'mate_cheer', 'rookie_lap', 'salute', 'bench_standup',
    ]) expect(SKATER_CLIPS).toContain(n)
    for (const n of ['g_stance', 'g_butterfly', 'g_glove_save', 'g_blocker_save', 'g_pad_save', 'g_scramble', 'g_dejected']) {
      expect(GOALIE_CLIPS).toContain(n)
    }
  })

  it('every one-shot with a contact frame puts it inside the clip, and chained clips exist', () => {
    for (const [name, m] of Object.entries(CLIPS)) {
      if (m.contact !== undefined) expect(m.contact, name).toBeGreaterThanOrEqual(0)
      if (m.next) expect(CLIPS[m.next], name).toBeDefined()
      expect(m.fadeIn).toBeGreaterThanOrEqual(0)
      expect(m.fadeOut).toBeGreaterThan(0)
    }
  })
})

describe('layer masks', () => {
  it('upper-body clips never touch the legs; lower never touch the arms; nothing touches root', () => {
    expect(maskWeight('upper', 'thigh_L')).toBe(0)
    expect(maskWeight('upper', 'hips')).toBe(0)
    expect(maskWeight('upper', 'stick')).toBe(1)
    expect(maskWeight('upper', 'forearm_R')).toBe(1)
    expect(maskWeight('lower', 'forearm_R')).toBe(0)
    expect(maskWeight('lower', 'shin_R')).toBe(1)
    expect(maskWeight('full', 'shin_R')).toBe(1)
    for (const m of ['upper', 'lower', 'full'] as const) expect(maskWeight(m, 'root')).toBe(0)
  })
})

describe('envelope', () => {
  it('fades in, holds at 1, fades out, and is continuous', () => {
    expect(envelope(0, 1, 0.2, 0.2)).toBe(0)
    expect(envelope(0.5, 1, 0.2, 0.2)).toBe(1)
    expect(envelope(1, 1, 0.2, 0.2)).toBe(0)
    let prev = 0
    for (let t = 0; t <= 1.0001; t += 0.01) {
      const w = envelope(t, 1, 0.2, 0.2)
      expect(Math.abs(w - prev)).toBeLessThan(0.1)
      prev = w
    }
  })
  it('hold extends the end pose', () => {
    expect(envelope(1.3, 1, 0.1, 0.1, 0.5)).toBe(1)
    expect(envelope(1.51, 1, 0.1, 0.1, 0.5)).toBe(0)
  })
})

describe('shot selection', () => {
  it('a shot right after a pass to the shooter is a one-timer', () => {
    expect(shotClipFor(20, 0.4)).toBe('shot_onetimer')
    expect(shotClipFor(60, 0.4)).toBe('shot_onetimer')
  })
  it('point shots are slapshots, close shots wristers', () => {
    expect(shotClipFor(55, null)).toBe('shot_slap')
    expect(shotClipFor(18, null)).toBe('shot_wrist')
    expect(shotClipFor(18, 3)).toBe('shot_wrist') // the pass was long ago
  })
  it('every engine shot type has its own clips, variants picked stably per player + shot', () => {
    for (const [type, clips] of Object.entries(SHOT_VARIANTS)) {
      const seen = new Set<string>()
      for (let i = 0; i < 40; i++) {
        const c = shotClipFor(30, null, 0.8, type, `p${i}@${i * 3.1}`)
        expect(clips).toContain(c)
        expect(shotClipFor(30, null, 0.8, type, `p${i}@${i * 3.1}`)).toBe(c)
        seen.add(c)
      }
      expect(seen.size).toBe(clips.length) // every variant actually shows up
      for (const c of clips) expect(SKATER_CLIPS).toContain(c)
    }
    expect(shotClipFor(12, null, 0.8, 'deflection')).toBe('shot_tip')
  })
})

describe('save selection', () => {
  it('glove side high → glove save, blocker side high → blocker save, low wide → pad save', () => {
    // find ids that hash high / low so the test is independent of the hash constants
    let hi = '', lo = ''
    for (let i = 0; i < 200 && (!hi || !lo); i++) {
      const id = 'g' + i
      if (!hi && hash01(id) > 0.9) hi = id
      if (!lo && hash01(id) < 0.1) lo = id
    }
    expect(saveClipFor(1.5, 30, hi, false)).toBe('g_glove_save')
    expect(saveClipFor(-1.5, 30, hi, false)).toBe('g_blocker_save')
    expect(saveClipFor(1.5, 10, lo, false)).toBe('g_pad_save')
    expect(saveClipFor(0.2, 10, lo, false)).toBe('g_butterfly')
  })
  it('some wide rebounds become scrambles (not every one)', () => {
    const ids = Array.from({ length: 60 }, (_, i) => 'r' + i)
    const n = ids.filter((id) => saveClipFor(3, 10, id, true) === 'g_scramble').length
    expect(n).toBeGreaterThan(10)
    expect(n).toBeLessThan(50)
    expect(ids.some((id) => saveClipFor(1, 10, id, true) === 'g_scramble')).toBe(false)
  })
})

describe('boards + hits', () => {
  it('distance to the rounded boards', () => {
    expect(distToBoards(0, 0)).toBeCloseTo(42.5)
    expect(distToBoards(0, 40)).toBeCloseTo(2.5)
    expect(distToBoards(98, 0)).toBeCloseTo(2)
    // corner: the rounded corner is further in than the square one
    expect(distToBoards(95, 38)).toBeLessThan(0)
    expect(distToBoards(80, 30)).toBeGreaterThan(0)
  })
  it('a hit near the boards pins; in open ice hardness grows with relative speed', () => {
    const pin = hitPlan(20, BOARDS_PIN_FT - 1)
    expect(pin.pinned).toBe(true)
    expect(pin.hitter).toBe('check_boards')
    expect(pin.target).toBe('pinned_boards')
    expect(hitPlan(5, 30).target).toBe('hit_stagger')
    expect(hitPlan(16, 30).target).toBe('hit_stumble')
    expect(hitPlan(28, 30).target).toBe('hit_fall')
    expect(hitPlan(28, 30).hitter).toBe('check')
    expect(hitPlan(40, 30).hardness).toBe(1)
    expect(hitPlan(0, 30).hardness).toBe(0)
  })
  it('the engine\'s force + kind win over the closing-speed guess (agent engine)', () => {
    // a slow closing speed but a thunderous hit → knocked down
    expect(hitPlan(2, 30, 0.9, 'openIce').target).toBe('hit_fall')
    // near the boards but an open-ice hit → not pinned
    expect(hitPlan(20, BOARDS_PIN_FT - 1, 0.5, 'openIce').pinned).toBe(false)
    // a boards pin even a few feet off the wall
    expect(hitPlan(20, 30, 0.5, 'boards').target).toBe('pinned_boards')
    // a battle is a shove, never a knockdown
    const b = hitPlan(30, 30, 1, 'battle')
    expect(b.target).toBe('hit_stagger')
    expect(b.hardness).toBeLessThanOrEqual(0.4)
  })

  it('the target goes down the way the impulse pushes him (film C3)', () => {
    // facing +Z (angle 0): hit from the front pushes him back, from behind forward, from his right to his left
    expect(hitPushDir(0, -1, 0)).toBe('back')
    expect(hitPushDir(0, 1, 0)).toBe('forward')
    expect(hitPushDir(1, 0, 0)).toBe('left') // his left is +X at angle 0
    expect(hitPushDir(-1, 0, 0)).toBe('right')
    expect(hitPushDir(1, 0, Math.PI / 2)).toBe('forward') // facing +X
    expect(hitPlan(28, 30, undefined, undefined, 'back').target).toBe('hit_fall')
    expect(hitPlan(28, 30, undefined, undefined, 'forward').target).toBe('hit_fall_fwd')
    expect(hitPlan(28, 30, undefined, undefined, 'left').target).toBe('hit_fall_side_L')
    expect(hitPlan(28, 30, undefined, undefined, 'right').target).toBe('hit_fall_side_R')
    expect(hitPlan(16, 30, undefined, undefined, 'forward').target).toBe('hit_stumble_fwd')
  })

  it("the engine's knockdown decides the fall (agent engine)", () => {
    expect(hitPlan(2, 30, 0.2, 'openIce', 'back', true).target).toBe('hit_fall')
    expect(hitPlan(30, 30, 1, 'openIce', 'back', false).target).toBe('hit_stumble')
    // knocked down on the wall: he folds into the boards
    const w = hitPlan(20, 30, 0.8, 'boards', 'back', true)
    expect(w.target).toBe('hit_fall_fwd')
    expect(w.pinned).toBe(true)
    // a battle with a knockdown still goes down
    expect(hitPlan(10, 30, 0.5, 'battle', 'left', true).target).toBe('hit_fall_side_L')
    for (const t of ['hit_fall_fwd', 'hit_fall_side_L', 'hit_fall_side_R', 'hit_stumble_fwd', 'getup_knees']) expect(SKATER_CLIPS).toContain(t)
  })

  it('uses the agent engine’s pinned: a boards hit that did not pin him bounces him off', () => {
    expect(hitPlan(20, 30, 0.6, 'boards', 'back', false, true).target).toBe('pinned_boards')
    const off = hitPlan(20, 30, 0.6, 'boards', 'back', false, false)
    expect(off.pinned).toBe(false)
    expect(off.target).toBe('hit_stumble')
    expect(hitPlan(20, 30, 0.2, 'boards', 'back', false, false).target).toBe('hit_stagger')
    // knocked down on the wall still folds into it
    expect(hitPlan(20, 30, 0.9, 'boards', 'back', true, false).target).toBe('hit_fall_fwd')
    // agent hits without the flags: not knocked down, not pinned
    const [c] = extractActionCues([{ type: 'hit', period: 1, t: 5, by: asPlayerId('a'), on: asPlayerId('b'), pos: { x: 0.9, y: 0.95 }, force: 0.95, kind: 'boards' }])
    expect([c!.knockdown, c!.pinned]).toEqual([false, false])
  })

  it('reads the knockdown as a hit flag or a separate event (tolerant)', () => {
    const P = asPlayerId
    const cues = extractActionCues([
      { type: 'hit', period: 1, t: 5, by: P('a'), on: P('b'), pos: { x: 0, y: 0 }, force: 0.4, knockdown: true } as unknown as GameStream[number],
      { type: 'hit', period: 1, t: 9, by: P('c'), on: P('d'), pos: { x: 0, y: 0 }, force: 0.9 },
      { type: 'knockdown', period: 1, t: 9.3, player: 'd' } as unknown as GameStream[number],
      { type: 'knockdown', period: 1, t: 30, player: 'e', pos: { x: 0.1, y: 0 } } as unknown as GameStream[number],
    ]).filter((c) => c.kind === 'hit')
    expect(cues.map((c) => [c.targetId, c.knockdown])).toEqual([['b', true], ['d', true], ['e', true]])
    expect(planCues(cues)[2]!.clip).toBeNull() // no hitter to animate
  })
})

describe('celebrations', () => {
  it('a goal keeps its celebration, a player has a favourite but not every time, and the knee and the pump lead', () => {
    expect(scorerClip('p42', 1, '900')).toBe(scorerClip('p42', 1, '900'))
    const all = new Map<string, number>()
    for (let p = 0; p < 60; p++) {
      const mine = new Map<string, number>()
      for (let g = 0; g < 40; g++) {
        const c = scorerClip('p' + p, 1, String(g * 37))
        mine.set(c, (mine.get(c) ?? 0) + 1)
        all.set(c, (all.get(c) ?? 0) + 1)
      }
      const top = Math.max(...mine.values()) / 40
      expect(top).toBeGreaterThan(0.35)
      expect(top).toBeLessThan(0.95)
    }
    const share = (c: string) => (all.get(c) ?? 0) / 2400
    expect(share('celly_knee') + share('celly_knee_low')).toBeGreaterThan(0.2)
    expect(share('celly_pump')).toBeGreaterThan(0.15)
    expect(share('celly_calm')).toBeLessThan(0.3)
  })
})

describe('locomotion weights', () => {
  const sum = (w: Record<string, number>) => Object.values(w).reduce((a, b) => a + b, 0)
  it('always sum to 1', () => {
    for (const speed of [0, 0.1, 0.3, 0.6, 1]) {
      for (const turnRate of [-3, -1, 0, 1.2, 3]) {
        for (const backward of [0, 0.5, 1]) {
          expect(sum(locomotionWeights({ speed, turnRate, backward, decel: 0 }))).toBeCloseTo(1, 5)
        }
      }
    }
  })
  it('standing still glides, fast skating strides, hard turns cross over the right way, backing up skates backward', () => {
    expect(locomotionWeights({ speed: 0, turnRate: 0, backward: 0, decel: 0 }).skate_glide).toBeCloseTo(1)
    expect(locomotionWeights({ speed: 0.9, turnRate: 0, backward: 0, decel: 0 }).skate_stride).toBeCloseTo(1)
    expect(locomotionWeights({ speed: 0.7, turnRate: 2.5, backward: 0, decel: 0 }).skate_crossover_L).toBeGreaterThan(0.9)
    expect(locomotionWeights({ speed: 0.7, turnRate: -2.5, backward: 0, decel: 0 }).skate_crossover_R).toBeGreaterThan(0.9)
    expect(locomotionWeights({ speed: 0.5, turnRate: 0, backward: 1, decel: 0 }).skate_back).toBeCloseTo(1)
  })
  it('is continuous (no pops) as speed and turn rate sweep', () => {
    let prev = locomotionWeights({ speed: 0, turnRate: 0, backward: 0, decel: 0 })
    for (let i = 1; i <= 200; i++) {
      const w = locomotionWeights({ speed: i / 200, turnRate: (i / 200) * 3, backward: 0, decel: 0 })
      for (const k of Object.keys(w) as Array<keyof typeof w>) expect(Math.abs(w[k] - prev[k])).toBeLessThan(0.08)
      prev = w
    }
  })
  it('hockey stop only on a hard stop from speed', () => {
    expect(wantsHockeyStop(22, 40)).toBe(true)
    expect(wantsHockeyStop(20, 5)).toBe(false)
    expect(wantsHockeyStop(4, 60)).toBe(false)
  })
})

describe('cue planning (choreographer)', () => {
  const P = asPlayerId
  const stream: GameStream = [
    { type: 'faceoff', period: 1, t: 1, zone: 'neutral', winner: P('c1'), pos: { x: 0, y: 0 } },
    { type: 'pass', period: 1, t: 10, from: P('d1'), to: P('f1'), a: { x: 0.3, y: 0.2 }, b: { x: 0.7, y: 0.1 }, completed: true },
    { type: 'shot', period: 1, t: 10.4, shooter: P('f1'), from: { x: 0.7, y: 0.1 }, target: { x: 0.89, y: 0.02 }, danger: 0.5 },
    { type: 'save', period: 1, t: 10.5, goalie: P('g2'), rebound: false, pos: { x: 0.88, y: 0.02 } },
    { type: 'shot', period: 1, t: 30, shooter: P('d2'), from: { x: 0.3, y: 0.3 }, target: { x: 0.89, y: 0 }, danger: 0.2 },
    { type: 'hit', period: 1, t: 50, by: P('d1'), on: P('f9'), pos: { x: 0.5, y: 0.98 } },
    { type: 'hit', period: 1, t: 60, by: P('d1'), on: P('f9'), pos: { x: 0.0, y: 0.0 } },
    { type: 'pass', period: 1, t: 70, from: P('d1'), to: P('f1'), a: { x: 0, y: 0 }, b: { x: 0.2, y: 0 }, completed: false },
  ]
  const cues: ActionCue[] = extractActionCues(stream)

  it('extracts passes (completed only), faceoffs, and links saves to their shot', () => {
    expect(cues.filter((c) => c.kind === 'pass')).toHaveLength(1)
    expect(cues.find((c) => c.kind === 'faceoff')?.actorId).toBe('c1')
    const save = cues.find((c) => c.kind === 'save')!
    expect(save.shotTarget).toEqual({ x: 0.89, y: 0.02 })
    expect(cues.find((c) => c.kind === 'hit')?.targetId).toBe('f9')
  })

  it('plans the right clip and starts it contact-seconds early', () => {
    const plans = planCues(cues)
    const shots = plans.filter((p) => p.cue.kind === 'shot')
    expect(shots[0]!.clip).toBe('shot_onetimer') // 0.4 s after the pass to him
    expect(shots[1]!.clip).toMatch(/^shot_slap/) // from the point (either slap variant)
    expect(shots[0]!.lead).toBeCloseTo(CLIPS.shot_onetimer!.contact!)
    const hits = plans.filter((p) => p.cue.kind === 'hit')
    expect(hits[0]!.clip).toBe('check_boards') // y 0.98 → against the boards
    expect(hits[1]!.clip).toBe('check')
    expect(hits[1]!.lead).toBeCloseTo(CLIPS.check!.contact!)
    const fo = plans.find((p) => p.cue.kind === 'faceoff')!
    expect(fo.lead).toBeGreaterThan(0.5)
  })

  it('paces the faceoff set from the engine (setAt / faceoffSet) and reads tie-ups (tolerant)', () => {
    const f = extractActionCues([
      { type: 'faceoff', period: 1, t: 100, zone: 'neutral', winner: P('c1'), pos: { x: 0, y: 0 }, setAt: 97.5, tieUp: true } as unknown as GameStream[number],
      { type: 'faceoffSet', period: 1, t: 198, pos: { x: 0.5, y: 0.3 } } as unknown as GameStream[number],
      { type: 'faceoff', period: 1, t: 200, zone: 'offensive', winner: P('c2'), pos: { x: 0.5, y: 0.3 } },
      { type: 'faceoff', period: 1, t: 300, zone: 'neutral', winner: P('c3'), pos: { x: 0, y: 0 } },
    ]).filter((c) => c.kind === 'faceoff')
    expect(f.map((c) => c.setT)).toEqual([97.5, 198, undefined])
    expect(f[0]!.tieUp).toBe(true)
    // no setAt and no tieUp (classic engine): undecided — the renderer picks some tie-ups
    expect(f[2]!.tieUp).toBeUndefined()
    // the agent engine always sends setAt and flags only the tie-ups: absent = clean
    const [clean] = extractActionCues([{ type: 'faceoff', period: 1, t: 50, zone: 'neutral', winner: P('c1'), loser: P('c9'), pos: { x: 0, y: 0 }, setAt: 49 } as unknown as GameStream[number]])
    expect(clean!.tieUp).toBe(false)
    expect(clean!.loserId).toBe('c9')
    const plan = planCues(f)
    expect(plan[0]!.lead).toBeCloseTo(2.5)
    expect(plan[1]!.lead).toBeCloseTo(2)
    expect(plan[2]!.lead).toBeCloseTo(1.5) // no set time: the crouch starts ~1.5 s before the drop
  })

  it('pokes on the agent pokeCheck and on takeaways (one poke when both describe it)', () => {
    const pokes = extractActionCues([
      // agent engine: the poke, then the takeaway it produced
      { type: 'pokeCheck', period: 1, t: 20, by: 'd1', on: 'f5', success: true, pos: { x: 0.2, y: 0.1 } } as unknown as GameStream[number],
      { type: 'takeaway', period: 1, t: 20.1, by: P('d1'), from: P('f5'), pos: { x: 0.2, y: 0.1 } },
      // a missed poke (no takeaway)
      { type: 'pokeCheck', period: 1, t: 25, by: 'd2', on: 'f6', success: false, pos: { x: 0.1, y: 0 } } as unknown as GameStream[number],
      // classic engine: a takeaway alone
      { type: 'takeaway', period: 1, t: 40, by: P('d3'), from: P('f7'), pos: { x: -0.3, y: 0.2 } },
    ]).filter((c) => c.kind === 'poke')
    expect(pokes.map((c) => c.actorId)).toEqual(['d1', 'd2', 'd3'])
    expect(pokes[1]!.success).toBe(false)
    const plan = planCues(pokes)
    expect(plan.every((p) => p.clip === 'poke')).toBe(true)
    expect(plan[0]!.lead).toBeCloseTo(CLIPS.poke!.contact!)
  })
})

describe('video-mocap pilot clips', () => {
  const mocap = Object.keys(CLIPS).filter((k) => CLIPS[k]!.mocapFor)
  it('each stands in for a real slot with the same layering', () => {
    expect(mocap.length).toBeGreaterThanOrEqual(2)
    for (const k of mocap) {
      const slot = CLIPS[CLIPS[k]!.mocapFor!]
      expect(slot, k).toBeDefined()
      expect(CLIPS[k]!.mask, k).toBe(slot!.mask)
      expect(CLIPS[k]!.hands, k).toBe(slot!.hands)
      expect(!!CLIPS[k]!.loop, k).toBe(!!slot!.loop)
      expect(SKATER_CLIPS).toContain(k)
    }
  })
  it('withMocapClips swaps them in under the slot name, with their own contact', () => {
    const base = new Map<string, { id: string; contact?: number }>([
      ['skate_stride', { id: 'authored stride' }],
      ['shot_wrist', { id: 'authored wrist' }],
      ['mocap_skate_stride', { id: 'mocap stride' }],
      ['mocap_shot_wrist', { id: 'mocap wrist' }],
    ])
    const m = withMocapClips(base)
    expect(m.get('skate_stride')!.id).toBe('mocap stride')
    expect(m.get('shot_wrist')!.id).toBe('mocap wrist')
    expect(m.get('shot_wrist')!.contact).toBeCloseTo(CLIPS.mocap_shot_wrist!.contact!)
    // the source map is untouched (the loaded templates are shared)
    expect(base.get('skate_stride')!.id).toBe('authored stride')
    // a slot without its mocap clip keeps the authored one
    expect(withMocapClips(new Map<string, { id: string; contact?: number }>([['stickhandle', { id: 'authored' }]])).get('stickhandle')!.id).toBe('authored')
  })
})

describe('the goalie on a goal (GoalBeat, 2026-12-07)', () => {
  it('the goalie on a goal plays the reach that matches how he was beaten', () => {
    const has = (n: string): boolean => n === 'g_pad_save_L' || n === 'g_pad_save_R'
    expect(beatenClipFor('moving', 2, has)).toBe('g_pad_save_L')
    expect(beatenClipFor('deked', -2, has)).toBe('g_pad_save_R')
    expect(beatenClipFor('moving', 2)).toBe('g_pad_save')
    expect(beatenClipFor('downAndOut', 1)).toBe('g_scramble')
    expect(beatenClipFor('screened', 1)).toBe('g_butterfly')
    expect(beatenClipFor('cleanBeat', 1)).toBe('g_glove_save')
    expect(beatenClipFor('cleanBeat', -1)).toBe('g_blocker_save')
  })
})
