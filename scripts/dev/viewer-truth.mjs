/**
 * Viewer-truth runner + reel recorder (docs/gameplan-2026-09-28 W1).
 *
 * Drives the BUILT Electron app (out/, `npx electron-vite build`) on a COPY of
 * the owner's save, at the owner's watch settings, and judges what the match
 * screen DRAWS (window.__viewerProbe) with the VT1–VT10 detectors. Optionally
 * records each golden scenario as a clip and builds an owner-scored reel page.
 *
 *   node scripts/dev/viewer-truth.mjs [--engines=agent,classic] [--record] [--out=<dir>]
 *        [--save=<path to a save file>] [--seeds=12] [--pins=<scenarios.json>]
 *
 * SAFETY (an agent once overwrote the owner's autosave with --user-data-dir):
 *  - the app runs with HOCKEY_USER_DATA=<out>/userdata (unpackaged builds only
 *    honour it), loading a COPY of the save; --user-data-dir is never used;
 *  - the real saves folder is SHA1-fingerprinted before launch and verified
 *    unchanged afterwards (the run fails loudly if anything moved);
 *  - the window is parked off every display and never takes focus
 *    (HOCKEY_OFFSCREEN=1), and its audio is muted — the owner may be gaming.
 *
 * Output (<out>, default scratch/viewer-truth): report.json + report.txt
 * (red/green per detector, per clip), scenarios-<engine>.json (the pins),
 * and with --record: clips/*.webm + reel.html.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildReelHtml } from './viewer-truth-reel.mjs'
import { readFlag, strayArgs, unCaret } from './cliFlags.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
// `--k=v`, `--k v` and npm's `npm_config_k` (a flag npm ate without `--`):
// see cliFlags.mjs; npm's cmd caret escaping undone first (unCaret: the real S3 bug).
const BOOL_FLAGS = new Set(['record', 'audio'])
const ARGV = unCaret(process.argv)
const flag = (k, d) => readFlag(ARGV, process.env, k, d, BOOL_FLAGS)
{
  const stray = strayArgs(ARGV, BOOL_FLAGS)
  if (stray.length) {
    console.error(`✖ unrecognised argument(s) ${stray.map((s) => JSON.stringify(s)).join(', ')}: did npm eat a flag? Use \`npm run reel -- --out=<dir>\``)
    process.exit(2)
  }
}
const ENGINES = String(flag('engines', 'agent')).split(',').filter(Boolean)
const RECORD = flag('record', false) === true
// --audio: the clip also carries the match audio, tapped off the page's own Web Audio mix (the
// speakers stay muted: the tap is a MediaStream inside the page, not a system loopback)
const AUDIO = flag('audio', false) === true
const OUT = String(flag('out', join(root, '.cache', 'viewer-truth')))
const SEEDS = Number(flag('seeds', 12))
const PINS = flag('pins', null)
const ONLY = flag('only', null) // comma list of scenario kinds
// A/B for the 3D hit physics (src/render3d/hitPhysics.ts): --hit-physics=off measures the clip-only baseline
const HIT_PHYSICS = String(flag('hit-physics', 'on'))
// A/B for the director + bench fix (3D-JANK-RUBRIC lines 6-7): --director=off draws the old empty benches and shot framing
const DIRECTOR = String(flag('director', 'on'))
// The reel's name (its scores export as reel-<name>-scores.json): --reel=<name>,
// else read off the output folder (.cache/reel-s3 → "s3"). It was a fixed
// 'v0', so the S2 reel exported as "v0" unless the flag was passed (W3 S3).
const REEL = String(flag('reel', /^reel-(.+)$/.exec(basename(OUT))?.[1] ?? 'v0'))
const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming')
const REAL_SAVES = join(APPDATA, 'hockey-manager', 'saves')
const SAVE = String(flag('save', join(REAL_SAVES, 'slot-1.json')))

/** The owner's own watch prefs (read from his profile's Local Storage, 2026-10-03):
 *  3D, replays on, commentary on, compact presentation, Full mode, broadcast camera. */
const OWNER_PREFS = {
  hockeyMatchRenderer: '3d',
  // (the detectors judge the broadcast camera: the Director cuts in live play on purpose, director-meter.mjs measures it)
  hockeyMatchCamera: 'broadcast',
  hockeyMatchReplays: 'on',
  'hockey.broadcast.commentary': 'true',
  'hockey.broadcast.presentation': 'compact',
  hockeyWatchMode: 'rink',
  'hockey.dev.hitPhysics': HIT_PHYSICS,
  'hockey.dev.director': DIRECTOR,
}

