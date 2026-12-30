import { join } from 'node:path'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { app, BrowserWindow, ipcMain, Menu, screen, shell } from 'electron'
import electronUpdater from 'electron-updater'
import { registerSaveIpc, setHeaderReader } from './saves'
import { registerReplayIpc } from './replays'
import { registerListExportIpc } from './listExport'
import { registerLineFlags } from './lineFlags'
import { readHeaderInWorker } from './readHeaderInWorker'
import { registerCollectionIpc } from './cardCollection'
import { registerAchievementIpc } from './achievements'
import { registerPressIpc } from './press'
import { registerModIpc } from './mods'
import { registerOfficeIpc } from './officeArt'
import { registerArenaIpc } from './arenaArt'
import { registerSfxIpc } from './sfxArt'
import { registerSkaterIpc } from './skaterArt'
import { registerMusicIpc } from './musicArt'
import { captureMainConsole, captureRenderer, registerBugReportIpc } from './bugReport'
import { captureMainCrashes, captureWindowCrashes, createCrashLog, registerCrashIpc } from './crashLog'
import { version as GAME_VERSION } from '../../package.json'

const { autoUpdater } = electronUpdater

const isDev = !app.isPackaged

// Preserve existing careers across the productName rename to "The Show": Electron
// derives userData from the app name, so renaming would silently point the app at
// a fresh, empty saves folder. Pin userData to the original "hockey-manager" path
// so every existing autosave/slot stays exactly where the app looks for it.
//
// HOCKEY_USER_DATA (unpackaged builds only) points the app at a throwaway
// folder, so an automated UI check can load a COPY of a save without its
// autosave ever touching the real careers. (--user-data-dir is overridden by
// the pin below, so it cannot do this.)
const isolatedUserData = !app.isPackaged ? process.env.HOCKEY_USER_DATA : undefined
app.setPath('userData', isolatedUserData ?? join(app.getPath('appData'), 'hockey-manager'))

// Crashes go in a file on this PC (src/main/crashLog.ts), from here on; nothing is sent.
const crashDir = (): string => join(app.getPath('userData'), 'crash')
const crashLog = createCrashLog({ dir: crashDir, version: GAME_VERSION })
captureMainCrashes(crashLog)

// GPU: the 3D match view needs hardware acceleration (software rendering made
// it unwatchably laggy). Some Windows drivers crash Electron's GPU process,
// which used to cascade into a blank window — so a GPU crash is remembered in
// userData and the NEXT launch falls back to software rendering (the old,
// rock-solid mode). Delete gpu-fallback.json, or set HOCKEY_GPU=1, to retry;
// HOCKEY_GPU=0 forces software.
const gpuFlag = join(app.getPath('userData'), 'gpu-fallback.json')
const gpuForced = process.env.HOCKEY_GPU
const gpuOff = gpuForced === '0' || (gpuForced !== '1' && existsSync(gpuFlag))
if (gpuOff) app.disableHardwareAcceleration()
app.on('child-process-gone', (_e, details) => {
  if (gpuOff || details.type !== 'GPU' || details.reason === 'clean-exit') return
  crashLog.record({ where: 'gpu', message: `The graphics process stopped: ${details.reason} (exit code ${details.exitCode})` })
  try {
    mkdirSync(app.getPath('userData'), { recursive: true })
    writeFileSync(gpuFlag, JSON.stringify({ at: new Date().toISOString(), reason: details.reason, exitCode: details.exitCode }))
  } catch {
    /* can't persist: the relaunch below still recovers this session */
  }
  // relaunch straight into software rendering rather than leave a dead window
  app.relaunch()
  app.exit(0)
})

/**
 * DEV ONLY viewer-truth probe (docs/gameplan-2026-09-28 W1): never in a
 * packaged build. HOCKEY_VIEWER_PROBE=1 lets the renderer expose
 * window.__viewerProbe (what is DRAWN, per frame) to the Playwright runner;
 * HOCKEY_OFFSCREEN=1 keeps the window off every display and unfocused.
 */
const viewerProbe = !app.isPackaged && process.env.HOCKEY_VIEWER_PROBE === '1'
const offscreen = !app.isPackaged && process.env.HOCKEY_OFFSCREEN === '1'
// A test run is silent (the owner, 2026-12-07: "dont play any audio from the game while testing"): off-screen,
// probe and scratch-profile runs of an unpackaged build never open the sound device. HOCKEY_MUTE=1 forces it.
if (!app.isPackaged && (offscreen || viewerProbe || !!process.env.HOCKEY_USER_DATA || process.env.HOCKEY_MUTE === '1')) app.commandLine.appendSwitch('mute-audio')
ipcMain.on('dev:viewerProbe', (e) => { e.returnValue = viewerProbe })
ipcMain.on('app:deck', (e) => { e.returnValue = app.isReady() ? deckMode().small : false })

/**
 * Steam Deck (docs/STEAM-DECK.md). Steam sets SteamDeck=1 on the device; HOCKEY_DECK=1 forces the mode for tests
 * (scripts/dev/deck-1280.mjs). A small screen (a work area of 1280x800 or less, the Deck's own panel in desktop
 * mode) gets the same treatment: the window opens to fit it, and Chromium's minimum font size holds every label at
 * 12px or more so nothing is unreadable on a 7-inch screen.
 */
