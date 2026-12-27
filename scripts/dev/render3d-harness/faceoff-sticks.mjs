// Does a stick come off its man at a faceoff? Every draw of a game, all ten men, every picture from the walk to the dot until 2 s after
// the drop, nothing drawn. Of the DRAWN man (his gloves, not our bones) and the drawn shaft: how far each palm is off the shaft, how far the shaft is from the nearer
// shoulder past an arm's length, how high the blade is off the ice, whether the shaft stands where its bone was put. And the linesman: the puck to his hand until he lets it go.
//   node scripts/dev/render3d-harness/faceoff-sticks.mjs --port=5203 [--seeds=3,5,7] [--n=99] [--only=4,7] [--every=1] [--lead=12] [--pace=60|choppy] [--seek] [--q=] [--list=30] [--json=file] [--trace=<pid>] [--set={"SURE_ARM":{"on":false}}]
// `--set`: swingRig.ts constants, for an old and a new count with the same code (run the tool that lies beside the served files); `--r`: the same for the renderer's own switches, {"holdAtOnce":false}. `--seek`: also jumps straight to moments round every drop and looks at the first pictures there. The faceoff numbers are faceoff-probe's. (docs/handoff/actions.md)
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
const f = (k, d) => { const x = process.argv.slice(2).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] })
const all = [], sum = {}, only = f('only', '') ? f('only', '').split(',').map(Number) : null
for (const seed of f('seeds', '3,5,7').split(',')) {
  const p = await b.newPage({ viewport: { width: 640, height: 360 } })
  p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
  await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
  await p.goto(`http://localhost:${f('port', '5203')}/?hud=0&arena=0&w=640&h=360&seed=${seed}&engine=agent&model=owner&${f('q', '')}`)
  await p.waitForFunction(() => '__r3d' in window, null, { timeout: 600000 }); await p.waitForTimeout(1500)
  if (f('set', '')) await p.evaluate(async ([src, j]) => { const m = await import(/* @vite-ignore */ src); for (const [k, v] of Object.entries(JSON.parse(j))) Object.assign(m[k], v) }, [encodeURI('/@fs/' + new URL('../../../src/render3d/swingRig.ts', import.meta.url).pathname.slice(1).replace(/%20/g, ' ')), f('set', '')])
  await p.evaluate((j) => { Object.assign(window.__r3d, JSON.parse(j)) }, f('r', '{}'))
  const n = await p.evaluate(({ pace, trace, lead }) => {
    const R = window.__r3d
    R.renderer.setAnimationLoop(null); R.renderer.render = () => {}; if (R.composer) R.composer.render = () => {}
    R.qualityAuto = false
    const V = R.camera.position.constructor, Q = R.camera.quaternion.constructor
    const ev = window.__stream.filter((e) => e.type === 'faceoff'), why = window.__stream.filter((e) => /goal|penalty|period/i.test(e.type))
    const S = (window.__fo = { i: 0, ck: performance.now() + 1e6 })
    const gapMs = () => { if (pace !== 'choppy') return 1000 / Number(pace); const h = Math.abs(Math.sin(++S.i * 12.9898) * 43758.5453) % 1, g = Math.abs(Math.sin(S.i * 78.233) * 12543.123) % 1; return h < 0.08 ? 60 + 30 * g : h < 0.3 ? 16.7 : 25 + 15 * g }
    const step = () => { S.ck += gapMs(); R.animLoop(S.ck) }
    const wp = (o) => { o.updateWorldMatrix(true, false); return new V().setFromMatrixPosition(o.matrixWorld) }
    const look = (m) => {
      const rig = m.rig, sk = rig.mesh.skeleton, st = rig.bones.stick, dr = rig.stick.shaft.matrixWorld.elements.slice()
      st.updateWorldMatrix(true, false)
      const e = st.matrixWorld.elements, heel = new V(e[12], e[13], e[14]), up = new V(e[4], e[5], e[6]), L = rig.dims.stickLen * up.length(); up.normalize()
      const off = (q) => { const d = q.clone().sub(heel), k = Math.max(0, Math.min(L, d.dot(up))); return d.addScaledVector(up, -k).length() }
      sk.update?.(); rig.mesh.updateWorldMatrix?.(true, false)
      const o = { adrift: Math.hypot(dr[12] - e[12], dr[13] - e[13], dr[14] - e[14]), blade: rig.bladeWorld().y, scale: st.scale.x }
      for (const h of ['L', 'R']) {
        const our = sk.armBones(h, false), his = sk.armBones(h, true), M = rig.mesh.matrixWorld
        const hand = rig.bones['hand_' + h], w = wp(hand), palm = rig.gripPalm[h].clone().applyMatrix4(hand.matrixWorld)
        const local = palm.clone().applyMatrix4(M.clone().invert()).sub(our.W).applyQuaternion(our.hand.clone().invert())
        o['our' + h] = off(palm)
        o['his' + h] = off(local.applyQuaternion(his.hand).add(his.W).applyMatrix4(M))
        o['sh' + h] = off(wp(rig.bones['upperarm_' + h]))
        void w
      }
      o.far = Math.min(o.shL, o.shR) - (rig.dims.upperArm + rig.dims.forearm + 0.5)
      return o
    }
    /** How deep the shaft is in his own thighs and trunk (capsules on his bones, ft). */
    const inside = (rig) => {
      const B = rig.bones, e = B.stick.matrixWorld.elements, a = new V(e[12], e[13], e[14]), up = new V(e[4], e[5], e[6]), at = (n) => wp(B[n])
      const caps = [[at('thigh_L'), at('shin_L'), 0.28], [at('thigh_R'), at('shin_R'), 0.28], [at('hips'), at('neck'), 0.4]]
      let deep = 0
      for (let i = 0; i <= 40; i++) { const p = a.clone().addScaledVector(up, (rig.dims.stickLen * i) / 40); for (const [s, t, r] of caps) { const d = t.clone().sub(s), k = Math.max(0, Math.min(1, p.clone().sub(s).dot(d) / d.lengthSq())); deep = Math.max(deep, r - p.distanceTo(d.multiplyScalar(k).add(s))) } }
      return deep
    }
    const fix = (x) => +x.toFixed(2)
    const KINDS = { 'top glove off': [0.35, (o, top) => o['his' + top]], 'low glove off': [0.35, (o, top) => o['his' + (top === 'L' ? 'R' : 'L')]], 'out of reach': [0, (o) => o.far], 'blade off the ice': [0.5, (o) => o.blade], adrift: [0.05, (o) => o.adrift] }
    window.__one = (i, at) => {
      const F = R.faceoffs[i], out = { i, t: fix(F.t), set: fix(F.set - F.t), n: 0, held: 0, ev: [], trace: [], puck: 0, set: 0, through: 0 }
      const w = why.findLast((e) => { const t = window.__clockOf ? window.__clockOf(e) : null; return t !== null && t <= F.t }); out.why = w?.type ?? ''
      const from = at ?? Math.max(0, F.deadFrom > 0 ? Math.max(F.deadFrom - 0.5, F.t - lead) : 0, F.t - lead)
      R.seekFraction(from / window.__duration); R.setSpeed(1); R.play(); S.stuck = 0
      const live = new Map()
      if (at === undefined) for (let k = 0; k < 30; k++) step()
      const until = at === undefined ? F.t + 2 : at + 1
      while (R.clockPos < until && S.stuck < 200) {
        const c0 = R.clockPos; step(); if (R.clockPos <= c0) { S.stuck++; if (!R.playing) R.play() } else S.stuck = 0
        const t = R.clockPos - F.t
        // (the puck in the linesman's fingers, a hand's length down the drawn arm)
        const l = R.dropperFor.get(F.t)
        if (at === undefined && l && R.foHeld === F.t && t < -0.3 && R.puckMesh.visible) {
          const sk = l.rig.mesh.skeleton; sk.update?.()
          const his = sk.armBones ? sk.armBones('R', true).W.applyMatrix4(l.rig.mesh.matrixWorld) : wp(l.rig.bones.hand_R)
          const d = his.distanceTo(R.puckMesh.position)
          if (d > out.puck) { out.puck = d; out.puckT = fix(t) }
        }
        for (const m of [...R.homePoses, ...R.awayPoses]) {
          const rig = m.rig, id = m.playerId
          if (!rig.visible || rig.goalie || !id || !rig.stick || R.parked.has(rig) || m.mode === 'idle' || m.climb) continue
          out.n++
          const o = look(m), top = rig.mirrorW > 0.5 ? 'L' : 'R', playing = m.layer?.playing ?? []
          const role = id === F.winner || id === F.loser ? 'centre' : R.foRoles.get(id) ?? (m.mode === 'play' ? 'out' : m.mode)
          if (at === undefined && role === 'centre' && t > -1.5 && t < 0.6) { out.set++; const d = inside(rig); if (d > 0.1) out.through++ }
          const one = Math.max(rig.rideStat?.free ?? 0, m.gripW?.oneHand ?? 0), down = !!R.hitPhys?.isActive(rig) || !!R.fightSolver?.owns(rig)
          if (trace && id === trace) out.trace.push([fix(t), rig.gripState, playing.join('+'), fix(one), fix(o.hisL), fix(o.hisR), fix(o.ourL), fix(o.ourR), fix(o.blade), fix(o.far), fix(Math.hypot(m.vx, m.vz))])
          if (down) continue
          for (const [k, [lim, of]] of Object.entries(KINDS)) {
            if (k === 'low glove off' && one > 0.02) continue
            const size = of(o, top)
            if (!(size > lim)) continue
            const key = id + k, was = live.get(key)
            const row = { size: fix(size), t: fix(t), state: rig.gripState ?? '', playing: playing.join('+'), role, our: fix(k[0] === 't' ? o['our' + top] : o['our' + (top === 'L' ? 'R' : 'L')]), tall: fix(rig.root.scale.y), v: fix(Math.hypot(m.vx, m.vz)), oneHand: fix(one) }
            if (was && R.clockPos - was.till < 0.15) { was.till = R.clockPos; was.s = fix(was.till - was.b); was.n++; if (size > was.size) Object.assign(was, row) }
            else { const e = { id, k, from: fix(t), b: R.clockPos, till: R.clockPos, s: 0, n: 1, ...row }; live.set(key, e); out.ev.push(e) }
          }
        }
      }
      return out
    }
    return R.faceoffs.length
  }, { pace: f('pace', '60'), trace: f('trace', ''), lead: Number(f('lead', 12)) })
  const ids = [...Array(n).keys()].filter((i) => (!only || only.includes(i)) && i % Number(f('every', 1)) === 0).slice(0, Number(f('n', 99)))
  let pics = 0, puck = 0, set = 0, through = 0
  for (const i of ids) {
    const r = await p.evaluate((i) => window.__one(i), i)
    pics += r.n; puck = Math.max(puck, r.puck); set += r.set; through += r.through
    if (r.puck > 1) console.log(`${seed} #${i} drop ${r.t}: the puck ${r.puck.toFixed(2)} ft from the linesman's wrist at ${r.puckT}`)
    for (const e of r.ev) all.push({ seed, i, drop: r.t, ...e })
    for (const x of r.trace) console.log(x.join(' '))
    if (process.argv.includes('--seek')) for (const d of [-1.2, -0.3, 0.1, 0.5, 1.2]) { const q = await p.evaluate(([i, t]) => window.__one(i, t), [i, r.t + d]); for (const e of q.ev) all.push({ seed, i, drop: r.t, seek: d, ...e }) }
  }
  await p.close()
  console.log(`seed ${seed}: ${ids.length} faceoffs, ${pics} man-pictures; the puck at most ${puck.toFixed(2)} ft from the linesman's wrist; a centre's shaft in his own legs or trunk in ${through} of ${set} pictures of the set`)
}
await b.close()
for (const e of all) { const k = `${e.seek === undefined ? '' : 'after a seek: '}${e.k}`, s = ((sum[k] ??= {})[e.role] ??= [0, 0]); s[0]++; s[1] += e.s }
console.log('\ntimes (seconds)'); for (const [k, o] of Object.entries(sum)) console.log(k.padEnd(34), Object.entries(o).map(([r, [c, s]]) => `${r} ${c} (${s.toFixed(1)})`).join('  '))
all.sort((a, c) => c.size * Math.min(1, 0.1 + c.s) - a.size * Math.min(1, 0.1 + a.s))
for (const e of all.slice(0, Number(f('list', 30)))) console.log(`${e.seed} #${e.i} drop ${e.drop} ${e.id}`.padEnd(30), `${e.k} ${e.size}`.padEnd(24), `from ${e.from} for ${e.s} s, worst ${e.t}`.padEnd(36), e.role, `ours ${e.our} v ${e.v} scale ${e.tall} one ${e.oneHand}`, '|', e.state, e.playing, e.seek === undefined ? '' : 'SEEK ' + e.seek)
if (f('json', '')) writeFileSync(f('json', ''), JSON.stringify(all))
