/**
 * Jank meter (docs/3D-ANIM-HANDOFF.md "Animation smoothness"): how smooth the DRAWN skaters move, measured on
 * the posed bones frame by frame on the harness's fixed 60 Hz clock, with every fault put down to a cause.
 *
 * Fed one JankFrame per visible rig per frame (scripts/dev/render3d-harness/jank-meter.mjs builds them from the
 * real renderer). It tracks:
 *   - SPIKES: a joint's acceleration in the rig's own frame (body travel and turn taken out, so this is the pose
 *     itself) over its threshold; consecutive spiked frames are one spike. Thresholds were set on clean steady
 *     skating so that normal play reads about zero (JANK.accel). Root travel / turn is a channel of its own.
 *   - POPS at a switch: when what drives the body changes (a clip starts or ends, the grip state, the mode, the
 *     ragdoll or a fight takes or lets go), the largest pose discontinuity per joint over the next JANK.windowS
 *     (the second difference: how far the joint lands from where its own velocity was taking it, cm).
 *   - FOOT SLIDE: a skate on the ice moving across its own blade (skid), and a skate sliding while the body
 *     stands still.
 *   - HANDS OFF THE SHAFT: the palm's distance from the stick's line while a clip says that hand holds it.
 * Every spike, pop, slide and grip miss is attributed: ragdoll > fight > the most recent switch inside the window
 * > the clip playing > net-front tie / glove-tap lap / grip blend > plain skating. Pure (no THREE): unit-tested.
 */

export type Vec3 = [number, number, number]

/** Joints whose spikes count toward the score (hands, feet, head) and the extras reported beside them. */
export const SCORE_JOINTS = ['head', 'hand_L', 'hand_R', 'foot_L', 'foot_R'] as const
export const EXTRA_JOINTS = ['forearm_L', 'forearm_R', 'shin_L', 'shin_R', 'blade'] as const
export type JankJoint = (typeof SCORE_JOINTS)[number] | (typeof EXTRA_JOINTS)[number]
export type JointGroup = 'hand' | 'foot' | 'head' | 'elbow' | 'knee' | 'blade'

export const groupOf = (j: string): JointGroup =>
  j.startsWith('hand') ? 'hand' : j.startsWith('foot') ? 'foot' : j === 'head' ? 'head' : j.startsWith('forearm') ? 'elbow' : j.startsWith('shin') ? 'knee' : 'blade'

const FT = 0.3048
/** What a smooth stride stays under (m/s², the plan's 25): steady frames over it are the stride's own cusps. */
export const SMOOTH_MS2 = 25

export const JANK = {
  /**
   * Spike thresholds (m/s², the rig's own frame), set just over steady skating's p99.9 (owner model, seeds 5 and 7,
   * 6 x 40 s each: frames with only a base hold on, no switch in 0.6 s, the body neither speeding up nor turning
   * hard), never under the plan's 25, so steady skating reads ~0 spikes.
   * 2026-12-13 (phase 1): hand 210, foot 250, head 220, elbow 210, knee 240, blade 180 - the stride's V-shaped
   * hip bob put steady skating's p99.9 near 200 everywhere.
   * 2026-12-14 (phase 2 step 3, the hips on a spring, footLock.ts): steady p99.9 fell to head 22, hand 118,
   * elbow 107, knee 172 (foot 252, blade 176 unchanged): lowered to these. Scores before and after this change are
   * not comparable; docs/3D-ANIM-HANDOFF.md has both.
   */
  accel: { hand: 130, foot: 250, head: 25, elbow: 120, knee: 190, blade: 180 } as Record<JointGroup, number>,
  /** Root channel: the body's travel (m/s², world) and turn (rad/s²). */
  rootAccel: 25,
  yawAccel: 60,
  /** A switch owns what happens to the pose for this long after it (s). */
  windowS: 0.3,
  /** Steady skating for calibration: no switch for this long (s), root accel under (ft/s²), turn under (rad/s). */
  steadyQuietS: 0.6,
  steadyRootFt: 8,
  steadyTurn: 0.6,
  /** A skate is on the ice when its ankle is within this of its rest height (ft). */
  onIceFt: 0.12,
  /** Skid counted over (ft/s); a still body is under (ft/s); a still skate slides over (ft/s). */
  skidFt: 3,
  stillFt: 1.5,
  slideFt: 0.5,
  /** A hand is off the shaft past this (ft, palm to the shaft line). */
  handOffFt: 0.3,
  /** A frame gap the meter accepts as consecutive (s); anything else resets that rig. */
  maxDt: 1 / 30,
}

