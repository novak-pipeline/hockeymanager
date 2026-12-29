/**
 * A night's show, put together: which parts, in what order, who is in them, where the camera is and what the lights do.
 * Seeded by the game: the drills, the angles, the picture on the ice and the men it stays with all change from night to night.
 */
import * as THREE from 'three'
import type { Drill, HalfPlan } from './warmup'
import { planHalf, SHOOTING } from './warmup'
import { mulberry32 } from '../rng'
import type { Show, ShowPart } from './stage'
import { callAt, numberTimes, runningOrder, SHOW_SECS, type PartTime, type ShowLength, BOWL_TO, COUNT_S, MATES_AT } from '@render2d/broadcast/pregameScript'
import { BLUE_FT, crewAtCeremony, planCeremony, type Spot0 } from './ceremony'
import { beside, move, trackOf, type ShowShot3 } from './shots'
import { crossed, gateShot, clubShot, depthOf, goalieShot, manShot, netShot, type Men, type OnIce } from './scout'
import { aheadOfHim, countThenBowl, underTheBoard } from '../camera/showMoves'
import { DT } from './mover'
import type { BoardNow } from './boardShow'
import { bannerAt, bannerHalf, bannerLight, bannerShots, type Slot } from './bannerNight'
import { guestBody, lineHalf, numberBanner, numberLight, numberShots, route, smile, tapping, type NightMan } from './numberNight'
import { own } from '../cup/man'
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
  /** The parts and their times as the graphics have them; left out, the plain running order. */
  order?: readonly PartTime[]
  /** The man in his first game, if there is one. */
  rookie?: { id: string; side: 'home' | 'away' }
  /** Banner night: where in the rafters the new one goes. */
  banner?: Slot
  /** The night a number goes up: whose, and where in the rafters it goes. */
  number?: NightMan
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
  const night = mulberry32(inp.seed ^ 0x51ab) /* which of its ways each part is filmed tonight */, order = (inp.order ?? runningOrder(inp.length, !!inp.rookie, undefined, !!inp.banner, inp.number ? (inp.number.here ? 'with' : 'gone') : null)).map((p) => ({ ...p })).filter((o) => !inp.only || o.name === inp.only)
  const skip = inp.only ? order[0]?.from ?? 0 : 0
  if (inp.only) { const d = skip; for (const o of order) { o.from -= d; o.to -= d } }
  const parts: ShowPart[] = [], shots: ShowShot3[] = []
  const clubs = { home: inp.home, away: inp.away }, cards = (inp.cards ?? []).map((c) => ({ ...c, at: c.at - skip }))
  const half = (side: 'home' | 'away', drills: Drill[], secs: number, ids = clubs[side].ids): HalfPlan =>
    halfOf(side, drills.map((drill) => ({ drill, secs: secs / drills.length })), Math.floor(rng() * 1e9), ids)
  const halfOf = (side: 'home' | 'away', drills: Array<{ drill: Drill; secs: number }>, seed: number, ids = clubs[side].ids, forGoalie?: { at: number; to: number }): HalfPlan =>
    planHalf({ ids, goalie: clubs[side].goalie, end: clubs[side].end, lefty: inp.lefty, side, seed, ...(forGoalie ? { forGoalie } : {}), gateZ: (Math.sign(clubs[side].end * clubs[side].gate.z) || 1) as -1 | 1, drills })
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
      const mine = cards.filter((c) => c.at < o.to && c.at + c.hold > o.from).map((c) => ({ ...c, at: c.at - o.from }))
      const cuts = [0, ...mine.map((c) => c.at - 0.35).filter((t) => t > 1.5), secs]
      // when the picture will be about a goalie: that spell his club is shooting at him, and one of them is timed for it
      const goalies = new Map<HalfPlan, ReturnType<typeof goalieShot>>()
      const plan = function* (side: 'home' | 'away', drills: Drill[]): Generator<undefined, HalfPlan, undefined> {
        const seed = Math.floor(rng() * 1e9), i = cuts.findIndex((from, k) => k + 1 < cuts.length && mine.some((c) => c.at >= from - 0.01 && c.at < cuts[k + 1]! && c.ids.slice(0, 2).includes(clubs[side].goalie)))
        const even = drills.map((drill) => ({ drill, secs: secs / drills.length }))
        if (i < 0) return halfOf(side, even, seed)
        const who = mine.find((c) => c.at >= cuts[i]! - 0.01 && c.at < cuts[i + 1]!)!.ids, mid = (cuts[i]! + cuts[i + 1]!) / 2
        const from = who.length > 1 && who[1] === clubs[side].goalie ? mid : cuts[i]!, to = who.length > 1 && who[0] === clubs[side].goalie ? mid : cuts[i + 1]!
        // (a drill needs six seconds from its whistle to its first shot: the change goes well before him, or after)
        const [d0, d1] = drills, early = from - 6.5, late = to + 0.3
        const shoots = SHOOTING.filter((d) => drills.includes(d)), only = shoots[0] ?? 'lines', when = early >= 4.5 && d1 !== 'laps' ? Math.min(early, secs / 2) : secs - late >= 4.5 && d0 !== 'laps' ? Math.max(late, secs / 2) : 0
        const set = d1 && when ? [{ drill: d0!, secs: when }, { drill: d1, secs: secs - when }] : [{ drill: only, secs }]
        // (with it goes his picture: a spell in which somebody always crosses in front of him is skated again)
        let best: { h: HalfPlan; q: ReturnType<typeof goalieShot> | undefined; bad: number } | undefined
        for (let k = 0; k < 6 && best?.bad !== 0; k++) {
          if (k) yield
          const h = halfOf(side, k < 3 ? set : [{ drill: 'lines', secs }], seed + k * 7919, undefined, { at: from + 1.15, to }), c = h.caught, own = menOf([h], clubs)
          const q = c && c.t > from && c.t < to ? goalieShot(own, clubs[side].end, h.goalie, from, to, look, c) : undefined, bad = q ? crossed(q.cam, own, h.goalie, from, to) : 2
          if (!best || bad < best.bad) best = { h, q, bad }
        }
        if (best!.q) goalies.set(best!.h, best!.q)
        return best!.h
      }
      let H = yield* plan('home', h), A = yield* plan('away', a)
      // the cards say who the picture is about: while one is up the camera is on its man (two men: one after the other), else on a club
      let all = menOf([H, A], clubs)
      let side: 'home' | 'away' = rng() < 0.5 ? 'home' : 'away', last = ''
      type Seen = { from: number; to: number; side: 'home' | 'away'; q: ReturnType<typeof clubShot> }
      const best = (from: number, to: number, first: 'home' | 'away', not: string): Seen => {
        const one = (k: 'home' | 'away'): Seen => ({ from, to, side: k, q: clubShot(all, clubs[k].end, from, to, look, not) }), a = one(first)
        if (a.q.take.ok > 0.99) return a
        const b = one(first === 'home' ? 'away' : 'home')
        return b.q.take.ok > a.q.take.ok ? b : a
      }
      const low = (l: Seen[]): number => Math.min(...l.map((k) => k.q.take.ok))
      const places = (from: number, to: number, cuts: number): Seen[] => {
        let l: Seen[] = cuts === 1 ? [best(from, to, side, last)] : []
        // (two pictures, or no one place has them all that long: the cut goes where both hold)
        if (!l.length || (low(l) < 0.99 && to - from > 3)) for (const w of [0.5, 0.42, 0.58, 0.36, 0.64, 0.46, 0.54]) {
          const m = from + (to - from) * w, a = best(from, m, side, last), b = best(m, to, a.side === 'home' ? 'away' : 'home', a.q.name)
          if (!l.length || low([a, b]) > low(l)) l = [a, b]
          if (low(l) > 0.99) break
        }
        // (no two places hold: three short looks)
        if (low(l) < 0.95 && to - from > 3) {
          const m = [from, from + (to - from) / 3, from + ((to - from) * 2) / 3, to], three: Seen[] = []
          for (let i = 0; i < 3; i++) three.push(best(m[i]!, m[i + 1]!, three.length ? (three[i - 1]!.side === 'home' ? 'away' : 'home') : side, three.length ? three[i - 1]!.q.name : last))
          if (low(three) > low(l)) l = three
        }
        return l
      }
      const club = (from: number, to: number, cuts = 1, l = places(from, to, cuts)): void => {
        for (const k of l) {
          shots.push({ from: o.from + k.from, to: o.from + k.to, name: `warm-${k.q.name}-${k.side}`, cam: k.q.cam, rule: 'club' })
          last = k.q.name; side = k.side === 'home' ? 'away' : 'home'
        }
      }
      const man = (id: string, from: number, to: number): void => {
        for (const p of [H, A]) {
          if (id === p.goalie) {
            const c = p.caught && p.caught.t > from && p.caught.t < to ? p.caught : undefined, q = goalies.get(p) ?? goalieShot(all, clubs[p.side].end, id, from, to, look, c)
            shots.push({ from: o.from + from, to: o.from + to, name: `warm-goalie-${p.side}`, cam: q.cam, about: id, rule: 'man' })
            return
          }
          if (!p.ids.includes(id)) continue
          // (one camera, or two when he skates away from the others and one cannot keep both)
          const take = (a: number, b: number): { a: number; b: number; q: ReturnType<typeof manShot> } => ({ a, b, q: manShot(all, trackOf(p, id), id, a, b, look, { yaw: faceOf(p, id) }) })
          const worth = (l: Array<ReturnType<typeof take>>): number => l.reduce((n, k) => n + 6 * k.q.take.ok + k.q.take.club, 0) / l.length
          const whole = [take(from, to)], mid = (from + to) / 2, two = to - from > 4.4 && whole[0]!.q.take.club < 0.85 ? [take(from, mid), take(mid, to)] : whole
          let use = worth(two) > worth(whole) + 0.1 ? two : whole
          const sure = (l: typeof whole): number => Math.min(...l.map((k) => k.q.take.ok))
          if (sure(use) < 0.95 && to - from > 3) for (const w of [[0.5], [0.36], [0.64], [0.33, 0.67], [0.25, 0.6], [0.4, 0.75]]) {
            const m = [0, ...w, 1].map((k) => from + (to - from) * k), l = m.slice(1).map((b, i) => take(m[i]!, b))
            if (sure(l) > sure(use)) use = l
            if (sure(use) > 0.99) break
          }
          for (const k of use) shots.push({ from: o.from + k.a, to: o.from + k.b, name: `warm-man-${id}`, cam: k.q.cam, about: id, rule: 'man' })
          return
        }
        club(from, to)
      }
      // it opens on a club: a start with both of them scattered over the ice is started again
      let open: Seen[] | undefined
      if (cuts.length > 2) for (let k = 0; k < 4; k++) {
        yield
        if (k) { H = yield* plan('home', h); A = yield* plan('away', a); all = menOf([H, A], clubs) }
        open = places(0, cuts[1]!, cuts[1]! > 4.6 ? 2 : 1)
        if (low(open) > 0.95) break
      }
      parts.push({ name: 'warmup', from: o.from, to: o.to, officials: false, home: H, away: A })
      for (let i = 0; i + 1 < cuts.length; i++) {
        yield
        const from = cuts[i]!, to = cuts[i + 1]!, card = mine.find((c) => c.at >= from - 0.01 && c.at < to), who = card?.ids ?? [], half2 = (from + to) / 2
        if (who.length >= 2) { man(who[0]!, from, half2); man(who[1]!, half2, to) }
        else if (who.length === 1) man(who[0]!, from, to)
        else club(from, to, to - from > 4.6 ? 2 : 1, i === 0 ? open : undefined)
      }
    } else if (o.name === 'rookie') {
      const r = inp.rookie!, c = clubs[r.side], full = [r.id, ...c.ids.filter((id) => id !== r.id)].slice(0, 12), none: string[] = []
      const mine = half(r.side, ['rookie'], secs, full), theirs = half(r.side === 'home' ? 'away' : 'home', ['laps'], secs, none)
      parts.push({ name: 'rookie', from: o.from, to: o.to, officials: false, home: r.side === 'home' ? mine : theirs, away: r.side === 'home' ? theirs : mine })
      const at = trackOf(mine, r.id), e = c.end, r0 = secs * 0.34, r1 = secs * MATES_AT
      film(secs > 6
        ? [{ share: 0.34, name: 'rookie-out', cam: aheadOfHim(at) }, { share: MATES_AT - 0.34, name: 'rookie-round', cam: manShot(menOf([mine], clubs, false), at, r.id, r0, r1, look, { dist: [11, 14, 17], high: [4.4, 5.6], yaw: faceOf(mine, r.id) }).cam }, { share: 1 - MATES_AT, name: 'rookie-mates', cam: (gateShot(menOf([mine], clubs, false), c.gate, r1, secs, look) ?? clubShot(menOf([mine], clubs, false), e, r1, secs, look)).cam }]
        : [{ share: 1, name: 'rookie-out', cam: beside(at, [e * 12, 5.4, -11], [e * 9, 5, -13], 33) }])
    } else if (o.name === 'banner') {
      const e = clubs.home.end, c = clubs.home
      parts.push({ name: 'banner', from: o.from, to: o.to, officials: false, home: bannerHalf('home', c.ids.slice(0, 12), c.goalie, e, secs), away: bannerHalf('away', [], clubs.away.goalie, clubs.away.end, secs) })
      shots.push(...bannerShots(o.from, secs, e, inp.banner!))
    } else if (o.name === 'number') {
      const e = clubs.home.end, n = inp.number!, T = numberTimes(secs), line = (k: 'home' | 'away'): HalfPlan => lineHalf(k, clubs[k].ids.slice(0, 9), clubs[k].goalie, clubs[k].end, secs)
      parts.push({ name: 'number', from: o.from, to: o.to, officials: false, home: line('home'), away: line('away') })
      shots.push(...numberShots(o.from, T, e, n.slot, route(T, clubs.home.gate), n.here))
    } else if (o.name === 'lights') {
      const some = (k: 'home' | 'away'): string[] => clubs[k].ids.slice(0, 8), // (all of them are in the picture at once: sixteen fill it, and cost what play does)
        h = half('home', ['glide'], secs, some('home')), a = half('away', ['glide'], secs, some('away')), all = menOf([h, a], clubs)
      parts.push({ name: 'lights', from: o.from, to: o.to, officials: false, home: h, away: a })
      const d = rng() < 0.5 ? 1 : -1
      if (secs > 6) {
        // the count on the scoreboard and the whole bowl; then over the home goalie onto his men on the picture; then low, with one of them through the beams
        // (on every other night the man comes first and the goalie's end after him, and the cut between them is not always half way)
        const t1 = BOWL_TO, share = 0.42 + 0.16 * night(), manFirst = night() < 0.5, t2 = t1 + (secs - t1) * share, e = clubs.home.end, [r0, r1, n0, n1] = manFirst ? [t1, t2, t2, secs] : [t2, secs, t1, t2]
        const runs = h.ids.map((id) => ({ id, q: manShot(all, trackOf(h, id), id, r0!, r1!, look, { dist: [10, 13, 16], high: [3, 4.2], ly: 3.6, clear: true, deep: true, yaw: faceOf(h, id) }) })).map((r) => ({ ...r, deep: depthOf(r.q.cam, trackOf(h, r.id), r0!, r1!) })), worth = (t: { ok: number; pass: number; cut: number; lens: number }): number => (t.pass < 0.04 && !t.cut && !t.lens ? 2 : 0) + t.ok, top = Math.max(...runs.map((r) => worth(r.q.take) + 2 * r.deep))
        const run = runs.find((r) => worth(r.q.take) + 2 * r.deep > top - 0.001)!
        shots.push({ from: o.from, to: o.from + t1, name: 'lights-bowl', cam: countThenBowl(d, COUNT_S, t1) })
        const two: ShowShot3[] = [{ from: o.from + n0!, to: o.from + n1!, name: 'lights-net', cam: netShot(all, e, n0!, n1!, look).cam }, { from: o.from + r0!, to: o.from + r1!, name: 'lights-run', cam: run.q.cam, about: run.id, rule: 'man' }]
        shots.push(...two.sort((a, b) => a.from - b.from))
      } else film([{ share: 1, name: 'lights-bowl', cam: move([d * 34, 62, -112], [0, -2, 2], [d * 24, 59, -109], [0, -2, 2], 40) }])
    } else {
      const [intros, anthem, go] = SHOW_SECS.full.ceremony!, seed = Math.floor(rng() * 1e9)
      const cer = (side: 'home' | 'away'): HalfPlan => planCeremony({ side, end: clubs[side].end, start: clubs[side].start, goalie: clubs[side].net, gate: clubs[side].gate, intros, anthem, go, seed: seed + (side === 'home' ? 0 : 1), announced: side === 'home' })
      const H = cer('home')
      const V = cer('away'), men = menOf([H, V], clubs, false), crew = crewAtCeremony(), all: Men = (s) => [...men(s), ...crew]
      parts.push({ name: 'ceremony', from: o.from, to: o.to, officials: true, home: H, away: V })
      const e = clubs.home.end, N = H.ids.length, x = e * BLUE_FT
      const calls = H.ids.map((id, i) => ({ id, at: callAt(i, N, intros) }))
      // (tonight's way with the introductions: from a stand then along with him, the same turned about, or low through a long lens then
      // from above; from his one side or his other; and the first of them under the scoreboard two nights of three)
      const stand = { dist: [15, 18, 21], high: [5, 8], stay: true, fov: 30 }, along = { dist: [11, 14], high: [4.6], fov: 34 }
      const pairOf = [[stand, along], [along, stand], [{ dist: [24, 28, 32], high: [3, 4], stay: true, fov: 19 }, { dist: [20, 24], high: [8, 10], stay: true, fov: 28 }]][Math.floor(night() * 3)]!
      const by = night() < 0.5 ? 1 as const : -1 as const, under = night() < 0.67
      for (const [i, c] of calls.entries()) {
        yield
        const from = i === 0 ? 0 : c.at - 0.35, to = i + 1 < N ? calls[i + 1]!.at - 0.35 : intros
        // (from wherever nobody already on the line, or on his way to it, is between him and the lens)
        const cam = manShot(all, trackOf(H, c.id, 0.4), c.id, i === 0 && under ? c.at + 0.95 : from, to, look, { ...pairOf[i % 2]!, yaw: faceOf(H, c.id), side: by }).cam
        // (the first of them is seen on the scoreboard too: that is where the building looks)
        const board = i === 0 && under ? c.at + 0.95 : from
        if (board > from) shots.push({ from: o.from + from, to: o.from + board, name: 'board-intro', cam: underTheBoard(clubs.home.end), about: c.id })
        shots.push({ from: o.from + board, to: o.from + to, name: `intro-${i}`, cam, about: c.id, rule: 'man' })
      }
      const a = o.from + intros
      // the anthem in two pictures: along the line of men, the two lines from the corner, or both of them from high behind the other goal;
      // any two, in either order. (All of them over the ice, clear of the scoreboard.)
      const ways: Array<{ name: string; cam: ShowShot3['cam'] }> = [
        { name: 'anthem-line', cam: move([x - e * 15, 5.3, -19], [x, 4.3, -8], [x - e * 15, 5.3, -9], [x, 4.3, 2], 34) },
        { name: 'anthem-wide', cam: move([e * 64, 19, -36], [e * 6, 0, 3], [e * 60, 18, -36], [e * 4, 0, 3], 42) },
        { name: 'anthem-high', cam: move([-e * 74, 27, 10], [e * 14, 0, 1], [-e * 66, 24, 7], [e * 16, 0, 0], 40) },
      ]
      const first = Math.floor(night() * 3), second = (first + 1 + Math.floor(night() * 2)) % 3, cut = 0.44 + 0.14 * night()
      shots.push({ from: a, to: a + anthem * cut, ...ways[first]! }, { from: a + anthem * cut, to: a + anthem - 0.9, ...ways[second]! })
      // the lights come up on the whole bowl, seen from low in one corner or the other
      const c = night() < 0.5 ? e : -e
      shots.push({ from: a + anthem - 0.9, to: a + anthem + 1.7, name: 'lights-up', cam: move([c * 70, 11, -34], [-c * 20, 13, 26], [c * 64, 11, -34], [-c * 24, 13, 26], 58) })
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
   * Down among the men the lamps work for the camera. Over the goalie: one comes from far out in front of him, so he has a bright edge
   * and his shadow falls to the lens, and a wide weak one from behind it keeps the backs of the others from being holes in the lit ice.
   * With a man: one stands behind him, its beam in the picture, and one shows his face.
   */
  const lamps = (s: number, t: number, p: ShowPart, spots: Spot[]): Spot[] => {
    const q = shots.find((c) => s >= c.from && s < c.to), e = clubs.home.end, g = e * 84.6
    if (q?.name === 'lights-net') {
      spots[0] = { x: g - e * 46, z: 16 * dir, ax: g, az: 0, wide: 20, k: 0.95, color: W, beam: 0.55 }
      spots[1] = { x: g + e * 34, z: 0, ax: e * 60, az: 0, wide: 64, k: 0.3, color: W, beam: 0 }
    } else if (q?.name === 'lights-run') {
      const c = q.cam(t, (s - q.from) / (q.to - q.from)), him = trackOf(p.home, q.about!, 0.3)(t), dx = him.x - c.px, dz = him.z - c.pz, L = Math.hypot(dx, dz) || 1
      spots[0] = { x: him.x + (dx / L) * 40 - (dz / L) * 14, z: him.z + (dz / L) * 40 + (dx / L) * 14, ax: him.x, az: him.z, wide: 18, k: 1, color: W, beam: 0.8 }
      spots[1] = { x: him.x - (dx / L) * 46, z: him.z - (dz / L) * 46, ax: him.x, az: him.z, wide: 26, k: 0.6, color: W, beam: 0 }
    }
    return spots
  }
  const light = (s: number): LightState => {
    const o = order.find((q) => s < q.to) ?? order[order.length - 1]!, t = s - o.from, len = o.to - o.from, next = order[order.indexOf(o) + 1]
    if (o.name === 'warmup') return { dark: 0.2, bowl: 0.62, picture: 0, s: 0, spots: [] } // (the ice is lit, the seats are not yet)
    if (o.name === 'lights') {
      const spots = lamps(s, t, parts.find((q) => q.name === 'lights')!, roam(t))
      if (len < 6) return { dark: 1, scene: 0, picture: 0.62 * ease(t / 0.8), s: t + 0.8, spots }
      // (the count: the house goes down, a pair of beams more with every second; all of it, and the picture on the ice, when it is out)
      const on = (i: number): number => t >= COUNT_S ? 1 : 0.5 * ease((t - (i >> 1) - 0.05) / 0.25)
      const down = ease(t / 1.2)
      return { dark: 0.2 + 0.8 * down, bowl: 0.62 + 0.38 * down, scene: t >= BOWL_TO ? 1 : 0, picture: 0.62 * ease((t - COUNT_S) / 0.5), s: Math.max(0, t - COUNT_S), spots: t < COUNT_S + 0.01 ? spots.map((q, i) => ({ ...q, k: q.k * (i < 6 ? on(i) : 0) })) : spots }
    }
    if (o.name === 'banner') return bannerLight(t, len, clubs.home.end, inp.banner!, A, W)
    if (o.name === 'number') return numberLight(t, numberTimes(len), inp.number!.slot, route(numberTimes(len), clubs.home.gate), inp.number!.here, A, W)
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
  /** The board: the warm-up clock runs to the count, the crest, each starter from his call to the next, the crest through the anthem; then the game's own score. */
  const board = (s: number): BoardNow | null => {
    const o = order.find((q) => s < q.to), t = o ? s - o.from : 0, dark = order.find((q) => q.name === 'lights')
    if (!o) return null
    if (o.name === 'banner') return { kind: 'crest' }
    if (o.name === 'number') { const n = inp.number!; return { kind: 'honour', id: n.id, name: n.name, number: n.number, years: n.years, rows: n.rows, of: n.of } }
    if (o.name === 'rookie') return { kind: 'man', id: inp.rookie!.id }
    if (o.name === 'warmup') return dark && dark.from >= o.to ? { kind: 'clock', left: dark.from + COUNT_S - s } : { kind: 'crest' }
    if (o.name === 'lights') return o.to - o.from > 6 && t < COUNT_S ? { kind: 'count', left: COUNT_S - t } : { kind: 'crest' }
    const [intros, anthem] = SHOW_SECS.full.ceremony!, ids = clubs.home.start.map((p) => p.id)
    if (t >= intros + anthem) return null
    const i = t < intros ? ids.reduce((n, _, k) => (t >= callAt(k, ids.length, intros) - 0.1 ? k : n), -1) : -1
    return i < 0 ? { kind: 'crest' } : { kind: 'man', id: ids[i]! }
  }
  const flag = order.find((q) => q.name === 'banner'), his = inp.number && order.find((q) => q.name === 'number')
  const night2 = (): Partial<Show> => {
    const n = inp.number!, T = numberTimes(his!.to - his!.from), way = route(T, clubs.home.gate), on = (s: number): boolean => s >= his!.from && s < his!.to
    return {
      raises: n.number,
      banner: (s) => (s >= his!.to ? null : (on(s) && numberBanner(s - his!.from, T, n.slot)) || 'out'),
      taps: (id, s) => (on(s) ? tapping(T, s - his!.from, own(id, 21)) : null),
      ...(n.here ? { guest: { id: n.id, ...(n.age !== undefined ? { age: n.age } : {}), smile: (s: number) => smile(T, s - his!.from), gate: clubs.home.gate, at: (s, B) => { const t = s - his!.from; return on(s) && t < T.home ? { at: way(t), body: guestBody(n.id, T, way, t, numberBanner(t, T, n.slot), B) } : null } } } : {}),
    }
  }
  return {
    ...(his ? night2() : {}),
    ...(flag ? { banner: (s: number) => (s < flag.from ? 'out' as const : s < flag.to ? bannerAt(s - flag.from, flag.to - flag.from, clubs.home.end, inp.banner!) : null) } : {}),
    secs, parts, light, board, shots, colours: inp.colours,
    camera: (s) => { const q = shots.find((c) => s >= c.from && s < c.to); return q ? { pose: q.cam(s - (order.find((o) => s < o.to)?.from ?? 0), (s - q.from) / (q.to - q.from)), cut: q.name } : null },
  }
}
