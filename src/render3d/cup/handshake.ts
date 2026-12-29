/**
 * The end of a series: both clubs in two lines past each other at centre ice, gloves off, a hand for every man and now and then a word;
 * the goalies come last, and at the end the two captains have a moment. Pure and seeded. The men pass right hand to right hand: the
 * home club skates toward +x on the near side, the other the other way.
 */
import { mulberry32 } from '../rng'
import { TALL } from '../goalie/after'
import { withPart, type Shape } from '../goalie/shapes'
import type { CamPose } from '../camera/project'
import { easy, shakeK, shaking, SHAKE, TAP, tapK } from './bodies'
import type { HeadLook } from './heads'
import { bearing, ease, own, type Body, type Spot } from './man'
import { comes, type Club, type Side, type Stretch } from './part'

export interface HandshakeInput { home: Club; away: Club; winner: Side; captains: Partial<Record<Side, string>>; seed: number; /** The long one (a series), or the middle of it (inside the Cup's own show). */ short?: boolean }
/**
 * Feet between two men of a line (and how far off that he may be), and the time from one hand to the next (s). Both lines go in the same
 * steps: with even gaps every pair along them meets at the same time, so they all but stand for the shake and glide on to the next man.
 * The goalie is last, so much further back (`goalie`) and further out (`wide`: his stick stands up beside his hand): there is arm's length to his blocker when they stand.
 */
export const LINE = { gap: 4.9, loose: 0.17, beat: 1.8, still: 0.93, goalie: 1.75, wide: 0.45 } as const
const TAU = 2 * Math.PI

/** Two men stop for a word: from when, how long, and whether it comes with a pat on the chest or a hand on the arm. */
interface Word { at: number; secs: number; pat?: boolean }
/** What they have on their heads: some of them had enough of the helmet when it was over; the winners cannot keep a straight face. */
export const lineHead = (beaten: boolean) => (id: string): HeadLook => ({ helmet: own(id, 76) < (beaten ? 0.22 : 0.3) ? 'off' : 'on', smile: !beaten && own(id, 78) < 0.7 ? 1 : 0 })

/**
 * How far each line has come at `s` (ft past centre ice), from `way0`: a step a beat, slowest where two men are hand in hand. A word is had
 * with the hand still in the other's, and the lines wait there for it. `waits`: when, and who of the words are in it.
 */
export function progress(way0: number, words: readonly Word[]): { way: (s: number) => number; waits: Array<{ from: number; to: number; words: Word[] }> } {
  const step = LINE.gap / 2, off = SHAKE.mid / 2, dt = 1 / 60, U: number[] = [(way0 + off) / step], waits: Array<{ from: number; to: number; words: Word[] }> = []
  let left = [...words], until = -1
  for (let k = 1; k < 1800; k++) {
    const s = k * dt, u = U[k - 1]!, first = left[0]
    if (until < 0 && first && s >= first.at - 0.9 && Math.abs(u - Math.round(u)) < 0.02) {
      const now = left.filter((w) => w.at - first.at < 0.6)
      until = s + Math.max(...now.map((w) => w.secs))
      waits.push({ from: s, to: until, words: now }); left = left.filter((w) => !now.includes(w))
    }
    if (until > 0 && s >= until) until = -1
    U.push(u + (until > 0 ? 0.04 : 1) * (dt / LINE.beat))
  }
  const go = (u: number): number => step * (u - (LINE.still / TAU) * Math.sin(TAU * u)) - off
  return { way: (s) => { const f = Math.max(0, Math.min(U.length - 1.001, s / dt)), k = Math.floor(f); return go(U[k]! + (U[k + 1]! - U[k]!) * (f - k)) }, waits }
}
const smoothMove = (a: number[], b: number[]) => (_s: number, u: number): CamPose => { const m = (i: number): number => a[i]! + (b[i]! - a[i]!) * u; return { px: m(0), py: m(1), pz: m(2), lx: m(3), ly: m(4), lz: m(5), fov: m(6) } }

/** The goalie in his line, his stick under his arm's length, the blocker out for the hand that comes. */
const inLine = (reach: number, look: number, s: number): Shape => withPart(TALL, {
  hip: [0.04 * Math.sin(s * 1.1), 3.16, -0.1], look: [look, 0.06], back: [0.12, 0.12 * look, 0],
  block: { p: [-1.12 + 0.02 * reach, 2.7 + 0.85 * reach, 0.7 + 0.55 * reach] },
})

