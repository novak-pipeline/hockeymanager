// The Office harness: loads the baked GLB, shows the fixed composed shots, glides on click.
// window.__office exposes the viewer + a deterministic tour for the capture script (shoot.mjs).
import { OfficeViewer, type OfficeManifest, type OfficeLook } from '@render3d/office/officeViewer'
import { buildTour, tourAt, OFFICE_SHOTS, type OfficeShotName } from '@render3d/office/officeGlide'
import { loadArenaArt } from '@render3d/arenaArt'

const q = new URLSearchParams(location.search)
const W = Number(q.get('w') || innerWidth), H = Number(q.get('h') || innerHeight)
const host = document.getElementById('host')!
const hint = document.getElementById('hint')!
const back = document.getElementById('back') as HTMLButtonElement
if (q.get('clean') === '1') document.body.classList.add('clean')

const LABEL: Record<OfficeShotName, string> = {
  hero: 'The office', computer: 'Sit down at the desk', phone: 'Pick up the phone', trophies: 'The trophy wall', door: 'Meeting room', window: 'The building', lounge: 'The lounge',
}
const look: Partial<OfficeLook> = {}
for (const k of ['exposure', 'bake', 'env', 'window', 'bloom', 'vignette', 'specRef', 'ao', 'grade'] as const) if (q.get(k)) look[k] = Number(q.get(k))

