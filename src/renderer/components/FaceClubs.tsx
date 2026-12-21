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
import type { Portrait } from '../lib/mods'
import { useClubIdentity, useTeamColorMap } from './Crest'
import { JerseyPortrait } from './JerseyPortrait'
import { useUiStore } from './store'

interface FaceClubsValue {
  clubs: Readonly<Record<string, string>>
  want: () => void
}
const FaceClubsContext = createContext<FaceClubsValue>({ clubs: {}, want: () => {} })

export function FaceClubsProvider({ children }: { children: ReactNode }): JSX.Element {
  const client = useClient()
  const version = useUiStore((s) => s.version)
  const [wanted, setWanted] = useState(false)
  const [clubs, setClubs] = useState<Readonly<Record<string, string>>>({})
  useEffect(() => {
    if (!wanted) return
    let live = true
    void client.getFaceClubs().then((r) => { if (live && r.type === 'faceClubs') setClubs(r.clubs) }).catch(() => {})
    return () => { live = false }
  }, [client, version, wanted])
  const want = useCallback(() => setWanted(true), [])
  const value = useMemo(() => ({ clubs, want }), [clubs, want])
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
  const { clubs, want } = useContext(FaceClubsContext)
  useEffect(() => { if (canWear) want() }, [canWear, want])
  return useSweater(canWear && faceId ? clubs[faceId] : undefined)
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