export interface JankCtx {
  /** Clips playing (animLayer.playing, top-most last). */
  clips: string[]
  /** Base holds among them (hold_two, hold_carry): not a cause on their own. */
  base: string[]
  grip: string
  mode: string
  ragdoll: boolean
  fight: boolean
  tie: boolean
  lap: boolean
  /** The grip blend has not settled (max weight under 0.95). */
  gripBlend: boolean
  /** mirrorW > 0.5 (right-handed): flipping is a switch. */
  mirror: boolean
  goalie: boolean
}

export interface JankFrame {
  id: string
  /** Rendered time (s; frames / 60 on the harness clock). */
  t: number
  /** The game clock at this frame (s), for finding a fault again. */
  clock?: number
  /** Frame step (s). */
  dt: number
  /** Joint positions in the rig's own (root) frame, ft. */
  local: Partial<Record<JankJoint, Vec3>>
  /** Root position in the world (ft) and its yaw (rad). */
  root: Vec3
  yaw: number
  ctx: JankCtx
  /** Skates in the world (ft), each with its blade heading (x, z) and whether it is on the ice. */
  feet?: { L: { p: Vec3; hx: number; hz: number; onIce: boolean }; R: { p: Vec3; hx: number; hz: number; onIce: boolean } }
  /** Palm-to-shaft distance (ft) of each hand a clip says holds the stick; null = that hand is not asked to. */
  hands?: { top: number | null; low: number | null }
}

interface RigState {
  id: string
  hist: JankFrame[]
  /** Switches still inside the window: label, time. */
  events: { label: string; t: number; pop: Record<string, number>; acc: Record<string, number> }[]
  lastSwitchT: number
  spiking: Record<string, boolean>
  rootSpiking: boolean
}

export interface CauseStats {
  frames: number
  spikes: number
  spikesByGroup: Record<string, number>
  peak: number
  peakJoint: string
  rootSpikes: number
  skidN: number
  skidOver: number
  slideN: number
  slideOver: number
  handN: number
  handOver: number
  handMax: number
}

export interface TransitionStats {
  n: number
  /** Sum and max of the window's largest pop (cm, any score joint). */
  popSum: number
  popMax: number
  popJoint: string
  /** Switches whose window held a spike. */
  spiky: number
  accMax: number
}

export interface SteadyStats {
  frames: number
  byGroup: Record<string, number[]>
}

const emptyCause = (): CauseStats => ({ frames: 0, spikes: 0, spikesByGroup: {}, peak: 0, peakJoint: '', rootSpikes: 0, skidN: 0, skidOver: 0, slideN: 0, slideOver: 0, handN: 0, handOver: 0, handMax: 0 })

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2])
/** |p2 - 2 p1 + p0|: how far a point lands from where its velocity was taking it. */
export const secondDiff = (p0: Vec3, p1: Vec3, p2: Vec3): number => Math.hypot(p2[0] - 2 * p1[0] + p0[0], p2[1] - 2 * p1[1] + p0[1], p2[2] - 2 * p1[2] + p0[2])
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** The switches between two contexts, as labels ('+shot_wrist', '-pass', 'grip relaxed>carry', ...). */
export function switches(a: JankCtx, b: JankCtx): string[] {
  const out: string[] = []
  for (const c of b.clips) if (!a.clips.includes(c)) out.push('+' + c)
  for (const c of a.clips) if (!b.clips.includes(c)) out.push('-' + c)
  if (a.grip !== b.grip) out.push(`grip ${a.grip}>${b.grip}`)
  if (a.mode !== b.mode) out.push(`mode ${a.mode}>${b.mode}`)
  if (a.ragdoll !== b.ragdoll) out.push(b.ragdoll ? 'ragdoll on' : 'ragdoll off')
  if (a.fight !== b.fight) out.push(b.fight ? 'fight on' : 'fight off')
  if (a.tie !== b.tie) out.push(b.tie ? 'tie on' : 'tie off')
  if (a.lap !== b.lap) out.push(b.lap ? 'lap on' : 'lap off')
  if (a.mirror !== b.mirror) out.push('mirror')
  return out
}

