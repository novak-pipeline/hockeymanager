// The harness's own games (?seed=n) by what the goalies do in them, to find a moment to watch: every second save, two-pad stack, loose puck
// poked away (poke), jab at a man whose move he read (jab), and every move put on him. Played in Chrome because the same seed drifts into another game under Node after some minutes. Nothing is drawn.
//   R3D_PORT=5206 node scripts/dev/render3d-harness/goalie-scan.mjs <out.txt> --seeds=1-24 [--all=1: every save]
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] })
const p = await b.newPage(), base = `http://localhost:${process.env.R3D_PORT ?? 5206}`
await p.route('**/blank-scan', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
await p.goto(`${base}/blank-scan`)
const [from, to] = opt('seeds', '1-24').split('-').map(Number), rows = []
for (let seed = from; seed <= (to ?? from); seed++) {
  rows.push(...await p.evaluate(async ({ src, seed, all }) => {
    const [G, A, D, N] = await Promise.all(['data/generate.ts', 'engine/agent/agentSim.ts', 'render3d/camera/stoppages.ts', 'render3d/goalie/night.ts'].map((f) => import(/* @vite-ignore */ src + f)))
    const data = G.generateLeague({ seed }), team = (i) => data.teams.get(data.league.teams[i]), out = []
    const stream = A.agentSimGame(team(0), team(1), (id) => data.players.get(id), { seed: seed * 7 }).stream, frame = stream.find((e) => e.type === 'frame')
    const abs = (e) => e.playT ?? (e.period - 1) * 1200 + e.t
    for (const side of ['home', 'away']) {
      const id = (side === 'home' ? frame.homeGoalie : frame.awayGoalie).player
      const n = N.planNight({ stream, side, id, mine: (x) => x === id, dead: D.deadWindowsOf(stream) }), saves = n.acts.filter((x) => x.what === 'save')
      for (const x of n.acts) {
        const again = x.what === 'save' && saves.some((y) => y.t < x.t && x.t - y.t < 2.2)
        if ((x.what === 'poke' && x.how !== 'stop') || x.how.includes('stack') || again || (all && x.what === 'save')) out.push(`${seed} ${side} ${x.t.toFixed(1)} ${again ? 'again ' : ''}${x.what} ${x.how} at ${x.hit?.map((v) => v.toFixed(1)).join(',')}`)
      }
    }
    // the moves on a goalie he read (the puck knocked away) and the ones that beat him
    const gs = [frame.homeGoalie.player, frame.awayGoalie.player]
    for (const e of stream) if (e.type === 'deke' && gs.includes(e.on)) out.push(`${seed} ${e.on === gs[0] ? 'home' : 'away'} ${abs(e).toFixed(1)} deke ${e.kind} ${e.success ? 'beat him' : 'he read it'}`)
    return out
  }, { src: `/@fs/${process.cwd().replace(/\\/g, '/')}/src/`, seed, all: opt('all', '') }))
}
writeFileSync(args[0], rows.join('\n') + '\n'); console.log(rows.length, 'moments'); await b.close()
