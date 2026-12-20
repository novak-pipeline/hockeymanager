/**
 * The "?" overlay: every keyboard shortcut, the ones for everywhere and the ones for the screen you are on, with the
 * controller buttons beside the keys they match (lib/shortcuts.ts is the table; hooks/useShortcuts.ts opens it).
 */
import { useEffect, useRef } from 'react'
import type { ScreenId } from './NavContext'
import { GLOBAL_SHORTCUTS, SCREEN_SHORTCUTS } from '../lib/shortcuts'
import { t, useT, type MessageKey } from '../i18n'

const PAD_OF: Partial<Record<MessageKey, string>> = {
  'keys.continue': 'Start',
  'keys.palette': 'Select',
  'keys.close': 'B',
  'keys.backScreen': 'B',
  'keys.tabs': 'LB / RB',
  'keys.side': 'LT / RT',
}

export function ShortcutOverlay(props: { screen: ScreenId | 'match'; onClose: () => void }): JSX.Element {
  useT()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  const rows = GLOBAL_SHORTCUTS.filter((s) => s.keys !== '')
  const here = SCREEN_SHORTCUTS[props.screen] ?? []
  return (
    <div className="modal-backdrop choice-backdrop" onClick={props.onClose}>
      <div
        className="modal keys-overlay"
        role="dialog"
        aria-modal="true"
        aria-labelledby="keys-title"
        tabIndex={-1}
        ref={ref}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); e.stopPropagation(); props.onClose() } }}
      >
        <header className="modal-head">
          <h2 className="modal-title" id="keys-title">{t('keys.title')}</h2>
          <button className="modal-close" onClick={props.onClose} aria-label={t('common.close')}>×</button>
        </header>
        <div className="keys-body">
          {props.screen !== 'match' && (
            <section>
              <h3 className="keys-h">{t('keys.everywhere')}</h3>
              <table className="keys-table">
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.keys}>
                      <td><kbd>{s.keys}</kbd></td>
                      <td>{t(s.label)}</td>
                      <td className="keys-pad">{PAD_OF[s.label] ? <kbd className="pad">{PAD_OF[s.label]}</kbd> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          <section>
            <h3 className="keys-h">{t(props.screen === 'match' ? 'keys.matchTitle' : 'keys.thisScreen')}</h3>
            {here.length === 0
              ? <p className="muted small">{t('keys.noScreenKeys')}</p>
              : (
                <table className="keys-table">
                  <tbody>
                    {here.map((s) => (
                      <tr key={s.keys}><td><kbd>{s.keys}</kbd></td><td>{t(s.label)}</td><td /></tr>
                    ))}
                  </tbody>
                </table>
              )}
            <p className="muted small keys-foot">{t('keys.foot')}</p>
          </section>
        </div>
      </div>
    </div>
  )
}