// The club's arena through the window (docs/OFFICE-10X-PLAN.md P3): the match renderer's arena, with
// the arena art ($ARENA_LAB/export) through the same bridge the app's preload gives.
// (?view=matte) shows the Phase 1 matte painting instead; ?arenaart=0 the procedural crowd.
const arenaWindow = q.get('view') !== 'matte'
if (arenaWindow && q.get('arenaart') !== '0') {
  const hw = window as unknown as { hockey?: Record<string, unknown> }
  hw.hockey = { ...(hw.hockey ?? {}), arena: { file: async (name: string) => {
    if (!/^[a-z_]{1,24}\.(json|png|jpg)$/.test(name)) return null
    const r = await fetch(`/arena-assets/${name}`)
    return r.ok ? new Uint8Array(await r.arrayBuffer()) : null
  } } }
}
const manifest = (await (await fetch('/office-assets/manifest.json')).json()) as OfficeManifest
const probeUrls: Record<string, string> = {}
for (const id of Object.keys(manifest.probes ?? {})) probeUrls[id] = `/office-assets/probes/${id}.hdr`
const viewer = await OfficeViewer.create(host, {
  glbUrl: '/office-assets/office.glb', envUrl: '/office-assets/office_env.hdr', manifest, probeUrls,
  width: W, height: H, pixelRatio: Number(q.get('pr') || 1), look, preserveDrawingBuffer: true,
  ...(q.get('items') !== '0' ? { itemsUrl: '/office-assets/office_items.glb' } : {}),
  ...(arenaWindow ? { windowArena: { colors: { home: 0x14213d, away: 0xc8102e }, art: await loadArenaArt() } } : {}),
})
if (q.get('banners') === '1') viewer.setRafterBanners([{ kind: 'title', year: 2028 }, { kind: 'title', year: 2031 }, { kind: 'number', number: 19, name: 'Rehak' }])
// ?demo=1 — a sample wall (every model in the kit) so the slot lighting can be judged in the harness
if (q.get('demo') === '1' && viewer.hasSlots()) {
  const colors = { primary: 0x14213d, secondary: 0xe0a526 }
  const demo: Array<[string, string, string, string, string?, string?]> = [
    ['centre', 'cup', 'cup', 'CONTINENTAL CUP · 2027–28 CHAMPIONS', '2027–28'],
    ['trophy_00', 'trophy', 'award', 'MOST VALUABLE PLAYER · TOMAS REHAK · 2027–28', undefined, 'mvp'],
    ['trophy_01', 'shield', 'bestRecord', 'REGULAR SEASON SHIELD · 2027–28'],
    ['trophy_30', 'trophy', 'award', 'BEST GOALTENDER · MATS LINDQVIST · 2028–29', undefined, 'goalie'],
    ['trophy_31', 'trophy', 'award', 'SCORING TITLE · ELI WARD · 2029–30', undefined, 'scoring'],
    ['top_00', 'mask', 'challenge', 'THE GOALIE WHISPERER · 2028–29'],
    ['top_31', 'puckDome', 'challenge', 'DOWN 3–1 · 2029–30'],
    ['shelf_2', 'newspaper', 'recordBroken', 'RECORD · SINGLE-SEASON POINTS · 132'],
    ['top_01', 'photo', 'draftPhoto', 'JONAH OKAFOR · 7TH OVERALL · 2027'],
    ['top_30', 'frame', 'bigTrade', 'TRADE · FEB 28, 2028 · WITH PEG'],
    ['wide', 'stick', 'challenge', 'EVERYBODY EATS · 2028–29'],
    ['case_00', 'puck', 'firstGoal', 'JONAH OKAFOR · FIRST CAREER GOAL · NOV 9, 2027'],
    ['case_01', 'puck', 'milestonePuck', 'TOMAS REHAK · 500TH CAREER POINT · MAR 2, 2028', '500'],
    ['case_02', 'puck', 'milestonePuck', 'MATS LINDQVIST · 25TH CAREER SHUTOUT · JAN 4, 2029', '25'],
    ['case_03', 'puckGold', 'milestonePuck', 'ELI WARD · 1,000TH CAREER GAME · FEB 2, 2030', '1000'],
    ['pennant_0', 'pennant', 'divisionTitle', 'LAKES DIVISION CHAMPIONS · 2027–28'],
    ['pennant_1', 'pennant', 'conferenceTitle', 'EASTERN CONFERENCE CHAMPIONS · 2027–28'],
    ['frame_0', 'frame', 'bigTrade', 'TRADE · FEB 28, 2028 · WITH PEG'],
    ['frame_1', 'photo', 'draftPhoto', 'JONAH OKAFOR · 7TH OVERALL · 2027'],
    ['shelf_1', 'polaroid', 'soulMoment', "TOMAS REHAK · A DAY WITH THE CONTINENTAL CUP"],
    ['shelf_0', 'phone', 'challenge', 'DEADLINE ACE · 2028–29'],
    ['desk_0', 'letter', 'keptPromise', 'A PROMISE KEPT · 2027–28'],
    ['desk_1', 'ringBox', 'cup', 'CONTINENTAL CUP · 2027–28 CHAMPIONS'],
  ]
  // ?pucks=N fills the puck case with N demo pucks instead of the four above (0, 5, 32, 80: the case shows 32)
  const nPucks = q.get('pucks') === null ? -1 : Number(q.get('pucks'))
  const NAMES = ['Rehak', 'Okafor', 'Lindqvist', 'Ward', 'Morrow', 'Strand', 'Kallio', 'Brisebois', 'Vance', 'Ostrom', 'Delorme', 'Haugen']
  const rows = nPucks < 0 ? demo : [
    ...demo.filter(([slot]) => !slot.startsWith('case_')),
    ...Array.from({ length: Math.min(32, nPucks) }, (_, i): [string, string, string, string, string?, string?] => {
      const tier = [100, 500, 1000, 200, 25][i % 5]!
      const stat = ['GOAL', 'POINT', 'GAME', 'GOAL', 'SHUTOUT'][i % 5]!
      const gold = (stat === 'GAME' && tier >= 1000) || (stat === 'POINT' && tier >= 1000)
      return [`case_${String(i).padStart(2, '0')}`, gold ? 'puckGold' : 'puck', 'milestonePuck', `SKATER ${NAMES[i % NAMES.length]!.toUpperCase()} · ${tier.toLocaleString('en-US')}TH CAREER ${stat}`, String(tier)]
    }),
  ]
  // ?nocup=1: a career without a title (the centre niche shows the club's crest board)
  viewer.setClub({ name: 'Granite City Miners', primary: 0x14213d, secondary: 0xe0a526 })
  viewer.setItems(rows.filter(([slot]) => !(q.get('nocup') === '1' && slot === 'centre')).map(([slotId, model, kind, plaque, badge, variant], i) => ({
    id: `demo-${i}`, slotId, model, kind, plaque, card: 'You sent C Eli Ward and a 2028 R1 (GRC) to Port Ellery Gulls for D Jonah Okafor. Dale Morrow made the call.',
    seasonLabel: '2027–28', colors, ...(badge ? { badge } : {}), ...(variant ? { variant } : {}), ...(kind === 'bigTrade' ? { sticker: { gold: true, text: 'won' } } : {}),
  })))
  viewer.setNameplates({ '10': 'HONOURS', '11': 'CHAMPIONS', '13': 'HONOURS', '20': 'THE RECORD BOOK', '21': 'HONOURED', '23': 'THE RECORD BOOK' })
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

// ?kit=<yaw deg>: the item library line-up for the P2 contact sheet (front 0, three-quarter 45, side 90)
const KIT: Array<[string, string, string, string?, string?]> = [
  ['cup', 'cup', 'CONTINENTAL CUP · 2027–28 CHAMPIONS'], ['trophy', 'award', 'MOST VALUABLE PLAYER · TOMAS REHAK · 2027–28', undefined, 'mvp'],
  ['trophy', 'award', 'SCORING TITLE · ELI WARD · 2028–29', undefined, 'scoring'], ['trophy', 'award', 'TOP GOAL SCORER · ELI WARD · 2029–30', undefined, 'goals'],
  ['trophy', 'award', 'BEST PLAYMAKER · JONAH OKAFOR · 2030–31', undefined, 'playmaker'], ['trophy', 'award', 'BEST DEFENCEMAN · JONAH OKAFOR · 2031–32', undefined, 'defence'],
  ['trophy', 'award', 'BEST GOALTENDER · MATS LINDQVIST · 2028–29', undefined, 'goalie'], ['trophy', 'award', 'ROOKIE OF THE YEAR · JONAH OKAFOR · 2027–28', undefined, 'rookie'],
  ['miniTrophy', 'challenge', 'ROOKIE OF THE YEAR, OURS · 2028–29'], ['shield', 'bestRecord', 'REGULAR SEASON SHIELD · 2027–28'],
  ['mask', 'challenge', 'THE GOALIE WHISPERER · 2028–29'], ['puckDome', 'challenge', 'DOWN 3–1 · 2029–30'],
  ['puck', 'milestonePuck', 'TOMAS REHAK · 500TH CAREER POINT · MAR 2, 2028', '500'], ['puckGold', 'milestonePuck', 'ELI WARD · 1,000TH CAREER GAME · FEB 2, 2030', '1000'],
  ['puck', 'firstGoal', 'JONAH OKAFOR · FIRST CAREER GOAL · NOV 9, 2027'], ['ringBox', 'cup', 'CONTINENTAL CUP · 2027–28 CHAMPIONS'],
  ['phone', 'challenge', 'DEADLINE ACE · 2028–29'], ['nameplates', 'challenge', 'QUIET ROOM · 2029–30'], ['stick', 'challenge', 'EVERYBODY EATS · 2028–29'],
]
if (q.get('kit') !== null) {
  viewer.kitLineup(KIT.map(([model, kind, plaque, badge, variant], i) => ({
    id: `kit-${i}`, model, kind, plaque, card: '', seasonLabel: '2027–28', colors: { primary: 0x14213d, secondary: 0xe0a526 },
    ...(badge ? { badge } : {}), ...(variant ? { variant } : {}),
  })), (Number(q.get('kit')) * Math.PI) / 180)
}

viewer.setWhiteboard({
  heading: 'vs Harbour City · Nov 12', forwards: [['Okafor', 'Rehak', 'Ward'], ['Strand', 'Kallio', 'Vance'], ['Haugen', 'Brisebois', 'Delorme'], ['Ostrom', 'Morrow', 'Lind']],
  defence: [['Lindqvist', 'Moreau'], ['Pike', 'Sandberg'], ['Adeyemi', 'Roy']], goalies: ['Lindqvist', 'Barker'],
})

declare global { interface Window { __office?: unknown } }
window.__office = {
  viewer, tour, ready: true,
  /** draw the scripted tour at time t (seconds) — deterministic, for frame capture */
  tourFrame(t: number) { manual = true; viewer.setCamera(tourAt(viewer.shots, tour, t)); viewer.frame(t) },
  shot(name: OfficeShotName) { manual = true; if (q.get('kit') === null) viewer.setShot(name); viewer.frame(0) },
  setLook(p: Partial<OfficeLook>) { viewer.setLook(p) },
  grab(): string { return viewer.renderer.domElement.toDataURL('image/png') },
  /** mean frame time (ms) over n frames at the current shot, GPU work included */
  perf(n = 120): number { manual = true; return viewer.measureFrameMs(n) },
}
