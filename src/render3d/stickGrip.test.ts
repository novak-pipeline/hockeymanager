import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig, stickQuat } from './athlete'
import { HEEL_ANGLE_MAX, HEEL_ANGLE_MIN, STICK_LEN_FT, StickMesh, propStickGeometry, levelBladeLocal, stickLenFor, stickLook } from './stickMesh'
import { CARRY_DRAW, PUCK_CATCHUP_FTS, carryDraw, puckTrackStep, type PuckTrack } from './math'
import { isLance, type GripSample } from './gripTruth'
import { vt23PuckOnBlade, type VTInput } from './viewerTruth'
import type { ProbeFrame } from './viewerProbe'

describe('the drawn stick (stickMesh.ts)', () => {
  it('keeps the same shaft through a compressed grip as the low arm reaches its limit', () => {
    const rig = new AthleteRig(false, 3, new THREE.MeshBasicMaterial())
    const b = rig.bones
    Object.assign(rig.rideStat, { on: true, kR: 1, kL: 1 })
    rig.gripAxis.L = new THREE.Vector3(0, 1, 0)
    rig.gripAxis.R = new THREE.Vector3(0, 1, 0)
    const heelAt = (gap: number) => {
      b.stick.position.set(0, 0, 3)
      b.stick.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.7)
      b.hand_R.position.copy(b.hand_R.parent!.worldToLocal(new THREE.Vector3(0, 3.8, 0)))
      b.hand_L.position.copy(b.hand_L.parent!.worldToLocal(new THREE.Vector3(gap, 3.8, 0)))
      rig.fitHeldStick()
      return b.stick.position.clone()
    }
    expect(heelAt(0.499).distanceTo(heelAt(0.501))).toBeLessThan(0.01)
    expect(heelAt(0).distanceTo(heelAt(0.001))).toBeLessThan(0.01)
  })

  it('is real-hockey sized with team-neutral looks', () => {
    for (let s = 0; s < 20; s++) {
      expect(stickLenFor(s)).toBeGreaterThan(4.85)
      expect(stickLenFor(s)).toBeLessThan(5.25)
    }
    expect(STICK_LEN_FT * 0.3048).toBeGreaterThan(1.48)
    const shafts = new Set(Array.from({ length: 10 }, (_, s) => stickLook(s).shaft))
    expect(shafts.size).toBeGreaterThanOrEqual(2)
  })

  it('lays the blade level on the ice for any shaft angle in the heel-angle band', () => {
    for (const lean of [0.35, 0.6, 0.8, 1.0, 1.2]) {
      // shaft tilted `lean` rad from vertical toward the blade's azimuth
      const wYy = Math.cos(lean)
      const way = -Math.sin(lean)
      const b = levelBladeLocal(1, 0, wYy, way)
      // world y of the blade = b.x * way + b.y * wYy
      const heel = Math.acos(b.y)
      if (heel > HEEL_ANGLE_MIN + 1e-6 && heel < HEEL_ANGLE_MAX - 1e-6) expect(Math.abs(b.x * way + b.y * wYy)).toBeLessThan(1e-9)
      expect(heel).toBeGreaterThanOrEqual(HEEL_ANGLE_MIN - 1e-9)
      expect(heel).toBeLessThanOrEqual(HEEL_ANGLE_MAX + 1e-9)
    }
  })

  it('keeps both shots upright with the forehand curl beyond puck contact', () => {
    for (const side of [-1, 1]) {
      const bone = new THREE.Bone()
      bone.rotation.z = side * Math.PI / 4
      const stick = new StickMesh(stickLook(0), 5, side === 1 ? 0 : Math.PI)
      bone.add(stick.blade)
      stick.sync(bone, side === -1, new THREE.Vector3(0, 0, 1), null, 0)
      bone.updateMatrixWorld(true)
      const center = stick.bladeCentre(bone, side === -1, new THREE.Vector3())
      const p = stick.blade.geometry.getAttribute('position')
      const points = Array.from({ length: p.count }, (_, i) =>
        new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(stick.blade.matrixWorld))
      expect(Math.min(...points.map(v => v.y))).toBeGreaterThan(-0.00001)
      const contact = points.filter(v => Math.abs(v.x - center.x) < 0.001)
      expect(Math.min(...contact.map(v => v.y))).toBeCloseTo(0, 5)
      expect(Math.max(...contact.map(v => v.y))).toBeCloseTo(0.24, 5)
      expect(Math.max(...contact.map(v => Math.abs(v.z - center.z)))).toBeCloseTo(0.0105, 5)
      expect(points.filter(v => side * v.x > 0.87).every(v => v.z > 0.05)).toBe(true)
    }
  })

  it('keeps the dropped stick flat with its toe curled off the ice', () => {
    const g = propStickGeometry(true)
    g.computeBoundingBox()
    expect(g.boundingBox!.min.y).toBeGreaterThan(-0.05)
    expect(g.boundingBox!.max.y).toBeGreaterThan(0.07)
  })

  it('a code pose twists the shaft so the blade points where the grip wants it', () => {
    const q = stickQuat(new THREE.Quaternion(), { x: -0.4, y: 0.8, z: -0.45 }, { x: 1, y: 0, z: 0.28 }, 0.7)
    const shaft = new THREE.Vector3(0, 1, 0).applyQuaternion(q)
    expect(shaft.angleTo(new THREE.Vector3(-0.4, 0.8, -0.45).normalize())).toBeLessThan(1e-6)
    // the blade's azimuth (stick-local) maps onto the blade direction's component across the shaft
    const a = new THREE.Vector3(Math.cos(0.7), 0, Math.sin(0.7)).applyQuaternion(q)
    const d = new THREE.Vector3(1, 0, 0.28).normalize()
    d.addScaledVector(shaft, -d.dot(shaft)).normalize()
    expect(a.angleTo(d)).toBeLessThan(1e-6)
  })

  it('a skater rig carries the drawn stick; its blade lies on the ice in the carry', () => {
    const rig = new AthleteRig(false, 3, new THREE.MeshBasicMaterial())
    expect(rig.stick).not.toBeNull()
    expect(rig.dims.stickLen).toBeCloseTo(stickLenFor(3))
    const pose = { hipHeight: 2.9, lean: 0.4, torsoYaw: 0, torsoRoll: 0, bodyRoll: 0, stickSway: 0, left: { flex: 0.5, knee: 0.9, ankle: 0.3, abduct: 0.1, splay: 0 }, right: { flex: 0.5, knee: 0.9, ankle: 0.3, abduct: 0.1, splay: 0 } }
    rig.apply(0, 0, 0, pose as never, { mode: 'carry' })
    rig.syncStick(null, 0)
    const b = rig.bladeWorld()!
    expect(b.y).toBeLessThan(0.1)
    // on his forehand (left) side, out in front
    expect(b.x).toBeGreaterThan(0.3)
    expect(b.z).toBeGreaterThan(2)
    expect(new AthleteRig(true, 0, new THREE.MeshBasicMaterial()).stick).toBeNull()
  })
})

