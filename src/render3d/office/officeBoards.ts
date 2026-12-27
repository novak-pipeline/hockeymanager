// The Office — what the screens, the whiteboard, the paper and the framed sweater say (round 5).
//
// Canvas painting only. Every line comes from the views the desk already shows (dashboard, tactics, inbox), so nothing
// here can tell the GM something he has not been told yet. Each painter takes plain data and returns a texture.
import * as THREE from 'three'

const UI = 'Inter, "Segoe UI", sans-serif'
const MK = '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive'
const SERIF = 'Georgia, "Times New Roman", serif'
const BLOCK = 'Bahnschrift, "Arial Narrow", Impact, sans-serif'

export type Crest = CanvasImageSource | null
export interface ClubColours { primary: number; secondary: number }

export interface BoardStanding { abbr: string; gp: number; pts: number; me: boolean }
export interface TvBoard {
  kicker: string
  /** the last game, home side on the right as on a broadcast bug */
  result?: { away: string; home: string; awayGoals: number; homeGoals: number; tag: string; when: string }
  /** shown large when there is no result (day one, the summer) */
  title?: string
  sub?: string
  next?: string
  tableTitle?: string
  table: BoardStanding[]
}
export interface WhiteBoardText {
  heading: string
  games: Array<{ day: string; opp: string; home: boolean }>
  forwards: string[][]
  defence: string[][]
  goalies: string[]
  note?: string
}
export interface MonitorText {
  club: string
  date: string
  record: string
  next: string
  cont: string
  unread: number
  mail: Array<{ headline: string; read: boolean }>
}

