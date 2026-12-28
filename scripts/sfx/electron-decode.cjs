// npm run build:sfx, step 'check' (second half): decode every built file with the game's own
// engine — Electron's Chromium, decodeAudioData in an OfflineAudioContext — in one hidden,
// offscreen window with a throwaway profile under $SFX_LAB. FFmpeg (the python check) and
// Chromium decode Opus differently on sharp transients, so the browser has the last word on
// clipping. Writes $SFX_LAB/export-r3/decode-check.json; exit 1 if any file fails to decode or
// decodes past full scale.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const LAB = (process.env.SFX_LAB || 'K:/sfx-lab').replace(/\\/g, '/')
const EXP = path.join(LAB, process.env.SFX_EXPORT || 'export-r3')
app.disableHardwareAcceleration()
app.setPath('userData', path.join(LAB, 'electron-check'))

app.whenReady().then(async () => {
  let code = 0
  try {
    const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true, sandbox: true, contextIsolation: true } })
    await w.loadURL('data:text/html,<html><body></body></html>')
    const man = JSON.parse(fs.readFileSync(path.join(EXP, 'manifest.json'), 'utf8'))
    const files = Object.values(man.sounds).flatMap((s) => s.files.map((f) => f.file)).filter((f) => /^[a-z_0-9]+\.ogg$/.test(f))
    const out = []
    for (const f of files) {
      const b64 = fs.readFileSync(path.join(EXP, f)).toString('base64')
      const r = await w.webContents.executeJavaScript(`(async () => {
        const bytes = Uint8Array.from(atob('${b64}'), (c) => c.charCodeAt(0))
        const ctx = new OfflineAudioContext(2, 48000, 48000)
        try {
          const b = await ctx.decodeAudioData(bytes.buffer)
          let pk = 0
          for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i])) }
          return { ok: true, dur: b.duration, ch: b.numberOfChannels, peak: pk }
        } catch (e) { return { ok: false, err: String(e) } }
      })()`)
      out.push({ file: f, ...r })
    }
    const bad = out.filter((o) => !o.ok)
    const over = out.filter((o) => o.ok && o.peak >= 1)
    const maxPeak = Math.max(...out.map((o) => o.peak || 0))
    fs.writeFileSync(path.join(EXP, 'decode-check.json'), JSON.stringify({ files: out.length, bad, over, maxPeak }, null, 1))
    console.log(`ok chromium decoded ${out.length - bad.length}/${out.length} files, max sample peak ${(20 * Math.log10(maxPeak)).toFixed(2)} dBFS`)
    for (const b of bad) console.log(`Error ${b.file}: ${b.err}`)
    for (const o of over) console.log(`Error ${o.file}: decodes to ${o.peak.toFixed(3)} (past full scale)`)
    if (bad.length || over.length) code = 1
  } catch (e) {
    console.log(`Error ${e}`)
    code = 1
  }
  app.exit(code)
})
