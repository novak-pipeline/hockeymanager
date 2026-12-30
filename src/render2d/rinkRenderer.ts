/**
 * PixiJS 2D rink renderer (build step #4 — "this proves it's fun").
 *
 * Strictly a VIEW: it is handed a `MatchTimeline` (built from the engine's
 * GameStream) and does nothing but draw it. It owns a Pixi Application, a render
 * loop driven by a wall-clock playback position, and the sprites for skaters,
 * goalies and the puck. It computes no outcomes — that rule is the keystone.
 */
import { HatNight } from './hats'
import { drawHats } from './hats2d'
import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js'
// Electron's CSP forbids unsafe-eval; this side-effect import swaps Pixi's
// eval-based shader/uniform codegen for no-eval polyfills. Must load before any
// renderer is created.
import 'pixi.js/unsafe-eval'
import { RINK_ASPECT, type XY } from '@domain'
import type { MatchTimeline } from './timeline'
import type { MatchRenderer, MatchView, RinkColors, PlayerLabels } from './rendererContract'

export type { MatchRenderer, MatchView, RinkColors, PlayerLabels } from './rendererContract'
import { layoutLabels, type LabelRequest } from './labelLayout'

const ICE = 0xf2f6fb
const LINE_RED = 0xd33b3b
const LINE_BLUE = 0x2f6fd8
const PUCK = 0x111418
const SKATER_R = 12
const GOALIE_R = 14
const PUCK_R = 5

export class RinkRenderer implements MatchRenderer {
  private readonly app: Application
  private readonly world = new Container()
  private readonly rink = new Graphics()
  private readonly homeSprites: Graphics[] = []
  private readonly awaySprites: Graphics[] = []
  private homeGoalie = new Graphics()
  private awayGoalie = new Graphics()
  private puck = new Graphics()
  private carrierRing = new Graphics()
  private hatsDown = new Graphics()
  private hatsUp = new Graphics()
  private hatNight: HatNight | null = null

  // One Text label per skater slot + goalies (reused across frames, never allocated per-frame)
  private readonly homeLabels: Text[] = []
  private readonly awayLabels: Text[] = []
  private homeGalLabel: Text | null = null
  private awayGalLabel: Text | null = null

  private timeline: MatchTimeline | null = null
  private shootoutFrom = Infinity
  private colors: RinkColors = { home: 0x4aa3ff, away: 0xff6b6b }
  private labels: PlayerLabels = {}
  private clockPos = 0 // absolute seconds into the game
  private playing = false
  private speed = 1
  private listener: ((v: MatchView) => void) | null = null

  private px = { w: 0, h: 0, ox: 0, oy: 0 }

  private constructor(app: Application) {
    this.app = app
  }

  static async create(parent: HTMLElement, colors?: RinkColors): Promise<RinkRenderer> {
    const app = new Application()
    const w = parent.clientWidth || 900
    await app.init({
      width: w,
      height: Math.round(w / RINK_ASPECT),
      background: 0x0c1016,
      antialias: true,
      preference: 'webgl',
      resolution: window.devicePixelRatio || 1,
      autoDensity: true
    })
    parent.appendChild(app.canvas)
    const r = new RinkRenderer(app)
    if (colors) r.colors = colors
    r.world.addChild(r.rink)
    app.stage.addChild(r.world)
    r.computeMetrics()
    r.drawRink()
    r.app.ticker.add(r.tick)
    return r
  }

  private computeMetrics(): void {
    const pad = 14
    // app.screen is already in CSS px (autoDensity). Dividing renderer.width by
    // devicePixelRatio AGAIN drew the rink at 1/DPR size — 67% of the viewport,
    // left-aligned, on a 150%-scaled Windows display (F-20).
    const W = this.app.screen.width
    const H = this.app.screen.height
    let w = W - pad * 2
    let h = w / RINK_ASPECT
    if (h > H - pad * 2) {
      h = H - pad * 2
      w = h * RINK_ASPECT
    }
    this.px = { w, h, ox: (W - w) / 2, oy: (H - h) / 2 }
  }

