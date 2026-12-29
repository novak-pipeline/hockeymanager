/**
 * The scenes after a game on the men the renderer draws: sticks and gloves gone from the first picture to the last, each man's body put
 * on him after everything else has posed him, the Cup in the hands that have it. The renderer keeps moving the men; this only dresses them.
 */
import * as THREE from 'three'
import type { AthleteRig } from '../athlete'
import { bareHands } from '../fightPose'
import { holdHands } from '../fightGear'
import type { Fingers } from '../officialHands'
import type { ShowPart } from '../pregame/stage'
import { AS_HE_PLAYS, Heads } from './heads'
import { wear, type Spot } from './man'
import type { Now, PropAt, Side } from './part'
import type { V3 } from './man'
import { Falling, theAward, theCup, theTable } from './props'

/** What this needs of a drawn man (rink3dRenderer.ts PlayerPose). */
export interface DrawnMan { rig: AthleteRig; playerId: string | null; angle: number; vx: number; vz: number; stridePhase: number }
export interface AfterLook { /** The club's colours, for the carpet and the paper. */ colours: number[]; /** Paper falls from this second on (none = none), for so long. */ paper?: { from: number; over: number }; seed: number }

/** One of each thing a show brings onto the ice, only to have the driver build what draws them ahead of time (rink3dRenderer.ts, warmAfterShow). */
export function showProps(): THREE.Group {
  const g = new THREE.Group()
  g.add(new Falling([0xffffff], 1, 0, 1).group, theCup(), theAward(), theTable(0x223344), flashCard())
  return g
}
const flashCard = (): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> => new THREE.Mesh(new THREE.PlaneGeometry(60, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide }))

const NO_STICK = 1e-4
export class OnIce {
  readonly group = new THREE.Group()
  private readonly bare = new Set<AthleteRig>()
  private cup: THREE.Group | null = null
  private award: THREE.Group | null = null
  private table: THREE.Group | null = null
  private falling: Falling | null = null
  private readonly heads: Heads
  private flash: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null
  constructor(private readonly look: AfterLook) {
    this.heads = new Heads(look.colours)
    if (look.paper) { this.falling = new Falling(look.colours, look.seed, look.paper.from, look.paper.over); this.group.add(this.falling.group) }
  }

  private strip(rig: AthleteRig): void {
    if (!this.bare.has(rig)) { this.bare.add(rig); bareHands(rig, true) }
    // (every frame: the frame before this put his stick back in his hands)
    rig.bones.stick.scale.setScalar(NO_STICK)
    rig.bones.stick_blade.scale.setScalar(NO_STICK)
  }
  private readonly put = (g: THREE.Group, p: PropAt): void => { g.visible = true; g.position.set(p.p[0], p.p[1], p.p[2]); g.rotation.set(p.tilt, p.yaw, 0, 'YXZ') }

  /** Every man of the stretch at `s` seconds into it, and `all` seconds into the whole. */
  frame(part: ShowPart, s: number, all: number, men: readonly DrawnMan[], beatOf: (m: DrawnMan) => number, where: (id: string) => Spot | null = () => null): void {
    this.falling?.at(all)
    const act = part.act
    if (!act) return
    const drawn = new Map<string, DrawnMan>()
    for (const m of men) if (m.playerId && m.rig.visible && !m.rig.goalie) drawn.set(m.playerId, m)
    const sides: Side[] = ['home', 'away']
    const at = (id: string): Spot | null => {
      const m = drawn.get(id)
      if (m) return { x: m.rig.root.position.x, z: m.rig.root.position.z, yaw: m.angle }
      for (const k of sides) if (part[k].goalie === id) return act.goalie?.[k]?.(s).at ?? null
      // (out of the picture he is not drawn, but the man beside him who is in it has his hand all the same)
      return where(id)
    }
    for (const [id, m] of drawn) {
      this.strip(m.rig)
      const me: Now = { ...at(id)!, v: Math.hypot(m.vx, m.vz), beat: beatOf(m) }
      const body = act.body(id, s, me, at)
      const hand = (h: 'L' | 'R'): Fingers => body[h].hand ?? body.hands?.[h] ?? (body.point === h ? 'point' : body.fists ? 'fist' : 'soft')
      holdHands(m.rig, hand('L'), hand('R'))
      this.heads.wear(m.rig, id, act.head?.(id) ?? AS_HE_PLAYS)
      wear(m.rig, body)
    }
    const p = act.props?.(s, at) ?? {}
    this.burst(p.flash)
    if (p.cup) { if (!this.cup) this.group.add((this.cup = theCup())); this.put(this.cup, p.cup) } else if (this.cup) this.cup.visible = false
    if (p.award) { if (!this.award) this.group.add((this.award = theAward())); this.put(this.award, p.award) } else if (this.award) this.award.visible = false
    if (p.table) { if (!this.table) this.group.add((this.table = theTable(this.look.colours[0] ?? 0x223344))); this.put(this.table, { p: [p.table.x, 0, p.table.z], yaw: p.table.yaw, tilt: 0 }) } else if (this.table) this.table.visible = false
  }

  /** A flash goes off beside the lens: the picture is white for the blink of it. */
  private burst(f: { p: V3; k: number } | undefined): void {
    if (!f || f.k <= 0.01) { if (this.flash) this.flash.visible = false; return }
    if (!this.flash) {
      this.flash = flashCard()
      this.flash.renderOrder = 999
      this.flash.frustumCulled = false
      this.group.add(this.flash)
    }
    this.flash.visible = true
    this.flash.position.set(...f.p)
    this.flash.material.opacity = 0.5 * f.k
  }

  /** Everything back as it was. */
  end(): void {
    this.heads.end()
    for (const rig of this.bare) { rig.posed('L', null); rig.posed('R', null); bareHands(rig, false); rig.bones.stick.scale.setScalar(1); rig.bones.stick_blade.scale.setScalar(1) }
    this.bare.clear()
    this.falling?.dispose()
    const mats = new Set<THREE.Material>()
    for (const g of [this.cup, this.award, this.table, this.flash]) g?.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); mats.add(o.material as THREE.Material) } })
    for (const m of mats) m.dispose()
    this.group.removeFromParent()
  }
}
