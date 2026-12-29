/**
 * film-meter.mjs — what the lens can see going wrong, measured while broadcast-film.mjs films it (`meter`: 1): the jank meter
 * (src/render3d/jankMeter.ts) over every man in the picture, with the second of the film, his size in it, and three checks of its own:
 * a man's travel that lurches, two men standing in each other, and a puck that jumps. Writes <name>.meter.json.
 */
export async function installMeter(page) {
  await page.evaluate(async () => {
    const M = await import('/@fs/' + encodeURI(window.__repo) + '/src/render3d/jankMeter.ts')
    const R = window.__r3dViewer
    const V3 = R.puckMesh.position.constructor, M4 = R.puckMesh.matrixWorld.constructor
    const inv = new M4(), tmp = new V3(), last = new Map(), faults = []
    const BONE = { head: 'head', hand_L: 'hand_L', hand_R: 'hand_R', foot_L: 'foot_L', foot_R: 'foot_R', forearm_L: 'forearm_L', forearm_R: 'forearm_R', shin_L: 'shin_L', shin_R: 'shin_R', blade: 'stick_blade' }
    const BASES = new Set(['hold_two', 'hold_carry'])
    let n = 0, puck = []
    const tr = new M.JankTracker({ worstN: 400 })
    const off = (p, h, B, heel, dir) => {
      const hb = B['hand_' + h], hp = p.rig.gripPalm?.[h] ? p.rig.gripPalm[h].clone().applyMatrix4(hb.matrixWorld) : hb.getWorldPosition(new V3())
      const dx = hp.x - heel.x, dy = hp.y - heel.y, dz = hp.z - heel.z, t = dx * dir.x + dy * dir.y + dz * dir.z
      return Math.hypot(dx - dir.x * t, dy - dir.y * t, dz - dir.z * t)
    }
    const camera = () => R.camera ?? R.cam
    const seen = (x, y, z) => { tmp.set(x, y, z).project(camera()); const a = [tmp.x, tmp.y, tmp.z]; return a[2] < 1 && Math.abs(a[0]) < 1.02 && Math.abs(a[1]) < 1.02 ? a : null }
    const frameOf = (p, goalie, dt) => {
      const rig = p.rig, B = rig.bones; rig.root.updateWorldMatrix(true, true); inv.copy(rig.root.matrixWorld).invert()
      const local = {}
      for (const [j, bn] of Object.entries(BONE)) { const b = B[bn]; if (!b) continue; b.getWorldPosition(tmp).applyMatrix4(inv); local[j] = [tmp.x, tmp.y, tmp.z] }
      const at = (b) => { b.getWorldPosition(tmp); return [tmp.x, tmp.y, tmp.z] }, body = B.chest ?? B.spine ?? B.torso, hips = B.hips ?? B.pelvis
      const e = rig.root.matrixWorld.elements, clips = [...(p.layer?.playing ?? [])], gw = p.gripW ? Object.values(p.gripW) : null
      const f = { id: String(p.playerId ?? 'x'), t: n * dt, clock: R.clockPos, dt, local, root: [e[12], e[13], e[14]], yaw: p.angle ?? 0,
        ctx: { clips, base: clips.filter((c) => BASES.has(c)), grip: rig.gripState ?? '-', mode: p.mode ?? 'play', ragdoll: !!R.hitPhys?.isActive?.(rig), fight: !!R.fightSolver?.owns?.(rig), tie: !!p.netTie, lap: !!p.lap, gripBlend: !!(gw && gw.length && Math.max(...gw) < 0.95), mirror: (rig.mirrorW ?? 0) > 0.5, goalie } }
      if (body && hips) f.trunk = [at(hips), at(body)]
      f.hold = ['hand_L', 'hand_R'].filter((q) => B[q]).map((q) => at(B[q]))
      if (!goalie) {
        const rest = rig.dims?.skate ?? 0.38; f.feet = {}
        for (const s of ['L', 'R']) { const fe = B['foot_' + s].matrixWorld.elements; f.feet[s] = { p: [fe[12], fe[13], fe[14]], hx: fe[8], hz: fe[10], onIce: fe[13] < rest + 0.12 } }
        if (p.layer?.gripWeights && B.stick) {
          const g0 = p.layer.gripWeights(), top = f.ctx.mirror ? 'L' : 'R', low = f.ctx.mirror ? 'R' : 'L', se = B.stick.matrixWorld.elements, l = Math.hypot(se[4], se[5], se[6]) || 1
          const heel = { x: se[12], y: se[13], z: se[14] }, dir = { x: se[4] / l, y: se[5] / l, z: se[6] / l }
          f.hands = { top: g0.R >= 0.9 ? off(p, top, B, heel, dir) : null, low: g0.L >= 0.9 ? off(p, low, B, heel, dir) : null }
        }
      }
      return f
    }
    const FT = 0.3048
    window.__meter = (dt, on) => {
      n++
      const men = [...R.homePoses, ...R.awayPoses].filter((p) => p.rig?.visible && p.mode !== 'idle').map((p) => [p, false]).concat([R.homeGoaliePose, R.awayGoaliePose].filter((p) => p?.rig?.visible).map((p) => [p, true]))
      const now = []
      for (const [p, goalie] of men) {
        const f = frameOf(p, goalie, dt), id = f.id
        const at = seen(f.root[0], 3, f.root[2]), hi = at && seen(f.root[0], 6, f.root[2]), lo = at && seen(f.root[0], 0.2, f.root[2])
        const size = at ? +(((hi ? hi[1] : 1) - (lo ? lo[1] : -1)) / 2).toFixed(2) : 0
        const h = last.get(id) ?? { hist: [], up: {} }; last.set(id, h)
        h.hist.push(f); if (h.hist.length > 3) h.hist.shift()
        const before = tr.scoreSpikes; tr.feed(f); void before
        if (!on || !size) continue
        now.push([f, size])
        const say = (what, v, more = '') => { if (!h.up[what]) faults.push({ s: +((n - 1) * dt - (window.__meterFrom ?? 0)).toFixed(3), clock: +R.clockPos.toFixed(2), id, size, x: +at[0].toFixed(2), what, v: +v.toFixed(2), why: [f.ctx.ragdoll && 'ragdoll', f.ctx.fight && 'fight', f.ctx.mode !== 'play' && f.ctx.mode, ...f.ctx.clips.filter((c) => !BASES.has(c)), more].filter(Boolean).join(' ') }); h.up[what] = 2 }
        for (const k in h.up) h.up[k] = Math.max(0, h.up[k] - 1)
        if (h.hist.length === 3) {
          const [a, b, c] = h.hist
          for (const j in BONE) { if (!a.local[j] || !b.local[j] || !c.local[j]) continue; const acc = M.secondDiff(a.local[j], b.local[j], c.local[j]) / dt / dt * FT, lim = M.JANK.accel[M.groupOf(j)]; if (acc > lim) say(j, acc / lim) }
          const ra = M.secondDiff(a.root, b.root, c.root) / dt / dt * FT; if (ra > M.JANK.rootAccel) say('body', ra / M.JANK.rootAccel)
          const v0 = Math.hypot(b.root[0] - a.root[0], b.root[2] - a.root[2]) / dt, v1 = Math.hypot(c.root[0] - b.root[0], c.root[2] - b.root[2]) / dt
          h.v = [...(h.v ?? []), v1].slice(-Math.round(0.5 / dt)); void v0
          const was = Math.max(...h.v); if (was > 14 && v1 < was * 0.4) say('stops dead', v1 / was)
          if (c.feet) for (const s of ['L', 'R']) { const A = b.feet[s], B2 = c.feet[s]; if (!A.onIce || !B2.onIce) continue; const vx = (B2.p[0] - A.p[0]) / dt, vz = (B2.p[2] - A.p[2]) / dt, l = Math.hypot(B2.hx, B2.hz) || 1, sk = Math.abs((vx * -B2.hz + vz * B2.hx) / l); if (sk > 6) say('skid ' + s, sk); if (v1 < 1.5 && Math.hypot(vx, vz) > 1.5) say('slides standing', Math.hypot(vx, vz)) }
          if (c.hands) for (const s of ['top', 'low']) if (c.hands[s] !== null && c.hands[s] > M.JANK.handOffFt) say('hand off ' + s, c.hands[s])
        }
      }
      for (let i = 0; i < now.length; i++) for (let k = i + 1; k < now.length; k++) {
        const [a, sa] = now[i], [b] = now[k], d = Math.hypot(a.root[0] - b.root[0], a.root[2] - b.root[2]), key = a.id + b.id, u = last.get('pair' + key) ?? 0
        if (d < 1.15 && !u) faults.push({ s: +((n - 1) * dt - (window.__meterFrom ?? 0)).toFixed(3), clock: +R.clockPos.toFixed(2), id: a.id + '+' + b.id, size: sa, what: 'in each other', v: +d.toFixed(2), why: a.ctx.mode + (a.ctx.ragdoll || b.ctx.ragdoll ? ' ragdoll' : '') })
        last.set('pair' + key, d < 1.15 ? 1 : 0)
        // (a hand inside another man's trunk: nearer the line from hips to chest than a chest is thick)
        if (d < 5) for (const [m, o] of [[a, b], [b, a]]) if (o.trunk && m.hold) m.hold.forEach((q, w) => {
          const [p0, p1] = o.trunk, ax = p1.map((v, ii) => v - p0[ii]), L2 = ax[0] ** 2 + ax[1] ** 2 + ax[2] ** 2 || 1, tt = Math.max(0, Math.min(1.25, ((q[0] - p0[0]) * ax[0] + (q[1] - p0[1]) * ax[1] + (q[2] - p0[2]) * ax[2]) / L2))
          const near = Math.hypot(...q.map((v, ii) => v - p0[ii] - ax[ii] * tt)), kk = 'in' + m.id + o.id + w, was = last.get(kk) ?? 0
          if (near < 0.42 && !was) faults.push({ s: +((n - 1) * dt - (window.__meterFrom ?? 0)).toFixed(3), clock: +R.clockPos.toFixed(2), id: m.id + '>' + o.id, size: sa, x: +(seen(...q)?.[0] ?? 9).toFixed(2), what: 'hand in body', v: +near.toFixed(2), why: m.ctx.mode + ' ' + m.ctx.clips.join(' ') })
          last.set(kk, near < 0.42 ? 1 : 0)
        })
      }
      const q = R.puckMesh.getWorldPosition(new V3()); puck.push([q.x, q.y, q.z]); if (puck.length > 3) puck.shift()
      if (on && puck.length === 3 && R.puckMesh.visible && seen(q.x, q.y, q.z)) { const st = Math.hypot(puck[2][0] - puck[1][0], puck[2][2] - puck[1][2]); if (st > 180 * dt) faults.push({ s: +((n - 1) * dt - (window.__meterFrom ?? 0)).toFixed(3), clock: +R.clockPos.toFixed(2), id: 'puck', size: 0, what: 'jumps', v: +st.toFixed(1), why: 'ft in a frame' }) }
    }
    window.__meterFaults = () => faults
  })
}
