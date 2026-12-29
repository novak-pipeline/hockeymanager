// Invented men with the faces of their portraits, in the real match under the real lamps (manFace.ts, scripts/faces/fit.py). Silent.
//   R3D_PORT=5193 node scripts/dev/render3d-harness/man-faces.mjs <outDir> <headsDir> <who,who,...> [--shots=front,quarter,side,bare,barequarter,play,wide] [--px=900] [--turn=24 (frames of a lamp going round each)] [--style=arenaLights] [--plain=1 (faces off)]
// Writes <who>-<shot>.png. `bare` = without helmet and visor (the head and hair the Cup scenes give him, cup/heads.ts); `play` = as the close camera has him; `wide` = from where the broadcast camera stands.
// --looks=brown/long/full,red/short/none,... = a real man's hair, cut and beard in words (looks.json) on the general head, one a name in the list; --tones=0,2,... his skin; --soft=1 = drawn by the processor, no graphics card (slow).
// `mask` = the goalie's own rig in his mask; `celly` = after a goal, without helmet (goes last: it moves the game on). --turn writes <who>-turn-NN.jpg.
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), [out, heads, list] = args, who = list.split(',')
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const px = Number(opt('px', 900)), shots = opt('shots', 'front,quarter,side,bare,barequarter').split(','), base = '/@fs/' + resolve(heads).replace(/\\/g, '/')
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ executablePath: opt('chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'), headless: true, args: opt('soft', '') ? ['--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: px, height: px } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 400)))
p.on('console', (m) => (m.type() === 'error' || /no face|not loaded|Shader|unavailable/.test(m.text())) && console.log(m.text().slice(0, 900)))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5193}/?hud=0&w=${px}&h=${px}&seed=${opt('seed', 3)}&engine=agent&model=owner&kits=1&cam=broadcast&blur=0&style=${opt('style', 'tvBroadcast')}`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 600000 })
await p.waitForTimeout(4000)
await p.exposeFunction('keep', (n, u) => writeFileSync(`${out}/${n}.png`, Buffer.from(u.split(',')[1], 'base64')))
p.setDefaultTimeout(0)
const words = opt('looks', '') ? opt('looks').split(',').map((l) => { const [hair, cut, beard] = l.split('/'); return { hair, cut, beard } }) : null, tones = opt('tones', '') ? opt('tones').split(',').map(Number) : null
await p.evaluate(async ({ src, who, base, shots, at, plain, turn, words, tones, neutral, away, playAz }) => {
  const R = window.__r3d
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  const draw = R.composer.render.bind(R.composer)
  R.play(); R.composer.render = () => {}
  let c = performance.now() + 1000
  R.seekFraction(at)
  for (let i = 0; i < 120; i++) { c += 1000 / 60; R.animLoop(c) }
  R.ownerAtlasUp?.flush(); if (R.lensPass) R.lensPass.enabled = false
  const { Heads } = await import(src + '/cup/heads.ts')
  let heads = new Heads([0x111111])
  const bare = (r, w, on) => { heads.end(); heads = new Heads([0x111111]); heads.wear(r, w, { helmet: on ? 'off' : 'on', smile: 0 }) }
  const cam = R.camera, V3 = cam.position.constructor, up = new V3(0, 1, 0)
  const men = (away ? R.awayPoses : R.homePoses).filter((q) => q.rig.visible && !q.rig.goalie), home = men[1]
  const { loadManFace, putFace } = await import(src + '/manFace.ts')
  const { putLook } = await import(src + '/manHair.ts')
  const rig = home.rig, gear = rig.mesh.material[1], B = rig.bones
  const chest = new V3(0, 0, 1).transformDirection(B.chest.matrixWorld); chest.y = 0; chest.normalize(); const a0 = Math.atan2(chest.x, chest.z)
  const ahead = () => new V3(0, 0, 1).transformDirection(B.head.matrixWorld)
  { const f = ahead(), y = Math.atan2(f.x, f.z) - a0; R.turnBone(B.neck, up, -Math.atan2(Math.sin(y), Math.cos(y)) * 0.45); R.turnBone(B.head, up, -Math.atan2(Math.sin(y), Math.cos(y)) * 0.55); R.scene.updateMatrixWorld(true)
    const g = ahead(), across = new V3().crossVectors(up, new V3(g.x, 0, g.z)).normalize(), p0 = Math.asin(Math.max(-1, Math.min(1, g.y))); R.turnBone(B.neck, across, p0 * 0.45); R.turnBone(B.head, across, p0 * 0.55); R.scene.updateMatrixWorld(true) }
  const tv = cam.position.clone(), tvFov = cam.fov, keeper = R.allPoses().filter((q) => q.rig.goalie && q.rig.visible && q.playerId)[0]
  const looks = { front: [8, 3.6, 0.1], quarter: [42, 3.6, 0.1], side: [88, 3.6, 0.1], back: [135, 3.6, 0.1], bareback: [135, 3.6, 0.1], bare: [8, 3.6, 0.1], barequarter: [42, 3.6, 0.1], bareside: [88, 3.6, 0.1], play: [Number(playAz), 9, 0.6], line: [14, 5.2, 0.1], wide: null, mask: [14, 4.2, 0.1] }
  for (const [k, w] of who.entries()) {
    const face = plain || words ? null : await loadManFace(`${base}/${w}`), tone = tones?.[k] ?? face?.tone ?? 2
    if (words) putLook(gear, words[k])
    for (const s of shots) {
      if (s === 'celly') continue
      if (s === 'mask') {
        const g = keeper.rig, f = new V3(0, 0, 1).transformDirection(g.bones.head.matrixWorld), t = g.bones.head.getWorldPosition(new V3()), a = Math.atan2(f.x, f.z) + looks.mask[0] * Math.PI / 180, d = looks.mask[1]
        for (const m of [g.mesh.material].flat()) putFace(m, face)
        g.mesh.visible = true // (out of the match camera's sight he is not drawn)
        g.setSkinTone(tone); cam.position.set(t.x + Math.sin(a) * d, t.y + 0.1, t.z + Math.cos(a) * d); cam.fov = 26; cam.lookAt(t.x, t.y + 0.12, t.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); R.scene.updateMatrixWorld(true)
        draw(1 / 60); draw(1 / 60); await window.keep(`${w}-mask`, R.renderer.domElement.toDataURL('image/png')); continue
      }
      const no = s.startsWith('bare') || s === 'line'
      rig.setSkinTone(tone); putFace(gear, face); bare(rig, w, no)
      const t = B.head.getWorldPosition(new V3())
      if (s === 'wide') { cam.position.copy(tv); cam.fov = tvFov } else { const [az, d, h] = looks[s], a = a0 + az * Math.PI / 180; cam.position.set(t.x + Math.sin(a) * d, t.y + h, t.z + Math.cos(a) * d); cam.fov = 26 }
      cam.lookAt(t.x, t.y + 0.12, t.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); R.scene.updateMatrixWorld(true)
      if (neutral) {
        // (even white light and nothing done to the picture: his skin's own colour, to hold against the portrait's)
        const was = []; R.scene.traverse((o) => { if (o.isLight) { was.push([o, o.intensity]); o.intensity = 0 } })
        const h = R.hemiLight, c0 = h.color.clone(), c1 = h.groundColor.clone(), env = R.scene.environmentIntensity, tm = R.renderer.toneMapping; h.color.set(0xffffff); h.groundColor.set(0xffffff); h.intensity = 3.1; R.scene.environmentIntensity = 0; R.renderer.toneMapping = 0
        R.renderer.setRenderTarget(null); R.renderer.render(R.scene, cam); await window.keep(`${w}-${s}`, R.renderer.domElement.toDataURL('image/png'))
        h.color.copy(c0); h.groundColor.copy(c1); for (const [l, i] of was) l.intensity = i; R.scene.environmentIntensity = env; R.renderer.toneMapping = tm; continue
      }
      draw(1 / 60); draw(1 / 60)
      await window.keep(`${w}-${s}`, R.renderer.domElement.toDataURL('image/png'))
    }
    if (turn) {
      // one lamp round his head, the building's own lights low
      const t = B.head.getWorldPosition(new V3()), a = a0 + 14 * Math.PI / 180, lamp = new R.keyLight.constructor(0xffffff, 3.2), lights = [], env = R.scene.environmentIntensity
      R.scene.traverse((o) => { if (o.isLight) lights.push([o, o.intensity]) }); R.scene.add(lamp, lamp.target); lamp.target.position.copy(t)
      for (const [l, i] of lights) l.intensity = i * 0.3
      R.scene.environmentIntensity = env * 0.45; rig.setSkinTone(tone); putFace(gear, face); bare(rig, w, true)
      cam.position.set(t.x + Math.sin(a) * 3.6, t.y + 0.1, t.z + Math.cos(a) * 3.6); cam.fov = 26; cam.lookAt(t.x, t.y + 0.12, t.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld()
      for (let i = 0; i < turn; i++) {
        const q = a + (i / turn) * Math.PI * 2; lamp.position.set(t.x + Math.sin(q) * 8, t.y + 2.5, t.z + Math.cos(q) * 8); R.scene.updateMatrixWorld(true)
        draw(1 / 60); await window.keep(`${w}-turn-${String(i).padStart(3, '0')}`, R.renderer.domElement.toDataURL('image/png'))
      }
      R.scene.remove(lamp, lamp.target); for (const [l, i] of lights) l.intensity = i
      R.scene.environmentIntensity = env
    }
  }
  if (!shots.includes('celly')) return
  // after a goal, in his arms-up moment, his helmet off
  const step = () => { c += 1000 / 60; R.animLoop(c) }, gt = R.benchGoals[0].t
  R.setCamera('broadcast'); R.seekFraction(Math.max(0, gt - 2) / window.__duration); R.setSpeed(1); R.play()
  for (let i = 0; i < 600 && !(R.goalSeq && R.gather); i++) step()
  if (!R.gather) return console.log('no face: no goal to celebrate')
  const ice = () => [...R.homePoses, ...R.awayPoses].find((q) => q.rig.visible && q.mode === 'play' && q.playerId === R.gather?.scorer)
  // the moment and the side from which no arm, his or a team-mate's, stands before his face
  const best = () => {
    const man = ice(); if (!man) return null
    const at = (p, n) => p.rig.bones[n].getWorldPosition(new V3()), t = at(man, 'head'), f = new V3(0, 0, 1).transformDirection(man.rig.bones.head.matrixWorld), a0 = Math.atan2(f.x, f.z), pts = []
    for (const p of [...R.homePoses, ...R.awayPoses]) if (p.rig.visible && p.mode === 'play') {
      for (const q of ['L', 'R']) { const j = ['upperarm_', 'forearm_', 'hand_'].map((n) => at(p, n + q)); for (let k = 0; k <= 1.3; k += 0.15) pts.push(j[0].clone().lerp(j[1], Math.min(k, 1)), j[1].clone().lerp(j[2], k)) }
      if (p !== man) pts.push(at(p, 'head'), at(p, 'chest'))
    }
    let top = null
    for (let q = -0.8; q <= 0.8; q += 0.1) {
      const a = a0 + q, eye = new V3(t.x + Math.sin(a) * 7.5, t.y + 0.2, t.z + Math.cos(a) * 7.5), to = t.clone().sub(eye).normalize(); let m = 9
      for (const p of pts) { const w = p.clone().sub(eye), k = w.dot(to); if (k > 0 && k < 7.4) m = Math.min(m, w.addScaledVector(to, -k).length()) }
      const score = Math.min(m, 0.95) - Math.abs(q) * 0.15; if (!top || score > top.score) top = { score, a, t: R.goalSeq.t }
    }
    return top
  }
  let pick = null
  while (R.goalSeq && R.gather && R.goalSeq.t < 1.5) step()
  for (let i = 0; i < 200 && R.goalSeq && R.gather; i++) { step(); if (i % 6) continue; const q = best(); if (q && (!pick || q.score > pick.score)) pick = q }
  R.seekFraction(Math.max(0, gt - 2) / window.__duration); R.play()
  for (let i = 0; i < 900 && !(R.goalSeq && R.gather && R.goalSeq.t >= pick.t - 1e-3); i++) step()
  const man = ice(), g = man.rig, dress = g.mesh.material[1]
  if (R.lensPass) R.lensPass.enabled = false
  const t = g.bones.head.getWorldPosition(new V3()), a = best().a
  cam.position.set(t.x + Math.sin(a) * 7.5, t.y + 0.2, t.z + Math.cos(a) * 7.5); cam.fov = 30; cam.lookAt(t.x, t.y - 0.35, t.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld()
  for (const w of who) { const face = plain ? null : await loadManFace(`${base}/${w}`); g.setSkinTone(face?.tone ?? 2); putFace(dress, face); bare(g, w, true); R.scene.updateMatrixWorld(true); draw(1 / 60); draw(1 / 60); await window.keep(`${w}-celly`, R.renderer.domElement.toDataURL('image/png')) }
}, { src: '/@fs/' + resolve('src/render3d').replace(/\\/g, '/'), who, base, shots, at: Number(opt('at', 0.2)), plain: !!opt('plain', ''), turn: Number(opt('turn', 0)), words, tones, neutral: !!opt('neutral', ''), away: opt('side', '') === 'away', playAz: opt('az', 28) })
await b.close()
