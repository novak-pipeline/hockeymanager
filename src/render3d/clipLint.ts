/**
 * Clip lint (docs/3D-ANIM-HANDOFF.md "Animation smoothness"): every baked clip the renderer plays, checked on
 * its OWN data (the retargeted 30 fps samples the runtime samples, BakedClip), before anything layers it:
 *   - entry / exit: how far its first and last poses sit from the neutral it blends from and back to (the base
 *     hold for the arms and head, the glide for the legs), ft; a loop's seam (the wrap's acceleration);
 *   - the largest joint acceleration (m/s², hands / feet / head / elbows / blade);
 *   - foot skid: a skate low on the ice moving across its own blade (ft/s);
 *   - arcs: kinks in a hand's path (its direction turning more than 60 degrees between samples at speed);
 *   - elbow range: bent backwards or off the hinge (the motion probe's flex test), and the flex range;
 *   - hands vs shaft: the palm's distance from the clip's own stick while the clip says that hand holds it.
 * A badness sums each measure over its limit (LINT limits) so the table ranks the worst clips first.
 * Pure (no THREE; its own small quaternion maths): unit-tested; the harness feeds it the real clips
 * (scripts/dev/render3d-harness/clip-lint.mjs).
 */

export type V3 = [number, number, number]
type Q = [number, number, number, number]

export interface LintClip {
  name: string
  samples: number
  duration: number
  rot: Record<string, Float32Array | undefined>
  pos: Record<string, Float32Array | undefined>
}

export interface LintMeta {
  mask: 'upper' | 'lower' | 'full' | 'arms'
  hands: 'stick' | 'clip'
  loop?: boolean
  grip?: 'both' | 'R'
  bodyOnly?: boolean
  base?: boolean
}

/** The bones the lint walks, parents first (athlete.ts PARENT, without the twist bones nothing keys). */
export const LINT_PARENT: Record<string, string | null> = {
  root: null, hips: 'root', spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck',
  shoulder_L: 'chest', upperarm_L: 'shoulder_L', forearm_L: 'upperarm_L', hand_L: 'forearm_L',
  shoulder_R: 'chest', upperarm_R: 'shoulder_R', forearm_R: 'upperarm_R', hand_R: 'forearm_R',
  thigh_L: 'hips', shin_L: 'thigh_L', foot_L: 'shin_L',
  thigh_R: 'hips', shin_R: 'thigh_R', foot_R: 'shin_R',
  stick: 'root', stick_blade: 'root',
}
const ORDER = Object.keys(LINT_PARENT)

export const LINT = {
  fps: 30,
  /** Entry / exit pose off the neutral (ft). */
  entryFt: 0.5,
  /** Peak acceleration (m/s², at 30 fps) per group; the blade swings hardest on a shot. */
  acc: { hand: 120, foot: 120, head: 60, elbow: 120, blade: 250 } as Record<string, number>,
  /** A loop's seam acceleration (m/s²). */
  seamAcc: 60,
  skidFt: 3,
  onIceFt: 0.12,
  kinkDeg: 60,
  kinkSpeedFt: 3,
  /** Elbow flex test (motion-probe): inverted under -0.15 rad of flex, off the hinge past 0.35 sideways. */
  elbowInv: -0.15,
  elbowSide: 0.35,
  handOffFt: 0.3,
}

const qmul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
]
export const qrot = (q: Q, v: V3): V3 => {
  const [x, y, z, w] = q
  const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2]
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x]
}
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2])

export interface Posed {
  p: Record<string, V3>
  q: Record<string, Q>
  /** Each bone's LOCAL rotation (for the elbow test). */
  lq: Record<string, Q>
}

/** Forward kinematics of one sample in root space (an un-keyed bone keeps its rest offset and no turn). */
export function poseAt(clip: LintClip, i: number, restOff: Record<string, V3 | [number, number, number]>): Posed {
  const p: Record<string, V3> = {}, q: Record<string, Q> = {}, lq: Record<string, Q> = {}
  for (const b of ORDER) {
    const par = LINT_PARENT[b]!
    const pa = clip.pos[b]
    const off: V3 = pa && (b === 'hips' || b === 'stick' || b === 'stick_blade') ? [pa[i * 3]!, pa[i * 3 + 1]!, pa[i * 3 + 2]!] : ((restOff[b] as V3 | undefined) ?? [0, 0, 0])
    const r = clip.rot[b]
    const l: Q = r ? [r[i * 4]!, r[i * 4 + 1]!, r[i * 4 + 2]!, r[i * 4 + 3]!] : [0, 0, 0, 1]
    lq[b] = l
    if (par === null) { p[b] = off; q[b] = l; continue }
    p[b] = add(p[par]!, qrot(q[par]!, off))
    q[b] = qmul(q[par]!, l)
  }
  return { p, q, lq }
}

