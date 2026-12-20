/**
 * Mods screen snapshot: lays out fictional fixture mods (the examples plus broken, missing-dependency, conflicting and pre-manifest folders) in a scratch profile, opens the BUILT app off-screen and photographs the Mods screen (1760x1100 and 1280x800), Prepare for upload, the New Career list, and the "different mods" warning when a save is loaded with other mods running.
 *
 *   npx electron-vite build
 *   node scripts/dev/mods-snap.mjs --out=<dir> [--career]
 *
 * --career also starts a Lakeland career, waits for its autosave, switches the
 * kits mod off and relaunches to photograph the load warning (slower).
 *
 * SAFETY: HOCKEY_USER_DATA=<out>/userdata-*, never --user-data-dir; off-screen
 * (HOCKEY_OFFSCREEN=1), muted (--mute-audio + HOCKEY_MUTE=1); the real saves
 * folder is fingerprinted before and checked after. One app instance at a time.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`))
  return hit ? hit.slice(k.length + 3) : d
}
const OUT = arg('out', join(root, '.cache', 'mods-snap'))
const CAREER = process.argv.includes('--career')
if (!existsSync(join(root, 'out', 'main', 'index.js'))) { console.error('no build (npx electron-vite build)'); process.exit(2) }

const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming')
const REAL_SAVES = join(APPDATA, 'hockey-manager', 'saves')
const sha1 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex')
const fingerprint = () => Object.fromEntries((existsSync(REAL_SAVES) ? readdirSync(REAL_SAVES) : []).map((f) => [f, sha1(join(REAL_SAVES, f))]))

mkdirSync(OUT, { recursive: true })
const before = fingerprint()
const userData = join(OUT, `userdata-${Date.now()}`)
const mods = join(userData, 'mods')
mkdirSync(join(userData, 'saves'), { recursive: true })

/* fixture mods (all fictional) */
const ex = join(root, 'examples', 'mod-examples')
cpSync(join(ex, 'lakeland-league'), join(mods, 'lakeland-league'), { recursive: true })
cpSync(join(ex, 'lakeland-kits'), join(mods, 'lakeland-kits'), { recursive: true })
const png = readFileSync(join(ex, 'lakeland-league', 'preview.png'))
const put = (rel, body) => { mkdirSync(dirname(join(mods, rel)), { recursive: true }); writeFileSync(join(mods, rel), body) }
const mf = (o) => JSON.stringify({ manifestVersion: 1, author: 'Fixture', version: '1.0.0', gameVersion: '*', ...o }, null, 2)
put('lake-faces/mod.json', mf({ id: 'lake-faces', title: 'Lakeland Faces', kind: 'facepack', version: '2.1.0', description: 'Portraits for the Lakeland clubs.', dependencies: ['lakeland-league'] }))
for (const id of ['lhl-001', 'lhl-002', 'lhl-021']) put(`lake-faces/faces/${id}.png`, png)
put('retro-kits/mod.json', mf({ id: 'retro-kits', title: 'Northport Retro Kits', kind: 'kits', dependencies: ['classic-logos@>=2.0.0'] }))
put('retro-kits/kits.json', JSON.stringify({ teams: { NGL: { primary: '#5A2D82' } } }))
put('alt-kits/mod.json', mf({ id: 'alt-kits', title: 'Lakeland Alternate Kits', kind: 'kits', conflicts: ['lakeland-kits'], loadOrder: 'last' }))
put('alt-kits/kits.json', JSON.stringify({ teams: { NGL: { primary: '#FFFFFF' } } }))
put('broken-pack/mod.json', '{ "manifestVersion": 1, "id": "Broken Pack", "title": "", "kind": "cars" }')
put('broken-pack/faces/x.png', png)
put('my-faces/faces/lhl-101.png', png) // a folder from before mod.json
put('my-faces/setup.exe', 'MZ')
put('future-era/mod.json', mf({ id: 'future-era', title: '1987 Lakeland Season', kind: 'era', season: '1987-88', gameVersion: '>=3.0.0' }))
put('future-era/database.json', readFileSync(join(ex, 'lakeland-league', 'database.json')))

let n = 0
/** A row by its exact title (a "Needs X" line must not match row X). */
const row = (title) => `.mods-row:has(.mods-name:text-is("${title}"))`
const snap = async (win, slug) => {
  const file = join(OUT, `${String(++n).padStart(2, '0')}-${slug}.png`)
  await win.screenshot({ path: file })
  console.log(`  shot ${file}`)
}
const launch = async (w, h) => {
  const app = await _electron.launch({
    args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
    cwd: root,
    env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
  })
  const win = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }, [w, h]) => { for (const bw of BrowserWindow.getAllWindows()) { bw.webContents.setAudioMuted(true); bw.setContentSize(w, h) } }, [w, h])
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  return { app, win }
}

