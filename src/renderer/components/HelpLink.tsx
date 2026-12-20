/**
 * HelpLink: the small "?" pill beside a screen title or a panel that opens the GM encyclopedia on the rule that
 * screen runs on (screens/EncyclopediaScreen.tsx).
 */
import { useContext } from 'react'
import { NavContext } from './NavContext'
import { t, type MessageKey } from '../i18n'
import type { EncyclopediaTopic } from '../lib/encyclopedia'

export function HelpLink(props: { topic: EncyclopediaTopic; label?: string }): JSX.Element | null {
  const nav = useContext(NavContext)
  if (!nav) return null
  const title = t(`ency.${props.topic}.title` as MessageKey)
  return (
    <button
      type="button"
      className="help-link"
      data-help-topic={props.topic}
      onClick={() => nav.navigate('encyclopedia', { topic: props.topic })}
      title={t('ency.linkTitle', { topic: title })}
      aria-label={t('ency.linkTitle', { topic: title })}
    >
      <span className="help-link-q" aria-hidden="true">?</span>
      {props.label ?? title}
    </button>
  )
}
