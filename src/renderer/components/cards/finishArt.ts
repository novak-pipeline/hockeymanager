/**
 * Textures for the printed finishes (docs/CARD-PACKS.md), drawn once on a canvas the first time a card
 * needs them and handed to finish.css as CSS variables. Nothing is shipped or downloaded.
 *
 *  skate  – thousands of skate cuts in ice, the pattern etched into a Holo
 *  shard* – cracked ice: the sheet broken into shards, dealt into six groups that catch light separately
 *  crack  – the crack lines between the shards
 *  brush  – brushed metal, for Gold foil
 *  star*  – two fields of sparkle; a point twinkles where they meet
 *  paper  – old card stock, for legends
 *  foil   – the creases in a wrapper (PackWrapper.tsx)
 */
export const SHARD_GROUPS = 6

function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

function sheet(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!]
}
function publish(name: string, c: HTMLCanvasElement): void { document.documentElement.style.setProperty(`--fx-${name}`, `url(${c.toDataURL()})`) }

const done = new Set<string>()
const once = (key: string, draw: () => void): void => {
  if (done.has(key)) return
  done.add(key)
  try { draw() } catch { /* a card without its texture still shows its colours */ }
}

function stars(): void {
  once('stars', () => {
    for (const [name, seed] of [['star1', 11], ['star2', 97]] as const) {
      const [c, g] = sheet(300, 300), r = seeded(seed)
      g.fillStyle = '#fff'
      for (let i = 0; i < 620; i++) { g.globalAlpha = 0.35 + r() * 0.65; const s = 0.5 + r() * r() * 1.5; g.beginPath(); g.arc(r() * 300, r() * 300, s, 0, 7); g.fill() }
      // a few real glints with four points
      for (let i = 0; i < 26; i++) {
        const x = r() * 300, y = r() * 300, s = 2.5 + r() * 4
        g.globalAlpha = 0.9
        g.beginPath(); g.moveTo(x - s, y); g.lineTo(x, y - 0.7); g.lineTo(x + s, y); g.lineTo(x, y + 0.7); g.closePath(); g.fill()
        g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + 0.7, y); g.lineTo(x, y + s); g.lineTo(x - 0.7, y); g.closePath(); g.fill()
      }
      publish(name, c)
    }
  })
}

function skate(): void {
  once('skate', () => {
    const [c, g] = sheet(500, 700), r = seeded(41)
    g.strokeStyle = '#fff'
    g.lineCap = 'round'
    for (let i = 0; i < 520; i++) {
      const big = i < 60
      const rad = big ? 120 + r() * 380 : 30 + r() * 170, a = r() * 6.28
      g.globalAlpha = big ? 0.9 : 0.25 + r() * 0.6
      g.lineWidth = big ? 1.4 + r() * 1.8 : 0.5 + r()
      g.beginPath(); g.arc(r() * 900 - 200, r() * 1100 - 200, rad, a, a + 0.3 + r() * (big ? 1.5 : 1)); g.stroke()
    }
    publish('skate', c)
  })
}

function shards(): void {
  once('shards', () => {
    const W = 400, H = 560, r = seeded(2031)
    // a puck hits the ice: cracks run out from the blow, others cut across them
    const lines: Array<[number, number, number]> = []
    const through = (x: number, y: number, a: number): void => { lines.push([Math.cos(a), Math.sin(a), -(Math.cos(a) * x + Math.sin(a) * y)]) }
    for (let i = 0; i < 9; i++) through(W * 0.64 + r() * 26, H * 0.3 + r() * 26, (i + r() * 0.7) * (Math.PI / 9))
    for (let i = 0; i < 13; i++) through(r() * W, r() * H, r() * Math.PI)
    const groups = Array.from({ length: SHARD_GROUPS }, () => new ImageData(W, H))
    const crack = new ImageData(W, H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let hash = 7, near = 99
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i]!, d = l[0] * x + l[1] * y + l[2]
        hash = (Math.imul(hash, 31) + (d > 0 ? i * 2 + 1 : i * 2 + 2)) | 0
        const ad = d < 0 ? -d : d
        if (ad < near) near = ad
      }
      hash = Math.imul(hash ^ (hash >>> 13), 0x5bd1e995) >>> 8
      const o = (y * W + x) * 4
      const img = groups[hash % SHARD_GROUPS]!
      img.data[o] = img.data[o + 1] = img.data[o + 2] = 255
      img.data[o + 3] = 96 + ((hash >> 4) % 160)
      crack.data[o] = crack.data[o + 1] = crack.data[o + 2] = 255
      crack.data[o + 3] = near < 1.1 ? Math.round(235 * Math.min(1, 1.3 - near)) : near < 2.6 ? 34 : 0
    }
    groups.forEach((img, i) => { const [c, g] = sheet(W, H); g.putImageData(img, 0, 0); publish(`shard${i}`, c) })
    const [c, g] = sheet(W, H)
    g.putImageData(crack, 0, 0)
    publish('crack', c)
  })
}

