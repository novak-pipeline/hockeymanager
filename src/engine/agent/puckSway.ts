/**
 * THE CARRIED PUCK SIDE TO SIDE (asked for by the puck-actions job, docs/handoff/actions.md: "a carried puck that goes side to side").
 * The viewer may draw the puck at most 1 ft off the sim's (VT17), too little to see from the wide camera, so the frame's own puck has
 * to move. This runs over the FINISHED stream: the game is already played, no random number is drawn and only `frame.puck` changes, so
 * no steal, shot, pass or score can be any different. Being after the fact it also knows when he lets it go, and has the puck back on
 * the sim's spot before the wind-up starts.
 */
import type { FrameEvent, GameEvent, Player, PlayerId } from '@domain'
import { playAbsT } from '@domain/streamTime'
import { CARRY_AHEAD_FT, CARRY_FORE_FT } from './physics'
import { BLUE_X, GOAL_X, HALF_X, HALF_Y, boardsClamp } from './rink'

export const PUCK_SWAY = {
  on: true,
  /** The middle of the swing, ft to his forehand side (the sim's 0.9 would put the wide end past his stick). */
  mid: 0.6,
  /** The puck stays this near (ft) a forehand or backhand blade spot: the stream's own judge (analyze.ts, puckOffBlade) allows 1.5. */
  bladeFt: 1.4,
  /** Ft either side of that: in open ice, and flat out (`slowV` to `fastV` ft/s between the two). */
  wide: 1.6, fast: 0.7, slowV: 16, fastV: 19,
  /** Seconds there and back, by the man (quick to slow hands), in open ice and flat out. */
  slowS: [0.95, 1.2], fastS: [1.2, 1.5],
  /**
   * A man near: he picks ONE side, away from where that man is over the next `readS`, holds the puck `shieldFt` to it with no swing, and
   * stays with it. It starts inside `nearFt` and ends past `openFt`, `holdS` at the least; he changes sides only when the man has stood
   * `overFt` over on the puck's side for `changeS`. (Until 2026-12-25 side and swing followed the distance every frame, 6 to 8 ft: with a
   * man about there the puck went to and fro and his body with it. Max: "rocking back and forth in a pattern".)
   */
  shieldFt: 0.9, nearFt: 11, openFt: 14, shieldS: 0.35, readS: 1.2, holdS: 1, overFt: 2, changeS: 0.5,
  /** Held, he carries it over a line without letting go: moved at most this much along the ice there (ft), so it still crosses when it did. */
  heldLineFt: 0.25,
  /** Nothing in the first `gainS` of control; in and out over `easeS`. */
  gainS: 0.3, easeS: 0.2,
  /** Never faster across than this (ft/s; `homeV` on the way back to the sim's spot), nor nearer the boards (ft), nor over a line the sim's puck has not crossed (ft kept). */
  maxV: 11, homeV: 8, boardsFt: 0.6, lineFt: 0.1
}

/** The lines a rule reads, both edges and the middle of each (in or out of the zone is a puck wholly over: 0.625 ft from the middle). */
export const LINES = [-GOAL_X, -BLUE_X, 0, BLUE_X, GOAL_X].flatMap((l) => [l - 0.625, l, l + 0.625])
/** Acts that leave the puck where the sim has it. */
const BUSY = new Set(['windup', 'release', 'pass', 'receive', 'deke', 'lifted', 'hit', 'stagger', 'down', 'pin', 'pinned', 'tieUp', 'set'])
/** ... of these, the ones a man holding it to one side holds it through: he is leaned on, not using his hands. */
const LEANED = new Set(['hit', 'stagger', 'pin', 'pinned', 'tieUp'])
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))
const ease = (u: number): number => { const t = clamp(u, 0, 1); return t * t * (3 - 2 * t) }
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

/** 0..1 from who he is: his rhythm, and where in it he starts. */
function handsOf(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x27d4eb2d) >>> 0
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}

