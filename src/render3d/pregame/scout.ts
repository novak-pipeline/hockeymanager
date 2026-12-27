/**
 * The pregame's camera scout. The show is planned ahead, so every man's place is known before the first picture: a few hundred
 * low cameras (from the glass, along the blue line, from behind the net, round a man) are tried against the real tracks and
 * the ones that show the club, close, with nobody in the way are kept. A wide shot of empty ice cannot get through.
 */
import type { CamPose, Ndc } from '../camera/project'
import { inTheWay } from '../camera/clearLine'
import { lowByTheGate } from '../camera/showMoves'
import type { ShowShot3 } from './shots'

export interface OnIce { id: string; x: number; z: number }
export type Cam = ShowShot3['cam']
/** Everybody on the ice at `s` seconds of the part. */
export type Men = (s: number) => OnIce[]

/** What a picture of the club has to have. */
export const CLUB_SHOT = { men: 5, fill: 1 / 3, tall: 1 / 3 } as const
const ASPECT = 16 / 9, HEAD = 6.1
/** Smaller than this share of the picture's height he is a dot. */
const DOT = 0.21
const PASS_FT = 16

export interface Take {
  /** Share of the time the rule holds; and, for one man's picture, that it is a good one of the club as well. */
  ok: number
  club: number
  /** Men in the picture, how much of it their group takes, the tallest of them (shares, on average). */
  men: number
  fill: number
  tall: number
  /** The man it is about: how tall, and how much stands in front of him (0 = nothing). */
  him: number
  way: number
  /** Share of the time somebody is right in front of the lens. */
  lens: number
  /** How close to it others pass, 0 = nobody within PASS_FT: a blurred back for a moment, which is no fault but worse than a clear picture. */
  pass: number
  /** Share of the time the bottom edge cuts off somebody large, a head sticking up into the picture. */
  cut: number
}

/** camera/project.ts `projectNdc` for many points of one picture: the camera's own axes are worked out once (scout.test.ts holds the two together). */
export function lensOf(c: CamPose): (x: number, y: number, z: number, out: Ndc) => Ndc {
  let fx = c.lx - c.px, fy = c.ly - c.py, fz = c.lz - c.pz
  const fl = Math.hypot(fx, fy, fz) || 1
  fx /= fl; fy /= fl; fz /= fl
  const rl = Math.hypot(fz, fx) || 1, rx = -fz / rl, rz = fx / rl, ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy
  const tv = Math.tan((c.fov * Math.PI) / 360), th = tv * ASPECT
  return (x, y, z, out) => {
    const dx = x - c.px, dy = y - c.py, dz = z - c.pz, far = dx * fx + dy * fy + dz * fz
    out.front = far > 1e-6
    out.x = out.front ? (dx * rx + dz * rz) / (far * th) : Infinity
    out.y = out.front ? (dx * ux + dy * uy + dz * uz) / (far * tv) : Infinity
    return out
  }
}
/** The same moments are looked at by every camera: where the men are then is asked once. */
const once = (men: Men): Men => { const memo = new Map<number, OnIce[]>(); return (s) => { let l = memo.get(s); if (!l) memo.set(s, (l = men(s))); return l } }

