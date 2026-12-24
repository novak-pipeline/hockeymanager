/**
 * W3 S7 — THE BROADCAST CAMERA, built from behaviours (W3-DESIGN item 7,
 * docs/fm-study/SPEC.md §7).
 *
 *  - FOCUS: the sim's published focus (FrameEvent.focus: the carrier's next
 *    stride, the pass target, the free puck's predicted spot, pulled toward the
 *    play's centre of gravity), or the puck led by its own travel when the
 *    stream has none (the classic engines). At a stoppage, the next faceoff.
 *  - RIG: the high sideline gantry. The body trucks along the boards with the
 *    play (60%) and pans for the rest; it frames one zone of ice across the
 *    screen (wider through the neutral zone). The BOOM raises the camera's
 *    angle when the play is on the near boards, and the frame then reaches past
 *    the boards (a pin and the glass flexing are in shot; the renderer softens
 *    the near dasher there, see `nearCut`).
 *  - FRAMING RULES: the puck inside the safe area, the carrier near the middle
 *    third. They clamp where the focus may put the frame; the focus picks the
 *    spot inside them. AUTO-ZOOM widens the lens when the play outruns the pan.
 *  - LIMITS: every axis (pan, tilt, lens, boom) is a limited follower
 *    (limits.ts): max speed, max acceleration, eased acceleration. No jerks,
 *    no cuts in live play. The only cut is the director's, at a stoppage.
 *
 * Pure (no THREE): the renderer and the offline VT9 harness drive the same code.
 */
import { axisAt, axisStep, type Axis, type AxisLimits } from './limits'
import { projectNdc, type CamPose } from './project'
import { nearBoardsPoint } from './nearBoards'

export const BROADCAST_RIG = {
  /** Pitch at rest and the extra the boom adds on the near boards (deg). */
  pitchDeg: 28,
  boomDeg: 11,
  /** Lens to look point distance (ft). */
  dist: 108,
  /** Ice across the frame (ft): in a zone, through the neutral zone. */
  widthZoneFt: 80,
  widthNeutralFt: 92,
  /** The widest auto-zoom goes (ft). */
  widthMaxFt: 124,
  minVfovDeg: 20,
  /** The Action Cam: the same camera and rules on a longer lens (share of the width, and how tight the lens may go). */
  actionZoom: 0.66,
  actionMinVfovDeg: 12,
  /** |look x| limit: the frame's far edge stops just past the end boards. */
  lookClampX: 76,
  /** How much the camera body trucks with the play (the rest is pan). */
  truck: 0.6,
  /** |look z| limit. */
  lookClampZ: 38,
  /**
   * The frame's bottom edge never lands nearer the camera than this (ft; the
   * near boards are at −42.5): just inside them at rest (more ice, less near
   * crowd), past them and the glass on the boom (board play in full).
   */
  nearEdgeZ: -38,
  nearEdgeBoomZ: -48,
} as const

/**
 * THE FIXED STAND (docs/3D-EA-STUDY.md, stage 1): the wide camera is bolted down at centre ice, 40 ft up, as far from
 * the ice as the old one was. It only turns, tilts and zooms; nothing slides past, so the rink holds still and the men
 * move. `on: false` is the old gantry that trucked along the boards (harness: &stand=truck), kept for the comparison.
 */
