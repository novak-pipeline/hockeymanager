// What the bench's own small life costs a frame: on and off in turns in one page, the same second each time. Silent.
//   R3D_PORT=5205 node scripts/dev/render3d-harness/bench-cost.mjs [--at=300] [--rounds=12]
// Prints per setting: updateBench (ms a frame, mean and worst 5%), the CPU part of the frame, the whole frame, men posed a frame.
import { chromium } from 'playwright-core'
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-gpu-vsync', '--disable-frame-rate-limit'] })
const page = await b.newPage({ viewport: { width: 1920, height: 1080 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5205}/?hud=0&w=1920&h=1080&seed=4&engine=agent&model=owner&kits=1&cam=broadcast&style=tvBroadcast`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
await page.waitForTimeout(1500)
const out = await page.evaluate(async ({ ats, rounds }) => {
  const R = window.__r3d, T = performance.now.bind(performance)
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  let c = T()
  performance.now = () => c // (the game's clock at a true 60 frames a second, however fast this runs)
  const gl = R.renderer.getContext(), px = new Uint8Array(4)
  let ub = 0, posed = 0
  const u = R.updateBench.bind(R); R.updateBench = (...a) => { const t = T(); u(...a); ub += T() - t }
  const p = R.poseBench.bind(R); R.poseBench = (...a) => { posed++; p(...a) }
  const res = []
  for (const at of ats) {
    const got = { on: [], off: [] }
    for (let r = 0; r <= rounds; r++) for (const k of r % 2 ? ['on', 'off'] : ['off', 'on']) {
      R.benchLife = k === 'on'
      R.seekFraction(at / window.__duration); R.setSpeed(1); R.play()
      for (let i = 0; i < 20; i++) R.animLoop((c += 1000 / 60))
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
      for (let i = 0; i < 60; i++) {
        ub = 0; posed = 0
        const t0 = T(); R.animLoop((c += 1000 / 60)); const t1 = T()
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t2 = T()
        if (r) got[k].push([ub, t1 - t0, t2 - t0, posed])
      }
      await new Promise((q) => setTimeout(q, 5))
    }
    const seen = R.benchFigs().filter((q) => q.rig.visible).length
    for (const k of ['off', 'on']) {
      const col = (i) => got[k].map((g) => g[i]).sort((x, y) => x - y), mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
      const m = col(0)
      res.push(`at ${at} (${seen} in the picture) ${k.padEnd(3)} bench ${mean(m).toFixed(3)} worst5% ${m[Math.floor(m.length * 0.95)].toFixed(2)}  cpu ${col(1)[col(1).length >> 1].toFixed(2)}  frame ${col(2)[col(2).length >> 1].toFixed(2)}  posed ${mean(col(3)).toFixed(2)}`)
    }
  }
  return res
}, { ats: f('at', '304,309,275').split(',').map(Number), rounds: Number(f('rounds', 12)) })
console.log(out.join('\n'))
await b.close()
