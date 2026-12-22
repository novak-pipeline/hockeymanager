/**
 * StakeChoice — the bet. Each answer shows what the GM puts up, what follows,
 * and who in the room is behind it. Picking one is not the call: he looks at
 * what he has on the table, then makes it.
 */
import './meeting.css'

export interface Stake {
  id: string
  label: string
  /** What goes up. Empty when the answer has only a consequence. */
  stake: string
  /** What follows. */
  result: string
  /** First names of the people behind it. */
  backers?: string[]
}

export function StakeChoice(props: {
  label: string
  options: Stake[]
  selected: string | null
  onSelect: (id: string) => void
  onConfirm: (id: string) => void
  confirmLabel?: string
  busy?: boolean
}): JSX.Element {
  const { options, selected, busy } = props
  const chosen = options.find((o) => o.id === selected)
  const move = (i: number, d: number): void => props.onSelect(options[(i + d + options.length) % options.length]!.id)
  return (
    <div className="mt-stakes" role="radiogroup" aria-label={props.label}>
      {options.map((o, i) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === selected}
          tabIndex={o.id === selected || (!chosen && i === 0) ? 0 : -1}
          className="mt-stake"
          disabled={busy}
          onClick={() => props.onSelect(o.id)}
          onKeyDown={(e) => {
            const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0
            if (d === 0) return
            e.preventDefault()
            move(i, d)
            const group = e.currentTarget.parentElement
            group?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[(i + d + options.length) % options.length]?.focus()
          }}
        >
          <span className="mt-stake-label">{o.label}</span>
          {o.backers && o.backers.length > 0 && <span className="mt-stake-backers">{o.backers.join(', ')}</span>}
          <span className="mt-stake-terms">
            {o.stake && <><span>You put up:</span> {o.stake}<br /></>}<span>Then:</span> {o.result}
          </span>
        </button>
      ))}
      <button type="button" className="btn btn-primary mt-confirm" disabled={!chosen || busy} onClick={() => chosen && props.onConfirm(chosen.id)}>
        {chosen ? props.confirmLabel ?? chosen.label : 'Pick one'}
      </button>
    </div>
  )
}
