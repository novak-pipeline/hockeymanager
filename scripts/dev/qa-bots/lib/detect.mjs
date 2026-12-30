/**
 * QA bots — what a careful player would notice on a screen, measured from the DOM.
 *
 * `scanScreen(win)` returns raw findings for the CURRENT viewport:
 *   - text tells: "undefined", "NaN", "[object Object]", "{slot}", "Infinity"
 *   - clipped text: a text element whose content is wider/taller than its box
 *     while overflow hides the rest (ellipsis is reported separately, low)
 *   - off-viewport controls: a button/link/input that sits past the window edge
 *     and is not inside something the user can scroll
 *   - page overflow: the document itself scrolls sideways
 *   - overlapping text: two text elements drawn on top of each other
 *   - empty screen / empty panels
 *   - visible warning notices (how worker `{type:'error'}` replies surface)
 *   - error-boundary text
 * Everything runs in ONE evaluate so a scan costs ~50–200 ms.
 */

export const TEXT_TELLS = [
  ['undefined', '\\bundefined\\b'],
  ['NaN', '\\bNaN\\b'],
  ['[object Object]', '\\[object Object\\]'],
  ['unfilled {slot}', '\\{[a-zA-Z_][a-zA-Z0-9_.]*\\}'],
  ['Infinity', '\\bInfinity\\b'],
  ['unfilled ${…}', '\\$\\{[^}]*\\}'],
  ['null word', '(^|[^\\w-])null([^\\w-]|$)'],
]

