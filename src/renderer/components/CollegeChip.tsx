/**
 * CollegeChip: a college player's class year on a list row ("So", with the full
 * word on hover). Renders nothing for anyone who isn't in college.
 */
import { t } from '../i18n'

export function CollegeChip({ cls }: { cls: number | undefined }) {
  if (cls === undefined) return null
  const n = Math.min(4, Math.max(1, cls))
  return (
    <span className="chip" style={{ fontSize: 9, marginLeft: 6 }} title={t(`college.class.${n}` as 'college.class.1')}>
      {t(`college.short.${n}` as 'college.short.1')}
    </span>
  )
}