/**
 * A clip leaving the list once the clip over it is fully in changes nothing on screen (animLayer drops it then),
 * so a '-x' that comes with no other change is folded into the switch that started the cover. Labels are kept
 * short and stable so a table can group them.
 */
export function switchLabel(labels: string[]): string {
  const adds = labels.filter((l) => l.startsWith('+'))
  const rest = labels.filter((l) => !l.startsWith('+') && !l.startsWith('-'))
  const dels = labels.filter((l) => l.startsWith('-'))
  if (adds.length || rest.length) return [...adds, ...rest].join(' ')
  return dels.join(' ')
}

export class JankTracker {
  private readonly rigs = new Map<string, RigState>()
  readonly causes = new Map<string, CauseStats>()
  readonly transitions = new Map<string, TransitionStats>()
  readonly steady: SteadyStats = { frames: 0, byGroup: {} }
  /** Worst single spikes (peak m/s²), for following up by eye. */
  readonly worst: { t: number; id: string; joint: string; peak: number; cause: string }[] = []
  frames = 0
  skaterFrames = 0
  scoreSpikes = 0
  extraSpikes = 0
  rootSpikes = 0
  byGroup: Record<string, number> = {}

  constructor(readonly opts: { calibrate?: boolean; worstN?: number } = {}) {}

  /** Forget every rig's history (after a seek). */
  reset(): void {
    this.rigs.clear()
  }

  private cause(id: string, label: string): CauseStats {
    let c = this.causes.get(label)
    if (!c) this.causes.set(label, (c = emptyCause()))
    void id
    return c
  }

  /** Which cause owns this frame. */
  causeOf(st: RigState, f: JankFrame): string {
    const g = f.ctx.goalie ? 'G ' : ''
    if (f.ctx.ragdoll) return g + 'ragdoll'
    if (f.ctx.fight) return g + 'fight'
    const ev = st.events.length ? st.events[st.events.length - 1]! : null
    if (ev && f.t - ev.t <= JANK.windowS) return g + 'switch ' + ev.label
    const act = f.ctx.clips.filter((c) => !f.ctx.base.includes(c))
    if (act.length) return g + 'in ' + act[act.length - 1]!
    if (f.ctx.tie) return g + 'net-front tie'
    if (f.ctx.lap) return g + 'glove-tap lap'
    if (f.ctx.gripBlend) return g + 'grip blend ' + f.ctx.grip
    if (f.ctx.mode !== 'play') return g + 'mode ' + f.ctx.mode
    return g + (f.ctx.base.length ? 'skating ' + f.ctx.base.join('+') : 'skating')
  }

