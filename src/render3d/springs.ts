/** A critically damped follow: [value, rate]. (After D. Holden, Spring-It-On, MIT; footLock.ts followSpring without THREE.) */
export type Spring = [number, number]
/**
 * `most` caps how hard it is pushed (value per s²): a goal that steps far away starts him moving over a few frames, as a
 * body does, instead of at full force in one. It binds at the start only: a critically damped spring brakes at a
 * seventh of its first push, so a cap over that never makes it overshoot.
 */
export function followStep(s: Spring, goal: number, halflife: number, dt: number, most = Infinity): void {
  if (dt <= 0) return
  const v0 = s[1]
  const x0 = s[0]
  const y = (4 * Math.LN2) / Math.max(1e-5, halflife) / 2
  const j0 = s[0] - goal
  const j1 = s[1] + j0 * y
  const e = Math.exp(-y * dt)
  s[0] = e * (j0 + j1 * dt) + goal
  s[1] = e * (s[1] - j1 * y * dt)
  const push = (s[1] - v0) / dt
  if (Math.abs(push) > most) {
    s[1] = v0 + Math.sign(push) * most * dt
    s[0] = x0 + ((v0 + s[1]) / 2) * dt
  }
}
