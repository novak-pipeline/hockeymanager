// What does each thing in the wide picture cost the processor? One page, one game: things are switched off in turns, eight pictures
// each (--turn=), and every turn is held against the untouched turns beside it, so a busy PC hits both alike. Silent.
//   R3D_PORT=5204 node scripts/dev/render3d-harness/price-list.mjs [--rounds=40] [--at=82,1100] [--only=<part of a name>,...]
import { chromium } from 'playwright-core'
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1940,1180', '--window-position=-4000,-4000', '--disable-gpu-vsync', '--disable-frame-rate-limit'] })
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
p.on('pageerror', (e) => console.log('page error', String(e)))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5204}/?hud=0&w=1920&h=1080&seed=3&engine=agent&model=owner&kits=1&cam=broadcast&style=tvBroadcast`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 }); await p.waitForTimeout(1500)
const out = await p.evaluate(({ rounds, ats, only, turn }) => {
  const R = window.__r3d, r = R.renderer, gl = r.getContext(), px = new Uint8Array(4)
  r.setAnimationLoop(null); R.adaptQuality = () => {}
  let clock = 1000, n = 0
  const mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1]
  const frames = (k) => { const ms = []; for (let i = 0; i < k; i++) { n++; const t = performance.now(); R.animLoop((clock += 1000 / 60)); ms.push(performance.now() - t); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px) } const s = ms.slice(k >> 2).sort((a, b) => a - b); return s.slice(0, Math.ceil(s.length * 0.8)).reduce((a, x) => a + x, 0) / Math.ceil(s.length * 0.8) } // (the slowest fifth is the PC's other work)
  const swap = (o, k, v) => () => { const own = Object.hasOwn(o, k), was = o[k]; o[k] = v(was); return () => { if (own) o[k] = was; else delete o[k] } }
  // (hidden by layer, not by `visible`, which the game sets itself)
  const hide = (pick) => () => { const was = []; R.scene.traverse((o) => { if (o.layers.mask && pick(o)) { was.push([o, o.layers.mask]); o.layers.mask = 0 } }); return () => { for (const [o, m] of was) o.layers.mask = m } }
  const under = (g) => { const s = new Set(); g.traverse((o) => s.add(o)); return s }
  const men = new Set(R.batch.rigs.map((x) => x.mesh)), bench = new Set(R.benchFigs().map((x) => x.rig.mesh)), arena = under(R.arena.group)
  const THINGS = {
    'mirror pass': swap(R, 'renderReflection', () => () => {}),
    'mirror every second picture': swap(R, 'renderReflection', () => function () { if (n & 1) Object.getPrototypeOf(R).renderReflection.call(R) }),
    'shadow maps': swap(r.shadowMap, 'render', () => () => {}),
    'stick shafts': hide((o) => o.name === 'stick-shafts'),
    'near fans': hide((o) => o.name === 'people-near'),
    'men on the ice, all draws': hide((o) => men.has(o) && !bench.has(o)),
    'bench men, draws': hide((o) => bench.has(o)),
    'arena, all draws': hide((o) => arena.has(o)),
    'updateOfficials': swap(R, 'updateOfficials', () => () => {}),
    'updateBench': swap(R, 'updateBench', () => () => {}),
    'far men posed ahead': () => { const s = R.halfSwitch; if (!s) return () => {}; const was = s.mode; s.mode = 'on'; return () => { s.mode = was } },
    'cloth': swap(R, 'cloth', () => []),
    'poses of all men (renderAt)': swap(R, 'renderAt', () => () => {}),
    'nothing (check)': () => () => {},
  }
  const got = {}, whole = []
  for (const at of ats) {
    R.seekFraction(at / window.__duration); R.setSpeed(1); R.play(); frames(90)
    let before = frames(turn)
    for (let k = 0; k < rounds; k++) for (const [name, off] of Object.entries(THINGS)) {
      if (only && !only.split(',').some((o) => name.includes(o))) continue
      const back = off(), t = frames(turn); back()
      const after = frames(turn); (got[name] ??= []).push((before + after) / 2 - t); whole.push(after); before = after
    }
  }
  return { whole: mid(whole), rows: Object.entries(got).map(([k, a]) => { const s = [...a].sort((x, y) => x - y); return [k, mid(a), s[Math.floor(s.length * 0.25)], s[Math.floor(s.length * 0.75)]] }), gl: gl.getError() }
}, { rounds: +f('rounds', 40), ats: f('at', '82,1100').split(',').map(Number), only: f('only', ''), turn: +f('turn', 8) })
console.log(`whole picture ${out.whole.toFixed(2)} ms, GL error ${out.gl}`)
for (const [k, m, lo, hi] of out.rows.sort((x, y) => y[1] - x[1])) console.log(`${m.toFixed(2).padStart(6)} ms  (half of the turns ${lo.toFixed(2)} to ${hi.toFixed(2)})  ${k}`)
await b.close()
