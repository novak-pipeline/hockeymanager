// Does a stick ever leave the hands, or jump, for a picture or two? Every skater, every picture, whole periods, nothing drawn.
// Per man and picture: how far each glove that should hold the stick is off the shaft; whether the shaft is out of both arms' reach; and how
// far the butt end, the blade and the shaft's direction went since the picture before, seen from his body. Whatever is more than a pass
// (or, while he shoots, a shot) can do is listed: game second, man, what he was doing, and which step of the frame moved it.
//   node scripts/dev/render3d-harness/stick-snap.mjs --port=5203 [--seeds=3,5,7] [--periods=1] [--from=0 --secs=0] [--pace=60|30|20|choppy] [--q=] [--list=40] [--json=file]
// `--pace=choppy`: uneven frame times (16 to 90 ms), as a machine that cannot keep up has them. `--q=quality=3`: the weakest machine's picture.
// Read-only: it works the bones' places out itself and writes none of their matrices. (docs/handoff/actions.md)
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
const f = (k, d) => { const x = process.argv.slice(2).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] })
const seeds = f('seeds', '3,5,7').split(','), all = [], total = {}
for (const seed of seeds) {
  const p = await b.newPage({ viewport: { width: 640, height: 360 } })
  p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
  await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
  await p.goto(`http://localhost:${f('port', '5203')}/?hud=0&arena=0&w=640&h=360&seed=${seed}&engine=agent&model=owner&${f('q', '')}`)
  await p.waitForFunction(() => '__r3d' in window, null, { timeout: 600000 }); await p.waitForTimeout(1500)
  // everything the page needs is set up once; the period is then walked a piece at a time
  await p.evaluate(({ pace }) => {
    const R = window.__r3d
    R.renderer.setAnimationLoop(null); R.renderer.render = () => {}; if (R.composer) R.composer.render = () => {}
    R.qualityAuto = false
    const V = R.camera.position.constructor, M = R.camera.matrixWorld.constructor
    // What a stick may do between two pictures, as speeds seen from his body. Worked out by hand from the passes' keys (passMoves.ts): the
    // blade comes through at 23 to 30 ft/s, the shaft turns about 6 rad/s, the top hand goes 8 to 10 ft/s; half as much again. A shot has more.
    const LIM = { pass: { blade: 45, turn: 11, butt: 15 }, shot: { blade: 150, turn: 38, butt: 30 } }
    // ...and never less than this in one picture (ft, rad, ft): under it nobody sees a jump
    const LEAST = { blade: 0.6, turn: 0.16, butt: 0.25 }
    // a glove that holds: its palm this near the shaft (ft); a shaft no shoulder is within an arm of has left him
    const OFF = { top: 0.35, low: 0.35 }
    const SHOT = /shot|swing|slap|snap|wrist|onetimer|tip|jam|back_/
    const S = (window.__snap = { ev: [], was: new Map(), n: 0, held: { top: 0, low: 0 }, off: { top: 0, low: 0 }, passes: new Set(), takes: 0, ck: performance.now() + 1e6, i: 0 })
    const m1 = new M(), m2 = new M()
    /** A bone's matrix in his root's frame, from the local poses alone. */
    const inRoot = (bone, root) => { m1.identity(); for (let o = bone; o && o !== root; o = o.parent) { m2.compose(o.position, o.quaternion, o.scale); m1.premultiply(m2) } return m1 }
    const place = (rig, n) => new V().setFromMatrixPosition(inRoot(rig.bones[n], rig.root))
    const palm = (rig, h) => rig.gripPalm[h].clone().applyMatrix4(inRoot(rig.bones['hand_' + h], rig.root))
    const stick = (rig) => { const m = inRoot(rig.bones.stick, rig.root), e = m.elements; return { heel: new V(e[12], e[13], e[14]), dir: new V(e[4], e[5], e[6]).normalize(), x: new V(e[0], e[1], e[2]).normalize() } }
    const gapOf = (rig, h, s, L) => { const q = palm(rig, h).sub(s.heel), t = Math.max(0, Math.min(L, q.dot(s.dir))); return q.addScaledVector(s.dir, -t).length() }
    /** Where the stick and gloves are now. */
    const look = (rig) => {
      const s = stick(rig), L = rig.dims.stickLen, c = place(rig, 'chest'), top = rig.mirrorW > 0.5 ? 'L' : 'R', low = top === 'L' ? 'R' : 'L'
      // (how far the shaft is from the nearer shoulder)
      const far = Math.min(...['L', 'R'].map((h) => { const q = place(rig, 'upperarm_' + h).sub(s.heel), k = Math.max(0, Math.min(L, q.dot(s.dir))); return q.addScaledVector(s.dir, -k).length() }))
      return { far, heel: s.heel.clone().sub(c), butt: s.heel.clone().addScaledVector(s.dir, L).sub(c), dir: s.dir, x: s.x, top: gapOf(rig, top, s, L), low: gapOf(rig, low, s, L) }
    }
    // the steps of the frame that may move a stick, each looked at as it ends
    const steps = new Map(), note = (rig, k) => { let l = steps.get(rig); if (!l) steps.set(rig, (l = [])); l.push([k, look(rig)]) }
    const after = (o, k, name, rigOf) => { const was = o[k]; if (typeof was !== 'function') return; o[k] = function (...a) { const r = was.apply(this, a); const rig = rigOf(...a); if (rig && rig.visible && !rig.goalie && rig.stick) note(rig, name); return r } }
    const before = (o, k, name, rigOf) => { const was = o[k]; if (typeof was !== 'function') return; o[k] = function (...a) { const rig = rigOf(...a); if (rig && rig.visible && !rig.goalie && rig.stick) note(rig, name); return was.apply(this, a) } }
    for (const p of [...R.homePoses, ...R.awayPoses]) after(p.rig, 'apply', 'clip and hold', () => p.rig)
    if (R.hitPhys) after(R.hitPhys, 'afterApply', 'core and hit', (rig) => rig)
    after(R, 'inertialize', 'blend', (p) => p.rig)
    before(R, 'groundStick', 'pass/shot/take keys', (p) => p.rig)
    after(R, 'groundStick', 'onto the ice', (p) => p.rig)
    after(R, 'stickOffBoards', 'off the boards', (p) => p.rig)
    // (another solve in its place, ?body=1: its men are still measured as drawn, only the last step has no name here)
    if (R.lastWord) { before(R.lastWord, 'step', 'skates and taps', (rig) => rig); after(R.lastWord, 'step', 'last word', (rig) => rig) }
    /** Frame times (ms): even, or a machine that stumbles: mostly 25 to 40, now and then 60 to 90. */
    const gapMs = () => { if (pace !== 'choppy') return 1000 / Number(pace); const h = Math.abs(Math.sin(++S.i * 12.9898) * 43758.5453) % 1, g = Math.abs(Math.sin(S.i * 78.233) * 12543.123) % 1; return h < 0.08 ? 60 + 30 * g : h < 0.3 ? 16.7 : 25 + 15 * g }
    const fix = (x) => +x.toFixed(2)
    window.__walk = (from, to) => {
      R.setSpeed(1)
      while (R.clockPos < to) {
        const c0 = R.clockPos
        steps.clear(); S.ck += gapMs(); R.animLoop(S.ck)
        const t = R.clockPos, dt = t - c0
        if (!(dt > 0)) { if (!R.playing) { if (t >= to - 0.1) break; R.play() } if (++S.stuck > 400) break; continue }
        S.stuck = 0
        for (const p of [...R.homePoses, ...R.awayPoses]) {
          const rig = p.rig, id = p.playerId, last = S.was.get(p)
          if (!rig.visible || rig.goalie || !id || !rig.stick || rig.bones.stick.scale.x < 0.5) { S.was.delete(p); continue }
          S.n++
          const now = look(rig), L = rig.dims.stickLen, playing = p.layer?.playing ?? [], topSide = rig.mirrorW > 0.5 ? 'L' : 'R'
          // the drawn shaft is a child of the bone: does it stand where the bone was put?
          const drawn = rig.stick.shaft.matrixWorld.elements, bone = rig.bones.stick.matrixWorld.elements
          const adrift = Math.hypot(drawn[12] - bone[12], drawn[13] - bone[13], drawn[14] - bone[14])
          // what he is doing
          const pass = (R.passes.get(id) ?? []).filter((q) => t > q.t - 0.45 && t < q.t + 0.75)
          for (const q of pass) S.passes.add(id + '@' + q.t.toFixed(1))
          const coming = R.choreo?.incomingPass(id, t) != null, carrier = R.lastSnap?.carrier === id
          const got = last?.id === id ? (carrier && !last.carrier && (last.coming || coming) ? t : last.got) : -9
          if (got === t) S.takes++
          const taking = coming || t - got < 0.6
          const shot = (p.swingW ?? 0) > 0.02 || playing.some((n) => SHOT.test(n))
          const fallen = !!R.hitPhys?.isActive(rig) || !!R.fightSolver?.owns(rig) || p.mode !== 'play' || !!R.goalSeq
          const loose = !!p.netTie || (rig.rideStat?.free ?? 0) > 0.01 || (p.gripW?.oneHand ?? 0) > 0.02 || playing.some((n) => /poke|lance|celly|tap|raise|fight|fall|getup/.test(n)) || (p.netReach ?? 0) > 0.01
          const doing = [pass.length ? 'pass ' + (R.passHit.get(p)?.move ?? '') + ' ' + pass.map((q) => (t - q.t).toFixed(2) + (q.first ? ' first time' : '')).join(' and ') : '', taking ? 'takes ' + (got > 0 ? (t - got).toFixed(2) : 'soon') : '', shot ? 'shot' : '', R.dekeMove && carrier && playing.some((n) => /deke|fake/.test(n)) ? 'deke' : '', carrier ? 'has it' : ''].filter(Boolean).join(', ') || 'no puck'
          const kind = pass.length ? 'pass' : taking ? 'take' : shot ? 'shot' : carrier ? 'carry' : 'other'
          const say = (what, size, by) => {
            const e = S.ev.findLast?.((x) => x.id === id && x.what === what && t - x.till < 0.3) ?? null
            const row = { t: fix(t), till: t, id, what, size: fix(size), by, kind, doing, state: rig.gripState ?? '', playing: playing.join('+'), right: rig.rightHanded, far: R.parked.has(rig), ms: Math.round(dt * 1000), n: 1, fallen }
            if (!e) S.ev.push(row)
            else { e.till = t; e.n++; if (size > e.size) Object.assign(e, row, { n: e.n, from: e.from ?? e.t }) }
          }
          const mine = steps.get(rig) ?? []
          /** The step that brought it about: the first one after which most of it is there and stays there. */
          const who = (of) => { const x = mine.map(([k, s]) => [k, of(s)]), end = of(now); let at = x.length - 1; while (at > 0 && x[at - 1][1] > 0.6 * end) at--; return (x[at]?.[0] ?? '?') + ' [' + x.map(([k, v]) => k.split(' ')[0] + ' ' + v.toFixed(2)).join(', ') + ']' }
          if (adrift > 0.05) say('drawn shaft adrift of its bone', adrift, 'matrices')
          if (!fallen) {
            S.held.top++
            if (now.top > OFF.top) { S.off.top++; say('top glove off', now.top, who((s) => s.top)) }
            if (!loose) { S.held.low++; if (now.low > OFF.low) { S.off.low++; say('low glove off', now.low, who((s) => s.low)) } }
          }
          // (the shaft further off than an arm reaches, whatever the gloves do: it is flying on its own)
          const arm = rig.dims.upperArm + rig.dims.forearm + 0.5
          if (!fallen && now.far > arm) say("out of both arms' reach", now.far - arm, who((s) => Math.max(0, s.far - arm)))
          // jumps: the same man in the picture before, and no cut between
          if (last && last.id === id && dt < 0.12 && last.top === topSide && !fallen && !last.fallen) {
            const lim = LIM[shot ? 'shot' : 'pass']
            const jump = { blade: (s) => s.heel.distanceTo(last.s.heel), butt: (s) => s.butt.distanceTo(last.s.butt), turn: (s) => s.dir.angleTo(last.s.dir) }
            for (const k of ['blade', 'butt', 'turn']) { const j = jump[k](now), most = Math.max(LEAST[k], lim[k] * dt); if (j > most) say(k + ' jumps', j, who(jump[k])) }
            // away and back: this picture's stick is far from the ones on both sides of it, and they are near each other
            const w = last.last
            if (w && w.id === id) for (const k of ['heel', 'butt']) { const a = last.s[k].distanceTo(w.s[k]), c = last.s[k].distanceTo(now[k]), e = w.s[k].distanceTo(now[k]); if (Math.min(a, c) > (k === 'heel' ? 0.5 : 0.2) && e < 0.4 * Math.min(a, c)) say((k === 'heel' ? 'blade' : 'butt') + ' away and back', Math.min(a, c), 'one picture') }
          }
          const keep = { id, s: now, t, top: topSide, coming, carrier, got, fallen, last: last && last.id === id ? { id, s: last.s } : null }
          S.was.set(p, keep)
        }
      }
      return R.clockPos
    }
    window.__start = (t) => { S.was.clear(); R.seekFraction(t / window.__duration); R.play(); S.stuck = 0; for (let i = 0; i < 40; i++) { S.ck += 1000 / 60; R.animLoop(S.ck) } S.ev.length = 0 }
  }, { pace: f('pace', '60') })
  const dur = await p.evaluate(() => window.__duration), from = Number(f('from', 0)), secs = Number(f('secs', 0))
  const to = Math.min(dur - 0.5, secs > 0 ? from + secs : from + Number(f('periods', 1)) * 1200)
  await p.evaluate((t) => window.__start(t), from)
  const t0 = Date.now()
  for (let t = from; t < to;) { const n = Math.min(to, t + 20), at = await p.evaluate(([a, z]) => window.__walk(a, z), [t, n]); if (at < n - 0.2) { console.log(`seed ${seed}: the clock stopped at ${at.toFixed(1)}`); break } t = n }
  const r = await p.evaluate(() => { const S = window.__snap; return { ev: S.ev, n: S.n, held: S.held, off: S.off, passes: S.passes.size, takes: S.takes } })
  await p.close()
  for (const e of r.ev) all.push({ seed, ...e })
  console.log(`seed ${seed}: ${from}-${to.toFixed(0)} s in ${((Date.now() - t0) / 1000).toFixed(0)} s, ${r.n} man-pictures, ${r.passes} passes, ${r.takes} takes; gloves off: top ${r.off.top} of ${r.held.top}, low ${r.off.low} of ${r.held.low}`)
  for (const e of r.ev) { const k = e.what; ((total[k] ??= {})[e.kind] ??= 0); total[k][e.kind]++ }
}
await b.close()
const kinds = ['pass', 'take', 'shot', 'carry', 'other']
console.log('\ntimes it happened'.padEnd(34) + kinds.map((k) => k.padStart(8)).join(''))
for (const [w, o] of Object.entries(total)) console.log(w.padEnd(33) + kinds.map((k) => String(o[k] ?? 0).padStart(8)).join(''))
const by = {}
for (const e of all) if (e.kind === 'pass' || e.kind === 'take') { const k = e.what + ' <- ' + e.by.split(' [')[0]; by[k] = (by[k] ?? 0) + 1 }
console.log('\naround passes, by the step that did it'); for (const [k, n] of Object.entries(by).sort((a, c) => c[1] - a[1])) console.log(String(n).padStart(5), k)
// the worst first, each measured against what is allowed of it
const unit = { 'top glove off': 0.35, 'low glove off': 0.35, 'blade jumps': 0.75, 'butt jumps': 0.25, 'turn jumps': 0.18, 'blade away and back': 0.5, 'butt away and back': 0.2, "out of both arms' reach": 0.2, 'drawn shaft adrift of its bone': 0.05 }
const rank = (e) => (e.size / (unit[e.what] ?? 1)) * (e.kind === 'pass' || e.kind === 'take' ? 1.5 : 1) * (e.far ? 0.5 : 1)
all.sort((a, c) => rank(c) - rank(a))
console.log('\nthe worst')
for (const e of all.slice(0, Number(f('list', 40)))) console.log(`${e.seed}:${e.id}@${e.t}`.padEnd(20), `${e.what} ${e.size}`.padEnd(32), `x${e.n}`.padEnd(5), `${e.ms} ms`, e.right ? 'R' : 'L', e.far ? 'unseen' : '', '|', e.doing, '|', e.state, e.playing, '|', e.by)
if (f('json', '')) writeFileSync(f('json', ''), JSON.stringify(all))
