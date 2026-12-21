/**
 * ClubArt — the club's generated crest as SVG, drawn from its identity spec (domain/clubIdentity)
 * through render2d/clubArt/crest. <CrestSvg> draws a crest; <IdentityCrest> sizes itself and picks
 * the level of detail (small badges get a bolder, letter-free crest).
 */
import { useLayoutEffect, useRef, useState } from 'react'
import type { ClubIdentity } from '@domain/clubIdentity'
import { CREST_FONT, crestArt, type CrestArt, type CrestLod } from '@render2d/clubArt/crest'
import type { ClubPalette } from '@render2d/clubArt/colour'

export function CrestSvg({ art, size, title }: { art: CrestArt; size?: number | string; title?: string }): JSX.Element {
  if (art.image) {
    // the shipped crest art (the drawn emblem with the club's name)
    return (
      <svg viewBox="0 0 100 100" width={size ?? '100%'} height={size ?? '100%'} role="img" aria-label={title ?? art.text?.str ?? 'crest'} style={{ display: 'block', overflow: 'visible' }}>
        {title && <title>{title}</title>}
        <image href={art.image} x={0} y={0} width={100} height={100} preserveAspectRatio="xMidYMid meet" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 100 100" width={size ?? '100%'} height={size ?? '100%'} role="img" aria-label={title ?? art.text?.str ?? 'crest'} style={{ display: 'block', overflow: 'visible' }}>
      {title && <title>{title}</title>}
      {art.layers.map((l, i) => (
        <path
          key={i}
          d={l.d}
          fill={l.fill ?? 'none'}
          {...(l.evenodd ? { fillRule: 'evenodd' as const } : {})}
          {...(l.stroke ? { stroke: l.stroke, strokeWidth: l.sw ?? 1, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const } : {})}
        />
      ))}
      {art.text && (
        <text
          x={art.text.x}
          y={art.text.y}
          textAnchor="middle"
          dominantBaseline="central"
          fontFamily={CREST_FONT}
          fontWeight={800}
          fontSize={art.text.size}
          fill={art.text.fill}
          {...(art.text.str.length * art.text.size * 0.66 > art.text.maxW ? { textLength: art.text.maxW, lengthAdjust: 'spacingAndGlyphs' as const } : {})}
        >
          {art.text.str}
        </text>
      )}
    </svg>
  )
}

/** Below this rendered size a crest drops its lettering and fine lines. */
export const CREST_SMALL_PX = 40

/** A club's generated crest, filling its box; measures itself to pick the level of detail. */
export function IdentityCrest(props: { identity: ClubIdentity; palette: ClubPalette; abbr: string; size?: number; title?: string }): JSX.Element {
  const ref = useRef<HTMLSpanElement>(null)
  const [px, setPx] = useState<number>(props.size ?? 64)
  useLayoutEffect(() => {
    if (props.size !== undefined || !ref.current) return
    const w = ref.current.offsetWidth || ref.current.offsetHeight
    if (w > 0) setPx(w)
  }, [props.size])
  const lod: CrestLod = px < CREST_SMALL_PX ? 'small' : 'full'
  const art = crestArt({ abbr: props.abbr, palette: props.palette, crest: props.identity.crest }, lod)
  return (
    <span ref={ref} style={{ display: 'block', width: props.size ?? '100%', height: props.size ?? '100%' }}>
      <CrestSvg art={art} {...(props.title ? { title: props.title } : {})} />
    </span>
  )
}

