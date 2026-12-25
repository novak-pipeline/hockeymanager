/**
 * A night's show, put together: which parts, in what order, who is in them, where the camera is and what the lights do.
 * Seeded by the game: the drills, the angles, the picture on the ice and the men it stays with all change from night to night.
 */
import * as THREE from 'three'
import type { Drill, HalfPlan } from './warmup'
import { planHalf, SHOOTING } from './warmup'
import { mulberry32 } from '../rng'
import type { Show, ShowPart } from './stage'
import { callAt, runningOrder, SHOW_SECS, type ShowLength, MATES_AT } from '@render2d/broadcast/pregameScript'
import { BLUE_FT, planCeremony, type Spot0 } from './ceremony'
import { beside, move, trackOf, type ShowShot3 } from './shots'
import { gateShot, clubShot, iceShot, manShot, type Men, type OnIce } from './scout'
import { aheadOfHim, roundTheBowl } from '../camera/showMoves'
import { DT } from './mover'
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
  /** The graphics that are up (s into the show) and the men each is about. */
  cards?: Array<{ at: number; hold: number; ids: string[] }>
  /** Only this part (test page). */
  only?: string
}
/** Everybody on the ice at a moment of a part, the goalies in their nets. */
const menOf = (P: HalfPlan[], clubs: { home: ShowClub; away: ShowClub }, nets = true): Men => (s) => {
  const out: OnIce[] = []
  for (const p of P) {
    const c = Math.max(0, Math.min(p.n - 1, Math.round(s / DT)))
    p.ids.forEach((id, i) => out.push({ id, x: p.x[i]![c]!, z: p.z[i]![c]! }))
    if (nets && !p.ids.includes(p.goalie)) out.push({ id: p.goalie, x: clubs[p.side].end * 84.6, z: 0 })
  }
  return out
}
/** Which way one man of a half looks. */
const faceOf = (p: HalfPlan, id: string) => (s: number): number => p.yaw[p.ids.indexOf(id)]![Math.max(0, Math.min(p.n - 1, Math.round(s / DT)))]!
const ease = (x: number): number => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k) }

