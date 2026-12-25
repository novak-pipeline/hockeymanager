// The pictures between, when men far from the puck are posed 20 times a second (halfRate.ts): does a planted skate slide, does a hand
// leave the shaft, does a man go on evenly from picture to picture (against men posed on every picture)? And how many rest. Draws nothing. Silent.
//   R3D_PORT=5204 node scripts/dev/render3d-harness/half-truth.mjs [--seed=3] [--at=82,600,1100,1739] [--secs=20] [--hz=60] [--every=0.05: seconds between real poses]
import { chromium } from 'playwright-core'
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1300,800', '--window-position=-4000,-4000', '--disable-gpu-vsync', '--disable-frame-rate-limit'] })
const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
p.on('pageerror', (e) => console.log('page error', String(e)))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5204}/?hud=0&w=1280&h=720&seed=${f('seed', 3)}&engine=agent&model=owner&kits=1&cam=broadcast&style=tvBroadcast&half=1`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 }); await p.waitForTimeout(1500)
const out = await p.evaluate(({ ats, secs, hz, every }) => {
  const R = window.__r3d, V = R.camera.position.constructor
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.composer.render = () => {}; R.renderReflection = () => {}
  if (every) R.halfEvery.s = every
  let clock = 1000
  const at = (o) => new V().setFromMatrixPosition(o.matrixWorld)
  const look = (r) => {
    const B = r.bones, heel = at(B.stick), up = new V().setFromMatrixColumn(B.stick.matrixWorld, 1).normalize()
    const off = (h) => { const d = at(h).sub(heel); return d.addScaledVector(up, -d.dot(up)).length() }
    return { p: ['hips', 'head', 'foot_L', 'foot_R', 'hand_L', 'hand_R', 'stick'].map((n) => at(B[n])), off: [off(B.hand_L), off(B.hand_R)] }
  }
  const mid = {}, full = {}, slide = [], hand = [], wasHand = [], names = ['hips', 'head', 'foot_L', 'foot_R', 'hand_L', 'hand_R', 'stick'], share = []
  names.forEach((n) => (mid[n] = []))
  const worst = []
  for (const t0 of ats) {
    R.seekFraction(t0 / window.__duration); R.setSpeed(1); R.play()
      // the truth: each far man's own real poses, and what is drawn between them. Off the straight line between the two real places, a
    // foot's or a hand's path bends either way, so what counts is the drawn step: how evenly it goes on from picture to picture
    const past = new Map()
    for (let i = 0; i < secs * hz; i++) {
      R.animLoop((clock += 1000 / hz))
      const men = [...R.homePoses, ...R.awayPoses].filter((q) => q.rig.visible && q.mode === 'play')
      share.push(men.length ? men.filter((q) => R.satOut.has(q)).length / men.length : 0)
      for (const q of men) {
        const m = R.halfRate?.men.get(q.rig), now = { ...look(q.rig), id: q.playerId, far: !!m?.between }, l = past.get(q) ?? []
        l.push(now); if (l.length > 3) l.shift(); past.set(q, l)
        if (l.length < 3 || l.some((e) => e.id !== now.id)) continue
        const [a, b2, c] = l, far = l.every((e) => e.far), S = far ? mid : full
        names.forEach((n, k) => { const d = b2.p[k].distanceTo(new V().addVectors(a.p[k], c.p[k]).multiplyScalar(0.5)); (S[n] ??= []).push(d); if (far) worst.push([+d.toFixed(3), n, +R.clockPos.toFixed(2), q.playerId]) })
        if (!m?.between) continue
        // his two real poses, put on him for a moment
        const put = (arr) => { m.parts.forEach((o, i) => { o.position.fromArray(arr, i * 7); o.quaternion.fromArray(arr, i * 7 + 3) }); m.parts[0].updateMatrixWorld(true); return look(q.rig) }
        const A = put(m.was), B = put(m.now); R.halfRate.draw(m, R.clockPos)
        for (const k of [2, 3]) { const go = Math.hypot(A.p[k].x - B.p[k].x, A.p[k].z - B.p[k].z); if (go < 0.05) slide.push(Math.max(0, Math.hypot(now.p[k].x - A.p[k].x, now.p[k].z - A.p[k].z) - go)) }
        for (const h of [0, 1]) if (A.off[h] < 0.7 && B.off[h] < 0.7) { hand.push(Math.max(0, now.off[h] - Math.max(A.off[h], B.off[h]))); wasHand.push(Math.abs(A.off[h] - B.off[h])) }
      }
    }
  }
  const q = (xs) => { const s = [...xs].sort((x, y) => x - y), g = (u) => (s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * u))].toFixed(4) : null); return `n ${s.length}  half ${g(0.5)}  95% ${g(0.95)}  99.9% ${g(0.999)}  most ${g(1)}` }
  return [`men resting: ${(100 * share.reduce((x, y) => x + y, 0) / share.length).toFixed(0)}% of the skaters in a picture`,
    ...names.flatMap((n) => [`uneven step, ${n.padEnd(7)} ft, drawn between: ${q(mid[n])}`, `${' '.repeat(21)}   posed each picture: ${q(full[n] ?? [])}`]), `planted skate slides, ft: ${q(slide)}`, `hand further off the shaft than in the real pictures, ft: ${q(hand)}`, `(what it changes between real pictures: ${q(wasHand)})`,
    ...worst.sort((x, y) => y[0] - x[0]).slice(0, 12).map((w) => 'worst ' + w.join(' '))].join('\n')
}, { ats: f('at', '82,600,1100,1739').split(',').map(Number), secs: +f('secs', 20), hz: +f('hz', 60), every: +f('every', 0) })
console.log(out)
await b.close()
