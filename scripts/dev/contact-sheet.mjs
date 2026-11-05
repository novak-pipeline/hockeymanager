/**
 * 3D jank contact sheet (docs/3D-JANK-RUBRIC.md): key frames of one watched
 * game at the DEFAULT settings (Clean Broadcast, broadcast camera, 1x), each
 * labelled, composed into grid PNGs by scripts/dev/contact-sheet-compose.py.
 *
 *   node scripts/dev/contact-sheet.mjs [--out=<dir>] [--save=<path>] [--home=t7 --away=t0 --seed=1000]
 *
 * Same safety as viewer-truth.mjs: HOCKEY_USER_DATA scratch dir with a COPY of
 * the save, HOCKEY_OFFSCREEN=1, muted, the real saves SHA1-checked after.
 * Live moments (carriers, shots, passes, the change, the hit, the faceoff) are
 * caught by playing at 1x and pausing ON the frame; the goal / bench / box
 * beats run on their own wall timers, so they are shot without pausing.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { readFlag, unCaret } from './cliFlags.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const ARGV = unCaret(process.argv)
const flag = (k, d) => readFlag(ARGV, process.env, k, d, new Set())
const OUT = String(flag('out', join(root, '.cache', 'contact-sheet')))
const HOME = String(flag('home', 't7'))
const AWAY = String(flag('away', 't0'))
const SEED = Number(flag('seed', 1000))
const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming')
const REAL_SAVES = join(APPDATA, 'hockey-manager', 'saves')
const SAVE = String(flag('save', join(REAL_SAVES, 'slot-1.json')))
const PREFS = {
  hockeyMatchRenderer: '3d',
  hockeyMatchReplays: 'on',
  'hockey.broadcast.commentary': 'true',
  'hockey.broadcast.presentation': 'compact',
  hockeyWatchMode: 'rink',
}

const sha1 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex')
const fingerprint = () => (existsSync(REAL_SAVES) ? Object.fromEntries(readdirSync(REAL_SAVES).map((f) => [f, sha1(join(REAL_SAVES, f))])) : {})

{
  const { createRequire } = await import('node:module')
  const req = createRequire(join(root, 'out', 'main', 'index.js'))
  const missing = ['electron', 'electron-updater'].filter((m) => { try { req.resolve(m); return false } catch { return true } })
  if (!existsSync(join(root, 'out', 'main', 'index.js')) || missing.length) {
    console.error(`✖ preflight: no build or unresolved ${missing.join(', ')}`)
    process.exit(2)
  }
}

rmSync(join(OUT, 'frames'), { recursive: true, force: true })
mkdirSync(join(OUT, 'frames'), { recursive: true })
const before = fingerprint()
const userData = join(OUT, 'userdata')
rmSync(userData, { recursive: true, force: true })
mkdirSync(join(userData, 'saves'), { recursive: true })
copyFileSync(SAVE, join(userData, 'saves', 'slot-1.json'))

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_VIEWER_PROBE: '1', HOCKEY_OFFSCREEN: '1' },
})
const shots = []
let ATHLETES = 'unknown'
let failed = false
try {
  const win = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.setAudioMuted(true) })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.evaluate((prefs) => { for (const [k, v] of Object.entries(prefs)) localStorage.setItem(k, v) }, PREFS)
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr', { timeout: 10000 })
  await win.click('.savemgr-actions button:has-text("Load")')
  await win.waitForFunction(() => !!window.__reel, null, { timeout: 180000 })
  await win.waitForSelector('text=Continue', { timeout: 180000 })
  await win.evaluate((a) => window.__reel.watch(a.h, a.a, a.s, 'agent'), { h: HOME, a: AWAY, s: SEED })
  await win.waitForFunction(() => { const p = window.__viewerProbe; return p && p.state().ready && p.state().phase === 'hero' }, null, { timeout: 120000 })
  await win.evaluate(() => window.__viewerProbe.dropPuck('full'))
  await win.waitForFunction(() => ['pregame', 'playing'].includes(window.__viewerProbe.state().phase), null, { timeout: 15000 })
  await win.evaluate(() => { if (window.__viewerProbe.state().phase === 'pregame') window.__viewerProbe.skipPregame() })
  await win.waitForFunction(() => window.__viewerProbe.state().phase === 'playing', null, { timeout: 15000 })
  const events = await win.evaluate(() => window.__viewerProbe.events())
  // which athletes the 3D view draws (the owner's imported rig, the Blender fallback, or procedural)
  ATHLETES = await win.evaluate(() => window.__viewerProbe.athletes?.() ?? 'unknown')
  console.log(`▶ athletes: ${ATHLETES}`)

  // ── pick the moments ──
  const P1 = (e) => e.absT > 30 && e.absT < 3550
  const goals = events.filter((e) => e.type === 'goal' && P1(e)).slice(0, 2)
  const goalTs = goals.map((g) => g.absT)
  const nearGoal = (t) => goalTs.some((g) => Math.abs(g - t) < 25)
  const shotEvs = events.filter((e) => e.type === 'shot' && P1(e) && !nearGoal(e.absT))
  const pickShots = []
  for (const s of shotEvs) if (!pickShots.length || s.absT - pickShots[pickShots.length - 1].absT > 60) pickShots.push(s)
  const passes = events.filter((e) => e.type === 'pass' && P1(e) && !nearGoal(e.absT))
  const pickPasses = [passes[Math.floor(passes.length * 0.3)], passes[Math.floor(passes.length * 0.6)]].filter(Boolean)
  const hit = events.find((e) => e.type === 'hit' && P1(e) && !nearGoal(e.absT))
  const faceoff = events.filter((e) => e.type === 'faceoff' && P1(e))[3]
  const penalty = events.find((e) => e.type === 'penalty' && P1(e))
  // a line change on the fly: the frame where a sim id set changes mid-play is hard to see from here; the pinned scenario time
  const change = Number(flag('change', 41))
  const groups = []
  const live = (name, t, offs, kind) => groups.push({ name, t, offs, kind, live: true })
  live('establishing', 31, [0], 'wide')
  live('change', change, [-1, 0, 1], 'line change')
  for (const [i, p] of pickPasses.entries()) live(`pass${i + 1}`, p.absT, [0, 0.6], 'pass release / reception')
  live('carry', pickPasses[0] ? pickPasses[0].absT - 1.5 : 200, [0, 0.5], 'carrier mid-stride')
  for (const [i, s] of pickShots.slice(0, 6).entries()) live(`shot${i + 1}`, s.absT, [-0.2, -0.1, 0, 0.1, 0.2, 0.3], `shot ${s.actor ?? ''}`)
  if (hit) live('hit', hit.absT, [-0.3, 0, 0.4], 'hit')
  if (faceoff) live('faceoff', faceoff.absT, [-0.5, 0], 'faceoff')
  for (const [i, g] of goals.entries()) {
    const rel = [...events].reverse().find((e) => (e.type === 'shot' || e.type === 'missedShot') && e.absT <= g.absT && g.absT - e.absT < 3)
    groups.push({ name: `goal${i + 1}`, t: g.absT, rel: rel?.absT ?? g.absT - 0.4, live: false, kind: 'goal' })
  }
  if (penalty) groups.push({ name: 'penalty', t: penalty.absT, live: false, kind: 'penalty box' })
  groups.sort((a, b) => a.t - b.t)
  console.log(`▶ ${groups.length} groups: ${groups.map((g) => `${g.name}@${g.t.toFixed(1)}`).join(' ')}`)

  const clock = () => win.evaluate(() => window.__viewerProbe.state().clock)
  const snap = async (name, label) => {
    const file = join(OUT, 'frames', `${String(shots.length).padStart(3, '0')}-${name}.png`)
    // the rink only (the largest canvas: the GL view; the label canvas sits on it)
    const clip = await win.evaluate(() => {
      let best = null
      for (const c of document.querySelectorAll('canvas')) {
        const r = c.getBoundingClientRect()
        if (!best || r.width * r.height > best.width * best.height) best = { x: r.x, y: r.y, width: r.width, height: r.height }
      }
      return best
    })
    await win.screenshot({ path: file, ...(clip && clip.width > 100 ? { clip } : {}) })
    // the skaters on screen this frame (VT28 posture, screen position) for close crops
    const rigs = await win.evaluate(() => {
      const fs = window.__viewerProbe.peek?.() ?? []
      const f = fs[fs.length - 1]
      return f ? { w: f.w, h: f.h, rigs: f.rigs.filter((r) => r.visible && r.onScreen && !r.goalie && r.mode === 'play').map((r) => ({ id: r.id, team: r.team, sx: r.sx, sy: r.sy, carrying: !!r.grip?.carrying, state: r.grip?.state ?? null, swing: !!r.grip?.swing, posture: r.posture ?? null })) } : null
    })
    shots.push({ file, label, athletes: ATHLETES, ...(rigs ? { view: { w: rigs.w, h: rigs.h }, rigs: rigs.rigs } : {}) })
  }
  const jump = async (t) => {
    for (let k = 0; k < 4; k++) {
      await win.evaluate((x) => window.__viewerProbe.jumpTo(x), t)
      await win.waitForTimeout(300)
      const st = await win.evaluate(() => window.__viewerProbe.state())
      if (st.phase === 'intermission') { await win.evaluate(() => window.__viewerProbe.continueIntermission()); continue }
      if (Math.abs(st.clock - t) < 4) return
    }
  }
  for (const g of groups) {
    if (g.live) {
      await jump(g.t + Math.min(...g.offs) - 4)
      for (const off of g.offs) {
        const target = g.t + off
        for (let n = 0; n < 2000; n++) {
          const c = await clock()
          if (c >= target - 0.012) break
          await win.waitForTimeout(c < target - 0.5 ? 60 : 4)
        }
        await win.evaluate(() => window.__viewerProbe.pause())
        await win.waitForTimeout(120)
        const c = await clock()
        await snap(g.name, `${g.name} ${off >= 0 ? '+' : ''}${off.toFixed(1)}s @${c.toFixed(2)} (${g.kind})`)
        if (process.env.CS_BCAM && g.name.startsWith('shot') && off === 0) {
          const d = await win.evaluate(() => { const b = window.__bcam; if (!b) return null; const t = b.cam.target(b.inp); return { inp: b.inp, s: { lx: b.cam.s.lx.pos, lz: b.cam.s.lz.pos, w: b.cam.s.width.pos, boom: b.cam.s.boom.pos }, t } })
          console.log(`   bcam ${g.name}: ${JSON.stringify(d)}`)
        }
        await win.evaluate(() => window.__viewerProbe.resume())
      }
    } else {
      await jump(Math.min(g.rel ?? g.t, g.t) - 5)
      if (g.rel !== undefined) {
        for (let n = 0; n < 2000; n++) { const c = await clock(); if (c >= g.rel - 0.012) break; await win.waitForTimeout(c < g.rel - 0.5 ? 60 : 4) }
        await snap(g.name, `${g.name} release @${(await clock()).toFixed(2)}`)
      }
      for (let n = 0; n < 2000; n++) { const c = await clock(); if (c >= g.t - 0.01) break; await win.waitForTimeout(4) }
      await snap(g.name, `${g.name} ${g.kind === 'goal' ? 'crossing' : 'call'} @${(await clock()).toFixed(2)}`)
      const t0 = Date.now()
      for (const ms of g.kind === 'goal' ? [1200, 2300, 3300, 4300, 5400] : [2500, 4500, 5500, 7000]) {
        await win.waitForTimeout(Math.max(0, t0 + ms - Date.now()))
        const st = await win.evaluate(() => window.__viewerProbe.state())
        await snap(g.name, `${g.name} +${(ms / 1000).toFixed(1)}s wall @${st.clock.toFixed(1)}${st.replay ? ' REPLAY' : ''}`)
        // both benches right after the goal (one celebrating, one slumped): a held dev camera
        if (g.kind === 'goal' && ms === 2300) {
          for (const side of ['home', 'away']) {
            if (await win.evaluate((s) => window.__viewerProbe.benchCam?.(s) ?? false, side)) {
              await win.waitForTimeout(150)
              await snap(g.name, `${g.name} ${side} bench (dev camera) @${(await clock()).toFixed(1)}`)
            }
          }
          await win.evaluate(() => window.__viewerProbe.benchCam?.(null))
        }
      }
      // let any replay end before the next group
      for (let n = 0; n < 80; n++) {
        const st = await win.evaluate(() => window.__viewerProbe.state())
        if (!st.replay && !st.replayPending) break
        await win.waitForTimeout(250)
      }
    }
  }
  // the drawn camera around each picked shot (look point, lens, cuts), for the eye and for debugging
  const camDump = await win.evaluate((ts) => {
    const fs = window.__viewerProbe.peek?.() ?? []
    return ts.map((t) => ({ t, rows: fs.filter((f) => f.clock >= t - 1.6 && f.clock <= t + 0.3).filter((_, i) => i % 3 === 0).map((f) => ({ c: +f.clock.toFixed(2), x: +f.cam.x.toFixed(1), lx: +(f.cam.lx ?? 0).toFixed(1), lz: +(f.cam.lz ?? 0).toFixed(1), fov: +f.cam.fov.toFixed(1), keep: f.cam.keep, w: +(f.cam.width ?? 0).toFixed(1), tlx: +(f.cam.tlx ?? 0).toFixed(1), tw: +(f.cam.tw ?? 0).toFixed(1), px: +f.puck.x.toFixed(1), cut: !!f.cam.cut, dead: f.dead, shot: f.shot ?? null })) }))
  }, groups.filter((g) => g.name.startsWith('shot')).map((g) => g.t))
  writeFileSync(join(OUT, 'cam-shots.json'), JSON.stringify(camDump, null, 1))
  // the camera / bench detectors over everything played so far (the frames are drained below)
  const vt = await win.evaluate(() => window.__viewerProbe.report().filter((r) => ['VT24', 'VT25', 'VT26', 'VT27'].includes(r.id)))
  writeFileSync(join(OUT, 'vt.json'), JSON.stringify(vt, null, 1))
  for (const r of vt) console.log(`  ${r.status.toUpperCase().padEnd(5)} ${r.id} ${r.name}: ${r.value}${r.evidence.length ? ` | ${r.evidence.slice(0, 3).join(' | ')}` : ''}`)
  // ── a line change on screen: the first drawn frame of a man hopping the far boards, from what was played so far ──
  const lastShot = () => win.evaluate(() => { const fs = window.__viewerProbe.drain(); const f = fs[fs.length - 1]; return f ? `${f.shot ?? 'game'} bench ${f.offIce?.bench ?? '-'} box ${f.offIce?.box ?? '-'}` : '' })
  const hop = await win.evaluate(() => {
    const f = window.__viewerProbe.drain().find((x) => x.playing && !x.dead && !x.viewer?.replay && x.rigs.some((r) => r.visible && (r.mode === 'arriving' || r.mode === 'departing') && r.onScreen && r.z > 36))
    const r = f?.rigs.find((q) => q.visible && (q.mode === 'arriving' || q.mode === 'departing') && q.z > 36)
    return f && r ? { t: f.clock, team: r.team } : null
  })
  if (hop !== null) {
    await jump(hop.t - 4)
    for (const off of [-0.8, -0.4, 0, 0.5, 1.0]) {
      for (let n = 0; n < 2000; n++) { const c = await clock(); if (c >= hop.t + off - 0.012) break; await win.waitForTimeout(4) }
      await win.evaluate(() => window.__viewerProbe.pause())
      await win.waitForTimeout(120)
      await snap('change-door', `line change at the door ${off >= 0 ? '+' : ''}${off.toFixed(1)}s @${(await clock()).toFixed(2)}`)
      // the same moment on the bench: the man walks between the door and his seat (no pop)
      if (await win.evaluate((t) => window.__viewerProbe.benchCam?.(t) ?? false, hop.team)) {
        await win.waitForTimeout(150)
        await snap('change-bench', `line change on the ${hop.team} bench (dev camera) ${off >= 0 ? '+' : ''}${off.toFixed(1)}s`)
        await win.evaluate(() => window.__viewerProbe.benchCam?.(null))
      }
      await win.evaluate(() => window.__viewerProbe.resume())
    }
  }
  // ── story bench beats (the bench camera on the man the beat is about; taken at a stoppage only) ──
  const beats = await win.evaluate(() => (window.__story?.plan().beats ?? []).filter((b) => b.channel === 'bench' && b.playerId).map((b) => ({ at: b.at, kind: b.kind, playerId: b.playerId, side: b.side })))
  const pick = [...beats.filter((b) => b.kind === 'benched').slice(0, 1), ...beats.filter((b) => b.kind === 'captainRally').slice(0, 1), ...beats.filter((b) => b.kind !== 'benched' && b.kind !== 'captainRally').slice(0, 1)]
  for (const b of pick) {
    await jump(b.at - 4)
    for (let n = 0; n < 2000; n++) { const c = await clock(); if (c >= b.at + 0.2) break; await win.waitForTimeout(10) }
    for (const ms of [300, 1500]) {
      await win.waitForTimeout(ms === 300 ? 300 : 1200)
      await snap('story', `story ${b.kind} ${b.playerId} +${(ms / 1000).toFixed(1)}s [${await lastShot()}]`)
    }
    // the man himself, acting it on the bench (a held dev camera on him, wherever the director is)
    for (const ms of [0, 700]) {
      if (ms) await win.waitForTimeout(ms)
      if (await win.evaluate((x) => window.__viewerProbe.benchCam?.(x.side, x.playerId) ?? false, b)) {
        await win.waitForTimeout(120)
        await snap('story', `story ${b.kind} ${b.playerId} on the bench (dev camera) @${(await clock()).toFixed(1)}`)
      }
    }
    await win.evaluate(() => window.__viewerProbe.benchCam?.(null))
  }
  const frames = await win.evaluate(() => window.__viewerProbe.drain().length)
  console.log(`▶ ${shots.length} stills (${frames} probe frames)`)
  await win.evaluate(() => window.__reel.close())
} catch (e) {
  failed = true
  console.error('✖', e && e.stack ? e.stack : e)
} finally {
  await app.close().catch(() => {})
}
writeFileSync(join(OUT, 'frames.json'), JSON.stringify(shots, null, 1))
const after = fingerprint()
const changed = Object.keys({ ...before, ...after }).filter((k) => before[k] !== after[k])
// a changed real save is OURS only if its bytes match a file this run's isolated app wrote (else the owner is playing)
const ours = new Set(existsSync(join(userData, 'saves')) ? readdirSync(join(userData, 'saves')).map((f) => sha1(join(userData, 'saves', f))) : [])
const byUs = changed.filter((k) => after[k] && ours.has(after[k]))
if (byUs.length) { console.error(`✖ OWNER SAVES OVERWRITTEN BY THIS RUN: ${byUs.join(', ')}`); failed = true }
else if (changed.length) console.log(`⚠ owner saves changed during the run but not by it (the owner is playing?): ${changed.join(', ')}`)
else console.log(`✔ owner saves unchanged (${Object.keys(after).length} files SHA1-verified)`)
try {
  execFileSync('python', ['-I', join(root, 'scripts', 'dev', 'contact-sheet-compose.py'), join(OUT, 'frames.json'), OUT], { stdio: 'inherit' })
} catch (e) { console.error('✖ compose failed', String(e)) }
process.exit(failed ? 1 : 0)
