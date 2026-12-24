/**
 * A night's show, put together: which parts, in what order, who is in them, where the camera is and what the lights do.
 * Seeded by the game: the drills, the angles, the picture on the ice and the men it stays with all change from night to night.
 */
import * as THREE from 'three'
import type { Drill, HalfPlan } from './warmup'
import { planHalf, SHOOTING } from './warmup'
import { mulberry32 } from '../rng'
import type { Show, ShowPart } from './stage'
import { callAt, runningOrder, SHOW_SECS, type ShowLength } from '@render2d/broadcast/pregameScript'
import { BLUE_FT, planCeremony, type Spot0 } from './ceremony'
import { beside, move, trackOf, watch, type ShowShot3 } from './shots'
import { pair, type LightState, type Spot } from './lightShow'

export interface ShowClub {
  ids: string[]
  goalie: string
  end: -1 | 1
  gate: { x: number; z: number }
  /** The game's first frame. */
  start: Spot0[]
  net: Spot0
}
export interface ShowInput {
  home: ShowClub
  away: ShowClub
  lefty: (id: string) => boolean
  seed: number
  length: ShowLength
  /** The man in his first game, if there is one. */
  rookie?: { id: string; side: 'home' | 'away' }
  colours: { home: number; homeAccent: number }
  /** Men the cameras look for, best known first. */
  stars?: string[]
  /** Only this part (test page). */
  only?: string
}
const ease = (x: number): number => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k) }

