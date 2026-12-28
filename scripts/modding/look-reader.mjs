/**
 * Reads plain words off a face picture: hair colour, hair kind, beard. Simple measuring on the processor: where the eyes sit
 * is only used to know which part is hair, cheek and chin, and is thrown away; nothing about the shape of a face is kept.
 * Used by read-looks.mjs; the words are the ones in src/domain/manLook.ts.
 */
import { inflateSync } from 'node:zlib'

/** A PNG of any common kind as RGBA, or null when it is no PNG or a broken one. */
export function readPng(buf) {
  if (buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) return null
  let at = 8, w = 0, h = 0, kind = 0, bits = 8, laced = 0, pal = null, clear = null
  const parts = []
  while (at + 8 <= buf.length) {
    const n = buf.readUInt32BE(at), type = buf.toString('latin1', at + 4, at + 8), d = buf.subarray(at + 8, at + 8 + n)
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); bits = d[8]; kind = d[9]; laced = d[12] }
    else if (type === 'PLTE') pal = d
    else if (type === 'tRNS') clear = d
    else if (type === 'IDAT') parts.push(d)
    else if (type === 'IEND') break
    at += n + 12
  }
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind]
  if (!ch || !w || !h || w * h > 4e7 || (kind === 3 && !pal)) return null
  let raw
  try { raw = inflateSync(Buffer.concat(parts)) } catch { return null }
  const data = new Uint8Array(w * h * 4), step = Math.max(1, (ch * bits) >> 3)
  let from = 0
  // (an interlaced file is seven small pictures, each a sieve of the whole)
  for (const [x0, y0, dx, dy] of laced ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]] : [[0, 0, 1, 1]]) {
    const W = Math.ceil((w - x0) / dx), H = Math.ceil((h - y0) / dy), row = Math.ceil((W * ch * bits) / 8)
    if (W <= 0 || H <= 0) continue
    if (raw.length < from + (row + 1) * H) return null
    let last = new Uint8Array(row)
    for (let y = 0; y < H; y++, from += row + 1) {
      const f = raw[from], px = new Uint8Array(row)
      for (let x = 0; x < row; x++) {
        const a = x >= step ? px[x - step] : 0, b = last[x], c = x >= step ? last[x - step] : 0
        let p = 0
        if (f === 1) p = a
        else if (f === 2) p = b
        else if (f === 3) p = (a + b) >> 1
        else if (f === 4) { const q = a + b - c, da = Math.abs(q - a), db = Math.abs(q - b), dc = Math.abs(q - c); p = da <= db && da <= dc ? a : db <= dc ? b : c }
        px[x] = raw[from + 1 + x] + p
      }
      last = px
      const get = (k) => (bits === 8 ? px[k] : bits === 16 ? px[k * 2] : (px[(k * bits) >> 3] >> (8 - bits - ((k * bits) & 7))) & ((1 << bits) - 1)), full = bits < 8 && kind === 0 ? 255 / ((1 << bits) - 1) : 1
      for (let x = 0; x < W; x++) {
        const o = ((y0 + y * dy) * w + x0 + x * dx) * 4, s = x * ch
        if (kind === 3) { const k = get(s); data[o] = pal[k * 3]; data[o + 1] = pal[k * 3 + 1]; data[o + 2] = pal[k * 3 + 2]; data[o + 3] = clear && k < clear.length ? clear[k] : 255 }
        else if (ch < 3) { data[o] = data[o + 1] = data[o + 2] = get(s) * full; data[o + 3] = ch === 2 ? get(s + 1) : 255 }
        else { data[o] = get(s); data[o + 1] = get(s + 1); data[o + 2] = get(s + 2); data[o + 3] = ch === 4 ? get(s + 3) : 255 }
      }
    }
  }
  return { w, h, data }
}

const lin = Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4))
const cube = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
const mid = (a, q = 0.5) => { if (!a.length) return NaN; const s = Float64Array.from(a).sort(); return s[Math.min(s.length - 1, Math.floor(q * s.length))] }