export const FIXED_STAND = {
  on: true,
  x: 0,
  y: 40,
  z: -97,
  /** Ice across the frame at the look point (ft): in a zone, through the neutral zone, and the widest it opens to hold the play. */
  widthZoneFt: 62,
  widthNeutralFt: 76,
  widthMaxFt: 100,
  minVfovDeg: 17,
  actionMinVfovDeg: 11,
  /** |look x| limit. */
  lookClampX: 76,
  /** However wide the lens is, the middle of the frame's bottom edge lands no nearer the camera than this (ft). */
  nearEdgeZ: -48,
  /**
   * FIT THE ICE: the middle of the frame's top edge passes the far boards no higher than this (ft; the glass ends near
   * 12), so the building is a thin band along the top. A lens wider than the ice is deep spills over the near boards
   * first; only what is left after `nearEdgeZ` goes to the stands. 0 = off (the frame of before).
   */
  farTopFt: 15,
  /** With that rule the puck may ride this high in the picture (far-boards play sits near the top, as on TV). */
  puckTop: 0.74,
  /** ...as low as this on the near boards... */
  puckLow: 0.7,
  /** ...and as far out as this in a corner, where the pan stops once the picture's outer edge is this far past the end boards (ft). */
  puckOut: 0.86,
  endPastFt: 4,
  /** (on the far side of the ice, where the stands behind the end are out of the picture, it may go this much further) */
  endFarFt: 8,
  /** How far the aim moves from the puck's story toward the middle of everybody (0..1). */
  toMen: 0.35,
  /** The lens opens until this many men are in the picture... */
  men: 7,
  /** ...but never past this for that alone (ft). */
  menMaxFt: 78,
  /** With fewer than this many it opens further, but no further than this (ft): a puck dumped into an empty end is no reason to show the building. */
  menLeast: 5,
  leastMaxFt: 80,
  /**
   * THE NEAR CORNER: from centre ice a puck down there has the end stands behind it. As the look point settles there the
   * stand slides this far along its rail toward it and rises this much (ft), and the lens closes to this share.
   */
  slideFt: 70,
  riseFt: 18,
  cornerLens: 0.85,
  cornerFromX: 30,
  cornerFromZ: 10,
  pressLens: 0.16,
  /** A push-in (the Director's) never closes past this many men, nor past the net if the picture had it. */
  pushMen: 6,
} as const

/** The rig's numbers for the camera that is on. */
function rig(): { widthZoneFt: number; widthNeutralFt: number; widthMaxFt: number; minVfovDeg: number; actionMinVfovDeg: number; lookClampX: number } {
  return FIXED_STAND.on ? FIXED_STAND : BROADCAST_RIG
}

/** The framing rules (NDC half-sizes: 1 = the screen edge). */
export const BROADCAST_FRAMING = {
  /** The puck is held inside this box (the safe area the pan works to). */
  puckX: 0.66,
  puckY: 0.55,
  /** The carrier is held inside this band (the middle third is ±1/3). */
  carrierX: 0.15,
  /** Where the puck will be (the stream's next moments) is held inside this box when it can be. */
  aheadX: 0.8,
  aheadY: 0.75,
  /** Around a shot, the shooter and the net are held inside this box (shotFrame.ts). */
  keepX: 0.78,
  keepY: 0.72,
  /** A kept point past this widens the lens (before it reaches the keep box edge). */
  keepZoomAt: 0.68,
  /** The share of the frame's width the shooter-to-net span may fill. */
  keepSpan: 0.7,
  /** How far the aim moves from the sim's focus toward the puck 0.6 s ahead (0..1). */
  aimAhead: 0.5,
  /** Past this (at the drawn pose) the lens starts to widen. */
  zoomAt: 0.74,
  /** The boom engages as the play nears the near boards (ft from them): none at `from`, full at `to`. */
  boomFrom: 24,
  boomTo: 11,
} as const

/** Per-axis limits, in game seconds. VT9 judges the drawn pan against `pan.amax`. */
export const BROADCAST_LIMITS: Record<'pan' | 'tilt' | 'lens' | 'boom' | 'slide', AxisLimits> = {
  // (slow at the top and quick to answer: the look-ahead of cameraPath starts the turn early, so it never needs a whip)
  pan: { vmax: 46, amax: 68, jmax: 1500, hl: 0.14 },
  tilt: { vmax: 45, amax: 90, jmax: 600, hl: 0.3 },
  lens: { vmax: 45, amax: 70, jmax: 350, hl: 0.4 },
  boom: { vmax: 3, amax: 12, jmax: 80, hl: 0.2 },
  // (the stand on its rail, share of the way per second: a dolly, not a jump)
  slide: { vmax: 0.55, amax: 0.7, jmax: 3, hl: 0.55 },
}

/**
 * With the puck, or where it is about to be, this far out to the side of the picture (1 = its edge; more = past it) the
 * pan hurries, all the way at the second number: a hard clear along the near boards crosses the picture in a second.
 */