let code = 0
try {
  {
    const { app, win } = await launch(1760, 1100)
    try {
      await win.click('.title-item:has-text("Mods")')
      await win.waitForSelector('.mods-row', { timeout: 15000 })
      await win.waitForTimeout(700)
      await snap(win, 'mods-1760')
      await win.click(`${row('Northport Retro Kits')} .mods-main`)
      await win.waitForTimeout(300)
      await snap(win, 'mods-missing-dep')
      await win.click(`${row('Lakeland Hockey League')} .mods-main`)
      await win.click('button:has-text("Prepare for upload")')
      await win.waitForSelector('.mods-result', { timeout: 30000 })
      await win.waitForTimeout(300)
      await snap(win, 'mods-prepared')
      // Switch the kits off, then on again (state saves at once).
      await win.click(`${row('Lakeland Third Jerseys')} .mods-switch`)
      await win.waitForTimeout(400)
      await snap(win, 'mods-kits-off')
      await win.click(`${row('Lakeland Third Jerseys')} .mods-switch`)
      await win.waitForTimeout(300)
      await win.click('.mk-back')
      await win.click('.title-item:has-text("New career")')
      await win.waitForSelector('.setup-inner', { timeout: 15000 })
      await win.waitForTimeout(500)
      await snap(win, 'new-career-list')
      const staged = join(userData, 'workshop-staging', 'lakeland-league')
      console.log(`  staged upload: ${existsSync(join(staged, 'content', 'mod.json')) ? 'ok' : 'MISSING'} (${staged})`)
    } finally {
      await app.close()
    }
  }
  {
    const { app, win } = await launch(1280, 800)
    try {
      await win.click('.title-item:has-text("Mods")')
      await win.waitForSelector('.mods-row', { timeout: 15000 })
      await win.waitForTimeout(700)
      await snap(win, 'mods-1280x800')
      const fits = await win.evaluate(() => {
        const r = document.querySelector('.mods-panel')?.getBoundingClientRect()
        return { panelBottom: r?.bottom, h: innerHeight, docScroll: document.documentElement.scrollHeight > innerHeight + 1 }
      })
      console.log(`  1280x800 fit: ${JSON.stringify(fits)}`)
      if (CAREER) {
        await win.click('.mk-back')
        await win.click('.title-item:has-text("New career")')
        await win.waitForSelector('.setup-inner', { timeout: 15000 })
        await win.click('.nc-db:has(.nc-db-name:text-is("Lakeland Hockey League"))')
        await win.click('.nc-cta')
        await win.waitForSelector('.club-card', { timeout: 60000 })
        await win.click('.club-card >> nth=0')
        await win.click('.brief-cta')
        await win.waitForSelector('text=Continue', { timeout: 300000 })
        await win.waitForTimeout(1500)
        await win.click('.topnav-util-btn[title*="save" i]', { timeout: 10000 }).catch((e) => console.log(`  save click: ${e.message.split('\n')[0]}`))
        const deadline = Date.now() + 90000
        while (!readdirSync(join(userData, 'saves')).length && Date.now() < deadline) await win.waitForTimeout(1000)
        console.log(`  saves: ${readdirSync(join(userData, 'saves')).join(', ') || 'none'}`)
      }
    } finally {
      await app.close()
    }
  }
  if (CAREER && readdirSync(join(userData, 'saves')).length) {
    // Switch a running kits mod off behind the save's back, then load it.
    const statePath = join(userData, 'mods-state.json')
    const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : { version: 1, disabled: [], order: [] }
    state.disabled = [...new Set([...state.disabled, 'alt-kits'])]
    writeFileSync(statePath, JSON.stringify(state))
    const { app, win } = await launch(1280, 800)
    try {
      await win.click('.mt-hero, .title-item:has-text("Continue")', { timeout: 15000 }).catch(() => win.click('text=Continue'))
      await win.waitForSelector('.modal:has-text("Different mods")', { timeout: 30000 })
      await win.waitForTimeout(300)
      await snap(win, 'load-different-mods')
    } finally {
      await app.close()
    }
  }
} catch (err) {
  console.error(err)
  code = 1
}
const after = fingerprint()
if (JSON.stringify(before) !== JSON.stringify(after)) { console.error('REAL SAVES CHANGED'); code = 3 }
else console.log('  real saves untouched')
process.exit(code)