export function handshakeStretches(o: HandshakeInput): Stretch[] {
  const rng = mulberry32(o.seed ^ 0x4a5d), beaten: Side = o.winner === 'home' ? 'away' : 'home'
  const order = (side: Side): string[] => { const c = o.captains[side], ids = o[side].ids.slice(0, 12); return c && ids.includes(c) ? [c, ...ids.filter((id) => id !== c)] : ids }
  const men = { home: order('home'), away: order('away') }, sideOf = new Map<string, Side>([...men.home.map((id) => [id, 'home'] as const), ...men.away.map((id) => [id, 'away'] as const)])
  const dir = (side: Side): 1 | -1 => (side === 'home' ? 1 : -1)
  // (not one of them keeps his distance to the inch, so the hands do not all meet on one beat)
  const place = { home: men.home.map((_, i) => i * LINE.gap + (rng() * 2 - 1) * LINE.loose), away: men.away.map((_, i) => i * LINE.gap + (rng() * 2 - 1) * LINE.loose) }
  const lane = new Map([...men.home, ...men.away].map((id) => [id, (rng() * 2 - 1) * 0.07]))
  const goalieAt = (side: Side, way: number): Spot => ({ x: dir(side) * (way - (men[side].length * LINE.gap + LINE.goalie)), z: -dir(side) * (SHAKE.lane + LINE.wide), yaw: (dir(side) * Math.PI) / 2 })
  /** A stretch of the lines passing: `way0` ft each line's first man is past centre ice when it opens (below 0: still short of it). */
  const passing = (name: string, secs: number, way0: number, words: Word[], shots: Stretch['shots']): Stretch => {
    const { way, waits } = progress(way0, words)
    // who has the word: at that second, the pair nearest centre ice that is just meeting (and has not had one)
    const said = new Set<string>(), pairs = waits.flatMap((q) => q.words.map((w) => ({ ...w, at: q.from, secs: q.to - q.from }))).map((w) => {
      let best: [string, string] | null = null, score = 9
      men.home.forEach((h, i) => men.away.forEach((a, j) => { if (said.has(h) || said.has(a)) return; const d = -(way(w.at) - place.home[i]!) - (way(w.at) - place.away[j]!), mid = Math.abs((way(w.at) - place.home[i]! - (way(w.at) - place.away[j]!)) / 2), q = Math.abs(d - SHAKE.mid) + mid * 0.12; if (q < score) { score = q; best = [h, a] } }))
      for (const id of (best ?? []) as string[]) said.add(id)
      return { ...w, pair: best as [string, string] | null }
    })
    /** How much of a word he is having now. The two of them step in for it. */
    const talks = (id: string, s: number): number => { const w = pairs.find((p) => p.pair?.includes(id)); return w ? ease(w.at - 0.1, w.at + 0.35, s) * (1 - ease(w.at + w.secs - 0.35, w.at + w.secs + 0.1, s)) : 0 }
    const line = (side: Side): Stretch['home'] => men[side].map((id, i) => ({ id, path: (s: number): Spot => ({ x: dir(side) * (way(s) - place[side][i]!), z: -dir(side) * (SHAKE.lane + lane.get(id)! - 0.2 * talks(id, s)), yaw: (dir(side) * Math.PI) / 2 }) }))
    const body = (id: string, s: number, me: Spot & { v: number }, at: (id: string) => Spot | null): Body => {
      const side = sideOf.get(id)!, foe: Side = side === 'home' ? 'away' : 'home', low = side === beaten ? 0.75 : 0.12
      const w = pairs.find((p) => p.pair?.includes(id)), mate = w && at(w.pair![w.pair![0] === id ? 1 : 0]), say = mate ? talks(id, s) : 0
      let him: Spot | null = null, k = 0
      // (who has the word has eyes and hands for that one man)
      if (mate && say > 0) { him = mate; k = shakeK((mate.x - me.x) * dir(side)) }
      else for (const f of men[foe]) { const q = at(f); if (!q) continue; const w = shakeK((q.x - me.x) * dir(side)); if (w > k) { k = w; him = q } }
      // (the last hand in the other line is their goalie's, in his blocker: a touch of it)
      const g = goalieAt(foe, way(s)), kg = tapK((g.x - me.x) * dir(side))
      if (kg > k) {
        const b = shaking(id, s, me, g, kg, 0, low, me.v, side === beaten), c = Math.cos(g.yaw), n = Math.sin(g.yaw), [bx, by, bz] = TAP.at
        return { ...b, R: { ...b.R, world: { p: [g.x + bx * c + bz * n, by, g.z - bx * n + bz * c], k: kg, palm: [-n, 0, -c] } } }
      }
      if (!him) return easy(id, s, low, me.v)
      // (the left hand only while the other man is in front of him: they drift on)
      const d = him ? (him.x - me.x) * dir(side) : 0, word = ease(0.1, 1, say) * ease(0.3, 0.7, d) * ease(2.3, 1.9, d)
      return shaking(id, s, me, him, k, word, low, me.v, side === beaten, w?.pat && w.pair?.[own(w.pair[0], 17) < 0.5 ? 0 : 1] === id)
    }
    const goalie = (side: Side) => (s: number): { at: Spot; shape: Shape } => {
      const g = goalieAt(side, way(s)), foe: Side = side === 'home' ? 'away' : 'home'
      let k = 0, look = 0
      for (const [i] of men[foe].entries()) { const x = dir(foe) * (way(s) - place[foe][i]!), w = tapK((x - g.x) * dir(side)); if (w > k) { k = w; look = bearing(g, x, -dir(foe) * SHAKE.lane) } }
      return { at: g, shape: inLine(k, look * 0.7 * k, s + own(side, 1) * 5) }
    }
    return { name, secs, home: line('home'), away: line('away'), act: { body, head: (id) => lineHead(sideOf.get(id) === beaten)(id), goalie: { home: goalie('home'), away: goalie('away') } }, shots }
  }
  const e = rng() < 0.5 ? 1 : -1, w = o.winner === 'home' ? 1 : -1
  const out: Stretch[] = []
  // the lines come together, seen from up in the stands
  if (!o.short) out.push(passing('shake-meet', 5.6, -4.6, [], [{ secs: 1, name: 'wide', cam: smoothMove([e * 34, 21, -52, 0, 1.5, 1, 24], [e * 27, 19, -52, 0, 1.5, 1, 22]) }]))
  // among them: the winners come toward the lens, then the beaten
  out.push(passing('shake-mid', o.short ? 5 : 7.4, 18, [{ at: 1.5, secs: 1.5, pat: true }, { at: 1.9, secs: 1.6 }, ...(o.short ? [] : [{ at: 5, secs: 1.5 }])], [{ secs: 1, name: 'close', cam: smoothMove([w * 12.5, 5.5, -9.2, 0, 4.1, 0.4, 28], [w * 11.2, 5.4, -9.4, -w * 0.6, 4.1, 0.4, 27]) }]))
  if (!o.short) out.push(passing('shake-low', 5, 27, [{ at: 1.3, secs: 1.4, pat: true }], [{ secs: 1, name: 'beaten', cam: smoothMove([-w * 13, 5.1, -7.4, w * 1, 4.2, 0.9, 27], [-w * 12, 5.1, -7.8, w * 1.4, 4.2, 0.9, 27]) }]))
  const cap = moment(o, beaten, men)
  if (cap) out.push(cap)
  return out
}