export async function scanScreen(win, { scope = 'body' } = {}) {
  return win
    .evaluate(
      ({ tells, scope }) => {
        const W = window.innerWidth
        const H = window.innerHeight
        const root = document.querySelector(scope) || document.body
        const out = { tells: [], clipped: [], ellipsis: [], offscreen: [], overlaps: [], emptyPanels: [], notices: [], boundary: [], pageOverflowX: 0, mainTextLen: -1, mainPresent: false, loading: false, w: W, h: H }
        const tellRx = tells.map(([name, src]) => [name, new RegExp(src)])

        const path = (el) => {
          const parts = []
          let e = el
          for (let i = 0; e && e.nodeType === 1 && i < 4; i++, e = e.parentElement) {
            let p = e.tagName.toLowerCase()
            const cls = (typeof e.className === 'string' ? e.className : '').trim().split(/\s+/).filter((c) => c && !/^(active|on|hover|anim-|mk-enter|d\d)/.test(c)).slice(0, 2)
            if (cls.length) p += '.' + cls.join('.')
            parts.unshift(p)
            if (e.classList && (e.classList.contains('shell-main') || e.getAttribute('role') === 'dialog')) break
          }
          return parts.join(' > ')
        }
        const visible = (el) => {
          if (!el.getClientRects().length) return false
          const cs = getComputedStyle(el)
          if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false
          if (el.closest('[aria-hidden="true"], details:not([open]) > :not(summary)')) return false
          return true
        }
        const inView = (r) => r.bottom > 0 && r.right > 0 && r.top < H && r.left < W
        const scrollableAncestor = (el, axis) => {
          for (let e = el.parentElement; e && e !== document.documentElement; e = e.parentElement) {
            const cs = getComputedStyle(e)
            const ov = axis === 'x' ? cs.overflowX : cs.overflowY
            if ((ov === 'auto' || ov === 'scroll') && (axis === 'x' ? e.scrollWidth > e.clientWidth + 1 : e.scrollHeight > e.clientHeight + 1)) return e
          }
          return null
        }

        // ── text leaves: elements with their own non-blank text node ──
        const leaves = []
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
        const seen = new Set()
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const txt = n.nodeValue
          if (!txt || !txt.trim()) continue
          const el = n.parentElement
          if (!el || seen.has(el)) continue
          const tag = el.tagName
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEXTAREA' || tag === 'OPTION' || tag === 'PRE' || tag === 'CODE') continue
          seen.add(el)
          if (!visible(el)) continue
          leaves.push(el)
          if (leaves.length > 6000) break
        }

        for (const el of leaves) {
          const own = Array.from(el.childNodes).filter((c) => c.nodeType === 3).map((c) => c.nodeValue).join(' ').replace(/\s+/g, ' ').trim()
          for (const [name, rx] of tellRx) {
            if (rx.test(own) && out.tells.length < 40) out.tells.push({ tell: name, text: own.slice(0, 160), where: path(el) })
          }
          const r = el.getBoundingClientRect()
          if (!inView(r) || r.width < 4 || r.height < 4) continue
          const cs = getComputedStyle(el)
          const hidesX = cs.overflowX === 'hidden' || cs.overflowX === 'clip'
          const hidesY = cs.overflowY === 'hidden' || cs.overflowY === 'clip'
          if (hidesX && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) {
            const rec = { text: own.slice(0, 120), where: path(el), need: el.scrollWidth, have: el.clientWidth }
            if (cs.textOverflow === 'ellipsis') { if (out.ellipsis.length < 60) out.ellipsis.push(rec) }
            else if (out.clipped.length < 60) out.clipped.push({ ...rec, axis: 'x' })
          } else if (hidesY && el.scrollHeight > el.clientHeight + 3 && el.clientHeight > 0 && !cs.webkitLineClamp?.match?.(/^\d/)) {
            if (out.clipped.length < 60) out.clipped.push({ text: own.slice(0, 120), where: path(el), need: el.scrollHeight, have: el.clientHeight, axis: 'y' })
          }
          // text spilling past the viewport's right edge, not inside a sideways scroller
          if (r.right > W + 2 && r.left < W && !el.closest('.rs-ticker-window') && !scrollableAncestor(el, 'x') && out.offscreen.length < 40) {
            out.offscreen.push({ text: own.slice(0, 80), where: path(el), right: Math.round(r.right), kind: 'text' })
          }
        }

        // ── controls past the window edge ──
        for (const el of root.querySelectorAll('button, a[href], input, select, [role="tab"]')) {
          if (el.disabled || !visible(el)) continue
          const r = el.getBoundingClientRect()
          if (r.width < 2 || r.height < 2) continue
          const pastX = r.right > W + 2
          const pastY = r.bottom > H + 2
          if (!pastX && !pastY) continue
          if (pastX && scrollableAncestor(el, 'x')) continue
          if (pastY && !pastX && scrollableAncestor(el, 'y')) continue
          if (pastY && !pastX && document.documentElement.scrollHeight > H + 2 && getComputedStyle(document.documentElement).overflowY !== 'hidden') continue
          if (out.offscreen.length < 40) out.offscreen.push({ text: (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60), where: path(el), right: Math.round(r.right), bottom: Math.round(r.bottom), kind: 'control' })
        }
        out.pageOverflowX = Math.max(0, document.documentElement.scrollWidth - W)

        // ── overlapping text leaves (grid-bucketed) ──
        // Each box is first clipped by every ancestor that hides overflow (a
        // scrolled list's off-scroll rows are not "on screen"), and must be the
        // topmost thing at one of its own sample points (text under a modal or
        // behind a panel is not drawn, so it cannot collide).
        const clipRect = (el) => {
          const r = el.getBoundingClientRect()
          let L = r.left, T = r.top, R = r.right, B = r.bottom
          for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
            const cs = getComputedStyle(e)
            if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
              const q = e.getBoundingClientRect()
              L = Math.max(L, q.left); T = Math.max(T, q.top); R = Math.min(R, q.right); B = Math.min(B, q.bottom)
            }
          }
          return { left: L, top: T, right: R, bottom: B, width: R - L, height: B - T }
        }
        const drawn = (el, r) => {
          for (const [fx, fy] of [[0.5, 0.5], [0.15, 0.5], [0.85, 0.5], [0.5, 0.2], [0.5, 0.8]]) {
            const t = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy)
            if (t && (t === el || el.contains(t))) return true
          }
          return false
        }
        const boxes = []
        for (const el of leaves) {
          const r = clipRect(el)
          if (!inView(r) || r.width < 6 || r.height < 6 || r.width * r.height > W * H * 0.25) continue
          // Floating layers (toasts, the ringing phone card, overlays) sit on top of
          // the page by design; overlap is judged within the page itself.
          let floating = false
          for (let e = el; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') { floating = true; break }
          if (floating) continue
          // Inline text that wraps has one box per line; its bounding box spans
          // the neighbours it flows around, which is not a collision.
          if (el.getClientRects().length > 1) continue
          if (!drawn(el, r)) continue
          boxes.push({ el, r })
          if (boxes.length > 2500) break
        }
        const cell = 120
        const grid = new Map()
        boxes.forEach((b, i) => {
          for (let gx = Math.floor(b.r.left / cell); gx <= Math.floor(b.r.right / cell); gx++)
            for (let gy = Math.floor(b.r.top / cell); gy <= Math.floor(b.r.bottom / cell); gy++) {
              const k = gx + ':' + gy
              if (!grid.has(k)) grid.set(k, [])
              grid.get(k).push(i)
            }
        })
        const pairs = new Set()
        for (const ids of grid.values()) {
          for (let a = 0; a < ids.length; a++)
            for (let b = a + 1; b < ids.length; b++) {
              const A = boxes[ids[a]], B = boxes[ids[b]]
              const key = ids[a] < ids[b] ? ids[a] + '-' + ids[b] : ids[b] + '-' + ids[a]
              if (pairs.has(key)) continue
              pairs.add(key)
              if (A.el.contains(B.el) || B.el.contains(A.el)) continue
              const ix = Math.min(A.r.right, B.r.right) - Math.max(A.r.left, B.r.left)
              const iy = Math.min(A.r.bottom, B.r.bottom) - Math.max(A.r.top, B.r.top)
              if (ix <= 2 || iy <= 2) continue
              const inter = ix * iy
              const small = Math.min(A.r.width * A.r.height, B.r.width * B.r.height)
              if (inter / small < 0.35) continue
              if (out.overlaps.length < 25) out.overlaps.push({
                a: (A.el.textContent || '').trim().slice(0, 50), b: (B.el.textContent || '').trim().slice(0, 50),
                whereA: path(A.el), whereB: path(B.el), pct: Math.round((inter / small) * 100),
              })
            }
        }

        // ── empty screen / panels ──
        const main = scope === 'body' ? document.querySelector('.shell-main') : null
        out.mainPresent = !!main
        if (main) out.mainTextLen = (main.innerText || '').replace(/\s+/g, ' ').trim().length
        for (const el of root.querySelectorAll('.panel, .card, [class$="-card"], [class*="-card "]')) {
          if (!visible(el)) continue
          const r = el.getBoundingClientRect()
          if (r.width < 120 || r.height < 60 || !inView(r)) continue
          if (el.querySelector('canvas, img, svg, video, input, select, button, table')) continue
          const title = el.querySelector('.panel-title, h2, h3, h4, header')
          const all = (el.innerText || '').replace(/\s+/g, ' ').trim()
          const t = title ? (title.innerText || '').replace(/\s+/g, ' ').trim() : ''
          const body = t ? all.replace(t, '').trim() : all
          if (body.length === 0 && out.emptyPanels.length < 20) out.emptyPanels.push({ title: t.slice(0, 60), where: path(el), size: `${Math.round(r.width)}x${Math.round(r.height)}` })
        }

        for (const el of root.querySelectorAll('.notice-warn, .notice-danger')) {
          if (visible(el) && out.notices.length < 10) out.notices.push({ text: (el.innerText || '').trim().slice(0, 200), where: path(el) })
        }
        for (const el of root.querySelectorAll('.notice-info')) {
          if (visible(el) && /^loading/i.test((el.innerText || '').trim())) out.loading = true
        }
        const bodyText = document.body.innerText || ''
        for (const rx of [/Something went wrong/i, /This screen crashed/i, /Unexpected Application Error/i, /Minified React error/i]) {
          const m = bodyText.match(rx)
          if (m) out.boundary.push(bodyText.slice(Math.max(0, m.index - 80), m.index + 220).replace(/\s+/g, ' '))
        }
        return out
      },
      { tells: TEXT_TELLS, scope },
    )
    .catch((e) => ({ error: String(e?.message ?? e).split('\n')[0] }))
}

