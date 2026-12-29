/**
 * What the made-up men's 3D heads cost in the real app: a few games watched one after another in one session, and for each which
 * heads were read off the disk, how long the game took to open, its worst pictures and the app's memory.
 *
 *   node scripts/dev/heads-in-app.mjs <userDataDir with faces-young> <face pack>[,<another>] [--games=t3-t0,t1-t2,...] [--secs=40]
 *     [--order=.wnwnwn: a letter a game, w with heads, n without, . the first one, which only warms up; mind that no man plays twice within 64 heads]
 *     [--uncapped=1: pictures as fast as the PC can, or a cost hides under the screen's own pace]
 *     [--wait=3: seconds on the opening screen; 0 = the puck drops at once, nobody is that quick] [--shots=<dir>: pictures instead of times, first game only]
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
const [userData, packs] = process.argv.slice(2), games = flag('games', 't3-t0,t1-t2,t4-t5,t6-t7,t3-t0').split(',').map((g) => g.split('-')), secs = +flag('secs', 40), wait = +flag('wait', 3), shots = flag('shots', '')
if (!userData || !packs) throw new Error('usage: heads-in-app.mjs <userDataDir> <face pack>[,<another>] [--games=t3-t0,...] [--secs=40]')
const at = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0 }
for (const pack of packs.split(',')) {
  const errors = []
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
      if ((await state()).phase === 'pregame') await win.evaluate(() => window.__viewerProbe.skipPregame())
      await win.waitForFunction(() => window.__viewerProbe.state().phase === 'playing', null, { timeout: 60000 })
      const play = Date.now(), cpu = () => os.cpus().reduce((s, c) => { const x = Object.values(c.times).reduce((a, b) => a + b, 0); return [s[0] + x - c.times.idle, s[1] + x] }, [0, 0]), c0 = cpu()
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
    console.log(errors.length ? `errors ${errors.length}:\n${[...new Set(errors)].slice(0, 6).map((e) => e.slice(0, 400)).join('\n')}` : 'no page errors')
  }
}
