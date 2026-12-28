/**
 * The real app's 3D match with men from the built-in face pack: a close-up of each man on the ice beside the portrait the pack has of
 * him, the usual picture, and the moments after the first goal. The save comes from src/engine/career/facePoolSaves.harness.test.ts.
 *
 *   node scripts/dev/face-3d-snap.mjs <userDataDir> <outDir> [facePackDir=K:/facegen-lab/export] [home=t3] [away=t0]
 *   HANDSHAKE=1 in front: the handshake line instead, as it is after the last game of a series
 *
 * SAFETY: HOCKEY_USER_DATA=<userDataDir> (never the real profile), off-screen, muted. Needs a build (electron-vite build).
 */
import { _electron } from 'playwright-core'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir, pack = 'K:/facegen-lab/export', home = 't3', away = 't0'] = process.argv.slice(2)
if (!userData || !outDir) throw new Error('usage: face-3d-snap.mjs <userDataDir> <outDir> [facePackDir] [home] [away]')
mkdirSync(outDir, { recursive: true })
const faces = new Map()
const walk = (v) => {
  if (!v || typeof v !== 'object') return
  if (typeof v.id === 'string' && typeof v.faceId === 'string') faces.set(v.id, { face: v.faceId, age: v.age, name: v.name })
  for (const x of Object.values(v)) walk(x)
}
walk(JSON.parse(readFileSync(join(userData, 'saves', 'faces-young.json'), 'utf8')))
const errors = []
// (started by its folder, not by out/main/index.js: the sealed skater is looked for from there, and the old one has no such faces)
const app = await _electron.launch({
  args: [root, '--mute-audio', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
  cwd: userData, // so the repo's own mods/ folder is not picked up
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_VIEWER_PROBE: '1', HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1', HOCKEY_FACES_ART: pack, FACE_LAB: join(userData, 'none') },
})
try {
  const win = await app.firstWindow()
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  win.on('pageerror', (e) => errors.push(String(e)))
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setContentSize(1600, 960) } })
  const probe = (name, ...a) => win.evaluate(([n, x]) => window.__viewerProbe[n]?.(...x), [name, a])
  const shot = async (name) => { await win.screenshot({ path: join(outDir, `${name}.png`) }); console.log('shot', name) }
  const until = async (t) => { for (let n = 0; n < 4000 && (await probe('state')).clock < t; n++) await win.waitForTimeout(15) }
  await win.waitForSelector('.title-menu', { timeout: 120000 })
  if (!(await win.evaluate(async () => !!(await window.hockey?.skater?.files())))) throw new Error('the new skater is not in this build: the faces have nobody to sit on')
  await win.evaluate(() => { localStorage.setItem('hockeyMatchRenderer', '3d'); localStorage.setItem('hockeyWatchMode', 'rink') })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 30000 })
  await win.click('.savemgr-row:has-text("faces-young") button:has-text("Load")')
  await win.waitForFunction(() => !!window.__reel, null, { timeout: 300000 })
  await win.waitForSelector('.sidebar-item', { timeout: 300000 })
  await win.evaluate(([h, a, end]) => window.__reel.watch(h, a, 1000, 'agent', undefined, end), [home, away, process.env.HANDSHAKE ? 'home' : undefined])
  await win.waitForFunction(() => { const p = window.__viewerProbe; return p && p.state().ready && p.state().phase === 'hero' }, null, { timeout: 240000 })
  await probe('dropPuck', 'full')
  await win.waitForFunction(() => ['pregame', 'playing'].includes(window.__viewerProbe.state().phase), null, { timeout: 60000 })
  if ((await probe('state')).phase === 'pregame') await probe('skipPregame')
  await win.waitForFunction(() => window.__viewerProbe.state().phase === 'playing', null, { timeout: 60000 })
  console.log('athletes:', await probe('athletes'))
  if (process.env.HANDSHAKE) {
    // (heads are read as the men come on: a little of the game first, then its last seconds)
    await until(5)
    await probe('jumpTo', (await probe('state')).duration - 2)
    await win.waitForFunction(() => window.__viewerProbe.state().phase === 'after', null, { timeout: 120000 })
    for (let k = 0; k < 16; k++) { await win.waitForTimeout(1000); await shot(`handshake-${String(k).padStart(2, '0')}`) }
  } else {
  await until(20)
  await probe('pause')
  await win.waitForTimeout(1500)
  await shot('usual-camera')
  const onIce = () => win.evaluate(() => (window.__viewerProbe.peek() ?? []).slice(-1)[0]?.rigs.filter((r) => r.visible && r.id).map((r) => r.id) ?? [])
  const list = []
  const base = (id) => faces.get(id)?.face.replace(/[a-z]$/, '')
  const closeUp = async (id) => {
    if (!(await probe('closeUp', 'face', id))) return
    await win.waitForTimeout(500)
    await shot(`face-${list.length}`)
    if (base(id)) copyFileSync(join(pack, 'faces', `${base(id)}.a28.webp`), join(outDir, `face-${list.length}.portrait.webp`))
    list.push({ id, ...faces.get(id) })
  }
  for (const id of await onIce()) await closeUp(id)
  // (then shift by shift, until each face of a small pack has been on the ice)
  for (let t = 70; t < 1100 && list.length < 24; t += 45) {
    await probe('closeUp', null)
    await probe('jumpTo', t)
    await until(t + 1.5)
    await probe('pause')
    await win.waitForTimeout(700)
    for (const id of await onIce()) if (base(id) && !list.some((m) => base(m.id) === base(id))) await closeUp(id)
  }
  writeFileSync(join(outDir, 'men.json'), JSON.stringify(list, null, 1))
  await probe('closeUp', null)
  await probe('resume')
  const goal = (await probe('events')).find((e) => e.type === 'goal')
  if (goal) {
    await probe('jumpTo', Math.max(0, goal.absT - 4))
    await until(goal.absT)
    for (let k = 0; k < 6; k++) { await win.waitForTimeout(1300); await shot(`goal-${k}`) }
  }
  }
} finally {
  await app.close()
  console.log(errors.length ? `page errors:\n${[...new Set(errors)].slice(0, 10).map((e) => e.slice(0, 6000)).join('\n')}` : 'no page errors')
}