export function planShow(inp: ShowInput): Show {
  const rng = mulberry32(inp.seed ^ 0x9e37), one = <T>(l: readonly T[]): T => l[Math.floor(rng() * l.length)]!
  const order = runningOrder(inp.length, !!inp.rookie).filter((o) => !inp.only || o.name === inp.only)
  if (inp.only) { const d = order[0]?.from ?? 0; for (const o of order) { o.from -= d; o.to -= d } }
  const parts: ShowPart[] = [], shots: ShowShot3[] = []
  const clubs = { home: inp.home, away: inp.away }
  const half = (side: 'home' | 'away', drills: Drill[], secs: number, ids = clubs[side].ids): HalfPlan =>
    planHalf({ ids, goalie: clubs[side].goalie, end: clubs[side].end, lefty: inp.lefty, side, seed: Math.floor(rng() * 1e9), gateZ: (Math.sign(clubs[side].end * clubs[side].gate.z) || 1) as -1 | 1, drills: drills.map((drill) => ({ drill, secs: secs / drills.length })) })
  for (const o of order) {
    const secs = o.to - o.from
    // shots of one part: shares of its time
    const film = (list: Array<{ share: number; name: string; cam: ShowShot3['cam'] }>): void => {
      const sum = list.reduce((a, b) => a + b.share, 0)
      let at = o.from
      for (const l of list) { const to = at + (secs * l.share) / sum; shots.push({ from: at, to, name: l.name, cam: l.cam }); at = to }
    }
    if (o.name === 'warmup') {
      const drills = (n: number, not: Drill[]): Drill[] => { const out: Drill[] = []; for (let i = 0; i < n; i++) out.push(one(SHOOTING.filter((d) => !not.includes(d) && !out.includes(d)))); return out }
      const n = secs > 12 ? 2 : 1, h = drills(n, []), a = drills(n, h)
      if (n > 1) { if (rng() < 0.5) h[0] = 'laps'; else a[1] = 'laps' }
      const H = half('home', h, secs), A = half('away', a, secs)
      parts.push({ name: 'warmup', from: o.from, to: o.to, officials: false, home: H, away: A })
      // a man with something to do while the camera is with him: whoever shoots in the middle of that shot
      const doer = (p: HalfPlan, a: number, b: number): string => p.shots.find((s) => s.t > a + 2.2 && s.t < b - 1.2)?.id ?? p.passes.find((s) => s.t > a + 1.5 && s.t < b - 1.5)?.id ?? inp.stars?.find((id) => p.ids.includes(id)) ?? p.ids[0]!
      const warm = (side: 'home' | 'away', p: HalfPlan) => {
        const e = clubs[side].end, star = doer(p, (secs * (side === 'home' ? 1.1 : 2.1)) / 4.2, (secs * (side === 'home' ? 2.1 : 3.1)) / 4.2)
        return {
          wide: move([e * 8, 30, -58], [e * 47, 0, 3], [e * 16, 28, -57], [e * 53, 0, 3], 42),
          behind: move([e * 97, 15.5, -13], [e * 62, 1.5, 0], [e * 97, 14.5, -6], [e * 62, 1.5, 0], 46),
          corner: move([e * 60, 9, -36.5], [e * 80, 3.2, 0], [e * 66, 8.4, -36.5], [e * 82, 3.2, 0], 40),
          man: beside(trackOf(p, star), [e * 13, 6, -12], [e * 11, 5.5, -13], 36),
        }
      }
      const w1 = warm('home', H), w2 = warm('away', A)
      film(secs > 12
        ? rng() < 0.5
          ? [{ share: 1.1, name: 'warm-wide-home', cam: w1.wide }, { share: 1, name: 'warm-behind-home', cam: w1.behind }, { share: 1, name: 'warm-man-away', cam: w2.man }, { share: 1.1, name: 'warm-corner-away', cam: w2.corner }]
          : [{ share: 1.1, name: 'warm-wide-away', cam: w2.wide }, { share: 1, name: 'warm-man-home', cam: w1.man }, { share: 1, name: 'warm-behind-away', cam: w2.behind }, { share: 1.1, name: 'warm-corner-home', cam: w1.corner }]
        : [{ share: 1, name: 'warm-behind-home', cam: rng() < 0.5 ? w1.behind : w1.corner }])
    } else if (o.name === 'rookie') {
      const r = inp.rookie!, c = clubs[r.side], full = [r.id, ...c.ids.filter((id) => id !== r.id)].slice(0, 12), none: string[] = []
      const mine = half(r.side, ['rookie'], secs, full), theirs = half(r.side === 'home' ? 'away' : 'home', ['laps'], secs, none)
      parts.push({ name: 'rookie', from: o.from, to: o.to, officials: false, home: r.side === 'home' ? mine : theirs, away: r.side === 'home' ? theirs : mine })
      const at = trackOf(mine, r.id), e = c.end, gz = Math.sign(c.gate.z) || 1
      film(secs > 6
        ? [{ share: 1.15, name: 'rookie-out', cam: beside(at, [e * 12, 5.4, -11], [e * 9, 5, -13], 33) }, { share: 1.2, name: 'rookie-round', cam: watch(at, [e * 52, 7, -6], [e * 55, 6.4, -4], 36) }, { share: 1, name: 'rookie-mates', cam: watch(trackOf(mine, full[Math.min(6, full.length - 1)]!, 0.8), [e * 30, 9, -10 * gz], [e * 36, 8.4, -10 * gz], 50) }]
        : [{ share: 1, name: 'rookie-out', cam: beside(at, [e * 12, 5.4, -11], [e * 9, 5, -13], 33) }])
    } else if (o.name === 'lights') {
      parts.push({ name: 'lights', from: o.from, to: o.to, officials: false, home: half('home', ['glide'], secs), away: half('away', ['glide'], secs) })
      const d = rng() < 0.5 ? 1 : -1
      film(secs > 6
        ? [{ share: 1.2, name: 'lights-bowl', cam: move([d * 34, 62, -112], [0, -2, 2], [d * 20, 58, -108], [0, -2, 2], 40) }, { share: 1, name: 'lights-ice', cam: move([d * 58, 5.2, -33], [d * -6, 6.5, 10], [d * 50, 5.2, -33], [d * -10, 6.5, 10], 48) }]
        : [{ share: 1, name: 'lights-bowl', cam: move([d * 34, 62, -112], [0, -2, 2], [d * 24, 59, -109], [0, -2, 2], 40) }])
    } else {
      const [intros, anthem, go] = SHOW_SECS.full.ceremony!, seed = Math.floor(rng() * 1e9)
      const cer = (side: 'home' | 'away'): HalfPlan => planCeremony({ side, end: clubs[side].end, start: clubs[side].start, goalie: clubs[side].net, gate: clubs[side].gate, intros, anthem, go, seed: seed + (side === 'home' ? 0 : 1), announced: side === 'home' })
      const H = cer('home')
      parts.push({ name: 'ceremony', from: o.from, to: o.to, officials: true, home: H, away: cer('away') })
      const e = clubs.home.end, N = H.ids.length, x = e * BLUE_FT
      const calls = H.ids.map((id, i) => ({ id, at: callAt(i, N, intros) }))
      calls.forEach((c, i) => {
        const from = i === 0 ? 0 : c.at - 0.35, to = i + 1 < N ? calls[i + 1]!.at - 0.35 : intros
        const cam = i % 2 === 0 ? watch(trackOf(H, c.id, 0.4), [x - e * 15, 11, -5], [x - e * 14, 9.4, -4], 32) : beside(trackOf(H, c.id, 0.4), [-e * 12, 4.6, -9], [-e * 11, 4.6, -10], 34)
        shots.push({ from: o.from + from, to: o.from + to, name: `intro-${i}`, cam })
      })
      const a = o.from + intros
      shots.push({ from: a, to: a + anthem * 0.52, name: 'anthem-line', cam: move([x - e * 15, 5.3, -19], [x, 4.3, -8], [x - e * 15, 5.3, -9], [x, 4.3, 2], 34) })
      shots.push({ from: a + anthem * 0.52, to: a + anthem, name: 'anthem-wide', cam: move([e * 64, 19, -36], [e * 6, 0, 3], [e * 60, 18, -36], [e * 4, 0, 3], 42) })
      // (from here it is the game's own camera: it is already where play will find it)
    }
  }
  const secs = order[order.length - 1]?.to ?? 0
  const [A, B] = pair(inp.colours.home, inp.colours.homeAccent), W = new THREE.Color(1, 0.97, 0.9)
  const ph = rng() * 7, dir = rng() < 0.5 ? 1 : -1
  const roam = (s: number): Spot[] => {
    // four that light the men and four that are only beams, on slow figures over the ice
    const out: Spot[] = []
    for (let i = 0; i < 8; i++) {
      const real = i < 4, sx = i & 1 ? 1 : -1, sz = i & 2 ? 1 : -1, w = dir * (0.5 + 0.07 * i), a = ph + i * 1.7
      out.push({ x: sx * (real ? 62 : 26), z: sz * (real ? 34 : 44), ax: sx * (real ? 38 : 50) + Math.sin(s * w + a) * 34, az: Math.sin(s * w * 1.3 + a * 2) * 27, wide: real ? 30 : 17, k: real ? 0.8 : 0.7, color: i % 3 === 0 ? W : i % 3 === 1 ? A : B, beam: 1 })
    }
    return out
  }
  const light = (s: number): LightState => {
    const o = order.find((q) => s < q.to) ?? order[order.length - 1]!, t = s - o.from, len = o.to - o.from, next = order[order.indexOf(o) + 1]
    if (o.name === 'warmup') return { dark: 0.16, picture: 0, s: 0, spots: [] }
    if (o.name === 'lights') return { dark: 1, picture: 0.62 * ease(t / 0.8), s: t + (len < 6 ? 0.8 : 0), spots: roam(t) }
    if (o.name === 'rookie') {
      const p = parts.find((q) => q.name === 'rookie')!, r = inp.rookie!, at = trackOf(p[r.side], r.id, 0.3)(t), e = clubs[r.side].end, up = next ? ease((t - (len - 2.6)) / 2.2) : 0
      return { dark: 1 - 0.84 * up, picture: 0, s: t, spots: [{ x: e * 50, z: 0, ax: at.x, az: at.z, wide: 17, k: 1.15 * (1 - up), color: W, beam: 0.8 }, { x: e * 20, z: 36, ax: at.x, az: at.z, wide: 20, k: 0.5 * (1 - up), color: A, beam: 0.5 }] }
    }
    const [intros, anthem] = SHOW_SECS.full.ceremony!, p = parts.find((q) => q.name === 'ceremony')!, H = p.home, e = clubs.home.end
    const up = ease((t - intros - anthem + 0.6) / 2.2)
    let i = 0
    H.ids.forEach((_, k) => { if (t >= callAt(k, H.ids.length, intros) - 0.35) i = k })
    const him = trackOf(H, H.ids[i]!, 0.3)(t), all = ease((t - intros + 0.4) / 1.4), low = 1 - up
    return {
      dark: 1 - 0.35 * all * low - up, picture: 0.3 * low * (1 - 0.5 * all), s: t + 3,
      spots: [
        { x: e * 6, z: -22, ax: him.x + (e * BLUE_FT - him.x) * all, az: him.z * (1 - all), wide: 15 + 34 * all, k: 1.1 * low, color: W, beam: 0.8 },
        { x: -e * 6, z: 30, ax: -e * BLUE_FT, az: 0, wide: 46, k: (0.22 + 0.5 * all) * low, color: W, beam: 0.35 },
        { x: e * 60, z: 36, ax: e * 88, az: 0, wide: 22, k: 0.6 * low, color: A, beam: 0.6 },
        { x: -e * 60, z: 36, ax: -e * 88, az: 0, wide: 22, k: 0.35 * low, color: W, beam: 0.4 },
        ...roam(t).slice(4).map((q) => ({ ...q, k: q.k * 0.45 * low })),
      ],
    }
  }
  return {
    secs, parts, light,
    camera: (s) => { const q = shots.find((c) => s >= c.from && s < c.to); return q ? { pose: q.cam(s - (order.find((o) => s < o.to)?.from ?? 0), (s - q.from) / (q.to - q.from)), cut: q.name } : null },
  }
}
