import { describe, expect, it } from 'vitest'
import { blenderToThree, buildTour, glideAt, glideDuration, smootherstep, tourAt, verticalFov, type OfficeShot, type OfficeShotName } from './officeGlide'

const shot = (pos: [number, number, number], target: [number, number, number], fov = 60): OfficeShot => ({ pos, target, fov })
const SHOTS: Record<OfficeShotName, OfficeShot> = {
  window: { pos: [-1.55, 1.66, -2.3], target: [-0.7, 0.75, -8], fov: 70 },
  lounge: { pos: [1.05, 1.5, -0.75], target: [0.85, 0.78, 3], fov: 78 },
  hero: shot([-1.85, 1.62, 2.66], [-0.2, 1.1, -2.3], 64),
  computer: shot([-0.3, 1.22, -0.77], [-0.4, 1.15, -1.77], 46),
  phone: shot([0.13, 1.2, -0.88], [0.59, 0.79, -1.55], 42),
  trophies: shot([-0.35, 1.62, 0.25], [3.4, 1.5, -0.05], 62),
  door: shot([0.55, 1.62, 0.2], [-3.5, 1.3, 0.35], 62),
  board: shot([-1.3, 1.62, -1.6], [-3.5, 1.56, -1.62], 50),
  tv: shot([-1.62, 1.42, 0.55], [-1.62, 1.4, 3], 48),
}

describe('office glides', () => {
  it('maps Blender Z-up to three.js Y-up', () => {
    expect(blenderToThree([1, 2, 3])).toEqual([1, 3, -2])
  })

  it('smootherstep starts and ends at rest', () => {
    expect(smootherstep(0)).toBe(0)
    expect(smootherstep(1)).toBe(1)
    expect(smootherstep(0.5)).toBeCloseTo(0.5)
    const v = (t: number): number => (smootherstep(t + 1e-4) - smootherstep(t)) / 1e-4
    expect(v(0)).toBeLessThan(1e-3)
    expect(v(1 - 1e-4)).toBeLessThan(1e-2)
  })

  it('a glide begins and ends exactly on the shots', () => {
    const a = glideAt(SHOTS.hero, SHOTS.phone, 0)
    const b = glideAt(SHOTS.hero, SHOTS.phone, 1)
    expect(a).toEqual(SHOTS.hero)
    expect(b.pos).toEqual(SHOTS.phone.pos)
    expect(b.target).toEqual(SHOTS.phone.target)
    expect(b.fov).toBe(SHOTS.phone.fov)
  })

  it('bows upward mid-glide and never jumps between frames', () => {
    const mid = glideAt(SHOTS.hero, SHOTS.computer, 0.5)
    const straightY = (SHOTS.hero.pos[1] + SHOTS.computer.pos[1]) / 2
    expect(mid.pos[1]).toBeGreaterThan(straightY)
    let prev = glideAt(SHOTS.hero, SHOTS.door, 0)
    for (let i = 1; i <= 60; i++) {
      const cur = glideAt(SHOTS.hero, SHOTS.door, i / 60)
      const step = Math.hypot(cur.pos[0] - prev.pos[0], cur.pos[1] - prev.pos[1], cur.pos[2] - prev.pos[2])
      expect(step).toBeLessThan(0.15)
      prev = cur
    }
  })

  it('durations stay in a comfortable band', () => {
    for (const a of Object.values(SHOTS)) for (const b of Object.values(SHOTS)) {
      const d = glideDuration(a, b)
      expect(d).toBeGreaterThanOrEqual(1.1)
      expect(d).toBeLessThanOrEqual(2.6)
    }
  })

  it('the tour holds on each shot and returns home', () => {
    const order: OfficeShotName[] = ['hero', 'computer', 'phone', 'trophies', 'door', 'hero']
    const tour = buildTour(SHOTS, order, 1.0)
    expect(tour.segments).toHaveLength(5)
    expect(tourAt(SHOTS, tour, 0.5)).toEqual(SHOTS.hero)
    const s1 = tour.segments[1]!
    expect(tourAt(SHOTS, tour, s1.start - 0.1)).toEqual(SHOTS.computer)
    expect(tourAt(SHOTS, tour, tour.length + 1)).toEqual(SHOTS.hero)
  })

  it('converts horizontal to vertical fov', () => {
    expect(verticalFov(90, 1)).toBeCloseTo(90)
    expect(verticalFov(64, 16 / 9)).toBeCloseTo(38.6, 0)
  })
})