/** The last two: the captains, a hand, the other one on his arm, and something said that nobody else hears. */
function moment(o: HandshakeInput, beaten: Side, men: Record<Side, string[]>): Stretch | null {
  const h = men.home[0], a = men.away[0]
  if (!h || !a) return null
  const secs = o.short ? 3.8 : 5.2, reach = 2.35, lane = 0.3
  const H = comes({ x: -5, z: -lane - 0.5 }, { x: -reach / 2, z: -lane }, -0.6, 1.1, Math.PI / 2 - 0.12, 0.2), A = comes({ x: 5, z: lane + 0.5 }, { x: reach / 2, z: lane }, -0.6, 1.1, -Math.PI / 2 - 0.12, 0.2)
  const body = (id: string, s: number, me: Spot & { v: number }, at: (id: string) => Spot | null): Body => {
    const foe = at(id === h ? a : h), side: Side = id === h ? 'home' : 'away', low = side === beaten ? 0.7 : 0.1
    if (!foe) return easy(id, s, low, me.v)
    return shaking(id, s, me, foe, ease(0.35, 1, s), ease(1.15, 1.8, s), low, me.v, side === beaten)
  }
  // (a few of the others beyond them, on their way off)
  const rest = (side: Side): Stretch['home'] => men[side].slice(1, 6).map((id, i) => {
    const d = side === 'home' ? 1 : -1, x0 = d * (9 + i * 6.2), z = 15 + (i % 2) * 5 + own(id, 9) * 3
    return { id, path: (s: number): Spot => ({ x: x0 + d * 3.2 * s, z: z + 1.1 * s, yaw: Math.atan2(d * 3.2, 1.1) }) }
  })
  const all = (id: string, s: number, me: Spot & { v: number }, at: (id: string) => Spot | null): Body => (id === h || id === a ? body(id, s, me, at) : easy(id, s, sideOfId(men, id) === beaten ? 0.8 : 0.1, me.v))
  const w = o.winner === 'home' ? 1 : -1
  return { name: 'shake-captains', secs, home: [{ id: h, path: H }, ...rest('home')], away: [{ id: a, path: A }, ...rest('away')], act: { body: all, head: (id) => lineHead(sideOfId(men, id) === beaten)(id) }, shots: [{ secs: 1, name: 'two', cam: smoothMove([w * 4.4, 5.3, -10.6, 0, 4.45, 0, 27], [w * 3.4, 5.3, -10.2, 0, 4.5, 0, 25]) }] }
}
const sideOfId = (men: Record<Side, string[]>, id: string): Side => (men.home.includes(id) ? 'home' : 'away')
