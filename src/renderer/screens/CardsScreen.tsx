/**
 * The card binder as a screen of its own (docs/CARD-PACKS.md), so packs can be opened and browsed
 * with the 3D Office off or not installed. The Office opens the same binder as a sheet.
 */
import { CardBinder } from '../components/cards/CardBinder'
import { useNav } from '../components/NavContext'

export function CardsScreen(): JSX.Element {
  const nav = useNav()
  return (
    <div className="screen">
      <CardBinder onNavigate={nav.navigate} />
    </div>
  )
}
