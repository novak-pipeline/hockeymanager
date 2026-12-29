// What the heads of made-up men cost a game that is already running: all of both teams and benches at once, other men every round. Silent.
// `<pack>` = a folder of packed heads (scripts/faces/pack.py write_head) inside the project, which vite serves.
//   R3D_PORT=5201 node scripts/dev/render3d-harness/heads-arrive.mjs <pack> [--rounds=5] [--cam=broadcast] [--slow=4 (a processor that many times slower)]
import { createRequire } from 'node:module'
import { readdirSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), pack = args[0], opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const men = readdirSync(pack).filter((f) => /^dhm-\d+\.json$/.test(f)).map((f) => f.slice(0, 8))
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
p.on('console', (m) => { if (/face of his own/.test(m.text())) console.log(m.text().slice(0, 200)) })
p.on('pageerror', (e) => console.log('page error', String(e).slice(0, 300)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5193}/?hud=0&w=1920&h=1080&seed=3&engine=agent&model=owner&kits=1&cam=${opt('cam', 'broadcast')}&style=arenaLights`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
await p.waitForTimeout(4000)
if (opt('slow', '')) await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: Number(opt('slow', 1)) })
const at = await p.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).find((n) => /render3d\/manFace\.ts/.test(n)))
const out = await p.evaluate(async ({ at, men, pack, rounds }) => {
  const R = window.__r3d, M = await import(at), took = [], sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  // (the server may have unzipped it already)
  const raw = async (u) => { const z = await (await fetch(u)).blob(), top = new Uint8Array(await z.slice(0, 2).arrayBuffer()); return new Uint8Array(await (top[0] === 0x1f && top[1] === 0x8b ? new Response(z.stream().pipeThrough(new DecompressionStream('gzip'))) : z).arrayBuffer()) }
  M.setHeadSource(async (key) => {
    const t = performance.now(), id = key.split('@')[0], u = `/@fs/${pack}/${id}`
    const [shape, json, picture] = await Promise.all([raw(`${u}.shape.gz`), fetch(`${u}.json`).then((r) => r.json()), fetch(`${u}.a28.webp`).then((r) => r.blob())])
    took.push(performance.now() - t)
    return { shape: shape.buffer, info: json.ages['28'], picture }
  })
  R.play()
  // the renderer's own loop runs; every picture's distance from the last, and how long its work held the page
  const seen = []; let last = 0
  const loop = R.animLoop.bind(R); R.animLoop = (t) => { const a = performance.now(); loop(t); const e = performance.now(); seen.push([e, a - last, e - a]); last = a }
  const span = (from, to) => { const s = seen.filter(([t]) => t > from && t < to), d = s.map((x) => x[1]).sort((x, y) => x - y), c = s.map((x) => x[2]).sort((x, y) => x - y), q = (a, k) => +(a[Math.min(a.length - 1, Math.floor(a.length * k))] ?? 0).toFixed(1); return { pictures: s.length, middle: q(d, .5), p99: q(d, .99), worst: q(d, 1), work: q(c, .5), worstWork: q(c, 1) } }
  await sleep(3000)
  const worn = () => [...R.allPoses().map((x) => x.rig), ...R.benchFigs().map((x) => x.rig)].filter((r) => { const m = [r.mesh.material].flat(); return m.some((x) => x?.userData?.face?.uManOn.value === 1) }).length
  const res = []; let next = 0
  for (let k = 0; k < rounds; k++) {
    const t0 = performance.now(); await sleep(4000); const quiet = span(t0, performance.now()); took.length = 0
    const who = new Map(), head = (id) => { if (!who.has(id)) who.set(id, `${men[next++ % men.length]}@28`); return who.get(id) }
    const before = R.renderer.info.memory.textures, t1 = performance.now(); R.setHeads(head); const asked = performance.now() - t1
    let n = -1, all = 0; for (let i = 0; i < 4000; i++) { const w = worn(); if (w !== n) { n = w; all = performance.now() - t1 } await sleep(10); if (performance.now() - t1 > (w >= who.size && who.size ? 1500 : 8000)) break }
    await sleep(1500); res.push({ men: who.size, worn: n, allOnAfter: Math.round(all), askTook: +asked.toFixed(1), quiet, arriving: span(t1, t1 + Math.max(4000, all)), justThen: span(t1, t1 + all + 100), textures: [before, R.renderer.info.memory.textures], held: M.facesHeld(), heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6) })
  }
  return res
}, { at, men, pack: pack.replace(/\\/g, '/'), rounds: Number(opt('rounds', 5)) })
for (const r of out) console.log(JSON.stringify(r))
const med = (f) => { const a = out.map(f).sort((x, y) => x - y); return a[a.length >> 1] }
for (const k of ['quiet', 'arriving', 'justThen']) console.log(k.padEnd(9), 'worst picture (median of the rounds)', med((r) => r[k].worst), 'ms; most work on the page in one picture', med((r) => r[k].worstWork), 'ms, never more than', Math.max(...out.map((r) => r[k].worstWork)))
console.log('all on after', med((r) => r.allOnAfter), 'ms; textures', out[0].textures[0], '->', out.at(-1).textures[1], '; heap MB', out.map((r) => r.heapMB).join(' '))
await b.close()
