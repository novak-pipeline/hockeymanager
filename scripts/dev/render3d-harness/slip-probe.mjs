// Do the skates hold the ice? Sideways speed of the blade itself (the point under the boot, not the ankle) for every skater in live
// play, on a fixed clock, the old layers beside the core: all skates on the ice, the pushing one, the gliding one, and men standing.
//   R3D_PORT=5202 node scripts/dev/render3d-harness/slip-probe.mjs [--seed=3] [--at=79,230,2175,4107] [--secs=12] [--core=0,1] [--q=]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const opt = (k, d) => process.argv.slice(2).find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
for (const core of opt('core', '0,1').split(',')) {
  const page = await b.newPage({ viewport: { width: 640, height: 360 } })
  await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&arena=0&w=640&h=360&seed=${opt('seed', 3)}&engine=agent&model=owner&core=${core}&${opt('q', '')}`)
  await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
  await page.waitForTimeout(1500)
  const r = await page.evaluate(({ at, secs }) => {
    const R = window.__r3d, was = new Map(), G = {}, dt = 1 / 60
    R.renderer.setAnimationLoop(null); R.composer.render = () => {}; R.adaptQuality = () => {}
    let now = 1000
    const add = (k, v) => (G[k] ??= []).push(v)
    for (const a of at) {
      R.seekFraction((a - 2) / window.__duration); R.setSpeed(1); R.play(); was.clear()
      for (let i = 0; i < 120; i++) R.animLoop((now += 1000 / 60))
      for (let k = 0; k < secs * 60; k++) {
        R.animLoop((now += 1000 / 60))
        for (const m of [...R.homePoses, ...R.awayPoses]) {
          if (!m.playerId || !m.rig.visible || m.rig.goalie || m.mode !== 'play') { was.delete(m); continue }
          const speed = Math.hypot(m.vx, m.vz), legs = R.coreShare(m) > 0.5 ? R.core.men.get(m.rig)?.legs : null, now2 = {}
          for (const h of ['L', 'R']) {
            const e = m.rig.bones[`foot_${h}`].matrixWorld.elements, s = m.rig.dims.skate
            const p = (z) => [e[12] - e[4] * s + e[8] * z, e[13] - e[5] * s + e[9] * z, e[14] - e[6] * s + e[10] * z]
            const mid = p(0.15), l = Math.hypot(e[8], e[10]) || 1, hx = e[8] / l, hz = e[10] / l, id = m.playerId
            now2[h] = { mid, hx, hz, id }
            const o = was.get(m)?.[h]
            // on the ice: the middle of the blade within an inch of it, both frames
            if (!o || o.id !== id || mid[1] > 0.09 || o.mid[1] > 0.09) continue
            const vx = (mid[0] - o.mid[0]) / dt, vz = (mid[2] - o.mid[2]) / dt, side = Math.abs(vx * -hz + vz * hx)
            const u = legs?.[h].u ?? -1, stop = legs ? R.core.men.get(m.rig).stop[0] > 0.3 : null
            if (speed < 1.5) { add('standing', side); continue }
            add('moving', side); if (!stop) add('no stop', side)
            if (legs) add(stop ? 'stop' : u >= 0 ? `push ${legs[h].kind}` : R.core.read(m.rig).move === 'carve' ? 'carve' : 'glide', side)
          }
          was.set(m, now2)
        }
      }
    }
    return Object.entries(G).map(([k, v]) => { v.sort((x, y) => x - y); const q = (f) => v[Math.floor(v.length * f)].toFixed(2), over = (t) => ((100 * v.filter((x) => x > t).length) / v.length).toFixed(1); return `${k.padEnd(12)} n ${String(v.length).padStart(6)}  p50 ${q(0.5)}  p90 ${q(0.9)}  p99 ${q(0.99)} ft/s   over .5: ${over(0.5)}%  1: ${over(1)}%  3: ${over(3)}%` })
  }, { at: opt('at', '79,230,2175,4107').split(',').map(Number), secs: Number(opt('secs', 12)) })
  console.log(`core ${core}\n  ` + r.join('\n  '))
  await page.close()
}
await b.close()