/** The picture one camera gives from `from` to `to` (s of the part), of the club or of one man. */
export function judge(cam: Cam, men: Men, from: number, to: number, about?: string, step = 0.3): Take {
  const n = Math.max(3, Math.round((to - from) / step)), T: Take = { ok: 0, club: 0, men: 0, fill: 0, tall: 0, him: 0, way: 0, lens: 0, pass: 0, cut: 0 }
  const lo: Ndc = { x: 0, y: 0, front: false }, hi: Ndc = { x: 0, y: 0, front: false }
  for (let i = 0; i <= n; i++) {
    const s = from + ((to - from) * i) / n, c: CamPose = cam(s, i / n), all = men(s), at = lensOf(c)
    let count = 0, x0 = 1, x1 = -1, y0 = 1, y1 = -1, tall = 0, lens = 0, pass = 0, cut = 0, him = 0, seen = false
    for (const m of all) {
      if (!at(m.x, 0, m.z, lo).front || !at(m.x, HEAD, m.z, hi).front) continue
      const h = (hi.y - lo.y) / 2, half = (h * 0.42) / ASPECT * 2, near = Math.hypot(m.x - c.px, m.z - c.pz)
      if (near < (m.id === about ? 7 : 9) && Math.abs(lo.x) < 1.25 && hi.y > -1.05) lens = 1
      if (m.id !== about && near < PASS_FT && Math.abs(lo.x) < 1.1 && hi.y > -1.05) pass = Math.max(pass, ((PASS_FT - near) / 7) ** 2)
      const top = Math.min(1, hi.y), low = Math.max(-1, lo.y), shown = (top - low) / Math.max(1e-6, hi.y - lo.y)
      if (h > 0.26 && shown < 0.6 && hi.y > -1.03 && hi.y < 0.9 && Math.abs(lo.x) < 1.05) cut = 1
      if (m.id === about) { him = h; seen = Math.abs(lo.x) < 0.62 && hi.y < 0.97 && lo.y + (hi.y - lo.y) * 0.5 > -0.5 }
      if (h < DOT || shown < 0.55 || Math.abs(lo.x) > 0.97) continue
      count++
      tall = Math.max(tall, h)
      x0 = Math.min(x0, Math.max(-1, lo.x - half)); x1 = Math.max(x1, Math.min(1, lo.x + half)); y0 = Math.min(y0, low); y1 = Math.max(y1, top)
    }
    const fill = count ? ((x1 - x0) * (y1 - y0)) / 4 : 0, me = about === undefined ? undefined : all.find((m) => m.id === about)
    const close = me ? Math.hypot(me.x - c.px, me.z - c.pz) * 0.7 : 0,
      // (a man a good deal nearer than he is stands in front as a dark shape, wherever in the picture)
      big = me !== undefined && all.some((m) => { if (m === me || Math.hypot(m.x - c.px, m.z - c.pz) > close) return false; const n = at(m.x, HEAD - 1, m.z, hi); return n.front && Math.abs(n.x) < 1.05 && n.y > -0.95 }), way = me ? inTheWay({ x: c.px, z: c.pz }, me, all.filter((m) => m !== me), 3) : 0
    const club = count >= CLUB_SHOT.men && fill >= CLUB_SHOT.fill && tall >= CLUB_SHOT.tall
    T.ok += (about === undefined ? club && !lens : seen && !big && way < 0.35 && him >= 0.4 && !lens) ? 1 : 0
    T.club += club ? 1 : 0; T.men += count; T.fill += fill; T.tall += tall; T.him += him; T.way += way; T.lens += lens; T.pass += pass; T.cut += cut
  }
  for (const k of Object.keys(T) as Array<keyof Take>) T[k] /= n + 1
  return T
}

const rad = Math.PI / 180
/** One place, one slow push of a few feet, looking the same way all the time. */
const still = (x: number, y: number, z: number, a: number, fov: number, push: number): Cam => (_s, u) => {
  const k = u * u * (3 - 2 * u), px = x + Math.cos(a) * push * k, pz = z + Math.sin(a) * push * k
  return { px, py: y, pz, lx: px + Math.cos(a) * 30, ly: y - 2.2, lz: pz + Math.sin(a) * 30, fov }
}

export interface Pick { cam: Cam; name: string; take: Take }
/** One of the best, not always the best: another night another camera. */
function choose(list: Pick[], worth: (t: Take) => number, rng: () => number): Pick {
  const L = list.map((p) => ({ p, w: worth(p.take) })).sort((a, b) => b.w - a.w), top = L[0]!.w
  const good = L.filter((q) => q.w > top - 0.35 && q.p.take.ok >= L[0]!.p.take.ok - 0.02).slice(0, 12)
  return good[Math.floor(rng() * good.length)]!.p
}

