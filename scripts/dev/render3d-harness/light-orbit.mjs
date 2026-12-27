// One lamp circles a skater's head in the match engine: does his face answer the light?
//   node scripts/dev/render3d-harness/light-orbit.mjs <outDir> --v=today:5195: --v=new:5193:skater=new [--n=48] [--man=1]
// Each variant is filmed twice: "arena" (the game's own lights plus the lamp) and "lamp" (the lamp nearly alone). Silent. Writes PNG frames.
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), out = args[0]
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const px = Number(opt('px', 540))
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ executablePath: opt('chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'), headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
for (const a of args.filter((x) => x.startsWith('--v='))) {
  const [name, port, ...x] = a.slice(4).split(':')
  const p = await b.newPage({ viewport: { width: px, height: px } })
  p.on('pageerror', (e) => console.log('ERR', name, String(e).slice(0, 300)))
  await p.goto(`http://localhost:${port}/?hud=0&w=${px}&h=${px}&seed=3&engine=agent&model=owner&kits=1&cam=broadcast&blur=0&style=arenaLights&${x.join(':')}`)
  await p.waitForFunction(() => '__r3d' in window, null, { timeout: 90000 })
  await p.waitForTimeout(4000)
  const r = await p.evaluate(({ n, man }) => {
    const R = window.__r3d, imgs = {}
    R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
    const draw = R.composer.render.bind(R.composer)
    R.play(); R.composer.render = () => {}
    let c = performance.now() + 1000
    R.seekFraction(0.2)
    for (let i = 0; i < 120; i++) { c += 1000 / 60; R.animLoop(c) }
    R.ownerAtlasUp?.flush()
    if (R.lensPass) R.lensPass.enabled = false
    const cam = R.camera, V3 = cam.position.constructor
    const rig = R.homePoses.filter((q) => q.rig.visible && !q.rig.goalie).map((q) => q.rig)[man]
    const B = rig.bones, h = B.head.getWorldPosition(new V3()), f = new V3(0, 0, 1).transformDirection(B.head.matrixWorld)
    const a0 = Math.atan2(f.x, f.z)
    cam.position.set(h.x + Math.sin(a0) * 3.4, h.y + 0.1, h.z + Math.cos(a0) * 3.4); cam.fov = 30
    cam.lookAt(h.x, h.y + 0.05, h.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld()
    const lamp = new R.keyLight.constructor(0xffffff, 3); R.scene.add(lamp, lamp.target); lamp.target.position.copy(h)
    const lights = []; R.scene.traverse((o) => { if (o.isLight && o !== lamp) lights.push([o, o.intensity]) })
    const env = R.scene.environmentIntensity
    const one = new Uint8Array(4), gl = R.renderer.getContext()
    for (const mode of ['arena', 'lamp']) {
      const k = mode === 'arena' ? 1 : 0.06
      for (const [l, i] of lights) l.intensity = i * k
      R.scene.environmentIntensity = env * k
      for (let i = 0; i < n; i++) {
        const t = a0 + (i / n) * Math.PI * 2
        lamp.position.set(h.x + Math.sin(t) * 8, h.y + 2.5, h.z + Math.cos(t) * 8); R.scene.updateMatrixWorld(true)
        draw(1 / 60); imgs[`${mode}-${String(i).padStart(2, '0')}`] = R.renderer.domElement.toDataURL('image/jpeg', 0.93)
      }
    }
    const mats = [rig.mesh.material].flat().map((m) => ({ type: m.type, rough: m.roughness, metal: m.metalness, normal: !!m.normalMap, ns: m.normalScale?.x, envI: m.envMapIntensity, emissive: m.emissive?.getHex(), emI: m.emissiveIntensity, code: String(m.onBeforeCompile).slice(0, 0) }))
    return { imgs, mats, lights: lights.map(([l, i]) => `${l.type} ${i.toFixed(2)}`), env }
  }, { n: Number(opt('n', 48)), man: Number(opt('man', 1)) })
  console.log(name, JSON.stringify(r.mats), r.lights.join(', '), 'env', r.env)
  for (const [k, u] of Object.entries(r.imgs)) writeFileSync(`${out}/${name}-${k}.jpg`, Buffer.from(u.split(',')[1], 'base64'))
  await p.close()
}
await b.close()
