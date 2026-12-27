/**
 * THE GOALIE'S FOOTWORK: the path he takes, cut into holds and pushes.
 *
 * On a hold both skates stand still in the world. Everything else is a step with a foot that does the work: a shuffle or a
 * T-push (the far skate stays planted while that leg straightens, then is brought in), a C-cut forward or back, a pivot,
 * or skating when he has somewhere to go. Pure: a path in, steps out, and where he and both skates are at any time.
 */
export interface Track {
  dt: number
  n: number
  x: Float32Array
  z: Float32Array
  yaw: Float32Array
  /** 0 = easy, 1 = set. */
  ready: Float32Array
  /** How deep he is in his crouch: 0 = up and easy, 1 = all the way down in it. Without it, as ready as he is. */
  deep?: Float32Array
  /** How near he is to standing straight, the puck at the other end: 0..1. */
  tall?: Float32Array
  /** When he has to end up just where the path says (s). */
  exact?: Array<{ from: number; to: number }>
}
export interface Spot { x: number; z: number; yaw: number; w: number }
export type StepKind = 'shuffle' | 'push' | 'cut' | 'pivot' | 'skate' | 'jump'
export interface Step { a: number; b: number; from: Spot; to: Spot; kind: StepKind; /** +1 = to his left. */ side: 1 | -1; /** Straight-line ground covered (ft). */ d: number; /** He comes round on his knees in it: a push of one skate about the other knee. */ knees?: true; /** Skating: his heading all along it, `SKATE.dt` apart (rad, not wrapped). */ head?: Float32Array }

export const FOOTWORK = {
  /** He lets the play get this far off him before he moves (ft), set and easy; and this far round (rad). */
  tol: [0.3, 0.9] as const, turn: [0.2, 0.55] as const,
  /** ...and when he has to be just there (ft, rad). */
  sharp: [0.08, 0.06] as const,
  /** He goes for where the play will be this much later (s). */
  look: 0.12,
  /** A step's length in time: base + per foot, and its limits (s). */
  base: 0.23, perFt: 0.1, min: 0.26, max: 0.85,
  /** Past this, one long push instead of a shuffle (ft). */
  long: 1.5,
  /** Half the width of his stance, easy and set (ft). */
  half: [0.7, 0.98] as const,
  toe: 0.3,
  /** On his knees: a turn past `from` is a push, no further round than `most` in one (rad), and takes `base` + its size over `rate` (s, rad/s). */
  knees: { from: 0.4, most: 1.15, base: 0.16, rate: 3 },
}

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)
export const smooth = (u: number): number => { const t = clamp(u, 0, 1); return t * t * (3 - 2 * t) }
/** Minimum jerk: how a hand or a body goes from rest to rest. */
export const mj = (u: number): number => { const t = clamp(u, 0, 1); return t * t * t * (10 - 15 * t + 6 * t * t) }
export const wrap = (a: number): number => { let x = a; while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x }
/** How far along a push he is: away quickly off the leg, then a glide that dies on his edge. */
const gone = (u: number): number => smooth(Math.pow(clamp(u, 0, 1), 0.82))

export function sample(a: Float32Array, tr: Track, t: number): number {
  const f = clamp(t / tr.dt, 0, tr.n - 1), i = Math.min(tr.n - 2, Math.floor(f))
  return i < 0 ? a[0]! : a[i]! + (a[i + 1]! - a[i]!) * (f - i)
}

/** Skating, he faces the way he goes: turning to it at most this fast (rad/s), getting that fast in so much time (s), and over this much ground in .3 s (ft). */
const SKATE = { dt: 1 / 60, rate: 7, start: 0.1, near: 0.11, going: 1.1, square: 0.6 } as const
/**
 * His heading from `a` to `b`: to the way he goes once he is moving, and square to the play again as he gets there, always by the short way
 * and no faster than a man turns. Read off the path itself he spun round in two pictures where it turned back, and changed over from one
 * way round to the other when he went home all but straight backwards.
 */