/** A picture of a club in its own half (`end`), low and close. `not`: the kind of place the last one was taken from. */
export function clubShot(men: Men, end: number, from: number, to: number, rng: () => number, not = ''): Pick {
  // (a rough look at every place, a close one at the best of them)
  const seen = once(men)
  const rough: Pick[] = [], add = (name: string, cam: Cam): void => { rough.push({ name, cam, take: judge(cam, seen, from, to, undefined, to - from < 2.5 ? 0.3 : 0.6) }) }
  const out0 = end > 0 ? 180 : 0 // (from the end boards toward centre ice)
  for (const fov of [27, 34, 42]) {
    for (const sz of [-1, 1]) for (let u = 6; u <= 78; u += 9) for (let a = 20; a <= 160; a += 20) add('glass', still(end * u, 5.4, sz * 37.6, -sz * a * rad, fov, 2.5))
    for (const u of [14, 24, 33, 42]) for (const z of [-34, -20, 20, 34]) for (const a of [-65, -90, -115, 65, 90, 115]) if (Math.sign(a) !== Math.sign(z)) add('blue', still(end * u, 5, z, a * rad, fov, 2.5))
    for (const z of [-17, -11, 11, 17]) for (const a of [-24, -10, 0, 10, 24]) add('net', still(end * 95.5, 7.6, z, (out0 + a) * rad, fov + 6, 2))
  }
  // (job 5's: over the shooters to the goalie, from the near boards at the blue line)
  add('shooters', (_s, u) => { const k = u * u * (3 - 2 * u); return { px: end * (33 + 5 * k), py: 8.5 - 0.9 * k, pz: -37.5, lx: end * 76, ly: 2.4, lz: 1, fov: 33 - 2 * k } })
  // in the pack: along with one of them, the others round him
  const mine = men(from).filter((m) => m.x * end > 0 && Math.abs(m.x) < 84)
  mine.forEach((m) => {
    const at = (s: number): { x: number; z: number } => { let x = 0, z = 0; for (const d of [-0.5, -0.25, 0, 0.25, 0.5]) { const q = men(s + d).find((o) => o.id === m.id)!; x += q.x / 5; z += q.z / 5 } return { x, z } }
    const n = 12, track = Array.from({ length: n + 1 }, (_, k) => at(from + ((to - from) * k) / n))
    const on = (u: number): { x: number; z: number } => { const f = Math.max(0, Math.min(n - 1e-6, u * n)), k = Math.floor(f), a = track[k]!, b = track[k + 1]!, w = f - k, o = track[Math.max(0, k - 1)]!, c = track[Math.min(n, k + 2)]!, curve = (p: number, q: number, r: number, s: number): number => q + 0.5 * w * (r - p + w * (2 * p - 5 * q + 4 * r - s + w * (3 * (q - r) + s - p))); return { x: curve(o.x, a.x, b.x, c.x), z: curve(o.z, a.z, b.z, c.z) } }
    for (const d of [15, 20, 26]) for (let k = 0; k < 8; k++) {
      const ox = Math.cos(k * 45 * rad) * d, oz = Math.sin(k * 45 * rad) * d
      add('pack', (_s, u) => { const p = on(u), c = inside(p.x + ox, p.z + oz); return { px: c.x, py: 5.6, pz: c.z, lx: p.x - ox * 0.5, ly: 2.8, lz: p.z - oz * 0.5, fov: d > 24 ? 32 : 37 } })
    }
  })
  const worth = (t: Take): number => 4 * t.ok + 0.12 * Math.min(8, t.men) + Math.min(0.75, t.tall) + 0.5 * Math.min(0.8, t.fill) - t.lens - 2.5 * t.pass
  const out = rough.sort((a, b) => worth(b.take) - worth(a.take)).slice(0, 60).map((p) => ({ ...p, take: judge(p.cam, seen, from, to) }))
  // (another kind of place than last time, if that has a picture which holds from end to end)
  const other = out.filter((p) => p.name !== not && p.take.ok > 0.99)
  const most = Math.max(...out.map((p) => p.take.ok))
  return choose(other.length ? other : out.filter((p) => p.take.ok > most - 0.001), worth, rng)
}

/** The men along their boards by the gate and then off them, seen from the ice at skate height (job 5's), on the side where nobody runs into the lens. */
export function gateShot(men: Men, gate: { x: number; z: number }, from: number, to: number, rng: () => number): Pick | null {
  const out = ([-1, 1] as const).map((by): Pick => { const m = lowByTheGate(gate, by), cam: Cam = (s, u) => m(s, u); return { name: 'gate', cam, take: judge(cam, men, from, to) } }).filter((p) => p.take.lens === 0 && p.take.men >= 5)
  return out.length ? choose(out, (t) => t.men * 0.1 - t.pass - t.cut, rng) : null
}