/* ── per-kind reel checklist (ROOT-CAUSES §2.2) ───────────────────────────── */
export const CHECKLIST = {
  breakaway: ['Readable start to finish?', 'Puck always visible?', 'Did the shooter set up, or did the shot just happen?', 'Goalie reaction plausible?'],
  twoOnOne: ['Lanes filled?', 'Pass goes across or forward, not back?', 'Defender plays the pass?'],
  ozCycleShot: ['Puck moves with purpose along the wall?', 'Support players move, not stand?', 'The shot has a visible set-up?'],
  ppSetPlay: ['Formation recognisable (umbrella / 1-3-1 / overload)?', 'Puck moves with purpose (around the zone, across to the one-timer)?', 'A man in front of the goalie (the screen)?', 'PK box or diamond visible?'],
  goalReplay: ['Celebration, bench, crowd?', 'Replay shows the puck going in?', "Then behind the net (and from the shooter's side when he shot off a wing): each angle shows the puck go in?", 'Back to the faceoff cleanly?', 'Score never wrong?'],
  lineChangeOnFly: ['Right number of men?', 'Change through the bench door?', 'No ghosts / morphing through the boards?'],
  faceoffWinPlay: ['Everyone set before the drop?', 'Draw goes back?', 'A play follows?'],
  bigHit: ['Wind-up / approach visible?', 'Contact reads?', 'Reaction and puck consequence?'],
  // hit physics (render3d/hitPhysics.ts): hand-pinned hits (--pins), one per kind of check
  boardCheck: ['Is he pinned against the boards, chest to the glass?', 'Does the glass flex (and not shatter)?', 'Does he slide off the wall and play on?'],
  glancingCheck: ['Does the body give a little with the bump and stay up?', 'Does the hitter carry on through?', 'Nothing floppy or rubbery?'],
  openIceHit: ['Does the body give with the hit the way the hitter pushed him?', 'Does he go down (or stay up) and get back up without a pop?', 'Do the two bodies actually meet?'],
  saveRebound: ['Save reads?', 'Rebound visible?', 'Second chance plausible?'],
  emptyNetLate: ['Goalie to the bench?', 'Extra attacker from the gate?', 'A long-range attempt?'],
  dZoneCoverage: ['Every defender has a job (a man, the net front, a lane)?', 'Nobody standing still in the slot doing nothing?', 'One man on the puck, not two?', 'Nobody skating off to the far boards?'],
  offsideCall: ['Was a man over the blue line ahead of the puck when it crossed?', 'Did the whistle go at the right moment (or the men tag up on a delayed call)?', 'Faceoff outside the zone?'],
  faceoffNeutral: ['Puck dropped ON the painted dot?', 'The right dot for that stoppage?', 'Everyone set before the drop?'],
  faceoffDefensive: ['Puck dropped ON the painted dot?', 'The right dot for that stoppage?', 'Everyone set before the drop?'],
  // W3 S4: 5-on-5 systems from the coach
  breakoutPlay: ['Can you name the breakout (up the wall, reverse, wheel, stretch, rim)?', 'Is the outlet man where the pass goes?', 'Does it get out cleanly?'],
  forecheckTurnover: ['Is it clear who goes in first and who comes second?', 'Is the D-to-D / the wall outlet taken away?', 'Does the turnover come from the pressure?'],
  nzRegroup: ['Do the forwards swing back to come again with speed?', 'D-to-D through the middle?', 'An entry with speed after it?'],
  systemHome: ['Can you tell how deep this team forechecks (two in / one in / sitting back)?', 'Does it look different from the other team\'s clip?'],
  systemAway: ['Can you tell how deep this team forechecks (two in / one in / sitting back)?', 'Does it look different from the other team\'s clip?'],
  // W3 S5: the carrier's score tilt
  trailingPush: ['Does the trailing team push (shoots more, takes chances)?', 'Does the carrier go at the net rather than cycle it back?', 'Does the leading team sit back and chip it out?'],
  // W3 S6: puck path and bounces
  rimAround: ['Does the rim keep its pace round the corner and behind the net?', 'Does the winger on the far side read it and get to where it comes out?', 'Nobody skates through it?'],
  offGlass: ['Does the puck die off the glass (deader than the boards) and drop near the wall?', 'Does somebody go to where it lands?'],
  looseRace: ['Do the men race to where the puck will be, not where it is?', 'Does the closer man get it?', 'Nobody ignores a puck at his feet?'],
  dumpInRace: ['Does the dump come off the end boards believably (a hard dump dies, a rim keeps going)?', 'Does the forechecker skate to where it will come out?', 'Does the D get back to it in time?'],
  boardCheckNear: ['Can you see the hit on the near boards (both men, the pin, the glass)?', 'Does the camera rise rather than crop the boards?', 'Does the camera ease, never jerk?'],
  endToEndRush: ['Does the camera lead the rush up the ice (never chasing the puck off the edge)?', 'Is the puck always in frame?', 'No cut or speed change mid-play?'],
  // W3 S8: special teams
  pkClear: ['Can you see the kill\'s shape (box or diamond) before the clear?', 'Does a killer win it and fire it the length of the ice?', 'Does the power play have to regroup from its own end?'],
  // fights: the sequence at the stoppage (fight.ts / fightChoreo.ts)
  fightDown: ['Gloves and sticks on the ice?', 'Do they square up, grab, and trade punches you can read?', 'Does the man who goes down go down on a punch or in the clinch?', 'Linesmen step in and part them?', 'Everyone else backs off?', 'FIGHT card names both men and the result?'],
  fightDecision: ['Gloves and sticks on the ice?', 'Punches, then a clinch, then both spent?', 'Linesmen step in and part them?', 'Camera cuts in close and back out?', 'FIGHT card names both men and the result?'],
  // the replay package: the period's highlights before the intermission screen
  periodReel: ['Every goal of the period, first?', 'Then the best saves / hits / chances, each clip short?', 'Caption names the moment and the clock?', 'SKIP HIGHLIGHTS works, then the intermission?'],
  // rivalry heat: a rematch carrying the last meeting's bad blood
  // the W3 exit (S9): one whole period, picked by rule (goldenScenarios EXIT_PERIOD)
  exitPeriod: ['Would you show this period to a friend?', 'Do the teams play recognisable hockey (breakouts, rushes, forecheck, D-zone coverage) for the whole 20 minutes?', 'Anything that broke the spell (a glitch, a man standing, a weird change, a camera miss)? Note the clock.', 'Do the goals, whistles and line changes read like an NHL broadcast?'],
  rivalryHeat: ['BAD BLOOD card names the two men and what happened last time?', 'True to that first meeting (the hit / the fight / the call)?', 'Crowd louder than an ordinary night?', 'Would a hockey fan believe the line?'],
}