  /** Normalized [-1,1] → pixel. */
  private mx(x: number): number {
    return this.px.ox + ((x + 1) / 2) * this.px.w
  }
  private my(y: number): number {
    return this.px.oy + ((y + 1) / 2) * this.px.h
  }

  private drawRink(): void {
    const g = this.rink
    g.clear()
    const { ox, oy, w, h } = this.px
    const radius = Math.min(w, h) * 0.12
    g.roundRect(ox, oy, w, h, radius).fill(ICE).stroke({ color: 0x9fb0c3, width: 2 })

    // Center red line + center circle.
    g.moveTo(this.mx(0), oy).lineTo(this.mx(0), oy + h).stroke({ color: LINE_RED, width: 3 })
    g.circle(this.mx(0), this.my(0), h * 0.11).stroke({ color: LINE_BLUE, width: 2 })

    // Blue lines (±0.25 of half-length).
    for (const bx of [-0.25, 0.25]) {
      g.moveTo(this.mx(bx), oy).lineTo(this.mx(bx), oy + h).stroke({ color: LINE_BLUE, width: 3 })
    }

    // Goal lines + creases + nets near each end (±0.89).
    for (const sign of [-1, 1]) {
      const gx = this.mx(sign * 0.89)
      g.moveTo(gx, oy + h * 0.06).lineTo(gx, oy + h * 0.94).stroke({ color: LINE_RED, width: 2 })
      // crease
      g.circle(gx, this.my(0), h * 0.07).fill({ color: LINE_BLUE, alpha: 0.18 })
      // net
      const nw = w * 0.018
      g.rect(gx - (sign < 0 ? 0 : nw), this.my(0) - h * 0.05, nw, h * 0.1)
        .fill({ color: 0xced8e4, alpha: 0.9 })
        .stroke({ color: 0x6c7989, width: 1 })
    }

    // Faceoff dots in each zone.
    for (const fx of [-0.6, -0.2, 0.2, 0.6]) {
      for (const fy of [-0.55, 0.55]) {
        g.circle(this.mx(fx), this.my(fy), 3).fill(LINE_RED)
      }
    }
  }

  private makeDisc(color: number, r: number, stroke = 0x0c1016): Graphics {
    const g = new Graphics()
    g.circle(0, 0, r).fill(color).stroke({ color: stroke, width: 2 })
    return g
  }

  private makeLabel(): Text {
    const style = new TextStyle({
      fontFamily: 'Arial, sans-serif',
      fontSize: 11,
      fontWeight: 'bold',
      fill: '#ffffff',
      stroke: { color: '#000000', width: 3 },
      align: 'center',
      dropShadow: {
        alpha: 0.8,
        angle: Math.PI / 4,
        blur: 2,
        color: '#000000',
        distance: 1,
      },
    })
    const t = new Text({ text: '', style })
    t.anchor.set(0.5, 1) // bottom-center anchored so label sits just above the disc
    t.visible = false
    return t
  }

  private setLabelText(label: Text, id: string | null): void {
    if (!id) { label.visible = false; return }
    const info = this.labels[id]
    if (!info) { label.visible = false; return }
    label.text = (info.number !== undefined ? `${info.number} ${info.lastName}` : info.lastName) + (info.letter ? ` (${info.letter})` : '')
    label.visible = true
  }

