#!/usr/bin/env node
/**
 * broadcast-film.mjs — the REAL match viewer (picture, scorebug, wipes, cards, plates) filmed frame by frame on a stepped
 * clock: timers, animation frames and CSS animations all move 1/30 s a frame, however slow the machine is. Silent.
 *
 *   node ../../../node_modules/vite/bin/vite.js --config scripts/dev/vite.renderer-dev.config.mjs --port 5215
 *   BC_PORT=5215 node scripts/dev/broadcast-film.mjs outdir jobs.json
 * jobs: [{ "name", "fixture": 3, "seed": 3, "days": 60, "at": 228, "secs": 20, "style": "tvBroadcast", "every": 1 }]
 * `every`: n = one picture every n frames (the film still plays at normal speed); `w`, `h`: the picture (1920 x 1080).
 * `save`: write the game (stream, names, graphics context) to this file and film nothing; `game`: film a game saved so, whatever
 * the engine now makes of its seed (before-after-film.mjs); a bare file name is looked for in the folder BC_GAMES. `follow`: a player id, a lens 12 ft off him instead of the cameras
 * (`lens`: { side: 2.6, off: 9, up: 5 } = how far round from the way he skates in radians, how many feet off, how high: from behind, the name on his back; `fov`: its angle, 33; `far`: from the other side of the rink; `sharp`: no blur on the men, who else smear although the lens goes with him).
 * `drop`: "full" | "extended" | "key" = pick that watch mode and film the pregame show; `demo`: with made-up storylines (a debut).
 * `click`: press the first button with this text, a second after it comes up. `skipAt`: seconds in, press Space. `run`: seconds in, evaluate `js` in the page (jump to the end of a Key Moments game).
 * `say`: print this expression, worked out in the page at the end. `from`: seconds of the film not written. `stills`: seconds to also save as png.
 * `fps`: 60 = sixty pictures a second, one animation frame each (step-frames.mjs); 30 when left out.
 * `bare`: no control bar at all, the picture fills the frame (the store's trailer). `clean`: only the 3D picture, no scorebug, plates or cards either.
 * `meter`: 1 = the jank meter over every man in the picture while it films (film-meter.mjs), into <name>.meter.json. `dry`: 1 = measure only, no pictures.
 * `at` = game second to start from (the viewer's own hand-over). { "list": true } only prints the goals and the draws.
 */
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { stepFrames } from './step-frames.mjs'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { installMeter } from './film-meter.mjs'
const [dir, file] = process.argv.slice(2)
mkdirSync(dir, { recursive: true })
const jobs = JSON.parse(readFileSync(file, 'utf8'))
const W = 1920, H = 1080
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] })
for (const j of jobs) {
  const FPS = j.fps ?? 30
  const page = await b.newPage({ viewport: { width: j.w ?? W, height: j.h ?? H } })
  page.on('pageerror', (e) => console.log('[page]', e.message.slice(0, 200)))
  await page.addInitScript((s) => {
    window.WebSocket = class extends EventTarget { close() {} send() {} }
    const set = (k, v) => localStorage.setItem(k, v)
    set('hockeyMatchArtStyle', s.style); set('hockeyMatchQuality', s.quality); set('hockeyMatchRenderer', '3d'); set('hockeyMatchPanel', 'closed')
    for (const [k, v] of Object.entries(s.ls)) set(k, v)
  }, { quality: j.quality ?? 'high', style: j.style ?? 'tvBroadcast', ls: j.ls ?? {} })
  if (j.game) await page.route('**/saved-game.json', (r) => r.fulfill({ contentType: 'application/json', body: readFileSync(resolve(process.env.BC_GAMES ?? '', j.game), 'utf8') }))
  await page.clock.install()
  await page.goto(`http://localhost:${process.env.BC_PORT ?? 5215}/dev/broadcast-harness.html?r=3d&seed=${j.seed ?? 3}&days=${j.days ?? 60}&fixture=${j.fixture ?? 3}&at=${j.at ?? 0}${j.demo ? '&story=demo' : ''}${j.game ? '&game=saved' : ''}${j.q ?? ''}`, { timeout: 180000 })
  await page.waitForFunction(() => '__bc' in window, null, { timeout: 180000, polling: 300 })
  if (j.save) { writeFileSync(j.save, await page.evaluate(() => window.__bcSave())); console.log('saved', j.save); await page.close(); continue }
  if (j.list) { console.log(JSON.stringify(await page.evaluate(() => window.__bc))); await page.close(); continue }
  await page.evaluate(() => {
    const seen = new WeakMap()
    window.__anims = (dt) => {
      for (const a of document.getAnimations()) {
        const t = (seen.get(a) ?? 0) + (seen.has(a) ? dt : 0)
        if (!seen.has(a)) a.pause()
        seen.set(a, t)
        const end = a.effect?.getComputedTiming().endTime ?? 0
        if (Number.isFinite(end) && t >= end) a.finish(); else a.currentTime = t
      }
    }
  })
  // (on a busy PC the moment can be past before the order arrives: ask again)
  for (let k = 1; ; k++) {
    try { await page.clock.pauseAt(await page.evaluate((ms) => Date.now() + ms, 500 * k)); break } catch (e) { if (k === 8) throw e }
  }
  // the models and the picture load in real time, with the game's own clock still
  for (let i = 0; i < 400 && !(await page.evaluate(() => !!document.querySelector('.match-canvas canvas') && !!window.__r3dViewer)); i++) { await page.clock.runFor(20); await page.waitForTimeout(100) }
  if (j.bare) await page.addStyleTag({ content: '.pb { display: none !important }' })
  if (j.drop) { for (let i = 0; i < 60; i++) { await page.clock.runFor(33); await page.waitForTimeout(40) } await page.getByText({ full: 'Full Game', extended: 'Extended', key: 'Key Moments' }[j.drop], { exact: true }).first().click({ timeout: 5000 }) }
  // (the key works only once play has begun, not in the show before it: `clean` fills the window by itself)
  for (let i = 0; !j.window && i < 20 && !(await page.evaluate(() => !!document.querySelector('.match-stage.full'))); i++) { await page.keyboard.press('f'); await page.clock.runFor(33); await page.waitForTimeout(40) }
  if (j.clean) await page.addStyleTag({ content: 'body * { visibility: hidden !important } .match-canvas canvas { visibility: visible !important } .match-canvas { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; max-width: none !important; aspect-ratio: auto !important; border-radius: 0 !important }' })
  if (!j.drop) for (let i = 0; i < 10; i++) { await page.clock.runFor(33); await page.waitForTimeout(30) }
  await page.addStyleTag({ content: `.pb, .bc-skip { ${j.bar ? '' : 'visibility: hidden !important;'} }` })
  const ff = j.dry ? { stdin: { end() {} }, on: (_e, ok) => ok() } : spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS / (j.every ?? 1)), '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'fast', '-movflags', '+frag_keyframe+empty_moov', `${dir}/${j.name}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] })
  const step = FPS === 30 ? () => page.clock.runFor(1000 / FPS) : await stepFrames(page, FPS)
  if (j.meter) { await page.evaluate((d) => { window.__repo = d }, resolve('.').replace(/\\/g, '/')); await installMeter(page); if (j.from) await page.evaluate((f) => { window.__meterFrom = f }, j.from) }
  const every = j.every ?? 1, N = Math.round(((j.secs ?? 10) * FPS) / every), log = []
  for (let i = 0; i < N; i++) {
    for (let k = 1; k < every; k++) { await step(); await page.evaluate((dt) => window.__anims(dt), 1000 / FPS) }
    await step()
    await page.evaluate((dt) => window.__anims(dt), 1000 / FPS)
    if (j.follow) await page.evaluate(([id, fps, lens]) => {
      const r = window.__r3dViewer
      const p = r.allPoses().find((q) => q.playerId === id && q.rig.visible)
      if (!p) return
      const f = (window.__follow ??= { a: p.angle })
      const v = Math.hypot(p.vx, p.vz)
      const to = v > 4 ? Math.atan2(p.vx, p.vz) : f.a
      f.a += Math.atan2(Math.sin(to - f.a), Math.cos(to - f.a)) * (1 - 0.95 ** (30 / fps))
      // (ahead of him and to the broadcast side: his face and his hands)
      const side = (Math.cos(f.a + lens.side) < Math.cos(f.a - lens.side)) !== !!lens.far ? lens.side : -lens.side
      if (lens.sharp) r.motionBlur = 0
      f.s = (f.s ?? side) + (side - (f.s ?? side)) * (1 - 0.96 ** (30 / fps))
      const x = p.worldX.pos + p.vx / fps, z = p.worldZ.pos + p.vz / fps
      r.setDebugCamera({ px: x + Math.sin(f.a + f.s) * lens.off, py: lens.up, pz: Math.max(-41, Math.min(41, z + Math.cos(f.a + f.s) * lens.off)), lx: x, ly: 3.7, lz: z, fov: lens.fov ?? 33 })
    }, [j.follow, FPS, { side: 0.7, off: 12, up: 5.2, ...j.lens }])
    if (j.click && !j.clicked && await page.getByRole('button', { name: j.click }).count()) {
      j.up = (j.up ?? 0) + every / FPS
      if (j.up >= 1) { j.clicked = true; await page.getByRole('button', { name: j.click }).first().click({ timeout: 5000 }); console.log('clicked', j.click) }
    }
    if (j.skipAt !== undefined && i === Math.round((j.skipAt * FPS) / every)) await page.keyboard.press('Space')
    if (j.run !== undefined && i === Math.round((j.run * FPS) / every)) await page.evaluate(j.js)
    if (j.meter) await page.evaluate(([dt, on]) => window.__meter(dt, on), [1 / FPS, i >= Math.round((j.from ?? 0) * FPS)])
    if (i < Math.round(((j.from ?? 0) * FPS) / every)) continue
    if (j.stills?.some((t) => i === Math.round((t * FPS) / every))) writeFileSync(`${dir}/${j.name}-${((i * every) / FPS).toFixed(1)}.png`, await page.screenshot())
    log.push(await page.evaluate(() => { const r = window.__r3dViewer; return [+r.clockPos.toFixed(2), r.directorNow?.()?.cam ?? 'home', r.directorNow?.()?.why ?? '', !!document.querySelector('.bc-wipe'), r.shotNow ? `${r.shotNow().kind}:${r.shotNow().who ?? ''}` : '', [...document.querySelectorAll('.bc-card .txt')].map((e) => e.textContent).join(' + ')] }))
    if (!j.dry && !ff.stdin.write(await page.screenshot({ type: 'jpeg', quality: 93 }))) await new Promise((r) => ff.stdin.once('drain', r))
  }
  if (j.say) console.log(JSON.stringify(await page.evaluate(j.say)))
  if (j.meter) { const f = await page.evaluate(() => window.__meterFaults()); writeFileSync(`${dir}/${j.name}.meter.json`, '[\n' + f.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n'); console.log(j.name, f.length, 'faults in the picture') }
  ff.stdin.end()
  await new Promise((r) => ff.on('close', r))
  writeFileSync(`${dir}/${j.name}.log.json`, JSON.stringify(log))
  console.log('wrote', j.name, 'clock', log[0]?.[0], 'to', log.at(-1)?.[0])
  await page.close()
}
await b.close()
