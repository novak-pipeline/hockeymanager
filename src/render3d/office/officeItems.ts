// The Office — the item kit for collectibles (docs/THE-OFFICE.md §2, docs/OFFICE-10X-PLAN.md P2).
//
// Items are NOT in the bake. The solid ones (trophies, the cup, pucks on their stands, the stick in its
// shadow box, the mask, the case) come from the item library built in Blender
// (scripts/blender/office/build_items.py → office_items.glb); paperwork, photos and pennants are drawn
// here. Either way the engraving and the paperwork are written at runtime from the facts the career
// stored (plaque text, numbers, team colours), so they always read the real career. Without the
// library (an older art build) the procedural fallbacks below are used. Every builder returns a Group whose origin is the slot's base point (or, for wall
// mounts, its centre), facing +X, +Y up, in metres. The viewer rotates it to the slot's yaw and
// lights it with that slot's baked light probe (envMap), plus a soft contact shadow.
import * as THREE from 'three'
import { CUP, theCup } from '../cup/props'
import { deep, drawSweater } from './officeBoards'

export interface ItemSpec {
  id: string
  model: string
  kind: string
  plaque: string
  badge?: string
  /** card text, for paperwork content (trimmed) */
  card: string
  seasonLabel: string
  colors?: { primary: number; secondary: number }
  sticker?: { gold: boolean; text: string }
  /** slot mount: stand | lean | wall | hang | flat | floor */
  mount: string
  /** slot box (Blender x/y/z extents → depth, width, height) */
  size: [number, number, number]
  /** model variant (award family: 'mvp', 'scoring', 'goals', 'playmaker', 'defence', 'goalie', 'rookie') */
  variant?: string
}

/* ───────────────────── the item library (office_items.glb) ───────────────────── */

/** Library roots by name ('trophy_mvp', 'puck_stand', 'case_bay', …). */
export type ItemLibrary = Map<string, THREE.Object3D>

/** Index a loaded office_items.glb scene. Each root sits at the origin, facing +X. */
export function itemLibrary(scene: THREE.Object3D): ItemLibrary {
  const lib: ItemLibrary = new Map()
  for (const c of scene.children) {
    c.position.set(0, 0, 0)
    c.rotation.set(0, 0, 0)
    c.updateMatrix()
    lib.set(c.name, c)
  }
  return lib
}

/** Which library root draws a spec (null = drawn procedurally). */
export function libraryName(spec: Pick<ItemSpec, 'model' | 'variant'>): string | null {
  switch (spec.model) {
    case 'puck': return 'puck_stand'
    case 'puckGold': return 'puck_stand_gold'
    case 'puckDome': return 'puck_dome'
    case 'cup': return 'cup'
    case 'trophy': return `trophy_${spec.variant ?? 'mvp'}`
    case 'miniTrophy': return 'mini_trophy'
    case 'shield': return 'shield'
    case 'stick': return 'stick_case'
    case 'mask': return 'mask'
    case 'ringBox': return 'ring_box'
    case 'phone': return 'phone'
    case 'nameplates': return 'nameplates'
    default: return null
  }
}

/** Two engraved lines on a brass plate whose canvas matches the plate's own aspect. */
export function engravedPlate(text: string, aspect: number): THREE.CanvasTexture {
  const W = 1024
  const H = Math.max(64, Math.min(512, Math.round(W / Math.max(1, aspect))))
  const parts = text.split(' · ')
  const lines = parts.length > 1 ? [parts[0]!, parts.slice(1).join(' · ')] : [text]
  const t = canvasTex(W, H, (g) => {
    const grd = g.createLinearGradient(0, 0, 0, H)
    grd.addColorStop(0, '#d9b26c'); grd.addColorStop(0.55, '#bc914d'); grd.addColorStop(1, '#a57d3e')
    g.fillStyle = grd; g.fillRect(0, 0, W, H)
    // a thin bevel line just inside the edge
    g.strokeStyle = 'rgba(70,48,18,0.55)'; g.lineWidth = Math.max(2, H * 0.04)
    g.strokeRect(H * 0.08, H * 0.08, W - H * 0.16, H - H * 0.16)
    g.fillStyle = '#2b1d0b'; g.textAlign = 'center'; g.textBaseline = 'middle'
    const n = lines.length
    lines.forEach((l, i) => {
      const px = fitText(g, l, (p) => `${i === 0 ? 700 : 500} ${p}px ${ENGRAVE}`, W * 0.88, H * (n > 1 ? 0.32 : 0.5))
      g.font = `${i === 0 ? 700 : 500} ${px}px ${ENGRAVE}`
      g.fillText(l, W / 2, H * (n > 1 ? (i === 0 ? 0.36 : 0.7) : 0.52))
    })
  })
  t.flipY = false // the GLB plates carry glTF UVs
  return t
}

/** A puck's printed face: the number, what it counts, whose. */
function puckFaceTexture(spec: ItemSpec, gold: boolean): THREE.CanvasTexture {
  const t = canvasTex(256, 256, (g) => {
    g.fillStyle = '#0b0b0c'; g.fillRect(0, 0, 256, 256)
    const ink = gold ? '#e6b54a' : '#efeee8'
    const first = spec.kind === 'firstGoal'
    // the game-7 puck (Down 3–1): the game, not a count
    const seven = spec.kind === 'challenge'
    const big = first ? '1ST' : seven ? 'G7' : (spec.badge ?? '')
    const stat = first ? 'GOAL' : seven ? 'DOWN 3–1' : (/CAREER ([A-Z]+)/.exec(spec.plaque)?.[1] ?? '').replace(/^(GOAL|POINT|GAME|SHUTOUT)$/, '$1S')
    const name = seven ? spec.seasonLabel : (spec.plaque.split(' · ')[0] ?? '').split(' ').pop() ?? ''
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.strokeStyle = ink; g.lineWidth = 4; g.beginPath(); g.arc(128, 128, 116, 0, Math.PI * 2); g.stroke()
    g.fillStyle = ink
    fitText(g, big, (px) => `800 ${px}px ${ENGRAVE}`, 170, 92)
    g.fillText(big, 128, 126)
    fitText(g, stat, (px) => `700 ${px}px ${ENGRAVE}`, 150, 30)
    g.fillText(stat, 128, 186)
    fitText(g, name, (px) => `600 ${px}px ${ENGRAVE}`, 150, 26)
    g.fillText(name, 128, 66)
  })
  t.flipY = false
  return t
}

/**
 * Case and dome glass: black, nearly clear, so what is behind it keeps its colour and the pane only
 * shows as a faint darkening and a reflection (a white tint read as frosted).
 */
export function clearGlass(mat: THREE.MeshStandardMaterial): void {
  mat.color.setRGB(0, 0, 0)
  mat.transparent = true
  mat.opacity = 0.14
  mat.depthWrite = false
  mat.roughness = 0.03
  mat.metalness = 0
  mat.envMapIntensity = 1.2
}

/**
 * An engraved medallion: crossed sticks over a puck in the middle, the honour round the top, the season
 * round the bottom, a double ring. Drawn as engraving on polished metal (dark cuts, bright lands).
 */