export const PAN_HURRY = { from: 1.4, full: 1.7, vmax: 80, amax: 120, onS: 0.1, offS: 0.8 }

/** A stoppage target further than this from the frame is a director's cut (ft). */
export const STOPPAGE_CUT_FT = 50

export interface BroadcastInput {
  /** Game seconds since the last step (0 = paused). */
  dt: number
  aspect: number
  /** The drawn puck (world ft; y = height). */
  puck: { x: number; y: number; z: number }
  /** The drawn carrier (world ft), null when nobody has it. */
  carrier: { x: number; z: number } | null
  /** Where the play is about to be (world ft). */
  focus: { x: number; z: number }
  /**
   * Where the puck will be over the next moments (world ft; the stream is
   * known ahead of the picture): the frame starts moving before it gets there.
   */
  ahead?: ReadonlyArray<{ x: number; y: number; z: number }>
  /** The play is dead: frame the next faceoff here (null = live). */
  dead: { x: number; z: number } | null
  /**
   * Points the frame must hold, ahead of everything but the puck now (world
   * ft): around a shot, the shooter and the net he shoots at (shotFrame.ts).
   */
  keep?: ReadonlyArray<{ x: number; y: number; z: number }>
  /**
   * 0..1 share the lens closes from its base width (a momentum surge on the attack, 2026-12-13); points to `keep`
   * still open it. Absent = 0.
   */
  tighten?: number
  /** 0..1 how close it sits because of how the game is going (Director.press): the lens closes by up to `pressLens`, and the last man it would open for is let go. */
  press?: number
  /** Everybody on the ice (world ft): the fixed stand leans toward them and opens the lens to hold enough of them. */
  men?: ReadonlyArray<{ x: number; z: number }>
  /** The play evened out over the moments around now (ahead.ts cameraPath): the fixed stand follows this. */
  path?: { x: number; z: number } | null
}

export interface BroadcastState {
  lx: Axis
  lz: Axis
  width: Axis
  boom: Axis
  /** Where the fixed stand is on its rail (-1..1). */
  slide: Axis
}

/** How much a spot is the near corner's, signed by its end (-1..1): where the stand wants to be on its rail. */
function nearCorner(x: number, z: number): number {
  const F = FIXED_STAND
  return Math.sign(x) * smooth01((Math.abs(x) - F.cornerFromX) / 35) * smooth01((F.cornerFromZ - z) / 25)
}

/** Where the stand is, `slide` (-1..1) along its rail. */
export function standAt(slide: number): { x: number; y: number; z: number } {
  const F = FIXED_STAND
  return { x: F.x + F.slideFt * slide, y: F.y + F.riseFt * Math.abs(slide), z: F.z }
}

/** The camera's pose for a look point, a lens width and a boom (0..1; for the fixed stand: how far along its rail, -1..1). */
export function broadcastPose(lx: number, lz: number, width: number, boom: number, aspect: number, minVfov: number = rig().minVfovDeg): CamPose {
  if (FIXED_STAND.on) {
    const F = standAt(boom)
    const h = Math.atan(width / 2 / Math.hypot(lx - F.x, F.y, lz - F.z))
    return { px: F.x, py: F.y, pz: F.z, lx, ly: 0, lz, fov: Math.max(minVfov, (2 * Math.atan(Math.tan(h) / Math.max(0.5, aspect)) * 180) / Math.PI) }
  }
  const R = BROADCAST_RIG
  const pitch = ((R.pitchDeg + R.boomDeg * Math.max(0, Math.min(1, boom))) * Math.PI) / 180
  const px = lx * R.truck
  const py = R.dist * Math.sin(pitch)
  const back = R.dist * Math.cos(pitch)
  const D = Math.hypot(lx - px, py, back)
  const halfH = Math.atan(width / 2 / D)
  const fov = Math.max(minVfov, (2 * Math.atan(Math.tan(halfH) / Math.max(0.5, aspect)) * 180) / Math.PI)
  return { px, py, pz: lz - back, lx, ly: 0, lz, fov }
}

