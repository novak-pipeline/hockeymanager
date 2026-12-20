/**
 * Report a problem (Settings): asks the main process (src/main/bugReport.ts) to write a folder under userData/reports
 * with the current career, the session's last log lines, version info and the player's note. Nothing is sent. The
 * running career registers how to get its save text (App.tsx Shell); on the title screen there is no career to add.
 */
import { readA11y } from './accessibility'
import { getLanguage } from '../i18n'

type Source = () => Promise<{ json: string; context: Record<string, unknown> } | null>
let source: Source | null = null

/** The open career registers itself; pass null when it closes. */
export function setReportSource(fn: Source | null): void {
  source = fn
}

export interface MadeReport { dir: string; files: string[]; withCareer: boolean }

export async function makeReport(note: string, screen?: string): Promise<MadeReport> {
  const bridge = window.hockey?.reports
  if (!bridge) throw new Error('Problem reports need the desktop app.')
  let career: Awaited<ReturnType<Source>> = null
  try { career = source ? await source() : null } catch { career = null }
  const context: Record<string, unknown> = {
    screen: screen ?? null,
    language: getLanguage(),
    accessibility: readA11y(),
    window: { width: window.innerWidth, height: window.innerHeight, pixelRatio: window.devicePixelRatio },
    ...(career?.context ?? {}),
  }
  const r = await bridge.create({ note, saveJson: career?.json, context })
  return { ...r, withCareer: !!career }
}

export async function openReports(dir?: string): Promise<boolean> {
  return (await window.hockey?.reports?.open(dir)) != null
}