/** The share of (dx, dy) the puck at (x, y) can move without crossing a line it has not crossed or getting to the boards. */
function room(x: number, y: number, dx: number, dy: number): number {
  let k = 1
  for (const l of LINES) {
    const gap = l - x
    if (dx * gap > 0) k = Math.min(k, Math.max(0, Math.abs(gap) - PUCK_SWAY.lineFt) / Math.abs(dx))
  }
  for (; k > 0.05 && boardsClamp(x + dx * k, y + dy * k, PUCK_SWAY.boardsFt).hit; k -= 0.1);
  return k > 0.05 ? k : 0
}

export function swayCarriedPuck(stream: GameEvent[], resolve: (id: PlayerId) => Player): void {
  if (!PUCK_SWAY.on) return
  let spell: FrameEvent[] = []
  /** When something else happened to him or the puck in this spell, from the start of its wind-up. */
  let stops: [number, number][] = []
  let gained = 0
  const flush = (): void => {
    if (spell.length > 2) sway(spell, stops, gained, resolve)
    spell = []
    stops = []
  }
  for (const e of stream) {
    const at = playAbsT(e)
    if (e.type !== 'frame') {
      if (spell.length === 0) continue
      // (a battle or a change of lines is no business of his hands; a check he takes with the puck held (one that knocks it loose ends the carry), and a poke that misses, leave it where he holds it)
      if (e.type === 'lineChange' || e.type === 'battle' || e.type === 'hit' || (e.type === 'pokeCheck' && !e.success)) continue
      const lead = e.type === 'pass' ? (e.releaseS ?? 0) : 'windupS' in e ? (e.windupS ?? 0) : 0
      stops.push([at - lead, at])
      // (dead or changed hands: whatever comes next is another carry)
      if (e.type === 'whistle' || e.type === 'faceoff' || e.type === 'periodEnd' || e.type === 'goal') flush()
      continue
    }
    if (spell.length && (e.puckCarrier !== spell[0]!.puckCarrier || e.period !== spell[0]!.period)) flush()
    if (e.puckCarrier === null) continue
    if (spell.length === 0) gained = at
    spell.push(e)
  }
  flush()
}

