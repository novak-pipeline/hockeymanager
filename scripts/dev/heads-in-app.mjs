/**
 * What the made-up men's 3D heads cost in the real app: a few games watched one after another in one session, and for each which
 * heads were read off the disk, how long the game took to open, its worst pictures and the app's memory.
 *
 *   node scripts/dev/heads-in-app.mjs <userDataDir with faces-young> <face pack>[,<another>] [--games=t3-t0,t1-t2,...] [--secs=40]
 *     [--order=.wnwnwn: a letter a game, w with heads, n without, . the first one, which only warms up; mind that no man plays twice within 64 heads]
 *     [--uncapped=1: pictures as fast as the PC can, or a cost hides under the screen's own pace]
 *     [--wait=3: seconds on the opening screen; 0 = the puck drops at once, nobody is that quick] [--shots=<dir>: pictures instead of times, first game only]
 *
 *   --crowd=<dir>: instead of all that, are the fans near the camera (bodies) as bright as on their flat cards? Before the game in the dark, in the corner, from
 *     the end zone, from the action camera and behind a close-up, in every game of --games; pictures in <dir>; ends with an error if they are black.
 *
 * The save comes from src/engine/career/facePoolSaves.harness.test.ts; heads may lie sealed (.head) or loose in the pack.
 * SAFETY: HOCKEY_USER_DATA=<userDataDir> (never the real profile), off-screen, muted. Needs a build (electron-vite build).
 */