function brush(): void {
  once('brush', () => {
    const [c, g] = sheet(512, 512), r = seeded(79)
    g.fillStyle = '#808080'
    g.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 5200; i++) {
      g.fillStyle = r() < 0.5 ? '#fff' : '#000'
      g.globalAlpha = 0.05 + r() * 0.16
      const w = 40 + r() * 320
      g.fillRect(r() * 620 - 100, Math.floor(r() * 512), w, 1)
    }
    publish('brush', c)
  })
}

function paper(): void {
  once('paper', () => {
    const [c, g] = sheet(500, 700), r = seeded(1917)
    g.fillStyle = '#e6d3a9'
    g.fillRect(0, 0, 500, 700)
    for (let i = 0; i < 46; i++) {
      const x = r() * 500, y = r() * 700, s = 30 + r() * 150
      const b = g.createRadialGradient(x, y, 0, x, y, s)
      const dark = r() < 0.6
      b.addColorStop(0, dark ? 'rgba(132,92,38,0.13)' : 'rgba(255,246,214,0.2)')
      b.addColorStop(1, 'rgba(132,92,38,0)')
      g.fillStyle = b
      g.fillRect(x - s, y - s, s * 2, s * 2)
    }
    for (let i = 0; i < 9000; i++) { g.fillStyle = r() < 0.6 ? '#6b4a1d' : '#fff6da'; g.globalAlpha = r() * 0.16; g.fillRect(r() * 500, r() * 700, 1 + r() * 1.6, 1) }
    // fibres and the odd fox mark
    g.strokeStyle = '#5d3f17'
    for (let i = 0; i < 90; i++) { g.globalAlpha = 0.08 + r() * 0.12; g.lineWidth = 0.6; const x = r() * 500, y = r() * 700; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + r() * 20 - 10, y + r() * 20 - 10, x + r() * 34 - 17, y + r() * 34 - 17); g.stroke() }
    g.fillStyle = '#7a4c16'
    for (let i = 0; i < 24; i++) { g.globalAlpha = 0.1 + r() * 0.18; g.beginPath(); g.arc(r() * 500, r() * 700, 0.8 + r() * 2.6, 0, 7); g.fill() }
    // worn darker towards the edge, with two soft creases at the corners
    g.globalAlpha = 1
    const e = g.createRadialGradient(250, 350, 220, 250, 350, 450)
    e.addColorStop(0, 'rgba(96,60,16,0)')
    e.addColorStop(1, 'rgba(96,60,16,0.46)')
    g.fillStyle = e
    g.fillRect(0, 0, 500, 700)
    for (const [x1, y1, x2, y2] of [[0, 96, 70, 0], [500, 616, 428, 700]] as const) {
      g.strokeStyle = 'rgba(255,248,224,0.7)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke()
      g.strokeStyle = 'rgba(80,50,14,0.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x1 + 1.6, y1 + 1.2); g.lineTo(x2 + 1.6, y2 + 1.2); g.stroke()
    }
    publish('paper', c)
  })
}

/** Creased foil: long folds everywhere, short puckers running in from the two crimped ends. Mid grey is flat. */
export function ensureFoil(): void {
  once('foil', () => {
    const W = 400, H = 608
    const [c, g] = sheet(W, H), r = seeded(607)
    g.fillStyle = '#808080'
    g.fillRect(0, 0, W, H)
    const fold = (x: number, y: number, a: number, len: number, w: number, k: number): void => {
      g.save()
      g.translate(x, y)
      g.rotate(a)
      const lit = g.createLinearGradient(0, -w, 0, w)
      const side = r() < 0.5 ? ['255,255,255', '0,0,0'] : ['0,0,0', '255,255,255']
      lit.addColorStop(0, `rgba(${side[0]},0)`); lit.addColorStop(0.47, `rgba(${side[0]},${k})`)
      lit.addColorStop(0.53, `rgba(${side[1]},${k})`); lit.addColorStop(1, `rgba(${side[1]},0)`)
      g.fillStyle = lit
      // a fold runs out to nothing at both ends
      g.beginPath(); g.moveTo(-len / 2, 0); g.quadraticCurveTo(0, -w * 1.3, len / 2, 0); g.quadraticCurveTo(0, w * 1.3, -len / 2, 0); g.fill()
      g.restore()
    }
    for (let i = 0; i < 46; i++) fold(r() * W, r() * H, r() * Math.PI, 120 + r() * 300, 14 + r() * 44, 0.1 + r() * 0.2)
    for (let i = 0; i < 90; i++) fold(r() * W, r() * H, r() * Math.PI, 30 + r() * 110, 3 + r() * 10, 0.12 + r() * 0.26)
    for (const end of [0, 1]) for (let i = 0; i < 60; i++) {
      const len = 50 + r() * r() * 170
      fold(r() * W, end ? H - 40 - len * 0.4 : 40 + len * 0.4, Math.PI / 2 + (r() - 0.5) * 0.3, len, 3 + r() * 8, 0.16 + r() * 0.3)
    }
    publish('foil', c)
  })
}

/** Make sure the textures a card needs exist. Cheap after the first call. */
export function ensureArt(need: { finish?: string | undefined; legend?: boolean }): void {
  if (need.legend) paper()
  if (!need.finish) return
  stars()
  if (need.finish === 'holo') skate()
  else if (need.finish === 'prism') shards()
  else if (need.finish === 'gold') brush()
  else { brush(); skate() }
}