function sway(fs: FrameEvent[], stops: readonly [number, number][], gained: number, resolve: (id: PlayerId) => Player): void {
  const id = fs[0]!.puckCarrier as PlayerId
  const mine = fs[0]!.home.some((s) => s.player === id) ? 'home' : 'away'
  const hand = resolve(id).handedness === 'R' ? -1 : 1
  const own = handsOf(id as string)
  const times = fs.map((f) => playAbsT(f))
  const me = fs.map((f) => f[mine].find((s) => s.player === id))
  // where the puck has to be on the sim's spot: the end of the carry, every event, and every act that takes his hands
  const quiet: [number, number][] = [[times[times.length - 1]!, Infinity], ...stops]
  /** ... and the ones that do not matter to a man who holds it still */
  const leaned: [number, number][] = []
  const crossing: [number, number][] = []
  me.forEach((m, i) => { if (!m || (m.act !== undefined && BUSY.has(m.act))) (LEANED.has(m?.act ?? '') ? leaned : quiet).push([times[i]! - (m?.actT ?? 0), times[i]!]) })
  // ... and the two frames either side of a line he carries it over: when it crossed is read off both
  const band = fs.map((f) => LINES.filter((l) => f.puck.x * HALF_X > l).length)
  band.forEach((b, i) => { if ((i > 0 && band[i - 1] !== b) || (i + 1 < band.length && band[i + 1] !== b)) crossing.push([times[i]!, times[i]!]) })
  /** How far off the sim's spot it can be and still be home in time. */
  const reach = (t: number, of: readonly [number, number][]): number => of.reduce((m, [a, b]) => Math.min(m, PUCK_SWAY.homeV * Math.max(0, a - t, t - b)), Infinity)
  let phase = own * Math.PI * 2
  let held = 0
  let off = 0
  /** The nearest man at frame `i`: how far, and how far to his forehand side. */
  const manAt = (i: number): { d: number; s: number } => {
    const f = fs[i]!, m = me[i]
    let d = Infinity, s = 0
    if (!m || m.facing === undefined) return { d, s }
    const sx = Math.sin(m.facing) * hand, sy = -Math.cos(m.facing) * hand
    for (const o of f[mine === 'home' ? 'away' : 'home']) {
      const ox = (o.pos.x - m.pos.x) * HALF_X, oy = (o.pos.y - m.pos.y) * HALF_Y, q = Math.hypot(ox, oy)
      if (q < d) { d = q; s = ox * sx + oy * sy }
    }
    return { d, s }
  }
  /** The side away from him over the next moment (+1 forehand; he keeps to his forehand when it is all the same). */
  const pick = (i: number): number => {
    let sum = 0
    for (let j = i; j < fs.length && times[j]! - times[i]! <= PUCK_SWAY.readS; j++) { const q = manAt(j); if (q.d < PUCK_SWAY.openFt) sum += q.s / Math.max(q.d, 1) }
    return sum > 0.3 ? -1 : 1
  }
  let hold: { side: number; at: number; over: number } | null = null
  let shield = 0
  for (let i = 0; i < fs.length; i++) {
    const f = fs[i]!
    const m = me[i]
    const t = times[i]!
    const dt = i > 0 ? t - times[i - 1]! : 0
    if (!m || m.facing === undefined) { off = 0; continue }
    const x = m.pos.x * HALF_X
    const y = m.pos.y * HALF_Y
    const hx = Math.cos(m.facing)
    const hy = Math.sin(m.facing)
    // (his forehand side, as bladePoint has it)
    const sx = hy * hand
    const sy = -hx * hand
    const px = f.puck.x * HALF_X
    const py = f.puck.y * HALF_Y
    const was = i > 0 ? me[i - 1] : me[i + 1]
    const v = was ? Math.hypot(x - was.pos.x * HALF_X, y - was.pos.y * HALF_Y) / Math.max(0.02, Math.abs(t - (times[i > 0 ? i - 1 : i + 1] ?? t))) : 0
    const quick = ease((v - PUCK_SWAY.slowV) / (PUCK_SWAY.fastV - PUCK_SWAY.slowV))
    const secs = lerp(lerp(PUCK_SWAY.slowS[0]!, PUCK_SWAY.slowS[1]!, own), lerp(PUCK_SWAY.fastS[0]!, PUCK_SWAY.fastS[1]!, own), quick)
    phase += (dt / secs) * Math.PI * 2
    const man = manAt(i)
    if (!hold && man.d < PUCK_SWAY.nearFt) hold = { side: pick(i), at: t, over: 0 }
    else if (hold && man.d > PUCK_SWAY.openFt && t - hold.at > PUCK_SWAY.holdS) hold = null
    if (hold) {
      hold.over = man.d < PUCK_SWAY.nearFt && man.s * hold.side > PUCK_SWAY.overFt ? hold.over + dt : 0
      if (hold.over >= PUCK_SWAY.changeS && t - hold.at > PUCK_SWAY.holdS && pick(i) !== hold.side) hold = { side: -hold.side, at: t, over: 0 }
    }
    shield = i === 0 ? (hold ? 1 : 0) : clamp(hold ? 1 : 0, shield - dt / PUCK_SWAY.shieldS, shield + dt / PUCK_SWAY.shieldS)
    if (shield > 0) f.puckHeld = Math.round(shield * 100) / 100
    held += clamp(shield * (hold?.side ?? Math.sign(held)) * PUCK_SWAY.shieldFt - held, (-2 * PUCK_SWAY.shieldFt * dt) / PUCK_SWAY.shieldS, (2 * PUCK_SWAY.shieldFt * dt) / PUCK_SWAY.shieldS)
    const lat = (px - x) * sx + (py - y) * sy
    const ahead = (px - x) * hx + (py - y) * hy
    let k = ease((t - gained - PUCK_SWAY.gainS) / PUCK_SWAY.easeS)
    for (const [a, b] of shield >= 1 ? quiet : [...quiet, ...leaned, ...crossing]) k *= t < a ? ease((a - t) / PUCK_SWAY.easeS) : t <= b ? 0 : ease((t - b) / PUCK_SWAY.easeS)
    // (only a puck he has settled in front of him; and not in the goalmouth, where a foot is a goal)
    if (Math.abs(ahead - CARRY_AHEAD_FT) > 1.2 || Math.abs(lat - CARRY_FORE_FT) > 1.4 || (Math.abs(px) > GOAL_X - 5 && Math.abs(py) < 6)) k = 0
    const want = k * (lerp(PUCK_SWAY.mid, CARRY_FORE_FT, shield) + held + lerp(PUCK_SWAY.wide, PUCK_SWAY.fast, quick) * (1 - shield) * Math.sin(phase) - lat)
    // (across him, sway and the sim's own handling together, no faster than hands go; back to nothing it always gets)
    let next = k === 0 ? 0 : clamp(want, off - PUCK_SWAY.maxV * dt, off + PUCK_SWAY.maxV * dt)
    const alongLine = PUCK_SWAY.heldLineFt / Math.max(0.05, Math.abs(sx))
    const lim = Math.min(reach(t, quiet), shield >= 1 ? Infinity : reach(t, leaned), Math.max(reach(t, crossing), shield >= 1 ? alongLine : 0))
    next = clamp(next, -lim, lim)
    const far = Math.max(Math.abs(lat), CARRY_FORE_FT + Math.sqrt(Math.max(0, PUCK_SWAY.bladeFt ** 2 - (ahead - CARRY_AHEAD_FT) ** 2)))
    next = clamp(next, -far - lat, far - lat)
    next *= room(px, py, sx * next, sy * next)
    off = next
    if (Math.abs(next) < 0.02) continue
    f.puck = { x: clamp((px + sx * next) / HALF_X, -1, 1), y: clamp((py + sy * next) / HALF_Y, -1, 1) }
    f.puckSway = Math.round(next * 100) / 100
  }
}

