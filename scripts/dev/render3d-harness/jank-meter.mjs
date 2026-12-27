// Jank meter (src/render3d/jankMeter.ts; docs/3D-ANIM-HANDOFF.md "Animation smoothness"): joint acceleration
// spikes, pops at clip switches, foot slide and hands off the shaft for every drawn skater and goalie over
// several windows of a game, on the real renderer with a fixed 60 Hz clock; each fault put down to a cause.
//   R3D_PORT=5203 node scripts/dev/render3d-harness/jank-meter.mjs [--seed=5] [--windows=6] [--secs=40]
//        [--from=0.05] [--to=0.95] [--model=owner] [--out=<dir>] [--calibrate] [--rows=25] [--q=<extra query>]
// Prints the score (spikes on hands / feet / head per skater-minute), the worst causes and the worst switches;
// --out writes jank-<seed>.json. --calibrate also prints the steady-skating acceleration percentiles the
// thresholds were set from.
import { setNumbers } from './set-numbers.mjs'
import { realBody, stopOnStandIn } from './real-body.mjs'
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const flags = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const has = (k) => flags.includes(`--${k}`)
const seed = Number(flag('seed', 5)), windows = Number(flag('windows', 6)), secs = Number(flag('secs', 40))
const from = Number(flag('from', 0.05)), to = Number(flag('to', 0.95)), model = flag('model', 'owner')
const out = flag('out', null), rows = Number(flag('rows', 25)), calibrate = has('calibrate')
const port = process.env.R3D_PORT ?? 5203
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..').replace(/\\/g, '/')
const modUrl = `/@fs/${encodeURI(repo)}/src/render3d/jankMeter.ts`