describe('the carried puck is drawn to his forehand side (math.carryDraw)', () => {
  it('moves a puck dead ahead across to the forehand, inside the 1 ft drawn-vs-sim bound', () => {
    for (let t = 0; t < 3; t += 0.05) {
      const o = carryDraw('p7', t, 0, 2.3)
      expect(Math.hypot(o.x - 0, o.z - 2.3)).toBeLessThanOrEqual(CARRY_DRAW.maxOff + 1e-9)
      expect(o.x).toBeGreaterThan(0.6)
    }
    // already well out on the forehand side: only the stickhandle sway and the step out
    const o = carryDraw('p7', 0.3, 1.6, 3)
    expect(Math.abs(o.x - 1.6)).toBeLessThanOrEqual(CARRY_DRAW.sway + 1e-9)
  })
  it('rocks side to side (stickhandling)', () => {
    const xs = Array.from({ length: 40 }, (_, i) => carryDraw('p7', i * 0.05, 1.5, 3).x)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.3)
  })
})

describe('a shot leaving the drawn blade merges onto the sim flight (math.puckTrackStep)', () => {
  it('bleeds a sideways offset within ~15 ft of travel, never speeding up more than 3%', () => {
    const dt = 1 / 60
    let s: PuckTrack = { x: 0, z: 3, cx: 0, cz: 0, key: 'p7' }
    let tx = 0
    const v = 80
    let maxRatio = 0
    let at12: number | null = null
    for (let i = 0; i < 40; i++) {
      const px = s.x
      const pz = s.z
      s = puckTrackStep(s, tx, 0, '', dt)
      if (i > 0) maxRatio = Math.max(maxRatio, Math.hypot(s.x - px, s.z - pz) / dt / v)
      if (at12 === null && tx >= 16) at12 = Math.abs(s.z)
      tx += v * dt
    }
    expect(at12!).toBeLessThan(0.25)
    expect(maxRatio).toBeLessThan(1.04 + PUCK_CATCHUP_FTS / v)
  })
})

