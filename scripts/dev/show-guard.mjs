// A show that fails never costs the game: errors are thrown on purpose inside the planning and inside the drawing of banner night, the
// handshake line and the Cup night, in the real match viewer (renderer/dev/broadcastHarness.tsx). Banner night must go on to the opening
// faceoff with the clock running, the scenes after a game to the final screen, the Cup night by itself must close (the app then opens the mail).
//   node scripts/dev/show-guard.mjs [--port=5296] [--only=banner]     (needs: vite --config scripts/dev/vite.renderer-dev.config.mjs --port 5296)
// `control` cases throw nothing: they prove that the show was really on when the others were broken.
import { chromium } from 'playwright-core'
const opt = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d, port = opt('port', '5296'), only = new RegExp(opt('only', '.'))
const SHOWS = { banner: 'banner=1&at=0', series: 'after=series', won: 'after=won', night: 'after=night' }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
let bad = 0
for (const [show, q] of Object.entries(SHOWS)) for (const where of ['control', 'plan', 'draw']) {
  if (!only.test(`${show}-${where}`)) continue
  const page = await b.newPage({ viewport: { width: 960, height: 540 } }), loose = [], said = []
  page.on('pageerror', (e) => loose.push(e.message.slice(0, 160)))
  page.on('console', (m) => { if (m.type() === 'error' && /show|scenes/.test(m.text())) said.push(m.text().slice(0, 90)) })
  await page.addInitScript(({ where }) => {
    window.WebSocket = class extends EventTarget { close() {} send() {} }
    for (const [k, v] of Object.entries({ hockeyMatchRenderer: '3d', hockeyMatchQuality: 'low', hockeyMatchPanel: 'closed' })) localStorage.setItem(k, v)
    const G = (window.__guard = { thrown: 0, shown: 0 }), boom = (w) => { G.thrown++; throw new Error(`on purpose, ${w}`) }, done = new WeakSet()
    setInterval(() => {
      const R = window.__r3dViewer
      if (!R || done.has(R)) return
      done.add(R)
      if (where === 'plan') { R.preInput = () => boom('preInput'); R.planAfterShow = () => boom('planAfterShow') }
      const draw = R.drawPrePucks
      R.drawPrePucks = function (dt) { G.shown++; if (where === 'draw' && G.shown > 40) boom('drawing'); return draw.call(this, dt) }
    }, 10)
  }, { where })
  let end = 'nothing happened'
  try {
    // (a game nobody watches from the start: it opens at the third period and is taken to three seconds before its end)
    const at = show === 'banner' || show === 'night' ? '' : '&at=3597'
    await page.goto(`http://localhost:${port}/dev/broadcast-harness.html?r=3d&seed=3&days=30&fixture=3&${q}${at}`, { timeout: 240000 })
    await page.waitForFunction(() => !!window.__r3dViewer, null, { timeout: 240000 })
    if (show === 'banner') await page.getByText('Full Game', { exact: true }).first().click({ timeout: 240000 })
    if (at) await page.evaluate(async () => { const R = window.__r3dViewer; while (!R.playing) await new Promise((r) => setTimeout(r, 100)); R.seekFraction(1 - 3 / window.__bc.duration); R.play() })
    const want = where === 'control'
      ? () => window.__guard.shown > 60 && 'the show runs'
      : show === 'banner' ? () => { const R = window.__r3dViewer; return window.__guard.thrown > 0 && !R.inPregame && R.clockPos > 1 && R.playing && `playing, clock ${R.clockPos.toFixed(1)}` }
      : show === 'night' ? () => window.__guard.thrown > 0 && window.__bcClosed && 'closed'
      : () => window.__guard.thrown > 0 && /box score|three stars/i.test(document.body.innerText) && 'final screen'
    end = await (await page.waitForFunction(want, null, { timeout: 150000, polling: 200 })).jsonValue()
  } catch (e) { bad++; end = `FAILED: ${String(e.message).split('\n')[0].slice(0, 160)} ${JSON.stringify(await page.evaluate(() => ({ ...window.__guard, clock: window.__r3dViewer?.clockPos, pre: window.__r3dViewer?.inPregame, playing: window.__r3dViewer?.playing, text: document.body.innerText.slice(0, 200) })).catch(() => 'page gone'))}` }
  if (loose.length) { bad++; end += ` UNCAUGHT: ${loose[0]}` }
  console.log(`${show} ${where}: ${end}${said.length ? ` (${said.length} logged)` : ''}`)
  await page.close()
}
console.log(bad ? `${bad} BAD` : 'all good')
await b.close()
process.exitCode = bad ? 1 : 0