function emblemTexture(spec: ItemSpec, gold: boolean): THREE.CanvasTexture {
  const S = 512
  const t = canvasTex(S, S, (g) => {
    const base = gold ? ['#f6d488', '#c9973f', '#8f6524'] : ['#f4f5f7', '#c3c6cc', '#8b8f97']
    const grd = g.createRadialGradient(S * 0.4, S * 0.35, S * 0.05, S / 2, S / 2, S * 0.55)
    grd.addColorStop(0, base[0]!); grd.addColorStop(0.6, base[1]!); grd.addColorStop(1, base[2]!)
    g.fillStyle = grd; g.fillRect(0, 0, S, S)
    const cut = gold ? '#5a3c10' : '#3a3d44'
    g.strokeStyle = cut; g.fillStyle = cut
    g.lineWidth = 6; g.beginPath(); g.arc(S / 2, S / 2, S * 0.46, 0, Math.PI * 2); g.stroke()
    g.lineWidth = 3; g.beginPath(); g.arc(S / 2, S / 2, S * 0.33, 0, Math.PI * 2); g.stroke()
    // crossed sticks (shafts as engraved outlines, blades turned out at the bottom)
    g.save(); g.translate(S / 2, S / 2)
    for (const sgn of [-1, 1]) {
      g.save(); g.rotate(sgn * 0.62)
      g.lineWidth = 5
      g.strokeRect(-9, -S * 0.27, 18, S * 0.46)
      g.beginPath(); g.moveTo(-9, S * 0.19); g.quadraticCurveTo(-9, S * 0.25, sgn * 46 - 9, S * 0.25); g.lineTo(sgn * 50 + 9 * sgn, S * 0.19); g.lineTo(9, S * 0.19); g.stroke()
      g.restore()
    }
    // the puck where they cross
    g.fillStyle = cut; g.beginPath(); g.ellipse(0, 6, 40, 15, 0, 0, Math.PI * 2); g.fill()
    g.fillRect(-40, -6, 80, 12); g.beginPath(); g.ellipse(0, -6, 40, 15, 0, 0, Math.PI * 2); g.fillStyle = gold ? '#b8862f' : '#9da1a9'; g.fill()
    g.restore()
    // the honour on the top arc, the season on the bottom arc
    const title = (spec.plaque.split(' · ')[0] ?? '').toUpperCase()
    const arcText = (text: string, r: number, top: boolean, px: number): void => {
      g.font = `700 ${px}px ${ENGRAVE}`
      g.fillStyle = cut
      const w = g.measureText(text).width
      const span = Math.min(Math.PI * 0.95, w / r)
      let a = top ? -Math.PI / 2 - span / 2 : Math.PI / 2 + span / 2
      for (const ch of text) {
        const cw = g.measureText(ch).width / r
        g.save()
        g.translate(S / 2 + Math.cos(a + (top ? cw / 2 : -cw / 2)) * r, S / 2 + Math.sin(a + (top ? cw / 2 : -cw / 2)) * r)
        g.rotate(a + (top ? cw / 2 : -cw / 2) + (top ? Math.PI / 2 : -Math.PI / 2))
        g.textAlign = 'center'; g.textBaseline = 'middle'
        g.fillText(ch, 0, 0)
        g.restore()
        a += top ? cw : -cw
      }
    }
    let px = 40
    g.font = `700 ${px}px ${ENGRAVE}`
    while (g.measureText(title).width > Math.PI * 0.95 * S * 0.395 && px > 18) { px -= 2; g.font = `700 ${px}px ${ENGRAVE}` }
    arcText(title, S * 0.395, true, px)
    arcText(spec.seasonLabel, S * 0.395, false, 38)
  })
  t.flipY = false
  return t
}

/**
 * The stick's shaft graphics (u round the shaft, v from the butt to the hosel): matte carbon with a
 * fine weave, the club's colour in a band under the knob and at the hosel, and the room's signatures in
 * silver marker on the face that looks into the room (u = 0.5).
 */
function shaftTexture(spec: ItemSpec): THREE.CanvasTexture {
  const W = 256, H = 2048
  const t = canvasTex(W, H, (g) => {
    g.fillStyle = '#141518'; g.fillRect(0, 0, W, H)
    g.strokeStyle = 'rgba(255,255,255,0.035)'; g.lineWidth = 1
    for (let y = -W; y < H; y += 6) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y + W); g.stroke() }
    const p = hex(spec.colors?.primary ?? 0x14213d), sc = hex(spec.colors?.secondary ?? 0xe0a526)
    for (const [y0, h] of [[0.15, 0.05], [0.9, 0.06]] as const) {
      g.fillStyle = p; g.fillRect(0, y0 * H, W, h * H)
      g.fillStyle = sc; g.fillRect(0, (y0 + h) * H - 10, W, 10)
    }
    // signatures: a handful of short silver-marker autographs on the room-facing face (u = 0.5), each
    // written along the shaft (v), small enough to read as names, not as one long line
    g.strokeStyle = 'rgba(214,218,226,0.85)'; g.lineWidth = 2; g.lineCap = 'round'
    let seed = 17
    const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    for (let k = 0; k < 7; k++) {
      const y0 = H * (0.3 + k * 0.075), len = H * (0.04 + rnd() * 0.025)
      const xc = W * (0.46 + (rnd() - 0.5) * 0.06)
      g.beginPath(); g.moveTo(xc, y0)
      const steps = 9
      for (let i = 1; i <= steps; i++) {
        const y = y0 + (len * i) / steps
        const x = xc + Math.sin(i * 1.9 + k) * W * 0.035 * (0.6 + rnd() * 0.6)
        g.quadraticCurveTo(xc + (rnd() - 0.5) * W * 0.08, y - len / steps / 2, x, y)
      }
      g.stroke()
    }
  })
  t.flipY = false
  t.anisotropy = 8
  return t
}

/** Clone a library model for one item: own materials (each slot lights its own), the career's text. */
function fromLibrary(spec: ItemSpec, lib: ItemLibrary): THREE.Group | null {
  const name = libraryName(spec)
  const src = name ? lib.get(name) : undefined
  if (!src) return null
  const g = new THREE.Group()
  const c = src.clone(true)
  c.position.set(0, 0, 0)
  const gold = spec.model === 'puckGold' || spec.model === 'puckDome'
  c.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const mat = (m.material as THREE.MeshStandardMaterial).clone()
    if (/plate$/.test(m.name)) {
      m.geometry.computeBoundingBox()
      const b = m.geometry.boundingBox!
      const d = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z].sort((x, y) => y - x)
      m.material = new THREE.MeshStandardMaterial({ map: engravedPlate(spec.plaque, d[0]! / Math.max(1e-4, d[1]!)), metalness: 0.8, roughness: 0.32 })
      return
    }
    if (/face$/.test(m.name)) {
      m.material = new THREE.MeshStandardMaterial({ map: puckFaceTexture(spec, gold), roughness: 0.55 })
      return
    }
    if (/emblem$/.test(m.name)) {
      const goldMetal = /gold/.test(mat.name)
      m.material = new THREE.MeshStandardMaterial({ map: emblemTexture(spec, goldMetal), metalness: 0.85, roughness: 0.28 })
      return
    }
    if (/stickrootstick$/.test(m.name)) {
      m.material = new THREE.MeshStandardMaterial({ map: shaftTexture(spec), roughness: 0.38, metalness: 0.05 })
      return
    }
    if (/^glass/.test(mat.name)) clearGlass(mat)
    // the masks are painted in the club's colours: the shell in the primary, the crown stripe in the secondary
    // (startsWith: Blender suffixes a second import of the same name, 'item_mask_paint.001')
    if (mat.name.startsWith('item_mask_paint') && spec.colors) mat.color.setHex(spec.colors.primary).convertSRGBToLinear()
    if (mat.name.startsWith('item_mask_accent') && spec.colors) mat.color.setHex(spec.colors.secondary).convertSRGBToLinear()
    // the modelled mask (CC BY, one shell material): the club's secondary, or its primary lifted toward
    // white when the secondary is too dark to read in a navy niche
    if (mat.name.startsWith('item_mask_shell') && spec.colors) {
      const c = new THREE.Color().setHex(spec.colors.secondary)
      if (c.getHSL({ h: 0, s: 0, l: 0 }).l < 0.35) c.setHex(spec.colors.primary).lerp(new THREE.Color(0xffffff), 0.55)
      mat.color.copy(c).convertSRGBToLinear()
      mat.roughness = Math.min(mat.roughness, 0.3)
    }
    m.material = mat
  })
  g.add(c)
  return g
}

