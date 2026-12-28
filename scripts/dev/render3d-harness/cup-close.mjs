// Hands close up in the scenes after a game: a still of every hand that does something, at full size, from the show's own side and from beside it.
//   R3D_PORT=5291 node scripts/dev/render3d-harness/cup-close.mjs <outDir> --q=after=won --at=shake-captains:2.5,captain:4 [--who=p4 R,p35 R] [--max=6] [--ft=1.5]
//   --film=<part>:<from>:<secs>:<id h>  a film that stays on one hand (or the middle of `id h+id h`)
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const film = opt('film', ''), W = film ? Number(opt('w', 960)) : 440, H = film ? Math.round((W * 9) / 16) : 440, fps = 30
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: W, height: H } })
p.on('pageerror', (e) => { console.log('ERR', String(e.stack ?? e).slice(0, 900)); process.exitCode = 1; void b.close() })
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.addInitScript(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'drawn-hands.js'), 'utf8'))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5208}/?hud=0&w=${W}&h=${H}&seed=${opt('seed', '3')}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&${opt('q', 'after=won')}`, { timeout: 180000 })
await p.waitForFunction(() => '__pregame' in window && window.__duration > 0, null, { timeout: 240000 })
await p.waitForTimeout(2500)
await p.evaluate(({ W, H, fps }) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  let now = performance.now(); performance.now = () => now
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')
  window.__pregame(); R.ownerAtlasUp?.flush()
  const plain = R.composer.render.bind(R.composer), S = window.__show
  // (sharp from front to back, and whoever stands before the hand is cut away)
  if (R.lensPass) R.lensPass.enabled = false
  let near = 0.5
  const draw = (...a) => { if (R.lensPass) R.lensPass.enabled = false; const c = R.camera, was = c.near; c.near = near; c.updateProjectionMatrix(); plain(...a); c.near = was; c.updateProjectionMatrix() }
  const step = () => { R.composer.render = () => {}; R.setDebugCamera(null); R.animLoop((now += 1000 / fps)); R.composer.render = draw }
  const V = R.camera.position.constructor
  window.__goto = (part, t) => { const q = S.parts.find((x) => x.name === part || x.name.startsWith(part)); if (!q) return false; const to = q.from + t - S.secs; while (R.clockPos < to - 1e-6) step(); return true }
  window.__step = step
  /** The show's own lens, now. */
  const lens = () => { const c = S.camera(R.clockPos + S.secs).pose; return new V(c.px, c.py, c.pz) }
  window.__shoot = (mid, ft, view, type = 'image/png') => {
    const d = lens().sub(mid); d.y *= 0.6; d.normalize()
    if (view === 'side') { d.y = 0.25; d.applyAxisAngle(new V(0, 1, 0), 1.2).normalize() }
    if (view === 'other') { d.y = 0.25; d.applyAxisAngle(new V(0, 1, 0), Math.PI) }
    if (view === 'top') { d.multiplyScalar(0.45); d.y = 1; d.normalize() }
    const D = 5.2; near = type === 'image/png' ? D - ft * 0.42 : 0.5
    const q = mid.clone().addScaledVector(d, D)
    R.setDebugCamera({ px: q.x, py: q.y, pz: q.z, lx: mid.x, ly: mid.y, lz: mid.z, fov: (2 * Math.atan(ft / 2 / D) * 180) / Math.PI })
    R.animLoop(now); g.drawImage(R.renderer.domElement, 0, 0, W, H)
    return c.toDataURL(type, 0.93).split(',')[1]
  }
  // (a goalie's: where his glove and his blocker are)
  window.__goalieHands = () => ['home', 'away'].flatMap((t) => { const p = R[`${t}GoaliePose`]; return !p?.rig.visible ? [] : ['L', 'R'].map((h) => ({ id: `g-${t}`, h, mid: p.rig.bones[`hand_${h}`].localToWorld(p.rig.gripPalm[h].clone()), turn: 0, flex: 0, side: 0 })) })
  window.__mid = (who) => { const l = window.__drawnHands(R).concat(window.__goalieHands()).filter((x) => who.split('+').includes(`${x.id} ${x.h}`)); const m = new V(); for (const x of l) m.add(x.mid); return m.divideScalar(l.length || 1) }
}, { W, H, fps })
if (film) {
  const [part, from, secs, who] = film.split(':')
  await p.evaluate(([a, t]) => window.__goto(a, t), [part, Number(from)])
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', args[0]], { stdio: ['pipe', 'inherit', 'inherit'] })
  for (let i = 0; i < Number(secs) * fps; i++) ff.stdin.write(Buffer.from(await p.evaluate(([who, ft, view]) => { window.__step(); let m = window.__mid(who); if (!m.lengthSq()) m = window.__m?.clone() ?? window.__goalieHands()[1].mid; const o = window.__m ?? m; m.lerp(o, o.distanceTo(m) > 4 ? 0 : 0.75); window.__m = m.clone(); return window.__shoot(m, ft, view, 'image/jpeg') }, [who, Number(opt('ft', 2.4)), opt('view', 'lens')]), 'base64'))
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); console.log('wrote', args[0])
} else {
  mkdirSync(args[0], { recursive: true })
  let n = 0
  for (const at of opt('at').split(',')) {
    const [part, t] = at.split(':')
    if (!(await p.evaluate(([a, t]) => window.__goto(a, t), [part, Number(t)]))) { console.log('no part', part); continue }
    // the hands that do something: near the lens first, one of a clasped pair only
    const list = await p.evaluate(({ who, max }) => {
      const R = window.__r3d, S = window.__show, c = S.camera(R.clockPos + S.secs).pose, V = R.camera.position.constructor, eye = new V(c.px, c.py, c.pz), look = new V(c.lx, c.ly, c.lz).sub(eye).normalize(), took = []
      return window.__drawnHands(R).concat(window.__goalieHands()).filter((x) => (who ? who.split(',').includes(`${x.id} ${x.h}`) : x.mid.y > 3.05 && x.mid.clone().sub(eye).normalize().dot(look) > Math.cos((c.fov * 0.85 * Math.PI) / 180)))
        .sort((a, b) => a.mid.distanceTo(eye) - b.mid.distanceTo(eye)).filter((x) => !took.some((q) => q.distanceTo(x.mid) < 0.35) && took.push(x.mid)).slice(0, max)
        .map((x) => ({ who: `${x.id} ${x.h}`, at: x.mid.toArray(), txt: `turn ${x.turn.toFixed(0)} flex ${x.flex.toFixed(0)} side ${x.side.toFixed(0)}${x.hold ? ` off ${x.hold.off.toFixed(2)} face ${x.hold.face.toFixed(0)}` : ''}` }))
    }, { who: opt('who', ''), max: Number(opt('max', 6)) })
    for (const q of list) for (const view of opt('view', 'lens,top,other').split(',')) {
      const x = await p.evaluate(([at, ft, view]) => { const V = window.__r3d.camera.position.constructor; return window.__shoot(new V(...at), ft, view) }, [q.at, Number(opt('ft', 1.7)), view])
      writeFileSync(join(args[0], `${String(n++).padStart(3, '0')}_${part}_${t}_${q.who.replace(' ', '')}_${view}__${q.txt.replaceAll(' ', '_')}.png`), Buffer.from(x, 'base64'))
    }
  }
  console.log(n, 'pictures')
}
await b.close()