const css = (c: number): string => `#${(c >>> 0).toString(16).padStart(6, '0').slice(-6)}`
const lum = (c: number): number => (0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255)) / 255
/** The club colour as a fill that white type can sit on. */
export function deep(c: number, max = 0.32): number {
  const l = lum(c)
  if (l <= max) return c
  const k = max / l
  return (Math.round(((c >> 16) & 255) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k)
}
/** Of the club's two colours, the one that reads on a dark ground. */
export function accentOf(c: ClubColours): number {
  if (lum(c.secondary) > 0.25) return c.secondary
  return lum(c.primary) > 0.25 ? c.primary : 0xd9dde4
}

function sheet(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, gltf: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = !gltf
  return t
}

/** Shrink the type until the line fits; past the floor, cut it at a word. */
function fit(g: CanvasRenderingContext2D, s: string, x: number, y: number, max: number, px: number, font: (px: number) => string, min = px * 0.6): void {
  let p = px
  for (g.font = font(p); g.measureText(s).width > max && p > min; g.font = font(p)) p -= 2
  let t = s
  while (g.measureText(t).width > max && t.includes(' ')) t = `${t.slice(0, t.lastIndexOf(' ')).replace(/[,;:–-]$/, '')}…`.replace(/……$/, '…').replace(/ ?…(?=…)/, '')
  g.fillText(t, x, y)
}

function wrap(g: CanvasRenderingContext2D, s: string, max: number, lines: number): string[] {
  const out: string[] = []
  let cur = ''
  for (const w of s.split(/\s+/)) {
    if (cur && g.measureText(`${cur} ${w}`).width > max) { out.push(cur); cur = w } else cur = cur ? `${cur} ${w}` : w
  }
  if (cur) out.push(cur)
  if (out.length > lines) { out.length = lines; out[lines - 1] = `${out[lines - 1]!.replace(/[,;:.]$/, '')}…` }
  return out
}

function crestAt(g: CanvasRenderingContext2D, crest: Crest, cx: number, cy: number, size: number, alpha = 1): void {
  if (!crest) return
  const c = crest as { width: number; height: number }
  const k = size / Math.max(c.width, c.height)
  g.save(); g.globalAlpha = alpha
  g.drawImage(crest, cx - (c.width * k) / 2, cy - (c.height * k) / 2, c.width * k, c.height * k)
  g.restore()
}

/** The television: last night's score as a broadcast card, the division beside it. */
export function tvTexture(b: TvBoard, c: ClubColours, crest: Crest): THREE.CanvasTexture {
  const W = 1536, H = 864
  return sheet(W, H, (g) => {
    const P = css(deep(c.primary)), A = css(accentOf(c))
    const bg = g.createLinearGradient(0, 0, W, H)
    bg.addColorStop(0, P); bg.addColorStop(0.75, '#0a0d14')
    g.fillStyle = bg; g.fillRect(0, 0, W, H)
    crestAt(g, crest, 480, 470, 900, 0.1)
    g.fillStyle = A; g.fillRect(0, 0, W, 8)
    g.textBaseline = 'alphabetic'; g.textAlign = 'left'
    const tableW = b.table.length ? 470 : 0
    const mainW = W - tableW - 140
    g.fillStyle = A; fit(g, b.kicker.toUpperCase(), 70, 96, mainW, 38, (p) => `700 ${p}px ${UI}`)
    if (b.result) {
      const r = b.result
      const mid = 70 + mainW / 2
      const side = (abbr: string, goals: number, x: number, won: boolean): void => {
        g.textAlign = 'center'
        g.fillStyle = won ? '#ffffff' : 'rgba(255,255,255,0.6)'
        g.font = `800 270px ${BLOCK}`; g.fillText(String(goals), x, 480)
        g.font = `700 92px ${UI}`; g.fillText(abbr, x, 240)
      }
      side(r.away, r.awayGoals, mid - mainW * 0.26, r.awayGoals > r.homeGoals)
      side(r.home, r.homeGoals, mid + mainW * 0.26, r.homeGoals > r.awayGoals)
      g.fillStyle = 'rgba(255,255,255,0.75)'; g.font = `700 46px ${UI}`; g.fillText(r.tag, mid, 400)
      g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = `500 36px ${UI}`; g.fillText(r.when, mid, 575)
    } else {
      crestAt(g, crest, 70 + mainW / 2, 330, 340)
      g.textAlign = 'center'; g.fillStyle = '#fff'
      fit(g, b.title ?? '', 70 + mainW / 2, 600, mainW, 84, (p) => `800 ${p}px ${UI}`)
      g.fillStyle = 'rgba(255,255,255,0.7)'; if (b.sub) fit(g, b.sub, 70 + mainW / 2, 662, mainW, 40, (p) => `500 ${p}px ${UI}`)
    }
    if (b.next) {
      g.fillStyle = 'rgba(0,0,0,0.42)'; g.fillRect(0, H - 116, W, 116)
      g.textAlign = 'left'; g.fillStyle = A; g.font = `700 32px ${UI}`; g.fillText('NEXT', 70, H - 47)
      g.fillStyle = '#fff'; fit(g, b.next, 180, H - 44, W - 250, 42, (p) => `600 ${p}px ${UI}`)
    }
    if (b.table.length) {
      const x = W - tableW - 40
      g.fillStyle = 'rgba(0,0,0,0.38)'; g.fillRect(x, 50, tableW, 676)
      g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,0.7)'; fit(g, (b.tableTitle ?? '').toUpperCase(), x + 26, 98, 260, 28, (p) => `700 ${p}px ${UI}`)
      g.textAlign = 'right'; g.font = `600 26px ${UI}`; g.fillText('GP', x + tableW - 130, 98); g.fillText('PTS', x + tableW - 26, 98)
      const rows = b.table.slice(0, 8), step = 600 / Math.max(6, rows.length)
      rows.forEach((r, i) => {
        const y = 124 + i * step
        if (r.me) { g.fillStyle = A; g.fillRect(x, y, 8, step - 8); g.fillStyle = 'rgba(255,255,255,0.13)'; g.fillRect(x, y, tableW, step - 8) }
        g.fillStyle = r.me ? '#fff' : 'rgba(255,255,255,0.82)'
        g.font = `${r.me ? 800 : 600} 42px ${UI}`; g.textAlign = 'left'
        g.fillText(`${i + 1}`, x + 26, y + step / 2 + 12); g.fillText(r.abbr, x + 82, y + step / 2 + 12)
        g.textAlign = 'right'; g.fillText(String(r.gp), x + tableW - 130, y + step / 2 + 12); g.fillText(String(r.pts), x + tableW - 26, y + step / 2 + 12)
      })
    }
  }, true)
}