import { _electron } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import os from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const flag = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const [userData, packs] = process.argv.slice(2), games = flag('games', 't3-t0,t1-t2,t4-t5,t6-t7,t3-t0').split(',').map((g) => g.split('-')), secs = +flag('secs', 40), wait = +flag('wait', 3), shots = flag('shots', ''), crowd = flag('crowd', '')
if (!userData || !packs) throw new Error('usage: heads-in-app.mjs <userDataDir> <face pack>[,<another>] [--games=t3-t0,...] [--secs=40]')
/** In the page: the fans' heads that are bodies now, how bright each is, and how bright the same man is on his card. */
const fans = () => {
  let R = window.__rink?.arena?.near && document.contains(window.__rink.renderer.domElement) ? window.__rink : null
  // (the viewer keeps its renderer to itself: found through React)
  for (const el of R ? [] : document.querySelectorAll('.match-stage, .match-stage *, canvas')) {
    const key = Object.keys(el).find((x) => x.startsWith('__reactFiber'))
    for (let f = key && el[key]; f && !R; f = f.return) for (let h = f.memoizedState; h && typeof h === 'object' && 'next' in h; h = h.next) { const c = h.memoizedState?.current; if (c?.arena?.near && c.renderer) { R = c; break } }
    if (R) break
  }
  if (!R) throw new Error('no 3D picture found')
  window.__rink = R
  const near = R.arena.near, W = 960, H = 540, c = document.createElement('canvas'), v = R.camera.position.clone(); c.width = W; c.height = H
  const g = c.getContext('2d', { willReadFrequently: true })
  const draw = (on) => { near.enabled = on; for (let i = 0; i < 3; i++) R.animLoop(performance.now()); g.drawImage(R.renderer.domElement, 0, 0, W, H); return g.getImageData(0, 0, W, H).data }
  const a = draw(true), who = []
  near.people.forEach((q, i) => {
    if (!near.is[i]) return
    v.set(q.x, q.y + (q.pose === undefined ? 3.6 : 5.3), q.z)
    const d = v.distanceTo(R.camera.position); v.project(R.camera)
    if (v.z < 1 && Math.abs(v.x) < 0.99 && Math.abs(v.y) < 0.98) who.push([(v.x + 1) * W / 2, (1 - v.y) * H / 2, 0.4 * H / (2 * d * Math.tan(R.camera.fov * Math.PI / 360) / R.camera.zoom)])
  })
  const b = draw(false), mean = (d, [x, y, r]) => { let s = 0; for (let j = -2; j < 3; j++) for (let k = -2; k < 3; k++) { const i = (Math.min(H - 1, Math.max(0, Math.round(y + j * r * 0.4))) * W + Math.min(W - 1, Math.max(0, Math.round(x + k * r * 0.3)))) * 4; s += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 25 } return s }
  const mid = (d) => { const s = who.map((w) => mean(d, w)).sort((x, y) => x - y); return s.length ? +s[s.length >> 1].toFixed(1) : 0 }
  const out = { bodies: who.length, body: mid(a), card: mid(b), dark: +(who.filter((w) => mean(a, w) < 0.5 * mean(b, w)).length / Math.max(1, who.length)).toFixed(2) }
  draw(true)
  // the cause of 2026-12-29: Electron 42 reads the attribute listed after gl_VertexID as a whole number
  const gl = R.renderer.getContext(), after = new Set()
  for (const { program: p } of R.renderer.info.programs) {
    const names = Array.from({ length: gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES) }, (_, i) => gl.getActiveAttrib(p, i).name), i = names.indexOf('gl_VertexID')
    if (i >= 0 && names[i + 1]) after.add(names[i + 1])
  }
  out.misread = [...after]
  return out
}
const at = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0 }
for (const pack of packs.split(',')) {
  const errors = [], black = [], misread = new Set()
  const app = await _electron.launch({
    args: [root, ...(flag('uncapped', '') ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []), '--js-flags=--expose-gc', '--mute-audio', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
    cwd: userData, // so the repo's own mods/ folder is not picked up
    env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_VIEWER_PROBE: '1', HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1', HOCKEY_FACES_ART: pack, FACE_LAB: join(userData, 'none') },
  })
  try {
    const win = await app.firstWindow()
    win.on('pageerror', (e) => errors.push(String(e)))
    win.on('console', (m) => { if (m.type() === 'error' || /no face of his own/.test(m.text())) errors.push(m.text()) })
    await app.evaluate(({ BrowserWindow, ipcMain }) => {
      for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setContentSize(1920, 1080) }
      const all = ipcMain._invokeHandlers, was = all.get('mods:head')
      globalThis.__heads = []
      all.set('mods:head', async (e, id, stage) => { const t = Date.now(), got = globalThis.__none ? null : await was(e, id, stage); globalThis.__heads.push({ id, stage, t, ms: Date.now() - t, bytes: got ? got.shape.byteLength + got.picture.byteLength : 0 }); return got })
    })
    const memory = () => app.evaluate(({ app }) => Object.fromEntries(app.getAppMetrics().map((m) => [m.type, Math.round((m.memory.privateBytes ?? m.memory.workingSetSize) / 1024)])))
    const state = () => win.evaluate(() => window.__viewerProbe?.state() ?? null)
    await win.waitForSelector('.title-menu', { timeout: 120000 })
    await win.evaluate(() => { for (const [k, v] of [['hockeyMatchRenderer', '3d'], ['hockeyWatchMode', 'rink'], ['hockeyMatchCamera', 'broadcast'], ['hockeyMatchQuality', 'high']]) localStorage.setItem(k, v) })
    await win.click('.title-item:has-text("Load career")')
    await win.waitForSelector('.savemgr-row', { timeout: 30000 })
    await win.click('.savemgr-row:has-text("faces-young") button:has-text("Load")')
    await win.waitForFunction(() => !!window.__reel, null, { timeout: 300000 })
    await win.waitForSelector('.sidebar-item', { timeout: 300000 })
    await win.waitForTimeout(3000)
    console.log(`== ${pack}`, 'memory before a game (MB)', JSON.stringify(await memory()))
    await win.evaluate(() => { window.__pics = []; const on = (t) => { window.__pics.push(performance.timeOrigin + t); requestAnimationFrame(on) }; requestAnimationFrame(on) })
    for (const [k, [home, away]] of games.entries()) {
      const none = flag('order', '')[k] === 'n'
      await app.evaluate((_, none) => { globalThis.__heads.length = 0; globalThis.__none = none }, none)
      const t0 = Date.now()
      await win.evaluate(([h, a]) => { window.__viewerProbe = undefined; window.__reel.watch(h, a, 1000, 'agent') }, [home, away])
      await win.waitForFunction(() => { const p = window.__viewerProbe; return p && p.state().ready && p.state().phase === 'hero' }, null, { timeout: 240000 })
      const open = Date.now() - t0
      await win.waitForTimeout(wait * 1000)
      await win.evaluate(() => window.__viewerProbe.dropPuck('full'))
      await win.waitForFunction(() => ['pregame', 'playing'].includes(window.__viewerProbe.state().phase), null, { timeout: 60000 })
      const look = async (name) => {
        const f = await win.evaluate(fans), // (in the dark house single heads are noise and phones: there only the middle one counts)
          bad = f.bodies > 3 && ((f.card > 4 && f.body < 0.5 * f.card) || (f.card > 50 && f.dark > 0.25))
        console.log(`game ${k + 1} ${name}: ${f.bodies} fans as bodies, heads ${f.body} of 255, on their cards ${f.card}, less than half as bright ${Math.round(f.dark * 100)}%${bad ? '  BLACK' : f.bodies < 4 ? '  (too few to tell)' : ''}`)
        if (bad) black.push(`${k + 1} ${name}`)
        for (const a of f.misread) misread.add(a)
        await win.waitForTimeout(500); await win.screenshot({ path: join(crowd, `${k + 1}-${name}.png`) })
        return f
      }
      if (crowd) {
        mkdirSync(crowd, { recursive: true })
        if ((await state()).phase === 'pregame') { for (let n = 0, got = 0; n < 40 && got < 2 && (await state()).phase === 'pregame'; n++) { await win.waitForTimeout(1500); const f = await win.evaluate(fans); if (f.bodies > 9 && f.card > 4) { await look(`dark-${++got}`); await win.waitForTimeout(3000) } } }
      }
      if ((await state()).phase === 'pregame') await win.evaluate(() => window.__viewerProbe.skipPregame())
      await win.waitForFunction(() => window.__viewerProbe.state().phase === 'playing', null, { timeout: 60000 })
      const play = Date.now(), cpu = () => os.cpus().reduce((s, c) => { const x = Object.values(c.times).reduce((a, b) => a + b, 0); return [s[0] + x - c.times.idle, s[1] + x] }, [0, 0]), c0 = cpu()
      if (crowd) {
        const call = (n, ...x) => win.evaluate(([n, x]) => window.__viewerProbe[n](...x), [n, x])
        await call('jumpTo', 1150); await win.waitForTimeout(4000); await call('pause'); await win.waitForTimeout(500); await look('corner')
        const ids = await win.evaluate(() => (window.__viewerProbe.peek() ?? []).slice(-1)[0]?.rigs.filter((r) => r.visible && r.id).map((r) => r.id) ?? [])
        let best = null
        for (const id of ids) if (await call('closeUp', 'face', id)) { await win.waitForTimeout(500); const f = await win.evaluate(fans); if (!best || f.bodies > best.n) best = { id, n: f.bodies } }
        if (best) { await call('closeUp', 'face', best.id); await win.waitForTimeout(800); await look('close-up'); await call('closeUp', null) }
        for (const cam of ['endzone', 'action']) for (const t of [1155, 700, 300, 1600, 2100, 2600]) { // (another moment until some of them are near)
          await call('jumpTo', t); await win.waitForTimeout(700); await win.evaluate((c) => { window.__rink.setCamera(c) }, cam); await win.waitForTimeout(2500); await call('pause'); await win.waitForTimeout(500)
          if ((await win.evaluate(fans)).bodies > 7 || t === 2600) { await look(cam); break }
        }
        await win.click('button:has-text("Leave game")', { timeout: 5000 }).catch(() => console.log('  (could not leave the game)')); await win.waitForTimeout(3000)
        continue
      }
      if (shots) {
        mkdirSync(shots, { recursive: true })
        const probe = (name, ...a) => win.evaluate(([n, x]) => window.__viewerProbe[n]?.(...x), [name, a])
        const until = async (t) => { for (let n = 0; n < 4000 && (await state()).clock < t; n++) await win.waitForTimeout(15) }
        let k = 0
        for (const t of [12, 130, 300, 520, 800, 1150]) {
          if (k) await probe('jumpTo', t)
          await until(t + 3); await probe('pause'); await win.waitForTimeout(900)
          await win.screenshot({ path: join(shots, `broadcast-${++k}.png`) }); if (k < 6) await probe('resume')
        }
        const ids = await win.evaluate(() => (window.__viewerProbe.peek() ?? []).slice(-1)[0]?.rigs.filter((r) => r.visible && r.id).map((r) => r.id) ?? [])
        let c = 0
        for (const id of ids) if (c < 6 && (await probe('closeUp', 'face', id))) { await win.waitForTimeout(700); await win.screenshot({ path: join(shots, `close-${++c}.png`) }) }
        console.log('pictures', k, c, 'heads read', await app.evaluate(() => globalThis.__heads.length))
        break
      }
      await win.waitForTimeout(secs * 1000)
      const c1 = cpu(), end = Date.now(), heads = await app.evaluate(() => globalThis.__heads.slice()), pics = (await win.evaluate(() => window.__pics.splice(0))).filter((t) => t >= t0 && t <= end)
      const gaps = pics.slice(1).map((t, i) => ({ t, g: t - pics[i] })), live = gaps.filter((x) => x.t > play), late = heads.filter((h) => h.t > play)
      const near = live.filter((x) => late.some((h) => x.t > h.t && x.t < h.t + h.ms + 150)), g = (xs, p) => at(xs.map((x) => x.g), p).toFixed(1)
      console.log(`${new Date().toTimeString().slice(0, 8)} ${flag('order', '')[k] === '.' ? '(warming up) ' : ''}${none ? 'without ' : 'with '}${home}-${away}: processor ${Math.round((100 * (c1[0] - c0[0])) / (c1[1] - c0[1]))}% | open ${(open / 1000).toFixed(1)} s | heads read ${heads.length} (${new Set(heads.map((h) => h.id)).size} men, ${heads.filter((h) => !h.bytes).length} without one), ${(heads.reduce((s, h) => s + h.bytes, 0) / 1e6).toFixed(1)} MB, median ${at(heads.map((h) => h.ms), 0.5)} most ${at(heads.map((h) => h.ms), 1)} ms, first to last ${heads.length ? ((Math.max(...heads.map((h) => h.t + h.ms)) - heads[0].t) / 1000).toFixed(1) : 0} s, ${late.length} of them in play | in play: picture mean ${(live.reduce((s, x) => s + x.g, 0) / Math.max(1, live.length)).toFixed(2)} median ${g(live, 0.5)} 99% ${g(live, 0.99)} most ${g(live, 1)} ms, over 50 ms ${live.filter((x) => x.g > 50).length}; round a late head most ${g(near, 1)}`)
      await win.click('button:has-text("Leave game")', { timeout: 5000 }).catch(() => console.log('  (could not leave the game)')); await win.waitForTimeout(3000)
      const heap = await win.evaluate(() => { globalThis.gc?.(); globalThis.gc?.(); return Math.round(performance.memory.usedJSHeapSize / 1e6) }); await win.waitForTimeout(1500)
      console.log(`  left, cleaned up: heap ${heap} MB, ${JSON.stringify(await memory())}, canvases ${await win.evaluate(() => document.querySelectorAll('canvas').length)}`)
    }
  } finally {
    await app.close()
    if (crowd) { console.log(black.length ? `THE FANS NEAR THE CAMERA ARE BLACK: ${black.join(', ')}` : 'no black fans'); if (misread.size) console.log(`ATTRIBUTES THIS APP MISREADS (they follow gl_VertexID): ${[...misread].join(', ')}`); if (black.length || misread.size) process.exitCode = 1 }
    console.log(errors.length ? `errors ${errors.length}:\n${[...new Set(errors)].slice(0, 6).map((e) => e.slice(0, 400)).join('\n')}` : 'no page errors')
  }
}
