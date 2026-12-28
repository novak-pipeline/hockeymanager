import { describe, expect, it } from 'vitest'
import { atOnce, openingSteps, planClose, planOpening, planTight, ReplayCamera, seesEndBoards } from './replay'
import { projectNdc } from './project'
import { inTheWay } from './clearLine'
import { postsAtLens, rinkOutline, stationsAlong } from '../rinkShape'

describe('replay camera — package angles', () => {
  it('auto keeps the two-angle main replay (the rail, then behind the net)', () => {
    const c = new ReplayCamera(100, 1)
    expect(c.angleAt(96)).toBe('rail')
    expect(c.angleAt(99)).toBe('behindNet')
  })

  it('the rail opening is a picture of the ice: its top edge stays in the far boards and glass, wherever the puck is', () => {
    for (const net of [1, -1] as const) for (const railSide of [1, -1] as const) for (const x of [15, 40, 70, 95]) for (const z of [-38, -15, 0, 20, 38]) {
      if (z * railSide > 25) continue // (the renderer stands it on the other wall then)
      const c = new ReplayCamera(100, net, { railSide })
      const puck = { x: net * x, y: 0.2, z }
      const p = c.step(0, 97, 16 / 9, puck)
      const n = projectNdc(p, 16 / 9, puck.x, puck.y, puck.z)
      expect(n.front && Math.abs(n.x) < 0.95 && Math.abs(n.y) < 0.95).toBe(true)
      // the middle of the top edge, where it meets the far boards, is no higher than the seats just over the glass
      const g = Math.hypot(p.lx - p.px, p.lz - p.pz)
      const up = Math.atan2(p.ly - p.py, g) + (p.fov * Math.PI) / 360
      const far = Math.min(100 / Math.max(1e-6, Math.abs(p.lx - p.px) / g) + 60, 84.5 / Math.max(1e-6, Math.abs(p.lz - p.pz) / g))
      expect(p.py + Math.tan(up) * Math.min(far, 150)).toBeLessThan(20)
    }
  })

  it('the shooter\'s side stands low in the corner on his side and keeps the puck in frame', () => {
    for (const side of [1, -1] as const) {
      const c = new ReplayCamera(100, 1, { mode: 'shooterSide', side })
      const puck = { x: 80, y: 0.2, z: side * 10 }
      let pose = c.step(0, 99, 16 / 9, puck)
      expect(c.cut).toBe(true)
      expect(Math.sign(pose.pz)).toBe(side)
      expect(pose.px).toBeGreaterThan(60)
      for (let i = 0; i < 30; i++) pose = c.step(1 / 60, 99 + i / 60, 16 / 9, puck)
      const n = projectNdc(pose, 16 / 9, puck.x, puck.y, puck.z)
      expect(n.front).toBe(true)
      expect(Math.abs(n.x)).toBeLessThan(1)
      expect(Math.abs(n.y)).toBeLessThan(1)
    }
  })

  it('tight locks off near the man and follows him without cutting', () => {
    const c = new ReplayCamera(50, 1, { mode: 'tight' })
    let pose = c.step(0, 48, 16 / 9, { x: 20, y: 3, z: -30 })
    const stand = { x: pose.px, z: pose.pz }
    expect(Math.hypot(stand.x - 20, stand.z + 30)).toBeLessThan(40)
    for (let i = 1; i < 60; i++) {
      pose = c.step(1 / 60, 48 + i / 60, 16 / 9, { x: 20 + i * 0.2, y: 3, z: -30 })
      expect(c.cut).toBe(false)
    }
    expect(pose.px).toBe(stand.x)
    expect(pose.pz).toBe(stand.z)
  })

  it('behind the net: no glass post near the lens is ever in the picture', () => {
    const posts = stationsAlong(rinkOutline(100, 42.5, 28, 14), 8, 2)
    for (const net of [1, -1] as const) {
      const c = new ReplayCamera(100, net, { mode: 'behindNet' })
      const pose = c.step(0, 99, 16 / 9, { x: net * 70, y: 0.2, z: 5 })
      // the lens is inside the glass: no post or pane seam within 14 ft is in the picture (outside, the seams the glass
      // shader draws cannot be taken away one by one as the posts were)
      expect(Math.abs(pose.px)).toBeLessThan(100)
      for (const p of posts) {
        if (Math.hypot(p.x - pose.px, p.z - pose.pz) < 14) {
          const n = projectNdc(pose, 16 / 9, p.x, 7, p.z)
          expect(n.front && Math.abs(n.x) < 1).toBe(false)
        }
      }
    }
    // every other camera keeps every post
    expect(postsAtLens(posts, { x: 0, y: 40, z: -97 })).toEqual([])
    expect(postsAtLens(posts, { x: 76, y: 7.5, z: 39 })).toEqual([])
  })

  it('behind the net: the goalie is whole in the picture through the shot, never a head stuck up at the bottom', () => {
    for (const net of [1, -1] as const) for (const x0 of [45, 58, 68]) for (const z0 of [-14, 0, 14]) {
      const puckAt = (u: number): { x: number; y: number; z: number } => { const k = Math.max(0, Math.min(1, (u - 99.3) / 0.7)); return { x: net * (x0 + (89 - x0) * k), y: 0.1, z: z0 * (1 - k) } }
      const c = new ReplayCamera(100, net, { mode: 'behindNet', tape: (u) => ({ puck: puckAt(u) }), from: 98.5, to: 100 })
      for (let i = 0; i <= 45; i++) {
        const t = 98.5 + i / 30
        const puck = puckAt(t)
        // (the renderer tells it where the puck will be, 0.15 and 0.3 s on)
        const p = c.step(1 / 30, t, 16 / 9, puck, [puckAt(t + 0.15), puckAt(t + 0.3)])
        const [head, feet] = [5.2, 0.9].map((y) => projectNdc(p, 16 / 9, net * 86, y, 0)) as [ReturnType<typeof projectNdc>, ReturnType<typeof projectNdc>]
        if (Math.abs(head.x) < 0.95 && head.y > -1) expect(feet.y, `from ${x0},${z0} at ${t.toFixed(2)}`).toBeGreaterThan(-1)
        const q = projectNdc(p, 16 / 9, puck.x, 0.1, puck.z)
        expect(Math.abs(q.y)).toBeLessThan(1)
      }
    }
  })

  it('behind the net: the boards it stands behind never come into a corner, and the net stays in the picture', () => {
    // the check itself: swung right round, they do
    expect(seesEndBoards({ px: 101.5, py: 6.5, pz: 0, lx: 90, ly: 1.5, lz: 25, fov: 40 }, 16 / 9)).toBe(true)
    for (const aspect of [16 / 9, 2.35]) for (const net of [1, -1] as const) for (const side of [1, -1]) for (const flight of [0.6, 0.25]) {
      // a hard shot across from the boards, dead in the net at the goal
      const puckAt = (t: number): { x: number; y: number; z: number } => { const k = Math.max(0, Math.min(1, (t - 100 + flight) / flight)); return { x: net * (62 + 28 * k), y: 0.3, z: side * (34 - 33 * k) } }
      const c = new ReplayCamera(100, net, { mode: 'behindNet', tape: (t) => ({ puck: puckAt(t) }), from: 98.6, to: 101.1 })
      for (let i = 0; i <= 150; i++) {
        const t = 98.6 + i / 60
        const puck = puckAt(t)
        const p = c.step(i ? 1 / 60 : 0, t, aspect, puck, [puck, puck])
        expect(seesEndBoards(p, aspect)).toBe(false)
        // (it stops on the net: it used to swing up to ten feet past it and come back)
        expect(-side * p.lz).toBeLessThan(1)
        // (settled on it a third of a second after the puck is in)
        if (t > 100.35) {
          const n = projectNdc(p, aspect, net * 89, 2, 0)
          expect(n.front && Math.abs(n.x) < 1 && Math.abs(n.y) < 1).toBe(true)
        }
      }
    }
  })

  it('the build-up opens close on the man with the puck: him and the puck in the picture, a third of its height, and the same place every time', () => {
    for (const net of [1, -1] as const) {
      const at = (t: number): { puck: { x: number; z: number }; men: { x: number; z: number }[] } => {
        const k = t - 96.8
        const him = { x: net * (30 + 14 * k), z: -12 + 3 * k }
        return { puck: { x: him.x + net * 3, z: him.z }, men: [him, { x: net * 60, z: 14 }, { x: net * 74, z: 5 }] }
      }
      const open = planOpening(at, 100, net, 1.4, 16 / 9, 3.2)
      expect(open.opening).toBe('close')
      expect(planOpening(at, 100, net, 1.4, 16 / 9, 3.2)).toEqual(open)
      // (a step a picture before the cut, or begun there and finished at the cut: the same plan)
      const steps = openingSteps(at, 100, net, 1.4, 16 / 9, 3.2)
      for (let i = 0; i < 5; i++) expect(steps.next().done).toBe(false)
      expect(atOnce(steps)).toEqual(open)
      const c = new ReplayCamera(100, net, { opening: open.opening, finishS: 1.4, ...(open.closeStand ? { closeStand: open.closeStand } : {}) })
      let tall = 0
      let n = 0
      for (let t = 96.8; t < 98.6; t += 1 / 30) {
        const s = at(t)
        const him = s.men[0]!
        const p = c.step(1 / 30, t, 16 / 9, { ...s.puck, y: 0.1 }, [at(t + 0.15).puck, at(t + 0.3).puck])
        for (const q of [projectNdc(p, 16 / 9, s.puck.x, 0.1, s.puck.z), projectNdc(p, 16 / 9, him.x, 3, him.z)]) expect(q.front && Math.abs(q.x) < 0.95 && Math.abs(q.y) < 0.95).toBe(true)
        tall += (projectNdc(p, 16 / 9, him.x, 6, him.z).y - projectNdc(p, 16 / 9, him.x, 0, him.z).y) / 2
        n++
      }
      expect(tall / n).toBeGreaterThan(0.3)
    }
  })

  it('no close opening when the man with the puck is behind a wall of men from every side', () => {
    const him = { x: 40, z: 0 }
    const ring = Array.from({ length: 16 }, (_, i) => ({ x: 40 + 5 * Math.cos((i * Math.PI) / 8), z: 5 * Math.sin((i * Math.PI) / 8) }))
    const at = (): { puck: { x: number; z: number }; men: { x: number; z: number }[] } => ({ puck: { x: 41, z: 0 }, men: [him, ...ring] })
    expect(planClose(at, 100, 1, 1.4)!.seen).toBeLessThan(0.8)
    expect(planOpening(at, 100, 1, 1.4).opening).not.toBe('close')
  })
})