const hex = (n: number): string => `#${(n >>> 0).toString(16).padStart(6, '0').slice(-6)}`
const FONT = 'Inter, "Segoe UI", Arial, sans-serif'
const ENGRAVE = 'Bahnschrift, "DIN Alternate", Inter, Arial, sans-serif'
const MARKER = '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive'

/* ───────────────────── materials (lit by the slot probe the viewer assigns) ───────────────────── */

export interface Kit {
  walnut: THREE.MeshStandardMaterial
  blackFrame: THREE.MeshStandardMaterial
  brass: THREE.MeshStandardMaterial
  gold: THREE.MeshStandardMaterial
  silver: THREE.MeshStandardMaterial
  rubber: THREE.MeshStandardMaterial
  acrylic: THREE.MeshPhysicalMaterial
  plinth: THREE.MeshStandardMaterial
  paper: THREE.MeshStandardMaterial
  cardboard: THREE.MeshStandardMaterial
  alu: THREE.MeshStandardMaterial
}

export function makeKit(): Kit {
  return {
    walnut: new THREE.MeshStandardMaterial({ color: 0x3a2516, roughness: 0.42, metalness: 0 }),
    blackFrame: new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.45, metalness: 0.1 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc89b55, roughness: 0.32, metalness: 1 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xf2c04d, roughness: 0.2, metalness: 1 }),
    silver: new THREE.MeshStandardMaterial({ color: 0xd8dade, roughness: 0.16, metalness: 1 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.62, metalness: 0 }),
    acrylic: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.14, depthWrite: false, ior: 1.49 }),
    plinth: new THREE.MeshStandardMaterial({ color: 0x0d0d0e, roughness: 0.35, metalness: 0.2 }),
    paper: new THREE.MeshStandardMaterial({ color: 0xece8de, roughness: 0.85, metalness: 0 }),
    cardboard: new THREE.MeshStandardMaterial({ color: 0x9b7a52, roughness: 0.9, metalness: 0 }),
    alu: new THREE.MeshStandardMaterial({ color: 0xb9bcc2, roughness: 0.35, metalness: 1 }),
  }
}

/* ───────────────────── canvas art ───────────────────── */

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d')!
  draw(g)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

/** Wrap text into lines that fit `maxW`. */
function wrap(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = []
  let line = ''
  for (const w of text.split(/\s+/)) {
    const next = line ? `${line} ${w}` : w
    if (g.measureText(next).width > maxW && line) { out.push(line); line = w } else line = next
  }
  if (line) out.push(line)
  return out
}

function fitText(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, maxW: number, px: number): number {
  let s = px
  g.font = font(s)
  // a line's width goes with its size: step straight to just above the size that fits, then down as before
  const w = g.measureText(text).width
  if (w > maxW) { s = Math.max(Math.min(s, 10), s - 2 * Math.max(0, Math.floor((s * (1 - maxW / w)) / 2) - 2)); g.font = font(s) }
  while (g.measureText(text).width > maxW && s > 8) { s -= 2; g.font = font(s) }
  return s
}

/** Brass plate engraving. */
export function plateTexture(text: string, w = 512, h = 96): THREE.CanvasTexture {
  return canvasTex(w, h, (g) => {
    const grd = g.createLinearGradient(0, 0, 0, h)
    grd.addColorStop(0, '#d6ae69'); grd.addColorStop(0.5, '#b98f4c'); grd.addColorStop(1, '#a07a3c')
    g.fillStyle = grd; g.fillRect(0, 0, w, h)
    g.fillStyle = '#2c1f0e'
    g.textAlign = 'center'; g.textBaseline = 'middle'
    fitText(g, text, (px) => `600 ${px}px ${ENGRAVE}`, w * 0.92, h * 0.42)
    g.fillText(text, w / 2, h / 2 + 2)
  })
}

const paperBg = (g: CanvasRenderingContext2D, w: number, h: number, tone = '#f1ede3'): void => {
  g.fillStyle = tone; g.fillRect(0, 0, w, h)
  g.fillStyle = 'rgba(120,100,70,0.05)'
  for (let i = 0; i < 40; i++) g.fillRect((i * 97) % w, (i * 53) % h, 60, 1)
}

/** Paperwork for frames: plaque as the heading, the card as the body. */
function documentTexture(spec: ItemSpec, style: 'sheet' | 'news' | 'blueprint' | 'letter' | 'lineup' | 'record'): THREE.CanvasTexture {
  const W = 768, H = 1000
  return canvasTex(W, H, (g) => {
    const accent = hex(spec.colors?.primary ?? 0x14213d)
    if (style === 'blueprint') { g.fillStyle = '#1d4f8a'; g.fillRect(0, 0, W, H); g.strokeStyle = 'rgba(255,255,255,0.18)'; for (let x = 0; x < W; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke() } for (let y = 0; y < H; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke() } }
    else paperBg(g, W, H, style === 'news' ? '#ebe6d6' : '#f3efe5')
    const ink = style === 'blueprint' ? '#f2f6ff' : '#1d1b18'
    g.fillStyle = ink
    g.textAlign = 'left'; g.textBaseline = 'top'
    let y = 60
    if (style === 'news') {
      g.textAlign = 'center'
      fitText(g, 'THE EVENING STANDARD', (px) => `700 ${px}px Georgia, serif`, W - 80, 64)
      g.fillText('THE EVENING STANDARD', W / 2, y); y += 84
      g.fillRect(40, y, W - 80, 4); y += 24
      g.textAlign = 'left'
      g.font = `800 54px Georgia, serif`
      for (const l of wrap(g, spec.plaque, W - 80).slice(0, 3)) { g.fillText(l, 40, y); y += 62 }
      y += 14
      g.font = `30px Georgia, serif`
      for (const l of wrap(g, spec.card, W - 80).slice(0, 12)) { g.fillText(l, 40, y); y += 40 }
      g.fillStyle = 'rgba(0,0,0,0.12)'
      for (let i = 0; i < 9; i++) g.fillRect(40, H - 330 + i * 34, W - 80, 14)
      return
    }
    const head = style === 'sheet' ? 'TRADE CALL SHEET' : style === 'letter' ? 'FROM THE OWNER' : style === 'lineup' ? 'GAME-NIGHT LINEUP' : style === 'record' ? 'THE RECORD BOOK' : 'THE PLAN'
    if (style !== 'blueprint') {
      // a printed letterhead: the club's colour band, a fine rule in its second colour, the crest
      g.fillStyle = accent; g.fillRect(0, 0, W, 120)
      g.fillStyle = hex(spec.colors?.secondary ?? 0xe0a526); g.fillRect(0, 120, W, 8)
      drawCrest(g, W - 92, 62, 46, accent, hex(spec.colors?.secondary ?? 0xe0a526))
      g.fillStyle = '#f6f3ea'; g.font = `700 32px ${ENGRAVE}`; g.textBaseline = 'middle'
      g.fillText(head, 48, 62)
      g.textBaseline = 'top'
      y = 160
    } else {
      g.font = `700 28px ${FONT}`
      g.fillText(head, 48, y); y += 52
    }
    g.fillStyle = ink
    g.font = `800 40px ${FONT}`
    for (const l of wrap(g, spec.plaque, W - 96).slice(0, 3)) { g.fillText(l, 48, y); y += 50 }
    y += 20
    g.fillStyle = style === 'blueprint' ? 'rgba(255,255,255,0.5)' : accent
    g.fillRect(48, y, W - 96, 3); y += 30
    g.fillStyle = ink
    g.font = style === 'letter' ? `34px ${MARKER}` : `32px ${FONT}`
    for (const l of wrap(g, spec.card, W - 96).slice(0, 14)) { g.fillText(l, 48, y); y += style === 'letter' ? 50 : 44 }
    if (style === 'sheet') {
      signatureLine(g, 48, H - 110, 300, 'GENERAL MANAGER', 7)
      signatureLine(g, W - 348, H - 110, 300, 'FOR THE OTHER CLUB', 41)
    }
    if (style === 'lineup') {
      g.strokeStyle = 'rgba(0,0,0,0.25)'
      for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(48, H - 300 + i * 34); g.lineTo(W - 48, H - 300 + i * 34); g.stroke() }
    }
    if (style === 'letter') { g.font = `40px ${MARKER}`; g.fillText('— the Owner', W - 330, H - 120) }
  })
}

