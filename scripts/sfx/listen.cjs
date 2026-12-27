// Runs the bundled listening page in a hidden, muted Electron window (scripts/sfx/listen.mjs) and writes raw stereo
// float files. The window's audio is an OfflineAudioContext: it has no output device. Both belts are on anyway.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const [bundle, sounds, scenesFile, out, only] = process.argv.slice(-5)
app.commandLine.appendSwitch('mute-audio')
app.disableHardwareAcceleration()
app.setPath('userData', path.join(out, 'electron'))

app.whenReady().then(async () => {
  let code = 0
  try {
    fs.mkdirSync(out, { recursive: true })
    const html = path.join(out, 'page.html')
    fs.writeFileSync(html, '<!doctype html><meta charset="utf-8"><body></body>')
    // our own page only, no network: node in it, to read the sounds and write the results
    const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true, nodeIntegration: true, contextIsolation: false, backgroundThrottling: false } })
    w.webContents.setAudioMuted(true)
    w.webContents.on('console-message', (e) => console.log(`  page: ${e.message}`))
    await w.loadFile(html)
    await w.webContents.executeJavaScript(`(() => {
      const fs = require('node:fs'), path = require('node:path')
      window.hockey = { sfx: { file: async (n) => { try { return new Uint8Array(fs.readFileSync(path.join(${JSON.stringify(sounds)}, n))) } catch { return null } } } }
      window.save = (n, ch) => { const o = new Float32Array(ch[0].length * 2); for (let i = 0; i < ch[0].length; i++) { o[2 * i] = ch[0][i]; o[2 * i + 1] = ch[1][i] } fs.writeFileSync(path.join(${JSON.stringify(out)}, n + '.f32'), Buffer.from(o.buffer)) }
      window.scenes = JSON.parse(fs.readFileSync(${JSON.stringify(scenesFile)}, 'utf8'))
    })()`)
    await w.webContents.executeJavaScript(`{${fs.readFileSync(bundle, 'utf8')}\n;0}`)
    const jobs = JSON.parse(fs.readFileSync(path.join(path.dirname(scenesFile), 'jobs.json'), 'utf8'))
    for (const [name, call] of jobs) {
      if (only !== 'all' && !only.split(',').includes(name)) continue
      const peak = await w.webContents.executeJavaScript(`(async () => { const c = await window.listen.${call}; window.save(${JSON.stringify(name)}, c); let p = 0; for (const x of c) for (const v of x) p = Math.max(p, Math.abs(v)); return p })()`)
      console.log(`ok ${name}: peak ${peak.toFixed(4)}`)
      if (name.startsWith('muted') && peak !== 0) { console.log(`Error ${name}: not silent`); code = 1 }
    }
  } catch (e) { console.log(`Error ${e && e.stack || e}`); code = 1 }
  app.exit(code)
})
