import { describe, expect, it } from 'vitest'
import { contactOf, moveFor, SHOT_MOVES, shotAt, shotPose, spanOf, tipFor, type ShotMove } from './shotMoves'
import { swingPose } from './swingPose'

const ALL = Object.keys(SHOT_MOVES) as Array<Exclude<ShotMove, 'slap'>>
const run = (k: ShotMove) => { const [a, b] = spanOf(k); return Array.from({ length: Math.round((b - a) * 240) - 1 }, (_, i) => a + (i + 1) / 240).map((u) => ({ u, p: shotPose(k, u)! })) }

describe('the shots as whole-body moves', () => {
  it('has all of him at the release, the blade on the puck, and nothing of him at the ends', () => {
    for (const k of ALL) {
      const r = run(k), p = shotPose(k, 0)!
      expect(r[0]!.p.w, k).toBeLessThan(0.02)
      expect(r.at(-1)!.p.w, k).toBeLessThan(0.02)
      expect(p.w, k).toBe(1)
      expect(p.ice, k).toBe(1)
      expect(Math.hypot(...p.at), k).toBeLessThan(1e-6)
    }
  })
  it('keeps the blade on the ice before the release unless it is a one-timer', () => {
    for (const k of ALL) for (const { u, p } of run(k)) if (u < 0 && !contactOf(k).lifted) expect(p.ice, `${k} ${u}`).toBe(1)
  })
  it('jams stay down over the puck with the blade low', () => {
    for (const k of ['jam_dig', 'jam_shove'] as const) for (const { u, p } of run(k)) if (u > -0.1 && u < 0.36) {
      expect(p.hip[1]!, `${k} ${u}`).toBeLessThan(2.4)
      expect(p.shaft[1]!, `${k} ${u}`).toBeLessThan(-0.45)
    }
  })
  it('loads behind the release and finishes at the net, long enough to see', () => {
    // (a jam has no such finish: it is held down at the crease, above)
    for (const k of ALL.filter((x) => !/^(jam|tip)/.test(x))) {
      const r = run(k)
      expect(Math.min(...r.filter((x) => x.u < 0).map((x) => x.p.hip[2]!)), k).toBeLessThan(shotPose(k, 0)!.hip[2]!)
      const held = r.filter((x) => x.u > 0.05 && x.p.shaft[2]! > 0.8 && x.p.w > 0.9)
      expect(held.length / 240, k).toBeGreaterThan(0.2)
    }
  })
  it('moves without a jump and never sits on the ice', () => {
    for (const k of ALL) {
      const r = run(k)
      for (let i = 1; i < r.length; i++) for (const c of ['hip', 'trunk', 'back', 'front', 'hand', 'shaft'] as const) r[i]!.p[c].forEach((v, j) => expect(Math.abs(v - r[i - 1]!.p[c][j]!), `${k} ${c} ${r[i]!.u}`).toBeLessThan(0.1))
      expect(Math.min(...r.map((x) => x.p.hip[1]!)), k).toBeGreaterThan(2)
    }
  })
  it('leaves the slap shot as it is', () => {
    for (const u of [-0.4, -0.1, 0, 0.3]) { const { at, ...p } = shotPose('slap', u)!; expect(p).toEqual(swingPose(u)); expect(at).toEqual([0, 0]) }
  })
  it('gives a man a favourite he does not always use, the same on every replay', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 40; i++) {
      const n = new Map<string, number>()
      for (let t = 0; t < 60; t++) { const m = moveFor('shot_wrist', 'p' + i, t * 7.25)!; expect(moveFor('shot_wrist', 'p' + i, t * 7.25)).toBe(m); n.set(m, (n.get(m) ?? 0) + 1) }
      const top = [...n].sort((a, b) => b[1] - a[1])[0]!
      seen.add(top[0])
      expect(top[1] / 60).toBeGreaterThan(0.35)
      expect(n.size).toBeGreaterThan(1)
    }
    expect(seen.size).toBe(3)
    expect(moveFor('shot_onetimer_knee', 'a', 1)).toBeNull()
    expect(moveFor('pass', 'a', 1)).toBeNull()
  })
  it('a tip has the blade down in the lane before the puck and leaves it there as it goes by', () => {
    for (const k of ['tip_lane', 'tip_sweep'] as const) for (const { u, p } of run(k)) if (u > -0.06 && u < 0.05) {
      expect(p.w, `${k} ${u}`).toBe(1)
      expect(p.ice, `${k} ${u}`).toBe(1)
      expect(Math.hypot(...p.at), `${k} ${u}`).toBeLessThan(0.45)
    }
    expect(tipFor('p1', 3, -2)).toBeNull()
    expect(new Set(Array.from({ length: 20 }, (_, i) => tipFor('p' + i, 3, 1)))).toEqual(new Set(['tip_lane', 'tip_sweep']))
  })
  it('a load that has to wait for the puck starts from nothing as he gets it, and has him whole at the release', () => {
    for (const k of ALL) {
      expect(shotPose(k, -0.25, 0, -0.25)?.w ?? 0, k).toBeLessThan(1e-6)
      expect(shotPose(k, 0, 0, -0.25)!.w, k).toBe(1)
    }
  })
  it('picks the nearest release', () => {
    const l = [{ t: 10, move: 'snap_quick' as const }, { t: 10.8, move: 'slap' as const }]
    expect(shotAt(l, 10.05)!.move).toBe('snap_quick')
    expect(shotAt(l, 10.7)!.move).toBe('slap')
    expect(shotAt(l, 20)).toBeNull()
  })
})