  load(timeline: MatchTimeline, colors?: RinkColors, labels?: PlayerLabels): void {
    if (colors) this.colors = colors
    if (labels) this.labels = labels
    this.timeline = timeline
    this.shootoutFrom = timeline.stream.find(e => e.type === 'shootoutStart')?.playT ?? Infinity
    this.clockPos = 0
    this.playing = false

    // Tear down any previous sprites and labels.
    for (const s of [...this.homeSprites, ...this.awaySprites]) s.destroy()
    this.homeSprites.length = 0
    this.awaySprites.length = 0
    for (const s of [this.homeGoalie, this.awayGoalie, this.puck, this.carrierRing, this.hatsDown, this.hatsUp]) s.destroy()
    for (const l of [...this.homeLabels, ...this.awayLabels]) l.destroy()
    this.homeLabels.length = 0
    this.awayLabels.length = 0
    if (this.homeGalLabel) { this.homeGalLabel.destroy(); this.homeGalLabel = null }
    if (this.awayGalLabel) { this.awayGalLabel.destroy(); this.awayGalLabel = null }

    this.hatsDown = new Graphics()
    this.world.addChild(this.hatsDown)
    this.carrierRing = new Graphics()
    this.carrierRing.circle(0, 0, SKATER_R + 4).stroke({ color: 0xffd24a, width: 3 })
    this.world.addChild(this.carrierRing)

    // Up to 6 skaters per side (5v5 EV, 5v4/4v5 PP/PK, 3v3 OT, 6-skater pull).
    for (let i = 0; i < 6; i++) {
      const hs = this.makeDisc(this.colors.home, SKATER_R)
      const as = this.makeDisc(this.colors.away, SKATER_R)
      this.homeSprites.push(hs)
      this.awaySprites.push(as)
      this.world.addChild(hs, as)

      const hl = this.makeLabel()
      const al = this.makeLabel()
      this.homeLabels.push(hl)
      this.awayLabels.push(al)
      this.world.addChild(hl, al)
    }
    this.homeGoalie = this.makeDisc(this.colors.home, GOALIE_R, 0xffffff)
    this.awayGoalie = this.makeDisc(this.colors.away, GOALIE_R, 0xffffff)
    this.puck = this.makeDisc(PUCK, PUCK_R, 0x000000)
    this.world.addChild(this.homeGoalie, this.awayGoalie, this.puck)

    this.homeGalLabel = this.makeLabel()
    this.awayGalLabel = this.makeLabel()
    this.world.addChild(this.homeGalLabel, this.awayGalLabel)

    this.hatsUp = new Graphics()
    this.world.addChild(this.hatsUp)
    this.hatNight = new HatNight(timeline.stream, timeline.isHome, (t) => {
      const s = timeline.sampleAt(t)
      return s ? [...s.home, ...s.away, s.homeGoalie, s.awayGoalie].map((m) => ({ x: m.x * 100, z: m.y * 42.5 })) : []
    })

    this.renderAt(0)
    this.emit()
  }

  private place(g: Graphics, p: XY): void {
    g.position.set(this.mx(p.x), this.my(p.y))
  }

  private placeLabel(label: Text, sprite: Graphics, offsetY = SKATER_R + 2): void {
    label.position.set(sprite.position.x, sprite.position.y - offsetY)
  }