function heading(tr: Track, a: number, b: number, from: number, to: number): Float32Array {
  const n = Math.max(2, Math.ceil((b - a) / SKATE.dt) + 1), out = new Float32Array(n), h = (b - a) / (n - 1)
  let yaw = from, w = 0
  for (let i = 0; i < n; i++) {
    out[i] = yaw
    const t = a + i * h, at = Math.min(b, t + 0.15), vx = sample(tr.x, tr, at + 0.15) - sample(tr.x, tr, at - 0.15), vz = sample(tr.z, tr, at + 0.15) - sample(tr.z, tr, at - 0.15)
    const aim = t > b - SKATE.square ? to : Math.hypot(vx, vz) > SKATE.going ? Math.atan2(vx, vz) : sample(tr.yaw, tr, t)
    const want = clamp(wrap(aim - yaw) / SKATE.near, -SKATE.rate, SKATE.rate), most = (SKATE.rate / SKATE.start) * h
    w += clamp(want - w, -most, most); yaw += w * h
  }
  // (what is left at the end, over the last of it)
  const left = wrap(to - out[n - 1]!)
  for (let i = 0; i < n; i++) out[i] = out[i]! + left * smooth((a + i * h - (b - SKATE.square)) / SKATE.square)
  return out
}

/** When the path changes ends (a new period): it goes over in a picture or two, and nothing between the two nets is a place he is in. */
export function endsChange(tr: Track): Array<{ from: number; to: number }> {
  const out: Array<{ from: number; to: number }> = [], most = 100 * tr.dt
  for (let i = 1; i < tr.n; i++) {
    if (Math.hypot(tr.x[i]! - tr.x[i - 1]!, tr.z[i]! - tr.z[i - 1]!) < most) continue
    const last = out[out.length - 1]
    if (last && (i - 1) * tr.dt - last.to < 1e-6) last.to = i * tr.dt
    else out.push({ from: (i - 1) * tr.dt, to: i * tr.dt })
  }
  return out
}

/** `low` = when he is down on his knees. */
export function planSteps(tr: Track, low: ReadonlyArray<{ from: number; to: number }> = []): Step[] {
  const F = FOOTWORK, out: Step[] = [], end = (tr.n - 1) * tr.dt
  const spot = (t: number): Spot => { const r = sample(tr.deep ?? tr.ready, tr, t); return { x: sample(tr.x, tr, t), z: sample(tr.z, tr, t), yaw: sample(tr.yaw, tr, t), w: F.half[0] + (F.half[1] - F.half[0]) * r } }
  const changes = endsChange(tr)
  let cur = spot(0), t = 0, c = 0
  while (t < end) {
    // a new period, the other net: he is simply there. Every step before it is over by then (planned across it, he slid in from the middle)
    while (c < changes.length && t >= changes[c]!.from - 1e-6) {
      const at = changes[c++]!.to, to = spot(at)
      out.push({ a: at - 1e-3, b: at, from: cur, to, kind: 'jump', side: 1, d: 0 })
      cur = to; t = at
    }
    const until = Math.min(end, changes[c]?.from ?? end)
    if (until - t < F.min + F.look) { t += tr.dt; continue }
    const r = sample(tr.ready, tr, t), next = spot(t + F.look)
    const off = Math.hypot(next.x - cur.x, next.z - cur.z), turn = Math.abs(wrap(next.yaw - cur.yaw))
    const sharp = tr.exact?.some((e) => t >= e.from && t < e.to)
    const tol = sharp ? F.sharp[0] : F.tol[1] + (F.tol[0] - F.tol[1]) * r, tolTurn = sharp ? F.sharp[1] : F.turn[1] + (F.turn[0] - F.turn[1]) * r
    if (off < tol && turn < tolTurn) { t += tr.dt; continue }
    // somewhere to go: he skates there
    const far = spot(Math.min(until, t + 1))
    const away = Math.hypot(far.x - cur.x, far.z - cur.z)
    if (away > 7.5) {
      let b = Math.min(until, t + 1)
      while (b < until && Math.hypot(sample(tr.x, tr, b + 0.3) - sample(tr.x, tr, b), sample(tr.z, tr, b + 0.3) - sample(tr.z, tr, b)) > 0.9) b += 0.1
      b = Math.min(until, b)
      const to = spot(b)
      out.push({ a: t, b, from: cur, to, kind: 'skate', side: 1, d: Math.hypot(to.x - cur.x, to.z - cur.z), head: heading(tr, t, b, cur.yaw, to.yaw) })
      cur = to; t = b
      continue
    }
    let b = Math.min(until, t + 0.35), to = spot(b), d = 0, fore = false
    for (let i = 0; i < 4; i++) {
      d = Math.hypot(to.x - cur.x, to.z - cur.z)
      const lat = Math.abs((to.x - cur.x) * Math.cos(cur.yaw) - (to.z - cur.z) * Math.sin(cur.yaw))
      fore = d > 0.2 && lat < d * 0.55
      b = Math.min(until, t + clamp((F.base + F.perFt * d) * (fore ? 1.5 : 1) * (1.45 - 0.45 * r), F.min, F.max))
      to = spot(b)
    }
    // (down on his knees he comes round a push at a time, not like a turntable)
    let round = wrap(to.yaw - cur.yaw)
    // (only with time to finish it before he gets up: rising in the middle of one, the planted skate slid off to his stance)
    const takes = F.knees.base + Math.min(Math.abs(round), F.knees.most) / F.knees.rate
    const knees = Math.abs(round) > F.knees.from && low.some((e) => t >= e.from && t + takes <= e.to)
    if (knees) {
      round = clamp(round, -F.knees.most, F.knees.most)
      b = Math.max(b, t + F.knees.base + Math.abs(round) / F.knees.rate)
      // (no time left for it before the new period)
      if (b > until) { t += tr.dt; continue }
      to = { ...spot(b), yaw: cur.yaw + round }
      d = Math.hypot(to.x - cur.x, to.z - cur.z)
    }
    const lat = (to.x - cur.x) * Math.cos(cur.yaw) - (to.z - cur.z) * Math.sin(cur.yaw)
    const kind: StepKind = d < 0.22 ? 'pivot' : fore ? 'cut' : Math.abs(lat) > F.long ? 'push' : 'shuffle'
    const side: 1 | -1 = kind === 'cut' ? (out.length % 2 ? 1 : -1) : kind === 'pivot' ? (wrap(to.yaw - cur.yaw) >= 0 ? 1 : -1) : lat >= 0 ? 1 : -1
    out.push({ a: t, b, from: cur, to, kind, side, d, ...(knees ? { knees } : {}) })
    cur = to; t = b
  }
  return out
}

