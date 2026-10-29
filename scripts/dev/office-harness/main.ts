// The Office harness: loads the baked GLB, shows the fixed composed shots, glides on click.
// window.__office exposes the viewer + a deterministic tour for the capture script (shoot.mjs).
import { OfficeViewer, type OfficeManifest, type OfficeLook } from '@render3d/office/officeViewer'
import { buildTour, tourAt, OFFICE_SHOTS, type OfficeShotName } from '@render3d/office/officeGlide'

const q = new URLSearchParams(location.search)
const W = Number(q.get('w') || innerWidth), H = Number(q.get('h') || innerHeight)
const host = document.getElementById('host')!
const hint = document.getElementById('hint')!
const back = document.getElementById('back') as HTMLButtonElement
if (q.get('clean') === '1') document.body.classList.add('clean')

const LABEL: Record<OfficeShotName, string> = {
  hero: 'The office', computer: 'Sit down at the desk', phone: 'Pick up the phone', trophies: 'The trophy wall', door: 'Meeting room',
}
const look: Partial<OfficeLook> = {}
for (const k of ['exposure', 'bake', 'env', 'window', 'bloom', 'vignette', 'specRef'] as const) if (q.get(k)) look[k] = Number(q.get(k))

const manifest = (await (await fetch('/office-assets/manifest.json')).json()) as OfficeManifest
const viewer = await OfficeViewer.create(host, {
  glbUrl: '/office-assets/office.glb', envUrl: '/office-assets/office_env.hdr', manifest,
  width: W, height: H, pixelRatio: Number(q.get('pr') || 1), look, preserveDrawingBuffer: true,
})
const start = (q.get('shot') as OfficeShotName | null) ?? 'hero'
viewer.setShot(OFFICE_SHOTS.includes(start) ? start : 'hero')
viewer.ringing = q.get('ring') !== '0'

const tourOrder: OfficeShotName[] = ['hero', 'computer', 'phone', 'trophies', 'door', 'hero']
const tour = buildTour(viewer.shots, tourOrder)
let manual = q.get('manual') === '1'
function loop(): void {
  if (!manual) viewer.frame()
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)

function setHint(): void {
  hint.innerHTML = viewer.shotName === 'hero'
    ? 'Click the <b>computer</b>, the <b>phone</b>, the <b>trophy wall</b> or the <b>door</b>'
    : `${LABEL[viewer.shotName]} · <b>click anywhere</b> to step back`
  back.style.display = viewer.shotName === 'hero' ? 'none' : 'block'
}
setHint()
let busy = false
async function go(name: OfficeShotName): Promise<void> {
  if (busy || name === viewer.shotName) return
  busy = true
  hint.style.opacity = '0'
  await viewer.glideTo(name)
  busy = false
  setHint(); hint.style.opacity = '1'
}
viewer.renderer.domElement.addEventListener('click', (e) => {
  if (viewer.shotName !== 'hero') { void go('hero'); return }
  const h = viewer.pick(e.clientX, e.clientY)
  if (h) void go(h)
})
viewer.renderer.domElement.addEventListener('mousemove', (e) => {
  viewer.renderer.domElement.style.cursor = viewer.shotName !== 'hero' || viewer.pick(e.clientX, e.clientY) ? 'pointer' : 'default'
})
back.addEventListener('click', () => void go('hero'))

declare global { interface Window { __office?: unknown } }
window.__office = {
  viewer, tour, ready: true,
  /** draw the scripted tour at time t (seconds) — deterministic, for frame capture */
  tourFrame(t: number) { manual = true; viewer.setCamera(tourAt(viewer.shots, tour, t)); viewer.frame(t) },
  shot(name: OfficeShotName) { manual = true; viewer.setShot(name); viewer.frame(0) },
  setLook(p: Partial<OfficeLook>) { viewer.setLook(p) },
  grab(): string { return viewer.renderer.domElement.toDataURL('image/png') },
}
