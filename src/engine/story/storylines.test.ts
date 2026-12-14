import { describe, expect, it } from 'vitest'
import { Rng } from '@engine/shared/rng'
import type { ContentUse } from './contentEngine'
import {
  CALLBACK_POOLS, MAX_PER_SEASON, STORYLINE_KINDS, STORYLINE_SCENES,
  allStorylinePools, callbackBranch, detectCandidates, freshStorylineState, goalless, hydrateStorylineState,
  isHometown, maySpawn, renderOption, renderScene, slotsFor,
  type SlGame, type SlPlayer, type SlSince, type SlWorld, type Storyline, type StorylineState,
} from './storylines'
import { answerStoryline, noteArrival, tickStorylines, trackPairs, type StorylineHost } from '../career/storylineRunner'

const game = (date: string, over: Partial<SlGame> = {}): SlGame =>
  ({ date, goals: 0, assists: 0, saves: 0, shotsAgainst: 0, gf: 2, ga: 3, opp: 'Calgary Wranglers', home: true, ...over })

function player(id: string, over: Partial<SlPlayer> = {}): SlPlayer {
  return {
    id, name: `Pat ${id}`, last: id, age: 27, group: 'F', yearsRemaining: 3, capHit: '$3 million', ufaNext: true,
    gp: 30, goals: 8, assists: 10, saves: 0, shotsAgainst: 0, lastGp: 78, lastGoals: 20, lastPoints: 45, careerGp: 300,
    expectedPpg: 0.6, log: [], morale: 60, determination: 12, professionalism: 12, scratchedWeight: 0, buriedWeight: 0,
    evTier: 2, isStarter: false, injured: false, devTrend: 0, busy: false, mentored: false,
    ...over,
  }
}

function world(players: SlPlayer[], over: Partial<SlWorld> = {}): SlWorld {
  return {
    year: 2027, day: 60, date: '2026-12-10', seasonPct: 40, teamGames: 30, teamName: 'Halifax Admirals', teamCity: 'Halifax',
    coach: 'Marc Bissonnette', agm: 'Dale Kerr', writer: 'Jen Okafor', outlet: 'Halifax Puck Report', deskFree: true,
    players, shareLine: () => false, ...over,
  }
}

const BANNED = /\b(?:delve|testament|tapestry|journey|navigate|underscor\w*|showcas\w*|foster\w*|bolster\w*|garner\w*|pivotal|crucial|robust|meticulous|vibrant|enduring|invaluable|seamless\w*|elevat\w*)\b|it'?s worth noting|at the end of the day|only time will tell|remains to be seen|speaks volumes|sends? a message|\bnot just\b|\bquietly\b|many believe|experts say/i