export interface Foot { x: number; z: number; /** Height of the blade off the ice. */ y: number; toe: number; heel: number }
export interface Stand { x: number; z: number; yaw: number; w: number; /** His skates in the world. */ L: Foot; R: Foot; /** 0..1 through the step he is in, or null on a hold. */ u: number | null; step: Step | null }

/** The step under way at `t`, or the last one before it. */
export function stepAt(steps: readonly Step[], t: number): number {
  let lo = 0, hi = steps.length - 1, k = -1
  while (lo <= hi) { const m = (lo + hi) >> 1; if (steps[m]!.a <= t) { k = m; lo = m + 1 } else hi = m - 1 }
  return k
}

const footOf = (s: Spot, side: 1 | -1, w = s.w): Foot => ({ x: s.x + Math.cos(s.yaw) * side * w, z: s.z - Math.sin(s.yaw) * side * w, y: 0, toe: s.yaw + side * FOOTWORK.toe, heel: 0 })
const go = (a: Foot, b: Foot, k: number, lift = 0, u = 0): Foot => ({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, y: lift * Math.sin(Math.PI * clamp(u, 0, 1)), toe: a.toe + wrap(b.toe - a.toe) * k, heel: 0 })

function bodyAt(steps: readonly Step[], tr: Track, t: number): Spot {
  const k = stepAt(steps, t)
  if (k < 0) return steps[0]?.from ?? { x: tr.x[0]!, z: tr.z[0]!, yaw: tr.yaw[0]!, w: FOOTWORK.half[0] }
  const s = steps[k]!
  if (t >= s.b) return s.to
  const u = (t - s.a) / (s.b - s.a)
  if (s.kind === 'skate') {
    // the path itself, taken up from where he stood over the first stride
    const w = 1 - smooth((t - s.a) / 0.45), px = sample(tr.x, tr, t), pz = sample(tr.z, tr, t)
    const h = s.head!, q = u * (h.length - 1), i = Math.min(h.length - 2, Math.floor(q))
    return { x: px + (s.from.x - tr.x[Math.floor(s.a / tr.dt)]!) * w, z: pz + (s.from.z - tr.z[Math.floor(s.a / tr.dt)]!) * w, yaw: h[i]! + (h[i + 1]! - h[i]!) * (q - i), w: s.from.w + (s.to.w - s.from.w) * u }
  }
  const g = gone(u)
  return { x: s.from.x + (s.to.x - s.from.x) * g, z: s.from.z + (s.to.z - s.from.z) * g, yaw: s.from.yaw + wrap(s.to.yaw - s.from.yaw) * smooth(u * 1.15), w: s.from.w + (s.to.w - s.from.w) * u }
}