/** The picture at about 200 px high, in Lab, with what is him and what is backdrop. */
function plate({ w, h, data }) {
  const s = Math.max(1, h / 200), W = Math.floor(w / s), H = Math.floor(h / s), L = new Float32Array(W * H), A = new Float32Array(W * H), B = new Float32Array(W * H), him = new Uint8Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, a = 0, n = 0
    for (let v = Math.floor(y * s); v < Math.min(h, Math.max(Math.floor(y * s) + 1, Math.floor((y + 1) * s))); v++) for (let u = Math.floor(x * s); u < Math.min(w, Math.max(Math.floor(x * s) + 1, Math.floor((x + 1) * s))); u++) {
      const o = (v * w + u) * 4, k = data[o + 3]; r += lin[data[o]] * k; g += lin[data[o + 1]] * k; b += lin[data[o + 2]] * k; a += k; n++
    }
    const i = y * W + x
    him[i] = a / n > 170 ? 1 : 0
    if (!a) { L[i] = 100; continue }
    r /= a; g /= a; b /= a
    const X = cube((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), Y = cube(0.2126 * r + 0.7152 * g + 0.0722 * b), Z = cube((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089)
    L[i] = 116 * Y - 16; A[i] = 500 * (X - Y); B[i] = 200 * (Y - Z)
  }
  return { W, H, L, A, B, him }
}

/** A picture that was never cut out: a plain backdrop is taken away from the top and sides; a photo of a rink is not (false). */
function cutOut(p) {
  const { W, H, L, A, B, him } = p, all = W * H
  let out = 0
  for (let i = 0; i < all; i++) if (!him[i]) out++
  if (out > all * 0.05) return true
  const edge = []
  for (let x = 0; x < W; x++) edge.push(x)
  for (let y = 0; y < H * 0.45; y++) edge.push(y * W, y * W + W - 1)
  const l = mid(edge.map((i) => L[i])), a = mid(edge.map((i) => A[i])), b = mid(edge.map((i) => B[i])), same = (i, d) => Math.hypot(L[i] - l, A[i] - a, B[i] - b) < d
  if (edge.filter((i) => same(i, 10)).length < edge.length * 0.8) return false
  const todo = edge.filter((i) => same(i, 12))
  for (const i of todo) him[i] = 0
  while (todo.length) {
    const i = todo.pop(), x = i % W
    for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < all && him[j] && same(j, 12)) { him[j] = 0; todo.push(j) }
  }
  return true
}

/** Sums over a box in no time. */
function sums(p, f) {
  const { W, H } = p, s = new Float64Array((W + 1) * (H + 1))
  for (let y = 0; y < H; y++) { let r = 0; for (let x = 0; x < W; x++) { r += f(y * W + x); s[(y + 1) * (W + 1) + x + 1] = s[y * (W + 1) + x + 1] + r } }
  return (x0, y0, x1, y1) => {
    const a = Math.max(0, Math.round(x0)), b = Math.max(0, Math.round(y0)), c = Math.min(W, Math.round(x1)), d = Math.min(H, Math.round(y1))
    if (c <= a || d <= b) return 0
    return (s[d * (W + 1) + c] - s[b * (W + 1) + c] - s[d * (W + 1) + a] + s[b * (W + 1) + a]) / ((c - a) * (d - b))
  }
}