  feed(f: JankFrame): void {
    this.frames++
    let st = this.rigs.get(f.id)
    const prev = st?.hist[st.hist.length - 1]
    if (!st || !prev || !(f.dt > 0) || f.dt > JANK.maxDt || Math.abs(f.t - prev.t - f.dt) > f.dt * 0.6 + 1e-6) {
      // new rig, a gap or a seek: start over (keeps no stale velocity)
      st = { id: f.id, hist: [f], events: [], lastSwitchT: -1e9, spiking: {}, rootSpiking: false }
      this.rigs.set(f.id, st)
      return
    }
    if (!f.ctx.goalie) this.skaterFrames++
    // switches since the last frame
    const sw = switches(prev.ctx, f.ctx)
    if (sw.length) {
      const label = switchLabel(sw)
      // a bare '-x' (the covered clip dropped) inside an open window is the same switch
      const bare = sw.every((l) => l.startsWith('-'))
      const open = st.events[st.events.length - 1]
      if (!(bare && open && f.t - open.t <= JANK.windowS)) {
        st.events.push({ label, t: f.t, pop: {}, acc: {} })
        st.lastSwitchT = f.t
      }
    }
    st.hist.push(f)
    if (st.hist.length > 3) st.hist.shift()
    const label = this.causeOf(st, f)
    const cs = this.cause(f.id, label)
    cs.frames++
    // hands on the shaft
    if (f.hands) for (const d of [f.hands.top, f.hands.low]) {
      if (d === null) continue
      cs.handN++
      if (d > JANK.handOffFt) cs.handOver++
      if (d > cs.handMax) cs.handMax = d
    }
    // skates
    const fp = prev.feet
    if (f.feet && fp) {
      const rootV = len(sub(f.root, prev.root)) / f.dt
      for (const s of ['L', 'R'] as const) {
        const a = fp[s], b = f.feet[s]
        if (!b.onIce || !a.onIce) continue
        const vx = (b.p[0] - a.p[0]) / f.dt, vz = (b.p[2] - a.p[2]) / f.dt
        const hl = Math.hypot(b.hx, b.hz) || 1
        const skid = Math.abs((vx * -b.hz + vz * b.hx) / hl)
        cs.skidN++
        if (skid > JANK.skidFt) cs.skidOver++
        if (rootV < JANK.stillFt) {
          cs.slideN++
          if (Math.hypot(vx, vz) > JANK.slideFt) cs.slideOver++
        }
      }
    }
    if (st.hist.length < 3) return
    const [p0, p1, p2] = st.hist as [JankFrame, JankFrame, JankFrame]
    const dt2 = f.dt * f.dt
    // steady skating? (calibration sample)
    const rootAccFt = secondDiff(p0.root, p1.root, p2.root) / dt2
    const turn = Math.abs(wrap(p2.yaw - p1.yaw)) / f.dt
    const steady =
      !f.ctx.goalie && f.ctx.mode === 'play' && !f.ctx.ragdoll && !f.ctx.fight && !f.ctx.tie && !f.ctx.gripBlend &&
      f.ctx.clips.every((c) => f.ctx.base.includes(c)) && f.t - st.lastSwitchT > JANK.steadyQuietS &&
      rootAccFt < JANK.steadyRootFt && turn < JANK.steadyTurn
    if (steady) this.steady.frames++
    const open = st.events.filter((e) => f.t - e.t <= JANK.windowS)
    let anySpike = false
    for (const j of [...SCORE_JOINTS, ...EXTRA_JOINTS]) {
      const a = p0.local[j], b = p1.local[j], c = p2.local[j]
      if (!a || !b || !c) continue
      const d = secondDiff(a, b, c)
      const acc = (d / dt2) * FT
      const g = groupOf(j)
      if (steady) (this.steady.byGroup[g] ??= []).push(acc)
      const score = (SCORE_JOINTS as readonly string[]).includes(j)
      if (score) for (const e of open) {
        const cm = d * FT * 100
        if (cm > (e.pop[j] ?? 0)) e.pop[j] = cm
        if (acc > (e.acc[j] ?? 0)) e.acc[j] = acc
      }
      const over = acc > JANK.accel[g]
      if (over && !st.spiking[j]) {
        anySpike = true
        cs.spikes++
        cs.spikesByGroup[g] = (cs.spikesByGroup[g] ?? 0) + 1
        this.byGroup[g] = (this.byGroup[g] ?? 0) + 1
        if (score) this.scoreSpikes++
        else this.extraSpikes++
        this.noteWorst(f, j, acc, label)
      }
      if (over && acc > cs.peak) { cs.peak = acc; cs.peakJoint = j }
      st.spiking[j] = over
    }
    void anySpike
    const yawAcc = Math.abs(wrap(wrap(p2.yaw - p1.yaw) - wrap(p1.yaw - p0.yaw))) / dt2
    const rootOver = rootAccFt * FT > JANK.rootAccel || yawAcc > JANK.yawAccel
    if (rootOver && !st.rootSpiking) { cs.rootSpikes++; this.rootSpikes++ }
    st.rootSpiking = rootOver
    // close the windows that ended
    while (st.events.length && f.t - st.events[0]!.t > JANK.windowS) this.closeWindow(st.events.shift()!, f.ctx.goalie)
  }

  private noteWorst(f: JankFrame, joint: string, peak: number, cause: string): void {
    const n = this.opts.worstN ?? 40
    if (this.worst.length < n || peak > this.worst[this.worst.length - 1]!.peak) {
      this.worst.push({ t: +(f.clock ?? f.t).toFixed(2), id: f.id, joint, peak: +peak.toFixed(1), cause })
      this.worst.sort((a, b) => b.peak - a.peak)
      if (this.worst.length > n) this.worst.length = n
    }
  }

