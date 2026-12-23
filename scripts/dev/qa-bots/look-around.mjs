/**
 * LOOK AROUND: play a fresh fictional career in the BUILT app to a date, then photograph the screens asked for.
 * For "has anyone actually seen it?" checks after a batch of merges.
 *
 *   npx electron-vite build
 *   node scripts/dev/qa-bots/look-around.mjs --out=<dir> [--seed=424242] [--club=12] [--until=2026-12-20]
 *     [--screens="The Feed,Dynamics,Staff,Recruitment"] [--size=1600x900]
 *     [--world=mod]  (the installed roster mod)   [--save=<file>]  (load a copy of this save instead of a new career)
 *     [--press="The Feed>Wire;Roster>In the system"]   (a screen, then a control on it by its text)
 *
 * SAFETY: scratch HOCKEY_USER_DATA under --out, off-screen and muted (lib/app.mjs).
 */
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AppSession } from './lib/app.mjs'
import { Driver } from './lib/drive.mjs'
import { IssueLog } from './lib/issues.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const out = resolve(arg('out', join(root, 'build', 'look-around')))
mkdirSync(out, { recursive: true })
const [width, height] = arg('size', '1600x900').split('x').map(Number)
const until = Date.parse(arg('until', '2026-12-20'))
const userData = join(out, `userdata-${Date.now()}`)
const save = arg('save', '')
if (save) { mkdirSync(join(userData, 'saves'), { recursive: true }); copyFileSync(save, join(userData, 'saves', 'slot-1.json')) }
const s = new AppSession({ root, userData, width, height })
const log = new IssueLog({ outDir: out, bot: 'look', seed: arg('seed', '424242') })
const d = new Driver(s, log, {})
const errors = []
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const snap = async (name) => { await s.win.screenshot({ path: join(out, `${slug(name)}.png`) }).catch((e) => console.log('no shot', name, e.message)) }
try {
  await s.launch()
  if (save) {
    await s.win.waitForSelector('.title-menu', { timeout: 60000 })
    await s.win.click('.title-item:has-text("Load career")')
    await s.win.waitForSelector('.savemgr', { timeout: 10000 })
    await s.win.click('.savemgr-actions button:has-text("Load")')
    await s.win.waitForSelector('.topnav', { timeout: 180000 })
    await d.settle(6000)
    d.screen = 'shell'
    console.log('loaded', JSON.stringify(await d.top()))
    await snap('loaded')
  } else console.log('career', JSON.stringify(await d.startCareer({ seed: arg('seed', '424242'), clubIndex: Number(arg('club', '12')), world: arg('world', 'fictional') })))
  let stuck = 0
  let same = 0
  let last = ''
  const t0 = Date.now()
  while (Date.now() - t0 < 20 * 60000) {
    const t = await d.top()
    if (Date.parse(t.date) >= until) break
    same = t.date === last ? same + 1 : 0
    last = t.date
    if (same > 25) { console.log('NO DAY PASSED in 25 presses:', t.date, t.cont); await snap('stuck'); break }
    const r = await d.advance({ answer: 'first', gateStyle: 'delegate' })
    if (r.stuck && ++stuck > 2) { console.log('STUCK at', JSON.stringify(r.top)); await snap('stuck'); break }
    if (!r.stuck) stuck = 0
  }
  console.log('reached', JSON.stringify(await d.top()))
  for (const name of arg('screens', 'The Feed,Dynamics,Staff,Recruitment,Inbox,Free Agents').split(',')) {
    await d.closeModalIfAny()
    if (!(await d.visit(name)).ok) { console.log('not reached:', name); continue }
    await snap(name)
    const tabs = await d.tabLabels()
    console.log(name, '| tabs:', tabs.join(' / '))
    for (const tab of tabs) if ((await d.clickTab(tab)).ok) { await s.win.waitForTimeout(500); await snap(`${name}-${tab}`) }
  }
  for (const step of arg('press', '').split(';').filter(Boolean)) {
    const [name, ...texts] = step.split('>')
    await d.closeModalIfAny()
    if (!(await d.visit(name)).ok) { console.log('not reached:', name); continue }
    for (const text of texts) {
      const ok = await (async () => {
        const exact = s.win.locator('.shell-main').getByRole('button', { name: text, exact: true }).first()
        return (await exact.count()) ? exact.click({ timeout: 3000 }) : s.win.locator(`.shell-main button:has-text("${text}")`).first().click({ timeout: 3000 })
      })().then(() => true, () => false)
      if (!ok) console.log('no control:', name, text)
      await s.win.waitForTimeout(900)
    }
    await snap(step)
  }
} catch (e) { console.log('FAILED', e.stack ?? e); await snap('failed'); process.exitCode = 1 } finally {
  for (const e of s.events) if (/error|crash/.test(e.type)) errors.push(`${e.type}: ${e.text.slice(0, 200)}`)
  console.log('errors', errors.length, errors.slice(0, 5).join('\n'))
  for (const i of log.issues.values()) console.log(`[${i.severity}] ${i.kind} ${i.screen}: ${i.title}`.slice(0, 180))
  await s.close()
}