const sha1 = (file) => createHash('sha1').update(readFileSync(file)).digest('hex')
function fingerprintSaves() {
  if (!existsSync(REAL_SAVES)) return {}
  const out = {}
  for (const f of readdirSync(REAL_SAVES)) out[f] = sha1(join(REAL_SAVES, f))
  return out
}

// ── preflight: launch ONLY this checkout's own build, with its node_modules ──
// (a scratch copy of out/ without node_modules crashed on 'electron-updater'
// and popped an error dialog on the owner's screen — never launch blind, never retry)
{
  const { createRequire } = await import('node:module')
  const req = createRequire(join(root, 'out', 'main', 'index.js'))
  const missing = ['electron', 'electron-updater'].filter((m) => { try { req.resolve(m); return false } catch { return true } })
  if (!existsSync(join(root, 'out', 'main', 'index.js')) || missing.length) {
    console.error(`✖ preflight: ${!existsSync(join(root, 'out', 'main', 'index.js')) ? 'no build (run npx electron-vite build)' : `cannot resolve ${missing.join(', ')} beside out/ (node_modules junction?)`}`)
    process.exit(2)
  }
}

mkdirSync(OUT, { recursive: true })

// ── the judge (W3 S9b): the detectors run HERE, in node, over every frame the clip drew ──
// The page's probe keeps a bounded window (PROBE_FRAME_CAP, ~8 min at 60 fps), so a
// whole period judged in the page saw only its last ~4.5 live minutes. Instead the
// runner drains the probe every couple of seconds into <out>/probe/<label>.jsonl
// (the page holds a few seconds of frames at most) and judges the whole file in a
// child node with a big heap (viewer-truth-judge.mjs: a period drawn at 120 fps is ~175k frames, 2-3 GB
// of JSON), with the same viewerTruth.ts bundled for node.
function judgeSpool(spoolFile, meta) {
  const metaFile = spoolFile.replace(/\.jsonl$/, '.meta.json')
  const outFile = spoolFile.replace(/\.jsonl$/, '.vt.json')
  writeFileSync(metaFile, JSON.stringify(meta))
  execFileSync(process.execPath, ['--max-old-space-size=16384', join(root, 'scripts', 'dev', 'viewer-truth-judge.mjs'), spoolFile, metaFile, outFile], { stdio: 'inherit' })
  return JSON.parse(readFileSync(outFile, 'utf8')).vt
}