  private closeWindow(e: { label: string; pop: Record<string, number>; acc: Record<string, number> }, goalie: boolean): void {
    const key = (goalie ? 'G ' : '') + e.label
    let ts = this.transitions.get(key)
    if (!ts) this.transitions.set(key, (ts = { n: 0, popSum: 0, popMax: 0, popJoint: '', spiky: 0, accMax: 0 }))
    let pop = 0, pj = '', acc = 0, spiky = false
    for (const j in e.pop) if (e.pop[j]! > pop) { pop = e.pop[j]!; pj = j }
    for (const j in e.acc) {
      acc = Math.max(acc, e.acc[j]!)
      if (e.acc[j]! > JANK.accel[groupOf(j)]) spiky = true
    }
    ts.n++
    ts.popSum += pop
    if (pop > ts.popMax) { ts.popMax = pop; ts.popJoint = pj }
    if (spiky) ts.spiky++
    if (acc > ts.accMax) ts.accMax = acc
  }

  /** Close every open window (end of a run or before a seek). */
  flush(): void {
    for (const st of this.rigs.values()) {
      const g = st.hist[st.hist.length - 1]?.ctx.goalie ?? false
      for (const e of st.events) this.closeWindow(e, g)
      st.events = []
    }
    this.reset()
  }

  report(): JankReport {
    const skaterMin = this.skaterFrames / 60 / 60
    const pct = (a: number[], q: number) => (a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))]! : 0)
    const causes = [...this.causes.entries()]
      .map(([cause, c]) => ({
        cause,
        min: +(c.frames / 3600).toFixed(2),
        spikes: c.spikes,
        perMin: c.frames ? +(c.spikes / (c.frames / 3600)).toFixed(1) : 0,
        peak: +c.peak.toFixed(0),
        peakJoint: c.peakJoint,
        groups: c.spikesByGroup,
        rootSpikes: c.rootSpikes,
        skidPct: c.skidN ? +((100 * c.skidOver) / c.skidN).toFixed(1) : null,
        slidePct: c.slideN ? +((100 * c.slideOver) / c.slideN).toFixed(1) : null,
        handOffPct: c.handN ? +((100 * c.handOver) / c.handN).toFixed(1) : null,
        handMax: c.handN ? +c.handMax.toFixed(2) : null,
      }))
      .sort((a, b) => b.spikes - a.spikes || b.perMin - a.perMin)
    const transitions = [...this.transitions.entries()]
      .map(([sw, t]) => ({ switch: sw, n: t.n, popMeanCm: +(t.popSum / t.n).toFixed(2), popMaxCm: +t.popMax.toFixed(2), popJoint: t.popJoint, spikyPct: +((100 * t.spiky) / t.n).toFixed(0), accMax: +t.accMax.toFixed(0) }))
      .sort((a, b) => b.popMeanCm * b.n - a.popMeanCm * a.n)
    let skidN = 0, skidO = 0, slideN = 0, slideO = 0, handN = 0, handO = 0
    for (const c of this.causes.values()) { skidN += c.skidN; skidO += c.skidOver; slideN += c.slideN; slideO += c.slideOver; handN += c.handN; handO += c.handOver }
    const steady: Record<string, { n: number; p50: number; p90: number; p99: number; p999: number; max: number; over25: number }> = {}
    for (const [g, a] of Object.entries(this.steady.byGroup)) steady[g] = { n: a.length, p50: +pct(a, 0.5).toFixed(1), p90: +pct(a, 0.9).toFixed(1), p99: +pct(a, 0.99).toFixed(1), p999: +pct(a, 0.999).toFixed(1), max: +a.reduce((m, x) => Math.max(m, x), 0).toFixed(1), over25: +((100 * a.filter((x) => x > SMOOTH_MS2).length) / Math.max(1, a.length)).toFixed(1) }
    const sm = (g: string) => steady[g]?.over25 ?? 0
    const popN = [...this.transitions.values()].reduce((s, t) => s + t.n, 0)
    const popSum = [...this.transitions.values()].reduce((s, t) => s + t.popSum, 0)
    return {
      skaterMin: +skaterMin.toFixed(2),
      score: skaterMin ? +(this.scoreSpikes / skaterMin).toFixed(2) : 0,
      extraPerMin: skaterMin ? +(this.extraSpikes / skaterMin).toFixed(2) : 0,
      rootPerMin: skaterMin ? +(this.rootSpikes / skaterMin).toFixed(2) : 0,
      byGroupPerMin: Object.fromEntries(Object.entries(this.byGroup).map(([g, n]) => [g, skaterMin ? +(n / skaterMin).toFixed(2) : 0])),
      switches: popN,
      popMeanCm: popN ? +(popSum / popN).toFixed(2) : 0,
      skidPct: skidN ? +((100 * skidO) / skidN).toFixed(2) : 0,
      slidePct: slideN ? +((100 * slideO) / slideN).toFixed(2) : 0,
      handOffPct: handN ? +((100 * handO) / handN).toFixed(2) : 0,
      thresholds: { ...JANK.accel, root: JANK.rootAccel, yaw: JANK.yawAccel },
      steadyFrames: this.steady.frames,
      steady,
      strideRough: { head: sm('head'), hand: sm('hand'), foot: sm('foot') },
      causes,
      transitions,
      worst: this.worst.slice(),
    }
  }
}