/** Where the head sits: between his eyes, and how far they are apart. Two dark spots on skin, cheeks and brow between; null when nothing looks like a face from the front. */
function place(p) {
  const { W, H, L, A, B, him } = p
  const light = sums(p, (i) => L[i]), skin = sums(p, (i) => (him[i] && A[i] > 3 && B[i] > 2 && A[i] < 38 && B[i] < 45 && L[i] > 18 ? 1 : 0)), red = sums(p, (i) => A[i]), body = sums(p, (i) => him[i])
  // (the middle of his outline, row by row, for the head only)
  let top = 0
  while (top < H && body(0, top, W, top + 1) < 0.04) top++
  if (top > H * 0.7) return null
  let best = null
  for (let d = 12; d <= 76; d += d < 24 ? 1 : 2) for (let y = Math.max(top + d * 0.8, d); y < Math.min(H - d * 1.2, top + d * 3.2); y += 1) for (let x = d * 0.8; x < W - d * 0.8; x += 1) {
    if (skin(x - 0.2 * d, y - 0.1 * d, x + 0.2 * d, y + 0.5 * d) < 0.7) continue
    const cheek = (sx) => light(x + sx * d - 0.18 * d, y + 0.38 * d, x + sx * d + 0.18 * d, y + 0.62 * d), cl = cheek(-0.5), cr = cheek(0.5)
    // (some hold their head a little to one side)
    let l = 0, r = 0, dark = -99
    for (const t of [0, -0.12, 0.12]) {
      const a = light(x - 0.7 * d, y - (0.1 + t) * d, x - 0.3 * d, y + (0.1 - t) * d), b = light(x + 0.3 * d, y - (0.1 - t) * d, x + 0.7 * d, y + (0.1 + t) * d), k = Math.min(cl - a, cr - b) - Math.abs(t) * 20
      if (k > dark) { dark = k; l = a; r = b }
    }
    if (dark < 3) continue
    const nose = light(x - 0.12 * d, y, x + 0.12 * d, y + 0.5 * d)
    dark = Math.min(dark, nose - (l + r) / 2 + 4)
    if (dark < 3) continue
    const onSkin = skin(x - 0.75 * d, y + 0.25 * d, x + 0.75 * d, y + 0.7 * d)
    if (onSkin < 0.6) continue
    const lips = red(x - 0.3 * d, y + 1.0 * d, x + 0.3 * d, y + 1.2 * d) - red(x - 0.3 * d, y + 0.35 * d, x + 0.3 * d, y + 0.6 * d)
    // (as wide as he is: the outline ends a little past the ears, except where there is hair)
    let left = Math.round(x), right = left; const row = Math.round(y + 0.35 * d) * W
    while (left > 0 && him[row + left]) left--
    while (right < W - 1 && him[row + right]) right++
    const wide = (right - left) / d, off = Math.abs((left + right) / 2 - x) / d
    // (a corner of the fringe is dark too, but over an eye there is brow and forehead again; and the eyes sit about half way down a head)
    const over = Math.min(light(x - 0.62 * d, y - 0.62 * d, x - 0.3 * d, y - 0.42 * d) - l, light(x + 0.3 * d, y - 0.62 * d, x + 0.62 * d, y - 0.42 * d) - r), high = Math.max(0, Math.abs((y - top) / d - 1.85) - 0.3)
    const score = Math.min(dark, 28) + 0.8 * Math.max(-8, Math.min(14, over)) - 20 * high + 26 * onSkin + 0.9 * Math.min(12, Math.max(-6, lips)) - 0.35 * Math.abs(l - r) - 0.25 * Math.abs(cl - cr) - 14 * off - 11 * Math.abs(wide - 2.45)
    if (!best || score > best.score) best = { x, y, d, score }
  }
  return best && best.score > 30 ? { ...best, top } : null
}