describe('storyline detection — every arc fires from a sim fact', () => {
  it('contract year: pressing when well off last season, thriving when well over, nothing in between', () => {
    const press = player('a', { yearsRemaining: 1, gp: 25, goals: 2, assists: 4, lastPoints: 50, lastGp: 80 })
    const thrive = player('b', { yearsRemaining: 1, gp: 25, goals: 12, assists: 14, lastPoints: 40, lastGp: 80 })
    const steady = player('c', { yearsRemaining: 1, gp: 25, goals: 6, assists: 8, lastPoints: 45, lastGp: 80 })
    const signed = player('d', { yearsRemaining: 3, gp: 25, goals: 1, assists: 2, lastPoints: 50, lastGp: 80 })
    const c = detectCandidates(world([press, thrive, steady, signed]), freshStorylineState()).filter((x) => x.kind === 'contractYear')
    expect(c.map((x) => [x.playerIds[0], x.variant])).toEqual([['a', 'pressing'], ['b', 'thriving']])
  })

  it('broken role: only a sore regular (memory of scratches) with low morale', () => {
    const sore = player('a', { scratchedWeight: -7, morale: 50, roleNote: 'Healthy-scratched 3 times since Nov 12' })
    const happy = player('b', { scratchedWeight: -7, morale: 70, roleNote: 'Healthy-scratched 3 times since Nov 12' })
    const fine = player('c', { morale: 45 })
    const c = detectCandidates(world([sore, happy, fine]), freshStorylineState()).filter((x) => x.kind === 'brokenRole')
    expect(c.map((x) => x.playerIds[0])).toEqual(['a'])
    expect(c[0]!.facts.roleNote).toBe('healthy-scratched 3 times since Nov 12')
  })

  it('mentor: a veteran and a rookie on the same line for 10 games', () => {
    const vet = player('v', { age: 33 })
    const kid = player('k', { age: 20, careerGp: 10 })
    const st = freshStorylineState()
    const w = world([vet, kid], { shareLine: (a, b) => new Set([a, b]).has('v') && new Set([a, b]).has('k') })
    for (let i = 0; i < 9; i++) trackPairs(st, w)
    expect(detectCandidates(w, st).some((x) => x.kind === 'mentor')).toBe(false)
    trackPairs(st, w)
    const c = detectCandidates(w, st).find((x) => x.kind === 'mentor')
    expect(c?.playerIds).toEqual(['k', 'v'])
    // Split them up and the count starts again.
    trackPairs(st, world([vet, kid]))
    expect(st.pairs).toEqual([])
  })

  it('new in town: a recent arrival well under his expected output since the move', () => {
    const p = player('a', {
      expectedPpg: 0.7,
      log: ['2026-11-22', '2026-11-24', '2026-11-26', '2026-11-28', '2026-11-30', '2026-12-02'].map((d) => game(d)),
    })
    const st = freshStorylineState()
    noteArrival(st, { playerId: 'a', year: 2027, day: 40, date: '2026-11-20', how: 'trade', fromTeam: 'Calgary Wranglers', fromCity: 'Calgary' })
    const c = detectCandidates(world([p]), st).find((x) => x.kind === 'homeMove')
    expect(c?.facts).toMatchObject({ games: 6, points: 0, fromCity: 'Calgary', how: 'trade' })
    // A summer signing had all summer to move: no story.
    const st2 = freshStorylineState()
    noteArrival(st2, { playerId: 'a', year: 2026, day: 0, date: '2026-07-01', how: 'signing' })
    expect(detectCandidates(world([p]), st2).some((x) => x.kind === 'homeMove')).toBe(false)
  })

  it('slump story: 12 games without a goal for a scorer, last goal dated', () => {
    const log = [game('2026-11-01', { goals: 1, opp: 'Boston' }), ...Array.from({ length: 12 }, (_, i) => game(`2026-11-${String(i + 3).padStart(2, '0')}`))]
    const p = player('a', { expectedPpg: 0.7, log })
    const c = detectCandidates(world([p]), freshStorylineState()).find((x) => x.kind === 'slumpStory')
    expect(c?.facts).toMatchObject({ games: 12, lastDate: 'Nov 1', lastOpp: 'Boston' })
    const depth = player('b', { expectedPpg: 0.3, log })
    expect(detectCandidates(world([depth]), freshStorylineState()).some((x) => x.kind === 'slumpStory')).toBe(false)
    expect(goalless(log).games).toBe(12)
  })

  it('hometown: a new arrival born in the club city', () => {
    expect(isHometown('Halifax, NS, CAN', 'Halifax')).toBe(true)
    expect(isHometown('Halifax', 'Halifax')).toBe(true)
    expect(isHometown('New Halifax', 'Halifax')).toBe(false)
    expect(isHometown(undefined, 'Halifax')).toBe(false)
    const st = freshStorylineState()
    noteArrival(st, { playerId: 'a', year: 2026, day: 0, date: '2026-07-01', how: 'signing' })
    const w = world([player('a', { birthplace: 'Halifax, NS' })], { date: '2026-10-05', seasonPct: 2 })
    expect(detectCandidates(w, st).find((x) => x.kind === 'hometownHero')?.facts.city).toBe('Halifax')
  })

  it('goalie controversy: the starter below .890 over five-plus starts and the backup better on the season', () => {
    const bad = Array.from({ length: 6 }, (_, i) => game(`2026-12-0${i + 1}`, { saves: 24, shotsAgainst: 28 }))
    const starter = player('s', { group: 'G', isStarter: true, gp: 20, saves: 480, shotsAgainst: 540, log: bad })
    const backup = player('b', { group: 'G', gp: 8, saves: 230, shotsAgainst: 250 })
    const c = detectCandidates(world([starter, backup]), freshStorylineState()).find((x) => x.kind === 'goalieControversy')
    expect(c?.playerIds).toEqual(['s', 'b'])
    expect(c?.facts.recentSv).toBe('.857')
    const okBackup = player('b', { group: 'G', gp: 8, saves: 200, shotsAgainst: 230 })
    expect(detectCandidates(world([starter, okBackup]), freshStorylineState()).some((x) => x.kind === 'goalieControversy')).toBe(false)
  })

  it('a man already on the desk, or hurt, is never a new story', () => {
    const p = player('a', { yearsRemaining: 1, gp: 25, goals: 2, assists: 4, lastPoints: 50, busy: true })
    const q = player('b', { yearsRemaining: 1, gp: 25, goals: 2, assists: 4, lastPoints: 50, injured: true })
    expect(detectCandidates(world([p, q]), freshStorylineState())).toEqual([])
  })
})

