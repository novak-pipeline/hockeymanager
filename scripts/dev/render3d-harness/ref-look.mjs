// The officials up close, camera beside each man: how do they skate?
//   node scripts/dev/render3d-harness/ref-look.mjs <out dir> [--port=5195] [--at=0.2] [--seed=3] [--extra=...]
//   stills   [--n=10] [--every=12 (frames)] [--moving=8: only the first man past this many ft/s] [--man=0-3: only him] [--view=side|front|back|cast]
//   [--style=tvBroadcast]: the look (default arenaLights)
//   film     --film=<man 0-3> --secs=5 [--view=side|cast] [--size=640x720]: every second frame, f-0000.jpg... (30 fps)
//   numbers  --measure=60 (s) [--froms=0.1,0.35,0.6]: torso lean, knees, skates off the ice, feet against the hips, slide of a
//            skate on the ice across its blade, share of time by speed, pops; and a hash of every skater's pose (they must not change)
import { chromium } from 'playwright-core'
import { writeFileSync, mkdirSync } from 'node:fs'
const [out, ...f] = process.argv.slice(2), opt = (k, d) => f.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
mkdirSync(out, { recursive: true })
const film = Number(opt('film', -1)), measure = Number(opt('measure', 0)), view = opt('view', 'side')
const [w, h] = opt('size', film >= 0 ? '640x720' : '360x360').split('x').map(Number)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: w, height: h } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
// (one fixed clock and one seeded dice, so two runs of the same code draw the same game)
await p.addInitScript(() => { let a = 7; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }; window.__dice = () => { a = 7 } })
await p.goto(`http://localhost:${opt('port', 5195)}/?hud=0&w=${w}&h=${h}&seed=${opt('seed', 3)}&engine=agent&model=owner&kits=1&cam=broadcast&blur=0&style=${opt('style', 'arenaLights')}&${opt('extra', 'skater=new&teams=both')}`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 90000 }); await p.waitForTimeout(3000)
await p.evaluate(() => {
  const R = window.__r3d, V3 = R.camera.position.constructor
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.play()
  const S = window.__ref = { draw: R.composer.render.bind(R.composer), c: 1e6, V3 }
  performance.now = () => S.c
  R.composer.render = () => {}
  S.tick = (n) => { for (let i = 0; i < n; i++) { S.c += 1000 / 60; R.animLoop(S.c) } }
  S.start = (at) => { window.__dice(); R.seekFraction(at); S.tick(60); R.ownerAtlasUp?.flush(); if (R.lensPass) R.lensPass.enabled = false }
  S.at = (b) => b.getWorldPosition(new V3())
  S.shoot = (rig, view, q = 0.9) => {
    const cam = R.camera, was = [cam.position.clone(), cam.quaternion.clone(), cam.fov]
    if (view !== 'cast') {
      const h = S.at(rig.bones.hips), yaw = rig.root.rotation.y
      // (from his other side when the boards would be in the way)
      const inside = (a) => Math.max(Math.abs(h.x + Math.sin(a) * 13) - 97, Math.abs(h.z + Math.cos(a) * 13) - 41)
      const turns = { side: [1.2, -1.2], front: [0.15, 0.6, -0.6, 1], back: [3.3, 2.6, -2.6] }[view], a = yaw + (turns.find((t) => inside(yaw + t) < 0) ?? turns.sort((t, u) => inside(yaw + t) - inside(yaw + u))[0])
      cam.position.set(h.x + Math.sin(a) * 13, 4.2, h.z + Math.cos(a) * 13); cam.fov = 32; cam.lookAt(h.x, 3, h.z)
      cam.updateProjectionMatrix(); cam.updateMatrixWorld()
    }
    R.scene.updateMatrixWorld(true); S.draw(1 / 60)
    const u = R.renderer.domElement.toDataURL('image/jpeg', q)
    cam.position.copy(was[0]); cam.quaternion.copy(was[1]); cam.fov = was[2]; cam.updateProjectionMatrix(); cam.updateMatrixWorld()
    return u
  }
})
const save = (k, u) => writeFileSync(`${out}/${k}.jpg`, Buffer.from(u.split(',')[1], 'base64'))
const at = Number(opt('at', 0.2))
if (measure) {
  const froms = opt('froms', '0.1,0.35,0.6').split(',').map(Number), all = []
  let hash = ''
  for (const from of froms) {
    const r = await p.evaluate(({ from, frames }) => {
      const R = window.__r3d, S = window.__ref, V3 = S.V3, rows = [], last = new Map()
      let hash = 2166136261
      S.start(from)
      for (let i = 0; i < frames; i++) {
        S.tick(1)
        for (const p of [...R.homePoses, ...R.awayPoses, R.homeGoaliePose, R.awayGoaliePose]) {
          if (!p.rig.visible) continue
          p.rig.root.updateMatrixWorld(true)
          for (const n of ['hips', 'chest', 'head', 'hand_L', 'hand_R', 'shin_L', 'shin_R', 'foot_L', 'foot_R']) {
            const e = p.rig.bones[n].matrixWorld.elements
            for (const j of [0, 5, 10, 12, 13, 14]) hash = Math.imul(hash ^ Math.round(e[j] * 1000), 16777619)
          }
        }
        R.officials().forEach((o, m) => {
          const B = o.rig.bones, d = o.rig.dims, yaw = o.rig.root.rotation.y, fx = Math.sin(yaw), fz = Math.cos(yaw)
          o.rig.root.updateMatrixWorld(true)
          const hips = S.at(B.hips), neck = S.at(B.neck), was = last.get(m)
          const row = { m, v: Math.hypot(o.vx, o.vz), lean: Math.atan2((neck.x - hips.x) * fx + (neck.z - hips.z) * fz, neck.y - hips.y) * 57.3, clip: (o.layer?.playing ?? []).join('+'), bend: R.lineBend.get(o) ?? 0, t: R.clockPos, off: ((Math.atan2(o.vx, o.vz) - yaw) * 57.3 + 900) % 360 - 180, turn: (yaw - (was?.yaw ?? yaw)) * 60 }
          const now = { yaw, hips, q: {}, f: {} }
          for (const h of ['L', 'R']) {
            const T = S.at(B['thigh_' + h]), K = S.at(B['shin_' + h]), F = S.at(B['foot_' + h]), e = B['foot_' + h].matrixWorld.elements
            const u = T.clone().sub(K).normalize(), l = F.clone().sub(K).normalize()
            row['knee' + h] = 180 - Math.acos(Math.max(-1, Math.min(1, u.dot(l)))) * 57.3
            // the lowest end of the steel, and the ankle, over the ice
            const low = Math.min(...[-0.3, 0.16, 0.6].map((z) => F.y - d.skate * e[5] + z * e[9]))
            row['blade' + h] = low; row['ankle' + h] = F.y - d.skate
            row['ahead' + h] = (F.x - hips.x) * fx + (F.z - hips.z) * fz
            row['out' + h] = ((F.x - hips.x) * fz - (F.z - hips.z) * fx) * (h === 'L' ? 1 : -1)
            const pf = was?.f[h]
            if (pf) {
              const vx = (F.x - pf.x) * 60, vz = (F.z - pf.z) * 60, hl = Math.hypot(e[8], e[10]) || 1
              row['slip' + h] = low < 0.05 ? Math.abs(vx * e[10] - vz * e[8]) / hl : null
            }
            now.f[h] = F
          }
          for (const n of ['hips', 'chest', 'head', 'thigh_L', 'thigh_R', 'shin_L', 'shin_R', 'foot_L', 'foot_R', 'upperarm_L', 'upperarm_R', 'forearm_L', 'forearm_R']) {
            const q = B[n].getWorldQuaternion(B[n].quaternion.clone()); now.q[n] = q
            if (was) { const s = 2 * Math.acos(Math.min(1, Math.abs(q.dot(was.q[n])))) * 60; if (s > (row.fast ?? 0)) { row.fast = s; row.fastBone = n } }
          }
          last.set(m, now); rows.push(row)
        })
      }
      return { rows, hash: (hash >>> 0).toString(16) }
    }, { from, frames: Math.round(measure * 60 / froms.length) })
    all.push(...r.rows); hash += r.hash + ' '
  }
  const q = (a, x) => { const s = a.filter((v) => v != null && !Number.isNaN(v)).sort((c, d) => c - d); return s.length ? s[Math.min(s.length - 1, Math.floor(x * s.length))] : NaN }
  const line = (name, a, dp = 1) => console.log(`  ${name.padEnd(30)} p10 ${q(a, 0.1).toFixed(dp)}  p50 ${q(a, 0.5).toFixed(dp)}  p90 ${q(a, 0.9).toFixed(dp)}  p99 ${q(a, 0.99).toFixed(dp)}`)
  const free = all.filter((r) => r.bend < 0.01 && !/separate/.test(r.clip))
  const pc = (g) => (100 * g.length / all.length).toFixed(1) + '%'
  console.log(`speed: under 1 ft/s ${pc(all.filter((r) => r.v < 1))}, 1-6 ${pc(all.filter((r) => r.v >= 1 && r.v < 6))}, 6-14 ${pc(all.filter((r) => r.v >= 6 && r.v < 14))}, 14-20 ${pc(all.filter((r) => r.v >= 14 && r.v < 20))}, 20+ ${pc(all.filter((r) => r.v >= 20))}, 23+ ${pc(all.filter((r) => r.v >= 23))}`)
  for (const [name, g] of [['STANDING (<1 ft/s)', free.filter((r) => r.v < 1)], ['EASY (3-14)', free.filter((r) => r.v >= 3 && r.v < 14)], ['HARD (16+)', free.filter((r) => r.v >= 16)]]) {
    console.log(`${name}: ${g.length} official-frames`); if (!g.length) continue
    line('torso lean (deg)', g.map((r) => r.lean))
    line('knee bend, straighter leg', g.map((r) => Math.min(r.kneeL, r.kneeR)))
    line('knee bend, deeper leg', g.map((r) => Math.max(r.kneeL, r.kneeR)))
    line('lowest ankle off the ice (ft)', g.map((r) => Math.min(r.ankleL, r.ankleR)), 3)
    line('lowest blade off the ice (ft)', g.map((r) => Math.min(r.bladeL, r.bladeR)), 3)
    line('higher ankle off the ice (ft)', g.map((r) => Math.max(r.ankleL, r.ankleR)), 2)
    line('feet ahead of hips, mean (ft)', g.map((r) => (r.aheadL + r.aheadR) / 2), 2)
    line('foot behind hips, most (ft)', g.map((r) => -Math.min(r.aheadL, r.aheadR)), 2)
    line('foot out to its side, most (ft)', g.map((r) => Math.max(r.outL, r.outR)), 2)
    line('slide across the blade (ft/s)', g.flatMap((r) => [r.slipL, r.slipR]), 2)
    line('fastest bone (rad/s)', g.map((r) => r.fast))
  }
  const pops = all.filter((r) => r.fast > 12), by = {}
  for (const r of pops) by[r.fastBone] = (by[r.fastBone] ?? 0) + 1
  console.log(`pops (a bone over 12 rad/s): ${pops.length} of ${all.length} official-frames ${JSON.stringify(by)}`)
  if (opt('why', 0)) for (const r of pops.filter((r, i) => i % Math.ceil(pops.length / 40) === 0)) console.log(`   man ${r.m} v ${r.v.toFixed(1)} ${r.fastBone} ${r.fast.toFixed(0)} off ${r.off.toFixed(0)} turn ${r.turn.toFixed(1)} ankles ${r.ankleL.toFixed(2)} ${r.ankleR.toFixed(2)} at ${r.t.toFixed(2)}`)
  console.log(`skaters' pose hash ${hash}`)
} else if (film >= 0) {
  await p.evaluate((at) => window.__ref.start(at), at)
  const n = Math.round(Number(opt('secs', 5)) * 30)
  for (let k = 0; k < n; k++) save(`f-${String(k).padStart(4, '0')}`, await p.evaluate(({ m, view }) => { window.__ref.tick(2); return window.__ref.shoot(window.__r3d.officials()[m].rig, view, 0.93) }, { m: film, view }))
} else {
  const r = await p.evaluate(({ at, n, every, moving, view, man }) => {
    const R = window.__r3d, S = window.__ref, imgs = [], log = []
    S.start(at)
    const men = R.officials()
    if (moving) {
      let who = null
      for (let i = 0; i < 6000 && !who; i++) { S.tick(1); who = R.officials().find((o) => Math.hypot(o.vx, o.vz) > moving) }
      if (who) men.splice(0, men.length, who)
    } else if (man >= 0) men.splice(0, men.length, R.officials()[man])
    for (let k = 0; k < n; k++) {
      S.tick(every)
      men.forEach((o, m) => {
        const v = Math.hypot(o.vx, o.vz), off = ((Math.atan2(o.vx, o.vz) - o.rig.root.rotation.y) * 180 / Math.PI + 900) % 360 - 180
        log.push(`${m} ${String(k).padStart(2, '0')} man ${R.officials().indexOf(o)} t ${R.clockPos.toFixed(1)} v ${v.toFixed(1)} path-vs-body ${v > 1 ? off.toFixed(0) : '-'} clips ${(o.layer?.playing ?? []).join('+')}`)
        imgs.push([`${m}-${String(k).padStart(2, '0')}`, S.shoot(o.rig, view)])
      })
    }
    return { imgs, log, keys: men.length }
  }, { at, n: Number(opt('n', 10)), every: Number(opt('every', 12)), moving: Number(opt('moving', 0)), man: Number(opt('man', -1)), view })
  console.log(r.keys, 'officials'); console.log(r.log.sort().join('\n'))
  for (const [k, u] of r.imgs) save(k, u)
}
await b.close()
