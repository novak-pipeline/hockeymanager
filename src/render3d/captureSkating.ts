/** Whole-body skating clock. Phase zero is the left recovery, independent of stick side. */
import { CLIPS } from './animCatalog'

export const CUT = { entry: 0, stop: 42 / 30, push: 58 / 30, end: 74 / 30 }

export class CaptureSkating {
  phase = 0
  name = ''
  time = 0
  bank = 0
  private speed = 0
  private cooldown = 0

  step(speed: number, forward: number, turn: number, dt: number, mirrored: boolean): void {
    const accel = dt > 0 ? (speed - this.speed) / dt : 0
    this.speed = speed
    this.cooldown = Math.max(0, this.cooldown - dt)
    this.bank = 0
    const rate = Math.abs(turn)
    const side = (turn > 0) !== mirrored
    let next = ''
    if (dt <= 0) {
      this.name = ''
      this.phase = this.cooldown = 0
      return
    }
    if ((this.name === 'mc_turnA' || this.name === 'mc_turnB') &&
        this.time + dt < (this.name === 'mc_turnA' ? CUT.end : 78 / 30)) {
      this.time += dt
      return
    }
    if (!this.cooldown && speed > 7 && accel < -32) {
      next = 'mc_turnA'
      this.time = CUT.stop - 7 / 30
      this.cooldown = 1.6
    } else if (!this.cooldown && rate > 2.8 && speed > 6 && forward > 0 && side) {
      next = 'mc_turnB'
      this.time = 32 / 30
      this.cooldown = 2
    } else if (forward < -0.6 * speed && speed >= 2.56 && speed <= 4) {
      next = 'mc_back_loop'
    } else if (forward > 0.45 * speed && rate > 0.52 && speed >= 13.2 && speed <= 26.25) {
      const deep = speed > 19
      next = (deep ? 'mc_xstop' : 'mc_xover') + (side ? '_mirror' : '_loop')
      // Correct only the difference from the recorded bank, before rig mirroring.
      const correction = Math.atan(speed * rate / 32.17) - (deep ? 0.57 : 0.46)
      this.bank = (side ? -1 : 1) * Math.max(-0.18, Math.min(0.18, correction))
    } else if (forward > 0.7 * speed && speed >= 9.76 && speed <= 15.25 && accel > -4) {
      next = 'mc_stride_loop'
    } else if (speed < 2.56 || (forward > -0.5 * speed && Math.abs(accel) < 20 && rate < 2.8)) {
      // No push in the glide. The two runners coast at the sim's actual speed.
      next = 'mc_glide'
    }
    this.name = next
    const clip = CLIPS[next]
    if (!clip?.loop) return
    const cadence = clip.groundSpeed ? speed / clip.groundSpeed : 1
    const circle = next.startsWith('mc_x')
    const frames = circle ? (next.startsWith('mc_xstop') ? 45 : 50)
      : next === 'mc_stride_loop' ? 77 : next === 'mc_back_loop' ? 66 : 17
    // Keep the leg clock running underneath a coast without accelerating the glide.
    this.phase = (this.phase + dt * cadence * 30 / (next === 'mc_glide' ? 77 : frames)) % 1
    const left = circle ? (next.startsWith('mc_xstop') ? 41 / 45 : 30 / 50)
      : next === 'mc_stride_loop' ? 33 / 77 : 0
    const swap = mirrored !== (circle && side)
    this.time = next === 'mc_glide' ? (this.time + dt) % (17 / 30)
      : ((this.phase + left + (swap ? 0.5 : 0)) % 1) * frames / 30
  }
}
