/** A critically damped follow: [value, rate]. (After D. Holden, Spring-It-On, MIT; footLock.ts followSpring without THREE.) */
export type Spring = [number, number]
export function followStep(s: Spring, goal: number, halflife: number, dt: number): void {
  const y = (4 * Math.LN2) / Math.max(1e-5, halflife) / 2
  const j0 = s[0] - goal
  const j1 = s[1] + j0 * y
  const e = Math.exp(-y * dt)
  s[0] = e * (j0 + j1 * dt) + goal
  s[1] = e * (s[1] - j1 * y * dt)
}
