// Board battles (src/render3d/boardBattle.ts): every drawn tie-up on the wall over the first --n of a game, on a fixed clock.
// Reports how close the chests get, whether a glove or stick is on the other man, bodies through the boards or each other,
// and with an outDir films the first --shots of them from the ice side (frames f-<k>-<i>.jpg, 30 fps).
//   R3D_PORT=5183 node scripts/dev/render3d-harness/wall-probe.mjs [outDir] [--seed=3] [--n=20] [--shots=0] [--skip=0] [--q=boards=0]
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
const args = process.argv.slice(2), outDir = args.find((a) => !a.startsWith('--')) ?? null
const f = (k, d) => { const x = args.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
if (outDir) mkdirSync(outDir, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 300)))
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5183}/?hud=0&w=1280&h=720&seed=${f('seed', 3)}&engine=agent&model=owner&style=arenaLights&${f('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
await page.waitForTimeout(1500)
// the same battles with the feature off: they are picked by the feature's own rule on a page that has it on
const ties = JSON.parse(f('ties', 'null')) ?? await page.evaluate(() => window.__r3d.netTies.filter((t) => t.wall))
console.log('wall tie-ups in the game', ties.length, 'seconds', ties.reduce((a, t) => a + t.t1 - t.t0, 0).toFixed(0), errs.join(' | '))
const n = Number(f('n', 20)), shots = Number(f('shots', 0)), skip = Number(f('skip', 0)), all = []
for (const [k, t] of ties.slice(skip, skip + n).entries()) {
  const film = outDir && k < shots
  await page.evaluate((t) => { const R = window.__r3d; R.renderer.setAnimationLoop(null); window.__c ??= 1000; R.seekFraction(Math.max(0, t.t0 - 0.8) / window.__duration); R.setSpeed(1); R.play() }, t)
  const steps = Math.round((t.t1 - t.t0 + 1.3) * 60)
  for (let i = 0; i < steps; i += film ? 2 : steps) {
    const r = await page.evaluate(({ t, m, film }) => {
      const R = window.__r3d, out = []
      const men = () => [...R.homePoses, ...R.awayPoses]
      const D = men().find((p) => p.playerId === t.d && p.rig.visible), F = men().find((p) => p.playerId === t.f && p.rig.visible)
      const wall = (x, z) => { const cx = Math.max(-72, Math.min(72, x)), cz = Math.max(-14.5, Math.min(14.5, z)); const d = Math.hypot(x - cx, z - cz); return d > 1e-6 && Math.abs(x) > 72 && Math.abs(z) > 14.5 ? 28 - d : Math.min(100 - Math.abs(x), 42.5 - Math.abs(z)) }
      for (let i = 0; i < m; i++) {
        if (film && D && F) { const x = (D.worldX.pos + F.worldX.pos) / 2, z = (D.worldZ.pos + F.worldZ.pos) / 2, l = Math.hypot(x, z) || 1, a = Math.atan2(-x, -z) + 0.7; R.setDebugCamera({ px: x + Math.sin(a) * 15, py: 7, pz: z + Math.cos(a) * 15, lx: x, ly: 2.6, lz: z, fov: 32 }) }
        window.__c += 1000 / 60; R.animLoop(window.__c)
        if (!D || !F || R.clockPos < t.t0 + 0.25 || R.clockPos > t.t1) continue
        const at = (p, b) => { const e = p.rig.bones[b].matrixWorld.elements; return [e[12], e[13], e[14]] }
        const dc = at(D, 'chest'), fc = at(F, 'chest'), gap = Math.hypot(dc[0] - fc[0], dc[2] - fc[2])
        const touch = (p, c) => Math.min(...['hand_L', 'hand_R', 'forearm_L', 'forearm_R'].map((h) => { const q = at(p, h); return Math.hypot(q[0] - c[0], q[2] - c[2]) }))
        const parts = ['head', 'chest', 'hand_L', 'hand_R', 'forearm_L', 'forearm_R', 'foot_L', 'foot_R']
        const near = (p) => Math.min(...parts.map((q) => { const e = at(p, q); return wall(e[0], e[2]) }))
        out.push({ gap, touch: Math.min(touch(D, fc), touch(F, dc)), wall: Math.min(near(D), near(F)), side: [D, F].map((p) => {
          // along the boards to the puck: his facing, his blade (from his skates), his hand height; and whether he has it
          const x = p.worldX.pos, z = p.worldZ.pos, cx = Math.max(-72, Math.min(72, x)), cz = Math.max(-14.5, Math.min(14.5, z)), l = Math.hypot(x - cx, z - cz) || 1
          const n = [(x - cx) / l, (z - cz) / l], s = R.lastSnap, px = s.puck.x * 100 - x, pz = s.puck.y * 42.5 - z, a = px * -n[1] + pz * n[0], sg = a >= 0 ? 1 : -1
          const v = p.rig.bladeWorld(), al = ((v.x - x) * -n[1] + (v.z - z) * n[0]) * sg, f = (Math.sin(p.angle) * -n[1] + Math.cos(p.angle) * n[0]) * sg
          return { al, f, has: s.carrier === p.playerId, puck: Math.abs(a) }
        }), why: [D, F].map((p) => { const v = p.rig.bladeWorld(); return wall(v.x, v.z) < -0.3 ? `${p.rig.gripState} ${(p.layer?.playing ?? []).join('+') || '-'} kL${p.rig.rideStat.kL.toFixed(1)} ${p.rig.rightHanded ? 'right' : 'left'} shot turn ${Math.round((p.rig.boardTurn ?? 0) * 2) / 2} yaw ${Math.round((p.rig.root.rotation.y - p.angle) * 5) / 5} hold ${p === F ? 'f' : 'd'}` : null }), parts: [D, F].flatMap((p, k) => [...parts, 'blade'].map((q) => { const e = q === 'blade' ? (() => { const v = p.rig.bladeWorld(); return [v.x, v.y, v.z] })() : at(p, q); return [(k ? 'f ' : 'd ') + q, wall(e[0], e[2])] })), root: Math.hypot(D.worldX.pos - F.worldX.pos, D.worldZ.pos - F.worldZ.pos), fw: wall(F.worldX.pos, F.worldZ.pos) })
      }
      return { out, img: film ? R.renderer.domElement.toDataURL('image/jpeg', 0.92).split(',')[1] : '' }
    }, { t, m: film ? 2 : steps, film })
    all.push(...r.out)
    if (film) writeFileSync(`${outDir}/f-${k}-${String(i / 2).padStart(4, '0')}.jpg`, Buffer.from(r.img, 'base64'))
  }
}
await b.close()
const q = (v, k) => +[...v].sort((x, y) => x - y)[Math.min(v.length - 1, Math.floor(v.length * k))].toFixed(2)
if (all.length) console.log(JSON.stringify({ frames: all.length, rootGap: [0.1, 0.5, 0.9].map((k) => q(all.map((r) => r.root), k)), pinnedToWall: [0.1, 0.5, 0.9].map((k) => q(all.map((r) => r.fw), k)), chestGap: [0.1, 0.5, 0.9].map((k) => q(all.map((r) => r.gap), k)), armOnHim: +(all.filter((r) => r.touch < 1).length / all.length).toFixed(2), throughBoards: +(all.filter((r) => r.wall < 0).length / all.length).toFixed(3), throughEachOther: +(all.filter((r) => r.gap < 1.05).length / all.length).toFixed(3) }))
const through = {}
for (const r of all) for (const [k, w] of r.parts) if (w < 0) { const o = (through[k] ??= { share: 0, worst: 0 }); o.share += 1 / all.length; o.worst = Math.min(o.worst, w) }
console.log('through the boards', Object.entries(through).sort((x, y) => y[1].share - x[1].share).map(([k, o]) => `${k} ${(o.share * 100).toFixed(1)}% to ${o.worst.toFixed(2)} ft`).join(', '))
for (const k of [0, 1]) {
  const v = all.map((r) => r.side[k]), on = v.filter((s) => s.puck > 1)
  console.log(k ? 'pinned man' : 'man behind', JSON.stringify({ has: +(v.filter((s) => s.has).length / v.length).toFixed(2), facesPuckSide: +(on.filter((s) => s.f > 0).length / on.length).toFixed(2), bladePuckSide: +(on.filter((s) => s.al > 0).length / on.length).toFixed(2), bladeAlong: [0.1, 0.5, 0.9].map((q0) => q(on.map((s) => s.al), q0)) }))
}
const why = {}
for (const r of all) for (const w of r.why) if (w) why[w] = (why[w] ?? 0) + 1
console.log('blades over 0.3 ft through, frames by state', JSON.stringify(Object.entries(why).sort((x, y) => y[1] - x[1]).slice(0, 16)))
console.log('TIES ' + JSON.stringify(ties.slice(skip, skip + n)))
if (errs.length) console.log('errors', errs.slice(0, 3))