/** The coach's whiteboard: the next games down the left, the lines on the right, in marker. */
export function whiteboardTexture(b: WhiteBoardText): THREE.CanvasTexture {
  return sheet(1536, 1024, (g) => {
    g.fillStyle = '#eef0ee'; g.fillRect(0, 0, 1536, 1024)
    // old marker never quite wipes off
    g.save(); g.globalAlpha = 0.05; g.strokeStyle = '#39507e'; g.lineWidth = 46; g.lineCap = 'round'
    for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(80 + i * 150, 210 + (i % 4) * 190); g.quadraticCurveTo(230 + i * 150, 170 + (i % 3) * 210, 330 + i * 140, 250 + (i % 4) * 180); g.stroke() }
    g.restore()
    g.textBaseline = 'alphabetic'; g.textAlign = 'left'
    const red = '#b0232b', blue = '#1d3a86', ink = '#1c1d20', green = '#26663a'
    g.fillStyle = red; fit(g, b.heading, 60, 108, 1400, 68, (p) => `700 ${p}px ${MK}`)
    g.strokeStyle = red; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(60, 134); g.quadraticCurveTo(480, 146, 900, 131); g.stroke()
    const split = b.games.length ? 560 : 60
    if (b.games.length) {
      g.fillStyle = ink; g.font = `600 42px ${MK}`; g.fillText('Next up', 60, 218)
      b.games.slice(0, 6).forEach((m, i) => {
        const y = 300 + i * 104
        g.fillStyle = m.home ? blue : ink
        g.font = `600 40px ${MK}`; g.fillText(m.day, 60, y)
        fit(g, `${m.home ? 'vs' : '@'} ${m.opp}`, 238, y, 270, 48, (p) => `700 ${p}px ${MK}`)
        if (m.home) { g.strokeStyle = blue; g.lineWidth = 4; g.beginPath(); g.ellipse(228 + 130, y - 14, 152, 40, -0.03, 0.2, Math.PI * 2 + 0.05); g.stroke() }
      })
      g.strokeStyle = 'rgba(28,29,32,0.4)'; g.lineWidth = 4; g.beginPath(); g.moveTo(524, 186); g.lineTo(520, 960); g.stroke()
    }
    let y = 236
    b.forwards.slice(0, 4).forEach((l, i) => { g.fillStyle = blue; fit(g, `${i + 1}.  ${l.join(' – ')}`, split + 10, y, 1470 - split, 47, (p) => `600 ${p}px ${MK}`); y += 88 })
    y += 26
    b.defence.slice(0, 3).forEach((l, i) => { g.fillStyle = ink; fit(g, `D${i + 1}  ${l.join(' – ')}`, split + 10, y, 1470 - split, 45, (p) => `600 ${p}px ${MK}`); y += 84 })
    g.fillStyle = green; fit(g, `G  ${b.goalies.slice(0, 2).join(' / ')}`, split + 10, y + 20, 1470 - split, 45, (p) => `600 ${p}px ${MK}`)
    if (b.note) { g.save(); g.translate(1470, 984); g.rotate(-0.02); g.textAlign = 'right'; g.fillStyle = red; fit(g, b.note, 0, 0, 900, 42, (p) => `600 ${p}px ${MK}`); g.restore() }
  }, false)
}

/** The desk monitor: the game's own home screen in small, with the real unread mail. */
export function monitorTexture(m: MonitorText, c: ClubColours, crest: Crest): THREE.CanvasTexture {
  return sheet(1600, 900, (g) => {
    const A = css(accentOf(c)), P = css(deep(c.primary))
    g.fillStyle = '#0b0d11'; g.fillRect(0, 0, 1600, 900)
    const top = g.createLinearGradient(0, 0, 1600, 0); top.addColorStop(0, P); top.addColorStop(1, '#10131a')
    g.fillStyle = top; g.fillRect(0, 0, 1600, 210)
    crestAt(g, crest, 120, 105, 150)
    g.textBaseline = 'alphabetic'; g.textAlign = 'left'
    g.fillStyle = '#fff'; fit(g, m.club, 220, 100, 860, 64, (p) => `800 ${p}px ${UI}`)
    g.fillStyle = 'rgba(255,255,255,0.75)'; fit(g, [m.date, m.record].filter(Boolean).join('  ·  '), 220, 156, 860, 34, (p) => `500 ${p}px ${UI}`)
    g.fillStyle = A; g.beginPath(); g.roundRect(1140, 66, 410, 80, 14); g.fill()
    g.fillStyle = lum(accentOf(c)) > 0.45 ? '#10131a' : '#fff'; g.textAlign = 'center'; fit(g, m.cont, 1345, 118, 370, 34, (p) => `700 ${p}px ${UI}`)
    g.textAlign = 'left'
    g.fillStyle = '#171b24'; g.beginPath(); g.roundRect(50, 250, 960, 600, 16); g.fill(); g.beginPath(); g.roundRect(1040, 250, 510, 600, 16); g.fill()
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = `700 28px ${UI}`; g.fillText('INBOX', 90, 312); g.fillText('NEXT GAME', 1080, 312)
    if (m.unread > 0) { g.fillStyle = '#e0483e'; g.beginPath(); g.roundRect(200, 282, 24 + String(m.unread).length * 20, 40, 20); g.fill(); g.fillStyle = '#fff'; g.font = `700 26px ${UI}`; g.fillText(String(m.unread), 212, 312) }
    m.mail.slice(0, 5).forEach((it, i) => {
      const y = 350 + i * 98
      g.fillStyle = it.read ? '#1c212c' : '#262d3b'; g.beginPath(); g.roundRect(80, y, 900, 84, 10); g.fill()
      if (!it.read) { g.fillStyle = A; g.fillRect(80, y + 10, 6, 64) }
      g.fillStyle = it.read ? 'rgba(255,255,255,0.55)' : '#fff'; fit(g, it.headline, 112, y + 53, 840, 32, (p) => `${it.read ? 500 : 650} ${p}px ${UI}`)
    })
    if (!m.mail.length) { g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = `500 32px ${UI}`; g.fillText('No mail', 90, 400) }
    g.fillStyle = '#fff'; g.font = `700 46px ${UI}`
    wrap(g, m.next, 430, 4).forEach((l, i) => g.fillText(l, 1080, 384 + i * 58))
  }, true)
}