/** The look z that keeps the frame's bottom edge (its middle) at or inside `edgeZ`. */
function lzFloor(lx: number, width: number, boom: number, aspect: number, edgeZ: number, minVfov: number): number {
  if (FIXED_STAND.on) {
    let lo = -42
    let hi = 40
    for (let i = 0; i < 12; i++) {
      const lz = (lo + hi) / 2
      const F = standAt(boom)
      const r = Math.hypot(lx - F.x, lz - F.z)
      const down = Math.atan2(F.y, r) + (broadcastPose(lx, lz, width, boom, aspect, minVfov).fov * Math.PI) / 360
      if (F.z + (F.y / Math.tan(down)) * ((lz - F.z) / r) < edgeZ) lo = lz
      else hi = lz
    }
    return hi
  }
  const R = BROADCAST_RIG
  const pose = broadcastPose(0, 0, width, boom, aspect, minVfov)
  const pitch = Math.atan2(pose.py, -pose.pz)
  const bottomRay = pitch + (pose.fov * Math.PI) / 360
  const back = -pose.pz
  void R
  return edgeZ + back - pose.py / Math.tan(bottomRay)
}

/** How far from the stand the ice ends along a heading (ft on the ground; the far side of the rink, rounded corners). */
export function iceEnds(px: number, pz: number, dx: number, dz: number): number {
  const n = Math.hypot(dx, dz) || 1
  const [ux, uz] = [dx / n, dz / n]
  const out = (k: number): boolean => {
    const ax = Math.abs(px + ux * k)
    const z = pz + uz * k
    const az = Math.abs(z)
    if (z < 0) return ax > 100
    return ax > 100 || az > 42.5 || (ax > 72 && az > 14.5 && Math.hypot(ax - 72, az - 14.5) > 28)
  }
  let lo = 60
  let hi = 260
  for (let i = 0; i < 16; i++) {
    const k = (lo + hi) / 2
    if (out(k)) hi = k
    else lo = k
  }
  return hi
}

/** The look z that keeps the frame's top edge (its middle) at or under `topFt` where it passes the far boards. */
function lzCeil(lx: number, width: number, boom: number, aspect: number, topFt: number, minVfov: number): number {
  let lo = -42
  let hi = 44
  for (let i = 0; i < 12; i++) {
    const lz = (lo + hi) / 2
    const F = standAt(boom)
    const r = Math.hypot(lx - F.x, lz - F.z)
    const up = Math.atan2(F.y, r) - (broadcastPose(lx, lz, width, boom, aspect, minVfov).fov * Math.PI) / 360
    if (F.y - Math.tan(up) * iceEnds(F.x, F.z, lx - F.x, lz - F.z) > topFt) hi = lz
    else lo = lz
  }
  return lo
}

/** The look x (toward end `side`) at which the picture's outer edge, half way up, lands `pastFt` beyond the end boards. */
function lxEnd(side: number, lz: number, width: number, boom: number, aspect: number, pastFt: number, minVfov: number): number {
  let lo = 0
  let hi = 100
  for (let i = 0; i < 12; i++) {
    const lx = (lo + hi) / 2
    const p = broadcastPose(lx, lz, width, boom, aspect, minVfov)
    const f = Math.hypot(lx - p.px, p.py, lz - p.pz)
    const g = Math.hypot(lx - p.px, lz - p.pz)
    const t = Math.tan((p.fov * Math.PI) / 360) * aspect * f
    // (half way up the picture its edge is `t` to the side of the look point, on the ice)
    if (lx + ((lz - p.pz) / g) * t > 100 + pastFt) hi = lx
    else lo = lx
  }
  return side * lo
}

const smooth01 = (t: number): number => {
  const k = Math.max(0, Math.min(1, t))
  return k * k * (3 - 2 * k)
}

export function baseWidth(lookX: number): number {
  const R = rig()
  const k = smooth01((Math.abs(lookX) - 25) / 20)
  return R.widthNeutralFt + (R.widthZoneFt - R.widthNeutralFt) * k
}