/** The nearest place inside the boards, its corners round like theirs. */
export function inside(x: number, z: number): { x: number; z: number } {
  const px = Math.max(-94, Math.min(94, x)), pz = Math.max(-38, Math.min(38, z)), cx = Math.abs(px) - 72, cz = Math.abs(pz) - 14.5, d = Math.hypot(cx, cz)
  return cx > 0 && cz > 0 && d > 23 ? { x: Math.sign(px) * (72 + (cx * 23) / d), z: Math.sign(pz) * (14.5 + (cz * 23) / d) } : { x: px, z: pz }
}

/** How far the ice goes on behind a man in a picture, 0..1 (1 = 80 ft or more). */
export function depthOf(cam: Cam, at: (s: number) => { x: number; z: number }, from: number, to: number): number {
  let n = 0
  for (const u of [0.1, 0.5, 0.9]) {
    const s = from + (to - from) * u, c = cam(s, u), w = at(s), dx = w.x - c.px, dz = w.z - c.pz, L = Math.hypot(dx, dz) || 1
    n += Math.min(1, Math.min(((dx > 0 ? 100 - w.x : 100 + w.x) * L) / Math.max(1e-3, Math.abs(dx)), ((dz > 0 ? 42.5 - w.z : 42.5 + w.z) * L) / Math.max(1e-3, Math.abs(dz))) / 80) / 3
  }
  return n
}

/** A picture about one man, from wherever he is clear, with as many of the others behind him as there can be. */
export function manShot(men: Men, at: (s: number) => { x: number; z: number }, id: string, from: number, to: number, rng: () => number, o: { /** Rather from this side of the way he faces. */ side?: 1 | -1; fov?: number; dist?: readonly number[]; high?: readonly number[]; stay?: boolean; /** Out with every place where somebody passes the lens, if there is another. */ clear?: boolean; /** Along the ice rather than at the nearest boards: the lit ice and the others are behind him. */ deep?: boolean; ly?: number; /** Which way he looks: his face is wanted, not his back. */ yaw?: (s: number) => number } = {}): Pick {
  const all = once(men), out: Pick[] = [], a0 = at(from), a1 = at(to), mid = { x: (a0.x + a1.x) / 2, z: (a0.z + a1.z) / 2 }
  for (const d of o.dist ?? [12, 16, 21, 27]) for (const y of o.high ?? [4.8, 6.6]) for (let k = 0; k < 16; k++) {
    const a = k * 22.5 * rad, fov = o.fov ?? (d < 14 ? 40 : d < 24 ? 36 : 30), ox = Math.cos(a) * d, oz = Math.sin(a) * d
    const with_: Cam = (s) => { const p = at(s), c = inside(p.x + ox, p.z + oz); return { px: c.x, py: y, pz: c.z, lx: p.x, ly: o.ly ?? 2.4, lz: p.z, fov } }
    const from1 = inside(mid.x + ox, mid.z + oz), pan: Cam = (s) => { const p = at(s); return { px: from1.x, py: y, pz: from1.z, lx: p.x, ly: o.ly ?? 2.4, lz: p.z, fov } }
    if (!o.stay) out.push({ name: 'with', cam: with_, take: judge(with_, all, from, to, id) })
    out.push({ name: 'pan', cam: pan, take: judge(pan, all, from, to, id) })
  }
  const face = (p: Pick): number => {
    if (!o.yaw) return 0
    let n = 0
    for (let i = 0; i <= 4; i++) {
      const s = from + ((to - from) * i) / 4, c = p.cam(s, i / 4), w = at(s), y = o.yaw(s), d = Math.hypot(c.px - w.x, c.pz - w.z) || 1
      n += ((c.px - w.x) * Math.sin(y) + (c.pz - w.z) * Math.cos(y)) / d / 5
    }
    return n
  }
  const off = (p: Pick): number => {
    if (!o.yaw || !o.side) return 0
    const c = p.cam((from + to) / 2, 0.5), w = at((from + to) / 2), y = o.yaw((from + to) / 2), d = Math.hypot(c.px - w.x, c.pz - w.z) || 1
    return Math.max(-0.5, Math.min(0.5, (o.side * ((c.px - w.x) * Math.cos(y) - (c.pz - w.z) * Math.sin(y))) / d))
  }
  // (a bonus up to three quarters on; past that no more, so they are not all full face)
  const seen = new Map(out.map((p) => [p.take, 1.6 * Math.min(0.6, face(p)) + 0.8 * off(p) + (o.deep ? 4 * depthOf(p.cam, at, from, to) : 0)]))
  // (first of all he is there and clear, the whole time; how good he looks comes after)
  const free = o.clear ? out.filter((p) => p.take.lens === 0 && p.take.cut === 0 && p.take.pass < 0.04 && p.take.ok > 0.85) : [], from_ = free.length ? free : out
  const best = Math.max(...from_.map((p) => p.take.ok)), there = from_.filter((p) => p.take.ok >= (o.deep ? Math.min(best, 0.9) : best) - 0.001)
  return choose(there, (t) => seen.get(t)! + 9 * t.ok - 1.4 * t.way - 2 * t.lens - 2.5 * t.pass + 3 * t.club + 0.06 * Math.min(7, t.men) + 0.8 * Math.min(0.6, t.him), rng)
}

