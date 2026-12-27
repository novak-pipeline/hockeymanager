/**
 * Opening a pack (docs/CARD-PACKS.md): the sealed wrapper on a dark sheet of ice. Drag along the top to tear
 * it, or click and it tears itself; light comes out, the five cards slide up out of the foil and fan out face
 * down. They turn one at a time with the best one last. A Gold or better is charged first: its light climbs
 * the ladder from Silver, a step at a time, the room drops, and it turns in a burst. A rare finish goes past
 * the top of the ladder to its own tell: a Holo runs the spectrum round its edge, Cracked ice splits the
 * cover, Gold foil gilds it from the bottom up, and a one of one puts the lights out.
 *
 * Click, Space or Enter moves on (and cuts a build-up short); Skip turns everything over; Esc leaves
 * once the cards are out. With reduced motion nothing flies, shakes or flashes: cards simply turn up.
 * The host is mounted once in the shell; any screen opens a pack through `useCardUi`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { create } from 'zustand'
import type { CardBinderView, CardPackView, CardView } from '../../../worker/protocol'
import { useClient } from '../../hooks/useSim'
import { syncCardCollection } from '../../lib/cardCollection'
import { cardSound, cardSoundsStart, cardSoundsStop } from '../../lib/cardSounds'
import { bumpRefresh, toast } from '../store'
import { RsButton } from '../Rinkside'
import { CardCover, fmtValue, GameCard, glowOf, lineOf, TIER_GLOW } from './GameCard'
import { PackWrapper } from './PackWrapper'
import { ensureArt } from './finishArt'
import './wrapper.css'
import './packs.css'

interface CardUi {
  pack: CardPackView | null
  openPack: (p: CardPackView) => void
  close: () => void
}

/** The pack on the stage (null = none). */
export const useCardUi = create<CardUi>((set) => ({
  pack: null,
  openPack: (pack) => set({ pack }),
  close: () => set({ pack: null }),
}))

type Phase = 'sealed' | 'tearing' | 'rise' | 'dealt' | 'show' | 'charge' | 'up' | 'done'

/** Gold, Diamond and the earned specials get the build-up. */
const isBig = (c: CardView): boolean => !!c.finish || c.tier >= 2 || c.print === 'one' || c.print === 'auto' || c.print === 'foil'
const isHuge = (c: CardView): boolean => !!c.finish || c.tier === 3 || c.print === 'one' || c.print === 'auto'
const FINISH_CHARGE = { holo: 1700, prism: 1900, gold: 2000, one: 3000 } as const
/** The climb: every step lights a tier. The last one stays longest, or gives way to the finish's own tell. */
const STEP_MS = 400
const topRung = (c: CardView): number => (c.finish || c.print === 'one' || c.print === 'auto' ? 3 : Math.max(2, c.tier))
const lastMs = (c: CardView): number => (c.finish ? FINISH_CHARGE[c.finish] : isHuge(c) ? 950 : 650)
const TIERS = ['Bronze', 'Silver', 'Gold', 'Diamond'] as const

/** The collections an opened card has just filled a place in. */
function fillsOf(c: CardView, b: CardBinderView | null): string {
  if (!b || b.cards.filter((x) => x.playerId === c.playerId).length !== 1) return ''
  const m = b.missions.filter((x) => x.slots?.some((s) => s.cardId === c.id)).sort((x, y) => y.have / y.need - x.have / x.need)[0]
  return m ? (m.have >= m.need ? `${m.name}: finished` : `${m.name}: ${m.have} of ${m.need}`) : ''
}

const FINISH_FLAKES = {
  holo: ['#ff4f86', '#ffa63a', '#fff35c', '#49f59a', '#36cfff', '#6a74ff', '#e860ff', '#ffffff'],
  prism: ['#ffffff', '#c9f1ff', '#8fdcff', '#b9a5ff', '#ffffff'], gold: ['#ffd257', '#b97c12', '#fff0b5', '#e2a92c'], one: ['#ff3a22', '#1a1c22', '#ffe3c2', '#ff3a22', '#0a0b0f'],
} as const