/** The local paper, folded on the coffee table: the outlet that covers the club, its latest story. */
export function paperTexture(p: { outlet: string; headline: string; date: string }, c: ClubColours, crest: Crest): THREE.CanvasTexture {
  return sheet(820, 1080, (g) => {
    g.fillStyle = '#e6e1d4'; g.fillRect(0, 0, 820, 1080)
    g.textBaseline = 'alphabetic'; g.textAlign = 'center'; g.fillStyle = '#16151a'
    fit(g, p.outlet, 410, 112, 740, 76, (x) => `700 ${x}px ${SERIF}`)
    g.fillRect(40, 134, 740, 4); g.fillRect(40, 176, 740, 2)
    g.font = `500 24px ${SERIF}`; g.fillText(p.date, 410, 166)
    g.font = `700 76px ${SERIF}`
    const lines = wrap(g, p.headline, 740, 4)
    lines.forEach((l, i) => g.fillText(l, 410, 262 + i * 80))
    const y = 262 + lines.length * 80 - 30
    const P = css(deep(c.primary))
    const gr = g.createLinearGradient(0, y, 0, y + 330); gr.addColorStop(0, P); gr.addColorStop(1, '#14161c')
    g.fillStyle = gr; g.fillRect(40, y, 440, 330)
    crestAt(g, crest, 260, y + 165, 260)
    // body type, too small to read from anywhere in the room
    g.fillStyle = 'rgba(30,28,34,0.5)'
    const col = (x: number, y0: number, w: number): void => { for (let k = y0; k < 1040; k += 13) g.fillRect(x, k, w * ((k * 7919) % 97 < 12 ? 0.55 : 1), 4) }
    col(505, y + 4, 275); col(40, y + 356, 210); col(270, y + 356, 210)
  }, false)
}

