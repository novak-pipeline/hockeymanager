/**
 * "This line is off" (test version only): right click on any text that has no menu of its own, add a word about what is
 * wrong if you like, and the line goes on a list for the developer (src/main/lineFlags.ts).
 */
import { useEffect, useRef, useState } from 'react'

type Bridge = { hockey?: { flags?: { add: (f: { text: string; screen: string; note: string }) => Promise<number> } } }

const textOf = (el: Element): string => ((el as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim()

/** The line under the cursor: what is selected, else the smallest block around it with a sentence in it. */
export function lineUnder(target: EventTarget | null): string {
  const picked = window.getSelection()?.toString().replace(/\s+/g, ' ').trim() ?? ''
  if (picked.length >= 3) return picked.slice(0, 1200)
  for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
    if (el.matches('input, textarea, select, canvas')) return ''
    const t = textOf(el)
    if (t.length > 1200) return ''
    if (t.length >= 12 && getComputedStyle(el).display !== 'inline') return t
  }
  return ''
}

export function LineFlagMenu({ screen }: { screen: string }): JSX.Element | null {
  const [at, setAt] = useState<{ x: number; y: number; text: string } | null>(null)
  const [note, setNote] = useState('')
  const [done, setDone] = useState('')
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onMenu = (e: MouseEvent): void => {
      if (e.defaultPrevented || box.current?.contains(e.target as Node)) return
      const text = lineUnder(e.target)
      if (text === '') return
      e.preventDefault()
      setNote(''); setDone('')
      setAt({ x: e.clientX, y: e.clientY, text })
    }
    const onDown = (e: MouseEvent): void => { if (!box.current?.contains(e.target as Node)) setAt(null) }
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') setAt(null) }
    window.addEventListener('contextmenu', onMenu)
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('contextmenu', onMenu)
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  if (!at) return null
  const save = (): void => {
    const add = (window as unknown as Bridge).hockey?.flags?.add
    if (!add) { setDone('Could not save it.'); return }
    add({ text: at.text, screen, note }).then((n) => {
      setDone(`Saved. ${n} on the list.`)
      window.setTimeout(() => setAt((a) => (a === at ? null : a)), 900)
    }, () => setDone('Could not save it.'))
  }
  return (
    <div
      ref={box}
      className="pa-floating"
      role="dialog"
      aria-label="This line is off"
      style={{ position: 'fixed', left: Math.max(8, Math.min(at.x, window.innerWidth - 328)), top: Math.max(8, Math.min(at.y, window.innerHeight - 190)), zIndex: 400, width: 320 }}
    >
      <div className="pa-title">This line is off</div>
      <div style={{ padding: '8px 12px', display: 'grid', gap: 8 }}>
        <div className="pa-reason" style={{ maxHeight: 60, overflow: 'hidden' }}>{at.text.slice(0, 160)}{at.text.length > 160 ? '…' : ''}</div>
        <form onSubmit={(e) => { e.preventDefault(); save() }} style={{ display: 'flex', gap: 6 }}>
          <input autoFocus value={note} maxLength={500} placeholder="What's wrong? (optional)" aria-label="What's wrong?" onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation() }} onChange={(e) => setNote(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
          <button type="submit" className="btn" disabled={done.startsWith('Saved')}>Save</button>
        </form>
        {done !== '' && <div className="pa-reason" role="status">{done}</div>}
      </div>
    </div>
  )
}