/** Where he is: his middle eased over a tenth of a second (one push runs into the next), his skates exactly. */
export function standAt(steps: readonly Step[], tr: Track, t: number): Stand {
  let x = 0, z = 0, sy = 0, cy = 0, w = 0
  const here = bodyAt(steps, tr, t)
  for (const [o, k] of [[-0.07, 0.15], [-0.035, 0.22], [0, 0.26], [0.035, 0.22], [0.07, 0.15]] as const) {
    let b = bodyAt(steps, tr, Math.max(0, t + o))
    if (Math.abs(b.x - here.x) > 20) b = here
    x += b.x * k; z += b.z * k; sy += Math.sin(b.yaw) * k; cy += Math.cos(b.yaw) * k; w += b.w * k
  }
  const yaw = Math.atan2(sy, cy)
  const k = stepAt(steps, t), s = k >= 0 ? steps[k]! : null
  if (!s || t >= s.b) {
    const at = s?.to ?? bodyAt(steps, tr, t)
    return { x, z, yaw, w, L: footOf(at, 1), R: footOf(at, -1), u: null, step: null }
  }
  const u = (t - s.a) / (s.b - s.a)
  const feet = {} as Record<'L' | 'R', Foot>
  for (const side of [1, -1] as const) {
    const key = side > 0 ? 'L' : 'R', a = footOf(s.from, side), b = footOf(s.to, side)
    let f: Foot
    if (s.kind === 'skate') {
      // strides: each skate is down and pushing back and out for half the cycle, then comes through
      const here = { x, z, yaw, w: 0.5 }
      const ph = ((t - s.a) * 1.5 + (side > 0 ? 0 : 0.5)) % 1, down = ph < 0.58, q = down ? ph / 0.58 : (ph - 0.58) / 0.42
      const back = down ? 0.55 - 1.5 * smooth(q) : -0.95 + 1.5 * smooth(q), out = 0.45 + (down ? 0.75 * smooth(q) : 0.75 * (1 - smooth(q)))
      const c = Math.cos(yaw), n = Math.sin(yaw)
      f = { x: here.x + c * side * out + n * back, z: here.z - n * side * out + c * back, y: down ? 0 : 0.22 * Math.sin(Math.PI * q), toe: yaw + side * (0.25 + 0.5 * (down ? q : 1 - q)), heel: down ? 0.3 * smooth((q - 0.7) / 0.3) : 0.3 * (1 - q) }
      const w0 = 1 - smooth((t - s.a) / 0.3), w1 = smooth((t - s.b + 0.35) / 0.35)
      f = go(f, a, w0); f = go(f, b, w1)
    } else if (s.kind === 'pivot') {
      // one, then the other: the inside skate first
      const lead = side === s.side, q = lead ? u / 0.55 : (u - 0.42) / 0.55
      f = go(a, b, smooth(q), 0.05, q)
    } else if (s.kind === 'cut') {
      // both blades run with him; one carves out and round, that is what moves him
      const g = gone(u), works = side === s.side, arc = works ? 0.34 * Math.sin(Math.PI * clamp(u * 1.25, 0, 1)) : 0
      f = go(a, b, works ? smooth(u * 1.02 - 0.02) : g)
      f.x += Math.cos(yaw) * side * arc; f.z -= Math.sin(yaw) * side * arc
      const back = (s.to.x - s.from.x) * Math.sin(yaw) + (s.to.z - s.from.z) * Math.cos(yaw) < 0
      f.toe += side * arc * (back ? -1.6 : 1.4)
    } else if (side === s.side) {
      // the leading skate: a hair ahead of him all the way; on a long push it points where he goes, then turns to stop him
      const g = gone(Math.min(1, u * 1.12 + 0.03))
      f = go(a, b, g, s.kind === 'push' ? 0.05 : 0, u * 1.4)
      if (s.kind === 'push') f.toe += side * 0.95 * smooth(u / 0.22) * (1 - smooth((u - 0.6) / 0.32))
    } else {
      // the pushing skate: planted while the leg straightens, then brought back under him
      const most = clamp((2.05 - s.from.w) / Math.max(s.d, 0.1), 0.2, 0.75)
      let r = 0.2
      while (r < 0.6 && gone(r) < most) r += 0.02
      const q = (u - r) / (0.98 - r)
      f = go(a, b, mj(q), s.kind === 'push' ? 0.12 : 0.05, q)
      const push = smooth(u / r) * (1 - smooth((q - 0.05) / 0.4))
      f.toe += side * (s.kind === 'push' ? 0.35 : 0.1) * push
      f.heel = (s.kind === 'push' ? 0.35 : 0.12) * smooth((u / r - 0.55) / 0.45) * (1 - smooth(q / 0.5))
    }
    feet[key] = f
  }
  return { x, z, yaw, w, L: feet.L, R: feet.R, u, step: s }
}