  private renderAt(absT: number): void {
    const tl = this.timeline
    if (!tl) return
    const snap = tl.sampleAt(absT)
    if (!snap) return
    for (let i = 0; i < this.homeSprites.length; i++) {
      if (snap.home[i]) {
        this.homeSprites[i].visible = true
        this.place(this.homeSprites[i], snap.home[i])
        const hl = this.homeLabels[i]
        if (hl) {
          this.setLabelText(hl, snap.homeIds?.[i] ?? null)
          if (hl.visible) this.placeLabel(hl, this.homeSprites[i])
        }
      } else {
        this.homeSprites[i].visible = false
        const hl = this.homeLabels[i]
        if (hl) hl.visible = false
      }
      if (snap.away[i]) {
        this.awaySprites[i].visible = true
        this.place(this.awaySprites[i], snap.away[i])
        const al = this.awayLabels[i]
        if (al) {
          this.setLabelText(al, snap.awayIds?.[i] ?? null)
          if (al.visible) this.placeLabel(al, this.awaySprites[i])
        }
      } else {
        this.awaySprites[i].visible = false
        const al = this.awayLabels[i]
        if (al) al.visible = false
      }
    }
    drawHats(this.hatNight, absT, [this.colors.home, this.colors.away], this.hatsDown, this.hatsUp, { x: (n) => this.mx(n), y: (n) => this.my(n), ft: this.px.w / 200 })
    // The bench is outside the flat rink. Hide its goalie and label together.
    this.homeGoalie.visible = absT < this.shootoutFrom || Math.abs(snap.homeGoalie.y) <= 1
    this.awayGoalie.visible = absT < this.shootoutFrom || Math.abs(snap.awayGoalie.y) <= 1
    this.place(this.homeGoalie, snap.homeGoalie)
    this.place(this.awayGoalie, snap.awayGoalie)
    this.place(this.puck, snap.puck)
    this.carrierRing.position.copyFrom(this.puck.position)
    this.carrierRing.visible = snap.carrier !== null

    // Goalie labels
    if (this.homeGalLabel) {
      this.setLabelText(this.homeGalLabel, this.homeGoalie.visible ? snap.homeGoalieId ?? null : null)
      if (this.homeGalLabel.visible) this.placeLabel(this.homeGalLabel, this.homeGoalie, GOALIE_R + 2)
    }
    if (this.awayGalLabel) {
      this.setLabelText(this.awayGalLabel, this.awayGoalie.visible ? snap.awayGoalieId ?? null : null)
      if (this.awayGalLabel.visible) this.placeLabel(this.awayGalLabel, this.awayGoalie, GOALIE_R + 2)
    }
    this.deconflictLabels(snap)
  }

  /**
   * Names used to overprint at faceoffs and scrums ("PcCrosby",
   * "GoncalvesRobertson", F-21). Every visible label asks for its spot above
   * the disc; the shared layout pass (labelLayout.ts) gives the carrier first
   * pick, moves a clashing label up, below its disc or sideways, and hides it
   * when there's no free spot this frame.
   */
  private deconflictLabels(snap: { carrier: string | null; homeIds?: ReadonlyArray<string | undefined>; awayIds?: ReadonlyArray<string | undefined> }): void {
    const entries: Array<{ label: Text; key: string; below: number; pri: number }> = []
    const px = this.puck.position.x
    const py = this.puck.position.y
    const add = (label: Text | null | undefined, key: string, id: string | undefined | null, discR: number, goalie: boolean): void => {
      if (!label || !label.visible) return
      const d = Math.hypot(label.position.x - px, label.position.y - py)
      const pri = id && id === snap.carrier ? 100 : goalie ? 20 : 10 - d / 1000
      entries.push({ label, key, below: 2 * (discR + 2), pri })
    }
    this.homeLabels.forEach((l, i) => add(l, `h${i}`, snap.homeIds?.[i], SKATER_R, false))
    this.awayLabels.forEach((l, i) => add(l, `a${i}`, snap.awayIds?.[i], SKATER_R, false))
    add(this.homeGalLabel, 'hg', null, GOALIE_R, true)
    add(this.awayGalLabel, 'ag', null, GOALIE_R, true)
    const reqs: LabelRequest[] = entries.map((e) => {
      const w = e.label.width
      const h = e.label.height
      return {
        key: e.key, x: e.label.position.x, y: e.label.position.y, w, h, priority: e.pri,
        alternatives: [
          { dx: 0, dy: e.below + h }, // below the disc
          { dx: 0, dy: -(h + 1) },
          { dx: -(w / 2 + e.below / 2 + 1), dy: e.below / 2 + h / 2 }, // beside it
          { dx: w / 2 + e.below / 2 + 1, dy: e.below / 2 + h / 2 },
        ],
      }
    })
    const placed = new Map(layoutLabels(reqs, { w: this.app.screen.width, h: this.app.screen.height }).map((p) => [p.key, p]))
    for (const e of entries) {
      const p = placed.get(e.key)
      if (!p) {
        e.label.visible = false
        continue
      }
      e.label.position.set(p.left + p.w / 2, p.top + p.h)
    }
  }