/** Share of the time somebody nearer to the lens than `id` is in the picture (looked at ten times a second: a man crosses in half of one). */
export function crossed(cam: Cam, men: Men, id: string, from: number, to: number): number {
  const n = Math.max(3, Math.round((to - from) / 0.1)), lo: Ndc = { x: 0, y: 0, front: false }, hi: Ndc = { x: 0, y: 0, front: false }
  let bad = 0
  for (let i = 0; i <= n; i++) {
    const s = from + ((to - from) * i) / n, c = cam(s, i / n), all = men(s), me = all.find((m) => m.id === id)
    if (!me) continue
    const at = lensOf(c), far = Math.hypot(me.x - c.px, me.z - c.pz)
    if (all.some((m) => {
      if (m === me || Math.hypot(m.x - c.px, m.z - c.pz) > far || !at(m.x, 0, m.z, lo).front || !at(m.x, HEAD, m.z, hi).front) return false
      return Math.abs(lo.x) < 1 + ((hi.y - lo.y) * 0.3) / ASPECT && hi.y > -1.02 && lo.y < 1
    })) bad++
  }
  return bad / (n + 1)
}
/** The top of the widest card at 16:9 (broadcast.css .bc-h2h: 168 of 720), and how far round a goalie's middle his pads and blade reach. */
export const CARD_TOP = -0.533, PADS_FT = 2.5
/**
 * A goalie's picture in the warm-up: him near the lens, seen past his shoulder or from beside his net, and beyond him the man coming in
 * on him with the rest of the club behind (`shooter`, who lets it go at `t`). From out in front of him there is only glass behind a man alone.
 */
