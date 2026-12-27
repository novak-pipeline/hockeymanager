// What every arm does through the goal celebrations, on the bench and behind it: OUR bones beside the DRAWN man's (src/render3d/armTruth.ts).
// Nothing is rendered: no render slot needed.
//   R3D_PORT=5206 node scripts/dev/render3d-harness/arm-truth.mjs <out.json> [--seed=3] [--reactions=swipe,...] [--calm=60] [--to=11]
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 480, height: 270 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 600)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5206}/?hud=0&w=480&h=270&seed=${opt('seed', 3)}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&t=0.0002`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 240000 })
await p.waitForTimeout(3500)
const src = `/@fs/${process.cwd().replace(/\\/g, '/')}/src/render3d/armTruth.ts`
await p.evaluate(async ({ src }) => {
  const T = await import(/* @vite-ignore */ src), R = window.__r3d
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.composer.render = () => {}
  let now = performance.now(); performance.now = () => now
  R.cullBench = () => { for (const f of R.benchFigs()) f.rig.visible = !!(f.shown && f.spot) }
  const step = () => { now += 1000 / 60; R.animLoop(now) }
  const read = (rig, bench) => {
    const sk = rig.mesh.skeleton, out = {}
    rig.root.updateMatrixWorld(true)
    if (sk.armBones) { if (!bench) sk.update(); for (const h of ['L', 'R']) out[h] = { our: T.armTruth(sk.armBones(h, false), h === 'L' ? 1 : -1), his: T.armTruth(sk.armBones(h, true), h === 'L' ? 1 : -1) } }
    else {
      const M = rig.root.matrixWorld.constructor, V = rig.root.position.constructor, Q = rig.root.quaternion.constructor, inv = new M().copy(rig.mesh.matrixWorld).invert(), m = new M(), s = new V()
      const at = (n) => { const o = { p: new V(), q: new Q() }; m.multiplyMatrices(inv, rig.bones[n].matrixWorld).decompose(o.p, o.q, s); return o }
      for (const h of ['L', 'R']) { const a = at(`upperarm_${h}`), e = at(`forearm_${h}`), w = at(`hand_${h}`), c = at('chest'); out[h] = { our: T.armTruth({ S: a.p, E: e.p, W: w.p, upper: a.q, fore: e.q, hand: w.q, chest: new M().makeRotationFromQuaternion(c.q).setPosition(c.p) }, h === 'L' ? 1 : -1), his: null } }
    }
    return out
  }
  const label = (f) => { const l = f.look; if (!l) return null
    if (l.arms && !Array.isArray(l.arms) && l.arms.L?.board && !f.walk) return 'bench at the boards'
    const moves = l.arms && (Array.isArray(l.arms) || (!l.arms.L.at && !!(l.arms.to || Math.abs(l.arms.R.u[1]) < 0.8 || Math.abs(l.arms.L.u[1]) < 0.8)))
    if (f.spot.pose === 'coach') return l.headPitch > 0.3 ? 'coach dejected' : l.arms && !Array.isArray(l.arms) && l.arms.to ? 'coach pointing' : moves ? 'coach moving arms' : 'coach standing'
    if (f.walk) return 'bench walking'
    if (f.sip) return 'bench drinking'
    if (l.reach) return 'bench glove out'
    if (moves) return 'bench cheering' + (l.stick === 'held' ? ' with stick' : '')
    return `bench ${l.standing ? 'standing' : 'seated'} lean ${l.lean < 0 ? 'back' : l.lean > 0.3 ? 'fwd' : 'up'} stick ${l.stick}` }
  // is this glove on the shaft?
  const held = (rig, h) => { const B = rig.bones, V = rig.root.position.constructor; if (B.stick.scale.x < 0.5) return 'free'
    const heel = new V().setFromMatrixPosition(B.stick.matrixWorld), d = new V().setFromMatrixColumn(B.stick.matrixWorld, 1).normalize(), p = B[`hand_${h}`].localToWorld(rig.gripPalm[h].clone()).sub(heel)
    return p.addScaledVector(d, -Math.max(0, Math.min(rig.dims.stickLen, p.dot(d)))).length() < 0.4 ? 'stick' : 'free' }
  const flat = (a) => a && [a.elbow, a.back ? 1 : 0, a.twist, a.flex, a.side, a.inside].map((x) => +x.toFixed(2))
  window.__arms = (from, to, reaction) => {
    const rows = []
    R.setCamera('broadcast'); R.seekFraction(from / window.__duration); R.setSpeed(1); R.play(); R.gather = null
    let forced = false
    for (let i = 0; i < (to + 4) * 60; i++) {
      step()
      if (reaction && R.gather && !forced) { R.gather.reaction = reaction; forced = true }
      if (reaction && !(R.goalSeq && R.gather)) { if (forced) break; continue }
      if (i % 2) continue
      const t = reaction ? R.goalSeq.t : i / 60
      if (t > to) break
      const g = reaction ? R.gather : null
      for (const q of [...R.homePoses, ...R.awayPoses]) {
        if (!q.rig.visible || q.rig.goalie || !q.playerId || q.official) continue
        const who = !g ? 'play' : q.playerId === g.scorer ? 'scorer' : g.slots.has(q.playerId) || g.outer?.has?.(q.playerId) ? 'mate' : null
        if (!who) continue
        const a = read(q.rig); for (const h of ['L', 'R']) rows.push([who, reaction ?? '', +t.toFixed(2), q.playerId, h, held(q.rig, h) + ((h === 'R') === !!q.rig.rightHanded ? ' low' : ' top'), flat(a[h].our), flat(a[h].his), +R.clockPos.toFixed(2), (() => { const c = q.rig.bones.chest, v = q.rig.bones[`hand_${h}`].getWorldPosition(new q.rig.root.position.constructor()); return c.worldToLocal(v).toArray().map((x) => +x.toFixed(3)) })()])
      }
      if (i % 6 === 0) for (const f of R.benchFigs()) { if (!f.shown || !f.spot || f.rig.goalie) continue; const w = label(f); if (!w) continue
        const a = read(f.rig, true); for (const h of ['L', 'R']) rows.push([w, reaction ?? '', +t.toFixed(2), f.id, h, '', flat(a[h].our), flat(a[h].his), +R.clockPos.toFixed(2)]) }
    }
    return rows
  }
}, { src })
const goals = await p.evaluate(() => window.__r3d.benchGoals.map((g) => g.t))
const all = []
for (const [i, r] of opt('reactions', 'swipe,drag,snipe,up,point,raise,ear,outta,tap').split(',').filter(Boolean).entries()) all.push(...await p.evaluate(([f, t, r]) => window.__arms(f, t, r), [goals[i % goals.length] - 2, Number(opt('to', 11)), r]))
if (Number(opt('calm', 60)) > 0) all.push(...await p.evaluate(([n]) => window.__arms(400, n), [Number(opt('calm', 60))]))
await b.close()
writeFileSync(args[0], JSON.stringify(all))
// a group = who, and for the celebration the reaction and the second
const G = new Map(), max = { elbow: 145, twist: 80, flex: 60, side: 25, inside: 0.05 }
for (const r of all) { const k = r[0] === 'scorer' ? `scorer ${r[1]}` : r[0] === 'mate' ? `mate ${Math.floor(r[2])}s` : r[0]; for (const hh of [r[5]]) { const kk = `${k}${hh ? ' ' + hh : ' ' + r[4]}`; (G.get(kk) ?? G.set(kk, []).get(kk)).push(r) } }
const stat = (rows, w) => { const v = rows.map((r) => r[w]).filter(Boolean); if (!v.length) return '-'
  const p95 = (f) => { const s = v.map(f).sort((a, b) => a - b); return s[Math.floor(s.length * 0.95)] }
  const bad = v.filter((a) => a[1] || a[0] > max.elbow || Math.abs(a[2]) > max.twist || Math.abs(a[3]) > max.flex || Math.abs(a[4]) > max.side || a[5] > max.inside).length
  return [p95((a) => a[0]), v.filter((a) => a[1]).length, p95((a) => Math.abs(a[2])), p95((a) => Math.abs(a[3])), p95((a) => Math.abs(a[4]))].map((x) => String(Math.round(x)).padStart(4)).join('') + p95((a) => a[5]).toFixed(2).padStart(6) + (Math.round(100 * bad / v.length) + '%').padStart(5) }
console.log('group'.padEnd(46) + 'n'.padStart(6) + '  OURS elb back twi flex side in  bad | DRAWN')
for (const [k, r] of [...G].sort()) console.log(k.padEnd(46) + String(r.length).padStart(6) + '  ' + stat(r, 6) + ' | ' + stat(r, 7))