/**
 * A BACKHAND LEAVES HIS BACKHAND (docs/handoff/actions.md, "Backhands wait for the puck"). The engine calls a shot a backhand by which way he
 * faces and keeps the puck on his forehand, so the stick had to be dragged through him. Same terms as above: the finished stream, no draw,
 * nothing but the picture. The frames before the release carry the puck across, the event says where to draw the release
 * (`drawnFrom`; `from` stays), and the first frames of the flight ease back onto the sim's line.
 */
export const BACKHAND_CARRY = {
  on: true,
  /** Where it sits: ft to his backhand side, ft ahead of him. */
  sideFt: 0.7, aheadFt: 3.6,
  /** There by this long before the release (s; 0.4 was asked for, and frames are 0.25 apart), taking `crossS` to get across. Most backhands
   *  go 0.25 s after he gets the puck: those cross from the catch to the release. */
  byS: 0.5, crossS: 0.3,
  /** Less time than this on the puck: left alone. */
  minS: 0.2,
  /** Back on the sim's line this long after the release. */
  joinS: 0.25,
  /** Never brought nearer a goalie than this (ft). */
  goalieFt: 3
}

/** Acts that hold the puck where the sim has it: the crossing starts from the last of them. */
const HELD = new Set(['pass', 'receive', 'deke', 'lifted', 'hit', 'stagger', 'down', 'pin', 'pinned', 'tieUp', 'set'])