/** A club crest in the club's colours: a disc, a ring, crossed sticks over a puck. */
function drawCrest(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, primary: string, secondary: string): void {
  g.save()
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = secondary; g.fill()
  g.beginPath(); g.arc(cx, cy, r * 0.88, 0, Math.PI * 2); g.fillStyle = primary; g.fill()
  g.lineWidth = r * 0.035; g.strokeStyle = secondary; g.beginPath(); g.arc(cx, cy, r * 0.74, 0, Math.PI * 2); g.stroke()
  g.translate(cx, cy)
  // two sticks crossing at the centre in an X, each the full height of the field, blades turned out low
  for (const sgn of [-1, 1]) {
    g.save(); g.rotate(sgn * 0.55)
    g.fillStyle = '#f4f1e8'
    g.fillRect(-r * 0.045, -r * 0.62, r * 0.09, r * 1.06)
    // the blade: a short foot turned outward at the bottom end
    g.beginPath(); g.moveTo(-r * 0.045, r * 0.36); g.lineTo(-sgn * r * 0.2, r * 0.46); g.lineTo(-sgn * r * 0.2, r * 0.36); g.lineTo(r * 0.045, r * 0.28); g.closePath(); g.fill()
    g.restore()
  }
  // a puck under the crossing
  g.fillStyle = '#0c0c0d'; g.beginPath(); g.ellipse(0, r * 0.42, r * 0.17, r * 0.065, 0, 0, Math.PI * 2); g.fill()
  g.fillRect(-r * 0.17, r * 0.36, r * 0.34, r * 0.06); g.beginPath(); g.ellipse(0, r * 0.36, r * 0.17, r * 0.065, 0, 0, Math.PI * 2); g.fillStyle = '#2a2a2d'; g.fill()
  g.restore()
}

