import { describe, expect, it } from 'vitest'
import { boardsRoom } from '../rinkShape'
import { ENDZONE } from './directorCams'
import { FIXED_STAND } from './broadcast'
import { projectNdc } from './project'
import { REPLAY_CAM } from './replay'
import { aheadOfHim, lowByTheGate, overTheShooters, roundTheBowl } from './showMoves'

/** Floor of the stands `o` ft outside the boards (arena.ts: two rows at the glass, the lower bowl, the upper one). */
const floorAt = (o: number): number => (o < 1.4 ? 0 : o < 3.8 ? 1.1 : o < 7.6 ? 2.3 : o < 56.6 ? 5.75 + 1.25 * Math.floor((o - 9) / 2.8) : o < 73 ? 38 : 40.9 + 1.9 * Math.floor((o - 73) / 2.9))
/** A man on his feet with a bedsheet over his head (ft over his floor). */
const SIGN_FT = 9.5

describe('a lens and the people in the stands', () => {
  it('no standing fan or raised sign comes between a high end view and the play', () => {
    for (const lens of [ENDZONE, REPLAY_CAM.endZoneHigh]) {
      const back = lens.x - 100
      expect(lens.y - floorAt(back)).toBeGreaterThan(SIGN_FT + 6)
      for (let o = 1.5; o < back - 1; o += 0.25) {
        // (the sight line over the sign: where it comes down to the ice, ft inside the boards; the goal line is at 11)
        const top = floorAt(o) + SIGN_FT
        const lands = (lens.y * (back - o)) / (lens.y - top) - back
        expect(lands, `over a sign ${o} ft back`).toBeLessThan(4)
      }
    }
  })

  it('the wide camera is over the heads under it, and every other lens of a goal or a save is on the ice side of the glass', () => {
    expect(FIXED_STAND.y - floorAt(-FIXED_STAND.z - 42.5)).toBeGreaterThan(SIGN_FT)
    for (const k of ['rail', 'behindNet', 'shooterSide'] as const) expect(boardsRoom(REPLAY_CAM[k].x, REPLAY_CAM[k].z)).toBeGreaterThan(0)
  })
})

describe('the moves for a dark house', () => {
  const lap = (s: number): { x: number; z: number } => ({ x: 76 * Math.cos(s * 0.36), z: 32 * Math.sin(s * 0.36) })

  it('round the bowl: clear of anybody on his feet under it, centre ice in the middle of the picture', () => {
    for (const side of [1, -1] as const) for (let u = 0; u <= 1; u += 0.05) {
      const p = roundTheBowl(side)(0, u)
      expect(p.py - floorAt(-boardsRoom(p.px, p.pz))).toBeGreaterThan(SIGN_FT)
      expect(Math.abs(projectNdc(p, 16 / 9, 0, 0, 0).x)).toBeLessThan(0.2)
    }
  })

  it('over the shooters: the net and both circles in the picture, the blue line out of it, the lens on the ice', () => {
    for (const end of [1, -1] as const) for (const u of [0, 0.5, 1]) {
      const p = overTheShooters(end)(0, u)
      expect(boardsRoom(p.px, p.pz)).toBeGreaterThan(3)
      for (const [x, z] of [[89, 0], [69, 22], [69, -22], [60, 0]] as const) {
        const n = projectNdc(p, 16 / 9, end * x, 3, z)
        expect(n.front).toBe(true)
        expect(Math.abs(n.x), `${x},${z}`).toBeLessThan(0.95)
      }
      const blue = projectNdc(p, 16 / 9, end * 25, 0, 0)
      expect(blue.front && Math.abs(blue.x) < 1).toBe(false)
    }
  })

  it('low by the gate: over the ice, the gate in the picture', () => {
    for (const x of [-20, 20]) for (const by of [1, -1] as const) for (const u of [0, 0.5, 1]) {
      const p = lowByTheGate({ x, z: 42 }, by)(0, u)
      expect(boardsRoom(p.px, p.pz)).toBeGreaterThan(3)
      expect(Math.abs(projectNdc(p, 16 / 9, x, 4, 42).x)).toBeLessThan(0.5)
    }
  })

  it('ahead of him: he stays whole in the picture all the way round, the lens on the ice and never jumping', () => {
    const cam = aheadOfHim(lap)
    let last = cam(0, 0)
    for (let s = 0; s < 17; s += 1 / 30) {
      const p = cam(s, s / 17)
      const him = lap(s)
      expect(boardsRoom(p.px, p.pz)).toBeGreaterThan(2)
      for (const y of [0.2, 6.2]) expect(Math.abs(projectNdc(p, 16 / 9, him.x, y, him.z).y)).toBeLessThan(1)
      expect(Math.hypot(p.px - him.x, p.pz - him.z)).toBeGreaterThan(9)
      expect(Math.hypot(p.px - last.px, p.pz - last.pz)).toBeLessThan(1.4)
      last = p
    }
  })
})
