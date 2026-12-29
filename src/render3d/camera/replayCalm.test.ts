/** The replays of one whole game, watched picture by picture: inside a shot the lens does not pull out, the camera does not walk, and no two pictures jump. */
import { beforeAll, describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { GameStream, Player, PlayerId } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { goalReplayPackage, replaySpeedAt, stoppageReplays, type ReplayClip } from '../../render2d/broadcast/replayPackage'
import { normXtoWorld, normYtoWorld } from '../math'
import { puckAhead } from './ahead'
import { Director } from './director'
import { projectNdc } from './project'
import { atOnce, netViewSteps, openingSteps, planSave, ReplayCamera, REPLAY_CAM } from './replay'

const FPS = 60, ASPECT = 16 / 9
const at = (m: { x: number; y: number }): { x: number; z: number } => ({ x: normXtoWorld(m.x), z: normYtoWorld(m.y) })
/** One shot as the watcher sees it. `hop`: how far one step between two pictures differs from the step before, in hundredths of the picture. */
interface Shot { what: string; wide: number; pan: number; hop: number; walk: number; seen: number; /** Of the moments round the shot: how many have the man who took it whole across the picture. */ him: number }

function shotsOf(d: Director, c: ReplayClip): Shot[] {
  const tl = d['tl'], out: Shot[] = [], mode = c.angle
  const sample = (t: number) => tl.sampleAt(Math.max(0, t))!
  const men = (t: number) => { const q = sample(t); return { puck: at(q.puck), men: [...q.home, ...q.away].map(at) } }
  const all = (t: number) => { const q = sample(t); return { puck: at(q.puck), men: [...q.home, ...q.away, q.homeGoalie, q.awayGoalie].map(at) } }
  // (planned as the renderer plans it: rink3dRenderer.ts, replaySteps)
  const net = (mode === 'auto' ? (all(c.at).puck.x < 0 ? -1 : 1) : c.net) as 1 | -1, finish = REPLAY_CAM.behindNetS
  const view = atOnce(netViewSteps(all, c.at, net, finish, mode === 'behindNet' || mode === 'save' ? finish : 0.9))
  const open = atOnce(openingSteps(men, c.at, net, view.finishS, ASPECT, c.at - c.from, c.fromEnd))
  let from = c.from, to = c.to
  const save = mode !== 'save' ? undefined : planSave((t) => {
    const q = sample(t), home = Math.abs(at(q.homeGoalie).x - net * 89) < Math.abs(at(q.awayGoalie).x - net * 89)
    return { puck: at(q.puck), keeper: at(home ? q.homeGoalie : q.awayGoalie), men: [...q.home, ...q.away, home ? q.awayGoalie : q.homeGoalie].map(at) }
  }, c.at, net)
  if (save?.before !== undefined) { from = Math.max(from, c.at - save.before); to = Math.min(to, c.at + save.after!) }
  const cam = new ReplayCamera(c.at, net, {
    mode, side: c.side, from, to, tape: all, railSide: open.railSide, opening: open.opening, netZ: view.netZ, finishS: mode === 'auto' ? open.finishS ?? view.finishS : view.finishS,
    ...(open.fromEnd ? { fromEnd: true } : {}), ...(open.closeStand ? { closeStand: open.closeStand } : {}), ...(save ? { save } : {}),
  } as ConstructorParameters<typeof ReplayCamera>[2])
  const scorer = stream.find((e) => e.type === 'goal' && Math.abs(((e as { playT?: number }).playT ?? 0) - c.at) < 0.1) as unknown as { scorer: PlayerId } | undefined
  let near = 0
  let shot: Shot & { n: number; min: number } | null = null, was: { x: number; z: number; dir: number[] } | null = null, step: number[] | null = null
  for (let t = from; t < to;) {
    const dt = replaySpeedAt(c, t) / FPS, q = all(t).puck, p = cam.step(was ? dt : 0, t, ASPECT, { ...q, y: 0.1 }, puckAhead(tl, [], t, [0.15, 0.3]))
    const far = Math.hypot(p.lx - p.px, p.ly - p.py, p.lz - p.pz), dir = [(p.lx - p.px) / far, (p.ly - p.py) / far, (p.lz - p.pz) / far]
    if (cam.cut || !shot) {
      shot = { what: `${cam.angleAt(t)} of ${c.at.toFixed(1)}`, wide: 1, pan: 0, hop: 0, walk: 0, seen: 0, him: 0, n: 0, min: p.fov }
      out.push(shot); was = null; step = null
    }
    const n = projectNdc(p, ASPECT, q.x, 0.1, q.z)
    shot.n++
    if (scorer && t > c.at - 0.7 && t < c.at + 0.3) {
      const f = sample(t), k = f.homeIds!.indexOf(scorer.scorer), m = k >= 0 ? f.home[k] : f.away[f.awayIds!.indexOf(scorer.scorer)]
      const v = m && projectNdc(p, ASPECT, at(m).x, 3.5, at(m).z)
      near++
      shot.him += ((v?.front && Math.abs(v.x) < 0.9 ? 1 : 0) - shot.him) / near
    }
    shot.seen += ((n.front && Math.abs(n.x) < 0.95 && Math.abs(n.y) < 0.95 ? 1 : 0) - shot.seen) / shot.n
    shot.min = Math.min(shot.min, p.fov)
    shot.wide = Math.max(shot.wide, p.fov / shot.min)
    if (was) {
      const now = dir.map((v, i) => v - was!.dir[i]!), deg = (v: number[]): number => (Math.hypot(...v) * 180) / Math.PI
      shot.pan = Math.max(shot.pan, deg(now) * FPS)
      if (step) shot.hop = Math.max(shot.hop, (deg(now.map((v, i) => v - step![i]!)) / p.fov) * 100)
      shot.walk = Math.max(shot.walk, Math.hypot(p.px - was.x, p.pz - was.z) * FPS)
      step = now
    }
    was = { x: p.px, z: p.pz, dir }
    t += dt
  }
  return out
}

let stream: GameStream = []
describe('replays are calm', () => {
  const shots: Shot[] = []
  const angles = (): number => new Set(shots.map((s) => s.what.split(' ')[0])).size
  beforeAll(() => {
    const data = generateLeague({ seed: 3 }), [home, away] = data.league.teams
    // (as many games as it takes to see five angles, in order: one game may hold a single goal)
    for (let seed = 21; angles() < 5 && seed < 31; seed++) {
      stream = agentSimGame(data.teams.get(home!)!, data.teams.get(away!)!, (id: PlayerId): Player => data.players.get(id)!, { seed }).stream
      const g = stream, d = new Director(g, 'normal')
      const clips = [
        ...d['game'].goals.flatMap((q: { t: number }) => [...goalReplayPackage(g, q.t, { extraAngles: true }), ...goalReplayPackage(g, q.t, { extraAngles: false, high: true })]),
        ...stoppageReplays(g).map((s) => s.clip).filter((c) => c.angle === 'save'),
      ]
      shots.push(...clips.flatMap((c) => shotsOf(d, c)))
    }
  }, 180_000)
  const over = (k: 'wide' | 'pan' | 'hop' | 'walk', most: number): string[] => shots.filter((s) => s[k] > most).map((s) => `${s.what}: ${s[k].toFixed(2)}`)

  it('has every angle of the package to look at', () => {
    expect(angles()).toBeGreaterThanOrEqual(5)
  })
  // (before 2026-12-28 the view from behind the net opened to more than twice as wide, and hopped by a tenth of the picture)
  it('from the shooter\'s side he is in the picture as he shoots', () => {
    // (a game in which he was out of it, or cut by its edge, in 6 clips of 8: 0.64 of these moments before 2026-12-28)
    const data = generateLeague({ seed: 3 }), [home, away] = data.league.teams
    const mine: Shot[] = []
    // (as many games as it takes for six such clips, in order: one game has two to eight)
    for (let seed = 3; mine.length < 6; seed++) {
      stream = agentSimGame(data.teams.get(home!)!, data.teams.get(away!)!, (id: PlayerId): Player => data.players.get(id)!, { seed }).stream
      const d = new Director(stream, 'normal')
      mine.push(...d['game'].goals.flatMap((q: { t: number }) => goalReplayPackage(stream, q.t, { extraAngles: true })).filter((c: ReplayClip) => c.angle === 'shooterSide').flatMap((c: ReplayClip) => shotsOf(d, c)))
    }
    expect(mine.length).toBeGreaterThan(5)
    expect(mine.reduce((a, q) => a + q.him, 0) / mine.length).toBeGreaterThan(0.85)
    expect(Math.min(...mine.map((q) => q.seen))).toBeGreaterThan(0.95)
  }, 180_000)
  it('no shot pulls out', () => { expect(over('wide', 1.35)).toEqual([]) })
  it('no two pictures of a shot jump', () => { expect(over('hop', 0.5)).toEqual([]) })
  it('no shot whips round or walks along the glass', () => { expect(over('pan', 90)).toEqual([]); expect(over('walk', 0.01)).toEqual([]) })
  it('and the puck stays in the picture', () => {
    expect(shots.filter((s) => s.seen < 0.85).map((s) => s.what)).toEqual([])
    expect(shots.reduce((a, s) => a + s.seen, 0) / shots.length).toBeGreaterThan(0.97)
  })
})
