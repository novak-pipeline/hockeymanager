#!/usr/bin/env node
/**
 * v8-parting.mjs - where one seed becomes two games in two V8 versions (Node, the game's Electron, the installed Chrome): the first Math call
 * they answer differently, and the first event of the game that differs. Asks all three the same questions too, and plays
 * the game once more with every answer rounded: equal then = Math is all of it. Changes nothing, draws nothing, reads no save.
 *   node scripts/dev/v8-parting.mjs <bundle> [seed] [fixture]     bundle: esbuild scripts/dev/v8-parting.entry.ts --bundle --format=iife
 *     --target=es2015 (so that ** is Math.pow and is seen too) --supported:bigint=true --keep-names --tsconfig=tsconfig.web.json
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const [, , file, seed = '3', fixture = '3'] = process.argv, src = readFileSync(file, 'utf8'), BLOCK = 2000
const dir = mkdtempSync(join(tmpdir(), 'v8-parting-')), io = join(dir, 'io.json')
// (through a file: an answer of 100 MB does not fit a pipe)
const shell = (exe, call, args) => {
  writeFileSync(io, JSON.stringify(args))
  // (the port on the command line does nothing here: it tells the team's watcher that this electron.exe is a tool, not Max playing)
  execFileSync(exe, ['-e', `const fs=require('fs');eval(fs.readFileSync(${JSON.stringify(file)},'utf8'));const a=JSON.parse(fs.readFileSync(${JSON.stringify(io)},'utf8'));fs.writeFileSync(${JSON.stringify(io)},JSON.stringify({v8:process.versions.v8,is:${call}(...a)}))`, '--', '--remote-debugging-port=0'], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: 'inherit' })
  return JSON.parse(readFileSync(io, 'utf8'))
}
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] })
const page = await b.newPage(); await page.addScriptTag({ content: src })
const who = {
  node: (c, a) => shell(process.execPath, c, a), electron: (c, a) => shell('K:/Hockey Game/node_modules/electron/dist/electron.exe', c, a),
  chrome: async (c, a) => ({ v8: 'Chrome ' + b.version(), is: await page.evaluate(([c, a]) => globalThis[c](...a), [c, a]) }),
}
const pairs = [['node', 'electron'], ['electron', 'chrome'], ['node', 'chrome']], S = +seed, F = +fixture
const games = async (title, ...more) => {
  const all = {}
  console.log(`\n== ${title}`)
  for (const k in who) { const { v8, is } = await who[k]('__parting', [S, F, BLOCK, -1, ...more]); all[k] = is; console.log(k.padEnd(9), v8, JSON.stringify(is.marks), is.events.length, 'events') }
  for (const [x, y] of pairs) {
    const ev = all[x].events.findIndex((v, i) => v !== all[y].events[i])
    console.log(`${x} against ${y}: ${ev < 0 ? 'the same game' : `the games part at event ${ev}, second ${JSON.parse(all[x].events[ev]).playT}`}`)
  }
  return all
}
try {
  const all = await games('as it is')
  console.log('Math calls', JSON.stringify(all.electron.count))
  // the same questions to all three
  const asked = all.electron.samples, said = {}
  for (const k in who) said[k] = (await who[k]('__answer', [asked])).is
  console.log('\nthe same calls, answered differently (of every 97th call):')
  for (const f of new Set(asked.map((x) => x[0]))) {
    const is = asked.map((x, i) => (x[0] === f ? i : -1)).filter((i) => i >= 0)
    const row = pairs.map(([x, y]) => { const d = is.filter((i) => said[x][i] !== said[y][i]); return `${x}/${y} ${((100 * d.length) / is.length).toFixed(2)}%${d.length ? ` most ${Math.max(...d.map((i) => Math.abs(said[x][i] / said[y][i] - 1))).toExponential(1)}` : ''}` })
    console.log(`  ${f.padEnd(6)} ${String(is.length).padStart(6)}  ${row.join('   ')}`)
    const d = is.find((i) => said.electron[i] !== said.chrome[i] || said.node[i] !== said.electron[i]); if (d !== undefined) console.log(`         e.g. ${f}(${asked[d][1].join(', ')}): node ${said.node[d]}, electron ${said.electron[d]}, chrome ${said.chrome[d]}`)
  }
  // the first call of the game answered differently
  for (const [x, y] of pairs) {
    const at = all[x].blocks.findIndex((v, i) => v !== all[y].blocks[i])
    if (at < 0) { console.log(`\n${x} against ${y}: all whole blocks equal`); continue }
    const p = (await who[x]('__parting', [S, F, BLOCK, at])).is.hits, q = (await who[y]('__parting', [S, F, BLOCK, at])).is.hits, i = p.findIndex((v, i) => v.f !== q[i]?.f || v.r !== q[i].r)
    console.log(`\n${x} against ${y}: first at call ${p[i]?.n}, Math.${p[i]?.f}(${p[i]?.a.join(', ')}) = ${p[i]?.r} or ${q[i]?.r}\n   ${p[i]?.at}`)
  }
  await games('every Math answer cut to 24 bits in all three', true)
} finally { await b.close(); rmSync(dir, { recursive: true, force: true }) }
