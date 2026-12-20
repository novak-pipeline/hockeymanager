/**
 * QoL check in the BUILT app (save safety, help, accessibility, shortcuts, bug report): lays a fictional old-build
 * save down as the autosave plus a damaged named save in a scratch profile, opens the app off-screen and photographs
 * the Load list, the recovery offer, Settings, and (once a career is open) the in-career help and accessibility views.
 *
 *   npx electron-vite build
 *   node scripts/dev/qol-snap.mjs --out=<dir> [--only=saves,help,a11y,keys,report] [--w=1280 --h=800]
 *
 * SAFETY: HOCKEY_USER_DATA=<out>/userdata-*, never --user-data-dir; off-screen (HOCKEY_OFFSCREEN=1), muted
 * (--mute-audio + HOCKEY_MUTE=1); the real saves folder is fingerprinted before and checked after. One app at a time.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`))
  return hit ? hit.slice(k.length + 3) : d
}
const OUT = arg('out', join(root, '.cache', 'qol-snap'))
const ONLY = new Set(arg('only', 'saves,help,a11y,keys,report').split(','))
const W = Number(arg('w', '1280'))
const H = Number(arg('h', '800'))
if (!existsSync(join(root, 'out', 'main', 'index.js'))) { console.error('no build (npx electron-vite build)'); process.exit(2) }

const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming')
const REAL_SAVES = join(APPDATA, 'hockey-manager', 'saves')
const sha1 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex')
const fingerprint = () => Object.fromEntries((existsSync(REAL_SAVES) ? readdirSync(REAL_SAVES) : []).map((f) => [f, sha1(join(REAL_SAVES, f))]))

mkdirSync(OUT, { recursive: true })
const before = fingerprint()
const userData = join(OUT, `userdata-${Date.now()}`)
const saves = join(userData, 'saves')
mkdirSync(saves, { recursive: true })

// The newest old-build fixture (fictional league) as the autosave; a named save cut off halfway, newer than it.
const fx = join(root, 'src', 'main', '__fixtures__', 'old-saves')
const newest = readdirSync(fx).filter((f) => f.endsWith('.json.gz')).sort().at(-1)
copyFileSync(join(fx, newest), join(saves, 'autosave.json'))
const bytes = readFileSync(join(fx, newest))
writeFileSync(join(saves, 'my-season-k3f9a2.json'), bytes.subarray(0, Math.floor(bytes.length / 2)))

let n = 0
const snap = async (win, slug) => {
  const file = join(OUT, `${String(++n).padStart(2, '0')}-${slug}.png`)
  // Playwright's own shot crops to the unzoomed viewport when text is scaled; Electron's capture is the whole window.
  const png = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'))
  writeFileSync(file, Buffer.from(png, 'base64'))
  console.log(`  shot ${file}`)
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms))

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
let code = 0
try {
  const win = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }, [w, h]) => { for (const bw of BrowserWindow.getAllWindows()) { bw.webContents.setAudioMuted(true); bw.setContentSize(w, h) } }, [W, H])
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  await pause(800)

  if (ONLY.has('saves')) {
    await win.getByText(/Load career/i).first().click()
    await win.waitForSelector('.savemgr-row', { timeout: 30000 })
    await pause(600)
    await snap(win, 'load-list-damaged')
    await win.locator('.savemgr-row.damaged button.btn-primary').first().click()
    await win.waitForSelector('.choice-dialog, [role="alertdialog"], .modal:has-text("won\'t open")', { timeout: 60000 }).catch(() => undefined)
    await pause(1500)
    console.log('  dialogs:', JSON.stringify(await win.evaluate(() => [...document.querySelectorAll('[role="dialog"]')].map((d) => {
      const r = d.getBoundingClientRect(); const cs = getComputedStyle(d.parentElement)
      return { text: d.textContent.slice(0, 60), x: r.x, y: r.y, w: r.width, h: r.height, pos: cs.position, z: cs.zIndex, parent: d.parentElement.parentElement.className }
    }))))
    await snap(win, 'recovery-offer')
    await win.getByRole('button', { name: /Load the autosave/i }).click()
    await win.waitForSelector('.sidebar, .shell, nav', { timeout: 120000 })
    await pause(2500)
    await snap(win, 'recovered-into-career')
  } else {
    await win.getByText(/Continue/i).first().click()
    await win.waitForSelector('.sidebar, .shell, nav', { timeout: 120000 })
    await pause(2500)
  }

  // In-career checks (help, accessibility, shortcuts, bug report) live in a hook module: --hook=<file.mjs>.
  const hook = arg('hook', '')
  if (hook) {
    const mod = await import(new URL(`file:///${hook.replace(/\\/g, '/')}`).href)
    await mod.default({ win, app, snap, pause, OUT, ONLY })
  }
} catch (err) {
  console.error(err)
  code = 1
} finally {
  await app.close().catch(() => undefined)
  const after = fingerprint()
  if (JSON.stringify(before) !== JSON.stringify(after)) { console.error('REAL SAVES CHANGED'); code = 3 }
  else console.log('real saves untouched')
}
process.exit(code)