/** A loose pen signature on a line, with the line's label under it (fictional scribble, no real marks). */
function signatureLine(g: CanvasRenderingContext2D, x: number, y: number, w: number, label: string, seed: number): void {
  let sd = seed
  const rnd = (): number => { sd = (sd * 16807) % 2147483647; return sd / 2147483647 }
  g.strokeStyle = '#1b2a4a'; g.lineWidth = 3; g.lineCap = 'round'
  g.beginPath(); g.moveTo(x + 10, y - 14)
  let px = x + 10
  for (let i = 0; i < 6; i++) {
    const nx = px + w * (0.08 + rnd() * 0.1)
    g.bezierCurveTo(px + 10, y - 50 * rnd(), nx - 10, y + 10 - 30 * rnd(), nx, y - 12 - 10 * rnd())
    px = nx
  }
  g.stroke()
  g.strokeStyle = 'rgba(30,27,22,0.75)'; g.lineWidth = 2
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.stroke()
  g.fillStyle = 'rgba(30,27,22,0.8)'; g.font = `600 20px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'top'
  g.fillText(label, x, y + 8)
}

/**
 * Photos and prints. The draft photo is a printed draft-day card: the club's colour band, its crest,
 * the pick's name and slot, and two signature lines (no real faces or marks). Polaroids stay snapshots.
 */
function photoTexture(spec: ItemSpec, polaroid: boolean): THREE.CanvasTexture {
  const W = 768, H = polaroid ? 900 : 960
  return canvasTex(W, H, (g) => {
    const p = hex(spec.colors?.primary ?? 0x14213d), s = hex(spec.colors?.secondary ?? 0xe0a526)
    if (polaroid) {
      g.fillStyle = '#f6f4ee'; g.fillRect(0, 0, W, H)
      const ph = 640, pw = W - 80
      const grd = g.createLinearGradient(40, 40, 40 + pw, 40 + ph)
      grd.addColorStop(0, p); grd.addColorStop(1, '#0b0d12')
      g.fillStyle = grd; g.fillRect(40, 40, pw, ph)
      drawCrest(g, W / 2, 40 + ph * 0.46, ph * 0.26, p, s)
      g.fillStyle = '#26303f'; g.textAlign = 'center'; g.textBaseline = 'middle'
      fitText(g, spec.plaque, (px) => `${px}px ${MARKER}`, W - 60, 40)
      g.fillText(spec.plaque, W / 2, H - 120)
      return
    }
    paperBg(g, W, H, '#f2eee4')
    // the club's band and a fine rule in the second colour
    g.fillStyle = p; g.fillRect(0, 0, W, 150)
    g.fillStyle = s; g.fillRect(0, 150, W, 10)
    const parts = spec.plaque.split(' · ')
    const name = parts[0] ?? spec.plaque, slot = parts[1] ?? '', year = parts[2] ?? spec.seasonLabel
    g.fillStyle = '#f7f4ea'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.font = `700 30px ${ENGRAVE}`; g.fillText('DRAFT DAY', W / 2, 58)
    fitText(g, year, (px) => `800 ${px}px ${ENGRAVE}`, W - 120, 56); g.fillText(year, W / 2, 108)
    drawCrest(g, W / 2, 330, 140, p, s)
    g.fillStyle = '#1e1b16'
    fitText(g, name, (px) => `800 ${px}px ${ENGRAVE}`, W - 90, 64); g.fillText(name, W / 2, 545)
    g.fillStyle = p
    fitText(g, slot, (px) => `700 ${px}px ${ENGRAVE}`, W - 120, 40); g.fillText(slot, W / 2, 610)
    g.fillStyle = 'rgba(30,27,22,0.75)'; g.font = `24px Georgia, serif`
    const lines = wrap(g, spec.card, W - 140).slice(0, 3)
    lines.forEach((l, i) => g.fillText(l, W / 2, 680 + i * 34))
    signatureLine(g, 70, 880, 280, 'GENERAL MANAGER', 11)
    signatureLine(g, W - 350, 880, 280, 'HEAD SCOUT', 29)
  })
}

function whiteboardTexture(spec: ItemSpec, gold: boolean): THREE.CanvasTexture {
  const W = 900, H = 600
  return canvasTex(W, H, (g) => {
    g.fillStyle = '#f7f8f6'; g.fillRect(0, 0, W, H)
    g.fillStyle = 'rgba(150,160,170,0.12)'; g.fillRect(40, 380, 500, 40)
    g.fillStyle = gold ? '#c2902c' : '#1f3b8a'
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.font = `260px ${MARKER}`
    g.fillText(spec.badge && /^\d+$/.test(spec.badge) ? spec.badge : '✓', W / 2, H * 0.4)
    g.fillStyle = '#b8282f'
    fitText(g, spec.plaque, (px) => `${px}px ${MARKER}`, W - 80, 54)
    g.fillText(spec.plaque, W / 2, H * 0.82)
  })
}

function pennantTexture(spec: ItemSpec, upsideDown: boolean): THREE.CanvasTexture {
  const W = 512, H = 1280
  return canvasTex(W, H, (g) => {
    const p = hex(spec.colors?.primary ?? 0x14213d), s = hex(spec.colors?.secondary ?? 0xe0a526)
    g.fillStyle = p; g.fillRect(0, 0, W, H)
    g.fillStyle = s; g.fillRect(0, 0, W, 90)
    g.save()
    g.translate(W / 2, H * 0.42)
    g.rotate(Math.PI / 2 * (upsideDown ? -1 : 1))
    g.fillStyle = '#f7f4ea'; g.textAlign = 'center'; g.textBaseline = 'middle'
    const t = spec.plaque.split(' · ')[0] ?? spec.plaque
    fitText(g, t, (px) => `800 ${px}px ${ENGRAVE}`, H * 0.62, 96)
    g.fillText(t, 0, -30)
    g.fillStyle = s
    fitText(g, spec.seasonLabel, (px) => `700 ${px}px ${ENGRAVE}`, H * 0.5, 70)
    g.fillText(spec.seasonLabel, 0, 60)
    g.restore()
  })
}

/** A retired sweater in its case: the back of it, name and number, from the plaque's own words. */
function jerseyTexture(spec: ItemSpec, aspect: number): THREE.CanvasTexture {
  const H = 1024, W = Math.round(H * aspect)
  return canvasTex(W, H, (g) => {
    const bg = g.createRadialGradient(W / 2, H * 0.4, 40, W / 2, H / 2, H * 0.72); bg.addColorStop(0, '#33363d'); bg.addColorStop(1, '#15171b')
    g.fillStyle = bg; g.fillRect(0, 0, W, H)
    const w = Math.min(W * 0.94, H * 0.78), h = w * 1.08
    const number = spec.badge && spec.badge.length <= 3 ? spec.badge : (/#(\d{1,2})/.exec(spec.plaque)?.[1] ?? '')
    const name = spec.kind === 'retiredNumber' ? spec.plaque.split(' · ').find((x) => !/\d/.test(x) && !/NUMBER|RETIRED|RAFTERS/i.test(x))?.split(' ').pop() ?? '' : ''
    g.save(); g.translate((W - w) / 2, (H - h) * 0.38)
    drawSweater(g, w, h, { number, name }, spec.colors ?? { primary: 0x14213d, secondary: 0xe0a526 }); g.restore()
  })
}

/* ───────────────────── builders ───────────────────── */

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat)
  return m
}

function lathe(profile: Array<[number, number]>, mat: THREE.Material, segs = 48): THREE.Mesh {
  return mesh(new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), segs), mat)
}

const LOVING_CUP: Array<[number, number]> = [[0, 0], [0.075, 0], [0.075, 0.06], [0.06, 0.065], [0.06, 0.07], [0.035, 0.08], [0.018, 0.12], [0.016, 0.17], [0.03, 0.19],
  [0.07, 0.22], [0.095, 0.28], [0.1, 0.32], [0.104, 0.33], [0.096, 0.33], [0.09, 0.3], [0, 0.25]]

function plate(text: string, w: number, h: number, kit: Kit): THREE.Mesh {
  const m = new THREE.MeshStandardMaterial({ map: plateTexture(text), roughness: 0.35, metalness: 0.75 })
  const p = mesh(new THREE.PlaneGeometry(w, h), m)
  p.rotation.y = Math.PI / 2 // face +X
  void kit
  return p
}

function puckStand(spec: ItemSpec, kit: Kit, gold: boolean): THREE.Group {
  const g = new THREE.Group()
  const base = mesh(new THREE.BoxGeometry(0.11, 0.03, 0.11), kit.walnut); base.position.y = 0.015; g.add(base)
  const puck = mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.0254, 40), kit.rubber)
  puck.rotation.z = Math.PI / 2 // axis along X: the face looks into the room
  puck.position.y = 0.075; g.add(puck)
  // a white number on the puck face (the milestone), and a gold band for "your pick"
  if (spec.badge) {
    const face = mesh(new THREE.CircleGeometry(0.03, 32), new THREE.MeshStandardMaterial({ map: canvasTex(128, 128, (c) => { c.fillStyle = '#0c0c0d'; c.fillRect(0, 0, 128, 128); c.fillStyle = gold ? '#e8b84a' : '#e9e9e4'; c.textAlign = 'center'; c.textBaseline = 'middle'; fitText(c, spec.badge!, (px) => `800 ${px}px ${ENGRAVE}`, 110, 60); c.fillText(spec.badge!, 64, 68) }), roughness: 0.6 }))
    face.rotation.y = Math.PI / 2; face.position.set(0.0128, 0.075, 0); g.add(face)
  }
  if (gold) { const band = mesh(new THREE.CylinderGeometry(0.0386, 0.0386, 0.006, 40, 1, true), kit.gold); band.rotation.z = Math.PI / 2; band.position.y = 0.075; g.add(band) }
  const peg = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.03, 12), kit.acrylic); peg.position.y = 0.045; g.add(peg)
  const cube = mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), kit.acrylic); cube.position.y = 0.08; g.add(cube)
  const pl = plate(spec.plaque, 0.1, 0.018, kit); pl.position.set(0.0565, 0.015, 0); g.add(pl)
  return g
}

/** The championship cup: the one the captain lifts on the ice (cup/props.ts), on a plinth with its plate. */
function cupModel(spec: ItemSpec, kit: Kit): THREE.Group {
  const g = new THREE.Group(), cup = theCup({ silver: kit.silver, gold: kit.gold, dark: kit.plinth })
  const plinth = mesh(new THREE.BoxGeometry(0.21, 0.045, 0.21), kit.plinth); plinth.position.y = 0.0225
  cup.scale.setScalar(0.4 / CUP.high)
  cup.rotation.y = Math.PI / 2 // (its handles to either side as seen from the room)
  cup.position.y = 0.045
  const pl = plate(spec.plaque, 0.17, 0.028, kit); pl.position.set(0.1055, 0.0225, 0)
  g.add(plinth, cup, pl)
  return g
}

function lovingCup(spec: ItemSpec, kit: Kit, mat: THREE.Material, scale = 1): THREE.Group {
  const g = new THREE.Group()
  const plinth = mesh(new THREE.BoxGeometry(0.17, 0.05, 0.17), kit.plinth); plinth.position.y = 0.025; g.add(plinth)
  const cup = lathe(LOVING_CUP, mat); cup.position.y = 0.05; g.add(cup)
  for (const sgn of [-1, 1]) {
    const h = mesh(new THREE.TorusGeometry(0.045, 0.007, 10, 28), mat)
    h.position.set(0, 0.31, sgn * 0.1); g.add(h)
  }
  const pl = plate(spec.plaque, 0.15, 0.03, kit); pl.position.set(0.0865, 0.025, 0); g.add(pl)
  g.scale.setScalar(scale)
  return g
}

function shieldModel(spec: ItemSpec, kit: Kit): THREE.Group {
  const g = new THREE.Group()
  const s = new THREE.Shape()
  const w = 0.16, h = 0.36
  s.moveTo(-w, h); s.lineTo(w, h); s.lineTo(w, 0.12); s.quadraticCurveTo(w, -0.02, 0, -0.06); s.quadraticCurveTo(-w, -0.02, -w, 0.12); s.lineTo(-w, h)
  const body = mesh(new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }), kit.walnut)
  body.rotation.y = Math.PI / 2
  const disc = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.008, 48), kit.silver); disc.rotation.z = Math.PI / 2; disc.position.set(0.036, 0.22, 0)
  const holder = new THREE.Group(); holder.add(body, disc)
  holder.position.y = 0.07; holder.rotation.z = -0.12
  g.add(holder)
  const foot = mesh(new THREE.BoxGeometry(0.12, 0.02, 0.24), kit.plinth); foot.position.y = 0.01; g.add(foot)
  const pl = plate(spec.plaque, 0.2, 0.03, kit); pl.position.set(0.065, 0.06, 0); pl.rotation.z = -0.12; g.add(pl)
  return g
}

/** A picture frame (front on +X). `content` is the texture under glass. */
function frameModel(content: THREE.Texture, w: number, h: number, kit: Kit, opts: { walnut?: boolean; depth?: number; matBorder?: number } = {}): THREE.Group {
  const g = new THREE.Group()
  const d = opts.depth ?? 0.025, b = 0.026
  const fm = opts.walnut ? kit.walnut : kit.blackFrame
  for (const [sy, sz, py, pz] of [[b, w, h / 2 - b / 2, 0], [b, w, -h / 2 + b / 2, 0], [h - 2 * b, b, 0, -w / 2 + b / 2], [h - 2 * b, b, 0, w / 2 - b / 2]] as const) {
    const m = mesh(new THREE.BoxGeometry(d, sy, sz), fm); m.position.set(0, py, pz); g.add(m)
  }
  const mb = opts.matBorder ?? 0.03
  const mat = mesh(new THREE.PlaneGeometry(w - 2 * b, h - 2 * b), kit.paper); mat.rotation.y = Math.PI / 2; mat.position.x = -d / 2 + 0.004; g.add(mat)
  const pic = mesh(new THREE.PlaneGeometry(w - 2 * b - 2 * mb, h - 2 * b - 2 * mb), new THREE.MeshStandardMaterial({ map: content, roughness: 0.6 }))
  pic.rotation.y = Math.PI / 2; pic.position.x = -d / 2 + 0.005; g.add(pic)
  const glass = mesh(new THREE.PlaneGeometry(w - 2 * b, h - 2 * b), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, transparent: true, opacity: 0.08, depthWrite: false }))
  glass.rotation.y = Math.PI / 2; glass.position.x = d / 2 - 0.004; g.add(glass)
  return g
}

/** From a leaning slot's origin to the wall behind it (build_office.py: top_* and wide), less a hair of air. */
export const LEAN_ROOM = 0.05

/** Place a frame by mount: wall (centred), lean (base at origin, tilted back), stand (easel). */
function mountFrame(fr: THREE.Group, h: number, mount: string, d = 0.0125): THREE.Group {
  const g = new THREE.Group()
  if (mount === 'wall' || mount === 'hang') { fr.position.x = 0.015; g.add(fr); return g }
  const tilt = mount === 'flat' ? 0.32 : 0.14
  fr.position.set(-Math.sin(tilt) * h / 2, Math.cos(tilt) * h / 2, 0)
  // a slot's back wall stands LEAN_ROOM behind its origin: a tall frame leaned back from there went through it, and the
  // wall's grey covered the top half of the picture. Its foot comes forward until the top edge just touches.
  if (mount === 'lean') fr.position.x += Math.max(0, Math.sin(tilt) * h + Math.cos(tilt) * d - LEAN_ROOM)
  fr.rotation.z = tilt
  g.add(fr)
  return g
}

function stickModel(spec: ItemSpec, kit: Kit, len: number): THREE.Group {
  const g = new THREE.Group()
  const shaftMat = new THREE.MeshStandardMaterial({ map: canvasTex(2048, 96, (c) => {
    c.fillStyle = '#18181a'; c.fillRect(0, 0, 2048, 96)
    c.strokeStyle = '#f2f1ea'; c.lineWidth = 5; c.beginPath()
    for (let i = 0; i < 9; i++) { const x0 = 520 + i * 120; c.moveTo(x0, 60); c.bezierCurveTo(x0 + 30, 10, x0 + 60, 90, x0 + 100, 40) }
    c.stroke()
    c.fillStyle = '#e0b04a'; c.font = `700 44px ${ENGRAVE}`; c.textBaseline = 'middle'; c.fillText(spec.seasonLabel, 120, 50)
  }), roughness: 0.38 })
  const shaft = mesh(new THREE.BoxGeometry(0.03, 0.025, len), shaftMat); shaft.position.y = 0.2; g.add(shaft)
  const blade = mesh(new THREE.BoxGeometry(0.075, 0.012, 0.3), kit.rubber); blade.position.set(-0.02, 0.18, len / 2 + 0.13); blade.rotation.x = -0.2; g.add(blade)
  for (const z of [-len * 0.3, len * 0.3]) { const peg = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 10), kit.acrylic); peg.position.set(0, 0.1, z); g.add(peg) }
  const pl = plate(spec.plaque, 0.3, 0.03, kit); pl.position.set(0.05, 0.03, 0); g.add(pl)
  return g
}

function sweaterModel(spec: ItemSpec, kit: Kit, w: number, h: number): THREE.Group {
  const box = new THREE.Group()
  const back = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.9 }))
  back.rotation.y = Math.PI / 2; back.position.x = -0.03; box.add(back)
  const cloth = mesh(new THREE.PlaneGeometry(w - 0.052, h - 0.052), new THREE.MeshStandardMaterial({ map: jerseyTexture(spec, w / h), roughness: 0.85 }))
  cloth.rotation.y = Math.PI / 2; cloth.position.x = -0.022; box.add(cloth)
  const fr = frameModel(canvasTex(4, 4, (c) => { c.fillStyle = '#000'; c.fillRect(0, 0, 4, 4) }), w, h, kit, { depth: 0.07, matBorder: 0 })
  fr.children.filter((c) => (c as THREE.Mesh).geometry instanceof THREE.PlaneGeometry && c !== fr.children[fr.children.length - 1]).forEach((c) => { c.visible = false })
  box.add(fr)
  const pl = plate(spec.plaque, Math.min(0.3, w * 0.6), 0.03, kit); pl.position.set(0.04, -h / 2 + 0.05, 0); box.add(pl)
  return box
}

function maskModel(spec: ItemSpec, kit: Kit): THREE.Group {
  const g = new THREE.Group()
  const p = new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.28, metalness: 0.05 })
  const shell = mesh(new THREE.SphereGeometry(0.1, 32, 24, -Math.PI / 2, Math.PI, 0, Math.PI), p)
  shell.scale.set(0.8, 1.3, 1); shell.position.y = 0.2; shell.rotation.y = -Math.PI / 2
  g.add(shell)
  const cage = new THREE.MeshStandardMaterial({ color: spec.colors?.primary ?? 0x14213d, roughness: 0.35, metalness: 0.6 })
  for (let i = -2; i <= 2; i++) { const bar = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.15, 6), cage); bar.position.set(0.075, 0.19, i * 0.022); g.add(bar) }
  for (let i = 0; i < 3; i++) { const bar = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.11, 6), cage); bar.rotation.x = Math.PI / 2; bar.position.set(0.078, 0.14 + i * 0.04, 0); g.add(bar) }
  const stand = mesh(new THREE.CylinderGeometry(0.012, 0.03, 0.08, 16), kit.plinth); stand.position.y = 0.04; g.add(stand)
  const pl = plate(spec.plaque, 0.16, 0.025, kit); pl.position.set(0.035, 0.012, 0); g.add(pl)
  return g
}

function ringBox(kit: Kit): THREE.Group {
  const g = new THREE.Group()
  const velvet = new THREE.MeshStandardMaterial({ color: 0x1b2340, roughness: 0.95 })
  const b = mesh(new THREE.BoxGeometry(0.07, 0.035, 0.07), velvet); b.position.y = 0.0175; g.add(b)
  const lid = mesh(new THREE.BoxGeometry(0.012, 0.07, 0.07), velvet); lid.position.set(-0.04, 0.07, 0); lid.rotation.z = 0.25; g.add(lid)
  const ring = mesh(new THREE.TorusGeometry(0.014, 0.005, 12, 32), kit.gold); ring.position.set(0.005, 0.045, 0); ring.rotation.y = Math.PI / 2; g.add(ring)
  const stone = mesh(new THREE.OctahedronGeometry(0.008), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0, metalness: 0, transmission: 0.6, ior: 2.4 }))
  stone.position.set(0.005, 0.062, 0); g.add(stone)
  return g
}

function vintagePhone(kit: Kit): THREE.Group {
  const g = new THREE.Group()
  const body = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.25, metalness: 0.05, emissive: 0x000000 })
  const base = mesh(new THREE.BoxGeometry(0.16, 0.06, 0.18), body); base.position.y = 0.03; g.add(base)
  const dial = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.006, 32), kit.silver); dial.rotation.z = Math.PI / 2 - 0.5; dial.position.set(0.075, 0.05, 0); g.add(dial)
  const hs = mesh(new THREE.CapsuleGeometry(0.018, 0.16, 6, 12), body); hs.rotation.x = Math.PI / 2; hs.position.set(-0.01, 0.085, 0); g.add(hs)
  return g
}

function nameplateSet(spec: ItemSpec, kit: Kit): THREE.Group {
  const g = new THREE.Group()
  const block = mesh(new THREE.BoxGeometry(0.06, 0.03, 0.26), kit.walnut); block.position.y = 0.015; g.add(block)
  const words = spec.plaque.split(' · ')
  for (let i = 0; i < 3; i++) {
    const pl = plate(i === 1 ? (words[0] ?? '') : i === 0 ? 'THE ROOM' : (words[1] ?? spec.seasonLabel), 0.08, 0.022, kit)
    pl.position.set(0.031, 0.016, (i - 1) * 0.085); g.add(pl)
  }
  return g
}

function letterModel(spec: ItemSpec, kit: Kit, sealed: boolean): THREE.Group {
  const g = new THREE.Group()
  if (sealed) {
    const env = mesh(new THREE.BoxGeometry(0.16, 0.004, 0.11), new THREE.MeshStandardMaterial({ color: 0xe9e2cf, roughness: 0.9 }))
    env.position.y = 0.002; g.add(env)
    const seal = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.004, 20), new THREE.MeshStandardMaterial({ color: 0x8a1f1f, roughness: 0.5 }))
    seal.position.set(0, 0.005, 0); g.add(seal)
    return g
  }
  const tex = documentTexture(spec, 'letter')
  const sheet = mesh(new THREE.PlaneGeometry(0.21, 0.28), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }))
  sheet.rotation.x = -Math.PI / 2; sheet.rotation.z = -Math.PI / 2; sheet.position.y = 0.002; g.add(sheet)
  void kit
  return g
}

export function cardboardBox(kit: Kit, w: number, d: number, h: number, label: string): THREE.Group {
  const g = new THREE.Group()
  const box = mesh(new THREE.BoxGeometry(d, h, w), kit.cardboard); box.position.y = h / 2; g.add(box)
  const tape = mesh(new THREE.BoxGeometry(d + 0.002, 0.002, 0.06), new THREE.MeshStandardMaterial({ color: 0xc9b48a, roughness: 0.4 })); tape.position.y = h + 0.001; g.add(tape)
  const lbl = mesh(new THREE.PlaneGeometry(w * 0.6, h * 0.3), new THREE.MeshStandardMaterial({ transparent: true, map: canvasTex(512, 256, (c) => { c.clearRect(0, 0, 512, 256); c.fillStyle = '#222'; c.textAlign = 'center'; c.textBaseline = 'middle'; fitText(c, label, (px) => `${px}px ${MARKER}`, 480, 110); c.fillText(label, 256, 128) }), roughness: 0.9 }))
  lbl.rotation.y = Math.PI / 2; lbl.position.set(d / 2 + 0.001, h * 0.55, 0); g.add(lbl)
  return g
}

/** Build the item for a slot: the library model when there is one, else the procedural kit. */
export function buildItem(spec: ItemSpec, kit: Kit, lib?: ItemLibrary | null): THREE.Group {
  const [, sw, sh] = spec.size
  const m = spec.model
  // (the Cup is the game's own and has one source, whatever a library file has under that name)
  const fromLib = m === 'cup' ? cupModel(spec, kit) : lib ? fromLibrary(spec, lib) : null
  if (fromLib) {
    // Fit the slot. In the trophy wall's niches (slots 0.4 m tall or more) an item is scaled up to stand
    // about four fifths of the niche's height, so each niche reads as dressed, not as a small thing on a
    // big dark shelf; elsewhere (credenza, desk, the puck case) items only ever shrink to fit.
    const box = new THREE.Box3().setFromObject(fromLib)
    const size = box.getSize(new THREE.Vector3())
    const fitH = (sh - 0.01) / Math.max(1e-3, size.y), fitW = (sw - 0.02) / Math.max(1e-3, size.z)
    const niche = (spec.mount === 'stand' || spec.mount === 'lean') && sh >= 0.4 && m !== 'stick'
    const k = niche ? Math.min(1.6, (sh * 0.8) / Math.max(1e-3, size.y), fitW) : Math.min(1, fitH, fitW)
    if (Math.abs(k - 1) > 1e-3) fromLib.scale.setScalar(k)
    return fromLib
  }
  switch (m) {
    case 'puck': case 'puckGold':
      return puckStand(spec, kit, m === 'puckGold')
    case 'trophy':
      return lovingCup(spec, kit, kit.gold, Math.min(1, sh / 0.42))
    case 'miniTrophy':
      return lovingCup(spec, kit, kit.silver, 0.7)
    case 'shield':
      return shieldModel(spec, kit)
    case 'mask':
      return maskModel(spec, kit)
    case 'ringBox':
      return ringBox(kit)
    case 'phone':
      return vintagePhone(kit)
    case 'nameplates':
      return nameplateSet(spec, kit)
    case 'stick':
      return stickModel(spec, kit, Math.min(1.5, sw - 0.3))
    case 'sweater':
      return mountFrame(sweaterModel(spec, kit, Math.min(0.5, sw * 0.9), Math.min(0.55, sh * 0.95)), Math.min(0.55, sh * 0.95), spec.mount, 0.035)
    case 'letter':
      if (spec.mount === 'flat') return letterModel(spec, kit, false)
      break
    case 'pennant': {
      if (spec.mount === 'hang') {
        const tex = pennantTexture(spec, spec.kind === 'challenge' && /rival/i.test(spec.plaque))
        const geo = new THREE.BufferGeometry()
        const w = Math.min(0.3, sw), h = Math.min(0.72, sh)
        geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -w / 2, 0, 0, w / 2, 0, -h, 0], 3))
        // seen from the room (looking -X) the viewer's right is -Z: u runs +Z → -Z so the felt reads true
        geo.setAttribute('uv', new THREE.Float32BufferAttribute([1, 1, 0, 1, 0.5, 0], 2))
        geo.setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3))
        const g = new THREE.Group()
        const felt = mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, side: THREE.DoubleSide }))
        felt.position.x = 0.012
        const rod = mesh(new THREE.CylinderGeometry(0.006, 0.006, w + 0.04, 10), kit.brass); rod.rotation.x = Math.PI / 2; rod.position.x = 0.014
        g.add(felt, rod)
        return g
      }
      break
    }
    default:
      break
  }
  // paperwork and photos in frames
  // frames on the trophy wall's top row stand most of the niche's height (dressed, not dotted)
  const fw = Math.min(spec.mount === 'wall' ? 0.42 : spec.mount === 'lean' ? 0.36 : 0.3, sw * 0.9)
  const fh = Math.min(spec.mount === 'wall' ? 0.52 : spec.mount === 'lean' ? 0.44 : 0.4, sh * 0.95)
  let tex: THREE.Texture
  let walnut = false
  switch (m) {
    case 'photo': tex = photoTexture(spec, false); walnut = true; break
    case 'polaroid': tex = photoTexture(spec, true); break
    case 'whiteboard': tex = whiteboardTexture(spec, spec.kind === 'challenge'); break
    case 'newspaper': tex = documentTexture(spec, 'news'); break
    case 'blueprint': tex = documentTexture(spec, 'blueprint'); break
    case 'letter': tex = documentTexture(spec, 'letter'); walnut = true; break
    case 'lineupCard': tex = documentTexture(spec, 'lineup'); break
    case 'letterC': tex = canvasTex(512, 640, (c) => { c.fillStyle = '#f2efe6'; c.fillRect(0, 0, 512, 640); c.fillStyle = hex(spec.colors?.primary ?? 0x14213d); c.font = `900 420px ${ENGRAVE}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('C', 256, 300); c.font = `600 40px ${FONT}`; c.fillText(spec.seasonLabel, 256, 580) }); break
    case 'pennant': tex = pennantTexture(spec, false); break
    default: tex = documentTexture(spec, spec.kind === 'recordBroken' ? 'record' : 'sheet')
  }
  const isPortrait = m !== 'whiteboard'
  const w = isPortrait ? fw * 0.78 : fw
  const h = isPortrait ? fh : fh * 0.72
  const fr = frameModel(tex, w, h, kit, { walnut, matBorder: m === 'polaroid' || m === 'whiteboard' ? 0.006 : 0.024 })
  const g = mountFrame(fr, h, spec.mount)
  if (spec.sticker) {
    const st = mesh(new THREE.CircleGeometry(0.03, 24), new THREE.MeshStandardMaterial({ color: spec.sticker.gold ? 0xf2c04d : 0x9aa3ad, roughness: 0.3, metalness: spec.sticker.gold ? 0.8 : 0.2 }))
    st.rotation.y = Math.PI / 2
    const top = fr.position.clone().add(new THREE.Vector3(0.016, h * 0.38, w * 0.36).applyEuler(fr.rotation))
    st.position.copy(top); st.rotation.z = fr.rotation.z
    g.add(st)
  }
  return g
}