const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 960, height: 540 } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e)))
stopOnStandIn(page)
await page.addInitScript(() => performance.setResourceTimingBufferSize(5000))
await page.goto(`http://localhost:${port}/?hud=0&arena=0&w=960&h=540&seed=${seed}&engine=agent&model=${model}&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
if (model === 'owner') await realBody(page)
await setNumbers(page)
await page.waitForTimeout(1500)
const t0 = Date.now()
const res = await page.evaluate(async ({ modUrl, windows, secs, from, to, calibrate, rows }) => {
  const M = await import(modUrl)
  const R = window.__r3d
  R.renderer.setAnimationLoop(null)
  const V3 = R.puckMesh.position.constructor
  const M4 = R.puckMesh.matrixWorld.constructor
  const tr = new M.JankTracker({ calibrate, worstN: 4000 })
  const inv = new M4(), tmp = new V3()
  const JOINT_BONE = { head: 'head', hand_L: 'hand_L', hand_R: 'hand_R', foot_L: 'foot_L', foot_R: 'foot_R', forearm_L: 'forearm_L', forearm_R: 'forearm_R', shin_L: 'shin_L', shin_R: 'shin_R', blade: 'stick_blade' }
  const BASES = new Set(['hold_two', 'hold_carry'])
  let clock = 1000, frameNo = 0
  const step = () => { clock += 1000 / 60; frameNo++; R.animLoop(clock) }
  const shaftOff = (p, h, B, heel, dir) => {
    const hb = B['hand_' + h]
    const hp = p.rig.gripPalm?.[h] ? p.rig.gripPalm[h].clone().applyMatrix4(hb.matrixWorld) : hb.getWorldPosition(new V3())
    const dx = hp.x - heel.x, dy = hp.y - heel.y, dz = hp.z - heel.z
    const t = dx * dir.x + dy * dir.y + dz * dir.z
    return Math.hypot(dx - dir.x * t, dy - dir.y * t, dz - dir.z * t)
  }
  const frameOf = (p, goalie, dt) => {
    const rig = p.rig, B = rig.bones
    rig.root.updateWorldMatrix(true, true)
    inv.copy(rig.root.matrixWorld).invert()
    const local = {}
    for (const [j, bn] of Object.entries(JOINT_BONE)) {
      const bone = B[bn]; if (!bone) continue
      bone.getWorldPosition(tmp).applyMatrix4(inv)
      local[j] = [tmp.x, tmp.y, tmp.z]
    }
    const e = rig.root.matrixWorld.elements
    const clips = [...(p.layer?.playing ?? [])]
    const gw = p.gripW ? Object.values(p.gripW) : null
    const ctx = {
      clips, base: clips.filter((c) => BASES.has(c)), grip: rig.gripState ?? '-', mode: p.mode ?? 'play',
      ragdoll: !!R.hitPhys?.isActive?.(rig), fight: !!R.fightSolver?.owns?.(rig), tie: !!p.netTie, lap: !!p.lap,
      gripBlend: !!(gw && gw.length && Math.max(...gw) < 0.95), mirror: (rig.mirrorW ?? 0) > 0.5, goalie,
    }
    const f = { id: String(p.playerId ?? 'x') + (goalie ? 'G' : ''), t: frameNo / 60, clock: R.clockPos, dt, local, root: [e[12], e[13], e[14]], yaw: p.angle ?? 0, ctx }
    if (!goalie) {
      const rest = rig.dims?.skate ?? 0.38
      const feet = {}
      for (const s of ['L', 'R']) {
        const fb = B['foot_' + s]
        const fe = fb.matrixWorld.elements
        feet[s] = { p: [fe[12], fe[13], fe[14]], hx: fe[8], hz: fe[10], onIce: fe[13] < rest + 0.12 }
      }
      f.feet = feet
      if (p.layer?.gripWeights && B.stick) {
        const g0 = p.layer.gripWeights()
        const mir = (rig.mirrorW ?? 0) > 0.5
        // clips are authored left-shot: the top hand is hand_R (hand_L on a mirrored rig)
        const top = mir ? 'L' : 'R', low = mir ? 'R' : 'L'
        const se = B.stick.matrixWorld.elements
        const heel = { x: se[12], y: se[13], z: se[14] }
        const l = Math.hypot(se[4], se[5], se[6]) || 1
        const dir = { x: se[4] / l, y: se[5] / l, z: se[6] / l }
        f.hands = { top: g0.R >= 0.9 ? shaftOff(p, top, B, heel, dir) : null, low: g0.L >= 0.9 ? shaftOff(p, low, B, heel, dir) : null }
      }
    }
    return f
  }
  R.setSpeed(1); R.play()
  const perWindow = []
  for (let w = 0; w < windows; w++) {
    const at = windows === 1 ? from : from + ((to - from) * w) / (windows - 1)
    tr.flush()
    R.seekFraction(at)
    for (let i = 0; i < 60; i++) step()
    const before = tr.scoreSpikes, sf = tr.skaterFrames
    for (let i = 0; i < secs * 60; i++) {
      step()
      for (const p of R.homePoses.concat(R.awayPoses)) if (p.rig?.visible && p.mode !== 'idle') tr.feed(frameOf(p, false, 1 / 60))
      for (const p of [R.homeGoaliePose, R.awayGoaliePose]) if (p?.rig?.visible) tr.feed(frameOf(p, true, 1 / 60))
    }
    perWindow.push({ at: +at.toFixed(3), clock: +R.clockPos.toFixed(1), spikes: tr.scoreSpikes - before, skaterMin: +((tr.skaterFrames - sf) / 3600).toFixed(2) })
  }
  tr.flush()
  const rep = tr.report()
  return { rep, text: M.formatReport(rep, rows), perWindow }
}, { modUrl, windows, secs, from, to, calibrate, rows })
console.log(`seed ${seed}, ${windows} x ${secs}s, model ${model}  (${((Date.now() - t0) / 1000).toFixed(0)} s wall)`)
console.log(res.text)
console.log('\nper window:', JSON.stringify(res.perWindow))
console.log('worst spikes:', JSON.stringify(res.rep.worst.slice(0, 12)))
if (calibrate) console.log('\nsteady skating (m/s2), frames', res.rep.steadyFrames, JSON.stringify(res.rep.steady))
if (errs.length) console.log('page errors:', errs.slice(0, 5))
if (out) { mkdirSync(out, { recursive: true }); writeFileSync(join(out, `jank-${seed}.json`), JSON.stringify({ seed, windows, secs, model, ...res }, null, 1)) }
await b.close()
if (flag('joint', '')) for (const w of res.rep.worst.filter((x) => x.joint.startsWith(flag('joint', ''))).sort((a, b) => a.t - b.t)) console.log(`  ${w.joint} ${w.id} ${w.t} ${w.peak} ${w.cause}`) // (--joint=hand: every one of that joint)
