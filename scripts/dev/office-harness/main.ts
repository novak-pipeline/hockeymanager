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
const probeUrls: Record<string, string> = {}
for (const id of Object.keys(manifest.probes ?? {})) probeUrls[id] = `/office-assets/probes/${id}.hdr`
const viewer = await OfficeViewer.create(host, {
  glbUrl: '/office-assets/office.glb', envUrl: '/office-assets/office_env.hdr', manifest, probeUrls,
  width: W, height: H, pixelRatio: Number(q.get('pr') || 1), look, preserveDrawingBuffer: true,
})
// ?demo=1 — a sample wall (every model in the kit) so the slot lighting can be judged in the harness
if (q.get('demo') === '1' && viewer.hasSlots()) {
  const colors = { primary: 0x14213d, secondary: 0xe0a526 }
  const demo: Array<[string, string, string, string, string?]> = [
    ['centre', 'cup', 'cup', 'CONTINENTAL CUP · 2027–28 CHAMPIONS', '2027–28'],
    ['trophy_00', 'trophy', 'award', 'MOST VALUABLE PLAYER · TOMAS REHAK · 2027–28'],
    ['trophy_01', 'shield', 'bestRecord', 'REGULAR SEASON SHIELD · 2027–28'],
    ['trophy_30', 'mask', 'challenge', 'THE GOALIE WHISPERER · 2028–29'],
    ['trophy_31', 'miniTrophy', 'challenge', 'ROOKIE OF THE YEAR, OURS · 2028–29'],
    ['top_00', 'newspaper', 'recordBroken', 'RECORD · SINGLE-SEASON POINTS · 132'],
    ['top_01', 'whiteboard', 'streak', '11 STRAIGHT · 2027–28', '11'],
    ['top_30', 'letterC', 'challenge', "CAPTAIN'S LETTER · 2030–31"],
    ['wide', 'stick', 'challenge', 'EVERYBODY EATS · 2028–29'],
    ['rail_01', 'puck', 'milestonePuck', 'TOMAS REHAK · 500TH CAREER POINT · MAR 2, 2028', '500'],
    ['rail_00', 'puckGold', 'firstGoal', 'JONAH OKAFOR · FIRST CAREER GOAL · NOV 9, 2027'],
    ['rail_02', 'puck', 'milestonePuck', 'MATS LINDQVIST · 25TH CAREER SHUTOUT', '25'],
    ['rail_11', 'puck', 'milestonePuck', 'ELI WARD · 100TH CAREER GOAL', '100'],
    ['pennant_0', 'pennant', 'divisionTitle', 'LAKES DIVISION CHAMPIONS · 2027–28'],
    ['pennant_1', 'pennant', 'conferenceTitle', 'EASTERN CONFERENCE CHAMPIONS · 2027–28'],
    ['frame_0', 'frame', 'bigTrade', 'TRADE · FEB 28, 2028 · WITH PEG'],
    ['frame_1', 'photo', 'draftPhoto', 'JONAH OKAFOR · 7TH OVERALL · 2027'],
    ['shelf_1', 'polaroid', 'soulMoment', "TOMAS REHAK · A DAY WITH THE CONTINENTAL CUP"],
    ['shelf_0', 'phone', 'challenge', 'DEADLINE ACE · 2028–29'],
    ['desk_0', 'letter', 'keptPromise', 'A PROMISE KEPT · 2027–28'],
    ['desk_1', 'ringBox', 'cup', 'CONTINENTAL CUP · 2027–28 CHAMPIONS'],
  ]
  viewer.setItems(demo.map(([slotId, model, kind, plaque, badge], i) => ({
    id: `demo-${i}`, slotId, model, kind, plaque, card: 'You sent C Eli Ward and a 2028 R1 (GRC) to Port Ellery Gulls for D Jonah Okafor. Dale Morrow made the call.',
    seasonLabel: '2027–28', colors, ...(badge ? { badge } : {}), ...(kind === 'bigTrade' ? { sticker: { gold: true, text: 'won' } } : {}),
  })))
  viewer.setNameplates({ '00': 'MILESTONES', '01': 'MILESTONES', '10': 'HONOURS', '11': 'CHAMPIONS', '13': 'HONOURS', '20': 'THE RECORD BOOK', '21': 'HONOURED', '23': 'THE RECORD BOOK' })
  viewer.setDynasty(q.get('dynasty') === '1')
}
if (q.get('boxes')) viewer.setBoxes(Number(q.get('boxes')))
if (q.get('offday') === '1') viewer.setWindowLevel(0.45)
if (q.get('door') === '1') viewer.setDoorGlow(true)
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