function deckMode(): { deck: boolean; small: boolean } {
  const deck = process.env.SteamDeck === '1' || process.env.HOCKEY_DECK === '1'
  const wa = screen.getPrimaryDisplay().workAreaSize
  return { deck, small: deck || (wa.width <= 1280 && wa.height <= 800) }
}

function createWindow(): void {
  const { deck, small } = deckMode()
  const wa = screen.getPrimaryDisplay().workAreaSize
  const win = new BrowserWindow({
    title: 'Dynasty Hockey Manager',
    width: Math.min(1440, wa.width),
    height: Math.min(900, wa.height),
    minWidth: Math.min(1024, wa.width),
    minHeight: Math.min(720, wa.height),
    // On the Deck the game owns the screen (Gamescope runs it fullscreen anyway; this keeps desktop mode the same).
    fullscreen: deck && !offscreen,
    backgroundColor: '#0b0e14',
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      // Chromium renderer sandbox stays ON (defence in depth). The preload only
      // uses contextBridge + ipcRenderer (both sandbox-safe) and the renderer has
      // no Node usage (contextIsolation + nodeIntegration:false already enforce
      // that). The preload is therefore built as CommonJS (see electron.vite.config).
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: isDev,
      ...(small ? { minimumFontSize: 12 } : {})
    }
  })

  // Dev viewer-truth runs (W1): park the window off the owner's screens and
  // never take focus from whatever he is doing — set before the first show.
  if (offscreen) {
    const right = Math.max(...screen.getAllDisplays().map((d) => d.bounds.x + d.bounds.width))
    win.setBounds({ x: right + 80, y: 40, width: 1600, height: 900 })
    // invisible and click-through even if a display change drags it on screen
    win.setOpacity(0)
    win.setIgnoreMouseEvents(true)
    win.setSkipTaskbar(true)
    win.once('ready-to-show', () => win.showInactive())
  } else {
    win.once('ready-to-show', () => win.show())
  }
  // Fallback: never leave the window invisible. On some Windows GPU drivers a
  // GPU-process hiccup delays or drops first paint, so `ready-to-show` may not
  // fire and the app "runs" with no visible window. Show it anyway after a beat.
  const showGuard = setTimeout(() => {
    if (!win.isDestroyed() && !win.isVisible()) win.show()
  }, 3000)
  win.once('ready-to-show', () => clearTimeout(showGuard))

  // The page's console feeds the problem-report log (Settings → Report a problem; src/main/bugReport.ts).
  captureRenderer(win.webContents)
  captureWindowCrashes(crashLog, win.webContents)

  // The shipped game has no menu bar (below), so F11, which lived there, is handled here.
  if (!isDev) {
    win.webContents.on('before-input-event', (_e, input) => {
      if (input.type === 'keyDown' && input.key === 'F11' && !input.isAutoRepeat) win.setFullScreen(!win.isFullScreen())
    })
  }

  // Surface renderer load failures instead of a silent blank window.
  win.webContents.on('did-fail-load', (_e, code, desc, url) => {
    console.error(`[main] renderer failed to load (${code} ${desc}) at ${url}`)
    if (!win.isDestroyed() && !win.isVisible()) win.show()
  })
  // If the renderer process dies unexpectedly, reload it ONCE so the app can
  // recover — but never loop (a deterministic load crash would reload forever).
  let reloadedAfterCrash = false
  win.webContents.on('render-process-gone', (_e, details) => {
    console.error(`[main] render process gone: ${details.reason}`)
    if (win.isDestroyed() || details.reason === 'clean-exit') return
    if (!reloadedAfterCrash) {
      reloadedAfterCrash = true
      win.reload()
    }
  })

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  // Electron's stock menu bar carries Reload (which drops an unsaved career) and Toggle Developer Tools, with their
  // shortcuts. A shipped game shows none of it. macOS keeps its menu: copy and paste live there.
  if (!isDev && process.platform !== 'darwin') Menu.setApplicationMenu(null)
  setHeaderReader(readHeaderInWorker)
  registerSaveIpc(ipcMain)
  registerCollectionIpc(ipcMain)
  registerAchievementIpc(ipcMain)
  registerReplayIpc(ipcMain)
  registerListExportIpc(ipcMain)
  registerLineFlags()
  registerPressIpc(ipcMain, { aiWriter: isDev })
  registerModIpc(ipcMain)
  registerOfficeIpc(ipcMain)
  registerArenaIpc(ipcMain)
  registerSfxIpc(ipcMain)
  registerSkaterIpc(ipcMain)
  registerMusicIpc(ipcMain)
  captureMainConsole()
  registerBugReportIpc(ipcMain, { reportsDir: () => join(app.getPath('userData'), 'reports'), appVersion: GAME_VERSION, openPath: (p) => shell.openPath(p) })
  registerCrashIpc(ipcMain, crashLog, { dir: crashDir, openPath: (p) => shell.openPath(p) })
  createWindow()

  // Self-update: only in packaged builds (dev never talks to the release feed).
  // checkForUpdatesAndNotify() downloads a newer version in the background and
  // shows a native "restart to update" notification — installs on next quit,
  // so a mid-playtest session is never interrupted. Wrapped so a network/feed
  // failure can never block startup or crash the main process.
  if (app.isPackaged) {
    autoUpdater.autoDownload = true
    autoUpdater.on('error', (err) => console.error('[updater]', err?.message ?? err))
    autoUpdater.checkForUpdatesAndNotify().catch((err) => {
      console.error('[updater] check failed:', err?.message ?? err)
    })
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