export interface JankReport {
  skaterMin: number
  /** THE number: spikes on hands / feet / head per skater-minute (goalies included in the spikes, skaters in the minutes). */
  score: number
  extraPerMin: number
  rootPerMin: number
  byGroupPerMin: Record<string, number>
  switches: number
  popMeanCm: number
  skidPct: number
  slidePct: number
  handOffPct: number
  thresholds: Record<string, number>
  steadyFrames: number
  steady: Record<string, { n: number; p50: number; p90: number; p99: number; p999: number; max: number; over25: number }>
  /** Steady skating's own roughness: % of steady frames whose head / hands / feet accelerate over SMOOTH_MS2 (the stride's cusps). */
  strideRough: { head: number; hand: number; foot: number }
  causes: { cause: string; min: number; spikes: number; perMin: number; peak: number; peakJoint: string; groups: Record<string, number>; rootSpikes: number; skidPct: number | null; slidePct: number | null; handOffPct: number | null; handMax: number | null }[]
  transitions: { switch: string; n: number; popMeanCm: number; popMaxCm: number; popJoint: string; spikyPct: number; accMax: number }[]
  worst: { t: number; id: string; joint: string; peak: number; cause: string }[]
}

/** A plain-text table of a report (the worst offenders first). */
export function formatReport(r: JankReport, rows = 25): string {
  const L: string[] = []
  L.push(`score ${r.score} spikes/skater-min (hands/feet/head) | extras ${r.extraPerMin} | root ${r.rootPerMin} | skater-min ${r.skaterMin}`)
  L.push(`steady-skating roughness (% of steady frames over ${SMOOTH_MS2} m/s2): head ${r.strideRough.head} hand ${r.strideRough.hand} foot ${r.strideRough.foot} (${r.steadyFrames} frames)`)
  L.push(`by group /min: ${JSON.stringify(r.byGroupPerMin)}`)
  L.push(`switches ${r.switches}, mean pop ${r.popMeanCm} cm | skid>${JANK.skidFt}ft/s ${r.skidPct}% | still-skate slide ${r.slidePct}% | hand off shaft ${r.handOffPct}%`)
  L.push('')
  L.push('WORST CAUSES (spikes, per minute of that cause, peak m/s2 @joint, skid% / slide% / hand-off%)')
  for (const c of r.causes.slice(0, rows)) L.push(`${String(c.spikes).padStart(5)} ${String(c.perMin).padStart(7)}/min ${String(c.peak).padStart(5)}@${c.peakJoint.padEnd(9)} ${String(c.min).padStart(6)}min  skid ${c.skidPct ?? '-'} slide ${c.slidePct ?? '-'} hand ${c.handOffPct ?? '-'}  ${c.cause}`)
  L.push('')
  L.push('WORST SWITCHES (count, mean / max pop cm @joint, % with a spike, peak m/s2)')
  for (const t of r.transitions.slice(0, rows)) L.push(`${String(t.n).padStart(5)} ${String(t.popMeanCm).padStart(6)} / ${String(t.popMaxCm).padStart(6)}@${t.popJoint.padEnd(7)} ${String(t.spikyPct).padStart(3)}% ${String(t.accMax).padStart(5)}  ${t.switch}`)
  return L.join('\n')
}
