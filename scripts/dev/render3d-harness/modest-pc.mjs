// What a modest PC makes of the match at each quality step: the page's processor slowed (Chrome's own throttling: the page only, not the
// thread that talks to the card), and the card's own time at 1920x1080, times how much weaker the card is. The steps take turns. Silent.
//   R3D_PORT=5204 node scripts/dev/render3d-harness/modest-pc.mjs [--slow=1,2,3,4] [--card=5] [--at=82,1100] [--rounds=2] [--frames=20] [--views=wide,close]
// The card's time still holds what it waits for the processor, so it is the most the card can need, not what it needs.
// Per step: middle and slowest tenth, ms a picture. Steady 60 needs both the processor and the card under 16.7.
import { chromium } from 'playwright-core'
import { execSync } from 'node:child_process'
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const slow = f('slow', '1,2,3,4').split(',').map(Number), ats = f('at', '82,1100').split(',').map(Number), rounds = +f('rounds', 2), frames = +f('frames', 20), card = +f('card', 5)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1940,1180', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-gpu-vsync', '--disable-frame-rate-limit'] })
const pages = [], names = ['High', 'Medium', '(auto, step 2)', 'Low']
for (let q = 0; q < 4; q++) {
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); p.on('pageerror', (e) => console.log('page error', String(e)))
  await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5204}/?hud=0&w=1920&h=1080&seed=3&engine=agent&model=owner&kits=1&cam=broadcast&style=tvBroadcast`)
  await p.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 }); await p.waitForTimeout(1200)
  await p.evaluate((q) => { const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; if (q) R.setQuality(q); window.__clock = 1000 }, q)
  pages.push({ p, cdp: await p.context().newCDPSession(p) })
}
const at = (P, t, close) => P.p.evaluate(({ t, close }) => {
  const R = window.__r3d, C = R.camera, own = Object.getPrototypeOf(R).updateCamera
  R.updateCamera = !close ? own : () => { const m = R.allPoses().filter((q) => q.rig.visible && q.mode === 'play' && !q.rig.goalie).sort((a, c) => Math.abs(a.worldX.pos) - Math.abs(c.worldX.pos))[0], x = m.worldX.pos, z = m.worldZ.pos; C.position.set(x + 9, 5.5, z + 9); C.up.set(0, 1, 0); C.fov = 40; C.lookAt(x, 3.5, z); C.updateProjectionMatrix(); C.updateMatrixWorld() }
  R.seekFraction(t / window.__duration); R.setSpeed(1); R.play(); for (let i = 0; i < 30; i++) R.animLoop((window.__clock += 1000 / 60))
}, { t, close })
const run = (P, n) => P.p.evaluate(async (n) => {
  const R = window.__r3d, gl = R.renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), px = new Uint8Array(4), cpu = [], gpu = []
  for (let i = 0; i < n; i++) {
    const q = ext && gl.createQuery(); if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q)
    const t = performance.now(); R.animLoop((window.__clock += 1000 / 60)); cpu.push(performance.now() - t)
    if (q) gl.endQuery(ext.TIME_ELAPSED_EXT)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
    if (q) { for (let k = 0; k < 50 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); k++) await new Promise((r) => setTimeout(r, 0)); if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && !gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q) }
  }
  return { cpu: cpu.slice(5), gpu: gpu.slice(5) }
}, n)
const s = (a, u) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * u))] : NaN), two = (a, k = 1) => `${(s(a, 0.5) * k).toFixed(1)} / ${(s(a, 0.9) * k).toFixed(1)}`
const clocks = []
for (const close of f('views', 'wide,close').split(',').map((v) => v === 'close')) {
  const got = pages.map(() => ({ gpu: [], cpu: Object.fromEntries(slow.map((x) => [x, []])) }))
  for (const t of ats) {
    for (const P of pages) await at(P, t, close)
    for (let r = 0; r < rounds; r++) for (const x of slow) for (let k = 0; k < 4; k++) {
      const i = (k + r) % 4
      await pages[i].cdp.send('Emulation.setCPUThrottlingRate', { rate: x })
      const o = await run(pages[i], frames)
      await pages[i].cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
      got[i].cpu[x].push(...o.cpu)
      // (the card's clock runs on while it waits for a slowed processor to send the next draw: only the unslowed turns count)
      if (x === Math.min(...slow)) got[i].gpu.push(...o.gpu)
    }
    try { clocks.push(execSync('nvidia-smi --query-gpu=clocks.gr,utilization.gpu --format=csv,noheader').toString().trim()) } catch {}
  }
  console.log(`\n${close ? 'close' : 'wide'}: ms a picture, middle / slowest tenth`)
  got.forEach((g, i) => console.log(`${names[i].padEnd(15)} ${slow.map((x) => `processor ${x}x slower ${two(g.cpu[x])}`).join('   ')}   card here ${two(g.gpu)}, ${card}x weaker ${two(g.gpu, card)}`))
}
console.log('\nthe card while measuring:', clocks.join(' | '))
await b.close()
