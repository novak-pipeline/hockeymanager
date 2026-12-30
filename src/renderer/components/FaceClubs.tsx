/**
 * FaceClubs — which club each portrait belongs to today, so any portrait on any screen wears the player's current club's
 * sweater without the screen knowing about it. Asked for only once a portrait that can change shirts is on screen
 * (real-photo facepacks never need it), and again whenever the career moves on, so a trade changes the sweater at once.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { CrestArt } from '@render2d/clubArt/crest'
import { crestArt } from '@render2d/clubArt/crest'
import type { ClubPalette } from '@render2d/clubArt/colour'
import type { ClubIdentity, KitSpec } from '@domain/clubIdentity'
import { useClient } from '../hooks/useSim'
import { getPortrait, SMALL_FACE_PX, type Portrait } from '../lib/mods'
import { isPoolFace, NOBODY_FACE } from '@domain/facePool'
import { useClubIdentity, useTeamColorMap } from './Crest'
import { JerseyPortrait } from './JerseyPortrait'
import { useUiStore } from './store'

interface FaceClubsValue {
  clubs: Readonly<Record<string, string>>
  /** How old each man with a face is today; null until the career has said. */
  ages: Readonly<Record<string, number>> | null
  staff: Readonly<Record<string, string>>
  want: () => void
}
const FaceClubsContext = createContext<FaceClubsValue>({ clubs: {}, ages: null, staff: {}, want: () => {} })

export function FaceClubsProvider({ children }: { children: ReactNode }): JSX.Element {
  const client = useClient()
  const version = useUiStore((s) => s.version)
  const [wanted, setWanted] = useState(false)
  const [now, setNow] = useState<Omit<FaceClubsValue, 'want'>>({ clubs: {}, ages: null, staff: {} })
  useEffect(() => {
    if (!wanted) return
    let live = true
    void client.getFaceClubs().then((r) => { if (live && r.type === 'faceClubs') setNow({ clubs: r.clubs, ages: r.ages ?? {}, staff: r.staff ?? {} }) }).catch(() => {})
    return () => { live = false }
  }, [client, version, wanted])
  const want = useCallback(() => setWanted(true), [])
  const value = useMemo(() => ({ ...now, want }), [now, want])
  return <FaceClubsContext.Provider value={value}>{children}</FaceClubsContext.Provider>
}

/** What a portrait needs to wear a club's home sweater. */
export interface Sweater {
  palette: ClubPalette
  kit?: KitSpec
  crest?: CrestArt
}

export function sweaterOf(palette: ClubPalette, identity?: ClubIdentity): Sweater {
  return identity ? { palette, kit: identity.kits.home, crest: crestArt({ abbr: '', palette, crest: identity.crest }, 'small') } : { palette }
}

/** The sweater of a club by id, or undefined when it has no colours here (a junior or European club, no club). */
export function useSweater(teamId: string | undefined): Sweater | undefined {
  const known = useClubIdentity(teamId)
  const colours = useTeamColorMap().get(teamId ?? '')
  return useMemo(() => (known ? sweaterOf(known.colors, known.identity) : colours ? sweaterOf(colours) : undefined), [known, colours])
}

/** The sweater the man with this face wears today. */
export function useFaceSweater(faceId: string | undefined, canWear: boolean): Sweater | undefined {
  const { clubs, staff, want } = useContext(FaceClubsContext)
  useEffect(() => { if (canWear) want() }, [canWear, want])
  const club = canWear && faceId ? clubs[faceId] : undefined
  const bench = canWear && faceId && !club ? staff[faceId] : undefined
  const sweater = useSweater(club)
  // staff wear the plain training top in the club's colours, not the players' sweater
  const colours = useTeamColorMap().get(bench ?? '')
  return useMemo(() => sweater ?? (colours ? sweaterOf(colours) : undefined), [sweater, colours])
}

/**
 * The picture of the man with this face, at the age he is today (or at `age`: a card shows him as he was). Undefined
 * while it is being looked up, null when he has none. `px` is how wide it will be drawn. Only a face that changes with age waits for the career's answer.
 */
export function usePortrait(faceId: string | undefined, age?: number, px = 0): Portrait | null | undefined {
  const { ages, want } = useContext(FaceClubsContext)
  const [got, setGot] = useState<{ faceId: string; portrait: Portrait | null } | null>(null)
  const staged = faceId !== undefined && age === undefined && (isPoolFace(faceId) || (got?.faceId === faceId && got.portrait?.staged === true))
  useEffect(() => { if (staged) want() }, [staged, want])
  const known = age ?? (staged && faceId !== undefined ? ages?.[faceId] : undefined)
  const wait = staged && ages === null
  const large = px * (globalThis.devicePixelRatio || 1) > SMALL_FACE_PX
  useEffect(() => {
    if (!faceId || wait) return
    let live = true
    void getPortrait(faceId, known, large).then((portrait) => { if (live) setGot({ faceId, portrait }) })
    return () => { live = false }
  }, [faceId, known, wait, large])
  if (!faceId) return null
  return got?.faceId === faceId ? got.portrait : undefined
}

/** His picture, or the silhouette when he is a man with a photo to come and there is none. Undefined while either is being looked up. */
export function usePortraitOrNobody(faceId: string | undefined, px = 0): Portrait | null | undefined {
  const his = usePortrait(faceId, undefined, px)
  const missing = his === null && faceId !== undefined && !isPoolFace(faceId)
  const nobody = usePortrait(missing ? NOBODY_FACE : undefined, 28, px)
  return missing ? nobody : his
}

/**
 * A loaded portrait as it should be shown: in the sweater when it has a shirt mask and the man has a club, else the
 * plain picture (a photo, or the base shirt of a man without a club).
 */
export function PortraitImage(props: { portrait: Portrait; sweater: Sweater | undefined; size: number; alt: string; className?: string; style?: React.CSSProperties; fill?: boolean; onError?: () => void }): JSX.Element {
  const { portrait, sweater } = props
  if (portrait.mask && sweater) {
    return (
      <JerseyPortrait src={portrait.url} mask={portrait.mask} palette={sweater.palette} kit={sweater.kit} crest={sweater.crest} size={props.size} alt={props.alt}
        {...(props.fill ? { fill: true } : {})} {...(props.className ? { className: props.className } : {})} {...(props.style ? { style: props.style } : {})} />
    )
  }
  return (
    <img src={portrait.url} alt={props.alt} draggable={false} className={props.className} {...(props.fill ? {} : { width: props.size, height: props.size })}
      style={props.style} onError={props.onError} />
  )
}
