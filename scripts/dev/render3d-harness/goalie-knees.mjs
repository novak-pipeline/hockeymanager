// How often a goalie turns far while he is down on his knees, from his plan (goalie/night.ts). Nothing is drawn.
//   R3D_PORT=5218 node scripts/dev/render3d-harness/goalie-knees.mjs [--seeds=3,12,27] [--deg=60] [--list=20]
// A turn: his whole body coming round more than --deg while neither skate is flat on the ice, from where it starts to where it stops.
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.route('**/blank-scan', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5218}/blank-scan`)
for (const seed of opt('seeds', '3,12,27').split(',').map(Number)) {
  const r = await p.evaluate(async ({ src, seed, deg }) => {
    const [G, A, D, N] = await Promise.all(['data/generate.ts', 'engine/agent/agentSim.ts', 'render3d/camera/stoppages.ts', 'render3d/goalie/night.ts'].map((f) => import(/* @vite-ignore */ src + f)))
    const data = G.generateLeague({ seed }), team = (i) => data.teams.get(data.league.teams[i]), out = []
    const stream = A.agentSimGame(team(0), team(1), (id) => data.players.get(id), { seed: seed * 7 }).stream, frame = stream.find((e) => e.type === 'frame')
    let down = 0, all = 0, fast = 0
    for (const side of ['home', 'away']) {
      const id = (side === 'home' ? frame.homeGoalie : frame.awayGoalie).player, n = N.planNight({ stream, side, id, mine: (x) => x === id, dead: D.deadWindowsOf(stream) })
      const end = (n.track.n - 1) * n.track.dt, h = 1 / 60, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
      let was = null, turn = null
      const close = (t) => { if (turn && Math.abs(turn.a) * 57.3 >= deg) out.push({ side, id, t: turn.t, s: t - turn.t, deg: turn.a * 57.3, most: turn.most * 57.3 }); turn = null }
      for (let t = 0; t < end; t += h) {
        const q = N.nightAt(n, t), low = q.shape.L.flat < 0.5 && q.shape.R.flat < 0.5; all++
        if (!low) { close(t); was = null; continue }
        down++
        const v = was === null ? 0 : wrap(q.stand.yaw - was) / h; was = q.stand.yaw
        if (Math.abs(v) * 57.3 > 250) fast++
        if (Math.abs(v) < 0.35) { close(t); continue }
        if (turn && Math.sign(v) !== Math.sign(turn.a)) close(t)
        turn ??= { t, a: 0, most: 0 }
        turn.a += v * h; turn.most = Math.max(turn.most, Math.abs(v))
      }
    }
    return { out, down: down / 60, all: all / 60, fast: fast / 60 }
  }, { src: `/@fs/${process.cwd().replace(/\\/g, '/')}/src/`, seed, deg: Number(opt('deg', 60)) })
  console.log(`seed ${seed}: ${r.out.length} turns over ${opt('deg', 60)} degrees while down; down ${r.down.toFixed(0)} s, over 250 deg/s ${r.fast.toFixed(1)} s of it`)
  for (const x of r.out.sort((a, c) => c.most - a.most).slice(0, Number(opt('list', 20)))) console.log(`  ${x.id} ${x.t.toFixed(2)} ${x.deg.toFixed(0).padStart(5)} deg in ${x.s.toFixed(2)} s, at most ${x.most.toFixed(0)} deg/s`)
}
await b.close()
