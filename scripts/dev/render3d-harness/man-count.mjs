// How often is each function called for one picture (exact counts from Chrome), who asks for the bones' places, and which functions does
// Chrome compile again and again? In a playing match, wide camera. Silent.
//   R3D_PORT=5204 node scripts/dev/render3d-harness/man-count.mjs [--at=82] [--frames=60] [--top=90] [--deopt=1]
import { chromium } from 'playwright-core'
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const frames = +f('frames', 60), deopt = f('deopt', '') === '1'
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1940,1180', '--window-position=-4000,-4000', '--disable-gpu-vsync', '--disable-frame-rate-limit', ...(deopt ? ['--no-sandbox', '--js-flags=--allow-natives-syntax'] : [])] })
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
p.on('pageerror', (e) => console.log('page error', String(e)))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5204}/?hud=0&w=1920&h=1080&seed=3&engine=agent&model=owner&kits=1&cam=broadcast&style=tvBroadcast`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 }); await p.waitForTimeout(1500)
await p.evaluate((at) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  let c = 1000; window.__step = (k) => { for (let i = 0; i < k; i++) R.animLoop((c += 1000 / 60)) }
  R.seekFraction(at / window.__duration); R.setSpeed(1); R.play(); window.__step(300)
}, +f('at', 82))
if (deopt) {
  // %GetOptimizationStatus: bit 4 = optimized, 5 = maglev, 6 = turbofan
  console.log(await p.evaluate(() => {
    const st = new Function('g', 'return %GetOptimizationStatus(g)'), R = window.__r3d, out = {}
    const look = (o, tag) => { for (let q = Object.getPrototypeOf(o); q && q !== Object.prototype && q.constructor.name !== 'EventDispatcher'; q = Object.getPrototypeOf(q)) for (const k of Object.getOwnPropertyNames(q)) { const d = Object.getOwnPropertyDescriptor(q, k); if (typeof d.value === 'function' && k !== 'constructor') out[`${tag}.${k}`] ??= d.value } }
    look(R, 'R'); look(R.allPoses()[0].rig, 'rig'); look(R.allPoses()[0].rig.bones.hips, 'bone')
    const seen = Object.fromEntries(Object.entries(out).map(([k, g]) => [k, [st(g)]]))
    for (let i = 0; i < 12; i++) { window.__step(20); for (const [k, g] of Object.entries(out)) seen[k].push(st(g)) }
    const kind = (s) => s & 64 ? 'T' : s & 32 ? 'M' : s & 16 ? 'O' : '-'
    return ['updatePose', 'apply', 'renderAt', 'syncSide', 'animLoop', 'habitFor', 'gripFor', 'seatTop', 'rideGrips', 'followArm', 'place', 'updateMatrixWorld', 'updateMatrix', 'inertialize', 'updateOfficials', 'updateBench', 'groundStick', 'skatesDown', 'passFor', 'coreFor', 'settleTwist', 'holdArm', 'poseBench', 'syncBlobs']
      .flatMap((n) => Object.entries(seen).filter(([k]) => k.endsWith('.' + n)).map(([k, s]) => k.padEnd(28) + s.map(kind).join(' ') + '   ' + s.at(-1).toString(2))).join('\n')
  }))
} else {
  const cdp = await p.context().newCDPSession(p)
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.startPreciseCoverage', { callCount: true, detailed: false })
  await p.evaluate((k) => window.__step(k), frames)
  const { result } = await cdp.send('Profiler.takePreciseCoverage')
  await cdp.send('Profiler.stopPreciseCoverage')
  const rows = []
  for (const s of result) { const file = s.url.split('?')[0].split('/').pop(); for (const g of s.functions) if (g.functionName && g.ranges[0].count / frames >= 1) rows.push([g.ranges[0].count / frames, g.functionName, file]) }
  rows.sort((x, y) => y[0] - x[0])
  for (const [n, g, file] of rows.slice(0, +f('top', 90))) console.log(n.toFixed(0).padStart(7), g, file)
  // who asks for the bones
  console.log(await p.evaluate(() => {
    const R = window.__r3d, proto = Object.getPrototypeOf(R.allPoses()[0].rig.bones.spine), was = proto.place, by = new Map()
    Error.stackTraceLimit = 30
    proto.place = function () { const s0 = this.stamp; was.call(this); const l = new Error().stack.split('\n').slice(2).map((x) => x.trim().match(/^at (?:async )?(\S+) .*?([\w.-]+)(?:\?[^:]*)?:(\d+):\d+\)?$/)).filter((m) => m && !/rigBone|chunk-/.test(m[2])); const k = l.slice(0, 2).map((m) => `${m[1]}:${m[3]}`).join(' < '); const e = by.get(k) ?? [0, 0]; e[0]++; if (this.stamp !== s0) e[1]++; by.set(k, e) }
    window.__step(6); proto.place = was
    let all = 0, mv = 0; for (const [a, m] of by.values()) { all += a; mv += m }
    return `bone places asked ${(all / 6).toFixed(0)} a picture, moved ${(mv / 6).toFixed(0)}\n` + [...by].sort((x, y) => y[1][0] - x[1][0]).slice(0, 45).map(([k, [a, m]]) => `${(a / 6).toFixed(0).padStart(6)} asked ${(m / 6).toFixed(0).padStart(6)} moved  ${k}`).join('\n')
  }))
}
await b.close()