const before = fingerprintSaves()
console.log(`▶ real saves fingerprinted (${Object.keys(before).length} files)`)
const userData = join(OUT, 'userdata')
rmSync(userData, { recursive: true, force: true })
mkdirSync(join(userData, 'saves'), { recursive: true })
copyFileSync(SAVE, join(userData, 'saves', 'slot-1.json'))
console.log(`▶ save copy: ${SAVE} → ${join(userData, 'saves', 'slot-1.json')}`)

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_VIEWER_PROBE: '1', HOCKEY_OFFSCREEN: '1' },
})
const report = { reel: REEL, startedAt: new Date().toISOString(), save: SAVE, prefs: OWNER_PREFS, engines: {}, safety: {} }
let failed = false
try {
  const win = await app.firstWindow()
  // muted: the owner may be using the machine; captured clips are picture-only
  await app.evaluate(({ BrowserWindow, session }) => {
    for (const w of BrowserWindow.getAllWindows()) w.webContents.setAudioMuted(true)
    session.defaultSession.setDisplayMediaRequestHandler((request, callback) => callback({ video: request.frame }))
  })
  const errors = []
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  win.on('pageerror', (e) => {
    // (a stack overflow's top frames are the recursion: keep the distinct frames, bottom ones included)
    const st = e && e.stack ? String(e.stack).split('\n') : [String(e)]
    const distinct = [...new Set(st.map((l) => l.trim().replace(/:\d+:\d+\)?$/, '')))]
    errors.push(`pageerror: ${distinct.slice(0, 40).join(' <- ').slice(0, 3000)}`)
  })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  if (process.env.VT_DEBUG) await win.evaluate(() => { Error.stackTraceLimit = 400 })
  if (AUDIO) {
    // every AudioContext that reaches its speakers also feeds a MediaStream tap (the match mix ends in its limiter)
    await win.evaluate(() => {
      const connect = AudioNode.prototype.connect
      window.__audioTaps = []
      AudioNode.prototype.connect = function (dest, ...rest) {
        const out = connect.call(this, dest, ...rest)
        if (dest instanceof AudioDestinationNode) {
          const ctx = this.context
          if (!ctx.__tap) { ctx.__tap = ctx.createMediaStreamDestination(); window.__audioTaps.push({ ctx, tap: ctx.__tap, from: this.constructor.name }) }
          connect.call(this, ctx.__tap)
        }
        return out
      }
    })
  }
  await win.evaluate((prefs) => { for (const [k, v] of Object.entries(prefs)) localStorage.setItem(k, v) }, OWNER_PREFS)
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr', { timeout: 10000 })
  await win.click('.savemgr-actions button:has-text("Load")')
  await win.waitForFunction(() => !!window.__reel, null, { timeout: 180000 })
  await win.waitForSelector('text=Continue', { timeout: 180000 })
  console.log('▶ save loaded, shell up')

  let mediaStream = false
  for (const engine of ENGINES) {
    let pins
    const pinFile = PINS ? String(PINS).replace('{engine}', engine) : join(OUT, `scenarios-${engine}.json`)
    if (PINS && existsSync(pinFile)) {
      pins = JSON.parse(readFileSync(pinFile, 'utf8'))
      console.log(`▶ [${engine}] ${pins.scenarios.length} pinned scenarios from ${pinFile}`)
    } else {
      const t0 = Date.now()
      pins = await win.evaluate(({ e, n }) => window.__reel.find(e, Array.from({ length: n }, (_, i) => 1000 + i)), { e: engine, n: SEEDS })
      if (pins.error) throw new Error(`find(${engine}): ${pins.error}`)
      writeFileSync(join(OUT, `scenarios-${engine}.json`), JSON.stringify(pins, null, 2))
      console.log(`▶ [${engine}] searched ${pins.games} games in ${((Date.now() - t0) / 1000).toFixed(0)} s → ${pins.scenarios.length} scenarios${pins.missing.length ? `, missing ${pins.missing.join(', ')}` : ''}`)
    }
    const clips = []
    for (const sc of pins.scenarios) {
      if (ONLY && !String(ONLY).split(',').includes(sc.kind)) continue
      const label = `${engine}-${sc.kind}`
      const opened = await win.evaluate((s) => window.__reel.watch(s.homeId, s.awayId, s.seed, s.engine, s.priorSeed), sc)
      const evCount = Number(String(opened).split('·')[1]?.trim().split(' ')[0])
      const fpOk = String(sc.fingerprint).startsWith(`${evCount}·`)
      // wait for THIS game's viewer with its renderer built (the previous clip's
      // viewer may still be unmounting), then drop the puck, skip the open, cut in
      await win.waitForFunction((h) => {
        const p = window.__viewerProbe
        if (!p) return false
        const st = p.state()
        return st.ready && st.phase === 'hero' && st.away === h
      }, sc.awayAbbr, { timeout: 120000 })
      await win.evaluate(() => { window.__viewerProbe.dropPuck('full') })
      await win.waitForFunction(() => ['pregame', 'playing'].includes(window.__viewerProbe.state().phase), null, { timeout: 15000 })
      await win.evaluate(() => { if (window.__viewerProbe.state().phase === 'pregame') window.__viewerProbe.skipPregame() })
      await win.waitForFunction(() => window.__viewerProbe.state().phase === 'playing', null, { timeout: 15000 })
      // which athletes the 3D view draws: owner/clip (the owner's rig), blender/... (the fallback) or procedural
      console.log(`  ▶ athletes: ${await win.evaluate(() => window.__viewerProbe.athletes?.() ?? 'unknown')}  opened: ${opened}`)
      for (let k = 0; k < 3; k++) {
        await win.evaluate((t) => { window.__viewerProbe.jumpTo(t) }, sc.clipFrom)
        await win.waitForTimeout(250)
        const st0 = await win.evaluate(() => window.__viewerProbe.state())
        if (st0.phase === 'intermission') await win.evaluate(() => window.__viewerProbe.continueIntermission())
        else if (st0.playing && Math.abs(st0.clock - sc.clipFrom) < 5) break
      }
      // a recorded period holds the picture until the recorder runs (its opening draw is on the clip)
      const holdForRecorder = RECORD && sc.kind === 'exitPeriod'
      if (holdForRecorder) await win.evaluate((t) => { window.__viewerProbe.jumpTo(t); window.__viewerProbe.pause() }, sc.clipFrom)
      // the camera springs settle for a beat before the clip counts
      await win.waitForTimeout(400)
      await win.evaluate(() => window.__viewerProbe.reset())
      // every drawn frame of the clip, spooled to disk (judged whole at the end, in node)
      const spoolFile = join(OUT, 'probe', `${label}.jsonl`)
      mkdirSync(join(OUT, 'probe'), { recursive: true })
      writeFileSync(spoolFile, '')
      let spooled = 0
      const spool = async () => {
        const lines = await win.evaluate(() => window.__viewerProbe.drain().map((f) => JSON.stringify(f)))
        if (!lines.length) return
        appendFileSync(spoolFile, lines.join('\n') + '\n')
        spooled += lines.length
      }
      let lastSpool = Date.now()
      let periodOpen = false
      let lastMeta = 0
      if (RECORD && !mediaStream) {
        // getDisplayMedia needs a user gesture: one real click, stream kept for the session
        await win.mouse.click(5, 5)
        mediaStream = await win.evaluate(async () => {
          try {
            window.__capture = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false })
            return true
          } catch (e) { return String(e) }
        })
        if (mediaStream !== true) { console.log(`  ⚠ capture unavailable: ${mediaStream}`); mediaStream = 'off' }
      }
      const recording = RECORD && mediaStream === true
      // the W3 exit period (S9): a whole period - a long clip, streamed to disk as it records
      const isPeriod = sc.kind === 'exitPeriod'
      const clipPath = join(OUT, 'clips', `${label}.webm`)
      if (recording && isPeriod) {
        mkdirSync(join(OUT, 'clips'), { recursive: true })
        writeFileSync(clipPath, Buffer.alloc(0))
      }
      // the chunks recorded so far, appended to the clip file (a long clip never sits whole in the page)
      const drainChunks = async () => {
        const b64 = await win.evaluate(async () => {
          const cs = window.__chunks.splice(0)
          if (!cs.length) return ''
          const buf = new Uint8Array(await new Blob(cs, { type: 'video/webm' }).arrayBuffer())
          let s = ''
          for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
          return btoa(s)
        })
        if (b64) appendFileSync(clipPath, Buffer.from(b64, 'base64'))
      }
      if (recording) {
        await win.evaluate((bps) => {
          window.__chunks = []
          // --audio: the match mix (the context whose limiter feeds the speakers), live
          const taps = (window.__audioTaps ?? []).filter((t) => t.ctx.state !== 'closed')
          const tap = taps.filter((t) => t.from === 'DynamicsCompressorNode').pop() ?? taps.pop()
          const stream = tap ? new MediaStream([...window.__capture.getVideoTracks(), ...tap.tap.stream.getAudioTracks()]) : window.__capture
          window.__recAudio = tap ? `${tap.from} ${tap.ctx.state} ${tap.ctx.sampleRate}` : 'none'
          const rec = new MediaRecorder(stream, { mimeType: tap ? 'video/webm;codecs=vp9,opus' : 'video/webm;codecs=vp9', videoBitsPerSecond: bps, ...(tap ? { audioBitsPerSecond: 192_000 } : {}) })
          rec.ondataavailable = (e) => { if (e.data.size) window.__chunks.push(e.data) }
          rec.start(1000)
          window.__rec = rec
        }, isPeriod ? 2_500_000 : 6_000_000)
        if (AUDIO) console.log(`  ▶ audio: ${await win.evaluate(() => window.__recAudio)}`)
      }
      if (holdForRecorder) { await win.waitForTimeout(500); await win.evaluate(() => window.__viewerProbe.resume()) }
      // the clip's wall time → game clock (to cut a reel out of a long clip by its events)
      const recT0 = Date.now()
      const clockLog = []
      // play until the clip window is through (a goal also waits out the celebration + replay)
      // one still per clip at ~2 s in: evidence for the eye (bench rigs, framing)
      const shotAt = Date.now() + 2000
      let stillTaken = false
      const momentStills = [-0.4, 0, 0.25, 0.5, 0.8, 1.2, 1.8, 2.6, 3.5]
      const t0 = Date.now()
      const isGoal = sc.kind === 'goalReplay' || sc.kind === 'emptyNetLate'
      // the period reel runs past the horn: record until the intermission screen is up
      const isReel = sc.kind === 'periodReel'
      const maxWall = isPeriod ? 75 * 60_000 : 90_000
      let lastDrain = Date.now()
      const stall = { clock: -1, since: Date.now() }
      let stalled = null
      let st
      let replaySeen = false
      for (;;) {
        await win.waitForTimeout(250)
        if (Date.now() - lastSpool > 2000) { lastSpool = Date.now(); await spool() }
        // (and the detectors' other inputs, now and then: a page that dies mid-clip still leaves a judgeable spool)
        if (Date.now() - lastMeta > 60_000) { lastMeta = Date.now(); writeFileSync(spoolFile.replace(/\.jsonl$/, '.meta.json'), JSON.stringify(await win.evaluate(() => window.__viewerProbe.meta()))) }
        st = await win.evaluate(() => window.__viewerProbe.state())
        if (recording) clockLog.push({ w: (Date.now() - recT0) / 1000, clock: st.clock, phase: st.phase, replay: st.replay, playing: st.playing })
        if (st.replay) replaySeen = true
        // VT_MOMENT_STILLS=1: a burst of stills around the pinned moment (game clock), for the eye
        if (process.env.VT_MOMENT_STILLS && momentStills.length && st.clock >= sc.absT + momentStills[0]) {
          const off = momentStills.shift()
          mkdirSync(join(OUT, 'stills'), { recursive: true })
          await win.screenshot({ path: join(OUT, 'stills', `${label}@${off >= 0 ? '+' : ''}${off.toFixed(1)}.png`) }).catch(() => {})
        }
        if (!stillTaken && Date.now() >= shotAt) {
          stillTaken = true
          mkdirSync(join(OUT, 'stills'), { recursive: true })
          await win.screenshot({ path: join(OUT, 'stills', `${label}.png`) }).catch(() => {})
        }
        // a period break inside the clip window: on with the clip (the owner would press Continue)
        if (recording && isPeriod && Date.now() - lastDrain > 30_000) {
          lastDrain = Date.now()
          await drainChunks()
        }
        if (isPeriod && process.env.VT_DEBUG && Date.now() - t0 > 0 && Math.floor((Date.now() - t0) / 5000) !== Math.floor((Date.now() - t0 - 250) / 5000)) console.log('   period state', JSON.stringify({ phase: st.phase, clock: st.clock, playing: st.playing, replay: st.replay }))
        // the exit period: the jump to its opening draw passes the first period's horn, so the
        // P1 highlight reel and intermission come up first - skip them, then record to the P2 horn
        if (isPeriod && st.clock < sc.absT + 30) {
          if (st.phase === 'intermission') { await win.evaluate(() => window.__viewerProbe.continueIntermission()); continue }
          if (st.replay) { await win.click('text=SKIP HIGHLIGHTS', { timeout: 1000 }).catch(() => {}); continue }
        }
        // (S9b) the judged period starts at its opening draw: the P1 highlight reel and the
        // intermission skipped above are not part of it
        if (isPeriod && !periodOpen && st.phase === 'playing' && !st.replay && st.clock >= sc.absT - 2) {
          periodOpen = true
          await win.evaluate(() => window.__viewerProbe.reset())
          writeFileSync(spoolFile, '')
          spooled = 0
        }
        if (isPeriod && (st.phase === 'intermission' || st.phase === 'postgame' || st.clock >= sc.clipTo)) break
        // a playback that stops advancing (the clock frozen while 'playing') ends the clip, loudly
        if (isPeriod) {
          if (stall.clock !== st.clock) { stall.clock = st.clock; stall.since = Date.now() }
          else if (st.playing && Date.now() - stall.since > 15_000) { console.log(`  ⚠ playback stalled at clock ${st.clock}: ${errors.slice(-5).join(' | ')}`); stalled = st.clock; break }
        }
        if (st.phase === 'intermission' && st.clock < sc.clipTo && !isReel) { await win.evaluate(() => window.__viewerProbe.continueIntermission()); continue }
        // the reel handed over to the intermission: hold on it a moment (it is part of the flow), then done
        if (st.phase === 'intermission' && isReel) {
          await win.waitForTimeout(2500)
          mkdirSync(join(OUT, 'stills'), { recursive: true })
          await win.screenshot({ path: join(OUT, 'stills', `${label}-intermission.png`) }).catch(() => {})
          break
        }
        if (st.phase === 'intermission' || st.phase === 'postgame') break
        const pastClip = st.clock >= sc.clipTo && !st.replay && !st.replayPending
        if (pastClip && !isReel && (!isGoal || replaySeen || st.goalsSeen === 0 || Date.now() - t0 > 25_000)) break
        if (Date.now() - t0 > maxWall) break
      }
      const wallS = (Date.now() - t0) / 1000
      if (process.env.VT_DEBUG) console.log('   end state', JSON.stringify(st))
      let clipFile = null
      if (recording && isPeriod) {
        await win.evaluate(async () => {
          const rec = window.__rec
          await new Promise((r) => { rec.onstop = r; rec.stop() })
        })
        await drainChunks()
        clipFile = `clips/${label}.webm`
      } else if (recording) {
        const b64 = await win.evaluate(async () => {
          const rec = window.__rec
          await new Promise((r) => { rec.onstop = r; rec.stop() })
          const blob = new Blob(window.__chunks, { type: 'video/webm' })
          const buf = new Uint8Array(await blob.arrayBuffer())
          let s = ''
          for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
          return btoa(s)
        })
        mkdirSync(join(OUT, 'clips'), { recursive: true })
        clipFile = `clips/${label}.webm`
        writeFileSync(join(OUT, clipFile), Buffer.from(b64, 'base64'))
      }
      if (recording) writeFileSync(join(OUT, 'clips', `${label}.clock.json`), JSON.stringify(clockLog))
      await spool()
      const meta = await win.evaluate(() => window.__viewerProbe.meta())
      const vt = judgeSpool(spoolFile, meta)
      if (process.env.VT_HITS) {
        // every hit of this game as the 3D renderer read it (kind/force/knockdown/pinned): to pin hits by kind
        const hits = await win.evaluate(() => window.__hits3d ?? null)
        writeFileSync(join(OUT, `hits-${label}.json`), JSON.stringify({ scenario: sc, hits }, null, 1))
      }
      if (process.env.VT_DUMP && String(process.env.VT_DUMP).split(',').includes(sc.kind)) {
        // (the frames are the spool, probe/<label>.jsonl, one ProbeFrame per line)
        writeFileSync(join(OUT, `dump-${label}.json`), JSON.stringify({ ...meta, framesFile: `probe/${label}.jsonl` }))
      }
      const fps = spooled
      clips.push({ ...sc, label, clipFile, wallS, frames: fps, fingerprintOk: fpOk, opened, vt, ...(stalled !== null ? { stalledAt: stalled } : {}) })
      const reds = vt.filter((r) => r.status === 'red').map((r) => r.id)
      console.log(`  ● ${label.padEnd(26)} ${sc.homeAbbr} v ${sc.awayAbbr} seed ${sc.seed} @${sc.absT.toFixed(1)}  ${wallS.toFixed(1)} s wall, ${fps} frames${fpOk ? '' : ' (FINGERPRINT MISMATCH)'}  red: ${reds.join(' ') || '–'}`)
      await win.evaluate(() => window.__reel.close())
      await win.waitForTimeout(500)
    }
    report.engines[engine] = { pins, clips }
  }
  report.consoleErrors = errors.slice(0, 40)
} catch (e) {
  failed = true
  report.error = String(e && e.stack ? e.stack : e)
  console.error('✖', report.error)
} finally {
  await app.close().catch(() => {})
}