function useReduced(): boolean {
  const [r, setR] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = (): void => setR(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return r
}

function useSize(): { w: number; h: number } {
  const [s, set] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useEffect(() => {
    const on = (): void => set({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return s
}

export function PackOpeningHost(): JSX.Element | null {
  const pack = useCardUi((s) => s.pack)
  return pack ? <PackOpening key={pack.id} pack={pack} /> : null
}

/** Ice spray and foil flakes for the big ones. One canvas, one loop, gone when the last flake lands. */
function useBurst(): { canvas: React.RefObject<HTMLCanvasElement>; fire: (colors: readonly string[], n: number, y: number, how?: 'burst' | 'foil' | 'fall') => void } {
  const canvas = useRef<HTMLCanvasElement>(null)
  const bits = useRef<Array<{ x: number; y: number; vx: number; vy: number; r: number; s: number; w: number; c: string; life: number }>>([])
  const raf = useRef(0)
  const loop = useCallback((): void => {
    const cv = canvas.current
    const g = cv?.getContext('2d')
    if (!cv || !g) return
    g.clearRect(0, 0, cv.width, cv.height)
    for (const b of bits.current) {
      b.vy += 0.16; b.vx *= 0.985; b.vy *= 0.985
      b.x += b.vx; b.y += b.vy; b.r += b.s; b.life -= 0.0085
      g.save()
      g.globalAlpha = Math.max(0, Math.min(1, b.life * 1.6))
      g.translate(b.x, b.y)
      g.rotate(b.r)
      g.scale(1, Math.abs(Math.cos(b.r * 1.7)) * 0.9 + 0.1)
      g.fillStyle = b.c
      g.fillRect(-b.w / 2, -b.w / 4, b.w, b.w / 2)
      g.restore()
    }
    bits.current = bits.current.filter((b) => b.life > 0 && b.y < cv.height + 40)
    raf.current = bits.current.length > 0 ? requestAnimationFrame(loop) : 0
    if (!raf.current) g.clearRect(0, 0, cv.width, cv.height)
  }, [])
  useEffect(() => () => cancelAnimationFrame(raf.current), [])
  const fire = useCallback((tones: readonly string[], n: number, y: number, how: 'burst' | 'foil' | 'fall' = 'burst'): void => {
    const cv = canvas.current
    if (!cv) return
    if (cv.width !== window.innerWidth || cv.height !== window.innerHeight) { cv.width = window.innerWidth; cv.height = window.innerHeight }
    for (let i = 0; i < n; i++) {
      const c = tones[i % tones.length]!
      if (how === 'fall') {
        bits.current.push({ x: Math.random() * cv.width, y: -20 - Math.random() * cv.height * 0.9, vx: (Math.random() - 0.5) * 1.6, vy: 1 + Math.random() * 3, r: Math.random() * 6, s: (Math.random() - 0.5) * 0.24, w: 5 + Math.random() * 8, c, life: 1.5 + Math.random() * 0.9 })
        continue
      }
      if (how === 'foil') {
        bits.current.push({ x: cv.width / 2 + (Math.random() - 0.5) * y * 0.62, y, vx: (Math.random() - 0.5) * 7, vy: -3 - Math.random() * 8, r: Math.random() * 6, s: (Math.random() - 0.5) * 0.4, w: 3 + Math.random() * 6, c, life: 0.5 + Math.random() * 0.4 })
        continue
      }
      const a = Math.random() * Math.PI * 2, v = 5 + Math.random() * 17
      bits.current.push({ x: cv.width / 2, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, r: Math.random() * 6, s: (Math.random() - 0.5) * 0.3, w: 5 + Math.random() * 9, c, life: 0.7 + Math.random() * 0.6 })
    }
    if (!raf.current) raf.current = requestAnimationFrame(loop)
  }, [loop])
  return { canvas, fire }
}

function PackOpening({ pack }: { pack: CardPackView }): JSX.Element {
  const client = useClient()
  const close = useCardUi((s) => s.close)
  const reduced = useReduced()
  const { w, h } = useSize()
  const { canvas, fire } = useBurst()
  const [phase, setPhase] = useState<Phase>('sealed')
  const [cards, setCards] = useState<CardView[]>([])
  const [at, setAt] = useState(-1)
  const [flash, setFlash] = useState(0)
  const [rung, setRung] = useState(0)
  const [binder, setBinder] = useState<CardBinderView | null>(null)
  const foil = useRef<HTMLDivElement>(null)
  const grab = useRef<{ x: number; w: number; far: number } | null>(null)
  const timer = useRef(0)
  const opening = useRef(false)
  /** the click that ends a drag is not a click */
  const swallow = useRef(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    root.current?.focus()
    return () => { clearTimeout(timer.current); cardSoundsStop() }
  }, [])

  const cur = at >= 0 ? cards[at] : undefined
  // past the last step of the ladder a rare finish shows its own light
  const tell = !!cur && phase === 'charge' && rung > topRung(cur)
  const glow = phase === 'done' || !cur || phase === 'show' ? '#9fc4dd' : phase === 'charge' && !tell ? TIER_GLOW[Math.min(3, rung) as 0 | 1 | 2 | 3] : glowOf(cur)

  /* ── layout: every card is one element moved by transform ── */
  const packW = Math.round(Math.min(330, h * 0.42))
  const W = Math.round(Math.min(330, h * 0.365, w * 0.23))
  const H = W * 1.4
  const n = Math.max(1, cards.length)
  const trayScale = Math.min(0.5, (h * 0.235) / H)
  const trayGap = W * trayScale + 16
  const stageY = -h * 0.1
  const trayY = h * 0.5 - H * trayScale * 0.5 - h * 0.075
  const rowScale = Math.min(0.98, (w - 120) / (n * (W + 26)))
  const rowGap = (W + 26) * rowScale
  const place = (i: number): { transform: string; zIndex: number } => {
    const x = (i - (n - 1) / 2)
    if (phase === 'tearing' || phase === 'rise') {
      const s = (packW * 0.86) / W
      const y = h * 0.04 + packW * 0.07 - (phase === 'rise' ? packW * 0.98 : 0)
      return { transform: `translate(${phase === 'rise' ? x * 5 : 0}px, ${y}px) rotate(${phase === 'rise' ? x * 1.6 : 0}deg) scale(${s})`, zIndex: i === 2 ? 3 : 2 }
    }
    if (phase === 'done') return { transform: `translate(${x * rowGap}px, ${-h * 0.015}px) scale(${rowScale})`, zIndex: 3 }
    if (phase === 'dealt') return { transform: `translate(${x * rowGap * 0.86}px, ${Math.abs(x) * 9}px) rotate(${x * 3.2}deg) scale(${rowScale * 0.92})`, zIndex: i + 1 }
    if (i === at) return { transform: `translate(0px, ${stageY}px) scale(${phase === 'charge' ? 1.07 : phase === 'up' && isBig(cards[i]!) ? 1.12 : 1})`, zIndex: 6 }
    return { transform: `translate(${x * trayGap}px, ${trayY}px) scale(${trayScale})`, zIndex: 2 }
  }

  const turn = useCallback((i: number): void => {
    const c = cards[i]
    if (!c) return
    clearTimeout(timer.current)
    setPhase('up')
    if (!isBig(c)) { cardSound.flip(); return }
    if (isHuge(c)) cardSound.diamond()
    else cardSound.gold()
    if (!reduced) {
      setFlash((f) => f + 1)
      fire(c.finish ? FINISH_FLAKES[c.finish] : [glowOf(c), '#ffffff', glowOf(c), '#cfe6f5'], c.finish ? 230 : isHuge(c) ? 170 : 80, h * 0.4)
      if (isHuge(c)) fire(c.finish ? FINISH_FLAKES[c.finish] : [glowOf(c), '#ffffff'], c.finish || c.print === 'one' ? 150 : 90, 0, 'fall')
    }
  }, [cards, reduced, fire, h])

  const bring = useCallback((i: number): void => {
    const c = cards[i]
    if (!c) { setPhase('done'); setAt(-1); return }
    clearTimeout(timer.current)
    setAt(i)
    cardSound.deal()
    if (reduced) { turn(i); return }
    setPhase('show')
    timer.current = window.setTimeout(() => {
      if (!isBig(c)) { turn(i); return }
      const top = topRung(c)
      const climb = (r: number): void => {
        setRung(r)
        if (r > top) { if (c.finish === 'prism') cardSound.crack(); else cardSound.charge() } else cardSound.rung(r)
        const last = c.finish ? r > top : r === top
        timer.current = window.setTimeout(() => (last ? turn(i) : climb(r + 1)), last ? lastMs(c) : STEP_MS)
      }
      setPhase('charge')
      if (!c.finish) cardSound.charge()
      climb(1)
    }, i === cards.length - 1 ? 760 : 520)
  }, [cards, reduced, turn])

  const tear = useCallback((): void => {
    if (opening.current) return
    opening.current = true
    cardSoundsStart()
    cardSound.tear()
    const t0 = performance.now()
    setPhase('tearing')
    foil.current?.style.setProperty('--tear', '1')
    void client.openCardPack(pack.id).then((r) => {
      if (r.type !== 'cardPack') {
        toast(r.type === 'error' ? r.message : 'The pack would not open.', 'error')
        close()
        return
      }
      for (const c of r.opened) ensureArt({ finish: c.finish, legend: !!c.legend })
      setCards(r.opened)
      setBinder(r.cards)
      void syncCardCollection(client)
      const wait = (ms: number, then: () => void): void => { timer.current = window.setTimeout(then, ms) }
      const deal = (): void => { setPhase('dealt'); cardSound.deal() }
      if (reduced) { wait(250, deal); return }
      // the cards are tucked in the foil by now; let the tear run out before they come up
      wait(Math.max(60, 640 - (performance.now() - t0)), () => {
        setPhase('rise')
        fire(['#ffffff', '#dfe9f1', '#9fb3c4', '#ffffff'], 46, h * 0.54 - packW * 0.6, 'foil')
        wait(900, deal)
      })
    })
  }, [client, pack.id, reduced, close, fire, h, packW])

  /* tear it by hand: along the top, left to right (a plain click still does it for you) */
  const onGrab = (e: React.PointerEvent): void => {
    if (phase !== 'sealed' || reduced || !foil.current) return
    const r = foil.current.getBoundingClientRect()
    grab.current = { x: e.clientX, w: r.width, far: 0 }
    foil.current.setPointerCapture(e.pointerId)
  }
  const onPull = (e: React.PointerEvent): void => {
    const g = grab.current, el = foil.current
    if (!g || !el) return
    g.far = Math.max(0, Math.min(1, (e.clientX - g.x) / g.w))
    if (g.far > 0.03) el.classList.add('drag')
    el.style.setProperty('--tear', g.far.toFixed(3))
    if (g.far > 0.72) { grab.current = null; el.classList.remove('drag'); swallow.current = true; tear() }
  }
  const onDrop = (): void => {
    const g = grab.current, el = foil.current
    grab.current = null
    if (!g || !el) return
    el.classList.remove('drag')
    // let go half way: it is torn if it was most of the way, else it closes up again
    if (g.far > 0.03) swallow.current = true
    if (g.far > 0.4) tear()
    else el.style.setProperty('--tear', '0')
  }

  const finish = useCallback((): void => {
    void client.markCardsSeen(cards.map((c) => c.id)).catch(() => { /* they stay marked new */ })
    bumpRefresh()
    close()
  }, [client, cards, close])

  const next = useCallback((): void => {
    if (phase === 'sealed') tear()
    else if (phase === 'dealt') bring(0)
    else if (phase === 'show' || phase === 'charge') turn(at)
    else if (phase === 'up') bring(at + 1)
  }, [phase, tear, bring, turn, at])

  const skip = useCallback((): void => {
    if (phase === 'sealed') { close(); return }
    if (phase === 'tearing' || phase === 'rise') return
    clearTimeout(timer.current)
    setAt(-1)
    setPhase('done')
  }, [phase, close])

  // the opening owns the keyboard: Space must not sim a day behind it
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Tab') return
      e.stopImmediatePropagation()
      const go = e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight'
      if (go && (e.target as HTMLElement | null)?.closest?.('.po-skip, .po-done') && e.key !== 'ArrowRight') return
      if (!go && e.key !== 'Escape') return
      e.preventDefault()
      if (e.repeat) return
      if (e.key === 'Escape') { if (phase === 'done') finish(); else skip() } else if (phase === 'done') finish()
      else next()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [next, skip, finish, phase])

  const total = useMemo(() => cards.reduce((a, c) => a + c.value, 0), [cards])
  const best = cards[cards.length - 1]
  const hot = phase === 'up' && !!cur && isBig(cur)
  const great = hot && isHuge(cur) && !reduced
  const waiting = (binder?.packs ?? []).filter((p) => p.id !== pack.id)
  const last = cur ? cur.name.slice(cur.name.indexOf(' ') + 1) : ''

  return (
    <div ref={root} className={`po${phase === 'charge' || hot ? ' dark' : ''}${cur?.finish && (tell || hot) ? ` fin-${cur.finish}` : ''}`} role="dialog" aria-modal="true" aria-label={`${pack.name} pack`} tabIndex={-1}
      style={{ ['--glow' as string]: glow, ['--W' as string]: `${W}px` }} onClick={phase === 'done' ? undefined : () => { if (swallow.current) swallow.current = false; else next() }} data-phase={phase} data-at={at}>
      <div className="po-room" />
      <div className={`po-rays back${great ? ' on' : ''}`} />
      <div className={`po-rays${hot && !reduced ? ' on' : ''}`} />
      <div className={`po-glow${hot ? ' hot' : phase === 'charge' ? ' charge' : phase === 'sealed' || phase === 'up' || phase === 'tearing' || phase === 'rise' ? ' soft' : ''}`} />

      {(phase === 'sealed' || phase === 'done' || phase === 'dealt') && (
        <div className="po-head">
          <h2>{phase === 'done' ? (best && isBig(best) ? best.name : 'Five for the binder') : `${pack.name} pack`}</h2>
          <p>{phase === 'done' ? `Book value ${fmtValue(total)} for the five${best ? `, ${fmtValue(best.value)} of it ${best.name}` : ''}.` : pack.reason}</p>
        </div>
      )}

      {great && <div key={`n${cur!.id}`} className="po-name" style={{ fontSize: `min(40vh, ${(172 / Math.max(4, last.length)).toFixed(1)}vw)` }} aria-hidden>{last}</div>}

      {(phase === 'sealed' || phase === 'tearing' || phase === 'rise') && (
        <div ref={foil} className={`po-pack${phase !== 'sealed' ? ' tear' : ''}${phase === 'rise' ? ' gone sink' : ''}`} style={{ fontSize: packW / 27 }}
          onPointerDown={onGrab} onPointerMove={onPull} onPointerUp={onDrop} onPointerCancel={onDrop}>
          <PackWrapper pack={pack} width={packW} />
          <div className="po-slit" />
          <div className="po-shaft" />
          {phase === 'sealed' && !reduced && <div className="po-tip"><i /></div>}
        </div>
      )}

      <div key={great ? `k${cur!.id}` : 'table'} className={`po-table${great ? ' kick' : ''}`}>{phase !== 'sealed' && cards.map((c, i) => {
        const up = phase === 'done' || (phase !== 'dealt' && (i < at || (i === at && phase === 'up')))
        const shine = up && isBig(c) && (i === at || phase === 'done')
        return (
          <div key={c.id} className={`po-card${up ? ' up' : ''}${i === at && phase === 'charge' ? ` charge${c.finish && tell ? ` tell-${c.finish}` : ''}` : ''}${isBig(c) ? ' big' : ''}${shine ? ' shine' : ''}`}
            style={{ ...place(i), ['--glow' as string]: i === at && phase === 'charge' ? glow : glowOf(c) }}>
            <div className="po-flip">
              <div className="po-face">{up && <><div className="po-halo" /><GameCard card={c} width={W} live={phase === 'done' || i === at} /></>}</div>
              <div className="po-cover">
                {i === at && tell && c.finish && <i className="po-edge" />}
                <CardCover colors={pack.colors} teamId={pack.teamId} abbr={pack.teamAbbr} />
                {i === at && tell && c.finish && <i className="po-tell" />}
              </div>
            </div>
            {phase === 'done' && <div className="po-val">{[c.finishName ?? (c.print === 'one' ? 'One of one' : c.tierName), c.serial ?? '', c.finishName ? '' : c.printLabel].filter(Boolean).join(' · ')}<small>Book value {fmtValue(c.value)}</small>{fillsOf(c, binder) && <span className="po-fills">{fillsOf(c, binder)}</span>}</div>}
          </div>
        )
      })}</div>

      {phase === 'charge' && cur && !tell && (
        <div className="po-rungs" style={{ top: h * 0.5 + stageY, left: w * 0.5 - W * 0.56 - 44 }} aria-hidden>
          {TIERS.map((t, i) => <span key={t} className={i <= rung ? 'on' : ''} style={{ ['--c' as string]: TIER_GLOW[i as 0 | 1 | 2 | 3] }}>{t}</span>)}
        </div>
      )}

      {phase === 'up' && cur && (
        <div key={cur.id} className="po-plate" style={{ top: h * 0.5 + stageY, left: w * 0.5 + W * 0.56 + 44, width: Math.min(340, w * 0.5 - W * 0.56 - 70) }}>
          <span className="tier">{cur.finishName ?? (cur.print === 'one' ? 'One of one' : cur.tierName)}</span>
          {cur.serial && cur.finish !== 'one' && <span className="kind">Number {cur.serial.split('/')[0]} of {cur.serial.split('/')[1]}</span>}
          {(cur.printLabel || cur.finish) && cur.print !== 'one' && <span className="kind">{[cur.finish ? `${cur.tierName} card` : '', cur.printLabel].filter(Boolean).join(', ')}</span>}
          <span className="val">Book value<b>{fmtValue(cur.value)}</b></span>
          <p>{lineOf(cur)}</p>
          {fillsOf(cur, binder) && <span className="po-fills">{fillsOf(cur, binder)}</span>}
        </div>
      )}

      {flash > 0 && !reduced && <div key={flash} className="po-flash go" />}
      {great && <div key={`r${flash}`} className="po-ring" />}
      <canvas ref={canvas} className="po-canvas" />

      <div className="po-skip" onClick={(e) => e.stopPropagation()}>
        {phase === 'sealed' ? <RsButton variant="ghost" onClick={close}>Save it for later</RsButton>
          : phase !== 'done' && phase !== 'tearing' && phase !== 'rise' ? <RsButton variant="ghost" onClick={skip}>Skip</RsButton> : null}
      </div>
      {phase === 'done' ? (
        <div className="po-done">
          <RsButton variant="primary" onClick={finish} autoFocus>Into the binder</RsButton>
          {waiting.length > 0 && <RsButton onClick={() => { finish(); useCardUi.getState().openPack(waiting[waiting.length - 1]!) }}>Open the next pack ({waiting.length} left)</RsButton>}
        </div>
      ) : phase !== 'tearing' && phase !== 'rise' && (
        <div className="po-hint">{phase === 'sealed' ? <>{reduced ? 'Click' : 'Pull along the top, click'} or press <kbd>Space</kbd> to tear it open</> : phase === 'dealt' ? <>Click or <kbd>Space</kbd> to turn the first card</> : phase === 'up' ? <>{at + 1} of {cards.length}. Click or <kbd>Space</kbd> for {at + 1 < cards.length ? 'the next one' : 'all five'}</> : <>&nbsp;</>}</div>
      )}
    </div>
  )
}
