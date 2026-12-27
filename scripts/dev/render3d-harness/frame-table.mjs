// One table of a frame's processor time, biggest first, adding up to the whole, from the call trees cpu-profile.mjs keeps.
//   node scripts/dev/render3d-harness/cpu-profile.mjs --views=wide --at=82,600,1100,1739 --raw=<raw.json>
//   node scripts/dev/render3d-harness/frame-table.mjs <raw.json> [--deep=<part of a row's name>: that row by function]
// One column a harness (cpu-profile.mjs --base=5204@3: rung 3 of the ladder beside High).
// Every sample goes to one row: the first rule below that any function on its call stack meets. readPixels (the harness waiting for the
// graphics card) is left out; "(program)" is Chrome itself, counted apart.
import { readFileSync } from 'node:fs'
const all = JSON.parse(readFileSync(process.argv[2], 'utf8')), deep = process.argv.find((a) => a.startsWith('--deep='))?.slice(7)
const has = (s, ...n) => n.some((x) => s.some((f) => f === x))
const RULES = [
  ['garbage collection', (s) => has(s, '(garbage collector)')],
  ['men: skinning (bones to the card)', (s) => s.some((f, i) => f === 'update' && s[i - 1] === 'projectObject')],
  ['draws: shadows', (s) => has(s, 'OneShadow.shadows.render', 'WebGLShadowMap.render')],
  ['draws: mirror in the ice', (s) => has(s, 'renderReflection')],
  ['draws: main picture, walking and sorting the scene', (s) => has(s, 'render') && has(s, 'WebGLRenderer.render') && has(s, 'projectObject', 'sort')],
  ['draws: main picture', (s) => has(s, 'renderScene')],
  ['draws: post passes', (s) => has(s, 'WebGLRenderer.render') || (has(s, 'render') && !has(s, 'renderAt'))],
  ['world matrices, whole scene', (s) => has(s, 'worldMatrices')],
  ['men: cloth (swing)', (s) => has(s, 'step') && s.at(-1) !== '' && s.some((f, i) => f === 'step' && s.files[i] === 'swing.ts')],
  ['officials', (s) => has(s, 'updateOfficials')],
  ['goalies', (s) => has(s, 'updateGoaliePose')],
  ['benches', (s) => has(s, 'updateBench', 'cullBench')],
  ['men: arms and hold', (s) => s.some((f, i) => ['armIk.ts', 'lastWord.ts', 'gripState.ts', 'armSolve.ts'].includes(s.files[i])) || has(s, 'rideGrips', 'rig.preStick', 'seatTop', 'groundStick', 'stickOffBoards', 'syncStick')],
  ['men: clips and layers (athlete apply)', (s) => has(s, 'updatePose') && has(s, 'apply')],
  ['men: pose, the rest', (s) => has(s, 'updatePose', 'syncSide', 'skatesDown', 'iceUnder')],
  ['play state, puck, the rest of renderAt', (s) => has(s, 'renderAt')],
  ['crowd and arena', (s) => has(s, 'updateArena')],
  ['camera, labels, marks, cues', (s) => has(s, 'updateCamera', 'updateMarkers', 'drawLabels', 'updateMarks', 'updateCues')],
  ['telling the screen (React, overlay)', (s) => has(s, 'emit')],
  ['choosing the camera (director)', (s) => s.files.some((f) => /^(director|directorCams|cuts|ahead)\.ts$/.test(f))],
  ['the rest of the loop', (s) => has(s, 'animLoop')],
  ['Chrome itself', () => true],
]
const table = (raws) => {
  const rows = new Map(RULES.map(([n]) => [n, { t: 0, fn: new Map() }]))
  let frames = 0, total = 0
  for (const r of raws) {
    frames += r.frames
    const by = new Map(r.profile.nodes.map((n) => [n.id, { ...n, t: 0 }]))
    r.profile.samples.forEach((id, i) => { by.get(id).t += (r.profile.timeDeltas[i + 1] ?? 0) / 1000 })
    const walk = (n, names, files) => {
      const fn = n.callFrame.functionName, file = n.callFrame.url.split('?')[0].split('/').pop()
      if (fn === 'readPixels' || fn === '(idle)') return
      const s = [...names, fn], fs = [...files, file]
      s.files = fs
      if (n.t > 0) {
        const row = rows.get(RULES.find(([, is]) => is(s))[0])
        row.t += n.t; total += n.t
        const k = `${fn || '(anon ' + (n.callFrame.lineNumber + 1) + ')'} ${file || 'native'}`
        row.fn.set(k, (row.fn.get(k) ?? 0) + n.t)
      }
      for (const c of n.children ?? []) walk(by.get(c), s, fs)
    }
    walk(by.get(r.profile.nodes[0].id), [], [])
  }
  return { rows, frames, total }
}
const ports = [...new Set(all.map((r) => r.port))], T = ports.map((p) => table(all.filter((r) => r.port === p)))
console.log(ports.map((p) => p.padStart(14)).join(''))
for (const [n] of [...T[0].rows].sort((a, b) => b[1].t - a[1].t)) {
  console.log(T.map((t) => `${(t.rows.get(n).t / t.frames).toFixed(2).padStart(6)} ms ${(100 * t.rows.get(n).t / t.total).toFixed(0).padStart(3)}%`).join(' ') + `  ${n}`)
  if (deep && n.includes(deep)) for (const [k, t] of [...T[0].rows.get(n).fn].sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(`          ${(t / T[0].frames).toFixed(2)}  ${k}`)
}
console.log(T.map((t) => `${(t.total / t.frames).toFixed(2).padStart(6)} ms     `).join(' ') + `  a picture (${T.map((t) => t.frames).join(', ')} pictures)`)
