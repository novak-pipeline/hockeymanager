/**
 * What a shipped build must not have: an AI writer or an API key, developer switches, or a developer menu. The main
 * process runs top to bottom on import, so its own switches are checked in its source.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { registerPressIpc } from './press'

const read = (p: string): string => readFileSync(p, 'utf8').replace(/\r\n/g, '\n')

describe('a release build', () => {
  it('has no AI writer: no key is reported, stored or used, whatever an older build left behind', async () => {
    const handlers = new Map<string, (...a: unknown[]) => unknown>()
    const handle = vi.fn((name: string, fn: (...a: unknown[]) => unknown) => { handlers.set(name, fn) })
    registerPressIpc({ handle }, { aiWriter: false })
    expect(await handlers.get('press:keyStatus')!({})).toEqual({ present: false })
    expect(await handlers.get('press:setKey')!({}, 'not-a-real-key')).toEqual({ ok: false })
    expect(await handlers.get('press:generate')!({}, {})).toMatchObject({ ok: false, code: 'no-key' })
    expect(await handlers.get('press:gradeAnswer')!({}, {})).toMatchObject({ ok: false, code: 'no-key' })
    expect(read('src/main/index.ts')).toContain('registerPressIpc(ipcMain, { aiWriter: isDev })')
  })

  it('has no developer menu, developer tools or test switches', () => {
    const main = read('src/main/index.ts')
    expect(main).toContain('const isDev = !app.isPackaged')
    expect(main).toMatch(/if \(!isDev && process\.platform !== 'darwin'\) Menu\.setApplicationMenu\(null\)/)
    expect(main).toContain('devTools: isDev')
    for (const name of ['HOCKEY_USER_DATA', 'HOCKEY_VIEWER_PROBE', 'HOCKEY_OFFSCREEN', 'HOCKEY_MUTE']) {
      const reads = main.split('\n').filter((l) => l.includes(`process.env.${name}`))
      expect(reads.length, name).toBeGreaterThan(0)
      for (const l of reads) expect(l, name).toContain('!app.isPackaged')
    }
  })

  it('shows no setting for a key, an AI model or an experiment, in any language', () => {
    const screens = 'src/renderer/screens'
    const settings = read(join(screens, 'SettingsScreen.tsx'))
    expect(settings).not.toMatch(/mocap|api.?key|setKey|press_|anthropic/i)
    for (const f of readdirSync('src/renderer/i18n').filter((n) => /^[a-z]{2}\.ts$/.test(n))) {
      expect(read(join('src/renderer/i18n', f)), f).not.toMatch(/mocap|API.?key|anthropic|\(experimental\)/i)
    }
    for (const f of readdirSync(screens).filter((n) => n.endsWith('.tsx'))) expect(read(join(screens, f)), f).not.toMatch(/setKey\(|keyStatus\(/)
  })
})
