/** node scripts/dev/check-shootout.mjs [seed] — fictional clubs, tied after OT, no renderer. */
import { createServer } from 'vite'

const server = await createServer({
  configFile: 'vitest.config.ts', server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true }
})
try {
  const load = path => server.ssrLoadModule('/src/' + path + '.ts')
  const { generateLeague } = await load('data/generate')
  const { runGame } = await load('engine/full/fullSim')
  const { playShootout } = await load('engine/agent/playShootout')
  const { FRAME_DT, agentSimGame } = await load('engine/agent/agentSim')
  const seed = Number(process.argv[2] ?? 1)
  const data = generateLeague({ seed: 99 })
  const team = i => data.teams.get(data.league.teams[i])
  const game = process.argv.includes('--live')
    ? agentSimGame(team(0), team(1), id => data.players.get(id), { seed })
    : runGame(team(0), team(1), id => data.players.get(id), { seed },
    () => (ctx, _h, _a, spec) => {
      ctx.stream.push({ type: 'periodEnd', period: spec.period, t: spec.lengthSeconds, playT: spec.absBase + spec.lengthSeconds })
      return { ended: false }
    }, (ctx, h, a, p, t) => playShootout(ctx, h, a, p, t, seed, FRAME_DT))
  let start = 0
  for (const e of game.stream) {
    if (e.type === 'shootoutStart') start = e.playT
    if (e.type === 'shootoutEnd') console.log(e.round, e.side, e.shooter, 'vs', e.goalie,
      e.deke ?? '', e.shotType ?? '', e.spot, e.result, (e.playT - start).toFixed(2) + 's')
  }
  console.log('Final', game.homeGoals, game.awayGoals, game.decidedBy)
} finally {
  await server.close()
}
