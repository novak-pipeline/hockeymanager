/**
 * Opening a pack (docs/CARD-PACKS.md): the sealed wrapper on a dark sheet of ice, the tear, then five
 * cards face down, turned one at a time with the best one last. A Gold, a Diamond or a one of one is
 * charged first: its light leaks round the edge, the room drops, and it turns in a burst. A rare finish
 * has its own tell while the card is still face down: a Holo runs the spectrum round its edge, Cracked
 * ice splits the cover, Gold foil gilds it from the bottom up, and a one of one puts the lights out.
 *
 * Click, Space or Enter moves on (and cuts a build-up short); Skip turns everything over; Esc leaves
 * once the cards are out. With reduced motion nothing flies, shakes or flashes: cards simply turn up.
 * The host is mounted once in the shell; any screen opens a pack through `useCardUi`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { create } from 'zustand'
import type { CardPackView, CardView } from '../../../worker/protocol'
import { useClient } from '../../hooks/useSim'
import { syncCardCollection } from '../../lib/cardCollection'
import { cardSound, cardSoundsStart, cardSoundsStop } from '../../lib/cardSounds'
import { bumpRefresh, toast } from '../store'
import { RsButton } from '../Rinkside'
import { CardCover, fmtValue, GameCard, glowOf, lineOf, PackWrapper } from './GameCard'
import { ensureArt } from './finishArt'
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

type Phase = 'sealed' | 'tearing' | 'dealt' | 'show' | 'charge' | 'up' | 'done'

/** Gold, Diamond and the earned specials get the build-up. */
const isBig = (c: CardView): boolean => !!c.finish || c.tier >= 2 || c.print === 'one' || c.print === 'auto' || c.print === 'foil'
const isHuge = (c: CardView): boolean => !!c.finish || c.tier === 3 || c.print === 'one' || c.print === 'auto'
const FINISH_CHARGE = { holo: 1700, prism: 1900, gold: 2000, one: 3000 } as const
const chargeMs = (c: CardView): number => (c.finish ? FINISH_CHARGE[c.finish] : c.print === 'one' ? 2300 : isHuge(c) ? 1700 : 950)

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
function useBurst(): { canvas: React.RefObject<HTMLCanvasElement>; fire: (colors: readonly string[], n: number, y: number) => void } {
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
  const fire = useCallback((tones: readonly string[], n: number, y: number): void => {
    const cv = canvas.current
    if (!cv) return
    cv.width = window.innerWidth
    cv.height = window.innerHeight
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 5 + Math.random() * 17
      bits.current.push({ x: cv.width / 2, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, r: Math.random() * 6, s: (Math.random() - 0.5) * 0.3, w: 5 + Math.random() * 9, c: tones[i % tones.length]!, life: 0.7 + Math.random() * 0.6 })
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
  const timer = useRef(0)
  const opening = useRef(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    root.current?.focus()
    return () => { clearTimeout(timer.current); cardSoundsStop() }
  }, [])

  const cur = at >= 0 ? cards[at] : undefined
  const glow = phase === 'done' ? '#9fc4dd' : cur && phase !== 'show' ? glowOf(cur) : '#9fc4dd'

  /* ── layout: every card is one element moved by transform ── */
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
      setPhase('charge')
      if (c.finish === 'prism') cardSound.crack()
      else cardSound.charge()
      timer.current = window.setTimeout(() => turn(i), chargeMs(c))
    }, i === cards.length - 1 ? 760 : 520)
  }, [cards, reduced, turn])

  const tear = useCallback((): void => {
    if (opening.current) return
    opening.current = true
    cardSoundsStart()
    void client.openCardPack(pack.id).then((r) => {
      if (r.type !== 'cardPack') {
        toast(r.type === 'error' ? r.message : 'The pack would not open.', 'error')
        close()
        return
      }
      for (const c of r.opened) ensureArt({ finish: c.finish, legend: !!c.legend })
      setCards(r.opened)
      void syncCardCollection(client)
      setPhase('tearing')
      cardSound.tear()
      timer.current = window.setTimeout(() => { setPhase('dealt'); cardSound.deal() }, reduced ? 250 : 1350)
    })
  }, [client, pack.id, reduced, close])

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
    if (phase === 'tearing') return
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
  const packW = Math.round(Math.min(300, h * 0.39))
  const hot = phase === 'up' && !!cur && isBig(cur)

  return (
    <div ref={root} className={`po${phase === 'charge' || hot ? ' dark' : ''}${cur?.finish && (phase === 'charge' || hot) ? ` fin-${cur.finish}` : ''}`} role="dialog" aria-modal="true" aria-label={`${pack.name} pack`} tabIndex={-1}
      style={{ ['--glow' as string]: glow, ['--W' as string]: `${W}px` }} onClick={phase === 'done' ? undefined : next} data-phase={phase} data-at={at}>
      <div className="po-room" />
      <div className={`po-rays${hot && !reduced ? ' on' : ''}`} />
      <div className={`po-glow${hot ? ' hot' : phase === 'charge' ? ' charge' : phase === 'sealed' || phase === 'up' || phase === 'tearing' ? ' soft' : ''}`} />

      {(phase === 'sealed' || phase === 'done' || phase === 'dealt') && (
        <div className="po-head">
          <h2>{phase === 'done' ? (best && isBig(best) ? best.name : 'Five for the binder') : `${pack.name} pack`}</h2>
          <p>{phase === 'done' ? `Book value ${fmtValue(total)} for the five${best ? `, ${fmtValue(best.value)} of it ${best.name}` : ''}.` : pack.reason}</p>
        </div>
      )}

      {(phase === 'sealed' || phase === 'tearing') && (
        <div className={`po-pack${phase === 'tearing' ? ' tear' : ''}`}>
          <PackWrapper pack={pack} width={packW} />
          <div className="po-slit" style={{ fontSize: packW / 27 }} />
        </div>
      )}

      {phase !== 'sealed' && phase !== 'tearing' && cards.map((c, i) => {
        const up = phase === 'done' || (phase !== 'dealt' && (i < at || (i === at && phase === 'up')))
        const shine = up && isBig(c) && (i === at || phase === 'done')
        return (
          <div key={c.id} className={`po-card${up ? ' up' : ''}${i === at && phase === 'charge' ? ` charge${c.finish ? ` tell-${c.finish}` : ''}` : ''}${isBig(c) ? ' big' : ''}${shine ? ' shine' : ''}`}
            style={{ ...place(i), ['--glow' as string]: glowOf(c) }}>
            <div className="po-flip">
              <div className="po-face">{up && <><div className="po-halo" /><GameCard card={c} width={W} live={phase === 'done' || i === at} /></>}</div>
              <div className="po-cover">
                {i === at && phase === 'charge' && c.finish && <i className="po-edge" />}
                <CardCover colors={pack.colors} teamId={pack.teamId} abbr={pack.teamAbbr} />
                {i === at && phase === 'charge' && c.finish && <i className="po-tell" />}
              </div>
            </div>
            {phase === 'done' && <div className="po-val">{[c.finishName ?? (c.print === 'one' ? 'One of one' : c.tierName), c.serial ?? '', c.finishName ? '' : c.printLabel].filter(Boolean).join(' · ')}<small>Book value {fmtValue(c.value)}</small></div>}
          </div>
        )
      })}

      {phase === 'up' && cur && (
        <div key={cur.id} className="po-plate" style={{ top: h * 0.5 + stageY, left: w * 0.5 + W * 0.56 + 44, width: Math.min(340, w * 0.5 - W * 0.56 - 70) }}>
          <span className="tier">{cur.finishName ?? (cur.print === 'one' ? 'One of one' : cur.tierName)}</span>
          {cur.serial && cur.finish !== 'one' && <span className="kind">Number {cur.serial.split('/')[0]} of {cur.serial.split('/')[1]}</span>}
          {(cur.printLabel || cur.finish) && cur.print !== 'one' && <span className="kind">{[cur.finish ? `${cur.tierName} card` : '', cur.printLabel].filter(Boolean).join(', ')}</span>}
          <span className="val">Book value<b>{fmtValue(cur.value)}</b></span>
          <p>{lineOf(cur)}</p>
        </div>
      )}

      {flash > 0 && !reduced && <div key={flash} className="po-flash go" />}
      <canvas ref={canvas} className="po-canvas" />

      <div className="po-skip" onClick={(e) => e.stopPropagation()}>
        {phase === 'sealed' ? <RsButton variant="ghost" onClick={close}>Save it for later</RsButton>
          : phase !== 'done' && phase !== 'tearing' ? <RsButton variant="ghost" onClick={skip}>Skip</RsButton> : null}
      </div>
      {phase === 'done' ? (
        <div className="po-done"><RsButton variant="primary" onClick={finish} autoFocus>Into the binder</RsButton></div>
      ) : phase !== 'tearing' && (
        <div className="po-hint">{phase === 'sealed' ? <>Click or <kbd>Space</kbd> to tear it open</> : phase === 'dealt' ? <>Click or <kbd>Space</kbd> to turn the first card</> : phase === 'up' ? <>{at + 1} of {cards.length}. Click or <kbd>Space</kbd> for {at + 1 < cards.length ? 'the next one' : 'all five'}</> : <>&nbsp;</>}</div>
      )}
    </div>
  )
}