/** The back of a club sweater, laid out for a frame: body, sleeves, stripes, name and number, the folds of cloth. */
export function drawSweater(g: CanvasRenderingContext2D, W: number, H: number, s: { number: string; name: string }, c: ClubColours): void {
  const P = css(c.primary), S = css(accentOf(c) === c.primary ? 0xf4f2ea : accentOf(c))
  const ink = lum(c.primary) > 0.55 ? '#14161c' : '#f7f5ee'
  const X = (u: number): number => W * u, Y = (v: number): number => H * v
  const body = new Path2D()
  body.moveTo(X(0.37), Y(0.08)); body.quadraticCurveTo(X(0.5), Y(0.125), X(0.63), Y(0.08))
  body.lineTo(X(0.76), Y(0.13)); body.quadraticCurveTo(X(0.84), Y(0.17), X(0.87), Y(0.28)); body.lineTo(X(0.985), Y(0.73))
  body.lineTo(X(0.85), Y(0.785)); body.lineTo(X(0.755), Y(0.46)); body.lineTo(X(0.765), Y(0.93)); body.quadraticCurveTo(X(0.5), Y(0.965), X(0.235), Y(0.93))
  body.lineTo(X(0.245), Y(0.46)); body.lineTo(X(0.15), Y(0.785)); body.lineTo(X(0.015), Y(0.73)); body.lineTo(X(0.13), Y(0.28)); body.quadraticCurveTo(X(0.16), Y(0.17), X(0.24), Y(0.13)); body.closePath()
  g.save()
  g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = W * 0.03; g.shadowOffsetY = H * 0.012
  g.fillStyle = P; g.fill(body); g.restore()
  g.save(); g.clip(body)
  g.fillStyle = S; g.fillRect(X(0.22), Y(0.805), X(0.56), Y(0.05)); g.fillStyle = ink; g.fillRect(X(0.22), Y(0.79), X(0.56), Y(0.012)); g.fillRect(X(0.22), Y(0.858), X(0.56), Y(0.012))
  for (const sg of [-1, 1]) {
    g.save(); g.translate(X(0.5 + sg * 0.4), Y(0.6)); g.rotate(-sg * 0.27)
    g.fillStyle = S; g.fillRect(-X(0.1), -Y(0.025), X(0.2), Y(0.05)); g.fillStyle = ink; g.fillRect(-X(0.1), -Y(0.04), X(0.2), Y(0.012)); g.fillRect(-X(0.1), Y(0.028), X(0.2), Y(0.012))
    g.restore()
  }
  // cloth: soft folds from the shoulders and a darker underarm
  for (const [x, w, a] of [[0.29, 0.05, 0.2], [0.36, 0.04, -0.07], [0.68, 0.05, 0.17], [0.62, 0.04, -0.07], [0.5, 0.03, 0.06], [0.13, 0.05, 0.16], [0.88, 0.05, 0.16]] as const) {
    const gr = g.createLinearGradient(X(x - w), 0, X(x + w), 0); const k = a > 0 ? '0,0,0' : '255,255,255'
    gr.addColorStop(0, `rgba(${k},0)`); gr.addColorStop(0.5, `rgba(${k},${Math.abs(a)})`); gr.addColorStop(1, `rgba(${k},0)`)
    g.fillStyle = gr; g.fillRect(X(x - w), 0, X(w * 2), H)
  }
  g.restore()
  g.strokeStyle = S; g.lineWidth = W * 0.016; g.beginPath(); g.moveTo(X(0.37), Y(0.082)); g.quadraticCurveTo(X(0.5), Y(0.135), X(0.63), Y(0.082)); g.stroke()
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'
  g.lineJoin = 'round'
  const word = (t: string, y: number, px: number, max: number, sw: number): void => {
    let p = px
    for (g.font = `800 ${p}px ${BLOCK}`; g.measureText(t).width > max && p > 8; g.font = `800 ${p}px ${BLOCK}`) p -= 2
    g.strokeStyle = S; g.lineWidth = sw; g.strokeText(t, X(0.5), y); g.fillStyle = ink; g.fillText(t, X(0.5), y)
  }
  if (s.name) word(s.name.toUpperCase(), Y(0.285), H * 0.085, X(0.44), W * 0.006)
  if (s.number) word(s.number, Y(0.68), H * 0.43, X(0.44), W * 0.022)
}

/** The framed sweater on the lounge wall: a man's, seen from behind; no man, the club's own from the front, crest on the chest. */
export function sweaterTexture(s: { number: string; name: string }, c: ClubColours, crest: Crest = null): THREE.CanvasTexture {
  return sheet(1024, 1100, (g) => {
    const bg = g.createRadialGradient(512, 420, 60, 512, 520, 760); bg.addColorStop(0, '#33363d'); bg.addColorStop(1, '#15171b')
    g.fillStyle = bg; g.fillRect(0, 0, 1024, 1100)
    g.save(); g.translate(52, 60); drawSweater(g, 920, 1000, s, c); if (!s.number) crestAt(g, crest, 460, 470, 330); g.restore()
  }, false)
}

/** A round rug: the club's crest on its own colour, bound in the second one. */
export function crestRugTexture(c: ClubColours, crest: Crest): THREE.CanvasTexture {
  return sheet(1024, 1024, (g) => {
    g.fillStyle = css(accentOf(c)); g.fillRect(0, 0, 1024, 1024)
    g.fillStyle = css(deep(c.primary, 0.4)); g.beginPath(); g.arc(512, 512, 466, 0, Math.PI * 2); g.fill()
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 5; g.beginPath(); g.arc(512, 512, 440, 0, Math.PI * 2); g.stroke()
    crestAt(g, crest, 512, 512, 640)
    // tufted wool, not vinyl: a fine speckle over everything
    const im = g.getImageData(0, 0, 1024, 1024), d = im.data
    let s = 11
    for (let i = 0; i < d.length; i += 4) { s = (s * 16807) % 2147483647; const k = 0.8 + 0.28 * (s / 2147483647); d[i]! *= k; d[i + 1]! *= k; d[i + 2]! *= k }
    g.putImageData(im, 0, 0)
  }, true)
}

/** A crest printed or embroidered on a plain ground (the board in the centre niche). */
export function crestTexture(crest: Crest, px = 512): THREE.CanvasTexture {
  return sheet(px, px, (g) => { g.clearRect(0, 0, px, px); crestAt(g, crest, px / 2, px / 2, px * 0.98) }, false)
}