/** The look coordinate (x or z) at which `pt` lands at screen coordinate `u`. */
function solveLook(axis: 'x' | 'z', pose: CamPose, aspect: number, width: number, boom: number, pt: { x: number; y: number; z: number }, u: number, minVfov: number): number {
  let l = axis === 'x' ? pose.lx : pose.lz
  const at = (v: number): number => {
    const p = axis === 'x' ? broadcastPose(v, pose.lz, width, boom, aspect, minVfov) : broadcastPose(pose.lx, v, width, boom, aspect, minVfov)
    const n = projectNdc(p, aspect, pt.x, pt.y, pt.z)
    return axis === 'x' ? n.x : n.y
  }
  for (let i = 0; i < 4; i++) {
    const f0 = at(l)
    if (!Number.isFinite(f0)) return l
    const d = (at(l + 0.5) - f0) / 0.5
    if (!Number.isFinite(d) || Math.abs(d) < 1e-6) return l
    const step = (u - f0) / d
    l += Math.max(-60, Math.min(60, step))
    if (Math.abs(step) < 0.05) break
  }
  return l
}

export class BroadcastCamera {
  private hurry = 0
  s: BroadcastState = { lx: axisAt(0), lz: axisAt(0), width: axisAt(rig().widthNeutralFt), boom: axisAt(0), slide: axisAt(0) }
  /** The Action Cam (BROADCAST_RIG.actionZoom): closer, same rules; shots and rushes still open the lens. */
  get action(): boolean {
    return this.push >= 1
  }
  set action(on: boolean) {
    this.push = on ? 1 : 0
    this.chosen = on
  }
  /** The close picture is the viewer's own choice (the Action Cam): it stays as close as it is meant to be. */
  private chosen = false
  /** How far in toward the Action Cam the lens is (0 = the broadcast picture, 1 = the Action Cam). The lens axis eases there: a zoom, not a cut. */
  push = 0
  private get minVfov(): number {
    const R = rig()
    return R.minVfovDeg + (R.actionMinVfovDeg - R.minVfovDeg) * this.push
  }
  /** True on a step that hard-cut (a stoppage cut or a snap); never in live play. */
  cut = false
  /** Near-boards softening wanted by the frame (0..1; follows the boom). */
  get nearCut(): number {
    return smooth01((this.s.boom.pos - 0.2) / 0.4)
  }

  /** The rig's own place for `broadcastPose`: the boom, or the stand on its rail. */
  private get rigNow(): number {
    return FIXED_STAND.on ? this.s.slide.pos : this.s.boom.pos
  }

  pose(aspect: number): CamPose {
    return broadcastPose(this.s.lx.pos, this.s.lz.pos, this.s.width.pos, this.rigNow, aspect, this.minVfov)
  }