describe('VT17 lance:a stick straight out ahead reads as the lance in one hand or two', () => {
  const s = (o: Partial<GripSample>): GripSample => ({ bottomOff: 0.15, topY: 3, topFwd: 0.5, bladeAhead: 2.8, bladeSide: 0.2, bladeY: 0.02, bladeFore: 0.1, ...o })
  it('flags the two-handed stick straight out in front (the owner\'s broadcast screenshot)', () => {
    expect(isLance(s({}))).toBe(true)
    expect(isLance(s({ bottomOff: 0.9 }))).toBe(true)
  })
  it('passes the stick across to the forehand side and a blade in close', () => {
    expect(isLance(s({ bladeFore: 1.1, bladeSide: 1.8 }))).toBe(false)
    expect(isLance(s({ bladeAhead: 1.5 }))).toBe(false)
    // older samples without bladeFore: only the one-handed rule
    const { bladeFore: _f, ...older } = s({})
    expect(isLance(older)).toBe(false)
  })
})

describe('VT23 puck on the blade', () => {
  const frame = (i: number, extra: Partial<ProbeFrame>): ProbeFrame => ({
    wall: i / 60, dt: 1 / 60, clock: 100 + i / 60, speed: 1, playing: true, dead: false, w: 1920, h: 1080,
    cam: { x: 0, y: 40, z: -75, fov: 30, preset: 'broadcast' },
    puck: { x: 0, y: 0, z: 0, sx: 800, sy: 450, onScreen: true, simX: 0, simZ: 0 },
    carrier: 'p1', windup: null, goalSeq: null, goalSeqT: null, rigs: [],
    viewer: { phase: 'playing', mode: 'full', replay: false, replayPending: false, ff: false, nudge: 1, shownScore: '0-0' },
    ...extra,
  })
  const input = (frames: ProbeFrame[]): VTInput => ({ frames, geometry: { rinkHalfL: 100, rinkHalfW: 42.5, benchGates: { home: { x: -26, z: 41 }, away: { x: 26, z: 41 } } }, events: [], cues: [], timers: [], goals: [] })
  it('is green when the puck rides the blade and leaves from it', () => {
    const fr = [...Array.from({ length: 20 }, (_, i) => frame(i, { contact: { id: 'p1', kind: 'carry', px: 3 } })), ...Array.from({ length: 10 }, (_, i) => frame(20 + i, { contact: { id: 'p1', kind: 'windup', px: 4 } })), frame(30, { carrier: null })]
    const r = vt23PuckOnBlade(input(fr))
    expect(r.status).toBe('green')
    expect(r.value).toContain('releases 1')
  })
  it('is red when the shot leaves from off the blade (the "kicked in" look)', () => {
    const fr = [...Array.from({ length: 20 }, (_, i) => frame(i, { contact: { id: 'p1', kind: 'carry', px: 3 } })), frame(20, { contact: { id: 'p1', kind: 'windup', px: 60 } }), frame(21, { carrier: null })]
    expect(vt23PuckOnBlade(input(fr)).status).toBe('red')
    const off = Array.from({ length: 20 }, (_, i) => frame(i, { contact: { id: 'p1', kind: 'carry', px: 40 } }))
    expect(vt23PuckOnBlade(input(off)).status).toBe('red')
  })
})