/** The numbers the words come from; null = no face to read. Lengths are in eye distances, lights as steps against his own cheek. */
export function measure(image) {
  const p = plate(image)
  if (!cutOut(p)) return null
  const at = place(p)
  if (!at) return null
  const { W, H, L, A, B, him } = p, { x: cx, y: cy, d } = at
  const each = (x0, y0, x1, y1, f) => { for (let y = Math.max(0, Math.round(cy + y0 * d)); y < Math.min(H, cy + y1 * d); y++) for (let x = Math.max(0, Math.round(cx + x0 * d)); x < Math.min(W, cx + x1 * d); x++) f(y * W + x, (x - cx) / d, (y - cy) / d) }
  const pick = (boxes, keep = () => true) => { const l = [], a = [], b = []; for (const q of boxes) each(...q, (i) => { if (him[i] && keep(i)) { l.push(L[i]); a.push(A[i]); b.push(B[i]) } }); return { l: mid(l), a: mid(a), b: mid(b), lo: mid(l, 0.25), n: l.length } }
  const cheek = pick([[-0.62, 0.35, -0.35, 0.65], [0.35, 0.35, 0.62, 0.65]]), brow = pick([[-0.35, -0.6, 0.35, -0.4]])
  const far = (i, c = cheek) => Math.hypot((L[i] - c.l) * 0.8, (A[i] - c.a) * 1.3, (B[i] - c.b) * 1.1)
  // hair: what is not skin above his brow
  const all = pick([[-1.1, -2.3, 1.1, -0.85]]), hair = pick([[-1.0, -2.3, 1.0, -0.85]], (i) => far(i) > 15 && (L[i] < cheek.l - 6 || Math.abs(A[i] - cheek.a) + Math.abs(B[i] - cheek.b) > 14))
  const cover = all.n ? hair.n / all.n : 0, like = (i) => Math.hypot((L[i] - hair.l) * 0.6, A[i] - hair.a, B[i] - hair.b) < 20 && far(i) > 11
  let up = 0, line = 0
  each(-0.12, -2.6, 0.12, 0, (i, _x, y) => { if (him[i]) up = Math.min(up, y) })
  // (from the brow up the first row that is mostly hair)
  for (let y = -0.35; y > up; y -= 0.05) { let n = 0, k = 0; each(-0.45, y - 0.05, 0.45, y, (i) => { n++; if (like(i)) k++ }); if (n && k / n > 0.5) { line = y; break } }
  const share = (boxes) => { let n = 0, k = 0; for (const q of boxes) each(...q, (i) => { n++; if (him[i] && like(i)) k++ }); return n ? k / n : 0 }
  const two = (x0, y0, x1, y1) => [[-x1, y0, -x0, y1], [x0, y0, x1, y1]]
  const ear = share(two(1.1, -0.1, 1.6, 0.5)), nape = share(two(1.12, 0.7, 1.7, 1.35)), low = share(two(0.8, 1.6, 1.8, 2.4)), temple = share(two(0.95, -0.9, 1.5, -0.3)), lobe = share(two(0.95, 0.3, 1.35, 0.75)), over = share(two(0.35, -0.95, 0.95, -0.55)), front = share([[-0.6, -0.95, 0.6, -0.55]])
  // how rough its edge is and how busy it is inside: curls
  const rim = []
  for (let q = -70; q <= 70; q += 4) { const s = Math.sin(q * Math.PI / 180), c = -Math.cos(q * Math.PI / 180); let r = 3.2 * d; for (; r > d; r -= 0.5) { const x = Math.round(cx + s * r), y = Math.round(cy - 0.35 * d + c * r); if (x >= 0 && y >= 0 && x < W && y < H && him[y * W + x]) break } rim.push(r / d) }
  let rough = 0
  for (let i = 1; i < rim.length - 1; i++) rough += Math.abs(rim[i] - (rim[i - 1] + rim[i + 1]) / 2)
  rough /= rim.length - 2
  let busy = 0, m = 0
  each(-0.9, up + 0.1, 0.9, Math.min(line, -0.9), (i) => { if (i > W && i < W * (H - 1) && like(i) && him[i - 1] && him[i + 1] && him[i - W]) { busy += Math.abs(L[i] * 2 - L[i - 1] - L[i + 1]) + Math.abs(L[i] * 2 - L[i - W] - L[i + W]); m++ } })
  // which way the strands run: straight hair runs one way for a stretch, curls every way
  let run = 0, runs = 0
  const cell = Math.max(3, Math.round(d * 0.22))
  for (let y0 = Math.max(1, Math.round(cy + up * d)); y0 < cy + Math.min(line, -0.9) * d; y0 += cell) for (let x0 = Math.max(1, Math.round(cx - 0.9 * d)); x0 < cx + 0.9 * d; x0 += cell) {
    let xx = 0, yy = 0, xy = 0, n = 0
    for (let y = y0; y < Math.min(H - 1, y0 + cell); y++) for (let x = x0; x < Math.min(W - 1, x0 + cell); x++) { const i = y * W + x; if (!like(i) || !him[i - 1] || !him[i + 1] || !him[i - W] || !him[i + W]) continue; const u = L[i + 1] - L[i - 1], v = L[i + W] - L[i - W]; xx += u * u; yy += v * v; xy += u * v; n++ }
    if (n > cell * cell * 0.7 && xx + yy > n) { run += Math.hypot(xx - yy, 2 * xy) / (xx + yy); runs++ }
  }
  const wide = mid(rim.slice(4, 9).concat(rim.slice(-9, -4)))
  // beard: how much darker (or redder) than his cheek the lip, chin and jaw are
  // (hair is grainy, shade is smooth: how far a point stands off the four round it)
  const grain = (boxes) => { let g = 0, n = 0; for (const q of boxes) each(...q, (i) => { if (i > W && i < W * (H - 1) && him[i]) { g += Math.abs(L[i] * 4 - L[i - 1] - L[i + 1] - L[i - W] - L[i + W]) / 4; n++ } }); return n ? g / n : 0 }
  const smooth = grain([[-0.62, 0.35, -0.35, 0.65], [0.35, 0.35, 0.62, 0.65]])
  const part = (boxes) => { const q = pick(boxes); return { dark: cheek.l - q.l, low: cheek.l - q.lo, a: q.a - cheek.a, b: q.b - cheek.b, grain: grain(boxes) - smooth } }
  // (faces are longer or shorter: his mouth is the reddest and darkest band under the nose, the rest goes by it)
  let mouth = 1.1, most = -99
  for (let y = 0.88; y <= 1.36; y += 0.03) { let a = 0, n = 0; each(-0.26, y - 0.05, 0.26, y + 0.05, (i) => { a += A[i] - 0.35 * L[i]; n++ }); const k = a / n - 14 * Math.abs(y - 1.1); if (n && k > most) { most = k; mouth = y } }
  const v = mouth, dn = mouth / 1.1
  const lip = part([[-0.42, v - 0.28, -0.1, v - 0.17], [0.1, v - 0.28, 0.42, v - 0.17]]), chin = part([[-0.25, v + 0.36 * dn, 0.25, v + 0.58 * dn]]), under = part([[-0.18, v + 0.17, 0.18, v + 0.3]]), side = part(two(0.68, 0.9 * dn, 0.88, 1.25 * dn)), corner = part(two(0.42, v + 0.12, 0.62, v + 0.42 * dn)), neck = part([[-0.3, v + 1.0 * dn, 0.3, v + 1.2 * dn]]), rim_ = part([[-0.42, v - 0.2, -0.1, v - 0.11], [0.1, v - 0.2, 0.42, v - 0.11]]), fold = part(two(0.55, v - 0.32, 0.7, v - 0.17)), above = part(two(0.7, 0.35, 0.86, 0.6)), mid_ = part([[-0.09, v - 0.28, 0.09, v - 0.15]])
  // a moustache is a band over the lip darker than the skin beside it at the same height, and not red as the lip is
  let band = -99
  for (let y = v - 0.38; y < v - 0.08; y += 0.04) { const q = pick([[-0.4, y, -0.1, y + 0.05], [0.1, y, 0.4, y + 0.05]]), f = pick(two(0.56, y, 0.72, y + 0.05)); band = Math.max(band, Math.min(f.l - q.l, 40) - 1.5 * Math.max(0, q.a - f.a)) }
  const tail = part([[-0.3, v + 0.66 * dn, 0.3, v + 0.86 * dn]])
  return { d, at: [cx, cy], mouth, smooth, band: { v: band }, tail, cheek, brow, hair, cover, up, line, ear, nape, low, temple, lobe, over, front, rough, curl: runs ? 1 - run / runs : 0, busy: m ? busy / m : 0, wide, lip, chin, under, side, corner, neck, rim_, fold, above, mid_, score: at.score }
}

