/**
 * VT28 / rubric lines 12 and 14 (owner, 2026-11-04: "the way they hold the
 * stick and hunch over still looks bad"; "arms / stick bending in ways they
 * shouldnt"): the posed procedural skater stands and holds his stick like a
 * hockey player, measured on the bones (postureTruth.ts), and the detector
 * reads a hunch / cane / broken arm off probe frames.
 */
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from './athlete'
import { skaterPose, advanceStridePhase } from './pose'
import { gripBend, oneHot, type GripState } from './gripState'
import { carryDraw } from './math'
import { measurePosture, twistAbout, type PostureSample } from './postureTruth'
import { VT28, vt28Posture, type VTInput } from './viewerTruth'
import type { ProbeFrame, ProbePosture } from './viewerProbe'

function skate(grip: GripState, speed: number): PostureSample[] {
  const rig = new AthleteRig(false, 3, new THREE.MeshBasicMaterial())
  let phase = 0
  const out: PostureSample[] = []
  for (let i = 0; i < 120; i++) {
    phase = advanceStridePhase(phase, speed, 1 / 60)
    const w = oneHot(grip)
    const puck = grip === 'carry' ? carryDraw('p1', i / 60, 0.3, 2.3) : null
    rig.apply(0, 0, 0, skaterPose(phase, speed, 0), { mode: 'carry' }, null, { w, bend: gripBend(w), free: 1, armSwing: Math.sin(phase), puck })
    rig.syncStick(null, 0)
    if (i >= 30) out.push(measurePosture(rig)!)
  }
  return out
}

describe('the posed skater (postureTruth)', () => {
  for (const grip of ['carry', 'relaxed', 'ready'] as GripState[]) {
    for (const speed of [0.2, 0.8]) {
      it(`${grip} at speed ${speed}: torso 25-48°, head up, a real lie, no cane, hands on the stick`, () => {
        for (const s of skate(grip, speed)) {
          expect(s.torso).toBeGreaterThan(25)
          expect(s.torso).toBeLessThan(48)
          expect(s.head).toBeLessThan(25)
          expect(s.shaft).toBeGreaterThan(30)
          expect(s.shaft).toBeLessThan(62)
          expect(s.bladeAhead).toBeGreaterThan(1)
          expect(s.bladeAhead).toBeLessThan(3.6)
          expect(s.topOverHip).toBeLessThan(1)
          expect(s.noStick).toBe(false)
          expect(s.palmOffTop).toBeLessThan(0.17)
          expect(s.palmOffLow).toBeLessThan(0.17)
          expect(s.elbowBack).toBe(false)
          expect(s.hipOverKnee).toBeGreaterThan(0.5)
        }
      })
    }
  }

  it('twistAbout reads the roll about an axis, not the swing', () => {
    const ax = new THREE.Vector3(0, -1, 0)
    expect(twistAbout(new THREE.Quaternion().setFromAxisAngle(ax, 0.5), ax)).toBeCloseTo((0.5 * 180) / Math.PI, 3)
    expect(twistAbout(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.9), ax)).toBeLessThan(1e-6)
  })
})

describe('VT28 posture, stick and arms', () => {
  const good: ProbePosture = { torso: 38, head: 12, knee: 100, kneeAvg: 115, hok: 1.2, shaft: 46, ahead: 2.4, bladeY: 0.02, topHip: 0.3, noStick: false, elbowBack: false, wrist: 20, twist: 30, palmTop: 0.02, palmLow: 0.05, stickLen: 5, busy: false }
  const frames = (p: Partial<ProbePosture>, carrying = true): ProbeFrame[] =>
    Array.from({ length: 50 }, (_, i) => ({
      wall: i / 60, dt: 1 / 60, clock: 100 + i / 60, speed: 1, playing: true, dead: false, w: 1920, h: 1080,
      cam: { x: 0, y: 40, z: -80, fov: 30, preset: 'broadcast' },
      puck: { x: 0, y: 0, z: 0, sx: 0, sy: 0, onScreen: true, simX: 0, simZ: 0 }, carrier: 'a1', windup: null, goalSeq: null, goalSeqT: null,
      rigs: [{ team: 'home', goalie: false, id: 'a1', mode: 'play', visible: true, x: 0, z: 0, sx: 960, sy: 540, onScreen: true, simX: 0, simZ: 0, boneW: 0, grip: { lance: false, oneHand: false, bladeY: 0.02, carrying, swing: false, state: carrying ? 'carry' : 'relaxed' }, posture: { ...good, ...p } }],
    })) as ProbeFrame[]
  const run = (fr: ProbeFrame[]) => vt28Posture({ frames: fr, geometry: { rinkHalfL: 100, rinkHalfW: 42.5, benchGates: { home: { x: 0, z: 0 }, away: { x: 0, z: 0 } } }, events: [], cues: [], timers: [], goals: [] } as VTInput)

  it('is green on a skater down over his stick', () => expect(run(frames({})).status).toBe('green'))
  it('is red on the hunch (folded at the waist, head by the knees)', () => expect(run(frames({ torso: 72, head: 55 })).status).toBe('red'))
  it('is red on the cane (shaft vertical by the skates)', () => expect(run(frames({ shaft: VT28.caneDeg + 8 })).status).toBe('red'))
  it('is red with no stick in hand, for a non-carrier too', () => expect(run(frames({ noStick: true }, false)).status).toBe('red'))
  it('is red on an elbow bent backward, a candy-wrapper twist, a palm off the shaft, a stretching stick', () => {
    expect(run(frames({ elbowBack: true })).status).toBe('red')
    expect(run(frames({ twist: 150 })).status).toBe('red')
    expect(run(frames({ palmLow: 0.5 })).status).toBe('red')
    const fr = frames({})
    fr[10]!.rigs[0]!.posture!.stickLen = 5.4
    expect(run(fr).status).toBe('red')
  })
})