// ── owner-save safety check ─────────────────────────────────────────────────
const after = fingerprintSaves()
const changed = Object.keys({ ...before, ...after }).filter((k) => before[k] !== after[k])
// Attribution: a changed real save is OURS only if its new bytes match something
// this run's isolated app wrote. Otherwise someone else (the owner, playing his
// own game while this runs) saved it — reported, not fatal.
const ours = new Set(existsSync(join(userData, 'saves')) ? readdirSync(join(userData, 'saves')).map((f) => sha1(join(userData, 'saves', f))) : [])
const byUs = changed.filter((k) => after[k] && ours.has(after[k]))
report.safety = { realSaves: REAL_SAVES, before, after, changed, changedByThisRun: byUs, unchanged: changed.length === 0 }
if (byUs.length) {
  failed = true
  console.error(`✖ OWNER SAVES OVERWRITTEN BY THIS RUN: ${byUs.join(', ')} — restore from the backup!`)
} else if (changed.length) {
  console.log(`⚠ owner saves changed during the run but NOT by it (the owner is playing?): ${changed.join(', ')} — no isolated file matches`)
} else console.log(`✔ owner saves unchanged (${Object.keys(after).length} files SHA1-verified)`)

// ── summary: worst status per detector per engine ───────────────────────────
const lines = []
for (const [engine, { clips }] of Object.entries(report.engines)) {
  lines.push(`\n=== VIEWER TRUTH · ${engine} engine · ${clips.length} clips · owner settings (3D, broadcast, Full) ===`)
  const ids = clips[0]?.vt.map((r) => r.id) ?? []
  for (const id of ids) {
    const rows = clips.map((c) => ({ c, r: c.vt.find((x) => x.id === id) }))
    const red = rows.filter((x) => x.r.status === 'red')
    const green = rows.filter((x) => x.r.status === 'green')
    const status = red.length ? 'RED  ' : green.length ? 'GREEN' : 'n/a  '
    lines.push(`${status} ${id.padEnd(4)} ${rows[0].r.name} — ${red.length} red / ${green.length} green / ${rows.length - red.length - green.length} n/a`)
    lines.push(`      rule: ${rows[0].r.rule}`)
    for (const { c, r } of (red.length ? red : green).slice(0, 4)) {
      lines.push(`      [${c.kind}] ${r.value}`)
      for (const e of r.evidence.slice(0, 2)) lines.push(`         · ${e}`)
    }
  }
}
const txt = lines.join('\n')
console.log(txt)
writeFileSync(join(OUT, 'report.txt'), txt + '\n')
writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2))
if (RECORD) {
  writeFileSync(join(OUT, 'reel.html'), buildReelHtml(report, CHECKLIST, REEL))
  console.log(`▶ reel: ${join(OUT, 'reel.html')}`)
}
process.exit(failed ? 1 : 0)