export function planShow(inp: ShowInput): Show {
  const steps = planShowSteps(inp)
  for (;;) { const r = steps.next(); if (r.done) return r.value }
}
/** The same in small pieces, so that it can be worked out while the viewer still chooses how to watch. */
export function* planShowSteps(inp: ShowInput): Generator<undefined, Show, undefined> {
  const rng = mulberry32(inp.seed ^ 0x9e37), look = mulberry32(inp.seed ^ 0x3c6e) /* the cameras' own dice: what is filmed never changes what is done */, one = <T>(l: readonly T[]): T => l[Math.floor(rng() * l.length)]!
  const order = runningOrder(inp.length, !!inp.rookie).filter((o) => !inp.only || o.name === inp.only)
  const skip = inp.only ? order[0]?.from ?? 0 : 0
  if (inp.only) { const d = skip; for (const o of order) { o.from -= d; o.to -= d } }
  const parts: ShowPart[] = [], shots: ShowShot3[] = []
  const clubs = { home: inp.home, away: inp.away }, cards = (inp.cards ?? []).map((c) => ({ ...c, at: c.at - skip }))
  const half = (side: 'home' | 'away', drills: Drill[], secs: number, ids = clubs[side].ids): HalfPlan =>
    planHalf({ ids, goalie: clubs[side].goalie, end: clubs[side].end, lefty: inp.lefty, side, seed: Math.floor(rng() * 1e9), gateZ: (Math.sign(clubs[side].end * clubs[side].gate.z) || 1) as -1 | 1, drills: drills.map((drill) => ({ drill, secs: secs / drills.length })) })
  for (const o of order) {
    yield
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
      // the cards say who the picture is about: while one is up the camera is on its man (two men: one after the other), else on a club
      const all = menOf([H, A], clubs), mine = cards.filter((c) => c.at < o.to && c.at + c.hold > o.from).map((c) => ({ ...c, at: c.at - o.from }))
      const cuts = [0, ...mine.map((c) => c.at - 0.35).filter((t) => t > 1.5), secs]
      let side: 'home' | 'away' = rng() < 0.5 ? 'home' : 'away', last = ''
      type Seen = { from: number; to: number; side: 'home' | 'away'; q: ReturnType<typeof clubShot> }
      const best = (from: number, to: number, first: 'home' | 'away', not: string): Seen => {
        const one = (k: 'home' | 'away'): Seen => ({ from, to, side: k, q: clubShot(all, clubs[k].end, from, to, look, not) }), a = one(first)
        if (a.q.take.ok > 0.99) return a
        const b = one(first === 'home' ? 'away' : 'home')
        return b.q.take.ok > a.q.take.ok ? b : a
      }
      const club = (from: number, to: number, cuts = 1): void => {
        const low = (l: Seen[]): number => Math.min(...l.map((k) => k.q.take.ok))
        let l: Seen[] = cuts === 1 ? [best(from, to, side, last)] : []
        // (two pictures, or no one place has them all that long: the cut goes where both hold)
        if (!l.length || (low(l) < 0.99 && to - from > 3)) for (const w of [0.5, 0.42, 0.58, 0.36, 0.64, 0.46, 0.54]) {
          const m = from + (to - from) * w, a = best(from, m, side, last), b = best(m, to, a.side === 'home' ? 'away' : 'home', a.q.name)
          if (!l.length || low([a, b]) > low(l)) l = [a, b]
          if (low(l) > 0.99) break
        }
        for (const k of l) {
          shots.push({ from: o.from + k.from, to: o.from + k.to, name: `warm-${k.q.name}-${k.side}`, cam: k.q.cam, rule: 'club' })
          last = k.q.name; side = k.side === 'home' ? 'away' : 'home'
        }
      }
      const man = (id: string, from: number, to: number): void => {
        for (const p of [H, A]) {
          if (id === p.goalie) {
            // out in front of him, where the shots come from
            const e = Math.sign(clubs[p.side].end)
            const q = manShot(all, () => ({ x: e * 84.6, z: 0 }), id, from, to, look, { fov: 34, dist: [17, 21, 25], high: [4.6, 6], ly: 0.9, stay: true, yaw: () => (-e * Math.PI) / 2 })
            shots.push({ from: o.from + from, to: o.from + to, name: `warm-goalie-${p.side}`, cam: q.cam, about: id, rule: 'man' })
            return
          }
          if (!p.ids.includes(id)) continue
          // (one camera, or two when he skates away from the others and one cannot keep both)
          const take = (a: number, b: number): { a: number; b: number; q: ReturnType<typeof manShot> } => ({ a, b, q: manShot(all, trackOf(p, id), id, a, b, look, { yaw: faceOf(p, id) }) })
          const worth = (l: Array<ReturnType<typeof take>>): number => l.reduce((n, k) => n + 6 * k.q.take.ok + k.q.take.club, 0) / l.length
          const whole = [take(from, to)], mid = (from + to) / 2, two = to - from > 4.4 && whole[0]!.q.take.club < 0.85 ? [take(from, mid), take(mid, to)] : whole
          for (const k of worth(two) > worth(whole) + 0.1 ? two : whole) shots.push({ from: o.from + k.a, to: o.from + k.b, name: `warm-man-${id}`, cam: k.q.cam, about: id, rule: 'man' })
          return
        }
        club(from, to)
      }
      for (let i = 0; i + 1 < cuts.length; i++) {
        yield
        const from = cuts[i]!, to = cuts[i + 1]!, card = mine.find((c) => c.at >= from - 0.01 && c.at < to), who = card?.ids ?? [], half2 = (from + to) / 2
        if (who.length >= 2) { man(who[0]!, from, half2); man(who[1]!, half2, to) }
        else if (who.length === 1) man(who[0]!, from, to)
        else club(from, to, to - from > 4.6 ? 2 : 1)
      }
    } else if (o.name === 'rookie') {
      const r = inp.rookie!, c = clubs[r.side], full = [r.id, ...c.ids.filter((id) => id !== r.id)].slice(0, 12), none: string[] = []
      const mine = half(r.side, ['rookie'], secs, full), theirs = half(r.side === 'home' ? 'away' : 'home', ['laps'], secs, none)
      parts.push({ name: 'rookie', from: o.from, to: o.to, officials: false, home: r.side === 'home' ? mine : theirs, away: r.side === 'home' ? theirs : mine })
      const at = trackOf(mine, r.id), e = c.end, r0 = secs * 0.34, r1 = secs * MATES_AT
      film(secs > 6
        ? [{ share: 0.34, name: 'rookie-out', cam: aheadOfHim(at) }, { share: MATES_AT - 0.34, name: 'rookie-round', cam: manShot(menOf([mine], clubs, false), at, r.id, r0, r1, look, { dist: [11, 14, 17], high: [4.4, 5.6], yaw: faceOf(mine, r.id) }).cam }, { share: 1 - MATES_AT, name: 'rookie-mates', cam: (gateShot(menOf([mine], clubs, false), c.gate, r1, secs, look) ?? clubShot(menOf([mine], clubs, false), e, r1, secs, look)).cam }]
        : [{ share: 1, name: 'rookie-out', cam: beside(at, [e * 12, 5.4, -11], [e * 9, 5, -13], 33) }])
    } else if (o.name === 'lights') {
      const some = (k: 'home' | 'away'): string[] => clubs[k].ids.slice(0, 8), // (all of them are in the picture at once: sixteen fill it, and cost what play does)
        h = half('home', ['glide'], secs, some('home')), a = half('away', ['glide'], secs, some('away')), all = menOf([h, a], clubs)
      parts.push({ name: 'lights', from: o.from, to: o.to, officials: false, home: h, away: a })
      const d = rng() < 0.5 ? 1 : -1
      film(secs > 6
        ? [{ share: 1.2, name: 'lights-bowl', cam: roundTheBowl(d) }, { share: 1, name: 'lights-ice', cam: iceShot(all, (secs * 1.2) / 2.2, secs, look).cam }]
        : [{ share: 1, name: 'lights-bowl', cam: move([d * 34, 62, -112], [0, -2, 2], [d * 24, 59, -109], [0, -2, 2], 40) }])
    } else {
      const [intros, anthem, go] = SHOW_SECS.full.ceremony!, seed = Math.floor(rng() * 1e9)
      const cer = (side: 'home' | 'away'): HalfPlan => planCeremony({ side, end: clubs[side].end, start: clubs[side].start, goalie: clubs[side].net, gate: clubs[side].gate, intros, anthem, go, seed: seed + (side === 'home' ? 0 : 1), announced: side === 'home' })
      const H = cer('home')
      const V = cer('away'), all = menOf([H, V], clubs, false)
      parts.push({ name: 'ceremony', from: o.from, to: o.to, officials: true, home: H, away: V })
      const e = clubs.home.end, N = H.ids.length, x = e * BLUE_FT
      const calls = H.ids.map((id, i) => ({ id, at: callAt(i, N, intros) }))
      for (const [i, c] of calls.entries()) {
        yield
        const from = i === 0 ? 0 : c.at - 0.35, to = i + 1 < N ? calls[i + 1]!.at - 0.35 : intros
        // (from wherever nobody already on the line, or on his way to it, is between him and the lens)
        const cam = manShot(all, trackOf(H, c.id, 0.4), c.id, from, to, look, i % 2 === 0 ? { dist: [15, 18, 21], high: [5, 8], stay: true, fov: 30, yaw: faceOf(H, c.id) } : { dist: [11, 14], high: [4.6], fov: 34, yaw: faceOf(H, c.id) }).cam
        shots.push({ from: o.from + from, to: o.from + to, name: `intro-${i}`, cam, about: c.id, rule: 'man' })
      }
      const a = o.from + intros
      shots.push({ from: a, to: a + anthem * 0.52, name: 'anthem-line', cam: move([x - e * 15, 5.3, -19], [x, 4.3, -8], [x - e * 15, 5.3, -9], [x, 4.3, 2], 34) })
      shots.push({ from: a + anthem * 0.52, to: a + anthem - 0.9, name: 'anthem-wide', cam: move([e * 64, 19, -36], [e * 6, 0, 3], [e * 60, 18, -36], [e * 4, 0, 3], 42) })
      // the lights come up on the whole bowl, seen from low in a corner
      shots.push({ from: a + anthem - 0.9, to: a + anthem + 1.7, name: 'lights-up', cam: move([e * 70, 11, -34], [-e * 20, 13, 26], [e * 64, 11, -34], [-e * 24, 13, 26], 58) })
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
  /**
   * One of the four lamps works for the camera in the light show: from behind the lens onto whoever is nearest to it (they pass, so
   * it is their middle, the near ones counting most). A man close by with only the bright ice behind him is a black hole in the picture.
   */
  const lensLight = (s: number, t: number, p: ShowPart): Spot | null => {
    const q = shots.find((c) => s >= c.from && s < c.to)
    if (q?.name !== 'lights-ice') return null // (from up in the bowl nobody is near, and the lamp is only a white disc)
    const c = q.cam(t, (s - q.from) / (q.to - q.from)), dx = c.lx - c.px, dz = c.lz - c.pz, L = Math.hypot(dx, dz) || 1
    let n = 0, x = 0, z = 0
    for (const m of menOf([p.home, p.away], clubs)(t)) {
      const far = ((m.x - c.px) * dx + (m.z - c.pz) * dz) / L, w = far > 3 ? 1 / Math.hypot(m.x - c.px, m.z - c.pz) ** 4 : 0
      n += w; x += m.x * w; z += m.z * w
    }
    if (!n) return null
    x /= n; z /= n
    return { x: c.px - (dx / L) * 34, z: c.pz - (dz / L) * 34, ax: x, az: z, wide: 34, k: 0.8, color: W, beam: 0 }
  }
  const light = (s: number): LightState => {
    const o = order.find((q) => s < q.to) ?? order[order.length - 1]!, t = s - o.from, len = o.to - o.from, next = order[order.indexOf(o) + 1]
    if (o.name === 'warmup') return { dark: 0.2, bowl: 0.62, picture: 0, s: 0, spots: [] } // (the ice is lit, the seats are not yet)
    if (o.name === 'lights') {
      const spots = roam(t), key = lensLight(s, t, parts.find((q) => q.name === 'lights')!)
      if (key) spots[0] = key
      return { dark: 1, picture: 0.62 * ease(t / 0.8), s: t + (len < 6 ? 0.8 : 0), spots }
    }
    if (o.name === 'rookie') {
      const p = parts.find((q) => q.name === 'rookie')!, r = inp.rookie!, at = trackOf(p[r.side], r.id, 0.3)(t), e = clubs[r.side].end, up = next ? ease((t - (len > 6 ? len * MATES_AT - 0.4 : len - 2.6)) / 2.2) : 0 // (the lights are on their way as the picture goes to his mates)
      return { dark: 1 - 0.8 * up, bowl: 1 - 0.38 * up, picture: 0, s: t, spots: [{ x: e * 50, z: 0, ax: at.x, az: at.z, wide: 17, k: 1.15 * (1 - up), color: W, beam: 0.8 }, { x: e * 20, z: 36, ax: at.x, az: at.z, wide: 20, k: 0.5 * (1 - up), color: A, beam: 0.5 }] }
    }
    const [intros, anthem] = SHOW_SECS.full.ceremony!, p = parts.find((q) => q.name === 'ceremony')!, H = p.home, e = clubs.home.end
    const up = ease((t - intros - anthem + 0.6) / 2.2)
    let i = 0
    H.ids.forEach((_, k) => { if (t >= callAt(k, H.ids.length, intros) - 0.35) i = k })
    const him = trackOf(H, H.ids[i]!, 0.3)(t), all = ease((t - intros + 0.4) / 1.4), low = 1 - up
    return {
      dark: 1 - 0.35 * all * low - up,
      // (the seats: four breakers in a second and a half, each a step up)
      bowl: (1 - 0.35 * all) * (1 - [0, 1, 2, 3].reduce((n, i) => n + ease((t - intros - anthem + 0.6 - 0.44 * i) / 0.2) / 4, 0)), picture: 0.3 * low * (1 - 0.5 * all), s: t + 3,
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
    secs, parts, light, shots, colours: inp.colours,
    camera: (s) => { const q = shots.find((c) => s >= c.from && s < c.to); return q ? { pose: q.cam(s - (order.find((o) => s < o.to)?.from ?? 0), (s - q.from) / (q.to - q.from)), cut: q.name } : null },
  }
}
