// Per-rig motion quality probe for the render3d harness (server must be running).
//   node scripts/dev/render3d-harness/motion-probe.mjs "t=0.3" [--secs=15] [--port=5175] [--json]
// Hooks the renderer's own per-frame function (so every sample uses the exact
// dt it rendered with) and reports, over every visible rig:
//   ROOT   · maxSpeed: max on-screen speed (ft/s) — a snap shows up as a spike
//          · yawTwitchPerRigSec: sign flips of turn rate while turning > 60°/s
//   POSE   · per core bone (hips, spine, chest, neck, head, hand_L/R, stick):
//            local angular speed per rendered frame → p99 (rad/s) and
//            popsPerRigSec = body-core (hips…head) samples > 12 rad/s per rig-second
//            (hands / stick reported apart: shots swing them fast), with the
//            worst offenders and what was playing (clips, mode, speed)
//          · handOffStick: frames a hand that should grip the stick is > 0.3 ft
//            off the shaft (skaters, stick-hands clips only)
//   PATH   · 30 Hz smoothness per skater on the timeline's path (path30Hz) and
//            on the rendered roots (render30Hz): sideways wobble = turn-direction
//            reversals on consecutive 1/30 s samples per skater-second, and
//            acceleration p50 / p90 (ft/s²) over 1/30 s windows
//   FRAMES · frame-time p95 / max (ms) and frames > 50 ms
// Gate (docs/graphics/RENDER3D-UPGRADE.md): maxSpeed ≤ 40, framesOver40 = 0,
// yawTwitchPerRigSec ≤ 0.1, popsPerRigSec ≤ 0.05, wobblePerSkaterSec ≤ 0.2
// (path and render), path accelP50 ≤ 60 ft/s².
import { chromium } from 'playwright-core'
const [query = '', ...flags] = process.argv.slice(2)
const opt = (k, d) => { const f = flags.find((x) => x.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const secs = Number(opt('secs', 15)), port = Number(opt('port', process.env.R3D_PORT ?? 5175))
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false,
  args: ['--mute-audio', '--window-size=1300,780', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
await page.goto(`http://localhost:${port}/?hud=0&play=1&${query}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 90000 })
await page.waitForTimeout(1000)
const r = await page.evaluate(async (secs) => {
  const R = window.__r3d
  const skaters = () => [...(R.homePoses ?? []), ...(R.awayPoses ?? [])]
  const goalies = () => [R.homeGoaliePose, R.awayGoaliePose].filter(Boolean)
  const CORE = ['hips', 'spine', 'chest', 'neck', 'head', 'hand_L', 'hand_R', 'stick']
  const POP = 12
  // body core gates the pops; hands / stick move fast legitimately (shots) — reported apart
  const BODY = new Set(['hips', 'spine', 'chest', 'neck', 'head'])
  const ctx = {}
  const hctx = {}
  let limbPops = 0
  const last = new Map(), lastW = new Map(), lastQ = new Map()
  let maxSpeed = 0, flips = 0, rigSec = 0, over40 = 0, samples = 0
  let boneSamples = 0, boneRigSec = 0, pops = 0, handChecks = 0, handOff = 0
  const slipBack = [], slipAll = [], cadence = [], ratio = []
  const skidCtx = {}
  const lastFoot = new Map()
  let gripChecks = 0, gripOff = 0, elbowChecks = 0, elbowInv = 0, elbowSide = 0
  const gripD = [], gctx = {}, ectx = {}
  const speeds = []
  const spikes = [], worst = []
  const frameMs = []
  const longFrames = []
  const t0 = performance.now()
  // ── 30 Hz path smoothness (what an eye sees): per skater, on the timeline's
  // own path (timeline.sampleAt) AND on the rendered roots ──
  const PATH_DT = 1 / 30
  let pathAcc = 0, lastPathT = null
  const trk = { path: new Map(), rend: new Map() }
  const stats = { path: { rev: 0, sec: 0, acc: [] }, rend: { rev: 0, sec: 0, acc: [] } }
  const feedPath = (kind, id, x, z, gdt) => {
    const m = trk[kind]
    const st = stats[kind]
    const h = m.get(id)
    if (!h || gdt <= 0 || gdt > 0.2) { m.set(id, { x, z, vx: null, vz: null, s: 0 }); return }
    const vx = (x - h.x) / gdt, vz = (z - h.z) / gdt
    if (h.vx !== null) {
      const sp0 = Math.hypot(h.vx, h.vz), sp1 = Math.hypot(vx, vz)
      st.sec += gdt
      st.acc.push(Math.hypot(vx - h.vx, vz - h.vz) / gdt)
      let sgn = 0
      if (sp0 > 1 && sp1 > 1) {
        const sin = (h.vx * vz - h.vz * vx) / (sp0 * sp1)
        if (Math.abs(sin) > 0.02) sgn = Math.sign(sin)
      }
      // a sideways reversal: turning one way, then the other, on consecutive 30 Hz samples
      if (sgn !== 0 && h.s !== 0 && sgn !== h.s) st.rev++
      h.s = sgn
    }
    h.x = x; h.z = z; h.vx = vx; h.vz = vz
  }
  const blade = [], bladeY = [], bctx = {}
  let overlapFrames = 0, overlapPairs = 0, overlapN = 0
  const orig = R.renderAt.bind(R)
  const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w)))
  const wpos = (bone) => { bone.updateWorldMatrix(true, false); const e = bone.matrixWorld.elements; return { x: e[12], y: e[13], z: e[14] } }
  R.renderAt = (absT, dt = 0, simDt = dt) => {
    orig(absT, dt, simDt)
    if (!(dt > 0)) { last.clear(); lastW.clear(); lastQ.clear(); trk.path.clear(); trk.rend.clear(); lastPathT = null; return }
    pathAcc += dt
    if (pathAcc >= PATH_DT) {
      pathAcc %= PATH_DT
      const gdt = lastPathT === null ? 0 : absT - lastPathT
      lastPathT = absT
      const snap = R.timeline?.sampleAt(absT)
      if (snap) {
        for (const side of ['home', 'away']) {
          const ids = snap[side + 'Ids'] ?? []
          snap[side].forEach((p, k) => { if (ids[k]) feedPath('path', ids[k], p.x * 100, p.y * 42.5, gdt) })
        }
      }
      for (const p of skaters()) if (p.rig?.visible && p.playerId && p.mode === 'play') feedPath('rend', p.playerId, p.worldX.pos, p.worldZ.pos, gdt)
    }
    // ── puck on the blade: the carried puck vs the SKINNED blade geometry
    // (what the eye sees: stick vertices on the ice), not a bone origin ──
    const cp = R.carrierMarkPose
    const bw = cp && !cp.rig?.goalie && cp.rig?.visible ? cp.rig.bladeWorld?.() : null
    if (bw) {
      // the drawn blade's centre (athlete.ts bladeAnchor, from the stick geometry) vs the puck, + blade height
      const d = Math.hypot(bw.x - R.puckMesh.position.x, bw.z - R.puckMesh.position.z)
      blade.push(d); bladeY.push(bw.y)
      if (d > 1) { const k = `[${[...(cp.layer?.playing ?? [])].join('+') || '-'}] ${cp.mode ?? ''}`; bctx[k] = (bctx[k] ?? 0) + 1 }
    }
    // body overlap: visible skater pairs whose roots are closer than 1.6 ft (two bodies can't be)
    { const vis = skaters().filter((p) => p.rig?.visible); let o = 0; for (let a = 0; a < vis.length; a++) for (let b = a + 1; b < vis.length; b++) if (Math.hypot(vis[a].worldX.pos - vis[b].worldX.pos, vis[a].worldZ.pos - vis[b].worldZ.pos) < 1.6) o++; overlapFrames += o > 0 ? 1 : 0; overlapPairs += o; overlapN++ }
    frameMs.push(dt * 1000)
    if (dt > 0.05 && longFrames.length < 8) longFrames.push({ atSec: +((performance.now() - t0) / 1000).toFixed(2), ms: Math.round(dt * 1000), clock: +absT.toFixed(2) })
    const all = [...skaters().map((p) => [p, false]), ...goalies().map((p) => [p, true])]
    all.forEach(([p, goalie], i) => {
      if (!p.rig?.visible) { last.delete(i); lastW.delete(i); lastQ.delete(i); return }
      const cur = { x: p.worldX.pos, z: p.worldZ.pos, a: p.angle, mode: p.mode, id: p.playerId }
      const prev = last.get(i)
      const B = p.rig.bones
      const q = {}
      for (const n of CORE) q[n] = B[n].quaternion.clone()
      const pq = lastQ.get(i)
      if (prev && (prev.id === cur.id)) {
        if (!goalie) {
          const sp = Math.hypot(cur.x - prev.x, cur.z - prev.z) / dt
          if (sp > maxSpeed) maxSpeed = sp
          if (sp > 40.5) { over40++; if (spikes.length < 6) spikes.push({ sp: Math.round(sp), dt, prevMode: prev.mode, mode: cur.mode }) }
          let da = cur.a - prev.a; da = Math.atan2(Math.sin(da), Math.cos(da))
          const w = da / dt
          const pw = lastW.get(i)
          if (pw !== undefined && Math.abs(w) > 1.05 && Math.abs(pw) > 1.05 && Math.sign(w) !== Math.sign(pw)) flips++
          lastW.set(i, w); rigSec += dt; samples++
        }
        if (pq) {
          boneRigSec += dt
          for (const n of CORE) {
            const v = angle(pq[n], q[n]) / dt
            boneSamples++
            speeds.push(v)
            if (v > POP) {
              if (BODY.has(n)) pops++
              else limbPops++
              const key = `${goalie ? 'G' : 'S'} ${n} [${[...(p.layer?.playing ?? [])].join('+') || '-'}] ${p.mode ?? ''}` + ' ' + (p.rig.gripState ?? '') + (p.gripW && Math.max(...Object.values(p.gripW)) < 0.95 ? '~' : '')
              ctx[key] = (ctx[key] ?? 0) + 1
              if (worst.length < 400) worst.push({ bone: n, v: +v.toFixed(1), goalie, mode: p.mode, clips: [...(p.layer?.playing ?? [])], speed: +(p.speedSm ?? 0).toFixed(2), butterfly: +(p.butterfly ?? 0).toFixed(2), t: +absT.toFixed(2) })
            }
          }
        }
        // skating feet: a skate on the ice (ankle within 0.12 ft of its rest height)
        // must not slide BACKWARD over the ice (the legs cycling faster than the
        // body travels); report its backward speed (ft/s) along the direction of travel
        if (!goalie && p.mode === 'play') {
          const sp = Math.hypot(cur.x - prev.x, cur.z - prev.z) / dt
          const ux = (cur.x - prev.x) / (sp * dt || 1), uz = (cur.z - prev.z) / (sp * dt || 1)
          const rest = p.rig.dims?.skate ?? 0.38
          for (const f of ['foot_L', 'foot_R']) {
            const fp = wpos(B[f])
            const key = i + f
            const lf = lastFoot.get(key)
            lastFoot.set(key, fp)
            if (!lf || sp < 4 || fp.y > rest + 0.12) continue
            const vx = (fp.x - lf.x) / dt, vz = (fp.z - lf.z) / dt
            const along = vx * ux + vz * uz
            slipBack.push(Math.max(0, -along))
            ratio.push(along / sp)
            // SKID: a blade on the ice can only run along its own heading; the
            // foot's speed across the blade is the visible slip (ft/s)
            const e = B[f].matrixWorld.elements
            const hx = e[8], hz = e[10], hl = Math.hypot(hx, hz) || 1
            const skid = Math.abs((vx * -hz + vz * hx) / hl)
            slipAll.push(skid)
            // where the skid comes from: is the body itself travelling across its facing
            // (a drift no stride can hide), is the skate's turn at its limit, what is playing
            {
              let off = Math.atan2(ux, uz) - cur.a; off = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))
              if (off > Math.PI / 2) off = Math.PI - off
              const drift = off < 0.26 ? 'straight' : off < 0.79 ? 'drift15-45' : 'drift45+'
              const turned = Math.abs(R.skates?.get(p)?.[f.slice(-1)]?.off ?? 0)
              const key = `${drift} | skate ${turned > 0.8 ? 'at limit' : turned > 0.3 ? 'turned' : 'straight'} | ${sp > 18 ? 'fast' : sp > 9 ? 'mid' : 'slow'} | ${[...(p.layer?.playing ?? [])].join('+') || '-'}`
              const c = (skidCtx[key] ??= { n: 0, sum: 0, over3: 0 })
              c.n++; c.sum += skid; if (skid > 3) c.over3++
            }
          }
          if (sp > 4 && p.stridePhase !== undefined) cadence.push([sp, p.speedSm])
        }
        // clip grips: every hand a stick-hands clip holds at full weight, its PALM
        // (rig.gripPalm; the wrist for Blender rigs) on the drawn shaft line
        if (!goalie && p.layer) {
          // (older builds without gripWeights: any stick clip playing counts as both hands gripping)
          const stickClip = [...(p.layer.playing ?? [])].some((n) => /^(shot_|pass|deke_|stickhandle|faceoff_|check$|poke)/.test(n))
          const gw0 = p.layer.gripWeights ? p.layer.gripWeights() : { L: stickClip ? 1 : 0, R: stickClip ? 1 : 0 }
          // clips are authored left-handed; a right-handed rig is the mirror (its top hand is hand_L)
          const gw = (p.rig.mirrorW ?? (p.rig.rightHanded ? 1 : 0)) > 0.5 ? { L: gw0.R, R: gw0.L } : gw0
          B.stick.updateWorldMatrix(true, false)
          const e = B.stick.matrixWorld.elements
          const heel = { x: e[12], y: e[13], z: e[14] }
          const len = Math.hypot(e[4], e[5], e[6]) || 1
          const dir = { x: e[4] / len, y: e[5] / len, z: e[6] / len }
          for (const h of ['R', 'L']) {
            if (gw[h] < 0.9) continue
            const hb = B['hand_' + h]
            hb.updateWorldMatrix(true, false)
            const hp = (p.rig.gripPalm?.[h] ?? { x: 0, y: 0, z: 0 }).clone ? p.rig.gripPalm[h].clone().applyMatrix4(hb.matrixWorld) : wpos(hb)
            const d = { x: hp.x - heel.x, y: hp.y - heel.y, z: hp.z - heel.z }
            const t = d.x * dir.x + d.y * dir.y + d.z * dir.z
            const off = Math.hypot(d.x - dir.x * t, d.y - dir.y * t, d.z - dir.z * t)
            gripChecks++
            gripD.push(off)
            if (off > 0.3) { gripOff++; const k = `${h} [${[...(p.layer?.playing ?? [])].join('+')}]`; gctx[k] = (gctx[k] ?? 0) + 1 }
          }
        }
        // elbows: the forearm swings toward the upper arm's local +Z (crease) about its X;
        // inverted = bent backwards, sideways = off the hinge plane
        if (!goalie) for (const h of ['L', 'R']) {
          const q = B['forearm_' + h].quaternion
          // forearm −Y in the upper arm's frame
          const x = q.x, y = q.y, z = q.z, w = q.w
          const dx = -(2 * (x * y - w * z)), dy = -(1 - 2 * (x * x + z * z)), dz = -(2 * (y * z + w * x))
          const flex = Math.atan2(dz, -dy)
          elbowChecks++
          if (flex < -0.15) { elbowInv++; const k = `inv ${h} [${[...(p.layer?.playing ?? [])].join('+') || '-'}]`; ectx[k] = (ectx[k] ?? 0) + 1 }
          else if (Math.abs(dx) > 0.35) { elbowSide++; const k = `side ${h} [${[...(p.layer?.playing ?? [])].join('+') || '-'}]`; ectx[k] = (ectx[k] ?? 0) + 1 }
        }
        // top / bottom hand on the shaft?
        if (!goalie && p.layer && (p.layer.armsWeight?.() ?? 0) < 0.05) {
          B.stick.updateWorldMatrix(true, false)
          const e = B.stick.matrixWorld.elements
          const heel = { x: e[12], y: e[13], z: e[14] }
          const len = Math.hypot(e[4], e[5], e[6]) || 1
          const dir = { x: e[4] / len, y: e[5] / len, z: e[6] / len }
          // owner rigs skate one-handed in their authored cycles: only the top hand must hold on
          for (const h of p.rig.dims && p.rig.dims.upperArm !== 1.05 ? [(p.rig.mirrorW ?? 0) > 0.5 ? 'hand_L' : 'hand_R'] : ['hand_R', 'hand_L']) {
            const hp = wpos(B[h])
            const d = { x: hp.x - heel.x, y: hp.y - heel.y, z: hp.z - heel.z }
            const t = d.x * dir.x + d.y * dir.y + d.z * dir.z
            const off = Math.hypot(d.x - dir.x * t, d.y - dir.y * t, d.z - dir.z * t)
            handChecks++
            // owner hands grip with the palm: the wrist joint sits ~0.3 ft off the shaft
            if (off > (p.rig.dims && p.rig.dims.upperArm !== 1.05 ? 0.55 : 0.3)) { handOff++; const k = `${h} [${[...(p.layer?.playing ?? [])].join('+') || '-'}] ${p.mode ?? ''}`; hctx[k] = (hctx[k] ?? 0) + 1 }
          }
        }
      }
      last.set(i, cur)
      lastQ.set(i, q)
    })
  }
  await new Promise((d) => setTimeout(d, secs * 1000))
  R.renderAt = orig
  const pct = (a, k) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(k * s.length))] }
  const path30 = (k) => ({ wobblePerSkaterSec: +(stats[k].rev / Math.max(1e-9, stats[k].sec)).toFixed(3), accelP50: +pct(stats[k].acc, 0.5).toFixed(1), accelP90: +pct(stats[k].acc, 0.9).toFixed(1) })
  const top = Object.entries(ctx).sort((a, b) => b[1] - a[1]).slice(0, 10)
  return {
    path30Hz: path30('path'), render30Hz: path30('rend'),
    maxSpeed: +maxSpeed.toFixed(1), framesOver40: over40, samples, yawTwitchPerRigSec: +(flips / Math.max(1e-9, rigSec)).toFixed(3), spikes,
    boneSamples, bonePopSamples: pops, popsPerRigSec: +(pops / Math.max(1e-9, boneRigSec)).toFixed(3), handStickPopsPerRigSec: +(limbPops / Math.max(1e-9, boneRigSec)).toFixed(3), boneP99: +pct(speeds, 0.99).toFixed(2),
    puckBlade: { frames: blade.length, p50: +pct(blade, 0.5).toFixed(2), p90: +pct(blade, 0.9).toFixed(2), over1ft: +(blade.filter((x) => x > 1).length / Math.max(1, blade.length)).toFixed(3), bladeYp50: +pct(bladeY, 0.5).toFixed(2), bladeYp90: +pct(bladeY, 0.9).toFixed(2), contexts: Object.entries(bctx).sort((a, b) => b[1] - a[1]).slice(0, 6) },
    overlap: { framesPct: +(100 * overlapFrames / Math.max(1, overlapN)).toFixed(1), pairsPerFrame: +(overlapPairs / Math.max(1, overlapN)).toFixed(3) },
    footSlip: { samples: slipBack.length, backP50: +pct(slipBack, 0.5).toFixed(2), backP90: +pct(slipBack, 0.9).toFixed(2), ratioP10: +pct(ratio, 0.1).toFixed(2), ratioP50: +pct(ratio, 0.5).toFixed(2), backMean: +(slipBack.reduce((a, b) => a + b, 0) / Math.max(1, slipBack.length)).toFixed(2), skidP50: +pct(slipAll, 0.5).toFixed(2), skidP90: +pct(slipAll, 0.9).toFixed(2), skidMean: +(slipAll.reduce((a, b) => a + b, 0) / Math.max(1, slipAll.length)).toFixed(2), skidOver3Pct: +((slipAll.filter((v) => v > 3).length / Math.max(1, slipAll.length)) * 100).toFixed(1) },
    // the skid by cause, worst total first: [context, samples, mean ft/s, samples over 3 ft/s]
    skidContexts: Object.entries(skidCtx).sort((a, b) => b[1].sum - a[1].sum).slice(0, 14).map(([k, c]) => [k, c.n, +(c.sum / c.n).toFixed(2), c.over3]),
    grip: { checks: gripChecks, offPct: +(100 * gripOff / Math.max(1, gripChecks)).toFixed(2), p50: +pct(gripD, 0.5).toFixed(3), p95: +pct(gripD, 0.95).toFixed(3), contexts: Object.entries(gctx).sort((a, b) => b[1] - a[1]).slice(0, 6) },
    elbow: { checks: elbowChecks, invertedPct: +(100 * elbowInv / Math.max(1, elbowChecks)).toFixed(2), sidewaysPct: +(100 * elbowSide / Math.max(1, elbowChecks)).toFixed(2), contexts: Object.entries(ectx).sort((a, b) => b[1] - a[1]).slice(0, 6) },
    handOffStick: handOff, handChecks, handOffContexts: Object.entries(hctx).sort((a, b) => b[1] - a[1]).slice(0, 8),
    frameP95ms: +pct(frameMs, 0.95).toFixed(1), frameMaxMs: +Math.max(0, ...frameMs).toFixed(1), framesOver50ms: frameMs.filter((x) => x > 50).length, longFrames, frames: frameMs.length,
    popContexts: top, worstPops: [...worst].sort((a, b) => b.v - a.v).slice(0, 5),
  }
}, secs)
console.log(JSON.stringify(r))
await browser.close()
