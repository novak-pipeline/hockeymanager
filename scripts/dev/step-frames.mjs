/**
 * step-frames.mjs: exact film frames on Playwright's stepped page clock. The clock itself fires animation frames only at whole multiples of 16 ms, so a film
 * at 60 pictures a second jumps two steps about every 24th picture. Here each picture gets one animation frame, with a time stamp exactly 1/fps after the last.
 *
 *   const step = await stepFrames(page, 60)   // after page.clock is paused
 *   await step()                              // one picture on
 *   await step.off()                          // back to the clock's own frames
 */
export async function stepFrames(page, fps) {
  await page.evaluate(() => {
    let queue = new Map(), id = 1e9, t0 = null
    const ask = window.requestAnimationFrame, cancel = window.cancelAnimationFrame
    window.__framesOff = () => { window.requestAnimationFrame = ask; window.cancelAnimationFrame = cancel; for (const f of queue.values()) ask.call(window, f) }
    window.requestAnimationFrame = (f) => { queue.set(++id, f); return id }
    window.cancelAnimationFrame = (n) => { if (!queue.delete(n)) cancel.call(window, n) }
    window.__frames = (ms) => {
      t0 ??= performance.now() - ms
      const now = queue
      queue = new Map()
      for (const [n, f] of now) { now.delete(n); try { f(t0 + ms) } catch (e) { console.error(e) } }
    }
  })
  let n = 0
  const at = (k) => Math.round((k * 1000) / fps)
  const step = async () => {
    n++
    await page.clock.runFor(at(n) - at(n - 1))
    await page.evaluate((ms) => window.__frames(ms), (n * 1000) / fps)
  }
  step.off = () => page.evaluate(() => window.__framesOff())
  return step
}
