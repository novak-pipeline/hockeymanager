// Which lines ask for a man's world matrices, how many bones each ask walks, and how often it moves nothing. Counts only, so a busy PC does not
// matter; the times at the end are of this PC now. Silent.
//   R3D_PORT=5304 node scripts/dev/render3d-harness/pass-count.mjs [--at=82,600,1100,1739] [--frames=120] [--seed=3] [--top=40]
// whole = a walk down over everything under a bone or a man; chain = a walk up to the root (getWorldQuaternion, getWorldPosition, updateWorldMatrix).
// "never" = not one bone moved in any of its calls: that call can go. The line is the one Vite serves, printed so it can be found.
import { chromium } from 'playwright-core'
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const ats = f('at', '82,600,1100,1739').split(',').map(Number), port = process.env.R3D_PORT ?? '5304'
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1940,1180', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
try {
  const page = await b.newPage({ viewport: { width: 1920, height: 1080 } })
  page.on('pageerror', (e) => console.log('page error', String(e)))
  await page.goto(`http://localhost:${port}/?hud=0&w=1920&h=1080&seed=${f('seed', 3)}&engine=agent&model=owner&kits=1&cam=broadcast&style=tvBroadcast`)
  await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 }); await page.waitForTimeout(1500)
  const r = await page.evaluate(async ([ats, frames]) => {
    const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
    let clock = 1000; const step = (k) => { for (let i = 0; i < k; i++) { clock += 1000 / 60; R.animLoop(clock) } }
    const men = R.allPoses().map((p) => p.rig), P = Object.getPrototypeOf(men[0].bones.hips), was = { place: P.place, um: P.updateMatrixWorld, uw: P.updateWorldMatrix, gq: P.getWorldQuaternion }
    const by = new Map(); let now = null, on = false
    const line = () => { const s = new Error().stack.split('\n').slice(3).find((l) => !/pass-count|rigBone|three|<anonymous>|evaluate|UtilityScript/.test(l)) ?? '?'; return s.trim().replace(/^at /, '').replace(/https?:\/\/[^/]+/, '').replace(/\?[^:)]*/, '') }
    const ask = (kind, run) => { if (!on || now) return run(); const k = `${kind} ${line()}`; let e = by.get(k); if (!e) by.set(k, (e = { n: 0, still: 0, bones: 0, moved: 0 })); now = { b: 0, m: 0 }; try { return run() } finally { e.n++; e.bones += now.b; e.moved += now.m; if (!now.m) e.still++; now = null } }
    P.place = function () { const s = this.stamp; was.place.call(this); if (now) { now.b++; if (this.stamp !== s) now.m++ } }
    P.updateMatrixWorld = function (x) { return ask('whole', () => was.um.call(this, x)) }
    P.updateWorldMatrix = function (u, d) { return ask(d ? 'whole' : 'chain', () => was.uw.call(this, u, d)) }
    P.getWorldQuaternion = function (q) { return ask('chain', () => was.gq.call(this, q)) }
    for (const r of men) for (const [k, whole] of [['updateMatrixWorld', () => true], ['updateWorldMatrix', (u, d) => d]]) { const own = r.root[k]; r.root[k] = function (...a) { return ask(whole(...a) ? 'whole' : 'chain', () => own.apply(this, a)) } }
    let pics = 0
    for (const at of ats) { R.seekFraction(at / window.__duration); R.setSpeed(1); R.play(); on = false; step(60); on = true; step(frames); pics += frames }
    on = false; P.place = was.place; P.updateMatrixWorld = was.um; P.updateWorldMatrix = was.uw; P.getWorldQuaternion = was.gq
    for (const r of men) { delete r.root.updateMatrixWorld; delete r.root.updateWorldMatrix }
    const r0 = men[1], q = r0.bones.hips.quaternion.clone(), time = (k, fn) => { const best = []; for (let j = 0; j < 9; j++) { const t = performance.now(); for (let i = 0; i < k; i++) fn(); best.push((performance.now() - t) / k) } return Math.min(...best) }
    let bones = 0; r0.root.traverse(() => bones++)
    return { pics, bones, rows: [...by], whole: time(400, () => r0.root.updateMatrixWorld(true)), chain: time(4000, () => r0.bones.hand_R.getWorldQuaternion(q)) }
  }, [ats, +f('frames', 120)])
  const src = new Map(), text = async (k) => { const m = /(\/[^\s():]+):(\d+):\d+/.exec(k); if (!m) return ''; if (!src.has(m[1])) src.set(m[1], (await (await fetch(`http://localhost:${port}${m[1]}`)).text()).split('\n')); return (src.get(m[1])[m[2] - 1] ?? '').trim().slice(0, 110) }
  const sum = (kind, k) => r.rows.filter(([n]) => n.startsWith(kind)).reduce((a, [, e]) => a + e[k], 0) / r.pics
  for (const kind of ['whole', 'chain']) console.log(`${kind}: ${sum(kind, 'n').toFixed(0)} asks a picture, ${sum(kind, 'still').toFixed(0)} of them move nothing; ${sum(kind, 'bones').toFixed(0)} bones walked, ${sum(kind, 'moved').toFixed(0)} moved`)
  console.log(`one whole walk of a still man (${r.bones} parts) ${(1000 * r.whole).toFixed(1)} us, one chain from a still hand ${(1000 * r.chain).toFixed(2)} us, the quickest of nine`)
  console.log('  asks/picture  moves nothing  bones/ask   line')
  for (const [k, e] of r.rows.sort((x, y) => y[1].bones - y[1].moved - (x[1].bones - x[1].moved)).slice(0, +f('top', 40))) console.log(`${(e.n / r.pics).toFixed(1).padStart(10)} ${e.still === e.n ? '     never' : ((100 * e.still) / e.n).toFixed(0).padStart(9) + '%'} ${(e.bones / e.n).toFixed(0).padStart(9)}   ${k}\n${' '.repeat(35)}${await text(k)}`)
} finally { await b.close() }