/**
 * The club's board for the centre niche while it waits for a championship: a walnut board leaning on
 * the niche back with the club's crest on a raised disc and its name on a brass plate. Furniture, not a
 * collectible (it is the club's, and it steps aside the day a Cup arrives). Origin at the bottom back
 * edge, front +X.
 */
export function crestBoard(clubName: string, colors: { primary: number; secondary: number }, kit: Kit, crest: THREE.CanvasTexture | null = null): THREE.Group {
  const g = new THREE.Group()
  const W = 0.86, H = 0.4, T = 0.024
  const board = new THREE.Mesh(new THREE.BoxGeometry(T, H, W), kit.walnut)
  board.position.set(T / 2, H / 2, 0)
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.004, H - 0.06, W - 0.06), new THREE.MeshStandardMaterial({ color: crest ? deep(colors.primary, 0.2) : 0x0b1020, roughness: 0.6 }))
  panel.position.set(T + 0.002, H / 2, 0)
  const crestTex = crest ?? canvasTex(512, 512, (c) => { c.clearRect(0, 0, 512, 512); drawCrest(c, 256, 256, 250, hex(colors.primary), hex(colors.secondary)) })
  // the cap's UVs run round the turned cylinder a quarter turn off: stand the crest upright
  if (!crest) { crestTex.center.set(0.5, 0.5); crestTex.rotation = Math.PI / 2 }
  // a real crest has its own outline: it is mounted on the panel as it is, not set in a disc
  const disc = crest ? new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.25), new THREE.MeshStandardMaterial({ map: crest, transparent: true, alphaTest: 0.3, roughness: 0.45, metalness: 0.1 })) : new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.012, 64), [kit.brass, new THREE.MeshStandardMaterial({ map: crestTex, roughness: 0.4, metalness: 0.2 }), kit.brass])
  if (crest) disc.rotation.y = Math.PI / 2
  else { disc.rotation.z = -Math.PI / 2; disc.rotation.x = Math.PI / 2 }
  disc.position.set(T + 0.01, H * 0.6, 0)
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.05), new THREE.MeshStandardMaterial({ map: (() => { const t = engravedPlate(clubName.toUpperCase(), 0.42 / 0.05); t.flipY = true; return t })(), metalness: 0.8, roughness: 0.32 }))
  plate.rotation.y = Math.PI / 2
  plate.position.set(T + 0.0045, 0.075, 0)
  const lean = new THREE.Group()
  lean.add(board, panel, disc, plate)
  lean.rotation.z = 0.08
  g.add(lean)
  return g
}

