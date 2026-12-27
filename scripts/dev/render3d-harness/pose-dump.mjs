// Real poses for the sleeve fit (scripts/blender/skater/sleeve.py): every bone's skin matrix at moments of a played game, a
// few of each kind (stride, faceoff, pass, poke, shots, checks, falls, celebrations). The file stays out of git.
//   R3D_PORT=5193 node scripts/dev/render3d-harness/pose-dump.mjs <poses.json>
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 400, height: 300 } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5193}/?hud=0&w=400&h=300&arena=0&seed=3&engine=agent&model=owner&kits=1&cam=broadcast&blur=0&style=arenaLights`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 120000 }); await p.waitForTimeout(2000)
const r = await p.evaluate(() => { const R = window.__r3d; R.renderer.setAnimationLoop(null); R.composer.render = () => {}; R.play(); let c = performance.now() + 1000
  const T = (e) => e.playT ?? (e.period - 1) * 1200 + e.t, s = window.__stream, types = {}, ev = [], n = {}
  for (const e of s) types[e.type] = (types[e.type] ?? 0) + 1
  const add = (k, max, t, id, from, to) => { if (!id || (n[k] ?? 0) >= max) return; n[k] = (n[k] ?? 0) + 1; ev.push({ k, t, id, from, to }) }
  const shot = (e) => /^(shot|missedShot|goal|blockedShot)$/.test(e.type)
  for (const e of s) { const t = T(e)
    if (shot(e) && e.shotType) add(e.shotType, e.shotType === 'slap' ? 4 : 3, t, e.shooter ?? e.scorer, -.8, .5)
    if (e.type === 'goal') { add('celly', 8, t, e.scorer ?? e.shooter, .8, 5) }
    if (e.type === 'hit') { add('check', 5, t, e.by, -.4, .6); if (e.knockdown) add('fall', 4, t, e.on, .1, 2.2) }
    if (e.type === 'faceoff') { add('faceoff', 3, t, e.winner ?? e.home, -1.2, .5) }
    if (/poke|takeaway/.test(e.type)) add('poke', 5, t, e.by ?? e.player, -.4, .5)
    if (e.type === 'pass') add('pass', 3, t, e.from, -.4, .4)
  }
  const out = [], M = R.camera.matrixWorld.clone(); let names, joints
  const grab = (q, k, t) => { const g = q.rig; g.root.updateMatrixWorld(true); const sk = g.mesh.skeleton; names = sk.bones.map((b) => b.name); const inv = g.root.matrixWorld.clone().invert()
    joints ??= sk.boneInverses.map((m) => m.clone().invert().elements.slice(12, 15))
    out.push({ k, t: +t.toFixed(2), id: q.playerId, play: q.layer?.playing.join('+') ?? '', m: sk.bones.map((b, i) => [...M.copy(inv).multiply(b.matrixWorld).multiply(sk.boneInverses[i]).elements].map((x) => +x.toFixed(5))) }) }
  for (const e of ev) { R.seekFraction(Math.max(0, e.t + e.from - 2) / window.__duration); let next = e.t + e.from
    for (let i = 0; i < 900 && R.clockPos < e.t + e.to; i++) { c += 1000 / 60; R.animLoop(c); if (R.clockPos >= next) { const q = [...R.homePoses, ...R.awayPoses].find((q) => q.playerId === e.id && q.rig.visible); if (q) grab(q, e.k, R.clockPos - e.t); next += (e.to - e.from) / 7 } } }
  for (const f of [.07, .2, .33, .48, .61, .77, .9]) { R.seekFraction(f); for (let i = 0; i < 200; i++) { c += 1000 / 60; R.animLoop(c); if (i > 80 && i % 40 === 0) for (const q of [...R.homePoses, ...R.awayPoses]) if (q.rig.visible && !q.rig.goalie) grab(q, 'stride', i) } }
  return { types, n, names, joints, out } })
writeFileSync(process.argv[2], JSON.stringify(r)); console.log(JSON.stringify(r.types), JSON.stringify(r.n), r.out.length, [...new Set(r.out.map((o) => o.play))].join(' | '))
await b.close()