describe('storyline rate rules', () => {
  const arc = (over: Partial<Storyline>): Storyline => ({
    id: 'x', kind: 'contractYear', playerIds: ['z'], status: 'resolved', startedYear: 2027, startedDay: 1, startedDate: '2026-10-20', facts: {}, beats: [], ...over,
  })
  it('one scene awaiting at a time, two weeks between spawns, six a season, a kind twice', () => {
    const st = freshStorylineState()
    expect(maySpawn(st, 'slumpStory', ['a'], 2027, '2026-12-10')).toBe(true)
    st.arcs.push(arc({ status: 'awaiting', startedDate: '2026-11-01' }))
    expect(maySpawn(st, 'slumpStory', ['a'], 2027, '2026-12-10')).toBe(false)
    st.arcs[0]!.status = 'resolved'
    st.arcs.push(arc({ kind: 'mentor', startedDate: '2026-12-01' }))
    expect(maySpawn(st, 'slumpStory', ['a'], 2027, '2026-12-10')).toBe(false) // nine days after the last
    expect(maySpawn(st, 'slumpStory', ['a'], 2027, '2026-12-16')).toBe(true)
    expect(maySpawn(st, 'contractYear', ['a'], 2027, '2026-12-16')).toBe(true)
    st.arcs.push(arc({ kind: 'contractYear', startedDate: '2026-11-20', playerIds: ['y'] }))
    expect(maySpawn(st, 'contractYear', ['a'], 2027, '2026-12-16')).toBe(false) // kind cap reached
    const full = freshStorylineState()
    for (let i = 0; i < MAX_PER_SEASON; i++) full.arcs.push(arc({ kind: STORYLINE_KINDS[i % STORYLINE_KINDS.length]!, startedDate: '2026-10-01', playerIds: [`p${i}`] }))
    expect(maySpawn(full, 'goalieControversy', ['q'], 2027, '2027-03-01')).toBe(false)
    expect(maySpawn(full, 'goalieControversy', ['q'], 2028, '2027-11-01')).toBe(true)
  })

  it('never the same man for the same kind twice in a season', () => {
    const st = freshStorylineState()
    st.arcs.push(arc({ kind: 'slumpStory', playerIds: ['a'], startedDate: '2026-10-20' }))
    expect(maySpawn(st, 'slumpStory', ['a'], 2027, '2027-02-20')).toBe(false)
    expect(maySpawn(st, 'slumpStory', ['b'], 2027, '2027-02-20')).toBe(true)
  })

  it('hydrates an old save to an empty state', () => {
    expect(hydrateStorylineState(undefined)).toEqual(freshStorylineState())
    expect(hydrateStorylineState({ arcs: 'nope' }).arcs).toEqual([])
  })
})

