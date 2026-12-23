/**
 * "System Fit" in words: one verdict joining role fit, specialty and system fit, the same on
 * the player profile and the lines board. The engine sends keys (systemFit.ts
 * systemFitVerdict); nothing here shows a rating.
 */
import type { SystemFitVerdictView } from '../../engine/career/views'
import { t, type MessageKey } from '../i18n'
import { roleName } from '../components/RolePicker'

export const systemFitWord = (v: SystemFitVerdictView): string => t(`sysfit.tier.${v.tier}` as MessageKey)

/** Job, then what the system does with his skills, then how he plays against his rating. */
export function systemFitLine(v: SystemFitVerdictView, forUs = false): string {
  return [
    t(`sysfit.job.${v.job}` as MessageKey, { role: roleName(v.role) }),
    t(`sysfit.skills.${v.skills}` as MessageKey, { system: v.system, specialty: v.specialty ?? '' }),
    t(`sysfit.${forUs ? 'would' : 'plays'}.${v.plays}` as MessageKey),
  ].join(' ')
}

export function systemFitColor(tier: SystemFitVerdictView['tier']): string {
  if (tier === 'great') return 'var(--success)'
  if (tier === 'good') return 'var(--green, var(--success))'
  if (tier === 'ok') return 'var(--muted)'
  return tier === 'poor' ? 'var(--amber, #f59e0b)' : 'var(--danger)'
}
