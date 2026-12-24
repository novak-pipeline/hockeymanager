// What survives a seek: the same moment reached on a fresh page and again after play somewhere else. Every bone of every man should be in the
// same place both times; what is not is memory from the old place (a replay seeks, so a viewer sees it). Silent, nothing is drawn.
//   R3D_PORT=5202 node scripts/dev/render3d-harness/seek-clean.mjs [--seed=3] [--to=300,2156,3066] [--from=232,2212 (played 6 s first)] [--frames=90] [--q=]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const opt = (k, d) => process.argv.slice(2).find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const nums = (k, d) => opt(k, d).split(',').map(Number)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const run = async (from, to, frames) => {
  const p = await b.newPage({ viewport: { width: 640, height: 360 } })
  await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&arena=0&w=640&h=360&seed=${opt('seed', 3)}&engine=agent&model=owner&${opt('q', '')}`)
  await p.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 }); await p.waitForTimeout(1500)
  const out = await p.evaluate(({ from, to, frames }) => {
    const R = window.__r3d, J = ['hips', 'chest', 'head', 'hand_L', 'hand_R', 'forearm_L', 'forearm_R', 'shin_L', 'shin_R', 'foot_L', 'foot_R', 'stick']
    R.renderer.setAnimationLoop(null); R.composer.render = () => {}; R.adaptQuality = () => {}
    let s = 7; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    let now = 1e6; for (let i = 0; i < 3; i++) R.animLoop((now += 1000 / 60)); const go = (t, n, see) => { R.seekFraction(t / window.__duration); R.play(); for (let i = 0; i < n; i++) { R.animLoop((now += 1000 / 60)); see?.(i) } }
    const runs = []
    for (const t of to) {
      if (from) go(from, 360)
      s = 7; const one = {}
      go(t, frames, (i) => { for (const m of [...R.homePoses, ...R.awayPoses, ...(R.officials?.() ?? [])]) if (m.rig.visible) { const id = m.playerId ?? `official ${m.official ?? ''}${(R.officials?.() ?? []).indexOf(m)}`; (one[id] ??= {})[i] = J.map((n) => { const e = m.rig.bones[n]?.matrixWorld.elements; return e ? [e[12], e[13], e[14]] : [0, 0, 0] }) } })
      runs.push(one)
    }
    return { runs, J }
  }, { from, to, frames })
  await p.close()
  return out
}
// jerks a viewer sees after the cut: changes of speed over the jank meter's limits (m/s2), and the worst of them
const LIMIT = { hand_L: 130, hand_R: 130, foot_L: 250, foot_R: 250, head: 25, forearm_L: 120, forearm_R: 120, shin_L: 190, shin_R: 190 }
const jerks = (one, J) => {
  let n = 0, worst = 0, what = 'none'
  for (const id of Object.keys(one)) J.forEach((name, j) => { if (LIMIT[name]) for (let i = 2; i < frames; i++) { const [a, b, c] = [i - 2, i - 1, i].map((k) => one[id][k]?.[j]); if (!a || !b || !c) continue; const x = 0.3048 * 3600 * Math.hypot(...a.map((v, k) => v - 2 * b[k] + c[k])); if (x > LIMIT[name] * 1.2) n++; if (x / LIMIT[name] > worst) { worst = x / LIMIT[name]; what = `${id} ${name} ${x.toFixed(0)} at frame ${i}` } } })
  return `${n} (${what})`
}
const to = nums('to', '300,2156,3066'), frames = Number(opt('frames', 90)), fresh = {}
for (const t of to) fresh[t] = (await run(null, [t], frames)).runs[0]
for (const from of nums('from', '232,2212')) {
  const { runs, J } = await run(from, to, frames)
  runs.forEach((one, k) => {
    const rows = []
    for (const id of Object.keys(fresh[to[k]])) {
      let most = 0, what = ''
      const worst = J.map(() => 0)
      for (const i of Object.keys(fresh[to[k]][id])) { const a = fresh[to[k]][id][i], c = one[id]?.[i]; if (!c) { what ||= ` missing at ${i}`; continue } a.forEach((v, j) => { const d = Math.hypot(v[0] - c[j][0], v[1] - c[j][1], v[2] - c[j][2]); worst[j] = Math.max(worst[j], d); if (d > most) { most = d; what = ` ${J[j]} at frame ${i}` } }) }
      rows.push([most, `${id} ${most.toFixed(2)} ft${what} (hips ${worst[0].toFixed(2)})`])
    }
    rows.sort((a, c) => c[0] - a[0])
    console.log(`from ${from} to ${to[k]}: ${rows.filter((r) => r[0] > 0.05).length} of ${rows.length} men differ by over 0.05 ft; ` + rows.slice(0, 6).map((r) => r[1]).join(' | '))
    console.log(`  jerks after the cut: first visit ${jerks(fresh[to[k]], J)}, coming back ${jerks(one, J)}`)
  })
}
await b.close()