describe('storyline words', () => {
  const facts: Record<string, Record<string, string | number>> = {
    contractYear: { gp: 25, goals: 2, assists: 4, points: 6, lastPoints: 50, lastGp: 80, capHit: '$4.5 million', status: 'unrestricted' },
    brokenRole: { roleNote: 'healthy-scratched 3 times since Nov 12', gp: 14, teamGames: 30 },
    mentor: { games: 9, since: 'Nov 3', unit: 'line', tier: 'the second line' },
    homeMove: { arrived: 'Nov 20', how: 'trade', fromTeam: 'Calgary Wranglers', fromCity: 'Calgary', games: 6, points: 0 },
    slumpStory: { games: 12, lastDate: 'Nov 1', lastOpp: 'Boston Bears', goals: 9, gp: 30 },
    hometownHero: { arrived: 'Jul 1', how: 'signing', city: 'Halifax' },
    goalieControversy: { starts: 6, recentSv: '.857', starterSv: '.889', backupSv: '.920', backupGp: 8, starterGp: 20 },
  }
  const w = world([])
  const a = player('Lindqvist', { name: 'Erik Lindqvist', last: 'Lindqvist' })
  const b = player('Moreau', { name: 'Luc Moreau', last: 'Moreau' })

  it('every scene variant and answer renders with no unfilled slot and no AI tell', () => {
    for (const kind of STORYLINE_KINDS) {
      const def = STORYLINE_SCENES[kind]
      const slots = slotsFor(w, a, b, facts[kind]!)
      for (const v of def.pool) {
        for (const t of [v.text, v.text2 ?? '']) {
          const out = t.replace(/\{(\w+)\}/g, (_m, k: string) => slots[k] ?? `{${k}}`)
          expect(out, v.id).not.toMatch(/\{|\}|undefined|NaN/)
          expect(out, v.id).not.toMatch(BANNED)
        }
      }
      for (const variant of kind === 'contractYear' ? ['pressing', 'thriving'] : [undefined]) {
        const opts = def.options(facts[kind]!, variant).map((o) => renderOption(o, slots))
        expect(opts.length, kind).toBeGreaterThanOrEqual(2)
        expect(opts.filter((o) => o.staffDefault).length, `${kind} staff default`).toBe(1)
        for (const o of opts) {
          expect(`${o.label} ${o.outcome}`, `${kind}.${o.id}`).not.toMatch(/\{|\}|undefined/)
          expect(`${o.label} ${o.outcome}`).not.toMatch(BANNED)
          // Forgiving: no answer is a trap.
          expect(o.effects.morale ?? 0, `${kind}.${o.id}`).toBeGreaterThanOrEqual(-4)
          expect(o.effects.challenge?.otherwiseMorale ?? 0).toBeGreaterThanOrEqual(-4)
        }
        // The staff's answer costs nothing anyone would call a punishment.
        const d = opts.find((o) => o.staffDefault)!
        expect(d.effects.morale ?? 0).toBeGreaterThanOrEqual(-2)
        expect(d.effects.challenge).toBeUndefined()
      }
    }
  })

  it('every pool has equal-specificity siblings (no dominance trap): 3+ openings per scene branch, 2+ per callback', () => {
    for (const kind of STORYLINE_KINDS) {
      const pool = STORYLINE_SCENES[kind].pool
      const branches = new Map<string, number>()
      for (const v of pool) {
        const k = JSON.stringify(v.conditions ?? {})
        branches.set(k, (branches.get(k) ?? 0) + 1)
      }
      for (const [k, n] of branches) expect(n, `${kind} ${k}`).toBeGreaterThanOrEqual(3)
    }
    for (const [k, pool] of Object.entries(CALLBACK_POOLS)) expect(pool.length, k).toBeGreaterThanOrEqual(2)
    const ids = allStorylinePools().map((v) => v.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('openings in one pool vary in shape, not just names', () => {
    for (const kind of STORYLINE_KINDS) {
      const opens = STORYLINE_SCENES[kind].pool.map((v) => v.text.split(/\s+/).slice(0, 2).join(' '))
      const branches = new Set(STORYLINE_SCENES[kind].pool.map((v) => JSON.stringify(v.conditions ?? {})))
      expect(new Set(opens).size, kind).toBeGreaterThanOrEqual(Math.min(opens.length, 2 * branches.size))
    }
  })

  it('scene picks never repeat inside a season while fresh variants remain', () => {
    const ledger: ContentUse[] = []
    const slots = slotsFor(w, a, b, facts.slumpStory!)
    const seen = new Set<string>()
    for (let i = 0; i < 3; i++) {
      const s = renderScene('slumpStory', undefined, slots, new Rng(i), ledger, 2027)!
      expect(seen.has(s.id)).toBe(false)
      seen.add(s.id)
      ledger.push({ variantId: s.id, year: 2027, day: i })
    }
  })

  it('callbacks quote the answer with its date, and choose their branch from what happened', () => {
    const arcBase: Storyline = {
      id: 'sl1', kind: 'slumpStory', playerIds: ['a'], status: 'running', startedYear: 2027, startedDay: 50,
      startedDate: '2026-12-01', choice: 'back', choiceLabel: `"He's our guy. He'll score, and he'll score a lot."`,
      choiceDate: '2026-12-02', facts: facts.slumpStory!, beats: [],
    }
    const since: SlSince = { gp: 4, goals: 1, assists: 0, saves: 0, shotsAgainst: 0, teamGames: 4, stillHere: true, devTrend: 0, firstGoal: game('2026-12-09', { goals: 1, opp: 'Quebec' }) }
    const scored = callbackBranch(arcBase, since, undefined)!
    expect(scored.key).toBe('slumpStory.scored')
    expect(scored.slots.droughtTotal).toBe('15')
    expect(scored.slots.quote).toContain(`He's our guy`)
    const { firstGoal: _goal, ...noGoal } = since
    void _goal
    const dry = callbackBranch(arcBase, { ...noGoal, gp: 10, goals: 0 }, undefined)!
    expect(dry.key).toBe('slumpStory.dry')
    expect(dry.slots.droughtTotal).toBe('22')
    for (const pool of Object.values(CALLBACK_POOLS)) {
      for (const v of pool) {
        expect(`${v.text} ${v.text2}`).not.toMatch(BANNED)
      }
    }
  })
})

/* ── the runner, end to end, against a fake career ── */

function fakeHost(w: SlWorld, st: StorylineState): { host: StorylineHost; scenes: string[]; news: string[]; applied: string[]; open: Set<string> } {
  const scenes: string[] = []
  const news: string[] = []
  const applied: string[] = []
  const open = new Set<string>()
  const totals = new Map<string, { gp: number; goals: number; assists: number; saves: number; shotsAgainst: number }>()
  for (const p of w.players) totals.set(p.id, { gp: p.gp, goals: p.goals, assists: p.assists, saves: p.saves, shotsAgainst: p.shotsAgainst })
  let n = 0
  const host: StorylineHost = {
    world: w,
    rng: (...k) => new Rng(k.reduce((a, b) => a * 31 + b, 7)),
    ledger: [],
    raiseScene: ({ headline, text }) => { const id = `i${n++}`; open.add(id); scenes.push(`${headline} | ${text}`); return id },
    news: (h, b) => { news.push(`${h} | ${b}`) },
    chronicle: () => {},
    totals: (id) => totals.get(id) ?? { gp: 0, goals: 0, assists: 0, saves: 0, shotsAgainst: 0 },
    clubOf: () => ({ here: true, name: null }),
    starterId: () => null,
    apply: (_arc, o) => { applied.push(o.id); return null },
    closeScene: (id) => { open.delete(id) },
    isOpen: (id) => open.has(id),
  }
  void st
  return { host, scenes, news, applied, open }
}

describe('storyline runner', () => {
  it('raises one scene, answers it, and pays it off with a dated callback', () => {
    const log = [game('2026-11-01', { goals: 1, opp: 'Boston Bears' }), ...Array.from({ length: 12 }, (_, i) => game(`2026-11-${String(i + 3).padStart(2, '0')}`))]
    const p = player('a', { name: 'Erik Lindqvist', last: 'Lindqvist', expectedPpg: 0.7, log, gp: 30, goals: 9 })
    const st = freshStorylineState()
    let w = world([p])
    let h = fakeHost(w, st)
    // The daily roll decides the morning; the fact persists, so a week of days tells it.
    for (let d = 0; d < 20 && st.arcs.length === 0; d++) {
      w = { ...w, day: 60 + d }
      h.host.world = w
      tickStorylines(st, h.host, { userPlayed: true })
    }
    expect(st.arcs).toHaveLength(1)
    expect(h.scenes[0]).toMatch(/Lindqvist/)
    expect(h.scenes[0]).toMatch(/12/)
    const arc = st.arcs[0]!
    // A second true story waits: one scene on the desk at a time.
    tickStorylines(st, h.host, { userPlayed: true })
    expect(st.arcs).toHaveLength(1)
    const receipt = answerStoryline(st, h.host, arc.interactionId!, 'back')
    expect(receipt).toContain('runs word for word')
    expect(h.applied).toEqual(['back'])
    expect(arc.status).toBe('running')
    // He scores on Dec 12.
    const p2 = { ...p, gp: 34, goals: 10, log: [...log, game('2026-12-12', { goals: 1, opp: 'Quebec Nordiques' })] }
    w = { ...w, players: [p2], date: '2026-12-14', day: 80, teamGames: 34 }
    h.host.world = w
    h.host.totals = () => ({ gp: 34, goals: 10, assists: 10, saves: 0, shotsAgainst: 0 })
    arc.choiceDate = '2026-12-10'
    tickStorylines(st, h.host, { userPlayed: true })
    expect(arc.status).toBe('resolved')
    expect(h.news).toHaveLength(1)
    expect(h.news[0]).toMatch(/Quebec Nordiques/)
    expect(h.news[0]).toMatch(/Dec 10/)
    expect(h.news[0]).toMatch(/He's our guy/)
  })

  it('a lapsed scene takes the staff default and says the AGM answered', () => {
    const p = player('a', { yearsRemaining: 1, gp: 25, goals: 2, assists: 4, lastPoints: 50, lastGp: 80 })
    const st = freshStorylineState()
    const w = world([p])
    const h = fakeHost(w, st)
    for (let d = 0; d < 30 && st.arcs.length === 0; d++) { h.host.world = { ...w, day: 60 + d }; tickStorylines(st, h.host, { userPlayed: false }) }
    const arc = st.arcs[0]!
    const r = answerStoryline(st, h.host, arc.interactionId!, null)!
    expect(r).toMatch(/^You never answered, so Dale Kerr did:/)
    expect(arc.delegated).toBe(true)
    expect(h.applied).toEqual(['play'])
  })

  it('a scene closed without an answer (summer, a trade) stops holding the desk', () => {
    const p = player('a', { yearsRemaining: 1, gp: 25, goals: 2, assists: 4, lastPoints: 50, lastGp: 80 })
    const st = freshStorylineState()
    const w = world([p])
    const h = fakeHost(w, st)
    for (let d = 0; d < 30 && st.arcs.length === 0; d++) { h.host.world = { ...w, day: 60 + d }; tickStorylines(st, h.host, { userPlayed: false }) }
    h.open.clear()
    tickStorylines(st, h.host, { userPlayed: false })
    expect(st.arcs[0]!.status).toBe('resolved')
  })
})