/**
 * Is a modal/overlay up? Finds the topmost element at the viewport centre and
 * walks up to a fixed/absolute layer covering most of the window (dialogs here
 * are a mix of .modal, role=dialog and inline-styled fixed backdrops). Tags it
 * `data-qa-modal` so the bot can scope clicks to it. Returns its buttons.
 */
export async function modalState(win) {
  return win
    .evaluate(() => {
      for (const el of document.querySelectorAll('[data-qa-modal]')) el.removeAttribute('data-qa-modal')
      const W = innerWidth, H = innerHeight
      const vis = (el) => {
        if (!el || !el.getClientRects().length) return false
        const cs = getComputedStyle(el)
        return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05
      }
      let layer = null
      for (const [x, y] of [[W / 2, H / 2], [W / 2, H / 3], [W / 3, H / 2]]) {
        for (let e = document.elementFromPoint(x, y); e && e !== document.body; e = e.parentElement) {
          const cs = getComputedStyle(e)
          if (cs.position !== 'fixed' && cs.position !== 'absolute') continue
          const r = e.getBoundingClientRect()
          if (r.width >= W * 0.6 && r.height >= H * 0.6 && !e.classList.contains('shell') && !e.closest('.shell-main')) { layer = e }
        }
        if (layer) break
      }
      if (!layer) {
        const d = Array.from(document.querySelectorAll('[role="dialog"], .modal')).find(vis)
        if (d) layer = d
      }
      if (!layer || !vis(layer)) return { open: false }
      layer.setAttribute('data-qa-modal', '1')
      const buttons = Array.from(layer.querySelectorAll('button')).filter((b) => vis(b) && !b.disabled).map((b) => (b.getAttribute('aria-label') || b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 30)
      return { open: true, sel: '[data-qa-modal]', cls: String(layer.className || layer.tagName).slice(0, 80), buttons, text: (layer.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300) }
    })
    .catch(() => ({ open: false }))
}

/** Topbar facts: date, phase, season, record, club, continue label. */
export async function readTopbar(win) {
  return win
    .evaluate(() => {
      const q = (s) => (document.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').trim()
      const sub = document.querySelector('.topnav-date-sub')
      const chip = sub?.querySelector('.chip')
      const heroBtn = document.querySelector('.topnav-actions .btn-hero')
      return {
        shell: !!document.querySelector('.topnav'),
        date: q('.topnav-date-main'),
        phase: (chip?.textContent || '').trim(),
        season: (sub?.querySelector('span')?.textContent || '').trim(),
        record: q('.topnav-club-record'),
        club: q('.topnav-club-name'),
        cont: (heroBtn?.textContent || '').trim(),
        contEnabled: heroBtn ? !heroBtn.disabled : false,
        title: !!document.querySelector('.title-menu'),
      }
    })
    .catch(() => ({ shell: false, date: '', phase: '', season: '', record: '', club: '', cont: '', contEnabled: false, title: false }))
}

/** A cheap fingerprint of the main pane (and any open dialog) for "did anything happen". */
export async function viewFingerprint(win, { markup = false } = {}) {
  return win
    .evaluate((markup) => {
      const parts = []
      const main = document.querySelector('.shell-main') || document.body
      parts.push((main.innerText || '').replace(/\s+/g, ' '))
      // Markup too: a filter chip that only swaps its own class (chip → chip-accent)
      // or an icon that flips (☆ → ★ as an svg) changed the screen just as much.
      if (markup) parts.push('H' + main.innerHTML.replace(/\s+/g, ' ').replace(/ data-qa-[a-z]+="[^"]*"/g, ''))
      for (const el of document.querySelectorAll('[role="dialog"], .modal, [class*="overlay"], [role="menu"], [role="listbox"]')) parts.push('D:' + (el.innerText || '').slice(0, 2000))
      for (const el of document.querySelectorAll('.active, [aria-selected="true"], [aria-checked="true"], [aria-expanded="true"], [aria-pressed="true"]')) parts.push('+' + el.className)
      for (const el of document.querySelectorAll('input, select, textarea')) parts.push('|' + (el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value))
      parts.push('@' + (document.querySelector('.topnav-date-main')?.textContent || ''))
      parts.push('T' + document.querySelectorAll('.toast').length)
      const s = parts.join('')
      let h = 0
      for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0
      return h
    }, markup)
    .catch(() => 0)
}