  private tick = (): void => {
    if (!this.playing || !this.timeline) return
    const dtSec = this.app.ticker.deltaMS / 1000
    this.clockPos += dtSec * this.speed
    if (this.clockPos >= this.timeline.duration) {
      this.clockPos = this.timeline.duration
      this.playing = false
    }
    this.renderAt(this.clockPos)
    this.emit()
  }

  private emit(): void {
    if (!this.listener || !this.timeline) return
    const score = this.timeline.scoreAt(this.clockPos)
    const clock = this.timeline.displayClockAt(this.clockPos)
    const ended = this.clockPos >= this.timeline.duration
    this.listener({
      period: clock.period,
      clock: clock.text,
      homeScore: ended ? this.timeline.homeFinal : score.home,
      awayScore: ended ? this.timeline.awayFinal : score.away,
      playing: this.playing,
      progress: this.timeline.duration > 0 ? this.clockPos / this.timeline.duration : 0,
      ended
    })
  }

  onUpdate(cb: (v: MatchView) => void): void {
    this.listener = cb
    this.emit()
  }

  play(): void {
    if (!this.timeline) return
    if (this.clockPos >= this.timeline.duration) this.clockPos = 0
    this.playing = true
    this.emit()
  }

  pause(): void {
    this.playing = false
    this.emit()
  }

  toggle(): void {
    this.playing ? this.pause() : this.play()
  }

  setSpeed(x: number): void {
    this.speed = x
  }

  seekFraction(f: number): void {
    if (!this.timeline) return
    this.clockPos = Math.max(0, Math.min(1, f)) * this.timeline.duration
    this.renderAt(this.clockPos)
    this.emit()
  }

  /**
   * Broadcast package (BroadcastProjector): where a player is on screen right
   * now, in CSS px relative to the host element — for world-anchored overlays
   * like the on-ice goal tag. Not part of the frozen MatchRenderer contract.
   */
  projectPlayer(playerId: string): { x: number; y: number } | null {
    if (!this.timeline) return null
    const s = this.timeline.sampleAt(this.clockPos)
    if (!s) return null
    let at: { x: number; y: number } | null = null
    const hi = s.homeIds?.indexOf(playerId as never) ?? -1
    if (hi >= 0) at = s.home[hi] ?? null
    const ai = at ? -1 : s.awayIds?.indexOf(playerId as never) ?? -1
    if (ai >= 0) at = s.away[ai] ?? null
    if (!at && s.homeGoalieId === playerId) at = s.homeGoalie
    if (!at && s.awayGoalieId === playerId) at = s.awayGoalie
    if (!at) return null
    return { x: this.mx(at.x), y: this.my(at.y) }
  }

  resize(): void {
    const parent = this.app.canvas.parentElement
    if (!parent) return
    const w = parent.clientWidth || 900
    this.app.renderer.resize(w, Math.round(w / RINK_ASPECT))
    this.computeMetrics()
    this.drawRink()
    this.renderAt(this.clockPos)
  }

  /** Draw or not (an inline clip scrolled away): while off the ticker stops and nothing is drawn. */
  setRunning(on: boolean): void {
    if (on) this.app.ticker.start()
    else this.app.ticker.stop()
  }

  /** The picture at the current clock, read back as an image (a clip's poster frame). */
  snapshot(mime = 'image/jpeg', quality = 0.82): Promise<string> {
    this.renderAt(this.clockPos)
    this.app.render()
    const canvas = this.app.canvas
    // captured now (same task as the draw), encoded off the main thread
    return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(URL.createObjectURL(b)) : fail(new Error('no picture'))), mime, quality))
  }

  destroy(): void {
    this.app.ticker.remove(this.tick)
    this.app.destroy(true, { children: true })
  }
}