/** Joints the lint follows, and the point each one reads. */
const JOINTS: Record<string, (s: Posed) => V3> = {
  hand_L: (s) => s.p.hand_L!, hand_R: (s) => s.p.hand_R!, head: (s) => s.p.head!, foot_L: (s) => s.p.foot_L!, foot_R: (s) => s.p.foot_R!,
  elbow_L: (s) => s.p.forearm_L!, elbow_R: (s) => s.p.forearm_R!, blade: (s) => s.p.stick_blade!,
}
const groupOf = (j: string): string => (j.startsWith('hand') ? 'hand' : j.startsWith('foot') ? 'foot' : j.startsWith('elbow') ? 'elbow' : j)

/** Which joints a mask moves (the rest are the procedural body's, not the clip's). */
export function jointsOf(m: LintMeta): string[] {
  const arms = ['hand_L', 'hand_R', 'elbow_L', 'elbow_R']
  const stick = m.hands === 'stick' && !m.bodyOnly ? ['blade'] : []
  if (m.mask === 'lower') return ['foot_L', 'foot_R']
  if (m.mask === 'arms') return [...arms, ...stick]
  if (m.mask === 'upper') return [...arms, 'head', ...stick]
  return [...arms, 'head', 'foot_L', 'foot_R', ...stick]
}

/** Elbow flex of a forearm's local rotation (motion-probe.mjs): [flex rad, sideways]. */
export function elbowFlex(q: Q): [number, number] {
  const [x, y, z, w] = q
  const dx = -(2 * (x * y - w * z)), dy = -(1 - 2 * (x * x + z * z)), dz = -(2 * (y * z + w * x))
  return [Math.atan2(dz, -dy), Math.abs(dx)]
}

/** Palm (hand-local offset) distance from the stick's shaft line (+Y of the stick bone from its heel). */
function shaftOff(s: Posed, hand: 'L' | 'R', palm: V3): number {
  const hp = add(s.p['hand_' + hand]!, qrot(s.q['hand_' + hand]!, palm))
  const heel = s.p.stick!
  const dir = qrot(s.q.stick!, [0, 1, 0])
  const d = sub(hp, heel)
  const t = d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2]
  return len([d[0] - dir[0] * t, d[1] - dir[1] * t, d[2] - dir[2] * t])
}

export interface LintRow {
  clip: string
  mask: string
  frames: number
  entryFt: number
  exitFt: number
  entryJoint: string
  seamAcc: number | null
  maxAcc: Record<string, number>
  worstAcc: { joint: string; acc: number; frame: number }
  skidMax: number | null
  skidPct: number | null
  kinks: number
  elbowInvPct: number
  elbowSidePct: number
  elbowFlexDeg: [number, number]
  handOffP90: number | null
  handOffMax: number | null
  handOffPct: number | null
  badness: number
  flags: string[]
}

export interface LintInput {
  clip: LintClip
  meta: LintMeta
  restOff: Record<string, V3 | [number, number, number]>
  /** Palm offsets in each hand's frame (athlete.ts gripPalm). */
  palm: { L: V3; R: V3 }
  /** Neutral poses (root space) the clip blends from: the base hold (arms, head) and the glide (feet). */
  neutral?: Partial<Record<string, V3>>
}