/**
 * The club's prints for the lounge frames (Poly Haven hanging frames 01–03): 1 a portrait poster with
 * the crest over the club's name, 2 a landscape of the rink drawn in the club's colours, 3 a small
 * crest card. Only the club's own name and colours: no invented history.
 */
export function clubPrint(slot: number, club: { name: string; primary: number; secondary: number }): THREE.CanvasTexture {
  const P = hex(club.primary), S = hex(club.secondary)
  const portrait = slot !== 2
  const W = portrait ? 600 : 900, H = portrait ? 850 : 600
  const t = canvasTex(W, H, (g) => {
    const grd = g.createLinearGradient(0, 0, 0, H)
    grd.addColorStop(0, P); grd.addColorStop(1, '#0a0d14')
    g.fillStyle = grd; g.fillRect(0, 0, W, H)
    g.strokeStyle = S; g.lineWidth = 6; g.strokeRect(22, 22, W - 44, H - 44)
    if (slot === 2) {
      // the rink from above, in chalk lines
      const rx = 120, ry = 150, rw = W - 240, rh = H - 300, rr = 70
      g.strokeStyle = 'rgba(240,240,236,0.85)'; g.lineWidth = 5
      g.beginPath(); g.roundRect(rx, ry, rw, rh, rr); g.stroke()
      g.strokeStyle = '#c8102e'; g.beginPath(); g.moveTo(W / 2, ry); g.lineTo(W / 2, ry + rh); g.stroke()
      g.strokeStyle = S; for (const f of [0.33, 0.67]) { g.beginPath(); g.moveTo(rx + rw * f, ry); g.lineTo(rx + rw * f, ry + rh); g.stroke() }
      g.strokeStyle = 'rgba(240,240,236,0.85)'; g.beginPath(); g.arc(W / 2, ry + rh / 2, 40, 0, Math.PI * 2); g.stroke()
      g.fillStyle = '#f4f1e8'; g.textAlign = 'center'; g.textBaseline = 'middle'
      fitText(g, club.name.toUpperCase(), (px) => `700 ${px}px ${ENGRAVE}`, W - 160, 52)
      g.fillText(club.name.toUpperCase(), W / 2, H - 80)
    } else {
      drawCrest(g, W / 2, slot === 1 ? H * 0.4 : H * 0.45, slot === 1 ? W * 0.32 : W * 0.36, P, S)
      g.fillStyle = '#f4f1e8'; g.textAlign = 'center'; g.textBaseline = 'middle'
      const words = club.name.toUpperCase().split(' ')
      const top = words.slice(0, -1).join(' '), last = words[words.length - 1] ?? ''
      if (slot === 1) {
        fitText(g, top, (px) => `600 ${px}px ${ENGRAVE}`, W - 120, 44); g.fillText(top, W / 2, H * 0.74)
        fitText(g, last, (px) => `800 ${px}px ${ENGRAVE}`, W - 120, 96); g.fillStyle = S; g.fillText(last, W / 2, H * 0.84)
      } else {
        fitText(g, club.name.toUpperCase(), (px) => `700 ${px}px ${ENGRAVE}`, W - 100, 40); g.fillText(club.name.toUpperCase(), W / 2, H * 0.82)
      }
    }
  })
  t.flipY = false // the frames' own glTF UVs
  return t
}

/** Soft contact shadow texture (radial). */
let shadowTex: THREE.Texture | null = null
export function contactShadow(w: number, d: number, opacity = 0.5): THREE.Mesh {
  shadowTex ??= canvasTex(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 4, 64, 64, 62)
    r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(0.5, 'rgba(0,0,0,0.55)'); r.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = r; g.fillRect(0, 0, 128, 128)
  })
  // the canvas is black with a radial alpha: `map` carries both
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity, depthWrite: false, toneMapped: false }))
  m.rotation.x = -Math.PI / 2
  m.scale.set(d, w, 1)
  m.position.y = 0.0015
  m.renderOrder = 1
  return m
}