describe('a stick foul, close', () => {
  it('has nobody in front of the man who does it, a mate close beside him neither', () => {
    const him = { x: 0, z: 0 }, by = { x: 6, z: 0 }
    for (const mate of [{ x: 6.5, z: -3 }, { x: 5, z: 3.5 }]) {
      const c = planTight(() => ({ him, men: [by, mate], by }), 10)!
      expect(inTheWay(c, by, [mate], 1)).toBeLessThan(0.15)
    }
  })
  it('is seen from beside the two men, never along the stick, and nearer than a hit', () => {
    for (const x of [-60, 0, 45]) for (let a = 0; a < 360; a += 30) {
      const him = { x, z: 5 }
      const by = { x: x + 5 * Math.cos((a * Math.PI) / 180), z: 5 + 5 * Math.sin((a * Math.PI) / 180) }
      const c = planTight(() => ({ him, men: [by], by }), 10)!
      const d = Math.hypot(c.x - him.x, c.z - him.z)
      const along = Math.abs((by.x - him.x) * (c.x - him.x) + (by.z - him.z) * (c.z - him.z)) / (5 * d)
      expect(along, `${x} ${a}`).toBeLessThan(0.75) // (over 41 degrees off the line between them)
      const fov = (near: boolean): number => new ReplayCamera(10, 1, { mode: 'tight', tightStand: c, near }).step(0, 9, 16 / 9, { ...him, y: 3 }).fov
      expect(fov(true)).toBeLessThan(fov(false) * 0.8)
      // (a man of 6 ft 9 on his skates, helmet and all: whole in the picture, whichever of the two he is)
      const pose = new ReplayCamera(10, 1, { mode: 'tight', tightStand: c, near: true }).step(0, 9, 16 / 9, { ...him, y: 3 })
      for (const m of [him, by]) {
        expect(projectNdc(pose, 16 / 9, m.x, 7.2, m.z).y, `head ${x} ${a}`).toBeLessThan(0.97)
        expect(projectNdc(pose, 16 / 9, m.x, 0, m.z).y, `skates ${x} ${a}`).toBeGreaterThan(-1)
      }
    }
  })
})
