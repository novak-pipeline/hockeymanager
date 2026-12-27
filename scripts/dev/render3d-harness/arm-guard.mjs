// What a change to the hold may not break, over whole stretches of play, nobody drawn: wrists, elbows, forearms in the trunk, gloves on the
// shaft, blade on the ice and on his forehand side. Men without the puck and the carrier apart. (docs/handoff/arms.md)
//   node scripts/dev/render3d-harness/arm-guard.mjs --ports=5216,5206 [--seeds=3,5,7] [--at=60,404,1386,2036] [--secs=8] [--q=]
import { chromium } from 'playwright-core'
const f = (k, d) => { const x = process.argv.slice(2).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] })
const at = f('at', '60,404,1386,2036').split(',').map(Number), out = {}
for (const port of f('ports', '5206').split(',')) for (const seed of f('seeds', '3,5,7').split(',')) {
  const p = await b.newPage({ viewport: { width: 640, height: 360 } })
  p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
  await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
  await p.goto(`http://localhost:${port}/?hud=0&arena=0&w=640&h=360&seed=${seed}&engine=agent&model=owner&${f('q', '')}`)
  await p.waitForFunction(() => '__r3d' in window, null, { timeout: 600000 }); await p.waitForTimeout(1500)
  const r = await p.evaluate(({ at, secs }) => {
    const R = window.__r3d; R.renderer.setAnimationLoop(null); R.renderer.render = () => {}; if (R.composer) R.composer.render = () => {}
    const V = R.camera.position.constructor, sum = {}, worst = []; let ck = 1000
    const add = (g, k, v) => { const s = (sum[g] ??= { n: 0 }); s[k] = (s[k] ?? 0) + (v ? 1 : 0) }
    for (const t of at) {
      R.seekFraction(t / window.__duration); R.setSpeed(1); R.play()
      for (let i = 0; i < secs * 60; i++) {
        ck += 1000 / 60; R.animLoop(ck); if (i < 30 || i % 2) continue
        for (const p of [...R.homePoses, ...R.awayPoses]) {
          if (!p.rig.visible || p.rig.goalie || !p.playerId) continue
          const B = p.rig.bones, g = p.playerId === R.lastSnap?.carrier ? 'carrier' : 'others', ci = B.chest.matrixWorld.clone().invert(), ri = p.rig.root.matrixWorld.clone().invert()
          const w = (k) => new V().setFromMatrixPosition(B[k].matrixWorld), heel = w('stick'), dir = new V().set(0, 1, 0).transformDirection(B.stick.matrixWorld), L = p.rig.dims.stickLen
          const top = p.rig.topHand === B.hand_L ? 'L' : 'R'
          ;(sum[g] ??= { n: 0 }).n++
          for (const h of ['L', 'R']) {
            const S = w('upperarm_' + h), E = w('forearm_' + h), W = w('hand_' + h), k = h === top ? 'top' : 'low', y = new V().set(0, -1, 0).transformDirection(B['hand_' + h].matrixWorld)
            const fo = W.clone().sub(E).normalize(), bend = fo.angleTo(y) * 57.3, elbow = E.clone().sub(S).angleTo(fo) * 57.3
            const palm = B['hand_' + h].localToWorld(p.rig.gripPalm[h].clone()), gap = palm.distanceTo(heel.clone().addScaledVector(dir, Math.max(0, Math.min(L, palm.clone().sub(heel).dot(dir)))))
            let deep = 0
            for (let j = 0; j <= 6; j++) { const q = E.clone().lerp(W, j / 6).applyMatrix4(ci); if (q.y > -1.1 && q.y < 0.75) deep = Math.max(deep, 0.5 * (1 - Math.hypot(q.x / 0.72, (q.z - 0.02) / 0.5))) }
            add(g, k + ' wrist>80', bend > 80); add(g, k + ' wrist>60', bend > 60); add(g, k + ' elbow straight(<12)', elbow < 12); add(g, k + ' elbow shut(>145)', elbow > 145)
            add(g, k + ' elbow over shoulder', E.clone().applyMatrix4(ci).y - S.clone().applyMatrix4(ci).y > 0.15); add(g, k + ' in trunk >.05', deep > 0.05); add(g, k + ' off shaft .15-1', gap > 0.15 && gap < 1)
            if (g === 'others' && bend > 80) worst.push([Math.round(bend), +R.clockPos.toFixed(2), p.playerId, k, (p.layer?.playing ?? []).join('+')])
          }
          const bl = B.stick_blade.localToWorld(new V()), ho = bl.clone().applyMatrix4(ri)
          add(g, 'blade over .5 ft up', bl.y > 0.5); add(g, 'blade under ice', bl.y < -0.12); add(g, 'blade on backhand side', (top === 'R' ? ho.x < -0.2 : ho.x > 0.2))
        }
      }
    }
    worst.sort((a, c) => c[0] - a[0]); const seen = new Set()
    return { sum, worst: worst.filter((x) => { const k = x[2] + '|' + Math.round(x[1]); return seen.has(k) ? false : seen.add(k) }).slice(0, 5) }
  }, { at, secs: Number(f('secs', 8)) })
  await p.close()
  for (const [g, s] of Object.entries(r.sum)) for (const [k, v] of Object.entries(s)) { const o = ((out[g] ??= {})[k] ??= {}); (o[port] ??= {})[seed] = k === 'n' ? v : (100 * v) / s.n }
  console.log(port, seed, 'worst', JSON.stringify(r.worst))
}
await b.close()
for (const [g, ks] of Object.entries(out)) { console.log('== ' + g); for (const [k, o] of Object.entries(ks)) console.log('  ' + k.padEnd(28), ...Object.entries(o).map(([port, s]) => port + ': ' + Object.values(s).map((v) => (k === 'n' ? String(v) : v.toFixed(1)).padStart(6)).join(' ') + '   ')) }