export function goalieShot(men: Men, end: number, id: string, from: number, to: number, rng: () => number, shooter?: { id: string; t: number }): Pick {
  const all = once(men), out: Pick[] = [], a: Ndc = { x: 0, y: 0, front: false }, b: Ndc = { x: 0, y: 0, front: false }, gx = end * 84.6, extra = new Map<Take, number>(), free = new Set<Take>()
  const at0 = (cam: Cam, t: number, m: OnIce): Ndc => lensOf(cam(t, (t - from) / (to - from)))(m.x, 3, m.z, a)
  const till = shooter ? Math.min(to, shooter.t + 0.2) : to
  for (const [u, h, w] of [[97, 8.4, 0], [97, 7.4, 5], [97, 7, 9], [96, 6.6, 13], [94, 6, 16], [90, 5.6, 16], [87, 5.4, 17], [83, 5.2, 16], [93, 5.8, 20], [88, 5.4, 22]] as const) for (const s of w ? [-1, 1] : [1]) for (const aim of [58, 62, 66, 70, 74, 77]) for (const fov of [32, 35, 38, 41, 44]) {
    // (a slow push of two feet toward what it looks at)
    const px = end * u, pz = end * s * w, L = Math.hypot(end * aim - px, pz) || 1, dx = (end * aim - px) / L, dz = -pz / L
    // (tilted so that the nearest of his pads is clear of the card under him, also at the end of the push)
    const far = Math.hypot(gx - px, pz) * Math.max(0.2, ((gx - px) * dx - pz * dz) / Math.hypot(gx - px, pz)), tilt = Math.atan2(h, far - PADS_FT - 2) - Math.atan((-CARD_TOP - 0.11) * Math.tan((fov * Math.PI) / 360)), ly = h - Math.tan(tilt) * L
    // (looks at a point as far off as he is: that is where the lens is sharp)
    const near = far / L
    const cam: Cam = (_s, v) => { const k = 2 * v * v * (3 - 2 * v); return { px: px + dx * k, py: h, pz: pz + dz * k, lx: px + (end * aim - px) * near, ly: h + (ly - h) * near, lz: pz - pz * near, fov } }
    const take = judge(cam, all, from, to, id)
    // the man coming in: how much of the time he is there, large enough to be read, and not behind the goalie
    let in_ = 0
    if (shooter) for (let i = 0; i <= 6; i++) {
      const t = from + ((till - from) * i) / 6, at = lensOf(cam(t, (t - from) / (to - from))), m = all(t).find((q) => q.id === shooter.id)
      if (!m || !at(m.x, 0, m.z, a).front || !at(m.x, HEAD, m.z, b).front) continue
      const tall = (b.y - a.y) / 2, x = a.x; at(gx, 3, 0, b)
      if (Math.abs(x) < 0.9 && a.y > -0.95 && tall > 0.14) in_ += (Math.abs(x - b.x) > 0.16 + tall * 0.3 ? 1 : 0.35) / 7
    }
    // (above all he is there when he lets it go)
    let there_ = !shooter
    if (shooter) { const m = all(shooter.t).find((q) => q.id === shooter.id); if (m) { at0(cam, shooter.t, m); there_ = a.front && Math.abs(a.x) < 0.94 && Math.abs(a.y) < 0.94 } }
    // (his glove is on the +z side as he looks out: from there the catch is not hidden by his back)
    // (and nobody at all between the lens and him)
    const over = crossed(cam, all, id, from, to)
    if (!over && there_ && take.ok > 0.85) free.add(take)
    extra.set(take, -14 * over + (there_ ? 4 : 0) + 3 * in_ + (s > 0 && w ? 0.9 : 0))
    out.push({ name: `goalie${u}`, cam, take })
  }
  const pool = free.size ? out.filter((p) => free.has(p.take)) : out, best = Math.max(...pool.map((p) => p.take.ok)), there = pool.filter((p) => p.take.ok >= best - 0.001)
  return choose(there, (t) => extra.get(t)! + 9 * t.ok - 2 * t.lens - 2.5 * t.pass - 0.5 * t.cut - 1.4 * t.way + 0.16 * Math.min(9, t.men) + 0.8 * Math.min(0.6, t.him), rng)
}

/** The light show from over a goalie's head: him dark at the bottom of the picture, his club going round on the lit ice in front of him, the far end behind. */
export function netShot(men: Men, end: number, from: number, to: number, rng: () => number): Pick {
  const out: Pick[] = [], all = once(men)
  for (const [u, h] of [[97, 9.6], [97, 12], [104, 18], [107, 20]] as const) for (const w of [-9, -5, 5, 9]) for (const aim of [56, 63, 70]) for (const fov of [40, 47]) {
    const px = end * u, L = Math.hypot(u - aim, w)
    // (three feet nearer and one lower while it lasts, always the same way round)
    const cam: Cam = (_s, v) => { const k = v * v * (3 - 2 * v); return { px: px - (end * (u - aim) * 3 * k) / L, py: h - 0.8 * k, pz: w - (w * 3 * k) / L, lx: end * aim, ly: 1.5, lz: 0, fov } }
    const take = judge(cam, all, from, to, undefined, 0.15), at = lensOf(cam(from, 0)), foot = at(end * 84.6, 0, 0, { x: 0, y: 0, front: false }), head = at(end * 84.6, HEAD, 0, { x: 0, y: 0, front: false })
    if (!foot.front || foot.y < -0.98 || head.y > 0.35) continue
    out.push({ name: `net${u}`, cam, take })
  }
  const clear = out.filter((p) => p.take.lens === 0 && p.take.pass < 0.01 && p.take.cut === 0)
  return choose(clear.length ? clear : out, (t) => -4 * t.lens - 2.5 * t.pass - 4 * t.cut + 0.16 * Math.min(9, t.men) + t.fill + t.tall, rng)
}