/** How much hair his lip, chin and jaw carry (0 bare, about 0.4 stubble, 0.8 a beard): each measure times these three, summed. Fitted by hand labels on 195 pictures. */
const HAIRY = {
  'rim_.low': [0.00861, 0.00502, 0.00393],
  'lip.dark': [0.00546, 0.00339, 0.00322],
  'lip.a': [0.00713, 0.00345, 0.00502],
  'lip.grain': [-0.00946, -0.02942, -0.03889],
  'mid_.low': [0.00002, -0.00039, 0.00003],
  'fold.low': [-0.00246, 0.00061, -0.00003],
  'fold.a': [-0.01364, -0.01481, -0.01708],
  'chin.dark': [0.00134, 0.00355, 0.00129],
  'chin.b': [0.00282, 0.00135, 0.00173],
  'chin.grain': [0.01713, 0.01953, 0.01522],
  'corner.low': [0.00140, 0.00365, 0.00469],
  'corner.a': [0.00408, 0.00496, 0.00491],
  'corner.grain': [0.03082, 0.07994, 0.07267],
  'side.low': [0.00156, 0.00076, 0.00192],
  'side.grain': [0.02479, 0.02285, 0.03314],
  'above.low': [-0.00502, -0.00530, -0.00617],
  'above.grain': [-0.04599, -0.12386, -0.12781],
  'neck.grain': [0.06485, 0.03399, 0.03329],
  'neck.b': [0.00893, 0.00491, 0.00518],
  'cheek.l': [-0.00601, -0.00501, -0.00472],
  'band.v': [0.00274, 0.00057, 0.00105],
  'tail.dark': [0.00113, 0.00233, 0.00199],
  'tail.grain': [0.01804, 0.01227, 0.00985],
  'tail.b': [-0.00133, 0.00016, -0.00073],
  start: [0.3877, 0.2741, 0.2506],
}