export function lintClip(inp: LintInput): LintRow {
  const { clip, meta } = inp
  const n = clip.samples
  const poses: Posed[] = []
  for (let i = 0; i < n; i++) poses.push(poseAt(clip, i, inp.restOff))
  const joints = jointsOf(meta)
  const dt = 1 / LINT.fps
  const FT = 0.3048
  const flags: string[] = []
  let bad = 0
  const over = (v: number, lim: number, flag: string) => { if (v > lim) { bad += v / lim; flags.push(flag) } }
  // entry / exit against the neutral
  let entry = 0, exit = 0, entryJoint = ''
  // an upper-body clip rides on the skating body's own hips (animLayer: the hips' place is not the clip's), so
  // its joints are compared from the hips; a full or lower clip moves the hips itself: root space
  const rel = meta.mask === 'upper' || meta.mask === 'arms'
  const at = (j: string, s: Posed): V3 => (rel ? sub(JOINTS[j]!(s), s.p.hips!) : JOINTS[j]!(s))
  if (inp.neutral && !meta.base) for (const j of joints) {
    const nv = inp.neutral[(rel ? 'rel:' : '') + j]
    if (!nv) continue
    const a = len(sub(at(j, poses[0]!), nv)), z = len(sub(at(j, poses[n - 1]!), nv))
    if (Math.max(a, z) > Math.max(entry, exit)) entryJoint = j
    entry = Math.max(entry, a)
    exit = Math.max(exit, z)
  }
  if (!meta.loop) { over(entry, LINT.entryFt, `entry ${entry.toFixed(2)}ft@${entryJoint}`); over(exit, LINT.entryFt, `exit ${exit.toFixed(2)}ft`) }
  // accelerations (and a loop's seam: sample n-1 is sample 0)
  const maxAcc: Record<string, number> = {}
  let worst = { joint: '', acc: 0, frame: 0 }
  let seam: number | null = null
  for (const j of joints) {
    const g = groupOf(j)
    for (let i = 1; i < n - 1; i++) {
      const a = JOINTS[j]!(poses[i - 1]!), b = JOINTS[j]!(poses[i]!), c = JOINTS[j]!(poses[i + 1]!)
      const acc = (len([c[0] - 2 * b[0] + a[0], c[1] - 2 * b[1] + a[1], c[2] - 2 * b[2] + a[2]]) / (dt * dt)) * FT
      if (acc > (maxAcc[g] ?? 0)) maxAcc[g] = acc
      if (acc / (LINT.acc[g] ?? 120) > worst.acc / (LINT.acc[groupOf(worst.joint)] ?? 120) || !worst.joint) worst = { joint: j, acc, frame: i }
    }
    if (meta.loop && n > 3) {
      const a = JOINTS[j]!(poses[n - 2]!), b = JOINTS[j]!(poses[0]!), c = JOINTS[j]!(poses[1]!)
      const acc = (len([c[0] - 2 * b[0] + a[0], c[1] - 2 * b[1] + a[1], c[2] - 2 * b[2] + a[2]]) / (dt * dt)) * FT
      seam = Math.max(seam ?? 0, acc)
    }
  }
  for (const [g, v] of Object.entries(maxAcc)) over(v, LINT.acc[g] ?? 120, `${g} ${v.toFixed(0)}m/s2`)
  if (seam !== null) over(seam, LINT.seamAcc, `seam ${seam.toFixed(0)}m/s2`)
  // foot skid
  let skidMax: number | null = null, skidPct: number | null = null
  if (joints.includes('foot_L') && n > 1) {
    let on = 0, sk = 0
    skidMax = 0
    for (const s of ['L', 'R']) {
      const f = 'foot_' + s
      const minY = Math.min(...poses.map((p) => p.p[f]![1]))
      for (let i = 1; i < n; i++) {
        const a = poses[i - 1]!.p[f]!, b = poses[i]!.p[f]!
        if (b[1] > minY + LINT.onIceFt || a[1] > minY + LINT.onIceFt) continue
        const v: V3 = [(b[0] - a[0]) / dt, 0, (b[2] - a[2]) / dt]
        const h = qrot(poses[i]!.q[f]!, [0, 0, 1])
        const hl = Math.hypot(h[0], h[2]) || 1
        const skid = Math.abs((v[0] * -h[2] + v[2] * h[0]) / hl)
        on++
        if (skid > LINT.skidFt) sk++
        skidMax = Math.max(skidMax, skid)
      }
    }
    skidPct = on ? (100 * sk) / on : 0
    over(skidMax, LINT.skidFt, `skid ${skidMax.toFixed(1)}ft/s`)
  }
  // arcs: kinks in each hand's path
  let kinks = 0
  for (const j of joints.filter((x) => x.startsWith('hand'))) {
    for (let i = 1; i < n - 1; i++) {
      const v0 = sub(JOINTS[j]!(poses[i]!), JOINTS[j]!(poses[i - 1]!)), v1 = sub(JOINTS[j]!(poses[i + 1]!), JOINTS[j]!(poses[i]!))
      const s0 = len(v0) / dt, s1 = len(v1) / dt
      if (s0 < LINT.kinkSpeedFt || s1 < LINT.kinkSpeedFt) continue
      const cos = (v0[0] * v1[0] + v0[1] * v1[1] + v0[2] * v1[2]) / (len(v0) * len(v1))
      if (Math.acos(Math.max(-1, Math.min(1, cos))) > (LINT.kinkDeg * Math.PI) / 180) kinks++
    }
  }
  if (kinks) { bad += kinks * 0.5; flags.push(`${kinks} kinks`) }
  // elbows
  let inv = 0, side = 0, en = 0, fmin = Infinity, fmax = -Infinity
  if (joints.includes('elbow_L')) for (const p of poses) for (const s of ['L', 'R']) {
    const [flex, dx] = elbowFlex(p.lq['forearm_' + s]!)
    en++
    if (flex < LINT.elbowInv) inv++
    else if (dx > LINT.elbowSide) side++
    fmin = Math.min(fmin, flex)
    fmax = Math.max(fmax, flex)
  }
  const invPct = en ? (100 * inv) / en : 0, sidePct = en ? (100 * side) / en : 0
  if (invPct > 0) { bad += invPct / 10; flags.push(`elbow inverted ${invPct.toFixed(0)}%`) }
  if (sidePct > 5) { bad += sidePct / 20; flags.push(`elbow off hinge ${sidePct.toFixed(0)}%`) }
  // hands vs shaft
  let hp90: number | null = null, hmax: number | null = null, hpct: number | null = null
  if (meta.hands === 'stick' && !meta.bodyOnly && clip.rot.stick && clip.pos.stick && meta.mask !== 'lower') {
    const d: number[] = []
    for (const p of poses) {
      d.push(shaftOff(p, 'R', inp.palm.R))
      if (meta.grip !== 'R') d.push(shaftOff(p, 'L', inp.palm.L))
    }
    d.sort((a, b) => a - b)
    hp90 = d[Math.floor(d.length * 0.9)]!
    hmax = d[d.length - 1]!
    hpct = (100 * d.filter((x) => x > LINT.handOffFt).length) / d.length
    over(hp90, LINT.handOffFt, `hand off shaft p90 ${hp90.toFixed(2)}ft`)
  }
  const r2 = (x: number) => +x.toFixed(2)
  return {
    clip: clip.name, mask: meta.mask, frames: n, entryFt: r2(entry), exitFt: r2(exit), entryJoint, seamAcc: seam === null ? null : +seam.toFixed(0),
    maxAcc: Object.fromEntries(Object.entries(maxAcc).map(([g, v]) => [g, +v.toFixed(0)])), worstAcc: { ...worst, acc: +worst.acc.toFixed(0) },
    skidMax: skidMax === null ? null : r2(skidMax), skidPct: skidPct === null ? null : +skidPct.toFixed(1), kinks,
    elbowInvPct: +invPct.toFixed(1), elbowSidePct: +sidePct.toFixed(1), elbowFlexDeg: en ? [Math.round((fmin * 180) / Math.PI), Math.round((fmax * 180) / Math.PI)] : [0, 0],
    handOffP90: hp90 === null ? null : r2(hp90), handOffMax: hmax === null ? null : r2(hmax), handOffPct: hpct === null ? null : +hpct.toFixed(1),
    badness: +bad.toFixed(2), flags,
  }
}

