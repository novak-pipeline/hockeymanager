/**
 * The touches a captured carrier makes on the puck (?mc=1): across and back, never quite the same width or the same
 * beat, with a look-see pause now and then. Only where the blade goes; the hands, forearms and shoulders follow the
 * stick (athlete.ts guideCapture). A stand-in until there is a captured stickhandle.
 */
export const TOUCH = { /** Across, ft, coasting and with a stride under him. */ wide: 0.3, busy: 0.14, /** Forward and back, as a share of it. */ deep: 0.45, minS: 0.2, spanS: 0.22, pause: 0.16 }

export class PuckTouch {
  x = 0
  z = 0
  private n = 0
  private t = 0
  private dur = 0.3
  private side = 1
  private from = { x: 0, z: 0 }
  private to = { x: 0, z: 0 }
  constructor(private readonly seed = 0) {}

  private rnd(k: number): number {
    const h = Math.sin((this.n * 3 + k) * 78.233 + this.seed * 12.9898) * 43758.5453
    return h - Math.floor(h)
  }

  step(dt: number, coasting: boolean): void {
    this.t += dt
    if (this.t >= this.dur) {
      this.t = Math.min(dt, this.t - this.dur)
      this.n++
      const size = (coasting ? TOUCH.wide : TOUCH.busy) * (0.55 + 0.75 * this.rnd(0))
      this.from = this.to
      if (this.rnd(2) < TOUCH.pause) this.dur = 0.3 + 0.2 * this.rnd(1)
      else {
        this.side = -this.side
        this.to = { x: this.side * size, z: (this.rnd(2) - 0.5) * 2 * TOUCH.deep * size }
        this.dur = TOUCH.minS + TOUCH.spanS * this.rnd(1)
      }
    }
    const u = Math.min(1, this.t / this.dur)
    const k = u * u * u * (10 + u * (6 * u - 15))
    this.x = this.from.x + (this.to.x - this.from.x) * k
    this.z = this.from.z + (this.to.z - this.from.z) * k
  }
}
