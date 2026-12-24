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
  /** A man within `nearFt` (from `openFt` on): held `shieldFt` to the side away from him, no swing. */
  shieldFt: 1.2, nearFt: 6, openFt: 8, shieldS: 0.35,
  /** Nothing in the first `gainS` of control; in and out over `easeS`. */
  gainS: 0.3, easeS: 0.2,
  /** Never faster across than this (ft/s; `homeV` on the way back to the sim's spot), nor nearer the boards (ft), nor over a line the sim's puck has not crossed (ft kept). */
  maxV: 11, homeV: 8, boardsFt: 0.6, lineFt: 0.1
}

/** The lines a rule reads, both edges and the middle of each (in or out of the zone is a puck wholly over: 0.625 ft from the middle). */
export const LINES = [-GOAL_X, -BLUE_X, 0, BLUE_X, GOAL_X].flatMap((l) => [l - 0.625, l, l + 0.625])
/** Acts that leave the puck where the sim has it. */
const BUSY = new Set(['windup', 'release', 'pass', 'receive', 'deke', 'lifted', 'hit', 'stagger', 'down', 'pin', 'pinned', 'tieUp', 'set'])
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
  me.forEach((m, i) => { if (!m || (m.act !== undefined && BUSY.has(m.act))) quiet.push([times[i]! - (m?.actT ?? 0), times[i]!]) })
  // ... and the two frames either side of a line he carries it over: when it crossed is read off both
  const band = fs.map((f) => LINES.filter((l) => f.puck.x * HALF_X > l).length)
  band.forEach((b, i) => { if ((i > 0 && band[i - 1] !== b) || (i + 1 < band.length && band[i + 1] !== b)) quiet.push([times[i]!, times[i]!]) })
  /** How far off the sim's spot it can be and still be home in time. */
  const reach = (t: number): number => quiet.reduce((m, [a, b]) => Math.min(m, PUCK_SWAY.homeV * Math.max(0, a - t, t - b)), Infinity)
  let phase = own * Math.PI * 2
  let held = 0
  let off = 0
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
    let foe = Infinity
    let away = 1
    for (const o of f[mine === 'home' ? 'away' : 'home']) {
      const ox = o.pos.x * HALF_X - x
      const oy = o.pos.y * HALF_Y - y
      const d = Math.hypot(ox, oy)
      if (d < foe) { foe = d; away = ox * sx + oy * sy > 0 ? -1 : 1 }
    }
    const shield = 1 - ease((foe - PUCK_SWAY.nearFt) / (PUCK_SWAY.openFt - PUCK_SWAY.nearFt))
    held += clamp(shield * away * PUCK_SWAY.shieldFt - held, (-2 * PUCK_SWAY.shieldFt * dt) / PUCK_SWAY.shieldS, (2 * PUCK_SWAY.shieldFt * dt) / PUCK_SWAY.shieldS)
    const lat = (px - x) * sx + (py - y) * sy
    const ahead = (px - x) * hx + (py - y) * hy
    let k = ease((t - gained - PUCK_SWAY.gainS) / PUCK_SWAY.easeS)
    for (const [a, b] of quiet) k *= t < a ? ease((a - t) / PUCK_SWAY.easeS) : t <= b ? 0 : ease((t - b) / PUCK_SWAY.easeS)
    // (only a puck he has settled in front of him; and not in the goalmouth, where a foot is a goal)
    if (Math.abs(ahead - CARRY_AHEAD_FT) > 1.2 || Math.abs(lat - CARRY_FORE_FT) > 1.4 || (Math.abs(px) > GOAL_X - 5 && Math.abs(py) < 6)) k = 0
    const want = k * (lerp(PUCK_SWAY.mid, CARRY_FORE_FT, shield) + held + lerp(PUCK_SWAY.wide, PUCK_SWAY.fast, quick) * (1 - shield) * Math.sin(phase) - lat)
    // (across him, sway and the sim's own handling together, no faster than hands go; back to nothing it always gets)
    let next = k === 0 ? 0 : clamp(want, off - PUCK_SWAY.maxV * dt, off + PUCK_SWAY.maxV * dt)
    const lim = reach(t)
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
