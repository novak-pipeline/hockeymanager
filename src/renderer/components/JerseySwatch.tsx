/**
 * JerseySwatch — one club sweater as SVG from its kit spec (render2d/clubArt/kit): body, sleeves
 * with their stripes, hem stripes, shoulder yoke, collar, and either the crest on the chest (front)
 * or the number in the kit's font and fill (back); optional gear chips (helmet, breezers, sock).
 * <KitTrio> lays out a club's home / away / alternate.
 */
import { useId, type CSSProperties } from 'react'
import type { ClubIdentity, KitSpec } from '@domain/clubIdentity'
import { crestArt, type CrestArt } from '@render2d/clubArt/crest'
import { crestKeyline, NUMBER_FONTS, resolveKit, type ResolvedBand, type ResolvedKit } from '@render2d/clubArt/kit'
import { bodyShapes, sleeveCloth, CHECK_CM } from '@render2d/clubArt/pattern'
import { sheetLook } from '@render2d/clubArt/customUniforms'
import { cssHex, type ClubPalette } from '@render2d/clubArt/colour'

/* ── sweaters ─────────────────────────────────────────────────────────────── */

/** Centimetres → swatch units. */
const CM = 0.85
const BODY = 'M36 15 L50 12 Q60 17 70 12 L84 15 L89 44 L89 104 L31 104 L31 44 Z'
const SLEEVE_L = 'M36 15 L20 22 L5 62 L20 69 L32 44 Z'
const SLEEVE_R = 'M84 15 L100 22 L115 62 L100 69 L88 44 Z'
// the sleeve axis: cuff centre → shoulder
const CUFF: [number, number] = [12.5, 65.5]
const AXIS = ((): [number, number] => {
  const dx = 29 - CUFF[0]
  const dy = 22 - CUFF[1]
  const L = Math.hypot(dx, dy)
  return [dx / L, dy / L]
})()
const SLEEVE_OFFSET = 7

/** Swatch body: side seams at x 31 / 89, hem at y 104, collar at y 14. */
const bodyPath = (pts: Array<[number, number]>): string => `M${pts.map(([x, y]) => `${(60 + x * 29).toFixed(2)} ${(104 - y * 90).toFixed(2)}`).join(' L')} Z`

function sleeveBandPolys(bands: ResolvedBand[], from = SLEEVE_OFFSET): Array<{ d: string; hex: number }> {
  let t = from
  const [ux, uy] = AXIS
  const nx = -uy
  const ny = ux
  return bands.map((b) => {
    const t0 = t
    const t1 = t + b.width * CM
    t = t1
    const P = (tt: number, s: number): string => `${CUFF[0] + ux * tt + nx * s} ${CUFF[1] + uy * tt + ny * s}`
    return { d: `M${P(t0, -30)} L${P(t0, 30)} L${P(t1, 30)} L${P(t1, -30)} Z`, hex: b.hex }
  })
}

function shoulderPath(style: ResolvedKit['shoulders']['style']): string | null {
  switch (style) {
    case 'yoke': return 'M0 0 L120 0 L120 31 L0 31 Z'
    case 'contrastShoulders': return 'M50 12 L36 15 L20 22 L15.5 34 L33 27.5 L46 21 Z M70 12 L84 15 L100 22 L104.5 34 L87 27.5 L74 21 Z'
    case 'capeYoke': return 'M0 0 L120 0 L120 27 L60 44 L0 27 Z'
    default: return null
  }
}

/** A hard edge all round the crest, in swatch-crest units (four offset shadows, no blur). */
const KEYLINE_FILTER = 'drop-shadow(2px 0 0 #k) drop-shadow(-2px 0 0 #k) drop-shadow(0 2px 0 #k) drop-shadow(0 -2px 0 #k)'

const NECK_DARK = '#1d2027'

function Collar({ kit, back }: { kit: ResolvedKit; back: boolean }): JSX.Element {
  const c = cssHex(kit.collar.hex)
  if (back) return <path d="M50 12 Q60 17 70 12 L71.5 14.5 Q60 20.5 48.5 14.5 Z" fill={c} />
  switch (kit.collar.style) {
    case 'crew':
      return <path d="M48 11.5 Q60 20 72 11.5 L74 13.5 Q60 24 46 13.5 Z" fill={c} />
    case 'vNeck':
      return (
        <g>
          <path d="M50 12 L60 26 L70 12 Z" fill={NECK_DARK} />
          <path d="M46 12 L60 31 L74 12 L70 12 L60 26 L50 12 Z" fill={c} />
        </g>
      )
    case 'laceUp':
      return (
        <g>
          <path d="M51 12 L60 30 L69 12 Z" fill={NECK_DARK} />
          <path d="M47 12 L60 34 L73 12 L69 12 L60 30 L51 12 Z" fill={c} />
          <path d="M54 16 L66 22 M66 16 L54 22 M56 22 L64 27 M64 22 L56 27" stroke="#f2efe6" strokeWidth={1.1} />
        </g>
      )
    case 'crossover':
      return (
        <g>
          <path d="M50 12 L60 27 L70 12 Z" fill={NECK_DARK} />
          <path d="M46 12 L60 32 L64 26.5 L52.5 12 Z" fill={c} />
          <path d="M74 12 L60 32 L55.5 27 L68 12 Z" fill={c} stroke="rgba(0,0,0,0.3)" strokeWidth={0.6} />
        </g>
      )
    case 'vNeckInsert':
      return (
        <g>
          <path d="M46 12 L60 32 L74 12 Z" fill={c} />
          <path d="M50 12 L60 27 L70 12 Z" fill={cssHex(kit.body)} />
          <path d="M53.5 12 L60 21.5 L66.5 12 Z" fill={NECK_DARK} />
        </g>
      )
  }
}