  /** The frame the camera wants for this input (no limits; a snap goes straight here). */
  target(inp: BroadcastInput): { lx: number; lz: number; width: number; boom: number; slide: number } {
    const R = { ...BROADCAST_RIG, ...rig() }
    const F = BROADCAST_FRAMING
    // live: the sim's focus, pulled toward where the stream says the puck will be
    const fut = inp.ahead && inp.ahead.length ? inp.ahead[Math.min(2, inp.ahead.length - 1)]! : null
    let aim = inp.dead ?? (fut ? { x: inp.focus.x + (fut.x - inp.focus.x) * F.aimAhead, z: inp.focus.z + (fut.z - inp.focus.z) * F.aimAhead } : inp.focus)
    if (FIXED_STAND.on && !inp.dead && inp.path) aim = inp.path
    // around a shot (shotFrame.ts): aim between the shooter, the puck and the net, and open the
    // lens to hold all of them - set from the play itself, not from where the camera happens to be
    // (judged at the lagging pose, a tilt toward the far boards dropped the net out of the rules)
    const keep = inp.dead ? [] : (inp.keep ?? [])
    let keepWidth = 0
    if (keep.length) {
      const kx = [...keep.map((q) => q.x), inp.puck.x]
      const lo = Math.min(...kx)
      const hi = Math.max(...kx)
      aim = { x: (lo + hi) / 2, z: aim.z }
      keepWidth = (hi - lo) / F.keepSpan + 10
    }
    const men = FIXED_STAND.on && !inp.dead ? (inp.men ?? []) : []
    if (men.length && !keep.length) {
      const k = this.chosen ? 0 : FIXED_STAND.toMen
      aim = { x: aim.x + (men.reduce((a, m) => a + m.x, 0) / men.length - aim.x) * k, z: aim.z + (men.reduce((a, m) => a + m.z, 0) / men.length - aim.z) * k }
    }
    const dOf = (p: { x: number; z: number }): number => nearBoardsPoint(p.x, p.z, 100, 42.5)?.d ?? Infinity
    const near = inp.dead ? dOf(aim) : Math.min(dOf(inp.puck), dOf(inp.focus), ...(inp.ahead ?? []).map(dOf))
    const boom = smooth01((F.boomFrom - near) / (F.boomFrom - F.boomTo))
    let lx = Math.max(-R.lookClampX, Math.min(R.lookClampX, aim.x))
    const width0 = Math.min(R.widthMaxFt, Math.max(baseWidth(lx) * (FIXED_STAND.on ? 1 + (FIXED_STAND.cornerLens - 1) * Math.abs(this.s.slide.pos) : 1) * (1 + (R.actionZoom - 1) * this.push) * (1 - Math.max(0, Math.min(0.2, inp.tighten ?? 0))) * (1 - FIXED_STAND.pressLens * (inp.press ?? 0)), keepWidth))
    const boomNow = this.rigNow
    const slide = FIXED_STAND.on ? nearCorner(aim.x, Math.min(aim.z, inp.dead ? aim.z : inp.puck.z)) : 0
    const edge = R.nearEdgeZ + (R.nearEdgeBoomZ - R.nearEdgeZ) * Math.max(boom, this.s.boom.pos)
    let lz = Math.max(lzFloor(lx, width0, boomNow, inp.aspect, edge, this.minVfov), Math.max(-R.lookClampZ, Math.min(R.lookClampZ, aim.z)))
    let width = width0
    if (!inp.dead) {
      // framing rules, solved at the camera's present lens and boom
      const cur = this.pose(inp.aspect)
      const wNow = this.s.width.pos
      const pk = inp.puck
      const box = (axis: 'x' | 'z', pt: { x: number; y: number; z: number }, u: number, top = u, low = u): [number, number] => {
        const a = solveLook(axis, cur, inp.aspect, wNow, boomNow, pt, top, this.minVfov)
        const b = solveLook(axis, cur, inp.aspect, wNow, boomNow, pt, -low, this.minVfov)
        return [Math.min(a, b), Math.max(a, b)]
      }
      // the puck now is the hard rule; where it will be (the stream's next
      // moments) and the carrier narrow it when they can
      const within = (first: [number, number], more: Array<[number, number]>): [number, number] => {
        let [lo, hi] = first
        for (const iv of more) {
          const lo2 = Math.max(lo, iv[0])
          const hi2 = Math.min(hi, iv[1])
          if (lo2 <= hi2) {
            lo = lo2
            hi = hi2
          }
        }
        return [lo, hi]
      }
      const ahead = inp.ahead ?? []
      // a shot's shooter and net come first: they narrow the frame before the look-ahead does
      const xs: Array<[number, number]> = [...keep.map((q) => box('x', q, F.keepX)), ...ahead.map((q) => box('x', q, F.aheadX))]
      // (a push in at one end keeps that end's net, ahead of keeping the carrier in the middle)
      const net = this.push > 0.05 && !this.chosen && FIXED_STAND.on && Math.abs(pk.x) > 30 ? { x: Math.sign(pk.x) * 89, y: 2, z: 0 } : null
      if (net) xs.push(box('x', net, 0.8))
      if (inp.carrier) xs.push(box('x', { x: inp.carrier.x, y: 3, z: inp.carrier.z }, F.carrierX))
      const [xlo, xhi] = within(box('x', pk, F.puckX), xs)
      lx = Math.max(xlo, Math.min(xhi, lx))
      lx = Math.max(-R.lookClampX - 12, Math.min(R.lookClampX + 12, lx))
      // in a corner the pan stops at the end boards and the play rides out toward the picture's edge, not the stands in
      if (FIXED_STAND.on && FIXED_STAND.farTopFt > 0 && Math.abs(lx) > 30) {
        const side = Math.sign(lx)
        const end = lxEnd(side, lz, width0, boomNow, inp.aspect, FIXED_STAND.endPastFt + FIXED_STAND.endFarFt * smooth01((pk.z + 32) / 22), this.minVfov)
        const [a, b] = box('x', pk, FIXED_STAND.puckOut)
        lx = side > 0 ? Math.max(a, Math.min(lx, end)) : Math.min(b, Math.max(lx, end))
      }
      // (the frame fitted to the ice: far-boards play may ride near the top edge)
      const fit = FIXED_STAND.on && FIXED_STAND.farTopFt > 0
      const top = (u: number): number => (fit ? Math.max(u, FIXED_STAND.puckTop) : u)
      const low = (u: number): number => (fit ? Math.max(u, FIXED_STAND.puckLow) : u)
      if (fit) lz = Math.min(lz, lzCeil(lx, width0, boomNow, inp.aspect, FIXED_STAND.farTopFt, this.minVfov))
      const [zlo, zhi] = within(box('z', pk, F.puckY, top(F.puckY), low(F.puckY)), [...keep.map((q) => box('z', q, F.keepY, top(F.keepY))), ...ahead.map((q) => box('z', q, F.aheadY, top(F.aheadY), low(F.aheadY)))])
      lz = Math.max(zlo, Math.min(zhi, lz))
      // auto-zoom: the play is outrunning the pan (judged where the camera is now)
      let over = 0
      for (const [q, k] of [[pk, 1], ...keep.map((q) => [q, F.keepZoomAt / F.zoomAt] as const), ...ahead.map((q) => [q, F.aheadX / F.puckX] as const)] as Array<readonly [{ x: number; y: number; z: number }, number]>) {
        const n = projectNdc(cur, inp.aspect, q.x, q.y, q.z)
        const yAt = F.zoomAt * 1.1 * k
        const xAt = fit && Math.abs(q.x) > 60 && n.x * q.x * -1 > 0 ? Math.max(F.zoomAt, FIXED_STAND.puckOut + 0.06) : F.zoomAt
        over = Math.max(over, n.front ? Math.max(Math.abs(n.x) / (xAt * k), Math.abs(n.y) / Math.max(yAt, n.y > 0 ? top(0) + 0.06 : low(0) + 0.06)) : 2)
      }
      if (over > 1) width = Math.min(R.widthMaxFt, wNow * Math.min(1.25, over))
      width = Math.max(width0, Math.min(R.widthMaxFt, width))
      // enough of the men: the lens opens (on the frame it is going to) until that many are in it
      if (men.length && !this.chosen) {
        const S = FIXED_STAND
        const off = (w: number, q: { x: number; y: number; z: number }): number => {
          const n = projectNdc(broadcastPose(lx, lz, w, boomNow, inp.aspect, this.minVfov), inp.aspect, q.x, q.y, q.z)
          return n.front ? Math.max(Math.abs(n.x), Math.abs(n.y)) : 9
        }
        const manAt = (w: number, k: number): number => men.map((m) => off(w, { x: m.x, y: 3, z: m.z })).sort((a, b) => a - b)[Math.min(k, men.length) - 1]!
        const open = (w: number, n: number, most: number): number => {
          for (let i = 0; i < 2; i++) {
            const m = manAt(w, n)
            if (m > 0.93) w = Math.max(w, Math.min(most, w * (m / 0.93)))
          }
          return w
        }
        const pushed = width
        // (where the lens would be with no push at all)
        width = open(this.push > 0 ? Math.max(width, Math.min(R.widthMaxFt, baseWidth(lx))) : width, S.men - Math.round(inp.press ?? 0), S.menMaxFt * (1 - S.pressLens * (inp.press ?? 0)))
        width = open(width, S.menLeast, S.leastMaxFt)
        // pushed in: as close as six men and the net allow, and no closer
        if (this.push > 0) {
          let w = open(pushed, S.pushMen, width)
          if (net) for (let i = 0; i < 2; i++) w = Math.max(w, Math.min(R.widthMaxFt, w * (off(w, net) / 0.84)))
          width = w
        }
      }
    }
    // (the lens may have opened since the tilt was chosen: the frame still ends just past the near boards, not among the fans)
    if (FIXED_STAND.on && FIXED_STAND.farTopFt > 0) {
      const n = inp.dead ? { y: 0 } : projectNdc(broadcastPose(lx, lz, width, boomNow, inp.aspect, this.minVfov), inp.aspect, inp.puck.x, inp.puck.y, inp.puck.z)
      if (n.y < FIXED_STAND.puckTop) lz = Math.min(lz, lzCeil(lx, width, boomNow, inp.aspect, FIXED_STAND.farTopFt, this.minVfov))
    }
    if (FIXED_STAND.on) lz = Math.max(lz, lzFloor(lx, width, boomNow, inp.aspect, FIXED_STAND.nearEdgeZ, this.minVfov))
    return { lx, lz, width, boom, slide }
  }