export function carryToBackhand(stream: GameEvent[], resolve: (id: PlayerId) => Player): void {
  if (!BACKHAND_CARRY.on) return
  const B = BACKHAND_CARRY
  for (let i = 0; i < stream.length; i++) {
    const shot = stream[i]!
    if ((shot.type !== 'shot' && shot.type !== 'missedShot') || shot.shotType !== 'backhand') continue
    const T = playAbsT(shot)
    const id = shot.shooter
    const hand = resolve(id).handedness === 'R' ? -1 : 1
    const him = (f: FrameEvent): FrameEvent['home'][number] | undefined => f.home.find((s) => s.player === id) ?? f.away.find((s) => s.player === id)
    // his carry up to the release, latest first, back to where something else had the puck still
    const carry: FrameEvent[] = []
    for (let j = i - 1; j >= 0; j--) {
      const e = stream[j]!
      if (e.type !== 'frame') {
        if (e.period !== shot.period || e.type === 'whistle' || e.type === 'faceoff') break
        continue
      }
      const m = him(e)
      if (e.puckCarrier !== id || !m || m.facing === undefined) break
      const prev = carry[carry.length - 1]
      if (prev && LINES.some((l) => (prev.puck.x * HALF_X > l) !== (e.puck.x * HALF_X > l))) break
      carry.push(e)
      // (caught it, or came out of a deke or a battle, here: the crossing starts from this frame)
      if (m.act !== undefined && HELD.has(m.act)) break
      if (T - playAbsT(e) > B.byS + B.crossS) break
    }
    if (carry.length < 2) continue
    const start = playAbsT(carry[carry.length - 1]!)
    if (T - start < B.minS) continue
    const cross = Math.min(B.crossS, T - start)
    const from = Math.max(start, T - B.byS - cross)
    // the flight: frames after the release until anything else happens to the puck
    const fly: FrameEvent[] = []
    let after: FrameEvent | null = null
    let horn = false
    for (let j = i + 1; j < stream.length; j++) {
      const e = stream[j]!
      if (e.type === 'whistle' && playAbsT(e) <= T + 0.01) { horn = true; break }
      if (e.type !== 'frame') { if (after !== null || playAbsT(e) > T + 0.01) break; continue }
      after ??= e
      if (e.puckCarrier !== null || playAbsT(e) > T + B.joinS) break
      fly.push(e)
    }
    // (blown dead as he shot: no flight to join)
    if (horn) continue
    const last = carry[0]!
    const m0 = him(last)!
    const m1 = after ? him(after) : undefined
    const t0 = playAbsT(last)
    const u = after && m1 && m1.facing !== undefined && playAbsT(after) > t0 ? clamp((T - t0) / (playAbsT(after) - t0), 0, 1) : 0
    const turn = u > 0 ? Math.atan2(Math.sin(m1!.facing! - m0.facing!), Math.cos(m1!.facing! - m0.facing!)) : 0
    const at = { x: lerp(m0.pos.x, m1?.pos.x ?? 0, u), y: lerp(m0.pos.y, m1?.pos.y ?? 0, u) }
    /** From a puck (ft) to his backhand, kept clear of the lines, the boards and the goalies. */
    const over = (f: FrameEvent, body: { x: number; y: number }, facing: number, px: number, py: number, w: number): [number, number] => {
      const hx = Math.cos(facing)
      const hy = Math.sin(facing)
      const dx = (body.x * HALF_X + hx * B.aheadFt - hy * hand * B.sideFt - px) * w
      const dy = (body.y * HALF_Y + hy * B.aheadFt + hx * hand * B.sideFt - py) * w
      let k = room(px, py, dx, dy)
      for (const g of [f.homeGoalie, f.awayGoalie]) {
        const gap = (q: number): number => Math.hypot(px + dx * q - g.pos.x * HALF_X, py + dy * q - g.pos.y * HALF_Y)
        while (k > 0 && gap(k) < B.goalieFt && gap(k) < gap(0)) k = Math.max(0, k - 0.1)
      }
      return [dx * k, dy * k]
    }
    const [rx, ry] = over(last, at, m0.facing! + turn * u, shot.from.x * HALF_X, shot.from.y * HALF_Y, 1)
    if (Math.hypot(rx, ry) < 0.3) continue
    for (const f of carry) {
      const w = ease((playAbsT(f) - from) / cross)
      if (w <= 0) continue
      const m = him(f)!
      const [dx, dy] = over(f, m.pos, m.facing!, f.puck.x * HALF_X, f.puck.y * HALF_Y, w)
      move(f, dx, dy)
      const s = (f.puckSway ?? 0) + (dx * Math.sin(m.facing!) - dy * Math.cos(m.facing!)) * hand
      f.puckSway = Math.round(s * 100) / 100
    }
    shot.drawnFrom = { x: shot.from.x + rx / HALF_X, y: shot.from.y + ry / HALF_Y }
    for (const f of fly) {
      const w = 1 - ease((playAbsT(f) - T) / B.joinS)
      const px = f.puck.x * HALF_X
      const py = f.puck.y * HALF_Y
      const k = room(px, py, rx * w, ry * w) * w
      move(f, rx * k, ry * k)
    }
  }
}

function move(f: FrameEvent, dx: number, dy: number): void {
  f.puck = { x: clamp(f.puck.x + dx / HALF_X, -1, 1), y: clamp(f.puck.y + dy / HALF_Y, -1, 1) }
}