/** The neutral the clips blend from: arms and head from the base hold's first sample, feet from the glide's. */
export function neutralOf(hold: LintClip | null, glide: LintClip | null, restOff: Record<string, V3 | [number, number, number]>): Partial<Record<string, V3>> {
  const out: Partial<Record<string, V3>> = {}
  if (hold) {
    const s = poseAt(hold, 0, restOff)
    for (const j of ['hand_L', 'hand_R', 'elbow_L', 'elbow_R', 'head', 'blade']) { out[j] = JOINTS[j]!(s); out['rel:' + j] = sub(JOINTS[j]!(s), s.p.hips!) }
  }
  if (glide) { const s = poseAt(glide, 0, restOff); for (const j of ['foot_L', 'foot_R']) out[j] = JOINTS[j]!(s) }
  return out
}

export function formatLint(rows: LintRow[]): string {
  const L = ['badness  clip                  mask   n   entry/exit ft  acc m/s2 (hand foot head elbow blade)  seam  skid  kinks  elbow inv/side%  hand-off p90/max  flags']
  for (const r of rows) {
    const a = r.maxAcc
    L.push(`${String(r.badness).padStart(6)}  ${r.clip.padEnd(21)} ${r.mask.padEnd(5)} ${String(r.frames).padStart(3)}  ${String(r.entryFt).padStart(4)}/${String(r.exitFt).padEnd(5)}     ${[a.hand, a.foot, a.head, a.elbow, a.blade].map((v) => String(v ?? '-').padStart(4)).join(' ')}          ${String(r.seamAcc ?? '-').padStart(4)}  ${String(r.skidMax ?? '-').padStart(4)}  ${String(r.kinks).padStart(4)}   ${String(r.elbowInvPct).padStart(4)}/${String(r.elbowSidePct).padEnd(5)}      ${String(r.handOffP90 ?? '-').padStart(4)}/${String(r.handOffMax ?? '-').padEnd(5)}   ${r.flags.join('; ')}`)
  }
  return L.join('\n')
}