export function hairy(m) {
  const out = [...HAIRY.start]
  for (const [k, w] of Object.entries(HAIRY)) if (k !== 'start') { const [zone, what] = k.split('.'), v = m[zone][what]; for (let i = 0; i < 3; i++) out[i] += w[i] * (Number.isFinite(v) ? v : 0) }
  return out
}

/** Plain words for what was measured; a trait the picture does not show is 'unknown'. */
export function words(m) {
  const greyish = m && m.hair.l >= 40 && m.hair.a + m.hair.b <= 9
  // (blue hair is a helmet; cheeks full of lines are behind a cage, and grey hair over them is a white helmet)
  if (!m || m.hair.b < -6 || m.smooth > (greyish ? 1.9 : 8)) return { hair: 'unknown', cut: 'unknown', beard: 'unknown' }
  const read = hairy(m), [, chin, jaw] = read
  // a smile throws a shadow over the lip that looks like a moustache: his jaw line and the colour beside his mouth tell (fitted on 68 men, half of them smilers)
  const real = 1.01 - 0.1879 * m.rim_.grain + 0.0827 * m.side.a > 0, lip = real ? read[0] : Math.min(read[0], Math.max(chin, jaw)), all = (lip + chin + jaw) / 3
  // (hair on the jaw too is a beard whatever the lip carries; a dark chin that stands out from the jaw goes with the lip)
  const beard = lip > 0.4 && lip - Math.max(chin, jaw) > 0.2 && jaw < 0.565 && !(m.chin.dark > 20 && chin - jaw > 0.085) ? 'moustache' : lip > 0.4 && m.chin.dark > 20 && chin - jaw > 0.085 && jaw < 0.7 ? 'goatee' : (lip + chin) / 2 > 0.5 && (lip + chin) / 2 - jaw > 0.2 ? 'goatee' : all < 0.29 ? 'none' : all < 0.5 ? 'stubble' : all < 0.93 ? 'short' : 'full'
  const { l, a, b } = m.hair
  // how far it hangs (0 short, 1 medium) and how much it curls (0 to 1), fitted by hand labels on 296 pictures
  const hangs = 0.53 + 0.508 * m.ear + 1.09 * m.nape + 0.97 * m.temple + 0.333 * m.cover - 0.744 * m.wide, curls = -0.695 + 1.119 * m.curl + 5.94 * m.rough + 0.3075 * m.temple + 0.245 * m.front
  // (pale hair on a pale head covers little that is not skin-like: it is yellower than skin, and as bright)
  const pale = b >= 18 && a <= 11 && l > m.cheek.l - 5
  const cut = !Number.isFinite(l) || (m.cover < 0.41 && !pale) ? 'shaved'
    : curls > 0.35 ? 'curly'
    : hangs > 1.4 || (hangs > 0.6 && m.nape > 0.3 && m.low > 0.2 && m.low < m.nape + 0.25) ? 'long'
    : hangs > 0.35 ? 'medium'
    : m.rough < 0.0105 && m.wide < 1.33 && m.ear < 0.15 && m.line - m.up < 0.72 ? 'buzz' : 'short'
  // (a shaved head has no colour to read but its beard's; what the skull shows is skin)
  if (cut === 'shaved') return { hair: beard === 'none' || beard === 'stubble' ? 'unknown' : m.chin.dark > 30 ? 'dark brown' : m.chin.a > -4 && m.chin.b > 3 ? 'light brown' : 'brown', cut, beard }
  const bright = 0.7 * l + 0.8 * (a + b)
  const hair = greyish ? 'grey'
    : a >= 12 && a > 0.645 * b && m.cover > 0.65 && (l > 26 || Math.max(m.lip.a, m.chin.a) > 3.7) && 0.1392 * a - 0.0878 * m.brow.b - 0.0343 * m.cheek.l + 1.953 > 0 ? 'red'
    : l < 5 || (l < 19 && a + b < 4.5) ? 'black'
    : bright < 25.5 ? 'dark brown' : b >= 17 && a < 8 && l > 32 ? 'blond' : bright < 44 ? 'brown' : bright < 61 ? 'light brown' : 'blond'
  return { hair, cut, beard }
}
