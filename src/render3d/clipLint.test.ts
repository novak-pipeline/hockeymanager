import { describe, expect, it } from 'vitest'
import { elbowFlex, lintClip, neutralOf, poseAt, qrot, type LintClip, type V3 } from './clipLint'

const OFF: Record<string, V3> = {
  root: [0, 0, 0], hips: [0, 3, 0], spine: [0, 0.5, 0], chest: [0, 0.6, 0], neck: [0, 0.6, 0], head: [0, 0.4, 0],
  shoulder_L: [0.3, 0.4, 0], upperarm_L: [0.3, 0, 0], forearm_L: [0, -1, 0], hand_L: [0, -0.9, 0],
  shoulder_R: [-0.3, 0.4, 0], upperarm_R: [-0.3, 0, 0], forearm_R: [0, -1, 0], hand_R: [0, -0.9, 0],
  thigh_L: [0.3, 0, 0], shin_L: [0, -1.4, 0], foot_L: [0, -1.3, 0], thigh_R: [-0.3, 0, 0], shin_R: [0, -1.4, 0], foot_R: [0, -1.3, 0],
  stick: [0, 0, 0], stick_blade: [0, 0, 0],
}
const yaw = (a: number): [number, number, number, number] => [0, Math.sin(a / 2), 0, Math.cos(a / 2)]

/** A clip that swings the right upper arm out sideways (about Z) by `ang(i)` over n samples. */
function armClip(n: number, ang: (i: number) => number): LintClip {
  const r = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) r.set([0, 0, Math.sin(ang(i) / 2), Math.cos(ang(i) / 2)], i * 4)
  return { name: 'arm', samples: n, duration: (n - 1) / 30, rot: { upperarm_R: r }, pos: {} }
}

describe('clipLint', () => {
  it('rotates a vector by a quaternion', () => {
    const v = qrot(yaw(Math.PI / 2), [1, 0, 0])
    expect(v[0]).toBeCloseTo(0)
    expect(v[2]).toBeCloseTo(-1)
  })

  it('poses the rest skeleton by its offsets', () => {
    const s = poseAt({ name: 'x', samples: 1, duration: 0, rot: {}, pos: {} }, 0, OFF)
    expect(s.p.head).toEqual([0, 5.1, 0])
    expect(s.p.hand_R![1]).toBeCloseTo(3 + 1.1 + 0.4 - 1.9)
  })

  it('a smooth swing is clean; a snapped one is flagged for acceleration and kinks', () => {
    const meta = { mask: 'upper' as const, hands: 'clip' as const }
    const palm = { L: [0, 0, 0] as V3, R: [0, 0, 0] as V3 }
    const smooth = lintClip({ clip: armClip(31, (i) => 0.4 * Math.sin((i / 30) * Math.PI)), meta, restOff: OFF, palm })
    expect(smooth.flags.filter((f) => f.startsWith('hand'))).toEqual([])
    const snap = lintClip({ clip: armClip(31, (i) => (i % 2 ? 1.2 : -1.2)), meta, restOff: OFF, palm })
    expect(snap.maxAcc.hand!).toBeGreaterThan(120)
    expect(snap.kinks).toBeGreaterThan(0)
    expect(snap.badness).toBeGreaterThan(smooth.badness)
  })

  it('measures entry and exit against the neutral from the hips (upper-body clips)', () => {
    const hold = armClip(2, () => 0)
    const n = neutralOf(hold, null, OFF)
    const r = lintClip({ clip: armClip(11, (i) => i / 10), meta: { mask: 'upper', hands: 'clip' }, restOff: OFF, palm: { L: [0, 0, 0], R: [0, 0, 0] }, neutral: n })
    expect(r.entryFt).toBeCloseTo(0, 2)
    expect(r.exitFt).toBeGreaterThan(0.3)
  })

  it('reads the elbow flex of a forearm bent toward its crease and backwards', () => {
    // the crease is the upper arm's +Z: a turn about -X brings the forearm's far end toward it
    expect(elbowFlex([Math.sin(-0.5), 0, 0, Math.cos(-0.5)])[0]).toBeCloseTo(1, 3)
    expect(elbowFlex([Math.sin(0.3), 0, 0, Math.cos(0.3)])[0]).toBeLessThan(-0.15)
  })
})