  /** Jump straight to the frame for `inp` (a seek, a load, a director's cut). */
  snap(inp: BroadcastInput): void {
    // twice: the framing rules are solved at the present lens/boom
    for (let i = 0; i < 2; i++) {
      const t = this.target(inp)
      this.s = { lx: axisAt(t.lx), lz: axisAt(t.lz), width: axisAt(t.width), boom: axisAt(t.boom), slide: axisAt(t.slide) }
    }
    this.cut = true
  }

  /** The frame the last step aimed for (probe / debugging). */
  lastTarget: { lx: number; lz: number; width: number; boom: number; slide: number } | null = null

  step(inp: BroadcastInput): CamPose {
    this.cut = false
    const t = this.target(inp)
    this.lastTarget = t
    if (inp.dead && Math.hypot(t.lx - this.s.lx.pos, t.lz - this.s.lz.pos) > STOPPAGE_CUT_FT) {
      // a stoppage: the director cuts to the next faceoff (never in live play)
      this.snap(inp)
      return this.pose(inp.aspect)
    }
    const L = BROADCAST_LIMITS
    let out = 0
    if (!inp.dead) {
      const now = this.pose(inp.aspect)
      for (const q of [inp.puck, ...(inp.ahead ?? [])]) {
        const n = projectNdc(now, inp.aspect, q.x, q.y, q.z)
        out = Math.max(out, n.front ? Math.abs(n.x) : 9)
      }
    }
    const H = PAN_HURRY
    // (it comes on fast and goes off slowly: a limit that fell in one step would brake the turn in one frame)
    const want = Math.max(0, Math.min(1, (out - H.from) / (H.full - H.from)))
    this.hurry = Math.max(this.hurry - inp.dt / H.offS, Math.min(this.hurry + inp.dt / H.onS, want))
    const hurry = this.hurry
    this.s = {
      lx: axisStep(this.s.lx, t.lx, inp.dt, { ...L.pan, vmax: L.pan.vmax + (H.vmax - L.pan.vmax) * hurry, amax: L.pan.amax + (H.amax - L.pan.amax) * hurry }),
      lz: axisStep(this.s.lz, t.lz, inp.dt, L.tilt),
      width: axisStep(this.s.width, t.width, inp.dt, L.lens),
      boom: axisStep(this.s.boom, t.boom, inp.dt, L.boom),
      slide: axisStep(this.s.slide, t.slide, inp.dt, L.slide),
    }
    return this.pose(inp.aspect)
  }
}

/**
 * The fallback focus for a stream without one (classic engines, older saves):
 * the puck led by its own smoothed travel.
 */
export function fallbackFocus(puck: { x: number; z: number }, vel: { x: number; z: number }, leadS = 0.5): { x: number; z: number } {
  const lx = Math.max(-30, Math.min(30, vel.x * leadS))
  const lz = Math.max(-15, Math.min(15, vel.z * leadS))
  return { x: puck.x + lx, z: puck.z + lz }
}
