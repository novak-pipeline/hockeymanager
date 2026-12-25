// How often a goalie's glove or blocker is inside his stiff leg pads over a whole game: both goalies posed straight from their planned night, every 1.7 s.
//   node scripts/dev/render3d-harness/goalie-pads.mjs <port> <seeds, e.g. 3,5>
import { chromium } from 'playwright-core'
const [ports, seeds] = process.argv.slice(2)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] })
for (const seed of seeds.split(',')) for (const port of ports.split(',')) { const p = await b.newPage({ viewport: { width: 320, height: 200 } }); p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${port}/?hud=0&arena=0&w=320&h=200&seed=${seed}&engine=agent&model=owner&t=0.0002`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 180000 }); await p.waitForTimeout(3000)
const dir = `/@fs/${process.cwd().replace(/\\/g, '/')}/src/render3d/goalie/` // (run it from the tree that the port serves)
console.log(port, seed, await p.evaluate(async ({ src, top }) => {
  const NI = await import(src + 'night.ts'), GR = await import(src + 'goalieRig.ts'), R = window.__r3d; R.renderer.setAnimationLoop(null)
  const V = R.camera.position.constructor, v = new V(), w = new V(), D = window.__duration, meshes = []; R.scene.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o) })
  if (!R.nights) { R.animLoop(1e6); R.animLoop(1e6 + 33) }
  const saves = window.__stream.filter((e) => e.type === 'save'), T = (e) => e.playT ?? (e.period - 1) * 1200 + e.t, out = {}, worst = [], hold = { glove: [], blocker: [], stick: [] }; let ms = 0, n = 0
  for (const g of [R.homeGoaliePose, R.awayGoaliePose]) { let m = null; for (const o of meshes) if (o.skeleton.bones.includes(g.rig.bones.hand_L) && (!m || o.geometry.attributes.position.count > m.geometry.attributes.position.count)) m = o
    const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight, B = g.rig.bones
    const pick = (nm) => { const k = m.skeleton.bones.indexOf(B[nm]), r = []; for (let i = 0; i < si.count; i++) for (let j = 0; j < 4; j++) if (si.getComponent(i, j) === k && sw.getComponent(i, j) > .6) { r.push(i); break } return r.filter((_, i) => i % 15 === 0) }
    const H = { glove: pick('hand_L'), block: pick('hand_R') }, N = R.nights[g.team]
    const at = (t) => { const s0 = performance.now(), q = NI.nightAt(N, t); GR.poseGoalie(g.rig, { x: 0, z: 0, yaw: 0, shape: q.shape, puck: [0, .1, 20] }); ms += performance.now() - s0; n++; g.rig.root.updateMatrixWorld(true); return q }
    const what = (l, c) => { let i = -1; l.forEach((k, j) => { if (k.at <= c) i = j }); return (l[i]?.shape ? 'pose' : 'live') + (l[i + 1] && c > l[i + 1].at - l[i + 1].take ? '>' + (l[i + 1].shape ? 'pose' : 'live') : '') }
    for (let t = 5; t < D - 5; t += 1.7) { const q = at(t); m.skeleton.update(); const kind = what(N.body, t) + '/' + what(N.hands, t)
      for (const h of ['glove', 'block']) { let hit = 0; for (const s of ['L', 'R']) { const lo = s === 'L' ? -.42 : -.46, hi = s === 'L' ? .46 : .42, inv = B['shin_' + s].matrixWorld.clone().invert(); let c = 0
          for (const i of H[h]) { m.getVertexPosition(i, v); w.copy(v).applyMatrix4(m.matrixWorld).applyMatrix4(inv); if (w.x > lo && w.x < hi && w.y < top && w.y > -1.3 && w.z > .2 && w.z < .54) c++ } hit = Math.max(hit, c / H[h].length) }
        for (const key of [h, `${h} ${kind}`]) { const o = (out[key] ??= [0, 0, 0]); o[0]++; if (hit > .05) o[1]++; if (hit > .2) o[2]++ }
        if (hit > .2) worst.push([+hit.toFixed(2), +t.toFixed(1), g.team, h, kind]) } } }
  worst.sort((a, b) => b[0] - a[0])
  return `ms ${(ms / n).toFixed(4)}\n` + Object.entries(out).sort((a, b) => b[1][1] - a[1][1]).slice(0, 12).map(([k, o]) => `   ${k.padEnd(28)} n ${o[0]} >5% ${(100 * o[1] / o[0]).toFixed(1)} >20% ${(100 * o[2] / o[0]).toFixed(1)}`).join('\n') + '\n   ' + JSON.stringify(worst.slice(0, 7))
}, { src: dir, top: 1.24 })); await p.close() }
await b.close()
