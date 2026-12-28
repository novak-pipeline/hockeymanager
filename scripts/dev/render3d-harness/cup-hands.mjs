// The scenes after a game, frame by frame, measured on the men as they are DRAWN (drawn-hands.js; nothing is rendered). For every hand: its
// turn along the forearm, the wrist's bend to palm or back and to its sides (deg, 0 = straight, thumb where the elbow folds to), how far the
// palm is from what it holds and how far off it looks; for every clasp: palm to palm; and how fast hands and elbows go. Limits: LIMIT below.
//   R3D_PORT=5291 node scripts/dev/render3d-harness/cup-hands.mjs [--q=after=won|after=lost|after=series] [--seed=3,4] [--fps=30]
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const LIMIT = { turn: 85, flex: 62, side: 27, off: 0.12, face: 35 }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
for (const seed of opt('seed', '3').split(',')) for (const q of opt('q', 'after=series|after=won|after=lost').split('|')) {
  const p = await b.newPage({ viewport: { width: 640, height: 360 } })
  p.on('pageerror', (e) => { console.log('ERR', String(e.stack ?? e).slice(0, 900)); process.exitCode = 1; void b.close() })
  await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
  await p.addInitScript(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'drawn-hands.js'), 'utf8'))
  await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5208}/?hud=0&w=640&h=360&seed=${seed}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&${q}`)
  await p.waitForFunction(() => '__pregame' in window && window.__duration > 0, null, { timeout: 240000 })
  const out = await p.evaluate(({ fps, LIMIT }) => {
    const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.composer.render = () => {}
    let now = performance.now(); performance.now = () => now
    window.__pregame()
    const S = window.__show, rows = {}, was = new Map(), KEYS = ['turn', 'flex', 'side', 'off', 'face', 'hand', 'elbow', 'clasp']
    let part = '', frames = 0
    const row = (n) => (rows[n] ??= Object.fromEntries([['n', 0], ['bad', 0], ...KEYS.map((k) => [k, [0, '']])]))
    while (R.clockPos < -0.2 && frames++ < fps * 200) {
      now += 1000 / fps; R.animLoop(now)
      const s = R.clockPos + S.secs, pt = S.parts.find((x) => s < x.to) ?? S.parts.at(-1), r = row(pt.name), t = (s - pt.from).toFixed(2)
      if (pt.name !== part) { part = pt.name; was.clear() }
      const all = window.__drawnHands(R), top = (k, v, who) => { if (Math.abs(v) > Math.abs(r[k][0])) r[k] = [v, `${who} ${t}`] }, seen = new Set()
      for (const x of all) {
        const who = `${x.id} ${x.h}`, o = was.get(who)
        r.n++; seen.add(who)
        top('turn', x.turn, who); top('flex', x.flex, who); top('side', x.side, who)
        if (x.hold && !x.hold.closed) { top('off', x.hold.off, who); top('face', x.hold.face, who) }
        if (Math.abs(x.turn) > LIMIT.turn || Math.abs(x.flex) > LIMIT.flex || Math.abs(x.side) > LIMIT.side || (x.hold && !x.hold.closed && (x.hold.off > LIMIT.off || x.hold.face > LIMIT.face))) r.bad++
        if (o) { top('hand', x.mid.distanceTo(o.mid) * fps, who); top('elbow', x.E.distanceTo(o.E) * fps, who) }
        was.set(who, x)
      }
      for (const k of [...was.keys()]) if (!seen.has(k)) was.delete(k)
      // (two right hands told to be in one place: how far palm is from palm in the picture)
      const right = all.filter((x) => x.h === 'R' && x.hold)
      right.forEach((x, i) => { for (const y of right.slice(i + 1)) if (Math.hypot(...x.hold.p.map((v, k) => v - y.hold.p[k])) < 0.15) top('clasp', x.mid.distanceTo(y.mid), `${x.id}+${y.id}`) })
    }
    return { frames, rows }
  }, { fps: Number(opt('fps', 30)), LIMIT })
  console.log(q, 'seed', seed, out.frames, 'frames')
  console.log(['part', 'bad/all', 'turn', 'flex', 'side', 'off ft', 'face', 'clasp ft', 'hand ft/s', 'elbow ft/s'].join(' | '))
  const f = ([v, at], d) => `${v.toFixed(d)} (${at})`
  for (const [k, r] of Object.entries(out.rows)) console.log([k, `${r.bad}/${r.n}`, f(r.turn, 0), f(r.flex, 0), f(r.side, 0), f(r.off, 2), f(r.face, 0), f(r.clasp, 2), f(r.hand, 0), f(r.elbow, 0)].join(' | '))
  await p.close()
}
await b.close()