export interface JerseySwatchProps {
  kit: ResolvedKit
  /** Front shows the crest; back shows the number. */
  view?: 'front' | 'back'
  crest?: CrestArt
  number?: number
  /** Show helmet, breezers and sock chips under the sweater. */
  gear?: boolean
  size?: number
  title?: string
  style?: CSSProperties
}

export function JerseySwatch({ kit, view = 'front', crest, number = 17, gear = false, size = 120, title, style }: JerseySwatchProps): JSX.Element {
  const uid = useId().replace(/:/g, '')
  const clipAll = `ja${uid}`
  const clipBody = `jb${uid}`
  const clipSl = `js${uid}`
  const shoulders = shoulderPath(kit.shoulders.style)
  const font = NUMBER_FONTS[kit.numbers.font]
  const cloth = sleeveCloth(kit)
  const keyline = crestKeyline(kit)
  const painted = sheetLook(kit.sheet)
  const sleeve = [...(kit.cuffs !== undefined ? sleeveBandPolys([{ hex: kit.cuffs, width: 11 }], -3) : []), ...sleeveBandPolys(kit.sleeve)]
  const H = gear ? 140 : 110
  return (
    <svg viewBox={`0 0 120 ${H}`} width={size} height={(size * H) / 120} role="img" aria-label={title ?? 'sweater'} style={{ display: 'block', ...style }}>
      {title && <title>{title}</title>}
      <defs>
        {cloth.check !== undefined && (
          <pattern id={`jcheck${uid}`} width={CHECK_CM * CM * 2} height={CHECK_CM * CM * 2} patternUnits="userSpaceOnUse" patternTransform="rotate(20)">
            <rect width={CHECK_CM * CM} height={CHECK_CM * CM * 2} fill={cssHex(cloth.check)} fillOpacity={0.55} />
            <rect width={CHECK_CM * CM * 2} height={CHECK_CM * CM} fill={cssHex(cloth.check)} fillOpacity={0.55} />
          </pattern>
        )}
        <clipPath id={clipAll}><path d={`${BODY} ${SLEEVE_L} ${SLEEVE_R}`} /></clipPath>
        <clipPath id={clipBody}><path d={BODY} /></clipPath>
        <clipPath id={clipSl}><path d={`${SLEEVE_L} ${SLEEVE_R}`} /></clipPath>
      </defs>
      <g clipPath={`url(#${clipAll})`}>
        <rect x={0} y={0} width={120} height={110} fill={cssHex(kit.body)} />
        <g clipPath={`url(#${clipBody})`}>
          {bodyShapes(kit, view, 90 / CM).map((b, i) => <path key={i} d={bodyPath(b.pts)} fill={cssHex(b.hex)} />)}
          {painted && <image href={view === 'back' ? painted.backUrl : painted.frontUrl} x={31} y={14} width={58} height={90} preserveAspectRatio="none" />}
        </g>
        <g clipPath={`url(#${clipSl})`}>
          {cloth.hex !== kit.body && <rect x={0} y={0} width={120} height={110} fill={cssHex(cloth.hex)} />}
          {cloth.check !== undefined && <rect x={0} y={0} width={120} height={110} fill={`url(#jcheck${uid})`} />}
          {sleeve.map((b, i) => <path key={i} d={b.d} fill={cssHex(b.hex)} />)}
          <g transform="translate(120 0) scale(-1 1)">
            {sleeve.map((b, i) => <path key={i} d={b.d} fill={cssHex(b.hex)} />)}
          </g>
        </g>
        {shoulders && <path d={shoulders} fill={cssHex(kit.shoulders.hex)} />}
        {/* seams: where the sleeves meet the body, a soft fold */}
        <path d="M36 15 L32 44 M84 15 L88 44" stroke="rgba(0,0,0,0.22)" strokeWidth={0.9} fill="none" />
        <rect x={0} y={0} width={120} height={110} fill={`url(#jshade${uid})`} />
      </g>
      <defs>
        <linearGradient id={`jshade${uid}`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0.16" />
          <stop offset="0.3" stopColor="#000" stopOpacity="0" />
          <stop offset="0.7" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.16" />
        </linearGradient>
      </defs>
      <Collar kit={kit} back={view === 'back'} />
      <path d={`${BODY} ${SLEEVE_L} ${SLEEVE_R}`} fill="none" stroke="rgba(0,0,0,0.5)" strokeWidth={0.9} strokeLinejoin="round" />
      {view === 'front' && crest && (
        // 20 cm of crest, with a stitched edge where the art would sink into a dark sweater
        <g transform="translate(43.5 36) scale(0.33)" style={keyline !== null ? { filter: KEYLINE_FILTER.replace(/#k/g, cssHex(keyline)) } : undefined}>
          {crest.image ? <image href={crest.image} x={0} y={0} width={100} height={100} preserveAspectRatio="xMidYMid meet" /> : crest.layers.map((l, i) => (
            <path key={i} d={l.d} fill={l.fill ?? 'none'} {...(l.evenodd ? { fillRule: 'evenodd' as const } : {})} {...(l.stroke ? { stroke: l.stroke, strokeWidth: l.sw ?? 1, strokeLinejoin: 'round' as const } : {})} />
          ))}
        </g>
      )}
      {view === 'back' && (
        <text
          x={60}
          y={64}
          textAnchor="middle"
          dominantBaseline="central"
          fontFamily={font.family}
          fontWeight={font.weight}
          fontStyle={font.italic ? 'italic' : 'normal'}
          fontSize={38}
          fill={cssHex(kit.numbers.fill)}
          {...(kit.numbers.outline !== undefined ? { stroke: cssHex(kit.numbers.outline), strokeWidth: 2.6, paintOrder: 'stroke', strokeLinejoin: 'round' as const } : {})}
          transform={font.squeeze !== 1 ? `translate(60 0) scale(${font.squeeze} 1) translate(-60 0)` : undefined}
        >
          {number}
        </text>
      )}
      {gear && <GearChips kit={kit} />}
    </svg>
  )
}

function GearChips({ kit }: { kit: ResolvedKit }): JSX.Element {
  // helmet, breezers, one sock — the rest of the uniform at a glance
  let y = 116
  const sock = kit.socks.stripes.map((b) => {
    const h = b.width * 0.7
    const r = { y, h, hex: b.hex }
    y += h
    return r
  })
  return (
    <g stroke="rgba(0,0,0,0.5)" strokeWidth={0.7}>
      <path d="M22 132 Q22 114 34 114 Q46 114 46 128 L46 132 Z" fill={cssHex(kit.helmet)} />
      <path d="M50 114 L70 114 L72 136 L62 136 L60 124 L58 136 L48 136 Z" fill={cssHex(kit.pants)} />
      <g>
        <rect x={80} y={114} width={14} height={22} fill={cssHex(kit.socks.base)} />
        {sock.map((b, i) => <rect key={i} x={80} y={b.y} width={14} height={b.h} fill={cssHex(b.hex)} stroke="none" />)}
        <rect x={80} y={114} width={14} height={22} fill="none" />
      </g>
    </g>
  )
}

export type KitKey = 'home' | 'away' | 'alternate'
export const KIT_LABEL: Record<KitKey, string> = { home: 'Home', away: 'Away', alternate: 'Alternate' }

/** Resolve one of a club's kits. */
export function clubKit(identity: ClubIdentity, palette: ClubPalette, which: KitKey): ResolvedKit {
  const spec: KitSpec = identity.kits[which]
  return resolveKit(spec, palette)
}

/** Home / away / alternate side by side (front views; `backs` adds the number view under each). */
export function KitTrio(props: { identity: ClubIdentity; palette: ClubPalette; abbr: string; size?: number; backs?: boolean; number?: number }): JSX.Element {
  const crest = crestArt({ abbr: props.abbr, palette: props.palette, crest: props.identity.crest }, 'small')
  const size = props.size ?? 96
  return (
    <div className="kit-trio" style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
      {(['home', 'away', 'alternate'] as const).map((k) => {
        const kit = clubKit(props.identity, props.palette, k)
        return (
          <figure key={k} className="kit-trio-item" style={{ margin: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <div style={{ display: 'flex', gap: 4 }}>
              <JerseySwatch kit={kit} crest={crest} size={size} title={`${KIT_LABEL[k]} sweater`} />
              {props.backs && <JerseySwatch kit={kit} view="back" size={size} {...(props.number !== undefined ? { number: props.number } : {})} title={`${KIT_LABEL[k]} sweater, back`} />}
            </div>
            <figcaption style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.7 }}>{KIT_LABEL[k]}</figcaption>
          </figure>
        )
      })}
    </div>
  )
}
